// browser_actualizar elige un día par y uno impar con dailyDayNumber, no con el día del mes.
// El 31 y el 1 son ambos impares: usar el día del mes deja las cuatro zonas en impar al cruzar diciembre/enero.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ZONES = ['America/Monterrey', 'UTC', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'];
const DAY = 86400000;

function localYmd(zona, at) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zona, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(at);
  const n = tipo => Number(parts.find(p => p.type === tipo).value);
  return { y: n('year'), m: n('month'), d: n('day') };
}
function dailyDayNumberInZone(zona, at) {
  const { y, m, d } = localYmd(zona, at);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY);
}
function paridadPorNumeroDeDia(at) {
  const paridad = {};
  for (const zona of ZONES) {
    const dia = dailyDayNumberInZone(zona, at);
    paridad[dia % 2] = paridad[dia % 2] || zona;
  }
  return paridad;
}
function paridadPorDiaDelMes(at) {
  const paridad = {};
  for (const zona of ZONES) {
    const dia = localYmd(zona, at).d;
    paridad[dia % 2] = paridad[dia % 2] || zona;
  }
  return paridad;
}

const cruces = [
  '2026-12-31T12:00:00Z',
  '2027-01-01T08:00:00Z',
  '2027-01-31T12:00:00Z',
  '2027-02-01T08:00:00Z',
];
for (const iso of cruces) {
  const at = new Date(iso);
  const mes = paridadPorDiaDelMes(at);
  assert.equal(Boolean(mes[0] && mes[1]), false, iso + ': el día del mes no distingue par e impar en este cruce');
  const epoch = paridadPorNumeroDeDia(at);
  assert.ok(epoch[0] && epoch[1], iso + ': dailyDayNumber sí da un día par y uno impar');
}

const src = fs.readFileSync(path.join(__dirname, 'browser_actualizar.test.js'), 'utf8');
assert.match(src, /Date\.UTC\(/, 'browser_actualizar debe numerar el día como dailyDayNumber');
assert.doesNotMatch(src, /timeZone: zona, day: 'numeric'/, 'browser_actualizar no debe clasificar par/impar solo por el día del mes');
assert.match(src, /dailyDayNumberInZone/, 'browser_actualizar debe usar el número de día civil');
console.log('actualizar_zonas: OK');
