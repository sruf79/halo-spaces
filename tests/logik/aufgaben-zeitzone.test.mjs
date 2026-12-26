// Aufgaben: Detailspalte und Karten rechnen mit den Feldern in Thunderbirds Zeitzone,
// nicht mit dem Zeitpunkt in der Uhr des Rechners (UrbUU)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { zoneDate, zoneNow, fromZoneDate } = lade();

// nachgebautes cal: Thunderbirds Zone „NY“; Felder eines Datums, Umrechnung aus „UTC“ in NY (−5 h)
const datum = (felder, zone, isDate = false) => ({ ...felder, isDate, zone,
  getInTimezone(z) {
    if (z == this.zone) {
      return this;
    }
    const t = new Date(Date.UTC(this.year, this.month, this.day, this.hour, this.minute) - 5 * 3600000);
    return datum({ year: t.getUTCFullYear(), month: t.getUTCMonth(), day: t.getUTCDate(), hour: t.getUTCHours(), minute: t.getUTCMinutes() }, z);
  } });
const cal = {
  dtz: { defaultTimezone: "NY", floating: "floating", now: () => datum({ year: 2027, month: 0, day: 5, hour: 23, minute: 30 }, "NY") },
  createDateTime() {
    return { resetTo(y, m, d, h, mi, s, zone) { Object.assign(this, { year: y, month: m, day: d, hour: h, minute: mi, zone }); } };
  },
};
const felder = d => [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()];

test("Aufgaben Zeitzone: Anzeige zeigt die Uhrzeit aus Thunderbird, auch aus anderer Zone gelesen", () => {
  const ny = datum({ year: 2027, month: 0, day: 5, hour: 14, minute: 0 }, "NY");
  assert.deepEqual(felder(zoneDate(cal, ny)), [2027, 0, 5, 14, 0]);
  const utc = datum({ year: 2027, month: 0, day: 5, hour: 19, minute: 0 }, "UTC");
  assert.deepEqual(felder(zoneDate(cal, utc)), [2027, 0, 5, 14, 0]);
  assert.deepEqual(felder(zoneDate(cal, datum({ year: 2027, month: 0, day: 5 }, "floating", true))), [2027, 0, 5, 0, 0]);
});

test("Aufgaben Zeitzone: jetzt gilt nach der Uhr in Thunderbirds Zone (23:30 bleibt 23:30)", () => {
  assert.deepEqual(felder(zoneNow(cal)), [2027, 0, 5, 23, 30]);
});

test("Aufgaben Zeitzone: Tag ändern lässt die Uhrzeit stehen, Zurückschreiben gibt dieselben Felder in Thunderbirds Zone", () => {
  const js = zoneDate(cal, datum({ year: 2027, month: 0, day: 5, hour: 14, minute: 0 }, "NY"));
  js.setDate(js.getDate() + 1);
  const dt = fromZoneDate(cal, js, false);
  assert.deepEqual([dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.zone, dt.isDate], [2027, 0, 6, 14, 0, "NY", false]);
  const tag = fromZoneDate(cal, js, true);
  assert.deepEqual([tag.day, tag.hour, tag.zone, tag.isDate], [6, 0, "floating", true]);
});
