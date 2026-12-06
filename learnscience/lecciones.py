"""Lecciones adaptativas, evaluación, pistas, evidencia y reportes."""
import re
import unicodedata
from memory_store import normalize_hint_level
from learnscience import core


def lesson_adaptation(attempts, target_dimension=None):
    """Choose teaching depth from recorded attempts, never from client mastery claims."""
    related = []
    for item in (attempts if isinstance(attempts, list) else [])[:5]:
        if not isinstance(item, dict):
            continue
        event = item.get('event') if isinstance(item.get('event'), dict) else {}
        observed = event.get('observed_dimensions', [])
        if target_dimension and (not isinstance(observed, list) or target_dimension not in observed):
            continue
        related.append((item, event))
    if not related:
        return ('initial', 'Sin evidencia previa pertinente; enseñar los fundamentos.',
                'Microlección desde nivel cero')
    recent, event = related[0]
    if recent.get('result') in ('PARTIAL', 'MISCONCEPTION'):
        return ('repair', 'El intento más reciente mostró una dificultad; abordar ese error.',
                'Microlección correctiva: explica el principio que causó el error y un ejemplo diferente')
    hinted = normalize_hint_level(event.get('hint_level_max')) is not None
    if (recent.get('help_used') or 0) > 0 or hinted or (recent.get('result') == 'CORRECT' and event.get('is_independent') is not True):
        return ('scaffold', 'Hay desempeño asistido o no independiente; retirar apoyo gradualmente.',
                'Microlección de apoyo gradual: recordar el principio necesario, modelar un paso y retirar ayuda')
    if recent.get('result') == 'CORRECT' and event.get('is_independent') is True and not event.get('corrected') and (recent.get('help_used') or 0) == 0 and not hinted:
        return ('consolidate', 'Existe un acierto independiente previo; falta comprobarlo en otra situación.',
                'Microlección de consolidación: no repetir toda la introducción; centrarse en el principio pendiente y un caso distinto')
    return ('initial', 'No hay evidencia independiente reciente que justifique saltarse los fundamentos.',
            'Microlección desde nivel cero')

# practice_difficulty_v1: la banda es un parámetro de selección de las llamadas que ya existen; nunca concede crédito (docs/practice_difficulty_v1.md).
PRACTICE_DIFFICULTY_VERSION='practice_difficulty_v1'
PRACTICE_BANDS=('base','standard','challenge')
BASE_BAND_NOTE=(' Nivel de práctica base: cada pregunta de práctica trata una sola idea con datos explícitos, en un contexto cercano al ejemplo y sin distractores; '
  'conserva el mismo criterio de corrección, no regales la respuesta en el enunciado y exige que la persona la produzca.')
CHALLENGE_BAND_NOTE=' Añade una restricción relevante y pide justificar una decisión dentro de esta habilidad; no introduzcas prerrequisitos nuevos ni lo llames transferencia.'
BAND_NOTES={'base':BASE_BAND_NOTE,'challenge':CHALLENGE_BAND_NOTE}

def practice_band(data,key='difficulty_band'):
    """Valor cerrado de dificultad. Ausente = standard (idéntico a antes); fuera de lista = error en español, antes de llamar al modelo."""
    if key not in data:return 'standard'
    value=data[key]
    if not isinstance(value,str) or value not in PRACTICE_BANDS:
        raise ValueError('Dificultad inválida: usa base, standard o challenge.')
    return value

def lesson_band(requested,adaptation_mode):
    """Precedencia con lesson_adaptation: la profundidad de la lección manda. La banda base solo se aplica si la lección ya
    refuerza o apoya (repair/scaffold); en cualquier otro caso, y siempre para challenge, la práctica queda en standard."""
    return 'base' if requested=='base' and adaptation_mode in ('repair','scaffold') else 'standard'

def lesson_material(out):
    parts=[f"Explicación: {out['explanation']}",f"Ejemplo: {out['example']}",f"Error habitual: {out['common_error']}"]
    for key,label in (('check','Comprensión'),('guided','Guiada'),('independent','Independiente'),('integration','Integración')):
        q=out.get(key) or {}
        parts.append(f"{label}: {q.get('prompt','')} (criterio: {q.get('reference','')})")
    return '\n'.join(parts)

_DONT_KNOW=frozenset({'no se','no lo se','ni idea','no entiendo','no lo entiendo','no se como empezar','no tengo idea','no me acuerdo','no recuerdo'})

def _is_dont_know(answer):
    """teaching_ladder_v1: solo la respuesta completa (sin acentos, mayúsculas ni puntuación en los extremos) es «no sé»."""
    text=''.join(c for c in unicodedata.normalize('NFD',str(answer or '').casefold()) if unicodedata.category(c)!='Mn')
    text=re.sub(r'\s+',' ',text.strip(' \t\n.,;:!?¡¿…\'"()')).strip()
    return text in _DONT_KNOW

def report_content(data):
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100);node_id=core.compact(data.get('node_id'),100)
    kind=core.compact(data.get('kind'),20)
    if not profile_id or not goal_id or kind not in core.REPORT_KINDS:raise ValueError('Falta perfil, meta o tipo de contenido válido para el reporte.')
    core.memory().save_content_report(profile_id,goal_id,node_id,kind,core.compact(data.get('excerpt'),600),core.compact(data.get('note'),400))
    excluded=False
    item_id=core.compact(data.get('item_id'),100)
    if kind=='placement' and item_id.startswith('placement-'):
        stored=core.memory().load_placement_item(profile_id,item_id)
        if stored and stored['goal_id']==goal_id:excluded=bool(core.memory().exclude_item(profile_id,item_id,core.compact(data.get('note'),400)))
    return {'saved':True,'excluded':excluded}
