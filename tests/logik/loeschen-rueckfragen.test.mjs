// Rückfragen vor dem Löschen und was danach geschieht: Aufgabenliste (confirmDeleteList, deleteList), Kontakte
// (confirmDeleteContacts), „Reopen“ (confirmReopen), Aufgabe im eigenen Fenster (deleteTask). Esc und „Cancel“ löschen nie
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const lies = datei => readFileSync(new URL(`../../extension/api/${datei}`, import.meta.url), "utf8");
// „const name = … => { … };“ aus einer Closure, samt Einrückung bis zur schließenden Klammer
const hole = (datei, name) => {
  const m = lies(datei).match(new RegExp(`\\n( +)const ${name} = ((?:async )?(?:\\w+|\\(.*?\\)) => \\{\\n[\\s\\S]*?\\n)\\1\\};\\n`));
  assert.ok(m, `${name} in ${datei}`);
  return m[2] + "}";
};

// Knöpfe wie nsIPromptService; gedrueckt: Nummer des Knopfs (Esc meldet 1)
function mitFrage(gedrueckt) {
  const h = lade();
  const fragen = [];
  const P = h.context.Services.prompt;
  Object.assign(P, { BUTTON_POS_0: 1, BUTTON_POS_1: 256, BUTTON_POS_2: 65536, BUTTON_TITLE_IS_STRING: 127, BUTTON_TITLE_CANCEL: 2,
    BUTTON_TITLE_SAVE: 4, BUTTON_DELAY_ENABLE: 1 << 26, MODAL_TYPE_WINDOW: 3 });
  P.asyncConfirmEx = async (_bc, _typ, titel, text, flags, k0, k1, k2) => {
    fragen.push({ titel, text, flags, knoepfe: [k0, k1, k2] });
    return { getProperty: () => gedrueckt };
  };
  P.confirmEx = (_w, titel, text) => {
    fragen.push({ titel, text });
    return gedrueckt;
  };
  return { ...h, fragen, lauf: code => vm.runInContext(code, h.context) };
}
const win = { browsingContext: { top: {} } };

test("Liste löschen, Rückfrage: Knöpfe je Art; „Löschen“ steht nie auf dem ersten Knopf, wenn auch Abbestellen geht", async () => {
  for (const [art, erster, dritter] of [["delete", "Delete", null], ["unsubscribe", "Unsubscribe", null], ["both", "Unsubscribe", "Delete"]]) {
    const u = mitFrage(1);
    assert.equal(await u.lauf("confirmDeleteList")(win, art, "Text"), 1);
    const [f] = u.fragen;
    assert.deepEqual([...f.knoepfe], [erster, null, dritter], art);
    // zweiter Knopf: Abbrechen; Verzögerung nur beim reinen Löschen; dritter Knopf nur bei „both“
    assert.equal((f.flags >> 8) & 0xff, 2);
    assert.equal(!!(f.flags & (1 << 26)), art == "delete");
    assert.equal(!!((f.flags >> 16) & 0xff), art == "both");
  }
});

test("Kontakte löschen und Aufgabe wieder öffnen: nur der erste Knopf gilt als Ja", async () => {
  for (const [knopf, ja] of [[0, true], [1, false], [2, false]]) {
    const u = mitFrage(knopf);
    assert.equal(await u.lauf("confirmDeleteContacts")(win, "Titel", "Text"), ja);
    assert.equal(await u.lauf("confirmReopen")(win, 2), ja);
    assert.equal(u.fragen.length, 2);
  }
});

// deleteList: antwort = Knopf der Rückfrage
function liste({ modi = ["delete", "unsubscribe"], antwort = 1, kalender = 2, termine = 0, zaehlt = true, aus = false } = {}) {
  const u = mitFrage(antwort);
  const entfernt = [];
  u.context.Ci.calICalendar = { ITEM_FILTER_TYPE_EVENT: 8 };
  u.context.Ci.calICalendarManager = { REMOVE_NO_DELETE: 1 };
  const cal = {
    manager: { getCalendars: () => Array(kalender).fill({}), removeCalendar: (c, art) => entfernt.push([c.name, art]) },
    iterate: { async* streamValues() {
      // ausgeschaltet: Thunderbird liefert nichts, ohne Fehler (CalStorageCalendar.getItems)
      yield Array(aus ? 0 : termine).fill({});
      if (!zaehlt) {
        throw new Error("NS_ERROR_FAILURE");
      }
    } },
  };
  const k = { name: "Einkauf", getItems: () => null, getProperty: n => ({ "capabilities.removeModes": modi, disabled: aus })[n] ?? null };
  const deleteList = u.lauf(`((cal, win) => ${hole("aufgaben.js", "deleteList")})`)(cal, win);
  return { ...u, entfernt, lauf: () => deleteList(k), leer: () => deleteList(null) };
}

test("Liste löschen: Abbrechen entfernt nichts, Abbestellen behält die Daten, nur „Delete“ löscht sie", async () => {
  for (const [modi, antwort, soll] of [
    [["delete", "unsubscribe"], 1, []], [["delete", "unsubscribe"], 0, [["Einkauf", 1]]], [["delete", "unsubscribe"], 2, [["Einkauf", 0]]],
    [["delete"], 1, []], [["delete"], 0, [["Einkauf", 0]]],
    [["unsubscribe"], 1, []], [["unsubscribe"], 0, [["Einkauf", 1]]],
  ]) {
    const u = liste({ modi, antwort });
    await u.lauf();
    assert.equal(u.fragen.length, 1);
    assert.deepEqual(u.entfernt, soll, `${modi} Knopf ${antwort}`);
  }
});

test("Liste löschen: der letzte Kalender, keine Liste oder eine nicht entfernbare – ohne Rückfrage geschieht nichts", async () => {
  const letzte = liste({ kalender: 1, antwort: 0 }), fest = liste({ modi: ["other"], antwort: 0 }), ohne = liste({ antwort: 0 });
  await letzte.lauf();
  await fest.lauf();
  await ohne.leer();
  for (const u of [letzte, fest, ohne]) {
    assert.deepEqual([u.fragen.length, u.entfernt.length], [0, 0]);
  }
});

test("Liste löschen: die Rückfrage nennt die Termine, die mitgelöscht werden", async () => {
  const u = liste({ modi: ["delete"], termine: 12 });
  await u.lauf();
  assert.match(u.fragen[0].text, /The calendar also has 12 events\. Deleting the list deletes them too\./);
});

// Zahl unbekannt (Zählen scheitert, auch mittendrin; ausgeschalteter Kalender): mit events = 0 spräche die Rückfrage nur
// von Aufgaben, gelöscht würden auch die Termine
test("Liste löschen: lassen sich die Termine nicht zählen, weist die Rückfrage trotzdem auf mögliche Termine hin", async () => {
  for (const modi of [["delete"], ["delete", "unsubscribe"]]) {
    for (const lage of [{ zaehlt: false }, { zaehlt: false, termine: 12 }, { aus: true, termine: 12 }]) {
      const u = liste({ modi, ...lage });
      await u.lauf();
      assert.match(u.fragen[0].text, /\n\nThe calendar may also have events\. Deleting the list deletes them too\.$/);
      assert.doesNotMatch(u.fragen[0].text, /12/);
    }
  }
  // nur Abmelden löscht nichts: kein Hinweis
  const ab = liste({ modi: ["unsubscribe"], zaehlt: false });
  await ab.lauf();
  assert.doesNotMatch(ab.fragen[0].text, /event/i);
});

// deleteTask im eigenen Fenster der Aufgabe
function aufgabe({ serie = false, umfang = null, ja = true, schreibbar = true, fragen = true, scheitert = false } = {}) {
  const h = lade({ prefs: { "calendar.item.promptDelete": fragen } });
  const r = { gefragt: 0, schritte: [], zu: 0, entfernt: [] };
  h.context.Services.prompt.confirm = () => {
    r.gefragt++;
    return ja;
  };
  const item = { title: "Blumen", calendar: "K", recurrenceId: "2027-01-05" };
  item.parentItem = serie ? { calendar: "K", serie: true, clone: () => ({ calendar: "K", kopie: true,
    recurrenceInfo: { removeOccurrenceAt: id => r.entfernt.push(id) } }) } : item;
  const fenster = { doTransaction: async (art, neu, kalender, alt) => {
    if (scheitert) {
      throw new Error("kein Netz");
    }
    r.schritte.push([art, neu.serie ? "Serie" : neu.kopie ? "Serie ohne Vorkommen" : neu.title, alt?.serie ? "Serie" : null]);
  } };
  const cal = { acl: { isCalendarWritable: () => schreibbar } };
  r.lauf = vm.runInContext(`((solo, win, tree, cal, askOccurrence) => ${hole("aufgabeninfo.js", "deleteTask")})`, h.context)(
    { close: () => r.zu++ }, fenster, { currentTask: item }, cal, () => umfang);
  return r;
}

test("Aufgabe im eigenen Fenster löschen: einzelne Aufgabe nach der Rückfrage, nie ohne Ja oder in einer schreibgeschützten Liste", async () => {
  const ja = aufgabe(), nein = aufgabe({ ja: false }), fest = aufgabe({ schreibbar: false }), still = aufgabe({ fragen: false, ja: false });
  for (const u of [ja, nein, fest, still]) {
    await u.lauf();
  }
  assert.deepEqual([ja.gefragt, ja.schritte], [1, [["delete", "Blumen", null]]]);
  assert.deepEqual([nein.gefragt, nein.schritte], [1, []]);
  assert.deepEqual([fest.gefragt, fest.schritte], [0, []]);
  assert.deepEqual([still.gefragt, still.schritte], [0, [["delete", "Blumen", null]]]);
});

test("Aufgabe einer Serie löschen: „nur diese“ nimmt das Vorkommen heraus, „alle“ löscht die Serie, Abbrechen nichts", async () => {
  const eine = aufgabe({ serie: true, umfang: "occurrence" }), alle = aufgabe({ serie: true, umfang: "series" }), keine = aufgabe({ serie: true });
  for (const u of [eine, alle, keine]) {
    await u.lauf();
  }
  assert.deepEqual([eine.schritte, eine.entfernt, eine.zu], [[["modify", "Serie ohne Vorkommen", "Serie"]], ["2027-01-05"], 1]);
  assert.deepEqual([alle.schritte, alle.entfernt], [[["delete", "Serie", null]], []]);
  assert.deepEqual([keine.schritte, keine.entfernt, keine.zu], [[], [], 0]);
});

test("Aufgabe einer Serie löschen: scheitert das Speichern, bleibt das Fenster offen", async () => {
  const u = aufgabe({ serie: true, umfang: "occurrence", scheitert: true });
  await u.lauf();
  assert.deepEqual([u.schritte.length, u.zu], [0, 0]);
});
