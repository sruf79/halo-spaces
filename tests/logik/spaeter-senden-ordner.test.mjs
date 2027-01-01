// „Später senden“: Ordner, in denen geplante Mails gesucht werden (SendLater.draftFolders) und Rückfrage nach
// verstrichener Zeit (askPassed), extension/api/mail.js
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function konten(identitaeten, { lokal = null, bekannt = {} } = {}) {
  const { SendLater, context } = lade();
  const MailServices = vm.runInContext("MailServices", context);
  MailServices.accounts = { allIdentities: identitaeten, get localFoldersServer() {
    if (!lokal) {
      throw new Error("NS_ERROR_FAILURE");
    }
    return { rootFolder: { getFolderWithFlags: () => lokal } };
  } };
  MailServices.folderLookup = { getFolderForURL: uri => bekannt[uri] || null };
  return SendLater;
}

test("Später senden: Entwurfsordner aller Identitäten und der lokale, jeder einmal", async () => {
  const a = { name: "A" }, b = { name: "B" }, lokal = { name: "Lokal" };
  const SendLater = konten([{ draftsFolderURI: "a" }, { draftFolder: "b" }, { draftsFolderURI: "a" }, { getOrCreateDraftsFolderAsync: async () => lokal }],
    { lokal, bekannt: { a, b } });
  assert.deepEqual([...await SendLater.draftFolders()], [a, b, lokal]);
});

test("Später senden: ein kaputtes Konto oder fehlende Lokale Ordner verdecken die übrigen nicht (sonst blieben Mails liegen)", async () => {
  const gut = { name: "Gut" };
  const kaputt = { getOrCreateDraftsFolderAsync: async () => {
    throw new Error("NS_ERROR_NOT_INITIALIZED");
  } };
  const SendLater = konten([kaputt, { get draftsFolderURI() {
    throw new Error("weg");
  } }, {}, { draftsFolderURI: "unbekannt" }, { draftsFolderURI: "gut" }], { bekannt: { gut } });
  assert.deepEqual([...await SendLater.draftFolders()], [gut]);
});

test("Später senden, Zeit verstrichen: nur der erste Knopf sendet; Esc und Abbrechen tun nichts", async () => {
  for (const [knopf, soll] of [[0, "send"], [1, ""], [2, "save"], [-1, ""]]) {
    const { SendLater, context } = lade();
    context.Services.prompt.asyncConfirmEx = async () => ({ getProperty: () => knopf });
    assert.equal(await SendLater.askPassed({ browsingContext: { top: {} } }), soll, String(knopf));
  }
});
