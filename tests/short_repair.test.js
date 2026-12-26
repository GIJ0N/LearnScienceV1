// short_repair_v1 (cliente): el primer fallo de una idea en la visita abre una enseñanza directa, no la reparación completa;
// el segundo ofrece dos opciones. Lo que ocurre tras un fallo cuenta con ayuda y nunca como independiente.
// Un fallo de prerrequisito sigue el flujo existente. La oferta no crea evidencia.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {} }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const p = require('../app.js');

let calls = [];
const checkItem = () => ({ schema_version: 'direct_teaching_v1', item_id: 'direct-1', node_id: 'a', prompt: '¿Qué controla el espesor?', options: [{ id: 'a', text: 'El curado' }, { id: 'b', text: 'El color', misconception: 'Creer que el color mide el espesor' }, { id: 'c', text: 'La marca', misconception: 'Creer que la marca decide' }], correct_option_id: 'a', explanation: 'El espesor controla el curado.' });
const goodPackage = () => ({ schema_version: 'direct_teaching_v1', needs: ['Qué es el espesor'], steps: [{ body: 'El espesor es la altura de la capa curada, medida en micras.' }, { body: 'Una capa más gruesa necesita más calor para curar del todo.' }], worked: { prompt: 'Una lámina recibe 80 micras y otra 160. ¿Cuál cura más lento?', steps: ['Comparar espesores.', 'Cura más lento la de 160.'] }, check: checkItem(), content_check: 'ok' });
global.fetch = async (route, options) => {
  const body = JSON.parse(options.body);
  calls.push({ route, body });
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  if (route === '/api/evaluate') {
    if (/prerrequisito/.test(body.answer || '')) return { ok: true, json: async () => ({ status: 'PARTIAL', feedback: 'Falta un prerrequisito.', error_type: 'prerequisite', hint: '', evaluator_version: 'local-fixture' }) };
    if (/falta/.test(body.answer || '')) return { ok: true, json: async () => ({ status: 'PARTIAL', feedback: 'Falta una parte.', error_type: 'conceptual', hint: '', evaluator_version: 'local-fixture' }) };
    return { ok: true, json: async () => ({ status: 'CORRECT', feedback: 'Correcto', error_type: 'none', hint: '', evaluator_version: 'local-fixture' }) };
  }
  if (route === '/api/teach/direct') return { ok: true, json: async () => goodPackage() };
  if (route === '/api/context/create') return { ok: false, json: async () => ({ error: 'sin reparación en esta prueba' }) };
  throw Error('Ruta inesperada ' + route);
};

const settle = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const node = { id: 'a', name: 'Espesor', level: 0, prerequisites: [], outcome: 'Controlar el espesor', probe: { prompt: 'Explica', kind: 'explanation' } };
const Q = { check: { prompt: '¿Por qué medir el espesor?', reference: 'Porque controla el curado', kind: 'explanation' }, guided: { prompt: 'Guiada', reference: 'r', kind: 'application' }, independent: { prompt: '¿Qué espesor da cobertura?', reference: 'En micras', kind: 'application' }, integration: { prompt: 'Integra', reference: 'x', kind: 'application' } };
function goal(mode = 'COMPREHENSION') {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes: [node], learner: {}, reviews: [], events: [], repairEpisodes: [],
    coverage: [{ id: 'a', name: 'a', status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] }],
    lessons: { a: { explanation: 'Explicación', example: 'Ejemplo', common_error: 'Error', ...Q, adaptation_mode: 'initial' } },
    session: { mode, node: 'a', stack: [], tries: 0, hints: 0 } };
}
function attach(g) { p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1); p.setStoreForTests({ goals: [g], active: g.id }); return g; }
const evidence = g => g.events.filter(e => e.type === 'EVIDENCE');

// Aplica un resultado de evaluación a la pregunta de la fase, como lo haría «Continuar» tras evaluar.
function answer(g, phase, text) {
  const key = { COMPREHENSION: 'check', GUIDED: 'guided', INDEPENDENT: 'independent', INTEGRATE: 'integration' }[phase];
  const role = { COMPREHENSION: 'comprehension_check', GUIDED: 'guided_practice', INDEPENDENT: 'independent_practice', INTEGRATE: 'integration' }[phase];
  const question = g.lessons.a[key];
  const activity = p.activityContract(question, 'a', role);
  const failed = /prerrequisito/.test(text) ? { status: 'PARTIAL', error_type: 'prerequisite' } : /falta/.test(text) ? { status: 'PARTIAL', error_type: 'conceptual' } : { status: 'CORRECT', error_type: 'none' };
  const attemptId = 'att-' + Math.random().toString(36).slice(2, 10);
  const result = { ...failed, feedback: failed.status === 'CORRECT' ? 'Correcto' : 'Falta una parte.', hint: '', _activity: activity, _attempt_id: attemptId, _learner_confidence: 'high', _reasoning: '', _original_status: failed.status, _corrected: false, _decision: 'accepted' };
  return p.applyResult(g, 'a', phase, text, result);
}

(async () => {
  // 1. Primer fallo: enseñanza directa, no reparación completa; el fallo se registra como fallo de aprendizaje.
  const g = attach(goal('COMPREHENSION'));
  answer(g, 'COMPREHENSION', 'falta la carga del polvo');
  assert.equal(g.session.short_fails['a'], 1, 'el primer fallo debe contarse');
  assert.equal(g.session.short_offer.offer, false, 'el primer fallo no ofrece dos opciones');
  assert.ok(g.session.direct && g.session.direct.trigger === 'first_error', 'el primer fallo debe abrir la enseñanza directa');
  assert.equal(calls.filter(c => c.route === '/api/context/create').length, 0, 'el primer fallo no abre la reparación completa');
  assert.equal(g.repairEpisodes.length, 0, 'no debe haber episodio de reparación');
  const primero = evidence(g).at(-1);
  assert.equal(primero.result, 'PARTIAL', 'el fallo original se registra igual que hoy');
  assert.equal(primero.counts_as_learning_failure, true);

  // 2. Lo posterior cuenta con ayuda: un acierto después de la explicación nunca es independiente.
  g.session.direct = null;
  answer(g, 'COMPREHENSION', 'Bien: el espesor controla el curado');
  const acierto = evidence(g).at(-1);
  assert.equal(acierto.result, 'CORRECT');
  assert.ok(acierto.help_used >= 1, 'tras la explicación el acierto cuenta con ayuda');
  assert.equal(acierto.is_independent, false, 'tras la explicación el acierto no es independiente');

  // 3. Segundo fallo de la misma idea en la visita: dos opciones y ninguna explicación nueva.
  g.session.short_fails = { 'a': 1 };
  const antesEventos = g.events.length;
  answer(g, 'COMPREHENSION', 'falta otra parte');
  assert.equal(g.session.short_fails['a'], 2, 'el segundo fallo debe contarse');
  assert.equal(g.session.short_offer.offer, true, 'el segundo fallo ofrece dos opciones');
  assert.equal(g.session.direct, null, 'el segundo fallo no abre otra enseñanza directa');
  assert.equal(calls.filter(c => c.route === '/api/context/create').length, 0, 'la oferta no abre la reparación por sí sola');
  assert.equal(g.events.filter(e => e.type === 'EVIDENCE').length, evidence(g).length, 'sin cambio de evidencia no esperada');
  assert.ok(g.events.length > antesEventos, 'el fallo sí se registra');

  // 4. Un acierto de la misma idea limpia el contador y la oferta.
  answer(g, 'COMPREHENSION', 'Bien: el curado depende del espesor');
  assert.equal(g.session.short_offer, null, 'un acierto limpia la oferta');
  assert.equal(g.session.short_fails['a'], undefined, 'un acierto reinicia el contador de la idea');

  // 5. Fallo de prerrequisito: sigue el flujo existente y no entra en la reparación corta.
  const h = attach(goal('COMPREHENSION'));
  answer(h, 'COMPREHENSION', 'prerrequisito: no sé la potencia');
  assert.equal(h.session.short_fails, undefined, 'un fallo de prerrequisito no usa la reparación corta');
  assert.equal(h.session.direct && h.session.direct.trigger, undefined, 'un fallo de prerrequisito no abre la enseñanza directa corta');
  // 5b. Presupuesto: reparación, enseñanza directa y confirmación no gastan el límite de la visita.
  assert.equal(p.countsTowardBudget({ episode: {} }), false, 'una respuesta de reparación no gasta el límite');
  assert.equal(p.countsTowardBudget({ confirmation: true }), false, 'una confirmación no gasta el límite');
  assert.equal(p.countsTowardBudget({ review: null }), true, 'una práctica sí gasta el límite');
  // 6. Presupuesto de la visita: una respuesta de práctica cuenta una vez; la enseñanza directa no está en este conteo.
  const k = attach(goal('COMPREHENSION'));
  k.session.adaptive = { node_id: 'a', attempts: 0, reviews: 0 };
  answer(k, 'COMPREHENSION', 'Bien: el espesor controla el curado');
  assert.equal(k.session.adaptive.attempts, 1, 'una respuesta de práctica cuenta una vez en el presupuesto de la visita');
  // 7. Lote 2b (1): tras la explicación corta y su comprobación no vuelve la pregunta fallada; sigue con la etapa siguiente.
  //    Seguir no crea evidencia ni cambia la cobertura; la dimensión queda pendiente y lo posterior cuenta con ayuda.
  const mm = attach(goal('COMPREHENSION'));
  answer(mm, 'COMPREHENSION', 'falta la carga del polvo');
  const coberturaAntes = JSON.stringify(mm.coverage), evidenciaAntes = evidence(mm).length;
  p.directReturn(mm);
  assert.equal(mm.session.mode, 'GUIDED', 'tras la explicación corta sigue con la etapa guiada, no con la pregunta fallada');
  assert.equal(mm.session.direct, null, 'la explicación corta queda cerrada');
  assert.equal(evidence(mm).length, evidenciaAntes, 'seguir no crea evidencia');
  assert.equal(JSON.stringify(mm.coverage), coberturaAntes, 'seguir no cambia la cobertura');
  assert.ok(mm.session.hints >= 1, 'lo que viene después cuenta con ayuda');
  answer(mm, 'GUIDED', 'Bien: sin tierra la atracción se debilita');
  const guiada = evidence(mm).at(-1);
  assert.equal(guiada.is_independent, false, 'un acierto tras la explicación corta nunca es independiente');
  assert.ok(guiada.help_used >= 1, 'el acierto posterior registra la ayuda');
  // Sin etapa siguiente (integración): lo no demostrado queda programado y no se acredita.
  const nn = attach(goal('INTEGRATE'));
  answer(nn, 'INTEGRATE', 'falta aplicar la idea');
  p.directReturn(nn);
  assert.equal(nn.session.mode, 'DIAGNOSTIC', 'sin etapa siguiente la sesión vuelve al tablero');
  assert.ok(nn.reviews.some(r => r && r.id === 'a'), 'lo no demostrado queda programado para otra pregunta');
  assert.equal(evidence(nn).at(-1).is_independent, false, 'el fallo no crea independencia');
  // 4. Lote 2b2 D: el segundo fallo de la misma idea en la visita ofrece «Trabajarlo a fondo» aunque sea en otra etapa.
  const otra = attach(goal('COMPREHENSION'));
  answer(otra, 'COMPREHENSION', 'falta la carga del polvo');
  assert.equal(otra.session.short_offer.offer, false, 'el primer fallo no ofrece dos opciones');
  answer(otra, 'GUIDED', 'falta otra parte');
  assert.equal(otra.session.short_fails['a'], 2, 'un fallo en otra etapa cuenta para la misma idea');
  assert.equal(otra.session.short_offer.offer, true, 'el segundo fallo en otra etapa ofrece dos opciones');
  console.log('short_repair: OK');
})().catch(e => { console.error('short_repair FALLO: ' + e.message); process.exit(1); });
