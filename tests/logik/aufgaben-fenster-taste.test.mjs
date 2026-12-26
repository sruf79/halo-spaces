// Aufgabenfenster: ⌘D dupliziert nicht beim Tippen in Titel oder Notiz, ⌘W bleibt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("⌘D: im Feld nichts, sonst duplizieren; Strg+D am Mac nichts; ⌘W bleibt beim Tippen", () => {
  const { taskWindowKey } = lade();
  const mac = { solo: true, mac: true };
  assert.equal(taskWindowKey({ key: "d", metaKey: true }, { ...mac, inField: true }), null);
  assert.equal(taskWindowKey({ key: "d", metaKey: true }, { ...mac, inField: false }), "duplicate");
  assert.equal(taskWindowKey({ key: "d", ctrlKey: true }, { ...mac, inField: false }), null);
  assert.equal(taskWindowKey({ key: "w", metaKey: true }, { ...mac, inField: true }), "close");
  assert.equal(taskWindowKey({ key: "o", metaKey: true }, { ...mac, inField: false }), null);
  assert.equal(taskWindowKey({ key: "o", metaKey: true }, { solo: false, mac: true, inField: false }), "open");
  assert.equal(taskWindowKey({ key: "d", ctrlKey: true }, { solo: true, mac: false, inField: false }), "duplicate");
  assert.equal(taskWindowKey({ key: "d", metaKey: true, shiftKey: true }, { ...mac, inField: false }), null);
});

