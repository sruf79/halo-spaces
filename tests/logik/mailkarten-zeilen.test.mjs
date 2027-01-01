// Mailkarten: Absender, Ablageort, Treffer-Markierung, Unterhaltungs-Tönung, Vorschauzeilen, Kontaktbilder, Datum
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el } from "./dom-attrappe.mjs";

const neu = () => {
  const g = lade();
  const Klasse = vm.runInContext("CardEnhancer", g.context);
  const m = Object.create(Klasse.prototype);
  return { g, c: g.context, m };
};
const j = x => JSON.parse(JSON.stringify(x));

test("fillSender: eigene Mail der Zeile bekommt den Namen, fremde Zeile nur, wenn ihre Adresse dasteht", () => {
  const { c, m } = neu();
  c.personsFor = () => [{ name: "", email: "a@amazon.de" }];
  c.senderLabel = n => n || "Amazon";
  m.isScheduledFolder = () => false;
  const hdr = { messageKey: 1, folder: { URI: "f" } };
  const zeile = (text, own) => {
    const sender = el("span", { textContent: text });
    return { sender, row: { _index: 0, sel: {}, view: { getMsgHdrAt: () => own }, ownerDocument: { defaultView: {} }, querySelector: () => sender } };
  };
  const gleich = zeile("a@amazon.de <A@amazon.de>", hdr);
  m.fillSender(gleich.row, hdr);
  assert.equal(gleich.sender.textContent, "Amazon");
  const andere = zeile("jemand anderes", hdr);
  m.fillSender(andere.row, hdr);
  assert.equal(andere.sender.textContent, "jemand anderes");
  // Karte zeigt eine andere Mail (neueste im Faden) als die Zeile: ohne Prüfung ersetzen, mit Tooltip
  const faden = zeile("jemand anderes", { messageKey: 2, folder: { URI: "f" } });
  m.fillSender(faden.row, hdr);
  assert.equal(faden.sender.textContent, "Amazon");
  assert.equal(faden.sender.title, "Amazon");
  const kopie = zeile("jemand anderes", { messageKey: 1, folder: { URI: "f" } });
  m.fillSender(kopie.row, hdr);
  assert.equal(kopie.sender.textContent, "jemand anderes");
  const ordner = zeile("x", { messageKey: 1, folder: { URI: "g" } });
  m.fillSender(ordner.row, hdr);
  assert.equal(ordner.sender.textContent, "Amazon");
});

test("fillSender: „Send Later“ zeigt die Empfänger, voll im Tooltip", () => {
  const { c, m } = neu();
  c.personsFor = () => [{ name: "Bo", email: "bo@x.org" }, { name: "Cy", email: "cy@x.org" }];
  c.senderLabel = n => n;
  m.isScheduledFolder = () => true;
  const sender = el("span", { textContent: "ich" });
  m.fillSender({ _index: 0, view: { getMsgHdrAt: () => { throw new Error("weg"); } }, ownerDocument: { defaultView: {} }, querySelector: () => sender },
    { mime2DecodedRecipients: "Bo <bo@x.org>, Cy <cy@x.org>" }, true);
  assert.equal(sender.textContent, "Bo, Cy");
  assert.equal(sender.title, "Bo <bo@x.org>, Cy <cy@x.org>");
});

function ort() {
  const { c, m } = neu();
  c.appleFolderName = f => f.name;
  c.localFoldersName = () => "Lokal";
  m.isSearchFolder = f => f == "such";
  let loc = null;
  const info = { prepend: k => (loc = k), querySelector: () => loc };
  const row = { querySelector: () => info };
  const win = { gFolder: "such", document: { createElement: () => ({ textContent: "", remove: () => (loc = null) }) } };
  return { m, win, row, ort: () => loc, info };
}

test("fillLocation: im Suchordner Ordner und Konto, lokale Ordner mit eigenem Namen, ohne Konto nur der Ordner", () => {
  const a = ort();
  const folder = { name: "Eingang", server: { type: "imap", prettyName: "Firma" } };
  a.m.fillLocation(a.win, a.row, { folder });
  assert.equal(a.ort().textContent, "Eingang – Firma");
  assert.equal(a.ort().title, "Eingang – Firma");
  assert.equal(a.ort().className, "mc-loc");
  const erst = a.ort();
  a.m.fillLocation(a.win, a.row, { folder: { name: "Alt", server: { type: "none" } } });
  assert.equal(a.ort(), erst);
  assert.equal(erst.textContent, "Alt – Lokal");
  a.m.fillLocation(a.win, a.row, { folder: { name: "X", get server() { throw new Error("weg"); } } });
  assert.equal(erst.textContent, "X");
  a.win.gFolder = "normal";
  a.m.fillLocation(a.win, a.row, { folder });
  assert.equal(a.ort(), null);
});

test("addressHitNames: nur bei Adresstreffer ab zwei Zeichen; eine Person ganzer Text, mehrere ihre Namen", () => {
  const { c, m } = neu();
  c.senderLabel = (n, e) => (n ? n.split(" ")[0] : e.split("@")[1]);
  const anzeige = { textContent: "Anzeige" };
  c.personsFor = () => [{ name: "Anna Berg", email: "anna@x.org" }];
  assert.deepEqual(j(m.addressHitNames(anzeige, {}, false, "X.ORG")), ["Anzeige"]);
  assert.deepEqual(j(m.addressHitNames(anzeige, {}, false, "x")), []);
  assert.deepEqual(j(m.addressHitNames(anzeige, null, false, "x.org")), []);
  assert.deepEqual(j(m.addressHitNames(anzeige, {}, false, "zzz")), []);
  c.personsFor = () => [{ name: "Anna Berg", email: "anna@x.org" }, { name: "", email: "bo@y.org" }];
  assert.deepEqual(j(m.addressHitNames(anzeige, {}, false, "y.org")), ["y.org"]);
  assert.deepEqual(j(m.addressHitNames(anzeige, {}, false, "anna")), ["Anna Berg", "Anna"]);
});

test("markSearchHits: nur in der Suche markieren, alte Treffer auch danach entfernen", () => {
  const { c, m } = neu();
  const rufe = [];
  c.markHits = (e, t, w) => rufe.push([e.name, t, [...w]]);
  m.isSearchFolder = f => f == "such";
  m.addressHitNames = () => ["ganz"];
  m.mailSearchTerm = "ab";
  const feld = (name, alt) => ({ name, querySelector: () => alt ?? null });
  const zeile = (a, b, c_) => ({ querySelector: s => ({ ".sender": a, ".subject": b, ".mc-preview": c_ })[s] });
  m.markSearchHits({ gFolder: "such" }, zeile(feld("s"), feld("b"), null), {});
  assert.deepEqual(rufe, [["s", "ab", ["ganz"]], ["b", "ab", []]]);
  rufe.length = 0;
  m.markSearchHits({ gFolder: "normal" }, zeile(feld("s", {}), feld("b"), feld("v", {})), {});
  assert.deepEqual(rufe, [["s", "", ["ganz"]], ["v", "", []]]);
});

function auswahl(indizes, { threaded = true, gruppiert = false } = {}) {
  const { c, m } = neu();
  c.conversationRoot = (view, i) => (i < 0 ? -1 : Math.floor(i / 10));
  c.rowGone = row => row.weg;
  const view = { rowCount: 50 };
  const tree = { view, selectedIndices: indizes };
  const win = { threadTree: tree, gViewWrapper: { showThreaded: threaded, showGroupedBySort: gruppiert } };
  return { c, m, win, view, tree };
}

test("selectedConversations: nur nach Unterhaltungen, nicht bei über 200 Zeilen; Ergebnis je Auswahl gemerkt", () => {
  assert.deepEqual([...auswahl([1, 2, 25]).m.selectedConversations(auswahl([1, 2, 25]).win)], [0, 2]);
  const a = auswahl([1], { threaded: false });
  assert.equal(a.m.selectedConversations(a.win).size, 0);
  const b = auswahl([1], { gruppiert: true });
  assert.equal(b.m.selectedConversations(b.win).size, 0);
  const viel = auswahl(Array.from({ length: 201 }, (x, i) => i));
  assert.equal(viel.m.selectedConversations(viel.win).size, 0);
  const d = auswahl([1]);
  const erst = d.m.selectedConversations(d.win);
  assert.equal(d.m.selectedConversations(d.win), erst);
  d.view.rowCount = 51;
  assert.notEqual(d.m.selectedConversations(d.win), erst);
});

test("updateConversationSelection: sichtbare Karten der gewählten Unterhaltung getönt, verschwundene Zeilen in Ruhe", () => {
  const a = auswahl([11]);
  const zeile = (index, extra = {}) => Object.assign(el("tr", { view: a.view, _index: index }), extra);
  const rows = [zeile(12), zeile(25), zeile(13, { weg: true }), zeile(14, { view: null })];
  a.win.document = { querySelectorAll: () => rows };
  a.m.updateConversationSelection(a.win);
  assert.deepEqual(rows.map(r => r.hasAttribute("data-mc-conv-sel")), [true, false, false, false]);
});

test("markConversation: Zahl der Antworten am Pfeil, aus Thunderbirds Zahl oder dem Faden; 1 zählt nicht", () => {
  const faelle = [
    { kinder: 3, props: "", soll: "4" },
    { kinder: 0, faden: 6, props: "", soll: "6" },
    { kinder: 0, faden: 1, props: "", soll: null },
    { kinder: 3, props: "a thread-children", soll: null },
    { kinder: 0, wirft: true, props: "", soll: null },
  ];
  for (const f of faelle) {
    const a = auswahl([]);
    const twisty = el("button");
    twisty.setAttribute("data-mc-count", "9");
    const row = el("tr", { _index: 5, dataset: { properties: f.props }, view: { getThreadContainingIndex: () => { if (f.wirft) { throw new Error("x"); } return { numChildren: f.faden }; } } });
    row.classList = { contains: c => c == "children" };
    row.querySelector = s => (s == "button.twisty" ? twisty : {});
    a.win.document = { l10n: { getAttributes: () => ({ args: { count: f.kinder } }) } };
    a.m.markConversation(a.win, row);
    assert.equal(twisty.getAttribute("data-mc-count"), f.soll, JSON.stringify(f));
    assert.equal(row.hasAttribute("data-mc-conv-sel"), false);
  }
});

test("hdrForRow: zugeklappte Unterhaltung zeigt die neueste Mail, sonst die der Zeile", () => {
  const { c, m } = neu();
  c.latestInThread = (view, i, hdr) => "neueste";
  const zeile = (...kl) => ({ _index: 0, view: { getMsgHdrAt: () => "eigene" }, classList: { contains: x => kl.includes(x) } });
  assert.equal(m.hdrForRow(zeile()), "eigene");
  assert.equal(m.hdrForRow(zeile("children")), "eigene");
  assert.equal(m.hdrForRow(zeile("children", "collapsed")), "neueste");
  c.latestInThread = () => { throw new Error("x"); };
  assert.equal(m.hdrForRow(zeile("children", "collapsed")), "eigene");
  assert.equal(m.hdrForRow({ view: { getMsgHdrAt: () => { throw new Error("x"); } } }), null);
});

test("applyPreviewLines: 0 entfernt die Vorschau, Zahl auf 0 bis 4 begrenzt, ohne Änderung nichts", () => {
  const { c, m, g } = neu();
  const PREF = vm.runInContext("PREVIEW_PREF", c);
  let stile = 0, hoehen = 0, weg = 0;
  const style = {};
  const win = { document: { getElementById: () => style, querySelectorAll: () => [{ remove: () => weg++ }, { remove: () => weg++ }] }, threadPane: { updateThreadItemSize: () => hoehen++ } };
  const kaputt = { get document() { throw new Error("zu"); } };
  m.windows = [kaputt, win];
  m.cardStyle = () => `stil${++stile}`;
  m.previewLines = 1;
  g.prefs.set(PREF, 1);
  m.applyPreviewLines();
  assert.equal(hoehen, 0);
  g.prefs.set(PREF, 9);
  m.applyPreviewLines();
  assert.equal(m.previewLines, 4);
  assert.equal(style.textContent, "stil1");
  assert.equal(weg, 0);
  g.prefs.set(PREF, -3);
  m.applyPreviewLines();
  assert.equal(m.previewLines, 0);
  assert.equal(weg, 2);
  assert.equal(hoehen, 2);
});

test("redrawContactPhotos: Liste neu zeichnen, Mailkopf nur offener Fenster mit Mail neu befüllen", () => {
  const { m } = neu();
  let neuGezeichnet = 0;
  const style = {};
  m.windows = [{ get document() { throw new Error("zu"); } }, { document: { getElementById: () => style }, threadTree: { invalidate: () => neuGezeichnet++ } }];
  m.cardStyle = () => "s";
  const box = {};
  const doc = (win, b = box) => ({ defaultView: win, querySelector: () => b });
  const gefuellt = [];
  m.fillAvatar = (b, h) => gefuellt.push([b, h]);
  m.headerDocs = new Set([doc({ gMessage: "a" }), doc({ gMessage: "zu", closed: true }), doc(null), doc({ gMessage: null }), doc({ gMessage: "ohneBild" }, null)]);
  m.redrawContactPhotos();
  assert.equal(neuGezeichnet, 1);
  assert.equal(style.textContent, "s");
  assert.deepEqual(gefuellt, [[box, "a"]]);
});

test("keepDateInMeta: Datum zurückholen, höchstens fünfmal in zwei Sekunden", () => {
  const { c, m } = neu();
  let jetzt = 10000;
  c.Date = { now: () => jetzt };
  let geholt = 0;
  const meta = { append: d => { geholt++; d.parentNode = meta; } };
  const date = { parentNode: null };
  const doc = { getElementById: id => ({ mcHdrMeta: meta, dateLabel: date })[id] ?? null };
  const lauf = () => { date.parentNode = null; m.keepDateInMeta(doc); };
  for (let i = 0; i < 8; i++) {
    lauf();
  }
  assert.equal(geholt, 5);
  jetzt += 2001;
  lauf();
  assert.equal(geholt, 6);
  date.parentNode = meta;
  m.keepDateInMeta(doc);
  assert.equal(geholt, 6);
});
