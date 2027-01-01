// Seitenleiste: Ziehen an der Trennlinie (dragPane in extension/api/grundlagen.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { dragPane } = lade().context;

// Leiste 200 px breit, unter 120 px verschwindet sie; x = Zeiger
function zug({ side = "left", zu = false, breite = 200, fest = false, button = 0, x = 200 } = {}) {
  const log = [], hoerer = {};
  const root = { style: { cursor: "alt" }, setPointerCapture: () => log.push("fest"), releasePointerCapture: () => log.push("frei") };
  const win = { mozInnerScreenX: 0, addEventListener: (t, fn) => (hoerer[t] = fn), removeEventListener: t => delete hoerer[t] };
  const doc = { defaultView: win, documentElement: root };
  const pane = {
    side, hidden: () => zu, setHidden: h => log.push(h ? "aus" : "ein"), width: () => breite, threshold: () => 120,
    done: h => log.push(h ? "ende aus" : "ende ein"), ...(fest ? {} : { setWidth: b => log.push(b) }),
  };
  dragPane({ button, clientX: x, pointerId: 1, currentTarget: { ownerDocument: doc } }, pane);
  const nimm = () => log.splice(0);
  nimm();
  return { win, root, hoerer, nach: (clientX, buttons = 1) => (hoerer.pointermove({ clientX, buttons }), nimm()), los: () => (hoerer.pointerup(), nimm()) };
}

test("Trennlinie: unter der Schwelle sofort aus, im selben Zug zurück, beliebig oft, ohne doppelte Meldung", () => {
  const z = zug();
  assert.deepEqual(z.nach(119), ["aus"]);
  assert.deepEqual(z.nach(50), []);
  assert.deepEqual(z.nach(120), ["ein", 120]); // genau auf der Schwelle bleibt sie da
  assert.deepEqual(z.nach(100), ["aus"]);
  assert.deepEqual(z.nach(180), ["ein", 180]);
  assert.deepEqual(z.los(), ["frei", "ende ein"]);
});

test("Trennlinie: rutscht das Dokument mit (Bereiche-Leiste blendet aus), springt die Breite nicht", () => {
  const z = zug();
  z.win.mozInnerScreenX = -60; // Dokument 60 px nach links gerückt, Zeiger steht auf dem Bildschirm still
  assert.deepEqual(z.nach(260), [200]);
});

test("Trennlinie: feste Breite (kein setWidth) blendet nur ein und aus", () => {
  const z = zug({ fest: true });
  assert.deepEqual(z.nach(150), []);
  assert.deepEqual(z.nach(90), ["aus"]);
  assert.deepEqual(z.nach(150), ["ein"]);
});
