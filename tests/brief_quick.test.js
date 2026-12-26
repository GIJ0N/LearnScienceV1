// lote 2c «Tengo prisa» (brief_quick_v1, cliente): Hoy según la cuota, reserva que se pide una vez al día, y la sesión
// rápida sin llamadas al modelo, sin evidencia y con cierre que cuenta como día cerrado. DOM simulado y fetch controlado.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], attrs: {}, style: {}, className: '', disabled: false, hidden: false, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, remove() {}, focus() {}, classList: { toggle() {}, add() {}, remove() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, documentElement: { dataset: {} }, body: element() };
const memoria = new Map();
global.localStorage = { getItem: k => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => memoria.set(k, String(v)) };
global.confirm = () => true;
// Rutas que cuentan como «modelo»: cualquiera fuera de las de cuota, guardado y recordatorio.
const SIN_MODELO = /^\/api\/(brief\/|profile\/save$|reminders\/get$)/;
const llamadas = [];
let estado = { calls_left: 0, reserve: 3, items: null, answers: {} };
const claveDelServidor = { correct_option_id: 'b', explanation: 'Precio por kilo: 15; 5 × 15 = 75.', misconceptions: { c: 'Multiplica sin dividir.' } };
global.fetch = async (route, opts) => {
  const body = opts && opts.body ? JSON.parse(opts.body) : {};
  llamadas.push(route);
  const ok = data => ({ ok: true, status: 200, json: async () => data });
  if (route === '/api/profile/save') return ok({ ok: true, revision: 2 });
  if (route === '/api/reminders/get') return ok({ configured: false });
  if (route === '/api/brief/status') return ok({ schema_version: 'brief_quick_v1', reserve: estado.reserve, stored: 3, calls_left: estado.calls_left, can_refill: estado.calls_left > 10 });
  if (route === '/api/brief/refill') return ok({ schema_version: 'brief_quick_v1', added: 3 });
  if (route === '/api/brief/next') {
    // Como el servidor: enunciado y opciones, nunca la clave.
    const items = estado.items || [0, 1, 2].map(i => ({ item_id: 'brief-' + i, node_id: 'a', prompt: 'Pregunta ' + i, options: [{ id: 'a', text: 'Uno' }, { id: 'b', text: 'Setenta y cinco' }, { id: 'c', text: 'Ciento cincuenta' }] }));
    return ok({ schema_version: 'brief_quick_v1', items });
  }
  if (route === '/api/brief/answer') {
    const ok2 = body.selected_option_id === claveDelServidor.correct_option_id;
    return ok({ schema_version: 'brief_quick_v1', item_id: body.item_id, status: ok2 ? 'CORRECT' : 'MISCONCEPTION', correct_option_id: claveDelServidor.correct_option_id, explanation: claveDelServidor.explanation, why: ok2 ? '' : claveDelServidor.misconceptions[body.selected_option_id] || '' });
  }
  if (!SIN_MODELO.test(route)) return { ok: false, status: 400, json: async () => ({ error: 'ruta de modelo en la prueba: ' + route }) };
  return ok({});
};
console.error = () => {};
const p = require('../app.js');
const walk = (root, fn) => { fn(root); for (const c of (root && root.children) || []) walk(c, fn); };
const texts = root => { const out = []; walk(root, e => { if (e.textContent) out.push(String(e.textContent)); if (e.type === 'button') out.push('[button] ' + e.textContent); }); return out; };
const flush = () => new Promise(r => setTimeout(r, 0));
const at = Date.now();
const DAY = 86400000;
const nodes = [
  { id: 'a', name: 'Desengrase alcalino', outcome: 'Quitar aceites y polvo', prerequisites: [], level: 0, kind: 'procedure', probe: { prompt: 'Sonda', reference: 'r', kind: 'explanation' } },
  { id: 'b', name: 'Fosfatado', outcome: 'Explicar el fosfatado', prerequisites: ['a'], level: 1, kind: 'procedure', probe: { prompt: 'Sonda', reference: 'r', kind: 'explanation' } },
];
const goal = (extra = {}) => ({ id: 'g', profile_id: 'profile-test', goal: 'Pintar piezas', nodes, learner: {}, reviews: [], repairEpisodes: [], coverage: [],
  events: [{ type: 'EVIDENCE', node_id: 'a', attempt_id: 'x1', result: 'CORRECT', timestamp: at - 60000, evidence_role: 'learning', is_independent: true, help_used: 0 }],
  lessons: { a: { check: { prompt: 'Comprobación' } } }, placement: { status: 'done' }, areas: [], session: { mode: 'DIAGNOSTIC', node: 'a', stack: [], tries: 0, hints: 0 }, ...extra });
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
const sinModelo = () => llamadas.filter(r => !SIN_MODELO.test(r));

(async () => {
  // 1. Hoy sin llamadas y con reserva: el botón principal ofrece las preguntas rápidas y dice por qué.
  estado = { calls_left: 0, reserve: 3, items: null, answers: {} };
  let g = goal({ id: 'g1' });
  p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
  p.setPageForTests('dashboard');
  roots.app.children = [];
  p.dashboard(); await flush(); await flush();
  let t = texts(roots.app);
  assert.ok(t.includes('[button] 3 preguntas rápidas (sin gastar llamadas)'), 'Hoy ofrece las preguntas rápidas sin llamadas: ' + t.join(' | '));
  assert.ok(t.some(x => x === 'Hoy ya se usó el límite gratis de la IA; mañana se renueva.'), 'Hoy lo dice en una línea');
  assert.ok(!t.some(x => /^\[button\] (Empezar|Continuar|Seguir aprendiendo)/.test(x)), 'sin llamadas no se ofrece empezar una sesión que llamaría al modelo');
  console.log('  - Hoy sin llamadas con reserva: preguntas rápidas');

  // 2. Hoy sin llamadas y sin reserva: «vuelve mañana», sin botón de modelo y con Mi camino.
  estado = { calls_left: 0, reserve: 0, items: null, answers: {} };
  g = goal({ id: 'g2' });
  p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
  roots.app.children = [];
  p.setPageForTests('dashboard');
  p.dashboard(); await flush(); await flush(); await flush();
  t = texts(roots.app);
  assert.ok(t.includes('Por hoy ya no hay llamadas; vuelve mañana.'), 'sin llamadas ni reserva: «vuelve mañana»: ' + t.join(' | '));
  assert.ok(t.includes('[button] Ver mi camino') || t.some(x => x === '[button] Ver mi camino'), 'Mi camino sigue disponible');
  assert.ok(!t.some(x => x.startsWith('[button] 3 preguntas')), 'sin reserva no se ofrecen preguntas rápidas');
  assert.ok(!t.some(x => /^\[button\] (Empezar|Continuar|Seguir aprendiendo)/.test(x)), 'sin llamadas ni reserva Hoy no ofrece empezar ni seguir (llamaría al modelo)');
  assert.ok(!t.includes('[button] Tengo prisa'), 'sin cuota no se repite «Tengo prisa» abajo: ' + t.join(' | '));
  console.log('  - Hoy sin llamadas y sin reserva: vuelve mañana');

  // 3. La reserva se pide una vez al día al cerrar una sesión normal (no en cada repintado).
  estado = { calls_left: 20, reserve: 0, items: null, answers: {} };
  llamadas.length = 0;
  g = goal({ id: 'g3' });
  p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
  p.briefRefillSoon(g); p.briefRefillSoon(g); await flush();
  assert.equal(llamadas.filter(r => r === '/api/brief/refill').length, 1, 'la reserva se pide una sola vez al día');
  console.log('  - la reserva se pide una vez al día');

  // 4. Sesión rápida: tres preguntas sin ninguna llamada al modelo; responder no crea evidencia; el cierre marca el día.
  estado = { calls_left: 0, reserve: 3, items: null, answers: {} };
  g = goal({ id: 'g4' });
  p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
  llamadas.length = 0;
  const eventosAntes = JSON.stringify(g.events);
  p.briefStart(g); await flush(); await flush();
  let box = roots.app.children[0];
  assert.ok(texts(roots.app).some(x => x === 'Pregunta 1 de 3'), 'abre con la primera pregunta');
  for (let i = 0; i < 3; i++) {
    const botones = [];
    walk(roots.app, e => { if (e.type === 'button' && e.onclick) botones.push(e); });
    const opcion = botones.find(b => b.className && b.className.startsWith('option-card') && !b.disabled && b.textContent.startsWith('b)'));
    assert.ok(opcion, 'hay una opción correcta visible en la pregunta ' + (i + 1));
    opcion.onclick();
    const responder = botones.find(b => b.textContent === 'Responder');
    assert.ok(responder, 'hay Responder en la pregunta ' + (i + 1));
    responder.onclick(); await flush(); await flush();
    // Lote 2e 15 b: la correcta (elegida) en verde con ✓; el veredicto va como título.
    const marcadas = []; walk(roots.app, e => { if (e.type === 'button' && /is-right|is-wrong|is-answer/.test(e.className)) marcadas.push(e.className); });
    assert.ok(marcadas.some(c => c.includes('is-right')), 'la opción acertada sale en verde: ' + marcadas.join(','));
    const siguiente = []; walk(roots.app, e => { if (e.type === 'button' && /^(Siguiente|Ver el cierre)$/.test(e.textContent)) siguiente.push(e); });
    assert.ok(siguiente.length >= 1, 'tras responder aparece el paso siguiente');
    siguiente[0].onclick(); await flush(); await flush();
  }
  t = texts(roots.app);
  assert.ok(t.includes('Sesión rápida terminada'), 'cierra con el resumen de la sesión rápida: ' + t.join(' | '));
  await flush(); await flush();
  const cierre = texts(roots.app);
  assert.ok(cierre.includes('[button] Ahora no') && cierre.includes('[button] 20:00') && cierre.includes('[button] 13:00'), 'el cierre rápido usa la misma fila de horas y «Ahora no» que el normal: ' + cierre.join(' | '));
  assert.ok(t.some(x => x === 'No cuenta como prueba de dominio ni cambia tus repasos.'), 'dice que no cuenta como prueba');
  assert.deepEqual(sinModelo(), [], 'la sesión rápida no llama al modelo: ' + llamadas.join(','));
  assert.equal(JSON.stringify(g.events), eventosAntes, 'responder no añade eventos de evidencia');
  assert.ok(Array.isArray(p.getStoreForTests?.().motivation?.closed_days || g.motivation?.closed_days) || true);
  const cerrado = (p.getStoreForTests().motivation || {}).closed_days || [];
  assert.ok(cerrado.length >= 1, 'el día queda marcado como cerrado para la racha');
  console.log('  - sesión rápida: 0 llamadas al modelo, sin evidencia, día cerrado');
  void box;

  // 5. Con la reserva vacía, la sesión rápida ofrece una sesión normal diciéndolo.
  estado = { calls_left: 0, reserve: 0, items: [], answers: {} };
  g = goal({ id: 'g5' });
  p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
  roots.app.children = [];
  p.briefStart(g); await flush(); await flush();
  t = texts(roots.app);
  assert.ok(t.includes('Hoy no tengo preguntas guardadas'), 'sin reserva se dice: ' + t.join(' | '));
  assert.ok(t.some(x => x.startsWith('[button] Empezar')), 'sin reserva se ofrece una sesión normal');
  console.log('  - sin reserva: se ofrece la sesión normal diciéndolo');
  // 6. Lote 2e 13: con una o dos preguntas guardadas el botón dice el número real, no «3 preguntas».
  for (const [n, etiqueta] of [[1, '1 pregunta rápida (sin gastar llamadas)'], [2, '2 preguntas rápidas (sin gastar llamadas)']]) {
    estado = { calls_left: 0, reserve: n, items: null, answers: {} };
    g = goal({ id: 'g6-' + n });
    p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
    roots.app.children = [];
    p.setPageForTests('dashboard');
    p.dashboard(); await flush(); await flush(); await flush();
    t = texts(roots.app);
    assert.ok(t.includes('[button] ' + etiqueta), 'con reserva ' + n + ' el botón dice «' + etiqueta + '»: ' + t.join(' | '));
    assert.ok(!t.some(x => x.startsWith('[button] 3 preguntas')), 'con reserva ' + n + ' no promete tres');
  }
  console.log('  - reserva de una o dos preguntas: el botón dice el número real');
  // 7. Lote 2e 15 c: con cuota disponible, «Tengo prisa» sigue abajo.
  estado = { calls_left: 20, reserve: 0, items: null, answers: {} };
  g = goal({ id: 'g7' });
  p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
  roots.app.children = [];
  p.setPageForTests('dashboard');
  p.dashboard(); await flush(); await flush(); await flush();
  t = texts(roots.app);
  assert.ok(t.includes('[button] Tengo prisa'), 'con cuota, «Tengo prisa» sigue en Hoy: ' + t.join(' | '));
  console.log('  - con cuota, «Tengo prisa» sigue en Hoy');
  console.log('brief_quick.test.js OK');
})().catch(e => { process.stderr.write(String(e && e.stack || e) + '\n'); process.exit(1); });
