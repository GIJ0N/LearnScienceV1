// motor_practice_v1 (cliente): práctica de habilidades manuales, autoevaluación, resumen, progresión y prueba en frío.
// Lógica pura de app.js sobre metas sintéticas. Sin red: fetch se sustituye por una función que falla.
const assert = require('node:assert/strict');

function element(type = 'div') {
  return { type, textContent: '', value: '', disabled: false, children: [], className: '', append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, setProperty() {}, addEventListener() {}, style: {} };
}
const roots = { app: element('main'), status: element('div') };
global.document = { getElementById: id => (id === 'app' ? roots.app : roots.status), createElement: t => element(t) };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async () => { throw new Error('La prueba no permite red.'); };
const policy = require('../app.js');

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime(); // mediodía local: sin saltos de horario
const D0 = at(2026, 12, 1);
const DAY = 86400000;
const ALL_EXPORTS = ['MOTOR_VERSION', 'MOTOR_METRICS', 'MOTOR_LOG_MAX', 'motorDangerous', 'motorExerciseClean', 'motorPlanSet', 'motorPlanFor',
  'motorMet', 'motorRecordSession', 'motorRecordCold', 'motorColdAvailable', 'motorSummary', 'motorSuggest', 'motorRetention',
  'motorReminderDue', 'motorReminderAct', 'motorPanelLines', 'motorExerciseCard', 'motorChart', 'setMotorUIForTests', 'motorStartAllowed', 'motorPhotoRecorded', 'motorTrimLog', 'motorDaysBetween', 'motorPracticeView'];
for (const name of ALL_EXPORTS) assert.ok(name in policy, `falta la exportación ${name}`);
assert.equal(policy.MOTOR_VERSION, 'motor_practice_v1');
assert.deepEqual([...policy.MOTOR_METRICS], ['bpm', 'repeticiones', 'tiempo', 'precision', 'mm', 'si_no']);

const SAFE_CHECK = ['La muñeca no se tensa', 'El paso es constante', 'La marca queda recta'];
const DANGER_CHECK = ['El disco se mantiene recto', 'La mano queda fuera del trayecto', 'La pieza queda firme'];
const nodes = [
  { id: 'n1', name: 'Trazo de línea', outcome: 'Trazar', level: 0, prerequisites: [], kind: 'concept', probe: { prompt: 'p', kind: 'explanation' } },
  { id: 'n2', name: 'Corte con sierra', outcome: 'Cortar', level: 1, prerequisites: ['n1'], kind: 'concept', probe: { prompt: 'p', kind: 'explanation' } },
];

function goal(extra = {}) {
  const g = {
    id: 'goal-motor', profile_id: 'perfil-a', goal: 'Trazo a mano', nodes, learner: {}, events: [], reviews: [], lessons: {}, case_log: [],
    coverage: nodes.map(n => ({ id: n.id, name: n.name, status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'procedure', name: 'p', required: true, status: 'UNKNOWN', evidence: [] }] })),
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
    domain_profile: 'motor', ...extra,
  };
  policy.setStoreForTests({ goals: [g], active: g.id });
  return g;
}
function exercise(extra = {}) {
  return policy.motorExerciseClean({ id: 'ex-trazo', name: 'Trazo recto a mano alzada', goal: { metric: 'bpm', target: 120 }, checklist: SAFE_CHECK, error_signs: ['Temblor al final'], safety: '', ...extra }, { topic: 'Trazo a mano' });
}
const FOOT = g => JSON.stringify({ coverage: g.coverage, learner: g.learner, lessons: g.lessons, session: g.session, reviews: g.reviews, placementStatuses: g.placementStatuses || null });
const evidenceCount = g => g.events.filter(e => e.type === 'EVIDENCE').length;
const ok = ['si', 'si', 'si'];

// 1. Palabras clave de riesgo: normalizadas, sin acentos.
assert.equal(policy.motorDangerous('Soldadura TIG'), true);
assert.equal(policy.motorDangerous('Ácido sulfúrico'), true);
assert.equal(policy.motorDangerous('Corte con SIERRA de mano'), true);
assert.equal(policy.motorDangerous('Cargar gas comprimido'), true);
assert.equal(policy.motorDangerous('Caligrafía'), false);
assert.equal(policy.motorDangerous('Gasolina en el tanque'), false, '\\bgas\\b no debe casar con gasolina');

// 2. Validador de un ejercicio editado: métrica, lista de 3 a 6 y riesgo con nota obligatoria.
assert.equal(exercise().checklist.length, 3);
assert.throws(() => exercise({ goal: { metric: 'velocidad', target: 10 } }), /métrica/i);
assert.throws(() => exercise({ checklist: SAFE_CHECK.slice(0, 2) }), /3 a 6/);
assert.throws(() => exercise({ checklist: [...SAFE_CHECK, 'Cuarto punto válido', 'Quinto punto válido', 'Sexto punto válido', 'Séptimo punto válido'] }), /3 a 6/);
assert.throws(() => exercise({ checklist: ['La muñeca no se tensa', 'La muñeca no se tensa', 'La marca queda recta'] }), /repetir/i);
assert.throws(() => exercise({ goal: { metric: 'bpm', target: 0 } }), /positiv/i);
assert.throws(() => exercise({ goal: { metric: 'si_no', target: 5 } }), /sí o no/i);
assert.throws(() => exercise({ name: 'Corte con sierra', checklist: DANGER_CHECK }), /seguridad/i, 'tema peligroso sin nota no se guarda');
assert.throws(() => exercise({ name: 'Corte con sierra', checklist: DANGER_CHECK, safety: 'Corta.' }), /seguridad/i, 'la nota debe tener al menos 20 caracteres');
const dangerous = exercise({ name: 'Corte con sierra', checklist: DANGER_CHECK, safety: 'Usa guantes de corte y la guarda de la hoja puesta siempre.' });
assert.equal(dangerous.dangerous, true);
assert.equal(policy.motorStartAllowed(dangerous, false), false, 'la nota se confirma antes de empezar');
assert.equal(policy.motorStartAllowed(dangerous, true), true);
assert.equal(policy.motorStartAllowed(exercise(), false), true, 'sin riesgo no hace falta confirmar');

// 3. Plan guardado por nodo; el evento no crea evidencia y la cobertura no cambia.
const g = goal();
const before = FOOT(g);
policy.motorPlanSet(g, 'n1', [exercise()], D0);
assert.equal(policy.motorPlanFor(g, 'n1').length, 1);
assert.equal(FOOT(g), before, 'guardar un plan no toca cobertura, lecciones ni sesión');
policy.motorPlanSet(g, 'n1', [exercise({ id: 'ex-b' })], D0 + 1000);
assert.equal(policy.motorPlanFor(g, 'n1')[0].id, 'ex-b', 'un plan nuevo reemplaza al del mismo nodo');
assert.equal(g.motor_plans.length, 1);
const planEvents = g.events.filter(e => e.type === 'MOTOR_PLAN_SAVED');
assert.ok(planEvents.length >= 1 && planEvents.every(e => e.creates_evidence === false && e.version === 'motor_practice_v1'));

// 4. Dirección de la métrica.
assert.equal(policy.motorMet(exercise({ goal: { metric: 'bpm', target: 120 } }), 121), true);
assert.equal(policy.motorMet(exercise({ goal: { metric: 'bpm', target: 120 } }), 119), false);
assert.equal(policy.motorMet(exercise({ goal: { metric: 'mm', target: 2 } }), 1.5), true, 'en mm menos es mejor');
assert.equal(policy.motorMet(exercise({ goal: { metric: 'mm', target: 2 } }), 2.5), false);
assert.equal(policy.motorMet(exercise({ goal: { metric: 'tiempo', target: 60 } }), 55), true);
assert.equal(policy.motorMet(exercise({ goal: { metric: 'si_no', target: 'si' } }), 'si'), true);

// 5. Sesión: la autoevaluación va antes del resumen y es obligatoria.
const ex = exercise();
const s = goal();
policy.motorPlanSet(s, 'n1', [ex], D0);
assert.throws(() => policy.motorRecordSession(s, ex.id, { minutes: 15, mode: 'bloque', metric_value: 100 }, D0), /marca cada punto/i);
assert.throws(() => policy.motorRecordSession(s, ex.id, { minutes: 15, mode: 'bloque', metric_value: 100, self_assessment: ['si', 'si'] }, D0), /marca cada punto/i);
assert.throws(() => policy.motorRecordSession(s, ex.id, { minutes: 15, mode: 'bloque', metric_value: 100, self_assessment: ['quizá', 'si', 'si'] }, D0), /sí, a veces o no/i);
assert.throws(() => policy.motorRecordSession(s, ex.id, { minutes: 0, mode: 'bloque', metric_value: 100, self_assessment: ok }, D0), /minutos/i);
assert.equal((s.motor_log || []).length, 0, 'las sesiones rechazadas no se guardan');

const before2 = FOOT(s);
const e1 = policy.motorRecordSession(s, ex.id, { minutes: 15, mode: 'bloque', metric_value: 100, self_assessment: ['si', 'a_veces', 'no'], notes: 'Temblé al final.' }, D0);
assert.equal(e1.self_assessment.length, 3);
assert.equal(policy.motorSummary(s, ex.id), null, 'primera sesión: sin resumen');
policy.motorRecordSession(s, ex.id, { minutes: 15, mode: 'bloque', metric_value: 104, self_assessment: ['si', 'no', 'no'] }, D0 + DAY);
assert.equal(policy.motorSummary(s, ex.id), null, 'segunda sesión: sin resumen');
policy.motorRecordSession(s, ex.id, { minutes: 15, mode: 'bloque', metric_value: 108, self_assessment: ['si', 'no', 'si'] }, D0 + 2 * DAY);
const sum3 = policy.motorSummary(s, ex.id);
assert.ok(sum3, 'tercera sesión: aparece el resumen');
assert.equal(sum3.count, 3);
assert.deepEqual(sum3.unmet, [1, 2], 'un punto con «no» en 2 de las últimas 3 sesiones se señala');
assert.equal(FOOT(s), before2, 'registrar sesiones no cambia cobertura, lecciones ni sesión');
assert.equal(evidenceCount(s), 0);
assert.ok(s.events.filter(e => e.type === 'MOTOR_SESSION').every(e => e.creates_evidence === false));

// 6. Progresión sin modelo: 3 sesiones seguidas cumpliendo pasa a variable; en variable sube la meta; 2 que no cumplen vuelven a bloque.
const p = goal();
policy.motorPlanSet(p, 'n1', [exercise({ goal: { metric: 'bpm', target: 100 } })], D0);
const pid = p.motor_plans[0].exercises[0].id;
for (let i = 0; i < 3; i++) policy.motorRecordSession(p, pid, { minutes: 10, mode: 'bloque', metric_value: 105, self_assessment: ok }, D0 + i * DAY);
assert.equal(policy.motorSuggest(p, pid).action, 'variable');
for (let i = 3; i < 6; i++) policy.motorRecordSession(p, pid, { minutes: 10, mode: 'variable', metric_value: 110, self_assessment: ok }, D0 + i * DAY);
assert.equal(policy.motorSuggest(p, pid).action, 'subir_meta');
const q = goal();
policy.motorPlanSet(q, 'n1', [exercise({ goal: { metric: 'bpm', target: 100 } })], D0);
for (let i = 0; i < 2; i++) policy.motorRecordSession(q, pid, { minutes: 10, mode: 'variable', metric_value: 90, self_assessment: ok }, D0 + i * DAY);
assert.equal(policy.motorSuggest(q, pid).action, 'bloque', 'dos sesiones seguidas en variable que no cumplen → bloque');
// Una sesión que «a veces» cumple no cuenta como cumplir: solo cuenta la métrica.
const r = goal();
policy.motorPlanSet(r, 'n1', [exercise({ goal: { metric: 'bpm', target: 100 } })], D0);
const rid = r.motor_plans[0].exercises[0].id;
for (let i = 0; i < 3; i++) policy.motorRecordSession(r, rid, { minutes: 10, mode: 'bloque', metric_value: i === 1 ? 90 : 105, self_assessment: ok }, D0 + i * DAY);
assert.equal(policy.motorSuggest(r, rid), null, 'una sesión que no cumple corta la racha');

// 7. Tendencia: el resumen compara la última tanda con la anterior según la dirección de la métrica.
const t = goal();
policy.motorPlanSet(t, 'n1', [exercise({ goal: { metric: 'mm', target: 1 } })], D0);
const tid = t.motor_plans[0].exercises[0].id;
[3, 2.5, 2, 1.5, 1.2, 0.9].forEach((v, i) => policy.motorRecordSession(t, tid, { minutes: 10, mode: 'bloque', metric_value: v, self_assessment: ok }, D0 + i * DAY));
assert.equal(policy.motorSummary(t, tid).trend, 'mejora', 'en mm bajar es mejorar');

// 8. Prueba en frío: solo tras al menos dos días; cumplir la meta da «retenido (autodeclarado)».
const c = goal();
policy.motorPlanSet(c, 'n1', [exercise({ goal: { metric: 'bpm', target: 120 } })], D0);
const cid = c.motor_plans[0].exercises[0].id;
policy.motorRecordSession(c, cid, { minutes: 10, mode: 'bloque', metric_value: 120, self_assessment: ok }, D0);
assert.equal(policy.motorColdAvailable(c, cid, D0 + DAY / 2), false, 'mismo día: no disponible');
assert.equal(policy.motorColdAvailable(c, cid, D0 + DAY), false, 'un día: no disponible');
assert.equal(policy.motorColdAvailable(c, cid, D0 + 2 * DAY), true, 'dos días: disponible');
assert.throws(() => policy.motorRecordCold(c, cid, { metric_value: 125 }, D0 + DAY), /dos días/i);
assert.equal(policy.motorRetention(c, cid), null);
const cold = policy.motorRecordCold(c, cid, { metric_value: 125 }, D0 + 2 * DAY);
assert.equal(cold.cold, true);
assert.equal(policy.motorRetention(c, cid), 'retenido');
assert.equal(policy.motorSummary(c, cid), null, 'las pruebas en frío no cuentan como sesiones del resumen');
policy.motorRecordCold(c, cid, { metric_value: 90 }, D0 + 4 * DAY);
assert.equal(policy.motorRetention(c, cid), 'no_retenido');
assert.throws(() => policy.motorRecordCold(c, cid, { metric_value: 'si' }, D0 + 6 * DAY), /número/i);

// 9. Recordatorio: retenido y 30 días sin práctica; como máximo uno por día local.
const rem = goal();
policy.motorPlanSet(rem, 'n1', [exercise({ goal: { metric: 'bpm', target: 120 } })], D0);
const remId = rem.motor_plans[0].exercises[0].id;
policy.motorRecordSession(rem, remId, { minutes: 10, mode: 'bloque', metric_value: 120, self_assessment: ok }, D0);
policy.motorRecordCold(rem, remId, { metric_value: 121 }, D0 + 2 * DAY);
assert.equal(policy.motorReminderDue(rem, D0 + 2 * DAY + 29 * DAY), null, 'día 29: sin recordatorio');
assert.equal(policy.motorReminderDue(rem, D0 + 2 * DAY + 30 * DAY), remId, 'día 30: recordatorio');
assert.equal(policy.motorReminderAct(rem, D0 + 2 * DAY + 30 * DAY, 'cold'), remId);
assert.equal(policy.motorReminderDue(rem, D0 + 2 * DAY + 30 * DAY + 3600000), null, 'mismo día: no se repite');
assert.equal(policy.motorReminderDue(rem, D0 + 2 * DAY + 31 * DAY), remId, 'al día siguiente vuelve a poder sugerirse');
assert.equal(policy.motorDaysBetween('2026-12-01', '2026-12-31'), 30);

// 10. Foto: solo la huella sha256 queda en el evento; los bytes nunca.
const f = goal();
policy.motorPlanSet(f, 'n1', [exercise()], D0);
const fid = f.motor_plans[0].exercises[0].id;
const sha = 'a'.repeat(64);
assert.throws(() => policy.motorPhotoRecorded(f, fid, [], D0), /foto/i);
assert.throws(() => policy.motorPhotoRecorded(f, fid, ['no-es-hash'], D0), /huella/i);
policy.motorPhotoRecorded(f, fid, [sha], D0);
const photoEvent = f.events.find(e => e.type === 'MOTOR_PHOTO');
assert.deepEqual(photoEvent.photo_sha256, [sha]);
assert.equal(photoEvent.creates_evidence, false);
assert.equal(JSON.stringify(f).includes('base64'), false);
assert.equal(evidenceCount(f), 0);

// 11. El registro de sesiones tiene límite de 1000 y recorta las más antiguas.
const big = goal();
big.motor_log = Array.from({ length: 1005 }, (_, i) => ({ id: 'm' + i, exercise_id: 'x', at: D0 + i, cold: false, mode: 'bloque', self_assessment: [] }));
policy.motorTrimLog(big);
assert.equal(big.motor_log.length, policy.MOTOR_LOG_MAX);
assert.equal(big.motor_log[0].id, 'm5', 'se recortan las más antiguas');

// 12. La pantalla se pinta sin error con una meta de práctica.
const view = goal();
policy.motorPlanSet(view, 'n1', [exercise()], D0);
policy.setPageForTests?.('motor');
assert.doesNotThrow(() => policy.motorPracticeView());

// 13. Recordatorio de sesión diaria: pintarla dos veces no muta nada, no duplica eventos y solo una acción lo registra.
{
  const rr = goal();
  policy.motorPlanSet(rr, 'n1', [exercise({ goal: { metric: 'bpm', target: 120 } })], D0);
  const rid = rr.motor_plans[0].exercises[0].id;
  policy.motorRecordSession(rr, rid, { minutes: 10, mode: 'bloque', metric_value: 120, self_assessment: ok }, D0);
  policy.motorRecordCold(rr, rid, { metric_value: 121 }, D0 + 2 * DAY);
  const day = D0 + 2 * DAY + 30 * DAY;
  rr.daily = { version: policy.DAILY_VERSION, date: policy.dailyDate(day), plan: [{ kind: 'learn', status: 'pending' }], index: 0, low_quota: false, started_at: day };
  const texts = el => (el.textContent ? [el.textContent] : []).concat((el.children || []).flatMap(texts));
  policy.setClockForTests(() => day);
  const before = JSON.stringify(rr);
  const first = element('section');
  const second = element('section');
  policy.dailyPanel(first, rr, {});
  policy.dailyPanel(second, rr, {});
  policy.setClockForTests(() => Date.now());
  assert.equal(JSON.stringify(rr), before, 'pintar la sesión diaria no cambia el estado del aprendiz');
  assert.ok(texts(first).some(t => t.includes('prueba en frío')), 'la sugerencia aparece');
  assert.ok(texts(second).some(t => t.includes('prueba en frío')), 'la sugerencia sigue en el segundo render');
  assert.equal(rr.events.filter(e => e.type === 'MOTOR_REMINDER').length, 0, 'pintar no registra el recordatorio');
  policy.motorReminderAct(rr, day, 'dismiss');
  assert.equal(rr.events.filter(e => e.type === 'MOTOR_REMINDER').length, 1);
  assert.equal(policy.motorReminderDue(rr, day), null, 'una acción de hoy lo oculta');
  assert.throws(() => policy.motorReminderAct(rr, day, 'dismiss'), /recordatorio/i, 'sin sugerencia pendiente no se registra otra vez');
}

// 14. Prueba en frío con días locales: 23:00 del día 1 y 08:00 del día 3 son dos días locales (33 h no bastan).
{
  const L = (d, h, mi) => new Date(2026, 11, d, h, mi).getTime();
  const cs = goal();
  policy.motorPlanSet(cs, 'n1', [exercise()], D0);
  const csid = cs.motor_plans[0].exercises[0].id;
  policy.motorRecordSession(cs, csid, { minutes: 10, mode: 'bloque', metric_value: 100, self_assessment: ok }, L(1, 23, 0));
  assert.equal(policy.motorColdAvailable(cs, csid, L(3, 8, 0)), true, '23:00 día 1 → 08:00 día 3: dos días locales');
  assert.equal(policy.motorColdAvailable(cs, csid, L(2, 23, 0)), false, '23:00 día 1 → 23:00 día 2: un día local');
  const same = goal();
  policy.motorPlanSet(same, 'n1', [exercise()], D0);
  const sid = same.motor_plans[0].exercises[0].id;
  policy.motorRecordSession(same, sid, { minutes: 10, mode: 'bloque', metric_value: 100, self_assessment: ok }, L(1, 0, 30));
  assert.equal(policy.motorColdAvailable(same, sid, L(1, 23, 30)), false, '00:30 y 23:30 del mismo día: niega');
  const exact = goal();
  policy.motorPlanSet(exact, 'n1', [exercise()], D0);
  const eid = exact.motor_plans[0].exercises[0].id;
  policy.motorRecordSession(exact, eid, { minutes: 10, mode: 'bloque', metric_value: 100, self_assessment: ok }, L(1, 0, 30));
  assert.equal(policy.motorColdAvailable(exact, eid, L(3, 0, 30)), true, 'exactamente 48 h y dos días locales: permite');
}

// 15. Ejercicio de riesgo: sin reconocer la nota no hay sesión, prueba en frío, comentario de foto ni edición.
{
  const dz = policy.motorExerciseClean({ id: 'ex-sierra', name: 'Corte con sierra', goal: { metric: 'tiempo', target: 40 }, checklist: DANGER_CHECK, error_signs: [], safety: 'Usa guantes de corte y la guarda de la hoja puesta siempre.' }, { topic: 'Corte de perfiles' });
  const dg = goal({ motor_plans: [{ node_id: 'n2', exercises: [dz] }] });
  const labels = el => (el.type === 'button' ? [el.textContent] : []).concat((el.children || []).flatMap(labels));
  policy.setMotorUIForTests({ nodeId: 'n2', exId: null, form: null, assess: [], draft: {}, photo: null, comment: null, error: '', acked: null });
  const locked = labels(policy.motorExerciseCard(dg, dz));
  for (const action of ['Registrar sesión', 'Prueba en frío', 'Pedir comentario de foto', 'Editar']) assert.ok(!locked.includes(action), `sin reconocer la nota no aparece «${action}»`);
  assert.ok(locked.includes('Leí la nota de seguridad'));
  policy.setMotorUIForTests({ nodeId: 'n2', exId: null, form: null, assess: [], draft: {}, photo: null, comment: null, error: '', acked: dz.id });
  const open = labels(policy.motorExerciseCard(dg, dz));
  for (const action of ['Registrar sesión', 'Prueba en frío', 'Pedir comentario de foto', 'Editar']) assert.ok(open.includes(action), `tras reconocer la nota aparece «${action}»`);
  policy.setMotorUIForTests({ nodeId: null, exId: null, form: null, assess: [], draft: {}, photo: null, comment: null, error: '', acked: null });
}

// 16. Gráfica: se escala con el contenedor (max-width) y lleva ejes con fechas y valores.
{
  const mk = t => ({ type: t, attrs: {}, children: [], textContent: '', setAttribute(k, v) { this.attrs[k] = v; }, append(...i) { this.children.push(...i); } });
  document.createElementNS = (_ns, t) => mk(t);
  const gx = goal();
  const cx = policy.motorExerciseClean({ id: 'ex-chart', name: 'Trazo recto a mano', goal: { metric: 'mm', target: 1 }, checklist: SAFE_CHECK, error_signs: [], safety: '' }, { topic: '' });
  const sessions = [
    { at: at(2026, 12, 1), date: '2026-12-01', metric_value: 3, cold: false },
    { at: at(2026, 12, 2), date: '2026-12-02', metric_value: 2, cold: false },
    { at: at(2026, 12, 3), date: '2026-12-03', metric_value: 1, cold: false },
  ];
  const svg = policy.motorChart(cx, sessions);
  delete document.createElementNS;
  assert.ok(svg, 'la gráfica existe con al menos dos sesiones');
  assert.equal(svg.attrs.style.includes('max-width:100%'), true, 'la gráfica se escala a la pantalla');
  assert.ok(svg.attrs.viewBox, 'la gráfica usa viewBox');
  const labels = n => (n.type === 'text' ? [n.textContent] : []).concat((n.children || []).flatMap(labels));
  const all = labels(svg).join(' | ');
  assert.ok(all.includes('2026-12-01') && all.includes('2026-12-03'), 'el eje lleva fechas');
  assert.ok(all.includes('3') && all.includes('1'), 'el eje lleva valores');
  assert.equal(gx.id, 'goal-motor');
}

// 17. Panel de la meta: práctica registrada y retención autodeclarada, separadas del dominio verificado.
{
  const pg = goal();
  policy.motorPlanSet(pg, 'n1', [exercise({ goal: { metric: 'bpm', target: 120 } })], D0);
  const pid2 = pg.motor_plans[0].exercises[0].id;
  [10, 15, 5].forEach((m, i) => policy.motorRecordSession(pg, pid2, { minutes: m, mode: 'bloque', metric_value: 100, self_assessment: ok }, D0 + i * DAY));
  const lines = policy.motorPanelLines(pg);
  assert.ok(lines.includes('Práctica registrada: 3 sesiones · 30 min (autodeclarado)'), lines.join(' / '));
  assert.ok(lines.some(l => l.startsWith('Retenido (autodeclarado): 0 de 1')));
  assert.ok(lines.some(l => l.includes('Dominio verificado') && l.includes('no cambia')));
}

// 18. Editar un plan no quita el riesgo: un ejercicio marcado de riesgo sigue siendo de riesgo.
{
  const kept = policy.motorExerciseClean({ id: 'x', name: 'Trazo recto', goal: { metric: 'bpm', target: 120 }, checklist: SAFE_CHECK, error_signs: [], safety: 'Usa guantes y guarda puesta siempre.', dangerous: true }, { topic: '' });
  assert.equal(kept.dangerous, true, 'el riesgo original se conserva al editar');
  assert.throws(() => policy.motorExerciseClean({ id: 'x', name: 'Trazo recto', goal: { metric: 'bpm', target: 120 }, checklist: SAFE_CHECK, error_signs: [], safety: '', dangerous: true }, { topic: '' }), /seguridad/i);
  assert.equal(policy.motorExerciseClean({ id: 'y', name: 'Trazo recto', goal: { metric: 'bpm', target: 120 }, checklist: SAFE_CHECK, error_signs: [], safety: '' }, { topic: '' }).dangerous, false);
}

console.log('OK: motor_practice_v1 (cliente): validador, autoevaluación antes del resumen, progresión, prueba en frío, recordatorio, foto y límites.');
