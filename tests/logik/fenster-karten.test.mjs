// Fenster und Rückfragen (implementation.js): Kartenfenster, Fensterknöpfe, Knopfreihe unter Windows, Kachel im
// Fenster, Aufräumer je Fenster, Schlüsselassistent – mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

const j = x => JSON.parse(JSON.stringify(x));

function kartenfenster({ os, unter = false, hoch = 0 } = {}) {
  const { context } = lade(os ? { os } : {});
  context.log = () => {};
  const doc = dokument();
  doc.body = el("body");
  doc.querySelector = s => doc.body.children.find(c => `.${c.className}` == s) ?? null;
  const timer = [], groesser = [];
  const root = doc.documentElement;
  root.scrollHeight = 500 + hoch;
  const win = el("window", {
    document: doc, innerHeight: 500, browsingContext: unter ? { parent: {} } : {},
    windowUtils: { AGENT_SHEET: 1, loadSheetUsingURIString() {} },
    setTimeout: (fn, ms) => timer.push([ms, fn]), resizeBy: (x, y) => groesser.push(y),
  });
  return { context, doc, root, win, timer, groesser };
}

test("Kartenfenster nur am Mac und nur als eigenes Fenster: Titelleiste weg, Fensterknöpfe einmal", () => {
  for (const o of [{ os: "WINNT" }, { unter: true }]) {
    const h = kartenfenster(o);
    h.context.cardWindow(h.win);
    assert.equal(h.root.attrs.size, 0);
  }
  const h = kartenfenster();
  h.context.cardWindow(h.win);
  h.context.cardWindow(h.win);
  h.context.cardWindowButtons(h.win);
  assert.deepEqual([...h.root.attrs.keys()], ["customtitlebar", "chromemargin", "mc-card-window"]);
  assert.deepEqual(h.doc.body.children.map(c => [c.className, c.children[0].className]), [["mc-card-buttons", "mc-card-buttonbox"]]);
});

test("Kartenfenster: nach dem Laden um das Fehlende verlängert, zusammen höchstens 40 px", () => {
  const lauf = (hoch, schritte) => {
    const h = kartenfenster({ hoch });
    h.context.cardWindow(h.win);
    h.win.fire("load");
    assert.deepEqual(h.timer.map(t => t[0]), [50, 400, 1200]);
    h.timer.slice(0, schritte).forEach(([, fn]) => fn());
    return h.groesser;
  };
  assert.deepEqual(lauf(20, 3), [20, 20]);
  assert.deepEqual(lauf(41, 3), []);
  assert.deepEqual(lauf(0, 3), []);
});

function knopfreihe({ os = "WINNT", url = "chrome://global/content/commonDialog.xhtml" } = {}) {
  const { context } = lade({ os });
  const box = el("box");
  const knopf = name => el("button", { name });
  const accept = knopf("ok"), cancel = knopf("abbrechen"), extra1 = knopf("nicht"), spacer = el("spacer", { name: "luecke" });
  const vor = function (n) {
    const p = this.parentNode;
    n.remove();
    n.parentNode = p;
    p.children.splice(p.children.indexOf(this), 0, n);
  };
  for (const k of [accept, cancel, extra1, spacer]) {
    k.before = vor;
    Object.defineProperty(k, "previousElementSibling", { get: () => box.children[box.children.indexOf(k) - 1] });
    k.compareDocumentPosition = o => (box.children.indexOf(o) < box.children.indexOf(k) ? 2 : 4);
  }
  spacer.setAttribute("hidden", "true");
  spacer.setAttribute("flex", "0");
  box.append(spacer, accept, extra1, cancel); // so richtet dialog.js sie unter Windows ein
  box.sel[".button-spacer"] = spacer;
  const dlg = el("dialog", { shadowRoot: { querySelector: () => box }, getButton: n => ({ accept, cancel, extra1 })[n] });
  const beobachter = [];
  const win = {
    location: { href: url }, browsingContext: {}, document: { querySelector: () => dlg }, Node: { DOCUMENT_POSITION_PRECEDING: 2 },
    MutationObserver: class { constructor(f) { this.f = f; } observe() { beobachter.push(this.f); } },
  };
  context.dialogExtraLeft(win);
  context.dialogExtraLeft(win);
  return { spacer, beobachter, namen: () => box.children.map(c => c.name) };
}

test("Knopfreihe unter Windows: dritter Knopf links vom Zwischenraum, Abbrechen vor OK, nach Umbau erneut", () => {
  const h = knopfreihe();
  assert.deepEqual(h.namen(), ["nicht", "luecke", "abbrechen", "ok"]);
  assert.equal(h.spacer.getAttribute("flex"), "1");
  assert.equal(h.spacer.hasAttribute("hidden"), false);
  assert.equal(h.beobachter.length, 1);
  h.spacer.setAttribute("flex", "0");
  h.beobachter[0]();
  assert.equal(h.spacer.getAttribute("flex"), "1");
});

test("Knopfreihe: am Mac und in anderen Fenstern unberührt", () => {
  for (const o of [{ os: "Darwin" }, { url: "chrome://messenger/content/messenger.xhtml" }]) {
    const h = knopfreihe(o);
    assert.deepEqual(h.namen(), ["luecke", "ok", "nicht", "abbrechen"]);
    assert.equal(h.beobachter.length, 0);
  }
});

test("Kachel des äußeren Fensters: Seiten im Fenster verweisen darauf; Abbau nimmt den Verweis weg", () => {
  const { context } = lade();
  const kachel = {};
  const top = { gDialogBox: kachel };
  const win = { browsingContext: { topChromeWindow: top } };
  const restorers = [];
  context.shareDialogBox(win, restorers);
  context.shareDialogBox(win, restorers);
  assert.equal(restorers.length, 1);
  assert.equal(win.gDialogBox, kachel);
  win.browsingContext.topChromeWindow = win;
  assert.equal(win.gDialogBox, undefined);
  restorers[0]();
  assert.equal("gDialogBox" in win, false);
  const eigene = { gDialogBox: 1 };
  context.shareDialogBox(eigene, restorers);
  assert.equal(eigene.gDialogBox, 1);
});

test("Kachel im Fenster: Rückfragen nacheinander; Behälter geht zu und wird abgebaut", async () => {
  const { context } = lade();
  const offen = [];
  context.ChromeUtils.importESModule = () => ({ SubDialogManager: class {
    static ORDER_QUEUE = 1;
    open(uri, opt) {
      offen.push([uri, opt.closedCallback]);
      return uri != "kaputt";
    }
  } });
  const doc = dokument();
  const haupt = el("body");
  doc.body = haupt;
  doc.createElementNS = (ns, tag) => el(tag, { open: false, showModal() { this.open = true; }, close() { this.open = false; } });
  const win = { document: doc };
  const restorers = [];
  context.installDialogBox(win, restorers);
  const box = win.gDialogBox, host = haupt.children[0];
  context.installDialogBox(win, restorers);
  assert.equal(restorers.length, 1);
  const a = box.open("a"), b = box.open("b");
  await new Promise(r => setImmediate(r));
  assert.deepEqual([offen.map(o => o[0]), box.isOpen, host.open], [["a"], true, true]);
  offen[0][1]();
  await a;
  await new Promise(r => setImmediate(r));
  assert.deepEqual(offen.map(o => o[0]), ["a", "b"]);
  offen[1][1]();
  await b;
  assert.deepEqual([box.isOpen, host.open], [false, false]);
  await box.open("kaputt"); // öffnet nicht: trotzdem wieder frei
  assert.equal(box.isOpen, false);
  restorers[0]();
  assert.equal(win.gDialogBox, undefined);
  assert.equal(haupt.children.length, 0);
});

test("Aufräumer je Fenster: beim Schließen laufen die eigenen und fallen aus der gemeinsamen Liste", () => {
  const { context } = lade();
  const win = el("window"), alle = new Set(), lief = [];
  const sammlung = context.fensterAufraeumer(win, alle);
  const fremd = () => lief.push("fremd"), weg = () => lief.push("weg");
  alle.add(fremd);
  sammlung.add(() => { throw new Error("x"); }).add(() => lief.push("eigen")).add(weg);
  assert.equal(sammlung.delete(weg), true);
  assert.equal(alle.size, 3);
  win.fire("unload");
  assert.deepEqual(lief, ["eigen"]);
  assert.deepEqual([...alle], [fremd]);
});

test("Schlüsselassistent: Rahmen auf 1 px und neu messen, auch nach einem Wechsel; ohne Unterdialog nichts", () => {
  const { context } = lade();
  const timer = [], gemessen = [];
  const top = { _frame: { style: {} }, _box: { style: { minHeight: "9px" } }, resizeVertically: () => gemessen.push(top._frame.style.height) };
  let wechsel, getrennt = 0;
  const win = el("window", { arguments: [{ gSubDialog: { _topDialog: top } }], document: dokument(), setTimeout: (fn, ms) => timer.push(fn) });
  win.MutationObserver = class { constructor(f) { wechsel = f; } observe() {} disconnect() { getrennt++; } };
  context.keyWizardFitHeight({ arguments: [{}] });
  context.keyWizardFitHeight(win);
  timer.shift()();
  assert.deepEqual([gemessen, top._box.style.minHeight], [["1px"], ""]);
  wechsel(); // während des eigenen Messens
  timer.pop()();
  assert.equal(gemessen.length, 1);
  timer.shift()(); // Sperre gelöst
  wechsel();
  timer.shift()();
  assert.equal(gemessen.length, 2);
  win.fire("unload");
  assert.equal(getrennt, 1);
});

test("Kachel im Fenster: wird der Inhalt breiter oder höher, wachsen Rahmen und Kachel mit", () => {
  const { context } = lade();
  context.ChromeUtils.importESModule = () => ({ SubDialogManager: class {} });
  const doc = dokument();
  doc.body = el("body");
  const win = el("window", { document: doc });
  context.installDialogBox(win, []);
  const host = doc.body.children[0];
  const root = el("html", { scrollWidth: 500, scrollHeight: 300 });
  const overlay = el("vbox");
  let sichtbar = 500, messen;
  const frame = el("browser", {
    isConnected: true, clientWidth: 400, clientHeight: 250, getBoundingClientRect: () => ({ width: sichtbar }),
    contentWindow: { ResizeObserver: class { constructor(f) { messen = f; } observe() {} } },
    contentDocument: { documentElement: root },
  });
  frame.style.width = "400px";
  host.fire("dialogopen", { detail: { dialog: { _frame: frame, _overlay: overlay } } });
  assert.equal(frame.style.width, "500px");
  assert.equal(root.hasAttribute("mc-narrow"), false);
  assert.equal(overlay.style.getPropertyValue("--subdialog-inner-height"), "300px");
  sichtbar = 320; // schmales Fenster: Text bricht um
  messen();
  assert.equal(root.hasAttribute("mc-narrow"), true);
  frame.isConnected = false;
  win.fire("resize");
  assert.equal(win.listeners.length, 0);
});
