// ---- authentic_performance_v1: caso largo (A) y validación de un mentor (B). Contrato: docs/authentic_performance_v1.md ----
const CASE_VERSION='authentic_case_v1',CASE_EVALUATOR='case-judge-v1',CASE_MIN_TOPICS=3,CASE_PICK_MAX=4,CASE_MIN_ANSWER=25,CASE_MAX_ANSWER=1500,MENTOR_VERSION='authentic_performance_v1',MENTOR_CODE_RE=/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/;
const CASE_KIND_LABEL=Object.freeze({diagnose:'Diagnosticar la causa',measure:'Decidir qué medir',act:'Proponer la acción',justify:'Justificar con el principio',side_effect:'Prever un efecto secundario'});
const CASE_KIND_DIMENSION=Object.freeze({diagnose:'interpretation',measure:'contextual_application',act:'contextual_application',justify:'interpretation',side_effect:'interpretation'});
const CASE_VERDICT_LABEL=Object.freeze({cumplido:'Cumplido',parcial:'Parcial',no:'No cumplido',no_evaluable:'No evaluable'});
const CASE_VERDICT_CLASS=Object.freeze({cumplido:'v-cumplido',parcial:'v-parcial',no:'v-no',no_evaluable:'v-no_evaluable'});
const CASE_STATUS_LABEL=Object.freeze({ACTIVE:'En curso',FINISHED:'Terminado',ABANDONED:'Abandonado',CLOSED_MODEL_VIEWED:'Cerrado al ver la respuesta modelo'});
const CASE_NODE_STATUS=['CORRECT','PARTIAL','MISCONCEPTION','UNKNOWN'];
const MENTOR_SCALE=Object.freeze([[0,'No lo hace'],[1,'Con ayuda'],[2,'Solo'],[3,'Lo enseña a otros']]);
const MENTOR_STATE_TEXT=Object.freeze({none:'Sin validar',unverified:'Declarado, sin verificar en esta instalación',declared:'Validado por mentor (declarado)',observed:'Revisado por mentor con observaciones (declarado)',expired:'Vencido'});
const CASE_FORBIDDEN_KEYS=new Set(['rubric','private','description','typical_errors','irrelevant_labels','ambiguity','criteria_private']);
// Temas con evidencia propia (la misma regla que el servidor): al menos un EVIDENCE de aprendizaje con resultado distinto de UNKNOWN. Más reciente primero.
function caseEvidencedNodes(goal){const last=new Map(),ids=new Set((goal.nodes||[]).map(n=>n.id));for(const e of goal.events||[]){if(e&&e.type==='EVIDENCE'&&e.evidence_role==='learning'&&ids.has(e.node_id)&&e.audit_only!==true&&['CORRECT','PARTIAL','MISCONCEPTION'].includes(resultStatus(e.result??e.status)))last.set(e.node_id,Math.max(last.get(e.node_id)||0,expertAt(e)))}return [...last.entries()].sort((a,b)=>b[1]-a[1]).map(x=>x[0])}
// Elige 3 o 4 temas: el más reciente y los conectados con él por prerrequisitos; si faltan, los demás por recencia.
function casePick(goal){const ids=caseEvidencedNodes(goal);if(ids.length<CASE_MIN_TOPICS)return [];const by=new Map(goal.nodes.map(n=>[n.id,n])),linked=(a,b)=>(by.get(a)?.prerequisites||[]).includes(b)||(by.get(b)?.prerequisites||[]).includes(a),seed=ids[0],rest=ids.slice(1),ordered=[seed,...rest.filter(i=>linked(seed,i)),...rest.filter(i=>!linked(seed,i))];return ordered.slice(0,Math.min(CASE_PICK_MAX,ordered.length))}
function caseList(goal){goal.cases=Array.isArray(goal.cases)?goal.cases:[];return goal.cases}
function caseActiveEntry(goal){return caseList(goal).find(c=>c&&c.status==='ACTIVE')||null}
function caseAvailable(goal){return Boolean(goal&&(caseActiveEntry(goal)||caseEvidencedNodes(goal).length>=CASE_MIN_TOPICS))}
function caseHasForbidden(value,depth=0){if(depth>8||!value||typeof value!=='object')return false;if(Array.isArray(value))return value.some(v=>caseHasForbidden(v,depth+1));return Object.keys(value).some(k=>CASE_FORBIDDEN_KEYS.has(k)||caseHasForbidden(value[k],depth+1))}
// Copia saneada de lo que manda el servidor: lista blanca, sin rúbrica ni respuesta modelo (que nunca deben llegar aquí). Devuelve null si no es válido.
function caseClean(raw,goal=null){
 if(!raw||typeof raw!=='object'||raw.schema_version!==CASE_VERSION||typeof raw.case_id!=='string'||!raw.case_id||!CASE_STATUS_LABEL[raw.status]||caseHasForbidden(raw))return null;
 if(goal&&raw.goal_id!==goal.id)return null;
 const str=(v,n)=>String(v??'').slice(0,n),stage=s=>s&&typeof s==='object'&&Number.isInteger(s.index)&&CASE_KIND_LABEL[s.kind]?{index:s.index,kind:s.kind,prompt:str(s.prompt,500)}:null;
 const done=(Array.isArray(raw.stages_done)?raw.stages_done:[]).map(s=>{let b=stage(s);if(!b||typeof s.attempt_id!=='string')return null;return {...b,answer:str(s.answer,CASE_MAX_ANSWER),help_used:Number(s.help_used)>0?1:0,dont_know:s.dont_know===true,attempt_id:str(s.attempt_id,120),
  criteria:(Array.isArray(s.criteria)?s.criteria:[]).filter(c=>c&&CASE_VERDICT_LABEL[c.verdict]).map(c=>({id:str(c.id,40),label:str(c.label,80),verdict:c.verdict,quote:str(c.quote,160),comment:str(c.comment,260)})),feedback:str(s.feedback,600),
  node_results:(Array.isArray(s.node_results)?s.node_results:[]).filter(n=>n&&typeof n.node_id==='string'&&CASE_NODE_STATUS.includes(n.status)).map(n=>({node_id:n.node_id,status:n.status})),observable_dimension:str(s.observable_dimension,40),evidence_eligible:s.evidence_eligible===true,
  evaluator_version:str(s.evaluator_version,40),judge_model:judgeModelName(s.judge_model),graded_at:Number(s.graded_at)||0}}).filter(Boolean);
 return {schema_version:CASE_VERSION,case_id:raw.case_id.slice(0,120),goal_id:str(raw.goal_id,120),status:raw.status,title:str(raw.title,100),situation:str(raw.situation,1200),data:(Array.isArray(raw.data)?raw.data:[]).slice(0,10).map(d=>({label:str(d&&d.label,60),value:str(d&&d.value,80)})),
  topics:(Array.isArray(raw.topics)?raw.topics:[]).slice(0,5).map(t=>({node_id:str(t&&t.node_id,100),name:str(t&&t.name,90)})),node_ids:(Array.isArray(raw.node_ids)?raw.node_ids:[]).slice(0,5).map(String),stage_count:Number(raw.stage_count)||0,stages_done:done,current_stage:stage(raw.current_stage),
  model_viewed:raw.model_viewed===true,grounding:raw.grounding&&typeof raw.grounding==='object'?{status:str(raw.grounding.status,20),citations:(Array.isArray(raw.grounding.citations)?raw.grounding.citations:[]).slice(0,6).map(c=>({title:str(c&&c.title,120),quote:str(c&&c.quote,160)}))}:null,created_at:Number(raw.created_at)||0}
}
function caseSyncIndex(goal,view){
 if(!view)return false;const list=caseList(goal),entry={case_id:view.case_id,title:view.title,status:view.status,node_ids:[...view.node_ids],stage_count:view.stage_count,created_at:view.created_at||now()},i=list.findIndex(c=>c&&c.case_id===view.case_id);
 if(i>=0)list[i]={...list[i],...entry};else list.unshift(entry);if(list.length>50)list.length=50;return true
}
// Evidencia de una etapa calificada: SOLO sin ayuda y con veredicto válido (no «No sé», ni «no evaluable»); un EVIDENCE por tema con criterios en la etapa.
// Rol `case_stage` (fase CASE): soporta independencia, no transferencia; dimensión fija por tipo de etapa. Es calificación del modelo: respeta el ancla local.
function caseStageEvidence(goal,caseId,res){
 const out=[];
 if(!res||typeof res!=='object'||res.evidence_eligible!==true||Number(res.help_used)!==0||res.dont_know===true||typeof res.attempt_id!=='string'||!res.attempt_id)return out;
 const dim=CASE_KIND_DIMENSION[res.kind];if(!dim||res.observable_dimension!==dim)return out;
 for(const nr of Array.isArray(res.node_results)?res.node_results:[]){
  if(!nr||!goal.nodes.some(n=>n.id===nr.node_id)||!['CORRECT','PARTIAL','MISCONCEPTION'].includes(nr.status))continue;
  const question={prompt:String(res.prompt||''),reference:'',kind:'case_'+res.kind,observable_dimensions:[dim],activity_contract:{activity_id:`case:${caseId}:stage-${res.index}`,supports_independence:true,supports_transfer:false}};
  const contract=activityContract(question,nr.node_id,'case_stage'),attemptId=`${res.attempt_id}#${nr.node_id}`;
  try{
   const prepared=prepareRecord(goal,nr.node_id,'CASE',res.answer,{status:nr.status,feedback:res.feedback,error_type:nr.status==='CORRECT'?'none':'application',evaluator_version:CASE_EVALUATOR,judge_model:res.judge_model},0,contract,attemptId);
   prepared.event.case_id=caseId;prepared.event.case_stage=res.index;if(out.length)prepared.event.study_counted=false;
   out.push(goalTransaction(goal,()=>commitRecord(goal,nr.node_id,prepared)))
  }catch(e){if(e&&e.code==='DUPLICATE_ATTEMPT')continue;throw e}
 }
 return out
}
// Reconciliación idempotente: si el cliente cayó entre «el servidor calificó» y «el cliente registró», lo que falte se registra; lo ya registrado se rechaza como duplicado.
function caseReconcile(goal,view){let n=0;if(!view)return n;for(const s of view.stages_done){try{n+=caseStageEvidence(goal,view.case_id,{...s,evidence_eligible:s.evidence_eligible&&s.help_used===0,answer:s.answer}).length}catch(e){if(e&&e.code==='ATTEMPT_COLLISION'){caseUI.conflicts=(caseUI.conflicts||0)+1;continue}throw e}}caseSyncIndex(goal,view);return n}
// El índice local sigue al historial del servidor: tras restaurar en otra instalación, los casos que ya no existen aquí desaparecen y los que sí existen se agregan.
function caseSyncWithHistory(goal,history){const ids=new Set(history.map(h=>h.case_id)),list=caseList(goal);for(let i=list.length-1;i>=0;i--)if(!ids.has(list[i].case_id))list.splice(i,1);for(const h of history)if(!list.some(c=>c.case_id===h.case_id))list.push({case_id:h.case_id,title:h.title,status:h.status,node_ids:[...h.node_ids],stage_count:0,created_at:0});else{const c=list.find(x=>x.case_id===h.case_id);c.status=h.status;c.title=h.title||c.title}}
let caseUI={goal_id:null,view:null,history:[],loaded:false,model:null,confirmClose:false};
function caseReset(goal){caseUI={goal_id:goal?goal.id:null,view:null,history:[],loaded:false,model:null,confirmClose:false}}
function caseDraft(goal,view){const d=goal.case_draft;return d&&d.case_id===view.case_id&&view.current_stage&&d.stage===view.current_stage.index?d:null}
function caseSaveDraft(goal,view,text,help){if(!view.current_stage)return;const d=caseDraft(goal,view)||{case_id:view.case_id,stage:view.current_stage.index,attempt_id:newId('attempt')};goal.case_draft={...d,text:String(text||'').slice(0,CASE_MAX_ANSWER),external_help:help===true};save()}
async function caseRefresh(goal,caseId=''){const res=await api('/api/case/state',{goal_id:goal.id,...(caseId?{case_id:caseId}:{})});caseUI.view=caseClean(res&&res.case,goal);caseUI.history=(Array.isArray(res&&res.history)?res.history:[]).filter(h=>h&&typeof h.case_id==='string'&&CASE_STATUS_LABEL[h.status]).slice(0,50).map(h=>({case_id:h.case_id,title:String(h.title||'').slice(0,100),status:h.status,node_ids:(Array.isArray(h.node_ids)?h.node_ids:[]).map(String)}));caseUI.loaded=true;caseSyncWithHistory(goal,caseUI.history);if(caseUI.view){caseReconcile(goal,caseUI.view);if(caseUI.view.status!=='ACTIVE')goal.case_draft=null}
 for(const h of caseUI.history.slice(0,10)){if(caseUI.view&&h.case_id===caseUI.view.case_id)continue;try{const other=caseClean((await api('/api/case/state',{goal_id:goal.id,case_id:h.case_id})).case,goal);if(other)caseReconcile(goal,other)}catch(e){/* se reintenta en el siguiente refresco: lo ya registrado no se duplica */}}
 save();return caseUI.view}
async function caseStart(goal,picked=null){const ids=picked||casePick(goal);if(ids.length<CASE_MIN_TOPICS)throw policyError('CASE_UNAVAILABLE','Un caso integra al menos 3 temas con evidencia propia.');if(caseActiveEntry(goal)&&caseUI.view&&caseUI.view.status==='ACTIVE')throw policyError('CASE_ACTIVE','Ya tienes un caso activo.');
 const res=await api('/api/case',{goal_id:goal.id,goal:goal.goal,node_ids:ids}),view=caseClean(res,goal);if(!view||view.status!=='ACTIVE'||!view.current_stage)throw Error('El caso llegó incompleto; no se registró nada.');caseUI.view=view;caseUI.loaded=true;caseUI.model=null;caseUI.confirmClose=false;caseSyncIndex(goal,view);goal.case_draft=null;save();return view}
async function caseSubmitStage(goal,view,text,help){
 const stage=view.current_stage;if(!stage)throw policyError('CASE_CLOSED','Este caso no espera más respuestas.');text=String(text||'').trim();
 if(text.length<CASE_MIN_ANSWER&&!/^no\s+s[eé]\W*$/i.test(text))throw Error(`Escribe una respuesta de al menos ${CASE_MIN_ANSWER} caracteres, o usa «No sé».`);
 const draft=caseDraft(goal,view)||{attempt_id:newId('attempt')};goal.case_draft={case_id:view.case_id,stage:stage.index,attempt_id:draft.attempt_id,text:text.slice(0,CASE_MAX_ANSWER),external_help:help===true};save();
 let res;try{res=await api('/api/case/stage',{goal_id:goal.id,case_id:view.case_id,stage:stage.index,attempt_id:draft.attempt_id,answer:text,external_help:help===true})}catch(e){if(/CASE_STAGE_CONFLICT|CASE_CLOSED|CASE_STAGE_ORDER/.test(e&&e.message||'')){await caseRefresh(goal,view.case_id)}throw e}
 const next=caseClean(res&&res.case,goal);if(!next||!res.stage_result)throw Error('La calificación llegó incompleta; no se registró nada.');
 const sr=next.stages_done.find(s=>s.index===stage.index);if(!sr)throw Error('La calificación no corresponde a esta etapa.');
 const recorded=caseStageEvidence(goal,next.case_id,sr);goal.case_draft=null;caseUI.view=next;caseSyncIndex(goal,next);save();return {view:next,stage:sr,evidence:recorded.length}
}
function caseVerdictChip(v){const s=E('span',CASE_VERDICT_LABEL[v]||v);s.className='case-verdict '+(CASE_VERDICT_CLASS[v]||'v-no_evaluable');return s}
function caseStageBlock(parent,s,open=false){const d=E('details'),sm=X('summary',`Etapa ${s.index+1} · ${CASE_KIND_LABEL[s.kind]}`);d.className='case-stage';if(open)d.open=true;d.append(sm,X('p',s.prompt),E('small','Tu respuesta:'),E('p',s.answer));if(s.help_used)d.append(E('small','Declaraste ayuda externa: esta etapa no cuenta como evidencia.'));if(s.dont_know)d.append(E('small','Dijiste «No sé»: no cuenta como evidencia.'));
 for(const c of s.criteria){const row=E('p');row.className='case-criterion';row.append(caseVerdictChip(c.verdict),E('span',' '),X('span',c.label));d.append(row);if(c.quote)d.append(E('small','Tu frase: «'+c.quote+'» '));if(c.comment)d.append(X('small',c.comment))}
 if(s.feedback)d.append(X('p',s.feedback));parent.append(d)}
function caseSummaryLines(view,goal){const by=new Map();for(const s of view.stages_done)for(const n of s.node_results){const r=by.get(n.node_id)||{CORRECT:0,PARTIAL:0,MISCONCEPTION:0,UNKNOWN:0};r[n.status]++;by.set(n.node_id,r)}return view.node_ids.map(id=>{const name=(view.topics.find(t=>t.node_id===id)||{}).name||goal.nodes.find(n=>n.id===id)?.name||id,r=by.get(id)||{CORRECT:0,PARTIAL:0,MISCONCEPTION:0,UNKNOWN:0};return `${name}: ${r.CORRECT} acierto(s), ${r.PARTIAL} parcial(es), ${r.MISCONCEPTION} fallo(s), ${r.UNKNOWN} sin veredicto`})}
function caseActiveScreen(b,goal,view){
 const total=view.stage_count,done=view.stages_done.length,idx=view.current_stage?view.current_stage.index:done,bar=E('div'),stageLine=X('p',`Etapa ${idx+1} de ${total} · ${view.current_stage?CASE_KIND_LABEL[view.current_stage.kind]:''}`);bar.className='lesson-bar';for(let i=0;i<total;i++){const seg=E('span');seg.className='lesson-seg'+(i<done?' is-done':i===done?' is-current':'');bar.append(seg)}
 const prog=E('div');prog.className='lesson-progress';stageLine.className='lesson-stage';prog.append(stageLine,bar);b.append(prog,E('small','Puedes salir y volver otro día: tu caso queda guardado.'));
 b.append(X('h3',view.title),X('p',view.situation));const list=E('ul');list.className='case-data';for(const d of view.data)list.append(X('li',`${d.label}: ${d.value}`));b.append(E('small','Datos del caso (no todos son necesarios):'),list);
 if(view.topics.length)b.append(X('small','Temas que integra: '+view.topics.map(t=>t.name).join(', ')));
 if(view.grounding&&view.grounding.status==='cited')for(const c of view.grounding.citations)b.append(E('small',`Fuente: ${c.title} — «${c.quote}»`));
 for(const s of view.stages_done)caseStageBlock(b,s);
 const stage=view.current_stage;if(!stage)return;uncheckedNote(b,view.content_check);const draft=caseDraft(goal,view),ta=E('textarea'),help=E('input'),label=E('label');ta.value=draft?draft.text:'';ta.placeholder='Tu respuesta, con tus palabras y sin ayuda. Explica qué decides y por qué.';ta.maxLength=CASE_MAX_ANSWER;ta.rows=7;help.type='checkbox';help.checked=draft?draft.external_help===true:false;label.append(help,E('span',' Usé apuntes, otra persona u otra IA en esta etapa (se califica, pero no cuenta como evidencia)'));
 ta.oninput=()=>caseSaveDraft(goal,view,ta.value,help.checked);help.onchange=()=>caseSaveDraft(goal,view,ta.value,help.checked);
 b.append(X('h3',stage.prompt),ta,label,E('small','No verás la etapa siguiente ni los criterios hasta calificar esta.'));
 b.append(B('Calificar esta etapa',answerTap('Calificando tu respuesta…',async()=>{const at=screenKey();let out;try{out=await caseSubmitStage(goal,view,ta.value,help.checked)}catch(e){if(!/CASE_STAGE_CONFLICT|CASE_CLOSED|CASE_STAGE_ORDER/.test(e?.message||''))throw e;renderAt(at);note('Este caso cambió en otra pantalla. Esto es lo que quedó guardado.',true);return}note(out.evidence?'Etapa calificada. Se registró evidencia de '+out.evidence+' tema(s) que cuenta como una sola observación del caso.':'Etapa calificada. No se registró evidencia de esta etapa.');renderAt(at)})),B('Guardar y salir',()=>{caseSaveDraft(goal,view,ta.value,help.checked);page='dashboard';render()},true));
 if(caseUI.confirmClose){b.append(E('p','Ver la respuesta modelo cierra este caso: no podrás seguir respondiéndolo ni reintentarlo para ganar evidencia. Lo ya calificado se conserva.'),B('Sí, cerrar el caso y ver la respuesta modelo',()=>task('Abriendo la respuesta modelo…',async()=>{await caseShowModel(goal,view,true);render()})),B('Seguir con el caso',()=>{caseUI.confirmClose=false;render()},true))}
 else b.append(B('Ver la respuesta modelo (cierra el caso)',()=>{caseUI.confirmClose=true;render()},true));
 b.append(B('Abandonar este caso',()=>task('Abandonando…',async()=>{const res=await api('/api/case/abandon',{goal_id:goal.id,case_id:view.case_id}),next=caseClean(res&&res.case,goal);if(next){caseUI.view=next;caseSyncIndex(goal,next)}goal.case_draft=null;save();render()}),true))
}
async function caseShowModel(goal,view,close){const res=await api('/api/case/model',{goal_id:goal.id,case_id:view.case_id,...(close?{confirm_close:true}:{})}),next=caseClean(res&&res.case,goal);if(!next||!Array.isArray(res.stages))throw Error('La respuesta modelo llegó incompleta.');caseUI.model=res.stages.slice(0,5).map(s=>({index:Number(s.index)||0,kind:CASE_KIND_LABEL[s.kind]?s.kind:'diagnose',prompt:String(s.prompt||'').slice(0,500),model_answer:String(s.model_answer||'').slice(0,700),commentary:String(s.commentary||'').slice(0,500)}));caseUI.view=next;caseUI.confirmClose=false;caseSyncIndex(goal,next);goal.case_draft=null;save();return next}
function caseModelScreen(b,goal,view){b.append(X('h3','Respuesta modelo comentada · '+view.title),E('small','Es una forma razonada de resolverlo, no la única. Verla no cambia la evidencia ya registrada y cierra este caso.'));for(const s of caseUI.model){const d=E('details');d.className='case-stage';d.open=true;d.append(X('summary',`Etapa ${s.index+1} · ${CASE_KIND_LABEL[s.kind]}`),X('p',s.prompt),E('small','Respuesta modelo'),X('p',s.model_answer),E('small','Por qué'),X('p',s.commentary));const mine=view.stages_done.find(x=>x.index===s.index);if(mine)d.append(E('small','Tu respuesta:'),E('p',mine.answer));b.append(d)}b.append(B('Volver al caso',()=>{caseUI.model=null;render()},true))}
function caseHome(b,goal){
 const ids=caseEvidencedNodes(goal);b.append(E('p','Un caso práctico es un problema auténtico de varias decisiones que integra varios temas que ya practicaste. Tú respondes cada etapa con tus palabras y se califica contra criterios que no ves de antemano.'),E('small','Cuenta como desempeño de aplicación e interpretación solo si respondes sin ayuda; no concede dominio por sí solo y su calificación del modelo necesita una confirmación local.'));
 if(ids.length<CASE_MIN_TOPICS){b.append(E('p',`Aún no hay suficientes temas con evidencia propia (${ids.length} de ${CASE_MIN_TOPICS}). Practica más temas de esta meta y vuelve.`));return}
 const pick=casePick(goal);b.append(X('p','Temas que integraría: '+pick.map(id=>goal.nodes.find(n=>n.id===id)?.name||id).join(', ')),B('Empezar un caso',()=>task('Preparando tu caso…',async()=>{const at=screenKey();await caseStart(goal);renderAt(at)})))
}
async function caseViewPage(){
 const goal=g();if(!goal){page='home';render();return}if(caseUI.goal_id!==goal.id)caseReset(goal);const b=studyBlock(goal,'Caso práctico · '+goal.goal);
 if(!caseUI.loaded){b.append(E('p','Buscando tu caso…'));const at=screenKey();let ran=await task('Cargando tu caso…',async()=>{const id=caseBrowse===goal.id?'':expertToday(goal,'case_stage')?.case_id||'';try{await caseRefresh(goal,id)}catch(e){if(!id||!/no existe/.test(e?.message||''))throw e;await caseRefresh(goal)}});if(!ran){markViewPending(goal);b.append(E('p','Hay otra acción en curso; tu caso se carga en cuanto termine.'));return}if(caseUI.loaded){renderAt(at);return}b.append(E('p','No pude leer el caso ahora. No se perdió nada.'),B('Reintentar',()=>render()),B('Volver al mapa',()=>{page='dashboard';render()},true));if(expertToday(goal,'case_stage'))b.append(B('Seguir con la ruta',()=>expertToLearn(goal),true));return}
 const view=caseUI.view;if(caseUI.conflicts)b.append(E('small',`${caseUI.conflicts} etapa(s) tienen un identificador de intento en conflicto y no se registraron como evidencia.`));
 if(view&&caseUI.model){caseModelScreen(b,goal,view);return}
 if(caseTodayScreen(b,goal,view))return;
 if(view&&view.status==='ACTIVE'){caseActiveScreen(b,goal,view);b.append(B('Volver al mapa',()=>{page='dashboard';render()},true));return}
 if(view){b.append(X('h3',view.title),E('p','Estado: '+CASE_STATUS_LABEL[view.status]),X('p',view.situation));for(const s of view.stages_done)caseStageBlock(b,s);
  if(view.stages_done.length){b.append(E('h3','Resumen por tema'));for(const line of caseSummaryLines(view,goal))b.append(E('p',line));b.append(E('small','Cada etapa sin ayuda y con veredicto válido cuenta como una sola observación del caso para sus temas. Un fallo evaluable cuenta como cualquier otro.'))}
  if(view.status==='FINISHED'||view.model_viewed)b.append(B(view.model_viewed?'Ver la respuesta modelo otra vez':'Ver la respuesta modelo comentada',()=>task('Abriendo la respuesta modelo…',async()=>{await caseShowModel(goal,view,false);render()}),true));
  if(view.status==='FINISHED')b.append(B('Pedir validación a un mentor',()=>{startMentor(goal,{kind:'case',id:view.case_id});page='mentor';render()}));
  b.append(B('Empezar otro caso',()=>{caseUI.view=null;caseUI.model=null;render()},true),B('Volver al mapa',()=>{page='dashboard';render()},true));return}
 caseHome(b,goal);
 if(caseUI.history.length){const h=block('Tus casos anteriores');for(const c of caseUI.history)h.append(E('p',`${c.title} · ${CASE_STATUS_LABEL[c.status]}`),B('Abrir',()=>task('Abriendo…',async()=>{await caseRefresh(goal,c.case_id);render()}),true))}
 b.append(B('Validaciones de mentores',()=>{page='mentor';render()},true),B('Volver al mapa',()=>{page='dashboard';render()},true))
}
// ---- B. Validación de un mentor: atestación declarada, capa propia. Nunca es EVIDENCE: no toca cobertura, independencia, racha ni calendario. ----
function mentorEvents(goal){return (goal&&Array.isArray(goal.events)?goal.events:[]).filter(e=>e&&(e.type==='MENTOR_ATTESTATION'||e.type==='MENTOR_ATTESTATION_REVISION'))}
function mentorValues(raw,levelKeys=null){
 const name=String(raw&&raw.mentor_name||'').trim(),role=String(raw&&raw.mentor_role||'').trim(),date=String(raw&&raw.date||'').trim(),comment=String(raw&&raw.comment||'').trim(),levels=raw&&raw.levels&&typeof raw.levels==='object'?raw.levels:null;
 if(name.length<2||name.length>80)throw policyError('INVALID_MENTOR','Escribe el nombre del mentor (2 a 80 caracteres).');if(role.length<2||role.length>80)throw policyError('INVALID_MENTOR','Escribe el rol del mentor (2 a 80 caracteres).');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T12:00:00Z'))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)throw policyError('INVALID_MENTOR','La fecha debe tener el formato AAAA-MM-DD.');
 if(comment.length>400)throw policyError('INVALID_MENTOR','El comentario admite hasta 400 caracteres.');
 const keys=levels?Object.keys(levels):[];if(!keys.length||keys.length>8||keys.some(k=>!/^[a-z0-9_]{1,40}$/.test(k)||!Number.isInteger(levels[k])||levels[k]<0||levels[k]>3))throw policyError('INVALID_MENTOR','Captura un nivel de 0 a 3 por criterio.');
 if(levelKeys&&(keys.length!==levelKeys.length||levelKeys.some(k=>!keys.includes(k))))throw policyError('INVALID_MENTOR','Los niveles deben cubrir los mismos criterios de la atestación.');
 return {mentor_name:name,mentor_role:role,date,levels:Object.fromEntries(keys.map(k=>[k,levels[k]])),comment}
}
function mentorAdd(goal,attestation){
 const a=attestation&&typeof attestation==='object'?attestation:null;if(!a||a.type!=='MENTOR_ATTESTATION'||typeof a.attestation_id!=='string'||!a.attestation_id||a.code_verified!==true||a.declared_by!=='learner')throw policyError('INVALID_MENTOR','El registro del mentor no es válido.');
 if(!MENTOR_CODE_RE.test(String(a.code||'')))throw policyError('INVALID_MENTOR','El código de verificación no es válido.');
 const ids=Array.isArray(a.node_ids)?a.node_ids.map(String):[];if(!ids.length||ids.some(id=>!goal.nodes.some(n=>n.id===id)))throw policyError('INVALID_MENTOR','La validación apunta a temas que no están en esta meta.');
 goal.events=Array.isArray(goal.events)?goal.events:[];if(mentorEvents(goal).some(e=>e.type==='MENTOR_ATTESTATION'&&e.attestation_id===a.attestation_id))return false;
 const values=mentorValues(a),event={type:'MENTOR_ATTESTATION',attestation_id:a.attestation_id.slice(0,120),source:{kind:a.source&&a.source.kind==='challenge'?'challenge':'case',id:String(a.source&&a.source.id||'').slice(0,120),...(a.source&&a.source.attempt_id?{attempt_id:String(a.source.attempt_id).slice(0,120)}:{})},node_ids:ids,...values,code:a.code,content_digest:String(a.content_digest||''),declared_by:'learner',code_verified:true,...(typeof a.attestation_mac==='string'&&/^[0-9a-f]{64}$/.test(a.attestation_mac)?{attestation_mac:a.attestation_mac}:{}),goal_id:goal.id,at:Number.isFinite(a.at)?a.at:now(),policy_version:MENTOR_VERSION};
 goal.events.push(event);save();return true
}
// Edición/anulación: nunca se borra ni se sobrescribe; se agrega una revisión y el estado vigente se deriva del ledger.
function mentorRevise(goal,attestationId,action,input={}){
 const cur=mentorAttestations(goal).find(a=>a.id===attestationId);if(!cur)throw policyError('INVALID_MENTOR','La atestación no existe.');if(cur.voided)throw policyError('MENTOR_VOIDED','Esa atestación ya está anulada.');
 const base={type:'MENTOR_ATTESTATION_REVISION',revision_id:newId('mrev'),attestation_id:attestationId,action,at:now(),policy_version:MENTOR_VERSION},reason=String(input.reason||'').trim();
 if(action==='void'){if(reason.length<3||reason.length>300)throw policyError('INVALID_MENTOR','Anular exige un motivo (3 a 300 caracteres).');Object.assign(base,{reason})}
 else if(action==='edit'){Object.assign(base,mentorValues(input,Object.keys(cur.levels)));if(reason){if(reason.length<3||reason.length>300)throw policyError('INVALID_MENTOR','El motivo admite de 3 a 300 caracteres.');base.reason=reason}}
 else throw policyError('INVALID_MENTOR','Acción desconocida.');
 goal.events.push(base);save();return base
}
function mentorAttestations(goal){
 const map=new Map(),order=[];
 for(const e of mentorEvents(goal)){
  if(e.type==='MENTOR_ATTESTATION'){if(map.has(e.attestation_id))continue;map.set(e.attestation_id,{id:e.attestation_id,source:e.source||{},node_ids:Array.isArray(e.node_ids)?[...e.node_ids]:[],mentor_name:e.mentor_name,mentor_role:e.mentor_role,date:e.date,levels:{...(e.levels||{})},comment:e.comment||'',code:e.code,registered_at:Number(e.at)||0,verified:e.code_verified===true,voided:false,void_reason:'',history:[]});order.push(e.attestation_id);continue}
  const a=map.get(e.attestation_id);if(!a||a.voided)continue;
  if(e.action==='void'){a.history.push({action:'void',at:e.at,reason:e.reason||''});a.voided=true;a.void_reason=e.reason||''}
  else if(e.action==='edit'){a.history.push({action:'edit',at:e.at,reason:e.reason||'',before:{mentor_name:a.mentor_name,mentor_role:a.mentor_role,date:a.date,levels:{...a.levels},comment:a.comment}});Object.assign(a,{mentor_name:e.mentor_name,mentor_role:e.mentor_role,date:e.date,levels:{...(e.levels||{})},comment:e.comment||''})}
 }
 return order.map(id=>map.get(id))
}
// La vigencia cuenta desde la fecha más antigua entre la declarada y la del registro: una fecha inventada hacia delante no la alarga.
// Una fecha declarada posterior al registro (+1 día) o un registro en el futuro no son creíbles: la validación se trata como vencida, nunca como eterna.
function mentorEffectiveAt(a){const declared=Date.parse(String(a.date)+'T12:00:00Z'),reg=Number(a.registered_at);if(!Number.isFinite(declared)||!Number.isFinite(reg)||reg<=0||declared>reg+DAY)return NaN;return Math.min(declared,reg)}
function mentorLine(a){if(a.verified===false)return `Declarado por ti, sin verificar en esta instalación: ${a.mentor_name}, ${a.mentor_role}, ${a.date}`;return `Validado por ${a.mentor_name}, ${a.mentor_role}, ${a.date} (declarado por ti)`}
function mentorStateOf(a,at=now()){if(a.voided)return 'voided';const eff=mentorEffectiveAt(a);if(!Number.isFinite(eff)||Number(a.registered_at)>at+DAY||at-eff>EXPERT_STALE_DAYS*DAY)return 'expired';if(a.verified===false)return 'unverified';const levels=Object.values(a.levels);return levels.length>0&&levels.every(v=>v>=2)?'declared':'observed'}
function mentorNodeState(goal,nodeId,at=now()){
 const items=mentorAttestations(goal).filter(a=>!a.voided&&a.node_ids.includes(nodeId));if(!items.length)return {state:'none',label:MENTOR_STATE_TEXT.none,attestation:null,line:''};
 const rank=x=>(x.verified!==false?1e15:0)+(Number.isFinite(mentorEffectiveAt(x))?mentorEffectiveAt(x):-1e14),best=[...items].sort((x,y)=>rank(y)-rank(x))[0],state=mentorStateOf(best,at);
 return {state,label:MENTOR_STATE_TEXT[state],attestation:best,line:mentorLine(best)}
}
function rememberChallengeReport(goal,c,attemptId,evidence,reflection,res){
 if(!c||!res||res.status==='INSUFFICIENT'||!c.item_id||!c.commit_attempt_id)return false;goal.challenge_reports=Array.isArray(goal.challenge_reports)?goal.challenge_reports:[];
 if(goal.challenge_reports.some(r=>r&&r.attempt_id===attemptId))return false;goal.challenge_reports.unshift({item_id:c.item_id,node_id:c.node_id,title:String(c.pub&&c.pub.title||'').slice(0,90),commit_attempt_id:c.commit_attempt_id,attempt_id:attemptId,evidence:Object.fromEntries(Object.entries(evidence||{}).slice(0,3).map(([k,v])=>[String(k).slice(0,30),String(v).slice(0,500)])),reflection:String(reflection||'').slice(0,900),at:now()});if(goal.challenge_reports.length>10)goal.challenge_reports.length=10;save();return true
}
let mentorUI={goal_id:null,source:null,pack:null,notice:'',editing:null,voiding:null};
function startMentor(goal,source){mentorUI={goal_id:goal.id,source,pack:null,notice:'',editing:null,voiding:null}}
function mentorSourceForRequest(goal,src){if(!src)return null;if(src.kind==='case')return {kind:'case',id:src.id};const r=(goal.challenge_reports||[]).find(x=>x&&x.attempt_id===src.attempt_id);return r?{kind:'challenge',id:r.item_id,attempt_id:r.attempt_id,commit_attempt_id:r.commit_attempt_id,evidence:r.evidence,reflection:r.reflection}:null}
async function mentorRequestPackage(goal,src){const source=mentorSourceForRequest(goal,src);if(!source)throw Error('No encuentro la fuente de ese paquete.');const pack=await api('/api/mentor/package',{goal_id:goal.id,source});if(!pack||typeof pack.html!=='string'||typeof pack.text!=='string'||!MENTOR_CODE_RE.test(String(pack.code||''))||!Array.isArray(pack.criteria)||!pack.criteria.length)throw Error('El paquete llegó incompleto.');mentorUI.pack={...pack,request:source,criteria:pack.criteria.map(c=>({id:String(c.id),text:String(c.text)})),node_ids:(pack.node_ids||[]).map(String)};return mentorUI.pack}
function mentorDownload(pack){const url=URL.createObjectURL(new Blob([pack.html],{type:'text/html;charset=utf-8'})),a=E('a');a.href=url;a.download=String(pack.filename||'validacion-mentor.html').replace(/[^A-Za-z0-9._-]/g,'-');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function mentorCopy(pack){if(typeof navigator!=='undefined'&&navigator.clipboard&&navigator.clipboard.writeText){await navigator.clipboard.writeText(pack.text);return true}return false}
async function mentorRegister(goal,pack,form){
 const levels={};for(const c of pack.criteria){const raw=form.levels[c.id],v=raw===''||raw==null?NaN:Number(raw);if(!Number.isInteger(v)||v<0||v>3)throw Error('Captura un nivel para cada criterio.');levels[c.id]=v}
 const res=await api('/api/mentor/register',{goal_id:goal.id,source:pack.request,attestation_id:newId('mentor'),mentor_name:form.name,mentor_role:form.role,date:form.date,levels,comment:form.comment,code:form.code});
 if(!res||!res.attestation)throw Error('El registro llegó incompleto.');mentorAdd(goal,res.attestation);return res
}
function mentorForm(parent,goal,pack){
 const name=E('input'),role=E('input'),date=E('input'),comment=E('textarea'),code=E('input'),selects={};name.placeholder='Nombre del mentor';role.placeholder='Rol del mentor (por ejemplo, ingeniero de calidad)';date.type='date';date.value=new Date(now()).toISOString().slice(0,10);comment.placeholder='Comentario del mentor (opcional)';code.placeholder='Código de verificación que devolvió el mentor';
 parent.append(E('h3','Registrar lo que dictaminó el mentor'),E('small','Captura lo que el mentor te devolvió. Es una atestación declarada por ti: la app no verifica quién es el mentor.'),name,role,date);
 for(const c of pack.criteria){const row=E('div'),sel=E('select'),blank=E('option','Elige un nivel');blank.value='';sel.append(blank);row.append(E('small',c.text));for(const [n,t] of MENTOR_SCALE){const o=E('option',`${n} · ${t}`);o.value=String(n);sel.append(o)}selects[c.id]=sel;row.append(sel);parent.append(row)}
 parent.append(comment,code,B('Registrar validación (declarada)',()=>task('Verificando el código…',async()=>{const levels={};for(const c of pack.criteria)levels[c.id]=selects[c.id].value;await mentorRegister(goal,pack,{name:name.value,role:role.value,date:date.value,comment:comment.value,code:code.value,levels});mentorUI.pack=null;mentorUI.notice='Validación registrada como declarada por ti.';render()})))
}
function mentorListBlock(goal){
 const b=block('Validaciones registradas');b.append(E('small','Siempre se muestran como declaradas por ti. No cuentan como evidencia, dominio ni cobertura.'));const items=mentorAttestations(goal);if(!items.length)b.append(E('p','Aún no hay validaciones.'));
 for(const a of items){const box=E('div');box.className='mentor-item';const state=mentorStateOf(a),chip=E('span',state==='voided'?'Anulada':MENTOR_STATE_TEXT[state]);chip.className='mentor-state '+(state==='declared'?'s-declared':state==='observed'?'s-observed':state==='expired'?'s-expired':'s-none');
  box.append(chip,E('p',mentorLine(a)),X('small','Temas: '+a.node_ids.map(id=>goal.nodes.find(n=>n.id===id)?.name||id).join(', ')+' · Niveles: '+Object.entries(a.levels).map(([k,v])=>`${k.replace(/^c_/,'')} ${v}`).join(', ')));if(a.comment)box.append(E('small','Comentario: '+a.comment));if(a.voided)box.append(E('small','Motivo de la anulación: '+a.void_reason));
  for(const h of a.history)box.append(X('small',(h.action==='void'?'Anulada':'Editada')+' el '+new Date(h.at).toISOString().slice(0,10)+(h.reason?' · '+h.reason:'')+(h.before?` · antes: ${h.before.mentor_name}, ${h.before.mentor_role}, ${h.before.date}`:'')));
  if(!a.voided){
   if(mentorUI.editing===a.id){const name=E('input'),role=E('input'),date=E('input'),comment=E('textarea'),reason=E('input'),sels={};name.value=a.mentor_name;role.value=a.mentor_role;date.value=a.date;comment.value=a.comment;reason.placeholder='Motivo de la edición (opcional)';box.append(name,role,date);for(const k of Object.keys(a.levels)){const sel=E('input');sel.type='number';sel.min='0';sel.max='3';sel.value=String(a.levels[k]);sels[k]=sel;box.append(E('small','Nivel · '+k.replace(/^c_/,'')),sel)}box.append(comment,reason,B('Guardar edición',()=>{try{const levels={};for(const k of Object.keys(sels))levels[k]=Number(sels[k].value);mentorRevise(goal,a.id,'edit',{mentor_name:name.value,mentor_role:role.value,date:date.value,levels,comment:comment.value,reason:reason.value});mentorUI.editing=null;render()}catch(e){note(e&&e.message||String(e),true)}}),B('Cancelar',()=>{mentorUI.editing=null;render()},true))}
   else if(mentorUI.voiding===a.id){const reason=E('input');reason.placeholder='Motivo (obligatorio)';box.append(reason,B('Confirmar anulación',()=>{try{mentorRevise(goal,a.id,'void',{reason:reason.value});mentorUI.voiding=null;render()}catch(e){note(e&&e.message||String(e),true)}}),B('Cancelar',()=>{mentorUI.voiding=null;render()},true))}
   else box.append(B('Editar',()=>{mentorUI.editing=a.id;mentorUI.voiding=null;render()},true),B('Anular',()=>{mentorUI.voiding=a.id;mentorUI.editing=null;render()},true))}
  b.append(box)}
}
function mentorView(){
 const goal=g();if(!goal){page='home';render();return}app.replaceChildren();nav();if(mentorUI.goal_id!==goal.id)startMentor(goal,null);
 const b=block('Validación de un mentor · '+goal.goal,'activity-panel');
 b.append(E('p','Un mentor es una persona real que ve lo que hiciste y dictamina lo que observa. Generas un paquete para compartir (archivo o texto), el mentor llena su hoja y te devuelve un código; tú registras lo que dictaminó.'),E('small','Importante: esto es una atestación declarada por ti, no una certificación. La app no verifica quién es el mentor y no impide validarte a ti mismo. El paquete no incluye la rúbrica ni la respuesta modelo.'));
 if(mentorUI.notice)b.append(E('p',mentorUI.notice));
 if(mentorUI.pack){const pack=mentorUI.pack;b.append(X('h3','Paquete: '+pack.title),E('p','Código de verificación:'));const code=E('p',pack.code);code.className='mentor-code';b.append(code,B('Descargar paquete (HTML)',()=>mentorDownload(pack)),B('Copiar como texto',()=>task('Copiando…',async()=>{note(await mentorCopy(pack)?'Texto copiado.':'Tu navegador no permitió copiar; descarga el archivo.')}),true),B('Descartar este paquete',()=>{mentorUI.pack=null;render()},true));mentorForm(b,goal,pack)}
 else{if(!mentorUI.synced){mentorUI.synced=true;caseRefresh(goal).then(()=>{if(page==='mentor')render()}).catch(()=>{})}const finished=caseList(goal).filter(c=>c&&c.status==='FINISHED'&&(!caseUI.loaded||caseUI.history.some(h=>h.case_id===c.case_id))),reports=(goal.challenge_reports||[]).filter(r=>r&&r.attempt_id);b.append(E('h3','¿Qué quieres que valide?'));if(!finished.length&&!reports.length)b.append(E('p','Aún no tienes un caso terminado ni un reto del mundo real con informe.'));
  for(const c of finished)b.append(X('p','Caso: '+c.title),B('Generar paquete de este caso',()=>task('Preparando el paquete…',async()=>{await mentorRequestPackage(goal,{kind:'case',id:c.case_id});render()}),true));
  for(const r of reports)b.append(X('p','Reto: '+(r.title||'sin título')),B('Generar paquete de este reto',()=>task('Preparando el paquete…',async()=>{await mentorRequestPackage(goal,{kind:'challenge',attempt_id:r.attempt_id});render()}),true))}
 b.append(B('Volver al caso práctico',()=>{page='case';render()},true),B('Volver al mapa',()=>{page='dashboard';render()},true));mentorListBlock(goal)
}
function authenticLine(box,goal,nodeId){const st=mentorNodeState(goal,nodeId),row=E('p'),chip=X('span',st.label);chip.className='mentor-state '+(st.state==='declared'?'s-declared':st.state==='observed'?'s-observed':st.state==='expired'||st.state==='unverified'?'s-expired':'s-none');row.append(E('span','Desempeño auténtico (ejercer): '),chip);box.append(row);if(st.attestation)box.append(E('small',st.line+' · declarada, no verificada; no cuenta en las 7 capas ni concede dominio.'))}
function normalizeCaseIndex(list){return (Array.isArray(list)?list:[]).filter(c=>c&&typeof c==='object'&&typeof c.case_id==='string'&&c.case_id).slice(0,50).map(c=>({case_id:c.case_id.slice(0,120),title:String(c.title||'').slice(0,100),status:CASE_STATUS_LABEL[c.status]?c.status:'ACTIVE',node_ids:(Array.isArray(c.node_ids)?c.node_ids:[]).map(String).slice(0,5),stage_count:Number(c.stage_count)||0,created_at:Number(c.created_at)||0}))}
function normalizeCaseDraft(d){return d&&typeof d==='object'&&typeof d.case_id==='string'&&Number.isInteger(d.stage)?{case_id:d.case_id.slice(0,120),stage:d.stage,attempt_id:typeof d.attempt_id==='string'&&d.attempt_id?d.attempt_id.slice(0,120):newId('attempt'),text:String(d.text||'').slice(0,1500),external_help:d.external_help===true}:null}
const stepsUnavailable=new Set();
const DEPTH_OPTIONS=[['curiosidad','Curiosidad: entender lo esencial'],['solido','Sólido: usarlo con confianza'],['profesional','Profesional: resolver problemas reales'],['experto','Experto: dominio profundo']];
