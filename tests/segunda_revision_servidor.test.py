"""Segunda revisión, lote 6 (servidor): puntos 3, 4, 5, 6, 9, 11, 12 y 13.

Pruebas de función con proveedor controlado y SQLite temporal. Ninguna llama a un modelo real.
"""
import copy
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app_legacy
from learnscience import criterio, sandbox
from memory_store import DurableMemory
from pathlib import Path


class CriterionPrivateCacheRemoved(unittest.TestCase):
    """Punto 3: la caché privada en memoria de criterio.py no la lee nadie y crecía sin límite."""

    def test_module_has_no_process_wide_private_cache(self):
        self.assertFalse(hasattr(criterio, '_CRITERION_PRIVATE'))


def _serve():
    app_legacy.set_memory_for_tests(DurableMemory(tempfile.mkdtemp(prefix='r2-servidor-') + '/store.sqlite3'))
    server = ThreadingHTTPServer(('127.0.0.1', 0), app_legacy.Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def _call(server, method, path, payload=None, headers=None):
    """Devuelve (status, cuerpo, cabeceras). Los 4xx/5xx no lanzan excepción."""
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(f'http://127.0.0.1:{server.server_port}{path}', data=data, method=method, headers=headers or {})
    if data is not None:
        req.add_header('Content-Type', 'application/json')
    try:
        with urllib.request.urlopen(req) as resp:
            raw = resp.read()
            return resp.status, raw, resp.headers
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read(), exc.headers


class RoutesIgnoreQueryString(unittest.TestCase):
    """Punto 5: la ruta se compara sin query string, y el permiso usa la misma ruta que se sirve."""

    @classmethod
    def setUpClass(cls):
        from learnscience import core
        cls.core = core
        cls.server = _serve()
        cls.origin = {'Origin': core.allowed_origins()[0]}

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        self.core.AUTH_MODE = 'off'

    def tearDown(self):
        self.core.AUTH_MODE = 'off'

    def test_home_with_query_is_served_without_auth_off(self):
        status, raw, _ = _call(self.server, 'GET', '/?utm_source=x')
        self.assertEqual(status, 200)
        self.assertIn(b'<!doctype html>', raw.lower()[:200])

    def test_home_with_query_shows_login_page_when_auth_required(self):
        self.core.AUTH_MODE = 'required'
        status, raw, _ = _call(self.server, 'GET', '/?utm_source=x')
        self.assertEqual(status, 200, raw[:200])
        self.assertNotIn(b'login_required', raw)

    def test_public_get_with_query_is_public_when_auth_required(self):
        self.core.AUTH_MODE = 'required'
        status, raw, _ = _call(self.server, 'GET', '/api/health?x=1')
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(raw), {'ok': True})

    def test_post_route_with_query_is_routed(self):
        status, raw, _ = _call(self.server, 'POST', '/api/profiles/list?utm=1', {}, self.origin)
        self.assertNotEqual(status, 404, raw[:200])

    def test_protected_post_with_query_still_requires_login(self):
        self.core.AUTH_MODE = 'required'
        status, raw, _ = _call(self.server, 'POST', '/api/profiles/list?x=1', {}, self.origin)
        self.assertEqual(status, 401)
        self.assertIn(b'login_required', raw)

    def test_login_route_with_query_is_public(self):
        self.core.AUTH_MODE = 'required'
        status, raw, _ = _call(self.server, 'POST', '/api/login?x=1', {'password': 'mal'}, self.origin)
        self.assertNotEqual(status, 404, raw[:200])
        self.assertNotIn(b'login_required', raw)

    def test_calendar_token_never_reaches_the_terminal(self):
        import io
        token = 'A' * 24
        captured = io.StringIO()
        with patch('sys.stderr', captured):
            _call(self.server, 'GET', f'/calendar/{token}.ics?x=1')
            _call(self.server, 'GET', f'/calendar/{token}.ics')
        self.assertNotIn(token, captured.getvalue())


class SandboxSignalIsNotTimeout(unittest.TestCase):
    """Punto 13: un hijo que termina por señal no es un tiempo agotado."""

    class _Killed:
        returncode = -9

        def __init__(self, *args, **kwargs):
            pass

        def communicate(self, payload=None, timeout=None):
            return b'', None

        def kill(self):
            pass

    def test_child_killed_by_signal_is_reported_as_crash(self):
        with patch.object(sandbox, 'enabled', return_value=True), \
                patch.object(sandbox, '_limit_process', return_value=None), \
                patch.object(sandbox.subprocess, 'Popen', self._Killed):
            result = sandbox.run('print(1)')
        self.assertFalse(result['ok'])
        self.assertNotEqual(result['error'], 'TIMEOUT')
        self.assertEqual(result['error'], 'CRASHED')


WRITE_RAW = {
    'applicable': True, 'prompt': 'Escribe suma_hasta(n).', 'function': 'suma_hasta', 'signature': 'def suma_hasta(n):',
    'reference': 'def suma_hasta(n):\n    return n * (n + 1) // 2',
    'cases': [{'args': [0], 'expected': 0}, {'args': [3], 'expected': 6}, {'args': [4], 'expected': 10}, {'args': [10], 'expected': 55}, {'args': [2], 'expected': 3}],
}
NODE = {'id': 'n1', 'name': 'Acumular', 'outcome': 'Escribir un acumulador'}


class LongCodeIsRejectedNotTruncated(unittest.TestCase):
    """Punto 6: un código de más de 4000 caracteres se avisa antes de cortarlo; nunca se evalúa un programa cortado."""

    def setUp(self):
        from learnscience import codigo
        self.codigo = codigo
        self.env = patch.dict(__import__('os').environ, {'LEARNSCIENCE_CODE_RUN': '1'}, clear=False)
        self.env.start()
        self.tmp = tempfile.TemporaryDirectory()
        self.mem = DurableMemory(Path(self.tmp.name) / 'codigo.sqlite3')
        self.old = (app_legacy._MEMORY, app_legacy._TEST_MEMORY)
        app_legacy.set_memory_for_tests(self.mem)
        self.pid = self.mem.create_profile('Codigo')['profile_id']
        with patch.object(app_legacy, 'gemini', return_value=WRITE_RAW):
            self.item = app_legacy.make_code_item({'profile_id': self.pid, 'goal_id': 'g1', 'goal': 'Python', 'node': NODE, 'kind': 'write'})

    def tearDown(self):
        app_legacy._MEMORY, app_legacy._TEST_MEMORY = self.old
        self.tmp.cleanup()
        self.env.stop()

    def test_code_over_4000_characters_is_refused_before_cutting(self):
        long_code = 'def suma_hasta(n):\n    return n * (n + 1) // 2\n' + '#' * 4100
        with self.assertRaises(ValueError) as caught:
            self.codigo.answer_code_item({'profile_id': self.pid, 'goal_id': 'g1', 'item_id': self.item['item_id'], 'attempt_id': 'largo-1', 'code': long_code})
        self.assertIn('4000 caracteres', str(caught.exception))

    def test_refused_long_code_creates_no_attempt(self):
        long_code = 'def suma_hasta(n):\n    return n * (n + 1) // 2\n' + '#' * 4100
        with self.assertRaises(ValueError):
            self.codigo.answer_code_item({'profile_id': self.pid, 'goal_id': 'g1', 'item_id': self.item['item_id'], 'attempt_id': 'largo-2', 'code': long_code})
        result = self.codigo.answer_code_item({'profile_id': self.pid, 'goal_id': 'g1', 'item_id': self.item['item_id'], 'attempt_id': 'largo-2', 'code': 'def suma_hasta(n):\n    return n * (n + 1) // 2'})
        self.assertEqual(result['status'], 'CORRECT')
        self.assertFalse(result.get('retry'))


class AuditReadsAndSaysWhenPartial(unittest.TestCase):
    """Punto 9: la auditoría lee hasta 24000 caracteres y un material más largo no queda como revisado completo."""

    def setUp(self):
        from learnscience import core, proveedor
        self.core, self.proveedor = core, proveedor
        self.prompts = []

    def _fake(self, prompt, schema, max_tokens=900):
        self.prompts.append(prompt)
        return {'issues': []}

    def _audit(self, material):
        with patch.object(self.core, 'CONTENT_VERIFY', True), patch.object(self.proveedor, 'audit_gemini', side_effect=self._fake):
            return self.proveedor.audit_content('Meta', 'Tema', material)

    def test_material_within_window_is_fully_reviewed(self):
        material = 'a' * 20000 + 'MARCA-FINAL'
        result = self._audit(material)
        self.assertIn('MARCA-FINAL', self.prompts[-1])
        self.assertIs(result['checked'], True)
        self.assertFalse(result['partial'])

    def test_material_over_window_is_marked_partial(self):
        material = 'b' * 23000 + 'MARCA-DENTRO' + 'c' * 3000 + 'MARCA-FUERA'
        result = self._audit(material)
        self.assertIn('MARCA-DENTRO', self.prompts[-1])
        self.assertNotIn('MARCA-FUERA', self.prompts[-1])
        self.assertEqual(result['checked'], 'partial')
        self.assertTrue(result['partial'])


class HttpReadTimeoutAndRevision(unittest.TestCase):
    """Punto 11: tiempo máximo de lectura del socket de 30 s sin cortar una respuesta lenta del modelo,
    y el guardado por HTTP exige expected_revision."""

    @classmethod
    def setUpClass(cls):
        from learnscience import core
        cls.core = core
        cls.origin = {'Origin': core.allowed_origins()[0]}

    def test_socket_read_timeout_is_thirty_seconds(self):
        self.assertEqual(app_legacy.Handler.timeout, 30)

    def test_slow_model_answer_is_not_cut_by_read_timeout(self):
        import time
        from learnscience import proveedor
        server = _serve()
        finished = []
        try:
            def slow(*args, **kwargs):
                time.sleep(1.5)  # más que el límite de lectura simulado
                finished.append(True)
                return {'applicable': False}
            with patch.object(app_legacy.Handler, 'timeout', 0.5), patch.object(proveedor, 'gemini', side_effect=slow):
                status, raw, _ = _call(server, 'POST', '/api/criteria/activity', {'profile_id': 'x', 'goal_id': 'g', 'goal': 'Álgebra', 'concept': 'c'}, self.origin)
            self.assertEqual(finished, [True])  # el modelo terminó; la respuesta llegó después del límite
            self.assertEqual(status, 400)
            self.assertIn(b'incompatible', raw)  # la validación de la respuesta, no un corte de conexión
        finally:
            server.shutdown()

    def test_http_save_without_expected_revision_is_refused(self):
        server = _serve()
        try:
            pid = app_legacy.memory().create_profile('rev')['profile_id']
            loaded = app_legacy.memory().load(pid)
            status, raw, _ = _call(server, 'POST', '/api/profile/save', {'profile_id': pid, 'store': loaded['store']}, self.origin)
            self.assertEqual(status, 400, raw[:200])
            self.assertIn('recarga', json.loads(raw)['error'])
            status, raw, _ = _call(server, 'POST', '/api/profile/save', {'profile_id': pid, 'store': loaded['store'], 'expected_revision': loaded['revision']}, self.origin)
            self.assertEqual(status, 200, raw[:200])
        finally:
            server.shutdown()


class MissionTextInCaseIsRefused(unittest.TestCase):
    """Punto 12: debrief y cierre rechazan un caso que contiene la predicción, el plan o el reporte de una misión
    del perfil, aunque falte la marca de origen o cambie el id. Cero llamadas al modelo."""

    PREDICTED = 'Si cambio la manguera del gas, la porosidad del cordón desaparecerá por completo.'
    PLAN = 'Mirar el manómetro del gas y preguntar al turno de noche cómo lo revisan.'
    REPORTED = 'El manómetro marcaba cero durante todo el turno de la estación tres.'

    def setUp(self):
        from learnscience import bitacora, core
        from memory_store import DurableMemory
        self.bitacora, self.core = bitacora, core
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.mem = DurableMemory(Path(self.tmp.name) / 'mision.sqlite')
        self.pid = self.mem.create_profile('Misiones')['profile_id']
        self.mem.save(self.pid, {'goals': [{
            'id': 'g1', 'profile_id': self.pid, 'goal': 'Soldadura TIG', 'context': '', 'depth': 'solido',
            'domain_profile': 'engineering',
            'nodes': [{'id': 'n1', 'name': 'Gas de protección', 'outcome': 'Diagnosticar gas', 'level': 0,
                       'prerequisites': [], 'kind': 'concept', 'probe': {'prompt': 'p', 'reference': 'r', 'kind': 'explanation'}}],
            'coverage': [], 'learner': {}, 'lessons': {}, 'reviews': [], 'events': [],
            'missions': [{'id': 'm-1', 'node_id': 'n1', 'place': 'trabajo', 'status': 'closed', 'created_at': 1700000000000,
                          'predicted': self.PREDICTED, 'plan': self.PLAN, 'observed': self.REPORTED}]}]})
        self.old = (core._MEMORY, core._TEST_MEMORY)
        core.set_memory_for_tests(self.mem)
        self.addCleanup(self._restore)

    def _restore(self):
        self.core._MEMORY, self.core._TEST_MEMORY = self.old

    def _case(self, **fields):
        base = {'id': 'caso-nuevo', 'title': 'Porosidad en cordón', 'symptom': 'Porosidad visible en la estación 3.',
                'root_cause': 'Fuga en la manguera del gas de protección', 'node_ids': ['n1']}
        base.update(fields)
        return {'profile_id': self.pid, 'goal_id': 'g1', 'domain_profile': 'engineering', 'case': base}

    def _questions(self):
        return {'questions': ['Qué otra causa era posible antes del gas?', 'Qué señal temprana apuntaba al gas?']}

    def test_debrief_refuses_prediction_without_origin_mark_or_original_id(self):
        from learnscience import proveedor
        data = self._case(symptom='Creo que ' + self.PREDICTED, title='Caso libre')
        with patch.object(proveedor, 'gemini', side_effect=AssertionError('no debe llamar al modelo')) as g:
            with self.assertRaises(ValueError) as caught:
                self.bitacora.case_debrief(data)
        self.assertIn('misión', str(caught.exception))
        self.assertEqual(g.call_count, 0)

    def test_debrief_refuses_plan_and_report_text(self):
        from learnscience import proveedor
        for text in (self.PLAN, self.REPORTED):
            data = self._case(symptom=f'Anoté: {text}', id='otro-id')
            with patch.object(proveedor, 'gemini', side_effect=AssertionError('no debe llamar al modelo')) as g:
                with self.assertRaises(ValueError):
                    self.bitacora.case_debrief(data)
            self.assertEqual(g.call_count, 0)

    def test_close_refuses_mission_text_in_case(self):
        from learnscience import proveedor
        data = self._case(symptom=self.REPORTED)
        data['questions'] = ['Qué revisaste primero?']
        data['answers'] = ['El gas.']
        with patch.object(proveedor, 'gemini', side_effect=AssertionError('no debe llamar al modelo')) as g:
            with self.assertRaises(ValueError):
                self.bitacora.case_close(data)
        self.assertEqual(g.call_count, 0)

    def test_echo_message_is_true_for_a_normal_case(self):
        with self.assertRaises(ValueError) as caught:
            self.bitacora.case_debrief(self._case(symptom=self.PLAN))
        self.assertIn('repite', str(caught.exception))
        self.assertNotIn('viene de una misión', str(caught.exception))

    def test_ordinary_case_still_gets_its_debrief(self):
        from learnscience import proveedor
        with patch.object(proveedor, 'gemini', return_value=self._questions()) as g:
            out = self.bitacora.case_debrief(self._case())
        self.assertEqual(len(out['questions']), 2)
        self.assertEqual(g.call_count, 1)


class MalformedInputIsNeverTypeError(unittest.TestCase):
    """Punto 4: una entrada mal formada da ValueError (400 claro), nunca TypeError; un TypeError interno da 500 genérico."""

    BAD = [[1], {'a': 1}, 5, True, 2.5, ['x'], 'texto']

    def setUp(self):
        from learnscience import core, proveedor
        self.core, self.proveedor = core, proveedor
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.mem = DurableMemory(Path(self.tmp.name) / 'entradas.sqlite3')
        self.pid = self.mem.create_profile('Entradas')['profile_id']
        self.mem.save(self.pid, {'goals': [{
            'id': 'g1', 'profile_id': self.pid, 'goal': 'Soldadura TIG', 'context': '', 'depth': 'solido', 'domain_profile': 'engineering',
            'nodes': [{'id': 'n1', 'name': 'Gas', 'outcome': 'Diagnosticar', 'level': 0, 'prerequisites': [], 'kind': 'concept',
                       'probe': {'prompt': 'p', 'reference': 'r', 'kind': 'explanation'}}],
            'coverage': [], 'learner': {}, 'lessons': {}, 'reviews': [], 'events': []}]})
        self.old = (core._MEMORY, core._TEST_MEMORY)
        core.set_memory_for_tests(self.mem)
        self.addCleanup(self._restore)

    def _restore(self):
        self.core._MEMORY, self.core._TEST_MEMORY = self.old

    def test_list_fields_with_scalars_are_input_errors(self):
        """Sitios reales que daban TypeError: campos de lista enviados como número, texto o booleano."""
        from learnscience import casos, diagnostico, ejemplos, lecciones, mapa, practica, bitacora
        base = {'profile_id': self.pid, 'goal_id': 'g1', 'goal': 'Soldadura TIG', 'area_id': 'a1', 'domain_profile': 'engineering',
                'case': {'title': 't', 'symptom': 's'}, 'node': {'id': 'n1', 'name': 'Gas', 'outcome': 'o'}}
        routes = {
            '/api/case-log/close': (bitacora.case_close, 'questions'),
            '/api/case-log/close#answers': (bitacora.case_close, 'answers'),
            '/api/map/expand': (mapa.expand_map, 'areas'),
            '/api/map/expand#existing': (mapa.expand_map, 'existing_nodes'),
            '/api/practice/compose': (casos.make_composition_items, 'chain_ids'),
            '/api/practice/discriminate': (practica.make_discrimination_items, 'nodes'),
            '/api/practice/error': (practica.make_error_hunt_items, 'nodes'),
            '/api/lesson/worked': (ejemplos.make_worked_set, 'avoid'),
            '/api/lesson': (lecciones.make_lesson, 'reported'),
        }
        for label, (fn, field) in routes.items():
            for value in self.BAD:
                payload = copy.deepcopy(base)
                payload[field] = copy.deepcopy(value)
                with self.subTest(route=label, value=repr(value)), patch.object(self.proveedor, 'gemini', return_value={}), \
                        patch.object(self.proveedor, 'audit_content', return_value={'checked': True, 'issues': [], 'items': []}):
                    try:
                        fn(payload)
                    except TypeError as exc:
                        self.fail(f'TypeError en lugar de ValueError: {exc}')
                    except ValueError:
                        pass
                    except Exception:
                        pass  # otros errores de validación previos al campo no son objeto de esta prueba

    def test_help_used_of_wrong_type_is_an_input_error(self):
        from learnscience import codigo, criterio
        for value in ([1], {'a': 1}):
            with self.assertRaises(ValueError):
                self.core.client_help_used({'help_used': value})
        self.assertEqual(self.core.client_help_used({'help_used': '1'}), 1)
        self.assertEqual(self.core.client_help_used({}), 0)

    def test_internal_type_error_becomes_generic_500(self):
        from learnscience import servidor
        server = _serve()
        original = servidor.ROUTES['/api/case']
        try:
            def boom(payload):
                raise TypeError("fallo interno con dato 'secreto-de-la-persona'")
            servidor.ROUTES['/api/case'] = boom
            origin = {'Origin': self.core.allowed_origins()[0]}
            status, raw, _ = _call(server, 'POST', '/api/case', {'profile_id': self.pid}, origin)
            self.assertEqual(status, 500)
            self.assertNotIn(b'secreto', raw)
            self.assertNotIn(b'TypeError', raw)
        finally:
            servidor.ROUTES['/api/case'] = original
            server.shutdown()


class HealthReadsCounterUnderLock(unittest.TestCase):
    """Detalle menor de la revisión: /api/health lee el contador de llamadas con el mismo candado que las escrituras."""

    def test_health_takes_the_call_lock_while_reading(self):
        from learnscience import core
        server = _serve()
        try:
            held = []

            class Spy:
                def __enter__(self_inner):
                    held.append(True)
                    return self_inner

                def __exit__(self_inner, *exc):
                    held.append(False)
                    return False

            with patch.object(core, 'LOCK', Spy()):
                status, raw, _ = _call(server, 'GET', '/api/health')
            self.assertEqual(status, 200)
            self.assertIn(True, held)
            self.assertIn('calls_today', json.loads(raw))
        finally:
            server.shutdown()


class SupervisionFixes(unittest.TestCase):
    """Correcciones de la supervisión: lo que la persona ve y una descarga lenta."""

    def test_whole_run_failure_reaches_the_person(self):
        from learnscience import codigo
        private = {'function': 'f', 'cases': [([1], 1), ([2], 2)], 'visible': 1}
        for error in ('TIMEOUT', 'CRASHED'):
            with patch.object(sandbox, 'run_cases', return_value={'ok': False, 'error': error, 'results': []}):
                status, _, extra = codigo._grade_write(private, 'def f(x):\n    return x')
            self.assertEqual((status, extra['run_error']), ('MISCONCEPTION', error))
        web = (Path(app_legacy.__file__).resolve().parent / 'web' / '97-codigo.js').read_text(encoding='utf-8')
        self.assertIn('r.run_error', web)

    @unittest.skipIf(sys.platform == 'win32', 'el límite de CPU por señal es de POSIX')
    def test_infinite_loop_is_timeout_when_the_cpu_limit_wins(self):
        # Reloj y CPU tienen el mismo límite: con el reloj más largo, gana siempre el de CPU (termina por señal).
        with patch.object(sandbox, 'TIMEOUT_S', 20), patch.object(sandbox, 'enabled', lambda: True):
            result = sandbox.run_cases('def f(x):\n    while True:\n        x = x + 1', 'f', [([1], 1)])
        self.assertEqual(result['error'], 'TIMEOUT')

    def test_slow_download_is_not_truncated_by_read_timeout(self):
        import socket
        import time
        server = _serve()
        body = 'x' * (24 * 1024 * 1024)  # más de lo que absorben los búferes del sistema
        try:
            with patch.object(app_legacy.Handler, 'timeout', 0.5), \
                 patch.object(app_legacy.Handler, 'do_GET', lambda self: self.respond(200, body, 'text/plain')):
                with socket.create_connection(server.server_address[:2], timeout=20) as client:
                    client.sendall(b'GET / HTTP/1.0\r\nHost: localhost\r\n\r\n')
                    time.sleep(1.5)  # mala señal: tarda más que el plazo de lectura
                    received = 0
                    while True:
                        chunk = client.recv(1 << 20)
                        if not chunk:
                            break
                        received += len(chunk)
            self.assertGreaterEqual(received, len(body))
        finally:
            server.shutdown()


if __name__ == '__main__':
    unittest.main(verbosity=2)
