// Lote 2d 1: FALLAR NO SALTA LA ENSEÑANZA. Mientras haya explicación abierta (teachingOpen), el plan de hoy no avanza:
// session() debe pintarla antes de cualquier bloque o cierre. Un objeto obsoleto (nodo borrado) se limpia y no bloquea.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async (route) => { if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; throw Error('Ruta inesperada ' + route); };
console.error = () => {};
const p = require('../app.js');
const at = Date.UTC(2026, 11, 10, 12);
p.setClockForTests(() => at);
const nodes = [
  { id: 'a', name: 'Espesor', outcome: 'Controlar el espesor', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } },
  { id: 'b', name: 'Limpieza', outcome: 'Limpiar la pieza', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } },
];
const DAY = 86400000;
function explanation(node, extra = {}) {
  return { node_id: node, phase: 'COMPREHENSION', rung: 1, status: 'failed', trigger: 'first_error', source_attempt_id: 'att-1',
    question: { prompt: '¿Qué mide el espesor?', reference: 'La capa', kind: 'explanation' }, question_prompt: '¿Qué mide el espesor?', ...extra };
}
function attach(plan, extra = {}, reviews = []) {
  const g = { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews, events: [], repairEpisodes: [], coverage: [], lessons: {}, contextStack: [],
    session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0 },
    daily: { version: 'daily_session_v1', date: p.dailyDate(at), plan, index: 0, low_quota: false, started_at: at - 120000 }, ...extra };
  p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
  p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
  return g;
}
function learning(node, ts, result = 'MISCONCEPTION') {
  return { type: 'EVIDENCE', evidence_role: 'learning', node_id: node, attempt_id: 'att-' + ts, activity_id: 'act-' + ts, timestamp: ts, result, phase: 'COMPREHENSION', help_used: 0 };
}

(async () => {
  // 1. Respuesta mal tras los pasos: la lección está casi cumplida (pasos hechos y una respuesta mal), la explicación queda abierta.
  let g = attach([{ kind: 'learn', node_id: 'a', started_at: at - 60000, steps_done_at: at - 30000, status: 'pending' }, { kind: 'review', node_id: 'b', status: 'pending' }]);
  g.events.push(learning('a', at - 10000));
  g.session.direct = explanation('a');
  await p.session();
  assert.equal(g.daily.plan[0].status, 'pending', 'tras una respuesta mal con explicación abierta el bloque de aprendizaje sigue pendiente');
  assert.equal(g.daily.index, 0, 'el plan no avanza mientras la explicación está abierta');
  assert.ok(g.session.direct, 'la explicación pendiente se conserva');

  // 2. Tercera respuesta mal sin pasos: tres respuestas de aprendizaje y explicación abierta.
  g = attach([{ kind: 'learn', node_id: 'a', started_at: at - 60000, status: 'pending' }, { kind: 'review', node_id: 'b', status: 'pending' }]);
  g.events.push(learning('a', at - 30000), learning('a', at - 20000), learning('a', at - 10000));
  g.session.direct = explanation('a');
  await p.session();
  assert.equal(g.daily.plan[0].status, 'pending', 'tercera respuesta mal: la explicación va antes del siguiente bloque');
  assert.equal(g.daily.index, 0);

  // 3. Fallo de prerrequisito: la explicación de «Primero conviene» sigue abierta y el bloque no avanza.
  g = attach([{ kind: 'learn', node_id: 'a', started_at: at - 60000, status: 'pending' }, { kind: 'review', node_id: 'b', status: 'pending' }]);
  g.events.push(learning('a', at - 10000), learning('a', at - 5000));
  g.session.direct = explanation('a', { status: 'prereq', dep: 'b', rung: 3 });
  await p.session();
  assert.equal(g.daily.index, 0, 'un fallo de prerrequisito no deja pasar el plan');
  assert.equal(g.daily.plan[0].status, 'pending');

  // 4. Primer repaso fallado con otro vencido detrás: el repaso ya no sale vencido, pero su explicación está abierta.
  const reviews = [
    { id: 'a', due: at + DAY, deferrals: [], answered_at: at - 5000, interval_days: 1 },
    { id: 'b', due: at - 1000, deferrals: [], interval_days: 1 },
  ];
  g = attach([{ kind: 'review', node_id: 'a', status: 'pending' }, { kind: 'review', node_id: 'b', status: 'pending' }], {}, reviews);
  g.events.push({ type: 'EVIDENCE', evidence_role: 'review', node_id: 'a', attempt_id: 'att-r', activity_id: 'act-r', timestamp: at - 5000, result: 'MISCONCEPTION', phase: 'REVIEW', help_used: 0 });
  g.session.mode = 'REVIEW';
  g.session.direct = explanation('a', { phase: 'REVIEW' });
  await p.session();
  assert.equal(g.daily.plan[0].status, 'pending', 'el repaso fallado no se marca hecho mientras se explica');
  assert.equal(g.daily.index, 0, 'el repaso vencido detrás no adelanta el plan');

  // 5. Objeto obsoleto: una explicación de un nodo que ya no existe no bloquea el plan; se limpia y el bloque avanza.
  g = attach([{ kind: 'learn', node_id: 'a', started_at: at - 60000, steps_done_at: at - 30000, status: 'pending' }, { kind: 'review', node_id: 'b', status: 'pending' }]);
  g.events.push(learning('a', at - 10000));
  g.session.direct = explanation('nodo-borrado');
  await p.session();
  assert.equal(g.session.direct, null, 'la explicación de un nodo borrado se limpia');
  assert.equal(g.daily.plan[0].status, 'done', 'un objeto obsoleto no bloquea el plan');

  console.log('teaching_before_plan: OK');
})().catch(error => { process.stderr.write(String(error && error.stack || error) + "\n"); process.exit(1); });
