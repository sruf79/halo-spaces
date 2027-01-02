// Mail: Konversation erscheint erst fertig und ohne markierte Mail (Board Qywmk) – wann sie sichtbar wird und
// auf welche Mail Antworten und Weiterleiten wirken
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { conversationTarget, conversationReady } = lade();
const ordner = {};
const karte = (date, sel = false, folder = ordner) => ({ __mcHdr: { folder, date }, sel });
const gewaehlt = c => c.sel;

test("Konversation: ohne gewählte Karte wirkt Antworten auf die neueste Mail, gleich in welcher Reihenfolge", () => {
  const alt = karte(100), neu = karte(300), mitte = karte(200);
  assert.equal(conversationTarget([neu, mitte, alt], gewaehlt), neu);
  assert.equal(conversationTarget([alt, mitte, neu], gewaehlt), neu);
});

test("Konversation: angeklickte Karte ist das Ziel, auch wenn sie älter ist", () => {
  const alt = karte(100, true), neu = karte(300);
  assert.equal(conversationTarget([neu, alt], gewaehlt), alt);
});

test("Konversation: Karten ohne Ordner zählen nicht, ohne Karten kein Ziel", () => {
  const ohne = karte(500, false, null), alt = karte(100);
  assert.equal(conversationTarget([ohne, alt], gewaehlt), alt);
  assert.equal(conversationTarget([], gewaehlt), null);
  assert.equal(conversationTarget([ohne], gewaehlt), null);
});

test("Konversation: sichtbar erst, wenn jede Karte im Blickfeld vermessen ist", () => {
  // oberste fertig, zweite beginnt noch im Blickfeld und ist leer: noch nicht zeigen
  assert.equal(conversationReady([{ top: 60, fitted: true }, { top: 400, fitted: false }], 800), false);
  // oberste noch leer, die ältere schon fertig (der Fehler aus dem Video): nicht zeigen
  assert.equal(conversationReady([{ top: 60, fitted: false }, { top: 400, fitted: true }], 800), false);
  assert.equal(conversationReady([{ top: 60, fitted: true }, { top: 400, fitted: true }], 800), true);
});

test("Konversation: Karten unterhalb des Blickfelds dürfen nachladen", () => {
  assert.equal(conversationReady([{ top: 60, fitted: true }, { top: 900, fitted: false }, { top: 1500, fitted: false }], 800), true);
  // Karte genau an der Unterkante beginnt nicht im Blickfeld
  assert.equal(conversationReady([{ top: 60, fitted: true }, { top: 800, fitted: false }], 800), true);
});

test("Konversation: ohne Karte im Blickfeld nie fertig (dann zeigt sie die Höchstzeit)", () => {
  assert.equal(conversationReady([], 800), false);
  assert.equal(conversationReady([{ top: 900, fitted: true }], 800), false);
});

test("Konversation: Karten laden der Reihe nach, zuerst im Blickfeld, die übrigen erst, wenn sie zu sehen ist", () => {
  const { conversationNext } = lade();
  const view = { top: 0, bottom: 300 };
  const reihe = [[0, 100], [100, 200], [200, 320], [320, 440]].map(([top, bottom], nr) => ({ nr, top, bottom, wanted: true }));
  const nrn = (...a) => [...conversationNext(...a)].map(c => c.nr);
  assert.deepEqual(nrn(reihe, view, 2, false), [0, 1]);
  assert.deepEqual(nrn(reihe, view, 9, false), [0, 1, 2]);
  assert.deepEqual(nrn(reihe, view, 9, true), [0, 1, 2, 3]);
  assert.deepEqual(nrn(reihe, view, 0, true), []);
  assert.deepEqual(nrn(reihe, view, -1, true), []);
  // schon geladene oder zu weit entfernte zählen nicht; über dem Blickfeld erst nach dem Sichtbaren
  assert.deepEqual(nrn(reihe.map(c => ({ ...c, wanted: c.nr != 1 })), { top: 150, bottom: 300 }, 2, true), [2, 0]);
});

// Mails einer langen Konversation, neueste zuerst; same über die Nummer (in Thunderbird über Ordner und Schlüssel)
const faden = n => Array.from({ length: n }, (_, i) => ({ nr: n - i }));
const gleich = (a, b) => a.nr == b.nr;
const nummern = list => list.map(m => m.nr);

test("Konversation: die neuesten 30 und immer die gewählte Mail, der Rest bleibt für den Knopf", () => {
  const { conversationPick } = lade();
  for (const [n, gewaehlt, gezeigt, rest] of [[30, 1, 30, 0], [31, 1, 31, 0], [31, 31, 30, 1], [45, 1, 31, 14], [100, 40, 31, 69], [100, 71, 30, 70]]) {
    const r = conversationPick(faden(n), { nr: gewaehlt }, 30, gleich);
    assert.equal(r.shown.length, gezeigt, `${n} Mails, ${gewaehlt} gewählt: gezeigt`);
    assert.equal(r.rest.length, rest, `${n} Mails, ${gewaehlt} gewählt: Rest`);
    assert.ok(nummern(r.shown).includes(gewaehlt), `${n} Mails: gewählte Mail ${gewaehlt} dabei`);
    // nichts doppelt, nichts verloren, beide Teile neueste zuerst
    assert.deepEqual([...nummern(r.shown), ...nummern(r.rest)].sort((a, b) => b - a), nummern(faden(n)));
    for (const teil of [r.shown, r.rest]) {
      assert.deepEqual(nummern(teil), nummern(teil).sort((a, b) => b - a));
    }
  }
});

test("Konversation: gewählte Mail zählt auch als anderes Objekt derselben Mail (Ordner und Schlüssel)", () => {
  const { conversationPick } = lade();
  const kopf = (uri, messageKey) => ({ folder: { URI: uri }, messageKey });
  const mails = [kopf("a", 3), kopf("b", 1), kopf("a", 1)];
  const r = conversationPick(mails, kopf("a", 1), 1);
  assert.deepEqual([...r.shown], [mails[0], mails[2]]);
  assert.deepEqual([...r.rest], [mails[1]]);
});

test("Konversation: Platz nachgeladener Mails und des Knopfs in beiden Reihenfolgen", () => {
  const { conversationSlot } = lade();
  // neueste oben: hinter die jüngeren, vor die ältere gewählte Mail
  assert.equal(conversationSlot([90, 80, 10], 50, true), 2);
  assert.equal(conversationSlot([90, 80], 50, true), -1);
  // älteste oben: hinter die gewählte ältere Mail, vor die jüngeren
  assert.equal(conversationSlot([10, 80, 90], 50, false), 1);
  assert.equal(conversationSlot([80, 90], 50, false), 0);
  // gleiches Datum: die nachgeladene gilt als älter
  assert.equal(conversationSlot([90, 50, 10], 50, true), 2);
  assert.equal(conversationSlot([10, 50, 90], 50, false), 1);
});

// Mail: Konversation liest eine Karte erst, wenn sie im Bild war (wie Apple Mail; vorher galt jede geladene Karte,
// auch außerhalb des Bildes, sofort als gelesen)
const { cardSeen } = lade();

test("Konversation: Karte ganz oder zur Hälfte im Bild gilt als gesehen", () => {
  assert.equal(cardSeen(10, 300, 0, 800), true);
  assert.equal(cardSeen(-100, 100, 0, 800), true);
});

test("Konversation: Karte außerhalb des Bildes (im Ladeumkreis darunter oder darüber) gilt nicht als gesehen", () => {
  assert.equal(cardSeen(900, 1400, 0, 800), false);
  assert.equal(cardSeen(800, 1400, 0, 800), false);
  assert.equal(cardSeen(-600, -10, 0, 800), false);
});

test("Konversation: nur ein Streifen einer hohen Karte unten im Bild reicht erst ab 120 px", () => {
  assert.equal(cardSeen(760, 2000, 0, 800), false);
  assert.equal(cardSeen(680, 2000, 0, 800), true);
});

test("Konversation: Karte ohne Höhe (noch nicht vermessen) nie gesehen, niedriges Bild zur Hälfte", () => {
  assert.equal(cardSeen(100, 100, 0, 800), false);
  assert.equal(cardSeen(0, 1000, 0, 100), true);
  assert.equal(cardSeen(60, 1000, 0, 100), false);
});

test("Konversation: unter einer noch ladenden Karte im Bild gilt keine als gesehen, nach dem Vermessen oder 5 s wieder", () => {
  const { ConversationCards } = lade();
  const karte = (top, bottom, mehr) => ({ getBoundingClientRect: () => ({ top, bottom }), __mcShown: true, __mcFitted: true, ...mehr });
  const gelesen = (...cards) => {
    const out = [];
    const box = { isConnected: true, classList: { contains: () => false }, querySelectorAll: () => cards,
      getBoundingClientRect: () => ({ top: 0, bottom: 800 }) };
    ConversationCards.prototype.markSeen.call({ box, windowActive: () => true, markCardRead: c => out.push(cards.indexOf(c)) });
    return out;
  };
  const jetzt = Date.now();
  // die neueste lädt noch (niedriger Rahmen), die nächste ist schon fertig und steht kurz im Bild
  assert.deepEqual(gelesen(karte(0, 100, { __mcShown: false, __mcFitted: false, __mcLoadStart: jetzt }), karte(110, 300)), []);
  // wartet noch auf einen freien Platz
  assert.deepEqual(gelesen(karte(0, 100, { __mcShown: false, __mcFitted: false }), karte(110, 300)), []);
  // vermessen: lang schiebt sie die nächste aus dem Bild, kurz bleiben beide darin
  assert.deepEqual(gelesen(karte(0, 1600), karte(1610, 1800)), [0]);
  assert.deepEqual(gelesen(karte(0, 100), karte(110, 300)), [0, 1]);
  // lädt sie gar nicht, zählen die Karten darunter nach 5 s doch
  assert.deepEqual(gelesen(karte(0, 100, { __mcShown: false, __mcFitted: false, __mcLoadStart: jetzt - 6000 }), karte(110, 300)), [1]);
  // ladende Karte über oder unter dem Bild hält nichts auf
  assert.deepEqual(gelesen(karte(-200, -10, { __mcShown: false, __mcFitted: false, __mcLoadStart: jetzt }), karte(0, 300)), [1]);
  assert.deepEqual(gelesen(karte(0, 790), karte(900, 1000, { __mcShown: false, __mcFitted: false, __mcLoadStart: jetzt })), [0]);
});

test("Konversation: jede ladende Karte merkt ihren Beginn, und nach Ablauf der 5 s wird erneut geprüft, was gesehen ist", () => {
  const { ConversationCards } = lade();
  const karte = { getBoundingClientRect: () => ({ top: 0, bottom: 100 }) };
  const box = { isConnected: true, classList: { contains: () => false }, querySelectorAll: () => [karte],
    getBoundingClientRect: () => ({ top: 0, bottom: 800 }) };
  const wecker = [];
  let geladen = 0, geprueft = 0;
  const davor = Date.now();
  ConversationCards.prototype.loadNext.call({ box, wanted: new Set([karte]), win: { setTimeout: (fn, ms) => wecker.push({ fn, ms }) },
    loaded() {}, loadCard: () => { geladen++; }, scheduleSeen: () => { geprueft++; } });
  assert.equal(geladen, 1);
  assert.ok(karte.__mcLoadStart >= davor && karte.__mcLoadStart <= Date.now());
  // ohne diesen Wecker blieben die Karten unter einer Mail, die nie lädt, bis zum nächsten Scrollen ungelesen
  assert.equal(geprueft, 0);
  wecker.filter(w => w.ms > 5000).forEach(w => w.fn());
  assert.equal(geprueft, 1);
});

test("Konversation: die in der Liste gewählte Mail wird auch als anderes Objekt erkannt (Ordner und Schlüssel)", () => {
  const { ConversationCards } = lade();
  const kopf = (uri, messageKey) => ({ folder: { URI: uri }, messageKey });
  const ist = (sel, hdr) => ConversationCards.prototype.isSelectedHdr.call({ selectedHdr: sel }, hdr);
  assert.equal(ist(kopf("a", 1), kopf("a", 1)), true);
  assert.equal(ist(kopf("a", 1), kopf("b", 1)), false);
  assert.equal(ist(null, kopf("a", 1)), false);
});

test("Konversation: angeklickt heißt gelesen, einmal je Karte, auch wenn sie keinen Rahmen bekommt", () => {
  const { ConversationCards } = lade();
  const gelesen = [];
  const card = { isConnected: true, __mcHdr: { isRead: false, folder: { markMessagesRead: (h, v) => gelesen.push(v) } } };
  const conv = { __proto__: ConversationCards.prototype, cardsSelectable: false };
  conv.select(card);
  conv.select(card);
  assert.deepEqual(gelesen, [true]);
  assert.equal(card.__mcSeen, true);
});

test("Konversation: ohne „automatisch als gelesen markieren“ liest auch der Klick nicht", () => {
  const { ConversationCards } = lade({ prefs: { "mailnews.mark_message_read.auto": false } });
  const gelesen = [];
  const card = { isConnected: true, __mcHdr: { isRead: false, folder: { markMessagesRead: (h, v) => gelesen.push(v) } } };
  ConversationCards.prototype.markCardRead.call({}, card);
  assert.deepEqual(gelesen, []);
});

// Mail-Tab im Hintergrund: Thunderbird lässt die Mailansicht mit Liste dort sichtbar (document.hidden falsch), eine
// neu eingetroffene Antwort darf trotzdem nicht ungesehen gelesen werden; der Tab kommt nach vorn: neu prüfen
test("Konversation: im Mail-Tab im Hintergrund gilt das Fenster nicht als aktiv, ohne Tab wie bisher", () => {
  const { ConversationCards, context } = lade();
  const top = { document: {} };
  context.Services.focus.activeWindow = top;
  const aktiv = win => ConversationCards.prototype.windowActive.call({ win });
  const ansicht = tab => ({ top, document: { hidden: false }, ...(tab ? { tabOrWindow: tab } : {}) });
  assert.equal(aktiv(ansicht({ selected: false })), false);
  assert.equal(aktiv(ansicht({ selected: true })), true);
  assert.equal(aktiv(ansicht(null)), true);
  // eigenes Fenster: tabOrWindow ist das Fenster selbst (kein „selected“)
  assert.equal(aktiv(ansicht(top)), true);
  // sonst wie bisher: anderes Programm vorn bzw. Ansicht unsichtbar
  context.Services.focus.activeWindow = {};
  assert.equal(aktiv(ansicht({ selected: true })), false);
  context.Services.focus.activeWindow = top;
  assert.equal(aktiv({ top, document: { hidden: true } }), false);
});

test("Konversation: wechselt der Mail-Tab nach vorn, wird neu geprüft, ob Karten im Bild sind", () => {
  const { ConversationCards } = lade();
  const tabHoerer = [];
  const top = { addEventListener() {}, document: { addEventListener: (type, fn) => tabHoerer.push(type) } };
  const win = { top, AbortController, document: { addEventListener() {} } };
  const conv = { __proto__: ConversationCards.prototype, win };
  conv.watchSeen({ addEventListener() {} });
  assert.deepEqual(tabHoerer, ["TabSelect"]);
});

test("Konversation: neue Fassung derselben Mail im selben Ordner ersetzt die Karte, sobald die alte gelöscht ist (beide Reihenfolgen)", () => {
  const { ConversationCards } = lade();
  const ordner = { URI: "mailbox://x/Inbox", getFlag: () => false };
  const klassen = (...c) => { const s = new Set(c); return { contains: x => s.has(x), toggle: (x, an) => (an ? s.add(x) : s.delete(x)) }; };
  const aufbau = () => {
    const box = { isConnected: true, classList: klassen(), cards: [], __mcRest: [] };
    box.querySelectorAll = () => box.cards;
    const karte = (hdr, ...c) => {
      const k = { __mcHdr: hdr, dataset: { messageId: hdr.messageId }, classList: klassen(...c) };
      k.replaceWith = neu => { box.cards[box.cards.indexOf(k)] = neu; };
      return k;
    };
    const alt = { messageKey: 1, messageId: "a@x", folder: ordner, date: 1 }, andere = { messageKey: 2, messageId: "b@x", folder: ordner, date: 2 };
    box.cards.push(karte(alt, "mc-selected"), karte(andere));
    const conv = { __proto__: ConversationCards.prototype, box, enabled: () => true, makeCard: h => karte(h), refreshToolbar() {} };
    return { conv, box, alt, neu: { messageKey: 9, messageId: "a@x", folder: ordner, date: 1 } };
  };
  // neu zuerst, dann gelöscht
  let x = aufbau();
  x.conv.arrived(x.neu);
  assert.equal(x.box.cards[0].__mcHdr, x.alt, "vor dem Löschen bleibt die Karte");
  x.conv.cardsGone([x.alt]);
  assert.equal(x.box.cards[0].__mcHdr, x.neu);
  assert.ok(x.box.cards[0].classList.contains("mc-selected"), "Rahmen bleibt");
  assert.equal(x.box.cards.length, 2);
  // gelöscht zuerst, dann neu
  x = aufbau();
  x.conv.cardsGone([x.alt]);
  assert.equal(x.box.cards[0].__mcGone, true);
  x.conv.arrived(x.neu);
  assert.equal(x.box.cards[0].__mcHdr, x.neu);
  // anderer Ordner: kein Ersatz
  x = aufbau();
  x.conv.arrived({ ...x.neu, folder: { URI: "mailbox://x/Archiv", getFlag: () => false } });
  x.conv.cardsGone([x.alt]);
  assert.equal(x.box.cards[0].__mcHdr, x.alt);
  // Entwurfskarte: nie über diesen Weg
  x = aufbau();
  x.box.cards[0].classList = klassen("mc-draft");
  x.conv.cardsGone([x.alt]);
  assert.ok(!x.box.cards[0].__mcGone);
});
