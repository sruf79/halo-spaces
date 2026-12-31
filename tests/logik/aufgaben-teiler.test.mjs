// Aufgaben: Teiler zwischen Kartenliste und Details (Ziehen, Doppelklick, Abbau) und ein schon offenes Aufgabenfenster
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context, prefs } = lade();
const run = code => vm.runInContext(code, context);
const [MIN, MAX, DEF, BREITE_PREF, LISTE_PREF] = run("[TASK_LIST_MIN, TASK_LIST_MAX, LIST_WIDTH_DEFAULT, TASK_DETAILS_WIDTH_PREF, LIST_WIDTH_PREF]");
let angewandt = [];
context.applyTaskView = (win, ...rest) => angewandt.push(rest);
context.syncTaskListFilter = () => {};

const knoten = extra => ({
  lauscher: new Map(),
  addEventListener(t, f) { this.lauscher.set(t, [...(this.lauscher.get(t) || []), f]); },
  removeEventListener(t, f) { this.lauscher.set(t, (this.lauscher.get(t) || []).filter(x => x != f)); },
  feuere(t, e) { for (const f of this.lauscher.get(t) || []) f(e); },
  zahl() { return [...this.lauscher.values()].flat().length; },
  ...extra,
});

function fenster({ side = true, rtl = false } = {}) {
  const box = { getBoundingClientRect: () => ({ width: 1200, right: 1200 }) };
  const details = { style: {}, parentElement: box, getBoundingClientRect: () => ({ width: parseFloat(details.style.width) || 500 }) };
  const splitter = knoten({});
  const list = { getBoundingClientRect: () => ({ left: 100, width: 400 }) };
  const byId = { "calendar-task-details-container": details, "calendar-task-view-splitter": splitter, "calendar-task-tree": list };
  const win = knoten({
    document: { getElementById: id => byId[id] || null, documentElement: { hasAttribute: a => a == "mc-task-side" && side } },
    getComputedStyle: () => ({ direction: rtl ? "rtl" : "ltr" }),
    setTimeout: f => f(),
    ResizeObserver: class { observe() {} disconnect() { this.weg = true; } },
  });
  return { win, details, splitter };
}
const ereignis = extra => ({ button: 0, screenX: 1000, preventDefault() {}, stopPropagation() {}, ...extra });
// Details nehmen den Rest rechts der Liste (Teiler 1 px)
const rest = liste => 1200 - 100 - liste - 1;

test("hookTaskView: Ziehen am Teiler hält die Liste zwischen Mindest- und Höchstbreite, rechts nach links gespiegelt", () => {
  for (const [rtl, dx, liste] of [[false, 30, 430], [false, -9999, MIN], [false, 9999, MAX], [true, 30, 370]]) {
    const { win, details, splitter } = fenster({ rtl });
    context.hookTaskView(win, []);
    splitter.feuere("mousedown", ereignis());
    win.feuere("mousemove", { screenX: 1000 + dx });
    assert.equal(details.style.width, `${Math.max(300, rest(liste))}px`, `${rtl} ${dx}`);
    win.feuere("mouseup", {});
    assert.equal(win.lauscher.get("mousemove").length, 0);
    // die gezogene Breite wird gemerkt
    assert.equal(prefs.get(BREITE_PREF), parseFloat(details.style.width));
    assert.equal(details.__mcDragged, true);
    assert.equal("__mcDragging" in details, false);
  }
});

test("hookTaskView: ohne Kartenansicht oder mit rechter Taste greift der eigene Teiler nicht", () => {
  for (const [opt, e] of [[{ side: false }, ereignis()], [{}, ereignis({ button: 2 })]]) {
    prefs.delete(BREITE_PREF);
    const { win, details, splitter } = fenster(opt);
    context.hookTaskView(win, []);
    splitter.feuere("mousedown", e);
    win.feuere("mousemove", { screenX: 1100 });
    splitter.feuere("dblclick", e.button ? ereignis({ preventDefault() {} }) : e);
    if (opt.side === false) {
      assert.equal(details.style.width, undefined);
      assert.equal(prefs.has(BREITE_PREF), false);
    }
  }
});

test("hookTaskView: Doppelklick stellt die Listenbreite der Mail bzw. die Standardbreite her", () => {
  for (const [merk, liste] of [[undefined, DEF], [350, 350]]) {
    prefs.delete(LISTE_PREF);
    if (merk) {
      prefs.set(LISTE_PREF, merk);
    }
    const { win, details, splitter } = fenster();
    context.hookTaskView(win, []);
    splitter.feuere("dblclick", ereignis());
    const want = Math.max(MIN, Math.min(MAX, liste));
    assert.equal(details.style.width, `${Math.max(300, rest(want))}px`);
    assert.equal(prefs.get(BREITE_PREF), Math.max(300, rest(want)));
  }
});

test("hookTaskView: nur einmal gehängt; Abbau nimmt alle Lauscher mit und stellt die Tabelle her", () => {
  const { win, splitter } = fenster();
  const restorers = [];
  context.hookTaskView(win, restorers);
  context.hookTaskView(win, restorers);
  assert.equal(restorers.length, 1);
  angewandt = [];
  restorers[0]();
  assert.equal(splitter.zahl(), 0);
  assert.equal((win.lauscher.get("mouseup") || []).length, 0);
  assert.equal("__mcTaskSideDown" in win, false);
  assert.equal("__mcTaskView" in splitter, false);
  assert.deepEqual(angewandt.map(a => [...a]), [["table"]]);
});

test("openTaskWindow: ein schon offenes Fenster derselben Aufgabe kommt nach vorn; lädt das neue nie, gibt es null", async () => {
  let fokus = 0, geoeffnet = 0;
  const offen = { closed: false, focus: () => fokus++ };
  const item = { calendar: { id: "k" }, hashId: "h" };
  run("TASK_WINDOWS").set("k:h", offen);
  const main = { openDialog: () => { geoeffnet++; return { closed: true, location: { href: "about:blank" } }; }, setTimeout: f => setImmediate(f) };
  assert.equal(await context.openTaskWindow(main, item), offen);
  assert.deepEqual([fokus, geoeffnet], [1, 0]);
  offen.closed = true;
  assert.equal(await context.openTaskWindow(main, item), null);
  assert.equal(geoeffnet, 1);
  assert.equal(run("TASK_WINDOWS").has("k:h"), false);
});
