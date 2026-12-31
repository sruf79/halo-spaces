// Mailliste: ausgeblendete Kopien derselben Mail (data-mc-dup) zählen für die Auswahl nicht; steht die Auswahl nur auf
// Kopien, springt sie zur nächsten sichtbaren Zeile in Laufrichtung (dupStep in mailliste.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const auf = zeilen => [zeilen.length, k => zeilen[k] == "k"];

test("Kopien: Kopie in der Mitte, Pfeil runter und hoch", () => {
  const { dupStep } = lade();
  const [n, isDup] = auf(["m", "k", "m"]);
  assert.equal(dupStep(n, 1, 1, isDup), 2);
  assert.equal(dupStep(n, 1, -1, isDup), 0);
});

test("Kopien: zwei Kopien hintereinander werden übersprungen", () => {
  const { dupStep } = lade();
  const [n, isDup] = auf(["m", "k", "k", "m"]);
  assert.equal(dupStep(n, 1, 1, isDup), 3);
  assert.equal(dupStep(n, 2, -1, isDup), 0);
});

test("Kopien: am Ende und am Anfang zurück zur letzten sichtbaren Zeile", () => {
  const { dupStep } = lade();
  const [n, isDup] = auf(["m", "m", "k", "k"]);
  assert.equal(dupStep(n, 2, 1, isDup), 1);
  assert.equal(dupStep(n, 3, 1, isDup), 1);
  const [n2, isDup2] = auf(["k", "k", "m"]);
  assert.equal(dupStep(n2, 1, -1, isDup2), 2);
  assert.equal(dupStep(n2, 0, -1, isDup2), 2);
});

test("Kopien: sichtbare Zeile bleibt, nur Kopien ergibt -1", () => {
  const { dupStep } = lade();
  const [n, isDup] = auf(["k", "m", "k"]);
  assert.equal(dupStep(n, 1, 1, isDup), 1);
  const [n2, isDup2] = auf(["k", "k"]);
  assert.equal(dupStep(n2, 0, 1, isDup2), -1);
  assert.equal(dupStep(n2, 1, -1, isDup2), -1);
  assert.equal(dupStep(0, -1, 1, () => true), -1);
});

test("Kopien: nach dem Sortieren zur sichtbaren Karte derselben Mail, nie zu einer anderen; ohne sichtbare -1", () => {
  const { twinRow } = lade();
  const ids = ["a", "k", "k", "b"];
  const id = k => ids[k];
  assert.equal(twinRow(2, id, k => k == 2), 1);
  assert.equal(twinRow(2, id, k => k == 1 || k == 2), -1);
  assert.equal(twinRow(3, id, k => k == 3), -1);
});
