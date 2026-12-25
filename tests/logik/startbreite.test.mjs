// Kalender/Mail: die gemeinsame Seitenleistenbreite bekommt keinen Startwert aus der gemessenen Breite
// (beim ersten Aufruf oft noch nicht ausgelegt; es gilt der Ersatzwert 206 bis zum ersten Ziehen)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const quelle = readFileSync(fileURLToPath(new URL("../../extension/api/implementation.js", import.meta.url)), "utf8");

test("watchWidth setzt keinen Startwert der gemeinsamen Breite", () => {
  const a = quelle.indexOf("const watchWidth = tab =>");
  const b = quelle.indexOf("Nur echtes Ziehen am Trenner", a);
  assert.ok(a > 0 && b > a, "watchWidth gefunden");
  assert.ok(!/setIntPref\(WIDTH_PREF/.test(quelle.slice(a, b)), "kein setIntPref(WIDTH_PREF …) vor dem Ziehen");
});
