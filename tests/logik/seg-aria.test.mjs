// Vorleser: Teilfelder von Uhrzeit und Datum tragen Namen und Grenzen, alle vier Sprachen übersetzen die Namen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("segAria: Name und Grenzen je Teilfeld", () => {
  const { segAria } = lade();
  assert.deepEqual({ ...segAria("time", "h") }, { label: "Hour", min: 0, max: 23 });
  assert.deepEqual({ ...segAria("time", "m") }, { label: "Minute", min: 0, max: 59 });
  assert.deepEqual({ ...segAria("date", "m") }, { label: "Month", min: 1, max: 12 });
  assert.deepEqual({ ...segAria("date", "d") }, { label: "Day", min: 1, max: 31 });
  assert.equal(segAria("date", "y").max, 9999);
  assert.equal(segAria("time", "x"), null);
});

test("segAria: Namen in DE, FR, ES, IT übersetzt", () => {
  const { segAria, DE, FR, ES, IT } = lade();
  for (const [kind, segs] of [["time", ["h", "m", "ap"]], ["date", ["d", "m", "y"]]]) {
    for (const seg of segs) {
      const key = segAria(kind, seg).label;
      for (const T of [DE, FR, ES, IT]) {
        assert.ok(T[key], `${key} fehlt`);
      }
    }
  }
});
