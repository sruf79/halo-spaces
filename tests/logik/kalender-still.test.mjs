// Kalender oder Liste lehnt das Speichern ab (Schreibrecht entzogen, Server sagt nein): nichts geht verloren, und der
// Nutzer erfährt es. Thunderbird selbst meldet bei Kalendern mit Zwischenspeicher nichts (siehe showSaveFailed)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";
import { fenster as domFenster, el } from "./minidom.mjs";

const ruhe = () => new Promise(r => setTimeout(r, 5));
const nein = () => Promise.reject(new Error("abgelehnt"));

// Umgebung, die jede Art von Hinweis mitschreibt: Leiste unten (showSaveFailed) und Thunderbirds Dialoge
function umgebung() {
  const x = lade();
  const hinweise = [], protokoll = [];
  x.context.log = (...a) => protokoll.push(a[0]);
  for (const art of ["alert", "asyncAlert", "confirmEx", "asyncConfirmEx"]) {
    x.context.Services.prompt[art] = (...a) => void hinweise.push(a);
  }
  const specialTabs = { msgNotificationBar: { appendNotification: async (id, o) => (hinweise.push(o.label), {}), removeNotification() {} } };
  return { ...x, hinweise, protokoll, specialTabs };
}

test("Gegenprobe: der Hinweis, den das Schnellfenster bei einer Ablehnung zeigt, kommt in dieser Umgebung an", async () => {
  const u = umgebung();
  u.context.showSaveFailed({ specialTabs: u.specialTabs }, "Milch", { name: "Einkauf" });
  await ruhe();
  assert.deepEqual(u.hinweise, ["“Milch” couldn’t be saved to “Einkauf”."]);
});

// ---- Serie teilen („diesen und alle folgenden“) ----

function serie() {
  const u = umgebung();
  const ctx = u.context;
  const cal = { acl: { isCalendarWritable: () => true, userCanModifyItem: () => true }, item: { findWindow: () => null },
    window: { promptDeleteItems: () => true } };
  class CalModifyTransaction {
    constructor(...args) { this.args = args; }
  }
  ctx.ChromeUtils.importESModule = name => (String(name).includes("calUtils") ? { cal } : { CalModifyTransaction });
  ctx.askOccurrenceFollowing = () => 2;
  ctx.splitSeries = () => ({ head: { teil: "alt" }, tail: { teil: "neu" } });
  const calendar = { id: "k1", name: "Arbeit", getItem: async () => parent };
  const parent = { id: "serie", title: "Besprechung", calendar };
  const occ = { isEvent: () => true, parentItem: parent, recurrenceId: {}, calendar, title: "Besprechung" };
  const s = { ...u, occ, parent, calendar, tx: [], gekuerzt: [], speichern: null, antwort: async () => {}, kuerzen: async () => {} };
  const batch = { commit: t => (s.gekuerzt.push(t.args), s.kuerzen()) };
  s.win = {
    specialTabs: u.specialTabs, calendarViewController: { deleteOccurrences() {} }, modifyEventWithDialog() {},
    openEventDialog: (item, c, mode, onSave) => (s.speichern = onSave),
    doTransaction: (was, item) => (s.tx.push([was, item.teil]), s.antwort()),
    startBatchTransaction: () => void (s.win.gCalBatchTransaction = batch),
    endBatchTransaction: () => void (s.win.gCalBatchTransaction = null),
    gCalBatchTransaction: null,
  };
  ctx.hookFollowingOccurrences(s.win, []);
  return s;
}

test("Serie teilen: lehnt der Kalender den neuen Teil ab, bleibt die alte Serie ganz; erneutes Speichern legt ihn an", async () => {
  const s = serie();
  s.win.modifyEventWithDialog(s.occ);
  s.antwort = nein;
  await assert.rejects(s.speichern({ teil: "neu" }, s.calendar, null, null), /abgelehnt/);
  assert.deepEqual(s.gekuerzt, []);
  assert.equal(s.win.gCalBatchTransaction, null, "Stapel geschlossen, spätere Änderungen hängen nicht darin");
  s.antwort = async () => {};
  await s.speichern({ teil: "neu" }, s.calendar, null, null);
  assert.deepEqual(s.tx, [["add", "neu"], ["add", "neu"]]);
  assert.equal(s.gekuerzt.length, 1);
});

test("Serie teilen: scheitert nur das Kürzen der alten Serie, erfährt es der Aufrufer (sonst stünde alles doppelt)", async () => {
  const s = serie();
  s.win.modifyEventWithDialog(s.occ);
  s.kuerzen = nein;
  await assert.rejects(s.speichern({ teil: "neu" }, s.calendar, null, null), /abgelehnt/);
});

async function folgendeLoeschen(antwort) {
  const s = serie();
  s.antwort = antwort;
  s.win.calendarViewController.deleteOccurrences([s.occ], false, false);
  await ruhe();
  return s;
}
const geloescht = await folgendeLoeschen(async () => {});
const nichtGeloescht = await folgendeLoeschen(nein);

test("Alle folgenden löschen: ein Schritt an der Serie; abgelehnt steht es im Protokoll", () => {
  assert.deepEqual([geloescht.tx, geloescht.protokoll, geloescht.hinweise], [[["modify", "alt"]], [], []]);
  assert.deepEqual(nichtGeloescht.tx, [["modify", "alt"]]);
  assert.deepEqual(nichtGeloescht.protokoll, ["series delete following error"]);
});

bekannterFehler("Alle folgenden löschen: lehnt der Kalender ab, bleiben die Termine ohne jeden Hinweis stehen", () => {
  assert.ok(nichtGeloescht.hinweise.length > 0);
});

// ---- Aufgaben ändern ----

function aufgaben() {
  const u = umgebung();
  const calendar = { id: "l1", name: "Einkauf", getItem: async id => stand.get(id) ?? null };
  const stand = new Map();
  const aufgabe = (id, werte) => {
    const t = { id, hashId: id, title: id, calendar, props: {}, isTodo: () => true, percentComplete: 0, ...werte };
    t.getProperty = k => t.props[k] ?? null;
    t.setProperty = (k, v) => void (t.props[k] = v);
    t.deleteProperty = k => void delete t.props[k];
    t.clone = () => aufgabe(id, { ...werte, props: { ...t.props }, isCompleted: t.isCompleted });
    return t;
  };
  const lege = (id, werte) => (stand.set(id, aufgabe(id, werte)), stand.get(id));
  u.context.ChromeUtils.importESModule = () => ({ cal: { acl: { isCalendarWritable: () => true, userCanModifyItem: () => true } } });
  u.context.confirmReopen = async () => true;
  const versuche = [];
  const win = { specialTabs: u.specialTabs, doTransaction: (was, item) => (versuche.push([was, item.id]), nein()) };
  return { ...u, lege, stand, win, versuche };
}

const archiv = aufgaben();
archiv.anzahl = await archiv.context.archiveTasks(archiv.win, [archiv.lege("Milch", { isCompleted: false })], true);
const offen = aufgaben();
await offen.context.reopenTasks(offen.win, [offen.lege("Brot", { isCompleted: true, percentComplete: 100 })]);
await ruhe();

// Menü „Status“ mit dem echten Speicherweg
const menue = aufgaben();
{
  const ziel = menue.lege("Obst", { isCompleted: false, status: null });
  const win = domFenster({ getSelectedTasks: () => [ziel], doTransaction: menue.win.doTransaction, specialTabs: menue.specialTabs });
  const d = win.document;
  const popup = el(d, "menupopup", { is: "calendar-task-progress-menupopup" }, el(d, "menuitem", { command: "calendar_percentComplete-0_command" }));
  d.body.append(el(d, "menu", { "data-l10n-id": "calendar-context-menu-progress" }, popup));
  menue.context.hookTaskStageMenus(win, []);
  popup.feuere("popupshowing");
  popup.querySelectorAll(":scope > menuitem.mc-stage")[1].feuere("command");
  await ruhe();
}

test("Aufgaben: lehnt die Liste ab, bleibt die Aufgabe unverändert, der Versuch steht im Protokoll und zählt nicht", () => {
  assert.deepEqual([archiv.anzahl, archiv.versuche, archiv.protokoll], [0, [["modify", "Milch"]], ["archive task error"]]);
  assert.deepEqual(archiv.stand.get("Milch").props, {});
  assert.deepEqual([offen.versuche, offen.protokoll], [[["modify", "Brot"]], ["reopen task error"]]);
  assert.equal(offen.stand.get("Brot").isCompleted, true);
  assert.deepEqual([menue.versuche, menue.protokoll], [[["modify", "Obst"]], ["task stage menu error"]]);
  assert.equal(menue.stand.get("Obst").status, null);
});

for (const [was, u] of [["Archivieren", archiv], ["Wieder öffnen", offen], ["Menü „Status“", menue]]) {
  test(`Aufgaben, ${was}: lehnt die Liste ab, kommt ein Hinweis mit Aufgabe und Liste`, () => {
    assert.deepEqual(u.hinweise, [`“${u.versuche[0][1]}” couldn’t be saved to “Einkauf”.`]);
  });
}
