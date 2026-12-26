// Lote 2d 2: EL AVISO DEBE SER CIERTO. Elegir hora no avisa: prepara un calendario que hay que añadir.
// Con enlace nuevo: «Falta un paso» + «Añadir a mi calendario». Ya configurado: «si ya lo añadiste» + «No me llega».
// Siempre: la alarma del teléfono como alternativa. «Te aviso…» no aparece en el cierre.
const assert = require('node:assert/strict');
function element(type = 'div') { return { type, textContent: '', value: '', children: [], style: {}, onclick: null, append(...x) { this.children.push(...x); }, appendChild(x) { this.children.push(x); return x; }, replaceChildren(...x) { this.children = x; }, setAttribute() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} } }; }
const roots = { app: element(), status: element() };
global.document = { getElementById: id => roots[id], createElement: element, body: element() };
global.localStorage = { getItem: () => null, setItem: () => {} };
global.confirm = () => true;
global.location = { origin: 'https://ruta.example', href: '' };
console.error = () => {};
let reminders = { configured: false, has_link: false, settings: null };
let saves = [];
global.fetch = async (route, init) => {
  const body = init && init.body ? JSON.parse(init.body) : {};
  if (route === '/api/profile/save') return { ok: true, json: async () => ({ ok: true, revision: 2 }) };
  if (route === '/api/reminders/get') return { ok: true, json: async () => reminders };
  if (route === '/api/reminders/save') {
    saves.push(body);
    const first = !reminders.has_link;
    reminders = { configured: true, has_link: true, settings: { enabled: true, hour: Number(body.time.slice(0, 2)), minute: 0, days: body.days, hide_goal_name: false, timezone: 'UTC' } };
    return { ok: true, json: async () => ({ has_link: true, link_path: first ? '/calendar/token-sintetico.ics' : null, settings: reminders.settings }) };
  }
  throw Error('Ruta inesperada ' + route);
};
const p = require('../app.js');
const DAY = 86400000;
const at = Date.UTC(2026, 11, 10, 12);
p.setClockForTests(() => at);
const nodes = [{ id: 'a', name: 'Espesor', outcome: 'Controlar el espesor', prerequisites: [], level: 0, probe: { prompt: 'p', kind: 'explanation' } }];
const goal = { id: 'g', profile_id: 'profile-test', goal: 'Pintura', nodes, learner: {}, reviews: [], events: [], repairEpisodes: [], coverage: [], lessons: {}, contextStack: [],
  session: { mode: 'TEACH', node: 'a', stack: [], tries: 0, hints: 0 },
  daily: { version: 'daily_session_v1', date: p.dailyDate(at), plan: [{ kind: 'learn', node_id: 'a', status: 'done', started_at: at - 60000 }], index: 1, low_quota: false, started_at: at - 120000 } };
p.setProfileForTests({ profile_id: 'profile-test', name: 'Sintético', preferences: {} }, 1);
p.setStoreForTests({ goals: [goal], active: goal.id, motivation: {} });
const texts = el => (el.textContent ? [el.textContent] : []).concat((el.children || []).flatMap(texts));
const buttons = el => (el.type === 'button' ? [el] : []).concat((el.children || []).flatMap(buttons));
const wait = ms => new Promise(r => setTimeout(r, ms));
function cierre(box) { p.sessionCloseCard(box, goal, at); return box; }
(async () => {
  // 1. Sin recordatorio: se pregunta la hora, con la alternativa de la alarma siempre visible.
  let box = cierre(element('section'));
  await wait(20);
  let t = texts(box);
  assert.ok(t.includes('¿A qué hora vuelves?'), 'sin recordatorio se pregunta la hora');
  assert.ok(t.some(x => /alarma en tu teléfono/.test(x)), 'la alternativa de la alarma aparece antes de elegir');

  // 2. Al elegir 20:00 el enlace es nuevo: «Falta un paso» y el botón del calendario; nada de «Te aviso».
  const boton20 = buttons(box).find(b => b.textContent === '20:00');
  assert.ok(boton20, 'hay un botón de 20:00');
  await boton20.onclick();
  await wait(20);
  box = cierre(element('section'));
  await wait(20);
  t = texts(box);
  assert.ok(t.includes('Falta un paso: añade el calendario para que tu iPhone te avise.'), 'enlace nuevo: «Falta un paso» (no «Te aviso»)');
  assert.ok(buttons(box).some(b => b.textContent === 'Añadir a mi calendario'), 'enlace nuevo: botón «Añadir a mi calendario»');
  assert.ok(t.includes('Solo funciona si tu teléfono puede ver el servidor.'), 'enlace nuevo: nota de alcance del servidor');
  assert.ok(t.some(x => x === 'O pon una alarma en tu teléfono a las 20:00.'), 'siempre: alternativa de la alarma con la hora');
  assert.equal(saves.length, 1, 'se guardó una sola vez');
  assert.equal(saves[0].time, '20:00');

  // 3. Otro día, ya configurado: no se dice que está añadido; se ofrece «No me llega» hacia Preferencias.
  const otroDia = Date.UTC(2026, 11, 11, 12);
  p.setClockForTests(() => otroDia);
  box = element('section');
  p.sessionCloseCard(box, { ...goal, daily: { ...goal.daily, date: p.dailyDate(otroDia), plan: [{ kind: 'learn', node_id: 'a', status: 'done', started_at: otroDia - 60000 }], index: 1 } }, otroDia);
  await wait(20);
  t = texts(box);
  assert.ok(t.includes('Recordatorio puesto a las 20:00 en tu calendario, si ya lo añadiste.'), 'ya configurado: «si ya lo añadiste»');
  assert.ok(buttons(box).some(b => b.textContent === 'No me llega'), 'ya configurado: enlace «No me llega»');
  assert.ok(!t.some(x => /Falta un paso/.test(x)), 'ya configurado: no vuelve «Falta un paso»');
  assert.ok(t.some(x => x === 'O pon una alarma en tu teléfono a las 20:00.'), 'ya configurado: alternativa de la alarma');
  p.setClockForTests(() => at);

  // 4. En ningún texto del cierre aparece una promesa de aviso que la app no puede cumplir.
  const todos = texts(box).concat(texts(cierre(element('section'))));
  assert.ok(!todos.some(x => /Te aviso/.test(x)), 'nunca «Te aviso…» en el cierre');
  console.log('closing_reminder_truth: OK');
})().catch(error => { process.stderr.write(String(error && error.stack || error) + '\n'); process.exit(1); });
