// Klick auf die Mitteilung einer Erinnerung öffnet den Termin, wie er jetzt im Kalender steht. Die Mitteilung liegt oft
// Stunden im Mitteilungszentrum, und schon „erledigt“ ändert den Termin: mit dem alten Stand lehnt ein lokaler Kalender
// das Sichern ab („generation too old“), ein Serverkalender überschreibt Neueres.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const ruhe = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setImmediate(r));
  }
};

function aufbau(getItem, { serie = null } = {}) {
  const { AlarmAlerts: AA, context } = lade();
  const geoeffnet = [], rueckrufe = [];
  let vorn = 0;
  const cal = { dtz: { formatter: { formatItemInterval: () => "10:00" } }, createDuration: () => ({}),
    window: { getCalendarWindow: () => ({ focus: () => vorn++, openEventDialogForViewing: i => geoeffnet.push(i) }) } };
  context.ChromeUtils.importESModule = () => ({ cal });
  context.ChromeUtils.generateQI = () => () => {};
  context.Ci.calISchedulingSupport = class {};
  context.Cc = { "@mozilla.org/alert-notification;1": { createInstance: () => ({ initWithObject() {} }) } };
  AA.alerts = { showAlertWithCallbacks: (_n, r) => rueckrufe.push(r) };
  AA.dismiss = () => {};
  const stand = (title, mehr = {}) => ({ id: "t", hashId: "t", title, status: "CONFIRMED", recurrenceId: serie, calendar: { getItem }, getProperty: () => null, ...mehr });
  const alt = stand("alt");
  AA.onAlarm(alt, { action: "DISPLAY", icalString: "A" });
  return { alt, stand, geoeffnet, get vorn() { return vorn; }, klick: async () => (rueckrufe[0].onAlertClick(), ruhe()) };
}

bekannterFehler("Erinnerung angeklickt: der Termin öffnet mit dem jetzigen Stand, nicht mit dem von der Erinnerung", async () => {
  const neu = { id: "t", title: "verschoben", recurrenceId: null };
  const s = aufbau(async () => neu);
  await s.klick();
  assert.deepEqual(s.geoeffnet.map(i => i.title), ["verschoben"]);
});

bekannterFehler("Erinnerung angeklickt: bei einer Serie öffnet dieses Vorkommen in seinem jetzigen Stand", async () => {
  const rid = { isDate: false };
  const tag = { id: "t", title: "nur heute verschoben", recurrenceId: rid };
  const s = aufbau(async () => ({ id: "t", title: "Serie", recurrenceInfo: { getExceptionFor: () => tag, getOccurrenceFor: () => tag } }), { serie: rid });
  await s.klick();
  assert.deepEqual(s.geoeffnet.map(i => i.title), ["nur heute verschoben"]);
});

bekannterFehler("Erinnerung angeklickt: der Termin ist inzwischen gelöscht – nichts öffnet, was ihn beim Sichern wieder anlegt", async () => {
  const s = aufbau(async () => null);
  await s.klick();
  assert.equal(s.geoeffnet.length, 0);
  assert.equal(s.vorn, 1);
});

test("Erinnerung angeklickt: lässt sich der Kalender nicht lesen, öffnet der Termin wie gemeldet", async () => {
  const s = aufbau(async () => { throw new Error("offline"); });
  await s.klick();
  assert.deepEqual(s.geoeffnet, [s.alt]);
});
