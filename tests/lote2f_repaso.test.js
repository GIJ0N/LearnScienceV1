// Lote 2f 10: repaso fallado con otro vencido: explicación → una pregunta nueva → siguiente repaso (no vuelve al mismo repaso).
// El botón de la explicación dice a dónde lleva: «Seguir» cuando el siguiente paso es otro repaso.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
console.error = () => {};
global.fetch = async (route) => { if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; if (route === '/api/reminders/get') return { ok: true, json: async () => ({ configured: false, has_link: false, settings: null }) }; throw Error('Ruta inesperada ' + route); };
const p = require('../app.js');
const DAY = 86400000;
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor de la capa', prerequisites: [], level: 0 }, { id: 'b', name: 'Curado', outcome: 'Explicar por qué el curado depende del espesor', prerequisites: ['a'], level: 1 }];
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
const at = new Date(2026, 11, 10, 12, 10).getTime();
p.setClockForTests(() => at);
// Repaso de «Espesor» acaba de fallar (su siguiente vence mañana); «Curado» ya vence y es el siguiente del plan.
const inicio = at - 60 * 60000;
const rA = { id: 'a', due: at + DAY, step: 1, history: [], question: null, origin_attempt_id: 'o1', target_dimension: 'x' };
const rB = { id: 'b', due: at - DAY, step: 1, history: [], question: { prompt: 'Pregunta de Curado' }, origin_attempt_id: 'o2', target_dimension: 'x' };
const goal = { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [rA, rB], events: [], repairEpisodes: [], coverage: [], lessons: {},
  session: { mode: 'REVIEW', node: 'a', stack: [], tries: 0, hints: 0, direct: { node_id: 'a', phase: 'REVIEW', trigger: 'review_failed', status: 'ready', rung: 1 } },
  daily: { version: 'daily_session_v1', date: p.dailyDate(at), started_at: inicio, index: 0, low_quota: false, round: 1, extra_due: 0,
    plan: [{ kind: 'review', node_id: 'a', status: 'pending', started_at: inicio }, { kind: 'review', node_id: 'b', status: 'pending' }, { kind: 'learn', status: 'pending' }] } };

// a) «Seguir» tras la explicación pasa al siguiente repaso vencido, no vuelve a «Espesor».
p.directReturn(goal);
assert.equal(goal.session.node, 'b', 'a: tras la explicación del repaso fallado, la sesión pasa al siguiente repaso vencido');
// b) El botón dice «Seguir» cuando el siguiente paso es otro repaso.
assert.equal(p.returnLabel({ trigger: 'review_failed', phase: 'REVIEW' }), 'Seguir', 'b: el botón dice «Seguir» tras un repaso fallado');
p.setClockForTests(() => Date.now());
console.log('lote2f_repaso: OK');
