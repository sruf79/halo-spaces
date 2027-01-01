// „Delete List“ bei einem lokalen Kalender: Thunderbirds getItems() (CalStorageItemModel) schluckt Lesefehler bei
// Terminen ohne Serie und liefert dann ohne Fehler zu wenige. Die Rückfrage darf daraus keine zu kleine Zahl machen
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const quelle = readFileSync(new URL("../../extension/api/aufgaben.js", import.meta.url), "utf8");
const deleteList = quelle.match(/\n  const deleteList = (async calendar => \{\n[\s\S]*?\n  \});\n/)[1];
const VIELLEICHT = /\n\nThe calendar may also have events\. Deleting the list deletes them too\.$/;

// termine: in der Datenbank; gelesen: was getItems() davon liefert; db: "ok", "fehler" (Abfrage scheitert),
// "abbruch" (Zeile kommt, Ende mit Fehler), "zu" (Verbindung geschlossen), "fehlt" (nicht geöffnet)
async function frage({ termine = 0, gelesen = termine, db = "ok", aus = false }) {
  const { context } = lade();
  const r = { texte: [], sql: [], offen: 0, entfernt: 0 };
  Object.assign(context.Ci, { calICalendar: { ITEM_FILTER_TYPE_EVENT: 8 }, calICalendarManager: { REMOVE_NO_DELETE: 1 },
    mozIStorageStatementCallback: { REASON_FINISHED: 0, REASON_CANCELED: 1, REASON_ERROR: 2 } });
  context.Services.prompt.asyncConfirmEx = async (_bc, _typ, _titel, text) => {
    r.texte.push(text);
    return { getProperty: () => 1 };
  };
  const verbindung = { createAsyncStatement(sql) {
    if (db == "zu") {
      throw new Error("NS_ERROR_NOT_INITIALIZED");
    }
    r.sql.push(sql);
    r.offen++;
    let id = null;
    return {
      bindByIndex: (_i, wert) => { id = wert; },
      executeAsync: melde => setImmediate(() => {
        if (db != "fehler") {
          const zeilen = [{ getResultByIndex: () => (id == "k1" ? termine : 0) }];
          melde.handleResult({ getNextRow: () => zeilen.shift() ?? null });
        }
        if (db != "ok") {
          melde.handleError({ message: "database disk image is malformed" });
        }
        melde.handleCompletion(db == "ok" ? 0 : 2);
      }),
      finalize: () => { r.offen--; },
    };
  } };
  const cal = {
    manager: { getCalendars: () => [{}, {}], removeCalendar: () => r.entfernt++ },
    iterate: { async* streamValues() {
      yield Array(aus ? 0 : gelesen).fill({});
    } },
  };
  const kalender = { id: "k1", type: "storage", name: "Einkauf", getItems: () => null,
    getProperty: n => ({ "capabilities.removeModes": ["delete"], disabled: aus })[n] ?? null };
  // db steht in keiner Schnittstelle, nur am Objekt dahinter
  kalender.wrappedJSObject = { db: db == "fehlt" ? null : verbindung };
  await vm.runInContext(`((cal, win) => ${deleteList})`, context)(cal, { browsingContext: { top: {} } })(kalender);
  assert.deepEqual([r.texte.length, r.offen, r.entfernt], [1, 0, 0]);
  assert.ok(r.sql.every(s => /^SELECT /.test(s)), "nur lesen");
  return r.texte[0];
}

test("Lokale Liste löschen: lesbar nennt die Rückfrage die Zahl der Termine, ohne Termine nichts davon", async () => {
  assert.match(await frage({ termine: 12 }), /The calendar also has 12 events\. Deleting the list deletes them too\.$/);
  assert.match(await frage({ termine: 1 }), /The calendar also has one event\. Deleting the list deletes it too\.$/);
  assert.doesNotMatch(await frage({ termine: 0 }), /event/i);
});

bekannterFehler("Lokale Liste löschen: verschluckt Thunderbird Termine beim Lesen, nennt die Rückfrage trotzdem alle", async () => {
  for (const gelesen of [0, 5]) {
    assert.match(await frage({ termine: 12, gelesen }), /The calendar also has 12 events\./);
  }
});

bekannterFehler("Lokale Liste löschen: ist die Datenbank nicht lesbar, warnt die Rückfrage vor möglichen Terminen", async () => {
  for (const db of ["fehler", "abbruch", "zu", "fehlt"]) {
    assert.match(await frage({ termine: 12, gelesen: 0, db }), VIELLEICHT, db);
  }
});

bekannterFehler("Lokale Liste löschen: auch bei ausgeschaltetem Kalender nennt die Rückfrage die Zahl der Termine", async () => {
  assert.match(await frage({ termine: 12, aus: true }), /The calendar also has 12 events\./);
});
