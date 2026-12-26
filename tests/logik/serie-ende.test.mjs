// Schnellfenster „Custom… bis Datum“: das Ende der Serie folgt der Uhrzeit des Beginns beim Anlegen (letzter Termin bleibt)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { quickSerieEnde } = lade();

// Attrappe eines CalDateTime: Jahr, Monat (ab 0), Tag und Uhrzeit; Zone wird mitgeführt. getInTimezone("NY") verschiebt
// wie New York im Winter (UTC − 5 Stunden), jede andere Zone lässt den Zeitpunkt, wie er ist
const zwei = n => String(n).padStart(2, "0");
function dt(year, month, day, hour, minute, second, isDate, timezone) {
  return {
    year, month, day, hour, minute, second, isDate, timezone,
    get tag() { return `${this.year}-${zwei(this.month + 1)}-${zwei(this.day)}`; },
    clone() { return dt(this.year, this.month, this.day, this.hour, this.minute, this.second, this.isDate, this.timezone); },
    getInTimezone(z) {
      const c = this.clone();
      c.timezone = z;
      if (z == "NY" && !c.isDate) {
        const d = new Date(Date.UTC(c.year, c.month, c.day, c.hour - 5, c.minute, c.second));
        Object.assign(c, { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(), hour: d.getUTCHours() });
      }
      return c;
    },
    resetTo(y, mo, d, h, mi, s, tz) { Object.assign(this, { year: y, month: mo, day: d, hour: h, minute: mi, second: s, timezone: tz }); },
  };
}
const zeit = (tag, hour, minute, second = 0, isDate = false, timezone = "Z") => {
  const [y, m, d] = tag.split("-").map(Number);
  return dt(y, m - 1, d, isDate ? 0 : hour, isDate ? 0 : minute, isDate ? 0 : second, isDate, timezone);
};
const info = r => ({ getRecurrenceItems: () => [r] });
const bis = (tag, h, m) => ({ isFinite: true, isByCount: false, untilDate: zeit(tag, h, m) });
// der letzte Termin liegt im Ende, wenn Tag gleich und Uhrzeit nicht später als das Ende
const enthalten = (r, start) => r.untilDate.tag > start.tag || (r.untilDate.tag == start.tag && (r.untilDate.hour * 60 + r.untilDate.minute) >= start.hour * 60 + start.minute);

test("Serie bis Datum: Uhrzeit des Beginns später gestellt, der letzte Tag bleibt enthalten", () => {
  const r = bis("2027-01-31", 14, 0);
  assert.equal(enthalten(r, zeit("2027-01-31", 16, 30)), false, "ohne die Angleichung fehlt der letzte Termin");
  quickSerieEnde(info(r), zeit("2027-01-01", 16, 30));
  assert.equal(r.untilDate.tag, "2027-01-31");
  assert.equal(enthalten(r, zeit("2027-01-31", 16, 30)), true);
});

test("Serie bis Datum: Anzahl und ohne Ende bleiben unberührt", () => {
  const anzahl = { isFinite: true, isByCount: true, count: 5 };
  const offen = { isFinite: false, isByCount: false };
  quickSerieEnde(info(anzahl), zeit("2027-01-01", 9, 0));
  quickSerieEnde(info(offen), zeit("2027-01-01", 9, 0));
  assert.deepEqual(anzahl, { isFinite: true, isByCount: true, count: 5 });
  assert.deepEqual(offen, { isFinite: false, isByCount: false });
  assert.equal(quickSerieEnde(null, zeit("2027-01-01", 9, 0)), null);
});

test("Serie bis Datum: ganztägiger Beginn, das Ende wird ein reines Datum am selben Tag", () => {
  const r = bis("2027-01-31", 14, 0);
  quickSerieEnde(info(r), zeit("2027-01-01", 0, 0, 0, true, "floating"), "Z");
  assert.equal(r.untilDate.isDate, true, "gleiche Art wie der Beginn");
  assert.equal(r.untilDate.tag, "2027-01-31");
});

test("Serie bis Datum: Ende als Datum („All Day“ danach aus), Beginn 14:00 – Ende am selben Tag 14:00", () => {
  const r = { isFinite: true, isByCount: false, untilDate: zeit("2027-01-31", 0, 0, 0, true, "floating") };
  quickSerieEnde(info(r), zeit("2027-01-01", 14, 0));
  assert.equal(r.untilDate.isDate, false);
  assert.equal(r.untilDate.tag, "2027-01-31");
  assert.equal(r.untilDate.hour, 14);
  assert.equal(enthalten(r, zeit("2027-01-31", 14, 0)), true, "der letzte Tag bleibt enthalten");
});

test("Serie bis Datum: ganztägig, Ende als Zeitpunkt in UTC – der Tag gilt in der Zone, in der es gewählt wurde", () => {
  // 31.1. 20:00 in New York = 1.2. 01:00 UTC
  const r = bis("2027-02-01", 1, 0);
  quickSerieEnde(info(r), zeit("2027-01-01", 0, 0, 0, true, "floating"), "NY");
  assert.equal(r.untilDate.tag, "2027-01-31");
  assert.equal(r.untilDate.isDate, true);
});
