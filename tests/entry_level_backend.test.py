"""entry_level_v1 (servidor): nivel de partida en prompts de mapa, meta de hasta 600 caracteres,
propuesta de división validada, jerga en SYSTEM y nivel en lecciones y microtutoría. Gemini simulado; sin red."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_legacy as app  # noqa: E402
import tempfile  # noqa: E402
from memory_store import DurableMemory, validate_store  # noqa: E402

GOAL = 'Matemáticas para ingeniería eléctrica'
LEVEL_CERO = 'La persona empieza en: Desde cero.'
LEVEL_ESCOLAR = 'La persona empieza en: Lo vi en la escuela, pero lo olvidé.'


def probe(n):
    return {'prompt': f'Diagnóstico {n}', 'reference': 'Criterio', 'kind': 'explanation', 'observable_dimensions': ['conceptual']}


def raw_nodes(names):
    nodes, coverage = [], []
    for i, name in enumerate(names, 1):
        deps = [f'n{i - 1}'] if i > 1 else []
        nodes.append({'id': f'n{i}', 'name': name, 'outcome': 'Resolver', 'level': i - 1, 'prerequisites': deps, 'kind': 'concept', 'probe': probe(i)})
        coverage.append({'id': f'n{i}', 'name': name, 'kind': 'concept', 'priority': 'important', 'prerequisites': deps, 'contexts': [],
                         'dimensions': [{'id': 'conceptual', 'name': 'Comprensión', 'required': True}]})
    return {'nodes': nodes, 'coverage': coverage}


NODES = raw_nodes(['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis'])


def raw_areas(n=4, **extra):
    return {'scope': 'Meta amplia.', 'areas': [{'name': f'Área {i}', 'outcome': f'Resultado {i}', 'estimated_topics': 8} for i in range(1, n + 1)], **extra}


def prompts_of(mock):
    return [c.args[0] for c in mock.call_args_list]


class StartLevelInPrompts(unittest.TestCase):
    def test_start_level_reaches_area_and_expand_prompts(self):
        with patch.object(app, 'gemini', side_effect=[raw_areas(), NODES]) as g:
            out = app.make_area_map({'goal': GOAL, 'context': '', 'start_level': 'cero', 'start_known': 'Solo sé sumar'})
        self.assertEqual(g.call_count, 3, 'áreas, temas y una revisión')
        for text in prompts_of(g)[:2]:
            self.assertIn(LEVEL_CERO, text)
            self.assertIn('fundamentos', text)
            self.assertIn('Solo sé sumar', text)
        self.assertEqual(out['nodes'][0]['id'], 'area-1-n1')

    def test_without_start_level_prompts_are_unchanged(self):
        with patch.object(app, 'gemini', side_effect=[raw_areas(), NODES]) as g:
            app.make_area_map({'goal': GOAL, 'context': ''})
        for text in prompts_of(g):
            self.assertNotIn('La persona empieza en', text)

    def test_invalid_start_level_is_ignored(self):
        with patch.object(app, 'gemini', side_effect=[raw_areas(), NODES]) as g:
            app.make_area_map({'goal': GOAL, 'context': '', 'start_level': 'experto-x'})
        for text in prompts_of(g):
            self.assertNotIn('La persona empieza en', text)

    def test_expand_map_receives_start_level(self):
        areas = [{'id': 'area-1', 'name': 'Área 1', 'outcome': 'R1'}, {'id': 'area-2', 'name': 'Área 2', 'outcome': 'R2'}]
        with patch.object(app, 'gemini', side_effect=[NODES]) as g:
            app.expand_map({'goal': GOAL, 'context': '', 'area_id': 'area-2', 'areas': areas, 'existing_nodes': [],
                            'start_level': 'escolar'})
        self.assertIn(LEVEL_ESCOLAR, prompts_of(g)[0])


class LongGoal(unittest.TestCase):
    def test_goal_up_to_600_chars_reaches_prompt_whole(self):
        goal = GOAL + '. ' + ('detalle de temas ' * 25) + 'ULTIMO_TRAMO'
        self.assertGreater(len(goal), 300)
        self.assertLess(len(goal), 600)
        with patch.object(app, 'gemini', side_effect=[raw_areas(), NODES]) as g:
            app.make_area_map({'goal': goal, 'context': ''})
        self.assertTrue(all('ULTIMO_TRAMO' in text for text in prompts_of(g)[:2]))

    def test_goal_over_600_chars_is_cut_at_600(self):
        goal = GOAL + ' ' + 'x' * 700 + 'FIN_DESCARTADO'
        with patch.object(app, 'gemini', side_effect=[raw_areas(), NODES]) as g:
            app.make_area_map({'goal': goal, 'context': ''})
        self.assertNotIn('FIN_DESCARTADO', prompts_of(g)[0])


class SplitSuggestion(unittest.TestCase):
    def create(self, split):
        with patch.object(app, 'gemini', side_effect=[raw_areas(split=split), NODES]):
            return app.make_area_map({'goal': GOAL, 'context': ''})

    def test_valid_split_is_returned(self):
        subs = ['Cálculo diferencial', 'Álgebra lineal', 'Ecuaciones diferenciales']
        out = self.create(subs)
        self.assertEqual(out['split'], subs)
        self.assertEqual(len(out['nodes']), 6)

    def test_invalid_split_is_dropped_and_map_still_returned(self):
        cases = {
            'un solo elemento': ['Cálculo diferencial'],
            'repetido': ['Álgebra lineal', 'álgebra lineal.'],
            'igual a la meta': [GOAL, 'Álgebra lineal'],
            'mas de 200': ['x' * 201, 'Cálculo diferencial'],
            'mas de 4': ['Uno uno uno', 'Dos dos dos', 'Tres tres tres', 'Cuatro cuatro', 'Cinco cinco'],
            'no es lista': 'Cálculo diferencial',
        }
        for label, split in cases.items():
            with self.subTest(label):
                out = self.create(split)
                self.assertNotIn('split', out)
                self.assertEqual(len(out['nodes']), 6)


class SystemPrompt(unittest.TestCase):
    def test_jargon_rule_is_present_and_bias_removed(self):
        self.assertIn('Define cada término técnico la primera vez que lo uses', app.SYSTEM)
        self.assertIn('exactos y consistentes entre sí', app.SYSTEM)
        self.assertNotIn('físicamente y conceptualmente exactos', app.SYSTEM)
        self.assertIn('no de una planta', app.SYSTEM)


class LessonAndMicroLevel(unittest.TestCase):
    def test_make_lesson_sends_start_level_line(self):
        with patch.object(app, 'gemini', side_effect=ValueError('sin salida controlada')) as g:
            with self.assertRaisesRegex(ValueError, 'sin salida controlada'):
                app.make_lesson({'goal': GOAL, 'name': 'Vectores', 'start_level': 'cero'})
        self.assertIn('Nivel de partida: Desde cero', prompts_of(g)[0])

    def test_make_lesson_without_level_has_no_line(self):
        with patch.object(app, 'gemini', side_effect=ValueError('sin salida controlada')) as g:
            with self.assertRaises(ValueError):
                app.make_lesson({'goal': GOAL, 'name': 'Vectores'})
        self.assertNotIn('Nivel de partida', prompts_of(g)[0])

    def test_micro_start_sends_level_and_only_three_recent_errors(self):
        data = {'goal': GOAL, 'question': {'prompt': 'Calcula el producto punto'}, 'answer': 'x', 'feedback': 'f',
                'error_type': 'concept', 'start_level': 'escolar',
                'recent_errors': ['ERR_A', 'ERR_B', 'ERR_C', 'ERR_D']}
        with patch.object(app, 'gemini', side_effect=ValueError('sin salida controlada')) as g:
            with self.assertRaises(ValueError):
                app.micro_start(data)
        text = prompts_of(g)[0]
        self.assertIn('Nivel de partida: Lo vi en la escuela, pero lo olvidé', text)
        self.assertIn('ERR_A', text)
        self.assertIn('ERR_C', text)
        self.assertNotIn('ERR_D', text)


class HintEventsPersistence(unittest.TestCase):
    """Los eventos PREREQ_HINT_* se guardan, se fuerzan a creates_evidence=false y no crean evidencia ni cambian el perfil."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.memory = DurableMemory(Path(self.tmp.name) / 'entry.sqlite')
        self.profile = self.memory.create_profile('Sintético')['profile_id']

    def test_hint_events_forced_to_no_evidence_and_round_trip(self):
        store = self.memory.load(self.profile)['store']
        goal = {'id': 'goal-entry', 'profile_id': self.profile, 'goal': 'Matemáticas', 'context': '', 'depth': 'solido',
                'nodes': [{'id': 'x', 'name': 'Proporciones', 'outcome': 'Usar', 'level': 0, 'prerequisites': [], 'kind': 'concept',
                           'probe': {'prompt': 'Explica', 'kind': 'explanation'}}],
                'coverage': [], 'learner': {}, 'lessons': {}, 'reviews': [], 'map_updates': [], 'start_level': 'uso',
                'events': [{'type': 'PREREQ_HINT_TAKEN', 'node_id': 'x', 'target_id': 'x', 'creates_evidence': True, 'at': 1}]}
        store['goals'] = [goal]
        validate_store(store, self.profile)
        self.memory.save(self.profile, store)
        loaded = self.memory.load(self.profile)['store']['goals'][0]
        self.assertEqual([e['type'] for e in loaded['events']], ['PREREQ_HINT_TAKEN'])
        self.assertIs(loaded['events'][0]['creates_evidence'], False)
        self.assertEqual(loaded['coverage'], [])

    def test_hint_target_outside_profile_is_rejected(self):
        store = self.memory.load(self.profile)['store']
        goal = {'id': 'goal-entry', 'profile_id': self.profile, 'goal': 'Matemáticas', 'context': '', 'depth': 'solido',
                'nodes': [{'id': 'x', 'name': 'Proporciones', 'outcome': 'Usar', 'level': 0, 'prerequisites': [], 'kind': 'concept',
                           'probe': {'prompt': 'Explica', 'kind': 'explanation'}}],
                'coverage': [], 'learner': {}, 'lessons': {}, 'reviews': [], 'map_updates': [],
                'events': [{'type': 'PREREQ_HINT_TAKEN', 'node_id': 'x', 'target_id': 'otro-nodo', 'creates_evidence': False, 'at': 1}]}
        store['goals'] = [goal]
        with self.assertRaisesRegex(ValueError, 'paso previo inválida'):
            validate_store(store, self.profile)


if __name__ == '__main__':
    unittest.main()
