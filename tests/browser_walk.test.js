// browser_walk_v1 (lote 2f 13; lote 4 punto 8): persona impredecible en un Chromium real (390×844) contra
// tools/serve_flow_demo.py (proveedor simulado; sin Gemini). Con semilla fija toca botones visibles al azar con pesos:
// bien / mal / «No sé» / salir / volver / recargar / dejar el tema / Mi camino / avanzar el reloj un día / Tengo prisa /
// misión / trabajarlo a fondo / otro botón.
// Lote 4 punto 8, reglas:
//  - Solo cuenta como toque EFECTIVO el que cambia algo (pantalla, texto, aviso, foco hacia un campo o la URL). Una acción
//    que no se puede hacer se sustituye por otra que sí se puede: nunca se pierde un toque.
//  - Lo que la persona ve son solo elementos visibles de verdad (checkVisibility) y habilitados: un botón dentro del menú
//    «⋯» cerrado no cuenta como visible.
//  - Regla de la app: un botón visible y habilitado que al tocarlo no cambia nada (ni pantalla, ni foco, ni aviso) es un fallo.
//    Pulsar la pestaña en la que ya estás no cuenta como botón que deba cambiar algo: no se ofrece como acción.
//  - Los toques de estudio (45 seguidos sin cierre) se reinician al salir, volver, dejar el tema, cambiar de camino o de día.
// Falla si: una pantalla no ofrece ninguna acción útil; el mismo encabezado y pregunta 4 veces seguidas sin explicación nueva;
// hay un error visible de la app («inválido», «Propósito», excepción o error de consola); 45 toques de estudio efectivos seguidos
// sin llegar a un cierre; la racha sube sin respuesta de hoy; o un botón visible y habilitado no cambia nada.
// Imprime por semilla: toques efectivos, respuestas, fallos, cierres, días, pantallas distintas y cobertura; al fallar, los últimos 15.
// Variables: WALK_SEEDS (nº de semillas, CI 6), WALK_TOUCHES (toques EFECTIVOS por semilla, CI 60), WALK_SEED0 (primera semilla).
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
const CHANGE_WAIT_MS = 4000;
const RESPONDER = /^(Responder|Enviar mi respuesta|Comprobar)$/;
const FONDO = 'Trabajarlo a fondo (unos 5 minutos)';
// Cobertura que pide el lote 4 punto 8: lo que la persona llega a ver o usar en un recorrido.
const COBERTURA = ['enseñanza directa', 'segundo fallo', 'a fondo', 'repaso', 'práctica', 'Tengo prisa', 'misión', 'meta casi terminada'];
// Si en una semilla el cierre no llega, el recorrido de esa semilla falla por estudio sin cierre; esta fracción mide «casi todas».
const CIERRE_MIN_SHARE = 0.9;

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

// Lo que la persona ve y puede tocar. Se ejecuta dentro de la página: no puede usar nada de Node.
// checkVisibility cubre display, content-visibility y visibility: un botón dentro del «⋯» cerrado no es visible.
function estadoVisible() {
  const RE_RESP = /^(Responder|Enviar mi respuesta|Comprobar)$/;
  const vis = e => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
  const enab = e => vis(e) && !e.disabled && e.getAttribute('aria-disabled') !== 'true';
  const texts = [...document.querySelectorAll('h1,h2,h3,p,small,label,summary,.verdict')].filter(vis).map(e => e.textContent.trim()).filter(Boolean);
  const todos = [...document.querySelectorAll('button')];
  // aria-current="page" marca la sección en la que ya estás (la pestaña activa): pulsarla no cambia nada por diseño,
  // así que no es una acción que la persona pueda elegir ni un botón que deba cambiar algo.
  // La opción ya elegida (is-selected) tampoco: volver a elegirla no cambia nada, igual que la pestaña activa.
  const buttons = todos.filter(b => enab(b) && b.getAttribute('aria-current') !== 'page' && !b.classList.contains('is-selected')).map(b => b.textContent.trim());
  const menuSum = document.querySelector('.study-menu > summary');
  const menuVisible = Boolean(menuSum && vis(menuSum));
  const menu = [...document.querySelectorAll('.study-menu button')].map(b => b.textContent.trim());
  const respVis = todos.some(b => vis(b) && RE_RESP.test(b.textContent.trim()));
  const respEnab = todos.some(b => enab(b) && RE_RESP.test(b.textContent.trim()));
  const caja = [...document.querySelectorAll('textarea')].some(enab);
  const opcion = [...document.querySelectorAll('button.option-card')].some(enab);
  const tabs = [...document.querySelectorAll('nav.app-tabs button')];
  const tabEl = name => tabs.find(b => b.textContent.trim() === name);
  const tabVisible = name => { const t = tabEl(name); return Boolean(t && vis(t) && enab(t)); };
  const tabActual = name => { const t = tabEl(name); return Boolean(t && t.getAttribute('aria-current') === 'page'); };
  const planItems = document.querySelectorAll('.plan-list > li').length;
  // Selección de una opción: cambia la clase y aria-pressed (la opción elegida se marca); no cambia el texto.
  const seleccion = [...document.querySelectorAll('button.option-card')].map(b => b.className + '|' + (b.getAttribute('aria-pressed') || '')).join(';');
  // Interruptores y campos: el valor que la persona ve en un campo, y los botones marcados (aria-pressed).
  const valores = [...document.querySelectorAll('textarea,input')].filter(vis).map(e => e.value || '').join('\u0001');
  const marcados = todos.filter(b => vis(b) && b.getAttribute('aria-pressed') === 'true').map(b => b.textContent.trim()).join('|');
  const aviso = (document.getElementById('status')?.textContent || '').trim();
  // Foco: cuántas veces el foco ha entrado en un campo (lo cuenta un listener de la página). Tocar un botón enfoca el
  // botón, no un campo, así que solo el foco que se lleva a un campo cuenta como efecto.
  const foco = window.__walkFoco || 0;
  const portapapeles = window.__walkPortapapeles || 0;
  // Zoom y arrastre del mapa: el SVG cambia su transform (no es texto ni botón).
  const vista = (document.querySelector('.network-viewport [transform]')?.getAttribute('transform')) || '';
  const study = Boolean(document.querySelector('.study-menu'));
  const closing = texts.some(t => /^Listo por hoy|^Hoy trabajaste|^Hoy no respondiste/.test(t));
  const racha = texts.map(t => /[Rr]acha[^0-9]{0,12}(\d+)/.exec(t)).find(Boolean);
  const question = texts.find(t => /\?$/.test(t)) || '';
  const heading = texts.find(t => /^(Desengrase|Fosfatado|Secado|Carga|Pintura|Pintar|Repaso|Práctica|Beto|Caso|Misión)/.test(t)) || texts[0] || '';
  const error = texts.find(t => /inválido|Propósito/.test(t)) || null;
  const answerable = (caja && respEnab) || (opcion && respVis);
  return {
    texts, buttons, menu, menuVisible, respVis, respEnab, caja, opcion, answerable, aviso, foco, portapapeles, vista, seleccion, valores, marcados, study, closing,
    camino: tabVisible('Mi camino'), caminoActual: tabActual('Mi camino'), hoyVisible: tabVisible('Hoy'), hoyActual: tabActual('Hoy'),
    planItems, racha: racha ? Number(racha[1]) : null, question, heading, error, url: location.pathname + location.search
  };
}
async function leerPantalla(page) {
  return page.evaluate(estadoVisible);
}

// Lo que cambia tras un toque: textos, botones, aviso, foco en un campo y la ruta. Si no cambia nada, el toque no tuvo efecto.
function clave(s) { return JSON.stringify([s.texts, s.buttons, s.menuVisible, s.aviso, s.foco, s.portapapeles, s.vista, s.seleccion, s.valores, s.marcados, s.url]); }

// Acciones con peso. Las que no se pueden hacer en la pantalla actual no se eligen (ver factibles).
// Botones dentro de una misión (oferta ya abierta, predicción, reporte, salida): la persona los usa al hacer la misión.
const MISION_DENTRO = /^(Guardar mi predicción|Contarlo|Dejar esta misión|Saltar|Otra|Ahora no|Ya la hice · |Guardar lo que viste|Guardar explicación|Guardar como caso|Listo|Volver a Hoy|La hago)$|^Ya la hice · /;
// Botones que entregan algo a otra app (el calendario del teléfono). El recorrido no los pulsa: su efecto está fuera de la página
// y, en el navegador de la prueba, deja la página sin responder a los toques siguientes (ver docs/validation.md).
const SALIDAS_FUERA = ['Añadir a mi calendario'];
const PESOS = [
  ['bien', 20], ['mal', 15], ['nosé', 6], ['salir', 5], ['volver', 4], ['recargar', 3], ['dejar', 4], ['camino', 4], ['dia', 3],
  ['prisa', 4], ['mision', 4], ['mision2', 4], ['fondo', 4], ['otro', 24]
];

// Qué puede hacer la persona en esta pantalla, según lo visible y habilitado.
function factibles(s) {
  const f = new Set(['recargar', 'dia']);
  if (s.answerable) { f.add('bien'); f.add('mal'); }
  if (s.buttons.some(t => /^No sé/.test(t))) f.add('nosé');
  if (s.buttons.includes('Salir a Hoy') || (s.menuVisible && s.menu.includes('Salir a Hoy'))) f.add('salir');
  if (s.buttons.includes('Terminar') || (s.hoyVisible && !s.hoyActual)) f.add('volver');
  if (s.buttons.includes('Dejar este tema por ahora') || (s.menuVisible && s.menu.includes('Dejar este tema por ahora'))) f.add('dejar');
  if (s.camino && !s.caminoActual) f.add('camino');
  if (s.buttons.includes('Tengo prisa')) f.add('prisa');
  if (s.buttons.some(t => /^(Ver misión · 5 min|La hago|Misión en curso: )/.test(t))) f.add('mision');
  if (s.buttons.includes(FONDO)) f.add('fondo');
  if (s.buttons.some(t => MISION_DENTRO.test(t))) f.add('mision2');
  if (s.buttons.some(t => !RESPONDER.test(t))) f.add('otro');
  return f;
}

function elegirAccion(r, posibles) {
  const pesos = PESOS.filter(([n]) => posibles.has(n));
  const total = pesos.reduce((a, [, w]) => a + w, 0);
  let x = r() * total;
  for (const [nombre, w] of pesos) { if ((x -= w) < 0) return nombre; }
  return pesos[pesos.length - 1][0];
}

// Ejecuta una acción. Devuelve una descripción corta si se pulsó algo, o null si no se pudo hacer (no cuenta como toque).
async function ejecutar(page, accion, r, ctl, snap) {
  const clicarVisible = async (nombre) => {
    const b = btn(page, nombre), n = await b.count();
    for (let i = 0; i < n; i++) { const el = b.nth(i); if (await el.isVisible() && await el.isEnabled()) { await el.click(); return true; } }
    return false;
  };
  const clicarPatron = async (re) => {
    const b = page.getByRole('button'), n = await b.count();
    for (let i = 0; i < n; i++) {
      const el = b.nth(i);
      const t = (await el.textContent() || '').trim();
      if (re.test(t) && await el.isVisible() && await el.isEnabled()) { await el.click(); return t; }
    }
    return null;
  };
  const responder = async texto => {
    const caja = page.locator('textarea:not([disabled])').first();
    if (await caja.count() && await caja.isVisible()) {
      await caja.fill(texto);
      for (const n of ['Responder', 'Enviar mi respuesta', 'Comprobar']) { if (await clicarVisible(n)) return true; }
      return false;
    }
    // Una opción distinta de la ya elegida (volver a elegir la misma no cambia nada).
    const ops = page.locator('button.option-card:not([disabled]):not(.is-selected)');
    const n = await ops.count();
    if (n) {
      const el = ops.nth(Math.floor(r() * n));
      if (!(await el.isVisible())) return false;
      await el.click();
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
    case 'nosé': {
      for (const n of ['No sé', 'No sé; enséñamelo', 'No sé; muéstramelo']) { if (await clicarVisible(n)) return 'no sé'; }
      return null;
    }
    case 'salir': return (await menuClic('Salir a Hoy')) ? 'salir a Hoy' : null;
    case 'volver': return (await clicarVisible('Terminar') || await clicarVisible('Hoy')) ? 'volver a Hoy' : null;
    case 'recargar': await page.reload(); await page.waitForTimeout(800); return 'recargar';
    case 'dejar': return (await menuClic('Dejar este tema por ahora')) ? 'dejar el tema' : null;
    case 'camino': {
      const tab = page.locator('nav.app-tabs').getByRole('button', { name: 'Mi camino', exact: true });
      if (await tab.count() && await tab.isVisible() && await tab.isEnabled()) { await tab.click(); return 'Mi camino'; }
      return null;
    }
    case 'prisa': return (await clicarVisible('Tengo prisa')) ? 'Tengo prisa' : null;
    case 'mision': {
      const t = await clicarPatron(/^(Ver misión · 5 min|La hago|Misión en curso: )/);
      return t ? 'misión «' + t + '»' : null;
    }
    case 'mision2': {
      const t = await clicarPatron(MISION_DENTRO);
      return t ? 'misión: «' + t + '»' : null;
    }
    case 'fondo': return (await clicarVisible(FONDO)) ? 'trabajarlo a fondo' : null;
    case 'dia': {
      ctl.dias += 1;
      await reiniciarReloj(ctl);
      return 'avanzar el reloj a +' + ctl.dias + ' día(s)';
    }
    default: {
      // Otro botón visible y habilitado al azar (las acciones de respuesta ya tienen su peso).
      // Las salidas a otra app (SALIDAS_FUERA) no se eligen: su efecto está fuera de la página y deja la página en otro estado.
      const candidatos = snap.buttons.filter(t => !RESPONDER.test(t) && !SALIDAS_FUERA.includes(t));
      if (!candidatos.length) return null;
      // La persona que avanza pulsa con más frecuencia la salida hacia delante (Siguiente, Continuar, Seguir, Empezar, Terminar).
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

// Espera a que algo cambie tras el toque: la pantalla, o un diálogo nativo (confirm) que la persona ve y cancela.
// Devuelve false si, pasado el plazo, nada ha cambiado.
async function huboCambio(page, antes, dialogoNuevo) {
  const limite = Date.now() + CHANGE_WAIT_MS;
  while (Date.now() < limite) {
    if (dialogoNuevo()) return true;
    if (clave(await leerPantalla(page)) !== antes) return true;
    await page.waitForTimeout(150);
  }
  return false;
}

// Estado de la app (sesión) para la cobertura. Si la app no tiene meta abierta, no hay estado.
async function estadoApp(page) {
  return page.evaluate(() => { try { const s = g().session; return { mode: s.mode, direct: Boolean(s.direct), short: Boolean(s.short_offer) }; } catch (e) { return null; } }).catch(() => null);
}

// Una semilla: recorre TOUCHES toques EFECTIVOS y comprueba las reglas. Devuelve el motivo del fallo (o null) y el resumen.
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
    window.__walkFoco = 0;
    // Escrituras en el portapapeles: un «Copiar» cambia algo fuera de la página (como una descarga).
    window.__walkPortapapeles = 0;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      const escribir = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = (t) => { window.__walkPortapapeles += 1; return escribir(t); };
    }
    document.addEventListener('focusin', e => { if (['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target.tagName)) window.__walkFoco += 1; }, true);
  });
  const page = await ctx.newPage();
  if (process.env.WALK_DEBUG) page.on('console', m => { if (m.text().startsWith('DBG_')) console.log(m.text()); });
  const problemas = [];
  page.on('pageerror', e => problemas.push('excepción en la página: ' + e.message + (process.env.WALK_DEBUG ? ' @ ' + (e.stack || '').split('\n').slice(1, 4).join(' ') : '')));
  // Solo cuentan las excepciones de JavaScript y los errores del simulador. Un mensaje de validación del formulario
  // («Elige desde dónde empiezas.») lo registra la app al mostrarlo a la persona y no es un fallo.
  page.on('console', m => { if (m.type() === 'error' && /TypeError|ReferenceError|SyntaxError|is not a function|Cannot read|undefined|NaN|DEMO:/.test(m.text())) problemas.push('error de consola: ' + m.text().slice(0, 160)); });
  // Los diálogos nativos (confirm de «Eliminar», «Borrar caso»…) se cancelan: la persona dice que no, y no se borra nada.
  // Una descarga («Descargar informe») es un efecto: el archivo sale de la app. Ambos cuentan como efecto del toque.
  let dialogos = 0;
  page.on('dialog', d => { dialogos += 1; d.dismiss().catch(() => {}); });
  page.on('download', d => { dialogos += 1; d.cancel?.().catch?.(() => {}); });
  const registro = [];
  const ctl = { proc, port, db, dias: 0, page };
  const res = { efectivos: 0, sinEfecto: 0, respuestas: 0, fallos: 0, cierres: 0, pantallas: new Set(), cubre: new Set() };
  let estudioSeguido = 0, mismoSeguido = 0, ultimoMismo = '', ultimaRespuesta = false, rachaAnterior = null, respondioDesdeRacha = true;
  let cerrado = false, intentos = 0;
  let motivo = null;
  try {
    await page.goto(url);
    await primerDia(page, url);
    while (res.efectivos < TOUCHES) {
      intentos += 1;
      if (intentos > TOUCHES * 8) { motivo = 'no se encontró ninguna acción que surtiera efecto en ' + (intentos - 1) + ' intentos'; break; }
      const snap0 = await leerPantalla(page);
      if (!snap0.buttons.length && !snap0.answerable && !snap0.menuVisible) { motivo = 'pantalla sin ninguna acción útil'; break; }
      if (snap0.error) { motivo = 'error visible de la app: «' + snap0.error + '»'; break; }
      if (estudioSeguido > STUDY_LIMIT) {
        const est = await page.evaluate(() => { try { const x = g(); const c = dailyCurrent(x); return JSON.stringify({ modo: x.session.mode, nodo: x.session.node, direct: Boolean(x.session.direct), rung: x.session.direct ? x.session.direct.rung : null, bloque: c && c.kind, bloque_estado: c && c.status }); } catch (e) { return 'sin estado'; } }).catch(() => '');
        motivo = STUDY_LIMIT + ' toques de estudio efectivos seguidos sin llegar a un cierre · estado ' + est + ' · pantalla: «' + snap0.heading + '» · ' + snap0.texts.slice(0, 5).join(' | ').slice(0, 300) + ' · botones: ' + snap0.buttons.slice(0, 10).join(' | ') + ' · pregunta: ' + String(snap0.question || '').slice(0, 120) + ' · contestable: ' + snap0.answerable;
        break;
      }
      // Mismo encabezado y pregunta varias veces seguidas después de responder, sin explicación nueva.
      const firma = snap0.heading + ' | ' + snap0.question;
      if (snap0.question && firma === ultimoMismo && ultimaRespuesta) { mismoSeguido += 1; } else if (firma !== ultimoMismo) { mismoSeguido = 0; }
      ultimoMismo = firma;
      ultimaRespuesta = false;
      if (mismoSeguido >= SAME_LIMIT) { motivo = 'el mismo encabezado y la misma pregunta ' + (SAME_LIMIT + 1) + ' veces seguidas: «' + snap0.question + '»'; break; }
      // La racha sube sin una respuesta nueva: solo puede subir con una respuesta de estudio hoy (2d 6).
      if (snap0.racha !== null && rachaAnterior !== null && snap0.racha > rachaAnterior && !respondioDesdeRacha) {
        const diag = await page.evaluate(() => { try { const s0 = localDayStart(now()); return { respuestas_hoy: studyAnswers(store, s0, localDayAfter(s0)), cerrado_hoy: closedSessionDays(store).has(s0) }; } catch (e) { return null; } }).catch(() => null);
        if (!diag || diag.respuestas_hoy === 0) { motivo = 'la racha sube sin respuesta de hoy (' + rachaAnterior + ' → ' + snap0.racha + ')' + (diag ? ' · respuestas hoy 0, cerrado ' + diag.cerrado_hoy : ''); break; }
      }
      if (snap0.racha !== null) { rachaAnterior = snap0.racha; respondioDesdeRacha = false; }

      const accion = elegirAccion(r, factibles(snap0));
      const antes = clave(snap0);
      const dialogosAntes = dialogos;
      const hecho = await ejecutar(page, accion, r, ctl, snap0);
      if (!hecho) { res.sinEfecto += 1; continue; }   // no se pudo pulsar: se elige otra en la siguiente vuelta, sin contar el toque
      if (accion !== 'recargar' && accion !== 'dia') {
        // Regla de la app: un botón visible y habilitado que no cambia nada es un fallo.
        if (!(await huboCambio(page, antes, () => dialogos !== dialogosAntes))) { const despues = await leerPantalla(page).catch(() => null); motivo = 'botón visible y habilitado sin efecto: ' + hecho + ' · DESPUÉS: ' + (despues ? despues.heading + ' :: ' + despues.texts.slice(0, 4).join(' | ') : '?') + ' · pantalla: «' + snap0.heading + '» · ' + snap0.texts.slice(0, 5).join(' | ').slice(0, 240); break; }
      }
      res.efectivos += 1;
      registro.push(res.efectivos + ': ' + accion + ' → ' + hecho);
      if (hecho === 'bien' || hecho === 'mal' || hecho === 'no sé') { res.respuestas += 1; respondioDesdeRacha = true; ultimaRespuesta = true; }
      if (hecho === 'mal' || hecho === 'no sé') res.fallos += 1;
      await page.waitForTimeout(350);
      const snap1 = await leerPantalla(page);
      const est = await estadoApp(page);
      // Cobertura de los casos del punto 8.
      if (est && est.direct) res.cubre.add('enseñanza directa');
      if ((est && est.short) || snap1.buttons.includes(FONDO)) res.cubre.add('segundo fallo');
      if (accion === 'fondo') res.cubre.add('a fondo');
      if ((est && est.mode === 'REVIEW') || /^Repaso/.test(snap1.heading)) res.cubre.add('repaso');
      if (/^Práctica/.test(snap1.heading) || snap1.texts.some(t => /^Práctica/.test(t))) res.cubre.add('práctica');
      if (accion === 'prisa') res.cubre.add('Tengo prisa');
      if (accion === 'mision' || snap1.texts.some(t => /Misión de planta|Misión en curso/.test(t))) res.cubre.add('misión');
      if (snap1.caminoActual && snap1.planItems >= 1 && snap1.planItems <= 2) res.cubre.add('meta casi terminada');
      res.pantallas.add(snap1.heading + ' | ' + (est ? est.mode : ''));
      // Cierres: transición a la pantalla de cierre.
      if (snap1.closing && !cerrado) res.cierres += 1;
      cerrado = snap1.closing;
      // Toques de estudio: se reinician al salir, volver, dejar el tema, cambiar de camino o de día, y al cerrar.
      if (['salir', 'volver', 'dejar', 'camino', 'dia'].includes(accion) || snap1.closing) estudioSeguido = 0;
      else if (snap1.study && !snap1.closing) estudioSeguido += 1;
      else estudioSeguido = 0;
      if (problemas.length) {
        const t = await leerPantalla(page);
        const estado = process.env.WALK_DEBUG ? await page.evaluate(() => { try { const x = g(); return JSON.stringify({ mode: x.session.mode, node: x.session.node, direct: Boolean(x.session.direct), daily: dailyCurrent(x) && dailyCurrent(x).kind }); } catch (e) { return 'sin estado: ' + e.message; } }).catch(() => '') : '';
        motivo = problemas[0] + ' · visible: ' + t.texts.slice(0, 6).join(' | ').slice(0, 300) + (estado ? ' · estado ' + estado : '');
        break;
      }
      if (snap1.error) { motivo = 'error visible de la app: «' + snap1.error + '»'; break; }
    }
  } catch (e) {
    motivo = motivo || ('el recorrido se detuvo: ' + e.message.split('\n')[0]);
  } finally {
    await ctx.close();
    await stopAndWait(ctl.proc);
  }
  return { motivo, registro, res, dias: ctl.dias };
}

async function main() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const t0 = Date.now();
  const fallos = [];
  const cubre = Object.fromEntries(COBERTURA.map(c => [c, []]));
  let conCierre = 0;
  try {
    for (let i = 0; i < SEEDS; i++) {
      const seed = SEED0 + i;
      const out = await recorrer(browser, seed);
      const s = out.res;
      if (s.cierres > 0) conCierre += 1;
      for (const c of s.cubre) cubre[c].push(seed);
      console.log('semilla ' + seed + ': ' + s.efectivos + ' toques efectivos (' + s.sinEfecto + ' sin efecto, no contados) · respuestas ' + s.respuestas + ' · fallos ' + s.fallos + ' · cierres ' + s.cierres + ' · días ' + out.dias + ' · pantallas ' + s.pantallas.size + ' · cubre ' + (s.cubre.size ? [...s.cubre].join(', ') : 'nada') + (out.motivo ? ' · FALLO: ' + out.motivo : ' · OK'));
      if (out.motivo) {
        fallos.push(seed);
        console.log('  últimos 15 toques:\n    ' + out.registro.slice(-15).join('\n    '));
      }
    }
  } finally {
    await browser.close();
  }
  console.log('cobertura del recorrido (semillas que la cubren): ' + COBERTURA.map(c => c + ' ' + cubre[c].length).join(' · '));
  console.log('semillas con al menos un cierre: ' + conCierre + '/' + SEEDS);
  console.log('browser_walk_v1: ' + (SEEDS - fallos.length) + '/' + SEEDS + ' semillas OK en ' + Math.round((Date.now() - t0) / 1000) + ' s' + (fallos.length ? ' · fallaron: ' + fallos.join(', ') : ''));
  assert.deepEqual(fallos, [], 'semillas con fallos del recorrido impredecible: ' + fallos.join(', '));
  if (SEEDS >= 40) {
    // Corrida completa: la cobertura y los cierres son la prueba de que el recorrido llega a los casos del punto 8.
    const sinCubrir = COBERTURA.filter(c => cubre[c].length === 0);
    assert.deepEqual(sinCubrir, [], 'casos que el recorrido no llega a tocar: ' + sinCubrir.join(', '));
    assert.ok(conCierre >= Math.ceil(SEEDS * CIERRE_MIN_SHARE), 'cierre en ' + conCierre + ' de ' + SEEDS + ' semillas; se piden al menos ' + Math.ceil(SEEDS * CIERRE_MIN_SHARE));
  }
  console.log('browser_walk_v1: OK');
}

main().catch(e => { console.error('FALLO browser_walk: ' + e.message); process.exit(1); });
