const DAILY_VERSION='daily_session_v1',DAILY_MAX_REVIEWS=2,DAILY_LEARN_ANSWERS=3,DAILY_QUOTA_MARGIN=4,DAILY_LABELS={resume_repair:'Continuar la reparación abierta',review:'Repaso guardado',mixed:'Práctica variada',produce:'Práctica de cálculo',learn:'Siguiente paso de la ruta',case_review:'Repasa tu caso',case_stage:'Una etapa de tu caso práctico',mission:'Misión en la vida real'};
function dailyDate(at=now()){let d=new Date(at),p=x=>String(x).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())}
function dailyDayNumber(at){let d=new Date(at);return Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/DAY)}
function dailyLowQuota(health){return Boolean(health)&&Number.isFinite(Number(health.daily_limit))&&Number.isFinite(Number(health.calls_today))&&Number(health.calls_today)>=Number(health.daily_limit)-DAILY_QUOTA_MARGIN}
function backupStatusText(info){if(!info||info.has_backup!==true||info.recent!==true||typeof info.last_at!=='string')return 'Sin copia reciente';let d=new Date(info.last_at);if(!Number.isFinite(d.getTime()))return 'Sin copia reciente';let p=n=>String(n).padStart(2,'0');return 'Última copia: '+d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes())+(info.verified===true?' · verificada':'')}
function backupPanel(){const box=block('Copia de seguridad'),line=E('p','Cargando…');line.setAttribute?.('role','status');box.append(line,E('small','Se hace sola al iniciar el servidor, una vez al día, en una carpeta fuera del repositorio. Restaurar es un paso manual (docs/backup_v1.md).'));(async()=>{let info=null;try{let r=await fetch('/api/backup/status');info=r&&r.ok?await r.json():null}catch(e){info=null}line.textContent=backupStatusText(info)})()}
async function fetchHealth(){try{let r=await fetch('/api/health');return r&&r.ok?await r.json():null}catch(e){return null}}
// Lote 2b2 B: plan de unos 5 minutos. Hasta 2 repasos vencidos (los que sobran se dicen sin culpa, en extra_due);
// un hueco para práctica (mixta o de cálculo en días pares, o el repaso de caso) solo si hay como máximo un repaso;
// y siempre el avance del tema. Como máximo 3 bloques.
function dailyDueReviews(goal,at=now()){const ids=new Set((goal.nodes||[]).map(n=>n.id));return reviewQueue(goal,at).offer.map(id=>(goal.reviews||[]).find(r=>r&&r.id===id)).filter(r=>r&&ids.has(r.id)&&r.due<=at)}
function buildDailyPlan(goal,at=now(),opts={}){
 if((goal.contextStack||[]).length)return [{kind:'resume_repair',status:'pending'}];
 if(opts.placementStart)return [{kind:'learn',status:'pending'}];// lote 2b3 1: el primer día empieza en el tema del diagnóstico
 const plan=[],due=dailyDueReviews(goal,at).slice(0,DAILY_MAX_REVIEWS),reviewBlock=r=>({kind:'review',node_id:r.id,status:'pending'});
 const caseDue=caseReviewDue(goal,at)[0],slot=caseDue&&due.length<=1?null:expertSlot(goal,at,due.length,opts);
 // expert_today_v1: una etapa de caso ya ocupa la sesión corta (sustituye al tema nuevo); la misión es breve y lo conserva.
 if(slot)return [...due.slice(0,1).map(reviewBlock),slot,...(slot.kind==='mission'?[{kind:'learn',status:'pending'}]:[])];
 for(const r of due)plan.push(reviewBlock(r));
 if(caseDue&&due.length<=1)plan.push({kind:'case_review',case_id:caseDue.id,status:'pending'});// case_log_v1: ocupa el hueco de práctica; no llama al modelo
 else if(!caseDue&&due.length<=1&&dailyDayNumber(at)%2===0&&!opts.lowQuota){
  let variant=null;
  if(dailyDayNumber(at)%3===0&&errorHuntAvailable(goal))variant='error_hunt';else if(compositionAvailable(goal))variant='composition';else if(mixedAvailable(goal))variant='discrimination';
  if(variant)plan.push({kind:'mixed',variant,status:'pending'});
  else if(productionAvailable(goal))plan.push({kind:'produce',node_id:mixedCandidates(goal,at)[0],status:'pending'});
 }
 plan.push({kind:'learn',status:'pending'});
 return plan
}
function ensureDaily(goal,at=now(),opts={}){
 const date=dailyDate(at);if(goal.daily&&goal.daily.version===DAILY_VERSION&&goal.daily.date===date)return goal.daily;
 expertTouch(goal,at);const plan=buildDailyPlan(goal,at,opts);expertPlanned(goal,plan,at);goal.events=Array.isArray(goal.events)?goal.events:[];
 goal.events.push({type:'SESSION_PLAN',date,plan:plan.map(b=>b.kind),at,policy_version:DAILY_VERSION});
 goal.daily={version:DAILY_VERSION,date,plan,index:0,low_quota:Boolean(opts.lowQuota),started_at:at,round:1,extra_due:Math.max(0,dailyDueReviews(goal,at).length-plan.filter(b=>b.kind==='review').length)};return goal.daily
}
// Lote 2b3 1: «Empezar por» del diagnóstico crea la sesión de hoy con el tema elegido como bloque de aprendizaje
// (started_at en ese momento) y abre ese tema. Al terminarlo, dailyNext lleva al cierre de sesión, no a Hoy.
function startPlacementDay(goal,id){if(!dailyToday(goal))ensureDaily(goal,now(),{placementStart:true});const b=dailyCurrent(goal);if(b&&b.kind==='learn'&&b.status==='pending'){b.node_id=id;b.started_at=now()}save();startTeach(goal,id)}
function dailyToday(goal,at=now()){return goal.daily&&goal.daily.version===DAILY_VERSION&&goal.daily.date===dailyDate(at)?goal.daily:null}
function dailyCurrent(goal){let d=goal.daily;return d&&d.plan?d.plan[d.index]||null:null}
// Lote 2d 1: ¿hay trabajo de enseñanza abierto? Mientras lo haya, el plan de hoy no avanza: primero se pinta la
// explicación, luego la pregunta nueva, y solo entonces el siguiente bloque o el cierre. Un objeto obsoleto
// (nodo borrado, oferta sin efecto, explicación de otro bloque) se limpia aquí y no bloquea el plan.
function teachingOpen(goal){
 const s=goal&&goal.session;if(!s)return false;
 const ids=new Set((goal.nodes||[]).map(n=>n.id)),gone=id=>Boolean(id)&&!ids.has(id);let changed=false;
 const drop=key=>{s[key]=null;changed=true};
 // Lote 2f 1: un objeto de enseñanza es obsoleto solo si su nodo no existe o ya no es el de la sesión (s.node).
 // Nunca se compara con el bloque del plan: el tema que se retoma desde Mi camino puede no ser el bloque de hoy.
 const stale=o=>Boolean(o)&&(gone(o.node_id)||o.node_id!==s.node);
 if(s.direct&&(stale(s.direct)||s.direct.status==='repeat'||!String(s.direct.question?.prompt||'').trim()))drop('direct');
 if(s.short_offer&&stale(s.short_offer))drop('short_offer');
 if(s.visit_close&&stale(s.visit_close))drop('visit_close');
 if(s.stuck&&stale(s.stuck))drop('stuck');
 if(s.mode==='CONFIRMATION'&&s.confirmation&&gone(s.confirmation.node_id)){s.confirmation=null;s.mode='DIAGNOSTIC';changed=true}
  if(changed)save();
 if((goal.contextStack||[]).at(-1))return true;// sin efectos: topContext crearía la pila
 if(s.direct||(s.short_offer&&s.short_offer.offer)||s.visit_close||(s.stuck&&s.stuck.phase===s.mode))return true;
 if(s.mode==='CONFIRMATION'&&s.confirmation)return true;
 const pending=goal.pending_repair_diagnosis;if(pending&&pending.status!=='POSTPONED'&&pendingRepairDiagnosisCurrent(goal,pending))return true;
 return false
}
function dailyAdvance(d){while(d.index<d.plan.length&&d.plan[d.index].status!=='pending')d.index+=1}
function dailyMark(goal,kind,ok=true){let d=goal.daily,b=dailyCurrent(goal);if(!d||!b||b.kind!==kind||b.status!=='pending'||!ok)return false;b.status='done';dailyAdvance(d);return true}
function dailySkip(goal){let d=goal.daily,b=dailyCurrent(goal);if(!d||!b||b.status!=='pending')return false;b.status='skipped';dailyAdvance(d);save();return true}
function dailySync(goal,at=now()){
 const d=dailyToday(goal,at);if(!d)return false;if(teachingOpen(goal))return false;let changed=false;
 for(let guard=0;guard<d.plan.length;guard++){const b=dailyCurrent(goal);if(!b||b.status!=='pending')break;let done=false;
  if(b.kind==='review'){const r=(goal.reviews||[]).find(x=>x&&x.id===b.node_id);done=!r||r.due>at;if(r&&done&&(r.deferrals||[]).length&&(r.deferrals||[]).at(-1).to_due===r.due&&(r.deferrals||[]).some(x=>x&&x.at>=(d.started_at||0))&&!(r.answered_at>=(d.started_at||0))){b.status='skipped';b.note='deferred';dailyAdvance(d);changed=true;continue}}
  else if(b.kind==='case_review')done=caseReviewAnsweredToday(goal,b.case_id,at)||!caseReviewPending(goal,b.case_id,at)||caseReviewedToday(goal,at);
  else if(b.kind==='case_stage')done=false;// la cierra la persona en su pantalla
  else if(b.kind==='mission')done=missionBlockDone(goal,b);
  else if(b.kind==='resume_repair')done=!topContext(goal);
  else if(b.kind==='learn')done=Boolean(b.learn_end)||(b.steps_done_at?dailyLearnAnswers(goal,b,b.steps_done_at)>=1:(Boolean(b.started_at)&&dailyLearnAnswers(goal,b)>=(!d.intensive&&dailyTaughtToday(goal,d)?1:DAILY_LEARN_ANSWERS)));
  if(!done)break;b.status='done';dailyAdvance(d);changed=true}
 return changed
}
// El bloque de aprendizaje termina por una señal guardada en el bloque: tema cerrado, «Dejar este tema» o «Seguir y volver otro día»,
// la primera respuesta calificada tras terminar los pasos (lote 2b5 1), o tres respuestas de aprendizaje si no hubo pasos.
// Lote 2b5 1: UNKNOWN (no sé, evaluación incierta) nunca cuenta como respuesta del bloque.
function dailyLearnAnswers(goal,b,since=b.started_at){return (goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.evidence_role==='learning'&&e.node_id===b.node_id&&Number(e.timestamp)>=since&&resultStatus(e.result??e.status)!=='UNKNOWN').length}
// Lote 2b5 1: terminar los pasos NO cierra el bloque; queda la marca y «Ahora lo intento» abre la pregunta.
// Lote 6 (punto 14 de la segunda revisión, decisión de producto): si hoy un repaso falló y hubo que enseñarlo, la sesión ya gastó
// su tiempo en la enseñanza. El bloque de aprendizaje termina con la primera respuesta calificada desde que empezó (UNKNOWN no cuenta).
function dailyTaughtToday(goal,d){const since=Number(d&&d.started_at)||0;return (goal.reviews||[]).some(r=>r&&(r.history||[]).some(h=>h&&h.pass===false&&Number(h.at)>=since))}
function dailyStepsDone(goal,at=now()){const b=dailyCurrent(goal);if(b&&b.kind==='learn'&&b.status==='pending'&&!b.steps_done_at)b.steps_done_at=at;return Boolean(b&&b.steps_done_at)}
function dailyLearnEnd(goal,reason){const b=dailyCurrent(goal);if(b&&b.kind==='learn'&&b.status==='pending'&&!b.learn_end)b.learn_end=reason;return Boolean(b&&b.learn_end)}
// ¿Terminó el bloque en curso por sus señales? Si sí, devuelve true y el plan avanza (sin ejecutar nada).
function dailyBlockEnded(goal,at=now()){const before=dailyCurrent(goal);if(!before||teachingOpen(goal))return false;dailySync(goal,at);return dailyCurrent(goal)!==before}
// Lote 2b2 B: «Seguir otros 5 minutos» arma otra ronda corta el mismo día: hasta 2 repasos vencidos y el avance del tema.
function dailyMore(goal,at=now()){if(teachingOpen(goal))return dailyToday(goal,at);const d=dailyToday(goal,at),round=(Number(d&&d.round)||1)+1;const plan=[...dailyDueReviews(goal,at).slice(0,DAILY_MAX_REVIEWS).map(r=>({kind:'review',node_id:r.id,status:'pending'})),{kind:'learn',status:'pending'}];goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'SESSION_PLAN',date:dailyDate(at),plan:plan.map(b=>b.kind),at,policy_version:DAILY_VERSION,round});goal.daily={version:DAILY_VERSION,date:dailyDate(at),plan,index:0,low_quota:Boolean(d&&d.low_quota),started_at:at,round,extra_due:Math.max(0,dailyDueReviews(goal,at).length-DAILY_MAX_REVIEWS)};save();return goal.daily}
function dailySummary(goal,at=now()){
 const d=dailyToday(goal,at);if(!d)return null;const since=d.started_at||0,evs=goal.events||[];
 const correct=evs.filter(e=>e&&((e.type==='EVIDENCE'&&Number(e.timestamp)>=since)||(['COMPOSITION','CONFIRMATION'].includes(e.type)&&Number(e.at)>=since))&&resultStatus(e.result??e.status)==='CORRECT').length;
 const next=(goal.reviews||[]).map(r=>r&&r.due).filter(x=>Number.isFinite(x)&&x>at).sort((a,b)=>a-b)[0];
 return {reviews_done:d.plan.filter(b=>b.kind==='review'&&b.status==='done').length,correct,skipped:d.plan.filter(b=>b.status==='skipped').length,next_review:next?dailyDate(next):null}
}
function dailyRun(goal){
 // Lote 2d 10: nunca se ejecuta el plan de otro día (un plan de ayer no se continúa).
 if(!dailyToday(goal))return false;
 const b=dailyCurrent(goal);if(!b||b.status!=='pending')return false;
 const go=()=>{page='session';render();return true};
 if(b.kind==='resume_repair')return go();
 if(teachingOpen(goal))return go();
 if(b.kind==='case_review'){if(!caseReviewPending(goal,b.case_id,now())){dailySync(goal);save();render();return false}bitacoraUI={goalId:goal.id,caseId:b.case_id,phase:'ask',answer:''};page='bitacora_review';render();return true}
 if(b.kind==='review'){if(!(goal.reviews||[]).some(r=>r&&r.id===b.node_id)){dailySync(goal);save();render();return false}goal.session.mode='REVIEW';goal.session.node=b.node_id;b.started_at=now();save();return go()}
 if(b.kind==='case_stage')return caseTodayRun(goal,b);
 if(b.kind==='mission')return missionTodayRun(goal,b);
 if(b.kind==='mixed'){const ok=b.variant==='error_hunt'?errorHuntAvailable(goal):b.variant==='composition'?compositionAvailable(goal):mixedAvailable(goal);if(!ok){note('Esta práctica ya no está disponible; la saltamos.',true);return false}startMixed(goal,b.variant==='discrimination'?'discrimination':b.variant);return go()}
 if(b.kind==='produce'){if(!productionAvailable(goal)){note('Esta práctica ya no está disponible; la saltamos.',true);return false}startProduction(goal);return go()}
 if(b.kind==='learn'){b.started_at=now();save();chooseNext(goal);b.node_id=goal.session?.node||null;return true}
 return false
}
// Lote 2b2 A: un solo destino al terminar una actividad de la sesión de hoy. dailyTurn decide: si el bloque en curso
// (`was`) ya quedó hecho, pasa a dailyNext; si sigue pendiente, la actividad continúa como antes (fallback).
function dailyNext(goal,at=now()){
 for(let guard=0;guard<12;guard++){
  if(teachingOpen(goal)){page='session';render();return true}
  dailySync(goal,at);const cur=dailyCurrent(goal);if(!cur)break;
  if(dailyRun(goal))return true;
  if(topContext(goal)){page='session';render();return true}
  if(dailyCurrent(goal)===cur&&cur.status==='pending')dailySkip(goal)
 }
 page='session_close';save();render();return true
}
// Lote 2f 8: una sesión empezada antes de medianoche (dentro de su ventana) termina en su cierre; su respuesta de después
// de medianoche no abre otro tema ni crea un plan nuevo.
function dailyEndedAtMidnight(goal,at=now()){const d=goal.daily;return Boolean(d)&&d.version===DAILY_VERSION&&d.date!==dailyDate(at)&&Number(d.started_at)>0&&at-Number(d.started_at)<=CLOSE_SESSION_WINDOW_MS}
function dailyTurn(goal,fallback,was=dailyCurrent(goal)){
 if(!dailyToday(goal)){if(!teachingOpen(goal)&&dailyEndedAtMidnight(goal)){page='session_close';save();render();return true}return fallback()}
 if(teachingOpen(goal))return fallback();
 dailySync(goal);
 if(was&&dailyCurrent(goal)!==was)return dailyNext(goal);
 return fallback()
}
function dailyPanel(box,goal,opts={}){
 const d=dailyToday(goal);if(!d)return false;
 box.append(E('small',streakText(streak(store,now(),dailyTarget()))));const motorDue=motorReminderDue(goal,now());if(motorDue){const mf=motorFind(goal,motorDue);box.append(E('small','Sugerencia: una habilidad manual retenida lleva 30 días sin práctica; una prueba en frío la confirma (autodeclarado).'));box.append(B('Hacer prueba en frío',()=>{try{motorReminderAct(goal,now(),'cold');save();motorGoto(mf.node_id,motorDue,'cold')}catch(e){note(e.message||String(e),true)}},true));box.append(B('Descartar',()=>{try{motorReminderAct(goal,now(),'dismiss');save();render()}catch(e){note(e.message||String(e),true)}},true))}
 if(d.low_quota)box.append(E('p','Hoy queda poca cuota: solo repasos guardados y lectura.'));
 d.plan.forEach((b,i)=>{const mark=b.status==='done'?'✓':b.status==='skipped'?'↷':i===d.index?'→':'○';box.append(X('p',`${mark} ${DAILY_LABELS[b.kind]||b.kind}${b.variant?' ('+humanLabel(b.variant)+')':''}`))});
 const b=dailyCurrent(goal);
 if(b&&!opts.blocked){box.append(B(teachingOpen(goal)?'Continuar la explicación':'Empezar: '+(DAILY_LABELS[b.kind]||b.kind),()=>task('Abriendo tu sesión…',async()=>{dailyRun(goal)}),true),B('Saltar bloque',()=>{dailySkip(goal);render()},true))}
 else if(!b){hoyDayDone(box,goal)}
 return true
}
// Ruta recorrida: no queda tema que enseñar hoy. Sigue el bloque pendiente (repaso o práctica) o el cierre; nunca una pantalla sin salida.
function routeDone(goal){
 const b=dailyCurrent(goal);
 if(b&&b.kind!=='learn'&&b.route_done_at!==goal.daily.date){b.route_done_at=goal.daily.date;save();if(dailyRun(goal))return}
 if(b&&b.kind!=='learn')dailySkip(goal);
 dailyLearnEnd(goal,'route_done');
 if(dailyToday(goal))dailyNext(goal);else{page='session_close';save();render()}
 note('Ya recorriste los temas de esta ruta. Lo pendiente se confirma en los repasos.')
}
async function session(){let goal=g();if(!goal){page='home';render();return}maybeExpandArea(goal);let s=goal.session;
// Lote 2f 13: el modo CRITERIA (práctica por criterios) solo vive en su página. Si la persona sale de ella, la sesión
// vuelve a enseñanza; nunca pinta una pregunta con esa fase (antes: «La fase no corresponde al contrato de la actividad»).
if(s.mode==='CRITERIA'){s.mode='TEACH';save()}if(!topContext(goal)&&!milestoneActive(goal)&&!closureActive(goal)&&dailyBlockEnded(goal)){save();dailyNext(goal);return}if(goal.placement?.summary_pending&&!topContext(goal)){placementSummaryView(goal);return}if(goal.placement&&PLACEMENT_ACTIVE_STATES.has(goal.placement.status)&&!topContext(goal)){await placementSession(goal);return}if(goal.challenge&&goal.challenge.status&&!topContext(goal)){await challengeSession(goal);return}if(goal.beto&&goal.beto.status&&!topContext(goal)){await betoSession(goal);return}if(goal.production&&goal.production.status&&!topContext(goal)){await productionSession(goal);return}if(goal.mixed&&goal.mixed.status&&!topContext(goal)){await mixedSession(goal);return}if(s.mode==='DIAGNOSTIC'&&(!s.tutor_decision||s.tutor_decision.node_id!==s.node)){chooseNext(goal,{reselect:true});return}app.replaceChildren();studyPut=null;setStudyMode(false);topicHintCard(goal);let b=E('section'),action=nextLearningAction(goal);b.className='box activity-panel study-panel';app.append(b);let studyMenuEl=studyMenu(goal);b.studyMenu=studyMenuEl;b.append(studyMenuEl);studyPut=studyMenuEl;setStudyMode(true);if((milestoneActive(goal)||closureActive(goal))&&!topContext(goal)){topicClosureScreen(b,goal);return}let why=E('details'),attachWhy=()=>{if(why.children.length>1&&!why.attached){why.attached=true;studyMenuEl.put(why)}};why.className='why';why.append(E('summary','Por qué esta actividad'));if(s.brief_mode)b.append(E('p','Sesión breve: '+(s.brief_reason||'continuar el punto pendiente de mayor prioridad.')),B('Pausar y volver a la ruta',()=>pauseBrief(goal),true));
if(pendingRepairDiagnosisPanel(b,goal))return;
tutorExplanation(why,goal);
if(s.mode==='DIAGNOSTIC'){let n=goal.nodes.find(n=>n.id===s.node)||nextNode(goal);if(!n){routeDone(goal);return}s.node=n.id;save();lessonProgressView(b,goal,n);attachWhy();let p=b.appendChild(X('p',`Antes de avanzar, veamos si ya conoces «${n.name}». Si nunca lo has visto, te lo enseño.`));renderQuestion(b,n.probe,n.id,'DIAGNOSTIC','diagnostic_probe');b.append(B('No sé; enséñamelo',()=>{let activity=activityContract(n.probe,n.id,'diagnostic_probe');record(goal,n.id,'DIAGNOSTIC','No sé',{status:'UNKNOWN',error_type:'lack_of_exposure'},0,activity,newId('attempt'));startTeach(goal,n.id)},true));if(canQuickTest(goal,n.id))b.append(B('Ya lo sé: ponme a prueba',()=>startQuickTest(goal,n.id),true));return}
let n=goal.nodes.find(x=>x.id===s.node);if(!n){s.mode='DIAGNOSTIC';render();return}let coverage=coverageOf(goal,n.id),progress=deriveCoverage(coverage,{events:goal.events||[]});lessonProgressView(b,goal,n);void action;why.append(E('p',`Cobertura: ${coverageLabel(progress.status)} · ${progress.dimensions.filter(d=>d.required).map(d=>humanLabel(d.name)+': '+coverageLabel(d.status)).join(', ')}`));attachWhy();{let offer=anchorOffer(goal,n.id);if(offer)b.append(offer)}if(s.direct&&(s.direct.status==='repeat'||!s.direct.question||!String(s.direct.question.prompt||'').trim())){s.direct=null;save()}if(s.direct&&s.direct.node_id===n.id){await directTeachingView(b,goal,n);return}if(s.short_offer&&s.short_offer.offer&&s.short_offer.node_id===n.id){shortOffer(b,goal);return}if(s.visit_close&&s.visit_close.node_id===n.id){visitCloseView(b,goal);return}if(s.stuck&&s.stuck.node_id===n.id&&s.stuck.phase===s.mode)stuckOffer(b,goal);if(s.mode==='REVIEW'){await reviewView(b,goal,n);return}if(s.mode==='CONFIRMATION'){await confirmationView(b,goal,n);return}
let request=lessonRequest(goal,n),targetDimension=request.target_dimension,lesson=goal.lessons[n.id];if(!s.target_dimension&&targetDimension)s.target_dimension=targetDimension;if(!lesson||(targetDimension&&lesson.target_dimension!==targetDimension)||(s.mode==='TEACH'&&lessonBandStale(goal,n,lesson))){let loading=b.appendChild(E('p','Preparando solo esta microlección…')),generated=false,failure='';const at=viewKey(),ran=await task('',async()=>{const response=await api('/api/lesson',{...request,reported:(goal.flagged_content||[]).filter(f=>f.node_id===n.id).slice(-2).map(f=>f.note||f.excerpt).filter(Boolean)});if(goal!==g()||s.node!==n.id)return;{const decision=practiceBand(goal,n.id,'lesson');response.difficulty_reason=PRACTICE_BANDS.includes(response.difficulty_band)?lessonDifficultyReason(decision,response.difficulty_band):'';response.first_created_at=teachingFirstCreated(goal,n.id,goal.lessons[n.id])??now();response.created_at=now();goal.lessons[n.id]=response}generated=true;save()});if(!ran){markViewPending(goal,n.id);loading.textContent='Hay otra acción en curso. Pulsa «Reintentar microlección» en un momento.';b.append(B('Reintentar microlección',()=>render(),true));return}if(generated){renderAt(at);return}if(!generated){failure=statusEl.className==='err'?statusEl.textContent:'';loading.textContent='No se pudo preparar una actividad válida.';if(failure)b.append(E('small','Motivo: '+failure));b.append(B('Reintentar microlección',()=>render(),true))}return}
let l=goal.lessons[n.id];
if(s.mode==='TEACH'){freezeTeachingSupport(goal,n.id,l);if(canQuickTest(goal,n.id))studyMenuEl.put(B('Ya lo sé: ponme a prueba',()=>startQuickTest(goal,n.id),true))}
let stepsKey=goal.id+':'+n.id;if(s.mode==='TEACH'&&!l.steps_skipped&&!stepsUnavailable.has(stepsKey)&&l.support!=='lean'){if(l.steps===undefined){let ok=false;b.append(E('p','Preparando la lección paso a paso…'));const at=viewKey(),ranSteps=await task('Preparando la lección por pasos…',async()=>{ok=await fetchLessonSteps(goal,n,l)});if(!ranSteps){markViewPending(goal,n.id);b.append(E('p','Hay otra acción en curso; la lección por pasos se prepara en cuanto termine.'),B('Reintentar',()=>render(),true));return}if(!ok&&l.support!=='lean'&&l.steps===undefined){stepsUnavailable.add(stepsKey);note('No pude preparar la lección por pasos; te muestro la explicación completa.',true)}renderAt(at);return}if(stepsReady(l)){await stepLessonView(b,goal,n,l);return}}
if(s.mode==='TEACH'){if(l.worked_requested){if(workedAllowed(l)){if(await workedStage(b,goal,n,l))return}teachToCheck(goal,n,l);return}if(l.faded_requested){if(fadedAllowed(l)){if(await fadedStage(b,goal,n,l))return}teachToCheck(goal,n,l);return}noteTeachingExposure(goal,n.id,Date.now());save();if(l.memory_reason)why.append(E('small','Por qué se eligió: '+l.memory_reason));if(l.adaptation_reason)why.append(E('p','Adaptación: '+l.adaptation_reason));attachWhy();b.append(E('h3','Una idea a la vez'),X('p',l.explanation));if(l.support==='lean'){let det=E('details');det.className='worked-example';det.append(E('summary','Ver un ejemplo resuelto'),X('div',l.example,'lesson-example'));b.append(det,B('Prefiero ir paso a paso',()=>{l.support='full';l.support_optin=true;l.support_reasons=['opt_in'];save();render()},true))}else b.append(E('p','Ejemplo'),X('div',l.example,'lesson-example'));b.append(X('p',`Error habitual: ${l.common_error}`));if(l.explore)exploreView(b,goal,n,l);else if(exploreFailed.has(exploreKey(goal,n)))b.append(E('small','No se pudo preparar una exploración para este tema; puedes continuar sin ella.'));else if(exploreCandidate(l))b.append(B('Explorar con valores',()=>requestExplore(goal,n,l),true));groundingBadge(b,l);sourcesOffer(b,goal,n);reportButton(b,goal,n.id,'lesson',`${l.explanation} ${l.example}`,()=>regenerateLesson(goal,n));b.append(B('Ahora lo intento',()=>{if(workedAllowed(l)&&!l.worked_exposed){l.worked_requested=true;save();render();return}if(fadedAllowed(l)&&!l.faded_exposed){l.faded_requested=true;save();render();return}teachToCheck(goal,n,l)}));if(stepsUnavailable.has(stepsKey)&&l.steps===undefined)b.append(B('Probar la lección por pasos',()=>{stepsUnavailable.delete(stepsKey);render()},true));return}
let phase=s.mode,question=phase==='COMPREHENSION'?l.check:phase==='GUIDED'?l.guided:(phase==='INDEPENDENT'||phase==='CHALLENGE')?l.independent:l.integration,role=phase==='COMPREHENSION'?'comprehension_check':phase==='GUIDED'?'guided_practice':(phase==='INDEPENDENT'||phase==='CHALLENGE')?'independent_practice':'integration';
uncheckedNote(b,l.content_check);renderQuestion(b,bandedQuestion(question,l,phase),n.id,phase,role);reportButton(b,goal,n.id,'question',question?.prompt,()=>regenerateLesson(goal,n));
if(phase==='GUIDED')b.append(B('Dame una pista',async()=>{let level=Math.min(3,(s.hints||0)+1),x=b.appendChild(E('p','Preparando la pista…')),hint=null;try{hint=(await api('/api/hint',{goal:goal.goal,name:n.name,question,level,previous:(s.hint_texts||[]).slice(-3)})).hint}catch{}richInto(x,'Pista (cuenta como ayuda): '+(hint||'Vuelve a leer la pregunta, identifica qué dato o idea te falta y prueba el primer paso.'));if(hint)s.hint_texts=[...(s.hint_texts||[]),hint].slice(-5);s.hints=(s.hints||0)+1;s.hint_level_max=maxHintLevel(s.hint_level_max,hint?HINT_LEVELS.MODEL_UNVERIFIED:HINT_LEVELS.REPAIR_GENERIC);save()},true));
if(phase==='COMPREHENSION')b.append(B('No lo entendí; vuelve al ejemplo',()=>{returnToFullSupport(goal,n.id);if(openDirect(goal,n.id,'COMPREHENSION',directQuestion(goal,n.id,'COMPREHENSION'),null,{trigger:'not_understood'}))return;s.mode='TEACH';save();render()},true));
}
function reportButton(box,goal,nodeId,kind,excerpt,onSent,itemId=''){let holder=E('div'),open=B('Esto está mal',()=>{open.disabled=true;let why=E('textarea');why.placeholder='Opcional: ¿qué está mal?';holder.append(why,B('Enviar reporte',async()=>{let sent=false;await task('Enviando reporte…',async()=>{let text=why.value.trim().slice(0,200);await api('/api/content/report',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:nodeId,kind,item_id:itemId,excerpt:String(excerpt||'').slice(0,600),note:text});goal.flagged_content=[...(goal.flagged_content||[]),{node_id:nodeId,kind,excerpt:String(excerpt||'').slice(0,200),note:text,at:Date.now()}].slice(-30);save();holder.replaceChildren(E('small','Reporte guardado. Gracias: se usará para revisar este contenido.'));sent=true});if(sent&&onSent)onSent()},true))},true);if(studyPut&&studyPut.report){studyPut.report(open,holder);return}box.append(open,holder)}
const SOURCES_VERSION='grounded_sources_v1',SOURCES_NOTICE='El texto se envía a Gemini (Google) para preparar tus lecciones. No pegues información confidencial de tu empresa sin permiso.';
function sourceScope(goal){return {profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id}}
async function fetchSources(goal){const res=await api('/api/sources/list',sourceScope(goal));const list=Array.isArray(res?.sources)?res.sources:[];if(store.goals.includes(goal)){goal.sources_count=list.length;save()}return list}
async function addSource(goal,input){const res=await api('/api/sources/add',{...sourceScope(goal),title:String(input?.title||'').trim(),source_date:String(input?.source_date||'').trim(),text:String(input?.text||'')});if(!res||!res.source||!res.source.source_id)throw policyError('INVALID_SOURCE','La respuesta de la fuente es inválida.');return res}
async function removeSource(goal,sourceId){await api('/api/sources/delete',{...sourceScope(goal),source_id:sourceId});return true}
// content_trust_v1: el contenido que salió sin la segunda revisión lo dice. Sin dato (contenido anterior) no se afirma nada.
const UNCHECKED_TEXT='Sin revisar: esto no pasó por la segunda revisión automática. Si algo no cuadra, compruébalo.',PARTIAL_TEXT='Revisado solo en parte: era demasiado largo para la revisión automática.',FLAGGED_TEXT='La revisión automática encontró dudas aquí. Compruébalo antes de confiar en la respuesta.';
function uncheckedNote(box,...checks){const c=checks.filter(x=>x&&typeof x==='object');const text=c.some(x=>x.doubt===true)?FLAGGED_TEXT:c.some(x=>x.checked===false)?UNCHECKED_TEXT:c.some(x=>x.checked==='partial')?PARTIAL_TEXT:'';if(!text)return null;const p=E('p',text);p.className='unchecked-note';box.append(p);return p}
// La pregunta que trae el mapa para un tema se revisó con su área. Si la duda no señala un tema concreto, vale para todos.
function nodeCheck(goal,id){const c=goalAreas(goal).find(a=>Array.isArray(a.node_ids)&&a.node_ids.includes(id))?.content_check;if(!c||typeof c!=='object')return null;const flagged=Array.isArray(c.flagged)?c.flagged:[];return {checked:c.checked,doubt:flagged.includes(id)||(Number(c.issues)>0&&!flagged.length)}}
function flaggedNote(box,goal,id,phase){if(phase==='DIAGNOSTIC')uncheckedNote(box,nodeCheck(goal,id))}
// Actividad guardada que sustituye a un repaso fallido: conserva la revisión de su lección o la de su área.
function savedCheck(goal,id,question){const l=goal.lessons?.[id];return l&&l.independent===question?l.content_check||null:nodeCheck(goal,id)}
function groundingBadge(box,lesson){
 uncheckedNote(box,lesson?.content_check,lesson?.steps_check);
 const gr=lesson&&lesson.grounding;if(!gr||typeof gr!=='object')return null;
 if(gr.status==='cited'&&Array.isArray(gr.citations)&&gr.citations.length){
  const seen=new Set(),names=[];for(const c of gr.citations){const key=c.source_id||c.title;if(seen.has(key))continue;seen.add(key);names.push(`${c.title}${c.source_date?' ('+c.source_date+')':''}`)}
  const wrap=E('div'),det=E('details');det.append(E('summary','Ver citas'),...gr.citations.map(c=>E('p',`«${c.quote}» — ${c.title}`)));wrap.append(E('p','Con fuente: '+names.join('; ')),det);box.append(wrap);return wrap
 }
 const p=E('p',gr.status==='uncited'?'Sin fuente en este punto':'Generado por el modelo: verifícalo');p.className='ai-note';box.append(p);return p
}
function regenerateWithSources(goal,n){const l=goal.lessons?.[n.id];if(!l)return false;delete goal.lessons[n.id];goal.session.mode='TEACH';save();render();note('Preparo otra versión de esta lección con tus fuentes.');return true}
function sourcesOffer(box,goal,n){
 const l=goal.lessons?.[n.id];if(!l||!(goal.sources_count>0))return null;const status=l.grounding?.status;if(status==='cited')return null;
 const b=B('Regenerar con mis fuentes',()=>regenerateWithSources(goal,n),true);box.append(b);return b
}
async function sourcesView(){
 const goal=g();if(!goal){page='home';render();return}
 app.replaceChildren();nav();const b=block('Fuentes · '+goal.goal);
 b.append(E('p','Pega texto de tus apuntes, normas o fichas técnicas. Las lecciones nuevas se apoyarán en él y citarán el fragmento. Solo texto pegado (sin PDF, fotos ni enlaces).'),E('small',SOURCES_NOTICE));
 const title=E('input'),date=E('input'),text=E('textarea');title.placeholder='Título (3 a 120 caracteres)';date.placeholder='Fecha de la fuente (opcional, AAAA-MM-DD)';text.placeholder='Pega aquí el texto (200 a 200 000 caracteres)';
 b.append(title,date,text,B('Añadir fuente',()=>task('Guardando la fuente…',async()=>{const res=await addSource(goal,{title:title.value,source_date:date.value,text:text.value});note(res.duplicate?'Esa fuente ya estaba guardada.':'Fuente guardada. Las lecciones ya preparadas no cambian: puedes regenerarlas desde cada lección.');render()})));
 const list=block('Fuentes de esta meta');let sources=[];
 try{sources=await fetchSources(goal)}catch(e){list.append(E('p','No se pudo leer la lista de fuentes: '+(e?.message||String(e))));return}
 if(!sources.length)list.append(E('p','Aún no hay fuentes.'));
 for(const x of sources){list.append(E('p',`${x.title}${x.source_date?' · '+x.source_date:''} · ${x.chars<1000?x.chars+' caracteres':Math.round(x.chars/1000)+' mil caracteres'}`),B('Borrar',()=>task('Borrando…',async()=>{if(!confirm('¿Borrar esta fuente?'))return;await removeSource(goal,x.source_id);render()}),true))}
}
function regenerateLesson(goal,n){delete goal.lessons[n.id];goal.session.mode='TEACH';save();render();note('Reporte guardado. Preparo otra versión de esta lección sin ese error.')}
const LESSON_STAGES=[['TEACH','Aprender'],['COMPREHENSION','Comprobar'],['GUIDED','Con apoyo'],['INDEPENDENT','Por tu cuenta'],['INTEGRATE','Aplicar']];
function lessonProgress(goal,nodeId){const mode=goal?.session?.mode,idx=LESSON_STAGES.findIndex(x=>x[0]===mode);if(idx<0){const label=HUMAN_LABELS[mode]||'Actividad';return {stages:[{id:mode||'OTHER',label,state:'current'}],current_label:label}}return {stages:LESSON_STAGES.map(([id,label],i)=>({id,label,state:i<idx?'done':i===idx?'current':'todo'})),current_label:LESSON_STAGES[idx][1]}}
function lessonProgressView(box,goal,n){const p=lessonProgress(goal,n?.id),wrap=E('div'),bar=E('div'),text=E('p'),label=E('span',(n?n.name+' · ':'')+p.current_label);text.append(label);wrap.className='lesson-progress';wrap.setAttribute?.('role','group');wrap.setAttribute?.('aria-label','Progreso de la lección');text.className='lesson-stage';bar.className='lesson-bar';for(const st of p.stages){const seg=E('span');seg.className='lesson-seg is-'+st.state;seg.title=st.label+': '+({done:'hecha',current:'ahora',todo:'pendiente'}[st.state]);bar.append(seg)}wrap.append(text,bar);box.stageEl=label;
 // Lote 1b2 (D5): el aviso «Generado por el modelo» sale de la línea y queda en «⋯»; aquí solo «IA» con texto completo accesible.
 const lesson=n&&goal&&goal.lessons?goal.lessons[n.id]:null;if(lesson&&lesson.grounding?.status!=='cited'){const ia=E('span','IA');ia.className='ai-mark';ia.setAttribute?.('aria-label','Generado por el modelo: verifícalo');ia.title='Generado por el modelo: verifícalo';text.append(ia);if(box.studyMenu)box.studyMenu.put(E('small','Generado por el modelo: verifícalo'))}
 box.append(wrap);return wrap}
function verdictInfo(status){const st=resultStatus(status);if(st==='CORRECT')return {cls:'good',head:'Correcto'};if(st==='PARTIAL')return {cls:'bad',head:'Casi: falta una parte'};if(LEARNING_FAILURE_STATUSES.has(st))return {cls:'bad',head:'No es correcto'};return {cls:'unknown',head:'Sin evaluar'}}
function verdictPanel(assessment){const info=verdictInfo(assessment?.status),panel=E('div'),head=E('p',info.head);panel.className='verdict '+info.cls;panel.setAttribute?.('role','status');head.className='verdict-head';panel.append(head,X('p',assessment.feedback));if(assessment.hint)panel.append(X('p',`Pista: ${assessment.hint}`));return panel}
