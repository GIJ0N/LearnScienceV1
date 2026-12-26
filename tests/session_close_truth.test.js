// Lote 2d 5: CIERRE CIERTO. El cierre solo dice lo que pasó hoy: «Hoy trabajaste en…» sale de los eventos de hoy;
// un logro exige que el último resultado de hoy en ese tema sea un acierto; una sesión que cruza medianoche cuenta desde
// su inicio; «Queda 1 repaso»; «Mañana» considera repasos atrasados.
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
// Ahora: 10 de diciembre, 12:10 (hora local). El cierre se pinta en ese instante.
const at = new Date(2026, 11, 10, 12, 10).getTime();
function goal(events = [], extra = {}) {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events, repairEpisodes: [], coverage: [], lessons: {},
    session: { mode: 'DIAGNOSTIC', node: 'a', stack: [], tries: 0, hints: 0 }, ...extra };
}
const ev = (node, result, ts, extra = {}) => ({ type: 'EVIDENCE', node_id: node, attempt_id: 'x' + ts + node, activity_id: 'act' + ts, result, timestamp: ts, evidence_role: 'learning', phase: 'INDEPENDENT', help_used: 0, is_independent: true, ...extra });
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
const texts = el => (el.textContent ? [el.textContent] : []).concat((el.children || []).flatMap(texts));
const paras = el => texts(el);
function card(g, when = at) { const box = element('section'); p.sessionCloseCard(box, g, when); return box; }

// a) Sin respuestas hoy: se ofrece seguir con el tema; no se dice que se trabajó.
{
  const t = paras(card(goal([])));
  assert.ok(t.includes('Hoy no respondiste preguntas. Cuando quieras, seguimos con Espesor.'), 'a: sin respuestas hoy');
  assert.ok(!t.some(x => /Hoy trabajaste/.test(x)), 'a: sin respuestas no se dice «Hoy trabajaste»');
}
// a) Respuestas hoy sin acierto: «Hoy trabajaste en» con el tema de la última respuesta de hoy.
{
  const t = paras(card(goal([ev('b', 'PARTIAL', at - 60000)])));
  assert.ok(t.includes('Hoy trabajaste en Curado.'), 'a: con respuestas de hoy se nombra el tema trabajado');
}

// b) Logro solo si el último resultado de hoy en ese tema es un acierto.
{
  // Acertó sin ayuda y después falló: no es logro; va a «Vas avanzando en».
  const g = goal([ev('a', 'CORRECT', at - 30 * 60000), ev('a', 'PARTIAL', at - 10 * 60000)]);
  const t = paras(card(g));
  assert.ok(!t.some(x => /✓ Controlar el espesor/.test(x)), 'b: un acierto seguido de un fallo no es logro');
  assert.ok(t.includes('Vas avanzando en:'), 'b: va a «Vas avanzando en»');
  assert.deepEqual(p.closeAchievements(g, at), [], 'b: closeAchievements no incluye ese tema');
}
{
  // Falló antes y su último resultado de hoy es un acierto sin ayuda: sí es logro.
  const g = goal([ev('a', 'PARTIAL', at - 30 * 60000), ev('a', 'CORRECT', at - 10 * 60000)]);
  assert.deepEqual(p.closeAchievements(g, at), [{ text: 'Controlar el espesor de la capa', unaided: true }], 'b: el último acierto sí es logro');
}

// c) Sesión que cruza medianoche: cuenta desde su started_at (23:50 de ayer), no desde las 00:00. Ahora son las 00:10.
{
  const atC = new Date(2026, 11, 10, 0, 10).getTime(), inicio = atC - 20 * 60000;
  const g = goal([ev('a', 'CORRECT', inicio + 5 * 60000)], { daily: { version: 'daily_session_v1', date: p.dailyDate(inicio), plan: [{ kind: 'learn', node_id: 'a', status: 'pending' }], index: 0, low_quota: false, started_at: inicio } });
  const t = paras(card(g, atC));
  assert.ok(t.some(x => x === '✓ Controlar el espesor de la capa · sin ayuda'), 'c: lo hecho desde las 23:50 cuenta en el cierre de la sesión');
  // La racha conserva su regla de día local: ese acierto no cuenta como «Listo por hoy».
  assert.ok(t.includes('Sesión terminada'), 'c: la racha sigue por día local (no hay «Listo por hoy» con acierto de ayer)');
}

// d) «Queda 1 repaso» en singular; plural para dos o más.
{
  const t1 = paras(card(goal([ev('a', 'CORRECT', at - 60000)], { daily: { version: 'daily_session_v1', date: p.dailyDate(at), plan: [], index: 0, low_quota: false, started_at: at - 120000, extra_due: 1 } })));
  assert.ok(t1.includes('Queda 1 repaso para otro día.'), 'd: singular «Queda 1 repaso»');
  const t2 = paras(card(goal([ev('a', 'CORRECT', at - 60000)], { daily: { version: 'daily_session_v1', date: p.dailyDate(at), plan: [], index: 0, low_quota: false, started_at: at - 120000, extra_due: 2 } })));
  assert.ok(t2.includes('Quedan 2 repasos para otro día.'), 'd: plural «Quedan 2 repasos»');
}

// e) «Mañana» considera repasos atrasados (vencidos antes de hoy), no solo los que vencen después de ahora.
{
  const atrasado = goal([], { reviews: [{ id: 'a', due: at - 2 * DAY }] });
  assert.equal(p.closeTomorrowText(p.closeTomorrow(atrasado, at)), 'Mañana: repasamos «Espesor».', 'e: un repaso atrasado cuenta para mañana');
  const lejano = goal([], { reviews: [{ id: 'a', due: at + 5 * DAY }] });
  assert.equal(p.closeTomorrowText(p.closeTomorrow(lejano, at)), 'Mañana: seguimos con Espesor.', 'e: un repaso lejano no se anuncia para mañana');
}
console.log('session_close_truth: OK');
