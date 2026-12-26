// „Diesen und folgende“: nach dem Anlegen des neuen Teils liest currentHead die alte Serie neu
// (UUmPQ). Scheitert dieses Nachlesen, muss die alte Serie trotzdem vor dem Vorkommen enden,
// sonst liefe sie neben dem neuen Teil weiter und jeder künftige Termin stünde doppelt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// Attrappen-Fenster: Rückfrage und Teilen der Serie sind ersetzt, Speichern und Löschen laufen wie in Thunderbird
function fenster(getItem) {
  const x = lade();
  const ctx = x.context;
  const calUtils = {
    acl: { isCalendarWritable: () => true, userCanModifyItem: () => true },
    item: { findWindow: () => null },
    window: { promptDeleteItems: () => true },
  };
  class CalModifyTransaction {
    constructor(...args) {
      this.args = args;
    }
  }
  ctx.ChromeUtils.importESModule = name =>
    String(name).includes("calUtils") ? { cal: calUtils } :
      String(name).includes("CalTransactionManager") ? { CalModifyTransaction } : {};
  ctx.askOccurrenceFollowing = () => 2;
  const split = { head: { teil: "head" }, tail: { teil: "tail" } };
  ctx.splitSeries = item => (item === parent ? split : { head: { teil: "head-neu", von: item } });
  const calendar = { id: "k1", getItem };
  const parent = { id: "serie", calendar };
  const occ = { isEvent: () => true, parentItem: parent, recurrenceId: {}, calendar };
  const log = { dialog: [], tx: [], commit: [] };
  const batch = { commit: t => (log.commit.push(t), Promise.resolve()) };
  const win = {
    calendarViewController: { deleteOccurrences() {} },
    modifyEventWithDialog() {},
    openEventDialog: (item, cal, mode, onSave) => log.dialog.push({ item, onSave }),
    doTransaction: (action, item, cal, old) => (log.tx.push({ action, item, old }), Promise.resolve()),
    startBatchTransaction: () => {
      win.gCalBatchTransaction = batch;
    },
    endBatchTransaction: () => {
      win.gCalBatchTransaction = null;
    },
    gCalBatchTransaction: null,
  };
  ctx.hookFollowingOccurrences(win, []);
  return { win, occ, parent, split, log };
}

const scheitert = () => Promise.reject(new Error("Lesefehler"));

test("Nachlesen scheitert: alte Serie endet trotzdem vor dem Vorkommen (Speichern)", async () => {
  const { win, occ, parent, split, log } = fenster(scheitert);
  win.modifyEventWithDialog(occ);
  assert.equal(log.dialog.length, 1);
  await log.dialog[0].onSave({ teil: "neu" }, parent.calendar, null, null);
  assert.deepEqual(log.tx.map(t => t.action), ["add"]);
  assert.equal(log.commit.length, 1, "alte Serie wird gekürzt");
  assert.equal(log.commit[0].args[0], split.head);
  assert.equal(log.commit[0].args[2], parent);
});

test("Nachlesen scheitert: alte Serie endet trotzdem vor dem Vorkommen (Löschen)", async () => {
  const { win, occ, parent, split, log } = fenster(scheitert);
  win.calendarViewController.deleteOccurrences([occ], false, false);
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(log.tx.map(t => t.action), ["modify"]);
  assert.equal(log.tx[0].item, split.head);
  assert.equal(log.tx[0].old, parent);
});

test("Nachlesen gelingt: gekürzt wird der Stand, der jetzt im Kalender steht", async () => {
  const jetzt = { id: "serie", stand: "neu" };
  const { win, occ, parent, log } = fenster(() => Promise.resolve(jetzt));
  win.modifyEventWithDialog(occ);
  await log.dialog[0].onSave({ teil: "neu" }, parent.calendar, null, null);
  assert.equal(log.commit.length, 1);
  assert.equal(log.commit[0].args[0].von, jetzt);
  assert.equal(log.commit[0].args[2], jetzt);
});
