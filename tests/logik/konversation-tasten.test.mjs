// Mail: Karte der Konversation ohne Maus wählen (Vorgabe designer 25.12.2026) – Alt+↓/↑ wählen die nächste bzw.
// vorige Mail, Esc nimmt den Rahmen weg; wann die Tasten gelten, welche Karte gewählt wird und wohin gerollt wird
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { convCardKey, convCardStep, convCardScroll } = lade();
const taste = (key, mehr = {}) => ({ key, alt: false, ctrl: false, meta: false, shift: false, altGraph: false, composing: false, handled: false, ...mehr });
const alt = (key, mehr = {}) => taste(key, { alt: true, ...mehr });
const lage = (mehr = {}) => ({ zone: "list", menu: false, dialog: false, search: false, stack: false, cards: 3, selected: false, ...mehr });

test("Konversationstasten: Alt+↓ und Alt+↑ wählen in Liste und Konversation die nächste bzw. vorige Karte", () => {
  assert.equal(convCardKey(alt("ArrowDown"), lage()), "next");
  assert.equal(convCardKey(alt("ArrowUp"), lage()), "prev");
  assert.equal(convCardKey(alt("ArrowDown"), lage({ zone: "conv" })), "next");
});

test("Konversationstasten: ohne Alt, mit weiterer Zusatztaste oder AltGr bleibt die Taste, wie sie ist", () => {
  assert.equal(convCardKey(taste("ArrowDown"), lage()), null);
  for (const mehr of [{ ctrl: true }, { meta: true }, { shift: true }, { altGraph: true }]) {
    assert.equal(convCardKey(alt("ArrowDown", mehr), lage()), null, JSON.stringify(mehr));
  }
  assert.equal(convCardKey(alt("ArrowLeft"), lage()), null);
});

test("Konversationstasten: nicht in Ordnerliste, Eingabefeldern, offenen Menüs, im Stapel und bei einer einzelnen Mail", () => {
  assert.equal(convCardKey(alt("ArrowDown"), lage({ zone: "folders" })), null);
  assert.equal(convCardKey(alt("ArrowDown"), lage({ zone: "field" })), null);
  assert.equal(convCardKey(alt("ArrowDown"), lage({ zone: "other" })), null);
  assert.equal(convCardKey(alt("ArrowDown"), lage({ menu: true })), null);
  assert.equal(convCardKey(alt("ArrowDown"), lage({ stack: true })), null);
  assert.equal(convCardKey(alt("ArrowDown"), lage({ cards: 1 })), null);
  assert.equal(convCardKey(alt("ArrowDown", { composing: true }), lage()), null);
  assert.equal(convCardKey(alt("ArrowDown", { handled: true }), lage()), null);
});

test("Konversationstasten: Esc nimmt den Rahmen weg, Suche, Menü und Dialog gehen vor", () => {
  assert.equal(convCardKey(taste("Escape"), lage({ selected: true })), "clear");
  assert.equal(convCardKey(taste("Escape"), lage({ selected: true, zone: "conv" })), "clear");
  assert.equal(convCardKey(taste("Escape"), lage()), null);
  assert.equal(convCardKey(taste("Escape"), lage({ selected: true, search: true })), null);
  assert.equal(convCardKey(taste("Escape"), lage({ selected: true, menu: true })), null);
  assert.equal(convCardKey(taste("Escape"), lage({ selected: true, dialog: true })), null);
  assert.equal(convCardKey(taste("Escape"), lage({ selected: true, zone: "field" })), null);
  assert.equal(convCardKey(taste("Escape"), lage({ selected: true, zone: "folders" })), null);
});

const bild = { top: 100, bottom: 700 };
const karte = (top, sel = false) => ({ top, head: top + 90, selected: sel });

test("Konversationstasten: Wahl wandert eine Karte weiter und bleibt am Anfang und am Ende stehen", () => {
  assert.equal(convCardStep([karte(100, true), karte(400), karte(900)], 1, bild), 1);
  assert.equal(convCardStep([karte(100), karte(400, true), karte(900)], -1, bild), 0);
  assert.equal(convCardStep([karte(100), karte(400), karte(900, true)], 1, bild), 2);
  assert.equal(convCardStep([karte(100, true), karte(400), karte(900)], -1, bild), 0);
  assert.equal(convCardStep([], 1, bild), -1);
});

test("Konversationstasten: ohne gewählte Karte nimmt der erste Druck die oberste Karte mit Kopf im Bild", () => {
  // oberste Karte oben hinausgerollt: die zweite
  assert.equal(convCardStep([karte(-300), karte(250), karte(900)], 1, bild), 1);
  assert.equal(convCardStep([karte(-300), karte(250), karte(900)], -1, bild), 1);
  // lange Mail, kein Kopf ganz im Bild: die Karte, in der das Bild beginnt
  assert.equal(convCardStep([karte(-300), karte(-100), karte(1200)], 1, bild), 1);
});

test("Konversationstasten: gerollt wird nur, wenn der Kopf nicht ganz im Bild ist, dann 12 px unter den Rand", () => {
  assert.equal(convCardScroll(karte(300), bild, 500), null);
  // unten hinaus: Karte beginnt danach 12 px unter dem oberen Rand
  assert.equal(convCardScroll(karte(650), bild, 500), 500 + 650 - 100 - 12);
  // oben hinaus
  assert.equal(convCardScroll(karte(40), bild, 500), 500 + 40 - 100 - 12);
  // läuft noch ein weiches Rollen: immer zur zuletzt gewählten Karte
  assert.equal(convCardScroll(karte(300), bild, 500, true), 500 + 300 - 100 - 12);
  assert.equal(convCardScroll(karte(90), bild, 0), 0);
});
