// Lote 2f 7: «Empezar» con dos toques. Si task devuelve false (la primera acción sigue en curso), el segundo toque
// no sigue: no ejecuta el plan ni navega. Prueba estática del código de hoyStart (web/88): el .then de task
// comprueba el resultado. El comportamiento con dos toques reales lo cubre el recorrido en navegador.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const leer = f => fs.readFileSync(path.join(__dirname, '..', 'web', f), 'utf8');
const hoy = leer('88-hoy-camino.js');
const inicio = hoy.indexOf('function hoyStart(goal){');
assert.ok(inicio >= 0, 'hoyStart existe en web/88-hoy-camino.js');
const fin = hoy.indexOf('\nfunction dashboard(){', inicio);
const cuerpo = hoy.slice(inicio, fin);
assert.match(cuerpo, /task\('Preparando tu sesión…'[\s\S]*?\)\.then\(ok=>\{if\(!ok\)return;/, 'el .then de task debe salir si task devolvió false (segundo toque)');
assert.match(cuerpo, /\.then\(ok=>\{if\(!ok\)return;if\(goal!==g\(\)\)return;if\(dailyRun\(goal\)\)return;page='session';render\(\)\}\)/, 'con task ocupado no se ejecuta el plan ni se navega');
console.log('lote2f_start_double_tap: OK');
