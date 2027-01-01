// Danke-Erinnerung, Wetter, Bereiche-Menü, fünfter Bereich und Update-Punkt (extension/api/bereiche.js), Methoden ohne
// eigene Prüfung bisher; nur mit erfundenen Daten
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const n = x => JSON.parse(JSON.stringify(x));
const STATE = "extensions.mailcards.weatherState";
const WEATHER = "extensions.mailcards.weather";

test("Danke: ein Klick zählt je Tag nur einmal", () => {
  const h = lade();
  const { Thanks } = h;
  assert.equal(Thanks.days(), 0);
  Thanks.ack();
  Thanks.ack();
  assert.equal(Thanks.count(), 1);
  h.prefs.set("extensions.mailcards.thanks.ackDay", "2000-01-01");
  Thanks.ack();
  assert.equal(Thanks.count(), 2);
});

test("Wetter: unlesbarer oder leerer gespeicherter Zustand ist leer, gemerkte Orte nur vollständig und höchstens fünf", () => {
  const h = lade();
  const { Weather } = h;
  for (const roh of ["{", "null", "{}"]) {
    h.prefs.set(STATE, roh);
    assert.deepEqual(n(Weather.state()), {});
    assert.equal(Weather.recent().length, 0);
  }
  const ort = i => ({ label: `Ort ${i}`, lat: i, lon: i });
  Weather.save({ recent: [ort(1), { label: "ohne Koordinaten" }, { lat: 1, lon: 2 }, null, ...[2, 3, 4, 5, 6].map(ort)] });
  assert.deepEqual(n(Weather.recent().map(p => p.label)), ["Ort 1", "Ort 2", "Ort 3", "Ort 4", "Ort 5"]);
});

test("Wetter: Zeile unter „Place“ je Zustand, ausgeschaltet leer", () => {
  const h = lade({ prefs: { [STATE]: "{}" } });
  const { Weather } = h;
  const bei = st => (Weather.save(st), Weather.status());
  assert.deepEqual(n(bei({ status: "ok", kind: "rain" })), { tone: "", text: "" });
  h.prefs.set(WEATHER, true);
  assert.equal(bei({}).text, "Locating…");
  const ok = bei({ status: "ok", kind: "rain", temp: 4.6, place: "Testdorf", tz: "Europe/Vienna" });
  assert.deepEqual(n([ok.tone, ok.text, ok.tip, ok.short]), ["ok", "Testdorf · 5 °C, Rain", "5 °C, Rain", "5°"]);
  assert.equal(bei({ status: "ok", kind: "fog" }).text, "Current Location · Fog");
  assert.equal(bei({ status: "denied" }).text, "Location access is off.");
  assert.equal(bei({ status: "unavailable" }).tone, "warn");
  assert.equal(bei({ status: "notfound" }).text, "City not found");
});

test("Wetter: Standort liefert Koordinaten, sonst „abgelehnt“ oder „nicht verfügbar“", async () => {
  const h = lade();
  h.context.Cc = {};
  const win = antwort => ({ navigator: { geolocation: { getCurrentPosition: antwort } } });
  const { Weather } = h;
  assert.deepEqual(n(await Weather.locate(win(ja => ja({ coords: { latitude: 1.5, longitude: 2.5 } })))), { lat: 1.5, lon: 2.5 });
  assert.deepEqual(n(await Weather.locate(win((ja, nein) => nein({ code: 1 })))), { error: "denied" });
  assert.deepEqual(n(await Weather.locate(win((ja, nein) => nein({ code: 2 })))), { error: "unavailable" });
  assert.deepEqual(n(await Weather.locate(win(() => { throw new Error("x"); }))), { error: "unavailable" });
  assert.deepEqual(n(await Weather.locate({})), { error: "unavailable" });
});

test("Wetter: ein gewählter Ort wird gerundet, gemerkt und steht vorn; kein Ort ist ein Fehler", async () => {
  const h = lade();
  const { Weather } = h;
  let neu = 0;
  Weather.refresh = async force => force && neu++;
  await Weather.choose({ label: "Testdorf", lat: 48.20849, lon: 16.37208 });
  await Weather.choose({ label: "Probestadt", lat: 1, lon: 2 });
  await Weather.choose({ label: "Testdorf", lat: 48.2, lon: 16.4 });
  const st = Weather.state();
  assert.deepEqual(n([st.for, st.lat, st.lon, st.time]), ["Testdorf", 48.2, 16.4, 0]);
  assert.deepEqual(n(st.recent.map(p => p.label)), ["Testdorf", "Probestadt"]);
  assert.equal(st.recent[0].lat, 48.2);
  assert.equal(h.prefs.get("extensions.mailcards.weatherPlace"), "Testdorf");
  assert.equal(neu, 3);
  for (const falsch of [null, { label: "", lat: 1, lon: 2 }, { label: "x", lat: "a", lon: 2 }]) {
    await assert.rejects(Weather.choose(falsch), /not a place/);
  }
});

test("Fünfter Bereich: unbekannte Wahl gilt als Chat, fehlende Erweiterung als erste vorhandene, ohne eine als keiner", () => {
  const h = lade();
  const { FifthSpace: F } = h;
  assert.equal(F.mode(), "chat");
  h.prefs.set("extensions.mailcards.fifthSpace", "quatsch");
  assert.equal(F.mode(), "chat");
  h.prefs.set("extensions.mailcards.fifthSpace", "addon");
  const space = (name, extra = {}) => ({ name, isExtensionSpace: true, button: { title: name.toUpperCase() }, ...extra });
  const w = { gSpacesToolbar: { spaces: [space("eigen", { isExtensionSpace: false }), space("ohne", { button: null }), space("a"), space("b")] } };
  assert.deepEqual(n(F.addonSpaces(w).map(s => [s.name, s.title])), [["a", "A"], ["b", "B"]]);
  h.prefs.set("extensions.mailcards.fifthSpaceAddon", "b");
  assert.equal(F.target(w).title, "B");
  h.prefs.set("extensions.mailcards.fifthSpaceAddon", "weg");
  assert.equal(F.target(w).title, "A");
  assert.deepEqual(n(F.target({})), { mode: "none" });
  h.prefs.set("extensions.mailcards.fifthSpace", "none");
  assert.deepEqual(n(F.target(w)), { mode: "none" });
});

test("Fünfter Bereich: Webadresse bekommt https, nur http(s) mit Punkt im Rechnernamen, Titel ohne „www.“", () => {
  const h = lade();
  const { FifthSpace: F } = h;
  h.context.Services.io.newURI = t => {
    const u = new URL(t);
    return { scheme: u.protocol.slice(0, -1), host: u.hostname, spec: u.href };
  };
  assert.equal(F.normalizeURL("  www.example.invalid "), "https://www.example.invalid/");
  assert.equal(F.normalizeURL("http://example.invalid/a"), "http://example.invalid/a");
  assert.equal(F.normalizeURL(""), "");
  for (const falsch of ["ftp://example.invalid", "file:///etc/passwd", "localhost", "https://"]) {
    assert.equal(F.normalizeURL(falsch), null, falsch);
  }
  h.prefs.set("extensions.mailcards.fifthSpace", "web");
  assert.deepEqual(n(F.target({})), { mode: "none" });
  h.prefs.set("extensions.mailcards.fifthSpaceUrl", "www.example.invalid");
  assert.equal(F.target({}).title, "example.invalid");
});

// Menü mit Kindern; insertBefore wie im Dokument
function menue(ids) {
  const parent = { children: [], insertBefore(item, anchor) {
    const i = this.children.indexOf(item);
    if (i >= 0) {
      this.children.splice(i, 1);
    }
    this.children.splice(anchor ? this.children.indexOf(anchor) : this.children.length, 0, item);
  } };
  parent.children = ids.map(id => ({ id, parentNode: parent, hidden: false, style: { removeProperty() { this.weg = true; } } }));
  const attrs = new Set(["mc-spaces-order"]);
  const d = { getElementById: id => parent.children.find(c => c.id == id) || null,
    documentElement: { removeAttribute: a => attrs.delete(a) } };
  return { d, parent, attrs, namen: () => parent.children.map(c => c.id) };
}

test("Bereiche-Menü: Einträge in neuer Folge, fremde bleiben dahinter, der Trenner nur vor Einstellungen am Ende", () => {
  const { SpacesOrder: S } = lade();
  const [a, b, c] = ["mailButton", "calendarButton", "settingsButton"].map(id => S.MENU[id]);
  assert.ok(a && b && c);
  const m = menue([a, b, "spacesPopupSettingsSeparator", c, "fremd"]);
  const sep = () => m.d.getElementById("spacesPopupSettingsSeparator");
  S.sortMenu(m.d, ["calendarButton", "mailButton", "settingsButton"]);
  assert.deepEqual(m.namen(), [b, a, "spacesPopupSettingsSeparator", c, "fremd"]);
  assert.equal(sep().hidden, false);
  S.sortMenu(m.d, ["settingsButton", "mailButton", "calendarButton"]);
  assert.equal(sep().hidden, true);
  assert.deepEqual(m.namen().filter(x => x != "spacesPopupSettingsSeparator"), [c, a, b, "fremd"]);
});

test("Bereiche-Menü: Zurücksetzen stellt die Grundfolge her und nimmt das Merkmal weg", () => {
  const { SpacesOrder: S } = lade();
  const ids = [...S.IDS];
  const m = menue([...ids].reverse().map(id => S.MENU[id]));
  S.reset({ document: m.d });
  assert.deepEqual(m.namen(), ids.map(id => S.MENU[id]));
  assert.equal(m.attrs.size, 0);
  S.reset({ document: {} });
});

test("Update-Punkt: Kachel nennt die neue Fassung und bekommt danach ihren alten Hinweis zurück", () => {
  const { UpdateNote: U } = lade();
  const attrs = new Map([["title", "Settings"]]);
  const cat = new Set();
  const btn = { dataset: {}, getAttribute: k => attrs.get(k) ?? null, setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: k => attrs.delete(k), toggleAttribute: (k, on) => (on ? attrs.set(k, "") : attrs.delete(k)) };
  const tab = { browser: { contentDocument: { getElementById: () => ({ toggleAttribute: (k, on) => (on ? cat.add(k) : cat.delete(k)) }) } } };
  const w = { document: { getElementById: id => (id == "settingsButton" ? btn : { tabInfo: [tab, {}] }) } };
  U.pending = { version: "9.9.9" };
  U.mark(w);
  U.mark(w);
  assert.equal(attrs.get("title"), "halo.spaces 9.9.9 is available");
  assert.deepEqual([attrs.has("mc-update"), cat.has("mc-update")], [true, true]);
  U.pending = null;
  U.mark(w);
  assert.deepEqual([attrs.get("title"), attrs.has("mc-update"), cat.size, btn.dataset.mcTitle], ["Settings", false, 0, undefined]);
});

test("Update „Install Now“: Zurückgestelltes wird fortgesetzt, sonst gesucht; ohne Add-on oder Update nein", async () => {
  const h = lade();
  const { UpdateNote: U } = h;
  const id = "mail-cards@sebastian.local";
  let installs = [], addon = null, fort = 0, geladen = 0;
  h.context.ChromeUtils.importESModule = () => ({ AddonManager: {
    STATE_POSTPONED: 9, UPDATE_WHEN_USER_REQUESTED: 1,
    getAllInstalls: async () => installs, getAddonByID: async () => addon,
  } });
  assert.equal(await U.installNow(), false);
  addon = { findUpdates: l => l.onNoUpdateAvailable() };
  assert.equal(await U.installNow(), false);
  addon = { findUpdates: l => l.onUpdateAvailable(addon, { addListener() {}, install: () => geladen++ }) };
  assert.equal(await U.installNow(), true);
  assert.equal(geladen, 1);
  installs = [{ existingAddon: { id: "anderes" }, state: 9 }, { addon: { id }, state: 9, continuePostponedInstall: () => fort++ }];
  assert.equal(await U.installNow(), true);
  assert.deepEqual([fort, geladen], [1, 1]);
});
