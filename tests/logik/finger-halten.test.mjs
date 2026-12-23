// Ziehen mit dem Finger erst nach kurzem Halten: Scrollen wird nie zum Ziehen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { touchHoldDecide, TOUCH_HOLD_MS, TOUCH_HOLD_SLOP } = lade();

test("Finger halten: Haltezeit eine halbe Sekunde, Schwelle 10 px", () => {
  assert.equal(TOUCH_HOLD_MS, 500);
  assert.equal(TOUCH_HOLD_SLOP, 10);
});

test("Finger halten: still bis zur Haltezeit wartet, danach beginnt das Ziehen", () => {
  assert.equal(touchHoldDecide(0, 0, 0), "wait");
  assert.equal(touchHoldDecide(0, 0, 499), "wait");
  assert.equal(touchHoldDecide(0, 0, 500), "lift");
  assert.equal(touchHoldDecide(0, 0, 2000), "lift");
});

test("Finger halten: Zittern unter der Schwelle zählt nicht als Bewegung", () => {
  assert.equal(touchHoldDecide(6, -7, 520), "lift");
  assert.equal(touchHoldDecide(-10, 0, 100), "wait");
  assert.equal(touchHoldDecide(7, 7, 100), "wait");
});

test("Finger halten: weiter als die Schwelle ist Scrollen, auch nach langer Zeit (Weg schlägt Zeit)", () => {
  assert.equal(touchHoldDecide(0, 11, 50), "scroll");
  assert.equal(touchHoldDecide(-8, 8, 200), "scroll");
  assert.equal(touchHoldDecide(0, -40, 900), "scroll");
});

test("Finger halten: andere Werte für Zeit und Schwelle", () => {
  assert.equal(touchHoldDecide(0, 0, 300, 300), "lift");
  assert.equal(touchHoldDecide(0, 5, 0, 500, 4), "scroll");
});
