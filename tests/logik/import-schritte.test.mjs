// Outlook-Import: die Schritt-Knöpfe oben werden beim Start gesperrt
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

test("Import: lockSteps sperrt alle Schritt-Knöpfe, auch ohne Leiste", () => {
  const { PstImport } = lade();
  const knoepfe = [{ disabled: false }, { disabled: false }, { disabled: false }];
  PstImport.lockSteps({ getElementById: id => (id == "stepNav" ? { querySelectorAll: () => knoepfe } : null) });
  assert.deepEqual(knoepfe.map(b => b.disabled), [true, true, true]);
  PstImport.lockSteps({ getElementById: () => null });
});

test("Import: start() sperrt die Schritt-Knöpfe, bevor der Import läuft", () => {
  const src = readFileSync(new URL("../../extension/api/import.js", import.meta.url), "utf8");
  const start = src.slice(src.indexOf("const start = async () => {"), src.indexOf("PstImport.run(state.source"));
  assert.match(start, /PstImport\.lockSteps\(doc\)/);
});
