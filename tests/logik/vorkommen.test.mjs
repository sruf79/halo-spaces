// Detailspalte der Aufgaben: Änderung an einem Vorkommen einer Serie fragt wie
// Apple Kalender „nur dieses“ / „alle“ (Thunderbirds Rückfrage)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { occurrenceScope, shiftSeriesTime } = lade();
const H = 3600000, D = 24 * H;

test("Vorkommen: Antwort der Rückfrage – 1 nur dieses, 3 alle, Abbrechen und das ausgeblendete „folgende“ ändern nichts", () => {
  assert.equal(occurrenceScope(1), "occurrence");
  assert.equal(occurrenceScope(3), "series");
  assert.equal(occurrenceScope(0), null);
  assert.equal(occurrenceScope(2), null);
  assert.equal(occurrenceScope(undefined), null);
});

test("Vorkommen: bei „alle“ verschiebt ein neues Datum die Serie um dieselbe Spanne", () => {
  const serie = Date.UTC(2026, 0, 5, 9), alt = Date.UTC(2026, 10, 16, 9);
  // Vorkommen zwei Tage und eine Stunde später → Serie ebenso
  assert.equal(shiftSeriesTime(serie, alt, alt + 2 * D + H), serie + 2 * D + H);
  // früher
  assert.equal(shiftSeriesTime(serie, alt, alt - D), serie - D);
  // entfernt bleibt entfernt
  assert.equal(shiftSeriesTime(serie, alt, null), null);
  // fehlte der Wert, gilt der neue
  assert.equal(shiftSeriesTime(null, null, alt), alt);
  assert.equal(shiftSeriesTime(serie, null, alt), alt);
});

test("Serie ohne Datum: Wiederholung fällt mit dem letzten Datum weg, ein Vorkommen darf nicht ohne beide Daten bleiben", () => {
  const { datelessFix } = lade();
  assert.equal(datelessFix(true, false, false, false), "drop");
  assert.equal(datelessFix(true, true, false, false), "refuse");
  assert.equal(datelessFix(true, false, false, true), "ok");
  assert.equal(datelessFix(true, true, true, false), "ok");
  assert.equal(datelessFix(false, false, false, false), "ok");
});

test("Diesen und folgende: ohne Thunderbirds Stapel wird nichts angelegt (sonst stünde die Serie doppelt)", () => {
  const { seriesBatchAvailable, seriesBatchStarted } = lade();
  const f = () => {};
  assert.equal(seriesBatchAvailable({ startBatchTransaction: f, endBatchTransaction: f, gCalBatchTransaction: null }), true);
  assert.equal(seriesBatchAvailable({ startBatchTransaction: f, endBatchTransaction: f }), false);
  assert.equal(seriesBatchAvailable({ startBatchTransaction: f }), false);
  assert.equal(seriesBatchAvailable({}), false);
  assert.equal(seriesBatchAvailable(null), false);
  assert.equal(seriesBatchStarted({ gCalBatchTransaction: { commit: f } }), true);
  assert.equal(seriesBatchStarted({ gCalBatchTransaction: {} }), false);
  assert.equal(seriesBatchStarted({ gCalBatchTransaction: null }), false);
});

// Ablauf von „Diesen und folgende“ an einem Attrappen-Fenster: Rückfrage und Teilen der Serie
// sind ersetzt, alles andere (Prüfungen vor dem Dialog, Speichern) läuft wie in Thunderbird
function folgendeFenster({ start = true, end = true, stapel = true, stapelBeimStart = true } = {}) {
  const x = lade();
  const ctx = x.context;
  const calUtils = {
    acl: { isCalendarWritable: () => true, userCanModifyItem: () => true },
    item: { findWindow: () => null },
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
  ctx.splitSeries = () => split;
  const calendar = { id: "k1" };
  const parent = { calendar };
  const occ = { isEvent: () => true, parentItem: parent, recurrenceId: {}, calendar };
  const log = { modify: [], dialog: [], tx: [], commit: [] };
  const batch = { commit: t => (log.commit.push(t), Promise.resolve()) };
  const win = {
    calendarViewController: { deleteOccurrences() {} },
    modifyEventWithDialog: (item, prompt) => log.modify.push({ item, prompt }),
    openEventDialog: (item, cal, mode, onSave) => log.dialog.push({ item, mode, onSave }),
    doTransaction: (action, item) => (log.tx.push({ action, item }), Promise.resolve()),
  };
  if (start) {
    win.startBatchTransaction = () => {
      if (stapelBeimStart) {
        win.gCalBatchTransaction = batch;
      }
    };
  }
  if (end) {
    win.endBatchTransaction = () => {
      if (stapel) {
        win.gCalBatchTransaction = null;
      }
    };
  }
  if (stapel) {
    win.gCalBatchTransaction = null;
  }
  x.hookFollowingOccurrences(win, []);
  return { win, occ, parent, split, log };
}

test("Diesen und folgende: ist Thunderbirds Stapel von außen nicht sichtbar, öffnet sich sofort die ganze Serie statt des Dialogs", () => {
  const { win, occ, parent, log } = folgendeFenster({ stapel: false });
  win.modifyEventWithDialog(occ);
  assert.equal(log.dialog.length, 0, "kein Dialog, dessen Speichern scheitern würde");
  assert.equal(log.modify.length, 1);
  assert.equal(log.modify[0].item, parent);
  assert.equal(log.modify[0].prompt, false);
  assert.equal(log.tx.length, 0);
});
