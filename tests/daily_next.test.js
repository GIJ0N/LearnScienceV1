// Lote 2b2 A: un solo destino al terminar una actividad de la sesión de hoy (dailyTurn → dailyNext → session_close).
// Solo cambia la navegación: no escribe evidencia, no cambia cobertura ni calendario.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async (route) => { if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; throw Error('Ruta inesperada ' + route); };
console.error = () => {};
const p = require('../app.js');
const DAY = 86400000;
const at = Date.UTC(2026, 11, 10, 12);
p.setClockForTests(() => at);
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } }];
function goalWith(plan, extra = {}) {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {}, contextStack: [],
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
    daily: { version: 'daily_session_v1', date: p.dailyDate(at), plan, index: 0, low_quota: false, started_at: at }, ...extra };
}
function attach(g) { p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1); p.setStoreForTests({ goals: [g], active: g.id, motivation: {} }); return g; }

// 1. El bloque en curso quedó hecho y no queda nada: va al cierre de sesión, sin volver a la actividad.
let g = attach(goalWith([{ kind: 'review', node_id: 'a', status: 'pending' }]));
let fallbacks = 0;
assert.equal(p.dailyTurn(g, () => { fallbacks += 1; }), true);
assert.equal(fallbacks, 0, 'con el bloque hecho no debe volver a la actividad');
assert.equal(p.getPageForTests(), 'session_close', 'el plan terminado lleva a la pantalla de cierre');
assert.equal(g.daily.plan[0].status, 'done');

// 2. El bloque sigue pendiente: la actividad continúa como antes (fallback), sin cambiar de página.
g = attach(goalWith([{ kind: 'mixed', variant: 'discrimination', status: 'pending' }]));
p.setPageForTests('session');
fallbacks = 0;
p.dailyTurn(g, () => { fallbacks += 1; });
assert.equal(fallbacks, 1, 'con el bloque pendiente la actividad sigue');
assert.equal(p.getPageForTests(), 'session');

// 3. Un bloque que ya no puede ejecutarse se salta y el plan llega al cierre.
g = attach(goalWith([{ kind: 'mixed', variant: 'discrimination', status: 'pending' }]));
p.dailyNext(g, at);
assert.equal(g.daily.plan[0].status, 'skipped', 'el bloque no disponible se salta');
assert.equal(p.getPageForTests(), 'session_close');

// 4. Sin sesión de hoy, el destino es el de siempre.
g = attach(goalWith(null, { daily: undefined }));
let usado = 0;
p.dailyTurn(g, () => { usado += 1; });
assert.equal(usado, 1, 'sin sesión de hoy se usa el destino anterior');
console.log('daily_next: OK');
