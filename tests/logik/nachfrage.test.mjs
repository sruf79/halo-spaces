// Follow Up (extension/api/mail.js): die Nachfrage antwortet mit der Identität der gesendeten Mail
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function aufbau(identitaet) {
  const { FollowUp, context } = lade();
  const aufrufe = [];
  context.ChromeUtils.importESModule = name => {
    assert.equal(name, "resource:///modules/MailUtils.sys.mjs");
    return { MailUtils: { getIdentityForHeader: () => [identitaet, null] } };
  };
  context.MailServices.compose.OpenComposeWindow = (...args) => aufrufe.push(args);
  const hdr = { folder: { getUriForMsg: () => "imap-message://b/Sent#7" } };
  return { FollowUp, aufrufe, hdr };
}

test("Follow Up: Antwort öffnet mit der Identität des Kontos, von dem die Mail ging", () => {
  const konto = { key: "id2", email: "b@example.at" };
  const { FollowUp, aufrufe, hdr } = aufbau(konto);
  const fenster = {};
  FollowUp.reply(hdr, fenster);
  assert.equal(aufrufe.length, 1);
  assert.equal(aufrufe[0][1], hdr);
  assert.equal(aufrufe[0][2], "imap-message://b/Sent#7");
  assert.equal(aufrufe[0][5], konto);
  assert.equal(aufrufe[0][7], fenster);
});

test("Follow Up: ohne gefundene Identität bleibt der Absender Thunderbird überlassen", () => {
  const { FollowUp, aufrufe, hdr } = aufbau(undefined);
  FollowUp.reply(hdr, null);
  assert.equal(aufrufe.length, 1);
  assert.equal(aufrufe[0][5], null);
});
