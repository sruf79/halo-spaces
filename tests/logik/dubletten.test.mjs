// Adressbuch: Regel für doppelte Kontakte (Zusammenführen und Mitlöschen)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const j = x => JSON.parse(JSON.stringify(x));
const k = (name, email = "", ...tel) => ({ name, emails: [].concat(email || []), phones: tel });
const nur = (name, facts = {}) => ({ name, emails: [], phones: [], ...facts });
// alle Reihenfolgen einer (kurzen) Liste
const folgen = list => list.length < 2 ? [list] : list.flatMap((x, i) => folgen(list.toSpliced(i, 1)).map(r => [x, ...r]));
// Gruppen in jeder Reihenfolge gleich; Ergebnis als Namen der Einträge (id) je Gruppe
const gruppen = (contactClusters, entries) => {
  const named = entries.map((e, i) => ({ ...e, id: "ABCDEFGH"[i] }));
  const all = new Set(folgen(named).map(l => j(contactClusters(l)).map(g => g.map(i => l[i].id).sort().join("")).sort().join(" ")));
  assert.equal(all.size, 1, `hängt von der Reihenfolge ab: ${[...all].join(" | ")}`);
  return [...all][0];
};

test("Dubletten: Telefonnummern nur nach Ziffern, mit und ohne Landesvorwahl gleich, kurze nur ganz gleich", () => {
  const { phoneKey } = lade();
  assert.equal(phoneKey("+43 660 1234567"), phoneKey("0660 / 123 45 67"));
  assert.equal(phoneKey("0043 660 1234567"), phoneKey("0660-1234567"));
  assert.notEqual(phoneKey("+43 660 1234567"), phoneKey("+43 660 7654321"));
  assert.equal(phoneKey("12"), "");
  assert.equal(phoneKey(""), "");
  assert.notEqual(phoneKey("1234"), phoneKey("01234"));
});

test("Dubletten: gleicher Name ohne E-Mail mit verschiedenen Nummern sind zwei Menschen, mit gemeinsamer Nummer einer", () => {
  const { sameContact, phoneKey } = lade();
  const p = phoneKey;
  assert.equal(sameContact(k("thomas müller", "", p("+43 660 1111111")), k("thomas müller", "", p("+43 660 2222222"))), false);
  assert.equal(sameContact(k("thomas müller", "", p("+43 660 1111111")), k("thomas müller", "", p("0660 1111111"))), true);
  // beide mit E-Mail: verschiedene erste E-Mail, gleiche Nummer ist einer; nichts gemeinsam sind zwei
  assert.equal(sameContact(k("a", "a@x.invalid", "11111111"), k("a", "b@x.invalid", "11111111")), true);
  assert.equal(sameContact(k("a", "a@x.invalid", "11111111"), k("a", "b@x.invalid", "22222222")), false);
  assert.equal(sameContact(k("a", "a@x.invalid"), k("a", "", "11111111")), false);
  // alle E-Mails zählen, gleich in welcher Reihenfolge
  assert.equal(sameContact(k("a", ["a@x.invalid", "b@x.invalid"]), k("a", ["b@x.invalid", "a@x.invalid"])), true);
  assert.equal(sameContact(k("a", ["a@x.invalid", "b@x.invalid"]), k("a", ["c@x.invalid", "b@x.invalid"])), true);
  assert.equal(sameContact(k("a", "a@x.invalid"), k("b", "a@x.invalid")), false);
});

test("Dubletten: ohne E-Mail und Nummer nur, wenn sich Firma, Geburtstag und Anschrift nicht widersprechen", () => {
  const { sameContact, birthdayKey } = lade();
  assert.equal(sameContact(nur("a"), nur("a")), true);
  assert.equal(sameContact(nur("a"), nur("a", { org: "acme" })), true);
  assert.equal(sameContact(nur("a"), k("a", "a@x.invalid")), true);
  assert.equal(sameContact(nur("a", { org: "acme" }), nur("a", { org: "andere" })), false);
  assert.equal(sameContact(nur("a", { org: "acme" }), { ...k("a", "a@x.invalid"), org: "andere" }), false);
  const b = (x, y) => sameContact(nur("a", { bday: x }), nur("a", { bday: y }));
  assert.equal(b(birthdayKey("1980-05-01"), birthdayKey("19800501")), true);
  assert.equal(b(birthdayKey("1980-05-01"), birthdayKey("1981-05-01")), false);
  assert.equal(b(birthdayKey("1980-05-01"), birthdayKey("--0501")), true);
  assert.equal(b(birthdayKey("1604-05-01"), birthdayKey("1980-05-01")), true);
  assert.equal(b(birthdayKey("--0502"), birthdayKey("1980-05-01")), false);
  const adr = (...x) => nur("a", { addresses: x });
  assert.equal(sameContact(adr(["ring 1", "wien", ""]), adr(["ring 1", "wien", "at"])), true);
  assert.equal(sameContact(adr(["ring 1", "wien"]), adr(["gasse 2", "wien"])), false);
  assert.equal(sameContact(adr(["ring 1", "wien"]), adr(["gasse 2", "wien"], ["ring 1", "wien"])), true);
});

test("Dubletten: Gruppen hängen nicht von der Reihenfolge ab, mehrdeutige Kontakte bleiben einzeln, keine Ketten", () => {
  const { contactClusters } = lade();
  const g = (...e) => gruppen(contactClusters, e);
  const X1 = k("x", "a@x.invalid"), X2 = k("x", "c@x.invalid");
  // zwei Personen gleichen Namens; der bloße Name passt zu beiden und bleibt allein, auch zweimal
  assert.equal(g(X1, X2), "A B");
  assert.equal(g(X1, X2, nur("x")), "A B C");
  assert.equal(g(X1, X2, nur("x"), nur("x")), "A B C D");
  // passt nur zu einer der beiden
  assert.equal(g({ ...X1, org: "acme" }, { ...X2, org: "andere" }, nur("x", { org: "acme" })), "AC B");
  assert.equal(g(k("x", "", "11111111"), k("x", "c@x.invalid", "22222222"), k("x", "a@x.invalid", "11111111")), "AC B");
  // nur Namen; Name gegen Name mit Firma; verschiedene Geburtstage; Name zwischen zwei Firmen
  assert.equal(g(nur("x"), nur("x")), "AB");
  assert.equal(g(nur("x"), nur("x", { org: "acme" })), "AB");
  assert.equal(g(nur("x", { bday: "1980|0501" }), nur("x", { bday: "1981|0501" })), "A B");
  assert.equal(g(nur("x"), nur("x", { org: "acme" }), nur("x", { org: "andere" })), "A B C");
  // zwei Fassungen ohne E-Mail, die einander widersprechen, passen beide zur Person: alle bleiben einzeln
  assert.equal(g(X1, nur("x", { org: "acme" }), nur("x", { org: "andere" })), "A B C");
  // derselbe Mensch in drei Büchern, eines nur mit Namen
  assert.equal(g(X1, X1, nur("x")), "ABC");
  // Ketten: A und C haben nichts gemeinsam, das Bindeglied B bleibt allein, gleiche Fassungen bleiben zusammen
  const chain = [k("x", "", "22222222"), k("x", "", "22222222", "33333333"), k("x", "", "33333333")];
  assert.equal(g(...chain), "A B C");
  assert.equal(g(...chain, chain[0], chain[1]), "AD BE C");
  // ohne Namen allein; andere Namen getrennt
  assert.deepEqual(j(contactClusters([k("x", "a@x.invalid"), null, k("x", "a@x.invalid"), k("y", "a@x.invalid")])), [[0, 2], [1], [3]]);
});

test("Dubletten: in jeder Gruppe passt jeder zu jedem, in jeder Reihenfolge dasselbe (Zufallsproben)", () => {
  const { contactClusters, sameContact } = lade();
  let seed = 7;
  const r = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const key = (l, id) => j(contactClusters(l)).map(g => g.map(i => id.get(l[i])).sort((a, b) => a - b).join()).sort().join(" ");
  for (let t = 0; t < 400; t++) {
    const list = Array.from({ length: 2 + r(7) }, () => ({ name: "x", emails: r(2) ? [`${r(4)}@x.invalid`] : [], phones: r(3) ? [] : [`1111111${r(3)}`],
      org: ["", "", "a", "b"][r(4)], bday: ["", "", "--|0501", "1980|0501", "1981|0501"][r(5)] }));
    const id = new Map(list.map((e, i) => [e, i]));
    const want = key(list, id);
    for (const g of contactClusters(list)) {
      g.forEach(a => g.forEach(b => assert.ok(a == b || sameContact(list[a], list[b]), JSON.stringify(list))));
    }
    for (let n = 0; n < 5; n++) {
      const mixed = [...list];
      for (let i = mixed.length - 1; i > 0; i--) {
        const o = r(i + 1);
        [mixed[i], mixed[o]] = [mixed[o], mixed[i]];
      }
      assert.equal(key(mixed, id), want, JSON.stringify(list));
    }
  }
});

test("Dubletten: 5000 Kontakte in zwei Büchern und 1000 gleichen Namens bleiben schnell", () => {
  const { contactClusters } = lade();
  const book = () => Array.from({ length: 2500 }, (_, i) => k(`person ${i}`, [`p${i}@x.invalid`, `q${i}@x.invalid`], String(10000000 + i)));
  const same = Array.from({ length: 1000 }, (_, i) => i % 10 ? k("firma", `m${i}@x.invalid`) : nur("firma", { org: `o${i}` }));
  const t = performance.now();
  assert.equal(contactClusters([...book(), ...book(), ...same]).length, 2500 + 1000);
  const ms = performance.now() - t;
  assert.ok(ms < 1500, `${ms} ms`);
});

test("Dubletten: beschreibbare Fassung hat Vorrang vor der mit mehr Feldern, ohne beschreibbare bleibt die schreibgeschützte", () => {
  const { bestContact } = lade();
  assert.equal(bestContact([{ writable: false, score: 20 }, { writable: true, score: 5 }]), 1);
  assert.equal(bestContact([{ writable: true, score: 5 }, { writable: false, score: 20 }]), 0);
  assert.equal(bestContact([{ writable: true, score: 5 }, { writable: true, score: 9 }]), 1);
  assert.equal(bestContact([{ writable: false, score: 5 }, { writable: false, score: 9 }]), 1);
  assert.equal(bestContact([{ writable: true, score: 5 }, { writable: true, score: 5 }]), 0);
});

test("Anzahl unten im Adressbuch: alle Bücher zusammen, Doppelte einmal, Listen nie; Änderungen ohne neues Einlesen", () => {
  const { ContactDups: C, context, prefs } = lade();
  let read = 0;
  const card = (dir, uid, name, mail) => ({ directoryUID: dir, UID: uid, displayName: name, generateName: () => name, primaryEmail: mail || "",
    emailAddresses: mail ? [mail] : [], getProperty: () => "", QueryInterface() { return this; } });
  const book = (uid, ...cards) => ({ UID: uid, cards, get childCards() { read++; return this.cards; }, hasCard(c) { return this.cards.some(x => x.UID == c.UID); } });
  const A = book("A", card("A", "1", "Anna", "anna@x.invalid"), card("A", "2", "Ben", "ben@x.invalid"), { isMailList: true, UID: "l" });
  const B = book("B", card("B", "3", "anna", "ANNA@x.invalid"), card("B", "4", "", ""));
  context.MailServices = { ab: { directories: [A, B], getDirectoryFromUID: u => ({ A, B })[u] } };
  assert.equal(C.count(), 3);
  // neue zweite Anna: eigene Person; dieselbe Meldung doppelt ändert nichts
  const neu = card("B", "5", "Anna", "andere@x.invalid");
  B.cards.push(neu);
  C.note(neu, "addrbook-contact-created");
  C.note(neu, "addrbook-contact-created");
  assert.equal(C.count(), 4);
  B.cards.shift();
  C.note(card("B", "3", "Anna", "anna@x.invalid"), "addrbook-contact-deleted");
  assert.equal(C.count(), 4);
  assert.equal(read, 2, "nur einmal eingelesen");
  prefs.set("extensions.mailcards.hideDuplicateContacts", false);
  B.cards.push(card("B", "6", "Ben", "ben@x.invalid"));
  C.note(null, "addrbook-contacts-created");
  assert.equal(C.count(), 5);
  prefs.set("extensions.mailcards.hideDuplicateContacts", true);
  assert.equal(C.count(), 4);
});
