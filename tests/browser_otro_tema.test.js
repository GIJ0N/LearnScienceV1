// browser_otro_tema_v1 (lote 4 supervisión A): «Trabajarlo a fondo» de punta a punta en un Chromium real (390×844) contra
// tools/serve_flow_demo.py (proveedor simulado; sin Gemini). Dos ramas, cada una con su propio simulador y su perfil:
//  - bien: segundo fallo → «Trabajarlo a fondo» → la reparación se resuelve con acierto → la sesión sigue (no se queda atorada).
//  - mal:  segundo fallo → «Trabajarlo a fondo» → la reparación recibe un fallo → la app ofrece salida (continuar, pista o
//          reintentar) y la sesión sigue; no vuelve a ofrecer lo mismo en bucle.
// Falla si una pantalla no ofrece ninguna acción para seguir, si aparece un error visible, o si la misma oferta vuelve sin cambios.
const assert = require('node:assert/strict');
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const VIEW = { width: 390, height: 844 };
const GOAL = 'Pintar piezas con pintura electrostática en polvo';
const DIAG_BUTTON = 'Hacer el diagnóstico (recomendado) · unos 5 minutos';
const OTRO = 'Seguir con otro tema';
const SEGUIR_DESPUES = ['Continuar', 'Siguiente', 'Seguir', 'Seguir con la sesión', 'Terminar', 'Volver a la pregunta'];

function loadPlaywright() {
  const errors = [];
  try { return require('playwright'); } catch (e) { errors.push('require("playwright"): ' + e.message.split('\n')[0]); }
  try { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch (e) { errors.push('npm root -g: ' + e.message.split('\n')[0]); }
  console.error('FALLO: Playwright no está disponible, así que la prueba de trabajarlo a fondo NO se ejecutó.\n' + errors.join('\n'));
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-otro-'));
const procs = new Set();
function stopAll() { for (const p of procs) if (p.exitCode === null && !p.killed) p.kill('SIGKILL'); }
process.on('exit', () => { stopAll(); fs.rmSync(tmp, { recursive: true, force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopAll(); process.exit(130); });

async function startServer(port, db) {
  const proc = spawn(PYTHON, ['tools/serve_flow_demo.py', '--db', db, '--port', String(port)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  procs.add(proc);
  let log = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('el simulador no arrancó en 30 s\n' + log)), 30000);
    const onData = d => { log += d; if (log.includes('DEMOSTRACIÓN DEL RECORRIDO') && log.includes('http://127.0.0.1:' + port)) { clearTimeout(timer); resolve(); } };
    proc.stdout.on('data', onData); proc.stderr.on('data', onData);
    proc.on('exit', code => { clearTimeout(timer); reject(new Error('el simulador terminó (' + code + ')\n' + log)); });
  });
  return proc;
}
async function stopAndWait(proc) {
  if (!proc) return;
  const done = new Promise(resolve => proc.once('exit', resolve));
  proc.kill('SIGINT');
  await Promise.race([done, new Promise(r => setTimeout(r, 5000))]);
  if (proc.exitCode === null) proc.kill('SIGKILL');
  procs.delete(proc);
}

const btn = (page, name) => page.getByRole('button', { name, exact: true });
const escapeRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function visibles(page) {
  return page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.checkVisibility({ visibilityProperty: true }) && !b.disabled).map(b => b.textContent.trim()));
}

// Espera un botón o un texto visible, o falla con lo que se ve (para diagnosticar sin adivinar).
async function esperar(page, locator, what, timeout = 25000) {
  try { await locator.first().waitFor({ state: 'visible', timeout }); }
  catch {
    throw new Error('no apareció «' + what + '» en ' + timeout + ' ms. Visibles: ' + (await visibles(page)).join(' | '));
  }
}

// Diagnóstico con las respuestas correctas del simulador hasta «Empezar por…» (como en browser_walk).
async function primerDia(page, url) {
  await page.getByRole('textbox').first().fill('Fondo ' + Date.now());
  await btn(page, 'Crear perfil').click();
  await page.waitForSelector('text=Empezar ruta', { timeout: 20000 });
  await page.locator('select').first().selectOption({ index: 1 });
  await page.getByPlaceholder('Ej. Entender el tratamiento superficial').fill(GOAL);
  await btn(page, 'Empezar ruta').click();
  await btn(page, DIAG_BUTTON).waitFor({ timeout: 60000 });
  await btn(page, DIAG_BUTTON).click();
  const key = await (await fetch(url + '__respuestas')).json();
  const correcta = page.locator('button:not([disabled])', { hasText: new RegExp(key.diagnostico_correcto.map(escapeRe).join('|')) });
  const hecho = page.locator('button', { hasText: /^Empezar por/ });
  const fin = btn(page, 'Empezar a aprender ya');
  for (let i = 0; i < 40; i++) {
    if (await hecho.count()) break;
    if (await btn(page, 'Siguiente').count() && await btn(page, 'Siguiente').first().isVisible()) { await btn(page, 'Siguiente').first().click(); continue; }
    if (await correcta.count()) { await correcta.first().click(); await btn(page, 'Responder').click(); await btn(page, 'Siguiente').waitFor({ timeout: 25000 }); continue; }
    if (await fin.count()) { await fin.first().click(); continue; }
    await page.waitForTimeout(300);
  }
  if (!(await hecho.count()) && await fin.count()) await fin.first().click();
  await hecho.first().waitFor({ timeout: 25000 });
  await hecho.first().click();
  await page.waitForTimeout(800);
}


// Lleva la ruta hasta la explicación de «Respuesta comentada» con «No sé» (tres formas de no saber), y luego pulsa «Seguir con otro tema».
async function llegarARespuestaComentada(page) {
  for (let k = 0; k < 80; k++) {
    if (await btn(page, OTRO).count() && await btn(page, OTRO).first().isVisible()) return;
    const sinSaber = page.locator('button:not([disabled])', { hasText: /^No sé/ }).first();
    if (await sinSaber.count() && await sinSaber.isVisible()) { await sinSaber.click(); await page.waitForTimeout(500); continue; }
    let avanzado = false;
    for (const n of ['Ver el paso', 'Empezar', 'Comprobar que quedó claro', 'Ahora lo intento', 'Explícame esto de otra forma', 'Siguiente', ...SEGUIR_DESPUES, 'Empezar · unos 5 minutos']) {
      const b = btn(page, n).first();
      if (await b.count() && await b.isVisible() && await b.isEnabled()) { await b.click(); avanzado = true; break; }
    }
    if (!avanzado) { const caja = page.locator('textarea:not([disabled])').first(); if (await caja.count() && await caja.isVisible()) await caja.fill('no lo sé'); }
    await page.waitForTimeout(400);
  }
  throw new Error('no llegó «Seguir con otro tema». Visibles: ' + (await visibles(page)).join(' | '));
}

async function rama() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const port = await freePort();
  const db = path.join(tmp, 'otro.sqlite3');
  const proc = await startServer(port, db);
  const url = 'http://127.0.0.1:' + port + '/';
  const ctx = await browser.newContext({ viewport: VIEW });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push('excepción: ' + e.message));
  try {
    await page.goto(url);
    // Como la coordinación describe: perfil nuevo, «Empezar desde el principio» (sin diagnóstico), «No sé» hasta la respuesta comentada.
    await page.getByRole('textbox').first().fill('Otro tema ' + Date.now());
    await btn(page, 'Crear perfil').click();
    await page.waitForSelector('text=Empezar ruta', { timeout: 20000 });
    await page.locator('select').first().selectOption({ index: 1 });
    await page.getByPlaceholder('Ej. Entender el tratamiento superficial').fill(GOAL);
    await btn(page, 'Empezar ruta').click();
    const desdeCero = btn(page, 'Empezar desde el principio · unos 5 minutos');
    await esperar(page, desdeCero.or(btn(page, DIAG_BUTTON)), 'Empezar desde el principio o el diagnóstico');
    if (await desdeCero.count() && await desdeCero.first().isVisible()) await desdeCero.first().click();
    else { await btn(page, DIAG_BUTTON).click(); await page.waitForTimeout(500); }
    await llegarARespuestaComentada(page);
    const cuerpo = await page.locator('body').innerText();
    const pregunta = (cuerpo.match(/Tu pregunta: [^\n]+/) || [''])[0];
    assert.ok(pregunta, 'antes de seguir con otro tema debe verse la pregunta que se dejó');
    await btn(page, OTRO).click();
    await page.waitForTimeout(800);
    // El tema dejado no cuenta como sabido: no vuelve a abrir el mismo tema en la pantalla siguiente.
    const vis = await visibles(page);
    assert.ok(!vis.includes(OTRO), 'el botón «Seguir con otro tema» sigue visible tras pulsarlo');
    const titulo = await page.locator('h1,h2,h3').first().innerText().catch(() => '');
    const despues = await page.locator('body').innerText();
    assert.ok(!despues.includes(pregunta), 'Seguir con otro tema vuelve a la misma pregunta («' + pregunta + '»): reabre el mismo tema. Visibles: ' + vis.join(' | '));
    // El tema que se dejó no vuelve a abrirse en modo «Aprender» (sin otro tema disponible, la sesión va al cierre).
    const tema = ((cuerpo.match(/([^·\n]{3,80}?) · (Comprobar|Aprender|Repasar|Practicar)/) || [])[1] || '').trim();
    assert.ok(tema, 'no se identifica el tema que se dejó');
    if (tema) assert.ok(!despues.includes(tema + ' · Aprender · paso'), 'Seguir con otro tema vuelve a aprender «' + tema + '» desde el paso 1 (sin otro tema disponible debe ir al cierre)');
    assert.ok(!/Respuesta comentada/.test(despues), 'Seguir con otro tema reabre la respuesta comentada del mismo tema. Visibles: ' + vis.join(' | ') + ' · título: ' + titulo);
    assert.deepEqual(errores, [], 'errores: ' + errores.join(' | '));
    console.log('  otro tema: tras «Seguir con otro tema»: ' + despues.replace(/\s+/g, ' ').slice(0, 300));
  } finally {
    await ctx.close();
    await stopAndWait(proc);
    await browser.close();
  }
  console.log('browser_otro_tema_v1: OK');
}

rama().catch(e => { console.error('FALLO browser_otro_tema: ' + e.message); process.exit(1); });
