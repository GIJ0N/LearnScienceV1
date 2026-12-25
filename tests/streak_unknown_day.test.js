// Lote 2d 6: RACHA. Un día con solo «No sé» no cuenta. El cierre marca el día como cerrado solo con una respuesta propia de hoy
// (closeAnsweredToday, que excluye UNKNOWN). Con un acierto, el día sí cuenta.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async (route) => { if (route === '/api/reminders/get') return { ok: true, json: async () => ({ configured: false, has_link: false, settings: null }) }; return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; };
console.error = () => {};
const p = require('../app.js');
const at = new Date(2026, 11, 10, 12, 0).getTime();
p.setClockForTests(() => at);
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } }];
function act(attempt) { return { node_id: 'a', stage: 'INDEPENDENT', kind: 'independent_practice', question: { prompt: '¿Qué mide?', reference: 'La capa', kind: 'open' }, observable_dimensions: ['conceptual'], role: 'independent_practice', attempt_id: attempt, activity_id: 'act-' + attempt }; }
function run(status, attempt) {
  const g = { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {}, contextStack: [], session: { mode: 'INDEPENDENT', node: 'a', stack: [], tries: 0, hints: 0 } };
  p.setProfileForTests({ profile_id: 'profile-test', name: 'S', preferences: {} }, 1);
  p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
  p.applyResult(g, 'a', 'INDEPENDENT', status === 'UNKNOWN' ? 'No sé' : 'Respuesta', { status, feedback: 'x', error_type: status === 'CORRECT' ? 'none' : 'lack_of_exposure', hint: '', _activity: act(attempt), _attempt_id: attempt, _original_status: status, _learner_confidence: null, _reasoning: '' });
  const box = element('section');
  p.sessionCloseCard(box, g, at);
  return { store: p.getStoreForTests(), g };
}
// 1. Solo «No sé»: el día no queda marcado como cerrado y la racha no lo cuenta.
{
  const { store } = run('UNKNOWN', 'att-no-se');
  const hoy = new Date(2026, 11, 10).getTime();
  assert.ok(!(store.motivation?.closed_days || []).includes(hoy), 'solo «No sé»: el día no se marca como cerrado');
  const racha = p.streak(store, at, 10);
  assert.equal(racha.today, 0, 'solo «No sé»: no cuenta como respuesta de hoy');
  assert.equal(racha.week[racha.week.length - 1], false, 'solo «No sé»: la racha no cuenta hoy');
}
// 2. Control: con un acierto de hoy sí se marca y cuenta.
{
  const { store } = run('CORRECT', 'att-ok');
  const hoy = new Date(2026, 11, 10).getTime();
  assert.ok((store.motivation?.closed_days || []).includes(hoy), 'con un acierto el día queda cerrado');
  assert.equal(p.streak(store, at, 10).week[6], true, 'con un acierto la racha cuenta hoy');
}
console.log('streak_unknown_day: OK');
