// Einstellungsseite: Schalter folgen dem gespeicherten Stand (gesperrte Vorgabe, Fehler)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../extension/options/options.js", import.meta.url), "utf8");
const teil = src.match(/^async function applySetting[\s\S]*?^}\n/m)[0];
const applySetting = new Function(`${teil}\nreturn applySetting;`)();

test("Speichern: liefert setSetting einen anderen Wert, gilt dieser und „gespeichert“ blinkt nicht", async () => {
  const store = { darkReader: false };
  const res = await applySetting(store, async () => false, "darkReader", true);
  assert.equal(res.ok, false);
  assert.equal(res.value, false);
  assert.equal(store.darkReader, false);
});

test("Speichern: Fehler lässt den bisherigen Wert stehen, kein Blinken", async () => {
  const store = { weather: true };
  const res = await applySetting(store, async () => { throw new Error("gesperrt"); }, "weather", false);
  assert.equal(res.ok, false);
  assert.equal(res.value, true);
  assert.equal(store.weather, true);
  assert.ok(res.error);
});

test("Speichern: gelieferter gleicher Wert blinkt und steht im Speicher", async () => {
  const store = { weather: false };
  const res = await applySetting(store, async (k, v) => v, "weather", true);
  assert.equal(res.ok, true);
  assert.equal(store.weather, true);
});

test("Seite: save zeigt den gelieferten Wert, graut Gesperrtes aus, liest beim Fokus neu", () => {
  assert.match(src, /if \(control && !res\.ok\) showValue\(control, res\.value\)/);
  assert.match(src, /if \(res\.ok\) flash\(badge\)/);
  assert.match(src, /settings\.locked\?\.\[row\.key\][^\n]*control\.disabled = true/);
  assert.match(src, /window\.addEventListener\("focus", syncFromStore\)/);
  const impl = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
  assert.match(impl, /out\.locked = \{\}/);
  assert.match(impl, /prefIsLocked\(spec\[0\]\)/);
});
