// Qy47g: Kapseln als ein Stück – die alten Werte je Stück kommen in keiner Regel mehr vor
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = n => readFileSync(new URL(`../../chrome/${n}`, import.meta.url), "utf8");
const uc = lies("userChrome.css");
const hand = uc.slice(0, uc.indexOf("/* ==== Bereiche:"));

test("Kapseln: --mt-cap-fill und --mt-cap-solo-shadow sind aus spaces.css und dem handgeschriebenen Teil verschwunden", () => {
  assert.ok(hand.length > 1000 && hand.length < uc.length, "Grenze zum eingefügten Teil gefunden");
  for (const css of [lies("spaces.css"), hand]) {
    assert.doesNotMatch(css, /--mt-cap-fill|--mt-cap-solo-shadow/);
  }
});
