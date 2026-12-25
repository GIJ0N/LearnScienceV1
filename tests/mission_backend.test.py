"""field_mission_v1 (servidor): qué sale hacia el proveedor, reintento, plantilla y almacén.

Las pruebas inspeccionan el cuerpo HTTP real que llegaría a Gemini (urllib parchado; sin red). Los textos del
aprendiz (caso, predicción, reporte, respuestas) se siembran con marcadores: ninguno puede aparecer en lo enviado.
"""
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_legacy as app  # noqa: E402
from learnscience import core, misiones  # noqa: E402
from memory_store import DurableMemory, validate_store  # noqa: E402
import urllib.request  # noqa: E402

GOAL = 'Pintura electrostática en polvo'
TOPIC = 'Curado del polvo en horno'
OUTCOME = 'Explicar la curva de curado'
SENTINELS = ['MARCADOR_CASO_7731', 'MARCADOR_PREDICCION_4412', 'MARCADOR_REPORTE_9083', 'MARCADOR_CAUSA_2255']
# El modelo solo devuelve huecos: nunca texto de instrucción.
GOOD = {'mode': 'observar', 'thing': 'el panel del horno', 'detail': 'la temperatura final'}
BAD = {'mode': 'observar', 'thing': 'el termostato del horno', 'detail': 'ajusta el termostato'}
COMPOSED = misiones.compose_mission('observar', 'el panel del horno', 'la temperatura final')


class FakeResponse:
    def __init__(self, obj):
        self.body = io.BytesIO(json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(obj)}]}}]}).encode())

    def __enter__(self):
        return self.body

    def __exit__(self, *args):
        return False


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.mem = DurableMemory(Path(self.tmp.name) / 'mision.sqlite')
        self.pid = self.mem.create_profile('Misión')['profile_id']
        self.other = self.mem.create_profile('Otro')['profile_id']
        self.goal = {
            'id': 'g1', 'profile_id': self.pid, 'goal': GOAL, 'context': '', 'depth': 'solido', 'domain_profile': 'engineering',
            'nodes': [{'id': 'n1', 'name': TOPIC, 'outcome': OUTCOME, 'level': 0, 'prerequisites': [], 'kind': 'concept',
                       'probe': {'prompt': 'p', 'reference': 'r', 'kind': 'explanation'}}],
            'coverage': [], 'learner': {}, 'lessons': {}, 'reviews': [],
            'events': [{'type': 'EVIDENCE', 'node_id': 'n1', 'result': 'CORRECT', 'is_independent': True, 'help_used': 0,
                        'attempt_id': 'a1', 'activity_id': 'x', 'timestamp': 1, 'creates_evidence': True}],
            'case_log': [{'id': 'c1', 'title': 'Caso', 'symptom': 'Síntoma ' + SENTINELS[0], 'root_cause': SENTINELS[3],
                          'node_ids': ['n1'], 'created_at': 1, 'updated_at': 1, 'archived': False}],
        }
        self.mem.save(self.pid, {'goals': [self.goal]})
        self.old = (core._MEMORY, core._TEST_MEMORY)
        app.set_memory_for_tests(self.mem)
        self.addCleanup(self.restore)
        self.sent = []

    def restore(self):
        core._MEMORY, core._TEST_MEMORY = self.old

    def payload(self, **extra):
        data = {'profile_id': self.pid, 'goal_id': 'g1', 'node_id': 'n1', 'place': 'trabajo', 'domain_profile': 'engineering'}
        data.update(extra)
        return data

    def fake_urlopen(self, replies):
        """Devuelve respuestas en orden y guarda el cuerpo exacto de cada petición."""
        queue = list(replies)

        def opener(req, timeout=None):
            self.sent.append(req.data.decode('utf-8'))
            return FakeResponse(queue.pop(0))
        return opener

    def run_make(self, replies, key='FALSA_PARA_TEST', **data):
        env = {'GEMINI_API_KEY': key} if key else {}
        with patch.dict(os.environ, env, clear=False), patch.object(urllib.request, 'urlopen', side_effect=self.fake_urlopen(replies)):
            if not key:
                os.environ.pop('GEMINI_API_KEY', None)
            return misiones.make_mission(self.payload(**data))


class WhatLeaves(Base):
    def test_only_meta_topic_outcome_place_and_profile_reach_the_provider(self):
        out = self.run_make([GOOD])
        self.assertEqual(out['source'], 'model')
        self.assertEqual(len(self.sent), 1)
        body = self.sent[0]
        for expected in (GOAL, TOPIC, OUTCOME, 'trabajo'):
            self.assertIn(expected, body)
        for marker in SENTINELS:
            self.assertNotIn(marker, body)

    def test_learner_texts_stored_as_mission_never_leave_either(self):
        self.goal['missions'] = [{'id': 'm1', 'node_id': 'n1', 'place': 'trabajo', 'status': 'open', 'created_at': 5,
                                  'mission': dict(COMPOSED), 'predicted': 'Mi predicción ' + SENTINELS[1],
                                  'observed': 'Mi reporte ' + SENTINELS[2], 'verdict': 'partly', 'why': SENTINELS[3]}]
        self.mem.save(self.pid, {'goals': [self.goal]})
        self.run_make([GOOD])
        self.assertEqual(len(self.sent), 1)
        for marker in SENTINELS:
            self.assertNotIn(marker, self.sent[0])


class Retry(Base):
    def test_one_retry_after_a_rejection_then_model_answer(self):
        out = self.run_make([BAD, GOOD])
        self.assertEqual(out['source'], 'model')
        self.assertEqual(len(self.sent), 2)
        self.assertIn('Corrección', self.sent[1])

    def test_two_rejections_fall_back_to_a_safe_template_without_error(self):
        out = self.run_make([BAD, BAD])
        self.assertEqual(out['source'], 'template')
        self.assertEqual(len(self.sent), 2)
        text = ' '.join(out['mission'][k] for k in ('title', 'predict', 'observe', 'report'))
        self.assertEqual(misiones._intervention_hits(text), [])
        self.assertIn(out['mission']['mode'], misiones.MODES)

    def test_model_free_text_fields_are_ignored_and_never_shown(self):
        out = self.run_make([dict(GOOD, observe='Ajusta el horno y sube la potencia.', title='Enciende el horno')])
        self.assertEqual(out['source'], 'model')
        self.assertNotIn('Ajusta', out['mission']['observe'])
        self.assertNotIn('Enciende', out['mission']['title'])
        self.assertEqual(out['mission']['thing'], 'el panel del horno')

    def test_no_key_or_no_connection_gives_template_silently(self):
        out = self.run_make([], key='')
        self.assertEqual(out['source'], 'template')
        self.assertEqual(self.sent, [])


class Access(Base):
    def test_other_profile_is_refused_before_any_model_call(self):
        with self.assertRaises(ValueError):
            self.run_make([GOOD], profile_id=self.other)
        self.assertEqual(self.sent, [])

    def test_unknown_topic_and_place_are_refused(self):
        with self.assertRaises(ValueError):
            self.run_make([GOOD], node_id='nope')
        with self.assertRaises(ValueError):
            self.run_make([GOOD], place='planta-norte')
        self.assertEqual(self.sent, [])


class Store(Base):
    def test_mission_events_never_create_evidence_and_coverage_is_untouched(self):
        before = json.dumps({k: self.goal[k] for k in ('coverage', 'learner')}, sort_keys=True)
        raw = {'goals': [dict(self.goal, events=self.goal['events'] + [
            {'type': 'MISSION_OFFERED', 'node_id': 'n1', 'creates_evidence': True, 'at': 2},
            {'type': 'MISSION_REPORTED', 'node_id': 'n1', 'creates_evidence': True, 'at': 3}],
            missions=[{'id': 'm1', 'node_id': 'n1', 'place': 'trabajo', 'status': 'done', 'created_at': 1,
                       'mission': dict(COMPOSED), 'observed': 'Vi el panel', 'verdict': 'as_expected'}])]}
        store, _counts = validate_store(raw, self.pid)
        goal = store['goals'][0]
        for event in goal['events']:
            if event['type'].startswith('MISSION_'):
                self.assertIs(event['creates_evidence'], False)
        self.assertEqual(json.dumps({k: goal[k] for k in ('coverage', 'learner')}, sort_keys=True), before)
        self.assertEqual(goal['missions'][0]['verdict'], 'as_expected')
        self.assertEqual(sum(1 for e in goal['events'] if e.get('type') == 'EVIDENCE'), 1)

    def test_saved_free_text_never_comes_back_out_of_the_store(self):
        forged = dict(COMPOSED, observe='Ajusta el horno y mira.', title='Enciende el horno')
        self.goal['missions'] = [{'id': 'm3', 'node_id': 'n1', 'place': 'trabajo', 'status': 'open', 'created_at': 9, 'mission': forged}]
        self.mem.save(self.pid, {'goals': [self.goal]})
        shown = self.mem.load(self.pid)['store']['goals'][0]['missions'][0]['mission']
        self.assertEqual(shown['observe'], COMPOSED['observe'])
        self.assertEqual(shown['title'], COMPOSED['title'])
        self.assertNotIn('Ajusta', json.dumps(shown))

    def test_store_keeps_missions_across_a_save_and_load(self):
        self.goal['missions'] = [{'id': 'm2', 'node_id': 'n1', 'place': 'casa', 'status': 'open', 'created_at': 9, 'mission': dict(COMPOSED)}]
        self.mem.save(self.pid, {'goals': [self.goal]})
        loaded = self.mem.load(self.pid)
        self.assertEqual(loaded['store']['goals'][0]['missions'][0]['id'], 'm2')


if __name__ == '__main__':
    unittest.main(verbosity=1)
