// field_mission_v1 (cliente): misiones sobre metas sintéticas, sin red (fetch se sustituye) y sin navegador.
// Comprueba: una misión nunca crea evidencia, cobertura ni repasos; qué sale en la petición; la oferta del cierre;
// el reporte del día siguiente (saltable); el contador de Mi camino; y que el cierre cuenta «¿Qué viste?» como actividad.
const assert = require('node:assert/strict');

function element(type = 'div') {
  return { type, textContent: '', value: '', disabled: false, children: [], className: '', dataset: {}, append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, remove() {}, addEventListener() {}, focus() {} };
}
const roots = { app: element('main'), status: element('div') };
global.document = { getElementById: id => (id === 'app' ? roots.app : roots.status), createElement: t => element(t), body: element('body') };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const MISSION = { schema_version: 'field_mission_v1', mode: 'observar', detail_id: 'observar.1', variant: 0, node_id: 'n1', title: 'Mira desde fuera', observe: 'Desde donde se permite estar y sin tocar nada, mira algo que tenga que ver con «Curado del polvo». Fíjate en lo que cambia de un momento a otro.', report: 'Cuenta qué viste y si coincidió con tu predicción.', plan_q: '¿Qué vas a mirar?', predict_q: '¿Qué crees que encontrarás?', minutes: 7 };
const SECRET = 'SECRETO_NO_DEBE_SALIR_9981';
let requests = [];
global.fetch = async (route, init) => {
  requests.push({ route, body: JSON.parse(init.body) });
  return { ok: true, status: 200, json: async () => ({ schema_version: 'field_mission_v1', node_id: 'n1', place: 'trabajo', mission: MISSION }) };
};
const policy = require('../app.js');

const DAY = 86400000;
const NOW = new Date(2026, 11, 20, 12).getTime(); // 20-dic-2026 12:00 local
const EV_OK = { type: 'EVIDENCE', node_id: 'n1', result: 'CORRECT', is_independent: true, help_used: 0, attempt_id: 'a1', activity_id: 'x', timestamp: NOW - 3600000, creates_evidence: true };

function goal(extra = {}) {
  const g = {
    id: 'goal-mision', profile_id: 'perfil-m', goal: 'Pintura electrostática', domain_profile: 'engineering',
    nodes: [
      { id: 'n1', name: 'Curado del polvo', outcome: 'Explicar la curva de curado', level: 0, prerequisites: [], kind: 'concept', probe: { prompt: 'p', kind: 'explanation' } },
      { id: 'n2', name: 'Carga electrostática', outcome: 'Explicar la carga', level: 1, prerequisites: ['n1'], kind: 'concept', probe: { prompt: 'p', kind: 'explanation' } },
    ],
    learner: {}, reviews: [], lessons: {}, case_log: [], missions: [],
    coverage: [{ id: 'n1', name: 'Curado', status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] }],
    session: { mode: 'DIAGNOSTIC', node: 'n1', stack: [], tries: 0, hints: 0 },
    events: [EV_OK], ...extra,
  };
  policy.setStoreForTests({ goals: [g], active: g.id });
  return g;
}
const footprint = g => JSON.stringify({ coverage: g.coverage, learner: g.learner, evidence: g.events.filter(e => e.type === 'EVIDENCE').length });
const hasOfferButton = s => s.children.some(b => b.textContent === 'Ver misión · 5 min');
const sec = () => element('section');
let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log('ok  ' + name); } catch (e) { failures++; console.log('FAIL ' + name + '\n     ' + e.message); }
}

async function main() {
  await check('oferta en el cierre con un acierto hoy y sin misiones', () => {
    const s = sec(); policy.missionOfferLine(s, goal(), NOW);
    assert.equal(hasOfferButton(s), true);
  });
  await check('un día con fallo sin acierto no ofrece misión', () => {
    const s = sec(); policy.missionOfferLine(s, goal({ events: [{ ...EV_OK, result: 'WRONG', is_independent: false }] }), NOW);
    assert.equal(s.children.length, 0);
  });
  await check('misión hace menos de 3 días: no se ofrece otra', () => {
    const s = sec(); policy.missionOfferLine(s, goal({ missions: [{ id: 'm0', node_id: 'n1', place: 'trabajo', status: 'done', created_at: NOW - DAY, mission: MISSION, predicted: 'x', observed: 'y', verdict: 'as_expected' }] }), NOW);
    assert.equal(s.children.length, 0);
  });
  await check('«Ahora no» de hoy no vuelve a ofrecer hoy', () => {
    const s = sec(); policy.missionOfferLine(s, goal({ events: [EV_OK, { type: 'MISSION_SKIPPED', node_id: 'n1', at: NOW - 600000, creates_evidence: false }] }), NOW);
    assert.equal(s.children.length, 0);
  });
  await check('con una misión abierta no hay oferta', () => {
    const s = sec(); policy.missionOfferLine(s, goal({ missions: [{ id: 'mo', node_id: 'n1', place: 'trabajo', status: 'open', created_at: NOW - 4 * DAY, expires_at: NOW + DAY, mission: MISSION, predicted: null, observed: null }] }), NOW);
    assert.equal(s.children.length, 0);
  });

  await check('la petición lleva solo meta, tema, lugar y perfil; ningún texto del aprendiz', async () => {
    requests = [];
    const g = goal({ missions: [{ id: 'old', node_id: 'n2', place: 'casa', status: 'done', created_at: NOW - 30 * DAY, mission: MISSION, predicted: SECRET, observed: SECRET, verdict: 'different' }] });
    g.events.push({ type: 'MISSION_PREDICTED', node_id: 'n2', at: NOW - 1000, creates_evidence: false, text: SECRET });
    policy.missionSetUIForTests({ goalId: g.id, recId: null, step: 'offer', offer: null, loading: true, failed: false });
    await policy.missionLoadOffer(g);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].route, '/api/mission/create');
    assert.deepEqual(Object.keys(requests[0].body).sort(), ['avoid', 'changes', 'goal_id', 'node_id', 'place'].sort());
    assert.equal(JSON.stringify(requests[0].body).includes(SECRET), false);
    assert.equal(requests[0].body.node_id, 'n1');
  });

  const allText = el => [el.textContent || '', ...(el.children || []).map(allText)].join('\n');
  await check('la oferta muestra la instrucción completa y el aviso de trabajo antes de elegir', () => {
    const g = goal(); const box = sec();
    policy.missionSetUIForTests({ goalId: g.id, recId: null, step: 'offer', loading: false, failed: false, offer: { node_id: 'n1', place: 'trabajo', mission: MISSION, changes: 0 } });
    policy.missionOfferScreen(box, g);
    const t = allText(box);
    assert.ok(t.includes(MISSION.observe), 'la instrucción completa, no solo el título');
    assert.ok(t.includes('Solo mira, pregunta, lee o explica. No toques ni ajustes nada.'), 'el aviso de trabajo');
    assert.ok(t.includes('La hago') && t.includes('Otra') && t.includes('Ahora no'), 'las tres acciones');
  });
  await check('la predicción muestra la instrucción completa y el aviso de trabajo', () => {
    const g = goal(); const box = sec();
    const rec = { id: 'p1', node_id: 'n1', place: 'trabajo', status: 'open', created_at: NOW, expires_at: NOW + DAY, mission: MISSION, plan: null, predicted: null };
    g.missions = [rec];
    policy.missionPredictScreen(box, g, rec);
    const t = allText(box);
    assert.ok(t.includes(MISSION.observe), 'la instrucción completa antes de predecir');
    assert.ok(t.includes('Solo mira, pregunta, lee o explica. No toques ni ajustes nada.'), 'el aviso de trabajo');
  });

  await check('Hoy ofrece volver a la misión abierta, el mismo día y los siguientes', () => {
    const g = goal({ missions: [{ id: 'r2', node_id: 'n1', place: 'casa', status: 'open', created_at: NOW - 600000, expires_at: NOW + DAY, mission: MISSION, plan: null, predicted: null, observed: null, verdict: null }] });
    const b = policy.missionResumeButton(g, NOW);
    assert.equal(b.textContent, 'Misión en curso: Mira desde fuera');
    assert.equal(b.className, 'quiet', 'botón secundario');
    const next = policy.missionResumeButton(g, NOW + DAY);
    assert.ok(next, 'el día siguiente sigue ofreciéndola');
    assert.equal(policy.missionResumeButton(goal(), NOW), null, 'sin misión abierta no hay botón');
  });
  await check('el botón abre el paso pendiente: predecir, hacer, contar o comparar', () => {
    const base = { id: 'r3', node_id: 'n1', place: 'casa', status: 'open', created_at: NOW - 600000, expires_at: NOW + DAY, mission: MISSION, plan: null, predicted: null, observed: null, verdict: null };
    const step = rec => { const g = goal({ missions: [rec] }); policy.missionResumeButton(g, NOW).onclick(); return policy.missionUIForTests().step; };
    assert.equal(step({ ...base }), 'predict');
    assert.equal(step({ ...base, plan: 'a', predicted: 'b', predicted_at: NOW }), 'do');
    assert.equal(step({ ...base, plan: 'a', predicted: 'b', created_at: NOW - 2 * DAY, expires_at: NOW + DAY }), 'report', 'el día siguiente, contar');
    assert.equal(step({ ...base, plan: 'a', predicted: 'b', observed: 'c', verdict: null }), 'compare');
  });
  await check('Dejar esta misión la cierra sin culpa, sin evidencia y sin bloquear la oferta', () => {
    const rec = { id: 'r4', node_id: 'n1', place: 'casa', status: 'open', created_at: NOW - 600000, expires_at: NOW + DAY, mission: MISSION, plan: 'a', predicted: 'b', observed: null, verdict: null };
    const g = goal({ missions: [rec] });
    const before = footprint(g);
    policy.missionLeave(g, rec);
    assert.equal(rec.status, 'closed');
    assert.equal(footprint(g), before, 'sin evidencia ni cobertura');
    assert.equal(policy.missionOpen(g, NOW), null);
    assert.equal(g.missions[0].verdict, null, 'no es un veredicto');
  });

  const CASE_FIELDS = { title: 'Aceite en la pieza', symptom: 'Mancha en la pieza 4', context: '', expected: '', hypotheses: '', tests: '', root_cause: '', action: '', would_change: '', node_ids: ['n1'], archived: false };
  await check('un caso nacido de una misión no ofrece «Profundizar» y lo dice', () => {
    requests = [];
    const box = sec();
    policy.caseDebriefPanel(box, goal(), { id: 'cm1', origin: 'mission', ...CASE_FIELDS, debrief: null });
    const t = allText(box);
    assert.ok(t.includes('Este caso viene de una misión: no se envía a la IA.'));
    assert.equal(t.includes('Profundizar con el tutor'), false, 'sin botón de envío');
    assert.equal(requests.length, 0);
  });
  await check('un caso normal pide confirmación, con el texto que saldrá, antes de enviar nada', () => {
    requests = [];
    const box = sec();
    policy.caseDebriefPanel(box, goal(), { id: 'cn1', ...CASE_FIELDS, debrief: null });
    const deepen = box.children.find(c => c.textContent === 'Profundizar con el tutor');
    assert.ok(deepen, 'el botón existe');
    deepen.onclick();
    const t = allText(box);
    assert.ok(t.includes('Esto envía el texto de tu caso a Gemini (Google).'), 'aviso de envío');
    assert.ok(t.includes('Aceite en la pieza') && t.includes('Mancha en la pieza 4'), 'se ve el texto que sale');
    assert.ok(t.includes('Enviar al tutor'), 'confirmación propia');
    assert.equal(requests.length, 0, 'nada sale hasta confirmar');
  });
  await check('el título del caso rápido no corta una palabra a la mitad', () => {
    const f = policy.caseQuickFields('Esperaba: Creo que el panel marcará unos 180 grados al final del ciclo. Vi: Lo vi otra vez y coincidió', 'Causa');
    assert.ok(f.title.length <= 81, f.title);
    assert.ok(f.title.endsWith('…'), f.title);
    assert.equal(/\s\S?…$/.test(f.title) ? false : true, true, f.title);
    assert.ok(!/ L…$|Lo v…$/.test(f.title), f.title);
  });
  await check('el caso rápido de una misión se marca como nacido de la misión', () => {
    assert.equal(policy.caseQuickFields('Algo', 'Otra cosa', 'mission').origin, 'mission');
    assert.notEqual(policy.caseQuickFields('Algo', 'Otra cosa').origin, 'mission', 'un caso rápido normal no lleva la marca');
  });

  await check('guardar lo que viste marca el día en la racha; «Ahora no», «Dejar» y «No pude hacerla» no', () => {
    const at = NOW;
    const rec = (id) => ({ id, node_id: 'n1', place: 'casa', status: 'open', created_at: NOW - 3 * DAY, expires_at: NOW + DAY, mission: MISSION, plan: 'a', predicted: 'b', predicted_at: NOW - 3 * DAY, observed: null, observed_at: null, verdict: null });
    const fresh = (r) => { const g = goal({ events: [], missions: [r] }); const s = { goals: [g], active: g.id, motivation: {} }; policy.setStoreForTests(s); return { g, s }; };
    // Sin ninguna respuesta de estudio, la racha de hoy depende solo del día cerrado.
    let { g, s } = fresh(rec('x1'));
    assert.equal(policy.streak(s, at, 1).current, 0, 'antes de nada, sin racha');
    policy.missionSaveReport(g, g.missions[0], 'Vi el panel subir.', at);
    assert.equal(policy.streak(s, at, 1).current, 1, 'guardar el reporte cuenta el día en streak()');
    ({ g, s } = fresh(rec('x2')));
    policy.missionSetVerdict(g, g.missions[0], 'not_done');
    assert.equal(policy.streak(s, at, 1).current, 0, '«No pude hacerla» / «Ahora no» no cuentan');
    ({ g, s } = fresh(rec('x3')));
    policy.missionLeave(g, g.missions[0]);
    assert.equal(policy.streak(s, at, 1).current, 0, '«Dejar» no cuenta');
  });
  const CASA_OBSERVE = { ...MISSION, observe: 'Mira algo que tenga que ver con «Curado del polvo». Fíjate en lo que cambia de un momento a otro.' };
  await check('si la meta está en trabajo, una misión de casa se recompone con «sin tocar nada» y lleva el aviso', () => {
    const g = goal({ mission_place: 'trabajo' });
    const rec = { id: 'rw1', node_id: 'n1', place: 'casa', status: 'open', created_at: NOW, expires_at: NOW + DAY, mission: CASA_OBSERVE, plan: null, predicted: null };
    g.missions = [rec];
    const box = sec();
    policy.missionPredictScreen(box, g, rec);
    const t = allText(box);
    assert.ok(t.includes('Desde donde se permite estar y sin tocar nada, mira algo que tenga que ver con «Curado del polvo».'), 'la instrucción se recompone');
    assert.ok(t.includes('Solo mira, pregunta, lee o explica. No toques ni ajustes nada.'), 'el aviso');
  });
  await check('en trabajo, preguntar de una misión de casa empieza con la pausa y no dice «Anota»', () => {
    const g = goal({ mission_place: 'trabajo' });
    const m = { ...MISSION, mode: 'preguntar', observe: 'Pregunta a alguien con experiencia por algo que tenga que ver con «Curado del polvo». Anota cómo sabe que quedó bien.' };
    const c = policy.missionCopy(g, 'casa', m);
    assert.equal(c.trabajo, true);
    assert.ok(c.text.startsWith('En una pausa y fuera de la zona de riesgo, pregunta a alguien'), c.text);
    assert.equal(c.text.includes('Anota'), false, c.text);
  });
  await check('el reporte lleva el aviso de trabajo', () => {
    const g = goal({ mission_place: 'trabajo' });
    const rec = { id: 'rr5', node_id: 'n1', place: 'trabajo', status: 'open', created_at: NOW, expires_at: NOW + DAY, mission: MISSION, plan: 'a', predicted: 'b', observed: null };
    g.missions = [rec];
    const box = sec();
    policy.missionReportScreen(box, g, rec);
    assert.ok(allText(box).includes('Solo mira, pregunta, lee o explica. No toques ni ajustes nada.'), 'el aviso en el reporte');
  });

  await check('una misión caducada se cierra y deja de contar como abierta', () => {
    const rec = { id: 'cad', node_id: 'n1', place: 'casa', status: 'open', created_at: NOW - 15 * DAY, expires_at: NOW - DAY, mission: MISSION, predicted: null, observed: null };
    const g = goal({ missions: [rec] });
    assert.equal(policy.missionOpen(g, NOW), null, 'no hay misión abierta');
    assert.equal(rec.status, 'closed', 'queda cerrada');
  });
  await check('la tarjeta del reporte no aparece el mismo día en que se hizo la misión', () => {
    const g = goal({ missions: [{ id: 'hoy', node_id: 'n1', place: 'trabajo', status: 'open', created_at: NOW - 600000, expires_at: NOW + DAY, mission: MISSION, predicted: 'Subirá', observed: null, verdict: null, shown_day: null }] });
    assert.equal(policy.missionReportCard(sec(), g, NOW), null, 'hoy no se pide el reporte');
  });
  await check('Mi camino no cuenta una misión abierta que aún no se reportó', () => {
    const g = goal({ missions: [{ id: 'ab', node_id: 'n1', place: 'casa', status: 'open', created_at: NOW - 5 * DAY, expires_at: NOW + DAY, mission: MISSION, predicted: 'a', observed: null, verdict: null }] });
    assert.equal(policy.missionCaminoLine(g), null);
  });
  await check('aceptar la misión crea un registro abierto y solo eventos MISSION_* sin evidencia', () => {
    const g = goal();
    const before = footprint(g);
    policy.missionSetUIForTests({ goalId: g.id, recId: null, step: 'offer', loading: false, failed: false, offer: { node_id: 'n1', place: 'trabajo', mission: MISSION, changes: 0 } });
    policy.missionAccept(g);
    const rec = g.missions.find(r => r.status === 'open');
    assert.ok(rec, 'queda un registro abierto');
    assert.equal(rec.predicted, null);
    assert.equal(footprint(g), before, 'cobertura, aprendiz y evidencia no cambian');
    const mission = g.events.filter(e => String(e.type).startsWith('MISSION_'));
    assert.ok(mission.length >= 1 && mission.every(e => e.creates_evidence === false));
  });

  await check('el reporte del día siguiente aparece y «Saltar» no lo repite ese día', () => {
    const g = goal({ missions: [{ id: 'r1', node_id: 'n1', place: 'trabajo', status: 'open', created_at: NOW - DAY, expires_at: NOW + DAY, mission: MISSION, predicted: 'Subirá', observed: null, verdict: null, shown_day: null }] });
    const box = sec();
    assert.ok(policy.missionReportCard(box, g, NOW), 'aparece la tarjeta');
    const again = sec();
    g.missions[0].shown_day = policy.dailyDate(NOW);
    assert.equal(policy.missionReportCard(again, g, NOW), null, 'saltada hoy no se repite');
  });

  await check('Mi camino cuenta lo contado, separado del dominio', () => {
    const none = policy.missionCaminoLine(goal());
    assert.equal(none, null);
    const g = goal({ missions: [{ id: 'c1', node_id: 'n1', place: 'casa', status: 'done', created_at: NOW - 5 * DAY, mission: MISSION, predicted: 'a', observed: 'b', verdict: 'partly' }] });
    const card = policy.missionCaminoLine(g);
    assert.equal(card.textContent, 'Usado en la vida real: 1 vez, según tú');
  });

  await check('contar lo que viste cuenta como actividad del día para la racha, sin evidencia', () => {
    const g = goal({ events: [{ type: 'MISSION_REPORTED', node_id: 'n1', at: NOW - 600000, creates_evidence: false }] });
    assert.equal(policy.closeAnsweredToday(g, NOW), true);
  });

  await check('«Guardar como caso» toma la explicación escrita aunque no se haya guardado', () => {
    const g = goal({ missions: [{ id: 'gc1', node_id: 'n1', place: 'trabajo', status: 'done', created_at: NOW - 1000, expires_at: NOW + DAY, mission: MISSION, predicted: 'Subirá', observed: 'Bajó', verdict: 'different', why: null }] });
    const box = sec();
    policy.missionCompareScreen(box, g, g.missions[0]);
    const why = box.children.find(c => c.placeholder === 'Opcional: ¿qué crees que lo explica?');
    assert.ok(why, 'la caja de explicación existe');
    why.value = 'Creo que el sensor no estaba calibrado.';
    const save = box.children.find(c => c.textContent === 'Guardar como caso');
    try { save.onclick(); } catch (e) { /* el render de la pantalla de caso no existe en el DOM simulado */ }
    assert.equal(policy.caseQuickStateForTests().prefill.why, 'Creo que el sensor no estaba calibrado.');
  });
  await check('«No pude hacerla» no cuenta en «Usado en la vida real»', () => {
    const g = goal({ missions: [{ id: 'nh', node_id: 'n1', place: 'casa', status: 'done', created_at: NOW - 5 * DAY, mission: MISSION, predicted: 'a', observed: 'b', verdict: 'not_done' }] });
    assert.equal(policy.missionCaminoLine(g), null);
  });
  await check('«Ahora no» no es un día activo en el informe de uso', () => {
    const skipped = goal({ events: [{ type: 'MISSION_SKIPPED', node_id: 'n1', at: NOW - 600000, creates_evidence: false }] });
    assert.equal(policy.usageReport(skipped, NOW).period.active_days, 0);
    const verdict = goal({ events: [{ type: 'MISSION_VERDICT', node_id: 'n1', verdict: 'not_done', at: NOW - 600000, creates_evidence: false }] });
    assert.equal(policy.usageReport(verdict, NOW).period.active_days, 0, '«No pude hacerla» tampoco');
    const answered = goal({ events: [EV_OK] });
    assert.equal(policy.usageReport(answered, NOW).period.active_days, 1, 'una respuesta sí cuenta');
  });
  await check('«Esto está mal» en una misión reporta la misión, no una lección', async () => {
    requests = [];
    const g = goal();
    const act = { kind: 'mission', node_id: 'n1', excerpt: MISSION.observe };
    const [open, holder] = policy.studyReportButton(g, act);
    open.onclick();
    const send = holder.children.find(c => c.textContent === 'Enviar reporte');
    assert.ok(send, 'el botón de enviar');
    await send.onclick();
    const body = requests.find(r => r.route === '/api/content/report');
    assert.ok(body, 'se envía el reporte');
    assert.equal(body.body.kind, 'mission');
    assert.equal(body.body.excerpt, MISSION.observe);
  });
  await check('el prellenado de «Guardar como caso» cabe en 1000 caracteres', () => {
    const long = 'x'.repeat(400);
    const g = goal({ missions: [{ id: 'lp', node_id: 'n1', place: 'casa', status: 'done', created_at: NOW - 1000, expires_at: NOW + DAY, mission: MISSION, predicted: long, observed: 'y'.repeat(600), verdict: 'different', why: null }] });
    const box = sec();
    policy.missionCompareScreen(box, g, g.missions[0]);
    const save = box.children.find(c => c.textContent === 'Guardar como caso');
    try { save.onclick(); } catch (e) { /* render del caso no existe en el DOM simulado */ }
    assert.ok(policy.caseQuickStateForTests().prefill.what.length <= 1000);
  });

  await check('el veredicto guarda el resultado sin cambiar la cobertura', () => {
    const g = goal({ missions: [{ id: 'v1', node_id: 'n1', place: 'trabajo', status: 'open', created_at: NOW - 1000, expires_at: NOW + DAY, mission: MISSION, predicted: 'a', observed: 'b', verdict: null }] });
    const before = footprint(g);
    policy.missionSetVerdict(g, g.missions[0], 'partly');
    assert.equal(g.missions[0].status, 'done');
    assert.equal(g.missions[0].verdict, 'partly');
    assert.equal(footprint(g), before);
  });

  if (failures) { console.error(failures + ' prueba(s) fallaron'); process.exit(1); }
  console.log('OK: misiones de cliente (oferta, petición, aceptación, reporte, Mi camino, racha, veredicto).');
}
main().catch(e => { console.error(e); process.exit(1); });
