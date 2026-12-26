#!/usr/bin/env node
// Genera tests/fixtures/main_b587264_*.json: estados sintéticos que la versión anterior (origin/main, b587264)
// guardaría de verdad. Exporta main con git archive a un directorio temporal y carga SU app.js en Node, igual que
// hacen tests/*.test.js de main (setStoreForTests, setProfileForTests, setClockForTests y sus exports). Cada estado
// se lleva con las funciones de main; los eventos EVIDENCE/TEACHING_EXPOSURE se escriben con la forma que usan
// esas mismas pruebas de main. Cada fixture se valida con validate_store de main antes de escribirse.
// Uso: node tools/gen_main_fixtures.js   (sin Gemini, sin red, sin datos personales)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const MAIN_REF = 'origin/main';
const MAIN_SHA = 'b587264694c395ea7319dd0d15524b743d35e5e0';
const OUT = path.join(ROOT, 'tests', 'fixtures');
const PY = process.env.PYTHON || 'python3';

process.env.TZ = 'America/Mexico_City'; // UTC-6 fijo desde 2022; igual que los tests de main
const DAY = 86400000;
const mx = (day, h = 0, mi = 0) => Date.UTC(2026, 11, day, h + 6, mi); // diciembre de 2026, hora de Ciudad de México
const NOW = mx(25, 12);

// Árbol de main, exportado sin tocar el worktree.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-main-b587264-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
{
  const sha = cp.execFileSync('git', ['rev-parse', MAIN_REF], { cwd: ROOT }).toString().trim();
  assert.equal(sha, MAIN_SHA, 'origin/main no es b587264');
  const main = path.join(tmp, 'main');
  fs.mkdirSync(main);
  cp.execSync(`git -C "${ROOT}" archive ${MAIN_REF} | tar -x -C "${main}"`);

  // DOM mínimo (el de los tests de main, con métodos de sobra).
  const el = (type = 'div') => ({ type, textContent: '', value: '', disabled: false, children: [], style: {}, dataset: {},
    append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; },
    prepend(...x) { this.children.unshift(...x); }, setAttribute() {}, removeAttribute() {}, addEventListener() {}, removeEventListener() {},
    remove() {}, focus() {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } });
  const roots = { app: el('main'), status: el('div') };
  global.document = { getElementById: id => roots[id] || el(), createElement: el, addEventListener() {}, body: el('body'), documentElement: el('html'), title: '' };
  global.window = global; global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  global.sessionStorage = global.localStorage; global.confirm = () => true;
  global.location = { hash: '', search: '', pathname: '/', href: 'http://localhost/', reload() {} };
  global.matchMedia = () => ({ matches: false, addEventListener() {} });
  const resp = body => ({ ok: true, status: 200, json: async () => body });
  global.fetch = async (route) => {
    if (route === '/api/profile/save') return resp({ ok: true, revision: 2 });
    throw new Error('ruta no esperada en el generador: ' + route); // nunca se llama a Gemini ni a red
  };
  console.error = (...a) => { if (process.env.DEBUG_GEN) console.log(...a); };

  const p = require(path.join(main, 'app.js'));
  p.setClockForTests(() => NOW);
  const PROFILE = { a: 'perfil-sintetico-a', b: 'perfil-sintetico-b', c: 'perfil-sintetico-c', d: 'perfil-sintetico-d' };

  const save = async (name, profileId, localStorageSeed = {}) => {
    const store = JSON.parse(JSON.stringify(p.getStoreForTests()));
    const out = { fixture: 'main_b587264_' + name, source: { ref: MAIN_REF, sha: MAIN_SHA, generator: 'tools/gen_main_fixtures.js' }, profile_id: profileId, store, local_storage: localStorageSeed };
    const file = path.join(OUT, 'main_b587264_' + name + '.json');
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
    // Validación con el validate_store de main: su salida queda guardada como referencia para la comparación campo a campo.
    const checked = JSON.parse(cp.execFileSync(PY, ['-I', '-c', VALIDATE, main, profileId, file]).toString());
    out.validated_by_main = checked.store;
    fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
    console.log(name + ': validate_store de main acepta (' + JSON.stringify(checked.counts) + ')');
    return out;
  };
  const VALIDATE = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import memory_store',
    'raw = json.load(open(sys.argv[3], encoding="utf-8"))',
    'store, counts = memory_store.validate_store(raw["store"], sys.argv[2])',
    'print(json.dumps({"counts": counts, "store": store}, sort_keys=True, default=str))',
  ].join('\n');

  // Eventos con la forma que usan las pruebas de main (delayed_mastery, repair_diagnosis_recovery).
  let seq = 0;
  const ev = (at, extra = {}) => { seq++; return { type: 'EVIDENCE', evidence_id: 'e' + seq, attempt_id: 'att' + seq, activity_id: 'act' + seq, node_id: 'n1', phase: 'INDEPENDENT', result: 'CORRECT', status: 'CORRECT', is_independent: true, help_used: 0, observed_dimensions: ['direct_application'], question: { prompt: 'Problema sintético ' + seq }, timestamp: at, evidence_role: 'learning', evaluator_trust: 'deterministic', evaluator_version: 'local-production-v1', production_kind: 'numeric', purpose: 'practice', ...extra }; };
  // Un evento de evidencia entra al ledger y a la cobertura con la misma función que usa main (updateCoverage).
  const record = (goal, e) => { goal.events.push(e); return p.updateCoverage(goal, e.node_id, e); };
  // Lección completa, con la forma que genera main (explicación, ejemplo, error común y las cuatro preguntas por fase).
  const leccion = (nombre, resultado) => {
    const pregunta = (prompt, reference, kind, observable_dimensions) => ({ prompt, reference, kind, observable_dimensions });
    return { explanation: nombre + ': ' + resultado + '.', example: 'Ejemplo sintético de ' + nombre + '.', common_error: 'Confundir el orden de los pasos en ' + nombre + '.',
      check: pregunta('¿Qué idea de ' + nombre + ' confirma que la entendiste?', 'Describir el paso principal', 'explanation', ['conceptual']),
      guided: pregunta('Aplica ' + nombre + ' con el primer paso dado.', 'Completar el segundo paso', 'application', ['direct_application']),
      independent: pregunta('Aplica ' + nombre + ' a un caso nuevo.', 'Resultado del caso', 'application', ['direct_application']),
      integration: pregunta('Combina ' + nombre + ' con un paso previo y explica el resultado.', 'Resultado combinado', 'application', ['direct_application']),
      adaptation_mode: 'initial' };
  };
  const teach = (at, node = 'n1') => ({ type: 'TEACHING_EXPOSURE', node_id: node, at, policy_version: 'retrieval_gap_v1' });

  // (a) Reparación en curso: fallo del problema padre → diagnóstico de prerrequisito → episodio abierto.
  async function fixtureA() {
    const question = { prompt: 'Resuelve 2x + 3 = 7', reference: 'x = 2', kind: 'application', observable_dimensions: ['direct_application'], activity_id: 'parent-activity' };
    const parentEvent = { type: 'EVIDENCE', evidence_id: 'evidence-parent', attempt_id: 'attempt-parent', activity_id: 'parent-activity', node_id: 'n2', phase: 'INDEPENDENT', result: 'PARTIAL', status: 'PARTIAL', error_type: 'prerequisite', help_used: 0, answer: 'Sumé tres', observed_dimensions: [], timestamp: mx(24, 10) };
    const goal = { id: 'goal-a', profile_id: PROFILE.a, goal: 'Álgebra', nodes: [{ id: 'n1', name: 'Operaciones inversas', outcome: 'Aislar variables', prerequisites: [], kind: 'procedure', probe: { prompt: '¿Qué operación deshace sumar cinco?', reference: 'Restar cinco', kind: 'explanation', observable_dimensions: ['conceptual'] } }, { id: 'n2', name: 'Ecuaciones', outcome: 'Resolver ecuaciones', prerequisites: ['n1'], kind: 'procedure', probe: { prompt: 'Resuelve 2x + 3 = 7', reference: 'x = 2', kind: 'application', observable_dimensions: ['direct_application'] } }], coverage: [], learner: {}, reviews: [], lessons: { n1: leccion('Operaciones inversas', 'Se deshace cada operación en orden inverso'), n2: { ...leccion('Ecuaciones', 'Se despeja la incógnita'), independent: question } }, events: [parentEvent], repairEpisodes: [], contextStack: [], session: { mode: 'INDEPENDENT', node: 'n2', stack: [], stage: 'teach', tries: 0 } };
    p.setStoreForTests({ goals: [goal], active: goal.id });
    p.setProfileForTests({ profile_id: PROFILE.a, name: 'Sintético A', preferences: {} });
    const plan = { plan_version: p.REPAIR_TEACHING_VERSION, suspected_gaps: [{ gap_id: 'gap-inverse', node_id: 'n1', concept: 'Operaciones inversas', reason: 'Confundió la operación inversa', motivating_evidence: 'Sumó en vez de restar', confidence: 0.9, status: 'SUSPECTED' }], diagnostic_checks: [{ gap_id: 'gap-inverse', question: { prompt: '¿Qué operación deshace sumar cinco?', reference: 'Restar cinco', kind: 'explanation', observable_dimensions: ['conceptual'] } }] };
    p.createPendingRepairDiagnosis(goal, 'n2', 'INDEPENDENT', 'Sumé tres', { status: 'PARTIAL', error_type: 'prerequisite', feedback: 'Revisa la operación inversa' }, parentEvent);
    const outcome = await p.retryRepairDiagnosis(goal, { persist: async () => true, diagnose: async () => plan });
    assert.ok(outcome.episode, 'el diagnóstico debe abrir un episodio');
    assert.equal(goal.pending_repair_diagnosis, null);
    assert.equal(goal.repairEpisodes.length, 1);
    return save('a_reparacion', PROFILE.a);
  }

  // (b) Tema suficiente a falta de confirmar otro día, con el ancla de ayer.
  async function fixtureB() {
    const node = (id, i) => ({ id, name: 'Tema ' + id.toUpperCase(), level: i, prerequisites: [], outcome: 'Resolver', probe: { prompt: 'Explica ' + id, kind: 'explanation', reference: 'Explicación de ' + id, observable_dimensions: ['direct_application'] } });
    const goal = { id: 'goal-b', profile_id: PROFILE.b, goal: 'Pintura en polvo', nodes: [node('n1', 0), node('n2', 1)], learner: {}, reviews: [], lessons: { n1: leccion('Tema A', 'Resolver con el método de la capa'), n2: leccion('Tema B', 'Aplicar el segundo paso') }, events: [], coverage: [{ id: 'n1', name: 'Tema A', dimensions: [{ id: 'direct_application', name: 'Aplicación', required: true, evidence: [] }] }], session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 } };
    goal.events.push(teach(mx(24, 9)));
    p.setStoreForTests({ goals: [goal], active: goal.id });
    p.setProfileForTests({ profile_id: PROFILE.b, name: 'Sintético B', preferences: {} });
    for (const e of [ev(mx(24, 10)), ev(mx(24, 11))]) record(goal, e);
    assert.equal(p.createTrustAnchor(goal, 'n1', 'PRODUCTION', 'att-ancla-ayer', mx(24, 10, 30), { purpose: 'anchor', basis: 'numeric' }), true, 'el ancla de ayer debe crearse');
    p.setClockForTests(() => NOW);
    assert.equal(p.verified(goal, 'n1'), false, 'dos aciertos el mismo día y un ancla no bastan para dominio');
    assert.equal(p.sufficient(goal.coverage[0].dimensions[0], { events: goal.events }), true, 'la dimensión está suficiente');
    assert.equal(p.awaitingDelayed(goal, 'n1'), true, 'falta la confirmación de otro día');
    return save('b_confirmacion', PROFILE.b);
  }

  // (c) Enseñanza directa abierta tras un fallo.
  async function fixtureC() {
    const q = { prompt: '¿Qué controla el espesor de película?', reference: 'La cobertura y el curado', kind: 'explanation', observable_dimensions: ['conceptual'], activity_id: 'act-c' };
    const failure = { type: 'EVIDENCE', evidence_id: 'fail-c', attempt_id: 'att-c1', activity_id: 'act-c', node_id: 'n1', phase: 'INDEPENDENT', result: 'MISCONCEPTION', status: 'MISCONCEPTION', is_independent: false, help_used: 0, observed_dimensions: ['conceptual'], answer: 'La carga de la pistola', question: q, timestamp: mx(24, 16), evidence_role: 'learning', evaluator_trust: 'deterministic', evaluator_version: 'local-production-v1', production_kind: 'explanation', purpose: 'practice' };
    const goal = { id: 'goal-c', profile_id: PROFILE.c, goal: 'Pintura', nodes: [{ id: 'n1', name: 'Espesor de película', level: 0, prerequisites: [], outcome: 'Explicar el espesor', probe: { prompt: '¿Qué controla el espesor de película?', kind: 'explanation', reference: 'La cobertura y el curado', observable_dimensions: ['conceptual'] } }], learner: {}, reviews: [], events: [failure], coverage: [{ id: 'n1', name: 'Espesor de película', status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'Concepto', required: true, status: 'UNKNOWN', evidence: [] }] }], lessons: { n1: { ...leccion('Espesor de película', 'El espesor es la altura de la capa curada'), independent: q } }, session: { mode: 'INDEPENDENT', node: 'n1', stack: [], tries: 0, hints: 0 } };
    p.setStoreForTests({ goals: [goal], active: goal.id });
    p.setProfileForTests({ profile_id: PROFILE.c, name: 'Sintético C', preferences: {} });
    const opened = p.openDirect(goal, 'n1', 'INDEPENDENT', q, 'att-c1', { trigger: 'repair_partial', misconception: 'Confunde el espesor con el color' });
    assert.equal(opened, true, 'la enseñanza directa debe abrirse tras el fallo');
    assert.ok(goal.session.direct && goal.session.direct.status !== 'exhausted', 'la enseñanza directa debe quedar abierta');
    return save('c_ensenanza', PROFILE.c);
  }

  // (d) Sesión de hoy a medias: repaso hecho, meta diaria 10, racha de 4 días y borrador en texto plano.
  async function fixtureD() {
    const node = (id, i) => ({ id, name: 'Tema ' + id.toUpperCase(), level: i, prerequisites: [], outcome: 'Resolver', probe: { prompt: 'Explica ' + id, kind: 'explanation' } });
    const goal = { id: 'goal-d', profile_id: PROFILE.d, goal: 'Pintura en polvo', nodes: [node('n1', 0), node('n2', 1), node('n3', 2)], learner: {}, reviews: [{ id: 'n1', due: mx(22, 9), step: 0, history: [] }, { id: 'n2', due: mx(23, 9), step: 0, history: [] }, { id: 'n3', due: NOW + 5 * DAY, step: 0, history: [] }], events: ['n1', 'n2', 'n3'].map(id => ({ type: 'TEACHING_EXPOSURE', node_id: id, at: mx(20, 9) })), coverage: ['n1', 'n2', 'n3'].map(id => ({ id, name: 'Tema ' + id.toUpperCase(), status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'Concepto', required: true, status: 'UNKNOWN', evidence: [] }] })), lessons: { n1: leccion('Tema A', 'Primer concepto'), n2: leccion('Tema B', 'Segundo concepto'), n3: leccion('Tema C', 'Tercer concepto') }, session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 } };
    // Racha: 3 respuestas de estudio por día del 21 al 24; hoy solo 1 (sesión a medias, aún no cuenta).
    p.setStoreForTests({ goals: [goal], active: goal.id });
    p.setProfileForTests({ profile_id: PROFILE.d, name: 'Sintético D', preferences: {} });
    for (const day of [21, 22, 23, 24]) for (let k = 0; k < 3; k++) record(goal, ev(mx(day, 10 + k), { node_id: ['n1', 'n2', 'n3'][k], observed_dimensions: ['conceptual'] }));
    record(goal, ev(mx(25, 9), { node_id: 'n1', observed_dimensions: ['conceptual'] }));
    assert.equal(p.setDailyTarget(10), true, 'la meta diaria 10 debe guardarse');
    const daily = p.ensureDaily(goal, NOW);
    const first = daily.plan[0];
    assert.equal(first && first.kind, 'review', 'el primer bloque de hoy debe ser un repaso');
    assert.equal(p.dailyMark(goal, 'review', true), true, 'el repaso queda hecho');
    const pending = p.dailyCurrent(goal); // bloque que la app enseña a continuación
    const store = p.getStoreForTests();
    const streak = p.streak(store, NOW, 10);
    assert.ok(streak && (streak.current === 4 || streak.run === 4 || streak.days === 4), 'la racha debe ser de 4 días: ' + JSON.stringify(streak).slice(0, 200));
    const activityId = (pending && (pending.activity_id || pending.node_id)) || 'n1'; // clave del borrador sembrado
    const draftKey = 'ls-draft:' + PROFILE.d + ':' + activityId;
    return save('d_sesion', PROFILE.d, { [draftKey]: 'Pintura: el espesor depende de la cobertura y del curado; falta comparar con la carga de la pistola.' });
  }

  (async () => {
    await fixtureA();
    await fixtureB();
    await fixtureC();
    await fixtureD();
    process.exit(0);
  })().catch(error => { process.stderr.write('FALLO generador: ' + (error && error.stack || error) + '\n'); process.exit(1); });
}
