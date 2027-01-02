// browser_artifact_v1 (artifact_v1): la app entera dentro de la página, sin servidor de Python aparte.
// Chromium real con la misma política de red que un artifact y un `window.claude` simulado (base de datos y respuestas).
// Necesita el motor: RUTA_PYODIDE=carpeta `package` del paquete npm pyodide. Sin él, la prueba falla (no se salta en silencio).
const assert = require('node:assert/strict');
const { execFileSync, execSync } = require('node:child_process');
const fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');

const ROOT = path.resolve(__dirname, '..'), PYTHON = process.env.PYTHON || 'python3', ENGINE = process.env.RUTA_PYODIDE;
if (!ENGINE || !fs.existsSync(path.join(ENGINE, 'pyodide.asm.wasm'))) { console.error('FALLO browser_artifact: define RUTA_PYODIDE con la carpeta del paquete npm pyodide.'); process.exit(1); }
const playwright = (() => { try { return require('playwright'); } catch { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } })();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ruta-artifact-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
execFileSync(PYTHON, [path.join(ROOT, 'tools', 'build_artifact.py'), tmp, '--engine', ENGINE]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' };
const serve = (dir, headers) => new Promise(resolve => {
  const s = http.createServer((q, r) => { const f = path.join(dir, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); if (!f.startsWith(dir) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', ...headers(s) }); fs.createReadStream(f).pipe(r); });
  s.listen(0, '127.0.0.1', () => resolve(s));
});
const docs = new Map(), gone = { down: false, calls: 0, mode: 'ok', texts: [] };
const boton = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' });
const ver = (loc, timeout = 30000) => loc.first().waitFor({ state: 'visible', timeout });

(async () => {
  const site = await serve(tmp, () => ({ 'Content-Security-Policy': `default-src 'self' 'unsafe-inline' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; connect-src 'self'` })), url = `http://127.0.0.1:${site.address().port}/`;
  const browser = await playwright.chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const demo = fs.readFileSync(path.join(ROOT, 'tools', 'serve_flow_demo.py'), 'utf8');
  const device = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (process.env.DEPURA) console.log('  ·', m.text().slice(0, 300)); });
    await ctx.exposeFunction('docGet', p => { if (gone.down) throw Error('sin red'); return docs.get(p) ?? null; });
    await ctx.exposeFunction('docSet', (p, d) => { if (gone.down) throw Error('sin red'); assert.ok(d.length <= 256 * 1024, 'documento de más de 256 KB'); docs.set(p, d); });
    await ctx.exposeFunction('docDel', p => { docs.delete(p); });
    await ctx.exposeFunction('asked', t => { gone.calls += 1; gone.texts.push(t); return gone.mode; });
    await page.addInitScript(({ demo }) => {
      const fail = f => f.catch(() => { throw { code: 'unavailable', message: 'x' }; });
      const doc = p => ({ get: async () => { const d = await fail(window.docGet(p)); return { exists: d !== null, data: () => JSON.parse(d) }; }, set: d => fail(window.docSet(p, JSON.stringify(d))), delete: () => fail(window.docDel(p)), collection: c => ({ doc: id => doc(`${p}/${c}/${id}`) }) });
      const sample = async text => {
        const mode = await window.asked(text); await new Promise(r => setTimeout(r, 30));
        if (mode !== 'ok') throw { code: 'rate_limited', reason: 'usage_limit', message: 'x' };
        const py = window.Ruta.state.py; if (!window.demoReady) { window.demoReady = true; py.FS.mkdirTree('/app/tools'); py.FS.writeFile('/app/tools/demo.py', demo); py.FS.writeFile('/app/app_legacy.py', window.appLegacy || ''); }
        const body = py.runPython("import sys,json;sys.path.insert(0,'/app/tools');import demo,bridge;json.dumps(demo._provider(bridge.PENDING['prompt'],bridge.PENDING['schema']),ensure_ascii=False)");
        return { text: 'Aquí está:\n```json\n' + body + '\n```', truncated: false };
      };
      window.claude = { use: async n => n === 'db' ? { doc } : n === 'user' ? { id: async () => 'u1' } : n === 'sample' ? sample : null };
    }, { demo });
    await page.addInitScript(s => { window.appLegacy = s; }, fs.readFileSync(path.join(ROOT, 'app_legacy.py'), 'utf8'));
    await page.goto(url);
    return { ctx, page, errors };
  };
  const listo = async page => { await page.evaluate(() => Ruta.ready); };
  const guardado = page => page.waitForFunction(() => !Ruta.state.dirty && !Ruta.state.saving && Ruta.state.rev > 0, null, { timeout: 20000 });
  const estado = page => page.evaluate(() => ({ page, rev: Ruta.state.rev, goals: store.goals.length, events: g()?.events.length, mode: g()?.session?.mode }));
  try {
    // 1. Primera vez: perfil listo, meta nueva y una respuesta calificada.
    const a = await device(); await listo(a.page);
    await ver(a.page.getByText(/Qué quieres aprender|meta/i));
    if (process.env.FOTOS) await a.page.screenshot({ path: path.join(process.env.FOTOS, 'a1.png') });
    await a.page.evaluate(async () => { const m = await api('/api/map', { goal: 'Pintura en polvo', context: '', depth: 'experto' }); window.mapa = m; });
    assert.equal(gone.texts.length >= 1, true); assert.match(gone.texts[0], /JSON Schema/);
    const una = gone.calls;
    assert.ok(una <= 6, 'crear el mapa no repite consultas: ' + una);
    await a.page.evaluate(() => { page = 'home'; render(); });
    await a.page.locator('textarea, input[type=text], input:not([type])').first().fill('Pintura en polvo');
    await a.page.locator('select').first().selectOption({ index: 1 }); await a.page.locator('select').nth(1).selectOption({ index: 1 }).catch(() => {});
    await boton(a.page, 'Empezar ruta').click();
    await a.page.waitForFunction(() => store.goals.length === 1 && !busy, null, { timeout: 60000 });
    await a.page.evaluate(() => { page = 'dashboard'; render(); });
    await boton(a.page, 'Empezar desde el principio · unos 5 minutos').or(boton(a.page, 'Empezar · unos 5 minutos')).first().click();
    await ver(a.page.locator('.study-panel'));
    await a.page.waitForFunction(() => !busy, null, { timeout: 60000 });
    if (process.env.FOTOS) await a.page.screenshot({ path: path.join(process.env.FOTOS, 'a2.png') });
    await guardado(a.page); const antes = await estado(a.page); assert.equal(antes.goals, 1);

    // 2. Otro dispositivo con la misma cuenta abre el mismo avance; al escribir ahí, el primero lo nota y no lo pisa.
    const b = await device(); await listo(b.page); await b.page.waitForFunction(() => store.goals.length === 1, null, { timeout: 20000 });
    assert.equal((await estado(b.page)).events, antes.events);
    await b.page.evaluate(async () => { store.goals[0].events.push({ type: 'SESSION_PLAN', at: Date.now(), plan: [] }); await save(); }); await guardado(b.page);
    await a.page.evaluate(async () => { store.goals[0].events.push({ type: 'SESSION_PLAN', at: Date.now(), plan: ['x'] }); await save(); });
    await ver(a.page.getByText('Hay avances más recientes de otro dispositivo.'));
    await Promise.all([a.page.waitForEvent('load'), boton(a.page, 'Usar los más recientes').click()]); await listo(a.page);
    await a.page.waitForFunction(n => store.goals.length === 1 && store.goals[0].events.length === n, antes.events + 1, { timeout: 20000 });

    // 3. Sin conexión al guardar: se avisa, y lo que no subió sobrevive a cerrar y volver a abrir.
    gone.down = true;
    await a.page.evaluate(async () => { store.goals[0].events.push({ type: 'SESSION_PLAN', at: Date.now(), plan: ['offline'] }); await save(); });
    await ver(a.page.getByText(/Tu avance aún no se guarda/)); await a.page.waitForTimeout(300); gone.down = false;
    a.page.on('dialog', d => d.accept().catch(() => {}));
    await a.page.reload(); await listo(a.page); await a.page.waitForFunction(() => store.goals[0]?.events.some(e => (e.plan || [])[0] === 'offline'), null, { timeout: 20000 }); await guardado(a.page);

    // 4. Límite del plan de Claude: mensaje claro, no gasta el tope y no deja nada a medias.
    gone.mode = 'limit';
    const fallo = await a.page.evaluate(async () => { const h = await (await fetch('/api/health')).json(); let m = ''; try { await api('/api/map', { goal: 'Otra cosa', context: '', depth: 'experto' }); } catch (e) { m = e.message; } const h2 = await (await fetch('/api/health')).json(); return { m, antes: h.calls_today, luego: h2.calls_today, limite: h2.daily_limit }; });
    assert.match(fallo.m, /límite de uso de tu plan de Claude/); assert.equal(fallo.luego, fallo.antes); assert.equal(fallo.limite, 40);
    gone.mode = 'ok';

    // 5. Ajustes y preguntas de confirmación dentro de la página.
    await a.page.evaluate(() => { page = 'preferences'; render(); }); await ver(a.page.getByText(/Hoy: \d+ de 40 consultas/));
    if (process.env.FOTOS) await a.page.screenshot({ path: path.join(process.env.FOTOS, 'a3.png') });
    await boton(a.page, '20').click(); await ver(a.page.getByText(/de 20 consultas/));
    await a.page.evaluate(() => { page = 'home'; render(); });
    await a.page.getByRole('button', { name: /Eliminar/ }).first().click(); await ver(a.page.getByText('¿Eliminar esta meta y sus avances?'));
    await boton(a.page, 'No').click(); assert.equal((await estado(a.page)).goals, 1);
    await a.page.getByRole('button', { name: /Eliminar/ }).first().click(); await boton(a.page, 'Sí').click();
    await a.page.waitForFunction(() => store.goals.length === 0); await guardado(a.page);
    const vivos = JSON.parse(docs.get('data/users/u1/ruta')); assert.equal(docs.size, 1 + new Set(vivos.chunks).size, 'los trozos viejos se borran');
    assert.deepEqual([...a.errors, ...b.errors], []);
    console.log('browser_artifact: OK · consultas simuladas: ' + gone.calls);
  } catch (e) { if (process.env.DEPURA) for (const c of browser.contexts()) for (const p of c.pages()) console.error('---\n' + (await p.locator('body').innerText().catch(() => '')).slice(0, 1500)); throw e; } finally { await browser.close(); site.close(); }
  process.exit(0);
})().catch(e => { console.error('FALLO browser_artifact: ' + (e?.stack || e)); process.exit(1); });
