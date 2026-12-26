// case_log_v1 (cliente): bitácora de casos reales, repaso espaciado del propio caso y debrief.
// Lógica pura de app.js sobre metas sintéticas. Sin red: fetch se sustituye por respuestas fijas.
const assert = require('node:assert/strict');

function element(type = 'div') {
  return { type, textContent: '', value: '', disabled: false, children: [], className: '', append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, setProperty() {}, addEventListener() {}, style: {} };
}
const roots = { app: element('main'), status: element('div') };
global.document = { getElementById: id => (id === 'app' ? roots.app : roots.status), createElement: t => element(t) };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const realFetch = async () => { throw new Error('La prueba no permite red.'); };
global.fetch = realFetch;
const policy = require('../app.js');

const DAY = 86400000;
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime(); // hora local al mediodía: sin saltos de horario
const D0 = at(2026, 12, 1);
const dayOf = t => policy.dailyDate(t);
const nodes = [
  { id: 'n1', name: 'Gas de protección', outcome: 'Diagnosticar', level: 0, prerequisites: [], kind: 'concept', probe: { prompt: 'p', kind: 'explanation' } },
  { id: 'n2', name: 'Corriente', outcome: 'Ajustar', level: 1, prerequisites: ['n1'], kind: 'concept', probe: { prompt: 'p', kind: 'explanation' } },
];
const ROOT = 'El gas de protección llegaba contaminado por una fuga en la manguera';

function goal(extra = {}) {
  const g = {
    id: 'goal-caso', profile_id: 'perfil-a', goal: 'Soldadura TIG', nodes, learner: {}, events: [], reviews: [], lessons: {}, case_log: [],
    coverage: nodes.map(n => ({ id: n.id, name: n.name, status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] })),
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
    domain_profile: 'engineering', ...extra,
  };
  policy.setStoreForTests({ goals: [g], active: g.id });
  return g;
}
function input(extra = {}) {
  return { title: 'Porosidad en el cordón', symptom: 'Poros visibles en la unión de la estación 3.', context: 'Turno de noche.', expected: 'Cordón limpio.', hypotheses: 'Metal base húmedo.', tests: 'Cambié el metal base; siguió.', root_cause: ROOT, root_cause_unknown: false, action: 'Cambiar la manguera.', would_change: 'Revisar el gas primero.', node_ids: ['n1'], ...extra };
}
const evidenceCount = g => g.events.filter(e => e.type === 'EVIDENCE').length;
const footprint = g => JSON.stringify({
  placement: policy.placementStatuses(g), coverage: g.coverage, evidence: evidenceCount(g), lessons: g.lessons,
  session: g.session, reviews: g.reviews, events: g.events.filter(e => !String(e.type).startsWith('CASE_') && e.type !== 'SESSION_PLAN'),
});
function withFetch(reply, fn) {
  const calls = [];
  global.fetch = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); return { ok: true, status: 200, json: async () => reply }; };
  return Promise.resolve().then(() => fn(calls)).finally(() => { global.fetch = realFetch; });
}

// 1. Constantes y límites.
{
  assert.equal(policy.CASE_LOG_VERSION, 'case_log_v1');
  assert.equal(policy.CASE_LOG_MAX, 60);
  assert.deepEqual([...policy.CASE_REVIEW_OFFSETS], [3, 10, 30]);
  assert.equal(policy.CASE_LOG_LIMITS.symptom, 1000);
  assert.equal(policy.CASE_LOG_LIMITS.title, 120);
}

// 2. Registro: obligatorios, longitudes y temas relacionados.
{
  const g = goal();
  assert.throws(() => policy.caseLogClean(input({ title: '  ' }), g), /título/i);
  assert.throws(() => policy.caseLogClean(input({ symptom: '' }), g), /síntoma/i);
  assert.throws(() => policy.caseLogClean(input({ title: 'x'.repeat(121) }), g), /120/);
  assert.throws(() => policy.caseLogClean(input({ symptom: 'x'.repeat(1001) }), g), /1000/);
  assert.throws(() => policy.caseLogClean(input({ root_cause: 'x'.repeat(601) }), g), /600/);
  assert.throws(() => policy.caseLogClean(input({ node_ids: ['a', 'b', 'c', 'd', 'e', 'f'] }), g), /5/);
  const clean = policy.caseLogClean(input({ node_ids: ['n1', 'ghost'] }), g);
  assert.deepEqual(clean.node_ids, ['n1'], 'un id que no existe en la meta se descarta');
}

// 3. Nada de esto crea evidencia, cobertura, placementStatuses, lecciones, sesión ni calendario.
{
  const g = goal({ reviews: [{ id: 'n1', due: D0 + 9 * DAY, interval: 3 }] });
  const before = footprint(g);
  const rec = policy.caseLogAdd(g, input(), D0);
  assert.equal(footprint(g), before, 'añadir un caso no debe mover nada del progreso ni del calendario');
  const ev = g.events.filter(e => e.type === 'CASE_LOGGED');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].creates_evidence, false);
  assert.equal(ev[0].case_id, rec.id);
  assert.equal(g.case_log.length, 1);
}

// 4. Límite de 60 por meta.
{
  const g = goal();
  for (let i = 0; i < 60; i++) policy.caseLogAdd(g, input({ title: 'Caso ' + i }), D0);
  assert.equal(g.case_log.length, 60);
  assert.throws(() => policy.caseLogAdd(g, input(), D0), /60/);
}

// 5. Editar y borrar: borrar exige confirmación.
{
  const g = goal();
  const rec = policy.caseLogAdd(g, input(), D0);
  assert.throws(() => policy.caseLogEdit(g, rec.id, input({ title: '' }), D0 + DAY), /título/i);
  assert.equal(g.case_log[0].title, 'Porosidad en el cordón', 'una edición inválida no cambia nada');
  policy.caseLogEdit(g, rec.id, input({ title: 'Porosidad revisada' }), D0 + DAY);
  assert.equal(g.case_log[0].title, 'Porosidad revisada');
  assert.ok(g.events.some(e => e.type === 'CASE_EDITED' && e.creates_evidence === false));
  assert.throws(() => policy.caseLogDelete(g, rec.id, { confirmed: false }, D0), /confirm/i);
  assert.equal(g.case_log.length, 1);
  policy.caseLogDelete(g, rec.id, { confirmed: true }, D0);
  assert.equal(g.case_log.length, 0);
  assert.ok(g.events.some(e => e.type === 'CASE_DELETED' && e.creates_evidence === false));
}

// 6. Repaso: a los 3, 10 y 30 días; sin causa raíz no entra.
{
  const g = goal();
  const rec = policy.caseLogAdd(g, input(), D0);
  assert.equal(rec.review.due, dayOf(D0 + 3 * DAY));
  assert.deepEqual(policy.caseReviewDue(g, D0 + 2 * DAY), []);
  assert.deepEqual(policy.caseReviewDue(g, D0 + 3 * DAY).map(r => r.id), [rec.id]);
  policy.caseReviewAnswer(g, rec.id, 'lo_recorde', D0 + 3 * DAY);
  assert.equal(g.case_log[0].review.due, dayOf(D0 + 10 * DAY));
  policy.caseReviewAnswer(g, rec.id, 'parcial', D0 + 10 * DAY);
  assert.equal(g.case_log[0].review.due, dayOf(D0 + 30 * DAY));
  policy.caseReviewAnswer(g, rec.id, 'lo_recorde', D0 + 30 * DAY);
  assert.equal(g.case_log[0].review.retired, true, 'tras 3 repasos se retira');
  assert.deepEqual(policy.caseReviewDue(g, D0 + 90 * DAY), []);
}
{
  const g = goal();
  const none = policy.caseLogAdd(g, input({ root_cause: '' }), D0);
  const unknown = policy.caseLogAdd(g, input({ root_cause: '', root_cause_unknown: true }), D0);
  assert.equal(none.review, null);
  assert.equal(unknown.review, null);
  assert.deepEqual(policy.caseReviewDue(g, D0 + 365 * DAY), []);
}

// 7. «No» reprograma a +3 días.
{
  const g = goal();
  const rec = policy.caseLogAdd(g, input(), D0);
  policy.caseReviewAnswer(g, rec.id, 'no', D0 + 3 * DAY);
  assert.equal(g.case_log[0].review.due, dayOf(D0 + 6 * DAY));
  assert.deepEqual(policy.caseReviewDue(g, D0 + 5 * DAY), []);
  assert.deepEqual(policy.caseReviewDue(g, D0 + 6 * DAY).map(r => r.id), [rec.id]);
}

// 8. Como máximo 1 repaso de caso por día.
{
  const g = goal();
  const a = policy.caseLogAdd(g, input({ title: 'A' }), D0);
  const b = policy.caseLogAdd(g, input({ title: 'B' }), D0);
  const day3 = D0 + 3 * DAY;
  const first = policy.caseReviewDue(g, day3);
  assert.equal(first.length, 1, 'dos casos vencidos: solo se ofrece uno');
  policy.caseReviewAnswer(g, first[0].id, 'lo_recorde', day3);
  assert.deepEqual(policy.caseReviewDue(g, day3 + 60000), [], 'segundo repaso el mismo día: no');
  const next = policy.caseReviewDue(g, D0 + 4 * DAY);
  assert.equal(next.length, 1, 'al día siguiente vuelve a ofrecerse el otro');
  assert.notEqual(next[0].id, first[0].id);
  assert.ok([a.id, b.id].includes(next[0].id));
}

// 9. Repaso: no se puede contestar sin repaso pendiente y el resultado debe ser uno de los tres.
{
  const g = goal();
  const rec = policy.caseLogAdd(g, input({ root_cause: '' }), D0);
  assert.throws(() => policy.caseReviewAnswer(g, rec.id, 'lo_recorde', D0 + 3 * DAY), /repaso/i);
  const r2 = policy.caseLogAdd(g, input({ title: 'Otro' }), D0);
  assert.throws(() => policy.caseReviewAnswer(g, r2.id, 'quizas', D0 + 3 * DAY), /resultado/i);
}

// 10. Repaso y evento: nada de evidencia.
{
  const g = goal();
  const rec = policy.caseLogAdd(g, input(), D0);
  const before = footprint(g);
  policy.caseReviewAnswer(g, rec.id, 'parcial', D0 + 3 * DAY);
  assert.equal(footprint(g), before);
  const ev = g.events.find(e => e.type === 'CASE_REVIEWED');
  assert.equal(ev.result, 'parcial');
  assert.equal(ev.creates_evidence, false);
}

// 11. Vínculo con temas: contador «Casos relacionados».
{
  const g = goal();
  policy.caseLogAdd(g, input({ node_ids: ['n1'] }), D0);
  policy.caseLogAdd(g, input({ node_ids: ['n1', 'n2'] }), D0);
  assert.equal(policy.caseRelatedCount(g, 'n1'), 2);
  assert.equal(policy.caseRelatedCount(g, 'n2'), 1);
  assert.equal(policy.caseRelatedCount(g, 'n9'), 0);
}

// 12. Sesión diaria: el repaso entra en el plan una vez, sin tocar el plan de metas sin casos.
{
  const plain = goal();
  const before = policy.buildDailyPlan(plain, D0 + 3 * DAY).map(b => b.kind);
  assert.ok(!before.includes('case_review'));
  const g = goal();
  const rec = policy.caseLogAdd(g, input(), D0);
  const plan = policy.buildDailyPlan(g, D0 + 3 * DAY).map(b => b.kind);
  assert.equal(plan.filter(k => k === 'case_review').length, 1);
  assert.equal(plan.at(-1), 'learn', 'el repaso va antes del paso de la ruta');
  const item = policy.buildDailyPlan(g, D0 + 3 * DAY).find(b => b.kind === 'case_review');
  assert.equal(item.case_id, rec.id);
  const lowQuota = policy.buildDailyPlan(g, D0 + 3 * DAY, { lowQuota: true }).map(b => b.kind);
  assert.ok(lowQuota.includes('case_review'), 'el repaso no llama al modelo, así que cabe con cuota baja');
}
{
  const g = goal();
  policy.caseLogAdd(g, input({ title: 'A' }), D0);
  policy.caseLogAdd(g, input({ title: 'B' }), D0);
  const t = D0 + 3 * DAY;
  policy.ensureDaily(g, t);
  assert.equal(g.daily.plan.filter(b => b.kind === 'case_review').length, 1, 'máximo uno por día');
}
{
  const g = goal();
  const rec = policy.caseLogAdd(g, input(), D0);
  const t = D0 + 3 * DAY;
  policy.ensureDaily(g, t);
  const item = g.daily.plan.find(b => b.kind === 'case_review');
  assert.equal(item.status, 'pending');
  policy.caseReviewAnswer(g, rec.id, 'lo_recorde', t);
  policy.dailySync(g, t);
  assert.equal(g.daily.plan.find(b => b.kind === 'case_review').status, 'done');
}
{
  // Arrancar el repaso desde la sesión diaria abre la pantalla de repaso (sin registro original todavía).
  const g = goal();
  const rec = policy.caseLogAdd(g, input(), D0);
  const t = D0 + 3 * DAY;
  policy.ensureDaily(g, t);
  policy.setClockForTests(() => t);
  try {
    assert.equal(policy.dailyRun(g), true);
  } finally {
    policy.setClockForTests(() => Date.now());
  }
  assert.equal(policy.getPageForTests(), 'bitacora_review');
  assert.equal(policy.caseReviewPending(g, rec.id, t), true);
}

// 13. Debrief: pregunta del servidor, respuestas, lecciones; nada de evidencia.
{
  const g = goal();
  const rec = policy.caseLogAdd(g, input(), D0);
  const before = footprint(g);
  assert.throws(() => policy.caseDebriefQuestions(g, rec.id, ['¿Una sola?'], D0), /2|3/);
  assert.throws(() => policy.caseDebriefQuestions(g, rec.id, ['¿Una?', '¿Dos?', '¿Tres?', '¿Cuatro?'], D0), /2|3/);
  assert.throws(() => policy.caseDebriefQuestions(g, rec.id, ['¿Uno?', '  '], D0), /vac/i);
  assert.throws(() => policy.caseDebriefQuestions(g, rec.id, ['¿Uno?', 'x'.repeat(201)], D0), /200/);
  policy.caseDebriefQuestions(g, rec.id, ['¿Qué señal veías antes?', '¿Qué revisarías primero?'], D0);
  assert.equal(g.case_log[0].debrief.questions.length, 2);
  assert.throws(() => policy.caseDebriefAnswers(g, rec.id, ['x'.repeat(601), ''], D0), /600/);
  policy.caseDebriefAnswers(g, rec.id, ['Vi humedad.', 'El gas.'], D0);
  assert.deepEqual(g.case_log[0].debrief.answers, ['Vi humedad.', 'El gas.']);
  assert.throws(() => policy.caseDebriefLessons(g, rec.id, ['Solo una.'], D0), /2|4/);
  assert.throws(() => policy.caseDebriefLessons(g, rec.id, ['a.', 'b.', 'c.', 'd.', 'e.'], D0), /2|4/);
  assert.throws(() => policy.caseDebriefLessons(g, rec.id, ['ok.', 'x'.repeat(161)], D0), /160/);
  policy.caseDebriefLessons(g, rec.id, ['Revisa el gas antes que el metal base.', 'Posible causa: fuga en la manguera.'], D0);
  assert.equal(g.case_log[0].debrief.lessons.length, 2);
  assert.equal(footprint(g), before, 'el debrief no cambia nada del progreso');
  const types = g.events.filter(e => e.type.startsWith('CASE_DEBRIEF')).map(e => e.type);
  assert.deepEqual(types, ['CASE_DEBRIEF_QUESTIONS', 'CASE_DEBRIEF_ANSWERED', 'CASE_DEBRIEF_CLOSED']);
  assert.ok(g.events.filter(e => e.type.startsWith('CASE_DEBRIEF')).every(e => e.creates_evidence === false));
}

// 14. Peticiones al servidor (sin red real): el caso viaja como dato, con perfil, meta e ids.
async function requests() {
  const g = goal();
  policy.caseLogAdd(g, input(), D0);
  await withFetch({ schema_version: 'case_log_v1', questions: ['¿Qué señal veías antes?', '¿Qué revisarías primero?'] }, async calls => {
    const questions = await policy.caseDebriefRequest(g, g.case_log[0]);
    assert.equal(questions.length, 2);
    assert.equal(calls[0].url, '/api/case-log/debrief');
    assert.equal(calls[0].body.goal_id, g.id);
    assert.equal(calls[0].body.domain_profile, 'engineering');
    assert.equal(calls[0].body.case.title, 'Porosidad en el cordón');
    assert.deepEqual(calls[0].body.case.node_ids, ['n1']);
    assert.equal(calls[0].body.case.root_cause, ROOT);
  });
  await withFetch({ schema_version: 'case_log_v1', lessons: ['Revisa el gas antes.', 'Posible causa: fuga.'] }, async calls => {
    const lessons = await policy.caseCloseRequest(g, g.case_log[0], ['¿Una?', '¿Dos?'], ['x', '']);
    assert.equal(lessons.length, 2);
    assert.equal(calls[0].url, '/api/case-log/close');
    assert.deepEqual(calls[0].body.questions, ['¿Una?', '¿Dos?']);
    assert.deepEqual(calls[0].body.answers, ['x', '']);
  });
}

// 14b. Archivar: al llegar a 60 activos se ofrece archivar; los archivados no cuentan para el límite,
// no entran en repaso y se pueden restaurar si hay hueco. Nada de esto crea evidencia.
function archive() {
  const g = goal();
  for (let i = 0; i < 60; i++) policy.caseLogAdd(g, input({ title: 'Caso ' + i }), D0 + i * 60000);
  const before = footprint(g);
  assert.throws(() => policy.caseLogAdd(g, input(), D0), /Archivar/);
  const ids = policy.caseLogArchiveOld(g, D0 + DAY);
  assert.equal(ids.length, 10, 'archiva un lote de los más antiguos');
  assert.equal(policy.caseLogActive(g).length, 50);
  assert.equal(policy.caseLogArchived(g).length, 10);
  assert.ok(g.events.filter(e => e.type === 'CASE_ARCHIVED').every(e => e.creates_evidence === false));
  assert.equal(footprint(g), before, 'archivar no mueve progreso ni calendario de temas');
  assert.ok(policy.caseLogAdd(g, input({ title: 'Nuevo' }), D0 + DAY), 'con hueco en el límite se puede registrar');
  // Un archivado no entra en repaso, aunque esté vencido.
  const g2 = goal();
  const due = policy.caseLogAdd(g2, input({ title: 'Vencido' }), D0);
  policy.caseLogArchiveOld(g2, D0, 1);
  assert.equal(g2.case_log[0].archived, true);
  assert.deepEqual(policy.caseReviewDue(g2, D0 + 3 * DAY), []);
  assert.equal(policy.caseReviewPending(g2, due.id, D0 + 3 * DAY), false);
  assert.throws(() => policy.caseReviewAnswer(g2, due.id, 'lo_recorde', D0 + 3 * DAY), /repaso/i);
  // Restaurar: solo con hueco en el límite de activos.
  for (let i = 0; i < 9; i++) policy.caseLogAdd(g, input({ title: 'C' + i }), D0 + DAY);
  assert.equal(policy.caseLogActive(g).length, 60);
  assert.throws(() => policy.caseLogRestore(g, policy.caseLogArchived(g)[0].id, D0), /activos/);
  const freed = policy.caseLogArchived(g)[0].id;
  policy.caseLogDelete(g, policy.caseLogActive(g)[0].id, { confirmed: true }, D0);
  policy.caseLogRestore(g, freed, D0 + DAY);
  assert.equal(policy.caseLogArchived(g).some(r => r.id === freed), false);
  assert.ok(g.events.some(e => e.type === 'CASE_RESTORED' && e.creates_evidence === false));
  // Con 60 activos y 5 archivados, el límite cuenta solo los activos.
  const g3 = goal();
  for (let i = 0; i < 60; i++) policy.caseLogAdd(g3, input({ title: 'A' + i }), D0);
  policy.caseLogArchiveOld(g3, D0, 5);
  assert.equal(policy.caseLogActive(g3).length, 55);
  for (let i = 0; i < 5; i++) policy.caseLogAdd(g3, input({ title: 'B' + i }), D0);
  assert.throws(() => policy.caseLogAdd(g3, input(), D0), /60/);
}

// 15a. Pantallas: cada vista se pinta sin error, con un caso con debrief cerrado y con repaso vencido.
function screens() {
  const g = goal();
  const rec = policy.caseLogAdd(g, input(), D0);
  policy.caseDebriefQuestions(g, rec.id, ['¿Qué señal veías antes?', '¿Qué revisarías primero?'], D0);
  policy.caseDebriefAnswers(g, rec.id, ['Vi humedad.', ''], D0);
  policy.caseDebriefLessons(g, rec.id, ['Revisa el gas antes que el metal base.', 'Posible causa: fuga.'], D0);
  policy.caseLogArchiveOld(g, D0, 1);
  const cases = [
    ['bitacoraView', { goalId: g.id, node: null, query: '' }],
    ['bitacoraView', { goalId: g.id, node: 'n1', query: 'poros' }],
    ['bitacoraFormView', { goalId: g.id, caseId: null }],
    ['bitacoraFormView', { goalId: g.id, caseId: rec.id }],
    ['bitacoraDetailView', { goalId: g.id, caseId: rec.id }],
    ['caseReviewView', { goalId: g.id, caseId: rec.id, phase: 'ask', answer: '' }],
    ['caseReviewView', { goalId: g.id, caseId: rec.id, phase: 'compare', answer: 'Fuga.' }],
  ];
  for (const [name, ui] of cases) {
    policy.setBitacoraUIForTests(ui);
    assert.doesNotThrow(() => policy[name](), name + ' ' + JSON.stringify(ui));
  }
  policy.setBitacoraUIForTests(null);
}

// 15. Metas antiguas: sin case_log equivalen a lista vacía.
function legacy() {
  const old = goal();
  delete old.case_log;
  assert.deepEqual(policy.caseLogList(old), []);
  assert.equal(policy.caseRelatedCount(old, 'n1'), 0);
}

archive();
legacy();
screens();
requests().then(() => console.log('OK: bitácora de casos, repaso espaciado, sesión diaria y debrief (cliente).'), e => { console.error(e); process.exit(1); });

// lote 1b: el aviso de envío a Gemini va junto a «Profundizar con el tutor».
{ const fs = require('node:fs'), path = require('node:path'); const src = fs.readFileSync(path.join(__dirname, '../web/95-bitacora.js'), 'utf8'); if (!src.includes('Esto envía el texto de tu caso a Gemini (Google).')) throw new Error('falta el aviso de envío a Gemini junto a Profundizar con el tutor'); }
