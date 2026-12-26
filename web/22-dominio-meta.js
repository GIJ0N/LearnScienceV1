// domain_profiles_v1 (cliente): tipo de tema por meta. Solo cambia la pauta que se envía al servidor y el aviso de
// lo que la app no puede comprobar. No toca evidencia, cobertura, placementStatuses, lecciones ni calendario.
const DOMAIN_VERSION='domain_profiles_v1';
const DOMAIN_ROUTES=Object.freeze(['/api/lesson','/api/lesson/steps','/api/micro/start','/api/lesson/worked','/api/practice/discriminate','/api/practice/produce','/api/map/expand']);
const DOMAIN_PROFILES=Object.freeze([{id:'math',label:'Matemáticas e ideas abstractas'},{id:'science',label:'Física y ciencias'},{id:'engineering',label:'Ingeniería y procesos'},{id:'code',label:'Programación'},{id:'language',label:'Idiomas'},{id:'motor',label:'Instrumentos, oficios y habilidades manuales'},{id:'conceptual',label:'Humanidades, negocios y habilidades blandas'},{id:'general',label:'General'}]);
const DOMAIN_LABELS=Object.freeze(Object.fromEntries(DOMAIN_PROFILES.map(p=>[p.id,p.label])));
const DOMAIN_VERIFY_TEXT=Object.freeze({motor:'la ejecución física',language:'la escucha, el habla y la pronunciación',conceptual:'la conducta en situaciones reales'});
function domainValid(v){return typeof v==='string'&&Object.prototype.hasOwnProperty.call(DOMAIN_LABELS,v)}
function domainProfileOf(goal){return domainValid(goal?.domain_profile)?goal.domain_profile:'general'}
function domainSecondaryOf(v,principal){return typeof v==='string'&&v!==''&&v!=='general'&&v!==principal&&domainValid(v)?v:null}
// Campos guardados al crear la meta desde la respuesta de /api/map. Valores no válidos caen a general / nulo.
function domainFieldsFromMap(d){let p=domainValid(d?.domain_profile)?d.domain_profile:'general';return {domain_profile:p,domain_secondary:domainSecondaryOf(d?.domain_secondary,p)}}
// Registro nuevo de meta: los campos de dominio salen de la respuesta de /api/map (creación única, no un cambio).
function goalRecordFromMap(d,base){return {...base,...domainFieldsFromMap(d)}}
// Añade el perfil solo a las rutas de enseñanza y práctica de una meta con perfil guardado (meta antigua: sin campo).
function withDomainProfile(route,body,goals=[]){if(!DOMAIN_ROUTES.includes(route)||!body||typeof body!=='object'||body.domain_profile!==undefined)return body;let goal=(goals||[]).find(g=>g&&body.goal_id&&g.id===body.goal_id)||(goals||[]).find(g=>g&&g.goal===body.goal);if(!goal||!domainValid(goal.domain_profile))return body;return {...body,domain_profile:goal.domain_profile}}
// Cambio de tipo de tema: evento sin evidencia. Un valor fuera de la lista se rechaza y no cambia nada.
function setDomainProfile(goal,profile,source='learner',at=now()){if(!domainValid(profile))throw Error('Perfil de tema no válido.');goal.domain_profile=profile;goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'DOMAIN_PROFILE_SET',version:DOMAIN_VERSION,profile,source:source==='model'?'model':'learner',creates_evidence:false,at});return goal}
function domainVerifyNotice(profile){let t=DOMAIN_VERIFY_TEXT[profile];return t?`La app no puede comprobar: ${t}. Esto se queda como autoevaluación.`:''}
// Tarjeta del tipo de tema. El botón «Cambiar» aplica setDomainProfile a esta meta y llama handlers.changed(goal).
function domainCard(goal,handlers={}){let p=domainProfileOf(goal);let box=E('section');box.className='box';box.append(E('p',`Tipo de tema: ${DOMAIN_LABELS[p]}`));let notice=domainVerifyNotice(p);if(notice)box.append(E('small',notice));let sel=E('select');for(let o of DOMAIN_PROFILES){let opt=E('option',o.label);opt.value=o.id;if(o.id===p)opt.selected=true;sel.append(opt)}let change=B('Cambiar tipo de tema',()=>{setDomainProfile(goal,sel.value,'learner');handlers.changed?.(goal)},true);change.disabled=true;sel.onchange=()=>{change.disabled=sel.value===p};box.append(sel,change);return box}
