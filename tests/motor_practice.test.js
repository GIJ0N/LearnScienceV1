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
  'motorReminderDue', 'motorReminderShown', 'motorStartAllowed', 'motorPhotoRecorded', 'motorTrimLog', 'motorDaysBetween', 'motorPracticeView'];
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
assert.equal(policy.motorReminderShown(rem, D0 + 2 * DAY + 30 * DAY), true);
assert.equal(policy.motorReminderShown(rem, D0 + 2 * DAY + 30 * DAY + 3600000), false, 'mismo día: no se repite');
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

console.log('OK: motor_practice_v1 (cliente): validador, autoevaluación antes del resumen, progresión, prueba en frío, recordatorio, foto y límites.');
