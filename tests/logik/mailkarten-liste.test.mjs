// Mailliste und Suche mit Attrappen: Unterhaltung an der Karte, Zoom der Karten, zweite Suchstufe, Treffer aus
// Anhängen und Index, Zählen der markierten Mails, Vorschauen nachholen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function umgebung() {
  const l = lade({ prefs: {} });
  const uhr = [];
  l.context.setTimeout = (fn, ms) => uhr.push({ fn, ms });
  l.context.clearTimeout = () => {};
  l.context.Ci = { nsMsgFolderFlags: { Virtual: 0x20 }, nsMsgViewSortType: {}, nsIMsgSearchSession: { allNotifications: -1 },
    nsMsgSearchScope: { offlineMail: 1 }, mozIStorageStatementCallback: { REASON_FINISHED: 0 } };
  const proto = vm.runInContext("EnhancerMailkarten", l.context).prototype;
  const e = { __proto__: proto };
  return { ...l, e, uhr };
}

const attrs = (o = {}) => Object.assign(o, { a: {}, setAttribute(n, v) { this.a[n] = String(v); }, removeAttribute(n) { delete this.a[n]; },
  getAttribute(n) { return this.a[n] ?? null; }, toggleAttribute(n, an) { an ? (this.a[n] = "") : delete this.a[n]; } });

// flache Ansicht mit Unterhaltungen: Ebene 0 beginnt eine
const ansicht = ebenen => ({ rowCount: ebenen.length, getLevel: i => ebenen[i], getFlagsAt: () => 0 });

test("Gewählte Unterhaltung: nur nach Unterhaltungen, je Auswahl einmal berechnet, bei sehr großer Auswahl keine", () => {
  const { e } = umgebung();
  const win = { threadTree: { view: ansicht([0, 1, 0, 1]), selectedIndices: [3] }, gViewWrapper: { showThreaded: true } };
  const r = e.selectedConversations(win);
  assert.deepEqual([...r], [2]);
  assert.equal(e.selectedConversations(win), r);
  win.threadTree.selectedIndices = [1];
  assert.deepEqual([...e.selectedConversations(win)], [0]);
  win.threadTree.selectedIndices = Array.from({ length: 201 }, () => 1);
  assert.equal(e.selectedConversations(win).size, 0);
  win.threadTree.selectedIndices = [1];
  win.gViewWrapper.showGroupedBySort = true;
  assert.equal(e.selectedConversations(win).size, 0);
  win.gViewWrapper = { showThreaded: false };
  assert.equal(e.selectedConversations(win).size, 0);
});

test("Karte einer Unterhaltung: Zahl der Mails am Aufklappknopf und Tönung aller ihrer Karten", () => {
  const { e } = umgebung();
  const lauf = ({ kinder = true, offen = false, zahl, faden = 4, gewaehlt = [] }) => {
    const twisty = attrs({ a: {} });
    twisty.a["data-mc-count"] = "99";
    const row = attrs({ _index: 0, dataset: { properties: offen ? "thread-children" : "" }, classList: { contains: c => c === "children" && kinder },
      view: { getThreadContainingIndex: () => { if (faden === null) throw new Error("weg"); return { numChildren: faden }; } },
      querySelector: s => (s === "button.twisty" ? twisty : {}) });
    const win = { document: { l10n: { getAttributes: () => ({ args: zahl === undefined ? null : { count: zahl } }) } } };
    e.selectedConversations = () => new Set(gewaehlt);
    row.view.rowCount = 1;
    row.view.getLevel = () => 0;
    e.markConversation(win, row);
    return [twisty.a["data-mc-count"], "data-mc-conv-sel" in row.a];
  };
  assert.deepEqual(lauf({ zahl: 2 }), ["3", false]);
  assert.deepEqual(lauf({ zahl: 1 }), ["2", false]);
  assert.deepEqual(lauf({ faden: 4 }), ["4", false]);
  assert.deepEqual(lauf({ faden: 1 }), [undefined, false]);
  assert.deepEqual(lauf({ faden: null }), [undefined, false]);
  assert.deepEqual(lauf({ zahl: 5, offen: true }), [undefined, false]);
  assert.deepEqual(lauf({ zahl: 5, kinder: false, gewaehlt: [0] }), [undefined, true]);
});

test("Zoom der Karten: Stufe an jede Mailansicht, die Stelle unter dem Zeiger bleibt", () => {
  const { e, context } = umgebung();
  const gezeigt = [];
  context.applyMailZoom = () => {};
  context.showMailZoom = (_b, z) => gezeigt.push(z);
  const proto = vm.runInContext("ConversationCards", context).prototype;
  let hoehe = 100;
  const mp = () => ({ browsingContext: { fullZoom: 1 }, contentDocument: null });
  const einzel = mp(), inKarte = mp();
  let neu = 0;
  const karte = (top, m) => ({ querySelector: () => ({ contentDocument: { getElementById: () => m } }), __mcFit: () => { neu++; hoehe = 200; },
    getBoundingClientRect: () => ({ top: top - box.scrollTop, height: hoehe, bottom: top - box.scrollTop + hoehe }) });
  const box = { scrollTop: 0, getBoundingClientRect: () => ({ top: 0, height: 500 }) };
  const karten = [karte(0, null), karte(100, inKarte)];
  box.querySelectorAll = () => karten;
  const conv = { __proto__: proto, win: { mozInnerScreenY: 1000, messageBrowser: { contentDocument: { getElementById: () => einzel } } } };
  conv.zoomCards(box, 1.5, { screenY: 1150 });
  assert.deepEqual([einzel.browsingContext.fullZoom, inKarte.browsingContext.fullZoom, neu], [1.5, 1.5, 2]);
  // Zeiger lag in der Mitte der zweiten Karte (100 von 100): jetzt Mitte bei 200, also 50 gerollt
  assert.equal(box.scrollTop, 50);
  assert.deepEqual(gezeigt, [1.5]);
});

function stufe({ run = { stage: "headers", term: "q", start: 0 }, attr = run?.stage, suchordner = true, sucht = false, rollen = 0 } = {}) {
  const u = umgebung();
  const root = attrs({ a: {} });
  if (attr) root.a["mc-search-stage"] = attr;
  const gespeichert = [];
  const wrapper = { searchTermsSession: "s" };
  u.context.ChromeUtils = { importESModule: () => ({ VirtualFolderHelper: { wrapVirtualFolder: () => wrapper } }) };
  u.context.MailServices = { accounts: { saveVirtualFolders: () => gespeichert.push(1) } };
  const view = { search: {}, searching: sucht };
  const win = { document: { documentElement: root }, gViewWrapper: view, gFolder: {}, threadTree: { scrollTop: rollen }, threadPane: {}, gDBView: { rowCount: 3 } };
  Object.assign(u.e, { searchRun: run, mailSearchTerm: "q", isSearchFolder: () => suchordner, searchTerms: (_s, term, body) => `${term}:${body}` });
  u.e.searchStageDone(win);
  return { ...u, root, gespeichert, view, win, wrapper, run };
}

test("Zweite Suchstufe: nach den Kopfzeilen dieselbe Suche mit Text, gespeichert; nach dem Text ist Schluss", () => {
  const k = stufe();
  assert.equal(k.view.search.virtualFolderTerms, "q:true");
  assert.equal(k.wrapper.searchTerms, "q:true");
  assert.deepEqual([k.run.stage, k.root.a["mc-search-stage"], k.gespeichert.length], ["body", "body", 1]);
  assert.ok(k.run.start > 0);
  const b = stufe({ run: { stage: "body", term: "q", start: 0 } });
  assert.equal(b.e.searchRun, null);
  assert.equal("mc-search-stage" in b.root.a, false);
  assert.equal(b.gespeichert.length, 0);
});

test("Zweite Suchstufe bleibt aus bei anderem Begriff, anderer Stufe, Indexsuche, laufender Suche, anderem Ordner", () => {
  for (const o of [{ run: null }, { run: { stage: "index", term: "q" } }, { run: { stage: "headers", term: "alt" } }, { attr: "body" }, { suchordner: false }, { sucht: true }]) {
    const k = stufe(o);
    assert.equal(k.gespeichert.length, 0, JSON.stringify(o));
    assert.equal(k.view.search.virtualFolderTerms, undefined);
  }
});

test("Suchstufen am Fenster: nach dem Laden weiter, beim Entfernen Hörer und Merkmale weg", () => {
  const { e } = umgebung();
  const hoerer = {}, spaeter = [], weg = [];
  let zurueck, fertig = 0;
  const win = { addEventListener: (t, f) => (hoerer[t] = f), removeEventListener: (t, f) => hoerer[t] === f && delete hoerer[t], setTimeout: f => spaeter.push(f),
    document: { documentElement: { removeAttribute: a => weg.push(a) } } };
  Object.assign(e, { addWinRestorer: (_w, f) => (zurueck = f), searchStageDone: () => fertig++ });
  e.hookSearchStages(win);
  hoerer.allMessagesLoaded();
  spaeter.forEach(f => f());
  assert.equal(fertig, 1);
  zurueck();
  assert.deepEqual(hoerer, {});
  assert.deepEqual(weg, ["mc-search-stage", "mc-search-gloda"]);
});

test("Rollen im Mailtext pausiert die Suche, einmal je Ansicht angehängt und wieder abgehängt", () => {
  const { e } = umgebung();
  const hoerer = [];
  const pane = { addEventListener: (t, f) => hoerer.push([t, f]), removeEventListener: (t, f) => hoerer.splice(hoerer.findIndex(h => h[0] === t && h[1] === f), 1) };
  const doc = { getElementById: () => pane, defaultView: {} };
  let pausen = 0, zurueck;
  Object.assign(e, { searchPausers: [() => pausen++], addWinRestorer: (_w, f) => (zurueck = f) });
  e.hookMessageSearchPause(doc);
  e.hookMessageSearchPause(doc);
  e.hookMessageSearchPause(null);
  assert.deepEqual(hoerer.map(h => h[0]), ["scroll", "wheel"]);
  hoerer.forEach(h => h[1]());
  assert.equal(pausen, 2);
  zurueck();
  assert.equal(hoerer.length, 0);
  assert.equal("__mcSearchPause" in pane, false);
});

test("Bereichswechsel: Auswahl und Vorschau leeren, die Knöpfe der Leiste neu prüfen", () => {
  const { e } = umgebung();
  const tat = [];
  const win = { threadPane: { forgetSavedSelection: () => tat.push("merk") }, threadTree: { selectedIndex: 2 }, gDBView: { numSelected: 1 }, messagePane: { clearAll: () => tat.push("leer") },
    top: { document: { querySelectorAll: () => [{ onCommandContextChange: () => tat.push("knopf") }, {}] } } };
  e.clearSearchSelection({ wrappedJSObject: win });
  assert.deepEqual([tat, win.threadTree.selectedIndex], [["merk", "leer", "knopf"], -1]);
  win.threadTree.selectedIndex = 2;
  win.gDBView.numSelected = 0;
  e.clearSearchSelection(win);
  assert.equal(win.threadTree.selectedIndex, 2);
});

test("Treffer aus dem Index: je Ordner nur vorhandene Mails, einmal und aufsteigend; ein kaputter Ordner hält nicht auf", () => {
  const { e } = umgebung();
  const gemerkt = [];
  const ordner = (URI, da) => ({ URI, msgDatabase: { containsKey: k => da.includes(k), refreshCache: (u, k) => gemerkt.push([u, [...k]]) } });
  const kaputt = { URI: "k", get msgDatabase() { throw new Error("weg"); } };
  const hits = new Map([["a", [5, 2, 5, 9]], ["k", [1]], ["b", [7]]]);
  assert.equal(e.glodaSeed({ URI: "such" }, hits, [kaputt, ordner("a", [2, 5]), ordner("b", []), ordner("c", [1])]), 2);
  assert.deepEqual(gemerkt, [["such", [2, 5]]]);
  assert.equal(e.glodaSeed({}, new Map(), []), 0);
  assert.equal(e.glodaSeed({}, null, []), 0);
});

function anhang({ an = true, reason = 0, zeilenfehler = false, abbruch = false } = {}) {
  const u = umgebung();
  u.context.searchAttachMatch = name => name.startsWith("ja");
  let h, abgebrochen = 0, zu = 0;
  const zeile = (uri, key, id, name) => ({ getResultByIndex: i => [uri, key, id, name][i] });
  Object.assign(u.e, { glodaEnabled: () => an, attachmentStatement: () => ({ executeAsync: x => { h = x; return { cancel: () => abgebrochen++ }; }, finalize: () => zu++ }) });
  const p = u.e.attachmentHits(["x"]);
  if (h) {
    const rows = [zeile("u1", "k", 1, "ja.pdf"), zeile("u2", "k", 2, "nein.pdf"), zeile("u3", "k", 3, "ja.txt")];
    if (abbruch) u.e.cancelAttachmentQuery();
    h.handleResult({ getNextRow: () => { if (zeilenfehler) throw new Error("zeile"); return rows.shift(); } });
    h.handleCompletion(reason);
  }
  return { p, e: u.e, stand: () => [zu, abgebrochen] };
}

test("Anhangsuche: passende Anhänge je Nachricht; aus, abgebrochen oder fehlerhaft ohne Treffer", async () => {
  const gut = anhang();
  assert.equal(JSON.stringify([...(await gut.p)]), JSON.stringify([["k", [{ uri: "u1", id: 1 }, { uri: "u3", id: 3 }]]]));
  assert.equal(gut.e.cancelAttachmentQuery, null);
  assert.deepEqual(gut.stand(), [1, 0]);
  assert.equal((await anhang({ an: false }).p).size, 0);
  assert.equal((await anhang({ reason: 1 }).p).size, 0);
  assert.equal((await anhang({ zeilenfehler: true }).p).size, 0);
  const ab = anhang({ abbruch: true, reason: 1 });
  assert.equal((await ab.p).size, 0);
  assert.deepEqual(ab.stand(), [1, 1]);
});

test("Markierte zählen: ein Lauf zur Zeit, ein Wunsch währenddessen läuft danach; ohne Ordner sofort fertig", () => {
  const { e, context } = umgebung();
  const sitzungen = [];
  context.Cc = { "@mozilla.org/messenger/searchSession;1": { createInstance: () => {
    const s = { ordner: [], addScopeTerm: (_t, f) => s.ordner.push(f), appendTerm() {}, registerListener: l => (s.l = l), search() {} };
    sitzungen.push(s);
    return s;
  } } };
  let bereich = ["a", "b"];
  Object.assign(e, { starredScope: () => bereich, starredTerm: () => ({}) });
  const fertig = [];
  e.countStarred(() => fertig.push(1));
  e.countStarred(() => fertig.push(2));
  assert.equal(sitzungen.length, 1);
  assert.deepEqual(sitzungen[0].ordner, ["a", "b"]);
  sitzungen[0].l.onSearchHit();
  sitzungen[0].l.onSearchDone();
  assert.deepEqual([fertig, e.starredAny, sitzungen.length], [[1], true, 2]);
  sitzungen[1].l.onSearchDone();
  assert.deepEqual([fertig, e.starredAny, e.starredCounting], [[1, 2], false, false]);
  bereich = [];
  e.countStarred(() => fertig.push(3));
  context.Cc = {};
  bereich = ["a"];
  e.countStarred(() => fertig.push(4));
  assert.deepEqual([fertig, e.starredCounting], [[1, 2, 3, 4], false]);
});

test("Vorschauen: beim Rollen verschieben; Mails mit Vorschau überspringen", () => {
  const { e, uhr } = umgebung();
  const erledigt = [];
  Object.assign(e, { lastListScroll: Date.now(), stats: {}, pendingPreview: new Map([["f", []]]), fullQueue: [{}], fullActive: 0 });
  e.flushPreviews();
  assert.deepEqual([e.stats.deferred, e.pendingPreview.size, uhr.at(-1).ms], [1, 1, 250]);
  e.pumpFull();
  assert.deepEqual([e.fullQueue.length, uhr.at(-1).ms], [1, 250]);
  e.lastListScroll = 0;
  e.statsLogged = true;
  e.requested = { done: (_k, ok) => erledigt.push(ok) };
  e.fullQueue = [{ getStringProperty: () => "Schon da", messageKey: 1, folder: { URI: "f" } }];
  e.pumpFull();
  assert.deepEqual([erledigt, e.fullActive, e.fullQueue.length], [[true], 0, 0]);
});

test("Vorschauen auffrischen: gesammelt nach 60 ms, nicht doppelt", () => {
  const { e, uhr } = umgebung();
  let lauf = 0;
  e.refreshPreviewsNow = () => lauf++;
  e.refreshPreviews();
  e.refreshPreviews();
  assert.equal(uhr.length, 1);
  assert.equal(uhr[0].ms, 60);
  uhr[0].fn();
  assert.equal(lauf, 1);
  e.refreshPreviews();
  assert.equal(uhr.length, 2);
});

// ---- weitere Fälle gleichnamiger Datei aus anderem Zweig 1 (eigener Block)
{
const DUMMY = 0x20000000;
// Ansicht: Zeilen [Ebene, Message-ID, Flags]
const ansicht = rows => ({
  rowCount: rows.length, sortType: 1, sortOrder: 1, viewFlags: 1,
  getLevel: i => rows[i][0], getFlagsAt: i => rows[i][2] || 0, getMsgHdrAt: i => ({ messageId: rows[i][1] }),
});
const hol = name => {
  const l = lade();
  return { l, o: vm.runInContext(name, l.context) };
};

test("Merkliste je Ansicht: gilt bis sich Zeilenzahl, Sortierung oder Ansicht ändern", () => {
  const { o: memoFor } = hol("rowMemoFor");
  const memo = new WeakMap(), view = ansicht([[0, "a"]]);
  const m = memoFor(memo, view);
  assert.equal(memoFor(memo, view), m);
  view.sortOrder = 2;
  assert.notEqual(memoFor(memo, view), m);
  assert.equal(memoFor(null, view), null);
  assert.equal(memoFor(memo, null), null);
  assert.equal(memoFor(memo, { get rowCount() { throw new Error("im Abbau"); } }), null);
});

test("Abschnitt einer Unterhaltung: vom Anfang bis vor die nächste, Zeilen je Message-ID, einmal gelesen", () => {
  const { o: segment } = hol("conversationSegment");
  const view = ansicht([[0, "x"], [0, "a"], [1, "b"], [2, "a"], [1, ""], [0, "y"]]);
  const m = { segs: new Map() };
  const seg = segment(view, 3, m);
  assert.equal(seg.start, 1);
  assert.equal(seg.root, 1);
  assert.deepEqual(Array.from(seg.ids), ["a", "b", "a", ""]);
  assert.deepEqual(Array.from(seg.byId.get("a")), [1, 3]);
  assert.equal(seg.byId.has(""), false);
  assert.equal(segment(view, 4, m), seg);
  assert.equal(segment(view, 1, m), seg);
});

test("Abschnitt: eine Gruppenüberschrift begrenzt ihn nach oben und unten", () => {
  const { o: segment } = hol("conversationSegment");
  const view = ansicht([[0, "Heute", DUMMY], [1, "a"], [1, "b"], [0, "Gestern", DUMMY], [1, "c"]]);
  const seg = segment(view, 2, { segs: new Map() });
  assert.equal(seg.start, 1);
  assert.equal(seg.root, -1);
  assert.deepEqual(Array.from(seg.ids), ["a", "b"]);
});

test("Doppelte: Kopie in derselben Unterhaltung, eigenständige Kopie nur gegen den Anfang der vorigen", () => {
  const { o: scan } = hol("duplicateScan");
  const view = ansicht([[0, "a"], [1, "b"], [1, "c"], [0, "a"], [0, "b"]]);
  assert.equal(scan(view, 2, false, "b"), true);
  assert.equal(scan(view, 2, false, "z"), false);
  // Zeile 3 ist selbst ein Anfang: nur der Anfang davor zählt, nicht die Antworten
  assert.equal(scan(view, 3, true, "a"), true);
  assert.equal(scan(view, 3, true, "b"), false);
  assert.equal(scan(ansicht([[0, "a", DUMMY], [1, "a"]]), 1, false, "a"), false);
});

test("Auswahl: Anfänge der gewählten Unterhaltungen nur in der Ansicht nach Unterhaltungen, bei sehr großer Auswahl keine", () => {
  const { l } = hol("conversationRoot");
  const Klasse = vm.runInContext("EnhancerMailkarten", l.context);
  const view = ansicht([[0, "a"], [1, "b"], [0, "c"], [1, "d"]]);
  const win = (indices, wrapper = { showThreaded: true }) => ({ threadTree: { view, selectedIndices: indices }, gViewWrapper: wrapper });
  const wahl = w => Array.from(Klasse.prototype.selectedConversations.call({}, w)).sort();
  assert.deepEqual(wahl(win([1, 3])), [0, 2]);
  assert.deepEqual(wahl(win([1], { showThreaded: false })), []);
  assert.deepEqual(wahl(win([1], { showThreaded: true, showGroupedBySort: true })), []);
  assert.deepEqual(wahl(win(Array.from({ length: 201 }, () => 1))), []);
  assert.deepEqual(wahl({ threadTree: { view }, gViewWrapper: { get showThreaded() { throw new Error("Aufbau"); } } }), []);
});

test("Gesendet, Entwürfe und „Send Later“ zeigen Empfänger; ohne lesbaren Ordner entscheidet die Zeile", () => {
  const { l } = hol("conversationRoot");
  const Klasse = vm.runInContext("EnhancerMailkarten", l.context);
  const aus = (gFolder, props = "", geplant = false) => Klasse.prototype.isOutgoingView.call(
    { isScheduledFolder: () => geplant }, { gFolder }, { dataset: { properties: props } });
  assert.equal(aus({ isSpecialFolder: () => true }), true);
  assert.equal(aus({ isSpecialFolder: () => false }, "outgoing"), false);
  assert.equal(aus({ isSpecialFolder: () => false }, "", true), true);
  assert.equal(aus(null, "unread outgoing"), true);
  assert.equal(aus(null, "unread"), false);
  assert.equal(aus({ isSpecialFolder: () => { throw new Error("weg"); } }, "outgoing"), true);
});

test("Konten mit „Markiert“: IMAP, POP und EWS, ohne POP mit fremdem Posteingang", () => {
  const { l } = hol("conversationRoot");
  const Klasse = vm.runInContext("EnhancerMailkarten", l.context);
  const server = (type, deferred = "") => ({ type, QueryInterface: () => ({ deferredToAccount: deferred }) });
  const [imap, pop, fremd, ews, lokal, rss] = [server("imap"), server("pop3"), server("pop3", "account1"), server("ews"), server("none"), server("rss")];
  l.context.MailServices = { accounts: { accounts: [imap, pop, fremd, ews, lokal, rss, null].map(s => ({ incomingServer: s })) } };
  assert.deepEqual([...Klasse.prototype.starredAccountServers.call({})], [imap, pop, ews]);
});

test("Suche: Bereich aus der Ordnerliste – alle, Konto oder das Postfach davor", () => {
  const { l } = hol("conversationRoot");
  const Klasse = vm.runInContext("EnhancerMailkarten", l.context);
  const wurzel = { name: "Konto" }, postfach = { name: "Eingang" };
  l.context.MailServices = {
    accounts: { getAccount: k => (k == "account1" ? { incomingServer: { rootFolder: wurzel } } : null) },
    folderLookup: { getFolderForURL: u => (u == "imap://x/INBOX" ? postfach : null) },
  };
  const basis = (diese, gFolder = postfach) => Klasse.prototype.searchBase.call(
    { ownsSearch: () => true, isSearchFolder: f => f?.name == "Suche", searchOrigin: Klasse.prototype.searchOrigin, ...diese }, { gFolder });
  assert.equal(basis({}), null);
  assert.equal(basis({ searchScopeKey: "account:account1" }), wurzel);
  assert.equal(basis({ searchScopeKey: "account:weg" }), null);
  assert.equal(basis({ searchScopeKey: "folder" }), postfach);
  assert.equal(basis({ searchScopeKey: "folder", searchPrevURI: "imap://x/INBOX" }, { name: "Suche" }), postfach);
  assert.equal(basis({ searchScopeKey: "folder" }, { name: "Suche" }), null);
  assert.equal(basis({ searchScopeKey: "account:account1", searchAllMailboxes: true }), null);
  assert.equal(basis({ searchScopeKey: "account:account1", ownsSearch: () => false }), null);
});

test("Mailkopf: ausgeschriebenes Datum nur, wenn für den Absender 160 px bleiben", () => {
  const { l } = hol("conversationRoot");
  const Klasse = vm.runInContext("EnhancerMailkarten", l.context);
  const passt = (metaRechts, direction = "ltr") => {
    const meta = { getBoundingClientRect: () => ({ left: direction == "rtl" ? 0 : metaRechts - 100, right: metaRechts, width: 100 }) };
    const von = { getBoundingClientRect: () => ({ left: 0, right: metaRechts }) };
    const date = { textContent: "kurz", parentNode: meta };
    const doc = {
      getElementById: id => ({ mcHdrMeta: meta, fromRecipient0: von })[id] || null,
      createElementNS: () => ({ getContext: () => ({ measureText: t => ({ width: t.length * 10 }) }) }),
      defaultView: { getComputedStyle: () => ({ direction }) },
    };
    return Klasse.prototype.headerDateFits.call({}, doc, date, "ein langes Datum");
  };
  // Breite mit langem Datum: 100 - 40 + 160 = 220, dazu 160 + 16 Abstand
  assert.equal(passt(396), true);
  assert.equal(passt(395), false);
});

test("Mailkopf: Datum nur ersetzen, wenn dort Thunderbirds oder unser Text steht", () => {
  const { l } = hol("conversationRoot");
  l.context.headerDateText = () => "lang";
  const Klasse = vm.runInContext("EnhancerMailkarten", l.context);
  const lauf = (text, passt, undo = false) => {
    const date = { textContent: text, getAttribute: () => "2026-12-01T10:00:00" };
    const doc = { getElementById: () => date, defaultView: { currentHeaderData: { "x-mozilla-localizeddate": { headerValue: "kurz" } } } };
    Klasse.prototype.writeHeaderDate.call({ headerDateFits: () => passt }, doc, undo);
    return date.textContent;
  };
  assert.equal(lauf("kurz", true), "lang");
  assert.equal(lauf("lang", false), "kurz");
  assert.equal(lauf("lang", true, true), "kurz");
  assert.equal(lauf("fremd", true), "fremd");
});

test("Grenzen: Abschnitt über 10000 Zeilen nicht gemerkt, volle Merkliste verworfen, ab 201 gewählten Zeilen keine Tönung", () => {
  const { l, o: segment } = hol("conversationSegment");
  const lang = ansicht(Array.from({ length: 10003 }, (_, i) => [i ? 1 : 0, "x"]));
  assert.equal(segment(lang, 10001, { segs: new Map() }), null);
  assert.notEqual(segment(lang, 10000, { segs: new Map() }), null);
  const memoFor = vm.runInContext("rowMemoFor", l.context);
  const memo = new WeakMap(), view = ansicht([[0, "a"]]);
  const m = memoFor(memo, view);
  for (let i = 0; i < 20000; i++) {
    m.segs.set(i, 1);
  }
  assert.equal(memoFor(memo, view), m);
  m.segs.set(20000, 1);
  assert.notEqual(memoFor(memo, view), m);
  const Klasse = vm.runInContext("EnhancerMailkarten", l.context);
  const zwei = ansicht([[0, "a"], [0, "b"]]);
  const w = { threadTree: { view: zwei, selectedIndices: Array.from({ length: 200 }, () => 1) }, gViewWrapper: { showThreaded: true } };
  assert.deepEqual(Array.from(Klasse.prototype.selectedConversations.call({}, w)), [1]);
});

test("Gesendet-Ordner zählen auch für ihre Unterordner; Datum ohne Absender oder außerhalb der Kopfspalte bleibt kurz", () => {
  const { l } = hol("conversationRoot");
  const Klasse = vm.runInContext("EnhancerMailkarten", l.context);
  let geerbt;
  Klasse.prototype.isOutgoingView.call({ isScheduledFolder: () => false },
    { gFolder: { isSpecialFolder: (_f, auch) => ((geerbt = auch), true) } }, {});
  assert.equal(geerbt, true);
  const meta = {}, ohne = { getElementById: id => (id == "mcHdrMeta" ? meta : null) };
  assert.equal(Klasse.prototype.headerDateFits.call({}, ohne, { parentNode: meta }, "lang"), false);
  const woanders = { getElementById: () => meta };
  assert.equal(Klasse.prototype.headerDateFits.call({}, woanders, { parentNode: {} }, "lang"), false);
});
}
