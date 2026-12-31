const STEP_VERSION='step_lessons_v1',STEP_MAX_REPAIRS=2;
function stepsReady(lesson){return Boolean(lesson&&Array.isArray(lesson.steps)&&lesson.steps.length>=2&&lesson.steps.every(x=>x&&x.step_id&&x.predict&&x.body&&x.check&&x.check.item_id))}
function stepLessonKey(lesson){return stepsReady(lesson)?lesson.steps.map(x=>x.check.item_id).join('|'):null}
function stepState(goal,id){let s=goal.session,key=stepLessonKey(goal.lessons?.[id]);if(!s.step||s.step.version!==STEP_VERSION||s.step.node_id!==id||s.step.lesson_key!==key)s.step={version:STEP_VERSION,node_id:id,lesson_key:key,index:0,stage:'predict',misses:0,repair:null,unresolved:[],misconceptions:[]};return s.step}
function currentStep(goal,id){let l=goal.lessons?.[id],st=stepState(goal,id);return stepsReady(l)?l.steps[st.index]||null:null}
function stepFinished(goal,id){let l=goal.lessons?.[id],st=stepState(goal,id);return stepsReady(l)&&st.index>=l.steps.length}
function activeStepCheck(goal,id){let st=stepState(goal,id);return st.repair?.check||currentStep(goal,id)?.check||null}
function stepPush(goal,event){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({...event,at:Date.now(),policy_version:STEP_VERSION})}
function stepAdvance(goal,id){let st=stepState(goal,id);st.index+=1;st.stage=stepFinished(goal,id)?'done':'predict';st.misses=0;st.repair=null}
function submitStepPrediction(goal,id,text,confidence=null){let st=stepState(goal,id),step=currentStep(goal,id);if(!step||st.stage!=='predict')throw policyError('STALE_STEP','Este paso ya no está activo.');let guess=String(text||'').trim().slice(0,600);stepPush(goal,{type:'PREDICTION',node_id:id,step_id:step.step_id,text:guess,dont_know:guess==='',learner_confidence:guess===''?null:normalizeLearnerConfidence(confidence)});noteTeachingExposure(goal,id,Date.now());st.stage='teach';save();return true}
function openStepCheck(goal,id){let st=stepState(goal,id);if(st.stage!=='teach')throw policyError('STALE_STEP','Este paso ya no está activo.');st.stage='check';save();return true}
function applyStepCheck(goal,id,item,result,attemptId,selected,confidence,reasoning=''){if((goal.events||[]).some(e=>e&&e.type==='STEP_CHECK'&&e.attempt_id===attemptId))return false;let st=stepState(goal,id),step=currentStep(goal,id),expected=activeStepCheck(goal,id);if(!step||st.stage!=='check'||!expected||expected.item_id!==item.item_id)throw policyError('STALE_STEP','Esta comprobación ya no está activa.');if(!result||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id||result.node_id!==id)throw policyError('INVALID_STEP_RESULT','La corrección no corresponde a la comprobación.');let conf=selected===null?null:normalizeLearnerConfidence(confidence);markReviewExposure(goal,id,now());stepPush(goal,{type:'STEP_CHECK',node_id:id,step_id:step.step_id,item_id:item.item_id,attempt_id:attemptId,status:result.status,learner_confidence:conf,calibration_signal:calibrationSignal(result.status,conf),reasoning_text:String(reasoning||'').trim().slice(0,1200),repair:Boolean(st.repair),misses_before:st.misses});if(result.status==='CORRECT'){stepAdvance(goal,id);save();return true}st.misses+=1;st.misconceptions.push(String(result.selected_misconception||'').slice(0,300));st.last_attempt_id=attemptId;st.last_item_id=item.item_id;if(st.misses>STEP_MAX_REPAIRS){markStepUnresolved(goal,id,'max_repairs');return true}st.stage='repair';save();return true}
function markStepUnresolved(goal,id,reason){let st=stepState(goal,id),step=currentStep(goal,id);if(!step)return false;st.unresolved.push(step.step_id);stepPush(goal,{type:'STEP_UNRESOLVED',node_id:id,step_id:step.step_id,reason,misconceptions:st.misconceptions.filter(Boolean)});st.misconceptions=[];stepAdvance(goal,id);save();return true}
function applyStepRepair(goal,id,repair){let st=stepState(goal,id);if(st.stage!=='repair')throw policyError('STALE_STEP','Este paso ya no necesita reparación.');if(!repair||!String(repair.body||'').trim()||!repair.check||!repair.check.item_id)throw policyError('INVALID_STEP_REPAIR','La reparación está incompleta.');st.repair={body:String(repair.body),check:repair.check};st.stage='teach';noteTeachingExposure(goal,id,Date.now());save();return true}
function finishStepLesson(goal,id){if(!stepFinished(goal,id))throw policyError('STEPS_PENDING','Faltan pasos por completar.');dailyStepsDone(goal);let s=goal.session;s.mode='COMPREHENSION';state(goal,id).level=Math.max(1,state(goal,id).level);s.step=null;save();extractLessonGraph(goal,id);render();return true}
// worked_examples_v1 (L4a): inversión por pericia. teachingSupport es pura; freezeTeachingSupport fija la decisión por lección.
// «lean» solo salta la lección por pasos y los ejemplos con huecos. Ninguna función de este bloque crea EVIDENCE ni exposición.
const WEX_VERSION='worked_examples_v1';
// Primera creación de la lección del tema: sobrevive a regeneraciones porque el evento TEACHING_SUPPORT la conserva.
function teachingFirstCreated(goal,id,l){const starts=[...(Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&e.type==='TEACHING_SUPPORT'&&e.node_id===id&&Number.isFinite(e.lesson_created_at)).map(e=>e.lesson_created_at),...[l?.first_created_at,l?.created_at].filter(Number.isFinite)];return starts.length?Math.min(...starts):null}
// Ventana del fallo posterior: desde la primera creación del tema o desde el último acierto, lo que proteja más.
function failureWindowStart(goal,id,l){const first=teachingFirstCreated(goal,id,l),correct=(Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&resultStatus(e.result??e.status)==='CORRECT').map(e=>Number(e.at)).filter(Number.isFinite),starts=[first,...(correct.length?[Math.max(...correct)]:[])].filter(Number.isFinite);return starts.length?Math.min(...starts):0}
// Un único TEACHING_SUPPORT por lección (clave: created_at); si ya existe, se actualiza su decisión y motivos.
function upsertTeachingSupport(goal,id,l,support,reasons){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 const key=Number.isFinite(l?.created_at)?l.created_at:null,found=goal.events.filter(e=>e&&e.type==='TEACHING_SUPPORT'&&e.node_id===id&&(e.lesson_created_at??null)===key).pop();
 if(found){found.support=support;found.reasons=[...reasons];found.updated_at=now();return found}
 const ev={type:'TEACHING_SUPPORT',version:WEX_VERSION,node_id:id,lesson_created_at:key,support,reasons:[...reasons],creates_evidence:false,at:now(),policy_version:WEX_VERSION};
 goal.events.push(ev);return ev;
}
function supportVetoes(goal,id,l){
 const out=[],mode=l?.adaptation_mode;
 if(mode==='repair'||mode==='scaffold')out.push(mode);
 const events=(Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id),last=events.at(-1);
 if(last&&(resultStatus(last.result??last.status)==='UNKNOWN'||last.error_type==='lack_of_exposure'))out.push('ultimo_desconocido');
 const since=failureWindowStart(goal,id,l);
 if(events.some(e=>isLearningFailure(e)&&Number(e.at)>since))out.push('fallo_posterior');
 if(prerequisiteReviews(goal).some(r=>r.source===id||r.prerequisite===id))out.push('prerequisite_review');
 if(l?.support_optin===true)out.push('support_optin');
 const st=goal?.session?.step;if(st&&st.node_id===id&&(Number(st.index)>0||(st.stage&&st.stage!=='predict')))out.push('pasos_iniciados');
 return out;
}
function teachingSupport(goal,id,l){
 const lesson=l||{},reasons=[],vetoes=supportVetoes(goal,id,lesson);
 if(lesson.support===undefined&&!Number.isFinite(lesson.created_at))vetoes.push('legacy_sin_support');
 if(lesson.adaptation_mode==='consolidate')reasons.push('consolidate');
 const placement=placementStatuses(goal||{})[id];
 if(PLACEMENT_SKIPPABLE.has(placement))reasons.push(placement==='held'?'placement_held':'placement_inferred_held');
 if(practiceBandState(goal,id).band==='challenge')reasons.push('challenge_band');
 if(lesson.target_dimension){const cov=(goal?.coverage||[]).find(c=>c.id===id),d=(cov?.dimensions||[]).find(x=>x.id===lesson.target_dimension);if(d&&independentSuccesses(d).length>=1)reasons.push('independent_target')}
 if(vetoes.length)return {support:'full',reasons:vetoes};
 if(reasons.length)return {support:'lean',reasons};
 return {support:'full',reasons:['sin_senal_de_pericia']};
}
function returnToFullSupport(goal,id,reasons=[]){const l=goal?.lessons?.[id];if(!l||(l.support==='full'&&l.support_returned===true))return false;l.support='full';l.support_returned=true;l.support_optin=true;l.support_reasons=[...reasons,'retorno'];upsertTeachingSupport(goal,id,l,'full',l.support_reasons);save();return true}
function freezeTeachingSupport(goal,id,l){
 if(!l||typeof l!=='object')return null;
 if(l.support===undefined){
  const d=teachingSupport(goal,id,l);
  l.support=d.support;l.support_reasons=d.reasons;l.support_at=now();
  if(Number.isFinite(l.created_at))upsertTeachingSupport(goal,id,l,d.support,d.reasons);
  save();return l.support;
 }
 if(l.support==='lean'){const vetoes=supportVetoes(goal,id,l);if(vetoes.length)returnToFullSupport(goal,id,vetoes)}
 return l.support;
}
async function fetchLessonSteps(goal,n,l){let parent=goal.nodes.find(x=>x.id===goal.session.stack?.[goal.session.stack.length-1])?.name||goal.goal,res=await api('/api/lesson/steps',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id,goal:goal.goal,name:n.name,parent,explanation:l.explanation,example:l.example,common_error:l.common_error,target_dimension:l.target_dimension||null,learner_requested:Boolean(l.support_optin||l.support_returned)});if(goal!==g()||goal.session.node!==n.id)return false;if(res&&res.code==='STEPS_NOT_NEEDED'){const vetoed=supportVetoes(goal,n.id,l).length>0||l.support_returned===true||!Number.isFinite(l.created_at);if(vetoed){l.steps=[]}else if(l.support!=='lean'){l.support='lean';l.support_reasons=[...(l.support_reasons||[]).filter(r=>r!=='sin_senal_de_pericia'),'servidor_consolidate'];upsertTeachingSupport(goal,n.id,l,'lean',l.support_reasons)}save();return false}l.steps=Array.isArray(res.steps)?res.steps:[];if(res.content_check)l.steps_check=res.content_check;save();return stepsReady(l)}
async function fetchStepRepair(goal,n,l){let st=stepState(goal,n.id),step=currentStep(goal,n.id),res=await api('/api/lesson/step/repair',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id,item_id:st.last_item_id,attempt_id:st.last_attempt_id,goal:goal.goal,name:n.name,body:st.repair?.body||step?.body||''});if(goal!==g()||goal.session.node!==n.id)return false;return applyStepRepair(goal,n.id,res)}
const FADE_VERSION='faded_examples_v1',FADE_MODES=new Set(['initial','scaffold']);
function fadedAllowed(l){return Boolean(l)&&l.worked===undefined&&l.support!=='lean'&&FADE_MODES.has(l.adaptation_mode)&&l.faded!==null&&!l.faded_skipped&&!l.faded_done}
function fadedValid(res){return Boolean(res&&res.schema_version===FADE_VERSION&&Array.isArray(res.worked?.steps)&&res.worked.steps.length>=3&&res.worked.steps.length<=5&&String(res.worked.prompt||'').trim()&&Array.isArray(res.faded?.steps)&&res.faded.steps.length>=3&&res.faded.steps.length<=5&&String(res.faded.prompt||'').trim()&&res.faded.steps.every(x=>x&&(x.blank===true?x.check&&x.check.item_id&&Array.isArray(x.check.options):typeof x.text==='string'&&x.text.trim()))&&res.faded.steps.filter(x=>x.blank===true).length>=1&&res.faded.steps.filter(x=>x.blank===true).length<=2)}
async function fetchFaded(goal,n,l){try{let res=await api('/api/lesson/faded',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id,goal:goal.goal,name:n.name,explanation:l.explanation,example:l.example});if(goal!==g()||goal.session.node!==n.id)return false;l.faded=fadedValid(res)?res:null;save();return l.faded!==null}catch(e){if(goal===g()&&goal.session.node===n.id){l.faded=null;save()}return false}}
function fadedBlanks(l){return (l?.faded?.faded?.steps||[]).filter(x=>x&&x.blank===true).map(x=>x.check)}
function fadedAnswered(goal,item){return (goal.events||[]).find(e=>e&&e.type==='FADED_STEP'&&e.item_id===item.item_id)||null}
function applyFadedStep(goal,id,item,result,attemptId,selected,confidence){goal.events=Array.isArray(goal.events)?goal.events:[];if(goal.events.some(e=>e&&e.type==='FADED_STEP'&&e.attempt_id===attemptId))return false;if(!result||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id||result.node_id!==id)throw policyError('INVALID_FADED_RESULT','La corrección no corresponde al hueco.');let conf=selected===null?null:normalizeLearnerConfidence(confidence);markReviewExposure(goal,id,now());goal.events.push({type:'FADED_STEP',node_id:id,item_id:item.item_id,attempt_id:attemptId,status:result.status,learner_confidence:conf,at:now(),policy_version:FADE_VERSION});save();return true}
async function fadedStage(b,goal,n,l,force=false){if(l.faded===undefined){b.append(E('p','Preparando un ejemplo con huecos…'));const at=viewKey();let ran=await task('Preparando un ejemplo con huecos…',async()=>{await fetchFaded(goal,n,l)});if(!ran){markViewPending(goal,n.id);b.append(E('p','Hay otra acción en curso; el ejemplo se prepara en cuanto termine.'));return true}if(l.faded===undefined&&goal===g()){l.faded=null;save()}renderAt(at);return true}
 if(!(force?Boolean(l.faded)&&!l.faded_skipped&&!l.faded_done:fadedAllowed(l))||!l.faded)return false;
 if(!l.faded_exposed){l.faded_exposed=true;noteTeachingExposure(goal,n.id,Date.now());save()}
 let f=l.faded;b.append(E('h3','Un ejemplo resuelto'),X('p',f.worked.prompt));uncheckedNote(b,f.content_check);f.worked.steps.forEach((t,i)=>b.append(X('p',(i+1)+'. '+t)));
 b.append(E('h3','Ahora tú: completa los huecos'),E('small','Es práctica con apoyo: no cuenta como dominio. Puedes saltarla.'),X('p',f.faded.prompt));
 let pending=null,blankNo=0;f.faded.steps.forEach((st,i)=>{if(st.blank!==true){b.append(X('p',(i+1)+'. '+st.text));return}blankNo++;let done=fadedAnswered(goal,st.check);if(done){b.append(E('p',(i+1)+'. Hueco '+blankNo+': '+({CORRECT:'acertaste',MISCONCEPTION:'no coincidió',UNKNOWN:'sin respuesta'})[done.status]))}else if(!pending){pending=st.check;b.append(E('p',(i+1)+'. Hueco '+blankNo+' (responde abajo)'))}else b.append(E('p',(i+1)+'. Hueco '+blankNo+' (después)'))});
 if(pending)renderPlacementItem(b,goal,pending,{route:'/api/lesson/faded/answer',apply:(g1,it,result,attemptId,selected,conf)=>applyFadedStep(g1,n.id,it,result,attemptId,selected,conf)});
 else b.append(E('p','Completaste el ejemplo con huecos.'),B('Continuar',()=>{l.faded_done=true;save();render()}));
 b.append(B('Saltar ejemplo',()=>{l.faded_skipped=true;save();render()},true));return true}
// worked_examples_v1 (L4b): ejemplo resuelto con gemelos, «¿Por qué este paso?» y escalera de huecos.
// Ningún paso de este bloque crea EVIDENCE, TRUST, cobertura ni ancla. Los huecos son FADED_STEP con worked_version (no cuentan para racha).
const WEX_LADDER_MAX=3,WEX_NEED=r=>r===2?2:1;
const workedInFlight=new Set();
// Un conjunto por lección: undefined (sin pedir), null (no disponible) u objeto. Lecciones con faded definido siguen el flujo antiguo.
function workedAllowed(l){if(!l||l.support==='lean'||!FADE_MODES.has(l.adaptation_mode))return false;if(l.worked===undefined)return l.faded===undefined;return Boolean(l.worked)&&!l.worked_skipped&&!l.worked_done}
function workedValid(res){const w=res&&res.worked,t=res&&res.twins;const whys=Array.isArray(w&&w.steps)?w.steps.filter(s=>s&&s.why):[];return Boolean(res&&res.schema_version===WEX_VERSION&&res.set_id&&w&&String(w.prompt||'').trim()&&Array.isArray(w.steps)&&w.steps.length>=3&&w.steps.length<=5&&w.steps.every(s=>s&&String(s.text||'').trim())&&whys.length>=2&&whys.length<=3&&whys.every(s=>Array.isArray(s.why.options)&&s.why.options.length>=3&&s.why.options.length<=4)&&Array.isArray(t)&&t.length>=3&&t.length<=4&&t.every(x=>x&&Number.isInteger(x.index)&&String(x.prompt||'').trim()))}
// Pura: solo mira los FADED_STEP del conjunto y los cierres ya registrados. Una apertura completa tiene 2 huecos en peldaño 2 y 1 en los demás.
function workedLadder(goal,set){
 const ends=(goal?.events||[]).filter(e=>e&&e.type==='WORKED_LADDER_END'&&e.set_id===set?.set_id);
 if(ends.length){const e=ends.at(-1);return {rung:Number(e.final_rung)||1,state:e.reason}}
 const evs=(goal?.events||[]).filter(e=>e&&e.type==='FADED_STEP'&&e.worked_version===WEX_VERSION&&e.set_id===set?.set_id);
 const groups=[];for(const e of evs){const k=e.twin_index+'|'+e.rung,last=groups.at(-1);if(last&&last.key===k)last.items.push(e);else groups.push({key:k,rung:Number(e.rung)||1,items:[e]})}
 let rung=1,streak=0;
 for(const g of groups){
  if(g.items.length<WEX_NEED(g.rung))break;
  if(g.items.slice(0,WEX_NEED(g.rung)).every(x=>x.status==='CORRECT')){if(g.rung>=WEX_LADDER_MAX)return {rung:WEX_LADDER_MAX,state:'solo_correct'};rung=g.rung+1;streak=0;continue}
  if(g.rung===1){streak+=1;if(streak>=2)return {rung:1,state:'needs_teaching'}}else streak=0;
  rung=Math.max(1,g.rung-1);
 }
 return {rung,state:'continue'};
}
// «¿Por qué este paso?»: abierto tras dos aciertos de menú seguidos (ítems distintos); vuelve al menú tras «Dije otra cosa».
function whyMode(goal,nodeId){
 const seen=new Set(),ev=[];for(const e of goal?.events||[]){if(!e||e.type!=='WORKED_WHY'||e.node_id!==nodeId||!e.item_id||seen.has(e.item_id))continue;seen.add(e.item_id);ev.push(e)}
 const last=ev.at(-1);if(!last)return 'menu';
 if(last.mode==='open')return last.self_match==='no'?'menu':'open';
 const two=ev.slice(-2);return two.length===2&&two.every(e=>e.mode==='menu'&&e.status==='CORRECT')?'open':'menu';
}
function applyWorkedBlank(goal,setId,opening,item,result,attemptId,selected,conf){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 if(goal.events.some(e=>e&&e.type==='FADED_STEP'&&(e.attempt_id===attemptId||e.item_id===item.item_id)))return false;
 if(!result||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id)throw policyError('INVALID_FADED_RESULT','La corrección no corresponde al hueco.');
 goal.events.push({type:'FADED_STEP',node_id:item.node_id,item_id:item.item_id,attempt_id:attemptId,status:result.status,learner_confidence:selected===null?null:normalizeLearnerConfidence(conf),at:now(),policy_version:FADE_VERSION,
  worked_version:WEX_VERSION,set_id:setId,twin_index:opening.twin_index,rung:opening.rung,blank_kind:opening.blank_kind,step_index:opening.step_index??null});
 const sw=goal.session?.worked;if(sw&&sw.set_id===setId)(sw.results=sw.results||{})[item.item_id]={status:result.status,step_text:result.step_text||null,correct_value:result.correct_value??null,correct_unit:result.correct_unit??null,correct_order:result.correct_order||null,explanation:result.explanation||null};
 save();return true;
}
function applyWorkedWhy(goal,nodeId,p){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 if(goal.events.some(e=>e&&e.type==='WORKED_WHY'&&e.item_id===p.item_id))return false;
 goal.events.push({type:'WORKED_WHY',version:WEX_VERSION,node_id:nodeId,set_id:p.set_id??null,step_index:p.step_index??null,item_id:p.item_id,attempt_id:p.attempt_id??null,mode:p.mode,status:p.status??null,self_match:p.self_match??null,text:p.text?String(p.text).slice(0,600):null,creates_evidence:false,at:now()});
 save();return true;
}
function workedEnd(goal,id,l,reason,rung){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 if(!goal.events.some(e=>e&&e.type==='WORKED_LADDER_END'&&e.set_id===(l.worked?.set_id??null)))goal.events.push({type:'WORKED_LADDER_END',version:WEX_VERSION,node_id:id,set_id:l.worked?.set_id??null,reason,final_rung:rung,creates_evidence:false,at:now()});
 l.worked_done=true;save();return true;
}
// Dos fallos seguidos en peldaño 1: la lección vuelve a ser paso a paso (apoyo completo, pedido por el sistema).
function workedNeedsTeaching(goal,id,l){workedEnd(goal,id,l,'needs_teaching',1);returnToFullSupport(goal,id,['needs_teaching']);return true}
async function workedOpen(goal,n,l,rung){
 const set=l.worked;if(!set||!Array.isArray(set.twins))return false;
 const used=new Set(l.worked_opened||[]),index=set.twins.map(t=>t.index).find(i=>!used.has(i));
 if(index===undefined){workedEnd(goal,n.id,l,'exhausted',rung);return false}
 let view=null;try{view=await api('/api/lesson/worked/open',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,set_id:set.set_id,index,rung})}catch(e){note('No pude preparar este gemelo ahora; intenta de nuevo.',true);return false}
 if(goal!==g()||!view||view.set_id!==set.set_id)return false;
 l.worked_opened=[...used,index];goal.session.worked={set_id:set.set_id,index,rung:Number(view.rung)||rung,view,results:{}};save();return true;
}
// «Ya puedo solo»: registra el salto y abre el problema solo (peldaño 3) del siguiente gemelo.
async function workedSelfSkip(goal,id,l){
 if(!l.worked)return false;const lad=workedLadder(goal,l.worked);if(lad.state!=='continue')return false;
 goal.events.push({type:'WORKED_LADDER_END',version:WEX_VERSION,node_id:id,set_id:l.worked.set_id,reason:'self_skip',final_rung:lad.rung,creates_evidence:false,at:now()});save();
 return workedOpen(goal,{id},l,3);
}
async function fetchWorked(goal,n,l){
 const key=goal.id+':'+n.id;if(workedInFlight.has(key))return false;workedInFlight.add(key);
 try{
  const avoid=['check','guided','independent','integration'].map(k=>l[k]&&l[k].prompt).filter(Boolean);
  const res=await api('/api/lesson/worked',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id,goal:goal.goal,name:n.name,explanation:l.explanation,example:l.example,avoid,target_dimension:l.target_dimension||null,learner_requested:Boolean(l.support_optin||l.support_returned)});
  if(goal!==g()||goal.session.node!==n.id)return false;
  l.worked=res&&res.code!=='WORKED_NOT_NEEDED'&&workedValid(res)?res:null;save();return l.worked!==null;
 }catch(e){if(goal===g()&&goal.session.node===n.id){l.worked=null;save()}return false}
 finally{workedInFlight.delete(key)}
}
function workedRenderBlank(b,goal,n,l,sw,item){
 const set=l.worked,opening={twin_index:sw.index,rung:sw.rung,blank_kind:item.blank_kind,step_index:item.step_index??null};
 const apply=(g1,it,result,attemptId,selected,conf)=>applyWorkedBlank(g1,set.set_id,opening,it,result,attemptId,selected,conf);
 if(item.blank_kind==='choice')return renderPlacementItem(b,goal,item,{route:'/api/lesson/worked/answer',apply});
 if(item.blank_kind==='numeric')return renderWorkedNumeric(b,goal,item,apply);
 return renderWorkedOrdering(b,goal,item,apply);
}
function workedSend(goal,item,body){return api('/api/lesson/worked/answer',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:item.item_id,...body})}
function renderWorkedNumeric(b,goal,item,apply){
 const attemptId=newId('attempt'),slot=E('div'),feedback=E('div'),value=E('input'),unit=E('input');slot.className='wex-slot';
 value.inputMode='decimal';value.placeholder='Valor';value.setAttribute?.('aria-label','Valor del resultado');unit.placeholder='Unidad';unit.setAttribute?.('aria-label','Unidad');feedback.setAttribute?.('aria-live','polite');
 const send=answerGate(()=>[submit,unknown,value,unit],'Corrigiendo…',async answered=>{let result;try{result=await workedSend(goal,item,{attempt_id:attemptId,value:answered?value.value:'',unit:answered?unit.value:''})}catch(e){throw e}
  for(const x of [submit,unknown,value,unit])x.disabled=true;apply(goal,item,result,attemptId,answered&&value.value!==''?value.value:null,null);
  feedback.replaceChildren(E('p',({CORRECT:'Correcto.',MISCONCEPTION:'No coincidió.',UNKNOWN:'Sin respuesta.'})[result.status]||''),X('p','Resultado: '+result.correct_value+' '+result.correct_unit),X('p',String(result.step_text||'')),B('Siguiente',()=>render()))});
 const submit=B('Responder',()=>send(true)),unknown=B('No sé',()=>send(false),true);
 slot.append(X('p',item.prompt),value,unit,submit,unknown);b.append(slot,feedback);
}
function renderWorkedOrdering(b,goal,item,apply){
 const attemptId=newId('attempt'),picked=[],feedback=E('div'),slot=E('div'),shown=X('p','Orden: 0 de '+item.steps.length);slot.className='wex-slot';feedback.setAttribute?.('aria-live','polite');
 const cards=item.steps.map(st=>{const x=B(st.text,()=>{if(picked.includes(st.id))return;picked.push(st.id);x.disabled=true;shown.textContent='Orden: '+picked.length+' de '+item.steps.length});x.className='option-card';return x});
 const send=answerGate(()=>[...cards,submit,unknown],'Corrigiendo…',async order=>{let result;try{result=await workedSend(goal,item,{attempt_id:attemptId,order})}catch(e){throw e}
  for(const x of [...cards,submit,unknown])x.disabled=true;apply(goal,item,result,attemptId,order,null);
  feedback.replaceChildren(E('p',({CORRECT:'Orden correcto.',MISCONCEPTION:'El orden no coincide.',UNKNOWN:'Sin respuesta.'})[result.status]||''),X('p',(result.correct_order||[]).map(x=>x.text).join(' → ')),B('Siguiente',()=>render()))});
 const submit=B('Responder',()=>send(picked.length===item.steps.length?picked.slice():null)),unknown=B('No sé',()=>send(null),true);
 slot.append(X('p',item.prompt),...cards,shown,submit,unknown);b.append(slot,feedback);
}
function whyBlock(goal,nodeId,step,setId,index){
 const box=E('div');box.className='wex-why';const why=step.why;
 if(goal.events.some(e=>e&&e.type==='WORKED_WHY'&&e.item_id===why.item_id)){box.append(E('small','Ya respondiste este porqué.'));return box}
 if(whyMode(goal,nodeId)==='menu'){
  box.append(B('¿Por qué este paso?',()=>{box.replaceChildren();renderPlacementItem(box,goal,{...why,node_id:nodeId},{route:'/api/lesson/worked/why',apply:(g1,it,result,attemptId)=>applyWorkedWhy(g1,nodeId,{set_id:setId,step_index:index,item_id:it.item_id,attempt_id:attemptId,mode:'menu',status:result.status})})},true));
  return box;
 }
 const ta=E('textarea'),feedback=E('div'),attemptId=newId('attempt');ta.placeholder='Escribe con tus palabras por qué se hace este paso (1 a 600 caracteres).';ta.maxLength=600;feedback.setAttribute?.('aria-live','polite');
 const submit=B('Comparar con la explicación',answerTap('Guardando…',async()=>{const at=screenKey();const text=String(ta.value||'').trim();if(!text){note('Escribe algo antes de comparar.',true);return}
  const res=await api('/api/lesson/worked/why/open',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:why.item_id,attempt_id:attemptId,text});ta.disabled=true;submit.disabled=true;
  const self=(label,match)=>B(label,()=>{applyWorkedWhy(goal,nodeId,{set_id:setId,step_index:index,item_id:why.item_id,attempt_id:attemptId,mode:'open',self_match:match,text});renderAt(at)},match==='no');
  feedback.replaceChildren(X('p',String(res.explanation||'')),E('p','¿Qué dijiste frente a esta explicación?'),self('Dije lo mismo','si'),self('En parte','parcial'),self('Dije otra cosa','no'))}));
 box.append(ta,submit,feedback);return box;
}
function workedOpeningBlanks(b,goal,sw){
 const v=sw.view;b.append(E('h3','Ahora tú: completa el gemelo'),E('small','Es práctica con apoyo: no cuenta como dominio.'),X('p',v.prompt));
 v.steps.forEach((st,i)=>b.append(st.blank?E('p',(i+1)+'. Hueco'):X('p',(i+1)+'. '+st.text)));
 let pending=null;
 v.blanks.forEach((bl,i)=>{const done=fadedAnswered(goal,bl);if(done)b.append(E('p','Hueco '+(i+1)+': '+({CORRECT:'acertaste',MISCONCEPTION:'no coincidió',UNKNOWN:'sin respuesta'})[done.status]));else if(!pending)pending=bl;else b.append(E('p','Hueco '+(i+1)+' (después)'))});
 return pending;
}
function workedSolutions(b,sw){
 b.append(E('h3','Así se resuelve el gemelo'));
 sw.view.blanks.forEach(bl=>{const r=(sw.results||{})[bl.item_id];if(!r)return;if(bl.blank_kind==='numeric')b.append(X('p','Resultado: '+r.correct_value+' '+r.correct_unit));if(r.step_text)b.append(X('p',String(r.step_text)));if(r.explanation)b.append(X('p',String(r.explanation)));if(Array.isArray(r.correct_order))b.append(X('p',r.correct_order.map(x=>x.text).join(' → ')))});
}
async function workedStage(b,goal,n,l,force=false){
 if(l.worked===undefined&&l.faded===undefined){b.append(E('p','Preparando un ejemplo resuelto…'));const at=viewKey();let ran=await task('Preparando un ejemplo resuelto…',async()=>{await fetchWorked(goal,n,l)});if(!ran){markViewPending(goal,n.id);b.append(E('p','Hay otra acción en curso; el ejemplo se prepara en cuanto termine.'));return true}if(l.worked===undefined&&goal===g()){l.worked=null;save()}renderAt(at);return true}
 if(!(force?Boolean(l.worked)&&!l.worked_skipped&&!l.worked_done:workedAllowed(l))||!l.worked)return false;
 const set=l.worked,today=dailyDate();
 if(!l.worked_exposed){l.worked_exposed=true;noteTeachingExposure(goal,n.id,Date.now())}
 else if(l.worked_day&&l.worked_day!==today)recordFormativeExposure(goal,n.id,'worked_example',set.set_id+':'+today);
 l.worked_day=today;save();
 b.append(E('h3','Un ejemplo resuelto'),E('small','Es práctica con apoyo: no cuenta como dominio.'),X('p',set.worked.prompt));uncheckedNote(b,set.content_check);
 set.worked.steps.forEach((st,i)=>{const row=E('div');row.className='wex-step';const num=E('span',String(i+1));num.className='wex-num';row.append(num,X('p',st.text));if(st.why)row.append(whyBlock(goal,n.id,st,set.set_id,i));b.append(row)});
 const sw=goal.session.worked&&goal.session.worked.set_id===set.set_id?goal.session.worked:null;
 if(sw){
  const pending=workedOpeningBlanks(b,goal,sw);
  if(pending){workedRenderBlank(b,goal,n,l,sw,pending);b.append(B('Saltar ejemplos',()=>{l.worked_skipped=true;goal.session.worked=null;save();render()},true));return true}
  workedSolutions(b,sw);
  if(!sw.solved){sw.solved=true;recordFormativeExposure(goal,n.id,'worked_examples',set.set_id+':'+sw.index);save()}
 }
 const lad=workedLadder(goal,set);
 if(lad.state==='needs_teaching'){workedNeedsTeaching(goal,n.id,l);render();return true}
 if(lad.state!=='continue'){workedEnd(goal,n.id,l,lad.state,lad.rung);b.append(E('p','Terminamos este ejemplo. Ahora lo intentas por tu cuenta.'),B('Continuar',()=>{l.worked_done=true;save();render()}))}
 else{b.append(B(sw?'Siguiente gemelo':'Probar un gemelo',async()=>{await workedOpen(goal,n,l,lad.rung);render()}));b.append(B('Ya puedo solo',async()=>{await workedSelfSkip(goal,n.id,l);render()},true))}
 b.append(B('Saltar ejemplos',()=>{l.worked_skipped=true;goal.session.worked=null;save();render()},true));
 return true;
}
// worked_examples_v1 (L4b) fin
