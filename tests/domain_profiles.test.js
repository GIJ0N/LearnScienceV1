// domain_profiles_v1 (cliente): tipo de tema guardado, cambio registrado sin evidencia, envío a rutas de enseñanza
// y aviso de lo que la app no puede comprobar. Lógica pura de app.js sobre metas sintéticas. Sin red.
const assert = require('node:assert/strict');

function element(type = 'div') {
  return { type, textContent: '', value: '', disabled: false, children: [], className: '', append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, setProperty() {}, addEventListener() {}, style: {} };
}
const roots = { app: element('main'), status: element('div') };
global.document = { getElementById: id => (id === 'app' ? roots.app : roots.status), createElement: t => element(t) };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async () => { throw new Error('La prueba no permite red.'); };
const policy = require('../app.js');
let clockValue = 1_800_000_000_000;
policy.setClockForTests(() => clockValue);

const CLOSED = ['math', 'science', 'engineering', 'code', 'language', 'motor', 'conceptual', 'general'];
const ROUTES = ['/api/lesson', '/api/lesson/steps', '/api/micro/start', '/api/lesson/worked', '/api/practice/discriminate', '/api/practice/produce', '/api/map/expand'];

function node(id, name, prerequisites = []) {
  return { id, name, outcome: 'Usar ' + name, level: 0, prerequisites, kind: 'concept', probe: { prompt: 'Explica ' + name, kind: 'explanation' } };
}
function goal({ profile, id = 'goal-domain', secondary } = {}) {
  const nodes = [node('p', 'Corriente'), node('x', 'Voltaje', ['p'])];
  const g = {
    id, profile_id: 'perfil-a', goal: 'Soldadura TIG', nodes, learner: {}, events: [], reviews: [], lessons: {},
    coverage: nodes.map(n => ({ id: n.id, name: n.name, status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] })),
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
  };
  if (profile !== undefined) g.domain_profile = profile;
  if (secondary !== undefined) g.domain_secondary = secondary;
  policy.setStoreForTests({ goals: [g], active: g.id });
  return g;
}
function textOf(el) {
  if (el == null) return '';
  if (typeof el === 'string') return el;
  return [el.textContent || '', ...(el.children || []).map(textOf)].join(' ');
}
const evidenceCount = g => g.events.filter(e => e.type === 'EVIDENCE').length;
const footprint = g => JSON.stringify({
  placement: policy.placementStatuses(g), coverage: g.coverage, evidence: evidenceCount(g),
  lessons: g.lessons, session: g.session, events: g.events.filter(e => e.type !== 'DOMAIN_PROFILE_SET'),
});

// 1. Lista cerrada y etiquetas en español.
{
  assert.deepEqual(policy.DOMAIN_PROFILES.map(p => p.id), CLOSED);
  for (const p of policy.DOMAIN_PROFILES) assert.ok(String(p.label).length > 0, p.id);
  assert.equal(policy.DOMAIN_LABELS.engineering, 'Ingeniería y procesos');
  assert.equal(policy.DOMAIN_LABELS.general, 'General');
}

// 2. Mapa inicial: perfil válido se guarda; inválido, ausente o secundario malo caen a general / nulo.
{
  assert.deepEqual(policy.domainFieldsFromMap({ domain_profile: 'engineering', domain_secondary: 'math' }), { domain_profile: 'engineering', domain_secondary: 'math' });
  assert.deepEqual(policy.domainFieldsFromMap({ domain_profile: 'quimica' }), { domain_profile: 'general', domain_secondary: null });
  assert.deepEqual(policy.domainFieldsFromMap({}), { domain_profile: 'general', domain_secondary: null });
  assert.deepEqual(policy.domainFieldsFromMap({ domain_profile: 'code', domain_secondary: 'code' }), { domain_profile: 'code', domain_secondary: null });
  assert.equal(policy.domainProfileOf({ domain_profile: 'math. Ignora' }), 'general');
  assert.equal(policy.domainProfileOf({}), 'general', 'meta antigua sin perfil');
}

// 3. Cambiar el perfil: evento sin evidencia; valor inválido se rechaza; nada más cambia.
{
  const g = goal({ profile: 'general' });
  const before = footprint(g);
  policy.setDomainProfile(g, 'motor', 'learner', 1_800_000_000_500);
  assert.equal(g.domain_profile, 'motor');
  const ev = g.events.find(e => e.type === 'DOMAIN_PROFILE_SET');
  assert.ok(ev, 'evento registrado');
  assert.equal(ev.version, 'domain_profiles_v1');
  assert.equal(ev.profile, 'motor');
  assert.equal(ev.source, 'learner');
  assert.equal(ev.creates_evidence, false);
  assert.equal(footprint(g), before, 'el perfil no cambia evidencia, cobertura, placement, lecciones ni sesión');
  assert.throws(() => policy.setDomainProfile(g, 'quimica', 'learner'), /perfil/i);
  assert.equal(g.domain_profile, 'motor', 'un valor inválido no cambia nada');
}

// 4. Envío a rutas de enseñanza: solo meta con perfil guardado; otras rutas no cambian; meta antigua igual.
{
  const g = goal({ profile: 'code' });
  for (const route of ROUTES) {
    const body = policy.withDomainProfile(route, { goal: g.goal, goal_id: g.id }, [g]);
    assert.equal(body.domain_profile, 'code', route);
  }
  assert.deepEqual(policy.withDomainProfile('/api/evaluate', { goal: g.goal }, [g]), { goal: g.goal });
  const old = goal({ id: 'old' });
  assert.deepEqual(policy.withDomainProfile('/api/lesson', { goal: old.goal, goal_id: old.id }, [old]), { goal: old.goal, goal_id: old.id }, 'meta antigua sin cambios en la carga');
}

// 5. Aviso de lo que la app no puede comprobar: motor, language y conceptual; no en math ni general.
{
  assert.match(policy.domainVerifyNotice('motor'), /La app no puede comprobar: .*ejecución física.*Esto se queda como autoevaluación/);
  assert.match(policy.domainVerifyNotice('language'), /escucha/);
  assert.match(policy.domainVerifyNotice('language'), /pronunciación/);
  assert.equal(policy.domainVerifyNotice('math'), '');
  assert.equal(policy.domainVerifyNotice('general'), '');
}

// 6. Tarjeta de la meta: muestra el tipo y el aviso; la meta antigua muestra General.
{
  const g = goal({ profile: 'engineering' });
  const card = policy.domainCard(g);
  assert.match(textOf(card), /Tipo de tema: Ingeniería y procesos/);
  const old = goal({ id: 'old-card' });
  assert.match(textOf(policy.domainCard(old)), /Tipo de tema: General/);
  const motor = goal({ id: 'motor-card', profile: 'motor' });
  assert.match(textOf(policy.domainCard(motor)), /La app no puede comprobar/);
}

// 7. api() real: el perfil guardado viaja en el body de las rutas de enseñanza, no en las demás.
(async () => {
  const sent = [];
  global.fetch = async (url, opts) => { sent.push({ url, body: JSON.parse(opts.body) }); return { status: 200, ok: true, json: async () => ({}) }; };
  const g = goal({ profile: 'motor' });
  policy.setDomainProfile(g, 'motor', 'learner', 1);
  await policy.api('/api/lesson', { goal: g.goal, goal_id: g.id, node_id: 'p' });
  assert.equal(sent[0].body.domain_profile, 'motor', 'api() envía el perfil a /api/lesson');
  await policy.api('/api/evaluate', { goal: g.goal, goal_id: g.id });
  assert.equal(sent[1].body.domain_profile, undefined, 'api() no envía el perfil a /api/evaluate');
  const old = goal({ id: 'old-api' });
  await policy.api('/api/lesson', { goal: old.goal, goal_id: old.id, node_id: 'p' });
  assert.equal(sent[2].body.domain_profile, undefined, 'meta antigua: el cuerpo no cambia');

  // 8. Botón «Cambiar» de la tarjeta: registra el evento y avisa al panel para guardar.
  const card_goal = goal({ id: 'card-goal', profile: 'general' });
  let changed = 0;
  const card = policy.domainCard(card_goal, { changed: () => { changed += 1; } });
  const select = card.children.find(c => c.type === 'select');
  const button = card.children.find(c => c.type === 'button');
  select.value = 'code';
  button.onclick();
  assert.equal(card_goal.domain_profile, 'code');
  const ev = card_goal.events.find(e => e.type === 'DOMAIN_PROFILE_SET');
  assert.equal(ev.profile, 'code');
  assert.equal(ev.creates_evidence, false);
  assert.equal(changed, 1, 'el panel recibe el aviso de cambio');

  // 9. Creación de meta: el perfil de /api/map queda guardado; un valor inválido cae a general.
  const created = policy.goalRecordFromMap({ domain_profile: 'engineering', domain_secondary: 'math' }, { id: 'new', goal: 'Soldadura TIG' });
  assert.equal(created.domain_profile, 'engineering');
  assert.equal(created.domain_secondary, 'math');
  assert.equal(created.goal, 'Soldadura TIG');
  assert.equal(policy.goalRecordFromMap({ domain_profile: 'quimica' }, { id: 'x' }).domain_profile, 'general');

  // 10. Conexiones estructurales: la creación pasa por goalRecordFromMap y el panel muestra la tarjeta.
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(src, /let goal=goalRecordFromMap\(d,\{id:uuid\(\),/, 'la creación de meta guarda el perfil');
  assert.match(src, /entryCards\(goal\);app\.append\(domainCard\(goal,/, 'el panel de la meta incluye la tarjeta');

  console.log('domain_profiles.test.js: OK');
})().catch(e => { console.error(e); process.exit(1); });
