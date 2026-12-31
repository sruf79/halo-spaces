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

// Lauscher in der Fangphase stehen unter „Art!“: ab- und angemeldet werden müssen sie in derselben Phase
const art = (t, c) => (c === true ? `${t}!` : t);
const knoten = extra => ({
  lauscher: new Map(),
  addEventListener(t, f, c) { this.lauscher.set(art(t, c), [...(this.lauscher.get(art(t, c)) || []), f]); },
  removeEventListener(t, f, c) { this.lauscher.set(art(t, c), (this.lauscher.get(art(t, c)) || []).filter(x => x != f)); },
  feuere(t, e) { for (const f of [...(this.lauscher.get(`${t}!`) || []), ...(this.lauscher.get(t) || [])]) f(e); },
  zahl() { return [...this.lauscher.values()].flat().length; },
  ...extra,
});

function fenster({ side = true, rtl = false } = {}) {
  const box = { getBoundingClientRect: () => ({ width: 1200, right: 1200 }) };
  const details = { style: {}, parentElement: box, getBoundingClientRect: () => ({ width: parseFloat(details.style.width) || 500 }) };
  const splitter = knoten({});
  const list = { getBoundingClientRect: () => ({ left: 100, width: 400 }) };
  const byId = { "calendar-task-details-container": details, "calendar-task-view-splitter": splitter, "calendar-task-tree": list };
  const beobachter = [];
  const win = knoten({
    document: { getElementById: id => byId[id] || null, documentElement: { hasAttribute: a => a == "mc-task-side" && side } },
    getComputedStyle: () => ({ direction: rtl ? "rtl" : "ltr" }),
    setTimeout: f => f(),
    ResizeObserver: class {
      constructor(f) { this.f = f; beobachter.push(this); }
      observe(el) { this.el = el; }
      disconnect() { this.weg = true; }
    },
  });
  return { win, details, splitter, box, byId, beobachter };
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
    assert.equal(win.lauscher.get("mousemove!").length, 0);
      assert.equal(win.lauscher.get("mouseup!").length, 1); // nur der dauerhafte Merker bleibt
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
  assert.equal((win.lauscher.get("mouseup!") || []).length, 0);
  assert.equal("__mcTaskSideDown" in win, false);
  assert.equal("__mcTaskView" in splitter, false);
  assert.deepEqual(angewandt.map(a => [...a]), [["table"]]);
});

test("hookTaskView: Thunderbirds eigener Teiler merkt die Detailbreite ab 300 px, nur in der Kartenansicht und nach dem Drücken", () => {
  for (const [side, breite, soll] of [[true, 300, 300], [true, 299, undefined], [true, 512.4, 512], [false, 500, undefined]]) {
    prefs.delete(BREITE_PREF);
    const { win, details, splitter } = fenster({ side });
    details.getBoundingClientRect = () => ({ width: breite });
    context.hookTaskView(win, []);
    win.feuere("mouseup", {}); // ohne Drücken am Teiler nichts
    assert.equal(prefs.has(BREITE_PREF), false);
    splitter.lauscher.get("mousedown")[0](ereignis());
    splitter.lauscher.get("mouseup")[0]({});
    assert.equal(prefs.get(BREITE_PREF), soll, `${side} ${breite}`);
    assert.equal(details.__mcDragged, soll ? true : undefined);
    assert.equal("__mcDragging" in details, false);
    // außerhalb des Teilers losgelassen zählt auch
    prefs.delete(BREITE_PREF);
    splitter.lauscher.get("mousedown")[0](ereignis());
    win.feuere("mouseup", {});
    assert.equal(prefs.get(BREITE_PREF), soll);
  }
});

test("hookTaskView: Greifzone oben zieht wie der Teiler; Ziehen und Doppelklick halten die Ereignisse fest und rücken die Knöpfe nach", () => {
  const rufe = [];
  run("enhancer = {}");
  run("enhancer").sideEdgeUpdaters = [() => rufe.push("rand")];
  run("enhancer").offsetUpdaters = [() => rufe.push("versatz")];
  try {
    const { win, details, splitter } = fenster();
    context.hookTaskView(win, []);
    let fest = 0;
    splitter.feuere("mousedown", ereignis({ preventDefault: () => fest++, stopPropagation: () => fest++ }));
    assert.equal(fest, 2);
    win.feuere("mousemove", { screenX: 1030 });
    win.feuere("mouseup", {});
    assert.deepEqual(rufe, ["rand"]);
    splitter.feuere("dblclick", ereignis({ preventDefault: () => fest++ }));
    assert.equal(fest, 3);
    assert.deepEqual(rufe, ["rand", "versatz"]);
    details.style.width = undefined;
    win.__mcTaskSideDown({ button: 0, screenX: 1000 });
    win.feuere("mousemove", { screenX: 1030 });
    assert.equal(details.style.width, `${rest(430)}px`);
  } finally {
    run("enhancer = null");
  }
});

test("hookTaskView: ohne Breite nichts setzen; in der Kartenliste zählt deren Breite statt der Tabelle", () => {
  for (const leer of ["liste", "kasten"]) {
    prefs.delete(BREITE_PREF);
    const { win, details, splitter, box, byId } = fenster();
    if (leer == "liste") {
      byId["calendar-task-tree"] = { getBoundingClientRect: () => ({ left: 0, width: 0 }) };
    } else {
      box.getBoundingClientRect = () => ({ width: 0, right: 0 });
    }
    context.hookTaskView(win, []);
    splitter.feuere("dblclick", ereignis());
    assert.equal(details.style.width, undefined, leer);
    assert.equal(prefs.has(BREITE_PREF), false, leer);
  }
  const { win, details, splitter, byId } = fenster();
  byId.mcTaskCards = { getBoundingClientRect: () => ({ left: 200, width: 300 }) };
  win.document.documentElement.hasAttribute = a => a == "mc-task-side" || a == "mc-task-list";
  context.hookTaskView(win, []);
  splitter.feuere("mousedown", ereignis());
  win.feuere("mousemove", { screenX: 1000 });
  assert.equal(details.style.width, `${1200 - 200 - Math.max(MIN, 300) - 1}px`);
});

test("hookTaskView: die Ansicht wird sofort, bei Größenänderung und bei neuer Wahl angewandt; Fensterschluss meldet ab", () => {
  const an = [], ab = [];
  const { addObserver, removeObserver } = context.Services.prefs;
  context.Services.prefs.addObserver = (p, o) => an.push([p, o]);
  context.Services.prefs.removeObserver = (p, o) => ab.push([p, o]);
  let gefolgt = 0;
  context.syncTaskListFilter = () => gefolgt++;
  try {
    const { win, box, beobachter } = fenster();
    const restorers = [];
    angewandt = [];
    context.hookTaskView(win, restorers);
    assert.equal(angewandt.length, 1);
    assert.equal(beobachter[0].el, box);
    beobachter[0].f();
    assert.equal(angewandt.length, 2);
    an[0][1]();
    assert.deepEqual([angewandt.length, gefolgt], [3, 1]);
    win.feuere("unload", {});
    assert.deepEqual(ab, an);
    restorers[0]();
    assert.equal(beobachter[0].weg, true);
    assert.equal(ab.length, 2);
  } finally {
    Object.assign(context.Services.prefs, { addObserver, removeObserver });
    context.syncTaskListFilter = () => {};
  }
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

test("hookTaskView: fehlen Details oder Teiler, passiert nichts; ohne sichtbare Liste keine Breite", () => {
  for (const id of ["calendar-task-details-container", "calendar-task-view-splitter"]) {
    const { win, splitter } = fenster();
    const get = win.document.getElementById;
    win.document.getElementById = x => (x == id ? null : get(x));
    const restorers = [];
    context.hookTaskView(win, restorers);
    assert.equal(restorers.length, 0, id);
    assert.equal(splitter.zahl(), 0, id);
  }
  for (const ohne of ["calendar-task-tree", "box"]) {
    prefs.delete(BREITE_PREF);
    const { win, details, splitter } = fenster();
    if (ohne == "box") {
      details.parentElement.getBoundingClientRect = () => ({ width: 0, right: 0 });
    } else {
      const get = win.document.getElementById;
      win.document.getElementById = x => (x == ohne ? { getBoundingClientRect: () => ({ left: 0, width: 0 }) } : get(x));
    }
    context.hookTaskView(win, []);
    splitter.feuere("dblclick", ereignis());
    assert.equal(details.style.width, undefined, ohne);
    assert.equal(prefs.has(BREITE_PREF), false, ohne);
  }
});

test("hookTaskView: nach Ziehen an Thunderbirds Teiler wird die Breite erst ab 300 px gemerkt", () => {
  for (const [breite, gemerkt] of [[299, false], [300, true]]) {
    prefs.delete(BREITE_PREF);
    const { win, details, splitter } = fenster();
    context.hookTaskView(win, []);
    splitter.feuere("mousedown", ereignis({ button: 2 }));
    details.style.width = `${breite}px`;
    win.feuere("mouseup", {});
    assert.equal(prefs.get(BREITE_PREF), gemerkt ? breite : undefined);
    assert.equal(details.__mcDragged, gemerkt ? true : undefined);
  }
});
