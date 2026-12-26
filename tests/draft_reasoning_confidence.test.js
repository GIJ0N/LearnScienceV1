// Lote 2d 9: el borrador de una respuesta guarda también el razonamiento y la confianza; un borrador antiguo (texto plano) sigue leyéndose.
const assert = require('node:assert/strict');
const store = new Map();
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
global.fetch = async () => ({ ok: true, json: async () => ({ ok: true, revision: 2 }) });
console.error = () => {};
const p = require('../app.js');
(async () => {
  // 1. Ida y vuelta: respuesta, razonamiento y confianza.
  p.draftWriteFields('perfil-x', 'actividad-1', { text: 'El desengrase quita el aceite.', reasoning: 'Lo pensé por el orden de los pasos.', confidence: '70' });
  const leido = p.draftReadFields('perfil-x', 'actividad-1');
  assert.deepEqual(leido, { text: 'El desengrase quita el aceite.', reasoning: 'Lo pensé por el orden de los pasos.', confidence: '70' }, 'el borrador conserva respuesta, razonamiento y confianza');
  // 2. Un borrador antiguo en texto plano se lee como respuesta.
  store.set('ls-draft:perfil-x:actividad-2', 'Respuesta vieja sin razonamiento');
  assert.deepEqual(p.draftReadFields('perfil-x', 'actividad-2'), { text: 'Respuesta vieja sin razonamiento', reasoning: '', confidence: '' });
  // 3. Sin contenido se borra el borrador.
  p.draftWriteFields('perfil-x', 'actividad-1', { text: '', reasoning: '', confidence: '' });
  assert.equal(store.has('ls-draft:perfil-x:actividad-1'), false, 'sin nada escrito no queda borrador');
  // 4. Un borrador muy largo no corta el JSON: se recorta dentro del límite y sigue leyéndose como campos.
  p.draftWriteFields('perfil-x', 'actividad-3', { text: 'a'.repeat(1800), reasoning: '"'.repeat(1200), confidence: '50' });
  const largo = p.draftReadFields('perfil-x', 'actividad-3');
  assert.equal(largo.confidence, '50', 'con texto largo la confianza se conserva');
  assert.ok(largo.text.length > 0 && largo.reasoning.length > 0, 'con texto largo siguen ambos campos');
  assert.ok(store.get('ls-draft:perfil-x:actividad-3').length <= 4000, 'el borrador guardado cabe en el límite (4000)');
  console.log('draft_reasoning_confidence: OK');
})().catch(error => { process.stderr.write(String(error && error.stack || error) + '\n'); process.exit(1); });

// Lote 2d 9: gramática de la reparación. Los textos visibles no llevan «dla», «El pregunta» ni «importado» en femenino.
{
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..', 'web');
  const src = ['78-registro-reparacion.js', '07-explorar-expresiones.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  assert.equal(/\bdla\b/.test(src), false, 'no queda «dla» en textos de la reparación');
  assert.equal(src.includes('El pregunta'), false, 'no queda «El pregunta»');
  assert.equal(src.includes('La reparación importado'), false, 'no queda «La reparación importado»');
  assert.equal(src.includes('La reparación importada excede'), true, 'la frase de límite de diagnósticos concuerda');
}
