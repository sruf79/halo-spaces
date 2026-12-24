// Monat (Mehrwochen-Ansicht): welche Woche oben steht, wenn ein Tag von außen kommt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { monthDayOnTop } = lade();

test("zwei bis vier Wochen: Woche des Tages oben (GitHub #94)", () => {
  for (const w of [2, 3, 4]) {
    assert.equal(monthDayOnTop(w), true, `${w} Wochen`);
  }
});

test("eine sowie ab fünf Wochen (auch Vorgabe sechs): Woche des Monatsersten oben wie bisher", () => {
  for (const w of [1, 5, 6, 0, undefined]) {
    assert.equal(monthDayOnTop(w), false, `${w} Wochen`);
  }
});

const { monthMoreCut } = lade();
const n = x => JSON.parse(JSON.stringify(x));

test("„+N more“: alles passt (höchstens 1 px drüber) – nichts gekürzt", () => {
  assert.deepEqual(n(monthMoreCut([20, 40, 60], 60)), []);
  assert.deepEqual(n(monthMoreCut([20, 40, 61], 60)), []);
  assert.deepEqual(n(monthMoreCut([], 60)), []);
});

test("„+N more“: ragt einer hinaus, fallen alle in den letzten 18 px weg (Platz für die Zeile)", () => {
  // Tag bis 100: 80 und 90 reichen in die Zone ab 82, 120 und 140 ragen hinaus
  assert.deepEqual(n(monthMoreCut([20, 40, 60, 80, 90, 120, 140], 100)), [4, 5, 6]);
  // genau an der Grenze der Zone (82) bleibt stehen
  assert.deepEqual(n(monthMoreCut([82, 83, 102], 100)), [1, 2]);
});
