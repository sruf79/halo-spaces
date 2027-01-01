// Erledigte Aufgaben wieder öffnen (erfundene Aufgaben)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function umgebung(ja = true) {
  const l = lade();
  const gespeichert = [];
  l.context.confirmReopen = async () => ja;
  const aufgabe = (id, fertig, scheitert) => {
    const t = {
      id, isCompleted: fertig, percentComplete: fertig ? 100 : 0, completedDate: fertig ? "gestern" : null,
      clone: () => ({ ...t }),
      calendar: { modifyItem: async neu => { if (scheitert) { throw new Error("nur lesbar"); } gespeichert.push(neu); } },
    };
    return t;
  };
  return { ...l, gespeichert, aufgabe };
}

test("Wieder öffnen: ohne erledigte Aufgabe nichts; Abbrechen ändert nichts", async () => {
  const u = umgebung(false);
  assert.equal(await u.reopenTasks({}, [u.aufgabe("a", false), null]), false);
  assert.equal(await u.reopenTasks({}, [u.aufgabe("a", true)]), true);
  assert.equal(u.gespeichert.length, 0);
});

test("Wieder öffnen ohne Transaktion: jede erledigte einzeln, ein Fehler hält die übrigen nicht auf", async () => {
  const u = umgebung();
  assert.equal(await u.reopenTasks({}, [u.aufgabe("a", true, true), u.aufgabe("b", true), u.aufgabe("c", false)]), true);
  assert.deepEqual(u.gespeichert.map(t => [t.id, t.isCompleted, t.percentComplete, t.completedDate]), [["b", false, 0, null]]);
});

test("Wieder öffnen mit Transaktion: auf dem frischen Stand; inzwischen offene bleiben", async () => {
  const u = umgebung();
  const schritte = [];
  const stand = { a: u.aufgabe("a", true), b: u.aufgabe("b", false) };
  u.context.saveTaskChange = async (win, task, aendern) => {
    schritte.push(aendern(stand[task.id]));
    if (task.id === "b") {
      throw new Error("weg");
    }
  };
  assert.equal(await u.reopenTasks({ doTransaction() {} }, [u.aufgabe("a", true), u.aufgabe("b", true)]), true);
  assert.equal(schritte[0].item.isCompleted, false);
  assert.equal(schritte[0].old, stand.a);
  assert.equal(schritte[1], null);
  assert.equal(u.gespeichert.length, 0);
});
