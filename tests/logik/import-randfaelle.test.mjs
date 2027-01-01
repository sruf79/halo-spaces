// Import und Archiv: Randfälle, in denen Mails, Kontakte oder Termine verloren gehen oder still fehlen könnten (Datenträger
// voll, Abbruch und Wiederholung, gleichnamige Ordner, Sonderzeichen, nicht lesbare Teile der Datei).
// Nur erfundene Daten im Speicher, nie eine echte Datei
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const n = x => JSON.parse(JSON.stringify(x));
const mail = (id, extra = {}) => ({ messageId: id, subject: id, text: "Text", ...extra });
const ordner = (path, items) => ({ name: path.at(-1), path, count: items.length, items });

// Lokale Ordner im Speicher, die zwischen zwei Läufen bestehen bleiben; addMessage wie im Code, nur die Ablage
// (IOUtils, copyFile) ist erfunden. voll(): wahr, solange der Datenträger voll ist
function umgebung({ voll = () => false } = {}) {
  const h = lade();
  const { PstImport: P, ArchiveAccount: A, context } = h;
  const temp = new Map();
  let nr = 0;
  context.PathUtils = { tempDir: "/temp" };
  context.IOUtils = {
    createUniqueFile: async () => { const p = `/temp/${nr++}`; temp.set(p, ""); return p; },
    writeUTF8: async (p, text) => {
      if (voll()) {
        throw new Error("NS_ERROR_FILE_NO_DEVICE_SPACE");
      }
      temp.has(p) && temp.set(p, text); // (log() schreibt sein Protokoll auch über IOUtils)
    },
    remove: async p => void temp.delete(p),
  };
  const neu = name => ({ name, mails: [], kinder: new Map(), getTotalMessages() { return this.mails.length; },
    getChildNamed(k) { return this.kinder.get(k.toLowerCase()) || null; },
    createSubfolder(k) { this.kinder.set(k.toLowerCase(), neu(k)); } });
  const lokal = neu("Lokale Ordner");
  P.localRoot = () => lokal;
  P.topFolders = () => [];
  P.pause = async () => {};
  A.messages = d => d.mails;
  const copyFileEcht = P.copyFile; // wartet auf onStopCopy des Kopierdienstes
  P.copyFile = async (pfad, dest) => {
    dest.mails.push({ messageId: /^Message-ID: <(.*)>\r$/m.exec(temp.get(pfad))[1] });
    return true;
  };
  const ids = (...pfad) => n(pfad.reduce((o, k) => o.getChildNamed(k), lokal).mails.map(m => m.messageId));
  const lauf = (source, progress = () => {}) => P.run(source, null, () => {}, progress, { mail: true });
  return { ...h, P, A, temp, ids, lauf, copyFileEcht };
}

test("PST-Import: Datenträger voll – jede Mail zählt als nicht kopiert, keine Restdatei, ein späterer Lauf holt genau sie nach", async () => {
  let voll = false;
  const u = umgebung({ voll: () => voll });
  const quelle = { name: "Probe", mail: [ordner(["A"], [mail("1"), mail("2"), mail("3")]), ordner(["B"], [mail("4")])] };
  const erster = await u.lauf(quelle, (f, s) => (voll = s.copied >= 1 || f.name == "B"));
  assert.deepEqual(n([erster.copied, erster.failedMessages, erster.failed]), [1, 3, ["A", "B"]]);
  assert.equal(u.temp.size, 0);
  voll = false;
  const zweiter = await u.lauf(quelle);
  assert.deepEqual(n([zweiter.copied, zweiter.skipped, zweiter.failed]), [3, 1, []]);
  assert.deepEqual([u.ids("Probe", "A"), u.ids("Probe", "B")], [["1", "2", "3"], ["4"]]);
});

test("PST-Import: scheitern Temp-Datei oder Kopierdienst, gilt die Mail als nicht kopiert und die Temp-Datei verschwindet", async () => {
  const u = umgebung();
  const dest = { mails: [] };
  u.P.copyFile = async () => { throw new Error("Kopierdienst"); };
  assert.equal(await u.P.addMessage(mail("1"), dest), false);
  assert.equal(u.temp.size, 0);
  u.context.IOUtils.createUniqueFile = async () => { throw new Error("kein Platz"); };
  assert.equal(await u.P.addMessage(mail("1"), dest), false);
  assert.equal(dest.mails.length, 0);
});

test("PST-Import: mitten im Ordner angehalten, der nächste Lauf ergänzt den Rest ohne Doppelte", async () => {
  const u = umgebung();
  const quelle = { name: "Probe", mail: [ordner(["A"], [mail("1"), mail("2"), mail("3")]), ordner(["A", "B"], [mail("4")])] };
  const staende = [];
  const erster = await u.lauf(quelle, (f, s) => {
    staende.push(s.state);
    s.copied == 2 && (u.P.running.stop = true);
  });
  assert.equal(erster.stop, true);
  assert.equal(staende.at(-1), "stopped");
  assert.deepEqual(u.ids("Probe", "A"), ["1", "2"]);
  const zweiter = await u.lauf(quelle);
  assert.deepEqual([zweiter.copied, zweiter.skipped], [2, 2]);
  assert.deepEqual([u.ids("Probe", "A"), u.ids("Probe", "A", "B")], [["1", "2", "3"], ["4"]]);
});

test("PST-Import: Ordner, die nach dem Bereinigen gleich heißen („A/B“, „A-B“, „a-b“), verlieren keine Mail, auch nicht in Unterordnern", async () => {
  const u = umgebung();
  const lang = "x".repeat(130);
  const job = await u.lauf({ name: "Probe", mail: [ordner(["A/B"], [mail("1")]), ordner(["A/B", "U"], [mail("2")]),
    ordner(["A-B"], [mail("3")]), ordner(["A-B", "U"], [mail("4")]), ordner(["a-b"], [mail("5")]),
    ordner([`${lang}1`], [mail("6")]), ordner([`${lang}2`], [mail("7")])] });
  assert.deepEqual(n([job.copied, job.skipped, job.failed]), [7, 0, []]);
  assert.deepEqual([u.ids("Probe", "A-B"), u.ids("Probe", "A-B", "U"), u.ids("Probe", "x".repeat(120))],
    [["1", "3", "5"], ["2", "4"], ["6", "7"]]);
});

test("PST: Zeilenumbrüche und Sonderzeichen in Kontakt und Termin erzeugen keine eigenen Zeilen", () => {
  const { PstImport: P } = lade();
  const boese = "Erika;\r\nEND:VCARD\nUID:fremd, \\n";
  const v = P.vcard({ uid: "u", display: boese, last: boese, note: boese, phones: [["work", boese]], emails: [] });
  assert.equal(v.match(/^END:VCARD\r$/gm).length, 1);
  assert.equal(v.match(/^UID:/gm).length, 1);
  const e = P.vevent({ uid: "u", summary: boese, location: boese, description: boese, start: new Date(Date.UTC(2026, 4, 4, 8)) });
  assert.equal(e.match(/^UID:/gm).length, 1);
  assert.match(e, /^SUMMARY:Erika\\;\\nEND:VCARD\\nUID:fremd\\, \\\\n\r$/m);
});

// ---- nichts fehlt still

test("PST: Mails, die die Bibliothek nicht laden kann und überspringt, zählen als nicht kopiert", async () => {
  const ctx = vm.createContext({ console: { log() {} }, TextDecoder, TextEncoder, setTimeout, clearTimeout });
  vm.runInContext(readFileSync(new URL("../../extension/vendor/pst/pst-extractor.js", import.meta.url), "utf8"), ctx);
  // echter Lesecode der Bibliothek, zwei Einträge mit nicht ladbarem Inhalt
  const ref = Object.create(ctx.HaloPST.PSTFolder.prototype, {
    contentCount: { value: 2 }, currentEmailIndex: { value: 0, writable: true }, initEmailsTable: { value() {} },
    emailsTable: { value: { getItems: () => [new Map([[26610, { itemIndex: 0, entryValueReference: 36 }]])] } },
    pstFile: { value: { getDescriptorIndexNode: () => ({}) } },
  });
  const u = umgebung();
  const job = await u.lauf({ name: "Probe", mail: [{ name: "A", path: ["A"], count: 2, items: () => u.P.items(ref, x => x) }] });
  assert.equal(ref.currentEmailIndex, 2);
  assert.deepEqual(n(job.failed), ["A"]);
});

test("PST: liefert ein Ordner weniger Mails, als er meldet, gilt er als nicht vollständig", async () => {
  const u = umgebung();
  let i = 0;
  const ref = { contentCount: 5, moveChildCursorTo() {}, getNextChild: () => (i < 2 ? { nr: ++i } : null) };
  const job = await u.lauf({ name: "Probe", mail: [{ name: "A", path: ["A"], count: 5, items: () => u.P.items(ref, x => mail(`m${x.nr}`)) }] });
  assert.deepEqual(u.ids("Probe", "A"), ["m1", "m2"]);
  assert.deepEqual(n(job.failed), ["A"]);
});

// Ordner der Bibliothek
const pst = (displayName, contentCount, kinder = [], containerClass = "IPF.Note") => ({ displayName, contentCount, containerClass,
  hasSubfolders: kinder.length > 0, getSubFolders: () => kinder });
const datei = (...kinder) => ({ getRootFolder: () => pst("", 0, kinder) });

test("PST: Suchordner fehlen nicht: ihre Mails liegen in den anderen Ordnern, am Ende steht kein „Not copied“", () => {
  const { PstImport: P } = lade();
  const suche = { ...pst("Ungelesen", 3), getNodeType: () => 3 };
  const s = P.source(datei({ ...pst("Eingang", 2), getNodeType: () => 2 }, suche), "Probe");
  assert.deepEqual(n(s.mail.map(f => f.name)), ["Eingang"]);
  assert.equal(s.broken, 0);
});

test("PST: Ordner unterhalb der Tiefengrenze zählen als nicht gelesen (broken)", () => {
  const { PstImport: P } = lade();
  let f = pst("tief", 7);
  for (let i = 0; i < 31; i++) {
    f = pst(`e${i}`, 1, [f]);
  }
  const s = P.source(datei(f), "Probe");
  assert.equal(s.mail.length, 31);
  assert.ok(s.broken > 0, "abgeschnittener Ordner nicht gemeldet");
});

test("PST: Ordner über der Höchstzahl von 10000 zählen als nicht gelesen (broken)", () => {
  const { PstImport: P } = lade();
  const s = P.source(datei(...Array.from({ length: 10003 }, (_, i) => pst(`o${i}`, 1))), "Probe");
  assert.equal(s.mail.length, 10000);
  assert.ok(s.broken > 0, "abgeschnittene Ordner nicht gemeldet");
});

test("PST: ein Mailordner unter einem Kontakt- oder Kalenderordner wird mitgenommen oder als fehlend gemeldet", () => {
  const { PstImport: P } = lade();
  const s = P.source(datei(pst("Eingang", 1), pst("Kalender", 1, [pst("Einladungen", 4)], "IPF.Appointment")), "Probe");
  assert.equal(s.calendar.length, 1);
  assert.ok(s.mail.some(f => f.name == "Einladungen") || s.broken > 0, "4 Mails fehlen ohne Meldung");
});

test("PST-Import: eine Verteilerliste im Kontaktordner fehlt nicht still, sie zählt als nicht übernommen", async () => {
  const { PstImport: P, context } = lade();
  const buch = { dirName: "Probe", dirType: 101, childCards: [], addCard() {} };
  context.Ci = { nsIAbManager: { JS_DIRECTORY_TYPE: 101 } };
  context.MailServices = { ab: { directories: [buch] } };
  context.ChromeUtils.importESModule = () => ({ VCardUtils: { vCardToAbCard: v => v } });
  P.pause = async () => {};
  let i = 0;
  const elemente = [{ messageClass: "IPM.Contact", displayName: "Erika" }, { messageClass: "IPM.DistList", displayName: "Verein" }];
  const ref = { contentCount: 2, moveChildCursorTo() {}, getNextChild: () => elemente[i++] || null };
  const job = { stop: false, contacts: { added: 0, skipped: 0, failed: 0 } };
  await P.runContacts(job, { name: "Probe", contacts: [{ items: () => P.items(ref, c => P.contactOf(c, "Probe")) }] });
  assert.equal(job.contacts.added, 1);
  assert.equal(job.contacts.failed, 1);
});

test("PST-Import: ein halbes Emoji im Namen eines Anhangs kostet nicht die ganze Mail", async () => {
  const u = umgebung();
  const job = await u.lauf({ name: "Probe", mail: [ordner(["A"], [mail("1", { attachments: [{ name: "Foto \ud83d", data: new Uint8Array([1]) }] })])] });
  assert.equal(job.copied, 1);
});

test("PST-Import: ist der vorhandene Zielordner nicht lesbar, kommt beim zweiten Lauf nichts doppelt hinein (wie beim Archiv)", async () => {
  const u = umgebung();
  const quelle = { name: "Probe", mail: [ordner(["A"], [mail("1")])] };
  await u.lauf(quelle);
  u.A.messages = () => null;
  await u.lauf(quelle);
  assert.deepEqual(u.ids("Probe", "A"), ["1"]);
});

test("PST-Import: „Anhalten“ wirkt auch, wenn Thunderbird das Ende des Kopierens nie meldet (wie beim Archiv)", async () => {
  const u = umgebung();
  let gerufen = 0;
  u.context.MailServices = { copy: { copyFileMessage: () => gerufen++ } };
  u.P.copyFile = u.copyFileEcht;
  u.A.timers = () => ({ setTimeout, clearTimeout });
  const fertig = u.lauf({ name: "Probe", mail: [ordner(["A"], [mail("1")])] });
  await new Promise(r => setTimeout(r, 50));
  assert.equal(gerufen, 1);
  u.P.running.stop = true;
  // (die Frist ist nur die Obergrenze für den Fehlerfall; das Archiv fragt alle 500 ms nach)
  let t;
  const ende = await Promise.race([fertig.then(() => "fertig"), new Promise(r => (t = setTimeout(r, 1500, "hängt")))]);
  clearTimeout(t);
  assert.equal(ende, "fertig");
});

// Kontakte eines Kontos ins lokale Archivbuch
async function archivKontakte(quelle, ziel) {
  const { ArchiveAccount: A } = lade();
  A.extras = () => [{ kind: "contacts", source: { childCards: quelle }, URI: "x", name: "Quelle" }];
  A.targetBook = () => ziel;
  const job = { stop: false, contacts: 0, events: 0, failed: [], results: [] };
  await A.runExtras({}, job, () => {});
  return job;
}

test("Archiv: ein nicht speicherbarer Kontakt hält die Kontakte danach nicht auf (wie bei Mails)", async () => {
  const ziel = { childCards: [], get childCardCount() { return this.childCards.length; }, addCard(c) {
    if (c.UID == "b") {
      throw new Error("nicht speicherbar");
    }
    this.childCards.push(c);
  } };
  const job = await archivKontakte([{ UID: "a" }, { UID: "b" }, { UID: "c" }], ziel);
  assert.equal(job.results[0].ok, false);
  assert.deepEqual(n(ziel.childCards.map(c => c.UID)), ["a", "c"]);
});

test("Archiv: ein seit dem letzten Lauf geänderter Kontakt bekommt kein „✓“, solange im Archiv die alte Fassung liegt", async () => {
  const karte = phone => ({ UID: "a", displayName: "Erika", phone, toVCard: () => `BEGIN:VCARD\r\nFN:Erika\r\nTEL:${phone}\r\nUID:a\r\nEND:VCARD\r\n` });
  const ziel = { childCards: [karte("1")], get childCardCount() { return this.childCards.length; }, addCard(c) { this.childCards.push(c); } };
  const job = await archivKontakte([karte("2")], ziel);
  assert.equal(job.results.length, 1);
  assert.equal(job.results[0].reason, "changed");
  assert.equal((await archivKontakte([karte("1")], ziel)).results[0].ok, true, "unverändert");
  assert.ok(ziel.childCards.some(c => c.phone == "2") || !job.results[0].ok, "„✓“ trotz alter Fassung");
});
