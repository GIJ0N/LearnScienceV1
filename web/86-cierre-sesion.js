// Lote 2b2 C (session_close_v1): toda sesión termina en su pantalla de cierre: lo que ya puedes hacer (con su prueba),
// lo recordado tras varios días, qué viene mañana y cuándo volver. Solo lee lo registrado hoy: no llama al modelo,
// no califica y no crea evidencia ni exposición. «¿Cuándo?» usa el recordatorio existente (/api/reminders).
const SESSION_CLOSE_VERSION='session_close_v1',CLOSE_SNOOZE_MS=7*86400000,CLOSE_DAY_MS=86400000,CLOSE_RECALL_MIN_DAYS=3,CLOSE_DAYS=[0,1,2,3,4,5,6],CLOSE_TIMES=['13:00','20:00'];
// Lote 2d 5 c: lo de hoy en el cierre cuenta desde el inicio de la sesión (su started_at) si cruzó medianoche; la racha sigue por día local.
const CLOSE_SESSION_WINDOW_MS=6*3600000;
function closeSince(goal,at=now()){const day=localDayStart(at),started=Number(goal.daily?.started_at);return Number.isFinite(started)&&started>0&&at-started<=CLOSE_SESSION_WINDOW_MS?Math.min(day,started):day}
function closeToday(goal,at=now()){const since=closeSince(goal,at);return (goal.events||[]).filter(e=>e&&e.node_id&&e.type==='EVIDENCE'&&!e.audit_only&&!e.correction_of&&Number(e.timestamp??e.at)>=since)}
// Lote 2b4 1a: lo que ubicó el diagnóstico no es dominio: sus aciertos no son logros ni «con apoyo».
// Lote 2b4 1e: «con al menos una respuesta hoy» = cualquier respuesta de estudio de hoy (misma regla que la racha).
// Lote 2d 7: una corrección aceptada (evidencia de hoy que corrige la evaluación) cuenta como respuesta del día, sin acreditar
// independencia: no entra en closeToday, así que no es logro ni «sin ayuda». Un «No sé» corregido sigue sin contar.
function closeCorrectionToday(e,since){return Boolean(e)&&e.type==='EVIDENCE'&&Boolean(e.correction_of)&&e.audit_only!==true&&e.study_counted!==false&&resultStatus(e.result??e.status)!=='UNKNOWN'&&Number(e.timestamp??e.at)>=since}
function closeAnsweredToday(goal,at=now()){const since=localDayStart(at);return (goal.events||[]).some(e=>(isStudyAnswer(e)||closeCorrectionToday(e,since)||(e&&e.type==='MISSION_REPORTED'))&&Number(e.timestamp??e.at)>=since)}
function closeLearning(goal,at=now()){return closeToday(goal,at).filter(e=>e.evidence_role!=='diagnostic'&&e.evidence_role!=='evaluation')}
function closeCorrect(goal,at=now()){return closeLearning(goal,at).filter(e=>resultStatus(e.result??e.status)==='CORRECT')}
// Lote 2d 5 b: por tema, el último resultado de hoy decide. Logro = el último es un acierto; si no, «Vas avanzando en».
function closeRichItems(goal,at=now()){
 const byNode=new Map();for(const e of closeLearning(goal,at)){const list=byNode.get(e.node_id)||[];list.push(e);byNode.set(e.node_id,list)}
 const out=[];
 for(const [id,evs] of byNode){
  const ordered=[...evs].sort((a,b)=>Number(a.timestamp??a.at)-Number(b.timestamp??b.at)),ok=ordered.filter(e=>resultStatus(e.result??e.status)==='CORRECT');
  const n=(goal.nodes||[]).find(x=>x.id===id);if(!ok.length||!n)continue;
  out.push({node_id:id,text:n.outcome||n.name,unaided:ok.some(e=>e.is_independent===true&&!(Number(e.help_used)>0)),achieved:resultStatus(ordered.at(-1).result??ordered.at(-1).status)==='CORRECT',confirmed:verified(goal,id)});
 }
 return out
}
// Lo que ya puedes hacer: temas cuyo último resultado de hoy es un acierto. Sin ayuda primero; máximo tres. No llama al modelo.
function closeAchievements(goal,at=now()){return closeRichItems(goal,at).filter(x=>x.achieved).map(x=>({text:x.text,unaided:x.unaided})).sort((a,b)=>Number(b.unaided)-Number(a.unaided)).slice(0,3)}
function closeCanDo(goal,at=now()){return closeAchievements(goal,at).map(x=>x.text)}
// Prueba honesta para el pie: «sin ayuda» si hubo un acierto independiente; si no, «con apoyo». Siempre queda por confirmar otro día.
const CLOSE_PROOF_UNAIDED='Lo resolviste sin ayuda una vez; falta confirmarlo otro día.',CLOSE_PROOF_SUPPORTED='Lo resolviste con apoyo; falta confirmarlo otro día.';
// Lote 2f 8: sin ningún tema resuelto hoy (la última respuesta de cada tema falló), la frase no dice que se resolvió.
const CLOSE_PROOF_NONE='Hoy aún no hay un acierto que confirmar.';
function closeProof(goal,at=now()){const ok=closeCorrect(goal,at);if(!ok.length)return 'Hoy no hubo aciertos que probar: falta confirmarlo otro día.';return ok.some(e=>e.is_independent===true&&!(Number(e.help_used)>0))?CLOSE_PROOF_UNAIDED:CLOSE_PROOF_SUPPORTED}
// Lo recordaste N días después: un repaso de hoy, acertado sin ayuda, con ≥3 días desde la última exposición (dato real del repaso).
function closeRecall(goal,at=now()){
 const since=localDayStart(at);let best=null;
 for(const r of goal.reviews||[]){if(!r||!Array.isArray(r.history))continue;
  for(const h of r.history){if(!h||h.pass!==true||!(Number(h.at)>=since)||Number(h.help_used)>0)continue;
   const days=Math.floor(Number(h.delay_ms_from_last_exposure)/CLOSE_DAY_MS);
   if(Number.isFinite(days)&&days>=CLOSE_RECALL_MIN_DAYS&&(!best||days>best.days)){const n=(goal.nodes||[]).find(x=>x.id===r.id);best={days,name:n?.name||''}}}}
 return best
}
// Mañana: el repaso programado NO muestra su pregunta (arruinaría la prueba de memoria); se nombra el tema. Si el siguiente
// tema ya tiene una predicción guardada, se usa esa. No se califica ni cuenta como exposición.
function closeTomorrow(goal,at=now()){
 const finMañana=localDayAfter(localDayAfter(at)),r=(goal.reviews||[]).filter(x=>x&&Number.isFinite(x.due)&&x.due<finMañana).sort((a,b)=>a.due-b.due)[0];
 if(r){const n=(goal.nodes||[]).find(x=>x.id===r.id);return {review:true,topic:n?.name||'un repaso'}}
 const next=nextNode(goal);if(!next)return null;
 const l=goal.lessons&&goal.lessons[next.id],pred=l&&String(l.prediction_prompt||'').trim();
 return pred?{prediction:pred}:{topic:next.name}
}
function closeTomorrowText(t){if(!t)return 'Mañana: lo siguiente de tu ruta.';if(t.review)return 'Mañana: repasamos «'+t.topic+'».';if(t.prediction)return 'Mañana: '+t.prediction;return 'Mañana: seguimos con '+t.topic+'.'}
function closeSnoozed(at=now()){return (Number(store.motivation?.reminder_snooze_until)||0)>at}
function closeSnooze(at=now()){store.motivation={...(store.motivation&&typeof store.motivation==='object'?store.motivation:{}),version:MOTIVATION_VERSION,reminder_snooze_until:at+CLOSE_SNOOZE_MS};save()}
// Lote 2d 2: guardar la hora NO avisa por sí sola; prepara un calendario que hay que añadir. Por eso el texto solo dice
// «Falta un paso» cuando el enlace se acaba de crear en esta visita; si ya existía, dice «si ya lo añadiste».
let closeCalendar=null;// {profile, path, date}: enlace creado al elegir hora en este día
const closeHM=(h,m)=>String(h).padStart(2,'0')+':'+String(m??0).padStart(2,'0');
function closeWhenBlock(box,goal,at=now(),terminar=null){
 box.append(E('small','Cuándo: cargando…'));
 const guardar=async hora=>{await taskWhenFree('Guardando el recordatorio…',async()=>{try{const d=await api('/api/reminders/save',reminderPayload(hora,CLOSE_DAYS,false));if(d&&d.link_path&&activeProfile){reminderLink={profile:activeProfile.profile_id,path:d.link_path};closeCalendar={profile:activeProfile.profile_id,path:d.link_path,date:dailyDate(at)}}render()}catch(e){box.replaceChildren(E('p','No pude guardar el recordatorio desde aquí.'),E('small','O pon una alarma en tu teléfono a las '+hora+'.'))}})};
 api('/api/reminders/get',{}).then(d=>{box.replaceChildren();const st=d&&d.settings;
  if(d&&d.configured&&st&&st.enabled){
   const cuando=closeHM(st.hour,st.minute),fresco=closeCalendar&&closeCalendar.profile===activeProfile?.profile_id&&closeCalendar.date===dailyDate(at)?closeCalendar:null;
   if(fresco){
    // Lote 2e C: con «Añadir a mi calendario» el principal es ese; «Terminar» pasa a secundario.
    if(terminar)terminar.className='quiet';
    const u=reminderUrls(fresco.path);
    box.append(E('p','Falta un paso: añade el calendario para que tu iPhone te avise.'),B('Añadir a mi calendario',()=>{globalThis.location.href=u.webcal||u.url}),E('p','Solo funciona si tu teléfono puede ver el servidor.'));
   }else{
    box.append(E('p',`Recordatorio puesto a las ${cuando} en tu calendario, si ya lo añadiste.`));
    const no=B('No me llega',()=>{page='preferences';render()},true);no.className='quiet link-quiet';box.append(no);
   }
   box.append(E('small',`O pon una alarma en tu teléfono a las ${cuando}.`));
   return
  }
  if(closeSnoozed(at)){box.append(E('small','Sin recordatorio por ahora.'));return}
  box.append(E('p','¿A qué hora vuelves?'));
  const fila=E('div');fila.className='close-hours';for(const hora of CLOSE_TIMES)fila.append(B(hora,()=>guardar(hora),true));
  fila.append(B('Otra hora',()=>{const hoy=E('input');hoy.type='time';box.append(hoy,B('Guardar hora',()=>{if(hoy.value)guardar(hoy.value)},true))},true));box.append(fila);
  box.append(E('small','O pon una alarma en tu teléfono a la hora que elijas.'));
  const ahora=B('Ahora no',()=>{closeSnooze(at);render()},true);ahora.className='quiet link-quiet';const lineaAhora=E('p');lineaAhora.append(ahora);box.append(lineaAhora);
 }).catch(()=>{box.replaceChildren(E('small','No se pudo leer el recordatorio. Pon la alarma en tu teléfono.'))});
 return box
}
function closeAchievementLines(sec,goal,at){
 // expert_today_v1: una etapa con ayuda declarada o «No sé» no deja evidencia, pero el día sí tuvo trabajo.
 const stage=(goal.events||[]).filter(e=>e&&e.type==='EXPERT_STAGE_DONE'&&Number(e.at)>=closeSince(goal,at)).at(-1);
 if(stage){const c=(goal.cases||[]).find(x=>x&&x.case_id===stage.case_id);sec.append(X('p',c?`Avanzaste en tu caso «${c.title}».`:'Avanzaste en tu caso práctico.'));if(!closeLearning(goal,at).length)return}
 // Lote 2b6: máximo dos líneas de logro; si hay más, «y N más». Lote 2d 5 a/b: sin aciertos de hoy, lo dice el texto de hoy;
 // «Lo que ya puedes hacer» solo con un logro sin ayuda; lo demás va a «Vas avanzando en».
 const all=closeRichItems(goal,at),logros=all.filter(x=>x.achieved);
 if(!all.length){
  const learn=closeLearning(goal,at);
  // Lote 2f 9: un tema solo enseñado hoy, o respondido con «No sé», se nombra como visto y queda para mañana.
  const visto=(id)=>{const n=(goal.nodes||[]).find(x=>x.id===id);sec.append(X('p',`Hoy viste ${n?.name||goal.goal}. Mañana lo intentas.`))};
  const expo=(goal.events||[]).filter(e=>e&&e.type==='TEACHING_EXPOSURE'&&Number(e.at)>=localDayStart(at)).at(-1);
  if(!learn.length&&!closeAnsweredToday(goal,at)&&expo){visto(expo.node_id);return}
  if(learn.length&&learn.every(e=>resultStatus(e.result??e.status)==='UNKNOWN')){visto(learn.at(-1).node_id);return}
  if(!learn.length&&closeAnsweredToday(goal,at)){const corr=(goal.events||[]).filter(e=>closeCorrectionToday(e,localDayStart(at))).sort((a,b)=>Number(a.timestamp??a.at)-Number(b.timestamp??b.at)).at(-1),n=(goal.nodes||[]).find(x=>x.id===corr?.node_id);sec.append(X('p',`Hoy trabajaste en ${n?.name||goal.goal}.`));return}
  if(!learn.length){const b=(goal.daily?.plan||[]).find(x=>x&&x.kind==='learn'&&x.node_id),next=nextNode(goal),id=b?.node_id||goal.session?.node||next?.id,n=(goal.nodes||[]).find(x=>x.id===id);sec.append(X('p',`Hoy no respondiste preguntas. Cuando quieras, seguimos con ${n?.name||goal.goal}.`));return}
  const last=[...learn].sort((a,b)=>Number(a.timestamp??a.at)-Number(b.timestamp??b.at)).at(-1),n=(goal.nodes||[]).find(x=>x.id===last.node_id);
  sec.append(X('p',`Hoy trabajaste en ${n?.name||goal.goal}.`));return
 }
 const mostrar=[...logros.filter(x=>x.unaided),...logros.filter(x=>!x.unaided),...all.filter(x=>!x.achieved)].slice(0,2);
 const sinAyuda=mostrar.filter(x=>x.achieved&&x.unaided),avanzo=mostrar.filter(x=>!(x.achieved&&x.unaided));
 // Lote 2e C: «y N más» va en el primer grupo de logros, junto a la lista y antes de la frase de prueba.
 let pendienteMas=all.length>mostrar.length?all.length-mostrar.length:0;
 if(sinAyuda.length){const grupo=E('div');grupo.className='close-group';grupo.append(E('p','Lo que ya puedes hacer:'));for(const x of sinAyuda)grupo.append(X('p',`✓ ${x.text} · sin ayuda`,'close-item'));if(pendienteMas){grupo.append(E('p',`y ${pendienteMas} más`));pendienteMas=0}grupo.append(Object.assign(E('p',sinAyuda.every(x=>x.confirmed)?'Lo confirmaste otro día.':CLOSE_PROOF_UNAIDED),{className:'close-proof'}));sec.append(grupo)}
 if(avanzo.length){const grupo=E('div');grupo.className='close-group';grupo.append(E('p','Vas avanzando en:'));for(const x of avanzo)grupo.append(X('p',`${x.text} · ${x.achieved||!x.unaided?'con apoyo':'sin ayuda antes de la última respuesta'}`,'close-item'));if(pendienteMas){grupo.append(E('p',`y ${pendienteMas} más`));pendienteMas=0}grupo.append(Object.assign(E('p',avanzo.some(x=>x.achieved)?CLOSE_PROOF_SUPPORTED:CLOSE_PROOF_NONE),{className:'close-proof'}));sec.append(grupo)}
 if(pendienteMas)sec.append(E('p',`y ${pendienteMas} más`));
}
function placedProvenToday(goal,at=now()){const since=localDayStart(at),shown=new Set(closeCorrect(goal,at).map(e=>e.node_id));return new Set((goal.events||[]).filter(e=>e&&e.type==='PLACEMENT_SKIP'&&e.basis==='probed'&&Number(e.at)>=since&&!shown.has(e.node_id)).map(e=>e.node_id)).size}
// Pantalla de cierre (página session_close): ordenada de arriba abajo; cabe en 390×844 con tres logros.
function sessionCloseCard(box,goal,at=now()){
 briefRefillSoon(goal);
 if(closeAnsweredToday(goal,at))markSessionClosed(at);// lote 2d 6: solo una respuesta propia de hoy cierra el día (un «No sé» no)
 const sec=E('section'),rec=closeRecall(goal,at),extra=Number(goal.daily?.extra_due)||0;
 const answered=closeAnsweredToday(goal,at);sec.className='session-close';sec.append(E('h3',answered?'Listo por hoy ✓':'Sesión terminada'));
 if(rec)sec.append(E('p',`Lo recordaste ${rec.days} días después`),E('p',`${rec.name}, sin ayuda.`));
 closeAchievementLines(sec,goal,at);
 const placed=placedProvenToday(goal,at);if(placed>0)sec.append(E('p',`El diagnóstico ubicó ${placed} ${placed===1?'tema que parece que ya conoces; lo confirmaremos en los repasos.':'temas que parece que ya conoces; los confirmaremos en los repasos.'}`));
 sec.append(E('p',closeTomorrowText(closeTomorrow(goal,at))));
 if(extra>0)sec.append(E('p',extra===1?'Queda 1 repaso para otro día.':`Quedan ${extra} repasos para otro día.`));
 const terminar=B('Terminar',()=>{page='dashboard';render()});const when=E('div');sec.append(when);closeWhenBlock(when,goal,at,terminar);
 const acciones=E('div');acciones.className='close-actions';acciones.append(terminar,seguirOtroMas(goal));sec.append(acciones);
 // Lote 4 supervisión B: la oferta de misión va debajo de «Terminar» y «Seguir otros 5 minutos», como línea discreta.
 missionOfferLine(sec,goal,at);
 box.append(sec);return sec
}
// Lote 2b7 3: «Seguir otros 5 minutos» espera a la acción en curso y no se duplica con dos toques.
function seguirOtroMas(goal){const b=B('Seguir otros 5 minutos',null,true),go=answerGate(()=>[b],'',()=>{dailyMore(goal);dailyNext(goal)});b.onclick=()=>go();return b}
// Hoy cuando la sesión ya está cerrada: «Listo por hoy ✓», lo de mañana y «Seguir otros 5 minutos».
function hoyDayDone(box,goal,at=now()){
 if(closeAnsweredToday(goal,at))markSessionClosed(at);// lote 2d 6: solo una respuesta propia de hoy cierra el día (un «No sé» no)
 box.append(E('p',closeAnsweredToday(goal,at)?'Listo por hoy ✓':'Sesión terminada'),E('p',closeTomorrowText(closeTomorrow(goal,at))),seguirOtroMas(goal));
 return box
}
// Página propia de cierre (render): pantalla de estudio, sin barra de pestañas; «Hasta mañana» vuelve a Hoy.
function sessionClosePage(){const goal=g();if(!goal){page='home';render();return}app.replaceChildren();setStudyMode(true);const box=E('section');box.className='box activity-panel study-panel';app.append(box);sessionCloseCard(box,goal)}
