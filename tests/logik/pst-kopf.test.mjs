// Outlook-Import: Kopfzeilen, Kodierung und kleine Umrechnungen (PstImport in extension/api/import.js),
// nur mit erfundenen Daten
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { PstImport: P, PstFs } = lade();
const n = x => JSON.parse(JSON.stringify(x));
const entschluesseln = wort => wort.split("\r\n ").map(w => {
  const m = /^=\?UTF-8\?B\?([A-Za-z0-9+/=]*)\?=$/.exec(w);
  assert.ok(m, `kein kodiertes Wort: ${w}`);
  return Buffer.from(m[1], "base64").toString("utf8");
}).join("");

test("PST: Base64 bricht nach 76 Zeichen mit CRLF um und lässt sich zurücklesen", () => {
  assert.equal(P.b64lines(""), "");
  const roh = "x".repeat(200);
  const zeilen = P.b64lines(roh).split("\r\n");
  assert.deepEqual(n(zeilen.map(z => z.length)), [76, 76, 76, 40]);
  assert.equal(Buffer.from(zeilen.join(""), "base64").toString("latin1"), roh);
  assert.equal(P.b64lines("y".repeat(57)).includes("\r\n"), false);
});

test("PST: Kopfwert bleibt bei reinem ASCII, Zeilenumbrüche werden Leerzeichen", () => {
  assert.equal(P.word("Hello World"), "Hello World");
  assert.equal(P.word("a\r\nBcc: b@example.invalid"), "a Bcc: b@example.invalid");
  assert.equal(P.word(null), "");
});

test("PST: Kopfwert mit Umlauten wird in kurze kodierte Wörter zerlegt, ohne Zeichen zu teilen", () => {
  const text = "Grüße aus Österreich – ".repeat(6) + "Ende €";
  const wort = P.word(text);
  for (const w of wort.split("\r\n ")) {
    assert.ok(w.length <= 75, w);
  }
  assert.equal(entschluesseln(wort), text);
});

test("PST: Adresse mit Name, Sonderzeichen in Anführungszeichen, Name gleich Adresse ohne Doppel", () => {
  assert.equal(P.addr({ name: "Erika Beispiel", email: "erika@example.invalid" }), "Erika Beispiel <erika@example.invalid>");
  assert.equal(P.addr({ name: "Beispiel, Erika", email: "erika@example.invalid" }), "\"Beispiel, Erika\" <erika@example.invalid>");
  assert.equal(P.addr({ name: "Erika \"E\" \\ B", email: "erika@example.invalid" }), "\"Erika \\\"E\\\" \\\\ B\" <erika@example.invalid>");
  assert.equal(P.addr({ name: "ERIKA@example.invalid", email: "erika@example.invalid" }), "erika@example.invalid");
  assert.equal(P.addr({ email: "<erika@example.invalid>" }), "erika@example.invalid");
  assert.equal(entschluesseln(P.addr({ name: "Jörg", email: "j@example.invalid" }).split(" <")[0]), "Jörg");
  assert.equal(P.addr(null), "");
});

test("PST: Datum im Kopf nach RFC 5322 in UTC, ungültiges Datum leer", () => {
  assert.equal(P.rfcDate(new Date(Date.UTC(2026, 0, 2, 3, 4, 5))), "Fri, 2 Jan 2026 03:04:05 +0000");
  assert.equal(P.rfcDate(new Date(Number.NaN)), "");
  assert.equal(P.rfcDate(null), "");
  assert.equal(P.rfcDate("2026-01-02"), "");
});

test("PST: Folgetag über Monats-, Jahres- und Schalttagsgrenzen", () => {
  assert.equal(P.nextDay("20260131"), "20260201");
  assert.equal(P.nextDay("20261231"), "20270101");
  assert.equal(P.nextDay("20280228"), "20280229");
  assert.equal(P.nextDay("20280229"), "20280301");
});

test("PST: Ortszeit aus Tag und Minuten, auch über Mitternacht hinaus", () => {
  assert.equal(P.wall("20260328", 90), "20260328T013000");
  assert.equal(P.wall("20261231", 1440), "20270101T000000");
  assert.equal(P.wall("20260101", 0), "20260101T000000");
});

test("PST: Ortszeit in einer Zone als Zeitpunkt, Sommer- und Winterzeit", () => {
  assert.equal(P.wallUtc("20260115", 9 * 60, "Europe/Vienna").toISOString(), "2026-01-15T08:00:00.000Z");
  assert.equal(P.wallUtc("20260715", 9 * 60, "Europe/Vienna").toISOString(), "2026-07-15T07:00:00.000Z");
});

test("PST: Wiederholung nur bei Serien, Lesefehler ergibt keine Regel", () => {
  assert.equal(P.recurOf({ isRecurring: false, get recurrenceStructure() { throw new Error("nicht lesen"); } }), null);
  assert.equal(P.recurOf({ isRecurring: true, get recurrenceStructure() { throw new Error("kaputt"); } }), null);
  assert.equal(P.recurOf({ isRecurring: true, recurrenceStructure: null }), null);
});

test("PST: angehängter Kontakt, Termin und Aufgabe werden Dateien, anderes bleibt Mail", () => {
  const text = d => Buffer.from(d, "latin1").toString("utf8");
  const k = P.itemFile({ messageClass: "IPM.Contact", displayName: "Erika Beispiel", body: "" }, "s", "Karte");
  assert.equal(k.name, "Karte.vcf");
  assert.equal(k.type, "text/vcard");
  assert.match(text(k.data), /^BEGIN:VCARD/);
  const t = P.itemFile({ messageClass: "IPM.Task", subject: "Blumen gießen", body: "" }, "s", "Aufgabe");
  assert.equal(t.name, "Aufgabe.ics");
  assert.match(text(t.data), /BEGIN:VCALENDAR[\s\S]*BEGIN:VTODO[\s\S]*END:VCALENDAR/);
  const e = P.itemFile({ messageClass: "IPM.Appointment", subject: "Treffen", body: "",
    startTime: new Date(Date.UTC(2026, 4, 4, 8)), endTime: new Date(Date.UTC(2026, 4, 4, 9)) }, "s", "Termin");
  assert.match(text(e.data), /BEGIN:VEVENT/);
  assert.equal(P.itemFile({ messageClass: "IPM.Appointment", subject: "ohne Zeit", body: "" }, "s", "x"), null);
  assert.equal(P.itemFile({ messageClass: "IPM.Note" }, "s", "x"), null);
  assert.equal(P.itemFile({ get messageClass() { throw new Error("kaputt"); } }, "s", "x"), null);
});

test("PST: Dateikopf „!BDN“ erkennt eine Outlook-Datendatei, Lesefehler heißt nein und die Datei wird geschlossen", () => {
  const { openSync, readSync, closeSync } = PstFs;
  let kopf = "!BDN", zu = 0;
  try {
    PstFs.openSync = () => 7;
    PstFs.readSync = (fd, buffer) => buffer.set([...kopf].map(c => c.charCodeAt(0)));
    PstFs.closeSync = () => zu++;
    assert.equal(P.isPst("/erfunden.pst"), true);
    kopf = "PK\u0003\u0004";
    assert.equal(P.isPst("/erfunden.zip"), false);
    PstFs.readSync = () => { throw new Error("Lesefehler"); };
    assert.equal(P.isPst("/erfunden.pst"), false);
    assert.equal(zu, 3);
    PstFs.openSync = () => { throw new Error("fehlt"); };
    assert.equal(P.isPst("/fehlt.pst"), false);
    assert.equal(zu, 3);
  } finally {
    Object.assign(PstFs, { openSync, readSync, closeSync });
  }
});

test("PST: ein kodiertes Wort fasst genau 45 Bytes; Ortszeit in der Stunde vor der Umstellung", () => {
  assert.equal(P.word("ä".repeat(22) + "a").split("\r\n ").length, 1);
  assert.equal(P.word("ä".repeat(22) + "ab").split("\r\n ").length, 2);
  assert.equal(P.wallUtc("20260329", 90, "Europe/Vienna").toISOString(), "2026-03-29T00:30:00.000Z");
});
