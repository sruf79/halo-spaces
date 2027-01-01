// Ziehen an den Trennlinien und kleine Helfer der Toolbar-Zeile (api/grundlagen.js) mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const hole = (name, opt) => {
  const g = lade(opt);
  return { g, f: vm.runInContext(name, g.context) };
};

const ziehen = (side, startHidden) => {
  const hoerer = {}, protokoll = [];
  const win = { addEventListener: (t, fn) => (hoerer[t] = fn), removeEventListener: t => delete hoerer[t] };
  const root = { style: { cursor: "auto" }, setPointerCapture() {}, releasePointerCapture() {} };
  const pane = { side, hidden: () => startHidden, width: () => 200, threshold: () => 100,
    setHidden: h => protokoll.push(["aus", h]), setWidth: w => protokoll.push(["breite", w]), done: h => protokoll.push(["fertig", h]) };
  const { f } = hole("dragPane");
  f({ button: 0, clientX: 500, pointerId: 1, currentTarget: { ownerDocument: { defaultView: win, documentElement: root } } }, pane);
  const zu = x => hoerer.pointermove({ clientX: x, buttons: 1 });
  return { zu, hoerer, protokoll, root };
};

test("dragPane links: unter der Schwelle weg, zurückgezogen wieder da, am Ende alles abgemeldet", () => {
  const { zu, hoerer, protokoll, root } = ziehen("left", false);
  assert.equal(root.style.cursor, "col-resize");
  zu(550);
  zu(350);
  zu(340);
  zu(450);
  hoerer.pointerup();
  assert.deepEqual(protokoll, [["breite", 250], ["aus", true], ["aus", false], ["breite", 150], ["fertig", false]]);
  assert.equal(root.style.cursor, "auto");
  assert.deepEqual(Object.keys(hoerer), []);
});

test("dragPane rechts gespiegelt, aus der ausgeblendeten Lage; losgelassene Taste beendet", () => {
  const { zu, hoerer, protokoll } = ziehen("right", true);
  zu(450);
  zu(350);
  hoerer.pointermove({ clientX: 350, buttons: 0 });
  assert.deepEqual(protokoll, [["aus", false], ["breite", 150], ["fertig", false]]);
});

test("dragPane und blockNativeSplitter: nur die linke Taste", () => {
  const { f: drag } = hole("dragPane");
  drag({ button: 2 }, null);
  const { f: block } = hole("blockNativeSplitter");
  let n = 0;
  block({ button: 2, preventDefault: () => n++, stopImmediatePropagation: () => n++ });
  block({ button: 0, preventDefault: () => n++, stopImmediatePropagation: () => n++ });
  assert.equal(n, 2);
});

test("setVar schreibt nur bei geändertem Wert", () => {
  const { f } = hole("setVar");
  let wert = "1px", n = 0;
  const el = { style: { getPropertyValue: () => wert, setProperty: (_, v) => { wert = v; n++; } } };
  f(el, "--x", "1px");
  f(el, "--x", "2px");
  f(null, "--x", "2px");
  assert.equal(n, 1);
});

test("rowTail: am Mac 0, sonst der Rest rechts der Knopfleiste", () => {
  const doc = (rechts, inhalt) => ({ getElementById: id => ({ getBoundingClientRect: () =>
    ({ width: 500, right: id == "unifiedToolbarContainer" ? rechts : inhalt }) }) });
  assert.equal(hole("rowTail").f(doc(800, 700)), 0);
  const { f } = hole("rowTail", { os: "Linux" });
  assert.equal(f(doc(800, 699.6)), 100);
  assert.equal(f(doc(700, 800)), 0);
  assert.equal(f({ getElementById: () => null }), 0);
});

test("tabStopEnsure: nur wenn der Tab-Stopp verloren ging, auf den ersten bedienbaren Knopf", () => {
  const { f } = hole("tabStopEnsure");
  const li = ({ stop = false, skip = false, aus = false } = {}) => ({
    querySelector: s => (s.includes("tabindex") ? stop && {} : {}), classList: { contains: () => skip }, hasAttribute: () => aus,
  });
  const a = li({ skip: true }), b = li({ aus: true }), c = li();
  f([a, b, c], false);
  assert.equal(c.tabIndex, undefined);
  f([a, b, c], true);
  assert.deepEqual([a.tabIndex, b.tabIndex, c.tabIndex], [undefined, undefined, 0]);
  const d = li(), e = li({ stop: true });
  f([d, e], true);
  assert.equal(d.tabIndex, undefined);
});

test("searchBusy und searchInputOf: Text im Schattenfeld oder Kapseln", () => {
  const { f: busy } = hole("searchBusy");
  const li = (wert, kapseln) => ({ querySelector: s => {
    if (s == "global-search-bar[mc-caps]") return kapseln ? {} : null;
    return s == "input" ? null : { shadowRoot: { querySelector: () => ({ value: wert }) } };
  } });
  assert.equal(busy(null), false);
  assert.equal(busy(li("  ", false)), false);
  assert.equal(busy(li("abc", false)), true);
  assert.equal(busy(li("", true)), true);
});

test("leadSpacer: nur ein vorn stehender Abstandhalter, sonst Merkmal mc-no-lead", () => {
  const { f } = hole("leadSpacer");
  const li = (id, hidden = false) => ({ hidden, getAttribute: () => id });
  const inhalt = children => {
    const c = { children, merkmal: null, ownerDocument: { defaultView: { getComputedStyle: () => ({ display: "block" }) } },
      toggleAttribute: (_, an) => (c.merkmal = an) };
    return c;
  };
  const vorn = li("spacer");
  const a = inhalt([li("x", true), vorn, li("y")]);
  assert.equal(f(a), vorn);
  assert.equal(a.merkmal, false);
  const b = inhalt([li("y"), li("spacer")]);
  assert.equal(f(b), null);
  assert.equal(b.merkmal, true);
  assert.equal(f(null), null);
});
