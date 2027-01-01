// Lote «confianza y medición»: tiempo hasta dominar (derivado, sin evidencia nueva) y aviso «Sin revisar».
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', className: '', disabled: false, children: [], append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {} }; }
global.document = { getElementById: () => element(), createElement: t => element(t) };
global.localStorage = { getItem: () => null, setItem: () => {} };
const p = require('../app.js');
const MIN = 60000, DAY = 86400000, T0 = Date.UTC(2026, 10, 10, 18);
const text = b => b.children.map(c => c.textContent).join(' ');

// --- tiempo hasta dominar ---
let n = 0;
const ok = (id, at, extra = {}) => { n += 1; return { type: 'EVIDENCE', node_id: id, evidence_role: 'learning', phase: 'INDEPENDENT', result: 'CORRECT', status: 'CORRECT', is_independent: true, help_used: 0, corrected: false, attempt_id: 'at' + n, activity_id: 'ac' + n, evidence_id: 'ev' + n, observed_dimensions: ['conceptual'], question: { prompt: 'Pregunta distinta ' + n }, timestamp: at, ...extra }; };
const written = { evaluator_trust: 'deterministic', evaluator_version: 'local-production-v1', production_kind: 'numeric' };
const teach = (id, at) => ({ type: 'TEACHING_EXPOSURE', node_id: id, at });
function goalOf(topics, extraEvents = []) {
  const events = [], nodes = [], coverage = [];
  for (const [id, evs] of Object.entries(topics)) {
    nodes.push({ id, name: 'Tema ' + id, prerequisites: [] });
    coverage.push({ id, name: id, prerequisites: [], dimensions: [{ id: 'conceptual', name: 'c', required: true, evidence: evs.filter(e => e.type === 'EVIDENCE' && e.evidence_role !== 'diagnostic') }] });
    events.push(...evs);
  }
  return { id: 'g', goal: 'M', nodes, coverage, reviews: [], events: [...events, ...extraEvents].sort((a, b) => (a.timestamp ?? a.at) - (b.timestamp ?? b.at)) };
}
const diag = { ...ok('a', T0 - 5 * DAY), evidence_role: 'diagnostic', phase: 'DIAGNOSTIC' };
const goal = goalOf({
  a: [diag, teach('a', T0), ok('a', T0 + 4 * MIN), ok('a', T0 + 9 * MIN), ok('a', T0 + 3 * DAY, written)],
  b: [teach('b', T0 + 60 * MIN), ok('b', T0 + 62 * MIN)],
}, [teach('otro', T0 + 6 * MIN)]);
const before = JSON.stringify(goal), topics = p.masteryTimes(goal);
assert.equal(JSON.stringify(goal), before, 'solo lectura');
assert.deepEqual(topics.map(t => t.node_id), ['a'], 'un tema sin evidencia suficiente no aparece');
const a = topics[0];
assert.equal(a.answers, 2);
assert.equal(a.minutes, 7, '4 min + 3 min; los 2 min de otro tema no cuentan');
assert.equal(Math.round(a.days_to_enough * 1440), 9, 'el diagnóstico no pone en marcha el reloj');
assert.equal(a.days_to_confirmed, 3);

// Una pausa larga no es estudio.
const pausa = p.masteryTimes(goalOf({ a: [teach('a', T0), ok('a', T0 + 4 * MIN), ok('a', T0 + 5 * 60 * MIN)] }))[0];
assert.equal(pausa.minutes, 4);
assert.equal(pausa.days_to_confirmed, null);
// Con ayuda, fallido o sin fecha no se inventa dominio ni tiempo.
assert.deepEqual(p.masteryTimes(goalOf({ a: [teach('a', T0), ok('a', T0 + MIN, { is_independent: false }), ok('a', T0 + 2 * MIN)] })), []);
assert.deepEqual(p.masteryTimes(goalOf({ a: [teach('a', T0), ok('a', undefined), ok('a', T0 + 2 * MIN)] })), []);
assert.deepEqual(p.masteryTimes({}), []);
// El informe lo muestra y no promete una media con pocos temas.
const lines = p.masteryLines(p.usageReport(goal, T0 + 4 * DAY).mastery).join('\n');
assert.match(lines, /Tema a: 7 min, 2 respuestas, confirmado en 3 días/);
assert.doesNotMatch(lines, /Lo típico/);
assert.match(p.masteryLines(p.usageReport({}, T0).mastery)[0], /aún no hay temas/);

// --- «Sin revisar» ---
const show = (...checks) => { const b = element(); p.uncheckedNote(b, ...checks); return text(b); };
assert.match(show({ checked: false }), /Sin revisar/);
assert.match(show({ checked: true }, { checked: false }), /Sin revisar/, 'si una parte no se revisó, se dice');
assert.match(show({ checked: 'partial' }), /solo en parte/);
for (const c of [{ checked: true }, { checked: null }, null, undefined]) assert.equal(show(c), '', 'sin dato no se afirma nada');
const area = check => { const b = element(); p.areaCheckNote(b, { nodes: [{ id: 'n1', name: 'Anclaje' }] }, { content_check: check }); return text(b); };
assert.match(area({ checked: true, issues: 1, flagged: ['n1'] }), /dudas en: Anclaje/);
assert.match(area({ checked: true, issues: 1, flagged: [] }), /dudas en esta área/);
assert.match(area({ checked: false, issues: 0, flagged: [] }), /Sin revisar/);
assert.equal(area(undefined), '');
const { nodeCheck, savedCheck } = p;
const meta = check => ({ areas: [{ id: 'area-1', name: 'Anclaje', status: 'expanded', node_ids: ['n1', 'n2'], content_check: check }], lessons: {} });
assert.match(show(nodeCheck(meta({ checked: true, issues: 1, flagged: ['n1'] }), 'n1')), /dudas/);
assert.equal(show(nodeCheck(meta({ checked: true, issues: 1, flagged: ['n1'] }), 'n2')), '', 'la duda es de otro tema');
assert.match(show(nodeCheck(meta({ checked: true, issues: 1, flagged: [] }), 'n2')), /dudas/, 'duda general del área');
assert.match(show(nodeCheck(meta({ checked: false, issues: 0, flagged: [] }), 'n2')), /Sin revisar/);
assert.equal(nodeCheck({ areas: [] }, 'n1'), null);
const probe = { prompt: 'x' };
assert.match(show(savedCheck(meta({ checked: false }), 'n1', probe)), /Sin revisar/, 'pregunta del mapa usada como repaso');
console.log('confianza_medicion.test.js OK');
