// transfer_probe_v1 (L2b): la transferencia se acredita solo con un sondeo escrito, determinista y emitido por el servidor,
// en otro contexto. El cliente solo registra lo emitido; el tope y la reutilización también los cuenta el servidor.
const TRANSFER_VERSION='transfer_probe_v1',TRANSFER_PER_NODE_LIMIT=4,TRANSFER_VALVE_MS=7*DAY;
const TRANSFER_UNAVAILABLE_NOTE='Este tema aún no tiene un problema escrito que se pueda corregir sin el modelo. La transferencia queda pendiente y puedes seguir con la ruta.';
const TRANSFER_BLOCK_TEXT=Object.freeze({TRANSFER_BUSY:'Termina la actividad en curso antes de comprobar la transferencia.',TRANSFER_NOT_DUE:'La transferencia se comprueba cuando el tema ya está confirmado otro día.',TRANSFER_TODAY:'Ya hiciste un sondeo de transferencia de este tema hoy. Puedes intentarlo mañana.',TRANSFER_COOLING:'Fallaste el último sondeo de transferencia. Vuelve a estudiar el tema o espera 24 horas.',TRANSFER_LIMIT:'Este tema ya tiene 4 sondeos de transferencia. Vuelve a estudiarlo para volver a comprobarlo.'});
// Único predicado de sondeo acreditado: versión transfer_probe_v1 y corrección determinista.
function transferProbeEvent(e){return Boolean(e&&e.transfer_probe_version===TRANSFER_VERSION&&e.evaluator_trust==='deterministic')}
function transferIssued(goal,nodeId){return (goal.events||[]).filter(e=>e&&e.type==='TRANSFER_PROBE_ISSUED'&&e.node_id===nodeId)}
function transferUnavailableEvents(goal,nodeId){return (goal.events||[]).filter(e=>e&&e.type==='TRANSFER_UNAVAILABLE'&&e.node_id===nodeId)}
function transferResetAt(goal,nodeId){return Math.max(0,...(goal.events||[]).filter(e=>e&&e.type==='TEACHING_EXPOSURE'&&e.node_id===nodeId).map(e=>Number(e.at??e.timestamp)||0))}
// Motivo por el que no se puede emitir un sondeo ahora (null si se puede). Orden fijo: primero lo que bloquea la actividad.
function transferBlock(goal,nodeId,at=now()){
 if((goal.production&&goal.production.status!=='done')||goal.mixed||goal.beto||goal.challenge||(goal.contextStack||[]).length)return 'TRANSFER_BUSY';
 const c=(goal.coverage||[]).find(x=>x&&x.id===nodeId),transferDim=c?(c.dimensions||[]).find(d=>d&&d.id==='transfer'):null;
 if(!c||!transferDim)return 'TRANSFER_NOT_DUE';
 const events=goal.events||[],r=deriveCoverage(c,{events}),others=(c.dimensions||[]).filter(d=>d&&d.id!=='transfer'&&d.required!==false);
 if(r.delayed!=='confirmed'||others.some(d=>!sufficient(d,{events}))||sufficient(transferDim,{events}))return 'TRANSFER_NOT_DUE';
 const reset=transferResetAt(goal,nodeId),issued=transferIssued(goal,nodeId).map(e=>Number(e.at)||0);
 if(issued.some(t=>dailyDate(t)===dailyDate(at)))return 'TRANSFER_TODAY';
 const failures=events.filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===nodeId&&e.transfer_probe_version===TRANSFER_VERSION&&['MISCONCEPTION','PARTIAL'].includes(resultStatus(e.result??e.status))).map(e=>Number(e.timestamp??e.at)||0).filter(t=>t>reset);
 if(failures.length&&at-Math.max(...failures)<DAY)return 'TRANSFER_COOLING';
 if(issued.filter(t=>t>reset).length>=TRANSFER_PER_NODE_LIMIT&&issued.length&&at-Math.max(...issued)<TRANSFER_VALVE_MS)return 'TRANSFER_LIMIT';
 return null
}
function startTransferProbe(goal,nodeId,opts={}){
 const block=transferBlock(goal,nodeId,now());
 if(block)throw policyError(block,TRANSFER_BLOCK_TEXT[block]||'No se puede comprobar la transferencia ahora.');
 if(opts.retry===true){const last=transferUnavailableEvents(goal,nodeId).at(-1);if(!last||last.retry_used===true)throw policyError('TRANSFER_UNAVAILABLE_RETRY_USED','Ya usaste el reintento de este tema.')}
 goal.production={version:PROD_VERSION,id:newId('prod'),node_id:nodeId,kind:null,item:null,status:'active',result:null,unavailable:false,purpose:'transfer',retry:opts.retry===true};
 save();return goal.production
}
// Sondeo emitido por el servidor. Banda standard forzada en el cliente; sin ancla. Se registra una vez por elemento emitido.
async function fetchTransferProbe(goal){
 const p=goal.production;if(!p||p.purpose!=='transfer')return false;
 const n=(goal.nodes||[]).find(x=>x.id===p.node_id);if(!n)return false;
 p.unavailable=false;
 let res;
 try{res=await api('/api/practice/transfer',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id})}
 catch(e){
  if(String(e&&e.message||'').includes('TRANSFER_UNAVAILABLE')){recordTransferUnavailable(goal,p.node_id,{retryUsed:p.retry===true,at:now()});p.unavailable=true;save();return false}
  throw e
 }
 if(goal.production!==p)return false;
 const steps=Array.isArray(res?.steps)?res.steps.filter(x=>x&&x.id&&String(x.text||'').trim()):[];
 if(res&&res.item_id&&res.node_id===p.node_id&&res.transfer_probe_version===TRANSFER_VERSION&&(res.kind==='numeric'||res.kind==='ordering')&&String(res.prompt||'').trim()&&(res.kind==='numeric'||steps.length>=4)){
  p.kind=res.kind;p.content_check=res.content_check||null;
  p.item={item_id:res.item_id,kind:res.kind,expected_unit:res.kind==='numeric'?String(res.expected_unit||'').slice(0,16):null,difficulty_band:'standard',difficulty_reason:'Sondeo de transferencia: dificultad estándar.',prompt:richClip(res.prompt,800),steps:res.kind==='ordering'?steps.map(x=>({id:String(x.id),text:String(x.text).slice(0,200)})):null,context_family:String(res.context_family||'').slice(0,40)};
  if(!transferIssued(goal,p.node_id).some(e=>e.item_id===res.item_id))goal.events.push({type:'TRANSFER_PROBE_ISSUED',node_id:p.node_id,item_id:res.item_id,context_family:p.item.context_family,at:now(),policy_version:TRANSFER_VERSION});
  save();return true
 }
 p.unavailable=true;return false
}
// Un registro por intento no disponible; el reintento fallido queda registrado una sola vez (retry_used true).
function recordTransferUnavailable(goal,nodeId,opts={}){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 const last=transferUnavailableEvents(goal,nodeId).at(-1);
 if(last&&(opts.retryUsed!==true||last.retry_used===true))return last;
 const ev={type:'TRANSFER_UNAVAILABLE',node_id:nodeId,retry_used:opts.retryUsed===true,at:opts.at??now(),policy_version:TRANSFER_VERSION};goal.events.push(ev);return ev
}
// Temas que solo fallan la transferencia con la regla anterior (novedad de integración) y ahora quedan por sondear.
function transferImpact(goal){
 const events=goal.events||[];
 return (goal.coverage||[]).filter(c=>deriveCoverage(c,{legacyTransfer:true,events}).mastered&&!deriveCoverage(c,{events}).mastered).map(c=>impactRow(goal,c,{events}))
}
// Oferta visible de transferencia (D5): si el tema no admite un sondeo escrito, queda pendiente y se puede seguir con la ruta.
function transferOffer(goal,nodeId){
 const c=(goal.coverage||[]).find(x=>x&&x.id===nodeId),transferDim=c?(c.dimensions||[]).find(d=>d&&d.id==='transfer'):null;
 if(!transferDim||sufficient(transferDim,{events:goal.events||[]}))return null;
 const h=E('div');h.className='transfer-offer';h.setAttribute?.('role','group');
 const un=transferUnavailableEvents(goal,nodeId).at(-1);
 // Solo hay línea si el sondeo es ofrecible, está topado o no hay práctica escrita posible; en los demás casos el tema no la muestra.
 if(un){
  h.append(E('small','Transferencia pendiente: no hay una práctica escrita posible para este tema.'),E('p',TRANSFER_UNAVAILABLE_NOTE));
  if(un.retry_used!==true)h.append(B('Intentar de nuevo',()=>{startTransferProbe(goal,nodeId,{retry:true});page='session';render()},true));
  h.append(transferContinueButton(goal,nodeId));
  return h
 }
 const block=transferBlock(goal,nodeId,now());
 if(block&&block!=='TRANSFER_LIMIT')return null;
 h.append(E('small','Transferencia: comprobar con un problema nuevo en otro contexto.'));
 if(block){h.append(E('small',TRANSFER_BLOCK_TEXT[block]));return h}
 h.append(B('Comprobar transferencia',()=>{startTransferProbe(goal,nodeId);page='session';render()},true));
 return h
}
// Salida visible: deja constancia de que la transferencia queda pendiente, una sola vez por tema. No es evidencia.
function transferContinueButton(goal,nodeId){
 return B('Seguir con la ruta',()=>{if(!(goal.events||[]).some(e=>e&&e.type==='CURRICULUM_CONTINUED'&&e.node_id===nodeId&&e.source==='TRANSFER_PENDING')){goal.events.push({type:'CURRICULUM_CONTINUED',node_id:nodeId,pending_dimensions:['transfer'],at:now(),policy_version:TRANSFER_VERSION,source:'TRANSFER_PENDING'})}save();render()},true)
}
function milestoneUnaidedText(n){return n===0?'Aún sin aciertos por tu cuenta en esta visita':n===1?'1 acierto sin ayuda en esta visita':n+' aciertos sin ayuda en esta visita'}
function anchorOffer(goal,nodeId){if(goal.mixed||goal.beto||goal.challenge||goal.production||(goal.contextStack||[]).length)return null;if(anchorCooling(goal,nodeId))return null;let missing=anchorNeed(goal,nodeId),attemptId=missing||anchorSuggest(goal,nodeId);if(!attemptId)return null;let unavailable=anchorUnavailableEvent(goal,nodeId);if(unavailable&&unavailable.retry_used===true){let note=E('div');note.append(E('small',ANCHOR_UNAVAILABLE_NOTE));return note}let h=E('div');h.append(...(missing?[E('p','Falta una respuesta escrita comprobada')]:[]),B(unavailable?'Intentar de nuevo':'Resuelve un problema escrito',()=>{startProduction(goal,{node_id:nodeId,purpose:'anchor',source_attempt_id:attemptId,retry:Boolean(unavailable)});page='session';save();render()}),E('small',CONFIRM_NOTE),E('small','Si fallas, cuenta como contradicción y el tema vuelve a repaso.'));return h}
function attemptDisposition(goal,attemptId,activity,nodeId){if(!attemptId)return 'new';let events=Array.isArray(goal?.events)?goal.events:[],prior=events.find(x=>x&&x.type==='EVIDENCE'&&x.attempt_id===attemptId);if(!prior)return 'new';let sameNode=!prior.node_id||!nodeId||prior.node_id===nodeId,sameActivity=!prior.activity_id||!activity?.activity_id||prior.activity_id===activity.activity_id;return sameNode&&sameActivity?'duplicate':'collision'}
function wasAttemptApplied(goal,attemptId,activity=null,nodeId=null){return attemptDisposition(goal,attemptId,activity,nodeId)!=='new'}
function reviewTemporalData(review,event,help=0){
 let at=event?.timestamp,invalidTemporal=review?.temporal_invalid===true||['origin_at','last_exposure_at','scheduled_at','presented_at','answered_at'].some(key=>review&&review[key]!==undefined&&review[key]!==null&&!finitePastTimestamp(review[key],at)),origin=!invalidTemporal&&finitePastTimestamp(review?.origin_at,at)?review.origin_at:null,last=!invalidTemporal&&review&&Object.prototype.hasOwnProperty.call(review,'last_exposure_at')?(finitePastTimestamp(review.last_exposure_at,at)?review.last_exposure_at:null):origin,reference=invalidTemporal?null:(last??origin),elapsedOrigin=origin===null?null:at-origin,elapsedLast=reference===null?null:at-reference,helpExposed=help>0||review?.exposure_before_response===true,classification=helpExposed||reference===null||elapsedLast<0?'DELAY_UNVERIFIABLE':elapsedLast<MIN_DELAY_MS?'PRACTICE_IMMEDIATE':'DELAYED_RETRIEVAL_OBSERVED',due=reviewOriginalDue(review),scheduleState=typeof due==='number'&&Number.isFinite(due)?at<due?'BEFORE_DUE':at===due?'AT_DUE':'AFTER_DUE':'UNKNOWN';return {temporal_classification:classification,temporal_policy_version:review?.temporal_policy_version||TEMPORAL_POLICY_VERSION,origin_attempt_id:review?.origin_attempt_id||null,origin_at:origin,last_exposure_at:last,scheduled_at:review?.scheduled_at??null,due_at:typeof due==='number'&&Number.isFinite(due)?due:null,presented_at:review?.presented_at??null,answered_at:at,delay_ms_from_origin:elapsedOrigin,delay_ms_from_last_exposure:elapsedLast,review_schedule_state:scheduleState,exposure_before_response:helpExposed}
}
