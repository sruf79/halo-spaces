// Aufgaben: neue Aufgabe ohne Dialog, umgeleitete Dialoge, Schrift und vorhandenes Aufgabenfenster
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context } = lade();
const run = code => vm.runInContext(code, context);
const tick = () => new Promise(r => setImmediate(r));

const liste = (name, extra = {}) => ({
  id: name, name, items: new Map(), props: {},
  getProperty(k) { return this.props[k]; },
  async getItem(id) { return this.items.get(id); },
  ...extra,
});

let kalender = [];
class Todo {
  title = "";
}
const cal = {
  acl: { isCalendarWritable: c => !c.readOnly, userCanAddItemsToCalendar: c => !c.keinAnlegen },
  manager: { getCalendars: () => kalender },
  getUUID: () => "uuid-1",
};
context.ChromeUtils.importESModule = name => (name.includes("CalTodo") ? { CalTodo: Todo } : { cal });
// Aufgabenfenster: hier nur festhalten, womit es geöffnet würde
const fensterAufrufe = [];
context.openTaskWindow = async (win, item) => {
  fensterAufrufe.push(item);
  return null;
};

function hauptfenster({ tab = "mail", gewaehlt = null } = {}) {
  const win = {
    angelegt: [], auswahl: [], getSelectedCalendar: () => gewaehlt,
    setTimeout: f => setImmediate(f),
    async doTransaction(was, item, target) {
      this.angelegt.push([was, item, target]);
      target.items.set(item.id, item);
    },
  };
  const tree = {
    view: { selection: { select: i => win.auswahl.push(i) } },
    get mTaskArray() { return win.angelegt.map(a => a[1]); },
    get currentTask() { return win.angelegt[0]?.[1]; },
  };
  win.document = {
    documentElement: { getAttribute: () => tab },
    getElementById: id => (id == "calendar-task-tree" ? tree : { textContent: "New Task" }),
  };
  return win;
}

test("createTaskDirect: ohne nutzbare Liste false, nichts angelegt", async () => {
  kalender = [liste("aus", { props: { disabled: true } }), liste("nurlesen", { readOnly: true }),
    liste("ohneAufgaben", { props: { "capabilities.tasks.supported": false } }), liste("zu", { keinAnlegen: true }),
    liste("kaputt", { getProperty() { throw new Error("x"); } })];
  const win = hauptfenster();
  assert.equal(await context.createTaskDirect(win), false);
  assert.equal(win.angelegt.length, 0);
});

test("createTaskDirect: verlangte Liste vor gewählter vor erster; unbrauchbare wird übersprungen", async () => {
  const erste = liste("erste"), gewaehlt = liste("gewaehlt"), verlangt = liste("verlangt");
  kalender = [erste, gewaehlt, verlangt];
  for (const [arg, soll] of [[verlangt, verlangt], [undefined, gewaehlt], [liste("ro", { readOnly: true }), gewaehlt]]) {
    const win = hauptfenster({ gewaehlt });
    assert.equal(await context.createTaskDirect(win, arg, null, "Milch"), true);
    assert.equal(win.angelegt[0][2], soll);
    assert.equal(win.angelegt[0][1].calendar, soll);
  }
  const win = hauptfenster();
  await context.createTaskDirect(win, null, null, "Milch");
  assert.equal(win.angelegt[0][2], erste);
});

test("createTaskDirect: außerhalb des Aufgaben-Space im Aufgabenfenster, ohne Titel „New Task“", async () => {
  kalender = [liste("erste")];
  fensterAufrufe.length = 0;
  const win = hauptfenster();
  assert.equal(await context.createTaskDirect(win), true);
  assert.equal(win.angelegt[0][1].title, "New Task");
  assert.equal(win.angelegt[0][1].id, "uuid-1");
  assert.equal(fensterAufrufe.length, 1);
  assert.equal(win.auswahl.length, 0);
});

test("createTaskDirect: im Aufgaben-Space in der Liste gewählt, Titel zum Eintippen nur ohne Vorgabe", async () => {
  kalender = [liste("erste")];
  fensterAufrufe.length = 0;
  for (const [summary, mal] of [[null, 1], ["Milch", 0]]) {
    const win = hauptfenster({ tab: "tasks" });
    let edit = 0;
    win.__mcEditTaskTitle = () => edit++;
    assert.equal(await context.createTaskDirect(win, null, null, summary), true);
    assert.deepEqual(win.auswahl, [0]);
    assert.equal(edit, mal);
  }
  assert.equal(fensterAufrufe.length, 0);
});

test("createTaskDirect: eine mitgegebene Vorlage wird kopiert, nicht verändert", async () => {
  kalender = [liste("erste")];
  const vorlage = { title: "Alt", clone: () => ({ title: "Alt" }) };
  const win = hauptfenster();
  await context.createTaskDirect(win, null, null, "Neu", vorlage);
  assert.equal(win.angelegt[0][1].title, "Alt");
  assert.equal(vorlage.id, undefined);
});

test("createTaskDirect: die neue Aufgabe bekommt die Vorgaben des Fensters und die Fälligkeit", async () => {
  kalender = [liste("erste")];
  const vorgaben = [];
  const win = hauptfenster();
  win.setDefaultItemValues = (item, ...rest) => vorgaben.push(rest);
  await context.createTaskDirect(win, null, "faellig", "Milch", null, "tag");
  assert.deepEqual([...vorgaben[0]], [null, null, "faellig", "tag"]);
});

test("createTaskDirect: der Titel öffnet sich erst, wenn die Ansicht die Aufgabe zeigt", async () => {
  kalender = [liste("erste")];
  const win = hauptfenster({ tab: "tasks" });
  const tree = win.document.getElementById("calendar-task-tree");
  const zelle = { textContent: "alt" };
  win.document.getElementById = id => (id == "calendar-task-tree" ? tree : zelle);
  let gewartet = 0, offen = null;
  win.setTimeout = f => {
    if (++gewartet == 3) {
      zelle.textContent = "New Task";
    }
    setImmediate(f);
  };
  win.__mcEditTaskTitle = () => (offen = gewartet);
  await context.createTaskDirect(win);
  assert.equal(offen, 3);
});

test("createTaskDirect: erscheint die Aufgabe nicht in der Liste, öffnet das Aufgabenfenster und dort der Titel", async () => {
  kalender = [liste("erste")];
  const win = hauptfenster({ tab: "tasks" });
  const tree = { view: { selection: { select: i => win.auswahl.push(i) } }, mTaskArray: [] };
  win.document.getElementById = () => tree;
  let offen = 0;
  const nw = { __mcEditTaskTitle: () => offen++, document: { getElementById: () => ({ textContent: "New Task" }) } };
  const vorher = context.openTaskWindow;
  context.openTaskWindow = async () => nw;
  try {
    assert.equal(await context.createTaskDirect(win), true);
    assert.deepEqual([win.auswahl.length, offen], [0, 1]);
  } finally {
    context.openTaskWindow = vorher;
  }
});

test("hookTaskOpen: ein fremder Gegenstand bleibt beim Dialog; scheitert das Anlegen, öffnet der bisherige Dialog", async () => {
  context.Ci = {};
  const dialoge = [], neu = [];
  const win = { modifyEventWithDialog: () => dialoge.push(1), createTodoWithDialog: (...a) => neu.push(a) };
  context.hookTaskOpen(win, []);
  fensterAufrufe.length = 0;
  win.modifyEventWithDialog({});
  assert.deepEqual([dialoge.length, fensterAufrufe.length], [1, 0]);
  kalender = [liste("erste")];
  win.createTodoWithDialog("K", 2); // ohne Dokument scheitert das Anlegen
  await tick();
  assert.deepEqual(neu.map(a => [...a]), [["K", 2]]);
});

test("hookTaskOpen: Aufgaben öffnen im eigenen Fenster, Termine und der Umschalter bleiben beim Dialog; Abbau", async () => {
  class ITodo {}
  context.Ci = { calITodo: ITodo };
  const dialoge = [], neu = [];
  const orig = function (item, ...rest) { dialoge.push([item, ...rest]); return "dialog"; };
  const origNeu = (...args) => neu.push(args);
  const win = { modifyEventWithDialog: orig, createTodoWithDialog: origNeu };
  const restorers = [];
  context.hookTaskOpen(win, restorers);
  context.hookTaskOpen(win, restorers);
  assert.equal(restorers.length, 2);
  fensterAufrufe.length = 0;
  const aufgabe = new ITodo();
  assert.equal(win.modifyEventWithDialog(aufgabe), undefined);
  assert.equal(win.modifyEventWithDialog(aufgabe, true, null, true), "dialog");
  assert.equal(win.modifyEventWithDialog({}), "dialog");
  assert.equal(fensterAufrufe.length, 1);
  assert.equal(dialoge.length, 2);
  assert.equal(win.createTodoWithDialog.__mcOrig, origNeu);
  // keine nutzbare Liste: der bisherige Dialog
  kalender = [];
  win.document = { getElementById: () => null };
  win.createTodoWithDialog(undefined, 1);
  await tick();
  assert.equal(neu.length, 1);
  restorers.forEach(r => r());
  assert.equal(win.modifyEventWithDialog, orig);
  assert.equal(win.createTodoWithDialog, origNeu);
});

test("addTaskWindowFont: beide Schnitte einmal gelesen, nach einem Fehler neuer Versuch", async () => {
  let gelesen = 0, scheitert = true;
  const main = { async fetch() {
    gelesen++;
    if (scheitert) {
      throw new Error("x");
    }
    return { arrayBuffer: async () => new ArrayBuffer(4) };
  } };
  const faces = [];
  const nw = {
    FontFace: class { constructor(name, data, o) { Object.assign(this, { name, data, ...o }); } },
    document: { fonts: { add: f => faces.push(f) } },
  };
  await context.addTaskWindowFont(main, nw);
  assert.equal(faces.length, 0);
  scheitert = false;
  gelesen = 0;
  await context.addTaskWindowFont(main, nw);
  await context.addTaskWindowFont(main, nw);
  assert.equal(gelesen, 2);
  assert.deepEqual(faces.map(f => f.style), ["normal", "italic", "normal", "italic"]);
  assert.notEqual(faces[0].data, faces[2].data);
});
