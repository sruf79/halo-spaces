// Senden im Hintergrund und ohne Fortschrittsfenster nur als Vorgabe (Board uxu4Y, director 27.12.2026): kein
// Nutzerwert im Profil, nach einem Start ohne halo.spaces gilt Thunderbirds Vorgabe; wer selbst etwas gesetzt hat,
// behält es; alte Nutzerwerte von halo.spaces (Merker …Saved) verschwinden einmalig
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const P = "mailnews.show_send_progress", PS = "extensions.mailcards.sendProgressSaved";
const B = "mailnews.sendInBackground", BS = "extensions.mailcards.sendBackgroundSaved";

// Profil mit Nutzerwerten und Vorgabezweig (Thunderbird: Fortschritt an, Hintergrund aus)
function profil(user = {}) {
  const nutzer = new Map(Object.entries(user));
  const vorgabe = new Map([[P, true], [B, false]]);
  const prefs = {
    prefHasUserValue: k => nutzer.has(k),
    getBoolPref: (k, d) => (nutzer.has(k) ? nutzer.get(k) : vorgabe.has(k) ? vorgabe.get(k) : d),
    setBoolPref: (k, v) => nutzer.set(k, v),
    clearUserPref: k => nutzer.delete(k),
  };
  const defaults = {
    getBoolPref: (k, d) => (vorgabe.has(k) ? vorgabe.get(k) : d),
    setBoolPref: (k, v) => vorgabe.set(k, v),
  };
  return { nutzer, prefs, defaults };
}

test("Senden: mit halo.spaces wirksam ohne Nutzerwert, danach wieder Thunderbirds Vorgabe", () => {
  const { applySendDefaults } = lade();
  const p = profil();
  const zurueck = applySendDefaults(p.prefs, p.defaults);
  assert.equal(p.prefs.getBoolPref(P), false);
  assert.equal(p.prefs.getBoolPref(B), true);
  assert.equal(p.nutzer.size, 0, "kein Nutzerwert im Profil");
  zurueck();
  assert.equal(p.prefs.getBoolPref(P), true);
  assert.equal(p.prefs.getBoolPref(B), false);
});

test("Senden: ein selbst gesetzter Wert hat Vorrang und bleibt", () => {
  const { applySendDefaults } = lade();
  const p = profil({ [P]: true, [B]: false });
  const zurueck = applySendDefaults(p.prefs, p.defaults);
  assert.equal(p.prefs.getBoolPref(P), true);
  assert.equal(p.prefs.getBoolPref(B), false);
  zurueck();
  assert.deepEqual([...p.nutzer], [[P, true], [B, false]]);
});

test("Senden: alte Nutzerwerte von halo.spaces (Merker vorhanden) verschwinden einmalig", () => {
  const { applySendDefaults } = lade();
  const p = profil({ [P]: false, [PS]: true, [B]: true, [BS]: false });
  applySendDefaults(p.prefs, p.defaults);
  assert.equal(p.nutzer.size, 0, "Nutzerwerte und Merker weg");
  assert.equal(p.prefs.getBoolPref(P), false, "als Vorgabe weiter wirksam");
  assert.equal(p.prefs.getBoolPref(B), true);
});

test("Senden: mit Merker kommt ein eigener Wert von vor halo.spaces zurück, eine spätere eigene Wahl bleibt", () => {
  const { applySendDefaults } = lade();
  // vorher selbst „Fortschritt aus“ (gemerkt false); Hintergrund während halo.spaces selbst wieder ausgeschaltet
  const p = profil({ [P]: false, [PS]: false, [B]: false, [BS]: false });
  applySendDefaults(p.prefs, p.defaults);
  assert.deepEqual([...p.nutzer].sort(), [[B, false], [P, false]]);
});

test("Senden: ohne Merker bleibt ein gleicher Nutzerwert (nicht nachweislich von halo.spaces)", () => {
  const { applySendDefaults } = lade();
  const p = profil({ [B]: true });
  applySendDefaults(p.prefs, p.defaults);
  assert.deepEqual([...p.nutzer], [[B, true]]);
});
