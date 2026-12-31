// parseNatural: Zeiträume mit am/pm und über Mitternacht, Dauer-Einheiten, Jahreswechsel und die Nacht der
// Zeitumstellung (Europe/Vienna, 28.3.2027 und 31.10.2027)
process.env.TZ = "Europe/Vienna";
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { parseNatural } = lade();
const NOW = new Date(2026, 11, 31, 10, 0); // Donnerstag
const f = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
const zeit = (text, now = NOW) => {
  const r = parseNatural(text, now);
  return [r.title, r.start && f(r.start), r.end && f(r.end)];
};

test("Zeitraum: am/pm nur am Ende gilt für den Beginn, wenn er dann vor dem Ende liegt", () => {
  const heute = "2026-12-31";
  assert.deepEqual(zeit("Call 11-1pm"), ["Call", `${heute} 11:00`, `${heute} 13:00`]);
  assert.deepEqual(zeit("Call 11-12am"), ["Call", `${heute} 11:00`, `${heute} 12:00`]);
  assert.deepEqual(zeit("Party 11-1am"), ["Party", `${heute} 23:00`, "2027-1-1 1:00"]);
});

test("Zeitraum: Ende vor dem Beginn – Nachmittag bei „9-5“, sonst Folgetag, auch über den Jahreswechsel", () => {
  assert.deepEqual(zeit("Büro von 9 bis 5"), ["Büro", "2026-12-31 9:00", "2026-12-31 17:00"]);
  assert.deepEqual(zeit("Silvester 22-2 Uhr"), ["Silvester", "2026-12-31 22:00", "2027-1-1 2:00"]);
  assert.deepEqual(zeit("Dienst 18-7 Uhr"), ["Dienst", "2026-12-31 18:00", "2027-1-1 7:00"]);
});

test("Dauer: Stunden mit halben, Minuten, Kurzformen; ohne Uhrzeit nicht ganztägig", () => {
  const d = text => parseNatural(text, NOW).duration;
  assert.equal(d("Sport morgen für 1,5 Stunden"), 90);
  assert.equal(d("Sport tomorrow for 45 mins"), 45);
  assert.equal(d("Sport tomorrow for 2 hrs"), 120);
  assert.equal(d("Sport morgen für 3 Std."), 180);
  assert.equal(parseNatural("Sport morgen für 3 Std.", NOW).allDay, false);
});

test("Datum ohne Jahr: heute bleibt dieses Jahr, gestern wird nächstes", () => {
  assert.equal(zeit("A 31.12.")[1], "2026-12-31 0:00");
  assert.equal(zeit("A 30.12.")[1], "2027-12-30 0:00");
  assert.equal(zeit("A 1.1. 0:30")[1], "2027-1-1 0:30");
});

test("Nacht der Zeitumstellung: Zeiträume behalten ihre Uhrzeiten, ein Ende bleibt nach dem Beginn", () => {
  assert.deepEqual(zeit("Nacht 27.3. 23-4 Uhr"), ["Nacht", "2027-3-27 23:00", "2027-3-28 4:00"]);
  assert.deepEqual(zeit("Nacht 30.10. 23-4 Uhr"), ["Nacht", "2027-10-30 23:00", "2027-10-31 4:00"]);
  // 2:30 gibt es am 28.3. nicht: eine Stunde später, das Ende liegt trotzdem danach
  const r = parseNatural("Früh 28.3. 2:30", NOW);
  assert.equal(f(r.start), "2027-3-28 3:30");
  assert.ok(r.end > r.start, f(r.end));
});
