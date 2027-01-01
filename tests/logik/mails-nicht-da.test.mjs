// Wege, auf denen Mails da sind, aber niemand sie sieht: Suchbereich lässt Postfächer aus, Kontoart fehlt,
// Ungelesen-Filter bleibt hängen, Gmail-Ordner werden nicht abgerufen (Attrappen, erfundene Konten)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";
import { el, dokument } from "./dom-attrappe.mjs";

const F = { Virtual: 1, ImapNoselect: 2, Trash: 4, Junk: 8, Inbox: 16, Drafts: 32, Templates: 64, Queue: 128, Archive: 256 };

function umgebung(arten = ["imap"]) {
  const { context } = lade();
  context.Ci = { nsMsgFolderFlags: F };
  const alle = [];
  const konten = arten.map((type, i) => {
    const server = { type, key: `s${i}`, prettyName: `Konto ${type}`, QueryInterface: () => ({ deferredToAccount: "" }) };
    server.rootFolder = { isServer: true, server, flags: 0, URI: `${type}://${i}`, getFlag: () => false };
    alle.push(server.rootFolder);
    return { key: `account${i}`, incomingServer: server };
  });
  const ordner = (i, name, flags = 0, oben = null) => {
    const f = { name, flags, server: konten[i].incomingServer, URI: `${konten[i].incomingServer.rootFolder.URI}/${name}`, parent: oben,
      getFlag: x => !!(flags & x),
      isSpecialFolder: (x, mitOben) => !!(flags & x) || !!(mitOben && oben?.isSpecialFolder(x, true)) };
    alle.push(f);
    return f;
  };
  context.MailServices = { accounts: { accounts: konten, allFolders: alle, localFoldersServer: null,
    getAccount: k => konten.find(a => a.key == k) ?? null },
  folderLookup: { getFolderForURL: u => alle.find(f => f.URI == u) ?? null } };
  const e = Object.create(vm.runInContext("CardEnhancer", context).prototype);
  Object.assign(e, { searchScopeKey: "all", ownsSearch: () => true, isSearchFolder: f => !!f?.suche });
  return { context, e, konten, ordner, alle };
}
const namen = liste => [...liste].map(f => f.name);

test("Suchbereich „alle“: jedes Postfach jeder Kontoart, nur Papierkorb, Spam (samt Unterordnern), Suchordner und leere Hüllen fehlen", () => {
  const arten = ["imap", "pop3", "ews", "graph", "owl", "none"];
  const { e, ordner } = umgebung(arten);
  arten.forEach((a, i) => ordner(i, `Eingang ${a}`, F.Inbox));
  ordner(0, "Archiv", F.Archive);
  ordner(0, "Suche", F.Virtual);
  ordner(0, "[Gmail]", F.ImapNoselect);
  ordner(0, "Spam", F.Junk);
  const papierkorb = ordner(0, "Papierkorb", F.Trash);
  ordner(0, "Gelöschtes Projekt", 0, papierkorb);
  assert.deepEqual(namen(e.searchScope()), [...arten.map(a => `Eingang ${a}`), "Archiv"]);
});

test("Suchbereich: ein Konto nur mit seinen Ordnern, ein gewählter Papierkorb wird selbst durchsucht", () => {
  const { e, ordner, konten } = umgebung(["imap", "pop3"]);
  ordner(0, "A", F.Inbox);
  ordner(1, "B", F.Inbox);
  const weg = ordner(1, "Papierkorb", F.Trash);
  assert.deepEqual(namen(e.searchScope(konten[1].incomingServer.rootFolder)), ["B"]);
  assert.deepEqual(namen(e.searchScope(weg)), ["Papierkorb"]);
});

test("Suchbereich: Konto entfernt oder Ausgangsordner gelöscht – gesucht wird in allen Postfächern statt in keinem", () => {
  const { e, ordner } = umgebung(["imap", "pop3"]);
  ordner(0, "A", F.Inbox);
  ordner(1, "B", F.Inbox);
  const imSuchordner = { gFolder: { suche: true } };
  e.searchScopeKey = "account:account9";
  assert.deepEqual(namen(e.searchScope(e.searchBase(imSuchordner))), ["A", "B"]);
  Object.assign(e, { searchScopeKey: "folder", searchPrevURI: "imap://0/Fort" });
  assert.deepEqual(namen(e.searchScope(e.searchBase(imSuchordner))), ["A", "B"]);
  e.searchPrevURI = "pop3://1/B";
  assert.deepEqual(namen(e.searchScope(e.searchBase(imSuchordner))), ["B"]);
});

// Thunderbird führt Exchange-Konten auch mit der Art „graph“ (nsIMsgIncomingServer.type), halo kennt sie im Kontostatus
const markiertKonten = arten => [...umgebung(arten).e.starredAccountServers()].map(s => s.type);

test("„Markiert“ je Konto: Exchange über EWS bekommt seinen Ordner", () => {
  assert.deepEqual(markiertKonten(["imap", "ews"]), ["imap", "ews"]);
});

const markiertGraph = markiertKonten(["imap", "graph"]); // (außerhalb: nur die Erwartung darf scheitern)
bekannterFehler("„Markiert“ je Konto: Exchange-Konto der Art „graph“ bekommt keinen Ordner", () => {
  assert.deepEqual(markiertGraph, ["imap", "graph"]);
});

// Zeilen im Abschnitt „Search“ der Ordnerliste
function suchzeilen(arten) {
  const { context, e } = umgebung(arten);
  context.accountColor = () => "rot";
  Object.assign(e, { isSearchFolder: () => true, searchOrigin: () => null, hookSearchSectionKeys() {} });
  const gebaut = [];
  const neu = tag => {
    const n = el(tag);
    n.dataset ??= {};
    n.contains = () => false;
    n.querySelector = s => (s == ":scope > ul" ? n.children.find(k => k.tag == "ul") ?? null : null);
    n.replaceChildren = (...k) => n.append(...k);
    gebaut.push(n);
    return n;
  };
  const baum = neu("ul");
  baum.prepend = () => {};
  baum.ownerDocument = { defaultView: {} };
  const doc = dokument({ folderTree: baum });
  doc.createElement = neu;
  e.renderSearchSection({ document: doc, gFolder: {}, browsingContext: {} });
  return gebaut.map(n => n.dataset.mcScope).filter(Boolean);
}

test("Abschnitt „Search“: auch Exchange-Konten (EWS, Owl) lassen sich einzeln durchsuchen", () => {
  assert.deepEqual(suchzeilen(["imap", "ews", "owl"]), ["all", "account:account0", "account:account1", "account:account2"]);
});

const zeilenGraph = suchzeilen(["imap", "graph"]);
bekannterFehler("Abschnitt „Search“: Exchange-Konto der Art „graph“ fehlt als Suchbereich", () => {
  assert.deepEqual(zeilenGraph, ["all", "account:account0", "account:account1"]);
});

test("Ungelesen-Filter: Abschalten von halo.spaces hebt ihn auf, die Liste zeigt wieder alle Mails", () => {
  const { context, e } = umgebung();
  context.Services.prefs.setStringPref("extensions.mailcards.filterBy", "starred,attachment");
  const werte = {};
  const filterer = { visible: false, filterValues: werte,
    clear: () => Object.keys(werte).forEach(k => delete werte[k]), setFilterValue: (k, v) => void (werte[k] = v) };
  let gesucht = null;
  const qfb = { filterer, _filterer: filterer, _showFilterBar() {}, updateSearch: () => (gesucht = { ...werte }) };
  const auf = [];
  const win = { quickFilterBar: qfb, addEventListener() {}, removeEventListener() {},
    commandController: { _callbackCommands: {}, _isCallbackEnabled: {}, registerCallback(n, f) { this._callbackCommands[n] = f; } } };
  e.addWinRestorer = (w, fn) => auf.push(fn);
  e.hookUnreadFilter(win);
  win.commandController._callbackCommands.cmd_toggleQuickFilterBar();
  assert.deepEqual(gesucht, { sticky: true, starred: true, attachment: true });
  assert.equal(e.unreadFilterOn(win), true, "eingeschaltet ist er auch ohne „Ungelesen“ erkennbar");
  auf.forEach(f => f());
  assert.deepEqual(gesucht, {});
});

test("Gmail: Ordner mit Ungelesenem werden abgerufen, offline keiner; ein kaputtes Konto hält die übrigen nicht auf", () => {
  const { context, e } = umgebung();
  context.log = () => {};
  let abruf = null;
  Object.assign(context, { setTimeout: () => 1, clearTimeout() {}, setInterval: fn => ((abruf = fn), 2), clearInterval() {} });
  context.Ci.nsMsgMessageFlags = { Read: 1 };
  context.Ci.nsIFolderListener = { propertyFlagChanged: 1 };
  const geholt = [];
  const f = (name, ungelesen, flags = 0) => ({ getFlag: x => !!(flags & x), getNumUnread: () => ungelesen, updateFolder: () => geholt.push(name) });
  const server = (type, gmail, descendants) => ({ type, QueryInterface: () => ({ isGMailServer: gmail }), rootFolder: { descendants } });
  const kaputt = { type: "imap", QueryInterface() { throw new Error("weg"); } };
  context.MailServices.mailSession = { AddFolderListener() {}, RemoveFolderListener() {} };
  context.MailServices.accounts.allServers = [kaputt, server("imap", false, [f("fremd", 3)]), server("pop3", true, [f("pop", 3)]),
    server("imap", true, [f("Eingang", 2, F.Inbox), f("Arbeit", 2), f("Gelesen", 0), f("Papierkorb", 1, F.Trash), f("Rechnungen", 1)])];
  e.restorers = [];
  context.Services.io.offline = true;
  e.syncGmailLabels();
  abruf();
  assert.deepEqual(geholt, []);
  context.Services.io.offline = false;
  abruf();
  assert.deepEqual(geholt, ["Arbeit", "Rechnungen"]);
});
