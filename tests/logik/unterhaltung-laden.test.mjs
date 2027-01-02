// ConversationCards: Einblenden, Nachladen, ältere Mails, Kartentausch, Gesendet-Abgleich, Stapel und Fensterkante
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el } from "./dom-attrappe.mjs";

const klassen = (...start) => {
  const s = new Set(start);
  return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c), toggle: (c, an) => (an ? s.add(c) : s.delete(c)) };
};
const rechteck = (top, bottom, height = bottom - top) => () => ({ top, bottom, height });
const neu = () => {
  const g = lade();
  const Klasse = vm.runInContext("ConversationCards", g.context);
  const c = Object.create(Klasse.prototype);
  c.uhr = [];
  c.win = { setTimeout: (fn, ms) => c.uhr.push([fn, ms]) };
  c.pane = { classList: klassen("mc-conv-pending"), style: el().style, kinder: [], append(k) { this.kinder.push(k); } };
  return { g, c };
};
const karte = (top, bottom, extra = {}) => ({ getBoundingClientRect: rechteck(top, bottom), ...extra });
const kasten = (karten, extra = {}) => ({
  isConnected: true, classList: klassen("mc-conv-loading"), dataset: {}, getBoundingClientRect: rechteck(0, 500),
  querySelectorAll: () => karten, ...extra,
});

test("reveal: solange die Konversation lädt, bleibt sie unsichtbar; Stapel oder leere Ansicht erscheinen sofort", () => {
  const { c } = neu();
  c.box = kasten([]);
  c.reveal();
  assert.equal(c.pane.classList.contains("mc-conv-pending"), true);
  c.box.classList.remove("mc-conv-loading");
  c.reveal();
  assert.equal(c.pane.classList.contains("mc-conv-pending"), false);
  c.pane.classList.add("mc-conv-pending");
  c.box = null;
  c.reveal();
  assert.equal(c.pane.classList.contains("mc-conv-pending"), false);
});

test("checkReady: erst wenn jede Karte im Blickfeld vermessen ist, dann genau einmal fertig", () => {
  const { c } = neu();
  const a = karte(0, 80, { __mcFitted: true }), b = karte(100, 180), unten = karte(900, 980);
  const box = kasten([a, b, unten]);
  c.box = box;
  const rufe = [];
  c.loadNext = () => rufe.push("lade");
  c.scheduleSeen = () => rufe.push("gesehen");
  c.checkReady();
  assert.equal(box.classList.contains("mc-conv-loading"), true);
  b.__mcFitted = true;
  c.checkReady();
  assert.equal(box.classList.contains("mc-conv-loading"), false);
  assert.equal(box.dataset.mcReady, "fertig");
  assert.equal(c.pane.classList.contains("mc-conv-pending"), false);
  c.ready(box, "zeit");
  assert.equal(box.dataset.mcReady, "fertig");
  assert.deepEqual(rufe, ["lade", "gesehen"]);
});

test("ready: ein abgelöster Kasten meldet nichts mehr", () => {
  const { c } = neu();
  const alt = kasten([]);
  c.box = kasten([]);
  c.ready(alt);
  assert.equal(alt.dataset.mcReady, undefined);
  assert.equal(c.pane.classList.contains("mc-conv-pending"), true);
});

test("loadNext: unsichtbar höchstens zwei im Blickfeld, nach dem Einblenden höchstens vier samt Umgebung", () => {
  const { c } = neu();
  const karten = [0, 100, 200, 900, 1000, 1100].map(y => karte(y, y + 80));
  c.box = kasten(karten);
  c.wanted = new Set(karten);
  const geladen = [];
  c.loadCard = k => geladen.push(karten.indexOf(k));
  c.loadNext();
  assert.deepEqual(geladen, [0, 1]);
  assert.deepEqual(c.uhr.map(u => u[1]), [500, 5050, 500, 5050]);
  c.loadNext();
  assert.deepEqual(geladen, [0, 1]);
  c.loaded(karten[0]);
  assert.deepEqual(geladen, [0, 1, 2]);
  let nachgelegt = 0;
  c.loadNext = () => nachgelegt++;
  c.loaded(karten[0]); // schon frei: nichts Neues
  assert.equal(nachgelegt, 0);
  delete c.loadNext;
  c.box.classList.remove("mc-conv-loading");
  c.loadNext();
  assert.deepEqual(geladen, [0, 1, 2, 3, 4]);
  assert.equal(c.wanted.size, 1);
});

test("loadNext: ein liegengebliebener Zeitgeber gibt den Platz frei; ohne Wünsche passiert nichts", () => {
  const { c } = neu();
  const karten = [karte(0, 80), karte(100, 180), karte(200, 280)];
  c.box = kasten(karten);
  c.wanted = new Set(karten);
  const geladen = [];
  c.loadCard = k => geladen.push(k);
  c.loadNext();
  c.uhr[0][0]();
  assert.equal(geladen.length, 3);
  c.wanted = new Set();
  c.loadNext();
  c.box.isConnected = false;
  c.wanted = new Set(karten);
  c.loadNext();
  assert.equal(geladen.length, 3);
});

// Kasten für showEarlier: Kinder in Reihenfolge, der Rest-Knopf dazwischen
function verlauf(neuesteOben, daten, rest) {
  const { c, g } = neu();
  g.context.updateConversationCount = box => (box.gezaehlt = box.__mcRest.length);
  const kinder = [];
  const mache = date => ({ __mcHdr: { date }, date, getBoundingClientRect() { const y = kinder.indexOf(this) * 100; return { top: y, bottom: y + 100 }; } });
  const knopf = { get previousElementSibling() { return kinder[kinder.indexOf(knopf) - 1] ?? null; }, get nextElementSibling() { return kinder[kinder.indexOf(knopf) + 1] ?? null; }, getBoundingClientRect() { const y = kinder.indexOf(knopf) * 100; return { top: y, bottom: y + 100 }; } };
  const karten = daten.map(mache);
  kinder.push(...(neuesteOben ? [...karten, knopf] : [knopf, ...karten]));
  const box = {
    __mcNewest: neuesteOben, __mcRest: rest.map(date => ({ hdr: { date }, date })), scrollTop: 40,
    querySelector: () => knopf,
    querySelectorAll: () => kinder.filter(k => k !== knopf),
    insertBefore: (n, vor) => kinder.splice(vor ? kinder.indexOf(vor) : kinder.length, 0, n),
  };
  c.box = box;
  c.ownAddresses = () => [];
  c.makeCard = hdr => mache(hdr.date);
  c.placeMore = () => {};
  const beobachtet = [];
  c.observer = { observe: k => beobachtet.push(k.date) };
  return { c, box, knopf, reihe: () => kinder.map(k => (k === knopf ? "+" : k.date)), beobachtet };
}

test("showEarlier, neueste oben: ältere unten angestellt, die Karte über dem Knopf bleibt an ihrer Stelle", () => {
  const v = verlauf(true, [9, 8], [7, 6]);
  v.c.showEarlier(v.box);
  assert.deepEqual(v.reihe(), [9, 8, "+", 7, 6]);
  assert.deepEqual(v.beobachtet, [7, 6]);
  assert.equal(v.box.scrollTop, 40);
  assert.equal(v.box.__mcHold, null);
  assert.equal(v.box.gezaehlt, 0);
});

test("showEarlier, älteste oben: ältere davor, Rollstand wandert mit, Halt für nachwachsende Karten", () => {
  const v = verlauf(false, [8, 9], [7, 6]);
  v.c.showEarlier(v.box);
  assert.deepEqual(v.reihe(), ["+", 6, 7, 8, 9]);
  // die Karte unter dem Knopf (8) rückt von 100 auf 300
  assert.equal(v.box.scrollTop, 240);
  assert.equal(v.box.__mcHold.y, 300);
  assert.equal(v.box.__mcHold.el.date, 8);
});

test("showEarlier: höchstens 30 je Klick; fremder Kasten oder kein Rest tut nichts", () => {
  const v = verlauf(true, [100], Array.from({ length: 35 }, (x, i) => 90 - i));
  v.c.showEarlier(v.box);
  assert.equal(v.box.__mcRest.length, 5);
  const w = verlauf(true, [9], [7]);
  w.c.box = null;
  w.c.showEarlier(w.box);
  assert.deepEqual(w.reihe(), [9, "+"]);
  const leer = verlauf(true, [9], []);
  leer.c.showEarlier(leer.box);
  assert.equal(leer.box.gezaehlt, undefined);
});

// keepBelow: Karte wächst, was darunter im Bild steht, bleibt stehen
function rollen({ kartenUnten = 40, halt = false, folgt = true } = {}) {
  const { c } = neu();
  const lage = { y: 200 };
  const el_ = { isConnected: true, getBoundingClientRect: () => ({ top: lage.y }) };
  const box = { scrollTop: 100, getBoundingClientRect: () => ({ top: 50 }), __mcHold: halt ? { el: el_, y: 200 } : null };
  const k = { parentNode: box, nextElementSibling: el_, getBoundingClientRect: () => ({ bottom: kartenUnten }), compareDocumentPosition: () => (folgt ? 4 : 2) };
  c.box = box;
  return { c, box, k, lage };
}

test("keepBelow: Karte ganz über dem Blickfeld gleicht ihr Wachstum im Rollstand aus, kleiner als 1 px nicht", () => {
  const r = rollen();
  const nach = r.c.keepBelow(r.k);
  r.lage.y = 260;
  nach();
  assert.equal(r.box.scrollTop, 160);
  r.lage.y = 260;
  const nochmal = r.c.keepBelow(r.k);
  r.lage.y = 260.5;
  nochmal();
  assert.equal(r.box.scrollTop, 160);
});

test("keepBelow: sichtbare Karte, oben stehende Ansicht oder fremde Karte brauchen nichts", () => {
  assert.equal(rollen({ kartenUnten: 120 }).c.keepBelow(rollen({ kartenUnten: 120 }).k), null);
  const r = rollen({ kartenUnten: 120 });
  assert.equal(r.c.keepBelow(r.k), null);
  const oben = rollen();
  oben.box.scrollTop = 0;
  assert.equal(oben.c.keepBelow(oben.k), null);
  const fremd = rollen();
  fremd.k.parentNode = {};
  assert.equal(fremd.c.keepBelow(fremd.k), null);
});

test("keepBelow: nach dem Nachladen hält die Karte unter dem Knopf, auch bei sichtbar wachsender Karte darüber", () => {
  const r = rollen({ kartenUnten: 120, halt: true });
  const nach = r.c.keepBelow(r.k);
  r.lage.y = 230;
  nach();
  assert.equal(r.box.scrollTop, 130);
  assert.equal(r.box.__mcHold.y, 230);
  const darunter = rollen({ kartenUnten: 120, halt: true, folgt: false });
  assert.equal(darunter.c.keepBelow(darunter.k), null);
});

test("keepBelow: wer geblättert hat, verliert den Halt", () => {
  const r = rollen({ kartenUnten: 120, halt: true });
  r.lage.y = 150;
  assert.equal(r.c.keepBelow(r.k), null);
  assert.equal(r.box.__mcHold, null);
});

test("swapCard: neue Fassung an derselben Stelle, Rahmen und Beobachtung wandern mit", () => {
  const { c } = neu();
  const rufe = [];
  const neueKarte = { classList: klassen() };
  c.makeCard = hdr => (neueKarte.hdr = hdr, neueKarte);
  c.observer = { observe: k => rufe.push(["an", k]), unobserve: k => rufe.push(["ab", k]) };
  c.refreshToolbar = () => rufe.push(["leiste"]);
  const alt = { classList: klassen("mc-selected"), replaceWith: k => rufe.push(["tausch", k]) };
  assert.ok(c.swapCard(alt, "h") === neueKarte);
  assert.equal(neueKarte.hdr, "h");
  assert.equal(neueKarte.classList.contains("mc-selected"), true);
  assert.deepEqual(rufe.map(r => r[0]), ["ab", "tausch", "an", "leiste"]);
  assert.ok(rufe[0][1] === alt);
});

test("leftOutbox und syncSent: nur IMAP-Gesendet abgleichen, nur wenn eine gezeigte Mail den Postausgang verlassen hat", () => {
  const { c, g } = neu();
  g.context.Ci = { nsMsgFolderFlags: { SentMail: 512 } };
  const abgeglichen = [];
  const ordner = (name, wirft) => ({ updateFolder: w => { if (wirft) { throw new Error("x"); } abgeglichen.push([name, w]); } });
  const server = (type, ...o) => ({ type, rootFolder: { getFoldersWithFlags: f => (f == 512 ? o : []) } });
  g.context.MailServices = { accounts: { allServers: [server("pop3", ordner("pop")), server("imap", ordner("a", true), ordner("b")), server("imap", ordner("c"))] } };
  c.box = { isConnected: true, querySelectorAll: () => [{ dataset: { messageId: "m1" } }] };
  c.leftOutbox([{ messageId: "fremd" }, { messageId: "" }]);
  c.syncSent();
  assert.equal(abgeglichen.length, 0);
  c.leftOutbox([{ messageId: "m1" }]);
  c.win.msgWindow = "w";
  c.syncSent();
  assert.deepEqual(abgeglichen, [["b", "w"], ["c", "w"]]);
  c.syncSent();
  assert.equal(abgeglichen.length, 2);
  c.box.isConnected = false;
  c.leftOutbox([{ messageId: "m1" }]);
  assert.equal(c.sentPending, false);
});

test("renderStack: oberste Mail als Karte, dahinter höchstens drei Blätter; nichts gilt als gewählt", () => {
  for (const [anzahl, blaetter] of [[2, [1]], [3, [2, 1]], [9, [3, 2, 1]]]) {
    const { c } = neu();
    c.win.document = { createElementNS: (ns, tag) => el(tag, { dataset: {} }) };
    const rufe = [];
    c.observer = { disconnect: () => rufe.push("ab") };
    c.box = "alt";
    c.selectedHdr = {};
    c.retire = b => rufe.push(["weg", b]);
    c.watchSeen = b => rufe.push("gesehen");
    c.loadCard = k => rufe.push(["lade", k.className]);
    c.thread = true;
    c.renderStack({ messageId: "m" }, anzahl);
    const [box] = c.pane.kinder;
    assert.ok(c.box === box);
    assert.equal(box.className, "mc-stack");
    const [pile] = box.children;
    assert.deepEqual(pile.children.slice(0, -1).map(s => Number(s.dataset.n)), blaetter);
    assert.equal(pile.children.at(-1).dataset.messageId, "m");
    assert.deepEqual(JSON.parse(JSON.stringify(rufe)), ["ab", ["weg", "alt"], "gesehen", ["lade", "mc-conv-card"]]);
    assert.equal(c.selectedHdr, null);
    assert.equal(c.thread, false);
  }
});

test("fitWindowTop: unter die Kapseln der Knopfzeile, sonst unter die Leiste, ungeladen ohne Abstand", () => {
  const { c } = neu();
  const top = () => c.pane.style.getPropertyValue("--mc-conv-top");
  c.browser = null;
  c.fitWindowTop();
  assert.equal(top(), "");
  const q = (height, bottom) => ({ getBoundingClientRect: () => ({ height, bottom }) });
  const bar = (r, kapseln) => ({ contentDocument: { getElementById: () => ({ getBoundingClientRect: () => r, querySelectorAll: () => kapseln }) } });
  c.browser = bar({ height: 52, bottom: 52 }, [q(28, 40.2), q(28, 38), q(0, 99)]);
  c.fitWindowTop();
  assert.equal(top(), "49px");
  c.browser = bar({ height: 52, bottom: 52 }, []);
  c.fitWindowTop();
  assert.equal(top(), "60px");
  c.browser = bar({ height: 0, bottom: 52 }, []);
  c.fitWindowTop();
  assert.equal(top(), "0px");
  c.browser = { get contentDocument() { throw new Error("noch nicht da"); } };
  c.fitWindowTop();
  assert.equal(top(), "0px");
});
