// browser_avanzar_v1 (fast_track_v1): prueba por área, «Ponme a prueba» (superada, fallida y «No sé») y sesión intensiva,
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
  console.error('FALLO: Playwright no está disponible, así que la prueba de avanzar rápido NO se ejecutó.\n' + errors.join('\n'));
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-avanzar-'));
const db = path.join(tmp, 'avanzar.sqlite3');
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

// Respuestas correctas del simulador para los temas de «Carga y aplicación» (tools/serve_flow_demo.py, PLACEMENT_BY_TOPIC).
const CORRECTA = /sea atraído por la pieza conectada a tierra|se engruesa y puede salir irregular|cubrir aristas y huecos|mediciones periódicas y ajustes/;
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
const estado = page => page.evaluate(() => { const x = g(); return { page, mode: x.session.mode, node: x.session.node, purpose: x.session.confirmation?.purpose || null, daily: x.daily, placement: x.placement, events: x.events, lessons: Object.keys(x.lessons), areas: x.areas, settled: x.nodes.filter(n => settled(x, n.id)).map(n => n.id), verified: x.nodes.filter(n => verified(x, n.id)).map(n => n.id) }; });
async function responder(page, texto) {
  await ver(boton(page, 'Responder'));
  await page.locator('.study-panel textarea:visible').first().fill(texto);
  await boton(page, 'Responder').click();
  await ver(boton(page, 'Continuar'));
  await boton(page, 'Continuar').click();
}
function vigilar(page, errores) { page.on('pageerror', e => errores.push(e.message)); return errores; }

async function pruebaPorArea(browser, url) {
  const { ctx, page } = await abrir(browser, url, 'Por area', await metaNueva(url));
  const errores = vigilar(page, []);
  await boton(page, 'Mi camino').click();
  await ver(boton(page, 'Ya la conozco: abrir y comprobar'));
  const antes = await estado(page);
  await boton(page, 'Comprobar qué ya sé: Carga y aplicación').or(boton(page, 'Ya la conozco: abrir y comprobar')).first().click();
  await ver(page.getByText('Diagnóstico · Carga y aplicación'));
  await ver(page.getByText('Pregunta 1 · temas ubicados 0/4'));
  let e = await estado(page);
  const area = e.areas.find(a => a.id === e.placement.area_id), propios = new Set(area.node_ids);
  assert.equal(antes.areas.find(a => a.id === area.id).status, 'pending', 'abre el área que aún no estaba abierta');
  for (let i = 0; i < 12; i++) {
    e = await estado(page);
    if (e.placement.status !== 'active') break;
    const abierta = page.locator('.study-panel textarea[placeholder^="Explícalo con tus palabras"]');
    await ver(page.locator('.option-card, textarea[placeholder^="Explícalo con tus palabras"]'));
    if (await abierta.count()) { await abierta.fill('bien: la carga atrae el polvo hacia la pieza conectada a tierra y por eso la capa se reparte de forma uniforme en toda la superficie'); await page.getByRole('button', { name: /^(Responder|Enviar mi respuesta)$/ }).click(); }
    else {
      for (const it of Object.values(e.placement.items)) assert.ok(propios.has(it.node_id), 'solo pregunta temas del área: ' + it.node_id);
      await page.locator('.option-card', { hasText: CORRECTA }).first().click();
      const conf = page.locator('.study-panel details select, .study-panel select').first();
      if (!(await conf.isVisible())) await page.locator('.think-aloud > summary').first().click();
      await conf.selectOption({ index: 4 });
      await page.getByRole('button', { name: /^(Responder|Comprobar)$/ }).first().click();
    }
    await ver(page.getByRole('button', { name: /^(Siguiente|Continuar|Siguiente pregunta)$/ }));
    await page.getByRole('button', { name: /^(Siguiente|Continuar|Siguiente pregunta)$/ }).first().click();
    await page.waitForTimeout(200);
  }
  await ver(page.getByText('Resultado del diagnóstico · Carga y aplicación'));
  e = await estado(page);
  assert.equal(e.placement.status, 'done');
  const saltados = e.events.filter(x => x.type === 'PLACEMENT_SKIP').map(x => x.node_id);
  assert.ok(area.node_ids.every(id => saltados.includes(id)), 'se saltan los temas del área que ya sabe: ' + saltados);
  assert.deepEqual([e.settled, e.verified], [[], []], 'ubicar un área nunca concede dominio');
  assert.ok(e.placement.answers.length <= 4, 'menos preguntas que temas o las mismas');
  assert.deepEqual(errores, []);
  await ctx.close();
}

async function pruebaSuperada(browser, url) {
  const { ctx, page } = await abrir(browser, url, 'Prueba superada', await metaNueva(url));
  const errores = vigilar(page, []);
  await boton(page, 'Empezar · unos 5 minutos').click();
  await ver(boton(page, 'Ya lo sé: ponme a prueba'));
  await boton(page, 'Ya lo sé: ponme a prueba').click();
  await ver(page.getByText(/Ponme a prueba: sin explicación previa/));
  const id = (await estado(page)).node;
  await responder(page, 'bien: el aceite impide que se adhiera');
  await ver(page.getByText(/Ponme a prueba: sin explicación previa/));
  await responder(page, 'bien: por eso se limpia antes');
  await ver(page.getByPlaceholder(/valor|número|resultado/i).or(page.locator('.study-panel input:visible')));
  const calculo = await estado(page);
  assert.equal(calculo.events.filter(x => x.type === 'EVIDENCE').length, 2, 'el problema escrito llega tras dos respuestas buenas');
  await page.locator('.study-panel input:visible').first().fill('10');
  const unidad = page.locator('.study-panel select:visible');
  if (await unidad.count()) await unidad.first().selectOption('min').catch(() => {});
  const inputs = page.locator('.study-panel input:visible');
  if (!(await unidad.count()) && await inputs.count() > 2) await inputs.nth(1).fill('min');
  await page.getByRole('button', { name: /^(Responder|Comprobar|Enviar)/ }).first().click();
  await ver(boton(page, 'Seguir con la prueba'));
  await boton(page, 'Seguir con la prueba').click();
  for (let i = 0; i < 5; i++) {
    await ver(boton(page, 'Responder').or(page.getByText('Prueba superada ✓')));
    if (await page.getByText('Prueba superada ✓').count()) break;
    await responder(page, 'bien: explicación ' + i);
  }
  await ver(page.getByText('Prueba superada ✓'));
  let e = await estado(page);
  assert.deepEqual(e.settled, [id]);
  assert.deepEqual(e.verified, [], 'falta confirmarlo otro día: no es dominio');
  assert.deepEqual(e.lessons, [], 'no se generó ninguna lección');
  const respuestas = e.events.filter(x => x.type === 'EVIDENCE' && x.node_id === id);
  assert.ok(respuestas.every(x => x.is_independent && x.help_used === 0));
  await page.reload();
  await ver(page.getByText('Prueba superada ✓').or(boton(page, 'Continuar')));
  if (await boton(page, 'Continuar').count()) { await boton(page, 'Continuar').click(); await ver(page.getByText('Prueba superada ✓')); }
  await boton(page, 'Seguir').click();
  await page.waitForTimeout(500);
  e = await estado(page);
  assert.equal(e.purpose, null);
  assert.notEqual(e.node, id, 'la ruta sigue con otra cosa');
  assert.deepEqual(errores, []);
  await ctx.close();
}

async function pruebaFallida(browser, url) {
  for (const modo of ['mal', 'nose']) {
    const { ctx, page } = await abrir(browser, url, 'Prueba fallida ' + modo, await metaNueva(url));
    const errores = vigilar(page, []);
    await boton(page, 'Mi camino').click();
    await page.getByRole('button', { name: /^Ponme a prueba: / }).first().click();
    await ver(page.getByText(/Ponme a prueba: sin explicación previa/));
    const id = (await estado(page)).node;
    if (modo === 'mal') await responder(page, 'mal: se pega solo');
    else { await ver(boton(page, 'No sé; enséñamelo')); await boton(page, 'No sé; enséñamelo').click(); }
    await page.waitForFunction(x => g().session.mode === 'TEACH' && Boolean(g().lessons[x]) && !busy, id, { timeout: 15000 });
    const e = await estado(page);
    assert.equal(e.node, id, 'enseña el mismo tema');
    assert.equal(e.purpose, null);
    assert.equal(e.events.some(x => x.type === 'REPAIR_EPISODE_OPENED'), false, 'no abre una reparación larga');
    assert.deepEqual([e.settled, e.verified], [[], []]);
    assert.deepEqual(errores, []);
    await ctx.close();
  }
}

// Sin proveedor (cuota o red), ni la prueba de un tema ni la de un área pueden dejar a la persona atorada.
async function sinProveedor(browser, url) {
  const { ctx, page } = await abrir(browser, url, 'Sin proveedor', await metaNueva(url));
  const errores = vigilar(page, []);
  await fetch(url + '__control?reset=1&fail=/api/confirmation:99&fail=/api/placement/items:99');
  await boton(page, 'Mi camino').click();
  await page.getByRole('button', { name: /^Ponme a prueba: / }).first().click();
  await ver(boton(page, 'Reintentar comprobación'));
  await ver(boton(page, 'Ver la lección'));
  await boton(page, 'Dejar la prueba').last().click();
  await ver(boton(page, 'Empezar · unos 5 minutos').or(boton(page, 'Continuar')));
  await boton(page, 'Mi camino').click();
  await boton(page, 'Comprobar qué ya sé: Preparación de la pieza').click();
  await ver(boton(page, 'Reintentar'));
  await boton(page, 'Dejar la comprobación').click();
  await ver(page.getByText('Resultado del diagnóstico · Preparación de la pieza'));
  const e = await estado(page);
  assert.equal(e.placement.status, 'done');
  assert.ok(!e.events.some(x => x.type === 'PLACEMENT_SKIP'));
  assert.deepEqual(errores, []);
  await fetch(url + '__control?reset=1');
  await ctx.close();
}

// El tema saltado no se vuelve a preguntar, y el aviso de llamadas se actualiza al volver a Hoy.
async function repetirPrueba(browser, url) {
  const { ctx, page } = await abrir(browser, url, 'Repetir', await metaNueva(url, G => { G.events.push({ type: 'PLACEMENT_SKIP', node_id: G.areas[0].node_ids[0], basis: 'probed', at: Date.now() - 86400000 }); }));
  const errores = vigilar(page, []);
  await page.evaluate(() => { briefInfo[g().id] = { reserve: 0, calls_left: 60, can_refill: false, at: Date.now() - 120000 }; render(); });
  await page.waitForFunction(() => briefInfo[g().id].calls_left !== 60, null, { timeout: 10000 });
  await page.evaluate(() => { briefInfo[g().id] = { ...briefInfo[g().id], calls_left: 12, at: Date.now() }; render(); });
  await ver(page.getByText('Quedan 12 llamadas a la IA hoy; quizá no alcancen para una sesión intensiva completa.'));
  await boton(page, 'Mi camino').click();
  await boton(page, 'Comprobar qué ya sé: Preparación de la pieza').click();
  await ver(page.locator('.option-card'));
  let e = await estado(page);
  const primero = e.areas[0].node_ids[0];
  assert.ok(Object.values(e.placement.items).filter(i => i.used || i.item_id === e.placement.current_item).every(i => i.node_id !== primero));
  await boton(page, 'Dejar la comprobación').click();
  await ver(page.getByText(/Ya los habías saltado y siguen fuera de la ruta/));
  assert.deepEqual(errores, []);
  await ctx.close();
}

async function intensivo(browser, url) {
  const { ctx, page } = await abrir(browser, url, 'Intensivo', await metaNueva(url));
  const errores = vigilar(page, []);
  await boton(page, 'Intensivo · unos 20 min').click();
  await ver(boton(page, 'Responder'));
  let e = await estado(page);
  assert.equal(e.daily.intensive, true);
  assert.equal(e.daily.plan.filter(b => b.kind === 'learn').length, 2);
  assert.equal(e.mode, 'DIAGNOSTIC');
  await responder(page, 'bien: ya lo conozco');
  await ver(page.getByText(/Ponme a prueba: sin explicación previa/));
  e = await estado(page);
  assert.deepEqual([e.purpose, e.lessons], ['test', []], 'acertar la pregunta inicial lleva a la prueba, no a la lección');
  assert.deepEqual(errores, []);
  await ctx.close();
}

async function main() {
  const { chromium } = loadPlaywright();
  const url = await startServer();
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    for (const caso of [pruebaPorArea, pruebaSuperada, pruebaFallida, sinProveedor, repetirPrueba, intensivo]) {
      try { await caso(browser, url); } catch (e) { e.message = caso.name + ': ' + e.message; if (process.env.DEPURA) for (const c of browser.contexts()) for (const p of c.pages()) console.error(await p.locator('body').innerText()); throw e; }
    }
    console.log('browser_avanzar: OK');
  } finally {
    await browser.close().catch(() => {});
    stopServer();
  }
}

main().catch(error => { console.error('FALLO browser_avanzar: ' + (error && error.message || error)); process.exit(1); });
