// code_practice_v1 (cliente): lógica pura de la práctica de código. Sin red ni navegador.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function element(type = 'div') {
  return { type, textContent: '', value: '', disabled: false, children: [], className: '', append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, addEventListener() {}, classList: { add() {}, remove() {} } };
}
const roots = { app: element('main'), status: element('div') };
global.document = { getElementById: id => (id === 'app' ? roots.app : roots.status), createElement: t => element(t) };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async () => { throw new Error('La prueba no permite red.'); };
const policy = require('../app.js');

const ROOT = path.resolve(__dirname, '..');
const part = fs.readFileSync(path.join(ROOT, 'web', '97-codigo.js'), 'utf8');

const nodes = [{ id: 'n1', name: 'Acumular con ciclos', outcome: 'Escribir un acumulador', level: 0, prerequisites: [], kind: 'concept', probe: { prompt: 'p', kind: 'explanation' } }];
function goal() {
  return {
    id: 'goal-codigo', profile_id: 'perfil-a', goal: 'Python básico', nodes, learner: {}, events: [], reviews: [], lessons: {}, case_log: [],
    coverage: nodes.map(n => ({ id: n.id, name: n.name, status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'procedure', name: 'p', required: true, status: 'UNKNOWN', evidence: [] }] })),
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
  };
}

describe_('salida: comparación determinista', () => {
  it('ignora espacios finales y saltos de línea sobrantes', () => {
    assert.equal(policy.codeOutputMatches('3\n', '3'), true);
    assert.equal(policy.codeOutputMatches('3  \n\n', '3\n'), true);
  });
  it('distingue salto de línea de espacio', () => {
    assert.equal(policy.codeOutputMatches('4', '4'), true);
    assert.equal(policy.codeOutputMatches('A\nB', 'A B'), false);
    assert.equal(policy.codeOutputMatches('4', '5'), false);
  });
});

describe_('Parsons: orden y sangría', () => {
  it('acepta un orden completo con sangría entera', () => {
    const out = policy.codeParsonsOrder(['l1', 'l2'], [{ id: 'l2', indent: 0 }, { id: 'l1', indent: 1 }]);
    assert.deepEqual(out, [{ id: 'l2', indent: 0 }, { id: 'l1', indent: 1 }]);
  });
  it('rechaza líneas repetidas, faltantes o sangría fuera de rango', () => {
    assert.throws(() => policy.codeParsonsOrder(['l1', 'l2'], [{ id: 'l1', indent: 0 }, { id: 'l1', indent: 0 }]));
    assert.throws(() => policy.codeParsonsOrder(['l1', 'l2'], [{ id: 'l1', indent: 0 }]));
    assert.throws(() => policy.codeParsonsOrder(['l1'], [{ id: 'l1', indent: 9 }]));
  });
});

describe_('editor: sangría con cuatro espacios', () => {
  it('añade y quita sangría en la línea del cursor', () => {
    const add = policy.codeIndentText('def f():\nreturn 1', 15, 1);
    assert.equal(add.text, 'def f():\n    return 1');
    const back = policy.codeIndentText(add.text, add.pos, -1);
    assert.equal(back.text, 'def f():\nreturn 1');
  });
});

describe_('evidencia: solo escritura, sin ayuda, primera respuesta', () => {

  it('sin elegibilidad no hay evento de evidencia', () => {
    const g = goal();
    assert.equal(policy.codeEvidenceEvent(g, nodes[0], { status: 'CORRECT', evidence_eligible: false, kind: 'write' }, 'att-1', 'código', null), null);
  });
  it('con elegibilidad crea EVIDENCE determinista con evaluador code-tests-v1', () => {
    const g = goal();
    const prepared = policy.codeEvidenceEvent(g, nodes[0], { status: 'CORRECT', evidence_eligible: true, kind: 'write', error_type: 'none', code_cases: 5, help_used: 0 }, 'att-2', 'código', 80, { item_id: 'code-x', prompt: 'Escribe la función' });
    assert.ok(prepared);
    assert.equal(prepared.event.evidence_role, 'learning', 'el evento es aprendizaje; commitRecord lo registra como EVIDENCE');
    assert.equal(prepared.event.phase, 'INDEPENDENT');
    assert.equal(prepared.event.evaluator_trust, 'deterministic');
    assert.equal(prepared.event.evaluator_version, 'code-tests-v1');
    assert.equal(prepared.event.production_kind, 'code_tests');
    assert.equal(prepared.event.help_used, 0);
    assert.equal(prepared.event.attempt_id, 'att-2');
    assert.equal(prepared.event.code_cases, 5);
  });
  it('un fallo o un UNKNOWN no crea evidencia positiva', () => {
    const g = goal();
    assert.equal(policy.codeEvidenceEvent(g, nodes[0], { status: 'MISCONCEPTION', evidence_eligible: false, kind: 'write' }, 'att-3', 'x', null), null);
    assert.equal(policy.codeEvidenceEvent(g, nodes[0], { status: 'UNKNOWN', evidence_eligible: false, kind: 'write' }, 'att-4', '', null), null);
  });

});

describe_('interfaz: predecir con varias líneas, identidad estable del intento y sin pistas', () => {
  it('la predicción usa un área multilínea, no una línea', () => {
    assert.ok(/const out=E\('textarea'\)/.test(part), 'predecir usa textarea');
    assert.equal(/const out=E\('input'\)/.test(part), false, 'ya no hay input de una línea para predecir');
  });
  it('el intento se guarda por ítem, no se regenera en cada render', () => {
    assert.ok(part.includes("const attemptId=codeUI.attemptId||(codeUI.attemptId=newId('attempt'))"));
    assert.equal(/const attemptId=newId\('attempt'\);\n/.test(part), false);
  });
  it('dice que esta versión no da pistas', () => {
    assert.ok(part.includes('Esta versión no da pistas.'));
    assert.equal(part.includes('Sin pistas en esta versión'), false);
  });
  it('la tarjeta no ofrece «Practicar código» si la ejecución está apagada', () => {
    const card = part.slice(part.indexOf('function codeCard('), part.indexOf('function codeGoal('));
    const gate = card.indexOf("if(codeRunState!==true)");
    const button = card.indexOf("B('Practicar código'");
    assert.ok(gate > 0 && button > gate, 'la comprobación del estado va antes del botón');
    assert.ok(part.includes("fetch('/api/code/status'"), 'consulta el estado del servidor');
  });
});

describe_('interfaz: texto del aprendiz sin HTML ni red', () => {
  it('no usa innerHTML ni inserta HTML en la parte de código', () => {
    assert.equal(/innerHTML|outerHTML|insertAdjacentHTML/.test(part), false);
  });
  it('muestra el aviso de activación de la ejecución', () => {
    assert.ok(part.includes('Ejecuta código en tu PC: actívalo solo si eres el único que usa este servidor'));
    assert.ok(part.includes('LEARNSCIENCE_CODE_RUN=1'));
  });
});

function describe_(name, fn) {
  console.log('# ' + name);
  fn();
}
function it(name, fn) {
  try {
    fn();
    console.log('  ok - ' + name);
  } catch (error) {
    console.error('  FAIL - ' + name + ': ' + error.message);
    process.exitCode = 1;
  }
}
