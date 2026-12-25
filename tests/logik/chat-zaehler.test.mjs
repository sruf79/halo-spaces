// UxPoQ: Zähler am Chat-Symbol an der Stelle des roten Punkts an Settings (Mitte 14 px rechts und über der
// Symbolmitte, 16 px hoch, wächst nach links), ab 100 ungelesenen „99+“ (designer 25.12.2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

const { chatBadgeMany } = lade();
const css = readFileSync(new URL("../../chrome/userChrome.css", import.meta.url), "utf8");
const impl = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");

test("UxPoQ: „99+“ erst ab 100 ungelesenen", () => {
  assert.equal(chatBadgeMany(99), false);
  assert.equal(chatBadgeMany(100), true);
  assert.equal(chatBadgeMany("250"), true);
  assert.equal(chatBadgeMany(undefined), false);
});

test("UxPoQ: Zähler rechts oben am Kreis, rechtes Ende 22 px rechts der Mitte, 16 px hoch", () => {
  const i = css.indexOf("#spacesToolbar #chatButton > .spaces-badge-container {");
  assert.ok(i > 0, "eigene Regel für den Zähler");
  const regel = css.slice(i, css.indexOf("}", i));
  assert.match(regel, /right: calc\(50% - 22px\) !important/);
  assert.match(regel, /top: calc\(50% - 22px\) !important/);
  assert.match(regel, /min-width: 16px/);
  assert.match(regel, /height: 16px/);
  assert.match(css, /#chatButton\[mc-many\] > \.spaces-badge-container::after \{\s*content: "99\+"/);
});

test("UxPoQ: Merkmal mc-many wird je Hauptfenster gepflegt", () => {
  assert.match(impl, /this\.hookStrayDelete\(w\);\s*this\.hookChatBadge\(w\);/);
});
