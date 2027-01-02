// Konto lokal archivieren 3/3: wiederholter Lauf kopiert nur Neues, Kontakte und
// Kalender des Kontos werden erkannt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// Felder aus dem vm-Kontext in hiesige umwandeln (sonst vergleicht deepEqual die Herkunft mit)
const eq = (a, b) => assert.deepEqual([...a], b);

test("Archiv: Schlüssel einer Mail ist die Message-ID, ohne sie Datum, Absender und Betreff", () => {
  const { ArchiveAccount: A } = lade();
  assert.equal(A.msgKey({ messageId: "abc@x.invalid" }), "abc@x.invalid");
  assert.equal(A.msgKey({ messageId: "<abc@x.invalid>" }), "abc@x.invalid");
  const ohne = A.msgKey({ messageId: "", date: 5, author: "Dora", subject: "Hallo" });
  assert.equal(ohne, "~5|Dora|Hallo");
  assert.notEqual(ohne, A.msgKey({ messageId: "", date: 6, author: "Dora", subject: "Hallo" }));
});

test("Archiv: zweiter Lauf kopiert genau die neuen Mails, keine Duplikate", () => {
  const { ArchiveAccount: A } = lade();
  const m = id => ({ messageId: id });
  const key = h => A.msgKey(h);
  // erster Lauf: Archiv leer, alles neu
  const quelle = [m("a"), m("b"), m("c")];
  eq(A.newOnly(quelle, [], key).fresh.map(key), ["a", "b", "c"]);
  // zweiter Lauf: zwei neue Mails am Server, Archiv hat a, b, c
  const r = A.newOnly([...quelle, m("d"), m("e")], quelle, key);
  eq(r.fresh.map(key), ["d", "e"]);
  assert.equal(r.known, 3);
  // gleiche Anzahl, aber andere Mails: früher übersprungen, jetzt kopiert
  eq(A.newOnly([m("x"), m("y")], [m("a"), m("b")], key).fresh.map(key), ["x", "y"]);
  // doppelte Message-ID in der Quelle nur einmal
  eq(A.newOnly([m("a"), m("a"), m("f")], [], key).fresh.map(key), ["a", "f"]);
  // Archiv mit spitzen Klammern, Quelle ohne: gleich
  assert.equal(A.newOnly([m("a")], [m("<a>")], key).fresh.length, 0);
});

test("Archiv: Adressbuch und Kalender gehören zum Konto nur über Adresse oder Identität", () => {
  const { ArchiveAccount: A } = lade();
  const who = { emails: new Set(["halo@example.invalid"]), identities: new Set(["id1"]) };
  assert.ok(A.isLinkedBook({ carddav: true, username: "Halo@Example.invalid" }, who));
  assert.ok(!A.isLinkedBook({ carddav: true, username: "anders@example.invalid" }, who));
  assert.ok(!A.isLinkedBook({ carddav: false, username: "halo@example.invalid" }, who)); // lokales Buch
  assert.ok(!A.isLinkedBook({ carddav: true, username: "" }, who));
  assert.ok(A.isLinkedCalendar({ identity: "id1" }, who));
  assert.ok(A.isLinkedCalendar({ username: "halo@example.invalid" }, who));
  assert.ok(!A.isLinkedCalendar({ identity: "id2", username: "x@example.invalid" }, who));
  assert.ok(!A.isLinkedCalendar({}, who));
});

test("Archiv: Kontakte und Termine nur Neues über die UID", () => {
  const { ArchiveAccount: A } = lade();
  const r = A.newOnly([{ UID: "1" }, { UID: "2" }, { UID: "3" }], [{ UID: "2" }], c => c.UID);
  eq(r.fresh.map(c => c.UID), ["1", "3"]);
  assert.equal(r.known, 1);
});

test("Archiv: Mails fehlen nach Anzahl je Schlüssel – zwei Fassungen einer Message-ID kommen beide", () => {
  const { ArchiveAccount: A } = lade();
  const m = id => ({ messageId: id });
  const key = h => A.msgKey(h);
  eq(A.missing([m("a"), m("a"), m("f")], [], key).fresh.map(key), ["a", "a", "f"]);
  const r = A.missing([m("a"), m("a"), m("b")], [m("<a>"), m("b")], key);
  eq(r.fresh.map(key), ["a"]);
  assert.equal(r.known, 2);
  assert.equal(A.missing([m("a"), m("a")], [m("a"), m("a")], key).fresh.length, 0);
});

// „✓“ nur nach bestätigtem Stand: Liste lesbar, Abruf vom Server bestätigt, Zahl am Server = lokale Zahl = Zahl im Archiv,
// keine unvollständige Mail. Vorher hieß „✓“ nur: was Thunderbird gerade lokal kennt, liegt im Archiv
const voll = { readable: true, refreshed: "yes", server: 3, source: 3, archived: 3, partial: 0, short: 0, copyFailed: false, stopped: false };

test("Archiv: Urteil je Ordner – nicht lesbare Quelle ist kein leerer Ordner", () => {
  const { ArchiveAccount: A } = lade();
  const v = A.verdict({ ...voll, readable: false, server: null, source: 0, archived: 0 });
  assert.equal(v.ok, false);
  assert.equal(v.reason, "unreadable");
});

test("Archiv: Urteil je Ordner – ohne bestätigten Abruf vom Server kein „✓“ (Exchange, Offline, Zeitgrenze)", () => {
  const { ArchiveAccount: A } = lade();
  for (const refreshed of ["no", "unsupported", "offline"]) {
    const v = A.verdict({ ...voll, refreshed, server: null });
    assert.equal(v.ok, false, refreshed);
    assert.equal(v.reason, "not-refreshed", refreshed);
  }
});

test("Archiv: Urteil je Ordner – weniger lokal als am Server gemeldet ist unvollständig", () => {
  const { ArchiveAccount: A } = lade();
  const v = A.verdict({ ...voll, server: 1200, source: 800, archived: 800 });
  assert.equal(v.ok, false);
  assert.equal(v.reason, "count-mismatch");
  // ohne Zahl vom Server (POP3, Ordner ohne eigene Mails) entscheidet die lokale Liste
  assert.equal(A.verdict({ ...voll, server: null }).ok, true);
});

test("Archiv: Urteil je Ordner – meldet der Server mehr Mails als lokal, kein „✓“, auch wenn sie dort nur als gelöscht markiert sein könnten", () => {
  const { ArchiveAccount: A } = lade();
  // eine echte Mail fehlt lokal (16 am Server, 15 lokal, alle 15 im Archiv): kein „✓“
  const fehlt = A.verdict({ ...voll, server: 16, source: 15, archived: 15 });
  assert.equal(fehlt.ok, false);
  assert.equal(fehlt.reason, "count-mismatch");
  // am Server nur als gelöscht markiert (zählt dort mit, lokal nicht geführt): von außen dasselbe Bild, ebenso kein „✓“
  // (solange nicht je Mail geklärt ist, ob sie dort gelöscht ist: absent fehlt oder ist null)
  assert.equal(A.verdict({ ...voll, server: 16, source: 15, archived: 15, absent: null }).reason, "count-mismatch");
});

test("Archiv: Urteil je Ordner – sind die übrigen Mails am Server nachweislich nur als gelöscht markiert, „✓“; fehlt eine nicht gelöschte, nie", () => {
  const { ArchiveAccount: A } = lade();
  const mehr = { ...voll, server: 5, source: 3, archived: 3 };
  const urteil = (live, deleted, uids) => A.verdict({ ...mehr,
    absent: A.absentCount(live && { live: new Set(live), deleted: new Set(deleted) }, uids, 5) });
  assert.equal(urteil([1, 2, 3], [4, 5], [1, 2, 3]).ok, true);
  // eine nicht gelöschte fehlt lokal, auch wenn die Summen aufgehen (lokal noch eine, die am Server gelöscht markiert ist)
  assert.equal(urteil([1, 2, 3, 5], [4], [1, 2, 3]).reason, "missing");
  assert.equal(urteil([1, 2, 5], [3, 4], [1, 2, 3]).reason, "missing");
  // unvollständige oder gescheiterte Antwort, unbekannte UIDs, eine Mail in beiden Antworten: kein „✓“
  assert.equal(urteil([1, 2, 3], [4], [1, 2, 3]).reason, "count-mismatch");
  assert.equal(urteil([1, 2, 3], [3, 4], [1, 2, 3]).reason, "count-mismatch");
  assert.equal(urteil(null, null, [1, 2, 3]).reason, "count-mismatch");
  assert.equal(urteil([1, 2, 3], [4, 5], [undefined, 0, 0]).reason, "missing");
  // die übrigen Gründe gelten weiter
  assert.equal(A.verdict({ ...mehr, absent: 0, archived: 2 }).reason, "missing");
  assert.equal(A.verdict({ ...mehr, absent: 0, partial: 1 }).reason, "partial");
});

test("Archiv: UID einer lokalen Mail – der Schlüssel zählt nur in der ESR 153, danach nur uidOnServer", () => {
  const { ArchiveAccount: A } = lade();
  assert.equal(A.serverUid({ uidOnServer: 0, messageKey: 7 }, "153.9.0"), 7);
  assert.equal(A.serverUid({ uidOnServer: 0, messageKey: 7 }, "162.0.1"), 0);
  assert.equal(A.serverUid({ uidOnServer: 9, messageKey: 7 }, "163.0"), 9);
});

test("Archiv: Adresse der Suche am Server – maskiert wie in Thunderbird, nie mit „>“ im Ordnernamen; Trefferzeile", () => {
  const { ArchiveAccount: A } = lade();
  const f = { user: "halo@example.invalid", host: "127.0.0.1", port: 143, name: "INBOX", delimiter: "/" };
  assert.equal(A.imapSpec(f, "search>UID", "SEARCH UNDELETED"),
    "imap://halo%40example.invalid@127.0.0.1:143/search>UID>%2FINBOX>SEARCH%20UNDELETED");
  assert.equal(A.imapSpec(f, "liteselect"), "imap://halo%40example.invalid@127.0.0.1:143/liteselect>%2FINBOX");
  assert.match(A.imapSpec({ ...f, name: "A/B C" }, "liteselect"), />%2FA%2FB%20C$/);
  assert.match(A.imapSpec({ ...f, name: "A.B/C", delimiter: "." }, "liteselect"), />\.A\.B%5EC$/);
  for (const x of [{ name: "A>B" }, { name: "" }, { delimiter: ">" }, { delimiter: "" }]) {
    assert.equal(A.imapSpec({ ...f, ...x }, "liteselect"), null);
  }
  eq(A.searchUids("* SEARCH 2 5 19\r\n"), [2, 5, 19]);
  eq(A.searchUids("* SEARCH 2 5 (MODSEQ 917)"), [2, 5]);
  eq(A.searchUids("* SEARCH"), []);
});

test("Archiv: Urteil je Ordner – unvollständig geladene Mails, zu kleine Kopien, Kopierfehler, Fehlendes, Stopp", () => {
  const { ArchiveAccount: A } = lade();
  assert.equal(A.verdict({ ...voll, partial: 2 }).reason, "partial");
  assert.equal(A.verdict({ ...voll, short: 1 }).reason, "short");
  assert.equal(A.verdict({ ...voll, copyFailed: true }).reason, "copy-failed");
  assert.equal(A.verdict({ ...voll, archived: 2 }).reason, "missing");
  assert.equal(A.verdict({ ...voll, stopped: true }).reason, "stopped");
  for (const x of [{ partial: 2 }, { short: 1 }, { copyFailed: true }, { archived: 2 }, { stopped: true }]) {
    assert.equal(A.verdict({ ...voll, ...x }).ok, false, JSON.stringify(x));
  }
  // Reihenfolge: der erste Grund zählt
  assert.equal(A.verdict({ ...voll, readable: false, refreshed: "no", partial: 1 }).reason, "unreadable");
  assert.equal(A.verdict({ ...voll, refreshed: "no", server: 9, partial: 1 }).reason, "not-refreshed");
});

test("Archiv: Urteil je Ordner – alles bestätigt ergibt „✓“", () => {
  const { ArchiveAccount: A } = lade();
  const v = A.verdict(voll);
  assert.equal(v.ok, true);
  assert.equal(v.reason, null);
});

test("Archiv: nur bei IMAP bestätigt das Laden des Ordners den Stand vom Server, Exchange bekommt kein „✓“", () => {
  const { ArchiveAccount: A } = lade();
  assert.equal(A.loadConfirms("imap"), true);
  for (const type of ["ews", "graph", "owl", "none", "rss", ""]) {
    assert.equal(A.loadConfirms(type), false, type);
  }
  const v = A.verdict({ ...voll, refreshed: "unconfirmed", server: null });
  assert.equal(v.ok, false);
  assert.equal(v.reason, "not-refreshed");
  assert.equal(A.reasonText(v.reason), "server state not confirmed");
});

// POP3-Konten wie in Thunderbird: getNewMessages eines Sammelkontos meldet am Ende immer Erfolg, auch wenn ein Abruf
// scheiterte (Pop3IncomingServer.downloadMailFromServers); ein Konto allein meldet sein eigenes Ergebnis
function popKonten(ziele, status = 0) {
  const { ArchiveAccount: A, PstImport, context } = lade();
  context.Components = { isSuccessCode: c => c >= 0 };
  A.timers = () => ({ setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout });
  const abrufe = [];
  const servers = Object.entries(ziele).map(([key, ziel]) => {
    const inbox = { name: "Inbox", prettyName: "Inbox", URI: `mailbox://${key}/Inbox`, flags: 0, subFolders: [], getFlag: () => false,
      getTotalMessages: () => 2, msgDatabase: { enumerateMessages: () => [{ messageId: "b-1", flags: 0 }, { messageId: "b-2", flags: 0 }] } };
    const server = { key, type: "pop3", prettyName: key, deferredToAccount: ziel, QueryInterface: () => server,
      rootFolder: { subFolders: [inbox], getFolderWithFlags: () => inbox },
      getNewMessages(folder, win, listener) {
        abrufe.push(key);
        const sammel = Object.values(ziele).includes(key);
        listener.OnStopRunningUrl(null, sammel ? 0 : status);
      } };
    return server;
  });
  context.MailServices = { accounts: { allServers: servers, findAccountForServer: s => ({ key: s.key }) } };
  context.Services.io.offline = false;
  A.SKIP = 1;
  A.targetName = s => `${s.prettyName} (Archive)`;
  const ziel = { name: "Inbox", URI: "mailbox://lokal/Inbox", subFolders: [], liste: [] };
  ziel.msgDatabase = { enumerateMessages: () => [...ziel.liste] };
  A.child = async () => ziel;
  A.copy = async (src, hdrs) => {
    ziel.liste.push(...hdrs);
    return true;
  };
  A.runExtras = async () => {};
  PstImport.localRoot = () => ({});
  return { A, abrufe, server: key => servers.find(s => s.key == key) };
}

test("Archiv: POP3 – Thunderbirds Erfolgsmeldung zählt nur bei einem Konto für sich, nicht bei Sammelkonto oder umgeleitetem Konto", async () => {
  const allein = popKonten({ A: "", B: "", C: "B" });
  assert.equal(await allein.A.fetchPop(allein.server("A"), null), "yes");
  assert.equal(await allein.A.fetchPop(allein.server("B"), null), "unconfirmed"); // C legt in B ab
  assert.equal(await allein.A.fetchPop(allein.server("C"), null), "unconfirmed"); // eigene Mails liegen in B
  eq(allein.abrufe, ["A", "B", "C"]); // je genau ein Abruf, nie wiederholt
  // ein gemeldeter Fehler bleibt ein Fehler
  const fehler = popKonten({ A: "" }, -1);
  assert.equal(await fehler.A.fetchPop(fehler.server("A"), null), "no");
  // Umleitung nicht lesbar: im Zweifel nicht bestätigt
  const unklar = popKonten({ A: "", B: "" });
  Object.defineProperty(unklar.server("B"), "deferredToAccount", { get() { throw new Error("nicht lesbar"); } });
  assert.equal(await unklar.A.fetchPop(unklar.server("A"), null), "unconfirmed");
});

test("Archiv: POP3-Sammelkonto – die vorhandenen Mails werden kopiert, aber kein „✓“ und der Abschluss ist unvollständig", async () => {
  const lauf = async ziele => {
    const { A, server } = popKonten(ziele);
    const sv = server("A");
    const job = await A.run(sv, null);
    return { job, ende: A.summary(job, A.plan(sv).map(p => ({ URI: p.folder.URI, name: p.name })), "12:00") };
  };
  const { job, ende } = await lauf({ A: "", B: "A" });
  assert.equal(job.copied, 2);
  assert.equal(job.results[0].ok, false);
  assert.equal(job.results[0].reason, "not-refreshed");
  assert.equal(ende.ok, false);
  assert.match(ende.lines.join(" "), /Archived incompletely.*server state not confirmed/);
  // Gegenprobe: dasselbe Konto ohne Umleitung bekommt „✓“
  const allein = await lauf({ A: "", B: "" });
  assert.equal(allein.job.results[0].ok, true);
  assert.equal(allein.ende.ok, true);
});

test("Archiv: unvollständig geladene Mails (Merkmal Partial) und zu kleine Kopien werden gezählt", () => {
  const { ArchiveAccount: A } = lade();
  const P = 0x400;
  assert.equal(A.partialCount([{ flags: 0 }, { flags: P }, { flags: P | 1 }], P), 2);
  assert.equal(A.partialCount([], P), 0);
  const key = h => A.msgKey(h);
  const src = [{ messageId: "a", messageSize: 1000 }, { messageId: "b", messageSize: 1000 }, { messageId: "c", messageSize: 0 }];
  const dest = [{ messageId: "<a>", messageSize: 1000 }, { messageId: "b", messageSize: 400 }, { messageId: "c", messageSize: 0 }];
  assert.equal(A.shortCopies(src, dest, key, 0.9), 1);
  // ohne Schwelle (noch nicht am echten Konto gemessen) zählt nichts als zu klein
  assert.equal(A.shortCopies(src, dest, key, 0), 0);
});

test("Archiv: unvollständige Mails werden einmal mitkopiert, zählen aber nie als archiviert; eine unvollständige Kopie im Archiv gilt nicht als vorhanden", () => {
  const { ArchiveAccount: A } = lade();
  const P = 0x400;
  const key = h => A.msgKey(h);
  const voll = { readable: true, refreshed: "yes", server: null, short: 0, copyFailed: false, stopped: false };
  // früherer Lauf hat den Stummel von a kopiert, a ist inzwischen ganz geladen: a wird nachkopiert, kein „✓“ vorher
  const r = A.compare([{ messageId: "a", flags: 0 }], [{ messageId: "<a>", flags: P }], key, P);
  eq(r.fresh.map(key), ["a"]);
  assert.equal(r.archived, 0);
  assert.equal(A.verdict({ ...voll, source: 1, archived: r.archived, partial: r.partial }).reason, "missing");
  // ist die ganze Kopie dazugekommen, gilt a als archiviert
  const s = A.compare([{ messageId: "a", flags: 0 }], [{ messageId: "a", flags: P }, { messageId: "a", flags: 0 }], key, P);
  assert.equal(s.fresh.length, 0);
  assert.equal(A.verdict({ ...voll, source: 1, archived: s.archived, partial: s.partial }).ok, true);
  // unvollständig geladene Mail in der Quelle: mitkopieren, aber zählen, Grund „unvollständige Nachrichten“
  const t = A.compare([{ messageId: "a", flags: P }, { messageId: "b", flags: 0 }], [], key, P);
  eq(t.fresh.map(key), ["a", "b"]);
  assert.equal(t.partial, 1);
  assert.equal(t.archived, 0);
  // nach dem Kopieren: b ganz im Archiv, a nur als Stummel → weiter „partial“, kein „✓“
  const t2 = A.compare([{ messageId: "a", flags: P }, { messageId: "b", flags: 0 }], [{ messageId: "a", flags: P }, { messageId: "b", flags: 0 }], key, P);
  assert.equal(t2.fresh.length, 0);
  assert.equal(t2.archived, 1);
  assert.equal(t2.partial, 1);
  assert.equal(A.verdict({ ...voll, source: 2, archived: t2.archived, partial: t2.partial }).reason, "partial");
});

test("Archiv: Stummel einer am Server gelöschten POP3-Mail kommt ins Archiv, ohne je „✓“ zu bringen", () => {
  const { ArchiveAccount: A } = lade();
  const P = 0x400;
  const key = h => A.msgKey(h);
  const voll = { readable: true, refreshed: "yes", server: null, short: 0, copyFailed: false, stopped: false };
  const urteil = (src, r) => A.verdict({ ...voll, source: src.length, archived: r.archived, partial: r.partial });
  // erster Lauf: Quelle {a Partial}, Archiv leer → a wird kopiert, Urteil „partial“
  const q = [{ messageId: "a", flags: P }];
  const r1 = A.compare(q, [], key, P);
  eq(r1.fresh.map(key), ["a"]);
  assert.equal(r1.archived, 0);
  assert.equal(urteil(q, r1).reason, "partial");
  // zweiter Lauf: Archiv hat den Stummel → nichts kopiert, weiter „partial“
  const r2 = A.compare(q, [{ messageId: "<a>", flags: P }], key, P);
  assert.equal(r2.fresh.length, 0);
  assert.equal(r2.known, 1);
  assert.equal(urteil(q, r2).reason, "partial");
  // Quelle {a ganz}, Archiv {a Partial} → a wird kopiert, danach „✓“
  const g = [{ messageId: "a", flags: 0 }];
  eq(A.compare(g, [{ messageId: "a", flags: P }], key, P).fresh.map(key), ["a"]);
  const r3 = A.compare(g, [{ messageId: "a", flags: P }, { messageId: "a", flags: 0 }], key, P);
  assert.equal(r3.fresh.length, 0);
  assert.equal(urteil(g, r3).ok, true);
  // Quelle {a Partial}, Archiv {a ohne Merkmal} → nichts kopiert, aber weiter „partial“, nie „✓“ (die Kopie kann das
  // Merkmal beim Kopieren verloren haben)
  const r4 = A.compare(q, [{ messageId: "a", flags: 0 }], key, P);
  assert.equal(r4.fresh.length, 0);
  assert.equal(r4.partial, 1);
  assert.equal(r4.archived, 0);
  assert.equal(urteil(q, r4).reason, "partial");
  // eine ganze Kopie im Archiv deckt nicht zugleich die ganze und den Stummel derselben ID
  const r5 = A.compare([{ messageId: "a", flags: 0 }, { messageId: "a", flags: P }], [{ messageId: "a", flags: 0 }], key, P);
  eq(r5.fresh.map(key), ["a"]);
  assert.equal(r5.fresh[0].flags, P);
  assert.equal(r5.partial, 1);
  assert.equal(urteil([1, 2], r5).reason, "partial");
});

test("Archiv: ein POP3-Stummel zählt nie als archiviert, auch wenn seine Kopie das Merkmal „Partial“ verloren hat", () => {
  const { ArchiveAccount: A } = lade();
  const P = 0x400;
  const key = h => A.msgKey(h);
  const voll = { readable: true, refreshed: "yes", server: null, short: 0, copyFailed: false, stopped: false };
  const urteil = (n, r) => A.verdict({ ...voll, source: n, archived: r.archived, partial: r.partial });
  // erster Lauf kopiert den Stummel, die Kopie trägt danach kein Merkmal mehr: zweiter Lauf kopiert nichts, kein „✓“
  const q = [{ messageId: "a", flags: P }, { messageId: "b", flags: 0 }];
  const r1 = A.compare(q, [], key, P);
  eq(r1.fresh.map(key), ["a", "b"]);
  const r2 = A.compare(q, [{ messageId: "a", flags: 0 }, { messageId: "b", flags: 0 }], key, P);
  assert.equal(r2.fresh.length, 0);
  assert.equal(r2.known, 2);
  assert.equal(r2.partial, 1);
  assert.equal(r2.archived, 1);
  assert.equal(urteil(2, r2).ok, false);
  assert.equal(urteil(2, r2).reason, "partial");
  // zwei Stummel gleicher ID, eine Kopie ohne Merkmal und eine mit: nichts kopiert, beide partial
  const r3 = A.compare([{ messageId: "a", flags: P }, { messageId: "a", flags: P }], [{ messageId: "a", flags: 0 }, { messageId: "a", flags: P }], key, P);
  assert.equal(r3.fresh.length, 0);
  assert.equal(r3.partial, 2);
  assert.equal(r3.archived, 0);
  // eine Kopie gleicher ID reicht nur für einen Stummel, der zweite wird kopiert
  const r4 = A.compare([{ messageId: "a", flags: P }, { messageId: "a", flags: P }], [{ messageId: "a", flags: 0 }], key, P);
  assert.equal(r4.fresh.length, 1);
  assert.equal(r4.partial, 2);
});

test("Archiv: Ordner mit nicht lesbarer Datenbank liefert null statt einer leeren Liste", () => {
  const { ArchiveAccount: A } = lade();
  const kaputt = { get msgDatabase() { throw new Error("NS_ERROR_FILE_CORRUPTED"); }, get messages() { throw new Error("x"); } };
  assert.equal(A.messages(kaputt), null);
  const leer = { msgDatabase: { enumerateMessages: () => [] } };
  eq(A.messages(leer), []);
});

test("Archiv: nicht lesbares Adressbuch meldet null und ist „nicht lesbar“, kein „0 ✓“; nicht lesbares Ziel wird nicht befüllt", async () => {
  const { ArchiveAccount: A } = lade();
  const kaputtes = () => ({ added: 0, addCard() { this.added++; }, get childCards() { throw new Error("NS_ERROR_FILE_CORRUPTED"); } });
  const kaputt = kaputtes();
  assert.equal(A.cards(kaputt), null);
  eq(A.cards({ childCards: [{ UID: "1", isMailList: false }, { UID: "2", isMailList: true }] }).map(c => c.UID), ["1"]);
  const gut = { childCards: [{ UID: "1" }], added: 0, addCard() { this.added++; } };
  for (const [quelle, ziel] of [[kaputtes(), gut], [gut, kaputtes()]]) {
    A.extras = () => [{ kind: "contacts", source: quelle, URI: "ab:x", name: "Kontakte" }];
    A.targetBook = () => ziel;
    const j = { stop: false, contacts: 0, events: 0, failed: [], results: [] };
    await A.runExtras({}, j, () => {});
    assert.equal(j.results[0].ok, false);
    assert.equal(j.results[0].reason, "unreadable");
    assert.equal(j.contacts, 0);
    assert.equal(ziel.added, 0);
  }
});

const ordner = (name, ok, reason = null) => ({ name, URI: `imap://x/${name}`, ok, reason });
const job = over => ({ stop: false, folders: 2, copied: 5, skipped: 0, contacts: 0, events: 0, failed: [], name: "Halo (Archive)",
  results: [ordner("INBOX", true), ordner("Sent", true)], ...over });

test("Archiv: ein seit dem letzten Lauf geänderter Termin nimmt dem Kalender das „✓“, das Archiv bleibt unverändert, der Abschluss nennt den Grund", async () => {
  const termin = (id, title, ausnahmen = []) => ({ id, title, alarmLastAck: null, properties: [], clone() { return termin(id, title, ausnahmen); },
    recurrenceInfo: { getExceptionIds: () => ausnahmen.map((_, i) => ({ nativeTime: i })), getExceptionFor: x => ausnahmen[x.nativeTime] } });
  const archiviere = async (quelle, ziel, locale) => {
    const { ArchiveAccount: A, context } = lade({ locale });
    // wie Thunderbird: vergleicht den Termin selbst, ohne die geänderten Einzeltermine der Serie
    context.ChromeUtils.importESModule = () => ({ cal: { item: { compareContent(a, b) {
      if (a.title == "kaputt") {
        throw new Error("nicht vergleichbar");
      }
      return a.title == b.title;
    } } } });
    A.extras = () => [{ kind: "calendar", source: { getItemsAsArray: async () => quelle }, URI: "cal:x", name: "Arbeit" }];
    A.targetCalendar = () => ({ getItemsAsArray: async () => [...ziel], addItem: async i => void ziel.push(i) });
    const j = job({ results: [], failed: [] });
    await A.runExtras({}, j, () => {});
    return { r: j.results[0], text: A.summary(j).lines.join(" ") };
  };
  for (const [locale, grund] of [["en-US", "calendar entries differ from the archive"], ["de", "Kalendereinträge weichen vom Archiv ab"],
    ["fr", "des entrées du calendrier diffèrent de l’archive"], ["es", "hay entradas del calendario distintas a las del archivo"],
    ["it", "alcune voci del calendario differiscono dall’archivio"]]) {
    const ziel = [termin("1", "Arzt 10 Uhr")];
    const { r, text } = await archiviere([termin("1", "Arzt 14 Uhr"), termin("2", "Neu")], ziel, locale);
    assert.equal(r.ok, false, locale);
    assert.equal(r.reason, "changed-events", locale);
    assert.ok(text.includes(`Arbeit (${grund})`), `${locale}: ${text}`);
    eq(ziel.map(i => i.title), ["Arzt 10 Uhr", "Neu"]);
  }
  const ok = async (a, b) => (await archiviere([a], [b])).r.ok;
  const serie = (...titel) => termin("s", "Training", titel.map(t => termin("s", t)));
  assert.equal(await ok(termin("1", "Arzt"), termin("1", "Arzt")), true, "unverändert");
  assert.equal(await ok(serie("18 Uhr"), serie("18 Uhr")), true, "Serie unverändert");
  assert.equal(await ok(serie("20 Uhr"), serie("18 Uhr")), false, "Einzeltermin geändert");
  assert.equal(await ok(serie(), serie("18 Uhr")), false, "Einzeltermin entfallen");
  assert.equal(await ok(termin("1", "kaputt"), termin("1", "kaputt")), false, "nicht vergleichbar");
});

test("Archiv: ein nicht speicherbarer Termin hält die Termine danach nicht auf, die kopierten zählen, der Grund bleibt „copy-failed“", async () => {
  const { ArchiveAccount: A } = lade();
  const termin = id => ({ id, clone: () => termin(id) });
  const ziel = [];
  A.extras = () => [{ kind: "calendar", source: { getItemsAsArray: async () => ["a", "b", "c"].map(termin) }, URI: "cal:x", name: "Arbeit" }];
  A.targetCalendar = () => ({ getItemsAsArray: async () => [...ziel], addItem: async i => {
    if (i.id == "b") {
      throw new Error("nicht speicherbar");
    }
    ziel.push(i);
  } });
  const j = job({ results: [], failed: [] });
  await A.runExtras({}, j, () => {});
  eq(ziel.map(i => i.id), ["a", "c"]);
  assert.equal(j.events, 2);
  assert.equal(j.results[0].ok, false);
  assert.equal(j.results[0].reason, "copy-failed");
});

for (const locale of ["en-US", "de"]) {
  test(`Archiv: Abschluss sagt nur bei allen Ordnern „✓“, dass das Archiv das Entfernen des Kontos übersteht (${locale})`, () => {
    const { ArchiveAccount: A, tr, localFoldersName } = lade({ locale });
    const uhr = "10:15";
    const bleibt = tr("The archive is in {local} under {target}. As of {time}. It does not contain unsubscribed folders, Trash, Junk, Drafts, Templates, Outbox or mail that arrived after {time}. Folders without a check mark are incomplete. A check mark only confirms the messages Thunderbird had already downloaded on this device. Before you remove the account, open every important folder in the archive and compare.", { local: localFoldersName(), target: "Halo (Archive)", time: uhr });
    // der Erfolgssatz ist übersetzt (kein Rückfall auf Englisch, Falle aus dem Zusammenführen mit dem Hinweis)
    if (locale == "de") {
      assert.ok(bleibt.includes("10:15") && !bleibt.startsWith("The archive is"), bleibt);
    }
    const fertig = [tr("Archived completely."), "finished", "abgeschlossen"];
    const text = s => [...s.lines, s.note || ""].join(" ");
    const planned = [{ name: "INBOX", URI: "imap://x/INBOX" }, { name: "Sent", URI: "imap://x/Sent" }];
    const gut = A.summary(job(), planned, uhr);
    assert.equal(gut.ok, true);
    assert.ok(text(gut).includes(bleibt), text(gut));
    assert.ok(text(gut).includes(fertig[0]));
    const faelle = {
      "ein Ordner nicht bestätigt": job({ results: [ordner("INBOX", true), ordner("Sent", false, "not-refreshed")] }),
      "ein Ordner ohne Ergebnis": job({ results: [ordner("INBOX", true)] }),
      gestoppt: job({ stop: true }),
      "unerwarteter Fehler": job({ error: "kaputt", failed: ["Halo (Archive)"] }),
      offline: job({ offline: true, results: [] }),
    };
    for (const [fall, j] of Object.entries(faelle)) {
      const s = A.summary(j, planned, uhr);
      assert.equal(s.ok, false, fall);
      for (const verboten of [bleibt, ...fertig]) {
        assert.ok(!text(s).includes(verboten), `${fall}: ${text(s)}`);
      }
    }
    // betroffener Ordner samt Grund steht im Abschluss, der Fehler auch
    const s = A.summary(faelle["ein Ordner nicht bestätigt"], planned);
    assert.ok(text(s).includes("Sent") && text(s).includes(tr("server state not confirmed")), text(s));
    assert.ok(text(A.summary(faelle["ein Ordner ohne Ergebnis"], planned)).includes("Sent"));
    assert.ok(text(A.summary(faelle["unerwarteter Fehler"], planned)).includes("kaputt"));
  });
}

test("Archiv: mehr Mails am Server als lokal – Grund nennt die Zahl in Ein- und Mehrzahl, ohne zu behaupten, was fehlt; Abschluss bleibt unvollständig", () => {
  for (const [locale, eins, zwei] of [
    ["en-US", "1 more on server, maybe marked deleted", "2 more on server, maybe marked deleted"],
    ["de", "1 mehr am Server, evtl. als gelöscht markiert", "2 mehr am Server, evtl. als gelöscht markiert"],
    ["fr", "1 de plus sur le serveur, peut-être marqué supprimé", "2 de plus sur le serveur, peut-être marqués supprimés"],
    ["es", "1 más en el servidor, quizá marcado como eliminado", "2 más en el servidor, quizá marcados como eliminados"],
    ["it", "1 in più sul server, forse segnato come eliminato", "2 in più sul server, forse segnati come eliminati"],
  ]) {
    const { ArchiveAccount: A, tr } = lade({ locale });
    assert.equal(A.reasonText("count-mismatch", 1), eins, locale);
    assert.equal(A.reasonText("count-mismatch", 2), zwei, locale);
    const planned = [{ name: "INBOX", URI: "imap://x/INBOX" }, { name: "Sent", URI: "imap://x/Sent" }];
    const s = A.summary(job({ results: [ordner("INBOX", true), { ...ordner("Sent", false, "count-mismatch"), more: 1 }] }), planned, "10:15");
    assert.equal(s.ok, false, locale);
    assert.ok(s.lines[0] == tr("Archived incompletely. Don't remove the account yet."), `${locale}: ${s.lines[0]}`);
    assert.ok(s.lines.join(" ").includes(`Sent (${eins})`), `${locale}: ${s.lines.join(" ")}`);
  }
});

for (const locale of ["en-US", "de"]) {
  test(`Archiv: unvollständiger Abschluss nennt Uhrzeit, Ziel, ausgelassene Ordner und „Konto noch nicht entfernen“ (${locale})`, () => {
    const { ArchiveAccount: A, tr } = lade({ locale });
    const planned = [{ name: "INBOX", URI: "imap://x/INBOX" }, { name: "Sent", URI: "imap://x/Sent" }];
    const s = A.summary(job({ results: [ordner("INBOX", true), ordner("Sent", false, "not-refreshed")] }), planned, "10:15");
    assert.equal(s.ok, false);
    assert.ok(s.note.includes("10:15") && s.note.includes("Halo (Archive)"), s.note);
    if (locale == "de") {
      // Name der lokalen Ordner aus localFoldersName() (am Mac „Auf meinem Mac“), nicht fest „Lokale Ordner“
      assert.equal(s.note, "Die Kopie liegt in „Auf meinem Mac“ unter Halo (Archive), Stand 10:15. Nicht dabei: Papierkorb, Spam, Entwürfe, Vorlagen, Postausgang und abbestellte Ordner. Entferne das Konto noch nicht.");
      assert.ok(!s.note.includes("Local Folders") && !s.note.includes("Don't remove"), s.note);
    } else {
      assert.ok(s.note.includes("Not included: Trash, Junk, Drafts, Templates, Outbox and unsubscribed folders. Don't remove the account yet."), s.note);
    }
  });
}

test("Archiv: scheitert ein Päckchen, werden seine Mails einzeln versucht, nicht kopierbare übersprungen und der Rest weiterkopiert", async () => {
  const { ArchiveAccount: A } = lade();
  const mails = Array.from({ length: 250 }, (_, i) => i);
  // Mail 0 (an erster Stelle) und Mail 120 liefert der Server nicht aus
  const kaputt = new Set([0, 120]);
  const kopiert = [];
  const copy = async part => {
    if (part.some(m => kaputt.has(m))) {
      return false;
    }
    kopiert.push(...part);
    return true;
  };
  const r = await A.copyBatched(mails, copy, { size: 100 });
  assert.equal(r.copied, 248);
  eq(r.failed, [0, 120]);
  assert.equal(kopiert.length, 248);
  assert.ok(kopiert.includes(249) && kopiert.includes(1) && kopiert.includes(121));
  // alles gut: ein Aufruf je Päckchen, nichts gescheitert
  let aufrufe = 0;
  const gut = await A.copyBatched(mails, async () => (aufrufe++, true), { size: 100 });
  assert.equal(gut.copied, 250);
  assert.equal(gut.failed.length, 0);
  assert.equal(aufrufe, 3);
  // Stopp wirkt auch mitten in den Einzelversuchen
  let n = 0;
  const halt = await A.copyBatched(mails, async part => part.length == 1 ? (n++, true) : false, { size: 100, stop: () => n >= 5 });
  assert.equal(halt.copied, 5);
  // Abschluss nennt die Zahl nicht kopierbarer Mails
  const s = A.summary({ stop: false, folders: 1, copied: 248, uncopyable: 2, failed: ["INBOX"], name: "Halo (Archive)",
    results: [{ name: "INBOX", URI: "imap://x/INBOX", ok: false, reason: "copy-failed" }] });
  assert.equal(s.ok, false);
  assert.ok(s.lines.includes("2 messages could not be copied."), s.lines.join(" | "));
});

test("Archiv: Abschluss nennt eine nicht kopierbare Mail in Einzahl (DE/FR/ES/IT/EN)", () => {
  for (const [locale, eins, zwei] of [["en-US", "1 message could not be copied.", "2 messages could not be copied."],
    ["de-DE", "1 Nachricht ließ sich nicht kopieren.", "2 Nachrichten ließen sich nicht kopieren."],
    ["fr-FR", "1 message n'a pas pu être copié.", "2 messages n'ont pas pu être copiés."],
    ["es-ES", "1 mensaje no se pudo copiar.", "2 mensajes no se pudieron copiar."],
    ["it-IT", "Non è stato possibile copiare 1 messaggio.", "Non è stato possibile copiare 2 messaggi."]]) {
    const { ArchiveAccount: A } = lade({ locale });
    const abschluss = uncopyable => A.summary({ stop: false, folders: 1, copied: 3, uncopyable, failed: ["INBOX"], name: "Halo (Archive)",
      results: [{ name: "INBOX", URI: "imap://x/INBOX", ok: false, reason: "copy-failed" }] }).lines;
    assert.ok(abschluss(1).includes(eins), `${locale}: ${abschluss(1).join(" | ")}`);
    assert.ok(abschluss(2).includes(zwei), `${locale}: ${abschluss(2).join(" | ")}`);
  }
});

test("Archiv: nach einem gescheiterten Päckchen wird das Ziel neu gelesen, schon Angekommenes nicht doppelt kopiert", async () => {
  const { ArchiveAccount: A } = lade();
  const mails = Array.from({ length: 100 }, (_, i) => i);
  const ziel = [];
  // Attrappe: legt vom Päckchen die Mails vor der 50. (Index 49) ab und scheitert dann an ihr
  const copy = async part => {
    for (const m of part) {
      if (m == 49) {
        return false;
      }
      ziel.push(m);
    }
    return true;
  };
  const pending = part => part.filter(m => !ziel.includes(m));
  const r = await A.copyBatched(mails, copy, { size: 100, pending });
  assert.equal(ziel.length, 99);
  assert.equal(new Set(ziel).size, 99);
  assert.equal(r.copied, 99);
  eq(r.failed, [49]);
  assert.equal(r.aborted, false);
  // Ziel nicht mehr lesbar: keine Einzelversuche (sonst Doppelte), Ordner abgebrochen, nichts als nicht kopierbar gezählt
  ziel.length = 0;
  let einzeln = 0;
  const z = await A.copyBatched(mails, async part => (part.length == 1 && einzeln++, copy(part)), { size: 100, pending: () => null });
  assert.equal(einzeln, 0);
  assert.equal(z.aborted, true);
  assert.equal(z.failed.length, 0);
  assert.equal(z.copied, 0);
});

test("Archiv: scheitern zehn Einzelversuche in Folge oder ist Thunderbird offline, bricht der Ordner ab", async () => {
  const { ArchiveAccount: A } = lade();
  const mails = Array.from({ length: 300 }, (_, i) => i);
  // Netz weg ab Mail 30: jede weitere Kopie scheitert
  let versuche = 0;
  const copy = async part => (versuche++, part.every(m => m < 30));
  const r = await A.copyBatched(mails, copy, { size: 100 });
  assert.equal(r.aborted, true);
  assert.equal(r.copied, 30);
  // gezählt werden nur die wirklich versuchten Mails, nicht der ungeprüfte Rest
  eq(r.failed, Array.from({ length: 10 }, (_, i) => 30 + i));
  assert.equal(versuche, 1 + 30 + 10);
  // ein Erfolg dazwischen setzt die Folge zurück
  const lose = new Set([5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17]);
  const l = await A.copyBatched(mails.slice(0, 100), async part => !part.some(m => lose.has(m)), { size: 100 });
  assert.equal(l.aborted, false);
  assert.equal(l.failed.length, 12);
  // offline: keine Einzelversuche, Ordner abgebrochen
  let einzeln = 0;
  const o = await A.copyBatched(mails, async part => (part.length == 1 && einzeln++, false), { size: 100, offline: () => true });
  assert.equal(o.aborted, true);
  assert.equal(einzeln, 0);
  assert.equal(o.failed.length, 0);
  // nach einem abgebrochenen Ordner (probe): nur ein Päckchen, dann Abbruch; klappt es, wird normal weiterkopiert
  versuche = 0;
  const p = await A.copyBatched(mails, async () => (versuche++, false), { size: 100, probe: true });
  assert.equal(p.aborted, true);
  assert.equal(versuche, 1);
  assert.equal(p.failed.length, 0);
  const q = await A.copyBatched(mails, async part => part.length == 100 ? part[0] == 0 : true, { size: 100, probe: true });
  assert.equal(q.aborted, false);
  assert.equal(q.copied, 300);
});

test("Archiv: lässt sich ein Zielordner nicht anlegen, stehen auch alle seine Unterordner in „Nicht kopiert“", async () => {
  const { ArchiveAccount: A, PstImport, context } = lade();
  const f = (name, subs = [], flags = 0) => ({ name, prettyName: name, URI: `imap://x/${name}`, flags, subFolders: subs,
    getFlag: () => !!flags, getTotalMessages: () => 0, msgDatabase: { enumerateMessages: () => [] }, messages: [] });
  const tief = f("Projekte/2024/Q1"), papierkorb = f("Projekte/Trash", [], 1);
  const projekte = f("Projekte", [f("Projekte/2024", [tief]), papierkorb]);
  const inbox = f("INBOX");
  eq(A.below(projekte).map(x => x.name), ["Projekte/2024", "Projekte/2024/Q1"]);
  // ganzer Lauf: Zielordner für „Projekte“ lässt sich nicht anlegen
  const server = { type: "imap", prettyName: "Halo", rootFolder: f("root", [inbox, projekte]) };
  A.SKIP = 1;
  A.targetName = () => "Halo (Archive)";
  A.child = async (parent, name) => name == "Projekte" ? null : f(`ziel/${name}`);
  A.update = async () => ({ refreshed: "yes", server: 0 });
  A.runExtras = async () => {};
  context.Services.io.offline = false;
  PstImport.localRoot = () => f("Lokale Ordner");
  const zeilen = new Map();
  const job = await A.run(server, null, () => {}, (x, p) => zeilen.set(x.name, p.state));
  const nicht = job.results.filter(r => !r.ok).map(r => r.name);
  eq(nicht, ["Projekte", "Projekte/2024", "Projekte/2024/Q1"]);
  assert.equal(zeilen.get("Projekte/2024/Q1"), "failed");
  assert.ok(!nicht.includes("Projekte/Trash"));
  assert.equal(job.results.find(r => r.name == "INBOX").ok, true);
});

test("Archiv: Platzbedarf schätzt bei IMAP ohne lokale Größe nach Mailzahl, Start gesperrt bei zu wenig Platz", () => {
  const { ArchiveAccount: A } = lade();
  // Ordner meldet 0 Byte: mindestens 100 KB je Mail
  assert.equal(A.needBytes(1000, 0, "imap"), 100e6);
  // größere gemeldete Größe gilt
  assert.equal(A.needBytes(10, 5e8, "imap"), 5e8);
  // POP3: gemeldete Größe stimmt; IMAP mit bekannter Größe ebenso
  assert.equal(A.needBytes(100000, 1e9, "pop3"), 1e9);
  assert.equal(A.needBytes(100000, 1e9, "imap"), 1e9);
  // Bedarf minus vorhandenes Archiv: 30 GB/30 GB -> 0, 30 GB/0 -> 30 GB, nie unter 0
  assert.equal(A.missingBytes(30e9, 30e9), 0);
  assert.equal(A.missingBytes(30e9, 0), 30e9);
  assert.equal(A.missingBytes(1e9, 5e9), 0);
  // geschätzt (IMAP, Größe 0): 100 000 Mails = 10 GB; Archiv mit allen Mails (3 GB echt) -> nichts fehlt, 90 000 -> 1 GB
  const schaetz = A.needBytes(100000, 0, "imap");
  assert.equal(A.missingBytes(schaetz, 3e9, 100000, 100000, true), 0);
  assert.equal(A.missingBytes(schaetz, 3e9, 100000, 90000, true), 1e9);
  // bekannte Größe: nur (a), auch wenn die Mailzahl weniger fehlend nahelegt; geschätzt: (b)
  assert.equal(A.missingBytes(30e9, 3e9, 100000, 60000, false), 27e9);
  assert.equal(A.missingBytes(30e9, 3e9, 100000, 60000, true), 12e9);
  assert.equal(A.missingBytes(30e9, 30e9, 100000, 100000), 0); // POP3 wie bisher
  assert.equal(A.missingBytes(30e9, 0, 100000, 0), 30e9); // ohne Archiv wie bisher
  // frei < Bedarf + Reserve: gesperrt; genug: frei; unbekannt: nicht sperren
  assert.equal(A.enoughSpace(1e9, 1.2e9), false);
  assert.equal(A.enoughSpace(1e9, 1.6e9), true);
  assert.equal(A.enoughSpace(1e9, null), true);
});

test("Archiv: ruft Thunderbird einen IMAP-Ordner gerade selbst ab, wird die übergangene Bitte wiederholt, bis das Ende des eigenen Abrufs kommt", async t => {
  const { ArchiveAccount: A, context } = lade();
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  context.Date = globalThis.Date;
  context.Components = { isSuccessCode: c => c >= 0 };
  A.timers = () => ({ setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout });
  // erste Bitte übergeht Thunderbird (eigener Abruf läuft), die Wiederholung endet mit Erfolg
  let bitten = 0;
  const ordner = { server: { type: "imap" }, getFlag: () => false, getTotalMessages: () => 3,
    QueryInterface: () => ({ updateFolderWithListener: (win, l) => { if (++bitten > 1) l.OnStopRunningUrl(null, 0); } }) };
  let ergebnis = null;
  A.update(ordner).then(r => { ergebnis = r; });
  for (let ms = 0; ms < 70000 && !ergebnis; ms += 250) {
    t.mock.timers.tick(250);
    await Promise.resolve();
  }
  assert.equal(ergebnis?.refreshed, "yes");
  assert.equal(bitten, 2);
  // nach dem Ende keine weiteren Bitten
  t.mock.timers.tick(10000);
  assert.equal(bitten, 2);
});
