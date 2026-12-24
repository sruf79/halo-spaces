// Protokolldatei: ohne „Detailed log“ keine Mail- und Ordneradressen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const fehler = { name: "Error", message: "kein Zugriff auf imap://u%40y.example@host/INBOX" };

test("Protokoll: ohne Schalter keine Adressen", () => {
  const { logLine } = lade();
  const z = logLine(["avatar error", "x@y.example", fehler], false);
  assert.ok(!z.includes("@"));
  assert.ok(!z.includes("imap://"));
  assert.ok(z.includes("avatar error"));
  const m = logLine(["patched about:3pane", { folder: "mailbox://nobody@Local%20Folders/Inbox" }], false);
  assert.ok(!m.includes("mailbox://") && !m.includes("@"));
});

test("Protokoll: mit Schalter bleibt alles", () => {
  const { logLine } = lade();
  const z = logLine(["avatar error", "x@y.example", fehler], true);
  assert.ok(z.includes("x@y.example"));
  assert.ok(z.includes("imap://u%40y.example@host/INBOX"));
});

test("Protokoll: Nachrichten-Adressen (…-message://) auch ohne Punkt im Servernamen", () => {
  const { logLine } = lade();
  const z = logLine(["open", "imap-message://u%40y.example@server/INBOX#1", "mailbox-message://nobody@Local%20Folders/Inbox#2"], false);
  assert.ok(!z.includes("@") && !z.includes("-message://"));
});

// Altlast leeren: einmal bei ausgeschaltetem „Detailed log“, bei eingeschaltetem später nachgeholt
async function logge(x, entfernt) {
  x.context.PathUtils = { join: (...t) => t.join("/"), profileDir: "p" };
  x.context.IOUtils = {
    remove: async () => { entfernt.push(1); },
    stat: async () => ({ size: 1 }),
    writeUTF8: async () => {},
  };
  x.log("zeile");
  await new Promise(r => setTimeout(r, 20));
}

test("Protokoll: Altlast wird einmal geleert, mit „Detailed log“ erst nachgeholt, wenn er aus ist", async () => {
  const entfernt = [];
  const x = lade({ prefs: { "extensions.mailcards.debug": true } });
  await logge(x, entfernt);
  assert.equal(entfernt.length, 0);
  assert.equal(x.prefs.has("extensions.mailcards.logBereinigt"), false);
  x.prefs.set("extensions.mailcards.debug", false);
  await logge(x, entfernt);
  assert.equal(entfernt.length, 1);
  assert.equal(x.prefs.get("extensions.mailcards.logBereinigt"), true);
  await logge(x, entfernt);
  assert.equal(entfernt.length, 1);
});

test("Protokoll: nach dem Entfernen (logOff) setzt log keinen Merker und schreibt nichts", async () => {
  const entfernt = [];
  const x = lade();
  vm.runInContext("logOff = true", x.context);
  await logge(x, entfernt);
  assert.equal(entfernt.length, 0);
  assert.equal(x.prefs.has("extensions.mailcards.logBereinigt"), false);
});
