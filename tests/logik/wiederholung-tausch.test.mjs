// Aufgaben-Details „Repeat“: die Wahl tauscht nur die Regel, Erledigtes und Gestrichenes bleibt (N8)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { repeatPlain, swapRepeatRule } = lade();

const regel = (type, extra = {}) => ({ isNegative: false, interval: 1, type, isFinite: false, getComponent: () => [], ...extra });
const gestrichen = { isNegative: true, date: "2027-01-12" };
const zusatz = { isNegative: false, date: "2027-02-01" };
// Attrappe einer Wiederholung: getRecurrenceItems gibt die Liste selbst heraus, clone kopiert sie
function info(liste) {
  return {
    liste,
    clone() { return info([...this.liste]); },
    getRecurrenceItems() { return this.liste; },
    deleteRecurrenceItemAt(i) { this.liste.splice(i, 1); },
    insertRecurrenceItemAt(r, i) { this.liste.splice(i, 0, r); },
  };
}
const make = text => ({ isNegative: false, interval: 1, type: text.replace("RRULE:FREQ=", ""), isFinite: false, text });

test("Repeat: Tausch behält gestrichene Vorkommen und Zusatztermine, die alte Regel fällt weg, das Original bleibt", () => {
  const alt = regel("WEEKLY");
  const it = { recurrenceInfo: info([alt, gestrichen, zusatz]) };
  const vorher = it.recurrenceInfo;
  swapRepeatRule(it, "MONTHLY", make, null);
  const liste = it.recurrenceInfo.liste;
  assert.equal(liste[0].type, "MONTHLY");
  assert.ok(liste.includes(gestrichen) && liste.includes(zusatz) && !liste.includes(alt));
  assert.equal(vorher.liste.length, 3);
  assert.ok(vorher.liste.includes(alt));
});

test("Repeat: Ende der alten Regel geht mit (Anzahl und Datum)", () => {
  const it = { recurrenceInfo: info([regel("WEEKLY", { isFinite: true, isByCount: true, count: 10 })]) };
  swapRepeatRule(it, "DAILY", make, null);
  assert.equal(it.recurrenceInfo.liste[0].count, 10);
  const bis = { clone: () => ({ kopie: true }) };
  const it2 = { recurrenceInfo: info([regel("WEEKLY", { isFinite: true, isByCount: false, untilDate: bis })]) };
  swapRepeatRule(it2, "DAILY", make, null);
  assert.deepEqual(it2.recurrenceInfo.liste[0].untilDate, { kopie: true });
});

test("Repeat: ohne Wiederholung entsteht eine neue mit genau einer Regel", () => {
  const it = { recurrenceInfo: null };
  swapRepeatRule(it, "YEARLY", make, function () { return info([]); });
  assert.equal(it.recurrenceInfo.liste.length, 1);
  assert.equal(it.recurrenceInfo.liste[0].type, "YEARLY");
});

test("Repeat: repeatPlain nennt nur die eine schlichte Regel", () => {
  const r = regel("WEEKLY");
  assert.equal(repeatPlain([r]), r);
  assert.equal(repeatPlain([regel("WEEKLY", { getComponent: part => (part == "BYDAY" ? [2, 4] : []) })]), null);
  assert.equal(repeatPlain([r, zusatz]), null);
  assert.equal(repeatPlain([zusatz]), null);
  assert.equal(repeatPlain([]), null);
});
