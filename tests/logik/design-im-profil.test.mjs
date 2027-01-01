// Design für den Start ohne Aufblitzen in die userChrome.css des Profils schreiben und wieder entfernen (EarlyTheme);
// Prüfsumme, Kopfzeile und Stilllegen prüft designkopie.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const AN = "extensions.mailcards.earlyTheme";
const GESETZT = "extensions.mailcards.earlyThemeSetLegacy";
const LEGACY = "toolkit.legacyUserProfileCustomizations.stylesheets";

function profil({ text = null, prefs = {}, version = "3.0.0" } = {}) {
  const x = lade({ prefs });
  const E = x.EarlyTheme;
  x.context.extensionVersion = version;
  x.context.log = (...t) => x.zeilen.push(t);
  x.zeilen = [];
  const platte = { text, geschrieben: 0, ordner: [] };
  E.file = () => ({ path: "p/chrome/userChrome.css", parent: { path: "p/chrome" } });
  E.css = () => "#neu {}";
  x.context.IOUtils = {
    exists: async () => platte.text !== null,
    readUTF8: async () => platte.text,
    makeDirectory: async (p, o) => platte.ordner.push([p, o.ignoreExisting]),
    writeUTF8: async (p, t) => {
      platte.text = t;
      platte.geschrieben++;
    },
    remove: async () => (platte.text = null),
  };
  return Object.assign(x, { E, platte });
}

test("Design im Profil: einschalten schreibt Kopfzeile und Design, schaltet Thunderbirds Einstellung ein und merkt das", async () => {
  const x = profil({ prefs: { [AN]: true } });
  await x.E.sync();
  assert.ok(x.platte.text.startsWith(`${x.E.HEAD}3.0.0 Stand ${x.E.hash("#neu {}")} `));
  assert.ok(x.platte.text.endsWith("*/\n#neu {}"));
  assert.equal(x.E.current(x.platte.text), true);
  assert.deepEqual(x.platte.ordner, [["p/chrome", true]]);
  assert.deepEqual([x.prefs.get(LEGACY), x.prefs.get(GESETZT)], [true, true]);
});

test("Design im Profil: aktuelle Kopie wird nicht neu geschrieben, eine andere Version oder ein anderes Design schon", async () => {
  const x = profil({ prefs: { [AN]: true } });
  await x.E.sync();
  await x.E.sync();
  assert.equal(x.platte.geschrieben, 1);
  x.E.css = () => "#anders {}";
  await x.E.sync();
  assert.equal(x.platte.geschrieben, 2);
  x.context.extensionVersion = "3.0.1";
  await x.E.sync();
  assert.equal(x.platte.geschrieben, 3);
  assert.equal(x.E.versionOf(x.platte.text), "3.0.1");
});

test("Design im Profil: aktuelle Kopie, aber Thunderbirds Einstellung aus – sie wird wieder eingeschaltet", async () => {
  const x = profil({ prefs: { [AN]: true } });
  await x.E.sync();
  x.prefs.delete(LEGACY);
  await x.E.sync();
  assert.equal(x.platte.geschrieben, 1);
  assert.equal(x.prefs.get(LEGACY), true);
});

test("Design im Profil: eine eigene userChrome.css des Nutzers bleibt beim Ein- und Ausschalten unberührt", async () => {
  const x = profil({ text: "/* meine */ #a {}", prefs: { [AN]: true } });
  await x.E.sync();
  assert.equal(await x.E.write(), false);
  assert.deepEqual([x.platte.text, x.prefs.has(LEGACY)], ["/* meine */ #a {}", false]);
  x.prefs.set(AN, false);
  await x.E.sync();
  assert.equal(x.platte.text, "/* meine */ #a {}");
});

test("Design im Profil: ausschalten löscht die Kopie und nimmt nur die selbst gesetzte Einstellung zurück", async () => {
  const x = profil({ prefs: { [AN]: true } });
  await x.E.sync();
  x.prefs.set(AN, false);
  await x.E.sync();
  assert.equal(x.platte.text, null);
  assert.deepEqual([x.prefs.has(LEGACY), x.prefs.has(GESETZT)], [false, false]);
  // hatte der Nutzer sie schon an, bleibt sie an
  const y = profil({ prefs: { [AN]: true, [LEGACY]: true } });
  await y.E.sync();
  assert.equal(y.prefs.has(GESETZT), false);
  y.prefs.set(AN, false);
  await y.E.sync();
  assert.equal(y.prefs.get(LEGACY), true);
});

test("Design im Profil: Design ganz abgeschaltet (Fehlerbehebung) entfernt die Kopie auch bei eingeschalteter Option", async () => {
  const x = profil({ prefs: { [AN]: true } });
  await x.E.sync();
  x.prefs.set("extensions.mailcards.bundledTheme", false);
  await x.E.sync();
  assert.equal(x.platte.text, null);
  assert.equal(x.prefs.has(LEGACY), false);
});

test("Design im Profil: gelesen wird nur der Anfang der Datei, ohne Datei null", async () => {
  const x = profil({ text: "x".repeat(5000) });
  assert.equal((await x.E.head()).length, 4096);
  x.platte.text = null;
  assert.equal(await x.E.head(), null);
});

test("Design im Profil: ist der Ordner nicht beschreibbar, steht es im Protokoll; die Einstellung bleibt aus", async () => {
  const x = profil({ prefs: { [AN]: true } });
  x.context.IOUtils.writeUTF8 = async () => {
    throw new Error("NotAllowedError");
  };
  await x.E.sync();
  assert.equal(x.zeilen[0][0], "early theme error");
  assert.equal(x.prefs.has(LEGACY), false);
});

bekannterFehler("Design im Profil: schnell ein- und wieder ausgeschaltet – das noch laufende Schreiben legt die Kopie nach dem Entfernen an", async () => {
  const x = profil({ prefs: { [AN]: true } });
  const ein = x.E.sync();
  x.prefs.set(AN, false);
  await Promise.all([ein, x.E.sync()]);
  assert.equal(x.platte.text, null);
  assert.equal(x.prefs.has(LEGACY), false);
});

test("Design: gilt für Thunderbirds Seiten und Inhalts-Tabs, nicht für Hintergrundseiten, Mails und Websites", () => {
  const { ThemeSheet } = lade();
  const gilt = url => ThemeSheet.wanted({ documentURI: url });
  for (const url of ["chrome://messenger/content/messenger.xhtml", "about:3pane", "about:message", "about:addressbook", "about:preferences#privacy", "about:addons"]) {
    assert.equal(gilt(url), true, url);
  }
  for (const url of ["chrome://extensions/content/dummy.xhtml", "about:blank", "https://example.com/", "moz-extension://x/options.html", "imap://u@host/INBOX", ""]) {
    assert.equal(gilt(url), false, url || "leer");
  }
  assert.equal(ThemeSheet.wanted(null), false);
});
