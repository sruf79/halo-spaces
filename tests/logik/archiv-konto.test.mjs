// Konto lokal archivieren: welche Konten, verknüpfte Adressbücher, vorhandenes Archiv, hängende Kopien
// (ArchiveAccount in extension/api/import.js), nur mit erfundenen Daten
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const n = x => JSON.parse(JSON.stringify(x));
const server = { prettyName: "Probe", username: "Erika@example.invalid" };

test("Archiv: nur Konten mit Mailserver lassen sich archivieren, keine Ordner, News, Feeds oder Lokale Ordner", () => {
  const { ArchiveAccount: A } = lade();
  for (const type of ["imap", "pop3", "ews"]) {
    assert.equal(A.canArchive({ isServer: true, server: { type } }), true, type);
  }
  for (const type of ["none", "nntp", "rss"]) {
    assert.equal(A.canArchive({ isServer: true, server: { type } }), false, type);
  }
  assert.equal(A.canArchive({ isServer: false, server: { type: "imap" } }), false);
  assert.equal(A.canArchive(null), false);
});

test("Archiv: Adressen und Identitäten eines Kontos aus Identitäten und Benutzername", () => {
  const { ArchiveAccount: A, context } = lade();
  context.MailServices = { accounts: { findAccountForServer: () => ({ identities: [{ key: "id1", email: "Info@Example.invalid" }, { key: "id2", email: "" }] }) } };
  const wer = A.who(server);
  assert.deepEqual([...wer.emails].sort(), ["erika@example.invalid", "info@example.invalid"]);
  assert.deepEqual([...wer.identities], ["id1", "id2"]);
  context.MailServices = { accounts: { findAccountForServer: () => { throw new Error("kein Konto"); } } };
  assert.deepEqual([...A.who(server).emails], ["erika@example.invalid"]);
});

test("Archiv: verknüpfte Adressbücher samt Kartenzahl, Verteilerlisten zählen nicht; Fehler ergeben nichts", () => {
  const { ArchiveAccount: A, context } = lade();
  context.Ci = { nsIAbManager: { CARDDAV_DIRECTORY_TYPE: 102 } };
  const buch = (name, dirType, user) => ({ UID: name, dirName: name, dirType, getStringValue: () => user,
    childCards: [{}, { isMailList: true }, {}] });
  const eigenes = buch("Cloud", 102, "erika@example.invalid");
  context.MailServices = { accounts: { findAccountForServer: () => null },
    ab: { directories: [eigenes, buch("Fremd", 102, "otto@example.invalid"), buch("Lokal", 101, "erika@example.invalid")] } };
  assert.deepEqual(A.books(server).map(d => d.dirName), ["Cloud"]);
  A.calendars = () => [{ id: "k1", name: "Termine" }];
  const x = A.extras(server);
  assert.deepEqual(n(x.map(e => [e.kind, e.URI, e.count])), [["contacts", "ab:Cloud", 2], ["calendar", "cal:k1", null]]);
  context.MailServices.ab = null;
  assert.equal(A.books(server).length, 0);
});

test("Archiv: Mails und Größe des vorhandenen Archivs zählen samt Unterordnern, ohne Archiv null", () => {
  const { ArchiveAccount: A, context } = lade();
  const ordner = (mails, size, subFolders = []) => ({ getTotalMessages: () => mails, sizeOnDisk: size, subFolders });
  const archiv = ordner(2, 10, [ordner(3, 20, [ordner(5, 40)]), ordner(0, undefined)]);
  A.targetName = () => "Probe (Archive)";
  let da = archiv;
  context.MailServices = { accounts: { localFoldersServer: { rootFolder: { getChildNamed: name => (name == "Probe (Archive)" ? da : null) } } } };
  assert.equal(A.archiveCount(server), 10);
  assert.equal(A.archiveBytes(server), 70);
  da = null;
  assert.equal(A.archiveCount(server), 0);
  assert.equal(A.archiveBytes(server), 0);
  context.MailServices = { accounts: { get localFoldersServer() { throw new Error("keine"); } } };
  assert.equal(A.archiveCount(server), 0);
  assert.equal(A.archiveBytes(server), 0);
});

test("Archiv: freier Platz unbekannt heißt null", () => {
  const { ArchiveAccount: A, context } = lade();
  context.MailServices = { accounts: { localFoldersServer: { localPath: { diskSpaceAvailable: 123 } } } };
  assert.equal(A.freeSpace(), 123);
  context.MailServices = { accounts: {} };
  assert.equal(A.freeSpace(), null);
});

test("Archiv: nur aufgegebene Kopien desselben Kontos sperren, unterwegs zählen die Schlüssel des Zielordners", () => {
  const { ArchiveAccount: A } = lade();
  A.inFlight.add({ dest: "mailbox://a", account: "Probe (Archive)", lost: false, keys: ["1", "2"] });
  A.inFlight.add({ dest: "mailbox://b", account: "Anderes (Archive)", lost: true, keys: ["3"] });
  assert.equal(A.stuck("Probe (Archive)"), false);
  assert.equal(A.stuck("Anderes (Archive)"), true);
  A.inFlight.add({ dest: "mailbox://a", account: "Probe (Archive)", lost: true, keys: ["2", "4"] });
  assert.equal(A.stuck("Probe (Archive)"), true);
  assert.deepEqual([...A.inFlightKeys({ URI: "mailbox://a" })], ["1", "2", "4"]);
  assert.equal(A.inFlightKeys(null).size, 0);
});

test("Archiv: Mails eines Ordners aus der Datenbank, sonst aus der Liste, sonst nicht lesbar", () => {
  const { ArchiveAccount: A } = lade();
  assert.deepEqual([...A.messages({ msgDatabase: { enumerateMessages: () => [1, 2] } })], [1, 2]);
  assert.deepEqual([...A.messages({ get msgDatabase() { throw new Error("x"); }, messages: [3] })], [3]);
  assert.equal(A.messages({ get msgDatabase() { throw new Error("x"); }, get messages() { throw new Error("y"); } }), null);
});
