// Terminerinnerungen (AlarmAlerts in api/kalender.js): Zeitpunkt, Text, Fehlerfenster von Thunderbird, offenes
// Bearbeiten-Fenster, abgelehnte Einladungen und die Mitteilung selbst
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function aufbau({ cal = {}, os = "Darwin" } = {}) {
  const l = lade({ os });
  l.context.ChromeUtils.importESModule = () => ({ cal });
  return { AA: l.AlarmAlerts, context: l.context };
}

test("Erinnerung: Zeitpunkt in ms; ganztägige und schwebende zählen in der Zone des Nutzers", () => {
  let zeit = null;
  const { AA } = aufbau({ cal: { alarms: { calculateAlarmDate: () => zeit }, dtz: { defaultTimezone: "Wien" } } });
  const dt = (isDate, isFloating) => ({
    isDate, timezone: { isFloating }, nativeTime: 5_000_000,
    getInTimezone: z => ({ zone: z, isDate, get nativeTime() { return z == "Wien" && !this.isDate ? 7_000_000 : NaN; } }),
  });
  assert.equal(AA.alarmMs({}, {}), null);
  zeit = dt(false, false);
  assert.equal(AA.alarmMs({}, {}), 5000);
  zeit = dt(false, true);
  assert.equal(AA.alarmMs({}, {}), 7000);
  zeit = dt(true, false);
  assert.equal(AA.alarmMs({}, {}), 7000);
});

test("Erinnerung: Text aus Zeit und Ort, ohne leere Zeile; ein Fehler bei der Zeit lässt den Ort stehen", () => {
  const { AA } = aufbau();
  const cal = f => ({ dtz: { formatter: { formatItemInterval: f } } });
  const item = ort => ({ getProperty: k => (k == "LOCATION" ? ort : null) });
  assert.equal(AA.text(cal(() => "10:00 – 11:00"), item("Saal 1")), "10:00 – 11:00\nSaal 1");
  assert.equal(AA.text(cal(() => "10:00 – 11:00"), item(null)), "10:00 – 11:00");
  assert.equal(AA.text(cal(() => { throw new Error("x"); }), item("Saal 1")), "Saal 1");
});

test("Erinnerung: Aufschieben je Vorkommen getrennt, gelesen an der Serie; Schlüssel ohne Kalender", () => {
  const { AA } = aufbau();
  const werte = { "X-MOZ-SNOOZE-TIME": "serie", "X-MOZ-SNOOZE-TIME-42": "vorkommen" };
  const serie = { id: "t", getProperty: k => werte[k] ?? null };
  const vorkommen = { id: "t", recurrenceId: { nativeTime: 42 }, parentItem: serie, getProperty: () => "falsch" };
  assert.equal(AA.snoozeOf(serie), "serie");
  assert.equal(AA.snoozeOf(vorkommen), "vorkommen");
  assert.equal(AA.snoozeOf({ ...vorkommen, recurrenceId: { nativeTime: 43 } }), "");
  const alarm = { icalString: "A" };
  assert.equal(AA.pendingKey({ ...serie, hashId: "k1" }, alarm), AA.pendingKey({ ...serie, hashId: "k2" }, alarm));
  assert.notEqual(AA.pendingKey(serie, alarm), AA.pendingKey(vorkommen, alarm));
  assert.notEqual(AA.pendingKey(serie, alarm), AA.pendingKey(serie, { icalString: "B" }));
});

test("Erinnerung: Bearbeiten-Fenster erkannt am geladenen Termin, sonst am übergebenen; geschlossene zählen nicht", () => {
  const { AA, context } = aufbau();
  const fenster = (innen, uebergeben, closed = false) => ({
    closed, arguments: [{ calendarEvent: uebergeben }],
    document: { getElementById: () => (innen ? { contentWindow: { calendarItem: innen } } : null) },
  });
  let offene = [];
  context.Services.wm.getEnumerator = typ => (typ == "Calendar:EventDialog" ? offene : []);
  const item = { id: "t" };
  assert.equal(AA.editing(item), false);
  offene = [fenster(null, { id: "u" }), fenster({ id: "t" }, { id: "u" })];
  assert.equal(AA.editing(item), true);
  offene = [fenster(null, { id: "t" })]; // (noch nicht geladen)
  assert.equal(AA.editing(item), true);
  offene = [fenster({ id: "t" }, null, true)];
  assert.equal(AA.editing(item), false);
  context.Services.wm.getEnumerator = () => { throw new Error("x"); };
  assert.equal(AA.editing(item), false);
});

test("Erinnerung: nur das Fehlerfenster zum eigenen Speichern schließt sich, und erst nach dem Laden", () => {
  const { AA } = aufbau();
  const fenster = (kalender, code, readyState = "complete") => {
    const w = { zu: 0, geladen: null, document: { readyState }, close() { w.zu++; },
      addEventListener: (typ, fn) => { w.geladen = typ == "load" ? fn : null; } };
    w.arguments = [{ QueryInterface: () => ({ GetString: i => [`Fehler in ${kalender}`, code, "Text"][i] }) }];
    return w;
  };
  const nutzer = fenster("Arbeit", "MODIFICATION_FAILED");
  assert.equal(AA.quietWriteError(nutzer), false); // nichts Eigenes unterwegs: Fehler des Nutzers bleibt stehen
  AA.writing.set("Arbeit", 1);
  const eigen = fenster("Arbeit", "MODIFICATION_FAILED");
  assert.equal(AA.quietWriteError(eigen), true);
  assert.equal(eigen.zu, 1);
  const laedt = fenster("Arbeit", "MODIFICATION_FAILED", "loading");
  assert.equal(AA.quietWriteError(laedt), true);
  assert.equal(laedt.zu, 0);
  laedt.geladen();
  assert.equal(laedt.zu, 1);
  for (const w of [fenster("Privat", "MODIFICATION_FAILED"), fenster("Arbeit", "READ_FAILED"), { arguments: [] }, {}]) {
    assert.equal(AA.quietWriteError(w), false);
    assert.ok(!w.zu);
  }
  // Kalender ohne Namen passt nicht auf jede Meldung
  AA.writing.clear();
  AA.writing.set("", 1);
  assert.equal(AA.quietWriteError(fenster("Privat", "MODIFICATION_FAILED")), false);
});

test("Erinnerung: für archivierte Aufgaben stellt Thunderbird keinen Wecker, für alle anderen schon; stop() stellt zurück", () => {
  const { AA, context } = aufbau();
  const gestellt = [];
  const svc = { addAlarmsForItem(item) { gestellt.push(item.title); }, alarmFired() {} };
  const echt = svc.addAlarmsForItem;
  context.Cc = { "@mozilla.org/calendar/alarm-service;1": { getService: () => ({ wrappedJSObject: svc, addObserver() {}, removeObserver() {} }) } };
  const aufgabe = (title, archiviert) => ({ title, isTodo: () => true, getProperty: () => (archiviert ? "1" : null) });
  AA.start();
  svc.addAlarmsForItem(aufgabe("archiviert", true));
  svc.addAlarmsForItem({ title: "Vorkommen", parentItem: aufgabe("Serie", true) });
  svc.addAlarmsForItem(aufgabe("offen", false));
  svc.addAlarmsForItem({ title: "Termin", isTodo: () => false, getProperty: () => "1" });
  assert.deepEqual(gestellt, ["offen", "Termin"]);
  AA.stop();
  assert.equal(svc.addAlarmsForItem, echt);
});

// Mitteilung: gezeigt = übergebene Felder samt Rückrufen
function melden({ os, antwort, wirft = false, status = "CONFIRMED" } = {}) {
  const geoeffnet = [], gezeigt = [], fenster = [];
  const { AA, context } = aufbau({ os, cal: {
    dtz: { formatter: { formatItemInterval: () => "10:00" } },
    window: { getCalendarWindow: () => ({ openEventDialogForViewing: i => geoeffnet.push(i) }) },
  } });
  class Einladung {
    getProperty() { return null; }
    isInvitation() { return !!antwort; }
    getInvitedAttendee() { return { participationStatus: antwort }; }
  }
  context.Ci.calISchedulingSupport = Einladung;
  const notice = { initWithObject(f) { this.felder = { ...f }; } };
  context.Cc = { "@mozilla.org/alert-notification;1": { createInstance: () => notice } };
  context.ChromeUtils.generateQI = () => () => {};
  AA.alerts = { showAlertWithCallbacks(n, rueckruf) {
    if (wirft) {
      throw new Error("kein Dienst");
    }
    gezeigt.push({ ...n.felder, rueckruf });
  } };
  const erledigt = [];
  AA.dismiss = (i, a) => erledigt.push(a);
  AA.showWindow = i => fenster.push(i);
  const item = { hashId: "h", id: "t", title: "Besprechung", status, calendar: new Einladung(), getProperty: k => (k == "LOCATION" ? "Saal 1" : null) };
  AA.onAlarm(item, { action: "DISPLAY", icalString: "A" });
  return { item, gezeigt, erledigt, fenster, geoeffnet };
}

test("Erinnerung: Mitteilung mit Titel, Zeit und Ort; Klick öffnet den Termin; am Mac ohne eigenes Symbol", () => {
  const mac = melden({ os: "Darwin" });
  assert.equal(mac.gezeigt.length, 1);
  assert.equal(mac.gezeigt[0].title, "Besprechung");
  assert.equal(mac.gezeigt[0].text, "10:00\nSaal 1");
  assert.equal(mac.gezeigt[0].imageURL, "");
  assert.equal(mac.erledigt.length, 1);
  mac.gezeigt[0].rueckruf.onAlertClick();
  assert.deepEqual(mac.geoeffnet, [mac.item]);
  assert.notEqual(melden({ os: "WINNT" }).gezeigt[0].imageURL, "");
});

test("Erinnerung: abgelehnte Einladung und abgesagter Termin melden nichts, angenommene und offene schon", () => {
  assert.equal(melden({ antwort: "DECLINED" }).gezeigt.length, 0);
  assert.equal(melden({ status: "CANCELLED" }).gezeigt.length, 0);
  assert.equal(melden({ antwort: "ACCEPTED" }).gezeigt.length, 1);
  assert.equal(melden({ antwort: "NEEDS-ACTION" }).gezeigt.length, 1);
});

test("Erinnerung: ohne Mitteilungsdienst kommt Thunderbirds Fenster, und sie gilt nicht als erledigt", async () => {
  const t = melden({ os: "Linux", wirft: true });
  await null;
  assert.deepEqual(t.fenster, [t.item]);
  assert.equal(t.erledigt.length, 0);
});
