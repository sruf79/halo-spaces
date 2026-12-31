// Aufgaben (aufgabeninfo.js): Archiv-Haken (Filter, Menüeintrag, Taste A) und Teiler der Kartenansicht – Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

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
