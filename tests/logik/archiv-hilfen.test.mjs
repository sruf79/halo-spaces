// Konto lokal archivieren: Hilfen rund um den Lauf (welche Konten, Größe und Zahl im Archiv, Zugehörigkeit von
// Adressbüchern und Kalendern, Kontakte und Termine kopieren)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const eq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const wirft = () => { throw new Error("nicht lesbar"); };

test("Archiv: nur ganze Mailkonten lassen sich archivieren (nicht Ordner, Lokale Ordner, News, Feeds)", () => {
  const { ArchiveAccount: A } = lade();
  const konto = type => ({ isServer: true, server: { type } });
  for (const type of ["imap", "pop3", "ews", "graph"]) {
    assert.equal(A.canArchive(konto(type)), true, type);
  }
  for (const type of ["none", "nntp", "rss"]) {
    assert.equal(A.canArchive(konto(type)), false, type);
  }
  assert.equal(A.canArchive({ isServer: false, server: { type: "imap" } }), false);
  assert.equal(A.canArchive(null), false);
});

test("Archiv: Zahl und Größe zählen alle Ebenen des vorhandenen Archivs, ohne Archiv oder bei Fehlern 0", () => {
  const { ArchiveAccount: A, context } = lade();
  const ordner = (mails, sizeOnDisk, subFolders = []) => ({ getTotalMessages: () => mails, sizeOnDisk, subFolders });
  const archiv = ordner(0, 0, [ordner(3, 300, [ordner(4, 400)]), ordner(5, 500)]);
  context.MailServices = { accounts: { localFoldersServer: { rootFolder: { getChildNamed: name => (name == "Halo (Archive)" ? archiv : null) },
    localPath: { diskSpaceAvailable: 42 } } } };
  assert.equal(A.archiveCount({ prettyName: "Halo" }), 12);
  assert.equal(A.archiveBytes({ prettyName: "Halo" }), 1200);
  assert.equal(A.archiveCount({ prettyName: "Anderes" }), 0);
  assert.equal(A.archiveBytes({ prettyName: "Anderes" }), 0);
  assert.equal(A.freeSpace(), 42);
  context.MailServices = { accounts: { get localFoldersServer() { return wirft(); } } };
  assert.equal(A.archiveCount({ prettyName: "Halo" }), 0);
  assert.equal(A.archiveBytes({ prettyName: "Halo" }), 0);
  assert.equal(A.freeSpace(), null); // unbekannt, sperrt den Start nicht
});

test("Archiv: Adressbücher und Kalender des Kontos – CardDAV mit seiner Adresse, Kalender über Identität oder Benutzer", () => {
  const { ArchiveAccount: A, context } = lade();
  context.Ci.nsIAbManager.CARDDAV_DIRECTORY_TYPE = 102;
  const buch = (dirName, dirType, username) => ({ dirName, dirType, getStringValue: () => username });
  context.MailServices = {
    accounts: { findAccountForServer: () => ({ identities: [{ key: "id1", email: "Zweit@Example.invalid" }] }) },
    ab: { directories: [buch("eigenes", 102, "zweit@example.invalid"), buch("lokal", 101, "halo@example.invalid"), buch("fremd", 102, "x@example.invalid")] },
  };
  const kalender = (name, werte) => ({ name, getProperty: k => werte[k] });
  context.ChromeUtils.importESModule = () => ({ cal: { manager: { getCalendars: () => [kalender("a", { "imip.identity.key": "id1" }),
    kalender("b", { username: "HALO@example.invalid" }), kalender("c", {})] } } });
  const server = { username: "halo@example.invalid" };
  eq(A.books(server).map(b => b.dirName), ["eigenes"]);
  eq(A.calendars(server).map(c => c.name), ["a", "b"]);
  // nicht lesbar: nichts statt eines Fehlers
  context.MailServices.ab = { get directories() { return wirft(); } };
  context.ChromeUtils.importESModule = wirft;
  eq(A.books(server), []);
  eq(A.calendars(server), []);
});

test("Archiv: Konto ohne lesbare Identitäten wird über den Benutzernamen erkannt", () => {
  const { ArchiveAccount: A, context } = lade();
  context.MailServices = { accounts: { findAccountForServer: wirft } };
  const wer = A.who({ username: "Halo@Example.invalid" });
  assert.deepEqual([...wer.emails], ["halo@example.invalid"]);
  assert.equal(wer.identities.size, 0);
});

test("Archiv: lokaler Zielkalender wird wiederverwendet, sonst einmal angelegt und benannt", () => {
  const { ArchiveAccount: A, context } = lade();
  const liste = [{ type: "caldav", name: "Halo (Archive)" }];
  const manager = { getCalendars: () => liste, createCalendar: type => ({ type }), registerCalendar: c => liste.push(c) };
  context.ChromeUtils.importESModule = () => ({ cal: { manager } });
  const neu = A.targetCalendar({ prettyName: "Halo" });
  eq(neu, { type: "storage", name: "Halo (Archive)" });
  assert.equal(A.targetCalendar({ prettyName: "Halo" }), neu);
  assert.equal(liste.length, 2);
});

test("Archiv: noch ausstehende Kopien zählen nur für ihren Ordner, der Hinweis auf den Neustart nur für ihr Konto", () => {
  const { ArchiveAccount: A } = lade();
  A.inFlight.add({ dest: "mailbox://a", keys: ["1", "2"], account: "Halo", lost: true });
  A.inFlight.add({ dest: "mailbox://a", keys: ["2", "3"], account: "Halo", lost: false });
  A.inFlight.add({ dest: "mailbox://b", keys: ["4"], account: "Zweites", lost: false });
  assert.deepEqual([...A.inFlightKeys({ URI: "mailbox://a" })], ["1", "2", "3"]);
  assert.equal(A.inFlightKeys(null).size, 0);
  assert.equal(A.stuck("Halo"), true);
  assert.equal(A.stuck("Zweites"), false); // läuft noch, nicht aufgegeben
});

// Kontakte und Termine kopieren: Quelle und Ziel im Speicher
function extras(art, quelle, ziel) {
  const { ArchiveAccount: A, context } = lade();
  context.ChromeUtils.importESModule = () => ({ cal: { item: { compareContent: (a, b) => a.id == b.id } } });
  A.extras = () => [{ kind: art, source: quelle, URI: "x", name: "Quelle" }];
  A.targetBook = A.targetCalendar = () => ziel;
  A.events = async k => k.eintraege;
  return async () => {
    const job = { stop: false, contacts: 0, events: 0, failed: [], results: [] };
    await A.runExtras({}, job, () => {});
    return job;
  };
}
const termin = id => ({ id, properties: [], clone: () => termin(id) });
const karte = UID => ({ UID, toVCard: () => `UID:${UID}\r\nFN:${UID}\r\n` });
const termine = (ids, kaputt = null) => ({ eintraege: ids.map(termin), async addItem(i) {
  if (i.id == kaputt) {
    throw new Error("nicht speicherbar");
  }
  this.eintraege.push(i);
} });

test("Archiv: Kontakte und Termine – nur Neues, danach „✓“; ein zweiter Lauf kopiert nichts", async () => {
  const ziel = termine(["b"]);
  const lauf = extras("calendar", termine(["a", "b", "c"]), ziel);
  const erster = await lauf();
  eq([erster.events, erster.results[0].ok, erster.failed, ziel.eintraege.map(e => e.id)], [2, true, [], ["b", "a", "c"]]);
  const zweiter = await lauf();
  eq([zweiter.events, zweiter.results[0].ok], [0, true]);
  const buch = { childCards: [], get childCardCount() { return this.childCards.length; }, addCard(c) { this.childCards.push(c); } };
  const kontakte = await extras("contacts", { childCards: [karte("1"), karte("2")] }, buch)();
  eq([kontakte.contacts, kontakte.results[0].ok, buch.childCards.map(c => c.UID)], [2, true, ["1", "2"]]);
});

test("Archiv: eine Verteilerliste wird nicht kopiert und zählt nicht als Kontakt, das Buch bekommt dann aber kein „✓“", async () => {
  const buch = { childCards: [], get childCardCount() { return this.childCards.length; }, addCard(c) { this.childCards.push(c); } };
  const job = await extras("contacts", { childCards: [karte("1"), { UID: "l", isMailList: true }] }, buch)();
  eq([job.contacts, job.results[0].ok, job.results[0].reason, buch.childCards.map(c => c.UID)], [1, false, "lists", ["1"]]);
});

test("Archiv: lässt sich ein Termin nicht speichern, bekommt der Kalender kein „✓“", async () => {
  const job = await extras("calendar", termine(["a", "b", "c"]), termine([], "b"))();
  eq([job.results[0].ok, job.results[0].reason, job.failed], [false, "copy-failed", ["Quelle"]]);
});

test("Archiv: vor einem nicht speicherbaren Termin kopierte Termine zählen im Abschluss mit", async () => {
  const job = await extras("calendar", termine(["a", "b"]), termine([], "b"))();
  assert.equal(job.events, 1);
});

test("Archiv: ein nicht speicherbarer Termin hält die Termine danach nicht auf (wie bei Mails)", async () => {
  const ziel = termine([], "b");
  await extras("calendar", termine(["a", "b", "c"]), ziel)();
  eq(ziel.eintraege.map(e => e.id), ["a", "c"]);
});
