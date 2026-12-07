"""refactor_r1: el HTML servido en / contiene exactamente app.js, leído del disco al arrancar."""
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import app_legacy as app  # noqa: E402
import hosting  # noqa: E402


def served_html():
    # Mismo cálculo que el manejador de "/" en app_legacy.py.
    return app.HTML.replace('</title>', '</title>' + hosting.HEAD_EXTRA, 1)


class ServedHtmlAppJsTest(unittest.TestCase):
    def setUp(self):
        self.app_js = (ROOT / 'app.js').read_bytes().decode('utf-8')
        self.block = '<script>' + self.app_js + '</script>'

    def test_served_html_embeds_app_js_exactly_once(self):
        self.assertEqual(served_html().count(self.block), 1)
        self.assertEqual(app.HTML.count(self.block), 1)

    def test_template_marker_is_replaced(self):
        self.assertNotIn(app.APP_JS_MARKER, app.HTML)
        self.assertNotIn(app.APP_JS_MARKER, served_html())

    def test_loader_reads_the_file_next_to_app_legacy(self):
        self.assertEqual(app.APP_JS_PATH.resolve(), (ROOT / 'app.js').resolve())
        self.assertEqual(app.load_app_js(), self.app_js)

    def test_loader_canonicalizes_line_endings_to_lf(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'app.js'
            path.write_bytes('a\r\nb\rc\n'.encode('utf-8'))
            self.assertEqual(app.load_app_js(path), 'a\nb\nc\n')

    def test_missing_app_js_fails_with_clear_spanish_message(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(RuntimeError) as ctx:
                app.load_app_js(Path(tmp) / 'app.js')
            self.assertIn('Falta app.js junto a app_legacy.py', str(ctx.exception))

    def test_no_static_route_for_app_js(self):
        # El HTML solo cambia dentro de "/": ningún archivo del disco se sirve en rutas nuevas.
        from _src import backend_source
        source = backend_source()
        for route in ('/app.js', '/static/app.js', '/index.html'):
            self.assertNotIn("'" + route + "'", source)


if __name__ == '__main__':
    unittest.main(verbosity=2)
