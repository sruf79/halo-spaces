// Mail: Mailliste und Mailkopf – Abschnitte einer Unterhaltung, Doppelte, Auswahl, Suchbereich, Datum (extension/api/mailkarten.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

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
