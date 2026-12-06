"""Casos largos, validación de mentor, grafo experto y composición."""
import base64
import hashlib
import hmac
import json
import os
import re
import time
from datetime import date
from learnscience import comun, core


CHAL_VERSION='real_world_challenges_v1'
CHAL_STATUSES=('SUPPORTED','PARTIAL','NOT_SUPPORTED','INSUFFICIENT')
CHAL_MIN_FIELD=12
CHAL_MIN_NUMERIC=1
CHAL_MIN_REFLECTION=20
CHAL_UNSAFE=re.compile(r'\b(fuego|flama|encend|enciend|hierv|calentar|calienta|estufa|horno|microondas|incendi|enchuf|corriente el[eé]ctric|voltaje|cuchill|navaja|[aá]cido|cloro\b|lej[ií]a|hervi|hirvi|ebullici|aceite caliente|ingerir|ingiera|beber\b|escalar|trepar|azotea|balc[oó]n|inflamab|gasolina|qu[ií]mic|medicament|pastilla|veneno|fuegos artificiales)',re.I)
CHAL_START_SCHEMA=core.obj_schema({'title':core.T,'scenario':core.T,'prediction_prompt':core.T,'minutes':{'type':'INTEGER'},'materials':{'type':'ARRAY','items':core.T},'steps':{'type':'ARRAY','items':core.T},'evidence_fields':{'type':'ARRAY','items':core.obj_schema({'id':core.T,'label':core.T})},'safety_note':core.T,'success_criteria':core.T})
CHAL_MAX_PHOTOS=2
CHAL_PHOTO_MAX_BYTES=1_000_000
CHAL_PHOTO_TYPES=('image/jpeg','image/png','image/webp')

def _challenge_photos(raw):
    """Validates optional report photos. Returns [(mime,b64,sha256)]; the bytes are never stored."""
    if raw in (None,[]):return []
    if not isinstance(raw,list) or len(raw)>CHAL_MAX_PHOTOS:raise ValueError('Puedes adjuntar hasta 2 fotos.')
    bad='Una foto no es válida o pesa demasiado (máximo 1 MB).';out=[]
    for ph in raw:
        if not isinstance(ph,dict) or ph.get('mime') not in CHAL_PHOTO_TYPES or not isinstance(ph.get('data'),str):raise ValueError(bad)
        try:blob=base64.b64decode(ph['data'],validate=True)
        except (ValueError,TypeError):raise ValueError(bad)
        if not blob or len(blob)>CHAL_PHOTO_MAX_BYTES:raise ValueError(bad)
        mime=ph['mime']
        ok=blob[:2]==b'\xff\xd8' if mime=='image/jpeg' else blob[:4]==b'\x89PNG' if mime=='image/png' else blob[8:12]==b'WEBP'
        if not ok:raise ValueError(bad)
        out.append((mime,ph['data'],hashlib.sha256(blob).hexdigest()))
    return out

CHAL_REPORT_SCHEMA=core.obj_schema({'status':core.T,'prediction_match':core.T,'feedback':core.T,'next_step':core.T})

def _challenge_unsafe(*texts):
    return any(CHAL_UNSAFE.search(str(t or '')) for t in texts)

def _challenge_load(profile_id,goal_id,item_id):
    stored=core.memory().load_placement_item(profile_id,item_id)
    if not stored or stored['goal_id']!=goal_id or stored['public'].get('schema_version')!=CHAL_VERSION:raise ValueError('El reto no existe para esta meta.')
    return stored

def challenge_commit(data):
    """Locks the prediction server-side, then releases the task."""
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100);item_id=core.compact(data.get('item_id'),100)
    attempt_id=core.compact(data.get('attempt_id'),120);prediction=core.compact(data.get('prediction'),600)
    try:confidence=int(data.get('confidence'))
    except (TypeError,ValueError):confidence=-1
    if not profile_id or not goal_id or not item_id or not attempt_id:raise ValueError('Falta perfil, meta, reto o intento.')
    if len(prediction)<15:raise ValueError('Escribe tu predicción con tus palabras antes de ver los pasos.')
    if not 0<=confidence<=100:raise ValueError('Indica tu confianza de 0 a 100.')
    stored=_challenge_load(profile_id,goal_id,item_id)
    fingerprint=hashlib.sha256(json.dumps({'item_id':item_id,'prediction':prediction,'confidence':confidence,'kind':'commit'},ensure_ascii=False,sort_keys=True).encode()).hexdigest()
    existing=core.memory().load_choice_answer(profile_id,goal_id,item_id,attempt_id)
    if existing and existing.get('answer_fingerprint')!=fingerprint:raise ValueError('PLACEMENT_ATTEMPT_CONFLICT: este attempt_id ya registró otra predicción.')
    p=stored['private']
    result={'schema_version':CHAL_VERSION,'item_id':item_id,'node_id':stored['node_id'],'stage':'commit','prediction':prediction,'confidence':confidence,
            'materials':p['materials'],'steps':p['steps'],'evidence_fields':p['evidence_fields'],'safety_note':p['safety_note'],'answer_fingerprint':fingerprint}
    return core.memory().record_placement_answer(profile_id,goal_id,item_id,attempt_id,fingerprint,result)

EXPERT_PROFILE_VERSION='expert_profile_v1'
EXPERT_RISKS=('low','medium','high')
EXPERT_PROFILE_SCHEMA=core.obj_schema({'competencies':{'type':'ARRAY','items':core.obj_schema({'name':core.T,'criterion':core.T,'risk':core.T,'area_ids':{'type':'ARRAY','items':core.T}})}})

def _validated_expert_profile(raw,area_ids):
    """Local contract for a model-proposed expert profile: 4-8 observable terminal competencies."""
    items=raw.get('competencies') if isinstance(raw,dict) else None
    if not isinstance(items,list) or not 4<=len(items)<=8:raise ValueError('El perfil debe tener de 4 a 8 competencias.')
    out=[];seen=set()
    for i,item in enumerate(items,1):
        if not isinstance(item,dict):raise ValueError('Competencia inválida.')
        name=core.compact(item.get('name'),120);criterion=core.compact(item.get('criterion'),400);risk=item.get('risk')
        if not name:raise ValueError('Una competencia no tiene nombre.')
        key=comun._norm_statement(name)
        if key in seen:raise ValueError('Hay competencias con el mismo nombre.')
        seen.add(key)
        if not 20<=len(criterion)<=220:raise ValueError('El criterio de «'+name+'» debe tener de 20 a 220 caracteres.')
        if risk not in EXPERT_RISKS:raise ValueError('El riesgo de «'+name+'» debe ser low, medium o high.')
        ids=item.get('area_ids')
        if not isinstance(ids,list) or not ids:raise ValueError('«'+name+'» debe indicar las áreas que la sostienen.')
        ids=[str(x) for x in ids]
        if any(x not in area_ids for x in ids):raise ValueError('«'+name+'» usa un área que no existe.')
        out.append({'id':'comp-%d'%i,'name':name,'criterion':criterion,'risk':risk,'area_ids':list(dict.fromkeys(ids))})
    return out

GRAPH_VERSION='knowledge_graph_v1'
COMP_VERSION='composition_v1'
GRAPH_MAX_PROPS=8
GRAPH_MAX_CHAINS=4
COMP_MAX=3
GRAPH_SCHEMA=core.obj_schema({'propositions':{'type':'ARRAY','items':core.T},'chains':{'type':'ARRAY','items':core.obj_schema({'premises':{'type':'ARRAY','items':{'type':'INTEGER'}},'conclusion':{'type':'INTEGER'}})}})
COMP_SCHEMA=core.obj_schema({'items':{'type':'ARRAY','items':core.obj_schema({'chain_id':core.T,'prompt':core.T,'options':{'type':'ARRAY','items':comun.PLACEMENT_OPTION},'correct_option_id':core.T,'explanation':core.T})}})

def validated_graph(raw):
    """Local contract for a model-proposed graph slice: returns (props, chains) with chains indexing props."""
    if not isinstance(raw,dict) or not isinstance(raw.get('propositions'),list):raise ValueError('El grafo no incluyó proposiciones.')
    props=[];index={};remap={}
    for i,statement in enumerate(raw['propositions']):
        text=core.compact(statement,220) if isinstance(statement,str) else ''
        norm=comun._norm_statement(text)
        if len(text)<8 or not norm:continue
        if norm in index:remap[i]=index[norm];continue
        if len(props)>=GRAPH_MAX_PROPS:break
        index[norm]=len(props);remap[i]=len(props);props.append({'statement':text,'norm':norm})
    if len(props)<2:raise ValueError('El grafo no tiene suficientes proposiciones válidas.')
    chains=[];seen=set()
    for c in (raw.get('chains') or [])[:GRAPH_MAX_CHAINS*2]:
        if not isinstance(c,dict) or not isinstance(c.get('premises'),list):continue
        try:
            premises=list(dict.fromkeys(remap[int(x)] for x in c['premises']));conclusion=remap[int(c.get('conclusion'))]
        except (KeyError,TypeError,ValueError):continue
        if not 2<=len(premises)<=3 or conclusion in premises:continue
        key=(tuple(sorted(premises)),conclusion)
        if key in seen:continue
        seen.add(key);chains.append({'premises':premises,'conclusion':conclusion})
        if len(chains)>=GRAPH_MAX_CHAINS:break
    return props,chains

def _graph_payload(graph,node_id=None):
    # topic_closure_v1: con node_id, solo el tema; cada proposición lleva sus node_ids y lesson_refs (de sources, sin duplicados).
    chains=[c for c in graph['chains'] if node_id is None or c['node_id']==node_id]
    used={i for c in chains for i in c['premises']+[c['conclusion']]}
    def refs(p):
        # node_ids usa todas las fuentes (una idea fusionada sigue citando a sus otros temas); solo lesson_refs se acota al tema.
        all_nodes=list(dict.fromkeys(str(s['node_id']) for s in p['sources'] if s.get('node_id') not in (None,'')))
        scoped=[s for s in p['sources'] if node_id is None or s.get('node_id')==node_id]
        return all_nodes,list(dict.fromkeys(str(s['lesson_ref']) for s in scoped if s.get('lesson_ref') not in (None,'')))
    props=[]
    for p in graph['propositions']:
        if node_id is not None and not (p['prop_id'] in used or any(s.get('node_id')==node_id for s in p['sources'])):continue
        node_ids,lesson_refs=refs(p)
        props.append({'prop_id':p['prop_id'],'statement':p['statement'],'node_ids':node_ids,'lesson_refs':lesson_refs})
    return {'schema_version':GRAPH_VERSION,'propositions':props,
            'chains':[{'chain_id':c['chain_id'],'node_id':c['node_id'],'premises':c['premises'],'conclusion':c['conclusion']} for c in chains]}

def get_graph(data):
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100);node_id=core.compact(data.get('node_id'),100) or None
    if not profile_id or not goal_id:raise ValueError('Falta perfil o meta.')
    return _graph_payload(core.memory().load_graph(profile_id,goal_id),node_id)

def answer_composition_item(data):
    return comun._answer_choice_item(data,COMP_VERSION)

# ---------------------------------------------------------------------------------------------------------------------
# authentic_performance_v1: casos largos (A) y validación de un mentor (B). Contrato: docs/authentic_performance_v1.md
# ---------------------------------------------------------------------------------------------------------------------
CASE_VERSION='authentic_case_v1'
CASE_KINDS=('diagnose','measure','act','justify','side_effect')
CASE_KIND_DIMENSION={'diagnose':'interpretation','measure':'contextual_application','act':'contextual_application','justify':'interpretation','side_effect':'interpretation'}
CASE_VERDICTS=('cumplido','parcial','no','no_evaluable')
CASE_EVALUATOR='case-judge-v1'
CASE_MAX_JSON=24000
CASE_MAX_ANSWER=1500
CASE_MIN_ANSWER=25
CASE_MIN_QUOTE=12
CASE_AUDIT_NOTE='Además, cada criterio aparece como [tema] descripción: señala como error cualquier criterio que NO ejercite de verdad el tema entre corchetes (la habilidad que exige pertenece a otro tema) y cualquier etapa cuya respuesta no se pueda sostener con los datos del caso.'
_CASE_INFLIGHT=set()
CASE_DAILY_LIMIT=int(os.getenv('CASE_DAILY_LIMIT','3'))
_CASE_USAGE={}  # (profile_id, día) -> solicitudes de generación; en memoria, como _EXPLORE_USAGE
CASE_CRITERION_SCHEMA=core.obj_schema({'id':core.T,'label':core.T,'description':core.T,'typical_errors':core.T,'node_id':core.T})
CASE_STAGE_SCHEMA=core.obj_schema({'kind':core.T,'prompt':core.T,'criteria':{'type':'ARRAY','items':CASE_CRITERION_SCHEMA},'model_answer':core.T,'commentary':core.T})
CASE_SCHEMA=core.obj_schema({'title':core.T,'situation':core.T,'data':{'type':'ARRAY','items':core.obj_schema({'label':core.T,'value':core.T})},'irrelevant_labels':{'type':'ARRAY','items':core.T},'ambiguity':core.T,
  'stages':{'type':'ARRAY','items':CASE_STAGE_SCHEMA},'citations':{'type':'ARRAY','items':core.obj_schema({'source':core.T,'quote':core.T})}},
  ['title','situation','data','irrelevant_labels','ambiguity','stages'])
CASE_GRADE_SCHEMA=core.obj_schema({'criteria':{'type':'ARRAY','items':core.obj_schema({'id':core.T,'verdict':core.T,'quote':core.T,'comment':core.T})},'feedback':core.T})

def _case_quota(profile_id):
    """Tope diario de generación por perfil (como _explore_quota). Cada solicitud, con sus reintentos internos, cuenta una vez."""
    day=date.today().isoformat()
    with core.LOCK:
        for key in [k for k in _CASE_USAGE if k[1]!=day]:del _CASE_USAGE[key]
        used=_CASE_USAGE.get((profile_id,day),0)
        if used>=CASE_DAILY_LIMIT:raise ValueError(f'Límite diario de casos alcanzado ({CASE_DAILY_LIMIT} por perfil). Inténtalo mañana.')
        _CASE_USAGE[(profile_id,day)]=used+1

def _case_node_has_evidence(goal,node_id):
    """Tema con evidencia propia: al menos un EVIDENCE de aprendizaje con resultado distinto de UNKNOWN."""
    for e in goal.get('events') or []:
        if isinstance(e,dict) and e.get('type')=='EVIDENCE' and e.get('node_id')==node_id and e.get('evidence_role')=='learning' and (e.get('result') or e.get('status')) in ('CORRECT','PARTIAL','MISCONCEPTION'):return True
    return False

def _case_str(value,lo,hi,label):
    text=value.strip() if isinstance(value,str) else ''
    if not lo<=len(text)<=hi:raise ValueError(f'{label}: debe tener de {lo} a {hi} caracteres.')
    return text

def _case_material(public,private,nodes):
    parts=[f"Caso: {public['title']}",f"Situación: {public['situation']}",'Datos: '+'; '.join(f"{d['label']}={d['value']}" for d in public['data']),
           'Datos irrelevantes: '+', '.join(private['irrelevant_labels']),'Ambigüedad: '+private['ambiguity']]
    for i,st in enumerate(private['stages'],1):
        parts.append(f"Etapa {i} ({st['kind']}): {st['prompt']} Criterios: "+' | '.join(f"[{nodes.get(c['node_id'],c['node_id'])}] {c['description']}" for c in st['criteria'])+f" Respuesta modelo: {st['model_answer']} Comentario: {st['commentary']}")
    return '\n'.join(parts)

def _case_stage_public(index,priv_stage,saved):
    """Lo que el cliente ve de una etapa ya calificada. Lista blanca: nunca la descripción, los errores típicos ni la respuesta modelo."""
    labels={c['id']:c['label'] for c in priv_stage['criteria']}
    return {'index':index,'kind':priv_stage['kind'],'prompt':priv_stage['prompt'],'answer':saved['answer'],'help_used':saved['help_used'],'dont_know':bool(saved.get('dont_know')),
            'attempt_id':saved['attempt_id'],'criteria':[{'id':c['id'],'label':labels.get(c['id'],''),'verdict':c['verdict'],'quote':c['quote'],'comment':c['comment']} for c in saved['criteria']],
            'feedback':saved['feedback'],'node_results':[{'node_id':n['node_id'],'status':n['status']} for n in saved['node_results']],'observable_dimension':saved['observable_dimension'],
            'evidence_eligible':bool(saved['evidence_eligible']),'evaluator_version':saved['evaluator_version'],'judge_model':saved.get('judge_model'),'graded_at':saved['graded_at']//1_000_000}

def _case_view(row):
    pub,priv,state=row['public'],row['private'],row['state']
    done=[];total=len(priv['stages'])
    for i in range(total):
        saved=state['stages'].get(str(i))
        if not saved:break
        done.append(_case_stage_public(i,priv['stages'][i],saved))
    current=None
    if row['status']=='ACTIVE' and len(done)<total:current={'index':len(done),'kind':priv['stages'][len(done)]['kind'],'prompt':priv['stages'][len(done)]['prompt']}
    return {'schema_version':CASE_VERSION,'case_id':pub['item_id'],'goal_id':row['goal_id'],'status':row['status'],'title':pub['title'],'situation':pub['situation'],'data':pub['data'],
            'topics':pub['topics'],'node_ids':pub['node_ids'],'stage_count':total,'stages_done':done,'current_stage':current,'model_viewed':bool(state.get('model_viewed_at')),
            'grounding':pub.get('grounding'),'content_check':pub.get('content_check'),'created_at':row['created_at']//1_000_000,'updated_at':row['updated_at']//1_000_000}

def _case_load(profile_id,goal_id,case_id):
    if not profile_id or not goal_id or not case_id:raise ValueError('Falta perfil, meta o caso.')
    row=core.memory().load_case(profile_id,case_id)
    if not row or row['goal_id']!=goal_id or row['public'].get('schema_version')!=CASE_VERSION:raise ValueError('El caso no existe para esta meta.')
    return row

def case_state(data):
    """Estado reanudable: el caso pedido o, sin case_id, el activo de la meta; más el historial público de la meta."""
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100);case_id=core.compact(data.get('case_id'),100)
    if not profile_id or not goal_id:raise ValueError('Falta perfil o meta.')
    core.memory().load(profile_id)
    if not case_id:case_id=core.memory().active_case_id(profile_id,goal_id)
    view=_case_view(_case_load(profile_id,goal_id,case_id)) if case_id else None
    history=[]
    for item in core.memory().list_cases(profile_id,goal_id):
        row=core.memory().load_case(profile_id,item['case_id'])
        if row and row['public'].get('schema_version')==CASE_VERSION:history.append({'case_id':item['case_id'],'title':row['public']['title'],'status':row['status'],'node_ids':row['public']['node_ids'],'created_at':item['created_at']//1_000_000})
    return {'schema_version':CASE_VERSION,'case':view,'history':history}

def _case_norm_quote(text):return comun._norm_statement(text)

def _case_leaks(text,private):
    """True si un texto del juez nombra un dato irrelevante o la ambigüedad del caso (privados)."""
    norm=' '+comun._norm_statement(text)+' '
    if not norm.strip():return False
    for label in (private or {}).get('irrelevant_labels',[]):
        n=comun._norm_statement(label)
        if len(n)>=3 and ' '+n+' ' in norm:return True
    amb=comun._case_tokens((private or {}).get('ambiguity'))
    return bool(amb) and len(amb&comun._case_tokens(text))/len(amb)>=0.6

def _case_node_results(rubric,criteria):
    verdicts={c['id']:c['verdict'] for c in criteria};per={}
    for c in rubric:per.setdefault(c['node_id'],[]).append(verdicts[c['id']])
    out=[]
    for node_id,vs in per.items():
        if any(v=='no_evaluable' for v in vs):status='UNKNOWN'
        elif all(v=='cumplido' for v in vs):status='CORRECT'
        elif sum(v=='no' for v in vs)*2>=len(vs):status='MISCONCEPTION'
        else:status='PARTIAL'
        out.append({'node_id':node_id,'status':status})
    return out

def case_abandon(data):
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100);case_id=core.compact(data.get('case_id'),100)
    _case_load(profile_id,goal_id,case_id)
    core.memory().close_case(profile_id,case_id,'ABANDONED')
    return {'case':_case_view(_case_load(profile_id,goal_id,case_id))}

def case_model(data):
    """Respuesta modelo comentada. En un caso activo exige confirmación y lo CIERRA: no se puede seguir calificando ni reintentar ese caso."""
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100);case_id=core.compact(data.get('case_id'),100)
    row=_case_load(profile_id,goal_id,case_id)
    if row['status']=='ACTIVE':
        if data.get('confirm_close') is not True:raise ValueError('CASE_CONFIRM_CLOSE: ver la respuesta modelo cierra este caso (no podrás seguir respondiéndolo ni reintentarlo). Confirma para continuar.')
        core.memory().close_case(profile_id,case_id,'CLOSED_MODEL_VIEWED',mark_model=True)
    else:core.memory().close_case(profile_id,case_id,row['status'],mark_model=True)
    row=_case_load(profile_id,goal_id,case_id)
    return {'stages':[{'index':i,'kind':s['kind'],'prompt':s['prompt'],'model_answer':s['model_answer'],'commentary':s['commentary']} for i,s in enumerate(row['private']['stages'])],'case':_case_view(row)}

# ---- B. Validación de un mentor ----
MENTOR_SCALE=((0,'No lo hace'),(1,'Con ayuda'),(2,'Solo'),(3,'Lo enseña a otros'))
MENTOR_CASE_CRITERIA={'diagnose':'Identifica la causa más probable a partir de los datos, sin dejarse llevar por datos irrelevantes.','measure':'Decide qué medir o verificar, con qué criterio y para qué.',
  'act':'Propone una acción concreta, ejecutable y proporcionada al problema.','justify':'Justifica su decisión con el principio técnico que la sustenta.','side_effect':'Anticipa un efecto secundario o riesgo de su acción y cómo vigilarlo.'}
MENTOR_DATA_CRITERION=('c_datos','Distingue los datos relevantes de los irrelevantes y reconoce lo que no se puede saber con lo dado.')
MENTOR_CHALLENGE_CRITERIA=(('c_prediccion','Anticipó lo que ocurriría antes de actuar y lo dejó por escrito.'),('c_pasos','Siguió los pasos con seguridad y con los materiales indicados.'),
  ('c_datos','Registró datos coherentes, con sus unidades, que se corresponden con lo que hizo.'),('c_interpreta','Interpretó lo observado frente a su predicción y explicó la diferencia si la hubo.'))
MENTOR_CODE_ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
MENTOR_MAX_HTML=120000

def _case_sheet(kinds):
    return [{'id':'c_'+k,'text':MENTOR_CASE_CRITERIA[k]} for k in kinds]+[{'id':MENTOR_DATA_CRITERION[0],'text':MENTOR_DATA_CRITERION[1]}]

def _digest(value):
    return hashlib.sha256(json.dumps(value,ensure_ascii=False,sort_keys=True).encode()).hexdigest()

def _mentor_source(profile_id,goal_id,source):
    """Reconstruye el contenido del paquete DESDE LO GUARDADO. Devuelve (content, criterios, node_ids, momento_ms, source_ref)."""
    if not isinstance(source,dict) or source.get('kind') not in ('case','challenge'):raise ValueError('La fuente del paquete debe ser un caso o un reto.')
    source_id=core.compact(source.get('id'),100)
    if not profile_id or not goal_id or not source_id:raise ValueError('Falta perfil, meta o fuente.')
    if source['kind']=='case':
        row=_case_load(profile_id,goal_id,source_id)
        if row['status']!='FINISHED':raise ValueError('Solo un caso terminado puede pedir validación a un mentor.')
        priv=row['private'];stages=[]
        for i,st in enumerate(priv['stages']):
            saved=row['state']['stages'][str(i)]
            stages.append({'index':i+1,'kind':st['kind'],'prompt':st['prompt'],'answer':saved['answer'],'external_help':bool(saved['help_used'])})
        content={'kind':'case','id':source_id,'title':row['public']['title'],'situation':row['public']['situation'],'data':row['public']['data'],'stages':stages}
        moment=max(s['graded_at'] for s in row['state']['stages'].values())//1_000_000
        return content,_case_sheet([s['kind'] for s in stages]),list(row['public']['node_ids']),moment,{'kind':'case','id':source_id}
    attempt_id=core.compact(source.get('attempt_id'),120);commit_id=core.compact(source.get('commit_attempt_id'),120)
    if not attempt_id or not commit_id:raise ValueError('Falta el intento del informe del reto.')
    stored=_challenge_load(profile_id,goal_id,source_id)
    commit=core.memory().load_choice_answer(profile_id,goal_id,source_id,commit_id);report=core.memory().load_choice_answer(profile_id,goal_id,source_id,attempt_id)
    if not commit or commit.get('stage')!='commit' or not report or report.get('stage')!='report':raise ValueError('El reto no tiene un informe guardado.')
    if report.get('status')=='INSUFFICIENT':raise ValueError('Un informe con valoración insuficiente no se ofrece a un mentor: repite el reto con más evidencia.')
    fields=stored['private']['evidence_fields'];given=source.get('evidence') if isinstance(source.get('evidence'),dict) else {};evidence={}
    for f in fields:evidence[f['id']]=core.compact(given.get(f['id']),500)
    reflection=core.compact(source.get('reflection'),900)
    again=hashlib.sha256(json.dumps({'item_id':source_id,'commit':commit_id,'evidence':evidence,'reflection':reflection,'photos':list(report.get('photo_sha256') or []),'kind':'report'},ensure_ascii=False,sort_keys=True).encode()).hexdigest()
    if not hmac.compare_digest(again,str(report.get('answer_fingerprint') or '')):raise ValueError('Lo observado no coincide con el informe guardado de este reto; no se generó el paquete.')
    pub,p=stored['public'],stored['private']
    content={'kind':'challenge','id':source_id,'title':pub['title'],'scenario':pub['scenario'],'materials':p['materials'],'steps':p['steps'],'prediction':commit['prediction'],
             'observations':[{'label':f['label'],'value':evidence[f['id']]} for f in fields],'reflection':reflection,'photo_count':int(report.get('photo_count') or 0)}
    when=core.memory().placement_answer_time(profile_id,attempt_id)//1_000_000
    return content,[{'id':i,'text':t} for i,t in MENTOR_CHALLENGE_CRITERIA],[stored['node_id']],when,{'kind':'challenge','id':source_id,'attempt_id':attempt_id}

def _mentor_code(profile_id,goal_id,kind,source_id,digest):
    mac=hmac.new(bytes.fromhex(core.memory().mentor_secret()),json.dumps({'v':1,'profile_id':profile_id,'goal_id':goal_id,'kind':kind,'id':source_id,'digest':digest},sort_keys=True,ensure_ascii=False).encode(),hashlib.sha256).digest()
    n=int.from_bytes(mac[:7],'big')>>6;chars=''
    for _ in range(10):chars=MENTOR_CODE_ALPHABET[n&31]+chars;n>>=5
    return chars[:5]+'-'+chars[5:]

def _mentor_text(content,criteria,code):
    kind_names={'diagnose':'Diagnosticar','measure':'Decidir qué medir','act':'Proponer la acción','justify':'Justificar','side_effect':'Prever un efecto secundario'}
    L=['PAQUETE DE VALIDACIÓN PARA UN MENTOR','Lo preparó la persona que aprende. Lo que dictamines lo registrará ella; es una atestación declarada, no una certificación.','',content['title'],'']
    if content['kind']=='case':
        L+=['Situación:',content['situation'],'','Datos:']+[f"- {d['label']}: {d['value']}" for d in content['data']]+['']
        for s in content['stages']:L+=[f"Etapa {s['index']} · {kind_names.get(s['kind'],s['kind'])}: {s['prompt']}",'Respuesta de la persona:'+(' (declaró haber usado ayuda externa)' if s['external_help'] else ''),s['answer'],'']
    else:
        L+=['Escenario:',content['scenario'],'','Materiales: '+', '.join(content['materials']),'Pasos:']+[f'{i}. {s}' for i,s in enumerate(content['steps'],1)]+['','Predicción bloqueada antes de actuar:',content['prediction'],'','Lo que observó:']
        L+=[f"- {o['label']}: {o['value']}" for o in content['observations']]+['Reflexión:',content['reflection'],'']
    L+=['HOJA DE VALIDACIÓN','Marca un nivel por criterio: '+' · '.join(f'{n} = {t}' for n,t in MENTOR_SCALE),'']
    L+=[f"{i}. {c['text']}   [0] [1] [2] [3]" for i,c in enumerate(criteria,1)]
    L+=['','Tu nombre: ______________________   Tu rol: ______________________   Fecha: ____-__-__','Comentario:','','Código de verificación (devuélvelo junto con tu hoja): '+code]
    return '\n'.join(L)

def _mentor_html(content,criteria,code):
    import html as _h
    e=lambda x:_h.escape(str(x),quote=True)
    kind_names={'diagnose':'Diagnosticar','measure':'Decidir qué medir','act':'Proponer la acción','justify':'Justificar','side_effect':'Prever un efecto secundario'}
    out=['<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
         '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>Paquete de validación · '+e(content['title'])+'</title>'
         '<style>body{font:16px/1.55 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#111;background:#fff}h1{font-size:1.5rem}h2{font-size:1.15rem;margin-top:1.6rem}'
         '.ans{white-space:pre-wrap;border-left:4px solid #1f7a5c;padding:.4rem .8rem;background:#f3f6f1}table{border-collapse:collapse;width:100%}td,th{border:1px solid #888;padding:.4rem;vertical-align:top}'
         '.code{font:700 1.4rem ui-monospace,monospace;letter-spacing:.1em}.note{background:#fff7e0;border:1px solid #d9b45a;padding:.5rem .8rem}@media print{body{margin:0}}</style></head><body>'
         '<h1>Paquete de validación para un mentor</h1><p class="note">Lo preparó la persona que aprende. Lo que dictamines lo registrará ella en su aplicación: es una atestación declarada, no una certificación ni una calificación automática.</p>'
         '<h2>'+e(content['title'])+'</h2>']
    if content['kind']=='case':
        out.append('<p>'+e(content['situation'])+'</p><table><tr><th>Dato</th><th>Valor</th></tr>'+''.join(f"<tr><td>{e(d['label'])}</td><td>{e(d['value'])}</td></tr>" for d in content['data'])+'</table>')
        for s in content['stages']:
            out.append(f"<h2>Etapa {s['index']} · {e(kind_names.get(s['kind'],s['kind']))}</h2><p>{e(s['prompt'])}</p>"+('<p><em>La persona declaró haber usado ayuda externa en esta etapa.</em></p>' if s['external_help'] else '')+f"<div class=\"ans\">{e(s['answer'])}</div>")
    else:
        out.append('<p>'+e(content['scenario'])+'</p><p><strong>Materiales:</strong> '+e(', '.join(content['materials']))+'</p><ol>'+''.join(f'<li>{e(s)}</li>' for s in content['steps'])+'</ol>'
                   '<h2>Predicción bloqueada antes de actuar</h2><div class="ans">'+e(content['prediction'])+'</div><h2>Lo que observó</h2><table>'+''.join(f"<tr><td>{e(o['label'])}</td><td>{e(o['value'])}</td></tr>" for o in content['observations'])+'</table>'
                   '<h2>Reflexión</h2><div class="ans">'+e(content['reflection'])+'</div>')
    out.append('<h2>Hoja de validación</h2><p>Marca un nivel por criterio: '+e(' · '.join(f'{n} = {t}' for n,t in MENTOR_SCALE))+'</p><table><tr><th>Criterio observable</th>'+''.join(f'<th>{n}<br>{e(t)}</th>' for n,t in MENTOR_SCALE)+'</tr>'
               +''.join(f"<tr><td>{i}. {e(c['text'])}</td>"+'<td>☐</td>'*4+'</tr>' for i,c in enumerate(criteria,1))+'</table>'
               '<p>Tu nombre: ______________________ &nbsp; Tu rol: ______________________ &nbsp; Fecha: ____-__-__</p><p>Comentario:<br><br><br></p>'
               '<p>Código de verificación (devuélvelo junto con tu hoja): <span class="code">'+e(code)+'</span></p></body></html>')
    return ''.join(out)

def mentor_package(data):
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100)
    content,criteria,node_ids,_,ref=_mentor_source(profile_id,goal_id,data.get('source'))
    code=_mentor_code(profile_id,goal_id,content['kind'],content['id'],_digest(content))
    page=_mentor_html(content,criteria,code)
    if len(page)>MENTOR_MAX_HTML:raise ValueError('El paquete es demasiado grande para compartirlo.')
    return {'schema_version':'authentic_performance_v1','kind':content['kind'],'source':ref,'title':content['title'],'code':code,'criteria':criteria,'scale':[{'level':n,'label':t} for n,t in MENTOR_SCALE],
            'node_ids':node_ids,'html':page,'text':_mentor_text(content,criteria,code),'filename':'validacion-mentor-'+re.sub(r'[^a-z0-9]+','-',comun._norm_statement(content['title']))[:40].strip('-')+'.html'}

def mentor_register(data):
    """Registra lo que el mentor dictaminó. Verifica el código contra lo guardado; NO verifica quién es el mentor: es una atestación declarada."""
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100);attestation_id=core.compact(data.get('attestation_id'),120)
    if not attestation_id:raise ValueError('Falta el identificador de la atestación.')
    content,criteria,node_ids,moment,ref=_mentor_source(profile_id,goal_id,data.get('source'))
    digest=_digest(content);expected=_mentor_code(profile_id,goal_id,content['kind'],content['id'],digest)
    given=re.sub(r'[\s-]+','',str(data.get('code') or '').upper())
    if len(given)!=10 or not hmac.compare_digest(given,expected.replace('-','')):raise ValueError('El código de verificación no corresponde a estas respuestas. Pide el paquete de nuevo y revisa el código que devolvió el mentor.')
    levels=data.get('levels')
    if not isinstance(levels,dict) or set(levels)!={c['id'] for c in criteria}:raise ValueError('Captura un nivel para cada criterio de la hoja.')
    day=data.get('date')
    try:when=date.fromisoformat(day) if isinstance(day,str) else None
    except ValueError:when=None
    if when is None:raise ValueError('La fecha debe tener el formato AAAA-MM-DD.')
    from datetime import timedelta
    if when>date.today()+timedelta(days=1):raise ValueError('La fecha de la validación no puede ser futura.')
    if when<date.fromtimestamp(moment/1000)-timedelta(days=1):raise ValueError('La validación no puede ser anterior a las respuestas que valida.')
    from memory_store import canonical_mentor_event
    event=canonical_mentor_event({'type':'MENTOR_ATTESTATION','attestation_id':attestation_id,'goal_id':goal_id,'source':ref,'node_ids':node_ids,'mentor_name':data.get('mentor_name'),'mentor_role':data.get('mentor_role'),
        'date':day,'levels':levels,'comment':data.get('comment') or '','code':expected,'content_digest':digest,'at':int(time.time()*1000)},set(node_ids),{},goal_id=goal_id)
    from memory_store import mentor_event_mac
    key=core.memory().mentor_secret();event['attestation_mac']=mentor_event_mac(key,event);event['code_verified']=True
    return {'attestation':event,'display':f"Validado por {event['mentor_name']}, {event['mentor_role']}, {event['date']} (declarado por ti)"}
