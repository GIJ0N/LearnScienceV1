// session_close_v1 (cliente): el cierre de sesión solo lee lo registrado hoy. No llama al modelo, no crea evidencia ni
// exposición; «Mañana» no se califica; «Ahora no» no vuelve a insistir durante 7 días.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {} }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
const p = require('../app.js');
global.fetch = async (route) => { if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) }; throw Error('Ruta inesperada ' + route); };
const DAY = 86400000;
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor de la capa', prerequisites: [], level: 0 }, { id: 'b', name: 'Curado', outcome: 'Explicar por qué el curado depende del espesor', prerequisites: ['a'], level: 1 }];
const at = Date.now();
const hoy = at - 60000, ayer = at - 2 * DAY;
function goal(events = [], extra = {}) {
  return { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events, repairEpisodes: [],
    coverage: [], lessons: { a: { check: { prompt: '¿Qué controla el espesor?' } }, b: { check: { prompt: '¿Cómo cura una capa gruesa?' } } }, session: { mode: 'DIAGNOSTIC', node: 'a', stack: [], tries: 0, hints: 0 }, ...extra };
}
const ev = (node, result, ts, extra = {}) => ({ type: 'EVIDENCE', node_id: node, attempt_id: 'x' + Math.random(), result, timestamp: ts, evidence_role: 'learning', ...extra });
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);

// 1. Lo que ya puedes hacer: solo temas acertados hoy, con su enunciado de capacidad.
const g = goal([ev('a', 'CORRECT', hoy, { is_independent: true, help_used: 0 }), ev('b', 'CORRECT', ayer, { is_independent: true, help_used: 0 })]);
assert.deepEqual(p.closeCanDo(g, at), ['Controlar el espesor de la capa'], 'solo cuenta lo acertado hoy');

// 2. Prueba honesta: sin ayuda, con apoyo o pendiente de confirmar.
assert.equal(p.closeProof(g, at), 'Lo resolviste sin ayuda una vez; falta confirmarlo otro día.');
const apoyo = goal([ev('a', 'CORRECT', hoy, { is_independent: false, help_used: 1 })]);
assert.equal(p.closeProof(apoyo, at), 'Lo resolviste con apoyo; falta confirmarlo otro día.');
const nada = goal([ev('a', 'PARTIAL', hoy)]);
assert.match(p.closeProof(nada, at), /falta confirmarlo otro día/, 'sin aciertos hoy no promete nada');
assert.deepEqual(p.closeCanDo(nada, at), [], 'sin aciertos hoy no hay «lo que ya puedes hacer»');

// 3. Mañana: una pregunta que ya existe (repaso con pregunta) y, si no, la del siguiente tema.
const conRepaso = goal([], { reviews: [{ id: 'a', due: at + DAY, question: { prompt: '¿Por qué subir el voltaje puede empeorar una esquina?' } }] });
// Lote 2b2 C: «Mañana» nunca muestra la pregunta del repaso programado (sería la prueba de memoria); nombra el tema.
assert.deepEqual(p.closeTomorrow(conRepaso, at), { review: true, topic: 'Espesor' });
assert.equal(p.closeTomorrow(conRepaso, at).prompt, undefined, 'la pregunta del repaso no sale en el cierre');
assert.deepEqual(p.closeTomorrow(g, at), { topic: 'Espesor' }, 'sin repaso nombra el siguiente tema');

// 4. Solo lectura: el cierre no crea evidencia ni exposición.
const antes = JSON.stringify(g.events);
p.closeCanDo(g, at); p.closeProof(g, at); p.closeTomorrow(g, at);
assert.equal(JSON.stringify(g.events), antes, 'leer el cierre no cambia los eventos');

// 5. «Ahora no» no vuelve a insistir en 7 días.
p.setStoreForTests({ goals: [g], active: g.id, motivation: {} });
p.closeSnooze(at);
assert.equal(p.closeSnoozed(at + 6 * DAY), true, 'dentro de 7 días no insiste');
assert.equal(p.closeSnoozed(at + 8 * DAY), false, 'a partir del día 8 vuelve a ofrecerlo');
assert.equal(p.CLOSE_SNOOZE_MS, 7 * DAY);
// 6. Lote 2b2 C: «Lo que ya puedes hacer» separa lo resuelto sin ayuda de lo que sale con apoyo, con su prueba al lado.
const mixto = goal([ev('a', 'CORRECT', hoy, { is_independent: true, help_used: 0 }), ev('b', 'CORRECT', hoy, { is_independent: false, help_used: 1 })]);
assert.deepEqual(p.closeAchievements(mixto, at), [{ text: 'Controlar el espesor de la capa', unaided: true }, { text: 'Explicar por qué el curado depende del espesor', unaided: false }]);

// 7. Lo recordaste N días después: solo un repaso de hoy acertado sin ayuda, con ≥3 días desde la última exposición.
const recuerdo = (delay, help = 0) => goal([], { reviews: [{ id: 'a', due: at + DAY, step: 2, history: [{ at: hoy, pass: true, help_used: help, delay_ms_from_last_exposure: delay }] }] });
assert.deepEqual(p.closeRecall(recuerdo(9 * DAY), at), { days: 9, name: 'Espesor' });
assert.equal(p.closeRecall(recuerdo(2 * DAY), at), null, 'dos días no cuentan');
assert.equal(p.closeRecall(recuerdo(9 * DAY, 1), at), null, 'con ayuda no cuenta');
// Lote 2b4 1: el cierre no mezcla colocación del diagnóstico con logros; cada grupo lleva su prueba; el texto es verdadero.
const texts = (root, out = []) => { out.push(root.textContent || ''); for (const c of root.children || []) texts(c, out); return out; };
const paras = root => { const out = []; const walk = e => { if (e.type === 'p') out.push(e.textContent); for (const c of e.children || []) walk(c); }; walk(root); return out; };
const colocado = { type: 'PLACEMENT_SKIP', node_id: 'b', basis: 'probed', at: hoy, policy_version: 'placement_v1' };
const diagnostico = ev('a', 'CORRECT', hoy, { evidence_role: 'diagnostic', activity_kind: 'placement_multiple_choice', is_independent: false, help_used: 0 });
const dia = goal([diagnostico, colocado]);
p.setStoreForTests({ goals: [dia], active: dia.id, motivation: {} });
assert.deepEqual(p.closeAchievements(dia, at), [], '1a: un acierto del diagnóstico no es logro ni «con apoyo»');
{
  const box = element(); p.sessionCloseCard(box, dia, at);
  const all = texts(box).join('\n');
  assert.ok(!all.includes('Vas avanzando en'), '1a: el diagnóstico no sale como «Vas avanzando en»');
  assert.ok(paras(box).includes('El diagnóstico ubicó 1 tema que parece que ya conoces; lo confirmaremos en los repasos.'), '1b/1: frase de colocación en su párrafo, singular correcto');
  assert.ok(paras(box).includes('Listo por hoy ✓') || texts(box).includes('Listo por hoy ✓'), '1e: con una respuesta hoy el título es «Listo por hoy ✓»');
}
// Mismo tema en logro y colocación: no se repite como «ubicado».
const mismo = goal([diagnostico, colocado, ev('b', 'CORRECT', hoy, { is_independent: true, help_used: 0 })]);
{ const box = element(); p.sessionCloseCard(box, mismo, at); assert.ok(!texts(box).some(t => t.includes('ubicó')), '1a: no cuenta «ubicado» si el tema ya sale arriba'); }
// 1c: cada grupo lleva su prueba.
const grupos = goal([ev('a', 'CORRECT', hoy, { is_independent: true, help_used: 0 }), ev('b', 'CORRECT', hoy, { is_independent: false, help_used: 1 })]);
{ const box = element(); p.sessionCloseCard(box, grupos, at); const ps = paras(box);
  const iA = ps.indexOf('Lo resolviste sin ayuda una vez; falta confirmarlo otro día.'), iB = ps.indexOf('Lo resolviste con apoyo; falta confirmarlo otro día.');
  assert.ok(iA >= 0 && iB > iA, '1c: la prueba sin ayuda va bajo su grupo y la de apoyo bajo el suyo'); }
// 1e: sin respuestas hoy no hay «Listo por hoy».
{ const box = element(); p.sessionCloseCard(box, goal([]), at); assert.ok(texts(box).includes('Sesión terminada'), '1e: sin respuestas hoy: «Sesión terminada»'); }
// 1d: «Mañana: repasamos» solo si el repaso vence antes de que acabe mañana.
{ const ref = new Date(2026, 11, 24, 20, 0).getTime();
  const manana = goal([], { reviews: [{ id: 'a', due: new Date(2026, 11, 25, 9, 0).getTime() }] });
  assert.equal(p.closeTomorrowText(p.closeTomorrow(manana, ref)), 'Mañana: repasamos «Espesor».');
  const pasado = goal([], { reviews: [{ id: 'a', due: new Date(2026, 11, 26, 9, 0).getTime() }] });
  assert.equal(p.closeTomorrowText(p.closeTomorrow(pasado, ref)), 'Mañana: seguimos con Espesor.', '1d: repaso de pasado mañana no se anuncia para mañana'); }
// Lote 2b5 2: sin aciertos la frase es solo «Hoy trabajaste en X.»; la línea «Mañana: …» va aparte.
{ const box = element(); p.sessionCloseCard(box, goal([]), at); const ps = paras(box);
  // Lote 2d 5 a: sin respuestas hoy no se dice «trabajaste»; se ofrece seguir cuando quiera.
  assert.ok(ps.some(t => t === 'Hoy no respondiste preguntas. Cuando quieras, seguimos con Espesor.'), '2: sin respuestas hoy: «Hoy no respondiste preguntas…» en su propio párrafo');
  const fallo = element(); p.sessionCloseCard(fallo, goal([ev('a', 'PARTIAL', hoy)]), at);
  assert.ok(paras(fallo).some(t => t === 'Hoy trabajaste en Espesor.'), '2b: con una respuesta hoy que no acertó: «Hoy trabajaste en X.»');
  assert.ok(!texts(box).some(t => t.includes('Mañana lo retomamos')), '2: sin «Mañana lo retomamos…» en el cierre sin aciertos');
  assert.ok(ps.some(t => t.startsWith('Mañana: ')), '2: la línea «Mañana: …» sigue visible'); }
console.log('session_close: OK');
