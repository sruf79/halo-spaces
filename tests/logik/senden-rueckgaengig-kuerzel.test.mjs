// Senden rückgängig: Kürzel ⌘Z bzw. Strg+Z gilt nur bei wartender Mail, nur wenn das Senden die letzte Aktion war,
// nie in Textfeldern und nur ohne Umschalt- und Alt-Taste
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const basis = { waiting: 1, lastWasSend: true, editable: false, key: "z", accel: true, shift: false, alt: false };

test("Senden rückgängig: Kürzel gilt bei wartender Mail als letzte Aktion", () => {
  const { undoSendShortcutApplies: gilt } = lade();
  assert.equal(gilt(basis), true);
  assert.equal(gilt({ ...basis, key: "Z" }), true, "Großbuchstabe (Feststelltaste)");
});

test("Senden rückgängig: Kürzel gilt nicht ohne wartende Mail oder wenn eine andere Aktion folgte", () => {
  const { undoSendShortcutApplies: gilt } = lade();
  assert.equal(gilt({ ...basis, waiting: 0 }), false);
  assert.equal(gilt({ ...basis, lastWasSend: false }), false, "danach gelöscht: Thunderbirds „Löschen rückgängig“");
});

test("Senden rückgängig: Kürzel gilt nie in Textfeldern", () => {
  const { undoSendShortcutApplies: gilt } = lade();
  assert.equal(gilt({ ...basis, editable: true }), false);
});

test("Senden rückgängig: nur Z mit ⌘ bzw. Strg, ohne Umschalt (Wiederholen) und Alt", () => {
  const { undoSendShortcutApplies: gilt } = lade();
  assert.equal(gilt({ ...basis, accel: false }), false);
  assert.equal(gilt({ ...basis, key: "y" }), false);
  assert.equal(gilt({ ...basis, shift: true }), false);
  assert.equal(gilt({ ...basis, alt: true }), false);
});
