// Lote 5b, punto 3: un perfil guardado por origin/main (b587264) se abre en esta versión en un Chromium real (390×844)
// y su actividad pendiente se termina hasta el cierre de la sesión, sin errores de consola ni avisos de guardado.
// Cada estado viene de tests/fixtures/main_b587264_*.json (tools/gen_main_fixtures.js). Se siembra con las rutas de
// perfil del propio servidor (create, list, load, save), igual que browser_days; el simulador es tools/serve_flow_demo.py
// (proveedor simulado, sin Gemini). Falla si:
//  - una pantalla no ofrece ninguna salida para seguir,
//  - aparece un error de consola o de página,
//  - el cierre no llega, o
//  - el estado guardado pierde evidencia, repasos o la meta diaria que tenía main.
const assert = require('node:assert/strict');
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const VIEW = { width: 390, height: 844 };
const RESPUESTA_BIEN = 'bien: el desengrase quita el aceite y el polvo antes del fosfatado.';
const FIXTURES = ['a_reparacion', 'b_confirmacion', 'c_ensenanza', 'd_sesion'];
const NOMBRES = { a_reparacion: 'Sintético A', b_confirmacion: 'Sintético B', c_ensenanza: 'Sintético C', d_sesion: 'Sintético D' };

function loadPlaywright() {
  const errors = [];
  try { return require('playwright'); } catch (e) { errors.push('require("playwright"): ' + e.message.split('\n')[0]); }
  try { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch (e) { errors.push('npm root -g: ' + e.message.split('\n')[0]); }
  console.error('FALLO: Playwright no está disponible, así que la prueba de actualización NO se ejecutó.\n' + errors.join('\n'));
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-actualizar-'));
const db = path.join(tmp, 'actualizar.sqlite3');
let server = null;
function stopServer() { if (server && server.exitCode === null && !server.killed) server.kill('SIGKILL'); }
process.on('exit', () => { stopServer(); fs.rmSync(tmp, { recursive: true, force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServer(); process.exit(130); });

// Arranca el simulador con una base nueva fuera del repo y espera su URL.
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
async function stopAndWait() {
  if (!server) return;
  const done = new Promise(resolve => server.once('exit', resolve));
  server.kill('SIGINT');
  await Promise.race([done, new Promise(r => setTimeout(r, 5000))]);
  if (server.exitCode === null) server.kill('SIGKILL');
  server = null;
}

async function post(url, route, body) {
  const r = await fetch(url + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json();
}

// Crea el perfil sintético con las rutas del servidor y guarda el store de main con la revisión vigente.
async function sembrar(url, nombre, store) {
  await post(url, 'api/profile/create', { name: nombre });
  const lista = await post(url, 'api/profiles/list', {});
  const perfil = (lista.profiles || []).find(x => x.name === nombre);
  assert.ok(perfil, 'no se creó el perfil ' + nombre);
  const cargado = await post(url, 'api/profile/load', { profile_id: perfil.profile_id });
  const r = await post(url, 'api/profile/save', { profile_id: perfil.profile_id, store, expected_revision: cargado.revision });
  assert.ok(r.revision, 'no se pudo sembrar el estado de main: ' + JSON.stringify(r).slice(0, 200));
  return perfil.profile_id;
}
async function leer(url, profileId) {
  return (await post(url, 'api/profile/load', { profile_id: profileId })).store;
}

const btn = (page, name) => page.getByRole('button', { name, exact: true });
async function visibles(page) {
  return page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => (b.disabled ? '[off] ' : '') + b.textContent.trim().slice(0, 40)).join(' | '));
}
async function waitVisible(locator, what, timeout = 20000) {
  try { await locator.first().waitFor({ state: 'visible', timeout }); }
  catch {
    // Se dice qué pantalla era: sin esto, un fallo que solo pasa en GitHub no se puede investigar.
    const pantalla = await locator.page().evaluate(() => { const x = typeof g === 'function' ? g() : null; return document.body.innerText.replace(/\s+/g, ' ').slice(0, 700) + ' || ' + JSON.stringify({ page, busy, mode: x?.session?.mode, node: x?.session?.node, contexto: x?.contextStack?.length, hoy: x?.daily?.plan?.map(b => b.kind + ':' + b.status) }); }).catch(e => String(e));
    throw new Error('no apareció «' + what + '» en ' + timeout + ' ms. Botones visibles: ' + (await visibles(locator.page())) + ' || ' + pantalla);
  }
}

// Termina la actividad pendiente con las respuestas del simulador («bien») hasta la pantalla de cierre.
// Misma lógica que terminarSesion de browser_days: solo pulsa la acción principal de cada pantalla.
async function terminarHastaCierre(page) {
  const cierre = page.locator('.session-close');
  for (let k = 0; k < 120 && !(await cierre.count()); k++) {
    await page.waitForTimeout(300);
    const sig = page.getByRole('button', { name: /^(Siguiente|Continuar|Seguir)$/ }).and(page.locator(':not(.quiet)'));
    if (await sig.count() && await sig.first().isVisible()) { await sig.first().click(); continue; }
    // Confirmación del tema con pendientes: se sigue la ruta (no «Volver a aprender»).
    const ruta = page.getByRole('button', { name: /^Continuar la ruta con pendientes( visibles)?$/ });
    if (await ruta.count() && await ruta.first().isVisible()) { await ruta.first().click(); await page.waitForTimeout(600); continue; }
    for (const name of ['Seguir donde ibas', 'Resuelve un problema escrito', 'Volver al mapa', 'Ahora lo intento', 'Seguir con el tema', 'Empezar', 'Volver a la pregunta', 'Seguir con otro tema']) {
      const b = btn(page, name);
      if (await b.count() && await b.first().isVisible()) { await b.first().click(); await page.waitForTimeout(600); break; }
    }
    if (await page.getByText('No pude preparar la práctica ahora. No se registró nada.').count() && await btn(page, 'Salir').count()) { await btn(page, 'Salir').first().click(); await page.waitForTimeout(600); continue; }
    if (await btn(page, 'Ver el paso').count() && await btn(page, 'Ver el paso').first().isVisible()) {
      await page.locator('textarea:visible:not([disabled])').first().fill(RESPUESTA_BIEN);
      await btn(page, 'Ver el paso').first().click(); await page.waitForTimeout(300); continue;
    }
    if (await btn(page, 'Comprobar que quedó claro').count() && await btn(page, 'Comprobar que quedó claro').first().isVisible()) {
      await btn(page, 'Comprobar que quedó claro').first().click(); await page.waitForTimeout(300); continue;
    }
    const caja = page.locator('textarea:visible:not([disabled])').first();
    // «Encuentra el error»: tras señalar el paso, se escribe cómo quedaría corregido.
    if (await caja.count() && await btn(page, 'Comprobar mi corrección').count() && await btn(page, 'Comprobar mi corrección').first().isVisible()) { await caja.fill(RESPUESTA_BIEN); await btn(page, 'Comprobar mi corrección').first().click(); await page.waitForTimeout(600); continue; }
    if (await caja.count() && await btn(page, 'Responder').count()) { await caja.fill(RESPUESTA_BIEN); await btn(page, 'Responder').click(); await page.waitForTimeout(600); continue; }
    // Hoy: el bloque de hoy se empieza con su botón principal («Empezar · unos N minutos»).
    const empezar = page.getByRole('button', { name: /^Empezar( · unos \d+ minutos)?$/ });
    if (await empezar.count() && await empezar.first().isVisible()) { await empezar.first().click(); await page.waitForTimeout(600); continue; }
    // Práctica de cálculo (la de ancla y la de confirmación): resultado 10 min, como en browser_days.
    const numero = page.getByPlaceholder('Resultado (puedes usar coma decimal)');
    if (await numero.count() && await numero.first().isVisible() && await btn(page, 'Comprobar').count()) {
      await numero.first().fill('10'); await page.getByPlaceholder('Unidad (por ejemplo kg/m²)').fill('min');
      await btn(page, 'Comprobar').click(); await page.waitForTimeout(600); continue;
    }
    // Comprobación de una reparación: se evalúa la etapa escrita («Evaluar esta etapa»).
    if (await caja.count() && await btn(page, 'Evaluar esta etapa').count()) { await caja.fill(RESPUESTA_BIEN); await btn(page, 'Evaluar esta etapa').click(); await page.waitForTimeout(600); continue; }
    const tarjeta = page.locator('button.option-card:not([disabled])').first();
    if (await tarjeta.count() && await btn(page, 'Responder').count()) { await tarjeta.click(); await btn(page, 'Responder').click(); await page.waitForTimeout(600); continue; }
  }
  await waitVisible(cierre, 'pantalla de cierre de la sesión de hoy', 25000);
}

// El plan de hoy lleva práctica en días pares: cada estado se prueba en un día par y en uno impar, sea cual sea la hora
// de la máquina (en GitHub, UTC, ya era «mañana» y el fallo solo se veía allí).
// La paridad es la de dailyDayNumber (día civil desde epoch), no la del día del mes: el 31 y el 1 son ambos impares.
function dailyDayNumberInZone(zona, at = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zona, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(at);
  const n = tipo => Number(parts.find(p => p.type === tipo).value);
  return Math.floor(Date.UTC(n('year'), n('month') - 1, n('day')) / 86400000);
}
function zonasPorDia(at = new Date()) {
  const paridad = {};
  for (const zona of ['America/Monterrey', 'UTC', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
    const dia = dailyDayNumberInZone(zona, at);
    paridad[dia % 2] = paridad[dia % 2] || zona;
  }
  assert.ok(paridad[0] && paridad[1], 'no hay una zona para cada tipo de día');
  return [['par', paridad[0]], ['impar', paridad[1]]];
}

async function main() {
  const { chromium } = loadPlaywright();
  const url = await startServer();
  let browser = null;
  const resultados = [];
  try {
    browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    for (const [dia, zona] of zonasPorDia()) for (const nombreFixture of FIXTURES) {
      const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'main_b587264_' + nombreFixture + '.json'), 'utf8'));
      const nombre = NOMBRES[nombreFixture] + ' ' + dia;
      const goal = fixture.store.goals[0];
      const profileId = await sembrar(url, nombre, fixture.store);
      const antes = {
        evidencia: fixture.store.goals.flatMap(g => (g.events || []).filter(e => e.type === 'EVIDENCE').map(e => e.evidence_id)),
        repasos: fixture.store.goals.flatMap(g => (g.reviews || []).map(r => r.id)),
        meta: (fixture.store.motivation || {}).target,
      };
      const ctx = await browser.newContext({ viewport: VIEW, timezoneId: zona });
      const page = await ctx.newPage();
      const errores = [];
      page.on('console', m => { if (m.type() === 'error') errores.push('consola: ' + m.text()); });
      page.on('pageerror', e => errores.push('página: ' + e.message));
      page.on('response', async r => { if (r.status() >= 400) errores.push('respuesta ' + r.status() + ' ' + new URL(r.url()).pathname + ' ' + (await r.text().catch(() => '')).slice(0, 200)); });
      // Borrador en texto plano de main: la clave lleva el perfil real del servidor, no el del generador.
      for (const [clave, texto] of Object.entries(fixture.local_storage || {})) {
        const nueva = 'ls-draft:' + profileId + ':' + clave.slice(clave.indexOf(':', 'ls-draft:'.length) + 1);
        await page.addInitScript(([k, v]) => { try { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch {} }, [nueva, texto]);
      }
      await page.goto(url);
      // El perfil ya tiene su meta: se abre el perfil y la app muestra Hoy; el resto lo lleva el bucle de cierre.
      const perfil = page.getByRole('button', { name: nombre, exact: true });
      await waitVisible(perfil, 'perfil ' + nombre, 25000);
      await perfil.first().click();
      await waitVisible(page.getByRole('button', { name: 'Hoy', exact: true }), 'Hoy tras abrir ' + nombre, 25000);
      const meta = page.getByRole('button', { name: goal.goal, exact: true }); // la meta guardada, como en browser_days
      await waitVisible(meta, 'meta «' + goal.goal + '» de ' + nombre, 25000);
      await meta.first().click();
      await terminarHastaCierre(page).catch(e => { throw new Error(nombreFixture + ' (día ' + dia + '): ' + e.message); });
      const texto = await page.evaluate(() => document.body.innerText);
      assert.ok(!/No se guardó la memoria|Algo salió mal/.test(texto), nombreFixture + ': aviso de guardado o error visible');
      await page.waitForTimeout(800); // deja que el guardado en segundo plano termine
      assert.deepEqual(errores, [], nombreFixture + ': errores de consola');
      await ctx.close();

      // Lo que main guardó sigue: evidencia, repasos y meta diaria (el cierre añade, no quita).
      const despues = await leer(url, profileId);
      const evidenciaDespues = new Set(despues.goals.flatMap(g => (g.events || []).filter(e => e.type === 'EVIDENCE').map(e => e.evidence_id)));
      const perdida = antes.evidencia.filter(id => !evidenciaDespues.has(id));
      assert.deepEqual(perdida, [], nombreFixture + ': se perdió evidencia de main');
      const repasosDespues = new Set(despues.goals.flatMap(g => (g.reviews || []).map(r => r.id)));
      assert.deepEqual(antes.repasos.filter(id => !repasosDespues.has(id)), [], nombreFixture + ': se perdieron repasos');
      if (antes.meta !== undefined) assert.equal((despues.motivation || {}).target, antes.meta, nombreFixture + ': la meta diaria cambió');
      resultados.push(nombreFixture + ' (día ' + dia + '): cierre alcanzado, ' + antes.evidencia.length + ' evidencias y ' + antes.repasos.length + ' repasos conservados');
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    await stopAndWait();
  }
  for (const r of resultados) console.log('OK ' + r);
  console.log('browser_actualizar: ' + resultados.length + ' estados de origin/main terminados hasta el cierre');
}

main().catch(error => { console.error('FALLO browser_actualizar: ' + (error && error.message || error)); process.exit(1); });
