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
