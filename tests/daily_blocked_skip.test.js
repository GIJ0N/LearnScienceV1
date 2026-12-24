// lote 1b2 (R4): un bloque del plan diario que no puede ejecutarse no deja Hoy atascado: se salta y sigue con el siguiente.
// Una práctica abierta sí se continúa en la sesión (no se salta). Sin llamadas al modelo ni escritura de evidencia.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, addEventListener() {}, setAttribute() {}, classList: { add() {}, remove() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async (route) => {
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  return { ok: false, json: async () => ({ error: 'sin ruta en la prueba: ' + route }) };
};
console.error = () => {};
const p = require('../app.js');
const DAY = 86400000;
const T0 = Date.UTC(2026, 10, 10, 12);
const node = (id, i = 0) => ({ id, name: id, level: i, prerequisites: [], outcome: 'Resolver', probe: { prompt: 'Explica ' + id, kind: 'explanation' } });
function goal(extra = {}) {
  return {
    id: 'g', profile_id: 'profile-test', goal: 'Pintura en polvo', nodes: [node('a'), node('b', 1), node('c', 2)], learner: {},
    reviews: [], events: [], lessons: {}, placement: { status: 'done' },
    coverage: ['a', 'b', 'c'].map(id => ({ id, name: id, status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] })),
    session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0 }, ...extra,
  };
}
const setup = g => { p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1); p.setStoreForTests({ goals: [g], active: g.id }); };

// 1. Un bloque «discriminación» sin temas disponibles (práctica ya terminada sin cerrar) se salta; el siguiente bloque (aprender) corre.
{
  const g = goal({ mixed: { status: 'done', kind: 'discrimination', items: [], results: [], index: 0 } });
  g.daily = { version: 'daily_session_v1', date: p.dailyDate(Date.now()), plan: [{ kind: 'mixed', variant: 'discrimination', status: 'pending' }, { kind: 'learn', status: 'pending' }], index: 0, started_at: T0 };
  setup(g);
  p.hoyStart(g);
  assert.equal(g.daily.plan[0].status, 'skipped', 'el bloque imposible debe quedar saltado');
  // «Aprender» se abre (queda marcado como empezado) y no se marca como hecho hasta que hay evidencia de aprendizaje.
  assert.ok(g.daily.plan[1].started_at, 'el bloque siguiente (aprender) debe ejecutarse');
  assert.equal(g.daily.plan[1].status, 'pending');
}

// 2. Una práctica en curso (no terminada) no se salta: Hoy lleva a la sesión donde se continúa.
{
  const g = goal({ mixed: { status: 'active', kind: 'discrimination', items: [], results: [], index: 0 } });
  g.daily = { version: 'daily_session_v1', date: p.dailyDate(Date.now()), plan: [{ kind: 'mixed', variant: 'discrimination', status: 'pending' }, { kind: 'learn', status: 'pending' }], index: 0, started_at: T0 };
  setup(g);
  assert.equal(p.hoyBlockedByPractice(g), true);
  p.hoyStart(g);
  assert.equal(g.daily.plan[0].status, 'pending', 'la práctica en curso no debe saltarse');
}
console.log('daily_blocked_skip.test.js: OK');
