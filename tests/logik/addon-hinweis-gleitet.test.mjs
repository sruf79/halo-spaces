// Add-on-Hinweis (Puzzle) neben der Suchkapsel gleitet mit der Today-Pane-Animation mit (Quelltext-Prüfung)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const kf = readFileSync(new URL("../../extension/api/kalenderfenster.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../../chrome/spaces.css", import.meta.url), "utf8");

test("Hinweis-Box steht in der Liste der gleitenden Knöpfe", () => {
  assert.match(kf, /notification-popup-box[\s\S]{0,200}const kidsAll = [^\n]*noteBox/);
});

test("Hinweis-Box zentriert per translate, damit die Animation transform nutzen kann", () => {
  const regel = css.match(/\) #notification-popup-box \{[^}]*\}/);
  assert.ok(regel, "Regel der Hinweis-Box gefunden");
  assert.match(regel[0], /translate: 0 -50% !important/);
  assert.doesNotMatch(regel[0], /^\s*transform:/m);
});
