// Caso rápido (lote 3 C, cliente): dos campos guardan un caso de case_log_v1; «No sé todavía» no crea repaso;
// un caso con causa entra al repaso; «Guardar como caso» desde una misión marca la misión y no crea evidencia.
const assert = require('node:assert/strict');

function element(type = 'div') {
  return { type, textContent: '', value: '', disabled: false, children: [], className: '', dataset: {}, placeholder: '', maxLength: 0, append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, remove() {}, addEventListener() {}, focus() {} };
}
const roots = { app: element('main'), status: element('div') };
global.document = { getElementById: id => (id === 'app' ? roots.app : roots.status), createElement: t => element(t), body: element('body') };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async () => { throw new Error('La prueba no permite red.'); };
const policy = require('../app.js');

const NOW = new Date(2026, 11, 20, 12).getTime();
const MISSION = { title: 'Mira el panel', predict: 'p', observe: 'Mira el panel desde fuera.', report: 'r', minutes: 5, mode: 'observar' };
const SECRET = 'CASO_RAPIDO_TEXTO_9912';

function goal(extra = {}) {
  const g = {
    id: 'goal-rapido', profile_id: 'perfil-r', goal: 'Pintura electrostática', domain_profile: 'engineering',
    nodes: [{ id: 'n1', name: 'Curado del polvo', outcome: 'Explicar', level: 0, prerequisites: [], kind: 'concept', probe: { prompt: 'p', kind: 'explanation' } }],
    learner: {}, reviews: [], lessons: {}, case_log: [], missions: [],
    coverage: [{ id: 'n1', name: 'Curado', status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] }],
    session: { mode: 'DIAGNOSTIC', node: 'n1', stack: [], tries: 0, hints: 0 },
    events: [], ...extra,
  };
  policy.setStoreForTests({ goals: [g], active: g.id });
  return g;
}
function all(el, pred, out = []) { if (pred(el)) out.push(el); for (const c of el.children || []) if (c && typeof c === 'object') all(c, pred, out); return out; }
const textareas = () => all(roots.app, e => e.type === 'textarea');
const button = name => all(roots.app, e => e.type === 'button' && e.textContent === name)[0];
const footprint = g => JSON.stringify({ coverage: g.coverage, learner: g.learner, evidence: g.events.filter(e => e.type === 'EVIDENCE').length });

let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log('ok  ' + name); } catch (e) { failures++; console.log('FAIL ' + name + '\n     ' + e.message); }
}

async function main() {
  await check('los campos de la función pura: «No sé todavía» no es causa', () => {
    const a = policy.caseQuickFields('La pintura no se adhiere', 'No sé todavía');
    assert.equal(a.root_cause_unknown, true);
    assert.equal(a.root_cause, '');
    assert.equal(a.title.length <= 80, true);
    const b = policy.caseQuickFields('La pintura no se adhiere', 'Humedad en el polvo');
    assert.equal(b.root_cause_unknown, false);
    assert.equal(b.root_cause, 'Humedad en el polvo');
  });

  await check('un caso con causa se guarda y entra al repaso', () => {
    const g = goal();
    policy.caseQuickGoto(g.id);
    const [what, why] = textareas();
    what.value = 'Piezas con poros en el cordón'; why.value = 'Polvo húmedo en la tolva';
    button('Guardar caso').onclick();
    assert.equal(g.case_log.length, 1);
    assert.ok(g.case_log[0].review, 'con causa hay repaso programado');
    assert.equal(g.case_log[0].root_cause, 'Polvo húmedo en la tolva');
  });

  await check('«No sé todavía» guarda el caso sin repaso', () => {
    const g = goal();
    policy.caseQuickGoto(g.id);
    const [what, why] = textareas();
    what.value = 'Color distinto en la última pieza';
    button('No sé todavía').onclick();
    assert.equal(why.value, 'No sé todavía');
    button('Guardar caso').onclick();
    assert.equal(g.case_log.length, 1);
    assert.equal(g.case_log[0].root_cause_unknown, true);
    assert.equal(g.case_log[0].review, null);
  });

  await check('sin qué pasó o sin causa no se guarda nada', () => {
    const g = goal();
    policy.caseQuickGoto(g.id);
    const [what, why] = textareas();
    what.value = '';
    why.value = 'algo';
    button('Guardar caso').onclick();
    assert.equal(g.case_log.length, 0);
    what.value = 'Algo pasó';
    why.value = '';
    button('Guardar caso').onclick();
    assert.equal(g.case_log.length, 0);
  });

  await check('«Completar» abre el formulario completo con lo escrito', () => {
    const g = goal();
    policy.caseQuickGoto(g.id);
    const [what, why] = textareas();
    what.value = SECRET; why.value = 'Causa escrita';
    button('Completar').onclick();
    assert.equal(g.case_log.length, 0, 'completar no guarda todavía');
    const filled = all(roots.app, e => e.value === SECRET).length;
    assert.ok(filled >= 1, 'el formulario completo recibe lo escrito en «¿Qué pasó?»');
    const cause = all(roots.app, e => e.value === 'Causa escrita').length;
    assert.ok(cause >= 1, 'y lo escrito en la causa');
    assert.ok(all(roots.app, e => e.type === 'button' && e.textContent === 'Guardar caso').length === 1, 'es el formulario completo, con su botón de guardar');
  });

  await check('«Guardar como caso» desde una misión marca la misión y no crea evidencia', () => {
    const g = goal({ missions: [{ id: 'm1', node_id: 'n1', place: 'trabajo', status: 'done', created_at: NOW - 1000, mission: MISSION, predicted: 'Subirá', observed: 'Bajó', verdict: 'different', why: null, saved_case: false }] });
    const before = footprint(g);
    policy.caseQuickGoto(g.id, { missionId: 'm1', prefill: { what: 'Esperaba: Subirá. Vi: Bajó', why: '' } });
    const [what, why] = textareas();
    assert.equal(what.value, 'Esperaba: Subirá. Vi: Bajó', 'lo que escribió el aprendiz llega prellenado, solo en el PC');
    why.value = 'Sensor sin calibrar';
    button('Guardar caso').onclick();
    assert.equal(g.case_log.length, 1);
    assert.equal(g.missions[0].saved_case, true);
    const ev = g.events.filter(e => e.type === 'MISSION_CASE_SAVED');
    assert.equal(ev.length, 1);
    assert.equal(ev[0].creates_evidence, false);
    assert.equal(footprint(g), before);
  });

  if (failures) { console.error(failures + ' prueba(s) fallaron'); process.exit(1); }
  console.log('OK: caso rápido (cliente): dos campos, sin causa sin repaso, misión marcada, sin evidencia.');
}
main().catch(e => { console.error(e); process.exit(1); });
