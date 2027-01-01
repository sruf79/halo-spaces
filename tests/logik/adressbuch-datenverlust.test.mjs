// Adressbuch: Wege, auf denen Kontakte verloren gehen könnten – Löschen zusammengeführter Kontakte, Zusammenführen in
// der Liste, Verteilerlisten, Bearbeiten, unsichtbares persönliches Adressbuch, Archivieren und Import. Die inneren Funktionen
// (dedupeRows bis hookDedupe, onEscape) stehen in implementation.js in einer Methode; sie werden unverändert
// herausgeschnitten und laufen hier gegen Nachbauten von Thunderbirds Büchern und Liste (AddrBookDataAdapter.mjs,
// AddrBookDirectory.sys.mjs, AddrBookMailingList.sys.mjs), nur mit dem, was die Abläufe brauchen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const SRC = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
function ausschnitt(von, bis) {
  const a = SRC.indexOf(von), b = SRC.indexOf(bis, a);
  assert.ok(a >= 0 && b > a, `Anker fehlt in implementation.js: ${von} … ${bis}`);
  return SRC.slice(a, b);
}
const j = x => JSON.parse(JSON.stringify(x));
const DEDUPE = "extensions.mailcards.hideDuplicateContacts";
const SHOW_PAB = "extensions.mailcards.showPersonalAddressBook";

// Nachbau des Adressbuchs. buecher: { Name: { readOnly, karten: [[UID, Name, E-Mail, weitere Felder]], listen: { Name: [UID] } } };
// zeige: gezeigtes Buch („Buch“), Liste („Buch/Liste“) oder nichts für alle
function adressbuch(buecher, zeige = null) {
  const L = lade();
  const { context, ContactDups } = L;
  const beobachter = new Map();
  context.Services.obs.addObserver = (o, t) => beobachter.set(t, [...(beobachter.get(t) || []), o]);
  context.Services.obs.removeObserver = (o, t) => beobachter.set(t, (beobachter.get(t) || []).filter(x => x != o));
  const melde = (subject, topic, data) => (beobachter.get(topic) || []).forEach(o => o.observe(subject, topic, data));
  context.setTimeout = () => 1; // gesammelte Meldung von ContactDups: hier nicht gebraucht
  context.clearTimeout = () => {};

  const karte = (dir, [UID, name, mail = "", mehr = {}]) => ({
    directoryUID: dir, UID, displayName: name, generateName: () => name, primaryEmail: mail, emailAddresses: mail ? [mail] : [],
    isMailList: false, getProperty: (k, d) => mehr[k] ?? d, QueryInterface() { return this; }, equals(o) { return o.UID == this.UID; },
    vCardProperties: { entries: Array(mehr.felder || 1), getAllValues: () => [], getFirstEntry: () => null },
  });
  const dirs = new Map();
  for (const [uid, { readOnly = false, karten = [], listen = {} }] of Object.entries(buecher)) {
    const dir = {
      UID: uid, dirName: uid, readOnly, isMailList: false, cards: karten.map(k => karte(uid, k)), childNodes: [],
      get childCards() { return [...this.cards]; },
      hasCard(c) { return this.cards.some(x => x.UID == c.UID); },
      deleteCards(list) {
        if (this.readOnly) {
          throw new Error("Directory is read-only");
        }
        this.cards = this.cards.filter(x => !list.some(c => c.UID == x.UID));
        list.forEach(c => melde(c, "addrbook-contact-deleted", uid));
        this.childNodes.forEach(l => l.deleteCards(list));
      },
      neu(...k) {
        const c = karte(uid, k);
        this.cards.push(c);
        melde(c, "addrbook-contact-created", uid);
      },
      aendere(...k) {
        const c = karte(uid, k);
        this.cards = this.cards.map(x => x.UID == c.UID ? c : x);
        melde(c, "addrbook-contact-updated", uid);
      },
    };
    dirs.set(uid, dir);
    for (const [name, uids] of Object.entries(listen)) {
      // wie asDirectory in AddrBookMailingList.sys.mjs: ohne hasCard
      const liste = {
        UID: `${uid}/${name}`, dirName: name, readOnly, isMailList: true, uids: [...uids],
        get childCards() { return this.uids.map(u => dir.cards.find(c => c.UID == u)).filter(Boolean); },
        deleteCards(list) {
          for (const c of list) {
            if (this.uids.includes(c.UID)) {
              this.uids = this.uids.filter(u => u != c.UID);
              melde(c, "addrbook-list-member-removed", this.UID);
            }
          }
        },
      };
      dir.childNodes.push(liste);
      dirs.set(liste.UID, liste);
    }
  }
  const buch = uid => dirs.get(uid);
  context.MailServices = { ab: { directories: [...dirs.values()].filter(d => !d.isMailList), getDirectoryFromUID: u => dirs.get(u) || null } };

  class Zeile {
    constructor(card) {
      this.card = card;
      this.directory = buch(card.directoryUID);
    }
    forgetCachedName() {}
  }
  // Auswahl wie in TreeSelection: nur, was sortBy und das Löschen brauchen
  const auswahl = () => ({
    set: new Set(), currentIndex: -1, get count() { return this.set.size; }, isSelected(i) { return this.set.has(i); },
    clearSelection() { this.set.clear(); }, toggleSelect(i) { this.set.has(i) ? this.set.delete(i) : this.set.add(i); },
  });
  class Liste {
    constructor(directory) {
      this.directory = directory;
      this.selection = auswahl();
      this._rowMap = [];
      const quellen = directory ? [directory] : context.MailServices.ab.directories;
      quellen.forEach(d => d.childCards.forEach(c => this._rowMap.push(new Zeile(c))));
      const sel = this.selection;
      this._tree = {
        get selectedIndices() { return [...sel.set].sort((a, b) => a - b); },
        dispatchEvent() {}, ownerDocument: { defaultView: { CustomEvent: class {} } },
      };
    }
    get rowCount() { return this._rowMap.length; }
    getCardFromRow(i) { return this._rowMap[i]?.card || null; }
    getIndexForUID(uid) { return this._rowMap.findIndex(r => r.card.UID == uid); }
    sortBy(column, direction, resort) {
      this.sortColumn = column;
      this.sortDirection = direction;
      if (!resort) {
        return;
      }
      const gewaehlt = [...this.selection.set].map(i => this._rowMap[i]);
      this._rowMap = [...this._rowMap].sort((a, b) => a.card.displayName.localeCompare(b.card.displayName));
      this.selection.set = new Set(gewaehlt.map(r => this._rowMap.indexOf(r)));
    }
    raus(i) {
      this._rowMap.splice(i, 1);
      this.selection.set = new Set([...this.selection.set].filter(x => x != i).map(x => x > i ? x - 1 : x));
    }
    observe(subject, topic, data) {
      if (this.directory && data && this.directory.UID != data) {
        return;
      }
      const gleich = r => r.card.equals(subject) && r.card.directoryUID == subject.directoryUID;
      if (topic == "addrbook-contact-created") {
        this._rowMap.push(new Zeile(subject));
      } else if (topic == "addrbook-contact-updated" && this._rowMap.some(gleich)) {
        this._rowMap = this._rowMap.map(r => gleich(r) ? new Zeile(subject) : r);
        this.sortBy(this.sortColumn, this.sortDirection, true);
      } else if (topic == "addrbook-contact-deleted" || (topic == "addrbook-list-member-removed" && this.directory)) {
        for (let i = this._rowMap.length - 1; i >= 0; i--) {
          gleich(this._rowMap[i]) && this.raus(i);
        }
      }
    }
    deleteSelectedCards() {
      const je = new Map();
      for (const i of this._tree.selectedIndices) {
        const c = this.getCardFromRow(i);
        je.set(c.directoryUID, [...(je.get(c.directoryUID) || []), c]);
      }
      for (const [uid, cards] of je) {
        (this.directory?.isMailList ? this.directory : buch(uid)).deleteCards(cards);
      }
    }
  }
  const view = new Liste(zeige ? buch(zeige) : null);
  for (const t of ["contact-created", "contact-updated", "contact-deleted", "list-member-removed"]) {
    context.Services.obs.addObserver(view, `addrbook-${t}`);
  }
  const cardsList = {
    view, get selectedIndices() { return view._tree.selectedIndices; }, addEventListener() {}, removeEventListener() {},
    get currentIndex() { return view.selection.currentIndex; }, set currentIndex(i) { view.selection.currentIndex = i; },
  };
  const a = { ...L, buch, view, fragen: [], antwort: true, waehrendFrage: null };
  // Thunderbirds eigene Rückfrage und die von halo.spaces: beide offen, während der Abgleich weiterläuft
  const frage = (art, text) => {
    a.fragen.push({ art, text });
    a.waehrendFrage?.();
    return a.antwort;
  };
  const cardsPane = {
    cardsList,
    _canModifySelected: () => !view.directory?.readOnly && cardsList.selectedIndices.every(i => !buch(view.getCardFromRow(i).directoryUID).readOnly),
    async deleteSelected() {
      if (this._canModifySelected() && cardsList.selectedIndices.length && frage("thunderbird", "")) {
        view.deleteSelectedCards();
      }
    },
  };
  context.confirmDeleteContacts = async (_win, _title, text) => frage("halo", text);
  const cw = {
    cardsPane, addEventListener() {}, removeEventListener() {},
    document: { l10n: { formatValues: async l => l.map(x => x.id) } },
    customElements: { get: () => null },
  };
  const abbau = [];
  context.__besitzer = { addWinRestorer: (_cw, fn) => abbau.push(fn) };
  const code = ausschnitt("    const dedupeRows = rows => {", "      // Etiketten in Kontofarbe (Liste");
  vm.runInContext(`(function () {\n${code}\n    };\n    return hookDedupe;\n  }).call(__besitzer)`, context)(cw);
  view.sortBy("GeneratedName", "ascending", true);

  a.zeilen = () => view._rowMap.map(r => r.card.UID).join(" ");
  a.uids = uid => buch(uid).childCards.map(c => c.UID).join(" ");
  a.waehle = (...uids) => {
    view.selection.set = new Set(uids.map(u => view.getIndexForUID(u)));
    view.selection.currentIndex = Math.min(...view.selection.set);
    assert.ok(!view.selection.set.has(-1), `nicht in der Liste: ${uids}`);
  };
  a.loesche = () => cardsPane.deleteSelected();
  a.abbau = () => abbau.toReversed().forEach(fn => fn());
  a.dups = ContactDups;
  return a;
}

const ANNA = ["a1", "Anna", "anna@x.invalid", { felder: 5 }];
const ANNA2 = ["a2", "Anna", "anna@x.invalid"];
const ANDERE = ["a3", "Anna", "andere@x.invalid"];
const BEN = ["b1", "Ben", "ben@x.invalid"];

// ---------- Löschen ----------

test("Kontakt löschen: nur die genannte Dublette geht mit, die zweite Person gleichen Namens und alle übrigen bleiben", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA, BEN] }, Arbeit: { karten: [ANNA2, ANDERE] } });
  assert.equal(a.zeilen().split(" ").sort().join(" "), "a1 a3 b1");
  a.waehle("a1");
  await a.loesche();
  assert.deepEqual(a.fragen.map(f => f.art), ["halo"]);
  assert.match(a.fragen[0].text, /One duplicate of this selection will also be deleted/);
  assert.equal(a.uids("Privat"), "b1");
  assert.equal(a.uids("Arbeit"), "a3");
  assert.equal(a.zeilen().split(" ").sort().join(" "), "a3 b1");
});

test("Kontakt löschen: abgebrochen wird nichts gelöscht, auch keine Dublette, und die Liste bleibt", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA, BEN] }, Arbeit: { karten: [ANNA2] } });
  a.antwort = false;
  a.waehle("a1");
  await a.loesche();
  assert.equal(a.fragen.length, 1);
  assert.equal(a.uids("Privat"), "a1 b1");
  assert.equal(a.uids("Arbeit"), "a2");
  assert.equal(a.zeilen(), "a1 b1");
  // (ein festgehaltener Rest der abgebrochenen Rückfrage dürfte die nächste nicht beeinflussen)
  a.antwort = true;
  a.waehle("b1");
  await a.loesche();
  assert.equal(a.fragen[1].art, "thunderbird");
  assert.equal(a.uids("Privat"), "a1");
  assert.equal(a.uids("Arbeit"), "a2");
});

test("Kontakt löschen: Dublette in einem schreibgeschützten Buch wird weder genannt noch gelöscht und steht danach wieder da", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA] }, Firma: { readOnly: true, karten: [ANNA2] } });
  assert.equal(a.zeilen(), "a1");
  a.waehle("a1");
  await a.loesche();
  assert.deepEqual(a.fragen.map(f => f.art), ["thunderbird"]);
  assert.equal(a.uids("Privat"), "");
  assert.equal(a.uids("Firma"), "a2");
  assert.equal(a.zeilen(), "a2");
});

test("Kontakt löschen: nur über den Namen zugeordnete Dublette nennt ihr Adressbuch, mehrere zählen zusammen", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA, BEN] }, Arbeit: { karten: [["a4", "Anna"], ["b2", "Ben", "ben@x.invalid"]] } });
  a.waehle("a1", "b1");
  await a.loesche();
  assert.match(a.fragen[0].text, /2 duplicates of this selection will also be deleted/);
  assert.match(a.fragen[0].text, /Matched by name only, in: Arbeit$/);
  assert.equal(a.uids("Privat") + a.uids("Arbeit"), "");
});

test("Kontakt löschen: kommt während der Rückfrage noch eine Dublette dazu, bleibt sie (genannt war nur die erste)", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA] }, Arbeit: { karten: [ANNA2] } });
  a.waehrendFrage = () => a.buch("Arbeit").neu("a5", "Anna", "anna@x.invalid");
  a.waehle("a1");
  await a.loesche();
  assert.equal(a.uids("Privat"), "");
  assert.equal(a.uids("Arbeit"), "a5");
  assert.equal(a.zeilen(), "a5");
});

// Ohne Dublette fragt Thunderbird selbst: auch dann gilt beim Löschen, was bei der Rückfrage feststand
test("Kontakt löschen: kommt die erste Dublette während Thunderbirds Rückfrage (Abgleich), bleibt sie und steht danach da", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA] }, Arbeit: { karten: [] } });
  a.waehrendFrage = () => a.buch("Arbeit").neu(...ANNA2);
  a.waehle("a1");
  await a.loesche();
  assert.deepEqual(a.fragen.map(f => f.art), ["thunderbird"]);
  assert.equal(a.uids("Privat"), "");
  assert.equal(a.uids("Arbeit"), "a2", "nie genannte Dublette gelöscht");
  assert.equal(a.zeilen(), "a2");
});

test("Kontakt löschen: eine während der Rückfrage dazugekommene vollständigere Fassung wird nicht statt der gewählten gelöscht", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA2] }, Arbeit: { karten: [] } });
  a.waehrendFrage = () => a.buch("Arbeit").neu(...ANNA);
  a.waehle("a2");
  await a.loesche();
  assert.equal(a.uids("Privat"), "");
  assert.equal(a.uids("Arbeit"), "a1");
  assert.equal(a.zeilen(), "a1");
});

test("Kontakt löschen: rutscht die Auswahl während der Rückfrage auf eine andere Karte, wird nichts gelöscht; abgebrochen wird danach neu eingeteilt", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA2] }, Arbeit: { karten: [["a1", "Anna", "andere@x.invalid", { felder: 5 }]] } });
  assert.equal(a.zeilen().split(" ").sort().join(" "), "a1 a2");
  a.waehrendFrage = () => a.buch("Arbeit").aendere(...ANNA);
  a.waehle("a2");
  await a.loesche();
  assert.equal(a.uids("Privat"), "a2");
  assert.equal(a.uids("Arbeit"), "a1");
  const ab = adressbuch({ Privat: { karten: [ANNA] }, Arbeit: { karten: [] } });
  ab.antwort = false;
  ab.waehrendFrage = () => ab.buch("Arbeit").neu(...ANNA2);
  ab.waehle("a1");
  await ab.loesche();
  assert.equal(ab.uids("Privat") + " " + ab.uids("Arbeit"), "a1 a2");
  assert.equal(ab.zeilen(), "a1", "wieder zusammengeführt");
});

test("Kontakt löschen: ein zweites Löschen während der Rückfrage fragt nicht noch einmal und löscht nicht den Nachbarn samt Dublette", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA, BEN] }, Arbeit: { karten: [ANNA2, ["b2", "Ben", "ben@x.invalid"]] } });
  // wie in Thunderbird: nach dem Löschen ist die nachrückende Zeile gewählt
  const raus = a.view.raus;
  a.view.raus = function (i) {
    raus.call(this, i);
    this.selection.set = new Set(this.rowCount ? [Math.min(i, this.rowCount - 1)] : []);
  };
  let zweites;
  a.waehrendFrage = () => {
    a.waehrendFrage = null;
    zweites = a.loesche();
  };
  a.waehle("a1");
  await a.loesche();
  await zweites;
  assert.equal(a.uids("Privat") + " " + a.uids("Arbeit"), "b1 b2");
  assert.equal(a.fragen.length, 1);
  // danach geht Löschen wieder
  a.waehle("b1");
  await a.loesche();
  assert.equal(a.fragen.length, 2);
  assert.equal(a.uids("Privat") + a.uids("Arbeit"), "");
});

test("Kontakt löschen: ist die Liste noch nicht neu eingeteilt, bleibt eine inzwischen getrennte Dublette", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA] }, Arbeit: { karten: [ANNA2] } });
  // nur ContactDups kennt die Änderung schon, mcCluster der Zeile ist noch der alte
  const neu = { ...a.buch("Arbeit").cards[0], primaryEmail: "neu@x.invalid", emailAddresses: ["neu@x.invalid"] };
  a.buch("Arbeit").cards = [neu];
  a.dups.note(neu, "addrbook-contact-updated");
  assert.equal(a.view._rowMap[0].mcCluster.length, 2);
  a.waehle("a1");
  await a.loesche();
  assert.deepEqual(a.fragen.map(f => f.art), ["thunderbird"]);
  assert.equal(a.uids("Arbeit"), "a2");
});

test("Kontakt löschen: nach dem Ausschalten des Zusammenführens oder dem Abschalten von halo.spaces geht nur der gewählte", async () => {
  const neu = () => adressbuch({ Privat: { karten: [ANNA] }, Arbeit: { karten: [ANNA2] } });
  const aus = neu();
  aus.prefs.set(DEDUPE, false);
  aus.view.sortBy("GeneratedName", "ascending", true);
  assert.equal(aus.zeilen().split(" ").sort().join(" "), "a1 a2", "beide wieder sichtbar");
  const ohne = neu();
  ohne.abbau();
  for (const a of [aus, ohne]) {
    a.waehle("a1");
    await a.loesche();
    assert.deepEqual(a.fragen.map(f => f.art), ["thunderbird"]);
    assert.equal(a.uids("Privat"), "");
    assert.equal(a.uids("Arbeit"), "a2");
  }
});

// ---------- Zusammenführen und Bearbeiten ----------

test("Zusammenführen: nur die Anzeige ändert sich, die Auswahl folgt zum stehen gebliebenen Eintrag statt zum Nachbarn", () => {
  const a = adressbuch({ Privat: { karten: [ANNA2, BEN] }, Arbeit: { karten: [] } });
  a.waehle("a2");
  a.buch("Arbeit").neu(...ANNA);
  assert.equal(a.zeilen(), "a1 b1", "vollständigere Fassung bleibt stehen");
  assert.deepEqual(a.view._tree.selectedIndices.map(i => a.view.getCardFromRow(i).UID), ["a1"]);
  assert.equal(a.view.getIndexForUID("a2"), 0, "„Kontakt bearbeiten“ findet die weggefallene Dublette");
  assert.equal(a.uids("Privat"), "a2 b1");
  assert.equal(a.uids("Arbeit"), "a1");
});

test("Bearbeiten: wird eine der beiden Fassungen umbenannt oder anderswo gelöscht, ist die andere gleich wieder sichtbar", () => {
  const neu = () => adressbuch({ Privat: { karten: [ANNA] }, Arbeit: { karten: [ANNA2] } });
  const sicht = a => a.zeilen().split(" ").sort().join(" ");
  const sichtbare = neu();
  sichtbare.buch("Privat").aendere("a1", "Anna Neu", "anna@x.invalid");
  assert.equal(sicht(sichtbare), "a1 a2");
  const verborgene = neu();
  verborgene.buch("Arbeit").aendere("a2", "Anna", "neu@x.invalid");
  assert.equal(sicht(verborgene), "a1 a2");
  const weg = neu();
  weg.buch("Privat").deleteCards([weg.buch("Privat").cards[0]]);
  assert.equal(sicht(weg), "a2");
});

test("Bearbeiten: Esc schließt den Adressbuch-Tab nicht, solange ein Kontakt bearbeitet wird", () => {
  const code = ausschnitt('    const MAIL_MODES = new Set(["mail3PaneTab"]);', "    const hooked = new WeakSet();");
  const { context } = lade();
  const detailsPane = { isEditing: true };
  let zu = 0;
  const tab = { mode: { name: "addressBookTab" }, browser: { currentURI: { spec: "about:addressbook" }, contentWindow: { detailsPane } } };
  const tabmail = { currentTabInfo: tab, tabInfo: [{}, tab], closeTab: () => zu++ };
  context.w = { document: { getElementById: () => tabmail, querySelector: () => null } };
  context.escapeBelongsToPage = () => false;
  context.importBusy = () => false;
  const onEscape = vm.runInContext(`(() => {\n${code}\n    return onEscape;\n  })()`, context);
  const esc = { key: "Escape", target: { localName: "button", ownerDocument: { querySelector: () => null } }, preventDefault() {} };
  onEscape(esc);
  assert.equal(zu, 0);
  detailsPane.isEditing = false;
  onEscape(esc);
  assert.equal(zu, 1);
});

test("Bearbeiten: die automatische Auswahl wechselt den Kontakt nicht während der Eingabe und merkt sich nur eigene Wahl", () => {
  const { context, prefs } = lade();
  const hook = vm.runInContext("hookLastContact", context);
  const karten = [{ UID: "a1", directoryUID: "P" }, { UID: "b1", directoryUID: "P" }];
  let wahl = [], gesetzt = 0, lauf = null, select = null;
  const list = {
    view: { rowCount: 2, getCardFromRow: i => karten[i] }, get selectedIndices() { return wahl; },
    set selectedIndex(i) { wahl = [i]; gesetzt++; select(); }, addEventListener: (_t, fn) => (select = fn), removeEventListener() {},
  };
  const pane = { isEditing: true, displayCards() {} };
  hook({ detailsPane: pane, booksList: { selectedIndex: 0, querySelector: () => null }, cardsPane: { cardsList: list },
    setTimeout: fn => { lauf = fn; return 1; }, clearTimeout() {}, getComputedStyle: () => ({ display: "block" }) }, []);
  lauf();
  assert.equal(gesetzt, 0, "neuer Kontakt in Arbeit");
  pane.isEditing = false;
  wahl = [1];
  select();
  const gemerkt = prefs.get("extensions.mailcards.lastContact");
  assert.equal(gemerkt, "P b1");
  // der gemerkte Kontakt ist gelöscht: der erste wird gezeigt, aber nicht als Wahl des Nutzers gemerkt
  karten.pop();
  list.view.rowCount = 1;
  wahl = [];
  pane.displayCards([]);
  lauf();
  assert.deepEqual(wahl, [0]);
  assert.equal(prefs.get("extensions.mailcards.lastContact"), gemerkt);
});

// ---------- Verteilerlisten ----------

test("Verteilerliste: Entfernen nimmt den Kontakt nur aus der Liste, im Adressbuch bleiben er und seine Dublette", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA, ANNA2, BEN], listen: { Team: ["a1", "b1"] } } }, "Privat/Team");
  a.waehle("a1");
  await a.loesche();
  assert.equal(a.uids("Privat/Team"), "b1");
  assert.equal(a.uids("Privat"), "a1 a2 b1");
});

// Thunderbirds Listen-Verzeichnis (AddrBookMailingList.asDirectory) hat kein hasCard
test("Verteilerliste: die ausgeblendete Dublette wird beim Entfernen genannt und mit aus der Liste genommen, im Adressbuch bleibt sie", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA, ANNA2, BEN], listen: { Team: ["a1", "a2", "b1"] } } }, "Privat/Team");
  a.waehle("a1");
  await a.loesche();
  assert.equal(a.uids("Privat/Team"), "b1", "Dublette noch in der Liste");
  assert.deepEqual(a.fragen.map(f => f.art), ["halo"]);
  assert.match(a.fragen[0].text, /One duplicate of this selection will also be removed from the list/);
  assert.equal(a.uids("Privat"), "a1 a2 b1");
});

test("Verteilerliste: Löschen aus dem Adressbuch nimmt Kontakt und Dublette auch aus der Liste, andere Mitglieder bleiben", async () => {
  const a = adressbuch({ Privat: { karten: [ANNA, ANNA2, BEN], listen: { Team: ["a1", "a2", "b1"] } } });
  a.waehle("a1");
  await a.loesche();
  assert.equal(a.uids("Privat"), "b1");
  assert.equal(a.uids("Privat/Team"), "b1");
});

// ---------- persönliches Adressbuch, Archiv, Import ----------

test("Persönliches Adressbuch: nie mit Inhalt von selbst ausgeblendet, neue Kontakte und Listen blenden es wieder ein", () => {
  const { context, prefs } = lade();
  const pab = { URI: "jsaddrbook://abook.sqlite", UID: "P", childCardCount: 0, childNodes: [] };
  const anderes = { URI: "jsaddrbook://x.sqlite", UID: "X" };
  context.MailServices = { ab: { directories: [pab, anderes], getDirectory: () => pab } };
  const stand = () => vm.runInContext("personalBookState", context)().hidden;
  assert.equal(stand(), true, "leer");
  pab.childCardCount = 1;
  assert.equal(stand(), false, "ein Kontakt");
  pab.childCardCount = 0;
  pab.childNodes = [{}];
  assert.equal(stand(), false, "eine Liste");
  Object.defineProperty(pab, "childCardCount", { configurable: true, get() { throw new Error("nicht lesbar"); } });
  assert.equal(stand(), false, "nicht lesbar");
  prefs.set(SHOW_PAB, false);
  context.MailServices.ab.directories = [pab];
  assert.equal(stand(), false, "einziges Buch");
  context.MailServices.ab.directories = [pab, anderes];
  assert.equal(stand(), true, "selbst ausgeblendet");
  const obs = {};
  context.Services.obs.addObserver = (o, t) => (obs[t] = o);
  vm.runInContext("watchPersonalBook", context)([]);
  obs["addrbook-contact-created"].observe(null, "addrbook-contact-created", "X");
  assert.equal(stand(), true, "Kontakt in einem anderen Buch");
  for (const t of ["addrbook-contact-created", "addrbook-list-created"]) {
    prefs.set(SHOW_PAB, false);
    obs[t].observe(null, t, "P");
    assert.equal(stand(), false, t);
  }
});

// Ein Lauf von „Konto lokal archivieren“ nur mit Kontakten; Ergebnis der Zeile
async function archiviere(quelle, ziel) {
  const { ArchiveAccount: A } = lade();
  A.extras = () => [{ kind: "contacts", source: { childCards: quelle }, URI: "ab:x", name: "Kontakte" }];
  A.targetBook = () => ({ get childCards() { return [...ziel]; }, get childCardCount() { return ziel.length; }, addCard: c => ziel.push(c) });
  const job = { stop: false, contacts: 0, events: 0, failed: [], results: [] };
  await A.runExtras({}, job, () => {});
  return job.results[0];
}

test("Archiv: zweiter Lauf lässt vorhandene Kontakte stehen und ergänzt nur neue; scheitert einer, kein „✓“", async () => {
  const ziel = [{ UID: "1", stand: "im Archiv bearbeitet" }];
  assert.equal((await archiviere([{ UID: "1", stand: "alt" }, { UID: "2" }], ziel)).ok, true);
  assert.deepEqual(j(ziel), [{ UID: "1", stand: "im Archiv bearbeitet" }, { UID: "2" }]);
  const voll = [];
  voll.push = () => { throw new Error("NS_ERROR_FILE_NO_DEVICE_SPACE"); };
  const r = await archiviere([{ UID: "1" }], voll);
  assert.deepEqual([r.ok, r.reason], [false, "copy-failed"]);
});

// „✓“ heißt im Abschluss: das Archiv übersteht das Entfernen des Kontos
test("Archiv: weicht ein vorhandener Kontakt vom Archiv ab, gibt es kein „✓“ und das Archiv bleibt unverändert", async () => {
  const karte = (...zeilen) => ({ UID: "1", toVCard: () => ["BEGIN:VCARD", "VERSION:4.0", ...zeilen, "END:VCARD"].join("\r\n") });
  const alt = karte("FN:Anna", "EMAIL:alt@x.invalid", "UID:1");
  const ziel = [alt];
  const r = await archiviere([karte("UID:1", "FN:Anna", "EMAIL:neu@x.invalid")], ziel);
  assert.deepEqual([r.ok, r.reason], [false, "changed"]);
  assert.ok(ziel.length == 1 && ziel[0] == alt);
  // gleicher Inhalt: andere Stelle der UID, neuer Zeitstempel und umbrochene Zeile zählen nicht
  const gleich = await archiviere([karte("UID:1", "REV:20270101T000000Z", "FN:An\r\n na", "EMAIL:alt@x.invalid")], ziel);
  assert.equal(gleich.ok, true);
  // andere bevorzugte Adresse (Reihenfolge) und nicht vergleichbare Karte: kein „✓“
  const zwei = [karte("EMAIL:a@x.invalid", "EMAIL:b@x.invalid")];
  assert.equal((await archiviere([karte("EMAIL:b@x.invalid", "EMAIL:a@x.invalid")], zwei)).reason, "changed");
  assert.equal((await archiviere([{ UID: "1", toVCard() { throw new Error("kaputt"); } }], ziel)).reason, "changed");
});

test("Archiv: Verteilerlisten werden nicht kopiert, das Adressbuch bekommt dann kein „✓“, die Kontakte sind da", async () => {
  const ziel = [];
  const r = await archiviere([{ UID: "1" }, { UID: "l", isMailList: true }], ziel);
  assert.deepEqual([r.ok, r.reason], [false, "lists"]);
  assert.deepEqual(j(ziel), [{ UID: "1" }]);
});

// Ein Lauf über mehrere Adressbücher des Kontos (Name → Karten) in dasselbe Archivbuch; Ergebnis der ganze Lauf.
// Wie Thunderbird (addCardInternal): die Karte steht schon im Verzeichnis im Speicher (ziel, childCards), wenn das
// Schreiben in die Datenbank scheitert; childCardCount zählt nur die Datenbank
async function archiviereBuecher(buecher, ziel, lehntAb = () => false) {
  const { ArchiveAccount: A, context } = lade();
  context.ChromeUtils.importESModule = () => ({ BANISHED_PROPERTIES: ["DisplayName"],
    VCardUtils: { vCardToAbCard: (text, UID) => person(UID, /^FN:(.*)$/m.exec(text)[1]) } });
  A.extras = () => Object.entries(buecher).map(([name, childCards]) => ({ kind: "contacts", source: { UID: name, childCards }, URI: `ab:${name}`, name }));
  ziel.nurImSpeicher ??= new Set();
  A.targetBook = () => ({ get childCards() { return [...ziel]; }, get childCardCount() { return ziel.length - ziel.nurImSpeicher.size; }, addCard(c) {
    ziel.push(c);
    if (lehntAb(c)) {
      ziel.nurImSpeicher.add(c);
      throw new Error("nicht speicherbar");
    }
  } });
  const job = { stop: false, contacts: 0, events: 0, failed: [], results: [] };
  await A.runExtras({}, job, () => {});
  return { kopiert: job.contacts, zeilen: j(job.results.map(r => [r.ok, r.reason])) };
}
const person = (UID, name, rev = "1", extra = {}) => ({ UID, name, ...extra,
  toVCard: () => `BEGIN:VCARD\r\nUID:${UID}\r\nREV:${rev}\r\nFN:${name}\r\nEND:VCARD\r\n`,
  get properties() { return Object.entries({ DisplayName: name, ...extra }).map(([n, value]) => ({ name: n, value })); },
  setProperty(n, value) {
    if (n == "DisplayName") { // wie Thunderbird: steht in properties, lässt sich aber nicht setzen
      throw new Error(`Unable to set ${n} as a property, use vCardProperties`);
    }
    this[n] = value;
  } });

test("Archiv: ein nicht speicherbarer Kontakt hält die Kontakte danach nicht auf, der Grund bleibt „copy-failed“", async () => {
  const ziel = [];
  const r = await archiviereBuecher({ Privat: [person("a", "Anna"), person("b", "Bernd"), person("c", "Carla")] }, ziel, c => c.UID == "b");
  assert.deepEqual(r, { kopiert: 2, zeilen: [[false, "copy-failed"]] });
  assert.deepEqual(ziel.filter(c => !ziel.nurImSpeicher.has(c)).map(c => c.UID), ["a", "c"]);
});

test("Archiv: ein nicht gespeicherter Kontakt steht nur im Speicher – auch ein zweiter Lauf gibt kein „✓“, erst nach einem Neustart kommt er nach", async () => {
  const ziel = [];
  const buecher = { Privat: [person("a", "Anna"), person("b", "Bernd")], Leer: [] };
  await archiviereBuecher(buecher, ziel, c => c.UID == "b");
  assert.deepEqual((await archiviereBuecher(buecher, ziel)).zeilen, [[false, "copy-failed"], [true, null]]);
  // Neustart: das Verzeichnis wird neu aus der Datenbank gelesen
  const neu = ziel.filter(c => !ziel.nurImSpeicher.has(c));
  assert.deepEqual(await archiviereBuecher(buecher, neu), { kopiert: 1, zeilen: [[true, null], [true, null]] });
  assert.deepEqual(neu.map(c => c.UID), ["a", "b"]);
});

// UIDs sind in CardDAV nur innerhalb eines Adressbuchs eindeutig
test("Archiv: gleiche UID in zwei Adressbüchern mit verschiedenem Inhalt – beide kommen ins Archiv, ein zweiter Lauf kopiert nichts", async () => {
  const ziel = [];
  const buecher = (firma = "Bernd") => ({ Privat: [person("a", "Anna")], Firma: [person("a", firma, "1", { PhotoName: "b.png", _etag: "7" })] });
  assert.deepEqual(await archiviereBuecher(buecher(), ziel), { kopiert: 2, zeilen: [[true, null], [true, null]] });
  assert.deepEqual(ziel.map(c => [c.UID, c.name, c.PhotoName, c._etag]), [["a", "Anna", undefined, undefined], ["a-Firma", "Bernd", "b.png", undefined]]);
  assert.deepEqual(await archiviereBuecher(buecher(), ziel), { kopiert: 0, zeilen: [[true, null], [true, null]] });
  // seither geändert: nur dieses Buch verliert das „✓“, mit dem Grund „changed“
  assert.deepEqual(await archiviereBuecher(buecher("Bernd Neu"), ziel), { kopiert: 0, zeilen: [[true, null], [false, "changed"]] });
  assert.equal(ziel.length, 2);
});

test("Archiv: fehlt der zweite Kontakt gleicher UID aus einem früheren Lauf, kommt er nach; wird er abgelehnt, kein „✓“", async () => {
  const buecher = { Privat: [person("a", "Anna")], Firma: [person("a", "Bernd")] };
  const ziel = [person("a", "Anna")];
  assert.deepEqual(await archiviereBuecher(buecher, ziel), { kopiert: 1, zeilen: [[true, null], [true, null]] });
  assert.deepEqual(ziel.map(c => c.name), ["Anna", "Bernd"]);
  assert.deepEqual((await archiviereBuecher(buecher, [person("a", "Anna")], () => true)).zeilen, [[true, null], [false, "copy-failed"]]);
});

test("Archiv: derselbe Kontakt in zwei Adressbüchern (nur der Zeitstempel verschieden) kommt einmal ins Archiv", async () => {
  const ziel = [];
  const r = await archiviereBuecher({ Privat: [person("a", "Anna")], Firma: [person("a", "Anna", "2")] }, ziel);
  assert.deepEqual(r, { kopiert: 1, zeilen: [[true, null], [true, null]] });
  assert.equal(ziel.length, 1);
});

test("Archiv: liegt unter der UID der Kontakt des anderen Buchs (früher andere Reihenfolge), kein „✓“ für das erste; der vorhandene bleibt", async () => {
  const ziel = [person("a", "Bernd")];
  const r = await archiviereBuecher({ Privat: [person("a", "Anna")], Firma: [person("a", "Bernd")] }, ziel);
  assert.deepEqual(r.zeilen[0], [false, "changed"]);
  assert.equal(ziel[0].name, "Bernd");
});

test("PST: zweiter Import überschreibt bearbeitete Kontakte nicht, ein Fehler hält die übrigen nicht auf", async () => {
  const { PstImport: P, context } = lade();
  const book = { dirName: "Alt", dirType: 1, cards: [{ UID: "1", stand: "bearbeitet" }], get childCards() { return [...this.cards]; },
    addCard(c) {
      if (c.UID == "2") {
        throw new Error("nicht speicherbar");
      }
      this.cards.push(c);
    } };
  context.Ci.nsIAbManager.JS_DIRECTORY_TYPE = 1;
  context.MailServices = { ab: { directories: [book] } };
  context.ChromeUtils.importESModule = () => ({ VCardUtils: { vCardToAbCard: t => ({ UID: /UID:(.*)/.exec(t)[1].trim() }) } });
  P.pause = async () => {};
  const job = { stop: false, contacts: { added: 0, skipped: 0, failed: 0 } };
  const c = uid => ({ uid, name: "Anna", emails: [] });
  await P.runContacts(job, { name: "Alt", contacts: [{ items: [c("1"), c("2"), c("3"), { error: true }] }] });
  assert.deepEqual(j(book.cards), [{ UID: "1", stand: "bearbeitet" }, { UID: "3" }]);
  assert.deepEqual(j(job.contacts), { added: 1, skipped: 1, failed: 2 });
});
