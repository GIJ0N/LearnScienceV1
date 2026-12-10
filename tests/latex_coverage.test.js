// latex_coverage_v2: ninguna fórmula de la batería muestra «\» ni «$» al aprendiz (con $, con $$ o sin $ dentro de una oración);
// comandos nuevos se convierten a MathML; un comando desconocido se dibuja como texto sin barra; lo que no convierte nunca sale crudo.
const assert = require('node:assert/strict');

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

const txt = e => e.type === '#text' ? e.textContent : (e.textContent || '') + (e.children || []).map(txt).join('');
const ser = e => e.type === '#text' ? e.textContent : '<' + e.type + '>' + (e.textContent || '') + (e.children || []).map(ser).join('') + '</' + e.type + '>';
const has = (el, tag) => el.type === tag || (el.children || []).some(c => has(c, tag));
const tags = (el, out = []) => { out.push(el.type); (el.children || []).forEach(c => tags(c, out)); return out; };
const math = (src, display = false) => p.texToMathML(src, display);

// Batería: una expresión por línea (no se parte por «|», que aparece dentro de \mid, \| y |x|).
const BATTERY = String.raw`\lim_{x \to 2} \frac{x^2-4}{x-2}
|\bar{x}|
\hat{\beta}
\vec{v}
\overline{X}
\sigma^2
\Delta T = 25\,^\circ C
\text{kg/m}^3
\left( \frac{a}{b} \right)
\sqrt[3]{x}
\nabla T
\sin^2 x + \cos^2 x = 1
\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}
\mathbb{R}^n
x \in A
A \subset B
\forall x \exists y
\det(A)
\max_{i} x_i
e^{-x}
x_{i,j}
\dot{m}
A \Rightarrow B
y \propto x
X \sim N(\mu,\sigma^2)
50\%
\frac{\partial T}{\partial t}
\int_a^b f(x)\,dx
\oint
\|v\|
\mathcal{N}
\log_2 n
\binom{n}{k}
\tilde{x}
\hbar
\operatorname{tr}(A)
\leftarrow
\Leftrightarrow
\ge 0
\cdot
\mu m
\Omega
\theta_0
\lambda_{max}
\approx
\pm
\{1,2\}
\mathrm{d}x
\ln(x)
\exp(x)
10^{-3}
\frac{1}{2}mv^2
\sum_{i=1}^{n} (x_i-\bar{x})^2
\sqrt{\frac{a}{b}}
a \neq b
a \le b
\infty
\cdots
\quad
\langle x \rangle
\lfloor x \rfloor
\overrightarrow{AB}
\widehat{ABC}
\angle ABC
\perp
\parallel
\cap
\cup
\emptyset
\neg
\land
\lor
\equiv
\mid
\begin{bmatrix} a & b & c \\ d & e & f \\ g & h & i \end{bmatrix}
\begin{cases} x & x \ge 0 \\ -x & x < 0 \end{cases}
\begin{aligned} a &= b \\ c &= d \end{aligned}
\hat{\bar{x}}
\lim_{n \to \infty} \frac{1}{n}
\sqrt[n]{\frac{a}{b}}
\mathbf{v}
\boldsymbol{\sigma}
\mathsf{A}
\mathit{xy}
\mathbb{Z} \cup \mathbb{Q}
\varrho \Upsilon
\operatorname*{argmax}_{x} f(x)
\left\{ x \right\}
\left| x \right|
\left\| v \right\|
\begin{vmatrix} a & b \\ c & d \end{vmatrix}
\begin{Bmatrix} 1 \\ 2 \end{Bmatrix}
\textstyle \sum_i x_i
\displaystyle \frac{1}{2}
\,\!
\% \{ \} \# \& \_
\therefore \because \star \ast \bullet \div
\prime \degree
\implies \iff \sim \simeq \cong \ll \gg
\sum\limits_{i=1}^n i
\int\nolimits_0^1 x\,dx
\left( \foo{x} \right)`.split('\n').map(s => s.trim()).filter(Boolean);

// 1. Batería: sin $ (solo oración), con $ y con $$. Ningún resultado puede mostrar «\» ni «$».
{
  const bad = [];
  for (const e of BATTERY) {
    for (const form of ['$' + e + '$', '$$' + e + '$$', 'Calcula ' + e + ' ahora.']) {
      let out;
      try { out = txt(p.X('p', form)); } catch (err) { out = 'THROW ' + err.message; }
      if (out.includes('\\') || out.includes('$') || out.startsWith('THROW')) bad.push(form + '  =>  ' + out.slice(0, 90));
    }
  }
  assert.deepEqual(bad, [], 'fórmulas que aún muestran LaTeX crudo');
}

// 2. Construcciones clave: elemento MathML esperado.
{
  assert.ok(has(math('\\lim_{x \\to 2} f', true), 'munder'), '\\lim en display con límite debajo');
  assert.ok(has(math('\\lim_{x \\to 2} f', false), 'msub'), '\\lim en línea como subíndice');
  assert.ok(has(math('\\max_{i} x_i', false), 'msub'), '\\max con subíndice');
  assert.ok(has(math('\\operatorname{tr}(A)'), 'mi'), '\\operatorname como mi');
  const hb = math('\\hat{\\bar{x}}');
  assert.equal(tags(hb).filter(t => t === 'mover').length, 2, 'acentos anidados: dos mover');
  assert.ok(has(math('\\overline{X}'), 'mover'), '\\overline usa mover');
  assert.ok(has(math('\\vec{v}'), 'mover'), '\\vec usa mover');
  assert.ok(has(math('\\sqrt[3]{x}'), 'mroot'), '\\sqrt[n] es mroot');
  const bin = math('\\binom{n}{k}');
  assert.ok(has(bin, 'mfrac') && bin.children.some(c => c.attrs.linethickness === '0' || (c.children || []).some(d => d.attrs && d.attrs.linethickness === '0')), '\\binom con mfrac linethickness=0');
  assert.equal(tags(math('\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}')).filter(t => t === 'mtr').length, 2, 'matriz 2x2: dos filas');
  assert.equal(tags(math('\\begin{bmatrix} a & b & c \\\\ d & e & f \\\\ g & h & i \\end{bmatrix}')).filter(t => t === 'mtd').length, 9, 'matriz 3x3: nueve celdas');
  assert.ok(has(math('\\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}'), 'mtable'), 'cases es mtable');
  assert.ok(ser(math('\\mathbb{R}')).includes('ℝ'), '\\mathbb{R} usa ℝ');
  assert.ok(ser(math('\\mathbb{Z}')).includes('ℤ'), '\\mathbb{Z} usa ℤ');
  const findTag = (el, tag) => el.type === tag ? el : (el.children || []).map(c => findTag(c, tag)).find(Boolean) || null;
  assert.equal(findTag(math('\\mathcal{N}'), 'mi').attrs.mathvariant, 'script', '\\mathcal fija mathvariant=script');
  assert.ok(ser(math('\\nabla T')).includes('∇'), '\\nabla es ∇');
  assert.ok(ser(math('\\hbar')).includes('ℏ'), '\\hbar es ℏ');
  assert.ok(ser(math('\\oint')).includes('∮'), '\\oint es ∮');
  assert.ok(ser(math('\\mid')).includes('∣'), '\\mid es ∣');
  assert.ok(ser(math('\\|v\\|')).includes('‖'), '\\| es ‖');
  assert.ok(ser(math('\\left\\{ x \\right\\}')).includes('{'), '\\left\\{ acepta llave');
  assert.ok(ser(math('\\langle x \\rangle')).includes('⟨') && ser(math('\\langle x \\rangle')).includes('⟩'), '\\langle y \\rangle');
  assert.ok(ser(math('\\lfloor x \\rfloor')).includes('⌊'), '\\lfloor');
  assert.ok(ser(math('\\varrho')).includes('ϱ'), '\\varrho');
  assert.ok(ser(math('\\Upsilon')).includes('Υ'), '\\Upsilon');
  assert.ok(ser(math('\\textstyle \\sum_i x_i')).includes('∑'), 'estilo se ignora sin romper');
  assert.ok(ser(math('\\backslash')).includes('<mo>\\</mo>'), '\\backslash es una barra real (única excepción de la batería)');
}

// 3. Degradación: comando desconocido = su nombre en texto recto, sin barra; nunca rechaza la fórmula entera.
{
  const m = math('\\foo{x}');
  assert.ok(m, '\\foo{x} produce MathML');
  assert.ok(has(m, 'mtext') && ser(m).includes('foo') && ser(m).includes('x'), 'dibuja «foo» y x');
  assert.ok(!ser(m).includes('\\'), 'sin barra');
  assert.equal(txt(p.X('p', 'El valor $\\foo{x}$ no se soporta')).includes('\\'), false, 'con $: sin barra');
  assert.equal(txt(p.X('p', 'Dato \\frac{a}{b} y \\foo{x} aquí')).includes('\\'), false, 'sin $ con un comando conocido: sin barra');
  // Llaves desbalanceadas o fórmula inválida: texto sin $ ni barras, nunca el crudo.
  for (const s of ['$\\frac{1$', '$\\frac{1}{$ b', 'a $\\sqrt{2 b$ c', '\\frac{a', '\\frac{1}{2']) {
    const out = txt(p.X('p', s));
    assert.equal(out.includes('\\') || out.includes('$'), false, 'degrada sin crudo: ' + s + ' => ' + out);
  }
}

// 3b. Grados y superíndices sin base (supervisor): sin «^» suelto; x^2 igual que antes.
{
  for (const t of ['La temperatura es 30^\\circ C hoy', 'La temperatura es 25 ^\\circ C hoy', '$30^\\circ C$ y $25 ^\\circ C$', '$$30^\\circ C$$']) {
    const out = txt(p.X('p', t));
    assert.equal(out.includes('^') || out.includes('\\') || out.includes('$'), false, 'grado sin ^ suelto: ' + t + ' => ' + out);
    assert.ok(out.includes('°C'), 'muestra °C: ' + t + ' => ' + out);
  }
  assert.equal(txt(p.X('p', '$x^2$')), 'x2', 'x^2 sigue como superíndice');
  assert.ok(math('^2'), '^2 sin base produce msup con base vacía');
}

// 3c. Matriz 11×10 (excede 10 filas): degradada en $ y en oración, sin «\», «&» ni «$».
{
  const rows = Array.from({ length: 11 }, () => Array.from({ length: 10 }, () => '1').join(' & ')).join(' \\\\ ');
  const src = '\\begin{matrix}' + rows + '\\end{matrix}';
  assert.equal(math(src), null, 'más de 10 filas: rechazada por texToMathML');
  for (const form of ['$' + src + '$', 'Mira ' + src + ' ya.']) {
    const out = txt(p.X('p', form));
    assert.equal(out.includes('\\') || out.includes('&') || out.includes('$'), false, 'matriz degradada sin crudo: ' + out);
  }
}

// 4. Límites: lo inválido sigue siendo null para texToMathML (quien llama degrada).
{
  for (const bad of ['a & b', '\\\\', '\\begin{foo}a\\end{foo}', '\\begin{matrix}' + ' 1 &'.repeat(11) + ' 1 \\end{matrix}', '\\begin{matrix}' + ' 1 \\\\'.repeat(11) + ' 1 \\end{matrix}', '\\begin{pmatrix} 1 & 2 \\end{bmatrix}', '{x', '\\frac{a}']) {
    assert.equal(math(bad), null, 'debe rechazar: ' + bad.slice(0, 50));
  }
}

// 5. Detección sin $: el tramo completo (incluido lo que sigue a \lim y a \sum).
{
  const kinds = t => (p.richParts(t) || []).map(c => c.type === '#text' ? c.textContent : c.type);
  assert.deepEqual(kinds('\\lim_{x \\to 2} \\frac{x^2-4}{x-2}'), ['math'], '\\lim sin $ cubre la fracción');
  assert.deepEqual(kinds('\\sum_{i=1}^{n}(x_i-\\bar{x})^2'), ['math'], '\\sum sin $ cubre todo');
  assert.deepEqual(kinds('50\\% de descuento'), ['math', ' de descuento'], '\\% sin $ se convierte');
}

// 6. Mutaciones (comprobadas a mano): volver a rechazar la fórmula entera ante un comando desconocido, o quitar \lim de la detección, debe romper esta prueba.
{
  assert.ok(p.richParts('El comando \\lim x').length >= 1, 'lim detectado sin $');
}

// 7. audit_fixes_v1 (puntos 2-8 de la auditoría final): puerta de fórmulas, \mathrm con comandos, \( \), modo sin $, espacios, alttext.
{
  const plain = t => txt(p.X('p', t));
  // 2. Puerta: $...$ sin espacio pegado por dentro y no solo dinero es matemática.
  for (const src of ['$f(x)$', '$P(A)$', "$y'$", "$y'' + y = 0$", '$n!$', '$x$', '$T$', '$|x|$']) {
    assert.ok(has(p.X('p', src), 'math'), 'debe renderizar: ' + src);
    assert.equal(plain(src).includes('$'), false, 'sin $ visibles: ' + src);
  }
  for (const money of ['Gasto de $50 y $30 en total.', 'Cuesta $20 o $30.', 'Pagué $5 y luego $ 7', 'Tiene $1,200 de saldo.']) {
    assert.equal(has(p.X('p', money), 'math'), false, 'dinero no es fórmula: ' + money);
    assert.ok(plain(money).includes('$'), 'el dinero conserva su $: ' + money);
  }
  // 3. \mathrm, \mathbf, \text con comandos dentro: MathML con mathvariant, sin barra visible.
  for (const src of ['\\mathrm{N\\cdot m}', 'W/(m\\cdot K)', 'kg\\,m^{-3}', '\\mathrm{\\Omega}', '\\mathrm{\\mu m}', '\\mathrm{^\\circ C}', 'J/(kg\\cdot K)', 'Pa\\cdot s', '180\\,^\\circ\\mathrm{C}', '\\,\\mathrm{kg/m^3}']) {
    for (const form of ['$' + src + '$', 'Valor ' + src + ' aquí.']) {
      const out = plain(form);
      assert.equal(/\\|mathrm|cdot|circ|Omega/.test(out), false, 'sin comandos crudos: ' + form + ' -> ' + out);
      assert.ok(has(p.X('p', form), 'math'), 'convierte a MathML: ' + form);
    }
  }
  assert.ok(p.texToMathML('\\mathrm{N\\cdot m}') !== null, '\\mathrm con comandos dentro no se rechaza');
  assert.ok(JSON.stringify(p.texToMathML('\\mathrm{N\\cdot m}')).includes('"mathvariant":"normal"'), 'el cuerpo de \\mathrm lleva mathvariant');
  // 5. \( \) y \[ \] se normalizan a $ / $$.
  assert.ok(has(p.X('p', '\\( x^2 \\) y \\[ y \\]'), 'math'), '\\( \\) convierte');
  assert.equal(plain('\\( x^2 \\) y \\[ y \\]').includes('\\'), false, 'sin barras de \\( \\)');
  assert.equal(plain('Usa \\( \\alpha \\) aquí.'), 'Usa α aquí.', '\\( \\) con comando: texto limpio');
  // 6. Modo sin $: no se tragan palabras ni espacios.
  assert.equal(plain('Usa \\alpha y \\beta para aplicar'), 'Usa α y β para aplicar', 'sin $: conserva palabras');
  assert.equal(plain('60 \\mu m y la densidad'), '60 μ m y la densidad', 'sin $: conserva « y la densidad»');
  assert.ok(plain('\\det(A)=0 y luego').endsWith(' y luego'), 'sin $: conserva « y luego»');
  const mixed = plain('Con $x^2$ y \\alpha luego');
  assert.equal(mixed.includes('\\'), false, 'texto mixto: el comando suelto sin barra: ' + mixed);
  assert.ok(mixed.includes('luego') && mixed.includes('x'), 'texto mixto conserva palabras: ' + mixed);
  // 7. Espacio tras $, entornos nuevos, \SI y \ce.
  assert.ok(has(p.X('p', '$ \\bar{x}$'), 'math'), '$ \\bar{x}$ renderiza');
  assert.equal(plain('$ \\bar{x}$').includes('bar'), false, '$ \\bar{x}$ sin texto crudo');
  for (const src of ['\\overset{a}{b}', '\\stackrel{a}{b}', '\\underset{a}{b}', '\\xrightarrow{x}', '\\xleftarrow{x}', '\\longrightarrow', '\\rightleftharpoons']) {
    assert.ok(has(p.X('p', '$' + src + '$'), 'math'), 'comando nuevo convierte: ' + src);
    assert.equal(plain('$' + src + '$').includes('\\'), false, 'sin barra: ' + src);
  }
  assert.equal(plain('Medida: \\SI{5}{m} y listo.'), 'Medida: 5 m y listo.', '\\SI{v}{u} -> v u');
  assert.equal(plain('Compuesto \\ce{H2O} aquí.'), 'Compuesto H2O aquí.', '\\ce{...} -> cuerpo sin barras');
  // 8. alttext sin barras para lectores de pantalla.
  const alt = src => p.texToMathML(src).attrs.alttext;
  assert.equal(alt('\\frac{a}{b}').includes('\\'), false, 'alttext sin barras: ' + alt('\\frac{a}{b}'));
  assert.equal(alt('\\mathrm{N\\cdot m}').includes('\\'), false, 'alttext de \\mathrm sin barras');
}

console.log('latex_coverage.test.js: OK (' + BATTERY.length + ' expresiones)');
