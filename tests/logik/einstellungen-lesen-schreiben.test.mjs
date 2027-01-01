// Einstellungen lesen und schreiben über die Experiment-API (getSettings, setSetting, getTranslations): die Seite der
// Einstellungen prüft einstellungen-speichern.test.mjs mit einer Attrappe dieser API
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const P = "extensions.mailcards.";

function api(opt = {}) {
  const x = lade(opt);
  const S = x.context.Services;
  const gesperrt = new Set(opt.gesperrt);
  S.prefs.prefIsLocked = k => {
    if (opt.sperreFehler) {
      throw new Error("NS_ERROR_UNEXPECTED");
    }
    return gesperrt.has(k);
  };
  S.prefs.PREF_INVALID = 0;
  S.prefs.getPrefType = k => (k == "mail.dark-reader.enabled" && opt.darkReader ? 128 : 0);
  S.xulStore.hasValue = () => false;
  S.wm.getMostRecentWindow = () => null;
  S.io.newURI = t => {
    const u = new URL(t);
    return { scheme: u.protocol.slice(0, -1), host: u.hostname, spec: u.href };
  };
  const ctx = { extension: { rootURI: "root", version: "1", baseURL: "moz-extension://x/" } };
  const a = x.context.mailCards.prototype.getAPI.call(null, ctx).mailCards;
  return { ...x, a, innen: code => vm.runInContext(code, x.context) };
}

test("getSettings: leeres Profil liefert für jeden Schlüssel die Vorgabe, nichts gesperrt", async () => {
  const x = api();
  const out = await x.a.getSettings();
  for (const [key, [, , def]] of Object.entries(x.SETTINGS)) {
    assert.equal(out[key], def, key);
  }
  assert.equal(Object.keys(out.locked).length, 0);
  assert.equal(out.mac, true);
  assert.equal(out.german, false);
  assert.equal(x.prefs.size, 0, "Lesen schreibt nichts ins Profil");
});

test("getSettings: gespeicherte Werte je Typ, gesperrte Schlüssel, System, Sprache und Voraussetzung", async () => {
  const x = api({
    os: "WINNT", locale: "de-AT", darkReader: true, gesperrt: [`${P}undoSend`],
    prefs: { [`${P}undoSend`]: 30, [`${P}contactPhotos`]: false, [`${P}discardTo`]: "trash" },
  });
  const out = await x.a.getSettings();
  assert.deepEqual([out.undoSend, out.contactPhotos, out.discardTo], [30, false, "trash"]);
  assert.deepEqual(Object.keys(out.locked), ["undoSend"]);
  assert.deepEqual([out.mac, out.german, out.darkReader], [false, true, true]);
  assert.equal((await api().a.getSettings()).darkReader, false);
});

test("getSettings: ist die Sperre nicht lesbar, gilt alles als frei", async () => {
  const out = await api({ sperreFehler: true }).a.getSettings();
  assert.equal(Object.keys(out.locked).length, 0);
});

test("setSetting: Schalter speichern nur Abweichungen; die Vorgabe und null räumen den Wert aus dem Profil", async () => {
  const x = api();
  assert.equal(await x.a.setSetting("contactPhotos", false), false);
  assert.equal(x.prefs.get(`${P}contactPhotos`), false);
  assert.equal(await x.a.setSetting("contactPhotos", true), true);
  assert.equal(x.prefs.has(`${P}contactPhotos`), false);
  await x.a.setSetting("debug", 1);
  assert.equal(x.prefs.get(`${P}debug`), true, "als Ja/Nein gespeichert");
  assert.equal(await x.a.setSetting("debug", null), false);
  assert.equal(x.prefs.has(`${P}debug`), false);
});

test("setSetting: Zeitzone wird auch als „aus“ ausdrücklich gespeichert (sonst gälte Thunderbirds altes Häkchen)", async () => {
  const x = api();
  assert.equal(await x.a.setSetting("timezoneSupport", false), false);
  const pref = x.SETTINGS.timezoneSupport[0];
  assert.equal(x.prefs.get(pref), false);
  await x.a.setSetting("timezoneSupport", null);
  assert.equal(x.prefs.get(pref), false);
});

test("setSetting: Senden rückgängig nur mit den angebotenen Sekunden, auch als Text; sonst bleibt der alte Wert", async () => {
  const x = api();
  assert.equal(await x.a.setSetting("undoSend", "20"), 20);
  for (const wert of [5, -10, "abc", NaN, Infinity]) {
    await assert.rejects(x.a.setSetting("undoSend", wert), String(wert));
  }
  assert.equal(x.prefs.get(`${P}undoSend`), 20);
  assert.equal(await x.a.setSetting("undoSend", 0), 0);
  assert.equal(x.prefs.get(`${P}undoSend`), 0, "„aus“ ist nicht die Vorgabe");
  assert.equal(await x.a.setSetting("undoSend", 10), 10);
  assert.equal(x.prefs.has(`${P}undoSend`), false);
});

test("setSetting: Auswahlen nehmen nur bekannte Werte", async () => {
  const x = api();
  await assert.rejects(x.a.setSetting("discardTo", "nirgends"), /not a choice/);
  await assert.rejects(x.a.setSetting("fifthSpace", "mail"), /not a choice/);
  assert.equal(x.prefs.size, 0);
  assert.equal(await x.a.setSetting("discardTo", "trash"), "trash");
  assert.equal(await x.a.setSetting("discardTo", null), "archive");
  assert.equal(await x.a.setSetting("fifthSpace", "web"), "web");
});

test("setSetting: Adresse des fünften Bereichs mit https ergänzt; andere Protokolle und Namen ohne Punkt abgelehnt", async () => {
  const x = api();
  const pref = x.SETTINGS.fifthSpaceUrl[0];
  assert.equal(await x.a.setSetting("fifthSpaceUrl", " example.com/a "), "https://example.com/a");
  for (const wert of ["javascript:alert(1)", "file:///etc/hosts", "chrome://messenger/content/", "intranet", "https://"]) {
    await assert.rejects(x.a.setSetting("fifthSpaceUrl", wert), /not a web address/, wert);
  }
  assert.equal(x.prefs.get(pref), "https://example.com/a");
  assert.equal(await x.a.setSetting("fifthSpaceUrl", "  "), "");
  assert.equal(x.prefs.has(pref), false);
});

test("setSetting: Text höchstens 10000 Zeichen; unbekannter Schlüssel wirft und schreibt nichts", async () => {
  const x = api();
  assert.equal((await x.a.setSetting("emojiCustom", "a".repeat(10001))).length, 10000);
  const vorher = [...x.prefs.keys()];
  await assert.rejects(x.a.setSetting("network.proxy.type", 1), /unknown setting/);
  assert.deepEqual([...x.prefs.keys()], vorher);
});

test("setSetting: eine gesperrte Vorgabe kommt unverändert zurück", async () => {
  const x = api({ prefs: { [`${P}contactPhotos`]: true } });
  x.context.Services.prefs.setBoolPref = () => {}; // gesperrt: der Nutzerwert wirkt nicht
  assert.equal(await x.a.setSetting("contactPhotos", false), true);
});

test("setSetting: Wetter fragt gleich neu ab, die Offline-Kopie wird nur beim Einschalten angelegt", async () => {
  const x = api();
  const rufe = [];
  x.Weather.refresh = async sofort => rufe.push(["wetter", sofort]);
  x.context.enableCalendarOffline = () => rufe.push(["offline"]);
  await x.a.setSetting("weather", true);
  await x.a.setSetting("weatherPlace", "Wien");
  await x.a.setSetting("calendarOffline", true);
  await x.a.setSetting("calendarOffline", false);
  await x.a.setSetting("debug", true);
  assert.deepEqual(rufe, [["wetter", true], ["wetter", true], ["offline"]]);
});

test("setSetting: „Reset“ stellt die Reihenfolge der Bereiche zurück, ohne Zustimmung nicht", async () => {
  const x = api();
  const pref = x.innen("SPACES_ORDER_PREF");
  x.prefs.set(pref, "calendar,mail");
  await x.a.setSetting("spacesOrderReset", false);
  assert.equal(x.prefs.has(pref), true);
  await x.a.setSetting("spacesOrderReset", true);
  assert.equal(x.prefs.has(pref), false);
});

test("Sprache der Oberfläche: nach dem Anfang des Kürzels, ohne Übersetzung Englisch", async () => {
  for (const [locale, lang] of [["de-AT", "de"], ["fr", "fr"], ["pl-PL", "en"], ["en-GB", "en"]]) {
    const out = await api({ locale }).a.getTranslations();
    assert.equal(out.lang, lang, locale);
    assert.equal(Object.keys(out.table).length > 100, lang != "en", locale);
  }
});

test("regionLocale: Region des Systems vor der Sprache von Thunderbird, ohne Region die Sprache", () => {
  const x = api({ locale: "en-US" });
  const L = x.context.Services.locale;
  L.regionalPrefsLocales = ["de-AT", "en-US"];
  assert.equal(x.innen("regionLocale()"), "de-AT");
  L.regionalPrefsLocales = [];
  assert.equal(x.innen("regionLocale()"), "en-US");
});
