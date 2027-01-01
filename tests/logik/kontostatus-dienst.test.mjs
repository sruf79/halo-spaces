// Warndreieck, Dienst (api/kontostatus.js): Muster aus Thunderbirds Vorlagen, Grenzfälle der reinen Hilfen, Melden an
// die Hörer, An- und Abmelden bei Thunderbird (Attrappen)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const plain = x => JSON.parse(JSON.stringify(x));
function dienst(opts) {
  const { context } = lade(opts);
  const d = Object.fromEntries(["KontoStatus", "kontoVorlageMuster", "kontoFehlerArt", "kontoZertifikatGrund", "kontoKontingent", "kontoGroesse",
    "kontoZustand", "kontoWarnInhalt", "kalenderZustand"].map(n => [n, vm.runInContext(n, context)]));
  context.log = () => {};
  const gemeldet = [];
  d.KontoStatus.beobachten(k => gemeldet.push(k));
  return { ...d, context, gemeldet };
}

test("Kontostatus-Dienst: Vorlage als Muster – Satzzeichen wörtlich, Leerraum beliebig, nur der ganze Text", () => {
  const { kontoVorlageMuster } = dienst();
  const m = kontoVorlageMuster(" Server %S (Port %S) antwortet nicht. Erneut? ");
  assert.ok(m.test("Server imap.a.com (Port 993) antwortet nicht. Erneut?"));
  assert.ok(m.test("Server imap.a.com (Port 993) antwortet\nnicht. Erneut?"), "Umbruch statt Leerzeichen");
  assert.ok(!m.test("Server imap.a.com (Port 993) antwortet nichtX Erneut?"), "Punkt ist kein Platzhalter");
  assert.ok(!m.test("Hinweis: Server imap.a.com (Port 993) antwortet nicht. Erneut?"), "Text davor");
  assert.ok(!m.test("Server imap.a.com (Port 993) antwortet nicht. Erneut? Ja"), "Text danach");
  assert.ok(!m.test("Server  (Port 993) antwortet nicht. Erneut?"), "leerer Platzhalter");
});

test("Kontostatus-Dienst: Vorlage mit nummerierten Platzhaltern in beliebiger Reihenfolge, auch mehrzeilig eingesetzt", () => {
  const { kontoVorlageMuster } = dienst();
  const m = kontoVorlageMuster("%2$S konnte sich bei %1$S nicht anmelden");
  assert.ok(m.test("anna konnte sich bei imap.a.com nicht anmelden"));
  assert.ok(m.test("anna\n(privat) konnte sich bei imap.a.com nicht anmelden"));
  // Vorlage ganz ohne Platzhalter
  assert.ok(kontoVorlageMuster("Keine Verbindung.").test("Keine Verbindung."));
  assert.ok(!kontoVorlageMuster("Keine Verbindung.").test("Keine Verbindung!"));
});

test("Kontostatus-Dienst: die erste passende Vorlage gewinnt, das Muster wird nur einmal gebaut", () => {
  const { kontoFehlerArt } = dienst();
  const v = [{ art: "anmeldung", vorlage: "Fehler bei %S." }, { art: "verbindung", vorlage: "Fehler bei %S." }];
  assert.equal(kontoFehlerArt(" Fehler bei a.com. ", v), "anmeldung");
  const muster = v[0].muster;
  assert.equal(kontoFehlerArt("Fehler bei b.com.", v), "anmeldung");
  assert.equal(v[0].muster, muster);
  assert.equal(v[1].muster, undefined);
  assert.equal(kontoFehlerArt(null, v), null);
  assert.equal(kontoFehlerArt("Fehler bei a.com.", []), null);
});

test("Kontostatus-Dienst: Zertifikat abgelaufen oder noch nicht gültig mit dem richtigen Datum", () => {
  const { kontoZertifikatGrund } = dienst();
  const tag = (j, m, d) => new Date(j, m, d, 12).getTime();
  const text = ms => new Intl.DateTimeFormat().format(new Date(ms));
  const g = { notBefore: tag(2027, 2, 1), notAfter: tag(2028, 2, 1) };
  assert.deepEqual(plain(kontoZertifikatGrund("time", "a.com", g, tag(2027, 0, 1))),
    { id: "cert-error-not-yet-valid", args: { hostname: "a.com", "not-before": text(g.notBefore) } });
  assert.deepEqual(plain(kontoZertifikatGrund("time", "a.com", g, tag(2029, 0, 1))),
    { id: "cert-error-expired", args: { hostname: "a.com", "not-after": text(g.notAfter) } });
  // genau am Ende: abgelaufen
  assert.equal(kontoZertifikatGrund("time", "a.com", g, g.notAfter).id, "cert-error-expired");
});

test("Kontostatus-Dienst: Kontingent über 100 %, Angaben als Text, Name in Kleinbuchstaben, leere Einträge", () => {
  const { kontoKontingent } = dienst();
  assert.deepEqual(plain(kontoKontingent([{ name: "storage", usage: "1200", limit: "1000" }])),
    { prozent: 120, belegt: 1200, gesamt: 1000, speicher: true, stufe: "voll" });
  assert.equal(kontoKontingent([null, undefined, {}, { name: "STORAGE" }]), null);
  // eigene Schwellen; „critical“ geht vor, wenn beide gleich sind
  const q = [{ name: "STORAGE", usage: 50, limit: 100 }];
  assert.equal(kontoKontingent(q, { show: 50, critical: 50 }).stufe, "voll");
  assert.equal(kontoKontingent(q, { show: 51, critical: 90 }).stufe, null);
  // sehr große Konten ohne Rundungsfehler
  assert.equal(kontoKontingent([{ name: "STORAGE", usage: 2 ** 52 - 1, limit: 2 ** 52 }]).prozent, 99);
});

test("Kontostatus-Dienst: Größe in KB, MB, GB an den Grenzen, nie negativ, Zahl in der Sprache", () => {
  const { kontoGroesse } = dienst();
  assert.deepEqual([0, 1023, 1024, 1024 ** 2, 2.5 * 1024 ** 2].map(n => kontoGroesse(n, "en-US")), ["0 KB", "1,023 KB", "1 MB", "1 GB", "2.5 GB"]);
  assert.deepEqual([-5, undefined, "x"].map(n => kontoGroesse(n, "en-US")), ["0 KB", "0 KB", "0 KB"]);
  assert.equal(kontoGroesse(1536, "de-DE"), "1,5 MB");
});

test("Kontostatus-Dienst: Zustand ohne Angaben, unbekannte Kontoart, leere Fehlerliste", () => {
  const { kontoZustand, kontoWarnInhalt } = dienst();
  assert.equal(kontoZustand("imap"), null);
  assert.equal(kontoZustand(null, { offline: "netz" }), null);
  assert.equal(kontoZustand("imap", { fehler: new Map() }), null);
  assert.equal(kontoZustand("rss", { voll: { stufe: "voll", prozent: 99 } }), null);
  // ohne Kontonamen kein „undefined“ im Satz
  assert.doesNotMatch(kontoWarnInhalt(kontoZustand("imap", { fehler: new Map([["verbindung", {}]]) }), undefined).zeile, /undefined|null/);
});

test("Kontostatus-Dienst: nur die drei Fehlerarten mit Konto zählen, alles andere meldet nichts", () => {
  const { KontoStatus, gemeldet } = dienst();
  KontoStatus.setzeFehler("", "verbindung", {});
  KontoStatus.setzeFehler("s1", "voll", {});
  KontoStatus.setzeFehler("s1", "offline", {});
  KontoStatus.setzeFehler("s1", "sonstwas", {});
  assert.equal(KontoStatus.fehler.size, 0);
  assert.deepEqual(gemeldet, []);
  KontoStatus.setzeFehler("s1", "anmeldung", { text: "x" });
  assert.deepEqual(gemeldet, ["s1"]);
});

test("Kontostatus-Dienst: gemeldet wird nur bei Änderung (Offline, Kontingent, Erfolg, gelöschtes Konto)", () => {
  const { KontoStatus, gemeldet } = dienst();
  KontoStatus.setzeOffline(null);
  KontoStatus.geglueckt("s1");
  KontoStatus.entfernt("s1");
  KontoStatus.kontingentMerken("s1", []);
  assert.deepEqual(gemeldet, []);
  KontoStatus.setzeOffline("netz");
  KontoStatus.setzeOffline("netz");
  KontoStatus.setzeOffline("gewaehlt");
  assert.deepEqual(gemeldet, [null, null]);
  gemeldet.length = 0;
  const q = usage => [{ name: "STORAGE", usage, limit: 1000 }];
  KontoStatus.kontingentMerken("s1", q(800));
  KontoStatus.kontingentMerken("s1", q(801)); // weiter 80 %
  KontoStatus.kontingentMerken("s1", q(960));
  KontoStatus.kontingentMerken("s1", []);
  assert.deepEqual(gemeldet, ["s1", "s1", "s1"]);
});

test("Kontostatus-Dienst: ein Hörer mit Fehler hält die übrigen nicht auf, Abmelden wirkt", () => {
  const { KontoStatus } = dienst();
  const a = [];
  KontoStatus.beobachten(() => {
    throw new Error("Fenster weg");
  });
  const ab = KontoStatus.beobachten(k => a.push(k));
  KontoStatus.melden("s1");
  KontoStatus.melden();
  ab();
  KontoStatus.melden("s2");
  assert.deepEqual(a, ["s1", null]);
});

test("Kontostatus-Dienst: Meldung ohne Konto setzt nichts, dieselbe mit Konto den Fehler", () => {
  const { KontoStatus, gemeldet } = dienst();
  KontoStatus.vorlagen = [{ art: "verbindung", vorlage: "Failed to connect to server %S." }];
  const text = "Failed to connect to server a.com.";
  for (const ohne of [null, undefined, ""]) {
    assert.ok(!KontoStatus.alert(text, ohne));
  }
  assert.equal(KontoStatus.fehler.size, 0);
  assert.deepEqual(gemeldet, []);
  assert.equal(KontoStatus.alert(text, "s1"), "verbindung");
  assert.deepEqual([...KontoStatus.fehler.keys()], ["s1"]);
  assert.equal(KontoStatus.fehler.get("s1").get("verbindung").text, text);
  assert.deepEqual(gemeldet, ["s1"]);
});

test("Kontostatus-Dienst: Kontingent nur von IMAP-Ordnern, ein Fehler beim Lesen lässt den alten Wert", () => {
  const { KontoStatus, context } = dienst();
  class Imap {
    constructor(q) { this.server = { key: "s1" }; this.q = q; }
    getQuota() {
      if (!this.q) throw new Error("NS_ERROR_FAILURE");
      return this.q;
    }
  }
  context.Ci = { nsIMsgImapMailFolder: Imap };
  assert.equal(KontoStatus.kontingentLesen(null), null);
  assert.equal(KontoStatus.kontingentLesen({}), null);
  assert.equal(KontoStatus.kontingentLesen({ server: { key: "s1" }, getQuota: () => assert.fail("kein IMAP-Ordner") }), null);
  assert.equal(KontoStatus.kontingentLesen(new Imap([{ name: "STORAGE", usage: 96, limit: 100 }])).prozent, 96);
  assert.equal(KontoStatus.kontingentLesen(new Imap(null)), null);
  assert.equal(KontoStatus.zustand("s1", "imap").art, "voll");
  assert.equal(KontoStatus.kontingentLesen(new Imap([{ name: "STORAGE", usage: 99, limit: 100 }])).stufe, "voll");
  assert.equal(KontoStatus.voll.get("s1").prozent, 99);
});

test("Kontostatus-Dienst: Kontoart aus Thunderbird, unbekanntes oder gelöschtes Konto ohne Zustand", () => {
  const { KontoStatus, context } = dienst();
  context.MailServices = vm.runInContext("MailServices = {}", context);
  context.MailServices.accounts = { getIncomingServer: k => {
    if (k == "weg") throw new Error("NS_ERROR_UNEXPECTED");
    return k == "s1" ? { type: "imap" } : null;
  } };
  KontoStatus.setzeOffline("netz");
  assert.equal(KontoStatus.zustand("s1").art, "offline");
  assert.equal(KontoStatus.zustand("s2"), null);
  assert.equal(KontoStatus.zustand("weg"), null);
});

test("Kontostatus-Dienst: Abruf ohne Adresse tut nichts, ein Fehler im Rückruf bleibt beim Dienst", () => {
  const { KontoStatus } = dienst();
  KontoStatus.nachAbruf(null, () => assert.fail("nie"));
  KontoStatus.nachAbruf({}, () => assert.fail("nie"));
  KontoStatus.nachAbruf("mailbox://x", () => assert.fail("nie"));
  KontoStatus.verbindungsVersuch(null, { QueryInterface: () => assert.fail("ohne Konto") });
  let hoerer = null;
  const u = { QueryInterface: () => u, RegisterListener: h => (hoerer = h), UnRegisterListener() {
    throw new Error("schon weg");
  } };
  let status = null;
  KontoStatus.nachAbruf(u, s => {
    status = s;
    throw new Error("im Rückruf");
  });
  assert.doesNotThrow(() => hoerer.OnStopRunningUrl(u, 7));
  assert.equal(status, 7);
  // sonst: einmal gemeldet und abgehängt
  const abgehaengt = [], gesehen = [];
  const v = { QueryInterface: () => v, RegisterListener: h => (hoerer = h), UnRegisterListener: h => abgehaengt.push(h) };
  KontoStatus.nachAbruf(v, s => {
    gesehen.push(s);
    throw new Error("im Rückruf");
  });
  hoerer.OnStopRunningUrl(v, 7);
  assert.deepEqual(gesehen, [7]);
  assert.equal(abgehaengt.length, 1);
  assert.equal(abgehaengt[0], hoerer);
});

// Thunderbirds Dienste als Attrappen, die sich die Anmeldungen merken
function thunderbird(d, { io = { offline: false, manageOfflineStatus: true } } = {}) {
  const da = { feedback: new Set(), obs: [], konten: new Set() };
  d.context.T = {
    accounts: { addIncomingServerListener: l => da.konten.add(l), removeIncomingServerListener: l => da.konten.delete(l), findServerByURI: () => null },
    mailSession: { addUserFeedbackListener: l => da.feedback.add(l), removeUserFeedbackListener: l => da.feedback.delete(l) },
  };
  vm.runInContext("MailServices = T", d.context);
  d.context.Ci = { nsITransportSecurityInfo: { ERROR_TRUST: 1, ERROR_DOMAIN: 2, ERROR_TIME: 3 } };
  d.context.Services.io = io;
  d.context.Services.obs = {
    addObserver: (o, t) => da.obs.push([o, t]),
    removeObserver: (o, t) => (da.obs = da.obs.filter(([a, b]) => a != o || b != t)),
  };
  return da;
}

test("Kontostatus-Dienst: start() meldet sich einmal an und liest Offline, stop() meldet alles ab, auch wenn ein Schritt scheitert", () => {
  const d = dienst();
  const { KontoStatus } = d;
  const io = { offline: true, manageOfflineStatus: true };
  const da = thunderbird(d, { io });
  KontoStatus.start();
  KontoStatus.start();
  assert.deepEqual([da.feedback.size, da.obs.length, da.konten.size], [1, 2, 1]);
  assert.equal(KontoStatus.offline, "netz");
  // Thunderbird meldet wieder online
  io.offline = false;
  KontoStatus.beobachter.observe(null, "network:offline-status-changed");
  assert.equal(KontoStatus.offline, null);
  KontoStatus.beobachter.observe(null, "etwas-anderes");
  d.context.T.mailSession.removeUserFeedbackListener = () => {
    throw new Error("NS_ERROR_FAILURE");
  };
  KontoStatus.stop();
  KontoStatus.stop();
  assert.deepEqual([da.obs.length, da.konten.size, KontoStatus.hoerer.size], [0, 0, 0]);
});

test("Kontostatus-Dienst: ohne Netz heißt „netz“, von Hand oder ohne Erkennung „gewählt“", () => {
  for (const [io, auto, soll] of [[{ offline: true, manageOfflineStatus: true }, true, "netz"], [{ offline: true, manageOfflineStatus: false }, true, "gewaehlt"],
    [{ offline: true, manageOfflineStatus: true }, false, "gewaehlt"], [{ offline: false, manageOfflineStatus: true }, true, null]]) {
    const d = dienst({ prefs: { "offline.autoDetect": auto } });
    d.context.Services.io = io;
    d.KontoStatus.offlineLesen();
    assert.equal(d.KontoStatus.offline, soll, JSON.stringify([io, auto]));
  }
});

test("Kontostatus-Dienst: Zertifikatsfehler von Thunderbird mit Grund, Server und Gültigkeit in Millisekunden", () => {
  const d = dienst();
  const { KontoStatus } = d;
  thunderbird(d);
  KontoStatus.start();
  const info = (kategorie, validity) => ({ overridableErrorCategory: kategorie, serverCert: validity && { validity } });
  const grund = key => KontoStatus.fehler.get(key).get("zertifikat").l10n;
  const host = { host: "imap.a.com" };
  KontoStatus.feedback.onCertError(info(1), host, "s1");
  KontoStatus.feedback.onCertError(info(2), host, "s2");
  const ms = Date.UTC(2020, 0, 1, 12);
  KontoStatus.feedback.onCertError(info(3, { notBefore: (ms - 1000) * 1000, notAfter: ms * 1000 }), host, "s3");
  KontoStatus.feedback.onCertError(info(99), null, "s4");
  assert.deepEqual(["s1", "s2", "s3", "s4"].map(k => grund(k).id),
    ["cert-error-untrusted-default", "cert-error-domain-mismatch", "cert-error-expired", "cert-error-ssl-connection-error"]);
  assert.equal(grund("s1").args.hostname, "imap.a.com");
  assert.equal(grund("s3").args["not-after"], new Intl.DateTimeFormat().format(new Date(ms)));
  // ohne Konto: nichts, kein Abbruch
  assert.doesNotThrow(() => KontoStatus.feedback.onCertError(null, null, null));
  assert.equal(KontoStatus.fehler.size, 4);
});

test("Kontostatus-Dienst: Thunderbirds eigene Meldung bleibt immer (onAlert gibt false zurück), gelöschtes Konto wird vergessen", () => {
  const d = dienst();
  const { KontoStatus } = d;
  const da = thunderbird(d);
  KontoStatus.start();
  KontoStatus.vorlagen = [{ art: "verbindung", vorlage: "Failed to connect to server %S." }];
  assert.equal(KontoStatus.feedback.onAlert("Failed to connect to server a.com.", "s1"), false);
  assert.equal(KontoStatus.zustand("s1", "imap").art, "verbindung");
  KontoStatus.alert = () => {
    throw new Error("unerwartet");
  };
  assert.equal(KontoStatus.feedback.onAlert("x", "s1"), false);
  [...da.konten][0].onServerUnloaded({ key: "s1" });
  assert.equal(KontoStatus.zustand("s1", "imap"), null);
});

test("Kontostatus-Dienst: Kalender ohne lesbare Eigenschaften ohne Dreieck, fehlende Erweiterung mit", () => {
  const { kalenderZustand } = dienst();
  assert.equal(kalenderZustand({ getProperty() {
    throw new Error("NS_ERROR_FAILURE");
  } }), null);
  assert.equal(kalenderZustand(null), null);
  assert.equal(kalenderZustand({ getProperty: n => n == "force-disabled" }).art, "lesefehler");
});
