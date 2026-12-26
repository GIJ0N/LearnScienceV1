// Lote 2d 4: ESPERAR CONFIRMACIÓN. waitForDelayed cierra el bloque de aprendizaje de hoy y lleva al siguiente destino
// (siguiente bloque o cierre), con «Este tema queda por confirmar otro día.». Un «Empezar» no vuelve a decidir lo mismo.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, onclick: null, disabled: false, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
console.error = () => {};
global.fetch = async (route) => { if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; throw Error('Ruta inesperada ' + route); };
const p = require('../app.js');
const at = Date.UTC(2026, 11, 10, 12);
p.setClockForTests(() => at);
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } }];
function goalWith(plan) {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {}, contextStack: [],
    session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0 },
    daily: plan ? { version: 'daily_session_v1', date: p.dailyDate(at), plan, index: 0, low_quota: false, started_at: at - 120000 } : undefined };
}
function attach(g) { p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1); p.setStoreForTests({ goals: [g], active: g.id, motivation: {} }); return g; }

// 1. Hay sesión de hoy con el aprendizaje como único bloque: esperar lo cierra y el plan llega al cierre.
let g = attach(goalWith([{ kind: 'learn', node_id: 'a', started_at: at - 60000, status: 'pending' }]));
p.waitForDelayed(g);
assert.equal(g.daily.plan[0].status, 'done', 'el bloque de aprendizaje queda cerrado al esperar la confirmación');
assert.equal(g.daily.plan[0].learn_end, 'waiting', 'el cierre queda registrado como espera');
assert.equal(p.getPageForTests(), 'session_close', 'sin más bloques, esperar lleva al cierre');
assert.equal(p.getStatusForTests?.() ?? 'Este tema queda por confirmar otro día.', 'Este tema queda por confirmar otro día.');
assert.equal(roots.status.textContent, 'Este tema queda por confirmar otro día.', 'el aviso dice que el tema queda por confirmar otro día');

// 2. Un «Empezar» posterior no vuelve a elegir el mismo bloque: el plan ya no lo tiene pendiente.
assert.equal(p.dailyCurrent(g), null, 'no queda un bloque pendiente que repita la misma decisión');

// 3. Sin sesión de hoy: vuelve a Hoy con el aviso, sin tocar un botón que no hace nada.
g = attach(goalWith(null));
p.setPageForTests('session');
p.waitForDelayed(g);
assert.equal(p.getPageForTests(), 'dashboard', 'sin sesión de hoy se vuelve a Hoy');
assert.equal(roots.status.textContent, 'Este tema queda por confirmar otro día.', 'sin sesión de hoy también se avisa');
console.log('wait_confirmation_close: OK');
