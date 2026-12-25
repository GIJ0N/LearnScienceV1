// session_close_v1 (cliente): el cierre de sesión solo lee lo registrado hoy. No llama al modelo, no crea evidencia ni
// exposición; «Mañana» no se califica; «Ahora no» no vuelve a insistir durante 7 días.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {} }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const p = require('../app.js');
global.fetch = async (route) => { if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; throw Error('Ruta inesperada ' + route); };
const DAY = 86400000;
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor de la capa', prerequisites: [], level: 0 }, { id: 'b', name: 'Curado', outcome: 'Explicar por qué el curado depende del espesor', prerequisites: ['a'], level: 1 }];
const at = Date.now();
const hoy = at - 60000, ayer = at - 2 * DAY;
function goal(events = [], extra = {}) {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events, repairEpisodes: [],
    coverage: [], lessons: { a: { check: { prompt: '¿Qué controla el espesor?' } }, b: { check: { prompt: '¿Cómo cura una capa gruesa?' } } }, session: { mode: 'DIAGNOSTIC', node: 'a', stack: [], tries: 0, hints: 0 }, ...extra };
}
const ev = (node, result, ts, extra = {}) => ({ type: 'EVIDENCE', node_id: node, attempt_id: 'x' + Math.random(), result, timestamp: ts, evidence_role: 'learning', ...extra });
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);

// 1. Lo que ya puedes hacer: solo temas acertados hoy, con su enunciado de capacidad.
const g = goal([ev('a', 'CORRECT', hoy, { is_independent: true, help_used: 0 }), ev('b', 'CORRECT', ayer, { is_independent: true, help_used: 0 })]);
assert.deepEqual(p.closeCanDo(g, at), ['Controlar el espesor de la capa'], 'solo cuenta lo acertado hoy');

// 2. Prueba honesta: sin ayuda, con apoyo o pendiente de confirmar.
assert.equal(p.closeProof(g, at), 'Lo resolviste sin ayuda una vez; falta confirmarlo otro día.');
const apoyo = goal([ev('a', 'CORRECT', hoy, { is_independent: false, help_used: 1 })]);
assert.equal(p.closeProof(apoyo, at), 'Lo resolviste con apoyo; falta confirmarlo otro día.');
const nada = goal([ev('a', 'PARTIAL', hoy)]);
assert.match(p.closeProof(nada, at), /falta confirmarlo otro día/, 'sin aciertos hoy no promete nada');
assert.deepEqual(p.closeCanDo(nada, at), [], 'sin aciertos hoy no hay «lo que ya puedes hacer»');

// 3. Mañana: una pregunta que ya existe (repaso con pregunta) y, si no, la del siguiente tema.
const conRepaso = goal([], { reviews: [{ id: 'a', due: at + DAY, question: { prompt: '¿Por qué subir el voltaje puede empeorar una esquina?' } }] });
// Lote 2b2 C: «Mañana» nunca muestra la pregunta del repaso programado (sería la prueba de memoria); nombra el tema.
assert.deepEqual(p.closeTomorrow(conRepaso, at), { review: true, topic: 'Espesor' });
assert.equal(p.closeTomorrow(conRepaso, at).prompt, undefined, 'la pregunta del repaso no sale en el cierre');
assert.deepEqual(p.closeTomorrow(g, at), { topic: 'Espesor' }, 'sin repaso nombra el siguiente tema');

// 4. Solo lectura: el cierre no crea evidencia ni exposición.
const antes = JSON.stringify(g.events);
p.closeCanDo(g, at); p.closeProof(g, at); p.closeTomorrow(g, at);
assert.equal(JSON.stringify(g.events), antes, 'leer el cierre no cambia los eventos');

// 5. «Ahora no» no vuelve a insistir en 7 días.
p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
p.closeSnooze(at);
assert.equal(p.closeSnoozed(at + 6 * DAY), true, 'dentro de 7 días no insiste');
assert.equal(p.closeSnoozed(at + 8 * DAY), false, 'a partir del día 8 vuelve a ofrecerlo');
assert.equal(p.CLOSE_SNOOZE_MS, 7 * DAY);
// 6. Lote 2b2 C: «Lo que ya puedes hacer» separa lo resuelto sin ayuda de lo que sale con apoyo, con su prueba al lado.
const mixto = goal([ev('a', 'CORRECT', hoy, { is_independent: true, help_used: 0 }), ev('b', 'CORRECT', hoy, { is_independent: false, help_used: 1 })]);
assert.deepEqual(p.closeAchievements(mixto, at), [{ text: 'Controlar el espesor de la capa', unaided: true }, { text: 'Explicar por qué el curado depende del espesor', unaided: false }]);

// 7. Lo recordaste N días después: solo un repaso de hoy acertado sin ayuda, con ≥3 días desde la última exposición.
const recuerdo = (delay, help = 0) => goal([], { reviews: [{ id: 'a', due: at + DAY, step: 2, history: [{ at: hoy, pass: true, help_used: help, delay_ms_from_last_exposure: delay }] }] });
assert.deepEqual(p.closeRecall(recuerdo(9 * DAY), at), { days: 9, name: 'Espesor' });
assert.equal(p.closeRecall(recuerdo(2 * DAY), at), null, 'dos días no cuentan');
assert.equal(p.closeRecall(recuerdo(9 * DAY, 1), at), null, 'con ayuda no cuenta');
console.log('session_close: OK');
