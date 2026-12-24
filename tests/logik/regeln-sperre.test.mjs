// Einstellungen, Regeln: „Edit“ und „Duplicate“ sind bei einer nicht lesbaren Regel gesperrt (wie Thunderbirds Filterfenster)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

test("ruleEditable: lesbare Regel ja, nicht lesbare und keine Auswahl nein", () => {
  const { ruleEditable } = lade();
  assert.equal(ruleEditable({ filter: { unparseable: false } }), true);
  assert.equal(ruleEditable({ filter: { unparseable: true } }), false);
  assert.equal(ruleEditable(null), false);
});

test("Regeln-Fenster: Knöpfe, Kontextmenü, Doppelklick und Eingabetaste laufen über ruleEditable", () => {
  const src = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
  assert.match(src, /edit\.disabled = dup\.disabled = !ruleEditable\(selected\)/);
  assert.match(src, /ctxEdit\.disabled = ctxDup\.disabled = !ruleEditable\(selected\)/);
  assert.match(src, /function editRule\(\) \{\s*if \(ruleEditable\(selected\)\)/);
  assert.match(src, /const duplicateRule = \(\) => \{\s*if \(ruleEditable\(selected\)\)/);
});
