// browser_walk_v1 (lote 2f, punto 13): persona impredecible en un Chromium real (390×844) contra
// tools/serve_flow_demo.py (proveedor simulado; sin Gemini). Con semilla fija toca botones visibles al azar con pesos:
// bien / mal / «No sé» / salir / volver / recargar / dejar el tema / Mi camino / avanzar el reloj un día / otro botón.
// Falla si: una pantalla no ofrece ninguna acción útil; el mismo encabezado y pregunta 4 veces seguidas sin explicación
// nueva; hay un error visible de la app («inválido», «Propósito», excepción o error de consola); 45 toques de estudio
// seguidos sin llegar a un cierre; o la racha sube sin una respuesta nueva.
// Imprime la semilla y los últimos 15 toques al fallar.
// Variables: WALK_SEEDS (nº de semillas, CI 6), WALK_TOUCHES (toques por semilla, CI 60), WALK_SEED0 (primera semilla).
// A mano, 40 semillas × 150 toques: WALK_SEEDS=40 WALK_TOUCHES=150 node tests/browser_walk.test.js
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
const DAY = 86400000;
const SEEDS = Number(process.env.WALK_SEEDS || 6);
const TOUCHES = Number(process.env.WALK_TOUCHES || 60);
const SEED0 = Number(process.env.WALK_SEED0 || 1);
const STUDY_LIMIT = 45;
const SAME_LIMIT = 4;

function loadPlaywright() {
  const errors = [];
  try { return require('playwright'); } catch (e) { errors.push('require("playwright"): ' + e.message.split('\n')[0]); }
  try { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch (e) { errors.push('npm root -g: ' + e.message.split('\n')[0]); }
  console.error('FALLO: Playwright no está disponible, así que el recorrido impredecible NO se ejecutó.\n' + errors.join('\n'));
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
    s.on('error', reject);
  });
}

// Generador determinista (mulberry32): la misma semilla da el mismo recorrido.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-walk-'));
let server = null;
function stopServer() { if (server && server.exitCode === null && !server.killed) server.kill('SIGKILL'); }
process.on('exit', () => { stopServer(); fs.rmSync(tmp, { recursive: true, force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServer(); process.exit(130); });

// Arranca (o reinicia en el mismo puerto, para conservar el origen y el almacenamiento) el simulador.
async function startServer(port, db, extra) {
  const proc = spawn(PYTHON, ['tools/serve_flow_demo.py', '--db', db, '--port', String(port), ...extra], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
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
}

const btn = (page, name) => page.getByRole('button', { name, exact: true });

// Foto de lo visible: textos, botones activos y textareas/opciones que aceptan una respuesta.
async function snapshot(page) {
  return page.evaluate(() => {
    const vis = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
    const texts = [...document.querySelectorAll('h1,h2,h3,p,small,label,summary,.verdict')].filter(vis).map(e => e.textContent.trim()).filter(Boolean);
    const buttons = [...document.querySelectorAll('button')].filter(b => vis(b) && !b.disabled).map(b => b.textContent.trim());
    const answerable = [...document.querySelectorAll('textarea')].some(e => vis(e) && !e.disabled) || [...document.querySelectorAll('button.option-card')].some(b => vis(b) && !b.disabled) || [...document.querySelectorAll('button')].some(b => vis(b) && !b.disabled && /^(Responder|Enviar mi respuesta|Comprobar)$/.test(b.textContent.trim()));
    const study = Boolean(document.querySelector('.study-menu'));
    const closing = texts.some(t => /^Listo por hoy|^Hoy trabajaste|^Hoy no respondiste/.test(t));
    const racha = texts.map(t => /[Rr]acha[^0-9]{0,12}(\d+)/.exec(t)).find(Boolean);
    const question = texts.find(t => /\?$/.test(t)) || '';
    const heading = texts.find(t => /^(Desengrase|Fosfatado|Secado|Carga|Pintura|Pintar|Repaso|Práctica|Beto|Caso)/.test(t)) || texts[0] || '';
    return { texts, buttons, answerable, study, closing, racha: racha ? Number(racha[1]) : null, question, heading, error: texts.find(t => /inválido|Propósito/.test(t)) || null };
  });
}

// Acción con peso: se elige entre los botones visibles y campos respondibles de la pantalla actual.
const PESOS = [['bien', 22], ['mal', 18], ['nosé', 8], ['salir', 5], ['volver', 5], ['recargar', 4], ['dejar', 5], ['camino', 5], ['dia', 3], ['otro', 25]];

function elegirAccion(r, snap) {
  const total = PESOS.reduce((a, [, w]) => a + w, 0);
  let x = r() * total;
  for (const [nombre, w] of PESOS) { if ((x -= w) < 0) return nombre; }
  return 'otro';
}

// Ejecuta una acción. Devuelve una descripción corta para el registro o null si no se pudo hacer nada.
async function ejecutar(page, accion, r, ctl) {
  const snap = await snapshot(page);
  const clicarVisible = async (nombre) => {
    // Lote 2f 13: el primer botón con ese nombre puede estar oculto (otra pantalla); se usa el primero visible y habilitado.
    const b = btn(page, nombre), n = await b.count();
    for (let i = 0; i < n; i++) { const el = b.nth(i); if (await el.isVisible() && await el.isEnabled()) { await el.click(); return true; } }
    return false;
  };
  const responder = async texto => {
    const caja = page.locator('textarea:not([disabled])').first();
    if (await caja.count() && await caja.isVisible()) {
      await caja.fill(texto);
      for (const n of ['Responder', 'Enviar mi respuesta', 'Comprobar']) { if (await clicarVisible(n)) return true; }
      return false;
    }
    const ops = page.locator('button.option-card:not([disabled])');
    if (await ops.count()) {
      const k = Math.floor(r() * (await ops.count()));
      await ops.nth(k).click();
      return await clicarVisible('Responder');
    }
    return false;
  };
  const menuClic = async nombre => {
    if (await clicarVisible(nombre)) return true;
    const sum = page.locator('.study-menu > summary');
    if (await sum.count() && await sum.isVisible()) {
      await sum.click();
      const ok = await clicarVisible(nombre);
      if (!ok) await sum.click();
      return ok;
    }
    return false;
  };
  switch (accion) {
    case 'bien': return (await responder('bien: el desengrase quita el aceite y el polvo antes del fosfatado.')) ? 'bien' : null;
    case 'mal': return (await responder('mal: no lo tengo claro, creo que la pieza no necesita limpieza.')) ? 'mal' : null;
    case 'nosé': return (await clicarVisible('No sé') || await clicarVisible('No sé; enséñamelo') || await clicarVisible('No sé; muéstramelo') || await clicarVisible('No sé; enséñamelo')) ? 'no sé' : null;
    case 'salir': return (await menuClic('Salir a Hoy')) ? 'salir a Hoy' : null;
    case 'volver': return (await clicarVisible('Hoy') || await clicarVisible('Terminar')) ? 'volver a Hoy' : null;
    case 'recargar': await page.reload(); await page.waitForTimeout(800); return 'recargar';
    case 'dejar': return (await menuClic('Dejar este tema por ahora')) ? 'dejar el tema' : null;
    case 'camino': { const tab = page.locator('nav.app-tabs').getByRole('button', { name: 'Mi camino', exact: true }); if (await tab.count() && await tab.isVisible()) { await tab.click(); return 'Mi camino'; } return null; }
    case 'dia': {
      ctl.dias += 1;
      await reiniciarReloj(ctl);
      return 'avanzar el reloj a +' + ctl.dias + ' día(s)';
    }
    default: {
      // Otro botón visible al azar (no las acciones de respuesta de arriba, que ya tienen su peso).
      const candidatos = snap.buttons.filter(t => !/^(Responder|Comprobar|Enviar mi respuesta)$/.test(t));
      if (!candidatos.length) return null;
      // Lote 2f 13: la persona que avanza pulsa con más frecuencia la salida hacia delante (Siguiente, Continuar, Seguir, Empezar, Terminar).
      const adelante = candidatos.filter(t => /^(Siguiente|Continuar|Seguir|Empezar|Terminar|Volver a la pregunta|Saltar la comprobación)$/.test(t));
      const lista = adelante.length && r() < 0.6 ? adelante : candidatos;
      const nombre = lista[Math.floor(r() * lista.length)];
      if (await clicarVisible(nombre)) return 'botón «' + nombre + '»';
      return null;
    }
  }
}

// Reinicia el simulador con el reloj adelantado (mismo puerto y base) y desplaza el reloj del cliente.
async function reiniciarReloj(ctl) {
  await stopAndWait(ctl.proc);
  ctl.proc = await startServer(ctl.port, ctl.db, ['--resume', '--clock-days', String(ctl.dias)]);
  await ctl.page.evaluate(d => { window.__walkDayOffset = d * 86400000; }, ctl.dias);
  await ctl.page.reload();
  await ctl.page.waitForTimeout(800);
}

// Perfil nuevo → meta → diagnóstico contestado (bien) → primer día.
async function primerDia(page, url) {
  await page.getByRole('textbox').first().fill('Recorrido ' + Date.now());
  await btn(page, 'Crear perfil').click();
  await page.waitForSelector('text=Empezar ruta', { timeout: 20000 });
  await page.locator('select').first().selectOption({ index: 1 });
  await page.getByPlaceholder('Ej. Entender el tratamiento superficial').fill(GOAL);
  await btn(page, 'Empezar ruta').click();
  await btn(page, DIAG_BUTTON).waitFor({ timeout: 60000 });
  await btn(page, DIAG_BUTTON).click();
  const key = await (await fetch(url + '__respuestas')).json();
  const correcta = page.locator('button:not([disabled])', { hasText: new RegExp(key.diagnostico_correcto.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')) });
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

// Una semilla: recorre TOUCHES toques y comprueba las reglas. Devuelve null si pasa o un texto con el motivo.
async function recorrer(browser, seed) {
  const r = rng(seed);
  const port = await freePort();
  const db = path.join(tmp, 'walk-' + seed + '.sqlite3');
  const proc = await startServer(port, db, []);
  const url = 'http://127.0.0.1:' + port + '/';
  const ctx = await browser.newContext({ viewport: VIEW });
  await ctx.addInitScript(() => {
    // Reloj del cliente desplazable: window.__walkDayOffset (en ms) se suma a Date.now y a new Date().
    const Real = Date;
    class Shifted extends Real {
      constructor(...a) { if (a.length === 0) super(Real.now() + (window.__walkDayOffset || 0)); else super(...a); }
      static now() { return Real.now() + (window.__walkDayOffset || 0); }
    }
    window.Date = Shifted;
  });
  const page = await ctx.newPage();
  if (process.env.WALK_DEBUG) page.on('console', m => { if (m.text().startsWith('DBG_')) console.log(m.text()); });
  const problemas = [];
  page.on('pageerror', e => problemas.push('excepción en la página: ' + e.message + (process.env.WALK_DEBUG ? ' @ ' + (e.stack || '').split('\n').slice(1, 4).join(' ') : '')));
  // Solo cuentan las excepciones de JavaScript y los errores del simulador. Un mensaje de validación del formulario
  // («Elige desde dónde empiezas.») lo registra la app al mostrarlo a la persona y no es un fallo.
  page.on('console', m => { if (m.type() === 'error' && /TypeError|ReferenceError|SyntaxError|is not a function|Cannot read|undefined|NaN|DEMO:/.test(m.text())) problemas.push('error de consola: ' + m.text().slice(0, 160)); });
  const registro = [];
  const ctl = { proc, port, db, dias: 0, page };
  let estudioSeguido = 0, mismoSeguido = 0, ultimoMismo = '', ultimaRespuesta = false, rachaAnterior = null, respondioDesdeRacha = true;
  let motivo = null;
  try {
    await page.goto(url);
    await primerDia(page, url);
    for (let k = 0; k < TOUCHES; k++) {
      const snap0 = await snapshot(page);
      if (!snap0.buttons.length && !snap0.answerable) { motivo = 'pantalla sin ninguna acción útil'; break; }
      if (snap0.error) { motivo = 'error visible de la app: «' + snap0.error + '»'; break; }
      // Estudio sin cierre: 45 toques de estudio seguidos (cuando la persona solo avanza) sin llegar a un cierre.
      if (snap0.study && !snap0.closing) estudioSeguido += 1; else estudioSeguido = 0;
      if (estudioSeguido > STUDY_LIMIT) {
        const est = await page.evaluate(() => { try { const x = g(); const c = dailyCurrent(x); return JSON.stringify({ modo: x.session.mode, nodo: x.session.node, direct: Boolean(x.session.direct), rung: x.session.direct ? x.session.direct.rung : null, bloque: c && c.kind, bloque_estado: c && c.status }); } catch (e) { return 'sin estado'; } }).catch(() => '');
        motivo = STUDY_LIMIT + ' toques de estudio seguidos sin llegar a un cierre · estado ' + est + ' · pantalla: «' + snap0.heading + '» · ' + snap0.texts.slice(0, 5).join(' | ').slice(0, 300) + ' · botones: ' + snap0.buttons.slice(0, 10).join(' | ') + ' · pregunta: ' + String(snap0.question || '').slice(0, 120) + ' · contestable: ' + snap0.answerable;
        break;
      }
      // Mismo encabezado y pregunta varias veces seguidas después de responder, sin explicación nueva.
      const firma = snap0.heading + ' | ' + snap0.question;
      if (snap0.question && firma === ultimoMismo && ultimaRespuesta) { mismoSeguido += 1; } else if (firma !== ultimoMismo) { mismoSeguido = 0; }
      ultimoMismo = firma;
      ultimaRespuesta = false;
      if (mismoSeguido >= SAME_LIMIT) { motivo = 'el mismo encabezado y la misma pregunta ' + (SAME_LIMIT + 1) + ' veces seguidas: «' + snap0.question + '»'; break; }
      // La racha sube sin una respuesta nueva.
      if (snap0.racha !== null && rachaAnterior !== null && snap0.racha > rachaAnterior && !respondioDesdeRacha) {
        // La racha solo puede subir si hay una respuesta de estudio hoy (2d 6: cerrar un día con una respuesta propia lo cuenta).
        // Se mira en la app, no en el recorrido: sin respuesta de hoy, la subida es un fallo.
        const diag = await page.evaluate(() => { try { const s0 = localDayStart(now()); return { respuestas_hoy: studyAnswers(store, s0, localDayAfter(s0)), cerrado_hoy: closedSessionDays(store).has(s0) }; } catch (e) { return null; } }).catch(() => null);
        if (!diag || diag.respuestas_hoy === 0) { motivo = 'la racha sube sin respuesta de hoy (' + rachaAnterior + ' → ' + snap0.racha + ')' + (diag ? ' · respuestas hoy 0, cerrado ' + diag.cerrado_hoy : ''); break; }
      }
      if (snap0.racha !== null) { rachaAnterior = snap0.racha; respondioDesdeRacha = false; }
      const accion = elegirAccion(r, snap0);
      const hecho = await ejecutar(page, accion, r, ctl);
      registro.push(k + ': ' + accion + (hecho ? ' → ' + hecho : ' (sin efecto)'));
      if (hecho && /^(bien|mal|no sé)$/.test(hecho)) { respondioDesdeRacha = true; ultimaRespuesta = true; }
      await page.waitForTimeout(350);
      if (problemas.length) {
        const t = await snapshot(page);
        const estado = process.env.WALK_DEBUG ? await page.evaluate(() => { try { const x = g(); return JSON.stringify({ mode: x.session.mode, node: x.session.node, direct: Boolean(x.session.direct), daily: dailyCurrent(x) && dailyCurrent(x).kind }); } catch (e) { return 'sin estado: ' + e.message; } }).catch(() => '') : '';
        motivo = problemas[0] + ' · visible: ' + t.texts.slice(0, 6).join(' | ').slice(0, 300) + (estado ? ' · estado ' + estado : '');
        break;
      }
    }
    // Lo visible al final sirve para el registro.
    const fin = await snapshot(page);
    if (!motivo && !fin.buttons.length && !fin.answerable) motivo = 'al final, pantalla sin ninguna acción útil';
  } catch (e) {
    motivo = motivo || ('el recorrido se detuvo: ' + e.message.split('\n')[0]);
  } finally {
    await ctx.close();
    await stopAndWait(ctl.proc);
  }
  return { motivo, registro, toques: registro.length };
}

async function main() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const t0 = Date.now();
  const fallos = [];
  try {
    for (let i = 0; i < SEEDS; i++) {
      const seed = SEED0 + i;
      const res = await recorrer(browser, seed);
      console.log('semilla ' + seed + ': ' + res.toques + ' toques' + (res.motivo ? ' · FALLO: ' + res.motivo : ' · OK'));
      if (res.motivo) {
        fallos.push(seed);
        console.log('  últimos 15 toques:\n    ' + res.registro.slice(-15).join('\n    '));
      }
    }
  } finally {
    await browser.close();
  }
  console.log('browser_walk_v1: ' + (SEEDS - fallos.length) + '/' + SEEDS + ' semillas OK en ' + Math.round((Date.now() - t0) / 1000) + ' s' + (fallos.length ? ' · fallaron: ' + fallos.join(', ') : ''));
  assert.deepEqual(fallos, [], 'semillas con fallos del recorrido impredecible: ' + fallos.join(', '));
  console.log('browser_walk_v1: OK');
}

main().catch(e => { console.error('FALLO browser_walk: ' + e.message); process.exit(1); });
