// Einstellungen speichern und lesen über die Erweiterung (setSetting, getSettings, extension/api/implementation.js): Standard
// löscht den Wert, Ungültiges ändert nichts, Gesperrtes bleibt; jede Zeile der Seite (options/sections.js) lässt sich speichern
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const P = "extensions.mailcards.";
const sections = vm.runInNewContext(`${readFileSync(new URL("../../extension/options/sections.js", import.meta.url), "utf8")}\nSECTIONS;`);
const zeilen = sections(s => s, true).flatMap(([, rows]) => rows);

function starte({ prefs = {}, gesperrt = [], bereiche = [] } = {}) {
  const h = lade({ prefs });
  const { context } = h;
  const S = context.Services;
  S.prefs.prefIsLocked = k => gesperrt.includes(k);
  for (const name of ["setBoolPref", "setIntPref", "setStringPref", "clearUserPref"]) {
    const alt = S.prefs[name];
    S.prefs[name] = (k, v) => gesperrt.includes(k) || alt(k, v); // Thunderbird liefert bei Gesperrtem weiter die Vorgabe
  }
  S.io.newURI = text => {
    const u = new URL(text);
    return { scheme: u.protocol.slice(0, -1), host: u.hostname, spec: u.href };
  };
  S.xulStore.hasValue = () => false;
  S.wm.getMostRecentWindow = () => ({ gSpacesToolbar: { spaces: bereiche } });
  const wetter = [];
  vm.runInContext("Weather", context).refresh = async an => wetter.push(an);
  const { mailCards: api } = context.mailCards.prototype.getAPI.call({}, { extension: {} });
  return { ...h, api, wetter };
}

test("Speichern: eine Abweichung steht im Profil und kommt zurück, der Standard und null löschen sie", async () => {
  const { SETTINGS } = lade();
  for (const [key, [pref, type, def]] of Object.entries(SETTINGS)) {
    if (["timezoneSupport", "fifthSpaceUrl"].includes(key)) {
      continue; // eigene Regeln, unten
    }
    const anders = type == "bool" ? !def : { undoSend: 30, discardTo: "trash", fifthSpace: "none" }[key] ?? "Text";
    const s = starte();
    assert.equal(await s.api.setSetting(key, anders), anders, key);
    assert.equal(s.prefs.get(pref), anders, key);
    assert.equal(await s.api.setSetting(key, def), def, key);
    assert.equal(s.prefs.has(pref), false, `${key}: Standard steht nicht im Profil`);
    if (key == "fifthSpace") {
      continue; // nimmt nur die vier genannten Werte
    }
    await s.api.setSetting(key, anders);
    assert.equal(await s.api.setSetting(key, null), def, key);
    assert.equal(s.prefs.has(pref), false, `${key}: null setzt zurück`);
  }
});

test("Speichern: unbekannte Schlüssel und ungültige Werte scheitern, der bisherige Wert bleibt", async () => {
  const s = starte({ prefs: { [`${P}undoSend`]: 20, [`${P}fifthSpace`]: "web", [`${P}discardTo`]: "trash", [`${P}fifthSpaceUrl`]: "https://a.example/" } });
  const vorher = JSON.stringify([...s.prefs]);
  for (const [key, wert] of [["gibtEsNicht", true], ["undoSend", 15], ["undoSend", "viel"], ["fifthSpace", "mail"], ["discardTo", "spam"],
    ["fifthSpaceUrl", "javascript:alert(1)"], ["fifthSpaceUrl", "ohnepunkt"], ["fifthSpaceUrl", "http://"]]) {
    await assert.rejects(s.api.setSetting(key, wert), `${key} = ${wert}`);
  }
  assert.equal(JSON.stringify([...s.prefs]), vorher);
});

test("Speichern: Adresse des fünften Platzes bekommt https://, leer löscht sie", async () => {
  const s = starte();
  assert.equal(await s.api.setSetting("fifthSpaceUrl", " app.example.org/x "), "https://app.example.org/x");
  assert.equal(await s.api.setSetting("fifthSpaceUrl", "http://b.example.org"), "http://b.example.org/");
  assert.equal(await s.api.setSetting("fifthSpaceUrl", ""), "");
  assert.equal(s.prefs.has(`${P}fifthSpaceUrl`), false);
});

test("Zeitzone: „aus“ wird ausdrücklich gespeichert, sonst gälte wieder Thunderbirds altes Häkchen", async () => {
  const s = starte();
  Object.assign(s.context.Services.xulStore, { hasValue: () => true, getValue: () => "" });
  assert.equal((await s.api.getSettings()).timezoneSupport, true);
  assert.equal(await s.api.setSetting("timezoneSupport", false), false);
  assert.equal(s.prefs.get(`${P}timezoneSupport`), false);
  assert.equal((await s.api.getSettings()).timezoneSupport, false);
});

test("Gesperrt: getSettings meldet es, setSetting liefert den geltenden statt des gewünschten Werts", async () => {
  const s = starte({ prefs: { [`${P}weather`]: true }, gesperrt: [`${P}weather`] });
  assert.deepEqual(Object.keys((await s.api.getSettings()).locked), ["weather"]);
  assert.equal(await s.api.setSetting("weather", false), true);
  assert.equal((await s.api.getSettings()).weather, true);
});

test("Gesperrt: lässt sich die Sperre nicht lesen, bleibt die Seite vollständig", async () => {
  const s = starte();
  s.context.Services.prefs.prefIsLocked = () => { throw new Error("NS_ERROR_UNEXPECTED"); };
  const out = await s.api.getSettings();
  assert.equal(Object.keys(out.locked).length, 0);
  for (const key of Object.keys(s.SETTINGS)) {
    assert.ok(key in out, key);
  }
});

test("Wetter: Schalter und Ort holen das Wetter gleich neu, andere Einstellungen nicht", async () => {
  const s = starte();
  await s.api.setSetting("weather", true);
  await s.api.setSetting("weatherPlace", "Wien");
  await s.api.setSetting("unreadTint", true);
  assert.deepEqual(s.wetter, [true, true]);
});

test("Reihenfolge der Bereiche: „Reset“ löscht sie, ohne Auftrag bleibt sie", async () => {
  const pref = vm.runInContext("SPACES_ORDER_PREF", lade().context);
  const s = starte({ prefs: { [pref]: "calendarButton,mailButton" } });
  await s.api.setSetting("spacesOrderReset", false);
  assert.equal(s.prefs.has(pref), true);
  assert.equal(await s.api.setSetting("spacesOrderReset", true), false);
  assert.equal(s.prefs.has(pref), false);
});

test("Fünfter Platz: zur Wahl stehen nur Bereiche fremder Erweiterungen, mit ihrem Titel", async () => {
  const s = starte({ bereiche: [{ name: "mail", button: {} }, { name: "a_x", isExtensionSpace: true, button: { title: "Notizen" } },
    { name: "b_y", isExtensionSpace: true, button: { title: "" } }, { name: "c_z", isExtensionSpace: true }] });
  const { fifthSpaceAddons } = await s.api.getSettings();
  assert.equal(JSON.stringify(fifthSpaceAddons), JSON.stringify([{ value: "a_x", label: "Notizen" }, { value: "b_y", label: "b_y" }]));
});

test("Seite: jede Zeile hat eine Einstellung dahinter, jede angebotene Auswahl lässt sich speichern", async () => {
  const s = starte();
  const stand = await s.api.getSettings();
  for (const row of zeilen.filter(r => r.type != "action")) {
    assert.ok(row.key in s.SETTINGS, row.key);
    for (const wert of row.options || []) {
      assert.equal(await s.api.setSetting(row.key, wert), wert, `${row.key} = ${wert}`);
    }
    if (row.choices) {
      assert.ok(Array.isArray(stand[row.choices]), row.choices);
    }
    if (row.needs) {
      assert.ok(row.needs in stand, row.needs);
    }
  }
  const aufSeite = new Set(zeilen.map(r => r.key));
  assert.equal(aufSeite.size, zeilen.length, "kein Schlüssel doppelt");
  assert.deepEqual(Object.keys(s.SETTINGS).filter(k => !aufSeite.has(k)), ["composeFormatBar", "discardTo"], "nur diese stehen nicht auf der Seite");
});

test("Speichern: gibt eine Richtlinie eine andere, nicht gesperrte Vorgabe, lässt sich der Standard von halo.spaces trotzdem wählen", async () => {
  const s = starte();
  const p = s.context.Services.prefs, lies = p.getBoolPref;
  p.getBoolPref = (k, def) => lies(k, k == `${P}contactPhotos` ? false : def); // Vorgabe „aus“, kein Nutzerwert
  assert.equal(await s.api.setSetting("contactPhotos", true), true);
  assert.equal(s.prefs.get(`${P}contactPhotos`), true);
  assert.equal(await s.api.setSetting("contactPhotos", null), false, "Zurücksetzen: Vorgabe der Richtlinie");
  assert.equal(s.prefs.has(`${P}contactPhotos`), false);
});

test("Speichern: gesperrte andere Vorgabe – der Standard landet nicht als wirkungsloser Wert im Profil", async () => {
  const s = starte({ gesperrt: [`${P}contactPhotos`] });
  const p = s.context.Services.prefs, lies = p.getBoolPref;
  let geschrieben = 0;
  p.getBoolPref = (k, def) => lies(k, k == `${P}contactPhotos` ? false : def);
  p.setBoolPref = () => geschrieben++;
  assert.equal(await s.api.setSetting("contactPhotos", true), false);
  assert.equal(geschrieben, 0);
});
