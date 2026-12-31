"""Lote «confianza y medición»: auditoría del mapa y de los repasos, fuga al cerrar un caso y contador de /api/health.

Gemini simulado, SQLite temporal y sin red.
"""
import json
import sys
import tempfile
import threading
import unittest
import urllib.request
from datetime import date
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_legacy as app  # noqa: E402
from learnscience import bitacora, core, servidor  # noqa: E402
from memory_store import DurableMemory  # noqa: E402

AREAS = [{'id': 'area-1', 'name': 'A', 'outcome': 'o'}, {'id': 'area-2', 'name': 'B', 'outcome': 'o'}]
CLEAN = {'issues': []}


def nodes(tag='v1', n=4):
    probe = {'reference': 'Criterio', 'kind': 'explanation', 'observable_dimensions': ['conceptual']}
    return {'nodes': [{'id': f'n{i}', 'name': f'Tema {i} {tag}', 'outcome': 'Resolver', 'level': i, 'prerequisites': [], 'kind': 'concept',
                       'probe': {**probe, 'prompt': f'¿Pregunta {i} {tag}?'}} for i in range(1, n + 1)], 'coverage': []}


def issues(*pairs):
    return {'issues': [{'item': n, 'problem': p} for n, p in pairs]}


def review(prompt):
    return {'question': {'prompt': prompt, 'reference': 'Criterio', 'kind': 'explanation', 'observable_dimensions': ['conceptual']}}


class Base(unittest.TestCase):
    def setUp(self):
        verify = patch.object(app, 'CONTENT_VERIFY', True)
        verify.start()
        self.addCleanup(verify.stop)

    def replies(self, *values):
        return patch.object(app, 'gemini', side_effect=list(values))


class MapAudit(Base):
    def expand(self, *values):
        with self.replies(*values) as g:
            out = app.expand_map({'goal': 'Entender barcos', 'area_id': 'area-2', 'areas': AREAS, 'existing_nodes': []})
        return out, [c.args[0] for c in g.call_args_list]

    def test_clean_audit_costs_one_extra_call(self):
        out, prompts = self.expand(nodes(), CLEAN)
        self.assertEqual(len(prompts), 2)
        self.assertIn('Pregunta: ¿Pregunta 1 v1?. Respuesta de referencia: Criterio', prompts[1])
        self.assertEqual(out['content_check'], {'checked': True, 'issues': 0, 'flagged': []})

    def test_errors_regenerate_once_with_the_reason(self):
        out, prompts = self.expand(nodes('v1'), issues((2, 'La densidad está invertida.')), nodes('v2'), CLEAN)
        self.assertEqual(len(prompts), 4)
        self.assertIn('La densidad está invertida.', prompts[2])
        self.assertEqual(out['nodes'][0]['name'], 'Tema 1 v2')
        self.assertEqual(out['content_check']['flagged'], [])

    def test_persistent_errors_deliver_the_best_version_with_flagged_topics(self):
        out, prompts = self.expand(nodes('v1'), issues((1, 'a'), (2, 'b')), nodes('v2'), issues((3, 'c')))
        self.assertEqual(len(prompts), 4, 'nunca más de una regeneración')
        self.assertEqual(out['nodes'][0]['name'], 'Tema 1 v2')
        self.assertEqual(out['content_check'], {'checked': True, 'issues': 1, 'flagged': ['area-2-n3']})

    def test_worse_or_broken_correction_keeps_the_first_version(self):
        out, _ = self.expand(nodes('v1'), issues((1, 'a')), nodes('v2'), issues((1, 'a'), (2, 'b')))
        self.assertEqual((out['nodes'][0]['name'], out['content_check']['flagged']), ('Tema 1 v1', ['area-2-n1']))
        out, _ = self.expand(nodes('v1'), issues((1, 'a')), ValueError('sin cuota'))
        self.assertEqual((out['nodes'][0]['name'], out['content_check']['flagged']), ('Tema 1 v1', ['area-2-n1']))

    def test_audit_failure_delivers_and_says_unchecked(self):
        out, _ = self.expand(nodes(), ValueError('429'))
        self.assertIs(out['content_check']['checked'], False)

    def test_unreviewed_correction_does_not_hide_the_doubts(self):
        out, _ = self.expand(nodes('v1'), issues((1, 'a')), nodes('v2'), ValueError('429'))
        self.assertTrue(out['content_check']['checked'] is False or out['content_check']['flagged'])

    def test_issue_number_out_of_range_is_not_attributed_to_a_topic(self):
        out, _ = self.expand(nodes('v1'), issues((9, 'a')), nodes('v2'), issues((0, 'b')))
        self.assertEqual((out['content_check']['issues'], out['content_check']['flagged']), (1, []))


class ReviewAudit(Base):
    PAYLOAD = {'goal': 'Entender barcos', 'concept': 'Flotación', 'level': 1}

    def ask(self, *values):
        with self.replies(*values) as g:
            try:
                return app.review_question(self.PAYLOAD), g
            except ValueError as exc:
                return exc, g

    def test_clean_failing_and_corrected(self):
        out, g = self.ask(review('uno'), CLEAN)
        self.assertEqual((out['content_check'], g.call_count), ({'checked': True}, 2))
        out, _ = self.ask(review('uno'), ValueError('429'))
        self.assertEqual(out['content_check'], {'checked': False})
        out, g = self.ask(review('uno'), issues((0, 'Clave falsa.')), review('dos'), CLEAN)
        self.assertEqual(out['question']['prompt'], 'dos')
        self.assertIn('Clave falsa.', g.call_args_list[2].args[0])

    def test_two_bad_versions_are_discarded(self):
        out, g = self.ask(review('uno'), issues((0, 'x')), review('dos'), issues((0, 'y')))
        self.assertIsInstance(out, ValueError)
        self.assertEqual(g.call_count, 4)


SECRET = 'La cabina siete del cliente Acme pierde tierra cada lunes'


class WithStore(Base):
    def setUp(self):
        super().setUp()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.memory = DurableMemory(Path(tmp.name) / 'c.sqlite')
        for target in (app, core):
            p = patch.object(target, 'memory', return_value=self.memory)
            p.start()
            self.addCleanup(p.stop)
        self.profile = self.memory.create_profile('Sintético')['profile_id']


class CaseCloseLeak(WithStore):
    def close(self, questions, answers):
        goal = {'id': 'g1', 'goal': 'Pintura', 'nodes': [], 'missions': [{'observed': SECRET}], 'case_log': []}
        payload = {'profile_id': self.profile, 'goal_id': 'g1', 'case': {'id': 'c1', 'title': 'Grumos', 'symptom': 'Capa rugosa'},
                   'questions': questions, 'answers': answers}
        reply = {'lessons': ['Revisa la tierra primero.', 'Confirma con una medición.']}
        with patch.object(bitacora.comun, '_case_goal', return_value=goal), patch.object(self.memory, 'load', return_value={'store': {'goals': [goal]}}), \
                patch.object(app, 'gemini', return_value=reply) as g:
            try:
                return bitacora.case_close(payload), g
            except ValueError as exc:
                return exc, g

    def test_mission_text_in_answers_or_questions_never_reaches_the_model(self):
        for questions, answers in ((['¿Qué viste?'], ['Pues ' + SECRET.upper() + '.']), ([SECRET], ['Nada'])):
            out, g = self.close(questions, answers)
            self.assertIsInstance(out, ValueError)
            self.assertEqual(str(out), bitacora.MISSION_ECHO_REFUSED)
            self.assertEqual(g.call_count, 0)

    def test_text_beyond_the_length_limit_cannot_slip_through_cut(self):
        out, g = self.close(['¿Qué viste?'], [('relleno ' * 70) + SECRET])
        self.assertIsInstance(out, ValueError)
        self.assertEqual(g.call_count, 0)

    def test_ordinary_answers_still_close(self):
        out, g = self.close(['¿Qué viste?'], ['La pieza no hacía buen contacto.'])
        self.assertEqual((len(out['lessons']), g.call_count), (2, 1))


class HealthCounter(WithStore):
    def test_calls_survive_a_restart(self):
        for _ in range(7):
            self.memory.record_llm_call(date.today().isoformat(), 'gemini', 'm', '/api/lesson', 1, 1, 1, 1, True)
        with patch.object(core, 'CALLS', type(core.CALLS)(int)), patch.object(core, 'AUTH_MODE', 'off'):
            server = ThreadingHTTPServer(('127.0.0.1', 0), servidor.Handler)
            self.addCleanup(server.server_close)
            threading.Thread(target=server.serve_forever, daemon=True).start()
            self.addCleanup(server.shutdown)
            with urllib.request.urlopen(f'http://127.0.0.1:{server.server_port}/api/health') as r:
                self.assertEqual(json.load(r)['calls_today'], 7)

    def test_broken_store_does_not_break_the_counter(self):
        with patch.object(core, 'calls_used_today', side_effect=OSError('disco')), patch.dict(core.CALLS, {date.today().isoformat(): 3}):
            self.assertEqual(servidor._calls_today(), 3)


if __name__ == '__main__':
    unittest.main()
