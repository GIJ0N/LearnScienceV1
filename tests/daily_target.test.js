// Lote 2b2 E: la meta de respuestas (5/10/20) es opcional. Perfil nuevo: apagada. Quien ya la cambió: conservada.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, addEventListener() {}, setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
global.document = { getElementById: () => element(), createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.fetch = async () => { throw Error('sin red'); };
console.error = () => {};
const p = require('../app.js');
assert.equal(p.dailyTargetOn({ motivation: undefined }), false, 'perfil nuevo: apagada');
assert.equal(p.dailyTargetOn({ motivation: { version: 'x', target: 10 } }), false, 'el valor por defecto no enciende la meta');
assert.equal(p.dailyTargetOn({ motivation: { target: 20 } }), true, 'quien ya cambió la meta la conserva');
assert.equal(p.dailyTargetOn({ motivation: { target: 20, target_on: false } }), false, 'una marca explícita manda');
assert.equal(p.dailyTargetOn({ motivation: { target: 5, target_on: true } }), true);
// Sin meta encendida no se dibuja el panel de la meta.
const box = element(); p.dailyGoalPanel(box);
assert.equal(box.children.length, 0, 'sin meta encendida no hay panel «Meta de hoy cumplida»');
console.log('daily_target: OK');
