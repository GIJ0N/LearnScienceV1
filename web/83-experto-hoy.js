// expert_today_v1: el caso práctico y la misión entran solos en la sesión de hoy cuando un área va avanzada
// (docs/expert_today_v1.md). Solo decide CUÁNDO; cada actividad conserva su contrato y su evidencia.
const EXPERT_TODAY_VERSION='expert_today_v1',AREA_READY_SHARE=.7,AREA_READY_MIN=3,CASE_EVERY_DAYS=3,CASE_LATE_DAYS=5,CASE_SNOOZE_DAYS=3,MISSION_EVERY_DAYS=7,MISSION_LATE_DAYS=10;
// Áreas abiertas con al menos 3 temas; una meta sin áreas cuenta como una sola.
function expertAreas(goal){const areas=goalAreas(goal);const list=areas.length?areas.filter(a=>a.status==='expanded'):[{id:'meta',name:goal.goal,node_ids:(goal.nodes||[]).map(n=>n.id)}];const real=new Set((goal.nodes||[]).map(n=>n.id));return list.map(a=>({id:a.id,name:a.name,node_ids:(a.node_ids||[]).filter(id=>real.has(id))})).filter(a=>a.node_ids.length>=AREA_READY_MIN)}
// Tema avanzado: con evidencia suficiente, ubicado por el diagnóstico, o dejado «por confirmar» con su última respuesta propia acertada.
// «Seguir con otro tema» sin haber acertado no cuenta.
function topicAdvanced(goal,id){if(settled(goal,id)||placementSkipped(goal,id))return true;if(!curriculumContinued(goal,id))return false;const last=(goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&e.evidence_role==='learning'&&e.audit_only!==true&&resultStatus(e.result??e.status)!=='UNKNOWN').at(-1);return Boolean(last)&&resultStatus(last.result??last.status)==='CORRECT'}
function areaShare(goal,area){return area.node_ids.filter(id=>topicAdvanced(goal,id)).length/area.node_ids.length}
function readyAreas(goal){return expertAreas(goal).filter(a=>areaShare(goal,a)>=AREA_READY_SHARE)}
// Temas del caso de un área: los suyos con respuestas propias; si no llegan a 3, se completan con otros de la meta.
function casePickFor(goal,area){const ids=caseEvidencedNodes(goal),own=ids.filter(id=>area.node_ids.includes(id));if(own.length<2||ids.length<CASE_MIN_TOPICS)return [];return (own.length>=CASE_MIN_TOPICS?own:[...own,...ids.filter(id=>!own.includes(id))]).slice(0,own.length>=CASE_MIN_TOPICS?CASE_PICK_MAX:CASE_MIN_TOPICS)}
// Un área ya tuvo su caso si se lo programó Hoy y ya no está en curso, o si otro caso cerrado integró 2 o más de sus temas.
function areaHadCase(goal,area){const active=(goal.cases||[]).find(c=>c&&c.status==='ACTIVE')?.case_id;return (goal.area_cases||[]).some(x=>x&&x.area_id===area.id&&x.case_id!==active&&(goal.cases||[]).some(c=>c&&c.case_id===x.case_id))||(goal.cases||[]).some(c=>c&&c.status!=='ACTIVE'&&(c.node_ids||[]).filter(id=>area.node_ids.includes(id)).length>=2)}
function caseAreaNext(goal){return readyAreas(goal).find(a=>!areaHadCase(goal,a)&&casePickFor(goal,a).length>=CASE_MIN_TOPICS)||null}
function lastExpertEventAt(goal,test){return (goal.events||[]).reduce((m,e)=>e&&test(e)?Math.max(m,Number(e.timestamp??e.at)||0):m,0)}
// Ofrecer cuenta como turno aunque no se responda: saltarlo o salir no deja a la persona sin temas nuevos.
function expertOffered(goal,kind){return Number(goal.expert_offered?.[kind])||0}
function expertPlanned(goal,plan,at){const b=plan.find(x=>x.kind==='case_stage'||x.kind==='mission');if(b)goal.expert_offered={...(goal.expert_offered||{}),[b.kind]:at}}
function caseLastStage(goal){return Math.max(expertOffered(goal,'case_stage'),lastExpertEventAt(goal,e=>e.type==='EXPERT_STAGE_DONE'),lastExpertEventAt(goal,e=>e.type==='EVIDENCE'&&e.case_id))}
function missionLast(goal){return Math.max(expertOffered(goal,'mission'),lastExpertEventAt(goal,e=>e.type==='MISSION_SKIPPED'),...(goal.missions||[]).map(r=>Number(r?.created_at)||0))}
function daysApart(from,at){return from?dailyDayNumber(at)-dailyDayNumber(from):Infinity}
// Desde cuándo espera: permite que, con repasos todos los días, el caso y la misión no queden fuera para siempre.
function expertTouch(goal,at=now()){if(!goal.expert_since&&((goal.cases||[]).some(c=>c&&c.status==='ACTIVE')||readyAreas(goal).length))goal.expert_since=at}
function caseTurn(goal,at=now(),opts={}){
 if(Number(goal.expert_snooze)>at)return null;
 const last=caseLastStage(goal),every=opts.intensive?1:CASE_EVERY_DAYS;if(daysApart(last,at)<every)return null;
 const active=(goal.cases||[]).find(c=>c&&c.status==='ACTIVE'),area=active?null:caseAreaNext(goal);if(!active&&!area)return null;
 if(active&&!(goal.area_cases||[]).some(x=>x&&x.case_id===active.case_id)&&!readyAreas(goal).length)return null;// un caso pedido en «Más» no desplaza la ruta antes de tiempo
 return {kind:'case_stage',case_id:active?active.case_id:null,area_id:area?area.id:null,status:'pending',late:daysApart(last||Number(goal.expert_since)||at,at)>=CASE_LATE_DAYS}
}
// Tema de la misión: de un área avanzada, con aciertos propios, sin misión previa si es posible y el más reciente.
function missionAreaTopic(goal){const ids=new Set(readyAreas(goal).flatMap(a=>a.node_ids)),used=new Set((goal.missions||[]).map(r=>r&&r.node_id)),own=caseEvidencedNodes(goal).filter(id=>ids.has(id)&&topicAdvanced(goal,id));return own.find(id=>!used.has(id))||own[0]||null}
function missionTurn(goal,at=now()){
 const node_id=missionAreaTopic(goal);if(!node_id||missionOpen(goal,at))return null;
 const last=missionLast(goal);if(daysApart(last,at)<MISSION_EVERY_DAYS)return null;
 return {kind:'mission',node_id,status:'pending',late:daysApart(last||Number(goal.expert_since)||at,at)>=MISSION_LATE_DAYS}
}
// Qué ocupa el hueco de hoy. Con dos repasos vencidos solo entra si ya lleva días esperando (y entonces queda un repaso).
function expertSlot(goal,at,due,opts={}){
 const clean=({late,...b})=>b,fits=x=>x&&(due<=1||x.late);
 const m=missionTurn(goal,at);if(m?.late)return clean(m);// la que lleva 10 días esperando va primero
 const c=opts.lowQuota?null:caseTurn(goal,at,opts);if(fits(c))return clean(c);
 if(fits(m)&&(opts.intensive||dailyDayNumber(at)%2===1))return clean(m);// los días pares son de práctica variada
 return null
}
// ----- Dentro de la sesión -----
function expertToday(goal,kind){const b=goal&&dailyToday(goal)?dailyCurrent(goal):null;return b&&b.kind===kind&&b.status==='pending'?b:null}
// El caso no puede seguir hoy (o la persona lo deja para otro día): la sesión continúa con el tema de la ruta.
function expertToLearn(goal){const d=dailyToday(goal),b=dailyCurrent(goal);if(!d||!b){save();page='dashboard';render();return true}if(b.did)expertStageDone(goal,b);b.status='skipped';
 // El repaso que se apartó para hacerle sitio vuelve.
 const had=new Set(d.plan.filter(x=>x.kind==='review').map(x=>x.node_id)),back=d.intensive?[]:dailyDueReviews(goal).filter(r=>!had.has(r.id)).slice(0,Math.max(0,DAILY_MAX_REVIEWS-had.size));if(back.length){d.plan.splice(d.index+1,0,...back.map(r=>({kind:'review',node_id:r.id,status:'pending'})));d.extra_due=Math.max(0,(Number(d.extra_due)||0)-back.length)}
 if(!d.plan.slice(d.index+1).some(x=>x.kind==='learn'))d.plan.push({kind:'learn',status:'pending'});dailyAdvance(d);save();return dailyNext(goal)}
// «Más → Caso práctico» abre tus casos aunque hoy toque una etapa; un caso activo se sigue como la etapa de hoy.
let caseBrowse=null;
function caseOpenAll(goal){caseBrowse=goal.id;page='case';render()}
function caseTodayRun(goal,b){
 caseBrowse=null;if(b.case_id&&caseUI.view&&caseUI.view.case_id!==b.case_id)caseReset(goal);
 const area=b.area_id?expertAreas(goal).find(a=>a.id===b.area_id):null,active=caseActiveEntry(goal);
 if(!active&&!b.case_id&&!(area&&casePickFor(goal,area).length>=CASE_MIN_TOPICS))return expertToLearn(goal);
 b.started_at=b.started_at||now();save();page='case';render();return true
}
function caseTodaySnooze(goal){goal.expert_snooze=now()+CASE_SNOOZE_DAYS*DAY;goal.events.push({type:'EXPERT_STAGE_SNOOZED',at:now(),creates_evidence:false,policy_version:EXPERT_TODAY_VERSION});return expertToLearn(goal)}
function expertStageDone(goal,b){goal.events.push({type:'EXPERT_STAGE_DONE',case_id:b.case_id||null,at:now(),creates_evidence:false,policy_version:EXPERT_TODAY_VERSION})}
function caseTodayFinish(goal,b){expertStageDone(goal,b);dailyMark(goal,'case_stage');save();return dailyNext(goal)}
// Pantalla del caso cuando es el bloque de hoy. Devuelve false si no lo es: se pinta la pantalla de siempre.
function caseTodayScreen(box,goal,view){
 const b=expertToday(goal,'case_stage');if(!b||(caseBrowse===goal.id&&view?.status!=='ACTIVE'))return false;
 const mine=view&&(view.status==='ACTIVE'||view.case_id===b.case_id)?view:null;
 const later=()=>B('Hoy no; seguir con la ruta',()=>caseTodaySnooze(goal),true);
 if(!mine&&b.case_id){box.append(E('p','Este caso ya no está disponible.'),B('Seguir con la ruta',()=>expertToLearn(goal)),B('Ver mis casos prácticos',()=>caseOpenAll(goal),true));return true}
 if(!mine){
  const area=expertAreas(goal).find(a=>a.id===b.area_id),pick=area?casePickFor(goal,area):[];
  if(pick.length<CASE_MIN_TOPICS){box.append(E('p','Este caso ya no está disponible.'),B('Seguir con la ruta',()=>expertToLearn(goal)));return true}
  box.append(X('h3','Ya puedes usar junto lo de «'+area.name+'»'),E('p','Es un caso con varias decisiones. Hoy respondes solo la primera, con tus palabras; las demás, otros días.'),X('p','Integra: '+pick.map(id=>goal.nodes.find(n=>n.id===id)?.name||id).join(', ')+'.'));
  box.append(B('Empezar el caso',()=>task('Preparando tu caso…',async()=>{const at=screenKey(),made=await caseStart(goal,pick).catch(async e=>{if(!/CASE_ACTIVE/.test(e?.message||''))throw e;const v=await caseRefresh(goal);if(v?.status!=='ACTIVE')throw e;return v});/* se creó antes y la respuesta se perdió */goal.area_cases=[...(goal.area_cases||[]),{area_id:area.id,case_id:made.case_id,at:now()}];b.case_id=made.case_id;b.from=0;save();renderAt(at)})),later());return true
 }
 const count=mine.stages_done.length;if(b.case_id!==mine.case_id||!Number.isInteger(b.from)){b.case_id=mine.case_id;b.from=count;save()}
 if(count>b.from){
  for(const s of mine.stages_done.slice(b.from))caseStageBlock(box,s,true);
  if(mine.status==='ACTIVE')box.append(E('p',`Etapa ${count} de ${mine.stage_count} lista. Tu caso queda guardado y seguimos otro día.`),B('Listo con el caso por hoy',()=>caseTodayFinish(goal,b)),B('Hacer otra etapa ahora',()=>{b.from=count;b.did=true;save();render()},true));
  else{box.append(E('h3',mine.status==='FINISHED'?'Terminaste el caso ✓':'El caso quedó cerrado'));for(const line of caseSummaryLines(mine,goal))box.append(E('p',line));box.append(B('Seguir',()=>caseTodayFinish(goal,b)),E('small','En Más → Caso práctico puedes ver la respuesta modelo y pedir la opinión de un mentor.'))}
  return true
 }
 if(mine.status!=='ACTIVE'){box.append(E('p','Este caso quedó cerrado: '+CASE_STATUS_LABEL[mine.status].toLowerCase()+'.'),B('Seguir con la ruta',()=>expertToLearn(goal)));return true}
 caseActiveScreen(box,goal,mine);box.append(b.did?B('Listo con el caso por hoy',()=>caseTodayFinish(goal,b),true):later());return true
}
function missionBlockDone(goal,b){const since=Number(b.started_at)||Infinity;return (goal.missions||[]).some(r=>r&&Math.max(Number(r.created_at)||0,Number(r.predicted_at)||0,Number(r.verdict_at)||0)>=since&&(r.status!=='open'||(r.predicted!==null&&r.predicted!==undefined)))||(goal.events||[]).some(e=>e&&e.type==='MISSION_SKIPPED'&&Number(e.at)>=since)}
function missionTodayRun(goal,b){const open=missionOpen(goal);if(open&&missionResumeStep(open)!=='predict')return false;b.started_at=b.started_at||now();save();missionGoto(goal,open?'predict':missionPlace(goal)?'offer':'place',open?open.id:null);return true}
// Única salida de las pantallas de misión: si era el bloque de hoy y ya se respondió, sigue la sesión; si no, Hoy.
function missionExit(goal){const b=expertToday(goal,'mission');if(b&&missionBlockDone(goal,b)){dailySync(goal);save();return dailyNext(goal)}missionUI=null;page='dashboard';render();return true}
// Línea de Hoy en un día de caso.
function expertHoyLine(goal,reviews,at=now()){
 const d=dailyToday(goal,at);let b=null;
 if(d)b=d.plan.find(x=>x.kind==='case_stage'&&x.status==='pending')||null;
 else if(!(goal.contextStack||[]).length&&!hoyInProgress(goal)){const due=dailyDueReviews(goal,at).length,low=briefInfo[goal.id]?.calls_left;if(caseReviewDue(goal,at)[0]&&due<=1)return '';b=expertSlot(goal,at,Math.min(due,DAILY_MAX_REVIEWS),{lowQuota:Number.isFinite(low)&&low<=DAILY_QUOTA_MARGIN})}
 if(!b||b.kind!=='case_stage')return '';
 const active=(goal.cases||[]).find(c=>c&&c.status==='ACTIVE'),area=expertAreas(goal).find(a=>a.id===b.area_id),what=active?`una etapa de tu caso «${active.title}»`:area?`un caso para usar junto lo de «${area.name}»`:'';
 return what?(reviews?'Hoy: un repaso y ':'Hoy: ')+what:''
}
