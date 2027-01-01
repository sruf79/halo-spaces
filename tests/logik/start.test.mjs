// Start in Schritten: ein Fehler in einem Schritt von start() hält die übrigen
// nicht auf, die Fenster werden trotzdem eingehängt, das Protokoll nennt den Schritt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function mitProtokoll(prefs) {
  const x = lade({ prefs });
  const zeilen = [];
  x.context.log = (...teile) => zeilen.push(teile);
  return { ...x, zeilen };
}

test("runSteps: dritter Schritt wirft, alle anderen laufen, Name einmal im Protokoll bei zwei Durchläufen", () => {
  const { runSteps, zeilen } = mitProtokoll();
  const gelaufen = [];
  const seen = new Set();
  const schritte = ["a", "b", "c", "d", "e"].map(name => [name, () => {
    gelaufen.push(name);
    if (name == "c") {
      throw new Error("kaputt");
    }
  }]);
  runSteps(schritte, "scan", seen);
  runSteps(schritte, "scan", seen);
  assert.deepEqual(gelaufen, ["a", "b", "c", "d", "e", "a", "b", "c", "d", "e"]);
  assert.equal(zeilen.length, 1);
  assert.equal(zeilen[0][0], "scan step error");
  assert.equal(zeilen[0][1], "c");
  // ohne seen: jeder Durchlauf meldet
  runSteps(schritte, "scan");
  assert.equal(zeilen.length, 2);
});

test("start: wirft ein Schritt der Grundlagen, werden die Fenster trotzdem eingehängt", () => {
  const { CardEnhancer, zeilen } = mitProtokoll();
  const fenster = [];
  const attrappe = Object.create(CardEnhancer.prototype);
  attrappe.startBasics = () => {
    throw new Error("syncListView kaputt");
  };
  attrappe.startWindows = () => fenster.push("eingehängt");
  attrappe.start();
  assert.deepEqual(fenster, ["eingehängt"]);
  assert.deepEqual(zeilen.map(z => z.slice(0, 2)), [["start step error", "basics"]]);
});

test("startBasics: wirft syncListView, laufen die folgenden Schritte (zwei Kartenzeilen, Suche) weiter", () => {
  const { CardEnhancer, context, prefs, zeilen } = mitProtokoll({ "mail.threadpane.cardsview.rowcount": 3 });
  context.syncListView = () => {
    throw new Error("syncListView kaputt");
  };
  const e = Object.create(CardEnhancer.prototype);
  e.restorers = [];
  e.startBasics();
  assert.equal(prefs.get("mail.threadpane.cardsview.rowcount"), 2);
  assert.equal(prefs.get("extensions.mailcards.searchApplied"), true);
  assert.equal(prefs.has("mailnews.sendInBackground"), false, "Senden im Hintergrund nur als Vorgabe, kein Nutzerwert");
  assert.deepEqual(zeilen.filter(z => z[0] == "start step error").map(z => z[1]), ["syncListView"]);
});

test("start: beide Hälften laufen ohne Fehler durch (jeder Name nach der Teilung erreichbar)", () => {
  const { CardEnhancer, zeilen } = mitProtokoll();
  const e = Object.create(CardEnhancer.prototype);
  e.restorers = [];
  e.start();
  assert.deepEqual(zeilen.filter(z => z[0] == "start step error").map(z => [z[1], String(z[2])]), []);
  assert.ok(e.restorers.length > 20, `nur ${e.restorers.length} Aufräumer: start() lief nicht bis zum Ende`);
});

test("start: wirft ein nicht einzeln abgesicherter Schritt der Grundlagen, wird das Hauptfenster trotzdem eingehängt", () => {
  const { CardEnhancer, context, zeilen } = mitProtokoll();
  const eingehaengt = [];
  context.ExtensionSupport = { registerWindowListener: name => eingehaengt.push(name), unregisterWindowListener() {} };
  context.syncListView = () => {
    throw new Error("syncListView kaputt");
  };
  const e = Object.create(CardEnhancer.prototype);
  e.restorers = [];
  e.sendErrors = () => {
    throw new Error("sendErrors kaputt");
  };
  e.start();
  assert.ok(eingehaengt.includes("mail-cards"), `eingehängt: ${eingehaengt.join(", ")}`);
  assert.deepEqual(zeilen.filter(z => z[0] == "start step error").map(z => z[1]), ["syncListView", "basics"]);
});
