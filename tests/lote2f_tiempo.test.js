// Lote 2f 12: «499519 h desde la última exposición». Causa: finitePastTimestamp devuelve un booleano; temporalText lo usaba
// como marca de tiempo (true = 1 ms desde 1970). Ahora usa la fecha real y, desde 48 h, muestra días.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
console.error = () => {};
global.fetch = async (route) => { if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; if (route === '/api/reminders/get') return { ok: true, json: async () => ({ configured: false, has_link: false, settings: null }) }; throw Error('Ruta inesperada ' + route); };
const p = require('../app.js');
const H = 3600000, DAY = 24 * H;
const at = new Date(2026, 11, 25, 7, 0).getTime();
p.setClockForTests(() => at);
const due = at + DAY;

// a) Origen hace 10 h, sin exposición posterior: horas, con la fecha real (no 499519 h).
{
  const t = p.temporalText({ origin_at: at - 10 * H, last_exposure_at: null, due });
  assert.ok(t.includes('10 h desde el intento de origen'), 'a: horas exactas desde el origen: ' + t);
  assert.ok(!/499/.test(t), 'a: nunca 499519 h');
}
// b) Desde 48 h se muestran días.
{
  const t = p.temporalText({ origin_at: at - 50 * H, last_exposure_at: null, due });
  assert.ok(t.includes('2 días desde el intento de origen'), 'b: a partir de 48 h, días: ' + t);
  assert.ok(!/\d+ h desde/.test(t), 'b: sin horas desde 48 h');
}
// c) Origen hace 5 días y última exposición hace 3 días: los dos tramos en días.
{
  const t = p.temporalText({ origin_at: at - 5 * DAY, last_exposure_at: at - 3 * DAY, due });
  assert.ok(t.includes('5 días desde el intento de origen') && t.includes('3 días desde la última exposición conocida'), 'c: ' + t);
}
p.setClockForTests(() => Date.now());
console.log('lote2f_tiempo: OK');
