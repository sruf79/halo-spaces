// Detailspalte der Aufgaben: Änderung an einem Vorkommen einer Serie fragt wie
// Apple Kalender „nur dieses“ / „alle“ (Thunderbirds Rückfrage)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { occurrenceScope, saveScope, shiftSeriesTime } = lade();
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
  // wie Thunderbirds calICalendar.getItem (Promise); currentHead liest die Serie vor dem Kürzen frisch
  calendar.getItem = async () => parent;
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

test("Diesen und folgende: mit Stapel legt Speichern genau einen neuen Teil an und kürzt die alte Serie genau einmal", async () => {
  const { win, occ, parent, split, log } = folgendeFenster();
  win.modifyEventWithDialog(occ);
  assert.equal(log.modify.length, 0);
  assert.equal(log.dialog.length, 1);
  assert.equal(log.dialog[0].item, split.tail);
  const neu = { teil: "neu" };
  await log.dialog[0].onSave(neu, parent.calendar, null, null);
  assert.deepEqual(log.tx.map(t => t.action), ["add"]);
  assert.equal(log.tx[0].item, neu);
  assert.equal(log.commit.length, 1);
  assert.equal(log.commit[0].args[0], split.head);
  assert.equal(log.commit[0].args[2], parent);
  // nochmals Speichern ohne Schließen ändert nur noch den neuen Teil
  await log.dialog[0].onSave(neu, parent.calendar, neu, null);
  assert.deepEqual(log.tx.map(t => t.action), ["add", "modify"]);
  assert.equal(log.commit.length, 1);
});

test("Diesen und folgende: fehlt Beginnen oder Beenden des Stapels, öffnet sich die ganze Serie und nichts wird angelegt", () => {
  for (const fehlt of [{ start: false }, { end: false }]) {
    const { win, occ, parent, log } = folgendeFenster(fehlt);
    win.modifyEventWithDialog(occ);
    assert.equal(log.dialog.length, 0, JSON.stringify(fehlt));
    assert.equal(log.modify.length, 1);
    assert.equal(log.modify[0].item, parent);
    assert.equal(log.tx.length, 0);
  }
});

test("Diesen und folgende: entsteht beim Speichern kein Stapel, wird nichts angelegt und die alte Serie bleibt ungekürzt", () => {
  const { win, occ, log } = folgendeFenster({ stapelBeimStart: false });
  win.modifyEventWithDialog(occ);
  assert.equal(log.dialog.length, 1);
  assert.throws(() => log.dialog[0].onSave({ teil: "neu" }, { id: "k1" }, null, null));
  assert.equal(log.tx.length, 0, "kein doTransaction(\"add\") ohne Stapel");
  assert.equal(log.commit.length, 0);
});

test("Wiederholung einer Aufgabe nur mit Fälligkeit: Start wird auf die Fälligkeit gesetzt, sonst nichts", () => {
  const { repeatStartFix } = lade();
  assert.equal(repeatStartFix(false, true), "copyDue");
  assert.equal(repeatStartFix(true, true), "ok");
  assert.equal(repeatStartFix(true, false), "ok");
  assert.equal(repeatStartFix(false, false), "ok");
});

test("Vorkommen: schließendes Fenster fragt nie, speichert nur dieses Vorkommen", () => {
  assert.equal(saveScope(true, false, false, true), "series");
  assert.equal(saveScope(true, false, true, true), "series");
  assert.equal(saveScope(false, false, false, true), "ask");
  assert.equal(saveScope(false, false, true, true), "occurrence");
  assert.equal(saveScope(false, true, false, true), "occurrence");
  assert.equal(saveScope(false, false, false, false), "occurrence");
});

test("Delete All Future Events: ein vor den Serienbeginn verschobenes erstes Vorkommen zählt als früheres Vorkommen", () => {
  const { occurrenceBefore } = lade();
  const zeit = t => ({ compare: o => t - o.t, t });
  const at = zeit(10);
  const info = (occ, ids) => ({ getOccurrenceDates: () => occ.map(zeit), getExceptionIds: () => ids.map(zeit) });
  // unverschobenes früheres Vorkommen
  assert.equal(occurrenceBefore(info([4, 10], []), null, at), true);
  // keines im Zeitraum, aber ein geändertes mit Platz davor
  assert.equal(occurrenceBefore(info([10], [4]), null, at), true);
  // geändertes Vorkommen mit Platz am oder nach at
  assert.equal(occurrenceBefore(info([10], [10, 17]), null, at), false);
  // nichts
  assert.equal(occurrenceBefore(info([10], []), null, at), false);
});

test("Serie ohne Datum vorher erkennen: nur Wiederholung ohne recurrenceStartDate", () => {
  const { datelessSeries } = lade();
  assert.equal(datelessSeries({ recurrenceInfo: {}, recurrenceStartDate: null }), true);
  assert.equal(datelessSeries({ recurrenceInfo: {} }), true);
  assert.equal(datelessSeries({ recurrenceInfo: {}, recurrenceStartDate: {} }), false);
  assert.equal(datelessSeries({ recurrenceInfo: null, recurrenceStartDate: null }), false);
  assert.equal(datelessSeries(null), false);
});
