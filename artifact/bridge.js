// artifact_v1 (página): arranca el servidor de Ruta dentro del navegador, lo conecta con Claude y guarda la base en la cuenta.
// Ver docs/artifact_v1.md. Se carga antes que app.js; las peticiones a /api/ esperan a que termine el arranque.
(() => {
  const PY = 'v314.0.8', CHUNK = 180000, realFetch = window.fetch.bind(window), $ = id => document.getElementById(id);
  const state = { py: null, db: null, sample: null, uid: null, rev: 0, limit: 40, dirty: false, saving: null, blocked: false, saved: null, device: Math.random().toString(36).slice(2, 10) };
  const FILES = { 'pyodide.asm.wasm': 'application/wasm', 'python_stdlib.zip': 'application/zip', 'pyodide-lock.json': 'application/json' };
  const engine = {};

  // ----- Copia local (acelera la apertura y guarda lo que aún no llegó a la nube) -----
  const idb = new Promise(resolve => { try { const r = indexedDB.open('ruta-artifact', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(null); } catch { resolve(null); } });
  const kv = async (mode, fn) => { const d = await idb; if (!d) return undefined; return new Promise(resolve => { try { const t = d.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => resolve(r.result); t.onerror = t.onabort = () => resolve(undefined); } catch { resolve(undefined); } }); };
  const local = { get: k => kv('readonly', s => s.get(k)), set: (k, v) => kv('readwrite', s => s.put(v, k)), del: k => kv('readwrite', s => s.delete(k)) };

  // ----- Pantalla de arranque -----
  const progress = {};
  function bootText(text, share) { const t = $('boot-text'), b = $('boot-bar'); if (t && text) t.textContent = text; if (b && share !== undefined) b.style.width = Math.round(share * 100) + '%'; }
  function showProgress() { const all = Object.values(progress), got = all.reduce((a, x) => a + x.got, 0), total = all.reduce((a, x) => a + x.total, 0); bootText(`Descargando el tutor (solo la primera vez): ${(got / 1e6).toFixed(1)} de ${(total / 1e6).toFixed(1)} MB`, .8 * got / total); }
  async function engineFile(name, size) {
    const key = PY + '/' + name, have = await local.get(key); if (have) return have;
    progress[name] = { got: 0, total: size };
    const r = await realFetch('engine/' + name.replace('.zip', '.json')); if (!r.ok) throw Error('No se pudo descargar ' + name + ' (' + r.status + ')');
    const parts = [], reader = r.body?.getReader?.();
    if (!reader) { parts.push(new Uint8Array(await r.arrayBuffer())); }
    for (; reader;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); progress[name].got += value.length; showProgress(); }
    let bytes = await new Blob(parts).arrayBuffer(); if (name.endsWith('.zip')) bytes = unb64(JSON.parse(new TextDecoder().decode(bytes)).b64).buffer; local.set(key, bytes); return bytes;
  }

  // ----- Nube: la base se parte en trozos con nombre según su contenido y un índice los une. El índice se escribe al final. -----
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
  const unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  const hash = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 16).map(x => x.toString(16).padStart(2, '0')).join('');
  const index = () => state.db.doc(`data/users/${state.uid}/ruta`), chunk = id => index().collection('chunks').doc(id);
  const once = async fn => { try { return await fn(); } catch (e) { if (e?.code !== 'unavailable') throw e; await new Promise(r => setTimeout(r, 600 + Math.random() * 900)); return fn(); } };
  async function readIndex() { const s = await once(() => index().get()); return s.exists ? s.data() : null; }
  async function download(info) {
    let done = 0; bootText('Abriendo tu progreso…', .85);
    const parts = await Promise.all(info.chunks.map(async id => {
      let raw = await local.get('c/' + id);
      if (!raw) { const s = await once(() => chunk(id).get()); if (!s.exists) throw Error('Falta una parte de tu progreso guardado.'); const d = s.data(); raw = d.gz ? await pipe(unb64(d.b), new DecompressionStream('gzip')) : unb64(d.b); local.set('c/' + id, raw); }
      bootText('', .85 + .05 * ++done / info.chunks.length); return raw;
    }));
    const out = new Uint8Array(info.size); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
    if (at !== info.size) throw Error('Tu progreso guardado está incompleto.');
    return out;
  }
  async function upload() {
    const bytes = state.py.FS.readFile('/data/ruta.sqlite3'), current = await readIndex();
    if ((current?.rev || 0) !== state.rev) { state.blocked = true; cloud('conflict'); return; }
    const ids = [], old = new Set(current?.chunks || []);
    for (let at = 0; at < bytes.length; at += CHUNK) {
      const part = bytes.slice(at, at + CHUNK), id = await hash(part); ids.push(id);
      if (old.has(id)) continue;
      const gz = typeof CompressionStream === 'function';
      await once(async () => chunk(id).set({ gz, b: b64(gz ? await pipe(part, new CompressionStream('gzip')) : part) }));
      local.set('c/' + id, part);
    }
    const next = { rev: state.rev + 1, size: bytes.length, chunks: ids, device: state.device, limit: state.limit, at: Date.now() };
    await index().set(next); state.rev = next.rev; state.saved = next.at;
    const keep = new Set(ids); for (const id of old) if (!keep.has(id)) { chunk(id).delete().catch(() => {}); local.del('c/' + id); }
  }
  function changed() {
    state.dirty = true; if (state.blocked) return;
    local.set('pending', { rev: state.rev, bytes: state.py.FS.readFile('/data/ruta.sqlite3') });
    clearTimeout(changed.timer); changed.timer = setTimeout(flush, document.visibilityState === 'hidden' ? 0 : 900);
  }
  async function flush() {
    if (state.saving || state.blocked || !state.dirty) return state.saving;
    if (!state.db || !state.uid) { cloud('local'); return; }
    state.saving = (async () => {
      try { while (state.dirty && !state.blocked) { state.dirty = false; await upload(); } if (!state.blocked) { await local.del('pending'); cloud('ok'); flush.fails = 0; } }
      catch (e) { state.dirty = true; console.warn('guardar', e?.code || e); flush.fails = (flush.fails || 0) + 1; cloud('error'); if (flush.fails < 6) setTimeout(flush, 4000 * flush.fails); }
      finally { state.saving = null; }
    })();
    return state.saving;
  }
  // Solo se avisa cuando hay algo que saber; guardado normal = silencio.
  function cloud(kind) {
    state.cloud = kind; const bar = $('nube'); if (!bar) return; bar.replaceChildren(); bar.hidden = kind === 'ok'; if (kind === 'ok') return;
    const say = { error: 'Tu avance aún no se guarda en tu cuenta. No cierres esta página.', local: 'Abre esta página con tu cuenta de Claude para guardar tu avance; aquí solo queda en este dispositivo.', conflict: 'Hay avances más recientes de otro dispositivo.', newer: 'Hay avances más recientes de otro dispositivo.' }[kind];
    bar.append(Object.assign(document.createElement('span'), { textContent: say }));
    const act = { error: ['Reintentar', () => { flush.fails = 0; flush(); }], conflict: ['Usar los más recientes', useNewest], newer: ['Actualizar', useNewest] }[kind];
    if (act) bar.append(Object.assign(document.createElement('button'), { textContent: act[0], onclick: act[1] }));
  }
  async function useNewest() { await local.del('pending'); location.reload(); }
  async function lookForNewer() { if (!state.py || !state.db || !state.uid || state.dirty || state.saving || state.blocked) return; try { const i = await readIndex(); if (i && i.rev > state.rev && !state.dirty && !state.saving) { state.blocked = true; cloud('newer'); } } catch {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { clearTimeout(changed.timer); flush(); } else lookForNewer(); });

  // ----- Claude -----
  const WHY = { not_granted: 'Para seguir, permite que esta página use Claude (recárgala y acepta el aviso).', sampling_disabled: 'Claude no está disponible para tu cuenta en esta página.', session_expired: 'Tu sesión de Claude terminó; vuelve a entrar.', refused: 'Claude no quiso responder a esto; prueba con otra redacción.', prompt_too_large: 'El material es demasiado largo para una consulta.' };
  async function ask(need) {
    if (!state.sample) return { error: 'Claude no está disponible aquí. Abre esta página desde claude.ai o la app de Claude con tu cuenta.' };
    try {
      // Calificar merece pensar más; preparar y revisar material va en modo ligero para gastar menos de tu plan.
      const r = await state.sample(need.text, { cache: false, modelTier: 'default', effort: need.role === 'judge' ? 'medium' : 'low' });
      return r.truncated ? { error: 'Claude no alcanzó a terminar; inténtalo de nuevo.' } : { text: r.text };
    } catch (e) {
      console.warn('claude', e?.code, e?.message);
      if (e?.code === 'rate_limited') return { error: e.reason === 'usage_limit' ? 'Llegaste al límite de uso de tu plan de Claude. Inténtalo más tarde; los repasos guardados siguen disponibles.' : 'Claude recibió demasiadas consultas seguidas; espera un momento.' };
      return { error: WHY[e?.code] || 'No se pudo consultar a Claude; inténtalo de nuevo.' };
    }
  }

  // ----- Peticiones de la app -----
  async function serve(method, path, body) {
    await ready;
    const seed = crypto.getRandomValues(new Uint32Array(2)).join('-'); let answers = [];
    for (let turn = 0; turn < 20; turn++) {
      const out = JSON.parse(engine.handle(method, path, body, JSON.stringify(answers), seed));
      if (!out.need) { if (out.changed) changed(); return new Response(out.body, { status: out.status, headers: { 'Content-Type': out.mime } }); }
      answers = answers.slice(0, out.answers);
      answers.push({ key: out.need.key, ...await ask(out.need) });
    }
    return new Response('{"error":"La solicitud no terminó; inténtalo otra vez."}', { status: 500 });
  }
  window.fetch = (input, init = {}) => {
    const url = String(input?.url || input), name = url.split('/').pop().split('?')[0];
    if (url.startsWith('/api/')) return serve(init.method || 'GET', url.split('?')[0], init.body || '');
    if (FILES[name] && engine[name]) return Promise.resolve(new Response(engine[name], { headers: { 'Content-Type': FILES[name] } }));
    return realFetch(input, init);
  };

  // confirm() no existe dentro de un artifact: se pregunta en la página y, si dice que sí, se repite el mismo toque.
  let lastTap = null, yes = null;
  for (const type of ['click', 'change']) document.addEventListener(type, e => { if (!e.target.closest?.('#pregunta')) lastTap = { type, target: e.target }; }, true);
  window.confirm = question => {
    if (yes === question) { yes = null; return true; }
    const tap = lastTap, box = $('pregunta'); $('pregunta-texto').textContent = question; box.showModal();
    $('pregunta-si').onclick = () => { box.close(); yes = question; setTimeout(() => { tap?.target.dispatchEvent(new Event(tap.type, { bubbles: true })); setTimeout(() => { if (yes === question) yes = null; }, 5000); }, 50); };
    $('pregunta-no').onclick = () => box.close();
    return false;
  };

  // ----- Arranque -----
  async function connect() {
    const c = window.claude; if (!c?.use) return;
    const soon = (p, ms) => Promise.race([p.catch(() => null), new Promise(r => setTimeout(() => r(null), ms))]);
    const [db, user] = await Promise.all([soon(c.use('db'), 15000), soon(c.use('user'), 15000)]);
    c.use('sample').then(s => { state.sample = s; }).catch(() => {});
    state.db = db; state.uid = user ? await soon(user.id(), 8000) : null;
  }
  async function boot() {
    bootText('Preparando el tutor…', .02);
    const connected = connect(), sources = realFetch('engine/server.json').then(r => r.json());
    await Promise.all(Object.entries({ 'pyodide.asm.wasm': 9597892, 'python_stdlib.zip': 3394080, 'pyodide-lock.json': 119077 }).map(async ([name, size]) => { engine[name] = await engineFile(name, size); }));
    bootText('Abriendo el tutor…', .82);
    const base = new URL('engine/', document.baseURI).href, { loadPyodide } = await import(base + 'pyodide.js');
    const py = state.py = await loadPyodide({ indexURL: base });
    for (const name of Object.keys(FILES)) delete engine[name];
    py.FS.mkdirTree('/app/learnscience'); py.FS.mkdirTree('/data');
    for (const [path, text] of Object.entries(await sources)) py.FS.writeFile('/app/' + path, text);
    await connected;
    // Qué base abrir: lo que no llegó a subirse desde este dispositivo, la de tu cuenta, o una nueva.
    const pending = await local.get('pending'), info = state.db && state.uid ? await readIndex() : null;
    if (info) { state.rev = info.rev; state.limit = info.limit || state.limit; state.saved = info.at; }
    const mine = pending && pending.rev === state.rev && (info || !(state.db && state.uid) || pending.rev === 0);
    const bytes = mine ? pending.bytes : info ? await download(info) : null;
    if (bytes) py.FS.writeFile('/data/ruta.sqlite3', bytes);
    bootText('Casi listo…', .95); await new Promise(r => setTimeout(r));
    py.runPython("import sys;sys.path.insert(0,'/app');import bridge;bridge.open_db('/data/ruta.sqlite3')");
    const mod = py.pyimport('bridge'); engine.handle = mod.handle; engine.module = mod; mod.set_limit(state.limit);
    const first = JSON.parse(mod.first_profile());
    try { if (!localStorage.getItem('ruta-selected-profile-v1') || first.count === 1) localStorage.setItem('ruta-selected-profile-v1', first.id); } catch {}
    if (mine || first.new) changed();
    if (!state.db || !state.uid) cloud('local');
    $('boot')?.remove(); document.body.classList.remove('booting');
  }
  const ready = boot();
  ready.catch(e => { console.error(e); bootText('No se pudo abrir: ' + (e?.message || e) + '.'); const b = $('boot-retry'); if (b) { b.hidden = false; b.onclick = () => location.reload(); } });
  window.Ruta = { state, ready, flush, limit(n) { state.limit = n; engine.module.set_limit(n); changed(); } };
})();
