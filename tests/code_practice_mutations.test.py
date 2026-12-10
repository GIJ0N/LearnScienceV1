"""code_practice_v1: mutaciones. Cada defecto se aplica a una copia del repo y los tests de código deben fallar.

Si una mutación sobrevive, el test que la debía cazar no protege la regla: el fallo se reporta aquí.
"""
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SANDBOX = 'learnscience/sandbox.py'
CODIGO = 'learnscience/codigo.py'
SANDBOX_TESTS = 'tests/code_practice_sandbox.test.py'
BACKEND_TESTS = 'tests/code_practice_backend.test.py'

MUTATIONS = [
    ('permitir import', [(SANDBOX, 'ALLOWED_NODES = (\n', 'ALLOWED_NODES = (ast.Import, ast.ImportFrom, ast.alias,\n')], [SANDBOX_TESTS]),
    ('quitar el tiempo límite', [(SANDBOX, 'timeout=TIMEOUT_S', 'timeout=20'), (SANDBOX, 'CPU_LIMIT_S = 2', 'CPU_LIMIT_S = 20')], [SANDBOX_TESTS]),
    ('usar la salida del modelo como clave', [(CODIGO, "    expected = run.get('stdout') or ''", "    expected = str(raw.get('output') or '')")], [BACKEND_TESTS]),
    ('contar la ayuda como evidencia', [(CODIGO, "bool(kind == 'write' and status == 'CORRECT' and help_used == 0)", "bool(kind == 'write' and status == 'CORRECT')")], [BACKEND_TESTS]),
    ('revelar los casos ocultos', [(CODIGO, "        if index < private['visible']:", "        if True:")], [BACKEND_TESTS]),
    ('contar reintentos como evidencia', [(CODIGO, 'first_per_item=True)', 'first_per_item=False)')], [BACKEND_TESTS]),
    ('ignorar el apagado de la ejecución', [(CODIGO, "    if not sandbox.enabled():\n        raise ValueError(RUN_DISABLED)  # antes de llamar al modelo",
                                             "    if False:\n        raise ValueError(RUN_DISABLED)  # antes de llamar al modelo")], [BACKEND_TESTS]),
]


def _copy_repo(dst):
    shutil.copytree(ROOT, dst, ignore=shutil.ignore_patterns('.git', '__pycache__', 'node_modules'))


def _run(repo, test_files):
    for name in test_files:
        proc = subprocess.run([sys.executable, name], cwd=repo, capture_output=True, text=True, timeout=240)
        if proc.returncode != 0:
            return False
    return True


class Mutations(unittest.TestCase):
    def test_unmutated_copy_passes(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / 'repo'
            _copy_repo(repo)
            self.assertTrue(_run(repo, [SANDBOX_TESTS, BACKEND_TESTS]), 'la copia sin mutar debe pasar')

    def test_every_mutation_is_caught(self):
        survivors = []
        for label, edits, tests in MUTATIONS:
            with self.subTest(mutation=label), tempfile.TemporaryDirectory() as tmp:
                repo = Path(tmp) / 'repo'
                _copy_repo(repo)
                for rel, old, new in edits:
                    path = repo / rel
                    text = path.read_text(encoding='utf-8')
                    self.assertEqual(text.count(old), 1, 'la mutación debe encontrar exactamente un sitio en ' + rel + ': ' + label)
                    path.write_text(text.replace(old, new, 1), encoding='utf-8')
                if _run(repo, tests):
                    survivors.append(label)
        self.assertEqual(survivors, [], 'mutaciones que los tests no detectaron: ' + ', '.join(survivors))


if __name__ == '__main__':
    unittest.main()
