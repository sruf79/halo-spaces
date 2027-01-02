// Mailkarten mit Attrappen: Vorschauzeilen, Absender und Ort in der Trefferzeile, Markierung im Suchordner,
// Suchordner erkennen und anlegen, Suche beginnen, übernehmen und beenden
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el, dokument } from "./dom-attrappe.mjs";

const VIRTUELL = 0x20, INBOX = 0x1000;

function umgebung({ prefs = {} } = {}) {
  const l = lade({ prefs });
  const lokal = { isServer: true };
  const server = { type: "none" };
  const gespeichert = [];
  const std = { incomingServer: { rootFolder: { getFolderWithFlags: f => (f === INBOX ? { URI: "inbox" } : null) } } };
  l.context.Ci = { nsMsgFolderFlags: { Virtual: VIRTUELL, Inbox: INBOX }, nsMsgViewSortType: {} };
  l.context.MailServices = { accounts: { localFoldersServer: server, defaultAccount: std },
    folderLookup: { getFolderForURL: u => (u === "kaputt" ? (() => { throw new Error("weg"); })() : u.startsWith("gut") ? { URI: u } : null) },
    headerParser: { parseDecodedHeader: a => a.split(",").map(t => { const m = t.match(/^\s*(.*?)\s*<(.*)>\s*$/); return m ? { name: m[1], email: m[2] } : { name: "", email: t.trim() }; }) } };
  const proto = vm.runInContext("EnhancerMailkarten", l.context).prototype;
  const e = { __proto__: proto, gespeichert };
  const ordner = (name, o = {}) => ({ name, URI: name, parent: lokal, server, getFlag: f => f === VIRTUELL && o.virtuell !== false, ...o });
  const namen = Object.fromEntries(["SEARCH_FOLDER_NAME", "STARRED_FOLDER_NAME", "SCHEDULED_FOLDER_NAME", "STYLE_ID", "PREVIEW_PREF", "CSS"]
    .map(n => [n, vm.runInContext(n, l.context)]));
  return { ...l, e, ordner, server, namen };
}

test("Besondere Ordner: nur der virtuelle Ordner direkt unter „Lokale Ordner“ zählt, Markiert auch je Konto", () => {
  const { e, ordner, namen } = umgebung();
  for (const [fn, name] of [["isSearchFolder", namen.SEARCH_FOLDER_NAME], ["isStarredFolder", namen.STARRED_FOLDER_NAME], ["isScheduledFolder", namen.SCHEDULED_FOLDER_NAME]]) {
    assert.equal(e[fn](ordner(name)), true, fn);
    assert.equal(e[fn](null), false, fn);
    assert.equal(e[fn](ordner("anders")), false, fn);
    assert.equal(!!e[fn](ordner(name, { virtuell: false })), false, fn);
    assert.equal(!!e[fn](ordner(name, { parent: { isServer: false } })), false, fn);
    assert.equal(e[fn](ordner(name, { server: {} })), false, fn);
    assert.equal(e[fn](ordner(name, { getFlag() { throw new Error("weg"); } })), false, fn);
  }
  const s = namen.STARRED_FOLDER_NAME;
  assert.equal(e.isAccountStarredFolder(ordner(s, { server: {} })), true);
  assert.equal(e.isAccountStarredFolder(ordner(s)), false);
  assert.equal(e.isAccountStarredFolder(ordner("anders", { server: {} })), false);
});

test("Einheitliche Ordner: virtuell oder unter „Smart Mailboxes“; ohne Ordner und im Fehlerfall auch", () => {
  const { e, ordner } = umgebung();
  const o = (URI, virtuell) => ordner("x", { URI, virtuell });
  assert.equal(e.isUnifiedFolder(null), true);
  assert.equal(!!e.isUnifiedFolder(o("imap://a/INBOX", false)), false);
  assert.equal(!!e.isUnifiedFolder(o("imap://a/INBOX", true)), true);
  assert.equal(e.isUnifiedFolder(o("mailbox://smart%20mailboxes/Inbox", false)), true);
  assert.equal(e.isUnifiedFolder(o("mailbox://Smart%20Mailboxes", false)), true);
  assert.equal(e.isUnifiedFolder({ getFlag() { throw new Error("weg"); } }), true);
});

test("Suchordner: vorhandenen finden, nur auf Wunsch anlegen, ohne „Lokale Ordner“ keiner", () => {
  const { e, ordner, namen, context } = umgebung();
  const vorhanden = ordner(namen.SEARCH_FOLDER_NAME);
  const root = { subFolders: [ordner("anders"), vorhanden] };
  context.MailServices.accounts.localFoldersServer.rootFolder = root;
  const angelegt = [];
  context.ChromeUtils = { importESModule: () => ({ VirtualFolderHelper: { createNewVirtualFolder: (...a) => { angelegt.push(a[0]); return { virtualFolder: "neu" }; } } }) };
  e.searchScope = () => [];
  assert.equal(e.searchFolder(), vorhanden);
  assert.equal(e.searchFolder(true), vorhanden);
  root.subFolders.pop();
  assert.equal(e.searchFolder(), null);
  assert.equal(e.searchFolder(true), "neu");
  assert.deepEqual(angelegt, [namen.SEARCH_FOLDER_NAME]);
  context.MailServices.accounts.localFoldersServer = null;
  assert.equal(e.searchFolder(true), null);
});

function suche() {
  const u = umgebung();
  const fenster = [];
  u.context.Services.wm = { getEnumerator: () => fenster };
  const neu = (id, mode = "mail3PaneTab") => {
    const tab = { mode: { name: mode }, chromeBrowser: { browsingContext: { id }, contentWindow: { browsingContext: { id } } } };
    const tabmail = { tabInfo: [tab], currentAbout3Pane: tab.chromeBrowser.contentWindow };
    const w = { document: { getElementById: () => tabmail }, tabmail, tab };
    fenster.push(w);
    return w;
  };
  return { ...u, fenster, neu };
}

test("Laufende Suche: ihre Liste wiederfinden; ist sie weg, vergessen; Filter nur für diese Liste", () => {
  const { e, neu } = suche();
  const w1 = neu(1), w2 = neu(2), post = neu(3, "calendar");
  Object.assign(e, { searchViewId: null, mailSearchFilters: ["von"] });
  assert.equal(e.searchView(), null);
  assert.equal(e.ownsSearch(w1.tabmail.currentAbout3Pane), true);
  e.searchViewId = 2;
  assert.equal(e.searchView().a3, w2.tab.chromeBrowser.contentWindow);
  assert.equal(e.searchView().top, w2);
  assert.equal(e.ownsSearch(w1.tabmail.currentAbout3Pane), false);
  assert.equal(e.ownsSearch(null), false);
  assert.deepEqual([...e.searchFiltersIn(w2)], ["von"]);
  assert.deepEqual([...e.searchFiltersIn(w1)], []);
  e.mailSearchFilters = undefined;
  assert.deepEqual([...e.searchFiltersIn(w2)], []);
  e.searchViewId = 3;
  assert.equal(e.searchView(), null);
  assert.equal(e.searchViewId, null);
  assert.equal(post.tab.mode.name, "calendar");
});

test("Suche vergessen: Begriff, Filter, Bereich und Anhangsuche zurück, laufende Abfrage abgebrochen", () => {
  const { e } = umgebung();
  let ab = 0;
  Object.assign(e, { cancelAttachmentQuery: () => ab++, searchAttach: {}, searchViewId: 1, mailSearchTerm: "x", mailSearchFilters: [1], searchAllMailboxes: true, searchScopeKey: "folder", searchRun: {} });
  e.forgetSearch();
  assert.deepEqual([ab, e.searchAttach, e.searchViewId, e.mailSearchTerm, [...e.mailSearchFilters], e.searchAllMailboxes, e.searchScopeKey, e.searchRun], [1, null, null, "", [], false, "all", null]);
});

test("Suche beenden: aus dem Suchordner zurück zum vorherigen Ordner, sonst in den Posteingang", () => {
  for (const [vorher, imSuchordner, ziel] of [["gut/a", true, "gut/a"], ["kaputt", true, "inbox"], [null, true, "inbox"], ["fort", true, "inbox"], ["gut/a", false, null]]) {
    const { e, ordner, namen } = umgebung();
    const weg = [], gezeigt = [];
    let kopf = 0;
    Object.assign(e, { searchPrevURI: vorher, updateListHeader: () => kopf++ });
    const a3 = { gFolder: imSuchordner ? ordner(namen.SEARCH_FOLDER_NAME) : ordner("INBOX", { virtuell: false }),
      displayFolder: u => gezeigt.push(u), document: { documentElement: { removeAttribute: a => weg.push(a) } } };
    e.endSearch({}, a3);
    assert.deepEqual(gezeigt, ziel ? [ziel] : [], String(vorher));
    assert.deepEqual(weg, ["mc-search-stage", "mc-search-gloda"]);
    assert.equal(kopf, 1);
  }
});

test("Suche in anderer Liste übernehmen: die alte wird beendet, ein sichtbares altes Suchfeld geleert", () => {
  for (const sichtbar of [true, false]) {
    const { e, neu } = suche();
    const alt = neu(1), jetzt = neu(2);
    const tat = [];
    alt.clearTimeout = () => tat.push("uhr");
    alt.__mcSearchSettle = () => tat.push("ruhe");
    if (!sichtbar) {
      alt.tabmail.currentAbout3Pane = {};
    }
    Object.assign(e, { searchViewId: 1, endSearch: () => { tat.push("ende"); e.searchViewId = null; }, closeSearchSuggest: () => tat.push("zu"),
      searchFieldBar: () => ({ overrideSearchTerm: t => tat.push(`feld:${t}`) }), renderSearchCaps: () => tat.push("kapseln") });
    e.takeSearch(jetzt.tab.chromeBrowser.contentWindow);
    assert.deepEqual(tat, sichtbar ? ["ende", "uhr", "zu", "feld:", "kapseln", "ruhe"] : ["ende"]);
    assert.equal(e.searchViewId, 2);
    e.takeSearch(jetzt.tab.chromeBrowser.contentWindow);
    assert.equal(tat.length, sichtbar ? 6 : 1);
  }
});

test("Suchbereich wechseln: nur bei anderem Bereich neu suchen", () => {
  const { e } = umgebung();
  const laeufe = [];
  Object.assign(e, { mailSearchTerm: "q", mailSearch: (_t, q) => laeufe.push([q, e.searchScopeKey, e.searchAllMailboxes, e.searchScopeChanged]) });
  e.setSearchScope({}, "all");
  assert.equal(laeufe.length, 0);
  e.setSearchScope({}, "folder");
  e.setSearchScope({}, "folder");
  e.searchAllMailboxes = true;
  e.setSearchScope({}, "folder");
  assert.deepEqual(laeufe, [["q", "folder", false, true], ["q", "folder", false, true]]);
});

test("Gruppierte Trefferliste: neue Bedingungen nur im Suchordner mit laufender Suche, Zwischenspeicher vorher leeren", () => {
  const { e, ordner, namen, context } = umgebung();
  const tat = [];
  context.ChromeUtils = { importESModule: () => ({ VirtualFolderHelper: { wrapVirtualFolder: () => ({ searchFolders: ["f"] }) } }) };
  let bedingungen = "neu";
  Object.assign(e, { searchViewTerms: () => bedingungen, clearSearchCache: (_f, s) => tat.push(`leer:${s}`) });
  const win = { gFolder: ordner(namen.SEARCH_FOLDER_NAME), gViewWrapper: { search: {} } };
  e.searchGroupView(win);
  assert.equal(win.gViewWrapper.search.virtualFolderTerms, "neu");
  assert.deepEqual(tat, ["leer:f"]);
  bedingungen = null;
  e.searchGroupView(win);
  assert.deepEqual(tat, ["leer:f"]);
  bedingungen = "neu";
  e.searchGroupView({ gFolder: ordner("INBOX"), gViewWrapper: { search: {} } });
  e.searchGroupView({ gFolder: win.gFolder, gViewWrapper: {} });
  assert.deepEqual(tat, ["leer:f"]);
});

test("Zeilenstil: Vorschauhöhe nach Zeilenzahl, ohne Vorschau keine Antwortzeile, ohne Fotos schmales Raster", () => {
  const { e, namen } = umgebung();
  const stil = (previewLines, contactPhotos) => Object.assign(e, { previewLines, contactPhotos }).cardStyle().slice(namen.CSS.length);
  assert.match(stil(2, true), /line-clamp: 2; min-height: calc\(32px/);
  assert.match(stil(2, true), /line-clamp: 3; min-height: calc\(48px/);
  assert.equal(stil(2, true).includes("grid-template-columns"), false);
  assert.equal(stil(0, true).includes("thread-children"), false);
  assert.equal(stil(2, false).includes("grid-template-columns: 16px"), true);
});

test("Vorschauzeilen umstellen: 0 bis 4; bei 0 verschwinden die Zeilen, die Liste rechnet die Höhe neu", () => {
  const { e, context, namen } = umgebung();
  let wert = 9;
  context.Services.prefs.getIntPref = () => wert;
  const style = {}, weg = [];
  let neu = 0;
  e.windows = [{ document: { getElementById: id => (id === namen.STYLE_ID ? style : null), querySelectorAll: () => [{ remove: () => weg.push(1) }] },
    threadPane: { updateThreadItemSize: () => neu++ } }, { get document() { throw new Error("zu"); } }];
  Object.assign(e, { previewLines: 1, contactPhotos: true });
  e.applyPreviewLines();
  assert.deepEqual([e.previewLines, neu, weg.length], [4, 1, 0]);
  assert.match(style.textContent, /line-clamp: 4;/);
  e.applyPreviewLines();
  assert.equal(neu, 1);
  wert = -3;
  e.applyPreviewLines();
  assert.deepEqual([e.previewLines, neu, weg.length], [0, 2, 1]);
});

function zeile({ text = "", own = null, ordnerView = null } = {}) {
  const el = { textContent: text, title: "" };
  return { el, row: { querySelector: s => (s === ".thread-card-row .sender" ? el : null), view: { getMsgHdrAt: () => { if (own === "weg") throw new Error("weg"); return own; } }, _index: 0,
    ownerDocument: { defaultView: { gFolder: ordnerView } } } };
}

test("Absender der Karte: Name statt Adresse; bei der neuesten Antwort einer Unterhaltung immer ihrer", () => {
  const { e, ordner, namen } = umgebung();
  const hdr = { mime2DecodedAuthor: "Ada Lovelace <ada@example.invalid>", author: "Ada Lovelace <ada@example.invalid>", messageKey: 2, folder: { URI: "a" } };
  const lauf = o => { const z = zeile(o); e.fillSender(z.row, hdr); return z.el; };
  assert.equal(lauf({ text: "ada@example.invalid", own: hdr }).textContent, "Ada Lovelace");
  assert.equal(lauf({ text: "ada@example.invalid", own: "weg" }).textContent, "Ada Lovelace");
  assert.equal(lauf({ text: "Jemand anderes", own: hdr }).textContent, "Jemand anderes");
  const andere = lauf({ text: "Jemand anderes", own: { messageKey: 1, folder: { URI: "a" } } });
  assert.deepEqual([andere.textContent, andere.title], ["Ada Lovelace", "Ada Lovelace"]);
  assert.equal(lauf({ text: "Jemand anderes", own: { messageKey: 2, folder: { URI: "b" } } }).textContent, "Ada Lovelace");
  assert.equal(lauf({ text: "Jemand anderes", own: { messageKey: 2, folder: { URI: "a" } } }).textContent, "Jemand anderes");
  const geplant = lauf({ text: "Ich", own: hdr, ordnerView: ordner(namen.SCHEDULED_FOLDER_NAME) });
  assert.equal(geplant.textContent, "Ada Lovelace");
  e.fillSender({ querySelector: () => null }, hdr);
});

test("Ort der Mail nur im Suchordner: Ordner und Konto, sonst wird die Angabe entfernt", () => {
  const { e, ordner, namen } = umgebung();
  let loc = null;
  const info = { querySelector: () => loc, prepend: s => (loc = s) };
  const row = { querySelector: () => info };
  const doc = { createElement: () => ({ textContent: "", remove: () => (loc = null) }) };
  const win = { gFolder: ordner(namen.SEARCH_FOLDER_NAME), document: doc };
  const folder = { prettyName: "Archiv", localizedName: "Archiv", name: "Archiv", flags: 0, server: { type: "imap", prettyName: "Konto A" }, getFlag: () => false, isSpecialFolder: () => false };
  e.fillLocation(win, row, { folder });
  assert.equal(loc.textContent, "Archiv – Konto A");
  assert.equal(loc.title, "Archiv – Konto A");
  const erste = loc;
  e.fillLocation(win, row, { folder: { ...folder, server: { get type() { throw new Error("weg"); } } } });
  assert.equal(loc, erste);
  assert.equal(loc.textContent, "Archiv");
  e.fillLocation({ ...win, gFolder: ordner("INBOX") }, row, { folder });
  assert.equal(loc, null);
  e.fillLocation(win, { querySelector: () => null }, { folder });
  e.fillLocation(win, row, null);
  assert.equal(loc, null);
});

test("Treffer in der Adresse: bei einem Absender der ganze Name, bei mehreren nur die getroffenen", () => {
  const { e } = umgebung();
  const hdr = s => ({ author: s, mime2DecodedAuthor: s, recipients: s, mime2DecodedRecipients: s, ccList: "", mime2DecodedCcList: "" });
  const el = { textContent: "Anzeige" };
  const namen = (h, term, aus) => [...e.addressHitNames(el, h, aus, term)];
  assert.deepEqual(namen(hdr("Ada <ada@example.invalid>"), " ADA ", false), ["Anzeige"]);
  assert.deepEqual(namen(hdr("Ada <ada@example.invalid>"), "a", false), []);
  assert.deepEqual(namen(hdr("Ada <ada@example.invalid>"), "bob", false), []);
  assert.deepEqual(namen(null, "ada", false), []);
  assert.deepEqual(namen(hdr("Ada <ada@x.invalid>, Bob <bob@y.invalid>"), "y.inv", true), ["Bob", "Bob"]);
});

// ---- weitere Fälle gleichnamiger Datei aus anderem Zweig 1 (eigener Block)
{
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
}

// ---- weitere Fälle gleichnamiger Datei aus anderem Zweig 2 (eigener Block)
{
const neu = () => {
  const g = lade();
  const m = Object.create(vm.runInContext("CardEnhancer", g.context).prototype);
  m.auf = [];
  m.addWinRestorer = (win, f) => m.auf.push(f);
  return { g, c: g.context, m };
};
const j = x => JSON.parse(JSON.stringify(x));
const alle = n => n.children.flatMap(k => [k, ...alle(k)]);

// Element, das die wenigen Selektoren des Abschnitts selbst beantwortet
function knoten(tag) {
  const e = el(tag, { dataset: {}, className: "", fokus: 0 });
  e.focus = () => e.fokus++;
  e.querySelector = s => {
    if (s == ':scope > li[data-mode="mc-search"]') return e.children.find(k => k.dataset.mode == "mc-search") ?? null;
    if (s == ":scope > ul") return e.children.find(k => k.tag == "ul") ?? null;
    if (s == ":scope > li[mc-current]") return e.children.find(k => k.hasAttribute("mc-current")) ?? null;
    return null;
  };
  e.querySelectorAll = s => (s == ":scope > ul > li.mc-search-row" ? e.querySelector(":scope > ul").children : []);
  e.prepend = k => { e.append(k); e.children.unshift(e.children.pop()); };
  e.contains = o => alle(e).includes(o);
  e.replaceChildren = (...k) => { e.children.length = 0; e.append(...k); };
  Object.defineProperty(e, "firstElementChild", { get: () => e.children[0] ?? null });
  e.closest = () => (e.className.includes("mc-search-row") ? e : null);
  return e;
}

function abschnitt({ suche = true, ursprung = null } = {}) {
  const { c, m } = neu();
  c.appleFolderName = f => f.name;
  c.localFoldersName = () => "Lokal";
  c.accountColor = n => `farbe-${n}`;
  c.MailServices = { accounts: { accounts: [
    { key: "a1", incomingServer: { type: "imap", prettyName: "Firma" } },
    { key: "a2", incomingServer: { type: "rss", prettyName: "News" } },
    { key: "a3", incomingServer: null },
    { key: "a4", incomingServer: { type: "none", prettyName: "Local Folders" } },
  ] } };
  m.isSearchFolder = () => zustand.suche;
  m.searchOrigin = () => zustand.ursprung;
  m.isUnifiedFolder = f => !!f.unified;
  const gewaehlt = [];
  m.setSearchScope = (top, key) => gewaehlt.push(key);
  const zustand = { suche, ursprung };
  const tree = knoten("ul");
  const doc = dokument({ folderTree: tree });
  doc.createElement = tag => knoten(tag);
  tree.ownerDocument = { defaultView: {} };
  const a3 = { document: doc, gFolder: {}, browsingContext: { topChromeWindow: "top" }, folderPane: { getRowForFolder: () => ({ dataset: { folderType: "sent" } }) } };
  const zeilen = () => tree.children[0].querySelector(":scope > ul").children;
  return { m, c, tree, doc, a3, zustand, gewaehlt, zeilen, lauf: () => m.renderSearchSection(a3) };
}

test("Abschnitt „Search“: alle Postfächer, Konten mit Farbe, lokale Ordner; RSS und kontolose fehlen", () => {
  const a = abschnitt();
  a.lauf();
  const [section] = a.tree.children;
  assert.equal(section.dataset.mode, "mc-search");
  assert.deepEqual(a.zeilen().map(l => l.dataset.mcScope), ["all", "account:a1", "account:a4"]);
  assert.deepEqual(a.zeilen().map(l => alle(l).find(k => k.className == "name").textContent), ["All Mailboxes", "Firma", "Lokal"]);
  assert.equal(a.zeilen()[1].style.getPropertyValue("--mc-acc"), "farbe-Firma");
  assert.equal(a.zeilen()[2].style.getPropertyValue("--mc-acc"), "");
  assert.deepEqual(a.zeilen().map(l => l.hasAttribute("mc-search-account")), [false, true, true]);
  assert.deepEqual(a.zeilen().map(l => l.getAttribute("aria-selected")), ["true", "false", "false"]);
});

test("Abschnitt: Ausgangsordner als eigene Zeile, nicht beim Sammelordner oder Konto selbst", () => {
  for (const [ursprung, soll] of [[{ name: "Gesendet", URI: "u" }, ["Gesendet", "sent"]], [{ name: "Alle", unified: true }, null], [{ name: "Konto", isServer: true }, null]]) {
    const a = abschnitt({ ursprung });
    a.lauf();
    const letzte = a.zeilen().at(-1);
    if (soll) {
      assert.equal(letzte.dataset.mcScope, "folder");
      assert.equal(letzte.dataset.folderType, soll[1]);
    } else {
      assert.equal(letzte.dataset.mcScope, "account:a4");
    }
  }
});

test("Abschnitt: gewählte Zeile folgt dem Bereich, gleicher Stand baut nicht neu, Fokus bleibt drin", () => {
  const a = abschnitt();
  a.lauf();
  const vorher = a.zeilen()[0];
  a.lauf();
  assert.ok(a.zeilen()[0] === vorher);
  a.m.searchScopeKey = "account:a1";
  a.doc.activeElement = vorher;
  a.lauf();
  assert.ok(a.zeilen()[0] !== vorher);
  assert.deepEqual(a.zeilen().map(l => l.hasAttribute("mc-current")), [false, true, false]);
  assert.equal(a.zeilen()[1].fokus, 1);
  a.m.searchAllMailboxes = true;
  a.doc.activeElement = null;
  a.lauf();
  assert.equal(a.zeilen()[0].hasAttribute("mc-current"), true);
  assert.equal(a.zeilen()[0].fokus, 0);
});

test("Abschnitt: rutscht nach oben zurück und verschwindet ohne Suche", () => {
  const a = abschnitt();
  a.lauf();
  const [section] = a.tree.children;
  const fremd = knoten("li");
  a.tree.prepend(fremd);
  a.lauf();
  assert.ok(a.tree.children[0] === section);
  a.zustand.suche = false;
  a.lauf();
  assert.ok(a.tree.children.length === 1 && a.tree.children[0] === fremd);
});

test("Klick auf eine Zeile wechselt den Bereich, rechte Taste nicht", () => {
  const a = abschnitt();
  a.lauf();
  const [section] = a.tree.children;
  const zeile = a.zeilen()[1];
  const ev = section.fire("click", { target: zeile, button: 0 });
  assert.equal(ev.stopped, true);
  section.fire("click", { target: zeile, button: 2 });
  section.fire("click", { target: knoten("div"), button: 0 });
  assert.deepEqual(a.gewaehlt, ["account:a1"]);
});

test("Tastatur im Abschnitt: Pfeile wandern, unten zurück zur Liste, von der Liste hinauf; Enter wählt", () => {
  const a = abschnitt();
  a.lauf();
  const z = a.zeilen();
  a.tree.focus = () => (a.tree.fokus = (a.tree.fokus || 0) + 1);
  const taste = (key, target, extra = {}) => a.tree.fire("keydown", { key, target, ...extra });
  assert.equal(taste("ArrowDown", z[0]).prevented, true);
  assert.equal(z[1].fokus, 1);
  taste("ArrowUp", z[0]);
  assert.equal(z[0].fokus, 1);
  taste("ArrowDown", z[2]);
  assert.equal(a.tree.fokus, 1);
  taste("ArrowUp", a.tree);
  assert.equal(z[2].fokus, 1);
  assert.equal(taste("ArrowDown", a.tree).prevented, false);
  assert.equal(taste("ArrowUp", knoten("li")).prevented, false);
  taste("Enter", z[1]);
  taste(" ", z[2]);
  assert.deepEqual(a.gewaehlt, ["account:a1", "account:a4"]);
  assert.equal(taste("x", z[0]).prevented, false);
  assert.equal(taste("ArrowDown", z[0], { metaKey: true }).prevented, false);
  a.m.auf.forEach(f => f());
  assert.equal(a.tree.listeners.length, 0);
  assert.equal(a.tree.__mcSearchKeys, undefined);
});

test("setSearchScope: derselbe Bereich sucht nicht neu, sonst mit demselben Begriff", () => {
  const { m } = neu();
  const rufe = [];
  m.mailSearch = (top, t) => rufe.push([top, t]);
  m.mailSearchTerm = "x";
  m.setSearchScope("t", "all");
  assert.equal(rufe.length, 0);
  m.searchAllMailboxes = true;
  m.setSearchScope("t", "all");
  assert.equal(m.searchAllMailboxes, false);
  m.setSearchScope("t", "account:a1");
  assert.equal(m.searchScopeChanged, true);
  assert.deepEqual(rufe, [["t", "x"], ["t", "x"]]);
});

test("Kontaktsuche: Mail-Tab nach vorn, über alle Postfächer mit Kapsel; ohne Filter oder Tab nichts", () => {
  const { c, m } = neu();
  c.searchContactFilter = (n, a) => (a.length ? { n, a } : null);
  const rufe = [];
  m.takeSearch = x => rufe.push(["take", x]);
  m.searchFieldBar = () => ({ overrideSearchTerm: t => rufe.push(["feld", t]) });
  m.closeSearchSuggest = () => rufe.push(["zu"]);
  m.setSearchFilters = (top, f, t) => rufe.push(["filter", f[0].n, t, m.searchAllMailboxes]);
  const tab = { mode: { name: "mail3PaneTab" } };
  const tm = { tabInfo: [{ mode: { name: "calendar" } }, tab], currentAbout3Pane: "a3", switchToTab: t => rufe.push(["tab", t === tab]) };
  const uhr = [];
  const top = { document: { getElementById: () => tm }, clearTimeout: () => {}, setTimeout: f => uhr.push(f) };
  assert.equal(m.contactMailSearch(top, "Bo", []), false);
  assert.equal(m.contactMailSearch({ document: { getElementById: () => ({ tabInfo: [] }) } }, "Bo", ["b@x"]), false);
  m.mailSearchFilters = ["alt"];
  assert.equal(m.contactMailSearch(top, "Bo", ["b@x"]), true);
  assert.deepEqual(j(m.mailSearchFilters), []);
  uhr[0]();
  assert.deepEqual(rufe, [["tab", true], ["take", "a3"], ["feld", ""], ["zu"], ["filter", "Bo", "", true]]);
});

test("Adressmenü: Eintrag mit Name oder Adresse, Suche im Hauptfenster mit allen Adressen der Karte", () => {
  const { c, m } = neu();
  const gesucht = [];
  m.contactMailSearch = (top, name, adr) => gesucht.push([top.id, name, [...adr]]);
  c.MailServices = { ab: { cardForEmailAddress: e => (e == "bo@x.org" ? { emailAddresses: ["bo@y.org"] } : null) } };
  const popup = el("menupopup");
  const send = el("menuitem");
  popup.append(send);
  popup.insertBefore = (neu_, vor) => (vor ? vor.before(neu_) : popup.append(neu_));
  const doc = dokument({ emailAddressPopup: popup, sendMailToItem: send });
  let fokus = 0;
  const haupt = { id: "haupt", focus: () => fokus++ };
  c.Services.wm.getMostRecentWindow = () => haupt;
  const win = { browsingContext: { topChromeWindow: { id: "eigen", document: { getElementById: () => null } } } };
  doc.defaultView = win;
  m.hookAddressSearch(doc);
  const [item] = popup.children;
  assert.equal(item.id, "mcSearchAddressItem");
  popup.headerField = { emailAddress: "bo@x.org", displayName: "\"Bo\" <bo@x.org>" };
  popup.fire("popupshowing");
  assert.equal(item.hidden, false);
  assert.equal(item.getAttribute("label"), "Search for “Bo”");
  assert.equal(item.fire("command").stopped, true);
  assert.deepEqual(gesucht, [["haupt", "Bo", ["bo@x.org", "bo@y.org"]]]);
  assert.equal(fokus, 1);
  popup.headerField = { emailAddress: "cy@x.org" };
  popup.fire("popupshowing");
  assert.equal(item.getAttribute("label"), "Search for “cy@x.org”");
  win.browsingContext.topChromeWindow.document.getElementById = () => ({});
  item.fire("command");
  assert.deepEqual(gesucht.at(-1), ["eigen", "", ["cy@x.org"]]);
  popup.headerField = null;
  popup.fire("popupshowing");
  assert.equal(item.hidden, true);
  item.fire("command");
  assert.equal(gesucht.length, 2);
  m.auf.forEach(f => f());
  assert.ok(popup.children.length === 1 && popup.children[0] === send);
  assert.equal(popup.listeners.length, 0);
});

function stufe({ stage = "headers", term = "x", wurf = false, scroll = 0, searching = false } = {}) {
  const { c, m } = neu();
  const rufe = [];
  const wrapper = { searchTermsSession: "s", set searchTerms(v) { rufe.push(["gespeichert", v]); } };
  c.ChromeUtils.importESModule = () => ({ VirtualFolderHelper: { wrapVirtualFolder: () => { if (wurf) { throw new Error("x"); } return wrapper; } } });
  c.MailServices = { accounts: { saveVirtualFolders: () => rufe.push(["sichern"]) } };
  m.isSearchFolder = f => f == "such";
  m.searchTerms = (s, t, body) => `begriffe:${t}:${body}`;
  m.mailSearchTerm = term;
  m.searchRun = { stage, term: "x", start: 0 };
  const attrs = el();
  attrs.setAttribute("mc-search-stage", stage);
  const view = { search: {}, searching };
  const tree = { scrollTop: scroll };
  Object.defineProperty(view.search, "virtualFolderTerms", { set: v => { rufe.push(["ansicht", v]); tree.scrollTop = 0; } });
  const pane = {};
  const win = { gFolder: "such", gViewWrapper: view, gDBView: { rowCount: 3 }, threadTree: tree, threadPane: pane, document: { documentElement: attrs } };
  return { m, c, win, attrs, tree, pane, rufe, view, lauf: () => m.searchStageDone(win) };
}

test("Zweite Suchstufe: nach den Kopfzeilen den Text suchen, gespeichert vor der Ansicht, Rollstand bleibt", () => {
  const s = stufe({ scroll: 50 });
  s.lauf();
  assert.deepEqual(s.rufe, [["gespeichert", "begriffe:x:true"], ["sichern"], ["ansicht", "begriffe:x:true"]]);
  assert.equal(s.attrs.getAttribute("mc-search-stage"), "body");
  assert.equal(s.m.searchRun.stage, "body");
  assert.equal(s.tree.scrollTop, 50);
  assert.equal(s.pane.scrollDetected, true);
  const oben = stufe();
  oben.lauf();
  assert.equal(oben.pane.scrollDetected, undefined);
});

test("Suchstufe: fertig nach dem Text; veralteter Begriff, laufende Suche oder Index ändern nichts; Fehler räumt auf", () => {
  const fertig = stufe({ stage: "body" });
  fertig.lauf();
  assert.equal(fertig.m.searchRun, null);
  assert.equal(fertig.attrs.hasAttribute("mc-search-stage"), false);
  for (const opt of [{ term: "y" }, { searching: true }, { stage: "index" }]) {
    const s = stufe(opt);
    s.lauf();
    assert.equal(s.rufe.length, 0, JSON.stringify(opt));
    assert.notEqual(s.m.searchRun, null);
  }
  const alt = stufe();
  alt.attrs.setAttribute("mc-search-stage", "body");
  alt.lauf();
  assert.equal(alt.rufe.length, 0);
  const kaputt = stufe({ wurf: true });
  kaputt.lauf();
  assert.equal(kaputt.m.searchRun, null);
  assert.equal(kaputt.attrs.hasAttribute("mc-search-stage"), false);
});

test("hookSearchStages: nach dem Laden weiterschalten, beim Aufräumen Merkmale weg", () => {
  const { m } = neu();
  const rufe = [];
  m.searchStageDone = () => rufe.push("stufe");
  const attrs = el();
  attrs.setAttribute("mc-search-stage", "body");
  attrs.setAttribute("mc-search-gloda", "2");
  const win = el("window", { setTimeout: f => f(), document: { documentElement: attrs } });
  m.hookSearchStages(win);
  win.fire("allMessagesLoaded");
  assert.deepEqual(rufe, ["stufe"]);
  m.auf.forEach(f => f());
  assert.equal(win.listeners.length, 0);
  assert.equal(attrs.attrs.size, 0);
});

test("Suche vergessen, Ansicht finden, Eingrenzungen, gemerkte Treffer leeren und Auswahl lösen", () => {
  const { c, m } = neu();
  let ab = 0;
  m.cancelAttachmentQuery = () => ab++;
  m.mailSearchFilters = ["f"];
  m.mailSearchTerm = "x";
  m.ownsSearch = a => a == "a3";
  const w = a => ({ document: { getElementById: () => ({ currentAbout3Pane: a }) } });
  assert.deepEqual(j(m.searchFiltersIn(w("a3"))), ["f"]);
  assert.deepEqual(j(m.searchFiltersIn(w("b"))), []);
  assert.equal(m.searchView(), null);
  const tab = { mode: { name: "mail3PaneTab" }, chromeBrowser: { browsingContext: { id: 5 }, contentWindow: "inhalt" } };
  const fenster = { document: { getElementById: () => ({ tabInfo: [{ mode: { name: "calendar" } }, tab] }) } };
  c.Services.wm.getEnumerator = () => [fenster];
  m.searchViewId = 5;
  assert.equal(m.searchView().a3, "inhalt");
  assert.equal(m.searchView().top, fenster);
  m.searchViewId = 6;
  assert.equal(m.searchView(), null);
  assert.equal(ab, 1);
  assert.deepEqual([m.mailSearchTerm, m.searchViewId, m.searchScopeKey, m.searchAllMailboxes, m.searchRun], ["", null, "all", false, null]);
  assert.equal(m.mailSearchFilters.length, 0);

  const geleert = [];
  m.clearSearchCache({ URI: "such" }, [{ msgDatabase: { refreshCache: (u, l) => geleert.push([u, l.length]) } }, { get msgDatabase() { throw new Error("x"); } }, {}]);
  assert.deepEqual(geleert, [["such", 0]]);

  const rufe = [];
  const tree = { selectedIndex: 3 };
  const a3 = { threadPane: { forgetSavedSelection: () => rufe.push("vergessen") }, threadTree: tree, gDBView: { numSelected: 1 }, messagePane: { clearAll: () => rufe.push("leer") },
    top: { document: { querySelectorAll: () => [{ onCommandContextChange: () => rufe.push("knopf") }, {}] } } };
  m.clearSearchSelection(a3);
  assert.equal(tree.selectedIndex, -1);
  assert.deepEqual(rufe, ["vergessen", "leer", "knopf"]);
  tree.selectedIndex = 3;
  a3.gDBView.numSelected = 0;
  m.clearSearchSelection({ wrappedJSObject: a3 });
  assert.equal(tree.selectedIndex, 3);
});
}
