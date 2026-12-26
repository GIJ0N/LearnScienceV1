// case_log_v1 (cliente): bitácora de casos reales por meta, repaso espaciado del propio caso y debrief guiado.
// Todo es formativo: nada de esto crea EVIDENCE, cobertura, placementStatuses, lecciones ni cambia el calendario de temas.
// Los mutadores no guardan ni pintan: la pantalla llama a save() y render() después.
const CASE_LOG_VERSION='case_log_v1',CASE_LOG_MAX=60,CASE_LOG_HARD_MAX=200,CASE_ARCHIVE_BATCH=10,CASE_LOG_NODES_MAX=5;
const CASE_LOG_LIMITS=Object.freeze({title:120,symptom:1000,context:600,expected:600,hypotheses:600,tests:1000,root_cause:600,action:600,would_change:600});
const CASE_DEBRIEF_LIMITS=Object.freeze({question:200,answer:600,lesson:160});
const CASE_REVIEW_OFFSETS=Object.freeze([3,10,30]),CASE_REVIEW_NO_DAYS=3;
const CASE_REVIEW_RESULTS=Object.freeze({lo_recorde:'Lo recordé',parcial:'Parcial',no:'No'});
const CASE_RECOMMENDED_PROFILES=Object.freeze(['engineering','science','conceptual']);
const CASE_LOG_NOTICE='No escribas nombres de personas, clientes ni datos confidenciales. Se guarda en tu servidor. Solo se envía a la IA si después eliges «Profundizar con el tutor».';
const CASE_FIELD_LABELS=Object.freeze([['title','Título del caso'],['symptom','Qué se observó (síntoma)'],['context','Contexto: línea, producto, condiciones'],['expected','Qué esperaba que pasara'],['hypotheses','Hipótesis que consideré'],['tests','Pruebas que hice y qué salió'],['root_cause','Causa raíz'],['action','Acción o solución'],['would_change','Qué haría distinto']]);
let bitacoraUI=null;

function caseLogList(goal){return Array.isArray(goal?.case_log)?goal.case_log:[]}
// Activos: los que cuentan para el límite de 60 y entran en repaso. Archivados: fuera del límite y del repaso, pero visibles.
function caseLogActive(goal){return caseLogList(goal).filter(r=>r&&!r.archived)}
function caseLogArchived(goal){return caseLogList(goal).filter(r=>r&&r.archived)}
function caseLogDay(at){return dailyDate(at)}
// Suma días a una fecha local YYYY-MM-DD sin pasar por la hora del día (sin saltos por cambio de horario).
function caseDateAdd(day,n){let [y,m,d]=day.split('-').map(Number),t=new Date(Date.UTC(y,m-1,d+n));return t.getUTCFullYear()+'-'+String(t.getUTCMonth()+1).padStart(2,'0')+'-'+String(t.getUTCDate()).padStart(2,'0')}
function caseLogEvent(goal,type,fields,at){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type,version:CASE_LOG_VERSION,...fields,creates_evidence:false,at})}
function caseFind(goal,id){let rec=caseLogList(goal).find(r=>r&&r.id===id);if(!rec)throw Error('Ese caso ya no existe.');return rec}
// Validación de un formulario. Devuelve los campos limpios; lanza un Error en español si algo no cumple.
function caseLogClean(input,goal){
  const label=Object.fromEntries(CASE_FIELD_LABELS);
  const out={};
  for(const [key,max] of Object.entries(CASE_LOG_LIMITS)){
    const value=String(input?.[key]??'').trim();
    if(value.length>max)throw Error(`${label[key]} no puede pasar de ${max} caracteres.`);
    out[key]=value;
  }
  if(!out.title)throw Error('El título es obligatorio.');
  if(!out.symptom)throw Error('El síntoma es obligatorio: qué se observó.');
  const raw=[...new Set(Array.isArray(input?.node_ids)?input.node_ids:[])];
  if(raw.length>CASE_LOG_NODES_MAX)throw Error(`Elige como máximo ${CASE_LOG_NODES_MAX} temas relacionados.`);
  const known=new Set((goal?.nodes||[]).map(n=>n.id));
  out.node_ids=raw.filter(id=>typeof id==='string'&&known.has(id));
  out.root_cause_unknown=input?.root_cause_unknown===true;
  if(out.root_cause_unknown)out.root_cause='';
  return out;
}
// Repaso: solo si hay causa raíz registrada. Primer repaso a los 3 días del registro.
function caseReviewStart(fields,at){return fields.root_cause?{registered:caseLogDay(at),done:0,due:caseDateAdd(caseLogDay(at),CASE_REVIEW_OFFSETS[0]),retired:false}:null}
function caseLogAdd(goal,input,at=now()){
  if(caseLogActive(goal).length>=CASE_LOG_MAX)throw Error(`Esta meta ya tiene ${CASE_LOG_MAX} casos activos; usa «Archivar casos antiguos» o borra alguno antes de registrar otro.`);
  const fields=caseLogClean(input,goal);
  const rec={id:newId('case'),created_at:at,updated_at:at,...fields,origin:input?.origin==='mission'?'mission':null,archived:false,archived_at:null,debrief:null,review:caseReviewStart(fields,at)};
  goal.case_log=[...caseLogList(goal),rec];
  caseLogEvent(goal,'CASE_LOGGED',{case_id:rec.id},at);
  return rec;
}
function caseLogEdit(goal,id,input,at=now()){
  const old=caseFind(goal,id),fields=caseLogClean(input,goal);
  const rec={...old,...fields,origin:old.origin==='mission'?'mission':null,updated_at:at,review:fields.root_cause?(old.review||caseReviewStart(fields,at)):null};
  goal.case_log=caseLogList(goal).map(r=>r.id===id?rec:r);
  caseLogEvent(goal,'CASE_EDITED',{case_id:id},at);
  return rec;
}
// Borrar exige confirmación explícita (la pantalla pregunta antes).
function caseLogDelete(goal,id,opts={},at=now()){
  if(opts?.confirmed!==true)throw Error('Confirma el borrado para quitar este caso.');
  caseFind(goal,id);
  goal.case_log=caseLogList(goal).filter(r=>r.id!==id);
  caseLogEvent(goal,'CASE_DELETED',{case_id:id},at);
  return true;
}
function caseRelatedCount(goal,nodeId){return caseLogActive(goal).filter(r=>Array.isArray(r.node_ids)&&r.node_ids.includes(nodeId)).length}
// Archivar: marca los activos más antiguos (por fecha de registro). Restaurar exige hueco en el límite de activos.
function caseLogArchiveOld(goal,at=now(),count=CASE_ARCHIVE_BATCH){
  let victims=caseLogActive(goal).sort((a,b)=>(a.created_at||0)-(b.created_at||0)).slice(0,count);
  if(!victims.length)throw Error('No hay casos activos que archivar.');
  for(let v of victims){v.archived=true;v.archived_at=at;v.updated_at=at;caseLogEvent(goal,'CASE_ARCHIVED',{case_id:v.id},at)}
  return victims.map(v=>v.id);
}
function caseLogRestore(goal,id,at=now()){
  let rec=caseFind(goal,id);
  if(!rec.archived)throw Error('Ese caso no está archivado.');
  if(caseLogActive(goal).length>=CASE_LOG_MAX)throw Error(`Ya tienes ${CASE_LOG_MAX} casos activos; archiva alguno antes de restaurar este.`);
  rec.archived=false;rec.archived_at=null;rec.updated_at=at;
  caseLogEvent(goal,'CASE_RESTORED',{case_id:id},at);
  return rec;
}
function caseReviewedToday(goal,at=now()){let day=caseLogDay(at);return (goal?.events||[]).some(e=>e&&e.type==='CASE_REVIEWED'&&caseLogDay(Number(e.at))===day)}
function caseReviewAnsweredToday(goal,caseId,at=now()){let day=caseLogDay(at);return (goal?.events||[]).some(e=>e&&e.type==='CASE_REVIEWED'&&e.case_id===caseId&&caseLogDay(Number(e.at))===day)}
function caseReviewPending(goal,caseId,at=now()){let rec=caseLogList(goal).find(r=>r.id===caseId),r=rec?.review;return Boolean(r&&!rec.archived&&!r.retired&&r.due&&r.due<=caseLogDay(at))}
// Como máximo un repaso de caso por día (local). Devuelve la lista con a lo sumo un caso.
function caseReviewDue(goal,at=now()){
  if(caseReviewedToday(goal,at))return [];
  let today=caseLogDay(at);
  return caseLogActive(goal).filter(r=>r.review&&!r.review.retired&&r.review.due&&r.review.due<=today).sort((a,b)=>a.review.due<b.review.due?-1:a.review.due>b.review.due?1:0).slice(0,1);
}
// Autoevaluación: «Lo recordé» y «Parcial» avanzan el calendario; «No» vuelve a +3 días; tras 3 repasos se retira.
function caseReviewAnswer(goal,id,result,at=now()){
  const rec=caseFind(goal,id),r=rec.review;
  if(!r||rec.archived||r.retired||!r.due||r.due>caseLogDay(at))throw Error('Este caso no tiene repaso pendiente.');
  if(!Object.prototype.hasOwnProperty.call(CASE_REVIEW_RESULTS,result))throw Error('Resultado de repaso no válido.');
  if(caseReviewedToday(goal,at))throw Error('Ya hiciste un repaso de caso hoy.');
  let today=caseLogDay(at);
  r.done+=1;
  if(r.done>=CASE_REVIEW_OFFSETS.length){r.retired=true;r.due=null}
  else if(result==='no')r.due=caseDateAdd(today,CASE_REVIEW_NO_DAYS);
  else{let sched=caseDateAdd(r.registered,CASE_REVIEW_OFFSETS[r.done]);r.due=sched>today?sched:caseDateAdd(today,1)}
  caseLogEvent(goal,'CASE_REVIEWED',{case_id:id,result},at);
  return rec;
}
// Debrief: 2 o 3 preguntas (servidor), respuestas opcionales y lecciones (servidor, solo con lo escrito por el aprendiz).
function caseDebriefQuestions(goal,id,questions,at=now()){
  const rec=caseFind(goal,id);
  if(rec.debrief)throw Error('Este caso ya tiene debrief.');
  const qs=(Array.isArray(questions)?questions:[]).map(x=>String(x??'').trim());
  if(qs.length<2||qs.length>3)throw Error('El debrief debe traer de 2 a 3 preguntas.');
  for(const q of qs){if(!q)throw Error('Una pregunta del debrief llegó vacía.');if(q.length>CASE_DEBRIEF_LIMITS.question)throw Error(`Cada pregunta del debrief puede tener máximo ${CASE_DEBRIEF_LIMITS.question} caracteres.`)}
  if(new Set(qs.map(q=>q.toLowerCase())).size!==qs.length)throw Error('Las preguntas del debrief deben ser distintas.');
  rec.debrief={questions:qs,answers:[],lessons:[],closed:false};rec.updated_at=at;
  caseLogEvent(goal,'CASE_DEBRIEF_QUESTIONS',{case_id:id,count:qs.length},at);
  return rec;
}
function caseDebriefAnswers(goal,id,answers,at=now()){
  const rec=caseFind(goal,id),d=rec.debrief;
  if(!d||d.closed)throw Error('Este debrief ya está cerrado o no existe.');
  const list=(Array.isArray(answers)?answers:[]).map(x=>String(x??'').trim());
  if(list.length>d.questions.length)throw Error('Hay más respuestas que preguntas.');
  for(const a of list)if(a.length>CASE_DEBRIEF_LIMITS.answer)throw Error(`Cada respuesta puede tener máximo ${CASE_DEBRIEF_LIMITS.answer} caracteres.`);
  d.answers=d.questions.map((_,i)=>list[i]||'');
  rec.updated_at=at;
  caseLogEvent(goal,'CASE_DEBRIEF_ANSWERED',{case_id:id,answered:d.answers.filter(Boolean).length},at);
  return rec;
}
function caseDebriefLessons(goal,id,lessons,at=now()){
  const rec=caseFind(goal,id),d=rec.debrief;
  if(!d||d.closed)throw Error('Este debrief ya está cerrado o no existe.');
  const list=(Array.isArray(lessons)?lessons:[]).map(x=>String(x??'').trim());
  if(list.length<2||list.length>4)throw Error('El cierre debe traer de 2 a 4 lecciones.');
  for(const l of list){if(!l)throw Error('Una lección llegó vacía.');if(l.length>CASE_DEBRIEF_LIMITS.lesson)throw Error(`Cada lección puede tener máximo ${CASE_DEBRIEF_LIMITS.lesson} caracteres.`)}
  d.lessons=list;d.closed=true;rec.updated_at=at;
  caseLogEvent(goal,'CASE_DEBRIEF_CLOSED',{case_id:id,lessons:list.length},at);
  return rec;
}
// Peticiones al servidor. El caso viaja como dato; el servidor valida perfil, meta y cada respuesta del modelo.
function caseLogPayload(goal,rec){
  return {goal_id:goal.id,domain_profile:domainProfileOf(goal),case:{id:rec.id,origin:rec.origin==='mission'?'mission':null,title:rec.title,symptom:rec.symptom,context:rec.context,expected:rec.expected,hypotheses:rec.hypotheses,tests:rec.tests,root_cause:rec.root_cause,action:rec.action,would_change:rec.would_change,node_ids:[...(rec.node_ids||[])]}};
}
async function caseDebriefRequest(goal,rec){let d=await api('/api/case-log/debrief',caseLogPayload(goal,rec));if(!Array.isArray(d?.questions))throw Error('El tutor no devolvió preguntas.');return d.questions}
async function caseCloseRequest(goal,rec,questions,answers){let d=await api('/api/case-log/close',{...caseLogPayload(goal,rec),questions:[...questions],answers:[...answers]});if(!Array.isArray(d?.lessons))throw Error('El tutor no devolvió lecciones.');return d.lessons}

// Pantallas. Cada una pinta desde la meta guardada; las acciones llaman a save() y render().
function caseLogGoal(){return store.goals.find(x=>x&&x.id===bitacoraUI?.goalId)||g()}
function caseLogGoto(p,ui={}){bitacoraUI={...(bitacoraUI||{}),...ui};page=p;render()}
function caseLogCard(goal){
  let box=E('section');box.className='box';
  box.append(E('p',`Mis casos reales: ${caseLogActive(goal).length}`));
  if(CASE_RECOMMENDED_PROFILES.includes(domainProfileOf(goal)))box.append(E('small','Recomendado para tu tipo de tema: registra los incidentes reales que vivas.'));
  box.append(B('Mis casos',()=>caseLogGoto('bitacora',{goalId:goal.id,node:null,query:''}),true),B('Registrar un caso real',()=>caseQuickGoto(goal.id),true));
  return box;
}
function caseRelatedLine(goal,nodeId){
  let n=caseRelatedCount(goal,nodeId);
  if(!n)return null;
  return B(`Casos relacionados: ${n}`,()=>caseLogGoto('bitacora',{goalId:goal.id,node:nodeId,query:''}),true);
}
function bitacoraView(){
  let goal=caseLogGoal();if(!goal){page='home';render();return}
  let ui=bitacoraUI||{};
  app.replaceChildren();nav();
  let box=block('Mis casos reales · '+goal.goal);
  box.append(E('small',CASE_LOG_NOTICE));
  box.append(B('Registrar un caso real',()=>caseQuickGoto(goal.id)),B('Volver',()=>{page='dashboard';render()},true));// Lote 3d 7: el caso rápido
  let q=E('input');q.placeholder='Buscar en título, síntoma o causa';q.value=ui.query||'';
  let sel=E('select');let all=E('option','Todos los temas');all.value='';sel.append(all);
  for(let n of goal.nodes||[]){let o=E('option',n.name);o.value=n.id;if(ui.node===n.id)o.selected=true;sel.append(o)}
  let list=E('div');
  let draw=()=>{
    list.replaceChildren();
    let text=q.value.trim().toLowerCase(),node=sel.value;
    let rows=caseLogActive(goal).filter(r=>(!node||(r.node_ids||[]).includes(node))&&(!text||`${r.title} ${r.symptom} ${r.root_cause}`.toLowerCase().includes(text)))
      .sort((a,b)=>(b.created_at||0)-(a.created_at||0));
    if(!rows.length)list.append(E('p',caseLogActive(goal).length?'Ningún caso coincide con el filtro.':'Aún no tienes casos activos.'));
    for(let r of rows){
      let row=E('p',`${caseLogDay(r.created_at)} · ${r.title}${r.review&&!r.review.retired?' · repaso: '+r.review.due:''}`);
      list.append(row,B('Abrir',()=>caseLogGoto('bitacora_view',{goalId:goal.id,caseId:r.id})));
    }
  };
  q.addEventListener('input',()=>{bitacoraUI={...bitacoraUI,query:q.value};draw()});
  sel.addEventListener('change',()=>{bitacoraUI={...bitacoraUI,node:sel.value||null};draw()});
  box.append(q,sel,list);draw();
  if(caseLogActive(goal).length>=CASE_LOG_MAX)box.append(E('p',`Tienes ${CASE_LOG_MAX} casos activos, el máximo.`),B('Archivar casos antiguos',()=>{try{caseLogArchiveOld(goal,now());save();render()}catch(e){note(e.message||String(e),true)}}));
  let trimmed=(goal.events||[]).filter(e=>e&&e.type==='CASE_TRIMMED').reduce((n,e)=>n+Number(e.removed||0),0);
  if(trimmed)box.append(E('small',`Se recortaron ${trimmed} casos archivados antiguos para respetar el total de ${CASE_LOG_HARD_MAX}.`));
  let archived=caseLogArchived(goal).sort((a,b)=>(b.created_at||0)-(a.created_at||0));
  box.append(E('p',`Archivados (${archived.length})`));
  if(!archived.length)box.append(E('small','No tienes casos archivados.'));
  for(let r of archived)box.append(E('small',`${caseLogDay(r.created_at)} · ${r.title}`),B('Abrir',()=>caseLogGoto('bitacora_view',{goalId:goal.id,caseId:r.id}),true),B('Restaurar',()=>{try{caseLogRestore(goal,r.id,now());save();render()}catch(e){note(e.message||String(e),true)}},true));
}
function bitacoraFormView(){
  let goal=caseLogGoal();if(!goal){page='home';render();return}
  let ui=bitacoraUI||{},existing=ui.caseId?caseLogList(goal).find(r=>r.id===ui.caseId):null;
  app.replaceChildren();nav();
  let box=block(existing?'Editar caso':'Registrar un caso real');
  box.append(E('small',CASE_LOG_NOTICE));
  let fields={};
  for(let [key,text] of CASE_FIELD_LABELS){
    let el=E(key==='title'?'input':'textarea');el.value=existing?.[key]||ui.prefill?.[key]||'';el.maxLength=CASE_LOG_LIMITS[key];fields[key]=el;
    box.append(E('p',text),el);
  }
  let unknown=E('input');unknown.type='checkbox';unknown.checked=Boolean(existing?.root_cause_unknown||ui.prefill?.root_cause_unknown);
  box.append(E('p','La causa raíz no se encontró'),unknown);
  let picks=[];
  box.append(E('p','Temas relacionados (máximo '+CASE_LOG_NODES_MAX+')'));
  for(let n of goal.nodes||[]){let c=E('input');c.type='checkbox';c.value=n.id;c.checked=(existing?.node_ids||[]).includes(n.id);picks.push(c);box.append(X('small',n.name),c)}
  // Sin título o sin síntoma el botón queda deshabilitado (son obligatorios): no repite el mismo aviso al tocarlo.
  const guardarCaso=B('Guardar caso',()=>{
    try{
      let input={node_ids:picks.filter(c=>c.checked).map(c=>c.value),root_cause_unknown:unknown.checked};
      for(let key of Object.keys(CASE_LOG_LIMITS))input[key]=fields[key].value;
      input.origin=ui.prefill?.origin==='mission'?'mission':null;
      let rec=existing?caseLogEdit(goal,existing.id,input):caseLogAdd(goal,input);
      save();caseLogGoto('bitacora_view',{goalId:goal.id,caseId:rec.id});
    }catch(e){note(e.message||String(e),true)}
  });
  const faltaCaso=E('small');faltaCaso.className='field-hint';
  const sincronizarGuardarCaso=()=>{const sinTitulo=!fields.title.value.trim(),sinSintoma=!fields.symptom.value.trim();guardarCaso.disabled=sinTitulo||sinSintoma;faltaCaso.textContent=sinTitulo?'Falta: escribe el título.':sinSintoma?'Falta: escribe qué se observó.':''};
  for(const key of ['title','symptom'])fields[key].addEventListener('input',sincronizarGuardarCaso);
  sincronizarGuardarCaso();
  box.append(faltaCaso,guardarCaso,B('Cancelar',()=>caseLogGoto(existing?'bitacora_view':'bitacora',{goalId:goal.id}),true));
}
// Confirmación propia antes de enviar: muestra qué texto del caso sale a Gemini. Nada sale hasta «Enviar al tutor».
function caseDebriefConfirm(goal,rec){
  const panel=E('div');panel.className='close-actions';
  panel.append(E('p','Esto envía el texto de tu caso a Gemini (Google).'),E('p','Se enviará exactamente esto:'));
  for(const [key,label] of CASE_FIELD_LABELS)if(rec[key])panel.append(E('small',label+': '+rec[key]));
  const temas=(rec.node_ids||[]).map(id=>(goal.nodes||[]).find(n=>n.id===id)?.name).filter(Boolean);
  if(temas.length)panel.append(E('small','Temas relacionados: '+temas.join('; ')));
  panel.append(B('Enviar al tutor',async()=>{try{let qs=await caseDebriefRequest(goal,rec);caseDebriefQuestions(goal,rec.id,qs,now());save();render()}catch(e){note(e.message||String(e),true)}}),B('Cancelar',()=>render(),true));
  return panel;
}
function caseDebriefPanel(box,goal,rec){
  let d=rec.debrief;
  if(!d){
    if(rec.origin==='mission'){box.append(E('small','Este caso viene de una misión: no se envía a la IA.'));return}
    box.append(E('small','El tutor hace 2 o 3 preguntas sobre el caso. Tu caso ya está guardado aunque esto falle.'));
    const go=B('Profundizar con el tutor',()=>{go.remove();box.append(caseDebriefConfirm(goal,rec))});
    box.append(go);
    return;
  }
  box.append(E('p','Debrief'));
  if(!d.closed){
    let inputs=d.questions.map((q,i)=>{let a=E('textarea');a.value=d.answers[i]||'';a.maxLength=CASE_DEBRIEF_LIMITS.answer;const ddp=activeProfile?.profile_id||goal.profile_id,ddk='bitacora:debrief:'+rec.id+':'+i;if(!d.answers[i])a.value=draftLoad(ddp,ddk)||'';a.oninput=()=>draftSave(ddp,ddk,a.value);box.append(E('p',q),a);return a});
    box.append(B('Guardar respuestas',()=>{try{caseDebriefAnswers(goal,rec.id,inputs.map(a=>a.value),now());save();render()}catch(e){note(e.message||String(e),true)}},true));
    box.append(B('Cerrar debrief',async()=>{
      try{
        let lessons=await caseCloseRequest(goal,rec,d.questions,inputs.map(a=>a.value.trim()));
        caseDebriefAnswers(goal,rec.id,inputs.map(a=>a.value),now());
        caseDebriefLessons(goal,rec.id,lessons,now());save();render();
      }catch(e){note(e.message||String(e),true)}
    }));
    return;
  }
  box.append(E('p','Lecciones para la próxima vez:'));
  for(let l of d.lessons)box.append(E('p','· '+l));
  box.append(E('small','Las causas marcadas como «posible» no las confirmaste tú.'));
}
function bitacoraDetailView(){
  let goal=caseLogGoal(),rec=goal&&caseLogList(goal).find(r=>r.id===bitacoraUI?.caseId);
  if(!goal||!rec){caseLogGoto('bitacora',{caseId:null});return}
  app.replaceChildren();nav();
  let box=block(rec.title);
  box.append(B('Volver a mis casos',()=>caseLogGoto('bitacora',{caseId:null}),true));
  for(let [key,text] of CASE_FIELD_LABELS.slice(1))if(rec[key])box.append(E('p',`${text}: ${rec[key]}`));
  let names=(rec.node_ids||[]).map(id=>(goal.nodes||[]).find(n=>n.id===id)?.name).filter(Boolean);
  if(names.length)box.append(E('small','Temas: '+names.join(', ')));
  if(rec.review)box.append(E('small',rec.review.retired?'Repaso completado.':'Próximo repaso: '+rec.review.due));
  box.append(B('Editar',()=>caseLogGoto('bitacora_form',{goalId:goal.id,caseId:rec.id}),true));
  box.append(B('Borrar caso',()=>{if(!confirm('¿Borrar este caso? Se quita de tu bitácora.'))return;try{caseLogDelete(goal,rec.id,{confirmed:true});save();caseLogGoto('bitacora',{caseId:null})}catch(e){note(e.message||String(e),true)}},true));
  caseDebriefPanel(box,goal,rec);
}
function caseReviewView(){
  let ui=bitacoraUI||{},goal=caseLogGoal(),rec=goal&&caseLogList(goal).find(r=>r.id===ui.caseId);
  if(!goal||!rec){page='session';render();return}
  let box=studyBlock(goal,'Repasa tu caso');
  if(ui.phase!=='compare'){
    box.append(E('p','Síntoma: '+rec.symptom));
    if(rec.context)box.append(E('p','Contexto: '+rec.context));
    box.append(E('p','¿Cuál fue la causa y qué revisarías primero?'));
    let a=E('textarea');a.maxLength=CASE_DEBRIEF_LIMITS.answer;a.value=ui.answer||'';const bdp=activeProfile?.profile_id||goal.profile_id,bdk='bitacora:answer:'+rec.id;if(!ui.answer)a.value=draftLoad(bdp,bdk)||'';a.oninput=()=>draftSave(bdp,bdk,a.value);box.append(a);
    box.append(B('Ver mi registro original',()=>{bitacoraUI={...bitacoraUI,phase:'compare',answer:a.value};render()}));
    return;
  }
  box.append(E('p','Tu respuesta: '+(ui.answer||'(sin escribir)')));
  box.append(E('p','Causa raíz registrada: '+(rec.root_cause||'no se encontró')));
  if(rec.action)box.append(E('p','Acción: '+rec.action));
  if(rec.would_change)box.append(E('p','Qué harías distinto: '+rec.would_change));
  box.append(E('p','¿Lo recordaste?'));
  for(let key of Object.keys(CASE_REVIEW_RESULTS))box.append(B(CASE_REVIEW_RESULTS[key],()=>{
    try{caseReviewAnswer(goal,rec.id,key,now());dailySync(goal);save();bitacoraUI=null;page='session';render()}catch(e){note(e.message||String(e),true)}
  },key!=='lo_recorde'));
}

function setBitacoraUIForTests(value){bitacoraUI=value;return bitacoraUI}
if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{caseDebriefPanel,CASE_LOG_VERSION,CASE_LOG_MAX,CASE_LOG_LIMITS,CASE_DEBRIEF_LIMITS,CASE_REVIEW_OFFSETS,CASE_REVIEW_RESULTS,caseLogList,caseLogActive,caseLogArchived,caseLogArchiveOld,caseLogRestore,caseLogClean,caseLogAdd,caseLogEdit,caseLogDelete,caseRelatedCount,caseReviewDue,caseReviewAnswer,caseReviewedToday,caseReviewAnsweredToday,caseReviewPending,caseDebriefQuestions,caseDebriefAnswers,caseDebriefLessons,caseDebriefRequest,caseCloseRequest,caseLogPayload,caseLogCard,caseRelatedLine,buildDailyPlan,ensureDaily,dailySync,dailyRun,dailyDate,bitacoraView,bitacoraFormView,bitacoraDetailView,caseReviewView,setBitacoraUIForTests});}
