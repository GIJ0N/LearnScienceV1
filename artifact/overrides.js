// artifact_v1: lo que cambia de la app dentro de Claude. Se carga después de app.js y reemplaza estas funciones por su nombre.
/* global E, B, X, block, api, task, note, render */
// Sin servidor propio no hay calendario suscribible: el cierre no pregunta la hora.
function closeWhenBlock(box) { box.replaceChildren(); return box; }
function remindersPanel() {}
function reminderNotice() { return false; }
function downloadJson(value, name) {
  (async () => {
    const d = await window.claude?.use?.('downloads');
    if (!d) { note('Aquí no se pueden descargar archivos.', true); return; }
    try { await d.save({ filename: name, data: JSON.stringify(value, null, 2) }); } catch (e) { if (e?.code !== 'cancelled') note('No se descargó el archivo.', true); }
  })();
}
function backupPanel() {
  const box = block('Tu cuenta de Claude'), s = window.Ruta.state, line = E('p', 'Cargando…');
  box.append(line, E('p', 'Preparar lecciones y calificar gasta de tu plan de Claude. Pon aquí un tope por día:'));
  const row = E('div'); row.className = 'two';
  for (const n of [20, 40, 80]) { const b = B((s.limit === n ? '✓ ' : '') + n, () => { window.Ruta.limit(n); render(); }, s.limit !== n); b.setAttribute('aria-pressed', String(s.limit === n)); row.append(b); }
  box.append(row);
  fetch('/api/health').then(r => r.json()).then(h => { line.textContent = `Hoy: ${h.calls_today} de ${h.daily_limit} consultas.` + (s.saved ? ' Último guardado: ' + new Date(s.saved).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : ''); });
}
