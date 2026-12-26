// Lote 2d 10: «Empezar» no ejecuta dos veces con dos toques seguidos y nunca ejecuta el plan de otro día.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, onclick: null, disabled: false, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, className: '' }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
console.error = () => {};
global.fetch = async () => { throw Error('La prueba no permite red.'); };
const p = require('../app.js');
const DAY = 86400000;
const at = Date.UTC(2026, 11, 10, 12);
p.setClockForTests(() => at);
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } }];
const freshGoal = date => ({ id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {}, contextStack: [],
  session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0 },
  daily: { version: p.DAILY_VERSION, date, index: 0, plan: [{ kind: 'learn', node_id: 'a', status: 'pending', planned_for: date }] } });
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
const walk = el => [el].concat((el.children || []).flatMap(walk));
const startButton = box => walk(box).find(n => n.type === 'button' && /^Empezar: /.test(n.textContent));

// 1. Un plan de ayer no se ejecuta: dailyRun no toca el bloque y no avanza la pantalla.
const yesterday = p.dailyDate(at - DAY);
let goal = freshGoal(yesterday);
p.setStoreForTests({ goals: [goal], active: goal.id, motivation: {} });
const stale = goal.daily.plan[0];
assert.equal(p.dailyRun(goal), false, 'el plan de ayer no se ejecuta');
assert.equal(stale.status, 'pending', 'el bloque de ayer queda como estaba');
assert.equal(stale.started_at, undefined, 'no se marca inicio en el bloque de ayer');

// 2. Dos toques seguidos en «Empezar» solo ejecutan una vez: el segundo lo ignora la acción en curso.
goal = freshGoal(p.dailyDate(at));
p.setStoreForTests({ goals: [goal], active: goal.id, motivation: {} });
const box = element();
p.dailyPanel(box, goal);
const btn = startButton(box);
assert.ok(btn, 'hay botón «Empezar» del bloque de hoy');
btn.onclick();
const block = goal.daily.plan[0];
const firstStart = block.started_at;
assert.ok(firstStart, 'el primer toque inicia el bloque');
block.started_at = 111;
btn.onclick();
assert.equal(block.started_at, 111, 'el segundo toque no vuelve a iniciar el bloque');
console.log('daily_start_guard OK');
