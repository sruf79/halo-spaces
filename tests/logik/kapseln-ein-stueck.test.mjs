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

// UBGco (H8): Filter | Mehr und Seitenleisten-Knopf behalten im Dunkeln in Ruhe den alten äußeren Schatten
test("Kapseln: Filter | Mehr und Seitenleisten-Knopf haben dunkel in Ruhe Kontaktlinie 35 % und weichen Schatten 25 %", () => {
  const m = hand.match(/@media \(prefers-color-scheme: dark\) \{\s*:is\(#mcListHeader \.mc-lh-tools, #spacesPinnedButton\) \{([^}]*)\}/);
  assert.ok(m, "Dunkel-Block für #mcListHeader .mc-lh-tools, #spacesPinnedButton vorhanden");
  assert.ok(m[1].includes("0 1px 0 rgba(0, 0, 0, 0.35)"), "Kontaktlinie 35 %");
  assert.ok(m[1].includes("0 4.5px 2.5px -2.5px rgba(0, 0, 0, 0.25)"), "weicher Schatten 25 %");
});
