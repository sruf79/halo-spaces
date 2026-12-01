// Mailliste nur als Karten (Tabellenansicht gestrichen, Maintainer 25.11.2026):
// eine gespeicherte Tabelle oder ein anderes Layout wird umgestellt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Mailansicht: gespeicherte Tabelle wird entfernt, Layout vertikal", () => {
  const { syncListView, prefs } = lade({ prefs: { "mail.threadpane.listview": 1, "mail.pane_config.dynamic": 0 } });
  syncListView();
  assert.equal(prefs.has("mail.threadpane.listview"), false);
  assert.equal(prefs.get("mail.pane_config.dynamic"), 2);
});

test("Mailansicht: „breit“ wird vertikal, Karten bleiben ohne Eintrag", () => {
  const { syncListView, prefs } = lade({ prefs: { "mail.pane_config.dynamic": 1 } });
  syncListView();
  assert.equal(prefs.has("mail.threadpane.listview"), false);
  assert.equal(prefs.get("mail.pane_config.dynamic"), 2);
});

test("Mailansicht: Karten und vertikal bleiben unverändert", () => {
  const { syncListView, prefs } = lade({ prefs: { "mail.pane_config.dynamic": 2 } });
  syncListView();
  assert.deepEqual([...prefs.entries()], [["mail.pane_config.dynamic", 2]]);
});
