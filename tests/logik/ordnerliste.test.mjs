// Mail: Ordnerliste – welche Gmail-Ordner ausgeblendet werden (gmailFolderHidden in extension/api/mailliste.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Gmail: leere Notizen-Ablage ohne Unterordner bleibt ausgeblendet", () => {
  const { gmailFolderHidden } = lade();
  assert.equal(gmailFolderHidden({ name: "Notes", inGmailBox: false, messages: 0, hasSubFolders: false }), true);
  assert.equal(gmailFolderHidden({ name: "Notizen", inGmailBox: false, messages: 0, hasSubFolders: false }), true);
});

test("Gmail: eigenes Label „Notizen“ mit Mails oder Unterlabels bleibt sichtbar", () => {
  const { gmailFolderHidden } = lade();
  assert.equal(gmailFolderHidden({ name: "Notizen", inGmailBox: false, messages: 1, hasSubFolders: false }), false);
  assert.equal(gmailFolderHidden({ name: "Notes", inGmailBox: false, messages: 0, hasSubFolders: true }), false);
  assert.equal(gmailFolderHidden({ name: "notizen", inGmailBox: false, messages: 5, hasSubFolders: true }), false);
});

test("Gmail: „Markiert“ unter „[Gmail]“ weiter ausgeblendet, gleichnamiges Label unter dem Konto sichtbar", () => {
  const { gmailFolderHidden } = lade();
  for (const name of ["Markiert", "Mit Stern", "Starred"]) {
    assert.equal(gmailFolderHidden({ name, inGmailBox: true, messages: 3, hasSubFolders: false }), true);
    assert.equal(gmailFolderHidden({ name, inGmailBox: false, messages: 3, hasSubFolders: false }), false);
  }
  assert.equal(gmailFolderHidden({ name: "Projekte", inGmailBox: false, messages: 0, hasSubFolders: false }), false);
});
