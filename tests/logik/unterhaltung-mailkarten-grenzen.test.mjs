// Unterhaltung und Mailkarten an den Grenzen: Doppelte (500 Zeilen), neu eintreffende Mail, Kartenbefehle,
// Kartenwahl per Taste, Geburtstagsjahr
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const DUMMY = 0x20000000;
const ansicht = zeilen => ({
  zeilen, rowCount: zeilen.length, sortType: 1, sortOrder: 1, viewFlags: 1,
  getLevel: i => zeilen[i].level,
  getFlagsAt: i => (zeilen[i].dummy ? DUMMY : 0),
  getMsgHdrAt: i => ({ messageId: zeilen[i].id }),
});

test("Doppelte: eine Kopie 500 Zeilen weiter oben zählt noch, 501 nicht mehr – mit und ohne Merkliste", () => {
  const { isDuplicateAt } = lade();
  for (const [abstand, soll] of [[500, true], [501, false]]) {
    for (const level of [1]) {
      const zeilen = [{ id: "wurzel", level: 0 }, { id: "a", level }];
      for (let k = 1; k < abstand; k++) zeilen.push({ id: `m${k}`, level });
      zeilen.push({ id: "a", level });
      assert.equal(isDuplicateAt(ansicht(zeilen), zeilen.length - 1, new WeakMap()), soll, `Merkliste ${abstand}`);
      assert.equal(isDuplicateAt(ansicht(zeilen), zeilen.length - 1, null), soll, `ohne ${abstand}`);
    }
    // oberste Zeile (eigene Unterhaltung): verglichen wird mit der Wurzel darüber
    const oben = [{ id: "a", level: 0 }];
    for (let k = 1; k < abstand; k++) oben.push({ id: `m${k}`, level: 1 });
    oben.push({ id: "a", level: 0 });
    assert.equal(isDuplicateAt(ansicht(oben), oben.length - 1, new WeakMap()), soll, `Wurzel ${abstand}`);
    assert.equal(isDuplicateAt(ansicht(oben), oben.length - 1, null), soll, `Wurzel ohne ${abstand}`);
  }
});

test("Doppelte: Zeile 1 zählt, Gruppenüberschrift, Zeile ohne Message-ID und kaputte Ansicht nie", () => {
  const { isDuplicateAt } = lade();
  const zwei = ansicht([{ id: "a", level: 0 }, { id: "a", level: 1 }]);
  assert.equal(isDuplicateAt(zwei, 1, new WeakMap()), true);
  assert.equal(isDuplicateAt(zwei, 0, new WeakMap()), false);
  assert.equal(isDuplicateAt(ansicht([{ id: "a", level: 0 }, { id: "a", level: 1, dummy: true }]), 1, new WeakMap()), false);
  assert.equal(isDuplicateAt(ansicht([{ id: "", level: 0 }, { id: "", level: 1 }]), 1, new WeakMap()), false);
  assert.equal(isDuplicateAt({ getLevel() { throw new Error("zu"); } }, 1, new WeakMap()), false);
});

function leseansicht({ neueste = false } = {}) {
  const { ConversationCards } = lade();
  const ordner = { URI: "mailbox://x/Inbox", getFlag: () => false };
  const box = { isConnected: true, classList: { contains: () => false }, cards: [], __mcRest: [], __mcNewest: neueste };
  box.querySelectorAll = () => box.cards;
  box.querySelector = () => null;
  box.append = k => box.cards.push(k);
  const karte = hdr => {
    const k = { __mcHdr: hdr, dataset: { messageId: hdr.messageId }, classList: { contains: () => false } };
    k.before = neu => box.cards.splice(box.cards.indexOf(k), 0, neu);
    return k;
  };
  const mail = (date, id = `m${date}@x`) => ({ messageKey: date, messageId: id, folder: ordner, date });
  box.cards.push(...(neueste ? [30, 10] : [10, 30]).map(d => karte(mail(d))));
  const conv = { __proto__: ConversationCards.prototype, box, enabled: () => true, makeCard: karte, refreshToolbar() {},
    placeMore() {}, related: () => true };
  return { conv, box, mail, ordner, daten: () => box.cards.map(c => c.__mcHdr.date) };
}

test("Neue Antwort: an ihrem Datum eingereiht, bei „neueste oben“ umgekehrt, am Ende angehängt", () => {
  const alt = leseansicht();
  alt.conv.arrived(alt.mail(20));
  alt.conv.arrived(alt.mail(40));
  assert.deepEqual(alt.daten(), [10, 20, 30, 40]);
  const neu = leseansicht({ neueste: true });
  neu.conv.arrived(neu.mail(20));
  neu.conv.arrived(neu.mail(5));
  assert.deepEqual(neu.daten(), [30, 20, 10, 5]);
});

test("Neue Mail in Papierkorb oder Junk, ohne Kopf oder ohne Zusammenhang kommt nicht in die Unterhaltung", () => {
  const u = leseansicht();
  for (const flag of [1, 2]) {
    const { context } = lade();
    context.Ci.nsMsgFolderFlags = { Trash: 1, Junk: 2, Queue: 4 };
    const conv = { __proto__: vm.runInContext("ConversationCards", context).prototype, box: u.box, enabled: () => true,
      related: () => true, makeCard: () => assert.fail("keine Karte"), refreshToolbar() {} };
    conv.arrived({ messageId: "z@x", date: 50, folder: { URI: "u", getFlag: f => f === flag } });
    conv.arrived(null);
  }
  u.conv.related = () => false;
  u.conv.arrived(u.mail(20));
  assert.deepEqual(u.daten(), [10, 30]);
});

function befehl(command, { flags = 0, newsgroups = false, pref, gewaehlt = false, archiving = [] } = {}) {
  const l = lade({ prefs: pref === undefined ? {} : { "mail.forward_message_mode": pref } });
  const aufrufe = [], geloescht = [], klassen = [];
  l.context.Ci.nsIMsgCompType = { ReplyToGroup: "Group", ReplyToSender: "Sender", ReplyAll: "All", EditAsNew: "New", Redirect: "Redirect",
    ReplyToList: "List", ForwardInline: "Inline", ForwardAsAttachment: "Attach" };
  l.context.Ci.nsMsgFolderFlags = { Newsgroup: 8 };
  l.context.Services.wm.getMostRecentWindow = () => ({ ComposeMessage: (type, _f, _o, uris) => aufrufe.push([type, ...uris]) });
  const folder = { URI: "f", flags, getUriForMsg: h => `f#${h.messageKey}`, deleteMessages: (...a) => geloescht.push(a) };
  const hdr = { messageKey: 7, folder };
  const conv = { archiving: new Set(archiving), refreshToolbar() {} };
  const box = { parentNode: { __mcConversation: conv }, querySelectorAll: () => [], querySelector: () => null };
  let weg = false;
  const card = { parentNode: box, classList: { contains: () => gewaehlt }, remove: () => (weg = true) };
  vm.runInContext("EnhancerMailkarten.prototype", l.context).cardAction({ gMessage: hdr, currentHeaderData: newsgroups ? { newsgroups: 1 } : {} }, card, command);
  return { aufrufe, geloescht, conv, weg: () => weg };
}

test("Kartenknöpfe: jeder Befehl öffnet seine Verfassen-Art, „Weiterleiten“ nach der Einstellung", () => {
  const art = (c, o) => befehl(c, o).aufrufe[0]?.[0];
  const soll = { cmd_reply: "Sender", cmd_replySender: "Sender", cmd_replyall: "All", cmd_editAsNew: "New", cmd_redirect: "Redirect",
    cmd_replylist: "List", cmd_forwardInline: "Inline", cmd_forwardAttachment: "Attach", cmd_forward: "Inline" };
  for (const [c, t] of Object.entries(soll)) assert.equal(art(c), t, c);
  assert.equal(art("cmd_forward", { pref: 0 }), "Attach");
  assert.equal(art("cmd_reply", { flags: 8 }), "Group");
  assert.equal(art("cmd_reply", { newsgroups: true }), "Group");
  assert.equal(art("cmd_replySender", { flags: 8 }), "Sender");
  assert.deepEqual(befehl("cmd_reply").aufrufe[0], ["Sender", "f#7"]);
});

test("Kartenknopf Löschen: in den Papierkorb mit Rückgängig, umrandete Karte sperrt; während des Archivierens nichts", () => {
  const e = befehl("cmd_deleteMessage", { gewaehlt: true });
  assert.equal(e.geloescht.length, 1);
  // deleteStorage, isMove, listener, allowUndo
  assert.deepEqual(e.geloescht[0].slice(2), [false, false, null, true]);
  assert.equal(e.weg(), true);
  assert.equal(e.conv.gesperrt, true);
  assert.equal(befehl("cmd_deleteMessage").conv.gesperrt, undefined);
  const a = befehl("cmd_deleteMessage", { archiving: ["f#7"] });
  assert.equal(a.geloescht.length, 0);
  assert.equal(a.weg(), false);
});

test("Geburtsjahr erst ab 1605: 1604 und früher gilt als ohne Jahr; Regel jährlich jedes Jahr", async () => {
  const l = lade();
  const neu = [];
  class CalEvent { e = {}; setProperty(n, v) { this.e[n] = v; } }
  class Info { regeln = []; appendRecurrenceItem(r) { this.regeln.push(r); } }
  const datum = () => ({ resetTo(...a) { this.teile = a.slice(0, 6); }, clone() { return datum(); } });
  l.context.ChromeUtils.importESModule = () => ({ CalEvent, CalRecurrenceInfo: Info,
    cal: { createDateTime: datum, dtz: { floating: "fl" }, createRecurrenceRule: () => ({ setComponent() {} }) } });
  const karte = (displayName, value) => ({ displayName, vCardProperties: { getFirstEntry: () => ({ value }) } });
  l.context.MailServices = { ab: { directories: [{ childCards: [karte("A", "1604-05-06"), karte("B", "1605-05-06")] }] } };
  const kalender = { getItemsAsArray: async () => [], addItem: async e => neu.push(e) };
  await vm.runInContext("EnhancerMailkarten.prototype", l.context).syncBirthdays.call({ birthdayCalendar: () => kalender });
  assert.deepEqual(neu.map(e => e.e.DESCRIPTION), [undefined, "Born 1605"]);
  assert.deepEqual(neu.map(e => [...e.startDate.teile]), [[2000, 4, 6, 0, 0, 0], [1605, 4, 6, 0, 0, 0]]);
  assert.deepEqual(neu.map(e => e.recurrenceInfo.regeln[0].interval), [1, 1]);
});

test("Karte im Bild: ein Viewport mit Versatz und eine hohe Karte – halbe Bildhöhe zählt", () => {
  const { cardSeen } = lade();
  assert.equal(cardSeen(1000, 2000, 1000, 1100), true);
  assert.equal(cardSeen(1051, 2000, 1000, 1100), false);
  assert.equal(cardSeen(1050, 2000, 1000, 1100), true);
});

test("Kartenhöhe: erst ab mehr als einem Pixel Überlauf zählt scrollHeight; Nachprüfen nur bei aktuellem Maß", () => {
  const { cardFitHeight, cardViewCurrent } = lade();
  const h = (scrollH, clientH) => cardFitHeight({ rest: 10, scrollH, clientH, content: 90, breite: 1, breiteVorher: 1 }).height;
  assert.equal(h(101, 100), 102);
  assert.equal(h(102, 100), 114);
  assert.equal(cardFitHeight({ rest: 10, scrollH: 90, clientH: 80, content: 90, ueberstand: 5, breite: 1, breiteVorher: 1 }).height, 107);
  const stand = o => cardViewCurrent({ browserH: 300, cardViewH: 300, paneH: 200, textViewH: 200, ...o });
  assert.equal(stand({ cardViewH: 301 }), true);
  assert.equal(stand({ cardViewH: 302 }), false);
  assert.equal(stand({ textViewH: 202 }), true);
  assert.equal(stand({ textViewH: 203 }), false);
});

test("Zugehörigkeit zur Unterhaltung: Verweis aller Stellen, derselbe Faden nur im selben Ordner, schon Gezeigtes nie", () => {
  const { ConversationCards } = lade();
  const related = ConversationCards.prototype.related;
  const ordner = {}, anderer = {};
  const bekannt = [{ messageId: "a", folder: ordner, threadId: 5 }];
  const hdr = (o = {}) => ({ messageId: "n", folder: anderer, threadId: 9, numReferences: 0, getStringReference: () => "", ...o });
  const refs = liste => ({ numReferences: liste.length, getStringReference: i => liste[i] });
  assert.equal(related(hdr(refs(["x", "a"])), bekannt), true);
  assert.equal(related(hdr(refs(["a", "x"])), bekannt), true);
  assert.equal(related(hdr(refs(["r"])), bekannt, [{ id: "r" }]), true);
  assert.equal(related(hdr(refs(["x"])), bekannt), false);
  assert.equal(related(hdr({ messageId: "a", ...refs(["a"]) }), bekannt), false);
  assert.equal(related(hdr({ messageId: "", ...refs(["a"]) }), bekannt), false);
  assert.equal(related(hdr({ folder: ordner, threadId: 5 }), bekannt), true);
  assert.equal(related(hdr({ folder: ordner, threadId: 6 }), bekannt), false);
  assert.equal(related(hdr({ folder: anderer, threadId: 5 }), bekannt), false);
});

test("Noch nicht gezeigte Mails: verschoben bleibt mit neuem Kopf, in Papierkorb, Junk oder gelöscht fällt genau sie weg", () => {
  const l = lade();
  l.context.Ci.nsMsgFolderFlags = { Trash: 1, Junk: 2 };
  const ordner = art => ({ URI: `o${art}`, getFlag: f => f === art });
  const kopf = k => ({ messageKey: k, messageId: `${k}@x`, folder: ordner(0) });
  const proto = vm.runInContext("ConversationCards", l.context).prototype;
  const lauf = moved => {
    const rest = [1, 2, 3].map(k => ({ id: `${k}@x`, hdr: kopf(k) }));
    let nachgezogen = 0;
    const box = { isConnected: true, __mcRest: rest, querySelector: () => null, querySelectorAll: () => [] };
    proto.restGone.call({ box, placeMore: () => nachgezogen++ }, [rest[1].hdr], moved);
    return { ids: rest.map(r => r.hdr.messageKey), nachgezogen };
  };
  assert.deepEqual(lauf([{ messageKey: 20, folder: ordner(0) }]), { ids: [1, 20, 3], nachgezogen: 0 });
  for (const moved of [[{ messageKey: 20, folder: ordner(1) }], [{ messageKey: 20, folder: ordner(2) }], []]) {
    assert.deepEqual(lauf(moved), { ids: [1, 3], nachgezogen: 1 });
  }
});

test("Anfang einer Unterhaltung: nach oben bis Ebene 0, Zeile 0 bleibt, verschwundene Zeile ergibt -1", () => {
  const { conversationRoot } = lade();
  const v = { getLevel: i => [0, 0, 1, 2, 1][i] };
  assert.equal(conversationRoot(v, 4), 1);
  assert.equal(conversationRoot(v, 1), 1);
  assert.equal(conversationRoot({ getLevel: () => 1 }, 3), 0);
  assert.equal(conversationRoot({ getLevel() { throw new Error("weg"); } }, 3), -1);
});

test("Geplante Mails zählen: nur Termine, Ordnerlisten nur bei Änderung, Aufrufe währenddessen ergeben eine weitere Runde", async () => {
  const l = lade();
  const proto = vm.runInContext("EnhancerMailkarten.prototype", l.context);
  const SendLater = vm.runInContext("SendLater", l.context);
  let runden = 0, gemeldet = 0;
  let koepfe = [1, 0, 1];
  const ordner = { URI: "o", msgDatabase: { enumerateMessages: () => koepfe } };
  const kaputt = { URI: "k", get msgDatabase() { throw new Error("noch keine"); } };
  const me = { scheduledWatchers: [() => gemeldet++], countScheduled: proto.countScheduled };
  SendLater.plannedAt = h => h;
  SendLater.draftFolders = async () => {
    if (++runden === 1) { me.countScheduled(); me.countScheduled(); }
    return [ordner, kaputt];
  };
  await me.countScheduled();
  assert.deepEqual([me.scheduledCount, runden, gemeldet, me.scheduledCounting], [2, 2, 1, false]);
  await me.countScheduled();
  assert.deepEqual([runden, gemeldet], [3, 1]);
  koepfe = [1];
  await me.countScheduled();
  assert.deepEqual([me.scheduledCount, gemeldet], [1, 2]);
});

function wahlbar({ karten = 2, rest = 0, stapel = false, gezeigt = null } = {}) {
  const { ConversationCards } = lade();
  const gewaehlt = new Set(), ruf = [];
  const box = { isConnected: true, __mcRest: Array(rest).fill({}), classList: { contains: c => stapel && c === "mc-stack-pile" } };
  const cards = Array.from({ length: karten }, (_, k) => {
    const card = { isConnected: true, __mcSeen: true, parentNode: box, __mcHdr: { folder: { getUriForMsg: () => `u#${k}` }, k },
      classList: { contains: c => c === "mc-selected" && gewaehlt.has(card), add: () => gewaehlt.add(card), remove: () => gewaehlt.delete(card) } };
    return card;
  });
  box.querySelectorAll = s => (s.includes("mc-selected") ? cards.filter(c => gewaehlt.has(c)) : cards);
  const cw = { gMessage: gezeigt === null ? null : cards[gezeigt].__mcHdr, displayMessage: uri => ruf.push([uri, conv.syncing]) };
  const conv = { __proto__: ConversationCards.prototype, box, browser: { contentWindow: cw }, refreshToolbar: () => ruf.push("leiste"), gesperrt: true };
  return { conv, cards, gewaehlt: () => cards.map(c => gewaehlt.has(c)), ruf };
}

test("Karte wählen: eine einzelne Mail nie, ab zwei (auch nur eine gezeigt) oder im Stapel; die alte Wahl fällt weg", () => {
  const einzeln = wahlbar({ karten: 1 });
  einzeln.conv.select(einzeln.cards[0]);
  assert.deepEqual(einzeln.gewaehlt(), [false]);
  for (const o of [{ karten: 1, rest: 1 }, { karten: 1, stapel: true }]) {
    const w = wahlbar(o);
    w.conv.select(w.cards[0]);
    assert.deepEqual(w.gewaehlt(), [true], JSON.stringify(o));
  }
  const u = wahlbar();
  u.conv.select(u.cards[0]);
  u.conv.select(u.cards[1]);
  assert.deepEqual(u.gewaehlt(), [false, true]);
  assert.equal(u.conv.gesperrt, false);
});

test("Karte wählen im eigenen Fenster: die Mailansicht zeigt sie, außer sie zeigt sie schon", () => {
  const u = wahlbar();
  u.conv.select(u.cards[1]);
  assert.deepEqual(u.ruf, ["leiste", ["u#1", true]]);
  assert.equal(u.conv.syncing, false);
  const schon = wahlbar({ gezeigt: 0 });
  schon.conv.select(schon.cards[0]);
  assert.deepEqual(schon.ruf, ["leiste"]);
});

test("Auswahl tönen: genau 200 gewählte Zeilen zählen noch", () => {
  const l = lade();
  const view = { rowCount: 3, getLevel: () => 0 };
  const win = { threadTree: { view, selectedIndices: Array(200).fill(2) }, gViewWrapper: { showThreaded: true } };
  assert.deepEqual([...vm.runInContext("EnhancerMailkarten.prototype", l.context).selectedConversations.call({}, win)], [2]);
});

test("Suche: eine neue Eingabe bricht die laufende Anhangsuche ab; späte Index-Treffer einer alten Suche zählen nicht", async () => {
  const l = lade();
  const proto = vm.runInContext("EnhancerMailkarten.prototype", l.context);
  const starts = [], antworten = [];
  let abgebrochen = 0;
  const a3 = { displayFolder: {}, browsingContext: { id: 1 }, document: { documentElement: { setAttribute() {}, removeAttribute() {} } } };
  const me = { mailSearchFilters: [], searchAttach: "alt", cancelAttachmentQuery: () => abgebrochen++, ownsSearch: () => true,
    searchFolder: () => "o", updateListHeader() {}, glodaEnabled: () => true, startMailSearch: (...x) => starts.push(x[3].term),
    glodaHits: () => new Promise(r => antworten.push(r)) };
  proto.mailSearch.call(me, {}, "erste", a3);
  assert.deepEqual([abgebrochen, me.searchAttach], [1, null]);
  proto.mailSearch.call(me, {}, "zweite", a3);
  antworten[0](new Map());
  antworten[1](new Map());
  await new Promise(r => setImmediate(r));
  assert.deepEqual(starts, ["zweite"]);
});

test("Kartenwahl per Taste: Alt+↑ wählt die vorige; ohne Umleitung der Befehle bleibt die Taste bei Thunderbird", () => {
  const { ConversationCards } = lade();
  const karte = (top, gewaehlt) => ({ top, classList: { contains: () => gewaehlt } });
  const a = karte(0, false), b = karte(900, true);
  const gewaehlt = [];
  const conv = { __proto__: ConversationCards.prototype, win: { matchMedia: () => ({ matches: true }) },
    box: { isConnected: true, scrollTop: 0, classList: { contains: () => false }, querySelectorAll: () => [a, b],
      getBoundingClientRect: () => ({ top: 0, bottom: 500 }), scrollTo() {} },
    keyZone: () => "conv", popupOpen: () => false, dialogOpen: () => false, searchOpen: () => false,
    cardBounds: (k, s) => ({ top: k.top, head: k.top + 80, selected: s }), select: k => gewaehlt.push(k), announce() {} };
  let verhindert = 0;
  const taste = () => ({ key: "ArrowUp", altKey: true, preventDefault: () => verhindert++, stopPropagation() {} });
  conv.onCardKey(taste(), false);
  assert.ok(gewaehlt.length === 1 && gewaehlt[0] === a);
  assert.equal(verhindert, 1);
  conv.cardsSelectable = false;
  conv.onCardKey(taste(), false);
  assert.equal(verhindert, 1);
});

test("Anhangsuche: nur die Treffer der laufenden Suche, je Mail nach Schlüssel, Kennung und Ordner", () => {
  const l = lade();
  let custom;
  l.context.MailServices = { filters: { getCustomTerm: () => null, addCustomTerm: c => (custom = c) } };
  const me = { searchAttach: null };
  vm.runInContext("EnhancerMailkarten.prototype", l.context).attachmentTerm.call(me);
  const hdr = { messageKey: 4, messageId: "a", folder: { URI: "f1" } };
  assert.equal(custom.match(hdr, "s1"), false);
  me.searchAttach = { id: "s1", hits: null };
  assert.equal(custom.match(hdr, "s1"), false);
  me.searchAttach.hits = new Map([[4, [{ uri: "f2", id: "b" }, { uri: "f1", id: "a" }]]]);
  assert.equal(custom.match(hdr, "s1"), true);
  assert.equal(custom.match(hdr, "s0"), false);
  assert.equal(custom.match({ ...hdr, messageKey: 5 }, "s1"), false);
  assert.equal(custom.match({ ...hdr, messageId: "b" }, "s1"), false);
  assert.equal(custom.match({ ...hdr, folder: { URI: "f3" } }, "s1"), false);
});

test("Gelöschte neue Fassung wird vergessen: die alte Karte gilt danach nur als weg", () => {
  const { ConversationCards } = lade();
  const ordner = { URI: "f" };
  const mail = k => ({ messageKey: k, messageId: "a", folder: ordner });
  const alt = mail(1), neu = mail(2);
  const card = { __mcHdr: alt, __mcTwin: neu, classList: { contains: () => false } };
  const conv = { box: { isConnected: true, classList: { contains: () => false }, querySelectorAll: () => [card] },
    swapCard: () => assert.fail("nicht ersetzen") };
  ConversationCards.prototype.cardsGone.call(conv, [neu]);
  assert.equal(card.__mcTwin, null);
  ConversationCards.prototype.cardsGone.call(conv, [alt]);
  assert.equal(card.__mcGone, true);
});
