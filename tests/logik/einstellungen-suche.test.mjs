// Suche der Einstellungen: jede Option von halo.spaces als eigene, auffindbare Zeile; „Show“ führt zur Option; eigene Kategorien
// und der verspätete Startaufruf (hookPrefCategories, extension/api/einstellungen.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const QUELLE = readFileSync(new URL("../../extension/options/sections.js", import.meta.url), "utf8");

function seite({ os = "Darwin", darkReader = true, gewaehlt = "paneGeneral", alt = [] } = {}) {
  const h = lade({ os });
  const { context } = h;
  const S = context.Services;
  S.prefs.PREF_INVALID = 0;
  S.prefs.getPrefType = () => (darkReader ? 128 : 0);
  S.scriptloader.loadSubScript = (_url, scope) => vm.runInNewContext(`${QUELLE}\nziel.SECTIONS = SECTIONS;`, { ziel: scope });
  S.xulStore.getValue = () => "";
  vm.runInContext("dataURI = url => `data:${url}`; extensionBaseURL = 'moz-extension://x/'", context);
  const module = new Map(), wege = [];
  const cw = fenster({ location: { hash: "" }, gLastCategory: { category: gewaehlt }, register_module: (k, m) => module.set(k, m) });
  const doc = cw.document;
  const kat = name => el(doc, `richlistitem#category-${name}.category`, { value: `pane${name[0].toUpperCase()}${name.slice(1)}` });
  const categories = el(doc, "richlistbox#categories", {}, ...["general", "compose", "privacy", "chat", "calendar", "qrexport"].map(kat));
  const deck = el(doc, "vbox#paneDeck");
  doc.body.append(categories, deck, el(doc, "input#searchInput"), el(doc, "div#header-searchResults"), el(doc, "div#no-results-message"));
  deck.append(...alt.map(k => el(doc, `hbox.${k}`)));
  Object.defineProperty(Object.getPrototypeOf(deck), "value", { configurable: true,
    get() { return this.__wert ?? this.getAttribute("value") ?? ""; }, set(v) { this.__wert = v; } });
  const waehle = wert => {
    categories.selectedItem = categories.children.find(c => c.getAttribute("value") == wert) || null;
    categories.feuere("select");
  };
  categories.selectedItem = categories.children.find(c => c.getAttribute("value") == gewaehlt);
  cw.gSearchResultsPane = { query: "", getFindSelection: () => ({ removeAllRanges() {} }), removeAllSearchTooltips() {} };
  const original = cw.gotoPref = wert => { wege.push(wert); waehle(wert); };
  const restorers = [];
  const hook = () => vm.runInContext("hookPrefCategories", context)(cw, restorers);
  hook();
  return { h, cw, doc, deck, categories, module, wege, restorers, hook, waehle, original,
    treffer: () => deck.querySelectorAll(".mc-halo-found"),
    zeile: name => deck.querySelectorAll(".mc-halo-found").find(z => z.querySelector(".mc-halo-found-name").textContent == name) };
}
const optionen = mac => vm.runInNewContext(`${QUELLE}\nSECTIONS;`)(s => s.split("|")[0], mac);

test("Suche: jede Option steht genau einmal als Zeile da, mit Abschnitt, Name, Erklärzeile und Suchbegriffen", () => {
  for (const os of ["Darwin", "WINNT"]) {
    const s = seite({ os });
    const soll = optionen(os == "Darwin").flatMap(([abschnitt, rows]) => rows.map(r => [`halo.spaces › ${abschnitt}`, r.label, r.hint || "", (r.keywords || []).join(" ")]));
    const ist = s.treffer().map(z => [".mc-halo-found-where", ".mc-halo-found-name", ".mc-halo-found-hint"].map(k => z.querySelector(k).textContent)
      .concat(z.querySelector(".mc-halo-found-hint").getAttribute("searchkeywords") || ""));
    assert.equal(JSON.stringify(ist), JSON.stringify(soll), os); // (Listen aus zwei Kontexten)
    for (const z of s.treffer()) {
      assert.ok(z.parentNode === s.deck, "die Suche liest nur direkte Kinder der Seiten");
      assert.equal(z.hidden, true);
      assert.equal(z.getAttribute("data-category"), "paneMcHaloSearch");
      assert.equal(z.hasAttribute("data-hidden-from-search"), false);
    }
  }
});

test("Suche: was es in diesem Thunderbird nicht gibt, wird nicht gefunden; die leeren Flächen der Kategorien auch nicht", () => {
  const name = "Dark backgrounds for messages";
  assert.ok(seite().zeile(name));
  const s = seite({ darkReader: false });
  assert.ok(s.zeile(name) === undefined);
  assert.equal(s.deck.querySelectorAll(".mc-embed-pane").every(b => b.getAttribute("data-hidden-from-search") == "true"), true);
});

test("Suche: Reste einer älteren Fassung und ein zweiter Aufruf ergeben keine doppelten Treffer; der Abbau nimmt alle", () => {
  const s = seite({ alt: ["mc-halo-found", "mc-embed-pane"] });
  const zahl = optionen(true).flatMap(([, rows]) => rows).length;
  assert.equal(s.treffer().length, zahl);
  s.hook();
  assert.equal(s.treffer().length, zahl);
  s.restorers.forEach(f => f());
  assert.equal(s.deck.children.length, 0);
  assert.ok(s.categories.querySelector(".mc-embed-cat") === null);
  assert.equal(s.cw.gotoPref, s.original);
});

test("„Show“: leert die Suche, öffnet halo.spaces und merkt sich die Option für das erste Laden", () => {
  const s = seite();
  s.doc.getElementById("searchInput").value = "weather";
  s.cw.gSearchResultsPane.query = "weather";
  s.zeile("Weather in the Today Pane").querySelector("button").feuere("click");
  assert.equal(s.doc.getElementById("searchInput").value, "");
  assert.equal(s.cw.gSearchResultsPane.query, "");
  assert.equal(s.doc.getElementById("header-searchResults").hidden, true);
  assert.equal(s.wege.at(-1), "paneMcHalo");
  assert.equal(s.doc.getElementById("mcPane-paneMcHalo").__mcFocus, "weather");
});

test("„Show“: eine schon geladene Seite springt jedes Mal, auch zweimal zur selben Option", () => {
  const s = seite();
  const box = s.doc.getElementById("mcPane-paneMcHalo"), ziele = [];
  const browser = el(s.doc, "browser");
  browser.fixupAndLoadURIString = url => ziele.push(url.split("#")[1]);
  box.append(browser);
  const zeige = name => s.zeile(name).querySelector("button").feuere("click");
  zeige("Undo Send");
  assert.deepEqual(ziele, [], "lädt noch: das Ziel nimmt loadOptionsPane mit");
  assert.equal(box.__mcFocus, "undoSend");
  box.__mcLoadStarted = true;
  ["Undo Send", "Undo Send", "Undo Send", "Color glow"].forEach(zeige);
  assert.deepEqual(ziele, ["s-undoSend", "s-undoSend~", "s-undoSend", "s-sidebarGlow"]);
});

test("Kategorien: Regeln nach Verfassen, Kalender vor Chat, halo.spaces danach, Export zuletzt", () => {
  const s = seite();
  assert.deepEqual(s.categories.children.filter(c => c.localName == "richlistitem").map(c => c.getAttribute("value")),
    ["paneGeneral", "paneCompose", "paneMcRules", "panePrivacy", "paneCalendar", "paneChat", "paneMcHalo", "paneQrexport"]);
  assert.deepEqual([...s.module.keys()], ["paneMcRules", "paneMcHalo"], "ohne Hauptfenster keine eingebetteten Seiten");
});

test("Verspäteter Startaufruf: wirft eine begonnene Suche oder eigene Wahl nicht um, aber nur einmal", () => {
  const s = seite();
  s.cw.gSearchResultsPane.query = "weather";
  s.doc.getElementById("searchInput").value = "weather";
  s.cw.gotoPref("paneGeneral");
  assert.deepEqual(s.wege, []);
  s.cw.gotoPref("paneGeneral");
  assert.deepEqual(s.wege, ["paneGeneral"]);
  const t = seite();
  t.waehle("paneCompose");
  t.cw.gotoPref("paneGeneral");
  assert.deepEqual(t.wege, []);
  assert.equal(t.categories.selectedItem.getAttribute("value"), "paneCompose");
});

test("Verspäteter Startaufruf: ohne eigene Wahl und ohne Suche geht jeder Aufruf durch", () => {
  const s = seite();
  s.cw.gotoPref("paneGeneral");
  s.cw.gotoPref("paneChat");
  assert.deepEqual(s.wege, ["paneGeneral", "paneChat"]);
});
