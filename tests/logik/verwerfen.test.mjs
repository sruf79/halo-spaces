// Einstellung „Move discarded messages into“ (Ziel beim Wischen): Lesestelle und Texte
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

const P = "extensions.mailcards.discardTo";

test("Verwerfen: ohne Wert und bei unbekanntem Wert Archiv, „trash“ gilt", () => {
  assert.equal(lade().discardTo(), "archive");
  assert.equal(lade({ prefs: { [P]: "trash" } }).discardTo(), "trash");
  assert.equal(lade({ prefs: { [P]: "archive" } }).discardTo(), "archive");
  assert.equal(lade({ prefs: { [P]: "delete" } }).discardTo(), "archive");
  assert.deepEqual([...lade().SETTINGS.discardTo], [P, "string", "archive"]);
});

test("Verwerfen: „Archive|folder“ zeigt nie den Zusatz, deutsch das Hauptwort", () => {
  assert.equal(lade({ locale: "en-US" }).tr("Archive|folder"), "Archive");
  assert.equal(lade({ locale: "de-DE" }).tr("Archive|folder"), "Archiv");
  // dieselbe Regel in der Einstellungsseite (eigene Übersetzungsfunktion)
  const src = readFileSync(new URL("../../extension/options/options.js", import.meta.url), "utf8");
  const t = new Function("TABLE", `${src.match(/^const t = .*$/m)[0]}\nreturn t;`)({});
  assert.equal(t("Archive|folder"), "Archive");
});
