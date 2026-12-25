// browser_days_v1 (lote 2b6, punto 4): recorridos de varios días en un Chromium real (390×844) contra
// tools/serve_flow_demo.py. Un mismo perfil atraviesa el día 0 y luego los días +1, +3 y +8 con el reloj del
// servidor y del cliente adelantados (--resume --clock-days N). Sin Gemini: el proveedor es simulado.
// Cubre: cierre del primer día con «Ahora no» y «Seguir otros 5 minutos»; día siguiente con un repaso vencido;
// «Ahora no» que no se repite antes de siete días; la pregunta de la hora vuelve al octavo día. Los demás recorridos del punto 4 se
// registran como pendientes en docs/validation.md.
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
const PROFILE = 'Recorrido de días';
const DAY = 86400000;
const DIAG_BUTTON = 'Hacer el diagnóstico (recomendado) · unos 5 minutos';
const RESPUESTA_BIEN = 'bien: el desengrase quita el aceite y el polvo antes del fosfatado.';

function loadPlaywright() {
  const errors = [];
  try { return require('playwright'); } catch (e) { errors.push('require("playwright"): ' + e.message.split('\n')[0]); }
  try { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch (e) { errors.push('npm root -g: ' + e.message.split('\n')[0]); }
  console.error('FALLO: Playwright no está disponible, así que la prueba de días NO se ejecutó.\n' + errors.join('\n'));
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

let server = null;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-browser-days-'));
const db = path.join(tmp, 'days.sqlite3');
function stopServer() { if (server && server.exitCode === null && !server.killed) server.kill('SIGKILL'); }
process.on('exit', () => { stopServer(); fs.rmSync(tmp, { recursive: true, force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServer(); process.exit(130); });

// Arranca el simulador con la misma base y espera su URL. Con --clock-days adelanta el reloj del servidor.
async function startServer(extraArgs) {
  const port = await freePort();
  server = spawn(PYTHON, ['tools/serve_flow_demo.py', '--db', db, '--port', String(port), ...extraArgs], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('el simulador no arrancó en 30 s\n' + log)), 30000);
    const onData = d => { log += d; if (log.includes('DEMOSTRACIÓN DEL RECORRIDO') && log.includes('http://127.0.0.1:' + port)) { clearTimeout(timer); resolve(); } };
    server.stdout.on('data', onData); server.stderr.on('data', onData);
    server.on('exit', code => { clearTimeout(timer); reject(new Error('el simulador terminó (' + code + ')\n' + log)); });
  });
  return 'http://127.0.0.1:' + port + '/';
}

async function stopAndWait() {
  if (!server) return;
  const done = new Promise(resolve => server.once('exit', resolve));
  server.kill('SIGINT');
  await Promise.race([done, new Promise(r => setTimeout(r, 5000))]);
  if (server.exitCode === null) server.kill('SIGKILL');
  server = null;
}

// Desplaza el reloj del cliente N días sin tocar temporizadores.
function clientClockScript(days) {
  return `(() => { const off = ${days} * ${DAY}; const Real = Date; class Shifted extends Real {
    constructor(...a) { if (a.length === 0) super(Real.now() + off); else super(...a); }
    static now() { return Real.now() + off; } }
    window.Date = Shifted; })();`;
}

const SHOTS = process.env.SHOTS_DIR || null;
async function shot(page, name) {
  if (!SHOTS) return;
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false });
}

const escapeRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const btn = (page, name, exact = true) => page.getByRole('button', { name, exact });
const optionWith = (page, text) => page.locator('button:not([disabled])', { hasText: text }).first();

// Toque del usuario: pasa por aquí para que el registro sea legible; no espera nada por su cuenta.
async function tap(locator) { await locator.click(); }

async function waitVisible(locator, what, timeout = 20000) {
  try { await locator.first().waitFor({ state: 'visible', timeout }); }
  catch {
    const page = locator.page();
    const visibles = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => (b.disabled ? '[off] ' : '') + b.textContent.trim().slice(0, 40)).join(' | '));
    throw new Error('no apareció «' + what + '» en ' + timeout + ' ms. Botones visibles: ' + visibles);
  }
}

// Respuesta de texto a la pregunta visible; el simulador califica «bien» como acierto.
async function responder(page, text) {
  const box = page.locator('textarea:visible:not([disabled])').first();
  await waitVisible(box, 'caja de respuesta', 20000);
  await tap(box);
  await box.fill(text);
  await tap(btn(page, 'Responder'));
  await waitVisible(btn(page, 'Continuar').or(btn(page, 'Siguiente')), 'resultado de la respuesta', 25000);
}

// Diagnóstico con las respuestas correctas del simulador hasta «Empezar por…».
async function diagnosticar(page, url) {
  const key = await (await fetch(url + '__respuestas')).json();
  const correct = page.locator('button:not([disabled])', { hasText: new RegExp(key.diagnostico_correcto.map(escapeRe).join('|')) });
  const empezar = page.locator('button', { hasText: /^Empezar por/ });
  const aprender = btn(page, 'Empezar a aprender ya');
  for (let i = 0; i < 40; i++) {
    await waitVisible(correct.or(btn(page, 'Siguiente')).or(aprender).or(btn(page, 'Enviar mi respuesta')).or(empezar), 'un paso del diagnóstico');
    if (await empezar.count()) return;
    if (await btn(page, 'Siguiente').count() && await btn(page, 'Siguiente').first().isVisible()) { await tap(btn(page, 'Siguiente').first()); continue; }
    if (await aprender.count()) { await tap(aprender.first()); continue; }
    if (await correct.count()) { await tap(correct.first()); await tap(btn(page, 'Responder')); await waitVisible(btn(page, 'Siguiente'), 'resultado del diagnóstico'); continue; }
    const abierta = page.locator('textarea').last();
    if (await abierta.count() && await btn(page, 'Enviar mi respuesta').count()) {
      if (!(await abierta.isEnabled())) { await page.waitForTimeout(300); continue; }
      await tap(abierta); await abierta.fill('Creo que el desengrase quita el aceite antes de pintar.'); await tap(btn(page, 'Enviar mi respuesta'));
      await waitVisible(btn(page, 'Siguiente'), 'resultado de la pregunta abierta'); continue;
    }
  }
  throw new Error('el diagnóstico no llegó a «Empezar por»');
}

// Primer día: los tres pasos de la lección (con su opción acertada) y «Ahora lo intento».
async function lecciónDePasos(page) {
  const pasos = [
    { predict: 'Creo que queda aceite de corte en la pieza', ok: 'Aceites, grasas y polvo que quedan' },
    { predict: 'Si el agua forma gotas, aún hay aceite', ok: 'El agua forma gotas o cintas' },
    { predict: 'Depende de la ficha del proceso', ok: 'La concentración y el tiempo' },
  ];
  for (let i = 0; i < pasos.length; i++) {
    await waitVisible(page.getByText(new RegExp('paso ' + (i + 1) + ' de ')), 'Paso ' + (i + 1));
    await tap(page.locator('textarea').first());
    await page.locator('textarea').first().fill(pasos[i].predict);
    await tap(btn(page, 'Ver el paso'));
    await tap(btn(page, 'Comprobar que quedó claro'));
    await tap(optionWith(page, pasos[i].ok));
    await tap(btn(page, 'Responder'));
    await waitVisible(btn(page, 'Siguiente'), 'resultado del paso ' + (i + 1));
    await tap(btn(page, 'Siguiente'));
    await page.waitForTimeout(250);
  }
  await waitVisible(btn(page, 'Ahora lo intento'), '«Ahora lo intento» al terminar los pasos', 20000);
  await shot(page, '28_ahora_lo_intento');
}

// Sesión de hoy hasta el cierre: respuestas «bien» y «Siguiente»/«Continuar» hasta que aparece la pantalla de cierre.
async function terminarSesion(page) {
  const cierre = page.locator('.session-close');
  for (let k = 0; k < 40 && !(await cierre.count()); k++) {
    await page.waitForTimeout(300);
    const sig = page.getByRole('button', { name: /^(Siguiente|Continuar|Seguir)$/ });
    if (await sig.count() && await sig.first().isVisible()) { await sig.first().click(); continue; }
    // Fin de la práctica de composición: «Volver al mapa» cierra el bloque de hoy (como en browser_flow).
    if (await btn(page, 'Volver al mapa').count()) { await btn(page, 'Volver al mapa').click(); await page.waitForTimeout(600); continue; }
    // Límite de comprobaciones por visita: «Seguir con otro tema» sigue el plan de hoy hasta el cierre.
    if (await btn(page, 'Seguir con otro tema').count()) { await btn(page, 'Seguir con otro tema').click(); await page.waitForTimeout(600); continue; }
    if (await btn(page, 'Ahora lo intento').count()) { await btn(page, 'Ahora lo intento').click(); continue; }
    const caja = page.locator('textarea:visible:not([disabled])').first();
    if (await caja.count() && await btn(page, 'Responder').count()) { await caja.fill(RESPUESTA_BIEN); await btn(page, 'Responder').click(); await page.waitForTimeout(600); continue; }
    const opcion = page.locator('button:not([disabled])', { hasText: /^[a-c]\) / }).first();
    if (await opcion.count() && await btn(page, 'Responder').count()) { await opcion.click(); await btn(page, 'Responder').click(); await page.waitForTimeout(600); continue; }
  }
  await waitVisible(cierre, 'pantalla de cierre de la sesión de hoy', 25000);
}

async function abrirPerfil(page) {
  await page.getByRole('button', { name: PROFILE, exact: true }).click();
  await page.getByRole('button', { name: GOAL, exact: true }).click();
}

async function main() {
  const { chromium } = loadPlaywright();
  const registro = [];
  const started = Date.now();
  let browser = null;
  let url = await startServer([]);
  try {
    browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

    // --- Día 0: perfil, meta, diagnóstico, pasos, primer acierto y cierre con «Ahora no». ---
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      const page = await ctx.newPage();
      await page.goto(url);
      await page.getByRole('textbox').first().fill(PROFILE);
      await tap(btn(page, 'Crear perfil'));
      await waitVisible(btn(page, 'Empezar ruta'), 'Empezar ruta');
      await page.locator('select').first().selectOption({ index: 1 });
      await page.getByPlaceholder('Ej. Entender el tratamiento superficial').fill(GOAL);
      await tap(btn(page, 'Empezar ruta'));
      await waitVisible(btn(page, DIAG_BUTTON), DIAG_BUTTON, 60000);
      await tap(btn(page, DIAG_BUTTON));
      await diagnosticar(page, url);
      await tap(page.locator('button', { hasText: /^Empezar por/ }).first());
      await lecciónDePasos(page);
      await terminarSesion(page);
      assert.ok(await page.getByText(/Lo que ya puedes hacer|Vas avanzando en|Hoy trabajaste en/).count() >= 1, 'día 0: el cierre no dice qué se trabajó');
      await waitVisible(page.getByText('¿A qué hora vuelves?'), 'día 0: pregunta de la hora en el cierre', 15000);
      await shot(page, '23_elegir_hora');
      await tap(btn(page, 'Ahora no'));
      await waitVisible(page.getByText('Sin recordatorio por ahora.'), 'día 0: «Ahora no» deja el aviso apagado', 15000);
      assert.equal(await page.getByText('¿A qué hora vuelves?').count(), 0, 'día 0: tras «Ahora no» no debe volver la pregunta de la hora');
      registro.push('día 0: cierre con «Ahora no»');
      // «Seguir otros 5 minutos» abre una ronda corta el mismo día; al terminarla vuelve el cierre y el aviso sigue apagado.
      await tap(btn(page, 'Seguir otros 5 minutos'));
      await waitVisible(page.locator('textarea:visible:not([disabled])').first(), 'día 0: ronda 2 tras «Seguir otros 5 minutos»', 20000);
      await terminarSesion(page);
      await waitVisible(page.getByText('Sin recordatorio por ahora.'), 'día 0: tras la ronda 2 el aviso sigue apagado', 15000);
      await tap(btn(page, 'Terminar'));
      await waitVisible(page.getByText('Listo por hoy ✓', { exact: true }), 'día 0: Hoy con el día cumplido', 15000);
      await shot(page, '25_hoy_cumplido');
      registro.push('día 0: «Seguir otros 5 minutos» vuelve al cierre');
      await ctx.close();
    }

    // --- Día +1: un repaso vencido, cierre con «Sin recordatorio» (no insiste). ---
    await stopAndWait();
    url = await startServer(['--resume', '--clock-days', '1']);
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      await ctx.addInitScript(clientClockScript(1));
      const page = await ctx.newPage();
      await page.goto(url);
      await abrirPerfil(page);
      // Día +1 con un repaso vencido: la ronda extra del día 0 acertó y dejó programado el repaso del tema.
      await waitVisible(page.getByText('1 repaso y seguimos con Desengrase alcalino'), 'día +1: Hoy dice que hay un repaso y sigue con el tema', 20000);
      await tap(page.getByRole('button', { name: /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas)$/ }).first());
      await terminarSesion(page);
      await waitVisible(page.getByText('Sin recordatorio por ahora.'), 'día +1: el aviso sigue apagado (no insiste antes de 7 días)', 15000);
      assert.equal(await page.getByText('¿A qué hora vuelves?').count(), 0, 'día +1: la pregunta de la hora volvió antes de 7 días');
      assert.ok(await page.getByText(/^Mañana: /).count() >= 1, 'día +1: el cierre no dice qué viene mañana');
      registro.push('día +1: un repaso vencido y el tema; el cierre no insiste con la hora');
      await ctx.close();
    }

    // --- Día +3: sigue apagado. ---
    await stopAndWait();
    url = await startServer(['--resume', '--clock-days', '3']);
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      await ctx.addInitScript(clientClockScript(3));
      const page = await ctx.newPage();
      await page.goto(url);
      await abrirPerfil(page);
      await tap(page.getByRole('button', { name: /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas)$/ }).first());
      await terminarSesion(page);
      await waitVisible(page.getByText('Sin recordatorio por ahora.'), 'día +3: el aviso sigue apagado', 15000);
      assert.equal(await page.getByText('¿A qué hora vuelves?').count(), 0, 'día +3: la pregunta de la hora volvió antes de 7 días');
      registro.push('día +3: «Ahora no» sigue vigente');
      await ctx.close();
    }

    // --- Día +8: pasados los siete días vuelve la pregunta de la hora; se elige 20:00. ---
    await stopAndWait();
    url = await startServer(['--resume', '--clock-days', '8']);
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      await ctx.addInitScript(clientClockScript(8));
      const page = await ctx.newPage();
      await page.goto(url);
      await abrirPerfil(page);
      await tap(page.getByRole('button', { name: /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas)$/ }).first());
      await terminarSesion(page);
      await waitVisible(page.getByText('¿A qué hora vuelves?'), 'día +8: vuelve la pregunta de la hora', 15000);
      await tap(btn(page, '20:00'));
      await waitVisible(page.getByText(/Te aviso a las|Pon la alarma en tu teléfono/), 'día +8: aviso de la hora tras elegir 20:00', 15000);
      registro.push('día +8: vuelve la pregunta de la hora; 20:00 guardada');
      await ctx.close();
    }

    console.log('recorridos de días:\n  - ' + registro.join('\n  - ') + '\n  tiempo ' + (Date.now() - started) + ' ms');
    console.log('browser_days_v1: OK');
  } finally {
    if (browser) await browser.close();
    await stopAndWait();
  }
}

main().catch(e => { console.error('browser_days_v1 FALLO: ' + e.message); process.exit(1); });
