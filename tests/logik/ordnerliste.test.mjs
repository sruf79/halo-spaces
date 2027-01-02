// Mail: Ordnerliste – welche Gmail-Ordner ausgeblendet werden (gmailFolderHidden in extension/api/mailliste.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Gmail: leere Notizen-Ablage ohne Unterordner bleibt ausgeblendet", () => {
  const { gmailFolderHidden } = lade();
  assert.equal(gmailFolderHidden({ name: "Notes", inGmailBox: false, messages: 0, hasSubFolders: false }), true);
  assert.equal(gmailFolderHidden({ name: "Notizen", inGmailBox: false, messages: 0, hasSubFolders: false }), true);
});

test("Gmail: eigenes Label „Notizen“ mit Mails oder Unterlabels bleibt sichtbar", () => {
  const { gmailFolderHidden } = lade();
  assert.equal(gmailFolderHidden({ name: "Notizen", inGmailBox: false, messages: 1, hasSubFolders: false }), false);
  assert.equal(gmailFolderHidden({ name: "Notes", inGmailBox: false, messages: 0, hasSubFolders: true }), false);
  assert.equal(gmailFolderHidden({ name: "notizen", inGmailBox: false, messages: 5, hasSubFolders: true }), false);
});

test("Gmail: „Markiert“ unter „[Gmail]“ weiter ausgeblendet, gleichnamiges Label unter dem Konto sichtbar", () => {
  const { gmailFolderHidden } = lade();
  for (const name of ["Markiert", "Mit Stern", "Starred"]) {
    assert.equal(gmailFolderHidden({ name, inGmailBox: true, messages: 3, hasSubFolders: false }), true);
    assert.equal(gmailFolderHidden({ name, inGmailBox: false, messages: 3, hasSubFolders: false }), false);
  }
  assert.equal(gmailFolderHidden({ name: "Projekte", inGmailBox: false, messages: 0, hasSubFolders: false }), false);
});

test("Gmail: einmal ausgeblendet erscheint die Zeile wieder, sobald Mails oder Unterordner dazukommen (kein Neustart)", () => {
  const { gmailRowHide } = lade();
  const li = { hide: false };
  const setAttr = (el, name, on) => {
    assert.equal(name, "data-mc-hide");
    el.hide = !!on;
  };
  const leer = { name: "Notizen", inGmailBox: false, messages: 0, hasSubFolders: false };
  assert.equal(gmailRowHide(li, leer, setAttr), true);
  assert.equal(li.hide, true);
  assert.equal(gmailRowHide(li, { ...leer, messages: 1 }, setAttr), false);
  assert.equal(li.hide, false);
  gmailRowHide(li, leer, setAttr);
  assert.equal(li.hide, true);
  gmailRowHide(li, { ...leer, hasSubFolders: true }, setAttr);
  assert.equal(li.hide, false);
});

const notizOrdner = ({ name = "Notizen", passwort = false } = {}) => {
  const o = { name, URI: "imap://a@imap.gmail.com/" + name, abrufe: [], server: { authMethod: 3, passwordPromptRequired: passwort } };
  o.QueryInterface = () => o;
  o.updateFolderWithListener = (fenster, listener) => o.abrufe.push(listener);
  return o;
};

test("Gmail: nie geöffnetes „Notizen“ (0 Mails bekannt) wird einmal je Sitzung geholt, danach baut die Liste neu auf", () => {
  const { gmailNotesFetch } = lade();
  const o = notizOrdner(), geholt = new Set();
  let neu = 0;
  const p = { offline: false, done: () => neu++ };
  assert.equal(gmailNotesFetch(o, geholt, p), true);
  assert.equal(gmailNotesFetch(o, geholt, p), false);
  assert.equal(o.abrufe.length, 1);
  assert.equal(neu, 0);
  o.abrufe[0].OnStopRunningUrl();
  assert.equal(neu, 1);
});

test("Gmail: Notizen nicht holen offline, ohne gespeichertes Kennwort oder bei anderem Ordnernamen; später doch", () => {
  const { gmailNotesFetch } = lade();
  const geholt = new Set(), done = () => {};
  const o = notizOrdner();
  assert.equal(gmailNotesFetch(o, geholt, { offline: true, done }), false);
  const ohne = notizOrdner({ name: "Notes", passwort: true });
  assert.equal(gmailNotesFetch(ohne, geholt, { offline: false, done }), false);
  assert.equal(gmailNotesFetch(notizOrdner({ name: "Starred" }), geholt, { offline: false, done }), false);
  assert.equal(geholt.size, 0);
  ohne.server.passwordPromptRequired = false;
  assert.equal(gmailNotesFetch(ohne, geholt, { offline: false, done }), true);
  assert.equal(gmailNotesFetch(o, geholt, { offline: false, done }), true);
});

// Zeilen-Attrappe für die Tastenwahl: zu = eingeklappt oder ausgeblendet an der Zeile selbst oder darüber
const zeile = (name, { zu = false, gewaehlt = false, aufgeloest = false } = {}) => ({
  name,
  hasAttribute: a => a == "data-mc-flatten" && aufgeloest,
  classList: { contains: k => k == "selected" && gewaehlt },
  closest: () => (zu ? {} : null),
});

test("Ordnerliste Tasten: ausgeblendete und eingeklappte Zeilen werden übersprungen", () => {
  const { folderKeyRows } = lade();
  const a = zeile("Inbox"), b = zeile("Notizen", { zu: true }), c = zeile("Sent");
  assert.deepEqual(folderKeyRows([a, b, c]).map(r => r.name), ["Inbox", "Sent"]);
});

test("Ordnerliste Tasten: eine gewählte, ausgeblendete Zeile bleibt erreichbar", () => {
  const { folderKeyRows } = lade();
  const a = zeile("Inbox"), b = zeile("Leer", { zu: true, gewaehlt: true });
  assert.deepEqual(folderKeyRows([a, b]).map(r => r.name), ["Inbox", "Leer"]);
});

test("Ordnerliste Tasten: Thunderbirds gewählte Zeile ohne Klasse „selected“ (neu eingefügt, ausgeblendet) bleibt in rows", () => {
  const { folderKeyRows } = lade();
  const a = zeile("Inbox"), such = zeile("Suchordner", { zu: true });
  assert.deepEqual(folderKeyRows([a, such], such).map(r => r.name), ["Inbox", "Suchordner"]);
  assert.deepEqual(folderKeyRows([a, such], null).map(r => r.name), ["Inbox"]);
});

test("Ordnerliste Tasten: aufgelöste Zeile („[Gmail]“) fällt heraus, ihre Unterzeile bleibt, gewählt bleibt sie erreichbar", () => {
  const { folderKeyRows } = lade();
  const g = zeile("[Gmail]", { aufgeloest: true }), sub = zeile("Wichtig");
  assert.deepEqual(folderKeyRows([g, sub]).map(r => r.name), ["Wichtig"]);
  const gw = zeile("[Gmail]", { aufgeloest: true, gewaehlt: true });
  assert.deepEqual(folderKeyRows([gw, sub]).map(r => r.name), ["[Gmail]", "Wichtig"]);
});

// Baum-Attrappe: Zeile mit style.order und optionalen Unterzeilen
const baumZeile = (name, order, kinder) => {
  const li = { name, localName: "li", style: { order }, children: [] };
  li.querySelector = () => (kinder ? { children: kinder } : null);
  return li;
};

test("Ordnerliste Tasten: Reihenfolge wie gezeichnet (order, bei Gleichstand wie im Dokument), Unterordner unter ihrer Zeile", () => {
  const { folderDrawnOrder } = lade();
  const sub1 = baumZeile("Sub1", ""), sub2 = baumZeile("Sub2", "");
  const a = baumZeile("A", "10"), b = baumZeile("B", "1", [sub1, sub2]), c = baumZeile("C", ""), d = baumZeile("D", "");
  const root = { children: [a, b, c, d] };
  const alle = [a, sub1, b, c, d, sub2];
  assert.deepEqual(Array.from(folderDrawnOrder(root, alle), r => r.name), ["C", "D", "B", "Sub1", "Sub2", "A"]);
});

test("Ordnerliste Tasten: „On My Mac“ kommt immer nach den Konten, auch nach dem Umsortieren", () => {
  const { folderDrawnOrder } = lade();
  const lokalSub = baumZeile("Papierkorb", "");
  const kontoA = baumZeile("A", ""), lokal = baumZeile("Lokal", "", [lokalSub]);
  const abschnitt = { dataset: { mode: "all" } };
  const liste = { parentElement: abschnitt };
  for (const k of [kontoA, lokal]) {
    k.parentElement = liste;
  }
  lokal.dataset = { serverType: "none" };
  kontoA.dataset = { serverType: "imap" };
  const alle = [kontoA, lokal, lokalSub];
  const frei = { children: [kontoA, lokal], hasAttribute: () => false };
  assert.deepEqual(Array.from(folderDrawnOrder(frei, alle), r => r.name), ["A", "Lokal", "Papierkorb"]);
  const gezogen = { children: [kontoA, lokal], hasAttribute: a => a == "mc-accounts-ordered" };
  assert.deepEqual(Array.from(folderDrawnOrder(gezogen, alle), r => r.name), ["A", "Lokal", "Papierkorb"]);
});

test("Ordnerliste Tasten: Zeilen außerhalb des Gangs bleiben erhalten, nicht angefragte kommen nicht dazu", () => {
  const { folderDrawnOrder } = lade();
  const a = baumZeile("A", ""), b = baumZeile("B", ""), fremd = baumZeile("Fremd", "");
  const root = { children: [a, b] };
  assert.deepEqual(Array.from(folderDrawnOrder(root, [fremd, b]), r => r.name), ["B", "Fremd"]);
});

test("Ordnerliste Tasten: Ordner unter dem aufgelösten „[Gmail]“ stehen zwischen den Labels des Kontos", () => {
  const { folderDrawnOrder } = lade();
  const sent = baumZeile("Sent", "3"), bin = baumZeile("Bin", "500");
  const gmail = baumZeile("[Gmail]", "", [sent, bin]);
  gmail.hasAttribute = a => a == "data-mc-flatten";
  const inbox = baumZeile("Inbox", "0"), label = baumZeile("Label", "10");
  const root = { children: [gmail, label, inbox] };
  assert.deepEqual(Array.from(folderDrawnOrder(root, [sent, bin, label, inbox]), r => r.name), ["Inbox", "Sent", "Label", "Bin"]);
  assert.deepEqual(Array.from(folderDrawnOrder(root, [gmail, sent, bin, label, inbox]), r => r.name), ["[Gmail]", "Inbox", "Sent", "Label", "Bin"]);
});

test("Ordnerliste Umsortieren: ohne Umsortieren gilt der übliche Platz, danach der eigene, Neues ohne Platz am Ende", () => {
  const { folderPlace } = lade();
  const none = 0xffffffff;
  assert.equal(folderPlace({ base: 3, user: none, none, sorted: false }), 3);
  assert.equal(folderPlace({ base: 3, user: 7, none, sorted: false }), 3); // früherer, wirkungsloser Versuch
  assert.equal(folderPlace({ base: 3, user: 700, none, sorted: true }), 700);
  assert.equal(folderPlace({ base: 3, user: 0, none, sorted: true }), 0);
  assert.equal(folderPlace({ base: 3, user: none, none, sorted: true }), 1000003);
});

test("Ordnerliste Umsortieren: nur der gezogene Ordner wechselt den Platz, ohne sichtbare Änderung kein Ziel", () => {
  const { folderMoved } = lade();
  const rows = ["Inbox", "Drafts", "Sent", "Bin", "Label"];
  const zug = (...a) => { const x = folderMoved(rows, ...a); return x && Array.from(x).join(); };
  assert.equal(zug("Bin", "Drafts", false), "Inbox,Bin,Drafts,Sent,Label");
  assert.equal(zug("Inbox", "Label", true), "Drafts,Sent,Bin,Label,Inbox");
  assert.equal(zug("Label", null, true), "Label,Inbox,Drafts,Sent,Bin"); // unter „Starred“
  // gleicher Platz: vor dem nächsten, nach dem vorigen, ganz oben für den ersten
  assert.equal(zug("Sent", "Bin", false), null);
  assert.equal(zug("Sent", "Drafts", true), null);
  assert.equal(zug("Inbox", null, true), null);
  // dazwischen nur eine ausgeblendete Zeile: keine sichtbare Änderung
  assert.equal(zug("Sent", "Label", false, r => r == "Bin"), null);
  // fremder Ordner (nicht unter diesem Konto): kein Ziel
  assert.equal(zug("Fremd", "Bin", false), null);
  assert.equal(zug(undefined, "Bin", false), null);
});

test("Ordnerliste Abschnitte: Taste klappt zu und wieder auf, Einstellung wird geändert", () => {
  const { collapsedModesToggled } = lade();
  assert.deepEqual(Array.from(collapsedModesToggled(["smart"], "tags", false)), ["smart", "tags"]);
  assert.deepEqual(Array.from(collapsedModesToggled(["smart", "tags"], "smart", true)), ["tags"]);
  assert.deepEqual(Array.from(collapsedModesToggled([], "smart", false)), ["smart"]);
});

test("Ordnerliste Abschnitte: Eingabe- und Leertaste auf dem Pfeil lösen aus, Pfeiltasten nicht", () => {
  const { keyStation, keyStationPress } = lade();
  const attrs = {};
  const tw = { hasAttribute: a => a in attrs, setAttribute: (a, v) => (attrs[a] = v), removeAttribute: a => delete attrs[a] };
  keyStation(tw, true, "Collapse Section");
  let n = 0;
  const taste = key => ({ key, target: tw, preventDefault() {}, stopPropagation() {} });
  assert.equal(keyStationPress(taste("Enter"), tw, () => n++), true);
  assert.equal(keyStationPress(taste(" "), tw, () => n++), true);
  assert.equal(keyStationPress(taste("ArrowDown"), tw, () => n++), false);
  assert.equal(n, 2);
});

// Pfeil rechts/links: Zeilen-Attrappe mit Eltern-Kette (classList, querySelector, contains, parentNode.closest)
function seitenZeile(name, { eltern = null, offen = false, kinder = [] } = {}) {
  const z = {
    name, kinder, eltern,
    classList: { contains: c => (c == "children" && kinder.length > 0) || (c == "collapsed" && kinder.length > 0 && !offen) },
    querySelector: () => (kinder.length ? kinder[0] : null),
    contains: r => kinder.some(k => k == r || k.contains(r)),
    parentNode: { closest: () => eltern },
  };
  return z;
}

test("Ordnerliste Pfeil rechts: erstes Kind ausgeblendet, das zweite sichtbare wird gewählt", () => {
  const { folderSideTarget } = lade();
  const k1 = seitenZeile("k1"), k2 = seitenZeile("k2");
  const lokal = seitenZeile("Lokal", { offen: true, kinder: [k1, k2] });
  assert.ok(folderSideTarget([lokal, k2], lokal, true) === k2);
});

test("Ordnerliste Pfeil rechts: erstes Kind sichtbar, zugeklappt oder ohne Kinder lässt Thunderbird machen", () => {
  const { folderSideTarget } = lade();
  const k1 = seitenZeile("k1"), k2 = seitenZeile("k2");
  const offen = seitenZeile("Offen", { offen: true, kinder: [k1, k2] });
  assert.equal(folderSideTarget([offen, k1, k2], offen, true), undefined);
  const zu = seitenZeile("Zu", { offen: false, kinder: [k1, k2] });
  assert.equal(folderSideTarget([zu], zu, true), undefined);
  assert.equal(folderSideTarget([k1], k1, true), undefined);
});

test("Ordnerliste Pfeil rechts: erstes Kind sichtbar, aber ein anderes Kind steht gezeichnet davor, dieses wird gewählt", () => {
  const { folderSideTarget } = lade();
  const k1 = seitenZeile("k1"), k2 = seitenZeile("k2");
  const lokal = seitenZeile("Lokal", { offen: true, kinder: [k1, k2] });
  assert.ok(folderSideTarget([lokal, k2, k1], lokal, true) === k2);
});

test("Ordnerliste Pfeil rechts: alle Kinder ausgeblendet, nichts wird gewählt", () => {
  const { folderSideTarget } = lade();
  const k1 = seitenZeile("k1"), k2 = seitenZeile("k2");
  const lokal = seitenZeile("Lokal", { offen: true, kinder: [k1, k2] });
  assert.equal(folderSideTarget([lokal], lokal, true), null);
});

test("Ordnerliste Pfeil links: ausgeblendete Elternzeile wird übersprungen, das Konto gewählt", () => {
  const { folderSideTarget } = lade();
  const konto = seitenZeile("Konto");
  const gmail = seitenZeile("[Gmail]", { eltern: konto });
  const wichtig = seitenZeile("Wichtig", { eltern: gmail });
  assert.ok(folderSideTarget([konto, wichtig], wichtig, false) === konto);
});

test("Ordnerliste Pfeil links: sichtbare Elternzeile, offene Zeile mit Kindern lässt Thunderbird machen", () => {
  const { folderSideTarget } = lade();
  const konto = seitenZeile("Konto");
  const ordner = seitenZeile("Ordner", { eltern: konto });
  assert.equal(folderSideTarget([konto, ordner], ordner, false), undefined);
  const sub = seitenZeile("Sub");
  const mitKind = seitenZeile("MitKind", { eltern: konto, offen: true, kinder: [sub] });
  assert.equal(folderSideTarget([mitKind], mitKind, false), undefined);
});

test("Ordnerliste Pfeil links: keine sichtbare Zeile darüber, nichts wird gewählt", () => {
  const { folderSideTarget } = lade();
  const konto = seitenZeile("Konto");
  const gmail = seitenZeile("[Gmail]", { eltern: konto });
  const wichtig = seitenZeile("Wichtig", { eltern: gmail });
  assert.equal(folderSideTarget([wichtig], wichtig, false), null);
});

// UxXrM: sind „Gruppierte Ordner“ aus, stehen „Send Later“ und „Starred“ in einem eigenen Abschnitt „Favourites“ oben;
// gibt es keine der beiden, entfällt er (designer 25.12.2026)
test("UxXrM: ohne Gruppierte Ordner eigener Abschnitt nur mit Send Later oder Starred", () => {
  const { favouritePlace } = lade();
  assert.equal(favouritePlace(true, false, false), "smart");
  assert.equal(favouritePlace(true, true, true), "smart");
  assert.equal(favouritePlace(false, true, false), "own");
  assert.equal(favouritePlace(false, false, true), "own");
  assert.equal(favouritePlace(false, false, false), "none");
});

test("UxXrM: eigener Abschnitt sieht aus wie „Favourites“ und verschwindet mit dem Add-on", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../../chrome/userChrome.css", import.meta.url), "utf8");
  const ml = readFileSync(new URL("../../extension/api/mailliste.js", import.meta.url), "utf8");
  assert.match(css, /#folderTree > li:is\(\[data-mode="smart"\],[^)]*\[data-mode="mc-fav"\][^)]*\) li > \.container \{/);
  assert.match(ml, /tree\.querySelector\(':scope > li\[data-mode="mc-fav"\]'\)\?\.remove\(\);/);
  assert.match(ml, /pane\.getRowForFolder = pane\.__mcRowFor;/);
});

// UxXrM: beim letzten Stern (bzw. der letzten geplanten Mail) bleibt der eigene Abschnitt, solange seine Zeile gewählt ist –
// Thunderbird wählte sonst von selbst einen anderen Ordner; „All Starred“ steht immer als erste Zeile der Favoriten
// (WHXO8, designer 29.12.2026; ersetzt „Send Later vor Starred“)
test("UxXrM: eigener Abschnitt bleibt bei gewählter Zeile, verschwindet nach dem Verlassen; All Starred zuerst", async () => {
  const { readFileSync } = await import("node:fs");
  const ml = readFileSync(new URL("../../extension/api/mailliste.js", import.meta.url), "utf8");
  assert.match(ml, /const held = !smart && !!own\?\.querySelector\("li\.selected"\);\n\s*if \(!held && favouritePlace\(/);
  assert.match(ml, /tree\.addEventListener\("select", onFavLeave\);/);
  assert.match(ml, /tree\.removeEventListener\("select", onFavLeave\);/);
  assert.match(ml, /else if \(attr == "data-mc-starred"\) \{\n\s*list\?\.prepend\(row\);/);
  // „All Starred“ immer sichtbar (auch ohne markierte Mail), der eigene Abschnitt damit immer da, wenn Thunderbirds fehlt
  assert.match(ml, /favouriteRow\("data-mc-starred", true,/);
});

test("Ordnerliste Outbox: normales Senden zeigt nichts, erst nach 10 s hängt die Mail; bleibt bis leer", () => {
  const { outboxStep } = lade();
  let s = outboxStep(null, [], 0);
  assert.equal(s.shown, false);
  s = outboxStep(s, [1], 1000);
  assert.equal(s.shown, false);
  assert.equal(s.wait, 10000);
  assert.equal(outboxStep(s, [], 3000).shown, false); // gesendet
  assert.equal(outboxStep(s, [1], 10999).wait, 1);
  s = outboxStep(s, [1], 11000);
  assert.equal(s.shown, true);
  s = outboxStep(s, [2], 12000); // liegt noch etwas: bleibt
  assert.equal(s.shown, true);
  assert.equal(outboxStep(s, [], 13000).shown, false);
});

test("Ordnerliste Outbox: das Alter zählt je Mail, Fehlschlag und liegende Mail beim Start zeigen sofort", () => {
  const { outboxStep } = lade();
  let s = outboxStep(outboxStep(null, [], 0), [1], 0);
  s = outboxStep(s, [2], 9000); // die erste ist weg, die zweite eben erst da
  assert.equal(outboxStep(s, [2], 12000).shown, false);
  assert.equal(outboxStep(s, [2], 9500, true).shown, true);
  assert.equal(outboxStep(s, [], 9500, true).shown, false);
  assert.equal(outboxStep(null, [7], 0).shown, true);
});

test("Ordnerliste: „On My Mac“ gilt als leer, wenn nur im Postausgang Mails liegen", () => {
  const { CardEnhancer, context } = lade();
  context.Ci.nsMsgFolderFlags.Queue = 0x800;
  context.Ci.nsMsgFolderFlags.Trash = 0x100;
  const ich = Object.assign(Object.create(CardEnhancer.prototype), {
    isSearchFolder: () => false, isStarredFolder: () => false, isScheduledFolder: () => false,
  });
  const ordner = (mails, flags = 0, hasSubFolders = false) => ({ flags, hasSubFolders, getTotalMessages: () => mails });
  const Q = 0x800, T = 0x100;
  assert.equal(ich.localIsEmpty({ subFolders: [ordner(0, T), ordner(2, Q)] }), true);
  assert.equal(ich.localIsEmpty({ subFolders: [ordner(0), ordner(2, Q)] }), false, "eigener Ordner zählt auch leer");
  assert.equal(ich.localIsEmpty({ subFolders: [ordner(1), ordner(2, Q)] }), false);
  assert.equal(ich.localIsEmpty({ subFolders: [ordner(2, Q, true)] }), false);
});

test("Ordnerliste: Zahl am zugeklappten Konto zählt alle Ordner samt Unterordnern, ohne Papierkorb, Junk und Suchordner", () => {
  const { accountUnread, context } = lade();
  const F = { Trash: 0x100, Junk: 0x40000000, Virtual: 0x20 };
  Object.assign(context.Ci.nsMsgFolderFlags, F);
  const ordner = (ungelesen, flags = 0, subFolders = []) => ({
    subFolders, getFlag: f => (flags & f) != 0, getNumUnread: tief => (assert.equal(tief, false), ungelesen) });
  const wurzel = (...subFolders) => ordner(99, 0, subFolders); // (die Wurzel selbst zählt nicht)
  assert.equal(accountUnread(wurzel()), 0);
  assert.equal(accountUnread(wurzel(ordner(2, 0, [ordner(1, 0, [ordner(4)])]), ordner(3))), 10);
  assert.equal(accountUnread(wurzel(ordner(2), ordner(5, F.Trash, [ordner(7)]), ordner(6, F.Junk), ordner(8, F.Virtual))), 2);
  assert.equal(accountUnread(wurzel(ordner(-1), ordner(2))), 2); // unbekannt (-1) zieht nichts ab
});

// Gmail-Konto: jedes Label liegt als eigener Ordner vor, jede Mail zusätzlich in „[Gmail]/All Mail“ (Archivmerkmal).
// notizen = Ungelesene, die Thunderbird für „Notes“ kennt (0, solange gmailNotesFetch das Label nicht geholt hat);
// alle = Ungelesene in „All Mail“ (null: der Ordner ist in Gmail für IMAP ausgeblendet)
const kontozahl = ({ host = "imap.gmail.com", box = "[Gmail]", notizen = 0, alle = 4, spam = 7, papierkorb = 5 } = {}) => {
  const { accountUnread, context } = lade();
  const F = { Trash: 0x100, Archive: 0x4000, Junk: 0x40000000, Virtual: 0x20 };
  Object.assign(context.Ci.nsMsgFolderFlags, F);
  const ordner = (name, ungelesen, flags = 0, subFolders = []) => {
    const o = { name, flags, subFolders, parent: null, isServer: false, URI: `imap://a%40b.c@${host}/${name}`,
      getFlag: f => (flags & f) != 0, getNumUnread: () => ungelesen };
    subFolders.forEach(u => (u.parent = o));
    return o;
  };
  const wurzel = ordner("", 0, 0, [
    ordner("INBOX", 3), ordner("Projekte", 1), ordner("Notes", notizen),
    ordner(box, 0, 0, [...(alle === null ? [] : [ordner("All Mail", alle, F.Archive)]), ordner("Important", 2),
      ordner("Spam", spam, F.Junk), ordner("Trash", papierkorb, F.Trash)]),
  ]);
  wurzel.isServer = true;
  return accountUnread(wurzel);
};

test("Gmail: Zahl am zugeklappten Konto zählt jede Mail einmal, nicht je Label und nochmals in „All Mail“", () => {
  assert.equal(kontozahl(), 4); // (die Summe wäre 10 = 3 + 1 + 4 + 2)
  assert.equal(kontozahl({ host: "imap.googlemail.com", box: "[Google Mail]" }), 4);
  assert.equal(kontozahl({ alle: 0 }), 3); // „All Mail“ noch nicht abgeglichen: mindestens der Posteingang
});

test("Gmail: geholte „Notes“ erhöhen die Zahl am zugeklappten Konto nicht, ihre Mails stehen schon in „All Mail“", () => {
  assert.equal(kontozahl({ notizen: 1 }), kontozahl({ notizen: 0 }));
});

test("Gmail: Papierkorb und Junk zählen am zugeklappten Konto nicht, auch wenn dort mehr ungelesen ist als in „All Mail“", () => {
  assert.equal(kontozahl({ spam: 70, papierkorb: 50 }), 4);
  assert.equal(kontozahl({ spam: 70, papierkorb: 50, alle: null }), 6);
});

test("Gmail: ohne „All Mail“ (in Gmail für IMAP ausgeblendet) bleibt die Zahl am zugeklappten Konto die Summe der Ordner", () => {
  assert.equal(kontozahl({ alle: null }), 6); // 3 + 1 + 2: eine Mail mit mehreren Labels zählt hier weiter mehrfach
});

test("Ordnerliste: ohne Gmail zählt ein Archivordner am zugeklappten Konto mit, auch unter einem Ordner „[Gmail]“", () => {
  assert.equal(kontozahl({ host: "imap.example.org", notizen: 1 }), 11);
});
