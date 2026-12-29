// Verfassen-Fenster: Systemschrift nur, solange in Thunderbird keine eigene Schrift eingestellt ist
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Verfassen-Schrift: ab Werk HTML und Text, eigene Schrift hat Vorrang", () => {
  const { verfassenSchrift } = lade();
  const is = (prefs, html, text) => assert.deepEqual({ ...verfassenSchrift(prefs) }, { html, text }, prefs.join());
  is([], true, true);
  is(["font.size.variable.x-western", "font.minimum-size.x-western"], true, true);
  is(["font.name.monospace.x-western"], true, false);
  is(["font.name.sans-serif.x-western"], false, false);
  is(["font.name.serif.x-unicode"], false, false);
  is(["font.default.x-western"], false, false);
  is(["font.default"], false, false);
  is(["font.name-list.sans-serif.x-western"], false, false);
});
