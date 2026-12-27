// Mail: Ziel von Antworten, Weiterleiten, „Edit As New Message“ und „Redirect“ bei einer zugeklappten Konversation
// (Kontextmenü und Symbolleiste; wie Apple Mail auf die gewählte bzw. neueste Mail)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { threadCommandTarget } = lade();
const ordner = {};
const alt = { folder: ordner, date: 100 }, neu = { folder: ordner, date: 300 }, mitte = { folder: ordner, date: 200 };
const karte = { __mcHdr: mitte };

test("Konversation: gewählte bzw. neueste Karte der Leseansicht gilt", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 3, overridden: false, card: karte, hdrs: [alt, neu, mitte] }), karte);
});

test("Konversation: ohne Karten die neueste Mail des zugeklappten Fadens", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 3, overridden: false, card: null, hdrs: [alt, neu, mitte] }).__mcHdr, neu);
});

test("Konversation: Rechtsklick auf eine andere Konversation nimmt deren neueste Mail, nicht die Karte der Leseansicht", () => {
  const andere = [{ folder: ordner, date: 50 }, { folder: ordner, date: 70 }];
  assert.equal(threadCommandTarget({ count: 1, numSelected: 2, overridden: true, card: karte, hdrs: andere }).__mcHdr, andere[1]);
});

test("Konversation: einzelne Mail und Mehrfachauswahl einzelner Zeilen bleiben bei Thunderbird", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 1, overridden: true, card: karte, hdrs: [alt] }), null);
  assert.equal(threadCommandTarget({ count: 2, numSelected: 2, overridden: false, card: null, hdrs: [alt, neu] }), null);
  assert.equal(threadCommandTarget({ count: 0, numSelected: 0, overridden: false, card: null, hdrs: [] }), null);
});

test("Konversation: Köpfe ohne Ordner zählen nicht", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 2, overridden: false, card: null, hdrs: [{ date: 9 }, { date: 10 }] }), null);
});

// Löschen, Archivieren, Verschieben … auf die umrandete Karte bzw. die Karte unter dem Rechtsklick
const { cardCommandTarget } = lade();
const anna = { folder: ordner, date: 100 }, antwort = { folder: {}, date: 200 };
const kA = { __mcHdr: anna }, kB = { __mcHdr: antwort };

test("Konversation: umrandete Karte ist Ziel der Mailbefehle, auch bei zugeklapptem Faden", () => {
  assert.equal(cardCommandTarget({ selectedCard: kB, listHdrs: [anna] }), kB);
  assert.equal(cardCommandTarget({ selectedCard: kA, listHdrs: [anna, antwort] }), kA);
});

test("Konversation: Rechtsklick auf eine Karte geht vor der umrandeten", () => {
  assert.equal(cardCommandTarget({ menuOpen: true, menuCard: kA, selectedCard: kB, listHdrs: [antwort, anna] }), kA);
  assert.equal(cardCommandTarget({ menuOpen: true, menuCard: kB, listHdrs: [anna] }), kB);
});

test("Konversation: Kontextmenü der Liste, Stapel und ohne Rahmen bleiben bei Thunderbird", () => {
  assert.equal(cardCommandTarget({ menuOpen: true, selectedCard: kB, listHdrs: [anna] }), null);
  assert.equal(cardCommandTarget({ overridden: true, selectedCard: kB, listHdrs: [anna] }), null);
  assert.equal(cardCommandTarget({ stack: true, menuCard: kB, selectedCard: kB, listHdrs: [anna] }), null);
  assert.equal(cardCommandTarget({ listHdrs: [anna] }), null);
});

test("Konversation: Zielkarte ist die eine gewählte Mail der Liste → Thunderbird", () => {
  assert.equal(cardCommandTarget({ selectedCard: kA, listHdrs: [anna] }), null);
  assert.equal(cardCommandTarget({ menuOpen: true, menuCard: kA, listHdrs: [anna] }), null);
});

test("Konversation: Kontextmenü einer verschwundenen Karte sperrt alle Befehle, auch im Stapel und ohne Rahmen", () => {
  assert.equal(cardCommandTarget({ menuOpen: true, menuGone: true, listHdrs: [anna] }), "gesperrt");
  assert.equal(cardCommandTarget({ menuOpen: true, menuGone: true, selectedCard: kB, listHdrs: [anna] }), "gesperrt");
  assert.equal(cardCommandTarget({ menuOpen: true, menuGone: true, stack: true, listHdrs: [anna, antwort] }), "gesperrt");
});

test("Konversation: nach dem Löschen der umrandeten Karte wirkt nichts, bis wieder gewählt wird", () => {
  assert.equal(cardCommandTarget({ gesperrt: true, listHdrs: [anna] }), "gesperrt");
  assert.equal(cardCommandTarget({ gesperrt: true, selectedCard: kB, listHdrs: [anna] }), kB);
  assert.equal(cardCommandTarget({ gesperrt: true, menuOpen: true, listHdrs: [anna] }), null);
});

test("Konversation: Karten ohne Ordner sind kein Ziel", () => {
  assert.equal(cardCommandTarget({ selectedCard: { __mcHdr: { date: 1 } }, listHdrs: [anna] }), null);
});

// Entwürfe: in der Konversation sichtbar, nie Ziel einer Antwort, kein Platz unter den 30
const { conversationTarget, conversationPick, isDraft } = lade();
const entwuerfe = { isSpecialFolder: () => true }, post = { isSpecialFolder: () => false };

test("Konversation: Entwurf erkannt am Entwürfe-Ordner", () => {
  assert.equal(isDraft({ folder: entwuerfe }), true);
  assert.equal(isDraft({ folder: post }), false);
  assert.equal(isDraft({ folder: {} }), false);
  assert.equal(isDraft(null), false);
});

test("Konversation: ohne gewählte Karte nie der Entwurf, auch wenn er der neueste ist", () => {
  const k = (date, folder) => ({ __mcHdr: { folder, date } });
  const empfangen = k(100, post), entwurf = k(300, entwuerfe);
  assert.equal(conversationTarget([entwurf, empfangen], () => false), empfangen);
  // angeklickt bleibt er das Ziel (die Antwort-Befehle sind dann gesperrt)
  assert.equal(conversationTarget([entwurf, empfangen], c => c == entwurf), entwurf);
});

test("Konversation: zugeklappter Faden antwortet nicht auf den Entwurf", () => {
  const empfangen = { folder: post, date: 100 }, entwurf = { folder: entwuerfe, date: 300 };
  assert.equal(threadCommandTarget({ count: 1, numSelected: 2, overridden: false, card: null, hdrs: [entwurf, empfangen] }).__mcHdr, empfangen);
});

test("Konversation: Entwürfe stehen immer dabei und belegen keinen der Plätze", () => {
  const mails = Array.from({ length: 5 }, (_, i) => ({ date: 100 - i * 10 }));
  const neu = { date: 200, entwurf: true }, alt = { date: 1, entwurf: true };
  const r = conversationPick([neu, ...mails, alt], mails[0], 3, (a, b) => a == b, m => !!m.entwurf);
  assert.equal(r.shown.length, 5);
  assert.deepEqual([...r.shown].map(m => m.date), [200, 100, 90, 80, 1]);
  assert.equal(r.rest.length, 2);
});

// Ohne Umleitung der Mailbefehle (Befehlsverteiler der Mailansicht fehlt oder ist
// unvollständig) darf keine Karte Rahmen oder Kontextmenü-Ziel werden: ein Entf
// träfe sonst still die Auswahl der Liste
const { commandRedirectReady, CardEnhancer } = lade();

test("Konversation: Umleitung steht nur mit doCommand und isCommandEnabled", () => {
  assert.equal(commandRedirectReady({ doCommand() {}, isCommandEnabled() {} }), true);
  assert.equal(commandRedirectReady(undefined), false);
  assert.equal(commandRedirectReady({ isCommandEnabled() {} }), false);
  assert.equal(commandRedirectReady({ doCommand() {} }), false);
  assert.equal(commandRedirectReady({ doCommand: 1, isCommandEnabled() {} }), false);
});

// kleine Attrappe der Leseansicht: Fenster, Leseansicht, Box mit drei Karten
function klassen() {
  const s = new Set();
  return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c) };
}
function leseansicht(cc, extra = {}) {
  const pane = { displayMessage() {}, displayMessages() {}, classList: klassen() };
  const ctx = { addEventListener() {} };
  const win = {
    commandController: cc,
    document: { getElementById: id => (id == "messagePane" ? pane : id == "mailContext" ? ctx : null) },
    addEventListener() {},
    gDBView: { getSelectedMsgHdrs: () => [{ folder: {}, date: 1 }] },
    ...extra.win,
  };
  // echte Enhancer-Methoden (hookCardCommands …), nur Restorer und neue Mails ohne Wirkung
  const enhancer = { __proto__: CardEnhancer.prototype, addWinRestorer() {}, hookConversationArrivals: () => () => {}, ...extra.enhancer };
  CardEnhancer.prototype.hookConversation.call(enhancer, win);
  const conv = pane.__mcConversation;
  const box = { isConnected: true, classList: klassen(), cards: [] };
  box.querySelectorAll = sel => (sel.includes("mc-selected") ? box.cards.filter(c => c.classList.contains("mc-selected")) : box.cards);
  box.querySelector = sel => box.querySelectorAll(sel)[0] || null;
  for (let i = 0; i < 3; i++) {
    const markiert = [], geloescht = [];
    const folder = {
      markMessagesFlagged: (h, v) => markiert.push([h, v]),
      deleteMessages: h => geloescht.push(...h),
      canDeleteMessages: true,
    };
    const hdr = { date: i, isFlagged: false, folder };
    const card = { isConnected: true, parentNode: box, classList: klassen(), __mcHdr: hdr, markiert, geloescht };
    card.remove = () => {
      box.cards = box.cards.filter(c => c != card);
    };
    box.cards.push(card);
  }
  conv.box = box;
  return { conv, box, win, hook: CardEnhancer.prototype.hookCardCommands.bind(enhancer, win, conv, { owner: win, listHdrs: () => [] }) };
}

test("Konversation: mit Verteiler wird die Karte umrandet, Stern und Löschen gehen an sie, nie an die Liste", () => {
  const anListe = [];
  const cc = { doCommand: c => anListe.push(c), isCommandEnabled: () => true };
  const { conv, box } = leseansicht(cc);
  assert.equal(conv.cardsSelectable, true);
  const alt = box.cards[0];
  conv.select(alt);
  assert.equal(alt.classList.contains("mc-selected"), true);
  cc.doCommand("cmd_markAsFlagged");
  assert.equal(alt.markiert.length, 1);
  assert.equal(alt.markiert[0][0][0], alt.__mcHdr);
  cc.doCommand("cmd_deleteMessage");
  assert.deepEqual(alt.geloescht, [alt.__mcHdr]);
  assert.deepEqual(anListe, []);
  // danach gesperrt: ein zweites Entf tut nichts, auch nicht an der Liste
  cc.doCommand("cmd_deleteMessage");
  assert.deepEqual(anListe, []);
  assert.equal(box.cards.some(c => c.geloescht.length && c != alt), false);
});

test("Konversation: ohne Verteiler oder mit unvollständigem bleibt jede Karte ohne Rahmen und Kontextmenü-Ziel", () => {
  for (const cc of [undefined, { isCommandEnabled: () => true }, { doCommand() {} }]) {
    const { conv, box, hook } = leseansicht(cc);
    conv.select(box.cards[0]);
    assert.equal(box.cards.some(c => c.classList.contains("mc-selected")), false);
    assert.equal(conv.cardsSelectable, false);
    // auch ein gemerktes Rechtsklick-Ziel gilt nicht
    const { menuCard, hookController } = hook();
    assert.equal(hookController(cc, () => null), false);
    conv.menuOpen = true;
    conv.menuCard = box.cards[1];
    assert.equal(menuCard(), null);
  }
});

// Menüleiste „Message“, Rechtsklick-Menü und Stern-Knopf zeigen die Mail der Karte, auf die die Befehle wirken
const { cardHdrOf, cardStateHdrs } = lade();
const a = x => Array.from(x); // (Liste aus dem Ladebereich hat einen anderen Prototyp)

test("Konversation: Stand von Menü und Stern-Knopf nach der Karte, sonst nach der Liste", () => {
  assert.deepEqual(a(cardStateHdrs(anna, [antwort])), [anna]);
  assert.deepEqual(a(cardStateHdrs(null, [antwort])), [antwort]);
  assert.deepEqual(a(cardStateHdrs(null, undefined)), []);
});

test("Konversation: Mail der Karte nur über das Rechtsklick-Menü der Mailansicht, ohne Ansicht nichts", () => {
  const ansicht = hdr => ({ document: { getElementById: id => (id == "mailContext" ? { __mcCardHdr: () => hdr } : null) } });
  assert.equal(cardHdrOf(ansicht(anna)), anna);
  assert.equal(cardHdrOf(ansicht(null)), null);
  assert.equal(cardHdrOf(null), null);
  assert.equal(cardHdrOf({ document: { getElementById() {
    throw new Error("geschlossen");
  } } }), null);
});

test("Konversation: Klick auf eine Karte frischt den Stern-Knopf auf und die Menüleiste sieht ihre Mail", () => {
  const sterne = [];
  const cc = { doCommand() {}, isCommandEnabled: () => true };
  const { conv, box, win } = leseansicht(cc, { enhancer: { updateStarButton: w => sterne.push(w) } });
  assert.equal(cardHdrOf(win), null);
  conv.select(box.cards[2]);
  assert.equal(sterne.length, 1);
  assert.equal(cardHdrOf(win), box.cards[2].__mcHdr);
  // nach dem Löschen der umrandeten Karte wieder die Liste
  cc.doCommand("cmd_deleteMessage");
  assert.equal(cardHdrOf(win), null);
});

test("Konversation: von Hand auf ungelesen gesetzte Karte liest das Blättern nie wieder", () => {
  const cc = { doCommand() {}, isCommandEnabled: () => true };
  const { conv, box } = leseansicht(cc);
  const k = box.cards[1];
  k.querySelector = () => null;
  k.closest = () => null;
  k.__mcHdr.isRead = true;
  const gesetzt = [];
  k.__mcHdr.folder.markMessagesRead = (h, v) => gesetzt.push(v);
  // Rechtsklick auf die (noch nicht gesehene) Karte, „Als ungelesen markieren“
  conv.menuOpen = true;
  conv.menuCard = k;
  cc.doCommand("cmd_markAsUnread");
  assert.deepEqual(gesetzt, [false]);
  assert.equal(k.__mcSeen, true);
});

// Alt+↓ in der Mailliste, nachdem hookCardCommands sein Merkzeichen conv.menuOpen (offenes Rechtsklick-Menü) gesetzt
// hat: die Taste umrandet die oberste Karte. Vorher hieß die Prüfung „Menü offen?“ der Tasten ebenfalls menuOpen und
// wurde vom Merkzeichen überdeckt, jede Taste brach mit „this.menuOpen is not a function“ ab und Löschen traf die Liste
test("Konversation: Alt+↓ wählt die Karte auch mit dem Merkzeichen des Rechtsklick-Menüs", () => {
  const cc = { doCommand() {}, isCommandEnabled: () => true };
  const { conv, box } = leseansicht(cc);
  assert.equal(conv.menuOpen, false);
  conv.pane.contains = () => false;
  box.getBoundingClientRect = () => ({ top: 0, bottom: 600, height: 600 });
  box.scrollTop = 0;
  box.scrollTo = () => {};
  box.append = () => {};
  box.cards.forEach((c, i) => {
    c.getBoundingClientRect = () => ({ top: i * 200, bottom: i * 200 + 190 });
    c.querySelector = () => null;
  });
  const liste = { nodeType: 1, closest: sel => (sel == "#threadTree" ? liste : null), ownerDocument: null };
  const ev = { key: "ArrowDown", altKey: true, target: liste, defaultPrevented: false, preventDefault() {
    this.defaultPrevented = true;
  }, stopPropagation() {} };
  conv.onCardKey(ev, false);
  assert.equal(ev.defaultPrevented, true);
  assert.deepEqual(box.cards.map(c => c.classList.contains("mc-selected")), [true, false, false]);
});

// „Als gelesen markieren“ während die Karten laden: das Sicherheitsnetz nimmt es nicht zurück (Nachtrag zu Uxqe4)
test("Konversation: von Hand gelesen bleibt gelesen, auch wenn die Karte noch lädt (Karte und Liste)", () => {
  // Befehl auf der Karte
  const cc = { doCommand() {}, isCommandEnabled: () => true };
  const { conv, box } = leseansicht(cc);
  const k = box.cards[1];
  k.querySelector = () => null;
  k.closest = () => null;
  k.__mcHdr.isRead = false;
  k.__mcWasUnread = true;
  k.__mcHdr.folder.markMessagesRead = (h, v) => { k.__mcHdr.isRead = v; };
  conv.menuOpen = true;
  conv.menuCard = k;
  cc.doCommand("cmd_markAsRead");
  assert.equal(k.__mcHdr.isRead, true);
  assert.equal(k.__mcWasUnread, false);
  // Befehl der Liste (kein Rahmen, kein Kartenmenü): nur die Karte, die er gelesen macht
  const anListe = [];
  let erste = null;
  const cc2 = { doCommand: c => { anListe.push(c); erste.__mcHdr.isRead = true; }, isCommandEnabled: () => true };
  const zwei = leseansicht(cc2);
  const [a, b] = zwei.box.cards;
  erste = a;
  for (const x of [a, b]) {
    x.__mcHdr.isRead = false;
    x.__mcWasUnread = true;
  }
  cc2.doCommand("cmd_markThreadAsRead");
  assert.deepEqual(anListe, ["cmd_markThreadAsRead"]);
  assert.equal(a.__mcWasUnread, false);
  assert.equal(b.__mcWasUnread, true);
});

// Doppelklick bzw. Eingabetaste auf eine Zeile der Liste gilt der Zeile, nie der umrandeten Karte (falscher Entwurf)
const { listRowCommand } = lade();
const inListe = { closest: sel => (sel == "#threadTree" ? {} : null) }, imMenue = { closest: () => null };

test("Konversation: Öffnen, Entwurf bearbeiten und Vorlage aus der Liste gelten der Zeile", () => {
  for (const c of ["cmd_openMessage", "cmd_editDraftMsg", "cmd_newMsgFromTemplate"]) {
    assert.equal(listRowCommand(c, inListe), true);
    assert.equal(listRowCommand(c, imMenue), false);
    assert.equal(listRowCommand(c, undefined), false);
  }
  assert.equal(listRowCommand("cmd_deleteMessage", inListe), false);
});

test("Konversation: Doppelklick auf einen Entwurf der Liste bearbeitet die Zeile, nicht den Entwurf der umrandeten Karte", () => {
  const anListe = [];
  // wie Thunderbird: doCommand fragt vorher selbst isCommandEnabled
  const cc = {
    isCommandEnabled: () => true,
    doCommand(c) {
      if (this.isCommandEnabled(c)) {
        anListe.push(c);
      }
    },
  };
  const { conv, box } = leseansicht(cc);
  const k = box.cards[0];
  k.__mcHdr.folder.isSpecialFolder = () => true; // Entwurf
  conv.select(k);
  cc.doCommand("cmd_editDraftMsg", { target: inListe });
  cc.doCommand("cmd_newMsgFromTemplate", { target: inListe });
  assert.deepEqual(anListe, ["cmd_editDraftMsg", "cmd_newMsgFromTemplate"]);
  // ohne Ereignis aus der Liste (Menüleiste, Rechtsklick-Menü der Karte) wirkt der Befehl auf die Karte
  assert.equal(cc.isCommandEnabled("cmd_newMsgFromTemplate"), false);
});

// Schlagwort-Menü der Menüleiste: nur die Mailansicht des vorderen Tabs setzt die Häkchen nach ihrer Karte
const { frontMailView } = lade();

test("Konversation: vorderer Mail-Tab bzw. eigenes Fenster ohne Tabs", () => {
  const ansicht = {}, andere = {};
  const mitTabs = vorn => ({ document: { getElementById: id => (id == "tabmail" ? { currentAbout3Pane: vorn } : null) } });
  ansicht.top = mitTabs(ansicht);
  assert.equal(frontMailView(ansicht), true);
  ansicht.top = mitTabs(andere);
  assert.equal(frontMailView(ansicht), false);
  ansicht.top = { document: { getElementById: () => null } };
  assert.equal(frontMailView(ansicht), true);
});

test("Konversation: Schlagwort-Menü im Hauptfenster richtet nur der vordere Tab nach seiner Karte", () => {
  for (const vorn of [true, false]) {
    const hoerer = [];
    const tabs = {};
    const top = {
      document: { getElementById: id => (id == "tabmail" ? tabs : null), querySelectorAll: () => [] },
      addEventListener: (type, fn) => type == "popupshowing" && hoerer.push(fn),
      removeEventListener() {},
    };
    const cc = { doCommand() {}, isCommandEnabled: () => true };
    const { conv, box, win } = leseansicht(cc, { win: { top } });
    tabs.currentAbout3Pane = vorn ? win : {};
    let gelesen = 0;
    box.cards[1].__mcHdr.getStringProperty = () => {
      gelesen++;
      return "";
    };
    conv.select(box.cards[1]);
    const menue = { querySelector: () => ({}), querySelectorAll: () => [] };
    for (const fn of hoerer) {
      fn({ target: menue });
    }
    assert.equal(hoerer.length > 0, true);
    assert.equal(gelesen > 0, vorn, vorn ? "vorderer Tab setzt die Häkchen" : "Tab im Hintergrund lässt das Menü in Ruhe");
  }
});

// nach dem Löschen der umrandeten Karte: Klick auf die Zeile der Liste ist wieder eine Wahl
test("Konversation: Klick auf eine Zeile der Liste löst die Sperre nach dem Löschen der umrandeten Karte", () => {
  const klicks = [], anListe = [];
  const threadTree = { addEventListener: (type, fn) => type == "click" && klicks.push(fn), removeEventListener() {} };
  const cc = { doCommand: c => anListe.push(c), isCommandEnabled: () => true };
  const { conv, box } = leseansicht(cc, { win: { threadTree } });
  conv.select(box.cards[0]);
  cc.doCommand("cmd_deleteMessage");
  assert.equal(conv.gesperrt, true);
  cc.doCommand("cmd_deleteMessage");
  assert.deepEqual(anListe, []);
  // rechte Taste, Klick außerhalb einer Zeile bzw. auf den Spaltenkopf (auch eine Tabellenzeile) lösen nichts
  const zeile = { closest: sel => (sel == "tr" || sel == 'tr[is^="thread-"]' ? {} : null) };
  const kopf = { closest: sel => (sel == "tr" ? {} : null) };
  klicks.forEach(fn => fn({ button: 2, target: zeile }));
  klicks.forEach(fn => fn({ button: 0, target: { closest: () => null } }));
  klicks.forEach(fn => fn({ button: 0, target: kopf }));
  assert.equal(conv.gesperrt, true);
  klicks.forEach(fn => fn({ button: 0, target: zeile }));
  assert.equal(conv.gesperrt, false);
  cc.doCommand("cmd_deleteMessage");
  assert.deepEqual(anListe, ["cmd_deleteMessage"]);
});

// Rechtsklick auf eine Karte, die bei offenem Menü verschwindet (Entwurf neu gespeichert, gesendet, gelöscht):
// „Löschen“ im Menü darf nie die Auswahl der Liste treffen
test("Konversation: verschwindet die Karte bei offenem Rechtsklick-Menü, tut kein Befehl etwas", () => {
  const anListe = [];
  const cc = { doCommand: c => anListe.push(c), isCommandEnabled: () => true };
  const { conv, box } = leseansicht(cc);
  const k = box.cards[1];
  conv.menuOpen = true;
  conv.menuCard = k;
  // die Karte wird ersetzt bzw. entfernt, das Menü ist noch offen
  k.remove();
  k.isConnected = false;
  for (const c of ["cmd_deleteMessage", "cmd_shiftDeleteMessage", "cmd_archive", "cmd_markAsFlagged", "cmd_markAsRead"]) {
    assert.equal(cc.isCommandEnabled(c), false, c);
    cc.doCommand(c);
  }
  assert.deepEqual(anListe, []);
  assert.deepEqual(k.geloescht, []);
  assert.equal(box.cards.some(c => c.geloescht.length || c.markiert.length), false);
  // auch wenn die ganze Konversation inzwischen weg ist
  box.isConnected = false;
  cc.doCommand("cmd_deleteMessage");
  assert.deepEqual(anListe, []);
  // Menü zu: wieder Thunderbird wie bisher
  conv.menuOpen = false;
  conv.menuCard = null;
  box.isConnected = true;
  cc.doCommand("cmd_deleteMessage");
  assert.deepEqual(anListe, ["cmd_deleteMessage"]);
});

// Antworten, Weiterleiten und „Als neu bearbeiten“ aus dem Menü einer verschwundenen Karte treffen nie die neueste Mail
test("Konversation: Antworten und Weiterleiten aus dem Menü einer verschwundenen Karte tun nichts", () => {
  const anListe = [], aktionen = [];
  const cc = { doCommand: c => anListe.push(c), isCommandEnabled: () => true };
  const { conv, box } = leseansicht(cc, { enhancer: { cardAction: (...a) => aktionen.push(a) } });
  const k = box.cards[1];
  conv.menuOpen = true;
  conv.menuCard = k;
  k.remove();
  k.isConnected = false;
  const befehle = ["cmd_reply", "cmd_replyall", "cmd_forward", "cmd_editAsNew"];
  for (const c of befehle) {
    assert.equal(cc.isCommandEnabled(c), false, c);
    cc.doCommand(c);
  }
  assert.deepEqual(aktionen, []);
  assert.deepEqual(anListe, []);
  // Menü zu: wieder wie bisher (Karte oder Thunderbird)
  conv.menuOpen = false;
  conv.menuCard = null;
  cc.doCommand("cmd_reply");
  assert.equal(aktionen.length + anListe.length, 1);
});

// Kennzeichen einer fremden Umleitung (stehen geblieben nach fehlgeschlagenem Abschalten) gilt nicht als stehende
test("Konversation: fremdes Kennzeichen am Befehlsverteiler macht die Karten nicht wählbar", () => {
  const anListe = [];
  const cc = { doCommand: c => anListe.push(c), isCommandEnabled: () => true, __mcConv: true };
  const { conv, box, hook } = leseansicht(cc);
  assert.equal(conv.cardsSelectable, false);
  conv.select(box.cards[0]);
  assert.equal(box.cards.some(c => c.classList.contains("mc-selected")), false);
  // ein zweiter Aufbau derselben Ansicht hängt nicht doppelt ein, sein eigenes Kennzeichen gilt
  const { hookController } = hook();
  const eigen = { doCommand() {}, isCommandEnabled: () => true };
  assert.equal(hookController(eigen, () => null), true);
  assert.equal(hookController(eigen, () => null), true);
  assert.equal(hookController(cc, () => null), false);
});

// Stern-Knopf nach Wechsel der Auswahl in der Liste: nicht beim Stand der vorher umrandeten Karte stehen bleiben
test("Konversation: verschwinden die Karten samt umrandeter, frischt sich der Stern-Knopf noch einmal auf", () => {
  const sterne = [];
  const cc = { doCommand() {}, isCommandEnabled: () => true };
  const { conv, box, win } = leseansicht(cc, { enhancer: { updateStarButton: w => sterne.push(w) } });
  const alle = box.querySelectorAll;
  box.querySelectorAll = sel => (sel.startsWith("browser") ? [] : alle(sel));
  box.remove = () => {
    box.isConnected = false;
  };
  conv.select(box.cards[0]);
  assert.equal(sterne.length, 1);
  assert.equal(cardHdrOf(win), box.cards[0].__mcHdr);
  conv.hide();
  assert.equal(sterne.length, 2);
  assert.equal(cardHdrOf(win), null);
  // ohne umrandete Karte kein zusätzliches Auffrischen
  conv.hide();
  assert.equal(sterne.length, 2);
});
