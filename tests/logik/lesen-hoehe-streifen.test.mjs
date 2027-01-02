// Kurze Mail (Höhe an den Text, Anhänge rücken nach) und der Randstreifen im Mailtext (lesen.js) mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

const neu = () => {
  const { context } = lade();
  context.log = () => {};
  context.Cu.isDeadWrapper = () => false;
  return context;
};
const stile = () => {
  const e = el("x");
  Object.defineProperty(e.style, "height", { get: () => e.style.getPropertyValue("height") });
  return e.style;
};

function mail({ text = 100, anhang = 50, bereich = 600, zoom = 1 } = {}) {
  const context = neu();
  const bilder = [], beob = [];
  const Beob = class { constructor(f) { this.f = f; beob.push(this); this.an = []; } observe(t) { this.an.push(t); } disconnect() { this.an = []; } };
  const body = { scrollHeight: text, getBoundingClientRect: () => ({ bottom: text }) };
  const mdoc = el("doc", { documentElement: el("html"), body });
  const iw = el("win", { devicePixelRatio: zoom, ResizeObserver: Beob });
  const mp = el("browser", { contentDocument: mdoc, contentWindow: iw });
  mp.style = stile();
  const hoehe = h => () => ({ height: h });
  const view = el("av", { getBoundingClientRect: hoehe(anhang) });
  const kopf = el("kopf", { getBoundingClientRect: hoehe(100) });
  const box = el("box", { getBoundingClientRect: hoehe(bereich) });
  box.append(kopf, mp, view);
  const doc = dokument({ messagepane: mp, messagepanebox: box, attachmentView: view });
  const win = el("window", { devicePixelRatio: 1, ResizeObserver: Beob, requestAnimationFrame: f => bilder.push(f), setTimeout: f => bilder.push(f) });
  doc.defaultView = win;
  const lauf = () => { while (bilder.length) { bilder.shift()(); } };
  const stop = () => [...vm.runInContext("DOC_CLEANUPS", context)].forEach(f => f());
  return { context, doc, mp, box, view, mdoc, iw, beob, lauf, stop, mit: () => { context.fitShortMessage(doc); lauf(); } };
}

test("Kurze Mail: Höhe an den Text, damit die Anhänge darunter stehen; mit Zoom in Fensterpixeln", () => {
  const h = mail();
  h.mit();
  assert.deepEqual([h.mp.style.height, h.mp.style.getPropertyValue("flex")], ["116px", "none"]);
  const z = mail({ zoom: 2 });
  z.mit();
  assert.equal(z.mp.style.height, "216px");
});

test("Kurze Mail: langer Text, ohne Anhänge oder in der Konversation keine feste Höhe", () => {
  const lang = mail({ text: 420 });
  lang.mit();
  assert.equal(lang.mp.style.height, "");
  const ohne = mail();
  ohne.view.hidden = true;
  ohne.mit();
  assert.equal(ohne.mp.style.height, "");
  const karte = mail();
  karte.doc.documentElement.setAttribute("mc-conv-card", "");
  karte.mit();
  assert.equal(karte.mp.style.height, "");
  assert.equal(karte.box.__mcShortFit, undefined);
});

test("Kurze Mail: offene Anhänge zählen nicht mit; wächst der Text, fällt die Höhe; ein Beobachter, Abbau", () => {
  const h = mail({ text: 400, anhang: 200 });
  h.box.setAttribute("mc-att-open", "");
  h.box.style.setProperty("--mc-att-extra", "150px");
  h.mit();
  assert.equal(h.mp.style.height, "416px");
  h.mdoc.body.scrollHeight = 900;
  h.mit();
  assert.equal(h.mp.style.height, "");
  assert.equal(h.beob.filter(b => b.an.includes(h.box)).length, 1);
  h.mdoc.body.scrollHeight = 400;
  h.mdoc.fire("load");
  h.lauf();
  assert.equal(h.mp.style.height, "416px");
  h.stop();
  assert.equal(h.mp.style.height, "");
  assert.equal(h.box.__mcShortFit, undefined);
  assert.equal(h.mdoc.listeners.length + h.iw.listeners.length, 0);
  h.lauf();
  assert.equal(h.mp.style.height, "");
});

function streifen(uri = "imap://x/1") {
  const context = neu();
  context.mailStripColor = (hell, fenster) => (hell ? "hell" : fenster);
  context.stripReach = () => {};
  context.stripReachReset = () => {};
  const root = el("html");
  const mdoc = el("doc", { documentElement: root, documentURI: uri });
  const mp = el("browser", { contentDocument: mdoc });
  const box = el("box");
  const doc = dokument({ messagepane: mp, messagepanebox: box });
  const dunkel = el("mq");
  let geaendert, getrennt = 0;
  doc.defaultView = el("window", {
    matchMedia: () => dunkel, getComputedStyle: () => ({ getPropertyValue: () => "grau" }),
    MutationObserver: class { constructor(f) { geaendert = f; } observe() {} disconnect() { getrennt++; } },
  });
  const farbe = () => root.style.getPropertyValue("--mc-strip-color");
  const stop = () => [...vm.runInContext("DOC_CLEANUPS", context)].forEach(f => f());
  return { context, doc, mp, box, root, dunkel, farbe, stop, mit: () => context.applyMailStrip(doc), wechsel: () => geaendert(), getrennt: () => getrennt };
}

test("Randstreifen: nur bei echten Mails außerhalb der Konversationskarten", () => {
  for (const uri of ["https://example.org/", "about:blank", "data:text/html,x"]) {
    const h = streifen(uri);
    h.mit();
    assert.deepEqual([h.mp.hasAttribute("mc-strip"), h.root.hasAttribute("data-mc-strip")], [false, false], uri);
  }
  const karte = streifen();
  karte.doc.documentElement.setAttribute("mc-conv-card", "");
  karte.mit();
  assert.equal(karte.mp.hasAttribute("mc-strip"), false);
});

test("Randstreifen: Fensterfarbe, folgt hell und dunkel; Abbau räumt Mail und Beobachter ab", () => {
  const h = streifen("mailbox:///x");
  h.mit();
  h.mit();
  assert.deepEqual([h.mp.hasAttribute("mc-strip"), h.root.hasAttribute("data-mc-strip"), h.farbe()], [true, true, "grau"]);
  h.box.setAttribute("data-mc-light", "");
  h.wechsel();
  assert.equal(h.farbe(), "hell");
  h.box.removeAttribute("data-mc-light");
  h.dunkel.fire("change");
  assert.equal(h.farbe(), "grau");
  assert.equal(h.dunkel.listeners.length, 1);
  h.stop();
  assert.deepEqual([h.mp.hasAttribute("mc-strip"), h.root.hasAttribute("data-mc-strip"), h.farbe(), h.dunkel.listeners.length, h.getrennt()], [false, false, "", 0, 1]);
});
