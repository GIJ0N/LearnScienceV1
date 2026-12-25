const assert = require('node:assert/strict');
// Lote 2f 10: «Saltar la comprobación» desaparece al responder. Prueba estática sobre web/40: el botón se guarda y su
// «after» (tras responder) lo quita del DOM. Antes el botón se quedaba visible después de responder.
const fs = require('node:fs');
const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'web', '40-ensenanza-repaso.js'), 'utf8');
const bloque = src.slice(src.indexOf('async function directTeachingView'), src.indexOf('async function stepLessonView'));
const m = /const (\w+)=B\('Saltar la comprobación'/.exec(bloque) || /let (\w+)=B\('Saltar la comprobación'/.exec(bloque);
if (!m) assert.fail('a: el botón «Saltar la comprobación» debe guardarse en una variable para quitarlo al responder');
const nombre = m[1];
const afterTras = new RegExp('after:\\(\\{result\\}\\)=>\\{[^}]*' + nombre + '\\.remove(\\?\\.)?\\(\\)').test(bloque);
if (!afterTras) assert.fail('a: tras responder, el «after» debe quitar «Saltar la comprobación»');
console.log('lote2f_saltar_comprobacion: OK');
