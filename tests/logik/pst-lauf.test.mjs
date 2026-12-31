// Outlook-Import: Lauf über Mail- und Kontaktordner (PstImport.runMail, runContacts, localRoot, flushStatus) mit
// erfundenen Ordnern und Kontakten, ohne Datei und ohne Thunderbird
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const n = x => JSON.parse(JSON.stringify(x));

function umgebung({ vorhanden = {}, scheitert = [], ohneOrdner = [] } = {}) {
  const h = lade();
  const { PstImport: P, ArchiveAccount: A } = h;
  const angelegt = [], mails = [], meldungen = [];
  A.child = async (parent, name) => {
    if (ohneOrdner.includes(name)) {
      return null;
    }
    const pfad = `${parent.pfad}/${name}`;
    angelegt.push(pfad);
    return { pfad, getTotalMessages: () => 9 };
  };
  A.messages = d => (vorhanden[d.pfad] || []).map(messageId => ({ messageId }));
  P.localRoot = () => ({ pfad: "lokal" });
  P.topFolders = () => [];
  P.flushStatus = () => {};
  P.pause = async () => {};
  P.addMessage = async d => (scheitert.includes(d.messageId) ? false : (mails.push(d.messageId), true));
  const job = { stop: false, folders: 0, copied: 0, skipped: 0, failedMessages: 0, lostAttachments: 0, failed: [], done: [] };
  const lauf = (source, gewaehlt) => P.runMail(job, source, null, () => {}, (f, s) => meldungen.push([f.name, s.state, s.copied]), gewaehlt);
  return { job, angelegt, mails, meldungen, lauf };
}
const mail = (id, extra = {}) => ({ messageId: id, ...extra });
const ordner = (path, items) => ({ name: path.at(-1), path, count: items.length, items });

test("PST-Import: vorhandene und doppelte Mails werden übersprungen, Fehler zählen je Ordner", async () => {
  const u = umgebung({ vorhanden: { "lokal/Probe/Eingang": ["a"] }, scheitert: ["c"] });
  await u.lauf({ name: "Probe", mail: [ordner(["Eingang"], [mail("a"), mail("<b>", { lost: 2 }), mail("b"), mail("c"), null, { error: true }])] });
  assert.deepEqual(n(u.mails), ["<b>"]);
  assert.deepEqual([u.job.copied, u.job.skipped, u.job.failedMessages, u.job.lostAttachments, u.job.folders], [1, 2, 2, 2, 1]);
  assert.deepEqual(n(u.job.failed), ["Eingang"]);
  assert.deepEqual(u.meldungen.at(-1), ["Eingang", "failed", 1]);
});

test("PST-Import: je Ordner erst „busy“, dann „done“ mit Zahl; scheitert das Anlegen, sofort „failed“", async () => {
  let u = umgebung();
  await u.lauf({ name: "Probe", mail: [ordner(["A"], [mail("1"), mail("2")])] });
  assert.deepEqual(u.meldungen, [["A", "busy", 0], ["A", "busy", 1], ["A", "busy", 2], ["A", "done", 2]]);
  u = umgebung({ ohneOrdner: ["A"] });
  await u.lauf({ name: "Probe", mail: [ordner(["A"], [mail("1")])] });
  assert.deepEqual(u.meldungen[0], ["A", "failed", 0]);
});

test("PST-Import: nicht gewählte Ordner über einem gewählten entstehen leer, andere gar nicht", async () => {
  const u = umgebung();
  const quelle = { name: "Probe", mail: [ordner(["A"], [mail("1")]), ordner(["A", "B"], [mail("2")]), ordner(["C"], [mail("3")])] };
  await u.lauf(quelle, ["A\u0000B"]);
  assert.deepEqual(n(u.angelegt), ["lokal/Probe", "lokal/Probe/A", "lokal/Probe/A/B"]);
  assert.deepEqual(n(u.mails), ["2"]);
  assert.equal(u.job.folders, 1);
  assert.deepEqual(n(u.job.done.map(d => d.path)), [["A", "B"]]);
});

test("PST-Import: lässt sich ein Ordner nicht anlegen, gelten er und seine Unterordner als gescheitert", async () => {
  const u = umgebung({ ohneOrdner: ["A"] });
  await u.lauf({ name: "Probe", mail: [ordner(["A"], [mail("1")]), ordner(["A", "B"], [mail("2")]), ordner(["C"], [mail("3")])] });
  assert.deepEqual(n(u.job.failed), ["A", "B"]);
  assert.deepEqual(n(u.mails), ["3"]);
});

test("PST-Import: Anhalten beendet den Lauf, ohne Zielordner geschieht nichts", async () => {
  let u = umgebung();
  u.job.stop = true;
  await u.lauf({ name: "Probe", mail: [ordner(["A"], [mail("1")])] });
  assert.deepEqual([u.mails.length, u.job.folders], [0, 0]);
  u = umgebung({ ohneOrdner: ["Probe"] });
  await u.lauf({ name: "Probe", mail: [ordner(["A"], [mail("1")])] });
  assert.deepEqual(n(u.job.failed), ["Probe"]);
  assert.equal(u.mails.length, 0);
});

test("PST-Import: Kontakte nur neu, doppelte übersprungen, nicht anlegbare gezählt", async () => {
  const h = lade();
  const { PstImport: P, context } = h;
  const karten = [];
  const buch = { dirName: "Probe", dirType: 101, childCards: [{ UID: "alt" }], addCard: c => karten.push(c) };
  const gleichnamig = { dirName: "Probe", dirType: 102, childCards: [], addCard: () => assert.fail("CardDAV-Buch") };
  context.Ci = { nsIAbManager: { JS_DIRECTORY_TYPE: 101 } };
  context.MailServices = { ab: { directories: [gleichnamig, buch] } };
  context.ChromeUtils.importESModule = () => ({ VCardUtils: { vCardToAbCard: v => {
    if (v === "kaputt") {
      throw new Error("vCard");
    }
    return v;
  } } });
  P.pause = async () => {};
  P.vcard = c => c.display;
  const job = { stop: false, contacts: { added: 0, skipped: 0, failed: 0 } };
  await P.runContacts(job, { name: "Probe", contacts: [{ items: [{ uid: "alt", display: "x" }, { uid: "neu", display: "Erika" },
    { uid: "neu", display: "Erika" }, null, { error: true }, { uid: "k", display: "kaputt" }] }] });
  assert.deepEqual(karten, ["Erika"]);
  assert.deepEqual(n(job.contacts), { added: 1, skipped: 2, failed: 2 });
  assert.equal(job.book, buch);
});

test("PST-Import: fehlen die Lokalen Ordner, werden sie zuerst angelegt", () => {
  const { PstImport: P, context } = lade();
  let angelegt = 0;
  context.MailServices = { accounts: {
    get localFoldersServer() {
      if (!angelegt) {
        throw new Error("keine");
      }
      return { rootFolder: "wurzel" };
    },
    createLocalMailAccount: () => angelegt++,
  } };
  assert.equal(P.localRoot(), "wurzel");
  assert.equal(P.localRoot(), "wurzel");
  assert.equal(angelegt, 1);
});

test("PST-Import: Statuszeile wird in jedem Hauptfenster geleert, ein Fehler hält die übrigen nicht auf", () => {
  const { PstImport: P, context } = lade();
  const texte = [];
  const fenster = fb => ({ MsgStatusFeedback: fb });
  const gut = { _statusQueue: ["a", "b"], showStatusString: s => texte.push(s) };
  context.Services.wm.getEnumerator = () => [fenster(undefined), fenster({ _statusQueue: ["x"], showStatusString: () => { throw new Error("zu"); } }), fenster(gut)];
  P.flushStatus();
  assert.equal(gut._statusQueue.length, 0);
  assert.deepEqual(texte, [""]);
});
