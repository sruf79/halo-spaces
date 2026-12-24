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

test("Gmail: einmal ausgeblendet erscheint die Zeile wieder, sobald Mails oder Unterordner dazukommen (kein Neustart)", () => {
  const { gmailRowHide } = lade();
  const li = { hide: false };
  const setAttr = (el, name, on) => {
    assert.equal(name, "data-mc-hide");
    el.hide = !!on;
  };
  const leer = { name: "Notizen", inGmailBox: false, messages: 0, hasSubFolders: false };
  assert.equal(gmailRowHide(li, leer, setAttr), true);
  assert.equal(li.hide, true);
  assert.equal(gmailRowHide(li, { ...leer, messages: 1 }, setAttr), false);
  assert.equal(li.hide, false);
  gmailRowHide(li, leer, setAttr);
  assert.equal(li.hide, true);
  gmailRowHide(li, { ...leer, hasSubFolders: true }, setAttr);
  assert.equal(li.hide, false);
});
