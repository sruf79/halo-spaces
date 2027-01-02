// Adressbuch ohne Thunderbird: Name und Sichtbarkeit des persönlichen Adressbuchs, gesammelte Adressen, Angaben einer
// Karte für die Doppelten, doppelte Empfänger-Vorschläge und der Text für die Empfängerzeile
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const PAB = "jsaddrbook://abook.sqlite";
const NAME = "ldap_2.servers.pab.description";
const GESAMMELT = "ldap_2.servers.history";
const UMBENANNT = "extensions.mailcards.pabRenamed";
const UMBENANNT_IN = "extensions.mailcards.pabRenamedTo";
const ZEIGEN = "extensions.mailcards.showPersonalAddressBook";
const OHNE_GESAMMELTE = "extensions.mailcards.hideCollectedAddresses";
const gleich = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

// Umgebung mit diesen Adressbüchern
function mit(buecher, { prefs = {}, locale = "en-US", tbName = "Personal Address Book" } = {}) {
  const x = lade({ prefs, locale });
  const MailServices = { ab: {
    directories: buecher,
    getDirectory: uri => buecher.find(b => b.URI == uri) || null,
  } };
  x.context.MailServices = MailServices;
  x.context.ChromeUtils.importESModule = () => ({ MailServices });
  x.context.Services.strings.createBundle = () => ({ GetStringFromName: () => tbName });
  return { ...x, f: x.context };
}
// dirName schreibt wie Thunderbird in die Einstellung
const persoenlich = (mehr = {}) => Object.assign({ URI: PAB, UID: "pab", dirPrefId: "ldap_2.servers.pab", childCardCount: 0, childNodes: [] }, mehr);
const konto = { URI: "jscarddav://a", UID: "a", dirPrefId: "ldap_2.servers.a" };
const gesammelt = { URI: "jsaddrbook://history.sqlite", UID: "h", dirPrefId: GESAMMELT };

test("Persönliches Adressbuch: heißt einmalig „Contacts“ bzw. „Kontakte“, solange es Thunderbirds Namen trägt", () => {
  for (const [locale, soll] of [["en-US", "Contacts"], ["de-DE", "Kontakte"]]) {
    const buch = persoenlich({ dirName: "Personal Address Book" });
    const x = mit([buch], { locale });
    x.f.renamePersonalBookOnce();
    assert.equal(buch.dirName, soll);
    assert.equal(x.prefs.get(UMBENANNT_IN), soll);
    assert.equal(x.prefs.get(UMBENANNT), true);
    buch.dirName = "Personal Address Book";
    x.f.renamePersonalBookOnce();
    assert.equal(buch.dirName, "Personal Address Book", "nur einmal");
  }
});

test("Persönliches Adressbuch: ein selbst gewählter Name bleibt, auch beim Zurückstellen", () => {
  const buch = persoenlich({ dirName: "Familie" });
  const x = mit([buch], { prefs: { [NAME]: "Familie" } });
  x.f.renamePersonalBookOnce();
  assert.equal(buch.dirName, "Familie");
  assert.equal(x.prefs.has(UMBENANNT_IN), false);
  assert.equal(x.prefs.get(UMBENANNT), true);
  x.f.restorePersonalBookName();
  assert.equal(x.prefs.get(NAME), "Familie");
  assert.equal(x.prefs.has(UMBENANNT), false);
});

test("Persönliches Adressbuch: ohne das Buch wird nichts gemerkt, der nächste Start versucht es wieder", () => {
  const x = mit([konto]);
  x.f.renamePersonalBookOnce();
  assert.equal(x.prefs.has(UMBENANNT), false);
});

test("Persönliches Adressbuch: Abschalten nimmt den Namen von halo.spaces zurück, einen späteren eigenen nicht", () => {
  for (const [jetzt, bleibt] of [["Contacts", false], ["Privat", true]]) {
    const x = mit([], { prefs: { [NAME]: jetzt, [UMBENANNT_IN]: "Contacts", [UMBENANNT]: true } });
    x.f.restorePersonalBookName();
    assert.equal(x.prefs.has(NAME), bleibt, jetzt);
    assert.equal(x.prefs.has(UMBENANNT_IN), false);
    assert.equal(x.prefs.has(UMBENANNT), false);
  }
});

test("Persönliches Adressbuch: leer ausgeblendet, mit Kontakten oder Listen sichtbar, die eigene Wahl geht vor", () => {
  const stand = (buch, prefs) => {
    const { canHide, hidden, uid } = mit([persoenlich(buch), konto], { prefs }).f.personalBookState();
    return { canHide, hidden, uid };
  };
  gleich(stand({}), { canHide: true, hidden: true, uid: "pab" });
  gleich(stand({ childCardCount: 1 }), { canHide: true, hidden: false, uid: "pab" });
  gleich(stand({ childNodes: [{}] }), { canHide: true, hidden: false, uid: "pab" });
  gleich(stand({}, { [ZEIGEN]: true }), { canHide: true, hidden: false, uid: "pab" });
  gleich(stand({ childCardCount: 9 }, { [ZEIGEN]: false }), { canHide: true, hidden: true, uid: "pab" });
});

test("Persönliches Adressbuch: nie ausgeblendet, wenn kein anderes Buch zu sehen ist; ausgeblendete gesammelte zählen nicht", () => {
  const stand = (buecher, prefs) => {
    const { canHide, hidden } = mit(buecher, { prefs }).f.personalBookState();
    return [canHide, hidden];
  };
  gleich(stand([persoenlich()], { [ZEIGEN]: false }), [false, false]);
  gleich(stand([persoenlich(), gesammelt]), [false, false]);
  gleich(stand([persoenlich(), gesammelt], { [OHNE_GESAMMELTE]: false }), [true, true]);
  gleich(stand([konto]), [false, false]);
});

test("Persönliches Adressbuch: nicht lesbarer Inhalt blendet es nicht aus, nicht lesbare Bücher ergeben „keins“", () => {
  const buch = persoenlich();
  Object.defineProperty(buch, "childCardCount", { get() { throw new Error("NS_ERROR"); } });
  assert.equal(mit([buch, konto]).f.personalBookState().hidden, false);
  const x = mit([]);
  Object.defineProperty(x.context.MailServices.ab, "directories", { get() { throw new Error("NS_ERROR"); } });
  gleich(x.f.personalBookState(), { pab: null, uid: null, canHide: false, hidden: false });
});

test("Persönliches Adressbuch: neuer Kontakt darin blendet es dauerhaft ein, in einem anderen Buch nicht; Abmelden räumt auf", () => {
  const x = mit([persoenlich(), konto]);
  const an = [], ab = [], zurueck = [];
  x.context.Services.obs.addObserver = (o, t) => an.push([o, t]);
  x.context.Services.obs.removeObserver = (o, t) => ab.push([o, t]);
  x.f.watchPersonalBook(zurueck);
  gleich(an.map(a => a[1]), ["addrbook-contact-created", "addrbook-list-created"]);
  const [beobachter] = an[0];
  beobachter.observe(null, "addrbook-contact-created", "a");
  beobachter.observe(null, "addrbook-contact-created", null);
  assert.equal(x.prefs.has(ZEIGEN), false);
  beobachter.observe(null, "addrbook-contact-created", "pab");
  assert.equal(x.prefs.get(ZEIGEN), true);
  zurueck.forEach(fn => fn());
  assert.deepEqual(ab, an);
});

test("Gesammelte Adressen: nur ihre Zeile ist markiert, ohne lesbare Bücher keine", () => {
  const zeile = uid => ({ dataset: { uid }, merkmale: {}, toggleAttribute(n, an) { this.merkmale[n] = an; } });
  const lauf = (x, prefs) => {
    const zeilen = ["pab", "h", undefined].map(zeile), wurzel = zeile();
    const aus = x.f.markCollectedRows({ documentElement: wurzel }, { querySelectorAll: () => zeilen });
    return [aus, wurzel.merkmale["mc-hide-collected"], ...zeilen.map(z => z.merkmale["data-mc-collected"])];
  };
  gleich(lauf(mit([persoenlich(), gesammelt])), [true, true, false, true, false]);
  gleich(lauf(mit([persoenlich(), gesammelt], { prefs: { [OHNE_GESAMMELTE]: false } })), [false, false, false, true, false]);
  gleich(lauf(mit([persoenlich()])), [true, true, false, false, false]);
  const x = mit([gesammelt]);
  x.context.ChromeUtils.importESModule = () => { throw new Error("NS_ERROR"); };
  assert.equal(x.f.collectedBook(), null);
  gleich(lauf(x), [true, true, false, false, false]);
});

// Karte wie in Thunderbird: vCard-Werte (vc) oder alte Felder (felder)
const karte = ({ vc = null, felder = {}, bday = null, ...rest } = {}) => ({
  directoryUID: "a", UID: "1", getProperty: (k, vorgabe) => felder[k] ?? vorgabe,
  vCardProperties: vc && { getAllValues: n => vc[n] || [], getFirstEntry: n => (n == "bday" ? bday : null) },
  generateName: () => "", ...rest,
});
const eintrag = (k, fertig = karte(k)) => {
  const { name, emails, phones, org, bday, addresses } = lade().ContactDups.entry(fertig);
  return { name, emails, phones, org, bday, addresses };
};

test("Doppelte: Angaben aus der vCard (Nummer ohne „tel:“, Firma ohne Abteilung, Geburtstag ohne Jahr, Anschrift mehrzeilig)", () => {
  gleich(eintrag({
    generateName: () => "  Anna   BERG ", emailAddresses: ["Anna@B.at", "anna@b.at"], primaryEmail: "x@b.at",
    vc: { tel: ["tel:+43 660 1234567", "0660 1234567", "12"], org: [["Firma  GmbH", "Abteilung"]],
      adr: [["", "", ["Gasse 1", "Top 2"], "Wien", "", "1010", ""], ["", "", "", "", "", "", ""]] },
    bday: { value: "1604-05-01", params: { "x-apple-omit-year": "1604" } },
  }), {
    name: "anna berg", emails: ["anna@b.at", "x@b.at"], phones: ["01234567", "12"], org: "firma gmbh", bday: "--|0501",
    addresses: [["", "", "gasse 1 top 2", "wien", "", "1010", ""]],
  });
});

test("Doppelte: ohne vCard zählen die alten Felder, der Name kommt notfalls aus Anzeigename oder Vor- und Nachname", () => {
  const felder = { HomePhone: "01 234 56 78", FaxNumber: "01/2345678", Company: "Firma", BirthYear: "980", BirthMonth: "5", BirthDay: "1", WorkCity: "Wien" };
  gleich(eintrag({ felder, displayName: "Anna B" }),
    { name: "anna b", emails: [], phones: ["12345678"], org: "firma", bday: "--|0501", addresses: [["", "", "wien", "", "", ""]] });
  assert.equal(eintrag({ felder: { BirthYear: "1980", BirthMonth: "12", BirthDay: "24" } }).bday, "1980|1224");
  assert.equal(eintrag({ felder: { BirthMonth: "12", BirthDay: "24" } }).bday, "--|1224");
  assert.equal(eintrag({ felder: { BirthYear: "1980", BirthMonth: "12" } }).bday, "", "ohne Tag kein Geburtstag");
  assert.equal(eintrag({ firstName: "Anna", lastName: "Berg" }).name, "anna berg");
  assert.equal(eintrag({ generateName: () => { throw new Error("NS_ERROR"); }, displayName: "Anna" }).name, "anna");
});

test("Doppelte: nicht lesbare Felder ergeben leere Angaben statt eines Fehlers", () => {
  const wirft = () => { throw new Error("NS_ERROR"); };
  const k = karte({ displayName: "Anna", getProperty: wirft, vCardProperties: { getAllValues: wirft, getFirstEntry: wirft } });
  Object.defineProperty(k, "emailAddresses", { get: wirft });
  gleich(eintrag(null, k), { name: "anna", emails: [], phones: [], org: "", bday: "", addresses: [] });
});

// _addToResult wie in Thunderbird: merkt Vorschläge unter „Name <adresse>“
function vorschlaege() {
  const x = lade();
  const proto = { _addToResult(_c, _d, card, email, _p, result) {
    result._collectedValues.set(`${card.displayName} <${email}>`, { card, emailToUse: email });
    return "übernommen";
  } };
  x.context.ChromeUtils.importESModule = () => ({ AbAutoCompleteSearch: { prototype: proto } });
  const original = proto._addToResult;
  const zurueck = x.context.patchAddressDuplicates();
  const zeige = karten => {
    const result = { _collectedValues: new Map() };
    karten.forEach(([displayName, email, isMailList = false]) => proto._addToResult("", null, { displayName, isMailList }, email, true, result));
    return [...result._collectedValues.keys()];
  };
  return { x, proto, original, zurueck, zeige };
}

test("Empfänger-Vorschläge: die Zeile ohne Namen fällt weg, gleich welche zuerst kommt; verschiedene Namen und Listen bleiben", () => {
  const { zeige } = vorschlaege();
  gleich(zeige([["", "a@b.at"], ["Anna", "A@B.at"]]), ["Anna <A@B.at>"]);
  gleich(zeige([["Anna", "a@b.at"], [" ", "A@b.at"]]), ["Anna <a@b.at>"]);
  gleich(zeige([["Anna", "a@b.at"], ["Büro", "a@b.at"]]), ["Anna <a@b.at>", "Büro <a@b.at>"]);
  gleich(zeige([["", "a@b.at"], ["Anna", "c@b.at"]]), [" <a@b.at>", "Anna <c@b.at>"]);
  gleich(zeige([["Team", "a@b.at", true], ["", "a@b.at"]]), ["Team <a@b.at>", " <a@b.at>"]);
});

test("Empfänger-Vorschläge: nur einmal eingehängt, Zurückstellen gibt Thunderbirds Funktion zurück, ohne Modul passiert nichts", () => {
  const { x, proto, original, zurueck } = vorschlaege();
  const unsere = proto._addToResult;
  assert.notEqual(unsere, original);
  x.context.patchAddressDuplicates()();
  assert.equal(proto._addToResult, unsere, "zweites Einhängen ändert nichts");
  zurueck();
  assert.equal(proto._addToResult, original);
  x.context.ChromeUtils.importESModule = () => { throw new Error("fehlt"); };
  assert.doesNotThrow(() => x.context.patchAddressDuplicates()());
});

test("Kontaktauswahl: „Name <Adresse>“ nur, wenn Thunderbird daraus wieder genau diese eine Adresse liest, sonst die Adresse allein", () => {
  const f = lade().context.contactPickerAddress;
  const e = { name: "Anna Berg", email: "a@b.at" };
  const eine = [{ email: "a@b.at", toString: () => "Anna Berg <a@b.at>" }];
  const parser = (gezeigt, gelesen) => ({ makeMimeAddress: (n, a) => `${n} <${a}>`, makeFromDisplayAddress: () => gezeigt, parseDecodedHeader: () => gelesen });
  const zwei = [{ email: "alt@firma.at" }, { email: "a@b.at" }];
  assert.equal(f(e, parser(eine, eine)), "Anna Berg <a@b.at>");
  const durchgereicht = { ...parser(eine, eine), makeFromDisplayAddress: full => [{ email: e.email, toString: () => full }],
    parseDecodedHeader: full => (full == "Anna Berg <a@b.at>" ? eine : zwei) };
  assert.equal(f(e, durchgereicht), "Anna Berg <a@b.at>", "gelesen wird der zusammengesetzte Text");
  assert.equal(f(e, parser(zwei, eine)), "a@b.at", "beim Einsetzen zwei Empfänger");
  assert.equal(f(e, parser(eine, zwei)), "a@b.at", "beim Senden zwei Empfänger");
  assert.equal(f(e, parser([{ email: "x@b.at" }], eine)), "a@b.at", "andere Adresse");
  assert.equal(f(e, { makeMimeAddress() { throw new Error("unlesbar"); } }), "a@b.at");
  // ohne eigenen Namen wird gar nicht erst gelesen
  assert.equal(f({ name: "", email: "a@b.at" }, null), "a@b.at");
  assert.equal(f({ name: "a@b.at", email: "a@b.at" }, null), "a@b.at");
});
