// Repetir la prueba con temas ya saltados: no se vuelven a preguntar, lo que se falla vuelve a la ruta y el resumen coincide con ella.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', className: '', children: [], style: {}, classList: { toggle() {}, add() {}, remove() {} }, append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, querySelector: () => null, querySelectorAll: () => [] }; }
global.document = { getElementById: () => element(), createElement: t => element(t), querySelectorAll: () => [], querySelector: () => null };
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem() {} };
const p = require('../app.js');
const AT = Date.now() - 3600000, IDS = ['a', 'b', 'c', 'd'];

// Cadena a → b → c → d en un área; `skip` ya saltados por una prueba anterior.
function goalOf(skip = [], extra = {}) {
  return { id: 'g', goal: 'M', nodes: IDS.map((id, i) => ({ id, name: 'Tema ' + id, outcome: 'o', level: i + 1, prerequisites: i ? [IDS[i - 1]] : [], probe: { prompt: 'p', reference: 'r', kind: 'explanation', observable_dimensions: ['conceptual'] } })),
    coverage: IDS.map(id => ({ id, name: id, prerequisites: [], dimensions: [{ id: 'conceptual', name: 'c', required: true, evidence: [] }] })),
    areas: [{ id: 'area-1', name: 'Uno', status: 'expanded', node_ids: IDS }],
    events: skip.map(id => ({ type: 'PLACEMENT_SKIP', node_id: id, basis: 'probed', at: AT })),
    reviews: skip.map(id => ({ id, due: AT + 86400000, step: 0, question: null, history: [], origin_attempt_id: null })),
    lessons: {}, learner: {}, contextStack: [], placement: { version: 'placement_v1', status: 'done', finished_at: AT, summary: {}, answers: [] },
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 }, ...extra };
}
const answer = (g, id, status) => g.placement.answers.push({ node_id: id, status, learner_confidence: 90, at: Date.now() });
const names = xs => xs.map(n => n.id);
const ids = (g, type) => g.events.filter(e => e.type === type).map(e => e.node_id);

for (const area of ['area-1', null]) { // la prueba por área y «Diagnosticar lo que ya sé»
  // No vuelve a preguntar lo ya saltado.
  let g = goalOf(['a', 'b']);
  p.startPlacement(g, area);
  assert.ok(['c', 'd'].includes(p.nextPlacementNode(g).id ?? p.nextPlacementNode(g)), 'pregunta lo que no se sabe');
  assert.deepEqual([p.placementStatuses(g).a, p.placementStatuses(g).c], ['placed', 'unprobed']);

  // Salir sin responder: el resumen dice lo mismo que hace la ruta.
  p.finishPlacement(g, 'learner_stopped', false);
  let sum = p.placementSummary(g);
  assert.deepEqual([names(sum.learn), names(sum.placed)], [['c', 'd'], ['a', 'b']]);
  for (const n of sum.learn) assert.equal(p.curriculumContinued(g, n.id), false);
  for (const n of sum.placed) assert.equal(p.curriculumContinued(g, n.id), true);
  assert.deepEqual([ids(g, 'PLACEMENT_SKIP'), g.reviews.length], [['a', 'b'], 2], 'no repite saltos ni repasos');

  // Fallar algo en lo que se apoya un tema saltado lo pone en duda: se pregunta, y si se falla vuelve a la ruta.
  g = goalOf(['c', 'd']);
  p.startPlacement(g, area);
  answer(g, 'b', 'MISCONCEPTION');
  assert.deepEqual([p.placementStatuses(g).c, p.placementStatuses(g).d], ['conflict', 'conflict']);
  answer(g, 'c', 'MISCONCEPTION'); answer(g, 'd', 'MISCONCEPTION'); answer(g, 'a', 'UNKNOWN');
  const out = p.finishPlacement(g, 'resolved', false);
  assert.deepEqual(ids(g, 'PLACEMENT_SKIP_REVOKED'), ['c', 'd']);
  for (const id of ['c', 'd']) assert.equal(p.curriculumContinued(g, id), false, id + ' se enseña');
  assert.deepEqual(g.reviews, [], 'no queda un repaso de algo que aún no se ha enseñado');
  assert.equal(out.start, 'a');
  assert.deepEqual(names(p.placementSummary(g).learn), IDS);

  // Una prueba posterior que sí lo acierta puede volver a saltarlo.
  p.startPlacement(g, area);
  answer(g, 'd', 'CORRECT'); answer(g, 'c', 'CORRECT'); answer(g, 'b', 'CORRECT'); answer(g, 'a', 'CORRECT');
  g.placement.production = { status: 'none', node_ids: [], items: {} };
  p.finishPlacement(g, 'resolved', false);
  for (const id of IDS) assert.equal(p.curriculumContinued(g, id), true, id + ' se salta de nuevo');
}

// Cadena a → b → c → d con d saltado, «No sé» en c y terminar: por d no se preguntó, así que sigue saltado y con su repaso.
for (const area of ['area-1', null]) {
  const h = goalOf(['d']);
  p.startPlacement(h, area); answer(h, 'c', 'UNKNOWN');
  assert.equal(p.placementStatuses(h).d, 'conflict', 'si la prueba sigue, sí se pregunta');
  p.finishPlacement(h, 'learner_stopped', false);
  assert.equal(p.curriculumContinued(h, 'd'), true);
  assert.deepEqual([ids(h, 'PLACEMENT_SKIP_REVOKED'), h.reviews.map(r => r.id)], [[], ['d']]);
  assert.deepEqual([names(p.placementSummary(h).placed), names(p.placementSummary(h).learn)], [['d'], ['a', 'b', 'c']]);
}

// Acertar un tema puesto en duda no le quita lo que tenía, aunque no se confirme por escrito.
let g = goalOf(['d']);
p.startPlacement(g, 'area-1'); answer(g, 'a', 'MISCONCEPTION'); answer(g, 'd', 'CORRECT');
p.finishPlacement(g, 'learner_stopped', false);
assert.equal(p.curriculumContinued(g, 'd'), true);
assert.ok(!names(p.placementSummary(g).learn).includes('d'));

// Un tema continuado sin evidencia también vuelve si se falla.
g = goalOf(); g.events.push({ type: 'CURRICULUM_CONTINUED', node_id: 'b', at: AT });
p.startPlacement(g, 'area-1'); answer(g, 'a', 'MISCONCEPTION'); answer(g, 'b', 'MISCONCEPTION');
p.finishPlacement(g, 'resolved', false);
assert.equal(p.curriculumContinued(g, 'b'), false);
g.events.push({ type: 'CURRICULUM_CONTINUED', node_id: 'b', at: Date.now() });
assert.equal(p.curriculumContinued(g, 'b'), true, 'estudiarlo y continuar después vuelve a contar');

// Datos guardados antes del arreglo: la prueba falló el tema pero el salto quedó puesto.
g = goalOf(['a', 'b']); g.placement = { ...g.placement, finished_at: AT + 1000, summary: { a: 'held', b: 'gap' } };
assert.deepEqual([p.placementSkipped(g, 'a'), p.placementSkipped(g, 'b')], [true, false]);

assert.ok(p.startPlacement(g, 'area-1') && p.finishPlacement(g, 'learner_stopped', false));
assert.equal(p.curriculumContinued(g, 'b'), false, 'el fallo antiguo sobrevive a otra prueba que se abandona');
assert.ok(names(p.placementSummary(g).learn).includes('b'));

// El selector de la siguiente actividad también respeta el retiro.
g = goalOf(); g.events.push({ type: 'CURRICULUM_CONTINUED', node_id: 'a', at: AT });
p.startPlacement(g, 'area-1'); answer(g, 'a', 'MISCONCEPTION'); p.finishPlacement(g, 'resolved', false);
assert.equal(p.selectTutorAction(g, Date.now(), {}).node_id, 'a');

// Fallado mientras un repaso de prerrequisito tenía el salto en pausa: el salto no revive al cerrarse ese repaso.
g = goalOf(['b']); const repaso = { type: 'PREREQUISITE_REVIEW', proposal_id: 'x', source_node_id: 'c', prerequisite_node_id: 'b', at: AT };
g.events.push(repaso); p.startPlacement(g, 'area-1'); answer(g, 'b', 'MISCONCEPTION'); p.finishPlacement(g, 'resolved', false);
g.events = g.events.filter(e => e !== repaso);
p.startPlacement(g, 'area-1'); p.finishPlacement(g, 'learner_stopped', false);
assert.equal(p.curriculumContinued(g, 'b'), false);

// Prueba que estaba a medias al actualizar: sin `placed_nodes` el resumen también coincide.
g = goalOf(['a', 'b']); p.startPlacement(g, 'area-1'); delete g.placement.placed_nodes; p.finishPlacement(g, 'learner_stopped', false);
assert.deepEqual([names(p.placementSummary(g).learn), names(p.placementSummary(g).placed)], [['c', 'd'], ['a', 'b']]);

// Lo ya saltado no gasta las confirmaciones por escrito de lo que sí se pregunta.
g = goalOf(['c', 'd']); p.startPlacement(g, 'area-1');
assert.deepEqual(g.placement.production.node_ids, ['b']);

assert.equal(p.placementHasUnknown(goalOf(IDS)), false, 'sin nada que preguntar no se ofrece el diagnóstico');
assert.equal(p.placementHasUnknown(goalOf(['a'])), true);
assert.ok(!g.events.some(e => e.type === 'EVIDENCE'));
console.log('placement_repeat.test.js OK');
process.exit(0);
