// Follow Up (extension/api/mail.js): die Nachfrage antwortet mit der Identität der gesendeten Mail;
// Ersatzweg der Kartenknöpfe (extension/api/mailkarten.js) gibt die Identität der Mail mit
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const B1 = { key: "id2", email: "b1@example.at" };
const B2 = { key: "id3", email: "b2@example.at" }; // Alias desselben Kontos
const A = { key: "id1", email: "a@example.at" };

// kopf: Identität aus getIdentityForHeader; treffer: Identität, deren Adresse
// gleich der Absender-Adresse ist (null = keine)
function aufbau({ kopf, treffer = null }) {
  const { FollowUp, context } = lade();
  const aufrufe = [];
  const hinweise = [];
  context.ChromeUtils.importESModule = name => {
    assert.equal(name, "resource:///modules/MailUtils.sys.mjs");
    return {
      MailUtils: {
        getIdentityForHeader: () => [kopf, null],
        getBestIdentity: (ids, hinweis) => {
          hinweise.push([ids, hinweis]);
          return treffer ? [treffer, { email: treffer.email }] : [ids[0], null];
        },
      },
    };
  };
  context.MailServices.accounts.allIdentities = [A, B1, B2];
  context.MailServices.compose.OpenComposeWindow = (...args) => aufrufe.push(args);
  const hdr = { folder: { getUriForMsg: () => "imap-message://b/Sent#7" }, author: "B <b2@example.at>", mime2DecodedAuthor: "B <b2@example.at>" };
  return { FollowUp, aufrufe, hinweise, hdr, context };
}

test("Follow Up: Antwort öffnet mit der Identität des Kontos, von dem die Mail ging", () => {
  const { FollowUp, aufrufe, hdr } = aufbau({ kopf: B1 });
  const fenster = {};
  FollowUp.reply(hdr, fenster);
  assert.equal(aufrufe.length, 1);
  assert.equal(aufrufe[0][1], hdr);
  assert.equal(aufrufe[0][2], "imap-message://b/Sent#7");
  assert.equal(aufrufe[0][5], B1);
  assert.equal(aufrufe[0][7], fenster);
});

test("Follow Up: Absender-Adresse der Mail entscheidet (Alias, Gesendet in Lokalen Ordnern oder anderem Konto)", () => {
  // getIdentityForHeader liefert die erste Adresse bzw. das Konto des Ordners
  for (const kopf of [B1, A]) {
    const { FollowUp, aufrufe, hinweise, hdr } = aufbau({ kopf, treffer: B2 });
    FollowUp.reply(hdr, null);
    assert.equal(aufrufe.length, 1);
    assert.equal(aufrufe[0][5], B2);
    // gesucht wird unter allen Identitäten mit der Absender-Adresse
    assert.deepEqual(hinweise[0][0], [A, B1, B2]);
    assert.equal(hinweise[0][1], "B <b2@example.at>");
  }
});

test("Follow Up: dieselbe Adresse in zwei Konten, das Konto des Ordners geht vor", () => {
  const C = { key: "id4", email: "B2@Example.at" }; // anderes Konto, gleiche Adresse, andere Schreibweise
  const { FollowUp, aufrufe, hinweise, hdr, context } = aufbau({ kopf: C, treffer: B2 });
  context.MailServices.headerParser.parseDecodedHeader = () => [{ email: "b2@example.at" }];
  FollowUp.reply(hdr, null);
  assert.equal(aufrufe.length, 1);
  assert.equal(aufrufe[0][5], C);
  assert.equal(hinweise.length, 0);
});

test("Follow Up: ohne Treffer der Absender-Adresse gilt die Identität wie bei „Allen antworten“", () => {
  const { FollowUp, aufrufe, hdr } = aufbau({ kopf: B1 });
  FollowUp.reply(hdr, null);
  // getBestIdentity liefert ohne Treffer identities[0] (A): nicht nehmen
  assert.equal(aufrufe[0][5], B1);
});

test("Follow Up: ohne gefundene Identität bleibt der Absender Thunderbird überlassen", () => {
  const { FollowUp, aufrufe, hdr } = aufbau({ kopf: undefined });
  FollowUp.reply(hdr, null);
  assert.equal(aufrufe.length, 1);
  assert.equal(aufrufe[0][5], null);
});

test("Kartenknöpfe ohne Hauptfenster: Verfassen öffnet mit der Identität der Mail", () => {
  const { aufrufe, hdr, context } = aufbau({ kopf: B2 });
  context.Services.wm.getMostRecentWindow = () => null;
  context.Ci.nsIMsgCompType = { ReplyToSender: 6, ReplyAll: 2, ForwardInline: 4, ForwardAsAttachment: 3 };
  const karten = vm.runInContext("EnhancerMailkarten.prototype", context);
  karten.cardAction({ gMessage: hdr }, {}, "cmd_replyall");
  assert.equal(aufrufe.length, 1);
  assert.equal(aufrufe[0][3], 2);
  assert.equal(aufrufe[0][5], B2);
});
