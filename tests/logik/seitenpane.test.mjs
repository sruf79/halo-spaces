// Glasröhre: Tabs mit Seitenleiste neben der Röhre (Board …UziIk)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { hasSidePane } = lade();

test("hasSidePane: sechs Bereiche immer", () => {
  for (const m of ["mail3PaneTab", "calendar", "tasks", "chat", "addressBookTab", "preferencesTab"]) {
    assert.equal(hasSidePane(m, "", false), true);
  }
});

test("hasSidePane: Add-ons und Kontoeinstellungen als eigener Tab", () => {
  assert.equal(hasSidePane("contentTab", "about:addons", false), true);
  assert.equal(hasSidePane("contentTab", "about:accountsettings", false), true);
  assert.equal(hasSidePane("contentTab", "about:blank", false), false);
});

test("hasSidePane: Webseite und fünfter Platz ohne Seitenleiste", () => {
  assert.equal(hasSidePane("contentTab", "https://example.org/", false), false);
  assert.equal(hasSidePane("contentTab", "about:addons", true), false);
});
