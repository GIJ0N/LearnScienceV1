// browser_flow_v1: recorrido completo en un Chromium real (390×844) contra tools/serve_flow_demo.py.
// Perfil nuevo → meta → diagnóstico → primera lección (abre en «Paso 1») → pasos → preguntas →
// fallar una → acertar → fin del tema → día siguiente con repasos. Sin Gemini: el proveedor es simulado.
// Cada etapa anota toques, altura de página (÷ 844), botones visibles y llamadas al modelo simulado;
// la tabla se imprime al final y se copia en docs/validation.md.
// Navegador: Playwright. Si CHROME_PATH está definido se usa ese ejecutable (p. ej. /usr/bin/google-chrome).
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
const PROFILE = 'Recorrido de prueba';
const DAY = 86400000;
const TOTAL_BUDGET_MS = 180000;

function loadPlaywright() {
  const errors = [];
  try { return require('playwright'); } catch (e) { errors.push('require("playwright"): ' + e.message.split('\n')[0]); }
  try { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch (e) { errors.push('npm root -g: ' + e.message.split('\n')[0]); }
  console.error('FALLO: Playwright no está disponible, así que la prueba de navegador NO se ejecutó.\n' + errors.join('\n') +
    '\nInstálalo con «npm install -g playwright» y «npx playwright install chromium» (en CI lo hace tools/ensure_playwright.py).');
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-browser-flow-'));
const db = path.join(tmp, 'flow.sqlite3');
function stopServer() { if (server && server.exitCode === null && !server.killed) server.kill('SIGKILL'); }
process.on('exit', () => { stopServer(); fs.rmSync(tmp, { recursive: true, force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServer(); process.exit(130); });

// Arranca el simulador y espera a que anuncie su URL. Devuelve la URL base.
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

// Desplaza el reloj del cliente N días sin tocar temporizadores (Date.now y new Date() avanzan).
function clientClockScript(days) {
  return `(() => { const off = ${days} * ${DAY}; const Real = Date; class Shifted extends Real {
    constructor(...a) { if (a.length === 0) super(Real.now() + off); else super(...a); }
    static now() { return Real.now() + off; } }
    window.Date = Shifted; })();`;
}

const stages = [];
let current = null;

async function callsOf(url) {
  return (await (await fetch(url + '__calls')).json()).calls;
}

// Etapa: anota toques, altura, botones visibles y llamadas al modelo simulado del tramo.
async function stage(name, url, page, fn) {
  const t0 = Date.now();
  const before = await callsOf(url);
  current = { name, taps: 0 };
  try {
    await fn();
  } finally {
    const after = await callsOf(url);
    const delta = {};
    for (const k of Object.keys(after)) { const d = after[k] - (before[k] || 0); if (d) delta[k] = d; }
    const m = await page.evaluate(() => ({
      height: document.documentElement.scrollHeight,
      buttons: [...document.querySelectorAll('button')].filter(b => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').length,
    })).catch(() => ({ height: 0, buttons: 0 }));
    stages.push({ name, taps: current.taps, ratio: (m.height / VIEW.height).toFixed(1) + '×', buttons: m.buttons,
      calls: Object.values(delta).reduce((a, b) => a + b, 0), routes: Object.entries(delta).map(([k, v]) => k.replace('/api/', '') + ' ' + v).join(', '), ms: Date.now() - t0 });
    current = null;
  }
}

// Toques contados: toda pulsación de la prueba pasa por aquí.
async function tap(locator) {
  if (current) current.taps += 1;
  await locator.click();
}

// Volcado de lo visible (solo con FLOW_DEBUG=1), para depurar el recorrido.
async function dump(page, label) {
  if (!process.env.FLOW_DEBUG) return;
  const items = await page.evaluate(() => [...document.querySelectorAll('button,textarea,h3,p,small')].filter(b => b.getClientRects().length).map(b => b.tagName + ':' + (b.textContent || b.placeholder || '').trim().slice(0, 70)));
  console.log('-- ' + label + '\n  ' + items.join('\n  '));
}

const escapeRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Escribe la respuesta de la pregunta visible y la envía; espera el resultado del modelo simulado.
async function answerQuestion(page, text) {
  const box = page.locator('textarea:not([disabled])').first();
  await waitVisible(box, 'caja de respuesta de la pregunta', 20000);
  await tap(box);
  await box.fill(text);
  await tap(btn(page, 'Compartir mi intento'));
  await waitVisible(btn(page, 'Continuar').or(btn(page, 'Siguiente')), 'resultado de la respuesta', 25000);
}

// Espera al modelo: retraso fijo en /api/evaluate. Mientras tanto se dice qué prepara, el envío queda
// deshabilitado y lo escrito sigue en la caja; al llegar la respuesta se muestra el resultado.
async function answerWhileWaiting(page, url, text) {
  await fetch(url + '__control?delay=/api/evaluate:2500');
  const box = page.locator('textarea:not([disabled])').first();
  await waitVisible(box, 'caja de respuesta antes de la espera', 20000);
  await tap(box);
  await box.fill(text);
  await tap(btn(page, 'Compartir mi intento'));
  await waitVisible(page.getByText(/Analizando|Preparando|Corrigiendo/).first(), 'aviso de lo que prepara el modelo', 1500);
  assert.ok(await btn(page, 'Compartir mi intento').isDisabled(), 'el botón tocado debe quedar deshabilitado mientras se espera');
  assert.equal(await page.locator('textarea').first().inputValue(), text, 'repintar durante la espera no debe borrar lo escrito');
  await shot(page, '9_espera_respuesta');
  await fetch(url + '__control?reset=1');
  await waitVisible(btn(page, 'Continuar').or(btn(page, 'Siguiente')), 'resultado de la respuesta tras la espera', 25000);
}

// Responde la actividad visible: escribe el texto y pulsa el botón de envío indicado.
async function answerRepairStep(page, sendName, text) {
  const box = page.locator('textarea:not([disabled])').first();
  await waitVisible(box, 'caja de respuesta de la actividad', 25000);
  await tap(box);
  await box.fill(text);
  await tap(btn(page, sendName));
}

const btn = (page, name, exact = true) => page.getByRole('button', { name, exact });
const optionWith = (page, text) => page.locator('button:not([disabled])', { hasText: text }).first();

// Capturas del lote 1b (solo si SHOTS_DIR está definido): lo que se ve a 390×844, sin página completa.
const SHOTS = process.env.SHOTS_DIR || null;
async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(350); // la entrada del veredicto dura 180 ms
  await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false });
}

// Medidas de «Hoy» (inicio de la meta): altura en pantallas, botones visibles y dónde acaba el botón principal.
async function hoyMetrics(page) {
  return page.evaluate(() => {
    const vis = [...document.querySelectorAll('button')].filter(b => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden');
    const main = vis.find(b => /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas|Hacer el diagnóstico \(recomendado\))$/.test(b.textContent.trim()));
    return {
      height: document.documentElement.scrollHeight / 844,
      buttons: vis.length,
      mainBottom: main ? main.getBoundingClientRect().bottom : null,
      texts: vis.map(b => b.textContent.trim()),
    };
  });
}

// Veredicto de una opción: el resultado va en el lugar de «Responder», con símbolo y color, y «Siguiente» a la vista.
async function verdictCheck(page, cls, what) {
  const v = page.locator('.verdict.' + cls).first();
  await waitVisible(v, 'veredicto ' + cls + ' (' + what + ')', 5000);
  // El resultado se lleva a la vista con un desplazamiento suave: se espera a que termine (máximo 2 s).
  const leer = () => page.evaluate(() => {
    const visibles = [...document.querySelectorAll('button')].filter(b => b.getClientRects().length);
    const sig = visibles.find(b => b.textContent.trim() === 'Siguiente');
    return {
      siguienteBottom: sig ? sig.getBoundingClientRect().bottom : null,
      responder: visibles.some(b => b.textContent.trim() === 'Responder'),
      marcadas: document.querySelectorAll('.option-card.is-right,.option-card.is-wrong').length,
      simbolo: /[✓✗]/.test(document.querySelector('.option-card.is-right .option-tag,.option-card.is-wrong .option-tag')?.textContent || ''),
    };
  });
  let info = await leer();
  for (let k = 0; k < 20 && !(info.siguienteBottom !== null && info.siguienteBottom <= VIEW.height); k++) { await page.waitForTimeout(100); info = await leer(); }
  assert.ok(info.siguienteBottom !== null && info.siguienteBottom <= VIEW.height, what + ': «Siguiente» no está a la vista');
  assert.equal(info.responder, false, what + ': «Responder» sigue visible tras el resultado');
  assert.ok(info.marcadas >= 1, what + ': la opción elegida no se marcó en verde o rojo');
  assert.ok(info.simbolo, what + ': el resultado no lleva símbolo además del color');
}

// En 390 px el menú de navegación va plegado tras «Menú»: se abre si la pestaña no se ve.
async function goTab(page, name) {
  const t = btn(page, name);
  if (!(await t.isVisible().catch(() => false))) await tap(btn(page, 'Menú'));
  await tap(t);
}

// Botones de navegación del encabezado (incluidos los plegados): exactamente Hoy · Mi camino · Más.
async function navTabs(page) {
  return page.$$eval('nav.app-nav button', bs => bs.map(b => b.textContent.trim()).filter(t => !/^Tema:|^Menú$|^Cerrar/.test(t)));
}
async function waitVisible(locator, what, timeout = 20000) {
  try { await locator.first().waitFor({ state: 'visible', timeout }); }
  catch {
    const page = locator.page();
    const visibles = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => (b.disabled ? '[off] ' : '') + b.textContent.trim().slice(0, 40)).join(' | '));
    throw new Error('no apareció «' + what + '» en ' + timeout + ' ms. Botones visibles: ' + visibles);
  }
}

function printTable() {
  const head = ['etapa', 'toques', 'alto/844', 'botones', 'llamadas', 'rutas', 'ms'];
  const rows = stages.map(s => [s.name, String(s.taps), s.ratio, String(s.buttons), String(s.calls), s.routes || '-', String(s.ms)]);
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length)));
  const line = cols => '| ' + cols.map((c, i) => c.padEnd(widths[i])).join(' | ') + ' |';
  console.log(line(head));
  console.log('|' + widths.map(w => '-'.repeat(w + 2)).join('|') + '|');
  for (const r of rows) console.log(line(r));
  const total = stages.reduce((a, s) => a + s.ms, 0);
  console.log('total ' + total + ' ms; llamadas ' + stages.reduce((a, s) => a + s.calls, 0));
}

async function main() {
  const { chromium } = loadPlaywright();
  const started = Date.now();
  let browser = null;
  let url = await startServer([]);
  try {
    browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
    const page = await ctx.newPage();
    const problems = [];
    const httpErrors = [];
    let lessonRequests = 0;
    page.on('request', r => { if (new URL(r.url()).pathname === '/api/lesson') lessonRequests += 1; });
    page.on('response', r => { if (r.status() >= 400 && r.url().includes('/api/')) httpErrors.push(r.status() + ' ' + new URL(r.url()).pathname); });
    page.on('pageerror', e => { problems.push('pageerror: ' + e.message); if (process.env.FLOW_DEBUG) console.log('PAGEERROR ' + (e.stack || e.message).slice(0, 600)); });
    page.on('console', m => { if (process.env.FLOW_DEBUG) console.log('CONSOLE ' + m.type() + ' ' + m.text().slice(0, 300)); });
    page.on('console', m => { if (m.type() === 'error' && !/status of 400|DEMO: fallo simulado/.test(m.text())) problems.push('console.error: ' + m.text().slice(0, 240)); });

    await page.goto(url);
    await stage('perfil nuevo', url, page, async () => {
      await page.getByRole('textbox').first().fill(PROFILE);
      await tap(btn(page, 'Crear perfil'));
      await waitVisible(btn(page, 'Empezar ruta'), 'Empezar ruta');
    });

    await stage('crear meta', url, page, async () => {
      await page.locator('select').first().selectOption({ index: 1 });
      await page.getByPlaceholder('Ej. Entender el tratamiento superficial').fill(GOAL);
      await tap(btn(page, 'Empezar ruta'));
      await waitVisible(btn(page, 'Hacer el diagnóstico (recomendado)'), 'Hacer el diagnóstico (recomendado)', 60000);
    });

    // Lote 1b: el menú tiene tres entradas; «Hoy» cabe en una pantalla con el botón principal a la vista.
    await goTab(page, 'Hoy');
    await waitVisible(btn(page, 'Hacer el diagnóstico (recomendado)'), 'Hoy el primer día con el diagnóstico', 5000);
    assert.deepEqual(await navTabs(page), ['Hoy', 'Mi camino', 'Más'], 'el menú debe ser Hoy · Mi camino · Más');
    await shot(page, '1_hoy_primer_dia');
    let hoy = await hoyMetrics(page);
    assert.ok(hoy.height <= 1.3, 'Hoy el primer día mide ' + hoy.height.toFixed(2) + ' pantallas (máximo 1,3)');
    assert.ok(hoy.buttons <= 8, 'Hoy tiene ' + hoy.buttons + ' botones visibles (máximo 8): ' + hoy.texts.join(' | '));
    assert.ok(hoy.mainBottom !== null && hoy.mainBottom <= VIEW.height, 'el botón principal de Hoy no cabe en la primera pantalla');
    assert.ok(!hoy.texts.some(t => /Ahora no|repasos? vencidos?|práctica de código/i.test(t)), 'Hoy no muestra avisos de repasos ni de código');
    await shot(page, '1_hoy_primer_dia');

    await stage('diagnóstico', url, page, async () => {
      await tap(btn(page, 'Hacer el diagnóstico (recomendado)'));
      // Las respuestas del simulador: siempre la opción correcta (el orden de las opciones es aleatorio);
      // el primer tema se responde mal a propósito, para que el diagnóstico deje una lección pendiente.
      const key = await (await fetch(url + '__respuestas')).json();
      const correct = page.locator('button:not([disabled])', { hasText: new RegExp(key.diagnostico_correcto.map(escapeRe).join('|')) });
      const wrong = page.locator('button:not([disabled])', { hasText: new RegExp(escapeRe(key.diagnostico_incorrecto)) });
      const open = page.locator('textarea').last();
      const end = btn(page, 'Empezar a aprender ya');
      const done = page.locator('button', { hasText: /^Empezar por/ });
      // Desde la 4.ª pregunta se ofrece «Empezar a aprender ya» sin cortar el diagnóstico (el máximo no baja).
      let contestadas = 0;
      let vistoEmpezar = false;
      const contada = async () => { contestadas += 1; };
      for (let i = 0; i < 40; i++) {
        await waitVisible(correct.or(wrong).or(btn(page, 'Siguiente')).or(end).or(btn(page, 'Enviar mi respuesta')).or(done), 'un paso del diagnóstico');
        if (contestadas >= 4 && !vistoEmpezar && !(await done.count())) { await waitVisible(btn(page, 'Empezar a aprender ya'), 'Empezar a aprender ya desde la 4.ª pregunta', 5000); vistoEmpezar = true; }
        if (await done.count()) break;
        await dump(page, 'diagnóstico vuelta ' + i);
        const next = btn(page, 'Siguiente');
        if (await next.count() && await next.first().isVisible()) { await tap(next.first()); continue; }
        if (await wrong.count()) {
          await tap(wrong.first());
          await tap(btn(page, 'Responder'));
          await waitVisible(btn(page, 'Siguiente').or(end), 'resultado de la pregunta del diagnóstico');
          await contada();
          continue;
        }
        if (await correct.count()) {
          await tap(correct.first());
          await tap(btn(page, 'Responder'));
          await waitVisible(btn(page, 'Siguiente').or(end), 'resultado de la pregunta del diagnóstico');
          await contada();
          continue;
        }
        if (await open.count() && await btn(page, 'Enviar mi respuesta').count()) {
          // Mientras el servidor califica, la caja está deshabilitada: se espera, no se toca.
          if (!(await open.isEnabled())) { await page.waitForTimeout(300); continue; }
          await tap(open);
          await open.fill('Creo que la idea central es que la carga del polvo y la tierra de la pieza hacen que se adhiera bien.');
          await tap(btn(page, 'Enviar mi respuesta'));
          await waitVisible(btn(page, 'Siguiente').or(end), 'resultado de la pregunta abierta del diagnóstico');
          await contada();
          continue;
        }
        break;
      }
      if (!(await done.count()) && await end.count()) await tap(end.first());
      await dump(page, 'tras el diagnóstico');
    });

    // Espera de la microlección: el menú responde y se puede navegar; el fallo del proveedor se muestra
    // y /api/lesson se pide una sola vez; luego, al reintentar, la lección abre en «Paso 1».
    await stage('primera lección', url, page, async () => {
      await fetch(url + '__control?delay=/api/lesson:5000&fail=/api/lesson:1');
      const pedidosAntes = lessonRequests;
      await tap(page.locator('button', { hasText: /^Empezar por/ }).first());
      await page.waitForTimeout(800);
      await dump(page, 'tras Empezar por');
      await waitVisible(page.getByText('Preparando solo esta microlección…'), 'espera de la microlección');
      // Durante el estudio no hay menú ni tarjeta de meta: solo la barra, la actividad y «⋯» (con la salida a Hoy).
      assert.equal(await page.locator('nav.app-nav').count(), 0, 'durante el estudio no debe verse el menú de navegación');
      assert.equal(await page.locator('.context-strip').count(), 0, 'durante el estudio no debe verse la tarjeta de meta y perfil');
      await shot(page, '8_espera_modelo');
      await tap(page.locator('.study-menu > summary'));
      const menuTexts = await page.locator('.study-menu').textContent();
      // «Esto está mal» aparece con la primera actividad (no hay contenido que reportar mientras se prepara).
      for (const t of ['Dejar este tema por ahora', 'Por qué esta actividad', 'Salir a Hoy']) assert.ok(menuTexts.includes(t), 'el menú de estudio no tiene «' + t + '»');
      await tap(btn(page, 'Salir a Hoy'));
      await waitVisible(btn(page, 'Continuar'), 'Hoy durante la espera', 1500);
      await tap(btn(page, 'Menú'));
      await tap(btn(page, 'Más'));
      await waitVisible(btn(page, 'Aprendizaje'), 'Más abierto durante la espera', 1500);
      await tap(btn(page, 'Aprendizaje'));
      await waitVisible(page.getByText(/Historial auditable/), 'Aprendizaje abierto durante la espera', 1500);
      await tap(btn(page, 'Menú'));
      await tap(btn(page, 'Más'));
      await tap(btn(page, 'Metas'));
      await tap(btn(page, GOAL));
      await waitVisible(btn(page, 'Continuar'), 'pantalla de la meta durante la espera', 1500);
      await page.waitForFunction(() => { const st = document.getElementById('status'); return Boolean(st && st.className === 'err' && st.textContent.trim()); }, null, { timeout: 15000 })
        .catch(() => { throw new Error('el fallo de la microlección no se mostró en el estado de la página'); });
      await page.waitForTimeout(500);
      const pedidos = lessonRequests - pedidosAntes;
      assert.equal(pedidos, 1, '/api/lesson se pidió ' + pedidos + ' veces tras el fallo (se espera 1)');
      await fetch(url + '__control?reset=1');
      await tap(btn(page, 'Continuar'));
      const empezar = page.locator('button', { hasText: /^Empezar por/ });
      await waitVisible(page.getByText(/^Paso 1 de \d/).or(empezar), 'Paso 1 de la lección por pasos o Empezar por', 25000).catch(async e => {
        const visibles = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()).join(' | '));
        const llamadas = JSON.stringify(await callsOf(url));
        throw new Error(e.message + '\nBotones visibles: ' + visibles + '\nLlamadas al modelo simulado: ' + llamadas);
      });
      if (await empezar.count()) await tap(empezar.first());
      await waitVisible(page.getByText(/^Paso 1 de \d/), 'Paso 1 de la lección por pasos', 25000).catch(async e => {
        const visibles = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()).join(' | '));
        const llamadas = JSON.stringify(await callsOf(url));
        throw new Error(e.message + '\nBotones visibles: ' + visibles + '\nLlamadas al modelo simulado: ' + llamadas);
      });
      const calls = await callsOf(url);
      assert.ok((calls['/api/lesson/steps'] || 0) >= 1, 'la lección abrió sin llamar a /api/lesson/steps: ' + JSON.stringify(calls));
    });

    await stage('pasos', url, page, async () => {
      const steps = [
        { predict: 'Creo que la pieza tiene que estar conectada', ok: 'Permite que el polvo', fail: null },
        { predict: 'Si pones demasiado polvo se pega más', ok: 'Forma una capa gruesa', fail: 'Hace la capa más delgada' },
        { predict: 'Cuando la ficha técnica lo indica', ok: 'El tiempo y la temperatura', fail: null },
      ];
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        await waitVisible(page.getByText(new RegExp('^Paso ' + (i + 1) + ' de ')), 'Paso ' + (i + 1));
        await tap(page.locator('textarea').first());
        await page.locator('textarea').first().fill(s.predict);
        await tap(btn(page, 'Ver el paso'));
        await tap(btn(page, 'Comprobar que quedó claro'));
        if (s.fail) {
          await tap(optionWith(page, s.fail));
          await tap(btn(page, 'Responder'));
          await verdictCheck(page, 'bad', 'paso ' + (i + 1) + ' fallado');
          await shot(page, '5_opcion_fallada');
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          await tap(btn(page, 'Siguiente'));
          // Fallo: la idea se explica de otra forma y se vuelve a comprobar (reparación del paso).
          await waitVisible(page.getByText(/otra forma de verlo/), 'otra forma de verlo tras el fallo', 25000);
          await tap(btn(page, 'Comprobar que quedó claro'));
        }
        if (i === 0) assert.ok((await page.locator('.study-menu').textContent()).includes('Esto está mal'), 'el menú de estudio debe incluir «Esto está mal» con la actividad');
        if (i === 0) assert.ok(await page.locator('details.think-aloud').count() >= 1, '«Piensa en voz alta» y la seguridad van plegados en un <details>');
        // La pregunta de opciones antes de responder (captura) y después la respuesta acertada.
        await waitVisible(optionWith(page, s.ok), 'opciones del paso ' + (i + 1));
        const cabecera = await page.locator('.item-prompt, h3').first().boundingBox();
        assert.ok(cabecera && cabecera.y < VIEW.height, 'la pregunta del paso ' + (i + 1) + ' empieza fuera de la primera pantalla');
        if (i === 0) await shot(page, '4_opcion_antes_de_responder');
        await tap(optionWith(page, s.ok));
        await tap(btn(page, 'Responder'));
        await verdictCheck(page, 'good', 'paso ' + (i + 1) + ' acertado');
        if (i === 0) await shot(page, '6_opcion_acertada');
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await tap(btn(page, 'Siguiente'));
        // Al cambiar de actividad la vista vuelve arriba.
        await page.waitForTimeout(250);
        assert.equal(await page.evaluate(() => window.scrollY), 0, 'al cambiar de actividad la vista no vuelve arriba');
      }
      // Sin aviso flotante «Listo.» tras las respuestas.
      assert.ok(!(await page.textContent('#status')).includes('Listo.'), 'el aviso flotante «Listo.» debe quitarse');
      const calls = await callsOf(url);
      assert.ok((calls['/api/lesson/step/repair'] || 0) >= 1, 'el fallo de un paso no pidió otra explicación: ' + JSON.stringify(calls));
    });

    await stage('fallo y reparación', url, page, async () => {
      // Tras los pasos puede aparecer un ejemplo resuelto (según el historial); se salta y se sigue.
      await waitVisible(page.getByText('Un ejemplo resuelto').or(btn(page, 'Ahora lo intento')), 'ejemplo resuelto o comprobación tras los pasos', 20000);
      if (await page.getByText('Un ejemplo resuelto').count()) await tap(btn(page, 'Saltar ejemplos'));
      await waitVisible(btn(page, 'Ahora lo intento'), 'Ahora lo intento', 20000);
      await tap(btn(page, 'Ahora lo intento'));
      // Fallo: respuesta incompleta (PARTIAL). Cualquier fallo abre una reparación del concepto.
      await answerWhileWaiting(page, url, 'La carga del polvo atrae el polvo hacia la pieza.');
      await waitVisible(page.getByText(/falta una parte/), 'retroalimentación del fallo', 25000);
      await tap(btn(page, 'Continuar'));
      await waitVisible(page.getByText('Diagnóstico breve'), 'diagnóstico breve de la reparación', 25000);
      await answerRepairStep(page, 'Evaluar esta etapa', 'La carga del polvo lo atrae hacia la pieza que está a tierra.');
      await waitVisible(btn(page, 'Continuar'), 'resultado del diagnóstico de la reparación', 25000);
      await tap(btn(page, 'Continuar'));
      await waitVisible(btn(page, 'Preparar enseñanza'), 'Preparar enseñanza', 25000);
      await tap(btn(page, 'Preparar enseñanza'));
      await waitVisible(btn(page, 'Creo que ya lo entiendo; comprobarlo'), 'comprobar antes de la explicación', 25000);
      await tap(btn(page, 'Creo que ya lo entiendo; comprobarlo'));
      // Actividades de la reparación (comprobación, guiada, independiente, reintento y transferencia).
      for (let k = 0; k < 8 && !(await page.getByText(/Etapa \d de 5/).count()); k++) {
        await answerRepairStep(page, 'Evaluar esta etapa', 'Bien: la carga del polvo atrae el polvo hacia la pieza conectada a tierra.');
        await waitVisible(btn(page, 'Continuar').or(page.getByText(/Etapa \d de 5/)), 'resultado de la actividad de reparación', 25000);
        if (await btn(page, 'Continuar').count()) await tap(btn(page, 'Continuar').first());
      }
      // Vuelve al tema padre: el problema original vuelve a verse.
      await waitVisible(page.getByText(/Etapa \d de 5/), 'regreso al tema tras la reparación', 25000);
    });

    await stage('acierto y fin del tema', url, page, async () => {
      // Acierto: se responde bien hasta el cierre del tema (comprobación, práctica con apoyo, independiente e integración).
      // Cada vuelta espera a un estado estable: caja habilitada, resultado por continuar o fin del tema.
      // La caja queda deshabilitada mientras el servidor califica; no se toma por el final.
      const fin = page.getByText(/Terminamos las tres comprobaciones|Ideas clave de/);
      const box = page.locator('textarea:not([disabled])').first();
      for (let k = 0; k < 20; k++) {
        await waitVisible(fin.or(btn(page, 'Continuar')).or(btn(page, 'Siguiente')).or(box), 'actividad, resultado o fin del tema', 25000);
        if (await fin.count()) break;
        if (await btn(page, 'Continuar').count()) { await tap(btn(page, 'Continuar').first()); continue; }
        if (await btn(page, 'Siguiente').count()) { await tap(btn(page, 'Siguiente').first()); continue; }
        await answerRepairStep(page, 'Compartir mi intento', 'Bien: la carga del polvo atrae el polvo hacia la pieza conectada a tierra.');
        await waitVisible(btn(page, 'Continuar').or(btn(page, 'Siguiente')).or(fin), 'resultado de la actividad', 25000);
        if (k === 0) await shot(page, '7_escrita_acertada');
      }
      // Fin de la visita: el límite de comprobaciones por visita termina el tema de hoy; el repaso queda programado.
      await waitVisible(page.getByText(/Terminamos las tres comprobaciones|Ideas clave de/), 'fin del tema de esta visita', 25000);
      await dump(page, 'fin del tema');
    });

    // --- Día siguiente: el servidor reinicia con el reloj adelantado y el cliente también (misma base). ---
    await ctx.close();
    await stopAndWait();
    url = await startServer(['--resume', '--clock-days', '1']);
    const ctx2 = await browser.newContext({ viewport: VIEW });
    await ctx2.addInitScript(clientClockScript(1));
    const next = await ctx2.newPage();
    next.on('pageerror', e => problems.push('pageerror (día 2): ' + e.message));
    next.on('response', r => { if (r.status() >= 400 && r.url().includes('/api/')) httpErrors.push(r.status() + ' ' + new URL(r.url()).pathname + ' (día 2)'); });
    await next.goto(url);
    await stage('día siguiente: repasos', url, next, async () => {
      await tap(next.getByRole('button', { name: PROFILE, exact: true }));
      await tap(next.getByRole('button', { name: GOAL, exact: true }));
      // Lote 1b: «Hoy» dice qué toca en una línea y el botón principal abre la primera actividad con un toque.
      await waitVisible(next.getByText(/repasos? y seguimos con/), 'línea de hoy: repasos y tema', 20000);
      const hoy = await hoyMetrics(next);
      assert.ok(hoy.height <= 1.3, 'Hoy al día siguiente mide ' + hoy.height.toFixed(2) + ' pantallas (máximo 1,3)');
      assert.ok(hoy.buttons <= 8, 'Hoy al día siguiente tiene ' + hoy.buttons + ' botones (máximo 8)');
      assert.ok(hoy.mainBottom !== null && hoy.mainBottom <= VIEW.height, 'el botón principal no cabe en la primera pantalla');
      assert.ok(!hoy.texts.some(t => /repasos? vencidos?|Ahora no|Sesión de hoy/.test(t)), 'Hoy no muestra el aviso de repasos vencidos ni el botón antiguo');
      await shot(next, '2_hoy_dia_siguiente');
      await dump(next, 'hoy al día siguiente');
      const antes = (await callsOf(url))['/api/evaluate'] || 0;
      await tap(next.getByRole('button', { name: /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas)$/ }).first());
      const caja = next.locator('textarea:not([disabled])').first();
      const opcion = next.locator('button:not([disabled])', { hasText: /^[a-c]\) / }).first();
      await waitVisible(caja.or(opcion), 'primera actividad del día con un toque', 25000);
      await dump(next, 'repaso');
      if (await caja.count()) {
        await tap(caja);
        await caja.fill('Bien: la carga del polvo atrae el polvo hacia la pieza conectada a tierra.');
        await tap(btn(next, 'Compartir mi intento'));
      } else {
        await tap(opcion);
        await tap(btn(next, 'Responder'));
      }
      await waitVisible(next.getByText(/Bien|Correcto|Todavía|Vas bien|Falta|falta/).first(), 'resultado del repaso', 25000);
      const despues = (await callsOf(url))['/api/evaluate'] || 0;
      assert.ok(despues > antes, 'el repaso no llamó a /api/evaluate (antes ' + antes + ', después ' + despues + ')');
    });

    // Mi camino y Más: todo lo que sale del inicio sigue alcanzable desde aquí.
    await stage('mi camino y más', url, next, async () => {
      // Desde el estudio no hay menú: se sale con «⋯ → Salir a Hoy».
      if (await next.locator('nav.app-nav').count() === 0) { await tap(next.locator('.study-menu > summary')); await tap(btn(next, 'Salir a Hoy')); }
      await goTab(next, 'Mi camino');
      await waitVisible(next.getByText(/Cobertura del objetivo|Tu camino/).first(), 'Mi camino', 20000);
      for (const t of ['Ver el plan completo', 'Nivel experto', 'Informe']) {
        assert.ok(await btn(next, t).count() || await next.getByText(t, { exact: true }).count(), 'Mi camino no ofrece «' + t + '»');
      }
      await shot(next, '3_mi_camino');
      await goTab(next, 'Más');
      await waitVisible(btn(next, 'Aprendizaje'), 'Más', 20000);
      for (const t of ['Aprendizaje', 'Preferencias', 'Fuentes', 'Caso práctico', 'Perfiles', 'Metas', 'Mis casos', 'Ver modelo del sistema']) {
        assert.ok(await next.getByRole('button', { name: t, exact: true }).count() + await next.getByRole('button', { name: new RegExp('^' + escapeRe(t)) }).count() > 0, 'Más no ofrece «' + t + '»');
      }
      await shot(next, '4b_mas');
    });

    const esperados = httpErrors.filter(x => x === '400 /api/lesson');
    assert.equal(esperados.length, 1, 'el fallo simulado de /api/lesson debe aparecer una vez: ' + esperados.length);
    assert.deepEqual(httpErrors.filter(x => x !== '400 /api/lesson'), [], 'respuestas HTTP de error en el recorrido: ' + httpErrors.join(', '));
    assert.deepEqual(problems, [], 'errores de página o consola:\n' + problems.join('\n'));
    const elapsed = Date.now() - started;
    assert.ok(elapsed < TOTAL_BUDGET_MS, 'el recorrido tardó ' + elapsed + ' ms (máximo 3 min)');
    await ctx.close();
  } finally {
    printTable();
    if (browser) await browser.close();
    stopServer();
  }
}

main().then(() => console.log('browser_flow_v1: OK')).catch(e => { console.error('browser_flow_v1 FALLO: ' + e.message); process.exit(1); });
