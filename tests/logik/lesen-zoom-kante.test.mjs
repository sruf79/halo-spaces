// Lesen (lesen.js): Anhangnamen, Zoom per Rad und Taste, Zoom-Anzeige, „Done“ der Suchleiste und der leise Schatten
// beim Scrollen – mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

const neu = () => {
  const { context } = lade();
  context.log = () => {};
  return context;
};

test("Anhangname: nur ein Name mit Endung, der nicht in seine Höhe passt, wird als lang markiert", () => {
  const context = neu();
  let beobachtet, getrennt = 0;
  const win = { ResizeObserver: class { constructor(f) { beobachtet = f; } observe() {} disconnect() { getrennt++; } } };
  const fitter = context.attNameFitter(win);
  const name = (hoch, inhalt, endung = ".pdf") => {
    const t = el("div", { clientHeight: hoch, scrollHeight: inhalt });
    t.sel[".attachmentcell-extension"] = el("span", { textContent: endung });
    return t;
  };
  const lang = name(20, 40), knapp = name(20, 21), ohne = name(20, 40, ""), unsichtbar = name(0, 40);
  for (const t of [lang, knapp, ohne, unsichtbar, null]) {
    fitter.fit(t);
  }
  assert.deepEqual([lang, knapp, ohne, unsichtbar].map(t => t.hasAttribute("mc-long")), [true, false, false, false]);
  lang.scrollHeight = 20;
  beobachtet([{ target: lang }]);
  assert.equal(lang.hasAttribute("mc-long"), false);
  fitter.stop();
  assert.equal(getrennt, 1);
});

test("Zoom per Rad: nur mit ⌘ oder Strg; kleine Schritte sammeln sich, auch unter der Rundung; Abmelden", () => {
  const context = neu();
  const ziel = el("browser");
  let z = 1;
  const gesetzt = [];
  const ab = context.hookZoomWheel(ziel, () => z, neuZ => gesetzt.push((z = neuZ)));
  assert.equal(ziel.fire("wheel", { deltaY: -10 }).prevented, false);
  assert.equal(ziel.fire("wheel", { deltaY: -10, ctrlKey: true }).prevented, true);
  assert.deepEqual(gesetzt, [1.11]);
  for (let i = 0; i < 8; i++) {
    ziel.fire("wheel", { deltaY: -0.2, ctrlKey: true });
  }
  assert.ok(gesetzt.at(-1) > 1.11, String(gesetzt));
  z = 2; // inzwischen anders eingestellt
  ziel.fire("wheel", { deltaY: 10, metaKey: true });
  assert.equal(gesetzt.at(-1), 1.9);
  ab();
  assert.equal(ziel.listeners.length, 0);
});

function anzeige() {
  const context = neu();
  context.Services.locale.appLocaleAsBCP47 = "en-US";
  const timer = [], doc = dokument();
  const root = doc.documentElement;
  doc.getElementById = id => root.children.find(c => c.id == id) ?? null;
  const top = { document: doc, setTimeout: (f, ms) => timer.push([f, ms]), clearTimeout: () => {} };
  top.top = top;
  doc.createElementNS = (ns, tag) => {
    const e = el(tag);
    e.sel = new Proxy({}, { get: (_, s) => e.children.find(c => `.${c.className}` == s) });
    return e;
  };
  const rahmen = { getBoundingClientRect: () => ({ left: 100, top: 50 }) };
  const innen = { top, parent: top, frameElement: rahmen };
  const area = { isConnected: true, ownerDocument: { defaultView: innen }, getBoundingClientRect: () => ({ left: 10, top: 20, width: 200 }) };
  const kapsel = () => doc.getElementById("mcZoomInfo");
  return { context, top, area, timer, kapsel, root };
}

test("Zoom-Anzeige: eine Kapsel mittig über dem Bereich, Vorleser erst beim Ausblenden; Entfernen", () => {
  const h = anzeige();
  h.context.showMailZoom(h.area, 1.25);
  h.context.showMailZoom(h.area, 1.5);
  assert.equal(h.root.children.length, 1);
  const k = h.kapsel();
  const [num, live] = k.children;
  assert.deepEqual([num.textContent, live.textContent, k.style.left, k.style.top], ["150%", "", "210px", "82px"]);
  assert.equal(k.hasAttribute("mc-show"), true);
  assert.equal(h.timer.at(-1)[1], 1000);
  h.timer.at(-1)[0]();
  assert.deepEqual([k.hasAttribute("mc-show"), live.textContent], [false, "150%"]);
  h.context.hideMailZoom(h.top);
  assert.equal(h.root.children.length, 0);
  h.area.isConnected = false;
  h.context.showMailZoom(h.area, 2);
  assert.equal(h.root.children.length, 0);
});

test("Zoom-Tasten: Original läuft, danach wird gezeigt; Tab-Wechsel räumt weg, Abbau stellt die Methoden her", () => {
  const context = neu();
  const folge = [];
  context.zoomCommandBase = () => folge.push("vor");
  context.mailZoomCommand = () => folge.push("nach");
  context.hideMailZoom = () => folge.push("weg");
  const enlarge = function (b) { folge.push("orig"); return b; };
  const zm = { enlarge, reset: () => {} };
  Object.defineProperty(zm, "reduce", { value: () => 1, configurable: true, writable: true, enumerable: false });
  const tabs = el("tabs");
  const top = el("window", { ZoomManager: zm, document: dokument({ tabmail: { tabContainer: tabs } }) });
  context.hookZoomCommands(top);
  context.hookZoomCommands(top);
  assert.equal(zm.enlarge("b"), "b");
  assert.deepEqual(folge.splice(0), ["vor", "orig", "nach"]);
  tabs.fire("TabSelect");
  top.fire("MsgLoaded");
  assert.deepEqual(folge.splice(0), ["weg", "weg"]);
  for (const f of [...vm.runInContext("DOC_CLEANUPS", context)]) {
    f();
  }
  assert.equal(zm.enlarge, enlarge);
  assert.equal(Object.getOwnPropertyDescriptor(zm, "reduce").enumerable, false);
  assert.equal(tabs.listeners.length + top.listeners.length, 0);
  assert.equal(top.__mcZoomCmd, undefined);
});

test("Zoom im Mailtext: ohne Textstelle bleibt der Punkt unter dem Zeiger stehen", () => {
  const context = neu();
  const gezeigt = [];
  context.showMailZoom = (mp, z) => gezeigt.push(z);
  const doc = {};
  const rollen = [];
  const iw = { innerWidth: 400, innerHeight: 200, scrollX: 0, scrollY: 100, get devicePixelRatio() { return mp.browsingContext.fullZoom; }, scrollTo: o => rollen.push(o) };
  const mp = { browsingContext: { fullZoom: 1 }, contentWindow: iw, contentDocument: doc, ownerDocument: { defaultView: { devicePixelRatio: 1 } } };
  context.zoomMessagePane(mp, 2, { target: { ownerDocument: doc }, clientX: 100, clientY: 50 });
  assert.equal(mp.browsingContext.fullZoom, 2);
  assert.deepEqual([rollen[0].left, rollen[0].top], [50, 125]);
  // außerhalb des Textes zählt die Mitte
  delete doc.__mcZoomStelle;
  mp.browsingContext.fullZoom = 1;
  context.zoomMessagePane(mp, 2, {});
  assert.deepEqual([rollen[1].left, rollen[1].top], [100, 150]);
  assert.deepEqual(gezeigt, [2, 2]);
  context.zoomMessagePane({}, 3, {});
  assert.equal(gezeigt.length, 2);
});

test("Suchleiste: Schließen heißt „Done“, auch bei später geöffneten", () => {
  const context = neu();
  const leiste = () => {
    const bar = el("findbar");
    bar.sel[".findbar-closebutton"] = el("button", { dataset: {} });
    return bar;
  };
  const da = leiste(), spaeter = leiste();
  const doc = el("doc");
  doc.sel.findbar = [da];
  context.hookFindbarDone(doc);
  context.hookFindbarDone(doc);
  assert.equal(doc.listeners.length, 1);
  doc.fire("findbaropen", { target: spaeter });
  assert.deepEqual([da, spaeter].map(b => b.sel[".findbar-closebutton"].dataset.mcLabel), ["Done", "Done"]);
});

const liste = (top, extra = {}) => el("div", {
  nodeType: 1, scrollTop: top, matches(s) { return s == this.auswahl; }, auswahl: ".liste",
  ownerDocument: { defaultView: { getComputedStyle: () => ({ paddingTop: "2px" }) } }, ...extra,
});

test("Schatten beim Scrollen: Stärke bis 12 px, oben nichts; ein Lauscher für mehrere Auswahlen; Abbau", () => {
  const context = neu();
  const teiler = el("splitter");
  const doc = el("doc", { getElementById: () => teiler });
  const restorers = [];
  context.hookScrollEdge(doc, ".liste", restorers);
  context.hookScrollEdge(doc, ".andere", restorers);
  context.hookScrollEdge(doc, ".andere", restorers);
  assert.equal(doc.listeners.length, 1);
  assert.equal(restorers.length, 1);
  assert.deepEqual([...doc.__mcEdgeK], [".liste", ".andere"]);
  const e = liste(3);
  doc.fire("scroll", { target: e });
  assert.deepEqual([e.style.getPropertyValue("--mc-edge-k"), e.style.getPropertyValue("--mc-edge-top"), e.hasAttribute("data-mc-scrolled")], ["0.25", "-2px", true]);
  e.scrollTop = 0;
  doc.fire("scroll", { target: e });
  assert.deepEqual([e.style.getPropertyValue("--mc-edge-k"), e.hasAttribute("data-mc-scrolled")], ["0", false]);
  const u = liste(100, { id: "mcConversation" });
  doc.fire("scroll", { target: u });
  assert.equal(teiler.style.getPropertyValue("--mc-edge-k"), "1");
  const fremd = liste(5, { auswahl: ".nein" });
  doc.fire("scroll", { target: fremd });
  assert.equal(fremd.hasAttribute("data-mc-scrolled"), false);
  restorers[0]();
  assert.equal(doc.listeners.length, 0);
  assert.equal(doc.__mcEdgeK, undefined);
});

function browser(y) {
  const pane = el("browser", { contentWindow: { scrollY: y }, getBoundingClientRect: () => ({ top: 130.256 }), ownerDocument: { defaultView: {} } });
  const box = el("box", { getBoundingClientRect: () => ({ top: 30 }) });
  return { pane, box };
}

test("Einzelne Mail: Schatten am Kasten mit Oberkante des Textes; Abbau löst beide Merker", () => {
  const context = neu();
  const { pane, box } = browser(6);
  const doc = dokument({ messagepane: pane, messagepanebox: box });
  const restorers = [];
  context.hookMessageScrollEdge(doc, restorers);
  context.hookMessageScrollEdge(doc, restorers);
  assert.equal(pane.listeners.length, 3);
  pane.fire("scroll");
  assert.deepEqual([box.style.getPropertyValue("--mc-pane-top"), box.style.getPropertyValue("--mc-edge-k"), box.hasAttribute("data-mc-scrolled")], ["100.26px", "0.5", true]);
  pane.contentWindow.scrollY = 0; // neuer Inhalt
  pane.fire("load");
  assert.equal(box.hasAttribute("data-mc-scrolled"), false);
  restorers.forEach(f => f());
  assert.equal(pane.listeners.length, 0);
  assert.equal(doc.__mcMessageEdgeK || pane.__mcBrowserEdge, undefined);
});

test("Chat: jeder Verlauf bekommt den Schatten, neue Unterhaltungen holt der Beobachter nach", () => {
  const context = neu();
  const a = browser(0), b = browser(0), log = browser(0);
  log.pane.parentNode = log.box;
  const convs = [{ convBrowser: a.pane, convTop: a.box }];
  const kasten = el("box");
  let nach, getrennt = 0;
  const doc = dokument({ conversationsBox: kasten, "conv-log-browser": log.pane });
  doc.sel["chat-conversation"] = convs;
  doc.defaultView = { MutationObserver: class { constructor(f) { nach = f; } observe() {} disconnect() { getrennt++; } } };
  const restorers = [];
  context.hookChatScrollEdge(doc, restorers);
  assert.deepEqual([a.pane.listeners.length, log.pane.listeners.length], [3, 3]);
  convs.push({ convBrowser: b.pane, convTop: b.box });
  nach();
  assert.deepEqual([a.pane.listeners.length, b.pane.listeners.length], [3, 3]);
  restorers.forEach(f => f());
  assert.equal(a.pane.listeners.length + b.pane.listeners.length + log.pane.listeners.length, 0);
  assert.equal(getrennt, 1);
});
