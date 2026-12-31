// Methoden von ConversationCards (api/unterhaltung.js) mit Attrappen: Sammeln, Rest der langen Konversation, Entwürfe,
// Gelesen-Merker, Antwortziel und Tastaturzonen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const F = { Trash: 1, Junk: 2, Archive: 4, Drafts: 8 };
const neu = opt => {
  const g = lade(opt);
  g.context.Ci = { nsMsgFolderFlags: F, nsMsgViewFlagsType: { kGroupBySort: 64 } };
  const Klasse = vm.runInContext("ConversationCards", g.context);
  return { g, c: Object.assign(Object.create(Klasse.prototype), props) };
};
const props = {};
const j = x => JSON.parse(JSON.stringify(x));

const ordner = (name, flags = 0) => ({ URI: "mailbox://" + name, name, getFlag: f => !!(flags & f), isSpecialFolder: f => !!(flags & f) });
const inbox = ordner("Inbox"), trash = ordner("Trash", F.Trash), archiv = ordner("Archiv", F.Archive);
let key = 0;
const mail = (messageId, folder, date) => ({ messageId, folder, date, messageKey: ++key });

test("collect: jede Mail einmal (Posteingang vor Archiv), Papierkorb nur für die gewählte, neueste zuerst oder zuletzt", async () => {
  for (const [neuesteZuerst, soll] of [[true, ["c", "b", "a"]], [false, ["a", "b", "c"]]]) {
    const { c } = neu({ prefs: { "extensions.mailcards.conversationNewestFirst": neuesteZuerst } });
    const gewaehlt = mail("a", inbox, 1), b = mail("b", inbox, 2);
    c.fromThread = () => [mail("b", archiv, 2), b, mail("c", inbox, 3), mail("d", trash, 4), null];
    const r = await c.collect(gewaehlt);
    assert.equal(r.indexed, false);
    assert.deepEqual(j(r.messages.map(m => m.messageId)), soll);
    assert.ok(r.messages.includes(b) && r.messages.includes(gewaehlt));
    assert.equal(r.rest.length, 0);
  }
});

test("fromThread: in Abschnitten gruppiert zählt der Faden im Ordner, ohne Faden nur die Mail selbst", () => {
  const { c } = neu();
  const faden = namen => ({ numChildren: namen.length, getChildHdrAt: i => namen[i] });
  const hdr = { folder: { msgDatabase: { getThreadContainingMsgHdr: () => faden(["ordner"]) } } };
  c.win = { gDBView: { viewFlags: 0, getThreadContainingMsgHdr: () => faden(["ansicht"]) } };
  assert.deepEqual(j(c.fromThread(hdr)), ["ansicht"]);
  c.win.gDBView.viewFlags = 64;
  assert.deepEqual(j(c.fromThread(hdr)), ["ordner"]);
  assert.equal(c.fromThread({}).length, 1);
});

test("restGone: verschobene Mail bekommt den neuen Ort, gelöschte oder in den Papierkorb verschobene fällt weg", () => {
  const { c } = neu();
  const a = mail("a", inbox, 1), b = mail("b", inbox, 2), d = mail("d", inbox, 3), a2 = mail("a", archiv, 1);
  const zaehler = { textContent: "" };
  const box = { isConnected: true, __mcRest: [{ hdr: a }, { hdr: b }, { hdr: d }], querySelectorAll: () => ({ length: 0 }), querySelector: () => zaehler };
  let platziert = 0;
  c.box = box;
  c.placeMore = () => platziert++;
  c.restGone([a], [a2]);
  assert.equal(box.__mcRest[0].hdr, a2);
  assert.equal(platziert, 0);
  c.restGone([b, d], [mail("b", trash, 2)]);
  assert.deepEqual(box.__mcRest.map(r => r.hdr), [a2]);
  assert.equal(platziert, 1);
  assert.equal(zaehler.textContent, "1 messages");
});

test("draftsGone: nur die Karte des weggefallenen Entwurfs verschwindet", () => {
  const { c } = neu();
  const weg = [];
  const karte = hdr => ({ __mcHdr: hdr, remove: () => weg.push(hdr) });
  const a = mail("a", inbox, 1), b = mail("b", inbox, 2);
  let leiste = 0;
  c.box = { isConnected: true, classList: { contains: () => false }, querySelectorAll: () => [karte(a), karte(b)], querySelector: () => null };
  c.refreshToolbar = () => leiste++;
  c.draftsGone([mail("x", inbox, 9)]);
  assert.equal(leiste, 0);
  c.draftsGone([b]);
  assert.deepEqual(weg, [b]);
  assert.equal(leiste, 1);
});

test("userReads: was der Lesebefehl gelesen macht, bleibt gelesen, auch wenn er wirft", () => {
  const { c } = neu();
  const a = { __mcWasUnread: true, __mcHdr: { isRead: false } }, b = { __mcWasUnread: true, __mcHdr: { isRead: false } };
  c.box = { isConnected: true, querySelectorAll: () => [a, b] };
  assert.equal(c.userReads(() => 7), 7);
  assert.throws(() => c.userReads(() => { a.__mcHdr.isRead = true; throw new Error("x"); }));
  assert.equal(a.__mcWasUnread, false);
  assert.equal(b.__mcWasUnread, true);
});

test("markSeen: nur gezeigte, sichtbare Karten im aktiven Fenster ohne Ladeanzeige", () => {
  const { c } = neu();
  const karte = (top, mehr = {}) => ({ __mcShown: true, getBoundingClientRect: () => ({ top, bottom: top + 200 }), ...mehr });
  const sichtbar = karte(0), unten = karte(900), laedt = karte(0, { __mcShown: false }), schon = karte(0, { __mcSeen: true });
  const gelesen = [];
  let klasse = false;
  c.box = { isConnected: true, classList: { contains: () => klasse }, getBoundingClientRect: () => ({ top: 0, bottom: 500 }),
    querySelectorAll: () => [sichtbar, unten, laedt, schon] };
  c.markCardRead = k => gelesen.push(k);
  c.windowActive = () => false;
  c.markSeen();
  klasse = true;
  c.windowActive = () => true;
  c.markSeen();
  assert.equal(gelesen.length, 0);
  klasse = false;
  c.markSeen();
  assert.equal(gelesen.length, 1);
  assert.equal(gelesen[0], sichtbar);
});

test("scheduleSeen: höchstens einmal je Bildaufbau", () => {
  const { c } = neu();
  const bilder = [];
  let gesehen = 0;
  c.win = { requestAnimationFrame: fn => bilder.push(fn) };
  c.markSeen = () => gesehen++;
  c.scheduleSeen();
  c.scheduleSeen();
  assert.equal(bilder.length, 1);
  bilder[0]();
  assert.equal(gesehen, 1);
  c.scheduleSeen();
  assert.equal(bilder.length, 2);
});

test("threadTarget: Kopie ohne Karten, nie im Stapel, sonst gewählte oder neueste Karte", () => {
  const { c } = neu();
  const hdr = mail("a", inbox, 1);
  assert.equal(c.threadTarget(), null);
  c.copies = hdr;
  assert.equal(c.threadTarget().__mcHdr, hdr);
  const karte = (date, gewaehlt) => ({ __mcHdr: mail("k" + date, inbox, date), classList: { contains: () => gewaehlt } });
  const alt = karte(1, false), jung = karte(2, false);
  let stapel = true;
  c.box = { isConnected: true, classList: { contains: () => stapel }, querySelectorAll: () => [alt, jung] };
  assert.equal(c.threadTarget(), null);
  stapel = false;
  assert.equal(c.threadTarget(), jung);
});

test("keyZone: Eingabefeld, Ordnerliste, Konversation, Liste, anderes", () => {
  const { c } = neu();
  const el = (treffer, mehr = {}) => ({ nodeType: 1, closest: s => treffer.some(t => s.includes(t)) || null, ...mehr });
  c.pane = { contains: x => !!x.imPane };
  assert.equal(c.keyZone(el(["textarea"]), false), "field");
  assert.equal(c.keyZone(el([], { isContentEditable: true }), true), "field");
  assert.equal(c.keyZone(el(["#folderTree"]), true), "folders");
  assert.equal(c.keyZone(el([], { imPane: true }), false), "conv");
  assert.equal(c.keyZone(el(["#threadTree"]), false), "list");
  assert.equal(c.keyZone(el([]), false), "other");
  assert.equal(c.keyZone(null, true), "conv");
  assert.equal(c.keyZone({ nodeType: 3, parentElement: el(["#threadTree"]) }, false), "list");
});

test("popupOpen, dialogOpen, searchOpen: offene Menüs, Dialoge und Schnellfilter gehen vor", () => {
  const { c } = neu();
  let popups = [], dialog = null, leiste = null;
  const doc = { querySelectorAll: () => popups, querySelector: () => dialog, getElementById: () => leiste };
  c.win = { document: doc };
  const ziel = { ownerDocument: doc, closest: () => null };
  assert.equal(c.keyDocs(ziel).length, 1);
  assert.equal(c.popupOpen(ziel), false);
  popups = [{ state: "closed" }, { state: "showing" }];
  assert.equal(c.popupOpen(ziel), true);
  assert.equal(c.popupOpen({ closest: () => ({}) }), true);
  assert.equal(c.dialogOpen(ziel), false);
  dialog = {};
  assert.equal(c.dialogOpen(ziel), true);
  assert.equal(c.searchOpen(), false);
  leiste = { hidden: false, getClientRects: () => [1] };
  assert.equal(c.searchOpen(), true);
  leiste.hidden = true;
  assert.equal(c.searchOpen(), false);
});

test("cardBounds: Unterkante des Mailkopfs, ungeladen 80 px, nie unter der Karte", () => {
  const { c } = neu();
  const karte = (bottom, kopf) => ({ getBoundingClientRect: () => ({ top: 100, bottom }), querySelector: () => kopf && {
    getBoundingClientRect: () => ({ top: 150 }),
    contentDocument: { getElementById: () => ({ getBoundingClientRect: () => ({ height: 40, bottom: 60 }) }) },
  } });
  assert.deepEqual(j(c.cardBounds(karte(500), true)), { top: 100, head: 180, selected: true });
  assert.equal(c.cardBounds(karte(500, true), false).head, 210);
  assert.equal(c.cardBounds(karte(130), false).head, 130);
});
