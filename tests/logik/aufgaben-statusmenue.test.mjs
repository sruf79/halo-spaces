// Aufgaben: Thunderbirds Menüs „Progress“ heißen „Status“ und setzen die drei Zustände bzw. „Canceled“ (hookTaskStageMenus)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

let nr = 0;
const aufgabe = (status, prozent = 0, mehr = {}) => {
  const t = { id: `t${++nr}`, status, percentComplete: prozent, calendar: { schreibbar: true }, get isCompleted() { return this.status == "COMPLETED"; },
    set isCompleted(an) { this.status = an ? "COMPLETED" : null; this.percentComplete = an ? 100 : 0; }, ...mehr };
  t.clone = () => Object.defineProperties({}, Object.getOwnPropertyDescriptors(t));
  return t;
};

function aufbau(gewaehlt = [], { stand = t => t } = {}) {
  const x = lade();
  x.context.log = (...a) => protokoll.push(a);
  const protokoll = [], gespeichert = [], folge = [];
  x.context.ChromeUtils.importESModule = () => ({ cal: { acl: { isCalendarWritable: c => c.schreibbar, userCanModifyItem: t => !t.fremd } } });
  x.context.saveTaskChange = async (_w, task, change, commit) => {
    if (task.scheitert) throw new Error("Server sagt nein");
    const next = change(stand(task));
    if (next) {
      await commit("modify", next.item, next.calendar, next.old, null);
      gespeichert.push(next);
    }
  };
  const win = fenster({ getSelectedTasks: () => gewaehlt, doTransaction: async () => folge.push("gespeichert"), startBatchTransaction: () => folge.push("auf"), endBatchTransaction: () => folge.push("zu") });
  const d = win.document;
  const popup = el(d, "menupopup", { is: "calendar-task-progress-menupopup" },
    ...[0, 25, 50, 75, 100].map(p => el(d, "menuitem", { command: `calendar_percentComplete-${p}_command` })));
  const menu = el(d, "menu", { "data-l10n-id": "calendar-context-menu-progress", accesskey: "P" }, popup);
  d.body.append(menu);
  const ab = [];
  x.hookTaskStageMenus = x.context.hookTaskStageMenus;
  x.hookTaskStageMenus(win, ab);
  const punkte = () => popup.querySelectorAll(":scope > menuitem.mc-stage");
  const zeige = () => {
    popup.feuere("popupshowing");
    return punkte().map((m, k) => (m.hasAttribute("checked") ? k : -1)).filter(k => k >= 0);
  };
  const waehle = async k => {
    punkte()[k].feuere("command");
    await new Promise(r => setImmediate(r));
  };
  return { x, win, d, popup, menu, ab, punkte, zeige, waehle, gespeichert, folge, protokoll };
}

test("Status-Menü: vier Zustände statt der Prozentstufen, einmal gebaut; Menü heißt „Status“", () => {
  const a = aufbau([aufgabe(null)]);
  assert.equal(a.menu.getAttribute("label"), "Status");
  assert.equal(a.menu.hasAttribute("data-l10n-id") || a.menu.hasAttribute("accesskey"), false);
  a.zeige();
  a.zeige();
  assert.deepEqual(a.punkte().map(m => m.getAttribute("label")), ["Open", "In Progress", "Completed", "Canceled"]);
  assert.equal(a.popup.querySelectorAll('menuitem[command^="calendar_percentComplete-"]').every(m => m.hidden), true);
  a.x.hookTaskStageMenus(a.win, a.ab); // zweites Mal: nichts
  assert.equal(a.ab.length, 1);
});

test("Status-Menü: Häkchen am gemeinsamen Zustand, bei gemischter oder leerer Auswahl keins", () => {
  assert.deepEqual(aufbau([aufgabe(null)]).zeige(), [0]);
  assert.deepEqual(aufbau([aufgabe("IN-PROCESS"), aufgabe(null, 30)]).zeige(), [1]);
  assert.deepEqual(aufbau([aufgabe("COMPLETED", 100)]).zeige(), [2]);
  assert.deepEqual(aufbau([aufgabe("CANCELLED", 40)]).zeige(), [3]);
  assert.deepEqual(aufbau([aufgabe(null), aufgabe("CANCELLED")]).zeige(), []);
  assert.deepEqual(aufbau([]).zeige(), []);
});

test("Status-Menü: nur in einer als Tab geöffneten Aufgabe bleiben Thunderbirds Stufen", () => {
  const a = aufbau([aufgabe(null)]);
  a.win.gTabmail = { currentTabInfo: { mode: { type: "calendarTask" } } };
  a.zeige();
  assert.equal(a.punkte().every(m => m.hidden), true);
  assert.equal(a.popup.querySelectorAll("menuitem[command]").some(m => m.hidden), false);
  a.win.gTabmail.currentTabInfo.mode.type = "tasks";
  a.zeige();
  assert.equal(a.punkte().some(m => m.hidden), false);
});

test("Status-Menü: ein Untermenü darin löst nichts aus, ohne lesbare Auswahl kein Abbruch", () => {
  const a = aufbau();
  a.win.getSelectedTasks = () => {
    throw new Error("Ansicht weg");
  };
  const innen = el(a.d, "menupopup");
  a.popup.append(innen);
  innen.feuere("popupshowing");
  assert.equal(a.punkte().length, 0);
  assert.deepEqual(a.zeige(), []);
});

test("Status-Menü: mehrere Aufgaben in einem Schritt, nur die mit anderem Zustand und Schreibrecht", async () => {
  const offen = aufgabe(null), laeuft = aufgabe("IN-PROCESS", 20), gesperrt = aufgabe(null, 0, { calendar: { schreibbar: false } }), fremd = aufgabe(null, 0, { fremd: true });
  const a = aufbau([offen, laeuft, gesperrt, fremd]);
  a.zeige();
  await a.waehle(1);
  assert.deepEqual(a.gespeichert.map(s => s.old), [offen]);
  assert.equal(a.gespeichert[0].item.percentComplete, 50);
  assert.equal(offen.percentComplete, 0, "nur die Kopie geändert");
  assert.deepEqual(a.folge, ["auf", "zu", "gespeichert"], "Schritt beendet, bevor der Server antwortet");
  // alle haben den Zustand schon: nicht einmal ein leerer Rückgängig-Schritt
  const b = aufbau([laeuft]);
  b.zeige();
  await b.waehle(1);
  assert.deepEqual(b.folge, []);
});

test("Status-Menü: „Canceled“ und zurück auf „Open“", async () => {
  const a = aufbau([aufgabe("IN-PROCESS", 40), aufgabe("COMPLETED", 100)]);
  a.zeige();
  await a.waehle(3);
  assert.deepEqual(a.gespeichert.map(s => [s.item.status, s.item.percentComplete]), [["CANCELLED", 40], ["CANCELLED", 0]]);
  const b = aufbau([aufgabe("CANCELLED", 40)]);
  b.zeige();
  await b.waehle(0);
  assert.equal(b.x.taskShownStage(b.gespeichert[0].item), 0);
  assert.equal(b.x.isTaskCancelled(b.gespeichert[0].item), false);
});

test("Status-Menü: gilt der frische Stand – inzwischen gelöscht oder schon so gesetzt: nichts speichern", async () => {
  for (const stand of [() => null, () => aufgabe("COMPLETED", 100)]) {
    const a = aufbau([aufgabe(null)], { stand });
    a.zeige();
    await a.waehle(2);
    assert.equal(a.gespeichert.length, 0);
    assert.deepEqual(a.folge, [], "auch kein leerer Rückgängig-Schritt");
  }
});

test("Status-Menü: scheitert eine Aufgabe, werden die übrigen gespeichert und der Schritt geschlossen", async () => {
  const a = aufbau([aufgabe(null, 0, { scheitert: true }), aufgabe(null)]);
  a.zeige();
  await a.waehle(2);
  assert.equal(a.gespeichert.length, 1);
  assert.deepEqual(a.folge, ["auf", "zu", "gespeichert"]);
  assert.equal(a.protokoll.length, 1);
});

test("Status-Menü: Abschalten bringt Thunderbirds Menü samt Übersetzung zurück", () => {
  const a = aufbau([aufgabe(null)]);
  a.zeige();
  a.ab[0]();
  assert.equal(a.punkte().length, 0);
  assert.equal(a.popup.querySelectorAll("menuitem[command]").some(m => m.hidden), false);
  assert.equal(a.menu.getAttribute("data-l10n-id"), "calendar-context-menu-progress");
  a.popup.feuere("popupshowing");
  assert.equal(a.punkte().length, 0);
});
