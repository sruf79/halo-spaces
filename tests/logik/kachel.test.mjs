// Absenderbild: Logos, die selbst eine Kachel mit runden Ecken sind, kommen so groß in den Kreis, dass die Ecken
// gerade den Kreisrand berühren (erfundene Masken, keine echten Logos)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { kachelMessen, kachelAnteil } = lade();

// Kachel der Kantenlänge n mit Eckradius r (Bildpunkte innerhalb der abgerundeten Fläche)
const kachel = (n, r) => (x, y) => {
  if (x < 0 || y < 0 || x >= n || y >= n) return false;
  const dx = Math.max(r - x - 0.5, x + 0.5 - (n - r), 0);
  const dy = Math.max(r - y - 0.5, y + 0.5 - (n - r), 0);
  return dx * dx + dy * dy <= r * r;
};

test("Kachelanteil: ρ 0,22 ca. 81 %, eckig und rund nie über 100 %", () => {
  assert.ok(Math.abs(kachelAnteil(0.22) - 0.812) < 0.002);
  assert.equal(kachelAnteil(0), 1 / Math.SQRT2);
  assert.ok(kachelAnteil(0.5) <= 1);
});

test("Kachel mit runden Ecken: Eckradius wird gemessen", () => {
  const t = kachelMessen(kachel(100, 22), 0, 0, 99, 99);
  assert.ok(t, "Kachel erkannt");
  assert.ok(Math.abs(t.rho - 0.22) < 0.04, `ρ ${t.rho}`);
});

test("Keine Kachel: Scheibe, eckige Kachel, Zeichen ohne Fläche, nicht quadratisch", () => {
  assert.equal(kachelMessen(kachel(100, 50), 0, 0, 99, 99), null, "Scheibe");
  assert.equal(kachelMessen(kachel(100, 0), 0, 0, 99, 99), null, "eckig");
  const ring = (x, y) => kachel(100, 22)(x, y) && !kachel(60, 10)(x - 20, y - 20);
  assert.equal(kachelMessen(ring, 0, 0, 99, 99), null, "Rahmen ohne Fläche");
  assert.equal(kachelMessen(kachel(100, 22), 0, 0, 99, 59), null, "nicht quadratisch");
});
