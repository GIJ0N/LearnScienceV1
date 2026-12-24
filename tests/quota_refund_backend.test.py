"""quota_refund_v1: una llamada al modelo que falla por red o por error del proveedor no descuenta cuota diaria.
Una respuesta recibida sí cuenta, aunque el contenido se rechace después. Sin red: urlopen simulado."""
import http.client
import io
import sys
import unittest
import urllib.error
from datetime import date
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from learnscience import core, proveedor  # noqa: E402

SCHEMA = {'type': 'object', 'properties': {'ok': {'type': 'boolean'}}}


class QuotaRefund(unittest.TestCase):
    def setUp(self):
        self.key = date.today().isoformat()
        core.CALLS.clear()
        core.FAILED_CALLS.clear()

    def used(self):
        return core.CALLS[self.key]

    def run_gemini(self, side_effect):
        with patch.dict('os.environ', {'GEMINI_API_KEY': 'clave-de-prueba'}), patch.object(proveedor.urllib.request, 'urlopen', side_effect=side_effect):
            try:
                proveedor.gemini('x', SCHEMA, max_tokens=50)
            except ValueError:
                pass

    def test_network_error_does_not_charge(self):
        self.run_gemini(urllib.error.URLError('sin red'))
        self.assertEqual(self.used(), 0)

    def test_timeout_does_not_charge(self):
        self.run_gemini(TimeoutError('tardó'))
        self.assertEqual(self.used(), 0)

    def test_provider_http_error_does_not_charge(self):
        err = urllib.error.HTTPError('u', 500, 'fallo', {}, io.BytesIO(b'{}'))
        self.run_gemini(err)
        self.assertEqual(self.used(), 0)

    def test_socket_error_does_not_charge(self):
        # lote 1b R7: un OSError genérico (reset de conexión) también es fallo del proveedor.
        self.run_gemini(ConnectionResetError('reset'))
        self.assertEqual(self.used(), 0)

    def test_http_exception_does_not_charge(self):
        # lote 1b R7: respuesta truncada o mal formada (http.client.HTTPException) no descuenta cuota.
        self.run_gemini(http.client.IncompleteRead(b''))
        self.assertEqual(self.used(), 0)

    def test_anthropic_failures_do_not_charge(self):
        import os as _os
        for error in (ConnectionResetError('reset'), http.client.IncompleteRead(b''), urllib.error.URLError('sin red')):
            with patch.dict('os.environ', {'ANTHROPIC_API_KEY': 'clave-de-prueba'}), patch.object(proveedor.urllib.request, 'urlopen', side_effect=error):
                with self.assertRaises(ValueError):
                    proveedor._anthropic_call('x', SCHEMA, max_tokens=50)
        self.assertEqual(self.used(), 0)

    def test_failed_calls_have_a_separate_daily_cap(self):
        # lote 1b R7: los fallos no gastan cuota, pero tampoco se pueden repetir sin límite.
        for _ in range(core.FAILED_LIMIT):
            self.run_gemini(urllib.error.URLError('sin red'))
        self.assertEqual(core.FAILED_CALLS[self.key], core.FAILED_LIMIT)
        with patch.dict('os.environ', {'GEMINI_API_KEY': 'clave-de-prueba'}), patch.object(proveedor.urllib.request, 'urlopen') as opened:
            with self.assertRaises(ValueError) as caught:
                proveedor.gemini('x', SCHEMA, max_tokens=50)
        self.assertFalse(opened.called, 'no debe llamar al proveedor tras el tope de fallos')
        self.assertIn('fallidos', str(caught.exception))
        self.assertEqual(self.used(), 0)

    def test_answered_call_still_charges(self):
        import json as _json
        body = {'candidates': [{'content': {'parts': [{'text': _json.dumps({'ok': False})}]}, 'finishReason': 'STOP'}], 'usageMetadata': {}}
        with patch.dict('os.environ', {'GEMINI_API_KEY': 'clave-de-prueba'}), patch.object(proveedor.urllib.request, 'urlopen', return_value=_Json(body)):
            proveedor.gemini('x', SCHEMA, max_tokens=50)
        self.assertEqual(self.used(), 1)


class _Json:
    def __init__(self, body): self.body = body
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def read(self): import json; return json.dumps(self.body).encode()


if __name__ == '__main__':
    unittest.main()
