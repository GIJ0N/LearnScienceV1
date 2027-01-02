// Lote 2c «Tengo prisa» (brief_quick_v1): tres preguntas de opción múltiple sin esperar al modelo.
// La clave vive en el servidor: /api/brief/next no la envía y /api/brief/answer la revela solo tras responder.
// La sesión rápida no llama al modelo, no crea evidencia, no mueve repasos ni cobertura. Sí marca el día como cerrado (racha).
// La reserva se rellena con UNA llamada al cerrar una sesión normal (solo si queda cuota); si falla, nadie lo ve.
const BRIEF_VERSION='brief_quick_v1',BRIEF_PICK_UI=3,BRIEF_KEY_PREFIX='ruta.brief.asked.';
let briefState=null;
const briefInfo={};
function briefLoadInfo(goal){
 if(!goal)return;
 api('/api/brief/status',{goal_id:goal.id}).then(d=>{briefInfo[goal.id]={reserve:Number(d.reserve)||0,calls_left:Number(d.calls_left),can_refill:d.can_refill===true,at:now()};if(page==='dashboard')render()}).catch(()=>{const old=briefInfo[goal.id];briefInfo[goal.id]=old&&!old.failed&&dailyDate(old.at)===dailyDate(now())?{...old,at:now(),loading:false}:{reserve:0,calls_left:null,can_refill:false,at:now(),failed:true}});
}
// Hoy: sin llamadas de hoy, el botón principal ofrece las preguntas rápidas o dice que vuelva mañana. Nunca muestra un error.
// Lote 2e 13: el botón dice cuántas preguntas hay de verdad («1 pregunta rápida» si solo hay una).
function briefLabel(n){return (n===1?'1 pregunta rápida':n+' preguntas rápidas')+' (sin gastar llamadas)'}
function briefQuotaView(goal){
 const info=briefInfo[goal.id];
 if(info===undefined){briefInfo[goal.id]=null;briefLoadInfo(goal);return {}}
 // Lote 2f 6: la cuota y la reserva se piden de nuevo cuando cambia el día; la vista de hoy muestra el dato de hoy.
  // También tras un minuto: lo gastado al estudiar cambia la cuenta, y los avisos de cuota dependen de ella.
 if(info&&!info.loading&&(dailyDate(info.at)!==dailyDate(now())||now()-info.at>60000)){info.loading=true;briefLoadInfo(goal)}
 if(!info||info.failed||!(info.calls_left===0)||expertToday(goal,'mission'))return {};// la misión de hoy no usa la IA
 if(info.reserve>=1)return {primary:B(briefLabel(Math.min(info.reserve,BRIEF_PICK_UI)),()=>briefStart(goal)),line:'Hoy ya se usó el límite gratis de la IA; mañana se renueva.',hidePrimary:false};
 return {line:'Por hoy ya no hay llamadas; vuelve mañana.',hidePrimary:true};
}
// Al cerrar una sesión normal: una sola petición al día y solo si hace falta reserva. Sin espera ni error visible.
function briefRefillSoon(goal){
 if(!goal||!Array.isArray(goal.nodes))return;
 const day=dailyDate(now()),key=BRIEF_KEY_PREFIX+goal.id+'.'+day;
 try{if(localStorage.getItem(key))return;localStorage.setItem(key,'1')}catch{}
 const taught=Object.keys(goal.lessons||{}).filter(id=>goal.nodes.some(n=>n.id===id)).slice(0,6);
 if(!taught.length)return;
 api('/api/brief/refill',{goal_id:goal.id,goal:goal.goal,node_ids:taught,nodes:goal.nodes.map(n=>({id:n.id,name:n.name,outcome:n.outcome,prerequisites:Array.isArray(n.prerequisites)?n.prerequisites:[]}))}).then(()=>briefLoadInfo(goal)).catch(()=>{});
}
function briefStart(goal){
 briefState={goal_id:goal.id,status:'loading',items:[],index:0,results:[]};
 page='rapida';render();
 api('/api/brief/next',{goal_id:goal.id}).then(d=>{
  if(!briefState||briefState.goal_id!==goal.id)return;
  const items=Array.isArray(d.items)?d.items.slice(0,BRIEF_PICK_UI):[];
  briefState={...briefState,status:items.length?'ready':'none',items};
  if(page==='rapida')render();
 }).catch(()=>{if(briefState&&briefState.goal_id===goal.id){briefState={...briefState,status:'none'};if(page==='rapida')render()}});
}
function briefAnswerView(box,goal,item){
 let chosen=null,feedback=E('div'),send=null;
 const options=item.options.map(o=>{const b=B('',()=>{chosen=o.id;options.forEach(x=>{x.className='option-card'+(x===b?' is-selected':'')});send.disabled=false},true);richInto(b,`${o.id}) ${o.text}`);b.className='option-card';return b});
 send=B('Responder',answerTap('',async()=>{
  const res=await api('/api/brief/answer',{goal_id:goal.id,item_id:item.item_id,selected_option_id:chosen});
  // Lote 2e 15 b: la correcta en verde con ✓ y la elegida fallada, igual que en el resto de preguntas; el veredicto es el título.
  markOptionResult(options,item.options,chosen,res);send.hidden=true;
  const ok=res.status==='CORRECT';
  feedback.replaceChildren(E('h3',ok?'Correcto.':'No coincide.'));
  if(!ok&&res.why)feedback.append(X('p','Idea a revisar: '+res.why));
  if(res.explanation)feedback.append(X('p',res.explanation));
  briefState.results.push({item_id:item.item_id,status:res.status});
  const last=briefState.index>=briefState.items.length-1;
  feedback.append(B(last?'Ver el cierre':'Siguiente',()=>{briefState.index+=1;render()}));
 }));
 send.disabled=true;
 box.append(X('h3',item.prompt),...options,send,feedback);
}
function briefClose(goal,box){
 const at=now(),correct=briefState.results.filter(r=>r.status==='CORRECT').length,total=briefState.results.length;
 markSessionClosed(at);
 briefLoadInfo(goal); // Lote 2f 6: tras una sesión rápida Hoy muestra la reserva que queda, no la de antes.
 box.append(E('h3','Sesión rápida terminada'),E('p',`${correct} de ${total} ${correct===1?'correcta':'correctas'}.`),E('p','No cuenta como prueba de dominio ni cambia tus repasos.'),E('p',closeTomorrowText(closeTomorrow(goal,at))));
 const when=E('div');box.append(when);closeWhenBlock(when,goal,at);
 box.append(B('Terminar',()=>{briefState=null;page='dashboard';render()}));
}
function briefPage(){
 const goal=g();if(!goal||!briefState||briefState.goal_id!==goal.id){page='dashboard';render();return}
 app.replaceChildren();setStudyMode(true);
 const box=E('section');box.className='box activity-panel study-panel';app.append(box);
 if(briefState.status==='loading'){box.append(E('p','Preparando tres preguntas…'));return}
 if(briefState.status==='none'){
  box.append(E('h3','Hoy no tengo preguntas guardadas'),E('p','Puedes hacer una sesión normal de unos 5 minutos.'),B('Empezar · unos 5 minutos',()=>{briefState=null;hoyStart(goal)}),B('Volver a Hoy',()=>{briefState=null;page='dashboard';render()},true));
  return;
 }
 if(briefState.index>=briefState.items.length){briefClose(goal,box);return}
 const item=briefState.items[briefState.index];
 box.append(E('small',`Pregunta ${briefState.index+1} de ${briefState.items.length}`));
 briefAnswerView(box,goal,item);
}
// Lote 2f 6: al volver a la pestaña, Hoy vuelve a pedir la cuota y la reserva (p. ej. tras cambiar de día mientras la app estaba abierta).
if(typeof document!=='undefined'&&document&&typeof document.addEventListener==='function')document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;const goal=typeof g==='function'?g():null;if(goal&&page==='dashboard')briefLoadInfo(goal)});
