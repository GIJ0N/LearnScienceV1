// Caso rápido (lote 3 C): dos campos, «¿Qué pasó?» y «¿Qué crees que lo causó?» (o «No sé todavía»).
// Guarda con caseLogAdd (case_log_v1): un caso con causa entra al repaso existente. «Completar» abre el formulario
// completo con lo escrito. No llama al modelo y no sale del PC; no crea evidencia ni cobertura.
const CASE_QUICK_NOT_SURE='No sé todavía';
let caseQuickUI=null;// {goalId, prefill: {what, why}, missionId}
function caseQuickGoto(goalId,opts={}){caseQuickUI={goalId,prefill:opts.prefill||{},missionId:opts.missionId||null};page='caso_rapido';render()}
// Título corto: hasta 80 caracteres, sin cortar una palabra (lote 3d 9b).
function titleOf(text){return text.length<=80?text:text.slice(0,80).replace(/\s+\S*$/,'')+'…'}
function caseQuickFields(what,why,origin=null){
  const unknown=why.trim()===CASE_QUICK_NOT_SURE;
  return {title:titleOf(what.trim()),symptom:what.trim(),root_cause:unknown?'':why.trim(),root_cause_unknown:unknown,node_ids:[],origin:origin==='mission'?'mission':null};
}
function caseQuickView(){
  const goal=store.goals.find(x=>x&&x.id===caseQuickUI?.goalId);
  if(!goal){page='home';render();return}
  const box=studyBlock(goal,'Caso rápido');
  box.append(E('small','No escribas nombres ni datos confidenciales. Se guarda en tu servidor. Solo se envía a la IA si después eliges «Profundizar con el tutor».'));
  const what=E('textarea'),why=E('textarea');
  what.maxLength=CASE_LOG_LIMITS.symptom;why.maxLength=CASE_LOG_LIMITS.root_cause;
  for(const ta of [what,why])if(ta.style)ta.style.minHeight='52px';
  what.placeholder='Qué pasó, en una o dos frases.';why.placeholder='Qué crees que lo causó.';
  what.value=caseQuickUI.prefill?.what||'';why.value=caseQuickUI.prefill?.why||'';
  const grow=ta=>{if(ta.style&&ta.scrollHeight){ta.style.height='auto';ta.style.height=ta.scrollHeight+'px'}};
  for(const ta of [what,why])ta.addEventListener('input',()=>grow(ta));
  box.append(E('p','¿Qué pasó?'),what);
  const causa=E('div');causa.className='close-actions';const marcaNoSe=()=>nosé.setAttribute?.('aria-pressed',why.value.trim()===CASE_QUICK_NOT_SURE?'true':'false');const nosé=B(CASE_QUICK_NOT_SURE,()=>{why.value=why.value.trim()===CASE_QUICK_NOT_SURE?'':CASE_QUICK_NOT_SURE;marcaNoSe();why.dispatchEvent?.(new Event('input'))},true);marcaNoSe();causa.append(E('p','¿Qué crees que lo causó?'),nosé);
  box.append(causa,why);
  for(const ta of [what,why])grow(ta);// el texto prellenado cabe sin barra de desplazamiento
  const save_=()=>{
    const w=what.value.trim(),c=why.value.trim();
    if(!w){note('Escribe qué pasó para guardar el caso.',true);return null}
    if(!c){note('Escribe qué crees que lo causó, o «No sé todavía».',true);return null}
    const fields=caseQuickFields(w,c,caseQuickUI.missionId?'mission':null);
    const rec=caseLogAdd(goal,fields);
    if(caseQuickUI.missionId){
      const mission=missionList(goal).find(r=>r.id===caseQuickUI.missionId);
      if(mission){mission.saved_case=true;missionEvent(goal,'MISSION_CASE_SAVED',mission.node_id,now(),{mission_id:mission.id,case_id:rec.id})}
    }
    return rec;
  };
  // Sin qué pasó o sin causa (ni «No sé todavía») el botón no puede guardar: queda deshabilitado, no repite el mismo aviso.
  const guardar=B('Guardar caso',()=>{try{const rec=save_();if(rec){save();caseLogGoto('bitacora_view',{goalId:goal.id,caseId:rec.id})}}catch(e){note(e.message||String(e),true)}});
  const falta=E('small');falta.className='field-hint';
  const sincronizarGuardar=()=>{const sinQue=!what.value.trim(),sinCausa=!why.value.trim();guardar.disabled=sinQue||sinCausa;falta.textContent=sinQue?'Falta: escribe qué pasó.':sinCausa?'Falta: escribe qué crees que lo causó, o «No sé todavía».':''};
  for(const ta of [what,why])ta.addEventListener('input',sincronizarGuardar);
  sincronizarGuardar();
  box.append(falta,guardar);
  const row=E('div');row.className='close-actions pair';
  row.append(B('Completar',()=>{
    const w=what.value.trim(),c=why.value.trim();
    bitacoraUI={goalId:goal.id,caseId:null,prefill:{title:w.slice(0,80),symptom:w,root_cause:c===CASE_QUICK_NOT_SURE?'':c,root_cause_unknown:c===CASE_QUICK_NOT_SURE,origin:caseQuickUI.missionId?'mission':null}};
    page='bitacora_form';render();
  },true),B('Cancelar',()=>{page='dashboard';render()},true));
  box.append(row);
}
if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{caseQuickGoto,caseQuickFields,CASE_QUICK_NOT_SURE,caseQuickStateForTests:()=>caseQuickUI});}
