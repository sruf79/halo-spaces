// Schnellfenster: Kalender nach der Teilnehmerwahl gewechselt – Organisator und eigene Adresse ziehen zum neuen
// Kalender nach (sonst ginge die Einladung an die eigene alte Adresse, und nach einem Kalender ohne Absender bliebe
// der Hinweis „This calendar can’t send invitations.“ stehen)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { quickOrganizerFor, quickSwapOrganizer, quickInvitees } = lade();
const person = (id, commonName = "", extra = {}) => {
  const p = { id, commonName, ...extra };
  p.clone = () => person(p.id, p.commonName, { role: p.role, participationStatus: p.participationStatus, isOrganizer: p.isOrganizer });
  return p;
};
const ids = list => [...list].map(a => a.id);

test("Schnellfenster Kalenderwechsel: Organisator zieht zum neuen Kalender nach", () => {
  const a = person("mailto:ich@a.invalid", "Ich A", { isOrganizer: true });
  const make = () => person("");
  // gleicher Kalender: unverändert
  assert.equal(quickOrganizerFor(a, "mailto:ICH@a.invalid", "Ich A", make), a);
  // anderer Kalender: neue Adresse und Name, alter bleibt unberührt
  const b = quickOrganizerFor(a, "mailto:ich@b.invalid", "Ich B", make);
  assert.deepEqual([b.id, b.commonName, b.isOrganizer, a.id], ["ich@b.invalid", "Ich B", true, "mailto:ich@a.invalid"]);
  // Kalender ohne Adresse: der bisherige
  assert.equal(quickOrganizerFor(a, null, null, make), a);
  assert.equal(quickOrganizerFor(null, "", null, make), null);
});

test("Schnellfenster Kalenderwechsel: beim Wählen kein Absender, jetzt einer – Organisator aus dem Kalender", () => {
  const o = quickOrganizerFor(null, "mailto:ich@b.invalid", "Ich B", () => person(""));
  assert.deepEqual([o.id, o.commonName, o.isOrganizer], ["ich@b.invalid", "Ich B", true]);
});

test("Schnellfenster Kalenderwechsel: eigene alte Adresse wird durch die neue ersetzt, nicht eingeladen", () => {
  const altOrg = person("mailto:ich@a.invalid", "Ich A");
  const neuOrg = person("mailto:ich@b.invalid", "Ich B");
  const selbst = person("mailto:ich@a.invalid", "Ich A", { role: "REQ-PARTICIPANT", participationStatus: "ACCEPTED" });
  const anna = person("mailto:anna@example.invalid", "Anna");
  const list = quickSwapOrganizer([selbst, anna], altOrg, neuOrg);
  assert.deepEqual(ids(list), ["mailto:ich@b.invalid", "mailto:anna@example.invalid"]);
  assert.deepEqual([list[0].commonName, list[0].participationStatus], ["Ich B", "ACCEPTED"]);
  assert.equal(selbst.id, "mailto:ich@a.invalid"); // Wahl selbst unverändert (Rückkehr zum alten Kalender)
  // eingeladen werden nur noch die anderen
  assert.deepEqual(ids(quickInvitees(list, neuOrg)), ["mailto:anna@example.invalid"]);
  // neue Adresse steht schon drin: alte fällt weg
  assert.deepEqual(ids(quickSwapOrganizer([selbst, person("mailto:ich@b.invalid"), anna], altOrg, neuOrg)),
    ["mailto:ich@b.invalid", "mailto:anna@example.invalid"]);
  // gleicher Organisator oder keiner: unverändert
  assert.deepEqual(ids(quickSwapOrganizer([selbst, anna], altOrg, altOrg)), ids([selbst, anna]));
  assert.deepEqual(ids(quickSwapOrganizer([anna], null, neuOrg)), ids([anna]));
  assert.equal(quickSwapOrganizer(null, altOrg, neuOrg).length, 0);
});
