// bare_latex_render_v1: enunciados con comandos LaTeX sin `$` (p. ej. `f(x) = \frac{x^{2}-4}{x-2}`) se pintan como MathML.
// Sin `$` y sin comando conocido, el texto queda idéntico a E(). Con `$`, el comportamiento de rich_content_v1 no cambia.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function element(type = 'div', ns = null) {
  return {
    type, ns, textContent: '', value: '', children: [], style: {}, className: '', attrs: {},
    append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; }, prepend() {},
  };
}
const roots = { app: element(), status: element() };
global.document = {
  getElementById: id => roots[id], createElement: t => element(t),
  createElementNS: (ns, name) => element(name, ns),
  createTextNode: s => ({ type: '#text', textContent: s, children: [] }),
};
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async () => { throw Error('sin red en este test'); };
const p = require('../app.js');

// Serializa un árbol MathML o de texto a una cadena comparable.
const ser = e => e.type === '#text' ? e.textContent : '<' + e.type + '>' + (e.textContent || '') + (e.children || []).map(ser).join('') + '</' + e.type + '>';
const kinds = t => (p.richParts(t) || []).map(c => c.type === '#text' ? c.textContent : c.type);
const hasTag = (el, tag) => el.type === tag || (el.children || []).some(c => hasTag(c, tag));
const rendered = t => p.X('p', t);

// 1. Comandos sin `$`: se convierten en matemática completa.
{
  // Solo el tramo matemático se convierte; 'f(x) = ' (separado por espacio) queda como texto.
  const frac = 'f(x) = \\frac{x^{2}-4}{x-2}';
  assert.deepEqual(kinds(frac), ['f(x) = ', 'math'], 'sin $: solo el tramo \\frac{...}{...} es matemática');
  const el = rendered(frac);
  assert.ok(hasTag(el, 'math') && hasTag(el, 'mfrac'), 'el enunciado produce MathML con fracción');
  assert.equal(ser(el.children[1]), ser(p.texToMathML('\\frac{x^{2}-4}{x-2}', false)), 'mismo mecanismo que texToMathML');

  for (const t of ['\\int_0^1 f(x)\\,dx', '\\frac{d}{dx}(x^2)', '\\sum_{i=1}^{n} x_i', '\\sqrt{x}+1']) {
    assert.deepEqual(kinds(t), ['math'], 'comando sin $ convertido completo: ' + t);
    assert.ok(!rendered(t).textContent.includes('\\'), 'sin barra invertida cruda: ' + t);
  }
}

// 2. Texto sin comandos ni `$` no cambia: richParts devuelve null y X() equivale a E().
{
  const plain = ['Calcula la pendiente de la recta', 'x + 2 = 5', 'Sin fórmulas aquí.', 'precio 5 y 6 pesos', 'a/b'];
  for (const t of plain) {
    assert.equal(p.richParts(t), null, 'texto plano intacto: ' + t);
    const el = rendered(t);
    assert.equal(el.textContent, t);
    assert.equal(el.children.length, 0);
  }
}

// 3. Sin ningún comando conocido, el texto queda literal. Un comando conocido que no convierte se degrada (latex_coverage_v2): sin `$` ni barra.
{
  assert.equal(p.richParts('El comando \\foo{x} no se soporta'), null, 'sin comando conocido queda literal');
  assert.equal(rendered('El comando \\foo{x} no se soporta').textContent, 'El comando \\foo{x} no se soporta');
  const flat = e => e.type === '#text' ? e.textContent : (e.textContent || '') + (e.children || []).map(flat).join('');
  for (const t of ['\\frac{a}', '\\frac{' + 'a'.repeat(250) + '}{b}']) {
    const shown = flat(rendered(t));
    assert.equal(shown.includes('\\'), false, 'no convertible se degrada sin barra: ' + shown.slice(0, 30));
    assert.ok(shown.startsWith('frac{'), 'degradado a texto: ' + shown.slice(0, 30));
  }
  assert.ok(flat(rendered('\\begin{matrix}a\\end{matrix}')).length > 0 && !flat(rendered('\\begin{matrix}a\\end{matrix}')).includes('\\'), 'matriz válida se convierte');
}

// 6. Tramos: solo la parte matemática se convierte; el texto alrededor conserva sus espacios.
{
  const spaced = 'Explica por qué el número \\frac{9}{4} es racional.';
  assert.deepEqual(kinds(spaced), ['Explica por qué el número ', 'math', ' es racional.'], 'espacios intactos alrededor del tramo');
  assert.equal(p.richParts(spaced)[0].textContent, 'Explica por qué el número ');
  assert.equal(p.richParts(spaced)[2].textContent, ' es racional.');
  assert.equal(ser(p.richParts(spaced)[1]), ser(p.texToMathML('\\frac{9}{4}', false)));

  const limit = 'Dada f(x) = \\frac{x^{2}-4}{x-2}, ¿cuál es el límite?';
  assert.deepEqual(kinds(limit), ['Dada f(x) = ', 'math', ', ¿cuál es el límite?'], 'Dada y la pregunta quedan como texto');

  assert.deepEqual(kinds('\\int_0^1 x^2 dx'), ['math'], 'integral sola: todo math (dx es diferencial, no palabra)');
  assert.deepEqual(kinds('x \\to \\infty'), ['x ', 'math'], 'el espacio antes del comando es texto');

  // Sin pegado no se arrastra el prefijo: 'f(x) = ' sigue siendo texto; pegado sin espacio sí entra.
  assert.deepEqual(kinds('el valor 2\\cdot x es'), ['el valor ', 'math', ' x es'], 'el operando pegado entra; una letra suelta seguida de palabra es texto (audit_fixes_v1, punto 6)');
  assert.deepEqual(kinds('Con \\frac{1}{2}.'), ['Con ', 'math', '.'], 'punto final queda como texto');

  // Un tramo que no convierte se degrada (latex_coverage_v2: sin barra) y no impide convertir los siguientes.
  const partial = p.richParts('malo \\frac{a bueno \\frac{1}{2} fin');
  assert.ok(partial && partial.length === 3 && partial[0].textContent === 'malo frac{a bueno ', 'llave sin cerrar: tramo degradado sin barra');
  assert.equal(partial[2].textContent, ' fin');

  // Un enunciado con texto y tramo: el texto nunca se convierte en matemática.
  for (const c of p.richParts(limit).filter(x => x.type === '#text')) assert.ok(!hasTag(c, 'math'));
}

// 7. Estado de la laguna en español (solo UI).
{
  assert.equal(p.gapStatusLabel('CONFIRMED'), 'confirmada');
  assert.equal(p.gapStatusLabel('SUSPECTED'), 'sospechada');
  assert.equal(p.gapStatusLabel('REJECTED'), 'descartada');
  assert.equal(p.gapStatusLabel(undefined), 'incierta');
  const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.ok(!/\(\$\{episode\.selected_gap\??\.status/.test(src), 'la laguna no interpola el estado crudo en inglés');
  assert.ok(src.includes('(${gapStatusLabel(episode.selected_gap?.status)})'), 'la laguna usa la etiqueta en español (teach)');
  assert.ok(src.includes('(${gapStatusLabel(episode.selected_gap.status)})'), 'la laguna usa la etiqueta en español (diagnóstico)');
}

// 4. Texto con `$` sigue igual que antes (rich_content_v1).
{
  assert.deepEqual(kinds('Sea $x$ la incógnita'), ['Sea ', 'math', ' la incógnita']);
  assert.equal(p.richParts('Usa $ab$ y $cd$ hoy'), null);
  const mixed = 'Pendiente $m = \\frac{y_2-y_1}{x_2-x_1}$ fin';
  assert.deepEqual(kinds(mixed), ['Pendiente ', 'math', ' fin']);
}

// 5. El texto del aprendiz y el historial siguen usando X() (sin innerHTML) y el prompt de historial se pinta con X().
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.ok(src.includes("X('p','Pregunta: '+q)"), 'historial: el enunciado usa X()');
  assert.ok(!src.includes("E('p','Pregunta: '+q)"), 'historial: no queda E() con el enunciado');
  assert.ok(src.includes("X('p','Evaluación: '+"), 'historial: la evaluación del modelo usa X()');
  assert.ok(!src.includes('innerHTML'), 'sin innerHTML');
}

console.log('bare_latex_render tests: OK');
