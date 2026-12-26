// Schnellfenster: Teilnehmer ohne Thunderbirds großes Fenster – wer gezählt wird, wann vor dem Versand gefragt wird,
// was die Antworten bedeuten und wie die Zeiten aus „Invite Attendees“ zurück in die Felder kommen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { quickInvitees, quickPersonName, quickInviteStep, quickInviteQuestion, quickInviteAnswer, quickInviteTimes,
  QUICK_FIELDS } = lade();
const person = (id, commonName = "") => ({ id, commonName });
// Objekte aus der Umgebung des Laders (anderer Realm) für deepEqual in eigene umwandeln
const plain = x => JSON.parse(JSON.stringify(x));

test("Schnellfenster Teilnehmer: der Organisator selbst zählt nicht mit, Groß-/Kleinschreibung und mailto egal", () => {
  const org = person("mailto:Halo@Example.invalid", "Halo Test");
  const list = [person("mailto:halo@example.invalid", "Halo Test"), person("mailto:anna@example.invalid", "Anna Beispiel"),
    person("ben@example.invalid")];
  assert.deepEqual([...quickInvitees(list, org).map(a => a.id)], ["mailto:anna@example.invalid", "ben@example.invalid"]);
  assert.equal(quickInvitees(list, null).length, 3);
  assert.equal(quickInvitees(null, org).length, 0);
  assert.equal(quickInvitees([person("")], org).length, 0);
});

test("Schnellfenster Teilnehmer: Name, sonst Adresse ohne mailto", () => {
  assert.equal(quickPersonName(person("mailto:anna@example.invalid", " Anna Beispiel ")), "Anna Beispiel");
  assert.equal(quickPersonName(person("MAILTO:ben@example.invalid")), "ben@example.invalid");
});

test("Schnellfenster Teilnehmer: Rückfrage nur mit Personen, Organisator und „Notify attendees“, nie beim Beenden", () => {
  const ja = { people: 2, organizer: {}, notify: true, quitting: false };
  assert.equal(quickInviteStep(ja), "ask");
  assert.equal(quickInviteStep({ ...ja, people: 0 }), "none");
  assert.equal(quickInviteStep({ ...ja, organizer: null }), "none");
  assert.equal(quickInviteStep({ ...ja, notify: false }), "none");
  assert.equal(quickInviteStep({ ...ja, quitting: true }), "none");
});

test("Schnellfenster Teilnehmer: Einzahl mit Namen, Mehrzahl mit Zahl", () => {
  assert.equal(quickInviteQuestion([person("mailto:anna@example.invalid", "Anna Beispiel")]), "Send invitation to Anna Beispiel?");
  assert.equal(quickInviteQuestion([person("a@example.invalid"), person("b@example.invalid"), person("c@example.invalid")]),
    "Send invitation to 3 people?");
});

test("Schnellfenster Teilnehmer: Send sendet, Don’t Send speichert still, Cancel speichert und sendet nichts", () => {
  assert.deepEqual(plain(quickInviteAnswer(0)), { save: true, send: true });
  assert.deepEqual(plain(quickInviteAnswer(2)), { save: true, send: false });
  assert.deepEqual(plain(quickInviteAnswer(1)), { save: false, send: false });
  // unbekannte Antwort (Fenster anders geschlossen): wie Cancel, nie senden
  assert.deepEqual(plain(quickInviteAnswer(undefined)), { save: false, send: false });
});

test("Schnellfenster Teilnehmer: Zeiten aus „Invite Attendees“ – ganztägig ein und zwei Tage, mit Uhrzeit", () => {
  const dt = (y, m, d, h = 0, min = 0, isDate = false) => ({ year: y, month: m, day: d, hour: h, minute: min, second: 0, isDate });
  const iso = x => `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()} ${x.getHours()}:${x.getMinutes()}`;
  // eintägig: Thunderbirds Fenster liefert ganztägig den letzten Tag (es zieht den Folgetag beim Öffnen ab), das
  // Feld zeigt denselben Tag; vorher hätte ein Tag mehr abgezogen ein Ende vor dem Beginn ergeben
  let t = quickInviteTimes(dt(2026, 11, 28, 0, 0, true), dt(2026, 11, 28, 0, 0, true));
  assert.deepEqual([t.allDay, iso(t.start), iso(t.end)], [true, "2026-12-28 0:0", "2026-12-28 0:0"]);
  // zweitägig, über den Monatswechsel: letzter Tag bleibt der 1. Januar
  t = quickInviteTimes(dt(2026, 11, 31, 0, 0, true), dt(2027, 0, 1, 0, 0, true));
  assert.deepEqual([t.allDay, iso(t.start), iso(t.end)], [true, "2026-12-31 0:0", "2027-1-1 0:0"]);
  // Ende vor dem Beginn (kaputte Angabe): ein Tag am Beginn
  t = quickInviteTimes(dt(2026, 11, 28, 0, 0, true), dt(2026, 11, 27, 0, 0, true));
  assert.equal(iso(t.end), "2026-12-28 0:0");
  // mit Uhrzeit: Wanduhrzeit wie geliefert
  t = quickInviteTimes(dt(2026, 11, 28, 14, 30), dt(2026, 11, 28, 15, 45));
  assert.deepEqual([t.allDay, iso(t.start), iso(t.end)], [false, "2026-12-28 14:30", "2026-12-28 15:45"]);
});

test("Schnellfenster Teilnehmer: Einladungs-Einstellungen zählen als Eingabe und kommen nach Cancel zurück", () => {
  for (const k of ["notify", "undisclose", "noCounter"]) {
    assert.ok(QUICK_FIELDS.includes(k), k);
  }
});

test("Schnellfenster Teilnehmer: „All day“ erst in „Invite Attendees“ abgewählt – Zeiten in der gewählten Zone", () => {
  const { quickInviteBack } = lade();
  // Attrappe: Zeitpunkt in UTC, getInTimezone verschiebt um den Abstand der Zone
  const off = { "Europe/Vienna": 1, "America/New_York": -5 };
  const at = (h, z = "UTC") => ({ year: 2026, month: 11, day: 28, hour: h, minute: 0, second: 0, isDate: false, zone: z,
    getInTimezone: tz => at(h + off[tz.tzid], tz.tzid) });
  const asked = [];
  // eigene Zone Wien, gewählte Zone New York; bisher ganztägig (die Felder hätten dann die eigene Zone geliefert)
  const zoneFor = allDay => (asked.push(allDay), { tzid: allDay ? "Europe/Vienna" : "America/New_York" });
  const t = quickInviteBack(at(15), at(16), zoneFor);
  assert.deepEqual([...asked], [false]);
  assert.deepEqual([t.allDay, t.start.getHours(), t.end.getHours()], [false, 10, 11]);
  // ganztägig zurück: keine Zone
  const day = { year: 2026, month: 11, day: 28, isDate: true };
  asked.length = 0;
  assert.equal(quickInviteBack(day, day, zoneFor).allDay, true);
  assert.equal(asked.length, 0);
});

// Speichern des Schnellfensters selbst (quickSaveItem) mit Attrappen: nie echter Versand
{
  const geladen = lade();
  const { quickSaveItem, context } = geladen;
  context.Ci = { calIItipItem: { AUTO: 1, NONE: 0 } };
  context.Services.startup = { shuttingDown: false };
  const AUTO = 1, NONE = 0;
  const attendee = (id, agent) => {
    const props = new Map(agent ? [["SCHEDULE-AGENT", agent]] : []);
    return { id, getProperty: k => props.get(k), setProperty: (k, v) => props.set(k, v), deleteProperty: k => props.delete(k), props };
  };
  const aufbau = ({ server = false, notify = true } = {}) => {
    const anna = attendee("mailto:anna@example.invalid");
    const item = {
      organizer: { id: "mailto:halo@example.invalid" },
      getAttendees: () => [attendee("mailto:halo@example.invalid"), anna],
      getProperty: k => (k == "X-MOZ-SEND-INVITATIONS" && notify ? "TRUE" : null),
    };
    const calendar = { type: server ? "caldav" : "ics", getProperty: k => (k == "capabilities.autoschedule.supported" ? server : null) };
    const aufrufe = [];
    const w = { closed: false, doTransaction: async (...a) => void aufrufe.push(a) };
    const itip = { adaptScheduleAgent: () => aufrufe.push(["adapt"]) };
    return { anna, item, calendar, aufrufe, w, itip };
  };
  const antwort = async (button, opts, event = true) => {
    const t = aufbau(opts);
    let gefragt = 0;
    context.confirmInvite = async () => (gefragt++, button);
    const ergebnis = await quickSaveItem(t.w, t.item, t.calendar, { event, itip: t.itip });
    return { ...t, gefragt, ergebnis, trans: t.aufrufe.filter(a => a[0] == "add") };
  };

  test("Schnellfenster speichern: Send sendet mit AUTO, ausdrücklich", async () => {
    const r = await antwort(0, { server: true });
    assert.equal(r.ergebnis, true);
    assert.equal(r.trans.length, 1);
    assert.equal(r.trans[0][5].responseMode, AUTO);
    assert.equal(r.anna.props.get("SCHEDULE-AGENT"), undefined);
    assert.equal(r.aufrufe[0][0], "adapt");
  });

  test("Schnellfenster speichern: Don’t Send speichert ohne Versand (NONE), Server-Einlader bekommt SCHEDULE-AGENT=CLIENT", async () => {
    const r = await antwort(2, { server: true });
    assert.equal(r.ergebnis, true);
    assert.equal(r.trans[0][5].responseMode, NONE);
    assert.equal(r.anna.props.get("SCHEDULE-AGENT"), "CLIENT");
    const o = await antwort(2, { server: false });
    assert.equal(o.trans[0][5].responseMode, NONE);
    assert.equal(o.anna.props.get("SCHEDULE-AGENT"), undefined);
  });

  test("Schnellfenster speichern: Cancel speichert nichts und sendet nichts", async () => {
    const r = await antwort(1, { server: true });
    assert.equal(r.ergebnis, false);
    assert.equal(r.trans.length, 0);
    assert.equal(r.anna.props.get("SCHEDULE-AGENT"), undefined);
  });

  test("Schnellfenster speichern: beim Beenden, ohne „Notify attendees“ und bei Aufgaben nie senden und nie fragen", async () => {
    const beenden = aufbau({ server: true });
    context.Services.startup.shuttingDown = true;
    context.confirmInvite = async () => assert.fail("keine Rückfrage beim Beenden");
    try {
      assert.equal(await quickSaveItem(beenden.w, beenden.item, beenden.calendar, { event: true, itip: beenden.itip }), true);
    } finally {
      context.Services.startup.shuttingDown = false;
    }
    const t = beenden.aufrufe.find(a => a[0] == "add");
    assert.equal(t[5].responseMode, NONE);
    assert.equal(beenden.anna.props.get("SCHEDULE-AGENT"), "CLIENT");
    const still = await antwort(0, { notify: false, server: true });
    assert.equal(still.gefragt, 0);
    assert.equal(still.trans[0][5].responseMode, NONE);
    const aufgabe = await antwort(0, { server: true }, false);
    assert.equal(aufgabe.gefragt, 0);
    assert.equal(aufgabe.trans[0][5].responseMode, NONE);
  });
}
