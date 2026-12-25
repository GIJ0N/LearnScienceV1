// Lote 2f 9: «No sé» en todo. Tras «No sé» o tras enseñar un tema sin acierto, el cierre dice «Hoy viste X. Mañana lo intentas.»;
// «Seguir con otro tema» (continuePending) avanza de verdad; «No sé» (UNKNOWN) no cuenta como acierto ni como racha.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
console.error = () => {};
global.fetch = async (route) => { if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; if (route === '/api/reminders/get') return { ok: true, json: async () => ({ configured: false, has_link: false, settings: null }) }; throw Error('Ruta inesperada ' + route); };
const p = require('../app.js');
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor de la capa', prerequisites: [], level: 0 }, { id: 'b', name: 'Curado', outcome: 'Explicar por qué el curado depende del espesor', prerequisites: ['a'], level: 1 }];
const texts = el => (el.textContent ? [el.textContent] : []).concat((el.children || []).flatMap(texts));
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
const ev = (node, result, ts, extra = {}) => ({ type: 'EVIDENCE', node_id: node, attempt_id: 'x' + ts + node, activity_id: 'act' + ts, result, timestamp: ts, evidence_role: 'learning', phase: 'INDEPENDENT', help_used: 0, is_independent: true, ...extra });
const at = new Date(2026, 11, 10, 12, 10).getTime();
function goal(events, extra = {}) {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events, repairEpisodes: [], coverage: [], lessons: {},
    session: { mode: 'DIAGNOSTIC', node: 'a', stack: [], tries: 0, hints: 0 }, ...extra };
}
function card(g) { const box = element('section'); p.sessionCloseCard(box, g, at); return texts(box); }

// a) «No sé» sobre Espesor: el cierre lo nombra como visto y deja la idea para mañana; no dice «Listo» ni cuenta racha.
{
  const g = goal([ev('a', 'UNKNOWN', at - 5 * 60000, { is_independent: false })]);
  const t = card(g);
  assert.ok(t.includes('Hoy viste Espesor. Mañana lo intentas.'), 'a: tras «No sé» el cierre dice «Hoy viste X. Mañana lo intentas.»');
  assert.ok(!t.includes('Listo por hoy ✓'), 'a: «No sé» no cuenta como día respondido');
  assert.equal(p.closeAnsweredToday(g, at), false, 'a: «No sé» no es respuesta de estudio');
  assert.equal(p.streak(g, at, 1).current, p.streak(goal([]), at, 1).current, 'a: «No sé» no sube la racha');
}
// b) Solo se enseñó el tema (sin respuesta): el cierre lo dice igual.
{
  const g = goal([], { events: [{ type: 'TEACHING_EXPOSURE', node_id: 'a', at: at - 3 * 60000, policy_version: 'x' }] });
  assert.ok(card(g).includes('Hoy viste Espesor. Mañana lo intentas.'), 'b: tras enseñar el tema, el cierre dice «Hoy viste X»');
}
// c) Una respuesta fallada sigue diciendo «Hoy trabajaste en»: no se confunde con «No sé».
{
  const g = goal([ev('a', 'PARTIAL', at - 5 * 60000)]);
  assert.ok(card(g).includes('Hoy trabajaste en Espesor.'), 'c: un fallo sigue siendo «Hoy trabajaste en»');
}
// d) «Seguir con otro tema» (continuePending) tras «No sé» cierra el bloque de hoy y deja el tema.
{
  const inicio = at - 10 * 60000;
  const block = { kind: 'learn', node_id: 'a', status: 'pending', started_at: inicio };
  const g = goal([ev('a', 'UNKNOWN', at - 5 * 60000, { is_independent: false })], { daily: { version: 'daily_session_v1', date: p.dailyDate(at), plan: [block], index: 0, low_quota: false, started_at: inicio, round: 1, extra_due: 0 }, session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0 } });
  p.setClockForTests(() => at);
  p.continuePending(g);
  p.setClockForTests(null);
  assert.equal(g.session.node, null, 'd: «Seguir con otro tema» deja el tema actual');
  assert.equal(block.learn_end, 'left', 'd: el bloque de aprendizaje de hoy queda cerrado por dejar el tema');
}
console.log('lote2f_no_se: OK');
