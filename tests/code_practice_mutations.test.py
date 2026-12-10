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
FRONT_TESTS = 'tests/code_practice.test.js'
DELAYED_TESTS = 'tests/code_delayed.test.js'
PARTS = 'web/70-mapa-plan-senales.js'

MUTATIONS = [
    ('permitir import', [(SANDBOX, 'ALLOWED_NODES = (\n', 'ALLOWED_NODES = (ast.Import, ast.ImportFrom, ast.alias,\n')], [SANDBOX_TESTS]),
    ('quitar el tiempo límite', [(SANDBOX, 'timeout=TIMEOUT_S', 'timeout=20'), (SANDBOX, 'CPU_LIMIT_S = 2', 'CPU_LIMIT_S = 20')], [SANDBOX_TESTS]),
    ('usar la salida del modelo como clave', [(CODIGO, "    expected = run.get('stdout') or ''", "    expected = str(raw.get('output') or '')")], [BACKEND_TESTS]),
    ('contar la ayuda como evidencia', [(CODIGO, "bool(kind == 'write' and status == 'CORRECT' and help_used == 0)", "bool(kind == 'write' and status == 'CORRECT')")], [BACKEND_TESTS]),
    ('revelar los casos ocultos', [(CODIGO, "        if index < private['visible']:", "        if True:")], [BACKEND_TESTS]),
    ('contar reintentos como evidencia', [(CODIGO, 'first_per_item=True)', 'first_per_item=False)')], [BACKEND_TESTS]),
    ('ignorar el apagado de la ejecución', [(CODIGO, "    if not sandbox.enabled():\n        raise ValueError(RUN_DISABLED)  # antes de llamar al modelo",
                                             "    if False:\n        raise ValueError(RUN_DISABLED)  # antes de llamar al modelo")], [BACKEND_TESTS]),
    ('quitar el límite de memoria del hijo (RLIMIT_AS)', [(SANDBOX, 'resource.setrlimit(resource.RLIMIT_AS, (payload["mem"], payload["mem"]))', 'None')], [SANDBOX_TESTS]),
    ('pasar el entorno del padre al hijo', [(SANDBOX, 'env=child_env(), shell=False', 'env=dict(os.environ), shell=False')], [SANDBOX_TESTS]),
    ('no reintentar la salida (sin prueba de determinismo en predecir)', [(CODIGO, "    if (run.get('stdout'), run.get('ok')) != (again.get('stdout'), again.get('ok')):",
                                                                       "    if False:")], [BACKEND_TESTS]),
    ('no comparar dos veces la referencia', [(CODIGO, "    if json.dumps(first.get('results'), sort_keys=True) != json.dumps(second.get('results'), sort_keys=True):",
                                              "    if False:")], [BACKEND_TESTS]),
    ('igualdad sin tipo (True igual a 1)', [(CODIGO, "    if isinstance(got, bool) or isinstance(expected, bool):\n        return isinstance(got, bool) and isinstance(expected, bool) and got == expected\n    return _number(got) and _number(expected) and got == expected",
                                              "    return got == expected")], [BACKEND_TESTS]),
    ('confirmar con código de otro evaluador', [(PARTS, "(e.production_kind==='code_tests'&&e.evaluator_version==='code-tests-v1'&&Number(e.code_cases)>=4)",
                                                 "(e.production_kind==='code_tests'&&Number(e.code_cases)>=4)")], [DELAYED_TESTS]),
]


def _copy_repo(dst):
    shutil.copytree(ROOT, dst, ignore=shutil.ignore_patterns('.git', '__pycache__', 'node_modules'))


def _run(repo, test_files):
    for name in test_files:
        command = ['node', name] if name.endswith('.js') else [sys.executable, name]
        proc = subprocess.run(command, cwd=repo, capture_output=True, text=True, timeout=240)
        if proc.returncode != 0:
            return False
    return True


def _rebuild(repo):
    subprocess.run([sys.executable, 'tools/build_app_js.py'], cwd=repo, capture_output=True, text=True, timeout=120, check=True)


class Mutations(unittest.TestCase):
    def test_unmutated_copy_passes(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / 'repo'
            _copy_repo(repo)
            self.assertTrue(_run(repo, [SANDBOX_TESTS, BACKEND_TESTS, FRONT_TESTS, DELAYED_TESTS]), 'la copia sin mutar debe pasar')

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
                if any(rel.startswith('web/') for rel, _, _ in edits):
                    _rebuild(repo)  # app.js es la concatenación de web/: la copia debe reconstruirla
                if _run(repo, tests):
                    survivors.append(label)
        self.assertEqual(survivors, [], 'mutaciones que los tests no detectaron: ' + ', '.join(survivors))


if __name__ == '__main__':
    unittest.main()
