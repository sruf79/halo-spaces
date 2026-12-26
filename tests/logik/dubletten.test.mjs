// Adressbuch: Regel für doppelte Kontakte (Zusammenführen und Mitlöschen)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const j = x => JSON.parse(JSON.stringify(x));
const k = (name, email = "", ...tel) => ({ name, email, phones: tel });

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
  // ohne E-Mail und ohne Nummer: nie Dublette
  assert.equal(sameContact(k("thomas müller"), k("thomas müller")), false);
  // beide mit E-Mail: nur die E-Mail zählt (auch bei gleicher Festnetznummer)
  assert.equal(sameContact(k("a", "a@x.invalid", "11111111"), k("a", "b@x.invalid", "11111111")), false);
  assert.equal(sameContact(k("a", "a@x.invalid"), k("a", "a@x.invalid")), true);
  // eine mit E-Mail, eine ohne: über die Nummer
  assert.equal(sameContact(k("a", "a@x.invalid", "11111111"), k("a", "", "11111111")), true);
  assert.equal(sameContact(k("a", "a@x.invalid"), k("a", "")), false);
  assert.equal(sameContact(k("a", "a@x.invalid"), k("b", "a@x.invalid")), false);
});

test("Dubletten: Gruppen hängen nicht von der Reihenfolge ab, mehrdeutige Kontakte bleiben einzeln, keine Ketten", () => {
  const { contactClusters } = lade();
  // A (a@, 1) und C (c@, 1); B ohne E-Mail mit Nummer 1 passt zu beiden → einzeln
  const amb = [k("x", "a@x.invalid", "11111111"), k("x", "", "11111111"), k("x", "c@x.invalid", "11111111")];
  assert.deepEqual(j(contactClusters(amb)), [[0], [1], [2]]);
  assert.deepEqual(j(contactClusters([amb[1], amb[0], amb[2]])), [[0], [1], [2]]);
  // B passt nur zu A, gleich in welcher Reihenfolge
  const one = [k("x", "", "11111111"), k("x", "c@x.invalid", "22222222"), k("x", "a@x.invalid", "11111111")];
  assert.deepEqual(j(contactClusters(one)), [[0, 2], [1]]);
  // Kette ohne E-Mail: X–Y über Nummer 2, Y–Z über Nummer 3 → Z nicht in derselben Gruppe wie X
  const chain = [k("x", "", "22222222"), k("x", "", "22222222", "33333333"), k("x", "", "33333333")];
  const g = j(contactClusters(chain));
  assert.ok(!g.some(c => c.includes(0) && c.includes(2)), JSON.stringify(g));
  // gleiche E-Mail: eine Gruppe; ohne Namen allein; andere Namen getrennt
  assert.deepEqual(j(contactClusters([k("x", "a@x.invalid"), null, k("x", "a@x.invalid"), k("y", "a@x.invalid")])), [[0, 2], [1], [3]]);
  // zwei Thomas Müller ohne E-Mail, verschiedene Nummern: zwei Gruppen
  assert.deepEqual(j(contactClusters([k("t", "", "11111111"), k("t", "", "99999999")])), [[0], [1]]);
});

test("Dubletten: beschreibbare Fassung hat Vorrang vor der mit mehr Feldern, ohne beschreibbare bleibt die schreibgeschützte", () => {
  const { bestContact } = lade();
  assert.equal(bestContact([{ writable: false, score: 20 }, { writable: true, score: 5 }]), 1);
  assert.equal(bestContact([{ writable: true, score: 5 }, { writable: false, score: 20 }]), 0);
  assert.equal(bestContact([{ writable: true, score: 5 }, { writable: true, score: 9 }]), 1);
  assert.equal(bestContact([{ writable: false, score: 5 }, { writable: false, score: 9 }]), 1);
  assert.equal(bestContact([{ writable: true, score: 5 }, { writable: true, score: 5 }]), 0);
});
