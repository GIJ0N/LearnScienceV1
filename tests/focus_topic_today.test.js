// Lote 2d 8: elegir un tema a mano en Mi camino lo vuelve el bloque de aprendizaje de hoy: node_id y started_at nuevos,
// sin steps_done_at de un tema anterior. Solo cambia el bloque pendiente de hoy; sin sesión de hoy no toca nada.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async (route) => { if (route === '/api/reminders/get') return { ok: true, json: async () => ({ configured: false, has_link: false, settings: null }) }; return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; };
console.error = () => {};
const p = require('../app.js');
const at = new Date(2026, 11, 10, 12, 0).getTime();
p.setClockForTests(() => at);
const nodes = [
  { id: 'a', name: 'Espesor', outcome: 'Controlar el espesor', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } },
  { id: 'b', name: 'Limpieza', outcome: 'Limpiar la pieza', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } },
];
function goalWith(plan) {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {}, contextStack: [],
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 }, daily: plan ? { version: 'daily_session_v1', date: p.dailyDate(at), plan, index: 0, low_quota: false, started_at: at - 120000 } : undefined };
}
function attach(g) { p.setProfileForTests({ profile_id: 'profile-test', name: 'S', preferences: {} }, 1); p.setStoreForTests({ goals: [g], active: g.id, motivation: {} }); return g; }
// 1. Bloque de aprendizaje pendiente con un tema anterior (y pasos ya hechos): elegir otro tema lo cambia.
let g = attach(goalWith([{ kind: 'learn', node_id: 'a', started_at: at - 600000, steps_done_at: at - 500000, status: 'pending' }]));
p.focusTopic(g, 'b');
const b = g.daily.plan[0];
assert.equal(b.node_id, 'b', 'el bloque de hoy pasa al tema elegido');
assert.equal(b.started_at, at, 'el bloque empieza ahora');
assert.equal(b.steps_done_at, undefined, 'no conserva los pasos del tema anterior');
assert.equal(b.status, 'pending', 'sigue pendiente');
// 2. Sin sesión de hoy no se crea bloque.
g = attach(goalWith(undefined));
p.focusTopic(g, 'b');
assert.equal(g.daily, undefined, 'sin sesión de hoy no se crea nada');
console.log('focus_topic_today: OK');
