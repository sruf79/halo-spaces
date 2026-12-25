// Leiser Schatten beim Scrollen: Stärke min(1, Weg / 12 px), zwei Stellen (Maintainer 18.12.2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { edgeStrength } = lade();

test("Prüfwerte 0, 1, 6, 12, 40 px", () => {
  assert.deepEqual([0, 1, 6, 12, 40].map(edgeStrength), [0, 0.08, 0.5, 1, 1]);
});
test("1 px bleibt unter 1/12", () => {
  assert.ok(edgeStrength(1) <= 1 / 12);
});
test("gebrochene Wege auf zwei Stellen, monoton", () => {
  assert.equal(edgeStrength(2.5), 0.21);
  const werte = [...Array(30).keys()].map(i => edgeStrength(i * 0.5));
  assert.ok(werte.every((v, i) => i == 0 || v >= werte[i - 1]));
});
test("unter 0 und ungültig: 0", () => {
  assert.equal(edgeStrength(-5), 0);
  assert.equal(edgeStrength(undefined), 0);
  assert.equal(edgeStrength(NaN), 0);
});
