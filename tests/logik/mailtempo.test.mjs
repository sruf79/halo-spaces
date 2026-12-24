// Mail-Tempo: gemerkte Datumsformatierer, Vorschau-Merkliste, Anpassung breiter Mails
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Mailliste: Datumsformatierer werden gemerkt (höchstens 2 bei 100 Aufrufen), Text unverändert, Neuanlage bei geänderter Sprache", () => {
  const { appleListDate, context } = lade({ locale: "de" });
  let angelegt = 0;
  context.Services.intl.DateTimeFormat = function (_, opts) {
    angelegt++;
    return new Intl.DateTimeFormat("de-DE", opts);
  };
  const jetzt = new Date(2026, 11, 22, 15, 0);
  const at = (tag, h = 8) => new Date(2026, 11, tag, h, 0).getTime();
  const erwartet = ["Heute, 08:00", "Gestern, 09:00", "20.12.2026, 08:00", "Morgen, 08:00"];
  for (let i = 0; i < 100; i++) {
    assert.deepEqual([appleListDate(at(22), jetzt), appleListDate(at(21, 9), jetzt), appleListDate(at(20), jetzt), appleListDate(at(23), jetzt, true)], erwartet);
  }
  assert.ok(angelegt <= 2, `Formatierer angelegt: ${angelegt}`);
  const vorher = angelegt;
  appleListDate(at(22), jetzt);
  assert.equal(angelegt, vorher, "gleiche Sprache: nichts neu");
  context.Services.locale = { appLocaleAsBCP47: "fr", regionalPrefsLocales: ["fr"] };
  appleListDate(at(22), jetzt);
  assert.equal(angelegt, vorher + 2);
});
