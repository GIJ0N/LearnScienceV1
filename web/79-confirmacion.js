const verified=(goal,id)=>deriveCoverage(coverageOf(goal,id),{events:goal.events||[]}).mastered;
// Todas las requeridas suficientes, pero falta el acierto de otro día: queda por confirmar, no bloquea la ruta.
function awaitingDelayed(goal,id){const c=(goal?.coverage||[]).find(x=>x&&x.id===id);if(!c)return false;const r=deriveCoverage(c,{events:goal.events||[]});return r.total>0&&r.done===r.total&&!r.mastered}
function settled(goal,id){return verified(goal,id)||awaitingDelayed(goal,id)}
// C1: único punto de escritura de TEACHING_EXPOSURE. El evento no cambia: tipo, tema, instante y versión de política.
function noteTeachingExposure(goal,id,at){goal.events.push({type:'TEACHING_EXPOSURE',node_id:id,at,policy_version:RETENTION_POLICY_VERSION});return goal.events.at(-1)}
// C2: el botón solo lleva a una comprobación si el tema no espera confirmación y le falta alguna dimensión.
function canOfferEvidenceCheck(goal,id){let c=(goal.coverage||[]).find(x=>x&&x.id===id);if(!c||settled(goal,id))return false;let r=deriveCoverage(c,{events:goal.events||[]});return r.total===0||r.done<r.total}
// Una confirmación ya es posible en `at`: el próximo acierto tendría como referencia la última exposición y ya cumple el día y las 8 h.
function delayedReady(goal,id,at=now()){const c=(goal?.coverage||[]).find(x=>x&&x.id===id);return Boolean(c)&&otherLocalDay(delayedReference(c,goal.events||[],at),at)}
function curriculumContinued(goal,id){return placementSkipped(goal,id)||(goal.events||[]).findLastIndex(event=>event.type==='CURRICULUM_CONTINUED'&&event.node_id===id)>skipRevokedAt(goal.events||[],id)}
function readyToAdvance(goal,id){return verified(goal,id)||curriculumContinued(goal,id)||awaitingDelayed(goal,id)}
function pendingEvidenceDimensions(goal,id){return coverageOf(goal,id).dimensions.filter(d=>d.required!==false&&!sufficient(d))}
function confirmationTarget(goal,id){let pending=pendingEvidenceDimensions(goal,id).filter(d=>CONFIRMATION_KINDS[d.id]&&(d.id!=='memory'||independentSuccesses(d).length===0));return (pending.find(d=>independentSuccesses(d).length)||pending[0])?.id||null}
function confirmationPrompts(goal,id){
 const lesson=goal.lessons?.[id]||{},node=goal.nodes.find(n=>n.id===id);
 return [...new Set([node?.probe?.prompt,...['check','guided','independent','integration'].map(key=>lesson[key]?.prompt),...(goal.events||[]).filter(e=>e.type==='EVIDENCE'&&e.node_id===id).map(e=>e.question?.prompt)].filter(Boolean))]
}
function startConfirmation(goal,id,purpose=null){
 if(topContext(goal)){note('Primero termina o abandona la reparación que ya está abierta.',true);return false}
 goal.session.node=id;goal.session.mode='CONFIRMATION';goal.session.confirmation={node_id:id,attempts:0,question:null,target_dimension:null,...(purpose?{purpose}:{})};goal.session.hints=0;goal.session.hint_level_max=null;
 save();page='session';render();return true
}
// Cierre de INTEGRATE con confirmación diferida pendiente: no escribe CURRICULUM_CONTINUED, para que el selector lo reofrezca otro día.
function finishAwaitingDelayed(goal,id){if(goal.session.node!==id||!['CONFIRMATION','INTEGRATE'].includes(goal.session.mode))throw policyError('STALE_PRACTICE','Esta práctica ya no está activa.');goal.session.confirmation=null;nextAfterLesson(goal)}
function finishPractice(goal,id){
 if(goal.session.node!==id||!['CONFIRMATION','INTEGRATE'].includes(goal.session.mode))throw policyError('STALE_PRACTICE','Esta práctica ya no está activa.');
 const pending=pendingEvidenceDimensions(goal,id).map(d=>d.id);
 goal.events.push({type:'CURRICULUM_CONTINUED',node_id:id,pending_dimensions:pending,at:Date.now(),policy_version:EVIDENCE_POLICY_VERSION});
 schedule(goal,id);goal.session.confirmation=null;nextAfterLesson(goal)
}
function acceptConfirmation(goal,id,question,target,difficulty=null){
 if(!question||question.kind!==CONFIRMATION_KINDS[target]||question.observable_dimensions?.length!==1||question.observable_dimensions[0]!==target)throw policyError('INVALID_CONFIRMATION','La comprobación no observa la dimensión pendiente.');
 const fingerprint=normalizedQuestion(question.prompt);
 if(!fingerprint||!String(question.reference||'').trim()||confirmationPrompts(goal,id).some(prompt=>normalizedQuestion(prompt)===fingerprint))throw policyError('REPEATED_CONFIRMATION','La comprobación repite una pregunta anterior o está incompleta.');
 return {prompt:String(question.prompt),reference:String(question.reference||''),kind:question.kind,observable_dimensions:[target],activity_id:newId('activity'),...(difficulty&&PRACTICE_BANDS.includes(difficulty.band)?{difficulty_band:difficulty.band,difficulty_reason:String(difficulty.reason||'')}:{})}
}
async function confirmationView(box,goal,node){
 let pending=pendingEvidenceDimensions(goal,node.id),s=goal.session,c=s.confirmation;
 if(!c||c.node_id!==node.id)c=s.confirmation={node_id:node.id,attempts:0,question:null,target_dimension:null};
 const test=c.purpose==='test';if(test){if(quickTestStep(box,goal,node))return}else{
 box.append(E('p','Un acierto no basta: buscamos dos respuestas independientes en preguntas distintas por dimensión. Es evidencia inicial, no certificación de expertise.'),X('p','Pendiente: '+(pending.map(d=>d.name||d.id).join(', ')||'ninguna dimensión')));
 box.append(B('Continuar la ruta con pendientes visibles',()=>{closureFromPractice(goal,node.id,'continued',lastEvidenceEvent(goal));finishPractice(goal,node.id)},true),B('Volver a aprender esta habilidad',()=>{delete goal.lessons[node.id];s.confirmation=null;s.mode='TEACH';save();render()},true));
 if(c.purpose==='delayed'){
  const leave=B('Seguir',()=>{s.confirmation=null;s.mode='DIAGNOSTIC';s.node=null;save();render()},true);
  if(verified(goal,node.id)){box.append(E('p','Confirmado: lo resolviste sin ayuda en otro día. El tema queda aprendido.'),leave,B('Ideas clave del tema',()=>openTopicClosure(goal,node.id,'delayed_confirmed','session'),true));return}
  if(!awaitingDelayed(goal,node.id)){box.append(E('p','Este tema ya no necesita confirmación otro día.'),leave);return}
  if(!delayedReady(goal,node.id,now())){box.append(E('p','Se confirma otro día. Puedes seguir con la ruta.'));return}
  if(anchorUnavailableEvent(goal,node.id)){box.append(E('p',ANCHOR_UNAVAILABLE_NOTE));return}
  box.append(B('Resolver un problema escrito corto',()=>{startProduction(goal,{node_id:node.id,purpose:'delayed'});page='session';render()},true));
  return;
 }
 if(c.purpose==='challenge'&&c.attempts>=1){box.append(E('p','Desafío terminado. Puedes continuar; este intento no certifica transferencia ni expertise.'));return}
 if(!pending.length&&c.purpose!=='challenge'){box.append(E('p','La evidencia inicial requerida ya es suficiente. Los repasos y la transferencia se comprueban por separado.'));return}
 if(c.attempts>=MAX_CONFIRMATIONS_PER_VISIT){box.append(E('p','Terminamos las tres comprobaciones de esta visita. Puedes continuar y volver desde la cobertura, sin marcar dominio.'),B('Continuar',()=>dailyTurn(goal,()=>continuePending(goal)),true));return}
 }
 const target=test?quickTestTarget(goal,node.id):c.purpose==='challenge'?c.target_dimension:confirmationTarget(goal,node.id);
 if(!target){box.append(E('p','Lo pendiente requiere un repaso diferido o una evaluación de transferencia. Puedes continuar; no se acredita por repetir ahora.'));return}
 if(!c.question||c.target_dimension!==target){
  const loading=box.appendChild(E('p',test?'Preparando una pregunta…':'Preparando una comprobación independiente…'));let generated=false;
  const at=viewKey(),ran=await task('Preparando evidencia adicional…',async()=>{
   const decision=practiceBand(goal,node.id,c.purpose==='challenge'?'challenge':'confirmation'),response=await api('/api/confirmation',confirmationPayload(goal,node,target,decision.band));
   // A paused or changed session must not accept a late generation response.
   if(goal!==g()||s.mode!=='CONFIRMATION'||s.confirmation!==c)return;
   c.question=acceptConfirmation(goal,node.id,response.question,target,{band:PRACTICE_BANDS.includes(response.difficulty_band)?response.difficulty_band:decision.band,reason:decision.reason});c.target_dimension=target;generated=true;save();renderAt(at)
  });
  if(!ran){markViewPending(goal,node.id);loading.textContent='Hay otra acción en curso; la comprobación se prepara en cuanto termine.';if(test)quickTestExits(box,goal,node.id);return}
  if(!generated){loading.textContent='No se pudo preparar una comprobación válida. Tu evidencia se conserva.';box.append(B('Reintentar comprobación',()=>render(),true));if(test)quickTestExits(box,goal,node.id)}return
 }
 renderQuestion(box,c.question,node.id,'CONFIRMATION','evidence_confirmation');
 if(test)box.append(B('No sé; enséñamelo',()=>quickTestToTeach(goal,node.id),true))
}
