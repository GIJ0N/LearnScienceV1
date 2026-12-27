"""brief_refill_concurrency_v1 (lote 6, punto 8): dos recargas simultáneas de «Tengo prisa» para el mismo perfil y meta
hacen UNA llamada al modelo y nunca pasan de BRIEF_MAX preguntas abiertas. El límite se aplica dentro de la
transacción de guardado. Hilos reales, modelo controlado con una pausa para forzar el solape, SQLite temporal."""
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from learnscience import core, rapida  # noqa: E402
from memory_store import DurableMemory  # noqa: E402

NODES = [{'id': 'a', 'name': 'Fracciones', 'outcome': 'Operar', 'prerequisites': []},
         {'id': 'b', 'name': 'Proporciones', 'outcome': 'Resolver', 'prerequisites': ['a']},
         {'id': 'c', 'name': 'Porcentajes', 'outcome': 'Calcular', 'prerequisites': ['b']}]


def raw_item(node_id, prompt):
    return {'node_id': node_id, 'prompt': prompt, 'correct_option_id': 'a',
            'explanation': 'Precio por kg 15; 5 × 15 = 75.',
            'options': [{'id': 'a', 'text': '75', 'misconception': ''},
                        {'id': 'b', 'text': '33', 'misconception': 'Suma la diferencia en lugar de escalar.'},
                        {'id': 'c', 'text': '150', 'misconception': 'Multiplica sin dividir por el tamaño de la base.'}]}


class BriefRefillConcurrency(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.memory = DurableMemory(Path(self.tmp.name) / 'p.sqlite')
        core.set_memory_for_tests(self.memory)
        self.profile = self.memory.create_profile('Sintético')['profile_id']
        self.goal = 'meta-1'
        self.limit = patch.object(core, 'LIMIT', 30)
        self.limit.start()
        self.calls = []
        self.calls_lock = threading.Lock()

    def tearDown(self):
        self.limit.stop()
        core._MEMORY = None
        self.tmp.cleanup()

    def payload(self):
        return {'profile_id': self.profile, 'goal_id': self.goal, 'goal': 'Pintura', 'nodes': NODES, 'node_ids': ['a', 'b', 'c']}

    def slow_model(self, prompt, schema, max_tokens):
        with self.calls_lock:
            self.calls.append(prompt)
            call = len(self.calls)
        time.sleep(0.4)  # la segunda recarga llega mientras la primera espera al modelo
        return {'items': [raw_item(n, f'Llamada {call}, ángulo {k}, tema {n}: ¿qué pasa en el caso {k}?') for k in range(2) for n in 'abc']}

    def open_count(self):
        return sum(1 for i in self.memory.load_brief_items(self.profile, self.goal) if i['result'] is None)

    def run_two(self):
        barrier = threading.Barrier(2)
        outs = []

        def worker():
            barrier.wait()
            outs.append(rapida.brief_refill(self.payload()))

        threads = [threading.Thread(target=worker) for _ in range(2)]
        # El simulador se pone una sola vez, fuera de los hilos: si cada hilo lo pone y lo quita, se pisan.
        with patch.object(rapida.proveedor, 'gemini', side_effect=self.slow_model):
            for t in threads:
                t.start()
            for t in threads:
                t.join(30)
        self.assertEqual(len(outs), 2, 'las dos recargas terminaron')
        return outs

    # 1. Dos recargas a la vez: una sola llamada al modelo; la otra no llama.
    def test_two_simultaneous_refills_make_one_model_call(self):
        self.run_two()
        self.assertEqual(len(self.calls), 1, 'una sola llamada al modelo para las dos recargas')

    # 2. Con reserva casi vacía (2 abiertas), dos recargas no pasan de BRIEF_MAX preguntas abiertas.
    def test_simultaneous_refills_never_exceed_the_limit(self):
        seed = [({'item_id': f'brief-seed-{k}', 'node_id': 'a', 'prompt': f'Semilla {k}', 'options': [], 'goal_id': self.goal}, {'correct_option_id': 'a', 'misconceptions': {}, 'explanation': ''}) for k in range(2)]
        self.memory.save_brief_items(self.profile, self.goal, seed)
        self.run_two()
        self.assertLessEqual(self.open_count(), rapida.BRIEF_MAX)
        self.assertEqual(len(self.calls), 1)

    # 3. El límite se aplica dentro del guardado: aunque una llamada ya haya decidido, no entran más de BRIEF_MAX.
    def test_store_enforces_limit_inside_the_transaction(self):
        items = [({'item_id': f'brief-x-{k}', 'node_id': 'a', 'prompt': f'Pregunta {k}', 'options': [], 'goal_id': self.goal}, {'correct_option_id': 'a', 'misconceptions': {}, 'explanation': ''}) for k in range(10)]
        self.memory.save_brief_items(self.profile, self.goal, items)
        more = [({'item_id': f'brief-y-{k}', 'node_id': 'a', 'prompt': f'Otra {k}', 'options': [], 'goal_id': self.goal}, {'correct_option_id': 'a', 'misconceptions': {}, 'explanation': ''}) for k in range(6)]
        added = self.memory.save_brief_items(self.profile, self.goal, more, limit=rapida.BRIEF_MAX)
        self.assertEqual(added, 2)
        self.assertEqual(self.open_count(), rapida.BRIEF_MAX)


if __name__ == '__main__':
    unittest.main()
