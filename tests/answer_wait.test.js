// lote 2b7 3: un toque de respuesta o de «Seguir otros 5 minutos» no se pierde mientras otra acción sigue en curso,
// y no se envía dos veces. Prueba con DOM simulado y fetch controlado; sin llamadas al modelo real.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], attrs: {}, style: {}, className: '', disabled: false, hidden: false, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, remove() {}, focus() {}, classList: { toggle() {}, add() {}, remove() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, documentElement: { dataset: {} }, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const evaluateCalls = [];
let failNextEvaluate = false;
global.fetch = async (route, opts) => {
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  if (route === '/api/evaluate') {
    evaluateCalls.push(JSON.parse(opts.body).attempt_id);
    if (failNextEvaluate) { failNextEvaluate = false; return { ok: false, status: 500, json: async () => ({ error: 'fallo simulado' }) }; }
    return { ok: true, status: 200, json: async () => ({ status: 'CORRECT', feedback: 'Bien.', hint: '', error_type: null, evidence_role: 'learning', is_independent: true, help_used: 0, dimensions: [] }) };
  }
  return { ok: false, status: 404, json: async () => ({ error: 'sin ruta en la prueba: ' + route }) };
};
console.error = () => {};
const p = require('../app.js');
const DAY = 86400000;
const at = Date.now();
const flush = () => new Promise(r => setTimeout(r, 0));
const nodes = [{ id: 'a', name: 'Desengrase alcalino', outcome: 'Quitar aceites y polvo', prerequisites: [], level: 0, kind: 'procedure', probe: { prompt: 'Sonda', reference: 'r', kind: 'explanation' } }];
const goal = (extra = {}) => ({ id: 'g', profile_id: 'profile-test', goal: 'Pintar piezas', nodes, learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {}, placement: { status: 'done' }, areas: [], session: { mode: 'DIAGNOSTIC', node: 'a', stack: [], tries: 0, hints: 0 }, ...extra });
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);

(async () => {
  // 1. «Seguir otros 5 minutos» con una acción en curso: se ejecuta una vez tras ella (dos toques, una ronda).
  const g1 = goal({ daily: { version: p.DAILY_VERSION, date: p.dailyDate(at), plan: [{ kind: 'learn', status: 'done' }], index: 1, round: 1, low_quota: false, started_at: at, extra_due: 0 } });
  p.setStoreForTests({ goals: [g1], active: g1.id, motivation: {} });
  let release;
  const busy = p.task('Guardando…', () => new Promise(r => { release = r; }));
  const boton = p.seguirOtroMas(g1);
  boton.onclick(); boton.onclick();
  assert.equal(g1.daily.round, 1, 'mientras la acción sigue en curso no se toca el día');
  assert.equal(boton.disabled, true, 'el botón queda desactivado al tocar');
  release(); await busy; await flush(); await flush();
  assert.equal(g1.daily.round, 2, 'el toque espera y la ronda 2 se crea una sola vez');
  console.log('  - «Seguir otros 5 minutos» espera a la acción en curso y no se duplica');

  // 2. Responder con una acción en curso: el envío espera y llega una sola vez aunque se toque dos veces.
  const g2 = goal();
  p.setStoreForTests({ goals: [g2], active: g2.id, motivation: {} });
  const box = element();
  const q = { prompt: '¿Qué quita el desengrase?', expected: 'aceites', rubric: 'aceites' };
  const r = p.renderQuestion(box, q, 'a', 'DIAGNOSTIC', 'diagnostic_probe');
  assert.equal(r.ok, true);
  let release2;
  const busy2 = p.task('Guardando…', () => new Promise(res => { release2 = res; }));
  r.answer.value = 'quita los aceites y el polvo';
  r.submit.onclick(); r.submit.onclick();
  assert.equal(evaluateCalls.length, 0, 'mientras la acción sigue en curso no sale el envío');
  assert.equal(r.submit.disabled, true, 'Responder se desactiva al tocar');
  release2(); await busy2; await flush(); await flush();
  assert.equal(evaluateCalls.length, 1, 'la respuesta se envía una sola vez: ' + evaluateCalls.length);
  console.log('  - Responder espera a la acción en curso y se envía una sola vez');

  // 3. Si el envío falla, Responder vuelve a activarse y la respuesta se puede enviar otra vez.
  const g3 = goal();
  p.setStoreForTests({ goals: [g3], active: g3.id, motivation: {} });
  const box3 = element();
  const r3 = p.renderQuestion(box3, q, 'a', 'DIAGNOSTIC', 'diagnostic_probe');
  r3.answer.value = 'quita los aceites';
  failNextEvaluate = true;
  r3.submit.onclick(); await flush(); await flush(); await flush();
  assert.equal(r3.submit.disabled, false, 'tras un fallo Responder vuelve a estar activo');
  r3.submit.onclick(); await flush(); await flush(); await flush();
  assert.equal(evaluateCalls.length, 3, 'el reintento sí se envía (un fallo y un envío nuevo)');
  console.log('  - tras un fallo de red, Responder se reactiva y reenvía');

  console.log('answer_wait.test.js OK');
})().catch(e => { console.log = console.log; process.stderr.write(String(e && e.stack || e) + '\n'); process.exit(1); });
