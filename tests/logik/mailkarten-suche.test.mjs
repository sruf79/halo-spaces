// Mailkarten mit Attrappen: Vorschauzeilen, Absender und Ort in der Trefferzeile, Markierung im Suchordner,
// Suchordner erkennen und anlegen, Suche beginnen, übernehmen und beenden
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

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
