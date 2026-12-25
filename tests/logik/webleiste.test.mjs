// Webseiten-Leiste: Farbe aus der obersten Bildzeile, Randfarbe bei gleichen Rändern
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { webBarColor: roh } = lade();
// Ergebnis aus der vm-Hülle in ein Array dieser Hülle kopieren
const webBarColor = px => { const r = roh(px); return r && Array.from(r); };
// baut aus [anzahl, [r, g, b]] oder [anzahl, [r, g, b], deckung] eine RGBA-Reihe
const reihe = (...stuecke) => {
  const n = stuecke.reduce((s, [a]) => s + a, 0);
  const px = new Uint8ClampedArray(n * 4);
  let i = 0;
  for (const [a, [r, g, b], deckung = 255] of stuecke) {
    for (let k = 0; k < a; k++, i += 4) {
      px.set([r, g, b, deckung], i);
    }
  }
  return px;
};
const BLAU = [83, 134, 194], DUNKEL = [40, 80, 140];

test("Webleiste: einfarbige Reihe", () => {
  assert.deepEqual(webBarColor(reihe([400, BLAU])), BLAU);
});
test("Webleiste: gleiche Ränder, Mitte anders (wetter.orf.at)", () => {
  assert.deepEqual(webBarColor(reihe([126, BLAU], [144, DUNKEL], [130, BLAU])), BLAU);
});
test("Webleiste: Mehrheit gewinnt vor den Rändern (85 %-Grenze)", () => {
  assert.deepEqual(webBarColor(reihe([35, BLAU], [330, DUNKEL], [35, BLAU])), BLAU);
  assert.deepEqual(webBarColor(reihe([30, BLAU], [340, DUNKEL], [30, BLAU])), DUNKEL);
});
test("Webleiste: verschiedene Ränder, Verlauf, Störpunkt, durchsichtig, kurz", () => {
  assert.equal(webBarColor(reihe([200, BLAU], [200, [200, 40, 40]])), null);
  const verlauf = new Uint8ClampedArray(400 * 4);
  for (let i = 0; i < 400; i++) {
    verlauf.set([i % 256, i % 256, i % 256, 255], i * 4);
  }
  assert.equal(webBarColor(verlauf), null);
  const gestoert = reihe([126, BLAU], [144, DUNKEL], [130, BLAU]);
  gestoert.set([0, 0, 0, 255], 15 * 4);
  assert.equal(webBarColor(gestoert), null);
  assert.equal(webBarColor(reihe([399, BLAU], [1, BLAU, 0])), null);
  assert.equal(webBarColor(new Uint8ClampedArray(0)), null);
  assert.equal(webBarColor(reihe([24, BLAU], [16, DUNKEL])), null);
});
test("Webleiste: fast gleiche Ränder an einer Stufengrenze", () => {
  assert.deepEqual(webBarColor(reihe([100, [127, 127, 127]], [240, [200, 0, 0]], [60, [129, 129, 129]])), [128, 128, 128]);
});
