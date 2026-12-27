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

// Sonda: pulsación que comprueba que la app responde (p. ej. navegar durante la espera). No es un toque del usuario.
async function sonda(locator) {
  await locator.click();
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
  await tap(btn(page, 'Responder'));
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
  await tap(btn(page, 'Responder'));
  await waitVisible(page.getByText(/Analizando|Preparando|Corrigiendo/).first(), 'aviso de lo que prepara el modelo', 1500);
  assert.equal(await mensajesDeEspera(page), 1, 'durante la espera debe verse un solo mensaje (D6)');
  assert.ok(await btn(page, 'Responder').isDisabled(), 'el botón tocado debe quedar deshabilitado mientras se espera');
  assert.equal(await page.locator('textarea').first().inputValue(), text, 'repintar durante la espera no debe borrar lo escrito');
  await shot(page, '9_espera_respuesta');
  await fetch(url + '__control?reset=1');
  await waitVisible(btn(page, 'Continuar').or(btn(page, 'Siguiente')), 'resultado de la respuesta tras la espera', 25000);
}

// Lote 1b, R2/D3/D4: tras responder no quedan «Elegiste», «Piensa en voz alta», botones apagados ni el resultado repetido;
// la actividad está en la pantalla de estudio (sin barra de pestañas) y «⋯» trae «Salir a Hoy» y «Esto está mal».
async function revisarRespuesta(page, what) {
  const hojas = await visibleLeaves(page);
  assert.ok(!hojas.some(t => /^Elegiste:/.test(t)), what + ': sigue «Elegiste: …» tras responder. Textos visibles: ' + hojas.join(' | '));
  assert.ok(!hojas.some(t => /Piensa en voz alta/.test(t)), what + ': «Piensa en voz alta» sigue visible tras responder');
  assert.ok(!hojas.some(t => /^Correcto \(|^No es correcto: la respuesta es/.test(t)), what + ': el resultado repite el título');
  // Las opciones quedan bloqueadas con su marca (es el resultado); lo apagado son los botones de acción.
  const apagados = await page.evaluate(() => [...document.querySelectorAll('button:disabled')].filter(b => b.getClientRects().length && !b.classList.contains('option-card')).map(b => b.textContent.trim()));
  assert.deepEqual(apagados, [], what + ': botones apagados visibles tras responder: ' + apagados.join(' | '));
  assert.equal(await page.locator('nav.app-tabs').count(), 0, what + ': durante el estudio no debe verse la barra de pestañas');
  assert.equal(await page.locator('.study-menu').count(), 1, what + ': falta el menú «⋯» de estudio');
  await page.locator('.study-menu > summary').click();
  const menu = await page.locator('.study-menu').textContent();
  assert.ok(menu.includes('Salir a Hoy') && menu.includes('Esto está mal'), what + ': «⋯» sin «Salir a Hoy» o «Esto está mal»');
  await page.locator('.study-menu > summary').click();
}
// Jerga interna fuera de la pantalla (D8, R3): nada de «Problema padre», «laguna», «episodio», «error_hunt».
async function sinJerga(page, what) {
  const malas = (await visibleLeaves(page)).filter(t => /Problema padre|[Ll]aguna|[Ee]pisodio|Demora no verificable|memoria durable|error_hunt/.test(t));
  assert.deepEqual(malas, [], what + ': jerga visible');
}
// Número de mensajes de espera visibles («un solo mensaje», D6).
async function mensajesDeEspera(page) {
  return (await visibleLeaves(page)).filter(t => /^(Analizando|Preparando|Corrigiendo)/.test(t)).length;
}

async function page_wait(page) { await page.waitForTimeout(2500); }
// Práctica de estudio de Más (lote 1b2): una actividad completa con la pantalla de estudio (sin barra, «⋯» con salidas).
async function practicaDe(page, url, nombre, fin, nombreCaptura) {
  if (await page.locator('nav.app-tabs').count() === 0) { await tap(page.locator('.study-menu > summary')); await tap(btn(page, 'Salir a Hoy')); }
  await goTab(page, 'Más');
  await tap(btn(page, nombre));
  const estudio = page.locator('.study-menu > summary');
  await waitVisible(estudio, nombre + ': pantalla de estudio', 25000);
  assert.equal(await page.locator('nav.app-tabs').count(), 0, nombre + ': durante la práctica no debe verse la barra de pestañas');
  await waitVisible(page.getByText(fin).or(page.locator('button:not([disabled])', { hasText: /^[a-c]\) / })).or(page.locator('textarea:not([disabled])')).or(page.locator('input:not([disabled])')), nombre + ': primera actividad (aviso: ' + (await page.textContent('#status')) + ')', 25000);
  await sinJerga(page, nombre);
  // Lote 2 (pulido 4 y 7): la cabecera de la práctica es una línea (la meta se recorta) y el texto gris explicativo
  // es de una línea; lo demás va en «⋯».
  const cabecera = await page.evaluate(() => {
    const k = document.querySelector('.study-panel .activity-kicker');
    const gris = [...document.querySelectorAll('.study-panel small')].filter(e => e.getClientRects().length && !e.closest('details')).map(e => e.textContent.trim());
    return { alto: k ? k.getBoundingClientRect().height : 0, gris };
  });
  assert.ok(cabecera.alto > 0 && cabecera.alto <= 26, nombre + ': la cabecera ocupa más de una línea (' + Math.round(cabecera.alto) + ' px)');
  // Lote 2d 3: el «⋯» de una práctica describe la práctica: «Salir de la práctica», no «Dejar este tema».
  await tap(page.locator('.study-menu > summary'));
  assert.equal(await btn(page, 'Salir de la práctica').count(), 1, nombre + ': el «⋯» de una práctica debe ofrecer «Salir de la práctica»');
  assert.equal(await btn(page, 'Dejar este tema por ahora').count(), 0, nombre + ': una práctica no debe ofrecer «Dejar este tema por ahora»');
  await tap(page.locator('.study-menu > summary'));
  assert.deepEqual(cabecera.gris.filter(t => t.length > 60), [], nombre + ': texto gris explicativo de más de una línea fuera de «⋯»');
  let primera = true;
  for (let k = 0; k < 14; k++) {
    if (await page.getByText(fin).count()) break;
    // «Encuentra el error»: después de señalar el paso, se escribe cómo quedaría corregido.
    if (await btn(page, 'Comprobar mi corrección').count() && await btn(page, 'Comprobar mi corrección').first().isEnabled()) {
      await page.locator('textarea:visible:not([disabled])').first().fill('bien: antes de aplicar el polvo se revisa la conexión a tierra.');
      await tap(btn(page, 'Comprobar mi corrección'));
      await waitVisible(btn(page, 'Siguiente').or(btn(page, 'Continuar')).or(page.getByText(fin)), nombre + ': resultado de la corrección', 25000);
      continue;
    }
    if (await btn(page, 'Siguiente').count() && await btn(page, 'Siguiente').first().isVisible()) { await tap(btn(page, 'Siguiente').first()); continue; }
    if (await btn(page, 'Continuar').count() && await btn(page, 'Continuar').first().isVisible()) { await tap(btn(page, 'Continuar').first()); continue; }
    const opcion = page.locator('button.option-card:not([disabled])').first();
    if (await opcion.count()) {
      await tap(opcion);
      await tap(btn(page, 'Responder'));
      await waitVisible(btn(page, 'Siguiente').or(btn(page, 'Continuar')).or(btn(page, 'Comprobar mi corrección')).or(page.getByText(fin)), nombre + ': resultado de la opción', 25000);
      if (primera) { await revisarRespuesta(page, nombre); await shot(page, nombreCaptura); primera = false; }
      continue;
    }
    const campos = page.locator('input:not([disabled])');
    if (await campos.count()) {
      // Cálculo: resultado (primer campo) y unidad (segundo campo).
      await tap(campos.nth(0));
      await campos.nth(0).fill('10');
      await campos.nth(1).fill('min');
      if (nombreCaptura) await shot(page, nombreCaptura);
      await tap(btn(page, 'Comprobar'));
      await waitVisible(btn(page, 'Siguiente').or(btn(page, 'Continuar')).or(page.getByText(fin)), nombre + ': resultado del cálculo (aviso: ' + (await page.textContent('#status')) + ')', 25000);
      continue;
    }
    const caja = page.locator('textarea:not([disabled])').first();
    if (await caja.count()) {
      await dump(page, 'caja de ' + nombre);
      // fill espera a que la caja sea editable sin exigir estabilidad de animación (un clic podía fallar al re-renderizarse).
      if (current) current.taps += 1;
      await caja.waitFor({ state: 'visible', timeout: 25000 });
      await caja.fill('Bien: el desengrase quita el aceite y el polvo antes del fosfatado, por eso la capa se fija.');
      if (nombreCaptura) await shot(page, nombreCaptura);
      await tap(btn(page, 'Responder').or(btn(page, 'Enviar a Beto')).first());
      // Cada envío vuelve a pintar la caja (vacía) cuando el turno ya está procesado; así no se escribe sobre una caja que va a cambiar.
      await page.waitForFunction(() => { const t = document.querySelector('textarea'); return !t || t.value === ''; }, null, { timeout: 25000 }).catch(() => {});
      await waitVisible(btn(page, 'Siguiente').or(btn(page, 'Continuar')).or(page.getByText(fin)).or(btn(page, 'Enviar a Beto')).or(btn(page, 'Responder')), nombre + ': resultado de la respuesta escrita', 25000);
      continue;
    }
    await page.waitForTimeout(300);
  }
  await waitVisible(page.getByText(fin), nombre + ': fin de la práctica', 25000);
  await sinJerga(page, nombre + ' (fin)');
  // Se cierra con su propia salida («Volver al mapa»): así la práctica deja de bloquear las demás.
  await tap(btn(page, 'Volver al mapa'));
  await waitVisible(btn(page, 'Más').or(page.getByText(/Tu camino|Hoy/)).or(page.locator('nav.app-tabs')), nombre + ': vuelta a Hoy', 15000).catch(() => {});
  return page;
}

// R1: «Esto está mal» en «⋯» envía el tipo de la actividad abierta (pregunta o diagnóstico) con su texto, y tras enviar
// la actividad cambia como indica su flujo (el reporte de una pregunta de lección regenera la lección).
async function reportarDesdeMenu(page, url, tipoEsperado) {
  await tap(page.locator('.study-menu > summary'));
  await tap(page.getByRole('button', { name: 'Esto está mal', exact: true }));
  const pedido = page.waitForRequest(r => r.url().includes('/api/content/report') && r.method() === 'POST', { timeout: 15000 });
  await tap(page.locator('.study-menu textarea').first());
  await page.locator('.study-menu textarea').first().fill('Revisar: no se entiende el porqué.');
  await tap(page.getByRole('button', { name: 'Enviar reporte', exact: true }));
  const cuerpo = JSON.parse((await pedido).postData() || '{}');
  assert.equal(cuerpo.kind, tipoEsperado, 'el reporte debe enviar kind «' + tipoEsperado + '» y no «' + cuerpo.kind + '»');
  assert.ok(String(cuerpo.excerpt || '').length > 10, 'el reporte debe llevar el texto de la actividad');
  // Tras enviar, la actividad reportada se cambia por otra (en el diagnóstico, otra pregunta); la pantalla sigue viva.
  await waitVisible(btn(page, 'Responder').or(btn(page, 'Siguiente')).or(page.getByText(/Reporte guardado/)), 'la actividad sigue tras el reporte', 15000);
  if (await page.locator('.study-menu[open]').count()) await tap(page.locator('.study-menu > summary'));
}

// R6: al repintar la misma actividad se conservan la opción elegida, el razonamiento y la confianza (y la vista no se mueve).
async function borradorConservado(page) {
  await tap(page.locator('button.option-card:not([disabled])').first());
  await page.locator('details.think-aloud > summary').first().click();
  const razon = page.locator('details.think-aloud textarea').first();
  await tap(razon);
  await razon.fill('Pienso que el desengrase quita el aceite antes de pintar.');
  await page.locator('details.think-aloud select').first().selectOption('70');
  const antes = await page.evaluate(() => window.scrollY);
  await page.evaluate(() => render());
  await page.waitForTimeout(300);
  assert.equal(await page.locator('button.option-card.is-selected').count(), 1, 'al repintar se pierde la opción elegida');
  assert.equal(await page.locator('details.think-aloud textarea').first().inputValue(), 'Pienso que el desengrase quita el aceite antes de pintar.', 'al repintar se pierde el razonamiento');
  assert.equal(await page.locator('details.think-aloud select').first().inputValue(), '70', 'al repintar se pierde la confianza');
  assert.ok(await page.locator('details.think-aloud[open]').count(), 'al repintar se cierra el razonamiento que ya tenía texto');
  assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - antes) <= 2, 'al repintar la vista se mueve');
}

// Lote 2 (reparación corta): recorre la enseñanza directa (necesidades, pasos, ejemplo y su comprobación local) hasta «Volver a la pregunta».
async function recorrerEnseñanzaDirecta(page) {
  for (let k = 0; k < 16; k++) {
    if (await btn(page, 'Seguir con el tema').count()) { await tap(btn(page, 'Seguir con el tema')); return; }
    if (await btn(page, 'Empezar').count()) { await tap(btn(page, 'Empezar').first()); continue; }
    if (await btn(page, 'Siguiente').count()) { await tap(btn(page, 'Siguiente').first()); continue; }
    const opcion = page.locator('button.option-card:not([disabled])').first();
    if (await opcion.count()) {
      await tap(opcion);
      await tap(btn(page, 'Responder'));
      await waitVisible(btn(page, 'Seguir con el tema').or(btn(page, 'Siguiente')), 'resultado de la comprobación directa', 25000);
      continue;
    }
    await page.waitForTimeout(300);
  }
  const visibles = await page.evaluate(() => [...document.querySelectorAll('button,h3,p')].filter(b => b.getClientRects().length).map(b => (b.disabled ? '[off] ' : '') + b.textContent.trim().slice(0, 50)).join(' | '));
  throw new Error('la enseñanza directa no llegó a «Seguir con el tema». Visible: ' + visibles);
}
// Responde la actividad visible: escribe el texto y pulsa el botón de envío indicado.
async function answerRepairStep(page, sendName, text) {
  const box = page.locator('textarea:not([disabled])').first();
  await waitVisible(box, 'caja de respuesta de la actividad', 25000);
  await tap(box);
  await box.fill(text);
  await waitVisible(btn(page, sendName), 'botón «' + sendName + '» de la actividad de reparación', 5000);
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

// Lote 2 (pulido 1): el título de la tarjeta de estudio tiene el mismo margen superior que el resto de la tarjeta.
async function margenTarjeta(page, what) {
  const m = await page.evaluate(() => {
    const panel = document.querySelector('.study-panel');
    if (!panel) return null;
    const r = panel.getBoundingClientRect();
    const first = [...panel.querySelectorAll('h3,p,small,.activity-kicker')].find(e => e.getClientRects().length && !e.closest('.study-menu') && !e.closest('details'));
    return first ? { top: first.getBoundingClientRect().top - r.top, pad: parseFloat(getComputedStyle(panel).paddingTop), txt: first.textContent.trim().slice(0, 40) } : null;
  });
  assert.ok(m, what + ': no hay título en la tarjeta de estudio');
  assert.ok(m.top >= 12 && m.pad >= 12, what + ': el título está pegado al borde superior de la tarjeta (' + Math.round(m.top) + ' px, «' + m.txt + '»)');
}

// Medidas de «Hoy» (inicio de la meta): altura en pantallas, botones visibles y dónde acaba el botón principal.
async function hoyMetrics(page) {
  return page.evaluate(() => {
    const vis = [...document.querySelectorAll('button')].filter(b => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden');
    const main = vis.find(b => /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas|Hacer el diagnóstico \(recomendado\) · unos 5 minutos)$/.test(b.textContent.trim()));
    const aviso = [...document.querySelectorAll('small,p')].find(e => e.getClientRects().length && e.textContent.includes('Usa ejemplos no confidenciales'));
    const tabs = document.querySelector('nav.app-tabs');
    const tabsRect = tabs ? tabs.getBoundingClientRect() : null;
    const lema = [...document.querySelectorAll('p')].some(e => e.getClientRects().length && e.textContent.includes('Aprende una habilidad real'));
    return {
      height: document.documentElement.scrollHeight / 844,
      buttons: vis.length,
      mainBottom: main ? main.getBoundingClientRect().bottom : null,
      texts: vis.map(b => b.textContent.trim()),
      lema,
      menu: vis.some(b => b.textContent.trim() === 'Menú'),
      avisoTop: aviso ? aviso.getBoundingClientRect().top : null,
      tabsFijas: Boolean(tabsRect && getComputedStyle(tabs).position === 'fixed' && Math.round(tabsRect.bottom) <= 844),
      // D9: ningún botón visible de Hoy se sale del ancho ni se corta por dentro (texto más alto que el botón).
      cortados: vis.filter(b => { const r = b.getBoundingClientRect(); return r.left < -0.5 || r.right > window.innerWidth + 0.5 || b.scrollHeight > b.clientHeight + 2 || b.scrollWidth > b.clientWidth + 2; }).map(b => b.textContent.trim().slice(0, 40)),
    };
  });
}

// Veredicto de una opción: el resultado va en el lugar de «Responder», con símbolo y color, y «Siguiente» a la vista.
async function verdictCheck(page, cls, what) {
  const v = page.locator('.verdict.' + cls).first();
  await waitVisible(v, 'veredicto ' + cls + ' (' + what + ')', 5000);
  // D7: el color y el símbolo de la opción cambian en 250 ms o menos (y no hay transición si se pide movimiento reducido).
  const dur = await page.evaluate(() => {
    const e = document.querySelector('.option-card.is-right, .option-card.is-wrong, .option-card.is-answer');
    if (!e) return null;
    return Math.max(...getComputedStyle(e).transitionDuration.split(',').map(x => parseFloat(x) * (x.trim().endsWith('ms') ? 1 : 1000)));
  });
  if (dur !== null) assert.ok(dur <= 250, what + ': la transición del color dura ' + dur + ' ms (máximo 250)');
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

// Lote 1b (D2): la barra inferior fija tiene las tres pestañas y no hay botón «Menú».
async function goTab(page, name) {
  await tap(page.locator('nav.app-tabs').getByRole('button', { name, exact: true }));
}

// Pestañas de la barra inferior: exactamente Hoy · Mi camino · Más.
async function navTabs(page) {
  return page.$$eval('nav.app-tabs button', bs => bs.map(b => b.textContent.trim()));
}
// Texto visible de las hojas (elementos sin hijos): base de las comprobaciones de «un solo mensaje» y de jerga.
// Un <details> cerrado oculta lo que no es su <summary> (aunque Chrome deje rectángulo en el DOM).
async function visibleLeaves(page) {
  return page.evaluate(() => {
    const oculto = e => { for (let d = e.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) { const s = d.querySelector(':scope > summary'); if (!d.open && !(s && s.contains(e))) return true; } return false; };
    return [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !oculto(e)).map(e => e.textContent.trim()).filter(Boolean);
  });
}
// Elementos de un <details> cerrado no son visibles; un «Esto está mal» dentro de «⋯» tampoco cuenta.
const DIAG_BUTTON = 'Hacer el diagnóstico (recomendado) · unos 5 minutos';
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
      await shot(page, '0_perfil_nuevo');
      const alto = await page.evaluate(() => document.documentElement.scrollHeight / 844);
      assert.ok(alto <= 1.0, 'el perfil nuevo mide ' + alto.toFixed(2) + ' pantallas (máximo 1)');
      assert.ok(!(await visibleLeaves(page)).some(t => t.includes('Aprende una habilidad real')), 'el lema solo va en la pantalla de crear perfil');
    });

    await stage('crear meta', url, page, async () => {
      await page.locator('select').first().selectOption({ index: 1 });
      await page.getByPlaceholder('Ej. Entender el tratamiento superficial').fill(GOAL);
      await tap(btn(page, 'Empezar ruta'));
      await waitVisible(btn(page, DIAG_BUTTON), DIAG_BUTTON, 60000);
    });

    // Lote 1b: el menú tiene tres entradas; «Hoy» cabe en una pantalla con el botón principal a la vista.
    await goTab(page, 'Hoy');
    await waitVisible(btn(page, DIAG_BUTTON), 'Hoy el primer día con el diagnóstico', 5000);
    assert.deepEqual(await navTabs(page), ['Hoy', 'Mi camino', 'Más'], 'el menú debe ser Hoy · Mi camino · Más');
    let hoy = await hoyMetrics(page);
    assert.deepEqual(hoy.cortados, [], 'D9: botones de Hoy cortados o fuera del ancho: ' + JSON.stringify(hoy.cortados));
    assert.equal(hoy.menu, false, 'no debe haber botón «Menú» (D2)');
    assert.equal(hoy.lema, false, 'el lema solo va en la pantalla de crear perfil (D1)');
    assert.ok(hoy.tabsFijas, 'la barra de pestañas debe estar fija abajo (D2)');
    assert.ok(hoy.avisoTop !== null && hoy.mainBottom !== null && hoy.avisoTop > hoy.mainBottom, 'el aviso de seguridad va al pie de Hoy (D1)');
    assert.ok(hoy.height <= 1.3, 'Hoy el primer día mide ' + hoy.height.toFixed(2) + ' pantallas (máximo 1,3)');
    assert.ok(hoy.buttons <= 8, 'Hoy tiene ' + hoy.buttons + ' botones visibles (máximo 8): ' + hoy.texts.join(' | '));
    assert.ok(hoy.mainBottom !== null && hoy.mainBottom <= VIEW.height, 'el botón principal de Hoy no cabe en la primera pantalla');
    assert.ok(!hoy.texts.some(t => /Ahora no|repasos? vencidos?|práctica de código/i.test(t)), 'Hoy no muestra avisos de repasos ni de código');
    await shot(page, '1_hoy_primer_dia');

    await stage('diagnóstico', url, page, async () => {
      await tap(btn(page, DIAG_BUTTON));
      await margenTarjeta(page, 'diagnóstico');
      await shot(page, '0b_diagnostico_pregunta');
      let revisado = false;
      let borrador = false;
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
        if (!borrador && await wrong.count()) { borrador = true; await borradorConservado(page); }
        if (await wrong.count()) {
          await tap(wrong.first());
          await tap(btn(page, 'Responder'));
          await waitVisible(btn(page, 'Siguiente'), 'resultado de la pregunta del diagnóstico');
          await contada();
          if (!revisado) { revisado = true; await revisarRespuesta(page, 'diagnóstico'); }
          continue;
        }
        if (await correct.count()) {
          await tap(correct.first());
          await tap(btn(page, 'Responder'));
          await waitVisible(btn(page, 'Siguiente'), 'resultado de la pregunta del diagnóstico');
          await contada();
          continue;
        }
        if (await open.count() && await btn(page, 'Enviar mi respuesta').count()) {
          // Mientras el servidor califica, la caja está deshabilitada: se espera, no se toca.
          if (!(await open.isEnabled())) { await page.waitForTimeout(300); continue; }
          await tap(open);
          await open.fill('Creo que la idea central es que la carga del polvo y la tierra de la pieza hacen que se adhiera bien.');
          await tap(btn(page, 'Enviar mi respuesta'));
          await waitVisible(btn(page, 'Siguiente'), 'resultado de la pregunta abierta del diagnóstico');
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
      assert.equal(await page.locator('nav.app-nav').count() + await page.locator('nav.app-tabs').count(), 0, 'durante el estudio no debe verse el menú de navegación');
      assert.equal(await page.locator('.context-strip').count(), 0, 'durante el estudio no debe verse la tarjeta de meta y perfil');
      await shot(page, '8_espera_modelo');
      await sonda(page.locator('.study-menu > summary'));
      const menuTexts = await page.locator('.study-menu').textContent();
      // «Esto está mal» aparece con la primera actividad (no hay contenido que reportar mientras se prepara).
      for (const t of ['Dejar este tema por ahora', 'Por qué esta actividad', 'Salir a Hoy']) assert.ok(menuTexts.includes(t), 'el menú de estudio no tiene «' + t + '»');
      await sonda(btn(page, 'Salir a Hoy'));
      await waitVisible(btn(page, 'Continuar'), 'Hoy durante la espera', 1500);
      await sonda(page.locator('nav.app-tabs').getByRole('button', { name: 'Más', exact: true }));
      await waitVisible(btn(page, 'Aprendizaje'), 'Más abierto durante la espera', 1500);
      await sonda(btn(page, 'Aprendizaje'));
      await waitVisible(page.getByText(/Historial auditable/), 'Aprendizaje abierto durante la espera', 1500);
      await sonda(page.locator('nav.app-tabs').getByRole('button', { name: 'Más', exact: true }));
      await sonda(btn(page, 'Metas'));
      await sonda(btn(page, GOAL));
      await waitVisible(btn(page, 'Continuar'), 'pantalla de la meta durante la espera', 1500);
      await page.waitForFunction(() => { const st = document.getElementById('status'); return Boolean(st && st.className === 'err' && st.textContent.trim()); }, null, { timeout: 15000 })
        .catch(() => { throw new Error('el fallo de la microlección no se mostró en el estado de la página'); });
      await page.waitForTimeout(500);
      const pedidos = lessonRequests - pedidosAntes;
      assert.equal(pedidos, 1, '/api/lesson se pidió ' + pedidos + ' veces tras el fallo (se espera 1)');
      await fetch(url + '__control?reset=1');
      await tap(btn(page, 'Continuar'));
      const empezar = page.locator('button', { hasText: /^Empezar por/ });
      await waitVisible(page.getByText(/paso 1 de \d/).or(empezar), 'Paso 1 de la lección por pasos o Empezar por', 25000).catch(async e => {
        const visibles = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()).join(' | '));
        const llamadas = JSON.stringify(await callsOf(url));
        throw new Error(e.message + '\nBotones visibles: ' + visibles + '\nLlamadas al modelo simulado: ' + llamadas);
      });
      if (await empezar.count()) await tap(empezar.first());
      await waitVisible(page.getByText(/paso 1 de \d/), 'Paso 1 de la lección por pasos', 25000).catch(async e => {
        const visibles = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()).join(' | '));
        const llamadas = JSON.stringify(await callsOf(url));
        throw new Error(e.message + '\nBotones visibles: ' + visibles + '\nLlamadas al modelo simulado: ' + llamadas);
      });
      const calls = await callsOf(url);
      assert.ok((calls['/api/lesson/steps'] || 0) >= 1, 'la lección abrió sin llamar a /api/lesson/steps: ' + JSON.stringify(calls));
    });

    // Lote 2 (pulido 6): en la primera lección el usuario toca 3 veces (abrir, reintentar tras el fallo, empezar); el resto son sondas.
    assert.ok(stages.at(-1).taps <= 3, 'primera lección: el usuario toca ' + stages.at(-1).taps + ' veces (máximo 3)');

    await stage('pasos', url, page, async () => {
      const steps = [
        { predict: 'Creo que queda aceite de corte en la pieza', ok: 'Aceites, grasas y polvo que quedan', fail: null },
        { predict: 'Si el agua forma gotas, aún hay aceite', ok: 'El agua forma gotas o cintas', fail: 'La pieza queda brillante' },
        { predict: 'Depende de la ficha del proceso', ok: 'La concentración y el tiempo', fail: null },
      ];
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        await waitVisible(page.getByText(new RegExp('paso ' + (i + 1) + ' de ')), 'Paso ' + (i + 1));
        if (i === 0) await reportarDesdeMenu(page, url, 'lesson');
        if (i === 0) assert.ok(await page.locator('.ai-mark', { hasText: 'IA' }).count() >= 1, 'pulido 5: la marca «IA» debe verse en el paso 1 (contenido generado)');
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
        if (i === 0) {
          const hojas = await visibleLeaves(page);
          assert.ok(hojas.some(t => /· Aprender · paso 1 de \d$/.test(t)), 'falta la línea «tema · Aprender · paso 1 de N» (D5)');
          const sobran = hojas.filter(t => /^(Actividad principal|Ahora: |Paso \d de \d$|Generado por el modelo)/.test(t));
          const donde = sobran.length ? await page.evaluate(() => [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && /Generado por el modelo/.test(e.textContent)).map(e => e.outerHTML.slice(0, 160) + ' display=' + getComputedStyle(e).display + ' abierto=' + String(document.querySelectorAll('.study-menu')[0]?.open) + ' menus=' + document.querySelectorAll('.study-menu').length)) : [];
          assert.deepEqual(sobran, [], 'sobran «Actividad principal», «Ahora:», «Paso N de N» o «Generado por el modelo» fuera de «⋯» (D5): ' + donde.join(' || '));
        }
        if (i === 0) assert.ok(await page.locator('details.think-aloud').count() >= 1, '«Piensa en voz alta» y la seguridad van plegados en un <details>');
        if (i === 0) {
          // R8: la seguridad es un <details> cerrado; solo se ve su resumen y no las opciones del selector.
          const vistas = await visibleLeaves(page);
          assert.ok(!vistas.some(t => t.includes('moneda al aire') || t.includes('casi adivinando')), 'R8: las opciones de seguridad no se ven con el desplegable cerrado');
          assert.ok(vistas.filter(t => t.includes('¿Qué tan seguro estás')).every(t => /^(Piensa en voz alta · )?¿Qué tan seguro estás\?$/.test(t)), 'R8: solo se ven los resumen plegados de la seguridad: ' + JSON.stringify(vistas.filter(t => t.includes('seguro'))));
        }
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

    // Lote 2b3 1: al terminar la lección por pasos el bloque de aprendizaje de hoy queda hecho y el primer día
    // cierra en su pantalla de cierre (no en Hoy). «Seguir otros 5 minutos» abre la ronda 2 con el mismo tema.
    await stage('cierre del primer día', url, page, async () => {
      // Lote 2b5 1: «Ahora lo intento» NO cierra el día; abre la pregunta. El cierre llega tras responderla.
      await tap(btn(page, 'Ahora lo intento'));
      await waitVisible(page.locator('textarea:not([disabled])').first(), 'pregunta visible tras «Ahora lo intento»', 20000);
      assert.equal(await page.getByText('Listo por hoy ✓', { exact: true }).count(), 0, '«Ahora lo intento» no debe cerrar el día antes de la primera respuesta');
      await answerQuestion(page, 'bien: el desengrase quita el aceite y el polvo antes del fosfatado.');
      await tap(btn(page, 'Continuar'));
      const cierre = page.getByText('Listo por hoy ✓', { exact: true });
      await waitVisible(cierre, 'cierre del primer día: «Listo por hoy ✓» tras la primera respuesta', 15000);
      assert.ok(await page.getByText(/Lo que ya puedes hacer|Vas avanzando en|Hoy trabajaste en/).count() >= 1, 'el cierre del primer día no dice qué se trabajó');
      assert.equal(await page.locator('nav.app-tabs').count(), 0, 'el cierre del primer día no debe mostrar la barra de pestañas');
      // Lote 2b5 2: sin línea horizontal vacía sobre el cierre y «Otra hora» en una sola línea.
      await waitVisible(btn(page, 'Otra hora'), 'botón «Otra hora» del cierre', 15000);
      assert.equal(await page.locator('.session-close').evaluate(e => getComputedStyle(e).borderTopWidth), '0px', 'el cierre tiene una línea horizontal vacía encima');
      const otraHora = await btn(page, 'Otra hora').boundingBox();
      assert.ok(otraHora && otraHora.height < 60, '«Otra hora» ocupa más de una línea: alto ' + (otraHora && otraHora.height));
      // Lote 2b6 (2b5 2): con el tope de dos logros y su línea «y N más», «Terminar» queda visible sin desplazarse
      // en 390×844 SIN contar la franja del simulador (la barra amarilla no existe en la app: se resta su alto).
      // Medida de maquetación sobre el mismo DOM, con textos largos; al terminar se devuelve todo como estaba.
      const medir = pauta => page.evaluate(pauta => {
        const s = document.querySelector('.session-close');
        const reales = [...s.children].filter(e => e.classList.contains('close-group') || /^y \d+ más$/.test(e.textContent.trim()));
        reales.forEach(e => e.style.display = 'none');
        const grupo = (prueba, textos) => {
          const g = document.createElement('div'); g.className = 'close-group medida';
          const h = document.createElement('p'); h.textContent = prueba === 'sin ayuda' ? 'Lo que ya puedes hacer:' : 'Vas avanzando en:'; g.append(h);
          for (const t of textos) { const e = document.createElement('p'); e.className = 'close-item'; e.textContent = '✓ ' + t + ' · ' + prueba; g.append(e); }
          const pr = document.createElement('p'); pr.className = 'close-proof'; pr.textContent = prueba === 'sin ayuda' ? 'Lo resolviste sin ayuda una vez; falta confirmarlo otro día.' : 'Lo resolviste con apoyo; falta confirmarlo otro día.';
          g.append(pr); return g;
        };
        const texto = ['Medir y corregir el espesor durante la producción', 'Explicar cómo la carga electrostática hace que el polvo se adhiera a la pieza'];
        const medidos = pauta === 'sin ayuda' ? [grupo('sin ayuda', texto)] : [grupo('sin ayuda', [texto[0]]), grupo('con apoyo', [texto[1]])];
        const mas = document.createElement('p'); mas.className = 'medida'; mas.textContent = 'y 7 más'; medidos.push(mas);
        const ancla = s.querySelector('.close-actions');
        medidos.forEach(e => s.insertBefore(e, ancla));
        const terminar = [...s.querySelectorAll('button')].find(b => b.textContent.trim() === 'Terminar');
        window.scrollTo(0, 0); // «sin desplazarse»: lo que se ve al llegar, no la posición en la página
        const abajo = terminar.getBoundingClientRect().bottom;
        medidos.forEach(e => e.remove()); reales.forEach(e => e.style.display = '');
        return abajo;
      }, pauta);
      const abajoSinAyuda = await medir('sin ayuda'), abajoMixto = await medir('mixto');
      // Safari en iPhone resta sus barras: con 664 px de alto también debe verse (se cuenta la franja del simulador, que la app no tiene).
      await page.setViewportSize({ width: VIEW.width, height: 664 });
      const abajoSafari = await medir('mixto');
      await page.setViewportSize(VIEW);
      assert.ok(abajoSafari <= 664, '«Terminar» no se ve con las barras de Safari: acaba a ' + Math.round(abajoSafari) + ' px de 664');
      const peor = Math.max(abajoSinAyuda, abajoMixto);
      console.log('medida cierre: «Terminar» acaba a ' + Math.round(abajoSinAyuda) + ' px (sin ayuda), ' + Math.round(abajoMixto) + ' px (mixto); pantalla 844');
      assert.ok(peor <= VIEW.height, '«Terminar» no queda visible en 390×844 con dos logros largos: acaba a ' + Math.round(peor) + ' px');
      await shot(page, '20_cierre_primer_dia');
      await tap(btn(page, 'Seguir otros 5 minutos'));
      await waitVisible(page.locator('textarea:not([disabled])').first(), 'ronda 2 del primer día tras «Seguir otros 5 minutos»', 20000);
    });

    await stage('primer fallo (enseñanza directa)', url, page, async () => {
      // Tras los pasos puede aparecer un ejemplo resuelto (según el historial); se salta y se sigue.
      // Ronda 2 (tras «Seguir otros 5 minutos»): la comprensión ya se acertó en el primer día, así que la primera
      // pregunta de la ronda es la guiada (Lote 2b5 1).
      await waitVisible(page.getByText('Si una pieza con aceite de corte pasa directo al fosfatado'), 'pregunta guiada de la ronda 2', 20000);
      // Fallo: respuesta incompleta (PARTIAL). Cualquier fallo abre una reparación del concepto.
      await answerWhileWaiting(page, url, 'El desengrase quita el aceite de la pieza.');
      await waitVisible(page.getByText(/falta una parte/), 'retroalimentación del fallo', 25000);
      // Se cuenta desde antes de abrirla: preparar una explicación son dos llamadas (crearla y verificarla), ni una más.
      const directAntes = (await callsOf(url))['/api/teach/direct'] || 0;
      await tap(btn(page, 'Continuar'));
      // Lote 2 (reparación corta): el primer fallo de la idea abre una explicación directa con una comprobación local,
      // no la reparación completa (ni /api/context/create).
      await waitVisible(btn(page, 'Empezar'), 'explicación lista tras el primer fallo', 25000);
      await waitVisible(page.getByText('Vamos a construirlo'), 'enseñanza directa tras el primer fallo', 25000);
      await shot(page, '15_fallo_explicacion');
      assert.equal((await callsOf(url))['/api/context/create'] || 0, 0, 'el primer fallo abrió la reparación completa');
      assert.equal(((await callsOf(url))['/api/teach/direct'] || 0) - directAntes, 2, 'el primer fallo debe preparar una sola explicación (crear y verificar)');
      await recorrerEnseñanzaDirecta(page);
      // Lote 2b (1): tras la explicación corta y su comprobación no vuelve la pregunta fallada; sigue la etapa guiada.
      await waitVisible(page.getByText('Un lote sale con huecos en la pintura'), 'etapa por tu cuenta tras la explicación corta', 25000);
      assert.equal(await page.getByText('Si una pieza con aceite de corte pasa directo al fosfatado').count(), 0, 'la pregunta fallada volvió igual tras la explicación corta');
      assert.equal(await page.getByText('¿Para qué sirve el desengrase alcalino antes del fosfatado?').count(), 0, 'la comprensión acertada volvió tras la explicación corta');
      await shot(page, '17_tras_explicacion_siguiente_etapa');
    });

    await stage('fallo en la etapa guiada y siguiente etapa', url, page, async () => {
      // Lote 2b2 D: el segundo fallo de la misma idea en la visita (aquí en la etapa guiada) ofrece trabajarla a fondo
      // o seguir y volver otro día; no abre otra explicación corta.
      await waitVisible(page.getByText('Un lote sale con huecos en la pintura'), 'pregunta por tu cuenta', 25000);
      await answerWhileWaiting(page, url, 'El desengrase quita el aceite de la pieza.');
      await waitVisible(page.getByText(/falta una parte/), 'retroalimentación del segundo fallo', 25000);
      await tap(btn(page, 'Continuar'));
      await waitVisible(btn(page, 'Trabajarlo a fondo (unos 5 minutos)'), 'oferta de trabajarlo a fondo tras el segundo fallo', 25000);
      assert.equal(await page.getByText('Vamos a construirlo').count(), 0, 'el segundo fallo abrió otra explicación corta');
      assert.equal(await btn(page, 'Seguir y volver otro día').count(), 1, 'la oferta no ofrece seguir y volver otro día');
      await shot(page, '16_segundo_fallo_oferta');
      // Se elige trabajarlo a fondo: abre la reparación completa del tema y la sesión sigue desde ahí.
      await tap(btn(page, 'Trabajarlo a fondo (unos 5 minutos)'));
      await page.waitForTimeout(800);
      // Reparación completa: se atiende mientras haya «Evaluar esta etapa» o una respuesta pendiente (acotado).
      for (let k = 0; k < 8; k++) {
        if (await btn(page, 'Evaluar esta etapa').count()) { await answerRepairStep(page, 'Evaluar esta etapa', 'Bien: el desengrase quita el aceite y el polvo antes del fosfatado.'); await page.waitForTimeout(800); continue; }
        break;
      }
    });

    await stage('acierto y fin del tema', url, page, async () => {
      // Acierto: se responde bien hasta el cierre del tema (comprobación, práctica con apoyo, independiente e integración).
      // Cada vuelta espera a un estado estable: caja habilitada, resultado por continuar o fin del tema.
      // La caja queda deshabilitada mientras el servidor califica; no se toma por el final.
      // Lote 2b3 1: el bloque de aprendizaje puede terminar en la última respuesta; entonces sale el cierre de sesión.
      const fin = page.getByText(/Terminamos las tres comprobaciones|Ideas clave de|Listo por hoy ✓/);
      const box = page.locator('textarea:not([disabled])').first();
      for (let k = 0; k < 20; k++) {
        await waitVisible(fin.or(btn(page, 'Continuar')).or(btn(page, 'Siguiente')).or(box), 'actividad, resultado o fin del tema', 25000);
        if (await fin.count()) break;
        if (await btn(page, 'Continuar').count()) { await tap(btn(page, 'Continuar').first()); continue; }
        if (await btn(page, 'Siguiente').count()) { await tap(btn(page, 'Siguiente').first()); continue; }
        await answerRepairStep(page, 'Responder', 'Bien: el desengrase quita el aceite y el polvo antes del fosfatado.');
        await waitVisible(btn(page, 'Continuar').or(btn(page, 'Siguiente')).or(fin), 'resultado de la actividad', 25000);
        if (k === 0) await shot(page, '7_escrita_acertada');
      }
      // Fin de la visita: el límite de comprobaciones por visita termina el tema de hoy; el repaso queda programado.
      await waitVisible(fin, 'fin del tema de esta visita o cierre de sesión', 25000);
      await dump(page, 'fin del tema');
    });

    // Lote 2b3 1: el tema de la ronda 2 termina con «Seguir» y el cierre dice lo que se acertó (con su prueba).
    await stage('cierre con aciertos', url, page, async () => {
      const cierre = page.getByText('Listo por hoy ✓', { exact: true });
      for (let k = 0; k < 6 && !(await cierre.count()); k++) {
        const sig = page.getByRole('button', { name: /^(Seguir|Continuar|Siguiente)$/ });
        if (await sig.count() && await sig.first().isVisible()) { await tap(sig.first()); await page.waitForTimeout(400); continue; }
        break;
      }
      await waitVisible(cierre, 'cierre con aciertos: «Listo por hoy ✓»', 15000);
      assert.ok(await page.getByText(/Lo que ya puedes hacer|Vas avanzando en/).count() >= 1, 'el cierre con aciertos no dice qué se acertó');
      await tap(btn(page, 'Terminar'));
      await waitVisible(page.getByText('Listo por hoy ✓'), 'Hoy con el día listo tras el cierre con aciertos', 15000);
    });

    // Día 1 (lote 2b2 E): la meta de respuestas es opcional y está apagada; Mi camino no muestra anillo ni contador.
    if (await page.locator('nav.app-tabs').count() === 0) { await tap(page.locator('.study-menu > summary')); await tap(btn(page, 'Salir a Hoy')); }
    await goTab(page, 'Mi camino');
    await waitVisible(page.getByText(/Cobertura del objetivo|Tu camino/).first(), 'Mi camino el día 1', 15000);
    assert.equal(await page.locator('.ring').count(), 0, 'Mi camino no debe mostrar el anillo de la meta de respuestas (apagada por defecto)');
    assert.equal(await page.getByText(/respuestas hoy/).count(), 0, 'Mi camino no debe mostrar el contador de respuestas (E)');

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
      assert.deepEqual(hoy.cortados, [], 'D9 (día 2): botones de Hoy cortados: ' + JSON.stringify(hoy.cortados));
      assert.ok(hoy.height <= 1.3, 'Hoy al día siguiente mide ' + hoy.height.toFixed(2) + ' pantallas (máximo 1,3)');
      assert.ok(hoy.buttons <= 8, 'Hoy al día siguiente tiene ' + hoy.buttons + ' botones (máximo 8)');
      assert.ok(hoy.mainBottom !== null && hoy.mainBottom <= VIEW.height, 'el botón principal no cabe en la primera pantalla');
      assert.ok(!hoy.texts.some(t => /repasos? vencidos?|Ahora no|Sesión de hoy/.test(t)), 'Hoy no muestra el aviso de repasos vencidos ni el botón antiguo');
      assert.equal(hoy.menu, false, 'Hoy al día siguiente no debe tener «Menú» (D2)');
      assert.equal(hoy.lema, false, 'Hoy al día siguiente no debe mostrar el lema (D1)');
      assert.ok(hoy.tabsFijas, 'Hoy al día siguiente: la barra de pestañas debe estar fija abajo');
      assert.ok(hoy.texts.includes('Tengo prisa'), 'Hoy debe ofrecer «Tengo prisa» (ver el spec 1b)');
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
        await caja.fill('Bien: el desengrase quita el aceite y el polvo antes del fosfatado.');
        await tap(btn(next, 'Responder'));
      } else {
        await tap(opcion);
        await tap(btn(next, 'Responder'));
      }
      await waitVisible(next.getByText(/Bien|Correcto|Todavía|Vas bien|Falta|falta/).first(), 'resultado del repaso', 25000);
      const despues = (await callsOf(url))['/api/evaluate'] || 0;
      assert.ok(despues > antes, 'el repaso no llamó a /api/evaluate (antes ' + antes + ', después ' + despues + ')');
      // Lote 2b2 A/B: la sesión de hoy avanza sola por sus bloques y termina en su cierre (no en Hoy).
      const cerrada = next.getByText('Listo por hoy ✓', { exact: true });
      for (let k = 0; k < 25 && !(await cerrada.count()); k++) {
        // Cada vuelta espera a que la pantalla se asiente; si una acción llega tarde (la actividad se re-pinta), se reintenta.
        await next.waitForTimeout(400);
        try {
          const sig = next.getByRole('button', { name: /^(Siguiente|Continuar|Seguir)$/ });
          if (await sig.count() && await sig.first().isVisible()) { await sig.first().click(); continue; }
          // Fin de la práctica de composición: «Volver al mapa» cierra el bloque del plan de hoy.
          if (await btn(next, 'Volver al mapa').count()) { await btn(next, 'Volver al mapa').click(); await next.waitForTimeout(600); continue; }
          // La opción correcta de la composición del simulador es la que aplica la tierra (el orden de las letras cambia).
          const op2 = next.locator('button:not([disabled])', { hasText: /^[a-c]\) Sin tierra/ }).or(next.locator('button:not([disabled])', { hasText: /^[a-c]\) / })).first();
          if (await op2.count() && await btn(next, 'Responder').count()) { await op2.click(); await btn(next, 'Responder').click(); await next.waitForTimeout(600); continue; }
          const caja2 = next.locator('textarea:not([disabled])').first();
          if (await caja2.count() && await btn(next, 'Responder').count()) {
            await caja2.fill('El desengrase quita el aceite antes del fosfatado.');
            await btn(next, 'Responder').click();
            await next.waitForTimeout(600);
            continue;
          }
          await next.locator('.study-menu > summary').click({ timeout: 3000 });
          await btn(next, 'Dejar este tema por ahora').click({ timeout: 3000 });
        } catch (e) { /* la pantalla cambió entre la comprobación y el clic: se vuelve a mirar */ }
      }
      await waitVisible(cerrada, 'Listo por hoy ✓ al terminar el plan', 25000);
      // Lote 2b4 5: captura 21 = cierre con al menos un acierto sin ayuda (día siguiente).
      assert.ok(await next.getByText(/sin ayuda$/).count() >= 1, 'el cierre con aciertos debe mostrar un logro sin ayuda');
      await shot(next, '21_cierre_con_aciertos');
      // Lote 2b2 C: «¿Cuándo?» en dos toques (hora) o el aviso ya configurado; luego Hoy dice que el día está listo.
      // Lote 2b6 (2b5 5): el toque de hora no se pierde aunque otra acción siga en curso. Se simula esa acción con una
      // tarea abierta de 600 ms (la misma guarda que usa la app); el toque debe guardar la hora sin repetirlo.
      const cuando = next.getByText('¿A qué hora vuelves?');
      await waitVisible(cuando, '¿A qué hora vuelves? en el cierre del día siguiente', 15000);
      await next.evaluate(() => { task('Acción en curso de prueba', () => new Promise(r => setTimeout(r, 600))); });
      await tap(btn(next, '20:00'));
      // Lote 2d 2: el aviso dice lo cierto: enlace nuevo → «Falta un paso»; ya configurado → «si ya lo añadiste».
      await waitVisible(next.getByText(/Falta un paso: añade el calendario|Recordatorio puesto a las 20:00 en tu calendario, si ya lo añadiste\./), 'hora del recordatorio: el toque no se perdió con otra acción en curso', 15000);
      assert.ok(await next.getByText(/Lo que ya puedes hacer|Hoy trabajaste en/).count() >= 1, 'el cierre no dice qué se trabajó');
      assert.equal(await next.locator('.study-menu').count(), 0, 'el cierre de sesión no muestra el menú de estudio');
      await tap(btn(next, 'Terminar'));
      await waitVisible(next.getByText('Listo por hoy ✓'), 'Hoy con el día listo tras el cierre', 15000);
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
      // Garantías (R5): «Retomar habilidad» está en Mi camino; la meta de respuestas (E) ya no aparece aquí.
      assert.ok(await next.getByRole('button', { name: /^Retomar habilidad: / }).count() >= 1, 'Mi camino no ofrece «Retomar habilidad»');
      assert.equal(await next.locator('.ring').count(), 0, 'Mi camino no debe mostrar el anillo de la meta (E)');
      // Lote 2 (pulido 3): el motivo de repaso va en llano y una sola vez; nada de «exposición registrada».
      const textoCamino = await visibleLeaves(next);
      assert.deepEqual(textoCamino.filter(t => /exposición registrada|últimas 24 horas/.test(t)), [], 'Mi camino muestra jerga de exposición');
      assert.ok(textoCamino.filter(t => /Toca repasarlo: la última vez fue hace/.test(t)).length <= 1, 'el motivo de repaso aparece más de una vez en Mi camino');
      await shot(next, '3_mi_camino');
      await goTab(next, 'Más');
      await waitVisible(btn(next, 'Aprendizaje'), 'Más', 20000);
      assert.ok(await next.getByRole('button', { name: 'Practicar opción + explicación', exact: true }).count() === 1, 'Más no ofrece «Practicar opción + explicación» (R5)');
      // Lote 2b2 E: la meta de respuestas queda en Preferencias, apagada para un perfil nuevo.
      await sonda(btn(next, 'Preferencias'));
      await waitVisible(next.getByText('Meta de respuestas (opcional)'), 'Preferencias con la meta opcional', 15000);
      assert.ok(await next.getByText('Apagada. Hoy y Mi camino no muestran contadores de respuestas.').count() === 1, 'la meta de respuestas debe estar apagada para un perfil nuevo');
      await goTab(next, 'Más');
      await waitVisible(btn(next, 'Aprendizaje'), 'Más tras Preferencias', 20000);
      for (const t of ['Aprendizaje', 'Preferencias', 'Fuentes', 'Caso práctico', 'Perfiles', 'Metas', 'Mis casos', 'Ver modelo del sistema']) {
        assert.ok(await next.getByRole('button', { name: t, exact: true }).count() + await next.getByRole('button', { name: new RegExp('^' + escapeRe(t)) }).count() > 0, 'Más no ofrece «' + t + '»');
      }
      await shot(next, '4b_mas');
      await dump(next, 'más al final');
    });

    // Prácticas de Más (lote 1b2, R2): mezclada, cazar el error, Beto y cálculo se recorren en 390×844 con la pantalla de estudio.
    await stage('práctica mezclada', url, next, async () => {
      await practicaDe(next, url, 'Práctica intercalada', /Práctica terminada/, '11_practica_mezclada');
    });
    await stage('cazar el error', url, next, async () => {
      await practicaDe(next, url, 'Encuentra el error', /Práctica terminada/, '12_cazar_error');
    });
    await stage('Beto', url, next, async () => {
      await practicaDe(next, url, 'Enséñale a Beto', /Beto lo entendió|Beto entendió una parte|Beto no quedó convencido/, '13_beto');
    });
    await stage('cálculo', url, next, async () => {
      await practicaDe(next, url, 'Práctica de cálculo', /Correcto|No coincide|Sin respuesta/, '14_calculo');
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
