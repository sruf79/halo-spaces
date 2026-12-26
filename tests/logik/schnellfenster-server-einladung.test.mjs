// Schnellfenster: Kalender auf Servern, die selbst einladen (CalDAV, RFC 6638) – ohne Versand darf auch der Server
// nicht einladen (sonst ginge die Einladung trotz „Don’t Send“, „Notify attendees“ aus oder fehlendem Absender hinaus)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { quickServerInvites, quickHoldServerInvites } = lade();

const person = (id, props = {}) => {
  const p = new Map(Object.entries(props));
  return { id, getProperty: k => p.get(k) ?? null, setProperty: (k, v) => p.set(k, v), deleteProperty: k => p.delete(k), props: p };
};
const termin = (organizer, attendees) => ({ organizer, getAttendees: () => [...attendees] });
const kalender = (type, auto) => ({ type, getProperty: k => (k == "capabilities.autoschedule.supported" ? auto : null) });

test("Schnellfenster Server-Einladung: nur CalDAV mit Server-Einladungen zählt", () => {
  assert.equal(quickServerInvites(kalender("caldav", true)), true);
  assert.equal(quickServerInvites(kalender("caldav", false)), false);
  assert.equal(quickServerInvites(kalender("caldav", null)), false);
  assert.equal(quickServerInvites(kalender("storage", true)), false);
  assert.equal(quickServerInvites(null), false);
});

test("Schnellfenster Server-Einladung: ohne Versand SCHEDULE-AGENT=CLIENT an allen außer dem Organisator", () => {
  const org = person("mailto:Halo@Example.invalid");
  const selbst = person("mailto:halo@example.invalid");
  const anna = person("mailto:anna@example.invalid", { "SCHEDULE-STATUS": "1.2" });
  const ben = person("mailto:ben@example.invalid", { "SCHEDULE-AGENT": "SERVER", "SCHEDULE-FORCE-SEND": "REQUEST" });
  const cara = person("mailto:cara@example.invalid", { "SCHEDULE-AGENT": "NONE" });
  const n = quickHoldServerInvites(termin(org, [selbst, anna, ben, cara]), { serverInvites: true, send: false });
  assert.equal(n, 2);
  assert.equal(selbst.getProperty("SCHEDULE-AGENT"), null);
  assert.equal(anna.getProperty("SCHEDULE-AGENT"), "CLIENT");
  assert.equal(anna.getProperty("SCHEDULE-STATUS"), null);
  assert.equal(ben.getProperty("SCHEDULE-AGENT"), "CLIENT");
  assert.equal(ben.getProperty("SCHEDULE-FORCE-SEND"), null);
  // ausdrücklich anders gesetzt (NONE): bleibt
  assert.equal(cara.getProperty("SCHEDULE-AGENT"), "NONE");
});

test("Schnellfenster Server-Einladung: ohne Organisator (kein Absender) alle Teilnehmer", () => {
  const anna = person("mailto:anna@example.invalid");
  assert.equal(quickHoldServerInvites(termin(null, [anna]), { serverInvites: true, send: false }), 1);
  assert.equal(anna.getProperty("SCHEDULE-AGENT"), "CLIENT");
});

test("Schnellfenster Server-Einladung: mit Versand oder ohne Server-Einladungen unverändert", () => {
  const anna = person("mailto:anna@example.invalid");
  assert.equal(quickHoldServerInvites(termin(null, [anna]), { serverInvites: true, send: true }), 0);
  assert.equal(quickHoldServerInvites(termin(null, [anna]), { serverInvites: false, send: false }), 0);
  assert.equal(anna.getProperty("SCHEDULE-AGENT"), null);
});

test("Schnellfenster Server-Einladung: adaptScheduleAgent aus cal.itip, in ESR 153 aus dem Hauptfenster", () => {
  const { quickScheduleAgentFn } = lade();
  const calls = [];
  const itip = { adaptScheduleAgent(item) { calls.push(["itip", item, this === itip]); } };
  const win = { adaptScheduleAgent: item => calls.push(["win", item]) };
  quickScheduleAgentFn(itip, win)("a");
  // ESR 153: cal.itip ohne die Funktion, das Hauptfenster hat sie (calendar-dialog-utils.js)
  quickScheduleAgentFn({}, win)("b");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [["itip", "a", true], ["win", "b"]]);
  assert.equal(quickScheduleAgentFn({}, {}), null);
  assert.equal(quickScheduleAgentFn(undefined, undefined), null);
});
