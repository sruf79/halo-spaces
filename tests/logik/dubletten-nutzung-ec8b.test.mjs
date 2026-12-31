// Adressbuch: gemeinsame Doppelten-Erkennung an- und abmelden, Namensvettern, Treffer außerhalb der Bücher, und das
// Aufräumen nach dem Deinstallieren (extension/api/adressbuch.js), nur mit erfundenen Daten
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const card = (dir, uid, name, mail) => ({ directoryUID: dir, UID: uid, displayName: name, generateName: () => name, primaryEmail: mail,
  emailAddresses: [mail], getProperty: () => "" });

function mitBuch(karten) {
  const h = lade();
  let gelesen = 0;
  h.context.MailServices = { ab: { directories: [{ get childCards() { gelesen++; return karten; } }] } };
  return { h, C: h.ContactDups, gelesen: () => gelesen };
}

test("Dubletten: Treffer außerhalb der Bücher (Verzeichnisdienst) zählen zur selben Person, Verteilerlisten haben keine Gruppe", () => {
  const anna = card("A", "1", "Anna", "anna@example.invalid");
  const andere = card("A", "2", "Anna", "andere@example.invalid");
  const { C } = mitBuch([anna, andere]);
  const fern = card("ldap", "9", "Anna", "ANNA@example.invalid");
  const [a, b, f, liste] = C.groupsOf([anna, andere, fern, { isMailList: true }]);
  assert.equal(a, f);
  assert.notEqual(a, b);
  assert.equal(liste, null);
  assert.equal(C.namesakes(fern), 2);
  assert.equal(C.namesakes(card("ldap", "8", "Niemand", "n@example.invalid")), 0);
});

test("Dubletten: angemeldet wird nur beim ersten Nutzer, abgemeldet erst beim letzten, dann wird neu eingelesen", () => {
  const { h, C, gelesen } = mitBuch([card("A", "1", "Anna", "anna@example.invalid")]);
  const an = [], ab = [];
  h.context.Services.obs.addObserver = (o, t) => an.push(t);
  h.context.Services.obs.removeObserver = (o, t) => ab.push(t);
  const fenster = () => {
    const hoerer = new Set();
    return { addEventListener: (t, f) => hoerer.add(f), removeEventListener: (t, f) => hoerer.delete(f), hoerer };
  };
  const eins = fenster(), zwei = fenster();
  const frei1 = C.use(eins, () => {});
  const frei2 = C.use(zwei, () => 0);
  assert.equal(an.length, C.TOPICS.length);
  C.count();
  frei1();
  frei1();
  assert.equal(ab.length, 0);
  assert.equal(eins.hoerer.size, 0);
  frei2();
  assert.equal(ab.length, C.TOPICS.length);
  C.count();
  assert.equal(gelesen(), 2);
});

test("Dubletten: Änderungen werden gesammelt gemeldet, nur das Namensformat liest neu ein", () => {
  const { h, C, gelesen } = mitBuch([card("A", "1", "Anna", "anna@example.invalid")]);
  const zeitgeber = [];
  h.context.setTimeout = f => zeitgeber.push(f);
  h.context.clearTimeout = () => {};
  let meldungen = 0;
  const kaputt = () => {
    throw new Error("Zuhörer");
  };
  const fenster = { addEventListener() {}, removeEventListener() {} };
  const f1 = C.use(fenster, kaputt), f2 = C.use(fenster, () => meldungen++);
  C.count();
  C.observe(null, "nsPref:changed", "extensions.mailcards.hideDuplicateContacts");
  C.count();
  assert.equal(gelesen(), 1);
  C.observe(null, "nsPref:changed", "mail.addr_book.lastnamefirst");
  C.count();
  assert.equal(gelesen(), 2);
  assert.equal(zeitgeber.length, 1);
  zeitgeber.pop()();
  assert.equal(meldungen, 1);
  f1();
  f2();
});

test("Deinstallieren: nur die selbst gesetzten Thunderbird-Werte gehen zurück, eigene bleiben", () => {
  const prefs = {
    "extensions.mailcards.rowcountApplied": true, "mail.threadpane.cardsview.rowcount": 3,
    "extensions.mailcards.searchApplied": true, "gloda.show_as_list_by_default": true,
  };
  const h = lade({ prefs });
  const s = h.context.Services.prefs;
  s.PREF_INT = 64;
  s.PREF_BOOL = 128;
  s.getPrefType = k => (typeof h.prefs.get(k) == "number" ? 64 : typeof h.prefs.get(k) == "boolean" ? 128 : 0);
  s.getBranch = prefix => ({ deleteBranch: () => [...h.prefs.keys()].filter(k => k.startsWith(prefix)).forEach(k => h.prefs.delete(k)) });
  h.context.ChromeUtils.importESModule = () => { throw new Error("nicht da"); };
  assert.equal(h.cleanupAfterUninstall().length, 0);
  assert.equal(h.prefs.get("mail.threadpane.cardsview.rowcount"), 3);
  assert.equal(h.prefs.has("gloda.show_as_list_by_default"), false);
  assert.equal([...h.prefs.keys()].some(k => k.startsWith("extensions.mailcards.")), false);
});

test("Telefonnummern zum Vergleich: unter 3 Ziffern keine, bis 8 ganz, darüber die letzten 8", () => {
  const { context } = lade();
  assert.equal(context.phoneKey("12"), "");
  assert.equal(context.phoneKey("123"), "123");
  assert.equal(context.phoneKey("1234 5678"), "12345678");
  assert.equal(context.phoneKey("+43 660 1234567"), "01234567");
});
