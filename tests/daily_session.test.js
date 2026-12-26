// daily_session_v1: plan diario determinista armado en el cliente; no escribe evidencia ni cambia cobertura, verified() ni calendario.
// Lote 2b2 B: hasta 2 repasos; hueco de práctica solo con ≤1 repaso y en días pares (o el repaso de caso); siempre el avance del tema.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, addEventListener() {}, setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
let health = { ok: true, daily_limit: 30, calls_today: 3 };
global.fetch = async (route, options) => {
  if (route === '/api/health') return { ok: true, json: async () => health };
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  throw Error('Ruta inesperada ' + route);
};
console.error = () => {};
const p = require('../app.js');
const DAY = 86400000;
const dayNumber = at => { const d = new Date(at); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
// T0: día múltiplo de 6 (par y d%3===0 → error_hunt). T1: d%6===4 (par y d%3===1 → discrimination). T2: impar.
let T0 = Date.UTC(2026, 10, 10, 12); while (dayNumber(T0) % 6 !== 0) T0 += DAY;
const T1 = T0 + 4 * DAY, T2 = T0 + DAY;
assert.equal(dayNumber(T1) % 3, 1); assert.equal(dayNumber(T1) % 2, 0); assert.equal(dayNumber(T2) % 2, 1);

const node = (id, i = 0) => ({ id, name: id, level: i, prerequisites: [], outcome: 'Resolver', probe: { prompt: 'Explica ' + id, kind: 'explanation' } });
const rev = (id, due) => ({ id, due, step: 0, history: [] });
function goal(extra = {}) {
  const base = {
    id: 'g', profile_id: 'profile-test', goal: 'Pintura en polvo', nodes: [node('a'), node('b', 1), node('c', 2)], learner: {},
    reviews: [rev('a', T0 - 3 * DAY), rev('b', T0 - 1 * DAY), rev('c', T0 + 5 * DAY)],
    events: ['a', 'b', 'c'].map(id => ({ type: 'TEACHING_EXPOSURE', node_id: id, at: T0 - 4 * DAY })),
    coverage: ['a', 'b', 'c'].map(id => ({ id, name: id, status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] })),
    lessons: {}, session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
  };
  return { ...base, ...extra };
}
function attach(g) { p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1); p.setStoreForTests({ goals: [g], active: g.id }); return g; }
const kinds = plan => plan.map(b => b.kind);
const oneDue = () => goal({ reviews: [rev('a', T0 - 3 * DAY), rev('c', T0 + 5 * DAY)] });

(async () => {
  assert.equal(p.DAILY_VERSION, 'daily_session_v1');
  p.setClockForTests(() => T0);

  // Dos repasos vencidos: sin hueco de práctica (B). Mismo estado y fecha → mismo plan.
  let g = goal();
  const plan = p.buildDailyPlan(g, T0);
  assert.deepEqual(plan, p.buildDailyPlan(g, T0));
  assert.deepEqual(kinds(plan), ['review', 'review', 'learn']);
  assert.deepEqual(plan.map(b => b.node_id).slice(0, 2), ['a', 'b'], 'orden por fecha de vencimiento');
  assert.ok(plan.every(b => b.status === 'pending'));
  // Un repaso vencido en día par: hueco de práctica (error_hunt en d%3===0); en impar, no.
  assert.deepEqual(kinds(p.buildDailyPlan(oneDue(), T0)), ['review', 'mixed', 'learn']);
  assert.equal(p.buildDailyPlan(oneDue(), T0)[1].variant, 'error_hunt');
  assert.deepEqual(kinds(p.buildDailyPlan(oneDue(), T2)), ['review', 'learn'], 'día impar: sin hueco de práctica');
  assert.equal(p.buildDailyPlan(oneDue(), T1)[1].variant, 'discrimination');
  // Sin atraso en día par: hueco de práctica; sin atraso en impar: solo el avance.
  const sinAtraso = goal({ reviews: [rev('c', T0 + 5 * DAY)] });
  assert.deepEqual(kinds(p.buildDailyPlan(sinAtraso, T0)), ['mixed', 'learn']);
  assert.deepEqual(kinds(p.buildDailyPlan(sinAtraso, T2)), ['learn']);
  // Máximo 2 repasos; el resto se cuenta como repasos para otro día.
  const many = goal({ reviews: [rev('a', T0 - 3 * DAY), rev('b', T0 - 2 * DAY), rev('c', T0 - DAY)], nodes: [node('a'), node('b'), node('c')] });
  assert.equal(p.buildDailyPlan(many, T0).filter(b => b.kind === 'review').length, 2);
  p.ensureDaily(many, T0);
  assert.equal(many.daily.extra_due, 1, 'el repaso que sobra queda para otro día');
  assert.equal(many.daily.round, 1);

  // Tema sin enseñanza nunca aparece en mixed ni produce.
  const fresh = goal({ events: [], reviews: [] });
  assert.deepEqual(kinds(p.buildDailyPlan(fresh, T0)), ['learn']);

  // Reparación abierta → solo resume_repair, que termina al cerrarse la reparación.
  assert.deepEqual(kinds(p.buildDailyPlan(goal({ contextStack: [{ context_id: 'c1' }] }), T0)), ['resume_repair']);

  // Poca cuota → sin hueco de práctica; se conservan los repasos.
  assert.deepEqual(kinds(p.buildDailyPlan(g, T0, { lowQuota: true })), ['review', 'review', 'learn']);
  assert.deepEqual(kinds(p.buildDailyPlan(oneDue(), T0, { lowQuota: true })), ['review', 'learn']);
  assert.equal(p.dailyLowQuota({ daily_limit: 30, calls_today: 26 }), true);
  assert.equal(p.dailyLowQuota({ daily_limit: 30, calls_today: 25 }), false);
  assert.equal(p.dailyLowQuota(null), false);
  assert.equal(p.dailyLowQuota({}), false);

  // Construir o saltar el plan no cambia cobertura, verified() ni calendario.
  g = attach(goal());
  const before = JSON.stringify({ coverage: g.coverage, reviews: g.reviews, v: ['a', 'b', 'c'].map(id => p.verified(g, id)), evid: g.events.filter(e => e.type === 'EVIDENCE') });
  p.ensureDaily(g, T0);
  while (p.dailyCurrent(g)) p.dailySkip(g);
  assert.equal(JSON.stringify({ coverage: g.coverage, reviews: g.reviews, v: ['a', 'b', 'c'].map(id => p.verified(g, id)), evid: g.events.filter(e => e.type === 'EVIDENCE') }), before);
  assert.deepEqual(g.daily.plan.map(b => b.status), ['skipped', 'skipped', 'skipped']);

  // Cambio de fecha → plan nuevo; el anterior queda en el historial de eventos.
  g = attach(goal());
  assert.equal(p.ensureDaily(g, T0).date, p.dailyDate(T0), 'misma fecha: no se reconstruye');
  assert.equal(g.events.filter(e => e.type === 'SESSION_PLAN').length, 1);
  p.setClockForTests(() => T2);
  p.ensureDaily(g, T2);
  const plans = g.events.filter(e => e.type === 'SESSION_PLAN');
  assert.equal(plans.length, 2);
  assert.equal(plans[0].date, p.dailyDate(T0));
  assert.equal(plans[1].date, p.dailyDate(T2));
  assert.deepEqual(plans[0].plan, ['review', 'review', 'learn']);
  assert.equal(g.daily.index, 0);

  // Un repaso se marca hecho por derivación cuando su fecha se mueve; marcar un bloque avanza.
  p.setClockForTests(() => T0);
  g = attach(goal()); p.ensureDaily(g, T0);
  assert.equal(p.dailySync(g, T0), false);
  g.reviews.find(r => r.id === 'a').due = T0 + 2 * DAY;
  assert.equal(p.dailySync(g, T0), true);
  assert.equal(g.daily.plan[0].status, 'done');
  assert.equal(g.daily.index, 1);
  assert.equal(p.dailyMark(g, 'learn'), false, 'solo se marca el bloque actual');

  // Práctica mixta y de cálculo: un plan con su hueco (manual) y el bloque de avance.
  g = attach(goal());
  g.daily = { version: 'daily_session_v1', date: p.dailyDate(T0), plan: [{ kind: 'mixed', variant: 'error_hunt', status: 'pending' }, { kind: 'produce', node_id: 'a', status: 'pending' }, { kind: 'learn', status: 'pending' }], index: 0, low_quota: false, started_at: T0, round: 1, extra_due: 0 };
  g.mixed = { status: 'active', kind: 'error_hunt', id: 'm1', items: [], results: [], index: 0 };
  p.endMixed(g);
  assert.equal(g.daily.plan[0].status, 'pending', 'salir sin terminar la mixta no marca hecho');
  g.mixed = { status: 'done', kind: 'error_hunt', id: 'm1', items: [], results: [], index: 1 };
  p.endMixed(g);
  assert.equal(g.daily.plan[0].status, 'done');
  assert.equal(p.dailyCurrent(g).kind, 'produce');
  g.production = { status: 'active', node_id: 'a' };
  p.endProduction(g);
  assert.equal(p.dailyCurrent(g).kind, 'produce', 'salir sin responder no marca hecho');
  g.production = { status: 'done', node_id: 'a', result: { status: 'CORRECT' } };
  p.endProduction(g);
  assert.equal(p.dailyCurrent(g).kind, 'learn');

  // Bloque de aprendizaje (B): no basta una respuesta; termina con tres respuestas de aprendizaje del tema,
  // con una señal guardada (paso, cierre, «Dejar este tema») o al salir del tema.
  const learn = p.dailyCurrent(g); learn.started_at = T0 + 1000; learn.node_id = 'a';
  const evLearn = (ts) => ({ type: 'EVIDENCE', evidence_role: 'learning', node_id: 'a', result: 'CORRECT', status: 'CORRECT', timestamp: ts });
  assert.equal(p.dailySync(g, T0 + 5000), false);
  g.events.push(evLearn(T0 + 2000));
  assert.equal(p.dailySync(g, T0 + 5000), false, 'una respuesta de aprendizaje no termina el bloque');
  g.events.push(evLearn(T0 + 2500), evLearn(T0 + 3000));
  assert.equal(p.dailySync(g, T0 + 5000), true, 'tres respuestas del tema sí');
  assert.equal(p.dailyCurrent(g), null);
  const sum = p.dailySummary(g, T0 + 5000);
  assert.equal(sum.reviews_done, 0);
  assert.ok(sum.correct >= 1);
  // Otra ruta de fin: «Dejar este tema» (learn_end) termina sin respuestas nuevas.
  g = attach(goal()); g.daily = { version: 'daily_session_v1', date: p.dailyDate(T0), plan: [{ kind: 'learn', node_id: 'a', started_at: T0, status: 'pending' }], index: 0, round: 1, extra_due: 0 };
  assert.equal(p.dailyLearnEnd(g, 'left'), true);
  assert.equal(p.dailySync(g, T0), true);
  assert.equal(p.dailyCurrent(g), null);
  // Lote 2b5 1: terminar la lección por pasos NO cierra el bloque; la marca queda y la primera respuesta calificada después lo cierra.
  g = attach(goal()); g.daily = { version: 'daily_session_v1', date: p.dailyDate(T0), plan: [{ kind: 'learn', node_id: 'a', started_at: T0, status: 'pending' }], index: 0, round: 1, extra_due: 0 };
  g.events = g.events || [];
  assert.equal(p.dailyStepsDone(g, T0), true);
  assert.equal(p.dailySync(g, T0), false, 'terminar los pasos no debe cerrar el bloque de aprendizaje');
  g.events.push({ type: 'EVIDENCE', evidence_role: 'learning', node_id: 'a', timestamp: T0 + 1000, result: 'UNKNOWN' });
  assert.equal(p.dailySync(g, T0 + 2000), false, 'UNKNOWN no es una respuesta calificada');
  g.events.push({ type: 'EVIDENCE', evidence_role: 'learning', node_id: 'a', timestamp: T0 + 3000, result: 'CORRECT' });
  assert.equal(p.dailySync(g, T0 + 4000), true, 'la primera respuesta calificada después de los pasos cierra el bloque');
  assert.equal(p.dailyCurrent(g), null);

  // «Seguir otros 5 minutos»: otra ronda del mismo día, hasta 2 repasos vencidos y el avance (sin práctica extra).
  g = attach(goal({ reviews: [rev('a', T0 - 3 * DAY), rev('b', T0 - DAY), rev('c', T0 - 2 * DAY)], nodes: [node('a'), node('b'), node('c')] }));
  p.ensureDaily(g, T0);
  g.daily.plan.forEach(b => { b.status = 'done'; }); g.daily.index = g.daily.plan.length;
  const ronda = p.dailyMore(g, T0);
  assert.equal(ronda.round, 2);
  assert.deepEqual(kinds(ronda.plan), ['review', 'review', 'learn']);
  assert.equal(ronda.extra_due, 1);
  assert.equal(g.events.filter(e => e.type === 'SESSION_PLAN').at(-1).round, 2);

  // Interfaz: el panel lista los bloques, avisa de poca cuota y no escribe evidencia.
  const g2 = attach(goal()); p.ensureDaily(g2, T0, { lowQuota: true });
  const box = element(); p.dailyPanel(box, g2);
  const texts = box.children.map(c => c.textContent || '').join('\n');
  assert.match(texts, /Hoy queda poca cuota: solo repasos guardados y lectura/);
  assert.match(texts, /Repaso guardado/);
  assert.doesNotMatch(texts, /Práctica mixta/);
  assert.equal(box.children.some(c => c.textContent === 'Saltar bloque'), true);
  assert.equal(g2.events.filter(e => e.type === 'EVIDENCE').length, 0);
  assert.equal(p.dailyPanel(element(), goal()), false, 'sin plan de hoy no hay panel');

  console.log('OK daily_session');
})().catch(e => { console.error(e); process.exit(1); });
