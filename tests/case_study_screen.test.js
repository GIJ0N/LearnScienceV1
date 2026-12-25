// Lote 2d 9: el repaso de caso usa la misma pantalla de estudio que las actividades (sin pestañas, con «⋯»).
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, onclick: null, disabled: false, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, className: '' }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
console.error = () => {};
global.fetch = async () => { throw Error('La prueba no permite red.'); };
const p = require('../app.js');
const at = Date.UTC(2026, 11, 10, 12);
p.setClockForTests(() => at);
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } }];
const goal = { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {}, contextStack: [],
  session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0 }, daily: undefined };
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
p.setStoreForTests({ goals: [goal], active: goal.id, motivation: {} });
const rec = p.caseLogAdd(goal, { title: 'Porosidad', symptom: 'Poros visibles.', context: 'Turno.', expected: 'Limpio.', hypotheses: 'Metal húmedo.', tests: 'Cambié el metal.', root_cause: 'Fuga en la manguera de gas que contaminaba el cordón.', root_cause_unknown: false, action: 'Cambiar la manguera.', would_change: 'Revisar el gas.', node_ids: ['a'] }, at);
p.setBitacoraUIForTests({ goalId: goal.id, caseId: rec.id, phase: 'ask', answer: '' });

const walk = el => [el].concat((el.children || []).flatMap(walk));

// 1. El repaso de caso se muestra en la pantalla de estudio: «⋯» presente y un solo bloque de estudio.
p.caseReviewView();
const nodesShown = walk({ children: roots.app.children });
const menus = nodesShown.filter(n => n.className === 'study-menu');
assert.equal(menus.length, 1, 'el repaso de caso tiene su «⋯»');
assert.equal(nodesShown.filter(n => /study-panel/.test(n.className)).length, 1, 'el repaso de caso usa el bloque de estudio');
const kicker = nodesShown.find(n => n.className === 'activity-kicker');
assert.equal(kicker?.textContent, 'Repasa tu caso', 'la etiqueta de la pantalla es el repaso de caso');
console.log('case_study_screen OK');
