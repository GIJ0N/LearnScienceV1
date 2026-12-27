"""quota_persist_v1 (lote 6, punto 2): las llamadas devueltas (_refund_quota) no vuelven a contar tras reiniciar,
«Tengo prisa» no las cuenta aunque el proceso siga vivo, una respuesta inválida del modelo sí gasta cuota, y
/api/health lee el contador bajo el mismo candado. Proveedor controlado (urlopen simulado) y SQLite temporal."""
import io
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
from datetime import date
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from learnscience import core, proveedor, rapida  # noqa: E402
from memory_store import DurableMemory  # noqa: E402

SCHEMA = {'type': 'object', 'properties': {'ok': {'type': 'boolean'}}}
TODAY = date.today().isoformat()


class _Json:
    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self):
        return json.dumps(self.body).encode()


def ok_body(text=None):
    text = text if text is not None else json.dumps({'ok': True})
    return {'candidates': [{'content': {'parts': [{'text': text}]}, 'finishReason': 'STOP'}], 'usageMetadata': {}}


class QuotaPersist(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / 'cuota.sqlite3'
        self.memory = DurableMemory(self.path)
        core.set_memory_for_tests(self.memory)
        core.CALLS.clear()
        core.FAILED_CALLS.clear()
        self.limit = patch.object(core, 'LIMIT', 30)
        self.limit.start()
        self.env = patch.dict('os.environ', {'GEMINI_API_KEY': 'clave-de-prueba'})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.limit.stop()
        core._MEMORY = None
        self.tmp.cleanup()

    def restart(self):
        """Simula reiniciar el servidor: memoria en RAM vacía y una conexión nueva a la misma base."""
        core.CALLS.clear()
        core.FAILED_CALLS.clear()
        self.memory = DurableMemory(self.path)
        core.set_memory_for_tests(self.memory)

    def gemini(self, effect):
        with patch.object(proveedor.urllib.request, 'urlopen', side_effect=effect):
            try:
                proveedor.gemini('x', SCHEMA, max_tokens=50)
            except ValueError:
                return False
        return True

    # 1. Una llamada devuelta no cuenta en la misma sesión ni tras reiniciar.
    def test_refunded_calls_do_not_count_after_restart(self):
        for _ in range(5):
            self.assertFalse(self.gemini(urllib.error.URLError('sin red')))
        self.restart()
        self.assertEqual(self.memory.llm_calls_on(TODAY), 0, 'las llamadas devueltas no vuelven a contar al reiniciar')
        self.assertEqual(core.calls_used_today(), 0)

    # 2. Una respuesta inválida del modelo sí gasta cuota, y sigue gastándola tras reiniciar.
    def test_invalid_model_answer_still_counts_after_restart(self):
        self.assertFalse(self.gemini(lambda *a, **k: _Json(ok_body('esto no es json'))))
        self.assertEqual(core.calls_used_today(), 1, 'ok=0 no equivale a devuelta: la respuesta inválida gastó')
        self.restart()
        self.assertEqual(core.calls_used_today(), 1)

    # 3. «Tengo prisa» no pierde cuota por llamadas devueltas, aunque el proceso siga vivo.
    def test_tengo_prisa_refunded_refill_does_not_consume_quota(self):
        for _ in range(4):
            with patch.object(proveedor.urllib.request, 'urlopen', side_effect=urllib.error.URLError('sin red')):
                with self.assertRaises(ValueError):
                    proveedor.gemini('x', SCHEMA, max_tokens=50)
        self.assertEqual(rapida.calls_left(), core.LIMIT, 'la cuota disponible no baja por llamadas devueltas')
        self.assertEqual(rapida.brief_status({'profile_id': 'x', 'goal_id': 'y'})['calls_left'], core.LIMIT)

    # 4. /api/health lee el contador con el candado de core.LOCK (no lo lee sin esperar).
    def test_calls_used_today_waits_for_the_lock(self):
        result = {}

        def reader():
            result['value'] = core.calls_used_today()

        with core.LOCK:
            thread = threading.Thread(target=reader, daemon=True)
            thread.start()
            thread.join(0.3)
            waiting = thread.is_alive()
        thread.join(5)
        self.assertTrue(waiting, 'mientras otro hilo tiene el candado, la lectura espera')
        self.assertEqual(result.get('value'), 0)

    # 5. Concurrencia con hilos reales: éxitos y fallos a la vez; la cuenta final es exactamente los éxitos,
    #    también tras reiniciar.
    def test_concurrent_success_and_refund_count_exactly(self):
        self.limit.stop()
        self.limit = patch.object(core, 'LIMIT', 500)
        self.limit.start()
        lock = threading.Lock()
        turn = {'n': 0}

        def effect(*args, **kwargs):
            with lock:
                turn['n'] += 1
                n = turn['n']
            if n % 2:
                return _Json(ok_body())
            raise urllib.error.URLError('sin red')

        barrier = threading.Barrier(24)
        results = []

        def worker():
            barrier.wait()
            try:
                proveedor.gemini('x', SCHEMA, max_tokens=50)
                results.append(True)
            except ValueError:
                results.append(False)

        threads = [threading.Thread(target=worker) for _ in range(24)]
        # El simulador se pone una sola vez, fuera de los hilos: si cada hilo lo pone y lo quita, se pisan.
        with patch.object(proveedor.urllib.request, 'urlopen', side_effect=effect):
            for t in threads:
                t.start()
            for t in threads:
                t.join(30)
        successes = sum(1 for r in results if r)
        self.assertEqual(len(results), 24)
        self.assertEqual(successes, 12)
        self.assertEqual(core.calls_used_today(), successes)
        self.restart()
        self.assertEqual(core.calls_used_today(), successes, 'tras reiniciar cuentan solo las llamadas no devueltas')


if __name__ == '__main__':
    unittest.main()
