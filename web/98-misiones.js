// field_mission_v1 (cliente): misiones cortas para aplicar lo aprendido.
// Una misión nunca crea evidencia, cobertura, repasos ni calendario de temas: solo eventos MISSION_* con creates_evidence:false.
// Lote 3c: la misión no llama al modelo. Todo su texto (también la etiqueta del tema) se pinta con textContent.
// El plan, la predicción y el reporte se quedan en el PC.
const MISSION_VERSION='field_mission_v1',MISSION_PLACES=['trabajo','casa','ninguno'];
const MISSION_PLACE_LABELS={trabajo:'En mi trabajo',casa:'En casa o en la calle',ninguno:'Todavía en ningún lado'};
const MISSION_PLACE_QUESTION='¿Dónde usarás esto?';
const MISSION_WORKPLACE_TEXT='Solo mira, pregunta, lee o explica. No toques ni ajustes nada. Sigue las reglas de tu planta, también sobre el uso del teléfono. Anótalo al salir.';
const MISSION_DONE_QUESTION={observar:'¿Qué viste?',leer_dato:'¿Qué encontraste?',preguntar:'¿Qué te dijo?',explicar:'¿Cómo te fue?'};const MISSION_PHONE_TEXT='Puedes contarlo al salir.',MISSION_NO_NAMES='No escribas nombres ni datos confidenciales. Lo que escribes no se envía a la IA.';
const MISSION_VERDICT_LABELS={as_expected:'Pasó lo que esperaba',partly:'En parte',different:'Fue distinto',not_done:'No pude hacerla'};
const MISSION_DAY_MS=86400000,MISSION_EXPIRE_MS=14*MISSION_DAY_MS,MISSION_OFFER_GAP_MS=3*MISSION_DAY_MS,MISSION_MAX={plan:120,predict:400,report:600,why:300};
let missionUI=null;// {goalId, recId, step: place|offer|predict|do|report|compare, offer: {node_id,place,mission,changes}|null}
function missionList(goal){if(!Array.isArray(goal.missions))goal.missions=[];return goal.missions}
function missionOpen(goal,at=now()){for(let r of missionList(goal))if(r.status==='open'&&r.expires_at&&at>r.expires_at)r.status='closed';return missionList(goal).find(r=>r.status==='open')||null}
function missionEvent(goal,type,nodeId,at=now(),extra={}){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type,version:MISSION_VERSION,node_id:nodeId||null,creates_evidence:false,at,...extra})}
function missionPlace(goal){return MISSION_PLACES.includes(goal.mission_place)?goal.mission_place:null}
function missionTopic(goal){const today=expertToday(goal,'mission')?.node_id,fixed=today&&(goal.nodes||[]).find(n=>n.id===today);if(fixed)return fixed;const learned=(goal.events||[]).filter(e=>e&&e.node_id&&e.type==='EVIDENCE'&&!e.audit_only);const id=learned.length?learned[learned.length-1].node_id:goal.session?.node;return (goal.nodes||[]).find(n=>n.id===id)||(goal.nodes||[])[0]||null}
function missionLabel(place){return place==='trabajo'?'Misión de planta':'Misión'}
function missionGoto(goal,step,recId=null){missionUI={goalId:goal.id,recId,step,offer:null,loading:false};page='mision';render()}
async function missionFetch(goal,node,place,avoid='',changes=0){return api('/api/mission/create',{profile_id:activeProfile?.profile_id,goal_id:goal.id,node_id:node.id,place,avoid,changes})}
async function missionLoadOffer(goal,changed=false){
  const node=missionTopic(goal),place=missionPlace(goal),prev=missionUI?.offer?.changes||0,avoid=missionUI?.offer?.mission?.mode||'';
  if(!node){page='dashboard';render();return}
  if(missionUI)missionUI.offer=null;
  render();
  const at=screenKey(),ran=await taskWhenFree('Preparando la misión…',async()=>{const res=await missionFetch(goal,node,place,changed?avoid:'',prev+(changed?1:0));if(missionUI?.goalId!==goal.id)return;missionUI.offer={node_id:node.id,place,mission:res.mission,changes:prev+(changed?1:0)}});
  if(missionUI){missionUI.loading=false;missionUI.failed=!missionUI.offer}
  renderAt(at);
}
function missionAccept(goal){
  const o=missionUI?.offer;if(!o)return;
  const at=now(),rec={id:newId('mission'),node_id:o.node_id,place:o.place,status:'open',mission:o.mission,created_at:at,expires_at:at+MISSION_EXPIRE_MS,plan:null,predicted:null,predicted_at:null,observed:null,observed_at:null,verdict:null,verdict_at:null,why:null,saved_case:false,shown_day:null};
  missionList(goal).push(rec);missionEvent(goal,'MISSION_STARTED',o.node_id,at,{mission_id:rec.id});
  missionUI={goalId:goal.id,recId:rec.id,step:'predict',offer:null,loading:false};save();render();
}
function missionSetVerdict(goal,rec,verdict){rec.verdict=verdict;rec.verdict_at=now();rec.status='done';missionEvent(goal,'MISSION_VERDICT',rec.node_id,now(),{mission_id:rec.id,verdict});save()}
function missionOfferLine(sec,goal,at=now()){
  if(missionOpen(goal,at))return;
  if(!closeCorrect(goal,at).length)return;// un día con fallo sin acierto no ofrece misión
  const last=missionList(goal).slice(-1)[0];if(last&&at-(Number(last.created_at)||0)<MISSION_OFFER_GAP_MS)return;
  const day=localDayStart(at);if((goal.events||[]).some(e=>e&&e.type==='MISSION_SKIPPED'&&Number(e.at)>=day))return;
  const oferta=B('Ver misión · 5 min',()=>missionGoto(goal,missionPlace(goal)?'offer':'place'),true);oferta.className='quiet';if(oferta.style)oferta.style.margin='0 0 2px';sec.append(oferta);
}
function missionReportCard(box,goal,at=now()){
  const rec=missionList(goal).find(r=>r.status==='open'&&r.observed===null&&r.predicted!==null&&Number(r.created_at)<localDayStart(at)&&r.shown_day!==dailyDate(at));
  if(!rec)return null;
  const card=E('section');card.className='box';card.append(E('h3','¿Cómo te fue en tu misión?'),E('p','Si no te da tiempo, sáltala. Puedes contarlo cuando quieras.'));
  card.append(B('Contarlo',()=>missionGoto(goal,'report',rec.id)),B('Saltar',()=>{rec.shown_day=dailyDate(at);save();render()},true));
  box.append(card);return card;
}
function missionCaminoLine(goal){
  const n=missionList(goal).filter(r=>r.observed&&r.verdict!=='not_done').length;if(!n)return null;// lote 3d 9: «No pude hacerla» no cuenta como uso
  return E('p',`Usado en la vida real: ${n} ${n===1?'vez':'veces'}, según tú`);
}
// Lote 3d 2: la misión abierta se retoma desde Hoy el mismo día y los siguientes, en el paso que falta.
function missionResumeStep(rec,at=now()){
  if(rec.predicted===null||rec.predicted===undefined)return 'predict';
  if(rec.observed===null||rec.observed===undefined)return Number(rec.created_at)<localDayStart(at)?'report':'do';
  return 'compare';
}
function missionResumeButton(goal,at=now()){
  const rec=missionOpen(goal,at);if(!rec)return null;
  const step=missionResumeStep(rec,at);
  return B('Misión en curso: '+rec.mission.title,()=>missionGoto(goal,step,rec.id),true);
}
// «Dejar esta misión»: queda cerrada, sin culpa y sin evidencia. No es un veredicto ni cuenta como práctica.
function missionLeave(goal,rec){rec.status='closed';save()}
// Lote 3d, punto 4: guardar el reporte es actividad del día (racha). Solo esta acción marca el día de la misión.
function missionSaveReport(goal,rec,text,at){rec.observed=String(text).slice(0,MISSION_MAX.report);rec.observed_at=at;missionEvent(goal,'MISSION_REPORTED',rec.node_id,at,{mission_id:rec.id});markSessionClosed(at)}
function missionLeaveButton(goal,rec){return B('Dejar esta misión',()=>{missionLeave(goal,rec);missionExit(goal)},true)}
function missionPlaceCard(goal){
  const box=E('section');box.className='box';const p=missionPlace(goal);
  box.append(E('p',MISSION_PLACE_QUESTION+' '+(p?MISSION_PLACE_LABELS[p]:'Sin elegir')));
  for(const place of MISSION_PLACES){const elegido=p===place;const b=B(MISSION_PLACE_LABELS[place],()=>{goal.mission_place=place;save();render()},true);b.setAttribute?.('aria-pressed',elegido?'true':'false');b.disabled=elegido;box.append(b)}
  return box;
}
function missionPlaceScreen(box,goal){
  box.append(E('h3',MISSION_PLACE_QUESTION));
  for(const place of MISSION_PLACES)box.append(B(MISSION_PLACE_LABELS[place],()=>{goal.mission_place=place;missionUI.step='offer';save();render()},true));
  if(expertToday(goal,'mission'))box.append(B('Ahora no',()=>{missionEvent(goal,'MISSION_SKIPPED',missionTopic(goal)?.id);save();missionExit(goal)},true));
}
// Lote 3d 5: si el lugar de la meta o el de la misión es trabajo, manda el más estricto: la instrucción se recompone
// (observar y leer_dato dicen «sin tocar nada» dentro del texto) y el aviso fijo se ve.
function missionCopy(goal,place,mission){
  const trabajo=place==='trabajo'||missionPlace(goal)==='trabajo';
  let text=String(mission.observe||'');
  if(!trabajo)return {text,trabajo};
  // Misma regla que misiones.py: en trabajo, «Anota» pasa a «Recuerda»; observar y leer_dato llevan la frase de seguridad; preguntar y explicar empiezan con la pausa.
  text=text.replace(/\bAnota /g,'Recuerda ');
  const lower=text.charAt(0).toLowerCase()+text.slice(1);
  if((mission.mode==='observar'||mission.mode==='leer_dato')&&!text.includes('sin tocar nada'))text='Desde donde se permite estar y sin tocar nada, '+lower;
  else if((mission.mode==='preguntar'||mission.mode==='explicar')&&!text.startsWith('En una pausa'))text='En una pausa y fuera de la zona de riesgo, '+lower;
  return {text,trabajo};
}
function missionOfferScreen(box,goal){
  const o=missionUI.offer;
  if(!o){box.append(E('p',missionUI.failed?'No se pudo preparar la misión ahora.':'Preparando la misión…'));if(missionUI.failed)box.append(B('Reintentar',()=>{missionUI.failed=false;missionUI.loading=true;missionLoadOffer(goal)},true),B('Ahora no',()=>{missionEvent(goal,'MISSION_SKIPPED',missionTopic(goal)?.id);save();missionExit(goal)},true));return}
  box.append(E('h3',`Son ${o.mission.minutes} minutos`));
  box.append(E('p',o.mission.title));
  const copy=missionCopy(goal,o.place,o.mission);box.append(E('p',copy.text));
  if(copy.trabajo)box.append(E('p',MISSION_WORKPLACE_TEXT));
  box.append(B('La hago',()=>missionAccept(goal)));
  if(o.changes<1)box.append(B('Otra',()=>{missionUI.loading=true;missionUI.failed=false;missionLoadOffer(goal,true)},true));
  box.append(B('Ahora no',()=>{missionEvent(goal,'MISSION_SKIPPED',o.node_id);save();missionExit(goal)},true));
}
function missionPredictScreen(box,goal,rec){
  const titulo=E('h3','Antes de hacerla, predice');if(titulo.style)titulo.style.margin='8px 0 4px';box.append(titulo);
  const plan=E('textarea'),predict=E('textarea');
  plan.placeholder='Una frase, en tus palabras (obligatorio).';plan.maxLength=MISSION_MAX.plan;plan.value=rec.plan||'';
  predict.placeholder='Escribe lo que crees que pasará (obligatorio).';predict.maxLength=MISSION_MAX.predict;predict.value=rec.predicted||'';
  // Lote 3d 1 y 4b: la instrucción completa y el aviso de trabajo van aquí; el espaciado y las cajas son lo justo para que quepa.
  const para=t=>{const q=E('p',t);if(q.style){q.style.lineHeight='1.45';q.style.margin='8px 0'}return q};
  const copy=missionCopy(goal,rec.place,rec.mission);const instr=[para(copy.text)];if(copy.trabajo)instr.push(para(MISSION_WORKPLACE_TEXT));
  // Las cajas empiezan con una fila y crecen con el texto (como el caso rápido): la pantalla cabe sin perder lo que se escribe.
  const grow=ta=>{if(ta.style&&ta.scrollHeight){ta.style.height='auto';ta.style.height=ta.scrollHeight+'px'}};
  for(const ta of [plan,predict]){ta.rows=1;if(ta.style)ta.style.minHeight='48px';ta.addEventListener('input',()=>grow(ta))}
  const ask=t=>{const q=para(t);if(q.style)q.style.margin='4px 0 0';return q};for(const ta of [plan,predict])if(ta.style)ta.style.margin='6px 0';
  box.append(...instr,ask(rec.mission.plan_q),plan,ask(rec.mission.predict_q),predict);
  for(const ta of [plan,predict])grow(ta);
  for(const ta of [plan,predict])ta.addEventListener('input',()=>{if(statusEl?.textContent?.startsWith('Escribe tu'))note('')});
  box.append(B('Guardar mi predicción',()=>{
    const p1=String(plan.value||'').trim(),p2=String(predict.value||'').trim();
    if(!p1){note('Escribe tu plan para seguir.',true);return}
    if(!p2){note('Escribe tu predicción para seguir.',true);return}
    rec.plan=p1.slice(0,MISSION_MAX.plan);rec.predicted=p2.slice(0,MISSION_MAX.predict);rec.predicted_at=now();
    missionEvent(goal,'MISSION_PREDICTED',rec.node_id,now(),{mission_id:rec.id});missionUI.step='do';save();render();
  }));
  box.append(B('Ahora no',()=>{missionSetVerdict(goal,rec,'not_done');missionExit(goal)},true));
}
function missionDoScreen(box,goal,rec){
  box.append(E('h3',rec.mission.title));
  const copy=missionCopy(goal,rec.place,rec.mission);box.append(E('p',copy.text));
  box.append(E('p',rec.mission.report));
  if(copy.trabajo)box.append(E('p',MISSION_WORKPLACE_TEXT));
  box.append(E('small',(copy.trabajo?'':MISSION_PHONE_TEXT+' ')+MISSION_NO_NAMES));
  const fila=E('div');fila.className='close-actions';fila.append(B('Ya la hice · '+(MISSION_DONE_QUESTION[rec.mission.mode]||'¿Qué viste?'),()=>{missionUI.step='report';render()}));const salida=E('div');salida.className='close-actions pair';salida.append(B(expertToday(goal,'mission')?'Seguir con la sesión':'Volver a Hoy',()=>missionExit(goal),true),missionLeaveButton(goal,rec));box.append(fila,salida);
}
function missionReportScreen(box,goal,rec){
  box.append(E('h3','¿Cómo te fue en tu misión?'));
  if(missionCopy(goal,rec.place,rec.mission).trabajo)box.append(E('p',MISSION_WORKPLACE_TEXT));
  const ta=E('textarea');ta.placeholder='Lo que viste, con tus palabras.';ta.maxLength=MISSION_MAX.report;ta.value=rec.observed||'';box.append(ta);
  box.append(E('small',MISSION_NO_NAMES));
  box.append(B('Guardar lo que viste',()=>{const text=String(ta.value||'').trim();if(!text){note('Escribe algo de lo que viste para guardarlo.',true);return}missionSaveReport(goal,rec,text,now());missionUI.step='compare';save();render()}));
  box.append(B(expertToday(goal,'mission')?'Seguir con la sesión':'Volver a Hoy',()=>missionExit(goal),true),missionLeaveButton(goal,rec));
}
function missionCompareScreen(box,goal,rec){
  box.append(E('h3','Lo que predijiste y lo que viste'));
  box.append(E('p','Tu plan: '+(rec.plan||'—')),E('p','Predijiste: '+(rec.predicted||'—')),E('p','Viste: '+(rec.observed||'todavía no lo escribiste')));
  box.append(E('p','¿Qué pasó?'));
  for(const [key,label] of Object.entries(MISSION_VERDICT_LABELS)){const chosen=rec.verdict===key,b=B((chosen?'✓ ':'')+label,()=>{missionSetVerdict(goal,rec,key);render()},!chosen);b.setAttribute?.('aria-pressed',chosen?'true':'false');box.append(b)}
  if(rec.verdict==='partly'||rec.verdict==='different'){
    const why=E('textarea');why.placeholder='Opcional: ¿qué crees que lo explica?';why.maxLength=MISSION_MAX.why;why.value=rec.why||'';box.append(why);
    box.append(B('Guardar explicación',()=>{rec.why=String(why.value||'').trim().slice(0,MISSION_MAX.why)||null;save();render()},true));
    // Lote 3d 8: toma también lo escrito en la explicación aunque no se haya guardado (y lo deja guardado).
    box.append(B('Guardar como caso',()=>{const typed=String(why.value||'').trim().slice(0,MISSION_MAX.why);if(typed&&typed!==rec.why){rec.why=typed;save()}const what=('Esperaba: '+String(rec.predicted||'—').replace(/[.\s]+$/,'')+'. Vi: '+String(rec.observed||'—').replace(/[.\s]+$/,'')).slice(0,CASE_LOG_LIMITS.symptom);caseQuickGoto(goal.id,{missionId:rec.id,prefill:{what,why:typed||rec.why||''}})}));// lote 3d 9: el prellenado cabe en 1000
  }
  if(rec.verdict){box.append(E('p','Guardado: '+MISSION_VERDICT_LABELS[rec.verdict]+'.'))}
  const listo=B('Listo',()=>missionExit(goal));listo.disabled=!rec.verdict;box.append(listo);
}
function missionPage(){
  const goal=g();
  if(!goal||!missionUI||missionUI.goalId!==goal.id){page='dashboard';render();return}
  if(missionUI.step==='offer'&&!missionPlace(goal))missionUI.step='place';
  const rec=missionUI.recId?missionList(goal).find(r=>r.id===missionUI.recId):null;
  // lote 3d 9: «Esto está mal» en una misión reporta la misión (no una lección): el tipo es «mission» y el texto, su instrucción.
  const src=rec?rec.mission:missionUI.offer?.mission||null;
  const act={kind:'mission',node_id:rec?rec.node_id:(missionUI.offer?.node_id||missionTopic(goal)?.id||null),excerpt:src?String(src.observe||''):''};
  const box=studyBlock(goal,missionLabel(rec?rec.place:missionPlace(goal)),act);box.classList?.add('mission-panel');
  if(missionUI.step==='place'){missionPlaceScreen(box,goal);return}
  if(missionUI.step==='offer'){
    if(!missionUI.offer&&!missionUI.loading&&!missionUI.failed){missionUI.loading=true;missionLoadOffer(goal)}
    missionOfferScreen(box,goal);return;
  }
  if(!rec){page='dashboard';render();return}
  if(missionUI.step==='predict'){missionPredictScreen(box,goal,rec);return}
  if(missionUI.step==='do'){missionDoScreen(box,goal,rec);return}
  if(missionUI.step==='report'){missionReportScreen(box,goal,rec);return}
  missionCompareScreen(box,goal,rec);
}
function missionSetUIForTests(value){missionUI=value;page='mision';return missionUI}
if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{missionSetUIForTests,MISSION_VERSION,MISSION_PLACES,MISSION_VERDICT_LABELS,missionList,missionOpen,missionEvent,missionPlace,missionTopic,missionGoto,missionAccept,missionSetVerdict,missionOfferLine,missionReportCard,missionCaminoLine,missionPlaceCard,missionPage,missionLoadOffer,missionOfferScreen,missionPredictScreen,dailyDate,missionResumeButton,missionResumeStep,missionLeave,missionSaveReport,streak,missionCopy,missionReportScreen,missionCompareScreen,usageReport,studyReportButton,missionUIForTests:()=>missionUI});}
