const MAP_AREAS_VERSION='map_areas_v1',AREA_AUTO_EXPAND_REMAINING=2,AREA_RETRY_MS=600000,expandingAreas=new Set(),expandFailures=new Map();
function goalAreas(goal){return Array.isArray(goal?.areas)?goal.areas.filter(a=>a&&a.id&&a.name):[]}
function pendingAreas(goal){return goalAreas(goal).filter(a=>a.status!=='expanded')}
function incompleteTopics(goal){let open=new Set(goalAreas(goal).filter(a=>a.status==='expanded').flatMap(a=>Array.isArray(a.node_ids)?a.node_ids:[]));return goal.nodes.filter(n=>open.has(n.id)&&!settled(goal,n.id)&&!curriculumContinued(goal,n.id))}
function shouldAutoExpand(goal){return pendingAreas(goal).length>0&&incompleteTopics(goal).length<=AREA_AUTO_EXPAND_REMAINING}
function areaEstimate(goal){let areas=goalAreas(goal);return areas.reduce((t,a)=>t+(a.status==='expanded'?(a.node_ids||[]).length:Number(a.estimated_topics)||8),0)}
function applyAreaExpansion(goal,areaId,res){let area=goalAreas(goal).find(a=>a.id===areaId);if(!area)throw policyError('INVALID_AREA','El área no pertenece a esta meta.');if(area.status==='expanded')return false;let nodes=Array.isArray(res?.nodes)?res.nodes:[],coverage=Array.isArray(res?.coverage)?res.coverage:[];if(res?.area_id!==areaId||nodes.length<4)throw policyError('INVALID_AREA_EXPANSION','La expansión no corresponde al área pedida.');let existing=new Set(goal.nodes.map(n=>n.id)),fresh=new Set();for(let n of nodes){if(!n||typeof n.id!=='string'||!n.id.startsWith(areaId+'-')||existing.has(n.id)||fresh.has(n.id))throw policyError('INVALID_AREA_EXPANSION','La expansión trae identidades inválidas o repetidas.');fresh.add(n.id)}for(let n of nodes)if(!Array.isArray(n.prerequisites)||n.prerequisites.some(d=>d===n.id||(!existing.has(d)&&!fresh.has(d))))throw policyError('INVALID_AREA_EXPANSION','La expansión trae prerrequisitos inexistentes.');if(coverage.some(c=>!c||!fresh.has(c.id)))throw policyError('INVALID_AREA_EXPANSION','La cobertura no corresponde a los temas nuevos.');goal.nodes.push(...nodes.map(n=>({...n,prerequisites:[...n.prerequisites],probe:n.probe&&typeof n.probe==='object'?{...n.probe}:null})));goal.coverage=Array.isArray(goal.coverage)?goal.coverage:[];goal.coverage.push(...coverage);area.status='expanded';area.node_ids=nodes.map(n=>n.id);if(res.content_check)area.content_check=res.content_check;goal.map_updates=Array.isArray(goal.map_updates)?goal.map_updates:[];goal.map_updates.push({type:'AREA_EXPANDED',area_id:areaId,added:nodes.length,at:Date.now()});save();return true}
async function expandArea(goal,areaId){let key=goal.id+':'+areaId,area=goalAreas(goal).find(a=>a.id===areaId);if(!area||area.status==='expanded'||expandingAreas.has(key))return false;let failed=expandFailures.get(key);if(failed&&Date.now()-failed<AREA_RETRY_MS)return false;expandingAreas.add(key);try{let res=await api('/api/map/expand',{goal:goal.goal,context:goal.context||'',area_id:areaId,areas:goalAreas(goal).map(a=>({id:a.id,name:a.name,outcome:a.outcome||''})),existing_nodes:goal.nodes.map(n=>({id:n.id,name:n.name,outcome:n.outcome||''})),depth:goal.depth||'experto'});if(!store.goals.includes(goal))return false;let done=applyAreaExpansion(goal,areaId,res);expandFailures.delete(key);return done}catch(e){expandFailures.set(key,Date.now());return false}finally{expandingAreas.delete(key)}}
function maybeExpandArea(goal){if(!shouldAutoExpand(goal))return Promise.resolve(false);return expandArea(goal,pendingAreas(goal)[0].id).then(done=>{if(done&&goal===g())note('Se abrió una nueva área del mapa.');return done})}
function areaCheckNote(box,goal,a){const names=(Array.isArray(a.content_check?.flagged)?a.content_check.flagged:[]).map(id=>goal.nodes.find(n=>n.id===id)?.name).filter(Boolean);if(names.length)box.append(E('p','La revisión automática encontró dudas en: '+names.join(', ')+'.'));else if(Number(a.content_check?.issues)>0)box.append(E('p','La revisión automática encontró dudas en esta área.'));else uncheckedNote(box,a.content_check)}
function renderAreas(box,goal){let areas=goalAreas(goal);if(!areas.length)return;box.append(E('p',`${goal.scope||''} ✓ verificada · ≈ saltada por diagnóstico, sin comprobar. ${areas.filter(a=>a.status==='expanded').length} de ${areas.length} áreas abiertas · ${goal.nodes.length} temas ahora · ≈${areaEstimate(goal)} en total.`.trim()));for(let a of areas){let open=a.status==='expanded',done=open&&(a.node_ids||[]).length&&(a.node_ids||[]).every(id=>settled(goal,id)),approx=open&&!done&&(a.node_ids||[]).length&&(a.node_ids||[]).every(id=>settled(goal,id)||curriculumContinued(goal,id)),line=X('p',`${done?'✓':approx?'≈':open?'→':'○'} ${a.name}${open?` · ${(a.node_ids||[]).length} temas`:` · ≈${a.estimated_topics||8} temas (sin abrir)`}`);box.append(line);if(open)areaCheckNote(box,goal,a);if(!open)box.append(areaOpenButton(goal,a));if(areaProbeAvailable(goal,a))box.append(areaProbeButton(goal,a,'Comprobar qué ya sé: '+a.name))}}
function areaOpenButton(goal,a){return B('Abrir ahora',()=>task('Abriendo el área…',async()=>{const at=screenKey();expandFailures.delete(goal.id+':'+a.id);let ok=await expandArea(goal,a.id);if(!ok)throw Error('No se pudo abrir el área ahora; reintenta en un momento.');renderAt(at)}),true)}
const STUDY_PLAN_VERSION='study_plan_v1',PLAN_STATE_TEXT={done:'Hecho',skipped:'Saltado por diagnóstico',review:'Repaso pendiente',ready:'Listo para empezar',locked:'Te conviene esperar'};
function studyPlan(goal,at){
 at=Number.isFinite(at)?at:now();
 const nodes=relevant(goal),byId=Object.fromEntries((goal.nodes||[]).map(n=>[n.id,n])),order=nodes.map(n=>n.id),dependents={};
 const prqAll=prerequisiteReviews(goal),prqP=new Set(prqAll.map(r=>r.prerequisite)),shadow=prqShadow(goal,prqAll),pendingPrq=prerequisiteReviewPending(goal);
 for(const n of goal.nodes||[])for(const d of n.prerequisites||[])(dependents[d]=dependents[d]||[]).push(n.id);
 const ref=id=>({id,name:byId[id].name}),topic=n=>{
  const missing=(n.prerequisites||[]).filter(d=>byId[d]&&!readyToAdvance(goal,d)).map(ref),due=learningState(goal,n.id,at).review_due,
   blocking=shadow.has(n.id)?missing.filter(m=>!shadow.has(m.id)&&!prqP.has(m.id)):missing,
   pr=pendingPrq.find(r=>r.prerequisite===n.id),
   state=settled(goal,n.id)?'done':placementSkipped(goal,n.id)?'skipped':due&&!pr?'review':blocking.length?'locked':'ready';
  return {node_id:n.id,name:n.name,state,missing,review_reason:pr?prerequisiteReviewReason(pr):null,unlocks:(dependents[n.id]||[]).filter(id=>byId[id]).sort((a,b)=>order.indexOf(a)-order.indexOf(b)).slice(0,3).map(ref),review_due:Boolean(due),continued:(goal.events||[]).some(e=>e&&e.type==='CURRICULUM_CONTINUED'&&e.node_id===n.id)}};
 const topics=nodes.map(topic),areas=goalAreas(goal),groups=[];
 if(areas.length){const used=new Set();for(const a of areas){if(a.status==='expanded'){const ids=Array.isArray(a.node_ids)?a.node_ids:[],ts=topics.filter(t=>ids.includes(t.node_id));ts.forEach(t=>used.add(t.node_id));groups.push({area_id:a.id,name:a.name,status:'open',topics:ts})}else groups.push({area_id:a.id,name:a.name,status:'pending',estimated_topics:Number(a.estimated_topics)||8,topics:[]})}
  const rest=topics.filter(t=>!used.has(t.node_id));if(rest.length)groups.push({area_id:'other',name:'Otros temas',status:'open',topics:rest})}
 else groups.push({area_id:'route',name:'Ruta',status:'open',topics});
 let decision=null;try{decision=selectTutorAction(goal,at,{reselect:true})}catch{decision=null}
 const known=new Set(topics.map(t=>t.node_id));let next=decision&&decision.node_id&&known.has(decision.node_id)?{node_id:decision.node_id,reason:String(decision.reason||'')}:null;
 if(!next){const first=topics.find(t=>t.state==='ready');if(first)next={node_id:first.node_id,reason:'Es el primer tema de la ruta que ya puedes empezar.'}}
 const remaining=topics.filter(t=>t.state!=='done'&&t.state!=='skipped').length+groups.filter(x=>x.status==='pending').reduce((t,x)=>t+x.estimated_topics,0);
 return {version:STUDY_PLAN_VERSION,next,remaining,groups};
}
const planNames=list=>list.map(x=>x.name).join(', ');
function planCanStart(goal){let blocker=blockingRepairGoal();return !(blocker&&blocker.id!==goal.id)}
// Lote 2d 8: elegir un tema a mano lo vuelve el bloque de aprendizaje de hoy (node_id y started_at; sin steps_done_at anterior).
// Lote 2f 2: el tema elegido a mano (Mi camino) pasa a ser el bloque learn de hoy. Si el bloque ya terminó
// («Dejar este tema»), vuelve a estar pendiente, siempre que no haya un bloque pendiente anterior que saltar.
function setTodayLearnTopic(goal,id){const d=dailyToday(goal);if(!d||!Array.isArray(d.plan))return false;const plan=d.plan;let i=plan.findIndex(x=>x&&x.kind==='learn'&&x.status==='pending');
 if(i<0){for(let k=plan.length-1;k>=0;k--)if(plan[k]&&plan[k].kind==='learn'){i=k;break}if(i<0)return false;if(plan.slice(0,i).some(x=>x&&x.status==='pending'))return false;plan[i].status='pending';d.index=i}
 const b=plan[i];b.node_id=id;b.started_at=now();delete b.steps_done_at;delete b.learn_end;save();return true}
// Lote 2f 2: «Retomar habilidad» limpia la enseñanza pendiente del tema que se deja y pasa el tema elegido a ser el de hoy.
function focusTopic(goal,id){clearTeachingFor(goal,goal.session?.node);setTodayLearnTopic(goal,id);chooseNext(goal,{focus:id,reselect:true,newVisit:true})}
function planOverride(goal,t){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'PLAN_OVERRIDE',node_id:t.node_id,missing:t.missing.map(x=>x.id),at:now()});focusTopic(goal,t.node_id)}
function planHeader(box,goal,plan,canStart=true,primary=true){
 const t=plan.next&&plan.groups.flatMap(x=>x.topics).find(x=>x.node_id===plan.next.node_id);
 if(t){box.append(X('p','Te recomiendo seguir con: '+t.name),X('p','Por qué: '+humanReason(plan.next.reason)));if(canStart)box.append(B('Empezar lo recomendado',()=>chooseNext(goal,{reselect:true,newVisit:true}),!primary))}
 else box.append(E('p','Por ahora no hay un tema recomendado: revisa los pendientes o abre otra área.'));
 box.append(E('small',`Quedan ≈${plan.remaining} temas en el plan. El orden es una recomendación: puedes elegir otro tema.`));
}
function planTopicLabel(t){let label=PLAN_STATE_TEXT[t.state];if((t.state==='done'||t.state==='skipped')&&t.review_due)label+=' · '+PLAN_STATE_TEXT.review;if(t.continued&&t.state!=='done')label+=' · seguiste con pendientes';return label}
function planTopicBody(box,goal,t,canStart,withStart=true){
 const holder=E('div');
 if(t.missing.length&&t.state!=='done'&&t.state!=='skipped')box.append(E('p','Necesitas antes: '+planNames(t.missing)));
 if(t.unlocks.length)box.append(E('p','Te prepara para: '+planNames(t.unlocks)));
 if((t.state==='done'||t.state==='review')&&closureAvailable(goal,t.node_id)&&!awaitingDelayed(goal,t.node_id))box.append(B('Ideas clave del tema',()=>openTopicClosure(goal,t.node_id,'path','plan'),true));
 if(withStart&&canStart&&t.state!=='done'){
  if(t.state==='locked'&&t.missing.length)box.append(B('Estudiar este tema',()=>holder.replaceChildren(E('p','Te conviene primero: '+planNames(t.missing)),B('Ir a '+t.missing[0].name,()=>focusTopic(goal,t.missing[0].id)),B('Aprender este de todos modos',()=>planOverride(goal,t),true)),true));
  else box.append(B('Estudiar este tema',()=>focusTopic(goal,t.node_id),true))
 }
 box.append(holder);return holder;
}
function planRow(goal,t,canStart=true){
 const li=E('li'),name=X('p',t.name);li.className='plan-topic is-'+t.state;name.className='plan-name';
 li.append(name,E('small',planTopicLabel(t)));if(t.review_reason)li.append(X('small',t.review_reason));planTopicBody(li,goal,t,canStart);return li;
}
let pathDrawn=false;
function pathNode(goal,t,isNext,canStart,reason,primary=true){
 const li=E('li'),dot=E('span'),label=planTopicLabel(t);li.className='path-node is-'+t.state+(isNext?' is-next':'');dot.className='path-dot';dot.setAttribute?.('aria-hidden','true');
 if(isNext){const name=X('p',t.name);name.className='path-name';li.append(dot,name,E('small',label+' · es el siguiente paso'));if(t.review_reason&&!reason)li.append(X('p',t.review_reason));planTopicBody(li,goal,t,canStart,false);if(canStart)li.append(B('Seguir: '+t.name,()=>chooseNext(goal,{reselect:true,newVisit:true}),!primary))}
 else{const det=E('details');det.className='path-more';det.append(X('summary',t.name+' · '+label));if(t.review_reason)det.append(X('small',t.review_reason));planTopicBody(det,goal,t,canStart);li.append(dot,det)}
 const related=caseRelatedLine(goal,t.id);if(related)li.append(related);// case_log_v1: enlace a los casos del tema (sin efecto en progreso)
 return li;
}
function pathView(box,plan,goal,canStart=true,primary=true){
 const wrap=E('div'),nextId=plan.next&&plan.next.node_id;wrap.className='path-wrap';
 const ordered=[...plan.groups.filter(x=>x.status!=='pending'),...plan.groups.filter(x=>x.status==='pending')];
 for(const grp of ordered){
  const sec=E('section');sec.className='path-area'+(grp.status==='pending'?' is-pending':'');sec.append(X('h3',grp.name));
  if(grp.status==='pending'){sec.append(E('p',`≈${grp.estimated_topics} temas · se abre al terminar el área anterior`));const area=goalAreas(goal).find(a=>a.id===grp.area_id);if(area){sec.append(areaOpenButton(goal,area));if(canStart&&areaProbeAvailable(goal,area))sec.append(areaProbeButton(goal,area))}wrap.append(sec);continue}
  if(!grp.topics.length){sec.append(E('p','Esta área aún no tiene temas.'));wrap.append(sec);continue}
  const ol=E('ol'),idx=grp.topics.findIndex(t=>t.node_id===nextId);ol.className='path';
  grp.topics.forEach(t=>ol.append(pathNode(goal,t,t.node_id===nextId,canStart,plan.next&&plan.next.reason,primary)));
  if(idx>=0){ol.style?.setProperty?.('--path-fill',Math.round((idx+0.5)/grp.topics.length*100)+'%');ol.className+=pathDrawn?' is-drawn':' is-drawing';pathDrawn=true}
  sec.append(ol);wrap.append(sec)}
 box.append(wrap);return wrap;
}
function planView(){
 let goal=g();if(!goal){page='home';render();return}app.replaceChildren();nav();
 const plan=studyPlan(goal,now()),canStart=planCanStart(goal),b=block('Plan de estudios');b.append(E('p',goal.goal));planHeader(b,goal,plan,canStart);
 if(!canStart)b.append(E('small','Hay una reparación pendiente en otra meta: puedes mirar el plan, pero debes volver a ella antes de empezar otro tema.'));
 for(const grp of plan.groups){const box=block(grp.name);
  if(grp.status==='pending'){box.append(E('p',`≈${grp.estimated_topics} temas · se abre al terminar el área anterior`));const area=goalAreas(goal).find(a=>a.id===grp.area_id);if(area)box.append(areaOpenButton(goal,area));continue}
  if(!grp.topics.length){box.append(E('p','Esta área aún no tiene temas.'));continue}
  const ol=E('ol');ol.className='plan-list';grp.topics.forEach(t=>ol.append(planRow(goal,t,canStart)));box.append(ol)}
}
function planSummary(box,goal,canStart=true){
 const plan=studyPlan(goal,now());planHeader(box,goal,plan,canStart);
 const pending=plan.groups.flatMap(x=>x.topics).filter(t=>t.state!=='done'&&t.state!=='skipped').slice(0,4);
 if(pending.length){const ol=E('ol');ol.className='plan-list';pending.forEach(t=>ol.append(planRow(goal,t,canStart)));box.append(ol)}else box.append(E('p','No quedan temas pendientes en las áreas abiertas.'));
 box.append(B('Ver el plan completo',()=>{page='plan';render()},true));
}
const LEARNER_SIGNAL_VERSION='learner-signals-v1';
function normalizeLearnerConfidence(value){if(value===null||value===undefined||value==='')return null;let n=Number(value);return Number.isFinite(n)&&n>=0&&n<=100?Math.round(n):null}
function calibrationSignal(result,confidence){if(confidence===null||confidence===undefined)return null;if(result==='CORRECT')return confidence>=70?'solid':confidence<=40?'fragile':'tentative';if(result==='PARTIAL'||result==='MISCONCEPTION')return confidence>=70?'committed_misconception':confidence<=40?'honest_gap':'uncertain_error';return null}
function learnerSignals(assessment={},result){let confidence=normalizeLearnerConfidence(assessment?._learner_confidence);return {learner_confidence:confidence,reasoning_text:String(assessment?._reasoning||'').trim().slice(0,1200),calibration_signal:calibrationSignal(result,confidence),learner_signal_version:LEARNER_SIGNAL_VERSION}}
function activityEvidence(activity,assessment={},help=0,meta={}){let contract=normalizeActivityContract(activity),rawStatus=assessment&&assessment.status,result=resultStatus(rawStatus),corrected=meta.corrected===true,hintLevel=normalizeHintLevel(meta.hint_level_max),helpUsed=Math.max(0,Number(help)||0,hintLevel===null?0:1),diagnostic=contract.stage==='DIAGNOSTIC'||contract.role==='diagnostic_probe'||contract.role==='repair_diagnostic',auditOnly=meta.audit_only===true,timestamp=meta.timestamp||now(),production=contract.role==='placement_production'&&contract.kind===PLACEMENT_PRODUCTION_KIND,challengeOk=contract.difficulty_band==='challenge'&&meta.sufficient_before===true,recordedBand=contract.difficulty_band==='challenge'&&!challengeOk?'standard':contract.difficulty_band,challengeFail=challengeOk,contradiction=!auditOnly&&!production&&!challengeFail&&LEARNING_FAILURE_STATUSES.has(result),failure=contradiction&&!diagnostic;return {evidence_id:meta.evidence_id||newId('evidence'),attempt_id:meta.attempt_id||newId('attempt'),activity_id:contract.activity_id,node_id:contract.node_id,phase:contract.stage,activity_kind:contract.kind,result,status:result,raw_result:rawStatus==null?null:String(rawStatus),help_used:helpUsed,help:helpUsed,hint_level_max:hintLevel,hint_ladder_version:HINT_LADDER_VERSION,is_independent:!auditOnly&&result==='CORRECT'&&contract.supports_independence&&helpUsed===0&&hintLevel===null&&!corrected,independent:!auditOnly&&result==='CORRECT'&&contract.supports_independence&&helpUsed===0&&hintLevel===null&&!corrected,is_novel_variant:!auditOnly&&contract.supports_transfer&&contract.is_novel_variant,varied:!auditOnly&&contract.supports_transfer&&contract.is_novel_variant,observed_dimensions:auditOnly?[]:evidenceTargets(contract),error_type:assessment?.error_type||'none',error:assessment?.error_type||'none',feedback:String(assessment?.feedback||''),hint:String(assessment?.hint||''),counts_as_learning_failure:failure,contradicts_sufficiency:contradiction,evidence_role:auditOnly?'evaluation':diagnostic?'diagnostic':'learning',evidence_scope:contract.evidence_scope,episode_id:contract.episode_id,repair_stage:contract.repair_stage,evaluator_version:assessment?.evaluator_version||(corrected?'user-correction-v1':'gemini-eval-v1'),evaluator_trust:/^(local-|placement-key)/.test(String(assessment?.evaluator_version||''))?'deterministic':corrected?'user':'model_single',trust_policy_version:TRUST_POLICY_VERSION,decision:meta.decision||(auditOnly?'superseded':corrected?'corrected':'accepted'),corrected,original_result:resultStatus(meta.original_result??rawStatus),corrected_result:corrected?result:null,actor:meta.actor||(corrected?'user':'evaluator'),source:meta.source||(corrected?'manual_correction':'evaluation'),correction_of:meta.correction_of||null,original_attempt_id:meta.original_attempt_id||null,timestamp,at:timestamp,policy_version:production?PLACEMENT_PRODUCTION_VERSION:EVIDENCE_POLICY_VERSION,question:{prompt:contract.question_prompt,reference:contract.question_reference,kind:contract.kind,observable_dimensions:[...contract.observable_dimensions]},...(recordedBand?{difficulty_band:recordedBand,difficulty_policy_version:PRACTICE_DIFFICULTY_VERSION}:{})}}
const TRUST_POLICY_VERSION='open_answer_trust_v1';
const HARDENING_VERSION='evidence_hardening_v1';
// delayed_mastery_v1: dominio solo con un acierto escrito calificado localmente, por tu cuenta, en otro día local
// y al menos 8 h después de la última exposición de enseñanza. La referencia sale del ledger al leer; no se guarda ningún campo auxiliar.
const DELAYED_VERSION='delayed_mastery_v1',DELAYED_MIN_GAP_MS=8*3600000,TEACHING_REF_TYPES=Object.freeze(['TEACHING_EXPOSURE','FORMATIVE_EXPOSURE']);
const ANCHOR_UNAVAILABLE_NOTE='Este tema aún no tiene una práctica escrita que pueda corregirse sin el modelo. Por ahora esas respuestas quedan por confirmar y puedes seguir con la ruta.';
const FUTURE_MARGIN_MS=5*60000; // C6: un instante más de unos minutos adelantado no cuenta como evidencia ni exposición.
function eventTime(e){let t=Number(e&&(e.timestamp??e.at));return Number.isFinite(t)&&t>0&&t<=now()+FUTURE_MARGIN_MS?t:null}
// Solo la producción escrita calificada localmente confirma lo diferido: ni la clave de colocación ni el modelo.
// R2 (D2): solo una producción escrita numeric, u ordering de al menos 4 pasos, confirma lo diferido. Sin esos campos (legado) no confirma.
function writtenDeterministic(e){return e.evaluator_trust==='deterministic'&&((/^local-production/.test(String(e.evaluator_version||''))&&(e.production_kind==='numeric'||(e.production_kind==='ordering'&&Number(e.ordering_steps)>=4)))||(e.production_kind==='code_tests'&&e.evaluator_version==='code-tests-v1'&&Number(e.code_cases)>=4))}
// Referencia de un acierto: la última exposición de enseñanza anterior a él; si no hay ninguna, la evidencia más antigua del tema (sin TRUST).
function delayedReference(c,events,at){
 let ref=null;
 for(const e of events||[]){if(!e||e.node_id!==c.id||!TEACHING_REF_TYPES.includes(e.type))continue;const t=eventTime(e);if(t!==null&&t<at&&(ref===null||t>ref))ref=t}
 if(ref!==null)return ref;
 for(const d of c.dimensions||[])for(const x of d.evidence||[]){if(!x||x.type==='TRUST')continue;const t=eventTime(x);if(t!==null&&(ref===null||t<ref))ref=t}
 return ref
}
// Otro día local que además ha pasado el mínimo de 8 h. La fecha es la local del aprendiz.
function otherLocalDay(ref,at){return ref!==null&&at>ref&&at-ref>=DELAYED_MIN_GAP_MS&&dailyDate(at)!==dailyDate(ref)}
function delayedConfirmed(c,events,opts={}){
 for(const d of (c?.dimensions||[]).filter(x=>x&&x.required!==false))
  for(const s of independentSuccesses(d,{acceptLegacyAnchors:opts.acceptLegacyAnchors===true})){
   if(!writtenDeterministic(s))continue;const at=eventTime(s);
   if(at!==null&&otherLocalDay(delayedReference(c,events,at),at))return true
  }
 return false
}
const EXPOSURE_TYPES=Object.freeze(['EVIDENCE','TEACHING_EXPOSURE','FEEDBACK_EXPOSURE','FORMATIVE_EXPOSURE','CONTENT_EXPOSURE','DISCRIMINATION','COMPOSITION','CONFIRMATION','ERROR_FIX','CHALLENGE_REPORT','BETO_SESSION','DIRECT_CHECK','STEP_CHECK','FADED_STEP']);
// evidence_hardening_v1: único predicado de ancla dura. Los marcadores sin versión o sin origen PRODUCTION se degradan al leer.
function isHardAnchor(m){return Boolean(m&&m.type==='TRUST'&&m.status==='CORRECT'&&m.source==='PRODUCTION'&&m.anchor_policy_version===HARDENING_VERSION)}
function independentSuccesses(d,opts={}){
 const evidence=Array.isArray(d?.evidence)?d.evidence:[],superseded=new Set(evidence.map(x=>x.correction_of).filter(Boolean));
 const effective=evidence.filter(x=>!superseded.has(x.evidence_id)&&x.decision!=='superseded');
 let lastFailure=-1;for(let i=0;i<effective.length;i++)if(isContradiction(effective[i]))lastFailure=i;
 const anchored=effective.slice(lastFailure+1).some(x=>isHardAnchor(x)||Boolean(opts.acceptLegacyAnchors&&x.type==='TRUST'&&x.status==='CORRECT')),attempts=new Set(),activities=new Set(),prompts=new Set(),cases=new Set(),successes=[];
 for(const event of effective.slice(lastFailure+1)){
  if(event.type==='TRUST')continue;
  if(eventBand(event)==='base')continue; // practice_difficulty_v1: una práctica base no suma para suficiencia
  if(!opts.ignoreTrust&&event.trust_policy_version&&event.evaluator_trust==='model_single'&&!anchored)continue;
  const prompt=normalizedQuestion(event.question?.prompt);
  if(event.activity_kind==='placement_open_production'||resultStatus(event.result??event.status)!=='CORRECT'||event.is_independent!==true||event.corrected===true||hintBlocksIndependence(event)||event.evidence_scope==='repair_episode'||!event.observed_dimensions?.includes(d.id)||!event.attempt_id||!prompt)continue;
  if(attempts.has(event.attempt_id)||prompts.has(prompt)||(event.activity_id&&activities.has(event.activity_id))||(event.case_id&&cases.has(event.case_id)))continue;
  if(event.case_id)cases.add(event.case_id);attempts.add(event.attempt_id);prompts.add(prompt);if(event.activity_id)activities.add(event.activity_id);successes.push(event);
 }
 return successes
}
function sufficient(d,opts={}){
 const successes=independentSuccesses(d,opts);
 // transfer_probe_v1 (L2b): solo un sondeo escrito, determinista y emitido por el servidor acredita transferencia.
 // La novedad declarada en INTEGRATE ya no basta; legacyTransfer solo se usa para medir el impacto del aviso.
 if(d.id==='transfer')return successes.filter(x=>transferProbeEvent(x)||(opts.legacyTransfer===true&&x.is_novel_variant===true)).length>=MIN_INDEPENDENT_SUCCESSES;
 if(successes.length<MIN_INDEPENDENT_SUCCESSES)return false;
 if(d.id==='memory')return successes.some(event=>{if(event.phase!=='REVIEW'||event.retention_eligible===false||!Number.isFinite(event.timestamp))return false;const prior=(d.evidence||[]).slice(0,(d.evidence||[]).indexOf(event)).filter(e=>e.type!=='TRUST'),last=Math.max(0,...prior.map(e=>Number(e.timestamp)||0));return last>0&&event.timestamp-last>=DAY&&successes.some(e=>e!==event&&Number.isFinite(e.timestamp)&&e.timestamp<event.timestamp)});
 return true
}
function deriveCoverage(c={},opts={}){let dimensions=(Array.isArray(c.dimensions)?c.dimensions:[]).map(d=>{let evidence=Array.isArray(d.evidence)?d.evidence:[],mastered=sufficient(d,opts),hasCorrect=evidence.some(x=>x.type!=='TRUST'&&resultStatus(x.result??x.status)==='CORRECT'),hasFailure=evidence.some(isContradiction);return {id:d.id,name:d.name||d.id,required:d.required!==false,status:mastered?'MASTERED':hasCorrect?'PARTIALLY_UNDERSTOOD':hasFailure?'LEARNING':'UNKNOWN',mastered}});let required=dimensions.filter(d=>d.required),done=required.filter(d=>d.mastered).length,delayedOk=opts.legacyDelayed===true||(Array.isArray(opts.events)&&delayedConfirmed(c,opts.events,opts)),mastered=required.length>0&&done===required.length&&delayedOk;return {dimensions,done,total:required.length,confidence:required.length?done/required.length:0,delayed:delayedOk?'confirmed':'pending',status:mastered?'MASTERED':done||dimensions.some(d=>d.status==='PARTIALLY_UNDERSTOOD')?'PARTIALLY_UNDERSTOOD':dimensions.some(d=>d.status==='LEARNING')?'LEARNING':'UNKNOWN',mastered}}
function syncCoverage(c,events){let derived=deriveCoverage(c,{events:Array.isArray(events)?events:[]});for(let result of derived.dimensions){let d=c.dimensions.find(x=>x.id===result.id);if(d)d.status=result.status}c.confidence=derived.confidence;c.status=derived.status;return derived}
function updateCoverage(goal,id,event){let c=coverageOf(goal,id);for(let target of event.observed_dimensions){let d=c.dimensions.find(x=>x.id===target);if(!d)continue;d.evidence=Array.isArray(d.evidence)?d.evidence:[];d.evidence.push(event)}c.last_evidence=event.timestamp;return syncCoverage(c,goal.events)}
function trustAnchored(goal,nodeId,opts={}){let c=(goal.coverage||[]).find(x=>x.id===nodeId);return Boolean(c&&(c.dimensions||[]).some(d=>{let ev=effectiveEvidence(d.evidence||[]),last=-1;ev.forEach((x,i)=>{if(x.type!=='TRUST'&&isContradiction(x))last=i});return ev.slice(last+1).some(x=>isHardAnchor(x)||Boolean(opts.acceptLegacyAnchors&&x.type==='TRUST'&&x.status==='CORRECT'))}))}
function createTrustAnchor(goal,nodeId,source,attemptId,at=now(),meta={}){
 // evidence_hardening_v1: solo una producción calificada localmente (numeric u ordering con 4 pasos) ancla. Nada más.
 let basis=meta&&meta.basis,steps=Number(meta&&meta.steps);
 if(source!=='PRODUCTION'||meta?.purpose!=='anchor'||!['numeric','ordering'].includes(basis)||(basis==='ordering'&&!(steps>=4)))return false;
 goal.events=Array.isArray(goal.events)?goal.events:[];
 if(goal.events.some(e=>e&&e.type==='TRUST_ANCHOR'&&e.source_attempt_id===attemptId&&e.node_id===nodeId))return false;
 let c=coverageOf(goal,nodeId),anchor={anchor_basis:basis,anchor_policy_version:HARDENING_VERSION,...(basis==='ordering'?{ordering_steps:steps}:{})};
 goal.events.push({type:'TRUST_ANCHOR',node_id:nodeId,source,source_attempt_id:attemptId,...anchor,at,policy_version:HARDENING_VERSION});
 for(let d of c.dimensions){d.evidence=Array.isArray(d.evidence)?d.evidence:[];d.evidence.push({type:'TRUST',status:'CORRECT',source,source_attempt_id:attemptId,timestamp:at,...anchor})}
 syncCoverage(c,goal.events);return true
}
function anchorNeed(goal,nodeId){
 let c=(goal.coverage||[]).find(x=>x.id===nodeId);if(!c||trustAnchored(goal,nodeId))return null;
 for(let d of c.dimensions||[]){if(d.required===false)continue;let all=independentSuccesses(d,{ignoreTrust:true});if(all.length>=MIN_INDEPENDENT_SUCCESSES&&independentSuccesses(d).length<MIN_INDEPENDENT_SUCCESSES){let last=all.at(-1);if(last&&last.attempt_id)return last.attempt_id}}
 return null
}
const ANCHOR_PHASES=new Set(['INDEPENDENT','INTEGRATE','REVIEW','CASE']);
function anchorSuggest(goal,nodeId){
 if(!(goal.coverage||[]).some(c=>c.id===nodeId)||trustAnchored(goal,nodeId))return null;
 const evs=effectiveEvidence((goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===nodeId&&e.evidence_role==='learning'&&e.evidence_scope!=='repair_episode')).filter(e=>resultStatus(e.result??e.status)!=='UNKNOWN'),last=evs.at(-1);
 if(!last||eventBand(last)==='base'||resultStatus(last.result??last.status)!=='CORRECT'||!last.trust_policy_version||last.evaluator_trust!=='model_single'||!ANCHOR_PHASES.has(last.phase)||!last.attempt_id)return null;
 return last.attempt_id // evidence_hardening_v1: una confirmación de opción múltiple no ancla; el tema sigue pidiendo una respuesta escrita
}
// evidence_hardening_v1: la exposición formativa no crea evidencia ni toca el calendario; solo marca el repaso abierto.
function markReviewExposure(goal,nodeId,at=now()){let r=(goal.reviews||[]).find(x=>x&&x.id===nodeId);if(!r)return null;r.last_exposure_at=at;if(r.question&&!r.answered_at)r.exposure_before_response=true;return r}
function recordFormativeExposure(goal,nodeId,source,refId,at=now()){
 if(!goal||!nodeId||!refId)return null;goal.events=Array.isArray(goal.events)?goal.events:[];
 if(goal.events.some(e=>e&&e.type==='FORMATIVE_EXPOSURE'&&e.source===source&&e.ref_id===String(refId)&&e.node_id===nodeId))return null;
 goal.events.push({type:'FORMATIVE_EXPOSURE',node_id:nodeId,exposure_kind:source,source,ref_id:String(refId),evidence:false,exposure_version:HARDENING_VERSION,at});
 markReviewExposure(goal,nodeId,at);return true
}
function anchorUnavailableEvent(goal,nodeId){return (goal.events||[]).find(e=>e&&e.type==='ANCHOR_UNAVAILABLE'&&e.node_id===nodeId)||null}
function recordAnchorUnavailable(goal,nodeId,opts={}){
 goal.events=Array.isArray(goal.events)?goal.events:[];let ex=anchorUnavailableEvent(goal,nodeId);
 if(ex){if(opts.retryUsed===true)ex.retry_used=true;return ex}
 let ev={type:'ANCHOR_UNAVAILABLE',node_id:nodeId,kinds:['numeric','ordering'],retry_used:opts.retryUsed===true,at:opts.at??now(),policy_version:HARDENING_VERSION};goal.events.push(ev);return ev
}
// Tras un fallo de ancla el tema se enfría hasta una nueva exposición de enseñanza o 24 h.
function anchorCooling(goal,nodeId,at=now()){
 let fails=(goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===nodeId&&e.purpose==='anchor'&&['MISCONCEPTION','PARTIAL'].includes(resultStatus(e.result??e.status)));
 if(!fails.length)return false;let last=Math.max(...fails.map(e=>Number(e.timestamp??e.at)||0));
 if(at-last>=DAY)return false;
 return !(goal.events||[]).some(e=>e&&e.type==='TEACHING_EXPOSURE'&&e.node_id===nodeId&&(Number(e.at??e.timestamp)||0)>last)
}
// evidence_hardening_v1: el aviso L1 mide solo su propio cambio, así que la regla de otro día se deja fuera en ambos lados.
function hardeningImpact(goal){
 const events=goal.events||[];
 return (goal.coverage||[]).filter(c=>deriveCoverage(c,{acceptLegacyAnchors:true,legacyDelayed:true,events}).mastered&&!deriveCoverage(c,{legacyDelayed:true,events}).mastered).map(c=>impactRow(goal,c,{legacyDelayed:true,events}))
}
// delayed_mastery_v1: temas que estaban cerrados con la regla anterior y ahora quedan por confirmar otro día.
function delayedImpact(goal){
 const events=goal.events||[];
 return (goal.coverage||[]).filter(c=>deriveCoverage(c,{legacyDelayed:true,events}).mastered&&!deriveCoverage(c,{events}).mastered).map(c=>impactRow(goal,c,{events}))
}
function impactRow(goal,c,opts){return {node_id:c.id,name:(goal.nodes||[]).find(n=>n.id===c.id)?.name||c.id,pending_dimensions:deriveCoverage(c,opts).dimensions.filter(d=>d.required&&!d.mastered).map(d=>d.id)}}
// «Seguir con la ruta»: una decisión curricular por tema afectado y un solo acuse por versión. Idempotente; no modifica evidencia.
function acknowledgePolicyNotice(goal,at=now(),version=HARDENING_VERSION){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 if(goal.events.some(e=>e&&e.type==='POLICY_NOTICE_ACK'&&e.policy_version===version))return {written:0,acknowledged:true};
 // transfer_probe_v1: el aviso L3 deja un CURRICULUM_CONTINUED por tema afectado, como L1 y L2, para que el botón no quede muerto.
 const impact=version===TRANSFER_VERSION?transferImpact(goal):version===DELAYED_VERSION?delayedImpact(goal):hardeningImpact(goal);
 let written=0;
 for(let t of impact){
  if(goal.events.some(e=>e&&e.type==='CURRICULUM_CONTINUED'&&e.node_id===t.node_id&&e.policy_version===version&&e.source==='POLICY_NOTICE'))continue;
  goal.events.push({type:'CURRICULUM_CONTINUED',node_id:t.node_id,pending_dimensions:t.pending_dimensions,at,policy_version:version,source:'POLICY_NOTICE'});written++
 }
 goal.events.push({type:'POLICY_NOTICE_ACK',policy_version:version,at});
 return {written,acknowledged:true}
}
// Un aviso a la vez: primero L1 si no se ha acusado; después L2. Acusar L1 no silencia L2.
function policyNoticeView(goal){
 const acked=version=>(goal.events||[]).some(e=>e&&e.type==='POLICY_NOTICE_ACK'&&e.policy_version===version);
 const l1=acked(HARDENING_VERSION)?[]:hardeningImpact(goal),l2=acked(DELAYED_VERSION)?[]:delayedImpact(goal),l3=acked(TRANSFER_VERSION)?[]:transferImpact(goal);
 if(!l1.length&&!l2.length&&!l3.length)return null;
 const useL1=l1.length>0,useL2=!useL1&&l2.length>0,impact=useL1?l1:useL2?l2:l3,version=useL1?HARDENING_VERSION:useL2?DELAYED_VERSION:TRANSFER_VERSION;
 const unavailable=impact.filter(t=>anchorUnavailableEvent(goal,t.node_id)).length;
 let text;
 if(version===TRANSFER_VERSION)text='Cambiamos otra regla: la aplicación a situaciones nuevas ya no se da por buena con preguntas del propio tutor. En '+impact.length+' tema(s) se comprobará con un problema nuevo en otro contexto. No se borró nada. Puedes seguir con la ruta.';
 else if(unavailable===impact.length)text=ANCHOR_UNAVAILABLE_NOTE;
 else{
  const base=useL1?'Cambiamos una regla para que tu progreso sea más confiable. Una pregunta de opción múltiple ya no basta para confirmar las respuestas escritas que calificó el tutor, porque se puede acertar adivinando. En '+impact.length+' tema(s) que tenías cerrados, algunas respuestas vuelven a estar “por confirmar”. No se borró nada. Para recuperarlos, resuelve un problema escrito corto (un cálculo o poner pasos en orden). Si prefieres, sigue con la ruta.':'Cambiamos otra regla para que tu progreso sea más confiable. Ahora un tema queda aprendido solo cuando lo resuelves bien por tu cuenta otro día, no solo el mismo día en que lo estudiaste. En '+impact.length+' tema(s) que tenías cerrados, todo pasó el mismo día, así que quedan “por confirmar”. No se borró nada. Te pondremos un problema escrito corto mañana; si lo resuelves sin ayuda, el tema vuelve a quedar cerrado. Puedes seguir con la ruta.';
  text=base+(unavailable?' En '+unavailable+' de ellos: '+ANCHOR_UNAVAILABLE_NOTE:'');
 }
 let box=E('div');box.className='policy-notice';box.setAttribute?.('role','status');
 box.append(E('p',text));
 box.append(B('Seguir con la ruta',()=>{acknowledgePolicyNotice(goal,now(),version);save();render()},true));
 return box
}
