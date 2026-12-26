// Großer Termin-Dialog, Umschalter „Event | Task“: Beginn und Ende aus der Aufgabe (N5)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { eventSpanOfTask } = lade();
const tag = n => ({ n, compare: o => n - o.n });

test("Umschalter: Aufgabe nur mit Fälligkeit beginnt zur Fälligkeit, ohne Ende", () => {
  const due = tag(5);
  assert.deepEqual({ ...eventSpanOfTask(null, due) }, { start: due, end: null });
});

test("Umschalter: Start und spätere Fälligkeit werden Beginn und Ende", () => {
  const a = tag(3), b = tag(5);
  assert.deepEqual({ ...eventSpanOfTask(a, b) }, { start: a, end: b });
});

test("Umschalter: Fälligkeit vor oder gleich Start gibt kein Ende, nichts gibt nichts", () => {
  const a = tag(5);
  assert.equal(eventSpanOfTask(a, tag(3)).end, null);
  assert.equal(eventSpanOfTask(a, tag(5)).end, null);
  assert.deepEqual({ ...eventSpanOfTask(null, null) }, { start: null, end: null });
});
