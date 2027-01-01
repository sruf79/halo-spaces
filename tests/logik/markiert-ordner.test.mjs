// Suchordner „Starred“ und „Send Later“, eigene Suchbegriffe, Kontofarben, Kalender offline (erfundene Konten)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const flach = x => JSON.parse(JSON.stringify(x));
const F = { Drafts: 1, Templates: 2, Queue: 4, Archive: 8, Virtual: 16 };

function umgebung() {
  const l = lade();
  const P = l.CardEnhancer.prototype;
  const angelegt = [];
  const gemeldet = new Map();
  l.context.Ci = {
    nsMsgFolderFlags: F, nsMsgSearchAttrib: { MsgStatus: 1, Custom: 2 }, nsMsgSearchOp: { Is: 0 }, nsMsgMessageFlags: { Marked: 4 },
    nsMsgSearchScope: { offlineMail: 0, onlineManual: 1 }, nsMsgViewFlagsType: { kNone: 0 }, nsIPop3IncomingServer: {},
  };
  const session = { createTerm: () => ({ value: {} }) };
  l.context.Cc = { "@mozilla.org/messenger/searchSession;1": { createInstance: () => session } };
  const lokal = { type: "none", rootFolder: { subFolders: [] } };
  l.context.MailServices = {
    accounts: { localFoldersServer: lokal, accounts: [] },
    filters: { getCustomTerm: id => gemeldet.get(id), addCustomTerm: t => gemeldet.set(t.id, t) },
  };
  l.context.ChromeUtils.generateQI = () => function () {};
  l.context.ChromeUtils.importESModule = () => ({ VirtualFolderHelper: {
    wrapVirtualFolder: f => ({
      get searchFolderURIs() { return f.uris; },
      set searchFolders(s) { f.uris = s.map(x => x.URI).join("|"); f.geschrieben = true; },
    }),
    createNewVirtualFolder: (name, root, scope) => {
      const virtualFolder = { name, uris: scope.map(x => x.URI).join("|"), msgDatabase: { dBFolderInfo: { viewFlags: 1 } } };
      angelegt.push({ name, root, scope: scope.map(x => x.URI) });
      return { virtualFolder };
    },
  } });
  const dieses = Object.create(P);
  return { ...l, P, dieses, angelegt, gemeldet, lokal };
}

test("Markierte: Gmail nur über „Alle Nachrichten“, ohne Entwürfe und Vorlagen", () => {
  const u = umgebung();
  const g = "gmail", a = "anderer";
  const f = (URI, server, flags = 0, parent) => ({ URI, server, flags, parent });
  const liste = [
    f("imap://x%40g@imap.gmail.com/INBOX", g), f("imap://x%40g@imap.gmail.com/[Gmail]/All", g, F.Archive, { name: "[Gmail]" }),
    f("imap://y@imap.example/Archive", a, F.Archive, { name: "[Gmail]" }), f("imap://y@imap.example/Drafts", a, F.Drafts), f("imap://y@imap.example/INBOX", a),
  ];
  u.dieses.searchScope = () => liste;
  assert.deepEqual(flach(u.dieses.starredScope().map(x => x.URI)), [liste[1].URI, liste[2].URI, liste[4].URI]);
});

test("„Starred“ je Konto: nur IMAP, POP ohne globalen Eingang und Exchange; fehlende anlegen, sonst nur abgleichen", () => {
  const u = umgebung();
  const konto = (type, mehr = {}) => {
    const s = { type, key: type, rootFolder: { subFolders: [] }, QueryInterface: () => s, ...mehr };
    return s;
  };
  const imap = konto("imap"), pop = konto("pop3", { deferredToAccount: "global" }), ews = konto("ews"), news = konto("nntp");
  u.context.MailServices.accounts.accounts = [imap, pop, ews, news].map(incomingServer => ({ incomingServer })).concat({});
  assert.deepEqual(flach(u.dieses.starredAccountServers().map(s => s.type)), ["imap", "ews"]);
  u.dieses.starredScope = () => [{ URI: "i1", server: imap }, { URI: "e1", server: ews }];
  assert.equal(u.dieses.accountStarredFolders().length, 0);
  assert.equal(u.angelegt.length, 0);
  assert.equal(u.dieses.accountStarredFolders(true).length, 2);
  assert.deepEqual(flach(u.angelegt.map(x => x.scope)), [["i1"], ["e1"]]);
  const alt = { uris: "alt" };
  imap.rootFolder.subFolders.push(alt);
  u.dieses.isAccountStarredFolder = f => f === alt;
  u.context.MailServices.accounts.accounts = [{ incomingServer: imap }];
  assert.equal(u.dieses.accountStarredFolders()[0], alt);
  assert.equal(alt.uris, "i1");
});

test("Merkordner: „All Starred“ und „Send Later“ liegen in „Lokale Ordner“, angelegt nur auf Wunsch", () => {
  const u = umgebung();
  u.dieses.starredScope = () => [{ URI: "i1" }];
  u.dieses.isStarredFolder = f => f.art === "stern";
  u.dieses.isScheduledFolder = f => f.art === "geplant";
  assert.equal(u.dieses.starredFolder(), null);
  assert.equal(u.dieses.scheduledFolder(), null);
  assert.equal(u.dieses.starredFolder(true).uris, "i1");
  u.dieses.scheduledScope = [{ URI: "g1" }];
  const neu = u.dieses.scheduledFolder(true);
  assert.equal(neu.msgDatabase.dBFolderInfo.viewFlags, 0, "immer einzelne Mails");
  const stern = { art: "stern", uris: "i1" }, geplant = { art: "geplant", uris: "", msgDatabase: { dBFolderInfo: { viewFlags: 0 } } };
  u.lokal.rootFolder.subFolders.push(stern, geplant);
  assert.equal(u.dieses.starredFolder(), stern);
  assert.equal(stern.geschrieben, undefined, "unverändert wird nicht neu geschrieben");
  assert.equal(u.dieses.scheduledFolder(), geplant);
  assert.equal(geplant.uris, "g1");
  u.context.MailServices.accounts.localFoldersServer = null;
  assert.equal(u.dieses.starredFolder(true), null);
  assert.equal(u.dieses.scheduledFolder(true), null);
});

test("Suchbegriffe: „Anhangname“ trifft nur die Treffer der laufenden Suche, „geplant“ wird einmal angemeldet", () => {
  const u = umgebung();
  assert.equal(u.dieses.attachmentTerm(), null);
  u.dieses.setSearchAttach(new Map([[7, [{ id: "<m>", uri: "f" }]]]));
  const kennung = u.dieses.searchAttach.id;
  const term = u.dieses.attachmentTerm({ createTerm: () => ({ value: {} }) });
  assert.equal(term.value.str, kennung);
  const begriff = u.gemeldet.get(term.customId);
  const hdr = { messageKey: 7, messageId: "<m>", folder: { URI: "f" } };
  assert.equal(begriff.match(hdr, kennung), true);
  assert.equal(begriff.match(hdr, "frueher"), false);
  assert.equal(begriff.match({ ...hdr, folder: { URI: "g" } }, kennung), false);
  u.dieses.setSearchAttach(null);
  assert.equal(begriff.match(hdr, u.dieses.searchAttach.id), false);
  assert.notEqual(u.dieses.searchAttach.id, kennung);
  assert.equal(begriff.getAvailable(0), true);
  assert.equal(begriff.getAvailable(9), false);
  const geplant = u.dieses.scheduledTerm();
  const erster = u.gemeldet.get(geplant.customId);
  erster.wrappedJSObject = erster;
  u.dieses.scheduledTerm();
  assert.equal(u.gemeldet.get(geplant.customId), erster);
  assert.equal(erster.match(null), false);
  assert.equal(geplant.value.str, "1");
});

test("Kontofarben: eigene Farbe bleibt, die übrigen nehmen freie aus der Palette", () => {
  const u = umgebung();
  const [erste, zweite] = u.ACCOUNT_PALETTE;
  const s = (prettyName, type = "imap") => ({ prettyName, type, rootFolder: { URI: prettyName } });
  const a = s("A"), b = s("B");
  u.context.MailServices.accounts.accounts = [a, b, a, s("Lokal", "none")].map(incomingServer => ({ incomingServer }));
  u.context.ChromeUtils.importESModule = () => ({ FolderTreeProperties: { getColor: uri => (uri === "B" ? erste : "") } });
  assert.deepEqual(flach([...u.accountColors()]), [["A", zweite], ["B", erste]]);
  u.context.ChromeUtils.importESModule = () => { throw new Error("nicht da"); };
  assert.equal(u.accountColors().size, 0);
});

test("Kalender offline: nur Netzkalender ohne eigene Wahl, nur mit gesetzter Einstellung", () => {
  const u = umgebung();
  const gesetzt = [];
  const k = (id, type, spec, eig = {}) => ({ id, type, uri: { spec }, getProperty: n => eig[n], setProperty: () => gesetzt.push(id) });
  u.context.ChromeUtils.importESModule = () => ({ cal: { manager: { getCalendars: () => [
    k("a", "caldav", "https://x.example/"), k("b", "ics", "file:///y"), k("c", "storage", "moz-storage-calendar://"),
    k("d", "ics", "http://z.example/", { "cache.supported": false }), k("e", "caldav", "https://x.example/", { "cache.always": true }),
    k("f", "caldav", "https://x.example/"),
  ] } } });
  assert.equal(u.enableCalendarOffline(), 0);
  u.prefs.set("extensions.mailcards.calendarOffline", true);
  u.prefs.set("calendar.registry.f.cache.enabled", false);
  assert.equal(u.enableCalendarOffline(), 1);
  assert.deepEqual(gesetzt, ["a"]);
});
