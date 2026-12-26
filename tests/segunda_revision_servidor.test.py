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


if __name__ == '__main__':
    unittest.main(verbosity=2)
