// Adressbuch: Löschen eines zusammengeführten Kontakts (dupExtras, deleteSelectedCards und deleteSelected aus hookDedupe,
// extension/api/implementation.js, Closure): genau die Karten, die die Rückfrage nennt, nur aus beschreibbaren Büchern,
// nie ein Namensvetter und nie etwas nach „Abbrechen“. Einteilung (ContactDups, contactClusters) ist echt
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const quelle = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
const von = quelle.indexOf("\n    const dedupeRows = rows => {"), ab = quelle.indexOf("\n    const hookDedupe = cw => {", von);
const stueck = quelle.slice(von, quelle.indexOf("\n    };\n", ab) + 7);

const karte = (UID, name, email, extra = {}) => ({
  UID, displayName: name, emailAddresses: email ? [email] : [], primaryEmail: email || "", isMailList: false,
  generateName: () => name, getProperty: (_k, d) => d, vCardProperties: { entries: [], getAllValues: () => [], getFirstEntry: () => null }, ...extra,
});
class Buch {
  constructor(name, karten, { readOnly = false, isMailList = false } = {}) {
    Object.assign(this, { dirName: name, UID: name, readOnly, isMailList, childCards: karten, weg: [] });
    if (!isMailList) {
      karten.forEach(c => (c.directoryUID = name));
    }
  }
  hasCard(c) { return this.childCards.includes(c); }
  deleteCards(cs) {
    this.weg.push(...cs.map(c => c.UID));
    this.childCards = this.childCards.filter(c => !cs.includes(c));
  }
}

// Kontaktliste mit den Karten aller Bücher (bzw. der Verteilerliste), nach echtem Zusammenführen
function adressbuch(buecher, { liste = null, antwort = true, prefs = {} } = {}) {
  const { context } = lade({ prefs });
  vm.runInContext("MailServices", context).ab = { directories: buecher, getDirectoryFromUID: uid => buecher.find(b => b.UID == uid) || null };
  const r = { fragen: [], thunderbird: 0 };
  context.__frage = async (_w, titel, text) => {
    r.fragen.push(text);
    return antwort;
  };
  vm.runInContext("confirmDeleteContacts = __frage", context);
  const { hookDedupe, dupExtras } = vm.runInContext(`(function () {${stueck}\nreturn { hookDedupe, dupExtras };})`, context).call({ addWinRestorer() {} });
  class Adapter {
    sortBy() {}
    deleteSelectedCards() {
      for (const i of [...this._tree.selectedIndices].sort((a, b) => b - a)) {
        const [z] = this._rowMap.splice(i, 1);
        (liste || z.directory).deleteCards([z.card]);
      }
    }
    getCardFromRow(i) { return this._rowMap[i].card; }
    get rowCount() { return this._rowMap.length; }
  }
  const view = new Adapter();
  const tree = { selectedIndices: [], currentIndex: 0, view, addEventListener() {}, removeEventListener() {} };
  Object.assign(view, {
    _tree: tree, directory: liste, sortColumn: null, __mcHidden: [],
    _rowMap: (liste ? [liste] : buecher).flatMap(b => b.childCards.map(c => ({ card: c, directory: buecher.find(x => x.UID == c.directoryUID) || b }))),
  });
  const cardsPane = { cardsList: tree, _canModifySelected: () => true, deleteSelected: async () => void r.thunderbird++ };
  const dokument = { documentElement: { style: { setProperty() {} } }, getElementById: () => null, body: null,
    l10n: { formatValues: async ids => ids.map(x => x.id) } };
  const cw = { cardsPane, document: dokument, customElements: { get: () => null }, booksList: null, addEventListener() {}, removeEventListener() {} };
  hookDedupe(cw);
  view.sortBy("name", "ascending");
  return Object.assign(r, { view, tree, cardsPane, dupExtras, zeilen: () => view._rowMap.map(z => z.card.UID),
    waehle: uid => (tree.selectedIndices = [view._rowMap.findIndex(z => z.card.UID == uid)]) });
}

test("Kontakt löschen: Dublette in einem zweiten Buch geht mit, die Rückfrage nennt sie, andere Kontakte bleiben", async () => {
  const a = new Buch("A", [karte("a1", "Anna Muster", "anna@example.invalid"), karte("a2", "Bernd Beispiel", "bernd@example.invalid")]);
  const b = new Buch("B", [karte("b1", "Anna Muster", "anna@example.invalid"), karte("b2", "Carla Probe", "carla@example.invalid")]);
  const u = adressbuch([a, b]);
  assert.equal(u.zeilen().length, 3);
  u.waehle(u.zeilen().find(x => /^[ab]1$/.test(x)));
  await u.cardsPane.deleteSelected();
  assert.equal(u.fragen.length, 1);
  assert.match(u.fragen[0], /One duplicate of this selection will also be deleted\./);
  assert.doesNotMatch(u.fragen[0], /Matched by name only/);
  assert.deepEqual([a.weg, b.weg], [["a1"], ["b1"]]);
});

test("Kontakt löschen: nach „Abbrechen“ ist nichts gelöscht, auch keine Dublette", async () => {
  const a = new Buch("A", [karte("a1", "Anna Muster", "anna@example.invalid")]);
  const b = new Buch("B", [karte("b1", "Anna Muster", "anna@example.invalid")]);
  const u = adressbuch([a, b], { antwort: false });
  u.tree.selectedIndices = [0];
  await u.cardsPane.deleteSelected();
  assert.deepEqual([u.fragen.length, u.thunderbird, a.weg.length, b.weg.length], [1, 0, 0, 0]);
  assert.equal(u.view.__mcDeleteExtra, undefined);
});

test("Kontakt löschen: gleicher Name mit anderer Adresse ist ein anderer Mensch und bleibt", async () => {
  const a = new Buch("A", [karte("a1", "Anna Muster", "anna@example.invalid")]);
  const b = new Buch("B", [karte("b1", "Anna Muster", "andere@example.invalid")]);
  const u = adressbuch([a, b]);
  assert.deepEqual(u.zeilen(), ["a1", "b1"]);
  u.waehle("a1");
  await u.cardsPane.deleteSelected();
  // ohne Dublette bleibt es bei Thunderbirds eigener Rückfrage
  assert.deepEqual([u.fragen.length, u.thunderbird], [0, 1]);
  u.view.deleteSelectedCards();
  assert.deepEqual([a.weg, b.weg], [["a1"], []]);
});

test("Kontakt löschen: nur über den Namen zugeordnet – die Rückfrage nennt das Adressbuch", async () => {
  const a = new Buch("A", [karte("a1", "Anna Muster", "anna@example.invalid")]);
  const b = new Buch("Firma", [karte("b1", "Anna Muster", "")]);
  const u = adressbuch([a, b]);
  assert.deepEqual(u.zeilen(), ["a1"]);
  u.tree.selectedIndices = [0];
  await u.cardsPane.deleteSelected();
  assert.match(u.fragen[0], /Matched by name only, in: Firma$/);
});

test("Kontakt löschen: Dublette in einem schreibgeschützten Buch wird weder genannt noch gelöscht", async () => {
  const a = new Buch("A", [karte("a1", "Anna Muster", "anna@example.invalid")]);
  const b = new Buch("LDAP", [karte("b1", "Anna Muster", "anna@example.invalid")], { readOnly: true });
  const u = adressbuch([a, b]);
  assert.deepEqual(u.zeilen(), ["a1"]);
  u.tree.selectedIndices = [0];
  await u.cardsPane.deleteSelected();
  assert.deepEqual([u.fragen.length, u.thunderbird], [0, 1]);
  u.view.deleteSelectedCards();
  assert.deepEqual([a.weg, b.weg], [["a1"], []]);
});

test("Kontakt löschen: in einer Verteilerliste nur aus der Liste nehmen, die Bücher behalten alle Karten", async () => {
  const k = karte("a1", "Anna Muster", "anna@example.invalid"), d = karte("b1", "Anna Muster", "anna@example.invalid");
  const fremd = karte("c1", "Anna Muster", "anna@example.invalid"); // nicht in der Liste
  const a = new Buch("A", [k]), b = new Buch("B", [d]), c = new Buch("C", [fremd]);
  const liste = new Buch("Verein", [k, d], { isMailList: true });
  const u = adressbuch([a, b, c], { liste });
  assert.equal(u.zeilen().length, 1);
  u.tree.selectedIndices = [0];
  await u.cardsPane.deleteSelected();
  assert.match(u.fragen[0], /will also be removed from the list/);
  assert.deepEqual([...liste.weg].sort(), ["a1", "b1"]);
  assert.deepEqual([a.weg, b.weg, c.weg], [[], [], []]);
});

test("Kontakt löschen: während der Rückfrage anderswo gelöschte Dublette oder ein Fehler hält die übrigen nicht auf", () => {
  const a = new Buch("A", [karte("a1", "Anna Muster", "anna@example.invalid")]);
  const b = new Buch("B", [karte("b1", "Anna Muster", "anna@example.invalid")]);
  const c = new Buch("C", [karte("c1", "Anna Muster", "anna@example.invalid")]);
  const d = new Buch("D", [karte("d1", "Anna Muster", "anna@example.invalid")]);
  const u = adressbuch([a, b, c, d]);
  u.tree.selectedIndices = [0];
  const stand = u.dupExtras(u.view, [0]);
  assert.equal(stand.length, 3);
  const [x, y, z] = [a, b, c, d].filter(buch => stand.some(s => s.card.directoryUID == buch.UID));
  x.childCards = []; // Sync war schneller
  y.deleteCards = () => {
    throw new Error("NS_ERROR_FAILURE");
  };
  u.view.__mcDeleteExtra = stand;
  u.view.deleteSelectedCards();
  assert.deepEqual([x.weg.length, z.weg.length], [0, 1]);
  assert.equal(u.view.__mcDeleting, false);
});

test("Kontakt löschen: Zusammenführen ausgeschaltet – nur die gewählte Karte", async () => {
  const a = new Buch("A", [karte("a1", "Anna Muster", "anna@example.invalid")]);
  const b = new Buch("B", [karte("b1", "Anna Muster", "anna@example.invalid")]);
  const pref = vm.runInContext("DEDUPE_PREF", lade().context);
  const u = adressbuch([a, b], { prefs: { [pref]: false } });
  assert.deepEqual(u.zeilen(), ["a1", "b1"]);
  u.waehle("b1");
  await u.cardsPane.deleteSelected();
  assert.deepEqual([u.fragen.length, u.thunderbird], [0, 1]);
  u.view.deleteSelectedCards();
  assert.deepEqual([a.weg, b.weg], [[], ["b1"]]);
});
