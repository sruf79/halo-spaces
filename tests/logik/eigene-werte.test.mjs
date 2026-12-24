// Werte des Nutzers zurück: halo.spaces merkt sich vor der ersten Änderung fest gestellter Thunderbird-Einstellungen
// (Kalender, Mailansicht, Titelleiste) den Wert des Nutzers und stellt ihn beim Abschalten und Entfernen wieder her
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const SAVED = "extensions.mailcards.savedUserPrefs";

test("Eigene Werte: nach dem Zurückstellen wieder wie vorher (Rückfrage beim Löschen, Terminlänge, Layout)", () => {
  const h = lade({ prefs: { "calendar.item.promptDelete": true, "calendar.event.defaultlength": 45, "mail.pane_config.dynamic": 1 } });
  h.syncCalendarDefaults();
  h.syncListView();
  h.syncTitlebar();
  assert.equal(h.prefs.get("calendar.item.promptDelete"), false);
  assert.equal(h.prefs.get("calendar.event.defaultlength"), 60);
  assert.equal(h.prefs.get("mail.pane_config.dynamic"), 2);
  h.restoreUserPrefs();
  assert.equal(h.prefs.get("calendar.item.promptDelete"), true);
  assert.equal(h.prefs.get("calendar.event.defaultlength"), 45);
  assert.equal(h.prefs.get("mail.pane_config.dynamic"), 1);
  assert.equal(h.prefs.has("calendar.task.defaultstart"), false, "vorher nicht gesetzt: wieder Thunderbirds Vorgabe");
  assert.equal(h.prefs.has(SAVED), false);
});

test("Eigene Werte: vor dieser Fassung umgestellte Profile bekommen Thunderbirds Vorgabe zurück (Löschen wieder mit Rückfrage)", () => {
  const h = lade({ prefs: { "calendar.item.promptDelete": false, "calendar.event.defaultlength": 60, "calendar.item.editInTab": true } });
  h.holdUserPrefs(); // Start
  h.syncCalendarDefaults();
  h.restoreUserPrefs();
  assert.equal(h.prefs.has("calendar.item.promptDelete"), false);
  assert.equal(h.prefs.has("calendar.event.defaultlength"), false);
  assert.equal(h.prefs.get("calendar.item.editInTab"), true);
});

test("Eigene Werte: gemerkt wird nur der erste Wert, nach dem Zurückstellen stellt nichts mehr um", () => {
  const h = lade({ prefs: { "calendar.event.defaultlength": 45 } });
  h.syncCalendarDefaults();
  h.prefs.set("calendar.event.defaultlength", 30); // Änderung während halo.spaces läuft
  h.syncCalendarDefaults();
  assert.equal(h.prefs.get("calendar.event.defaultlength"), 60);
  h.restoreUserPrefs();
  assert.equal(h.prefs.get("calendar.event.defaultlength"), 45);
  h.syncCalendarDefaults(); // Beobachter nach dem Abschalten
  assert.equal(h.prefs.get("calendar.event.defaultlength"), 45);
  h.holdUserPrefs(); // neuer Start
  h.syncCalendarDefaults();
  assert.equal(h.prefs.get("calendar.event.defaultlength"), 60);
});

test("Eigene Werte: inzwischen anders eingestellter Wert bleibt", () => {
  const h = lade({ prefs: { "calendar.event.defaultlength": 45 } });
  h.syncCalendarDefaults();
  h.restoreUserPrefs();
  h.holdUserPrefs();
  h.syncCalendarDefaults();
  h.prefs.set("calendar.event.defaultlength", 90);
  h.restoreUserPrefs();
  assert.equal(h.prefs.get("calendar.event.defaultlength"), 90);
});

test("Eigene Werte: bei Erstinstallation bleibt ein schon gleicher Wert des Nutzers (Layout vertikal, Löschen ohne Rückfrage) erhalten", () => {
  const h = lade({ prefs: { "mail.pane_config.dynamic": 2, "calendar.item.promptDelete": false } });
  h.holdUserPrefs(true); // Erstinstallation
  h.syncListView();
  h.syncCalendarDefaults();
  h.restoreUserPrefs();
  assert.equal(h.prefs.get("mail.pane_config.dynamic"), 2, "Layout bleibt vertikal");
  assert.equal(h.prefs.get("calendar.item.promptDelete"), false, "Löschen ohne Rückfrage bleibt");
});
