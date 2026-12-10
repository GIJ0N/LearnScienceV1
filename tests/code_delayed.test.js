// code_practice_v1 + delayed_mastery_v1: la evidencia de código confirma lo diferido solo con las reglas de escritura
// determinista (evaluador code-tests-v1, ≥4 casos, sin ayuda, otro día con 8 h). Zona horaria fija.
process.env.TZ = 'America/Mexico_City';
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...xs) { this.children.push(...xs); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...xs) { this.children = xs; }, setAttribute() {}, addEventListener() {}, classList: { add() {}, remove() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id] || element('main'), createElement: element };
global.localStorage = { getItem: () => null, setItem() {} };
global.confirm = () => true;
global.fetch = async route => { throw Error('Ruta inesperada ' + route); };
const p = require('../app.js');

// America/Mexico_City: UTC-6 fijo desde 2022.
const mx = (d, h = 0, mi = 0) => Date.UTC(2026, 10, d, h + 6, mi);
p.setClockForTests(() => mx(20, 12));

let seq = 0;
// Evento de escritura por código, con la forma que deja codeEvidenceEvent + commitRecord.
function codeEv(at, extra = {}) {
  seq++;
  return {
    type: 'EVIDENCE', evidence_id: 'c' + seq, attempt_id: 'code-att' + seq, activity_id: 'code-item' + seq, node_id: 'a', phase: 'INDEPENDENT',
    result: 'CORRECT', status: 'CORRECT', is_independent: true, help_used: 0, observed_dimensions: ['procedure'],
    question: { prompt: 'Escribe la función ' + seq + ' [item' + seq + ']' }, timestamp: at, evidence_role: 'learning', difficulty_band: 'standard',
    evaluator_trust: 'deterministic', evaluator_version: 'code-tests-v1', production_kind: 'code_tests', code_cases: 4, purpose: 'practice', ...extra,
  };
}
const teach = (at) => ({ type: 'TEACHING_EXPOSURE', node_id: 'a', at, policy_version: 'retrieval_gap_v1' });
const nodes = () => [{ id: 'a', name: 'Tema A', level: 0, prerequisites: [], outcome: 'Escribir' }, { id: 'b', name: 'Tema B', level: 1, prerequisites: [], outcome: 'Escribir' }];
function goalOf(events) {
  const evidence = events.filter(e => e.type === 'EVIDENCE' && e.node_id === 'a');
  return { id: 'g', profile_id: 'profile-test', goal: 'Meta', nodes: nodes(), learner: {}, reviews: [], lessons: {}, events, coverage: [{ id: 'a', name: 'Tema A', dimensions: [{ id: 'procedure', name: 'Procedimiento', required: true, evidence }] }], session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 } };
}
const verified = events => p.verified(goalOf(events), 'a');
const DAY1 = [teach(mx(10, 9)), codeEv(mx(10, 10))];

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('  ok - ' + name); } catch (error) { failures++; console.error('  FAIL - ' + name + ': ' + error.message); }
}

console.log('# regla de escritura determinista para código');
check('code-tests-v1 con 4 o más casos cuenta', () => assert.equal(p.writtenDeterministic(codeEv(1)), true));
check('con 3 casos no cuenta', () => assert.equal(p.writtenDeterministic(codeEv(1, { code_cases: 3 })), false));
check('otro evaluador no cuenta', () => assert.equal(p.writtenDeterministic(codeEv(1, { evaluator_version: 'otro-v1' })), false));
check('confianza de modelo no cuenta', () => assert.equal(p.writtenDeterministic(codeEv(1, { evaluator_trust: 'model_single' })), false));
check('predecir nunca confirma', () => assert.equal(p.writtenDeterministic(codeEv(1, { production_kind: 'predict' })), false));
check('ordenar líneas nunca confirma', () => assert.equal(p.writtenDeterministic(codeEv(1, { production_kind: 'parsons' })), false));

console.log('# confirmación diferida con código');
check('un acierto por la mañana y otro al día siguiente (8 h o más) confirma', () => {
  assert.equal(verified([...DAY1, codeEv(mx(11, 10))]), true);
});
check('dos aciertos el mismo día no confirman', () => {
  assert.equal(verified([teach(mx(10, 9)), codeEv(mx(10, 10)), codeEv(mx(10, 11))]), false);
});
check('el acierto del día siguiente con ayuda no confirma', () => {
  assert.equal(verified([...DAY1, codeEv(mx(11, 10), { help_used: 1 })]), false);
});
check('el acierto con menos de 4 casos no confirma', () => {
  assert.equal(verified([...DAY1, codeEv(mx(11, 10), { code_cases: 3 })]), false);
});
check('otro evaluador no confirma aunque sea otro día', () => {
  assert.equal(verified([...DAY1, codeEv(mx(11, 10), { evaluator_version: 'otro-v1' })]), false);
});
check('una predicción de salida no confirma aunque sea otro día', () => {
  assert.equal(verified([...DAY1, codeEv(mx(11, 10), { production_kind: 'predict' })]), false);
});

console.log('# cada ítem cuenta por separado');
check('dos ítems de código distintos cuentan como dos éxitos', () => {
  const g = goalOf([]);
  const node = g.nodes[0];
  const first = p.codeEvidenceEvent(g, node, { status: 'CORRECT', evidence_eligible: true, code_cases: 4, help_used: 0 }, 'att-1', 'x', null, { item_id: 'code-1', prompt: 'Escribe suma' });
  const second = p.codeEvidenceEvent(g, node, { status: 'CORRECT', evidence_eligible: true, code_cases: 4, help_used: 0 }, 'att-2', 'y', null, { item_id: 'code-2', prompt: 'Escribe resta' });
  assert.ok(first && second, 'ambos eventos se preparan');
  const successes = p.independentSuccesses({ id: 'procedure', evidence: [first.event, second.event] });
  assert.equal(successes.length, 2);
});
check('el mismo enunciado con ítems distintos no se fusiona', () => {
  const g = goalOf([]);
  const node = g.nodes[0];
  const ok = { status: 'CORRECT', evidence_eligible: true, code_cases: 4, help_used: 0 };
  const a = p.codeEvidenceEvent(g, node, ok, 'att-3', 'x', null, { item_id: 'code-3', prompt: 'Escribe la función' });
  const b = p.codeEvidenceEvent(g, node, ok, 'att-4', 'x', null, { item_id: 'code-4', prompt: 'Escribe la función' });
  assert.equal(p.independentSuccesses({ id: 'procedure', evidence: [a.event, b.event] }).length, 2);
});

if (failures) { process.exitCode = 1; console.error(failures + ' fallo(s).'); }
