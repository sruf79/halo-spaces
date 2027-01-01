// „Archiv“-Konto: die nur lesende Abfrage am IMAP-Server (erfundenes Konto, Thunderbirds Verbindung als Attrappe)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function umgebung({ serverKey = "s1", status = 0, zeilen = [] } = {}) {
  const l = lade();
  const geladen = [];
  l.context.Ci = {};
  l.context.Components = { isSuccessCode: s => s === 0 };
  l.context.ChromeUtils.generateQI = () => function () { return this; };
  l.context.Services.io.newURI = spec => {
    const uri = {
      spec, QueryInterface: () => uri,
      set folder(f) { this.ordner = f; },
      get server() { return { key: serverKey }; },
      RegisterListener: x => (uri.hoerer = x),
    };
    return uri;
  };
  const server = {
    key: "s1", username: "u", hostname: "mail.example", port: 0,
    QueryInterface: () => server,
    GetImapConnectionAndLoadUrl: url => {
      geladen.push(url);
      for (const z of zeilen) {
        url.imapMailFolderSink.NotifySearchHit(null, z);
      }
      url.imapMailFolderSink.andere?.();
      url.hoerer.OnStartRunningUrl();
      url.hoerer.OnStopRunningUrl(url, status);
    },
  };
  const echt = { gerufen: 0, andere() { this.gerufen++; } };
  const folder = { server, QueryInterface() { return { onlineName: "INBOX", hierarchyDelimiter: "/", ...echt, andere: () => echt.gerufen++ }; } };
  const konto = Object.create(l.ArchiveAccount);
  konto.imapSpec = o => `imap://${o.user}@${o.host}:${o.port}/${o.name}`;
  konto.searchUids = z => z.split(" ").map(Number);
  return { ...l, konto, folder, geladen, echt };
}

test("IMAP-Befehl: Treffer der Suche einsammeln, übrige Meldungen an den Ordner durchreichen", async () => {
  const u = umgebung({ zeilen: ["4 7", "7 9"] });
  const hits = new Set();
  assert.equal(await u.konto.runImap(u.folder, "search>UID", "SEARCH DELETED", hits), true);
  assert.deepEqual([...hits], [4, 7, 9]);
  assert.equal(u.geladen[0].spec, "imap://u@mail.example:143/INBOX");
  assert.equal(u.geladen[0].suppressErrorMsgs, true);
  assert.equal(u.echt.gerufen, 1);
});

test("IMAP-Befehl: Fehlschlag, fremde Adresse oder keine Adresse ergeben „nicht gelungen“", async () => {
  const fehl = umgebung({ status: 1 });
  assert.equal(await fehl.konto.runImap(fehl.folder, "liteselect"), false);
  const fremd = umgebung({ serverKey: "s2" });
  assert.equal(await fremd.konto.runImap(fremd.folder, "liteselect"), false);
  assert.equal(fremd.geladen.length, 0);
  const ohne = umgebung();
  ohne.konto.imapSpec = () => null;
  assert.equal(await ohne.konto.runImap(ohne.folder, "liteselect"), false);
});

function uidKonto(antworten, running = null) {
  const l = lade();
  const befehle = [];
  const konto = Object.create(l.ArchiveAccount);
  konto.running = running;
  konto.timers = () => ({ setTimeout: (fn, ms) => setTimeout(fn, 1), clearTimeout });
  konto.runImap = async (folder, befehl, kriterium, hits) => {
    befehle.push(kriterium || befehl);
    return antworten(kriterium || befehl, hits);
  };
  return { konto, befehle };
}

test("Server-UIDs: erst auswählen, dann beide Suchen", async () => {
  const u = uidKonto((k, hits) => {
    (k === "SEARCH UNDELETED" ? [1, 2] : k === "SEARCH DELETED" ? [3] : []).forEach(uid => hits.add(uid));
    return true;
  });
  const r = await u.konto.serverUids({});
  assert.deepEqual([[...r.live], [...r.deleted]], [[1, 2], [3]]);
  assert.deepEqual(u.befehle, ["liteselect", "SEARCH UNDELETED", "SEARCH DELETED"]);
});

test("Server-UIDs: null, wenn eine Abfrage scheitert, abgebrochen wird oder zu lange dauert", async () => {
  const ohneAuswahl = uidKonto(() => false);
  assert.equal(await ohneAuswahl.konto.serverUids({}), null);
  assert.deepEqual(ohneAuswahl.befehle, ["liteselect"], "keine Suche: sie räumte am Server auf");
  assert.equal(await uidKonto(k => k !== "SEARCH DELETED").konto.serverUids({}), null);
  assert.equal(await uidKonto(() => new Promise(() => {})).konto.serverUids({}, 0), null);
  assert.equal(await uidKonto(() => new Promise(() => {}), { stop: true }).konto.serverUids({}), null);
  assert.equal(await uidKonto(() => Promise.reject(new Error("weg"))).konto.serverUids({}), null);
  assert.equal(await uidKonto(() => { throw new Error("weg"); }).konto.serverUids({}), null);
});
