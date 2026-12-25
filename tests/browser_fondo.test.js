// browser_fondo_v1 (lote 4 punto 9c): «Trabajarlo a fondo» de punta a punta en un Chromium real (390×844) contra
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
const FONDO = 'Trabajarlo a fondo (unos 5 minutos)';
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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-fondo-'));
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

// Responde «mal» a cada pregunta visible y avanza con la salida hacia delante, hasta que aparece la oferta de trabajarlo a fondo.
// Es una persona que falla de verdad: el simulador califica «mal» como fallo.
async function llegarALaOferta(page) {
  const mal = 'mal: no lo tengo claro, creo que la pieza no necesita limpieza.';
  const bien = 'bien: el desengrase quita el aceite y el polvo antes del fosfatado.';
  // Primera respuesta acertada (la comprensión), luego fallos: así el segundo fallo de la misma idea llega en la visita.
  let respuestas = 0;
  const probadas = new Map();
  for (let k = 0; k < 90; k++) {
    if (await btn(page, FONDO).count() && await btn(page, FONDO).first().isVisible()) return;
    const caja = page.locator('textarea:not([disabled])').first();
    if (await caja.count() && await caja.isVisible() && await btn(page, 'Responder').count()) {
      await caja.fill(respuestas++ === 0 ? bien : mal);
      await btn(page, 'Responder').click();
      await page.waitForTimeout(400);
      continue;
    }
    const ops = page.locator('button.option-card:not([disabled])');
    if (await ops.count() && await btn(page, 'Responder').count()) {
      // Opción múltiple: cada pregunta (por sus opciones) prueba la primera opción aún no elegida. Así una pregunta que
      // se repite tras un fallo recibe otra opción, y la clave no se conoce.
      const textos = await ops.allInnerTexts();
      const clave = [...textos].map(t => t.trim()).sort().join('|');
      const usadas = probadas.get(clave) || new Set();
      const idx = Math.max(0, textos.findIndex(t => !usadas.has(t.trim())));
      usadas.add(textos[idx].trim());
      probadas.set(clave, usadas);
      await ops.nth(idx).click();
      await btn(page, 'Responder').click();
      respuestas++;
      await page.waitForTimeout(400);
      continue;
    }
    let avanzado = false;
    for (const n of ['Empezar', 'Ver el paso', 'Comprobar que quedó claro', 'Ahora lo intento', ...SEGUIR_DESPUES, 'Empezar · unos 5 minutos', 'Seguir con el tema', 'Seguir otros 5 minutos']) {
      const b = btn(page, n).first();
      if (await b.count() && await b.isVisible() && await b.isEnabled()) { await b.click(); avanzado = true; break; }
    }
    if (!avanzado) { await page.waitForTimeout(400); }
    await page.waitForTimeout(300);
  }
  throw new Error('no llegó la oferta de trabajarlo a fondo. Visibles: ' + (await visibles(page)).join(' | '));
}

// Dentro de la reparación: responde con «texto» a la actividad y pulsa «Evaluar esta etapa» o «Responder».
async function responderReparacion(page, texto) {
  const caja = page.locator('textarea:not([disabled])').first();
  await esperar(page, caja, 'caja de la actividad de reparación');
  await caja.fill(texto);
  for (const n of ['Evaluar esta etapa', 'Responder', 'Comprobar']) {
    if (await btn(page, n).count() && await btn(page, n).first().isVisible()) { await btn(page, n).first().click(); return n; }
  }
  throw new Error('la reparación no tiene botón para evaluar. Visibles: ' + (await visibles(page)).join(' | '));
}

// Tras la reparación: la sesión debe ofrecer una salida (continuar, terminar, volver a Hoy) y no volver a la oferta.
async function salidaTrasReparacion(page) {
  for (let k = 0; k < 14; k++) {
    if (await page.getByText(/^Listo por hoy|^Hoy trabajaste|^Hoy no respondiste/).count()) return 'cierre';
    for (const n of SEGUIR_DESPUES) { const b = btn(page, n).first(); if (await b.count() && await b.isVisible() && await b.isEnabled()) { await b.click(); await page.waitForTimeout(500); return n; } }
    const caja = page.locator('textarea:not([disabled])').first();
    if (await caja.count() && await caja.isVisible()) return 'pregunta';
    await page.waitForTimeout(400);
  }
  throw new Error('tras la reparación no hay ninguna salida. Visibles: ' + (await visibles(page)).join(' | '));
}

async function rama(browser, nombre, respuesta, esperaAcierto) {
  const port = await freePort();
  const db = path.join(tmp, nombre + '.sqlite3');
  const proc = await startServer(port, db);
  const url = 'http://127.0.0.1:' + port + '/';
  const ctx = await browser.newContext({ viewport: VIEW });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push('excepción: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && /TypeError|ReferenceError|is not a function|Cannot read|undefined|NaN/.test(m.text())) errores.push('consola: ' + m.text().slice(0, 160)); });
  try {
    await page.goto(url);
    await primerDia(page, url);
    await llegarALaOferta(page);
    await esperar(page, btn(page, 'Seguir y volver otro día'), '«Seguir y volver otro día» junto a la oferta');
    await btn(page, FONDO).click();
    // La reparación completa: la primera actividad aparece con su caja de respuesta.
    await page.waitForTimeout(600);
    const accion = await responderReparacion(page, respuesta);
    await page.waitForTimeout(800);
    if (esperaAcierto) {
      // Acierto: la reparación se da por buena y el tema sigue hacia la salida.
      const salida = await salidaTrasReparacion(page);
      assert.ok(['cierre', 'Continuar', 'Siguiente', 'Seguir', 'Seguir con la sesión', 'Terminar', 'pregunta'].includes(salida), 'rama bien: salida inesperada ' + salida);
      registro.push(nombre + ': bien → ' + accion + ' → salida: ' + salida);
    } else {
      // Fallo: la app dice qué pasó y ofrece una salida: continuar, pista o reintentar. Nunca una pantalla muerta.
      await page.waitForTimeout(800);
      const vis = await visibles(page);
      const ofrece = vis.some(t => SEGUIR_DESPUES.includes(t) || /^(Dame una pista|Evaluar esta etapa|Reintentar evaluación|Responder)$/.test(t) || /^Reintentar|^Otra pista|^Pista/.test(t));
      assert.ok(ofrece, 'rama mal: tras el fallo de la reparación no hay ninguna salida. Visibles: ' + vis.join(' | '));
      const salida = await salidaTrasReparacion(page).catch(e => 'sin salida: ' + e.message);
      assert.ok(!String(salida).startsWith('sin salida'), 'rama mal: ' + salida);
      // No vuelve a la misma oferta en bucle: tras seguir, «Trabajarlo a fondo» no reaparece en la siguiente pantalla.
      assert.equal(await btn(page, FONDO).count(), 0, 'rama mal: la oferta de trabajarlo a fondo vuelve de inmediato');
      registro.push(nombre + ': mal → ' + accion + ' → salida: ' + salida);
    }
    assert.deepEqual(errores, [], 'rama ' + nombre + ': errores visibles o de consola: ' + errores.join(' | '));
  } finally {
    await ctx.close();
    await stopAndWait(proc);
  }
}

const registro = [];

async function main() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const t0 = Date.now();
  try {
    await rama(browser, 'bien', 'bien: el desengrase quita el aceite y el polvo antes del fosfatado.', true);
    await rama(browser, 'mal', 'mal: no lo tengo claro, creo que la pieza no necesita limpieza.', false);
  } finally {
    await browser.close();
  }
  for (const l of registro) console.log('  ' + l);
  console.log('browser_fondo_v1: OK en ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

main().catch(e => { console.error('FALLO browser_fondo: ' + e.message); process.exit(1); });
