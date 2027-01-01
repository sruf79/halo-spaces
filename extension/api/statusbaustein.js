/* Teil von implementation.js (Experiment-API mailCards), geladen mit
 * loadPart("statusbaustein.js"); läuft in derselben Umgebung, alle Namen von dort
 * (Services, KontoStatus, tr, log …) gelten hier wie eigene.
 *
 * Balken und Text unten in der Seitenleiste (ersetzt Balken und Text der
 * Statusleiste; Mail, eingeblendet und schwebend): erscheint, wenn etwas länger
 * als 0,5 s läuft, mehrere Vorgänge ergeben einen Balken mit dem Mittel und dem
 * Text des jüngsten, am Ende steht der volle Balken 3 s mit dem letzten Text
 * („Unable to connect“, wenn der Abruf scheiterte). Ist die Seitenleiste ganz
 * ausgeblendet, steht der Text statt der Zahl der Mails im Listenkopf.
 * Quellen: Thunderbirds MsgStatusFeedback je Hauptfenster (Abruf, Senden aus dem
 * Postausgang, Laden), dazu Import und Archivieren (StatusBaustein.melden).
 * Ein leerer Text beendet nichts (Thunderbird und der Import leeren die Leiste
 * mit showStatusString("")); nur Start und Stopp einer Quelle zählen.
 * Reine Zustandslogik oben (in tests/logik geprüft, Uhr als Parameter),
 * Thunderbird und Oberfläche darunter. Thunderbirds alte Statusleiste bleibt
 * unverändert (sie verschwindet mit einem eigenen Eintrag).
 */

"use strict";

// erscheint erst, wenn etwas länger als 0,5 s läuft; bleibt am Ende 3 s
const STATUS_WARTEN = 500;
const STATUS_HALTEN = 3000;
// Thunderbird meldet den Text vor dem verzögerten Start: so lange vorher gilt er für den Lauf
const STATUS_VORTEXT = 1000;

function statusNeu() {
  // quellen: Name → { aktiv, seit, warten, prozent, text, textZeit, standard, fehler }; lauf: { gezeigt } solange etwas
  // läuft; ende: { zeit, text, fehler, quelle } für die 3 s am Ende
  return { quellen: new Map(), lauf: null, ende: null };
}

function statusAktive(z) {
  return [...z.quellen.values()].filter(q => q.aktiv);
}

// Änderung einer Quelle: { start, stopp, text, prozent (Zahl, 0 oder null = unbekannt), fehler, warten, standard }
let statusNr = 0; // Reihenfolge der Starts
function statusMelden(z, quelle, aenderung = {}, jetzt = Date.now()) {
  const a = aenderung || {};
  let q = z.quellen.get(quelle);
  if (!q) {
    q = { aktiv: false, nr: 0, seit: 0, warten: STATUS_WARTEN, prozent: null, text: "", textZeit: -Infinity, standard: "", fehler: false };
    z.quellen.set(quelle, q);
  }
  // ein leerer Text ändert nichts und beendet nichts
  if (typeof a.text == "string" && a.text.trim()) {
    q.text = a.text.trim();
    q.textZeit = jetzt;
    // kam der letzte Text erst nach dem Stopp, gilt er für die 3 s am Ende
    if (!q.aktiv && z.ende?.quelle == quelle && !z.ende.fehler) {
      z.ende.text = q.text;
    }
  }
  if ("prozent" in a) {
    const p = Number(a.prozent);
    q.prozent = a.prozent != null && p > 0 ? Math.min(100, p) : null;
  }
  if (a.start && !q.aktiv) {
    // kommt Neues, solange der Balken noch steht, läuft er ohne Lücke weiter
    const weiter = statusAnzeige(z, jetzt).phase != "weg";
    if (!statusAktive(z).length) {
      z.lauf = { gezeigt: weiter };
    }
    z.ende = null;
    q.aktiv = true;
    q.nr = ++statusNr; // (seit ist oft zurückdatiert und taugt nicht dafür)
    q.warten = Number.isFinite(a.warten) ? Math.max(0, a.warten) : STATUS_WARTEN;
    q.seit = weiter ? jetzt - q.warten : jetzt;
    q.standard = a.standard || "";
    // jeder Start einer Quelle beginnt ohne Fehler
    q.fehler = false;
    if (jetzt - q.textZeit > STATUS_VORTEXT) {
      q.text = "";
    }
  }
  // Fehler gehören der Quelle, nicht dem gemeinsamen Lauf: ein gescheiterter Abruf neben einem Import macht aus
  // dessen Ende kein „Unable to connect“
  if (a.fehler && q.aktiv) {
    q.fehler = true;
  }
  if (a.stopp && q.aktiv) {
    if (jetzt - q.seit >= q.warten) {
      z.lauf.gezeigt = true;
    }
    q.aktiv = false;
    q.prozent = null;
    if (!statusAktive(z).length) {
      const lauf = z.lauf;
      z.lauf = null;
      // unter 0,5 s erscheint nichts, auch kein Ende; am Ende zählt nur die zuletzt beendete Quelle
      z.ende = lauf?.gezeigt ? { zeit: jetzt, text: q.fehler ? "" : q.text, fehler: q.fehler, quelle } : null;
    }
  }
  return z;
}

// Anzeige zur Zeit jetzt: { phase: "laeuft" | "fertig" | "weg", prozent (null = unbekannt), text, fehler, naechste }
// (naechste: Zeit, zu der sich die Anzeige von selbst ändert, sonst null)
function statusAnzeige(z, jetzt = Date.now()) {
  const aktiv = statusAktive(z);
  if (aktiv.length) {
    const ab = z.lauf?.gezeigt ? -Infinity : Math.min(...aktiv.map(q => q.seit + q.warten));
    if (jetzt < ab) {
      return { phase: "weg", prozent: null, text: "", fehler: false, naechste: ab };
    }
    const bekannt = aktiv.filter(q => q.prozent != null);
    const prozent = bekannt.length ? bekannt.reduce((s, q) => s + q.prozent, 0) / bekannt.length : null;
    // Text des jüngsten Vorgangs (zuletzt gestartet), sonst eines älteren, sonst sein Platzhalter
    const juengste = [...aktiv].sort((x, y) => y.nr - x.nr);
    const text = juengste.find(q => q.text)?.text || juengste[0].standard || "";
    return { phase: "laeuft", prozent, text, fehler: false, naechste: null };
  }
  if (z.ende && jetzt < z.ende.zeit + STATUS_HALTEN) {
    return { phase: "fertig", prozent: 100, text: z.ende.text, fehler: z.ende.fehler, naechste: z.ende.zeit + STATUS_HALTEN };
  }
  return { phase: "weg", prozent: null, text: "", fehler: false, naechste: null };
}

// sichtbare Zeile zur Anzeige: am Ende eines gescheiterten Abrufs „Unable to connect“
function statusZeile(a, t = tr) {
  if (!a || a.phase == "weg") {
    return "";
  }
  return a.phase == "fertig" && a.fehler ? t("Unable to connect") : a.text || "";
}

// Fortschritt wie Thunderbirds updateProgress: Mittel der laufenden Vorgänge mit bekanntem Anteil und des
// allgemeinen Werts (-1 = keiner); 0 heißt dort „unbekannt“
function statusMailProzent(prozesse, extra = -1, laufend = 1) {
  let summe = 0, n = 0;
  for (const p of prozesse || []) {
    if (p?.state == laufend && p.percentComplete != -1) {
      summe += Number(p.percentComplete) || 0;
      n++;
    }
  }
  if (extra != null && extra != -1) {
    summe += Number(extra) || 0;
    n++;
  }
  const wert = n ? summe / n : 0;
  return wert > 0 ? Math.min(100, wert) : null;
}

// Thunderbirds lange Sätze am Ende eines Abrufs („There are no new messages on the server.“) auf „No new messages“
// kürzen; verglichen wird mit Thunderbirds eigenen Texten in seiner Sprache, nie mit festen englischen Sätzen
function statusKurz(text, kurz) {
  const t = String(text ?? "").trim();
  return kurz?.get(t) || t;
}

const STATUS_KURZ_QUELLEN = [
  ["chrome://messenger/locale/imapMsgs.properties", "imapNoNewMessages", "No new messages"],
  ["chrome://messenger/locale/localMsgs.properties", "noNewMessages", "No new messages"],
];

function statusKurzLaden(holen = (bundle, key) => Services.strings.createBundle(bundle).GetStringFromName(key), t = tr) {
  const kurz = new Map();
  for (const [bundle, key, ziel] of STATUS_KURZ_QUELLEN) {
    try {
      const lang = holen(bundle, key);
      if (typeof lang == "string" && lang.trim()) {
        kurz.set(lang.trim(), t(ziel));
      }
    } catch {} // gewollt: Text fehlt in dieser Version, dann bleibt der lange
  }
  return kurz;
}

// Steuerung je Hauptfenster: Zustand, Hörer und ein Zeitgeber für die nächste Änderung von selbst
function statusSteuerung({ jetzt = () => Date.now(), spaeter, abbrechen }) {
  const z = statusNeu();
  const hoerer = new Set();
  let timer = null;
  const s = {
    z,
    anzeige: () => statusAnzeige(z, jetzt()),
    // alle Hörer neu zeichnen lassen (auch nach Änderungen außerhalb, z. B. Seitenleiste ein- oder ausgeblendet)
    anzeigen() {
      if (timer != null) {
        abbrechen(timer);
        timer = null;
      }
      const a = statusAnzeige(z, jetzt());
      for (const fn of [...hoerer]) {
        try {
          fn(a);
        } catch (e) {
          log("Statusbaustein: Anzeige", e);
        }
      }
      if (a.naechste != null) {
        timer = spaeter(() => {
          timer = null;
          s.anzeigen();
        }, Math.max(0, a.naechste - jetzt()));
      }
      return a;
    },
    melden(quelle, aenderung) {
      statusMelden(z, quelle, aenderung, jetzt());
      return s.anzeigen();
    },
    beobachten(fn) {
      hoerer.add(fn);
      return () => hoerer.delete(fn);
    },
    stop() {
      if (timer != null) {
        abbrechen(timer);
      }
      timer = null;
      hoerer.clear();
    },
  };
  return s;
}

// Vorgänge, die nicht an einem Fenster hängen (Import, Archivieren), erscheinen in jedem Hauptfenster
const StatusBaustein = {
  steuerungen: new Map(),
  melden(quelle, aenderung) {
    for (const s of this.steuerungen.values()) {
      try {
        s.melden(quelle, aenderung);
      } catch (e) {
        log("Statusbaustein: melden", quelle, e);
      }
    }
  },
  fuer(w) {
    return this.steuerungen.get(w) || null;
  },
};

// ---- ab hier Thunderbird ----

// Quelle Mail: Thunderbirds MsgStatusFeedback des Hauptfensters genau einmal umhüllen (Original immer zuerst).
// _startMeteors und _stopMeteors kommen schon um Thunderbirds 0,5 s verzögert (nicht doppelt warten); der Text
// direkt aus dem Argument (Thunderbirds Schlange hält jeden Text 750 ms). Meldungen aus about:3pane rufen dieselben
// Methoden am selben Objekt. Rückgabe: Abschalten
function statusQuelleMail(w, s, kurz = statusKurzLaden()) {
  const fb = w.MsgStatusFeedback;
  if (!fb || fb.__mcStatus) {
    return () => {};
  }
  const alt = new Map();
  const huelle = (name, nach) => {
    const orig = fb[name];
    if (typeof orig != "function") {
      return;
    }
    alt.set(name, Object.getOwnPropertyDescriptor(fb, name) || null);
    fb[name] = function (...args) {
      const r = orig.apply(this, args);
      try {
        nach.apply(this, args);
      } catch (e) {
        log("Statusbaustein: Mail", name, e);
      }
      return r;
    };
  };
  // gescheitert: während des Laufs neuer Fehler an einem Konto oder offline (KontoStatus, kontostatus.js); ein
  // schon vorher stehender Fehler zählt nur, wenn er neu gemeldet wird
  let unwatch = null;
  const fehlerHoeren = an => {
    unwatch?.();
    unwatch = null;
    if (!an) {
      return;
    }
    const vorher = new Map([...KontoStatus.fehler].map(([key, arten]) => [key, new Map(arten)]));
    const offline0 = KontoStatus.offline;
    unwatch = KontoStatus.beobachten(key => {
      const neu = key && [...(KontoStatus.fehler.get(key) || new Map())].some(([art, angabe]) => vorher.get(key)?.get(art) !== angabe);
      if (neu || (KontoStatus.offline && !offline0)) {
        s.melden("mail", { fehler: true });
      }
    });
  };
  huelle("_startMeteors", () => {
    s.melden("mail", { start: true, warten: 0, standard: tr("Checking for Mail…") });
    fehlerHoeren(true);
  });
  huelle("_stopMeteors", () => {
    fehlerHoeren(false);
    s.melden("mail", { stopp: true });
  });
  huelle("updateProgress", function () {
    if (this._meteorsSpinning) {
      s.melden("mail", { prozent: statusMailProzent(this._activeProcesses, this._statusFeedbackProgress, Ci.nsIActivityProcess.STATE_INPROGRESS) });
    }
  });
  huelle("showStatusString", text => {
    if (text) {
      s.melden("mail", { text: statusKurz(text, kurz) });
    }
  });
  // Senden aus dem Postausgang u. a.: Vorgänge der Aktivitäten (nur die Thunderbird angenommen hat, Gloda nicht)
  huelle("onAddedActivity", function (id, activity) {
    if (this._activeProcesses?.includes(activity) && activity.displayText) {
      s.melden("mail", { text: activity.displayText });
    }
  });
  fb.__mcStatus = true;
  // Fenster zu während eines Abrufs: den Hörer am Dienst abmelden (Restorer laufen beim Schließen nicht)
  const zu = () => fehlerHoeren(false);
  w.addEventListener("unload", zu, { once: true });
  return () => {
    w.removeEventListener("unload", zu);
    fehlerHoeren(false);
    for (const [name, d] of alt) {
      if (d) {
        Object.defineProperty(fb, name, d);
      } else {
        delete fb[name];
      }
    }
    delete fb.__mcStatus;
  };
}

// Mail-Tab vorne und seine Seitenleiste ganz ausgeblendet (nicht schwebend): dann der Text im Listenkopf
function statusMailVersteckt(w) {
  const tabmail = w.document.getElementById("tabmail");
  const a3 = tabmail?.currentTabInfo?.mode?.name == "mail3PaneTab" ? tabmail.currentAbout3Pane : null;
  const pane = a3?.document?.getElementById("folderPane");
  return pane && pane.classList.contains("collapsed-by-splitter") && !pane.classList.contains("mc-float-pane") ? a3 : null;
}

// Konten des offenen Ordners (Sammelordner wie All Inboxes: die Konten der Ordner darin)
function statusKopfKonten(folder) {
  const keys = new Set();
  try {
    if (folder && folder.flags & Ci.nsMsgFolderFlags.Virtual) {
      const { VirtualFolderHelper } = ChromeUtils.importESModule("resource:///modules/VirtualFolderWrapper.sys.mjs");
      for (const f of VirtualFolderHelper.wrapVirtualFolder(folder).searchFolders || []) {
        f?.server?.key && keys.add(f.server.key);
      }
    }
  } catch (e) {
    log("Statusbaustein: Sammelordner", e);
  }
  try {
    if (!keys.size && folder?.server?.key) {
      keys.add(folder.server.key);
    }
  } catch {} // gewollt: Ordner ohne Konto, dann ohne Dreieck
  return [...keys];
}

// Listenkopf (#mcListHeader, Hauptfenster): bei ausgeblendeter Seitenleiste steht der Text statt der Zahl der
// Mails, gleiche Höhe und Schrift; danach wieder die Zahl. Ohne laufenden Vorgang steht dort ein Dauerzustand der
// Konten des offenen Ordners mit dem Dreieck davor (Offline, keine Verbindung, Anmeldung, Postfach voll; Klick
// öffnet das Popover der Ordnerliste, kontoWarnOeffnen). Eigene Zeile neben .mc-lh-count (die schreibt
// updateListHeader weiter), die Zahl ist solange per Attribut ausgeblendet. Rückgabe: Abschalten
function statusKopf(w, s) {
  const doc = w.document;
  const X = "http://www.w3.org/1999/xhtml";
  const zeichnen = a => {
    const box = doc.getElementById("mcListHeader")?.querySelector(":scope > .mc-lh-text");
    if (!box) {
      return;
    }
    const a3 = statusMailVersteckt(w);
    // laufender Vorgang vor Dauerzustand
    let zeile = a3 ? statusZeile(a) : "";
    let warn = null;
    if (a3 && !zeile) {
      const wahl = kontoKopfWahl(statusKopfKonten(a3.gFolder).map(key => ({ key, zustand: KontoStatus.zustand(key) })));
      zeile = (wahl && kontoKopfInhalt(wahl.zustand, kontoWarnName(wahl.key))) || "";
      warn = zeile ? wahl.key : null;
    }
    let el = box.querySelector(":scope > .mc-lh-status");
    if (!zeile) {
      if (el || box.hasAttribute("mc-status")) {
        el?.remove();
        box.removeAttribute("mc-status");
      }
      const panel = doc.getElementById("mcWarnPanel");
      if (panel?.state == "open" && !panel.__mcBtn?.isConnected) {
        panel.hidePopup();
      }
      return;
    }
    if (!el) {
      el = doc.createElementNS(X, "div");
      el.className = "mc-lh-status";
      const text = doc.createElementNS(X, "span");
      text.className = "mc-lh-status-text";
      el.append(text);
      box.append(el);
      box.setAttribute("mc-status", "");
    }
    let btn = el.querySelector(":scope > .mc-lh-warn");
    if (warn && !btn) {
      btn = doc.createElementNS(X, "button");
      btn.className = "mc-lh-warn";
      btn.type = "button";
      btn.addEventListener("click", () => kontoWarnOeffnen(btn, false));
      el.prepend(btn);
    } else if (!warn && btn) {
      btn.remove();
      btn = null;
    }
    if (btn) {
      btn.dataset.serverKey = warn;
      btn.setAttribute("aria-label", zeile);
    }
    const text = el.querySelector(":scope > .mc-lh-status-text");
    if (text.textContent != zeile) {
      text.textContent = zeile;
      el.title = zeile;
    }
    // ein offenes Popover folgt dem Zustand
    const panel = doc.getElementById("mcWarnPanel");
    if (panel?.state == "open" && panel.__mcBtn == btn && btn) {
      kontoWarnFuellen(panel, btn);
    } else if (panel?.state == "open" && !panel.__mcBtn?.isConnected) {
      panel.hidePopup();
    }
  };
  const unwatch = s.beobachten(zeichnen);
  // Dauerzustand geändert (KontoStatus, kontostatus.js): neu zeichnen
  const unwatchKonto = KontoStatus.beobachten(() => !w.closed && w.setTimeout(() => s.anzeigen(), 0));
  // Fenster zu: beim Dienst abmelden, sonst bliebe das Fenster im Speicher (Restorer laufen beim Schließen nicht)
  w.addEventListener("unload", unwatchKonto, { once: true });
  zeichnen(s.anzeige());
  return () => {
    w.removeEventListener("unload", unwatchKonto);
    unwatch();
    unwatchKonto();
    doc.getElementById("mcWarnPanel")?.remove();
    const box = w.document.getElementById("mcListHeader")?.querySelector(":scope > .mc-lh-text");
    box?.querySelector(":scope > .mc-lh-status")?.remove();
    box?.removeAttribute("mc-status");
  };
}

// Steuerung eines Hauptfensters (einmal je Fenster, auch wenn about:3pane zuerst fragt): Quelle Mail und Listenkopf;
// push: Restorer am Hauptfenster
function statusAnmelden(w, push) {
  let s = StatusBaustein.fuer(w);
  if (s || !w?.MsgStatusFeedback || w.closed) {
    return s;
  }
  s = statusSteuerung({ spaeter: (fn, ms) => w.setTimeout(fn, ms), abbrechen: id => w.clearTimeout(id) });
  StatusBaustein.steuerungen.set(w, s);
  const ohneMail = statusQuelleMail(w, s);
  const ohneKopf = statusKopf(w, s);
  const tabs = w.document.getElementById("tabmail")?.tabContainer;
  const onTab = () => s.anzeigen();
  tabs?.addEventListener("TabSelect", onTab);
  const weg = () => {
    StatusBaustein.steuerungen.delete(w);
    s.stop();
  };
  w.addEventListener("unload", weg, { once: true });
  push(() => {
    tabs?.removeEventListener("TabSelect", onTab);
    w.removeEventListener("unload", weg);
    ohneMail();
    ohneKopf();
    weg();
  });
  return s;
}

// Baustein unten in der Seitenleiste der Mail (about:3pane, Kind von #folderPane, liegt über der Liste und
// verschiebt nichts; schwebt die Leiste, wandert er mit). Vorlesen: eine leise Ansage je Vorgang (sein Ergebnis).
// Meldet dem Hauptfenster, wenn die Seitenleiste ein- oder ausgeblendet wird (Listenkopf). Rückgabe: Abschalten
function statusStueck(win, s) {
  const doc = win.document;
  const pane = doc.getElementById("folderPane");
  if (!pane || !s || pane.querySelector(":scope > .mc-status")) {
    return () => {};
  }
  const div = cls => {
    const e = doc.createElement("div");
    e.className = cls;
    return e;
  };
  const el = div("mc-status");
  el.dataset.phase = "weg";
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  const spur = div("mc-status-spur");
  const fuellung = div("mc-status-fuellung");
  spur.append(fuellung);
  const text = div("mc-status-text");
  text.setAttribute("aria-hidden", "true");
  const ansage = div("mc-status-ansage");
  el.append(spur, text, ansage);
  pane.append(el);
  let angesagt = false;
  const zeichnen = a => {
    if (el.dataset.phase != a.phase) {
      el.dataset.phase = a.phase;
    }
    if (a.phase == "weg") {
      return; // Text und Balken bleiben, während er ausblendet
    }
    const zeile = statusZeile(a);
    if (text.textContent != zeile) {
      text.textContent = zeile;
      text.title = zeile; // ganzer Text als Tooltip, wenn er gekürzt ist
    }
    el.toggleAttribute("mc-unbestimmt", a.prozent == null);
    const breite = a.prozent == null ? "" : `${Math.round(a.prozent * 10) / 10}%`;
    if (fuellung.style.width != breite) {
      fuellung.style.width = breite;
    }
    if (a.phase == "laeuft") {
      angesagt = false;
    } else if (!angesagt && zeile) {
      angesagt = true;
      ansage.textContent = zeile;
    }
  };
  const unwatch = s.beobachten(zeichnen);
  // Mail-Tab zu: Hörer an der Steuerung des Hauptfensters abmelden (Restorer laufen beim Schließen nicht)
  win.addEventListener("unload", unwatch, { once: true });
  zeichnen(s.anzeige());
  // Seitenleiste ein-, ausgeblendet oder schwebend: Listenkopf im Hauptfenster neu
  let versteckt = pane.classList.contains("collapsed-by-splitter") && !pane.classList.contains("mc-float-pane");
  const mo = new win.MutationObserver(() => {
    const jetzt = pane.classList.contains("collapsed-by-splitter") && !pane.classList.contains("mc-float-pane");
    if (jetzt != versteckt) {
      versteckt = jetzt;
      s.anzeigen();
    }
  });
  mo.observe(pane, { attributes: true, attributeFilter: ["class"] });
  // anderer Ordner offen: Dauerzustand im Listenkopf gilt für seine Konten
  const onFolder = () => versteckt && s.anzeigen();
  win.addEventListener("folderURIChanged", onFolder);
  return () => {
    win.removeEventListener("unload", unwatch);
    unwatch();
    mo.disconnect();
    win.removeEventListener("folderURIChanged", onFolder);
    el.remove();
  };
}

// ---- Verfassen-Fenster ----

// Zustand des Bausteins im Verfassen-Fenster aus Thunderbirds Elementen: null = nichts zeigen. Automatisches Sichern
// (gAutoSaving) nie; Senden sofort (Undo Send versteckt das Fenster, dann sieht man nichts), Speichern von Hand
// und „Später senden“ erst nach 0,5 s. Fehler beenden den Lauf wie jedes Ende (Thunderbird meldet sie selbst).
function statusComposeLage({ sichtbar, senden, speichern, auto, spaeter, wert, text }) {
  if (!sichtbar || auto || !(senden || speichern)) {
    return null;
  }
  const prozent = wert != null && Number(wert) > 0 ? Number(wert) : null;
  return { warten: senden && !spaeter ? 0 : STATUS_WARTEN, prozent, text: text || "" };
}

// Fokusring (F6): ohne sichtbare Statusleiste gehört sie nicht hinein; Thunderbird meldet sie sonst als erreicht,
// sobald der Sprachknopf nicht „hidden“ ist, und F6 bliebe dort hängen. Rückgabe: der entfernte Eintrag oder null
function statusFokusEntfernen(bereiche) {
  if (!Array.isArray(bereiche)) {
    return null;
  }
  const i = bereiche.findIndex(a => a?.root?.id == "status-bar");
  return i < 0 ? null : { eintrag: bereiche.splice(i, 1)[0], index: i };
}

// Baustein unten mittig im Verfassen-Fenster (Kind von #messageArea, deckende Kapsel, verschiebt nichts). Rückgabe: Abschalten
function statusCompose(win) {
  const doc = win.document;
  const meter = doc.getElementById("compose-progressmeter");
  const textEl = doc.getElementById("statusText");
  const area = doc.getElementById("messageArea");
  if (!meter || !textEl || !area || area.querySelector(":scope > .mc-vstatus")) {
    return () => {};
  }
  const s = statusSteuerung({ spaeter: (fn, ms) => win.setTimeout(fn, ms), abbrechen: id => win.clearTimeout(id) });
  const div = cls => {
    const e = doc.createElement("div");
    e.className = cls;
    return e;
  };
  const el = div("mc-vstatus");
  el.dataset.phase = "weg";
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  const spur = div("mc-status-spur");
  const fuellung = div("mc-status-fuellung");
  spur.append(fuellung);
  const text = div("mc-status-text");
  text.setAttribute("aria-hidden", "true");
  el.append(spur, text);
  area.append(el);
  // am Ende sofort weg (die 3 s des Seitenleisten-Bausteins gelten hier nicht, das Fenster schließt beim Senden)
  const zeichnen = a => {
    const phase = a.phase == "laeuft" ? "laeuft" : "weg";
    if (el.dataset.phase != phase) {
      el.dataset.phase = phase;
    }
    if (phase == "weg") {
      return;
    }
    const zeile = a.text || "";
    if (text.textContent != zeile) {
      text.textContent = zeile;
      text.title = zeile;
      el.setAttribute("aria-label", zeile);
    }
    el.toggleAttribute("mc-unbestimmt", a.prozent == null);
    const breite = a.prozent == null ? "" : `${Math.round(a.prozent * 10) / 10}%`;
    if (fuellung.style.width != breite) {
      fuellung.style.width = breite;
    }
  };
  s.beobachten(zeichnen);
  let spaeter = false;
  const onSend = e => {
    spaeter = e.detail?.msgType == Ci.nsIMsgCompDeliverMode.Later;
  };
  win.addEventListener("compose-send-message", onSend, true);
  let aktiv = false;
  const lesen = () => statusComposeLage({
    sichtbar: !meter.hidden,
    senden: !!win.gSendOperationInProgress,
    speichern: !!win.gSaveOperationInProgress,
    auto: !!win.gAutoSaving,
    spaeter,
    wert: meter.hasAttribute("value") ? meter.value : null,
    text: textEl.textContent.trim(),
  });
  const anwenden = () => {
    const l = lesen();
    if (l && !aktiv) {
      aktiv = true;
      s.melden("verfassen", { text: l.text, prozent: l.prozent, start: true, warten: l.warten });
    } else if (l) {
      s.melden("verfassen", { text: l.text, prozent: l.prozent });
    } else if (aktiv) {
      aktiv = false;
      s.melden("verfassen", { stopp: true });
      s.z.ende = null;
      s.anzeigen();
    }
  };
  const mo = new win.MutationObserver(anwenden);
  mo.observe(meter, { attributes: true, attributeFilter: ["hidden", "value"] });
  mo.observe(textEl, { childList: true, characterData: true, subtree: true });
  anwenden();
  // offene Suchleiste (liegt in #messageArea unter dem Text): der Baustein steht um ihre Höhe höher
  const suche = doc.getElementById("FindToolbar");
  const hoehe = () => el.style.setProperty("--mc-find-h", suche && !suche.hidden ? `${Math.round(suche.getBoundingClientRect().height)}px` : "0px");
  const ro = suche ? new win.ResizeObserver(hoehe) : null;
  ro?.observe(suche);
  const mo2 = suche ? new win.MutationObserver(hoehe) : null;
  mo2?.observe(suche, { attributes: true, attributeFilter: ["hidden"] });
  hoehe();
  // Fokusring: Eintrag der Statusleiste herausnehmen, sobald Thunderbird die Liste angelegt hat (nach dem Laden)
  let entfernt = null;
  let versuche = 0;
  const falle = () => {
    entfernt ||= statusFokusEntfernen(win.gFocusAreas);
    if (entfernt || win.closed || ++versuche > 40) {
      win.clearInterval(poll);
    }
  };
  const poll = win.setInterval(falle, 250);
  falle();
  // „View › Toolbars › Status Bar“ wirkt nicht mehr (die Leiste bleibt immer aus): Eintrag ausblenden, beim Abschalten zurück
  const leisteEintrag = doc.getElementById("menu_showTaskbar");
  const eintragWar = leisteEintrag?.hidden;
  if (leisteEintrag) {
    leisteEintrag.hidden = true;
  }
  return () => {
    if (leisteEintrag && eintragWar === false) {
      leisteEintrag.hidden = false;
    }
    win.clearInterval(poll);
    win.removeEventListener("compose-send-message", onSend, true);
    mo.disconnect();
    ro?.disconnect();
    mo2?.disconnect();
    s.stop();
    el.remove();
    if (entfernt && Array.isArray(win.gFocusAreas) && !win.gFocusAreas.includes(entfernt.eintrag)) {
      win.gFocusAreas.splice(Math.min(entfernt.index, win.gFocusAreas.length), 0, entfernt.eintrag);
    }
  };
}
