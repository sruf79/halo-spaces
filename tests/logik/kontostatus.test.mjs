// Warndreieck: Dienst für den Verbindungszustand je Konto und Kalender
// (api/kontostatus.js), ohne Oberfläche
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// Namen aus kontostatus.js im geladenen Kontext
function dienst(opts) {
  const { context } = lade(opts);
  const namen = ["KontoStatus", "kontoOffline", "kontoFehlerArt", "kontoAlertServer", "kontoZertifikatGrund", "kontoKontingent", "kontoZustand", "kalenderLesefehler", "kalenderZustand", "kontoVorlagenLaden", "kontoAbrufGeglueckt"];
  return Object.fromEntries(namen.map(n => [n, vm.runInContext(n, context)]));
}

// Thunderbirds Vorlagen (Englisch aus 162, Deutsch nachgebildet)
const EN = [
  { art: "verbindung", vorlage: "Failed to connect to server %S." },
  { art: "verbindung", vorlage: "Connection to server %S timed out." },
  { art: "verbindung", vorlage: " Server %S has disconnected. The server may have gone down or there may be a network problem." },
  { art: "anmeldung", vorlage: "Login to server %1$S with username %2$S failed." },
  { art: "anmeldung", vorlage: "Authentication failure while connecting to server %S." },
];
const DE = [
  { art: "verbindung", vorlage: "Verbindung zum Server %S fehlgeschlagen." },
  { art: "anmeldung", vorlage: "Anmeldung beim Server %1$S mit Benutzername %2$S fehlgeschlagen." },
];

function mitVorlagen(opts) {
  const d = dienst(opts);
  d.KontoStatus.vorlagen = [...EN, ...DE];
  return d;
}

test("Kontostatus: Offline gewählt, ohne Netz, ohne Erkennung, online", () => {
  const { kontoOffline } = dienst();
  assert.equal(kontoOffline({ offline: false, manage: true }), null);
  assert.equal(kontoOffline({ offline: true, manage: false }), "gewaehlt");
  assert.equal(kontoOffline({ offline: true, manage: true }), "netz");
  assert.equal(kontoOffline({ offline: true, manage: true, autoDetect: false }), "gewaehlt");
});

test("Kontostatus: Fehlertexte nach Thunderbirds Vorlagen in jeder Sprache, fremde Texte zählen nicht", () => {
  const { kontoFehlerArt } = dienst();
  const v = [...EN, ...DE];
  assert.equal(kontoFehlerArt("Failed to connect to server imap.example.com.", v), "verbindung");
  assert.equal(kontoFehlerArt("Server imap.example.com has disconnected. The server may have gone down or there may be a network problem.", v), "verbindung");
  assert.equal(kontoFehlerArt("Login to server imap.example.com with username anna failed.", v), "anmeldung");
  assert.equal(kontoFehlerArt("Verbindung zum Server mail.beispiel.at fehlgeschlagen.", v), "verbindung");
  assert.equal(kontoFehlerArt("Anmeldung beim Server mail.beispiel.at mit Benutzername anna fehlgeschlagen.", v), "anmeldung");
  assert.equal(kontoFehlerArt("[ALERT] Your mailbox will be migrated tonight.", v), null);
  assert.equal(kontoFehlerArt("", v), null);
});

test("Kontostatus: beide Formen von onAlert (ESR 153 Adresse, ab 162 Schlüssel)", () => {
  const { kontoAlertServer } = dienst();
  assert.equal(kontoAlertServer("server3"), "server3");
  assert.equal(kontoAlertServer({ server: { key: "server2" } }), "server2");
  assert.equal(kontoAlertServer(""), null);
  assert.equal(kontoAlertServer(null), null);
  assert.equal(kontoAlertServer({ spec: "imap://x" }, () => {
    throw new Error("kein nsIMsgMailNewsUrl");
  }), null);
});

test("Kontostatus: Verbindungsfehler nur an diesem Konto, weg nach geglücktem Abruf", () => {
  const { KontoStatus } = mitVorlagen();
  const gemeldet = [];
  KontoStatus.beobachten(k => gemeldet.push(k));
  assert.equal(KontoStatus.alert("Connection to server imap.a.com timed out.", "server1"), "verbindung");
  assert.equal(KontoStatus.zustand("server1", "imap").art, "verbindung");
  assert.equal(KontoStatus.zustand("server1", "imap").dreieck, true);
  assert.match(KontoStatus.zustand("server1", "imap").text, /timed out/);
  assert.equal(KontoStatus.zustand("server2", "imap"), null);
  KontoStatus.abrufFertig("server1", 0);
  assert.equal(KontoStatus.zustand("server1", "imap"), null);
  assert.deepEqual(gemeldet, ["server1", "server1"]);
  // Hinweise des Servers ohne Dreieck
  assert.equal(KontoStatus.alert("Some notice from the server.", "server1"), null);
  assert.equal(KontoStatus.zustand("server1", "imap"), null);
});

test("Kontostatus: Anmeldung gescheitert, weg nach dem nächsten geglückten Abruf", () => {
  const { KontoStatus } = mitVorlagen();
  KontoStatus.alert("Authentication failure while connecting to server imap.a.com.", "server1");
  assert.equal(KontoStatus.zustand("server1", "imap").art, "anmeldung");
  KontoStatus.abrufFertig("server1", 0);
  assert.equal(KontoStatus.zustand("server1", "imap"), null);
});

test("Kontostatus: Zertifikatsfehler mit Thunderbirds Grund ohne „Click to open …“", () => {
  const { KontoStatus, kontoZertifikatGrund } = dienst();
  assert.equal(kontoZertifikatGrund("trust", "a.com").id, "cert-error-untrusted-default");
  assert.equal(kontoZertifikatGrund("domain", "a.com").id, "cert-error-domain-mismatch");
  assert.equal(kontoZertifikatGrund("time", "a.com", { notBefore: 2000, notAfter: 3000 }, 1000).id, "cert-error-not-yet-valid");
  assert.equal(kontoZertifikatGrund("time", "a.com", { notBefore: 1000, notAfter: 2000 }, 5000).id, "cert-error-expired");
  assert.equal(kontoZertifikatGrund(null, "a.com").id, "cert-error-ssl-connection-error");
  for (const kat of ["trust", "domain", "time", null]) {
    assert.doesNotMatch(kontoZertifikatGrund(kat, "a.com").id, /inline/);
    assert.equal(kontoZertifikatGrund(kat, "a.com").args.hostname, "a.com");
  }
  KontoStatus.setzeFehler("server1", "zertifikat", { l10n: kontoZertifikatGrund("trust", "a.com") });
  const z = KontoStatus.zustand("server1", "imap");
  assert.equal(z.art, "zertifikat");
  assert.equal(z.l10n.id, "cert-error-untrusted-default");
});

test("Kontostatus: Rangfolge Offline, Zertifikat, Anmeldung, Verbindung, Postfach voll", () => {
  const { KontoStatus } = mitVorlagen();
  KontoStatus.kontingentMerken("server1", [{ name: "User Quota / STORAGE", usage: 99, limit: 100 }]);
  assert.equal(KontoStatus.zustand("server1", "imap").art, "voll");
  KontoStatus.alert("Failed to connect to server imap.a.com.", "server1");
  assert.equal(KontoStatus.zustand("server1", "imap").art, "verbindung");
  KontoStatus.alert("Login to server imap.a.com with username anna failed.", "server1");
  assert.equal(KontoStatus.zustand("server1", "imap").art, "anmeldung");
  KontoStatus.setzeFehler("server1", "zertifikat", { l10n: { id: "cert-error-expired", args: {} } });
  assert.equal(KontoStatus.zustand("server1", "imap").art, "zertifikat");
  KontoStatus.setzeOffline("netz");
  assert.equal(KontoStatus.zustand("server1", "imap").art, "offline");
  assert.equal(KontoStatus.zustand("server1", "imap").grund, "netz");
  // zurück online und verbunden: nur noch das volle Postfach
  KontoStatus.setzeOffline(null);
  KontoStatus.abrufFertig("server1", 0);
  assert.equal(KontoStatus.zustand("server1", "imap").art, "voll");
});

test("Kontostatus: Offline an allen Netz-Konten samt News und RSS, lokale Ordner nie", () => {
  const { KontoStatus } = mitVorlagen();
  KontoStatus.setzeOffline("gewaehlt");
  for (const typ of ["imap", "pop3", "nntp", "ews", "graph", "owl", "rss"]) {
    assert.equal(KontoStatus.zustand("s", typ)?.art, "offline", typ);
  }
  assert.equal(KontoStatus.zustand("s", "none"), null);
  assert.equal(KontoStatus.zustand("s", "im"), null);
  KontoStatus.setzeOffline(null);
  for (const typ of ["imap", "pop3", "nntp", "ews", "graph", "owl", "rss", "none"]) {
    assert.equal(KontoStatus.zustand("s", typ), null, typ);
  }
});

test("Kontostatus: Verbindungsfehler bei News ja, bei RSS und lokalen Ordnern nicht", () => {
  const { KontoStatus } = mitVorlagen();
  KontoStatus.alert("Failed to connect to server news.a.com.", "news1");
  assert.equal(KontoStatus.zustand("news1", "nntp").art, "verbindung");
  KontoStatus.alert("Failed to connect to server feeds.", "rss1");
  assert.equal(KontoStatus.zustand("rss1", "rss"), null);
  KontoStatus.alert("Failed to connect to server local.", "lokal");
  assert.equal(KontoStatus.zustand("lokal", "none"), null);
});

test("Kontostatus: Kontingent wie Thunderbird, Schwellen 75 und 95 %, Grenze 0 und fremde Namen zählen nicht", () => {
  const { kontoKontingent } = dienst();
  const q = (usage, limit = 100, name = "User Quota / STORAGE") => [{ name, usage, limit }];
  assert.equal(kontoKontingent(q(74)).stufe, null);
  assert.equal(kontoKontingent(q(75)).stufe, "hinweis");
  assert.equal(kontoKontingent(q(82)).prozent, 82);
  assert.equal(kontoKontingent(q(94.9 * 10, 1000)).stufe, "hinweis"); // 94 % abgerundet
  assert.equal(kontoKontingent(q(95)).stufe, "voll");
  assert.equal(kontoKontingent(q(100)).stufe, "voll");
  assert.equal(kontoKontingent(q(5, 0)), null);
  assert.equal(kontoKontingent(q(99, 100, "User Quota / MAILBOX")), null);
  assert.equal(kontoKontingent([]), null);
  assert.equal(kontoKontingent(null), null);
  // der höchste Anteil zählt
  const zwei = [{ name: "STORAGE", usage: 50, limit: 100 }, { name: "MESSAGE", usage: 960, limit: 1000 }];
  assert.deepEqual([kontoKontingent(zwei).prozent, kontoKontingent(zwei).speicher], [96, false]);
});

test("Kontostatus: Postfach voll mit Dreieck, darunter nur Hinweis, ohne Angabe nichts", () => {
  const { KontoStatus } = dienst();
  KontoStatus.kontingentMerken("server1", [{ name: "STORAGE", usage: 82, limit: 100 }]);
  const h = KontoStatus.zustand("server1", "imap");
  assert.deepEqual([h.art, h.dreieck, h.prozent], ["hinweis", false, 82]);
  KontoStatus.kontingentMerken("server1", [{ name: "STORAGE", usage: 70, limit: 100 }]);
  assert.equal(KontoStatus.zustand("server1", "imap"), null);
  KontoStatus.kontingentMerken("server1", [{ name: "STORAGE", usage: 96, limit: 100 }]);
  assert.deepEqual([KontoStatus.zustand("server1", "imap").art, KontoStatus.zustand("server1", "imap").dreieck], ["voll", true]);
  // Angabe fällt weg: kein alter Wert bleibt stehen
  KontoStatus.kontingentMerken("server1", []);
  assert.equal(KontoStatus.zustand("server1", "imap"), null);
  // Konto ohne Kontingent-Angabe
  assert.equal(KontoStatus.zustand("server9", "imap"), null);
});

test("Kontostatus: Schwellen aus Thunderbirds Einstellungen", () => {
  const { KontoStatus } = dienst({ prefs: { "mail.quota.mainwindow_threshold.show": 50, "mail.quota.mainwindow_threshold.critical": 80 } });
  assert.equal(KontoStatus.kontingentMerken("s", [{ name: "STORAGE", usage: 60, limit: 100 }]).stufe, "hinweis");
  assert.equal(KontoStatus.kontingentMerken("s", [{ name: "STORAGE", usage: 80, limit: 100 }]).stufe, "voll");
});

test("Kontostatus: gelöschtes Konto vergisst Fehler und Kontingent", () => {
  const { KontoStatus } = mitVorlagen();
  KontoStatus.alert("Failed to connect to server a.", "server1");
  KontoStatus.kontingentMerken("server1", [{ name: "STORAGE", usage: 99, limit: 100 }]);
  KontoStatus.entfernt("server1");
  assert.equal(KontoStatus.zustand("server1", "imap"), null);
});

test("Kontostatus: Vorlagen aus Thunderbirds Texten, fehlende Schlüssel fallen weg", () => {
  const { kontoVorlagenLaden } = dienst();
  const v = kontoVorlagenLaden((bundle, key) => {
    if (key == "imapNetTimeoutError") {
      return "Connection to server %S timed out.";
    }
    throw new Error("NS_ERROR_FAILURE");
  });
  assert.deepEqual(JSON.parse(JSON.stringify(v)), [{ art: "verbindung", vorlage: "Connection to server %S timed out." }]);
});

test("Kontostatus: Kalender mit Lesefehler", () => {
  const { kalenderLesefehler, kalenderZustand } = dienst();
  assert.equal(kalenderLesefehler(0, false), false);
  assert.equal(kalenderLesefehler(undefined, false), false);
  assert.equal(kalenderLesefehler(0x804b000d, false), true); // NS_ERROR_CONNECTION_REFUSED
  assert.equal(kalenderLesefehler(0, true), true);
  const kal = props => ({ getProperty: n => props[n] });
  assert.deepEqual({ ...kalenderZustand(kal({ currentStatus: 0x80004005 })) }, { art: "lesefehler", dreieck: true });
  assert.equal(kalenderZustand(kal({ currentStatus: 0 })), null);
});

// VE61k: Thunderbird meldet „server-connection-succeeded“ schon beim Verbindungsversuch (IMAP beim Anlegen der
// Datenströme, POP und News vor der Anmeldung). Das Dreieck bleibt bis zum fehlerfreien Ende des Abrufs
test("Kontostatus: Fehler gesetzt, Server nicht erreichbar, neuer Versuch – Dreieck bleibt bis zum geglückten Abruf", () => {
  const { context } = lade();
  const KontoStatus = vm.runInContext("KontoStatus", context);
  KontoStatus.vorlagen = [...EN, ...DE];
  KontoStatus.start();
  KontoStatus.setzeOffline(null); // Attrappe von Services.io gilt sonst als offline
  vm.runInContext("MailServices = { accounts: { findServerByURI: u => ({ key: u.server }) } }", context);
  const adresse = server => {
    const u = { server, hoerer: [], QueryInterface: () => u, RegisterListener: h => u.hoerer.push(h), UnRegisterListener: h => u.hoerer.splice(u.hoerer.indexOf(h), 1) };
    u.ende = status => [...u.hoerer].forEach(h => h.OnStopRunningUrl(u, status));
    return u;
  };
  const versuch = server => {
    const u = adresse(server);
    KontoStatus.beobachter.observe(u, "server-connection-succeeded");
    return u;
  };

  // Verbindungsfehler: neuer Versuch, Server antwortet nicht (Zeitlimit) – Dreieck bleibt durchgehend
  KontoStatus.alert("Connection to server imap.a.com timed out.", "server1");
  const a = versuch("server1");
  assert.equal(KontoStatus.zustand("server1", "imap")?.art, "verbindung");
  KontoStatus.alert("Connection to server imap.a.com timed out.", "server1");
  a.ende(0x804b000e); // NS_ERROR_NET_TIMEOUT
  assert.equal(KontoStatus.zustand("server1", "imap")?.art, "verbindung");
  assert.equal(a.hoerer.length, 0);

  // Anmelde- und Zertifikatsfehler löscht die Meldung nie, auch ein gescheiterter Abruf nicht
  KontoStatus.alert("Login to server imap.b.com with username anna failed.", "server2");
  KontoStatus.setzeFehler("server3", "zertifikat", { l10n: { id: "cert-error-expired", args: {} } });
  const b = versuch("server2");
  const c = versuch("server3");
  assert.equal(KontoStatus.zustand("server2", "imap")?.art, "anmeldung");
  assert.equal(KontoStatus.zustand("server3", "imap")?.art, "zertifikat");
  b.ende(0x80004005); // NS_ERROR_FAILURE
  c.ende(0x805a1ff3);
  assert.equal(KontoStatus.zustand("server2", "imap")?.art, "anmeldung");
  assert.equal(KontoStatus.zustand("server3", "imap")?.art, "zertifikat");

  // erst der fehlerfrei beendete Abruf löscht, nur an seinem Konto
  versuch("server1").ende(0);
  assert.equal(KontoStatus.zustand("server1", "imap"), null);
  assert.equal(KontoStatus.zustand("server2", "imap")?.art, "anmeldung");
  versuch("server2").ende(0);
  assert.equal(KontoStatus.zustand("server2", "imap"), null);
});

test("Kontostatus: Ende eines Abrufs geglückt nur mit Erfolgscode", () => {
  const { kontoAbrufGeglueckt } = dienst();
  assert.equal(kontoAbrufGeglueckt(0), true);
  assert.equal(kontoAbrufGeglueckt(0x80004005), false);
  assert.equal(kontoAbrufGeglueckt(0x804b000d), false);
  assert.equal(kontoAbrufGeglueckt(-2147467259), false);
  assert.equal(kontoAbrufGeglueckt(null), false);
  assert.equal(kontoAbrufGeglueckt(undefined), false);
});

test("Kontostatus: ein früher begonnener Abruf löscht keinen später aufgetretenen Fehler, der nächste schon", () => {
  const { KontoStatus } = mitVorlagen();
  const enden = [];
  KontoStatus.nachAbruf = (url, fn) => enden.push(fn); // (Ende der Abrufe von Hand auslösen)
  KontoStatus.verbindungsVersuch("server1", {}); // Abruf A beginnt (erste Verbindung)
  KontoStatus.setzeFehler("server1", "anmeldung", { text: "x" }); // zweite Verbindung: Anmeldung scheitert
  enden[0](0); // A endet gut
  assert.equal(KontoStatus.zustand("server1", "imap")?.art, "anmeldung");
  KontoStatus.verbindungsVersuch("server1", {}); // nächster Abruf
  enden[1](0);
  assert.equal(KontoStatus.zustand("server1", "imap"), null);
  // älterer Fehler weg, jüngerer bleibt
  KontoStatus.setzeFehler("server1", "verbindung", { text: "alt" });
  KontoStatus.verbindungsVersuch("server1", {});
  KontoStatus.setzeFehler("server1", "anmeldung", { text: "neu" });
  enden[2](0);
  assert.deepEqual([...KontoStatus.fehler.get("server1").keys()], ["anmeldung"]);
});
