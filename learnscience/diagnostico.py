"""Diagnóstico inicial (placement) y producción de placement."""
from learnscience import comun, core


PLACEMENT_VERSION='placement_v1'
PLACEMENT_BATCH=8
PLACEMENT_SCHEMA=core.obj_schema({'items':{'type':'ARRAY','items':core.obj_schema({'node_id':core.T,'prompt':core.T,'options':{'type':'ARRAY','items':comun.PLACEMENT_OPTION},'correct_option_id':core.T,'explanation':core.T})}})

def _placement_nodes(data):
    nodes=data.get('nodes')
    if not isinstance(nodes,list) or not nodes:raise ValueError('Faltan los temas del mapa para el diagnóstico.')
    out={}
    for n in nodes[:400]:
        if not isinstance(n,dict):continue
        nid=core.compact(n.get('id'),100)
        if nid:out[nid]={'id':nid,'name':core.compact(n.get('name'),120),'outcome':core.compact(n.get('outcome'),200),'prerequisites':[core.compact(x,100) for x in (n.get('prerequisites') or [])[:12] if isinstance(x,str)]}
    return out

_ALL_NONE=__import__('re').compile(r'\b(todas|ninguna|ambas)\s+(de\s+)?(las|los)\s+(anteriores|opciones|respuestas)\b|^\s*(las\s+opciones\s+)?[a-e]\s+y\s+[a-e]\s*$',__import__('re').I)
CHOICE_LENGTH_RATIO=2.0
CHOICE_LENGTH_MIN=40
# The key may not stand out as the longest option: it is rejected if it beats the longest distractor by this margin.
CHOICE_LONGEST_RATIO=1.25
CHOICE_LONGEST_GAP=12
CHOICE_QUALITY_RULES=('Reglas de calidad de las opciones: todas con longitud, tono y nivel de detalle parecidos (la correcta no debe destacar por ser más larga ni más matizada); '
  'escribe cada opción incorrecta con la misma precisión técnica, el mismo vocabulario y la misma estructura que la correcta, como la daría alguien competente que se equivoca en UN punto; '
  'al menos una opción incorrecta debe ser tan larga y tan específica como la correcta o más; la correcta no debe ser la única con unidades, cifras, condiciones o matices; '
  'distractores plausibles que alguien con la idea errónea elegiría de verdad; sin «todas/ninguna de las anteriores» ni combinaciones tipo «a y b»; '
  'el enunciado no debe contener ni insinuar el texto de la opción correcta; evita pistas gramaticales que descarten opciones. Si preguntas por una razón, proporción o fracción «mínima», «simplificada» o «equivalente», haz que solo UNA opción lo cumpla: ninguna otra opción debe ser también válida (p. ej. 4:2 y 2:1 son la misma razón).')

def choice_quality_issue(prompt,options,key,ignore_ids=()):
    """Deterministic gate against cues that let a test-wise learner pass without the idea. Returns a reason or ''."""
    texts={o['id']:o['text'] for o in options}
    norms=[comun._norm_statement(t) for t in texts.values()]
    if len(set(norms))!=len(norms):return 'Hay opciones repetidas.'
    if any(_ALL_NONE.search(t) for t in texts.values()):return 'Usa «todas/ninguna de las anteriores» o combinaciones de opciones.'
    right=texts[key];wrong=[len(t) for i,t in texts.items() if i!=key and i not in ignore_ids]
    if wrong and len(right)>=CHOICE_LENGTH_MIN and len(right)>=CHOICE_LENGTH_RATIO*(sum(wrong)/len(wrong)):return 'La opción correcta se delata por ser mucho más larga.'
    if wrong and len(right)-max(wrong)>=CHOICE_LONGEST_GAP and len(right)>=CHOICE_LONGEST_RATIO*max(wrong):return 'La opción correcta es claramente la más larga; iguala la longitud de las opciones.'
    nr=comun._norm_statement(right)
    if len(nr)>=12 and nr in comun._norm_statement(prompt):return 'El enunciado contiene el texto de la opción correcta.'
    return ''

def answer_placement_item(data):
    return comun._answer_choice_item(data,PLACEMENT_VERSION)

# ---- placement_production_v1: respuesta abierta corta tras un acierto de opción múltiple en un tema clave ----
PLACEMENT_PRODUCTION_VERSION='placement_production_v1'
PLACEMENT_PRODUCTION_MAX=3
PLACEMENT_PRODUCTION_MIN_CHARS=20
PRODUCTION_ITEM_SCHEMA=core.obj_schema({'items':{'type':'ARRAY','items':core.obj_schema({'node_id':core.T,'prompt':core.T,'key_points':{'type':'ARRAY','items':core.T},'common_errors':{'type':'ARRAY','items':core.T},'reference_answer':core.T})}})
PRODUCTION_JUDGE_SCHEMA=core.obj_schema({'status':core.T,'feedback':core.T})
PRODUCTION_AUDIT_NOTE='Cada pregunta es abierta (sin opciones). Señala una si los puntos clave son falsos o imprecisos, si la respuesta de referencia no los cubre, si se contestan sin saber el tema o si el enunciado revela los puntos clave.'

def _production_echo(answer,prompt):
    """La respuesta que repite el enunciado (o casi) no demuestra nada."""
    na,np_=comun._norm_statement(answer),comun._norm_statement(prompt)
    if not na:return False
    if len(na)>=12 and (na in np_ or np_ in na):return True
    ta,tp=set(na.split()),set(np_.split())
    return bool(ta) and len(ta&tp)/len(ta|tp)>=0.8

_LEAK_STOP=frozenset('el la los las un una unos unas de del al a en y o u que se es son por para con sin su sus lo le les como mas muy no si ya'.split())

def _production_leaks(feedback,private):
    """El comentario no puede reproducir la rúbrica: se rechaza si contiene el 60 % o más de las palabras con contenido de un punto clave o de la respuesta de referencia (también los cortos), aunque esté parafraseada en otro orden."""
    words_in=set(comun._norm_statement(feedback).split())
    for secret in list(private['key_points'])+[private['reference_answer']]:
        content={w for w in comun._norm_statement(secret).split() if w not in _LEAK_STOP and len(w)>=3}
        if content and len(content&words_in)/len(content)>=0.6:return True
    return False

STEP_VERSION='step_lessons_v1'
STEP_MAX_REPAIRS=2
STEP_CHECK_SCHEMA=core.obj_schema({'prompt':core.T,'options':{'type':'ARRAY','items':comun.PLACEMENT_OPTION},'correct_option_id':core.T,'explanation':core.T})
STEP_SCHEMA=core.obj_schema({'steps':{'type':'ARRAY','items':core.obj_schema({'predict':core.T,'resolution':core.T,'body':core.T,'check':STEP_CHECK_SCHEMA})}})
STEP_REPAIR_SCHEMA=core.obj_schema({'body':core.T,'check':STEP_CHECK_SCHEMA})

def answer_step_item(data):
    return comun._answer_choice_item(data,STEP_VERSION)
