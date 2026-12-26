// Lote 5b, punto 4: «Seguir con otro tema» en «Primero conviene» (enseñanza directa con prerrequisito no firme, tras un
// apoyo fallado). Si queda otro tema pendiente, la sesión sigue con él y el tema del apoyo queda continuado sin evidencia.
// Si no queda otro tema, la sesión va a su pantalla de cierre. Nunca crea EVIDENCE ni cambia cobertura.
// Cliente en Node, sin navegador ni Gemini: el DOM mínimo solo registra clases y textos de la pantalla.
const assert = require('node:assert/strict');
function el(type = 'div') {
  return { type, textContent: '', value: '', disabled: false, children: [], style: {}, dataset: {}, className: '',
    append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; },
    prepend(...x) { this.children.unshift(...x); }, setAttribute() {}, removeAttribute() {}, addEventListener() {}, remove() {}, focus() {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } };
}
const roots = { app: el('main'), status: el('div') };
global.document = { getElementById: id => roots[id] || el(), createElement: el, addEventListener() {}, body: el('body'), documentElement: el('html'), title: '' };
global.window = global; global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; global.sessionStorage = global.localStorage;
global.confirm = () => true; global.location = { hash: '', search: '', pathname: '/', href: 'http://localhost/', reload() {} };
global.matchMedia = () => ({ matches: false, addEventListener() {} });
const saves = [];
global.fetch = async route => { if (route === '/api/profile/save') { saves.push(route); return { ok: true, status: 200, json: async () => ({ ok: true, revision: 2 }) }; } throw new Error('ruta no esperada: ' + route); };
const p = require('../app.js');
const NOW = Date.UTC(2026, 11, 25, 18);
p.setClockForTests(() => NOW);

const flat = n => [n, ...(n.children || []).flatMap(flat)];
const hasClass = (node, c) => flat(node).some(n => String(n.className || '').split(' ').includes(c));
const buttons = node => flat(node).filter(n => n.type === 'button');
const texto = node => flat(node).map(n => n.textContent).filter(Boolean).join(' | ');
const evidencias = g => g.events.filter(e => e && e.type === 'EVIDENCE').length;

// Ruta con dos temas: n1 (Ecuaciones) necesita n0 (Operaciones inversas), que todavía no está firme.
function ruta({ otroPendiente }) {
  const cov = id => ({ id, name: id, status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] });
  const nodes = [
    { id: 'n1', name: 'Ecuaciones', level: 1, prerequisites: ['n0'], outcome: 'Resolver', probe: { prompt: 'Resuelve 2x + 3 = 7', kind: 'application', reference: 'x = 2', observable_dimensions: ['direct_application'] } },
    { id: 'n0', name: 'Operaciones inversas', level: 0, prerequisites: [], outcome: 'Aislar la incógnita', probe: { prompt: '¿Qué operación deshace sumar cinco?', kind: 'explanation', reference: 'Restar cinco', observable_dimensions: ['conceptual'] } },
  ];
  const g = {
    id: 'g-primero', profile_id: 'perfil-prueba', goal: 'Álgebra', nodes, learner: {}, reviews: [], lessons: {}, events: [],
    coverage: [cov('n1'), cov('n0')],
    session: { mode: 'INDEPENDENT', node: 'n1', stack: [], tries: 0, hints: 0, direct: { version: 'direct_teaching_v1', node_id: 'n1', phase: 'INDEPENDENT', question_prompt: '¿Cómo se resuelve 2x + 3 = 7?', question: { prompt: '¿Cómo se resuelve 2x + 3 = 7?', reference: 'x = 2', kind: 'application', observable_dimensions: ['direct_application'] }, rung: 3, status: 'prereq', dep: 'n0', stage: 0, trigger: 'no_se' } },
  };
  if (!otroPendiente) { g.nodes = [nodes[0]]; g.nodes[0].prerequisites = []; g.coverage = [cov('n1')]; g.session.direct.status = 'prereq'; g.session.direct.dep = 'n1'; }
  return g;
}
const conRuta = opciones => { const g = ruta(opciones); p.setStoreForTests({ goals: [g], active: g.id }); p.setProfileForTests({ profile_id: 'perfil-prueba', name: 'Sintético', preferences: {} }); return g; };

(async () => {
  // (1) Primero conviene con otro tema pendiente: la sesión sigue con él, sin evidencia nueva ni cierre.
  {
    const g = conRuta({ otroPendiente: true });
    const b = el('main'); await p.directTeachingView(b, g, g.nodes[0]);
    assert.ok(texto(b).includes('Primero conviene: Operaciones inversas'), 'se muestra «Primero conviene» con el prerrequisito');
    const boton = buttons(b).find(x => x.textContent === 'Seguir con otro tema');
    assert.ok(boton, 'Primero conviene ofrece «Seguir con otro tema»');
    const antes = evidencias(g);
    boton.onclick();
    assert.equal(g.session.direct, null, 'el apoyo se cierra');
    assert.equal(evidencias(g), antes, 'no crea EVIDENCE');
    assert.ok(g.events.some(e => e.type === 'CURRICULUM_CONTINUED' && e.node_id === 'n1'), 'el tema del apoyo queda continuado');
    assert.ok(!hasClass(roots.app, 'session-close'), 'con otro tema pendiente no va al cierre');
    assert.ok(texto(roots.app).includes('Seguimos con Operaciones inversas'), 'Hoy sigue con el otro tema');
  }

  // (2) Primero conviene sin otro tema: va al cierre de la sesión.
  {
    roots.app.children = [];
    const g = conRuta({ otroPendiente: false });
    const b = el('main'); await p.directTeachingView(b, g, g.nodes[0]);
    const boton = buttons(b).find(x => x.textContent === 'Seguir con otro tema');
    assert.ok(boton, 'también sin otro tema se ofrece «Seguir con otro tema»');
    const antes = evidencias(g);
    boton.onclick();
    assert.equal(g.session.direct, null);
    assert.equal(evidencias(g), antes, 'el cierre no crea EVIDENCE');
    assert.ok(g.events.some(e => e.type === 'CURRICULUM_CONTINUED' && e.node_id === 'n1'), 'el tema queda continuado, no reabierto');
    assert.ok(hasClass(roots.app, 'session-close'), 'sin otro tema, la sesión va a su cierre');
    assert.ok(!texto(roots.app).includes('Seguimos con Ecuaciones'), 'no vuelve a ofrecer el mismo tema');
  }

  // (3) Sin otro tema tras agotar las explicaciones: el mismo botón también cierra.
  {
    roots.app.children = [];
    const g = conRuta({ otroPendiente: false });
    g.session.direct.status = 'exhausted';
    const b = el('main'); await p.directTeachingView(b, g, g.nodes[0]);
    buttons(b).find(x => x.textContent === 'Seguir con otro tema').onclick();
    assert.ok(hasClass(roots.app, 'session-close'), 'agotada la explicación y sin otro tema, va al cierre');
  }

  // (4) Con otro tema pendiente y explicación agotada, sigue con ese tema (no cierra).
  {
    roots.app.children = [];
    const g = conRuta({ otroPendiente: true });
    g.session.direct.status = 'exhausted';
    const b = el('main'); await p.directTeachingView(b, g, g.nodes[0]);
    buttons(b).find(x => x.textContent === 'Seguir con otro tema').onclick();
    assert.ok(!hasClass(roots.app, 'session-close'), 'con otro tema, no cierra');
  }

  console.log('seguir_otro_tema_primero: OK (4 casos: con y sin otro tema, prerrequisito y explicación agotada)');
  process.exit(0);
})().catch(error => { console.error('FALLO seguir_otro_tema_primero:', error && error.stack || error); process.exit(1); });
