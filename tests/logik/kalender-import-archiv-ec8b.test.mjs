// Termine und Aufgaben: Outlook-Import in den Kalender, Kalender eines Kontos ins Archiv, Abruf bei POP3
// (extension/api/import.js), nur mit erfundenen Daten
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const n = x => JSON.parse(JSON.stringify(x));

// Kalenderverwaltung mit den Kalendern in liste; items: UID → Eintrag
function kalender(h, liste = []) {
  const manager = {
    getCalendars: () => liste,
    createCalendar: type => ({ type, id: `id${liste.length}`, items: new Map(),
      async getItem(uid) { return this.items.get(uid) || null; },
      async addItem(item) {
        const uid = /UID:(.*)/.exec(item.icalString)[1].trim();
        this.items.set(uid, item);
      } }),
    registerCalendar: c => liste.push(c),
    getCalendarById: id => liste.find(c => c.id == id),
  };
  const module = {
    cal: { manager, dtz: { defaultTimezone: { tzid: "Europe/Vienna" } }, timezoneService: { getTimezone: () => ({}) } },
    CalEvent: class { art = "termin"; },
    CalTodo: class { art = "aufgabe"; },
  };
  h.context.ChromeUtils.importESModule = () => module;
  return liste;
}

test("PST-Import: Termine und Aufgaben kommen in einen Kalender mit dem Namen der Datei, ein zweiter Lauf legt nichts doppelt an", async () => {
  const h = lade();
  const { PstImport: P } = h;
  const liste = kalender(h);
  P.pause = async () => {};
  const items = [
    { uid: "t1", summary: "Treffen", start: new Date(Date.UTC(2026, 4, 4, 8)), end: new Date(Date.UTC(2026, 4, 4, 9)) },
    { uid: "a1", task: true, summary: "Blumen" },
    { uid: "leer", summary: "ohne Zeit" },
    { error: true },
    null,
  ];
  const lauf = async () => {
    const job = { stop: false, events: { added: 0, skipped: 0, failed: 0 } };
    await P.runCalendar(job, { name: "Probe", calendar: [{ items }] });
    return job;
  };
  const erster = await lauf();
  assert.deepEqual(n(erster.events), { added: 2, skipped: 0, failed: 2 });
  assert.deepEqual([...liste[0].items].map(([uid, i]) => [uid, i.art]), [["t1", "termin"], ["a1", "aufgabe"]]);
  const zweiter = await lauf();
  assert.deepEqual(n(zweiter.events), { added: 0, skipped: 2, failed: 2 });
  assert.equal(liste.length, 1);
});

test("Archiv: vorhandener lokaler Kalender des Kontos wird wiederverwendet, ein gleichnamiger auf dem Server nicht", () => {
  const h = lade();
  const { ArchiveAccount: A } = h;
  A.targetName = () => "Probe (Archive)";
  const server = { type: "caldav", name: "Probe (Archive)" };
  const liste = kalender(h, [server]);
  const neu = A.targetCalendar({});
  assert.notEqual(neu, server);
  assert.equal(neu.name, "Probe (Archive)");
  assert.equal(A.targetCalendar({}), neu);
  assert.equal(liste.length, 2);
});

test("Archiv: lokales Adressbuch des Kontos wird wiederverwendet oder angelegt", () => {
  const h = lade();
  const { ArchiveAccount: A, context } = h;
  A.targetName = () => "Probe (Archive)";
  context.Ci = { nsIAbManager: { JS_DIRECTORY_TYPE: 101 } };
  const directories = [{ dirType: 102, dirName: "Probe (Archive)" }];
  let angelegt = 0;
  context.MailServices = { ab: { directories,
    newAddressBook: name => (angelegt++, directories.push({ dirType: 101, dirName: name }), "neu"),
    getDirectoryFromId: () => null } };
  const buch = A.targetBook({});
  assert.equal(buch, directories[1]);
  assert.equal(A.targetBook({}), buch);
  assert.equal(angelegt, 1);
});

test("Archiv: Termine eines Kontos nur Neues, ein nicht lesbarer Kalender ist ein Fehler und nicht „0 ✓“", async () => {
  const { ArchiveAccount: A } = lade();
  const item = id => ({ id, clone: () => item(id) });
  const lokal = [item("1")];
  const ziel = { getItemsAsArray: async () => lokal, addItem: async i => lokal.push(i) };
  const gut = { getItemsAsArray: async () => [item("1"), item("2"), item("3")] };
  const weg = { getItemsAsArray: async () => { throw new Error("Server"); } };
  A.extras = () => [{ kind: "calendar", source: gut, URI: "cal:g", name: "Gut" }, { kind: "calendar", source: weg, URI: "cal:w", name: "Weg" }];
  A.targetCalendar = () => ziel;
  const job = { stop: false, contacts: 0, events: 0, results: [], failed: [] };
  const stand = [];
  await A.runExtras({}, job, (x, s) => stand.push([x.name, s.state, s.copied]));
  assert.equal(job.events, 2);
  assert.deepEqual(n(job.results.map(r => [r.name, r.ok, r.reason])), [["Gut", true, null], ["Weg", false, "unreadable"]]);
  assert.deepEqual(n(job.failed), ["Weg"]);
  assert.deepEqual(stand.at(-1), ["Weg", "failed", 0]);
});

test("Archiv: POP3-Abruf gilt nur mit erfolgreichem Ende, ohne Posteingang oder bei Fehler nicht", async () => {
  const h = lade();
  const { ArchiveAccount: A, context } = h;
  A.timers = () => ({ setTimeout: () => 1, clearTimeout() {} });
  context.Components = { isSuccessCode: c => c == 0 };
  context.ChromeUtils.generateQI = () => null;
  const server = (code, inbox = {}) => ({ rootFolder: { getFolderWithFlags: () => inbox },
    getNewMessages: (ordner, fenster, listener) => listener.OnStopRunningUrl(null, code) });
  assert.equal(await A.fetchPop(server(0), null), "yes");
  assert.equal(await A.fetchPop(server(5), null), "no");
  assert.equal(await A.fetchPop(server(0, null), null), "no");
  assert.equal(await A.fetchPop({ rootFolder: { getFolderWithFlags: () => { throw new Error("x"); } } }, null), "no");
});

test("Import: Termin ohne gültiges Ende endet am Beginn; Anteil erledigt nur zwischen 0 und 100 Prozent", () => {
  const { PstImport: P } = lade();
  const start = new Date(Date.UTC(2026, 0, 2, 10));
  for (const end of [null, new Date(Date.UTC(2026, 0, 1, 10))]) {
    assert.match(P.vevent({ uid: "u", summary: "s", start, end }), /DTEND:20260102T100000Z/);
  }
  assert.match(P.vevent({ uid: "u", summary: "s", start, end: new Date(Date.UTC(2026, 0, 2, 11)) }), /DTEND:20260102T110000Z/);
  for (const percent of [0, 1, 1.5]) {
    assert.doesNotMatch(P.vtodo({ uid: "u", summary: "s", percent }), /PERCENT-COMPLETE/);
  }
  assert.match(P.vtodo({ uid: "u", summary: "s", percent: 0.5 }), /PERCENT-COMPLETE:50/);
});
