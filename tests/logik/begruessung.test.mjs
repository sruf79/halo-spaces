// Begrüßung nach der Erstinstallation (wireWelcomeWindow in extension/api/halofenster.js) auf der echten Seite
// extension/about/welcome.html: Texte, Blättern, Tastatur, Wetter mit Ortssuche, fünfter Bereich und Farben
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";
import { fenster } from "./minidom.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const HTML = readFileSync(new URL("../../extension/about/welcome.html", import.meta.url), "utf8");
const ruhe = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };
const spaeter = () => { let los; const p = new Promise(r => (los = r)); return { p, los: async v => { los(v); await ruhe(); } }; };

// die Seite aus der Datei (einfaches, sauber geschlossenes HTML)
function seite(doc) {
  const leer = new Set(["img", "input", "link", "meta"]);
  let ort = doc.body;
  const koerper = HTML.slice(HTML.indexOf("<body>") + 6, HTML.indexOf("</body>")).replace(/<!--[\s\S]*?-->/g, "");
  for (const [, zu, name, attrs, ende, text] of koerper.matchAll(/<(\/?)([\w-]+)((?:\s+[\w-]+(?:=(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|([^<]+)/g)) {
    if (text !== undefined) {
      text.trim() && ort.append(text);
    } else if (zu) {
      assert.equal(ort.localName, name);
      ort = ort.parentNode;
    } else {
      const e = doc.createElement(name);
      for (const [, k, v] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) e.setAttribute(k, v ?? "");
      Object.assign(e, { offsetTop: 0, offsetHeight: 0, clientHeight: 400, value: "" });
      ort.append(e);
      ende || leer.has(name) || (ort = e);
    }
  }
}

function begruessung(mehr = {}, { kopf = false, vorher = () => {} } = {}) {
  const h = lade();
  const { CardEnhancer } = h;
  const hw = fenster({ innerWidth: 400, innerHeight: 504, outerHeight: 504, screen: { availWidth: 1600, availHeight: 1000 },
    windowUtils: { loadSheetUsingURIString: url => (hw.blatt = url), AGENT_SHEET: 0 }, resizeBy: (...x) => (hw.groesser = x) });
  hw.close = () => (hw.closed = true);
  const doc = hw.document, ruf = [];
  seite(doc);
  vorher(doc);
  kopf && doc.documentElement.setAttribute("customtitlebar", "true");
  const api = { version: "9.9.9", mac: false, platformNote: false, themeSwitched: false, locationSettingsURL: "x-ort:",
    openSettings: () => ruf.push(["einstellungen"]), openURL: u => ruf.push(["url", u]),
    weather: () => ({ on: false, place: "" }), setWeather: async (...x) => (ruf.push(["wetter", ...x]), { ok: true, text: "12°" }),
    searchPlaces: async t => (ruf.push(["suche", t]), [{ label: "Wien, Österreich" }, { label: "Wiener Neustadt" }]),
    choosePlace: async p => (ruf.push(["ort", p.label]), { ok: true, text: "Wien 12°" }),
    fifthMode: () => "chat", fifthUrl: () => "https://alt.example/", fifthAddons: () => [], fifthAddonChoice: () => "",
    fifthAddonIcon: async n => ({ icon: `data:${n}`, iconDark: "" }), setFifthSpace: (...x) => (ruf.push(["fuenfter", ...x]), x[1] != "unsinn"),
    glow: () => true, setGlow: an => ruf.push(["farben", an]), ...mehr };
  CardEnhancer.prototype.wireWelcomeWindow.call({}, hw, api);
  const $ = id => doc.getElementById(id), root = doc.documentElement;
  const b = { h, hw, doc, root, api, ruf, $, zeile: (g, v) => $(`${g}-group`).querySelector(`[data-value="${v}"]`),
    wahl: g => $(`${g}-group`).querySelectorAll(".row").filter(r => r.getAttribute("aria-checked") == "true").map(r => r.dataset.value).join(),
    klick: async (e, detail = 0) => { const ev = e.feuere("click", { detail }); await ruhe(); return ev; },
    taste: async (e, key) => { const ev = e.feuere("keydown", { key }); await ruhe(); return ev; },
    weiter: async (n = 1) => { for (; n; n--) await b.klick($("primary")); },
    tippe: async (e, text) => { e.value = text; e.feuere("input"); hw.weiter(250); await ruhe(); } };
  return b;
}

test("Begrüßung: alle Texte gesetzt, Hinweise nur bei Bedarf, Logo mit Version", () => {
  const b = begruessung();
  for (const e of b.doc.querySelectorAll("[data-l10n-en]")) {
    assert.ok(e.textContent, e.dataset.l10nEn);
  }
  assert.equal(b.$("fifth-title").textContent, "What goes in the fifth space?");
  assert.equal(b.$("notes").hidden, true);
  assert.equal(b.doc.querySelector(".logo").src, "icon.svg?v=9.9.9");
  const mit = begruessung({ themeSwitched: true, platformNote: true });
  assert.equal(mit.$("notes").hidden, false);
  assert.equal(mit.$("notes").childElementCount, 2);
});

test("Begrüßung: eigene Titelzeile nur am Mac mit entfernter Systemleiste; Fenster passt sich der Höhe an", () => {
  const mac = begruessung({ mac: true }, { kopf: true });
  assert.equal(mac.root.hasAttribute("mc-titlebar"), true);
  assert.ok(mac.doc.querySelector(".titlebar .mc-card-buttonbox"));
  assert.match(mac.hw.blatt, /window-buttons\.css/);
  assert.deepEqual(mac.hw.groesser, [0, 32]);
  for (const b of [begruessung({ mac: true }), begruessung({}, { kopf: true })]) {
    assert.equal(b.root.hasAttribute("mc-titlebar"), false);
    assert.equal(b.hw.groesser, undefined);
  }
});

test("Begrüßung: Blättern setzt Seite, Punkte, Knopftexte und Fokus; am Ende schließt „Done“", async () => {
  const b = begruessung();
  const lage = () => [b.root.dataset.page, b.doc.querySelectorAll(".page").map(p => (p.inert ? "-" : "x")).join(""),
    b.doc.querySelectorAll(".dots i").map(d => (d.classList.contains("on") ? "x" : "-")).join(""), b.$("primary").textContent, b.$("secondary").textContent];
  assert.deepEqual(lage(), ["0", "x---", "x---", "Continue", "Skip"]);
  assert.equal(b.doc.activeElement, b.$("primary"));
  await b.weiter();
  assert.deepEqual(lage(), ["1", "-x--", "-x--", "Continue", "Back"]);
  assert.equal(b.doc.activeElement, b.zeile("weather", "off"));
  await b.weiter(2);
  assert.deepEqual(lage(), ["3", "---x", "---x", "Done", "Back"]);
  await b.klick(b.$("secondary"));
  assert.equal(b.root.dataset.page, "2");
  await b.weiter(2);
  assert.equal(b.hw.closed, true);
  assert.deepEqual(b.ruf, []); // ohne Wahl wird nichts gespeichert
});

test("Begrüßung: der zweite Klick eines Doppelklicks schließt das Fenster nicht, die Tastatur schon", async () => {
  const b = begruessung();
  await b.weiter();
  await b.klick(b.$("secondary"), 1);
  await b.klick(b.$("secondary"), 2);
  assert.deepEqual([b.root.dataset.page, b.hw.closed], ["0", false]);
  await b.klick(b.$("secondary"), 0);
  assert.equal(b.hw.closed, true);
  const c = begruessung();
  await c.weiter(3);
  await c.klick(c.$("primary"), 2);
  assert.equal(c.hw.closed, false);
});

test("Begrüßung: Return blättert weiter, Escape schließt; „Open Settings“ öffnet die Einstellungen", async () => {
  const b = begruessung();
  await b.taste(b.doc.body, "Enter");
  assert.equal(b.root.dataset.page, "1");
  await b.taste(b.$("primary"), "Enter"); // Knöpfe tun ihr Eigenes
  assert.equal(b.root.dataset.page, "1");
  await b.taste(b.doc.body, "Escape");
  assert.equal(b.hw.closed, true);
  const c = begruessung();
  await c.klick(c.$("open-settings"));
  assert.deepEqual([c.ruf, c.hw.closed], [[["einstellungen"]], true]);
});

test("Begrüßung: Pfeile und Leertaste wählen in der Gruppe, eine Tab-Station, gesperrte Zeilen werden übersprungen", async () => {
  const b = begruessung();
  await b.taste(b.zeile("glow", "yes"), "ArrowDown");
  assert.equal(b.wahl("glow"), "no");
  assert.equal(b.$("page-glow").dataset.glow, "no");
  assert.deepEqual(b.$("glow-group").querySelectorAll(".row").map(r => r.tabIndex), [-1, 0]);
  assert.equal(b.doc.activeElement, b.zeile("glow", "no"));
  await b.taste(b.zeile("glow", "no"), "ArrowDown");
  await b.taste(b.zeile("glow", "no"), " ");
  assert.deepEqual(b.ruf, [["farben", false], ["farben", true], ["farben", false]]);
  await b.taste(b.zeile("fifth", "none"), "ArrowUp"); // „Add-on“ ist ohne Add-ons gesperrt
  assert.equal(b.wahl("fifth"), "web");
});

test("Begrüßung: „My Location“ zeigt das Ergebnis; scheitert die Ortung, geht es zu „City …“ und gespeichert gilt wieder die letzte Wahl", async () => {
  const b = begruessung();
  await b.klick(b.zeile("weather", "here"));
  assert.deepEqual(b.ruf, [["wetter", true, ""]]);
  assert.equal(b.$("weather-status").textContent, "12°");
  const c = begruessung({ setWeather: async (...x) => (c.ruf.push(x), x[0] ? { ok: false, status: "denied", text: "Nicht erlaubt" } : { ok: true }) });
  await c.klick(c.zeile("weather", "here"));
  assert.deepEqual(c.ruf, [[true, ""], [false]]);
  assert.equal(c.wahl("weather"), "city");
  assert.deepEqual([c.$("city-input").hidden, c.$("location-settings").hidden, c.$("weather-status").classList.contains("bad")], [false, false, true]);
  await c.klick(c.$("location-settings"));
  assert.deepEqual(c.ruf.at(-1), ["url", "x-ort:"]);
});

test("Begrüßung: „Not now“ während der Ortung gilt, ihr spätes Ergebnis ändert nichts", async () => {
  const ortung = spaeter();
  const b = begruessung({ setWeather: async an => (b.ruf.push(an), an ? ortung.p : { ok: true }) });
  await b.klick(b.zeile("weather", "here"));
  assert.equal(b.$("weather-status").textContent, "Locating …");
  await b.klick(b.zeile("weather", "off"));
  await ortung.los({ ok: true, text: "12°" });
  assert.deepEqual([b.wahl("weather"), b.$("weather-status").textContent, b.ruf], ["off", "", [true, false]]);
});

test("Begrüßung: eine Stadt wird mit „Continue“ übernommen; ungültig bleibt die Seite stehen, leer gilt die vorige Wahl", async () => {
  let gut = false;
  const b = begruessung({ setWeather: async (...x) => (b.ruf.push(x), { ok: gut, text: gut ? "Graz 9°" : "" }) });
  await b.weiter();
  await b.klick(b.zeile("weather", "city"));
  const feld = b.$("city-input"), unter = b.doc.querySelector("#page-weather [data-sub]");
  assert.equal(b.doc.activeElement, feld);
  feld.value = "Nirgends";
  await b.weiter();
  assert.deepEqual([b.root.dataset.page, unter.textContent, unter.classList.contains("bad")], ["1", "No place found", true]);
  assert.deepEqual(b.ruf, [[true, "Nirgends"], [false]]);
  gut = true;
  await b.tippe(feld, "G"); // Hinweis weg, unter zwei Zeichen keine Suche
  assert.equal(unter.classList.contains("bad"), false);
  feld.value = "Graz";
  await b.taste(feld, "Enter");
  assert.deepEqual([b.root.dataset.page, b.$("weather-status").textContent], ["1", "Graz 9°"]);
  const bisher = b.ruf.length;
  await b.weiter();
  assert.deepEqual([b.root.dataset.page, b.ruf.length], ["2", bisher]); // schon übernommen
  const c = begruessung();
  await c.weiter();
  await c.klick(c.zeile("weather", "city"));
  await c.weiter();
  assert.deepEqual([c.root.dataset.page, c.wahl("weather"), c.ruf], ["2", "off", []]);
});

test("Begrüßung: Ortsvorschläge mit Maus und Tastatur, Escape schließt zuerst die Liste", async () => {
  const b = begruessung();
  await b.weiter();
  await b.klick(b.zeile("weather", "city"));
  const feld = b.$("city-input"), liste = b.$("suggest");
  await b.tippe(feld, "Wi");
  assert.deepEqual([b.ruf, liste.hidden, liste.childElementCount], [[["suche", "Wi"]], false, 2]);
  await b.taste(feld, "ArrowDown");
  assert.equal(b.doc.activeElement, liste.children[0]);
  await b.taste(liste.children[0], "ArrowDown");
  assert.equal(b.doc.activeElement, liste.children[1]);
  await b.taste(liste.children[0], "ArrowUp");
  assert.equal(b.doc.activeElement, feld);
  await b.taste(feld, "Escape");
  assert.deepEqual([liste.hidden, b.hw.closed], [true, false]);
  await b.tippe(feld, "Wien");
  await b.klick(liste.children[0]);
  assert.deepEqual(b.ruf.at(-1), ["ort", "Wien, Österreich"]);
  assert.deepEqual([feld.value, b.$("weather-status").textContent, liste.hidden], ["Wien, Österreich", "Wien 12°", true]);
});

test("Begrüßung: Vorschläge klappen nach dem Verlassen der Seite oder „Not now“ nicht mehr auf", async () => {
  for (const weg of [b => b.klick(b.$("secondary")), b => b.klick(b.zeile("weather", "off"))]) {
    const suche = spaeter();
    const b = begruessung({ searchPlaces: () => suche.p });
    await b.weiter();
    await b.klick(b.zeile("weather", "city"));
    await b.tippe(b.$("city-input"), "Wien");
    await weg(b);
    await suche.los([{ label: "Wien" }]);
    assert.equal(b.$("suggest").hidden, true);
  }
});

test("Begrüßung: fünfter Bereich wirkt sofort; eine Website erst mit gültiger Adresse", async () => {
  const b = begruessung();
  await b.weiter(2);
  await b.klick(b.zeile("fifth", "none"));
  assert.deepEqual(b.ruf, [["fuenfter", "none", ""]]);
  await b.klick(b.zeile("fifth", "web"));
  const feld = b.$("web-input");
  assert.deepEqual([b.ruf.length, feld.hidden, b.doc.activeElement], [1, false, feld]);
  feld.value = "unsinn";
  await b.weiter();
  assert.deepEqual([b.root.dataset.page, b.$("fifth-sub").textContent], ["2", "Not a valid web address"]);
  feld.value = "";
  await b.taste(feld, "Enter");
  assert.deepEqual([b.wahl("fifth"), feld.hidden], ["none", true]);
  await b.klick(b.zeile("fifth", "web"));
  feld.value = "kalender.example";
  await b.weiter();
  assert.deepEqual([b.root.dataset.page, b.ruf.at(-1)], ["3", ["fuenfter", "web", "kalender.example"]]);
});

test("Begrüßung: Add-ons im fünften Bereich: keines gesperrt, eines mit Name, mehrere mit Auswahlmenü; spät gemeldete zählen", async () => {
  let da = [];
  const b = begruessung({ fifthAddons: () => da });
  const zeile = b.zeile("fifth", "addon");
  assert.deepEqual([zeile.getAttribute("aria-disabled"), b.$("addon-name").textContent], ["true", "None available"]);
  await b.klick(zeile);
  assert.deepEqual(b.ruf, []);
  da = [{ name: "a", title: "Notizen" }];
  await b.weiter(2);
  assert.deepEqual([zeile.getAttribute("aria-disabled"), b.$("addon-name").textContent, b.$("addon-pick").hidden], ["false", "Notizen", true]);
  await b.klick(zeile);
  assert.deepEqual(b.ruf, [["fuenfter", "addon", "a"]]);
  assert.equal(b.$("page-fifth").style.getPropertyValue("--mt-addon-icon"), 'url("data:a")');
  da = [...da, { name: "b", title: "Uhr" }];
  await b.klick(b.$("secondary"));
  await b.weiter();
  assert.deepEqual([b.$("addon-pick").hidden, b.$("addon-label").textContent], [false, "Notizen"]);
  b.$("addon-select").value = "b";
  b.$("addon-select").feuere("change");
  await ruhe();
  assert.deepEqual([b.$("addon-label").textContent, b.ruf.at(-1), b.$("page-fifth").dataset.addon], ["Uhr", ["fuenfter", "addon", "b"], "b"]);
  // das gewählte Add-on ist weg: „Nothing“
  da = [];
  await b.klick(b.$("secondary"));
  await b.weiter();
  assert.deepEqual([b.wahl("fifth"), b.ruf.at(-1)], ["none", ["fuenfter", "none", ""]]);
});

test("Begrüßung: gespeicherte Werte sind vorgewählt", () => {
  const b = begruessung({ weather: () => ({ on: true, place: "Graz" }), fifthMode: () => "web", glow: () => false });
  assert.deepEqual(["weather", "fifth", "glow"].map(b.wahl), ["city", "web", "no"]);
  assert.deepEqual([b.$("city-input").value, b.$("city-input").hidden, b.$("web-input").value], ["Graz", false, "https://alt.example/"]);
  assert.equal(begruessung({ weather: () => ({ on: true, place: "" }) }).wahl("weather"), "here");
  assert.equal(begruessung({ fifthMode: () => "addon" }).wahl("fifth"), "none"); // Add-on fehlt
  assert.deepEqual(b.ruf, []);
});

test("Begrüßung: Bilder werden nur so weit kleiner wie nötig, höchstens bis 72 px", () => {
  // Unterkante des Status auf Seite 2 bei 400 px hoher Seite
  const hoehe = unten => begruessung({}, { vorher: doc => (doc.getElementById("weather-status").offsetTop = unten) }).root.style.getPropertyValue("--mt-picture-h");
  assert.deepEqual([390, 400, 420.5, 440, 500].map(hoehe), ["112px", "112px", "91px", "72px", "72px"]);
});

// „Searching …“ läuft noch, der Nutzer wählt „Not now“: applyCity prüft nach dem Warten nicht, ob „City …“ noch gewählt
// ist, und merkt sich die Stadt als gültige Wahl; die Temperatur steht dann unter „Not now“
bekannterFehler("Begrüßung: „Not now“ während der Ortssuche gilt, das späte Ergebnis der Stadt erscheint nicht", async () => {
  const suche = spaeter();
  const b = begruessung({ setWeather: async an => (an ? suche.p : { ok: true, text: "" }) });
  await b.weiter();
  await b.klick(b.zeile("weather", "city"));
  b.$("city-input").value = "Graz";
  b.$("city-input").feuere("keydown", { key: "Enter" });
  await b.klick(b.zeile("weather", "off"));
  await suche.los({ ok: true, text: "Graz 9°" });
  assert.equal(b.$("weather-status").textContent, "");
});
bekannterFehler("Begrüßung: „Not now“ während ein gewählter Ortsvorschlag lädt gilt, sein spätes Ergebnis erscheint nicht", async () => {
  const lade1 = spaeter();
  const b = begruessung({ choosePlace: () => lade1.p });
  await b.weiter();
  await b.klick(b.zeile("weather", "city"));
  await b.tippe(b.$("city-input"), "Wien");
  await b.klick(b.$("suggest").children[0]);
  await b.klick(b.zeile("weather", "off"));
  await lade1.los({ ok: true, text: "Wien 12°" });
  assert.equal(b.$("weather-status").textContent, "");
});
// Thunderbird meldet nach „Not now“ für die späte Suche { ok: false, text: "" }: unter „Not now“ stand dann „No place found“
bekannterFehler("Begrüßung: nach „Not now“ während der Ortssuche steht auch kein „No place found“ da", async () => {
  const suche = spaeter();
  const b = begruessung({ setWeather: async an => (an ? suche.p : { ok: true, text: "" }) });
  await b.weiter();
  await b.klick(b.zeile("weather", "city"));
  b.$("city-input").value = "Graz";
  await b.taste(b.$("city-input"), "Enter");
  await b.klick(b.zeile("weather", "off"));
  await suche.los({ ok: false, text: "" });
  assert.equal(b.doc.querySelector("#page-weather [data-sub]").classList.contains("bad"), false);
});
bekannterFehler("Begrüßung: nach „Not now“ während der Ortssuche wird dieselbe Stadt später wirklich wieder eingeschaltet", async () => {
  const suche = spaeter();
  const b = begruessung({ setWeather: async (...x) => (b.ruf.push(x), x[0] ? suche.p : { ok: true, text: "" }) });
  await b.weiter();
  await b.klick(b.zeile("weather", "city"));
  b.$("city-input").value = "Graz";
  await b.taste(b.$("city-input"), "Enter");
  await b.klick(b.zeile("weather", "off"));
  await suche.los({ ok: true, text: "Graz 9°" });
  await b.klick(b.zeile("weather", "city"));
  b.$("city-input").value = "Graz";
  await b.taste(b.$("city-input"), "Enter");
  assert.deepEqual(b.ruf, [[true, "Graz"], [false], [true, "Graz"]]);
  assert.equal(b.$("weather-status").textContent, "Graz 9°");
});
bekannterFehler("Begrüßung: Feld während der Ortssuche geleert und Return: die vorige Wahl gilt, auch gespeichert", async () => {
  const suche = spaeter();
  const b = begruessung({ setWeather: async (...x) => (b.ruf.push(x), x[0] ? suche.p : { ok: true, text: "" }) });
  await b.weiter();
  await b.klick(b.zeile("weather", "city"));
  b.$("city-input").value = "Graz";
  await b.taste(b.$("city-input"), "Enter");
  b.$("city-input").value = "";
  await b.taste(b.$("city-input"), "Enter");
  await suche.los({ ok: true, text: "Graz 9°" });
  assert.deepEqual([b.wahl("weather"), b.$("weather-status").textContent, b.ruf], ["off", "", [[true, "Graz"], [false]]]);
});
test("Begrüßung: „Continue“ während der Ortssuche geht nach „Not now“ mit dieser Wahl weiter", async () => {
  const suche = spaeter();
  const b = begruessung({ setWeather: async an => (an ? suche.p : { ok: true, text: "" }) });
  await b.weiter();
  await b.klick(b.zeile("weather", "city"));
  b.$("city-input").value = "Graz";
  await b.weiter();
  await b.klick(b.zeile("weather", "off"));
  await suche.los({ ok: true, text: "Graz 9°" });
  assert.deepEqual([b.root.dataset.page, b.wahl("weather")], ["2", "off"]);
});

// die echten Einstellungen hinter der Seite (openWelcomeWindow); das Laden des Orts beendet der Test selbst
async function speicher() {
  const h = lade();
  const { CardEnhancer, Weather, context } = h, P = context.Services.prefs;
  let api;
  context.Services.wm.getEnumerator = () => [];
  const ich = { closeWithMain() {}, whenLoaded: (w, hw, url, marke, fertig) => fertig(), wireWelcomeWindow: (hw, a) => (api = a) };
  await CardEnhancer.prototype.openWelcomeWindow.call(ich, { openDialog: () => ({}) });
  const laden = spaeter(), ort = { label: "Wien, Österreich", lat: 48.2, lon: 16.4 };
  Weather.refresh = () => laden.p;
  return { api, laden, ort, stand: () => api.weather() };
}
bekannterFehler("Begrüßung: war das Wetter schon an, schaltet ein spät geladener Ortsvorschlag es nach „Not now“ nicht wieder ein", async () => {
  const s = await speicher();
  s.api.setWeather(true, "");
  s.api.choosePlace(s.ort);
  await s.api.setWeather(false);
  await s.laden.los();
  assert.deepEqual({ ...s.stand() }, { on: false, place: "" });
});
test("Begrüßung: ein gewählter Ortsvorschlag schaltet das Wetter mit diesem Ort ein", async () => {
  const s = await speicher();
  s.api.choosePlace(s.ort);
  await s.laden.los();
  assert.deepEqual({ ...s.stand() }, { on: true, place: "Wien, Österreich" });
});
