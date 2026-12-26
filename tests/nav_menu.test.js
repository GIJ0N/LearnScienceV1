// nav_menu_v1: la navegación se pliega en móvil con CSS + una clase. Aquí se comprueba la estructura con DOM simulado;
// el aspecto real (alto de la barra, visibilidad) lo comprueba tests/browser_smoke.test.js.
const assert = require('node:assert/strict');
function element(type = 'div') { const e = { type, textContent: '', value: '', children: [], attrs: {}, style: { setProperty(k, v) { this[k] = v; } }, className: '', append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute(k, v) { this.attrs[k] = String(v); }, prepend() {} }; return e; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const fetchCalls = [];
let failSave = false;
global.fetch = async (route) => {
  fetchCalls.push(route);
  if (route === '/api/profile/save' && failSave) return { ok: false, json: async () => ({ error: 'fallo simulado' }) };
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  return { ok: false, json: async () => ({ error: 'sin ruta en la prueba: ' + route }) };
};
console.error = () => {};
const p = require('../app.js');
const settle = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const walk = (root, fn) => { fn(root); for (const c of (root && root.children) || []) walk(c, fn); };
const findAll = (pred, root = roots.app) => { const out = []; walk(root, e => { if (pred(e)) out.push(e); }); return out; };
const cls = (c, root = roots.app) => findAll(e => String(e.className || '').split(/\s+/).includes(c), root);
const button = (text, root = roots.app) => { const b = findAll(e => e.type === 'button' && e.textContent === text, root); assert.equal(b.length, 1, 'un botón «' + text + '»: ' + b.length); return b[0]; };

const node = id => ({ id, name: 'Tema ' + id, outcome: 'Resultado ' + id, level: 0, prerequisites: [], kind: 'procedure', probe: { prompt: 'Sonda', reference: 'r', kind: 'explanation' } });
const goal = { id: 'g1', profile_id: 'profile-test', goal: 'Pintura en polvo', nodes: [node('a')], learner: {}, reviews: [], events: [],
  coverage: [{ id: 'a', name: 'Tema a', status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'units', name: 'u', required: true, status: 'UNKNOWN', evidence: [] }] }],
  areas: [], session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 } };
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
p.setStoreForTests({ goals: [goal], active: goal.id });

(async () => {
  // Lote 1b: la navegación es una barra inferior de pestañas (nav.app-tabs). No hay botón «Menú».
  p.setPageForTests('mas'); p.masView();
  const tabBars = cls('app-tabs');
  assert.equal(tabBars.length, 1, 'una sola barra de pestañas');
  assert.equal(findAll(e => e.type === 'button' && e.textContent === 'Menú').length, 0, 'sin botón «Menú»');
  const tabNames = () => findAll(e => e.type === 'button' && String(e.className).includes('nav-button'), tabBars[0]).map(b => b.textContent);
  assert.deepEqual(tabNames(), ['Hoy', 'Mi camino', 'Más'], 'pestañas con profile y meta');
  const current = () => findAll(e => e.attrs && e.attrs['aria-current'] === 'page').map(e => e.textContent);
  assert.deepEqual(current(), ['Más'], 'Más marcada en su página');

  // Cada pestaña lleva a su página, la marca con aria-current y no deja más de una marcada.
  for (const [label, expect] of [['Hoy', 'Hoy'], ['Mi camino', 'Mi camino'], ['Más', 'Más'], ['Hoy', 'Hoy']]) {
    button(label, tabBars[0]).onclick(); await settle();
    const bars = cls('app-tabs');
    assert.equal(bars.length, 1, 'la barra sigue visible tras «' + label + '»');
    assert.deepEqual(findAll(e => e.attrs && e.attrs['aria-current'] === 'page', bars[0]).map(e => e.textContent), [expect], '«' + label + '» marcada');
  }

  // Alternar páginas no escribe nada: sin evidencia, sin cambios en la meta, sin guardados.
  assert.equal(goal.events.filter(e => e.type === 'EVIDENCE').length, 0);
  const before = JSON.stringify(goal), eventsBefore = goal.events.length, saves = fetchCalls.length;
  button('Mi camino', cls('app-tabs')[0]).onclick(); await settle();
  button('Más', cls('app-tabs')[0]).onclick(); await settle();
  assert.equal(JSON.stringify(goal), before, 'la meta no cambia al navegar');
  assert.equal(goal.events.length, eventsBefore);
  assert.equal(fetchCalls.length, saves, 'navegar no guarda nada');

  p.setPageForTests('mas');
  // «Reintentar guardado» queda en la barra superior, nunca dentro de .nav-links.
  assert.equal(findAll(e => e.type === 'button' && e.textContent === 'Reintentar guardado').length, 0, 'sin cambios pendientes no aparece');
  failSave = true;
  await p.save().catch(() => {}); await settle();
  p.home(); await settle();
  const retry = button('Reintentar guardado');
  const bar = roots.app.children.find(c => String(c.className).includes('app-nav'));
  assert.ok(bar, 'existe la barra superior');
  assert.ok(bar.children.includes(retry) || findAll(e => e === retry, bar).length === 1, '«Reintentar guardado» está en la barra superior');
  assert.equal(findAll(e => e === retry, cls('nav-links')[0]).length, 0, '«Reintentar guardado» no está dentro de .nav-links');
  assert.ok(String(retry.className).split(/\s+/).includes('nav-retry'));
  failSave = false;

  // Lote 1b: lo que estaba en la navegación sigue alcanzable desde las páginas.
  {
    const saved = [...roots.app.children], reach = new Set();
    for (const view of [() => p.dashboard(), () => p.caminoView(), () => p.masView()]) { roots.app.children = []; view(); findAll(() => true).forEach(e => reach.add(String(e.textContent || ''))); }
    for (const t of ['Perfiles', 'Metas', 'Aprendizaje', 'Preferencias', 'Ver el plan completo', 'Mapa de habilidades y evidencia', 'Nivel experto', 'Fuentes', 'Informe']) assert.ok(reach.has(t), 'sigue alcanzable: ' + t);
    roots.app.children = saved;
  }
  console.log('nav_menu.test.js OK');
})().catch(e => { console.error = console.log; console.error(e); process.exit(1); });
