// Kopfzeile über Mailliste, Aufgaben und Kontakten (api/oberflaeche.js): Titel, Anzahl, Ein- und Mehrzahl,
// Trefferzahl der Suche
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const GRUPPIERT = 0x40, KOPF = 0x20000000;

function neu(opts) {
  const x = lade(opts);
  x.context.Ci.nsMsgViewFlagsType = { kGroupBySort: GRUPPIERT };
  return Object.assign(Object.create(x.CardEnhancer.prototype), { addWinRestorer() {} });
}
// Ansicht ohne Kopien: jede Zeile eine eigene Mail; flags je Zeile, zahl = Thunderbirds Zähler
const ansicht = ({ zeilen, zahl, flags = [], viewFlags = 0 }) => ({
  rowCount: zeilen, numMsgsInView: zahl, viewFlags, getFlagsAt: i => flags[i] || 0, getLevel: () => 0, getMsgHdrAt: () => ({ messageId: "" }),
});

test("Trefferzahl: mindestens die Zeilen der Liste, Thunderbirds Zähler läuft bei jeder Suche wieder von 0", () => {
  const e = neu();
  const treffer = a => e.searchHitCount({ gDBView: ansicht(a) });
  assert.equal(treffer({ zeilen: 12, zahl: 0 }), 12);
  assert.equal(treffer({ zeilen: 12, zahl: 5 }), 12);
  assert.equal(treffer({ zeilen: 3, zahl: 40 }), 40); // zugeklappte Unterhaltungen
  assert.equal(treffer({ zeilen: 0, zahl: 0 }), 0);
  assert.equal(e.searchHitCount({ gDBView: null }), 0);
});

test("Trefferzahl: Gruppenköpfe zählen nicht, nur bei gruppierter Ansicht wird danach gesehen", () => {
  const e = neu();
  const flags = [KOPF, 0, 0, KOPF, 0];
  assert.equal(e.searchHitCount({ gDBView: ansicht({ zeilen: 5, zahl: 0, flags, viewFlags: GRUPPIERT }) }), 3);
  assert.equal(e.searchHitCount({ gDBView: ansicht({ zeilen: 5, zahl: 0, flags }) }), 5);
});

test("Trefferzahl: ausgeblendete Kopien abgezogen, aber nie 0 bei Treffern; ein werfender Zähler stört nicht", () => {
  const e = neu();
  e.hiddenCopies = () => 2;
  assert.equal(e.searchHitCount({ gDBView: ansicht({ zeilen: 6, zahl: 0 }) }), 4);
  assert.equal(e.searchHitCount({ gDBView: ansicht({ zeilen: 2, zahl: 2 }) }), 1);
  const kaputt = { rowCount: 3, viewFlags: 0, get numMsgsInView() { throw new Error("weg"); } };
  assert.equal(e.searchHitCount({ gDBView: kaputt }), 1);
});

test("Trefferzahl: Kopien je Ansicht nur einmal gezählt, nach neuer Zeile, Sortierung oder Ansicht neu", () => {
  const e = neu();
  let gelesen = 0;
  const v = { ...ansicht({ zeilen: 3, zahl: 3 }), sortType: 1, sortOrder: 1, getMsgHdrAt: () => { gelesen++; return null; } };
  const neuGelesen = (view, zeilen) => {
    gelesen = 0;
    assert.equal(e.hiddenCopies(view, zeilen), 0);
    return gelesen > 0;
  };
  assert.equal(neuGelesen(v, 3), true);
  assert.equal(neuGelesen(v, 3), false);
  assert.equal(neuGelesen(v, 4), true);
  v.sortOrder = 2;
  assert.equal(neuGelesen(v, 4), true);
  assert.equal(neuGelesen({ ...v }, 4), true);
  assert.equal(neuGelesen({ ...v }, 5001), false); // über 5000 Zeilen nie
});

// Kopfzeile und Dokument als einfache Ablagen
const knopf = () => ({ attr: {}, title: "", setAttribute(k, v) { this.attr[k] = v; } });
function kopf(tabInfo = null) {
  const teile = { ".mc-lh-title": { textContent: "" }, ".mc-lh-count": { textContent: "" }, ".mc-lh-filter": knopf(), ".mc-lh-more": knopf() };
  return {
    querySelector: s => teile[s], ownerDocument: { getElementById: () => ({ currentTabInfo: tabInfo }) },
    lies: () => [teile[".mc-lh-title"].textContent, teile[".mc-lh-count"].textContent], filter: teile[".mc-lh-filter"], mehr: teile[".mc-lh-more"],
  };
}
function aufgaben({ liste = null, wert = "throughcurrent", radios = [], anzahl = 0, feld = null }) {
  const ids = {
    "task-tree-filtergroup": { value: wert, querySelectorAll: () => radios },
    "calendar-task-tree": { getAttribute: () => liste, mTaskArray: Array(anzahl) },
    "view-task-edit-field": feld,
  };
  return { document: { getElementById: id => ids[id] || null } };
}

test("Aufgabenkopf: eigene Liste vor Thunderbirds Filter, Ein- und Mehrzahl, Tausenderpunkt der Sprache", () => {
  const box = kopf();
  const lies = (w, e = neu()) => (e.updateTaskHeader(w, box), box.lies());
  assert.deepEqual(lies(aufgaben({ liste: "mcTasks-today", anzahl: 1 })), ["Today", "1 task"]);
  assert.deepEqual(lies(aufgaben({ liste: "mcTasks-completed-board", anzahl: 0 })), ["Completed", "0 tasks"]);
  const radios = [{ value: "throughcurrent", label: "Current" }, { value: "overdue", label: "Overdue" }];
  assert.deepEqual(lies(aufgaben({ liste: "overdue", wert: "overdue", radios, anzahl: 2 })), ["Overdue", "2 tasks"]);
  assert.deepEqual(lies(aufgaben({ anzahl: 1234 }), neu({ locale: "de" })), ["Aufgaben", "1.234 Aufgaben"]);
});

test("Aufgabenkopf: Filterknopf nur außerhalb des Standardfilters gedrückt; Hinweis des gesperrten Felds hinter der Anzahl", () => {
  const box = kopf(), e = neu();
  e.updateTaskHeader(aufgaben({ wert: "all", feld: { readOnly: true, value: "Select a writable calendar" } }), box);
  assert.equal(box.filter.attr["aria-pressed"], "true");
  assert.equal(box.lies()[1], "0 tasks · Select a writable calendar");
  e.updateTaskHeader(aufgaben({ feld: { readOnly: false, value: "Milk" } }), box);
  assert.equal(box.filter.attr["aria-pressed"], "false");
  assert.equal(box.lies()[1], "0 tasks"); // getippter Text ist kein Hinweis
});

// Adressbuch-Seite: gewähltes Buch, Karten (true = Verteilerliste)
function adressbuch({ name = "", karten = [] }) {
  const hoerer = { books: [], search: [] };
  const merke = art => ({ addEventListener: (n, fn) => hoerer[art].push(fn), removeEventListener: (n, fn) => hoerer[art].splice(hoerer[art].indexOf(fn), 1) });
  const koerper = { fokus: 0, focus() { this.fokus++; } };
  class Suche { focus() { this.fokus = (this.fokus || 0) + 1; } }
  const search = Object.assign(new Suche(), merke("search"), { sichtbar: false, getClientRects() { return this.sichtbar ? [1] : []; } });
  const beobachter = { an: 0 };
  const cw = {
    booksList: { ...merke("books"), selectedIndex: 0, getRowAtIndex: () => ({ querySelector: () => ({ textContent: name }) }) },
    cardsPane: { searchInput: search, cardsList: { table: { body: koerper }, view: { rowCount: karten.length, getCardFromRow: i => ({ isMailList: karten[i] }) } } },
    setTimeout: fn => fn(), MutationObserver: class { observe() { beobachter.an++; } disconnect() { beobachter.an--; } },
  };
  return { cw, hoerer, search, koerper, beobachter };
}

test("Kontaktkopf: Name des Buchs ohne Rand, Verteilerlisten zählen nicht mit, Ein- und Mehrzahl", () => {
  const box = kopf(), e = neu();
  e.updateAbHeader(box, adressbuch({ name: "  Personal \n", karten: [false, true, false, true] }).cw);
  assert.deepEqual(box.lies(), ["Personal", "2 contacts"]);
  e.updateAbHeader(box, adressbuch({ name: "Work", karten: [true, false] }).cw);
  assert.deepEqual(box.lies(), ["Work", "1 contact"]);
  e.updateAbHeader(box, adressbuch({ name: "Lists", karten: [true] }).cw);
  assert.deepEqual(box.lies(), ["Lists", "0 contacts"]);
});

test("Kontaktkopf: Seite noch nicht aufgebaut lässt Titel und Zahl stehen und hängt nichts ein", () => {
  const box = kopf(), e = neu(), cw = {};
  e.updateAbHeader(box, cw);
  e.updateAbHeader(box, undefined);
  assert.deepEqual([box.lies(), cw], [["", ""], {}]);
});

test("Kontaktkopf: im Hintergrund geändert schreibt das Adressbuch nicht in die Kopfzeile eines anderen Bereichs", () => {
  const a = adressbuch({ name: "Personal", karten: [false] }), e = neu();
  const tab = { browser: { contentWindow: a.cw } };
  const box = kopf(tab);
  e.updateAbHeader(box, a.cw);
  e.updateAbHeader(box, a.cw);
  assert.deepEqual([a.hoerer.books.length, a.hoerer.search.length, a.beobachter.an], [1, 1, 1]);
  a.cw.cardsPane.cardsList.view.rowCount = 0;
  tab.browser = { contentWindow: {} };
  a.hoerer.books[0]();
  assert.equal(box.lies()[1], "1 contact");
  tab.browser = { contentWindow: a.cw };
  a.hoerer.books[0]();
  assert.equal(box.lies()[1], "0 contacts");
});

test("Kontaktkopf: Fokus auf das ausgeblendete Suchfeld geht in die Liste, auf ein sichtbares nicht; Abschalten stellt her", () => {
  const a = adressbuch({ name: "Personal" }), e = neu();
  let weg;
  e.addWinRestorer = (w, fn) => (weg = fn);
  e.updateAbHeader(kopf(), a.cw);
  a.search.focus();
  assert.deepEqual([a.koerper.fokus, a.search.fokus], [1, undefined]);
  a.search.sichtbar = true;
  a.search.focus();
  assert.deepEqual([a.koerper.fokus, a.search.fokus], [1, 1]);
  weg();
  a.search.sichtbar = false;
  a.search.focus();
  assert.deepEqual([a.koerper.fokus, a.search.fokus], [1, 2]);
  assert.deepEqual([a.hoerer.books.length, a.hoerer.search.length, a.beobachter.an, "__mcHeaderHook" in a.cw], [0, 0, 0, false]);
});

// Mailliste: Titel, Zahl, Filter und Suche
function mailkopf({ ordner = null, ansicht: v = null, filter = null, suche = null, locale } = {}) {
  const x = lade({ locale });
  Object.assign(x.context, { appleFolderTitle: f => f.titel, appleFolderName: f => f.name, localFoldersName: () => "On My Mac" });
  const e = Object.assign(Object.create(x.CardEnhancer.prototype), {
    syncQuickFilterToggle() {}, renderSearchSection() {}, unreadFilterOn: () => !!filter, filterCriteria: () => filter || [],
    isSearchFolder: f => !!f?.suche, searchBase: () => suche?.ort, isUnifiedFolder: f => !!f.alle, searchHitCount: () => suche?.treffer,
  });
  const klassen = new Map(), box = kopf();
  box.querySelector(".mc-lh-count").classList = { toggle: (k, an) => klassen.set(k, an) };
  const ab = { document: { title: "Konto" }, gFolder: ordner, gDBView: v };
  const ids = { mcListHeader: box, tabmail: { currentTabInfo: { mode: { name: "mail3PaneTab" } }, currentAbout3Pane: ab } };
  e.updateListHeader({ document: { getElementById: id => ids[id] } });
  return { box, e, zeile: box.lies(), gefiltert: klassen.get("mc-lh-filtered") };
}
const postfach = n => ({ titel: "Inbox – Work", getTotalMessages: () => n });

test("Mailkopf der Liste: Ordner und Zahl der Mails, ersatzweise die der Ansicht; ohne Ordner der Titel der Seite", () => {
  assert.deepEqual(mailkopf({ ordner: postfach(1) }).zeile, ["Inbox – Work", "1 message"]);
  assert.deepEqual(mailkopf({ ordner: postfach(12345) }).zeile, ["Inbox – Work", "12,345 messages"]);
  assert.deepEqual(mailkopf({ ordner: postfach(0), ansicht: { numMsgsInView: 3 } }).zeile, ["Inbox – Work", "3 messages"]);
  assert.deepEqual(mailkopf().zeile, ["Konto", ""]);
});

test("Mailkopf der Liste: gefiltert stehen die Bedingungen statt der Zahl, der Knopf ist gedrückt", () => {
  const an = mailkopf({ ordner: postfach(5), filter: ["attachment", "unread"] });
  assert.deepEqual(an.zeile, ["Inbox – Work", "Filtered by: Unread, Only Mail with Attachments"]); // Reihenfolge des Menüs
  assert.deepEqual([an.gefiltert, an.box.filter.attr["aria-pressed"]], [true, "true"]);
  const aus = mailkopf({ ordner: postfach(5) });
  assert.deepEqual([aus.gefiltert, aus.box.filter.attr["aria-pressed"]], [false, "false"]);
});

test("Mailkopf der Liste: Suche nennt ihren Bereich (alle, Konto, lokale Ordner, Postfach) und die Treffer", () => {
  const zeile = (ort, treffer) => mailkopf({ ordner: { suche: true }, suche: { ort, treffer } }).zeile;
  assert.deepEqual(zeile({ alle: true }, 1), ["Searching – All Mailboxes", "1 result"]);
  assert.deepEqual(zeile({ isServer: true, server: { type: "imap", prettyName: "Work" } }, 0), ["Searching – Work", "0 results"]);
  assert.deepEqual(zeile({ isServer: true, server: { type: "none", prettyName: "Local Folders" } }, 2), ["Searching – On My Mac", "2 results"]);
  assert.deepEqual(zeile({ name: "Inbox" }, 2), ["Searching – Inbox", "2 results"]);
});
