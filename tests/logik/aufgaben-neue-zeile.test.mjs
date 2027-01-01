// Zeile „New Task“ unter den Aufgaben-Karten: Getipptes geht nie still verloren und landet in der richtigen Liste.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const ruhe = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setImmediate(r));
  }
};
const liste = (id, mehr = {}) => ({ id, name: id, readOnly: false, disabled: false, aufgaben: true, ...mehr,
  getProperty(k) { return k == "capabilities.tasks.supported" ? this.aufgaben : k == "disabled" ? this.disabled : null; } });

function aufbau({ listen = [liste("Privat")], gewaehlt = listen[0], ansicht = "all", board = false, lehntAb = () => false } = {}) {
  const h = lade({ prefs: { "extensions.mailcards.taskList": ansicht } });
  let nr = 0;
  class CalTodo {
    setProperty(k, v) { (this.eigen ??= {})[k] = v; }
    getProperty(k) { return this.eigen?.[k] ?? null; }
    getCategories() { return []; }
  }
  const tz = { tzid: "Europe/Vienna" };
  const cal = { getUUID: () => `neu-${++nr}`, dtz: { defaultTimezone: tz, now: () => ({ isValid: true, isDate: false, year: 2027, month: 0, day: 1 }) },
    acl: { isCalendarWritable: c => !c.readOnly, userCanModifyItem: () => true, userCanAddItemsToCalendar: () => true }, manager: { getCalendars: () => listen } };
  const Cu = h.context.ChromeUtils.importESModule;
  h.context.ChromeUtils.importESModule = name => name.endsWith("CalTodo.sys.mjs") ? { CalTodo } : name.endsWith("calUtils.sys.mjs") ? { cal } : Cu(name);
  h.context.Services.startup = { shuttingDown: false };
  const hinweise = [], angelegt = [];
  h.context.hinweise = hinweise;
  vm.runInContext("showSaveFailed = (w, title, calendar, edit) => { const n = { title, liste: calendar.name, edit, weg: false }; hinweise.push(n); return () => { n.weg = true; }; };", h.context);
  const win = fenster({ requestAnimationFrame(fn) { return win.setTimeout(fn, 16); }, setInterval: () => 0, clearInterval() {},
    KeyboardEvent: class { constructor(type, mehr) { Object.assign(this, { type }, mehr); } }, getSelectedCalendar: () => welt.gewaehlt });
  const welt = { gewaehlt };
  win.doTransaction = async (art, item, calendar) => {
    angelegt.push({ art, title: item.title, liste: calendar.id, item });
    if (lehntAb(item, calendar, angelegt.length)) {
      throw new Error("abgelehnt");
    }
  };
  const d = win.document;
  const tree = el(d, "tree#calendar-task-tree");
  Object.assign(tree, { mTaskArray: [], invalidate() {}, view: { selection: { isSelected: () => false, clearSelection() {} } } });
  d.body.append(el(d, "vbox", {}, tree));
  d.documentElement.setAttribute("mc-task-list", "");
  d.documentElement.toggleAttribute("mc-task-board", board);
  const create = d.createElementNS;
  d.createElementNS = (ns, n) => {
    const e = create(ns, n);
    if (n == "input") {
      e.value = "";
    }
    e.dispatchEvent = ev => e.feuere(ev.type, ev);
    e.checkVisibility = () => true;
    e.scrollIntoView = () => {};
    return e;
  };
  const schnell = [];
  vm.runInContext("enhancer = { updateListHeader() {} }", h.context);
  vm.runInContext("enhancer", h.context).openQuickCreate = (...a) => schnell.push(a);
  vm.runInContext("hookTaskCards", h.context)(win, []);
  win.weiter(20);
  const zeile = () => d.querySelector(".mc-tc-new");
  const oeffne = () => {
    zeile().feuere("mousedown", { button: 0 });
    return zeile().querySelector("input");
  };
  const tippe = (feld, text, taste) => {
    feld.value = text;
    if (taste) {
      feld.feuere("keydown", { key: taste });
    }
  };
  const verlasse = (feld, ziel = d.body) => {
    d.activeElement = ziel;
    feld.feuere("blur", { bubbles: false });
    win.weiter(20);
  };
  return { h, win, d, welt, zeile, oeffne, tippe, verlasse, angelegt, hinweise, schnell, tree };
}

test("Neue Aufgabe in der Zeile: Enter legt sie in der gewählten Liste an, das Feld bleibt für die nächste offen", async () => {
  const s = aufbau({ listen: [liste("Privat"), liste("Arbeit")] });
  s.welt.gewaehlt = liste("Arbeit");
  const feld = s.oeffne();
  s.tippe(feld, "  Milch kaufen ", "Enter");
  s.tippe(feld, "Brot", "Enter");
  await ruhe();
  assert.deepEqual(s.angelegt.map(a => [a.title, a.liste]), [["Milch kaufen", "Arbeit"], ["Brot", "Arbeit"]]);
  assert.notEqual(s.angelegt[0].item.id, s.angelegt[1].item.id);
  assert.equal(feld.value, "");
});

test("Neue Aufgabe in der Zeile: Klick daneben speichert das Getippte einmal, Esc und ein leeres Feld legen nichts an", async () => {
  const s = aufbau();
  let feld = s.oeffne();
  s.tippe(feld, "Zahnarzt anrufen");
  s.verlasse(feld);
  await ruhe();
  assert.deepEqual(s.angelegt.map(a => a.title), ["Zahnarzt anrufen"]);
  assert.equal(s.zeile().hasAttribute("data-editing"), false);
  feld = s.oeffne();
  s.tippe(feld, "doch nicht", "Escape");
  s.win.weiter(20);
  s.verlasse(s.oeffne());
  await ruhe();
  assert.equal(s.angelegt.length, 1);
});

test("Neue Aufgabe in der Zeile: ein anderes Fenster im Vordergrund beendet die Eingabe nicht", () => {
  const s = aufbau();
  const feld = s.oeffne();
  s.tippe(feld, "angefangen");
  s.verlasse(feld, feld); // Fokus bleibt im Dokument auf dem Feld
  assert.equal(s.angelegt.length, 0);
  assert.equal(s.zeile().querySelector("input").value, "angefangen");
});

test("Neue Aufgabe in der Zeile: beim Klick auf eine andere Liste landet das Getippte noch in der bisherigen", async () => {
  const s = aufbau({ listen: [liste("Privat"), liste("Arbeit")] });
  const feld = s.oeffne();
  s.tippe(feld, "Steuer");
  s.welt.gewaehlt = liste("Arbeit");
  s.verlasse(feld);
  await ruhe();
  assert.deepEqual(s.angelegt.map(a => a.liste), ["Privat"]);
});

test("Neue Aufgabe in der Zeile: Karten und Kanban neu gezeichnet – Getipptes bleibt stehen", () => {
  for (const board of [false, true]) {
    const s = aufbau({ board });
    const feld = s.oeffne();
    s.tippe(feld, "halb fertig");
    s.d.documentElement.toggleAttribute("mc-task-board", !board); // Ansicht gewechselt
    s.tree.invalidate();
    s.win.weiter(20);
    const felder = s.d.querySelectorAll(".mc-tc-new input");
    assert.equal(felder.length, 1);
    assert.equal(felder[0].value, "halb fertig");
  }
});

test("Neue Aufgabe in der Zeile: abgelehnt kommt der Titel zurück ins leere Feld, der zweite Versuch behält die Kennung", async () => {
  const s = aufbau({ lehntAb: (i, c, n) => n == 1 });
  const feld = s.oeffne();
  s.tippe(feld, "Milch", "Enter");
  await ruhe();
  assert.equal(feld.value, "Milch");
  assert.equal(s.hinweise.length, 1);
  feld.feuere("keydown", { key: "Enter" });
  await ruhe();
  assert.equal(s.angelegt[1].item.id, s.angelegt[0].item.id);
  assert.equal(s.hinweise[0].weg, true);
});

test("Neue Aufgabe in der Zeile: abgelehnt, während schon die nächste getippt wird – beide bleiben", async () => {
  const s = aufbau({ lehntAb: (i, c, n) => n == 1 });
  const feld = s.oeffne();
  s.tippe(feld, "Milch", "Enter");
  feld.value = "Brot";
  await ruhe();
  assert.equal(feld.value, "Brot");
  assert.equal(s.hinweise[0].title, "Milch");
  s.hinweise[0].edit(); // „Edit“: die Zeile ist besetzt, also ins Schnellfenster
  assert.equal(s.schnell[0][4].values.title, "Milch");
  assert.equal(s.schnell[0][4].values.calendar, "Privat");
});

test("Neue Aufgabe in der Zeile: nach dem Verlassen abgelehnt – „Edit“ holt den Titel in die Zeile zurück", async () => {
  const s = aufbau({ lehntAb: (i, c, n) => n == 1 });
  const feld = s.oeffne();
  s.tippe(feld, "Milch");
  s.verlasse(feld);
  await ruhe();
  s.win.weiter(20);
  assert.equal(s.hinweise[0].edit(), true);
  assert.equal(s.zeile().querySelector("input").value, "Milch");
});

test("Neue Aufgabe in der Zeile: Merkmale der Ansicht, damit sie dort sichtbar bleibt; in „Completed“ keine Zeile", async () => {
  const neu = async ansicht => {
    const s = aufbau({ ansicht });
    s.tippe(s.oeffne(), "x", "Enter");
    await ruhe();
    return s.angelegt[0].item;
  };
  assert.equal((await neu("today")).dueDate.isDate, true);
  assert.equal((await neu("scheduled")).dueDate.isDate, true);
  assert.equal((await neu("important")).priority, 1);
  assert.equal((await neu("archived")).getProperty("X-HALO-ARCHIVED"), "1");
  assert.equal((await neu("progress")).percentComplete, 50);
  assert.equal((await neu("all")).dueDate, undefined);
  assert.equal(aufbau({ ansicht: "completed" }).zeile(), null);
});

test("Neue Aufgabe in der Zeile: schreibgeschützte Liste nimmt keine Eingabe an", () => {
  const s = aufbau({ listen: [liste("Abo", { readOnly: true }), liste("Privat")] });
  assert.equal(s.oeffne(), null);
});

bekannterFehler("Neue Aufgabe in der Zeile: ist noch ein Kalender ohne Aufgaben gewählt, kommt sie in die erste Liste, die Aufgaben aufnimmt", async () => {
  const s = aufbau({ listen: [liste("Feiertage", { aufgaben: false }), liste("Abo", { readOnly: true }), liste("Privat")], lehntAb: (i, c) => !c.aufgaben });
  s.tippe(s.oeffne(), "Milch", "Enter");
  await ruhe();
  assert.deepEqual(s.angelegt.map(a => a.liste), ["Privat"]);
});
