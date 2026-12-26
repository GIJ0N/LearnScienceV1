// desde_cero_start_v1: meta «Desde cero» + «Empezar desde el principio» abre el primer tema enseñando,
// sin pregunta abierta de diagnóstico previa, y no crea evidencia.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', disabled: false, children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element('main'), status: element() };
global.document = { getElementById: id => roots[id], createElement: element };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.fetch = async () => ({ ok: false, json: async () => ({ error: 'sin ruta en la prueba' }) });
const p = require('../app.js');
const q = (prompt, reference) => ({ prompt, reference, kind: 'explanation', observable_dimensions: ['conceptual'] });
function goal(extra = {}) {
  return {
    id: 'goal-zero', profile_id: 'profile-test', goal: 'Álgebra lineal', start_level: 'cero',
    nodes: [{ id: 'n0', name: 'Subespacios', outcome: 'Reconocer subespacios', level: 0, prerequisites: [], kind: 'concept', probe: q('¿Qué es un subespacio?', 'Un subconjunto cerrado') }],
    learner: {}, coverage: [{ id: 'n0', name: 'Subespacios', status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', required: true, status: 'UNKNOWN', evidence: [] }] }],
    events: [], reviews: [], lessons: {}, repairEpisodes: [], contextStack: [],
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], stage: 'teach', tries: 0, hints: 0 },
    placement: { status: 'declined', version: 1, finished_at: 1 }, ...extra,
  };
}
const eventsBefore = g => (g.events || []).length;
{
  const g = goal();
  const before = eventsBefore(g);
  p.chooseNext(g, { newVisit: true });
  assert.equal(g.session.node, 'n0', 'el primer tema queda abierto');
  assert.equal(g.session.mode, 'TEACH', 'desde cero con empezar desde el principio enseña antes de preguntar');
  assert.equal(eventsBefore(g), before + 1, 'solo se registra la decisión del tutor, sin evidencia');
  assert.ok(!(g.events || []).some(e => e.type === 'EVIDENCE'), 'no crea evidencia');
}
{
  // Sin «empezar desde el principio» (diagnóstico pendiente o rechazado) se conserva la introducción con diagnóstico.
  const g = goal({ placement: { status: 'offered', version: 1 }, start_level: 'uso' });
  p.chooseNext(g, { newVisit: true });
  assert.equal(g.session.mode, 'DIAGNOSTIC', 'sin la combinación, la introducción sigue siendo diagnóstica');
}
console.log('desde_cero_start.test.js OK');
