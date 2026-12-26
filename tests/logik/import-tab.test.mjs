// Tab „Importieren“ (about:import): solange ein Import läuft, schließen ihn weder
// der Bereichswechsel noch Esc (der Import hörte sonst ohne Meldung auf)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

// Attrappe eines Tabs: Adresse und Fortschrittsseite von Thunderbirds Import
const tab = (spec, progress = false) => ({ browser: { currentURI: { spec }, contentDocument: {
  querySelector: sel => (progress && sel == ".tabPane.progress:not(.complete)" ? {} : null) } } });

test("Import-Tab: läuft ein Import (Thunderbird oder Outlook-Datei), gilt der Tab als beschäftigt, sonst nicht", () => {
  const { importBusy, PstImport } = lade();
  assert.equal(importBusy(tab("about:import#start")), false);
  assert.equal(importBusy(tab("about:import#app", true)), true);
  assert.equal(importBusy(tab("about:import#addressBook", true)), true);
  PstImport.running = { stop: false };
  assert.equal(importBusy(tab("about:import#start")), true);
  // andere Tabs nie, auch nicht mit laufendem Import
  assert.equal(importBusy(tab("about:preferences", true)), false);
  assert.equal(importBusy(tab("https://example.invalid/")), false);
  PstImport.running = null;
  assert.equal(importBusy(null), false);
  assert.equal(importBusy({ browser: { currentURI: { spec: "about:import" }, get contentDocument() { throw new Error("weg"); } } }), false);
});

test("Import-Tab: Bereichswechsel und Esc fragen importBusy, bevor sie einen Tab schließen", () => {
  const src = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
  const switched = src.slice(src.indexOf("onTabSwitched(newTab, oldTab) {"), src.indexOf("tm.closeTab(oldTab);"));
  assert.match(switched, /importBusy\(oldTab\)/);
  const esc = src.slice(src.indexOf("const onEscape = event => {"), src.indexOf("tabmail.closeTab(tab);"));
  assert.match(esc, /if \(importBusy\(tab\)\) \{\s*return;/);
});
