"""code_practice_v1: lista blanca de AST y ejecución en subproceso.

Todo código (del modelo o del aprendiz) pasa por check_source antes de ejecutarse. La ejecución está apagada
salvo LEARNSCIENCE_CODE_RUN=1: el servidor ejecuta código de su PC, así que solo debe activarse en un servidor
de una sola persona. El subproceso corre con `python -I -S`, entorno vacío, directorio temporal vacío,
límite de tiempo, de CPU, de memoria y de salida. Los builtins del programa son solo una lista permitida.
"""
import ast
import json
import os
import subprocess
import sys
import tempfile

FLAG_NAME = 'LEARNSCIENCE_CODE_RUN'
TIMEOUT_S = 2
OUTPUT_LIMIT = 10240
CPU_LIMIT_S = 2
MEMORY_LIMIT = 256 * 1024 * 1024
SOURCE_LIMIT = 4000
COMMAND_FLAGS = ('-I', '-S')
CHILD_ENV = {}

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
import sys, json, io, builtins
payload = json.loads(sys.stdin.read())
try:
    import resource
    resource.setrlimit(resource.RLIMIT_CPU, (payload["cpu"], payload["cpu"]))
    resource.setrlimit(resource.RLIMIT_AS, (payload["mem"], payload["mem"]))
except Exception:
    pass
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


def _invoke(src, calls):
    if not enabled():
        raise ValueError('CODE_RUN_DISABLED: la ejecución de código está apagada en este servidor.')
    check_source(src)
    payload = json.dumps({'src': src, 'calls': calls or [], 'builtins': list(ALLOWED_BUILTINS),
                          'limit': OUTPUT_LIMIT, 'cpu': CPU_LIMIT_S, 'mem': MEMORY_LIMIT}).encode('utf-8')
    with tempfile.TemporaryDirectory() as tmp:
        try:
            proc = subprocess.run([sys.executable, *COMMAND_FLAGS, '-c', WRAPPER], input=payload, capture_output=True,
                                  timeout=TIMEOUT_S, cwd=tmp, env=dict(CHILD_ENV), shell=False, check=False)
        except subprocess.TimeoutExpired:
            return {'ok': False, 'error': 'TIMEOUT', 'stdout': '', 'truncated': False, 'results': []}
    if proc.returncode < 0:
        return {'ok': False, 'error': 'TIMEOUT', 'stdout': '', 'truncated': False, 'results': []}
    if len(proc.stdout) > OUTPUT_LIMIT * 8:
        return {'ok': False, 'error': 'OUTPUT_TOO_LARGE', 'stdout': '', 'truncated': False, 'results': []}
    try:
        return json.loads(proc.stdout.decode('utf-8', 'replace') or '{}')
    except ValueError:
        return {'ok': False, 'error': 'RUNTIME', 'stdout': '', 'truncated': False, 'results': []}


def run(src):
    """Ejecuta un programa y devuelve su salida real (truncada). No lanza por errores del programa."""
    return _invoke(src, [])


def run_cases(src, fn, cases):
    """Define el programa y llama a `fn` con cada caso [args, esperado]; devuelve el valor obtenido por cada uno."""
    calls = [{'fn': fn, 'args': args} for args, _ in cases]
    result = _invoke(src, calls)
    return result
