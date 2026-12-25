// Lote 2f 11: si «Trabajarlo a fondo» no se puede preparar, la pantalla de reparación pendiente ofrece «Seguir con la sesión».
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
console.error = () => {};
global.fetch = async (route) => { if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; if (route === '/api/reminders/get') return { ok: true, json: async () => ({ configured: false, has_link: false, settings: null }) }; throw Error('Ruta inesperada ' + route); };
const p = require('../app.js');
const texts = el => (el.textContent ? [el.textContent] : []).concat((el.children || []).flatMap(texts));
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
const goal = { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes: [{ id: 'a', name: 'Espesor', outcome: 'Controlar', prerequisites: [], level: 0 }], learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {},
  session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0 },
  pending_repair_diagnosis: { status: 'ERROR', error: 'Sin respuesta del modelo', persistence_confirmed: true, request: {} } };
const box = element('section');
p.pendingRepairDiagnosisPanel(box, goal);
const t = texts(box);
assert.ok(t.includes('Reintentar diagnóstico'), 'base: sigue ofreciendo reintentar');
assert.ok(t.includes('Seguir con la sesión'), 'a: si no se puede preparar, se ofrece «Seguir con la sesión»');
console.log('lote2f_trabajar_fondo: OK');
