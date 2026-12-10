"""latex_coverage_v2 en el servidor: cada comando nuevo cuya inicial JSON convierte en control (t, n, r) se repara tras json.loads.

No contacta ningún proveedor: solo parsea texto de modelo crudo.
"""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import app_legacy as app

# Comandos nuevos cuya primera letra es t, n o r (\t, \n, \r tras json.loads). \b y \f se reparan siempre.
NEW_CONTROL_COMMANDS = ['tan', 'tau', 'text', 'textstyle', 'textrm', 'theta', 'tilde', 'times', 'to', 'therefore',
                        'tfrac', 'nabla', 'neg', 'neq', 'ne', 'notin', 'nu', 'rho', 'right', 'rightarrow', 'rangle',
                        'rfloor', 'rceil']


class CoverageRepair(unittest.TestCase):
    def test_each_new_command_is_repaired_after_json_decoding(self):
        for name in NEW_CONTROL_COMMANDS:
            with self.subTest(command=name):
                raw = '{"prompt": "\\' + name + ' x"}'
                value = app.repair_latex_escapes(app._parse_model_json(raw))['prompt']
                self.assertEqual(value, '\\' + name + ' x')

    def test_unknown_control_letter_run_is_not_repaired(self):
        raw = '{"prompt": "\\tabla x"}'
        value = app.repair_latex_escapes(app._parse_model_json(raw))['prompt']
        self.assertEqual(value, '\tabla x')

    def test_every_new_command_is_in_the_server_table(self):
        for name in NEW_CONTROL_COMMANDS:
            self.assertIn(name, app.LATEX_COMMAND_NAMES)


if __name__ == '__main__':
    unittest.main(verbosity=1)
