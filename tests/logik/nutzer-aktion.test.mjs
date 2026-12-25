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

test("Kartenknopf Reply: in einer Newsgroup an die Gruppe, sonst und bei Reply to Sender an den Absender", () => {
  // vierter Wert: Kopf Newsgroups der Mail (Gruppenbeitrag in einem lokalen Ordner antwortet wie Thunderbird an die Gruppe)
  const FALL = [["cmd_reply", 0x4, 7], ["cmd_reply", 0, 6], ["cmd_replySender", 0x4, 6], ["cmd_reply", 0, 7, "comp.test"],
    ["cmd_replySender", 0, 6, "comp.test"], ["cmd_reply", 0, 6, ""]];
  for (const [befehl, flags, erwartet, gruppen] of FALL) {
    const { context, aufrufe, typen } = composeAufbau();
    typen.nsIMsgCompType.ReplyToGroup = 7;
    context.Ci = { ...typen, nsMsgFolderFlags: { Newsgroup: 0x4 } };
    context.ChromeUtils.importESModule = () => ({ MailUtils: { getIdentityForHeader: () => [null, null], getBestIdentity: () => [null, null] } });
    const h = hdr();
    h.folder.flags = flags;
    const karten = vm.runInContext("EnhancerMailkarten.prototype", context);
    karten.cardAction({ gMessage: h, ...(gruppen === undefined ? {} : { currentHeaderData: { newsgroups: gruppen } }) }, {}, befehl);
    assert.equal(aufrufe.length, 1, befehl);
    assert.equal(aufrufe[0][3], erwartet, `${befehl} flags ${flags} Gruppen ${gruppen}`);
  }
});
