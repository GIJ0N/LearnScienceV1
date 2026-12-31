const EXPERT_VERSION='expert_panel_v1.1',EXPERT_LAYERS=Object.freeze([
 {id:'comprehension',name:'Comprensión',next:'Resuelve la comprobación de comprensión del tema.'},
 {id:'independence',name:'Independencia',next:'Resuelve dos actividades distintas sin pistas.'},
 {id:'retention',name:'Retención',next:'Haz un repaso sin ayuda pasados al menos 30 días desde la última exposición.'},
 {id:'discrimination',name:'Discriminación',next:'Acierta dos preguntas de práctica intercalada seguidas de un acierto.'},
 {id:'composition',name:'Composición',next:'Acierta dos problemas de composición, el último acertado.'},
 {id:'transfer',name:'Transferencia',next:'Acierta sin ayuda una variante nueva del problema.'},
 {id:'calibration',name:'Calibración',next:'Indica tu confianza en al menos 4 respuestas seguras o dudosas y que coincida con el resultado.'}]),
 EXPERT_STALE_DAYS=60,EXPERT_RETENTION_MET_DAYS=30,EXPERT_RETENTION_PARTIAL_DAYS=7,EXPERT_REVALIDATE_ACTION='Haz un repaso para revalidar',CALIBRATION_HIGH=70,CALIBRATION_LOW=40,CALIBRATION_MET_RATE=0.75,CALIBRATION_MET_N=4,CALIBRATION_PARTIAL_N=2;
function expertOutcome(e){if(!e||typeof e!=='object')return null;if(e.type==='EVIDENCE'){if(e.evidence_role==='evaluation')return null;let r=resultStatus(e.result??e.status);return r==='CORRECT'?true:r==='UNKNOWN'?null:false}if(['STEP_CHECK','DISCRIMINATION','COMPOSITION','CONFIRMATION'].includes(e.type))return e.status==='CORRECT'?true:e.status==='MISCONCEPTION'?false:null;return null}
function expertConfidenceEvents(goal,id=null){return (goal.events||[]).filter(e=>e&&(id===null||e.node_id===id)&&expertOutcome(e)!==null&&Number.isFinite(e.learner_confidence)&&e.learner_confidence>=0&&e.learner_confidence<=100)}
function calibrationSummary(goal,id=null){let items=expertConfidenceEvents(goal,id).map(e=>({c:e.learner_confidence,ok:expertOutcome(e)})),high=items.filter(x=>x.c>=CALIBRATION_HIGH),low=items.filter(x=>x.c<=CALIBRATION_LOW),decisive=high.length+low.length,aligned=high.filter(x=>x.ok).length+low.filter(x=>!x.ok).length,band=(a,b)=>{let xs=items.filter(x=>x.c>=a&&x.c<=b);return {from:a,to:b,n:xs.length,correct:xs.filter(x=>x.ok).length,accuracy:xs.length?xs.filter(x=>x.ok).length/xs.length:null}};return {answered:items.length,decisive,aligned,rate:decisive?aligned/decisive:null,overconfident:high.filter(x=>!x.ok).length,underconfident:low.filter(x=>x.ok).length,bands:[band(0,39),band(40,69),band(70,100)]}}
function expertAt(e){let t=Number(e&&(e.timestamp??e.at));return Number.isFinite(t)&&t>0?t:0}
function expertLast(xs){return Math.max(0,...xs.map(expertAt))}
function expertLayers(goal,id){let ev=(goal.events||[]).filter(e=>e&&e.node_id===id),anchored=trustAnchored(goal,id),learn=ev.filter(e=>e.type==='EVIDENCE'&&e.evidence_role==='learning'&&!(e.trust_policy_version&&e.evaluator_trust==='model_single'&&!anchored)),status=(met,partial)=>met?'met':partial?'partial':'none',last=xs=>xs[xs.length-1],out={},lastAt={};
 let comp=learn.filter(e=>e.phase==='COMPREHENSION'&&resultStatus(e.result??e.status)!=='UNKNOWN');let cconf=ev.filter(e=>e.type==='CONFIRMATION'&&['BETO_SESSION','ERROR_FIX'].includes(e.confirms_type)&&e.status!=='UNKNOWN');out.comprehension=status(comp.some(e=>resultStatus(e.result??e.status)==='CORRECT')||cconf.some(e=>e.status==='CORRECT'),comp.length>0||cconf.length>0);lastAt.comprehension=expertLast([...comp.filter(e=>resultStatus(e.result??e.status)==='CORRECT'),...cconf.filter(e=>e.status==='CORRECT')]);
 let ind=learn.filter(e=>e.is_independent===true&&resultStatus(e.result??e.status)==='CORRECT'&&eventBand(e)!=='base'),indActs=new Set(ind.map(e=>e.case_id||e.activity_id||e.evidence_id));out.independence=status(indActs.size>=2&&delayedConfirmed((goal.coverage||[]).find(c=>c.id===id)||{dimensions:[]},goal.events||[]),indActs.size>=1);lastAt.independence=expertLast(ind);
 let rev=learn.filter(e=>e.phase==='REVIEW'&&resultStatus(e.result??e.status)==='CORRECT'&&(Number(e.help_used)||0)===0),delay=Math.max(0,...rev.map(e=>Number(e.delay_ms_from_last_exposure)||0));out.retention=status(delay>=EXPERT_RETENTION_MET_DAYS*DAY,delay>=EXPERT_RETENTION_PARTIAL_DAYS*DAY);lastAt.retention=expertLast(rev);
 for(let [layer,type] of [['discrimination','DISCRIMINATION'],['composition','COMPOSITION']]){let xs=ev.filter(e=>e.type===type&&expertOutcome(e)!==null),ok=xs.filter(e=>expertOutcome(e)).length;out[layer]=status(ok>=2&&expertOutcome(last(xs)),ok>=1);lastAt[layer]=expertLast(xs.filter(e=>expertOutcome(e)))}
 let novel=learn.filter(e=>transferProbeEvent(e)&&resultStatus(e.result??e.status)==='CORRECT');let tconf=ev.filter(e=>e.type==='CONFIRMATION'&&e.confirms_type==='CHALLENGE_REPORT'&&e.status==='CORRECT'),tsrc=c=>ev.find(e=>e.type==='CHALLENGE_REPORT'&&e.attempt_id===c.confirms_attempt_id);out.transfer=status(novel.some(e=>e.is_independent===true)||tconf.some(c=>tsrc(c)?.status==='CORRECT'),novel.length>0||tconf.some(c=>tsrc(c)?.status==='PARTIAL'));lastAt.transfer=expertLast([...novel.filter(e=>e.is_independent===true),...tconf.filter(c=>tsrc(c)?.status==='CORRECT')]);
 let cal=calibrationSummary(goal,id);out.calibration=status(cal.decisive>=CALIBRATION_MET_N&&cal.rate>=CALIBRATION_MET_RATE,cal.decisive>=CALIBRATION_PARTIAL_N);lastAt.calibration=expertLast(expertConfidenceEvents(goal,id));
 for(let l of EXPERT_LAYERS)if(out[l.id]==='met'&&lastAt[l.id]>0&&now()-lastAt[l.id]>EXPERT_STALE_DAYS*DAY)out[l.id]='stale';
 let met=EXPERT_LAYERS.filter(l=>out[l.id]==='met').length,gap=EXPERT_LAYERS.find(l=>out[l.id]!=='met')||null,label=met===0?(Object.values(out).some(v=>v==='partial'||v==='stale')?'Iniciando':'Sin medir'):met<=2?'Base':met<=4?'Competente':met<=6?'Sólido':'Experto (según la evidencia registrada)';
 return {version:EXPERT_VERSION,node_id:id,layers:out,met,total:EXPERT_LAYERS.length,label,next:gap?{layer:gap.id,name:gap.name,action:out[gap.id]==='stale'?EXPERT_REVALIDATE_ACTION:gap.next}:null,last_at:lastAt,calibration:cal}}
function expertPanel(goal){return goal.nodes.map(n=>({node:n,...expertLayers(goal,n.id)}))}
function expertMark(v){return v==='met'?'●':v==='partial'?'◐':v==='stale'?'↻':'○'}
function expertLayerText(v,name){return `${expertMark(v)} ${name}${v==='stale'?' · Por revalidar':''}`}
const REPORT_VERSION='usage_report_v1',REPORT_MIN_N=3,REPORT_MODALITIES=[
['learning','Práctica de la ruta',e=>e.type==='EVIDENCE'&&e.evidence_role==='learning'&&e.phase!=='REVIEW',e=>resultStatus(e.result??e.status)==='CORRECT',false],
['review','Repasos',e=>e.type==='EVIDENCE'&&e.phase==='REVIEW',e=>resultStatus(e.result??e.status)==='CORRECT',false],
['step_check','Lección por pasos',e=>e.type==='STEP_CHECK',e=>e.status==='CORRECT',false],
['discrimination','Distinguir ideas',e=>e.type==='DISCRIMINATION'&&e.variant!=='error_hunt',e=>e.status==='CORRECT',false],
['error_hunt','Encuentra el error',e=>e.type==='DISCRIMINATION'&&e.variant==='error_hunt',e=>e.status==='CORRECT',false],
['composition','Composición',e=>e.type==='COMPOSITION',e=>e.status==='CORRECT',false],
['confirmation','Confirmación local',e=>e.type==='CONFIRMATION',e=>e.status==='CORRECT',false],
['error_fix','Corrección escrita',e=>e.type==='ERROR_FIX',e=>e.status==='CORRECT',true],
['beto','Enséñale a Beto',e=>e.type==='BETO_SESSION',e=>e.status==='CORRECT',true],
['challenge','Retos del mundo real',e=>e.type==='CHALLENGE_REPORT',e=>e.status==='CORRECT',true]],
REPORT_RETENTION=[['lt1d','Menos de 1 día',0,1],['d1_3','1 a 3 días',1,3],['d3_7','3 a 7 días',3,7],['d7_21','1 a 3 semanas',7,21],['gt21d','Más de 3 semanas',21,Infinity]];
// Tiempo hasta dominar (usage_report_v1): se deriva de lo ya registrado; no crea ni cambia evidencia.
// Empieza en el primer estudio del tema (el diagnóstico no cuenta) y acaba en la primera respuesta con la que la cobertura
// ya bastaba. «confirmed» exige además el acierto de otro día. Solo entran temas que hoy siguen con evidencia suficiente.
const STUDY_GAP_MS=10*60000,STUDY_START_TYPES=new Set(['TEACHING_EXPOSURE','CONTENT_EXPOSURE','STEP_CHECK','DIRECT_TEACHING','EVIDENCE']);
function studyMinutes(events,id,from,to){let total=0,prev=null;for(const e of events){if(prev!==null&&e.t>from&&e.t<=to&&e.id===id&&e.t-prev<=STUDY_GAP_MS)total+=e.t-prev;prev=e.t}return Math.round(total/60000)}
function masteryTimes(goal){
 const stamp=e=>Number(e?.timestamp??e?.at)||0,all=(Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&typeof e==='object'&&stamp(e)>0),
  line=all.map(e=>({t:stamp(e),id:e.node_id||null})).sort((a,b)=>a.t-b.t),out=[];
 for(const n of Array.isArray(goal?.nodes)?goal.nodes:[]){
  const c=(goal.coverage||[]).find(x=>x&&x.id===n.id);if(!c||!settled(goal,n.id)||(c.dimensions||[]).some(d=>(d?.evidence||[]).some(e=>!stamp(e))))continue;// sin fecha no se inventa un tiempo
  const mine=all.filter(e=>e.node_id===n.id),starts=mine.filter(e=>STUDY_START_TYPES.has(e.type)&&e.evidence_role!=='diagnostic'&&e.phase!=='DIAGNOSTIC').map(stamp);if(!starts.length)continue;
  const from=Math.min(...starts),at=t=>deriveCoverage({...c,dimensions:(c.dimensions||[]).map(d=>({...d,evidence:(d.evidence||[]).filter(e=>stamp(e)<=t)}))},{events:all.filter(e=>stamp(e)<=t)});
  let enough=null,confirmed=null;
  for(const t of [...new Set(mine.map(stamp))].filter(t=>t>=from).sort((a,b)=>a-b)){const r=at(t);if(enough===null&&r.total>0&&r.done===r.total)enough=t;if(r.mastered){confirmed=t;break}}
  if(enough===null)continue;
  out.push({node_id:n.id,name:String(n.name||''),answers:mine.filter(e=>e.type==='EVIDENCE'&&stamp(e)>=from&&stamp(e)<=enough).length,minutes:studyMinutes(line,n.id,from,enough),days_to_enough:(enough-from)/DAY,days_to_confirmed:confirmed===null?null:(confirmed-from)/DAY});
 }
 return out
}
function median(xs){if(!xs.length)return null;const s=[...xs].sort((a,b)=>a-b),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2}
function masterySummary(goal){const topics=masteryTimes(goal),conf=topics.map(t=>t.days_to_confirmed).filter(x=>x!==null);return {topics,n:topics.length,median_minutes:median(topics.map(t=>t.minutes)),median_answers:median(topics.map(t=>t.answers)),median_days:median(topics.map(t=>t.days_to_enough)),confirmed_n:conf.length,median_days_confirmed:median(conf)}}
function masteryLines(m){
 if(!m.n)return ['Tiempo por tema: aún no hay temas con evidencia suficiente.'];
 const mins=x=>x<1?'menos de 1 min':`${Math.round(x)} min`,dur=d=>d<1?'menos de un día':`${Math.round(d)} ${Math.round(d)===1?'día':'días'}`,L=['Tiempo por tema (minutos activos estimados; no cuenta pausas de más de 10 minutos):'];
 if(m.n>=REPORT_MIN_N)L.push(`  Lo típico: ${mins(m.median_minutes)} y ${Math.round(m.median_answers)} respuestas hasta tener evidencia suficiente`+(m.confirmed_n>=REPORT_MIN_N?`; confirmado en ${dur(m.median_days_confirmed)}.`:'.'));
 for(const t of m.topics.slice(-8))L.push(`  ${t.name}: ${mins(t.minutes)}, ${t.answers} ${t.answers===1?'respuesta':'respuestas'}, `+(t.days_to_confirmed===null?'falta confirmarlo otro día':'confirmado en '+dur(t.days_to_confirmed)));
 return L
}
function usageReport(goal,now=Date.now()){let events=Array.isArray(goal?.events)?goal.events.filter(e=>e&&typeof e==='object'):[],reviews=Array.isArray(goal?.reviews)?goal.reviews:[],ts=e=>Number(e?.timestamp??e?.at)||null,times=events.filter(e=>e.type!=='MISSION_SKIPPED'&&!(e.type==='MISSION_VERDICT'&&e.verdict==='not_done')).map(ts).filter(Boolean),// lote 3d 9: «Ahora no» y «No pude hacerla» no son días activos
rate=(c,n)=>n>=REPORT_MIN_N?c/n:null,
days=new Set(times.map(t=>new Date(t).toISOString().slice(0,10))),
modalities=REPORT_MODALITIES.map(([id,label,pick,ok,provisional])=>{let xs=events.filter(pick);return {id,label,n:xs.length,correct:xs.filter(ok).length,provisional}}).filter(m=>m.n>0),
rev=events.filter(e=>e.type==='EVIDENCE'&&e.phase==='REVIEW'),clean=rev.filter(e=>(Number(e.help_used)||0)===0),
retention=REPORT_RETENTION.map(([id,label,from,to])=>{let xs=clean.filter(e=>{let d=Number(e.delay_ms_from_last_exposure)||0;return d>=from*DAY&&d<to*DAY}),c=xs.filter(e=>resultStatus(e.result??e.status)==='CORRECT').length;return {id,label,n:xs.length,correct:c,rate:rate(c,xs.length)}}),
learn=events.filter(e=>e.type==='EVIDENCE'&&e.evidence_role==='learning'),helped=learn.filter(e=>(Number(e.help_used)||0)>0),
expert={};for(let r of Array.isArray(goal?.nodes)?expertPanel(goal):[])expert[r.label]=(expert[r.label]||0)+1;
return {version:REPORT_VERSION,generated_at:now,goal:String(goal?.goal||''),
period:{first:times.length?Math.min(...times):null,last:times.length?Math.max(...times):null,active_days:days.size,events_last_7_days:times.filter(t=>t>=now-7*DAY).length},
modalities,retention,retention_with_help:rev.length-clean.length,calibration:calibrationSummary(goal),
independence:{learning:learn.length,with_help:helped.length,rate_with_help:rate(helped.length,learn.length)},
expert,reviews:(()=>{let live=reviews.filter(r=>r&&(!Array.isArray(goal?.nodes)||goal.nodes.some(n=>n&&n.id===r.id)));return {due:live.filter(r=>Number(r.due)<=now).length,overdue_3d:live.filter(r=>Number(r.due)<=now-3*DAY).length,total:live.length}})(),
content_flags:(Array.isArray(goal?.flagged_content)?goal.flagged_content:[]).length,schedule:goal&&Array.isArray(goal.nodes)?scheduleSummary(goal,now):null,mastery:masterySummary(goal)}}
function reportLines(rep){let pct=r=>r===null?'':` (${Math.round(r*100)} %)`,fmt=t=>t?new Date(t).toLocaleDateString('es-MX'):'—',L=[];
L.push(`Informe de uso · ${rep.goal}`,`Días activos: ${rep.period.active_days} · Eventos en los últimos 7 días: ${rep.period.events_last_7_days} · Primera: ${fmt(rep.period.first)} · Última: ${fmt(rep.period.last)}`);
L.push('Retención:');for(let r of rep.retention)L.push(`  ${r.label}: `+(r.n===0?'sin repasos todavía':r.rate===null?`${r.n} respuestas (aún pocas)`:`${r.correct} de ${r.n}${pct(r.rate)}`));
L.push(`  Repasos con ayuda (no cuentan): ${rep.retention_with_help}`);
let cal=rep.calibration;L.push(cal.decisive?`Calibración: coincidió en ${cal.aligned} de ${cal.decisive} respuestas decisivas (${Math.round(cal.rate*100)} %).`:'Calibración: aún no hay respuestas con confianza clara (≥ 70 % o ≤ 40 %).');
L.push(`Independencia: respuestas con ayuda ${rep.independence.with_help} de ${rep.independence.learning}${pct(rep.independence.rate_with_help)}`);
if(rep.mastery)L.push(...masteryLines(rep.mastery));L.push('Modalidades:');if(!rep.modalities.length)L.push('  Aún sin registros.');for(let m of rep.modalities)L.push(`  ${m.label}: ${m.correct} de ${m.n} correctas`+(m.provisional?' · provisional, no cuenta como dominio':''));
L.push('Nivel por tema: '+(Object.entries(rep.expert).map(([k,v])=>`${k}: ${v} ${v===1?'tema':'temas'}`).join(' · ')||'sin temas'));
L.push(`Pendiente: repasos vencidos ${rep.reviews.due} (más de 3 días: ${rep.reviews.overdue_3d}) · Contenidos reportados: ${rep.content_flags}`);if(rep.schedule){let sc=rep.schedule;L.push(`Calendario: ${sc.due_total} vencidos, hoy ${sc.today}${sc.later?` (${sc.later} se reparten en días siguientes)`:''} · `+personalText(sc.personal))}return L}
function reportView(){let goal=g();if(!goal){page='home';render();return}app.replaceChildren();nav();let rep=usageReport(goal),b=block('Informe de uso · '+goal.goal),sec=(title,lines)=>{let s=block(title);for(let l of lines)s.append(E('p',l))},L=reportLines(rep);
b.append(E('p','Resumen de lo registrado en esta meta. Solo lectura: no cambia tu progreso.'));
let i1=L.findIndex(x=>x==='Retención:'),i2=L.findIndex(x=>x.startsWith('Calibración:')),i3=L.findIndex(x=>x.startsWith('Independencia:')),i4=L.findIndex(x=>x==='Modalidades:'),i5=L.findIndex(x=>x.startsWith('Nivel por tema:'));
sec('Actividad',[L[1]]);sec('Retención: ¿recuerdas con el tiempo?',L.slice(i1+1,i2).map(x=>x.trim()));sec('Calibración',[L[i2].replace(/^Calibración: /,'')]);sec('Independencia',[L[i3].replace(/^Independencia: /,'')]);sec('¿Cuánto tardas por tema?',L.slice(i3+1,i4).map(x=>x.trim().replace(/^Tiempo por tema \((.*)\):$/,(_,t)=>t[0].toUpperCase()+t.slice(1)+'.').replace(/^Tiempo por tema: a/,'A')));
sec('Modalidades',L.slice(i4+1,i5).map(x=>x.trim()));sec('Nivel por tema',[L[i5].replace(/^Nivel por tema: /,'')]);sec('Pendiente',[L[L.length-1].replace(/^Pendiente: /,'')]);
usageCostBlock();modelsBlock();let actions=block('Compartir');actions.append(B('Descargar informe (JSON)',()=>downloadReport(goal)),B('Copiar resumen',()=>copyReport(goal),true))}
function modelRoleLines(m){let name=x=>typeof x==='string'&&x?x:'no válido';if(!m||typeof m!=='object')return {lines:[],warnings:[]};let lines=['Genera el contenido: '+name(m.generate),'Audita el contenido: '+name(m.audit),'Califica tus respuestas: '+name(m.judge)],warnings=[];if(Array.isArray(m.errors)&&m.errors.length)warnings.push('Hay una variable de modelo no válida; ese rol no funcionará hasta corregirla.');if(m.generate&&m.generate===m.judge&&m.generate===m.audit)warnings.push('El mismo modelo genera, audita y califica: un error puede pasar dos veces.');else{if(m.generate&&m.generate===m.judge)warnings.push('El mismo modelo genera y califica: un error puede pasar dos veces.');if(m.generate&&m.generate===m.audit)warnings.push('El mismo modelo genera y audita: un error puede pasar dos veces.')}if(m.roles_configurable===false)warnings.push('Con este proveedor no se pueden separar los roles.');return {lines,warnings}}
function modelsBlock(){let box=block('Modelos de IA');box.style.display='none';api('/api/models',{}).then(res=>{let info=modelRoleLines(res);if(!info.lines.length)return;for(let l of info.lines)box.append(E('p',l));for(let w of info.warnings){let n=E('p',w);n.className='feedback-note';box.append(n)}box.style.display=''}).catch(()=>{})}
function usageCostRows(days){let by=new Map();for(let r of Array.isArray(days)?days:[]){if(!r||typeof r.route!=='string')continue;let t=by.get(r.route)||{route:r.route,calls:0,input_tokens:0,output_tokens:0,thinking_tokens:0};for(let k of ['calls','input_tokens','output_tokens','thinking_tokens'])t[k]+=Number(r[k])||0;by.set(r.route,t)}return [...by.values()].sort((a,b)=>b.calls-a.calls)}
function usageCostBlock(){let box=block('Costo de IA (7 días)');box.style.display='none';api('/api/usage/summary',{days:7}).then(res=>{let rows=usageCostRows(res?.days);if(!rows.length)return;let table=E('table'),head=E('tr');for(let h of ['Ruta','Llamadas','Entrada','Salida','Razonamiento']){let th=E('th',h);th.style.textAlign='left';th.style.paddingRight='12px';head.append(th)}table.append(head);for(let r of rows){let tr=E('tr');for(let v of [r.route,r.calls,r.input_tokens,r.output_tokens,r.thinking_tokens]){let td=E('td',String(v));td.style.paddingRight='12px';tr.append(td)}table.append(tr)}box.append(E('small','Tokens que informa el proveedor; solo lectura.'),table);box.style.display=''}).catch(()=>{})}
function downloadReport(goal){try{let blob=new Blob([JSON.stringify(usageReport(goal),null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='informe-'+(goal.id||'meta')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}catch(e){note('No pude descargar el informe en este navegador.',true)}}
async function copyReport(goal){try{await navigator.clipboard.writeText(reportLines(usageReport(goal)).join('\n'));note('Resumen copiado.')}catch(e){note('No pude copiar; usa «Descargar informe».',true)}}
const EXPERT_PROFILE_VERSION='expert_profile_v1',EXPERT_PROFILE_RISKS=['low','medium','high'],EXPERT_DEMONSTRATED_LAYERS=5,HIGH_RISK_NOTE='Esta competencia tiene consecuencias reales. La app registra tu aprendizaje; no certifica que puedas ejercerla sin supervisión.';
function applyExpertProfile(goal,res){
 const areaIds=new Set(goalAreas(goal).map(a=>a.id)),list=res&&Array.isArray(res.competencies)?res.competencies:[];
 if(!res||res.schema_version!==EXPERT_PROFILE_VERSION||list.length<4||list.length>8)throw policyError('INVALID_EXPERT_PROFILE','El perfil de experto no cumple el contrato.');
 const names=new Set();
 for(const c of list){if(!c||typeof c.id!=='string'||!String(c.name||'').trim()||!String(c.criterion||'').trim()||!EXPERT_PROFILE_RISKS.includes(c.risk)||!Array.isArray(c.area_ids)||!c.area_ids.length||c.area_ids.some(id=>!areaIds.has(id))||names.has(c.id))throw policyError('INVALID_EXPERT_PROFILE','Una competencia del perfil es inválida.');names.add(c.id)}
 if(goal.expert_profile)return false;
 goal.expert_profile={version:EXPERT_PROFILE_VERSION,competencies:list.map(c=>({id:c.id,name:String(c.name).slice(0,120),criterion:String(c.criterion).slice(0,220),risk:c.risk,area_ids:[...c.area_ids]})),generated_at:now(),...(res.content_check?{content_check:res.content_check}:{})};
 save();return true
}
function requestExpertProfile(goal){
 try{const areas=goalAreas(goal);if(goal.expert_profile||!areas.length||typeof fetch!=='function')return Promise.resolve(false);
  return api('/api/goal/expert-profile',{goal:goal.goal,depth:goal.depth||'',areas:areas.map(a=>({id:a.id,name:a.name,outcome:a.outcome||''}))}).then(res=>{if(!store.goals.includes(goal))return false;return applyExpertProfile(goal,res)}).catch(()=>false)}catch(e){return Promise.resolve(false)}
}
function competencyState(goal,comp){
 const areas=goalAreas(goal),mine=comp.area_ids.map(id=>areas.find(a=>a.id===id)),opened=mine.filter(a=>a&&a.status==='expanded'),unopened=mine.length-opened.length,ids=[...new Set(opened.flatMap(a=>Array.isArray(a.node_ids)?a.node_ids:[]))].filter(id=>goal.nodes.some(n=>n.id===id)),rows=ids.map(id=>expertLayers(goal,id)),labels={};
 for(const r of rows)labels[r.label]=(labels[r.label]||0)+1;
 const started=rows.some(r=>Object.values(r.layers).some(v=>v!=='none')),demonstrated=unopened===0&&rows.length>0&&rows.every(r=>r.met>=EXPERT_DEMONSTRATED_LAYERS);
 return {state:demonstrated?'Demostrada':started?'En curso':'Sin medir',topics:rows.length,labels,unopened}
}
function addExternalValidation(goal,competencyId,input={}){
 const comp=goal.expert_profile?.competencies?.find(c=>c.id===competencyId);if(!comp)throw policyError('INVALID_COMPETENCY','La competencia no existe en este perfil.');
 const by=String(input.by||'').trim().slice(0,120),date=String(input.date||'').trim().slice(0,20),note=String(input.note||'').trim().slice(0,400);
 if(!by||!date)throw policyError('INVALID_VALIDATION','Indica quién validó y en qué fecha.');
 goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'EXTERNAL_VALIDATION',competency_id:competencyId,by,date,note,at:now()});save();return true
}
function expertProfileBlock(box,goal){
 const profile=goal.expert_profile;
 if(!profile){if(goalAreas(goal).length)box.append(B('Definir qué es ser experto aquí',()=>task('Definiendo las competencias…',async()=>{const at=screenKey();if(await requestExpertProfile(goal)){renderAt(at)}else note('No se pudo definir el perfil ahora; inténtalo más tarde.',true)}),true));return false}
 box.append(E('p','Competencias propuestas por el modelo para esta meta: revísalas; no son una norma oficial.'));uncheckedNote(box,profile.content_check);
 for(const comp of profile.competencies){
  const st=competencyState(goal,comp);
  box.append(X('p',`${comp.name} · ${st.state}`),X('small',comp.criterion),X('p',`Temas abiertos: ${st.topics}`+(st.topics?' · '+Object.entries(st.labels).map(([k,v])=>`${k}: ${v}`).join(', '):'')+(st.unopened?` · ${st.unopened} ${st.unopened===1?'área sin abrir':'áreas sin abrir'}`:'')));
  if(comp.risk==='high'){
   box.append(E('p',HIGH_RISK_NOTE));
   for(const v of (goal.events||[]).filter(e=>e&&e.type==='EXTERNAL_VALIDATION'&&e.competency_id===comp.id))box.append(E('small',`Validación externa registrada: ${v.by} · ${v.date}${v.note?' · '+v.note:''}`));
   const by=E('input'),date=E('input'),extra=E('input');by.placeholder='Quién validó';date.placeholder='Fecha (AAAA-MM-DD)';extra.placeholder='Nota';
   box.append(E('p','Validación externa'),by,date,extra,B('Registrar validación externa',()=>{try{addExternalValidation(goal,comp.id,{by:by.value,date:date.value,note:extra.value});render()}catch(e){note(e?.message||String(e),true)}},true))
  }
 }
 return true
}
function expertView(){let goal=g();if(!goal){page='home';render();return}app.replaceChildren();nav();let b=block('Nivel experto · '+goal.goal),cal=calibrationSummary(goal),rows=expertPanel(goal);b.append(E('p','Lectura de la evidencia registrada en cada tema, no una certificación. ○ sin medir · ◐ indicios · ● cumplida. Que falte un dato significa «aún no medido».'));let c=block('Calibración: ¿tu confianza predice tus aciertos?');c.append(E('p',cal.decisive?`Coincidió en ${cal.aligned} de ${cal.decisive} respuestas decisivas (${Math.round(cal.rate*100)} %).`:'Aún no hay respuestas con confianza clara (≥ 70 % o ≤ 40 %).'),E('small',`Sobreconfianza: ${cal.overconfident} · Infraconfianza: ${cal.underconfident}`));for(let band of cal.bands)c.append(E('p',`Confianza ${band.from}–${band.to} %: `+(band.n?`${band.correct} de ${band.n} correctas (${Math.round(band.accuracy*100)} %)`:'sin respuestas')));expertProfileBlock(block('Qué significa ser experto aquí'),goal);for(let r of rows){let box=block(`${r.node.name} · ${r.label} (${r.met}/${r.total})`);box.append(X('p',EXPERT_LAYERS.map(l=>expertLayerText(r.layers[l.id],l.name)).join('   ')));if(r.next)box.append(E('small','Siguiente: '+r.next.action));authenticLine(box,goal,r.node.id)}b.append(B('Validaciones de mentores',()=>{page='mentor';render()},true),B('Volver al mapa',()=>{page='dashboard';render()},true))}
