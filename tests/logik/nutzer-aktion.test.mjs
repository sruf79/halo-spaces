// userAction (extension/api/grundlagen.js): Platz des früheren Nachrichtenfensters ab Thunderbird 162 ein Ja/Nein „vom Nutzer ausgelöst“
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

test("userAction: alte Fassung reicht das Nachrichtenfenster durch, ohne Fenster null", () => {
  const { userAction } = lade();
  const fenster = {};
  assert.equal(userAction(fenster), fenster);
  assert.equal(userAction(null), null);
});

test("userAction: neue Fassung (Schnittstelle fehlt) liefert immer true", () => {
  const { userAction, context } = lade();
  context.Ci = {};
  assert.equal(userAction({}), true);
  assert.equal(userAction(null), true);
});

function composeAufbau() {
  const { context } = lade();
  const aufrufe = [];
  context.MailServices.compose.OpenComposeWindow = (...args) => aufrufe.push(args);
  context.Services.wm.getMostRecentWindow = () => null;
  const typen = { nsIMsgCompType: { ReplyToSender: 6, ReplyAll: 2, ForwardInline: 4, ForwardAsAttachment: 3 }, nsIMsgCompFormat: { Default: 0 } };
  return { context, aufrufe, typen };
}
const hdr = () => ({ folder: { getUriForMsg: () => "imap-message://b/Sent#7" }, author: "B <b@example.at>", mime2DecodedAuthor: "B <b@example.at>" });

test("Kartenknöpfe ohne Hauptfenster: Verfassen übergibt in der neuen Fassung true, in der alten null", () => {
  for (const [neu, erwartet] of [[true, true], [false, null]]) {
    const { context, aufrufe, typen } = composeAufbau();
    if (neu) {
      context.Ci = { ...typen };
    } else {
      Object.assign(context.Ci, typen);
    }
    context.ChromeUtils.importESModule = () => ({ MailUtils: { getIdentityForHeader: () => [null, null], getBestIdentity: () => [null, null] } });
    const karten = vm.runInContext("EnhancerMailkarten.prototype", context);
    karten.cardAction({ gMessage: hdr() }, {}, "cmd_replyall");
    assert.equal(aufrufe.length, 1);
    assert.equal(aufrufe[0][7], erwartet);
  }
});

test("Kartenknopf Löschen: zweiter Wert von deleteMessages ist in der neuen Fassung true", () => {
  const { context, typen } = composeAufbau();
  context.Ci = { ...typen };
  const werte = [];
  const h = hdr();
  h.folder.deleteMessages = (...a) => werte.push(a);
  const karte = { classList: { contains: () => false }, parentNode: null, remove() {} };
  const karten = vm.runInContext("EnhancerMailkarten.prototype", context);
  karten.cardAction({ gMessage: h }, karte, "cmd_deleteMessage");
  assert.equal(werte.length, 1);
  assert.equal(werte[0][1], true);
});
