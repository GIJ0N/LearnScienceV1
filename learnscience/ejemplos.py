"""Ejemplos resueltos, huecos, enseñanza directa, exploración y escalera."""
import hashlib
import json
import os
import re
import sqlite3
import uuid
from datetime import date
from learnscience import comun, core


FADE_VERSION='faded_examples_v1'
FADE_CHECK_SCHEMA=core.obj_schema({'prompt':core.T,'options':{'type':'ARRAY','items':comun.PLACEMENT_OPTION},'correct_option_id':core.T,'explanation':core.T})
FADE_STEP=core.obj_schema({'text':core.T,'blank':{'type':'BOOLEAN'},'check':FADE_CHECK_SCHEMA},['text','blank'])
FADE_SCHEMA=core.obj_schema({'worked':core.obj_schema({'prompt':core.T,'steps':{'type':'ARRAY','items':core.T}}),'faded':core.obj_schema({'prompt':core.T,'steps':{'type':'ARRAY','items':FADE_STEP}})})

def _faded_material(out,saved):
    checks={pub['item_id']:comun.choice_material(pub,priv) for pub,priv in saved}
    faded=' '.join(('Hueco: '+checks[x['check']['item_id']]) if x.get('blank') else x['text'] for x in out['faded']['steps'])
    return f"Resuelto: {out['worked']['prompt']} "+' '.join(out['worked']['steps'])+f" Con huecos: {out['faded']['prompt']} {faded}"

def answer_faded_item(data):
    return comun._answer_choice_item(data,FADE_VERSION)

# ---- worked_examples_v1 (L4b): ejemplo resuelto con porqués, gemelos y escalera de huecos ----
# Evidencia: ninguna. Los huecos y el problema solo son formativos (evaluator 'worked-local-v1', sin EVIDENCE ni TRUST).
# Un conjunto por lección; la respuesta pública nunca lleva valores, correcta, ni pasos ocultos de los gemelos.
WEX_VERSION='worked_examples_v1'
WEX_KINDS=('numeric','procedure','concept')
WEX_WHY=core.obj_schema({'options':{'type':'ARRAY','items':comun.PLACEMENT_OPTION},'correct_option_id':core.T,'explanation':core.T})
WEX_TWIN_STEP=core.obj_schema({'text':core.T,'blank':{'type':'BOOLEAN'},'value':{'type':'NUMBER'},'unit':core.T,'ask':core.T,'check':FADE_CHECK_SCHEMA},['text','blank'])
WEX_SCHEMA=core.obj_schema({'kind':core.T,
  'worked':core.obj_schema({'prompt':core.T,'steps':{'type':'ARRAY','items':core.obj_schema({'text':core.T,'why':WEX_WHY},['text'])}}),
  'twins':{'type':'ARRAY','items':core.obj_schema({'prompt':core.T,'steps':{'type':'ARRAY','items':WEX_TWIN_STEP}})}})

def _number_shown(value,texts):
    """Regla `shown`: el valor oculto no aparece como número (frontera numérica) en el enunciado ni en los pasos."""
    forms={f'{value:g}',f'{value:g}'.replace('.',',')}
    if float(value).is_integer():forms.add(str(int(value)))
    return any(re.search(r'(?<![\d.,])'+re.escape(f)+r'(?!\d)',str(t)) for f in forms for t in texts)

def _worked_material(public,private,why_pairs):
    whys=' '.join(comun.choice_material(pub,priv) for pub,priv in why_pairs)
    twins=' '.join(f"Gemelo: {t['prompt']} "+' '.join(s['text'] for s in t['steps']) for t in private['twins'])
    checks=' '.join(comun.choice_material(s['check']['public'],s['check']['private']) for t in private['twins'] for s in t['steps'] if s.get('check'))
    return f"Resuelto: {public['worked']['prompt']} "+' '.join(private['worked_steps'])+f" Porqués: {whys} {twins} Huecos: {checks}"

def _worked_ids(data,need=()):
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100)
    if not profile_id or not goal_id:raise ValueError('Falta perfil o meta para el ejemplo resuelto.')
    values=[core.compact(data.get(k),120) for k in need]
    if any(not v for v in values):raise ValueError('Falta el identificador del ejemplo resuelto.')
    return (profile_id,goal_id,*values)

def _worked_stored(profile_id,goal_id,item_id,role):
    """Aislamiento: el ítem debe ser de este perfil, de esta meta, de este esquema y del rol pedido."""
    stored=core.memory().load_placement_item(profile_id,item_id)
    if not stored or stored['goal_id']!=goal_id or stored['public'].get('schema_version')!=WEX_VERSION or stored['public'].get('wex_role')!=role:
        raise ValueError('El ejemplo resuelto no existe para esta meta o pertenece a otra actividad.')
    return stored

def _worked_build_opening(stored,index,rung,goal_id):
    """Vista de un gemelo en un peldaño y sus ítems de hueco. Peldaño 1: último paso; 2: dos últimos; 3: problema solo."""
    s=stored['public'];twin=stored['private']['twins'][index];steps=twin['steps'];n=len(steps);kind=s['kind']
    hidden=[n-1] if rung==1 else [n-2,n-1] if rung==2 else list(range(n))
    rows=[]
    def common(blank_kind,j,**extra):
        return {'schema_version':WEX_VERSION,'item_id':'wex-'+uuid.uuid4().hex,'node_id':s['node_id'],'wex_role':'blank','blank_kind':blank_kind,
                'set_id':s['set_id'],'twin_index':index,'step_index':j,'rung':rung,**extra}
    def numeric_blank(j,solo=False):
        st=steps[j];pub=common('numeric',j,prompt=st['ask'],**({'expected_unit':st['unit']} if solo else {}))
        rows.append((pub,{'value':st['value'],'tolerance_pct':comun.PROD_TOLERANCE_PCT,'unit':st['unit'],'solution':st['text']}))
    def choice_blank(j):
        chk=steps[j]['check'];pub=common('choice',j,prompt=chk['public']['prompt'],options=chk['public']['options']);priv=chk['private']
        rows.append((pub,{'correct_option_id':priv['correct_option_id'],'explanation':priv['explanation'],'misconceptions':priv['misconceptions']}))
    if rung==3 and kind=='procedure':
        pub=common('ordering',None,prompt='Ordena los pasos del procedimiento.',steps=[dict(x) for x in twin['order_public']])
        rows.append((pub,{'order':list(twin['order']),'solution':twin['solution']}))
    elif rung==3:
        (numeric_blank(n-1,solo=True) if kind=='numeric' else choice_blank(n-1))
    else:
        for j in hidden:(numeric_blank(j) if kind=='numeric' else choice_blank(j))
    steps_view=[] if rung==3 else [({'blank':True,'step_index':j} if j in hidden else {'text':steps[j]['text']}) for j in range(n)]
    view={'schema_version':WEX_VERSION,'item_id':'wexo-'+s['set_id']+'-'+str(index),'node_id':s['node_id'],'wex_role':'open','set_id':s['set_id'],
          'index':index,'rung':rung,'kind':kind,'prompt':twin['prompt'],'steps':steps_view,'blanks':[pub for pub,_ in rows]}
    return view,rows

def open_worked_blank_set(data):
    """Apertura única de un gemelo: la PK de placement_items es el candado. Otro peldaño devuelve la apertura original."""
    profile_id,goal_id,set_id=_worked_ids(data,('set_id',))
    try:index=int(data.get('index'));rung=int(data.get('rung'))
    except (TypeError,ValueError):raise ValueError('Gemelo o peldaño inválido.')
    if rung not in (1,2,3):raise ValueError('El peldaño debe ser 1, 2 o 3.')
    stored=_worked_stored(profile_id,goal_id,set_id,'set')
    if not 0<=index<len(stored['private']['twins']):raise ValueError('Ese gemelo no existe en este ejemplo.')
    open_id='wexo-'+set_id+'-'+str(index)
    existing=core.memory().load_placement_item(profile_id,open_id)
    if existing:return _worked_saved_opening(existing,goal_id)
    view,rows=_worked_build_opening(stored,index,rung,goal_id)
    try:core.memory().save_placement_items(profile_id,goal_id,[(view,{'set_id':set_id,'index':index,'rung':rung,'blank_ids':[pub['item_id'] for pub,_ in rows]}),*rows])
    except sqlite3.IntegrityError:
        existing=core.memory().load_placement_item(profile_id,open_id)
        if existing:return _worked_saved_opening(existing,goal_id)
        raise ValueError('La apertura del ejemplo no pudo guardarse; reintenta.')
    return view

def _worked_saved_opening(existing,goal_id):
    if existing['goal_id']!=goal_id or existing['public'].get('wex_role')!='open':raise ValueError('La apertura no pertenece a esta meta.')
    return existing['public']

def answer_worked_item(data):
    """Calificación determinista de un hueco. Solo cuenta la primera respuesta del ítem."""
    profile_id,goal_id,item_id=_worked_ids(data,('item_id',))
    attempt_id=core.compact(data.get('attempt_id'),120)
    if not attempt_id:raise ValueError('Falta attempt_id para el hueco.')
    stored=_worked_stored(profile_id,goal_id,item_id,'blank')
    public,private=stored['public'],stored['private'];kind=public['blank_kind']
    if kind=='choice':return comun._answer_choice_item(data,WEX_VERSION,evaluator='worked-local-v1',first_per_item=True)
    if core.memory().is_item_excluded(profile_id,item_id) and not core.memory().load_choice_answer(profile_id,goal_id,item_id,attempt_id):
        raise ValueError('ITEM_EXCLUDED: este hueco fue reportado y ya no cuenta.')
    result={'schema_version':WEX_VERSION,'item_id':item_id,'node_id':stored['node_id'],'blank_kind':kind,'step_text':private['solution'],'evaluator_version':'worked-local-v1'}
    if kind=='numeric':
        number,unit,status,error=comun._grade_numeric(private,data)
        answered=number is not None
        result.update({'correct_value':private['value'],'correct_unit':private['unit']});shown={'value':number,'unit':comun._unit_norm(unit)}
    else:
        order,status,error=comun._grade_order({'steps':public['steps']},private,data)
        answered=order is not None
        text={x['id']:x['text'] for x in public['steps']}
        result['correct_order']=[{'id':i,'text':text[i]} for i in private['order']];shown={'order':order}
    confidence=comun.learner_confidence(data.get('learner_confidence')) if answered else None
    fingerprint=hashlib.sha256(json.dumps({'item_id':item_id,'answer':shown,'confidence':confidence},ensure_ascii=False,sort_keys=True).encode()).hexdigest()
    result.update({'status':status,'error_type':error})
    return core.memory().record_placement_answer(profile_id,goal_id,item_id,attempt_id,fingerprint,result,first_per_item=True)

def answer_worked_why(data):
    """«¿Por qué este paso?» de opción múltiple: misma calificación local que cualquier opción múltiple, sin modelo."""
    profile_id,goal_id,item_id=_worked_ids(data,('item_id',))
    _worked_stored(profile_id,goal_id,item_id,'why')
    return comun._answer_choice_item(data,WEX_VERSION,evaluator='worked-local-v1',first_per_item=True)

def answer_worked_why_open(data):
    """Porqué abierto: el texto (1–600) se registra antes de revelar la justificación; nunca va al modelo."""
    profile_id,goal_id,item_id=_worked_ids(data,('item_id',))
    attempt_id=core.compact(data.get('attempt_id'),120)
    if not attempt_id:raise ValueError('Falta attempt_id para la respuesta.')
    stored=_worked_stored(profile_id,goal_id,item_id,'why')
    text=str(data.get('text') or '').strip()
    if not 1<=len(text)<=600:raise ValueError('Escribe entre 1 y 600 caracteres.')
    fingerprint=hashlib.sha256(json.dumps({'item_id':item_id,'open':text},ensure_ascii=False,sort_keys=True).encode()).hexdigest()
    result={'schema_version':WEX_VERSION,'item_id':item_id,'node_id':stored['node_id'],'status':'OPEN','kind':'why_open',
            'explanation':stored['private']['explanation'],'selected_misconception':'','error_type':'none','evaluator_version':'worked-local-v1'}
    return core.memory().record_placement_answer(profile_id,goal_id,item_id,attempt_id,fingerprint,result,first_per_item=True)

DIRECT_VERSION='direct_teaching_v1'
DIRECT_CHECK_SCHEMA=core.obj_schema({'prompt':core.T,'options':{'type':'ARRAY','items':comun.PLACEMENT_OPTION},'correct_option_id':core.T,'explanation':core.T})
DIRECT_SCHEMA=core.obj_schema({'needs':{'type':'ARRAY','items':core.T},'steps':{'type':'ARRAY','items':core.obj_schema({'body':core.T})},'worked':core.obj_schema({'prompt':core.T,'steps':{'type':'ARRAY','items':core.T}}),'check':DIRECT_CHECK_SCHEMA})

def _direct_material(out,saved):
    public,private=saved
    return ('Ideas: '+'; '.join(out['needs'])+'. Pasos: '+' '.join(x['body'] for x in out['steps'])+
            f" Ejemplo: {out['worked']['prompt']} "+' '.join(out['worked']['steps'])+' Comprobación: '+comun.choice_material(public,private))

EXPLORE_NUM={'type':'NUMBER'}
EXPLORE_VAR=core.obj_schema({'name':core.T,'label':core.T,'unit':core.T,'min':EXPLORE_NUM,'max':EXPLORE_NUM,'step':EXPLORE_NUM,'value':EXPLORE_NUM})
EXPLORE_SCHEMA=core.obj_schema({'applicable':{'type':'BOOLEAN'},'title':core.T,'expression':core.T,'variables':{'type':'ARRAY','items':EXPLORE_VAR},'output':core.obj_schema({'label':core.T,'unit':core.T}),'prompt_before':core.T,'takeaway':core.T},['applicable'])
EXPLORE_VERSION='rich_content_v1'
EXPLORE_DAILY_LIMIT=int(os.getenv('EXPLORE_DAILY_LIMIT','12'))
_EXPLORE_USAGE={}  # (profile_id, día) -> solicitudes de exploración; en memoria, como el contador de cuota local

def _explore_quota(profile_id):
    """rich_content_v1: tope por perfil y día. Cada solicitud (incluidos sus reintentos internos) cuenta una vez; además cada llamada al modelo consume la cuota global de gemini()."""
    day=date.today().isoformat()
    with core.LOCK:
        for key in [k for k in _EXPLORE_USAGE if k[1]!=day]:del _EXPLORE_USAGE[key]
        used=_EXPLORE_USAGE.get((profile_id,day),0)
        if used>=EXPLORE_DAILY_LIMIT:raise ValueError(f'Límite diario de exploraciones alcanzado ({EXPLORE_DAILY_LIMIT} por perfil). Inténtalo mañana.')
        _EXPLORE_USAGE[(profile_id,day)]=used+1

LADDER_ANSWER_SCHEMA=core.obj_schema({'model_answer':core.T,'why':{'type':'ARRAY','items':core.T}})

def answer_direct_item(data):
    return comun._answer_choice_item(data,DIRECT_VERSION)
