"""code_practice_v1: lista blanca de AST y ejecución en subproceso.

Todo código (del modelo o del aprendiz) pasa por check_source antes de ejecutarse. La ejecución está apagada
salvo LEARNSCIENCE_CODE_RUN=1: el servidor ejecuta código de su PC, así que solo debe activarse en un servidor
de una sola persona. El subproceso corre con `python -I -S`, con el entorno mínimo de su plataforma, directorio
temporal vacío, límite de tiempo, de CPU y de memoria, y salida acotada. Los límites fallan cerrado: si no
se pueden establecer, no se ejecuta nada.

Memoria: en POSIX la fija el propio hijo con setrlimit; en Windows el padre asigna el hijo a un Job Object con
límite de memoria antes de enviarle el código (ver _limit_process).
"""
import ast
import ctypes
import json
import os
import subprocess
import sys
import tempfile
import time

FLAG_NAME = 'LEARNSCIENCE_CODE_RUN'
TIMEOUT_S = 2
OUTPUT_LIMIT = 10240
CPU_LIMIT_S = 2
MEMORY_LIMIT = 256 * 1024 * 1024
SOURCE_LIMIT = 4000
COMMAND_FLAGS = ('-I', '-S')
MEMORY_MSG = 'No se pudo limitar la memoria; la ejecución de código está desactivada.'
DISABLED_MSG = 'CODE_RUN_DISABLED: la ejecución de código está apagada en este servidor.'

ALLOWED_BUILTINS = ('print', 'len', 'range', 'sum', 'min', 'max', 'sorted', 'reversed', 'enumerate', 'zip', 'abs', 'round',
                    'int', 'float', 'str', 'bool', 'list', 'dict', 'set', 'tuple', 'any', 'all', 'isinstance', 'map', 'filter')
ALLOWED_METHODS = frozenset({
    'upper', 'lower', 'strip', 'lstrip', 'rstrip', 'split', 'join', 'replace', 'startswith', 'endswith', 'find', 'count',
    'isdigit', 'isalpha', 'title', 'capitalize', 'zfill',
    'append', 'extend', 'pop', 'insert', 'index', 'sort', 'reverse', 'copy', 'clear', 'remove',
    'keys', 'values', 'items', 'get', 'update', 'setdefault',
    'add', 'discard', 'union', 'intersection', 'difference',
})
ALLOWED_NODES = (
    ast.Module, ast.Expr, ast.Assign, ast.AugAssign, ast.Name, ast.Load, ast.Store, ast.Constant, ast.BinOp, ast.UnaryOp,
    ast.BoolOp, ast.Compare, ast.IfExp, ast.If, ast.For, ast.While, ast.Break, ast.Continue, ast.FunctionDef, ast.Return,
    ast.Lambda, ast.arguments, ast.arg, ast.List, ast.Tuple, ast.Dict, ast.Set, ast.ListComp, ast.SetComp, ast.DictComp,
    ast.GeneratorExp, ast.comprehension, ast.Subscript, ast.Slice, ast.Call, ast.keyword, ast.Attribute, ast.JoinedStr,
    ast.FormattedValue, ast.Pass, ast.Starred,
    ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow, ast.And, ast.Or, ast.Not, ast.USub, ast.UAdd,
    ast.Eq, ast.NotEq, ast.Lt, ast.LtE, ast.Gt, ast.GtE, ast.In, ast.NotIn, ast.Is, ast.IsNot,
)
# Nombres que se rechazan aunque el programa los defina: son puertas de escape clásicas.
FORBIDDEN_NAMES = frozenset({'eval', 'exec', 'open', 'compile', 'getattr', 'setattr', 'delattr', 'input', 'globals', 'locals', 'vars', 'dir'})
SPANISH = {
    'Import': 'import', 'ImportFrom': 'import', 'ClassDef': 'class', 'Try': 'try', 'With': 'with', 'Raise': 'raise',
    'Global': 'global', 'Nonlocal': 'nonlocal', 'Yield': 'yield', 'YieldFrom': 'yield', 'Await': 'async/await',
    'AsyncFunctionDef': 'async', 'AsyncFor': 'async', 'AsyncWith': 'async', 'Delete': 'del', 'Assert': 'assert',
    'Match': 'match', 'Lambda': 'lambda', 'NamedExpr': 'asignación con :=', 'TypeAlias': 'type',
}

WRAPPER = r'''
import sys, json, io, builtins, os
payload = json.loads(sys.stdin.read())
def _limits_ok():
    # POSIX: límites de CPU y memoria del propio proceso. Windows: el padre pone un Job Object antes de enviar el código.
    if os.name != "posix":
        return True
    try:
        import resource
        resource.setrlimit(resource.RLIMIT_CPU, (payload["cpu"], payload["cpu"]))
        resource.setrlimit(resource.RLIMIT_AS, (payload["mem"], payload["mem"]))
        return True
    except (ImportError, ValueError, OSError, OverflowError):
        return False
if not _limits_ok():
    sys.stdout.write(json.dumps({"ok": False, "error": "NO_MEMORY_LIMIT", "stdout": "", "truncated": False, "results": []}))
    sys.exit(0)
class _Cap(object):
    def __init__(self):
        self.buf = []
        self.n = 0
        self.truncated = False
    def write(self, text):
        text = str(text)
        room = payload["limit"] - self.n
        if room <= 0:
            self.truncated = True
        elif len(text) > room:
            self.buf.append(text[:room]); self.n += room; self.truncated = True
        else:
            self.buf.append(text); self.n += len(text)
        return len(text)
    def flush(self):
        pass
cap = _Cap()
real_out = sys.stdout
sys.stdout = cap
allowed = dict((name, getattr(builtins, name)) for name in payload["builtins"])
result = {"ok": True, "error": None, "results": []}
try:
    env = {"__builtins__": allowed, "__name__": "__prog__"}
    exec(compile(payload["src"], "prog.py", "exec"), env)
    for call in payload.get("calls", []):
        try:
            value = env[call["fn"]](*call["args"])
            result["results"].append({"ok": True, "got": json.loads(json.dumps(value))})
        except Exception as exc:
            result["results"].append({"ok": False, "error": type(exc).__name__})
except Exception as exc:
    result["ok"] = False
    result["error"] = "RUNTIME"
    result["message"] = type(exc).__name__
finally:
    sys.stdout = real_out
result["stdout"] = "".join(cap.buf)
result["truncated"] = cap.truncated
sys.stdout.write(json.dumps(result, ensure_ascii=False))
'''


def enabled():
    return os.environ.get(FLAG_NAME) == '1'


def child_env():
    """Entorno del hijo: vacío salvo en Windows, donde Python necesita SYSTEMROOT. Nunca el entorno del padre."""
    if sys.platform == 'win32':
        return {'SYSTEMROOT': os.environ.get('SYSTEMROOT') or 'C:\\Windows'}
    return {}


def _label(node):
    name = type(node).__name__
    return SPANISH.get(name, name)


def check_source(src):
    """Lanza ValueError con el motivo si el código usa algo fuera de la lista blanca."""
    if not isinstance(src, str) or not src.strip():
        raise ValueError('El código está vacío.')
    if len(src) > SOURCE_LIMIT:
        raise ValueError('El código es demasiado largo para este ejercicio.')
    try:
        tree = ast.parse(src, filename='prog.py', mode='exec')
    except SyntaxError as error:
        raise ValueError('El código no es Python válido: línea ' + str(error.lineno or '?') + '.')
    for node in ast.walk(tree):
        if not isinstance(node, ALLOWED_NODES):
            raise ValueError('No se permite «' + _label(node) + '» en este ejercicio.')
        if isinstance(node, ast.FunctionDef) and node.decorator_list:
            raise ValueError('No se permiten decoradores en este ejercicio.')
        if isinstance(node, ast.Name):
            if node.id.startswith('_') or node.id in FORBIDDEN_NAMES:
                raise ValueError('No se permite usar el nombre «' + node.id + '» en este ejercicio.')
        if isinstance(node, ast.Attribute):
            if '_' in node.attr or node.attr not in ALLOWED_METHODS:
                raise ValueError('No se permite el atributo «' + node.attr + '» en este ejercicio.')
        if isinstance(node, ast.arg) and node.arg.startswith('_'):
            raise ValueError('No se permite el nombre «' + node.arg + '» en este ejercicio.')
        if isinstance(node, ast.FunctionDef) and node.name.startswith('_'):
            raise ValueError('No se permite el nombre «' + node.name + '» en este ejercicio.')
    return tree


# Windows: Job Object con límite de memoria por proceso y muerte del hijo al cerrar el job.
class _IoCounters(ctypes.Structure):
    _fields_ = [('ReadOperationCount', ctypes.c_ulonglong), ('WriteOperationCount', ctypes.c_ulonglong),
                ('OtherOperationCount', ctypes.c_ulonglong), ('ReadTransferCount', ctypes.c_ulonglong),
                ('WriteTransferCount', ctypes.c_ulonglong), ('OtherTransferCount', ctypes.c_ulonglong)]


class _BasicLimit(ctypes.Structure):
    _fields_ = [('PerProcessUserTimeLimit', ctypes.c_longlong), ('PerJobUserTimeLimit', ctypes.c_longlong),
                ('LimitFlags', ctypes.c_uint32), ('MinimumWorkingSetSize', ctypes.c_size_t), ('MaximumWorkingSetSize', ctypes.c_size_t),
                ('ActiveProcessLimit', ctypes.c_uint32), ('Affinity', ctypes.c_size_t), ('PriorityClass', ctypes.c_uint32),
                ('SchedulingClass', ctypes.c_uint32)]


class _ExtendedLimit(ctypes.Structure):
    _fields_ = [('BasicLimitInformation', _BasicLimit), ('IoInfo', _IoCounters), ('ProcessMemoryLimit', ctypes.c_size_t),
                ('JobMemoryLimit', ctypes.c_size_t), ('PeakProcessMemoryUsed', ctypes.c_size_t), ('PeakJobMemoryUsed', ctypes.c_size_t)]


JOB_OBJECT_LIMIT_PROCESS_MEMORY = 0x00000100
JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000
JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS = 9


def _job_info():
    info = _ExtendedLimit()
    info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_PROCESS_MEMORY | JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    info.ProcessMemoryLimit = MEMORY_LIMIT
    return info


def _kernel32():
    return ctypes.WinDLL('kernel32', use_last_error=True)


def _limit_process(proc):
    """Windows: asigna el hijo a un Job Object con límite de memoria. Falla cerrado: cualquier fallo lanza ValueError.

    En POSIX no hace nada: el límite lo fija el hijo (ver WRAPPER). Devuelve (kernel, job) para cerrarlo después.
    """
    if sys.platform != 'win32':
        return None
    try:
        kernel = _kernel32()
        kernel.CreateJobObjectW.restype = ctypes.c_void_p
        kernel.CreateJobObjectW.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
        job = kernel.CreateJobObjectW(None, None)
        if not job:
            raise OSError('CreateJobObjectW')
        info = _job_info()
        if not kernel.SetInformationJobObject(ctypes.c_void_p(job), JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS,
                                              ctypes.byref(info), ctypes.sizeof(info)):
            kernel.CloseHandle(ctypes.c_void_p(job))
            raise OSError('SetInformationJobObject')
        if not kernel.AssignProcessToJobObject(ctypes.c_void_p(job), ctypes.c_void_p(int(proc._handle))):
            kernel.CloseHandle(ctypes.c_void_p(job))
            raise OSError('AssignProcessToJobObject')
        return kernel, job
    except (OSError, AttributeError) as error:
        raise ValueError(MEMORY_MSG) from error


def _close_job(limit):
    kernel, job = limit
    kernel.CloseHandle(ctypes.c_void_p(job))


def _invoke(src, calls):
    if not enabled():
        raise ValueError(DISABLED_MSG)
    check_source(src)
    payload = json.dumps({'src': src, 'calls': calls or [], 'builtins': list(ALLOWED_BUILTINS),
                          'limit': OUTPUT_LIMIT, 'cpu': CPU_LIMIT_S, 'mem': MEMORY_LIMIT}).encode('utf-8')
    with tempfile.TemporaryDirectory() as tmp:
        proc = subprocess.Popen([sys.executable, *COMMAND_FLAGS, '-c', WRAPPER], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, cwd=tmp, env=child_env(), shell=False)
        limit = None
        started = time.monotonic()
        try:
            limit = _limit_process(proc)  # antes de enviar el código: el hijo espera su entrada
            try:
                out, _ = proc.communicate(payload, timeout=TIMEOUT_S)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.communicate()
                return {'ok': False, 'error': 'TIMEOUT', 'stdout': '', 'truncated': False, 'results': []}
        except ValueError:
            proc.kill()
            proc.communicate()
            raise
        finally:
            if limit is not None:
                _close_job(limit)
    if proc.returncode < 0:
        # El límite de CPU también termina por señal: un ciclo infinito puede agotarlo antes que el reloj. Eso es tiempo agotado.
        if time.monotonic() - started >= CPU_LIMIT_S * 0.9:
            return {'ok': False, 'error': 'TIMEOUT', 'stdout': '', 'truncated': False, 'results': []}
        # Terminó por señal sin agotar el tiempo: no es un TIMEOUT (ese caso ya salió arriba con kill).
        return {'ok': False, 'error': 'CRASHED', 'stdout': '', 'truncated': False, 'results': []}
    if len(out) > OUTPUT_LIMIT * 8:
        return {'ok': False, 'error': 'OUTPUT_TOO_LARGE', 'stdout': '', 'truncated': False, 'results': []}
    try:
        parsed = json.loads(out.decode('utf-8', 'replace') or '{}')
    except ValueError:
        return {'ok': False, 'error': 'RUNTIME', 'stdout': '', 'truncated': False, 'results': []}
    if parsed.get('error') == 'NO_MEMORY_LIMIT':
        raise ValueError(MEMORY_MSG)
    return parsed


def run(src):
    """Ejecuta un programa y devuelve su salida real (truncada). No lanza por errores del programa."""
    return _invoke(src, [])


def run_cases(src, fn, cases):
    """Define el programa y llama a `fn` con cada caso [args, esperado]; devuelve el valor obtenido por cada uno."""
    calls = [{'fn': fn, 'args': args} for args, _ in cases]
    return _invoke(src, calls)
