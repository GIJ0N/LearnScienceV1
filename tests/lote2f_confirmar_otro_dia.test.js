// Lote 2f 4: confirmar otro día. Solo confirma una respuesta independiente, sin ayuda, con evaluador determinista escrito,
// en otro día local y ≥8 h después de la última exposición (docs/evidence_policy_v1.md). Mismo día: no confirma.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
console.error = () => {};
global.fetch = async () => { throw Error('sin red en la prueba'); };
const p = require('../app.js');
const H = 3600000;
const D = new Date(2026, 11, 10, 9, 0).getTime();   // día D, 09:00: exposición al tema
const mismoDia = D + 9 * H;                           // mismo día, 18:00
const otroDia = new Date(2026, 11, 11, 10, 0).getTime(); // día D+1, 10:00 (más de 8 h)
const exposicion = { type: 'TEACHING_EXPOSURE', node_id: 'a', at: D, timestamp: D, policy_version: 'x' };
const respuesta = (at, extra = {}) => ({ type: 'EVIDENCE', node_id: 'a', attempt_id: 'r' + at, activity_id: 'act' + at, question: { prompt: 'Explica por qué el espesor cambia el curado ' + at }, observed_dimensions: ['application'], result: 'CORRECT', timestamp: at, phase: 'DELAYED', evidence_role: 'learning',
  is_independent: true, help_used: 0, evaluator_trust: 'deterministic', evaluator_version: 'local-production-v1', production_kind: 'numeric', ...extra });
const cobertura = (...evs) => ({ id: 'a', dimensions: [{ id: 'application', required: true, evidence: evs }] });

// a) Respuesta independiente, sin ayuda, de otro día y ≥8 h → confirma.
assert.equal(p.delayedConfirmed(cobertura(respuesta(otroDia)), [exposicion], {}), true, 'a: responder en otro día confirma');
// b) El mismo día no confirma.
assert.equal(p.delayedConfirmed(cobertura(respuesta(mismoDia)), [exposicion], {}), false, 'b: el mismo día no confirma');
// c) Con ayuda no confirma (cuenta como práctica).
assert.equal(p.delayedConfirmed(cobertura(respuesta(otroDia, { help_used: 1 })), [exposicion], {}), false, 'c: con ayuda no confirma');
// d) Sin evaluador determinista escrito no confirma.
assert.equal(p.delayedConfirmed(cobertura(respuesta(otroDia, { evaluator_trust: 'model' })), [exposicion], {}), false, 'd: sin evaluador determinista no confirma');
console.log('lote2f_confirmar_otro_dia: OK');
