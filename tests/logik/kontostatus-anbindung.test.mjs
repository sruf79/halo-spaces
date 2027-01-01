// Warndreieck: Anbindung an Thunderbird (KontoStatus.start/stop, Rückrufe, Abruf, Kontingent) mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const j = x => JSON.parse(JSON.stringify(x));

function dienst() {
  const g = lade();
  const c = g.context;
  const prot = [];
  const dienste = {};
  c.ChromeUtils.generateQI = () => () => {};
  class Imap {}
  c.Ci = { nsIMsgMailNewsUrl: {}, nsIMsgImapMailFolder: Imap,
    nsITransportSecurityInfo: { ERROR_TRUST: 1, ERROR_DOMAIN: 2, ERROR_TIME: 3 } };
  c.Services.obs.addObserver = (o, t) => { prot.push("+" + t); dienste.beobachter = o; };
  c.Services.obs.removeObserver = (_, t) => prot.push("-" + t);
  c.Services.io.offline = false;
  c.Services.io.manageOfflineStatus = true;
  const MailServices = vm.runInContext("MailServices", c);
  MailServices.mailSession = {
    addUserFeedbackListener: f => { dienste.feedback = f; prot.push("+feedback"); },
    removeUserFeedbackListener: () => { prot.push("-feedback"); throw new Error("schon weg"); },
  };
  MailServices.accounts = {
    addIncomingServerListener: h => { dienste.konten = h; prot.push("+konten"); },
    removeIncomingServerListener: () => prot.push("-konten"),
    getIncomingServer: k => { if (k == "weg") throw new Error("x"); return k == "s1" ? { type: "imap" } : null; },
    findServerByURI: () => ({ key: "s1" }),
  };
  const KontoStatus = vm.runInContext("KontoStatus", c);
  KontoStatus.vorlagen = [{ art: "verbindung", vorlage: "Failed to connect to server %S." }];
  return { c, Imap, prot, dienste, KontoStatus };
}

// Adresse eines Abrufs: merkt den Hörer, ende(status) meldet das Ende
function adresse(prot) {
  const u = {
    QueryInterface: () => u,
    RegisterListener: h => (u.hoerer = h),
    UnRegisterListener: () => prot.push("abgemeldet"),
    ende: status => u.hoerer.OnStopRunningUrl(u, status),
  };
  return u;
}

test("start meldet alles einmal an, stop alles ab, auch wenn ein Schritt wirft", () => {
  const { prot, KontoStatus } = dienst();
  KontoStatus.stop();
  assert.deepEqual(prot, []);
  KontoStatus.start();
  KontoStatus.start();
  assert.deepEqual(prot, ["+feedback", "+network:offline-status-changed", "+server-connection-succeeded", "+konten"]);
  assert.equal(KontoStatus.offline, null);
  KontoStatus.beobachten(() => {});
  prot.length = 0;
  KontoStatus.stop();
  assert.deepEqual(prot, ["-feedback", "-network:offline-status-changed", "-server-connection-succeeded", "-konten"]);
  assert.equal(KontoStatus.hoerer.size, 0);
  KontoStatus.stop();
  assert.equal(prot.length, 4);
});

test("Rückrufe: onAlert, onCertError, Verbindung, Offline-Wechsel und gelöschtes Konto", () => {
  const { c, prot, dienste, KontoStatus } = dienst();
  KontoStatus.start();
  assert.equal(dienste.feedback.onAlert("Failed to connect to server a.example.", "s1"), false);
  assert.equal(KontoStatus.zustand("s1", "imap").art, "verbindung");
  dienste.feedback.onCertError({ overridableErrorCategory: 3, serverCert: { validity: { notBefore: 0, notAfter: 1000 } } }, { host: "a.example" }, "s1");
  assert.equal(KontoStatus.zustand("s1", "imap").art, "zertifikat");
  dienste.konten.onServerUnloaded({ key: "s1" });
  assert.equal(KontoStatus.zustand("s1", "imap"), null);
  KontoStatus.setzeFehler("s1", "anmeldung", {});
  const u = adresse(prot);
  dienste.beobachter.observe(u, "server-connection-succeeded");
  u.ende(0x80004005);
  assert.equal(KontoStatus.zustand("s1", "imap").art, "anmeldung");
  c.Services.io.offline = true;
  dienste.beobachter.observe(null, "network:offline-status-changed");
  assert.equal(KontoStatus.zustand("s1", "imap").art, "offline");
});

test("nachAbruf: meldet den Status einmal und hängt sich ab, ein Fehler darin bleibt folgenlos; ohne Adresse nichts", () => {
  const { prot, KontoStatus } = dienst();
  KontoStatus.nachAbruf(null, () => assert.fail());
  KontoStatus.nachAbruf("mailbox://x", () => assert.fail());
  const u = adresse(prot);
  const gesehen = [];
  KontoStatus.nachAbruf(u, s => { gesehen.push(s); throw new Error("x"); });
  u.ende(7);
  assert.deepEqual(gesehen, [7]);
  assert.deepEqual(prot, ["abgemeldet"]);
});

test("kontingentLesen: nur IMAP-Ordner, Fehler beim Lesen ergeben null", () => {
  const { Imap, KontoStatus } = dienst();
  assert.equal(KontoStatus.kontingentLesen({}), null);
  const voll = Object.assign(new Imap(), { server: { key: "s2" }, getQuota: () => [{ name: "STORAGE", usage: 99, limit: 100 }] });
  assert.equal(KontoStatus.kontingentLesen(voll).stufe, "voll");
  assert.equal(KontoStatus.voll.get("s2").prozent, 99);
  const kaputt = Object.assign(new Imap(), { server: { key: "s3" }, getQuota: () => { throw new Error("x"); } });
  assert.equal(KontoStatus.kontingentLesen(kaputt), null);
});

test("typVon, setzeFehler und melden: unbekanntes Konto null, fremde Arten zählen nicht, ein werfender Hörer hält die übrigen nicht auf", () => {
  const { c, KontoStatus } = dienst();
  assert.equal(KontoStatus.typVon("s1"), "imap");
  assert.equal(KontoStatus.typVon("s9"), null);
  assert.equal(KontoStatus.typVon("weg"), null);
  const gemeldet = [];
  KontoStatus.beobachten(() => { throw new Error("x"); });
  const ab = KontoStatus.beobachten(k => gemeldet.push(k));
  KontoStatus.setzeFehler("s1", "offline", {});
  KontoStatus.setzeFehler("s1", "voll", {});
  KontoStatus.setzeFehler("", "anmeldung", {});
  assert.deepEqual(gemeldet, []);
  KontoStatus.setzeFehler("s1", "anmeldung", {});
  assert.deepEqual(j(gemeldet), ["s1"]);
  ab();
  KontoStatus.melden();
  assert.equal(gemeldet.length, 1);
  assert.equal(vm.runInContext("kalenderZustand", c)({ getProperty: () => { throw new Error("x"); } }), null);
});
