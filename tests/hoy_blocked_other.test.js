// lote 1b (R4/D-Hoy): mientras otra meta tiene una reparación abierta, Hoy de esta meta no ofrece empezar
// una práctica nueva ni «Tengo prisa»; explica dónde está la reparación pendiente. Sin llamadas al modelo.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], attrs: {}, style: {}, className: '', append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute(k, v) { this.attrs[k] = String(v); }, prepend() {} }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, documentElement: { dataset: {} } };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async (route) => {
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  return { ok: false, json: async () => ({ error: 'sin ruta en la prueba: ' + route }) };
};
console.error = () => {};
const p = require('../app.js');
const walk = (root, fn) => { fn(root); for (const c of (root && root.children) || []) walk(c, fn); };
const texts = () => { const out = []; walk(roots.app, e => { if (e.textContent) out.push(String(e.textContent)); if (e.type === 'button') out.push('[button] ' + e.textContent); }); return out; };
const node = id => ({ id, name: 'Tema ' + id, outcome: 'Resultado ' + id, level: 0, prerequisites: [], kind: 'procedure', probe: { prompt: 'Sonda', reference: 'r', kind: 'explanation' } });
const goal = (id, name, extra = {}) => ({ id, profile_id: 'profile-test', goal: name, nodes: [node(id + 'a')], learner: {}, reviews: [], events: [], lessons: {},
  placement: { status: 'done' }, placementless: true,
  coverage: [{ id: id + 'a', name: 'Tema', status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'units', name: 'u', required: true, status: 'UNKNOWN', evidence: [] }] }],
  areas: [], session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 }, ...extra });

// Meta A tiene una reparación abierta (pila de contexto activa); la meta B es la que se mira.
const A = goal('A', 'Meta con reparación', { contextStack: [{ context_id: 'ctx1', episode_id: 'ep1', status: 'ACTIVE' }],
  repairEpisodes: [{ episode_id: 'ep1', status: 'OPEN', stage: 'DIAGNOSE', closed_at: null, parent_node_id: 'Aa', activity_count: 0 }] });
const B = goal('B', 'Meta sin reparación');
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
p.setStoreForTests({ goals: [A, B], active: B.id });

(async () => {
  p.setPageForTests('dashboard');
  roots.app.children = [];
  p.dashboard();
  await new Promise(r => setImmediate(r));
  const t = texts();
  assert.ok(t.some(x => x.includes('La reparación pendiente de «Meta con reparación» se conserva')), 'Hoy de B explica dónde está la reparación pendiente: ' + t.slice(0, 12).join(' | '));
  assert.ok(!t.includes('[button] Tengo prisa'), 'con otra meta bloqueada no se ofrece «Tengo prisa»');
  assert.ok(!t.some(x => x.startsWith('[button] Empezar') || x.startsWith('[button] Hacer el diagnóstico') || x.startsWith('[button] Seguir')), 'con otra meta bloqueada Hoy no ofrece empezar ni seguir');
  console.log('hoy_blocked_other.test.js OK');
})().catch(e => { console.error = console.log; console.error(e); process.exit(1); });
