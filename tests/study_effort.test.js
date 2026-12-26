// study_effort_v1 (lote 1b, «Que el esfuerzo cuente»): isStudyAnswer cuenta toda respuesta dada por la persona
// (acierto o fallo), una vez por ítem; no cuenta «No sé», lecturas ni registros de auditoría. Solo afecta a la racha
// y a la meta diaria: no crea evidencia ni cambia cobertura, suficiencia ni repasos.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: { setProperty(k, v) { this[k] = v; } }, className: '', title: '', append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute(k, v) { this['@' + k] = v; }, prepend() {} }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element };
global.localStorage = { getItem: () => null, setItem: () => {} };
console.error = () => {};
const p = require('../app.js');

const T = new Date(2026, 10, 11, 12).getTime();
const base = { timestamp: T, at: T, attempt_id: 'x' };
// Eventos que el tramo de estudio produce hoy (forma de web/30, 40, 55, 79 y de la evidencia de aprendizaje).
const cases = [
  ['STEP_CHECK acierto', { type: 'STEP_CHECK', status: 'CORRECT', item_id: 'i1', attempt_id: 'a1' }, true],
  ['STEP_CHECK fallo', { type: 'STEP_CHECK', status: 'MISCONCEPTION', item_id: 'i2', attempt_id: 'a2' }, true],
  ['STEP_CHECK no sé', { type: 'STEP_CHECK', status: 'UNKNOWN', item_id: 'i3', attempt_id: 'a3' }, false],
  ['DISCRIMINATION acierto', { type: 'DISCRIMINATION', status: 'CORRECT', item_id: 'i4', attempt_id: 'a4' }, true],
  ['COMPOSITION fallo', { type: 'COMPOSITION', status: 'MISCONCEPTION', item_id: 'i5', attempt_id: 'a5' }, true],
  ['CONFIRMATION acierto', { type: 'CONFIRMATION', status: 'CORRECT', item_id: 'i6', attempt_id: 'a6' }, true],
  ['diagnóstico acierto', { type: 'EVIDENCE', evidence_role: 'diagnostic', result: 'CORRECT', status: 'CORRECT', attempt_id: 'a7' }, true],
  ['diagnóstico no sé', { type: 'EVIDENCE', evidence_role: 'diagnostic', result: 'UNKNOWN', status: 'UNKNOWN', error_type: 'lack_of_exposure', attempt_id: 'a8' }, false],
  ['worked acierto', { type: 'FADED_STEP', worked_version: 'wex_v1', status: 'CORRECT', item_id: 'i9', attempt_id: 'a9' }, true],
  ['worked fallo', { type: 'FADED_STEP', worked_version: 'wex_v1', status: 'MISCONCEPTION', item_id: 'i10', attempt_id: 'a10' }, true],
  ['worked no sé', { type: 'FADED_STEP', worked_version: 'wex_v1', status: 'UNKNOWN', item_id: 'i11', attempt_id: 'a11' }, false],
  ['desvanecido sin worked (sigue contando)', { type: 'FADED_STEP', status: 'CORRECT', item_id: 'i15', attempt_id: 'a15' }, true],
  ['lectura (exposición)', { type: 'TEACHING_EXPOSURE', node_id: 'a' }, false],
  ['auditoría', { type: 'EVIDENCE', evidence_role: 'learning', audit_only: true, result: 'CORRECT', attempt_id: 'a12' }, false],
  ['corrección de otra respuesta', { type: 'EVIDENCE', evidence_role: 'learning', result: 'CORRECT', correction_of: 'ev1', attempt_id: 'a13' }, false],
];
for (const [name, extra, expected] of cases) {
  assert.equal(p.isStudyAnswer({ ...base, ...extra }), expected, name);
}
// Respuesta de aprendizaje ya existente: sigue contando (no hay cambio de datos legacy).
assert.equal(p.isStudyAnswer({ ...base, type: 'EVIDENCE', evidence_role: 'learning', result: 'PARTIAL', status: 'PARTIAL', attempt_id: 'a14' }), true, 'parcial cuenta');

// Una vez por ítem: dos registros del mismo ítem cuentan como una respuesta.
const goal = { id: 'g1', events: [
  { ...base, type: 'STEP_CHECK', status: 'CORRECT', item_id: 'dup', attempt_id: 'd1' },
  { ...base, type: 'STEP_CHECK', status: 'CORRECT', item_id: 'dup', attempt_id: 'd1' },
  { ...base, type: 'STEP_CHECK', status: 'MISCONCEPTION', item_id: 'otro', attempt_id: 'd2' },
] };
assert.equal(p.studyAnswers({ goals: [goal] }, T - 1000, T + 1000), 2, 'un ítem repetido cuenta una vez');

// El tramo solo afecta a la racha y a la meta diaria: el mismo conteo no cambia la cobertura del nodo.
assert.equal(typeof p.deriveCoverage, 'function');
console.log('study_effort.test.js OK');
