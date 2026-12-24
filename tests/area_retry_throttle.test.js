// area_retry_throttle_v1: una petición de área que falla no se repite en cada visita: espera 10 minutos.
// El toque explícito «Abrir ahora» borra el registro de fallo y sí reintenta.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../web/70-mapa-plan-senales.js'), 'utf8');
assert.match(src, /AREA_RETRY_MS=600000\b/, 'el reintento automático espera 10 minutos');
assert.match(src, /if\(failed&&Date\.now\(\)-failed<AREA_RETRY_MS\)return false/, 'expandArea respeta la espera');
assert.match(src, /expandFailures\.delete\(goal\.id\+':'\+a\.id\)/, 'el toque explícito borra el fallo previo');
console.log('area_retry_throttle.test.js OK');
