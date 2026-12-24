// Protokolldatei: ohne „Detailed log“ keine Mail- und Ordneradressen
import { test } from "node:test";
import assert from "node:assert/strict";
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
