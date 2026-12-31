// Vorschautext nachladen, Treffer aus Gloda (Text, Kontakt, Anhang) und „gibt es markierte Mails“ (erfundene Daten)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function umgebung(prefs) {
  const l = lade({ prefs });
  const P = l.CardEnhancer.prototype;
  const timer = [];
  l.context.setTimeout = (fn, ms) => timer.push({ fn, ms });
  l.context.clearTimeout = () => {};
  return { ...l, P, timer };
}
const flach = x => JSON.parse(JSON.stringify(x));

function mail(key, mehr = {}) {
  const eigenschaften = {};
  const folder = {
    URI: "imap://a@mail.example/INBOX",
    server: { type: "imap" },
    getFlag: () => false,
    msgDatabase: { containsKey: () => true },
  };
  return {
    messageKey: key, folder,
    getStringProperty: n => eigenschaften[n] || "",
    setStringProperty: (n, v) => { eigenschaften[n] = v; },
    ...mehr,
  };
}

test("Vorschau: höchstens zwei Abrufe zugleich, Text wird gespeichert, ohne Offline-Kopie nicht vom Server", () => {
  const u = umgebung();
  const abrufe = [];
  u.context.MsgHdrToMimeMessage = (hdr, _, ruf, nurLokal) => abrufe.push({ hdr, ruf, nurLokal });
  const fertig = [];
  let aufgefrischt = 0;
  const lokal = mail(3);
  lokal.folder.server.type = "pop3";
  const dieses = {
    scrollingRecently: () => false, fullActive: 0, fullQueue: [mail(1), mail(2), lokal],
    requested: { done: (k, ok) => fertig.push(ok) }, stats: { full: { ok: 0, empty: 0, nomime: 0, error: 0 } },
    refreshPreviews: () => aufgefrischt++, statsLogged: false,
  };
  dieses.pumpFull = () => u.P.pumpFull.call(dieses);
  dieses.pumpFull();
  assert.equal(abrufe.length, 2);
  assert.equal(abrufe[0].nurLokal, false);
  abrufe[0].ruf(abrufe[0].hdr, { coerceBodyToPlaintext: () => "Guten Tag aus dem Test" });
  assert.equal(abrufe[0].hdr.getStringProperty("preview"), "Guten Tag aus dem Test");
  assert.equal(abrufe.length, 3, "der nächste rückt nach");
  assert.equal(abrufe[2].nurLokal, true);
  abrufe[1].ruf(abrufe[1].hdr, null);
  abrufe[2].ruf(abrufe[2].hdr, { coerceBodyToPlaintext: () => "" });
  assert.deepEqual(flach(dieses.stats.full), { ok: 1, empty: 1, nomime: 1, error: 0 });
  assert.deepEqual(fertig, [true, false, false]);
  assert.equal(aufgefrischt, 3);
  assert.equal(dieses.fullActive, 0);
  // der Zeitablauf nach dem Ende zählt nicht noch einmal
  for (const t of u.timer.filter(t => t.ms === 20000)) {
    t.fn();
  }
  assert.equal(dieses.fullActive, 0);
});

test("Vorschau: während des Scrollens nur vormerken; vorhandener Text und verschwundene Mails ohne Abruf", () => {
  const u = umgebung();
  u.context.MsgHdrToMimeMessage = () => assert.fail("kein Abruf erwartet");
  const fertig = [];
  const mitText = mail(1);
  mitText.setStringProperty("preview", "schon da");
  const weg = mail(2);
  weg.folder.msgDatabase.containsKey = () => false;
  const dieses = {
    scrollingRecently: () => true, fullActive: 0, fullQueue: [mitText, weg], requested: { done: (k, ok) => fertig.push(ok) },
    stats: {}, statsLogged: true,
  };
  u.P.pumpFull.call(dieses);
  assert.equal(u.timer.at(-1).ms, 250);
  assert.equal(dieses.fullQueue.length, 2);
  dieses.scrollingRecently = () => false;
  u.P.pumpFull.call(dieses);
  assert.deepEqual(fertig, [true, true]);
});

test("Vorschau: scheitert der Abruf, zählt er als Fehler und der Platz wird frei", () => {
  const u = umgebung();
  u.context.MsgHdrToMimeMessage = () => { throw new Error("kaputt"); };
  const fertig = [];
  const dieses = {
    scrollingRecently: () => false, fullActive: 0, fullQueue: [mail(1)], requested: { done: (k, ok) => fertig.push(ok) },
    stats: { full: { error: 0 } }, refreshPreviews() {}, statsLogged: true, pumpFull() {},
  };
  u.P.pumpFull.call(dieses);
  assert.equal(dieses.stats.full.error, 1);
  assert.equal(dieses.fullActive, 0);
  assert.deepEqual(fertig, [false]);
});

function gloda(u, { personen = [], treffer = [] }) {
  const fragen = [];
  u.context.ChromeUtils.importESModule = () => ({
    GlodaConstants: { NOUN_MESSAGE: 1, NOUN_IDENTITY: 2 },
    Gloda: {
      newQuery: art => {
        const q = {
          art, aufrufe: [],
          kind: (...a) => q.aufrufe.push(["kind", ...a]), value: (...a) => q.aufrufe.push(["value", ...a]),
          fulltextMatches: (...a) => q.aufrufe.push(["text", ...a]), involves: (...a) => q.aufrufe.push(["involves", ...a]),
          orderBy() {}, limit() {},
          getCollection: l => l.onQueryCompleted({ items: art === 2 ? personen : treffer }),
        };
        fragen.push(q);
        return q;
      },
    },
  });
  return fragen;
}

test("Suche über Gloda: Wortfolge mit offenem Ende, Treffer je Postfach", async () => {
  const u = umgebung();
  const fragen = gloda(u, { treffer: [{ folderURI: "f1", messageKey: 0 }, { folderURI: "f1", messageKey: 7 }, { folderURI: "f2", messageKey: 3 },
    { folderURI: null, messageKey: 4 }, { folderURI: "f2", messageKey: null }] });
  const r = await u.P.glodaHits.call({}, ' "erste* rechn ');
  assert.deepEqual(fragen[0].aufrufe, [["text", '"erste rechn*"']]);
  assert.deepEqual(flach([...r]), [["f1", [0, 7]], ["f2", [3]]]);
  assert.equal(await u.P.glodaHits.call({}, ' "* '), null);
});

test("Suche über Gloda: Kontakt über seine Adressen, ohne Treffer oder mit Fehler null", async () => {
  const u = umgebung();
  const fragen = gloda(u, { personen: ["p1", "p2"], treffer: [{ folderURI: "f", messageKey: 1 }] });
  const r = await u.P.glodaHits.call({}, "", ["Anna@Firma.example"]);
  assert.deepEqual(fragen[0].aufrufe, [["kind", "email"], ["value", "anna@firma.example"]]);
  assert.deepEqual(fragen[1].aufrufe, [["involves", "p1", "p2"]]);
  assert.equal(r.get("f").length, 1);
  gloda(u, { personen: [] });
  assert.equal(await u.P.glodaHits.call({}, "", ["a@firma.example"]), null);
  u.context.ChromeUtils.importESModule = () => { throw new Error("ohne Gloda"); };
  assert.equal(await u.P.glodaHits.call({}, "x"), null);
});

test("Gloda-Treffer in den Suchordner: nur vorhandene Mails, sortiert und einmal", () => {
  const u = umgebung();
  const gemerkt = [];
  const f = (uri, hat, kaputt) => ({
    URI: uri,
    get msgDatabase() {
      if (kaputt) {
        throw new Error("Datenbank zu");
      }
      return { containsKey: k => hat.includes(k), refreshCache: (s, keys) => gemerkt.push([uri, s, keys]) };
    },
  });
  const hits = new Map([["a", [9, 2, 9, 5]], ["b", [1]], ["c", [1]]]);
  const n = u.P.glodaSeed.call({}, { URI: "suche" }, hits, [f("a", [2, 9]), f("b", []), f("c", [1], true), f("d", [1])]);
  assert.equal(n, 2);
  assert.deepEqual(flach(gemerkt), [["a", "suche", [2, 9]]]);
  assert.equal(u.P.glodaSeed.call({}, { URI: "suche" }, null, []), 0);
});

test("Anhangsuche: Vorauswahl mit LIKE je Wort, Umlaute nur in der Nachprüfung", () => {
  const u = umgebung();
  const gebunden = [];
  let sql = "";
  u.context.ChromeUtils.importESModule = () => ({
    GlodaDatastore: { asyncConnection: { createAsyncStatement: s => { sql = s; return { bindByIndex: (i, p) => gebunden.push([i, p]) }; } } },
  });
  u.P.attachmentStatement.call({}, ["Rechnung 2026", "Übersicht"]);
  assert.deepEqual(flach(gebunden), [[0, "%rechnung%"], [1, "%2026%"]]);
  assert.match(sql, /LIKE \?1 ESCAPE '\/' AND messagesText\.attachmentNames LIKE \?2/);
});

test("Anhangsuche: Zeilen nachprüfen; abgeschaltet, abgebrochen oder gescheitert gibt es keine Treffer", async () => {
  const u = umgebung();
  u.context.Ci = { mozIStorageStatementCallback: { REASON_FINISHED: 0 } };
  const zeile = werte => ({ getResultByIndex: i => werte[i] });
  let rueckruf, abgebrochen = 0;
  const dieses = {
    glodaEnabled: () => true,
    attachmentStatement: () => ({ executeAsync: cb => { rueckruf = cb; return { cancel: () => abgebrochen++ }; }, finalize() {} }),
  };
  let p = u.P.attachmentHits.call(dieses, ["rechnung"]);
  const zeilen = [zeile(["f1", 4, "<a>", "Rechnung_4.pdf"]), zeile(["f2", 4, "<b>", "bild.png\nrechnung.pdf"]), zeile(["f1", 5, "<c>", "foto.jpg"])];
  rueckruf.handleResult({ getNextRow: () => zeilen.shift() });
  rueckruf.handleCompletion(0);
  assert.deepEqual(flach([...await p]), [[4, [{ uri: "f1", id: "<a>" }, { uri: "f2", id: "<b>" }]]]);
  assert.equal(dieses.cancelAttachmentQuery, null);

  p = u.P.attachmentHits.call(dieses, ["rechnung"]);
  dieses.cancelAttachmentQuery();
  rueckruf.handleCompletion(3);
  assert.equal((await p).size, 0);
  assert.equal(abgebrochen, 1);

  p = u.P.attachmentHits.call(dieses, ["rechnung"]);
  rueckruf.handleResult({ getNextRow: () => { throw new Error("Zeile kaputt"); } });
  rueckruf.handleError({ message: "Fehler" });
  rueckruf.handleCompletion(0);
  assert.equal((await p).size, 0);

  assert.equal((await u.P.attachmentHits.call({ glodaEnabled: () => false }, ["x"])).size, 0);
  assert.equal((await u.P.attachmentHits.call({ glodaEnabled: () => true, attachmentStatement: () => { throw new Error("keine Datenbank"); } }, ["x"])).size, 0);
});

test("Markierte Mails zählen: während eines Laufs gestellte Fragen folgen danach", () => {
  const u = umgebung();
  const laeufe = [];
  u.context.Ci = { nsIMsgSearchSession: { allNotifications: 1 }, nsMsgSearchScope: { offlineMail: 0 } };
  u.context.Cc = { "@mozilla.org/messenger/searchSession;1": { createInstance: () => ({
    addScopeTerm() {}, appendTerm() {}, search() {}, registerListener: l => laeufe.push(l),
  }) } };
  const dieses = { starredScope: () => ["ordner"], starredTerm: () => ({}) };
  dieses.countStarred = done => u.P.countStarred.call(dieses, done);
  const ergebnisse = [];
  dieses.countStarred(() => ergebnisse.push("eins " + dieses.starredAny));
  dieses.countStarred(() => ergebnisse.push("zwei " + dieses.starredAny));
  assert.equal(laeufe.length, 1);
  laeufe[0].onSearchHit();
  laeufe[0].onSearchDone();
  assert.equal(laeufe.length, 2);
  laeufe[1].onSearchDone();
  assert.deepEqual(ergebnisse, ["eins true", "zwei false"]);
  dieses.starredScope = () => [];
  dieses.countStarred(() => ergebnisse.push("leer " + dieses.starredAny));
  assert.equal(ergebnisse.at(-1), "leer false");
});
