// Touch: Mail mit dem Finger auf einen Ordner ziehen ist abgeschaltet statt ausgebaut – eingehängt wird es nur, wenn
// extensions.mailcards.touchDrag wahr ist (Vorgabe aus, kein Schalter in der Oberfläche)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = f => readFileSync(new URL(`../../extension/api/${f}`, import.meta.url), "utf8");

test("hookTouchMailDrag hängt nur bei extensions.mailcards.touchDrag ein, Vorgabe aus", () => {
  assert.match(lies("implementation.js"), /^const TOUCH_DRAG_PREF = "extensions\.mailcards\.touchDrag";$/m);
  const src = lies("mailliste.js");
  const aufrufe = src.match(/hookTouchMailDrag\(/g) ?? [];
  assert.equal(aufrufe.length, 1, "genau ein Aufruf");
  assert.match(src, /if \(Services\.prefs\.getBoolPref\(TOUCH_DRAG_PREF, false\)\) \{\s*safely\("touch mail drag", \(\) => hookTouchMailDrag\(/);
});
