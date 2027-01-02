// fast_track_v1: avanzar más rápido sin conceder dominio (docs/fast_track_v1.md).
// 1) Prueba por área: el diagnóstico de siempre, limitado a los temas de un área.
// 2) «Ponme a prueba»: comprobaciones de un tema sin pasar por la lección; al primer fallo, se enseña.
// 3) Sesión intensiva: un plan más largo para hoy, solo si se pide.
const FAST_VERSION='fast_track_v1',QUICK_TEST_MAX=6,INTENSIVE_REVIEWS=4,INTENSIVE_LEARN=2,INTENSIVE_CALLS=40;
// ----- Prueba por área -----
function placementArea(goal){const id=goal?.placement?.area_id;return id?goalAreas(goal).find(a=>a.id===id)||null:null}
// Temas que el diagnóstico en curso pregunta y resume: los del área, o toda la meta si no se eligió una.
function placementScope(goal){const area=placementArea(goal),ids=area?new Set(area.node_ids||[]):null;return ids?relevant(goal).filter(n=>ids.has(n.id)):relevant(goal)}
function placementTitle(goal){const area=placementArea(goal);return 'Diagnóstico · '+(area?area.name:goal.goal)}
function areaUnknownTopics(goal,area){const prior=new Set(placementPriorEvidence(goal));return (area.node_ids||[]).filter(id=>goal.nodes.some(n=>n.id===id)&&!prior.has(id)&&!curriculumContinued(goal,id))}
function fastBlocked(goal){const other=blockingRepairGoal();return Boolean(topContext(goal)||(other&&other.id!==goal.id)||hoyBlockedByPractice(goal)||PLACEMENT_ACTIVE_STATES.has(goal.placement?.status))}
function areaProbeAvailable(goal,area){return Boolean(area)&&!fastBlocked(goal)&&(area.status!=='expanded'||areaUnknownTopics(goal,area).length>=2)}
function startAreaProbe(goal,areaId){const area=goalAreas(goal).find(a=>a.id===areaId);if(!area||area.status!=='expanded'||!areaProbeAvailable(goal,area))return false;dismissAreaProbe(goal,areaId);clearTeachingFor(goal,goal.session?.node);startPlacement(goal,areaId);page='session';render();return true}
function areaProbeButton(goal,area,label='Comprobar qué ya sé'){
 return B(area.status==='expanded'?label:'Ya la conozco: abrir y comprobar',()=>{
  if(area.status==='expanded'){startAreaProbe(goal,area.id);return}
  const at=screenKey();
  return task('Abriendo el área…',async()=>{expandFailures.delete(goal.id+':'+area.id);if(!await expandArea(goal,area.id))throw Error('No se pudo abrir el área ahora; reintenta en un momento.')}).then(ok=>{if(ok&&goal===g()&&at===screenKey())startAreaProbe(goal,area.id)})
 },true)
}
function dismissAreaProbe(goal,areaId){goal.area_probe_seen=[...new Set([...(Array.isArray(goal.area_probe_seen)?goal.area_probe_seen:[]),areaId])]}
// Oferta única en Hoy: cuando lo siguiente de la ruta estrena un área (no la primera, que ya tuvo el diagnóstico inicial).
function areaProbeOffer(goal,nextId){
 const area=goalAreas(goal).find(a=>a.status==='expanded'&&(a.node_ids||[]).includes(nextId));
 if(!area||area.id===goalAreas(goal)[0]?.id||(goal.area_probe_seen||[]).includes(area.id)||!areaProbeAvailable(goal,area)||areaUnknownTopics(goal,area).length<(area.node_ids||[]).length)return null;
 const box=E('div');box.className='feedback-note';
 box.append(X('p',`Empiezas un área nueva: ${area.name}. Si ya la conoces, unas preguntas te dejan saltar lo que sabes.`),areaProbeButton(goal,area),B('No, enséñame',()=>{dismissAreaProbe(goal,area.id);save();render()},true));
 return box
}
// ----- Ponme a prueba -----
// Siguiente dimensión que se puede comprobar ahora: las que tienen menos de dos aciertos propios, cuenten ya o esperen el problema escrito.
function quickTestTarget(goal,id){return pendingEvidenceDimensions(goal,id).find(d=>CONFIRMATION_KINDS[d.id]&&d.id!=='memory'&&independentSuccesses(d,{ignoreTrust:true}).length<MIN_INDEPENDENT_SUCCESSES)?.id||null}
function canQuickTest(goal,id){return Boolean((goal.nodes||[]).some(n=>n.id===id)&&(goal.coverage||[]).some(c=>c&&c.id===id)&&!settled(goal,id)&&quickTestTarget(goal,id)&&!fastBlocked(goal))}
function confirmationLimit(c){return c?.purpose==='test'?QUICK_TEST_MAX:MAX_CONFIRMATIONS_PER_VISIT}
function startQuickTest(goal,id){
 if(!canQuickTest(goal,id)){note('Este tema no se puede poner a prueba ahora.',true);return false}
 const s=goal.session;clearTeachingFor(goal,s.node);setTodayLearnTopic(goal,id);
 Object.assign(s,{adaptive:{...(s.adaptive||{}),node_id:id,attempts:0},direct_prompts:[],ladder:{},short_fails:{},short_offer:null,visit_close:null,visit_at:now(),target_dimension:null,tries:0});
 goal.events.push({type:'QUICK_TEST_STARTED',node_id:id,at:now(),policy_version:FAST_VERSION});
 return startConfirmation(goal,id,'test')
}
function quickTestToTeach(goal,id){goal.session.confirmation=null;goal.session.target_dimension=null;goal.events.push({type:'QUICK_TEST_ENDED',node_id:id,outcome:'teach',at:now(),policy_version:FAST_VERSION});startTeach(goal,id);if(goal.session.mode!=='TEACH'){goal.session.mode='TEACH';page='session';save();render()}note('Aquí hay algo que aprender: lo vemos juntos.');return true}
// En sesión intensiva, acertar la pregunta inicial lleva a la prueba en vez de a la lección.
function probeToTest(goal,id){return intensiveToday(goal)&&canQuickTest(goal,id)&&startQuickTest(goal,id)}
function quickTestFailed(event,result){return isLearningFailure(event)||(event.result==='UNKNOWN'&&result?.error_type==='lack_of_exposure')}
function quickTestEnd(goal,id,outcome){
 const late=!dailyToday(goal)&&dailyEndedAtMidnight(goal);goal.events.push({type:'QUICK_TEST_ENDED',node_id:id,outcome,at:now(),policy_version:FAST_VERSION});if(dailyToday(goal))dailyLearnEnd(goal,'closed');
 const next=()=>{if(outcome==='pending')continuePending(goal);else if(awaitingDelayed(goal,id)){schedule(goal,id,lastEvidenceEvent(goal),pendingReviewDimension(goal,id));finishAwaitingDelayed(goal,id)}else finishPractice(goal,id)};
 next();if(late){page='session_close';save();render()}// empezada antes de medianoche: termina en su cierre, no abre otro tema
}
// Salir sin terminar: el tema queda como estaba (ni aprendido ni «continuado»).
function quickTestLeave(goal){const s=goal.session;goal.events.push({type:'QUICK_TEST_ENDED',node_id:s.node,outcome:'left',at:now(),policy_version:FAST_VERSION});s.confirmation=null;s.mode='DIAGNOSTIC';s.node=null;s.target_dimension=null;if(dailyToday(goal))dailyLearnEnd(goal,'left');page='dashboard';save();render();return true}
function quickTestExits(box,goal,id){box.append(B('Ver la lección',()=>quickTestToTeach(goal,id),true),B('Dejar la prueba',()=>quickTestLeave(goal),true))}
// Pinta el estado de la prueba. Devuelve true si no toca generar otra pregunta.
function quickTestStep(box,goal,node){
 const c=goal.session.confirmation,id=node.id;c.started_at=c.started_at||now();
 const written=(goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&e.purpose==='anchor'&&Number(e.timestamp)>=c.started_at).at(-1);
 if(written&&resultStatus(written.result??written.status)!=='CORRECT'){quickTestToTeach(goal,id);return true}
 if(settled(goal,id)){box.append(E('h3','Prueba superada ✓'),E('p',verified(goal,id)?'Lo resolviste sin ayuda. No necesitas la lección.':'Lo resolviste sin ayuda y no necesitas la lección. Falta confirmarlo otro día.'),B('Seguir',()=>quickTestEnd(goal,id,'passed')));return true}
 // Un solo intento de problema escrito por prueba: se corrige en el servidor sin modelo y sostiene las respuestas abiertas.
 if(!c.written_tried&&!goal.production&&!anchorCooling(goal,id)&&!anchorUnavailableEvent(goal,id)){const need=anchorNeed(goal,id);if(need){c.written_tried=true;startProduction(goal,{node_id:id,purpose:'anchor',source_attempt_id:need});render();return true}}
 if(c.attempts>=QUICK_TEST_MAX||!quickTestTarget(goal,id)){
  if(!(goal.events||[]).some(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&Number(e.timestamp)>=c.started_at&&resultStatus(e.result??e.status)==='CORRECT')){quickTestToTeach(goal,id);return true}// sin ningún acierto no hay nada que confirmar
  box.append(E('h3','Prueba terminada'),E('p','Todavía falta evidencia para darlo por aprendido. Queda por confirmar en los repasos y puedes seguir con la ruta.'),B('Seguir',()=>quickTestEnd(goal,id,'pending')),B('Ver la lección',()=>quickTestToTeach(goal,id),true));return true}
 box.append(E('small','Ponme a prueba: sin explicación previa. Si algo falla, te lo enseño.'));return false
}
// ----- Sesión intensiva -----
function intensiveToday(goal,at=now()){return dailyToday(goal,at)?.intensive===true}
function intensivePlan(goal,at=now(),opts={}){
 const plan=dailyDueReviews(goal,at).slice(0,INTENSIVE_REVIEWS).map(r=>({kind:'review',node_id:r.id,status:'pending'})),caseDue=caseReviewDue(goal,at)[0];
 if(caseDue)plan.push({kind:'case_review',case_id:caseDue.id,status:'pending'});
 const slot=expertSlot(goal,at,0,{...opts,intensive:true});if(slot)plan.push(slot);
 if(!opts.lowQuota){
  const variants=[['discrimination',mixedAvailable],['composition',compositionAvailable],['error_hunt',errorHuntAvailable]].filter(([,ok])=>ok(goal)).map(([v])=>v);
  if(variants.length)plan.push({kind:'mixed',variant:variants[(dailyDayNumber(at)+(Number(opts.round)||1))%variants.length],status:'pending'});
  if(productionAvailable(goal))plan.push({kind:'produce',node_id:mixedCandidates(goal,at)[0],status:'pending'});
 }
 for(let i=0;i<(opts.lowQuota?1:INTENSIVE_LEARN);i++)plan.push({kind:'learn',status:'pending'});
 return plan
}
function makeIntensive(goal,at=now(),opts={}){
 expertTouch(goal,at);
 const prev=dailyToday(goal,at),round=prev?(Number(prev.round)||1)+1:1,plan=intensivePlan(goal,at,{...opts,round});expertPlanned(goal,plan,at);
 goal.events.push({type:'SESSION_PLAN',date:dailyDate(at),plan:plan.map(b=>b.kind),at,policy_version:DAILY_VERSION,round,intensive:true});
 goal.daily={version:DAILY_VERSION,date:dailyDate(at),plan,index:0,low_quota:Boolean(opts.lowQuota),intensive:true,started_at:at,round,extra_due:Math.max(0,dailyDueReviews(goal,at).length-INTENSIVE_REVIEWS)};
 save();return goal.daily
}
function intensiveOffered(goal){return !fastBlocked(goal)&&!teachingOpen(goal)&&!(dailyToday(goal)&&dailyCurrent(goal))}
function startIntensive(goal){
 if(!intensiveOffered(goal)){page='session';render();return Promise.resolve(false)}
 return task('Preparando tu sesión…',async()=>{const health=await fetchHealth();makeIntensive(goal,now(),{lowQuota:dailyLowQuota(health)})}).then(ok=>{if(!ok||goal!==g())return false;if(!dailyRun(goal)){page='session';render()}return true})
}
function intensiveButton(goal){return B('Intensivo · unos 20 min',()=>startIntensive(goal),true)}
function intensiveQuotaText(left){return Number.isFinite(left)&&left>0&&left<INTENSIVE_CALLS?`Quedan ${left} llamadas a la IA hoy; quizá no alcancen para una sesión intensiva completa.`:''}
// Opciones tras responder: la elegida se marca en verde (acierto) o rojo (fallo) con símbolo y texto; la correcta se señala.
function markOptionResult(buttons,options,choice,result){const key=result?.correct_option_id??null,ok=result?.status==='CORRECT';buttons.forEach((x,i)=>{const id=options[i]?.id,mine=choice!==null&&choice!==undefined&&id===choice;let tag='';if(mine&&ok){x.className='option-card is-right';tag='✓ Tu respuesta, correcta'}else if(mine){x.className='option-card is-wrong';tag='✗ Tu respuesta'}else if(id===key){x.className='option-card is-answer';tag='✓ La correcta'}else x.className='option-card';x.disabled=true;x.setAttribute?.('aria-pressed',mine?'true':'false');if(tag){let t=E('span',tag);t.className='option-tag';x.append(t)}})}
