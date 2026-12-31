// Anhänge der einzelnen Mail in einer Reihe: Zahl der Kacheln, „+N“ und Kachelbreite je nach Platz
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { attachmentColumns } = lade();
const reihe = (...a) => ({ ...attachmentColumns(...a) });

test("Anhangreihe: ein Anhang ohne „+N“ in voller Kachelbreite", () => {
  assert.deepEqual(reihe(1, 800), { cols: 1, more: 0, tile: 220 });
});

test("Anhangreihe: passen alle neben „Save All“, gibt es kein „+N“ – ein Pixel weniger, und die letzte steckt dahinter", () => {
  // 2 × 220 + 4 + 6 + 80 = 530
  assert.deepEqual(reihe(2, 530, 80), { cols: 2, more: 0, tile: 220 });
  assert.deepEqual(reihe(2, 529, 80), { cols: 1, more: 1, tile: 220 });
});

test("Anhangreihe: so viele Kacheln, wie samt „+N“ und „Save All“ ganz hineinpassen", () => {
  // 2 × 224 + 52 + 6 + 80 = 586
  assert.deepEqual(reihe(5, 586, 80), { cols: 2, more: 3, tile: 220 });
  assert.deepEqual(reihe(5, 585, 80), { cols: 1, more: 4, tile: 220 });
  assert.deepEqual(reihe(20, 1300, 80), { cols: 5, more: 15, tile: 220 });
});

test("Anhangreihe: passt nicht einmal eine Kachel, wird sie schmaler, nie schmaler als „+N“", () => {
  assert.deepEqual(reihe(5, 300, 80), { cols: 1, more: 4, tile: 158 });
  assert.deepEqual(reihe(5, 100, 80), { cols: 1, more: 4, tile: 52 });
});

test("Anhangreihe: nichts ragt über die Breite hinaus", () => {
  for (let n = 2; n <= 20; n++) {
    for (let width = 200; width < 1600; width += 7) {
      const { cols, more, tile } = attachmentColumns(n, width, 80);
      assert.equal(cols + more, n);
      assert.ok(cols * (tile + 4) - 4 + (more ? 56 : 0) + 86 <= width, `${n} Anhänge bei ${width}`);
    }
  }
});
