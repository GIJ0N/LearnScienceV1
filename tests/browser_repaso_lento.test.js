// Un repaso cuya pregunta tarda más de 1,5 s no debe ofrecer «Seguir con la sesión»:
// esa salida es para una pantalla vacía, no para una espera del modelo.
const assert = require('node:assert/strict');
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const VIEW = { width: 390, height: 844 };
const DELAY_MS = 3500;

function loadPlaywright() {
  const errors = [];
  try { return require('playwright'); } catch (e) { errors.push('require("playwright"): ' + e.message.split('\n')[0]); }
  try { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch (e) { errors.push('npm root -g: ' + e.message.split('\n')[0]); }
  console.error('FALLO: Playwright no está disponible, así que la prueba de repaso lento NO se ejecutó.\n' + errors.join('\n'));
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-repaso-lento-'));
const db = path.join(tmp, 'repaso.sqlite3');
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

function storeConRepasoPendiente() {
  const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'main_b587264_d_sesion.json'), 'utf8'));
  const store = fixture.store;
  const goal = store.goals[0];
  const ahora = Date.now();
  goal.daily = null;
  goal.mixed = null;
  goal.production = null;
  goal.challenge = null;
  goal.beto = null;
  goal.session = { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 };
  goal.reviews = (goal.nodes || []).slice(0, 1).map(n => ({
    id: n.id, due: ahora - 3600000, step: 0, history: [], question: null, target_dimension: null,
  }));
  return store;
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

const ESCRITO = 'Quiero aprender a leer planos';
// Sale a la pantalla de metas mientras el modelo prepara algo, escribe ahí y espera a que llegue la respuesta.
async function escribirFuera(page, ruta, que) {
  const llegada = page.waitForResponse(r => r.url().includes(ruta), { timeout: 20000 });
  await page.evaluate(() => { page = 'home'; render(); });
  const caja = page.locator('textarea:visible, input[type=text]:visible, input:not([type]):visible').first();
  await caja.waitFor({ state: 'visible', timeout: 5000 });
  await caja.fill(ESCRITO);
  await llegada;
  await page.waitForFunction(() => !busy, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  assert.equal(await caja.inputValue(), ESCRITO, que + ': al terminar de cargar no se borra lo que escribes en otra pantalla');
}

async function salirMientrasCarga(browser, url) {
  await fetch(url + '__control?reset=1&delay=/api/review:' + DELAY_MS);
  const { ctx, page } = await abrir(browser, url, 'Repaso y salida', storeConRepasoPendiente());
  await page.getByRole('button', { name: /^(Empezar( · unos \d+ minutos)?|Continuar|Seguir donde ibas)$/ }).first().click();
  await page.locator('.study-panel').first().waitFor({ state: 'visible', timeout: 10000 });
  await escribirFuera(page, '/api/review', 'repaso');
  await page.evaluate(() => { page = 'session'; render(); });
  await page.getByRole('button', { name: 'Responder', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
  await ctx.close();
}

async function repasoFallido(browser, url) {
  const store = storeConRepasoPendiente(), goal = store.goals[0], id = goal.reviews[0].id;
  // Sin actividad guardada que reutilizar: el fallo debe verse.
  goal.reviews[0].target_dimension = 'memory';
  delete goal.lessons[id];
  await fetch(url + '__control?reset=1&fail=/api/review:9');
  const { ctx, page } = await abrir(browser, url, 'Repaso fallido', store);
  await page.getByRole('button', { name: /^(Empezar( · unos \d+ minutos)?|Continuar|Seguir donde ibas)$/ }).first().click();
  await page.getByText(/No se pudo preparar un repaso compatible/).first().waitFor({ state: 'visible', timeout: 15000 });
  assert.equal(await page.locator('.study-panel').getByText('Preparando el repaso…', { exact: true }).count(), 0,
    'el aviso de carga se quita cuando el repaso falla');
  await ctx.close();
}

async function leccionLenta(browser, url) {
  const store = storeConRepasoPendiente(), goal = store.goals[0], id = goal.nodes[0].id;
  goal.reviews = [];
  delete goal.lessons[id];
  await fetch(url + '__control?reset=1&delay=/api/lesson:' + DELAY_MS);
  const { ctx, page } = await abrir(browser, url, 'Lección y salida', store);
  await page.evaluate(nodeId => { g().session = { mode: 'TEACH', node: nodeId, stack: [], tries: 0, hints: 0 }; page = 'session'; render(); }, id);
  await page.getByText('Preparando solo esta microlección…').first().waitFor({ state: 'visible', timeout: 5000 });
  await escribirFuera(page, '/api/lesson', 'lección');
  await ctx.close();
}

async function main() {
  const { chromium } = loadPlaywright();
  const url = await startServer();
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    const nombre = 'Repaso lento';
    await sembrar(url, nombre, storeConRepasoPendiente());
    await fetch(url + '__control?delay=/api/review:' + DELAY_MS + '&delay=/api/evaluate:' + DELAY_MS);
    const ctx = await browser.newContext({ viewport: VIEW });
    const page = await ctx.newPage();
    await page.goto(url);
    await page.getByRole('button', { name: nombre, exact: true }).click();
    await page.getByRole('button', { name: 'Hoy', exact: true }).waitFor({ state: 'visible', timeout: 20000 });
    const meta = page.getByRole('button', { name: 'Pintura en polvo', exact: true });
    if (await meta.count()) await meta.first().click();
    const empezar = page.getByRole('button', { name: /^(Empezar( · unos \d+ minutos)?|Continuar|Seguir donde ibas)$/ });
    await empezar.first().waitFor({ state: 'visible', timeout: 20000 });
    await empezar.first().click();
    await page.locator('.study-panel').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(2200);
    assert.equal(await page.getByRole('button', { name: 'Seguir con la sesión', exact: true }).count(), 0,
      'mientras el repaso se prepara no debe aparecer la salida de pantalla vacía');
    assert.equal(await page.getByRole('button', { name: 'Responder', exact: true }).count(), 0,
      'a los 2,2 s el simulador retrasado aún no debía entregar la pregunta');
    await page.getByRole('button', { name: 'Responder', exact: true }).waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await page.getByRole('button', { name: 'Seguir con la sesión', exact: true }).count(), 0,
      'con la pregunta de repaso a la vista no aparece la salida de pantalla vacía');
    await page.locator('textarea:visible:not([disabled])').first().fill('bien: el desengrase quita el aceite y el polvo antes del fosfatado.');
    await page.getByRole('button', { name: 'Responder', exact: true }).click();
    await page.getByText(/Analizando tu respuesta/).first().waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(2200);
    assert.equal(await page.getByRole('button', { name: 'Seguir con la sesión', exact: true }).count(), 0,
      'mientras se evalúa la respuesta no debe aparecer la salida de pantalla vacía');
    await page.getByRole('button', { name: 'Continuar', exact: true }).waitFor({ state: 'visible', timeout: 15000 });
    await ctx.close();
    await salirMientrasCarga(browser, url);
    await repasoFallido(browser, url);
    await leccionLenta(browser, url);
    console.log('browser_repaso_lento: OK');
  } finally {
    await browser.close().catch(() => {});
    stopServer();
  }
}

main().catch(error => { console.error('FALLO browser_repaso_lento: ' + (error && error.message || error)); process.exit(1); });
