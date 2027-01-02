"""artifact_v1: el servidor de Ruta dentro de la página (Pyodide). Ver docs/artifact_v1.md.

Cada petición se ejecuta entera y de golpe. Si hace falta el modelo, se deshace lo hecho y se devuelve qué preguntar;
la página pregunta a Claude y vuelve a ejecutar la misma petición con esa respuesta. Así ninguna petición queda a medias
en la base y el código del servidor no cambia.
"""
import copy, hashlib, io, json, os, random, sys, time, uuid
from collections import defaultdict
from email.message import Message

os.environ.update({'GEMINI_API_KEY': 'no-se-usa', 'GEMINI_MODEL': 'claude', 'LLM_PROVIDER': 'gemini'})
from learnscience import core, proveedor, comun, servidor
from memory_store import DurableMemory

MODULES = [m for n, m in sorted(sys.modules.items()) if n.startswith('learnscience.')]
# Contadores y reservas en memoria (vacíos al importar): se restauran junto con la base al repetir una petición.
COUNTERS = [(m, k) for m in MODULES for k, v in list(vars(m).items()) if type(v) in (dict, defaultdict, set, list) and not v and k not in ('_FACADE_NAMESPACES', '_REFILL_LOCKS') and not k.startswith('__')]
MAX_CALLS = 8
DB = None
RUN = {'answers': [], 'next': 0}
PENDING = {}


class NeedModel(BaseException):
    """BaseException a propósito: ningún `except Exception` del servidor puede tragarse la espera."""


def _digest(text):
    return hashlib.sha256(text.encode()).hexdigest()[:24]


def _model_call(prompt, schema, max_tokens=2000, images=None, role=None):
    role = role or getattr(core._ROLE, 'role', None) or 'generate'
    if images:
        raise ValueError('Las fotos no están disponibles en esta versión.')
    core._consume_quota()
    trace, started, i, key = {}, time.monotonic(), RUN['next'], _digest(prompt)
    RUN['next'] += 1
    known = RUN['answers'][i] if i < len(RUN['answers']) else None
    if known is None or known['key'] != key:  # la petición cambió de camino (otra escribió entre medias): se pregunta de nuevo
        del RUN['answers'][i:]
        if i >= MAX_CALLS:
            raise ValueError('La solicitud necesitó demasiadas consultas; inténtalo otra vez.')
        text = (proveedor.SYSTEM + '\n\n' + prompt + '\n\nResponde SOLO con un objeto JSON válido, sin texto antes ni después, que cumpla este JSON Schema '
                '(respeta nombres, tipos, valores permitidos y campos obligatorios):\n' + json.dumps(core._json_schema(schema), ensure_ascii=False, separators=(',', ':')))
        PENDING['schema'], PENDING['prompt'] = schema, prompt
        raise NeedModel(json.dumps({'key': key, 'text': text, 'role': role}, ensure_ascii=False))
    ok = False
    try:
        if known.get('error'):
            core._refund_quota(trace)
            raise (core.JudgeUnavailable if role == 'judge' else ValueError)(known['error'])
        text = known['text'].strip()
        a, b = text.find('{'), text.rfind('}')
        try:
            result = core._parse_model_json(text[a:b + 1])
        except ValueError:
            raise ValueError('Claude devolvió una respuesta incompleta. No se guardó progreso; inténtalo de nuevo.')
        ok = True
        return result
    finally:
        core._log_call('claude', 'claude', {}, started, ok, refunded=trace.get('refunded'))


proveedor._model_call = _model_call


class _Request(servidor.Handler):
    def __init__(self, method, path, body):
        self.command, self.path, self.headers = method, path, Message()
        self.headers['Content-Length'] = str(len(body))
        self.client_address, self.rfile, self.out = ('127.0.0.1', 0), io.BytesIO(body), None

    def respond(self, status, content, mime='application/json; charset=utf-8', headers=()):
        self.out = {'status': status, 'mime': mime, 'body': content if isinstance(content, str) else content.decode() if isinstance(content, bytes) else json.dumps(content, ensure_ascii=False)}


def open_db(path):
    global DB
    DB = path
    core.set_memory_for_tests(DurableMemory(path))


def set_limit(n):
    core.LIMIT, core.FAILED_LIMIT = int(n), 3 * int(n)


def _deterministic(seed):
    """Misma petición, mismos sorteos e identificadores en cada repetición."""
    rng = random.Random(seed)
    random.seed(rng.getrandbits(64))
    comun._PLACEMENT_RANDOM = random.Random(rng.getrandbits(64))
    uuid.uuid4 = lambda: uuid.UUID(int=rng.getrandbits(128), version=4)


def handle(method, path, body, answers, seed):
    """Devuelve JSON: {status,mime,body,changed} o {need:{key,text,role},answers:n} (cuántas respuestas siguen valiendo)."""
    before = open(DB, 'rb').read()
    saved = [(m, k, copy.deepcopy(getattr(m, k))) for m, k in COUNTERS]
    RUN.update(answers=json.loads(answers), next=0)
    _deterministic(seed)
    request = _Request(method, path, body.encode())
    core._CALL_CONTEXT.route = path
    try:
        request.do_GET() if method == 'GET' else request.do_POST()
    except NeedModel as need:
        with open(DB, 'wb') as f:
            f.write(before)
        for m, k, v in saved:
            live = getattr(m, k)
            live.clear()
            live.extend(v) if isinstance(live, list) else live.update(v)
        core._ROLE.role = None
        return json.dumps({'need': json.loads(str(need)), 'answers': len(RUN['answers'])}, ensure_ascii=False)
    out = request.out or {'status': 500, 'mime': 'application/json', 'body': '{"error":"Sin respuesta."}'}
    out['changed'] = open(DB, 'rb').read() != before
    return json.dumps(out, ensure_ascii=False)


def first_profile():
    """Un perfil listo la primera vez: no hace falta pasar por la pantalla de perfiles."""
    mem = core.memory()
    found = servidor.ROUTES['/api/profiles/list']({})['profiles']
    if found:
        return json.dumps({'id': found[0]['profile_id'], 'count': len(found), 'new': False})
    made = servidor.ROUTES['/api/profile/create']({'name': 'Mi perfil'})
    return json.dumps({'id': made['profile_id'], 'count': 1, 'new': True})
