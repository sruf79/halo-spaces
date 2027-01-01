// Eigene Emoji-Stichwörter (Einstellung emojiCustom), Ergänzung zu emoji.test.mjs: Reihenfolge und Trennzeichen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Emoji: das erste passende Stichwort gewinnt; ein Doppelpunkt im Stichwort, Windows-Zeilenenden und Zeilen ohne Trennzeichen stören nicht", () => {
  const { emojiFor } = lade({ prefs: { "extensions.mailcards.emojiCustom": "Chor: Probe = 🎼\r\nBeta\r\n= 🎻\r\nChor = 🎤\r\n" } });
  assert.deepEqual(["Chor: Probe", "KINDERCHOR", "Beta"].map(t => emojiFor(t)), ["🎼", "🎤", ""]);
});
