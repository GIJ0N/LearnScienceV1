// motor_practice_v1 (cliente): práctica de habilidades manuales. Todo es autodeclarado: la app no puede ver la ejecución.
// Nada de esto crea EVIDENCE, cobertura, ancla, placementStatuses, lecciones ni calendario de temas.
// Las funciones puras no guardan ni pintan: la pantalla llama a save() y render() después.
const MOTOR_VERSION='motor_practice_v1',MOTOR_LOG_MAX=1000,MOTOR_NOTE_MAX=400,MOTOR_SAFETY_MIN=20,MOTOR_SAFETY_MAX=400;
const MOTOR_CHECK_MIN=3,MOTOR_CHECK_MAX=6,MOTOR_PLAN_MAX=4,MOTOR_SUMMARY_EVERY=3,MOTOR_COLD_DAYS=2,MOTOR_RETAIN_DAYS=30,MOTOR_PHOTO_MAX_BYTES=1000000;
const MOTOR_METRICS=Object.freeze(['bpm','repeticiones','tiempo','precision','mm','si_no']);
const MOTOR_METRIC_LABEL=Object.freeze({bpm:'ritmo (bpm)',repeticiones:'repeticiones limpias',tiempo:'tiempo (s)',precision:'precisión (%)',mm:'error (mm)',si_no:'sí o no'});
// Dirección: en bpm, repeticiones y precisión se mejora al subir; en tiempo y mm, al bajar; en si_no la meta es «si».
const MOTOR_METRIC_DIRECTION=Object.freeze({bpm:'max',repeticiones:'max',precision:'max',tiempo:'min',mm:'min',si_no:'si'});
const MOTOR_SELF_VALUES=Object.freeze(['si','a_veces','no']);
const MOTOR_SELF_LABEL=Object.freeze({si:'Sí',a_veces:'A veces',no:'No'});
const MOTOR_MODES=Object.freeze(['bloque','variable']);
const MOTOR_PHOTO_TYPES=Object.freeze(['image/jpeg','image/png','image/webp']);
// Palabras clave de riesgo sobre texto normalizado (minúsculas, sin acentos). Idéntica a MOTOR_DANGER_RE de learnscience/motor.py.
const MOTOR_DANGER_RE=/sierr|soldad|electri|electrost|quim|acido|altura|andamio|esmeril|amoladora|taladr|rectificad|cortador|cuchill|\btorno\b|fresadora|horno|curado|pistola|solvente|thinner|disolvente|inflamab|\bgas\b|alta tension|voltaje|compresor|aire comprimido|(pintura|recubrimiento)s? (en )?polvo/;
const MOTOR_NOTICE='La app no puede comprobar la ejecución física. Lo que registras aquí es autodeclarado y no cuenta como dominio verificado.';
let motorUI={nodeId:null,exId:null,form:null,assess:[],draft:{},photo:null,comment:null,error:'',acked:null};

function motorFold(text){return String(text??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()}
function motorDangerous(...texts){return MOTOR_DANGER_RE.test(texts.map(motorFold).join(' '))}
function motorDaysBetween(a,b){const p=d=>{let [y,m,x]=d.split('-').map(Number);return Date.UTC(y,m-1,x)};return Math.round((p(b)-p(a))/86400000)}
function motorTarget(metric,value){
  if(metric==='si_no'){if(value!=='si')throw Error('La meta de sí o no debe ser «si».');return 'si'}
  if(typeof value==='boolean')throw Error('La meta numérica debe ser positiva.');
  const n=typeof value==='string'?Number(value.trim().replace(',','.')):typeof value==='number'?value:NaN;
  if(!Number.isFinite(n)||n<=0)throw Error('La meta numérica debe ser positiva.');
  return n;
}
function motorChecklist(raw){
  if(!Array.isArray(raw)||raw.length<MOTOR_CHECK_MIN||raw.length>MOTOR_CHECK_MAX)throw Error('La lista de verificación debe tener de 3 a 6 puntos.');
  const items=raw.map(x=>typeof x==='string'?x.trim():'');
  if(items.some(x=>x.length<8||x.length>140))throw Error('Cada punto de la lista debe medir de 8 a 140 caracteres.');
  if(new Set(items.map(motorFold)).size!==items.length)throw Error('Los puntos de la lista no pueden repetirse.');
  return items;
}
function motorSigns(raw){
  if(raw==null||(Array.isArray(raw)&&raw.length===0))return [];
  if(!Array.isArray(raw)||raw.length>4||raw.some(x=>typeof x!=='string'||x.trim().length<3||x.trim().length>120))throw Error('Las señales de error deben ser de 0 a 4 textos de máximo 120 caracteres.');
  return raw.map(x=>x.trim());
}
// Validador de un ejercicio editado por el aprendiz. Las mismas reglas que el servidor; el tema sirve para detectar riesgo.
function motorExerciseClean(input,{topic=''}={}){
  const name=String(input?.name??'').trim();
  if(name.length<3||name.length>80)throw Error('El nombre del ejercicio debe tener de 3 a 80 caracteres.');
  const metric=input?.goal?.metric;
  if(!MOTOR_METRICS.includes(metric))throw Error('La métrica debe ser una de: '+MOTOR_METRICS.join(', ')+'.');
  const target=motorTarget(metric,input.goal.target);
  const checklist=motorChecklist(input.checklist),signs=motorSigns(input.error_signs);
  const safety=input.safety==null?'':String(input.safety).trim();
  if(safety.length>MOTOR_SAFETY_MAX)throw Error('La nota de seguridad es demasiado larga (máximo 400 caracteres).');
  const dangerous=input.dangerous===true||motorDangerous(topic,name,...checklist);
  if(dangerous&&safety.length<MOTOR_SAFETY_MIN)throw Error('Este tema tiene riesgo: la nota de seguridad es obligatoria (mínimo 20 caracteres).');
  return {id:String(input.id||newId('mx')).slice(0,40),name,goal:{metric,target},checklist,error_signs:signs,safety,dangerous};
}
// Cumple la meta según la dirección de la métrica. Un valor ausente nunca cumple.
function motorMet(exercise,value){
  const metric=exercise.goal.metric;
  if(metric==='si_no')return value==='si';
  if(value==null||!Number.isFinite(Number(value)))return false;
  return MOTOR_METRIC_DIRECTION[metric]==='max'?Number(value)>=exercise.goal.target:Number(value)<=exercise.goal.target;
}
function motorScore(exercise,value){
  if(exercise.goal.metric==='si_no')return value==='si'?1:0;
  return Number(value);
}
function motorPlanSet(goal,nodeId,exercises,at=now(),topic=''){
  if(!Array.isArray(exercises)||exercises.length<1||exercises.length>MOTOR_PLAN_MAX)throw Error('El plan debe tener de 1 a 4 ejercicios.');
  const node=(goal.nodes||[]).find(n=>n.id===nodeId);
  const clean=exercises.map(x=>motorExerciseClean(x,{topic:topic||node?.name||''}));
  goal.motor_plans=(Array.isArray(goal.motor_plans)?goal.motor_plans:[]).filter(p=>p.node_id!==nodeId);
  goal.motor_plans.push({node_id:nodeId,exercises:clean,created_at:at});
  goal.events=Array.isArray(goal.events)?goal.events:[];
  goal.events.push({type:'MOTOR_PLAN_SAVED',version:MOTOR_VERSION,node_id:nodeId,exercise_ids:clean.map(x=>x.id),creates_evidence:false,at});
  return clean;
}
function motorPlanFor(goal,nodeId){return (goal.motor_plans||[]).find(p=>p.node_id===nodeId)?.exercises||[]}
function motorFind(goal,exId){
  for(const p of goal.motor_plans||[]){const ex=(p.exercises||[]).find(x=>x.id===exId);if(ex)return {exercise:ex,node_id:p.node_id}}
  throw Error('Ese ejercicio ya no existe en esta meta.');
}
function motorTrimLog(goal){if(Array.isArray(goal.motor_log)&&goal.motor_log.length>MOTOR_LOG_MAX)goal.motor_log=goal.motor_log.slice(-MOTOR_LOG_MAX)}
function motorAppend(goal,entry){goal.motor_log=[...(Array.isArray(goal.motor_log)?goal.motor_log:[]),entry];motorTrimLog(goal);return entry}
function motorEvent(goal,fields,at){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({version:MOTOR_VERSION,...fields,creates_evidence:false,at})}
function motorLogFor(goal,exId){return (Array.isArray(goal.motor_log)?goal.motor_log:[]).filter(e=>e&&e.exercise_id===exId).sort((a,b)=>a.at-b.at)}
function motorSessions(goal,exId){return motorLogFor(goal,exId).filter(e=>!e.cold)}
function motorLastEntry(goal,exId){const all=motorLogFor(goal,exId);return all.length?all[all.length-1]:null}
function motorMetricValue(exercise,raw){
  if(exercise.goal.metric==='si_no'){if(raw!=='si'&&raw!=='no')throw Error('Marca si lo lograste (sí) o no (no).');return raw}
  const n=typeof raw==='string'?Number(raw.trim().replace(',','.')):raw;
  if(typeof raw==='boolean'||raw===''||raw==null||!Number.isFinite(n)||n<0)throw Error('Escribe el valor de la métrica como número.');
  return n;
}
function motorMinutes(raw){const n=Number(raw);if(!Number.isInteger(n)||n<1||n>600)throw Error('Los minutos deben ser un número entero de 1 a 600.');return n}
function motorAssessment(exercise,raw){
  if(!Array.isArray(raw)||raw.length!==exercise.checklist.length)throw Error('Marca cada punto de la lista antes de ver el resumen.');
  if(raw.some(v=>!MOTOR_SELF_VALUES.includes(v)))throw Error('Cada punto se marca como sí, a veces o no.');
  return [...raw];
}
// Sesión de bloque o variable. La autoevaluación es obligatoria y se guarda antes de cualquier resumen.
function motorRecordSession(goal,exId,input,at=now()){
  const {exercise,node_id}=motorFind(goal,exId);
  const minutes=motorMinutes(input?.minutes);
  if(!MOTOR_MODES.includes(input?.mode))throw Error('El modo debe ser bloque o variable.');
  const value=motorMetricValue(exercise,input?.metric_value);
  const self=motorAssessment(exercise,input?.self_assessment);
  const entry={id:newId('mot'),exercise_id:exId,node_id,date:dailyDate(at),at,mode:input.mode,cold:false,minutes,metric_value:value,self_assessment:self,notes:String(input.notes||'').trim().slice(0,MOTOR_NOTE_MAX)};
  motorAppend(goal,entry);
  motorEvent(goal,{type:'MOTOR_SESSION',exercise_id:exId,node_id,mode:input.mode},at);
  return entry;
}
// Prueba en frío: al menos dos días naturales desde la última entrada del ejercicio; una sola ejecución.
function motorColdAvailable(goal,exId,at=now()){
  const last=motorLastEntry(goal,exId);
  return Boolean(last)&&motorDaysBetween(dailyDate(last.at),dailyDate(at))>=MOTOR_COLD_DAYS;
}
function motorRecordCold(goal,exId,input,at=now()){
  const {exercise,node_id}=motorFind(goal,exId);
  if(!motorColdAvailable(goal,exId,at))throw Error('Aún no pasan dos días desde la última sesión de este ejercicio.');
  const value=motorMetricValue(exercise,input?.metric_value);
  const entry={id:newId('mot'),exercise_id:exId,node_id,date:dailyDate(at),at,mode:'frio',cold:true,minutes:null,metric_value:value,self_assessment:[],notes:''};
  motorAppend(goal,entry);
  motorEvent(goal,{type:'MOTOR_COLD_TEST',exercise_id:exId,node_id},at);
  return entry;
}
function motorRetention(goal,exId){
  const colds=motorLogFor(goal,exId).filter(e=>e.cold);
  if(!colds.length)return null;
  const {exercise}=motorFind(goal,exId);
  return motorMet(exercise,colds[colds.length-1].metric_value)?'retenido':'no_retenido';
}
// Sugerencia de progresión sin modelo: se basa solo en la métrica y en el modo de las últimas sesiones.
function motorSuggest(goal,exId){
  const sessions=motorSessions(goal,exId);
  if(!sessions.length)return null;
  const {exercise}=motorFind(goal,exId);
  const last=sessions[sessions.length-1].mode;
  const met=e=>motorMet(exercise,e.metric_value);
  if(last==='bloque'){
    const tail=sessions.slice(-3);
    return tail.length===3&&tail.every(e=>e.mode==='bloque'&&met(e))?{action:'variable'}:null;
  }
  const tail3=sessions.slice(-3),tail2=sessions.slice(-2);
  if(tail3.length===3&&tail3.every(e=>e.mode==='variable'&&met(e)))return {action:'subir_meta'};
  if(tail2.length===2&&tail2.every(e=>e.mode==='variable'&&!met(e)))return {action:'bloque'};
  return null;
}
// Resumen cada 3 sesiones de un ejercicio. Solo aparece después de guardar la sesión (la autoevaluación ya está).
function motorSummary(goal,exId){
  const sessions=motorSessions(goal,exId),n=sessions.length;
  if(!n||n%MOTOR_SUMMARY_EVERY!==0)return null;
  const {exercise}=motorFind(goal,exId);
  const scores=sessions.map(e=>motorScore(exercise,e.metric_value));
  const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
  const last3=scores.slice(-3),prev3=scores.slice(-6,-3);
  let trend='sin_base';
  if(prev3.length===3){
    const diff=avg(last3)-avg(prev3);
    trend=Math.abs(diff)<1e-9?'estable':(MOTOR_METRIC_DIRECTION[exercise.goal.metric]==='min'?diff<0:diff>0)?'mejora':'empeora';
  }
  const tail=sessions.slice(-3);
  const unmet=exercise.checklist.map((_,i)=>i).filter(i=>tail.filter(e=>e.self_assessment[i]==='no').length>=2);
  return {count:n,trend,unmet,suggestion:motorSuggest(goal,exId)};
}
// Recordatorio: un ejercicio retenido con 30 días o más sin práctica. Como máximo uno por día local.
function motorReminderDue(goal,at=now()){
  const today=dailyDate(at);
  if(goal.motor_reminded===today)return null;
  for(const p of goal.motor_plans||[])for(const ex of p.exercises||[]){
    if(motorRetention(goal,ex.id)!=='retenido')continue;
    const last=motorLastEntry(goal,ex.id);
    if(last&&motorDaysBetween(dailyDate(last.at),today)>=MOTOR_RETAIN_DAYS)return ex.id;
  }
  return null;
}
// Registrar el recordatorio solo tras una acción explícita («Hacer prueba en frío» o «Descartar»). Pintar nunca lo registra.
function motorReminderAct(goal,at=now(),action='dismiss'){
  const exId=motorReminderDue(goal,at);
  if(!exId)throw Error('No hay recordatorio pendiente para hoy.');
  if(!['cold','dismiss'].includes(action))throw Error('Acción de recordatorio desconocida.');
  goal.motor_reminded=dailyDate(at);
  motorEvent(goal,{type:'MOTOR_REMINDER',exercise_id:exId,action},at);
  return exId;
}
// La nota de seguridad se confirma antes de empezar cuando el ejercicio es de riesgo.
function motorStartAllowed(exercise,acknowledged){
  if(exercise.dangerous&&(!acknowledged||!exercise.safety))return false;
  return true;
}
// Solo la huella sha256 de la foto llega al almacén. Los bytes nunca se guardan.
function motorPhotoRecorded(goal,exId,shaList,at=now()){
  const {node_id}=motorFind(goal,exId);
  if(!Array.isArray(shaList)||shaList.length<1||shaList.length>2)throw Error('Adjunta una foto para registrar su huella.');
  if(shaList.some(h=>typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h)))throw Error('La huella de la foto no es válida.');
  const event={type:'MOTOR_PHOTO',version:MOTOR_VERSION,exercise_id:exId,node_id,photo_sha256:[...shaList],creates_evidence:false,at};
  goal.events=Array.isArray(goal.events)?goal.events:[];
  goal.events.push(event);
  return event;
}
function motorPhotoAllowed(mime,size){return MOTOR_PHOTO_TYPES.includes(mime)&&size>0&&size<=MOTOR_PHOTO_MAX_BYTES}

// Pantalla: un tema, sus ejercicios, la sesión, la prueba en frío y el comentario de foto.
// El borrador de un formulario vive en motorUI: así sobrevive a los re-renders de los botones de la lista.
function motorGoto(nodeId=null,exId=null,form=null){motorUI={nodeId,exId,form,assess:[],draft:{},photo:null,comment:null,error:'',acked:null};page='motor';render()}
function motorStatusText(goal,exId){
  const r=motorRetention(goal,exId);
  if(r==='retenido')return 'Retenido (autodeclarado)';
  if(r==='no_retenido')return 'No retenido (autodeclarado)';
  return 'Sin prueba en frío';
}
function motorChart(exercise,sessions){
  if(typeof document?.createElementNS!=='function'||sessions.length<2)return null;
  const NS='http://www.w3.org/2000/svg',W=320,H=160,L=44,R=12,T=12,BOT=28;
  const svg=document.createElementNS(NS,'svg');
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svg.setAttribute('style','max-width:100%;height:auto');
  const vals=sessions.map(e=>motorScore(exercise,e.metric_value));
  const lo=Math.min(...vals),hi=Math.max(...vals),span=hi-lo||1;
  const x=i=>L+i*((W-L-R)/Math.max(1,vals.length-1));
  const y=v=>T+(H-T-BOT)*(1-(v-lo)/span);
  const el=(tag,attrs)=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
  const label=(tx,ty,str,anchor='start')=>{const t=el('text',{x:tx,y:ty,'font-size':10,fill:'#c5d1e0','text-anchor':anchor});t.textContent=str;return t};
  svg.append(el('line',{x1:L,y1:T,x2:L,y2:H-BOT,stroke:'#617591'}),el('line',{x1:L,y1:H-BOT,x2:W-R,y2:H-BOT,stroke:'#617591'}));
  svg.append(label(L-4,T+8,String(hi),'end'),label(L-4,H-BOT,String(lo),'end'));
  svg.append(label(L,H-8,sessions[0].date),label(W-R,H-8,sessions[sessions.length-1].date,'end'));
  svg.append(el('polyline',{points:vals.map((v,i)=>`${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '),fill:'none',stroke:'#7fb3ff'}));
  return svg;
}
function motorExerciseCard(goal,ex){
  const box=E('section');box.className='box';
  box.append(X('h2',ex.name));
  box.append(E('p',`Meta: ${MOTOR_METRIC_LABEL[ex.goal.metric]} ${ex.goal.metric==='si_no'?'sí':ex.goal.target}`));
  if(ex.safety){const s=E('p',`Seguridad: ${ex.safety}`);s.className='notice';box.append(s)}
  box.append(E('small','Lista de verificación:'));
  for(const item of ex.checklist)box.append(E('p',`• ${item}`));
  if(ex.error_signs.length)box.append(E('small','Señales de error: '+ex.error_signs.join('; ')));
  box.append(E('p',motorStatusText(goal,ex.id)));
  const sessions=motorSessions(goal,ex.id);
  const minutes=sessions.reduce((a,e)=>a+(Number(e.minutes)||0),0);
  box.append(E('small',`Práctica registrada: ${sessions.length} sesiones · ${minutes} min (autodeclarado)`));
  const chart=motorChart(ex,sessions);if(chart)box.append(chart);
  const sum=motorSummary(goal,ex.id);
  if(sum){
    const trendText={mejora:'mejora',empeora:'empeora',estable:'estable',sin_base:'sin base de comparación'}[sum.trend];
    box.append(E('p',`Resumen: tendencia ${trendText}.`));
    if(sum.unmet.length)box.append(E('small','Puntos que suelen fallar: '+sum.unmet.map(i=>ex.checklist[i]).join('; ')));
    if(sum.suggestion)box.append(E('small',({variable:'Sugerencia: pasar a práctica variable.',subir_meta:'Sugerencia: subir la meta.',bloque:'Sugerencia: volver a práctica por bloques.'})[sum.suggestion.action]));
  }
  // Ejercicio de riesgo sin reconocer la nota: ninguna acción aparece hasta confirmarla.
  if(!motorStartAllowed(ex,motorUI.acked===ex.id)){
    box.append(B('Leí la nota de seguridad',()=>{motorUI={...motorUI,acked:ex.id};render()}));
    return box;
  }
  if(motorUI.exId===ex.id&&motorUI.form){motorFormBlock(box,goal,ex);return box}
  box.append(B('Registrar sesión',()=>motorGoto(motorUI.nodeId,ex.id,'session'),true));
  const coldBtn=B('Prueba en frío',()=>motorGoto(motorUI.nodeId,ex.id,'cold'),true);
  coldBtn.disabled=!motorColdAvailable(goal,ex.id,now());
  box.append(coldBtn);
  if(coldBtn.disabled)box.append(E('small','La prueba en frío se habilita dos días después de la última sesión.'));
  box.append(B('Pedir comentario de foto',()=>motorGoto(motorUI.nodeId,ex.id,'photo'),true));
  box.append(B('Editar',()=>motorGoto(motorUI.nodeId,ex.id,'edit'),true));
  return box;
}
function motorFormBlock(box,goal,ex){
  const f=motorUI.form,d=motorUI.draft||{};
  const field=(tag,value,placeholder)=>{const el=E(tag);if(tag==='input')el.type='text';el.value=value??'';el.placeholder=placeholder||'';return el};
  if(f==='session'){
    const min=field('input',d.minutes??'15','Minutos');min.type='number';min.setAttribute('inputmode','decimal');
    const mode=E('select');for(const m of MOTOR_MODES){const o=E('option',m);o.value=m;if(d.mode===m)o.selected=true;mode.append(o)}
    const val=field('input',d.metric_value??'',ex.goal.metric==='si_no'?'si o no':MOTOR_METRIC_LABEL[ex.goal.metric]);
    if(ex.goal.metric!=='si_no'){val.type='number';val.setAttribute('inputmode','decimal')}
    const notes=E('textarea');notes.value=d.notes??'';notes.placeholder='Notas (opcional)';if(!d.notes)notes.value=draftLoad(activeProfile?.profile_id,'motor:notes:'+(ex.id||ex.name||'ejercicio'))||'';notes.oninput=()=>draftSave(activeProfile?.profile_id,'motor:notes:'+(ex.id||ex.name||'ejercicio'),notes.value);
    const keep=()=>({minutes:min.value,mode:mode.value,metric_value:val.value,notes:notes.value});
    box.append(E('small','Minutos'),min,E('small','Modo'),mode,E('small','Valor de la métrica'),val,notes);
    box.append(E('p','Antes de ver el resumen, marca cada punto de la lista:'));
    ex.checklist.forEach((item,i)=>{
      box.append(E('p',item));
      for(const v of MOTOR_SELF_VALUES)box.append(B(MOTOR_SELF_LABEL[v]+(motorUI.assess[i]===v?' ✓':''),()=>{motorUI.draft=keep();motorUI.assess[i]=v;render()},motorUI.assess[i]!==v));
    });
    box.append(B('Guardar sesión',()=>{
      try{motorRecordSession(goal,ex.id,{...keep(),self_assessment:motorUI.assess},now());save();motorUI={...motorUI,form:null,assess:[],draft:{},error:''};render()}
      catch(e){motorUI={...motorUI,draft:keep(),error:e.message||String(e)};render()}
    }));
  }else if(f==='cold'){
    const val=field('input',d.metric_value??'',MOTOR_METRIC_LABEL[ex.goal.metric]);
    if(ex.goal.metric!=='si_no')val.type='number';
    box.append(E('p','Una sola ejecución, sin calentamiento.'),val);
    box.append(B('Registrar prueba en frío',()=>{try{motorRecordCold(goal,ex.id,{metric_value:val.value},now());save();motorUI={...motorUI,form:null,error:''};render()}catch(e){motorUI={...motorUI,error:e.message||String(e)};render()}}));
  }else if(f==='photo'){
    const file=E('input');file.type='file';file.accept=MOTOR_PHOTO_TYPES.join(',');
    file.addEventListener('change',()=>{
      const chosen=file.files&&file.files[0];
      if(!chosen||!motorPhotoAllowed(chosen.type,chosen.size)){motorUI={...motorUI,photo:null,error:'Elige una foto JPEG, PNG o WEBP de máximo 1 MB.'};render();return}
      const reader=new FileReader();
      reader.onload=()=>{const url=String(reader.result||'');motorUI={...motorUI,photo:{mime:chosen.type,data:url.slice(url.indexOf(',')+1)},error:''};render()};
      reader.readAsDataURL(chosen);
    });
    box.append(E('small','La foto se envía solo al pulsar «Pedir comentario». No se guarda; solo queda su huella.'),file);
    box.append(B('Pedir comentario',()=>{
      if(!motorUI.photo){motorUI={...motorUI,error:'Elige una foto antes de pedir el comentario.'};render();return}
      const photo=motorUI.photo;motorUI={...motorUI,photo:null};
      api('/api/motor/photo',{goal_id:goal.id,exercise:{name:ex.name,checklist:ex.checklist},photos:[photo]}).then(out=>{
        motorPhotoRecorded(goal,ex.id,out.photo_sha256,now());save();motorUI={...motorUI,comment:out,error:''};render();
      }).catch(e=>{motorUI={...motorUI,error:e.message||String(e)};render()});
    }));
    if(motorUI.comment){box.append(E('p',motorUI.comment.comment));box.append(E('small','No se puede juzgar por foto: '+motorUI.comment.cannot_judge))}
  }else if(f==='edit'){
    const name=field('input',ex.name,'Nombre');
    const target=field('input',String(ex.goal.target),'Meta');
    const checks=E('textarea');checks.value=ex.checklist.join('\n');
    const safety=E('textarea');safety.value=ex.safety||'';
    box.append(E('small','Nombre'),name,E('small','Meta'),target,E('small','Lista (un punto por línea)'),checks,E('small','Nota de seguridad'),safety);
    box.append(B('Guardar cambios',()=>{
      try{
        const edited={id:ex.id,name:name.value,goal:{metric:ex.goal.metric,target:ex.goal.metric==='si_no'?'si':target.value},checklist:checks.value.split('\n').map(x=>x.trim()).filter(Boolean),error_signs:ex.error_signs,safety:safety.value,dangerous:ex.dangerous===true};
        const plan=motorPlanFor(goal,motorUI.nodeId).map(x=>x.id===ex.id?edited:x);
        motorPlanSet(goal,motorUI.nodeId,plan,now());save();motorUI={...motorUI,form:null,error:''};render();
      }catch(e){motorUI={...motorUI,error:e.message||String(e)};render()}
    }));
  }
  if(motorUI.error)box.append(E('p',motorUI.error));
  box.append(B('Cancelar',()=>{motorUI={...motorUI,form:null,assess:[],draft:{},photo:null,error:''};render()},true));
}
function motorPracticeView(){
  const goal=g();
  if(!goal){page='home';render();return}
  app.replaceChildren();nav();
  const head=block('Práctica de habilidades manuales');
  head.append(E('p',goal.goal));
  head.append(E('p',MOTOR_NOTICE));
  if(!motorUI.nodeId){
    const pick=block('Elige un tema');
    for(const n of goal.nodes||[])pick.append(B(`${n.name}${motorPlanFor(goal,n.id).length?' · plan guardado':''}`,()=>motorGoto(n.id,null,null),true));
    pick.append(B('Volver',()=>{page='dashboard';render()},true));
    return;
  }
  const node=(goal.nodes||[]).find(n=>n.id===motorUI.nodeId);
  if(!node){motorGoto(null);return}
  const box=block(`Tema: ${node.name}`);
  const exercises=motorPlanFor(goal,node.id);
  if(!exercises.length){
    box.append(E('p','Aún no hay plan para este tema.'));
    box.append(B('Crear plan de práctica',()=>{
      api('/api/motor/plan',{goal_id:goal.id,node_id:node.id,domain_profile:goal.domain_profile||'general'}).then(out=>{
        motorPlanSet(goal,node.id,out.exercises,now(),node.name);save();render();
      }).catch(e=>{motorUI={...motorUI,error:e.message||String(e)};render()});
    }));
  }
  if(motorUI.error&&!motorUI.form)box.append(E('p',motorUI.error));
  for(const ex of exercises)app.append(motorExerciseCard(goal,ex));
  const nav2=block('Volver');
  nav2.append(B('Otro tema',()=>motorGoto(null,null,null),true));
  nav2.append(B('Volver al panel',()=>{page='dashboard';render()},true));
}
// Líneas del panel de la meta: práctica registrada y retención autodeclarada, separadas del dominio verificado.
function motorPanelLines(goal){
  const plans=(goal.motor_plans||[]).flatMap(p=>p.exercises||[]);
  const sessions=(Array.isArray(goal.motor_log)?goal.motor_log:[]).filter(e=>e&&!e.cold);
  const minutes=sessions.reduce((a,e)=>a+(Number(e.minutes)||0),0);
  const retained=plans.filter(ex=>motorRetention(goal,ex.id)==='retenido').length;
  return [`Práctica registrada: ${sessions.length} sesiones · ${minutes} min (autodeclarado)`,
          `Retenido (autodeclarado): ${retained} de ${plans.length} ejercicios`,
          'Dominio verificado: no cambia con la práctica manual.'];
}
// Tarjeta de entrada en el panel de la meta: siempre disponible, con el aviso de lo que la app no puede comprobar.
function motorCard(goal){
  const box=E('section');box.className='box';
  box.append(E('p','Práctica de habilidades manuales'));
  for(const line of motorPanelLines(goal))box.append(E('small',line));
  box.append(E('small',MOTOR_NOTICE));
  box.append(B('Practicar una habilidad',()=>motorGoto(null,null,null),true));
  return box;
}

function setMotorUIForTests(value){motorUI=value;return motorUI}
if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{MOTOR_VERSION,MOTOR_LOG_MAX,MOTOR_METRICS,MOTOR_METRIC_DIRECTION,motorDangerous,motorExerciseClean,motorPlanSet,motorPlanFor,motorMet,motorRecordSession,motorRecordCold,motorColdAvailable,motorSummary,motorSuggest,motorRetention,motorReminderDue,motorReminderAct,motorStartAllowed,motorPhotoRecorded,motorPhotoAllowed,motorTrimLog,motorDaysBetween,motorPracticeView,motorCard,motorPanelLines,motorStatusText,motorExerciseCard,motorChart,setMotorUIForTests});}
