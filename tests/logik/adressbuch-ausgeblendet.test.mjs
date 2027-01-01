// Adressbuch: gesammelte Adressen und leeres persönliches Adressbuch in der Seitenleiste ausblenden (hookCollectedAddresses,
// hookPersonalBook, extension/api/adressbuch.js): ein ausgeblendetes Buch ist nie das gewählte (neue Kontakte und Löschen
// gingen sonst in ein unsichtbares Buch), die Menüpunkte und das Abmelden stimmen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el, dokument } from "./dom-attrappe.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const PAB = vm.runInContext("PAB_URI", lade().context);
const ZEIGE_PAB = "extensions.mailcards.showPersonalAddressBook", VERSTECKE = "extensions.mailcards.hideCollectedAddresses";

function seite({ prefs = {}, pabKarten = 0, konto = true } = {}) {
  const h = lade({ prefs });
  const { context } = h;
  const beobachter = new Map(), waechter = [];
  const P = context.Services.prefs;
  P.addObserver = (k, f) => beobachter.set(f, [...(beobachter.get(f) || []), k]);
  P.removeObserver = (k, f) => {
    const rest = (beobachter.get(f) || []).filter(x => x != k);
    rest.length ? beobachter.set(f, rest) : beobachter.delete(f);
  };
  for (const name of ["setBoolPref", "clearUserPref"]) {
    const alt = P[name];
    P[name] = (k, v) => {
      alt(k, v);
      [...beobachter].filter(([, ks]) => ks.includes(k)).forEach(([f]) => f());
    };
  }
  const buecher = [{ URI: PAB, UID: "pab", dirPrefId: "ldap_2.servers.pab", dirName: "Persönlich", childCardCount: pabKarten, childNodes: [] },
    { URI: "jsaddrbook://history", UID: "ges", dirPrefId: "ldap_2.servers.history", dirName: "Gesammelt" },
    ...(konto ? [{ URI: "jscarddav://k", UID: "konto", dirPrefId: "ldap_2.servers.k", dirName: "Konto" }] : [])];
  const MailServices = vm.runInContext("MailServices", context);
  MailServices.ab = { directories: buecher };
  context.ChromeUtils.importESModule = () => ({ MailServices });
  const zeile = (uid, oben = null) => {
    const li = el("li", { dataset: { uid } });
    li.closest = sel => [li, oben].find(x => x && sel == "li[data-mc-pab-hidden]" && x.hasAttribute("data-mc-pab-hidden")) || null;
    return li;
  };
  const zeilen = ["alle", "pab", "ges", "konto"].map(u => zeile(u));
  const books = el("ul", { selectedRow: null, selectedIndex: 3 });
  books.sel[":scope > li"] = zeilen;
  books.querySelectorAll = sel => (sel == ":scope > li" ? zeilen : zeilen.filter(z => z.hasAttribute("data-mc-pab-hidden")));
  const ids = { sortContext: el("menupopup") };
  const doc = dokument(ids);
  const finde = id => ids.sortContext.children.find(x => x.id == id) || null;
  doc.getElementById = id => ids[id] || finde(id);
  const cw = Object.assign(el("window"), { document: doc, booksList: books, MutationObserver: class {
    constructor(f) { waechter.push(this); this.f = f; }
    observe() { this.an = true; }
    disconnect() { this.an = false; }
  } });
  const restorers = [];
  return { h, cw, books, doc, zeilen, beobachter, waechter, restorers, zeile, finde, kinder: (u, oben) => zeile(u, oben),
    hook: name => vm.runInContext(name, context)(cw, restorers) };
}
const verborgen = s => s.zeilen.filter(z => z.hasAttribute("data-mc-pab-hidden") || z.hasAttribute("data-mc-collected")).map(z => z.dataset.uid);

test("Gesammelte Adressen: war das Buch gewählt, springt die Wahl auf „Alle“, sonst bleibt sie", () => {
  const s = seite();
  s.books.selectedRow = s.zeilen[2];
  s.hook("hookCollectedAddresses");
  assert.deepEqual(verborgen(s), ["ges"]);
  assert.equal(s.doc.documentElement.hasAttribute("mc-hide-collected"), true);
  assert.equal(s.books.selectedIndex, 0);
  const t = seite();
  t.books.selectedRow = t.zeilen[3];
  t.hook("hookCollectedAddresses");
  assert.equal(t.books.selectedIndex, 3);
});

test("Gesammelte Adressen: eingeblendet bleibt die Wahl; der Menüpunkt schaltet und speichert nur die Abweichung", () => {
  const s = seite({ prefs: { [VERSTECKE]: false } });
  s.books.selectedRow = s.zeilen[2];
  s.hook("hookCollectedAddresses");
  assert.equal(s.books.selectedIndex, 3);
  const punkt = s.finde("mcShowCollected");
  assert.equal(punkt.hasAttribute("checked"), true);
  punkt.removeAttribute("checked"); // Thunderbird nimmt das Häkchen vor dem Befehl weg
  punkt.fire("command");
  assert.equal(s.h.prefs.has(VERSTECKE), false);
  assert.equal(s.books.selectedIndex, 0);
  punkt.setAttribute("checked", "");
  punkt.fire("command");
  assert.equal(s.h.prefs.get(VERSTECKE), false);
  assert.equal(s.doc.documentElement.hasAttribute("mc-hide-collected"), false);
});

// Verteilerliste im gesammelten Buch gewählt: nur die Zeile des Buchs wird geprüft (hookPersonalBook prüft auch die
// Listen darin), die Wahl bleibt auf der unsichtbaren Liste
bekannterFehler("Gesammelte Adressen: auch eine gewählte Verteilerliste in diesem Buch wechselt auf „Alle“", () => {
  const s = seite();
  const liste = s.kinder("liste", s.zeilen[2]);
  liste.closest = sel => (/data-mc-collected/.test(sel) && s.zeilen[2].hasAttribute("data-mc-collected") ? s.zeilen[2] : null);
  s.books.selectedRow = liste;
  s.hook("hookCollectedAddresses");
  assert.equal(s.books.selectedIndex, 0);
});

test("Persönliches Adressbuch: leer und neben einem Konto ausgeblendet, samt Wahl einer Liste darin", () => {
  for (const wahl of [s => s.zeilen[1], s => s.kinder("liste", s.zeilen[1])]) {
    const s = seite();
    s.books.selectedRow = wahl(s);
    s.hook("hookPersonalBook");
    assert.deepEqual(verborgen(s), ["pab"]);
    assert.equal(s.books.selectedIndex, 0);
  }
});

test("Persönliches Adressbuch: mit Kontakten oder als einziges sichtbares Buch nie ausgeblendet", () => {
  for (const [opts, sperrbar] of [[{ pabKarten: 1 }, false], [{ konto: false }, true], [{ konto: false, prefs: { [ZEIGE_PAB]: false } }, true]]) {
    const s = seite(opts);
    s.books.selectedRow = s.zeilen[1];
    s.hook("hookPersonalBook");
    assert.deepEqual(verborgen(s), []);
    assert.equal(s.books.selectedIndex, 3);
    // als einziges lässt es sich im Menü auch nicht ausblenden
    assert.equal(s.finde("mcShowPersonalBook").hasAttribute("disabled"), sperrbar);
  }
});

test("Persönliches Adressbuch: Menüpunkt blendet sofort ein und aus", () => {
  const s = seite();
  s.hook("hookPersonalBook");
  const punkt = s.finde("mcShowPersonalBook");
  assert.equal(punkt.hasAttribute("checked"), false);
  punkt.setAttribute("checked", "");
  punkt.fire("command");
  assert.deepEqual(verborgen(s), []);
  assert.equal(punkt.hasAttribute("checked"), true);
  punkt.removeAttribute("checked");
  punkt.fire("command");
  assert.deepEqual(verborgen(s), ["pab"]);
});

test("Ausgeblendete Adressbücher: Abschalten und Schließen des Tabs melden alle Beobachter ab", () => {
  for (const weg of [s => s.restorers.forEach(f => f()), s => s.cw.fire("unload")]) {
    const s = seite();
    s.hook("hookPersonalBook");
    s.hook("hookCollectedAddresses");
    assert.equal(s.beobachter.size, 2);
    weg(s);
    assert.equal(s.beobachter.size, 0);
    assert.equal(s.waechter.some(w => w.an), false);
  }
  const s = seite();
  s.hook("hookPersonalBook");
  s.hook("hookCollectedAddresses");
  s.restorers.forEach(f => f());
  assert.equal(s.doc.getElementById("sortContext").children.length, 0);
  assert.equal(s.zeilen[1].hasAttribute("data-mc-pab-hidden"), false);
});
