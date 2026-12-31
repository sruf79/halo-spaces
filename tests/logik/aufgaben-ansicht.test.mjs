// Aufgaben: Ansichtsfilter, Liste neben Details, Spalten, erneutes Verbinden der Aufgabenliste (aufgaben.js,
// aufgabenkarten.js) und Rollbalken-Einstellung (oberflaeche.js), nur mit erfundenen Daten
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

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
