// browser_experto_v1 (expert_today_v1): el caso práctico y la misión entran solos en Hoy con un área avanzada,
// en un Chromium real contra tools/serve_flow_demo.py (proveedor simulado, sin Gemini).
const assert = require('node:assert/strict');
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const VIEW = { width: 390, height: 844 };

function loadPlaywright() {
  const errors = [];
  try { return require('playwright'); } catch (e) { errors.push('require("playwright"): ' + e.message.split('\n')[0]); }
  try { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch (e) { errors.push('npm root -g: ' + e.message.split('\n')[0]); }
  console.error('FALLO: Playwright no está disponible, así que la prueba de caso y misión en Hoy NO se ejecutó.\n' + errors.join('\n'));
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-experto-'));
const db = path.join(tmp, 'experto.sqlite3');
let server = null;
function stopServer() { if (server && server.exitCode === null && !server.killed) server.kill('SIGKILL'); }
process.on('exit', () => { stopServer(); fs.rmSync(tmp, { recursive: true, force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServer(); process.exit(130); });

async function startServer() {
  const port = await freePort();
  server = spawn(PYTHON, ['tools/serve_flow_demo.py', '--db', db, '--port', String(port)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('el simulador no arrancó en 30 s\n' + log)), 30000);
    const onData = d => { log += d; if (log.includes('DEMOSTRACIÓN DEL RECORRIDO') && log.includes('http://127.0.0.1:' + port)) { clearTimeout(timer); resolve(); } };
    server.stdout.on('data', onData); server.stderr.on('data', onData);
    server.on('exit', code => { clearTimeout(timer); reject(new Error('el simulador terminó (' + code + ')\n' + log)); });
  });
  return 'http://127.0.0.1:' + port + '/';
}

async function post(url, route, body) {
  const r = await fetch(url + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json();
}

async function sembrar(url, nombre, store) {
  await post(url, 'api/profile/create', { name: nombre });
  const lista = await post(url, 'api/profiles/list', {});
  const perfil = (lista.profiles || []).find(x => x.name === nombre);
  assert.ok(perfil, 'no se creó el perfil ' + nombre);
  const cargado = await post(url, 'api/profile/load', { profile_id: perfil.profile_id });
  const r = await post(url, 'api/profile/save', { profile_id: perfil.profile_id, store, expected_revision: cargado.revision });
  assert.ok(r.revision, 'no se pudo sembrar el estado: ' + JSON.stringify(r).slice(0, 200));
  return perfil.profile_id;
}

async function abrir(browser, url, nombre, store) {
  await sembrar(url, nombre, store);
  const ctx = await browser.newContext({ viewport: VIEW });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.getByRole('button', { name: nombre, exact: true }).click();
  await page.getByRole('button', { name: 'Hoy', exact: true }).waitFor({ state: 'visible', timeout: 20000 });
  const meta = page.getByRole('button', { name: 'Pintura en polvo', exact: true });
  if (await meta.count()) await meta.first().click();
  return { ctx, page };
}

async function metaNueva(url, cambios = () => {}) {
  const store = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'main_b587264_d_sesion.json'), 'utf8')).store;
  const mapa = await post(url, 'api/map', { goal: 'Pintura en polvo', context: '', depth: 'experto' });
  assert.ok(mapa.nodes, 'el simulador no creó el mapa: ' + JSON.stringify(mapa).slice(0, 200));
  const goal = Object.assign(store.goals[0], {
    nodes: mapa.nodes, coverage: mapa.coverage, areas: mapa.areas, map_version: 2, start_level: 'intermedio',
    events: [], lessons: {}, learner: {}, reviews: [], graph: null, daily: null, mixed: null, production: null, challenge: null, beto: null,
    contextStack: [], placement: { version: 'placement_v1', status: 'declined' }, session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
  });
  cambios(goal);
  return store;
}
const boton = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const ver = (loc, timeout = 15000) => loc.first().waitFor({ state: 'visible', timeout });
const estado = page => page.evaluate(() => { const x = g(); return { page, mode: x.session.mode, node: x.session.node, daily: x.daily, events: x.events, cases: x.cases || [], area_cases: x.area_cases || [], missions: x.missions || [], snooze: x.expert_snooze || 0, racha: streak(store, now()).current ?? streak(store, now()) }; });
function vigilar(page, errores) { page.on('pageerror', e => errores.push(e.message)); return errores; }

const DAY = 86400000;
// Área 1 con todos sus temas menos uno avanzados: acierto propio y «por confirmar» en los repasos. Sin repasos vencidos.
const avanzada = (extra = () => {}) => G => {
  const ids = G.areas[0].node_ids, at = Date.now() - 2 * DAY;
  ids.slice(0, Math.ceil(ids.length * 0.7)).forEach((id, i) => {
    G.events.push({ type: 'EVIDENCE', node_id: id, evidence_role: 'learning', phase: 'INDEPENDENT', result: 'CORRECT', status: 'CORRECT', is_independent: true, help_used: 0, attempt_id: 'seed-' + i, activity_id: 'seed-act-' + i, timestamp: at + i, at: at + i, observed_dimensions: ['conceptual'], evidence_dimensions: ['conceptual'] });
    G.events.push({ type: 'CURRICULUM_CONTINUED', node_id: id, at: at + i });
  });
  extra(G, ids);
};
// El reloj de la página se adelanta hasta el día pedido: paridad 0 (práctica) o 1 (misión).
const dia = (page, n) => page.evaluate(d => { setClockForTests(() => Date.now() + d * 86400000); page = 'dashboard'; render(); }, n);
const LARGA = 'creo que la pieza salió con aceite del lavado, porque el horno y el espesor están en rango';
const foto = async (page, n) => { if (process.env.FOTOS) await page.screenshot({ path: path.join(process.env.FOTOS, n + '.png') }); };

async function casoEnHoy(browser, url) {
  const { ctx, page } = await abrir(browser, url, 'Caso en Hoy', await metaNueva(url, avanzada()));
  const errores = vigilar(page, []);
  await ver(page.getByText(/^Hoy: un caso para usar junto lo de «Preparación de la pieza»$/));
  await foto(page, '1-hoy');
  await boton(page, 'Empezar · unos 5 minutos').click();
  await ver(page.getByText('Ya puedes usar junto lo de «Preparación de la pieza»'));
  await foto(page, '2-oferta');
  let e = await estado(page);
  assert.deepEqual(e.daily.plan.map(b => b.kind), ['case_stage'], 'la etapa ocupa la sesión corta');
  await boton(page, 'Empezar el caso').click();
  await ver(page.getByText(/^Etapa 1 de 3/));
  await foto(page, '3-etapa');
  await page.locator('textarea').first().fill('bien: ' + LARGA);
  await page.reload(); // recargar a media etapa conserva el caso, el borrador y el bloque
  await ver(boton(page, 'Calificar esta etapa'));
  assert.equal(await page.locator('textarea').first().inputValue(), 'bien: ' + LARGA);
  await boton(page, 'Calificar esta etapa').click();
  await ver(boton(page, 'Listo con el caso por hoy'));
  await foto(page, '4-calificada');
  await page.reload();
  await ver(boton(page, 'Listo con el caso por hoy'));
  await boton(page, 'Listo con el caso por hoy').click();
  await ver(page.getByText('Listo por hoy ✓'));
  await ver(page.getByText('Avanzaste en tu caso «La capa se levanta en un lote de puertas».'));
  await foto(page, '5-cierre');
  e = await estado(page);
  const etapas = e.events.filter(x => x.type === 'EVIDENCE' && x.case_id);
  assert.ok(etapas.length >= 1 && etapas.every(x => x.phase === 'CASE' && x.help_used === 0), 'la etapa conserva su contrato de evidencia');
  assert.equal(e.events.filter(x => x.type === 'EXPERT_STAGE_DONE').every(x => x.creates_evidence === false), true);
  assert.equal(e.area_cases.length, 1);
  assert.ok(Number(e.racha) >= 1, 'el día de caso cuenta para la racha: ' + e.racha);
  // Los dos días siguientes descansa; al tercero sigue con la etapa 2 sin crear otro caso.
  await dia(page, 1);
  assert.equal(await page.getByText(/una etapa de tu caso/).count(), 0);
  await dia(page, 3);
  await ver(page.getByText(/una etapa de tu caso «La capa se levanta en un lote de puertas»/));
  await boton(page, 'Empezar · unos 5 minutos').click();
  await ver(page.getByText(/^Etapa 2 de 3/));
  await page.locator('textarea').first().fill('mal: ' + LARGA);
  await boton(page, 'Calificar esta etapa').click();
  await boton(page, 'Hacer otra etapa ahora').click();
  await ver(page.getByText(/^Etapa 3 de 3/));
  await page.locator('textarea').first().fill('bien: separo el lote y corrijo el lavado antes de volver a pintar una muestra');
  await boton(page, 'Calificar esta etapa').click();
  await ver(page.getByText('Terminaste el caso ✓'));
  await foto(page, '6-terminado');
  await boton(page, 'Seguir').click();
  await ver(page.getByText('Listo por hoy ✓'));
  e = await estado(page);
  assert.equal(e.cases.filter(c => c.status === 'FINISHED').length, 1);
  await dia(page, 6);
  assert.equal(await page.getByText(/^Hoy: .*caso/).count(), 0, 'un solo caso por área');
  assert.deepEqual(errores, []);
  await ctx.close();
}

// Sin proveedor o sin ganas: siempre se puede seguir con la ruta, y no se insiste al día siguiente.
async function casoSinSalida(browser, url) {
  const { ctx, page } = await abrir(browser, url, 'Caso sin proveedor', await metaNueva(url, avanzada()));
  const errores = vigilar(page, []);
  await fetch(url + '__control?reset=1&fail=/api/case:99');
  await boton(page, 'Empezar · unos 5 minutos').click();
  await boton(page, 'Empezar el caso').click();
  await page.waitForFunction(() => !busy);
  await ver(boton(page, 'Empezar el caso'));
  await boton(page, 'Hoy no; seguir con la ruta').click();
  await ver(page.locator('.study-panel'));
  await page.waitForFunction(() => !busy && dailyCurrent(g())?.kind === 'learn');
  const e = await estado(page);
  assert.deepEqual(e.daily.plan.map(b => b.kind + ':' + b.status), ['case_stage:skipped', 'learn:pending']);
  assert.ok(e.snooze > Date.now());
  assert.equal(e.area_cases.length, 0, 'un caso que no se creó no gasta el turno del área');
  await fetch(url + '__control?reset=1');
  await dia(page, 2);
  assert.equal(await page.getByText(/^Hoy: un caso/).count(), 0);
  await dia(page, 4);
  await ver(page.getByText(/^Hoy: un caso/));
  assert.deepEqual(errores, []);
  await ctx.close();
}

async function casoTerminado(browser, url) {
  const { ctx, page } = await abrir(browser, url, 'Caso terminado', await metaNueva(url, avanzada()));
  const errores = vigilar(page, []);
  await boton(page, 'Empezar · unos 5 minutos').click();
  await boton(page, 'Empezar el caso').click();
  for (let i = 1; i <= 3; i++) {
    await ver(page.getByText(new RegExp('^Etapa ' + i + ' de 3 ·')));
    await page.locator('textarea').first().fill('No sé');
    await boton(page, 'Calificar esta etapa').click();
    if (i < 3) await boton(page, 'Hacer otra etapa ahora').click();
  }
  await ver(page.getByText('Terminaste el caso ✓'));
  await page.reload(); // terminado y recargado: sigue el resumen, nunca la oferta de otro caso
  await ver(page.getByText('Terminaste el caso ✓'));
  assert.equal(await boton(page, 'Empezar el caso').count(), 0);
  await boton(page, 'Seguir').click();
  await ver(page.getByText('Avanzaste en tu caso «La capa se levanta en un lote de puertas».'));
  assert.equal(await page.getByText('Lo que ya puedes hacer:').count(), 0, 'con «No sé» no hay logros');
  const e = await estado(page);
  assert.equal(e.events.filter(x => x.type === 'EVIDENCE' && x.case_id).length, 0);
  assert.deepEqual(errores, []);
  await ctx.close();
}

// Abandonar y recargar no ofrece otro caso de la misma área; «Más» conserva los casos anteriores.
async function casoAbandonado(browser, url) {
  const { ctx, page } = await abrir(browser, url, 'Caso abandonado', await metaNueva(url, avanzada()));
  const errores = vigilar(page, []);
  await boton(page, 'Empezar · unos 5 minutos').click();
  await boton(page, 'Empezar el caso').click();
  await boton(page, 'Abandonar este caso').click();
  await ver(page.getByText(/^Este caso quedó cerrado/));
  await page.reload();
  await ver(page.getByText(/^Este caso quedó cerrado/));
  assert.equal(await boton(page, 'Empezar el caso').count(), 0);
  await page.evaluate(() => { page = 'mas'; render(); });
  await boton(page, 'Caso práctico').first().click();
  await ver(boton(page, 'Empezar otro caso').or(boton(page, 'Empezar un caso')));
  await boton(page, 'Volver al mapa').click();
  await boton(page, 'Continuar').click();
  await boton(page, 'Seguir con la ruta').click();
  await page.waitForFunction(() => !busy && dailyCurrent(g())?.kind === 'learn');
  const e = await estado(page);
  assert.equal(e.area_cases.length, 1);
  // El bloque apunta a un caso que el servidor ya no tiene (perfil restaurado): hay salida y no se ofrece reintentar en vano.
  await page.evaluate(() => { const x = g(); x.daily.plan = [{ kind: 'case_stage', case_id: 'case-perdido', status: 'pending' }]; x.daily.index = 0; x.session.mode = 'DIAGNOSTIC'; x.session.node = null; caseReset(x); page = 'case'; render(); });
  await ver(page.getByText('Este caso ya no está disponible.'));
  await boton(page, 'Seguir con la ruta').click();
  await page.waitForFunction(() => !busy && dailyCurrent(g())?.kind === 'learn');
  assert.deepEqual(errores, []);
  await ctx.close();
}

// El servidor creó el caso pero la respuesta se perdió: el segundo intento lo retoma. Y si se cerró en otra pantalla, se repinta.
async function casoRecuperado(browser, url) {
  const { ctx, page } = await abrir(browser, url, 'Caso recuperado', await metaNueva(url, avanzada()));
  const errores = vigilar(page, []);
  let cortes = 1;
  await page.route(u => new URL(u).pathname === '/api/case', async r => { if (cortes-- > 0) { await r.fetch(); await r.abort(); } else await r.continue(); });
  await boton(page, 'Empezar · unos 5 minutos').click();
  await boton(page, 'Empezar el caso').click();
  await page.waitForFunction(() => !busy);
  await boton(page, 'Empezar el caso').click();
  await ver(page.getByText(/^Etapa 1 de 3 ·/));
  assert.equal((await estado(page)).area_cases.length, 1);
  await page.evaluate(() => api('/api/case/abandon', { goal_id: g().id, case_id: caseUI.view.case_id }));
  await page.locator('textarea').first().fill('bien: ' + LARGA);
  await boton(page, 'Calificar esta etapa').click();
  await ver(page.getByText(/^Este caso quedó cerrado/));
  await boton(page, 'Seguir con la ruta').click();
  await page.waitForFunction(() => !busy && dailyCurrent(g())?.kind === 'learn');
  assert.deepEqual(errores, []);
  await ctx.close();
}

async function misionEnHoy(browser, url) {
  // El área ya tuvo su caso: queda la misión, en un día impar.
  const { ctx, page } = await abrir(browser, url, 'Mision en Hoy', await metaNueva(url, avanzada((G, ids) => { G.area_cases = [{ area_id: G.areas[0].id, case_id: 'case-viejo', at: Date.now() - 5 * DAY }]; G.cases = [{ case_id: 'case-viejo', title: 'Caso anterior', status: 'FINISHED', node_ids: ids.slice(0, 3), stage_count: 3, created_at: Date.now() - 5 * DAY }]; G.mission_place = 'casa'; })));
  const errores = vigilar(page, []);
  const par = await page.evaluate(() => dailyDayNumber(now()) % 2 === 0);
  await dia(page, par ? 1 : 0);
  await boton(page, 'Empezar · unos 5 minutos').click();
  await ver(boton(page, 'La hago'));
  // sin llamadas de IA la misión sigue a mano, y «Mi camino» también la abre
  await page.evaluate(() => { page = 'dashboard'; briefInfo[g().id] = { reserve: 0, calls_left: 0, at: now() }; render(); });
  await boton(page, 'Continuar').click();
  await ver(boton(page, 'La hago'));
  await page.evaluate(() => { missionUI = null; return task('Abriendo tu sesión…', async () => { dailyRun(g()); }); });
  await ver(boton(page, 'La hago'));
  await foto(page, '7-mision');
  let e = await estado(page);
  assert.deepEqual(e.daily.plan.map(b => b.kind), ['mission', 'learn'], 'la misión es breve y conserva el tema del día');
  await boton(page, 'La hago').click();
  await page.locator('textarea').nth(0).fill('mañana en casa, al desayunar');
  await page.locator('textarea').nth(1).fill('que el agua no se extenderá');
  await boton(page, 'Guardar mi predicción').click();
  await ver(boton(page, 'Seguir con la sesión'));
  await foto(page, '8-mision-guardada');
  await boton(page, 'Seguir con la sesión').click();
  await page.waitForFunction(() => !busy && dailyCurrent(g())?.kind === 'learn');
  e = await estado(page);
  assert.equal(e.daily.plan[0].status, 'done');
  assert.equal(e.missions.length, 1);
  assert.equal(e.events.filter(x => /^MISSION_/.test(x.type)).every(x => x.creates_evidence === false), true);
  assert.deepEqual(errores, []);
  await ctx.close();
}

async function main() {
  const { chromium } = loadPlaywright();
  const url = await startServer();
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    for (const caso of [casoEnHoy, casoSinSalida, casoTerminado, casoAbandonado, casoRecuperado, misionEnHoy]) {
      try { await caso(browser, url); } catch (e) { e.message = caso.name + ': ' + e.message; if (process.env.DEPURA) for (const c of browser.contexts()) for (const p of c.pages()) console.error(await p.locator('body').innerText()); throw e; }
    }
    console.log('browser_experto: OK');
  } finally {
    await browser.close().catch(() => {});
    stopServer();
  }
}

main().catch(error => { console.error('FALLO browser_experto: ' + (error && error.message || error)); process.exit(1); });
