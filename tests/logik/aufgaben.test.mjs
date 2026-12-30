// Aufgaben: Zustand über den Standard-Status (nie STATUS:NONE), Prozentwerte bleiben erhalten
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// Nachbau von Thunderbirds CalTodo, soweit es um Status und Prozent geht (CalTodo.sys.mjs:
// erledigt über Datum, 100 % oder COMPLETED; false entfernt STATUS, PERCENT-COMPLETE und COMPLETED)
function aufgabe({ status = null, percentComplete = 0, completedDate = null } = {}) {
  return {
    status, percentComplete, completedDate,
    get isCompleted() {
      return this.completedDate != null || this.percentComplete == 100 || this.status == "COMPLETED";
    },
    set isCompleted(v) {
      if (v) {
        this.completedDate ??= "jetzt";
        this.status = "COMPLETED";
        this.percentComplete = 100;
      } else {
        this.completedDate = null;
        this.status = null;
        this.percentComplete = 0;
      }
    },
  };
}
const stand = a => [a.status, a.percentComplete, a.completedDate];

test("Aufgaben: Zustand aus Status, Prozentwerte anderer Programme zählen mit", () => {
  const { taskStage } = lade();
  assert.equal(taskStage(aufgabe()), 0);
  assert.equal(taskStage(aufgabe({ status: "NEEDS-ACTION" })), 0);
  assert.equal(taskStage(aufgabe({ status: "NONE" })), 0); // früher geschrieben, wird weiter gelesen
  assert.equal(taskStage(aufgabe({ status: "NEEDS-ACTION", percentComplete: 30 })), 1);
  assert.equal(taskStage(aufgabe({ status: "IN-PROCESS" })), 1);
  assert.equal(taskStage(aufgabe({ percentComplete: 50 })), 1);
  assert.equal(taskStage(aufgabe({ percentComplete: 100 })), 2);
  assert.equal(taskStage(aufgabe({ status: "COMPLETED" })), 2);
  assert.equal(taskStage(aufgabe({ completedDate: "gestern" })), 2);
});

test("Aufgaben: drei Zustände in der Oberfläche, Abgesagte stehen unter Completed ohne Änderung der Werte", () => {
  const { TASK_STAGES, isTaskCancelled, taskShownStage, taskStage } = lade();
  // (Felder aus dem vm-Kontext: über JSON vergleichen)
  assert.equal(JSON.stringify(TASK_STAGES), JSON.stringify([["open", "Open|tasks"], ["progress", "In Progress"], ["done", "Completed"]]));
  // IN-PROCESS ohne Prozent (anderes Programm): In Arbeit
  assert.equal(taskShownStage(aufgabe({ status: "IN-PROCESS" })), 1);
  // abgesagt, auch mit 30 %: Completed in der Anzeige, taskStage bleibt 1
  const ab = aufgabe({ status: "CANCELLED", percentComplete: 30 });
  assert.equal(isTaskCancelled(ab), true);
  assert.equal(taskShownStage(ab), 2);
  assert.equal(taskStage(ab), 1);
  assert.deepEqual(stand(ab), ["CANCELLED", 30, null]);
  assert.equal(taskShownStage(aufgabe({ status: "CANCELLED" })), 2);
  assert.equal(isTaskCancelled(aufgabe({ status: "NEEDS-ACTION" })), false);
  assert.equal(isTaskCancelled(null), false);
  assert.equal(taskShownStage(aufgabe()), 0);
});

test("Aufgaben: Zustand setzen schreibt nur erlaubte Status, Prozent unter 100 bleibt bei In Arbeit", () => {
  const { setTaskStage } = lade();
  const a = aufgabe({ status: "NEEDS-ACTION", percentComplete: 30 });
  setTaskStage(a, 1);
  assert.deepEqual(stand(a), ["IN-PROCESS", 30, null]);
  setTaskStage(a, 2);
  assert.deepEqual(stand(a), ["COMPLETED", 100, "jetzt"]);
  setTaskStage(a, 0); // erledigt → offen
  assert.deepEqual(stand(a), ["NEEDS-ACTION", 0, null]);
  setTaskStage(a, 1); // ohne Vorwert 50 %
  assert.deepEqual(stand(a), ["IN-PROCESS", 50, null]);
  const b = aufgabe({ status: "COMPLETED", percentComplete: 100, completedDate: "gestern" });
  setTaskStage(b, 1); // erledigt → in Arbeit: kein 100 % mehr
  assert.deepEqual(stand(b), ["IN-PROCESS", 50, null]);
});

test("Aufgaben: frische Aufgabe in Arbeit setzen ergibt IN-PROCESS mit 50 % und Zustand 1", () => {
  const { setTaskStage, taskStage } = lade();
  const a = aufgabe();
  setTaskStage(a, 1);
  assert.deepEqual(stand(a), ["IN-PROCESS", 50, null]);
  assert.equal(taskStage(a), 1);
});

test("Aufgaben: Absagen behält den Prozentwert unter 100", () => {
  const { setTaskCancelled } = lade();
  const a = aufgabe({ status: "IN-PROCESS", percentComplete: 30 });
  setTaskCancelled(a);
  assert.deepEqual(stand(a), ["CANCELLED", 30, null]);
  const b = aufgabe({ status: "COMPLETED", percentComplete: 100, completedDate: "gestern" });
  setTaskCancelled(b);
  assert.deepEqual(stand(b), ["CANCELLED", 0, null]);
});

test("Aufgaben: nur die sichtbare Erinnerung ersetzen, auch zweimal vom selben Stand", () => {
  const { swapAlarm, alarmKey } = lade();
  const al = min => ({ action: "DISPLAY", related: 1, offset: { inSeconds: -min * 60 } });
  const A = al(60), X = al(1440), shown = alarmKey(A);
  const min = list => Array.from(list, a => -a.offset.inSeconds / 60);
  assert.deepEqual(min(swapAlarm([A, X], shown, [], al(5))), [5, 1440]);
  assert.deepEqual(min(swapAlarm([A, X], shown, [], null)), [1440]);
  // zweite Wahl: die erste ist gespeichert, ist gescheitert, hat entfernt
  assert.deepEqual(min(swapAlarm([al(5), X], shown, [alarmKey(al(5))], al(15))), [15, 1440]);
  assert.deepEqual(min(swapAlarm([A, X], shown, [alarmKey(al(5))], al(15))), [15, 1440]);
  assert.deepEqual(min(swapAlarm([X], shown, [null], al(30))), [30, 1440]);
  // Wahl gleich einer weiteren: nicht doppelt
  assert.deepEqual(min(swapAlarm([A, X], shown, [], al(1440))), [1440]);
});

test("Aufgaben: die Tabellenansicht ist gestrichen, ein gespeichertes „table“ zeigt Karten und wird einmal gelöscht", () => {
  const KEY = "extensions.mailcards.taskView";
  const alt = lade({ prefs: { [KEY]: "table" } });
  assert.equal(alt.taskView(), "list");
  assert.equal(alt.prefs.has(KEY), false);
  assert.equal(alt.taskView(), "list");
  assert.equal(lade({ prefs: { [KEY]: "board" } }).taskView(), "board");
  assert.equal(lade().taskView(), "list");
  assert.equal(lade({ prefs: { [KEY]: "Unsinn" } }).taskView(), "list");
});

test("Aufgaben: die Tabellenansicht ist gestrichen, ein gespeichertes „table“ zeigt Karten und wird einmal gelöscht", () => {
  const KEY = "extensions.mailcards.taskView";
  const alt = lade({ prefs: { [KEY]: "table" } });
  assert.equal(alt.taskView(), "list");
  assert.equal(alt.prefs.has(KEY), false);
  assert.equal(alt.taskView(), "list");
  assert.equal(lade({ prefs: { [KEY]: "board" } }).taskView(), "board");
  assert.equal(lade().taskView(), "list");
  assert.equal(lade({ prefs: { [KEY]: "Unsinn" } }).taskView(), "list");
});
