const DIRECT_VERSION='direct_teaching_v1',DIRECT_PHASES=new Set(['COMPREHENSION','GUIDED','INDEPENDENT','INTEGRATE','REVIEW']);
function directQuestion(goal,id,phase){let l=goal.lessons&&goal.lessons[id],q=phase==='COMPREHENSION'?l?.check:phase==='GUIDED'?l?.guided:phase==='INDEPENDENT'?l?.independent:phase==='INTEGRATE'?l?.integration:phase==='REVIEW'?(goal.reviews||[]).find(r=>r&&r.id===id)?.question:null;if(!q||typeof q!=='object'||!String(q.prompt||'').trim())return null;return {prompt:String(q.prompt),reference:String(q.reference||''),kind:String(q.kind||'')}}
function directWanted(event,result,phase){return Boolean(event&&event.result==='UNKNOWN'&&result&&result.error_type==='lack_of_exposure'&&DIRECT_PHASES.has(phase))}
const LADDER_VERSION='teaching_ladder_v1',LADDER_MAX=3,LADDER_STEP_MAX=2,LADDER_CAP_REASON='Llevas varios intentos en esta pregunta. Mejor vemos cómo se responde y la retomamos más adelante.';
function ladderMap(s){if(!s.ladder||typeof s.ladder!=='object'||Array.isArray(s.ladder))s.ladder={};return s.ladder}
function ladderKey(id,q){return id+'|'+q.prompt}
function ladderRung(goal,id,q){let e=ladderMap(goal.session)[ladderKey(id,q)];return e&&Number.isFinite(e.rung)?e.rung:0}
function ladderEntry(goal,id,q){let m=ladderMap(goal.session),k=ladderKey(id,q),e=m[k];if(!e||typeof e!=='object')e=m[k]={rung:0,avoid:[],via:null,model_shown:false};if(!Number.isFinite(e.rung))e.rung=0;if(!Array.isArray(e.avoid))e.avoid=[];return e}
function ladderMaxFor(phase){return DIRECT_PHASES.has(phase)?LADDER_MAX:LADDER_STEP_MAX}
function ladderHelp(goal,d){let s=goal.session;if(!DIRECT_PHASES.has(d.phase))return;let r=Number(d.rung)||1;if(d.status==='prereq')r=Math.min(r,2);s.hints=Math.max(Number(s.hints)||0,r);if(r>=3)s.hint_level_max=maxHintLevel(s.hint_level_max,HINT_LEVEL_MAX)}
function ladderLog(goal,id,rung,trigger){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'TEACHING_LADDER',node_id:id,rung,trigger,at:now()})}
function ladderReschedule(goal,d,e){if(!DIRECT_PHASES.has(d.phase)||d.phase==='REVIEW'||e.rescheduled)return false;e.rescheduled=true;schedule(goal,d.node_id,null,null);lapseReview(goal,d.node_id,now());return true}
const LADDER_SHOWN_CAP=300,ladderNorm=t=>String(t||'').toLowerCase().replace(/[^a-z0-9áéíóúüñ]+/g,' ').trim();
function ladderShownKey(id,prompt){return id+'|'+ladderNorm(prompt)}
function ladderShownLevel(goal,id,prompt){let m=goal&&goal.ladder_shown;if(!m||typeof m!=='object'||Array.isArray(m))return 0;let v=Number(m[ladderShownKey(id,prompt)]);return Number.isFinite(v)?Math.max(0,Math.min(LADDER_MAX,v)):0}
function ladderMarkShown(goal,id,prompt,level){if(!goal.ladder_shown||typeof goal.ladder_shown!=='object'||Array.isArray(goal.ladder_shown))goal.ladder_shown={};let m=goal.ladder_shown,k=ladderShownKey(id,prompt),prev=Number(m[k])||0;delete m[k];m[k]=Math.max(prev,level);let keys=Object.keys(m);while(keys.length>LADDER_SHOWN_CAP)delete m[keys.shift()]}
function ladderCommit(goal,d){let e=ladderEntry(goal,d.node_id,d.question),rung=Number(d.rung)||1;e.rung=Math.max(e.rung,rung);if(d.status==='prereq')e.via='prereq';ladderMarkShown(goal,d.node_id,d.question.prompt,d.status==='prereq'?Math.min(rung,2):rung);if(rung<3&&d.package&&Array.isArray(d.package.steps))e.avoid=[...e.avoid,...d.package.steps.map(x=>String(x.body||'').slice(0,450))].slice(-6);if(rung===3&&d.status==='ready'){e.via='answer';e.model_shown=true;ladderReschedule(goal,d,e);ladderRegenerate(goal,d)}ladderHelp(goal,d);ladderLog(goal,d.node_id,rung,d.trigger||'no_se')}
function ladderCan3b(goal,id,e,max=LADDER_MAX){if(max<LADDER_MAX||e.rung!==3||e.via!=='prereq'||e.model_shown)return false;let dep=prerequisite(goal,id);return !dep||dep===id}
function openDirect(goal,id,phase,q,attemptId,opts={}){let s=goal.session;if(topContext(goal)||!q||!String(q.prompt||'').trim())return false;
 let e=ladderEntry(goal,id,q),max=ladderMaxFor(phase),next=opts.jump3?3:Math.max(e.rung+1,opts.minRung||1),trigger=opts.trigger||'no_se',
 base={version:DIRECT_VERSION,node_id:id,phase,question_prompt:q.prompt,source_attempt_id:attemptId||null,stage:0,question:q,trigger,misconception:String(opts.misconception||'').slice(0,300),reason:opts.reason||null};
 if(e.rung>=max&&ladderCan3b(goal,id,e,max))next=3;
 if(next>max||(e.rung>=max&&!ladderCan3b(goal,id,e,max))){s.direct={...base,rung:max,status:'exhausted'};if(e.via==='prereq')ladderReschedule(goal,s.direct,e);save();render();return true}
 if(next===3){let dep=prerequisite(goal,id);if(dep&&dep!==id){s.direct={...base,rung:3,status:'prereq',dep};ladderCommit(goal,s.direct);save();render();return true}}
 s.direct_prompts=Array.isArray(s.direct_prompts)?s.direct_prompts:[];let key=id+'|'+q.prompt;if(!s.direct_prompts.includes(key))s.direct_prompts.push(key);
 s.direct={...base,rung:next,status:'pending',package:undefined,avoid:next===2?[...(Array.isArray(opts.avoid)?opts.avoid:[]),...e.avoid].map(x=>String(x).slice(0,450)).slice(-6):[]};
 if(next===1){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'DIRECT_TEACHING',node_id:id,phase,source_attempt_id:attemptId||null,at:now()})}
 save();render();return true}
function ladderAdvance(goal,trigger,opts={}){let d=goal.session.direct;if(!d||!d.question)return false;return openDirect(goal,d.node_id,d.phase,d.question,d.source_attempt_id,{trigger,...opts})}
function ladderCapOffer(goal,id,phase,event,result){if(!DIRECT_PHASES.has(phase)||topContext(goal))return false;if(!(isLearningFailure(event)||directWanted(event,result,phase)))return false;let q=directQuestion(goal,id,phase);if(!q)return false;if(ladderRung(goal,id,q)>=LADDER_MAX&&!ladderCan3b(goal,id,ladderEntry(goal,id,q)))return false;return openDirect(goal,id,phase,q,event.attempt_id,{trigger:'attempt_cap',jump3:true,reason:LADDER_CAP_REASON,misconception:event.result==='UNKNOWN'?'':result&&result.feedback})}
function ladderRegenerate(goal,d){let id=d.node_id;if(d.phase==='REVIEW'){let r=(goal.reviews||[]).find(x=>x&&x.id===id);if(r&&r.question&&r.question.prompt===d.question_prompt)r.question=null}else if(goal.lessons)delete goal.lessons[id]}
function ladderRelearn(goal,n){let d=goal.session.direct;if(d&&d.status==='ready'&&d.rung===3)ladderRegenerate(goal,d);goal.session.direct=null;startTeach(goal,n.id)}
function stepOtherWay(goal,n,step){let q={prompt:String(step.check.prompt),reference:'',kind:'explanation'};return openDirect(goal,n.id,'STEP',q,null,{trigger:'step_unresolved',minRung:2,avoid:[String(step.body||'').slice(0,450)]})}
// Lote 2 (reparación corta): el primer fallo de una idea en la visita abre la enseñanza directa (con su comprobación local);
// el segundo ofrece «Trabajarlo a fondo» o «Seguir y volver otro día». Un fallo de prerrequisito sigue el flujo existente.
const SHORT_REPAIR_PHASES=new Set(['COMPREHENSION','GUIDED','INDEPENDENT','INTEGRATE']);
function shortRepairApplies(phase,event){return Boolean(event)&&SHORT_REPAIR_PHASES.has(phase)&&event.error_type!=='prerequisite'}
// Lote 2b2 D: el segundo fallo de la misma idea en la visita cuenta, sea cual sea la etapa (clave: el tema).
function startShortRepair(goal,id,phase,answer,result,event){
 let s=goal.session;s.hints=Math.max(Number(s.hints)||0,1);s.short_fails=s.short_fails&&typeof s.short_fails==='object'?s.short_fails:{};let key=id,n=(Number(s.short_fails[key])||0)+1;s.short_fails[key]=n;
 s.short_offer={node_id:id,phase,offer:n>=2,answer:String(answer||'').slice(0,1800),result:{status:event.result,error_type:event.error_type||'none',feedback:String(result?.feedback||'').slice(0,600)},event:{attempt_id:event.attempt_id,activity_id:event.activity_id||null,node_id:id,result:event.result,error_type:event.error_type||'none',help_used:Number(event.help_used)||0}};
 if(n>=2){save();render();return true}
 let q=directQuestion(goal,id,phase);if(!q)return false;
 return openDirect(goal,id,phase,q,event.attempt_id,{trigger:'first_error',misconception:result?.feedback})
}
function shortOffer(b,goal){let x=goal.session.short_offer;b.append(E('h3','Esta idea te costó dos veces'),E('p','Podemos trabajarla a fondo, unos 5 minutos con explicación y práctica, o seguir y volver otro día.'),B('Trabajarlo a fondo (unos 5 minutos)',()=>{let o=goal.session.short_offer;if(!o){render();return}goal.session.short_offer=null;save();openIntervention(goal,o.node_id,o.phase,o.answer,o.result,o.event)}),B('Seguir y volver otro día',()=>{goal.session.short_offer=null;save();dailyTurn(goal,()=>continuePending(goal))},true));return x}
function startDirect(goal,id,phase,event){let q=directQuestion(goal,id,phase);if(!q)return false;return openDirect(goal,id,phase,q,event.attempt_id,{trigger:'no_se'})}
const STUCK_VERSION='stuck_exits_v1';
function abandonRepairEpisode(goal,episode,reason='La persona abandonó la reparación.'){return closeRepairEpisode(goal,episode,'ABANDONED',reason)}
function markStuck(goal,episode,kind='diagnosis'){let q=episode&&episode.parent_question,snap=episode&&episode.parent_context_snapshot||{},node=episode&&(episode.parent_node_id||snap.node);if(!q||!String(q.prompt||'').trim()||!node||topContext(goal))return false;goal.session.stuck={version:STUCK_VERSION,node_id:node,phase:snap.mode||goal.session.mode,question_prompt:String(q.prompt),question:{prompt:String(q.prompt),reference:String(q.reference||''),kind:String(q.kind||'')},kind,episode_id:episode.episode_id,source_attempt_id:episode.parent_attempt_id||null,at:now()};save();return true}
function stuckClose(goal,episode,reason,kind='diagnosis'){let closed=closeRepairEpisode(goal,episode,'PARTIAL',reason);markStuck(goal,episode,kind);return closed}
function stuckRespond(goal,accepted,otherWay=false){let s=goal.session,st=s.stuck;if(!st)return false;goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'STUCK_OFFER',node_id:st.node_id,episode_id:st.episode_id,accepted:Boolean(accepted),...(otherWay?{other_way:true}:{}),at:now()});s.stuck=null;if(accepted)return openDirect(goal,st.node_id,st.phase,st.question,st.source_attempt_id,otherWay?{trigger:'repair_partial',minRung:2}:{trigger:'repair_partial'});save();render();return true}
function stuckOffer(b,goal){let st=goal.session.stuck,box=E('div');box.append(X('p',st.kind==='repair'?'La reparación no terminó de resolver esto. ¿Te lo enseño paso a paso?':'El diagnóstico no encontró la causa. ¿Te lo enseño paso a paso?'),X('small','Sobre: '+st.question_prompt),B('Enséñamelo',()=>stuckRespond(goal,true)),B('Explícamelo de otra forma',()=>stuckRespond(goal,true,true),true),B('Ahora no',()=>stuckRespond(goal,false),true));b.append(box);return box}
function teachToCheck(goal,n,l){l.faded_requested=false;l.worked_requested=false;let s=goal.session;s.mode='COMPREHENSION';state(goal,n.id).level=Math.max(1,state(goal,n.id).level);save();extractLessonGraph(goal,n.id);render()}
function directValid(res){return Boolean(res&&res.schema_version===DIRECT_VERSION&&Array.isArray(res.needs)&&res.needs.length>=1&&res.needs.length<=3&&Array.isArray(res.steps)&&res.steps.length>=2&&res.steps.length<=4&&res.steps.every(x=>x&&String(x.body||'').trim())&&res.worked&&String(res.worked.prompt||'').trim()&&Array.isArray(res.worked.steps)&&res.worked.steps.length>=2&&res.worked.steps.length<=5&&res.check&&res.check.item_id&&Array.isArray(res.check.options))}
function ladderAnswerValid(res){return Boolean(res&&res.schema_version===DIRECT_VERSION&&res.rung===3&&String(res.model_answer||'').trim()&&Array.isArray(res.why)&&res.why.length>=2&&res.why.length<=4&&res.why.every(x=>typeof x==='string'&&x.trim()))}
async function fetchDirect(goal,n){let d=goal.session.direct,rung=Number(d.rung)||1;if(!d||d.package)return Boolean(d&&d.status==='ready');try{let payload={profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id,goal:goal.goal,name:n.name,question:d.question};if(rung>1){payload.rung=rung;if(rung===2)payload.avoid=(Array.isArray(d.avoid)?d.avoid:[]).map(x=>String(x).slice(0,450)).slice(-6);if(d.misconception)payload.misconception=String(d.misconception).slice(0,300)}let res=await api('/api/teach/direct',payload);if(goal!==g()||goal.session.direct!==d)return false;if(!(rung===3?ladderAnswerValid(res):directValid(res)&&(rung===1||res.rung===rung))){d.status='failed';save();return false}d.package=res;d.status='ready';ladderCommit(goal,d);save();return true}catch(e){if(goal===g()&&goal.session.direct===d){d.status='failed';save()}return false}}
function applyDirectCheck(goal,id,item,result,attemptId,selected,confidence){goal.events=Array.isArray(goal.events)?goal.events:[];if(goal.events.some(e=>e&&e.type==='DIRECT_CHECK'&&e.attempt_id===attemptId))return false;if(!result||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id||result.node_id!==id)throw policyError('INVALID_DIRECT_RESULT','La corrección no corresponde a la comprobación.');let conf=selected===null?null:normalizeLearnerConfidence(confidence);markReviewExposure(goal,id,now());goal.events.push({type:'DIRECT_CHECK',node_id:id,item_id:item.item_id,attempt_id:attemptId,status:result.status,learner_confidence:conf,at:now(),policy_version:DIRECT_VERSION});let cur=goal.session.direct;if(cur&&cur.node_id===id&&cur.package&&cur.package.check&&cur.package.check.item_id===item.item_id&&result.status==='MISCONCEPTION')cur.check_misconception=String(result.selected_misconception||'').slice(0,300);save();return true}
// Lote 2b (1): tras la explicación corta no vuelve la pregunta fallada; sigue con la etapa siguiente. Lo no demostrado queda
// pendiente (se comprueba con otra pregunta). Ayuda y evidencia no cambian: lo que venga después cuenta con ayuda.
const SHORT_NEXT_PHASE={COMPREHENSION:'GUIDED',GUIDED:'INDEPENDENT',INDEPENDENT:'INTEGRATE'};
// Lote 2f 10: tras un repaso fallado la explicación no vuelve a ese repaso: el botón dice «Seguir» (va al siguiente paso).
function returnLabel(d){if(d&&d.trigger==='first_error')return 'Seguir con el tema';if(d&&d.trigger==='review_failed')return 'Seguir';return 'Volver a la pregunta'}
function shortRepairNext(goal,d){let s=goal.session,next=SHORT_NEXT_PHASE[d.phase];s.direct=null;s.hints=Math.max(Number(s.hints)||0,1);
 if(next&&directQuestion(goal,d.node_id,next)){s.node=d.node_id;s.mode=next;s.target_dimension=null;save();render();return true}
 schedule(goal,d.node_id);s.node=null;s.mode='DIAGNOSTIC';s.target_dimension=null;save();page='dashboard';render();return true}
function directReturn(goal){let s=goal.session,d=s.direct;if(d&&d.trigger==='first_error'&&SHORT_REPAIR_PHASES.has(d.phase)){shortRepairNext(goal,d);return}s.direct=null;
// Lote 2f 10: tras la explicación de un repaso fallado, ese repaso ya está hecho: pasa al siguiente de hoy (o al cierre), sin repetirlo.
if(d&&d.trigger==='review_failed'){const cur=dailyToday(goal)?dailyCurrent(goal):null;if(cur&&cur.kind==='review'&&cur.node_id===d.node_id&&cur.status==='pending'){cur.status='done';dailyAdvance(goal.daily)}s.mode='DIAGNOSTIC';s.node=null;save();if(dailyToday(goal)){dailyNext(goal);return}page='dashboard';render();return}
if(!d||DIRECT_PHASES.has(d.phase))s.hints=Math.max(Number(s.hints)||0,Math.max(1,Math.min(2,Number(d&&d.rung)||1)));save();render()}
function directFull(goal,n){returnToFullSupport(goal,n.id);let d=goal.session.direct;if(d&&d.question&&ladderRung(goal,n.id,d.question)>=1)return openDirect(goal,n.id,d.phase,d.question,d.source_attempt_id,{trigger:'direct_full'});goal.session.direct=null;startTeach(goal,n.id)}
// Lote 2b4 4: «Seguir con otro tema» pasa por dailyTurn si hay sesión de hoy. Deja el tema pendiente (no lo reabre en modo aprender): si no hay otro tema, la sesión va al cierre.
// Lote 5b 4: si no queda otro tema pendiente, «Seguir con otro tema» cierra la sesión (no deja en Hoy «Sin temas siguientes»).
function otherTopicLeft(goal,id){const next=selectTutorAction(goal,now(),{reselect:true});return Boolean(next&&next.node_id&&next.node_id!==id)}
function directOther(goal){let d=goal.session.direct,id=d&&d.node_id||goal.session.node;if(d&&d.status==='ready'&&d.rung===3)ladderRegenerate(goal,d);goal.session.direct=null;if(!otherTopicLeft(goal,id)){continuePending(goal);page='session_close';save();render();return}dailyTurn(goal,()=>continuePending(goal))}
async function directTeachingView(b,goal,n){
 let s=goal.session,d=s.direct,rung=Number(d.rung)||1;b.append(E('h3',rung===2?'Te lo explico de otra forma':rung===3&&d.status==='prereq'?'Primero conviene: '+(goal.nodes.find(x=>x.id===d.dep)?.name||'un tema previo'):rung===3&&d.status!=='exhausted'?'Respuesta comentada':'Vamos a construirlo'),X('small','Tu pregunta: '+d.question_prompt));
 if(d.reason)b.append(X('p',d.reason));
 if(d.status==='exhausted'){b.append(E('p','Ya probamos varias formas de explicarlo. La pregunta queda para repasarla más adelante.'),B('Seguir con otro tema',()=>directOther(goal)));return}
 if(d.status==='prereq'){b.append(E('p','Este tema se apoya en uno que aún no está firme. Verlo primero suele destrabar esta pregunta.'),B('Ir a ese tema',()=>{s.direct=null;s.hints=0;s.hint_level_max=null;save();startTeach(goal,n.id)}),B('Seguir con otro tema',()=>directOther(goal),true));return}
 if(d.status==='pending'){let label=rung===2?'Preparando otra explicación…':rung===3?'Preparando la respuesta comentada…':'Preparando una explicación corta…';b.append(E('p',label));const at=viewKey();let ran=await task(label,async()=>{await fetchDirect(goal,n)});if(!ran){markViewPending(goal,n.id);b.append(E('p','Hay otra acción en curso; esta explicación se prepara en cuanto termine.'));return}if(goal===g()&&s.direct===d&&d.status==='pending'){d.status='failed';save()}if(goal===g()&&s.direct===d&&d.status==='failed')note(rung===1?'No pude preparar la explicación ahora.':'No pude preparar este apoyo ahora.',true);renderAt(at);return}
 if(d.status==='failed'||!d.package){b.append(E('p',rung===1?'No pude preparar la explicación ahora.':'No pude preparar este apoyo ahora.'));if(d.trigger==='first_error'&&s.short_offer&&s.short_offer.node_id===n.id){let o=s.short_offer;b.append(B('Trabajarlo a fondo (unos 5 minutos)',()=>{s.short_offer=null;s.direct=null;save();openIntervention(goal,o.node_id,o.phase,o.answer,o.result,o.event)}),B('Seguir y volver otro día',()=>{s.short_offer=null;s.direct=null;save();dailyTurn(goal,()=>continuePending(goal))},true),B('Reintentar',()=>{d.status='pending';d.package=undefined;save();render()},true));return}
 if(rung===1)b.append(B('Ver la lección completa',()=>directFull(goal,n)),B('Reintentar',()=>{d.status='pending';d.package=undefined;save();render()},true));else b.append(B('Reintentar',()=>{d.status='pending';d.package=undefined;save();render()}),B('Seguir con otro tema',()=>directOther(goal),true));return}
 let pk=d.package;uncheckedNote(b,pk.content_check);
 if(rung===3){if(!d.exposed){d.exposed=true;noteTeachingExposure(goal,n.id,now());save()}b.append(E('h3','La respuesta'),X('p',pk.model_answer),E('h3','Por qué'));pk.why.forEach((t,i)=>b.append(X('p',(i+1)+'. '+t)));b.append(E('small','Leer la respuesta es exposición, no dominio. Esta pregunta se repasará más adelante.'),B('Seguir con otro tema',()=>directOther(goal)),B('Ver la lección de nuevo',()=>ladderRelearn(goal,n),true));return}
 let stage=Math.max(0,Number(d.stage)||0),total=pk.steps.length,go=to=>{d.stage=to;save();render()};
 if(stage>=1&&!d.exposed){d.exposed=true;noteTeachingExposure(goal,n.id,now());save()}
 if(stage===0){b.append(E('h3','Lo que hace falta para responder'));pk.needs.forEach(x=>b.append(X('p','• '+x)));b.append(B('Empezar',()=>go(1)));return}
 if(stage<=total){b.append(E('h3','Paso '+stage+' de '+total),X('p',pk.steps[stage-1].body),B('Siguiente',()=>go(stage+1)));return}
 if(stage===total+1){b.append(E('h3','Un ejemplo parecido'),X('p',pk.worked.prompt));pk.worked.steps.forEach((t,i)=>b.append(X('p',(i+1)+'. '+t)));b.append(B('Siguiente',()=>go(total+2)));return}
 let lesson=goal.lessons&&goal.lessons[n.id];if(rung===2&&d.fade_open&&lesson&&lesson.worked&&typeof lesson.worked==='object'&&await workedStage(b,goal,n,lesson,true))return;if(rung===2&&d.fade_open&&lesson&&lesson.faded&&typeof lesson.faded==='object'&&await fadedStage(b,goal,n,lesson,true))return;
 let canClimb=ladderRung(goal,n.id,d.question)<ladderMaxFor(d.phase),other=()=>B('Explícamelo de otra forma',()=>ladderAdvance(goal,'check_failed',{misconception:d.check_misconception}),true),
  fade=()=>rung===2&&lesson&&((lesson.worked&&typeof lesson.worked==='object'&&!lesson.worked_done&&!lesson.worked_skipped)||(lesson.faded&&typeof lesson.faded==='object'&&!lesson.faded_done&&!lesson.faded_skipped))?[E('p','Si quieres, practica con un ejemplo con huecos antes de volver.'),B('Probar un ejemplo con huecos',()=>{d.fade_open=true;save();render()},true)]:[];
 b.append(E('h3','Comprueba una idea'),E('small','Es práctica con apoyo: no cuenta como dominio.'));
 let done=(goal.events||[]).find(e=>e&&e.type==='DIRECT_CHECK'&&e.item_id===pk.check.item_id);
 if(done){b.append(E('p',({CORRECT:'Acertaste la comprobación.',MISCONCEPTION:'La comprobación no coincidió.',UNKNOWN:'La comprobación quedó sin respuesta.'})[done.status]||''),...fade(),B(returnLabel(d),()=>directReturn(goal)));if(done.status==='MISCONCEPTION'&&canClimb)b.append(other())}
 else{const skip=B('Saltar la comprobación',()=>directReturn(goal),true);renderPlacementItem(b,goal,pk.check,{route:'/api/teach/direct/answer',apply:(g1,it,result,attemptId,selected,conf)=>applyDirectCheck(g1,n.id,it,result,attemptId,selected,conf),after:({result})=>{skip.remove?.();let box=E('div');box.append(...fade(),B(returnLabel(d),()=>directReturn(goal)));if(result&&result.status==='MISCONCEPTION'&&canClimb)box.append(other());return box}});b.append(skip)}
}
async function stepLessonView(b,goal,n,l){let st=stepState(goal,n.id),total=l.steps.length,more=()=>b.append(B('Ver la explicación completa',()=>{l.steps_skipped=true;goal.session.step=null;save();render()},true));groundingBadge(b,l);sourcesOffer(b,goal,n);if(st.stage==='done'||st.index>=total){if(workedAllowed(l)){if(await workedStage(b,goal,n,l))return}if(fadedAllowed(l)){if(await fadedStage(b,goal,n,l))return}let skipped=st.unresolved.length;b.append(E('h3','Terminamos las ideas de este tema'),E('p',skipped?`Hay ${skipped} idea(s) que aún no quedaron firmes. No pasa nada: las volveremos a comprobar al practicar.`:'Cada idea quedó comprobada. Ahora lo intentas por tu cuenta.'));if(skipped&&!topContext(goal))st.unresolved.slice(0,2).forEach(sid=>{let step=(l.steps||[]).find(x=>x&&x.step_id===sid);if(!step||!step.check||!String(step.check.prompt||'').trim()||ladderRung(goal,n.id,{prompt:String(step.check.prompt)})>=LADDER_STEP_MAX)return;b.append(X('small','Idea: '+richClip(step.check.prompt,160)),B('Explícame esto de otra forma',()=>stepOtherWay(goal,n,step),true))});b.append(B('Ahora lo intento',()=>finishStepLesson(goal,n.id)));return}
 let step=currentStep(goal,n.id);studyFocusActivity('step:'+n.id+':'+st.index+':'+st.stage+':'+(st.repair?'r':'p'),null);if(b.stageEl)b.stageEl.textContent=`${n.name} · ${lessonProgress(goal,n.id).current_label} · paso ${st.index+1} de ${total}${st.repair?' · otra forma de verlo':''}`;
 if(st.stage==='predict'){let guess=E('textarea'),conf=confidenceSelect(),sure=E('details');sure.className='think-aloud';sure.append(E('summary','¿Qué tan seguro estás?'),conf);guess.placeholder='Tu intuición, aunque no estés seguro.';b.append(X('h3',step.predict.prompt),guess,sure,B('Ver el paso',()=>{submitStepPrediction(goal,n.id,guess.value,conf.value);render()}),B('No sé; muéstramelo',()=>{submitStepPrediction(goal,n.id,'',null);render()},true));more();return}
 if(st.stage==='teach'){if(st.repair)b.append(X('p',st.repair.body));else b.append(E('small','Así se resuelve lo que anticipabas:'),X('p',step.resolution),X('p',step.body));b.append(B('Comprobar que quedó claro',()=>{openStepCheck(goal,n.id);render()}));more();return}
 if(st.stage==='check'){let item=activeStepCheck(goal,n.id);renderPlacementItem(b,goal,item,{route:'/api/lesson/step/answer',apply:(g1,it,result,attemptId,selected,conf,why)=>applyStepCheck(g1,n.id,it,result,attemptId,selected,conf,why)});return}
 if(st.stage==='repair'){const at=viewKey();let ok=false,ran=await task('Preparando otra forma de explicarlo…',async()=>{ok=await fetchStepRepair(goal,n,l)});if(!ran){markViewPending(goal,n.id);b.append(E('p','Hay otra acción en curso; la otra explicación llega en cuanto termine.'));return}if(ok){renderAt(at);return}b.append(E('p','No pude preparar otra explicación ahora.'),B('Reintentar',()=>render()),B('Seguir de todos modos',()=>{markStepUnresolved(goal,n.id,'repair_unavailable');render()},true));more()}}
const MIXED_VERSION='spaced_practice_v1',MIXED_MAX=4,MIXED_MIN=2,COMPOSE_MAX=3,REVIEW_FRAGILE_CONFIDENCE=50,REVIEW_COMMITTED_CONFIDENCE=70;
function nextReviewStep(step,pass,helpUsed=0,confidence=null){let cur=Math.max(0,Math.min(INTERVALS.length-1,Number.isInteger(step)?step:0)),c=normalizeLearnerConfidence(confidence);if(pass){if((Number(helpUsed)||0)>0)return cur;if(c!==null&&c<REVIEW_FRAGILE_CONFIDENCE)return cur;return Math.min(INTERVALS.length-1,cur+1)}if(c!==null&&c>=REVIEW_COMMITTED_CONFIDENCE)return 0;return Math.floor(cur/2)}
function lapseReview(goal,id,at){let r=(goal.reviews||[]).find(x=>x&&x.id===id);if(!r)return false;let ns=nextReviewStep(r.step,false,0,null),due=at+INTERVALS[ns]*DAY;if(ns>=r.step&&r.due<=due)return false;r.step=Math.min(r.step,ns);r.due=Math.min(r.due,due);return true}
// adaptive_schedule_v1: intervalo por tema, factor personal, crédito jerárquico (solo fechas) y tope diario. Ver docs/adaptive_schedule_v1.md.
const SCHEDULE_VERSION='adaptive_schedule_v1',SCHEDULE_DEFAULT_MAX_DAYS=180,SCHEDULE_MIN_NODE=2,SCHEDULE_MIN_PERSONAL=20,SCHEDULE_WINDOW=60,SCHEDULE_TARGET=0.875,SCHEDULE_FACTOR_MIN=0.6,SCHEDULE_FACTOR_MAX=1.6,SCHEDULE_STRETCH_MIN=0.5,SCHEDULE_STRETCH_MAX=2,CREDIT_FRACTION=0.5,CREDIT_MAX_DAYS=14,CREDIT_MAX_PER_CYCLE=2,CREDIT_PAST_DAYS=3,CREDIT_AHEAD_DAYS=7,SCHEDULE_RECOVERY=1.12,SCHEDULE_GROWTH_FLOOR=0.3,SCHEDULE_NODE_WINDOW=12,SCHEDULE_AGING_DAYS=14;
const schedClamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x)),schedRound2=x=>Math.round(x*100)/100,schedNum=x=>String(schedRound2(x)).replace('.',',');
function scheduleConfig(goal){let c=goal&&goal.schedule_config&&typeof goal.schedule_config==='object'?goal.schedule_config:{},int=(v,lo,hi,d)=>Number.isInteger(v)&&v>=lo&&v<=hi?v:d,target=(()=>{try{return dailyTarget()}catch(e){return DEFAULT_DAILY_TARGET}})();return {max_days:int(c.max_days,30,365,SCHEDULE_DEFAULT_MAX_DAYS),daily_cap:int(c.daily_cap,1,50,schedClamp(Math.round(target/2),3,10))}}
// Repasos válidos para el modelo: diferidos, sin ayuda, no UNKNOWN, no auditoría, vigentes tras correcciones, un intento una sola vez. `extra` permite incluir un evento aún no guardado.
function scheduleEntries(goal,extra=null){
 let list=(Array.isArray(goal?.events)?goal.events:[]).concat(extra?[extra]:[]).filter(e=>e&&typeof e==='object'&&e.type==='EVIDENCE'&&e.phase==='REVIEW'&&e.node_id&&!e.audit_only);
 let seen=new Set(),out=[];
 effectiveEvidence(list).forEach((e,i)=>{
  let st=resultStatus(e.result??e.status),id=typeof e.attempt_id==='string'&&e.attempt_id?e.attempt_id:null,at=Number(e.timestamp??e.at);
  if(st==='UNKNOWN'||!id||e.temporal_classification!=='DELAYED_RETRIEVAL_OBSERVED'||!Number.isFinite(at)||(Number(e.help_used)||0)>0||seen.has(id))return;
  seen.add(id);
  let sched=Number(e.due_at)-Number(e.last_exposure_at),delay=Number(e.delay_ms_from_last_exposure),L=Number.isFinite(sched)&&sched>0&&Number.isFinite(delay)&&delay>0?delay/sched:1;
  out.push({id,node_id:e.node_id,at,i,pass:st==='CORRECT',conf:normalizeLearnerConfidence(e.learner_confidence),late:schedClamp(L,0.5,2),delay_days:Number.isFinite(delay)?Math.round(delay/DAY):null,state:e.review_schedule_state||null})});
 return out.sort((a,b)=>a.at-b.at||a.i-b.i)
}
function scheduleNodeModel(entries){
 let stretch=1,diff=0.5,n=entries.length;
 for(const e of entries.slice(-SCHEDULE_NODE_WINDOW)){
  if(e.pass){if(e.conf!==null&&e.conf<REVIEW_FRAGILE_CONFIDENCE)continue;let g=1+0.1*Math.max(SCHEDULE_GROWTH_FLOOR,1-diff)*e.late;if(stretch<1)g=Math.max(g,SCHEDULE_RECOVERY);stretch*=g;diff=Math.max(0,diff-0.1)}
  else{stretch*=0.8;diff=Math.min(1,diff+0.2)}
  stretch=schedClamp(stretch,SCHEDULE_STRETCH_MIN,SCHEDULE_STRETCH_MAX)}
 return {n,active:n>=SCHEDULE_MIN_NODE,stretch:n>=SCHEDULE_MIN_NODE?Math.round(stretch*1000)/1000:1,difficulty:n?schedRound2(diff):null}
}
function schedulePersonal(goal,extra=null){
 let xs=scheduleEntries(goal,extra).filter(e=>e.state==='AT_DUE'||e.state==='AFTER_DUE').slice(-SCHEDULE_WINDOW),n=xs.length,c=xs.filter(e=>e.pass).length;
 if(n<SCHEDULE_MIN_PERSONAL)return {factor:1,n,correct:c,rate:n?c/n:null,active:false,needed:SCHEDULE_MIN_PERSONAL};
 let rate=c/n;return {factor:schedRound2(schedClamp(1+2*(rate-SCHEDULE_TARGET),SCHEDULE_FACTOR_MIN,SCHEDULE_FACTOR_MAX)),n,correct:c,rate,active:true,needed:SCHEDULE_MIN_PERSONAL}
}
function scheduleInterval(goal,id,step,extra=null){
 let cfg=scheduleConfig(goal),cur=Math.max(0,Math.min(INTERVALS.length-1,Number.isInteger(step)?step:0)),base=INTERVALS[cur],all=scheduleEntries(goal,extra),node=scheduleNodeModel(all.filter(e=>e.node_id===id)),pers=schedulePersonal(goal,extra);
 return {days:schedClamp(Math.round(base*node.stretch*pers.factor),1,cfg.max_days),base_days:base,stretch:node.stretch,difficulty:node.difficulty,node_reviews:node.n,personal_factor:pers.factor,personal_reviews:pers.n}
}
function scheduleReasonText(event,sched,step){
 let days=sched.days,delay=Number.isFinite(Number(event.delay_ms_from_last_exposure))?Math.round(Number(event.delay_ms_from_last_exposure)/DAY):null,res=event.result==='CORRECT',help=(Number(event.help_used)||0)>0,conf=normalizeLearnerConfidence(event.learner_confidence),extra=sched.personal_factor!==1?` (ajuste personal ×${schedNum(sched.personal_factor)})`:'';
 if(!res)return `Fallaste: el siguiente repaso baja a ${days} ${days===1?'día':'días'}${extra}.`;
 if(help)return `Acertaste con ayuda: no alarga; se repite en ${days} ${days===1?'día':'días'}${extra}.`;
 if(conf!==null&&conf<REVIEW_FRAGILE_CONFIDENCE)return `Acertaste con poca seguridad: mismo intervalo, ${days} ${days===1?'día':'días'}${extra}.`;
 return `Acertaste${event.temporal_classification==='DELAYED_RETRIEVAL_OBSERVED'&&delay!==null&&delay!==undefined?` tras ${delay} ${delay===1?'día':'días'}`:''} → ${days} ${days===1?'día':'días'}${extra}.`
}
// Fija la próxima fecha tras un repaso respondido (el evento ya está o se añade virtualmente) y deja la nota de motivo.
function scheduleAfterReview(goal,id,r,event){
 let sched=scheduleInterval(goal,id,r.step,event);r.due=event.timestamp+sched.days*DAY;r.deferrals=[];
 r.schedule_note={version:SCHEDULE_VERSION,attempt_id:event.attempt_id||null,due:r.due,interval_days:sched.days,base_days:sched.base_days,stretch:sched.stretch,personal_factor:sched.personal_factor,reason:scheduleReasonText(event,sched,r.step)};
 return sched
}
// Crédito implícito: SOLO retrasa la fecha de prerrequisitos directos de la misma meta. No toca evidencia, cobertura, peldaño ni historial.
function creditEligible(event){if(!event||event.result!=='CORRECT'||event.phase!=='REVIEW'||event.temporal_classification!=='DELAYED_RETRIEVAL_OBSERVED'||(Number(event.help_used)||0)>0||event.audit_only)return false;let conf=normalizeLearnerConfidence(event.learner_confidence);return conf===null||conf>=REVIEW_FRAGILE_CONFIDENCE}
function creditPrerequisites(goal,id,event){
 let applied=[];
 if(!creditEligible(event))return applied;
 let node=(goal.nodes||[]).find(n=>n&&n.id===id),ids=new Set((goal.nodes||[]).map(n=>n.id)),at=event.timestamp,cfg=scheduleConfig(goal);
 if(!node||!event.attempt_id||!Number.isFinite(at))return applied;
 goal.events=Array.isArray(goal.events)?goal.events:[];
 for(const pid of [...new Set(node.prerequisites||[])].sort()){
  if(pid===id||!ids.has(pid))continue;
  let p=(goal.reviews||[]).find(x=>x&&x.id===pid);if(!p||!Number.isFinite(p.due)||p.due<at-CREDIT_PAST_DAYS*DAY||p.due>at+CREDIT_AHEAD_DAYS*DAY)continue;
  p.deferrals=Array.isArray(p.deferrals)?p.deferrals:[];
  if(p.deferrals.some(d=>d&&d.source_attempt_id===event.attempt_id)||p.deferrals.length>=CREDIT_MAX_PER_CYCLE)continue;
  let from=p.deferrals.length?p.deferrals[0].from_due:p.due,ref=Number.isFinite(p.last_exposure_at)?p.last_exposure_at:Number.isFinite(p.scheduled_at)?p.scheduled_at:from-DAY,orig=Math.max(1,Math.round((from-ref)/DAY)),used=p.deferrals.reduce((s,d)=>s+(Number(d.days)||0),0),days=Math.min(CREDIT_MAX_DAYS,Math.floor(CREDIT_FRACTION*orig),orig-used);
  let newDue=Math.max(p.due,at)+days*DAY;if((newDue-ref)/DAY>cfg.max_days)days=Math.floor(cfg.max_days-(Math.max(p.due,at)-ref)/DAY);
  if(!(days>=1))continue;newDue=Math.max(p.due,at)+days*DAY;
  let name=node.name||id,rec={at,source_node_id:id,source_attempt_id:event.attempt_id,from_due:p.due,to_due:newDue,days,reason:`Aplazado ${days} ${days===1?'día':'días'} porque practicaste «${name}», que depende de este tema.`};
  p.deferrals.push(rec);p.due=newDue;
  goal.events.push({type:'REVIEW_DEFERRED',review_node_id:pid,source_node_id:id,source_attempt_id:event.attempt_id,from_due:rec.from_due,to_due:rec.to_due,days,at,policy_version:SCHEDULE_VERSION,creates_evidence:false});
  applied.push({...rec,review_node_id:pid})}
 return applied
}
// Una corrección manual que deja de ser un acierto válido revoca los aplazamientos que ese intento concedió.
function revokeDeferrals(goal,sourceAttempt,at=now()){
 let out=[];goal.events=Array.isArray(goal.events)?goal.events:[];
 for(const p of goal.reviews||[]){
  if(!p||!Array.isArray(p.deferrals))continue;
  let idx=p.deferrals.findIndex(d=>d&&d.source_attempt_id===sourceAttempt);if(idx<0)continue;
  let d=p.deferrals[idx],delta=d.to_due-d.from_due;p.deferrals.splice(idx,1);
  if(Number.isFinite(p.due)&&p.due>=d.to_due){p.due-=delta;for(const later of p.deferrals.slice(idx)){later.from_due-=delta;later.to_due-=delta}}
  goal.events.push({type:'REVIEW_DEFERRAL_REVOKED',review_node_id:p.id,source_node_id:d.source_node_id,source_attempt_id:sourceAttempt,from_due:d.from_due,to_due:d.to_due,days:d.days,at,policy_version:SCHEDULE_VERSION,creates_evidence:false});
  out.push(p.id)}
 return out
}
const TEMPORAL_COPY_FIELDS=['temporal_classification','temporal_policy_version','delay_ms_from_origin','delay_ms_from_last_exposure','last_exposure_at','due_at','review_schedule_state','exposure_before_response'];
function reviewCorrectionSync(goal,id,originalEvent,correctedEvent,originalAttempt){
 if(!originalEvent||!correctedEvent||originalEvent.phase!=='REVIEW')return;
 let entry=(goal.events||[]).find(x=>x&&x.type==='EVIDENCE'&&x.attempt_id===correctedEvent.attempt_id);
 for(const k of TEMPORAL_COPY_FIELDS)if(originalEvent[k]!==undefined){correctedEvent[k]=originalEvent[k];if(entry)entry[k]=originalEvent[k]}
 if(!creditEligible(entry||correctedEvent))revokeDeferrals(goal,originalAttempt);
 let r=(goal.reviews||[]).find(x=>x&&x.id===id);if(r&&r.schedule_note&&r.schedule_note.attempt_id===originalAttempt)delete r.schedule_note
}
function reviewOriginalDue(r){let d=Array.isArray(r?.deferrals)?r.deferrals:[],last=d.at(-1);return d.length&&last&&d[0]&&Number.isFinite(d[0].from_due)&&last.to_due===r.due?d[0].from_due:r?.due}
function studyFocus(goal){try{let s=goal.session||{};return s.node&&s.mode&&s.mode!=='DIAGNOSTIC'?s.node:(nextNode(goal)||{}).id||null}catch(e){return null}}
function reviewIntervalDays(r){let ref=Number.isFinite(r?.last_exposure_at)?r.last_exposure_at:Number.isFinite(r?.scheduled_at)?r.scheduled_at:null;return ref===null||!Number.isFinite(r?.due)?1:Math.max(1,(r.due-ref)/DAY)}
// Cola del día: nada se pierde ni se reescribe; solo se decide cuáles se ofrecen hoy.
function reviewQueue(goal,at=now(),opts={}){
 let cfg=scheduleConfig(goal),ids=new Set((goal.nodes||[]).map(n=>n.id)),due=(goal.reviews||[]).filter(r=>r&&ids.has(r.id)&&Number.isFinite(r.due)&&r.due<=at),
  day=dailyDate(at),done=new Set(effectiveEvidence((goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.phase==='REVIEW'&&!e.audit_only)).filter(e=>e.attempt_id&&resultStatus(e.result??e.status)!=='UNKNOWN'&&Number.isFinite(Number(e.timestamp))&&dailyDate(Number(e.timestamp))===day).map(e=>e.attempt_id)),
  remaining=Math.max(0,cfg.daily_cap-done.size),focusId=opts.focus!==undefined?opts.focus:studyFocus(goal),focusNode=focusId?(goal.nodes||[]).find(n=>n.id===focusId):null,boost=new Set(focusNode?focusNode.prerequisites||[]:[]),
  byDue=(a,b)=>a.due-b.due||String(a.id).localeCompare(String(b.id)),
  score=r=>(at-r.due)/(reviewIntervalDays(r)*DAY)+(at-r.due)/(SCHEDULE_AGING_DAYS*DAY),
  ordered=[...due].sort((a,b)=>boost.has(b.id)-boost.has(a.id)||score(b)-score(a)||byDue(a,b)),overflow=due.length>remaining,
  todayRs=overflow?ordered.slice(0,remaining).sort(byDue):[...due].sort(byDue),todaySet=new Set(todayRs.map(r=>r.id)),
  later=ordered.filter(r=>!todaySet.has(r.id)).map((r,i)=>({id:r.id,estimated_for:dailyDate(at+(1+Math.floor(i/Math.max(1,cfg.daily_cap)))*DAY)}));
 return {version:SCHEDULE_VERSION,cap:cfg.daily_cap,done_today:done.size,remaining,due_total:due.length,today:todayRs.map(r=>r.id),later,ordered:ordered.map(r=>r.id),offer:remaining>0?(overflow?ordered:todayRs).map(r=>r.id):[]}
}
function queueText(q){let n=q.due_total,m=q.today.length;if(!n)return 'No hay repasos vencidos.';return `${n} ${n===1?'repaso vencido':'repasos vencidos'}; hoy ${m===1?'va':'van'} ${m}`+(q.later.length?` (${q.later.length} ${q.later.length===1?'queda pendiente':'quedan pendientes'} para los días siguientes, según prioridad y sin fecha comprometida)`:'')+(q.done_today?` · ya hiciste ${q.done_today} hoy`:'')+'.'}
function personalText(p){return p.active?`Ajuste personal de repasos: ×${schedNum(p.factor)}, calculado con ${p.n} repasos vencidos (${Math.round(p.rate*100)} % de acierto; objetivo 85–90 %).`:`Ajuste personal de repasos: aún ninguno (×1), ${p.n} de ${p.needed} repasos vencidos necesarios.`}
function reviewReasonText(r){
 if(!r)return '';let last=Array.isArray(r.deferrals)&&r.deferrals.length?r.deferrals.at(-1):null;if(last&&last.reason&&last.to_due===r.due)return last.reason;
 let h=Array.isArray(r.history)?r.history.at(-1):null,n=r.schedule_note&&typeof r.schedule_note==='object'?r.schedule_note:null;if(n&&h&&n.attempt_id&&n.attempt_id===h.attempt_id&&n.reason&&n.due===r.due)return n.reason;
 return h?`Repaso programado según tu escalera (${Math.round(reviewIntervalDays(r))} días).`:'Primer repaso: poco después de aprenderlo.'
}
function upcomingReviews(goal,at=now(),limit=5){let names=new Map((goal.nodes||[]).map(n=>[n.id,n.name||n.id]));return (goal.reviews||[]).filter(r=>r&&names.has(r.id)&&Number.isFinite(r.due)&&r.due>at).sort((a,b)=>a.due-b.due||String(a.id).localeCompare(String(b.id))).slice(0,limit).map(r=>({id:r.id,name:names.get(r.id),due:r.due,reason:reviewReasonText(r)}))}
function scheduleSummary(goal,at=now()){let q=reviewQueue(goal,at);return {version:SCHEDULE_VERSION,personal:schedulePersonal(goal),due_total:q.due_total,today:q.today.length,later:q.later.length,cap:q.cap}}
function schedulePanel(box,goal){
 let q=reviewQueue(goal,now(),{focus:goal.session&&goal.session.mode!=='DIAGNOSTIC'?goal.session.node:null}),panel=E('section');panel.className='schedule-panel';panel.setAttribute?.('aria-label','Calendario de repasos');
 panel.append(E('p',queueText(q)),E('p',personalText(schedulePersonal(goal))));
 let up=upcomingReviews(goal);if(up.length){let list=E('ul');list.className='schedule-list';for(let u of up){let li=E('li');li.append(X('strong',u.name),X('span',' · '+new Date(u.due).toLocaleDateString('es-MX')+' · '+u.reason));list.append(li)}panel.append(list)}
 box.append(panel)
}
function mixedCandidates(goal,at=now(),confusable=null){let seen=new Set(),pool=[];for(let n of goal.nodes){let r=(goal.reviews||[]).find(x=>x&&x.id===n.id),exposed=lastExposure(goal,n.id)>0;if(!exposed||!(r||verified(goal,n.id)))continue;if(seen.has(n.id))continue;seen.add(n.id);pool.push({id:n.id,due:r&&r.due<=at?r.due:null,exposure:lastExposure(goal,n.id)})}pool.sort((a,b)=>(confusable?(confusable.has(a.id)?0:1)-(confusable.has(b.id)?0:1):0)||(a.due===null)-(b.due===null)||(a.due??0)-(b.due??0)||a.exposure-b.exposure||String(a.id).localeCompare(String(b.id)));return pool.slice(0,MIXED_MAX).map(x=>x.id)}
