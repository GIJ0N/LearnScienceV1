// Lote 6, punto 14 (decisión de producto): el bloque «Siguiente paso de la ruta» de Hoy.
// Regla: si hoy un repaso falló y hubo que enseñarlo, el bloque termina con la PRIMERA respuesta calificada desde que empezó;
// si no hubo enseñanza, siguen siendo tres. UNKNOWN nunca cuenta. Las respuestas anteriores al bloque no cuentan.
// No escribe evidencia nueva ni cambia repasos, cobertura ni calendario: solo decide cuándo el bloque de hoy avanza.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, addEventListener() {}, setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async route => {
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  throw Error('Ruta inesperada ' + route);
};
console.error = () => {};
const p = require('../app.js');
const DAY = 86400000;
const T = Date.UTC(2026, 10, 10, 12);
const node = (id, i = 0) => ({ id, name: id, level: i, prerequisites: [], outcome: 'Resolver', probe: { prompt: 'Explica ' + id, kind: 'explanation' } });

// Hoy: un repaso de «a» (ya hecho) y el bloque de aprendizaje de «b» que empezó en T. `failedReview` marca si el repaso de hoy falló.
function dia({ failedReview, before = 0 }) {
  const reviews = [{ id: 'a', due: T + DAY, step: 0, history: failedReview ? [{ at: T + 500, pass: false }] : [] }];
  const daily = { version: 'daily_session_v1', date: p.dailyDate(T), started_at: T, index: 1, round: 1, extra_due: 0, low_quota: false,
    plan: [{ kind: 'review', node_id: 'a', status: 'done' }, { kind: 'learn', node_id: 'b', status: 'pending', started_at: T }] };
  const events = [];
  // Respuestas de aprendizaje de «b» anteriores al bloque (otro día o antes de empezar): no cuentan para este bloque.
  for (let i = 0; i < before; i++) events.push({ type: 'EVIDENCE', evidence_role: 'learning', node_id: 'b', attempt_id: 'old-' + i, timestamp: T - DAY - i, result: 'CORRECT' });
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura en polvo', nodes: [node('a'), node('b', 1)], learner: {}, reviews, events, daily,
    coverage: [], lessons: {}, session: { mode: 'TEACH', node: 'b', stack: [], tries: 0, hints: 0 } };
}
function answer(g, n, result = 'CORRECT') {
  for (let i = 0; i < n; i++) g.events.push({ type: 'EVIDENCE', evidence_role: 'learning', node_id: 'b', attempt_id: 'now-' + g.events.length, timestamp: T + 1000 + i, result });
  return g;
}
function attach(g) { p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1); p.setStoreForTests({ goals: [g], active: g.id }); return g; }
function blockEnded(g) { p.setClockForTests(T + 5000); p.dailySync(g, T + 5000); return g.daily.plan[1].status === 'done'; }

(async () => {
  // (a) Repaso fallado hoy: una respuesta calificada basta, con tema fresco o con respuestas anteriores del mismo tema.
  for (const before of [0, 2]) {
    let g = attach(answer(dia({ failedReview: true, before }), 0));
    assert.equal(blockEnded(g), false, 'sin respuesta todavía, el bloque sigue (antes=' + before + ')');
    g = attach(answer(dia({ failedReview: true, before }), 1));
    assert.equal(blockEnded(g), true, 'tras repaso fallado, la primera respuesta cierra el bloque (antes=' + before + ')');
  }
  // UNKNOWN no cuenta aunque haya tema enseñado.
  g = attach(answer(dia({ failedReview: true }), 1, 'UNKNOWN'));
  assert.equal(blockEnded(g), false, 'UNKNOWN no cierra el bloque');
  // (b) Sin fallo de repaso hoy: siguen siendo tres respuestas.
  g = attach(answer(dia({ failedReview: false }), 1));
  assert.equal(blockEnded(g), false, 'sin enseñanza previa, una respuesta no cierra el bloque');
  g = attach(answer(dia({ failedReview: false }), 3));
  assert.equal(blockEnded(g), true, 'sin enseñanza previa, tres respuestas cierran el bloque');
  console.log('learn_block_v1: OK (primera respuesta tras repaso fallado; tres sin enseñanza; UNKNOWN no cuenta)');
})().catch(e => { process.stderr.write('learn_block_v1 FALLO: ' + e.message + '\n'); process.exit(1); });
