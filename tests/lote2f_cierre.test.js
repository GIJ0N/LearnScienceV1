// Lote 2f 8: el cierre dice lo que pasó y no contradice la línea de arriba; una sesión empezada antes de medianoche
// termina en su cierre (la respuesta que llega después de medianoche no lanza otro plan).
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
function goal(events, extra = {}) {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events, repairEpisodes: [], coverage: [], lessons: {},
    session: { mode: 'DIAGNOSTIC', node: 'a', stack: [], tries: 0, hints: 0 }, ...extra };
}

// a) Sesión empezada a las 23:50 con el tema «Espesor» como bloque de hoy; la respuesta llega a las 00:05.
//    La sesión debe terminar en su cierre: no se lanza el «fallback» (elegir otro tema) ni un plan nuevo.
{
  const inicio = new Date(2026, 11, 9, 23, 50).getTime(), ahora = new Date(2026, 11, 10, 0, 5).getTime();
  const block = { kind: 'learn', node_id: 'a', status: 'pending', started_at: inicio };
  const g = goal([ev('a', 'CORRECT', ahora)], { daily: { version: 'daily_session_v1', date: p.dailyDate(inicio), plan: [block], index: 0, low_quota: false, started_at: inicio, round: 1, extra_due: 0 } });
  p.setClockForTests(() => ahora);
  let fallbackCalls = 0;
  p.dailyTurn(g, () => { fallbackCalls++; return true; }, block);
  assert.equal(fallbackCalls, 0, 'a: la respuesta de una sesión que cruzó medianoche no abre otro tema');
  assert.equal(g.daily.date, p.dailyDate(inicio), 'a: no se crea un plan de hoy que reemplace la sesión');
  p.setClockForTests(null);
}

// b) Logro previo y último resultado fallido: la frase de prueba no dice «Lo resolviste» si nada quedó resuelto.
{
  const at = new Date(2026, 11, 10, 12, 10).getTime();
  const g = goal([ev('a', 'CORRECT', at - 30 * 60000), ev('a', 'PARTIAL', at - 10 * 60000)]);
  const box = element('section'); p.sessionCloseCard(box, g, at);
  const t = texts(box);
  assert.ok(t.includes('Vas avanzando en:'), 'b: el tema va a «Vas avanzando en»');
  assert.ok(!t.some(x => /Lo resolviste/.test(x)), 'b: sin logro, la prueba no dice que lo resolvió');
}
console.log('lote2f_cierre: OK');
