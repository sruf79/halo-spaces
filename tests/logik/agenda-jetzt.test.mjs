// Today-Pane: welcher Termin von heute sichtbar sein soll (UOovA)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { agendaNowIndex } = lade();
const t = (end, allDay = false) => ({ allDay, end });

test("laufender Termin, ganztägige übersprungen", () => {
  assert.equal(agendaNowIndex([t(9e9, true), t(500), t(1500), t(3000)], 1000), 2);
});
test("alles vorbei: der letzte mit Uhrzeit", () => {
  assert.equal(agendaNowIndex([t(100), t(200), t(300, true)], 1000), 1);
});
test("nur ganztägige oder keine: -1", () => {
  assert.equal(agendaNowIndex([t(9e9, true)], 1000), -1);
  assert.equal(agendaNowIndex([], 1000), -1);
});
test("Ende genau jetzt gilt als vorbei", () => {
  assert.equal(agendaNowIndex([t(1000), t(2000)], 1000), 1);
});
