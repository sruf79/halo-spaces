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

// Thunderbird stellt nach dem Zitieren einer eigenen Mail auf die erste Identität aller Konten mit der
// Absender-Adresse um (nsMsgCompose, mailnews.reply_to_self_check_all_ident); Follow Up holt die gewählte zurück
test("Follow Up: gewählte Identität zurückholen nur bei derselben Adresse und ohne Eingabe des Nutzers", () => {
  const { FollowUp } = lade();
  const K2 = { key: "id2", email: "halo@example.at" };
  const K1 = { key: "id1", email: "Halo@Example.at" }; // anderes Konto, gleiche Adresse
  assert.equal(FollowUp.mustRestore(K2, K1, false), true);
  assert.equal(FollowUp.mustRestore(K2, K1, true), false); // Nutzer hat selbst gewählt
  assert.equal(FollowUp.mustRestore(K2, K2, false), false); // schon richtig
  assert.equal(FollowUp.mustRestore(K2, A, false), false); // andere Adresse: nicht Thunderbirds Umstellung
  assert.equal(FollowUp.mustRestore(null, K1, false), false);
  assert.equal(FollowUp.mustRestore(K2, null, false), false);
  assert.equal(FollowUp.mustRestore({ key: "id9", email: "" }, { key: "id8", email: "" }, false), false);
});

// Attrappe eines Verfassen-Fensters: Ereignisse, Absenderliste, LoadIdentity wie Thunderbird
function verfassen(start) {
  const lauscher = new Map();
  const items = [B1, A].map(i => ({ identitykey: i.key }));
  const list = { selectedItem: null, getElementsByAttribute: (name, wert) => items.filter(x => x[name] == wert) };
  const editor = { undo: true, reset: 0, enableUndo(an) { this.undo = an; }, resetModificationCount() { this.reset++; } };
  const ids = { [B1.key]: B1, [A.key]: A };
  const win = {
    closed: false, gCurrentIdentity: start, Promise,
    document: { getElementById: id => (id == "msgIdentity" ? list : null), documentElement: { getAttribute: () => "msgcompose" } },
    addEventListener(typ, f) { lauscher.set(typ, [...(lauscher.get(typ) || []), f]); },
    removeEventListener(typ, f) { lauscher.set(typ, (lauscher.get(typ) || []).filter(x => x != f)); },
    feuer(typ) { for (const f of lauscher.get(typ) || []) f({}); },
    GetCurrentEditor: () => editor,
    LoadIdentity() { win.gCurrentIdentity = ids[list.selectedItem.identitykey]; },
    lauscher, editor,
  };
  return win;
}

test("Follow Up: Thunderbirds Umstellung auf das andere Konto mit derselben Adresse wird zurückgenommen", async () => {
  const { FollowUp, aufrufe, hdr, context } = aufbau({ kopf: B1 });
  const win = verfassen(B1);
  const beobachter = [];
  context.Services.ww.registerNotification = o => beobachter.push(o);
  context.Services.ww.unregisterNotification = o => beobachter.splice(beobachter.indexOf(o), 1);
  // das Fenster meldet sich noch während OpenComposeWindow
  context.MailServices.compose.OpenComposeWindow = (...args) => {
    aufrufe.push(args);
    for (const o of [...beobachter]) o.observe(win, "domwindowopened");
  };
  FollowUp.reply(hdr, null);
  assert.equal(aufrufe[0][5], B1);
  assert.equal(beobachter.length, 0, "Beobachter wieder abgemeldet");
  win.feuer("load");
  // Thunderbird stellt nach dem Zitieren auf die erste Identität mit derselben Adresse um
  win.gCurrentIdentity = { key: "id7", email: "b1@example.at" };
  win.feuer("compose-from-changed");
  await Promise.resolve();
  assert.equal(win.gCurrentIdentity, B1);
  assert.equal(win.editor.undo, true);
  assert.equal(win.editor.reset, 1);
  // nur einmal: danach keine Lauscher mehr
  assert.equal((win.lauscher.get("compose-from-changed") || []).length, 0);
});

test("Follow Up: nach einer Eingabe im Fenster bleibt die Wahl des Nutzers", async () => {
  const { FollowUp, hdr, context } = aufbau({ kopf: B1 });
  const win = verfassen(B1);
  context.Services.ww.registerNotification = o => { context.MailServices.compose.OpenComposeWindow = () => o.observe(win, "domwindowopened"); };
  context.Services.ww.unregisterNotification = () => {};
  FollowUp.reply(hdr, null);
  win.feuer("load");
  win.feuer("mousedown");
  const wahl = { key: "id7", email: "b1@example.at" };
  win.gCurrentIdentity = wahl;
  win.feuer("compose-from-changed");
  await Promise.resolve();
  assert.equal(win.gCurrentIdentity, wahl);
});
