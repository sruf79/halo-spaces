// Aufgaben: Fenstertitel der Rückfrage, Status als Änderung, Schutz vor Serien ohne Datum, Archiv-Haken, Links
// Aufgaben (aufgabeninfo.js): Serienschutz, wiederholter Fenstertitel, Wiederöffnen, Adresse öffnen, Aufgabe und neue
// Aufgabe statt Dialog, Schrift im Aufgabenfenster – mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

const { context } = lade();
const run = code => vm.runInContext(code, context);
const tick = () => new Promise(r => setImmediate(r));

test("dropRepeatedTitle: nur ein Titel, der die sichtbare Überschrift wiederholt (Leerraum zählt nicht)", () => {
  const w = (title, head) => ({ document: { title, getElementById: () => head } });
  const gleich = w("Delete  List", { hidden: false, textContent: " Delete\nList " });
  assert.equal(context.dropRepeatedTitle(gleich), true);
  assert.equal(gleich.document.title, "");
  for (const x of [w("Delete List", null), w("Delete List", { hidden: true, textContent: "Delete List" }),
    w("Delete List", { hidden: false, textContent: "Other" }), w("", { hidden: false, textContent: "" })]) {
    const vorher = x.document.title;
    assert.equal(context.dropRepeatedTitle(x), false);
    assert.equal(x.document.title, vorher);
  }
});

test("stageChange: Änderung auf einer Kopie, gelöschte Aufgabe ergibt nichts", () => {
  const change = run("stageChange(2)");
  assert.equal(change(null), null);
  const old = { calendar: "K", clone: () => ({ calendar: "K", isCompleted: false }) };
  const r = change(old);
  assert.equal(r.old, old);
  assert.equal(r.calendar, "K");
  assert.equal(r.item.isCompleted, true);
  assert.equal(old.isCompleted, undefined);
});

test("hookTaskSeriesGuard: Serie ohne Datum und ein Abbruch zeigen die Aufgabe einzeln; einmal gehängt, rücknehmbar", () => {
  const orig = function (item) {
    if (item.kaputt) {
      throw new Error("NS_ERROR");
    }
    return ["ausgedehnt", item];
  };
  const proto = { getOccurrences: orig };
  const win = { calFilter: { prototype: proto } };
  const restorers = [];
  context.hookTaskSeriesGuard(win, restorers);
  context.hookTaskSeriesGuard(win, restorers);
  assert.equal(restorers.length, 1);
  const f = { mFilterProperties: {}, filterItems: l => ["gefiltert", ...l] };
  const ohne = { recurrenceInfo: {} }, kaputt = { kaputt: true }, gut = {};
  assert.deepEqual([...proto.getOccurrences.call(f, ohne)], ["gefiltert", ohne]);
  assert.deepEqual([...proto.getOccurrences.call(f, kaputt)], ["gefiltert", kaputt]);
  assert.deepEqual(proto.getOccurrences.call(f, gut), ["ausgedehnt", gut]);
  assert.equal(proto.getOccurrences.call({ filterItems: f.filterItems }, kaputt), null);
  restorers[0]();
  assert.equal(proto.getOccurrences, orig);
  assert.equal("__mcSeriesGuard" in proto, false);
});

const knoten = () => {
  const lauscher = {};
  return {
    lauscher, attrs: {},
    addEventListener(t, f) { lauscher[t] = f; },
    removeEventListener(t, f) { if (lauscher[t] == f) delete lauscher[t]; },
    setAttribute(k, v) { this.attrs[k] = v; },
    remove() { this.weg = true; },
  };
};
const aufgabe = (archiviert, extra = {}) => ({ isTodo: () => true, getProperty: () => (archiviert ? "1" : null), hashId: Math.random(), ...extra });

function aufgabenFenster(gewaehlt) {
  const menu = Object.assign(knoten(), { eintraege: [], append(x) { this.eintraege.push(x); } });
  const tree = Object.assign(knoten(), { selectedTasks: gewaehlt });
  const byId = { "taskitem-context-menu": menu, "calendar-task-tree": tree };
  const orig = item => item.passt !== false;
  const proto = { propertyFilter(item) { return orig(item); } };
  const propertyFilter = proto.propertyFilter;
  const win = {
    calFilter: { prototype: proto },
    document: { getElementById: id => byId[id] || null, createXULElement: () => knoten() },
    getSelectedTasks: () => gewaehlt,
  };
  return { win, menu, tree, proto, propertyFilter };
}

test("hookTaskArchive: Archivierte nur in der Ansicht „Archived“", () => {
  const { win, proto, propertyFilter } = aufgabenFenster([]);
  const restorers = [];
  context.hookTaskArchive(win, restorers);
  const filter = (item, mcArchived) => proto.propertyFilter.call({ mFilterProperties: { onfilter: { mcArchived } } }, item);
  assert.equal(filter(aufgabe(false)), true);
  assert.equal(filter(aufgabe(true)), false);
  assert.equal(filter(aufgabe(true), true), true);
  assert.equal(filter(aufgabe(true, { passt: false }), true), false);
  restorers[0]();
  assert.equal(proto.propertyFilter, propertyFilter);
});

test("hookTaskArchive: Menüeintrag „Archive“ bzw. „Unarchive“, ohne Auswahl versteckt, schreibgeschützt gesperrt", () => {
  const gewaehlt = [];
  const { win, menu } = aufgabenFenster(gewaehlt);
  context.hookTaskArchive(win, []);
  const [eintrag] = menu.eintraege;
  const zeige = (...tasks) => {
    gewaehlt.splice(0, gewaehlt.length, ...tasks);
    menu.lauscher.popupshowing({ target: menu });
  };
  zeige();
  assert.equal(eintrag.hidden, true);
  zeige(aufgabe(true), aufgabe(false));
  assert.equal(eintrag.attrs.label, "Archive");
  assert.equal(eintrag.disabled, false);
  zeige({ parentItem: aufgabe(true) }, aufgabe(true));
  assert.equal(eintrag.attrs.label, "Unarchive");
  zeige(aufgabe(false, { calendar: { readOnly: true } }));
  assert.equal(eintrag.disabled, true);
});

test("hookTaskArchive: Taste A archiviert die Auswahl, sonst bleibt die Taste frei; Abbau nimmt alles zurück", async () => {
  const gewaehlt = [];
  const { win, menu, tree } = aufgabenFenster(gewaehlt);
  const restorers = [];
  context.hookTaskArchive(win, restorers);
  let n = 0;
  const taste = key => {
    const e = { key, preventDefault: () => n++, stopPropagation() {} };
    tree.lauscher.keydown(e);
  };
  taste("a");
  assert.equal(n, 0);
  const geaendert = [];
  gewaehlt.push(aufgabe(false, { calendar: { modifyItem: async neu => geaendert.push(neu) },
    clone() { return { setProperty: (k, v) => ({ k, v }) }; } }));
  taste("x");
  assert.equal(n, 0);
  taste("a");
  await tick();
  assert.equal(n, 1);
  assert.equal(geaendert.length, 1);
  restorers[0]();
  assert.equal(tree.lauscher.keydown, undefined);
  assert.equal(menu.lauscher.popupshowing, undefined);
  assert.equal(menu.eintraege[0].weg, true);
  assert.equal("__mcArchiveTasks" in win, false);
});

test("hookTaskArchive: Eintrag steht hinter „Als erledigt“, sein Befehl archiviert; ohne Menü oder ohne Filter nichts", async () => {
  const geaendert = [];
  const t = aufgabe(false, { calendar: { modifyItem: async () => geaendert.push(1) }, clone: () => ({ setProperty() {} }) });
  const { win, menu, tree, proto, propertyFilter } = aufgabenFenster([t]);
  const hinter = [];
  const anker = { parentNode: menu, after: x => hinter.push(x) };
  const get = win.document.getElementById;
  win.document.getElementById = id => (id == "calendar-context-markcompleted" ? anker : get(id));
  context.hookTaskArchive(win, []);
  assert.deepEqual([hinter.length, menu.eintraege.length], [1, 0]);
  assert.equal(hinter[0].id, "mcTaskContextArchive");
  hinter[0].lauscher.command();
  await tick();
  assert.equal(geaendert.length, 1);
  await win.__mcArchiveTasks([t], true);
  assert.equal(geaendert.length, 2);
  let gestoppt = 0;
  tree.lauscher.keydown({ key: "a", preventDefault() {}, stopPropagation: () => gestoppt++ });
  assert.equal(gestoppt, 1);
  await tick();
  // schon gehängt: kein zweiter Filter darüber
  const einmal = proto.propertyFilter;
  context.hookTaskArchive(win, []);
  assert.equal(proto.propertyFilter, einmal);
  assert.notEqual(einmal, propertyFilter);
  const ohne = aufgabenFenster([]);
  ohne.win.document.getElementById = () => null;
  context.hookTaskArchive(ohne.win, []);
  assert.equal(ohne.proto.propertyFilter, ohne.propertyFilter);
});

test("openTaskLink: Webseiten im Standardbrowser, alles andere über den Protokolldienst ohne Herkunft", () => {
  const browser = [], protokoll = [];
  let main = { openLinkExternally: u => browser.push(u) };
  context.Services.wm.getMostRecentWindow = () => main;
  context.Services.io.newURI = u => `uri:${u}`;
  context.Ci = { nsIExternalProtocolService: "x" };
  context.Cc = { "@mozilla.org/uriloader/external-protocol-service;1": { getService: () => ({ loadURI: u => protokoll.push(u) }) } };
  context.openTaskLink("HTTPS://example.invalid/a");
  context.openTaskLink("mailto:a@example.invalid");
  main = null;
  context.openTaskLink("http://example.invalid/b");
  assert.deepEqual(browser, ["HTTPS://example.invalid/a"]);
  assert.deepEqual(protokoll, ["uri:mailto:a@example.invalid", "uri:http://example.invalid/b"]);
});

test("Aufgabenfenster: ein offenes kommt nach vorn; lädt die Seite nicht, gibt es keines und auch keinen Merker", async () => {
  const { context } = lade();
  const fenster = vm.runInContext("TASK_WINDOWS", context);
  const item = { calendar: { id: "k" }, hashId: "h" };
  let vorn = 0, offen = 0;
  const alt = { closed: false, focus: () => vorn++ };
  fenster.set("k:h", alt);
  assert.equal(await context.openTaskWindow({}, item), alt);
  assert.equal(vorn, 1);
  fenster.set("k:h", { closed: true });
  const nw = { closed: true, document: {} };
  const main = { openDialog: () => (offen++, nw), setTimeout: fn => fn() };
  assert.equal(await context.openTaskWindow(main, item), null);
  assert.equal(offen, 1);
  assert.equal(fenster.has("k:h"), false);
});

// ---- Serienschutz, Wiederöffnen, neue Aufgabe und Aufgabenfenster mit DOM-Attrappen (eigener Block, eigene Helfer)
{
const j = x => JSON.parse(JSON.stringify(x));
const tick = () => new Promise(r => setTimeout(r, 0));

test("Serienschutz: Fehler beim Berechnen der Vorkommen wird aufgefangen; Abbau stellt das Original wieder her", () => {
  const { context } = lade();
  context.log = () => {};
  context.datelessSeries = item => item.leer;
  const orig = function (item) {
    if (item.kaputt) {
      throw new Error("x");
    }
    return ["orig", item.id];
  };
  const proto = { getOccurrences: orig, filterItems: items => items.map(i => `gefiltert ${i.id}`) };
  const restorers = [];
  const win = { calFilter: { prototype: proto } };
  context.hookTaskSeriesGuard(win, restorers);
  context.hookTaskSeriesGuard(win, restorers); // zweites Mal ohne Wirkung
  assert.equal(restorers.length, 1);
  const mit = Object.assign(Object.create(proto), { mFilterProperties: {} });
  assert.deepEqual(j(mit.getOccurrences({ id: 1 })), ["orig", 1]);
  assert.deepEqual(j(mit.getOccurrences({ id: 2, leer: true })), ["gefiltert 2"]);
  assert.deepEqual(j(mit.getOccurrences({ id: 3, kaputt: true })), ["gefiltert 3"]);
  assert.equal(Object.create(proto).getOccurrences({ id: 4, leer: true }), null);
  restorers[0]();
  assert.equal(proto.getOccurrences, orig);
  assert.equal(proto.__mcSeriesGuard, undefined);
});

test("Fenstertitel einer Rückfrage: nur geleert, wenn er die sichtbare Überschrift wiederholt", () => {
  const { context } = lade();
  const lauf = (titel, kopf) => {
    const doc = dokument(kopf == null ? {} : { infoTitle: kopf });
    doc.title = titel;
    return [context.dropRepeatedTitle({ document: doc }), doc.title];
  };
  assert.deepEqual(j(lauf("Delete  task?", el("h", { textContent: " Delete\ntask? " }))), [true, ""]);
  assert.deepEqual(j(lauf("Delete?", el("h", { textContent: "Sure?" }))), [false, "Delete?"]);
  assert.deepEqual(j(lauf("Delete?", el("h", { textContent: "Delete?", hidden: true }))), [false, "Delete?"]);
  assert.deepEqual(j(lauf("Delete?", null)), [false, "Delete?"]);
  assert.deepEqual(j(lauf("", el("h"))), [false, ""]);
});

function aufgabe(done) {
  const geaendert = [];
  const t = {
    isCompleted: done, percentComplete: done ? 100 : 0, completedDate: "d",
    calendar: { modifyItem: async (neu, alt) => geaendert.push([neu.isCompleted, neu.percentComplete, neu.completedDate, alt == t]) },
    clone: () => ({ ...t }),
    geaendert,
  };
  return t;
}

test("Wiederöffnen ohne Transaktion: nur erledigte, nach Rückfrage; Abbrechen ändert nichts", async () => {
  const { context } = lade();
  const fragen = [];
  let antwort = true;
  context.confirmReopen = async (w, n) => (fragen.push(n), antwort);
  const a = aufgabe(true), b = aufgabe(false);
  assert.equal(await context.reopenTasks({}, [b]), false);
  assert.equal(await context.reopenTasks({}, [a, b, null]), true);
  assert.deepEqual(fragen, [1]);
  assert.deepEqual(a.geaendert, [[false, 0, null, true]]);
  assert.deepEqual(b.geaendert, []);
  antwort = false;
  const c = aufgabe(true);
  assert.equal(await context.reopenTasks({}, [c]), true);
  assert.deepEqual(c.geaendert, []);
});

test("Wiederöffnen mit Transaktion: auf frischem Stand; inzwischen offene Aufgabe bleibt", async () => {
  const { context } = lade();
  context.confirmReopen = async () => true;
  const staende = [];
  const a = aufgabe(true), offen = aufgabe(true);
  context.saveTaskChange = async (w, task, change) => staende.push(change(task == offen ? aufgabe(false) : task));
  await context.reopenTasks({ doTransaction() {} }, [a, offen]);
  assert.equal(staende[0].item.isCompleted, false);
  assert.equal(staende[0].item.percentComplete, 0);
  assert.equal(staende[0].old, a);
  assert.equal(staende[1], null);
  assert.deepEqual(a.geaendert, []);
});

test("Adresse aus einer Aufgabe: Webseiten im Browser des Hauptfensters, anderes ohne Herkunft an das System", () => {
  const { context } = lade();
  const browser = [], system = [];
  context.Services.wm.getMostRecentWindow = () => ({ openLinkExternally: u => browser.push(u) });
  context.Services.io.newURI = u => `uri:${u}`;
  context.Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService = () => ({ loadURI: u => system.push(u) });
  context.openTaskLink("HTTPS://example.org/a");
  context.openTaskLink("mailto:a@example.org");
  context.openTaskLink("file:///etc/passwd?http://x");
  assert.deepEqual(browser, ["HTTPS://example.org/a"]);
  assert.deepEqual(system, ["uri:mailto:a@example.org", "uri:file:///etc/passwd?http://x"]);
});

test("Aufgabe öffnen: eigenes Fenster nur für Aufgaben ohne Dialog-Zwang; Abbau stellt beides wieder her", async () => {
  const { context } = lade();
  class Todo {}
  context.Ci.calITodo = Todo;
  const eigene = [], dialog = [], neu = [], alt = [];
  context.openTaskWindow = async (w, item) => eigene.push(item);
  let fertig = true;
  context.createTaskDirect = async (w, ...a) => (neu.push(a), fertig);
  const modify = function (item) { dialog.push(item); return "dialog"; };
  const create = function (...a) { alt.push(a); };
  const win = { modifyEventWithDialog: modify, createTodoWithDialog: create };
  const restorers = [];
  context.hookTaskOpen(win, restorers);
  context.hookTaskOpen(win, restorers);
  assert.equal(restorers.length, 2);
  const todo = new Todo(), termin = {};
  assert.equal(win.modifyEventWithDialog(todo), undefined);
  assert.equal(win.modifyEventWithDialog(termin), "dialog");
  assert.equal(win.modifyEventWithDialog(todo, 1, 2, true), "dialog");
  assert.equal(win.modifyEventWithDialog(null), "dialog");
  assert.equal(eigene.length, 1);
  assert.equal(dialog.length, 3);
  win.createTodoWithDialog("kal", "bis");
  await tick();
  fertig = false;
  win.createTodoWithDialog("kal2");
  await tick();
  assert.deepEqual(neu, [["kal", "bis"], ["kal2"]]);
  assert.deepEqual(alt, [["kal2"]]);
  restorers.forEach(fn => fn());
  assert.equal(win.modifyEventWithDialog, modify);
  assert.equal(win.createTodoWithDialog, create);
});

function neueUmgebung(kalender) {
  const { context } = lade();
  class CalTodo {}
  const cal = {
    acl: { isCalendarWritable: c => !c.nurLesen, userCanAddItemsToCalendar: () => true },
    manager: { getCalendars: () => kalender },
    getUUID: () => "uuid",
  };
  context.ChromeUtils.importESModule = name => (name.includes("CalTodo") ? { CalTodo } : { cal });
  return context;
}
const liste = (name, extra = {}) => ({ name, getProperty: p => extra[p], getItem: async () => null, nurLesen: extra.nurLesen });

test("Neue Aufgabe: ohne beschreibbare Liste nichts; sonst erste taugliche, Name „New Task“, Fenster mit Titelfeld", async () => {
  const zu = [liste("a", { disabled: true }), liste("b", { nurLesen: true }), liste("c", { "capabilities.tasks.supported": false })];
  assert.equal(await neueUmgebung(zu).createTaskDirect({}, zu[0]), false);
  const gut = liste("d");
  const context = neueUmgebung([...zu, gut]);
  const getan = [], getippt = [];
  const nw = { document: dokument({ "calendar-task-details-title": el("x", { textContent: "New Task" }) }), __mcEditTaskTitle: () => getippt.push(1) };
  context.openTaskWindow = async () => nw;
  const win = { document: dokument(), doTransaction: async (...a) => getan.push(a), getSelectedCalendar: () => zu[1], setTimeout };
  assert.equal(await context.createTaskDirect(win, zu[0]), true);
  const [art, item, ziel] = getan[0];
  assert.deepEqual([art, item.title, item.id, ziel == gut, item.calendar == gut], ["add", "New Task", "uuid", true, true]);
  assert.equal(getippt.length, 1);
});

test("Neue Aufgabe im Aufgaben-Space: in der Liste gewählt, mit eigenem Titel ohne Eintippen", async () => {
  const gut = liste("d");
  const context = neueUmgebung([gut]);
  const gewaehlt = [], getippt = [];
  context.openTaskWindow = async () => assert.fail("kein Fenster");
  const tree = el("tree", { view: { selection: { select: i => gewaehlt.push(i) } }, ensureRowIsVisible: i => gewaehlt.push(-i), mTaskArray: [{ id: "x" }, { id: "uuid" }] });
  const doc = dokument({ "calendar-task-tree": tree });
  doc.documentElement.setAttribute("mc-tab", "tasks");
  const win = { document: doc, doTransaction: async () => {}, setTimeout, __mcEditTaskTitle: () => getippt.push(1) };
  assert.equal(await context.createTaskDirect(win, gut, null, "Milch"), true);
  assert.deepEqual(gewaehlt, [1, -1]);
  assert.equal(getippt.length, 0);
});

test("Schrift im Aufgabenfenster: beide Dateien einmal gelesen, je Fenster als FontFace; nach einem Fehler neu", async () => {
  const { context } = lade();
  context.log = () => {};
  const gelesen = [];
  let ok = false;
  const main = { fetch: async url => (gelesen.push(url.split("/").pop()), ok ? { arrayBuffer: async () => new ArrayBuffer(4) } : Promise.reject(new Error("weg"))) };
  const fenster = () => {
    const faces = [];
    return { faces, FontFace: function (name, data, opt) { this.text = `${name} ${opt.style}`; }, document: { fonts: { add: f => faces.push(f.text) } } };
  };
  const a = fenster();
  await context.addTaskWindowFont(main, a);
  assert.deepEqual(a.faces, []);
  ok = true;
  const b = fenster(), c = fenster();
  await context.addTaskWindowFont(main, b);
  await context.addTaskWindowFont(main, c);
  assert.deepEqual([b.faces, c.faces], [["Inter normal", "Inter italic"], ["Inter normal", "Inter italic"]]);
  assert.equal(gelesen.length, 4);
});
}

test("archiveTasks: schreibgeschützte, schon archivierte, doppelte und Nicht-Aufgaben werden nicht angefasst", async () => {
  let geklont = 0;
  const clone = () => (geklont++, { setProperty() {}, deleteProperty() {} });
  const items = [
    aufgabe(false, { calendar: { readOnly: true }, clone }),
    aufgabe(true, { calendar: {}, clone }),
    aufgabe(false, { isTodo: () => false, calendar: {}, clone }),
    null,
  ];
  assert.equal(await context.archiveTasks({}, items, true), 0);
  assert.equal(geklont, 0);
});
