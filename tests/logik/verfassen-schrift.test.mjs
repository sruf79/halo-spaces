// Verfassen-Fenster: Systemschrift nur, solange in Thunderbird keine eigene Schrift eingestellt ist
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("Verfassen-Schrift: Schriftmenü erkennt genau die Schriftfolge des Stilblatts", () => {
  const { isComposeSystemFont } = lade();
  const css = readFileSync(new URL("../../extension/compose-font.css", import.meta.url), "utf8");
  assert.equal(isComposeSystemFont(css.match(/font-family:\s*([^;]+);/)[1]), true);
  assert.equal(isComposeSystemFont("-apple-system,BlinkMacSystemFont,Segoe UI,system-ui,sans-serif"), true);
  for (const x of ["", null, "mixed", "sans-serif", "system-ui", "Segoe UI", "Georgia", "Helvetica, Arial, sans-serif"]) {
    assert.equal(isComposeSystemFont(x), false, String(x));
  }
});
