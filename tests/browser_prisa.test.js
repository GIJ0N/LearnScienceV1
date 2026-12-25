// browser_prisa_v1 (lote 2c): «Tengo prisa» en un Chromium real (390×844) contra tools/serve_flow_demo.py.
// Tres servidores sobre la misma base: A (días 0 a +2, sesiones normales que rellenan la reserva), B (día +3 con la cuota de
// hoy agotada: Hoy ofrece «3 preguntas rápidas (sin gastar llamadas)») y C (día +4, cuota agotada y reserva vacía:
// «Por hoy ya no hay llamadas; vuelve mañana.»). Comprueba que la sesión rápida no llama al modelo (GET /__calls),
// que la respuesta correcta o incorrecta se muestra sin evidencia y que el cierre dice que no cuenta como prueba.
// Capturas en SHOTS_DIR (oscuro/ con COLOR_SCHEME=dark).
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
  const dir = process.env.COLOR_SCHEME === 'dark' ? path.join(SHOTS, 'oscuro') : SHOTS;
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name + '.png'), fullPage: false });
}

const escapeRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const btn = (page, name, exact = true) => page.getByRole('button', { name, exact });
const optionWith = (page, text) => page.locator('button:not([disabled])', { hasText: text }).first();

// Toque del usuario: pasa por aquí para que el registro sea legible; no espera nada por su cuenta.
// Medidas (lote 2b7 4): toques del usuario y llamadas a la API por día, y toques de cada paso de la lección.
const medidas = {};
let medida = null, paso = null;
function medir(nombre) { medida = nombre; medidas[nombre] = { toques: 0, llamadas: {}, pasos: {} }; paso = null; }
function marcarPaso(nombre) { paso = nombre; if (medida) medidas[medida].pasos[nombre] = 0; }
// Cuenta los clics del usuario (confiables, isTrusted) de toda la página; los toques de tap() son solo una parte.
async function observar_toques(page) {
  await page.addInitScript(() => { window.__toques = 0; document.addEventListener('click', e => { if (e.isTrusted) window.__toques++; }, true); });
}
async function cerrarMedida(page) {
  if (medida) medidas[medida].toques_totales = await page.evaluate(() => window.__toques || 0).catch(() => null);
  medida = null;
}
function observar(page) {
  observar_toques(page);
  page.on('request', r => {
    const u = new URL(r.url());
    if (medida && u.pathname.startsWith('/api/') && r.method() === 'POST') medidas[medida].llamadas[u.pathname] = (medidas[medida].llamadas[u.pathname] || 0) + 1;
  });
}
async function tap(locator) {
  if (medida) { medidas[medida].toques++; if (paso) medidas[medida].pasos[paso]++; }
  await locator.click();
}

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
    marcarPaso('paso ' + (i + 1));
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
  marcarPaso('cierre de los pasos');
  await waitVisible(btn(page, 'Ahora lo intento'), '«Ahora lo intento» al terminar los pasos', 20000);
  await shot(page, '28_ahora_lo_intento');
}

// Sesión de hoy hasta el cierre: respuestas «bien» y «Siguiente»/«Continuar» hasta que aparece la pantalla de cierre.
async function terminarSesion(page, respuesta = RESPUESTA_BIEN, modo = 'bien') {
  const cierre = page.locator('.session-close');
  let falloDado = false; // modo «reparacion»: la primera respuesta escrita es un fallo (provoca la reparación), después todo es «bien».
  for (let k = 0; k < (modo === 'sin_aciertos' ? 120 : 40) && !(await cierre.count()); k++) {
    await page.waitForTimeout(300);
    const sig = page.getByRole('button', { name: /^(Siguiente|Continuar|Seguir)$/ });
    if (await sig.count() && await sig.first().isVisible()) { await sig.first().click(); continue; }
    // Fin de la práctica de composición: «Volver al mapa» cierra el bloque de hoy (como en browser_flow).
    if (await btn(page, 'Volver al mapa').count()) { await btn(page, 'Volver al mapa').click(); await page.waitForTimeout(600); continue; }
    // Límite de comprobaciones por visita: «Seguir con otro tema» sigue el plan de hoy hasta el cierre.
    if (await btn(page, 'Seguir con otro tema').count()) { await btn(page, 'Seguir con otro tema').click(); await page.waitForTimeout(600); continue; }
    if (await btn(page, 'Ahora lo intento').count()) { await btn(page, 'Ahora lo intento').click(); continue; }
    if (modo === 'sin_aciertos') {
      // Paso de la lección: predicción escrita, comprobación y, en la opción, la última (no es la correcta de la demostración).
      if (await btn(page, 'Ver el paso').count() && await btn(page, 'Ver el paso').first().isVisible()) {
        await page.locator('textarea:visible:not([disabled])').first().fill(respuesta);
        await btn(page, 'Ver el paso').first().click(); await page.waitForTimeout(300); continue;
      }
      if (await btn(page, 'Comprobar que quedó claro').count() && await btn(page, 'Comprobar que quedó claro').first().isVisible()) {
        await btn(page, 'Comprobar que quedó claro').first().click(); await page.waitForTimeout(300); continue;
      }
      // Tras fallos el tutor ofrece seguir: se toma la salida que continúa la sesión.
      const seguir = page.getByRole('button', { name: /^(Continuar la ruta con pendientes|Volver a aprender esta habilidad|Reintentar comprobación|Seguir con otro tema)$/ });
      if (await seguir.count() && await seguir.first().isVisible()) { await seguir.first().click(); await page.waitForTimeout(600); continue; }
      const tarjeta = page.locator('button.option-card:not([disabled])').last();
      if (await tarjeta.count() && await btn(page, 'Responder').count()) { await tarjeta.click(); await btn(page, 'Responder').click(); await page.waitForTimeout(600); continue; }
    }
    const caja = page.locator('textarea:visible:not([disabled])').first();
    if (await caja.count() && await btn(page, 'Responder').count()) {
      const texto = modo === 'reparacion' && !falloDado ? 'mal: no lo veo así' : respuesta;
      if (modo === 'reparacion' && !falloDado) falloDado = true;
      await caja.fill(texto); await btn(page, 'Responder').click(); await page.waitForTimeout(600); continue;
    }
    // «sin aciertos»: en las opciones se elige la última; con «bien» se elige la primera (la correcta de la demostración).
    const opcion = modo === 'sin_aciertos' ? page.locator('button:not([disabled])', { hasText: /^[a-c]\) / }).last() : page.locator('button:not([disabled])', { hasText: /^[a-c]\) / }).first();
    if (await opcion.count() && await btn(page, 'Responder').count()) { await opcion.click(); await btn(page, 'Responder').click(); await page.waitForTimeout(600); continue; }
  }
  await waitVisible(cierre, 'pantalla de cierre de la sesión de hoy', 25000);
}


// Perfil nuevo con la meta de demostración hasta la pregunta del diagnóstico (lote 2b7 2).
async function crearPerfilConMeta(page, nombre) {
  await page.getByRole('textbox').first().fill(nombre);
  await tap(btn(page, 'Crear perfil'));
  await waitVisible(btn(page, 'Empezar ruta'), 'Empezar ruta');
  await page.locator('select').first().selectOption({ index: 1 });
  await page.getByPlaceholder('Ej. Entender el tratamiento superficial').fill(GOAL);
  await tap(btn(page, 'Empezar ruta'));
  await waitVisible(btn(page, DIAG_BUTTON), DIAG_BUTTON, 60000);
  await tap(btn(page, DIAG_BUTTON));
  await diagnosticar(page, page.url());
  await tap(page.locator('button', { hasText: /^Empezar por/ }).first());
}


async function abrirPerfilNombre(page, nombre) {
  // Si el servidor ya abre el perfil activo (Hoy), se usa tal cual; si no, se elige en la lista.
  const perfil = page.getByRole('button', { name: nombre, exact: true });
  await perfil.or(page.getByRole('button', { name: 'Ver mi camino' })).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  if (await perfil.count()) { await perfil.click(); await page.getByRole('button', { name: GOAL, exact: true }).click(); }
}

const ESPERA_RAPIDA_MS = 1000;
async function llamadasTotales(url) { return (await (await fetch(url + '__calls')).json()).total; }
async function postJson(url, ruta, body) {
  return (await fetch(url + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
}
async function perfilId(url, nombre) {
  const lista = await postJson(url, 'api/profiles/list', {});
  const perfil = (lista.profiles || []).find(x => x.name === nombre);
  assert.ok(perfil, 'no existe el perfil ' + nombre);
  return perfil.profile_id;
}
// La clave de la meta la guarda el cliente al pedir la reserva (ruta.brief.asked.<meta>.<día>).
async function metaDelCliente(page) {
  const clave = await page.evaluate(() => Object.keys(localStorage).find(k => k.startsWith('ruta.brief.asked.')) || null);
  assert.ok(clave, 'el cliente no pidió la reserva al cerrar la sesión normal');
  return clave.slice('ruta.brief.asked.'.length, -11); // quita «.AAAA-MM-DD»
}
// Responde las preguntas rápidas hasta el cierre. Alterna opción última/primera para que alguna sea incorrecta.
async function responderRapida(page, veredictos) {
  const cierre = page.getByText('Sesión rápida terminada', { exact: true });
  for (let k = 0; k < 12 && !(await cierre.count()); k++) {
    const opciones = page.locator('button.option-card:not([disabled])');
    const pregunta = page.getByText(/^Pregunta \d de \d$/);
    await waitVisible(pregunta.or(cierre), 'pregunta rápida o cierre', 10000);
    if (await cierre.count()) break;
    await shot(page, '2c_pregunta_rapida');
    const elegida = veredictos.length % 2 === 0 ? opciones.last() : opciones.first();
    await elegida.click();
    await btn(page, 'Responder').click();
    const veredicto = page.getByText(/^(Correcto\.|No coincide\.)$/);
    await waitVisible(veredicto, 'veredicto de la pregunta rápida', 10000);
    const texto = await veredicto.first().innerText();
    veredictos.push(texto);
    if (texto === 'No coincide.') {
      await waitVisible(page.getByText(/^Idea a revisar: /), '«Idea a revisar» tras una respuesta incorrecta', 5000);
      await shot(page, '2c_respuesta_rapida_fallada');
    }
    await shot(page, '2c_respuesta_rapida');
    await btn(page, 'Siguiente').or(btn(page, 'Ver el cierre')).first().click();
  }
  await waitVisible(cierre, 'cierre de la sesión rápida', 10000);
  const cerrado = await page.locator('body').innerText();
  assert.ok(cerrado.includes('No cuenta como prueba de dominio ni cambia tus repasos.'), 'el cierre rápido debe decir que no cuenta como prueba');
  await shot(page, '2c_cierre_rapido');
}

async function main() {
  const { chromium } = loadPlaywright();
  const registro = [];
  const started = Date.now();
  let browser = null;
  let url = await startServer([]);
  const nombre = 'Prisa';
  let meta = null, id = null; // meta: la meta del perfil; id: el perfil (se fijan en la sesión de día 0)
  const nuevoContexto = async (dias) => {
    const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
    if (dias) await ctx.addInitScript(clientClockScript(dias));
    return ctx;
  };
  try {
    browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

    // --- A: día 0 y día +1, sesiones normales. La reserva guarda una pregunta por tema aprendido (una llamada
    // al modelo al cerrar cada sesión, como mucho una por día). Con un solo tema aprendido hay una pregunta.
    const reservaTrasSesion = async (page, id, meta) => {
      let estado = null;
      for (let i = 0; i < 60; i++) {
        estado = await postJson(url, 'api/brief/status', { profile_id: id, goal_id: meta });
        if (estado.reserve >= 3) break;
        await page.waitForTimeout(250);
      }
      return estado;
    };
    {
      const ctx = await nuevoContexto(0);
      const page = await ctx.newPage();
      await page.goto(url);
      await crearPerfilConMeta(page, nombre);
      await lecciónDePasos(page);
      await terminarSesion(page);
      meta = await metaDelCliente(page);
      id = await perfilId(url, nombre);
      const primera = await reservaTrasSesion(page, id, meta);
      registro.push('día 0: sesión normal, reserva de ' + primera.reserve);
      await tap(btn(page, 'Terminar'));
      await ctx.close();
      await stopAndWait();

      // Cada día con una sesión normal añade un tema aprendido a la reserva: tres días dan tres preguntas.
      for (const dia of [1, 2]) {
        url = await startServer(['--resume', '--clock-days', String(dia)]);
        const ctx2 = await nuevoContexto(dia);
        const page2 = await ctx2.newPage();
        await page2.goto(url);
        await abrirPerfilNombre(page2, nombre);
        await tap(page2.getByRole('button', { name: /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas)$/ }).first());
        await waitVisible(page2.getByText(/paso 1 de |Ahora lo intento|Responder|Siguiente/).first(), 'día +' + dia + ': la sesión empieza', 25000);
        if (await page2.getByText(/paso 1 de /).count()) await lecciónDePasos(page2);
        await terminarSesion(page2);
        const estado = await reservaTrasSesion(page2, id, meta);
        registro.push('día +' + dia + ': sesión normal, reserva de ' + estado.reserve + ' preguntas');
        if (dia === 2) assert.ok(estado.reserve >= 3, 'tras tres días de sesiones normales la reserva debe tener tres preguntas: ' + JSON.stringify(estado));
        await ctx2.close();
        await stopAndWait();
      }
    }

    // --- B: día +3 con la cuota de hoy agotada. Hoy ofrece las preguntas sin gastar llamadas. ---
    url = await startServer(['--resume', '--clock-days', '3', '--calls-used', '500']);
    {
      const ctx = await nuevoContexto(3);
      const page = await ctx.newPage();
      await page.goto(url);
      await abrirPerfilNombre(page, nombre);
      const primario = page.getByRole('button', { name: '3 preguntas rápidas (sin gastar llamadas)', exact: true });
      await waitVisible(primario, '«3 preguntas rápidas» con la cuota agotada y reserva', 20000);
      assert.ok(await page.getByText('Hoy ya se usó el límite gratis de la IA; mañana se renueva.', { exact: true }).count() >= 1, 'Hoy debe decir que la cuota se renueva mañana');
      await shot(page, '2c_hoy_sin_cuota_con_reserva');
      registro.push('día +3, cuota agotada: Hoy ofrece «3 preguntas rápidas (sin gastar llamadas)»');

      let sesiones = 0;
      const antes = await llamadasTotales(url);
      const tiempos = [];
      do {
        const veredictos = [];
        const t0 = Date.now();
        await tap(page.getByRole('button', { name: /^(3 preguntas rápidas \(sin gastar llamadas\)|Tengo prisa)$/ }).first());
        await waitVisible(page.getByText(/^Pregunta \d de \d$/), 'primera pregunta rápida', 5000);
        tiempos.push(Date.now() - t0);
        await responderRapida(page, veredictos);
        sesiones++;
        await tap(btn(page, 'Terminar'));
        await waitVisible(page.getByText('Hoy', { exact: true }).first(), 'vuelve a Hoy tras la sesión rápida', 15000);
        const estado = await postJson(url, 'api/brief/status', { profile_id: await perfilId(url, nombre), goal_id: meta });
        if (estado.reserve < 3) break;
      } while (sesiones < 5);
      const despues = await llamadasTotales(url);
      assert.equal(despues - antes, 0, 'la sesión rápida no debe llamar al modelo: ' + (despues - antes) + ' llamadas');
      // Lote 2f 6: Hoy muestra lo que queda en la reserva (no la cifra de antes de la sesión rápida).
      const reserva = await postJson(url, 'api/brief/status', { profile_id: await perfilId(url, nombre), goal_id: meta });
      const esperado = reserva.reserve >= 1 ? (reserva.reserve === 1 ? '1 pregunta rápida (sin gastar llamadas)' : Math.min(reserva.reserve, 3) + ' preguntas rápidas (sin gastar llamadas)') : 'Por hoy ya no hay llamadas; vuelve mañana.';
      const visible = reserva.reserve >= 1 ? page.getByRole('button', { name: esperado, exact: true }) : page.getByText(esperado, { exact: true });
      await waitVisible(visible, 'Hoy muestra la reserva que queda tras la sesión rápida («' + esperado + '»)', 15000);
      registro.push('tras las sesiones rápidas, Hoy muestra «' + esperado + '» (reserva real ' + reserva.reserve + ')');
      assert.ok(tiempos[0] <= ESPERA_RAPIDA_MS, 'la primera pregunta rápida debe abrirse en menos de ' + ESPERA_RAPIDA_MS + ' ms: ' + tiempos[0] + ' ms');
      registro.push('sesiones rápidas: ' + sesiones + '; llamadas del modelo durante ellas: ' + (despues - antes) + '; primera pregunta en ' + tiempos[0] + ' ms');
      await ctx.close();
      await stopAndWait();
    }

    // --- C: día +4, cuota agotada y reserva vacía. Hoy dice que vuelva mañana y no ofrece preguntas. ---
    url = await startServer(['--resume', '--clock-days', '4', '--calls-used', '500']);
    {
      const ctx = await nuevoContexto(4);
      const page = await ctx.newPage();
      await page.goto(url);
      await abrirPerfilNombre(page, nombre);
      await waitVisible(page.getByText('Por hoy ya no hay llamadas; vuelve mañana.', { exact: true }), 'Hoy sin reserva: vuelve mañana', 20000);
      assert.equal(await page.getByRole('button', { name: '3 preguntas rápidas (sin gastar llamadas)', exact: true }).count(), 0, 'sin reserva no debe ofrecer las preguntas rápidas');
      await shot(page, '2c_hoy_sin_cuota_sin_reserva');
      registro.push('día +4, cuota agotada y sin reserva: «Por hoy ya no hay llamadas; vuelve mañana.» sin botón de preguntas');
      await ctx.close();
    }

    console.log('sesión rápida (lote 2c):\n  - ' + registro.join('\n  - ') + '\n  tiempo ' + (Date.now() - started) + ' ms');
    console.log('browser_prisa_v1: OK');
  } finally {
    if (browser) await browser.close();
    await stopAndWait();
  }
}

main().catch(e => { console.error('browser_prisa_v1 FALLO: ' + e.message); process.exit(1); });
