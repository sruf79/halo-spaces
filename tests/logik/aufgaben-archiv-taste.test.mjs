// Aufgabenfenster: Taste „A“ mit Feststelltaste archiviert,
// Umschalt+A nicht
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Taste A: auch mit Feststelltaste, nicht mit Umschalt, Befehl, Wahl, Steuerung oder Wiederholung", () => {
  const { isArchiveKey } = lade();
  assert.equal(isArchiveKey({ key: "a" }), true);
  assert.equal(isArchiveKey({ key: "A" }), true); // Feststelltaste: shiftKey bleibt falsch
  assert.equal(isArchiveKey({ key: "A", shiftKey: true }), false);
  assert.equal(isArchiveKey({ key: "a", metaKey: true }), false);
  assert.equal(isArchiveKey({ key: "a", ctrlKey: true }), false);
  assert.equal(isArchiveKey({ key: "a", altKey: true }), false);
  assert.equal(isArchiveKey({ key: "a", repeat: true }), false);
  assert.equal(isArchiveKey({ key: "b" }), false);
});
