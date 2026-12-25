// Lote 2e A (2d 11): pruebas que detectan las mutaciones que antes nadie veía.
// Parte de comportamiento (app.js en Node, DOM simulado) y parte de texto de web/ para las funciones no exportadas.
// Cada bloque nombra la mutación que detecta; el mismo archivo se ejecuta con la mutación aplicada y debe fallar.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const leer = f => fs.readFileSync(path.join(__dirname, '..', 'web', f), 'utf8');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {} }; }
function textos(node, out = []) { if (!node || typeof node !== 'object') return out; if (typeof node.textContent === 'string' && node.textContent) out.push(node.textContent); for (const c of node.children || []) textos(c, out); return out; }
global.document = { getElementById: () => element(), createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.fetch = async () => { throw Error('sin red en pruebas'); };
console.error = () => {};
const p = require('../app.js');
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
const DAY = 86400000;
const base = new Date(); base.setHours(12, 0, 0, 0); const hoy = base.getTime();

// ---- M1: «Esto está mal» usa el reporte de la actividad abierta (studyPut.report), no el genérico.
{
  const d85 = leer('85-sesion-diaria.js');
  assert.match(d85, /if\(studyPut&&studyPut\.report\)\{studyPut\.report\(open,holder\);return\}/, 'reportButton cede a studyPut.report cuando la actividad lo ofrece');
}

// ---- M2: cerrar el día exige una respuesta propia de hoy (un «No sé» no cierra la racha).
{
  const goal = { id: 'g', goal: 'Meta', events: [], nodes: [], reviews: [], daily: { extra_due: 0 } };
  const store = { goals: [goal], active: 'g', motivation: {} };
  p.setStoreForTests(store);
  p.sessionCloseCard(element(), goal, hoy);
  assert.equal(p.streak(store, hoy, 10).week.at(-1), false, 'cerrar sin respuestas no marca el día');
  const box = element(); p.hoyDayDone(box, goal, hoy);
  assert.equal(p.streak(store, hoy, 10).week.at(-1), false, 'Hoy sin respuestas tampoco marca el día');
  assert.ok(textos(box).includes('Sesión terminada'), 'Hoy sin respuestas dice «Sesión terminada», no «Listo por hoy»');
}

// ---- M3: «Quedan N repasos» se muestra en el cierre.
{
  const goal = { id: 'g', goal: 'Meta', events: [], nodes: [], reviews: [], daily: { extra_due: 2 } };
  p.setStoreForTests({ goals: [goal], active: 'g', motivation: {} });
  const box = element(); p.sessionCloseCard(box, goal, hoy);
  assert.ok(textos(box).includes('Quedan 2 repasos para otro día.'), 'el cierre dice cuántos repasos quedan');
}

// ---- M4: un hito (tema completado) se ve aunque la meta de respuestas esté apagada.
{
  const goal = { id: 'g', goal: 'Meta', nodes: [{ id: 'a', name: 'Espesor' }], reviews: [], events: [{ type: 'EVIDENCE', node_id: 'a', attempt_id: 'x1', result: 'CORRECT', timestamp: hoy }], motivation: undefined };
  p.setStoreForTests({ goals: [goal], active: 'g', motivation: {} });
  assert.equal(p.dailyTargetOn({}), false, 'la meta está apagada en esta prueba');
  p.setMilestoneForTests({ goal_id: 'g', node_id: 'a', attempt_id: 'x1', name: 'Espesor', supported: false, awaiting_delayed: false, review: false, unaided: 1, next_review: null, next_reason: '' });
  const box = element(); p.setPageForTests('session');
  const src = leer('90-cierre-hosting.js');
  assert.match(src, /if\(m\)box\.append\(milestonePanel\(m\)\);/, 'el hito se pinta sin depender de la meta de respuestas');
  p.topicClosureScreen(box, goal);
  assert.ok(textos(box).includes('Tema completado'), 'con la meta apagada el hito sigue visible');
  p.setMilestoneForTests(null);
}

// ---- M5: dailyTurn en las salidas que cambian la actividad de hoy (fin de práctica, fin de intercalada,
// cierre de visita y «Seguir y volver otro día» de la oferta corta).
{
  const d40 = leer('40-ensenanza-repaso.js'), d50 = leer('50-practica-contraste.js'), d55 = leer('55-produccion-retos.js'), d80 = leer('80-tutor-ruta.js');
  assert.match(d50, /function endMixed\(goal\)\{[^\n]*dailyTurn\(goal,\(\)=>render\(\),was\)\}/, 'endMixed pasa por dailyTurn');
  assert.match(d55, /function endProduction\(goal\)\{[^\n]*dailyTurn\(goal,\(\)=>render\(\),was\)\}/, 'endProduction pasa por dailyTurn');
  assert.match(d80, /function visitCloseView\(b,goal\)\{[^\n]*dailyTurn\(goal,\(\)=>continuePending\(goal\)\)\}/, 'visitCloseView pasa por dailyTurn');
  assert.match(d40, /B\('Seguir y volver otro día',\(\)=>\{goal\.session\.short_offer=null;save\(\);dailyTurn\(goal,\(\)=>continuePending\(goal\)\)\},true\)/, 'shortOffer pasa por dailyTurn');
}

// ---- Punto 14: «Repaso hecho» en un tema saltado por el diagnóstico (el hito es de repaso, no «Tema completado»).
{
  const goal = { id: 'g', goal: 'Meta', nodes: [{ id: 'a', name: 'Espesor' }], reviews: [],
    events: [{ type: 'PLACEMENT_SKIP', node_id: 'a', basis: 'probed', at: hoy - DAY }, { type: 'EVIDENCE', node_id: 'a', attempt_id: 'r1', result: 'CORRECT', timestamp: hoy, is_independent: true, help_used: 0 }] };
  p.setStoreForTests({ goals: [goal], active: 'g', motivation: {} });
  p.setMilestoneForTests({ goal_id: 'g', node_id: 'a', attempt_id: 'r1', name: 'Espesor', supported: false, awaiting_delayed: false, review: true, unaided: 1, next_review: null, next_reason: '' });
  const box = element();
  p.topicClosureScreen(box, goal);
  const t = textos(box);
  assert.ok(t.includes('Repaso hecho'), 'el repaso de un tema saltado se llama «Repaso hecho»: ' + t.join(' | '));
  assert.ok(!t.includes('Tema completado'), 'un repaso no se presenta como tema completado');
  p.setMilestoneForTests(null);
  p.setStoreForTests({ goals: [], active: null, motivation: {} });
}

// ---- Punto 15 c (2e C): «y N más» va junto a la lista de logros y antes de la frase de prueba.
{
  const nodos = ['a', 'b', 'c'].map((id, i) => ({ id, name: ['Espesor', 'Curado', 'Adherencia'][i], outcome: 'Resultado ' + id, prerequisites: [], level: 0, kind: 'procedure' }));
  const events = nodos.map((n, i) => ({ type: 'EVIDENCE', node_id: n.id, attempt_id: 'h' + i, result: 'CORRECT', timestamp: hoy - 1000 * (i + 1), is_independent: true, help_used: 0 }));
  const goal = { id: 'g', goal: 'Meta', nodes: nodos, reviews: [], events, daily: { extra_due: 0 } };
  p.setStoreForTests({ goals: [goal], active: 'g', motivation: {} });
  const box = element(); p.sessionCloseCard(box, goal, hoy);
  const t = textos(box);
  const iMas = t.findIndex(x => x === 'y 1 más');
  const iPrueba = t.findIndex(x => x === 'Lo resolviste sin ayuda una vez; falta confirmarlo otro día.');
  const iLogro = t.findIndex(x => x.startsWith('✓ '));
  assert.ok(iLogro >= 0 && iMas > iLogro && iPrueba > iMas, '«y 1 más» va después de la lista y antes de la frase de prueba: ' + t.join(' | '));
}
// ---- Punto 15 c (2e C): con «Añadir a mi calendario» el principal es ese; «Terminar» pasa a secundario.
{
  const src = leer('86-cierre-sesion.js');
  assert.match(src, /if\(fresco\)\{\s*\/\/ Lote 2e C[^\n]*\n\s*if\(terminar\)terminar\.className='quiet';/, 'con el calendario listo, «Terminar» es secundario');
  assert.match(src, /closeWhenBlock\(when,goal,at,terminar\)/, 'el cierre pasa «Terminar» a la fila de calendario');
}

console.log('lote2e_guards: OK');
