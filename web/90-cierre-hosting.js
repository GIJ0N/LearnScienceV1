// topic_closure_v1 BEGIN
const TOPIC_CLOSURE_VERSION='topic_closure_v1',CLOSURE_MAX_IDEAS=7,CLOSURE_MIN_IDEAS=2,CLOSURE_LESSON_STEP_IDEAS=5,CLOSURE_EXPLANATION_SENTENCES=3,CLOSURE_MAX_CHAINS=3,CLOSURE_TEXT_MAX=600;
const CLOSURE_SOURCES=Object.freeze(['path','map','review_milestone','delayed_confirmed']),CLOSURE_REPASO_TEXT='Tienes un repaso pendiente de este tema. Recordar sin mirar es lo que lo fija; después verás el resumen.';
const CLOSURE_NOTE='Resumen automático de lo que se enseñó. No cambia tu progreso ni cuenta como práctica.';
let closure=null,closurePage=null;
const closureCache=new WeakMap();
function setClosureForTests(value){closure=value||null;return closure}
function setMilestoneForTests(value){milestone=value||null;return milestone}
function lastEvidenceEvent(goal){return (Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&e.type==='EVIDENCE').pop()||null}
// Solo tras un acierto (CORRECT) el cierre puede aparecer; cualquier otro resultado no abre nada.
function closureFromPractice(goal,id,kind,event){if(!goal||!id||!event||!event.attempt_id||event.result!=='CORRECT')return null;dailyLearnEnd(goal,'closed');closure={goal_id:goal.id,node_id:id,kind,last_attempt_id:event.attempt_id,closure_id:newId('closure')};return closure}
function closureActive(goal){if(!closure||!goal||closure.goal_id!==goal.id||!closure.last_attempt_id)return false;const last=lastEvidenceEvent(goal);return Boolean(last&&last.attempt_id===closure.last_attempt_id)}
function closureAvailable(goal,id){return Boolean((goal&&goal.lessons&&goal.lessons[id])||(goal&&goal.graph&&goal.graph.extracted&&goal.graph.extracted[id]))}
function topicClosureBlock(goal,id){
 if(!goal||!id)return null;
 if(awaitingDelayed(goal,id))return CLOSURE_REPASO_TEXT;
 const r=(Array.isArray(goal.reviews)?goal.reviews:[]).find(x=>x&&x.id===id);
 if(r&&Number.isFinite(r.due)&&r.due-now()<DAY)return CLOSURE_REPASO_TEXT;
 const s=goal.session||{};
 if(s.node===id&&['REVIEW','CONFIRMATION','TRANSFER_CHECK'].includes(s.mode))return CLOSURE_REPASO_TEXT;
 // Aproximación: un sondeo de transferencia emitido sin respuesta posterior también bloquea.
 const issued=transferIssued(goal,id);
 if(issued.length){const last=Math.max(...issued.map(e=>Number(e.at)||0));if(!(goal.events||[]).some(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&Number(e.timestamp??e.at)>last))return CLOSURE_REPASO_TEXT}
 return null;
}
function closureSentences(text){const s=String(text==null?'':text).replace(/\s+/g,' ').trim(),out=[];let cur='',math=false;for(let i=0;i<s.length;i++){const c=s[i];cur+=c;if(c==='$')math=!math;else if(!math&&(c==='.'||c==='!'||c==='?')&&(i+1>=s.length||s[i+1]===' ')){out.push(cur.trim());cur=''}}if(cur.trim())out.push(cur.trim());return out.filter(Boolean)}
function closureLessonIdeas(lesson){
 if(!lesson||typeof lesson!=='object')return [];
 const steps=Array.isArray(lesson.steps)?lesson.steps:[];
 const fromSteps=steps.map(x=>closureSentences(x&&(x.resolution||x.body))[0]||null).filter(Boolean).slice(0,CLOSURE_LESSON_STEP_IDEAS);
 const base=fromSteps.length?fromSteps:closureSentences(lesson.explanation).slice(0,CLOSURE_EXPLANATION_SENTENCES);
 return base.map((text,i)=>({text,number:i+1,prop_id:null,lesson_ref:null}));
}
function closureGraphIdeas(goal,nodeId,payload){
 const props=payload.propositions.filter(p=>p&&typeof p.prop_id==='string'&&typeof p.statement==='string'&&p.statement.trim());
 const byId=new Map(props.map(p=>[p.prop_id,p]));
 const chainsIn=(Array.isArray(payload.chains)?payload.chains:[]).filter(c=>c&&c.node_id===nodeId&&Array.isArray(c.premises)&&c.premises.length>=2&&c.premises.length<=3&&typeof c.conclusion==='string');
 const inChains=new Set(chainsIn.flatMap(c=>[...c.premises,c.conclusion]));
 const topic=[...new Map(props.filter(p=>(Array.isArray(p.node_ids)&&p.node_ids.includes(nodeId))||inChains.has(p.prop_id)).map(p=>[p.prop_id,p])).values()];
 const ref=goal?.graph?.extracted?.[nodeId]||null;
 const conclusions=new Set(chainsIn.map(c=>c.conclusion)),premises=new Set(chainsIn.flatMap(c=>c.premises));
 const inRef=p=>ref&&Array.isArray(p.lesson_refs)&&p.lesson_refs.includes(ref)?0:1;
 const role=p=>conclusions.has(p.prop_id)?0:premises.has(p.prop_id)?1:2;
 const shown=topic.map((p,i)=>({p,i})).sort((a,b)=>inRef(a.p)-inRef(b.p)||role(a.p)-role(b.p)||a.i-b.i).map(x=>x.p).slice(0,CLOSURE_MAX_IDEAS);
 if(shown.length<CLOSURE_MIN_IDEAS)return null;
 const numberOf=new Map(shown.map((p,i)=>[p.prop_id,i+1]));
 const goalNodes=new Set((goal.nodes||[]).map(n=>n.id));
 const ideas=shown.map((p,i)=>({prop_id:p.prop_id,text:p.statement.trim(),number:i+1,lesson_ref:ref&&Array.isArray(p.lesson_refs)&&p.lesson_refs.includes(ref)?ref:(Array.isArray(p.lesson_refs)?p.lesson_refs[0]||null:null)}));
 const chains=chainsIn.filter(c=>[...c.premises,c.conclusion].every(x=>numberOf.has(x))).slice(0,CLOSURE_MAX_CHAINS).map((c,k)=>({chain_id:String(c.chain_id||k),premises:c.premises.map(x=>numberOf.get(x)),conclusion:numberOf.get(c.conclusion),premise_texts:c.premises.map(x=>byId.get(x).statement.trim()),conclusion_text:byId.get(c.conclusion).statement.trim()}));
 const shared=shown.map(p=>({prop_id:p.prop_id,text:p.statement.trim(),number:numberOf.get(p.prop_id),nodes:[...new Set(Array.isArray(p.node_ids)?p.node_ids:[])].filter(x=>x!==nodeId&&goalNodes.has(x))})).filter(s=>s.nodes.length);
 return {source:'graph',ideas,chains,shared};
}
// Función pura: fuente grafo (si hay al menos dos ideas del tema), si no lección; si no hay nada, «none».
function closureIdeas(goal,nodeId,payload,lesson){
 const graph=payload&&typeof payload==='object'&&Array.isArray(payload.propositions)?closureGraphIdeas(goal,nodeId,payload):null;
 if(graph)return graph;
 const ideas=closureLessonIdeas(lesson);
 if(ideas.length)return {source:'lesson',ideas,chains:[],shared:[]};
 return {source:'none',ideas:[],chains:[],shared:[]};
}
function fetchClosureGraph(goal,nodeId){
 let perGoal=closureCache.get(goal);if(!perGoal){perGoal=new Map();closureCache.set(goal,perGoal)}
 if(perGoal.has(nodeId))return Promise.resolve(perGoal.get(nodeId));
 return api('/api/graph/get',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:nodeId}).then(res=>{const ok=res&&Array.isArray(res.propositions)?res:null;perGoal.set(nodeId,ok);return ok}).catch(()=>{perGoal.set(nodeId,null);return null});
}
function joinNames(list){if(list.length<=1)return list.join('');return list.slice(0,-1).join(', ')+' y '+list[list.length-1]}
function closureLinks(goal,nodeId,out){
 const d=E('details');d.className='closure-links';d.append(E('summary','Conexiones'));
 const names=id=>(goal.nodes.find(n=>n.id===id)||{}).name||id;
 const node=goal.nodes.find(n=>n.id===nodeId)||{};
 const chains=out.chains||[];
 chains.forEach(c=>{const nums=c.premises.map(String);const sentence=c.premises.length===2?nums.join(' y '):nums.slice(0,-1).join(', ')+' y '+nums[nums.length-1];
  const box=E('div');box.className='closure-chain';box.append(E('p','Juntas, las ideas '+sentence+' llevan a la '+c.conclusion));
  c.premise_texts.forEach(t=>box.append(X('div',t)));box.append(E('span','↓'));box.append(X('div',c.conclusion_text));d.append(box)});
 const prereq=(Array.isArray(node.prerequisites)?node.prerequisites:[]).filter(id=>goal.nodes.some(n=>n.id===id));
 if(prereq.length)d.append(E('p','Se apoya en: '+joinNames(prereq.map(names))));
 const unlocks=goal.nodes.filter(n=>Array.isArray(n.prerequisites)&&n.prerequisites.includes(nodeId)).map(n=>n.name||n.id);
 if(unlocks.length)d.append(E('p','Te prepara para: '+joinNames(unlocks)));
 (out.shared||[]).forEach(s=>d.append(E('p','La idea '+s.number+' también aparece en «'+s.nodes.map(names).join(', ')+'»')));
 return d;
}
function closureBody(goal,nodeId,payload,lesson){
 const out=closureIdeas(goal,nodeId,payload,lesson),wrap=E('div');
 if(out.source==='none'){wrap.append(E('p','No hay un resumen guardado de este tema.'));return wrap}
 const ol=E('ol');ol.className='closure-ideas';out.ideas.forEach(i=>ol.append(X('li',i.text)));wrap.append(ol);
 if(out.source==='lesson'&&lesson&&lesson.common_error)wrap.append(X('p','Error habitual: '+String(lesson.common_error)));
 wrap.append(closureLinks(goal,nodeId,out),E('small',CLOSURE_NOTE));
 return wrap;
}
function saveTopicExplanation(goal,id,text,closureId,source){
 const t=String(text==null?'':text).trim().slice(0,CLOSURE_TEXT_MAX);
 if(!t||!goal)return false;
 goal.events=Array.isArray(goal.events)?goal.events:[];
 goal.events.push({version:TOPIC_CLOSURE_VERSION,type:'TOPIC_SELF_EXPLANATION',node_id:id,closure_id:String(closureId||''),source:source==='reopen'?'reopen':'closure',text:t,at:now(),creates_evidence:false});
 save();return true;
}
function explainBox(goal,id,ctx){
 const owner=goal.profile_id||activeProfile?.profile_id,ex=E('details'),field=E('textarea'),msg=E('p'),btn=B('Guardar mi explicación',()=>{const text=field.value.trim();if(!text){msg.textContent='Escribe una explicación antes de guardar.';return}saveTopicExplanation(goal,id,text,ctx.closure_id,ctx.explain_source||'closure');draftClear(owner,'closure:'+id);field.disabled=true;btn.disabled=true;msg.textContent='Guardada. Compárala con las ideas de arriba: ¿te faltó alguna?'},true);
 ex.className='closure-explain';ex.append(E('summary','Explícalo con tus palabras'));field.placeholder='Escribe con tus palabras qué explica este tema.';bindDraft(field,owner,'closure:'+id);
 ex.append(field,btn,msg);return ex;
}
function closureCard(goal,id,ctx){
 const lesson=goal.lessons?.[id],n=goal.nodes.find(x=>x.id===id),sec=E('section');
 sec.className='closure';sec.append(X('h3','Ideas clave de «'+(n?.name||'este tema')+'»'));
 const body=E('div');sec.append(body);
 const cached=closureCache.get(goal)?.get(id);
 if(cached!==undefined){body.append(closureBody(goal,id,cached,lesson))}
 else{body.append(E('p','Cargando las ideas…'));fetchClosureGraph(goal,id).then(payload=>{body.replaceChildren(closureBody(goal,id,payload,lesson))}).catch(()=>{})}
 sec.append(explainBox(goal,id,ctx));
 return sec;
}
function milestonePanel(m){const panel=E('section');panel.className='milestone';panel.setAttribute?.('role','status');panel.append(E('h3',m.review?'Repaso hecho':m.awaiting_delayed?'Por confirmar otro día':m.supported?'Completado con apoyo':'Tema completado'),X('p',m.name),E('p',m.awaiting_delayed?'Lo resolviste hoy. Para darlo por aprendido falta acertarlo por tu cuenta otro día; te pondremos un repaso corto.':milestoneUnaidedText(m.unaided)),E('p',m.next_review?'Próximo repaso: '+new Date(m.next_review).toLocaleDateString('es-MX'):'Próximo repaso: aún sin fecha'),...(m.next_reason?[E('small',m.next_reason)]:[]));return panel}
function topicClosureScreen(box,goal){
 const active=closureActive(goal),m=milestoneActive(goal)?milestone:null;
 if(m)box.append(milestonePanel(m));
 if(active)box.append(closureCard(goal,closure.node_id,{closure_id:closure.closure_id,source:closure.kind,explain_source:'closure'}));
 else if(m&&m.node_id&&closureAvailable(goal,m.node_id)&&!topicClosureBlock(goal,m.node_id))box.append(B('Ideas clave del tema',()=>openTopicClosure(goal,m.node_id,'review_milestone','session'),true));
 box.append(B('Seguir',()=>{milestone=null;closure=null;dailyTurn(goal,()=>render())}));
}
// Reabrir: no escribe nada al pintar; el evento TOPIC_CLOSURE_OPENED solo se guarda al abrir el resumen.
function openTopicClosure(goal,id,source,back='session'){
 if(!goal||!id||!CLOSURE_SOURCES.includes(source))return false;
 if(!topicClosureBlock(goal,id)){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({version:TOPIC_CLOSURE_VERSION,type:'TOPIC_CLOSURE_OPENED',node_id:id,source,at:now(),creates_evidence:false});save()}
 closurePage={goal_id:goal.id,node_id:id,back:['session','plan','dashboard'].includes(back)?back:'session',source,closure_id:newId('closure')};
 page='closure';render();return true;
}
function topicClosurePage(){
 const cp=closurePage,goal=cp?store.goals.find(x=>x&&x.id===cp.goal_id):null;
 if(!goal){closurePage=null;page='home';render();return}
 app.replaceChildren();nav();
 const box=block(goal.goal),back=()=>{page=cp.back||'session';closurePage=null;render()};
 box.append(B('Volver',back,true));
 const blocked=topicClosureBlock(goal,cp.node_id);
 if(blocked){box.append(E('p',blocked));return}
 box.append(closureCard(goal,cp.node_id,{closure_id:cp.closure_id,source:cp.source,explain_source:'reopen'}));
}
// topic_closure_v1 END
const RESTORABLE_PAGES=new Set(['session','dashboard','camino','mas','plan','expert','learning','criteria','report','sources','case','mentor']);
let renderedPage=null;
function render(){studyPut=null;setStudyMode(false);try{document?.body?.classList?.toggle('intro-on',page==='profiles')}catch{};if(renderedPage!==page){renderedPage=page;try{globalThis.scrollTo?.(0,0)}catch{}}else keepStudyScroll();scheduleWayOut();if(!persistenceDirty)note('');try{if(activeProfile?.profile_id)localStorage.setItem('ruta.page.'+activeProfile.profile_id,RESTORABLE_PAGES.has(page)?page:'home')}catch{}if(page==='profiles')profilesView();else if(page==='home')home();else if(page==='learning')learningView();else if(page==='preferences')preferencesView();else if(page==='dashboard')dashboard();else if(page==='camino')caminoView();else if(page==='mas')masView();else if(page==='expert')expertView();else if(page==='report')reportView();else if(page==='sources')sourcesView();else if(page==='plan')planView();else if(page==='case')caseViewPage();else if(page==='mentor')mentorView();else if(page==='criteria')criterionView();else if(page==='closure')topicClosurePage();else if(page==='session_close')sessionClosePage();else if(page==='mision')missionPage();else if(page==='caso_rapido')caseQuickView();else if(page==='rapida')briefPage();else if(page==='bitacora')bitacoraView();else if(page==='bitacora_form')bitacoraFormView();else if(page==='bitacora_view')bitacoraDetailView();else if(page==='bitacora_review')caseReviewView();else if(page==='sistema')sysModelView();else if(page==='idiomas')langView();else if(page==='motor')motorPracticeView();else if(page==='codigo')codeView();else if(g()?.session?.mode==='CONTEXT'){let box=studyBlock(g()),why=E('details');why.className='why';why.append(E('summary','Por qué esta actividad'));tutorExplanation(why,g());box.studyMenu.put(why);contextScreen(box,g(),why)}else session()}
function setClockForTests(fn){clock=typeof fn==='function'?fn:()=>Date.now();return clock}
function setStoreForTests(value){store=value;page='session';return store}
function setProfileForTests(value,currentRevision=1){activeProfile=value;revision=currentRevision;return activeProfile}
function resolveInitialNavigation(){
 let goal=store&&Array.isArray(store.goals)?store.goals.find(x=>x&&x.id===store.active):null;
 if(!goal||goal.session?.mode!=='CONTEXT')return {page:'home',context:'none'};
 let stack=Array.isArray(goal.contextStack)?goal.contextStack:[],top=stack[stack.length-1],episode=top?.episode_id&&Array.isArray(goal.repairEpisodes)?goal.repairEpisodes.find(x=>x&&x.episode_id===top.episode_id):null;
 let activeStatuses=new Set(['OPEN','DIAGNOSING','REPAIRING','PARENT_RETEST','TRANSFER_CHECK']),valid=Boolean(top&&top.context_id&&top.episode_id&&episode&&!episode.closed_at&&activeStatuses.has(episode.status)&&(!top.status||['ACTIVE','PAUSED','RETURNING'].includes(top.status)));
 return {page:'session',context:valid?'active':'recover'}
}
// hosting_ready_v1: inicio de sesión opcional (solo botón de salida), recordatorios por calendario suscribible y aviso al abrir. Nada de esto es evidencia ni cuenta para la racha.
let authInfo=null,reminderNoticeDismissed=false,reminderLink=null;
async function loadAuthInfo(){try{const r=await fetch('/api/auth/status');authInfo=r&&r.ok?await r.json():null}catch(e){authInfo=null}return authInfo}
function authActive(){return Boolean(authInfo&&authInfo.auth==='required')}
function setPageForTests(value){page=value}
function getStoreForTests(){return store}
function setAuthForTests(value){authInfo=value;reminderNoticeDismissed=false;reminderLink=null}
async function logoutAll(){if(!confirm('Se cerrarán TODAS las sesiones abiertas, también en tus otros dispositivos. ¿Continuar?'))return;try{await flushSave()}catch(e){}try{await api('/api/logout/all',{})}catch(e){}globalThis.location?.reload?.()}
async function logout(){try{await flushSave()}catch(e){}try{await api('/api/logout',{})}catch(e){}globalThis.location?.reload?.()}
function reminderNoticeInfo(at=now()){try{if(!activeProfile||reminderNoticeDismissed||page!=='home')return null;const goal=g();if(!goal||!Array.isArray(goal.reviews)||!goal.reviews.length)return null;const q=reviewQueue(goal,at);if(!q.due_total)return null;const start=localDayStart(at);if(studyAnswers(store,start,localDayAfter(start))>0)return null;return {due:q.due_total}}catch(e){return null}}
function reminderNotice(){const info=reminderNoticeInfo();if(!info)return false;const bar=E('div');bar.className='reminder-notice';bar.setAttribute?.('role','status');bar.append(E('span',`Tienes ${info.due} ${info.due===1?'repaso vencido':'repasos vencidos'} y hoy aún no has estudiado.`));if(page!=='dashboard')bar.append(B('Ver repasos',()=>{page='dashboard';render()},true));bar.append(B('Ahora no',()=>{reminderNoticeDismissed=true;render()},true));app.append(bar);return true}
const REMINDER_DAY_NAMES=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
function reminderUrls(path){const origin=globalThis.location?.origin||'';const url=origin+path;/* por HTTPS solo se ofrece https://; webcal:// puede degradar a http */return {url,webcal:/^https:/i.test(origin)?null:url.replace(/^https?:/,'webcal:')}}
function reminderPayload(time,days,hide){let tz='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(e){}return {time,days,hide_goal_name:hide,timezone:tz,utc_offset_minutes:-new Date(now()).getTimezoneOffset()}}
function remindersPanel(){
 const box=block('Recordatorios','reminders-panel'),status=E('p','Cargando…'),form=E('div'),linkArea=E('div');status.setAttribute?.('role','status');
 box.append(E('p','Recibe un aviso diario y los repasos pendientes en el calendario de tu teléfono. Es solo un recordatorio: no cuenta como estudio ni para la racha.'),E('small','Aviso honesto: el calendario del teléfono solo se actualiza si puede alcanzar este servidor (PC encendida y Tailscale activo, o un servidor alojado).'),status,form,linkArea);
 const time=E('input');time.type='time';time.value='20:00';time.setAttribute?.('aria-label','Hora del recordatorio');
 const days=REMINDER_DAY_NAMES.map((name,i)=>{const row=E('label'),input=E('input');input.type='checkbox';input.checked=true;row.append(input,name);return {row,input,i}});
 const daysRow=E('div');daysRow.className='reminder-days';daysRow.append(...days.map(d=>d.row));
 const hideRow=E('label'),hide=E('input');hide.type='checkbox';hide.checked=false;hideRow.append(hide,'Ocultar el nombre de la meta en el calendario');
 const timeRow=E('label');timeRow.append('Hora: ',time);
 const read=()=>({time:time.value,days:days.filter(d=>d.input.checked).map(d=>d.i),hide:hide.checked});
 const show=(data)=>{
  const settings=data&&data.settings;linkArea.replaceChildren();
  if(settings){time.value=String(settings.hour).padStart(2,'0')+':'+String(settings.minute??0).padStart(2,'0');days.forEach(d=>{d.input.checked=(settings.days||[]).includes(d.i)});hide.checked=settings.hide_goal_name===true}
  const on=Boolean(data&&data.has_link&&settings&&settings.enabled);
  status.textContent=on?'Recordatorios activos.':'Recordatorios desactivados.';
  const mine=reminderLink&&reminderLink.profile===activeProfile?.profile_id?reminderLink.path:null;
  if(on&&mine){const u=reminderUrls(mine),field=E('div'),input=E('input');field.className='reminder-link';input.value=u.url;input.readOnly=true;input.setAttribute?.('aria-label','Enlace del calendario');const open=u.webcal?E('a','Suscribirme (webcal)'):null;if(open)open.href=u.webcal;
   field.append(E('p','Tu enlace privado (solo se muestra ahora; quien lo tenga ve tus recordatorios):'),input,...(open?[open,E('br')]:[]),B('Copiar enlace',async()=>{try{await navigator.clipboard.writeText(u.url);note('Enlace copiado.')}catch(e){input.select?.();note('Copia el enlace manualmente.',true)}},true),B('Descargar .ics',()=>{const a=E('a');a.href=mine;a.download='ruta-recordatorios.ics';a.click()},true),E('p',u.webcal?'En iPhone: toca «Suscribirme», o ve a Ajustes → Calendario → Cuentas → Añadir cuenta → Otra → Añadir calendario suscrito y pega el enlace.':'En iPhone: copia el enlace y ve a Ajustes → Calendario → Cuentas → Añadir cuenta → Otra → Añadir calendario suscrito; pégalo allí.'));linkArea.append(field)}
  else if(on)linkArea.append(E('small','Ya hay un enlace activo; por seguridad no se vuelve a mostrar. Si lo perdiste, regenera uno (el anterior deja de funcionar).'));
  actions.replaceChildren();
  actions.append(B(on?'Guardar cambios':'Activar recordatorios',()=>task('Guardando recordatorios…',async()=>{const v=read(),d=await api('/api/reminders/save',reminderPayload(v.time,v.days,v.hide));if(d.link_path)reminderLink={profile:activeProfile.profile_id,path:d.link_path};show(d)})));
  if(on)actions.append(B('Regenerar enlace',()=>{if(!confirm('El enlace anterior dejará de funcionar. ¿Continuar?'))return;task('Regenerando enlace…',async()=>{const d=await api('/api/reminders/regenerate',{});reminderLink={profile:activeProfile.profile_id,path:d.link_path};show(d)})},true),B('Desactivar',()=>task('Desactivando…',async()=>{const d=await api('/api/reminders/disable',{});reminderLink=null;show(d)}),true))
 };
 const actions=E('div');form.append(timeRow,daysRow,hideRow,actions);
 const ready=(async()=>{try{show(await api('/api/reminders/get',{}))}catch(e){status.textContent='No se pudo cargar los recordatorios: '+(e?.message||e)}})();
 return {box,ready};
}
async function bootstrap(){await loadAuthInfo();let selected=null;try{selected=localStorage.getItem(PROFILE_KEY)}catch{}if(selected){let saved=null;try{saved=localStorage.getItem('ruta.page.'+selected)}catch{}try{await selectProfile(selected);if(RESTORABLE_PAGES.has(saved)&&g()){page=saved;render()}return}catch{}}page='profiles';render()}
installVisualTheme();
if(typeof module!=='undefined'&&module.exports){module.exports={returnLabel,pendingRepairDiagnosisPanel,originalQuestion,openIntervention,dailyTargetOn,dailyTargetBlock,setMilestoneForTests,sessionCloseCard,closeAnsweredToday,placedProvenToday,temporalText,closeAchievements,closeRecall,closeTomorrowText,hoyDayDone,dailyTurn,dailyNext,dailyMore,dailyLearnEnd,dailyStepsDone,dailyBlockEnded,dailyDueReviews,dailyLearnAnswers,sessionClosePage,streak,markSessionClosed,closeCanDo,closeProof,closeTomorrow,closeSnoozed,closeSnooze,CLOSE_SNOOZE_MS,shortRepairApplies,startShortRepair,shortOffer,applyResult,activityContract,countsTowardBudget,milestonePanel,visitCapClosure,hoyStart,hoyBlockedByPractice,dailyCurrent,dailySkip,contrastNodeIds,contrastEvents,orderDiscriminationItems,CONTRAST_VERSION,TEACHING_REF_TYPES,workedAllowed,workedLadder,whyMode,applyWorkedBlank,applyWorkedWhy,workedNeedsTeaching,workedSelfSkip,workedStage,isStudyAnswer,teachingSupport,freezeTeachingSupport,returnToFullSupport,supportVetoes,TOPIC_CLOSURE_VERSION,lastExposure,closureBody,setClosureForTests,closureFromPractice,closureActive,closureAvailable,topicClosureBlock,closureIdeas,fetchClosureGraph,saveTopicExplanation,openTopicClosure,topicClosureScreen,topicClosurePage,TRANSFER_VERSION,transferBlock,startTransferProbe,fetchTransferProbe,transferImpact,transferProbeEvent,transferOffer,prqCandidates,renderAreas,eventTime,noteTeachingExposure,canOfferEvidenceCheck,DELAYED_VERSION,DELAYED_MIN_GAP_MS,ANCHOR_UNAVAILABLE_NOTE,delayedConfirmed,delayedImpact,awaitingDelayed,settled,delayedReady,policyNoticeView,anchorOffer,finishAwaitingDelayed,HARDENING_VERSION,EXPOSURE_TYPES,isHardAnchor,hardeningImpact,acknowledgePolicyNotice,recordFormativeExposure,recordAnchorUnavailable,anchorCooling,milestoneUnaidedText,DRAFT_PREFIX,persistenceControl,reloadFromDisk,downloadUnsavedSnapshot,markDraftForAttempt,unsavedAttemptCount,syncUnloadGuard,draftActivityId,draftKey,draftLoad,draftSave,draftClear,bindDraft,VISUAL_CSS,PREREQ_REVIEW_VERSION,PREREQ_REVIEW_MIN_FAILURES,prqFailures,prerequisiteReviews,prerequisiteReviewPending,prerequisiteReviewReason,prerequisiteReviewSync,prqShadow,PRACTICE_DIFFICULTY_VERSION,PRACTICE_BANDS,DIFFICULTY_WINDOW,DIFFICULTY_MIN_SAMPLE,DIFFICULTY_UP_RATE,DIFFICULTY_BASE_EXIT_RATE,DIFFICULTY_DOWN_RATE,DIFFICULTY_HYSTERESIS,eventBand,difficultySample,practiceBandState,practiceBand,lessonDifficultyReason,lessonBandStale,bandedQuestion,difficultyLine,confirmationPayload,nodeSufficientForBand,backupStatusText,caseShowModel,CASE_VERSION,CASE_KIND_DIMENSION,CASE_KIND_LABEL,caseEvidencedNodes,casePick,caseAvailable,caseClean,caseSyncIndex,caseStageEvidence,caseReconcile,caseSubmitStage,caseStart,caseRefresh,get caseUI(){return caseUI},caseReset,caseSummaryLines,caseViewPage,mentorAdd,mentorRevise,mentorAttestations,mentorNodeState,mentorStateOf,mentorEffectiveAt,mentorLine,mentorRegister,mentorRequestPackage,mentorView,startMentor,get mentorUI(){return mentorUI},rememberChallengeReport,normalizeCaseIndex,normalizeCaseDraft,authenticLine,MENTOR_STATE_TEXT,independentSuccesses,isStudyAnswer,studyAnswers,learningView,RICH_VERSION,exploreFailed,exploreKey,exploreSize,exploreRange,richSignal,texTokens,texToMathML,richParts,richInto,X,richClip,exploreParse,exploreEval,exploreValidate,explorePrediction,exploreCandidate,exploreView,exploreChart,exploreRun,exploreEvent,requestExplore,exploreUi,MOTIVATION_VERSION,MIN_STUDY_ANSWERS,DAILY_TARGETS,studyAnswers,streak,dailyTarget,setDailyTarget,motivationTick,dailyMilestoneActive,getDailyMilestone:()=>dailyMilestone,clearDailyMilestone:()=>{dailyMilestone=null},streakText,pathView,pathNode,planTopicLabel,planTopicBody,lessonProgress,lessonProgressView,verdictInfo,verdictPanel,makeMilestone,milestoneActive,milestoneView,getMilestone:()=>milestone,clearMilestone:()=>{milestone=null},VISUAL_CSS,THEME_KEY,preferredTheme,applyTheme,toggleTheme,installVisualTheme,STUDY_PLAN_VERSION,PLAN_STATE_TEXT,studyPlan,planView,planRow,planSummary,planHeader,planOverride,areaOpenButton,teachToCheck,dashboard,STUCK_VERSION,transitionRepairEpisode,markStuck,stuckClose,stuckRespond,stuckOffer,abandonRepairEpisode,openDirect,LADDER_VERSION,ladderShownLevel,ladderMarkShown,ladderMap,ladderEntry,ladderRung,ladderCapOffer,ladderAdvance,ladderRelearn,stepOtherWay,directFull,directOther,ladderAnswerValid,DIRECT_VERSION,DIRECT_PHASES,directWanted,startDirect,directQuestion,directValid,fetchDirect,applyDirectCheck,directReturn,directTeachingView,anchorSuggest,anchorOffer,stepLessonView,humanLabel,humanReason,uuid,newId,home,SOURCES_VERSION,SOURCES_NOTICE,fetchSources,addSource,removeSource,groundingBadge,sourcesOffer,regenerateWithSources,sourcesView,EXPERT_PROFILE_VERSION,applyExpertProfile,requestExpertProfile,competencyState,addExternalValidation,expertProfileBlock,endProduction,DAILY_VERSION,buildDailyPlan,ensureDaily,dailyToday,dailyCurrent,dailyMark,dailySkip,dailySync,dailySummary,dailyRun,dailyPanel,dailyDate,dailyLowQuota,TRUST_POLICY_VERSION,trustAnchored,createTrustAnchor,anchorNeed,independentSuccesses,sufficient,fadedAllowed,fetchFaded,applyFadedStep,fadedStage,FADE_VERSION,productionAvailable,startProduction,applyProductionResult,fetchProduction,PROD_VERSION,expertMark,expertLayerText,EXPERT_STALE_DAYS,reportButton,ensurePlacementItem,validatePhotoPayload,PHOTO_NOTICE,markPlacementReported,confirmButton,usageReport,masteryTimes,masteryLines,uncheckedNote,areaCheckNote,nodeCheck,savedCheck,humanReason,criterionQuestion,challengeAvailable,startChallenge,applyChallengeCommit,applyChallengeReport,CHALLENGE_STATUS,betoAvailable,startBeto,applyBetoTurn,BETO_MAX_TURNS,applyErrorFix,errorHuntAvailable,ERROR_HUNT_MAX,humanLabel,coverageLabel,gapStatusLabel,DEPTH_OPTIONS,RESTORABLE_PAGES,PLACEMENT_INFERENCE_MIN_CORRECT,placementSummary,continueAfterPlacement,stepsUnavailable,MAP_AREAS_VERSION,goalAreas,pendingAreas,incompleteTopics,shouldAutoExpand,areaEstimate,applyAreaExpansion,expandArea,maybeExpandArea,EXPERT_VERSION,EXPERT_LAYERS,expertOutcome,calibrationSummary,expertLayers,expertPanel,expertView,compositionChains,compositionAvailable,applyGraphExtraction,extractLessonGraph,lessonMaterial,lessonRef,graphState,MIXED_VERSION,nextReviewStep,lapseReview,SCHEDULE_VERSION,scheduleConfig,scheduleEntries,scheduleNodeModel,schedulePersonal,scheduleInterval,scheduleAfterReview,creditPrerequisites,ladderReschedule,creditEligible,revokeDeferrals,reviewCorrectionSync,reviewOriginalDue,studyFocus,sanitizeDeferrals,sanitizeScheduleNote,reviewQueue,queueText,personalText,reviewReasonText,upcomingReviews,scheduleSummary,schedulePanel,mixedCandidates,mixedAvailable,startMixed,applyDiscrimination,endMixed,STEP_VERSION,STEP_MAX_REPAIRS,stepsReady,stepState,currentStep,stepFinished,activeStepCheck,submitStepPrediction,openStepCheck,applyStepCheck,markStepUnresolved,applyStepRepair,finishStepLesson,PLACEMENT_VERSION,placementLimit,placementAncestors,placementDescendants,probedPlacementStatus,placementStatuses,nextPlacementNode,placementSkipped,placementPriorEvidence,startPlacement,declinePlacement,placementContract,applyPlacementAnswer,isLearningFailure,isContradiction,PLACEMENT_PRODUCTION_VERSION,placementProductionPlan,placementProductionState,placementProductionBlocked,placementProductionContract,applyPlacementProduction,applyPlacementProductionUnavailable,placementProductionReason,skipPlacementProductions,fetchPlacementProduction,placementPendingProduction,ensurePlacementProduction,renderPlacementProductionItem,placementStartNode,finishPlacement,placementFeedbackText,renderPlacementItem,curriculumContinued,readyToAdvance,normalizeLearnerConfidence,calibrationSignal,learnerSignals,LEARNER_SIGNAL_VERSION,HINT_LADDER_VERSION,HINT_LEVELS,normalizeHintLevel,maxHintLevel,repairHintLevel,hintBlocksIndependence,normalizeRepairCheckpoint,correctIndependent,normalizeGoalRelation,normalizeGoalRelations,createGoalRelation,setGoalRelationStatus,removeGoalRelationsForGoal,goalRelationsForNode,goalRelationCreatesCycle,relationEndpointAvailable,evidenceMapSnapshot,evidenceNetworkLayout,renderEvidenceMap,normalizeCriterionActivity,recordCriterionAssessment,criterionView,requestCriterionActivity,learningState,selectTutorAction,chooseNext,continuePending,lastExposure,TUTOR_POLICY_VERSION,MAX_NODE_ATTEMPTS,independentSuccesses,pendingEvidenceDimensions,confirmationTarget,confirmationPrompts,startConfirmation,finishPractice,acceptConfirmation,confirmationView,readyToAdvance,MIN_INDEPENDENT_SUCCESSES,MAX_CONFIRMATIONS_PER_VISIT,CONFIRMATION_KINDS,normalizeImportedStore,normalizeGoal,normalizeActivityContract,activityContract,kindDimensions,pendingActivityDimension,pendingReviewDimension,pendingReview,hasPendingReview,lessonRequest,session,evidenceTargets,activityEvidence,sufficient,deriveCoverage,updateCoverage,attemptDisposition,wasAttemptApplied,prepareRecord,record,verified,nextNode,masteredCount,progressDiscrepancy,derivedStartMode,startTeach,renderQuestion,applyResult,applyManualCorrection,normalizeRepairEpisode,normalizePendingRepairDiagnosis,createPendingRepairDiagnosis,retryRepairDiagnosis,postponeRepairDiagnosis,pendingRepairDiagnosisCurrent,prepareRepairPlan,prepareTeachingPackage,attachRepairTeachingPackage,createRepairEpisode,repairEpisode,repairEpisodes,episodeActivity,closeRepairEpisode,repairQuestionFingerprint,repairActivityRelation,equivalentRepairActivity,repairCanRequestHint,registerRepairHint,recordRepairExposure,beginRepairCheck,openRepairTeaching,showRepairExpansion,pauseRepairEpisode,resumeRepairEpisode,beginRepairCheckpoint,storeRepairCheckpointEvaluation,applyRepairCheckpoint,contextStack,canPushContext,pushContext,popContext,contextScreen,setClockForTests,setStoreForTests,setProfileForTests,resolveInitialNavigation,save,flushSave,startBrief,pauseBrief,schedule,EVIDENCE_POLICY_VERSION,REPAIR_POLICY_VERSION,REPAIR_TEACHING_VERSION,REPAIR_DIAGNOSIS_RECOVERY_VERSION,TEMPORAL_POLICY_VERSION,REPAIR_LIMITS,TARGETED_ACTIVITY_FAMILIES,REVIEW_ACTIVITY_KINDS,GOAL_RELATION_VERSION,GOAL_RELATION_TYPES,GOAL_RELATION_STATES,modelRoleLines,judgeModelName,loadAuthInfo,authActive,setAuthForTests,setPageForTests,profilesView,getStoreForTests,api,logout,logoutAll,reminderNoticeInfo,reminderNotice,remindersPanel,reminderUrls,reminderPayload,nav,preferencesView}}else bootstrap();
if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{readyAreas,casePickFor,ensureDaily,expertPlanned,caseOpenAll,areaHadCase,caseTurn,missionTurn,expertSlot,expertHoyLine,caseTodayScreen,caseTodaySnooze,missionExit,setCaseUIForToday:v=>{caseUI={...caseUI,...v};return caseUI},placementScope,placementSummary,startAreaProbe,areaProbeAvailable,areaProbeOffer,canQuickTest,startQuickTest,quickTestTarget,quickTestStep,quickTestToTeach,quickTestLeave,startPlacement,finishPlacement,placementHasUnknown,placementSkipped,curriculumContinued,intensivePlan,makeIntensive,intensiveToday,intensiveOffered,confirmationLimit,draftReadFields,draftWriteFields,focusTopic,setTodayLearnTopic,clearTeachingFor,continuePending,waitForDelayed,studyMenu,studyReportButton,api,task,taskWhenFree,answerGate,answerTap,seguirOtroMas,briefStart,briefPage,briefQuotaView,briefRefillSoon,briefLoadInfo,briefInfo,get briefState(){return briefState},setBriefStateForTests:v=>{briefState=v},caminoView,masView,chooseNext,DOMAIN_PROFILES,DOMAIN_LABELS,domainProfileOf,domainFieldsFromMap,goalRecordFromMap,withDomainProfile,setDomainProfile,domainVerifyNotice,domainCard,START_LEVELS,entryFormProblems,startLevelFields,withStartLevel,prereqHint,prereqHintDismiss,prereqHintTake,goalSplitCard,splitDismiss,topicHintCard,getPageForTests:()=>page});}
