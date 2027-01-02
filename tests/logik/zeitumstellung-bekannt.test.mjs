// Rechnen mit Millisekunden statt mit Kalenderzeit über die Zeitumstellung (Europe/Vienna: 28.3. und 31.10.2027;
// America/New_York: 14.3.2027): Gegenproben an gewöhnlichen Tagen und die bekannten Fehler
process.env.TZ = "Europe/Vienna";
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const { endFromTime, PstImport } = lade();
const d = (m, t, h, min = 0) => new Date(2027, m - 1, t, h, min);
const f = x => `${x.getDate()}.${x.getMonth() + 1}. ${x.getHours()}:${String(x.getMinutes()).padStart(2, "0")}`;
const ende = (start, end, hm) => f(endFromTime(start, end, hm));

test("Ende eintippen: ein Termin über genau einen Tag behält an gewöhnlichen Tagen seinen Endtag", () => {
  assert.equal(ende(d(3, 10, 10), d(3, 11, 10), [11, 0]), "11.3. 11:00");
  assert.equal(ende(d(3, 10, 10), d(3, 11, 9, 30), [11, 0]), "10.3. 11:00");
});

// endFromTime unterscheidet „unter 24 Stunden“ an den echten Millisekunden: der Tag der Umstellung hat 23 bzw. 25
bekannterFehler("Ende eintippen: Termin 27.3. 10:00 bis 28.3. 10:00 (23 echte Stunden) springt beim Ändern der Uhrzeit auf den 27.", () => {
  assert.equal(ende(d(3, 27, 10), d(3, 28, 10), [11, 0]), "28.3. 11:00");
});

bekannterFehler("Ende eintippen: Termin 30.10. 10:00 bis 31.10. 9:30 (24,5 echte Stunden) bleibt am 31. statt vom Beginn zu rechnen", () => {
  assert.equal(ende(d(10, 30, 10), d(10, 31, 9, 30), [11, 0]), "30.10. 11:00");
});

const utc = (day, min, tz) => PstImport.wallUtc(day, min, tz).toISOString().slice(0, 16);

test("Outlook-Import, Serienende als UTC: ausgefallene Uhrzeit in Wien und gewöhnliche Zeiten in New York stimmen", () => {
  assert.equal(utc("20270328", 150, "Europe/Vienna"), "2027-03-28T01:30");
  assert.equal(utc("20270314", 210, "America/New_York"), "2027-03-14T07:30");
  assert.equal(utc("20270315", 150, "America/New_York"), "2027-03-15T06:30");
});

// 2:30 gibt es am 14.3. in New York nicht; der Termin liegt dann um 3:30 (7:30 UTC, wie in Wien oben eine Stunde
// später). wallUtc liefert 6:30 UTC: ein Serienende an diesem Tag läge vor dem letzten Termin
bekannterFehler("Outlook-Import: Serienende zu einer in New York ausgefallenen Uhrzeit liegt eine Stunde zu früh", () => {
  assert.equal(utc("20270314", 150, "America/New_York"), "2027-03-14T07:30");
});
