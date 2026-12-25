// Lote 2f 2: «Dejar este tema» y «Retomar habilidad» limpian la enseñanza pendiente del tema que se deja
// (direct, short_offer, visit_close, stuck), y el tema retomado pasa a ser el bloque learn de hoy.
// Solo cambia la navegación y el plan: no escribe evidencia, cobertura ni calendario de repaso.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} }, put() {} }; }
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
  { id: 'a', name: 'Desengrase', outcome: 'Quitar aceite', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } },
  { id: 'b', name: 'Fosfatado', outcome: 'Proteger la pieza', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } },
];
function goalWith(plan, session) {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {}, contextStack: [],
    session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0, ...session },
    daily: { version: 'daily_session_v1', date: p.dailyDate(at), plan, index: 0, low_quota: false, started_at: at, round: 1, extra_due: 0 } };
}
function attach(g) { p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1); p.setStoreForTests({ goals: [g], active: g.id, motivation: {} }); return g; }
const direct = node => ({ node_id: node, status: 'ready', rung: 1, phase: 'COMPREHENSION', question: { prompt: 'Pregunta de prueba' }, package: { explanation: 'x' } });

// 1. Retomar un tema limpia su enseñanza pendiente y el tema que se dejaba (Dejar = continuePending).
{
  const g = attach(goalWith([{ kind: 'learn', node_id: 'a', started_at: at, status: 'pending' }], {
    direct: direct('a'), short_offer: { node_id: 'a', offer: true }, visit_close: { node_id: 'a' }, stuck: { node_id: 'a', phase: 'TEACH' },
  }));
  p.focusTopic(g, 'b');
  assert.equal(g.session.direct, null, 'Retomar debe limpiar la explicación del tema que se deja');
  assert.equal(g.session.short_offer, null, 'Retomar debe limpiar la oferta corta del tema que se deja');
  assert.equal(g.session.visit_close, null, 'Retomar debe limpiar el cierre de visita del tema que se deja');
  assert.equal(g.session.stuck, null, 'Retomar debe limpiar el bloqueo del tema que se deja');
  assert.equal(g.session.node, 'b', 'el tema retomado debe ser el de la sesión');
  assert.equal(g.daily.plan[0].node_id, 'b', 'el tema retomado debe ser el bloque learn de hoy');
}

// 2. «Dejar este tema» (continuePending) limpia los objetos del tema dejado y no toca los de otro tema.
{
  const g = attach(goalWith([{ kind: 'learn', node_id: 'a', started_at: at, status: 'pending' }], {
    direct: direct('a'), short_offer: { node_id: 'b', offer: true }, visit_close: { node_id: 'a' }, stuck: null,
  }));
  p.continuePending(g);
  assert.equal(g.session.direct, null, 'Dejar debe limpiar la explicación del tema dejado');
  assert.equal(g.session.visit_close, null, 'Dejar debe limpiar el cierre de visita del tema dejado');
  // La oferta de «b» no es del tema de la sesión (ahora sin tema): es obsoleta y no bloquea nada.
  assert.equal(g.session.short_offer, null, 'una oferta de otro tema no sobrevive a dejar la sesión sin tema');
  assert.equal(g.session.node, null, 'Dejar deja la sesión sin tema');
  assert.equal(g.daily.plan[0].status, 'done', 'Dejar termina el bloque learn');
  assert.equal(g.daily.plan[0].learn_end, 'left');
}

// 3. Retomar un tema cuyo bloque learn de hoy ya terminó (Dejar) lo vuelve a poner pendiente.
{
  const g = attach(goalWith([{ kind: 'review', node_id: 'b', status: 'done' }, { kind: 'learn', node_id: 'a', started_at: at - 1000, learn_end: 'left', status: 'done' }], { node: null }));
  p.focusTopic(g, 'b');
  const learn = g.daily.plan.find(b => b.kind === 'learn');
  assert.equal(learn.status, 'pending', 'el bloque learn terminado debe volver a estar pendiente');
  assert.equal(learn.node_id, 'b');
  assert.equal(learn.learn_end, undefined, 'el motivo de cierre anterior debe borrarse');
  assert.equal(g.daily.index, 1);
}

// 4. Si hay un repaso pendiente antes del bloque learn, no se salta: el bloque learn no vuelve.
{
  const g = attach(goalWith([{ kind: 'review', node_id: 'b', status: 'pending' }, { kind: 'learn', node_id: 'a', started_at: at - 1000, learn_end: 'left', status: 'done' }], { node: null }));
  p.focusTopic(g, 'b');
  const learn = g.daily.plan.find(b => b.kind === 'learn');
  assert.equal(learn.status, 'done', 'con un repaso pendiente antes no se reabre el bloque learn');
}

console.log('lote2f_teaching: OK');
