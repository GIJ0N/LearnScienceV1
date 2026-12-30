// code_practice_v1 (cliente): práctica de código calificada en el servidor con casos ejecutados. Solo textContent y createElement.
const CODE_VERSION='code_practice_v1',CODE_EVALUATOR='code-tests-v1';
const CODE_RUN_NOTE='Ejecuta código en tu PC: actívalo solo si eres el único que usa este servidor. Para activarlo, el dueño del servidor define LEARNSCIENCE_CODE_RUN=1 al arrancarlo.';
const CODE_KIND_LABELS={predict:'Predecir la salida',parsons:'Ordenar las líneas',write:'Escribir la función'};
let codeUI={goalId:null,nodeId:null,kind:null,item:null,result:null,answer:null};
// Salida: se compara sin espacios finales ni saltos sobrantes; cualquier otra diferencia cuenta.
function codeOutputMatches(expected,got){const norm=s=>String(s??'').replace(/\r\n/g,'\n').split('\n').map(x=>x.replace(/\s+$/,'')).join('\n').replace(/\n+$/,'');return norm(expected)===norm(got)}
// Parsons: cada línea aparece una vez, y la sangría es un entero de 0 a 3. El servidor decide si el orden pasa.
function codeParsonsOrder(ids,picks){
 const bad=()=>policyError('CODE_ORDER','Cada línea debe aparecer exactamente una vez.');
 if(!Array.isArray(picks)||picks.length!==ids.length)throw bad();
 const seen=new Set();
 return picks.map(p=>{const id=p&&p.id,indent=p&&p.indent;if(!ids.includes(id)||seen.has(id))throw bad();seen.add(id);if(!Number.isInteger(indent)||indent<0||indent>3)throw policyError('CODE_INDENT','La sangría debe ser de 0 a 3.');return {id,indent}})
}
// Sangría del editor: añade o quita cuatro espacios al inicio de la línea donde está el cursor.
function codeIndentText(value,pos,delta){
 const text=String(value??''),start=text.lastIndexOf('\n',Math.max(0,pos-1))+1;
 if(delta>0)return {text:text.slice(0,start)+'    '+text.slice(start),pos:pos+4};
 const lead=(text.slice(start).match(/^ {0,4}/)||[''])[0].length;
 return {text:text.slice(0,start)+text.slice(start+lead),pos:Math.max(start,pos-lead)}
}
// Evidencia: solo escritura, primera respuesta, sin ayuda y todos los casos. Entra por el registro local existente.
// Cada ítem tiene su propio enunciado y id: la deduplicación de éxitos por enunciado no los une.
function codeEvidenceEvent(goal,node,res,attemptId,answerText,confidence,item){
 if(!res||res.evidence_eligible!==true||res.status!=='CORRECT'||(res.help_used||0)>0||!(Number(res.code_cases)>=4))return null;
 const itemId=String(item?.item_id||res.item_id||attemptId),prompt=String(item?.prompt||'Escribir una función verificada con casos')+' ['+itemId+']';
 const activity=activityContract({prompt,activity_id:'code-'+itemId,reference:'[casos privados en el servidor]',kind:'procedure',observable_dimensions:['procedure'],difficulty_band:'standard'},node.id,'independent_practice');
 const prepared=prepareRecord(goal,node.id,'INDEPENDENT',answerText,{status:'CORRECT',error_type:'none',evaluator_version:CODE_EVALUATOR,_learner_confidence:normalizeLearnerConfidence(confidence)},0,activity,attemptId);
 prepared.event.evaluator_trust='deterministic';prepared.event.purpose='practice';prepared.event.production_kind='code_tests';prepared.event.code_practice_version=CODE_VERSION;prepared.event.code_cases=Number(res.code_cases);
 return prepared
}
function applyCodeResult(goal,node,res,attemptId,answerText,confidence,item){
 const prepared=codeEvidenceEvent(goal,node,res,attemptId,answerText,confidence,item);
 if(!prepared)return false;
 goalTransaction(goal,()=>commitRecord(goal,node.id,prepared));save();return true
}
// Estado de ejecución del servidor: se pregunta una vez. Sin ejecución no se ofrece la práctica, solo el aviso.
let codeRunState=null,codeRunChecking=false;
// Consulta directa (sin api()): no toca el estado de la tienda y solo vuelve a pintar si la pantalla de la meta sigue abierta.
function codeRunCheck(){
 if(codeRunState!==null||codeRunChecking)return;
 codeRunChecking=true;
 const settle=enabled=>{codeRunState=enabled;codeRunChecking=false;if(page==='dashboard'||page==='codigo')render()};
 fetch('/api/code/status',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json()).then(d=>settle(!!(d&&d.enabled===true))).catch(()=>settle(false));
}
// Entrada desde el mapa: solo navega; no crea nada.
function codeCard(goal){
 const box=E('section');box.className='box';
 codeRunCheck();
 if(codeRunState===null)return box;
 if(codeRunState!==true){box.append(E('p','La práctica de código está apagada en este servidor.'),E('small',CODE_RUN_NOTE));return box}
 box.append(E('p','Práctica de código: predecir una salida, ordenar líneas o escribir una función. Se corrige ejecutando casos en el servidor.'));
 box.append(B('Practicar código',()=>{codeUI={goalId:goal.id,nodeId:null,kind:null,item:null,result:null,answer:null,attemptId:null};page='codigo';render()},true));
 return box
}
function codeGoal(){return store?.goals?.find(x=>x&&x.id===codeUI?.goalId)||g()}
function codeView(){
 const goal=codeGoal();
 if(!goal){page='home';render();return}
 app.replaceChildren();nav();
 const box=block('Práctica de código · '+goal.goal,'activity-panel');
 box.append(E('small',CODE_RUN_NOTE));
 codeRunCheck();
 if(codeRunState!==true){box.append(E('p',codeRunState===null?'Comprobando la práctica de código…':'La práctica de código está apagada en este servidor.'),B('Volver',()=>{page='dashboard';render()},true));return}
 if(!codeUI.nodeId){
  box.append(E('p','Elige un tema:'));
  for(const n of (goal.nodes||[]).slice(0,12))box.append(B(n.name,()=>{codeUI={...codeUI,nodeId:n.id,kind:null,item:null,result:null};render()},true));
  box.append(B('Volver',()=>{page='dashboard';render()},true));
  return
 }
 const node=(goal.nodes||[]).find(n=>n&&n.id===codeUI.nodeId);
 if(!node){codeUI={goalId:goal.id,nodeId:null,kind:null,item:null,result:null,answer:null};render();return}
 if(!codeUI.kind){
  box.append(E('p','Tema: '+node.name));
  for(const kind of ['predict','parsons','write'])box.append(B(CODE_KIND_LABELS[kind],()=>task('Preparando tu práctica…',async()=>{
   const at=screenKey(),item=await api('/api/code/item',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,goal:goal.goal,node:{id:node.id,name:node.name,outcome:node.outcome||''},kind});
   codeUI={...codeUI,kind,item,result:null,answer:null,attemptId:newId('attempt')};renderAt(at)
  }),true));
  box.append(B('Cambiar de tema',()=>{codeUI={...codeUI,nodeId:null};render()},true));
  return
 }
 if(codeUI.result){codeResultView(box,goal,node);return}
 codeItemView(box,goal,node)
}
function codeItemView(box,goal,node){
 const item=codeUI.item;
 box.append(E('h3',CODE_KIND_LABELS[codeUI.kind]));
 box.append(X('p',item.prompt||''));
 box.append(E('small','Esta versión no da pistas. El resultado crea evidencia solo si escribes la función sin ayuda y pasan todos los casos.'));
 const attemptId=codeUI.attemptId||(codeUI.attemptId=newId('attempt'));
 const send=(payload,answerText)=>task('Comprobando…',async()=>{
  const at=screenKey(),res=await api('/api/code/check',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:item.item_id,attempt_id:attemptId,...payload});
  applyCodeResult(goal,node,res,attemptId,answerText,null,item);
  codeUI={...codeUI,result:res,answer:answerText};renderAt(at)
 });
 if(codeUI.kind==='predict'){
  box.append(X('pre',item.code));
  const out=E('textarea');out.rows=4;out.setAttribute('spellcheck','false');out.setAttribute('aria-label','Salida esperada, línea por línea');out.placeholder='Escribe la salida exacta, línea por línea';box.append(out);
  box.append(B('Comprobar',()=>{if(!out.value.trim()){note('Escribe la salida o usa «No sé».',true);return}send({output:out.value},out.value)}));
  box.append(B('No sé',()=>send({unknown:true},'No sé'),true));
 } else if(codeUI.kind==='parsons'){
  const ids=item.lines.map(x=>x.id),texts={};item.lines.forEach(x=>{texts[x.id]=x.text});
  let picks=ids.map(id=>({id,indent:0}));
  const list=E('div');
  const draw=()=>{list.replaceChildren();picks.forEach((p,i)=>{const row=E('div');row.append(X('pre','    '.repeat(p.indent)+texts[p.id]),B('Subir',()=>{if(i>0){[picks[i-1],picks[i]]=[picks[i],picks[i-1]];draw()}},true),B('Bajar',()=>{if(i<picks.length-1){[picks[i+1],picks[i]]=[picks[i],picks[i+1]];draw()}},true),B('⇥',()=>{if(p.indent<3)p.indent+=1;draw()},true),B('⇤',()=>{if(p.indent>0)p.indent-=1;draw()},true));list.append(row)})};
  draw();box.append(E('small','Ordena las líneas y elige la sangría con ⇥ y ⇤. Sin indentar, la función no se ejecuta.'),list);
  for(const t of (item.visible_tests||[]))box.append(E('small',`Caso: ${item.function}(${(t.args||[]).join(', ')}) debe dar ${t.expected}`));
  box.append(B('Comprobar orden',()=>{let order;try{order=codeParsonsOrder(ids,picks)}catch(e){note(e.message,true);return}send({order},JSON.stringify(order))}));
  box.append(B('No sé',()=>send({unknown:true},'No sé'),true));
 } else {
  const area=E('textarea');area.className='code-editor';area.setAttribute('spellcheck','false');area.setAttribute('aria-label','Código de la función');area.value=`def ${item.function}():\n    `;
  area.rows=10;
  box.append(X('pre',`Firma: ${item.function}(...)`));
  box.append(area);
  const shift=delta=>{const r=codeIndentText(area.value,area.selectionStart||0,delta);area.value=r.text;area.selectionStart=area.selectionEnd=r.pos;area.focus?.()};
  box.append(B('⇥ Sangrar',()=>shift(1),true),B('⇤ Quitar sangría',()=>shift(-1),true));
  for(const t of (item.visible_cases||[]))box.append(E('small',`Caso visible: ${item.function}(${(t.args||[]).join(', ')}) debe dar ${t.expected}`));
  if(item.hidden_count)box.append(E('small',`Hay ${item.hidden_count} casos ocultos.`));
  box.append(B('Comprobar',()=>{if(!area.value.trim()){note('Escribe la función antes de comprobar.',true);return}send({code:area.value},area.value)}));
  box.append(B('No sé',()=>send({unknown:true},'No sé'),true));
 }
 box.append(B('Salir sin responder',()=>{codeUI={...codeUI,kind:null,item:null};render()},true));
}
function codeResultView(box,goal,node){
 const r=codeUI.result;
 box.append(E('h3',r.status==='CORRECT'?'Correcto':r.status==='UNKNOWN'?'Sin respuesta; no cuenta como evidencia':'No coincide'));
 if(r.retry)box.append(E('small','Reintento: se corrige para practicar; no cambia tu primer resultado ni crea evidencia.'));
 else if(r.evidence_eligible)box.append(E('small','Cuenta como evidencia: escribiste la función sin ayuda y pasaron todos los casos.'));
 else if(codeUI.kind!=='write')box.append(E('small','Esta práctica no crea evidencia de dominio en esta versión.'));
 if(typeof r.passed==='number')box.append(E('p',`Casos que pasan: ${r.passed} de ${r.total}.`));
 if(r.run_error)box.append(E('p',r.run_error==='TIMEOUT'?'Tu programa tardó demasiado y se detuvo. Revisa si algún ciclo no termina.':'Tu programa se cerró de golpe antes de terminar.'));
 for(const c of (r.visible_results||[]))box.append(E('p',`Caso visible: ${codeUI.item.function}(${(c.args||[]).join(', ')}) esperaba ${c.expected}; obtuviste ${c.error?'un error ('+c.error+')':String(c.got)}.`));
 if(r.hidden_count)box.append(E('small',`Casos ocultos sin mostrar: ${r.hidden_count}.`));
 if(r.correct_output!==undefined&&r.correct_output!==null)box.append(E('p','Salida real del programa:'),X('pre',r.correct_output));
 if(Array.isArray(r.correct_order))box.append(E('p','Orden correcto:'),X('pre',r.correct_order.map(x=>x.text).join('\n')));
 box.append(B('Otra práctica de este tema',()=>{codeUI={...codeUI,kind:null,item:null,result:null,answer:null};render()},true));
 box.append(B('Volver al mapa',()=>{page='dashboard';render()},true));
}

if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{CODE_VERSION,CODE_EVALUATOR,CODE_RUN_NOTE,codeOutputMatches,codeParsonsOrder,codeIndentText,codeEvidenceEvent,applyCodeResult,codeCard,codeView,writtenDeterministic});}
