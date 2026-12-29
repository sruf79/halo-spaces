// Mailliste: nach dem Sortieren müssen gezeigte und gewählte Mail dieselbe sein (sortAbgleich in mailliste.js);
// Thunderbird wählt beim Umdrehen in Listen über mehrere Ordner sonst eine andere Mail mit derselben Nummer
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Sortieren: gezeigte Mail gewählt: nichts tun", () => {
  const { sortAbgleich } = lade();
  assert.equal(sortAbgleich("eins#1", ["eins#1"], 3), "keine");
});

test("Sortieren: andere Mail gewählt (gleiche Nummer, anderer Ordner), gezeigte Mail hat eine Zeile: sie wieder wählen", () => {
  const { sortAbgleich } = lade();
  assert.equal(sortAbgleich("zwei#1", ["eins#1"], 5), "waehlen");
  assert.equal(sortAbgleich("zwei#1", [], 5), "waehlen");
});

test("Sortieren: gezeigte Mail nicht mehr in der Liste oder mehrere gewählt: Leseansicht der Auswahl nachführen", () => {
  const { sortAbgleich } = lade();
  assert.equal(sortAbgleich("zwei#1", ["eins#1"], -1), "ereignis");
  assert.equal(sortAbgleich("zwei#1", ["eins#1", "zwei#1"], 5), "ereignis");
});

test("Sortieren: keine Mail gezeigt: nichts tun", () => {
  const { sortAbgleich } = lade();
  assert.equal(sortAbgleich(null, ["eins#1"], -1), "keine");
  assert.equal(sortAbgleich(null, [], -1), "keine");
});
