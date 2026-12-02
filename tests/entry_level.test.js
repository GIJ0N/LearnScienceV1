// entry_level_v1 (cliente): nivel de partida guardado y enviado, meta amplia con propuesta de división y oferta prereqHint.
// Lógica pura de app.js sobre metas sintéticas. Sin red; no crea evidencia ni cambia placementStatuses ni cobertura.
const assert = require('node:assert/strict');

function element(type = 'div') {
  return { type, textContent: '', value: '', disabled: false, children: [], className: '', append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, setProperty() {}, addEventListener() {}, style: {}, classList: { add() {}, remove() {}, toggle() {} }, focus() {} };
}
const roots = { app: element('main'), status: element('div') };
global.document = { getElementById: id => (id === 'app' ? roots.app : roots.status), createElement: t => element(t) };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
let modelCalls = 0;
global.fetch = async () => { modelCalls += 1; throw new Error('La prueba no permite red.'); };
const policy = require('../app.js');
let clockValue = 1_800_000_000_000;
policy.setClockForTests(() => clockValue);
const tick = (ms = 60_000) => { clockValue += ms; };

function node(id, name, prerequisites = [], level = 0) {
  return { id, name, outcome: 'Usar ' + name, level, prerequisites, kind: 'concept', probe: { prompt: 'Explica ' + name, kind: 'explanation' } };
}
// p <- x <- y ; z sin prerrequisitos.
function goal({ startLevel, startKnown, split, id = 'goal-entry' } = {}) {
  const nodes = [node('p', 'Fracciones', [], 0), node('x', 'Proporciones', ['p'], 1), node('y', 'Escalas', ['x'], 2), node('z', 'Unidades', [], 0)];
  const g = {
    id, profile_id: 'perfil-a', goal: 'Matemáticas para ingeniería', nodes, learner: {}, events: [], reviews: [], lessons: {},
    coverage: nodes.map(n => ({ id: n.id, name: n.name, status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] })),
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
  };
  if (startLevel !== undefined) g.start_level = startLevel;
  if (startKnown !== undefined) g.start_known = startKnown;
  if (split !== undefined) g.split_suggestion = split;
  policy.setStoreForTests({ goals: [g], active: g.id });
  return g;
}
let seq = 0;
const contract = (id, stage = 'INDEPENDENT') => policy.normalizeActivityContract({ activity_id: 'act-' + id + '-' + (++seq), node_id: id, stage, kind: 'application', observable_dimensions: ['conceptual'], supports_independence: true, role: 'independent_practice' });
// Un attempt_id repetido lo rechaza el motor (duplicado o colisión): no añade evidencia y el test lo acepta.
function attempt(g, id, attemptId, status, errorType = 'none') {
  tick();
  try {
    return policy.record(g, id, 'INDEPENDENT', 'r', { status, error_type: errorType, feedback: '', hint: '' }, 0, contract(id), attemptId);
  } catch (e) {
    if (/attempt_id|Este intento/.test(String(e.message))) return null;
    throw e;
  }
}
const learning = (g, id) => g.events.filter(e => e.type === 'EVIDENCE' && e.node_id === id && e.evidence_role === 'learning');
const evidenceCount = g => g.events.filter(e => e.type === 'EVIDENCE').length;
const snapshot = g => JSON.stringify({ placement: policy.placementStatuses(g), skipped: (g.nodes || []).map(n => policy.placementSkipped(g, n.id)), coverage: g.coverage, evidence: evidenceCount(g) });

// 1. Formulario: nivel obligatorio y válido; texto opcional acotado a 300.
{
  assert.ok(policy.entryFormProblems({ start_level: '' }).length > 0, 'sin nivel no se crea');
  assert.ok(policy.entryFormProblems({ start_level: 'experto' }).length > 0, 'nivel inválido no se crea');
  assert.deepEqual(policy.entryFormProblems({ start_level: 'cero', start_known: 'Sé sumar' }), []);
  assert.ok(policy.entryFormProblems({ start_level: 'cero', start_known: 'x'.repeat(301) }).length > 0, 'texto de más de 300 rechazado');
  assert.deepEqual(policy.START_LEVELS.map(x => x.id), ['cero', 'escolar', 'uso', 'diario']);
}

// 2. Campos guardados: nivel e texto (recortado) ; meta antigua sin nivel no inventa uno.
{
  assert.deepEqual(policy.startLevelFields({ start_level: 'diario', start_known: '  Uso Excel  ' }), { start_level: 'diario', start_known: 'Uso Excel' });
  assert.deepEqual(policy.startLevelFields({ start_level: 'inventado' }), {}, 'valor inválido se ignora');
  assert.deepEqual(policy.startLevelFields({ goal: 'antigua' }), {}, 'meta antigua sin nivel');
}

// 3. Se envía a las rutas de mapa, lección y microtutoría; otras rutas no cambian.
{
  const g = goal({ startLevel: 'cero', startKnown: 'Sé sumar' });
  for (const route of ['/api/map', '/api/map/expand', '/api/lesson', '/api/lesson/steps', '/api/micro/start']) {
    const body = policy.withStartLevel(route, { goal: g.goal, goal_id: g.id }, [g]);
    assert.equal(body.start_level, 'cero', route);
    assert.equal(body.start_known, 'Sé sumar', route);
  }
  assert.deepEqual(policy.withStartLevel('/api/evaluate', { goal: g.goal }, [g]), { goal: g.goal });
  const old = goal({ id: 'old' });
  assert.deepEqual(policy.withStartLevel('/api/map', { goal: old.goal, goal_id: old.id }, [old]), { goal: old.goal, goal_id: old.id }, 'meta antigua sin cambios');
}

// 4. Meta amplia: la tarjeta muestra submetas; «Crear» prellena; «Seguir» la oculta para siempre.
{
  const g = goal({ split: ['Cálculo diferencial', 'Álgebra lineal'] });
  const texts = el => [el.textContent, ...(el.children || []).flatMap(texts)];
  let created = null, dismissed = false;
  const card = policy.goalSplitCard(g, { create: sub => { created = sub; }, dismiss: () => { dismissed = true; policy.splitDismiss(g); } });
  assert.ok(card, 'hay tarjeta');
  const all = texts(card).join(' | ');
  assert.match(all, /Tu meta es muy amplia/);
  const buttons = card.children.flatMap(function walk(c) { return [c, ...(c.children || []).flatMap(walk)]; }).filter(c => c.type === 'button');
  const labels = buttons.map(b => b.textContent);
  assert.ok(labels.includes('Crear esta meta') && labels.includes('Seguir con la meta completa'), labels.join(','));
  buttons.find(b => b.textContent === 'Crear esta meta').onclick();
  assert.equal(created, 'Cálculo diferencial');
  buttons.find(b => b.textContent === 'Seguir con la meta completa').onclick();
  assert.equal(dismissed, true);
  assert.equal(g.split_dismissed, true);
  assert.equal(policy.goalSplitCard(g, {}), null, 'oculta tras seguir');
  assert.equal(policy.goalSplitCard(goal({ id: 'sin' }), {}), null, 'sin propuesta no hay tarjeta');
}

// 5. prereqHint, disparo 1: un fallo de aprendizaje con error_type prerequisite en X ofrece estudiar P (no es la oferta de repaso).
{
  const g = goal({ startLevel: 'uso' });
  attempt(g, 'x', 'a1', 'PARTIAL', 'prerequisite');
  const hint = policy.prereqHint(g, 'x');
  assert.equal(hint.kind, 'prerequisite');
  assert.equal(hint.prerequisite_id, 'p');
  assert.equal(hint.text, 'Parece que falta una base: Fracciones');
  assert.equal(hint.action, 'Estudiar Fracciones primero');
  assert.equal(hint.keep, 'Seguir aquí');
}

// 6. prereqHint, disparo 2: dos «No sé» de intentos distintos sí; uno solo no; mismo intento no.
{
  const g = goal({ startLevel: 'uso' });
  attempt(g, 'x', 'u1', 'UNKNOWN');
  assert.equal(policy.prereqHint(g, 'x'), null, '1 «No sé» no dispara');
  attempt(g, 'x', 'u1', 'UNKNOWN');
  assert.equal(policy.prereqHint(g, 'x'), null, 'mismo intento no cuenta dos veces');
  attempt(g, 'x', 'u2', 'UNKNOWN');
  assert.equal(policy.prereqHint(g, 'x').kind, 'prerequisite', 'dos «No sé» de intentos distintos');
}

// 7. Sin prerrequisitos: «Explícamelo desde lo básico» solo con nivel cero o escolar.
{
  const basics = goal({ startLevel: 'cero' });
  attempt(basics, 'z', 'b1', 'UNKNOWN');
  attempt(basics, 'z', 'b2', 'UNKNOWN');
  assert.deepEqual(policy.prereqHint(basics, 'z'), { kind: 'basics', node_id: 'z', action: 'Explícamelo desde lo básico', keep: 'Seguir aquí' });
  const daily = goal({ id: 'daily', startLevel: 'diario' });
  attempt(daily, 'z', 'd1', 'UNKNOWN');
  attempt(daily, 'z', 'd2', 'UNKNOWN');
  assert.equal(policy.prereqHint(daily, 'z'), null, 'diario no ofrece lo básico');
}

// 8. No duplica la oferta de prerequisite_review_v1 ni cambia estado; el nivel no cambia placementStatuses.
{
  const g = goal({ startLevel: 'uso' });
  attempt(g, 'x', 'a1', 'PARTIAL', 'prerequisite');
  attempt(g, 'x', 'a2', 'PARTIAL', 'prerequisite');
  assert.equal(policy.prerequisiteReviewPending(g).some(r => r.source === 'x'), true, 'prerequisite_review ya ofrece');
  assert.equal(policy.prereqHint(g, 'x'), null, 'no duplica');
  const before = snapshot(g);
  const withoutLevel = goal({ id: 'nolevel' });
  const diffLevel = goal({ id: 'diff', startLevel: 'diario' });
  assert.equal(policy.placementStatuses(diffLevel).x, policy.placementStatuses(withoutLevel).x, 'start_level no marca held');
  assert.equal(snapshot(g), before, 'leer la oferta no cambia nada');
}

// 9. Descartar oculta hasta un disparo posterior; tomar registra evento sin evidencia. Ninguna de las dos acciones toca placement, cobertura ni evidencia.
{
  const g = goal({ startLevel: 'uso' });
  attempt(g, 'x', 'a1', 'PARTIAL', 'prerequisite');
  const before = snapshot(g);
  policy.prereqHintDismiss(g, 'x');
  assert.equal(snapshot(g), before, 'descartar no cambia placement, cobertura ni evidencia');
  assert.equal(policy.prereqHint(g, 'x'), null, 'oculta tras «Seguir aquí»');
  assert.equal(g.events.at(-1).type, 'PREREQ_HINT_DISMISSED');
  assert.equal(g.events.at(-1).creates_evidence, false);
  // Un disparo nuevo posterior al descarte vuelve a ofrecer: dos «No sé» después.
  attempt(g, 'x', 'a2', 'UNKNOWN');
  assert.equal(policy.prereqHint(g, 'x'), null, 'un «No sé» posterior no basta');
  attempt(g, 'x', 'a3', 'UNKNOWN');
  assert.equal(policy.prereqHint(g, 'x').kind, 'prerequisite', 'vuelve con un disparo nuevo');

  const g2 = goal({ id: 'take', startLevel: 'uso' });
  attempt(g2, 'x', 'a1', 'PARTIAL', 'prerequisite');
  const before2 = snapshot(g2);
  policy.prereqHintTake(g2, 'x', 'p');
  assert.equal(snapshot(g2), before2, 'elegir no cambia placement, cobertura ni evidencia');
  assert.equal(g2.events.at(-1).type, 'PREREQ_HINT_TAKEN');
  assert.equal(g2.events.at(-1).target_id, 'p');
  assert.equal(g2.events.at(-1).creates_evidence, false);
  assert.equal(evidenceCount(g2), 1, 'elegir no añade evidencia');
}

// 10. El hint es lectura pura.
{
  const g = goal({ startLevel: 'cero' });
  attempt(g, 'z', 'b1', 'UNKNOWN');
  attempt(g, 'z', 'b2', 'UNKNOWN');
  const copy = JSON.stringify(g);
  policy.prereqHint(g, 'z');
  assert.equal(JSON.stringify(g), copy);
}

// ---- UI en DOM simulado: oferta en la vista de sesión, «Estudiar», «Volver», «básico» y no reaparición tras TAKEN. ----
const walk = el => [el, ...(el.children || []).flatMap(walk)];
const buttonsIn = () => walk(roots.app).filter(el => el.type === 'button');
const findButton = label => buttonsIn().find(b => b.textContent === label);
async function uiTests() {
  // 11. La oferta aparece en la vista del tema tras el fallo.
  {
    roots.app.children = [];
    const g = goal({ startLevel: 'uso' });
    attempt(g, 'x', 'a1', 'PARTIAL', 'prerequisite');
    g.session.node = 'x'; g.session.mode = 'GUIDED'; g.session.tutor_decision = { node_id: 'x' };
    policy.setStoreForTests({ goals: [g], active: g.id });
    await policy.session();
    assert.ok(findButton('Estudiar Fracciones primero'), 'oferta visible en la vista de sesión');
    assert.ok(findButton('Seguir aquí'), 'ofrece seguir aquí');
  }
  // 12. «Estudiar»: foco al prerrequisito con focusTopic, página de sesión, y «Volver» al tema original.
  {
    roots.app.children = [];
    const g = goal({ id: 'goal-estudiar', startLevel: 'uso' });
    attempt(g, 'x', 'a1', 'PARTIAL', 'prerequisite');
    g.session.node = 'x'; g.session.mode = 'GUIDED'; g.session.tutor_decision = { node_id: 'x' };
    policy.setStoreForTests({ goals: [g], active: g.id });
    await policy.session();
    findButton('Estudiar Fracciones primero').onclick();
    assert.equal(g.session.node, 'p', 'el foco pasa al prerrequisito');
    assert.equal(policy.getPageForTests(), 'session', 'página de sesión');
    assert.equal(g.session.prereq_return.origin_node_id, 'x', 'guarda el tema original');
    const taken = g.events.filter(e => e.type === 'PREREQ_HINT_TAKEN').at(-1);
    assert.equal(taken.origin_node_id, 'x');
    assert.equal(taken.target_id, 'p');
    assert.equal(taken.creates_evidence, false);
    roots.app.children = [];
    await policy.session();
    const back = findButton('Volver a Proporciones');
    assert.ok(back, 'muestra «Volver a» con el tema original');
    back.onclick();
    assert.equal(g.session.node, 'x', 'regresa al tema original');
    assert.equal(g.session.prereq_return, null, 'la vuelta se cierra');
  }
  // 13. «Explícamelo desde lo básico» abre la enseñanza directa del tema (sin prerrequisitos, nivel cero).
  {
    roots.app.children = [];
    const g = goal({ id: 'goal-basico', startLevel: 'cero' });
    attempt(g, 'z', 'b1', 'UNKNOWN');
    attempt(g, 'z', 'b2', 'UNKNOWN');
    g.session.node = 'z'; g.session.mode = 'GUIDED'; g.session.tutor_decision = { node_id: 'z' };
    policy.setStoreForTests({ goals: [g], active: g.id });
    await policy.session();
    const basic = findButton('Explícamelo desde lo básico');
    assert.ok(basic, 'oferta de lo básico visible');
    basic.onclick();
    assert.equal(g.session.node, 'z');
    assert.equal(policy.getPageForTests(), 'session');
    assert.equal(g.session.mode, 'TEACH', 'la enseñanza directa se abre (modo TEACH)');
    assert.equal(g.events.filter(e => e.type === 'PREREQ_HINT_TAKEN').at(-1).target_id, 'z');
  }
  // 14. Tras TAKEN no reaparece sin un nuevo disparo posterior.
  {
    const g = goal({ id: 'goal-taken', startLevel: 'uso' });
    attempt(g, 'x', 'a1', 'PARTIAL', 'prerequisite');
    policy.prereqHintTake(g, 'x', 'p');
    assert.equal(policy.prereqHint(g, 'x'), null, 'TAKEN descarta la oferta');
    attempt(g, 'x', 'a2', 'UNKNOWN');
    attempt(g, 'x', 'a3', 'UNKNOWN');
    assert.equal(policy.prereqHint(g, 'x').kind, 'prerequisite', 'nuevo disparo vuelve a ofrecer');
  }
  // 15. withStartLevel prefiere goal_id frente a texto repetido.
  {
    const a = { id: 'a', goal: 'Mismo texto', start_level: 'cero' };
    const b = { id: 'b', goal: 'Mismo texto', start_level: 'diario' };
    assert.equal(policy.withStartLevel('/api/map', { goal: 'Mismo texto', goal_id: 'b' }, [a, b]).start_level, 'diario');
    assert.equal(policy.withStartLevel('/api/map', { goal: 'Mismo texto' }, [a, b]).start_level, 'cero', 'sin id, texto');
  }
}
uiTests().then(() => console.log('entry_level.test.js: OK')).catch(err => { console.error(err); process.exit(1); });
