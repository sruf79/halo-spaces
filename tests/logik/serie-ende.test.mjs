// Schnellfenster „Custom… bis Datum“: das Ende der Serie folgt der Uhrzeit des Beginns beim Anlegen (letzter Termin bleibt)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { quickSerieEnde } = lade();

// Attrappe eines CalDateTime: Tag und Uhrzeit, Zone wird nur mitgeführt
const zeit = (tag, hour, minute, second = 0, isDate = false) => ({
  tag, hour, minute, second, isDate, timezone: "Z",
  getInTimezone() { return { ...this }; },
});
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

test("Serie bis Datum: Anzahl, ohne Ende und ganztägig bleiben unberührt", () => {
  const anzahl = { isFinite: true, isByCount: true, count: 5 };
  const offen = { isFinite: false, isByCount: false };
  quickSerieEnde(info(anzahl), zeit("2027-01-01", 9, 0));
  quickSerieEnde(info(offen), zeit("2027-01-01", 9, 0));
  assert.deepEqual(anzahl, { isFinite: true, isByCount: true, count: 5 });
  assert.deepEqual(offen, { isFinite: false, isByCount: false });
  const r = bis("2027-01-31", 14, 0);
  quickSerieEnde(info(r), zeit("2027-01-01", 0, 0, 0, true));
  assert.equal(r.untilDate.hour, 14);
  assert.equal(quickSerieEnde(null, zeit("2027-01-01", 9, 0)), null);
});
