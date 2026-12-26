// Postausgang „Send“ im Mailmenü (Board U2pOc): ohne Netz fragt Thunderbirds Rückfrage „online gehen?“,
// online wird direkt gesendet, ohne beides im Fenster greift der Hintergrundweg
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { sendOutboxNow } = lade();
const zaehler = (online, mitMgr = true) => {
  const z = { frage: 0, direkt: 0, hinten: 0 };
  const top = {
    SendUnsentMessages: () => z.direkt++,
    ...(mitMgr ? { MailOfflineMgr: { isOnline: () => online, goOnlineToSendMessages: () => z.frage++ } } : {}),
  };
  return { z, top };
};

test("offline: nur die Rückfrage, kein direktes Senden", () => {
  const { z, top } = zaehler(false);
  sendOutboxNow(top, () => z.hinten++);
  assert.deepEqual(z, { frage: 1, direkt: 0, hinten: 0 });
});

test("online: nur direktes Senden", () => {
  const { z, top } = zaehler(true);
  sendOutboxNow(top, () => z.hinten++);
  assert.deepEqual(z, { frage: 0, direkt: 1, hinten: 0 });
});

test("ohne MailOfflineMgr: direktes Senden wie bisher", () => {
  const { z, top } = zaehler(false, false);
  sendOutboxNow(top, () => z.hinten++);
  assert.deepEqual(z, { frage: 0, direkt: 1, hinten: 0 });
});

test("Fenster ohne beides: Hintergrundweg", () => {
  const z = { hinten: 0 };
  sendOutboxNow({}, () => z.hinten++);
  sendOutboxNow(undefined, () => z.hinten++);
  assert.equal(z.hinten, 2);
});
