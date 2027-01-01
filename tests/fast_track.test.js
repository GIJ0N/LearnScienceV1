// fast_track_v1: prueba por área, «Ponme a prueba» y sesión intensiva (reglas; el recorrido real está en browser_avanzar).
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', className: '', disabled: false, children: [], style: {}, dataset: {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, focus() {}, scrollIntoView() {} }; }
global.document = { getElementById: () => element(), createElement: t => element(t), body: element(), querySelectorAll: () => [], querySelector: () => null, addEventListener() {} };
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem() {} };
global.fetch = async () => ({ ok: false, json: async () => ({}) });
console.error = () => {}; // la lección pedida al final no tiene servidor: es esperado
const p = require('../app.js');
const DAY = 86400000, NOW = Date.now();
const all = b => (b.textContent || '') + ' ' + (b.children || []).map(all).join(' ');
const buttons = b => (b.children || []).flatMap(c => [...(c.type === 'button' ? [c.textContent] : []), ...buttons(c)]);

let n = 0;
const ok = (id, dim, extra = {}) => { n += 1; return { type: 'EVIDENCE', node_id: id, evidence_role: 'learning', phase: 'CONFIRMATION', result: 'CORRECT', status: 'CORRECT', is_independent: true, help_used: 0, attempt_id: 'at' + n, activity_id: 'ac' + n, evidence_id: 'ev' + n, observed_dimensions: [dim], question: { prompt: 'Pregunta ' + n }, timestamp: NOW - 60000 + n, trust_policy_version: 'open_answer_trust_v1', evaluator_trust: 'model_single', ...extra }; };
function goalOf() {
  const nodes = [], coverage = [];
  for (const [area, count] of [['area-1', 2], ['area-2', 4]]) for (let i = 1; i <= count; i++) {
    const id = `${area}-n${i}`;
    nodes.push({ id, name: id, outcome: 'o', level: i, prerequisites: i > 1 ? [`${area}-n${i - 1}`] : [], probe: { prompt: '¿' + id + '?', reference: 'r', kind: 'explanation', observable_dimensions: ['conceptual'] } });
    coverage.push({ id, name: id, prerequisites: [], dimensions: ['conceptual', 'direct_application'].map(d => ({ id: d, name: d, required: true, evidence: [] })) });
  }
  const ids = a => nodes.filter(x => x.id.startsWith(a)).map(x => x.id);
  return { id: 'g', goal: 'Meta', depth: 'experto', nodes, coverage, reviews: [], events: [], lessons: {}, learner: {}, contextStack: [], session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
    areas: [{ id: 'area-1', name: 'Uno', status: 'expanded', node_ids: ids('area-1') }, { id: 'area-2', name: 'Dos', status: 'expanded', node_ids: ids('area-2') }, { id: 'area-3', name: 'Tres', status: 'pending', node_ids: [] }] };
}
function load(goal) { p.setProfileForTests({ profile_id: 'p' }); p.setStoreForTests({ goals: [goal], active: goal.id, goal_id: goal.id, current: 0 }); return goal; }
const give = (goal, e) => { goal.events.push(e); goal.coverage.find(c => c.id === e.node_id).dimensions.find(d => e.observed_dimensions.includes(d.id)).evidence.push(e); return e; };

// --- área: alcance ---
let g = load(goalOf());
g.placement = { version: 'placement_v1', status: 'active', area_id: 'area-2', answers: [], items: {}, productions: [] };
assert.deepEqual(p.placementScope(g).map(x => x.id).sort(), g.areas[1].node_ids, 'solo pregunta temas del área');
g.placement.area_id = undefined;
assert.equal(p.placementScope(g).length, 6, 'sin área: toda la meta, como antes');
g.placement = { version: 'placement_v1', status: 'done', area_id: 'area-2', answers: [{}], skipped: ['area-2-n1', 'area-1-n1'], summary: { 'area-1-n1': 'inferred_held', 'area-1-n2': 'unprobed', 'area-2-n1': 'held', 'area-2-n2': 'gap', 'area-2-n3': 'inferred_gap', 'area-2-n4': 'inferred_gap' } };
const sum = p.placementSummary(g);
assert.deepEqual(sum.learn.map(x => x.id), ['area-2-n2', 'area-2-n3', 'area-2-n4'], 'no promete reforzar temas de otra área que no se preguntaron');
assert.deepEqual(sum.inferred.map(x => x.id), ['area-1-n1'], 'sí dice lo que se saltó fuera del área');

// --- área: cuándo se ofrece ---
g = load(goalOf()); g.placement = { status: 'declined' };
assert.equal(p.areaProbeAvailable(g, g.areas[1]), true);
assert.equal(p.areaProbeAvailable(g, g.areas[2]), true, 'sin abrir: se abre y se comprueba');
assert.equal(p.areaProbeOffer(g, 'area-1-n1'), null, 'la primera área ya tuvo el diagnóstico inicial');
assert.match(all(p.areaProbeOffer(g, 'area-2-n1')), /área nueva: Dos/);
g.area_probe_seen = ['area-2'];
assert.equal(p.areaProbeOffer(g, 'area-2-n1'), null, 'se ofrece una sola vez');
g.placement = { status: 'active' };
assert.equal(p.areaProbeAvailable(g, g.areas[1]), false, 'nunca pisa un diagnóstico en curso');
g.placement = { status: 'declined' }; g.contextStack = [{ context_id: 'c', status: 'ACTIVE' }];
assert.equal(p.areaProbeAvailable(g, g.areas[1]), false, 'ni una reparación abierta');

// --- Ponme a prueba ---
const id = 'area-1-n1';
g = load(goalOf()); g.placement = { status: 'declined' };
assert.equal(p.canQuickTest(g, id), true);
assert.equal(p.confirmationLimit({ purpose: 'test' }), 6);
assert.equal(p.confirmationLimit({}), 3, 'las demás comprobaciones conservan su límite');
assert.equal(p.quickTestTarget(g, id), 'conceptual');
give(g, ok(id, 'conceptual')); give(g, ok(id, 'conceptual'));
assert.equal(p.quickTestTarget(g, id), 'direct_application', 'no repite una dimensión que solo espera el problema escrito');

// Sin problema escrito posible, la prueba termina por confirmar: nunca da el tema por aprendido.
give(g, ok(id, 'direct_application')); give(g, ok(id, 'direct_application'));
g.events.push({ type: 'ANCHOR_UNAVAILABLE', node_id: id, at: NOW });
g.session = { ...g.session, mode: 'CONFIRMATION', node: id, confirmation: { node_id: id, attempts: 4, purpose: 'test', question: null, started_at: NOW - 100000 } };
let box = element();
assert.equal(p.quickTestStep(box, g, g.nodes[0]), true);
assert.match(all(box), /Prueba terminada/); assert.doesNotMatch(all(box), /superada/i);
assert.deepEqual(buttons(box), ['Seguir', 'Ver la lección']);

// Seis respuestas inciertas, sin ningún acierto: no se dice «respondiste bien» ni se continúa; va a la lección.
g = load(goalOf()); g.placement = { status: 'declined' };
g.session = { ...g.session, mode: 'CONFIRMATION', node: id, confirmation: { node_id: id, attempts: 6, purpose: 'test', question: null, started_at: NOW - 100000 } };
p.quickTestStep(element(), g, g.nodes[0]);
assert.equal(g.session.mode, 'TEACH');
assert.ok(!g.events.some(e => e.type === 'CURRICULUM_CONTINUED'));

// Dejar la prueba: el tema queda como estaba y no se pierde el tema padre.
g = load(goalOf()); g.placement = { status: 'declined' }; g.session.stack = ['area-1-n2'];
p.startQuickTest(g, id);
assert.deepEqual([g.session.confirmation.purpose, g.session.stack], ['test', ['area-1-n2']]);
p.quickTestLeave(g);
assert.deepEqual([g.session.mode, g.session.node, g.session.confirmation], ['DIAGNOSTIC', null, null]);
assert.ok(!g.events.some(e => ['CURRICULUM_CONTINUED', 'EVIDENCE'].includes(e.type)));

// Quien eligió «empezar desde el principio» no pierde esa elección al comprobar un área.
g = load(goalOf()); g.start_level = 'cero'; g.placement = { status: 'declined' };
p.startPlacement(g, 'area-2'); p.finishPlacement(g, 'learner_stopped', false);
assert.deepEqual([g.placement.status, g.placement.from_start], ['done', true]);

// Problema escrito fallado durante la prueba: a la lección, no a otra pregunta.
g = load(goalOf()); g.placement = { status: 'declined' };
g.session = { ...g.session, mode: 'CONFIRMATION', node: id, confirmation: { node_id: id, attempts: 2, purpose: 'test', question: null, started_at: NOW - 100000, written_tried: true } };
give(g, ok(id, 'direct_application', { result: 'MISCONCEPTION', status: 'MISCONCEPTION', purpose: 'anchor', evaluator_trust: 'deterministic', counts_as_learning_failure: true }));
assert.equal(p.quickTestStep(element(), g, g.nodes[0]), true);
assert.deepEqual([g.session.mode, g.session.node, g.session.confirmation], ['TEACH', id, null]);
assert.equal(g.events.at(-1).type === 'QUICK_TEST_ENDED' || g.events.some(e => e.type === 'QUICK_TEST_ENDED' && e.outcome === 'teach'), true);

// --- intensiva ---
g = load(goalOf()); g.placement = { status: 'declined' };
for (const [i, x] of g.nodes.entries()) g.reviews.push({ id: x.id, due: NOW - (i + 1) * 3600000, step: 0, history: [] });
for (const day of [0, 1]) {
  const plan = p.intensivePlan(g, NOW + day * DAY), kinds = plan.map(b => b.kind);
  assert.ok(kinds.filter(k => k === 'review').length > 2 && kinds.filter(k => k === 'review').length <= 4, 'más repasos que la sesión corta, con tope');
  assert.equal(kinds.filter(k => k === 'learn').length, 2, 'dos temas, en días pares e impares');
}
assert.equal(p.intensivePlan(g, NOW, { lowQuota: true }).filter(b => b.kind === 'learn').length, 1, 'con poca cuota no promete dos temas');
assert.equal(p.intensiveToday(g), false, 'nunca se activa sola');
assert.equal(p.intensiveOffered(g), true);
p.makeIntensive(g, NOW);
assert.equal(p.intensiveToday(g), true);
assert.equal(p.intensiveToday(g, NOW + DAY), false, 'solo vale para hoy');
assert.equal(p.intensiveOffered(g), false, 'no reemplaza un plan a medias');
assert.ok(!g.events.some(e => e.type === 'EVIDENCE'), 'planear no crea evidencia');
console.log('fast_track.test.js OK');
process.exit(0);
