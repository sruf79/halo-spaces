// Schriftfaktor (fontScale) und Merken eigener Einstellungen vor dem Überschreiben (rememberUserPref)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function faktor(pref, os) {
  const { context } = lade({ prefs: pref == null ? {} : { "mail.uifontsize": pref } });
  context.ChromeUtils.importESModule = () => ({ UIFontSize: { osValue: os, MIN_VALUE: 9, MAX_VALUE: 30 } });
  return context.fontScale();
}

test("Schriftfaktor: gewählte Größe zur Systemgröße, auf die Grenzen beschnitten, sonst 1", () => {
  assert.equal(faktor(15, 13), 1.154);
  assert.equal(faktor(5, 12), 0.75);
  assert.equal(faktor(99, 15), 2);
  assert.equal(faktor(null, 13), 1);
  assert.equal(faktor(15, 0), 1);
});

test("Eigene Werte merken: nur beim ersten Mal; der Sollwert gilt als nichts Eigenes", () => {
  const h = lade();
  const soll = vm.runInContext("HALO_FIXED_PREFS", h.context);
  const [name, wert] = Object.entries(soll).find(([, v]) => typeof v == "number");
  const merk = () => JSON.parse(h.prefs.get("extensions.mailcards.savedUserPrefs"))[name];
  h.prefs.set(name, wert + 1);
  h.context.rememberUserPref(name);
  assert.equal(merk(), wert + 1);
  h.prefs.set(name, wert + 2);
  h.context.rememberUserPref(name);
  assert.equal(merk(), wert + 1);
  h.prefs.set("extensions.mailcards.savedUserPrefs", "{}");
  h.prefs.set(name, wert);
  h.context.rememberUserPref(name);
  assert.equal(merk(), null);
  h.prefs.set("extensions.mailcards.savedUserPrefs", "{}");
  h.context.rememberUserPref(name, true);
  assert.equal(merk(), wert);
});
