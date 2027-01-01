// Outlook-Datendatei (PST) importieren: welche Ordner übernommen werden, Mail als
// RFC-822-Text (Kopf, Text/HTML, Anhänge), feste Message-IDs für den zweiten Import
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { PstImport: P } = lade();
const n = x => JSON.parse(JSON.stringify(x));
const ordner = (name, count, cls, children = []) => ({ name, count, cls, children });

// Teil der Mail mit Kopf und Inhalt (Base64 entschlüsselt) zu einem Content-Type
function teil(mail, typ) {
  const i = mail.indexOf(`Content-Type: ${typ}`);
  assert.ok(i >= 0, `Teil ${typ} fehlt`);
  const rest = mail.slice(i);
  const [kopf, ...inhalt] = rest.split("\r\n\r\n");
  const b64 = inhalt.join("\r\n\r\n").split("\r\n--")[0].replace(/\r\n/g, "");
  return { kopf, daten: Buffer.from(b64, "base64") };
}

test("PST: Ordnerarten nach Klasse, ohne Klasse wie Mail", () => {
  assert.equal(P.kind(""), "mail");
  assert.equal(P.kind("IPF.Note"), "mail");
  assert.equal(P.kind("IPF.Note.OutlookHomepage"), "mail");
  assert.equal(P.kind("IPF.Contact"), "contacts");
  assert.equal(P.kind("IPF.Appointment.Birthday"), "calendar");
  assert.equal(P.kind("IPF.Task"), "tasks");
  assert.equal(P.kind("Outlook.Reminder"), "other");
  assert.equal(P.kind("IPF.Configuration"), "other");
});

test("PST: leere Hülle oben fällt weg, leere Zweige und Systemordner bleiben draußen", () => {
  // wie enron.pst aus pst-extractor: „Top of Personal Folders“ als einzige Hülle
  const pst = ordner("", 0, "", [
    ordner("Top of Personal Folders", 0, "", [
      ordner("Deleted Items", 0, ""),
      ordner("lokay-m", 0, "IPF.Note", [ordner("Personal", 47, "IPF.Note"), ordner("Sent Items", 2, "IPF.Note")]),
      ordner("Kontakte", 3, "IPF.Contact"),
    ]),
    ordner("Search Root", 0, ""),
    ordner("Reminders", 22, "Outlook.Reminder"),
  ]);
  const plan = P.plan(pst);
  assert.deepEqual(n(plan.mail.map(f => [f.path.join("/"), f.count, f.depth])),
    [["lokay-m", 0, 0], ["lokay-m/Personal", 47, 1], ["lokay-m/Sent Items", 2, 1]]);
  assert.deepEqual(n(plan.contacts.map(f => [f.name, f.count])), [["Kontakte", 3]]);
});

test("PST: OST mit zwei Hüllen (Root - Mailbox, IPM_SUBTREE) – Mailordner direkt unter dem Ziel", () => {
  const ost = ordner("", 0, "", [
    ordner("Root - Public", 0, "", [ordner("IPM_SUBTREE", 0, "")]),
    ordner("Root - Mailbox", 0, "", [
      ordner("Finder", 0, "", [ordner("Tracked Mail Processing", 0, "IPF.Note")]),
      ordner("IPM_SUBTREE", 0, "", [ordner("Inbox", 10, "IPF.Note"), ordner("Outbox", 0, "IPF.Note"), ordner("Calendar", 9, "IPF.Appointment")]),
    ]),
  ]);
  const plan = P.plan(ost);
  assert.deepEqual(n(plan.mail.map(f => f.path.join("/"))), ["Inbox"]);
  assert.deepEqual(n(plan.calendar.map(f => f.name)), ["Calendar"]);
});

test("PST: Ordnernamen ohne Schrägstrich, nie leer", () => {
  assert.equal(P.folderName("Rechnungen/2019"), "Rechnungen-2019");
  assert.equal(P.folderName(""), "Outlook");
  assert.equal(P.folderName(".versteckt"), "versteckt");
});

test("PST: Mail mit Text, HTML, Umlauten und Anhang als RFC-822", () => {
  const mail = P.mime({
    subject: "Grüße aus Wien", date: new Date(Date.UTC(2026, 10, 17, 13, 5, 9)),
    from: { name: "Dora Müller", email: "dora@example.invalid" },
    to: [{ name: "Halo, Test", email: "halo@example.invalid" }, { name: "", email: "x@example.invalid" }],
    cc: [{ name: "Nur Name", email: "/O=EXCHANGE/CN=X" }],
    text: "Hallo Welt – schön", html: "<p>Hallo <b>Welt</b></p>", messageId: "<abc@example.invalid>",
    attachments: [{ name: "Rechnung.pdf", type: "application/pdf", data: new Uint8Array([37, 80, 68, 70, 0, 255]) },
      { name: "Bild ä.png", type: "image/png", data: new Uint8Array([1, 2, 3]), cid: "<bild1>", inline: true }],
  });
  assert.match(mail, /^From: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <dora@example\.invalid>\r\n/);
  assert.match(mail, /\r\nTo: "Halo, Test" <halo@example\.invalid>,\r\n x@example\.invalid\r\n/);
  assert.ok(!/\r\nCc:/.test(mail.split("\r\n\r\n")[0]) || /Cc: Nur Name/.test(mail));
  assert.match(mail, /\r\nSubject: =\?UTF-8\?B\?/);
  assert.match(mail, /\r\nDate: Tue, 17 Nov 2026 13:05:09 \+0000\r\n/);
  assert.match(mail, /\r\nMessage-ID: <abc@example\.invalid>\r\n/);
  assert.match(mail, /\r\nContent-Type: multipart\/mixed; boundary="/);
  assert.match(mail, /Content-Type: multipart\/alternative; boundary="/);
  assert.equal(teil(mail, "text/plain").daten.toString("utf8"), "Hallo Welt – schön");
  assert.equal(teil(mail, "text/html").daten.toString("utf8"), "<p>Hallo <b>Welt</b></p>");
  const pdf = teil(mail, "application/pdf");
  assert.deepEqual([...pdf.daten], [37, 80, 68, 70, 0, 255]);
  assert.match(pdf.kopf, /Content-Disposition: attachment; filename="Rechnung\.pdf"/);
  const bild = teil(mail, "image/png");
  assert.match(bild.kopf, /Content-Disposition: inline; filename\*=UTF-8''Bild%20%C3%A4\.png/);
  assert.match(bild.kopf, /Content-ID: <bild1>/);
  // nur ASCII (Inhalte als Base64), Zeilen höchstens 998 Zeichen
  assert.ok(/^[\x00-\x7f]*$/.test(mail));
  assert.ok(mail.split("\r\n").every(l => l.length <= 998));
  // Betreff zurück: UTF-8 in Base64
  const s = /Subject: =\?UTF-8\?B\?([^?]+)\?=/.exec(mail)[1];
  assert.equal(Buffer.from(s, "base64").toString("utf8"), "Grüße aus Wien");
});

test("PST: Kopfzeilen aus dem Original gehen vor (Absender, Datum, Verweise), Message-ID bleibt die eigene", () => {
  const mail = P.mime({
    headers: "Received: from x\r\nFrom: \"Orig\" <orig@example.invalid>\r\nSubject: Original\r\n =?UTF-8?B?w6Q=?=\r\nDate: Mon, 12 Oct 2026 10:00:00 +0200\r\n" +
      "References: <a@x>\r\n <b@x>\r\nMessage-ID: <falsch@x>\r\nContent-Type: text/plain\r\n\r\n",
    from: { name: "PST", email: "pst@example.invalid" }, subject: "PST-Betreff", messageId: "richtig@x", text: "x",
  });
  const kopf = mail.split("\r\n\r\n")[0];
  assert.match(kopf, /^From: "Orig" <orig@example\.invalid>\r\n/);
  assert.match(kopf, /\r\nSubject: Original\r\n =\?UTF-8\?B\?w6Q=\?=\r\n/);
  assert.match(kopf, /\r\nDate: Mon, 12 Oct 2026 10:00:00 \+0200\r\n/);
  assert.match(kopf, /\r\nReferences: <a@x>\r\n <b@x>\r\n/);
  assert.match(kopf, /\r\nMessage-ID: <richtig@x>\r\n/);
  assert.ok(!/falsch|Received|PST-Betreff|pst@example/.test(kopf));
  assert.equal((kopf.match(/Content-Type:/g) || []).length, 1);
});

test("PST: Zeichensatz-Angabe im HTML passt zum neuen Teil (UTF-8)", () => {
  const mail = P.mime({ html: '<meta http-equiv="Content-Type" content="text/html; charset=Windows-1252"><meta charset=iso-8859-1><p>ä</p>' });
  assert.equal(teil(mail, "text/html").daten.toString("utf8"),
    '<meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta charset=utf-8><p>ä</p>');
});

test("PST: weitergeleitete Mail als Anhang (message/rfc822), leere Mail mit leerem Text", () => {
  const mail = P.mime({ subject: "Fwd", text: "siehe Anhang", attachments: [{ name: "Alt.eml", message: { subject: "Alt", text: "innen" } }] });
  assert.match(mail, /Content-Type: message\/rfc822\r\nContent-Disposition: attachment; filename="Alt\.eml"\r\n\r\nSubject: Alt\r\n/);
  const leer = P.mime({ subject: "" });
  assert.match(leer, /Subject: \r\nMIME-Version: 1\.0\r\nContent-Type: text\/plain; charset=UTF-8\r\n/);
});

test("PST: feste Kennungen – gleiche Eingabe gleiche ID, andere Eingabe andere", () => {
  assert.equal(P.hash("a|1|x"), P.hash("a|1|x"));
  assert.notEqual(P.hash("a|1|x"), P.hash("a|2|x"));
  assert.match(P.hash("x"), /^[0-9a-f]{16}$/);
  assert.match(P.uuid("x"), /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(P.bare("<abc@x>"), "abc@x");
  // kein eingeschleuster Kopf durch Zeilenumbruch oder Leerraum in der Message-ID
  assert.equal(P.bare("<a@b>\r\nX-Test: 1"), "a@b");
  assert.equal(P.bare(" <a@b> "), "a@b");
  assert.equal(P.bare(""), "");
  assert.equal(P.email("/O=EX/CN=X", " <a@b.c> "), "a@b.c");
  assert.equal(P.email("kein"), "");
});

test("PST: Base64 wie Node", () => {
  for (const s of ["", "a", "ab", "abc", "abcd", "ÿ\u0000\u0080"]) {
    assert.equal(P.b64(s), Buffer.from(s, "latin1").toString("base64"));
  }
  assert.equal(P.utf8("ä"), "Ã¤");
});

test("PST: Kontakt als vCard 4.0 mit Namen, Adressen, Telefon, Geburtstag; Sonderzeichen maskiert", () => {
  const v = P.vcard({
    uid: "11111111-2222-3333-4444-555555555555", first: "Dora", last: "Müller", prefix: "Dr.", nick: "Do",
    emails: ["dora@example.invalid", "/O=EX/CN=X", "dora@example.invalid", "d2@example.invalid"],
    org: "Halo, GmbH", dept: "Technik", title: "Leitung", phones: [["work", "+43 1 234"], ["cell", " "]],
    adr: { work: { street: "Ring 1;\nStiege 2", city: "Wien", zip: "1010", country: "Österreich" }, home: {} },
    // Mitternacht in Wien als UTC (Vortag 23:00) – bleibt der 4. Mai
    birthday: new Date(Date.UTC(1980, 4, 3, 23)), note: "Zeile 1\nZeile 2",
  });
  const L = v.split("\r\n");
  assert.equal(L[0], "BEGIN:VCARD");
  assert.equal(L[1], "VERSION:4.0");
  assert.ok(L.includes("UID:11111111-2222-3333-4444-555555555555"));
  assert.ok(L.includes("FN:Dr. Dora Müller"));
  assert.ok(L.includes("N:Müller;Dora;;Dr.;"));
  assert.ok(L.includes("NICKNAME:Do"));
  assert.deepEqual(L.filter(l => l.startsWith("EMAIL")), ["EMAIL;PREF=1:dora@example.invalid", "EMAIL:d2@example.invalid"]);
  assert.deepEqual(L.filter(l => l.startsWith("TEL")), ["TEL;TYPE=work;VALUE=TEXT:+43 1 234"]);
  assert.deepEqual(L.filter(l => l.startsWith("ADR")), ["ADR;TYPE=work:;;Ring 1\\;\\nStiege 2;Wien;;1010;Österreich"]);
  assert.ok(L.includes("ORG:Halo\\, GmbH;Technik"));
  assert.ok(L.includes("TITLE:Leitung"));
  assert.ok(L.includes("BDAY;VALUE=DATE:19800504"));
  assert.ok(L.includes("NOTE:Zeile 1\\nZeile 2"));
  assert.equal(L.at(-2), "END:VCARD");
  // nur E-Mail: Anzeigename aus der Adresse
  assert.match(P.vcard({ emails: ["x@example.invalid"] }), /\r\nFN:x@example\.invalid\r\n/);
});

test("PST: Termin als VEVENT – mit Uhrzeit in UTC, ganztägig als Datum mit Ende am Folgetag", () => {
  const e = P.vevent({ uid: "u1", summary: "Besprechung; Raum 2", start: new Date(Date.UTC(2026, 10, 17, 13, 0)), end: new Date(Date.UTC(2026, 10, 17, 14, 30)),
    location: "Wien, Büro", description: "a\nb" });
  const L = e.split("\r\n");
  assert.deepEqual([L[0], L.at(-2)], ["BEGIN:VEVENT", "END:VEVENT"]);
  assert.ok(L.includes("UID:u1"));
  assert.ok(L.includes("SUMMARY:Besprechung\\; Raum 2"));
  assert.ok(L.includes("DTSTART:20261117T130000Z"));
  assert.ok(L.includes("DTEND:20261117T143000Z"));
  assert.ok(L.includes("LOCATION:Wien\\, Büro"));
  assert.ok(L.includes("DESCRIPTION:a\\nb"));
  assert.ok(L.includes("TRANSP:OPAQUE"));
  // ganztägig, in Wien angelegt (Mitternacht Ortszeit = 23:00 UTC am Vortag)
  const a = P.vevent({ uid: "u2", summary: "Feiertag", allDay: true, start: new Date(Date.UTC(2026, 11, 7, 23)), end: new Date(Date.UTC(2026, 11, 8, 23)), free: true });
  assert.ok(a.includes("\r\nDTSTART;VALUE=DATE:20261208\r\nDTEND;VALUE=DATE:20261209\r\n"));
  assert.ok(a.includes("TRANSP:TRANSPARENT"));
  // ganztägig ohne Ende, Monatsende
  assert.ok(P.vevent({ uid: "u3", allDay: true, start: new Date(Date.UTC(2026, 11, 31)) }).includes("DTEND;VALUE=DATE:20270101"));
  // ohne Beginn: nichts
  assert.equal(P.vevent({ uid: "u4", summary: "x", start: null }), "");
});

test("PST: ganztägige Termine, Geburtstage und Aufgaben auch in Zeitzonen ab UTC+13 und bei UTC−12 am richtigen Tag", () => {
  const vorher = process.env.TZ;
  try {
    // Neuseeland im Sommer (UTC+13): Mitternacht am 8.12. ist 11:00 UTC am 7.12.
    process.env.TZ = "Pacific/Auckland";
    const nz = new Date(Date.UTC(2026, 11, 7, 11));
    assert.equal(P.day(nz), "20261208");
    assert.ok(P.vevent({ uid: "nz", summary: "Feiertag", allDay: true, start: nz, end: new Date(Date.UTC(2026, 11, 8, 11)) })
      .includes("\r\nDTSTART;VALUE=DATE:20261208\r\nDTEND;VALUE=DATE:20261209\r\n"));
    assert.ok(P.vcard({ emails: ["x@example.invalid"], birthday: new Date(Date.UTC(1980, 4, 3, 12)) }).includes("\r\nBDAY;VALUE=DATE:19800504\r\n"));
    assert.ok(P.vtodo({ uid: "t", summary: "x", due: nz }).includes("\r\nDUE;VALUE=DATE:20261208\r\n"));
    // Mitternacht UTC bleibt auch in Neuseeland derselbe Tag
    assert.equal(P.day(new Date(Date.UTC(2026, 11, 8))), "20261208");
    // Kiribati (UTC+14), Baker Island (UTC−12)
    process.env.TZ = "Pacific/Kiritimati";
    assert.equal(P.day(new Date(Date.UTC(2026, 11, 7, 10))), "20261208");
    process.env.TZ = "Etc/GMT+12";
    assert.equal(P.day(new Date(Date.UTC(2026, 11, 8, 12))), "20261208");
    // Wien: Mitternacht Ortszeit und Mitternacht UTC wie bisher
    process.env.TZ = "Europe/Vienna";
    assert.equal(P.day(new Date(Date.UTC(2026, 11, 7, 23))), "20261208");
    assert.equal(P.day(new Date(Date.UTC(2026, 11, 8))), "20261208");
  } finally {
    if (vorher === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = vorher;
    }
  }
});

test("PST: Zielordner heißt nie wie ein Sonderordner der Lokalen Ordner (Datei „Trash.pst“), sonst derselbe wie beim ersten Import", () => {
  const lokal = [{ names: ["Trash", "Papierkorb"], special: true }, { names: ["Unsent Messages", "Postausgang"], special: true },
    { names: ["Archiv 2025"], special: false }, { names: ["Trash (Outlook)"], special: false }];
  assert.equal(P.targetName("Trash", lokal), "Trash (Outlook)");
  assert.equal(P.targetName("trash", lokal), "trash (Outlook)");
  assert.equal(P.targetName("Papierkorb", lokal), "Papierkorb (Outlook)");
  assert.equal(P.targetName("Unsent Messages", lokal), "Unsent Messages (Outlook)");
  // ein gewöhnlicher Ordner gleichen Namens ist der eigene vom ersten Import
  assert.equal(P.targetName("Archiv 2025", lokal), "Archiv 2025");
  assert.equal(P.targetName("Archiv/2026", lokal), "Archiv-2026");
  // auch der Ausweichname ist belegt: weiterzählen
  assert.equal(P.targetName("Trash", [...lokal, { names: ["trash (outlook)"], special: true }]), "Trash (Outlook 2)");
  assert.equal(P.targetName("", []), "Outlook");
});

// Outlook-Struktur eines Serientermins ([MS-OXOCAL] 2.2.1.44.5) aus Einzelwerten; Tage als „YYYYMMDD“
const minuten = tag => (Date.UTC(+tag.slice(0, 4), +tag.slice(4, 6) - 1, +tag.slice(6, 8)) + 11644473600000) / 60000;
function serie({ freq, type, period, spec = [], endType = 0x2023, count = 10, firstDow = 1, deleted = [], modified = [], start, end = null,
  startMin, endMin, exceptions = [] }) {
  const out = [];
  const u16 = v => out.push(v & 255, (v >> 8) & 255);
  const u32 = v => { u16(v & 0xffff); u16(Math.floor(v / 0x10000) & 0xffff); };
  u16(0x3004); u16(0x3004); u16(freq); u16(type); u16(0); u32(0); u32(period); u32(0);
  spec.forEach(u32);
  u32(endType); u32(count); u32(firstDow);
  u32(deleted.length); deleted.forEach(d => u32(minuten(d)));
  u32(modified.length); modified.forEach(d => u32(minuten(d)));
  u32(minuten(start)); u32(end ? minuten(end) : 0x5ae980df);
  u32(0x3006); u32(0x3009); u32(startMin); u32(endMin);
  u16(exceptions.length);
  for (const x of exceptions) {
    u32(minuten(x.neu) + 600); u32(minuten(x.neu) + 660); u32(minuten(x.alt) + startMin);
    u16(x.betreff ? 0x11 : 0x10);
    if (x.betreff) {
      u16(x.betreff.length + 1); u16(x.betreff.length); [...x.betreff].forEach(c => out.push(c.charCodeAt(0)));
    }
    u16(2); u16(1); out.push(0x52);
  }
  u32(0); u32(0);
  return Uint8Array.from(out);
}

test("PST: Serientermine – Regel aus der Outlook-Struktur (täglich, Werktage, monatlich, n-ter Wochentag, jährlich), Ende, gelöschte Tage", () => {
  // wöchentlich Mo und Mi, 09:00–10:30, zehnmal, ein Termin gelöscht, einer verschoben (bleibt in der Serie)
  const w = P.recur(serie({ freq: 0x200b, type: 1, period: 1, spec: [0b0001010], endType: 0x2022, count: 10, start: "20261102",
    startMin: 540, endMin: 630, deleted: ["20261109", "20261111"], modified: ["20261112"], exceptions: [{ alt: "20261111", neu: "20261112", betreff: "Neu" }] }));
  assert.deepEqual(n(w), { rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE;WKST=MO", day: "20261102", startMin: 540, endMin: 630, count: 10, until: "", exdays: ["20261109"] });
  // täglich alle 2 Tage bis zu einem Datum
  const d = P.recur(serie({ freq: 0x200a, type: 0, period: 2880, endType: 0x2021, start: "20261201", end: "20261231", startMin: 480, endMin: 510 }));
  assert.equal(d.rule, "FREQ=DAILY;INTERVAL=2");
  assert.equal(d.until, "20261231");
  // monatlich am 15., jeden 2. Monat; letzter Tag des Monats; letzter Freitag
  assert.equal(P.recur(serie({ freq: 0x200c, type: 2, period: 2, spec: [15], start: "20260115", startMin: 0, endMin: 60 })).rule, "FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=15");
  assert.equal(P.recur(serie({ freq: 0x200c, type: 4, period: 1, spec: [31], start: "20260131", startMin: 0, endMin: 60 })).rule, "FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=-1");
  assert.equal(P.recur(serie({ freq: 0x200c, type: 3, period: 1, spec: [0b0100000, 5], start: "20260130", startMin: 0, endMin: 60 })).rule,
    "FREQ=MONTHLY;INTERVAL=1;BYDAY=FR;BYSETPOS=-1");
  // jährlich (Geburtstag im Kalender, ganztägig): Monat aus dem ersten Tag
  const y = P.recur(serie({ freq: 0x200d, type: 2, period: 12, spec: [3], start: "19800503", startMin: 0, endMin: 1440 }));
  assert.equal(y.rule, "FREQ=YEARLY;INTERVAL=1;BYMONTH=5;BYMONTHDAY=3");
  // nicht abbildbar oder kaputt: kein Serientermin
  assert.equal(P.recur(serie({ freq: 0x200c, type: 0x0b, period: 1, spec: [1, 1], start: "20260101", startMin: 0, endMin: 60 })), null);
  assert.equal(P.recur(Uint8Array.from([4, 48, 4, 48, 11, 32])), null);
  assert.equal(P.recur(null), null);
  // ohne lesbare Einzeltermine: geänderte Tage aus der Liste bleiben in der Serie
  const b = serie({ freq: 0x200b, type: 1, period: 1, spec: [2], start: "20261102", startMin: 540, endMin: 600, deleted: ["20261109"], modified: ["20261109"] });
  assert.deepEqual(n(P.recur(b.slice(0, b.length - 10)).exdays), []);
});

test("PST: Serie mit mehreren geänderten Terminen (Betreff, Ort) – kein geänderter Termin bleibt als gelöscht stehen", () => {
  // Wochenbesprechung Mo und Mi, drei Termine auf den Folgetag verschoben (einer mit anderem Betreff), ein Tag wirklich gelöscht;
  // die Liste der geänderten Termine nennt die neuen Tage, die gelöschten Tage die ursprünglichen
  const s = P.recur(serie({ freq: 0x200b, type: 1, period: 1, spec: [0b0001010], endType: 0x2022, count: 10, start: "20261102", startMin: 540, endMin: 630,
    deleted: ["20261104", "20261109", "20261111", "20261116"], modified: ["20261105", "20261112", "20261117"],
    exceptions: [{ alt: "20261104", neu: "20261105", betreff: "Raum 2" }, { alt: "20261111", neu: "20261112" }, { alt: "20261116", neu: "20261117", betreff: "Anderer Raum" }] }));
  assert.deepEqual(n(s.exdays), ["20261109"]);
});

test("PST: Serientermin als VEVENT – Ortszeit mit Zone, UNTIL in UTC, EXDATE; ganztägig als Datum", () => {
  const recur = { rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO", day: "20261026", startMin: 540, endMin: 630, count: 0, until: "20261130", exdays: ["20261109"] };
  const L = P.vevent({ uid: "s1", summary: "Jour fixe", start: new Date(Date.UTC(2026, 9, 26, 8)), recur, tzid: "Europe/Vienna" }).split("\r\n");
  assert.ok(L.includes("DTSTART;TZID=Europe/Vienna:20261026T090000"));
  assert.ok(L.includes("DTEND;TZID=Europe/Vienna:20261026T103000"));
  // 30.11. 09:00 Wien (Winterzeit) = 08:00 UTC
  assert.ok(L.includes("RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;UNTIL=20261130T080000Z"));
  assert.ok(L.includes("EXDATE;TZID=Europe/Vienna:20261109T090000"));
  // Sommerzeit: 09:00 Wien = 07:00 UTC
  assert.equal(P.utc(P.wallUtc("20260706", 540, "Europe/Vienna")), "20260706T070000Z");
  // ganztägig jährlich, ohne Ende
  const g = P.vevent({ uid: "s2", summary: "Geburtstag", allDay: true, start: null,
    recur: { rule: "FREQ=YEARLY;INTERVAL=1;BYMONTH=5;BYMONTHDAY=3", day: "19800503", startMin: 0, endMin: 1440, count: 0, until: "", exdays: [] } });
  assert.ok(g.includes("\r\nDTSTART;VALUE=DATE:19800503\r\nDTEND;VALUE=DATE:19800504\r\nRRULE:FREQ=YEARLY;INTERVAL=1;BYMONTH=5;BYMONTHDAY=3\r\n"));
  // mit Anzahl, ohne Zone: Ortszeit ohne Zone
  const c = P.vevent({ uid: "s3", summary: "x", recur: { ...recur, until: "", count: 4 } });
  assert.ok(c.includes("\r\nDTSTART:20261026T090000\r\n") && c.includes(";COUNT=4\r\n"));
});

test("PST: Aufgabe als VTODO mit Beginn, Fälligkeit, erledigt und Fortschritt", () => {
  const t = P.vtodo({ uid: "t1", summary: "Steuer", start: new Date(Date.UTC(2026, 10, 1)), due: new Date(Date.UTC(2026, 10, 30)), percent: 0.5 });
  assert.ok(t.startsWith("BEGIN:VTODO\r\nUID:t1\r\nSUMMARY:Steuer\r\n"));
  assert.ok(t.includes("\r\nDTSTART;VALUE=DATE:20261101\r\nDUE;VALUE=DATE:20261130\r\n"));
  assert.ok(t.includes("\r\nPERCENT-COMPLETE:50\r\n"));
  const d = P.vtodo({ uid: "t2", summary: "Erledigt", done: true, completed: new Date(Date.UTC(2026, 9, 2, 8)) });
  assert.ok(d.includes("\r\nSTATUS:COMPLETED\r\nPERCENT-COMPLETE:100\r\nCOMPLETED:20261002T080000Z\r\n"));
});

test("PST: Kontakte, Termine und Aufgaben aus Bibliotheksobjekten, Verteilerlisten und Antworten bleiben weg", () => {
  const c = P.contactOf({ messageClass: "IPM.Contact", descriptorNodeId: 42, displayName: "Dora Müller", givenName: "Dora", surname: "Müller",
    email1EmailAddress: "dora@example.invalid", email2EmailAddress: "/O=EX", companyName: "Halo", businessTelephoneNumber: "+43 1",
    mobileTelephoneNumber: "", workAddressCity: "Wien", birthday: null }, "Archiv");
  assert.equal(c.display, "Dora Müller");
  assert.deepEqual(n(c.emails), ["dora@example.invalid"]);
  assert.deepEqual(n(c.phones), [["work", "+43 1"]]);
  assert.equal(c.adr.work.city, "Wien");
  assert.match(c.uid, /^[0-9a-f-]{36}$/);
  assert.equal(c.uid, P.contactOf({ messageClass: "IPM.Contact", descriptorNodeId: 42, displayName: "Dora Müller" }, "Archiv").uid);
  assert.equal(P.contactOf({ messageClass: "IPM.DistList" }, "Archiv"), null);
  const start = new Date(Date.UTC(2026, 10, 17, 9));
  const e = P.eventOf({ messageClass: "IPM.Appointment", descriptorNodeId: 7, subject: "Termin", startTime: start, endTime: start, subType: false, busyStatus: 0 }, "Archiv");
  assert.equal(e.summary, "Termin");
  assert.equal(e.free, true);
  assert.equal(P.eventOf({ messageClass: "IPM.Schedule.Meeting.Resp.Pos" }, "Archiv"), null);
  const t = P.taskOf({ messageClass: "IPM.Task", descriptorNodeId: 8, subject: "Aufgabe", isTaskComplete: true, percentComplete: 1 }, "Archiv");
  assert.equal(t.task, true);
  assert.equal(t.done, true);
  assert.deepEqual(n(P.counts({ mail: [{ count: 2 }, { count: 3 }], contacts: [{ count: 4 }], calendar: [] })), { mail: 5, contacts: 4, calendar: 0 });
});

test("PST: Korrekturen an der gebündelten Bibliothek sind drin (tools/pst-bundle/fix.py)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../../extension/vendor/pst/pst-extractor.js", import.meta.url), "utf8");
  // 1. kein endloses Lesen ohne Daten
  assert.ok(src.includes("if (numRead === -1 || numRead === 0) {"));
  // 2. Tabellenkopf über den Verweis (TCINFO.hidRowIndex) statt fest an HID 0x20 – PST aus Microsoft 365
  assert.ok(src.includes("BTHHEADER über den Verweis suchen"));
  assert.ok(!src.includes("const headerNodeInfo = this.getNodeInfo(32);"));
  // 3. angehängte Nachricht wird auch ohne eigenen Knoten geliefert
  assert.ok(src.includes("angehängte Nachricht auch ohne eigenen Knoten liefern"));
  assert.ok(!src.includes("if (this.localDescriptorItems && this.descriptorIndexNode) {"));
});

test("PST: zweite Datei nach „Zurück“ bleibt lesbar, wenn die erste geschlossen wird", () => {
  const { PstFs, PstImport } = lade();
  const offen = new Set();
  PstFs.openSync = () => {
    const fd = PstFs.next++;
    PstFs.files.set(fd, {});
    offen.add(fd);
    return fd;
  };
  PstFs.closeSync = fd => {
    PstFs.files.delete(fd);
    offen.delete(fd);
  };
  // Attrappe der Bibliothek: öffnet beim Anlegen genau eine Datei
  PstImport.lib = { PSTFile: class { constructor() { this.fd = PstFs.openSync(); } close() {} } };
  const a = PstImport.openFile("/a.pst");
  const b = PstImport.openFile("/b.pst");
  a.close();
  assert.ok(offen.has(b.pst.fd), "die zweite Datei wurde mit der ersten geschlossen");
  assert.ok(!offen.has(a.pst.fd));
  b.close();
  assert.equal(offen.size, 0);
  // scheitert die Bibliothek beim Öffnen, bleibt nichts offen, die andere Datei schon
  const c = PstImport.openFile("/c.pst");
  PstImport.lib = { PSTFile: class { constructor() { PstFs.openSync(); throw new Error("kaputt"); } } };
  assert.throws(() => PstImport.openFile("/d.pst"));
  assert.deepEqual([...offen], [c.pst.fd]);
});

test("PST: bricht das Lesen mitten im Ordner ab, gilt der Ordner als nicht vollständig", () => {
  const { PstImport } = lade();
  // Attrappe eines Ordners, dessen getNextChild nach zwei Elementen wirft
  let i = 0;
  const ordner = { contentCount: 5, moveChildCursorTo() {}, getNextChild() {
    if (i >= 2) {
      throw new Error("Baum beschädigt");
    }
    return { n: i++ };
  } };
  const erg = [...PstImport.items(ordner, x => x)];
  assert.deepEqual(n(erg), [{ n: 0 }, { n: 1 }, { error: true }]);
  // ohne Fehler endet der Ordner still
  i = 0;
  const heil = { contentCount: 2, moveChildCursorTo() {}, getNextChild: () => (i < 2 ? { n: i++ } : null) };
  assert.deepEqual(n([...PstImport.items(heil, x => x)]), [{ n: 0 }, { n: 1 }]);
});

// Attrappen der Bibliothek: Mail mit Anhängen, Anhang mit Datenstrom
const strom = bytes => ({ length: bytes.length, read(ziel) { ziel.set(bytes); return bytes.length; } });
const anhang = (name, bytes, extra = {}) => ({ longFilename: name, attachMethod: 1, mimeTag: "text/plain", filesize: bytes.length, fileInputStream: strom(bytes), ...extra });
const pstMail = (extra = {}, anhaenge = []) => ({ subject: "Probe", internetMessageId: "<p@example.invalid>", numberOfAttachments: anhaenge.length,
  getAttachment(i) {
    if (anhaenge[i] instanceof Error) {
      throw anhaenge[i];
    }
    return anhaenge[i];
  }, ...extra });
const innen = mail => ({ longFilename: "Innen", attachMethod: 5, embeddedPSTMessage: mail });

test("PST: ein nicht lesbarer Anhang zählt als verloren, die Mail und die übrigen Anhänge bleiben", () => {
  const d = P.mailOf(pstMail({}, [anhang("a.txt", [1, 2]), new Error("kaputt"), anhang("b.txt", [3]),
    { longFilename: "c.txt", attachMethod: 1, get fileInputStream() { throw new Error("Block fehlt"); } }]), "Archiv");
  assert.equal(d.lost, 2);
  assert.deepEqual(n(d.attachments.map(a => [a.name, [...a.data]])), [["a.txt", [1, 2]], ["b.txt", [3]]]);
  assert.equal(P.mailOf(pstMail({}, [anhang("a.txt", [1])]), "Archiv").lost, 0);
});

test("PST: nicht lesbare Anhangsliste (die Bibliothek meldet 0 Anhänge) zählt als ein verlorener Anhang", () => {
  assert.equal(P.mailOf(pstMail({ processAttachments() { throw new Error("Tabelle kaputt"); } }), "Archiv").lost, 1);
  assert.equal(P.mailOf(pstMail({ processAttachments() {} }), "Archiv").lost, 0);
});

test("PST: eingebettete Mail – leer oder zu tief zählt als verloren, Verluste innen zählen oben mit", () => {
  const leer = P.mailOf(pstMail({}, [innen(null)]), "Archiv");
  assert.equal(leer.lost, 1);
  assert.equal(leer.attachments.length, 0);
  // drei Ebenen bleiben, die vierte fehlt
  let m = pstMail({ subject: "Ebene 4" });
  for (const ebene of [3, 2, 1, 0]) {
    m = pstMail({ subject: `Ebene ${ebene}` }, [innen(m)]);
  }
  const tief = P.mailOf(m, "Archiv");
  assert.equal(tief.lost, 1);
  assert.equal(tief.attachments[0].message.attachments[0].message.attachments[0].message.subject, "Ebene 3");
  assert.ok(!P.mime(tief).includes("Ebene 4"));
  // ein Anhang in der eingebetteten Mail und einer außen
  const beide = P.mailOf(pstMail({}, [innen(pstMail({}, [new Error("innen"), anhang("ok.txt", [1])])), new Error("außen")]), "Archiv");
  assert.equal(beide.lost, 2);
  assert.equal(beide.attachments.length, 1);
  assert.equal(beide.attachments[0].message.attachments.length, 1);
});

test("PST: angehängter Kontakt, Termin und Aufgabe kommen als vCard bzw. iCalendar, Name ohne .msg", () => {
  const start = new Date(Date.UTC(2026, 10, 17, 9));
  const als = (name, mail) => ({ longFilename: name, attachMethod: 5, embeddedPSTMessage: mail });
  const d = P.mailOf(pstMail({}, [
    als("Dora.msg", { messageClass: "IPM.Contact", displayName: "Dora Müller", email1EmailAddress: "dora@example.invalid" }),
    als("Treffen", { messageClass: "IPM.Appointment", subject: "Treffen", startTime: start, endTime: start }),
    als("Tun", { messageClass: "IPM.Task", subject: "Tun" }),
    als("Alt.msg", pstMail({ subject: "Alt" })),
    als("Ohne Beginn", { messageClass: "IPM.Appointment", subject: "Ohne Beginn" }),
  ]), "Archiv");
  assert.equal(d.lost, 0);
  assert.deepEqual(n(d.attachments.map(a => [a.name, a.type || "mail"])),
    [["Dora.vcf", "text/vcard"], ["Treffen.ics", "text/calendar"], ["Tun.ics", "text/calendar"], ["Alt.eml", "mail"], ["Ohne Beginn.eml", "mail"]]);
  const mail = P.mime(d);
  assert.match(teil(mail, "text/vcard").daten.toString("utf8"), /^BEGIN:VCARD\r\n[^]*FN:Dora Müller\r\n[^]*END:VCARD\r\n$/);
  assert.match(teil(mail, "text/calendar").daten.toString("utf8"), /^BEGIN:VCALENDAR\r\n[^]*BEGIN:VEVENT\r\n[^]*SUMMARY:Treffen\r\n[^]*END:VCALENDAR\r\n$/);
});

test("PST: echte Bibliothek liefert die angehängte Nachricht (künstliche Bytes, keine Datei)", async () => {
  const { readFileSync } = await import("node:fs");
  const vm = await import("node:vm");
  let src = readFileSync(new URL("../../extension/vendor/pst/pst-extractor.js", import.meta.url), "utf8");
  // nur für die Prüfung: den Buffer der Bibliothek herausreichen (sie prüft „instanceof“ gegen ihren eigenen)
  const marke = "  return __toCommonJS(entry_exports);";
  assert.equal(src.split(marke).length, 2, "Ende des Bündels nicht gefunden");
  src = src.replace(marke, `  globalThis.__pstBuffer = import_buffer.Buffer;\n${marke}`);
  const ctx = vm.createContext({ console, TextDecoder, TextEncoder, setTimeout, clearTimeout });
  vm.runInContext(src, ctx);
  const lib = ctx.HaloPST, B = ctx.__pstBuffer;
  const le = (v, len) => Array.from({ length: len }, (_, i) => (v >>> (8 * i)) & 255);
  const u16 = t => [...t].flatMap(ch => le(ch.charCodeAt(0), 2));
  // Speicherblöcke der Tabelle: Kopf des Baums (HID 0x20), zwei Einträge (0x40), Klasse (0x60), Betreff (0x80)
  const teile = [
    [0xb5, 2, 6, 0, ...le(0x40, 4)],
    [...le(0x001a, 2), ...le(0x001f, 2), ...le(0x60, 4), ...le(0x0037, 2), ...le(0x001f, 2), ...le(0x80, 4)],
    u16("IPM.Note"),
    u16("Innen"),
  ];
  const grenzen = [12];
  for (const t of teile) {
    grenzen.push(grenzen.at(-1) + t.length);
  }
  // Kopf (12 Bytes: Ort der Blockliste, 0xEC, 0xBC = Eigenschaftstabelle, Wurzel HID 0x20, 4 Füllbytes), Blöcke, Blockliste
  const bytes = [...le(grenzen.at(-1), 2), 0xec, 0xbc, ...le(0x20, 4), 0, 0, 0, 0, ...teile.flat(),
    ...le(teile.length, 2), 0, 0, ...grenzen.flatMap(g => le(g, 2))];
  const echterAnhang = () => new lib.PSTAttachment({ encryptionType: 0 }, { getItems: () => new Map([
    [0x3705, { entryValueReference: 5 }],
    [0x3701, { entryValueType: 0x0102, isExternalValueReference: false, data: B.from(bytes) }],
  ]) }, new Map());
  const innere = echterAnhang().embeddedPSTMessage;
  assert.ok(innere, "angehängte Nachricht fehlt (Korrektur 3 aus fix.py nicht im Bündel?)");
  assert.equal(innere.messageClass, "IPM.Note");
  assert.equal(innere.subject, "Innen");
  assert.equal(innere.numberOfAttachments, 0);
  // durch halo hindurch: Mail mit diesem Anhang
  const d = P.mailOf(pstMail({}, [echterAnhang()]), "Archiv");
  assert.equal(d.lost, 0);
  assert.equal(d.attachments[0].name, "attachment.eml");
  assert.equal(d.attachments[0].message.subject, "Innen");
  assert.match(P.mime(d), /Content-Type: message\/rfc822\r\n[^]*Subject: Innen\r\n/);
});

test("PST: ohne Datenstrom kein Anhang mit 0 Byte, ein wirklich leerer Anhang bleibt", () => {
  const d = P.mailOf(pstMail({}, [
    // Verweis auf fehlende Daten: die Bibliothek liefert null, filesize wirft
    { longFilename: "weg.pdf", attachMethod: 1, fileInputStream: null, get filesize() { throw new Error("missing attachment descriptor item"); } },
    anhang("weg2.pdf", [], { filesize: 500 }),
    { longFilename: "Verweis.docx", attachMethod: 4, fileInputStream: null, filesize: 0 },
    anhang("leer.txt", []),
    { longFilename: "leer2.txt", attachMethod: 1, fileInputStream: null, filesize: 0 },
  ]), "Archiv");
  assert.equal(d.lost, 3);
  assert.deepEqual(n(d.attachments.map(a => [a.name, a.data.length])), [["leer.txt", 0], ["leer2.txt", 0]]);
  assert.match(P.mime(d), /filename="leer\.txt"/);
});

test("PST: nicht lesbare Unterordner zählen (broken), der Rest des Baums bleibt; source() reicht die Zahl weiter", () => {
  const o = (name, subs = [], extra = {}) => ({ displayName: name, contentCount: 1, containerClass: "IPF.Note", hasSubfolders: !!subs.length, getSubFolders: () => subs, ...extra });
  const kaputt = { hasSubfolders: true, getSubFolders() { throw new Error("Tabelle kaputt"); } };
  const wurzel = (...subs) => ({ getRootFolder: () => o("", subs) });
  const root = P.scan(wurzel(o("Eingang"), o("Projekte", [], kaputt), o("Alt", [o("2025", [], kaputt)])));
  assert.equal(root.broken, 2);
  assert.deepEqual(n(root.children.map(c => [c.name, c.children.map(x => x.name)])), [["Eingang", []], ["Projekte", []], ["Alt", ["2025"]]]);
  // die Liste ist da, aber ein Ordner darin nicht lesbar: alle drei fehlen
  const drei = wurzel(o("Eingang"), o("Projekte", [], { ...kaputt, subfoldersTable: { rowCount: 3 } }));
  assert.equal(P.scan(drei).broken, 3);
  assert.equal(P.source(drei, "Archiv").broken, 3);
  assert.equal(P.source(wurzel(o("Eingang")), "Archiv").broken, 0);
  // gar nichts lesbar: weiter ein Fehler
  assert.throws(() => P.scan({ getRootFolder: () => o("", [], kaputt) }));
});

test("PST: Bcc bleibt in der Kopie, auch in eingebetteten Mails, und steht nie doppelt", () => {
  const an = (...liste) => ({ numberOfRecipients: liste.length, getRecipient: i => ({ recipientType: liste[i][0], displayName: liste[i][1], smtpAddress: `${liste[i][1].toLowerCase()}@example.invalid` }) });
  const alle = an([1, "Anna"], [2, "Carl"], [3, "Berta"], [3, "Bodo"], [0, "Absender"]);
  const kopf = mail => mail.split("\r\n\r\n")[0];
  // gesendete Mail: kein Originalkopf, Empfänger nur aus der Tabelle
  const d = P.mailOf(pstMail(alle), "Archiv");
  assert.deepEqual(n([d.to, d.cc, d.bcc].map(l => l.map(x => x.name))), [["Anna"], ["Carl"], ["Berta", "Bodo"]]);
  assert.match(kopf(P.mime(d)), /\r\nCc: Carl <carl@example\.invalid>\r\nBcc: Berta <berta@example\.invalid>,\r\n Bodo <bodo@example\.invalid>\r\nSubject: /);
  assert.ok(!P.mime(d).includes("Absender"));
  // Bcc im Originalkopf geht vor, eine Zeile
  const mitKopf = kopf(P.mime(P.mailOf(pstMail({ ...alle, transportMessageHeaders: "To: anna@example.invalid\r\nBCC: orig@example.invalid\r\n\r\n" }), "Archiv")));
  assert.deepEqual(mitKopf.match(/^bcc:.*$/gim), ["BCC: orig@example.invalid"]);
  // Originalkopf ohne Bcc: aus der Tabelle, eine Zeile
  const ohne = kopf(P.mime(P.mailOf(pstMail({ ...alle, transportMessageHeaders: "To: anna@example.invalid\r\n\r\n" }), "Archiv")));
  assert.equal(ohne.match(/^bcc:/gim).length, 1);
  assert.equal(ohne.match(/^to:/gim).length, 1);
  // eingebettet
  const aussen = P.mime(P.mailOf(pstMail({}, [innen(pstMail(alle))]), "Archiv"));
  assert.ok(!/^bcc:/im.test(kopf(aussen)));
  assert.equal(aussen.match(/^Bcc: Berta/gm).length, 1);
  // ohne Bcc keine Zeile
  assert.ok(!/^bcc:/im.test(P.mime(P.mailOf(pstMail(an([1, "Anna"])), "Archiv"))));
});

test("PST: Text nur als RTF – reiner Text mit Umlauten, Absätzen und Unicode; Tabellen und versteckte Gruppen fallen weg", () => {
  const rtf = "{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fswiss Arial;}}{\\colortbl;\\red0\\green0\\blue0;}" +
    "{\\*\\generator Riched20;}\\pard\\f0\\fs20 Gr\\'fc\\'dfe aus \\{Wien\\}\\par Zeile 2\\tab Ende \\u8364?\\par}";
  const erwartet = "Grüße aus {Wien}\nZeile 2\tEnde €";
  assert.equal(P.rtfText(rtf), erwartet);
  assert.equal(P.rtfText(""), "");
  assert.equal(P.rtfText(undefined), "");
  assert.equal(P.rtfText("kein rtf"), "");
  assert.equal(P.rtfText("{\\rtf1 {\\pict\\bin5 }}}}}offen"), "");
  // nur Gerüst (Mail ohne Text): leer
  assert.equal(P.rtfText("{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}\\pard\\par}"), "");
  // Feldanweisungen (Verweise) erscheinen nicht im Text
  assert.equal(P.rtfText("{\\rtf1\\ansi {\\field{\\fldinst HYPERLINK \"http://x.invalid\"}{\\fldrslt Seite}} Ende}"), "Seite Ende");
  const mail = P.mailOf(pstMail({ body: "", bodyHTML: "", bodyRTF: rtf }), "Archiv");
  assert.equal(mail.text, erwartet);
  // mit HTML bleibt der reine Text, wie er ist (das RTF wird nicht gelesen); mit reinem Text ebenso
  assert.equal(P.mailOf(pstMail({ body: "", bodyHTML: "<p>x</p>", bodyRTF: rtf }), "Archiv").text, "");
  const werfend = extra => Object.defineProperty(pstMail(extra), "bodyRTF", { get() { throw new Error("nicht lesen"); } });
  assert.equal(P.mailOf(werfend({ body: "da" }), "Archiv").text, "da");
  assert.equal(P.mailOf(werfend({ body: "", bodyHTML: "<p>x</p>" }), "Archiv").text, "");
  // nicht entpackbares RTF: leer wie bisher, kein Fehler
  assert.equal(P.mailOf(werfend({ body: "" }), "Archiv").text, "");
  assert.equal(P.eventOf({ messageClass: "IPM.Appointment", subject: "T", body: "", bodyRTF: rtf }, "Archiv").description, erwartet);
  assert.equal(P.taskOf({ messageClass: "IPM.Task", subject: "T", body: "", bodyRTF: rtf }, "Archiv").description, erwartet);
  assert.equal(P.contactOf({ messageClass: "IPM.Contact", displayName: "A", body: "", bodyRTF: rtf }, "Archiv").note, erwartet);
});

test("PST: RTF – Zeichen 0x80 bis 0x9F wie Windows-1252 (Anführungszeichen, Striche, Euro), auch ohne passenden Zeichensatz", () => {
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg1252 \\'93Hallo\\'94 \\'96 5 \\'80}"), "“Hallo” – 5 €");
  // unbekannter Zeichensatz: der Ersatzweg von Hand greift
  assert.equal(P.rtfText("{\\rtf1\\ansi\\ansicpg99999 \\'93Hallo\\'94 \\'96 5 \\'80 Gr\\'fc\\'dfe}"), "“Hallo” – 5 € Grüße");
  // Sonderzeichen als Wort
  assert.equal(P.rtfText("{\\rtf1\\ansi \\ldblquote A\\rdblquote \\emdash \\endash \\bullet }"), "“A”—–•");
});

test("PST: Kalendertag – schon Minuten oder Sekunden nach Mitternacht zählt der Zuschlag; Folgetag über Monat und Jahr", () => {
  // Rechner egal welcher Zone: Mittag bis kurz vor Mitternacht UTC ergibt mit 12 Stunden Zuschlag den Folgetag
  const vorher = process.env.TZ;
  process.env.TZ = "Etc/UTC";
  try {
    assert.equal(P.day(new Date(Date.UTC(2026, 11, 7))), "20261207");
    assert.equal(P.day(new Date(Date.UTC(2026, 11, 7, 11, 59))), "20261207");
    assert.equal(P.day(new Date(Date.UTC(2026, 11, 7, 12))), "20261208");
    assert.equal(P.day(new Date(Date.UTC(2026, 11, 7, 12, 0, 0))), "20261208");
  } finally {
    vorher === undefined ? delete process.env.TZ : (process.env.TZ = vorher);
  }
  assert.equal(P.nextDay("20261231"), "20270101");
  assert.equal(P.nextDay("20270228"), "20270301");
  assert.equal(P.nextDay("20280228"), "20280229");
});

test("PST: ganztägiger Termin mit Ende vor oder am Beginn dauert einen Tag, mit Uhrzeit endet er nie vor dem Beginn", () => {
  const start = new Date(2026, 11, 8);
  for (const end of [start, new Date(2026, 11, 5), null]) {
    assert.ok(P.vevent({ uid: "a", allDay: true, start, end }).includes("\r\nDTSTART;VALUE=DATE:20261208\r\nDTEND;VALUE=DATE:20261209\r\n"), String(end));
  }
  assert.ok(P.vevent({ uid: "a", allDay: true, start, end: new Date(2026, 11, 11) }).includes("DTEND;VALUE=DATE:20261211\r\n"));
  const um = new Date(Date.UTC(2026, 11, 8, 9));
  assert.ok(P.vevent({ uid: "b", start: um, end: new Date(Date.UTC(2026, 11, 8, 8)) }).includes("DTEND:20261208T090000Z\r\n"));
});

test("PST: ganztägige Serie über mehrere Tage mit Ende und gelöschten Tagen", () => {
  const e = P.vevent({ uid: "s", allDay: true, start: null,
    recur: { rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO", day: "20261228", startMin: 0, endMin: 4320, count: 0, until: "20270201", exdays: ["20270104", "20270111"] } });
  assert.ok(e.includes("\r\nDTSTART;VALUE=DATE:20261228\r\nDTEND;VALUE=DATE:20261231\r\nRRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;UNTIL=20270201\r\n"));
  assert.ok(e.includes("\r\nEXDATE;VALUE=DATE:20270104,20270111\r\n"));
});

test("PST: Aufgabe – Fälligkeit vor dem Beginn fällt weg, am selben Tag bleibt sie; Fortschritt nur zwischen 0 und 1", () => {
  const tag = d => new Date(2026, 10, d);
  assert.ok(!P.vtodo({ uid: "t", start: tag(10), due: tag(9) }).includes("DUE"));
  assert.ok(P.vtodo({ uid: "t", start: tag(10), due: tag(10) }).includes("\r\nDUE;VALUE=DATE:20261110\r\n"));
  for (const percent of [0, 1]) {
    assert.ok(!P.vtodo({ uid: "t", percent }).includes("PERCENT-COMPLETE"), String(percent));
  }
  assert.ok(!P.vtodo({ uid: "t", done: true }).includes("COMPLETED:"));
});

test("PST: Serienregeln an den Grenzen – Monatstag 1 bis 31, n-ter Wochentag 1 bis 5, Jahresregel aus Monaten, Wochenbeginn", () => {
  const regel = o => P.recur(serie({ freq: 0x200c, type: 2, period: 1, start: "20260101", startMin: 0, endMin: 60, ...o }))?.rule ?? null;
  assert.equal(regel({ spec: [1] }), "FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=1");
  assert.equal(regel({ spec: [31] }), "FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=31");
  assert.equal(regel({ spec: [32] }), null);
  assert.equal(regel({ spec: [0] }), null);
  const nter = nth => regel({ type: 3, spec: [2, nth] });
  assert.equal(nter(1), "FREQ=MONTHLY;INTERVAL=1;BYDAY=MO;BYSETPOS=1");
  assert.equal(nter(4), "FREQ=MONTHLY;INTERVAL=1;BYDAY=MO;BYSETPOS=4");
  assert.equal(nter(0), null);
  assert.equal(nter(6), null);
  assert.equal(regel({ type: 3, spec: [0, 1] }), null);
  assert.equal(regel({ period: 24, spec: [3], start: "20260503" }), "FREQ=YEARLY;INTERVAL=2;BYMONTH=5;BYMONTHDAY=3");
  const woche = firstDow => P.recur(serie({ freq: 0x200b, type: 1, period: 1, spec: [2], firstDow, start: "20261102", startMin: 0, endMin: 60 })).rule;
  assert.equal(woche(0), "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;WKST=SU");
  assert.equal(woche(7), "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO");
});

test("PST: Serie – krumme Tagesperiode, Ende vor Beginn oder Beginn nach Mitternacht ergibt keine Serie; Anzahl nur bei „nach n Terminen“", () => {
  const taeglich = o => P.recur(serie({ freq: 0x200a, type: 0, period: 1440, start: "20261201", startMin: 480, endMin: 510, ...o }));
  assert.equal(taeglich({ period: 1000 }), null);
  assert.equal(taeglich({ period: 0 }), null);
  assert.equal(taeglich({ endMin: 479 }), null);
  assert.equal(taeglich({ startMin: 1441, endMin: 1500 }), null);
  assert.notEqual(taeglich({ startMin: 1440, endMin: 1440 }), null);
  assert.equal(taeglich({ endType: 0x2023, count: 10 }).count, 0);
  assert.equal(taeglich({ endType: 0x2022, count: 1 }).count, 1);
});

// Text der =?UTF-8?B?…?=-Wörter eines Kopfwerts
const entschluesselt = w => w.split("\r\n ").map(x => Buffer.from(x.slice(10, -2), "base64").toString("utf8"));

test("PST: lange Kopfzeile mit Umlauten in Wörter zu höchstens 45 Bytes, kein Zeichen zerteilt", () => {
  const genau = "ä" + "x".repeat(43);
  assert.deepEqual(entschluesselt(P.word(genau)), [genau]);
  const eins = genau + "y";
  assert.deepEqual(entschluesselt(P.word(eins)), [genau, "y"]);
  const lang = "Grüße ".repeat(30).trim();
  const teile = entschluesselt(P.word(lang));
  assert.ok(teile.every(t => Buffer.byteLength(t) <= 45), JSON.stringify(teile));
  assert.equal(teile.join(""), lang);
  assert.equal(P.word("Re: a\r\n\r\nb"), "Re: a b");
});

test("PST: Original-Kopf endet an der ersten Leerzeile, führende Leerzeilen zählen nicht, Fortsetzungen bleiben", () => {
  assert.deepEqual(n(P.headers("\r\n\r\nSubject: a\r\n\tb\r\n c\r\nMüll\r\nTo:x\r\n\r\nFrom: nach dem Kopf")),
    [["Subject", "a\r\n\tb\r\n c"], ["To", "x"]]);
  assert.deepEqual(n(P.headers(" lose Fortsetzung\nA: 1")), [["A", "1"]]);
  assert.deepEqual(n(P.headers(undefined)), []);
});

test("PST: Zeitpunkt im Mailkopf in UTC; kein oder ungültiges Datum ergibt nichts", () => {
  assert.equal(P.rfcDate(new Date(Date.UTC(2027, 0, 3, 4, 5, 6))), "Sun, 3 Jan 2027 04:05:06 +0000");
  assert.equal(P.rfcDate(new Date(Date.UTC(2026, 0, 2, 3, 4, 5))), "Fri, 2 Jan 2026 03:04:05 +0000");
  for (const d of [null, undefined, new Date(NaN), "2027-01-03", "2026-01-02"]) {
    assert.equal(P.rfcDate(d), "");
  }
});

test("PST: Bytes als Zeichenfolge, auch über die Stückgrenze von 32 KiB", () => {
  const bytes = Uint8Array.from({ length: 0x8000 * 2 + 3 }, (_, i) => i % 251);
  const s = P.bin(bytes);
  assert.equal(s.length, bytes.length);
  assert.ok([0, 0x7fff, 0x8000, 0x10000, bytes.length - 1].every(i => s.charCodeAt(i) === bytes[i]));
  assert.equal(P.bin(Array.from(bytes)), s);
  assert.equal(P.bin("abc"), "abc");
  assert.equal(P.bin(null), "");
});

test("PST: RTF – nach \\u so viele Ersatzzeichen weg wie \\uc sagt (sonst eines), negative Zahl, htmlrtf0 schaltet wieder ein", () => {
  const r = s => P.rtfText(`{\\rtf1\\ansi ${s}}`);
  assert.equal(r("\\u228 ?x"), "äx");
  assert.equal(r("\\uc2 \\u228 ??x"), "äx");
  assert.equal(r("\\uc0 \\u228 x"), "äx");
  assert.equal(r("\\uc2 \\u228 \\'3f\\'3fx"), "äx");
  assert.equal(r("\\u-10179 ?\\u-8704 ?"), "\ud83d\ude00");
  assert.equal(r("\\u32767 ?\\u0 ?"), "\u7fff\u0000");
  assert.equal(r("a \\htmlrtf weg\\htmlrtf0 b"), "a b");
  assert.equal(r("a{\\*\\x weg} b{\\uc0 }\\u228 ?y"), "a b\u00e4y");
  assert.equal(r("1\\~2\\{\\}\\\\"), "1 2{}\\");
  assert.equal(r("x\\\nzeile"), "x\nzeile");
  assert.equal(r("eins}}zwei"), "einszwei");
});

test("PST: vCard – Organisation mit und ohne Abteilung, leere Telefonnummern und Anschriften fallen weg, FN hat einen Ersatz", () => {
  const zeilen = c => P.vcard(c).split("\r\n");
  assert.ok(zeilen({ org: "Firma" }).includes("ORG:Firma"));
  assert.ok(zeilen({ org: "Firma", dept: "IT" }).includes("ORG:Firma;IT"));
  assert.ok(zeilen({ dept: "IT" }).includes("ORG:;IT"));
  assert.ok(zeilen({ org: "Firma" }).includes("FN:Firma"));
  assert.ok(zeilen({ emails: ["x@example.invalid"] }).includes("FN:x@example.invalid"));
  const L = zeilen({ prefix: "Dr.", phones: [["cell", "  "], ["home", " 1 2 "]], adr: { work: { city: "" }, home: { zip: "1010" } } });
  assert.ok(L.includes("FN:Dr."));
  assert.ok(L.includes("N:;;;Dr.;"));
  assert.deepEqual(L.filter(l => /^(TEL|ADR)/.test(l)), ["TEL;TYPE=home;VALUE=TEXT:1 2", "ADR;TYPE=home:;;;;;1010;"]);
});

test("PST: eingebettete Mails bis zur dritten Ebene als message/rfc822, darunter als Datei", () => {
  let d = { subject: "innerst", text: "x" };
  for (let i = 0; i < 4; i++) {
    d = { subject: `ebene ${i}`, text: "x", attachments: [{ name: `a${i}`, message: d }] };
  }
  assert.equal(P.mime(d).split("Content-Type: message/rfc822").length - 1, 3);
});

test("PST: Mail aus der Bibliothek – Sendezeit vor Zustellzeit, Empfänger nach Art, markiert nur bei Status 2, feste Ersatz-Kennung", () => {
  const sende = new Date(Date.UTC(2026, 0, 1, 10)), zugestellt = new Date(Date.UTC(2026, 0, 1, 11));
  const empf = [1, 2, 3].map(t => ({ recipientType: t, displayName: `N${t}`, smtpAddress: `e${t}@example.invalid` }));
  const msg = o => ({ subject: "S", descriptorNodeId: 5, numberOfRecipients: 3, getRecipient: i => empf[i], numberOfAttachments: 0,
    getIntItem: () => 2, isRead: false, body: "x", ...o });
  const m = P.mailOf(msg({ clientSubmitTime: sende, messageDeliveryTime: zugestellt }), "Archiv");
  assert.equal(m.date, sende);
  assert.equal(P.mailOf(msg({ messageDeliveryTime: zugestellt }), "Archiv").date, zugestellt);
  assert.deepEqual(n([m.to, m.cc, m.bcc].map(l => l.map(a => a.email))), [["e1@example.invalid"], ["e2@example.invalid"], ["e3@example.invalid"]]);
  assert.equal(m.flagged, true);
  assert.equal(m.read, false);
  assert.equal(P.mailOf(msg({ getIntItem: () => 1 }), "Archiv").flagged, false);
  assert.equal(P.mailOf(msg({ getIntItem: () => { throw new Error("x"); } }), "Archiv").flagged, false);
  assert.equal(P.mailOf(msg({ internetMessageId: "<a@b>" }), "Archiv").messageId, "a@b");
  assert.match(m.messageId, /^pst\..+@halo\.spaces$/);
  assert.notEqual(m.messageId, P.mailOf(msg({ messageDeliveryTime: zugestellt }), "Archiv").messageId);
  assert.equal(P.mailOf(msg({ senderName: "A", sentRepresentingName: "B" }), "Archiv").from.name, "A");
  assert.equal(P.mailOf(msg({ sentRepresentingName: "B" }), "Archiv").from.name, "B");
});

test("PST: Kontakt – Geschäftsfelder springen ein, wo die Arbeitsfelder fehlen; Termin und Aufgabe mit Zeit und Fortschritt", () => {
  const kontakt = o => P.contactOf({ messageClass: "IPM.Contact", ...o }, "A");
  const b = kontakt({ businessPoBox: "1", businessAddressStreet: "S", businessAddressCity: "C", businessAddressStateOrProvince: "R",
    businessPostalCode: "Z", businessAddressCountry: "L", personalHomePage: "p", homeFaxNumber: "2", otherTelephoneNumber: "3" });
  assert.deepEqual(n(b.adr.work), { pobox: "1", street: "S", city: "C", region: "R", zip: "Z", country: "L" });
  assert.equal(b.url, "p");
  assert.deepEqual(n(b.phones), [["fax", "2"], ["voice", "3"]]);
  const a = kontakt({ workAddressPostOfficeBox: "4", workAddressStreet: "W", workAddressCity: "D", workAddressState: "T", workAddressPostalCode: "Y",
    workAddressCountry: "M", businessAddressStreet: "S", businessPoBox: "1", businessAddressCity: "C", businessAddressStateOrProvince: "R",
    businessPostalCode: "Z", businessAddressCountry: "L", businessHomePage: "g", personalHomePage: "p",
    businessFaxNumber: "5", homeFaxNumber: "2", primaryTelephoneNumber: "6", otherTelephoneNumber: "3" });
  assert.deepEqual(n(a.adr.work), { pobox: "4", street: "W", city: "D", region: "T", zip: "Y", country: "M" });
  assert.equal(a.url, "g");
  assert.deepEqual(n(a.phones), [["fax", "5"], ["voice", "6"]]);
  const termin = P.eventOf({ messageClass: "IPM.Appointment", subType: true, busyStatus: 2 }, "A");
  assert.deepEqual([termin.allDay, termin.free, termin.recur], [true, false, null]);
  const aufgabe = P.taskOf({ messageClass: "IPM.Task", percentComplete: 0.25 }, "A");
  assert.deepEqual([aufgabe.percent, aufgabe.done, aufgabe.summary], [0.25, false, ""]);
  assert.equal(P.taskOf({ messageClass: "IPM.Note" }, "A"), null);
});
