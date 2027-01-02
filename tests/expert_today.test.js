// expert_today_v1: cuándo entran solos en Hoy el caso práctico y la misión (reglas; el recorrido real está en browser_experto).
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', className: '', disabled: false, children: [], style: {}, dataset: {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, focus() {}, scrollIntoView() {} }; }
global.document = { getElementById: () => element(), createElement: t => element(t), body: element(), querySelectorAll: () => [], querySelector: () => null, addEventListener() {} };
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem() {} };
global.fetch = async () => ({ ok: false, json: async () => ({}) });
console.error = () => {}; // la lección pedida al final no tiene servidor: es esperado
const p = require('../app.js');
const DAY = 86400000, NOW = Date.now();
const all = b => (b.textContent || '') + ' ' + (b.children || []).map(all).join(' ');
const buttons = b => (b.children || []).flatMap(c => [...(c.type === 'button' ? [c.textContent] : []), ...buttons(c)]);

let n = 0;
const ok = (id, dim, extra = {}) => { n += 1; return { type: 'EVIDENCE', node_id: id, evidence_role: 'learning', phase: 'CONFIRMATION', result: 'CORRECT', status: 'CORRECT', is_independent: true, help_used: 0, attempt_id: 'at' + n, activity_id: 'ac' + n, evidence_id: 'ev' + n, observed_dimensions: [dim], question: { prompt: 'Pregunta ' + n }, timestamp: NOW - 60000 + n, trust_policy_version: 'open_answer_trust_v1', evaluator_trust: 'model_single', ...extra }; };
function goalOf() {
  const nodes = [], coverage = [];
  for (const [area, count] of [['area-1', 4], ['area-2', 4]]) for (let i = 1; i <= count; i++) {
    const id = `${area}-n${i}`;
    nodes.push({ id, name: id, outcome: 'o', level: i, prerequisites: i > 1 ? [`${area}-n${i - 1}`] : [], probe: { prompt: '¿' + id + '?', reference: 'r', kind: 'explanation', observable_dimensions: ['conceptual'] } });
    coverage.push({ id, name: id, prerequisites: [], dimensions: ['conceptual', 'direct_application'].map(d => ({ id: d, name: d, required: true, evidence: [] })) });
  }
  const ids = a => nodes.filter(x => x.id.startsWith(a)).map(x => x.id);
  return { id: 'g', goal: 'Meta', depth: 'experto', nodes, coverage, reviews: [], events: [], lessons: {}, learner: {}, contextStack: [], session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
    areas: [{ id: 'area-1', name: 'Uno', status: 'expanded', node_ids: ids('area-1') }, { id: 'area-2', name: 'Dos', status: 'expanded', node_ids: ids('area-2') }, { id: 'area-3', name: 'Tres', status: 'pending', node_ids: [] }] };
}
function load(goal) { p.setProfileForTests({ profile_id: 'p' }); p.setStoreForTests({ goals: [goal], active: goal.id, goal_id: goal.id, current: 0 }); return goal; }
const give = (goal, e) => { goal.events.push(e); goal.coverage.find(c => c.id === e.node_id).dimensions.find(d => e.observed_dimensions.includes(d.id)).evidence.push(e); return e; };


const fs = require('node:fs'), path = require('node:path');
const wrong = e => ({ ...e, result: 'MISCONCEPTION', status: 'MISCONCEPTION', is_independent: false });
// Tema trabajado: acierto propio hace dos días y dejado por confirmar.
const worked = (goal, id, t = NOW - 2 * DAY) => { goal.events.push({ ...ok(id, 'conceptual'), timestamp: t, at: t }, { type: 'CURRICULUM_CONTINUED', node_id: id, at: t }); };
const ready = (k = 3) => { const goal = load(goalOf()); for (let i = 1; i <= k; i++) worked(goal, 'area-1-n' + i); return goal; };
const ids = list => list.map(a => a.id);
const slot = (goal, at, due = 0, opts = {}) => p.expertSlot(goal, at, due, opts);
const kinds = (goal, at, opts) => p.buildDailyPlan(goal, at, opts).map(b => b.kind);

// --- nombres: dos funciones con el mismo nombre en partes distintas se pisan en silencio ---
{
  const dir = path.join(__dirname, '..', 'web'), seen = new Map();
  for (const f of fs.readdirSync(dir).filter(x => /^\d\d-.*\.js$/.test(x))) for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/^(?:async )?function\*? ([\w$]+)/gm)) {
    assert.ok(!seen.has(m[1]), `${m[1]} está en ${seen.get(m[1])} y en ${f}`); seen.set(m[1], f);
  }
}

// --- cuándo un área va avanzada ---
assert.deepEqual(ids(p.readyAreas(ready(2))), [], '2 de 4 temas no basta');
let g = ready(3);
assert.deepEqual(ids(p.readyAreas(g)), ['area-1'], '3 de 4 temas: avanzada');
g.events = g.events.filter(e => e.type !== 'EVIDENCE');
assert.deepEqual(ids(p.readyAreas(g)), [], 'dejar temas sin haber acertado no cuenta');
g = ready(3); g.events.push({ ...wrong(ok('area-1-n3', 'conceptual')), timestamp: NOW - DAY, at: NOW - DAY });
assert.deepEqual(ids(p.readyAreas(g)), [], 'si lo último fue un fallo, ese tema no cuenta');
g = load(goalOf()); for (let i = 1; i <= 4; i++) g.events.push({ type: 'PLACEMENT_SKIP', node_id: 'area-1-n' + i, basis: 'probed', at: NOW - DAY });
assert.deepEqual(ids(p.readyAreas(g)), ['area-1'], 'lo ubicado por el diagnóstico cuenta como avance');
assert.equal(p.caseTurn(g, NOW), null, 'pero sin respuestas propias no hay caso');
g = ready(3); g.areas[0].status = 'pending';
assert.deepEqual(ids(p.readyAreas(g)), []);

// --- el caso ---
g = ready(3);
assert.deepEqual(kinds(g, NOW), ['case_stage'], 'la etapa ocupa la sesión corta');
assert.deepEqual(kinds(g, NOW, { lowQuota: true }).includes('case_stage'), false, 'con poca cuota no');
g.contextStack = [{ context_id: 'x' }];
assert.deepEqual(kinds(g, NOW), ['resume_repair'], 'una reparación abierta manda');
g = ready(3);
assert.equal(p.caseTurn(g, NOW).area_id, 'area-1');
assert.deepEqual(p.casePickFor(g, g.areas[0]).sort(), ['area-1-n1', 'area-1-n2', 'area-1-n3']);
worked(g, 'area-2-n1', NOW - DAY);
assert.ok(!p.casePickFor(g, g.areas[0]).includes('area-2-n1'), 'con 3 temas propios no mezcla otra área');
// en curso: una etapa cada tres días; en intensiva, cada día
g.expert_since = NOW; g.cases = [{ case_id: 'c1', title: 'T', status: 'ACTIVE', node_ids: ['area-1-n1', 'area-1-n2', 'area-1-n3'], stage_count: 3 }]; g.area_cases = [{ area_id: 'area-1', case_id: 'c1', at: NOW }];
g.events.push({ type: 'EXPERT_STAGE_DONE', case_id: 'c1', at: NOW });
assert.equal(p.caseTurn(g, NOW), null, 'una etapa por día');
assert.equal(p.caseTurn(g, NOW + 2 * DAY), null);
assert.equal(p.caseTurn(g, NOW + DAY, { intensive: true }).case_id, 'c1');
assert.equal(p.caseTurn(g, NOW + 3 * DAY).case_id, 'c1', 'retoma el mismo caso');
// repasos vencidos: esperan su turno, pero el caso no queda fuera para siempre
assert.equal(slot(g, NOW + 4 * DAY, 2), null);
assert.equal(slot(g, NOW + 5 * DAY, 2).kind, 'case_stage');
assert.equal('late' in slot(g, NOW + 5 * DAY, 2), false);
assert.equal(slot(g, NOW + 10 * DAY).kind, 'mission', 'la misión con 10 días de espera va antes que el caso');
// terminado o abandonado: no se repite en esa área
for (const status of ['FINISHED', 'ABANDONED']) { g.cases[0].status = status; assert.equal(p.areaHadCase(g, g.areas[0]), true); assert.equal(p.caseTurn(g, NOW + 9 * DAY), null, status); }
// un caso hecho por su cuenta en Más también cuenta
g.area_cases = []; assert.equal(p.areaHadCase(g, g.areas[0]), true);
// «Hoy no»: tres días sin insistir, y la sesión sigue
g = ready(3); g.daily = { version: 'daily_session_v1', date: p.dailyDate(NOW), plan: p.buildDailyPlan(g, NOW), index: 0, started_at: NOW };
const before = g.events.filter(e => e.type === 'EVIDENCE').length;
p.caseTodaySnooze(g);
assert.deepEqual(g.daily.plan.map(b => b.kind + ':' + b.status), ['case_stage:skipped', 'learn:pending']);
assert.equal(g.events.filter(e => e.type === 'EVIDENCE').length, before, 'dejarlo no crea evidencia');
assert.equal(p.caseTurn(g, NOW + 2 * DAY), null); assert.ok(p.caseTurn(g, NOW + 4 * DAY));

// saltar, salir o abandonar la pantalla no deja sin temas nuevos (60 días sin cumplir el bloque)
for (const due of [0, 1, 2]) {
  g = ready(3); const count = { case_stage: 0, mission: 0, learn: 0 };
  for (let d = 0; d < 60; d++) {
    g.reviews = Array.from({ length: due }, (_, i) => ({ id: 'area-1-n' + (i + 1), due: NOW - DAY, step: 1, history: [], deferrals: [] })); g.daily = null;
    for (const b of p.ensureDaily(g, NOW + d * DAY, {}).plan) if (b.kind in count) count[b.kind] += 1;
  }
  assert.ok(count.learn >= 30, `con ${due} repasos hay temas nuevos al menos la mitad de los días: ` + JSON.stringify(count));
  assert.ok(count.case_stage >= 9 && count.mission >= 3, `con ${due} repasos llegan el caso y la misión: ` + JSON.stringify(count));
}
// un caso pedido en «Más» sin área avanzada no desplaza la ruta; uno programado por Hoy sigue aunque el área baje
g = load(goalOf()); worked(g, 'area-1-n1'); g.cases = [{ case_id: 'm', title: 'T', status: 'ACTIVE', node_ids: ['area-1-n1'] }];
assert.equal(p.caseTurn(g, NOW), null);
g.area_cases = [{ area_id: 'area-1', case_id: 'm', at: NOW }]; assert.equal(p.caseTurn(g, NOW).case_id, 'm');

// «Hoy no» devuelve el repaso que se apartó
g = ready(3); g.expert_since = NOW - 6 * DAY; g.reviews = [1, 2].map(i => ({ id: 'area-1-n' + i, due: NOW - DAY, step: 1, history: [], deferrals: [] }));
p.ensureDaily(g, NOW, {}); assert.deepEqual(g.daily.plan.map(b => b.kind), ['review', 'case_stage']);
g.daily.plan[0].status = 'done'; g.daily.index = 1; p.caseTodaySnooze(g);
assert.deepEqual(g.daily.plan.map(b => b.kind), ['review', 'case_stage', 'review', 'learn']); assert.equal(g.daily.extra_due, 0);
// el caso no tapa la práctica variada ni la misión: en 30 días de caso seguido quedan días pares e impares libres
{ g = ready(3); g.expert_since = NOW; const free = [0, 0]; g.cases = [{ case_id: 'c', title: 'T', status: 'ACTIVE', node_ids: [] }]; g.area_cases = [{ area_id: 'area-1', case_id: 'c', at: NOW }];
  for (let d = 0; d < 30; d++) { g.daily = null; const plan = p.ensureDaily(g, NOW + d * DAY, {}).plan; if (!plan.some(b => b.kind === 'case_stage')) free[d % 2] += 1; }
  assert.ok(free[0] >= 7 && free[1] >= 7, JSON.stringify(free)); }

// --- la misión ---
g = ready(3); g.area_cases = [{ area_id: 'area-1', case_id: 'viejo', at: NOW - 9 * DAY }]; g.cases = [];
assert.ok(p.caseTurn(g, NOW), 'un caso perdido al restaurar no deja al área sin el suyo');
g.cases = [{ case_id: 'viejo', status: 'FINISHED', node_ids: [] }];
const m = [0, 1].map(k => slot(g, NOW + k * DAY)).filter(Boolean);
assert.equal(m.length, 1, 'días alternos: los otros son de práctica'); assert.equal(m[0].kind, 'mission');
assert.ok(['area-1-n1', 'area-1-n2', 'area-1-n3'].includes(m[0].node_id));
const on = [0, 1].map(k => NOW + k * DAY).find(t => slot(g, t));
assert.deepEqual(kinds(g, on), ['mission', 'learn'], 'es breve: conserva el tema del día');
assert.deepEqual(kinds(g, on, { lowQuota: true }), ['mission', 'learn'], 'no gasta llamadas');
g.missions = [{ id: 'm1', node_id: m[0].node_id, status: 'done', created_at: on - 6 * DAY }];
assert.equal(p.missionTurn(g, on), null, 'una por semana');
g.missions[0].created_at = on - 8 * DAY;
assert.notEqual(p.missionTurn(g, on).node_id, m[0].node_id, 'prefiere un tema sin misión');
g.missions[0].status = 'open'; assert.equal(p.missionTurn(g, on), null, 'con una abierta no se ofrece otra');
g.missions = []; g.events.push({ type: 'MISSION_SKIPPED', at: on - DAY }); assert.equal(p.missionTurn(g, on), null, '«Ahora no» se respeta una semana');
assert.equal(p.missionTurn(load(goalOf()), on), null, 'sin área avanzada no hay misión');

// --- Hoy: consultar no cambia nada ---
g = ready(3); const snap = JSON.stringify(g.events);
assert.equal(p.expertHoyLine(g, 0, NOW), 'Hoy: un caso para usar junto lo de «Uno»');
assert.equal(p.expertHoyLine(g, 1, NOW), 'Hoy: un repaso y un caso para usar junto lo de «Uno»');
assert.equal(JSON.stringify(g.events), snap); assert.equal(g.daily, undefined);
console.log('expert_today: OK');
process.exit(0);
