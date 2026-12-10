"""code_practice_v1: lista blanca de AST y ejecución en subproceso (learnscience/sandbox.py)."""
import os
import subprocess
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from learnscience import sandbox


FORBIDDEN = [
    'import os',
    'from os import path',
    'x = ().__class__',
    'x = "a".__len__',
    'open("f.txt")',
    'eval("1")',
    'exec("1")',
    'compile("1", "", "eval")',
    'getattr(1, "real")',
    'setattr(1, "a", 2)',
    '__import__("os")',
    'input()',
    'class A:\n    pass',
    'try:\n    pass\nexcept Exception:\n    pass',
    'with open("x") as f:\n    pass',
    'raise ValueError("x")',
    'def f():\n    global y\n    y = 1',
    'def f():\n    x = 1\n    def g():\n        nonlocal x\n        x = 2',
    'def f():\n    yield 1',
    'async def f():\n    pass',
    '@dec\ndef f():\n    pass',
    '"{0.__class__}".format(1)',
    'print(str.mro)',
    'x = 1\nprint(x._x)',
]

ALLOWED = [
    'def f(n):\n    return [i * i for i in range(n)]\nprint(f(3))',
    'total = 0\nfor i in range(4):\n    total += i\nprint(f"total={total}")',
    'n = 0\nwhile n < 3:\n    n += 1\n    if n == 2:\n        break\nprint(n)',
    'words = "a b".split()\nprint(sorted(words, reverse=True))',
    'd = {"a": 1}\nd.update({"b": 2})\nprint(sorted(d.items()))',
    'xs = [3, 1, 2]\nxs.append(4)\nprint(xs[1:3], len(xs), max(xs))',
    'f = lambda x: x + 1\nprint(f(2), abs(-3), round(2.5), str(4), int("5"))',
    'print(", ".join(["a", "b"]).upper())',
]


class Gate(unittest.TestCase):
    def test_disabled_by_default(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertFalse(sandbox.enabled())
            with self.assertRaises(ValueError) as ctx:
                sandbox.run('print(1)')
            self.assertIn('CODE_RUN_DISABLED', str(ctx.exception))

    def test_enabled_only_with_exact_flag(self):
        with patch.dict(os.environ, {'LEARNSCIENCE_CODE_RUN': '0'}, clear=True):
            self.assertFalse(sandbox.enabled())
        with patch.dict(os.environ, {'LEARNSCIENCE_CODE_RUN': '1'}, clear=True):
            self.assertTrue(sandbox.enabled())

    def test_static_subprocess_flags(self):
        self.assertIn('-I', sandbox.COMMAND_FLAGS)
        self.assertIn('-S', sandbox.COMMAND_FLAGS)
        self.assertEqual(sandbox.TIMEOUT_S, 2)
        self.assertEqual(sandbox.OUTPUT_LIMIT, 10240)

    def test_posix_child_env_is_empty(self):
        with patch.object(sandbox.sys, 'platform', 'linux'):
            self.assertEqual(sandbox.child_env(), {})

    def test_windows_child_env_has_only_systemroot(self):
        with patch.object(sandbox.sys, 'platform', 'win32'), patch.dict(os.environ, {'SYSTEMROOT': 'C:\\WINDOWS', 'LS_SECRET': 'x'}, clear=True):
            self.assertEqual(sandbox.child_env(), {'SYSTEMROOT': 'C:\\WINDOWS'})

    def test_windows_job_info_sets_memory_and_kill_on_close(self):
        info = sandbox._job_info()
        flags = info.BasicLimitInformation.LimitFlags
        self.assertTrue(flags & sandbox.JOB_OBJECT_LIMIT_PROCESS_MEMORY)
        self.assertTrue(flags & sandbox.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE)
        self.assertEqual(info.ProcessMemoryLimit, 256 * 1024 * 1024)

    def test_windows_limit_failure_is_fail_closed(self):
        class Proc:
            _handle = 1234

        class Kernel:
            def __init__(self, job, info_ok, assign_ok):
                self.job, self.info_ok, self.assign_ok = job, info_ok, assign_ok
                self.CreateJobObjectW = lambda *a: job
                self.SetInformationJobObject = lambda *a: info_ok
                self.AssignProcessToJobObject = lambda *a: assign_ok
                self.CloseHandle = lambda *a: 1

        cases = [Kernel(0, 1, 1), Kernel(7, 0, 1), Kernel(7, 1, 0)]
        for kernel in cases:
            with self.subTest(job=kernel.job, info=kernel.info_ok, assign=kernel.assign_ok):
                with patch.object(sandbox.sys, 'platform', 'win32'), patch.object(sandbox, '_kernel32', return_value=kernel):
                    with self.assertRaises(ValueError) as ctx:
                        sandbox._limit_process(Proc())
                self.assertEqual(str(ctx.exception), sandbox.MEMORY_MSG)

    def test_windows_without_kernel_api_fails_closed(self):
        with patch.object(sandbox.sys, 'platform', 'win32'):
            with self.assertRaises(ValueError) as ctx:
                sandbox._limit_process(MagicMock())
        self.assertIn('No se pudo limitar la memoria', str(ctx.exception))

    def test_memory_limit_that_cannot_be_set_refuses_to_run(self):
        if os.name != 'posix':
            self.skipTest('en POSIX: el límite de memoria lo fija el hijo con setrlimit')
        with patch.dict(os.environ, {'LEARNSCIENCE_CODE_RUN': '1'}), patch.object(sandbox, 'MEMORY_LIMIT', 2 ** 70):
            with self.assertRaises(ValueError) as ctx:
                sandbox.run('print(1)')
        self.assertEqual(str(ctx.exception), sandbox.MEMORY_MSG)

    def test_child_never_receives_the_parent_environment(self):
        real = subprocess.Popen
        seen = {}

        def spy(*args, **kwargs):
            seen.update(kwargs)
            return real(*args, **kwargs)

        with patch.dict(os.environ, {'LS_SECRET': 'valor-privado', 'LEARNSCIENCE_CODE_RUN': '1'}):
            with patch.object(sandbox.subprocess, 'Popen', side_effect=spy):
                result = sandbox.run('print(2)')
        self.assertTrue(result['ok'])
        self.assertNotIn('LS_SECRET', seen['env'])
        self.assertEqual(seen['env'], sandbox.child_env())


class Whitelist(unittest.TestCase):
    def test_every_forbidden_construct_is_rejected_with_a_message(self):
        for src in FORBIDDEN:
            with self.subTest(src=src):
                with self.assertRaises(ValueError) as ctx:
                    sandbox.check_source(src)
                self.assertTrue(str(ctx.exception).strip(), 'el rechazo debe explicar qué no está permitido')

    def test_allowed_programs_pass(self):
        for src in ALLOWED:
            with self.subTest(src=src):
                sandbox.check_source(src)

    def test_syntax_error_is_rejected(self):
        with self.assertRaises(ValueError):
            sandbox.check_source('def f(:')


class Execution(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {'LEARNSCIENCE_CODE_RUN': '1'}, clear=False)
        self.env.start()

    def tearDown(self):
        self.env.stop()

    def test_prints_real_output(self):
        result = sandbox.run('print(1 + 2)')
        self.assertTrue(result['ok'])
        self.assertEqual(result['stdout'], '3\n')

    def test_infinite_loop_times_out_quickly(self):
        started = time.monotonic()
        result = sandbox.run('while True:\n    pass')
        self.assertLess(time.monotonic() - started, 10, 'el tiempo límite debe cortar el proceso')
        self.assertFalse(result['ok'])
        self.assertEqual(result['error'], 'TIMEOUT')

    @unittest.skipUnless(os.name == 'posix', 'en Windows el límite lo pone el Job Object')
    def test_gigabyte_allocation_hits_the_memory_limit(self):
        result = sandbox.run('a = "a" * 10 ** 9\nprint(len(a))')
        self.assertFalse(result['ok'])
        self.assertEqual(result.get('message'), 'MemoryError')

    def test_huge_output_is_truncated(self):
        result = sandbox.run('print("x" * 200000)')
        self.assertTrue(result['ok'])
        self.assertTrue(result['truncated'])
        self.assertLessEqual(len(result['stdout']), sandbox.OUTPUT_LIMIT)

    def test_runtime_error_is_reported_not_raised(self):
        result = sandbox.run('print(1 / 0)')
        self.assertFalse(result['ok'])
        self.assertEqual(result['error'], 'RUNTIME')

    def test_program_cannot_import_os_to_read_the_environment(self):
        os.environ['LS_SECRET_PROBE'] = 'visible'
        try:
            result = sandbox.run('print(1)')
        finally:
            os.environ.pop('LS_SECRET_PROBE', None)
        self.assertTrue(result['ok'])
        self.assertNotIn('LS_SECRET_PROBE', result['stdout'])

    def test_call_cases_return_values(self):
        result = sandbox.run_cases('def suma(a, b):\n    return a + b', 'suma', [[[1, 2], 3], [[2, 2], 5]])
        self.assertEqual(result['results'], [{'ok': True, 'got': 3}, {'ok': True, 'got': 4}])


if __name__ == '__main__':
    unittest.main()
