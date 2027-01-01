// Später senden: liegen gebliebene Mails im Postausgang erneut anstoßen (Board UxaNY): Abstand, höchstens ein
// erneuter Anstoß je Mail, „Queued“ zählt nicht, offline und laufender Versand halten auf
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { outboxRetryPick: pick, SEND_OUTBOX_RETRY } = lade();
const outboxRetryPick = a => [...pick(a)]; // (Feld aus dem vm-Kontext: für deepEqual kopieren)
const basis = () => ({ now: 10 * SEND_OUTBOX_RETRY, kicked: 0, offline: false, sending: false, copying: false,
  mails: [{ id: "a", queued: false }], kicks: new Map() });

test("liegen gebliebene Mail ohne Queued: Anstoß", () => {
  assert.deepEqual(outboxRetryPick(basis()), ["a"]);
});

test("Abstand: vor Ablauf von 5 Minuten kein Anstoß, danach wieder möglich", () => {
  const b = basis();
  b.kicked = b.now - SEND_OUTBOX_RETRY + 1;
  assert.deepEqual(outboxRetryPick(b), []);
  b.kicked = b.now - SEND_OUTBOX_RETRY;
  assert.deepEqual(outboxRetryPick(b), ["a"]);
});

test("höchstens ein erneuter Anstoß je Message-ID", () => {
  const b = basis();
  b.kicks.set("a", 1);
  assert.deepEqual(outboxRetryPick(b), []);
});

test("neue Mail neben einer schon angestoßenen: beide, die neue ist der Grund", () => {
  const b = basis();
  b.mails.push({ id: "b", queued: false });
  b.kicks.set("a", 1);
  assert.deepEqual(outboxRetryPick(b), ["a", "b"]);
});

test("zurückgehaltene Mails (Queued) zählen nie", () => {
  const b = basis();
  b.mails = [{ id: "q", queued: true }];
  assert.deepEqual(outboxRetryPick(b), []);
});

test("offline, laufender Versand, laufendes Kopieren: kein Anstoß", () => {
  for (const k of ["offline", "sending", "copying"]) {
    assert.deepEqual(outboxRetryPick({ ...basis(), [k]: true }), [], k);
  }
});

test("leerer Postausgang: kein Anstoß", () => {
  assert.deepEqual(outboxRetryPick({ ...basis(), mails: [] }), []);
});

// Der Prüfer selbst (SendLater.check): echter Weg bis zu Thunderbirds Versanddienst, ohne retryOutbox im Test aufzurufen.
// Im Postausgang liegt eine Mail; faellig: dazu ein fälliger Entwurf. anstoesse zählt die Aufrufe des Versanddienstes
function prueferAufbau({ flags = 0, faellig = false } = {}) {
  const proof = { ids: faellig ? ["neu@example.invalid"] : [], told: [], altPending: [] };
  const { SendLater, context } = lade({ prefs: { "extensions.mailcards.sendLaterProof": JSON.stringify(proof) } });
  context.Services.io.offline = false;
  Object.assign(context.Ci.nsMsgMessageFlags, { Expunged: 0x8, Queued: 0x800, IMAPDeleted: 0x200000 });
  Object.assign(context.Ci.nsMsgFolderFlags, { Queue: 0x800, Drafts: 0x400 });
  const outbox = { URI: "mailbox://nobody@Local%20Folders/Unsent%20Messages", getTotalMessages: () => 1,
    msgDatabase: { enumerateMessages: () => [{ messageId: "liegt@example.invalid", flags }] } };
  context.MailServices.accounts.localFoldersServer = { rootFolder: { getFolderWithFlags: f => (f == 0x800 ? outbox : null) } };
  const z = { anstoesse: 0 };
  const dienst = { sendingMessages: false, QueryInterface: () => dienst, onMessageAdded: ordner => { z.anstoesse += ordner == outbox ? 1 : 0; } };
  context.Cc["@mozilla.org/messengercompose/sendlater;1"] = { getService: () => dienst };
  const props = { "x-halo-send-at": String(Date.now() - 1000) };
  const entwuerfe = faellig ? [{ flags: 0, messageId: "neu@example.invalid", author: "halo@example.invalid",
    getStringProperty: k => props[k] ?? "", setStringProperty: (k, v) => { props[k] = v; } }] : [];
  const ordner = { URI: "mailbox://halo@example.invalid/Drafts", server: { type: "none" },
    msgDatabase: { enumerateMessages: () => [...entwuerfe] }, deleteMessages: () => entwuerfe.splice(0) };
  SendLater.draftFolders = async () => [ordner];
  SendLater.clearCopies = async () => {};
  SendLater.ownAddresses = () => new Set(["halo@example.invalid"]);
  SendLater.queueWithoutHeader = async () => true;
  SendLater.jobs = new Map();
  return { SendLater, context, z };
}

test("Prüfer: liegt eine Mail im Postausgang und ist nichts fällig, stößt check() den Versand an, je Mail nur einmal", async () => {
  const { SendLater, z } = prueferAufbau();
  await SendLater.check();
  assert.equal(z.anstoesse, 1);
  SendLater.kicked = 0; // Abstand vorbei
  await SendLater.check();
  assert.equal(z.anstoesse, 1);
});

test("Prüfer: auch nach einem Fehler in der Runde stößt check() den Versand an", async () => {
  const { SendLater, z } = prueferAufbau();
  SendLater.draftFolders = async () => {
    throw new Error("Ordner nicht lesbar");
  };
  await SendLater.check();
  assert.equal(z.anstoesse, 1);
});

test("Prüfer: eine eben abgelegte fällige Mail löst genau einen Anstoß aus, die nächste Runde hält den Abstand ein", async () => {
  const { SendLater, z } = prueferAufbau({ faellig: true });
  await SendLater.check();
  assert.equal(z.anstoesse, 1);
  await SendLater.check();
  assert.equal(z.anstoesse, 1);
  SendLater.kicked = 0; // Abstand vorbei: die liegen gebliebene Mail bekommt ihren erneuten Anstoß
  await SendLater.check();
  assert.equal(z.anstoesse, 2);
});

test("Prüfer: offline und bei zurückgehaltener Mail (Queued) kein Anstoß", async () => {
  const a = prueferAufbau();
  a.context.Services.io.offline = true;
  await a.SendLater.check();
  assert.equal(a.z.anstoesse, 0);
  const b = prueferAufbau({ flags: 0x800 });
  await b.SendLater.check();
  assert.equal(b.z.anstoesse, 0);
});
