// Absenderbild: Logos, die selbst eine Kachel mit runden Ecken sind, kommen so groß in den Kreis, dass die Ecken
// gerade den Kreisrand berühren; eine Scheibe (ρ 0,5) füllt den Kreis (erfundene Masken, keine echten Logos)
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

// Erwartete Füllung einer Kachel mit Eckradius ρ: 1 − (4 − π)·ρ² (Scheibe π/4)
const erwartet = rho => 1 - (4 - Math.PI) * rho * rho;

test("Füllung und Anteil für ρ 0,22 / 0,4 / 0,5: gemessen wie erwartet, Scheibe füllt den Kreis ganz", () => {
  for (const [r, n] of [[0.22, 100], [0.4, 100], [0.5, 100], [0.5, 77], [0.5, 30]]) {
    const t = kachelMessen(kachel(n, Math.round(n * r)), 0, 0, n - 1, n - 1);
    assert.ok(t, `ρ ${r} (Kante ${n}) erkannt`);
    assert.ok(Math.abs(t.rho - r) < 0.04, `ρ ${r}: gemessen ${t.rho}`);
    assert.ok(Math.abs(t.fuellung - erwartet(r)) < 0.03, `ρ ${r}: Füllung ${t.fuellung}, erwartet ${erwartet(r)}`);
  }
  assert.ok(Math.abs(erwartet(0.5) - Math.PI / 4) < 1e-9);
  assert.ok(Math.abs(erwartet(0.22) - 0.958) < 0.002);
  assert.equal(kachelMessen(kachel(100, 50), 0, 0, 99, 99).rho, 0.5, "Scheibe: ρ 0,5");
  assert.equal(kachelAnteil(0.5), 1, "Scheibe: 100 %");
  assert.ok(Math.abs(kachelAnteil(0.4) - 0.923) < 0.002, `ρ 0,4: ${kachelAnteil(0.4)}`);
});

test("Scheibe mit Loch oder Ring: nur mit genug Fläche eine Scheibe", () => {
  const scheibe = kachel(100, 50);
  // kleines Motiv ausgespart (Bild in der Scheibe): bleibt Scheibe
  const mitMotiv = (x, y) => scheibe(x, y) && !(x >= 45 && x < 55 && y >= 45 && y < 55);
  assert.ok(kachelMessen(mitMotiv, 0, 0, 99, 99), "Scheibe mit kleinem Motiv");
  // Kreisring ohne Fläche: keine Scheibe
  const ring = (x, y) => scheibe(x, y) && !kachel(80, 40)(x - 10, y - 10);
  assert.equal(kachelMessen(ring, 0, 0, 99, 99), null, "Kreisring");
  // Raute: Ecken weiter innen als bei einer Scheibe
  const raute = (x, y) => Math.abs(x - 49.5) + Math.abs(y - 49.5) <= 50;
  assert.equal(kachelMessen(raute, 0, 0, 99, 99), null, "Raute");
});

test("Keine Kachel: eckige Kachel, Zeichen ohne Fläche, nicht quadratisch", () => {
  assert.equal(kachelMessen(kachel(100, 0), 0, 0, 99, 99), null, "eckig");
  const ring = (x, y) => kachel(100, 22)(x, y) && !kachel(60, 10)(x - 20, y - 20);
  assert.equal(kachelMessen(ring, 0, 0, 99, 99), null, "Rahmen ohne Fläche");
  assert.equal(kachelMessen(kachel(100, 22), 0, 0, 99, 59), null, "nicht quadratisch");
});
