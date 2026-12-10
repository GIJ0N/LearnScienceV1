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
                # Dentro de $…$ (contexto matemático): las rachas de una letra (\\to, \\ne, \\nu) solo se reparan así.
                raw = '{"prompt": "$\\' + name + ' x$"}'
                value = app.repair_latex_escapes(app._parse_model_json(raw))['prompt']
                self.assertEqual(value, '$\\' + name + ' x$')

    def test_unknown_control_letter_run_is_not_repaired(self):
        raw = '{"prompt": "\\tabla x"}'
        value = app.repair_latex_escapes(app._parse_model_json(raw))['prompt']
        self.assertEqual(value, '\tabla x')

    def test_single_letter_run_is_not_restored_in_prose(self):
        # Limitación documentada: «\n» de un salto real seguido de «e», «u» u «o» NO se convierte en \ne, \nu, \to en prosa.
        for raw in ['línea\ne sola', 'una\nu sola', 'Opción\no bien']:
            with self.subTest(value=raw):
                self.assertEqual(app.repair_latex_escapes(raw), raw)

    def test_single_letter_run_is_restored_when_the_value_is_math(self):
        self.assertEqual(app.repair_latex_escapes('$x=\ne y$'), '$x=\\ne y$')
        self.assertEqual(app.repair_latex_escapes('$\\nu$'), '$\\nu$')
        self.assertEqual(app.repair_latex_escapes('\\frac\nu'), '\\frac\\nu')

    def test_every_new_command_is_in_the_server_table(self):
        for name in NEW_CONTROL_COMMANDS:
            self.assertIn(name, app.LATEX_COMMAND_NAMES)


if __name__ == '__main__':
    unittest.main(verbosity=1)
