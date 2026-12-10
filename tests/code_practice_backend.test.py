"""code_practice_v1: ítems de código (predecir, Parsons, escribir) calificados por el servidor, con modelo controlado."""
import os
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import app_legacy as app
from memory_store import DurableMemory

NODE = {'id': 'n1', 'name': 'Acumular con ciclos', 'outcome': 'Escribir un acumulador'}
PREDICT_OK = {'applicable': True, 'prompt': 'Predice lo que imprime.', 'code': 'x = 2\nprint(x * 3)', 'output': '5'}
PREDICT_IMPORT = {'applicable': True, 'prompt': 'Predice.', 'code': 'import os\nprint(1)', 'output': '1'}
PARSONS_SOLUTION = 'def doble(n):\n    a = n * 2\n    b = a + 1\n    return b'
PARSONS_RAW = {
    'applicable': True,
    'prompt': 'Ordena las líneas de la función doble.',
    'function': 'doble',
    'solution': PARSONS_SOLUTION,
    'tests': [{'args': [1], 'expected': 3}, {'args': [4], 'expected': 9}, {'args': [0], 'expected': 99}],
}
INDEPENDENT_SOLUTION = 'def mezcla(n):\n    a = n + 1\n    b = n * 2\n    return a + b'
INDEPENDENT_RAW = {
    'applicable': True,
    'prompt': 'Ordena.',
    'function': 'mezcla',
    'solution': INDEPENDENT_SOLUTION,
    'tests': [{'args': [1], 'expected': 4}, {'args': [3], 'expected': 10}],
}
WRITE_RAW = {
    'applicable': True,
    'prompt': 'Escribe la función suma_hasta(n) que devuelva 0+1+...+n.',
    'function': 'suma_hasta',
    'signature': 'def suma_hasta(n):',
    'reference': 'def suma_hasta(n):\n    total = 0\n    for i in range(n + 1):\n        total += i\n    return total',
    'cases': [
        {'args': [0], 'expected': 0},
        {'args': [3], 'expected': 6},
        {'args': [4], 'expected': 10},
        {'args': [10], 'expected': 55},
        {'args': [2], 'expected': 3},
    ],
}
WRITE_BAD_CODE = 'def suma_hasta(n):\n    return n * (n + 1) // 2 + 1'
WRITE_GOOD_CODE = 'def suma_hasta(n):\n    s = 0\n    i = 0\n    while i <= n:\n        s += i\n        i += 1\n    return s'


class Base(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {'LEARNSCIENCE_CODE_RUN': '1'}, clear=False)
        self.env.start()
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / 'p.sqlite'
        self.mem = DurableMemory(self.path)
        self.old = (app._MEMORY, app._TEST_MEMORY)
        app.set_memory_for_tests(self.mem)
        self.pid = self.mem.create_profile('Prueba')['profile_id']
        self.other = self.mem.create_profile('Otra')['profile_id']
        self.n = 0

    def tearDown(self):
        app._MEMORY, app._TEST_MEMORY = self.old
        self.tmp.cleanup()
        self.env.stop()

    def make(self, kind, raw, profile=None):
        profile = profile or self.pid
        with patch.object(app, 'gemini', return_value=raw) as g:
            try:
                item = app.make_code_item({'profile_id': profile, 'goal_id': 'g1', 'goal': 'Python básico', 'node': NODE, 'kind': kind})
            finally:
                self.calls = g.call_count
        return item

    def make_sequence(self, kind, raws, profile=None):
        with patch.object(app, 'gemini', side_effect=raws) as g:
            try:
                return app.make_code_item({'profile_id': profile or self.pid, 'goal_id': 'g1', 'goal': 'Python básico', 'node': NODE, 'kind': kind})
            finally:
                self.calls = g.call_count

    def answer(self, item, attempt=None, profile=None, **kw):
        self.n += 1
        payload = {'profile_id': profile or self.pid, 'goal_id': 'g1', 'item_id': item['item_id'], 'attempt_id': attempt or f'att-{self.n}', **kw}
        return app.answer_code_item(payload)

    def stored_items(self):
        db = sqlite3.connect(str(self.path))
        try:
            return db.execute('SELECT COUNT(*) FROM placement_items').fetchone()[0]
        finally:
            db.close()


class Predict(Base):
    def test_real_output_is_the_key_not_the_model_claim(self):
        item = self.make('predict', dict(PREDICT_OK, output='99'))
        self.assertNotIn('output', item)
        self.assertNotIn('expected_output', item)
        self.assertEqual(self.answer(item, output='6')['status'], 'CORRECT', 'la salida real del código es 6')
        self.assertEqual(self.answer(item, output='99')['status'], 'MISCONCEPTION')

    def test_code_that_fails_static_check_is_discarded_and_nothing_is_stored(self):
        before = self.stored_items()
        with self.assertRaises(ValueError):
            self.make_sequence('predict', [PREDICT_IMPORT, PREDICT_IMPORT])
        self.assertEqual(self.stored_items(), before)
        self.assertEqual(self.calls, 2, 'un reintento y luego rechazo')

    def test_a_second_attempt_can_recover_with_a_valid_snippet(self):
        item = self.make_sequence('predict', [PREDICT_IMPORT, PREDICT_OK])
        self.assertEqual(item['kind'], 'predict')
        self.assertEqual(self.calls, 2)

    def test_disabled_flag_stops_before_calling_the_model(self):
        with patch.dict(os.environ, {'LEARNSCIENCE_CODE_RUN': '0'}):
            with patch.object(app, 'gemini', return_value=PREDICT_OK) as g:
                with self.assertRaises(ValueError) as ctx:
                    app.make_code_item({'profile_id': self.pid, 'goal_id': 'g1', 'goal': 'x', 'node': NODE, 'kind': 'predict'})
        self.assertIn('CODE_RUN_DISABLED', str(ctx.exception))
        self.assertEqual(g.call_count, 0)


class Parsons(Base):
    def test_discards_cases_that_do_not_match_the_reference(self):
        item = self.make('parsons', PARSONS_RAW)
        self.assertEqual(len(item['visible_tests']), 2, 'el caso 0 → 99 no coincide con la referencia y se descarta')
        self.assertNotIn(99, [c['expected'] for c in item['visible_tests']], 'el caso descartado no se publica')

    def test_order_is_shuffled_and_correct_order_is_not_published(self):
        item = self.make('parsons', PARSONS_RAW)
        shown = [line['text'] for line in item['lines']]
        correct = ['def doble(n):', 'a = n * 2', 'b = a + 1', 'return b']
        self.assertEqual(sorted(shown), sorted(correct))
        self.assertNotEqual(shown, correct, 'el orden publicado no es el correcto')
        self.assertTrue(all(set(line) == {'id', 'text'} for line in item['lines']), 'la indentación se elige, no se publica')

    def test_any_order_that_passes_is_correct(self):
        item = self.make('parsons', INDEPENDENT_RAW)
        ids = {line['text']: line['id'] for line in item['lines']}
        head, a, b, ret = ids['def mezcla(n):'], ids['a = n + 1'], ids['b = n * 2'], ids['return a + b']
        order = [{'id': head, 'indent': 0}, {'id': b, 'indent': 1}, {'id': a, 'indent': 1}, {'id': ret, 'indent': 1}]
        self.assertEqual(self.answer(item, order=order)['status'], 'CORRECT')

    def test_wrong_order_is_misconception_and_missing_line_is_rejected(self):
        item = self.make('parsons', PARSONS_RAW)
        ids = [line['id'] for line in item['lines']]
        reversed_order = [{'id': x, 'indent': 1} for x in reversed(ids)]
        self.assertEqual(self.answer(item, order=reversed_order)['status'], 'MISCONCEPTION')
        with self.assertRaises(ValueError):
            self.answer(item, order=[{'id': x, 'indent': 1} for x in ids[:-1]])

    def test_too_few_matching_cases_discards_the_item(self):
        raw = dict(PARSONS_RAW, tests=[{'args': [1], 'expected': 0}, {'args': [4], 'expected': 9}])
        with self.assertRaises(ValueError):
            self.make_sequence('parsons', [raw, raw])


class Write(Base):
    def test_hidden_cases_are_never_revealed(self):
        item = self.make('write', WRITE_RAW)
        self.assertEqual(len(item['visible_cases']), 2)
        self.assertNotIn("'expected': 55", str(item), 'el caso oculto (10 → 55) no sale al aprendiz')

    def test_correct_function_passes_all_cases_and_only_reports_hidden_count(self):
        item = self.make('write', WRITE_RAW)
        res = self.answer(item, code=WRITE_GOOD_CODE)
        self.assertEqual(res['status'], 'CORRECT')
        self.assertEqual(res['passed'], res['total'])
        self.assertEqual(res['hidden_count'], res['total'] - len(item['visible_cases']))
        self.assertNotIn("'expected': 55", str(res))
        self.assertTrue(all(r['index'] < 2 for r in res['visible_results']))

    def test_wrong_function_is_misconception_with_visible_detail_only(self):
        item = self.make('write', WRITE_RAW)
        res = self.answer(item, code=WRITE_BAD_CODE)
        self.assertEqual(res['status'], 'MISCONCEPTION')
        self.assertTrue(all(c.get('visible') for c in res['visible_results']))
        self.assertLess(res['passed'], res['total'])

    def test_forbidden_code_is_rejected_and_not_recorded(self):
        item = self.make('write', WRITE_RAW)
        with self.assertRaises(ValueError):
            self.answer(item, attempt='att-bloqueado', code='import os\ndef suma_hasta(n):\n    return 0')
        self.assertEqual(self.answer(item, attempt='att-bloqueado', code=WRITE_GOOD_CODE)['status'], 'CORRECT')

    def test_infinite_loop_does_not_crash_and_counts_as_failure(self):
        item = self.make('write', WRITE_RAW)
        res = self.answer(item, code='def suma_hasta(n):\n    while True:\n        pass')
        self.assertNotEqual(res['status'], 'CORRECT')

    def test_evidence_only_for_first_unaided_correct_answer(self):
        item = self.make('write', WRITE_RAW)
        self.assertTrue(self.answer(item, attempt='a1', code=WRITE_GOOD_CODE, help_used=0)['evidence_eligible'])
        retry = self.answer(item, attempt='a2', code=WRITE_GOOD_CODE, help_used=0)
        self.assertFalse(retry['evidence_eligible'], 'los reintentos son práctica')
        self.assertTrue(retry.get('retry'))

    def test_help_disqualifies_evidence(self):
        item = self.make('write', WRITE_RAW)
        res = self.answer(item, code=WRITE_GOOD_CODE, help_used=1)
        self.assertEqual(res['status'], 'CORRECT')
        self.assertFalse(res['evidence_eligible'])

    def test_unknown_is_never_evidence(self):
        item = self.make('write', WRITE_RAW)
        res = self.answer(item, unknown=True)
        self.assertEqual(res['status'], 'UNKNOWN')
        self.assertFalse(res['evidence_eligible'])

    def test_idempotent_attempt_and_conflict(self):
        item = self.make('write', WRITE_RAW)
        first = self.answer(item, attempt='same', code=WRITE_GOOD_CODE)
        self.assertEqual(self.answer(item, attempt='same', code=WRITE_GOOD_CODE), first)
        with self.assertRaises(ValueError) as ctx:
            self.answer(item, attempt='same', code=WRITE_BAD_CODE)
        self.assertIn('PLACEMENT_ATTEMPT_CONFLICT', str(ctx.exception))


class Determinism(Base):
    # Diez cadenas: dos ejecuciones con semillas de hash distintas coinciden con probabilidad de 1 entre 3.6 millones.
    SET_ITEMS = '{"alfa", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa"}'
    SET_CODE = 'print(list(' + SET_ITEMS + '))'
    ORDER_REFERENCE = ('def suma_hasta(n):\n    items = list(' + SET_ITEMS + ')\n'
                       '    return n * 0 + items.index("alfa") * 1000 + items.index("beta") * 100 + items.index("gamma") * 10 + items.index("delta")')

    def test_predict_with_hash_dependent_output_is_discarded(self):
        with self.assertRaises(ValueError) as ctx:
            self.make_sequence('predict', [dict(PREDICT_OK, code=self.SET_CODE), dict(PREDICT_OK, code=self.SET_CODE)])
        self.assertIn('no es determinista', str(ctx.exception))
        self.assertEqual(self.stored_items(), 0)

    def test_reference_whose_results_change_between_runs_is_discarded(self):
        raw = dict(WRITE_RAW, reference=self.ORDER_REFERENCE)
        with self.assertRaises(ValueError) as ctx:
            self.make_sequence('write', [raw, raw])
        self.assertIn('no es determinista', str(ctx.exception))
        self.assertEqual(self.stored_items(), 0)


class Types(Base):
    def test_same_compares_types_not_just_values(self):
        from learnscience import codigo
        self.assertFalse(codigo._same(True, 1))
        self.assertFalse(codigo._same(1, True))
        self.assertFalse(codigo._same(False, 0))
        self.assertTrue(codigo._same(1, 1))
        self.assertTrue(codigo._same(2.0, 2))
        self.assertFalse(codigo._same('1', 1))

    def test_write_result_reports_code_cases_for_the_evidence_rule(self):
        item = self.make('write', WRITE_RAW)
        res = self.answer(item, code=WRITE_GOOD_CODE)
        self.assertEqual(res['code_cases'], res['total'])
        self.assertGreaterEqual(res['code_cases'], 4)


class Status(Base):
    def test_status_reports_the_flag_without_calling_the_model(self):
        from learnscience import codigo
        with patch.dict(os.environ, {'LEARNSCIENCE_CODE_RUN': '0'}):
            self.assertFalse(codigo.code_status({})['enabled'])
        with patch.dict(os.environ, {'LEARNSCIENCE_CODE_RUN': '1'}):
            self.assertTrue(codigo.code_status({})['enabled'])
        self.assertIn('/api/code/status', app.ROUTES)


class Isolation(Base):
    def test_other_profile_cannot_answer_the_item(self):
        item = self.make('write', WRITE_RAW)
        with self.assertRaises(ValueError):
            self.answer(item, profile=self.other, code=WRITE_GOOD_CODE)

    def test_wrong_kind_payload_is_rejected(self):
        item = self.make('write', WRITE_RAW)
        with self.assertRaises(ValueError):
            self.answer(item, order=[{'id': 'l1', 'indent': 0}])

    def test_no_code_path_for_numeric_or_other_items(self):
        item = self.make('predict', PREDICT_OK)
        with self.assertRaises(ValueError):
            app.answer_code_item({'profile_id': self.pid, 'goal_id': 'g1', 'item_id': 'prod-otro', 'attempt_id': 'x', 'code': WRITE_GOOD_CODE})


if __name__ == '__main__':
    unittest.main()
