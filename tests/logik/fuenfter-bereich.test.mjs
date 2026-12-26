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

test("Website vorn: nur Webadressen gelten als von der Seite geöffnet, Thunderbirds eigene Seiten bleiben offen", () => {
  const { FifthSpace } = lade();
  assert.equal(FifthSpace.fromPage({ url: "https://example.org/x" }), true);
  assert.equal(FifthSpace.fromPage({ url: "HTTP://example.org" }), true);
  for (const url of ["about:support", "about:import", "about:addons", "about:accountsetup", "chrome://messenger/content/am-main.xhtml", ""]) {
    assert.equal(FifthSpace.fromPage({ url }), false, url);
  }
  assert.equal(FifthSpace.fromPage(undefined), false);
});

test("Website-Tab merkt sich seine Adresse: neue Adresse öffnet die neue Seite, andere Wahl schließt die alte", () => {
  const { FifthSpace } = lade();
  const A = "https://a.example.org/", B = "https://b.example.org/";
  const tab = (mark, host = "a.example.org") => ({ mode: { name: "contentTab" }, __mcFifth: mark, browser: { currentURI: { host } } });
  const web = url => ({ mode: "web", url, title: "x" });
  // gleiche Adresse: Ziel, bleibt offen
  assert.equal(FifthSpace.isTarget(null, web(A), tab(A)), true);
  assert.equal(FifthSpace.staleTab(web(A), tab(A)), false);
  // andere Adresse (auch auf demselben Rechner): kein Ziel mehr, wird geschlossen
  assert.equal(FifthSpace.isTarget(null, web(B), tab(A)), false);
  assert.equal(FifthSpace.staleTab(web(B), tab(A)), true);
  assert.equal(FifthSpace.staleTab(web("https://a.example.org/anders"), tab(A)), true);
  // Chat, Erweiterung, keiner: alte Seite wird geschlossen
  for (const mode of ["chat", "addon", "none"]) {
    assert.equal(FifthSpace.staleTab({ mode }, tab(A)), true, mode);
  }
  // nicht markierte Tabs fasst das Aufräumen nicht an
  assert.equal(FifthSpace.staleTab({ mode: "chat" }, tab(undefined)), false);
  assert.equal(FifthSpace.staleTab(web(B), { mode: { name: "mail3PaneTab" } }), false);
});

test("Website-Tab wird nach dem Neustart wiedererkannt, auch wenn die Seite weitergeleitet hat", () => {
  const { FifthSpace } = lade();
  const url = "https://notion.so/"; // (eingetragen „notion.so“, die Seite leitet auf www.notion.so weiter)
  // vor dem Beenden: markierter Tab, gelandet auf www.notion.so
  const vorher = { mode: { name: "contentTab" }, __mcFifth: url, browser: { currentURI: { host: "www.notion.so" } } };
  const gemerkt = JSON.parse(JSON.stringify(FifthSpace.persist(vorher)));
  assert.deepEqual(gemerkt, { url });
  // andere Tabs merken nichts (Thunderbird speichert dann keinen Wert)
  assert.equal(FifthSpace.persist({ mode: { name: "contentTab" }, browser: {} }), null);
  // nach dem Neustart: neuer Tab ohne Markierung, Seite auf anderem Rechnernamen
  const nachher = { mode: { name: "contentTab" }, browser: { currentURI: { host: "www.notion.so" } } };
  const target = { mode: "web", url, title: "notion.so" };
  assert.equal(FifthSpace.isTarget(null, target, nachher), false);
  assert.equal(FifthSpace.restore(nachher, gemerkt), true);
  assert.equal(FifthSpace.isTarget(null, target, nachher), true);
  assert.equal(FifthSpace.staleTab(target, nachher), false);
  // ungültiger oder fehlender Wert, anderer Tab-Typ: keine Markierung
  assert.equal(FifthSpace.restore({ mode: { name: "contentTab" } }, null), false);
  assert.equal(FifthSpace.restore({ mode: { name: "mail3PaneTab" } }, gemerkt), false);
});
