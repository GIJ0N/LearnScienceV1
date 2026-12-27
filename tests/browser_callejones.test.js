// browser_callejones_v1 (lote 2f): callejones del recorrido en un Chromium real (390×844) contra
// tools/serve_flow_demo.py. Cada escenario empieza con un perfil nuevo y un diagnóstico contestado.
// Sin Gemini: el proveedor es simulado. Cada escenario comprueba que la persona no queda atorada.
// Punto 1 (este archivo): explicación pendiente que sobrevive a «Dejar este tema», «Seguir otros 5 minutos»,
// «Salir a Hoy» y «Retomar habilidad»: fallar tras retomar enseña y no vuelve la misma pregunta.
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

function loadPlaywright() {
  const errors = [];
  try { return require('playwright'); } catch (e) { errors.push('require("playwright"): ' + e.message.split('\n')[0]); }
  try { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch (e) { errors.push('npm root -g: ' + e.message.split('\n')[0]); }
  console.error('FALLO: Playwright no está disponible, así que la prueba de callejones NO se ejecutó.\n' + errors.join('\n'));
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-callejones-'));
let servers = [];
function stopAllServers() { for (const s of servers) if (s.exitCode === null && !s.killed) s.kill('SIGKILL'); }
process.on('exit', () => { stopAllServers(); fs.rmSync(tmp, { recursive: true, force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopAllServers(); process.exit(130); });

// Arranca un simulador con su propia base (cada escenario es independiente) y espera su URL.
async function startServer(name) {
  const port = await freePort();
  const db = path.join(tmp, name + '.sqlite3');
  const proc = spawn(PYTHON, ['tools/serve_flow_demo.py', '--db', db, '--port', String(port)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  servers.push(proc);
  let log = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('el simulador no arrancó en 30 s\n' + log)), 30000);
    const onData = d => { log += d; if (log.includes('DEMOSTRACIÓN DEL RECORRIDO') && log.includes('http://127.0.0.1:' + port)) { clearTimeout(timer); resolve(); } };
    proc.stdout.on('data', onData); proc.stderr.on('data', onData);
    proc.on('exit', code => { clearTimeout(timer); reject(new Error('el simulador terminó (' + code + ')\n' + log)); });
  });
  return { proc, url: 'http://127.0.0.1:' + port + '/' };
}

const btn = (page, name) => page.getByRole('button', { name, exact: true });
const escapeRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function visibleText(page) {
  return page.evaluate(() => [...document.querySelectorAll('h1,h2,h3,p,small,label,summary,.verdict')].filter(e => e.getClientRects().length).map(e => e.textContent.trim()).filter(Boolean));
}
async function visibleButtons(page) {
  return page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden' && !b.disabled).map(b => b.textContent.trim()));
}

// Pulsa una acción visible por su nombre. Si está dentro del «⋯» de estudio, lo abre y lo cierra al terminar.
async function pulsar(page, name) {
  const direct = btn(page, name);
  if (await direct.count() && await direct.first().isVisible()) { await direct.first().click(); return true; }
  const sum = page.locator('.study-menu > summary');
  if (await sum.count() && await sum.isVisible()) {
    await sum.click();
    const dentro = btn(page, name);
    if (await dentro.count() && await dentro.first().isVisible()) { await dentro.first().click(); return true; }
    await sum.click();
  }
  return false;
}

// Responde la pregunta visible con un fallo: texto «mal» en la caja o la primera opción (en estas preguntas
// la primera opción es un distractor). Si no hay pregunta respondible, devuelve false.
async function responderTexto(page, texto) {
  const caja = page.locator('textarea:not([disabled])').first();
  if (await caja.count() && await caja.isVisible()) {
    await caja.fill(texto);
    await btn(page, 'Responder').click();
    return true;
  }
  const opcion = page.locator('button.option-card:not([disabled])').first();
  if (await opcion.count() && await opcion.isVisible()) {
    await opcion.click();
    await btn(page, 'Responder').click();
    return true;
  }
  return false;
}

// Avanza por la lección paso a paso hasta una pregunta visible (sin responderla).
async function llegarAPregunta(page) {
  for (let k = 0; k < 30; k++) {
    await page.waitForTimeout(400);
    // Pregunta respondible: el botón «Responder» visible con una caja o una opción activa.
    if (await btn(page, 'Responder').isVisible().catch(() => false) && await page.locator('textarea:not([disabled]), button.option-card:not([disabled])').first().isVisible().catch(() => false)) return true;
    let pulsado = false;
    for (const n of ['Siguiente', 'Continuar', 'Empezar', 'Ahora lo intento', 'Ver el paso', 'Ver la explicación completa', 'Comprobar que quedó claro']) {
      if (await pulsar(page, n)) { pulsado = true; break; }
    }
    if (!pulsado) return false;
  }
  return false;
}

async function primerDiaConDiagnostico(page, url) {
  await page.getByRole('textbox').first().fill('Callejones');
  await btn(page, 'Crear perfil').click();
  await page.waitForSelector('text=Empezar ruta', { timeout: 20000 });
  await page.locator('select').first().selectOption({ index: 1 });
  await page.getByPlaceholder('Ej. Entender el tratamiento superficial').fill(GOAL);
  await btn(page, 'Empezar ruta').click();
  await btn(page, DIAG_BUTTON).waitFor({ timeout: 60000 });
  await btn(page, DIAG_BUTTON).click();
  const key = await (await fetch(url + '__respuestas')).json();
  const correcta = page.locator('button:not([disabled])', { hasText: new RegExp(key.diagnostico_correcto.map(escapeRe).join('|')) });
  const incorrecta = page.locator('button:not([disabled])', { hasText: new RegExp(escapeRe(key.diagnostico_incorrecto)) });
  const hecho = page.locator('button', { hasText: /^Empezar por/ });
  const fin = btn(page, 'Empezar a aprender ya');
  for (let i = 0; i < 40; i++) {
    if (await hecho.count()) break;
    if (await btn(page, 'Siguiente').count() && await btn(page, 'Siguiente').first().isVisible()) { await btn(page, 'Siguiente').first().click(); continue; }
    if (await incorrecta.count()) { await incorrecta.first().click(); await btn(page, 'Responder').click(); await btn(page, 'Siguiente').waitFor({ timeout: 25000 }); continue; }
    if (await correcta.count()) { await correcta.first().click(); await btn(page, 'Responder').click(); await btn(page, 'Siguiente').waitFor({ timeout: 25000 }); continue; }
    if (await fin.count()) { await fin.first().click(); continue; }
    await page.waitForTimeout(300);
  }
  if (!(await hecho.count()) && await fin.count()) await fin.first().click();
  await hecho.first().waitFor({ timeout: 25000 });
}

// Punto 1 (lote 2f): fallar tras retomar un tema enseña; no vuelve la misma pregunta.
// Recorrido: primera pregunta de la lección fallada → «Dejar este tema por ahora» → «Seguir otros 5 minutos» →
// «Salir a Hoy» → Mi camino → «Retomar habilidad» del primer tema → «Ahora lo intento» → fallar → «Continuar».
async function callejonExplicacionPendiente(browser, registro) {
  const srv = await startServer('explicacion');
  const ctx = await browser.newContext({ viewport: VIEW });
  const page = await ctx.newPage();
  const problemas = [];
  page.on('pageerror', e => problemas.push('pageerror: ' + e.message));
  try {
    await page.goto(srv.url);
    await primerDiaConDiagnostico(page, srv.url);
    await page.getByRole('button', { name: /^Empezar por/ }).first().click();
    await page.waitForTimeout(1200);
    assert.ok(await llegarAPregunta(page), 'la lección del primer tema no llegó a una pregunta');
    assert.ok(await responderTexto(page, 'mal: no lo tengo claro.'), 'no se pudo responder la primera pregunta');
    await page.waitForTimeout(1500);
    assert.ok(await pulsar(page, 'Dejar este tema por ahora'), 'no aparece «Dejar este tema por ahora»');
    await page.waitForTimeout(900);
    assert.ok(await pulsar(page, 'Seguir otros 5 minutos'), 'no aparece «Seguir otros 5 minutos» tras dejar el tema');
    await page.waitForTimeout(900);
    assert.ok(await pulsar(page, 'Salir a Hoy'), 'no se puede salir a Hoy desde la ronda de 5 minutos');
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Mi camino', exact: true }).first().click();
    await page.waitForTimeout(900);
    const retomar = page.getByRole('button', { name: /^Retomar habilidad: Desengrase alcalino$/ });
    assert.ok(await retomar.count(), 'Mi camino no ofrece «Retomar habilidad: Desengrase alcalino»');
    await retomar.first().click();
    await page.waitForTimeout(1200);
    if (await btn(page, 'Ahora lo intento').count()) await btn(page, 'Ahora lo intento').first().click();
    await page.waitForTimeout(900);
    assert.ok(await page.locator('textarea:not([disabled]), button.option-card:not([disabled])').first().isVisible(), 'tras retomar no hay pregunta que fallar');
    const preguntaAntes = (await visibleText(page)).find(t => /\?$/.test(t)) || '';
    assert.ok(await responderTexto(page, 'mal: no lo tengo claro.'), 'no se pudo fallar la pregunta tras retomar');
    await page.waitForTimeout(1500);
    assert.ok(await pulsar(page, 'Continuar'), 'tras fallar no aparece «Continuar»');
    await page.waitForTimeout(1500);
    const texto = await visibleText(page);
    const mismaPregunta = texto.some(t => t === preguntaAntes);
    assert.ok(!mismaPregunta, 'tras fallar y continuar volvió la misma pregunta sin explicación: ' + preguntaAntes);
    assert.ok(texto.some(t => /^Tu pregunta:/.test(t)) || (await visibleButtons(page)).includes('Empezar'), 'tras fallar no se muestra la explicación pendiente');
    assert.deepEqual(problemas, [], 'errores de la página');
    registro.push('explicación pendiente: fallar tras retomar enseña');
  } catch (e) {
    // Diagnóstico: lo visible en el momento del fallo (para ver el callejón, no solo el paso).
    const t = await visibleText(page).catch(() => []);
    const b = await visibleButtons(page).catch(() => []);
    e.message += '\n  visible: ' + t.slice(0, 10).join(' | ') + '\n  botones: ' + b.join(' | ');
    throw e;
  } finally {
    await ctx.close();
    if (srv.proc.exitCode === null) srv.proc.kill('SIGINT');
  }
}

// Punto 13 (hallazgo del recorrido impredecible, semilla 2): salir de la práctica por criterios y volver a la
// ruta no debe dejar la sesión en el modo CRITERIA. Antes, «Continuar» pintaba una pregunta de integración con la
// fase CRITERIA y «Corregir evaluación» lanzaba «La fase no corresponde al contrato de la actividad».
async function callejonModoCriterios(browser, registro) {
  const srv = await startServer('criterios');
  const ctx = await browser.newContext({ viewport: VIEW });
  const page = await ctx.newPage();
  const problemas = [];
  page.on('pageerror', e => problemas.push('pageerror: ' + e.message));
  page.on('dialog', d => d.accept());
  try {
    await page.goto(srv.url);
    await primerDiaConDiagnostico(page, srv.url);
    await page.getByRole('button', { name: /^Empezar por/ }).first().click();
    await page.waitForTimeout(1200);
    assert.ok(await pulsar(page, 'Salir a Hoy'), 'no se puede salir de la lección a Hoy');
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Más', exact: true }).first().click();
    await page.waitForTimeout(800);
    assert.ok(await btn(page, 'Practicar opción + explicación').count(), 'Más no ofrece «Practicar opción + explicación»');
    await btn(page, 'Practicar opción + explicación').first().click();
    await page.waitForTimeout(1500);
    assert.ok(await btn(page, 'Volver a la ruta').count(), 'la práctica por criterios no ofrece «Volver a la ruta»');
    await btn(page, 'Volver a la ruta').first().click();
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: 'Hoy', exact: true }).first().click();
    await page.waitForTimeout(900);
    assert.ok(await pulsar(page, 'Continuar'), 'Hoy no ofrece «Continuar» tras volver de la práctica');
    await page.waitForTimeout(1500);
    const botones = await visibleButtons(page);
    assert.ok(!botones.includes('Responder') || botones.includes('Ver el paso') || botones.includes('Ahora lo intento'), 'tras volver de la práctica la sesión pinta una pregunta sin pasar por la lección: ' + botones.join(' | '));
    assert.deepEqual(problemas, [], 'errores de la página tras volver de la práctica por criterios');
    registro.push('modo criterios: volver a la ruta no deja una pregunta con fase CRITERIA');

    // Salida garantizada: con controles a la vista no aparece; sin tema siguiente (la pantalla solo trae texto), sí, y llega al cierre.
    await page.waitForTimeout(2500);
    assert.equal(await btn(page, 'Seguir con la sesión').count(), 0, 'la salida de emergencia aparece en una pantalla que sí tiene controles');
    // Ruta recorrida: con práctica y aprendizaje pendientes (día par) y sin plan de hoy, la sesión sigue o cierra; nunca se queda.
    for (const conPlan of [true, false]) {
      await page.evaluate(conPlan => {
        const goal = g();
        goal.contextStack = []; goal.pending_repair_diagnosis = null; goal.daily = null; goal.mixed = null;
        for (const n of goal.nodes) goal.events.push({ type: 'CURRICULUM_CONTINUED', node_id: n.id, pending_dimensions: [], at: Date.now() });
        if (conPlan) {
          ensureDaily(goal); goal.daily.started_at = Date.now();
          goal.daily.plan = [{ kind: 'mixed', status: 'pending' }, { kind: 'learn', status: 'pending' }]; goal.daily.index = 0;
        }
        Object.assign(goal.session, { mode: 'DIAGNOSTIC', node: null, direct: null, short_offer: null, visit_close: null, stuck: null, tutor_decision: { node_id: null } });
        page = 'session'; render();
      }, conPlan);
      await page.waitForTimeout(4000);
      const fuera = await page.evaluate(() => [...document.querySelectorAll('button,textarea,input')].filter(x => x.getClientRects().length && !x.disabled && !x.closest('.study-menu')).length);
      assert.ok(fuera > 0, 'la ruta recorrida deja una pantalla sin nada que tocar (con plan: ' + conPlan + ')');
      assert.equal(await btn(page, 'Seguir con la sesión').count(), 0, 'la ruta recorrida depende de la salida de emergencia (con plan: ' + conPlan + ')');
      if (!conPlan) await page.locator('.session-close').first().waitFor({ state: 'visible', timeout: 5000 });
    }
    // Red de seguridad para cualquier otra pantalla que quede vacía.
    await page.evaluate(() => { page = 'session'; studyBlock(g(), 'Pantalla vacía de prueba'); scheduleWayOut(); });
    await btn(page, 'Seguir con la sesión').first().waitFor({ state: 'visible', timeout: 6000 }).catch(() => { throw new Error('una pantalla vacía se queda sin nada que tocar'); });
    await btn(page, 'Seguir con la sesión').first().click();
    await page.locator('.session-close').first().waitFor({ state: 'visible', timeout: 5000 });
    assert.deepEqual(problemas, [], 'errores de la página en la salida garantizada');
    registro.push('ruta recorrida: sigue con lo pendiente o cierra; una pantalla vacía ofrece salida');
  } catch (e) {
    e.message += '\n  visible: ' + (await visibleText(page).catch(() => [])).slice(0, 8).join(' | ');
    throw e;
  } finally {
    await ctx.close();
    if (srv.proc.exitCode === null) srv.proc.kill('SIGINT');
  }
}

async function main() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const registro = [];
  try {
    await callejonExplicacionPendiente(browser, registro);
    await callejonModoCriterios(browser, registro);
  } finally {
    await browser.close();
  }
  for (const r of registro) console.log('ok: ' + r);
  console.log('browser_callejones_v1: OK');
}

main().catch(e => { console.error('FALLO browser_callejones: ' + e.message); process.exit(1); });
