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
    const ctx = await browser.newContext({ viewport: VIEW });
    const page = await ctx.newPage();
    const problems = [];
    const httpErrors = [];
    let lessonRequests = 0;
    page.on('request', r => { if (new URL(r.url()).pathname === '/api/lesson') lessonRequests += 1; });
    page.on('response', r => { if (r.status() >= 400 && r.url().includes('/api/')) httpErrors.push(r.status() + ' ' + new URL(r.url()).pathname); });
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));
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

    await stage('diagnóstico', url, page, async () => {
      await tap(btn(page, 'Hacer el diagnóstico (recomendado)'));
      // Las respuestas del simulador: siempre la opción correcta (el orden de las opciones es aleatorio);
      // el primer tema se responde mal a propósito, para que el diagnóstico deje una lección pendiente.
      const key = await (await fetch(url + '__respuestas')).json();
      const correct = page.locator('button:not([disabled])', { hasText: new RegExp(key.diagnostico_correcto.map(escapeRe).join('|')) });
      const wrong = page.locator('button:not([disabled])', { hasText: new RegExp(escapeRe(key.diagnostico_incorrecto)) });
      const open = page.locator('textarea').last();
      const end = btn(page, 'Terminar diagnóstico y empezar a aprender');
      const done = page.locator('button', { hasText: /^Empezar por/ });
      for (let i = 0; i < 40; i++) {
        await waitVisible(correct.or(wrong).or(btn(page, 'Siguiente')).or(end).or(btn(page, 'Enviar mi respuesta')).or(done), 'un paso del diagnóstico');
        if (await done.count()) break;
        await dump(page, 'diagnóstico vuelta ' + i);
        const next = btn(page, 'Siguiente');
        if (await next.count() && await next.first().isVisible()) { await tap(next.first()); continue; }
        if (await wrong.count()) {
          await tap(wrong.first());
          await tap(btn(page, 'Responder'));
          await waitVisible(btn(page, 'Siguiente').or(end), 'resultado de la pregunta del diagnóstico');
          continue;
        }
        if (await correct.count()) {
          await tap(correct.first());
          await tap(btn(page, 'Responder'));
          await waitVisible(btn(page, 'Siguiente').or(end), 'resultado de la pregunta del diagnóstico');
          continue;
        }
        if (await open.count() && await btn(page, 'Enviar mi respuesta').count()) {
          // Mientras el servidor califica, la caja está deshabilitada: se espera, no se toca.
          if (!(await open.isEnabled())) { await page.waitForTimeout(300); continue; }
          await tap(open);
          await open.fill('Creo que la idea central es que la carga del polvo y la tierra de la pieza hacen que se adhiera bien.');
          await tap(btn(page, 'Enviar mi respuesta'));
          await waitVisible(btn(page, 'Siguiente').or(end), 'resultado de la pregunta abierta del diagnóstico');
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
      await waitVisible(page.getByText('Preparando solo esta microlección…'), 'espera de la microlección');
      await tap(btn(page, 'Menú'));
      await waitVisible(btn(page, 'Aprendizaje'), 'menú abierto durante la espera', 1500);
      await tap(btn(page, 'Aprendizaje'));
      await waitVisible(page.getByText(/Historial auditable/), 'Aprendizaje abierto durante la espera', 1500);
      await tap(btn(page, 'Menú'));
      await tap(btn(page, 'Metas'));
      await tap(btn(page, GOAL));
      await waitVisible(btn(page, 'Seguir aprendiendo'), 'pantalla de la meta durante la espera', 1500);
      await page.waitForFunction(() => { const st = document.getElementById('status'); return Boolean(st && st.className === 'err' && st.textContent.trim()); }, null, { timeout: 15000 })
        .catch(() => { throw new Error('el fallo de la microlección no se mostró en el estado de la página'); });
      await page.waitForTimeout(500);
      const pedidos = lessonRequests - pedidosAntes;
      assert.equal(pedidos, 1, '/api/lesson se pidió ' + pedidos + ' veces tras el fallo (se espera 1)');
      await fetch(url + '__control?reset=1');
      await tap(btn(page, 'Seguir aprendiendo'));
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
          await waitVisible(btn(page, 'Siguiente'), 'Siguiente tras la comprobación fallida');
          await tap(btn(page, 'Siguiente'));
          // Fallo: la idea se explica de otra forma y se vuelve a comprobar (reparación del paso).
          await waitVisible(page.getByText(/otra forma de verlo/), 'otra forma de verlo tras el fallo', 25000);
          await tap(btn(page, 'Comprobar que quedó claro'));
        }
        await tap(optionWith(page, s.ok));
        await tap(btn(page, 'Responder'));
        await waitVisible(btn(page, 'Siguiente'), 'Siguiente tras la comprobación');
        await tap(btn(page, 'Siguiente'));
      }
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
      await answerQuestion(page, 'La carga del polvo atrae el polvo hacia la pieza.');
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
      await waitVisible(next.getByText(/repasos? vencidos?/), 'repasos vencidos el día siguiente', 20000);
      await tap(btn(next, 'Sesión de hoy'));
      await waitVisible(next.getByText(/Sesión de hoy|Hoy|Empezar:/).first(), 'plan de hoy', 20000);
      await dump(next, 'sesión de hoy');
      await tap(next.getByRole('button', { name: /^Empezar: / }).first());
      const antes = (await callsOf(url))['/api/evaluate'] || 0;
      const caja = next.locator('textarea:not([disabled])').first();
      const opcion = next.locator('button:not([disabled])', { hasText: /^[a-c]\) / }).first();
      await waitVisible(caja.or(opcion), 'pregunta del repaso', 25000);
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
