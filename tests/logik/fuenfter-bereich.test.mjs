// Fünfter Bereich „Website“ und Inhalts-Tabs mit Webseite: Esc, Weiterleitung, Markierung, Aufräumen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Esc in einer Webseite (Website-Bereich, Add-on-Seite) gehört der Seite und schließt den Tab nicht", () => {
  const { escapeBelongsToPage } = lade();
  const web = { mode: { name: "contentTab" }, browser: { isRemoteBrowser: true } };
  const settings = { mode: { name: "preferencesTab" }, browser: { isRemoteBrowser: false } };
  const calendar = { mode: { name: "calendar" } };
  // Taste aus der Seite: erst im Hauptfenster, Antwort der Seite steht noch aus
  assert.equal(escapeBelongsToPage({ key: "Escape", isWaitingReplyFromRemoteContent: true }, web), true);
  // Antwort der Seite (auch wenn sie das Esc nicht verbraucht hat, z. B. Text in einem Feld der Seite)
  assert.equal(escapeBelongsToPage({ key: "Escape", isReplyEventFromRemoteContent: true }, web), true);
  // Fokus im Rahmen um die Seite: der Tab zeigt trotzdem eine Webseite
  assert.equal(escapeBelongsToPage({ key: "Escape" }, web), true);
  // Einstellungen, Kalender usw.: Esc schließt weiter den Tab
  assert.equal(escapeBelongsToPage({ key: "Escape" }, settings), false);
  assert.equal(escapeBelongsToPage({ key: "Escape" }, calendar), false);
  assert.equal(escapeBelongsToPage({ key: "Escape" }, null), false);
});
