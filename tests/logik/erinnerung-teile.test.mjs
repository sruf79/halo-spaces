// AlarmAlerts, einzelne Teile ohne Thunderbird: Zeitpunkt (ganztägig und schwebend in der Zone des Nutzers), Schlüssel,
// Aufschieben, Stand des Vorkommens, Text der Mitteilung, Thunderbirds Fehlerfenster
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function umgebung(cal) {
  const api = lade();
  api.context.ChromeUtils.importESModule = () => ({ cal });
  return api;
}

test("Zeitpunkt: nativeTime in ms; ganztägig und schwebend in der Zone des Nutzers mit Uhrzeit; ohne Zeit null", () => {
  const zone = { tzid: "Europe/Vienna" };
  let datum;
  const cal = { alarms: { calculateAlarmDate: () => datum }, dtz: { defaultTimezone: zone } };
  const { AlarmAlerts: AA } = umgebung(cal);
  const gefragt = [];
  const mit = (isDate, timezone) => ({ isDate, timezone, nativeTime: 1000,
    getInTimezone(z) { gefragt.push(z); return (zonenzeit = { isDate: true, nativeTime: 5_000_000 }); } });
  let zonenzeit;
  datum = mit(false, { isFloating: false });
  assert.equal(AA.alarmMs({}, {}), 1);
  assert.equal(gefragt.length, 0);
  datum = mit(true, { isFloating: false });
  assert.equal(AA.alarmMs({}, {}), 5000);
  datum = mit(false, { isFloating: true });
  assert.equal(AA.alarmMs({}, {}), 5000);
  // als Zeitpunkt, nicht als reines Datum
  assert.equal(zonenzeit.isDate, false);
  assert.deepEqual(gefragt, [zone, zone]);
  datum = null;
  assert.equal(AA.alarmMs({}, {}), null);
});

test("Schlüssel: je Vorkommen verschieden, unabhängig vom Kalender; Aufschieben je Vorkommen am Haupttermin", () => {
  const { AlarmAlerts: AA } = lade();
  const alarm = { icalString: "A" };
  const eins = { id: "x", hashId: "kal1#x" }, vor = { id: "x", hashId: "kal2#x", recurrenceId: { nativeTime: 7 } };
  assert.equal(AA.pendingKey(eins, alarm), "x||A");
  assert.equal(AA.pendingKey(vor, alarm), "x|7|A");
  assert.equal(AA.key(vor, alarm), "kal2#x|A");
  const werte = { "X-MOZ-SNOOZE-TIME": "s0", "X-MOZ-SNOOZE-TIME-7": "s7" };
  const haupt = { getProperty: k => werte[k] ?? null };
  assert.equal(AA.snoozeOf({ getProperty: haupt.getProperty }), "s0");
  assert.equal(AA.snoozeOf({ ...vor, parentItem: haupt }), "s7");
  assert.equal(AA.snoozeOf({ recurrenceId: { nativeTime: 8 }, parentItem: haupt }), "");
});

test("Stand des Vorkommens: gelöscht → null; Ausnahme oder Treffer im Bereich → Vorkommen; gelöschter Tag → null", async () => {
  const dauer = [];
  const { AlarmAlerts: AA } = umgebung({ createDuration: s => s });
  const zeit = (isDate, t = 0) => ({ isDate, t, clone() { return zeit(isDate, this.t); }, addDuration(d) { dauer.push(d); },
    compare(o) { return Math.sign(this.t - o.t); } });
  const kalender = item => ({ getItem: async () => item });
  assert.equal(await AA.current(kalender(null), { id: "x" }), null);
  const einzeln = { name: "einzeln" };
  assert.equal(await AA.current(kalender(einzeln), { id: "x" }), einzeln);
  const rid = zeit(false, 3);
  const serie = info => ({ recurrenceInfo: { getOccurrenceFor: () => "vorkommen", ...info } });
  assert.equal(await AA.current(kalender(serie({ getExceptionFor: () => ({}) })), { id: "x", recurrenceId: rid }), "vorkommen");
  assert.equal(await AA.current(kalender(serie({ getOccurrences: (von, bis, max) => (assert.equal(max, 0), [{ recurrenceId: zeit(false, 3) }]) })), { id: "x", recurrenceId: rid }), "vorkommen");
  assert.deepEqual(dauer, ["-PT1S", "PT1S"]);
  // die Serie gibt es nicht mehr als Serie: kein Vorkommen
  assert.equal(await AA.current(kalender({ recurrenceInfo: null }), { id: "x", recurrenceId: rid }), null);
  dauer.length = 0;
  assert.equal(await AA.current(kalender(serie({ getOccurrences: () => [{ recurrenceId: zeit(true, 4) }] })), { id: "x", recurrenceId: zeit(true, 3) }), null);
  assert.deepEqual(dauer, ["-P1D", "P1D"]);
  // Prüfen scheitert: lieber melden als verschlucken
  assert.equal(await AA.current(kalender(serie({ getOccurrences: () => { throw new Error("x"); } })), { id: "x", recurrenceId: rid }), "vorkommen");
});

test("Text der Mitteilung: Zeit und Ort untereinander, Fehlendes und ein Fehler beim Formatieren fallen weg", () => {
  const { AlarmAlerts: AA } = lade();
  const cal = f => ({ dtz: { formatter: { formatItemInterval: f } } });
  const item = ort => ({ getProperty: () => ort });
  assert.equal(AA.text(cal(() => "9–10"), item("Wien")), "9–10\nWien");
  assert.equal(AA.text(cal(() => "9–10"), item(null)), "9–10");
  assert.equal(AA.text(cal(() => { throw new Error("x"); }), item("Wien")), "Wien");
});

test("Fehlerfenster: nur das zum eigenen Speichern (MODIFICATION_FAILED, Name des Kalenders) wird geschlossen", () => {
  const { AlarmAlerts: AA } = lade();
  const fenster = (texte, readyState = "complete") => {
    const w = { zu: 0, geladen: null, close() { this.zu++; }, addEventListener(t, fn) { this.geladen = fn; },
      document: { readyState }, arguments: [{ QueryInterface: () => ({ GetString: i => texte[i] }) }] };
    return w;
  };
  const texte = ["Fehler in „Arbeit“", "MODIFICATION_FAILED", "Details"];
  assert.equal(AA.quietWriteError(fenster(texte)), false);
  AA.writing.set("Arbeit", 1);
  const w = fenster(texte);
  assert.equal(AA.quietWriteError(w), true);
  assert.equal(w.zu, 1);
  const spaet = fenster(texte, "loading");
  assert.equal(AA.quietWriteError(spaet), true);
  assert.equal(spaet.zu, 0);
  spaet.geladen();
  assert.equal(spaet.zu, 1);
  assert.equal(AA.quietWriteError(fenster(["Fehler in „Privat“", "MODIFICATION_FAILED", ""])), false);
  assert.equal(AA.quietWriteError(fenster(["Fehler in „Arbeit“", "READ_FAILED", ""])), false);
  assert.equal(AA.quietWriteError({ arguments: [] }), false);
  // Kalender ohne Namen: sonst passte jeder Text
  AA.writing.clear();
  AA.writing.set("", 1);
  assert.equal(AA.quietWriteError(fenster(texte)), false);
});
