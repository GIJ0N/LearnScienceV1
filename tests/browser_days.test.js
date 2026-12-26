// browser_days_v1 (lotes 2b6 y 2b7): recorridos de varios días en un Chromium real (390×844) contra
// tools/serve_flow_demo.py. Un mismo perfil atraviesa el día 0 y luego los días +1, +3, +8 y +9 con el reloj del
// servidor y del cliente adelantados (--resume --clock-days N). Sin Gemini: el proveedor es simulado.
// Cubre: cierre del primer día con «Ahora no» y «Seguir otros 5 minutos»; día siguiente con un repaso vencido;
// «Ahora no» que no se repite antes de siete días; la pregunta de la hora vuelve al octavo día; cierre sin aciertos
// (sin culpa); cierre tras una reparación; cuatro repasos vencidos (Hoy sin culpa, en +9) y «Lo recordaste 9 días después»
// sin ayuda. Quedan sin cubrir por ahora: un tema saltado («Repaso hecho»). Capturas en SHOTS_DIR (oscuro/ con COLOR_SCHEME=dark).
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
  // Registro de cada clic del usuario: botón o campo tocado y el título visible de la pantalla. Sirve para ver de dónde sale un toque de más.
  await page.addInitScript(() => {
    window.__toques = 0; window.__log = [];
    document.addEventListener('click', e => {
      if (!e.isTrusted) return;
      window.__toques++;
      const b = e.target.closest('button,textarea,input,a,[role=button]');
      const quien = b ? (b.tagName.toLowerCase() + (b.classList.contains('quiet') ? '.quiet' : '') + ' «' + (b.textContent || b.getAttribute('placeholder') || '').trim().slice(0, 40) + '»') : e.target.tagName.toLowerCase();
      const titulo = [...document.querySelectorAll('h1,h2,h3')].find(h => h.getClientRects().length);
      window.__log.push(window.__toques + '. ' + quien + ' | pantalla: ' + (titulo ? titulo.textContent.trim().slice(0, 40) : '-'));
    }, true);
    // Avisos de la app (#status): cada cambio de texto queda en el registro, para ver si un repaso se reutilizó o falló.
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.getElementById('status');
      if (st) new MutationObserver(() => window.__log.push('   aviso: ' + st.textContent.trim().slice(0, 90))).observe(st, { childList: true, characterData: true, subtree: true });
    });
  });
}
async function cerrarMedida(page) {
  if (medida) {
    medidas[medida].toques_totales = await page.evaluate(() => window.__toques || 0).catch(() => null);
    medidas[medida].detalle = await page.evaluate(() => window.__log || []).catch(() => []);
    if (medidas[medida].errores) medidas[medida].detalle.push('respuestas con error: ' + medidas[medida].errores.join(', '));
    if (medidas[medida].red) medidas[medida].detalle.push('red (sin reloj del clic): ' + medidas[medida].red.join(' | '));
  }
  medida = null;
}
function observar(page) {
  observar_toques(page);
  page.on('request', r => {
    const u = new URL(r.url());
    if (medida && u.pathname.startsWith('/api/') && r.method() === 'POST') medidas[medida].llamadas[u.pathname] = (medidas[medida].llamadas[u.pathname] || 0) + 1;
  });
  const RED = /^\/api\/(review|brief\/refill|evaluate|confirmation|profile\/save)$/;
  const t0 = Date.now();
  page.on('request', r => {
    const u = new URL(r.url());
    if (medida && RED.test(u.pathname) && r.method() === 'POST') {
      let cuerpo = ''; try { const j = JSON.parse(r.postData() || '{}'); cuerpo = (j.concept || j.goal_id || j.node_id || (j.store ? 'store' : '')) + ''; } catch {}
      medidas[medida].red = [...(medidas[medida].red || []), '  → ' + (Date.now() - t0) + ' ms ' + u.pathname + ' ' + cuerpo.slice(0, 40)];
    }
  });
  page.on('response', async r => {
    const u = new URL(r.url());
    if (!medida) return;
    if (u.pathname.startsWith('/api/') && r.status() >= 400) medidas[medida].errores = [...(medidas[medida].errores || []), r.status() + ' ' + u.pathname];
    if (RED.test(u.pathname) && r.request().method() === 'POST') medidas[medida].red = [...(medidas[medida].red || []), '  ← ' + (Date.now() - t0) + ' ms ' + r.status() + ' ' + u.pathname];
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
  // Lote 2f 14: solo pulsa la acción principal de cada pantalla. Los botones secundarios (clase «quiet») son los callejones
  // que el recorrido debe probar por su cuenta; si el helper los pulsara, los taparía. Excepción: cuando la pantalla no tiene
  // otra salida (confirmación con dos botones «quiet», o «Salir» de una práctica no preparada), ese botón es su acción principal.
  const btn = (pg, name, exact = true) => pg.getByRole('button', { name, exact }).and(pg.locator(':not(.quiet)'));
  const cierre = page.locator('.session-close');
  const probadas = new Set(); // Lote 2e B2: en opción múltiple se prueba la siguiente opción no probada (no se repite una fallada)
  let falloDado = false; // modo «reparacion»: la primera respuesta escrita es un fallo (provoca la reparación), después todo es «bien».
  // Lote 2e B2: una reparación con comprobación añade varios pasos; mismo presupuesto que «sin aciertos».
  for (let k = 0; k < (modo === 'sin_aciertos' || modo === 'reparacion' ? 120 : 40) && !(await cierre.count()); k++) {
    await page.waitForTimeout(300);
    const sig = page.getByRole('button', { name: /^(Siguiente|Continuar|Seguir)$/ }).and(page.locator(':not(.quiet)'));
    if (await sig.count() && await sig.first().isVisible()) { await sig.first().click(); continue; }
    // Fin de la práctica de composición: «Volver al mapa» cierra el bloque de hoy (como en browser_flow).
    if (await btn(page, 'Volver al mapa').count()) { await btn(page, 'Volver al mapa').click(); await page.waitForTimeout(600); continue; }
    // Límite de comprobaciones por visita: «Seguir con otro tema» sigue el plan de hoy hasta el cierre.
    if (await btn(page, 'Seguir con otro tema').count()) { await btn(page, 'Seguir con otro tema').click(); await page.waitForTimeout(600); continue; }
    if (await btn(page, 'Ahora lo intento').count()) { await btn(page, 'Ahora lo intento').click(); continue; }
    // Explicación directa tras un fallo (lote 2d 1: el plan espera a que la explicación y su comprobación terminen).
    if (await btn(page, 'Seguir con el tema').count() && await btn(page, 'Seguir con el tema').first().isVisible()) { await btn(page, 'Seguir con el tema').first().click(); await page.waitForTimeout(600); continue; }
    if (await btn(page, 'Empezar').count() && await btn(page, 'Empezar').first().isVisible()) { await btn(page, 'Empezar').first().click(); await page.waitForTimeout(600); continue; }
    // Práctica que el simulador no puede preparar: el propio texto dice que no se registró nada; se sale sin evidencia.
    if (await page.getByText('No pude preparar la práctica ahora. No se registró nada.').count() && await page.getByRole('button', { name: 'Salir', exact: true }).count()) { await page.getByRole('button', { name: 'Salir', exact: true }).first().click(); await page.waitForTimeout(600); continue; }
    // Lote 2e B2: tras un fallo en la enseñanza directa, la comprobación queda contestada y ofrece volver a la pregunta.
    if (await btn(page, 'Volver a la pregunta').count() && await btn(page, 'Volver a la pregunta').first().isVisible()) { await btn(page, 'Volver a la pregunta').first().click(); await page.waitForTimeout(600); continue; }
    // Confirmación del tema (lote 2d 1: la confirmación en curso espera la elección): cualquier modo toma la salida que continúa.
    const seguir = page.getByRole('button', { name: /^(Continuar la ruta con pendientes( visibles)?|Volver a aprender esta habilidad|Reintentar comprobación|Seguir con otro tema)$/ });
    if (await seguir.count() && await seguir.first().isVisible()) { await seguir.first().click(); await page.waitForTimeout(600); continue; }
    {
      // Paso de la lección: predicción escrita (lote 2e B2: vale para cualquier modo; un fallo en repaso lo abre), comprobación y, en la opción, la última (no es la correcta de la demostración).
      if (await btn(page, 'Ver el paso').count() && await btn(page, 'Ver el paso').first().isVisible()) {
        await page.locator('textarea:visible:not([disabled])').first().fill(respuesta);
        await btn(page, 'Ver el paso').first().click(); await page.waitForTimeout(300); continue;
      }
      if (await btn(page, 'Comprobar que quedó claro').count() && await btn(page, 'Comprobar que quedó claro').first().isVisible()) {
        await btn(page, 'Comprobar que quedó claro').first().click(); await page.waitForTimeout(300); continue;
      }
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
    const todas = page.locator('button:not([disabled])', { hasText: /^[a-c]\) / });
    let opcion = modo === 'sin_aciertos' ? todas.last() : null;
    if (modo !== 'sin_aciertos') {
      for (let i = 0; i < await todas.count(); i++) { const t = (await todas.nth(i).innerText()).trim(); if (!probadas.has(t)) { probadas.add(t); opcion = todas.nth(i); break; } }
      if (!opcion && await todas.count()) opcion = todas.first();
    }
    if (opcion && await opcion.count() && await btn(page, 'Responder').count()) { await opcion.click(); await btn(page, 'Responder').click(); await page.waitForTimeout(600); continue; }
  }
  const llamada = (new Error().stack.split('\n')[2] || '').trim();
  await waitVisible(cierre, 'pantalla de cierre de la sesión de hoy (' + modo + ' en ' + llamada + ')', 25000);
}


// Lote 2d 1: enseñanza directa tras un fallo (copia de browser_flow): «Empezar», pasos y comprobación hasta «Seguir con el tema».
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

// Lee el perfil y lo guarda con cambios (solo en pruebas: fija repasos vencidos en un perfil sintético). Devuelve la nueva revisión.
async function editarPerfil(url, nombre, cambiar) {
  const lista = await (await fetch(url + 'api/profiles/list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
  const perfil = (lista.profiles || []).find(x => x.name === nombre);
  assert.ok(perfil, 'no existe el perfil ' + nombre);
  const cargado = await (await fetch(url + 'api/profile/load', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile_id: perfil.profile_id }) })).json();
  const store = cargado.store;
  cambiar(store);
  const r = await (await fetch(url + 'api/profile/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile_id: perfil.profile_id, store, expected_revision: cargado.revision }) })).json();
  assert.ok(r.revision, 'no se pudo guardar el perfil de prueba: ' + JSON.stringify(r).slice(0, 200));
  return r.revision;
}

// Lee el perfil guardado (solo lectura): comprueba lo que el recorrido registró, no solo lo que se pintó.
async function leerPerfil(url, nombre) {
  const lista = await (await fetch(url + 'api/profiles/list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
  const perfil = (lista.profiles || []).find(x => x.name === nombre);
  assert.ok(perfil, 'no existe el perfil ' + nombre);
  const cargado = await (await fetch(url + 'api/profile/load', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile_id: perfil.profile_id }) })).json();
  return cargado.store;
}

async function abrirPerfilNombre(page, nombre) {
  // Si el servidor ya abre el perfil activo (Hoy), se usa tal cual; si no, se elige en la lista.
  const perfil = page.getByRole('button', { name: nombre, exact: true });
  await perfil.or(page.getByRole('button', { name: 'Ver mi camino' })).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  if (await perfil.count()) { await perfil.click(); await page.getByRole('button', { name: GOAL, exact: true }).click(); }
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
      observar(page);
      medir('día 0 normal (perfil nuevo, diagnóstico, lección por pasos, cierre)');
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
      // Lote 2e B2 (2d 12): el primer día también tiene un fallo; la reparación va antes del cierre.
      await terminarSesion(page, RESPUESTA_BIEN, 'reparacion');
      assert.ok(await page.getByText(/Lo que ya puedes hacer|Vas avanzando en|Hoy trabajaste en/).count() >= 1, 'día 0: el cierre no dice qué se trabajó');
      // El fallo quedó registrado como respuesta que no es acierto (no basta con que se pinte la reparación).
      const store0 = await leerPerfil(url, PROFILE);
      const fallos0 = (store0.goals[0].events || []).filter(e => e && e.type === 'EVIDENCE' && e.result !== 'CORRECT' && e.result !== 'UNKNOWN');
      assert.ok(fallos0.length >= 1, 'día 0: el fallo del primer día no quedó registrado como evidencia que no es acierto');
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
      await cerrarMedida(page);
      await shot(page, '25_hoy_cumplido');
      registro.push('día 0: «Seguir otros 5 minutos» vuelve al cierre');
      await ctx.close();
    }


    // --- Lote 2d 1: respuesta mal tras los pasos. La explicación se pinta antes que el cierre; el cierre llega después. ---
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      const page = await ctx.newPage();
      observar(page);
      await page.goto(url);
      await page.getByRole('textbox').first().fill('Fallo tras pasos');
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
      await tap(btn(page, 'Ahora lo intento'));
      await responder(page, 'mal: no lo veo así');
      await waitVisible(page.getByText(/no es correcto|falta una parte/i), 'retroalimentación del fallo tras los pasos', 25000);
      await tap(btn(page, 'Continuar'));
      await waitVisible(page.getByText('Vamos a construirlo'), 'lote 2d 1: la explicación aparece tras el fallo, antes del cierre', 25000);
      assert.equal(await page.locator('.session-close').count(), 0, 'lote 2d 1: el cierre no debe tapar la explicación pendiente');
      assert.equal(await page.getByText('Listo por hoy ✓').count(), 0, 'lote 2d 1: no hay cierre de hoy mientras se explica');
      await shot(page, '29_fallo_explicacion');
      await recorrerEnseñanzaDirecta(page);
      await terminarSesion(page);
      await waitVisible(page.getByText('Listo por hoy ✓').or(page.getByText(/Hoy trabajaste en/)), 'lote 2d 1: cierre tras la explicación y la comprobación', 25000);
      await shot(page, '30_cierre_tras_fallo');
      registro.push('lote 2d 1: fallo tras los pasos muestra la explicación antes del cierre');
      await ctx.close();
    }

    // --- Día 0, perfiles de escenarios (lote 2b7 2): sin aciertos, cuatro repasos vencidos y recuerdo a los 9 días. ---
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      const page = await ctx.newPage();
      await page.goto(url);
      // Sin aciertos: todas las respuestas de la sesión son parciales o «no sé»; el cierre no promete nada.
      await crearPerfilConMeta(page, 'Sin aciertos');
      await terminarSesion(page, 'no lo tengo claro', 'sin_aciertos');
      await waitVisible(page.getByText(/^Hoy trabajaste en /), 'sin aciertos: el cierre dice qué se trabajó', 15000);
      const cierreTexto = await page.locator('.session-close').innerText();
      assert.ok(!/mal|error|fallaste|incorrect/i.test(cierreTexto), 'sin aciertos: el cierre no usa palabras de culpa: ' + cierreTexto);
      await shot(page, '22_cierre_sin_aciertos');
      await tap(btn(page, 'Terminar'));
      await waitVisible(page.getByText('Hoy', { exact: true }).first(), 'sin aciertos: vuelve a Hoy', 15000);
      assert.equal(await page.getByText(/repasos? y seguimos/).count(), 0, 'día 0 sin repasos: Hoy no habla de repasos');
      registro.push('día 0: cierre sin aciertos ni culpa; Hoy sin repasos');
      await ctx.close();
    }


    {
      // Cierre tras reparación: la primera respuesta falla, la reparación la resuelve y la sesión cierra.
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      const page = await ctx.newPage();
      observar(page);
      await page.goto(url);
      medir('día con fallo (una respuesta falla, reparación, cierre)');
      await crearPerfilConMeta(page, 'Tras reparación');
      await lecciónDePasos(page);
            await terminarSesion(page, RESPUESTA_BIEN, 'reparacion');
      await waitVisible(page.getByText(/^(Hoy trabajaste en |Lo que ya puedes hacer|Vas avanzando en)/), 'tras reparación: el cierre dice qué se trabajó', 15000);
      const cierreTexto = await page.locator('.session-close').innerText();
      assert.ok(!/mal|error|fallaste|incorrect|atrasad/i.test(cierreTexto), 'tras reparación: el cierre no usa palabras de culpa: ' + cierreTexto);
      registro.push('día 0: cierre tras reparación sin culpa');
      await cerrarMedida(page);
      await ctx.close();
    }
    {
      // Recuerdo a los 9 días: el repaso de este perfil se programa hoy y se responde sin ayuda con el reloj +9.
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      const page = await ctx.newPage();
      await page.goto(url);
      await crearPerfilConMeta(page, 'Recuerdo 9 días');
      await lecciónDePasos(page);
            await terminarSesion(page);
      await waitVisible(page.locator('.session-close'), 'recuerdo: cierre del primer día', 25000);
      await tap(btn(page, 'Seguir otros 5 minutos'));
      await terminarSesion(page);
      await waitVisible(page.locator('.session-close'), 'recuerdo: cierre de la ronda 2', 25000);
      await ctx.close();
    }

    // Perfil para el escenario de cuatro repasos vencidos: un día cerrado; los repasos se fijan en +9 (lote 2b7 2).
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      const page = await ctx.newPage();
      await page.goto(url);
      await crearPerfilConMeta(page, 'Cuatro repasos');
      await lecciónDePasos(page);
      await terminarSesion(page);
      await waitVisible(page.locator('.session-close'), 'cuatro repasos: cierre del primer día', 25000);
      await ctx.close();
    }
    // Lote 4 punto 9a (docs/evidence_policy_v1.md): un acierto independiente del mismo día no confirma el tema.
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      const page = await ctx.newPage();
      await page.goto(url);
      await crearPerfilConMeta(page, 'Confirmar otro día');
      await lecciónDePasos(page);
      await terminarSesion(page);
      await waitVisible(page.locator('.session-close'), 'confirmar: cierre del mismo día', 25000);
      // Segunda ronda del mismo día (como en «Recuerdo»): más etapas hasta un acierto sin ayuda.
      await tap(btn(page, 'Seguir otros 5 minutos'));
      await terminarSesion(page);
      await waitVisible(page.locator('.session-close'), 'confirmar: cierre de la segunda ronda', 25000);
      const hoy = await page.locator('.session-close').innerText();
      assert.ok(/Lo resolviste sin ayuda una vez; falta confirmarlo otro día\./.test(hoy), 'mismo día: el cierre dice que se resolvió sin ayuda y falta confirmarlo otro día: ' + hoy);
      assert.ok(!/Confirmado/.test(hoy), 'mismo día: el cierre no confirma el tema: ' + hoy);
      const dia0 = await page.evaluate(() => { const x = g(); const n = x.nodes.find(z => z.name === 'Desengrase alcalino'); const c = (x.coverage || []).find(z => z && z.id === n?.id); return Boolean(c) && delayedConfirmed(c, x.events || []); });
      assert.equal(dia0, false, 'mismo día: un acierto sin ayuda no confirma lo diferido');
      registro.push('día 0 (confirmar): un acierto sin ayuda del mismo día no confirma; el cierre lo dice');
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

    // Lote 4 punto 9a (docs/evidence_policy_v1.md): un acierto escrito, calificado en local y sin ayuda, de otro día
    // confirma el tema. Por la política, una respuesta calificada por el modelo no confirma: por eso el día +1 usa el
    // problema escrito corto de la confirmación («Resolver un problema escrito corto»), no la sesión normal.
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      await ctx.addInitScript(clientClockScript(1));
      const page = await ctx.newPage();
      await page.goto(url);
      await abrirPerfilNombre(page, 'Confirmar otro día');
      // Hoy decide la confirmación (decisión CONFIRM con propósito «delayed»): «Empezar» abre el problema escrito corto.
      await tap(page.getByRole('button', { name: /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas)$/ }).first());
      // Un problema escrito de otro día (de confirmación o de ancla): ambos son producciones calificadas en local.
      const problema = btn(page, 'Resolver un problema escrito corto').or(btn(page, 'Resuelve un problema escrito')).first();
      await waitVisible(problema, 'un problema escrito para confirmar el tema', 25000);
      await tap(problema);
      await waitVisible(page.getByPlaceholder('Resultado (puedes usar coma decimal)'), 'día +1: problema escrito corto de confirmación', 25000);
      await tap(page.getByPlaceholder('Resultado (puedes usar coma decimal)'));
      await page.getByPlaceholder('Resultado (puedes usar coma decimal)').fill('10');
      await page.getByPlaceholder('Unidad (por ejemplo kg/m²)').fill('min');
      await tap(btn(page, 'Comprobar'));
      await waitVisible(page.getByText('Correcto', { exact: true }), 'día +1: el problema escrito se corrige en local', 25000);
      await tap(btn(page, 'Volver al mapa'));
      // Confirmación diferida (delayed_mastery_v1): un acierto escrito, calificado en local, por tu cuenta, de otro día.
      // El tema entero («aprendido») exige además todas sus dimensiones; un solo acierto no lo cierra.
      const diferido = () => page.evaluate(() => { const x = g(); const n = x.nodes.find(z => z.name === 'Desengrase alcalino'); const c = (x.coverage || []).find(z => z && z.id === n?.id); return { confirmado: Boolean(c) && delayedConfirmed(c, x.events || []), aprendido: Boolean(n) && verified(x, n.id) }; });
      const dia1 = await diferido();
      assert.equal(dia1.confirmado, true, 'día +1: responder en otro día, sin ayuda y con corrección local, confirma lo diferido');
      assert.equal(dia1.aprendido, false, 'día +1: un solo acierto no marca el tema como aprendido (faltan dimensiones)');
      registro.push('día +1 (confirmar): un problema escrito sin ayuda, de otro día, confirma lo diferido; el tema sigue sin aprender');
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
      // Lote 2d 2: elegir hora no avisa por sí sola. Este perfil no tenía enlace: el cierre pide añadir el calendario.
      await waitVisible(page.getByText('Falta un paso: añade el calendario para que tu iPhone te avise.'), 'día +8: tras elegir 20:00 pide añadir el calendario', 15000);
      await waitVisible(btn(page, 'Añadir a mi calendario'), 'día +8: botón «Añadir a mi calendario»', 15000);
      assert.equal(await page.getByText(/Te aviso/).count(), 0, 'día +8: el cierre no promete un aviso');
      await shot(page, '24_falta_un_paso_calendario');
      registro.push('día +8: vuelve la pregunta de la hora; 20:00 guardada');
      await ctx.close();
    }

    // --- Día +9: cuatro repasos vencidos (sin entrar a la sesión) y recuerdo sin ayuda a los nueve días (lote 2b7 2). ---
    await stopAndWait();
    url = await startServer(['--resume', '--clock-days', '9']);
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      await ctx.addInitScript(clientClockScript(9));
      const page = await ctx.newPage();
      // Perfil sintético: tres repasos vencidos además del que ya hay; Hoy los cuenta y no se entra a la sesión.
      await editarPerfil(url, 'Cuatro repasos', store => {
        const g = store.goals[0];
        g.reviews = Array.isArray(g.reviews) ? g.reviews : [];
        for (const n of g.nodes.slice(0, 4)) {
          if (g.reviews.some(r => r && r.id === n.id)) continue;
          // Sin pregunta: la app pide la real a /api/review (contrato dirigido), como en un repaso de verdad.
          g.reviews.push({ id: n.id, due: Date.now() - 3600000, step: 1, deferrals: [], history: [] });
        }
      });
      await page.goto(url);
      await abrirPerfilNombre(page, 'Cuatro repasos');
      await waitVisible(page.getByText(/^4 repasos y seguimos con /), 'cuatro repasos vencidos: Hoy lo dice sin culpa', 20000);
      const hoyTexto = await page.locator('.hoy').innerText();
      assert.ok(!/atrasad|retras|debes|culpa/i.test(hoyTexto), 'cuatro repasos: Hoy no usa palabras de culpa: ' + hoyTexto);
      await shot(page, '24_cuatro_repasos');
      registro.push('día +9: cuatro repasos vencidos; Hoy lo dice sin culpa');
      await ctx.close();
    }
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      await ctx.addInitScript(clientClockScript(9));
      const page = await ctx.newPage();
      await page.goto(url);
      await abrirPerfilNombre(page, 'Recuerdo 9 días');
      await waitVisible(page.getByRole('button', { name: /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas)$/ }), 'día +9: Hoy ofrece empezar', 20000);
      await tap(page.getByRole('button', { name: /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas)$/ }).first());
      await terminarSesion(page);
      await waitVisible(page.getByText('Lo recordaste 9 días después'), 'día +9: el cierre dice que lo recordó a los 9 días', 15000);
      await waitVisible(page.getByText(/sin ayuda\.$/), 'día +9: el recuerdo se dice sin ayuda', 15000);
      await shot(page, '27_recuerdo_9_dias');
      registro.push('día +9: «Lo recordaste 9 días después» sin ayuda');
      await ctx.close();
    }

    // --- Punto 9b (lote 4): un repaso fallado con otro vencido. Toques hasta el cierre, con la respuesta fallada primero. ---
    // Perfil «Recuerdo 9 días» (día +9): se fijan dos repasos vencidos. El primero se falla (abre la reparación) y el segundo se acierta.
    // El día +9 ya está cerrado: el día +10 es otro día, con los repasos vencidos en Hoy.
    await stopAndWait();
    url = await startServer(['--resume', '--clock-days', '10']);
    const MEDIDA_9B = 'repaso fallado con otro vencido (hasta el cierre)';
    await editarPerfil(url, 'Recuerdo 9 días', store => {
      const g = store.goals[0];
      g.reviews = Array.isArray(g.reviews) ? g.reviews : [];
      for (const n of g.nodes.slice(0, 2)) {
        const rep = { id: n.id, due: Date.now() - 3600000, step: 1, deferrals: [], history: [] };
        const i = g.reviews.findIndex(r => r && r.id === n.id);
        if (i >= 0) g.reviews[i] = rep; else g.reviews.push(rep);
      }
    });
    {
      const ctx = await browser.newContext({ viewport: VIEW, colorScheme: process.env.COLOR_SCHEME || 'light' });
      await ctx.addInitScript(clientClockScript(10));
      const page = await ctx.newPage();
      observar(page);
      await page.goto(url);
      await abrirPerfilNombre(page, 'Recuerdo 9 días');
      await waitVisible(page.getByText(/^2 repasos y seguimos con /), 'dos repasos vencidos: Hoy lo dice sin culpa', 20000);
      medir(MEDIDA_9B);
      await tap(page.getByRole('button', { name: /^(Empezar · unos 5 minutos|Continuar|Seguir donde ibas)$/ }).first());
      await terminarSesion(page, RESPUESTA_BIEN, 'reparacion');
      await waitVisible(page.locator('.session-close'), 'repaso fallado y otro vencido: cierre', 25000);
      await cerrarMedida(page);
      const toques = medidas[MEDIDA_9B].toques_totales;
      const detalle = (medidas[MEDIDA_9B].detalle || []).join('\n    ');
      console.log('detalle ' + MEDIDA_9B + ':\n    ' + detalle);
      assert.ok(typeof toques === 'number' && toques <= 20, MEDIDA_9B + ': ' + toques + ' toques hasta el cierre (máximo 20)\n    ' + detalle);
      registro.push('9b: repaso fallado con otro vencido: ' + toques + ' toques hasta el cierre (máximo 20)');
      await ctx.close();
    }

    console.log('recorridos de días:\n  - ' + registro.join('\n  - ') + '\n  tiempo ' + (Date.now() - started) + ' ms');
    for (const [nombre, m] of Object.entries(medidas)) console.log('medida ' + nombre + ': ' + m.toques_totales + ' clics del usuario (' + m.toques + ' con tap()); llamadas ' + JSON.stringify(m.llamadas) + '; toques por paso ' + JSON.stringify(m.pasos));
    console.log('browser_days_v1: OK');
  } finally {
    if (browser) await browser.close();
    await stopAndWait();
  }
}

main().catch(e => { console.error('browser_days_v1 FALLO: ' + e.message); process.exit(1); });
