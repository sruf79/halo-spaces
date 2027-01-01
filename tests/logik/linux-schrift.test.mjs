// Linux: Zeilenhöhen und Schriftgröße wie am Mac, unabhängig von der Schrift des Desktops
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// Thunderbirds densityChange() in normaler Dichte
const tb = (size, rowCount) => ({ card: Math.round(1.5 * rowCount * size) + 3 * rowCount + 7, row: Math.ceil(size * 1.4) + 7 });

test("Linux: Karten und Tabellenzeilen so hoch wie mit der Mac-Größe 11 px", () => {
  const { linuxRowHeights } = lade({ os: "Linux" });
  for (const rowCount of [2, 3]) {
    for (const size of [11, 13, 15]) {
      assert.deepEqual({ ...linuxRowHeights({ ...tb(size, rowCount), rowCount, size, scale: 1 }) }, tb(11, rowCount));
    }
  }
});

test("Linux: gewählte Schriftgröße vergrößert die Tabellenzeile im Verhältnis zur Systemgröße", () => {
  const { linuxRowHeights } = lade({ os: "Linux" });
  const scale = 20 / 15;
  const r = linuxRowHeights({ ...tb(20, 2), rowCount: 2, size: 20, scale });
  assert.equal(r.card, tb(11, 2).card); // der Faktor kommt in densityChange dazu
  assert.equal(r.row, Math.ceil(1.4 * 11 * scale) + 7);
});

test("Linux: vor dem ersten Fenster bleibt die Standardgröße unbekannt", () => {
  const { linuxFontSize } = lade({ os: "Linux" });
  const U = { osValue: 0 };
  assert.equal(linuxFontSize(U), 0);
  assert.equal(U.osValue, 0);
});
