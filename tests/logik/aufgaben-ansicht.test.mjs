// Aufgaben: Ansichtsfilter, Liste neben Details, Spalten, erneutes Verbinden der Aufgabenliste (aufgaben.js,
// aufgabenkarten.js) und Rollbalken-Einstellung (oberflaeche.js), nur mit erfundenen Daten
// Aufgaben (aufgabeninfo.js): Archiv-Haken (Filter, Menüeintrag, Taste A) und Teiler der Kartenansicht – Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import vm from "node:vm";
import { dokument, el } from "./dom-attrappe.mjs";

const n = x => JSON.parse(JSON.stringify(x));
const COLS = "extensions.mailcards.taskTableColumns";

test("Aufgaben: unbekannte gemerkte Ansicht gilt als „Open“", () => {
  const h = lade();
  assert.equal(h.taskListKey(), "all");
  h.prefs.set("extensions.mailcards.taskList", "completed");
  assert.equal(h.taskListKey(), "completed");
  h.prefs.set("extensions.mailcards.taskList", "quatsch");
  assert.equal(h.taskListKey(), "all");
});

test("Aufgaben: je Ansicht ein Filter samt Kanban-Fassung, nur „Archived“ zeigt Archiviertes", () => {
  const { defineTaskLists } = lade();
  const filter = new Map();
  const win = {
    calFilter: class { defineFilter(name, props) { filter.set(name, props); } },
    calFilterProperties: class {},
  };
  const P = win.calFilterProperties.prototype;
  ["FILTER_DATE_ALL", "FILTER_OCCURRENCES_PAST_AND_NEXT", "FILTER_STATUS_INCOMPLETE", "FILTER_STATUS_IN_PROGRESS",
    "FILTER_STATUS_COMPLETED_TODAY", "FILTER_STATUS_COMPLETED_BEFORE", "FILTER_STATUS_CANCELLED", "FILTER_DUE_PAST",
    "FILTER_DUE_TODAY", "FILTER_DUE_FUTURE", "FILTER_DUE_ALL"].forEach((k, i) => (P[k] = 1 << i));
  assert.equal(defineTaskLists(win), true);
  assert.equal(filter.size, 14);
  for (const props of filter.values()) {
    assert.deepEqual([props.start, props.end, props.occurrences],
      [P.FILTER_DATE_ALL, P.FILTER_DATE_ALL, P.FILTER_OCCURRENCES_PAST_AND_NEXT]);
  }
  assert.equal(defineTaskLists({ calFilter: win.calFilter }), false);
  const offen = P.FILTER_STATUS_INCOMPLETE | P.FILTER_STATUS_IN_PROGRESS;
  const zu = P.FILTER_STATUS_COMPLETED_TODAY | P.FILTER_STATUS_COMPLETED_BEFORE | P.FILTER_STATUS_CANCELLED;
  assert.equal(filter.get("mcTasks-all").status, offen);
  assert.equal(filter.get("mcTasks-all-board").status, offen | zu);
  assert.equal(filter.get("mcTasks-progress-board").status, offen);
  assert.equal(filter.get("mcTasks-today").due, P.FILTER_DUE_PAST | P.FILTER_DUE_TODAY);
  const archiviert = { isTodo: () => true, getProperty: () => "1" }, normal = { isTodo: () => true, getProperty: () => null };
  for (const [name, props] of filter) {
    const archiv = name.startsWith("mcTasks-archived");
    assert.equal(props.onfilter.mcArchived, archiv, name);
    if (archiv) {
      assert.equal(props.onfilter(archiviert, true), true);
      assert.equal(props.onfilter(normal, true), false);
    } else {
      assert.ok(!props.onfilter(archiviert, true), name);
    }
  }
  assert.equal(filter.get("mcTasks-important").onfilter({ ...normal, priority: 1 }, true), true);
  assert.equal(filter.get("mcTasks-important").onfilter({ ...normal, priority: 5 }, true), false);
  assert.equal(filter.get("mcTasks-important").onfilter({ ...normal, priority: 0 }, true), false);
  assert.equal(defineTaskLists({}), false);
});

test("Aufgaben: nach dem Ansichtswechsel folgt der eigene Filter, fremde Filter bleiben", () => {
  const h = lade();
  let wert = "mcTasks-all";
  const gesetzt = [];
  const win = { document: { getElementById: () => ({ getAttribute: () => wert }) }, taskViewUpdate: v => gesetzt.push(v) };
  h.syncTaskListFilter(win);
  h.prefs.set("extensions.mailcards.taskView", "board");
  h.syncTaskListFilter(win);
  wert = "all";
  h.syncTaskListFilter(win);
  assert.deepEqual(gesetzt, ["mcTasks-all-board"]);
});

// Fenster des Aufgabenbereichs: Breite width, Spalten der Tabelle
function fenster(width, spalten) {
  const el = () => {
    const attrs = new Map();
    return { dataset: {}, attrs, style: { height: "", width: "", removeProperty(k) { this[k] = ""; }, getPropertyValue: () => "" },
      setAttribute: (k, v) => attrs.set(k, v), getAttribute: k => attrs.get(k) ?? null, hasAttribute: k => attrs.has(k),
      toggleAttribute: (k, on) => (on ? attrs.set(k, "") : attrs.delete(k)) };
  };
  const cols = spalten.map(name => ({ hidden: false, getAttribute: () => name }));
  const box = { width, getBoundingClientRect() { return { width: this.width }; } };
  const tree = Object.assign(el(), { parentElement: box, querySelectorAll: () => cols });
  const splitter = el(), details = el(), root = el();
  const ids = { "calendar-task-tree": tree, "calendar-task-view-splitter": splitter, "calendar-task-details-container": details };
  return { win: { document: { documentElement: root, getElementById: id => ids[id] || null } }, cols, box, splitter, details, root,
    sichtbar: () => cols.filter(c => !c.hidden).map(c => c.getAttribute()) };
}

test("Aufgaben: Liste zeigt drei Spalten, die Tabellenauswahl wird gemerkt und zurückgeholt", () => {
  const h = lade();
  const f = fenster(1000, ["completed", "title", "priority", "dueDate"]);
  h.applyTaskView(f.win, "list");
  assert.deepEqual(f.sichtbar(), ["completed", "title", "dueDate"]);
  assert.deepEqual(n(JSON.parse(h.prefs.get(COLS))), ["completed", "title", "priority", "dueDate"]);
  h.applyTaskView(f.win, "table");
  assert.deepEqual(f.sichtbar(), ["completed", "title", "priority", "dueDate"]);
  // nach einem Neustart stehen schon die Listenspalten da: die gemerkte Tabelle bleibt
  const neu = fenster(1000, ["completed", "title", "dueDate"]);
  h.applyTaskView(neu.win, "list");
  assert.deepEqual(n(JSON.parse(h.prefs.get(COLS))), ["completed", "title", "priority", "dueDate"]);
});

test("Aufgaben: Details stehen ab genug Breite daneben, sonst darunter; ohne Breite bleibt alles", () => {
  const h = lade({ prefs: { "extensions.mailcards.taskDetailsWidth": 400 } });
  const f = fenster(760, ["title"]);
  f.details.style.height = "220px";
  h.applyTaskView(f.win, "list");
  assert.deepEqual([f.root.hasAttribute("mc-task-side"), f.details.style.width, f.details.style.height, f.splitter.getAttribute("orient")],
    [true, "400px", "", "horizontal"]);
  f.box.width = 0;
  h.applyTaskView(f.win, "board");
  assert.equal(f.root.hasAttribute("mc-task-side"), true);
  f.box.width = 1200;
  h.applyTaskView(f.win, "board");
  assert.deepEqual([f.root.hasAttribute("mc-task-board"), f.root.hasAttribute("mc-task-side"), f.details.style.width, f.details.style.height,
    f.splitter.getAttribute("orient")], [true, false, "", "220px", "vertical"]);
  f.box.width = 500;
  h.applyTaskView(f.win, "list");
  assert.equal(f.root.hasAttribute("mc-task-side"), false);
  h.applyTaskView({ document: { getElementById: () => null } });
});

test("Aufgaben: gewählte Ansicht wird gespeichert", () => {
  const h = lade();
  h.setTaskView({ document: { getElementById: () => null } }, "board");
  assert.equal(h.prefs.get("extensions.mailcards.taskView"), "board");
});

test("Aufgaben: beim Wiederanzeigen verbindet sich die Liste neu, beim ersten Mal und nach dem Abschalten nicht", () => {
  const { relinkTaskTree } = lade();
  let neu = 0;
  const proto = { setTree(t) { this.tree = t; return "orig"; } };
  const view = Object.create(proto);
  const orig = proto.setTree;
  const zeitgeber = [], zurueck = [];
  const win = { document: { getElementById: () => ({ mTreeView: view }) }, setTimeout: f => zeitgeber.push(f) };
  relinkTaskTree(win, zurueck);
  relinkTaskTree(win, zurueck);
  assert.equal(zurueck.length, 1);
  const baum = { isInitialized: true, refresh: () => neu++ };
  assert.equal(view.setTree(baum), "orig");
  view.setTree(baum); // schon verbunden
  view.setTree(null);
  view.setTree({ isInitialized: false });
  zeitgeber.splice(0).forEach(f => f());
  assert.equal(neu, 0); // inzwischen ein anderer Baum
  view.tree = null;
  view.setTree(baum);
  zeitgeber.splice(0).forEach(f => f());
  assert.equal(neu, 1);
  zurueck[0]();
  assert.equal(proto.setTree, orig);
});

test("Rollbalken: unter Windows zählt „immer anzeigen“, unter Linux und ohne Wert nichts", () => {
  for (const [wert, soll] of [[0, "Always"], [1, null], [undefined, null]]) {
    const h = lade({ os: "WINNT" });
    let zu = 0;
    h.context.Cc = { "@mozilla.org/windows-registry-key;1": { createInstance: () => ({ open() {}, close: () => zu++,
      readIntValue: () => {
        if (wert === undefined) {
          throw new Error("fehlt");
        }
        return wert;
      } }) } };
    assert.equal(h.Rollbalken.einstellung(), soll);
    assert.equal(zu, 1);
  }
  assert.equal(lade({ os: "Linux" }).Rollbalken.einstellung(), null);
});

// ---- Archiv-Haken und Teiler der Kartenansicht (eigener Block, eigene Helfer)
{
const j = x => JSON.parse(JSON.stringify(x));

function archiv() {
  const { context } = lade();
  context.isTaskArchived = t => !!t?.archiv;
  const gelaufen = [];
  context.archiveTasks = async (w, tasks, on) => gelaufen.push([tasks.map(t => t.id), on]);
  const menu = el("menupopup"), mark = el("menuitem"), nach = el("menuitem"), tree = el("tree");
  menu.append(mark, nach);
  const proto = { propertyFilter: item => !item.weg };
  let auswahl = [];
  const win = {
    document: dokument({ "taskitem-context-menu": menu, "calendar-context-markcompleted": mark, "calendar-task-tree": tree }),
    calFilter: { prototype: proto },
    getSelectedTasks: () => auswahl,
  };
  const restorers = [];
  const original = proto.propertyFilter;
  context.hookTaskArchive(win, restorers);
  context.hookTaskArchive(win, restorers);
  return { context, win, menu, mark, tree, proto, original, restorers, gelaufen, waehle: a => (auswahl = a), eintrag: () => menu.children[1] };
}
const t = (id, archiv = false, readOnly = false) => ({ id, archiv, calendar: { readOnly } });

test("Archiv: archivierte Aufgaben nur in der Ansicht „Archived“", () => {
  const { proto } = archiv();
  const filter = (item, mcArchived) => proto.propertyFilter.call({ mFilterProperties: { onfilter: { mcArchived } } }, item);
  assert.equal(filter(t(1)), true);
  assert.equal(filter(t(2, true)), false);
  assert.equal(filter(t(3, true), true), true);
  assert.equal(filter({ weg: true }, true), false);
});

test("Archiv: Menüeintrag nach „Erledigt“, Text und Sperre nach der Auswahl, Klick läuft in die richtige Richtung", () => {
  const h = archiv();
  assert.equal(h.menu.children.length, 3);
  const item = h.eintrag();
  assert.equal(item.id, "mcTaskContextArchive");
  const zeige = a => {
    h.waehle(a);
    h.menu.fire("popupshowing", { target: h.menu });
    return [item.hidden, item.getAttribute("label"), item.disabled];
  };
  assert.deepEqual(zeige([t(1)]), [false, "Archive", false]);
  assert.deepEqual(zeige([t(1, true), t(2, true)]), [false, "Unarchive", false]);
  assert.deepEqual(zeige([t(1, false, true)]), [false, "Archive", true]);
  assert.equal(zeige([])[0], true);
  // ein Untermenü, das aufgeht, ändert nichts
  h.waehle([t(1, true)]);
  h.menu.fire("popupshowing", { target: el("menupopup") });
  assert.equal(item.getAttribute("label"), "Archive");
  h.waehle([t(1, true)]);
  item.fire("command");
  h.waehle([t(2)]);
  item.fire("command");
  assert.deepEqual(j(h.gelaufen), [[[1], false], [[2], true]]);
});

test("Archiv: Taste A in der Liste, mit Umschalt- oder Befehlstaste nicht; Abbau räumt alles ab", () => {
  const h = archiv();
  h.tree.selectedTasks = [t(1)];
  const taste = extra => h.tree.fire("keydown", { key: "a", code: "KeyA", ...extra });
  assert.equal(taste().prevented, true);
  assert.equal(taste({ metaKey: true }).prevented, false);
  assert.equal(taste({ shiftKey: true }).prevented, false);
  h.tree.selectedTasks = [];
  assert.equal(taste().prevented, false);
  assert.deepEqual(j(h.gelaufen), [[[1], true]]);
  assert.equal(h.restorers.length, 1);
  h.restorers[0]();
  assert.equal(h.menu.children.length, 2);
  assert.equal(h.tree.listeners.length + h.menu.listeners.length, 0);
  assert.equal(h.proto.__mcArchive, undefined);
  assert.equal(h.win.__mcArchiveTasks, undefined);
  assert.equal(h.proto.propertyFilter, h.original);
});

function ansicht({ karte = true, rtl = false } = {}) {
  const { context } = lade();
  const angewandt = [];
  context.applyTaskView = (w, mode) => angewandt.push(mode ?? "gewählt");
  context.syncTaskListFilter = () => {};
  const beobachtet = [];
  context.Services.prefs.addObserver = k => beobachtet.push(k);
  context.Services.prefs.removeObserver = k => beobachtet.splice(beobachtet.indexOf(k), 1);
  const eltern = el("div", { getBoundingClientRect: () => ({ width: 1200, right: 1200 }) });
  const details = el("div", { parentElement: eltern, getBoundingClientRect: () => ({ width: 420.4 }) });
  details.style = {};
  const liste = el("div", { getBoundingClientRect: () => ({ width: 500, left: 100 }) });
  const splitter = el("splitter");
  const doc = dokument({ "calendar-task-details-container": details, "calendar-task-view-splitter": splitter, "calendar-task-tree": liste });
  karte && doc.documentElement.setAttribute("mc-task-side", "");
  const win = el("window", { document: doc, getComputedStyle: () => ({ direction: rtl ? "rtl" : "ltr" }), setTimeout: fn => fn() });
  win.ResizeObserver = class { observe() {} disconnect() {} };
  const restorers = [];
  context.hookTaskView(win, restorers);
  context.hookTaskView(win, restorers);
  const ziehe = (dx, button = 0) => {
    splitter.fire("mousedown", { button, screenX: 1000 });
    win.fire("mousemove", { screenX: 1000 + dx });
    const w = details.style.width;
    win.fire("mouseup");
    return w;
  };
  return { context, win, doc, details, splitter, restorers, angewandt, beobachtet, ziehe };
}

test("Teiler der Kartenansicht: Liste zwischen 360 und 640, Details bekommen den Rest", () => {
  const h = ansicht();
  assert.equal(h.ziehe(40), "559px");
  assert.equal(h.ziehe(-400), "739px");
  assert.equal(h.ziehe(900), "459px");
  assert.equal(h.win.listeners.filter(l => l.type == "mousemove").length, 0);
});

test("Teiler: von rechts nach links gespiegelt; andere Taste oder Tabellenansicht tut nichts", () => {
  assert.equal(ansicht({ rtl: true }).ziehe(40), "639px");
  assert.equal(ansicht().ziehe(40, 2), undefined);
  assert.equal(ansicht({ karte: false }).ziehe(40), undefined);
});

test("Teiler: Doppelklick stellt die Standardbreite her und merkt die Breite der Details; Ziehen merkt sie auch", () => {
  const h = ansicht();
  const breite = vm.runInContext("TASK_DETAILS_WIDTH_PREF", h.context);
  const standard = vm.runInContext("LIST_WIDTH_DEFAULT", h.context);
  const prefs = new Map();
  h.context.Services.prefs.setIntPref = (k, v) => prefs.set(k, v);
  h.context.Services.prefs.getIntPref = (k, d) => d;
  h.splitter.fire("dblclick");
  assert.equal(prefs.get(breite), 1200 - 100 - Math.max(360, Math.min(640, standard)) - 1);
  prefs.clear();
  h.splitter.fire("mousedown", { button: 0, screenX: 0 });
  h.splitter.fire("mouseup");
  assert.equal(prefs.get(breite), 420);
});

test("Teiler: Abbau nimmt Lauscher und Beobachter weg und stellt die Tabelle her", () => {
  const h = ansicht();
  assert.equal(h.restorers.length, 1);
  assert.equal(h.beobachtet.length, 1);
  h.restorers[0]();
  h.win.fire("unload");
  assert.equal(h.splitter.listeners.length, 0);
  assert.equal(h.win.listeners.filter(l => l.type != "unload").length, 0);
  assert.equal(h.beobachtet.length, 0);
  assert.equal(h.win.__mcTaskSideDown, undefined);
  assert.equal(h.angewandt.at(-1), "table");
});
}
