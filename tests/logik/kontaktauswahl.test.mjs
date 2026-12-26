// Verfassen: Kontaktauswahl am ⊕ – Suche, Sortierung, Buchstaben, doppelte Adressen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// (Werte aus der VM-Umgebung als JSON vergleichen: andere Prototypen)
const j = x => JSON.parse(JSON.stringify(x));
const e = (name, email = "", emails) => ({ name, email, emails: emails || [email].filter(Boolean) });

test("Kontaktauswahl: nach Namen sortiert, Gruppen nach Anfangsbuchstaben, Umlaut beim Grundbuchstaben, Zeichen unter # am Ende", () => {
  const { contactPickerGroups } = lade();
  const g = contactPickerGroups([e("Clara Cordes", "c@x.invalid"), e("Ölbaum Otto", "o@x.invalid"), e("anna", "a@x.invalid"),
    e("1 Hotline", "h@x.invalid"), e("Bernd", "b@x.invalid"), e("Ärztin Alma", "aa@x.invalid")], "", "de");
  assert.deepEqual(j(g.map(x => x.letter)), ["A", "B", "C", "O", "#"]);
  assert.deepEqual(j(g[0].items.map(x => x.name)), ["anna", "Ärztin Alma"]);
});

test("Kontaktauswahl: Suche über Name und jede Adresse, ohne Groß-/Kleinschreibung", () => {
  const { contactPickerGroups } = lade();
  const all = [e("Clara Cordes", "clara@x.invalid", ["clara@x.invalid", "cc@firma.invalid"]), e("Bernd", "b@x.invalid"), e("Otto Ohnemail")];
  const names = q => contactPickerGroups(all, q).flatMap(x => x.items.map(i => i.name));
  assert.deepEqual(j(names("FIRMA")), ["Clara Cordes"]);
  assert.deepEqual(j(names("ohne")), ["Otto Ohnemail"]);
  assert.deepEqual(j(names("  ")), ["Bernd", "Clara Cordes", "Otto Ohnemail"]);
  assert.deepEqual(j(names("zzz")), []);
});

test("Kontaktauswahl: dieselbe Adresse aus zwei Adressbüchern nur einmal, der Eintrag mit Namen gewinnt", () => {
  const { contactPickerGroups } = lade();
  const g = contactPickerGroups([e("vera@x.invalid", "vera@x.invalid"), e("Vera Vogel", "VERA@x.invalid"), e("Vera Vogel", "vera@x.invalid"),
    e("Volker", "v@x.invalid"), e("Volkmar", "v2@x.invalid")]);
  assert.deepEqual(j(g.flatMap(x => x.items.map(i => i.name))), ["Vera Vogel", "Volker", "Volkmar"]);
});

test("Kontaktauswahl: zwei Kontakte mit verschiedenen Namen und derselben Adresse stehen beide in der Liste, ein namenloser Doppel fällt weg", () => {
  const { contactPickerGroups } = lade();
  const g = contactPickerGroups([e("Anna Alt", "team@x.invalid"), e("Berta Neu", "TEAM@x.invalid"), e("team@x.invalid", "team@x.invalid")]);
  assert.deepEqual(j(g.flatMap(x => x.items.map(i => i.name))), ["Anna Alt", "Berta Neu"]);
});

test("Kontaktauswahl: Karte ohne Anzeigenamen nimmt Vor- und Nachname, sonst die Adresse; ohne Adresse bleibt sie leer", () => {
  const { contactPickerEntry } = lade();
  assert.equal(JSON.stringify(contactPickerEntry({ displayName: "", firstName: "Ida", lastName: "Iller", primaryEmail: "ida@x.invalid", emailAddresses: ["ida@x.invalid"] })),
    JSON.stringify({ name: "Ida Iller", email: "ida@x.invalid", emails: ["ida@x.invalid"] }));
  assert.equal(contactPickerEntry({ displayName: "", primaryEmail: "nur@x.invalid", emailAddresses: [] }).name, "nur@x.invalid");
  assert.equal(contactPickerEntry({ displayName: "Otto", primaryEmail: "", emailAddresses: [] }).email, "");
});
