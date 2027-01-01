/* Teil von implementation.js (Experiment-API mailCards), geladen mit
 * loadPart("kontostatus.js"); läuft in derselben Umgebung, alle Namen von dort
 * (Services, MailServices, log …) gelten hier wie eigene.
 *
 * Verbindungszustand je Konto und je Kalender für das Warndreieck (ersetzt
 * die Statusleiste), ohne Oberfläche: Ordnerliste und Listenkopf fragen nur
 * KontoStatus.zustand() bzw. kalenderZustand() und zeigen an. Ein Dienst je
 * Programm, nicht je Fenster; alles nur im Speicher (der letzte
 * Kontingentwert gilt bis zum Beenden von Thunderbird).
 *
 * Zustände eines Kontos in dieser Rangfolge: offline (gewählt oder ohne
 * Netz, an allen Netz-Konten samt News und RSS), zertifikat, anmeldung,
 * verbindung (nur dieses Konto, nicht RSS; alle drei weg erst nach dem nächsten
 * fehlerfrei beendeten Abruf), voll (Postfach ab Thunderbirds Schwelle „critical“; zwischen
 * „show“ und „critical“ nur ein Hinweis ohne Dreieck). Lokale Ordner nie.
 * Reine Hilfen oben (in tests/logik geprüft), Thunderbird nur in start(),
 * stop() und den Lesern darunter. Thunderbirds eigene Meldungen bleiben:
 * onAlert gibt immer false zurück.
 */

"use strict";

// Rangfolge mehrerer Zustände eines Kontos (vorn gewinnt)
const KONTO_RANG = ["offline", "zertifikat", "anmeldung", "verbindung", "voll"];
// Kontoarten mit Netz (Offline, Verbindungsfehler); RSS nur bei Offline,
// lokale Ordner („none“) und Chat nie
const KONTO_NETZ = new Set(["imap", "pop3", "nntp", "ews", "graph", "owl"]);
// Thunderbirds Fehlertexte, die über onAlert kommen, und ihre Art; der Text
// steht mit eingesetztem Servernamen in der Sprache von Thunderbird, also
// wird gegen Thunderbirds eigene Vorlagen verglichen, nicht gegen Englisch
const KONTO_FEHLER_QUELLEN = [
  ["chrome://messenger/locale/imapMsgs.properties", {
    verbindung: ["imapUnknownHostError", "imapConnectionRefusedError", "imapNetTimeoutError", "imapServerDisconnected", "imapServerDroppedConnection2"],
    anmeldung: ["imapOAuth2Error", "imapAuthMechNotSupported", "imapAuthGssapiFailed", "imapAuthChangeEncryptToPlainSSL", "imapAuthChangePlainToEncrypt", "imapAuthChangeEncryptToPlainNoSSL"],
  }],
  ["chrome://messenger/locale/messenger.properties", {
    verbindung: ["unknownHostError", "connectionRefusedError", "netTimeoutError", "netResetError", "netInterruptError"],
    anmeldung: ["mailServerLoginFailed2"],
  }],
  ["chrome://messenger/locale/localMsgs.properties", {
    anmeldung: ["pop3PasswordFailed", "pop3AuthMechNotSupported", "pop3AuthChangeEncryptToPlainNoSSL", "pop3AuthChangeEncryptToPlainSSL", "pop3AuthChangePlainToEncrypt"],
  }],
];
// Schwellen wie Thunderbirds Kontingent-Anzeige (Vorgabe 75 und 95 %)
const KONTO_QUOTA_SHOW_PREF = "mail.quota.mainwindow_threshold.show";
const KONTO_QUOTA_CRITICAL_PREF = "mail.quota.mainwindow_threshold.critical";

// Offline: null (online), "gewaehlt" (Nutzer hat abgeschaltet: Thunderbird
// setzt dann manageOfflineStatus = false) oder "netz" (ohne Netz, von
// Thunderbird erkannt). Ist offline.autoDetect aus, lässt sich das nicht
// unterscheiden, dann „gewählt“
function kontoOffline({ offline, manage, autoDetect = true } = {}) {
  if (!offline) {
    return null;
  }
  return autoDetect !== false && manage ? "netz" : "gewaehlt";
}

// Vorlage von Thunderbird („Connection to server %S timed out.“, auch
// %1$S/%2$S) als Muster, die Platzhalter passen auf jeden Text
function kontoVorlageMuster(vorlage) {
  const teile = String(vorlage).trim().split(/%(?:\d+\$)?S/);
  return new RegExp(`^${teile.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")).join("(.+?)")}$`, "s");
}

// Art eines onAlert-Texts nach den Vorlagen [{ art, vorlage }] oder null
// (Hinweise des Servers, Verschlüsselung … zeigen kein Dreieck)
function kontoFehlerArt(text, vorlagen) {
  const t = String(text ?? "").trim();
  if (!t) {
    return null;
  }
  for (const v of vorlagen) {
    v.muster ??= kontoVorlageMuster(v.vorlage);
    if (v.muster.test(t)) {
      return v.art;
    }
  }
  return null;
}

// Zweites Argument von onAlert: ab Thunderbird 162 der Schlüssel des Servers
// (Text), in der ESR 153 die Adresse (nsIMsgMailNewsUrl) mit ihrem Server
function kontoAlertServer(zweites, qi = u => u) {
  if (typeof zweites == "string") {
    return zweites || null;
  }
  if (!zweites) {
    return null;
  }
  try {
    return qi(zweites)?.server?.key || null;
  } catch {
    return null;
  }
}

// Grund eines Zertifikatsfehlers als Thunderbirds Text (messenger/certError.ftl)
// ohne „Click to open server security settings.“ (das steht nur in den
// „inline“-Texten der Ordnerliste); gleiche Fallunterscheidung wie Thunderbird
function kontoZertifikatGrund(kategorie, hostname, { notBefore = 0, notAfter = 0 } = {}, jetzt = Date.now()) {
  const args = { hostname };
  const datum = ms => new Intl.DateTimeFormat().format(new Date(ms));
  switch (kategorie) {
    case "trust":
      return { id: "cert-error-untrusted-default", args };
    case "domain":
      return { id: "cert-error-domain-mismatch", args };
    case "time":
      if (notBefore && jetzt < notAfter) {
        return { id: "cert-error-not-yet-valid", args: { ...args, "not-before": datum(notBefore) } };
      }
      return { id: "cert-error-expired", args: { ...args, "not-after": datum(notAfter) } };
    default:
      return { id: "cert-error-ssl-connection-error", args };
  }
}

// Kontingent aus folder.getQuota() wie Thunderbirds Anzeige: nur Namen mit
// STORAGE oder MESSAGE, der höchste Anteil zählt, abgerundet; Grenze 0 zählt
// nicht. null = keine Angabe; stufe "voll" ab critical, "hinweis" ab show
function kontoKontingent(quotas, { show = 75, critical = 95 } = {}) {
  const ganz = x => BigInt(Math.trunc(Number(x) || 0));
  const anteil = q => Number((100n * ganz(q.usage)) / ganz(q.limit));
  const gueltig = [...(quotas || [])].filter(q => /STORAGE|MESSAGE/i.test(q?.name || "") && ganz(q.limit) > 0n);
  if (!gueltig.length) {
    return null;
  }
  const hoechster = gueltig.reduce((a, b) => (anteil(a) > anteil(b) ? a : b));
  const prozent = anteil(hoechster);
  return {
    prozent,
    belegt: Number(hoechster.usage),
    gesamt: Number(hoechster.limit),
    speicher: /STORAGE/i.test(hoechster.name), // dann in KB, sonst Anzahl Nachrichten
    stufe: prozent >= critical ? "voll" : prozent >= show ? "hinweis" : null,
  };
}

// Zustand eines Kontos der Art typ aus offline (kontoOffline), fehler
// (Map Art → { text } bzw. { l10n }) und voll (kontoKontingent): null oder
// { art, dreieck, … }; der Hinweis „82 % voll“ kommt ohne Dreieck
function kontoZustand(typ, { offline = null, fehler = null, voll = null } = {}) {
  const netz = KONTO_NETZ.has(typ);
  if (!netz && typ != "rss") {
    return null;
  }
  if (offline) {
    return { art: "offline", dreieck: true, grund: offline };
  }
  if (!netz) {
    return null;
  }
  for (const art of KONTO_RANG.slice(1, 4)) {
    if (fehler?.has(art)) {
      return { art, dreieck: true, ...fehler.get(art) };
    }
  }
  if (voll?.stufe == "voll") {
    return { art: "voll", dreieck: true, ...voll };
  }
  if (voll?.stufe == "hinweis") {
    return { art: "hinweis", dreieck: false, ...voll };
  }
  return null;
}

// Größe aus dem Kontingent (Thunderbird zählt in KB) für den Satz „… (4.8 GB of 5 GB)“
function kontoGroesse(kb, locale = undefined) {
  const n = Math.max(0, Number(kb) || 0);
  const [wert, einheit] = n >= 1024 ** 2 ? [n / 1024 ** 2, "GB"] : n >= 1024 ? [n / 1024, "MB"] : [n, "KB"];
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(wert)} ${einheit}`;
}

// Inhalt von Popover und Tooltip des Dreiecks zu kontoZustand() (konto = angezeigter Name): erste Zeile (auch
// Tooltip und Vorlesetext), darunter klein Thunderbirds Text (text) bzw. sein Zertifikatsgrund (l10n) und die
// Knöpfe in ihrer Reihenfolge: online (Go Online), nochmal (Try Again), einstellungen (Account Settings…),
// details (Show Details); ohne Dreieck null. „Postfach voll“ nur an der Kontoüberschrift (istKopf), nie an den
// Konten unter den Sammelzeilen
function kontoWarnInhalt(z, konto, t = tr, istKopf = true) {
  if (!z?.dreieck || (z.art == "voll" && !istKopf)) {
    return null;
  }
  const account = konto || "";
  switch (z.art) {
    case "offline":
      return z.grund == "netz"
        ? { zeile: t("No internet connection."), text: null, l10n: null, knoepfe: ["nochmal"] }
        : { zeile: t("You are offline."), text: null, l10n: null, knoepfe: ["online"] };
    case "verbindung":
      return { zeile: t("Cannot connect to {account}.", { account }), text: z.text || null, l10n: null, knoepfe: ["nochmal", "einstellungen"] };
    case "zertifikat":
      return { zeile: t("Cannot connect securely to {account}.", { account }), text: z.text || null, l10n: z.l10n || null, knoepfe: ["nochmal", "einstellungen"] };
    case "anmeldung":
      return { zeile: t("Cannot sign in to {account}.", { account }), text: z.text || null, l10n: null, knoepfe: ["nochmal", "einstellungen"] };
    case "voll": {
      const menge = x => (z.speicher ? kontoGroesse(x) : new Intl.NumberFormat().format(Number(x) || 0));
      // Kontingent nach Zahl der Mails hat keine Größe: „(9,600 of 10,000 messages)“
      const satz = z.speicher ? "{account} is {percent}% full ({used} of {total})." : "{account} is {percent}% full ({used} of {total} messages).";
      return {
        zeile: t(satz, { account, percent: z.prozent, used: menge(z.belegt), total: menge(z.gesamt) }),
        text: null, l10n: null, knoepfe: ["details"],
      };
    }
    default:
      return null;
  }
}

// Tooltip der Kontoüberschrift zwischen Thunderbirds Schwellen „show“ und „critical“ („82% full“, kein Dreieck)
// zu kontoZustand(); sonst null
function kontoHinweisTitel(z, t = tr) {
  return z?.art == "hinweis" ? t("{percent}% full", { percent: z.prozent }) : null;
}

// Zeile im Listenkopf bei ausgeblendeter Seitenleiste (statt der Zahl der Mails, davor das Dreieck): kurz,
// „Offline“, „No connection to …“, „No secure connection to …“, „Cannot sign in to …“, „… is 96% full“;
// ohne Dreieck null
function kontoKopfInhalt(z, konto, t = tr) {
  if (!z?.dreieck) {
    return null;
  }
  const account = konto || "";
  switch (z.art) {
    case "offline":
      return t("Offline");
    case "verbindung":
      return t("No connection to {account}", { account });
    // Zertifikatsfehler: der Server antwortet, nur nicht sicher (eigener Text des designers; Dreieck, Klick, Popover
    // und Rangfolge wie bei „keine Verbindung“)
    case "zertifikat":
      return t("No secure connection to {account}", { account });
    case "anmeldung":
      return t("Cannot sign in to {account}", { account });
    case "voll":
      return t("{account} is {percent}% full", { account, percent: z.prozent });
    default:
      return null;
  }
}

// Konto für den Listenkopf aus [{ key, zustand }] (Konten des offenen Ordners): das mit dem schwersten Zustand in
// der Rangfolge von KONTO_RANG, bei Gleichstand das erste; ohne Dreieck null
function kontoKopfWahl(eintraege) {
  let best = null;
  for (const e of eintraege || []) {
    const rang = e?.zustand?.dreieck ? KONTO_RANG.indexOf(e.zustand.art) : -1;
    if (rang >= 0 && (!best || rang < best.rang)) {
      best = { ...e, rang };
    }
  }
  return best ? { key: best.key, zustand: best.zustand } : null;
}

// Beschriftung der Knöpfe aus kontoWarnInhalt() und kalenderWarnInhalt()
const KONTO_WARN_KNOEPFE = { online: "Go Online", nochmal: "Try Again", einstellungen: "Account Settings…", details: "Show Details", aktualisieren: "Refresh" };

// Statuscode am Ende eines Abrufs (nsresult): geglückt nur ohne gesetztes
// oberstes Bit; ohne Angabe nicht
function kontoAbrufGeglueckt(status) {
  return status != null && Number(status) >>> 31 == 0;
}

// Lesefehler eines Kalenders wie Thunderbirds Kalenderliste: currentStatus
// kein Erfolgscode (oberstes Bit gesetzt) oder force-disabled
function kalenderLesefehler(status, forceDisabled) {
  return !!forceDisabled || (status != null && Number(status) >>> 31 == 1);
}

// Art des Kalenderfehlers aus currentStatus: Thunderbird setzt zuletzt READ_FAILED (Lesen) bzw. MODIFICATION_FAILED
// (Speichern), force-disabled heißt: die zuständige Erweiterung fehlt; codes = { lesen, speichern } aus Ci.calIErrors.
// null = kein Fehler, „unbekannt“ = Fehler ohne erkennbare Art
function kalenderFehlerArt(status, forceDisabled, codes = {}) {
  if (forceDisabled) {
    return "nichtda";
  }
  if (!kalenderLesefehler(status, false)) {
    return null;
  }
  const n = Number(status) >>> 0;
  return n == Number(codes.lesen) >>> 0 ? "lesen" : n == Number(codes.speichern) >>> 0 ? "speichern" : "unbekannt";
}

// Inhalt von Popover und Tooltip des Dreiecks an einem Kalender (name = Kalendername): erste Zeile und Knöpfe
// (nochmal = Try Again, aktualisieren = Refresh; neu laden speichert eine Änderung nicht noch einmal, darum dort
// nicht „Try Again“); fehlende Erweiterung ohne Knopf
function kalenderWarnInhalt(art, name, t = tr) {
  const calendar = name || "";
  switch (art) {
    case "lesen":
      return { zeile: t("Cannot read {calendar}.", { calendar }), knoepfe: ["nochmal"] };
    case "speichern":
      return { zeile: t("Cannot save to {calendar}. Your last change may be missing.", { calendar }), knoepfe: ["aktualisieren"] };
    case "nichtda":
      return { zeile: t("{calendar} is not available.", { calendar }), knoepfe: [] };
    case "unbekannt":
      return { zeile: t("There is a problem with {calendar}.", { calendar }), knoepfe: ["aktualisieren"] };
    default:
      return null;
  }
}

const KontoStatus = {
  offline: null,
  // Schlüssel des Servers → Map Art → { text } bzw. { l10n }
  fehler: new Map(),
  // fortlaufende Nummer der Fehler; jeder merkt sich seine (nr), ein Abruf die bei seinem Beginn
  fehlerNr: 0,
  // Schlüssel des Servers → kontoKontingent(); nur im Speicher
  voll: new Map(),
  // [{ art, vorlage }], beim ersten onAlert aus Thunderbirds Texten
  vorlagen: null,
  hoerer: new Set(),
  laeuft: false,

  // Rückruf bei jeder Änderung: fn(serverKey) bzw. fn(null) für alle Konten
  beobachten(fn) {
    this.hoerer.add(fn);
    return () => this.hoerer.delete(fn);
  },
  melden(serverKey = null) {
    for (const fn of this.hoerer) {
      try {
        fn(serverKey);
      } catch (e) {
        log("KontoStatus: Rückruf", e);
      }
    }
  },

  zustand(serverKey, typ = this.typVon(serverKey)) {
    return kontoZustand(typ, { offline: this.offline, fehler: this.fehler.get(serverKey), voll: this.voll.get(serverKey) });
  },
  setzeOffline(wert) {
    if (wert !== this.offline) {
      this.offline = wert;
      this.melden(null);
    }
  },
  setzeFehler(serverKey, art, angabe) {
    if (!serverKey || !KONTO_RANG.slice(1, 4).includes(art)) {
      return;
    }
    if (!this.fehler.has(serverKey)) {
      this.fehler.set(serverKey, new Map());
    }
    this.fehler.get(serverKey).set(art, { ...angabe, nr: ++this.fehlerNr });
    this.melden(serverKey);
  },
  // Text aus onAlert: nur Verbindungs- und Anmeldefehler, sonst nichts
  alert(text, serverKey) {
    this.vorlagen ??= kontoVorlagenLaden();
    const art = serverKey && kontoFehlerArt(text, this.vorlagen);
    if (art) {
      this.setzeFehler(serverKey, art, { text: String(text).trim() });
    }
    return art;
  },
  // Thunderbird meldet „server-connection-succeeded“ zu früh (IMAP schon beim
  // Anlegen der Datenströme, POP und News vor der Anmeldung; Zertifikats- und
  // Anmeldefehler kommen erst danach): die Meldung löscht nichts, erst das
  // fehlerfreie Ende des Abrufs, der die Verbindung geöffnet hat
  verbindungsVersuch(serverKey, url) {
    if (serverKey) {
      const bis = this.fehlerNr;
      this.nachAbruf(url, status => this.abrufFertig(serverKey, status, bis));
    }
  },
  abrufFertig(serverKey, status, bis = this.fehlerNr) {
    if (kontoAbrufGeglueckt(status)) {
      this.geglueckt(serverKey, bis);
    }
  },
  // nach geglücktem Abruf (Anmeldung eingeschlossen): Fehler des Kontos weg, die schon vor seinem Beginn da waren
  // (bis = Nummer damals). Ein späterer bleibt: IMAP hält mehrere Verbindungen je Konto, eine ältere kann noch gut
  // enden, während eine neue an der Anmeldung scheitert
  geglueckt(serverKey, bis = this.fehlerNr) {
    const fehler = this.fehler.get(serverKey);
    const weg = [...(fehler ?? [])].filter(([, angabe]) => angabe.nr <= bis);
    weg.forEach(([art]) => fehler.delete(art));
    if (fehler && !fehler.size) {
      this.fehler.delete(serverKey);
    }
    if (weg.length) {
      this.melden(serverKey);
    }
  },
  // Konto gelöscht: alles zu ihm vergessen
  entfernt(serverKey) {
    const da = this.fehler.delete(serverKey) | this.voll.delete(serverKey);
    if (da) {
      this.melden(serverKey);
    }
  },
  // letzter Kontingentwert eines Kontos; ohne Angabe gilt nichts mehr
  kontingentMerken(serverKey, quotas) {
    const wert = kontoKontingent(quotas, {
      show: Services.prefs.getIntPref(KONTO_QUOTA_SHOW_PREF, 75),
      critical: Services.prefs.getIntPref(KONTO_QUOTA_CRITICAL_PREF, 95),
    });
    const alt = this.voll.get(serverKey);
    if (wert) {
      this.voll.set(serverKey, wert);
    } else {
      this.voll.delete(serverKey);
    }
    if (alt?.prozent !== wert?.prozent || alt?.stufe !== wert?.stufe) {
      this.melden(serverKey);
    }
    return wert;
  },

  // ---- ab hier Thunderbird ----
  typVon(serverKey) {
    try {
      return MailServices.accounts.getIncomingServer(serverKey)?.type ?? null;
    } catch {
      return null;
    }
  },
  offlineLesen() {
    this.setzeOffline(kontoOffline({
      offline: Services.io.offline,
      manage: Services.io.manageOfflineStatus,
      autoDetect: Services.prefs.getBoolPref("offline.autoDetect", true),
    }));
  },
  // Kontingent unabhängig von der Statusleiste (Thunderbird rechnet nur bei
  // eingeblendeter Leiste): beim Öffnen eines IMAP-Ordners und nach Abruf
  // fn(Statuscode) beim Ende des Abrufs dieser Adresse (nsIMsgMailNewsUrl);
  // IMAP, POP und News melden dort auch Anmelde- und Zertifikatsfehler
  nachAbruf(url, fn) {
    const u = url?.QueryInterface ? url.QueryInterface(Ci.nsIMsgMailNewsUrl) : null;
    if (!u) {
      return;
    }
    const hoerer = {
      QueryInterface: ChromeUtils.generateQI(["nsIUrlListener"]),
      OnStartRunningUrl() {},
      OnStopRunningUrl: (_url, status) => {
        try {
          u.UnRegisterListener(hoerer);
        } catch {}
        try {
          fn(status);
        } catch (e) {
          log("KontoStatus: Abruf", e);
        }
      },
    };
    u.RegisterListener(hoerer);
  },
  kontingentLesen(folder) {
    try {
      if (!(folder instanceof Ci.nsIMsgImapMailFolder)) {
        return null;
      }
      return this.kontingentMerken(folder.server.key, folder.getQuota());
    } catch (e) {
      log("KontoStatus: Kontingent", e);
      return null;
    }
  },
  start() {
    if (this.laeuft) {
      return;
    }
    this.laeuft = true;
    const qi = u => (u.QueryInterface ? u.QueryInterface(Ci.nsIMsgMailNewsUrl) : u);
    const T = Ci.nsITransportSecurityInfo;
    this.feedback = {
      QueryInterface: ChromeUtils.generateQI(["nsIMsgUserFeedbackListener"]),
      onAlert: (message, zweites) => {
        try {
          this.alert(message, kontoAlertServer(zweites, qi));
        } catch (e) {
          log("KontoStatus: onAlert", e);
        }
        return false; // Thunderbirds eigene Meldung bleibt
      },
      onCertError: (info, uri, serverKey) => {
        try {
          const k = info?.overridableErrorCategory;
          const kategorie = k == T.ERROR_TRUST ? "trust" : k == T.ERROR_DOMAIN ? "domain" : k == T.ERROR_TIME ? "time" : null;
          const v = info?.serverCert?.validity;
          const gueltig = v ? { notBefore: v.notBefore / 1000, notAfter: v.notAfter / 1000 } : {};
          this.setzeFehler(serverKey, "zertifikat", { l10n: kontoZertifikatGrund(kategorie, uri?.host || "", gueltig) });
        } catch (e) {
          log("KontoStatus: onCertError", e);
        }
      },
    };
    this.beobachter = {
      observe: (subject, topic) => {
        if (topic == "network:offline-status-changed") {
          this.offlineLesen();
        } else if (topic == "server-connection-succeeded") {
          try {
            this.verbindungsVersuch(MailServices.accounts.findServerByURI(subject)?.key, subject);
          } catch (e) {
            log("KontoStatus: Verbindung", e);
          }
        }
      },
    };
    this.kontenHoerer = {
      QueryInterface: ChromeUtils.generateQI(["nsIIncomingServerListener"]),
      onServerLoaded() {},
      onServerUnloaded: server => this.entfernt(server?.key),
      onServerChanged() {},
    };
    MailServices.mailSession.addUserFeedbackListener(this.feedback);
    Services.obs.addObserver(this.beobachter, "network:offline-status-changed");
    Services.obs.addObserver(this.beobachter, "server-connection-succeeded");
    MailServices.accounts.addIncomingServerListener(this.kontenHoerer);
    this.offlineLesen();
  },
  stop() {
    if (!this.laeuft) {
      return;
    }
    this.laeuft = false;
    for (const schritt of [
      () => MailServices.mailSession.removeUserFeedbackListener(this.feedback),
      () => Services.obs.removeObserver(this.beobachter, "network:offline-status-changed"),
      () => Services.obs.removeObserver(this.beobachter, "server-connection-succeeded"),
      () => MailServices.accounts.removeIncomingServerListener(this.kontenHoerer),
    ]) {
      try {
        schritt();
      } catch (e) {
        log("KontoStatus: stop", e);
      }
    }
    this.hoerer.clear();
  },
};

// Thunderbirds Vorlagen in seiner Sprache; fehlt ein Schlüssel in einer
// Version, fällt er still weg
function kontoVorlagenLaden(holen = (bundle, key) => Services.strings.createBundle(bundle).GetStringFromName(key)) {
  const vorlagen = [];
  for (const [bundle, arten] of KONTO_FEHLER_QUELLEN) {
    for (const [art, keys] of Object.entries(arten)) {
      for (const key of keys) {
        try {
          const vorlage = holen(bundle, key);
          if (typeof vorlage == "string" && vorlage.trim()) {
            vorlagen.push({ art, vorlage });
          }
        } catch {}
      }
    }
  }
  return vorlagen;
}

// Zustand eines Kalenders (calICalendar) für das Dreieck: null oder { art: "lesefehler" }
function kalenderZustand(calendar) {
  try {
    return kalenderLesefehler(calendar.getProperty("currentStatus"), calendar.getProperty("force-disabled"))
      ? { art: "lesefehler", dreieck: true }
      : null;
  } catch {
    return null;
  }
}
