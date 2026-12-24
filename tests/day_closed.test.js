// day_closed_v1 (cliente): cerrar una sesión cuenta el día para la racha, sin cambiar los días ya ganados.
// Un día con tres o más respuestas sigue contando igual; cerrar la sesión solo suma días.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {} }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const p = require('../app.js');
global.fetch = async (route) => { if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; throw Error('Ruta inesperada ' + route); };
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
const DAY = 86400000;
// Hoy a las 12:00 (hora local) para evitar cambios de día al sumar horas.
const base = new Date(); base.setHours(12, 0, 0, 0); const hoy = base.getTime();
const dia = n => hoy - n * DAY;
function answers(n, ts) { return Array.from({ length: n }, (_, i) => ({ type: 'FADED_STEP', node_id: 'a', item_id: 'i' + ts + '-' + i, attempt_id: 'x' + ts + '-' + i, result: 'CORRECT', timestamp: ts + i })); }
// Tres días seguidos con tres respuestas cada uno (racha ya ganada) y un día anterior sin nada.
const events = [...answers(3, dia(3)), ...answers(3, dia(2)), ...answers(3, dia(1))];
const store = { goals: [{ id: 'g', events, nodes: [], reviews: [] }], active: 'g', motivation: {} };
p.setStoreForTests(store);
const antes = p.streak(store, hoy, 10);
assert.equal(antes.current, 3, 'la racha ganada con respuestas sigue igual');
// Cerrar una sesión hoy con 0 respuestas (o con una) suma el día: la racha crece y no se pierde.
p.markSessionClosed(hoy);
const despues = p.streak(store, hoy, 10);
assert.ok(despues.current >= antes.current, 'cerrar una sesión nunca reduce la racha');
assert.equal(despues.week.at(-1), true, 'hoy aparece como día cumplido tras cerrar la sesión');
// Los días ya contados no cambian: los mismos tres días siguen contando.
assert.deepEqual(despues.week.slice(-4, -1), antes.week.slice(-4, -1), 'los días previos no cambian');
// Cerrar dos veces el mismo día no duplica nada.
assert.equal(p.markSessionClosed(hoy), false, 'cerrar otra vez el mismo día no hace nada');
// Sin cierre, el día de hoy no cuenta (una respuesta no basta).
const solo = { goals: [{ id: 'g', events: answers(1, dia(0)), nodes: [], reviews: [] }], active: 'g', motivation: {} };
p.setStoreForTests(solo);
assert.equal(p.streak(solo, hoy, 10).week.at(-1), false, 'una respuesta no cumple el día sin cerrar sesión');
console.log('day_closed: OK');
