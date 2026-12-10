// language_practice_v1 (cliente): calificación, repaso Leitner, dictado, retroalimentación en dos pasos y métricas.
// Lógica pura de app.js sobre metas sintéticas. Sin red ni navegador.
const assert = require('node:assert/strict');

function element(type = 'div') {
  return { type, textContent: '', value: '', disabled: false, children: [], className: '', append(...i) { this.children.push(...i); }, appendChild(i) { this.children.push(i); return i; }, replaceChildren(...i) { this.children = i; }, setAttribute() {}, setProperty() {}, addEventListener() {}, style: {} };
}
const roots = { app: element('main'), status: element('div') };
global.document = { getElementById: id => (id === 'app' ? roots.app : roots.status), createElement: t => element(t) };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const realFetch = async () => { throw new Error('La prueba no permite red.'); };
global.fetch = realFetch;
const policy = require('../app.js');

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime(); // mediodía local: sin saltos de horario
const D0 = at(2026, 12, 1);
const nodes = [
  { id: 'n1', name: 'Vocabulario de la tienda', outcome: 'Usar palabras', level: 0, prerequisites: [], kind: 'concept', probe: { prompt: 'p', kind: 'explanation' } },
];
const card = (extra = {}) => ({ id: 'v1', word: 'house', translation: 'casa', example: 'The house is big.', alts: ['hogar'], note: '', level: 0, due: '2026-12-01', created_at: D0, reviews: [], ...extra });

function goal(extra = {}) {
  const g = {
    id: 'goal-idiomas', profile_id: 'perfil-a', goal: 'Inglés B1', nodes, learner: {}, events: [], reviews: [], lessons: {},
    coverage: nodes.map(n => ({ id: n.id, name: n.name, status: 'UNKNOWN', confidence: 0, dimensions: [{ id: 'conceptual', name: 'c', required: true, status: 'UNKNOWN', evidence: [] }] })),
    session: { mode: 'DIAGNOSTIC', node: null, stack: [], tries: 0, hints: 0 },
    domain_profile: 'language', language: { target: 'en', native: 'es', mcer: 'B1' }, vocab: [], ...extra,
  };
  policy.setStoreForTests({ goals: [g], active: g.id });
  return g;
}
const footprint = g => JSON.stringify({
  placement: policy.placementStatuses(g), coverage: g.coverage, evidence: g.events.filter(e => e.type === 'EVIDENCE').length,
  lessons: g.lessons, session: g.session, reviews: g.reviews, nonLang: g.events.filter(e => !String(e.type).startsWith('LANG_')),
});

// 1. Constantes.
{
  assert.equal(policy.LANG_VERSION, 'language_practice_v1');
  assert.deepEqual([...policy.LANG_INTERVALS], [1, 3, 7, 14, 30]);
  assert.equal(policy.LANG_VOCAB_MAX, 3000);
}

// 2. Calificación: normalización de mayúsculas, espacios y signos.
{
  assert.equal(policy.langGrade(' CASA. ', card(), 'target_to_native'), 'ok');
  assert.equal(policy.langGrade(' Hogar!! ', card(), 'target_to_native'), 'ok');
  assert.equal(policy.langGrade('  ', card(), 'target_to_native'), 'fallo');
  assert.equal(policy.langGrade('  HOUSE ', card(), 'native_to_target'), 'ok');
  assert.equal(policy.langGrade('house!', card(), 'native_to_target'), 'ok');
  assert.equal(policy.langGrade('casa', card(), 'target_to_native'), 'ok');
  assert.equal(policy.langGrade('perro', card(), 'target_to_native'), 'fallo');
}

// 3. «Casi»: solo falla un acento. No cuenta como acierto.
{
  const cafe = card({ word: 'café', translation: 'café' });
  assert.equal(policy.langGrade('cafe', cafe, 'native_to_target'), 'casi');
  assert.equal(policy.langGrade('café', cafe, 'native_to_target'), 'ok');
  assert.notEqual(policy.langGrade('cafe', cafe, 'native_to_target'), 'ok');
}

// 4. Alternativas: aceptadas en meta→español; en español→meta solo la palabra.
{
  assert.equal(policy.langGrade('hogar', card(), 'target_to_native'), 'ok');
  assert.equal(policy.langGrade('hogar', card(), 'native_to_target'), 'fallo');
}

// 5. Leitner: acierto avanza, fallo vuelve a 1 día, casi no cambia nada.
{
  let c = card();
  c = policy.langSchedule(c, 'ok', '2026-12-01');
  assert.equal(c.level, 1);
  assert.equal(c.due, '2026-12-04');
  c = policy.langSchedule(c, 'ok', '2026-12-04');
  assert.equal(c.level, 2);
  assert.equal(c.due, '2026-12-11');
  c = policy.langSchedule(c, 'fallo', '2026-12-11');
  assert.equal(c.level, 0);
  assert.equal(c.due, '2026-12-12');
  const same = policy.langSchedule(c, 'casi', '2026-12-11');
  assert.deepEqual(same, c);
  let top = card({ level: 4, due: '2026-12-01' });
  top = policy.langSchedule(top, 'ok', '2026-12-01');
  assert.equal(top.level, 4);
  assert.equal(top.due, '2026-12-31');
}

// 6. Días locales: langAddDays cruza fin de mes sin depender de la hora.
{
  assert.equal(policy.langAddDays('2026-12-30', 3), '2027-01-02');
}

// 7. Repaso sobre la meta: registra evento LANG_REVIEW sin evidencia; fallo y acierto actualizan la tarjeta.
{
  const g = goal({ vocab: [card()] });
  const before = footprint(g);
  const result = policy.langReview(g, 'v1', 'native_to_target', 'house', D0);
  assert.equal(result, 'ok');
  const c = g.vocab[0];
  assert.equal(c.level, 1);
  assert.equal(c.reviews.length, 1);
  const ev = g.events.find(e => e.type === 'LANG_REVIEW');
  assert.equal(ev.creates_evidence, false);
  assert.equal(footprint(g), before);
}

// 8. «Casi» en repaso: no registra revisión ni mueve la tarjeta.
{
  const g = goal({ vocab: [card({ word: 'café', translation: 'café' })] });
  const result = policy.langReview(g, 'v1', 'native_to_target', 'cafe', D0);
  assert.equal(result, 'casi');
  assert.equal(g.vocab[0].reviews.length, 0);
  assert.equal(g.vocab[0].level, 0);
}

// 9. Dominio: 2 aciertos sin ayuda en días distintos y el último ≥7 días después del primero.
{
  const mk = days => card({ reviews: days.map(d => ({ day: d, direction: 'native_to_target', result: 'ok', unaided: true })) });
  assert.equal(policy.langMastered(mk(['2026-12-01', '2026-12-03'])), false);
  assert.equal(policy.langMastered(mk(['2026-12-01', '2026-12-01'])), false);
  assert.equal(policy.langMastered(mk(['2026-12-01', '2026-12-08'])), true);
  const withFailure = card({ reviews: [
    { day: '2026-12-01', direction: 'native_to_target', result: 'ok', unaided: true },
    { day: '2026-12-08', direction: 'native_to_target', result: 'fallo', unaided: true }] });
  assert.equal(policy.langMastered(withFailure), false);
  const g = goal({ vocab: [mk(['2026-12-01', '2026-12-08'])] });
  assert.deepEqual(policy.langMetrics(g), { dominated: 1, total: 1, dictation: { sentences: 0, correct: 0, total: 0 } });
}

// 10. Alta de palabras: sin duplicados normalizados, con límite, sin evidencia.
{
  const g = goal({ vocab: [card()] });
  const before = footprint(g);
  assert.throws(() => policy.langAddWords(g, [{ word: 'HOUSE', translation: 'otra', example: 'The house.', alts: [], note: '' }], D0), /ya está/);
  const added = policy.langAddWords(g, [{ word: 'dog', translation: 'perro', example: 'The dog barks.', alts: [], note: '' }], D0);
  assert.equal(added.length, 1);
  assert.equal(g.vocab.length, 2);
  assert.equal(g.vocab[1].due, '2026-12-01');
  assert.equal(footprint(g), before);
  const full = goal({ vocab: Array.from({ length: policy.LANG_VOCAB_MAX }, (_, i) => card({ id: 'x' + i, word: 'w' + i })) });
  assert.throws(() => policy.langAddWords(full, [{ word: 'nueva', translation: 'n', example: 'nueva aquí', alts: [], note: '' }], D0), /3000/);
}

// 11. Dictado: diferencias por palabra, sin tolerar palabras cambiadas.
{
  const d = policy.langDictationDiff('the house is big', 'the hose is big');
  assert.equal(d.ok, false);
  assert.deepEqual(d.words.map(w => w.ok), [true, false, true, true]);
  assert.equal(d.words[1].typed, 'hose');
  const same = policy.langDictationDiff('The house is big.', 'the house is big');
  assert.equal(same.ok, true);
  const short = policy.langDictationDiff('the house is big', 'the house');
  assert.equal(short.missing, 2);
}

// 12. Voz: la actividad solo aparece si hay voz para el idioma meta.
{
  assert.equal(policy.langVoiceAvailable('en', [{ lang: 'en-US' }]), true);
  assert.equal(policy.langVoiceAvailable('de', [{ lang: 'en-US' }]), false);
  assert.equal(policy.langVoiceAvailable('en', []), false);
  const g = goal({ vocab: [card()] });
  assert.equal(policy.langDictationAvailable(g, []), false);
  assert.equal(policy.langDictationAvailable(g, [{ lang: 'en-GB' }]), true);
  assert.equal(policy.langDictationAvailable(goal({ domain_profile: 'engineering' }), [{ lang: 'en' }]), false);
}

// 13. Retroalimentación paso 1: sin forma correcta; el paso 2 solo la da para lo no resuelto.
{
  const errors = [{ id: 'e1', fragment: 'tengo', type: 'tiempo verbal', hint: 'Piensa en el pasado.', correct: 'tuve' }];
  const view = policy.langFeedbackView(errors);
  assert.equal(JSON.stringify(view).includes('tuve'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(view[0], 'correct'), false);
  const merged = policy.langRecheckMerge(errors, [{ id: 'e1', resolved: false, correct: 'tuve' }]);
  assert.equal(merged[0].correct, 'tuve');
  const resolved = policy.langRecheckMerge(errors, [{ id: 'e1', resolved: true, correct: '' }]);
  assert.equal(resolved[0].resolved, true);
  assert.equal(resolved[0].correct, undefined);
}

// 14. Métricas de la meta y ausencia de cambios en cobertura y evidencia.
{
  const g = goal({ vocab: [card(), card({ id: 'v2', word: 'dog', translation: 'perro' })] });
  const before = footprint(g);
  policy.langReview(g, 'v2', 'target_to_native', 'perro', D0);
  assert.equal(footprint(g), before);
  assert.deepEqual(policy.langMetrics(g), { dominated: 0, total: 2, dictation: { sentences: 0, correct: 0, total: 0 } });
}


// 15. Dictado por alineación: una palabra de más o de menos no desplaza el resto.
{
  const extra = policy.langDictationDiff('the house is big', 'the big house is big');
  assert.equal(extra.ok, false);
  assert.equal(extra.extra, 1);
  assert.equal(extra.correct, 4);
  const missing = policy.langDictationDiff('the house is big', 'the house big');
  assert.equal(missing.missing, 1);
  assert.equal(missing.correct, 3);
  const sub = policy.langDictationDiff('the house is big', 'the hose is big');
  assert.equal(sub.correct, 3);
}

// 16. Métricas de dictado por meta.
{
  const g = goal({ events: [
    { type: 'LANG_DICTATION', correct_words: 3, total_words: 4, creates_evidence: false },
    { type: 'LANG_DICTATION', correct_words: 2, total_words: 2, creates_evidence: false }] });
  assert.deepEqual(policy.langDictationMetrics(g), { sentences: 2, correct: 5, total: 6 });
}

// --- Interfaz con DOM simulado ---
function walk(node, out = []) {
  if (!node || typeof node === 'string') return out;
  out.push(node);
  for (const c of node.children || []) walk(c, out);
  return out;
}
function allText(node) {
  if (typeof node === 'string') return node;
  return [node.textContent || '', ...(node.children || []).map(allText)].join(' ');
}
function button(label) {
  return walk(roots.app).find(n => n.type === 'button' && n.textContent === label);
}
function mockFetch(replies) {
  global.fetch = async url => {
    if (!(url in replies)) throw new Error('ruta sin respuesta simulada: ' + url);
    return { ok: true, status: 200, json: async () => replies[url] };
  };
}

(async () => {
  // Paso 1 → render → errores subrayados → corregir → paso 2, sin perder el borrador.
  const g = goal({ vocab: [card({ due: '2000-01-01' })] });
  policy.setPageForTests('idiomas');
  policy.setLangUIForTests({ goalId: g.id });
  mockFetch({
    '/api/lang/feedback': { schema_version: 'language_practice_v1', errors: [{ id: 'e1', fragment: 'tengo', type: 'tiempo verbal', hint: 'Piensa en el pasado.' }] },
    '/api/lang/feedback/recheck': { schema_version: 'language_practice_v1', results: [{ id: 'e1', resolved: false, correct: 'tuve' }] },
  });
  policy.langView();
  const draftTa = () => walk(roots.app).filter(n => n.type === 'textarea')[0];
  draftTa().value = 'Ayer yo tengo que ir a la tienda.';
  await button('Pedir revisión').onclick();
  assert.ok(walk(roots.app).some(n => n.type === 'u' && n.textContent === 'tengo'), 'el fragmento debe quedar subrayado');
  assert.equal(draftTa().value, 'Ayer yo tengo que ir a la tienda.', 'el borrador se conserva tras render');
  assert.equal(allText(roots.app).includes('tuve'), false, 'el paso 1 no revela la forma correcta');
  const corrected = walk(roots.app).filter(n => n.type === 'textarea')[1];
  corrected.value = 'Ayer yo tuve que ir a la tienda.';
  await button('Comprobar mi corrección').onclick();
  assert.ok(allText(roots.app).includes('forma correcta «tuve»'), 'el paso 2 da la forma de lo no resuelto');

  // Ver respuesta: muestra palabra y traducción correctas.
  policy.setLangUIForTests({ goalId: g.id });
  policy.langView();
  const answer = walk(roots.app).filter(n => n.type === 'input').find(n => n.spellcheck === false);
  button('Ver respuesta (cuenta como fallo)').onclick();
  assert.ok(allText(roots.app).includes('Respuesta correcta: house = casa'), 'tras fallo se muestra la respuesta');

  // Atributos de los campos de respuesta.
  assert.ok(answer, 'el campo de repaso existe');
  assert.equal(answer.autocapitalize, 'none');
  assert.equal(answer.autocomplete, 'off');
  assert.equal(answer.autocorrect, 'off');
  assert.equal(answer.lang, 'es', 'meta→español se escribe en la lengua materna');

  // Voces: al llegar tarde, se escucha voiceschanged una sola vez y se vuelve a pintar.
  const listeners = [];
  let voices = [];
  global.speechSynthesis = { getVoices: () => voices, addEventListener: (ev, fn) => listeners.push({ ev, fn }) };
  policy.setLangUIForTests({ goalId: g.id });
  policy.langView();
  policy.langVoices();
  assert.equal(listeners.length, 1, 'un solo listener');
  assert.equal(listeners[0].ev, 'voiceschanged');
  assert.ok(allText(roots.app).includes('necesita una voz del navegador'));
  voices = [{ lang: 'en-US' }];
  listeners[0].fn();
  assert.ok(allText(roots.app).includes('Escucha (dictado)'), 'al llegar la voz se vuelve a pintar la actividad');
  const dict = walk(roots.app).filter(n => n.type === 'input').find(n => n.lang === 'en');
  assert.ok(dict && dict.spellcheck === false && dict.autocorrect === 'off', 'el dictado usa el idioma meta');
  delete global.speechSynthesis;
  global.fetch = realFetch;
  console.log('language_practice.test.js: OK');
})().catch(error => { console.error(error); process.exit(1); });
