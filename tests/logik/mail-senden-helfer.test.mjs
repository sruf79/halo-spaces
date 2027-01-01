// Mail: kleine Helfer von „Senden rückgängig“, „Später senden“, „Erinnern“ und „Nachfassen“ (extension/api/mail.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const hol = (name, opt) => {
  const l = lade(opt);
  return { l, o: vm.runInContext(name, l.context) };
};
const hdr = (props = {}, rest = {}) => ({
  getStringProperty: n => props[n] || "",
  setStringProperty: (n, v) => (props[n] = v),
  ...rest,
});

test("Message-ID ohne Leerraum und spitze Klammern", () => {
  const { o: bare } = hol("bareMessageId");
  assert.equal(bare("  <a@b> "), "a@b");
  assert.equal(bare("a@b"), "a@b");
  assert.equal(bare(undefined), "");
});

test("Senden rückgängig: Wartezeit aus der Einstellung, nie negativ", () => {
  for (const [wert, soll] of [[10, 10], [30, 30], [0, 0], [7, 7], [-10, 0]]) {
    const { o } = hol("UndoSend", { prefs: { "extensions.mailcards.undoSend": wert } });
    assert.equal(o.delay(), soll, String(wert));
  }
});

test("Senden rückgängig: Thunderbirds Rückgängig geht nur vor, wenn es beim Halten noch nichts gab und jetzt etwas gibt", () => {
  const { o } = hol("UndoSend");
  const main = kann => ({ messenger: { canUndo: () => kann } });
  o.canUndoAtHold = false;
  assert.equal(o.otherUndoable(main(true)), true);
  assert.equal(o.otherUndoable(main(false)), false);
  o.canUndoAtHold = true;
  assert.equal(o.otherUndoable(main(true)), false);
  o.canUndoAtHold = false;
  assert.equal(o.otherUndoable({}), false);
  assert.equal(o.otherUndoable(null), false);
});

test("Senden rückgängig: die zuletzt gehaltene Mail kommt zuerst zurück", () => {
  const { o } = hol("UndoSend");
  const zurueck = [];
  o.undo = w => zurueck.push(w);
  assert.equal(o.undoLatest(), false);
  o.pending.set("eins", {});
  o.pending.set("zwei", {});
  o.lastWasSend = true;
  assert.equal(o.undoLatest(), true);
  assert.deepEqual(zurueck, ["zwei"]);
  assert.equal(o.lastWasSend, false);
});

test("Senden rückgängig: Betreff aus dem Feld, fehlende References aus der Antwort, vorhandene bleiben", () => {
  const { o } = hol("UndoSend");
  const win = references => ({
    gMsgCompose: { compFields: { subject: "", references, composeSecure: { wrappedJSObject: { originalReferences: "<alt>" } } } },
    document: { getElementById: () => ({ value: "Halo" }) },
  });
  const leer = win("");
  o.restoreHeaders(leer);
  assert.equal(leer.gMsgCompose.compFields.subject, "Halo");
  assert.equal(leer.gMsgCompose.compFields.references, "<alt>");
  const voll = win("<neu>");
  o.restoreHeaders(voll);
  assert.equal(voll.gMsgCompose.compFields.references, "<neu>");
  assert.doesNotThrow(() => o.restoreHeaders({}));
});

test("Später senden: Merkmale werden geleert", () => {
  const { o } = hol("SendLater");
  const props = { "x-halo-send-at": "5", "x-halo-scheduled": "5 k" };
  o.unmark(hdr(props));
  assert.deepEqual(props, { "x-halo-send-at": "", "x-halo-scheduled": "" });
});

test("Später senden: Auftrag über die Kennung, sonst über die Message-ID, nie über eine leere", () => {
  const { o } = hol("SendLater");
  const eins = { id: "k1", messageId: "a@b" }, zwei = { id: "k2", messageId: "" };
  o.jobs = new Map([["k1", eins], ["k2", zwei]]);
  assert.equal(o.jobFor(hdr({ "x-halo-scheduled": "7 k2" })), zwei);
  assert.equal(o.jobFor(hdr({}, { messageId: "a@b" })), eins);
  assert.equal(o.jobFor(hdr({}, { messageId: "" })), null);
  o.jobs = null;
  assert.equal(o.jobFor(hdr({ "x-halo-scheduled": "7 k1" })), null);
});

test("Später senden: Entwurf einer früheren Fassung nur ohne Kennung, ohne Auftrag und mit Sendezeit", () => {
  const { o } = hol("SendLater");
  o.jobs = new Map();
  const alt = props => o.altAt(hdr(props, { messageId: "x@y", flags: 0 }));
  assert.equal(alt({ "x-halo-send-at": "1000" }), 1000);
  assert.equal(alt({ "x-halo-send-at": "1000", "x-halo-scheduled": "1000 k" }), 0);
  assert.equal(alt({}), 0);
  o.jobs.set("k", { id: "k", messageId: "x@y" });
  assert.equal(alt({ "x-halo-send-at": "1000" }), 0);
});

test("Später senden: Nachweise werden je Stand der Einstellung nur einmal zerlegt", () => {
  const { l, o } = hol("SendLater");
  l.prefs.set("extensions.mailcards.sendLaterProof", JSON.stringify({ ids: ["a"], told: [], altPending: ["imap://x/Drafts"] }));
  const eins = o.proofIndex();
  assert.equal(eins.ids.has("a"), true);
  assert.equal(o.proofIndex(), eins);
  l.prefs.set("extensions.mailcards.sendLaterProof", JSON.stringify({ ids: ["b"], told: [], altPending: [] }));
  assert.equal(o.proofIndex().ids.has("b"), true);
  l.prefs.set("extensions.mailcards.sendLaterProof", "");
  assert.equal(o.proofIndex().pending, "all");
});

test("Später senden: signierte und verschlüsselte Mails erkannt, gewöhnliche nicht", () => {
  const { o } = hol("SendLater");
  for (const typ of ["multipart/signed", "multipart/encrypted", "application/pkcs7-mime", "application/x-pkcs7-mime"]) {
    assert.equal(o.sealed(`Content-Type: ${typ}; x=1\r\n\r\nText`), true, typ);
  }
  assert.equal(o.sealed("Content-Type: text/plain\r\n\r\n-----BEGIN PGP MESSAGE-----\r\n"), true);
  assert.equal(o.sealed("Content-Type: text/plain\r\n\r\nContent-Type: multipart/signed steht nur im Text"), false);
});

test("Später senden: das Datum im Kopf wird die geplante Zeit (samt Folgezeile), der Text bleibt", () => {
  const at = Date.UTC(2027, 0, 1, 7, 0, 0);
  const roh = "Date: Thu, 31 Dec 2026 10:00:00 +0100\r\n (CET)\r\nSubject: x\r\n\r\nDate: bleibt\r\n";
  const utc = hol("SendLater", { prefs: { "mail.sanitize_date_header": true } }).o.withDate(roh, at);
  assert.equal(utc, "Date: Fri, 01 Jan 2027 07:00:00 +0000\r\nSubject: x\r\n\r\nDate: bleibt\r\n");
  const orts = hol("SendLater").o.withDate(roh, at);
  assert.equal(Date.parse(/^Date: (.*)\r$/m.exec(orts)[1]), at);
  const signiert = "Date: alt\r\nContent-Type: multipart/signed\r\n\r\nx";
  assert.equal(hol("SendLater").o.withDate(signiert, at), signiert);
});

test("Erinnern: „Heute Abend“ nur vor 20 Uhr, „Nächste Woche“ ist der nächste Montag 8 Uhr", () => {
  const { l, o } = hol("Remind");
  const um = text => {
    const fest = new Date(text).getTime();
    l.context.__fest = fest;
    vm.runInContext("Date = class extends (globalThis.__D ??= Date) { constructor(...a) { super(...(a.length ? a : [__fest])); } };", l.context);
    return o.choices();
  };
  const zeit = d => `${d.getDate()}.${d.getMonth() + 1}. ${d.getHours()}:${d.getMinutes()}`;
  // 4.1.2027 ist ein Montag: nicht derselbe Tag, sondern eine Woche später
  const montag = um("2027-01-04T19:30:00");
  assert.deepEqual(Array.from(montag, c => c[0]), ["Remind Me in 1 Hour", "Remind Me Tonight", "Remind Me Tomorrow", "Remind Me Next Week"]);
  assert.deepEqual(Array.from(montag, c => zeit(c[1])), ["4.1. 20:30", "4.1. 21:0", "5.1. 8:0", "11.1. 8:0"]);
  const sonntag = um("2027-01-03T20:00:00");
  assert.deepEqual(Array.from(sonntag, c => zeit(c[1])), ["3.1. 21:0", "4.1. 8:0", "4.1. 8:0"]);
});

test("Nachfassen: ausgeblendete Hinweise, höchstens 300, kaputte Einstellung zählt als leer", () => {
  const { l, o } = hol("FollowUp");
  o.invalidate = () => {};
  l.prefs.set("extensions.mailcards.followUpDismissed", "kein JSON");
  assert.equal(o.dismissed().size, 0);
  for (let i = 0; i < 305; i++) {
    o.dismiss(`m${i}`);
  }
  assert.equal(o.dismissed().size, 300);
  assert.equal(o.dismissed().has("m4"), false);
  assert.equal(o.dismissed().has("m304"), true);
});

test("Codes: „code“ zählt auch zusammengesetzt, „Sultan“ und Verhaltenskodex nicht", () => {
  const { o: words } = hol("codeWords");
  assert.equal(words("Ihr Code: 123456").length, 1);
  assert.equal(words("Sultan 123456").length, 0);
  assert.equal(words("Code of Conduct").length, 0);
});

test("Codes: Jahreszahlen, Telefonnummern und Beträge sind keine Kandidaten", () => {
  const { o: cand } = hol("codeCandidates");
  const codes = line => Array.from(cand(line), c => c.code);
  assert.deepEqual(codes("Code 482913"), ["482913"]);
  assert.deepEqual(codes("Code 123 456"), ["123456"]);
  assert.deepEqual(codes("im Jahr 2027"), []);
  assert.deepEqual(codes("Tel. 555-0199"), []);
  assert.deepEqual(codes("€ 4829"), []);
});
