// Schnellfenster: der Hinweis „konnte nicht gespeichert werden“
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context } = lade();
const run = code => vm.runInContext(code, context);
const tick = () => new Promise(r => setImmediate(r));

// Leiste des Hauptfensters: appendNotification liefert den Hinweis erst später
function fenster() {
  const box = {
    PRIORITY_WARNING_HIGH: 7, liste: [], entfernt: [],
    appendNotification(id, props, buttons) {
      const note = { id, props, buttons, isConnected: true };
      this.liste.push(note);
      return Promise.resolve(note);
    },
    removeNotification(note) {
      note.isConnected = false;
      this.entfernt.push(note);
    },
  };
  return { box, w: { closed: false, specialTabs: { msgNotificationBar: box } } };
}
const offen = () => run("saveFailedNotes.size");

test("showSaveFailed: Text mit Titel und Kalender, ohne „edit“ kein Knopf, je Ablehnung ein eigener Hinweis", async () => {
  const { box, w } = fenster();
  const a = context.showSaveFailed(w, "Essen", { name: "Privat" });
  const b = context.showSaveFailed(w, "Essen", { name: "Privat" });
  await tick();
  assert.equal(box.liste[0].props.label, "“Essen” couldn’t be saved to “Privat”.");
  assert.equal(box.liste[0].props.priority, 7);
  assert.equal(box.liste[0].buttons.length, 0);
  assert.notEqual(box.liste[0].id, box.liste[1].id);
  a();
  b();
  assert.equal(box.entfernt.length, 2);
  assert.equal(offen(), 0);
});

test("showSaveFailed: vor dem Erscheinen entfernt, verschwindet der Hinweis gleich danach", async () => {
  const { box, w } = fenster();
  context.showSaveFailed(w, "Essen", { name: "Privat" })();
  assert.equal(box.entfernt.length, 0);
  await tick();
  assert.equal(box.entfernt.length, 1);
});

test("showSaveFailed: „Edit“ entfernt den Hinweis nur, wenn die Eingabe zurückkam", async () => {
  const { box, w } = fenster();
  let geht = false;
  context.showSaveFailed(w, "Essen", { name: "Privat" }, () => geht);
  await tick();
  const [knopf] = box.liste[0].buttons;
  assert.equal(knopf.label, "Edit");
  assert.equal(knopf.callback(), true);
  assert.equal(box.entfernt.length, 0);
  geht = undefined; // (nur ausdrückliches false hält ihn)
  knopf.callback();
  assert.equal(box.entfernt.length, 1);
});

test("showSaveFailed: vom Nutzer geschlossen oder Fenster zu – nichts mehr zu entfernen", async () => {
  const { box, w } = fenster();
  const weg = context.showSaveFailed(w, "Essen", { name: "Privat" });
  await tick();
  box.liste[0].props.eventCallback("removed");
  assert.equal(offen(), 0);
  w.closed = true;
  weg();
  assert.equal(box.entfernt.length, 0);
});

test("showTasksNotSaved: eine Aufgabe mit Titel in Anführungszeichen, mehrere als Anzahl ohne", async () => {
  const { box, w } = fenster();
  const privat = { name: "Privat" };
  context.showTasksNotSaved(w, [{ title: "Essen", calendar: privat }]);
  context.showTasksNotSaved(w, ["a", "b", "c"].map(title => ({ title, calendar: privat })));
  await tick();
  assert.deepEqual(box.liste.map(n => n.props.label),
    ["“Essen” couldn’t be saved to “Privat”.", "3 tasks couldn’t be saved to “Privat”."]);
});
