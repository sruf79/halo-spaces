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

test("U9sTY F6: Kante der Seitenleiste steht neben der Leiste über der Webseite nicht (Höhe --mc-web-band-b)", () => {
  const uc = lies("../../chrome/userChrome.css");
  const i = uc.indexOf('#spacesToolbar:not([mc-seite], [mc-float]) {');
  assert.ok(i > 0, "Regel für die Kante");
  assert.match(uc.slice(uc.lastIndexOf("\n", i), i), /:root\[mc-fifth-current\]\[mc-fifth="web"\]/);
  const regel = uc.slice(i, uc.indexOf("}", i));
  assert.match(regel, /border-image: linear-gradient\(to bottom, transparent var\(--mc-web-band-b, 0px\), var\(--mt-sidebar-border\) var\(--mc-web-band-b, 0px\)\) 1/);
  assert.match(regel, /clip-path: polygon\(0 0, 100% 0, 100% var\(--mc-web-band-b, 0px\)/);
});
