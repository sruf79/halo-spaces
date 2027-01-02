// Bereiche: Adresse und Wahl des fünften Bereichs, Reihenfolge im Bereiche-Menü, Ort des Wetters
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const eq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

// newURI wie Thunderbird: host wirft bei Adressen ohne Rechner
function fuenfter(prefs = {}) {
  const x = lade({ prefs });
  x.context.Services.io.newURI = t => {
    const u = new URL(t);
    return { scheme: u.protocol.slice(0, -1), spec: u.href, get host() {
      if (!u.hostname) {
        throw new Error("NS_ERROR_FAILURE");
      }
      return u.hostname;
    } };
  };
  return x.FifthSpace;
}

test("Fünfter Bereich: Adresse ohne Schema bekommt https, nur http(s) mit vollständigem Rechnernamen gilt", () => {
  const F = fuenfter();
  assert.equal(F.normalizeURL(" example.org/app "), "https://example.org/app");
  assert.equal(F.normalizeURL("http://example.org"), "http://example.org/");
  assert.equal(F.normalizeURL("HTTPS://Example.org/A"), "https://example.org/A");
  assert.equal(F.normalizeURL(""), "");
  assert.equal(F.normalizeURL(null), "");
  for (const t of ["javascript:alert(1)", "file:///etc/hosts", "about:config", "data:text/html,x", "wort", "https://"]) {
    assert.equal(F.normalizeURL(t), null, t);
  }
});

test("Fünfter Bereich: Adresse mit Port ohne Schema („nas.example.org:5001“) gilt als Webadresse", () => {
  assert.equal(fuenfter().normalizeURL("nas.example.org:5001"), "https://nas.example.org:5001/");
  assert.equal(fuenfter().normalizeURL("nas.example.org:5001/web?x=1"), "https://nas.example.org:5001/web?x=1");
  assert.equal(fuenfter().normalizeURL("mailto:5001@example.org"), null);
});

const MODUS = "extensions.mailcards.fifthSpace", ADDON = "extensions.mailcards.fifthSpaceAddon", ADRESSE = "extensions.mailcards.fifthSpaceUrl";
const bereich = (name, mehr = {}) => ({ name, isExtensionSpace: true, button: { title: `Titel ${name}` }, ...mehr });
const fenster = (...spaces) => ({ gSpacesToolbar: { spaces } });

test("Fünfter Bereich: gewählte Erweiterung, fehlt sie, die erste vorhandene; eigene Bereiche von Thunderbird zählen nicht", () => {
  const F = fuenfter({ [MODUS]: "addon", [ADDON]: "zwei" });
  const mail = { name: "mail", isExtensionSpace: false, button: {} };
  assert.equal(F.target(fenster(mail, bereich("eins"), bereich("zwei"))).title, "Titel zwei");
  assert.equal(F.target(fenster(mail, bereich("eins"), bereich("drei"))).title, "Titel eins");
  eq(F.target(fenster(mail, bereich("ohne Knopf", { button: null }))), { mode: "none" });
  eq(F.target(null), { mode: "none" });
  eq(F.addonSpaces(fenster(bereich("x", { button: { title: "" } }))).map(s => s.title), ["x"]);
});

test("Fünfter Bereich: Website mit Rechnernamen ohne „www.“ als Titel; ungültige Adresse wie „keiner“, unbekannte Wahl wie Chat", () => {
  eq(fuenfter({ [MODUS]: "web", [ADRESSE]: "www.example.org/a" }).target(null), { mode: "web", url: "https://www.example.org/a", title: "example.org" });
  eq(fuenfter({ [MODUS]: "web", [ADRESSE]: "wort" }).target(null), { mode: "none" });
  eq(fuenfter({ [MODUS]: "web" }).target(null), { mode: "none" });
  eq(fuenfter({ [MODUS]: "quatsch" }).target(null), { mode: "chat" });
  eq(fuenfter().target(null), { mode: "chat" });
});

// Bereiche-Menü: Einträge, Trennlinie vor den Einstellungen und ein fremder Eintrag am Ende
function menue(S) {
  const eltern = { children: [], insertBefore(e, vor) {
    this.children = this.children.filter(c => c != e);
    this.children.splice(vor ? this.children.indexOf(vor) : this.children.length, 0, e);
  } };
  const ids = S.IDS.map(id => S.MENU[id]);
  eltern.children = [...ids.slice(0, -1), "spacesPopupSettingsSeparator", ids.at(-1), "fremd"].map(id => ({ id, parentNode: eltern, hidden: false }));
  return { eltern, d: { getElementById: id => eltern.children.find(c => c.id == id) || null },
    folge: () => eltern.children.map(c => c.id.replace("spacesPopupButton", "")) };
}

test("Bereiche-Menü folgt der Leiste; die Trennlinie steht nur vor Einstellungen am Ende, Fremdes bleibt dahinter", () => {
  const { SpacesOrder: S } = lade();
  const { d, eltern, folge } = menue(S);
  const linie = () => eltern.children.find(c => c.id == "spacesPopupSettingsSeparator");
  S.sortMenu(d, ["calendarButton", "mailButton", "addressBookButton", "tasksButton", "chatButton", "settingsButton"]);
  assert.deepEqual(folge(), ["Calendar", "Mail", "AddressBook", "Tasks", "Chat", "spacesPopupSettingsSeparator", "Settings", "fremd"]);
  assert.equal(linie().hidden, false);
  S.sortMenu(d, ["settingsButton", "mailButton", "addressBookButton", "calendarButton", "tasksButton", "chatButton"]);
  assert.deepEqual(folge().filter(x => !/Separator/.test(x)), ["Settings", "Mail", "AddressBook", "Calendar", "Tasks", "Chat", "fremd"]);
  assert.equal(linie().hidden, true);
  // zurück zur Vorgabe
  S.sortMenu(d, S.IDS);
  assert.deepEqual(folge(), ["Mail", "AddressBook", "Calendar", "Tasks", "Chat", "spacesPopupSettingsSeparator", "Settings", "fremd"]);
  assert.equal(linie().hidden, false);
  // nur drei Bereiche im Menü
  eltern.children = eltern.children.filter(c => !/(AddressBook|Tasks|Chat)$/.test(c.id));
  S.sortMenu(d, ["calendarButton", "mailButton", "settingsButton"]);
  assert.deepEqual(folge(), ["Calendar", "Mail", "spacesPopupSettingsSeparator", "Settings", "fremd"]);
  assert.equal(linie().hidden, false);
  S.sortMenu(d, ["settingsButton", "mailButton", "calendarButton"]);
  assert.deepEqual(folge().filter(x => !/Separator/.test(x)), ["Settings", "Mail", "Calendar", "fremd"]);
  assert.equal(linie().hidden, true);
});

const ORT = "extensions.mailcards.weatherPlace", STAND = "extensions.mailcards.weatherState";

test("Wetter: gewählter Ort mit auf zwei Stellen gerundeten Koordinaten; fünf zuletzt gewählte ohne Doppelte, neuester zuerst", async () => {
  const { Weather, prefs } = lade();
  const abrufe = [];
  Weather.refresh = async force => abrufe.push(force);
  for (const label of ["A", "B", "C", "D", "E", "F", "C"]) {
    await Weather.choose({ label, lat: 48.20849, lon: 16.37208 });
  }
  const stand = JSON.parse(prefs.get(STAND));
  assert.deepEqual([stand.for, stand.place, stand.lat, stand.lon, stand.time], ["C", "C", 48.21, 16.37, 0]);
  assert.deepEqual(stand.recent.map(p => p.label), ["C", "F", "E", "D", "B"]);
  assert.equal(prefs.get(ORT), "C");
  assert.deepEqual(abrufe, Array(7).fill(true));
});

test("Wetter: kein Ort ohne Namen oder Koordinaten, der bisherige bleibt", async () => {
  const { Weather, prefs } = lade({ prefs: { [ORT]: "Wien" } });
  Weather.refresh = async () => assert.fail("kein Abruf");
  for (const ort of [null, { label: "", lat: 1, lon: 1 }, { label: "X", lat: "x", lon: 1 }, { label: "X", lat: 1 }]) {
    await assert.rejects(Weather.choose(ort), /not a place/);
  }
  assert.equal(prefs.get(ORT), "Wien");
});

test("Wetter: Ort aus dem Namen – Koordinaten und „Stadt, Land“, unbekannt ergibt null; der Name geht maskiert in die Adresse", async () => {
  const { Weather, context } = lade({ locale: "de-AT" });
  const adressen = [];
  let treffer = [{ name: "Wien", country: "Österreich", latitude: 48.2, longitude: 16.4 }];
  context.fetchWithTimeout = async (w, url) => (adressen.push(url), { ok: true, text: async () => JSON.stringify({ results: treffer }) });
  eq(await Weather.geocode({}, "Wien & Umgebung"), { lat: 48.2, lon: 16.4, place: "Wien, Österreich" });
  assert.match(adressen[0], /language=de&name=Wien%20%26%20Umgebung$/);
  treffer = [{ name: "Insel", latitude: 1, longitude: 2 }];
  assert.equal((await Weather.geocode({}, "Insel")).place, "Insel");
  treffer = undefined;
  assert.equal(await Weather.geocode({}, "xyz"), null);
});

test("Wetter: Ortung – Koordinaten, verweigert oder nicht verfügbar; ohne Dienst des Systems der des Fensters", async () => {
  const { Weather, context } = lade();
  const dienst = geo => (context.Cc = { "@mozilla.org/geolocation;1": { getService: () => geo } });
  dienst({ getCurrentPosition: ok => ok({ coords: { latitude: 1.5, longitude: 2.5 } }) });
  eq(await Weather.locateGecko(null), { lat: 1.5, lon: 2.5 });
  dienst({ getCurrentPosition: (ok, fehler) => fehler({ code: 1 }) });
  eq(await Weather.locateGecko(null), { error: "denied" });
  dienst({ getCurrentPosition: (ok, fehler) => fehler({ code: 2 }) });
  eq(await Weather.locateGecko(null), { error: "unavailable" });
  dienst({ getCurrentPosition() { throw new Error("aus"); } });
  eq(await Weather.locateGecko(null), { error: "unavailable" });
  context.Cc = {};
  eq(await Weather.locateGecko(null), { error: "unavailable" });
  eq(await Weather.locateGecko({ navigator: { geolocation: { getCurrentPosition: ok => ok({ coords: { latitude: 3, longitude: 4 } }) } } }), { lat: 3, lon: 4 });
});
