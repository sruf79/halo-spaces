// Aktivitätsfenster, Einstellungen öffnen, Symbole als data:-Adresse, Kurzbefehl-Verweis und Überschrift im Adressbuch
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context } = lade();
const run = code => vm.runInContext(code, context);

test("openHaloSettings: öffnet den Einstellungs-Tab und wechselt dort auf die verlangte Seite", async () => {
  const gewaehlt = [], geoeffnet = [];
  const pw = { document: { getElementById: id => id == "mcCat-paneMcRules" || id == "mcCat-paneMcHalo" }, gotoPref: p => gewaehlt.push(p) };
  const w = {
    openPreferencesTab: p => geoeffnet.push(p),
    document: { getElementById: () => ({ currentTabInfo: { mode: { name: "preferencesTab" }, browser: { contentWindow: pw } } }) },
  };
  await context.openHaloSettings(w);
  await context.openRulesSettings(w);
  assert.deepEqual(geoeffnet, ["paneGeneral", "paneGeneral"]);
  assert.deepEqual(gewaehlt, ["paneMcHalo", "paneMcRules"]);
});

test("dataURI: je Adresse und Zuschnitt einmal gelesen, zugeschnitten ohne Kachel", () => {
  let gelesen = 0;
  context.NetUtil = {
    newChannel: () => ({ open: () => ({ available: () => 1, close() {} }) }),
    readInputStreamToString: () => { gelesen++; return '<svg viewBox="0 0 9 9"><rect/><path/></svg>'; },
  };
  const voll = context.dataURI("u:a"), klein = context.dataURI("u:a", "1 1 2 2");
  assert.equal(context.dataURI("u:a"), voll);
  assert.equal(context.dataURI("u:a", "1 1 2 2"), klein);
  assert.equal(gelesen, 2);
  assert.equal(decodeURIComponent(klein.split(",")[1]), '<svg viewBox="1 1 2 2"><path/></svg>');
  assert.match(voll, /^data:image\/svg\+xml;charset=utf-8,/);
});

const knoten = () => ({
  kinder: [], attrs: {}, lauscher: {},
  append(...x) { this.kinder.push(...x); },
  before(x) { this.davor = x; },
  remove() { this.weg = true; },
  setAttribute(k, v) { this.attrs[k] = v; },
  addEventListener(t, f) { this.lauscher[t] = f; },
});

test("hookBooksHeader: Überschrift vor der Liste, nur einmal; Abbau", () => {
  const books = knoten();
  let kopf = null;
  const cw = { document: { createElement: knoten, getElementById: id => (id == "books" ? books : kopf) } };
  const restorers = [];
  context.hookBooksHeader(cw, restorers);
  kopf = books.davor;
  assert.equal(kopf.textContent, "Address Books");
  context.hookBooksHeader(cw, restorers);
  assert.equal(restorers.length, 1);
  restorers[0]();
  assert.equal(kopf.weg, true);
});

test("hookShortcutsLink: Karte unter „Allgemein“, der Klick öffnet im Standardbrowser", () => {
  const next = Object.assign(knoten(), { hidden: true, parentNode: { id: "paneDeck" } });
  const cw = { document: { createElementNS: knoten, getElementById: id => (id == "languageAndFontsCategory" ? next : null) } };
  const restorers = [], offen = [];
  context.Services.wm.getMostRecentWindow = () => ({ openLinkExternally: u => offen.push(u) });
  context.hookShortcutsLink(cw, restorers);
  const card = next.davor;
  assert.equal(card.hidden, true);
  assert.equal(card.attrs["data-category"], "paneGeneral");
  const link = card.kinder[0].kinder[1].kinder[0];
  link.lauscher.click({ preventDefault() {} });
  assert.deepEqual(offen, [context.shortcutsURL()]);
  restorers[0]();
  assert.equal(card.weg, true);
  const fremd = { document: { getElementById: id => (id == "mcShortcuts" ? null : { parentNode: { id: "x" } }) } };
  context.hookShortcutsLink(fremd, restorers);
  assert.equal(restorers.length, 1);
});

// Zeile im Aktivitätsfenster; `balken`: läuft (sichtbarer Balken), sonst beendet
function zeile(balken, extra = {}) {
  const attrs = {}, meter = balken ? { hidden: false, removeAttribute() { delete this.value; }, value: 0 } : null;
  const text = { textContent: "Lade" };
  const li = {
    localName: "li", attrs, meter, text,
    classList: { contains: () => false }, activity: { lastStatusText: "s", workUnitComplete: 1, totalWorkUnits: 4 },
    querySelector: s => (s.includes("progress") ? meter : text),
    toggleAttribute(k, on) { if (on) attrs[k] = ""; else delete attrs[k]; },
    setAttribute(k, v) { attrs[k] = v; }, removeAttribute(k) { delete attrs[k]; },
    activityListener: { onProgressChanged: () => assert.fail("Thunderbirds alter Listener") },
    ...extra,
  };
  return li;
}

test("hookActivityWindow: erste Größe, eigener Balkenwert, Karten mit Ecken oben und unten, „Clear List“", () => {
  const items = [zeile(false), zeile(true), zeile(false)];
  const view = { children: items, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; },
    querySelectorAll: () => items };
  const container = { attrs: {}, toggleAttribute(k, on) { this.attrs[k] = on; } };
  const root = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  context.Services.xulStore.hasValue = () => false;
  let laden;
  const doc = { documentElement: root, querySelector: () => null,
    getElementById: id => (id == "activityView" ? view : container) };
  context.hookActivityWindow({
    document: doc, addEventListener: (t, f) => (laden = f), MutationObserver: class { observe() {} },
  });
  assert.deepEqual(root.attrs, { width: "300", height: "165" });
  laden();
  assert.equal(doc.title, "Activity");
  assert.equal(view.attrs["mc-empty"], "No activity");
  assert.equal(items[1].meter.value, 25);
  assert.equal(items[1].statusText, "s");
  assert.equal(items[1].text.title, "Lade");
  assert.deepEqual(items.map(li => Object.keys(li.attrs).sort()), [["mc-card", "mc-top"], ["mc-run"], ["mc-bottom", "mc-card"]]);
  assert.equal(container.attrs["mc-clearable"], true);
  items[1].activityListener.onProgressChanged(null, "t", 0, 0);
  assert.equal("value" in items[1].meter, false);
});
