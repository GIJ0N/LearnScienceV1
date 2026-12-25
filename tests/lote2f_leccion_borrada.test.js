// Lote 2f 13 (hallazgo del recorrido, semillas 3 y 4): «Corregir evaluación» con la lección ya borrada (p. ej. tras «Volver a
// aprender esta habilidad») lanzaba «Cannot read properties of undefined (reading 'independent')». Debe pasar sin excepción.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
console.error = () => {};
global.fetch = async () => { throw Error('sin red en la prueba'); };
const p = require('../app.js');
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
const goal = { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes: [{ id: 'a', name: 'Espesor', outcome: 'Controlar', prerequisites: [], level: 0 }], learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {},
  session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0 } };
// a) Sin lección guardada, la pregunta original no existe: se devuelve vacía, no se lanza.
assert.doesNotThrow(() => p.originalQuestion(goal, 'a', 'INDEPENDENT'), 'a: sin lección, originalQuestion no lanza');
// b) Abrir una intervención sin lección no lanza excepción.
assert.doesNotThrow(() => p.openIntervention(goal, 'a', 'INDEPENDENT', 'respuesta', { status: 'PARTIAL' }, { attempt_id: 't1', result: 'PARTIAL', timestamp: Date.now() }), 'b: intervención sin lección no lanza');
console.log('lote2f_leccion_borrada: OK');
