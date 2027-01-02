// Konversation zusammenstellen: Suchindex, Faden im Ordner, doppelte Mails (erfundene Mails)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const F = { Trash: 1, Junk: 2, Archive: 4, Drafts: 8 };
function umgebung(prefs = {}) {
  const l = lade({ prefs });
  l.context.Ci = { nsMsgFolderFlags: F, nsMsgViewFlagsType: { kGroupBySort: 1 } };
  return { ...l, P: l.ConversationCards.prototype };
}
const ordner = (name, flags = 0) => ({
  name, URI: `imap://a@mail.example/${name}`, getFlag: f => !!(flags & f),
  isSpecialFolder: f => !!(flags & f), getUriForMsg: m => `${name}#${m.messageKey}`,
});
const inbox = ordner("INBOX"), papierkorb = ordner("Trash", F.Trash), archiv = ordner("Archive", F.Archive), alle = ordner("All Mail");
let n = 0;
const mail = (messageId, date, folder = inbox) => ({ messageId, date, folder, messageKey: ++n });

test("Konversation: gleiche Mail nur einmal, nichts aus Papierkorb, die gewählte behält ihren Ordner", async () => {
  const u = umgebung({ "mailnews.database.global.indexer.enabled": true });
  const gewaehlt = mail("b", 2, alle);
  const ausIndex = [mail("a", 1, papierkorb), mail("a", 1, archiv), mail("b", 2, inbox), mail("c", 3, papierkorb), null];
  const dieses = { fromGloda: async () => ausIndex.slice(), fromThread: () => [mail("a", 1, alle)] };
  const r = await u.P.collect.call(dieses, gewaehlt);
  assert.equal(r.indexed, true);
  assert.deepEqual(Array.from(r.messages, m => m.messageId).sort(), ["a", "b"]);
  assert.equal(r.messages.find(m => m.messageId === "b"), gewaehlt);
  assert.notEqual(r.messages.find(m => m.messageId === "a").folder, papierkorb);
});

test("Konversation: ohne Suchindex nur der Faden; scheitert der Index, bleibt der Faden", async () => {
  const gewaehlt = mail("x", 5);
  const andere = mail("y", 6);
  const ohne = umgebung();
  const r = await ohne.P.collect.call({ fromGloda: () => assert.fail("kein Index"), fromThread: () => [gewaehlt, andere] }, gewaehlt);
  assert.equal(r.indexed, false);
  assert.equal(r.messages.length, 2);
  const mit = umgebung({ "mailnews.database.global.indexer.enabled": true });
  const s = await mit.P.collect.call({ fromGloda: async () => { throw new Error("Index weg"); }, fromThread: () => [andere] }, gewaehlt);
  assert.equal(s.messages.length, 2);
});

function gloda(u, gefunden, unterhaltung) {
  u.context.ChromeUtils.importESModule = () => ({ Gloda: {
    getMessageCollectionForHeader: (hdr, l) => l.onQueryCompleted({ items: gefunden.map(id => ({
      headerMessageID: id,
      conversation: unterhaltung && { getMessagesCollection: h => h.onQueryCompleted({ items: unterhaltung }) },
    })) }),
  } });
}

test("Suchindex: nur die Konversation der Mail mit passender Message-ID", async () => {
  const u = umgebung();
  const eigene = { id: 1 };
  gloda(u, ["fremd", "meine"], [{ folderMessage: eigene }, { folderMessage: null }]);
  assert.deepEqual(Array.from(await u.P.fromGloda.call({}, { messageId: "meine" })), [eigene]);
  gloda(u, ["fremd"], [{ folderMessage: eigene }]);
  assert.equal((await u.P.fromGloda.call({}, { messageId: "meine" })).length, 0);
  gloda(u, ["meine"], null);
  assert.equal((await u.P.fromGloda.call({}, { messageId: "meine" })).length, 0);
});

test("Faden im Ordner: in Abschnitten nicht den Faden der Ansicht nehmen", () => {
  const u = umgebung();
  const faden = liste => ({ numChildren: liste.length, getChildHdrAt: i => liste[i] });
  const hdr = { folder: { msgDatabase: { getThreadContainingMsgHdr: () => faden(["ordner1", "ordner2"]) } } };
  const ansicht = flags => ({ viewFlags: flags, getThreadContainingMsgHdr: () => faden(["ansicht"]) });
  const lauf = gDBView => Array.from(u.P.fromThread.call({ win: { gDBView } }, hdr));
  assert.deepEqual(lauf(ansicht(0)), ["ansicht"]);
  assert.deepEqual(lauf(ansicht(1)), ["ordner1", "ordner2"]);
  assert.deepEqual(lauf(null), ["ordner1", "ordner2"]);
  assert.equal(u.P.fromThread.call({ win: {} }, { folder: null })[0].folder, null);
  assert.equal(u.P.fromThread.call({ get win() { throw new Error("zu"); } }, hdr)[0], hdr);
});
