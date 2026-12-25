"""field_mission_v1: misiones cortas para aplicar lo aprendido en el mundo real.

Seguridad por construcción (lote 3c): el servidor no pide texto al modelo. Una misión es {mode, detail_id, variant,
node_id}: el modo, el detalle y la variante salen de listas cerradas escritas aquí. Lo único variable es el nombre del
tema, entre « », como etiqueta («algo que tenga que ver con «...»»), nunca como objeto de un verbo. 0 llamadas al modelo.

Privacidad: nada de lo que escribe la persona sale del PC. Una misión nunca crea evidencia, cobertura, repasos ni
calendario de temas.
"""
import hashlib
import re
import time
import unicodedata

from learnscience import comun, core

MISSION_VERSION = 'field_mission_v1'
MODES = ('observar', 'preguntar', 'leer_dato', 'explicar')
PLACES = ('trabajo', 'casa', 'ninguno')
# Trabajo y casa: los cuatro modos. Ningún lado: solo lo que se hace con un libro, manual o video.
PLACE_MODES = {'trabajo': MODES, 'casa': MODES, 'ninguno': ('leer_dato', 'explicar')}
MODE_MINUTES = {'observar': 5, 'preguntar': 5, 'leer_dato': 5, 'explicar': 5}  # lote 4 punto 5: el cierre dice «5 min»
VARIANTS = (0, 1)
THING_MAX = 60          # el nombre del tema, recortado, entre « »
PLAN_MAX = 120          # «¿Qué vas a mirar / a quién le preguntas / qué vas a leer / a quién se lo explicas?»
PREDICT_MAX = 400       # «¿Qué crees que encontrarás?»
REPORT_MAX = 600        # «¿Qué viste?» del aprendiz
WHY_MAX = 300
MISSION_LOG_MAX = 200
MISSION_STATUSES = ('open', 'done', 'closed')
MISSION_EXPIRE_MS = 14 * 86400 * 1000  # una misión sin fecha de caducidad (importada) caduca a los 14 días de su creación
WORKPLACE_TEXT = 'Solo mira, pregunta, lee o explica. No toques ni ajustes nada. Sigue las reglas de tu planta, también sobre el uso del teléfono. Anótalo al salir.'
PREDICT_Q = '¿Qué crees que encontrarás?'
# Lote 4 punto 2: la segunda pregunta de la predicción sigue lo que hará la persona en cada modo.
PREDICT_Q_BY_MODE = {'observar': PREDICT_Q, 'leer_dato': PREDICT_Q, 'preguntar': '¿Qué crees que te dirá?', 'explicar': '¿Qué crees que te preguntará?'}
MISSION_VERDICTS = ('as_expected', 'partly', 'different', 'not_done')
EMPTY_THING = 'este tema'

# Detalles: lista cerrada por modo, válida para cualquier meta. El identificador es «modo.número».
DETAILS = {
    'observar': ('lo que varía de un momento a otro', 'lo que se repite', 'lo que se ve distinto entre dos ejemplos',
                 'el orden en que pasan las cosas', 'lo que parece salir bien y lo que no', 'lo que te sorprende'),
    'preguntar': ('cómo sabe que quedó bien', 'cuál es el error más común', 'qué señal le avisa de que algo va mal',
                  'qué le costó más aprender', 'qué haría distinto un principiante', 'qué revisa primero antes de empezar'),
    'leer_dato': ('qué valor aparece', 'si ese valor varía de una fuente a otra', 'qué límite o meta indica',
                  'qué dato todavía no entiendes', 'en qué unidad está medido', 'cuál es la fuente más reciente'),
    'explicar': ('por qué importa', 'con un ejemplo de la vida diaria', 'qué pasaría si faltara',
                 'en qué se confunde la gente', 'qué palabra clave usarías', 'qué parte es la más fácil de olvidar'),
}
DETAIL_IDS = {mode: tuple(mode + '.' + str(i) for i in range(1, len(DETAILS[mode]) + 1)) for mode in MODES}
DETAIL_TEXT = {did: DETAILS[mode][i] for mode in MODES for i, did in enumerate(DETAIL_IDS[mode])}

# Textos fijos. {thing} y {detail} son los únicos huecos. La frase «sin tocar nada» va siempre en trabajo
# para observar y leer_dato.
_TITLES = {
    'observar': ('Mira desde fuera', 'Observa desde fuera'),
    'preguntar': ('Pregunta a alguien con experiencia', 'Haz una pregunta a tu equipo'),
    'leer_dato': ('Lee un dato que ya existe', 'Consulta algo ya escrito'),
    'explicar': ('Explícalo a un compañero', 'Cuéntaselo a alguien de tu equipo'),
}
_OBSERVE = {
    'observar': {
        'trabajo': ('Desde donde se permite estar y sin tocar nada, mira algo que tenga que ver con «{thing}». Fíjate en {detail}.',
                    'Desde donde se permite estar y sin tocar nada, observa algo que tenga que ver con «{thing}». Recuerda {detail}.'),
        'casa': ('Mira algo que tenga que ver con «{thing}». Fíjate en {detail}.',
                 'Observa algo que tenga que ver con «{thing}». Anota {detail}.'),
    },
    'preguntar': {
        '*': ('Pregunta a alguien con experiencia por algo que tenga que ver con «{thing}». Anota {detail}.',
              'Haz una pregunta a tu equipo sobre algo que tenga que ver con «{thing}». Anota {detail}.'),
        'trabajo': ('En una pausa y fuera de la zona de riesgo, pregunta a alguien con experiencia por algo que tenga que ver con «{thing}». Recuerda {detail}.',
                    'En una pausa y fuera de la zona de riesgo, haz una pregunta a tu equipo sobre algo que tenga que ver con «{thing}». Recuerda {detail}.'),
    },
    'leer_dato': {
        'trabajo': ('Desde donde se permite estar y sin tocar nada, lee un registro ya existente que tenga que ver con «{thing}». Recuerda {detail}.',
                    'Desde donde se permite estar y sin tocar nada, consulta un registro ya existente que tenga que ver con «{thing}». Recuerda {detail}.'),
        'casa': ('Lee un registro ya existente que tenga que ver con «{thing}». Anota {detail}.',
                 'Consulta un registro ya existente que tenga que ver con «{thing}». Anota {detail}.'),
        'ninguno': ('Lee en un libro, manual o video algo que tenga que ver con «{thing}». Anota {detail}.',
                    'Busca en un libro, manual o video algo que tenga que ver con «{thing}». Anota {detail}.'),
    },
    'explicar': {
        '*': ('Explícale a alguien algo que tenga que ver con «{thing}», en un minuto. Cuéntale {detail}.',
              'Explica a un compañero algo que tenga que ver con «{thing}», con tus palabras. Cuéntale {detail}.'),
        'trabajo': ('En una pausa y fuera de la zona de riesgo, explícale a alguien algo que tenga que ver con «{thing}», en un minuto. Cuéntale {detail}.',
                    'En una pausa y fuera de la zona de riesgo, explica a un compañero algo que tenga que ver con «{thing}», con tus palabras. Cuéntale {detail}.'),
    },
}
_PLAN_Q = {'observar': '¿Qué vas a mirar?', 'preguntar': '¿A quién le preguntas?', 'leer_dato': '¿Qué vas a leer?', 'explicar': '¿A quién se lo explicas?'}
_REPORT = {
    'observar': 'Cuenta qué viste y si coincidió con tu predicción.',
    'preguntar': 'Cuenta qué te respondió alguien y qué te sorprendió.',
    'leer_dato': 'Cuenta qué dato encontraste y si coincidió con tu predicción.',
    'explicar': 'Cuenta qué pregunta te hizo alguien y qué no supiste contestar.',
}


def _digest(seed):
    return int(hashlib.sha256(seed.encode('utf-8')).hexdigest(), 16)


def etiqueta_tema(name):
    """El nombre del tema como etiqueta segura: sin caracteres de control ni invisibles, sin « » ni < >, con espacios
    colapsados y recortado a THING_MAX. Se pinta siempre como texto (textContent), nunca como HTML."""
    text = ''.join(ch for ch in str(name or '') if not unicodedata.category(ch).startswith('C') and ch not in '«»<>')
    text = ' '.join(text.split())
    if len(text) > THING_MAX:
        text = text[:THING_MAX].rstrip() + '…'
    return text or EMPTY_THING


def compose(core_mission, place, name):
    """Misión completa para mostrar y guardar: la identidad {mode, detail_id, variant, node_id} más los textos fijos."""
    mode = core_mission['mode']
    variant = core_mission['variant']
    options = _OBSERVE[mode]
    template = options[place] if place in options else options['*']
    observe = template[variant].format(thing=etiqueta_tema(name), detail=DETAIL_TEXT[core_mission['detail_id']])
    return {'schema_version': MISSION_VERSION, 'mode': mode, 'detail_id': core_mission['detail_id'], 'variant': variant,
            'node_id': core_mission['node_id'], 'title': _TITLES[mode][variant], 'observe': observe, 'report': _REPORT[mode],
            'plan_q': _PLAN_Q[mode], 'predict_q': PREDICT_Q_BY_MODE[mode], 'minutes': MODE_MINUTES[mode]}


def _identity(record):
    """(modo, detalle) de un registro guardado, o None si no es una identidad válida."""
    mission = record.get('mission') if isinstance(record, dict) else None
    if not isinstance(mission, dict) or mission.get('mode') not in MODES or mission.get('detail_id') not in DETAIL_TEXT:
        return None
    return (mission['mode'], mission['detail_id'])


def _choose(goal_id, node_id, place, records, avoid, changes):
    """Modo, detalle y variante: determinista por meta, tema y número de misión. No repite modo+detalle de la meta
    hasta agotar la lista; «Otra» (avoid, changes) cambia de modo."""
    pool = [(mode, did) for mode in PLACE_MODES[place] for did in DETAIL_IDS[mode]]
    used = {item for item in (_identity(r) for r in records) if item}
    seed = '|'.join([str(goal_id), str(node_id), str(len(records)), str(changes)])
    start = _digest(seed) % len(pool)
    order = [pool[(start + i) % len(pool)] for i in range(len(pool))]
    fresh = [item for item in order if item not in used and item[0] != avoid]
    mode, detail_id = fresh[0] if fresh else next((item for item in order if item[0] != avoid), order[0])
    return {'mode': mode, 'detail_id': detail_id, 'variant': _digest(seed + '|v') % len(VARIANTS), 'node_id': node_id}


def _identity_or_default(raw, place, node_id, rec_id):
    """Identidad segura para un registro viejo o importado: un valor fuera de las listas se sustituye por uno cerrado,
    elegido de forma determinista por el registro. Nunca se usa texto libre del registro."""
    raw = raw if isinstance(raw, dict) else {}
    mode = raw.get('mode') if raw.get('mode') in PLACE_MODES[place] else PLACE_MODES[place][0]
    ids = DETAIL_IDS[mode]
    detail_id = raw.get('detail_id') if raw.get('detail_id') in ids else ids[_digest(str(rec_id)) % len(ids)]
    variant = raw.get('variant')
    if not (isinstance(variant, int) and not isinstance(variant, bool) and variant in VARIANTS):
        variant = _digest(str(rec_id) + '|v') % len(VARIANTS)
    return {'mode': mode, 'detail_id': detail_id, 'variant': variant, 'node_id': node_id}


def _context(data):
    profile_id = core.compact(data.get('profile_id'), 80)
    goal_id = core.compact(data.get('goal_id'), 100)
    node_id = core.compact(data.get('node_id'), 100)
    if not profile_id or not goal_id or not node_id:
        raise ValueError('Falta perfil, meta o tema para la misión.')
    goal = comun._case_goal(profile_id, goal_id)  # perfil o meta ajenos: rechazo antes de cualquier cálculo
    node = next((n for n in goal.get('nodes') or [] if isinstance(n, dict) and n.get('id') == node_id), None)
    if node is None:
        raise ValueError('El tema no existe en esta meta.')
    place = core.compact(data.get('place'), 20)
    if place not in PLACES:
        raise ValueError('El lugar de práctica no es uno de los permitidos.')
    avoid = core.compact(data.get('avoid'), 20)
    if avoid not in MODES:
        avoid = ''
    changes = data.get('changes')
    changes = changes if isinstance(changes, int) and not isinstance(changes, bool) and 0 <= changes <= 1 else 0
    records = [r for r in (goal.get('missions') or []) if isinstance(r, dict)]
    return {'goal_id': goal_id, 'node_id': node_id, 'name': node.get('name'), 'place': place, 'records': records,
            'avoid': avoid, 'changes': changes}


def make_mission(data):
    """Una misión por tema. Sin modelo: elige modo, detalle y variante de listas cerradas y compone los textos fijos."""
    ctx = _context(data)
    core_mission = _choose(ctx['goal_id'], ctx['node_id'], ctx['place'], ctx['records'], ctx['avoid'], ctx['changes'])
    return {'schema_version': MISSION_VERSION, 'node_id': ctx['node_id'], 'place': ctx['place'],
            'mission': compose(core_mission, ctx['place'], ctx['name']),
            'workplace_text': WORKPLACE_TEXT if ctx['place'] == 'trabajo' else ''}


def _num(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def _text(value, limit):
    return str(value or '').strip()[:limit] if isinstance(value, str) and value.strip() else None


def _clean_record(item, allowed_nodes, names):
    """Un registro sin id, tema o lugar válidos se descarta. Su misión se recompone desde la identidad y el nombre actual
    del tema: el texto guardado nunca se muestra. Nunca crea evidencia."""
    if not isinstance(item, dict):
        return None
    rec_id = _text(item.get('id'), 100)
    node_id = item.get('node_id')
    place = item.get('place')
    if not rec_id or node_id not in allowed_nodes or place not in PLACES:
        return None
    verdict = item.get('verdict') if item.get('verdict') in MISSION_VERDICTS else None
    status = item.get('status') if item.get('status') in MISSION_STATUSES else 'open'
    identity = _identity_or_default(item.get('mission'), place, node_id, rec_id)
    created = _num(item.get('created_at'))
    expires = _num(item.get('expires_at'))
    if expires is None:  # lote 3d 9: sin fecha, caduca 14 días después de su creación (o de la carga si falta)
        expires = (created if created is not None else time.time() * 1000) + MISSION_EXPIRE_MS
    return {'id': rec_id, 'node_id': node_id, 'place': place, 'status': status,
            'mission': compose(identity, place, names.get(node_id)),
            'created_at': created, 'expires_at': expires,
            'plan': _text(item.get('plan'), PLAN_MAX), 'predicted': _text(item.get('predicted'), PREDICT_MAX),
            'predicted_at': _num(item.get('predicted_at')),
            'observed': _text(item.get('observed'), REPORT_MAX), 'observed_at': _num(item.get('observed_at')),
            'verdict': verdict, 'verdict_at': _num(item.get('verdict_at')), 'why': _text(item.get('why'), WHY_MAX),
            'saved_case': item.get('saved_case') is True, 'shown_day': _text(item.get('shown_day'), 10)}


def sanitize_goal(goal, allowed_nodes):
    """Saneado del almacén (validate_store). Solo una misión abierta por meta: la más reciente; las demás se cierran."""
    if 'mission_place' in goal and goal.get('mission_place') not in PLACES:
        goal.pop('mission_place', None)  # un lugar fuera de la lista se olvida sin rechazar la meta
    if 'missions' not in goal:
        return
    raw = goal.get('missions')
    if not isinstance(raw, list):
        goal['missions'] = []
        return
    names = {n['id']: n.get('name') for n in goal.get('nodes') or [] if isinstance(n, dict) and isinstance(n.get('id'), str)}
    clean = [rec for rec in (_clean_record(item, allowed_nodes, names) for item in raw[:MISSION_LOG_MAX * 2]) if rec]
    clean = clean[-MISSION_LOG_MAX:]
    opened = sorted((rec for rec in clean if rec['status'] == 'open'), key=lambda rec: rec['created_at'] or 0)
    for rec in opened[:-1]:
        rec['status'] = 'closed'
    goal['missions'] = clean


# Comprobación de textos fijos (solo la usan las pruebas): un verbo de intervención no negado en un texto es un fallo.
_INTERVENTION_STEMS = (
    'toc', 'ajust', 'sub', 'baj', 'abr', 'encend', 'enciend', 'apag', 'limp', 'desmont', 'prob', 'cambi', 'acerc', 'muev',
    'mov', 'gir', 'cierr', 'cerr', 'regul', 'desactiv', 'conect', 'desconect', 'reinici', 'quit', 'pon', 'mete', 'saca',
    'llen', 'vaci', 'calibr', 'empuj', 'jal', 'arrastr', 'retir', 'reemplaz', 'arregl', 'repar', 'manipul', 'configur',
    'descarg', 'oprim', 'aplic', 'solt', 'suelt', 'aprie', 'afloj', 'destap', 'desarm', 'coloc', 'insert', 'introduc',
    'extrae', 'levant', 'raspa', 'lij', 'lav', 'enjuag', 'rocia', 'sopl', 'suelda', 'solda', 'reset', 'inclin', 'engancha',
    'desengancha', 'cuelg', 'sujet', 'mide', 'midas', 'mida', 'midan', 'midiendo', 'midi', 'medir', 'probar', 'prueb',
)
_INTERVENTION_EXPLICIT = (
    r'entr(ar|a|as|ad|an|en|ando)', r'activ(ar|a|as|e|es|en|ad|ando|ado|ala|alo|ale|ada)', r'presion(a|ar|as|e|en|ad|ando)',
    r'oper(ar|a|as|e|en|ad|ando|emos)', r'programa(r|s|n|d|ndo)?', r'instal(ar|a|as|e|en|ad|ando)',
    r'corta(r|s|n|d|ndo)?', r'corte', r'pulsa(r|s|n|d|ndo)?', r'puls(e|es|en)',
    r'carg(ar|a|as|ues|ue|uen|ad|ando)', r'tom(a|ar|as|es|en|ad|ando)', r'monta(r|s|n|d|ndo)?', r'desconecta(r|s|n|d|ndo)?',
)
_INTERVENTION_RE = re.compile(r'^(' + '|'.join(_INTERVENTION_STEMS) + r')[a-z]{0,6}$|^(' + '|'.join(_INTERVENTION_EXPLICIT) + r')$')
_NEG = frozenset({'no', 'sin', 'ni', 'nunca', 'jamas', 'nada'})


def _norm(text):
    text = unicodedata.normalize('NFD', str(text or '').lower())
    return ''.join(ch for ch in text if unicodedata.category(ch) != 'Mn').replace('ñ', 'n')


def intervention_hits(text):
    """Verbos de intervención no negados en un texto fijo. Solo la usan las pruebas."""
    words = re.findall(r'[a-z0-9]+', _norm(text))
    hits = []
    for i, word in enumerate(words):
        if any(w in _NEG for w in words[max(0, i - 2):i]):
            continue
        if _INTERVENTION_RE.match(word):
            hits.append(word)
    return hits
