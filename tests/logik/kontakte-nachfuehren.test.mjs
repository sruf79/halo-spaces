// Adressbuch: die Kontaktliste mit zusammengeführten Kontakten, wenn sich Kontakte anderswo ändern (Abgleich, zweites
// Fenster, Import) und danach gelöscht wird (observe, sortBy, deleteSelectedCards und deleteSelected aus hookDedupe,
// extension/api/implementation.js, Closure). Es darf nie ein Kontakt mitgehen, der inzwischen ein anderer Mensch ist.
// Die Liste (Adapter) ist Thunderbirds AddrBookDataAdapter nachgebaut, Einteilung und Nachführen sind echt.
// Dazu: Kontakte eines Kontos ins Archiv, wo dabei etwas still fehlen könnte (extension/api/import.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const quelle = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
const von = quelle.indexOf("\n    const dedupeRows = rows => {"), ab = quelle.indexOf("\n    const hookDedupe = cw => {", von);
const stueck = quelle.slice(von, quelle.indexOf("\n    };\n", ab) + 7);

const karte = (UID, name, email = "", extra = {}) => ({
  UID, displayName: name, emailAddresses: email ? [email] : [], primaryEmail: email, isMailList: false,
  generateName: () => name, getProperty: (_k, d) => d, QueryInterface() { return this; }, equals(c) { return c.UID == UID; },
  vCardProperties: { entries: [], getAllValues: () => [], getFirstEntry: () => null }, ...extra,
});
const verteiler = (UID, name) => karte(UID, name, "", { isMailList: true, mailListURI: `liste:${UID}` });

// Adressbücher mit Thunderbirds Meldungen; gewaehlt: UID des gewählten Buchs (sonst „Alle Adressbücher“)
function adressbuch(inhalt, { gewaehlt = null, liste = null, antwort = true } = {}) {
  const { context } = lade();
  const u = { fragen: [], texte: [], thunderbird: 0, weg: [] };
  const beobachter = [];
  const melde = (subject, topic, data) => beobachter.forEach(b => b.observe(subject, topic, data));
  const buecher = Object.entries(inhalt).map(([UID, karten]) => ({
    UID, dirName: UID, readOnly: false, isMailList: false, childCards: karten.map(c => Object.assign(c, { directoryUID: UID })),
    hasCard(c) { return this.childCards.some(x => x.UID == c.UID); },
    deleteCards(cs) {
      this.childCards = this.childCards.filter(c => !cs.some(x => x.UID == c.UID));
      for (const c of cs) {
        u.weg.push(c.UID);
        melde(c, "addrbook-contact-deleted", UID);
        c.directoryUID = null;
      }
    },
    aendern(c) {
      this.childCards = this.childCards.map(x => (x.UID == c.UID ? c : x));
      melde(Object.assign(c, { directoryUID: UID }), "addrbook-contact-updated", UID);
    },
    anlegen(c) {
      this.childCards.push(Object.assign(c, { directoryUID: UID }));
      melde(c, "addrbook-contact-created", UID);
    },
  }));
  const buch = uid => buecher.find(b => b.UID == uid) || null;
  const verein = liste && { UID: "verein", dirName: "Verein", readOnly: false, isMailList: true, childCards: liste, raus: [],
    hasCard(c) { return this.childCards.some(x => x.UID == c.UID); },
    deleteCards(cs) {
      this.childCards = this.childCards.filter(c => !cs.some(x => x.UID == c.UID));
      for (const c of cs) {
        this.raus.push(c.UID);
        melde(c, "addrbook-list-member-removed", "verein");
      }
    } };
  vm.runInContext("MailServices", context).ab = { directories: buecher, getDirectoryFromUID: buch,
    deleteAddressBook: uri => u.weg.push(uri) };
  context.__frage = async (_w, _titel, text) => (u.fragen.push(text), antwort);
  vm.runInContext("confirmDeleteContacts = __frage", context);
  const { hookDedupe } = vm.runInContext(`(function () {${stueck}\nreturn { hookDedupe };})`, context).call({ addWinRestorer() {} });

  const directory = verein || (gewaehlt ? buch(gewaehlt) : null);
  // Zeilen als Klasse wie in Thunderbird: nachgeführte ausgeblendete baut hookDedupe mit ihrem Konstruktor
  class Zeile {
    constructor(card) { Object.assign(this, { card, directory: buch(card.directoryUID) }); }
    forgetCachedName() {}
  }
  class Adapter {
    sortBy() { this._rowMap.sort((a, b) => a.card.displayName.localeCompare(b.card.displayName)); }
    getCardFromRow(i) { return this._rowMap[i]?.card ?? null; }
    get rowCount() { return this._rowMap.length; }
    deleteSelectedCards() {
      const je = new Map();
      for (const i of this._tree.selectedIndices) {
        const c = this.getCardFromRow(i);
        je.set(c.directoryUID, [...(je.get(c.directoryUID) || []), c]);
      }
      for (const [uid, cs] of je) {
        (this.directory?.isMailList ? this.directory : buch(uid)).deleteCards(cs.filter(c => !c.isMailList));
        cs.filter(c => c.isMailList).forEach(c => vm.runInContext("MailServices", context).ab.deleteAddressBook(c.mailListURI));
      }
    }
    observe(subject, topic, data) {
      if (this.directory && data && this.directory.UID != data) {
        return;
      }
      const gleich = r => r.card.equals(subject) && r.card.directoryUID == subject.directoryUID;
      if (topic == "addrbook-directory-deleted") {
        this._rowMap = this._rowMap.filter(r => r.directory.UID != subject.UID);
      } else if (topic == "addrbook-contact-created") {
        this._rowMap.push(new Zeile(subject));
      } else if (topic == "addrbook-contact-updated") {
        if (this._rowMap.some(gleich)) {
          this._rowMap = this._rowMap.map(r => (gleich(r) ? new Zeile(subject) : r));
          this.sortBy(this.sortColumn, this.sortDirection, true);
        }
      } else if (topic == "addrbook-contact-deleted" || (topic == "addrbook-list-member-removed" && this.directory)) {
        this._rowMap = this._rowMap.filter(r => !gleich(r));
      }
    }
  }
  const view = new Adapter();
  const tree = { selectedIndices: [], currentIndex: 0, view, addEventListener() {}, removeEventListener() {} };
  Object.assign(view, { _tree: tree, directory, sortColumn: "GeneratedName", sortDirection: "ascending",
    _rowMap: (directory ? [directory] : buecher).flatMap(b => b.childCards.map(c => new Zeile(c))) });
  const cardsPane = { cardsList: tree, _canModifySelected: () => true, deleteSelected: async () => void u.thunderbird++ };
  const document = { documentElement: { style: { setProperty() {} } }, getElementById: () => null, body: null,
    l10n: { formatValues: async ids => (u.texte.push(JSON.parse(JSON.stringify(ids))), ids.map(x => x.id)) } };
  hookDedupe({ cardsPane, document, customElements: { get: () => null }, booksList: null, addEventListener() {}, removeEventListener() {} });
  beobachter.push(view);
  view.sortBy("GeneratedName", "ascending");
  return Object.assign(u, { view, tree, cardsPane, buch, verein, melde,
    zeilen: () => view._rowMap.map(z => z.card.UID).sort(),
    sortiertWeg: () => [...u.weg].sort(),
    entferne(uid) {
      const [b] = buecher.splice(buecher.findIndex(x => x.UID == uid), 1);
      melde(b, "addrbook-directory-deleted", null);
    },
    async loesche(...uids) {
      tree.selectedIndices = uids.map(x => view._rowMap.findIndex(z => z.card.UID == x));
      assert.ok(!tree.selectedIndices.includes(-1), `nicht in der Liste: ${uids}`);
      await cardsPane.deleteSelected();
      if (u.thunderbird) { // ohne Dublette fragt und löscht Thunderbird selbst
        view.deleteSelectedCards();
      }
    } });
}
const ANNA = "anna@example.invalid";

test("Ausgeblendete Dublette wird anderswo umbenannt: sie steht wieder einzeln da und überlebt das Löschen der anderen", async () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA)], B: [karte("b1", "Anna Muster", ANNA)] });
  assert.deepEqual(u.zeilen(), ["a1"]);
  u.buch("B").aendern(karte("b1", "Bernd Beispiel", "bernd@example.invalid"));
  assert.deepEqual(u.zeilen(), ["a1", "b1"]);
  await u.loesche("a1");
  assert.deepEqual([u.fragen.length, u.weg], [0, ["a1"]]);
  assert.deepEqual(u.zeilen(), ["b1"]);
});

test("Gezeigter Kontakt bekommt eine andere Adresse: die Dublette ist ein anderer Mensch und bleibt beim Löschen", async () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA)], B: [karte("b1", "Anna Muster", ANNA)] });
  u.buch("A").aendern(karte("a1", "Anna Muster", "andere@example.invalid"));
  assert.deepEqual(u.zeilen(), ["a1", "b1"]);
  await u.loesche("a1");
  assert.deepEqual([u.fragen.length, u.weg], [0, ["a1"]]);
});

test("Ausgeblendete Dublette wird anderswo gelöscht: die Rückfrage nennt sie nicht mehr", async () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA)], B: [karte("b1", "Anna Muster", ANNA)] });
  const [b1] = u.buch("B").childCards;
  u.buch("B").deleteCards([b1]);
  assert.deepEqual(u.zeilen(), ["a1"]);
  await u.loesche("a1");
  assert.deepEqual([u.fragen.length, u.weg], [0, ["b1", "a1"]]);
});

test("Gezeigter Kontakt wird anderswo gelöscht: die ausgeblendete Dublette erscheint statt zu verschwinden", () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA)], B: [karte("b1", "Anna Muster", ANNA)] });
  const [a1] = u.buch("A").childCards;
  u.buch("A").deleteCards([a1]);
  assert.deepEqual(u.zeilen(), ["b1"]);
});

test("Adressbuch der Dublette wird entfernt: Löschen greift nicht mehr auf seine Kontakte", async () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA)], B: [karte("b1", "Anna Muster", ANNA)] });
  const b = u.buch("B");
  b.hasCard = () => assert.fail("entferntes Buch gefragt");
  u.entferne("B");
  assert.deepEqual([u.zeilen(), u.view.__mcHidden.length], [["a1"], 0]);
  await u.loesche("a1");
  assert.deepEqual([u.fragen.length, u.weg], [0, ["a1"]]);
});

test("Neuer Kontakt macht die Zuordnung nur über den Namen unsicher: der Kontakt ohne Adresse bleibt beim Löschen", async () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA)], B: [karte("b1", "Anna Muster")] });
  assert.deepEqual(u.zeilen(), ["a1"]);
  u.buch("B").anlegen(karte("b2", "Anna Muster", "zweite@example.invalid"));
  assert.deepEqual(u.zeilen(), ["a1", "b1", "b2"]);
  await u.loesche("a1");
  assert.deepEqual([u.fragen.length, u.weg], [0, ["a1"]]);
});

test("Neue Dublette (Import, Abgleich) wird zusammengeführt und geht nach der Rückfrage mit", async () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA)], B: [] });
  u.buch("B").anlegen(karte("b1", "Anna Muster", ANNA));
  assert.deepEqual(u.zeilen(), ["a1"]);
  await u.loesche("a1");
  assert.equal(u.fragen.length, 1);
  assert.deepEqual(u.sortiertWeg(), ["a1", "b1"]);
});

test("Ein Buch gewählt: die Dublette in einem anderen Buch wird weder genannt noch gelöscht", async () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA)], B: [karte("b1", "Anna Muster", ANNA)] }, { gewaehlt: "A" });
  await u.loesche("a1");
  assert.deepEqual([u.fragen.length, u.weg], [0, ["a1"]]);
  assert.deepEqual(u.buch("B").childCards.map(c => c.UID), ["b1"]);
});

test("Verteilerliste: ein umbenanntes Mitglied bleibt in der Liste, wenn die frühere Dublette herausgenommen wird", async () => {
  const a1 = karte("a1", "Anna Muster", ANNA), b1 = karte("b1", "Anna Muster", ANNA);
  const u = adressbuch({ A: [a1], B: [b1] }, { liste: [a1, b1] });
  assert.deepEqual(u.zeilen(), ["a1"]);
  u.buch("B").aendern(karte("b1", "Bernd Beispiel", "bernd@example.invalid"));
  await u.loesche("a1");
  assert.deepEqual([u.verein.raus, u.weg], [["a1"], []]);
});

test("Mehrere gewählt: die Rückfrage zählt alle Dubletten, gelöscht werden genau die gewählten samt diesen", async () => {
  const u = adressbuch({
    A: [karte("a1", "Anna Muster", ANNA), karte("a2", "Bernd Beispiel", "bernd@example.invalid"), karte("a3", "Carla Probe", "carla@example.invalid")],
    B: [karte("b1", "Anna Muster", ANNA), karte("b2", "Bernd Beispiel", "bernd@example.invalid"), karte("b3", "Carla Probe", "carla@example.invalid")],
  });
  await u.loesche("a1", "a2");
  assert.match(u.fragen[0], /2 duplicates of this selection will also be deleted\./);
  assert.deepEqual(u.texte[0][1], { id: "about-addressbook-confirm-delete-contacts-multi", args: { count: 2, name: "Anna Muster" } });
  assert.deepEqual(u.sortiertWeg(), ["a1", "a2", "b1", "b2"]);
  assert.deepEqual(u.zeilen(), ["a3"]);
  assert.equal(u.tree.currentIndex, 0);
});

test("Kontakt und Verteilerliste gewählt: eigener Text, die Dublette geht mit, eine gleichnamige Liste nicht", async () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA), verteiler("l1", "Verein")],
    B: [karte("b1", "Anna Muster", ANNA), verteiler("l2", "Verein"), verteiler("l3", "Anna Muster")] });
  assert.deepEqual(u.zeilen(), ["a1", "l1", "l2", "l3"]);
  await u.loesche("a1", "l1");
  assert.equal(u.texte[0][1].id, "about-addressbook-confirm-delete-mixed");
  assert.match(u.fragen[0], /One duplicate of this selection/);
  assert.deepEqual(u.sortiertWeg(), ["a1", "b1", "liste:l1"]);
});

test("Nicht änderbare Auswahl: weder Rückfrage noch Löschen, Thunderbird entscheidet", async () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA)], B: [karte("b1", "Anna Muster", ANNA)] });
  u.cardsPane._canModifySelected = () => false;
  u.tree.selectedIndices = [0];
  await u.cardsPane.deleteSelected();
  assert.deepEqual([u.thunderbird, u.fragen.length, u.weg], [1, 0, []]);
});

test("Scheitert das Löschen des gewählten Kontakts, bleibt auch die Dublette; ein zweiter Versuch geht", async () => {
  const u = adressbuch({ A: [karte("a1", "Anna Muster", ANNA)], B: [karte("b1", "Anna Muster", ANNA)] });
  const echt = u.buch("A").deleteCards;
  u.buch("A").deleteCards = () => { throw new Error("NS_ERROR_FAILURE"); };
  await assert.rejects(u.loesche("a1"), /NS_ERROR_FAILURE/);
  assert.deepEqual([u.weg, u.view.__mcDeleting, u.view.__mcDeleteExtra], [[], false, undefined]);
  u.buch("A").deleteCards = echt;
  await u.loesche("a1");
  assert.deepEqual(u.sortiertWeg(), ["a1", "b1"]);
});

// ---- Konto lokal archivieren: Kontakte ----

// Lauf über die Adressbücher in quellen (Name → Karten) in das Archivbuch ziel
async function archiviere(quellen, ziel) {
  const { ArchiveAccount: A, context } = lade();
  context.ChromeUtils.importESModule = () => ({ BANISHED_PROPERTIES: ["DisplayName"], VCardUtils: { vCardToAbCard: (text, UID) => person(UID, /^FN:(.*)$/m.exec(text)[1]) } });
  A.extras = () => Object.entries(quellen).map(([name, childCards]) => ({ kind: "contacts", source: { UID: name, childCards }, URI: `ab:${name}`, name }));
  A.targetBook = () => ziel;
  const job = { stop: false, name: "Archiv", contacts: 0, events: 0, failed: [], results: [] };
  await A.runExtras({}, job, () => {});
  const ende = A.summary(job, Object.keys(quellen).map(name => ({ name, URI: `ab:${name}` })), "12:00");
  return { job, ende, text: [...ende.lines, ende.note].join("\n") };
}
// Kontakt mit vCard, wie ihn das Archiv liest (rev: Zeitstempel des Servers)
const person = (UID, displayName, rev = "1", extra = {}) => ({ UID, displayName, ...extra,
  toVCard: () => `BEGIN:VCARD\r\nUID:${UID}\r\nREV:${rev}\r\nFN:${displayName}\r\nEND:VCARD\r\n`,
  get properties() { return Object.entries({ DisplayName: displayName, ...extra }).map(([name, value]) => ({ name, value })); },
  setProperty(name, value) {
    if (name == "DisplayName") { // wie Thunderbird: steht in properties, lässt sich aber nicht setzen
      throw new Error(`Unable to set ${name} as a property, use vCardProperties`);
    }
    this[name] = value;
  } });
const archivbuch = (...karten) => ({ childCards: karten, listen: [], addCard(c) { this.childCards.push(c); }, addMailList(l) { this.listen.push(l); } });

test("Archiv: zwei Adressbücher des Kontos kommen vollständig in dasselbe Archivbuch, die Quellen bleiben unberührt", async () => {
  const eins = [person("a", "Anna"), person("b", "Bernd")], zwei = [person("c", "Carla")];
  const ziel = archivbuch(person("b", "Bernd"));
  const { job, ende } = await archiviere({ Eins: eins, Zwei: zwei }, ziel);
  assert.deepEqual(ziel.childCards.map(c => c.UID), ["b", "a", "c"]);
  assert.deepEqual([job.contacts, ende.ok, eins.length, zwei.length], [2, true, 2, 1]);
});

// UIDs sind in CardDAV nur innerhalb eines Adressbuchs eindeutig; in beiden Büchern kann dieselbe mit anderem Inhalt stehen
bekannterFehler("Archiv: gleiche UID in zwei Adressbüchern mit verschiedenem Inhalt – beide kommen ins Archiv, ein zweiter Lauf kopiert nichts", async () => {
  const ziel = archivbuch();
  const quellen = () => ({ Privat: [person("a", "Anna")], Firma: [person("a", "Bernd", "1", { PhotoName: "b.png", _etag: "7" })] });
  const { job, ende } = await archiviere(quellen(), ziel);
  assert.deepEqual(ziel.childCards.map(c => [c.UID, c.displayName, c.PhotoName, c._etag]), [["a", "Anna", undefined, undefined], ["a-Firma", "Bernd", "b.png", undefined]]);
  assert.deepEqual([job.contacts, job.results.map(r => r.ok), ende.ok], [2, [true, true], true]);
  const zweiter = await archiviere(quellen(), ziel);
  assert.deepEqual([zweiter.job.contacts, zweiter.ende.ok, ziel.childCards.length], [0, true, 2]);
});

bekannterFehler("Archiv: fehlt Bernd aus einem früheren Lauf, holt der nächste ihn nach; lässt er sich nicht speichern, gibt es kein „✓“", async () => {
  const quellen = { Privat: [person("a", "Anna")], Firma: [person("a", "Bernd")] };
  const ziel = archivbuch(person("a", "Anna"));
  const { job } = await archiviere(quellen, ziel);
  assert.deepEqual([job.contacts, ziel.childCards.map(c => c.displayName)], [1, ["Anna", "Bernd"]]);
  const voll = archivbuch(person("a", "Anna"));
  voll.addCard = () => { throw new Error("nicht speicherbar"); };
  const { job: zweiter } = await archiviere(quellen, voll);
  assert.deepEqual(zweiter.results.map(r => [r.ok, r.reason]), [[true, null], [false, "copy-failed"]]);
});

test("Archiv: derselbe Kontakt in zwei Adressbüchern (nur der Zeitstempel verschieden) kommt einmal ins Archiv", async () => {
  const ziel = archivbuch();
  const { job, ende } = await archiviere({ Privat: [person("a", "Anna")], Firma: [person("a", "Anna", "2")] }, ziel);
  assert.deepEqual([job.contacts, ziel.childCards.length, ende.ok], [1, 1, true]);
});

bekannterFehler("Archiv: liegt unter der UID im Archiv ein anderer Inhalt, gibt es kein „✓“ (Kontakt seither geändert; Bücher in anderer Reihenfolge)", async () => {
  const geaendert = await archiviere({ Privat: [person("a", "Anna Neu")] }, archivbuch(person("a", "Anna")));
  assert.deepEqual(geaendert.job.results.map(r => [r.ok, r.reason]), [[false, "missing"]]);
  // früher nur „Firma“ archiviert: unter „a“ liegt Bernd; Anna aus „Privat“ steht jetzt vor ihm und fehlt im Archiv
  const ziel = archivbuch(person("a", "Bernd"));
  const { job } = await archiviere({ Privat: [person("a", "Anna")], Firma: [person("a", "Bernd")] }, ziel);
  assert.equal(job.results[0].ok, false);
  assert.ok(ziel.childCards.some(c => c.displayName == "Bernd"), "Bernd bleibt im Archiv");
});

// (dass die Zahl sie nicht mitzählt, ist gewollt und in archiv-hilfen.test.mjs geprüft)
bekannterFehler("Archiv: Verteilerlisten fehlen nicht still – übernommen, als unvollständig gemeldet oder im Abschluss genannt", async () => {
  const ziel = archivbuch();
  const { ende, text } = await archiviere({ Buch: [{ UID: "a" }, { UID: "l", displayName: "Verein", isMailList: true }] }, ziel);
  assert.ok(ziel.listen.length || ziel.childCards.some(c => c.isMailList) || !ende.ok || /\blists?\b/i.test(text), "„Archived completely.“ ohne die Liste");
});
