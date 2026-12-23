// Schnellfenster: Ausgangsstand gegen Eingaben – jede Änderung in jedem Feld
// muss auffallen, sonst würde sie beim Schließen verworfen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { quickFieldState } = lade();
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
