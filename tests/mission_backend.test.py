"""field_mission_v1 (servidor): una misión no llama al modelo, se elige de listas cerradas y el almacén no confía en texto guardado.

Las pruebas hacen fallar cualquier llamada a Gemini o a urllib: si una misión intenta llegar a un proveedor, el test falla.
Los textos del aprendiz (predicción, plan, reporte, causa) llevan marcadores que no pueden aparecer en ninguna respuesta
de la misión ni en lo que se guarda como misión.
"""
import json
import sys
import tempfile
import unittest
import urllib.request
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_legacy as app  # noqa: E402
from learnscience import core, misiones, proveedor  # noqa: E402
from memory_store import DurableMemory, validate_store  # noqa: E402

GOAL = 'Pintura electrostática en polvo'
TOPIC = 'Curado del polvo en horno'
OUTCOME = 'Explicar la curva de curado'
SENTINELS = ['MARCADOR_CASO_7731', 'MARCADOR_PLAN_4410', 'MARCADOR_PREDICCION_4412', 'MARCADOR_REPORTE_9083', 'MARCADOR_CAUSA_2255']
CORE = {'mode': 'observar', 'detail_id': 'observar.2', 'variant': 1, 'node_id': 'n1'}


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
            'case_log': [{'id': 'c1', 'title': 'Caso', 'symptom': 'Síntoma ' + SENTINELS[0], 'root_cause': SENTINELS[4],
                          'node_ids': ['n1'], 'created_at': 1, 'updated_at': 1, 'archived': False}],
        }
        self.mem.save(self.pid, {'goals': [self.goal]})
        self.old = (core._MEMORY, core._TEST_MEMORY)
        app.set_memory_for_tests(self.mem)
        self.addCleanup(self.restore)

    def restore(self):
        core._MEMORY, core._TEST_MEMORY = self.old

    def payload(self, **extra):
        data = {'profile_id': self.pid, 'goal_id': 'g1', 'node_id': 'n1', 'place': 'trabajo'}
        data.update(extra)
        return data

    def make(self, **data):
        """Llama a la misión con el proveedor y urllib prohibidos: cualquier intento de llegar a un modelo falla el test."""
        def forbidden(*args, **kwargs):
            raise AssertionError('una misión intentó llegar a un proveedor de modelo')
        with patch.object(proveedor, 'gemini', side_effect=forbidden), patch.object(urllib.request, 'urlopen', side_effect=forbidden):
            return misiones.make_mission(self.payload(**data))


class NoModel(Base):
    def test_a_mission_never_calls_the_model_for_any_place_or_change(self):
        for place in misiones.PLACES:
            for changes in (0, 1):
                out = self.make(place=place, changes=changes)
                self.assertEqual(out['mission']['node_id'], 'n1')

    def test_identity_is_only_mode_detail_variant_and_node(self):
        mission = self.make()['mission']
        self.assertTrue({'mode', 'detail_id', 'variant', 'node_id'} <= set(mission))
        self.assertIn(mission['mode'], misiones.MODES)
        self.assertIn(mission['detail_id'], misiones.DETAIL_TEXT)
        self.assertIn(mission['variant'], misiones.VARIANTS)

    def test_ninguno_offers_only_leer_dato_and_explicar(self):
        seen = {self.make(place='ninguno', changes=c)['mission']['mode'] for c in (0, 1)}
        self.assertLessEqual(seen, {'leer_dato', 'explicar'})

    def test_otra_changes_the_mode_and_never_repeats_it(self):
        first = self.make(place='casa')['mission']
        second = self.make(place='casa', avoid=first['mode'], changes=1)['mission']
        self.assertNotEqual(second['mode'], first['mode'])

    def test_free_learner_text_never_reaches_the_offer(self):
        self.goal['missions'] = [{'id': 'm1', 'node_id': 'n1', 'place': 'trabajo', 'status': 'done', 'created_at': 5,
                                  'mission': dict(CORE), 'plan': 'Mi plan ' + SENTINELS[1], 'predicted': 'Mi predicción ' + SENTINELS[2],
                                  'observed': 'Mi reporte ' + SENTINELS[3], 'verdict': 'partly', 'why': SENTINELS[4]}]
        self.mem.save(self.pid, {'goals': [self.goal]})
        body = json.dumps(self.make(place='trabajo'), ensure_ascii=False)
        for marker in SENTINELS:
            self.assertNotIn(marker, body)


class Access(Base):
    def test_other_profile_is_refused(self):
        with self.assertRaises(ValueError):
            self.make(profile_id=self.other)

    def test_unknown_topic_and_place_are_refused(self):
        with self.assertRaises(ValueError):
            self.make(node_id='nope')
        with self.assertRaises(ValueError):
            self.make(place='planta-norte')


class Store(Base):
    def test_stored_free_text_is_recomposed_and_never_shown(self):
        forged = dict(CORE, thing='toca el horno', detail='ajusta el termostato', observe='Ajusta el horno y sube la potencia.')
        self.goal['missions'] = [{'id': 'm3', 'node_id': 'n1', 'place': 'trabajo', 'status': 'open', 'created_at': 9, 'mission': forged}]
        self.mem.save(self.pid, {'goals': [self.goal]})
        shown = self.mem.load(self.pid)['store']['goals'][0]['missions'][0]['mission']
        text = json.dumps(shown, ensure_ascii=False)
        self.assertNotIn('Ajusta', text)
        self.assertNotIn('ajusta el termostato', text)
        self.assertNotIn('toca el horno', text)
        self.assertEqual(shown['mode'], 'observar')
        self.assertIn(shown['detail_id'], misiones.DETAIL_TEXT)

    def test_a_legacy_record_with_free_text_is_recomposed_and_its_text_is_dropped(self):
        legacy = {'mode': 'preguntar', 'title': 'Pregunta que no existe', 'predict': 'Predicción vieja',
                  'observe': 'Toca el horno y sube la temperatura.', 'report': 'Reporte viejo', 'minutes': 5,
                  'thing': 'el horno', 'detail': 'la temperatura final'}
        self.goal['missions'] = [{'id': 'm5', 'node_id': 'n1', 'place': 'casa', 'status': 'open', 'created_at': 4, 'mission': legacy}]
        store, _counts = validate_store({'goals': [self.goal]}, self.pid)
        mission = store['goals'][0]['missions'][0]['mission']
        text = json.dumps(mission, ensure_ascii=False)
        for old in ('Pregunta que no existe', 'Predicción vieja', 'Toca el horno', 'Reporte viejo', 'la temperatura final'):
            self.assertNotIn(old, text)
        self.assertEqual(mission['mode'], 'preguntar')
        self.assertIn(mission['detail_id'], misiones.DETAIL_IDS['preguntar'])
        self.assertIn('«Curado del polvo en horno»', mission['observe'])

    def test_an_invalid_identity_is_replaced_by_a_closed_one(self):
        self.goal['missions'] = [{'id': 'm4', 'node_id': 'n1', 'place': 'ninguno', 'status': 'open', 'created_at': 9,
                                  'mission': {'mode': 'observar', 'detail_id': 'texto libre', 'variant': 7}}]
        store, _counts = validate_store({'goals': [self.goal]}, self.pid)
        mission = store['goals'][0]['missions'][0]['mission']
        self.assertIn(mission['mode'], misiones.PLACE_MODES['ninguno'])
        self.assertIn(mission['detail_id'], misiones.DETAIL_TEXT)
        self.assertIn(mission['variant'], misiones.VARIANTS)

    def test_mission_events_never_create_evidence_and_coverage_is_untouched(self):
        before = json.dumps({k: self.goal[k] for k in ('coverage', 'learner')}, sort_keys=True)
        raw = {'goals': [dict(self.goal, events=self.goal['events'] + [
            {'type': 'MISSION_OFFERED', 'node_id': 'n1', 'creates_evidence': True, 'at': 2},
            {'type': 'MISSION_REPORTED', 'node_id': 'n1', 'creates_evidence': True, 'at': 3}],
            missions=[{'id': 'm1', 'node_id': 'n1', 'place': 'trabajo', 'status': 'done', 'created_at': 1,
                       'mission': dict(CORE), 'observed': 'Vi el panel', 'verdict': 'as_expected'}])]}
        store, _counts = validate_store(raw, self.pid)
        goal = store['goals'][0]
        for event in goal['events']:
            if event['type'].startswith('MISSION_'):
                self.assertIs(event['creates_evidence'], False)
        self.assertEqual(json.dumps({k: goal[k] for k in ('coverage', 'learner')}, sort_keys=True), before)
        self.assertEqual(goal['missions'][0]['verdict'], 'as_expected')
        self.assertEqual(sum(1 for e in goal['events'] if e.get('type') == 'EVIDENCE'), 1)

    def test_store_keeps_missions_across_a_save_and_load(self):
        self.goal['missions'] = [{'id': 'm2', 'node_id': 'n1', 'place': 'casa', 'status': 'open', 'created_at': 9, 'mission': dict(CORE)}]
        self.mem.save(self.pid, {'goals': [self.goal]})
        loaded = self.mem.load(self.pid)
        self.assertEqual(loaded['store']['goals'][0]['missions'][0]['id'], 'm2')


class Lote3dNueve(Base):
    """Lote 3d, punto 9: una misión importada sin fecha caduca; el almacén sanea al cargar; «Esto está mal» de una misión tiene su tipo."""

    def test_an_imported_mission_without_expiry_expires_fourteen_days_after_creation(self):
        created = 1_700_000_000_000
        self.goal['missions'] = [{'id': 'imp1', 'node_id': 'n1', 'place': 'casa', 'status': 'open', 'created_at': created, 'mission': dict(CORE)}]
        self.mem.save(self.pid, {'goals': [self.goal]})
        rec = self.mem.load(self.pid)['store']['goals'][0]['missions'][0]
        self.assertEqual(rec['expires_at'], created + 14 * 86400 * 1000)

    def test_without_created_at_the_expiry_counts_from_the_load(self):
        import time as _time
        before = _time.time() * 1000
        self.goal['missions'] = [{'id': 'imp2', 'node_id': 'n1', 'place': 'casa', 'status': 'open', 'mission': dict(CORE)}]
        self.mem.save(self.pid, {'goals': [self.goal]})
        rec = self.mem.load(self.pid)['store']['goals'][0]['missions'][0]
        self.assertGreaterEqual(rec['expires_at'], before + 14 * 86400 * 1000 - 5000)

    def test_load_recomposes_a_hostile_stored_mission_text(self):
        self.goal['missions'] = [{'id': 'h1', 'node_id': 'n1', 'place': 'casa', 'status': 'open', 'created_at': 1,
                                  'mission': {'mode': 'toca', 'detail_id': 'horno', 'observe': 'Ajusta el horno ahora mismo', 'variant': 9}}]
        self.mem.save(self.pid, {'goals': [self.goal]})
        rec = self.mem.load(self.pid)['store']['goals'][0]['missions'][0]
        self.assertIn(rec['mission']['mode'], misiones.MODES)
        self.assertNotIn('Ajusta el horno', rec['mission']['observe'])

    def test_only_the_newest_open_mission_survives_a_load(self):
        self.goal['missions'] = [
            {'id': 'old', 'node_id': 'n1', 'place': 'casa', 'status': 'open', 'created_at': 1000, 'expires_at': 10**13, 'mission': dict(CORE)},
            {'id': 'new', 'node_id': 'n1', 'place': 'casa', 'status': 'open', 'created_at': 2000, 'expires_at': 10**13, 'mission': dict(CORE)},
        ]
        self.mem.save(self.pid, {'goals': [self.goal]})
        recs = {r['id']: r for r in self.mem.load(self.pid)['store']['goals'][0]['missions']}
        self.assertEqual(recs['new']['status'], 'open')
        self.assertEqual(recs['old']['status'], 'closed', 'una sola abierta por meta')

    def test_a_mission_can_report_itself_as_content(self):
        from learnscience import lecciones
        out = lecciones.report_content({'profile_id': self.pid, 'goal_id': 'g1', 'node_id': 'n1', 'kind': 'mission',
                                         'excerpt': 'Mira algo', 'note': 'No se entiende'})
        self.assertTrue(out['saved'])


if __name__ == '__main__':
    unittest.main(verbosity=1)
