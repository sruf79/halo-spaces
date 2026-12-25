import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const lies = p => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("U9sTY: Leiste über der Webseite liest keine Farbe der Seite", () => {
  const be = lies("../../extension/api/bereiche.js");
  for (const wort of ["drawSnapshot", "themeColor", "webBarColor", "probeWeb", "paintWeb", "setProperty(\"--mc-web-bg\""]) {
    assert.ok(!be.includes(wort), wort);
  }
  const sp = lies("../../chrome/spaces.css");
  assert.ok(!sp.includes("--mc-web-bg") && !sp.includes("mc-web-color"));
  assert.match(sp, /#mcWebBand\s*\{[^}]*--mt-side-verlauf/);
});
