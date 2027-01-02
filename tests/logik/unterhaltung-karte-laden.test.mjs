// ConversationCards.loadCard: Mailansicht in der Karte – Laden, Gelesen-Schutz, Höhe messen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el } from "./dom-attrappe.mjs";

function aufbau({ gewaehlt = false, ungelesen = true, eigenesFenster = false, text = 300, sichtbar = 100, plan = { height: 340, ueberstand: 0 }, current = true, scrollMaxY = 0 } = {}) {
  const g = lade();
  const c = g.context;
  const x = Object.create(vm.runInContext("ConversationCards", c).prototype);
  const rufe = [];
  c.cardFitHeight = a => (rufe.push(["plan", a.rest, a.content, a.zoom]), { ...plan });
  c.cardViewCurrent = () => zustand.current;
  c.cardRestHeight = a => ({ height: a.height + a.rest2, ueberstand: a.rest2 });
  for (const n of ["decorateAttachments", "decorateInvitation", "foldQuotedHistory", "applyMailZoom"]) {
    c[n] = () => rufe.push([n]);
  }
  const zustand = { current };
  const uhr = [], raf = [];
  const root = el("html");
  const beobachter = [];
  class Obs { constructor(f) { this.f = f; } observe(z) { beobachter.push(z); } }
  const body = { getBoundingClientRect: () => ({ bottom: text }) };
  const mw = el("window", { innerHeight: 100, scrollY: 0, scrollMaxY, scrollTo: (a, b) => (rufe.push(["oben"]), (mw.scrollY = 0)), getComputedStyle: () => ({ marginBottom: "8px" }) });
  const inner = { offsetHeight: 200, scrollHeight: 310, clientHeight: 100, clientWidth: 500, style: { setProperty: (...a) => rufe.push(["stil", ...a]) },
    ownerDocument: { body, defaultView: mw, readyState: "complete", documentURI: "mailbox://m" } };
  const mtext = el("doc", { documentElement: inner });
  const mp = el("browser", { contentDocument: mtext, contentWindow: { ResizeObserver: Obs, document: { documentElement: "innen" } }, getBoundingClientRect: () => ({ height: sichtbar }), browsingContext: { fullZoom: 1 } });
  const teile = { messagepane: mp, attachmentView: "av", messageHeader: "mh" };
  const cdoc = el("doc", { documentElement: root, getElementById: id => teile[id] ?? null, defaultView: { innerHeight: 200 } });
  root.scrollHeight = 140;
  root.setAttribute("mc-standalone", "true");
  const cw = { displayMessage: (u, v) => rufe.push(["zeige", u, v]), ResizeObserver: Obs, MutationObserver: Obs };
  const browser = el("browser", { contentDocument: cdoc, contentWindow: cw, getBoundingClientRect: () => ({ height: 200 }) });
  const hoehe = {};
  browser.style = { set height(v) { hoehe.h = v; }, get height() { return hoehe.h; } };
  x.win = { document: { createXULElement: () => browser }, setTimeout: (f, ms) => uhr.push([f, ms]), requestAnimationFrame: f => raf.push(f), gViewWrapper: "vw" };
  x.browser = eigenesFenster ? {} : null;
  x.keepBelow = () => () => rufe.push(["halten"]);
  x.select = k => rufe.push(["wahl"]);
  x.keyHandler = () => () => {};
  x.onCardWindow = () => rufe.push(["fenster"]);
  x.isSelectedHdr = () => gewaehlt;
  x.scheduleSeen = () => rufe.push(["gesehen"]);
  x.checkReady = () => rufe.push(["bereit"]);
  x.loaded = () => rufe.push(["frei"]);
  const hdr = { isRead: !ungelesen, folder: { getUriForMsg: () => "uri", markMessagesRead: (l, v) => rufe.push(["ungelesen", v]) } };
  const card = el("div", { __mcHdr: hdr });
  x.loadCard(card);
  const zahl = n => rufe.filter(r => r[0] == n).length;
  return { g, c, x, card, browser, cdoc, root, cw, mw, inner, mtext, mp, hdr, rufe, zahl, uhr, raf, hoehe, beobachter, zustand,
    lade: () => browser.fire("load"), gemeldet: () => browser.fire("MsgLoaded") };
}

test("Karte: Mailansicht angehängt, Zeiger geht durch, bis sie lädt; Meldungen steigen nicht zum Fenster auf", () => {
  const a = aufbau();
  assert.ok(a.card.children[0] === a.browser);
  assert.equal(a.browser.getAttribute("src"), "about:message");
  assert.equal(a.browser.style.pointerEvents, "none");
  assert.equal(a.browser.fire("MsgsLoaded").stopped, true);
  assert.equal(a.zahl("halten"), 1);
});

test("Beim Laden: Mail anzeigen, ungelesen merken, Thunderbirds Gelesen-Markieren ersetzen; nur einmal", () => {
  const a = aufbau();
  a.lade();
  a.lade();
  assert.deepEqual(a.rufe.filter(r => r[0] == "zeige"), [["zeige", "uri", "vw"]]);
  assert.equal(a.card.__mcWasUnread, true);
  a.cw.autoMarkAsRead();
  assert.equal(a.zahl("gesehen"), 1);
  assert.equal(a.root.hasAttribute("mc-conv-card"), true);
  assert.equal(a.root.hasAttribute("mc-standalone"), false);
  assert.equal(a.browser.style.pointerEvents, "");
  assert.equal(a.cw.tabOrWindow, undefined);
  a.cdoc.fire("click");
  assert.equal(a.zahl("wahl"), 1);
});

test("Gewählte Mail der Liste behält Thunderbirds Gelesen-Verhalten; im eigenen Fenster gehört die Karte zum Fenster", () => {
  const a = aufbau({ gewaehlt: true, eigenesFenster: true });
  a.lade();
  assert.equal(a.card.__mcWasUnread, undefined);
  assert.equal(a.cw.autoMarkAsRead, undefined);
  assert.equal(a.cw.tabOrWindow, a.x.win);
});

test("Nach dem Laden: eine vom Server gelesen gesetzte Mail wird zurückgesetzt, außer sie war schon im Bild", () => {
  for (const [gesehen, gelesen, soll] of [[false, true, 1], [true, true, 0], [false, false, 0]]) {
    const a = aufbau();
    a.lade();
    a.card.__mcSeen = gesehen;
    a.hdr.isRead = gelesen;
    a.gemeldet();
    assert.equal(a.zahl("ungelesen"), soll);
    assert.equal(a.card.__mcWasUnread, false);
  }
});

test("Höhe: nach dem Laden gesetzt, Karte gilt einmal als fertig, Beobachter nur einmal", () => {
  const a = aufbau();
  a.lade();
  a.gemeldet();
  a.gemeldet();
  assert.equal(a.hoehe.h, "340px");
  assert.equal(a.card.__mcFitted, true);
  assert.equal(a.zahl("bereit"), 1);
  assert.equal(a.zahl("frei"), 1);
  assert.equal(a.beobachter.length, 4); // Mailtext, zwei vorhandene Kopf-Teile, Kasten
  assert.equal(a.uhr.filter(u => u[1] == 300).length, 2);
  const [, rest, content, zoom] = a.rufe.find(r => r[0] == "plan");
  assert.deepEqual([rest, content, zoom], [40, 308, 1]);
  assert.deepEqual(a.mtext.listeners.map(l => l.type), ["click", "keydown"]);
  a.mtext.fire("click");
  assert.equal(a.zahl("wahl"), 1);
});

test("Höhe: Änderung bis 1 px bleibt stehen; ohne Mailtext oder geschlossene Seite nichts", () => {
  const a = aufbau();
  a.lade();
  a.gemeldet();
  const vorher = a.zahl("halten");
  a.hoehe.h = "339.5px";
  a.card.__mcFit();
  assert.equal(a.hoehe.h, "339.5px");
  assert.equal(a.zahl("halten"), vorher);
  a.mp.contentDocument = null;
  a.hoehe.h = "1px";
  a.card.__mcFit();
  assert.equal(a.hoehe.h, "1px");
  Object.defineProperty(a.browser, "contentDocument", { get: () => { throw new Error("zu"); } });
  assert.doesNotThrow(() => a.card.__mcFit());
});

test("Bleibt im Mailtext etwas zu scrollen, wächst die Karte um den Rest; der Text steht oben", () => {
  const a = aufbau({ scrollMaxY: 20 });
  a.lade();
  a.gemeldet();
  assert.equal(a.hoehe.h, "360px");
  assert.equal(a.card.__mcUeberstand, 20);
  a.mw.scrollY = 5;
  a.mw.fire("scroll");
  assert.equal(a.mw.scrollY, 0);
});

test("Maß noch nicht beim Mailtext: höchstens fünfmal im nächsten Bild, erst dann gilt der Rest", () => {
  const a = aufbau({ current: false, scrollMaxY: 20 });
  a.lade();
  a.gemeldet();
  assert.equal(a.hoehe.h, "340px");
  assert.equal(a.raf.length, 1);
  a.card.__mcFit();
  assert.equal(a.raf.length, 1);
  for (let i = 0; i < 8 && a.raf.length; i++) {
    a.raf.shift()();
  }
  assert.equal(a.card.__mcRefit, 5);
  assert.equal(a.hoehe.h, "360px");
  a.zustand.current = true;
  a.card.__mcFit();
  assert.equal(a.card.__mcRefit, 0);
});

test("Gemerkter Überstand geht samt Breite in die nächste Messung", () => {
  const a = aufbau({ plan: { height: 340, ueberstand: 12 } });
  a.lade();
  a.gemeldet();
  assert.equal(a.card.__mcUeberstand, 12);
  assert.equal(a.card.__mcUeberstandBreite, 500);
  const gesehen = [];
  a.c.cardFitHeight = x => (gesehen.push([x.ueberstand, x.breite, x.breiteVorher]), { height: 340, ueberstand: 12 });
  a.card.__mcFit();
  assert.deepEqual(gesehen, [[12, 500, 500]]);
});
