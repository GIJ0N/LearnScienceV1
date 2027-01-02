// Lote 1b: tres pantallas. «Hoy» (una pantalla con el botón principal), «Mi camino» (camino, áreas, mapa,
// cobertura y progreso) y «Más» (prácticas sueltas, casos, herramientas y cuenta). Nada se borra: cambia de sitio.
// Ver docs/validation.md (lote 1b) y tests/browser_flow.test.js.
// Quién escribe en el menú de estudio: el «Esto está mal» de cada actividad va dentro de «⋯».
let studyPut=null;
// Durante el estudio se ocultan el título, el subtítulo y el aviso general de la cabecera (el aviso de error sigue).
function setStudyMode(on){try{document?.body?.classList?.toggle('study-mode',Boolean(on))}catch{}}
const HOY_OPEN=t=>t.state!=='done'&&t.state!=='skipped';
// Hay una sesión de hoy empezada, o un tema a medias en el que se trabajó hoy (no cuenta lo de ayer).
function hoyInProgress(goal){if(dailyToday(goal))return true;if(!goal.session?.node||!goal.session.mode||goal.session.mode==='DIAGNOSTIC')return false;const today=dailyDate(now());return (goal.events||[]).some(e=>{const t=Number(e&&(e.at??e.timestamp));return Number.isFinite(t)&&t>0&&dailyDate(t)===today})}
// Una práctica abierta (o una reparación) se continúa en la sesión; un bloque del plan que ya no puede ejecutarse
// (p. ej. una práctica terminada sin cerrar, que bloquea las demás) se salta y se sigue con el siguiente.
function hoyBlockedByPractice(goal){return Boolean((goal.mixed&&goal.mixed.status&&goal.mixed.status!=='done')||(goal.beto&&goal.beto.status&&goal.beto.status!=='done')||(goal.production&&goal.production.status==='active')||(goal.challenge&&goal.challenge.status==='active'))}
function hoyStart(goal){
 if(!dailyToday(goal)&&hoyInProgress(goal)){page='session';render();return}
 if(dailyToday(goal)){dailySync(goal);save();if(topContext(goal)||hoyBlockedByPractice(goal)){page='session';render();return}for(let guard=0;guard<10&&dailyCurrent(goal);guard++){const cur=dailyCurrent(goal);if(dailyRun(goal))return;if(dailyCurrent(goal)===cur&&cur.status==='pending'){dailySkip(goal);save()}}if(!dailyCurrent(goal)){page='session_close';render();return}page='session';render();return}
 task('Preparando tu sesión…',async()=>{const health=await fetchHealth();ensureDaily(goal,now(),{lowQuota:dailyLowQuota(health)});dailySync(goal);save()}).then(ok=>{if(!ok)return;if(goal!==g())return;if(dailyRun(goal))return;page='session';render()});
}
function dashboard(){
 let goal=g();if(!goal){page='home';render();return}
 maybeExpandArea(goal);goal.reviews=Array.isArray(goal.reviews)?goal.reviews:[];
 app.replaceChildren();nav();const tarjetaMision=missionReportCard(app,goal);
 const blocker=blockingRepairGoal(),blockedByOther=Boolean(blocker&&blocker.id!==goal.id),activeRepair=Boolean(topContext(goal)||(goal.pending_repair_diagnosis?.status!=='POSTPONED'&&pendingRepairDiagnosisCurrent(goal,goal.pending_repair_diagnosis))),plan=studyPlan(goal,now()),offered=goal.placement?.status==='offered';
 const reviewsToday=reviewQueue(goal,now()).ordered.length,topic=plan.next?goal.nodes.find(n=>n.id===plan.next.node_id):null;
 const card=E('section');card.className='box hoy';
 card.append(E('h2',goal.goal));
 let line;const caseLine=blockedByOther||activeRepair||offered?'':expertHoyLine(goal,reviewsToday);
 if(blockedByOther)line=`La reparación pendiente de «${blocker.goal}» se conserva. Vuelve a ella antes de empezar otra práctica`;
 else if(activeRepair)line='Hay una reparación a medias. La siguiente acción la continúa';
 else if(offered)line='Antes de enseñarte, veamos qué ya sabes en unas pocas preguntas';
 else if(caseLine)line=caseLine;
 else line=(reviewsToday?`${reviewsToday} ${reviewsToday===1?'repaso':'repasos'} y seguimos con `:'Seguimos con ')+(topic?topic.name:'tu ruta');
 // Lote 2b2 C: con el plan de hoy terminado, Hoy dice «Listo por hoy ✓», lo de mañana y «Seguir otros 5 minutos».
 // Lote 2b7 1: en ese estado no se dice «Seguimos con X» encima de «Listo por hoy ✓».
 const dayDone=!blockedByOther&&!activeRepair&&Boolean(dailyToday(goal))&&!dailyCurrent(goal);
 if(!dayDone)card.append(E('p',line));
 if(dayDone)hoyDayDone(card,goal);
 let primary;
 if(dayDone)primary=null;
 else if(blockedByOther)primary=B('Volver a la reparación de '+blocker.goal,()=>openGoalMap(blocker.id));
 else if(activeRepair)primary=B('Seguir donde ibas',()=>{page='session';render()});
 else if(offered)primary=B('Hacer el diagnóstico (recomendado) · unos 5 minutos',()=>{startPlacement(goal);page='session';render()});
 else if(!hoyInProgress(goal))primary=B('Empezar · unos 5 minutos',()=>hoyStart(goal));
 else primary=B(dailyToday(goal)&&!dailyCurrent(goal)?'Seguir aprendiendo':'Continuar',()=>hoyStart(goal));
 // Lote 2c: sin llamadas de hoy, Hoy ofrece las preguntas rápidas o dice que vuelva mañana (nunca un error).
 const quota=(!dayDone&&!blockedByOther&&!activeRepair&&!offered)?briefQuotaView(goal):{};
 if(quota.hidePrimary)primary=null;
 if(quota.primary)primary=quota.primary;
 if(quota.line)card.append(E('p',quota.line));
 if(primary)card.append(primary);
 const probe=!dayDone&&!caseLine&&!quota.line&&!offered&&!activeRepair&&!blockedByOther&&topic?areaProbeOffer(goal,topic.id):null;if(probe)card.append(probe);
 const resume=missionResumeButton(goal,now());if(resume&&!tarjetaMision)card.append(resume);
 if(offered&&!blockedByOther)card.append(B('Empezar desde el principio · unos 5 minutos',()=>declinePlacement(goal),true));
 const flat=plan.groups.flatMap(x=>x.topics),idx=plan.next?flat.findIndex(t=>t.node_id===plan.next.node_id):-1,cur=idx>=0?flat[idx]:flat.find(HOY_OPEN)||null,nxt=flat.slice(idx+1).find(HOY_OPEN)||null,done=flat.filter(t=>!HOY_OPEN(t)).length;
 const way=E('div');way.className='hoy-camino';
 way.append(E('small',`Camino · ${done} de ${flat.length} temas`),E('p',cur?`Ahora: ${cur.name}`:'Ruta completa por ahora'),E('p',nxt?`Después: ${nxt.name}`:'Sin temas siguientes'),B('Ver mi camino',()=>{page='camino';render()},true));
 card.append(way);
 const links=E('div');links.className='hoy-links';
 // Lote 2e 15 c: sin cuota, el botón principal de arriba ya dice lo que hay; este enlace no llevaría a nada.
 if(!activeRepair&&!blockedByOther&&!offered&&!quota.line){links.append(B('Tengo prisa',()=>briefStart(goal),true));if(intensiveOffered(goal)&&(dayDone||!hoyInProgress(goal)))links.append(intensiveButton(goal))}
 if(CASE_RECOMMENDED_PROFILES.includes(domainProfileOf(goal)))links.append(B('Registrar un caso',()=>caseQuickGoto(goal.id),true));// Lote 3d 7: siempre el caso rápido; «Completar» lleva al largo
 if(links.children.length)card.append(links);
 if(Array.from(links.children).some(x=>x.textContent.startsWith('Intensivo'))){const t=intensiveQuotaText(briefInfo[goal.id]?.calls_left);if(t)card.append(E('small',t))}
 app.append(card);
 const notice=policyNoticeView(goal);if(notice)app.append(notice);app.append(safetyFoot());
}
// Aviso de seguridad y confidencialidad: texto pequeño al pie de Hoy y de Más (lote 1b, D1).
const SAFETY_TEXT='Usa ejemplos no confidenciales. Verifica cualquier decisión técnica o de seguridad con procedimientos autorizados; este tutor puede equivocarse.';
function safetyFoot(){const p=E('p',SAFETY_TEXT);p.className='safety-foot';return p}
function caminoView(){
 let goal=g();if(!goal){page='home';render();return}
 maybeExpandArea(goal);goal.reviews=Array.isArray(goal.reviews)?goal.reviews:[];
 app.replaceChildren();nav();
 const blocker=blockingRepairGoal(),blockedByOther=Boolean(blocker&&blocker.id!==goal.id),activeRepair=Boolean(topContext(goal)||(goal.pending_repair_diagnosis?.status!=='POSTPONED'&&pendingRepairDiagnosisCurrent(goal,goal.pending_repair_diagnosis))),plan=studyPlan(goal,now());
 entryCards(goal);
 {const box=block('Tu camino');{const line=missionCaminoLine(goal);if(line)box.append(line)}planHeader(box,goal,plan,!blockedByOther,false);pathView(box,plan,goal,!blockedByOther,false);box.append(B('Ver el plan completo',()=>{page='plan';render()},true))}
 if(goalAreas(goal).length)renderAreas(block('Áreas de la meta'),goal);
 renderEvidenceMap(block('Mapa de habilidades y evidencia'),goal);
 let list=block('Cobertura del objetivo');
 for(let n of relevant(goal)){let c=coverageOf(goal,n.id),progress=deriveCoverage(c,{events:goal.events||[]}),mark=progress.mastered?'✓':progress.status==='UNKNOWN'?'○':'→';list.append(E('p',`${mark} ${n.name} · ${coverageLabel(progress.status)} · ${progress.dimensions.filter(d=>d.required).map(d=>humanLabel(d.name||d.id)+': '+coverageLabel(d.status)).join(', ')} · ${n.outcome}`));if(!activeRepair&&!blockedByOther){list.append(B('Retomar habilidad: '+n.name,()=>focusTopic(goal,n.id),true));if(canQuickTest(goal,n.id)&&!lastExposure(goal,n.id))list.append(B('Ponme a prueba: '+n.name,()=>startQuickTest(goal,n.id),true));else if(canOfferEvidenceCheck(goal,n.id))list.append(B('Comprobar evidencia: '+n.name,()=>startConfirmation(goal,n.id),true));let offer=anchorOffer(goal,n.id);if(offer)list.append(offer);let tOffer=transferOffer(goal,n.id);if(tOffer)list.append(tOffer)}}
 if(!blockedByOther&&goal.reviews.length)schedulePanel(block('Calendario de repasos'),goal);
 if(!blockedByOther&&dailyToday(goal))dailyPanel(block('Sesión de hoy'),goal);
 {const prog=block('Progreso');prog.append(E('p','Tu nivel y el informe de lo que has demostrado, cada uno en su pantalla.'),B('Nivel experto',()=>{page='expert';render()},true),B('Informe',()=>{page='report';render()},true));
  if(activeRepair&&!blockedByOther){let ctx=topContext(goal),ep=ctx&&ctx.episode_id?repairEpisode(goal,ctx.episode_id):null;if(ep&&!ep.closed_at)prog.append(B('Dejar este refuerzo',()=>{abandonRepairEpisode(goal,ep);render()},true))}}
}
function practiceBox(goal){
 const box=block('Prácticas sueltas');
 const blocker=blockingRepairGoal(),blockedByOther=Boolean(blocker&&blocker.id!==goal.id),activeRepair=Boolean(topContext(goal)||(goal.pending_repair_diagnosis?.status!=='POSTPONED'&&pendingRepairDiagnosisCurrent(goal,goal.pending_repair_diagnosis)));
 if(blockedByOther||activeRepair){box.append(E('p','Para proteger el contexto activo, las prácticas sueltas están disponibles después de pausar o cerrar la reparación.'));return box}
 const rq=reviewQueue(goal,now()),due=rq.ordered;
 if((goal.mixed&&goal.mixed.status&&goal.mixed.status!=='done')||(goal.beto&&goal.beto.status&&goal.beto.status!=='done')||(goal.production&&goal.production.status==='active'))box.append(B('Continuar la práctica en curso',()=>{page='session';render()}),E('small','Termina o sal de la práctica en curso para ver las demás (Encuentra el error, Beto, retos…).'));
 if(!PLACEMENT_ACTIVE_STATES.has(goal.placement?.status)&&placementHasUnknown(goal))box.append(B('Diagnosticar lo que ya sé',()=>{startPlacement(goal);page='session';render()},true));
 if(goal.criterion_draft?.activity)box.append(B(goal.criterion_draft.status==='EVALUATED'?'Ver resultado de criterios':'Continuar opción + explicación',()=>resumeCriterionActivity(goal)));
 if(compositionAvailable(goal))box.append(B('Práctica de composición',()=>{startMixed(goal,'composition');page='session';render()},true));
 if(mixedAvailable(goal))box.append(B('Práctica intercalada',()=>{startMixed(goal);page='session';render()},true));
 if(errorHuntAvailable(goal))box.append(B('Encuentra el error',()=>{startMixed(goal,'error_hunt');page='session';render()},true));
 if(betoAvailable(goal))box.append(B('Enséñale a Beto',()=>{startBeto(goal);page='session';render()},true));
 if(challengeAvailable(goal))box.append(B('Retos del mundo real',()=>{startChallenge(goal);page='session';render()},true));
 if(caseAvailable(goal))box.append(B(caseActiveEntry(goal)?'Continuar el caso práctico':'Caso práctico',()=>{page='case';render()},true));
 if(productionAvailable(goal))box.append(B('Práctica de cálculo',()=>{startProduction(goal);page='session';render()},true));
 if(goal.challenge&&goal.challenge.status==='active')box.append(B('Continuar el reto',()=>{page='session';render()},true),E('small','Termina o descarta el reto para ver las demás prácticas.'));
 box.append(B('Practicar opción + explicación',()=>task('Preparando actividad de criterios…',()=>requestCriterionActivity(goal))),B(`Repasar (${due.length})`,()=>{if(!due.length){note('Aún no hay repasos pendientes.');return}goal.session.mode='REVIEW';goal.session.node=rq.offer[0]||due[0].id;save();page='session';render()},due.length===0));
 return box
}
function masView(){
 let goal=g();app.replaceChildren();nav();
 if(goal){const notice=policyNoticeView(goal);if(notice)app.append(notice);app.append(practiceBox(goal));app.append(caseLogCard(goal));app.append(missionPlaceCard(goal));app.append(domainCard(goal,{changed:()=>{save();render()}}));app.append(sysModelCard(goal));{let lc=langCard(goal);if(lc)app.append(lc)}if(goal.domain_profile==='motor'||(Array.isArray(goal.motor_log)&&goal.motor_log.length))app.append(motorCard(goal));{let cc=codeCard(goal);if(cc)app.append(cc)}}
 const ajustes=block('Ajustes y cuenta');
 if(goal)ajustes.append(B('Fuentes',()=>{page='sources';render()},true),B('Caso práctico',()=>{page='case';render()},true));
 ajustes.append(B('Preferencias',()=>{page='preferences';render()},true),B('Aprendizaje',()=>{page='learning';render()},true),B('Perfiles',()=>{page='profiles';render()},true),B('Metas',()=>{page='home';render()},true),B('Exportar respaldo',()=>task('Preparando respaldo…',backup),true));
 if(authActive())ajustes.append(B('Cerrar sesión',()=>task('Cerrando sesión…',logout),true));
 app.append(migrationBox());app.append(safetyFoot());
}
// Pantalla de estudio (lote 1b): durante una lección no hay menú ni tarjeta de meta; «⋯» reúne las salidas y los porqués.
// Lote 2d 3: el «⋯» describe la actividad que se ve, no la sesión: act = {node_id, kind, excerpt}. En práctica variada,
// cálculo, reto, Beto y diagnóstico no hay «Dejar este tema»; hay «Salir de la práctica» (guarda y va a Hoy).
const PRACTICE_ACTIVITY_KINDS=new Set(['mixed','produce','challenge','beto','diagnostic']);
const REPORT_KIND_OF={learn:'lesson',mixed:'question',produce:'question',challenge:'question',beto:'question',diagnostic:'placement',mission:'mission'};
function studyMenu(goal,act=null){
 const menu=E('details'),summary=E('summary','⋯'),salir=B('Salir a Hoy',()=>{page='dashboard';render()},true);
 const extras=E('div'),report=E('div');
 extras.className='study-menu-extras';report.className='study-report-slot';
 menu.className='study-menu';summary.setAttribute?.('aria-label','Opciones de esta actividad');menu.salir=salir;menu.append(summary,extras,report,salir);
 menu.put=(...xs)=>{extras.append(...xs)};
 // «Esto está mal» toma el tipo de la actividad abierta (pregunta, lección…): reportButton lo sustituye.
 menu.report=(...xs)=>{report.replaceChildren(...xs)};
 if(act&&PRACTICE_ACTIVITY_KINDS.has(act.kind))menu.put(B('Salir de la práctica',()=>{save();page='dashboard';render()},true));
 else if(goal.session?.confirmation?.purpose==='test'&&goal.session.mode==='CONFIRMATION'&&!topContext(goal))menu.put(B('Dejar la prueba',()=>quickTestLeave(goal),true));
 else if(goal.session?.node&&!topContext(goal)&&goal.session.mode!=='CONFIRMATION')menu.put(B('Dejar este tema por ahora',()=>continuePending(goal),true));
 menu.report(...studyReportButton(goal,act));
 return menu
}
// Pantalla de estudio para cualquier actividad (R2): sin barra de pestañas, con «⋯» (salidas y «Esto está mal»).
// Lote 2 (pulido 4): el texto explicativo de una práctica queda en una línea; el resto va en «⋯».
function studyIntro(box,short,full){box.append(E('small',short));if(box.studyMenu)box.studyMenu.put(E('small',full))}
function studyBlock(goal,label='',act=null){app.replaceChildren();studyPut=null;setStudyMode(false);const box=E('section'),menu=studyMenu(goal,act);box.className='box activity-panel study-panel';box.studyMenu=menu;box.append(menu);if(label){const k=E('p',label);k.className='activity-kicker';box.append(k)}app.append(box);studyPut=menu;setStudyMode(true);return box}
// «Esto está mal» de la actividad abierta: reporta el tema y su lección, sea cual sea la forma de la actividad.
function studyReportButton(goal,act=null){
 const holder=E('div'),nodeId=act?(act.node_id||null):(goal.session?.node||null),lesson=!act&&nodeId?goal.lessons?.[nodeId]:null,excerpt=act?String(act.excerpt||'').slice(0,600):String(lesson?.explanation||'').slice(0,600),kind=act?(REPORT_KIND_OF[act.kind]||'lesson'):'lesson';
 const open=B('Esto está mal',()=>{open.disabled=true;const why=E('textarea');why.placeholder='Opcional: ¿qué está mal?';holder.append(why,B('Enviar reporte',()=>task('Enviando reporte…',async()=>{const text=why.value.trim().slice(0,200);await api('/api/content/report',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:nodeId,kind,item_id:'',excerpt,note:text});goal.flagged_content=[...(goal.flagged_content||[]),{node_id:nodeId,kind,excerpt:excerpt.slice(0,200),note:text,at:Date.now()}].slice(-30);save();holder.replaceChildren(E('small','Reporte guardado. Gracias: se usará para revisar este contenido.'))}),true))},true);
 return [open,holder]
}
