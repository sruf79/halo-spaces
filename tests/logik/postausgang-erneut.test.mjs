// Später senden: liegen gebliebene Mails im Postausgang erneut anstoßen (Board UxaNY): höchstens ein erneuter Versuch
// je Mail und Programmlauf, höchstens zwei Fehlerfenster je Mail, nie eine Mail, die vielleicht schon draußen ist;
// Abstand, „Queued“ zählt nicht, offline und laufender Versand halten auf
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { outboxRetryPick: pick, SEND_OUTBOX_RETRY } = lade();
const outboxRetryPick = a => [...pick(a)]; // (Feld aus dem vm-Kontext: für deepEqual kopieren)
const basis = () => ({ now: 10 * SEND_OUTBOX_RETRY, kicked: 0, offline: false, sending: false, copying: false,
  mails: [{ id: "a", queued: false }], kicks: new Map(), fails: new Map([["a", { n: 1, at: 0, sure: true }]]), seen: new Map([["a", 0]]) });

test("sicher gescheiterte Mail ohne Queued: Anstoß", () => {
  assert.deepEqual(outboxRetryPick(basis()), ["a"]);
});

test("Abstand: vor Ablauf von 5 Minuten seit Anstoß und Fehler kein Anstoß, danach wieder möglich", () => {
  const b = basis();
  b.kicked = b.now - SEND_OUTBOX_RETRY + 1;
  assert.deepEqual(outboxRetryPick(b), []);
  b.kicked = b.now - SEND_OUTBOX_RETRY;
  assert.deepEqual(outboxRetryPick(b), ["a"]);
  b.fails.get("a").at = b.now - SEND_OUTBOX_RETRY + 1;
  assert.deepEqual(outboxRetryPick(b), []);
});

test("höchstens ein erneuter Anstoß je Message-ID", () => {
  const b = basis();
  b.kicks.set("a", 1);
  assert.deepEqual(outboxRetryPick(b), []);
});

test("neue gescheiterte Mail neben einer schon angestoßenen: nur die neue", () => {
  const b = basis();
  b.mails.push({ id: "b", queued: false });
  b.fails.set("b", { n: 1, at: 0, sure: true });
  b.kicks.set("a", 1);
  assert.deepEqual(outboxRetryPick(b), ["b"]);
});

test("vielleicht schon zugestellt oder ohne bekannten Versuch: nie angestoßen", () => {
  const b = basis();
  b.fails.get("a").sure = false;
  assert.deepEqual(outboxRetryPick(b), []);
  b.fails.clear();
  assert.deepEqual(outboxRetryPick(b), []);
});

test("eben abgelegte Mail (Thunderbird sendet sie gleich selbst): warten, statt sie dabei zurückzuhalten", () => {
  const b = basis();
  b.mails.push({ id: "neu", queued: false });
  assert.deepEqual(outboxRetryPick(b), []);
  b.seen.set("neu", b.now - 1000);
  assert.deepEqual(outboxRetryPick(b), []);
  b.seen.set("neu", 0);
  assert.deepEqual(outboxRetryPick(b), ["a"]);
});

test("zurückgehaltene Mails (Queued) zählen nie", () => {
  const b = basis();
  b.mails[0].queued = true;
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

// Der Prüfer selbst (SendLater.check) samt Lauscher aus sendErrors(): echter Weg bis zu Thunderbirds Versanddienst.
// Der nachgebildete Dienst arbeitet wie nsMsgSendLater: Anstoß → Liste aller Mails ohne „Queued“ → onStartSending → je
// Mail onMessageStartSending, dann gelöscht oder onMessageSendError. Was der SMTP-Server tut, steht je Mail in antwort:
//   "netz" (keine Verbindung), "nein" (nach dem Ende der Mail abgelehnt), "ja",
//   "stumm" (Mail angenommen, Bestätigung verloren), "klebt" (angenommen, Löschen aus dem Postausgang scheitert)
const QUEUED = 0x800;
function aufbau({ faellig = false, smtp = "smtp", konten = [], ohneSmtpKlasse = false } = {}) {
  const proof = { ids: faellig ? ["neu@example.invalid"] : [], told: [], altPending: [] };
  const { SendLater, context } = lade({ prefs: { "extensions.mailcards.sendLaterProof": JSON.stringify(proof) } });
  const { sendErrors } = vm.runInContext("EnhancerMailliste.prototype", context);
  context.Services.io.offline = false;
  Object.assign(context.Ci.nsMsgMessageFlags, { Expunged: 0x8, Queued: QUEUED, IMAPDeleted: 0x200000 });
  Object.assign(context.Ci.nsMsgFolderFlags, { Queue: 0x800, Drafts: 0x400 });
  Object.assign(context.Cr, { NS_ERROR_ABORT: 0x80004004 });
  let jetzt = Date.now();
  context.Date = class extends Date {
    static now() {
      return jetzt;
    }
  };
  const mails = [], versuche = {}, fenster = {}, beimServer = {}, antwort = {};
  const lege = (id, wie, flags = 0) => {
    const props = {};
    mails.push({ messageId: id, flags, props, getStringProperty: k => props[k] ?? "", setStringProperty: (k, v) => { props[k] = v; },
      orFlags(f) { this.flags |= f; }, andFlags(f) { this.flags &= f; } });
    antwort[id] = wie;
  };
  const outbox = { URI: "mailbox://nobody@Local%20Folders/Unsent%20Messages", getTotalMessages: () => mails.length,
    msgDatabase: { enumerateMessages: () => [...mails] } };
  context.MailServices.accounts.localFoldersServer = { rootFolder: { getFolderWithFlags: f => (f == 0x800 ? outbox : null) } };
  context.MailServices.accounts.allServers = konten.map(type => ({ type }));
  context.MailServices.outgoingServer = { getServerByIdentity: () => ({ type: smtp }) };
  class SmtpClient {
    end() {}
    _actionStream() {}
  }
  const vorher = { end: SmtpClient.prototype.end, antwort: SmtpClient.prototype._actionStream };
  const modul = context.ChromeUtils.importESModule;
  context.ChromeUtils.importESModule = name => (name.endsWith("/SmtpClient.sys.mjs") ? (ohneSmtpKlasse ? {} : { SmtpClient }) : modul(name));
  const z = { anstoesse: 0 };
  let lauscher = null, gestellt = false;
  const dienst = { sendingMessages: false, QueryInterface: () => dienst, addListener: l => { lauscher = l; }, removeListener() {},
    onMessageAdded: ordner => { z.anstoesse += ordner == outbox ? 1 : 0; gestellt = true; } };
  context.Cc["@mozilla.org/messengercompose/sendlater;1"] = { getService: () => dienst };
  // Thunderbirds Zeitgeber läuft ab; vonHand: „Send“ des Nutzers, auch zurückgehaltene
  const sende = (vonHand = false) => {
    if (!gestellt && !vonHand) {
      return;
    }
    gestellt = false;
    const liste = mails.filter(m => vonHand || !(m.flags & QUEUED));
    lauscher.onStartSending(liste.length);
    for (const m of liste) {
      const id = m.messageId, wie = antwort[id], client = new SmtpClient();
      lauscher.onMessageStartSending(1, liste.length, m, {});
      versuche[id] = (versuche[id] || 0) + 1;
      if (wie != "netz") {
        client.end();
      }
      if (wie == "nein") {
        client._actionStream({ statusCode: 554, success: false });
      } else if (wie == "ja" || wie == "klebt") {
        client._actionStream({ statusCode: 250, success: true });
      }
      if (["ja", "klebt", "stumm"].includes(wie)) {
        beimServer[id] = (beimServer[id] || 0) + 1;
      }
      if (wie == "ja") {
        mails.splice(mails.indexOf(m), 1);
      } else if (wie != "klebt") {
        fenster[id] = (fenster[id] || 0) + 1;
        lauscher.onMessageSendError(1, m, 0x80004005, null);
      }
    }
  };
  const props = { "x-halo-send-at": String(jetzt - 1000) };
  const entwuerfe = faellig ? [{ flags: 0, messageId: "neu@example.invalid", author: "halo@example.invalid",
    getStringProperty: k => props[k] ?? "", setStringProperty: (k, v) => { props[k] = v; } }] : [];
  const ordner = { URI: "mailbox://halo@example.invalid/Drafts", server: { type: "none" },
    msgDatabase: { enumerateMessages: () => [...entwuerfe] }, deleteMessages: () => entwuerfe.splice(0) };
  SendLater.draftFolders = async () => [ordner];
  SendLater.clearCopies = async () => {};
  SendLater.ownAddresses = () => new Set(["halo@example.invalid"]);
  SendLater.queueWithoutHeader = async () => {
    lege("neu@example.invalid", "netz");
    return true;
  };
  SendLater.jobs = new Map();
  const halo = { outboxCheck() {}, showSendError: async () => {}, restorers: [] };
  assert.equal(sendErrors.call(halo), true);
  // der Nutzer sendet etwas: Thunderbird stößt selbst an
  const neueMail = (id, wie) => {
    lege(id, wie);
    gestellt = true;
    sende();
  };
  const runde = async (minuten = 6) => {
    jetzt += minuten * 60 * 1000;
    await SendLater.check();
    sende();
    clearTimeout(SendLater.holdTimer);
  };
  const queued = id => !!(mails.find(m => m.messageId == id).flags & QUEUED);
  return { SendLater, context, z, mails, versuche, fenster, beimServer, antwort, lege, sende, neueMail, runde, queued, halo, SmtpClient, vorher };
}

test("Prüfer: gescheiterte Mail wird nach frühestens 5 Minuten genau einmal erneut versucht", async () => {
  for (const wie of ["netz", "nein"]) {
    const a = aufbau();
    a.neueMail("a", wie);
    await a.runde(1);
    assert.equal(a.versuche.a, 1, wie);
    await a.runde();
    assert.equal(a.versuche.a, 2, wie);
    await a.runde();
    await a.runde();
    assert.equal(a.versuche.a, 2, wie);
    assert.equal(a.fenster.a, 2, wie);
  }
});

test("Prüfer: zweiter Versuch gelingt, Mail genau einmal beim Server", async () => {
  const a = aufbau();
  a.neueMail("a", "nein");
  a.antwort.a = "ja";
  await a.runde();
  await a.runde();
  assert.equal(a.beimServer.a, 1);
  assert.equal(a.mails.length, 0);
});

test("Auflage: höchstens ein erneuter Versuch und zwei Fehlerfenster je Mail, auch wenn weitere Mails hängen bleiben oder gesendet werden", async () => {
  const a = aufbau();
  a.neueMail("alt", "netz");
  await a.runde();
  assert.equal(a.versuche.alt, 2);
  a.neueMail("neu", "netz");
  await a.runde();
  assert.equal(a.versuche.neu, 2, "die alte sperrt die neue nicht");
  a.neueMail("gut", "ja");
  await a.runde();
  assert.deepEqual([a.versuche.alt, a.fenster.alt, a.versuche.neu, a.fenster.neu, a.beimServer.gut], [2, 2, 2, 2, 1]);
});

test("nach zwei Versuchen: „Send“ von Hand sendet die Mail trotzdem; Abbau und nächster Start geben sie frei", async () => {
  const a = aufbau();
  a.neueMail("a", "netz");
  await a.runde();
  assert.equal(a.queued("a"), true);
  a.SendLater.releaseOutbox(true);
  assert.equal(a.queued("a"), false);
  const b = aufbau();
  b.neueMail("a", "netz");
  await b.runde();
  b.antwort.a = "ja";
  b.sende(true);
  assert.equal(b.beimServer.a, 1);
  const c = aufbau();
  c.lege("frueher", "netz", QUEUED);
  c.mails[0].props["x-halo-hold"] = "1";
  c.lege("fremd", "netz", QUEUED);
  await c.runde();
  assert.deepEqual([c.queued("frueher"), c.queued("fremd")], [false, true]);
});

test("kein Doppelversand: angenommen, aber Bestätigung verloren – kein Anstoß, auch nicht neben einer sicher gescheiterten", async () => {
  const a = aufbau();
  a.neueMail("stumm", "stumm");
  await a.runde();
  assert.equal(a.beimServer.stumm, 1);
  const b = aufbau();
  b.lege("stumm", "stumm");
  b.neueMail("sicher", "netz");
  await b.runde();
  assert.deepEqual([b.beimServer.stumm, b.versuche.sicher], [1, 2]);
  assert.equal(b.queued("stumm"), false, "nach dem Anstoß wieder frei");
});

test("kein Doppelversand: gesendet, aber Löschen aus dem Postausgang gescheitert – kein Anstoß, auch nicht nach einem früheren Fehler", async () => {
  const a = aufbau();
  a.neueMail("klebt", "klebt");
  await a.runde();
  assert.equal(a.beimServer.klebt, 1);
  const b = aufbau();
  b.neueMail("klebt", "netz");
  b.antwort.klebt = "klebt";
  b.neueMail("andere", "netz"); // Thunderbird sendet dabei beide
  await b.runde();
  await b.runde();
  assert.deepEqual([b.beimServer.klebt, b.versuche.andere], [1, 2]);
});

test("kein Doppelversand: Rest eines früheren Programmlaufs, anderer Server als SMTP, Newsgroup-Konto oder unbekannte SMTP-Klasse – kein Anstoß", async () => {
  const a = aufbau();
  a.lege("rest", "ja");
  await a.runde();
  await a.runde();
  assert.equal(a.z.anstoesse, 0);
  for (const o of [{ smtp: "ews" }, { konten: ["imap", "nntp"] }, { ohneSmtpKlasse: true }]) {
    const b = aufbau(o);
    b.neueMail("a", "netz");
    await b.runde();
    assert.equal(b.versuche.a, 1, JSON.stringify(o));
  }
});

test("vom Nutzer abgebrochener Versand wird nicht von selbst wiederholt", async () => {
  const a = aufbau();
  a.lege("a", "netz");
  a.SendLater.outboxBegan(a.mails[0], {});
  a.SendLater.outboxFailed(a.mails[0], 0x80004004);
  await a.runde();
  assert.equal(a.z.anstoesse, 0);
});

test("Abbau: die Stellen in Thunderbirds SMTP-Klasse sind wieder im Original", () => {
  const a = aufbau();
  assert.notEqual(a.SmtpClient.prototype.end, a.vorher.end);
  a.halo.restorers.forEach(f => f());
  assert.equal(a.SmtpClient.prototype.end, a.vorher.end);
  assert.equal(a.SmtpClient.prototype._actionStream, a.vorher.antwort);
});

test("Prüfer: auch nach einem Fehler in der Runde stößt check() den Versand an", async () => {
  const a = aufbau();
  a.neueMail("a", "netz");
  a.SendLater.draftFolders = async () => {
    throw new Error("Ordner nicht lesbar");
  };
  await a.runde();
  assert.equal(a.z.anstoesse, 1);
});

test("Prüfer: eine eben abgelegte fällige Mail löst genau einen Anstoß aus, die nächste Runde hält den Abstand ein", async () => {
  const a = aufbau({ faellig: true });
  await a.runde(0);
  assert.equal(a.z.anstoesse, 1);
  await a.runde(1);
  assert.equal(a.z.anstoesse, 1);
  await a.runde(); // Abstand vorbei: die liegen gebliebene Mail bekommt ihren erneuten Anstoß
  assert.equal(a.z.anstoesse, 2);
  await a.runde();
  assert.equal(a.z.anstoesse, 2);
});

test("Prüfer: offline und bei zurückgehaltener Mail (Queued) kein Anstoß", async () => {
  const a = aufbau();
  a.neueMail("a", "netz");
  a.context.Services.io.offline = true;
  await a.runde();
  assert.equal(a.z.anstoesse, 0);
  const b = aufbau();
  b.lege("q", "netz", QUEUED);
  await b.runde();
  assert.equal(b.z.anstoesse, 0);
});
