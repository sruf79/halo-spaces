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
test("Follow Up: Identität zurückholen – ohne Eingabe still, nach Eingabe anderswo sichtbar, nach Wahl am Absenderfeld nicht", () => {
  const { FollowUp } = lade();
  const K2 = { key: "id2", email: "halo@example.at" };
  const K1 = { key: "id1", email: "Halo@Example.at" }; // anderes Konto, gleiche Adresse
  assert.equal(FollowUp.restoreMode(K2, K1), "still");
  assert.equal(FollowUp.restoreMode(K2, K1, { picked: false, typed: false }), "still");
  assert.equal(FollowUp.restoreMode(K2, K1, { typed: true }), "sichtbar");
  assert.equal(FollowUp.restoreMode(K2, K1, { picked: true }), null);
  assert.equal(FollowUp.restoreMode(K2, K1, { picked: true, typed: true }), null);
  assert.equal(FollowUp.restoreMode(K2, K2), null); // schon richtig
  assert.equal(FollowUp.restoreMode(K2, A), null); // andere Adresse: nicht Thunderbirds Umstellung
  assert.equal(FollowUp.restoreMode(null, K1), null);
  assert.equal(FollowUp.restoreMode(K2, null), null);
  assert.equal(FollowUp.restoreMode({ key: "id9", email: "" }, { key: "id8", email: "" }), null);
});

// Attrappe eines Verfassen-Fensters: Ereignisse, Absenderliste, LoadIdentity wie Thunderbird
function verfassen(start, { scheitert = false } = {}) {
  const lauscher = new Map();
  const items = [B1, A].map(i => ({ identitykey: i.key }));
  const list = { selectedItem: null, getElementsByAttribute: (name, wert) => items.filter(x => x[name] == wert), contains: x => x == menue };
  const menue = { name: "Eintrag im Absendermenü" };
  const editor = { undo: true, reset: 0, enableUndo(an) { this.undo = an; }, resetModificationCount() { this.reset++; } };
  const ids = { [B1.key]: B1, [A.key]: A };
  const win = {
    closed: false, gCurrentIdentity: start, gContentChanged: true, Promise,
    document: { getElementById: id => (id == "msgIdentity" ? list : null), documentElement: { getAttribute: () => "msgcompose" } },
    addEventListener(typ, f) { lauscher.set(typ, [...(lauscher.get(typ) || []), f]); },
    removeEventListener(typ, f) { lauscher.set(typ, (lauscher.get(typ) || []).filter(x => x != f)); },
    feuer(typ, target = {}) { for (const f of lauscher.get(typ) || []) f({ target }); },
    GetCurrentEditor: () => editor,
    LoadIdentity() {
      if (scheitert) throw new Error("LoadIdentity gescheitert");
      win.gCurrentIdentity = ids[list.selectedItem.identitykey];
    },
    lauscher, editor, list, menue,
  };
  return win;
}

function oeffne(win) {
  const { FollowUp, aufrufe, hdr, context } = aufbau({ kopf: B1 });
  const beobachter = [];
  context.Services.ww.registerNotification = o => beobachter.push(o);
  context.Services.ww.unregisterNotification = o => beobachter.splice(beobachter.indexOf(o), 1);
  // das Fenster meldet sich noch während OpenComposeWindow
  context.MailServices.compose.OpenComposeWindow = (...args) => {
    aufrufe.push(args);
    for (const o of [...beobachter]) o.observe(win, "domwindowopened");
  };
  context.log = () => {};
  FollowUp.reply(hdr, null);
  assert.equal(aufrufe[0][5], B1);
  assert.equal(beobachter.length, 0, "Beobachter wieder abgemeldet");
  win.feuer("load");
}

// Thunderbirds Umstellung nach dem Zitieren: erste Identität mit derselben Adresse
const umstellen = win => {
  win.gCurrentIdentity = { key: "id7", email: "b1@example.at" };
  win.feuer("compose-from-changed");
};

test("Follow Up: ohne Eingabe wird Thunderbirds Umstellung still zurückgenommen, das Fenster gilt als unverändert", async () => {
  const win = verfassen(B1);
  oeffne(win);
  umstellen(win);
  await Promise.resolve();
  assert.equal(win.gCurrentIdentity, B1);
  assert.equal(win.editor.undo, true);
  assert.equal(win.editor.reset, 1);
  assert.equal(win.gContentChanged, false);
  // nur einmal: danach keine Lauscher mehr
  assert.equal((win.lauscher.get("compose-from-changed") || []).length, 0);
});

test("Follow Up: nach Tippen anderswo wird zurückgenommen, Rückgängig und Änderungszähler bleiben", async () => {
  const win = verfassen(B1);
  oeffne(win);
  win.feuer("keydown", { name: "Mailtext" });
  win.feuer("mousedown", { name: "Betreff" });
  umstellen(win);
  await Promise.resolve();
  assert.equal(win.gCurrentIdentity, B1);
  assert.equal(win.editor.reset, 0);
  assert.equal(win.editor.undo, true);
  assert.equal(win.gContentChanged, true);
});

test("Follow Up: nach einer Wahl am Absenderfeld bleibt die Wahl des Nutzers", async () => {
  for (const ziel of ["list", "menue"]) {
    const win = verfassen(B1);
    oeffne(win);
    win.feuer("mousedown", win[ziel]);
    const wahl = { key: "id7", email: "b1@example.at" };
    win.gCurrentIdentity = wahl;
    win.feuer("compose-from-changed");
    await Promise.resolve();
    assert.equal(win.gCurrentIdentity, wahl);
  }
});

test("Follow Up: scheitert LoadIdentity, bleibt Rückgängig eingeschaltet", async () => {
  const win = verfassen(B1, { scheitert: true });
  oeffne(win);
  umstellen(win);
  await Promise.resolve();
  assert.equal(win.editor.undo, true);
});
