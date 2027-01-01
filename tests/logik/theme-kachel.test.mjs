// Theme-Kacheln in „Add-ons and Themes“ am nachgebauten Baum: Aufbau der Kachel (themeTile), ihre Ereignisse
// (THEME_TILE_EVENTS) und der Abschnitt fürs Raster (hookAddonList in extension/api/einstellungen.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el, fenster, feuere } from "./kleines-dom.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const { context, hookAddonList, restoreAddonList, THEME_TILE_EVENTS } = lade();
const themeTile = vm.runInContext("themeTile", context);
context.Cu.getWeakReference = ziel => ({ get: () => ziel });

function aufbau(manifest = {}) {
  const win = fenster(), doc = win.document;
  context.NetUtil = { newChannel: () => ({ open: () => ({ available: () => 1, close() {} }) }),
    readInputStreamToString: () => (typeof manifest == "string" ? manifest : JSON.stringify(manifest)) };
  win.matchMedia = () => ({ matches: false });
  win.CSS = { supports: () => true };
  const neu = doc.createElement;
  doc.createElement = name => Object.assign(neu(name), { style: { werte: {}, setProperty(k, v) { this.werte[k] = v; } } });
  const liste = el(doc, "addon-list", { "mc-one": "", "mc-tiles": "" });
  doc.documentElement.append(liste);
  // Karte wie in Thunderbird; esr: Vorschau nur als img
  const karte = ({ type = "theme", isActive = false, esr = false, knopf = true } = {}) => {
    const card = el(doc, "addon-card", {}, el(doc, "div", { class: "card" },
      esr ? el(doc, "img", { class: "card-heading-image" }) : el(doc, "theme-preview"),
      el(doc, "a", { class: "addon-name-link" }),
      el(doc, "button", { class: "more-options-button", ...(knopf ? {} : { hidden: "" }) }),
      el(doc, "button", { class: "theme-enable-button" })));
    card.card = card.children[0];
    card.addon = { type, isActive, name: "Alpenglow", getResourceURI: () => "manifest.json" };
    card.an = 0;
    card.card.querySelector(".theme-enable-button").click = () => card.an++;
    card.menue = [];
    card.panel = { toggle: (ev, b) => card.menue.push(b.className) };
    liste.append(card);
    return card;
  };
  return { win, doc, liste, karte };
}

test("Theme-Kachel: Vorschau ist ein Knopf mit Name und Zustand, der Name kein zweiter Tab-Halt", () => {
  const { karte } = aufbau({ theme: { colors: { frame: "#123456" } } });
  const k = karte({ isActive: true });
  themeTile(k);
  const p = k.querySelector("theme-preview");
  assert.deepEqual(["role", "tabindex", "aria-label", "aria-pressed"].map(a => p.getAttribute(a)), ["button", "0", "Alpenglow", "true"]);
  assert.equal(k.querySelector(".addon-name-link").getAttribute("tabindex"), "-1");
  assert.equal(p.children[0].className, "mc-theme-blank");
  assert.deepEqual(p.children[0].style.werte, { "--mc-frame": "#123456" });
  // neu gezeichnet nach dem Ausschalten: Zustand folgt, kein zweites leeres Fenster
  k.addon.isActive = false;
  themeTile(k);
  assert.equal(p.getAttribute("aria-pressed"), "false");
  assert.equal(p.querySelectorAll(".mc-theme-blank").length, 1);
});

test("Theme-Kachel: unter ESR 153 bekommt das Bild denselben Rahmen, auch beim zweiten Mal nur einen", () => {
  const { karte } = aufbau();
  const k = karte({ esr: true });
  themeTile(k);
  themeTile(k);
  const rahmen = k.querySelectorAll("theme-preview");
  assert.equal(rahmen.length, 1);
  assert.equal(k.card.children[0], rahmen[0], "an der Stelle des Bildes");
  assert.equal(rahmen[0].hasAttribute("mc-own"), true);
  assert.deepEqual(rahmen[0].children.map(c => c.className), ["mc-theme-blank", "card-heading-image"]);
});

test("Theme-Kachel: andere Add-ons und Karten ohne Vorschau bleiben, ein unlesbares Manifest stört die Kachel nicht", () => {
  const { karte, doc } = aufbau("kein JSON");
  const erweiterung = karte({ type: "extension" });
  themeTile(erweiterung);
  assert.equal(erweiterung.querySelector("theme-preview").hasAttribute("role"), false);
  themeTile({ addon: { type: "theme" }, card: el(doc, "div") });
  themeTile({});
  const k = karte();
  themeTile(k);
  assert.equal(k.querySelector("theme-preview").getAttribute("role"), "button");
});

test("Theme-Kachel: Klick und Tasten schalten ein, Knöpfe der Karte und Listen ohne Kacheln behalten ihr Verhalten", () => {
  const { doc, liste, karte } = aufbau();
  for (const [typ, fn] of Object.entries(THEME_TILE_EVENTS)) doc.addEventListener(typ, fn, true);
  const k = karte(), vorschau = k.querySelector("theme-preview"), name = k.querySelector(".addon-name-link");
  const klick = feuere(name, "click");
  assert.deepEqual([k.an, klick.verhindert, klick.gestoppt], [1, true, true], "sonst ginge die Detailseite auf");
  for (const knopf of [".more-options-button", ".theme-enable-button"]) {
    assert.equal(feuere(k.querySelector(knopf), "click").gestoppt, false, knopf);
  }
  assert.equal(k.an, 1);
  for (const key of ["Enter", " "]) assert.equal(feuere(vorschau, "keydown", { key }).verhindert, true);
  assert.equal(k.an, 3);
  assert.equal(feuere(vorschau, "keydown", { key: "Tab" }).verhindert, false);
  assert.equal(feuere(k.querySelector(".more-options-button"), "keydown", { key: "Enter" }).verhindert, false);
  assert.equal(k.an, 3);
  liste.removeAttribute("mc-tiles");
  assert.equal(feuere(name, "click").gestoppt, false);
  assert.equal(k.an, 3);
});

test("Theme-Kachel: Rechtsklick öffnet das Menü „…“, ohne sichtbaren Knopf bleibt er bei Thunderbird; „update“ zeichnet nach", () => {
  const { doc, karte } = aufbau();
  for (const [typ, fn] of Object.entries(THEME_TILE_EVENTS)) doc.addEventListener(typ, fn, true);
  const k = karte(), ohne = karte({ knopf: false });
  assert.equal(feuere(k.querySelector("theme-preview"), "contextmenu").verhindert, true);
  assert.deepEqual(k.menue, ["more-options-button"]);
  assert.equal(feuere(ohne.querySelector("theme-preview"), "contextmenu").verhindert, false);
  assert.deepEqual(ohne.menue, []);
  feuere(k, "update");
  assert.equal(k.querySelector("theme-preview").getAttribute("role"), "button");
  assert.equal(ohne.querySelector("theme-preview").hasAttribute("role"), false);
});

test("Theme-Kachel: das Raster ist ein schlichter Abschnitt mit den Karten in ihrer Folge, neue Karten werden Kacheln", async () => {
  const { win, doc, karte } = aufbau();
  const karten = [karte(), karte({ isActive: true })];
  class List {
    ownerDocument = doc;
    hasAttribute(a) { return this.kacheln && a == "mc-tiles"; }
    setSections() {}
    createSectionHeading() {}
    renderSection() { return el(doc, "moz-card", {}, el(doc, "h2"), ...karten); }
    insertCardInto(card, index) { this.eingefuegt = [card, index]; }
  }
  class Card { updateMessage() {} }
  win.customElements = { whenDefined: () => Promise.resolve(), get: n => ({ "addon-list": List, "addon-card": Card })[n] };
  // die Attrappen-Liste im Dokument hat keine Abschnitte und wird übergangen
  hookAddonList(win);
  await new Promise(r => setTimeout(r, 0));
  const list = Object.assign(new List(), { kacheln: true });
  const abschnitt = list.renderSection([], 0);
  assert.equal(abschnitt.localName, "section");
  assert.equal(abschnitt.getAttribute("section"), "0");
  assert.deepEqual(abschnitt.children, karten);
  for (const k of karten) assert.equal(k.querySelector("theme-preview").getAttribute("role"), "button");
  const neu = karte();
  list.insertCardInto(neu, 0);
  assert.deepEqual(list.eingefuegt, [neu, 0]);
  assert.equal(neu.querySelector("theme-preview").getAttribute("role"), "button");
  const plain = karte();
  Object.assign(new List(), { kacheln: false }).insertCardInto(plain, 0);
  assert.equal(plain.querySelector("theme-preview").hasAttribute("role"), false);
  restoreAddonList();
});

// Thunderbird erlaubt in manifest.json Zeilenkommentare mit „//“, themeColors() liest mit JSON.parse: die Kachel eines
// solchen Themes ohne Vorschaubild bleibt neutral grau statt in seinen Farben
bekannterFehler("Theme-Kachel: Farben auch aus einem Manifest mit Kommentaren", () => {
  const { karte } = aufbau('{\n  // Farben\n  "theme": { "colors": { "frame": "#123456" } }\n}');
  const k = karte();
  themeTile(k);
  assert.deepEqual(k.querySelector(".mc-theme-blank").style.werte, { "--mc-frame": "#123456" });
});

// Grenzfälle dazu. Maßstab ist Thunderbirds eigener Leser (stripCommentsFromJSON in Extension.sys.mjs, 162): nur „//“
// außerhalb von Zeichenketten, bis zum Zeilenvorschub oder Textende; jeder andere „/“ macht das Manifest ungültig
function farbenAus(text) {
  const { karte } = aufbau(text);
  const k = karte();
  themeTile(k);
  return k.querySelector(".mc-theme-blank").style.werte;
}
const THEME = '"theme": { "colors": { "frame": "#123456" } }', FARBE = { "--mc-frame": "#123456" };

bekannterFehler("Theme-Kachel: Kommentar hinter einem Wert, mit Anführungszeichen darin, und am Textende ohne Zeilenumbruch", () => {
  assert.deepEqual(farbenAus(`{ "name": "A", // der "Name\n${THEME} } // Ende`), FARBE);
});

bekannterFehler("Theme-Kachel: Kommentare in einem Manifest mit Windows-Zeilenenden", () => {
  assert.deepEqual(farbenAus(`// Kopf\r\n{\r\n  // Farben\r\n  ${THEME}\r\n}\r\n`), FARBE);
});

bekannterFehler("Theme-Kachel: Kommentar hinter einer Adresse, die Adresse selbst bleibt ganz", () => {
  assert.deepEqual(farbenAus(`{ "homepage_url": "https://example.org/a", // Seite\n${THEME} }`), FARBE);
});

bekannterFehler("Theme-Kachel: Kommentar hinter einer Zeichenkette, die auf einen Rückstrich endet", () => {
  assert.deepEqual(farbenAus(`{ "description": "C:\\\\", // Pfad\n${THEME} }`), FARBE);
});

test("Theme-Kachel: „//“ in Zeichenketten ist kein Kommentar, auch nach maskierten Anführungszeichen und in langen Texten", () => {
  // der Farbwert selbst enthält „//“: er muss unverändert ankommen
  for (const wert of ["https://example.org/a//b", 'ein "Zitat" // Rest', "C:\\ // Rest", "//", "/* x */"]) {
    assert.deepEqual(farbenAus(JSON.stringify({ homepage_url: "https://example.org", theme: { colors: { frame: wert } } })),
      { "--mc-frame": wert }, wert);
  }
  const bild = "data:image/png;base64," + "//Ab".repeat(500000);
  assert.deepEqual(farbenAus(`{ "icon": "${bild}", ${THEME} }`), FARBE);
});

test("Theme-Kachel: was auch Thunderbird ablehnt (Blockkommentar, einzelner Schrägstrich, offene Zeichenkette), bleibt neutral", () => {
  for (const text of [`{ /* Farben */ ${THEME} }`, `{ / ${THEME} }`, `{ ${THEME}, "name": "A // b }`]) {
    assert.deepEqual(farbenAus(text), {}, text);
  }
});
