const EVIDENCE_POLICY_VERSION='evidence_policy_v2.1';
// Graded hints: P0 redirect attention .. P5 worked step. null means no hint was used.
const HINT_LADDER_VERSION='graded_hints_v1',HINT_LEVEL_MAX=5,HINT_LEVELS=Object.freeze({LESSON_COMMON_ERROR:2,CRITERION_PRINCIPLE:1,REPAIR_GENERIC:0,MODEL_UNVERIFIED:3});
function normalizeHintLevel(value){if(value===undefined||value===null)return null;let n=typeof value==='number'?value:typeof value==='string'&&value.trim()!==''?Number(value):NaN;if(!Number.isFinite(n))return HINT_LEVEL_MAX;return Math.max(0,Math.min(HINT_LEVEL_MAX,Math.ceil(n)))}
function maxHintLevel(a,b){let x=normalizeHintLevel(a),y=normalizeHintLevel(b);return x===null?y:y===null?x:Math.max(x,y)}
function repairHintLevel(stage,index,packageHints){return stage==='GUIDED'&&Array.isArray(packageHints)&&packageHints.length?Math.min(HINT_LEVEL_MAX,HINT_LEVELS.MODEL_UNVERIFIED+Math.max(0,Math.min(index,packageHints.length-1))):HINT_LEVELS.REPAIR_GENERIC}
function hintBlocksIndependence(event){return Number(event?.help_used??event?.help??0)!==0||(event?.hint_level_max!==undefined&&event?.hint_level_max!==null)}
// Conservative initial evidence, not a scientific or professional expertise threshold.
const MIN_INDEPENDENT_SUCCESSES=2, MAX_CONFIRMATIONS_PER_VISIT=3;
// practice_difficulty_v1: la dificultad es dato de selección, nunca crédito (docs/practice_difficulty_v1.md).
const PRACTICE_DIFFICULTY_VERSION='practice_difficulty_v1',PRACTICE_BANDS=Object.freeze(['base','standard','challenge']);
const DIFFICULTY_WINDOW=5,DIFFICULTY_MIN_SAMPLE=3,DIFFICULTY_UP_RATE=0.85,DIFFICULTY_BASE_EXIT_RATE=0.8,DIFFICULTY_DOWN_RATE=0.5,DIFFICULTY_HYSTERESIS=2;
const DIFFICULTY_PHASES=Object.freeze(['INDEPENDENT','INTEGRATE','CONFIRMATION']),DIFFICULTY_LABELS=Object.freeze({base:'base',standard:'estándar',challenge:'desafío'});
// Un evento sin banda (anterior a esta política o de otra actividad) se trata como estándar; nunca se inventa una banda.
function eventBand(event){return event&&event.difficulty_policy_version===PRACTICE_DIFFICULTY_VERSION&&PRACTICE_BANDS.includes(event.difficulty_band)?event.difficulty_band:'standard'}
// Muestra de la banda: evidencias de práctica con capacidad de independencia, del tema, vigentes, sin UNKNOWN, sin correcciones manuales y sin duplicados.
// Un acierto cuenta solo si fue independiente y sin ayuda; con pista o ayuda cuenta como no acierto (nunca sube la banda).
function difficultySample(goal,nodeId){
 const seen=new Set(),out=[];
 for(const e of effectiveEvidence((goal&&Array.isArray(goal.events)?goal.events:[]).filter(x=>x&&x.type==='EVIDENCE'&&x.node_id===nodeId))){
  const result=resultStatus(e.result??e.status);
  if(e.evidence_role!=='learning'||e.evidence_scope==='repair_episode'||e.corrected===true||e.audit_only===true||!DIFFICULTY_PHASES.includes(e.phase)||result==='UNKNOWN'||!e.attempt_id||seen.has(e.attempt_id))continue;
  seen.add(e.attempt_id);out.push({attempt_id:e.attempt_id,band:eventBand(e),hit:result==='CORRECT'&&e.is_independent===true&&!hintBlocksIndependence(e)})
 }
 return out
}
// Repetición cronológica con histéresis: solo se evalúa un cambio con la muestra mínima y tras DIFFICULTY_HYSTERESIS evidencias nuevas desde el último cambio.
function practiceBandState(goal,nodeId){
 const sample=difficultySample(goal,nodeId);let band='standard',since=Infinity,change=null;
 sample.forEach((_,i)=>{
  since+=1;const win=sample.slice(Math.max(0,i+1-DIFFICULTY_WINDOW),i+1);
  if(win.length<DIFFICULTY_MIN_SAMPLE||since<DIFFICULTY_HYSTERESIS)return;
  const hits=win.filter(x=>x.hit).length,rate=hits/win.length;let next=band;
  if(rate>=(band==='base'?DIFFICULTY_BASE_EXIT_RATE:DIFFICULTY_UP_RATE)&&band!=='challenge')next=PRACTICE_BANDS[PRACTICE_BANDS.indexOf(band)+1];
  else if(rate<=DIFFICULTY_DOWN_RATE&&band!=='base')next=PRACTICE_BANDS[PRACTICE_BANDS.indexOf(band)-1];
  if(next!==band){change={from:band,to:next,hits,total:win.length,index:i};band=next;since=0}
 });
 const win=sample.slice(-DIFFICULTY_WINDOW);
 return {band,change,total:win.length,hits:win.filter(x=>x.hit).length,evidences:sample.length}
}
function nodeSufficientForBand(goal,id){const c=goal&&Array.isArray(goal.coverage)?goal.coverage.find(x=>x&&x.id===id):null;return Boolean(c)&&deriveCoverage(c,{events:goal.events||[]}).mastered===true}
// Banda de la siguiente práctica. purpose: 'lesson' | 'confirmation' | 'production' | 'challenge'.
// El desafío exige suficiencia ya lograda; sin ella la práctica se queda en estándar. «challenge» como propósito (decidido por el selector) pide desafío salvo que el desempeño reciente pida bajar.
function practiceBand(goal,nodeId,purpose='confirmation'){
 const st=practiceBandState(goal,nodeId),enough=nodeSufficientForBand(goal,nodeId);let band=st.band,reason;
 if(purpose==='challenge'){
  band=enough&&st.band!=='base'?'challenge':'standard';
  reason=band==='challenge'?'Ya tienes la evidencia inicial: esta práctica añade una exigencia mayor.':'Nivel estándar: el desafío espera a que tengas la evidencia inicial y un desempeño reciente estable.'
 }else{
  const eff=b=>b==='challenge'&&(!enough||purpose==='lesson')?'standard':b; // banda efectiva de un valor repetido
  if(band==='challenge'&&(!enough||purpose==='lesson')){band='standard';reason=enough?'Vienes acertando con regularidad; el desafío llega como práctica aparte.':'Vienes acertando con regularidad; el desafío se abre cuando tu evidencia inicial esté completa.'}
  else if(st.change&&eff(st.change.to)===band&&eff(st.change.from)!==band&&st.change.index>=st.evidences-DIFFICULTY_WINDOW)reason=st.change.to==='base'||st.change.from==='challenge'?(st.change.hits===0?'bajaste de nivel porque no acertaste ninguna de las últimas '+st.change.total+' sin pistas':'bajaste de nivel porque acertaste solo '+st.change.hits+' de '+st.change.total+' sin pistas'):'subiste porque acertaste '+st.change.hits+' de '+st.change.total+' sin pistas';
  else if(!st.total)reason='Es tu nivel de partida.';
  else if(st.total<DIFFICULTY_MIN_SAMPLE)reason='Aún hay pocas respuestas recientes para cambiar el nivel.';
  else reason='Se mantiene porque tus respuestas recientes están en un punto medio.'
 }
 return {band,reason:reason.charAt(0).toUpperCase()+reason.slice(1),replayed:st.band,total:st.total,hits:st.hits,policy_version:PRACTICE_DIFFICULTY_VERSION}
}
// Precedencia: la profundidad de la lección manda; si el servidor no aplicó la banda pedida, la práctica queda en estándar y se explica.
function lessonDifficultyReason(decision,effective){return effective===decision.band?decision.reason:'La lección ya ajusta el apoyo según tu último intento; la práctica queda en estándar.'}
// Una lección en caché se generó con una banda pedida; si ya cambió (solo al empezar a enseñar, antes de la práctica), se regenera para que el contenido coincida con la etiqueta.
function lessonBandStale(goal,node,lesson){return Boolean(lesson)&&PRACTICE_BANDS.includes(lesson.difficulty_requested)&&lesson.difficulty_requested!==practiceBand(goal,node.id,'lesson').band}
function bandedQuestion(question,lesson,phase){
 if(!question||typeof question!=='object'||!lesson||!PRACTICE_BANDS.includes(lesson.difficulty_band)||!['INDEPENDENT','INTEGRATE'].includes(phase))return question;
 return {...question,difficulty_band:lesson.difficulty_band,difficulty_reason:String(lesson.difficulty_reason||'')}
}
function difficultyLine(band,reason){return E('small','Nivel: '+(DIFFICULTY_LABELS[band]||'estándar')+(reason?' · '+reason:''))}
function confirmationPayload(goal,node,target,band){return {goal:goal.goal,concept:node.name,target_dimension:target,difficulty:PRACTICE_BANDS.includes(band)?band:'standard',previous:confirmationPrompts(goal,node.id).slice(-20)}}
const CONFIRMATION_KINDS=Object.freeze({conceptual:'explanation',recognition:'recognition',variables:'variable_identification',units:'units',equation_manipulation:'equation_manipulation',method_selection:'method_selection',direct_application:'application',contextual_application:'context_case',interpretation:'interpretation',procedure:'procedure',memory:'recall',self_explanation:'self_explanation'});
const REPAIR_POLICY_VERSION='microtutoring_repair_episode_v1';
const REPAIR_TEACHING_VERSION='repair_teaching_v2';
const REPAIR_DIAGNOSIS_RECOVERY_VERSION='repair_diagnosis_recovery_v1';
const REPAIR_LIMITS=Object.freeze({max_depth:4,max_activities:6,max_diagnostics:3,max_parent_retests:2,max_transfer_checks:1});
const ALLOWED_DIMENSIONS=new Set(['conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','contextual_application','interpretation','transfer','procedure','memory','self_explanation']);
const TARGETED_ACTIVITY_FAMILIES=Object.freeze({variable_identification:['variables'],units:['units'],equation_manipulation:['equation_manipulation'],method_selection:['method_selection']});
const REVIEW_ACTIVITY_KINDS=Object.freeze({memory:'recall',variables:'variable_identification',units:'units',equation_manipulation:'equation_manipulation',method_selection:'method_selection'});
const ACTIVITY_ROLES={
 evidence_confirmation:{stage:'CONFIRMATION',dimensions:Object.keys(CONFIRMATION_KINDS),supports_independence:true,supports_transfer:false},
 diagnostic_probe:{stage:'DIAGNOSTIC',dimensions:['conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','procedure','memory','self_explanation'],supports_independence:true,supports_transfer:false},
 comprehension_check:{stage:'COMPREHENSION',dimensions:['conceptual','recognition','self_explanation'],supports_independence:false,supports_transfer:false},
 guided_practice:{stage:'GUIDED',dimensions:['variables','units','equation_manipulation','method_selection','direct_application','procedure'],supports_independence:false,supports_transfer:false},
 independent_practice:{stage:'INDEPENDENT',dimensions:['variables','units','equation_manipulation','method_selection','direct_application','procedure'],supports_independence:true,supports_transfer:false},
 integration:{stage:'INTEGRATE',dimensions:['contextual_application','interpretation','transfer'],supports_independence:true,supports_transfer:true},
 spaced_review:{stage:'REVIEW',dimensions:['conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','contextual_application','interpretation','procedure','memory','self_explanation'],supports_independence:true,supports_transfer:false},
 microtutor_check:{stage:'MICRO_TUTOR',dimensions:['conceptual','recognition'],supports_independence:false,supports_transfer:false},
 microtutor_guided:{stage:'MICRO_TUTOR',dimensions:['direct_application','procedure'],supports_independence:false,supports_transfer:false},
 microtutor_independent:{stage:'MICRO_TUTOR',dimensions:['direct_application','procedure'],supports_independence:true,supports_transfer:false},
 repair_diagnostic:{stage:'MICRO_TUTOR',dimensions:['conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','procedure'],supports_independence:false,supports_transfer:false},
 parent_retest:{stage:'PARENT_RETEST',dimensions:['conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','procedure'],supports_independence:true,supports_transfer:false},
 case_stage:{stage:'CASE',dimensions:['contextual_application','interpretation'],supports_independence:true,supports_transfer:false},
 transfer_check:{stage:'TRANSFER_CHECK',dimensions:['contextual_application','interpretation','transfer'],supports_independence:true,supports_transfer:true},
 transfer_probe:{stage:'TRANSFER_PROBE',dimensions:['transfer'],supports_independence:true,supports_transfer:true},
};
const LEARNING_FAILURE_STATUSES=new Set(['PARTIAL','MISCONCEPTION']);
function uniqueDimensions(values){return [...new Set((Array.isArray(values)?values:[]).filter(x=>ALLOWED_DIMENSIONS.has(x)))]}
function kindDimensions(kind){let k=String(kind||'').trim().toLowerCase();if(!k||k==='unknown')return [];if(Object.prototype.hasOwnProperty.call(TARGETED_ACTIVITY_FAMILIES,k))return [...TARGETED_ACTIVITY_FAMILIES[k]];if(/transfer/.test(k))return ['transfer','contextual_application','interpretation'];if(/context|integration|case|scenario/.test(k))return ['contextual_application','interpretation'];if(/interpret/.test(k))return ['interpretation'];if(/recognition|choice|multiple|matching|mcq/.test(k))return ['recognition'];if(/self.?explanation/.test(k))return ['conceptual','self_explanation'];if(/procedure/.test(k))return ['procedure','direct_application'];if(/calculation|problem|application|exercise/.test(k))return ['direct_application'];if(/recall|memory|retrieval/.test(k))return ['memory'];if(/explanation|concept/.test(k))return ['conceptual'];return []}
function uuid(){let c=globalThis.crypto;if(c&&typeof c.randomUUID==='function')return c.randomUUID();if(c&&typeof c.getRandomValues==='function'){let b=c.getRandomValues(new Uint8Array(16));b[6]=0x40|(b[6]&0x0f);b[8]=0x80|(b[8]&0x3f);let h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20)}return now().toString(36)+'-'+Math.random().toString(36).slice(2)}
function newId(prefix){return prefix+'-'+uuid()}
function policyError(code,message){let error=Error(message);error.code=code;return error}
function normalizeActivityContract(raw={}){raw=raw&&typeof raw==='object'?raw:{};return {activity_id:raw.activity_id||newId('activity'),node_id:raw.node_id||null,stage:raw.stage||'UNKNOWN',kind:raw.kind||'unknown',observable_dimensions:uniqueDimensions(raw.observable_dimensions),supports_independence:raw.supports_independence===true,supports_transfer:raw.supports_transfer===true,variant_id:raw.variant_id||null,is_novel_variant:raw.is_novel_variant===true,help_policy:raw.help_policy||'any_help_blocks_independence',role:raw.role||'unspecified',evidence_scope:raw.evidence_scope==='repair_episode'?'repair_episode':'node',episode_id:raw.episode_id||null,repair_stage:raw.repair_stage||null,question_prompt:String(raw.question_prompt||''),question_reference:String(raw.question_reference||''),difficulty_band:PRACTICE_BANDS.includes(raw.difficulty_band)?raw.difficulty_band:null}}
function activityContract(question={},nodeId,role){
 let source=question&&typeof question==='object'?question:{},explicit=source.activity_contract&&typeof source.activity_contract==='object'?source.activity_contract:{},policy=ACTIVITY_ROLES[role]||{stage:'UNKNOWN',dimensions:[],supports_independence:false,supports_transfer:false};
 let kind=source.kind||'unknown',safeDimensions=kindDimensions(kind).filter(x=>policy.dimensions.includes(x)),requested=Array.isArray(explicit.observable_dimensions)?explicit.observable_dimensions:Array.isArray(source.observable_dimensions)?source.observable_dimensions:safeDimensions,declared=uniqueDimensions(requested).filter(x=>safeDimensions.includes(x));
 let requestedIndependence=Object.prototype.hasOwnProperty.call(explicit,'supports_independence')?explicit.supports_independence===true:true,requestedTransfer=Object.prototype.hasOwnProperty.call(explicit,'supports_transfer')?explicit.supports_transfer===true:source.supports_transfer===true,requestedNovelty=explicit.is_novel_variant===true||source.is_novel_variant===true||Boolean(source.novelty_flags&&Object.values(source.novelty_flags).some(Boolean)),supportsTransfer=policy.supports_transfer===true&&requestedTransfer&&requestedNovelty;
 return normalizeActivityContract({...explicit,activity_id:explicit.activity_id||source.activity_id||newId('activity'),node_id:nodeId,stage:policy.stage,kind,observable_dimensions:declared,supports_independence:policy.supports_independence===true&&requestedIndependence,supports_transfer:supportsTransfer,variant_id:explicit.variant_id||source.variant_id||null,is_novel_variant:supportsTransfer&&requestedNovelty,role,evidence_scope:explicit.evidence_scope||source.evidence_scope,episode_id:explicit.episode_id||source.episode_id,repair_stage:explicit.repair_stage||source.repair_stage,question_prompt:source.prompt,question_reference:source.reference,difficulty_band:source.difficulty_band})
}
function evidenceTargets(activity){return uniqueDimensions(activity&&activity.observable_dimensions)}
function resultStatus(value){return value==='CORRECT'||LEARNING_FAILURE_STATUSES.has(value)||value==='UNKNOWN'?value:'UNKNOWN'}
function isLearningFailure(event){if(event?.counts_as_learning_failure===true)return true;if(event?.counts_as_learning_failure===false)return false;return event?.phase!=='DIAGNOSTIC'&&LEARNING_FAILURE_STATUSES.has(resultStatus(event?.result??event?.status))}
function isContradiction(event){if(event?.activity_kind==='placement_open_production')return false;if(event?.contradicts_sufficiency===true)return true;if(event?.contradicts_sufficiency===false)return false;return LEARNING_FAILURE_STATUSES.has(resultStatus(event?.result??event?.status))}
const PLACEMENT_VERSION='placement_v1',PLACEMENT_BATCH=8,PLACEMENT_HELD_CONFIDENCE=70,PLACEMENT_ACTIVE_STATES=new Set(['offered','active']),PLACEMENT_SKIPPABLE=new Set(['held','inferred_held']);
function placementLimit(goal){return Math.max(40,4*(goal?.placement?.area_id?placementScope(goal):(goal&&goal.nodes)||[]).length)}
function placementAncestors(goal,id){let byId=Object.fromEntries((goal.nodes||[]).map(n=>[n.id,n])),out=new Set(),stack=[...(byId[id]?.prerequisites||[])];while(stack.length){let x=stack.pop();if(!byId[x]||out.has(x)||x===id)continue;out.add(x);stack.push(...(byId[x].prerequisites||[]))}return out}
function placementDescendants(goal,id){let out=new Set(),changed=true;while(changed){changed=false;for(let n of goal.nodes||[]){if(out.has(n.id)||n.id===id)continue;if((n.prerequisites||[]).some(x=>x===id||out.has(x))){out.add(n.id);changed=true}}}return out}
const PLACEMENT_PRODUCTION_VERSION='placement_production_v1',PLACEMENT_PRODUCTION_MAX=3,PLACEMENT_PRODUCTION_KIND='placement_open_production';
function placementProductions(goal){let p=goal&&goal.placement;return p&&Array.isArray(p.productions)?p.productions:[]}
function placementProductionPlan(goal){let order=placementScope(goal).map(n=>n.id),prior=new Set([...(goal.placement?.evidenced_nodes||[]),...(goal.placement?.placed_nodes||[])]),ranked=order.map((id,i)=>({id,i,anc:placementAncestors(goal,id).size})).filter(x=>x.anc>=1&&!prior.has(x.id)).sort((a,b)=>b.anc-a.anc||b.i-a.i).slice(0,PLACEMENT_PRODUCTION_MAX).map(x=>x.id);return {version:PLACEMENT_PRODUCTION_VERSION,status:ranked.length?'planned':'none',node_ids:ranked,items:{}}}
function placementProductionState(goal,id){let p=goal?.placement||{},pr=p.production;if(!pr||pr.status==='none'||!Array.isArray(pr.node_ids)||!pr.node_ids.includes(id))return {demanded:false};if(!(Array.isArray(p.answers)?p.answers:[]).some(a=>a&&a.node_id===id&&a.status==='CORRECT'))return {demanded:false};let list=placementProductions(goal).filter(x=>x&&x.node_id===id);if(!list.length&&Array.isArray(pr.declined_node_ids)&&pr.declined_node_ids.includes(id))return {demanded:true,correct:false,failed:false,pending:false,declined:true};if(!list.length&&pr.status==='skipped')return {demanded:false};return {demanded:true,correct:list.some(x=>x.status==='CORRECT'),failed:list.some(x=>x.status!=='CORRECT'),pending:!list.length}}
function placementProductionBlocked(goal,id){let s=placementProductionState(goal,id);return s.demanded&&(!s.correct||s.failed)}
function probedPlacementStatus(answers){if(!answers.length)return null;let ok=answers.filter(a=>a.status==='CORRECT'),bad=answers.filter(a=>a.status!=='CORRECT'),sure=a=>Number.isFinite(a.learner_confidence)&&a.learner_confidence>=PLACEMENT_HELD_CONFIDENCE;if(ok.length&&bad.length)return 'fragile';if(ok.length)return ok.length>=2||ok.some(sure)?'held':'fragile';return bad.some(a=>a.status==='MISCONCEPTION'&&sure(a))?'misconception':'gap'}
const PLACEMENT_INFERENCE_MIN_CORRECT=2;
// Un tema ya saltado antes de esta prueba ('placed') no se vuelve a preguntar, salvo que falle algo en lo que se apoya ('conflict').
function placementAnswerFailed(goal,id){return (goal.placement?.answers||[]).some(a=>a&&a.node_id===id&&a.status!=='CORRECT')||placementProductionState(goal,id).failed===true}
function placementStatuses(goal){let p=goal.placement||{},answers=Array.isArray(p.answers)?p.answers:[],own={},heldInf=new Set(),gapInf=new Set(),prior=new Set(Array.isArray(p.evidenced_nodes)?p.evidenced_nodes:[]),placed=new Set(Array.isArray(p.placed_nodes)?p.placed_nodes:[]),out={};for(let n of goal.nodes||[]){own[n.id]=probedPlacementStatus(answers.filter(a=>a.node_id===n.id));if(own[n.id]==='held'&&placementProductionBlocked(goal,n.id))own[n.id]='fragile'}let directCorrect=answers.filter(a=>a&&a.status==='CORRECT').length;for(let n of goal.nodes||[]){if(own[n.id]==='held'&&directCorrect>=PLACEMENT_INFERENCE_MIN_CORRECT)for(let a of placementAncestors(goal,n.id))heldInf.add(a);if(own[n.id]==='gap'||own[n.id]==='misconception')for(let d of placementDescendants(goal,n.id))gapInf.add(d)}for(let n of goal.nodes||[]){let id=n.id,mine=own[id];out[id]=mine==='fragile'&&placed.has(id)&&!placementAnswerFailed(goal,id)?'placed':mine==='fragile'&&heldInf.has(id)&&!placementProductionBlocked(goal,id)?'held':mine?mine:prior.has(id)?'evidenced':placed.has(id)?(gapInf.has(id)?'conflict':'placed'):heldInf.has(id)&&gapInf.has(id)?'conflict':heldInf.has(id)?'inferred_held':gapInf.has(id)?'inferred_gap':'unprobed'}return out}
function nextPlacementNode(goal){let st=placementStatuses(goal),order=placementScope(goal).map(n=>n.id),open=order.filter(id=>st[id]==='unprobed'||st[id]==='conflict'),answers=goal.placement?.answers||[];if(open.length){if(!answers.length)return open[open.length-1];let best=null,score=-1;for(let id of open){let anc=[...placementAncestors(goal,id)].filter(x=>open.includes(x)).length,des=[...placementDescendants(goal,id)].filter(x=>open.includes(x)).length,value=Math.min(anc,des);if(value>=score){score=value;best=id}}return best}let fragile=order.filter(id=>st[id]==='fragile'&&!placementProductionBlocked(goal,id)&&answers.filter(a=>a.node_id===id).length<2);return fragile.length?fragile[fragile.length-1]:null}
// Posición del último retiro del salto: lo anterior a él (PLACEMENT_SKIP o CURRICULUM_CONTINUED) deja de valer; los eventos no se borran.
function skipRevokedAt(events,id){return events.findLastIndex(e=>e&&e.type==='PLACEMENT_SKIP_REVOKED'&&e.node_id===id)}
// Hay un salto o continuación sin retirar, aunque ahora algo (un repaso de prerrequisito) lo tenga en pausa.
function standingSkip(goal,id){const events=Array.isArray(goal?.events)?goal.events:[];return events.findLastIndex(e=>e&&(e.type==='PLACEMENT_SKIP'||e.type==='CURRICULUM_CONTINUED')&&e.node_id===id)>skipRevokedAt(events,id)}
function placementSkipped(goal,id){let events=Array.isArray(goal?.events)?goal.events:[],at=events.findLastIndex(e=>e&&e.type==='PLACEMENT_SKIP'&&e.node_id===id),skip=events[at];if(at<0||skipRevokedAt(events,id)>at)return false;let p=goal.placement;if(p?.status==='done'&&Number(p.finished_at)>=skip.at&&(p.summary?.[id]==='gap'||p.summary?.[id]==='misconception'))return false;if(events.some(e=>e&&e.type==='EVIDENCE'&&(e.at||e.timestamp||0)>=skip.at&&e.counts_as_learning_failure===true&&e.node_id===id))return false;return !prerequisiteReviews(goal).some(r=>r.prerequisite===id)}
