// field_mission_v1 (navegador): recorrido real en Chromium a 390×844 contra tools/serve_flow_demo.py.
// Cerrar el día con un acierto → «Ver misión · 5 min» → lugar → oferta → predicción → «¿Qué viste?» → comparación →
// día siguiente: «¿Cómo te fue en tu misión?» → reporte → veredicto. Cada pantalla se mide y se captura en claro y oscuro.
// Sin Gemini: el proveedor es simulado. Las capturas van a SHOTS_DIR (si está definido).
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
const PROFILE = 'Misión de prueba';
const DAY = 86400000;
const SHOTS = process.env.SHOTS_DIR || null;
const PLACE_Q = '¿Dónde usarás esto?';
const OFFER_BTN = 'Ver misión · 5 min';
const WORK_TEXT = 'Solo mira, pregunta, lee o explica. No toques ni ajustes nada.';

function loadPlaywright() {
  const errors = [];
  try { return require('playwright'); } catch (e) { errors.push('require("playwright"): ' + e.message.split('\n')[0]); }
  try { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch (e) { errors.push('npm root -g: ' + e.message.split('\n')[0]); }
  console.error('FALLO: Playwright no está disponible, así que la prueba de navegador NO se ejecutó.\n' + errors.join('\n'));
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learnscience-browser-mission-'));
const db = path.join(tmp, 'mission.sqlite3');
function stopServer() { if (server && server.exitCode === null && !server.killed) server.kill('SIGKILL'); }
process.on('exit', () => { stopServer(); fs.rmSync(tmp, { recursive: true, force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServer(); process.exit(130); });

// Arranca el simulador (o lo reanuda con otro reloj) y espera su URL. Devuelve la URL base.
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

function clientClockScript(days) {
  return `(() => { const off = ${days} * ${DAY}; const Real = Date; class Shifted extends Real {
    constructor(...a) { if (a.length === 0) super(Real.now() + off); else super(...a); }
    static now() { return Real.now() + off; } }
    window.Date = Shifted; })();`;
}

const btn = (page, name) => page.getByRole('button', { name, exact: true });
// Llamadas al modelo que contó el simulador (/__calls). Las misiones no deben añadir ninguna.
async function modelCalls(base) {
  const res = await fetch(new URL('/__calls', base));
  return await res.json();
}
const shotsTaken = [];
let planEscrito = '';// el plan que se escribe el día 1 (depende de la pregunta que muestra la misión)
// Captura en claro y en oscuro (solo si SHOTS_DIR está definido). Mide la altura de la página a 390×844.
async function shot(page, name) {
  // Medida: el borde inferior del contenido visible (botones, cajas, campos), no el relleno del documento.
  const measure = await page.evaluate(() => {
    const els = [...document.querySelectorAll('button,textarea,.box,.study-panel,.close-actions,small,p,h3')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height > 0);
    const h = Math.ceil(Math.max(0, ...els.map(e => e.getBoundingClientRect().bottom)));
    return { h, w: document.documentElement.scrollWidth };
  });
  if (!SHOTS) return measure;
  for (const scheme of ['light', 'dark']) {
    await page.evaluate(s => applyTheme(s), scheme);
    await page.waitForTimeout(150);
    const file = path.join(SHOTS, `${name}_${scheme}.png`);
    await page.screenshot({ path: file });
    shotsTaken.push(file);
  }
  await page.evaluate(() => applyTheme('light'));
  return measure;
}

async function waitVisible(locator, what, timeout = 20000) {
  try { await locator.first().waitFor({ state: 'visible', timeout }); }
  catch (e) { throw new Error('No apareció «' + what + ' » a tiempo: ' + e.message.split('\n')[0]); }
}

async function visibleTexts(page) {
  return page.evaluate(() => [...document.querySelectorAll('button,p,h3,textarea,small')].filter(b => b.getClientRects().length).map(b => (b.tagName === 'TEXTAREA' ? '[texto] ' : '') + (b.textContent || b.placeholder || '').trim()).filter(Boolean));
}

async function main() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const problems = [];
  const httpErrors = [];
  let url = await startServer([]);
  const report = [];
  try {
    const ctx = await browser.newContext({ viewport: VIEW });
    const page = await ctx.newPage();
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/status of 400|DEMO: fallo simulado/.test(m.text())) problems.push('console.error: ' + m.text().slice(0, 240)); });
    page.on('response', r => { if (r.status() >= 400 && r.url().includes('/api/')) httpErrors.push(r.status() + ' ' + new URL(r.url()).pathname); });

    // 1. Perfil y meta (como el recorrido principal, sin diagnóstico completo)
    await page.goto(url);
    await page.getByRole('textbox').first().fill(PROFILE);
    await btn(page, 'Crear perfil').click();
    await waitVisible(btn(page, 'Empezar ruta'), 'Empezar ruta');
    await page.locator('select').first().selectOption({ index: 1 });
    await page.getByPlaceholder('Ej. Entender el tratamiento superficial').fill(GOAL);
    await btn(page, 'Empezar ruta').click();
    await waitVisible(page.getByText('Hacer el diagnóstico (recomendado) · unos 5 minutos'), 'diagnóstico', 60000);

    // 2. Un acierto de hoy y el cierre de sesión (el estado de aprendizaje se siembra en el cliente; luego se guarda)
    await page.evaluate(() => {
      const goal = g();
      goal.events = goal.events || [];
      goal.events.push({ type: 'EVIDENCE', node_id: goal.nodes[0].id, result: 'CORRECT', status: 'CORRECT', is_independent: true, help_used: 0,
        attempt_id: 'mision-acierto-1', activity_id: 'mision-actividad-1', timestamp: Date.now() - 5000, creates_evidence: true, evidence_role: 'learning' });
      save();
      page = 'session_close';
      render();
    });
    await waitVisible(btn(page, OFFER_BTN), 'oferta de misión en el cierre');
    report.push(['oferta en el cierre', await shot(page, '3_oferta_en_cierre')]);
    const hitsOffer = await page.locator('button', { hasText: OFFER_BTN }).count();
    assert.equal(hitsOffer, 1, 'la oferta aparece una sola vez en el cierre');

    // 3. Lugar (la primera vez de la meta)
    const llamadasAntes = await modelCalls(url);
    await btn(page, OFFER_BTN).click();
    await waitVisible(page.getByRole('heading', { name: PLACE_Q }), PLACE_Q);
    const placeTexts = await visibleTexts(page);
    assert.ok(placeTexts.includes('En mi trabajo') && placeTexts.includes('En casa o en la calle') && placeTexts.includes('Todavía en ningún lado'), 'tres opciones de lugar');
    for (const name of ['En mi trabajo', 'En casa o en la calle', 'Todavía en ningún lado']) {
      assert.match(await btn(page, name).getAttribute('class') || '', /\bquiet\b/, '«' + name + '» es un botón secundario');
    }
    report.push(['lugar', await shot(page, '1_lugar')]);

    // 4. Oferta con «La hago», «Otra» (una sola vez) y «Ahora no»
    await btn(page, 'En mi trabajo').click();
    await waitVisible(btn(page, 'La hago'), 'La hago');
    // Punto 1: la instrucción completa se ve antes de aceptar, con el aviso de trabajo.
    const ofertaTextos = await visibleTexts(page);
    assert.ok(ofertaTextos.some(t => /«.+»/.test(t) && t.length > 60 && !t.startsWith('¿')), 'la oferta muestra la instrucción completa');
    assert.ok(ofertaTextos.some(t => t.includes(WORK_TEXT)), 'la oferta muestra el aviso de trabajo');
    report.push(['oferta', await shot(page, '2_oferta')]);
    assert.ok(await btn(page, 'Otra').isVisible(), 'se puede cambiar la misión una vez');
    // Lote 3c, punto 5: «Otra» cambia de modo (el título fijo del modo cambia) y no llama al modelo.
    const tituloAntes = await page.evaluate(() => [...document.querySelectorAll('h3')].find(e => e.textContent.startsWith('Son ')).nextElementSibling.textContent);
    await btn(page, 'Otra').click();
    await page.waitForFunction(() => ![...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Otra'), null, { timeout: 20000 });
    await waitVisible(btn(page, 'La hago'), 'La hago tras cambiar');
    const tituloDespues = await page.evaluate(() => [...document.querySelectorAll('h3')].find(e => e.textContent.startsWith('Son ')).nextElementSibling.textContent);
    assert.notEqual(tituloDespues, tituloAntes, '«Otra» cambia el modo de la misión');
    assert.equal(await page.getByRole('button', { name: 'Otra', exact: true }).count(), 0, 'Otra solo se ofrece una vez');
    await btn(page, 'La hago').click();

    // 5. Predicción obligatoria antes de hacerla
    await waitVisible(page.getByRole('heading', { name: 'Antes de hacerla, predice' }), 'predicción');
    const predicTextos = await visibleTexts(page);
    assert.ok(predicTextos.some(t => /«.+»/.test(t) && t.length > 60 && !t.startsWith('¿')), 'la predicción muestra la instrucción completa');
    assert.ok(predicTextos.some(t => t.includes(WORK_TEXT)), 'la predicción muestra el aviso de trabajo');
    assert.equal(await page.getByRole('button', { name: 'No pude hacerla', exact: true }).count(), 0, 'en la predicción el botón dice «Ahora no»');
    assert.ok(await btn(page, 'Ahora no').isVisible(), '«Ahora no» está en la predicción');
    // Lote 3c, punto 4: dos campos. El primero dice qué se va a mirar (según el modo); el segundo, qué se predice.
    await btn(page, 'Guardar mi predicción').click();
    assert.equal(await page.getByText('Escribe tu plan para seguir.').count(), 1, 'sin el plan no se guarda');
    // La respuesta depende de la pregunta que muestra la misión: a quién se pregunta o explica, o qué se mira o lee.
    const preguntaPlan = (await visibleTexts(page)).find(t => /^¿(Qué vas a|A quién)/.test(t)) || '';
    planEscrito = /^¿A quién/.test(preguntaPlan) ? 'A mi compañero de turno, con calma.' : 'Revisaré el registro de este tema.';
    await page.locator('textarea').nth(0).fill(planEscrito);
    await btn(page, 'Guardar mi predicción').click();
    const vacia = await page.getByText('Escribe tu predicción para seguir.').count();
    assert.equal(vacia, 1, 'una predicción vacía no se guarda');
    await page.locator('textarea').nth(1).fill('Creo que el panel marcará unos 180 grados al final del ciclo.');
    assert.equal(await page.getByText('Escribe tu predicción para seguir.').count(), 0, 'el aviso rojo desaparece al escribir');
    report.push(['predicción', await shot(page, '4_prediccion')]);
    await btn(page, 'Guardar mi predicción').click();

    // 6. La misión a la vista, con el texto fijo del lugar de trabajo
    await waitVisible(page.getByRole('button', { name: /^Ya la hice · / }), 'Ya la hice');
    const hecha = await visibleTexts(page);
    assert.ok(hecha.some(t => t.includes(WORK_TEXT)), 'en el lugar de trabajo siempre se ve el texto fijo de seguridad');
    assert.ok(!hecha.some(t => t.includes('Puedes contarlo al salir.')), 'en trabajo no sobra «Puedes contarlo al salir.» junto a «Anótalo al salir.»');
    assert.ok(hecha.some(t => t.includes('Anótalo al salir.')), 'en trabajo se dice «Anótalo al salir.»');
    // Lote 3d, punto 3: el texto de la misión dice que lo escrito no sale a la IA.
    assert.ok(hecha.some(t => t.includes('Lo que escribes no se envía a la IA.')), 'la misión dice que lo escrito no se envía a la IA');
    assert.ok(hecha.some(t => t.includes('Anótalo al salir.')), 'el aviso de trabajo añade «Anótalo al salir.»');
    assert.ok(!hecha.some(t => /\bAnota\b/.test(t)), 'en trabajo ya no se dice «Anota»');
    report.push(['misión', await shot(page, '5_mision')]);

    // 7. El día 1 no se reporta: la misión queda abierta y vuelve el día siguiente
    await btn(page, 'Volver a Hoy').click();
    await page.waitForTimeout(1200);
    const llamadasDia1 = await modelCalls(url);
    assert.equal(llamadasDia1.total, llamadasAntes.total, 'la misión de hoy no llama al modelo (' + JSON.stringify(llamadasDia1.calls) + ')');
    assert.equal(llamadasDia1.calls['/api/mission/create'], undefined, 'nada se contó en /api/mission/create');
    // Lote 3d, punto 2: recargar en Hoy conserva la misión y una línea la retoma en el paso que falta (hacer).
    await page.reload();
    await waitVisible(page.getByRole('button', { name: /^Misión en curso: / }), 'Misión en curso en Hoy tras recargar', 20000);
    await shot(page, '11_hoy_mision_en_curso');
    await page.getByRole('button', { name: /^Misión en curso: / }).click();
    await waitVisible(page.getByRole('button', { name: /^Ya la hice · / }), 'retomar la misión en el paso hacer');
    assert.ok(await btn(page, 'Dejar esta misión').isVisible(), '«Dejar esta misión» está en la misión');
    await btn(page, 'Volver a Hoy').click();
    await waitVisible(page.getByRole('button', { name: /^Misión en curso: / }), 'la línea sigue en Hoy tras volver');
  } finally {
    await browser.close();
    await stopAndWait();
  }

  // 8. Día siguiente: reanudar la base con el reloj adelantado. El reporte es el primer paso de Hoy y se puede saltar.
  const browser2 = await loadPlaywright().chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  try {
    url = await startServer(['--resume', '--clock-days', '1']);
    const ctx2 = await browser2.newContext({ viewport: VIEW });
    await ctx2.addInitScript(clientClockScript(1));
    const next = await ctx2.newPage();
    next.on('pageerror', e => problems.push('pageerror (día siguiente): ' + e.message));
    await next.goto(url);
    await next.getByText(PROFILE, { exact: true }).first().click();
    await waitVisible(next.getByText(GOAL, { exact: true }), 'la meta del perfil', 30000);
    await next.getByText(GOAL, { exact: true }).first().click();
    await next.locator('nav.app-tabs').getByRole('button', { name: 'Hoy', exact: true }).click();
    await next.waitForTimeout(3000);
    await waitVisible(next.getByText('¿Cómo te fue en tu misión?'), '¿Cómo te fue en tu misión?', 30000);
    // Lote 3d/4 punto 4: la tarjeta del reporte ya dice la misión abierta; no se repite debajo «Misión en curso».
    assert.equal(await next.getByRole('button', { name: /^Misión en curso: / }).count(), 0, 'no se repite «Misión en curso» debajo de la tarjeta del reporte');
    const tarjeta = await next.evaluate(() => { const card = [...document.querySelectorAll('section.box')].find(e => e.textContent.includes('¿Cómo te fue en tu misión?')); const r = card.getBoundingClientRect(); return { h: r.bottom, w: document.documentElement.scrollWidth }; });
    report.push(['reporte del día siguiente (tarjeta a la vista)', tarjeta]);
    await shot(next, '7_reporte_dia_siguiente');
    await btn(next, 'Contarlo').click();
    const llamadasDia2 = await modelCalls(url);
    await waitVisible(next.getByRole('heading', { name: '¿Cómo te fue en tu misión?' }), '¿Cómo te fue en tu misión? el día siguiente');
    await shot(next, '6b_reporte_que_viste');
    assert.ok((await visibleTexts(next)).some(t => t.includes(WORK_TEXT)), 'el reporte de una misión de trabajo lleva el aviso');
    await next.locator('textarea').first().fill('Lo vi otra vez y coincidió.');
    await btn(next, 'Guardar lo que viste').click();
    await waitVisible(next.getByRole('heading', { name: 'Lo que predijiste y lo que viste' }), 'comparación día siguiente');
    const comp = await visibleTexts(next);
    assert.ok(comp.some(t => t.startsWith('Predijiste:') && t.includes('180 grados')), 'la predicción del día 1 aparece junto a la observación');
    assert.ok(comp.some(t => t === 'Tu plan: ' + planEscrito), 'el plan del día 1 aparece en la comparación');
    assert.ok(await btn(next, 'Listo').isDisabled(), '«Listo» no se activa antes de elegir');
    report.push(['comparación', await shot(next, '6_comparacion')]);
    await btn(next, 'Fue distinto').click();
    await waitVisible(btn(next, '✓ Fue distinto'), 'la opción elegida aparece marcada');
    assert.equal(await btn(next, 'Listo').isDisabled(), false, '«Listo» se activa tras elegir');
    await waitVisible(btn(next, 'Guardar explicación'), 'explicación opcional');
    // Lote 3d, punto 8: la explicación escrita sale al caso rápido aunque no se haya guardado con «Guardar explicación».
    await next.locator('textarea').first().fill('Creo que el sensor del panel no estaba calibrado.');
    // Caso rápido desde la misión: dos campos, lo escrito llega prellenado y se guarda en el PC.
    await btn(next, 'Guardar como caso').click();
    await waitVisible(next.getByText('¿Qué pasó?', { exact: true }), 'caso rápido');
    assert.equal(await next.locator('textarea').nth(1).inputValue(), 'Creo que el sensor del panel no estaba calibrado.', 'la explicación no guardada llega al caso rápido');
    const caso = await visibleTexts(next);
    assert.ok(caso.includes('¿Qué pasó?') && caso.includes('¿Qué crees que lo causó?'), 'dos campos: qué pasó y qué lo causó');
    assert.ok(caso.some(t => t.includes('Se guarda en tu servidor.') && t.includes('Solo se envía a la IA si después eliges «Profundizar con el tutor».')), 'el caso rápido dice qué sale y cuándo');
    const cajas = await next.evaluate(() => [...document.querySelectorAll('textarea')].filter(t => t.getClientRects().length).map(t => ({ sh: t.scrollHeight, ch: t.clientHeight })));
    assert.ok(cajas.length >= 2 && cajas.every(c => c.sh <= c.ch + 2), 'las cajas del caso rápido crecen con el texto prellenado: ' + JSON.stringify(cajas));
    report.push(['caso rápido', await shot(next, '8_caso_rapido')]);
    await next.locator('textarea').nth(1).fill('Sensor sin calibrar desde el último turno.');
    await btn(next, 'Guardar caso').click();
    await waitVisible(next.getByText('Esperaba: Creo que', { exact: false }).first(), 'caso guardado');
    await next.waitForTimeout(800);
    // Lote 3d, punto 3: un caso nacido de una misión no tiene botón de envío a la IA, y el servidor lo rechazaría.
    const casoMision = await visibleTexts(next);
    await shot(next, '12_caso_de_mision');
    assert.ok(casoMision.includes('Este caso viene de una misión: no se envía a la IA.'), 'el caso de misión lo dice');
    assert.equal(casoMision.includes('Profundizar con el tutor'), false, 'el caso de misión no ofrece Profundizar');
    // Un caso normal: «Profundizar» pide confirmación con el texto que saldrá, y cancelar no envía nada.
    await btn(next, 'Volver a mis casos').click();
    // Lote 3d, punto 7: «Registrar un caso real» abre siempre el caso rápido (dos campos), no el formulario largo.
    await btn(next, 'Registrar un caso real').click();
    await waitVisible(next.getByText('¿Qué crees que lo causó?', { exact: true }), 'caso rápido desde Mis casos');
    assert.equal(await next.getByText('Título del caso', { exact: true }).count(), 0, 'no abre el formulario largo');
    await next.locator('textarea').nth(0).fill('Caso normal de prueba: pieza mal cubierta.');
    await next.locator('textarea').nth(1).fill('Pistola sin calibrar.');
    // «Completar» lleva al formulario largo con lo escrito; desde ahí se vuelve y se guarda el caso rápido.
    await btn(next, 'Completar').click();
    await waitVisible(next.getByText('Título del caso', { exact: true }), 'Completar abre el formulario largo');
    assert.equal(await next.locator('textarea').nth(0).inputValue(), 'Caso normal de prueba: pieza mal cubierta.', 'lo escrito llega prellenado');
    await btn(next, 'Cancelar').click();
    await btn(next, 'Registrar un caso real').click();
    await waitVisible(next.getByText('¿Qué crees que lo causó?', { exact: true }), 'de nuevo el caso rápido');
    await next.locator('textarea').nth(0).fill('Caso normal de prueba: pieza mal cubierta.');
    await next.locator('textarea').nth(1).fill('Pistola sin calibrar.');
    await btn(next, 'Guardar caso').click();
    await waitVisible(btn(next, 'Profundizar con el tutor'), 'Profundizar en un caso normal');
    const antesDeProfundizar = (await modelCalls(url)).total;
    await btn(next, 'Profundizar con el tutor').click();
    await waitVisible(btn(next, 'Enviar al tutor'), 'confirmación antes de enviar');
    const confirmacion = await visibleTexts(next);
    assert.ok(confirmacion.includes('Esto envía el texto de tu caso a Gemini (Google).'), 'la confirmación dice que se envía a Gemini');
    assert.ok(confirmacion.some(t => t.includes('Caso normal de prueba: pieza mal cubierta.')), 'la confirmación muestra el texto que sale');
    await btn(next, 'Cancelar').click();
    await waitVisible(btn(next, 'Profundizar con el tutor'), 'Cancelar devuelve al botón');
    assert.equal((await modelCalls(url)).total, antesDeProfundizar, 'cancelar no llama al modelo');
    // Lote 3d, punto 7: «Registrar un caso» de Hoy también abre el caso rápido.
    await next.locator('nav.app-tabs').getByRole('button', { name: 'Hoy', exact: true }).click();
    await next.waitForTimeout(800);
    assert.equal(await btn(next, 'Registrar un caso').count(), 1, '«Registrar un caso» está en Hoy');
    await btn(next, 'Registrar un caso').click();
    await waitVisible(next.getByText('¿Qué crees que lo causó?', { exact: true }), 'caso rápido desde Hoy');
    await btn(next, 'Cancelar').click();
    await waitVisible(btn(next, 'Registrar un caso'), 'de vuelta en Hoy');
    await next.getByRole('button', { name: /Mi camino/ }).click().catch(() => {});
    await next.waitForTimeout(800);
    const camino = await visibleTexts(next);
    assert.ok(camino.some(t => t.startsWith('Usado en la vida real: ')), 'Mi camino cuenta lo contado, separado del dominio');
    await shot(next, '9_mi_camino');
    assert.ok(camino.some(t => t === 'Usado en la vida real: 1 vez, según tú'), 'con una vez, el texto va en singular');
    const enCamino = await next.evaluate(() => { const p = [...document.querySelectorAll('p')].find(e => e.textContent.trim() === 'Usado en la vida real: 1 vez, según tú'); const sec = p && p.closest('section'); return { dentro: Boolean(sec && [...sec.querySelectorAll('h2')].some(h => h.textContent.trim() === 'Tu camino')), hermanos: sec ? sec.children.length : 0 }; });
    assert.ok(enCamino.dentro && enCamino.hermanos > 2, '«Usado en la vida real» va dentro de la tarjeta Tu camino, no en una tarjeta propia: ' + JSON.stringify(enCamino));
    await next.locator('nav.app-tabs').getByRole('button', { name: 'Más', exact: true }).click();
    await next.waitForTimeout(800);
    assert.ok((await visibleTexts(next)).some(t => t.startsWith('Dónde usarás esto? ') || t.startsWith('¿Dónde usarás esto? ')), 'el lugar de práctica se edita en Más');
    await shot(next, '10_mas_lugar');
    const llamadasFinal = await modelCalls(url);
    assert.equal(llamadasFinal.total, llamadasDia2.total, 'reportar, comparar, guardar el caso y verlo no llama al modelo (' + JSON.stringify(llamadasFinal.calls) + ')');
  } finally {
    await browser2.close();
    await stopAndWait();
  }

  assert.deepEqual(problems, [], 'errores de página o de consola: ' + problems.join(' | '));
  assert.deepEqual(httpErrors, [], 'respuestas de error del servidor: ' + httpErrors.join(' | '));
  for (const [name, m] of report) {
    assert.ok(m.h <= VIEW.height + 2, name + ' mide ' + (m.h / VIEW.height).toFixed(3) + ' pantallas (máximo 1)');
    assert.ok(m.w <= VIEW.width, name + ' se sale del ancho (' + m.w + ' px)');
  }
  console.log('OK: recorrido de misiones en navegador (' + report.length + ' pantallas medidas).');
  for (const [name, m] of report) console.log('  ' + name + ': ' + (m.h / VIEW.height).toFixed(2) + ' pantallas');
  if (shotsTaken.length) console.log('Capturas: ' + shotsTaken.length);
}
main().catch(e => { console.error('FALLO browser_mission: ' + e.message); process.exit(1); });
