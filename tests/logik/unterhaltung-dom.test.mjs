// Unterhaltung mit DOM-Attrappen: Zeigen und Aufbauen, Lücke mit älteren Mails, Stapel, Karten laden und vermessen,
// Postausgang, Zitate einklappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const tick = () => new Promise(r => setImmediate(r));

class El {
  constructor(tag = "div") {
    this.localName = tag; this.children = []; this.parentNode = null; this.attrs = {}; this.dataset = {}; this.hoerer = {};
    this.textContent = ""; this.scrollTop = 0; this.rect = { top: 0, bottom: 0, height: 0, width: 0 };
    const style = {};
    this.style = Object.assign(style, { setProperty: (n, v) => (style[n] = v) });
    const set = new Set();
    this.classes = set;
    this.classList = { add: (...c) => c.forEach(x => set.add(x)), remove: (...c) => c.forEach(x => set.delete(x)), contains: c => set.has(c),
      toggle: (c, an = !set.has(c)) => (an ? set.add(c) : set.delete(c)) };
  }
  set className(v) { this.classes.clear(); v.split(" ").filter(Boolean).forEach(c => this.classes.add(c)); }
  get className() { return [...this.classes].join(" "); }
  get isConnected() { return this.root || !!this.parentNode?.isConnected; }
  get firstChild() { return this.children[0] || null; }
  get nextElementSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) + 1] || null; }
  get previousElementSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) - 1] || null; }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  removeAttribute(n) { delete this.attrs[n]; }
  append(...c) { c.forEach(x => this.insertBefore(x, null)); }
  insertBefore(x, ref) {
    x.remove();
    const i = ref ? this.children.indexOf(ref) : this.children.length;
    this.children.splice(i < 0 ? this.children.length : i, 0, x);
    x.parentNode = this;
  }
  remove() { const p = this.parentNode; if (p) { p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; } }
  passt(s) {
    const m = s.match(/^([a-z]*)((?:[.#][\w-]+)*)$/);
    if (!m) return false;
    if (m[1] && m[1] !== this.localName) return false;
    return (m[2].match(/[.#][\w-]+/g) || []).every(t => (t[0] === "." ? this.classes.has(t.slice(1)) : this.id === t.slice(1)));
  }
  querySelectorAll(sel) {
    const direkt = sel.startsWith(":scope > "), s = sel.replace(":scope > ", "");
    const alle = direkt ? this.children : this.children.flatMap(function tief(c) { return [c, ...c.children.flatMap(tief)]; });
    return alle.filter(c => c.passt(s));
  }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  closest(s) { return this.passt(s) ? this : this.parentNode?.closest(s) || null; }
  addEventListener(t, fn) { (this.hoerer[t] ||= []).push(fn); }
  sende(t, ev = {}) { const e = { target: this, stopPropagation() { e.gestoppt = true; }, preventDefault() {}, ...ev }; (this.hoerer[t] || []).forEach(fn => fn(e)); return e; }
  getBoundingClientRect() { return this.rect; }
}

const doc = () => ({ createElementNS: (_n, t) => new El(t), createXULElement: t => new El(t), hidden: false });

function umgebung({ prefs = {} } = {}) {
  const l = lade({ prefs });
  const uhr = [];
  l.context.setTimeout = (fn, ms) => uhr.push({ fn, ms });
  l.context.clearTimeout = () => {};
  l.context.Ci = { nsMsgFolderFlags: { SentMail: 1, Drafts: 2, Trash: 4, Junk: 8, Queue: 16 }, nsMsgViewSortType: {} };
  l.context.MailServices = { accounts: { allIdentities: [{ email: "Ich@Example.invalid" }, {}] },
    headerParser: { parseDecodedHeader: a => [{ email: a }] } };
  const proto = vm.runInContext("ConversationCards", l.context).prototype;
  const win = { document: doc(), setTimeout: (fn, ms) => uhr.push({ fn, ms }), top: {}, requestAnimationFrame: fn => uhr.push({ fn, ms: 0 }),
    IntersectionObserver: class { constructor(fn) { this.fn = fn; this.beobachtet = []; } observe(c) { this.beobachtet.push(c); }
      unobserve(c) { this.beobachtet = this.beobachtet.filter(x => x !== c); } disconnect() { this.beobachtet = []; } } };
  const pane = new El();
  pane.root = true;
  const conv = { __proto__: proto, win, pane, seq: 0, box: null, refreshToolbar() {}, scheduleSeen() {} };
  return { ...l, conv, win, pane, uhr };
}

const mail = (date, o = {}) => ({ date, messageId: `m${date}`, messageKey: date, author: "a@example.invalid", mime2DecodedSubject: `Betreff ${date}`,
  isRead: true, folder: { URI: "f", getFlag: () => false, getUriForMsg: h => `u#${h.messageKey}` }, ...o });

test("Eingestellt und eigene Adressen: Standard an, Adressen klein, ohne Adresse übergangen", () => {
  assert.equal(umgebung().conv.enabled(), true);
  assert.equal(umgebung({ prefs: { "extensions.mailcards.fullConversation": false } }).conv.enabled(), false);
  assert.deepEqual([...umgebung().conv.ownAddresses()], ["ich@example.invalid"]);
});

test("Karte: eigene Mail am Gesendet-Ordner oder an der Adresse, Entwurf am Entwürfe-Ordner", () => {
  const { conv } = umgebung();
  const klassen = m => conv.makeCard(m).className.split(" ").sort();
  assert.deepEqual(klassen(mail(1)), ["mc-conv-card"]);
  assert.deepEqual(klassen(mail(1, { author: "ICH@example.invalid" })), ["mc-conv-card", "mc-own"]);
  assert.deepEqual(klassen(mail(1, { folder: { getFlag: f => f === 1 } })), ["mc-conv-card", "mc-own"]);
  const k = conv.makeCard(mail(7));
  assert.equal(k.dataset.messageId, "m7");
  assert.equal(k.__mcHdr.date, 7);
});

test("Zeigen: ab zwei Mails wird aufgebaut; eine einzelne, aus oder überholt bleibt Thunderbirds Ansicht", async () => {
  const lauf = async (messages, o = {}, prefs = {}) => {
    const { conv, pane, uhr } = umgebung({ prefs });
    const gebaut = [];
    conv.collect = async () => { if (o.ueberholt) conv.seq++; return { messages, rest: [], indexed: true }; };
    conv.render = (...a) => gebaut.push(a[2].thread);
    const p = conv.show(mail(1), { thread: true, copies: o.copies });
    const wartend = pane.classList.contains("mc-conv-pending");
    await p;
    return { gebaut, wartend, verdeckt: pane.classList.contains("mc-conv-pending"), conv, uhr };
  };
  const zwei = await lauf([mail(1), mail(2)]);
  assert.deepEqual([zwei.gebaut, zwei.wartend, zwei.verdeckt], [[true], true, false]);
  assert.equal(zwei.uhr.find(z => z.ms === 400) !== undefined, true);
  assert.equal(zwei.conv.copies, null);
  const eins = await lauf([mail(1)], { copies: true });
  assert.deepEqual([eins.gebaut, eins.verdeckt, eins.conv.copies.messageKey], [[], false, 1]);
  const aus = await lauf([mail(1), mail(2)], {}, { "extensions.mailcards.fullConversation": false });
  assert.deepEqual([aus.gebaut, aus.wartend, aus.conv.shown], [[], false, null]);
  const alt = await lauf([mail(1), mail(2)], { ueberholt: true });
  assert.deepEqual([alt.gebaut, alt.verdeckt], [[], true]);
  const leer = umgebung();
  leer.pane.classList.add("mc-conv-pending");
  await leer.conv.show(null);
  assert.equal(leer.pane.classList.contains("mc-conv-pending"), false);
});

test("Freigeben: erst wenn die sichtbaren Karten vermessen sind; die Höchstzeit gilt nur für die eigene Konversation", () => {
  const { conv, pane } = umgebung();
  const box = new El();
  box.className = "mc-conv-loading";
  box.rect = { top: 0, bottom: 500 };
  const karte = (top, fertig) => { const c = new El(); c.className = "mc-conv-card"; c.rect = { top }; c.__mcFitted = fertig; return c; };
  const oben = karte(0, true), mitte = karte(200, false), unten = karte(900, false);
  box.append(oben, mitte, unten);
  pane.append(box);
  conv.box = box;
  conv.loadNext = () => {};
  pane.classList.add("mc-conv-pending");
  conv.reveal();
  assert.equal(pane.classList.contains("mc-conv-pending"), true);
  conv.checkReady();
  assert.equal(box.classList.contains("mc-conv-loading"), true);
  conv.ready(new El(), "zeit");
  assert.equal(box.classList.contains("mc-conv-loading"), true);
  mitte.__mcFitted = true;
  conv.checkReady();
  assert.deepEqual([box.classList.contains("mc-conv-loading"), box.dataset.mcReady, pane.classList.contains("mc-conv-pending")], [false, "fertig", false]);
});

test("Laden der Reihe nach: unsichtbar zwei, sichtbar vier zugleich; ein fertiger Platz lädt die nächste", () => {
  for (const [klasse, frei] of [["mc-conv-loading", 2], ["", 4]]) {
    const { conv, uhr } = umgebung();
    const box = new El();
    box.root = true;
    box.className = klasse;
    box.rect = { top: 0, bottom: 1000 };
    const cards = Array.from({ length: 6 }, (_, k) => { const c = new El(); c.className = "mc-conv-card"; c.rect = { top: k * 100, bottom: k * 100 + 90 }; return c; });
    box.append(...cards);
    const geladen = [];
    Object.assign(conv, { box, wanted: new Set(cards), loadCard: c => geladen.push(cards.indexOf(c)) });
    conv.loadNext();
    assert.equal(geladen.length, frei);
    assert.equal(conv.wanted.size, 6 - frei);
    conv.loaded(cards[geladen[0]]);
    assert.equal(geladen.length, frei + 1);
    conv.loaded(cards[geladen[0]]);
    assert.equal(geladen.length, frei + 1);
    // Höchstzeit je Karte
    assert.equal(uhr.filter(z => z.ms === 500).length, frei + 1);
    uhr.filter(z => z.ms === 500)[1].fn();
    assert.equal(geladen.length, frei + 2);
  }
});

function lueckeMit(neueste, anzahl) {
  const u = umgebung();
  const box = new El();
  box.root = true;
  box.__mcNewest = neueste;
  const gezeigt = neueste ? [100, 90] : [90, 100];
  box.append(...gezeigt.map(d => u.conv.makeCard(mail(d))));
  box.__mcRest = Array.from({ length: anzahl }, (_, k) => ({ hdr: mail(80 - k), id: `m${80 - k}`, date: 80 - k }));
  u.conv.box = box;
  const daten = () => box.children.map(c => (c.classList.contains("mc-conv-more") ? "knopf" : c.__mcHdr.date));
  return { ...u, box, daten };
}

test("Ältere Mails: Knopf in der Lücke, Zahl höchstens 30, ein Knopfdruck holt sie an ihren Platz", () => {
  const n = lueckeMit(true, 1);
  n.conv.placeMore(n.box);
  assert.deepEqual(n.daten(), [100, 90, "knopf"]);
  assert.equal(n.box.querySelector(".mc-conv-more").firstChild.textContent, "Show 1 Earlier Message");
  const a = lueckeMit(false, 31);
  a.conv.placeMore(a.box);
  assert.deepEqual(a.daten(), ["knopf", 90, 100]);
  const knopf = a.box.querySelector(".mc-conv-more").firstChild;
  assert.equal(knopf.textContent, "Show 30 Earlier Messages");
  knopf.sende("click");
  assert.equal(a.box.children.length, 33);
  assert.deepEqual(a.daten().slice(0, 3), ["knopf", 51, 52]);
  assert.deepEqual(a.daten().slice(-2), [90, 100]);
  assert.equal(knopf.textContent, "Show 1 Earlier Message");
  knopf.sende("click");
  assert.ok(a.box.querySelector(".mc-conv-more") === null);
  assert.equal(a.daten()[0], 50);
  const u = lueckeMit(true, 2);
  u.conv.placeMore(u.box);
  u.box.querySelector(".mc-conv-more").firstChild.sende("click");
  assert.deepEqual(u.daten(), [100, 90, 80, 79]);
});

test("Ältere Mails: die Karte neben dem Knopf bleibt stehen; eine fremde Konversation tut nichts", () => {
  const u = lueckeMit(true, 1);
  u.conv.placeMore(u.box);
  const nachbar = u.box.children[1];
  let messung = 0;
  nachbar.getBoundingClientRect = () => ({ bottom: [200, 260, 260][messung++] ?? 260 });
  u.box.scrollTop = 40;
  u.conv.showEarlier(new El());
  assert.equal(u.box.children.length, 3);
  u.conv.showEarlier(u.box);
  assert.equal(u.box.scrollTop, 100);
  assert.equal(u.box.__mcHold, null);
});

test("Lesestelle: nur eine Karte ganz über dem Blickfeld rückt das Folgende zurück", () => {
  const { conv } = umgebung();
  const box = new El();
  box.root = true;
  box.rect = { top: 100 };
  const a = new El(), b = new El();
  box.append(a, b);
  a.rect = { top: 0, bottom: 100 };
  b.rect = { top: 110 };
  conv.box = box;
  assert.equal(conv.keepBelow(a), null, "ganz oben ohne Rollstand");
  box.scrollTop = 50;
  const zurueck = conv.keepBelow(a);
  b.rect = { top: 170 };
  zurueck();
  assert.equal(box.scrollTop, 110);
  a.rect = { top: 90, bottom: 150 };
  assert.equal(conv.keepBelow(a), null);
});

test("Postausgang verlassen: nach dem Senden nur die IMAP-Gesendet-Ordner abgleichen, und nur einmal", () => {
  const { conv, context } = umgebung();
  const box = new El();
  box.root = true;
  const k = new El();
  k.className = "mc-conv-card";
  k.dataset.messageId = "m1";
  box.append(k);
  conv.box = box;
  const abgeglichen = [];
  const server = (type, name) => ({ type, rootFolder: { getFoldersWithFlags: f => (f === 1 ? [{ updateFolder: () => abgeglichen.push(name) }] : []) } });
  context.MailServices.accounts.allServers = [server("imap", "a"), server("pop3", "b")];
  conv.leftOutbox([{ messageId: "anders" }, {}]);
  conv.syncSent();
  assert.deepEqual(abgeglichen, []);
  conv.leftOutbox([{ messageId: "m1" }]);
  conv.syncSent();
  conv.syncSent();
  assert.deepEqual(abgeglichen, ["a"]);
});

test("Kartenrahmen aufheben: die Mailansicht im eigenen Fenster zeigt wieder die gewählte Mail der Liste", () => {
  const { conv } = umgebung();
  const box = new El();
  box.root = true;
  const k = new El();
  k.className = "mc-conv-card mc-selected";
  box.append(k);
  const gezeigt = [];
  let leiste = 0;
  Object.assign(conv, { box, selectedHdr: mail(3), refreshToolbar: () => leiste++,
    browser: { contentWindow: { gMessage: null, displayMessage: u => gezeigt.push([u, conv.syncing]) } } });
  conv.unselect();
  assert.equal(k.classList.contains("mc-selected"), false);
  assert.deepEqual([gezeigt, leiste, conv.syncing], [[["u#3", true]], 1, false]);
  conv.unselect();
  assert.equal(leiste, 1);
});

test("Eigenes Fenster: die Karten beginnen 8 px unter den Kapseln der Kopfzeile", () => {
  const { conv, pane } = umgebung();
  const el = (bottom, height = 20) => ({ getBoundingClientRect: () => ({ bottom, height }) });
  const leiste = caps => ({ getElementById: () => ({ getBoundingClientRect: () => ({ bottom: 30.2, height: 30 }), querySelectorAll: () => caps }) });
  const oben = d => { conv.browser = { contentDocument: d }; conv.fitWindowTop(); return pane.style["--mc-conv-top"]; };
  assert.equal(oben(leiste([el(34), el(36.5), el(90, 0)])), "45px");
  assert.equal(oben(leiste([])), "39px");
  assert.equal(oben(null), "0px");
});

test("Konversation aufbauen: Betreff, Zahl, Karten in der gelieferten Folge, Hinweis ohne Suchindex, erste zwei laden gleich", () => {
  const { conv, pane, uhr, context } = umgebung();
  context.hookZoomWheel = () => {};
  const geladen = [];
  Object.assign(conv, { retire() {}, watchSeen() {}, fitWindowTop() {}, loadCard: c => geladen.push(c.__mcHdr.date), select: c => geladen.push(`wahl ${c.__mcHdr.date}`) });
  conv.render([mail(3), mail(2), mail(1)], mail(2), { indexed: false, thread: true });
  const box = conv.box;
  assert.ok(box.parentNode === pane);
  assert.equal(box.querySelector(".mc-conv-title").textContent, "Betreff 2");
  assert.ok(box.querySelector(".mc-conv-note"));
  assert.deepEqual(box.querySelectorAll(".mc-conv-card").map(c => c.__mcHdr.date), [3, 2, 1]);
  assert.equal(box.querySelectorAll(".mc-selected").length, 0);
  assert.equal(conv.observer.beobachtet.length, 1);
  assert.equal(conv.thread, true);
  assert.equal(box.__mcNewest, true);
  box.sende("click", { target: box.querySelectorAll(".mc-conv-card")[1] });
  assert.equal(geladen.at(-1), "wahl 2");
  assert.ok(uhr.some(z => z.ms === 500));
});

test("Mehrere markiert: Stapel mit der obersten Mail und höchstens drei Blättern dahinter", () => {
  for (const [anzahl, blaetter] of [[2, [1]], [3, [2, 1]], [4, [3, 2, 1]], [9, [3, 2, 1]]]) {
    const { conv, context } = umgebung();
    context.hookZoomWheel = () => {};
    Object.assign(conv, { retire() {}, watchSeen() {}, fitWindowTop() {}, loadCard() {}, loadNext() {} });
    conv.renderStack(mail(5), anzahl);
    const pile = conv.box.querySelector(".mc-stack-pile");
    assert.deepEqual(pile.querySelectorAll(".mc-stack-sheet").map(s => Number(s.dataset.n)), blaetter, String(anzahl));
    assert.equal(pile.querySelector(".mc-conv-card").dataset.messageId, "m5");
    assert.equal(conv.box.className.includes("mc-stack"), true);
  }
});

function karteLaden({ gewaehlt = false, gelesen = false } = {}) {
  const u = umgebung();
  const hdr = mail(4, { isRead: gelesen });
  const gemerkt = [];
  hdr.folder.markMessagesRead = (h, v) => gemerkt.push(v);
  const card = new El();
  card.root = true;
  card.__mcHdr = hdr;
  Object.assign(u.conv, { keepBelow: () => null, isSelectedHdr: () => gewaehlt, keyHandler: () => "taste", select: c => gemerkt.push(c === card ? "wahl" : "?") });
  u.context.decorateAttachments = () => {};
  u.context.decorateInvitation = () => {};
  u.conv.loadCard(card);
  const browser = card.children[0];
  return { ...u, card, browser, hdr, gemerkt };
}

test("Karte laden: Mail anzeigen, Gelesen-Markieren übernimmt die Konversation, Klick und Taste in der Karte wählen sie", () => {
  for (const gewaehlt of [false, true]) {
    const k = karteLaden({ gewaehlt });
    assert.equal(k.browser.attrs.src, "about:message");
    assert.equal(k.browser.style.pointerEvents, "none");
    const root = new El();
    root.attrs["mc-standalone"] = "";
    const cdoc = new El();
    cdoc.documentElement = root;
    cdoc.getElementById = () => null;
    const gezeigt = [];
    const cw = { displayMessage: uri => gezeigt.push(uri), autoMarkAsRead: "thunderbird" };
    Object.assign(k.browser, { contentDocument: cdoc, contentWindow: cw });
    k.browser.sende("load");
    k.browser.sende("load");
    assert.deepEqual(gezeigt, ["u#4"]);
    assert.equal(k.browser.style.pointerEvents, "");
    assert.deepEqual(Object.keys(root.attrs), ["mc-conv-card"]);
    assert.equal(cdoc.hoerer.keydown.length, 1);
    cdoc.sende("click");
    assert.deepEqual(k.gemerkt, ["wahl"]);
    assert.equal(typeof cw.autoMarkAsRead, gewaehlt ? "string" : "function");
    assert.equal(k.browser.sende("MsgLoaded").gestoppt, true);
  }
});

test("Karte laden: vom Laden gelesen gemacht wird zurückgenommen, außer die Karte war schon im Bild", () => {
  for (const [gesehen, soll] of [[false, [false]], [true, []]]) {
    const k = karteLaden();
    Object.assign(k.card, { __mcWasUnread: true, __mcSeen: gesehen });
    k.hdr.isRead = true;
    k.browser.contentDocument = null;
    k.browser.sende("MsgLoaded");
    assert.equal(k.card.__mcShown, true);
    assert.deepEqual(k.gemerkt, soll);
  }
});

test("Karte vermessen: Höhe aus Kopf und Inhalt, erst mit fertigem Mailtext fertig gemeldet", () => {
  const k = karteLaden();
  const mw = { scrollY: 0, scrollMaxY: 0, innerHeight: 300, getComputedStyle: () => ({ marginBottom: "8px" }), addEventListener() {}, scrollTo() {} };
  const inner = new El();
  Object.assign(inner, { offsetHeight: 200, scrollHeight: 300, clientHeight: 300, clientWidth: 600,
    ownerDocument: { readyState: "loading", documentURI: "imap:x", defaultView: mw, body: Object.assign(new El("body"), { rect: { bottom: 292 }, querySelectorAll: () => [] }) } });
  inner.ownerDocument.getElementById = () => null;
  const mp = { getBoundingClientRect: () => ({ height: 300 }), contentDocument: Object.assign(new El(), { documentElement: inner }), browsingContext: { fullZoom: 1 }, addEventListener() {} };
  k.browser.contentDocument = { getElementById: () => mp, documentElement: { scrollHeight: 400 }, defaultView: { innerHeight: 402 } };
  k.browser.getBoundingClientRect = () => ({ height: 402 });
  const fertig = [];
  Object.assign(k.conv, { checkReady: () => fertig.push("bereit"), loaded: () => fertig.push("platz") });
  k.card.__mcShown = true;
  k.browser.sende("load");
  k.browser.contentWindow = null;
  k.conv.scheduleSeen = () => {};
  k.browser.hoerer.MsgLoaded.at(-1)({ stopPropagation() {} });
  assert.equal(k.browser.style.height, "402px");
  assert.equal(inner.style["overflow-y"], "hidden");
  assert.deepEqual(fertig, []);
  inner.ownerDocument.readyState = "complete";
  k.card.__mcFit();
  k.card.__mcFit();
  assert.deepEqual(fertig, ["bereit", "platz"]);
});

test("Zitat einklappen: nur ein Zitat am Ende mit eigenem Text davor, samt „schrieb“-Zeile und nur einmal", () => {
  const { context } = umgebung();
  const fold = vm.runInContext("foldQuotedHistory", context);
  const lauf = ({ davor = "Hallo", danach = "", outlook = false } = {}) => {
    const body = new El("body");
    const eigen = new El("p"), prefix = new El(), zitat = new El("blockquote"), ende = new El("p");
    prefix.className = "moz-cite-prefix";
    eigen.textContent = davor;
    Object.defineProperty(eigen, "firstChild", { value: { nodeType: 3, data: davor, nextSibling: null } });
    ende.textContent = danach;
    body.append(eigen, prefix, zitat, ende);
    [eigen, prefix, zitat, ende].forEach(e => {
      e.nodeType = 1;
      Object.defineProperty(e, "nextSibling", { get: () => e.nextElementSibling });
    });
    zitat.parentElement = { closest: () => null };
    const knoepfe = [];
    const d = { body, documentURI: "imap:x", querySelectorAll: () => (outlook ? [] : [zitat]), getElementById: id => (outlook && id === "appendonsend" ? zitat : null),
      createElement: t => { const b = new El(t); b.before = () => {}; knoepfe.push(b); return b; } };
    zitat.before = prefix.before = ende.before = () => {};
    fold(d);
    fold(d);
    return { versteckt: [prefix, zitat, ende].map(e => e.style.display === "none"), knoepfe: knoepfe.filter(b => b.className === "mc-show-more").length };
  };
  assert.deepEqual(lauf(), { versteckt: [true, true, false], knoepfe: 1 });
  assert.deepEqual(lauf({ outlook: true, danach: "Verlauf" }), { versteckt: [false, true, true], knoepfe: 1 });
  assert.deepEqual(lauf({ danach: "eingeschoben" }), { versteckt: [false, false, false], knoepfe: 0 });
  assert.deepEqual(lauf({ davor: " " }), { versteckt: [false, false, false], knoepfe: 0 });
});

test("Lesestelle halten: die Karte unter dem Knopf bleibt stehen, bis jemand mehr als einen Punkt blättert", () => {
  const { conv } = umgebung();
  const box = new El();
  box.root = true;
  box.rect = { top: 100 };
  box.scrollTop = 50;
  const karte = new El(), halt = new El();
  box.append(karte, halt);
  halt.rect = { top: 300 };
  karte.rect = { bottom: 900 };
  karte.compareDocumentPosition = () => 4;
  conv.box = box;
  for (const [y, gehalten] of [[300, true], [299, true], [301, true], [298, false], [302, false]]) {
    box.__mcHold = { el: halt, y };
    assert.equal(!!conv.keepBelow(karte), gehalten, String(y));
    assert.equal(!!box.__mcHold, gehalten, String(y));
  }
  box.__mcHold = { el: halt, y: 300 };
  const zurueck = conv.keepBelow(karte);
  halt.rect = { top: 300.5 };
  zurueck();
  assert.equal(box.scrollTop, 50, "unter einem Punkt nicht rücken");
  assert.equal(box.__mcHold.y, 300.5);
  halt.rect = { top: 301.5 };
  zurueck();
  assert.equal(box.scrollTop, 51.5);
  const weg = new El();
  weg.rect = { top: 300 };
  box.__mcHold = { el: weg, y: 300 };
  assert.equal(conv.keepBelow(karte), null);
  assert.equal(box.__mcHold, null);
});

test("Lesestelle halten: bis zu einem Punkt Überstand gilt die Karte als ganz über dem Blickfeld", () => {
  const { conv } = umgebung();
  const box = new El();
  box.root = true;
  box.rect = { top: 100 };
  box.scrollTop = 1;
  const a = new El(), b = new El();
  box.append(a, b);
  b.rect = { top: 0 };
  conv.box = box;
  for (const [bottom, soll] of [[101, true], [101.5, false], [102, false]]) {
    a.rect = { bottom };
    assert.equal(!!conv.keepBelow(a), soll, String(bottom));
  }
});

test("Älteste oben: nach dem Nachladen ist die Karte unter dem Knopf als Lesestelle gemerkt", () => {
  const u = lueckeMit(false, 1);
  u.conv.placeMore(u.box);
  const fix = u.box.children[1];
  fix.rect = { top: 40 };
  u.conv.showEarlier(u.box);
  assert.ok(u.box.__mcHold.el === fix);
  assert.equal(u.box.__mcHold.y, 40);
});

test("Knopf steht schon richtig: nicht neu einsetzen; ohne Rest passiert beim Nachladen nichts", () => {
  const u = lueckeMit(true, 2);
  u.conv.placeMore(u.box);
  let gesetzt = 0;
  const alt = u.box.insertBefore.bind(u.box);
  u.box.insertBefore = (...a) => { gesetzt++; alt(...a); };
  u.conv.placeMore(u.box);
  assert.equal(gesetzt, 0);
  u.box.__mcRest = [];
  u.conv.showEarlier(u.box);
  u.box.__mcRest = undefined;
  u.conv.showEarlier(u.box);
  assert.equal(u.box.children.length, 3);
});

test("Zoom: Zeiger über oder unter der Liste zählt als Rand; ohne Karte unter dem Zeiger bleibt der Rollstand", () => {
  const { context } = umgebung();
  context.applyMailZoom = () => {};
  context.showMailZoom = () => {};
  const proto = vm.runInContext("ConversationCards", context).prototype;
  const lauf = (screenY, unten) => {
    const box = { scrollTop: 7, getBoundingClientRect: () => ({ top: 0, height: 100 }) };
    let h = 100;
    const karte = { querySelector: () => null, __mcFit: () => (h *= 2), getBoundingClientRect: () => ({ top: 0, height: h, bottom: unten ?? h }) };
    box.querySelectorAll = () => [karte];
    ({ __proto__: proto, win: { mozInnerScreenY: 1000 } }).zoomCards(box, 1.2, { screenY });
    return box.scrollTop;
  };
  assert.equal(lauf(900), 7);
  assert.equal(lauf(1500, 101), 107);
  assert.equal(lauf(1100, 100), 7);
});

test("Gesendet-Abgleich nimmt das Meldungsfenster mit; ohne Kasten oder Wunsch lädt nichts", () => {
  const { conv, context } = umgebung();
  const bekommen = [];
  context.MailServices.accounts.allServers = [{ type: "imap", rootFolder: { getFoldersWithFlags: () => [{ updateFolder: w => bekommen.push(w) }] } }];
  Object.assign(conv, { sentPending: true });
  conv.win.msgWindow = "fenster";
  conv.syncSent();
  assert.deepEqual(bekommen, ["fenster"]);
  const geladen = [];
  Object.assign(conv, { box: new El(), wanted: new Set([new El()]), loadCard: c => geladen.push(c) });
  conv.loadNext();
  assert.equal(geladen.length, 0);
});
