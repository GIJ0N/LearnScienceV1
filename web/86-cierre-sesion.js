// Lote 2 (cierre de sesión, session_close_v1): toda sesión termina en cuatro líneas: lo que ya puedes hacer, con qué prueba,
// qué viene mañana y cuándo. Solo lee lo registrado hoy: no llama al modelo, no califica y no crea evidencia ni exposición.
// «¿Cuándo?» usa el recordatorio existente (/api/reminders); «Ahora no» deja de insistir durante 7 días.
const SESSION_CLOSE_VERSION='session_close_v1',CLOSE_SNOOZE_MS=7*86400000,CLOSE_DAYS=[0,1,2,3,4,5,6],CLOSE_TIMES=['13:00','20:00'];
function closeToday(goal,at=now()){const since=localDayStart(at);return (goal.events||[]).filter(e=>e&&e.node_id&&e.type==='EVIDENCE'&&!e.audit_only&&!e.correction_of&&Number(e.timestamp??e.at)>=since)}
function closeCorrect(goal,at=now()){return closeToday(goal,at).filter(e=>resultStatus(e.result??e.status)==='CORRECT')}
// Lo que ya puedes hacer: el enunciado de capacidad de los temas acertados hoy (sin llamada nueva). Máximo tres.
function closeCanDo(goal,at=now()){const ids=[...new Set(closeCorrect(goal,at).map(e=>e.node_id))];return ids.map(id=>(goal.nodes||[]).find(n=>n.id===id)).filter(Boolean).slice(0,3).map(n=>n.outcome||n.name)}
// Prueba honesta: «sin ayuda» si hubo un acierto independiente; si no, «con apoyo». Siempre queda por confirmar otro día.
function closeProof(goal,at=now()){const ok=closeCorrect(goal,at);if(!ok.length)return 'Hoy no hubo aciertos que probar: falta confirmarlo otro día.';return ok.some(e=>e.is_independent===true&&!(Number(e.help_used)>0))?'Lo resolviste sin ayuda una vez; falta confirmarlo otro día.':'Lo resolviste con apoyo; falta confirmarlo otro día.'}
// Mañana: una pregunta que ya existe (repaso programado con pregunta, o el siguiente tema). No se califica ni cuenta como exposición.
function closeTomorrow(goal,at=now()){const r=(goal.reviews||[]).filter(x=>x&&x.question&&String(x.question.prompt||'').trim()&&Number.isFinite(x.due)&&x.due>at).sort((a,b)=>a.due-b.due)[0];if(r)return {prompt:String(r.question.prompt)};const next=nextNode(goal);if(next){const l=goal.lessons&&goal.lessons[next.id],q=l&&(l.check||l.guided);if(q&&String(q.prompt||'').trim())return {prompt:String(q.prompt)};return {topic:next.name}}return null}
function closeSnoozed(at=now()){return (Number(store.motivation?.reminder_snooze_until)||0)>at}
function closeSnooze(at=now()){store.motivation={...(store.motivation&&typeof store.motivation==='object'?store.motivation:{}),version:MOTIVATION_VERSION,reminder_snooze_until:at+CLOSE_SNOOZE_MS};save()}
function closeWhenBlock(box,goal,at=now()){
 box.append(E('small','Cuándo: cargando…'));
 api('/api/reminders/get',{}).then(d=>{box.replaceChildren();const st=d&&d.settings;if(d&&d.configured&&st&&st.enabled){box.append(E('p',`Cuándo: recordatorio a las ${String(st.hour).padStart(2,'0')}:${String(st.minute).padStart(2,'0')}.`));return}
  if(closeSnoozed(at)){box.append(E('small','Sin recordatorio por ahora.'));return}
  box.append(E('p','¿A qué hora vuelves?'));
  for(const hora of CLOSE_TIMES)box.append(B(hora,()=>task('Guardando el recordatorio…',async()=>{await api('/api/reminders/save',reminderPayload(hora,CLOSE_DAYS,false));render()})));
  box.append(B('Ahora no',()=>{closeSnooze(at);render()},true));
 }).catch(()=>{box.replaceChildren(E('small','No se pudo leer el recordatorio.'))});
 return box
}
// Lote 2b2 A/C: la pantalla de cierre de sesión es propia (sin barra de pestañas; «Hasta mañana» vuelve a Hoy).
function sessionClosePage(){const goal=g();if(!goal){page='home';render();return}app.replaceChildren();setStudyMode(true);const box=E('section');box.className='box activity-panel study-panel';app.append(box);sessionCloseCard(box,goal)}
function sessionCloseCard(box,goal,at=now()){
 markSessionClosed(at);
 const sec=E('section'),cans=closeCanDo(goal,at),focus=(goal.nodes||[]).find(n=>n.id===goal.session?.node),t=closeTomorrow(goal,at);
 sec.className='session-close';sec.append(E('h3','Sesión de hoy: cerrada'));
 sec.append(X('p',cans.length?'Lo que ya puedes hacer: '+cans.join('. ')+'.':'Hoy trabajaste en '+(focus?.name||goal.goal)+'.'),E('p',closeProof(goal,at)));
 sec.append(E('p',t?(t.prompt?'Mañana: '+t.prompt:'Mañana: '+t.topic):'Mañana: lo siguiente de tu ruta.'));
 const when=E('div');sec.append(when);closeWhenBlock(when,goal,at);
 sec.append(B('Hasta mañana',()=>{page='dashboard';render()}),B('Seguir otros 5 minutos',()=>{page='session';chooseNext(goal,{reselect:true});render()},true));
 box.append(sec);return sec
}
