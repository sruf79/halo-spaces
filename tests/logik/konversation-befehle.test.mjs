// Mail: Ziel von Antworten, Weiterleiten, „Edit As New Message“ und „Redirect“ bei einer zugeklappten Konversation
// (Kontextmenü und Symbolleiste; wie Apple Mail auf die gewählte bzw. neueste Mail)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { threadCommandTarget } = lade();
const ordner = {};
const alt = { folder: ordner, date: 100 }, neu = { folder: ordner, date: 300 }, mitte = { folder: ordner, date: 200 };
const karte = { __mcHdr: mitte };

test("Konversation: gewählte bzw. neueste Karte der Leseansicht gilt", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 3, overridden: false, card: karte, hdrs: [alt, neu, mitte] }), karte);
});

test("Konversation: ohne Karten die neueste Mail des zugeklappten Fadens", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 3, overridden: false, card: null, hdrs: [alt, neu, mitte] }).__mcHdr, neu);
});

test("Konversation: Rechtsklick auf eine andere Konversation nimmt deren neueste Mail, nicht die Karte der Leseansicht", () => {
  const andere = [{ folder: ordner, date: 50 }, { folder: ordner, date: 70 }];
  assert.equal(threadCommandTarget({ count: 1, numSelected: 2, overridden: true, card: karte, hdrs: andere }).__mcHdr, andere[1]);
});

test("Konversation: einzelne Mail und Mehrfachauswahl einzelner Zeilen bleiben bei Thunderbird", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 1, overridden: true, card: karte, hdrs: [alt] }), null);
  assert.equal(threadCommandTarget({ count: 2, numSelected: 2, overridden: false, card: null, hdrs: [alt, neu] }), null);
  assert.equal(threadCommandTarget({ count: 0, numSelected: 0, overridden: false, card: null, hdrs: [] }), null);
});

test("Konversation: Köpfe ohne Ordner zählen nicht", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 2, overridden: false, card: null, hdrs: [{ date: 9 }, { date: 10 }] }), null);
});
