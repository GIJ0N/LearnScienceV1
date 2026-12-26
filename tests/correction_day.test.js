// Lote 2d 7: una corrección aceptada cuenta como respuesta del día, sin acreditar independencia.
// Solo corrección (sin respuesta propia): el día queda cerrado, el cierre no dice «no respondiste» y no aparece como logro.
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
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor de la capa', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } }];
const texts = el => (el.textContent ? [el.textContent] : []).concat((el.children || []).flatMap(texts));
(async () => {
  const corrección = { type: 'EVIDENCE', node_id: 'a', attempt_id: 'corr-1', activity_id: 'act-1', evidence_role: 'learning', phase: 'INDEPENDENT', result: 'CORRECT', status: 'CORRECT', correction_of: 'ev-original', _source: 'manual_correction', timestamp: at - 60000, is_independent: true, help_used: 0 };
  const g = { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events: [corrección], repairEpisodes: [], coverage: [], lessons: {}, contextStack: [], session: { mode: 'INDEPENDENT', node: 'a', stack: [], tries: 0, hints: 0 } };
  p.setProfileForTests({ profile_id: 'profile-test', name: 'S', preferences: {} }, 1);
  p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
  assert.equal(p.closeAnsweredToday(g, at), true, 'una corrección aceptada es respuesta del día');
  const box = element('section');
  p.sessionCloseCard(box, g, at);
  const t = texts(box);
  assert.ok(t.includes('Listo por hoy ✓'), 'el día con corrección aceptada está listo');
  assert.ok(t.includes('Hoy trabajaste en Espesor.'), 'la corrección cuenta: no dice que no respondió');
  assert.ok(!t.some(x => /sin ayuda/.test(x)), 'la corrección no acredita independencia (no aparece como «sin ayuda»)');
  assert.ok(!t.includes('Lo que ya puedes hacer:'), 'la corrección no es logro');
  assert.ok((p.getStoreForTests().motivation?.closed_days || []).includes(new Date(2026, 11, 10).getTime()), 'el día queda cerrado');
  // Un «No sé» corregido sigue sin contar.
  const noSe = { ...corrección, result: 'UNKNOWN', status: 'UNKNOWN' };
  assert.equal(p.closeAnsweredToday({ ...g, events: [noSe] }, at), false, 'un «No sé» corregido no es respuesta');
  console.log('correction_day: OK');
})().catch(error => { process.stderr.write(String(error && error.stack || error) + '\n'); process.exit(1); });
