// lote 2b7 1: «Mañana» tiene una sola fuente (closeTomorrowText(closeTomorrow)). Con el mismo estado, Hoy cumplido y la
// pantalla de cierre muestran la misma línea, y Hoy cumplido no dice «Seguimos con X» encima de «Listo por hoy ✓».
// Sin llamadas al modelo: DOM simulado y fetch que falla si se llama.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], attrs: {}, style: {}, className: '', append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, remove() {}, classList: { toggle() {}, add() {}, remove() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, documentElement: { dataset: {} }, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
let modelCalls = 0;
global.fetch = async (route) => {
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  if (!['/api/reminders/get', '/api/profile/save'].includes(route)) modelCalls++;
  return { ok: false, json: async () => ({ error: 'sin ruta en la prueba: ' + route }) };
};
console.error = () => {};
const p = require('../app.js');
const DAY = 86400000;
const walk = (root, fn) => { fn(root); for (const c of (root && root.children) || []) walk(c, fn); };
const texts = root => { const out = []; walk(root, e => { if (e.textContent) out.push(String(e.textContent)); }); return out; };

const at = Date.now();
const nodes = [
  { id: 'a', name: 'Desengrase alcalino', outcome: 'Quitar aceites y polvo de la pieza', prerequisites: [], level: 0, kind: 'procedure', probe: { prompt: 'Sonda', reference: 'r', kind: 'explanation' } },
  { id: 'b', name: 'Fosfatado y enjuague', outcome: 'Explicar el fosfatado', prerequisites: ['a'], level: 1, kind: 'procedure', probe: { prompt: 'Sonda', reference: 'r', kind: 'explanation' } },
];
const goal = (extra = {}) => ({ id: 'g', profile_id: 'profile-test', goal: 'Pintar piezas', nodes, learner: {}, reviews: [],
  events: [{ type: 'EVIDENCE', node_id: 'a', attempt_id: 'x1', result: 'CORRECT', timestamp: at - 60000, evidence_role: 'learning', is_independent: true, help_used: 0 }],
  repairEpisodes: [], coverage: [], lessons: {}, placement: { status: 'done' }, areas: [],
  session: { mode: 'DIAGNOSTIC', node: 'a', stack: [], tries: 0, hints: 0 }, ...extra });
const dayDoneGoal = (extra = {}) => goal({ daily: { version: p.DAILY_VERSION, date: p.dailyDate(at), plan: [{ kind: 'learn', status: 'done' }], index: 1, round: 1, low_quota: false, started_at: at - 60000, extra_due: 0 }, ...extra });
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);

// 1. Mismo estado → mismo texto: la línea de «Mañana» sale de una sola función.
const g1 = goal({ reviews: [{ id: 'a', due: at + DAY, step: 2, history: [] }] });
const linea = p.closeTomorrowText(p.closeTomorrow(g1, at));
assert.equal(linea, 'Mañana: repasamos «Desengrase alcalino».');
const cierre = { children: [], append(...x) { this.children.push(...x); }, replaceChildren() {}, className: '' };
const sec = p.sessionCloseCard({ append: (...x) => cierre.children.push(...x) }, g1, at);
assert.ok(texts(sec).includes(linea), 'el cierre muestra la misma línea de «Mañana»: ' + texts(sec).join(' | '));

// 2. Hoy cumplido: muestra la misma línea y no dice «Seguimos con» encima de «Listo por hoy ✓».
roots.app.children = [];
p.setPageForTests('dashboard');
p.setStoreForTests({ goals: [dayDoneGoal({ reviews: [{ id: 'a', due: at + DAY, step: 2, history: [] }] })], active: 'g', motivation: {} });
p.dashboard();
const hoy = texts(roots.app);
assert.ok(hoy.includes('Listo por hoy ✓'), 'Hoy cumplido dice «Listo por hoy ✓»: ' + hoy.join(' | '));
assert.ok(hoy.includes(linea), 'Hoy cumplido usa la misma línea de «Mañana»: ' + hoy.join(' | '));
assert.ok(!hoy.some(t => /^Seguimos con /.test(t)), 'Hoy cumplido no dice «Seguimos con» ' + hoy.join(' | '));

// 3. Solo lectura: mostrar Hoy no llama al modelo.
assert.equal(modelCalls, 0, 'Hoy no llama al modelo');
console.log('hoy_manana.test.js OK');
