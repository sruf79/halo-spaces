// Aufgaben (api/aufgaben.js, aufgabeninfo.js, aufgabenkarten.js): gewählte Liste, Filter je Liste, Spalten der Ansicht,
// Archiv-Riegel, beschädigte Serien, Wiederverbinden der Liste, neue Aufgabe, Links, Fenstertitel der Rückfrage, Schrift im Aufgabenfenster
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const offen = (context, name) => vm.runInContext(name, context);
const LISTE = "extensions.mailcards.taskList", ANSICHT = "extensions.mailcards.taskView";
const SPALTEN = "extensions.mailcards.taskTableColumns";

// kleines Element: Attribute, Kinder, Ereignisse
function el(attrs = {}, mehr = {}) {
  const hoerer = {};
  const e = {
    attrs: { ...attrs }, dataset: {}, kinder: [], parentNode: null,
    style: { removeProperty(k) { delete this[k]; }, getPropertyValue(k) { return this[k] || ""; } },
    getAttribute: k => e.attrs[k] ?? null,
    setAttribute: (k, v) => { e.attrs[k] = String(v); },
    hasAttribute: k => k in e.attrs,
    toggleAttribute(k, an) { an ? (e.attrs[k] = "") : delete e.attrs[k]; },
    addEventListener: (t, f) => { (hoerer[t] ??= []).push(f); },
    removeEventListener: (t, f) => { hoerer[t] = (hoerer[t] || []).filter(x => x != f); },
    sende(t, ev = {}) { (hoerer[t] || []).forEach(f => f(ev)); },
    append(k) { k.parentNode = e; e.kinder.push(k); },
    after(k) { const p = e.parentNode; k.parentNode = p; p.kinder.splice(p.kinder.indexOf(e) + 1, 0, k); },
    remove() { e.parentNode.kinder = e.parentNode.kinder.filter(x => x != e); },
    ...mehr,
  };
  return e;
}
const aufgabe = (props = {}) => ({ isTodo: () => true, percentComplete: 0, getProperty: k => (k == "X-HALO-ARCHIVED" && props.archiviert ? "1" : null), ...props });

test("Aufgabenliste: gemerkte Liste gilt, Unbekanntes und nichts Gemerktes zeigen „Open“", () => {
  const key = v => offen(lade({ prefs: v == null ? {} : { [LISTE]: v } }).context, "taskListKey")();
  assert.equal(key(null), "all");
  assert.equal(key("today"), "today");
  assert.equal(key("archived"), "archived");
  assert.equal(key("completed"), "completed");
  assert.equal(key("gibt-es-nicht"), "all");
});

test("Aufgabenliste: eigener Filter folgt der Ansicht, Thunderbirds eigene Filter bleiben unberührt", () => {
  const lauf = (filterValue, prefs) => {
    const gerufen = [], tree = el({ filterValue });
    offen(lade({ prefs }).context, "syncTaskListFilter")({
      document: { getElementById: () => tree }, taskViewUpdate: n => gerufen.push(n) });
    return gerufen;
  };
  assert.deepEqual(lauf("mcTasks-all", { [ANSICHT]: "board" }), ["mcTasks-all-board"]);
  assert.deepEqual(lauf("mcTasks-all-board", {}), ["mcTasks-all"]);
  assert.deepEqual(lauf("mcTasks-all", { [LISTE]: "today" }), ["mcTasks-today"]);
  assert.deepEqual(lauf("mcTasks-all", {}), []); // stimmt schon
  assert.deepEqual(lauf("throughcurrent", { [ANSICHT]: "board" }), []);
  const istEigener = offen(lade().context, "isTaskListFilter");
  assert.equal(istEigener("mcTasks-today", "today"), true);
  assert.equal(istEigener("mcTasks-today-board", "today"), true);
  assert.equal(istEigener("mcTasks-all", "today"), false);
});

// Thunderbirds Filterstufen als Bits
const STUFEN = { FILTER_STATUS_INCOMPLETE: 1, FILTER_STATUS_IN_PROGRESS: 2, FILTER_STATUS_COMPLETED_TODAY: 4,
  FILTER_STATUS_COMPLETED_BEFORE: 8, FILTER_STATUS_CANCELLED: 16,
  FILTER_DUE_PAST: 1, FILTER_DUE_TODAY: 2, FILTER_DUE_FUTURE: 4, FILTER_DUE_ALL: 15 };
function filterListen() {
  const filter = new Map();
  const win = {
    calFilter: class { defineFilter(name, props) { filter.set(name, props); } },
    calFilterProperties: class { constructor() { Object.assign(this, STUFEN); } },
  };
  assert.equal(offen(lade().context, "defineTaskLists")(win), true);
  return filter;
}

test("Aufgabenliste: je Liste ein Filter für Karten und Kanban; Erledigte und Abgesagte nur, wo sie hingehören", () => {
  const filter = filterListen(), ERLEDIGT = 4 | 8, ABGESAGT = 16;
  for (const key of ["today", "scheduled", "all", "important"]) {
    assert.equal(filter.get(`mcTasks-${key}`).status, 1 | 2, key);
    assert.equal(filter.get(`mcTasks-${key}-board`).status, 1 | 2 | ERLEDIGT | ABGESAGT, key);
  }
  assert.equal(filter.get("mcTasks-progress-board").status, 1 | 2);
  assert.equal(filter.get("mcTasks-completed").status, 1 | 2 | ERLEDIGT | ABGESAGT);
  assert.equal(filter.get("mcTasks-archived").status, null); // alle
  assert.equal(filter.get("mcTasks-today").due, 1 | 2); // überfällige mit
  assert.equal(filter.get("mcTasks-scheduled").due, 1 | 2 | 4);
  assert.equal(filter.get("mcTasks-all").due, 15);
  assert.equal(offen(lade().context, "defineTaskLists")({}), false); // ohne Thunderbirds Filter
});

test("Aufgabenliste: Zusatzbedingung je Liste – Priorität, Zustand, Archiv", () => {
  const filter = filterListen();
  const zeigt = (key, t, vorher = true) => !!filter.get(`mcTasks-${key}`).onfilter(t, vorher);
  const wichtig = aufgabe({ priority: 4 }), mittel = aufgabe({ priority: 5 }), ohne = aufgabe({ priority: 0 });
  assert.deepEqual([wichtig, mittel, ohne].map(t => zeigt("important", t)), [true, false, false]);
  const offene = aufgabe(), angefangen = aufgabe({ status: "IN-PROCESS" }), fertig = aufgabe({ isCompleted: true }), ab = aufgabe({ status: "CANCELLED" });
  assert.deepEqual([offene, angefangen, fertig, ab].map(t => zeigt("progress", t)), [false, true, false, false]);
  assert.deepEqual([offene, angefangen, fertig, ab].map(t => zeigt("completed", t)), [false, false, true, true]);
  const weg = aufgabe({ archiviert: true, isCompleted: true, priority: 1 });
  for (const key of ["today", "scheduled", "all", "progress", "completed", "important", "archived"]) {
    assert.equal(zeigt(key, weg), key == "archived", key);
    assert.equal(zeigt(key, weg, false), false, key); // was Thunderbird ausschließt, bleibt weg
    assert.equal(filter.get(`mcTasks-${key}`).onfilter.mcArchived, key == "archived", key);
  }
});

function ansicht(prefs = {}, breite = 1000) {
  const l = lade({ prefs });
  const spalten = ["completed", "priority", "title", "dueDate", "categories"].map(k => Object.assign(el({ itemproperty: k }), { hidden: k == "categories" }));
  const tree = el({}, { querySelectorAll: () => spalten, parentElement: { getBoundingClientRect: () => ({ width: breite }) } });
  const splitter = el(), details = el(), root = el();
  details.style.height = "200px";
  const ids = { "calendar-task-tree": tree, "calendar-task-view-splitter": splitter, "calendar-task-details-container": details };
  const win = { document: { documentElement: root, getElementById: id => ids[id] || null } };
  return { l, root, splitter, details, setze: m => offen(l.context, "applyTaskView")(win, m),
    setView: k => offen(l.context, "setTaskView")(win, k),
    sichtbar: () => spalten.filter(c => !c.hidden).map(c => c.attrs.itemproperty).join() };
}

test("Aufgabenansicht: Karten zeigen drei Spalten, beim Abschalten kommen Thunderbirds Spalten und Höhe zurück", () => {
  const a = ansicht();
  a.setze("list");
  assert.equal(a.sichtbar(), "completed,title,dueDate");
  assert.equal(a.root.hasAttribute("mc-task-side"), true);
  assert.equal(a.details.style.width, "380px");
  assert.equal(a.details.style.height, undefined);
  assert.equal(a.splitter.attrs.orient, "horizontal");
  a.setze("list"); // zweites Mal überschreibt die gemerkten Spalten nicht
  a.setze("table");
  assert.equal(a.sichtbar(), "completed,priority,title,dueDate");
  assert.equal(a.details.style.height, "200px");
  assert.equal(a.details.style.width, undefined);
  assert.equal(a.splitter.attrs.orient, "vertical");
});

test("Aufgabenansicht: nach einem Neustart bleiben die gemerkten Spalten, Unlesbares stört nicht", () => {
  const a = ansicht({ [SPALTEN]: JSON.stringify(["title", "categories"]) });
  a.setze("list");
  // (beim Start stehen mehr als die drei Listenspalten da: der jetzige Stand zählt)
  assert.deepEqual(JSON.parse(a.l.prefs.get(SPALTEN)), ["completed", "priority", "title", "dueDate"]);
  a.l.prefs.set(SPALTEN, "kein JSON");
  assert.doesNotThrow(() => a.setze("table"));
  assert.equal(a.sichtbar(), "completed,title,dueDate");
  // jetzt zeigt die Tabelle nur Listenspalten: eine gemerkte Auswahl wird nicht überschrieben
  a.l.prefs.set(SPALTEN, JSON.stringify(["title", "categories"]));
  a.setze("list");
  a.setze("table");
  assert.equal(a.sichtbar(), "title,categories");
});

test("Aufgabenansicht: Kanban und schmale Fenster ohne Details daneben, ausgeblendeter Bereich stellt nichts um", () => {
  const a = ansicht();
  a.setView("board");
  assert.equal(a.l.prefs.get(ANSICHT), "board");
  assert.equal(a.root.hasAttribute("mc-task-board"), true);
  assert.equal(a.root.hasAttribute("mc-task-list"), true);
  assert.equal(a.root.hasAttribute("mc-task-side"), false);
  for (const [breite, daneben] of [[0, false], [649, false], [650, true]]) { // 280 + 360 + 10
    const b = ansicht({}, breite);
    b.setze("list");
    assert.equal(b.root.hasAttribute("mc-task-side"), daneben, `${breite} px`);
  }
});

test("Archiv: Kontextmenü und Taste A, alle übrigen Aufgabenlisten lassen Archiviertes weg; Abschalten räumt auf", () => {
  const { context } = lade();
  const menu = el(), tree = el({}, { selectedTasks: [] }), marke = el();
  menu.append(marke);
  const ids = { "taskitem-context-menu": menu, "calendar-context-markcompleted": marke, "calendar-task-tree": tree };
  class Filter { propertyFilter() { return true; } }
  const echt = Filter.prototype.propertyFilter, restorers = [], archiv = [];
  let gewaehlt = [];
  const win = { calFilter: Filter, getSelectedTasks: () => gewaehlt, document: { getElementById: id => ids[id] || null, createXULElement: () => el() } };
  context.archiveTasks = async (w, tasks, an) => { archiv.push([tasks.length, an]); };
  offen(context, "hookTaskArchive")(win, restorers);

  const weg = aufgabe({ archiviert: true }), da = aufgabe();
  const f = new Filter();
  assert.equal(f.propertyFilter(da), true);
  assert.equal(f.propertyFilter(weg), false);
  f.mFilterProperties = { onfilter: Object.assign(() => true, { mcArchived: true }) }; // Ansicht „Archived“
  assert.equal(f.propertyFilter(weg), true);

  const eintrag = menu.kinder[1];
  const zeige = tasks => { gewaehlt = tasks; menu.sende("popupshowing", { target: menu }); };
  zeige([]);
  assert.equal(eintrag.hidden, true);
  zeige([weg, da]);
  assert.deepEqual([eintrag.hidden, eintrag.attrs.label, eintrag.disabled], [false, "Archive", false]);
  eintrag.sende("command");
  zeige([{ parentItem: aufgabe({ archiviert: true, calendar: { readOnly: true } }) }]);
  assert.deepEqual([eintrag.attrs.label, eintrag.disabled], ["Unarchive", true]);

  let verhindert = 0;
  const taste = key => tree.sende("keydown", { key, preventDefault: () => verhindert++, stopPropagation() {} });
  taste("a"); // nichts gewählt
  assert.equal(verhindert, 0);
  tree.selectedTasks = [weg];
  taste("b");
  taste("a");
  assert.equal(verhindert, 1);
  assert.deepEqual(archiv, [[2, true], [1, false]]);

  restorers.forEach(r => r());
  assert.equal(Filter.prototype.propertyFilter, echt);
  assert.ok(menu.kinder.length === 1 && menu.kinder[0] === marke);
  taste("a");
  assert.equal(archiv.length, 2);
});

test("Serie ohne Datum: die Aufgabe steht einzeln in der Liste, die übrigen bleiben; Abschalten räumt auf", () => {
  const { context } = lade();
  class Filter {
    getOccurrences(item) {
      if (item.kaputt) { throw new Error("x"); }
      return [item, item];
    }
    filterItems(l) { return l; }
  }
  const echt = Filter.prototype.getOccurrences, restorers = [];
  offen(context, "hookTaskSeriesGuard")({ calFilter: Filter }, restorers);
  const f = new Filter(), kaputt = { kaputt: true }, heil = {};
  assert.equal(f.getOccurrences(heil).length, 2);
  assert.equal(f.getOccurrences(kaputt), null); // Filter noch ohne Einstellungen: wie Thunderbird
  f.mFilterProperties = {};
  assert.deepEqual([...f.getOccurrences(kaputt)], [kaputt]);
  restorers.forEach(r => r());
  assert.equal(Filter.prototype.getOccurrences, echt);
});

test("Aufgabenliste: nach dem Wiederanzeigen neu verbunden, nicht beim ersten Mal und nicht nach einem Wechsel", () => {
  const { context } = lade();
  class Ansicht { setTree(t) { this.tree = t; return "ergebnis"; } }
  const echt = Ansicht.prototype.setTree, spaeter = [], restorers = [];
  const view = new Ansicht();
  const win = { document: { getElementById: () => ({ mTreeView: view }) }, setTimeout: f => spaeter.push(f) };
  offen(context, "relinkTaskTree")(win, restorers);
  offen(context, "relinkTaskTree")(win, restorers); // nur einmal eingehängt
  assert.equal(restorers.length, 1);
  const baum = an => ({ isInitialized: an, neu: 0, refresh() { this.neu++; } });
  const ab = () => spaeter.splice(0).forEach(f => f());
  const erst = baum(false);
  assert.equal(view.setTree(erst), "ergebnis");
  ab();
  assert.equal(erst.neu, 0);
  const t = baum(true);
  view.setTree(null);
  view.setTree(t);
  ab();
  assert.equal(t.neu, 1);
  view.setTree(t); // war nicht gelöst
  ab();
  assert.equal(t.neu, 1);
  view.setTree(null);
  view.setTree(t);
  view.setTree(null); // vor dem Neuladen wieder ausgeblendet
  ab();
  assert.equal(t.neu, 1);
  const anderer = baum(false);
  view.setTree(t);
  view.setTree(t);
  view.setTree(null);
  view.setTree(anderer); // vor dem Neuladen ein anderer Baum
  ab();
  assert.deepEqual([t.neu, anderer.neu], [1, 0]);
  restorers.forEach(r => r());
  assert.equal(Ansicht.prototype.setTree, echt);
});

test("Rückfrage: der Fenstertitel entfällt nur, wenn er die sichtbare Überschrift wiederholt", () => {
  const drop = offen(lade().context, "dropRepeatedTitle");
  const lauf = (title, head) => {
    const document = { title, getElementById: () => head };
    return [drop({ document }), document.title];
  };
  assert.deepEqual(lauf("Delete  List", { textContent: " Delete\nList " }), [true, ""]);
  assert.deepEqual(lauf("Delete  task?", { textContent: " Delete\ntask? ", hidden: false }), [true, ""]);
  assert.deepEqual(lauf("Delete List", { textContent: "Other" }), [false, "Delete List"]);
  assert.deepEqual(lauf("Delete List", { textContent: "Delete List", hidden: true }), [false, "Delete List"]);
  assert.deepEqual(lauf("Delete List", null), [false, "Delete List"]);
  assert.deepEqual(lauf("", { textContent: "" }), [false, ""]);
});

test("Link in einer Aufgabe: Webseiten im Standardbrowser, alles andere (oder ohne Hauptfenster) über das System", () => {
  const { context } = lade();
  const browser = [], system = [];
  let main = { openLinkExternally: u => browser.push(u) };
  context.Services.wm.getMostRecentWindow = () => main;
  context.Services.io.newURI = u => `uri:${u}`;
  context.Cc = { "@mozilla.org/uriloader/external-protocol-service;1": { getService: () => ({ loadURI: (...a) => system.push(a) }) } };
  const oeffne = offen(context, "openTaskLink");
  oeffne("https://example.org/");
  oeffne("HTTP://example.org/");
  oeffne("mailto:a@example.org");
  oeffne("httpsx:abc");
  oeffne("file:///etc/passwd?http://x");
  main = null;
  oeffne("https://example.org/2");
  assert.deepEqual(browser, ["https://example.org/", "HTTP://example.org/"]);
  assert.deepEqual(system, [["uri:mailto:a@example.org"], ["uri:httpsx:abc"], ["uri:file:///etc/passwd?http://x"], ["uri:https://example.org/2"]]);
});

test("Schrift im Aufgabenfenster: einmal gelesen, in jedes Fenster eine eigene Kopie; nach einem Fehler neuer Versuch", async () => {
  const { context } = lade();
  context.Cu = { cloneInto: daten => daten.slice(0) };
  const gib = offen(context, "addDocumentFont");
  let geht = false, gelesen = 0;
  const dateien = [];
  const main = { fetch: async url => {
    gelesen++;
    dateien.push(url);
    if (!geht) { throw new Error("x"); }
    return { arrayBuffer: async () => new ArrayBuffer(4) };
  } };
  const fenster = () => {
    const faces = [];
    return { faces, FontFace: class { constructor(name, daten, o) { Object.assign(this, { name, daten, style: o.style }); } },
      document: { fonts: { add: f => faces.push(f) } } };
  };
  const a = fenster(), b = fenster(), c = fenster();
  await gib(main, a);
  assert.equal(a.faces.length, 0);
  assert.equal(gelesen, 2);
  geht = true;
  gelesen = 0;
  await gib(main, b);
  await gib(main, c);
  assert.equal(gelesen, 2);
  assert.equal(new Set(dateien).size, 2);
  for (const x of [b, c]) {
    assert.deepEqual(x.faces.map(f => `${f.name} ${f.style}`), ["Inter normal", "Inter italic"]);
  }
  assert.notEqual(b.faces[0].daten, c.faces[0].daten);
  await gib(main, c); // dasselbe Fenster noch einmal: wieder eigene Kopien, nichts neu gelesen
  assert.equal(gelesen, 2);
  assert.deepEqual(c.faces.map(f => f.style), ["normal", "italic", "normal", "italic"]);
  assert.notEqual(c.faces[0].daten, c.faces[2].daten);
});

function neue({ kalender = [], gewaehlt = null } = {}) {
  const { context } = lade();
  const angelegt = [], fenster = [];
  context.openTaskWindow = async (w, item) => { fenster.push(item); return null; };
  context.ChromeUtils.importESModule = n => (/CalTodo/.test(n) ? { CalTodo: class {} } : { cal: {
    getUUID: () => "neu", manager: { getCalendars: () => kalender },
    acl: { isCalendarWritable: c => !c.nurLesen, userCanAddItemsToCalendar: () => true } } });
  const win = { getSelectedCalendar: () => gewaehlt, setTimeout: f => f(),
    doTransaction: async (art, item, ziel) => { angelegt.push([art, item.title, ziel.name]); },
    document: { getElementById: () => null, documentElement: { getAttribute: () => "mail" } } };
  const create = offen(context, "createTaskDirect");
  return { angelegt, fenster, create: (...a) => create(win, ...a) };
}
const liste = (name, o = {}) => ({ name, nurLesen: o.nurLesen, getItem: async () => null,
  getProperty: k => (k == "disabled" ? !!o.aus : k == "capabilities.tasks.supported" ? o.aufgaben : null) });

test("Neue Aufgabe: genannte Liste, sonst die gewählte, sonst die erste, die Aufgaben aufnimmt", async () => {
  const gut = liste("gut"), zwei = liste("zwei");
  const a = neue({ kalender: [liste("aus", { aus: true }), liste("lesen", { nurLesen: true }), liste("nur Termine", { aufgaben: false }), gut], gewaehlt: zwei });
  assert.equal(await a.create(gut, null, "Milch"), true);
  assert.equal(await a.create(liste("lesen", { nurLesen: true }), null, "Brot"), true);
  assert.deepEqual(a.angelegt, [["add", "Milch", "gut"], ["add", "Brot", "zwei"]]);
  assert.equal(a.fenster.length, 2);
  const b = neue({ kalender: [liste("aus", { aus: true }), gut] });
  await b.create(null, null, "");
  assert.deepEqual(b.angelegt, [["add", "New Task", "gut"]]); // ohne Titel: Platzhalter
});

test("Neue Aufgabe: ohne passende Liste nichts angelegt (dann öffnet Thunderbirds Dialog)", async () => {
  const a = neue({ kalender: [liste("aus", { aus: true }), { getProperty() { throw new Error("x"); } }] });
  assert.equal(await a.create(null, null, "Milch"), false);
  assert.deepEqual(a.angelegt, []);
});
