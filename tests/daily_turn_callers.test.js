// Lote 2b4 4 (2b3 2-3): las salidas que cambian la actividad de hoy pasan por dailyTurn, y la lección que termina
// en su «Siguiente» no espera a otra pantalla. Prueba de texto de las partes web/ (el DOM simulado no ve estos caminos).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const leer = f => fs.readFileSync(path.join(__dirname, '..', 'web', f), 'utf8');
const d40 = leer('40-ensenanza-repaso.js'), d87 = leer('87-motivacion.js');
// directOther («Seguir con otro tema») y «Seguir y volver otro día» de la enseñanza directa.
assert.match(d40, /function directOther\(goal\)\{[^\n]*dailyTurn\(goal,\(\)=>continuePending\(goal\)\)/, 'directOther pasa por dailyTurn y deja el tema pendiente (continuePending)');
assert.match(d40, /B\('Seguir y volver otro día',\(\)=>\{s\.short_offer=null;s\.direct=null;save\(\);dailyTurn\(goal,\(\)=>continuePending\(goal\)\)\}/, 'directTeachingView: «Seguir y volver otro día» pasa por dailyTurn');
// DIAGNOSTIC correcto dentro de la sesión.
assert.match(d87, /if\(phase==='DIAGNOSTIC'\)\{if\(event\.result==='CORRECT'\)\{st\.level=Math\.max\(st\.level,3\);dailyTurn\(goal,\(\)=>probeToTest\(goal,id\)\|\|chooseNext\(goal,\{focus:id,reselect:true\}\)\)\}/, 'DIAGNOSTIC correcto pasa por dailyTurn');
// Los de Mi camino (elegir un tema a mano) se quedan como estaban.
// Lote 2f 2: «Retomar habilidad» llama a focusTopic (limpia la enseñanza del tema dejado y pone el tema de hoy).
assert.match(leer('88-hoy-camino.js'), /focusTopic\(goal,n\.id\)/);
console.log('daily_turn_callers: OK');
