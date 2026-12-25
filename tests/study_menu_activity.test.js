// Lote 2d 3: el «⋯» describe la actividad que se ve. En práctica variada, cálculo, reto, Beto y diagnóstico no hay
// «Dejar este tema» (hay «Salir de la práctica»), y «Esto está mal» reporta esa actividad, no la lección de la sesión.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, onclick: null, disabled: false, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
console.error = () => {};
const sent = [];
global.fetch = async (route, init) => {
  if (route === '/api/content/report') { sent.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ saved: true }) }; }
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  throw Error('Ruta inesperada ' + route);
};
const p = require('../app.js');
const at = Date.UTC(2026, 11, 10, 12);
p.setClockForTests(() => at);
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } }];
const goal = { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: { a: { explanation: 'La lección de la sesión.' } }, contextStack: [],
  session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0 }, daily: undefined };
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
p.setStoreForTests({ goals: [goal], active: goal.id, motivation: {} });
const labels = el => (el.type === 'button' ? [el.textContent] : []).concat((el.children || []).flatMap(labels));
const buttons = el => (el.type === 'button' ? [el] : []).concat((el.children || []).flatMap(buttons));
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
// 1. Actividad de aprendizaje: sigue ofreciendo «Dejar este tema por ahora».
let menu = p.studyMenu(goal, { node_id: 'a', kind: 'learn', excerpt: 'x' });
assert.ok(labels(menu).includes('Dejar este tema por ahora'), 'una lección sí ofrece «Dejar este tema por ahora»');
assert.ok(!labels(menu).includes('Salir de la práctica'));

// 2. Práctica variada, cálculo, reto, Beto y diagnóstico: nada de «Dejar este tema»; sí «Salir de la práctica».
for (const kind of ['mixed', 'produce', 'challenge', 'beto', 'diagnostic']) {
  menu = p.studyMenu(goal, { node_id: 'a', kind, excerpt: 'Pregunta visible' });
  assert.ok(!labels(menu).includes('Dejar este tema por ahora'), kind + ': no debe ofrecer «Dejar este tema»');
  assert.ok(labels(menu).includes('Salir de la práctica'), kind + ': debe ofrecer «Salir de la práctica»');
}

// 3. «Esto está mal» reporta la actividad que se ve (su tipo y su texto), no la lección de la sesión.
menu = p.studyMenu(goal, { node_id: 'a', kind: 'mixed', excerpt: 'Pregunta de práctica visible' });
const reportar = buttons(menu).find(b => b.textContent === 'Esto está mal');
assert.ok(reportar, 'hay «Esto está mal»');
await reportar.onclick();
const enviar = buttons(menu).find(b => b.textContent === 'Enviar reporte');
assert.ok(enviar, 'aparece «Enviar reporte»');
await enviar.onclick();
await wait(20);
assert.equal(sent.length, 1, 'el reporte se envía una vez');
assert.equal(sent[0].kind, 'question', 'práctica: el reporte es de pregunta');
assert.equal(sent[0].excerpt, 'Pregunta de práctica visible', 'práctica: el texto es el de la actividad visible');

// 4. Lección: reporta lección con su texto.
sent.length = 0;
menu = p.studyMenu(goal, { node_id: 'a', kind: 'learn', excerpt: 'Lección visible' });
await buttons(menu).find(b => b.textContent === 'Esto está mal').onclick();
await buttons(menu).find(b => b.textContent === 'Enviar reporte').onclick();
await wait(20);
assert.equal(sent[0].kind, 'lesson');
assert.equal(sent[0].excerpt, 'Lección visible');
console.log('study_menu_activity: OK');
})().catch(error => { process.stderr.write(String(error && error.stack || error) + '\n'); process.exit(1); });
