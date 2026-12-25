// Lote 2b4 2: un repaso sin fecha de origen que viene del diagnóstico no inventa fecha; cambia solo el texto para la persona.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {} }; }
global.document = { getElementById: () => element(), createElement: element };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.fetch = async () => ({ ok: false, json: async () => ({}) });
const p = require('../app.js');
const due = Date.now() + 86400000;
const origen = { id: 'a', due, step: 0, history: [], origin_at: null, last_exposure_at: null };
const snapshot = JSON.stringify(origen);
assert.equal(p.temporalText(origen), 'No se puede calcular el repaso: falta una fecha de origen válida.', 'sin diagnóstico el texto de falta de fecha sigue igual');
assert.equal(p.temporalText(origen, { placed: true }), 'Lo ubicó el diagnóstico; ahora comprobamos si lo recuerdas.', 'con repaso del diagnóstico el texto dice qué pasó');
assert.equal(JSON.stringify(origen), snapshot, 'no se inventa origin_at ni se toca la revisión');
const conOrigen = { ...origen, origin_at: Date.now() - 3600000 };
assert.match(p.temporalText(conOrigen, { placed: true }), /^Repaso programado · /, 'con fecha de origen no cambia el texto');
console.log('placement_review_text: OK');
