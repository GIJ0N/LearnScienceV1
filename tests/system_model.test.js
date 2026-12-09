// system_model_v1 (cliente): modelo causal del sistema y «¿qué pasa si…?».
// Lógica pura de app.js sobre modelos sintéticos. Sin red. Las predicciones nunca crean evidencia ni cambian cobertura.
const assert = require('node:assert/strict');

function element(type = 'div') {
  return { type, textContent: '', value: '', disabled: false, children: [], className: '', append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, setProperty() {}, addEventListener() {}, style: {} };
}
const roots = { app: element('main'), status: element('div') };
global.document = { getElementById: id => (id === 'app' ? roots.app : roots.status), createElement: t => element(t) };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const realFetch = async () => { throw new Error('La prueba no permite red.'); };
global.fetch = realFetch;
const policy = require('../app.js');

const DAY = 86400000;
const D0 = new Date(2026, 11, 1, 12).getTime();

// Modelo sintético de un horno de curado. Variables: v1 entrada, v2 entrada, v3 proceso, v4 resultado,
// v5 calidad, v6 costo, v7 calidad. La cadena v1 → v4 → v7 tiene signos (+, −): la clave es «baja».
const VARS = [
  { id: 'v1', name: 'Temperatura del horno', type: 'entrada', unit: '°C' },
  { id: 'v2', name: 'Flujo de aire', type: 'entrada' },
  { id: 'v3', name: 'Tiempo de curado', type: 'proceso' },
  { id: 'v4', name: 'Grado de curado', type: 'resultado' },
  { id: 'v5', name: 'Adherencia', type: 'calidad' },
  { id: 'v6', name: 'Consumo de energía', type: 'costo' },
  { id: 'v7', name: 'Defectos de superficie', type: 'calidad' },
];
const REL = [
  { from: 'v2', to: 'v1', sign: '-', delay: 'inmediato', note: 'Más flujo de aire enfría el horno' },
  { from: 'v1', to: 'v4', sign: '+', delay: 'inmediato', note: 'Más temperatura acelera la reacción' },
  { from: 'v3', to: 'v4', sign: '+', delay: 'lento', note: 'Más tiempo permite completar la reacción' },
  { from: 'v4', to: 'v5', sign: '+', delay: 'lento', note: 'Un curado completo mejora la adherencia' },
  { from: 'v1', to: 'v6', sign: '+', delay: 'inmediato', note: 'Más temperatura consume más energía' },
  { from: 'v3', to: 'v6', sign: '+', delay: 'inmediato', note: 'Más tiempo consume más energía' },
  { from: 'v4', to: 'v7', sign: '-', delay: 'lento', note: 'Un curado completo reduce defectos' },
];
const FAILURE = [{ name: 'Curado incompleto', variables: ['v3', 'v4'], symptom: 'Piezas que se rayan con facilidad' }];

function model(extra = {}) {
  return { schema_version: policy.SYSTEM_MODEL_VERSION, variables: VARS.map(v => ({ ...v })), relations: REL.map(r => ({ ...r })), failure_modes: FAILURE.map(f => ({ ...f, variables: [...f.variables] })), flags: [], ...extra };
}
function goal(extra = {}) {
  const nodes = [
    { id: 'n1', name: 'Curado de pintura', outcome: 'Explicar el curado', level: 0, prerequisites: [], kind: 'concept', probe: { prompt: 'p', kind: 'explanation' } },
  ];
  const g = {
    id: 'goal-sistema', profile_id: 'perfil-a', goal: 'Horno de curado', nodes, learner: {}, events: [], reviews: [], lessons: {},
    coverage: nodes.map(n => ({ id: n.id, name: n.name, status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] })),
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
    domain_profile: 'engineering', system_model: model(), ...extra,
  };
  policy.setStoreForTests({ goals: [g], active: g.id });
  return g;
}
const evidenceCount = g => g.events.filter(e => e.type === 'EVIDENCE').length;
const footprint = g => JSON.stringify({
  coverage: g.coverage, evidence: evidenceCount(g), lessons: g.lessons, session: g.session, reviews: g.reviews, learner: g.learner,
  events: g.events.filter(e => !String(e.type).startsWith('SYSTEM_')),
});

// 1. Constantes y claves.
{
  assert.equal(policy.SYSTEM_MODEL_VERSION, 'system_model_v1');
  assert.equal(policy.SYS_MAX_PREDICTIONS, 8);
  assert.equal(policy.SYS_CHAIN_MAX, 3);
  assert.deepEqual([...policy.SYS_OPTIONS], ['sube', 'baja', 'no cambia', 'depende']);
}

// 2. Cadenas de 1 a 3 relaciones y producto de signos.
{
  const m = model();
  const direct = policy.sysChains(m, 'v1').filter(c => c.vars.at(-1) === 'v4');
  assert.equal(direct.length, 1);
  assert.equal(direct[0].rels.length, 1);
  assert.equal(direct[0].sign, '+');

  const two = policy.sysChains(m, 'v1').find(c => c.vars.join('>') === 'v1>v4>v7');
  assert.ok(two, 'la cadena de dos relaciones debe existir');
  assert.equal(two.rels.length, 2);
  assert.equal(two.sign, '-', 'signo intermedio negativo: el producto es negativo aunque el primer signo sea +');

  const three = policy.sysChains(m, 'v2').find(c => c.vars.join('>') === 'v2>v1>v4>v7');
  assert.ok(three, 'la cadena de tres relaciones debe existir');
  assert.equal(three.rels.length, 3);
  assert.equal(three.sign, '+', '(-)(+)(-) = +');

  assert.ok(!policy.sysChains(m, 'v2').some(c => c.rels.length > 3), 'nunca más de 3 relaciones');
}

// 3. Clave de la pregunta: sube / baja / depende según la cadena; «no cambia» nunca es la clave.
{
  const m = model();
  assert.equal(policy.sysQuestionFor(m, 'v1', 'v4').key, 'sube');
  assert.equal(policy.sysQuestionFor(m, 'v1', 'v7').key, 'baja', 'dos relaciones con signos opuestos');
  assert.equal(policy.sysQuestionFor(m, 'v2', 'v7').key, 'sube', 'tres relaciones');
  assert.equal(policy.sysQuestionFor(m, 'v4', 'v5').key, 'sube');
  // El destino debe ser resultado o calidad: una entrada (v1) nunca es destino.
  assert.equal(policy.sysQuestionFor(m, 'v2', 'v1'), null);
  assert.equal(policy.sysQuestionFor(m, 'v4', 'v3'), null);
  for (const [s, t] of [['v1', 'v4'], ['v1', 'v7'], ['v2', 'v7'], ['v4', 'v5']]) {
    const q = policy.sysQuestionFor(m, s, t);
    assert.notEqual(q.key, 'no cambia');
    assert.deepEqual([...q.options], ['sube', 'baja', 'no cambia', 'depende']);
  }
}

// 4. «Depende» cuando dos cadenas hacia la misma variable tienen signos opuestos.
{
  const opposed = model({
    variables: [
      { id: 'a', name: 'Presión', type: 'entrada' },
      { id: 'b', name: 'Caudal', type: 'proceso' },
      { id: 'c', name: 'Rendimiento', type: 'resultado' },
      { id: 'd', name: 'Calidad', type: 'calidad' },
      { id: 'e', name: 'Costo', type: 'costo' },
      { id: 'f', name: 'Ruido', type: 'calidad' },
    ],
    relations: [
      { from: 'a', to: 'c', sign: '+', delay: 'inmediato', note: 'Directo: más presión más rendimiento' },
      { from: 'a', to: 'b', sign: '-', delay: 'inmediato', note: 'Más presión reduce el caudal' },
      { from: 'b', to: 'c', sign: '+', delay: 'inmediato', note: 'Más caudal mejora el rendimiento' },
      { from: 'c', to: 'd', sign: '+', delay: 'lento', note: 'Rendimiento mejora calidad' },
      { from: 'c', to: 'e', sign: '+', delay: 'lento', note: 'Rendimiento aumenta costo' },
      { from: 'b', to: 'f', sign: '+', delay: 'lento', note: 'Caudal aumenta ruido' },
    ],
    failure_modes: [],
  });
  assert.equal(policy.sysQuestionFor(opposed, 'a', 'c').key, 'depende');
}

// 5. Las relaciones marcadas no se usan para preguntas ni para cadenas.
{
  const g = goal();
  policy.sysFlagRelation(g, 'v4', 'v7', 'En mi planta no es así', D0);
  assert.ok(!policy.sysChains(g.system_model, 'v1').some(c => c.vars.includes('v7')), 'v7 ya no es alcanzable por la relación marcada');
  assert.equal(policy.sysQuestionFor(g.system_model, 'v2', 'v7'), null);
  assert.ok(policy.sysActiveRelations(g.system_model).every(r => !(r.from === 'v4' && r.to === 'v7')));
}

// 6. Nota de la marca: obligatoria y máximo 200 caracteres; la relación debe existir.
{
  const g = goal();
  assert.throws(() => policy.sysFlagRelation(g, 'v4', 'v7', '', D0), /nota/i);
  assert.throws(() => policy.sysFlagRelation(g, 'v4', 'v7', 'x'.repeat(201), D0), /200/);
  assert.throws(() => policy.sysFlagRelation(g, 'v5', 'v1', 'No existe', D0), /relación/i);
  policy.sysFlagRelation(g, 'v4', 'v7', 'En mi planta no es así', D0);
  assert.equal(g.events.filter(e => e.type === 'SYSTEM_MODEL_FLAG').length, 1);
  assert.equal(g.events.find(e => e.type === 'SYSTEM_MODEL_FLAG').creates_evidence, false);
}

// 7. Predicciones: registro sin evidencia, sin cambiar cobertura, calendario ni eventos ajenos.
{
  const g = goal();
  const before = footprint(g);
  const q = policy.sysQuestionFor(g.system_model, 'v1', 'v7');
  const wrong = q.options.find(o => o !== q.key && o !== 'no cambia');
  const event = policy.sysRecordPrediction(g, q, wrong, D0);
  assert.equal(event.type, 'SYSTEM_PREDICTION');
  assert.equal(event.creates_evidence, false);
  assert.equal(event.correct, false);
  assert.equal(event.answer, wrong);
  assert.equal(event.key, 'baja');
  assert.deepEqual(event.chain, ['v1>v4', 'v4>v7']);
  assert.equal(evidenceCount(g), 0);
  assert.equal(footprint(g), before);
  assert.equal(policy.sysAccuracy(g).total, 1);
  assert.equal(policy.sysPredictionsToday(g, D0), 1);
  assert.equal(policy.sysAccuracy(g).correct, 0);
}

// 8. Acierto registrado como acierto de comprensión (práctica), no como dominio.
{
  const g = goal();
  const q = policy.sysQuestionFor(g.system_model, 'v1', 'v4');
  const event = policy.sysRecordPrediction(g, q, 'sube', D0);
  assert.equal(event.correct, true);
  assert.equal(policy.sysAccuracy(g).correct, 1);
  assert.equal(evidenceCount(g), 0);
}

// 9. Máximo 8 preguntas por día (cuenta desde los eventos, no desde la pantalla).
{
  const g = goal();
  const qs = policy.sysAllQuestions(g.system_model);
  assert.ok(qs.length >= 9, 'el modelo de prueba ofrece al menos nueve preguntas distintas');
  assert.equal(new Set(qs.map(q => q.id)).size, qs.length, 'cada pregunta tiene id distinto');
  for (let i = 0; i < 8; i++) policy.sysRecordPrediction(g, qs[i], qs[i].key, D0 + i);
  assert.equal(policy.sysPredictionsToday(g, D0), 8);
  assert.equal(policy.sysCanAsk(g, D0), false);
  assert.throws(() => policy.sysRecordPrediction(g, qs[8], qs[8].key, D0 + 9), /8/);
  assert.equal(g.events.filter(e => e.type === 'SYSTEM_PREDICTION').length, 8);
  // Reentrar en la pantalla no reinicia el contador: sigue contando los eventos del día.
  policy.sysModelCard(g);
  assert.equal(policy.sysPredictionsToday(g, D0), 8);
  // Al día siguiente vuelve a haber cupo.
  assert.equal(policy.sysCanAsk(g, D0 + DAY), true);
  policy.sysRecordPrediction(g, qs[8], qs[8].key, D0 + DAY);
  assert.equal(policy.sysPredictionsToday(g, D0 + DAY), 1);
}

// 9b. Una pregunta ya respondida el mismo día no se responde ni cuenta dos veces; el día siguiente sí.
{
  const g = goal();
  const q = policy.sysAllQuestions(g.system_model)[0];
  policy.sysRecordPrediction(g, q, q.key, D0);
  assert.equal(policy.sysAnsweredToday(g, q, D0), true);
  assert.throws(() => policy.sysRecordPrediction(g, q, 'sube', D0 + 1000), /ya/i);
  assert.equal(policy.sysPredictionsToday(g, D0), 1, 'no cuenta dos veces');
  assert.equal(policy.sysAnsweredToday(g, q, D0 + DAY), false);
  policy.sysRecordPrediction(g, q, q.key, D0 + DAY);
  assert.equal(policy.sysPredictionsToday(g, D0 + DAY), 1);
}

// 9c. Relaciones inciertas no entran en cadenas ni en preguntas.
{
  const m = model();
  m.relations = m.relations.map(r => (r.from === 'v1' && r.to === 'v4' ? { ...r, incierta: true } : r));
  assert.equal(policy.sysQuestionFor(m, 'v1', 'v4'), null);
  assert.equal(policy.sysQuestionFor(m, 'v1', 'v7'), null, 'la cadena pasa por la relación incierta');
  assert.equal(policy.sysQuestionFor(m, 'v2', 'v7'), null);
  assert.ok(policy.sysChains(m, 'v1').every(c => c.rels.every(r => r.incierta !== true)));
  assert.equal(policy.sysQuestionFor(m, 'v4', 'v5').key, 'sube', 'lo que no pasa por la incierta sigue');
}

// 10. Opción fuera de la lista o pregunta de otro modelo: rechazo.
{
  const g = goal();
  const q = policy.sysQuestionFor(g.system_model, 'v1', 'v4');
  assert.throws(() => policy.sysRecordPrediction(g, q, 'quizás', D0), /opción/i);
}

// 11. Diagnóstico: 4 variables, una del modo de falla y tres ajenas al modo.
{
  const m = model();
  const d = policy.sysDiagnosticQuestion(m, 0, 0);
  assert.equal(d.options.length, 4);
  const ids = d.options.map(o => o.id);
  assert.equal(new Set(ids).size, 4);
  const inMode = ids.filter(id => FAILURE[0].variables.includes(id));
  assert.equal(inMode.length, 1);
  assert.deepEqual([d.key], inMode);
  assert.equal(d.symptom, FAILURE[0].symptom);
}

// 12. Vista agrupada por tipo, en el orden de los tipos.
{
  const cols = policy.sysColumns(model());
  assert.deepEqual(Object.keys(cols), ['entrada', 'proceso', 'resultado', 'calidad', 'costo']);
  assert.deepEqual(cols.calidad.map(v => v.id), ['v5', 'v7']);
}

// 13. Regenerar sustituye el modelo y descarta las marcas del anterior.
{
  const g = goal();
  policy.sysFlagRelation(g, 'v4', 'v7', 'En mi planta no es así', D0);
  policy.sysSetModel(g, model(), D0 + DAY);
  assert.deepEqual(g.system_model.flags, []);
  assert.ok(policy.sysActiveRelations(g.system_model).some(r => r.from === 'v4' && r.to === 'v7'));
}

// 14. Ninguna predicción ni marca crea evidencia, cobertura ni calendario.
{
  const g = goal();
  const before = footprint(g);
  const q = policy.sysQuestionFor(g.system_model, 'v2', 'v7');
  policy.sysRecordPrediction(g, q, q.key, D0);
  policy.sysFlagRelation(g, 'v2', 'v1', 'Aquí el aire no enfría', D0 + 1);
  assert.equal(evidenceCount(g), 0);
  assert.equal(JSON.stringify(g.coverage), JSON.stringify(JSON.parse(before).coverage));
  assert.deepEqual(g.reviews, []);
}

// 15. Las pantallas se pintan sin error, con modelo y sin modelo.
{
  const g = goal();
  assert.ok(policy.sysModelCard(g));
  assert.doesNotThrow(() => policy.sysModelView());
  delete g.system_model;
  assert.doesNotThrow(() => policy.sysModelView());
}

console.log('OK: system_model_v1 (cliente).');
