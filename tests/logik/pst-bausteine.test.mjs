// Outlook-Import: kleine Bausteine (Kopfzeilen, Adressen, Datum, Ortszeit) und der Ablauf des Imports
// (Mails, Kontakte, Termine) mit Attrappen; die Mail- und Serienregeln selbst stehen in pst.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const { PstImport: P } = lade();
const eq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
// Kopfzeilen-Wert nach RFC 2047 zurück in Text
const entschluesselt = s => s.split("\r\n ").map(w => Buffer.from(/^=\?UTF-8\?B\?(.*)\?=$/.exec(w)[1], "base64").toString("utf8")).join("");

test("PST: Kopfzeilen-Wert bleibt reines ASCII unverändert, Umbrüche werden zu Leerzeichen (kein Einschleusen von Zeilen)", () => {
  assert.equal(P.word("Hello World"), "Hello World");
  assert.equal(P.word("A\r\nBcc: x@example.invalid"), "A Bcc: x@example.invalid");
  assert.equal(P.word(null), "");
});

test("PST: Kopfzeilen-Wert mit Umlauten und Emoji – jedes Stück höchstens 75 Zeichen, kein Zeichen zerschnitten", () => {
  const text = "Grüße aus Österreich 😀 ".repeat(8).trim();
  const wert = P.word(text);
  for (const stueck of wert.split("\r\n ")) {
    assert.ok(stueck.length <= 75, stueck);
    // jedes Stück für sich gültiges UTF-8
    assert.ok(!entschluesselt(stueck).includes("\ufffd"), stueck);
  }
  assert.equal(entschluesselt(wert), text);
});

test("PST: Adresse – Name nur wenn er mehr sagt, Sonderzeichen in Anführungszeichen, Umlaute verschlüsselt", () => {
  assert.equal(P.addr({ name: "Anna Muster", email: "anna@example.invalid" }), "Anna Muster <anna@example.invalid>");
  assert.equal(P.addr({ name: "ANNA@example.invalid", email: "anna@example.invalid" }), "anna@example.invalid");
  assert.equal(P.addr({ name: "", email: "<anna@example.invalid>" }), "anna@example.invalid");
  assert.equal(P.addr({ name: 'Muster, "Anna"', email: "a@example.invalid" }), '"Muster, \\"Anna\\"" <a@example.invalid>');
  assert.match(P.addr({ name: "Jörg", email: "j@example.invalid" }), /^=\?UTF-8\?B\?SsO2cmc=\?= <j@example\.invalid>$/);
  assert.equal(P.addr({ name: "A\r\nBcc: b", email: "a@example.invalid" }), '"A Bcc: b" <a@example.invalid>');
});

test("PST: erste gültige E-Mail-Adresse zählt, interne Exchange-Adressen nicht", () => {
  assert.equal(P.email("/O=FIRMA/OU=X/CN=ANNA", "anna@example.invalid"), "anna@example.invalid");
  assert.equal(P.email(null, " <b@example.invalid> "), "b@example.invalid");
  assert.equal(P.email("/O=FIRMA", ""), "");
});

test("PST: Kopfzeilen des Originals – Fortsetzungen bleiben am Wert, Ende an der Leerzeile, Vorspann zählt nicht", () => {
  eq(P.headers("\r\nMicrosoft Mail Internet Headers Version 2.0\r\nSubject: eins\r\n\tzwei\r\nTo:a@example.invalid\r\n\r\nFrom: Text"),
    [["Subject", "eins\r\n\tzwei"], ["To", "a@example.invalid"]]);
  eq(P.headers(null), []);
});

test("PST: Folgetag und Ortszeit über Monats-, Jahres- und Schalttage", () => {
  assert.equal(P.nextDay("20261231"), "20270101");
  assert.equal(P.nextDay("20280228"), "20280229");
  assert.equal(P.nextDay("20270228"), "20270301");
  assert.equal(P.wall("20261231", 9 * 60 + 5), "20261231T090500");
  assert.equal(P.wall("20261231", 1440 + 30), "20270101T003000"); // Ende nach Mitternacht
});

test("PST: Ortszeit in UTC – Winter, Sommer und am Tag der Umstellung", () => {
  const utc = (tag, min, tz) => P.wallUtc(tag, min, tz).toISOString();
  assert.equal(utc("20260115", 540, "Europe/Vienna"), "2026-01-15T08:00:00.000Z");
  assert.equal(utc("20260715", 540, "Europe/Vienna"), "2026-07-15T07:00:00.000Z");
  assert.equal(utc("20260329", 60, "Europe/Vienna"), "2026-03-29T00:00:00.000Z"); // vor der Umstellung
  assert.equal(utc("20260329", 240, "Europe/Vienna"), "2026-03-29T02:00:00.000Z"); // danach
  assert.equal(utc("20260715", 30, "Asia/Kolkata"), "2026-07-14T19:00:00.000Z");
});

test("PST: Wiederholung nur bei Serienterminen; wirft die Bibliothek, bleibt es ein einzelner Termin", () => {
  assert.equal(P.recurOf({ isRecurring: false, recurrenceStructure: new Uint8Array(80) }), null);
  assert.equal(P.recurOf({ isRecurring: false, get recurrenceStructure() { assert.fail("nicht lesen"); } }), null);
  assert.equal(P.recurOf({ isRecurring: true, recurrenceStructure: null }), null);
  assert.equal(P.recurOf({ isRecurring: true, get recurrenceStructure() { throw new Error("nicht lesbar"); } }), null);
  assert.equal(P.recurOf({ isRecurring: true, recurrenceStructure: new Uint8Array(10) }), null);
});

test("PST: Datei nur mit Kopf „!BDN“ gilt als Outlook-Datei, sie wird in jedem Fall wieder geschlossen", () => {
  const { PstImport, PstFs } = lade();
  let zu = 0, kopf = "!BDN";
  PstFs.openSync = () => 7;
  PstFs.closeSync = fd => { assert.equal(fd, 7); zu++; };
  PstFs.readSync = (fd, puffer) => { puffer.set(Buffer.from(kopf, "latin1")); return kopf.length; };
  assert.equal(PstImport.isPst("/x.pst"), true);
  kopf = "PK\u0003\u0004";
  assert.equal(PstImport.isPst("/x.zip"), false);
  kopf = ""; // leere Datei
  assert.equal(PstImport.isPst("/leer.pst"), false);
  PstFs.readSync = () => { throw new Error("nicht lesbar"); };
  assert.equal(PstImport.isPst("/x.pst"), false);
  assert.equal(zu, 4);
  PstFs.openSync = () => { throw new Error("fehlt"); };
  assert.equal(PstImport.isPst("/fehlt.pst"), false);
  assert.equal(zu, 4, "nichts geöffnet, nichts zu schließen");
});

test("PST: Lesen am Dateiende liefert nur, was da ist", () => {
  const { PstFs } = lade();
  const daten = Uint8Array.from([1, 2, 3, 4, 5]);
  let stelle = 0;
  PstFs.files.set(9, { size: 5, seek: { seek: (_, p) => (stelle = p) },
    bin: { readArrayBuffer(len, ab) { new Uint8Array(ab).set(daten.subarray(stelle, stelle + len)); return len; } } });
  const puffer = new Uint8Array(6);
  assert.equal(PstFs.readSync(9, puffer, 1, 4, 3), 2);
  assert.deepEqual([...puffer], [0, 4, 5, 0, 0, 0]);
  assert.equal(PstFs.readSync(9, puffer, 0, 4, 5), 0);
  assert.equal(PstFs.readSync(9, puffer, 0, 4, 50), 0);
});

// ---- Ablauf des Imports

// Zielordner im Speicher (Unterordner entstehen beim ersten Fragen)
function ziel(name, mails = []) {
  return { name, mails, kinder: new Map(), getTotalMessages: () => mails.length };
}
function mailImport({ scheitert = () => false } = {}) {
  const { PstImport, ArchiveAccount } = lade();
  const lokal = ziel("Local Folders");
  PstImport.localRoot = () => lokal;
  PstImport.pause = async () => {};
  ArchiveAccount.child = async (eltern, name) => {
    if (scheitert(name)) {
      return null;
    }
    eltern.kinder.has(name) || eltern.kinder.set(name, ziel(name));
    return eltern.kinder.get(name);
  };
  ArchiveAccount.messages = f => f.mails;
  PstImport.addMessage = async (d, f) => !d.kaputt && !!f.mails.push({ messageId: PstImport.bare(d.messageId) });
  const job = () => ({ stop: false, folders: 0, copied: 0, skipped: 0, failed: [], failedMessages: 0, lostAttachments: 0, done: [] });
  return { PstImport, lokal, job };
}
const ordner = (pfad, items) => ({ name: pfad.at(-1), path: pfad, count: items.length, items });
const mail = (id, mehr = {}) => ({ messageId: `<${id}>`, ...mehr });

test("PST-Import: Mails kommen in den Ordnerbaum, ein zweiter Lauf überspringt sie", async () => {
  const { PstImport, lokal, job } = mailImport();
  const quelle = { name: "Archiv", mail: [ordner(["Inbox"], [mail("a", { lost: 2 }), mail("b")]), ordner(["Inbox", "Alt/Neu"], [mail("c")])] };
  const erster = job();
  await PstImport.runMail(erster, quelle, null, () => {}, () => {});
  eq([erster.folders, erster.copied, erster.skipped, erster.lostAttachments, erster.failed], [2, 3, 0, 2, []]);
  const inbox = lokal.kinder.get("Archiv").kinder.get("Inbox");
  eq(inbox.mails.map(m => m.messageId), ["a", "b"]);
  eq(inbox.kinder.get("Alt-Neu").mails.map(m => m.messageId), ["c"]);
  const zweiter = job();
  await PstImport.runMail(zweiter, quelle, null, () => {}, () => {});
  eq([zweiter.copied, zweiter.skipped, inbox.mails.length], [0, 3, 2]);
});

test("PST-Import: nur gewählte Ordner; der Ordner darüber entsteht leer, ein Namensanfang genügt nicht", async () => {
  const { PstImport, lokal, job } = mailImport();
  const quelle = { name: "Archiv", mail: [ordner(["A"], [mail("a")]), ordner(["A", "B"], [mail("b")]), ordner(["A", "BC"], [mail("c")]), ordner(["A B"], [mail("d")])] };
  const j = job();
  await PstImport.runMail(j, quelle, null, () => {}, () => {}, ["A\u0000B"]);
  const a = lokal.kinder.get("Archiv").kinder.get("A");
  eq([j.folders, j.copied, a.mails.length, [...a.kinder.keys()], [...lokal.kinder.get("Archiv").kinder.keys()]], [1, 1, 0, ["B"], ["A"]]);
});

test("PST-Import: nicht anlegbarer Ordner und seine Unterordner gelten als gescheitert, die übrigen laufen weiter", async () => {
  const { PstImport, job } = mailImport({ scheitert: name => name == "A" });
  const quelle = { name: "Archiv", mail: [ordner(["A"], [mail("a")]), ordner(["A", "B"], [mail("b")]), ordner(["C"], [mail("c")])] };
  const j = job();
  await PstImport.runMail(j, quelle, null, () => {}, () => {});
  eq([j.failed, j.copied, j.folders], [["A", "B"], 1, 1]);
});

test("PST-Import: nicht lesbare und nicht speicherbare Mails zählen, der Ordner gilt als unvollständig; Anhalten wirkt zwischen zwei Mails", async () => {
  const { PstImport, job } = mailImport();
  const zustaende = [];
  const j = job();
  await PstImport.runMail(j, { name: "X", mail: [ordner(["A"], [mail("a"), { error: true }, null, mail("b", { kaputt: true }), mail("c")])] },
    null, () => {}, (f, s) => zustaende.push(s.state));
  eq([j.copied, j.failedMessages, j.failed, zustaende.at(-1)], [2, 2, ["A"], "failed"]);
  const halt = job();
  await PstImport.runMail(halt, { name: "Y", mail: [ordner(["A"], [mail("a"), mail("b"), mail("c")]), ordner(["B"], [mail("d")])] },
    null, () => {}, (f, s) => { zustaende.push(s.state); halt.stop ||= s.copied == 2; });
  eq([halt.copied, halt.folders, zustaende.at(-1)], [2, 1, "stopped"]);
});

test("PST-Import: Kontakte ins vorhandene Adressbuch gleichen Namens, vorhandene übersprungen, ein Fehler hält den Rest nicht auf", async () => {
  const { PstImport, context } = lade();
  PstImport.pause = async () => {};
  const buch = { dirName: "Archiv", dirType: 101, childCards: [{ UID: "u1" }], neu: [], addCard(c) {
    if (/FN:Kaputt/.test(c)) {
      throw new Error("nicht speicherbar");
    }
    this.neu.push(c);
  } };
  context.Ci.nsIAbManager.JS_DIRECTORY_TYPE = 101;
  context.ChromeUtils.importESModule = () => ({ VCardUtils: { vCardToAbCard: v => v } });
  context.MailServices = { ab: { directories: [{ dirName: "Archiv", dirType: 102 }, buch], newAddressBook: () => assert.fail("Buch ist schon da") } };
  const job = { stop: false, contacts: { added: 0, skipped: 0, failed: 0 } };
  await PstImport.runContacts(job, { name: "Archiv", contacts: [{ items: [{ uid: "u1", display: "Alt" }, null, { error: true },
    { uid: "u2", display: "Kaputt" }, { uid: "u3", display: "Neu" }, { uid: "u3", display: "Neu" }] }] });
  eq(job.contacts, { added: 1, skipped: 2, failed: 2 });
  assert.equal(job.book, buch);
  assert.match(buch.neu[0], /FN:Neu/);
});

// Kalender-Attrappe; zone: eingestellte Zeitzone in Thunderbird
function kalenderImport(zone, kennt = () => true) {
  const { PstImport, context } = lade();
  PstImport.pause = async () => {};
  class Eintrag { icalString = ""; }
  const kalender = { name: "Archiv", type: "storage", eintraege: [], getItem: async uid => (uid == "alt" ? {} : null),
    async addItem(i) { this.eintraege.push(i.icalString); } };
  const cal = { manager: { getCalendars: () => [{ name: "Archiv", type: "caldav" }, kalender] },
    dtz: { defaultTimezone: { tzid: zone } }, timezoneService: { getTimezone: id => (kennt(id) ? {} : null) } };
  context.ChromeUtils.importESModule = () => ({ cal, CalEvent: Eintrag, CalTodo: Eintrag });
  return { kalender, async lauf(items) {
    const job = { stop: false, events: { added: 0, skipped: 0, failed: 0 } };
    await PstImport.runCalendar(job, { name: "Archiv", calendar: [{ items }] });
    return job;
  } };
}
const serie = { uid: "s", summary: "Serie", start: new Date(Date.UTC(2026, 0, 5, 8)),
  recur: { rule: "FREQ=DAILY;INTERVAL=1", day: "20260105", startMin: 540, endMin: 600, count: 3, until: "", exdays: [] } };

test("PST-Import: Termine und Aufgaben in den lokalen Kalender gleichen Namens, vorhandene übersprungen, ohne Beginn gescheitert", async () => {
  const { kalender, lauf } = kalenderImport("Europe/Vienna");
  const job = await lauf([serie, { uid: "alt", summary: "Alt", start: new Date() }, { uid: "x", summary: "ohne Beginn" }, { error: true },
    { uid: "t", task: true, summary: "Aufgabe" }]);
  eq(job.events, { added: 2, skipped: 1, failed: 2 });
  assert.equal(job.calendar, kalender);
  assert.match(kalender.eintraege[0], /DTSTART;TZID=Europe\/Vienna:20260105T090000/);
  assert.match(kalender.eintraege[1], /^BEGIN:VTODO/);
});

test("PST-Import: kennt Thunderbird keine brauchbare Zeitzone, bleiben Serien in Ortszeit ohne Zone", async () => {
  for (const [zone, kennt] of [["Etc/GMT-1", id => id.startsWith("Etc/")], ["floating", () => false], ["Europe/Vienna", () => false]]) {
    const { kalender, lauf } = kalenderImport(zone, kennt);
    await lauf([serie]);
    assert.match(kalender.eintraege[0], /DTSTART:20260105T090000\r\n/, zone);
  }
});

// ---- bekannte Fehler

bekannterFehler("PST: geschützter Bindestrich in RTF („\\_“) bleibt ein Bindestrich („E-Mail“ statt „EMail“)", () => {
  assert.equal(P.rtfText("{\\rtf1\\ansi E\\_Mail}").replace("\u2011", "-"), "E-Mail");
});

bekannterFehler("PST: breite Leerzeichen in RTF (\\emspace, \\enspace) trennen die Wörter weiter", () => {
  assert.match(P.rtfText("{\\rtf1\\ansi eins\\emspace zwei\\enspace drei}"), /^eins\szwei\sdrei$/);
});

test("PST: RTF in japanischem oder chinesischem Zeichensatz (ansicpg 932, 936, 950) wird lesbar", () => {
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg932 \\'82\\'a0}"), "あ");
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg936 \\'c4\\'e3}"), "你");
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg950 \\'a7\\'41}"), "你");
});

test("PST: RTF mit Zwei-Byte-Zeichen – das zweite Byte darf ein Buchstabe oder ein maskiertes Zeichen sein, Text daneben bleibt", () => {
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg932 \\'83A\\'83BC}"), "アィC"); // 0x83 0x41, 0x83 0x42
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg932 \\'83\\\\x}"), "ソx"); // 0x83 0x5C
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg932 \\'b1A}"), "ｱA"); // halbbreit, ein Byte
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg950 \\'a7A\\'a7\\'41 ok}"), "你你 ok");
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg932\\uc2 \\u12354\\'82\\'a0B}"), "あB"); // Ersatzzeichen nach \\u
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg1252 \\'e4A\\'84}"), "äA„"); // westlich unverändert
});
