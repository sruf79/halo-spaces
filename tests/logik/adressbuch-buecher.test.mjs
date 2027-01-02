// Adressbuch: Name des persönlichen Buchs, Ausblenden leerer und gesammelter Bücher, Zahl unten, „All Contacts“,
// letzter Kontakt (extension/api/adressbuch.js), nur mit erfundenen Daten
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const PAB = "jsaddrbook://abook.sqlite";
const NAME = "ldap_2.servers.pab.description";
const RENAMED = "extensions.mailcards.pabRenamed";
const TO = "extensions.mailcards.pabRenamedTo";
const SHOW = "extensions.mailcards.showPersonalAddressBook";

function element(attrs = {}) {
  const a = new Map(Object.entries(attrs));
  return {
    dataset: {}, textContent: "",
    getAttribute: k => a.get(k) ?? null, setAttribute: (k, v) => a.set(k, v), removeAttribute: k => a.delete(k),
    hasAttribute: k => a.has(k),
    toggleAttribute: (k, on) => (on ? a.set(k, "") : a.delete(k), on),
  };
}
class Beobachter {
  observe() {}
  disconnect() { this.aus = true; }
}

test("Adressbuch: persönliches Buch wird einmal umbenannt, ein selbst gewählter Name bleibt", () => {
  const h = lade();
  const buch = { dirName: "Personal Address Book" };
  h.context.MailServices = { ab: { getDirectory: () => buch } };
  h.renamePersonalBookOnce();
  assert.equal(buch.dirName, "Contacts");
  assert.equal(h.prefs.get(TO), "Contacts");
  assert.equal(h.prefs.get(RENAMED), true);
  buch.dirName = "Meins";
  h.renamePersonalBookOnce();
  assert.equal(buch.dirName, "Meins");

  const g = lade({ prefs: { [NAME]: "Privat" } });
  const eigen = { dirName: "Privat" };
  g.context.MailServices = { ab: { getDirectory: () => eigen } };
  g.renamePersonalBookOnce();
  assert.equal(eigen.dirName, "Privat");
  assert.equal(g.prefs.has(TO), false);
  assert.equal(g.prefs.get(RENAMED), true);
});

test("Adressbuch: beim Abschalten geht nur der selbst gesetzte Name zurück, die Merker verschwinden", () => {
  const h = lade({ prefs: { [NAME]: "Contacts", [TO]: "Contacts", [RENAMED]: true } });
  h.restorePersonalBookName();
  assert.deepEqual([h.prefs.has(NAME), h.prefs.has(TO), h.prefs.has(RENAMED)], [false, false, false]);
  const g = lade({ prefs: { [NAME]: "Später geändert", [TO]: "Contacts", [RENAMED]: true } });
  g.restorePersonalBookName();
  assert.equal(g.prefs.get(NAME), "Später geändert");
  assert.equal(g.prefs.has(TO), false);
});

function buecher(h, { karten = 0, listen = 0, weitere = [] } = {}) {
  const pab = { URI: PAB, UID: "pab", childCardCount: karten, childNodes: { length: listen } };
  h.context.MailServices = { ab: { directories: [pab, ...weitere] } };
}
const zustand = h => {
  const s = h.personalBookState();
  return [s.uid, s.canHide, s.hidden];
};

test("Adressbuch: leeres persönliches Buch ist ausgeblendet, sobald es ein anderes sichtbares gibt", () => {
  const konto = { URI: "carddav://x", UID: "k" };
  const gesammelt = { URI: "jsaddrbook://history.sqlite", dirPrefId: "ldap_2.servers.history" };
  let h = lade();
  buecher(h, { weitere: [konto] });
  assert.deepEqual(zustand(h), ["pab", true, true]);
  buecher(h, { karten: 1, weitere: [konto] });
  assert.deepEqual(zustand(h), ["pab", true, false]);
  buecher(h, { listen: 1, weitere: [konto] });
  assert.deepEqual(zustand(h), ["pab", true, false]);
  // nur das ausgeblendete gesammelte daneben: nichts anderes sichtbar, also nie ausblenden
  buecher(h, { weitere: [gesammelt] });
  assert.deepEqual(zustand(h), ["pab", false, false]);
  h = lade({ prefs: { "extensions.mailcards.hideCollectedAddresses": false } });
  buecher(h, { weitere: [gesammelt] });
  assert.deepEqual(zustand(h), ["pab", true, true]);
});

test("Adressbuch: eigene Wahl geht vor, ohne persönliches Buch oder bei Lesefehler nichts ausblenden", () => {
  const h = lade({ prefs: { [SHOW]: false } });
  buecher(h, { karten: 5, weitere: [{ URI: "carddav://x" }] });
  assert.deepEqual(zustand(h), ["pab", true, true]);
  h.prefs.set(SHOW, true);
  buecher(h, { weitere: [{ URI: "carddav://x" }] });
  assert.deepEqual(zustand(h), ["pab", true, false]);
  h.context.MailServices = { ab: { directories: [] } };
  assert.deepEqual(zustand(h), [null, false, false]);
  h.context.MailServices = { ab: null };
  assert.deepEqual(zustand(h), [null, false, false]);
});

test("Adressbuch: nur die Zeile der gesammelten Adressen wird markiert und ausgeblendet", () => {
  const h = lade();
  h.context.ChromeUtils.importESModule = () => ({ MailServices: { ab: { directories: [{ dirPrefId: "ldap_2.servers.history", UID: "h" }] } } });
  const zeilen = ["pab", "h"].map(uid => Object.assign(element(), { dataset: { uid } }));
  const doc = { documentElement: element() };
  const liste = { querySelectorAll: () => zeilen };
  assert.equal(h.markCollectedRows(doc, liste), true);
  assert.deepEqual(zeilen.map(z => z.hasAttribute("data-mc-collected")), [false, true]);
  assert.equal(doc.documentElement.hasAttribute("mc-hide-collected"), true);
  h.prefs.set("extensions.mailcards.hideCollectedAddresses", false);
  assert.equal(h.markCollectedRows(doc, liste), false);
  assert.equal(doc.documentElement.hasAttribute("mc-hide-collected"), false);
  h.context.ChromeUtils.importESModule = () => { throw new Error("nicht lesbar"); };
  h.markCollectedRows(doc, liste);
  assert.deepEqual(zeilen.map(z => z.hasAttribute("data-mc-collected")), [false, false]);
});

test("Adressbuch: vor dem Zählen steht die gemerkte Zahl in Ein- oder Mehrzahl, ohne sie nichts", () => {
  for (const [gemerkt, text] of [[1, "1 contact"], [0, "0 contacts"], [1234, "1,234 contacts"], [undefined, ""]]) {
    const h = lade({ prefs: gemerkt === undefined ? {} : { "extensions.mailcards.cardCount": gemerkt } });
    const el = Object.assign(element(), { textContent: "3 contacts in list" });
    const cw = { document: { getElementById: () => el }, MutationObserver: Beobachter };
    h.hookCardCount(cw);
    assert.equal(el.textContent, text, String(gemerkt));
  }
});

test("Adressbuch: „All Contacts“ steht statt Thunderbirds Name, beim Abschalten kehrt dessen Kennung zurück", () => {
  const { hookAllContactsLabel } = lade();
  const name = element({ "data-l10n-id": "all-address-books" });
  let uebersetzt = 0;
  const cw = { document: { querySelector: () => name, l10n: { translateElements: () => uebersetzt++ } }, MutationObserver: Beobachter };
  const zurueck = [];
  hookAllContactsLabel(cw, zurueck);
  hookAllContactsLabel(cw, zurueck);
  assert.equal(name.textContent, "All Contacts");
  assert.equal(name.hasAttribute("data-l10n-id"), false);
  assert.equal(zurueck.length, 1);
  zurueck[0]();
  assert.equal(name.getAttribute("data-l10n-id"), "all-address-books");
  assert.equal(uebersetzt, 1);
});

// Fenster des Adressbuchs mit Karten [Buch, UID]; zeitgeber.pop() führt das aufgeschobene Auswählen aus
function fenster({ karten, buchZeile = () => null, versteckt = [] }) {
  const zeitgeber = [], hoerer = {};
  let gewaehlt = [];
  const liste = {
    view: { rowCount: karten.length, getCardFromRow: i => ({ directoryUID: karten[i][0], UID: karten[i][1] }) },
    get selectedIndices() { return gewaehlt; },
    set selectedIndex(i) { gewaehlt = [i]; hoerer.select?.(); },
    addEventListener: (t, f) => (hoerer[t] = f), removeEventListener: t => delete hoerer[t],
  };
  const pane = { isEditing: false, displayCards() { return "orig"; } };
  const books = {
    selectedIndex: 0, getIndexForUID: buchZeile,
    querySelector: sel => ({ uid: /data-uid="(.*)"/.exec(sel)[1] }),
  };
  const cw = {
    detailsPane: pane, booksList: books, cardsPane: { cardsList: liste },
    getComputedStyle: row => ({ display: versteckt.includes(row.uid) ? "none" : "block" }),
    setTimeout: f => zeitgeber.push(f), clearTimeout() {},
  };
  return { cw, pane, books, liste, hoerer, lauf: () => zeitgeber.splice(0).forEach(f => f()), wahl: i => (liste.selectedIndex = i), gewaehlt: () => gewaehlt };
}
const LAST = "extensions.mailcards.lastContact";

test("Adressbuch: beim Öffnen ist der zuletzt gewählte Kontakt gewählt, eine neue Wahl wird gemerkt", () => {
  const h = lade({ prefs: { [LAST]: "a u2" } });
  const f = fenster({ karten: [["a", "u1"], ["a", "u2"]] });
  const zurueck = [];
  h.hookLastContact(f.cw, zurueck);
  f.lauf();
  assert.deepEqual(f.gewaehlt(), [1]);
  assert.equal(h.prefs.get(LAST), "a u2");
  f.wahl(0);
  assert.equal(h.prefs.get(LAST), "a u1");
  zurueck[0]();
  assert.equal(f.pane.displayCards([]), "orig");
  assert.equal(f.hoerer.select, undefined);
});

test("Adressbuch: fehlt der letzte Kontakt, gilt der erste aus einem sichtbaren Buch und das Gemerkte bleibt", () => {
  const h = lade({ prefs: { [LAST]: "weg u9" } });
  const f = fenster({ karten: [["versteckt", "u1"], ["a", "u2"]], versteckt: ["versteckt"], buchZeile: () => -1 });
  h.hookLastContact(f.cw, []);
  f.lauf();
  assert.deepEqual(f.gewaehlt(), [1]);
  assert.equal(h.prefs.get(LAST), "weg u9");
});

test("Adressbuch: liegt der letzte Kontakt in einem anderen Buch, wird beim Öffnen dorthin gewechselt", () => {
  const h = lade({ prefs: { [LAST]: "b u5" } });
  const f = fenster({ karten: [["a", "u1"]], buchZeile: () => 2 });
  f.books.selectedIndex = 1;
  h.hookLastContact(f.cw, []);
  f.lauf();
  assert.equal(f.books.selectedIndex, 2);
  assert.deepEqual(f.gewaehlt(), []);
});

test("Adressbuch: ohne Kartenliste oder beim zweiten Mal wird nichts gehängt; Bearbeiten und eigene Wahl bleiben", () => {
  const h = lade({ prefs: { [LAST]: "a u2" } });
  for (const weg of [cw => (cw.detailsPane = null), cw => (cw.booksList = null), cw => (cw.cardsPane = null),
    cw => (cw.detailsPane.displayCards = null)]) {
    const f = fenster({ karten: [["a", "u1"]] });
    weg(f.cw);
    const zurueck = [];
    h.hookLastContact(f.cw, zurueck);
    assert.equal(zurueck.length, 0);
    assert.equal(f.hoerer.select, undefined);
  }
  const f = fenster({ karten: [["a", "u1"], ["a", "u2"]] });
  const zurueck = [];
  h.hookLastContact(f.cw, zurueck);
  h.hookLastContact(f.cw, zurueck);
  assert.equal(zurueck.length, 1);
  f.pane.isEditing = true;
  f.lauf();
  assert.deepEqual(f.gewaehlt(), []);
  f.pane.isEditing = false;
  f.wahl(0);
  f.pane.displayCards([]);
  f.lauf();
  assert.deepEqual(f.gewaehlt(), [0]);
});

test("Adressbuch: leert Thunderbird die Anzeige, wird wieder gewählt; mit Karten nicht; der Abbau hebt das Vorgemerkte auf", () => {
  const h = lade();
  const f = fenster({ karten: [["a", "u1"]] });
  let geplant = 0, verworfen = 0;
  const spaeter = f.cw.setTimeout;
  f.cw.setTimeout = fn => (geplant++, spaeter(fn), 7);
  f.cw.clearTimeout = id => (verworfen = id);
  const zurueck = [];
  h.hookLastContact(f.cw, zurueck);
  f.pane.displayCards();
  assert.equal(geplant, 1); // schon vorgemerkt
  f.lauf();
  f.pane.displayCards([{}]);
  assert.equal(geplant, 1);
  f.pane.displayCards([]);
  assert.equal(geplant, 2);
  zurueck[0]();
  assert.equal(verworfen, 7);
  assert.equal("__mcLastContact" in f.pane, false);
});

test("Adressbuch: ins Buch des letzten Kontakts wird nur beim Öffnen und nur in ein sichtbares, anderes Buch gewechselt", () => {
  for (const [start, ziel, versteckt, soll] of [[1, 2, [], 2], [0, 2, [], 0], [1, 0, [], 1], [1, 2, ["b"], 1]]) {
    const h = lade({ prefs: { [LAST]: "b u5" } });
    const f = fenster({ karten: [["a", "u1"]], buchZeile: () => ziel, versteckt });
    f.books.selectedIndex = start;
    h.hookLastContact(f.cw, []);
    f.lauf();
    assert.equal(f.books.selectedIndex, soll, `${start} ${ziel} ${versteckt}`);
  }
  const h = lade({ prefs: { [LAST]: "b u5" } });
  const f = fenster({ karten: [["a", "u1"]], buchZeile: () => 2 });
  h.hookLastContact(f.cw, []);
  f.lauf(); // erstes Mal: „All Contacts“ gewählt, kein Wechsel
  f.books.selectedIndex = 1;
  f.liste.selectedIndex = 0;
  Object.defineProperty(f.liste, "selectedIndices", { get: () => [] });
  f.pane.displayCards([]);
  f.lauf();
  assert.equal(f.books.selectedIndex, 1);
});

test("Adressbuch: sind alle Bücher versteckt, gilt die erste Karte; ohne Karten bleibt die Wahl leer", () => {
  for (const [karten, soll] of [[[["v", "u1"]], [0]], [[], []]]) {
    const h = lade();
    const f = fenster({ karten, versteckt: ["v"] });
    h.hookLastContact(f.cw, []);
    f.lauf();
    assert.deepEqual(f.gewaehlt(), soll);
    assert.equal(h.prefs.has(LAST), false);
  }
});

test("Adressbuch: die Zahl zählt Personen, wird gemerkt, hält sich gegen Thunderbirds Satz; Abbau leert sie", () => {
  const h = lade();
  h.ContactDups.count = () => 5;
  let frei = 0, melde, update, optionen, getrennt = 0;
  h.ContactDups.use = (cw, f) => ((update = f), () => frei++);
  const el = Object.assign(element(), { textContent: "3 contacts in list" });
  let thunderbird = 0;
  const cw = { document: { getElementById: () => el }, updateAddressBookCount: () => thunderbird++, MutationObserver: class {
    constructor(f) { melde = f; }
    observe(e, o) { optionen = o; }
    disconnect() { getrennt++; }
  } };
  const zurueck = [];
  h.hookCardCount(cw, zurueck);
  h.hookCardCount(cw, zurueck);
  assert.equal(zurueck.length, 1);
  assert.deepEqual([optionen.childList, optionen.characterData, optionen.subtree], [true, true, true]);
  assert.equal(el.textContent, "5 contacts");
  assert.equal(el.title, "All address books");
  assert.equal(h.prefs.get("extensions.mailcards.cardCount"), 5);
  el.textContent = "1 contact in list";
  melde();
  assert.equal(el.textContent, "5 contacts");
  h.ContactDups.count = () => 6;
  update();
  assert.equal(el.textContent, "6 contacts");
  assert.equal(h.prefs.get("extensions.mailcards.cardCount"), 6);
  zurueck[0]();
  assert.deepEqual([frei, getrennt, thunderbird, el.textContent, "__mcCount" in el], [1, 1, 1, "", false]);
});

test("Adressbuch: eine selbst gesetzte Anzeige-Wahl für das persönliche Buch zählt auch als „anzeigen“", () => {
  const h = lade({ prefs: { [SHOW]: true } });
  buecher(h, { weitere: [{ URI: "carddav://x" }] });
  assert.deepEqual(zustand(h), ["pab", true, false]);
});

test("Adressbuch: letzter Kontakt – ohne Liste oder zweites Mal nicht eingehängt, beim Bearbeiten nichts gewählt", () => {
  const h = lade({ prefs: { [LAST]: "a u1" } });
  const f = fenster({ karten: [["a", "u1"]] });
  const zurueck = [];
  for (const cw of [{ ...f.cw, detailsPane: null }, { ...f.cw, booksList: null }, { ...f.cw, cardsPane: null },
    { ...f.cw, detailsPane: {} }]) {
    h.hookLastContact(cw, zurueck);
  }
  assert.equal(zurueck.length, 0);
  h.hookLastContact(f.cw, zurueck);
  h.hookLastContact(f.cw, zurueck);
  assert.equal(zurueck.length, 1);
  f.pane.isEditing = true;
  f.lauf();
  assert.deepEqual(f.gewaehlt(), []);
});

test("Adressbuch: Buchwechsel nur beim ersten Öffnen aus „All Contacts“ heraus in ein anderes sichtbares Buch", () => {
  const oeffne = ({ bi, gewaehltesBuch = 1, versteckt = [], karten = [["a", "u1"]] }) => {
    const h = lade({ prefs: { [LAST]: "b u5" } });
    const f = fenster({ karten, buchZeile: () => bi, versteckt });
    f.books.selectedIndex = gewaehltesBuch;
    h.hookLastContact(f.cw, []);
    f.lauf();
    return f;
  };
  for (const [opt, buch] of [[{ bi: 0 }, 1], [{ bi: 1 }, 1], [{ bi: 2, versteckt: ["b"] }, 1], [{ bi: 2, gewaehltesBuch: 0 }, 0]]) {
    const f = oeffne(opt);
    assert.equal(f.books.selectedIndex, buch, JSON.stringify(opt));
    assert.deepEqual(f.gewaehlt(), [0], JSON.stringify(opt));
  }
  const gewechselt = oeffne({ bi: 2 });
  assert.equal(gewechselt.books.selectedIndex, 2);
  gewechselt.books.selectedIndex = 1;
  gewechselt.pane.displayCards([]);
  gewechselt.lauf();
  assert.equal(gewechselt.books.selectedIndex, 1);
  assert.deepEqual(gewechselt.gewaehlt(), [0]);
  assert.deepEqual(oeffne({ bi: -1, versteckt: ["a"] }).gewaehlt(), [0]);
});
