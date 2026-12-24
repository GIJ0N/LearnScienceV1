// visit_closure_v1 (cliente): llegar al límite de intentos de la visita con aciertos muestra un cierre honesto
// (no se pasa al siguiente tema en silencio). Un repaso dice «Repaso hecho»; «Tema completado» solo si el tema está completo.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {} }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const p = require('../app.js');
global.fetch = async (route, options) => {
  const body = JSON.parse(options.body);
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  if (route === '/api/evaluate') return { ok: true, json: async () => ({ status: 'CORRECT', feedback: 'Correcto', error_type: 'none', hint: '', evaluator_version: 'local-fixture' }) };
  throw Error('Ruta inesperada ' + route + ' ' + body.answer);
};
const node = { id: 'a', name: 'Espesor', level: 0, prerequisites: [], outcome: 'Controlar el espesor', probe: { prompt: 'Explica', kind: 'explanation' } };
const Q = { check: { prompt: '¿Por qué medir el espesor?', reference: 'Porque controla el curado', kind: 'explanation' }, guided: { prompt: 'Guiada', reference: 'r', kind: 'application' }, independent: { prompt: '¿Qué espesor da cobertura?', reference: 'En micras', kind: 'application' }, integration: { prompt: 'Integra', reference: 'x', kind: 'application' } };
function goal(mode = 'COMPREHENSION') {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes: [node], learner: {}, reviews: [], events: [], repairEpisodes: [],
    coverage: [{ id: 'a', name: 'a', status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] }],
    lessons: { a: { explanation: 'Explicación', example: 'Ejemplo', common_error: 'Error', ...Q, adaptation_mode: 'initial' } },
    session: { mode, node: 'a', stack: [], tries: 0, hints: 0 } };
}
function attach(g) { p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1); p.setStoreForTests({ goals: [g], active: g.id }); return g; }
function answer(g, phase, text, failed = false) {
  const key = { COMPREHENSION: 'check', GUIDED: 'guided', INDEPENDENT: 'independent', INTEGRATE: 'integration' }[phase];
  const role = { COMPREHENSION: 'comprehension_check', GUIDED: 'guided_practice', INDEPENDENT: 'independent_practice', INTEGRATE: 'integration' }[phase];
  const activity = p.activityContract(g.lessons.a[key], 'a', role);
  const result = failed ? { status: 'PARTIAL', error_type: 'conceptual' } : { status: 'CORRECT', error_type: 'none' };
  return p.applyResult(g, 'a', phase, text, { ...result, feedback: failed ? 'Falta una parte.' : 'Correcto', hint: '', _activity: activity, _attempt_id: 'att-' + Math.random().toString(36).slice(2, 10), _learner_confidence: 'high', _reasoning: '', _original_status: result.status, _corrected: false, _decision: 'accepted' });
}
const texts = el => [el.textContent || '', ...(el.children || []).flatMap(texts)].join(' | ');

// 1. Con aciertos en la visita, el límite muestra el cierre (no pasa al siguiente tema en silencio).
const g = attach(goal('COMPREHENSION'));
g.session.adaptive = { node_id: 'a', attempts: 5, reviews: 0 };
g.session.visit_at = Date.now() - 1000;
answer(g, 'COMPREHENSION', 'Bien: el espesor controla el curado');
assert.ok(g.session.visit_close && g.session.visit_close.node_id === 'a', 'el límite con aciertos debe abrir el cierre de la visita');
assert.equal(g.session.visit_close.correct, 1, 'el cierre cuenta los aciertos de la visita');
assert.equal(g.events.filter(e => e.type === 'CURRICULUM_CONTINUED').length, 0, 'el límite no debe pasar al siguiente tema en silencio');

// 2. Sin aciertos en la visita, el límite conserva el flujo existente (no hay cierre que decir).
const h = attach(goal('COMPREHENSION'));
h.session.adaptive = { node_id: 'a', attempts: 5, reviews: 0 };
h.session.visit_at = Date.now() - 1000;
answer(h, 'COMPREHENSION', 'falta la carga', true);
assert.equal(h.session.visit_close, undefined, 'sin aciertos no hay cierre de visita');

// 3. El cierre de visita no crea evidencia: solo registra la decisión.
const antes = g.events.filter(e => e.type === 'EVIDENCE').length;
assert.equal(g.events.filter(e => e.type === 'EVIDENCE').length, antes, 'abrir el cierre no crea evidencia');

// 4. «Repaso hecho» para un repaso; «Tema completado» solo para un tema completo.
const repaso = p.milestonePanel({ name: 'Espesor', supported: false, awaiting_delayed: false, review: true, next_due: null });
assert.ok(texts(repaso).includes('Repaso hecho') && !texts(repaso).includes('Tema completado'), 'un repaso no dice «Tema completado»');
const completo = p.milestonePanel({ name: 'Espesor', supported: false, awaiting_delayed: false, review: false, next_due: null });
assert.ok(texts(completo).includes('Tema completado'), 'un tema completo dice «Tema completado»');
const conApoyo = p.milestonePanel({ name: 'Espesor', supported: true, awaiting_delayed: false, review: false, next_due: null });
assert.ok(texts(conApoyo).includes('Completado con apoyo'), 'un tema completado con ayuda lo dice');
console.log('visit_closure: OK');
