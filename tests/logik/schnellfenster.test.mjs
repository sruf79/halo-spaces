// Schnellfenster: Ausgangsstand gegen Eingaben – jede Änderung in jedem Feld
// muss auffallen, sonst würde sie beim Schließen verworfen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { quickFieldState, quickTitle, parseNatural } = lade();
const TEXT = ["title", "location", "notes", "startDate", "startTime", "endDate", "endTime", "dueDate", "dueTime",
  "repeat", "alert", "showAs", "privacy", "calendar"];
const felder = () => Object.fromEntries([...TEXT.map(k => [k, { type: "text", value: "" }]),
  ["allDay", { type: "checkbox", checked: false }], ["hasDue", { type: "checkbox", checked: false }]]);

test("Schnellfenster: jedes Feld zählt als Eingabe", () => {
  const start = quickFieldState(felder());
  assert.equal(quickFieldState(felder()), start);
  for (const k of TEXT) {
    const f = felder();
    f[k].value = "x";
    assert.notEqual(quickFieldState(f), start, k);
  }
  for (const k of ["allDay", "hasDue"]) {
    const f = felder();
    f[k].checked = true;
    assert.notEqual(quickFieldState(f), start, k);
  }
});

test("Schnellfenster: nur Leerzeichen ist keine Eingabe", () => {
  const f = felder();
  f.title.value = "  ";
  f.notes.value = "\n";
  assert.equal(quickFieldState(f), quickFieldState(felder()));
});

test("Schnellfenster: nach einer Zeitänderung von Hand geht nichts vom Titel verloren", () => {
  const NOW = new Date(2026, 10, 5, 10, 0);
  const parse = t => parseNatural(t, NOW);
  const nach = (vorher, jetzt) => quickTitle(jetzt, { text: vorher, parsed: parse(vorher) }, parse);
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt 10 Uhr"), "Zahnarzt");
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt 10 Uhr Dr. Huber"), "Zahnarzt Dr. Huber");
  assert.equal(nach("Zahnarzt 10 Uhr ", "Zahnarzt 10 Uhr Dr. Huber"), "Zahnarzt Dr. Huber");
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt 10 Uhr, Dr. Huber"), "Zahnarzt, Dr. Huber");
  // Angehängtes bleibt, auch wenn es wie eine Zeit aussieht (sie gilt nicht mehr)
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt 10 Uhr morgen"), "Zahnarzt morgen");
  // mitten im Text ergänzt: die schon erkannte Zeit bleibt draußen
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt Huber 10 Uhr"), "Zahnarzt Huber");
  // eine andere Zeit gilt nicht mehr, der Text bleibt ganz stehen
  assert.equal(nach("Zahnarzt 10 Uhr", "Zahnarzt 11 Uhr Huber"), "Zahnarzt 11 Uhr Huber");
  assert.equal(nach("Zahnarzt 10 Uhr", "Abendessen"), "Abendessen");
  // vorher nichts erkannt: wie getippt
  assert.equal(nach("", "Lunch morgen 12 Uhr"), "Lunch morgen 12 Uhr");
  assert.equal(nach("Lunch", "Lunch morgen"), "Lunch morgen");
  assert.equal(nach("Zahnarzt 10 Uhr", " "), "");
});
