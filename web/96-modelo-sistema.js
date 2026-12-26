// system_model_v1 (cliente): modelo causal del sistema por meta y preguntas «¿qué pasa si…?».
// El modelo lo propone el tutor, pero su clave es «del modelo»: nada de esto crea EVIDENCE, cobertura, repasos ni calendario.
// Las predicciones son comprensión del sistema (práctica): se registran como SYSTEM_PREDICTION con creates_evidence:false.
// Las funciones de cadenas, claves y registro son puras (sin DOM) para que los tests de Node las lean de app.js.
const SYSTEM_MODEL_VERSION='system_model_v1',SYS_MAX_PREDICTIONS=8,SYS_CHAIN_MAX=3,SYS_NOTE_MAX=200;
const SYS_OPTIONS=Object.freeze(['sube','baja','no cambia','depende']);
const SYS_TYPE_ORDER=Object.freeze(['entrada','proceso','resultado','calidad','costo']);
const SYS_TYPE_LABEL=Object.freeze({entrada:'Entradas',proceso:'Proceso',resultado:'Resultados',calidad:'Calidad',costo:'Costos'});
const SYS_NOTICE='Modelo general del proceso, propuesto por el tutor. Si tu planta no funciona así, márcalo: esa relación deja de usarse en las preguntas.';
const SYS_PRACTICE_NOTICE='Comprensión del sistema (práctica): no cuenta como dominio del tema.';
let sysUI=null;

function sysModel(goal){return goal&&goal.system_model&&goal.system_model.schema_version===SYSTEM_MODEL_VERSION?goal.system_model:null}
function sysRelKey(r){return `${r.from}>${r.to}`}
function sysFlaggedKeys(model){return new Set((model?.flags||[]).map(f=>`${f.from}>${f.to}`))}
function sysActiveRelations(model){let off=sysFlaggedKeys(model);return (model?.relations||[]).filter(r=>!off.has(sysRelKey(r)))}
function sysVar(model,id){return (model?.variables||[]).find(v=>v.id===id)||null}
function sysIsResult(v){return v&&(v.type==='resultado'||v.type==='calidad')}

// Cadenas dirigidas de 1 a SYS_CHAIN_MAX relaciones no marcadas, sin repetir variables.
// sign es el producto de los signos de todas las relaciones de la cadena: un signo intermedio cuenta.
function sysChains(model,fromId){
  let rels=sysActiveRelations(model).filter(r=>r.incierta!==true),out=[];  // inciertas: nunca entran en una pregunta
  function walk(vars,chainRels){
    if(chainRels.length>0)out.push({vars:[...vars],rels:[...chainRels],sign:chainRels.reduce((s,r)=>s*(r.sign==='-'?-1:1),1)>0?'+':'-'});
    if(chainRels.length>=SYS_CHAIN_MAX)return;
    for(let r of rels){
      if(r.from!==vars.at(-1)||vars.includes(r.to))continue;
      walk([...vars,r.to],[...chainRels,r]);
    }
  }
  walk([fromId],[]);
  return out;
}

// Pregunta para una variable de origen y una de resultado. Null si no hay cadena (p. ej., todas las relaciones están marcadas).
// Clave: si las cadenas hacia el destino tienen signos opuestos, «depende»; si no, el signo común.
function sysQuestionFor(model,sourceId,targetId){
  let source=sysVar(model,sourceId),target=sysVar(model,targetId);
  if(!source||!target||!sysIsResult(target)||sourceId===targetId)return null;
  let chains=sysChains(model,sourceId).filter(c=>c.vars.at(-1)===targetId);
  if(!chains.length)return null;
  let signs=new Set(chains.map(c=>c.sign));
  let key=signs.size>1?'depende':chains[0].sign==='+'?'sube':'baja';
  let id=`${sourceId}>${targetId}|`+chains.map(c=>c.rels.map(sysRelKey).join('+')).join(',');
  return {id,source:{id:source.id,name:source.name},target:{id:target.id,name:target.name},chains,key,options:[...SYS_OPTIONS],
    prompt:`Si ${source.name} sube, ¿qué pasa con ${target.name}?`,
    explanation:chains.map(c=>c.vars.map(id=>sysVar(model,id)?.name||id).join(' → ')+' · '+c.rels.map(r=>r.note).join(' · ')).join(' || ')};
}

// Primera pregunta disponible en orden del modelo; pick elige otro origen o destino de forma determinista.
function sysAllQuestions(model){
  let sources=(model?.variables||[]).filter(v=>v.type==='entrada'||v.type==='proceso');
  let out=[];
  for(let s of sources)for(let t of (model?.variables||[]).filter(sysIsResult)){let q=sysQuestionFor(model,s.id,t.id);if(q)out.push(q)}
  return out;
}
function sysQuestion(model,pick=0){
  let all=sysAllQuestions(model);
  if(!all.length)return null;
  return all[((pick%all.length)+all.length)%all.length];
}

// Diagnóstico: un síntoma de un modo de falla y cuatro variables. Una es del modo (la clave); las otras tres no.
function sysDiagnosticQuestion(model,modeIndex,pick=0){
  let mode=(model?.failure_modes||[])[modeIndex];
  if(!mode)return null;
  let inMode=mode.variables.filter(id=>sysVar(model,id));
  let outside=(model.variables||[]).map(v=>v.id).filter(id=>!mode.variables.includes(id));
  if(!inMode.length||outside.length<3)return null;
  let correct=inMode[((pick%inMode.length)+inMode.length)%inMode.length];
  let start=((pick%outside.length)+outside.length)%outside.length;
  let distract=[0,1,2].map(i=>outside[(start+i)%outside.length]);
  let ids=[...distract];ids.splice(((pick%4)+4)%4,0,correct);
  return {id:`diag:${modeIndex}:${ids.join(',')}`,mode:mode.name,symptom:mode.symptom,options:ids.map(id=>({id,name:sysVar(model,id).name})),key:correct};
}

// Vista agrupada por tipo, en orden fijo. Siempre devuelve los cinco tipos.
function sysColumns(model){let cols={};for(let t of SYS_TYPE_ORDER)cols[t]=(model?.variables||[]).filter(v=>v.type===t);return cols}

function sysAccuracy(goal){
  let ev=(goal?.events||[]).filter(e=>e&&e.type==='SYSTEM_PREDICTION');
  let correct=ev.filter(e=>e.correct===true).length;
  return {total:ev.length,correct,rate:ev.length?Math.round(100*correct/ev.length):null};
}

function sysEvent(goal,type,fields,at=now()){
  goal.events=Array.isArray(goal.events)?goal.events:[];
  goal.events.push({type,version:SYSTEM_MODEL_VERSION,...fields,creates_evidence:false,at});
}

// Marca una relación como «En mi planta no es así». La nota es obligatoria y de máximo 200 caracteres.
function sysFlagRelation(goal,fromId,toId,noteText,at=now()){
  let model=sysModel(goal);
  if(!model)throw Error('Este tema aún no tiene modelo del sistema.');
  let rel=model.relations.find(r=>r.from===fromId&&r.to===toId);
  if(!rel)throw Error('Esa relación no existe en el modelo.');
  let note=String(noteText??'').trim();
  if(!note)throw Error('Escribe una nota breve sobre por qué no aplica en tu planta.');
  if(note.length>SYS_NOTE_MAX)throw Error(`La nota puede tener máximo ${SYS_NOTE_MAX} caracteres.`);
  model.flags=Array.isArray(model.flags)?model.flags:[];
  if(model.flags.some(f=>f.from===fromId&&f.to===toId))throw Error('Esa relación ya está marcada.');
  model.flags.push({from:fromId,to:toId,note,at});
  sysEvent(goal,'SYSTEM_MODEL_FLAG',{from:fromId,to:toId},at);
  return model.flags.at(-1);
}

// Regenerar: sustituye el modelo y descarta las marcas del anterior (la pantalla pide confirmación antes).
function sysSetModel(goal,model,at=now()){
  goal.system_model={...model,schema_version:SYSTEM_MODEL_VERSION,flags:[]};
  sysEvent(goal,'SYSTEM_MODEL_CREATED',{relations:model.relations.length,variables:model.variables.length},at);
  return goal.system_model;
}

// Límite de 8 preguntas por día local, contado desde los eventos guardados (reentrar en la pantalla no lo reinicia).
function sysPredictionsToday(goal,at=now()){
  let day=dailyDate(at);
  return (goal?.events||[]).filter(e=>e&&e.type==='SYSTEM_PREDICTION'&&dailyDate(Number(e.at))===day).length;
}
function sysCanAsk(goal,at=now()){return sysPredictionsToday(goal,at)<SYS_MAX_PREDICTIONS}
// Una pregunta respondida hoy no se responde otra vez ni cuenta dos veces.
function sysAnsweredToday(goal,question,at=now()){
  let day=dailyDate(at);
  return (goal?.events||[]).some(e=>e&&e.type==='SYSTEM_PREDICTION'&&e.question_id===question?.id&&dailyDate(Number(e.at))===day);
}
function sysCheckAnswer(goal,question,answer,at){
  if(!question)throw Error('Falta la pregunta.');
  if(!question.options.some(o=>o===answer||o.id===answer))throw Error('Esa opción no existe en la pregunta.');
  if(sysAnsweredToday(goal,question,at))throw Error('Ya respondiste esta pregunta hoy.');
  if(!sysCanAsk(goal,at))throw Error(`Ya hiciste ${SYS_MAX_PREDICTIONS} preguntas hoy.`);
}

// Registra una respuesta a «¿qué pasa si…?». Cuenta una vez por pregunta y día.
function sysRecordPrediction(goal,question,answer,at=now()){
  if(!SYS_OPTIONS.includes(answer))throw Error('Esa opción no existe en la pregunta.');
  sysCheckAnswer(goal,question,answer,at);
  let first=question.chains[0];
  sysEvent(goal,'SYSTEM_PREDICTION',{question_id:question.id,source:question.source.id,target:question.target.id,chain:first.rels.map(sysRelKey),
    answer,key:question.key,correct:answer===question.key},at);
  return goal.events.at(-1);
}

// Diagnóstico registrado: misma regla que las predicciones (no crea evidencia).
function sysDiagnosticEvent(goal,question,answerId,at=now()){
  if(!question)throw Error('Falta la pregunta.');
  sysCheckAnswer(goal,question,answerId,at);
  sysEvent(goal,'SYSTEM_PREDICTION',{question_id:question.id,mode:question.mode,answer:answerId,key:question.key,correct:answerId===question.key},at);
  return goal.events.at(-1);
}

// Pantalla: tarjeta desde el tema y vista del modelo. Solo textContent y createElement: el texto del modelo nunca se interpreta como HTML.
function sysGoal(){return store?.goals?.find(x=>x&&x.id===sysUI?.goalId)||g()}
function sysModelCard(goal){
  let box=E('section');box.className='box';
  let m=sysModel(goal);
  box.append(E('p',m?`Modelo del sistema: ${m.variables.length} variables, ${m.relations.length} relaciones`:'Modelo del sistema: aún no generado'));
  box.append(B('Ver modelo del sistema',()=>{sysUI={goalId:goal.id,question:null,diag:null};page='sistema';render()},true));
  return box;
}
function sysRelationLine(model,rel){
  let flagged=sysFlaggedKeys(model).has(sysRelKey(rel));
  let to=sysVar(model,rel.to)?.name||rel.to;
  let text=`${rel.sign==='+'?'Aumenta':'Disminuye'} → ${to} (${rel.delay}): ${rel.note}`;
  let line=E('p',flagged?'Marcada como no aplicable en tu planta: '+text:text);
  if(flagged)line.style.textDecoration='line-through';
  return line;
}
function sysModelView(){
  let goal=sysGoal();
  if(!goal){page='home';render();return}
  if(!sysUI||sysUI.goalId!==goal.id)sysUI={goalId:goal.id,question:null,diag:null};
  app.replaceChildren();nav();
  let box=block('Modelo del sistema · '+goal.goal);
  box.append(E('small',SYS_NOTICE));
  let model=sysModel(goal);
  let acc=sysAccuracy(goal);
  let canAsk=sysCanAsk(goal);
  if(acc.total)box.append(E('small',`${SYS_PRACTICE_NOTICE} Aciertos: ${acc.correct} de ${acc.total}.`));
  if(!model){
    box.append(B('Generar modelo del sistema',async()=>{
      note('Generando el modelo del sistema…');
      try{
        let m=await api('/api/system-model',{goal_id:goal.id,profile_id:activeProfile?.profile_id});
        sysSetModel(goal,m);save();note('Modelo guardado.');render();
      }catch(e){note(e.message||String(e),true)}
    }));
    box.append(B('Volver',()=>{page='dashboard';render()},true));
    app.append(box);return;
  }
  let cols=sysColumns(model);
  let grid=E('div');grid.style.display='grid';grid.style.gridTemplateColumns='repeat(auto-fit,minmax(14rem,1fr))';grid.style.gap='0.75rem';
  for(let t of SYS_TYPE_ORDER){
    let col=E('section');col.append(E('h3',SYS_TYPE_LABEL[t]));
    for(let v of cols[t]){
      let vb=E('div');vb.append(X('strong',v.name+(v.unit?` (${v.unit})`:'')));
      for(let r of model.relations.filter(x=>x.from===v.id))vb.append(sysRelationLine(model,r));
      for(let r of model.relations.filter(x=>x.from===v.id)){
        if(sysFlaggedKeys(model).has(sysRelKey(r)))continue;
        let input=E('input');input.placeholder='Por qué no aplica (máx. 200)';input.maxLength=SYS_NOTE_MAX;
        vb.append(input,B('En mi planta no es así',()=>{
          try{sysFlagRelation(goal,r.from,r.to,input.value);save();render()}catch(e){note(e.message,true)}
        },true));
      }
      col.append(vb);
    }
    grid.append(col);
  }
  box.append(grid);
  if(model.failure_modes?.length){
    box.append(E('h3','Modos de falla'));
    for(let f of model.failure_modes)box.append(X('p',`${f.name}: ${f.symptom}`));
  }
  let askBtn=B('¿Qué pasa si…?',()=>{sysUI={...sysUI,question:sysQuestion(model,sysPredictionsToday(goal)),diag:null};render()});askBtn.disabled=!canAsk;box.append(askBtn);
  if(sysUI.question){
    let q=sysUI.question;
    box.append(X('p',q.prompt));
    if(sysAnsweredToday(goal,q)){box.append(X('p','Ya respondiste esta pregunta hoy. Respuesta: '+q.key+'.'));box.append(X('small',q.explanation))}
    else if(!canAsk)box.append(E('small',`Llegaste al máximo de ${SYS_MAX_PREDICTIONS} preguntas hoy.`));
    else for(let o of q.options)box.append(B(o,()=>{
      try{let ev=sysRecordPrediction(goal,q,o);save();sysUI={...sysUI,lastFeedback:ev.correct?'Acertaste.':`La respuesta era: ${q.key}.`};render()}
      catch(e){note(e.message,true)}
    },true));
    if(sysUI.lastFeedback&&sysAnsweredToday(goal,q))box.append(E('p',sysUI.lastFeedback));
  }
  for(let i=0;i<(model.failure_modes||[]).length;i++){
    let db=B(`Diagnosticar: ${model.failure_modes[i].name}`,()=>{sysUI={...sysUI,diag:sysDiagnosticQuestion(model,i,sysPredictionsToday(goal)),question:null,lastFeedback:null};render()},true);
    db.disabled=!canAsk;box.append(db);
  }
  if(sysUI.diag){
    let dq=sysUI.diag;
    box.append(X('p',`Síntoma: ${dq.symptom}. ¿Qué variable revisarías primero?`));
    if(sysAnsweredToday(goal,dq))box.append(E('p','Ya respondiste este diagnóstico hoy.'));
    else if(!canAsk)box.append(E('small',`Llegaste al máximo de ${SYS_MAX_PREDICTIONS} preguntas hoy.`));
    else for(let o of dq.options)box.append(B(o.name,()=>{
      try{let ev=sysDiagnosticEvent(goal,dq,o.id);save();sysUI={...sysUI,lastFeedback:ev.correct?'Esa variable pertenece al modo de falla.':'Esa variable no pertenece a este modo de falla.'};render()}
      catch(e){note(e.message,true)}
    },true));
    if(sysUI.lastFeedback&&sysAnsweredToday(goal,dq))box.append(E('p',sysUI.lastFeedback));
  }
  box.append(E('small',`Preguntas de hoy: ${sysPredictionsToday(goal)} de ${SYS_MAX_PREDICTIONS}.`));
  box.append(B('Regenerar modelo',()=>{
    if(!confirm('Regenerar reemplaza el modelo actual y descarta las marcas. ¿Continuar?'))return;
    api('/api/system-model',{goal_id:goal.id,profile_id:activeProfile?.profile_id}).then(m=>{sysSetModel(goal,m);save();render()}).catch(e=>note(e.message||String(e),true));
  },true));
  box.append(B('Volver',()=>{page='dashboard';render()},true));
  app.append(box);
}

if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{SYSTEM_MODEL_VERSION,SYS_MAX_PREDICTIONS,SYS_CHAIN_MAX,SYS_OPTIONS,SYS_TYPE_ORDER,sysModel,sysChains,sysQuestionFor,sysQuestion,sysDiagnosticQuestion,sysDiagnosticEvent,sysColumns,sysAccuracy,sysFlagRelation,sysSetModel,sysRecordPrediction,sysActiveRelations,sysModelCard,sysModelView,sysAllQuestions,sysPredictionsToday,sysCanAsk,sysAnsweredToday});}
