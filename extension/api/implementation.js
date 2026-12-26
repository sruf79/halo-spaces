/* halo.spaces – Erweiterung zum Design (Vorschau, Absenderbilder, Adressbuch, Bereiche).
 *
 * Hängt sich in die Thread-Karten jedes about:3pane-Fensters ein und ergänzt
 *  - eine zweizeilige Textvorschau (aus der Vorschau-Eigenschaft der Nachricht,
 *    bei Bedarf über folder.fetchMsgPreviewText nachgeladen),
 *  - ein rundes Absenderbild: Adressbuchfoto → BIMI-Logo → Website-Icon → Initialen.
 */

"use strict";

// Module von Thunderbird: erste Adresse, die es gibt (zieht ein Modul um,
// kommt die neue Adresse vorn dazu; keine Adresse raten). Scheitern alle,
// wirft der letzte Fehler.
function importFirst(urls) {
  let last = null;
  for (const url of urls) {
    try {
      return ChromeUtils.importESModule(url);
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error("no module address");
}
// Module, die nur einzelne Stellen brauchen, erst beim ersten Gebrauch laden:
// fehlt eines, trifft der Fehler nur diese Stelle, nicht das Laden der ganzen
// Datei. Zuweisen von außen (Logik-Tests, Prüfungen) ersetzt den Abruf.
const lazyModuleFailed = new Set();
function lazyModule(name, urls, target = globalThis) {
  const set = value => {
    Object.defineProperty(target, name, { value, writable: true, configurable: true, enumerable: true });
  };
  Object.defineProperty(target, name, {
    configurable: true,
    enumerable: true,
    get() {
      let value;
      try {
        value = importFirst(urls)[name];
      } catch (e) {
        // Protokoll je Name nur einmal; beim nächsten Gebrauch neuer Versuch
        if (!lazyModuleFailed.has(name)) {
          lazyModuleFailed.add(name);
          if (typeof log == "function") {
            log("module error", name, e);
          }
        }
        throw e;
      }
      set(value);
      return value;
    },
    set,
  });
}

// Schritte einzeln absichern: ein werfender Schritt hält die übrigen nicht
// auf. steps = [[Name, Funktion], …] in ihrer Reihenfolge; jeder Fehler gibt
// eine Protokollzeile mit dem Namen des Schritts, je Name in `seen` nur einmal
// (wiederholte Durchläufe füllen sonst das Protokoll). Gibt die Zahl der
// Fehler zurück.
function runSteps(steps, label, seen = null, report = (...parts) => log(...parts)) {
  let failed = 0;
  for (const [name, step] of steps) {
    try {
      step();
    } catch (e) {
      failed++;
      if (!seen?.has(name)) {
        seen?.add(name);
        report(`${label} step error`, name, e);
      }
    }
  }
  return failed;
}

var { ExtensionCommon } = importFirst(["resource://gre/modules/ExtensionCommon.sys.mjs"]);
var { MailServices } = importFirst(["resource:///modules/MailServices.sys.mjs"]);
lazyModule("DNS", ["resource:///modules/DNS.sys.mjs"]);
lazyModule("NetUtil", ["resource://gre/modules/NetUtil.sys.mjs"]);
lazyModule("MsgHdrToMimeMessage", ["resource:///modules/gloda/MimeMessage.sys.mjs"]);
var { ExtensionSupport } = importFirst(["resource:///modules/ExtensionSupport.sys.mjs"]);
var { setTimeout, clearTimeout, setInterval, clearInterval } = importFirst([
  "resource://gre/modules/Timer.sys.mjs",
]);

// ---------------------------------------------------------------------------
// Teile der Experiment-API in eigenen Dateien neben dieser (api/…): in
// dieselbe Umgebung laden, ihre Namen gelten danach hier wie eigene
// (Reihe „Code: implementation.js in Module zerlegen“). texte.js: DE, FR, ES,
// IT und TRANSLATIONS – die Texte der Oberfläche; die übrigen (mail.js,
// bereiche.js, import.js, kalender.js, grundlagen.js, unterhaltung.js …)
// weiter unten an ihrer alten Stelle geladen
// ---------------------------------------------------------------------------
// geladene Teile in ihrer Reihenfolge (für die Prüfung „Teile geladen“)
const loadedParts = [];
function loadPart(name) {
  const url = String(new Error().fileName).replace(/[^/]*$/, name);
  Services.scriptloader.loadSubScriptWithOptions(url, { target: globalThis, allowUnsafeURL: true });
  loadedParts.push(name);
}
loadPart("texte.js");
// tr("+{n} more", { n: 3 }) – Platzhalter in geschweiften Klammern
function uiLanguage() {
  const lang = Services.locale.appLocaleAsBCP47.split("-")[0];
  return TRANSLATIONS[lang] ? lang : "en";
}
// Datums- und Zeitformat wie im System eingestellt (Region), nicht nach der
// Sprache von Thunderbird (sonst 19/11/2026 statt 19.11.2026)
function regionLocale() {
  return Services.locale.regionalPrefsLocales?.[0] || Services.locale.appLocaleAsBCP47;
}
// Uhrzeit wie in der Mailliste: Kurzform des Systems (12/24 Stunden, Stellenzahl)
// make: liefert den Formatierer zu Optionen (Logik-Tests)
function systemTime(d, make = opts => new Services.intl.DateTimeFormat(undefined, opts)) {
  return make({ timeStyle: "short" }).format(d);
}
// Kurzes Datum zum Anzeigen und Eintippen in Reihenfolge und mit Trennzeichen
// des Systems (macOS: Sprache & Region → Datumsformat, z. B. 26.11.2026 auch
// bei englischem Thunderbird mit Region, deren Sprache 26/11/2026 schreibt);
// Tag und Monat zweistellig, Jahr ganz. Services.intl übernimmt das Muster des
// Systems nur bei dateStyle, nicht bei einzeln angegebenen Feldern.
// make: liefert den Formatierer zu Optionen (Logik-Tests)
function systemDateFormat(make = opts => new Services.intl.DateTimeFormat(undefined, opts)) {
  const NUMERIC = ["day", "month", "year"];
  let sample = null;
  try {
    sample = make({ dateStyle: "short" }).formatToParts(new Date(2026, 10, 16));
  } catch {
    // gewollt: ohne Muster des Systems wie bisher nach der Region
  }
  const usable = sample && NUMERIC.every(t => sample.filter(p => p.type == t && /^\d+$/.test(p.value)).length == 1);
  if (!usable) {
    return make({ day: "2-digit", month: "2-digit", year: "numeric" });
  }
  const parts = sample.filter(p => p.type == "literal" || NUMERIC.includes(p.type)).map(p => ({ type: p.type, value: p.value }));
  return {
    formatToParts(date) {
      const value = { day: String(date.getDate()).padStart(2, "0"), month: String(date.getMonth() + 1).padStart(2, "0"), year: String(date.getFullYear()) };
      return parts.map(p => ({ type: p.type, value: p.type == "literal" ? p.value : value[p.type] }));
    },
    format(date) {
      return this.formatToParts(date).map(p => p.value).join("");
    },
  };
}

// („Text|Zusammenhang“: gleiches englisches Wort, andere Übersetzung – z. B.
// „Open|tasks“ = „Offen“ statt „Öffnen“; angezeigt wird nur der Text)
function tr(english, vars = null) {
  const text = TRANSLATIONS[uiLanguage()]?.[english] ?? english.split("|")[0];
  return vars ? text.replace(/\{(\w+)\}/g, (all, key) => (key in vars ? String(vars[key]) : all)) : text;
}

// Erinnerung als Abstand zum Termin: negativ „before“, positiv „after“, 0 „At time“
function reminderOffsetText(seconds) {
  const mins = Math.round(Math.abs(seconds) / 60);
  if (mins == 0) {
    return tr("At time");
  }
  const dir = seconds < 0 ? "before" : "after";
  const [n, unit] = mins % 1440 == 0 ? [mins / 1440, "day"] : mins % 60 == 0 ? [mins / 60, "hour"] : [mins, "minute"];
  return n == 1 ? tr(`1 ${unit} ${dir}`) : tr(`{n} ${unit}s ${dir}`, { n });
}

// Einzahl bei der Zahl 1, sonst Mehrzahl: trn("{n} contact", "{n} contacts", 1)
function trn(one, many, n, vars = null) {
  return tr(Number(n) == 1 ? one : many, { n, ...vars });
}

// „1 Ordner“ / „3 Ordnern“: eigener Text, damit Sätze mit zwei Zahlen nicht vier Fassungen brauchen;
// kind: „in“ (Übersicht, kopiert) oder „into“ (importiert)
function foldersText(f, kind = "in") {
  return trn(`{f} folder|${kind}`, `{f} folders|${kind}`, f, { f });
}

const STYLE_ID = "mail-cards-style";
const TOOLBAR_PREF = "extensions.mailcards.toolbarApplied";
const PREVIEW_PREF = "extensions.mailcards.previewLines";
// Lichtschein und gefärbte Trennlinie in der Seitenleiste (Maintainer 13.11.2026), Standard an
const GLOW_PREF = "extensions.mailcards.sidebarGlow";
// Today-Pane-Knopf oben rechts zeigen (Häkchen im Fenster „Customize Toolbar“,
// GitHub #92), Standard an; aus setzt mc-no-today-btn am Wurzelelement
const TODAY_BTN_PREF = "extensions.mailcards.todayButton";
// Filter über der Mailliste wie Apple Mail: Klick schaltet ihn ein, Halten
// oder Rechtsklick wählt die Bedingungen (alle müssen zutreffen); Schlüssel
// sind Thunderbirds Schnellfilter, Standard „Ungelesen“
const FILTER_PREF = "extensions.mailcards.filterBy";
const FILTER_CHOICES = [
  ["unread", "Unread"],
  ["starred", "Starred"],
  ["addrBook", "Only from Contacts"],
  ["attachment", "Only Mail with Attachments"],
];
// Sortierungen im Menü „Sort by“ in Apples Reihenfolge mit den Namen der
// Richtung: [Eintrag threadPaneSortBy…Menuitem, [aufsteigend, absteigend]].
// Über die ID, weil die Werte der Einträge je Version anders heißen (ESR 153
// „dateCol“, ab 159 „byDate“). Achtung: beim Stern heißt aufsteigend bei
// Thunderbird „markierte zuerst“
const SORT_CHOICES = [
  ["Attachments", ["Without Attachments First", "With Attachments First"]],
  ["Date", ["Oldest Message on Top", "Newest Message on Top"]],
  ["Flag", ["Starred First", "Starred Last"]],
  ["From", ["A to Z", "Z to A"]],
  ["Size", ["Smallest First", "Largest First"]],
  ["Subject", ["A to Z", "Z to A"]],
  ["Recipient", ["A to Z", "Z to A"]],
  ["Unread", ["Unread First", "Unread Last"]],
  ["Tags", ["A to Z", "Z to A"]],
];
// Kontaktbilder: ein Schalter in den Einstellungen („Show contact photos in the message list“) für Fotos aus dem
// Adressbuch und der Kontakte-App und für Logos von Absender-Websites; aus: Initialen bzw. kein Bild in den Karten,
// keine Anfragen nach außen
const CONTACT_PHOTOS_PREF = "extensions.mailcards.contactPhotos";
// Reihenfolge wie in der Apple-Mail-Toolbar: Abrufen, Verfassen | Abstand |
// Antworten, Allen antworten, Weiterleiten | Archiv, Löschen, Spam |
// Verschieben | Markieren | Abstand | Suchfeld ganz rechts. Die beiden
// Abstände wachsen gleich, so steht die Mittelgruppe zwischen „Verfassen“
// und Suchfeld mittig; bei Platzmangel schrumpfen sie zuerst.
const APPLE_TOOLBAR = [
  "spacer",
  "get-messages",
  "write-message",
  "spacer",
  "reply",
  "reply-all",
  "forward-inline",
  "archive",
  "delete",
  "junk",
  "move-to",
  "mark-as",
  "spacer",
  "search-bar",
];
// Gleiches Layout in den übrigen Bereichen: Knöpfe links, Suchfeld rechts.
// Adressbuch: „Neuer Kontakt“ (mit Text) | Kapsel „Neues Adressbuch · Neue Liste“.
// bis 3.12 Vorgabe im Adressbuch – unverändert übernommen, wird sie durch die
// neue ersetzt (Anlegen jetzt über das „+“ über der Kontaktliste)
// bis 3.27 Vorgabe der Mail ohne Abstand nach „Verfassen“ – unverändert
// übernommen, wird sie durch die neue ersetzt
const OLD_MAIL_TOOLBAR = APPLE_TOOLBAR.filter((id, i) => i != 3);
const OLD_ADDRESSBOOK_TOOLBAR = ["spacer", "create-contact", "create-address-book", "create-list", "spacer", "search-bar"];
const SPACE_TOOLBARS = {
  addressbook: ["spacer", "spacer", "search-bar"],
  calendar: ["spacer", "new-event", "new-task", "spacer", "search-bar"],
  tasks: ["spacer", "new-task", "new-event", "spacer", "search-bar"],
  chat: ["spacer", "spacer", "search-bar"],
  settings: ["spacer", "spacer", "search-bar"],
};
// Feedback aus dem Hilfe-Menü geht an diese Adresse
const FEEDBACK_ADDRESS = "halo.cat@icloud.com";
// „Danke sagen“ im Info-Fenster; UTM-Parameter zeigen in Google Analytics
// der Spendenseite, dass der Aufruf aus halo.spaces kam
const DONATE_URL = "https://buymeacoffee.com/diversion"
  + "?utm_source=halo.spaces&utm_medium=thunderbird-addon&utm_campaign=donate&utm_content=about-window";
// zweiter Weg neben Buy Me a Coffee, ohne vorbelegten Betrag
const PAYPAL_URL = "https://paypal.me/neoskycat";
const CACHE_FILE = "mail-cards-logos.json";
const DAY = 24 * 60 * 60 * 1000;
const HIT_TTL = 30 * DAY;
const MISS_TTL = 7 * DAY;
const FETCH_TIMEOUT = 6000;
// Texte mit „Mac“ bzw. „macOS“ nur dort
const IS_MAC = Services.appinfo.OS == "Darwin";
// Tastenkürzel zum Ein-/Ausblenden von Seitenleiste ("sidebar"), Today-Pane ("today") und Nachrichtenbereich
// ("message", ⌃⌘M bzw. Strg+M) je System: macOS ⌃⌘S und
// ⌃⌘T, Windows und Linux Strg+B und Strg+T (Maintainer 21.11.2026; in Thunderbirds Hauptfenster beide frei, F11 für
// die Today-Pane bleibt daneben). Reine Funktionen, siehe tests/logik/kuerzel.test.mjs
function paneShortcut(pane, os) {
  const mac = os == "Darwin";
  const key = pane == "today" ? "t" : pane == "message" ? "m" : mac ? "s" : "b";
  return { key, modifiers: mac ? "accel,control" : "accel" };
}
// Gehört die Taste gerade dem Text? Strg+B heißt in einem Feld mit Formatierung (Notiz der Aufgaben) fett – dort
// schaltet es die Seitenleiste nicht; editing = der Fokus steht in einem solchen Feld
function paneShortcutBlocked(pane, os, editing) {
  return os != "Darwin" && pane == "sidebar" && !!editing;
}
// Zugriffsbuchstaben (unterstrichener Buchstabe in Beschriftungen, Knöpfen, Menüs) unter Windows und Linux wie in
// anderen Programmen dort erst mit Alt zeigen statt dauernd; die Tasten selbst wirken unverändert, nur der Strich
// fehlt. macOS hat keine (ui.key.menuAccessKey 0), ebenso wenn die Systemeinstellung „Zugriffstasten immer
// unterstreichen“ an ist (alwaysShown). Reine Funktionen, siehe tests/logik/zugriffstasten.test.mjs
function accessCuesHidden(os, menuAccessKey, alwaysShown) {
  return os != "Darwin" && menuAccessKey != 0 && !alwaysShown;
}
// Windows: SPI_GETKEYBOARDCUES steht als Bit 0x20 im ersten Byte von HKCU\Control Panel\Desktop\UserPreferencesMask
// (readBinaryValue liefert die Bytes als Zeichen)
function keyboardCuesFromMask(mask) {
  return !!(mask && mask.charCodeAt(0) & 0x20);
}
// Zustand nach einem Ereignis: Alt gedrückt zeigt die Striche; Alt allein getippt lässt sie stehen („nach Alt“),
// Alt mit einer anderen Taste (Zugriffstaste benutzt) nimmt sie beim Loslassen weg; Escape, Mausklick und Wechsel des
// Fensters nehmen sie weg. AltGr (Strg+Alt) zählt nicht. ev: { type, key, altKey, ctrlKey }
function accessCuesStep(state, ev) {
  const s = { shown: !!state?.shown, combo: !!state?.combo };
  if (ev.type == "keydown") {
    if (ev.key == "Alt") {
      return ev.ctrlKey ? s : { shown: true, combo: false };
    }
    if (ev.key == "Escape") {
      return { shown: false, combo: false };
    }
    return ev.altKey ? { shown: s.shown, combo: true } : s;
  }
  if (ev.type == "keyup" && ev.key == "Alt") {
    return s.combo ? { shown: false, combo: false } : s;
  }
  if (ev.type == "mousedown" || ev.type == "blur") {
    return { shown: false, combo: false };
  }
  return s;
}
// Striche ausblenden: globales Benutzer-Stilblatt (gilt auch in Einstellungen, Kontoeinstellungen, Unterdialogen und
// Verfassen), solange die Wurzel des Dokuments kein mc-access-cues trägt. Trifft Thunderbirds beide Wege: Beschriftung
// mit Text (text.js, <span class="accesskey">) und mit value (-moz-label-content legt den Buchstaben als <u> in den
// erzeugten Inhalt; dorthin reicht kein Stilblatt, darum steht dort solange der reine Text des value, Knöpfe und
// Menüs bleiben gleich breit; nur fehlt ohne Alt das angehängte „(X)“, wo der Buchstabe nicht im Text vorkommt).
// Die value-Regel darf nur Thunderbirds Grundregel (label[value]::before, UA-Stilblatt) ersetzen: ohne !important und
// mit :where() (Spezifität 0) gewinnt jede eigene ::before-Regel des Designs (Benutzer-Stilblatt, z. B. der
// Zustandsring vor „In Progress“ im Menü „Status“); mit !important überschrieb sie diese (rote CI 23.11.2026,
// „Aufgaben: ohne Schnelleingabe …“: Ring-Inhalt war der Text statt "")
// Tasten fängt je Fenster ein Zuhörer in der Einfangphase: Ereignisse aus Inhalts-Tabs im selben Prozess
// (about:preferences …) laufen durch das Fenster, in dem ihr Browser steht
const AccessCues = {
  ATTR: "mc-access-cues",
  SHEET: "data:text/css," + encodeURIComponent(":root:not([mc-access-cues]) label span.accesskey { text-decoration: none !important; }" +
    ":where(:root:not([mc-access-cues]) label[value][accesskey]:not([value='']))::before { content: attr(value); }"),
  os: null,
  state: { shown: false, combo: false },
  sheet: null,
  handlers: new Map(),
  systemCues() {
    if (this.os != "WINNT") {
      return false;
    }
    try {
      const key = Cc["@mozilla.org/windows-registry-key;1"].createInstance(Ci.nsIWindowsRegKey);
      key.open(key.ROOT_KEY_CURRENT_USER, "Control Panel\\Desktop", key.ACCESS_READ);
      try {
        return keyboardCuesFromMask(key.readBinaryValue("UserPreferencesMask"));
      } finally {
        key.close();
      }
    } catch {
      return false; // gewollt: Wert fehlt, dann wie Windows ab Werk (Striche erst mit Alt)
    }
  },
  wanted() {
    return accessCuesHidden(this.os, Services.prefs.getIntPref("ui.key.menuAccessKey", 0), this.systemCues());
  },
  updateSheet() {
    const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
    const uri = this.sheet || Services.io.newURI(this.SHEET);
    const has = sss.sheetRegistered(uri, sss.USER_SHEET);
    const want = this.os != null && this.wanted();
    if (want && !has) {
      sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
    } else if (!want && has) {
      sss.unregisterSheet(uri, sss.USER_SHEET);
    }
    this.sheet = uri;
  },
  // alle Dokumente aller Fenster (auch Inhalts-Tabs und Unterdialoge)
  mark(shown) {
    for (const top of Services.wm.getEnumerator(null)) {
      for (const bc of ThemeSheet.contexts(top)) {
        bc.window?.document?.documentElement?.toggleAttribute(this.ATTR, shown);
      }
    }
  },
  onEvent(ev) {
    if (ev.type == "activate") {
      this.updateSheet(); // Systemeinstellung kann sich geändert haben
      return;
    }
    const next = accessCuesStep(this.state, { type: ev.type == "deactivate" ? "blur" : ev.type, key: ev.key, altKey: ev.altKey, ctrlKey: ev.ctrlKey });
    const changed = next.shown != this.state.shown;
    this.state = next;
    if (changed) {
      this.mark(next.shown);
    }
  },
  attach(w) {
    if (this.handlers.has(w)) {
      return;
    }
    const fn = ev => this.onEvent(ev);
    for (const type of ["keydown", "keyup", "mousedown"]) {
      w.addEventListener(type, fn, true);
    }
    w.addEventListener("activate", fn);
    w.addEventListener("deactivate", fn);
    this.handlers.set(w, fn);
  },
  detach(w) {
    const fn = this.handlers.get(w);
    if (!fn) {
      return;
    }
    for (const type of ["keydown", "keyup", "mousedown"]) {
      w.removeEventListener(type, fn, true);
    }
    w.removeEventListener("activate", fn);
    w.removeEventListener("deactivate", fn);
    this.handlers.delete(w);
  },
  start(os) {
    this.stop();
    this.os = os;
    this.updateSheet();
    if (os == "Darwin") {
      return;
    }
    ExtensionSupport.registerWindowListener("mail-cards-access-cues", {
      onLoadWindow: w => this.attach(w),
      onUnloadWindow: w => this.detach(w),
    });
  },
  stop() {
    if (this.os != null && this.os != "Darwin") {
      ExtensionSupport.unregisterWindowListener("mail-cards-access-cues");
    }
    for (const w of [...this.handlers.keys()]) {
      this.detach(w);
    }
    this.mark(false);
    this.state = { shown: false, combo: false };
    this.os = null;
    this.updateSheet();
  },
};
// Faktor aus Thunderbirds Schriftgröße (≡ → Schriftgröße): gewählte durch
// Standardgröße des Systems, 1 bei Standardgröße. Die Einstellung direkt
// lesen: Thunderbirds eigener Beobachter kann nach unserem laufen
function fontScale() {
  try {
    const { UIFontSize } = ChromeUtils.importESModule("resource:///modules/UIFontSize.sys.mjs");
    const pref = Services.prefs.getIntPref("mail.uifontsize", 0);
    const os = UIFontSize.osValue;
    if (pref && os) {
      const size = Math.min(Math.max(pref, UIFontSize.MIN_VALUE), UIFontSize.MAX_VALUE);
      return Math.round(size / os * 1000) / 1000;
    }
  } catch {} // gewollt: ohne UIFontSize bzw. Wert Faktor 1
  return 1;
}

// Kontofarben – überall gleich (Mail, Adressbuch): die in den
// Kontoeinstellungen gewählte Farbe, sonst die nächste freie aus der Palette
// in Kontenreihenfolge (von anderen Konten gewählte Farben ausgelassen, erst
// wenn alle vergeben sind, wiederholt sich die Palette). Adressbücher heißen
// wie ihr Konto (Google, iCloud) und bekommen dieselbe; andere Namen eine
// feste Farbe aus dem Namen.
const ACCOUNT_PALETTE = ["#0A84FF", "#30B850", "#FF8A00", "#FF2D78", "#AF52DE", "#8E8E93"];
function accountColors() {
  const colors = new Map();
  try {
    const { FolderTreeProperties } = ChromeUtils.importESModule("resource:///modules/FolderTreeProperties.sys.mjs");
    const servers = [];
    for (const account of MailServices.accounts.accounts) {
      const server = account.incomingServer;
      if (server && server.type != "none" && !servers.includes(server)) {
        servers.push(server);
      }
    }
    const own = servers.map(server => FolderTreeProperties.getColor(server.rootFolder.URI));
    const taken = new Set(own.filter(Boolean).map(c => c.toLowerCase()));
    let free = ACCOUNT_PALETTE.filter(c => !taken.has(c.toLowerCase()));
    let next = 0;
    servers.forEach((server, i) => {
      if (colors.has(server.prettyName)) {
        return;
      }
      let color = own[i];
      if (!color) {
        if (next >= free.length) {
          free = ACCOUNT_PALETTE;
          next = 0;
        }
        color = free[next++];
      }
      colors.set(server.prettyName, color);
    });
  } catch {} // gewollt: Konten nicht lesbar, Farben aus der Palette
  return colors;
}
function accountColor(name) {
  return accountColors().get(name)
    ?? ACCOUNT_PALETTE[[...String(name)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % ACCOUNT_PALETTE.length];
}
// Farbpunkt vor Konto- und Adressbuchnamen (Ordnerliste, Adressbuchliste):
// --mc-acc an der Zeile, gezeichnet von userChrome.css
function colorAccountRows(doc, restorers = null) {
  const paint = () => {
    // Kontonamen bei jedem Lauf frisch lesen: umbenannte oder neue Konten
    // sollen ihren Punkt sofort bekommen, nicht erst nach einem Neustart
    const names = new Set();
    try {
      for (const server of MailServices.accounts.allServers) {
        if (server.type != "none") {
          names.add(server.prettyName); // „Lokale Ordner“ bleibt ohne Farbe
        }
      }
    } catch {} // gewollt: ohne Konten keine Farbpunkte
    for (const li of doc.querySelectorAll("#folderTree li, #books li.bookRow")) {
      const name = (li.querySelector(":scope > .container .name, .bookRow-name")?.textContent || "").trim();
      if (names.has(name)) {
        const c = accountColor(name);
        if (li.style.getPropertyValue("--mc-acc") != c) {
          li.style.setProperty("--mc-acc", c);
        }
      } else if (li.style.getPropertyValue("--mc-acc")) {
        li.style.removeProperty("--mc-acc");
      }
    }
  };
  paint();
  if (!doc.__mcAccRows) {
    doc.__mcAccRows = true;
    const target = doc.getElementById("folderTree") || doc.getElementById("books");
    let mo = null;
    if (target) {
      let pending = false;
      mo = new doc.defaultView.MutationObserver(() => {
        if (!pending) {
          pending = true;
          doc.defaultView.setTimeout(() => { pending = false; paint(); }, 50);
        }
      });
      mo.observe(target, { childList: true, subtree: true });
    }
    const obs = { observe: () => paint() };
    Services.obs.addObserver(obs, "server-color-changed");
    let removed = false;
    const cleanup = () => {
      mo?.disconnect();
      if (!removed) {
        removed = true;
        try {
          Services.obs.removeObserver(obs, "server-color-changed");
        } catch {} // gewollt: Beobachter schon entfernt
      }
    };
    doc.defaultView.addEventListener("unload", cleanup, { once: true });
    // beim Abschalten/Update: sonst malt die alte Fassung weiter
    restorers?.push(() => {
      cleanup();
      delete doc.__mcAccRows;
    });
  }
}

// sehr dunkle Farben (Schwarz, Dunkelgrau) brauchen im Dunkelmodus Hilfe
function isVeryDark(color) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(color).trim());
  if (!m) {
    return false;
  }
  const n = parseInt(m[1], 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 70;
}

// Adressbuch: „Total contacts …“ unten erscheint erst, wenn alle Bücher
// geladen sind – bis dahin bleibt die Zeile leer. Den zuletzt gezeigten Text
// merken und sofort zeigen; Thunderbird ersetzt ihn mit dem aktuellen Wert.
const CARD_COUNT_PREF = "extensions.mailcards.cardCountText";
function cacheCardCount(doc, restorers = null) {
  const el = doc?.getElementById("cardCount");
  if (!el || el.__mcCached) {
    return;
  }
  el.__mcCached = true;
  // Kurzform „<Anzahl> contacts“ (Zahl vorn, damit sie auch in der schmalsten
  // Seitenleiste sichtbar bleibt; Einzahl „1 contact“); der volle Satz bleibt
  // als Tooltip, zu Enges endet per CSS mit „…“
  const shorten = text => {
    const n = /(\d[\d.,\u202f\u00a0 ]*\d|\d)/.exec(text)?.[1];
    if (!n) {
      return;
    }
    const short = tr(n == "1" ? "{n} contact" : "{n} contacts", { n });
    el.title = text;
    if (el.textContent != short) {
      el.textContent = short;
      el.__mcShort = short;
    }
  };
  const full = Services.prefs.getStringPref(CARD_COUNT_PREF, "");
  if (!el.textContent.trim() && full) {
    shorten(full);
  }
  const remember = () => {
    const text = el.textContent.trim();
    if (!text || text == el.__mcShort) {
      return;
    }
    // nur die Gesamtzahl „aller Adressbücher“ merken (so öffnet das Adressbuch)
    if (el.hasAttribute("data-l10n-id") && doc.getElementById("books")?.selectedIndex == 0 &&
        text != Services.prefs.getStringPref(CARD_COUNT_PREF, "")) {
      Services.prefs.setStringPref(CARD_COUNT_PREF, text);
    }
    shorten(text);
  };
  remember();
  const mo = new doc.defaultView.MutationObserver(remember);
  mo.observe(el, { childList: true, characterData: true, subtree: true });
  restorers?.push(() => {
    mo.disconnect();
    delete el.__mcCached;
  });
}

// Einstellungen → Appearance: „Erscheinungsbild“ Automatisch / Hell / Dunkel.
// Schaltet zwischen Thunderbirds eingebauten Themes um; das Design folgt dem
// über prefers-color-scheme (die Themes „System“, „Light“, „Dark“).
const APPEARANCE_THEMES = {
  auto: "default-theme@mozilla.org",
  light: "thunderbird-compact-light@mozilla.org",
  dark: "thunderbird-compact-dark@mozilla.org",
};
// Kennung dieser geladenen Fassung: Einfügungen einer älteren Fassung (Update
// ohne Neustart, 3.2.0 räumte sie nicht weg) werden ersetzt statt übernommen
const HOOK_OWNER = {};
// vorhandenes Element dieser Fassung liefern, das einer älteren entfernen
function ownedElement(doc, id) {
  const el = doc.getElementById(id);
  if (el && el.__mcOwner !== HOOK_OWNER) {
    el.remove();
    return null;
  }
  return el;
}

// Adressbuch: kleine Überschrift über der Liste wie „Favoriten“ in der Mail
// und „Kalender“ im Kalender
function hookBooksHeader(cw, restorers = null) {
  const doc = cw.document;
  const books = doc.getElementById("books");
  if (!books || ownedElement(doc, "mcBooksHeader")) {
    return;
  }
  const header = doc.createElement("div");
  header.id = "mcBooksHeader";
  header.__mcOwner = HOOK_OWNER;
  header.textContent = tr("Address Books");
  books.before(header);
  restorers?.push(() => header.remove());
}

function hookAppearanceChoice(cw, restorers = null) {
  const doc = cw.document;
  const colorGroup = doc.getElementById("colorGroup");
  if (!colorGroup) {
    return;
  }
  const existing = ownedElement(doc, "mcAppearanceGroup");
  if (existing) {
    // Thunderbird blendet beim Seitenwechsel alles ohne passende Kategorie aus
    existing.setAttribute("data-category", "paneAppearance");
    existing.hidden = colorGroup.hidden;
    return;
  }
  const X = "http://www.w3.org/1999/xhtml";
  const group = doc.createElementNS(X, "fieldset");
  group.id = "mcAppearanceGroup";
  group.__mcOwner = HOOK_OWNER;
  group.setAttribute("data-category", "paneAppearance");
  group.hidden = colorGroup.hidden;
  const legend = doc.createElementNS(X, "legend");
  legend.textContent = tr("Appearance");
  // Bildauswahl wie Thunderbirds „Message list view style“ (Klasse appearance-options):
  // drei Kacheln Hell, Dunkel, Auto mit Fenstergrafik wie in den Systemeinstellungen
  const label = doc.createXULElement("label");
  label.setAttribute("value", tr(IS_MAC ? "Light, dark or follow macOS" : "Light, dark or follow the system"));
  label.setAttribute("control", "mcAppearance");
  const list = doc.createXULElement("radiogroup");
  list.id = "mcAppearance";
  list.className = "indent appearance-options mc-appearance-tiles";
  for (const [value, text, tip] of [["light", tr("Light")], ["dark", tr("Dark")], ["auto", tr("System"), tr("Same as the system")]]) {
    const item = doc.createXULElement("radio");
    item.id = `mcAppearance-${value}`;
    item.setAttribute("value", value);
    item.setAttribute("label", text);
    if (tip) {
      item.setAttribute("tooltiptext", tip);
    }
    list.appendChild(item);
  }
  const row = doc.createXULElement("vbox");
  row.append(label, list);
  // eigenes Theme (keins der drei): nur ein Hinweis, nichts wird umgestellt (GitHub #55)
  const note = doc.createElementNS(X, "p");
  note.id = "mcThemeNote";
  note.className = "mc-theme-note";
  note.textContent = tr("You are using a custom theme. It can change how halo.spaces looks. If something looks wrong, try the default theme first.");
  note.hidden = true;
  group.append(legend, row, note);
  colorGroup.before(group);
  restorers?.push(() => group.remove());
  const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
  const sync = async () => {
    const themes = await AddonManager.getAddonsByTypes(["theme"]);
    const active = themes.find(a => a.isActive)?.id;
    const key = Object.keys(APPEARANCE_THEMES).find(k => APPEARANCE_THEMES[k] == active);
    if (key) {
      list.value = key;
    } else {
      // keine der drei Wahlen trifft zu: Auswahl leer statt fälschlich „Auto“
      list.selectedIndex = -1;
    }
    note.hidden = !!key || !active;
  };
  sync();
  // Theme anderswo gewechselt (Add-ons-Verwaltung): Auswahl und Hinweis nachziehen
  const listener = {
    onEnabled: a => a.type == "theme" && sync(),
    onDisabled: a => a.type == "theme" && sync(),
  };
  AddonManager.addAddonListener(listener);
  const stop = () => AddonManager.removeAddonListener(listener);
  cw.addEventListener("unload", stop, { once: true });
  restorers?.push(stop);
  list.addEventListener("command", async () => {
    const addon = APPEARANCE_THEMES[list.value] && await AddonManager.getAddonByID(APPEARANCE_THEMES[list.value]);
    await addon?.enable();
  });
}

// Einstellungen → „Chat & More“ (Kategorie Chat): Thunderbirds Chat-Einstellungen
// nur, wenn auf dem fünften Platz der Bereichsleiste Chat steht (gewählt in den
// halo.spaces-Einstellungen); sonst steht an ihrer Stelle ein Hinweis, was der
// Platz gerade zeigt.
function hookChatCategory(cw, restorers = null) {
  const doc = cw.document;
  const X = "http://www.w3.org/1999/xhtml";
  const cat = doc.getElementById("category-chat");
  // Name der Kategorie und Überschrift der Seite
  const renamed = [];
  for (const el of [cat?.querySelector(".category-name"), doc.querySelector("#chatPaneCategory h1")]) {
    if (el && !el.hasAttribute("mc-renamed")) {
      renamed.push([el, el.getAttribute("data-l10n-id")]);
      el.setAttribute("mc-renamed", "");
      el.removeAttribute("data-l10n-id");
      el.textContent = tr("Chat & More");
    }
  }
  if (cat) {
    cat.setAttribute("tooltiptext", tr("Chat & More"));
  }
  if (renamed.length) {
    restorers?.push(() => {
      for (const [el, id] of renamed) {
        el.removeAttribute("mc-renamed");
        if (id) {
          el.setAttribute("data-l10n-id", id);
        }
      }
    });
  }
  const header = doc.getElementById("chatPaneCategory");
  if (!header || ownedElement(doc, "mcFifthGroup")) {
    return;
  }
  const el = (tag, props = {}) => Object.assign(doc.createElementNS(X, tag), props);
  // die Wahl selbst steht seit 20.11.2026 in den halo.spaces-Einstellungen (Gruppe „Fifth space“,
  // options/sections.js); hier bleibt nur der Hinweis, was der Platz statt Chat zeigt
  const group = el("fieldset", { id: "mcFifthGroup" });
  group.__mcOwner = HOOK_OWNER;
  group.setAttribute("data-category", "paneChat");
  const getPref = (pref, def) => Services.prefs.getStringPref(pref, def);
  const hint = el("p", { id: "mcFifthHint", className: "mc-fifth-hint" });
  group.append(hint);
  // wie die übrigen Teile der Seite: solange „Chat & More“ nicht gewählt ist, versteckt (Thunderbird
  // blendet beim Wechsel nur aus, was schon da war – sonst stand der Hinweis unten in General)
  group.hidden = !!header.hidden;
  header.after(group);
  const fill = () => {
    const mode = FifthSpace.mode();
    const addonText = tr("Space of an add-on");
    const chosen = FifthSpace.addonChoice(Services.wm.getMostRecentWindow("mail:3pane"));
    // Hinweis, solange Thunderbirds Chat-Einstellungen ausgeblendet sind
    const current = mode == "addon" ? chosen?.title || addonText
      : mode == "web" ? getPref(FIFTH_URL_PREF, "") || tr("Website") : tr("Nothing");
    hint.textContent = tr("The chat settings appear here when Chat is chosen. Shown instead: {what}", { what: current });
    hint.hidden = mode == "chat";
    doc.documentElement.setAttribute("mc-fifth", mode);
  };
  fill();
  const prefs = [FIFTH_PREF, FIFTH_ADDON_PREF, FIFTH_URL_PREF];
  // Beobachter mit dem Einstellungs-Tab abmelden: sonst rief jede spätere
  // Änderung der Einstellung fill() im geschlossenen Dokument auf („Refusing
  // to execute function from global in which script is disabled“, tausendfach)
  const unwatch = () => prefs.forEach(pref => Services.prefs.removeObserver(pref, observer));
  const observer = {
    observe: () => {
      if (Cu.isDeadWrapper(doc) || !doc.defaultView || doc.defaultView.closed) {
        unwatch();
        return;
      }
      fill();
    },
  };
  prefs.forEach(pref => Services.prefs.addObserver(pref, observer));
  doc.defaultView?.addEventListener("unload", unwatch, { once: true });
  // Erweiterungen mit eigenem Bereich können später dazukommen: beim Öffnen einer Kategorie neu lesen
  doc.addEventListener("paneSelected", fill);
  restorers?.push(() => {
    unwatch();
    if (Cu.isDeadWrapper(doc)) {
      return;
    }
    doc.defaultView?.removeEventListener("unload", unwatch);
    doc.removeEventListener("paneSelected", fill);
    doc.documentElement.removeAttribute("mc-fifth");
    group.remove();
  });
}

// Einstellungen: Kontoeinstellungen, Add-ons und halo.spaces als eigene
// Kategorien in der Seitenleiste. Ihr Inhalt erscheint rechts im selben Tab
// (die Seitenleiste mit General, Appearance … bleibt stehen) – statt wie bei
// Thunderbird in eigenen Tabs über die Links unten in der Leiste. Diese
// Links bleiben im Dokument (Thunderbird ruft sie evtl. selbst auf), nur
// ausgeblendet. Die halo.spaces-Seite ist dieselbe wie „Add-ons → halo.spaces
// → Einstellungen“ (options_ui), eingebettet wie dort.
const PREF_PANES = [
  { value: "paneMcAccounts", footer: "accountButton", name: "Account Settings", src: "about:accountsettings" },
  // Regeln wie Apple Mail: eine Liste über alle Konten (Entscheidung des
  // Maintainers vom 9.11.2026: letzter Punkt der ersten Gruppe nach Composition)
  { value: "paneMcRules", name: "Rules", rules: true },
  { value: "paneMcAddons", footer: "addonsButton", name: "Add-ons and Themes", src: "about:addons" },
  // Symbol ohne seine weiße Kachel; der Ausschnitt lässt den weichen Rand des Rings ganz drin (enger wirkte er dick und kantig)
  { value: "paneMcHalo", label: "halo.spaces", icon: "resource://mailcards/about/icon.svg", crop: "3 3 58 58", options: true },
];
const HALO_PANE = "paneMcHalo";
const RULES_PANE = "paneMcRules";

// Einstellungen → Regeln: alle Regeln (Thunderbirds Nachrichtenfilter) aller
// Konten in einer Liste wie in Apple Mail – Häkchen schaltet ein/aus, das
// Konto steht unter dem Namen; Hinzufügen, Bearbeiten, Duplizieren, Entfernen
// über Thunderbirds Regel-Editor. Thunderbird führt Regeln je Konto: eine neue
// Regel kommt ins Konto der gewählten Regel bzw. (mehrere Konten) ins
// gewählte aus dem Menü des Knopfs
// Bearbeiten und Duplizieren nur für lesbare Regeln, wie Thunderbirds Filterfenster
function ruleEditable(sel) {
  return !!sel && !sel.filter?.unparseable;
}
function ruleLists() {
  const out = [];
  // (Reihenfolge der Konten wie in Thunderbird)
  for (const server of MailServices.accounts.accounts.map(a => a.incomingServer).filter(Boolean)) {
    try {
      if (server.canHaveFilters) {
        out.push({ server, list: server.rootFolder.getEditableFilterList(null) });
      }
    } catch (e) {
      debugLog("rule list", server?.prettyName);
      log("rule list", e);
    }
  }
  return out;
}

// Titel des nächsten Protokollfensters (gesetzt vor dem Öffnen, angewendet im Fenster-Hook)
let ruleLogTitle = "";

function buildRulesPane(cw, box) {
  const doc = cw.document;
  const X = "http://www.w3.org/1999/xhtml";
  const el = (tag, cls, text) => {
    const e = doc.createElementNS(X, tag);
    if (cls) {
      e.className = cls;
    }
    if (text != null) {
      e.textContent = text;
    }
    return e;
  };
  const wrap = el("div", "mc-rules");
  const head = el("h1", "mc-rules-title", tr("Rules"));
  const list = el("div", "mc-rules-list");
  list.id = "mcRulesList";
  list.setAttribute("role", "listbox");
  list.tabIndex = 0;
  const bar = el("div", "mc-rules-buttons");
  const btn = (id, text) => {
    const b = el("button", null, text);
    b.id = id;
    bar.append(b);
    return b;
  };
  const add = btn("mcRuleAdd", tr("Add Rule"));
  const edit = btn("mcRuleEdit", tr("Edit"));
  const dup = btn("mcRuleDuplicate", tr("Duplicate"));
  const del = btn("mcRuleRemove", tr("Remove"));
  const logBtn = btn("mcRuleLog", tr("Show Log"));
  const menu = doc.createXULElement("menupopup");
  menu.id = "mcRuleAddMenu";
  const ctx = doc.createXULElement("menupopup");
  ctx.id = "mcRuleContextMenu";
  // Vorleseprogramme: neuer Platz nach dem Verschieben
  const say = el("div", "mc-rules-say");
  say.setAttribute("role", "status");
  say.setAttribute("aria-live", "polite");
  wrap.append(head, list, bar, say);
  box.append(wrap, menu, ctx);
  let selected = null; // { list, filter }
  const mailWin = () => Services.wm.getMostRecentWindow("mail:3pane");
  const save = l => {
    try {
      l.saveToDefaultFile();
    } catch (e) {
      log("rules save", e);
    }
  };
  const indexOf = (l, f) => {
    for (let i = 0; i < l.filterCount; i++) {
      if (l.getFilterAt(i) == f) {
        return i;
      }
    }
    return -1;
  };
  const sync = () => {
    del.disabled = !selected;
    edit.disabled = dup.disabled = !ruleEditable(selected);
    add.disabled = !ruleLists().length;
    logBtn.disabled = !ruleLists().length;
  };
  const select = row => {
    for (const r of list.children) {
      r.toggleAttribute("selected", r == row);
      r.setAttribute("aria-selected", r == row);
    }
    selected = row?.__mcRule || null;
    sync();
  };
  const fill = () => {
    const keep = selected?.filter;
    const scroll = list.scrollTop;
    list.replaceChildren();
    selected = null;
    const lists = ruleLists();
    const many = lists.length > 1;
    for (const { server, list: l } of lists) {
      for (let i = 0; i < l.filterCount; i++) {
        const filter = l.getFilterAt(i);
        const row = el("div", "mc-rule");
        row.setAttribute("role", "option");
        row.__mcRule = { list: l, filter };
        const check = el("input");
        check.type = "checkbox";
        check.checked = filter.enabled;
        check.setAttribute("aria-label", filter.filterName);
        check.addEventListener("change", () => {
          if (filter.unparseable && check.checked) {
            check.checked = false;
            return;
          }
          filter.enabled = check.checked;
          save(l);
        });
        const text = el("div", "mc-rule-text");
        text.append(el("div", "mc-rule-name", filter.filterName));
        if (many) {
          text.append(el("div", "mc-rule-account", server.prettyName));
        }
        row.append(check, text);
        row.addEventListener("mousedown", e => {
          select(row);
          if (e.button == 0 && e.target != check) {
            startDrag(row, e);
          }
        });
        row.addEventListener("dblclick", e => {
          if (e.target != check) {
            editRule();
          }
        });
        list.append(row);
        if (filter == keep) {
          select(row);
        }
      }
    }
    if (!list.children.length) {
      list.append(el("div", "mc-rules-empty", tr("No Rules")));
    }
    list.scrollTop = scroll;
    sync();
  };
  // Reihenfolge: Thunderbird führt die Regeln je Konto in Listenreihenfolge aus.
  // `to` ist die Einfügestelle 0..Anzahl in der Liste des Kontos vor dem Entfernen
  const moveRule = (sel, to) => {
    const { list: l, filter } = sel;
    const from = indexOf(l, filter);
    if (from < 0 || to == from || to == from + 1 || to < 0 || to > l.filterCount) {
      return false;
    }
    l.removeFilter(filter);
    l.insertFilterAt(to > from ? to - 1 : to, filter);
    save(l);
    fill();
    const n = indexOf(l, filter) + 1;
    say.textContent = tr("{name}, {n} of {total}", { name: filter.filterName, n, total: l.filterCount });
    list.querySelector(".mc-rule[selected]")?.scrollIntoView({ block: "nearest" });
    return true;
  };
  const stepRule = dir => {
    if (!selected) {
      return;
    }
    const i = indexOf(selected.list, selected.filter);
    const j = i + dir;
    if (j >= 0 && j < selected.list.filterCount) {
      moveRule(selected, dir > 0 ? j + 1 : j);
    }
  };
  // Ziehen der ganzen Zeile (außer Häkchen): Einfügelinie nur im eigenen Konto
  let drag = null;
  const dropTarget = e => {
    const rows = [...list.querySelectorAll(".mc-rule")].filter(r => r.__mcRule.list == drag.row.__mcRule.list);
    if (!rows.length) {
      return null;
    }
    const lr = list.getBoundingClientRect();
    if (e.clientX < lr.left || e.clientX > lr.right) {
      return null;
    }
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      if (e.clientY >= b.top && e.clientY < b.bottom) {
        const after = e.clientY > b.top + b.height / 2;
        const at = indexOf(r.__mcRule.list, r.__mcRule.filter) + (after ? 1 : 0);
        return { row: r, after, at };
      }
    }
    return null;
  };
  const endDrag = apply => {
    if (!drag) {
      return;
    }
    const d = drag;
    drag = null;
    cw.clearInterval(d.timer);
    doc.removeEventListener("mousemove", d.move, true);
    doc.removeEventListener("mouseup", d.up, true);
    doc.removeEventListener("keydown", d.key, true);
    list.querySelector(".mc-rule[mc-drop]")?.removeAttribute("mc-drop");
    d.row.removeAttribute("mc-dragging");
    if (apply && d.active && d.target && d.target.at != d.from && d.target.at != d.from + 1) {
      moveRule(d.row.__mcRule, d.target.at);
    }
  };
  function startDrag(row, e0) {
    endDrag(false);
    const d = {
      row, active: false, target: null, y: e0.clientY, from: indexOf(row.__mcRule.list, row.__mcRule.filter),
    };
    drag = d;
    d.move = e => {
      d.y = e.clientY;
      if (!d.active) {
        if (Math.abs(e.clientY - e0.clientY) < 4) {
          return;
        }
        d.active = true;
        row.setAttribute("mc-dragging", "");
      }
      list.querySelector(".mc-rule[mc-drop]")?.removeAttribute("mc-drop");
      const t = dropTarget(e);
      d.target = t && t.at != d.from && t.at != d.from + 1 ? t : null;
      d.target?.row.setAttribute("mc-drop", d.target.after ? "after" : "before");
    };
    d.up = () => endDrag(true);
    d.key = e => {
      if (e.key == "Escape") {
        e.preventDefault();
        e.stopPropagation();
        endDrag(false);
      }
    };
    // am oberen und unteren Rand rollt die Liste mit
    d.timer = cw.setInterval(() => {
      if (!d.active) {
        return;
      }
      const lr = list.getBoundingClientRect();
      if (d.y < lr.top + 20) {
        list.scrollTop -= 12;
      } else if (d.y > lr.bottom - 20) {
        list.scrollTop += 12;
      }
    }, 30);
    doc.addEventListener("mousemove", d.move, true);
    doc.addEventListener("mouseup", d.up, true);
    doc.addEventListener("keydown", d.key, true);
  }
  // Thunderbirds Editor (modal): args.refresh nach OK – der Editor schreibt
  // nicht selbst auf die Platte
  const editor = (l, args) => {
    args.filterList = l;
    mailWin()?.openDialog("chrome://messenger/content/FilterEditor.xhtml", "FilterEditor",
      "chrome,modal,titlebar,resizable,centerscreen", args);
    if (args.refresh) {
      save(l);
      if (args.newFilter) {
        selected = { list: l, filter: args.newFilter };
      }
      fill();
    }
  };
  const newRule = l => editor(l, { filterPosition: l.filterCount });
  function editRule() {
    if (ruleEditable(selected)) {
      editor(selected.list, { filter: selected.filter });
    }
  }
  add.addEventListener("click", () => {
    const lists = ruleLists();
    if (selected || lists.length == 1) {
      newRule(selected?.list || lists[0].list);
      return;
    }
    menu.replaceChildren();
    for (const { server, list: l } of lists) {
      const item = doc.createXULElement("menuitem");
      item.setAttribute("label", server.prettyName);
      item.addEventListener("command", () => newRule(l));
      menu.append(item);
    }
    menu.openPopup(add, "after_start");
  });
  edit.addEventListener("click", editRule);
  const duplicateRule = () => {
    if (ruleEditable(selected)) {
      editor(selected.list, { copiedFilter: selected.filter, filterPosition: indexOf(selected.list, selected.filter) + 1 });
    }
  };
  dup.addEventListener("click", duplicateRule);
  // Protokoll: Thunderbirds Fenster (nicht sperrend) mit der Regelliste des Kontos
  const showLog = (l, server, many) => {
    ruleLogTitle = many ? tr("Rule Log: {name}", { name: server.prettyName }) : tr("Rule Log");
    mailWin()?.openDialog("chrome://messenger/content/viewLog.xhtml", "",
      "chrome,modeless,titlebar,resizable,centerscreen", { filterList: l });
  };
  logBtn.addEventListener("click", () => {
    const lists = ruleLists();
    if (lists.length == 1) {
      showLog(lists[0].list, lists[0].server, false);
      return;
    }
    menu.replaceChildren();
    for (const { server, list: l } of lists) {
      const item = doc.createXULElement("menuitem");
      item.setAttribute("label", server.prettyName);
      item.addEventListener("command", () => showLog(l, server, true));
      menu.append(item);
    }
    menu.openPopup(logBtn, "after_start");
  });
  // Kontextmenü der Zeile: Edit, Duplicate | Move Up, Move Down | Remove
  const ctxItem = (label, fn, id) => {
    const item = doc.createXULElement("menuitem");
    item.setAttribute("label", tr(label));
    item.id = id;
    item.addEventListener("command", fn);
    ctx.append(item);
    return item;
  };
  const ctxEdit = ctxItem("Edit", () => editRule(), "mcRuleCtxEdit");
  const ctxDup = ctxItem("Duplicate", duplicateRule, "mcRuleCtxDuplicate");
  ctx.append(doc.createXULElement("menuseparator"));
  const ctxUp = ctxItem("Move Up", () => stepRule(-1), "mcRuleCtxUp");
  const ctxDown = ctxItem("Move Down", () => stepRule(1), "mcRuleCtxDown");
  ctx.append(doc.createXULElement("menuseparator"));
  ctxItem("Remove", () => del.click(), "mcRuleCtxRemove");
  ctx.addEventListener("popupshowing", () => {
    ctxEdit.disabled = ctxDup.disabled = !ruleEditable(selected);
    const i = selected ? indexOf(selected.list, selected.filter) : -1;
    ctxUp.disabled = i <= 0;
    ctxDown.disabled = i < 0 || i >= selected.list.filterCount - 1;
  });
  list.addEventListener("contextmenu", e => {
    const row = e.target.closest?.(".mc-rule") || list.querySelector(".mc-rule[selected]");
    if (!row) {
      return;
    }
    e.preventDefault();
    select(row);
    if (e.button == 2 || e.screenX || e.screenY) {
      ctx.openPopupAtScreen(e.screenX, e.screenY, true);
    } else {
      ctx.openPopup(row, "after_start", 0, 0, true);
    }
  });
  del.addEventListener("click", () => {
    if (!selected) {
      return;
    }
    const { list: l, filter } = selected;
    const ok = Services.prompt.confirmEx(cw, tr("Rules"), tr("Remove the rule “{name}”?", { name: filter.filterName }),
      Services.prompt.STD_YES_NO_BUTTONS, "", "", "", null, {}) == 0;
    if (ok) {
      l.removeFilter(filter);
      save(l);
      selected = null;
      fill();
    }
  });
  list.addEventListener("keydown", e => {
    const rows = [...list.querySelectorAll(".mc-rule")];
    const i = rows.findIndex(r => r.hasAttribute("selected"));
    if ((e.key == "ArrowDown" || e.key == "ArrowUp") && e.altKey) {
      e.preventDefault();
      stepRule(e.key == "ArrowDown" ? 1 : -1);
    } else if (e.key == "ArrowDown" || e.key == "ArrowUp") {
      e.preventDefault();
      select(rows[Math.max(0, Math.min(rows.length - 1, i + (e.key == "ArrowDown" ? 1 : -1)))] || null);
    } else if (e.key == "Enter") {
      editRule();
    } else if (e.key == "Backspace" || e.key == "Delete") {
      del.click();
    }
  });
  // beim Zurückkommen neu lesen (Regeln aus „Regel aus E-Mail erstellen …“ oder Thunderbirds Fenster)
  doc.addEventListener("paneSelected", () => {
    if (box.isConnected && !box.hidden) {
      fill();
    }
  });
  fill();
}

// Mail → Rules… und „Regeln …“ unter General öffnen die Seite statt
// Thunderbirds Fenster
async function openRulesSettings(w) {
  return openHaloSettings(w, RULES_PANE);
}
const dataURIs = new Map();
// Zuschnitt eines Symbols: neuer viewBox („x y b h“) und ohne die Kachel. Kachel ist das erste <rect>
// außerhalb von <defs>/<clipPath>/<mask>/<pattern>/<symbol> – nicht das erste beliebige, sonst leert ein
// Rechteck im clipPath den Zuschnitt und vom Symbol bleibt nur die Kachel (leeres weißes Quadrat).
// Besteht die Kachel aus mehreren Rechtecken (Fläche, Lichtkante, Haarlinie), tragen sie die Klasse „kachel“
// und fallen alle weg (sonst blieben die Ecken der Kanten im Zuschnitt sichtbar)
function cropSvg(text, crop) {
  text = text.replace(/viewBox="[^"]*"/, `viewBox="${crop}"`);
  const inDefs = [...text.matchAll(/<(defs|clipPath|mask|pattern|symbol)\b[^>]*>[^]*?<\/\1>/g)].map(m => [m.index, m.index + m[0].length]);
  const draussen = [...text.matchAll(/<rect\b[^>]*\/>/g)].filter(m => !inDefs.some(([a, b]) => m.index >= a && m.index < b));
  const kachel = draussen.filter(m => /\bclass="[^"]*\bkachel\b/.test(m[0]));
  for (const m of (kachel.length ? kachel : draussen.slice(0, 1)).reverse()) {
    text = text.slice(0, m.index) + text.slice(m.index + m[0].length);
  }
  return text;
}
function dataURI(url, crop = null) {
  const key = url + (crop || "");
  if (!dataURIs.has(key)) {
    const channel = NetUtil.newChannel({ uri: url, loadUsingSystemPrincipal: true });
    const stream = channel.open();
    let text = NetUtil.readInputStreamToString(stream, stream.available(), { charset: "UTF-8" });
    stream.close();
    if (crop) {
      text = cropSvg(text, crop);
    }
    dataURIs.set(key, "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text));
  }
  return dataURIs.get(key);
}
function hookPrefCategories(cw, restorers = null) {
  const doc = cw.document;
  const categories = doc.getElementById("categories");
  const deck = doc.getElementById("paneDeck");
  // Fußzeile wartet (mc-footer-wait, gesetzt vor dem ersten Bild im docObserver): jetzt steht fest, ob sie bleibt
  const footerDone = () => doc.documentElement?.removeAttribute("mc-footer-wait");
  if (!categories || !deck || typeof cw.register_module != "function") {
    if (doc.readyState == "complete") {
      footerDone();
    }
    return;
  }
  if (ownedElement(doc, "mcCat-" + HALO_PANE)) {
    footerDone();
    return;
  }
  // Reste einer älteren Fassung (Update ohne Neustart) entfernen – auch die Zeilen der Suchtreffer
  // (.mc-halo-found): blieben sie stehen, hängte jeder Aufruf einen weiteren Satz an, und die Suche
  // zeigte jedes Ergebnis mehrfach
  for (const old of doc.querySelectorAll(".mc-embed-cat, .mc-embed-pane, .mc-subcats, .mc-halo-found")) {
    old.remove();
  }
  // Kontoeinstellungen und Add-ons laufen nicht innerhalb dieser Seite: Sie
  // greifen auf „top“ zu (top.frames.contentFrame …), das wäre hier die
  // Einstellungsseite. Ihr Browser liegt deshalb im Hauptfenster über der
  // Fläche rechts der Seitenleiste – wie in einem eigenen Tab
  const host = cw.browsingContext?.embedderElement?.parentNode;
  const overlays = new Map();
  const detach = [];
  const X = "http://www.w3.org/1999/xhtml";
  // Name wie Thunderbird ihn in der Fußzeile zeigt; ist die nach 6 s noch
  // nicht übersetzt oder fehlt der Link ganz (z. B. Windows), der eigene
  // (sonst fehlten die Kategorien ganz)
  const since = cw.__mcPrefSince || (cw.__mcPrefSince = Date.now());
  const late = Date.now() - since > 6000;
  const labelOf = pane => {
    const link = pane.footer ? doc.getElementById(pane.footer) : null;
    return pane.label || (pane.rules && tr(pane.name)) || link?.querySelector(".sidebar-footer-label")?.textContent.trim() ||
      link?.querySelector(".sidebar-footer-label")?.getAttribute("value") ||
      ((late || (pane.footer && !link)) && pane.name ? tr(pane.name) : "");
  };
  // alle Kategorien auf einmal: ist eine Fußzeile noch nicht übersetzt
  // (langsamer Start, z. B. Linux), gleich noch einmal – sonst stünde
  // halo.spaces schon da und Konten/Add-ons kämen nie dazu (der Aufruf oben
  // bricht dann ab); ein Nachversuch zur Zeit, egal wie oft man gerufen wird
  if (host && PREF_PANES.some(p => !labelOf(p))) {
    if (!cw.__mcPrefRetry) {
      cw.__mcPrefRetry = cw.setTimeout(() => {
        cw.__mcPrefRetry = 0;
        try {
          hookPrefCategories(cw, restorers);
        } catch (e) {
          log("pref categories retry error", e);
        }
      }, 150);
    }
    return;
  }
  cw.__mcPrefSince = 0;
  const added = [];
  for (const pane of PREF_PANES) {
    const link = pane.footer ? doc.getElementById(pane.footer) : null;
    const label = labelOf(pane);
    if (!label || (!pane.options && !pane.rules && !host)) {
      continue;
    }
    const item = doc.createXULElement("richlistitem");
    item.id = "mcCat-" + pane.value;
    item.__mcOwner = HOOK_OWNER;
    item.className = "category mc-embed-cat";
    item.setAttribute("value", pane.value);
    item.setAttribute("align", "center");
    item.setAttribute("tooltiptext", label);
    const img = doc.createElementNS(X, "img");
    img.className = "category-icon";
    img.setAttribute("alt", "");
    // about:preferences lässt Bilder nur aus chrome:, data: … zu (CSP) – eigenes Symbol als data:
    img.src = pane.icon ? dataURI(pane.icon, pane.crop) : link?.querySelector("img")?.src || "";
    const name = doc.createXULElement("label");
    name.className = "category-name";
    name.setAttribute("flex", "1");
    name.textContent = label;
    item.append(img, name);
    categories.append(item);
    if (pane.value == HALO_PANE) {
      item.toggleAttribute("mc-update", !!UpdateNote.pending);
    }
    // Unterpunkte der Seite direkt darunter (nur bei gewählter Kategorie sichtbar)
    let subs = null;
    if (pane.src) {
      subs = doc.createXULElement("vbox");
      subs.className = "mc-subcats";
      subs.id = "mcSub-" + pane.value;
      subs.hidden = true;
      categories.append(subs);
      added.push(subs);
    }
    // Inhalt: leere Fläche (Thunderbird zeigt beim Wechsel nur, was zur
    // Kategorie gehört), die Seite lädt erst beim ersten Öffnen
    const box = doc.createXULElement("vbox");
    box.className = "mc-embed-pane";
    box.id = "mcPane-" + pane.value;
    box.setAttribute("data-category", pane.value);
    // nicht in der Suche der Einstellungen (dort fände man ihren Inhalt nicht)
    box.setAttribute("data-hidden-from-search", "true");
    box.setAttribute("data-subpanel", "true");
    box.hidden = true;
    deck.append(box);
    const init = () => {
      if (pane.rules) {
        if (!box.firstChild) {
          buildRulesPane(cw, box);
        }
      } else if (pane.options) {
        loadOptionsPane(cw, box);
      } else if (!overlays.has(pane.value)) {
        const browserEl = embedPage(host, pane.src);
        overlays.set(pane.value, browserEl);
        detach.push(attachSubnav(subs, browserEl, pane.src));
        if (pane.src == "about:accountsettings") {
          const topWin = host.ownerDocument.defaultView;
          detach.push(watchAccountPage(browserEl, topWin,
            () => topWin.document.getElementById("tabmail")?.currentTabInfo?.browser?.contentWindow == cw));
        }
        mark();
      }
    };
    try {
      cw.register_module(pane.value, { init });
    } catch (e) {
      log("pref pane register error", pane.value, e);
    }
    added.push(item, box);
  }
  if (!added.length) {
    return;
  }
  // Gruppen nach Nutzung, nur durch Abstand getrennt (spaces.css): General,
  // Account Settings, Appearance, Notifications (ab Thunderbird 163, an seinem
  // Platz), Composition · Privacy & Security, Calendar, Chat · Add-ons and
  // Themes, halo.spaces, Kategorien anderer Add-ons, Beta Features (ab 163, nur
  // im Beta-Kanal), Export for Mobile ganz unten
  const calCat = doc.getElementById("category-calendar");
  const calNext = calCat?.nextSibling;
  const qrCat = doc.getElementById("category-qrexport");
  const qrNext = qrCat?.nextSibling;
  const own = value => [doc.getElementById("mcCat-" + value), doc.getElementById("mcSub-" + value)].filter(Boolean);
  const mine = el => el?.parentNode == categories;
  const generalCat = doc.getElementById("category-general");
  if (mine(generalCat)) {
    generalCat.after(...own("paneMcAccounts"));
  }
  const composeCat = doc.getElementById("category-compose") || doc.getElementById("category-composition");
  if (mine(composeCat)) {
    composeCat.after(...own(RULES_PANE));
  }
  const privacyCat = doc.getElementById("category-privacy");
  const chatCat = doc.getElementById("category-chat");
  if (mine(calCat)) {
    if (mine(chatCat)) {
      chatCat.before(calCat);
    } else if (mine(privacyCat)) {
      privacyCat.after(calCat);
    }
  }
  const group3 = [...own("paneMcAddons"), ...own(HALO_PANE)];
  const lastOf2 = [chatCat, calCat, privacyCat].find(mine);
  if (lastOf2 && group3.length) {
    lastOf2.after(...group3);
  }
  if (mine(qrCat)) {
    categories.append(qrCat);
  }
  // Suche der Einstellungen: die halo.spaces-Seite liegt in einem eigenen
  // Browser, den Thunderbirds Suche nicht sieht – jede Option deshalb auch als
  // eigene, durchsuchbare Zeile (nur in den Suchergebnissen sichtbar, eigene
  // Kategorie ohne Eintrag in der Leiste); Klick zeigt die Option auf der Seite
  const haloBox = doc.getElementById("mcPane-" + HALO_PANE);
  if (haloBox) {
    const showOption = key => {
      haloBox.__mcFocus = key;
      try {
        const input = doc.getElementById("searchInput");
        if (input) {
          input.value = "";
        }
        if (cw.gSearchResultsPane) {
          cw.gSearchResultsPane.query = "";
          cw.gSearchResultsPane.getFindSelection(cw).removeAllRanges();
          cw.gSearchResultsPane.removeAllSearchTooltips();
        }
        doc.getElementById("header-searchResults")?.setAttribute("hidden", "true");
        doc.getElementById("no-results-message")?.setAttribute("hidden", "true");
      } catch {} // gewollt: Suchanzeige der Einstellungen schon weg
      cw.gotoPref(HALO_PANE);
      // Die Seite gibt es oft schon, bevor „Show“ kommt: Thunderbirds Suche legt
      // alle Kategorien an (auch unsere, dann ohne Sprungziel). Hat ihr Laden
      // begonnen, wird sie mit dem Sprungziel (neu) geladen – auch wenn die erste
      // Adresse noch nicht angekommen ist (vorher ging „Show“ in diesem Moment
      // verloren); davor nimmt loadOptionsPane das Sprungziel selbst mit
      const frame = haloBox.querySelector("browser");
      if (frame && haloBox.__mcLoadStarted) {
        // derselbe Anker noch einmal löst kein hashchange aus (Gecko springt nur im
        // Dokument) – beim zweiten „Show“ für dieselbe Option deshalb mit „~“ abwechseln
        const hash = haloBox.__mcHash == `s-${key}` ? `s-${key}~` : `s-${key}`;
        haloBox.__mcHash = hash;
        frame.fixupAndLoadURIString(`${extensionBaseURL}options/options.html?in=prefs#${hash}`,
          { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
      }
    };
    for (const [section, rows] of haloSections()) {
      for (const row of rows) {
        if ((row.mac && Services.appinfo.OS != "Darwin") || (row.notMac && Services.appinfo.OS == "Darwin") ||
            (row.needs && !settingNeeds()[row.needs])) {
          continue;
        }
        const entry = doc.createXULElement("hbox");
        entry.className = "mc-halo-found";
        entry.setAttribute("data-category", "paneMcHaloSearch");
        entry.setAttribute("align", "center");
        entry.hidden = true;
        const text = doc.createXULElement("vbox");
        text.setAttribute("flex", "1");
        const where = doc.createElementNS(X, "div");
        where.className = "mc-halo-found-where";
        where.textContent = `halo.spaces › ${section}`;
        const name = doc.createElementNS(X, "div");
        name.className = "mc-halo-found-name";
        name.textContent = row.label;
        const hint = doc.createElementNS(X, "div");
        hint.className = "mc-halo-found-hint";
        hint.textContent = row.hint || "";
        // Thunderbirds Suche liest das Attribut searchkeywords an Elementen ohne Kinder mit (findInPage.js)
        if (row.keywords?.length) {
          hint.setAttribute("searchkeywords", row.keywords.join(" "));
        }
        text.append(where, name, hint);
        const button = doc.createElementNS(X, "button");
        button.className = "mc-halo-found-show";
        button.textContent = tr("Show");
        button.addEventListener("click", () => showOption(row.key));
        entry.append(text, button);
        deck.append(entry);
        added.push(entry);
      }
    }
  }
  // Fußzeile nur weg, wenn ihre Links wirklich als Kategorien da sind
  const footer = doc.querySelector("#pref-category-box .sidebar-footer-list");
  if (footer && PREF_PANES.every(p => !p.footer || doc.getElementById("mcCat-" + p.value))) {
    footer.hidden = true;
  }
  footerDone();
  // Fläche der eingebetteten Seiten: rechts neben der Seitenleiste (folgt
  // ihrem Ein-/Ausblenden und ihrer Breite)
  const sidebar = doc.getElementById("pref-category-box");
  // (Browser verhalten sich wie Bilder: Breite und Höhe ausdrücklich, Abstände allein dehnen sie nicht)
  const place = () => {
    const x = Math.max(0, Math.round(rectOf(sidebar)?.right || 0));
    for (const browserEl of overlays.values()) {
      browserEl.style.insetInlineStart = `${x}px`;
      browserEl.style.width = `${Math.max(0, host.clientWidth - x)}px`;
      browserEl.style.height = `${host.clientHeight}px`;
    }
  };
  const ro = new cw.ResizeObserver(place);
  if (sidebar) {
    ro.observe(sidebar);
  }
  ro.observe(doc.documentElement);
  // gewählte Kategorie: Inhalt ohne Thunderbirds 800-px-Spalte, passende Seite zeigen
  // (Unterpunkte nur bei gewählter Kategorie und nicht von Hand zugeklappt)
  let folded = false;
  function mark(event) {
    const value = categories.selectedItem?.value || "";
    if (event) {
      folded = false; // neue Kategorie: Unterpunkte wieder offen
    }
    doc.documentElement.toggleAttribute("mc-embed", PREF_PANES.some(p => p.value == value && !p.rules));
    for (const [key, browserEl] of overlays) {
      browserEl.hidden = key != value;
    }
    for (const subs of categories.querySelectorAll(".mc-subcats")) {
      subs.hidden = folded || subs.id != "mcSub-" + value;
    }
    categories.selectedItem?.toggleAttribute("mc-folded", folded);
    place();
    // wieder gezeigte Kontoeinstellungen lesen einen fremd geänderten Stand neu
    accountPageFreshen(overlays.get("paneMcAccounts"));
  }
  // erneuter Klick auf die schon gewählte Kategorie klappt ihre Unterpunkte
  // auf bzw. zu (Kontoeinstellungen, Add-ons) – wie Ordner im Finder
  let wasSelected = null;
  const onDown = e => {
    wasSelected = e.button == 0 ? categories.selectedItem : null;
  };
  const onClick = e => {
    const item = e.target.closest?.("richlistitem.mc-embed-cat");
    if (e.button != 0 || !item || item != wasSelected || item != categories.selectedItem ||
      !doc.getElementById("mcSub-" + item.value)) {
      return;
    }
    folded = !folded;
    mark();
  };
  categories.addEventListener("mousedown", onDown, true);
  categories.addEventListener("click", onClick);
  doc.addEventListener("paneSelected", mark);
  mark();
  // Thunderbird wählt beim Öffnen die zuletzt gezeigte Kategorie – war das eine
  // von uns (oder verlangt der Aufruf sie, #mcHalo), gab es sie da noch nicht
  const wanted = (cw.location.hash || "").slice(1);
  const last = Services.xulStore.getValue("about:preferences", "paneDeck", "lastSelected");
  const target = PREF_PANES.find(p => p.value == "pane" + wanted.charAt(0).toUpperCase() + wanted.slice(1)) ||
    (!wanted || wanted == "general" ? PREF_PANES.find(p => p.value == last) : null);
  if (target && doc.getElementById("mcCat-" + target.value)) {
    cw.gotoPref?.(target.value);
  }
  // Beim Öffnen ruft Thunderbird die Startseite (General bzw. die zuletzt
  // gezeigte, auch über die Adresse #general) teils erst Sekunden später auf –
  // bei langsamem Start (Linux) nach einer schon gewählten Kategorie, die
  // Auswahl sprang auf General zurück. Hat der Nutzer seit dem Öffnen selbst
  // gewählt oder schon eine Suche begonnen, wird dieser eine verspätete Aufruf
  // übergangen (sonst waren Suchfeld und Treffer wieder weg)
  const origGoto = cw.gotoPref;
  const startPane = categories.selectedItem?.value || "paneGeneral";
  // Als verspäteter Startaufruf kommt nur noch die Startseite in Frage, die beim Öffnen verlangt wurde: die zuletzt
  // gezeigte hat Thunderbird schon aufgerufen, wenn sie hier gewählt ist (gLastCategory). Wer sie danach verlangt
  // (z. B. ein Menü), will wirklich dorthin – vorher blieb die Seite in den ersten 30 s auf der alten Kategorie
  const wantedPane = cw.browsingContext?.topChromeWindow?.document.getElementById("tabmail")?.tabInfo
    .find(t => t.browser?.contentWindow == cw)?.paneID;
  const startDone = cw.gLastCategory?.category == startPane && wantedPane != startPane;
  const opened = Date.now();
  // Auswahl in der Seitenleiste (Klick, Tasten): Thunderbird ruft gotoPref
  // mitten in ihrem „select“ auf – das ist immer gewollt. Der verspätete
  // Startaufruf kommt dagegen von außerhalb (unter Linux 20–50 ms nach dem Klick);
  // gotoPref() ohne Kategorie folgt nur der Adresse (#…) und bleibt unberührt
  let userPane = null, inSelect = 0, skipped = false;
  const selectStart = () => {
    inSelect++;
    userPane = categories.selectedItem?.value || null;
  };
  const selectEnd = () => (inSelect = Math.max(0, inSelect - 1));
  // laufende Suche: Thunderbird leert beim Löschen der Eingabe erst seine Anfrage
  // und kehrt dann selbst zu General zurück – das bleibt erlaubt
  const searching = () => !!(cw.gSearchResultsPane?.query && doc.getElementById("searchInput")?.value.trim());
  categories.addEventListener("select", selectStart, true);
  categories.addEventListener("select", selectEnd);
  if (typeof origGoto == "function") {
    cw.gotoPref = function (category, ...rest) {
      const late = !inSelect && !skipped && ((userPane && userPane != startPane) || searching()) &&
        Date.now() - opened < 30000 && ((category == startPane && !startDone) || category == "paneGeneral");
      if (late) {
        skipped = true;
        // (für den automatischen Test: der echte verspätete Aufruf kam schon)
        cw.gotoPref.__mcSkipped = true;
        log("pref categories: late start call skipped", category);
        return Promise.resolve();
      }
      return origGoto.call(this, category, ...rest);
    };
    cw.gotoPref.__mcOrig = origGoto;
  }
  restorers?.push(() => {
    categories.removeEventListener("select", selectStart, true);
    categories.removeEventListener("select", selectEnd);
    if (cw.gotoPref?.__mcOrig == origGoto) {
      cw.gotoPref = origGoto;
    }
    doc.removeEventListener("paneSelected", mark);
    categories.removeEventListener("mousedown", onDown, true);
    categories.removeEventListener("click", onClick);
    ro.disconnect();
    detach.forEach(f => f());
    const was = categories.selectedItem?.classList.contains("mc-embed-cat");
    if (calCat?.parentNode == categories && calNext?.parentNode == categories) {
      categories.insertBefore(calCat, calNext);
    }
    if (qrCat?.parentNode == categories && qrNext?.parentNode == categories) {
      categories.insertBefore(qrCat, qrNext);
    }
    added.forEach(el => el.remove());
    overlays.forEach(browserEl => browserEl.remove());
    if (footer) {
      footer.hidden = false;
    }
    doc.documentElement.removeAttribute("mc-embed");
    if (was) {
      cw.gotoPref?.("paneGeneral");
    }
  });
}

// Einstellungen ohne Mausrad bedienbar: ein Klick auf eine freie Stelle der
// Seite gibt dem scrollenden Inhalt den Fokus – danach scrollen Pfeiltasten
// und Bild-ab die Seite. Sonst bliebe der Fokus in der Seitenleiste und die
// Pfeiltasten wechselten die Kategorie (Thunderbird macht das ebenso; ohne
// sichtbare Bildlaufleiste fehlt aber der Ausweg über die Leiste)
function hookPrefKeyboardScroll(cw, restorers = null) {
  const doc = cw.document;
  const box = doc.getElementById("preferencesContainer");
  if (!box || doc.__mcKeyScroll) {
    return;
  }
  doc.__mcKeyScroll = true;
  const hadTabIndex = box.hasAttribute("tabindex");
  if (!hadTabIndex) {
    box.setAttribute("tabindex", "-1");
  }
  const INTERACTIVE = "button, input, textarea, select, menulist, checkbox, radio, richlistbox, label, a, "
    + "toolbarbutton, [tabindex]:not(#preferencesContainer), [contenteditable]";
  const onDown = e => {
    if (e.button != 0 || !box.contains(e.target) || e.target.closest?.(INTERACTIVE)) {
      return;
    }
    box.focus({ preventScroll: true });
  };
  doc.addEventListener("mousedown", onDown);
  restorers?.push(() => {
    doc.removeEventListener("mousedown", onDown);
    if (!hadTabIndex) {
      box.removeAttribute("tabindex");
    }
    delete doc.__mcKeyScroll;
  });
}

// Einstellungen → Appearance: Beschriftungen ohne Doppelpunkt wie die
// übrigen Felder („Select view style“, „Default Threading“). Fluent setzt
// value neu (Sprachwechsel, spätes Übersetzen) → beobachten
function hookPrefLabelColons(cw, restorers = null) {
  const doc = cw.document;
  if (doc.__mcLabelColons) {
    return;
  }
  const SEL = 'label[data-l10n-id="appearance-view-style-select"], label[data-l10n-id="default-flag-label"]';
  const strip = v => v.replace(/\s*:\s*$/, "");
  const fix = () => {
    for (const el of doc.querySelectorAll(SEL)) {
      const v = el.getAttribute("value");
      if (v && strip(v) != v) {
        el.setAttribute("value", strip(v));
      }
    }
  };
  const labels = [...doc.querySelectorAll(SEL)];
  if (!labels.length) {
    return;
  }
  doc.__mcLabelColons = true;
  fix();
  const mo = new cw.MutationObserver(fix);
  for (const el of labels) {
    mo.observe(el, { attributes: true, attributeFilter: ["value"] });
  }
  restorers?.push(() => {
    mo.disconnect();
    delete doc.__mcLabelColons;
    doc.l10n?.translateElements(labels).catch(() => {});
  });
}

// Beschriftungen von Feldern ohne Doppelpunkt in Fenstern, Dialogen und
// Einstellungen („Location“, „Filter name“, „Width“), wie in den Einstellungs-
// Dialogen und im Termin-Fenster. Beschriftung heißt: Text direkt vor bzw. zu
// einem Text- oder Auswahlfeld (label control/for, nächstes Geschwister, auch
// Kästchen und Optionen mit Feld dahinter, Kopfzellen der Infotabellen).
// Einleitende Sätze vor einer Liste (Legenden, Beschreibungen, Text vor
// Kästchen oder Optionen) und lange Sätze (Komma oder mehr als acht Wörter)
// behalten ihn. Der Verfassen-Kopf („To:“, „Subject:“) gehört nicht dazu.
// Fluent setzt Texte neu (spätes Übersetzen, Sprachwechsel) → beobachten
const FIELD_SEL = 'input:not([type="checkbox"], [type="radio"], [type="hidden"], [type="button"], [type="submit"], [type="reset"], [type="image"]), menulist, select:not([multiple], [size]), textarea, search-textbox';
const colonDocs = new Set();
function colonLabelText(el) {
  if (el.localName == "moz-input-password" || el.localName == "moz-input-text") {
    return ["label", el.getAttribute("label")];
  }
  if (el.localName == "checkbox" || el.localName == "radio") {
    return ["label", el.getAttribute("label")];
  }
  if (el.hasAttribute("value")) {
    return ["value", el.getAttribute("value")];
  }
  if (el.childElementCount == 0) {
    return ["text", el.textContent];
  }
  return [null, null];
}
function isFieldLabel(el) {
  if (el.localName == "moz-input-password" || el.localName == "moz-input-text") {
    return true;
  }
  const doc = el.ownerDocument;
  const isField = e => !!e && (e.matches(FIELD_SEL) || !!e.firstElementChild?.matches(FIELD_SEL));
  const shown = e => !e.hidden && !e.hasAttribute("hidden") && e.ownerDocument.defaultView?.getComputedStyle(e)?.display != "none";
  const nextOf = e => {
    let n = e.nextElementSibling;
    while (n && !shown(n)) {
      n = n.nextElementSibling;
    }
    return n;
  };
  const next = nextOf(el);
  if (el.localName == "th") {
    return next?.localName == "td";
  }
  const target = el.getAttribute("control") || el.getAttribute("for");
  const ctrl = target ? doc.getElementById(target) : null;
  if (ctrl && ctrl.matches(FIELD_SEL)) {
    return true;
  }
  // Zusammenfassung der Konto-Assistenten: Beschriftung vor ihrem Wert
  // („account.name.label“ vor „account.name.text“)
  if (el.id?.endsWith(".label") && doc.getElementById(el.id.slice(0, -6) + ".text")) {
    return true;
  }
  // Feld in einer eigenen Spalte, das sich auf diese Beschriftung bezieht
  // (Bild-Dialog: Option „Alternate text“ links, Feld rechts)
  const labelled = el.id && doc.querySelector(`[aria-labelledby~="${doc.defaultView.CSS.escape(el.id)}"]`);
  if (labelled && labelled.matches(FIELD_SEL)) {
    return true;
  }
  // Kästchen bzw. Option mit eigenem Text: zählt nur mit Feld dahinter
  return isField(next);
}
function fixFieldColons(doc, changed) {
  for (const el of doc.querySelectorAll("label, th, checkbox, radio, moz-input-password, moz-input-text")) {
    if (el.closest("menupopup, menulist, tree, richlistitem, #MsgHeadersToolbar") ||
        (el.localName == "label" && el.parentElement?.closest("checkbox, radio"))) {
      continue;
    }
    const [kind, text] = colonLabelText(el);
    if (!kind || !text || !/:\s*$/.test(text)) {
      continue;
    }
    const core = text.replace(/\s*:\s*$/, "");
    if (!core || core.includes(",") || core.trim().split(/\s+/).length > 8 || !isFieldLabel(el)) {
      continue;
    }
    if (!changed.has(el)) {
      changed.set(el, [kind, text]);
    }
    if (kind == "text") {
      el.textContent = core;
    } else {
      el.setAttribute(kind, core);
    }
  }
}
// Aktivitätsfenster wie Apple Mail „Activity“: Titel, erste Größe 300 × 165 (nur ohne gemerkte Größe), Laufendes
// über Beendetem, leerer Zustand, „Clear List“ nur mit Beendetem; dazu der Balken-Fehler von Thunderbird
// (onProgressChanged nimmt den ersten Balken des Fensters statt den eigenen). Aussehen: userChrome.css „Aktivitäten“
function hookActivityWindow(win) {
  const url = "chrome://messenger/content/activity.xhtml";
  const root = win.document.documentElement;
  if (root && !Services.xulStore.hasValue(url, "activityManager", "width")) {
    root.setAttribute("width", "300");
    root.setAttribute("height", "165");
  }
  win.addEventListener("DOMContentLoaded", () => {
    const doc = win.document;
    doc.querySelector("title")?.removeAttribute("data-l10n-id");
    doc.title = tr("Activity");
    const view = doc.getElementById("activityView");
    if (!view) {
      return;
    }
    view.setAttribute("mc-empty", tr("No activity"));
    const meterOf = li => li.querySelector(":scope > progress.progressmeter");
    const running = li => !!(meterOf(li) && !meterOf(li).hidden);
    const eigenerWert = li => li.activityListener.onProgressChanged(li.activity, li.activity.lastStatusText,
      li.activity.workUnitComplete, li.activity.totalWorkUnits);
    const tidy = () => {
      const items = [...view.querySelectorAll("li[is='activity-process-item']")];
      let neu = false;
      for (const li of items) {
        const meter = meterOf(li);
        if (meter && !li.__mcFixed) {
          li.__mcFixed = true;
          neu = true;
          li.activityListener.onProgressChanged = (act, statusText, done, total) => {
            if (total == 0) {
              meter.removeAttribute("value");
            } else {
              meter.value = (100.0 * done) / total;
            }
            li.statusText = statusText;
          };
        }
        const text = li.querySelector(".displayText");
        if (text) {
          text.title = text.textContent;
        }
      }
      // Beim Einfügen einer Zeile lief noch Thunderbirds alter Listener und schrieb ihren Wert in den ersten Balken
      // des Fensters: dann alle korrigierten Zeilen einmal auf ihren eigenen Wert setzen, nicht nur die neue
      if (neu) {
        for (const li of items) {
          if (li.__mcFixed) {
            try {
              eigenerWert(li);
            } catch (e) {
              debugLog("activity value", String(e).slice(0, 120));
            }
          }
        }
      }
      for (const li of view.querySelectorAll("li.activityitem")) {
        li.toggleAttribute("mc-run", running(li));
      }
      const cards = [];
      for (const li of [...view.children].filter(c => c.localName == "li")) {
        const run = li.classList.contains("activitygroup") ? [...li.querySelectorAll("li.activityitem")].some(running) : running(li);
        li.toggleAttribute("mc-run", run);
        li.toggleAttribute("mc-card", !run);
        li.removeAttribute("mc-top");
        li.removeAttribute("mc-bottom");
        if (!run) {
          cards.push(li);
        }
      }
      cards[0]?.setAttribute("mc-top", "");
      cards.at(-1)?.setAttribute("mc-bottom", "");
      doc.getElementById("activityContainer")?.toggleAttribute("mc-clearable",
        [...view.querySelectorAll("li.activityitem")].some(li => !running(li)));
    };
    new win.MutationObserver(tidy).observe(view, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    tidy();
  }, { once: true });
}

function hookFieldColons(win) {
  const doc = win.document;
  if (!doc?.documentElement || doc.__mcFieldColons) {
    return;
  }
  doc.__mcFieldColons = true;
  const entry = { doc, changed: new Map(), mo: null };
  let queued = false;
  const run = () => {
    queued = false;
    try {
      fixFieldColons(doc, entry.changed);
    } catch (e) {
      log("field colons error", String(e).slice(0, 120));
    }
  };
  run();
  entry.mo = new win.MutationObserver(() => {
    if (!queued) {
      queued = true;
      win.setTimeout(run, 0);
    }
  });
  entry.mo.observe(doc.documentElement, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["value", "label"],
  });
  colonDocs.add(entry);
  win.addEventListener("unload", () => {
    entry.mo.disconnect();
    colonDocs.delete(entry);
  }, { once: true });
}
function restoreFieldColons() {
  for (const { doc, changed, mo } of colonDocs) {
    try {
      mo.disconnect();
      for (const [el, [kind, text]] of changed) {
        if (kind == "text") {
          el.textContent = text;
        } else {
          el.setAttribute(kind, text);
        }
      }
      delete doc.__mcFieldColons;
    } catch {} // gewollt: Fenster schon zu
  }
  colonDocs.clear();
}

// Neuer Kalender wie die übrigen kleinen Assistenten (Variante A, Maintainer
// 16.11.2026): Überschrift aus dem Fenstertitel (mc-title, Gestaltung in
// spaces.css), Cancel links, Back und Hauptknopf rechts, das Fenster so hoch
// wie die höchste der drei Hauptseiten (Art wählen, lokal, im Netz) statt
// Thunderbirds fester Mindesthöhe von 380 px mit großer Leerfläche. Läuft im
// load-Ereignis direkt nach dem des Dialogs.
//
// Bauregel Höhe (Linux-VM, 30.11.2026): nicht beim load-Ereignis messen und
// nachträglich verkleinern. Unter Linux und Windows bemisst der Dialog sein
// Fenster erst nach allen load-Handlern (dialog.js _postLoadInit, direkte
// Aufgabe), beim load-Ereignis ist es dort noch 1 px hoch; und Thunderbirds
// Mindesthöhe von 380 px am Wurzelelement bleibt unter GTK Grenze des
// Fensters und zieht es nach jedem Verkleinern wieder auf 380 px. Daher gilt
// diese Mindesthöhe von Anfang an nicht (spaces.css), und während des
// Bemessens steht der Dialog im Zustand mc-sizing: die drei Hauptseiten
// liegen unsichtbar übereinander, ohne 100vh, so dass Thunderbirds eigenes
// sizeToContent gleich die richtige Höhe findet. Unter macOS hat der Dialog
// schon im eigenen load-Handler bemessen, dort wird einmal nachbemessen (vor
// dem ersten Bild). Danach endet mc-sizing; die Seiten nach der Suche im Netz
// behalten ihre Listen (100vh, die Liste füllt die Seite wie bei Thunderbird).
function calendarCreationLayout(win) {
  const doc = win.document, dlg = doc.getElementById("calendar-creation-dialog");
  if (!dlg || dlg.hasAttribute("mc-title")) {
    return;
  }
  if (doc.title) {
    dlg.setAttribute("mc-title", doc.title);
  }
  for (const [type, order] of [["cancel", -1], ["extra2", 1], ["accept", 2]]) {
    const b = dlg.getButton?.(type);
    if (b) {
      b.style.order = order;
    }
  }
  // Seiten übereinander im Raster des Inhaltsbereichs (Schatten-DOM des
  // Dialogs); 13 px Zugabe ergeben mit dem Abstand der Seite 20 px Luft über
  // der Knopfzeile (30 px bis zu den Knöpfen) auf der höchsten Seite
  const box = dlg.shadowRoot?.querySelector('[part="content-box"]');
  if (!box) {
    return;
  }
  dlg.setAttribute("mc-sizing", "true");
  box.style.display = "grid";
  box.style.paddingBlockEnd = "13px";
  if (IS_MAC) {
    win.sizeToContent();
  }
  // die Mindesthöhe des Fensters (statt Thunderbirds 380 px, spaces.css) ist
  // danach die bemessene Höhe
  Services.tm.dispatchDirectTaskToCurrentThread(() => {
    doc.documentElement.style.setProperty("--mt-calendar-creation-min", `${Math.floor(doc.documentElement.getBoundingClientRect().height)}px`);
    dlg.removeAttribute("mc-sizing");
    box.style.removeProperty("display");
    box.style.removeProperty("padding-block-end");
  });
}

// Add-ons-Verwaltung: Im Menü „…“ einer Karte steht „Remove“ wie im Vorbild
// (Löschen zuletzt in eigener Gruppe) am Ende nach einer Trennlinie, oben
// Preferences und Manage; Thunderbird setzt es als Erstes. Umgestellt wird nur
// die Vorlage der Karten (und schon gebaute Menüs); Befehle, Ein-/Ausblenden
// und Trennlinien regelt weiter Thunderbird. Pfeiltasten folgen der Reihenfolge
// im Dokument und damit der sichtbaren.
const ADDON_MENU_ORDER = ["install-update", "preferences", "expand", "hr", "report", "hr", "remove"];
const addonMenuDocs = new Set();
function orderAddonMenu(list) {
  const items = [...list.children];
  const hrs = items.filter(e => e.localName == "hr");
  const byAction = new Map(items.filter(e => e.localName == "panel-item").map(e => [e.getAttribute("action"), e]));
  if (!byAction.has("remove") || hrs.length < 2) {
    return false;
  }
  let h = 0;
  const order = ADDON_MENU_ORDER.map(a => a == "hr" ? hrs[h++] : byAction.get(a)).filter(Boolean);
  // Unbekanntes (künftige Einträge) bleibt vor der letzten Gruppe
  const rest = items.filter(e => !order.includes(e));
  order.splice(order.length - 2, 0, ...rest);
  list.append(...order);
  return true;
}
function hookAddonMenuOrder(win) {
  win.customElements?.whenDefined("addon-options").then(C => {
    if (C.__mcOrder || win.closed) {
      return;
    }
    C.fragment; // legt die Vorlage an (_template)
    const tpl = C._template?.content.querySelector("panel-list");
    if (!tpl || !orderAddonMenu(tpl)) {
      return;
    }
    C.__mcOrder = true;
    addonMenuDocs.add(Cu.getWeakReference(win));
    // schon gebaute Karten: Trennlinien neu berechnen lassen
    for (const el of win.document.querySelectorAll("addon-options")) {
      const list = el.querySelector(":scope > panel-list");
      if (list && orderAddonMenu(list)) {
        list.querySelectorAll(":scope > hr").forEach(hr => (hr.hidden = false));
        el.updateSeparatorsVisibility?.();
      }
    }
  }).catch(e => log("addon menu order error", String(e).slice(0, 120)));
}
function restoreAddonMenuOrder() {
  // neue Karten wieder aus Thunderbirds eigener Vorlage
  for (const ref of addonMenuDocs) {
    try {
      const C = ref.get()?.customElements?.get("addon-options");
      if (C?.__mcOrder) {
        delete C._template;
        delete C.__mcOrder;
      }
    } catch {} // gewollt: Fenster schon zu
  }
  addonMenuDocs.clear();
}

// Wie Apple Mail ohne Tabs: Inhalte, die Thunderbird als Tab ohne Bereich
// öffnet, wären bei ausgeblendeter Tab-Leiste nach dem nächsten Wechsel
// unsichtbar. Darum
// - Webseiten (http/https: Anmeldeseiten, „Neuigkeiten“, Hinweise) in einem
//   eigenen, schlichten Fenster statt im Tab,
// - übrige Inhalts-Tabs ohne Bereich (z. B. about:-Seiten) beim Wechsel in
//   einen Bereich schließen; Konto einrichten bleibt, damit ein kurzer Blick
//   in die Mail es nicht abbricht.
// Tabs, die Add-ons gezielt öffnen (tabs.create), bleiben unberührt – deren
// Abläufe warten auf genau diesen Tab
// Läuft im Tab „Importieren“ (about:import) gerade ein Import? Thunderbirds
// eigene Importe (Profil, Adressbuch, Kalender, Export) zeigen dann ihre
// Fortschrittsseite (.tabPane.progress, bis „complete“), die Outlook-Datei
// (PST) läuft über PstImport.running. Solange bleibt der Tab offen: beim
// Bereichswechsel und mit Esc hörte der Import sonst ohne Meldung auf
function importBusy(tab) {
  try {
    if (!/^about:import/.test(tab?.browser?.currentURI?.spec || "")) {
      return false;
    }
    return !!PstImport.running || !!tab.browser.contentDocument?.querySelector(".tabPane.progress:not(.complete)");
  } catch {
    return false;
  }
}

function hookLooseTabs(w, restorers = null) {
  const tm = w.document.getElementById("tabmail");
  if (!tm?.registerTabMonitor || !w.gSpacesToolbar || w.__mcLooseTabs) {
    return;
  }
  w.__mcLooseTabs = true;
  const openTab = wrapFn(tm, "openTab", original => function(mode, params, ...rest) {
    const tab = original.call(this, mode, params, ...rest);
    if (tab && mode == "contentTab" && params?.duplicate) {
      tab.__mcByAddon = true; // (nur tabs.create setzt duplicate)
    }
    return tab;
  });
  const KEEP = /^about:accountsetup/;
  const spec = tab => tab.browser?.currentURI?.spec || "";
  // Add-on-Seiten (addons.thunderbird.net, addons.mozilla.org und alle mit
  // Installationsrecht) bleiben Tabs: Thunderbird zeigt die Rückfragen einer
  // Installation nur für Seiten in Tabs des Hauptfensters an – im eigenen
  // Fenster blieb „Erweiterung hinzufügen“ beim Herunterladen stehen
  const ADDON_HOSTS = /^(addons\.thunderbird\.net|addons\.mozilla\.org)$/i;
  const addonSite = url => {
    try {
      const uri = Services.io.newURI(url);
      if (ADDON_HOSTS.test(uri.host)) {
        return true;
      }
      const principal = Services.scriptSecurityManager.createContentPrincipal(uri, {});
      return Services.perms.testExactPermissionFromPrincipal(principal, "install") == Services.perms.ALLOW_ACTION;
    } catch {
      return false;
    }
  };
  // nur Inhalts-Tabs: Termin im Tab, Suchergebnisse usw. könnten
  // ungespeicherte Eingaben bzw. eine laufende Suche halten
  const loose = tab => tab?.mode?.name == "contentTab" && !tab.__mcFifth && !tab.__mcFifthChild && !tab.__mcByAddon && tm.tabInfo.includes(tab)
    && !w.gSpacesToolbar.spaces.some(space => space.tabInSpace(tab))
    && !FifthSpace.isTarget(w, FifthSpace.target(w), tab);
  // Webseite ins eigene Fenster (lädt dort neu) und den Tab schließen; die
  // Adresse steht bei window.open erst nach einem Moment fest
  const toWindow = (tab, tries = 0) => {
    if (!loose(tab)) {
      return;
    }
    const url = spec(tab);
    if (!/^https?:/i.test(url)) {
      if (tries < 25 && /^about:blank$|^$/.test(url)) {
        w.setTimeout(() => toWindow(tab, tries + 1), 200);
      }
      return;
    }
    if (addonSite(url)) {
      return;
    }
    w.openDialog("chrome://messenger/content/extensionPopup.xhtml", "_blank",
      "chrome,dialog=no,resizable,minimizable,centerscreen,width=760,height=780", url);
    tm.closeTab(tab);
  };
  const monitor = {
    monitorName: "mcLooseTabs",
    onTabTitleChanged() {},
    onTabOpened(tab) {
      w.setTimeout(() => toWindow(tab), 0);
    },
    onTabPersist() {},
    onTabRestored() {},
    onTabClosing() {},
    onTabSwitched(newTab, oldTab) {
      if (!loose(oldTab) || loose(newTab) || KEEP.test(spec(oldTab)) || importBusy(oldTab)) {
        return;
      }
      // (nach dem Wechsel schließen, nicht mitten darin)
      w.setTimeout(() => {
        if (tm.tabInfo.includes(oldTab) && tm.currentTabInfo != oldTab) {
          tm.closeTab(oldTab);
        }
      }, 0);
    },
  };
  tm.registerTabMonitor(monitor);
  restorers?.push(() => {
    tm.unregisterTabMonitor(monitor);
    openTab.restore(); // (tote Hüllen ab, fremde bleiben; die Funktion des Elements gilt wieder)
    delete w.__mcLooseTabs;
  });
}

// Esc gehört der Webseite (fünfter Bereich „Website“, Add-on-Seiten, andere Inhalts-Tabs mit Seite im eigenen Prozess):
// Tasten aus der Seite kommen zuerst im Hauptfenster an, die Seite sieht sie erst danach (Kennzeichen
// isWaitingReplyFromRemoteContent bzw. die Antwort isReplyEventFromRemoteContent). Ein Esc, das dort nur ein Feld,
// eine Auswahl oder ein Seitenfenster schließen soll, darf den Tab nicht schließen (Eingetipptes wäre weg)
function escapeBelongsToPage(event, tab) {
  return !!(event?.isWaitingReplyFromRemoteContent || event?.isReplyEventFromRemoteContent || tab?.browser?.isRemoteBrowser);
}

// Mailliste nur als Karten (Maintainer 25.11.2026, Tabellenansicht in Mail
// und Adressbuch gestrichen: „fassung 2 und auch addressbuch. ich folge hierbei
// deinen empfehlungen.“): Ansicht immer Karten (mail.threadpane.listview 0),
// Layout immer vertikal (mail.pane_config.dynamic 2). Eine gespeicherte Tabelle
// oder ein anderes Layout (alte Einstellung, Thunderbirds Befehle) wird beim
// Start und bei jeder Änderung umgestellt; die Tabelle wird dabei entfernt
const LISTVIEW_PREF = "mail.threadpane.listview";
const PANE_PREF = "mail.pane_config.dynamic";
// Titelleiste immer ausgeblendet (Maintainer, Board TD2oo: Ampel und Toolbar in einer Zeile; die Optionen „Hide title bar“
// und „Hide the tab bar …“ samt „Window Layout“ entfallen): ein früher gespeichertes „Titelleiste zeigen“
// (mail.tabs.drawInTitlebar false) wird beim Start und bei jeder Änderung auf ausgeblendet zurückgesetzt
const TITLEBAR_PREF = "mail.tabs.drawInTitlebar";
function syncTitlebar() {
  if (userPrefsReleased) return;
  if (!Services.prefs.getBoolPref(TITLEBAR_PREF, true)) {
    rememberUserPref(TITLEBAR_PREF);
    Services.prefs.clearUserPref(TITLEBAR_PREF);
    if (!Services.prefs.getBoolPref(TITLEBAR_PREF, true)) {
      Services.prefs.setBoolPref(TITLEBAR_PREF, true);
    }
  }
}
function syncListView() {
  if (userPrefsReleased) return;
  if (Services.prefs.getIntPref(LISTVIEW_PREF, 0) != 0) {
    rememberUserPref(LISTVIEW_PREF);
    Services.prefs.clearUserPref(LISTVIEW_PREF);
    if (Services.prefs.getIntPref(LISTVIEW_PREF, 0) != 0) {
      Services.prefs.setIntPref(LISTVIEW_PREF, 0); // Vorgabe des Programms ist nicht Karten
    }
  }
  if (Services.prefs.getIntPref(PANE_PREF, 0) != 2) {
    rememberUserPref(PANE_PREF);
    Services.prefs.setIntPref(PANE_PREF, 2);
  }
}

// Einstellungen → Kalender → „Events and Tasks“ und „New Calendar Event Dialog
// (EXPERIMENTAL)“ entfallen (Maintainer 19.12.2026, „ja“, Board TD-zQ); festes
// Verhalten wie in Apple Kalender: neuer Termin 60 Minuten, Aufgaben ohne
// Start und Fälligkeit, Termine und Aufgaben im eigenen Fenster statt im Tab,
// der experimentelle Dialog aus, Löschen ohne Rückfrage (bei Serien bleibt die
// eigene Frage „nur diesen oder alle“). Beim Start und bei jeder Änderung
const CAL_FIXED_PREFS = {
  "calendar.event.defaultlength": 60,
  "calendar.task.defaultstart": "none",
  "calendar.task.defaultdue": "none",
  "calendar.item.editInTab": false,
  "calendar.item.promptDelete": false,
  "calendar.dialogs.new.enabled": false,
};
function syncCalendarDefaults() {
  if (userPrefsReleased) return;
  for (const [name, soll] of Object.entries(CAL_FIXED_PREFS)) {
    if (fixedPrefValue(name, soll) !== soll) {
      rememberUserPref(name);
      writePrefValue(name, soll);
    }
  }
}

// Werte des Nutzers zurück beim Abschalten und Entfernen: vor der ersten Änderung einer fest gestellten
// Thunderbird-Einstellung (Kalender, Mailansicht, Titelleiste) merkt sich halo.spaces deren Wert
// (null = keiner gesetzt); beim Abschalten und Entfernen kommt er zurück, solange dort noch der Wert von
// halo.spaces steht. Ein gemerkter Wert gleich dem von halo.spaces gilt als keiner: so stellten ältere
// Fassungen um, ohne sich etwas zu merken (sonst bliebe z. B. Löschen ohne Rückfrage nach dem Entfernen)
const SAVED_USER_PREFS = "extensions.mailcards.savedUserPrefs";
const HALO_FIXED_PREFS = { ...CAL_FIXED_PREFS, [LISTVIEW_PREF]: 0, [PANE_PREF]: 2, [TITLEBAR_PREF]: true };
// nach dem Zurückstellen stellt halo.spaces nichts mehr um (die Beobachter laufen bis zum Abschalten weiter)
let userPrefsReleased = false;
function fixedPrefValue(name, soll) {
  const p = Services.prefs;
  return typeof soll == "number" ? p.getIntPref(name, -1)
    : typeof soll == "string" ? p.getStringPref(name, "") : p.getBoolPref(name, !soll);
}
function writePrefValue(name, v) {
  const p = Services.prefs;
  if (typeof v == "number") p.setIntPref(name, v);
  else if (typeof v == "string") p.setStringPref(name, v);
  else p.setBoolPref(name, v);
}
function savedUserPrefs() {
  try {
    return JSON.parse(Services.prefs.getStringPref(SAVED_USER_PREFS, "")) || {};
  } catch {
    return {}; // gewollt: noch nichts gemerkt (oder unlesbar)
  }
}
function rememberUserPref(name, behalten = false) {
  const saved = savedUserPrefs();
  if (name in saved) return;
  const soll = HALO_FIXED_PREFS[name];
  let v = null;
  try {
    if (Services.prefs.prefHasUserValue(name)) v = fixedPrefValue(name, soll);
  } catch {} // gewollt: Wert anderen Typs, dann Thunderbirds Vorgabe zurück
  saved[name] = v === soll && !behalten ? null : v;
  Services.prefs.setStringPref(SAVED_USER_PREFS, JSON.stringify(saved));
}
function restoreUserPrefs() {
  userPrefsReleased = true;
  for (const [name, v] of Object.entries(savedUserPrefs())) {
    const soll = HALO_FIXED_PREFS[name];
    try {
      if (soll === undefined || fixedPrefValue(name, soll) !== soll) continue; // inzwischen anders eingestellt
      if (v === null) Services.prefs.clearUserPref(name);
      else writePrefValue(name, v);
    } catch (e) {
      log("restore user pref error", name, e);
    }
  }
  Services.prefs.clearUserPref(SAVED_USER_PREFS);
}
// beim Start (und nach einem Test) wieder umstellen; steht dabei schon der Wert von halo.spaces da (von einer älteren
// Fassung umgestellt), wird „keiner gesetzt“ gemerkt, sonst gäbe es beim Abschalten nichts zurückzustellen;
// nur bei echter Erstinstallation (noch keine halo-Einstellung im Profil) gilt ein gleicher Wert als Wert des Nutzers
function holdUserPrefs(firstInstall = false) {
  userPrefsReleased = false;
  for (const [name, soll] of Object.entries(HALO_FIXED_PREFS)) {
    try {
      if (Services.prefs.prefHasUserValue(name) && fixedPrefValue(name, soll) === soll) rememberUserPref(name, firstInstall);
    } catch {} // gewollt: Wert anderen Typs, stellt die Angleichung gleich danach um und merkt ihn dabei
  }
}

// Kontaktbilder mit einem Schalter statt „Logos from sender websites“, „Photos from the Contacts app“ und „Show
// Contact Photo“ im Menü der Mailliste: einmalige Übernahme beim Start, vor dem ersten Lesen des neuen Werts. War
// „Show Contact Photo“ aus, bleibt der Schalter aus; waren die Logos von Absender-Websites ausgeschaltet, steht er
// ebenfalls auf aus (Maintainer 23.12.2026 „einverstanden“: eine Datenschutz-Wahl kehrt kein Update um); sonst ein.
// Der alte Schalter für die Kontakte-App zählt nicht. Danach sind die alten Werte gelöscht
const OLD_CONTACT_PREFS = ["extensions.mailcards.senderLogos", "extensions.mailcards.macContactPhotos"];
function migrateContactPhotos() {
  const [logos] = OLD_CONTACT_PREFS;
  if (Services.prefs.prefHasUserValue(logos) && !Services.prefs.getBoolPref(logos, true)) {
    Services.prefs.setBoolPref(CONTACT_PHOTOS_PREF, false);
  }
  for (const pref of OLD_CONTACT_PREFS) {
    Services.prefs.clearUserPref(pref);
  }
}

// Optionen, die es nicht mehr gibt (17.11.2026): „On My Mac“ erscheint von
// selbst, sobald darin etwas liegt; Menüs immer wie macOS (keine deckenden);
// Rückfragen immer als Blatt im Fenster; Updates nach Thunderbirds eigener
// Einstellung (Add-ons-Manager); Symbol des fünften Platzes immer einfarbig
const REMOVED_OPTION_PREFS = [
  // Kontaktbilder mit einem Schalter (Dezember 2026); vorher übernimmt migrateContactPhotos() die alten Werte
  ...OLD_CONTACT_PREFS,
  "extensions.mailcards.fifthSpaceIcon",
  "extensions.mailcards.autoUpdate",
  "extensions.mailcards.showLocalFolders",
  "extensions.mailcards.solidMenus",
  "extensions.mailcards.inlinePrompts",
];
// Unterhaltungsansicht in api/unterhaltung.js: die ganze Konversation als
// Karten in der Leseansicht (ConversationCards) samt Einstellungen und das
// Einklappen des zitierten Verlaufs (foldQuotedHistory) – hier geladen,
// damit die Reihenfolge bleibt
loadPart("unterhaltung.js");

// „Bewegung reduzieren“ (macOS: Bedienungshilfen → Anzeige; Windows:
// Animationseffekte aus): eigene Animationen springen dann sofort ans Ende
// (1 ms statt 0 – die Schrittfunktionen teilen durch die Dauer)
function motionMs(ms) {
  try {
    const win = Services.wm.getMostRecentWindow("mail:3pane");
    if (win?.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return 1;
    }
  } catch {} // gewollt: ohne Fenster normale Bewegung
  return ms;
}

// Hat der Tab eine Seitenleiste neben der Röhre? Die sechs Bereiche immer; Add-ons und Kontoeinstellungen als eigener Tab
// (contentTab) auch, nicht aber im fünften Platz (Board …UziIk)
function hasSidePane(mode, spec, fifth) {
  if (["mail3PaneTab", "calendar", "tasks", "chat", "addressBookTab", "preferencesTab"].includes(mode)) {
    return true;
  }
  return mode == "contentTab" && !fifth && (spec.startsWith("about:addons") || spec.startsWith("about:accountsettings"));
}

// Muss die Kante nach dem Laden dieser Seite nachgezogen werden? (beim ersten Öffnen steht die Adresse noch auf about:blank)
function kanteNachLaden(url) {
  return url.startsWith("about:addons") || url.startsWith("about:accountsettings");
}

// Glasröhre, Wechsel zwischen zwei Bereichen (Fassung 48 des designers, 26.12.2026, Zeichnung roehre48.py neu1(), blitz(),
// alt(), form()): keine Linie mehr. Alter und neuer Kreis laufen gleichzeitig und enden gemeinsam nach 500 ms, egal wie
// weit der Weg und wie hoch das Fenster ist. Der neue wächst aus dem Symbol, federt einmal leicht über (38 auf 41 px) und
// leuchtet dabei kurz stärker; der alte schrumpft mit seinem Licht von außen nach innen in sein Symbol. t = ms seit dem
// Loslassen. Reine Rechnung ohne Fenster (Logik-Tests)
const ROEHRE_D = 500;
const roehreKl = x => Math.min(1, Math.max(0, x));
const roehreSs = t => (t = roehreKl(t), t * t * (3 - 2 * t));
const roehreCo = t => (t = roehreKl(t), 0.5 - 0.5 * Math.cos(Math.PI * t));
const roehreAus = t => 1 - (1 - roehreKl(t)) ** 3;
// Rand des alten Kreises je Bereich (Deckung des Lichts am Ring in %, hell / dunkel); fünfter Bereich: Werte des Chats
const ROEHRE_RAND_ALT = {
  hell: { mailButton: 75, addressBookButton: 77, calendarButton: 82, tasksButton: 78, chatButton: 77, settingsButton: 92 },
  dunkel: { mailButton: 80, addressBookButton: 76, calendarButton: 73, tasksButton: 77, chatButton: 78, settingsButton: 79 },
};
// Neuer Kreis zur Zeit t: G Größe von Fläche, Ring und Licht (um die Kreismitte), ein Einblenden (40 ms), B Aufblitzen,
// dr gedrückte Fläche (maus: mit der Maus gedrückt, sonst in 45 ms eingeblendet), sym Größe des Symbols ab s0 (gehaltene
// Größe), fa Deckung der Fläche (dunkel), L Stärke des Ruhelichts mit Front f und weichem Rand w (px)
function roehreNeu(t, s0 = 1, maus = true) {
  const kl = roehreKl, co = roehreCo;
  const G = t < 261 ? 0.28 + 0.796 * (1 - (1 - kl(t / 261)) ** 2) : 1 + 0.076 * (1 - co((t - 261) / 227));
  const B = t < 102 ? 0 : t < 261 ? co((t - 102) / 159) : (1 - kl((t - 261) / 239)) ** 1.5;
  const sym = t < 148 ? s0 + (1.14 - s0) * roehreAus(t / 148)
    : t < 313 ? 1.14 - 0.18 * co((t - 148) / 165) : 0.96 + 0.04 * co((t - 313) / 153);
  const L = roehreAus((t - 136) / 239);
  return { G, ein: kl(t / 40), B, dr: (maus ? 1 : kl(t / 45)) * (1 - co((t - 193) / 171)), sym,
    fa: 0.3 * (1 - co((t - 102) / 295)) + 0.22 * B, L, f: 20 + 43.8 * L ** 1.6, w: 8 + 26 * L };
}
// Alter Kreis zur Zeit t: y Weg, Halbmesser R (px), Größe e = R / 19, op Deckung von Fläche und Ring (erst weg, wenn der
// Kreis hinter dem Symbol ist), g Anteil des ganzen Lichts, lw Breite des Lichts außen am Ring (px), u Überblenden aus der
// Ruheform (erste 80 ms)
function roehreAlt(t) {
  const y = roehreCo(t / ROEHRE_D), R = 19 * (1 - 0.93 * y), e = R / 19;
  return { y, R, e, op: roehreSs((R - 6) / 7), g: 1 - 0.25 * y - 0.75 * roehreSs((y - 0.7) / 0.3), lw: 11.3 * (0.4 + 0.6 * e), u: roehreSs(t / 80) };
}
// Licht des alten Kreises als Stufen [r (px), Anteil vom Rand alt, Anteil des Lichts innen in Ruhe]: innen steht es wie in
// Ruhe, solange Fläche und Ring stehen, und füllt in dem Maß, in dem sie weggehen, die Mitte (45 % in der Mitte, 80 % bei
// 0,7 R, 97 % bei 0,96 R); ab dem Ring nach außen (1 − x²(3 − 2x))^1,25 über lw. Ohne den Anteil g (setzt der Aufrufer)
function roehreAltLicht(R, lw, op) {
  const q = 1 - op, st = [[0, 0.45 * q, op], [0.7 * R, 0.8 * q, op], [0.96 * R, 0.97 * q, op], [R, 1, 0]];
  for (let k = 1; k <= 8; k++) {
    const x = k / 8;
    st.push([R + x * lw, (1 - x * x * (3 - 2 * x)) ** 1.25, 0]);
  }
  return st;
}
// Anfang (ms) eines neuen Kreises, der von der Größe e aus wächst (zurück auf einen noch schrumpfenden Kreis), und eines
// alten Kreises, der von der Größe e aus schrumpft (neuer Klick, während er noch wächst): kein Sprung in der Größe
function roehreNeuAb(e) {
  return e <= 0.28 ? 0 : e >= 1.076 ? 261 : 261 * (1 - Math.sqrt(1 - (e - 0.28) / 0.796));
}
function roehreAltAb(e) {
  return ROEHRE_D * Math.acos(1 - 2 * roehreKl((1 - e) / 0.93)) / Math.PI;
}
// Stand eines Kreises zur Zeit t aus seinen Merkmalen k: G Größe, op Deckung, B Aufblitzen, dr gedrückte Fläche, fa Fläche
// (dunkel), u Deckung des Lichts am Ring (Licht innen 1 − u), sym Symbol, hell Stärke des Lichts (0…1, für die Prüfungen).
// Neu: k.s0, k.maus, k.off, k.bAb, k.zurueck (zurück auf einen schrumpfenden: {u0, sym0, fa0, lg} vom Umschalten; das Licht
// am Ring bleibt stehen und geht in 160 ms weg, das Symbol geht in 80 ms von seiner Größe aus über, die gedrückte Fläche ohne
// Maus kommt in 45 ms). Alt: k.off, k.g0, k.b0, k.dr0, k.sym0, k.fa0 (vom wachsenden, gehen in 150 ms weich zurück) und
// k.l0 (Helligkeit beim Umschalten; ein gewöhnlicher alter Kreis 1)
function roehreZustand(k, t) {
  const kl = roehreKl, ss = roehreSs;
  if (k.neu) {
    const n = roehreNeu(t, k.s0 ?? 1, k.maus ?? true), tz = t - (k.off || 0), zu = k.zurueck;
    // (zurück auf einen schrumpfenden Kreis: das Aufblitzen setzt weich ein)
    const B = n.B * (k.bAb ? kl((t - k.bAb) / 80) : 1);
    const u = zu ? zu.u0 * (1 - ss(tz / 160)) : 0;
    return { neu: true, G: n.G, op: n.ein, B, dr: zu && !k.maus ? n.dr * kl(tz / 45) : n.dr,
      fa: zu ? zu.fa0 + (n.fa - zu.fa0) * ss(tz / 80) : n.fa, u,
      sym: zu ? zu.sym0 + (n.sym - zu.sym0) * ss(tz / 80) : n.sym,
      L: n.L, f: n.f, w: n.w, hell: Math.max(n.L, B) * (1 - u) + u * (zu ? zu.lg : 0) };
  }
  const a = roehreAlt(t), weg = kl((t - (k.off || 0)) / 150), l0 = k.l0 ?? 1, u = ss((t - (k.off || 0)) / 80);
  const G = a.e * (1 + ((k.g0 ?? 1) - 1) * (1 - weg));
  return { neu: false, G, op: a.op, B: (k.b0 || 0) * (1 - weg), dr: (k.dr0 || 0) * (1 - weg), fa: (k.fa0 || 0) * (1 - weg), u,
    sym: 1 + ((k.sym0 ?? 1) - 1) * (1 - weg), R: 19 * G, lw: a.lw, aop: a.op, g: a.g, l0, hell: (1 - u) * l0 + u * l0 * a.g };
}
// Umschalten ohne Sprung: ein wachsender Kreis wird alt (neuer Klick, während er wächst; er schrumpft von seiner jetzigen
// Größe und Helligkeit aus) …
function roehreNeuZuAlt(k, t) {
  const z = roehreZustand(k, t);
  return { neu: false, g0: Math.max(1, z.G), b0: z.B, dr0: z.dr, sym0: z.sym, fa0: z.fa, l0: roehreKl(z.hell),
    off: roehreAltAb(Math.min(1, z.G)), bAb: 0, zurueck: null };
}
// … und ein schrumpfender wird wieder neu (zurück auf ihn; er wächst von seiner jetzigen Größe aus)
function roehreAltZuNeu(k, t, s0, maus) {
  const z = roehreZustand(k, t), off = roehreNeuAb(z.G);
  return { neu: true, off, bAb: off, s0, maus, zurueck: { u0: z.u, sym0: z.sym, fa0: z.fa, lg: z.l0 * z.g } };
}
// Lagen eines Kreises im Wechsel von unten nach oben: die gedrückte Fläche liegt ganz unten, unter Licht, Aufblitzen,
// Licht am Ring, Fläche und Ring (Abnahme des designers zu Fassung 48, 26.12.2026)
const ROEHRE_LAGEN = ["druck", "licht", "blitz", "altlicht", "flaeche", "ring"];
// Ruhelicht des neuen Kreises sichtbar erst, wenn es begonnen hat (L > 0, ab 136 ms)
const roehreLichtAn = L => L > 0;

// Anteil der Bewegung, den ein Bild weiterrückt: die Zeit seit dem vorigen Bild, höchstens aber BILD_MAX_MS. Ein
// einzelnes überlanges Bild (der Rechner hängt, Speicher wird aufgeräumt, die Ansicht baut sich nach dem Klick erst
// auf) hält die Bewegung so nur an, statt sie zu verschlucken: ohne die Grenze war eine Bewegung von 250 ms nach
// einem Bild von 250 ms schon am Ende, die Seitenleiste sprang in einem Bild auf volle Breite (unter Linux in der CI
// beim Einblenden im Kalender: Bildfolge 0, 1, 317 px). 50 ms = drei Bilder bei 60 Hz: bis hinunter zu 20 Bildern je
// Sekunde bleibt die Dauer unverändert, erst darunter dauert die Bewegung länger. Für alle Taktgeber (animiere,
// animateSpaces, Today-Pane).
const BILD_MAX_MS = 50;
function bildAnteil(now, last, dauer) {
  return last === null ? 0 : Math.max(0, Math.min(now - last, BILD_MAX_MS)) / dauer;
}

// Kontaktkarte (Variante A, Board Qy5xg): Hauptfarbe eines Fotos oder Logos für Schein und Ring. data sind RGBA-Werte
// eines klein gezeichneten Bildes; durchsichtige, fast weiße und fast schwarze Punkte zählen nicht. Bunte Punkte werden
// nach Farbton gesammelt (12 Fächer, Gewicht Sättigung im Quadrat), das stärkste Fach ergibt die Farbe:
// ein Mittel über alles wäre bei mehrfarbigen Bildern ein trübes Braun oder Grau. Ohne bunte Punkte das Mittel
// der grauen, ohne verwertbare Punkte null (dann die Farbe des Initialen-Kreises)
function bildFarbe(data) {
  const bins = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
  const grey = [0, 0, 0, 0];
  const add = (t, w, pr, pg, pb) => {
    t[0] += pr * w;
    t[1] += pg * w;
    t[2] += pb * w;
    t[3] += w;
  };
  for (let i = 0; i + 3 < data.length; i += 4) {
    const a = data[i + 3] / 255;
    if (a < 0.5) {
      continue;
    }
    const pr = data[i], pg = data[i + 1], pb = data[i + 2];
    const max = Math.max(pr, pg, pb), min = Math.min(pr, pg, pb), span = max - min;
    if (max > 245 && min > 235 || max < 18) {
      continue;
    }
    const sat = span / max;
    if (sat < 0.12) {
      add(grey, a, pr, pg, pb);
      continue;
    }
    const hue = max == pr ? ((pg - pb) / span + 6) % 6 : max == pg ? (pb - pr) / span + 2 : (pr - pg) / span + 4;
    add(bins[Math.floor(hue * 2) % 12], a * sat * sat, pr, pg, pb);
  }
  const best = bins.reduce((x, y) => y[3] > x[3] ? y : x);
  const sum = best[3] ? best : grey;
  if (!sum[3]) {
    return null;
  }
  const hex = v => Math.round(v / sum[3]).toString(16).padStart(2, "0");
  return `#${hex(sum[0])}${hex(sum[1])}${hex(sum[2])}`;
}

// Kontaktkarte „Recent Mail“ (Board Qy5xg): aus Kopfzeilen ({ id, author, recipients, ccList, date }) die neuesten n
// Mails von oder an eine der Adressen; dieselbe Mail aus mehreren Ordnern (Message-ID) nur einmal
function recentMailPick(items, addresses, n = 3) {
  const want = new Set((addresses || []).map(a => String(a || "").trim().toLowerCase()).filter(Boolean));
  if (!want.size) {
    return [];
  }
  const addrs = text => (String(text || "").toLowerCase().match(/[^\s<>,;"']+@[^\s<>,;"']+/g) || []);
  const seen = new Set();
  return items
    .filter(m => [m.author, m.recipients, m.ccList].some(f => addrs(f).some(a => want.has(a))))
    .sort((x, y) => y.date - x.date)
    .filter(m => {
      const key = m.id || `${m.date}|${m.author}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .slice(0, n);
}

// Ordner, deren Kopfzeilen „Recent Mail“ liest, in zwei Teilen: now gleich (isFirst: Posteingang und Gesendet, dann die
// offenen, dort liegen die eben eingetroffenen Mails, dann höchstens maxClosed geschlossene), later der Rest. Eine
// geschlossene Datenbank muss erst geöffnet werden (das hält das Fenster kurz an), darum kommen die übrigen erst nach
// der ersten Anzeige und nur, wenn das Fenster nichts zu tun hat; ausgelassen wird keiner
function recentMailFolders(folders, isFirst, maxClosed) {
  const first = folders.filter(f => isFirst(f)), rest = folders.filter(f => !isFirst(f));
  const closed = rest.filter(f => !f.databaseOpen);
  return { now: [...first, ...rest.filter(f => f.databaseOpen), ...closed.slice(0, maxClosed)], later: closed.slice(maxClosed) };
}

// Seitenleiste, die nach dem ersten Bild mit Breite noch wächst (Add-ons: erst 63 px, ein Bild später 191 px, sobald
// die Beschriftungen eingesetzt sind; Board PnQWA): ein MutationObserver auf die Leiste meldet jede Änderung in ihr noch
// vor dem nächsten Bild; ist die Breite dann eine andere, richtet onChange(breite) im selben Bild aus. Kein Nachsehen
// je Bild (hielte den Bildtakt wach) und kein Größenbeobachter. Meldet sich ab nach ms (Rest des 5-s-Fensters), sobald
// alive() nicht mehr gilt oder die Leiste aus dem Dokument ist, sonst über das zurückgegebene stop(); onStop läuft
// dabei genau einmal (Aufräumen der Abmelde-Wege des Aufrufers)
function sideGrowWatch(el, { MO, later, cancel, ms, width, alive, onChange, onStop }) {
  let last = width(el), timer = null, aus = false;
  const stop = () => {
    if (aus) {
      return;
    }
    aus = true;
    obs.disconnect();
    if (timer !== null) {
      cancel(timer);
      timer = null;
    }
    onStop?.();
  };
  const obs = new MO(() => {
    if (aus) {
      return;
    }
    if (!alive() || !el.isConnected) {
      stop();
      return;
    }
    const b = width(el);
    if (b != last) {
      last = b;
      onChange(b);
    }
  });
  obs.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
  timer = later(stop, Math.max(0, ms));
  return stop;
}

// Aufräumer eines Fensters (Verfassen, Dialoge): laufen beim Schließen des Fensters und fallen dann aus der gemeinsamen
// Sammlung. Vorher blieben sie bis zum Beenden der Erweiterung darin liegen und hielten jedes geschlossene Fenster
// samt Dokument im Speicher (jedes Verfassen-Fenster, jeder Termin- und Rückfrage-Dialog; im Verfassen-Fenster
// zusätzlich über einen Beobachter der Einstellungen) – mit jedem geöffneten Fenster wuchs der Speicher, und die
// Speicherbereinigung hielt Thunderbird immer länger an
function fensterAufraeumer(win, alle) {
  const eigene = new Set();
  const sammlung = {
    add(fn) {
      eigene.add(fn);
      alle.add(fn);
      return sammlung;
    },
    delete(fn) {
      eigene.delete(fn);
      return alle.delete(fn);
    },
  };
  win.addEventListener("unload", () => {
    for (const fn of [...eigene]) {
      alle.delete(fn);
      try {
        fn();
      } catch {} // gewollt: Fenster schließt gerade, nichts mehr aufzuräumen
    }
    eigene.clear();
  }, { once: true });
  return sammlung;
}

// Gemeinsamer Takt für die Ein-/Ausblend-Animationen (Stufe 1 der Vereinheitlichung): läuft über Bildwechsel
// (requestAnimationFrame) von 0 bis 1; bild(p, k, letzt) bekommt den Verlauf p = kurve(k) (k = Fortschritt) und ob es
// das letzte Bild ist (ende folgt im selben Aufruf), ende(k) den Endstand (k >= 1: vorwärts zu Ende, k <= 0: nach einer
// Umkehr wieder am Anfang). Beginn nach zwei Bildwechseln (Aufbau abwarten). umkehren() kehrt an der aktuellen Stelle
// um (Klick während der Animation).
function animiere(win, { dauer, kurve, bild, ende, beiUmkehr }) {
  let k = 0, dir = 1, last = null;
  const step = now => {
    k = Math.min(1, Math.max(0, k + dir * bildAnteil(now, last, dauer)));
    last = now;
    const letzt = !(dir > 0 ? k < 1 : k > 0);
    bild(kurve(k), k, letzt);
    if (!letzt) {
      win.requestAnimationFrame(step);
      return;
    }
    ende(k);
  };
  win.requestAnimationFrame(() => win.requestAnimationFrame(step));
  return {
    umkehren() {
      dir = -dir;
      beiUmkehr?.(dir);
    },
  };
}

// Mail-Zusätze in api/mail.js: Senden rückgängig (UndoSend), Später senden
// (SendLater), Schlagwort-Menüs (TagMenus), Erinnern (Remind) und
// Nachfassen (FollowUp) – hier geladen, damit die Reihenfolge bleibt
loadPart("mail.js");

// Bereiche und Hinweise in api/bereiche.js: „Danke sagen“ (Thanks), Wetter
// (Weather) samt Karten-Links, Reihenfolge der Bereiche (SpacesOrder),
// fünfter Bereich (FifthSpace) und Hinweis auf ein Update (UpdateNote)
loadPart("bereiche.js");

// Breite Newsletter (feste 600–700 px) wie Apple Mail auf die Lesebreite
// verkleinern statt sie rechts abzuschneiden: der Mailtext bekommt einen Zoom,
// sobald er breiter ist als die Leseansicht. Nur HTML-Mails (Textmails brechen
// selbst um), neu gerechnet bei Größenänderung und nachgeladenen Bildern
// Kurze Mail mit Anhängen: Mailtext nur so hoch wie sein Inhalt, damit die
// Anhangsliste direkt darunter steht wie bei Apple Mail – statt mit großer
// Lücke am unteren Rand. Lange Mails bleiben wie bisher (Text scrollt, Liste
// unten). Nicht in den Karten der Konversation (dort hat jede Karte ohnehin
// Inhaltshöhe)
// Anhänge unter der Mail (Einzelansicht und Karten der Konversation) als
// Kacheln wie Apple Mail: Dateisymbol in 32 px, Name und Endung zusammen in
// .mc-att-text (bis zwei Zeilen; die Größe steht nur im Tooltip hinter dem
// vollen Namen, Eichfall E16),
// je Kachel ein runder Sichern-Knopf (speichert genau diesen Anhang mit
// Dialog); bei einem einzigen Anhang keine Kopfzeile, die Kachel steht immer
// offen (mc-single, Gestaltung in userChrome.css). Ab zwei Anhängen endet die
// Kopfzeile am rechten Rand der rechten Kachelspalte (--mt-att-cols-right).
// Einladung in der Mail (Thunderbirds Einladungsdetails unter dem Text, Variante
// A der Vorschau „Seltene Symbole“, 15.11.2026): wie im Einladungsfenster graue
// Karte, Beschriftungen ohne Doppelpunkt, Personen mit Initialen im grauen Kreis,
// Name und Adresse getrennt (die eigene Adresse als „You“), rechts das Zeichen
// des Zusage-Stands (.mc-inv-st[data-st], Gestaltung in parts.css). Nur bei den
// Teilnehmern: Beim Organisator kennt Thunderbird meist keinen Stand (ORGANIZER
// ohne PARTSTAT gilt als NEEDS-ACTION), dort also kein Zeichen. Rolle und Stand
// stehen weiter im Tooltip der Zeile. Die Leiste über der Mail ersetzt die
// Personen bei einem Abgleich mit dem Kalender neu – daher ein Beobachter
function decorateInvitation(target) {
  try {
    const doc = target?.document || target?.contentDocument || target?.ownerDocument || target;
    const body = doc?.getElementById?.("messagepane")?.contentDocument;
    const table = body?.querySelector?.(".invitation-table");
    if (!table) {
      return;
    }
    const run = () => {
      for (const th of table.querySelectorAll("th.description")) {
        const t = th.textContent, u = t.replace(/\s*:\s*$/, "");
        if (u != t) {
          th.textContent = u;
        }
      }
      let own = null;
      for (const label of table.querySelectorAll(".attendee-label:not([mc-inv])")) {
        const nameEl = label.querySelector(":scope > .attendee-name");
        if (!nameEl) {
          continue;
        }
        label.setAttribute("mc-inv", "");
        const text = nameEl.textContent.trim();
        const m = text.match(/^(.*?)\s*<([^<>]+)>\s*(.*)$/);
        const name = (m ? m[1] : "").replace(/^"(.*)"$/, "$1").trim();
        const mail = (m ? m[2] : text).replace(/^mailto:/i, "").trim();
        const rest = m ? m[3] : "";
        own ||= new Set([...MailServices.accounts.allIdentities].map(i => (i.email || "").toLowerCase()).filter(Boolean));
        const self = own.has(mail.toLowerCase());
        const words = (name || mail.split("@")[0]).split(/[\s._-]+/).filter(Boolean);
        const initials = ((words[0]?.[0] || "") + (words.length > 1 ? words.at(-1)[0] : "")).toUpperCase() || "?";
        const av = body.createElement("span");
        av.className = "mc-inv-av";
        av.textContent = initials;
        const nm = body.createElement("span");
        nm.className = "mc-inv-name";
        nm.textContent = name || mail;
        const sub = body.createElement("span");
        sub.className = "mc-inv-mail";
        sub.textContent = self ? tr("You") : name ? mail : "";
        nameEl.replaceChildren(nm, sub);
        if (rest) {
          nameEl.append(" " + rest);
        }
        label.insertBefore(av, label.firstChild);
        const icon = label.querySelector(":scope > .itip-icon");
        if (label.closest("#imipHtml-attendees-cell") && icon) {
          const st = body.createElement("span");
          st.className = "mc-inv-st";
          st.dataset.st = icon.getAttribute("partstat") || "NEEDS-ACTION";
          label.append(st);
        }
      }
    };
    run();
    if (!table.__mcInvObserver) {
      table.__mcInvObserver = new body.defaultView.MutationObserver(run);
      table.__mcInvObserver.observe(table, { childList: true, subtree: true });
    }
  } catch (e) {
    log("invitation decorate error", e);
  }
}

// Aufräumer für Teile ohne eigene restorers-Liste (Anhangs-Kacheln, Höhe kurzer Mails): stop() ruft sie auf,
// sonst liefen ihre Beobachter nach Deaktivieren oder Update ohne Neustart mit dem alten Code weiter. Ein
// Eintrag je Dokument, er fällt beim Entladen des Dokuments wieder heraus
const DOC_CLEANUPS = new Set();
function onStop(win, fn) {
  const drop = () => DOC_CLEANUPS.delete(entry);
  const entry = () => {
    win.removeEventListener("unload", drop);
    fn();
  };
  DOC_CLEANUPS.add(entry);
  win.addEventListener("unload", drop, { once: true });
}

// Anhang-Kachel: passt der Name nicht in zwei Zeilen, wird nur er gekürzt und die Endung steht dahinter
// ([mc-long]), damit sie immer ganz zu sehen ist. Neu gemessen wird bei neuem Namen und sobald die Kachel
// sichtbar wird bzw. sich ihre Größe ändert
function attNameFitter(win) {
  const measure = title => {
    title.removeAttribute("mc-long");
    const ext = title.querySelector(".attachmentcell-extension");
    if (ext?.textContent && title.clientHeight && title.scrollHeight > title.clientHeight + 1) {
      title.setAttribute("mc-long", "");
    }
  };
  const sizes = new win.ResizeObserver(entries => entries.forEach(e => measure(e.target)));
  return {
    fit(title) {
      if (title) {
        sizes.observe(title);
        measure(title);
      }
    },
    stop: () => sizes.disconnect(),
  };
}

// Die Liste baut Thunderbird erst nach „MsgLoaded“ fertig – daher über einen
// Beobachter der Liste
function decorateAttachments(target) {
  try {
    const doc = target?.document || target?.contentDocument || target?.ownerDocument || target;
    const list = doc?.getElementById?.("attachmentList");
    const view = doc?.getElementById?.("attachmentView");
    const win = doc?.defaultView;
    if (!list || !view || !win || list.__mcDecorated) {
      return;
    }
    list.__mcDecorated = true;
    const names = attNameFitter(win);
    const update = () => {
      const items = [...list.querySelectorAll(":scope > .attachmentItem")];
      for (const item of items) {
        if (item.querySelector(":scope > .mc-att-save")) {
          continue;
        }
        const btn = doc.createElementNS("http://www.w3.org/1999/xhtml", "button");
        btn.className = "mc-att-save";
        btn.type = "button";
        btn.title = tr("Save Attachment");
        btn.setAttribute("aria-label", btn.title);
        btn.tabIndex = -1;
        // Klick speichert nur, ohne die Zeile zu wählen oder zu öffnen
        for (const type of ["mousedown", "dblclick"]) {
          btn.addEventListener(type, event => {
            event.preventDefault();
            event.stopPropagation();
          });
        }
        btn.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          item.attachment?.save(win.browsingContext).catch(e => log("attachment save error", e));
        });
        // Name und Endung in einem Block, damit der Name über zwei Zeilen
        // umbrechen kann (Thunderbird findet beide weiter per querySelector)
        const name = item.querySelector(":scope > .attachmentcell-name");
        const ext = item.querySelector(":scope > .attachmentcell-extension");
        const size = item.querySelector(":scope > .attachmentcell-size");
        if (name && ext && size) {
          const text = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
          text.className = "mc-att-text";
          const title = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
          title.className = "mc-att-title";
          item.insertBefore(text, name);
          title.append(name, ext);
          text.append(title, size);
        }
        const after = item.querySelector(":scope > .attach-drop-indicator.after");
        item.insertBefore(btn, after);
      }
      tips();
      bigIcons();
      // (Breite der Zeilen neu, mit dem Symbol – sonst fehlte bei einem
      // Anhang der Dateiname)

      const single = items.length == 1;
      view.toggleAttribute("mc-single", single);
      // eine Datei: immer offen (die Kopfzeile zum Aufklappen fehlt dann)
      if (single && list.collapsed) {
        try {
          win.toggleAttachmentList?.(true);
        } catch {} // gewollt: Fenster ohne Anhangsliste
      }
      fitHeight();
    };
    // voller Name und Größe beim Überfahren (die Kachel kürzt den Namen nach
    // zwei Zeilen und zeigt keine Größe); Thunderbird trägt die Größe teils
    // erst später ein
    const tips = () => {
      for (const item of list.querySelectorAll(":scope > .attachmentItem")) {
        const full = item.getAttribute("name") || item.attachment?.name || "";
        const size = item.querySelector(".attachmentcell-size");
        const bytes = size && !size.hidden ? size.textContent.trim() : "";
        const tip = bytes ? `${full} (${bytes})` : full;
        if (item.getAttribute("tooltiptext") != tip) {
          item.setAttribute("tooltiptext", tip);
        }
        names.fit(item.querySelector(".mc-att-title"));
      }
    };
    // Dateisymbol in 32 px statt 16 (scharf statt vergrößert); Thunderbird
    // setzt es beim Laden neu
    const bigIcons = () => {
      for (const img of list.querySelectorAll(".attachmentItem > img.attachmentcell-icon[srcset*='size=16']")) {
        img.setAttribute("srcset", img.getAttribute("srcset").replace(/size=16/g, "size=32"));
      }
    };
    // rechter Rand der rechten Kachelspalte, gemessen ab dem Rand der Ansicht
    const alignBar = () => {
      if (list.collapsed) {
        return;
      }
      const left = view.getBoundingClientRect().left;
      let right = 0;
      for (const item of list.querySelectorAll(":scope > .attachmentItem")) {
        right = Math.max(right, item.getBoundingClientRect().right - left);
      }
      if (right > 0) {
        const px = `${Math.round(right)}px`;
        if (view.style.getPropertyValue("--mt-att-cols-right") != px) {
          view.style.setProperty("--mt-att-cols-right", px);
        }
      }
    };
    // Höhe der aufgeklappten Liste: Thunderbird misst sie einmal beim
    // Aufklappen (--preferred-height) – unsere Zeilen sind höher und bekommen
    // den Speichern-Knopf erst danach, die letzte Datei war dann halb
    // abgeschnitten. Neu messen, sobald sich Liste oder Zeilen ändern
    const fitHeight = () => {
      alignBar();
      if (!view.classList.contains("list-expanded") || list.collapsed) {
        return;
      }
      const bar = doc.getElementById("attachmentBar");
      const h = Math.ceil(list.scrollHeight + (bar?.scrollHeight || 0) + 2);
      if (Math.abs((parseFloat(view.style.getPropertyValue("--preferred-height")) || 0) - h) >= 1) {
        view.style.setProperty("--preferred-height", `${h}px`);
      }
    };
    // (für das Fenster einer geöffneten Mail: Höhe gleich beim Umschalten)
    view.__mcFitHeight = fitHeight;
    const watchers = [
      [new win.MutationObserver(update), list, { childList: true }],
      [new win.MutationObserver(bigIcons), list, { subtree: true, attributes: true, attributeFilter: ["srcset"] }],
      [new win.MutationObserver(tips), list, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["name", "hidden"] }],
      [new win.MutationObserver(fitHeight), view, { attributeFilter: ["class"] }],
      [new win.ResizeObserver(fitHeight), list],
    ];
    for (const [obs, node, opts] of watchers) {
      obs.observe(node, opts);
    }
    onStop(win, () => {
      watchers.forEach(([obs]) => obs.disconnect());
      names.stop();
      for (const item of list.querySelectorAll(":scope > .attachmentItem")) {
        item.querySelector(":scope > .mc-att-save")?.remove();
        const text = item.querySelector(":scope > .mc-att-text");
        if (text) {
          text.before(...text.querySelectorAll(".attachmentcell-name, .attachmentcell-extension, .attachmentcell-size"));
          text.remove();
        }
      }
      view.removeAttribute("mc-single");
      view.style.removeProperty("--mt-att-cols-right");
      delete view.__mcFitHeight;
      delete list.__mcDecorated;
    });
    update();
  } catch (e) {
    log("attachments decorate error", e);
  }
}

function fitShortMessage(target) {
  try {
    const doc = target?.document || target?.ownerDocument || target;
    const mp = doc?.getElementById?.("messagepane");
    const box = doc?.getElementById?.("messagepanebox");
    const win = doc?.defaultView;
    if (!mp || !box || !win || doc.documentElement.hasAttribute("mc-conv-card")) {
      return;
    }
    const apply = () => {
      try {
        const inner = mp.contentDocument?.documentElement;
        const view = doc.getElementById("attachmentView");
        const shown = view && !view.hidden && !view.collapsed && view.getBoundingClientRect().height > 0;
        if (!inner || !shown) {
          if (mp.style.height) {
            mp.style.removeProperty("flex");
            mp.style.removeProperty("height");
          }
          return;
        }
        // Platz für den Text = Höhe des Bereichs minus alles andere darin
        let others = 0;
        for (const el of box.children) {
          if (el != mp) {
            others += el.getBoundingClientRect().height;
          }
        }
        const avail = box.getBoundingClientRect().height - others;
        const body = mp.contentDocument.body;
        // (Höhe im Mailtext in dessen Pixeln; mit Zoom der Mailansicht sind die im Fenster um den Zoomfaktor größer)
        const zoom = (mp.contentWindow?.devicePixelRatio || 1) / (win.devicePixelRatio || 1);
        const need = Math.ceil(Math.max(body?.scrollHeight || 0, body?.getBoundingClientRect().bottom || 0) * zoom) + 16;
        if (need > 0 && need < avail - 24) {
          if (mp.style.height != `${need}px`) {
            mp.style.setProperty("flex", "none");
            mp.style.setProperty("height", `${need}px`);
          }
        } else if (mp.style.height) {
          mp.style.removeProperty("flex");
          mp.style.removeProperty("height");
        }
      } catch (e) {
        // Dokument schon entladen ist gewollt, alles andere ins Protokoll (Mail bliebe ohne angepasste Höhe)
        let gone = true;
        try {
          gone = Cu.isDeadWrapper(doc) || Cu.isDeadWrapper(mp) || !doc.defaultView || doc.defaultView.closed || !mp.contentDocument;
        } catch {} // gewollt: Zugriff scheitert nur, wenn das Fenster schon weg ist
        if (!gone) {
          log("short message height error", e);
        }
      }
    };
    // (nach stop() nichts mehr anpassen: Zeitgeber und Beobachter der alten Version liefen sonst weiter)
    const later = () => win.requestAnimationFrame(() => box.__mcShortFit && apply());
    // neue Mail: erst ohne feste Höhe messen
    mp.style.removeProperty("flex");
    mp.style.removeProperty("height");
    if (!box.__mcShortFit) {
      const state = { ro: new win.ResizeObserver(later), inner: null };
      box.__mcShortFit = state;
      state.ro.observe(box);
      const view = doc.getElementById("attachmentView");
      if (view) {
        state.ro.observe(view);
      }
      onStop(win, () => {
        state.ro.disconnect();
        state.inner?.();
        delete box.__mcShortFit;
        mp.style.removeProperty("flex");
        mp.style.removeProperty("height");
      });
    }
    later();
    win.setTimeout(() => box.__mcShortFit && apply(), 300);
    const iw = mp.contentWindow;
    const mdoc = mp.contentDocument;
    if (iw && mdoc && !mdoc.__mcShortFit) {
      mdoc.__mcShortFit = true;
      // nachgeladene Bilder, aufgeklappte Zitate (nur die gerade gezeigte Mail; ihr Dokument geht mit der nächsten)
      const ro = new iw.ResizeObserver(later);
      ro.observe(mdoc.body || mdoc.documentElement);
      mdoc.addEventListener("load", later, true);
      // Zoomstufe der Mailansicht: applyMailZoom hält die Breite der Seite fest, der Text ändert dann seine Größe in
      // eigenen Pixeln nicht mehr (kein ResizeObserver-Aufruf) – „resize“ des Mailtexts kommt bei jeder Stufe
      iw.addEventListener("resize", later);
      box.__mcShortFit.inner = () => {
        try {
          ro.disconnect();
          mdoc.removeEventListener("load", later, true);
          iw.removeEventListener("resize", later);
          delete mdoc.__mcShortFit;
        } catch {} // gewollt: Dokument der Mail schon entladen
      };
    }
  } catch {} // gewollt: Mail schon entladen, keine Anpassung nötig
}

function fitWideMessage(target) {
  try {
    const doc = target?.document || target?.ownerDocument || target;
    const mp = doc?.getElementById?.("messagepane");
    const win = mp?.contentWindow;
    const mdoc = mp?.contentDocument;
    if (!win || !mdoc?.body || !/^(imap|mailbox|news|nntp|ews|owl|file):/.test(mdoc.documentURI)) {
      return;
    }
    const body = mdoc.body;
    if (body.querySelector(":scope > :is(.moz-text-plain, .moz-text-flowed)")) {
      return;
    }
    let busy = false;
    const apply = () => {
      if (busy || !body.isConnected) {
        return;
      }
      busy = true;
      try {
        const root = mdoc.documentElement;
        body.style.removeProperty("zoom");
        // vergrößerte Mailansicht (applyMailZoom): gerechnet wird mit der Breite bei 100 %, nicht mit der geschrumpften
        const avail = mdoc.__mcZoomBase || root.clientWidth;
        const need = Math.max(body.scrollWidth, root.scrollWidth);
        if (avail > 0 && need > avail + 2) {
          // nicht kleiner als die Hälfte – sonst wird die Schrift unlesbar
          body.style.setProperty("zoom", String(Math.max(0.5, Math.floor((avail / need) * 1000) / 1000)));
          body.dataset.mcFit = "1";
        } else {
          delete body.dataset.mcFit;
        }
      } finally {
        busy = false;
      }
    };
    apply();
    // (applyMailZoom rechnet nach jeder Zoomstufe neu, die Breite bei 100 % bleibt dabei gleich)
    mdoc.__mcFitApply = apply;
    if (!mdoc.__mcFitHooked) {
      mdoc.__mcFitHooked = true;
      // (Fensterbreite, Today-Pane, Seitenleiste – und nachgeladene Bilder)
      const schedule = coalesceFrame(cb => win.requestAnimationFrame(cb), apply);
      new win.ResizeObserver(schedule).observe(mdoc.documentElement);
      mdoc.addEventListener("load", schedule, true);
    }
  } catch (e) {
    log("fit message error", String(e).slice(0, 120));
  }
}

// Zoom der Mailansicht wie Apple Mail (Board OXJXw): ⌘+ / ⌘− / ⌘0, Menü View › Zoom und Strg/⌘ + Mausrad bleiben
// Thunderbirds Ganzseitenzoom des Mailtexts (browsingContext.fullZoom). Ohne Weiteres bricht eine Mail dabei neu
// um (die Breite in CSS-Pixeln schrumpft mit jeder Stufe), Grafiken in Newslettern mit Breite 100 % bleiben dann
// gleich groß und nur der Text wächst. Darum steht die Seite der Mail bei jeder Stufe auf der Breite, die sie bei
// 100 % hätte: Text und Grafiken wachsen im selben Verhältnis, ist sie breiter als die Ansicht, scrollt sie
// waagrecht. Pinch auf Trackpad oder Touch zoomt stufenlos (50–300 %), die Mitte des Pinchs bleibt stehen. Kopf und
// Anhangsleiste liegen außerhalb des Mailtexts und bleiben unverändert. Die gewählte Stufe gilt auch für die
// nächsten Mails und im eigenen Fenster, bis ⌘0 (Maintainer 15.12.2026); über einen Neustart hinaus nicht
// gespeichert (Deutung des Designers). In den Karten der Konversation zoomen Pinch und ⌘ + Mausrad alle Karten
// gemeinsam (ConversationCards, zoomWheel).
// Ein echter Pinch am Mac ist kein MozMagnifyGesture: Gecko meldet ihn (apz.allow_zooming) als „wheel“ mit ctrlKey, und
// ⌘ + Mausrad rollt in Thunderbird nur (mousewheel.with_meta.action = 1) – beides übernimmt darum mailZoomStep
let MAIL_ZOOM = 1;
const MAIL_ZOOM_MIN = 0.5;
const MAIL_ZOOM_MAX = 3;
// neue Zoomstufe aus einem Rad-Ereignis mit ⌘ oder Strg (Strg ohne Taste: Pinch, deltaY = −100 × Spreizung);
// z ungerundet weiterreichen, sonst bleiben kleine Pinch-Schritte an der Rundung hängen
function mailZoomStep(z, { deltaY = 0, deltaMode = 0, metaKey = false }) {
  const step = metaKey ? deltaY * (deltaMode ? 0.05 : 0.005) : deltaY * (deltaMode ? 0.05 : 0.01);
  // eine Raste am Mausrad zählt überall höchstens 3 Zeilen (rund 15 %): Windows meldet je Raste die doppelte Zahl
  const most = deltaMode ? 0.15 : 0.25;
  const log = Math.max(-most, Math.min(most, -step));
  return Math.max(MAIL_ZOOM_MIN, Math.min(MAIL_ZOOM_MAX, z * Math.exp(log)));
}

// Rad-Ereignisse mit ⌘ oder Strg an target in Zoomstufen umsetzen; zoom(stufe, event) stellt sie ein. Gibt den
// Abmelder zurück
function hookZoomWheel(target, current, zoom) {
  let state = null;
  const onWheel = event => {
    if (!event.ctrlKey && !event.metaKey) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const now = Date.now();
    const z0 = current();
    if (!state || now - state.at > 500 || Math.abs(Math.round(state.z * 100) / 100 - z0) >= 0.005) {
      state = { z: z0 };
    }
    state.at = now;
    state.z = mailZoomStep(state.z, event);
    const z1 = Math.round(state.z * 100) / 100;
    if (Math.abs(z1 - z0) >= 0.005) {
      zoom(z1, event);
    }
  };
  const options = { capture: true, passive: false };
  target.addEventListener("wheel", onWheel, options);
  return () => target.removeEventListener("wheel", onWheel, options);
}

// Zoomstufe als Text im Zahlenformat der Sprache, ganze Prozent („125 %“, englisch „125%“)
function zoomPercentText(z, locale) {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(z);
}

// Zoomstufe der Mailansicht kurz einblenden (Vorgabe des designers 23.12.2026): Kapsel mit nur der Zahl, waagrecht mittig
// über dem Bereich, in dem der Mailtext scrollt (area: Mailtext bzw. Kasten der Konversation), 12 px unter seiner
// Oberkante, im obersten Fenster. Weiterzoomen ändert nur die Zahl; 1 s nach der letzten Änderung blendet sie aus.
// Vorleseprogramme bekommen nur den Endwert (unsichtbare Statuszeile, erst beim Ausblenden gefüllt)
function showMailZoom(area, z) {
  try {
    const top = area?.ownerDocument?.defaultView?.top;
    const d = top?.document;
    if (!d?.documentElement || !area.isConnected) {
      return;
    }
    const r = area.getBoundingClientRect();
    let x = r.left + r.width / 2, y = r.top;
    for (let v = area.ownerDocument.defaultView; v && v != top && v.frameElement; v = v.parent) {
      const f = v.frameElement.getBoundingClientRect();
      x += f.left;
      y += f.top;
    }
    let el = d.getElementById("mcZoomInfo");
    if (!el) {
      el = d.createElementNS("http://www.w3.org/1999/xhtml", "div");
      el.id = "mcZoomInfo";
      const num = d.createElementNS("http://www.w3.org/1999/xhtml", "span");
      num.className = "mc-zi-num";
      num.setAttribute("aria-hidden", "true");
      const live = d.createElementNS("http://www.w3.org/1999/xhtml", "span");
      live.className = "mc-zi-live";
      live.setAttribute("role", "status");
      el.append(num, live);
      d.documentElement.append(el);
    }
    const text = zoomPercentText(z, Services.locale.appLocaleAsBCP47);
    el.querySelector(".mc-zi-num").textContent = text;
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y + 12)}px`;
    el.setAttribute("mc-show", "");
    top.clearTimeout(el.__mcTimer);
    el.__mcTimer = top.setTimeout(() => {
      el.removeAttribute("mc-show");
      el.querySelector(".mc-zi-live").textContent = text;
    }, 1000);
  } catch (e) {
    log("zoom info error", String(e).slice(0, 120));
  }
}

// Kapsel der Zoomstufe sofort entfernen (Mail- oder Tabwechsel)
function hideMailZoom(top) {
  const el = top?.document?.getElementById("mcZoomInfo");
  if (el) {
    top.clearTimeout(el.__mcTimer);
    el.remove();
  }
}

// ⌘+, ⌘−, ⌘0 und Menü View › Zoom laufen über Thunderbirds ZoomManager des Fensters: nach dem Original die Stufe zeigen
// (auch am Anschlag und bei ⌘0), nur wenn eine Mail zu sehen ist. Zeigt die Leseansicht (oder das Mailfenster) eine Konversation, zoomt die
// Taste deren Karten (Thunderbird zoomte nur die verdeckte Einzelansicht darunter). Beim Abschalten gelten wieder
// Thunderbirds Methoden
function hookZoomCommands(top) {
  const zm = top?.ZoomManager;
  if (!zm || top.__mcZoomCmd) {
    return;
  }
  top.__mcZoomCmd = true;
  const saved = {};
  for (const name of ["enlarge", "reduce", "reset"]) {
    const orig = zm[name];
    if (typeof orig != "function") {
      continue;
    }
    saved[name] = Object.getOwnPropertyDescriptor(zm, name) || null;
    zm[name] = function (browser, ...rest) {
      try {
        zoomCommandBase(zm, browser || top.getBrowser?.());
      } catch (e) {
        log("zoom command error", String(e).slice(0, 120));
      }
      const result = orig.call(this, browser, ...rest);
      try {
        mailZoomCommand(top, zm, browser || top.getBrowser?.());
      } catch (e) {
        log("zoom command error", String(e).slice(0, 120));
      }
      return result;
    };
  }
  const hide = () => hideMailZoom(top);
  const tabs = top.document.getElementById("tabmail")?.tabContainer;
  tabs?.addEventListener("TabSelect", hide);
  // neue Mail in der Leseansicht bzw. im Fenster (die Karten der Konversation halten ihr „MsgLoaded“ selbst an)
  top.addEventListener("MsgLoaded", hide);
  onStop(top, () => {
    for (const [name, desc] of Object.entries(saved)) {
      if (desc) {
        Object.defineProperty(zm, name, desc);
      } else {
        delete zm[name];
      }
    }
    tabs?.removeEventListener("TabSelect", hide);
    top.removeEventListener("MsgLoaded", hide);
    hideMailZoom(top);
    delete top.__mcZoomCmd;
  });
}

// Mailtext und Konversation zum Browser, den Thunderbird zoomt. Thunderbird (auch ESR 153) übergibt den Mailtext
// #messagepane selbst (Leseansicht über visibleMessagePaneBrowser, Mail im Tab, eigenes Mailfenster); ältere Aufrufe
// den Browser mit about:message. Die Konversation hängt am Elternelement des Browsers mit about:message (Leseansicht:
// #messagePane, eigenes Fenster: dessen Stapel). Zugeklappter Faden: Thunderbird zoomt seine Zusammenfassung
// (#multiMessageBrowser, auch Kind von #messagePane) unter den Karten
function zoomTargets(browser) {
  if (browser?.id == "multiMessageBrowser") {
    return { mp: null, conv: browser.parentNode?.__mcConversation || null };
  }
  const mp = browser?.id == "messagepane" ? browser : browser?.contentDocument?.getElementById?.("messagepane");
  if (!mp) {
    return { mp: null, conv: null };
  }
  const outer = mp.ownerDocument.defaultView?.frameElement;
  return { mp, conv: outer?.parentNode?.__mcConversation || null };
}

// Karten einer Konversation stehen sichtbar über der Mailansicht
function cardsShown(box) {
  return !!box?.isConnected && !box.classList.contains("mc-stack") && box.getClientRects().length > 0;
}

// Vor ⌘+ und ⌘− bei zugeklapptem Faden mit Karten: Thunderbird rechnet die nächste Stufe von der seiner verdeckten
// Zusammenfassung, die nichts angleicht (stand auf 100 %, Karten auf 150 %: ⌘+ ergab 110 %, die Karten wurden
// kleiner); darum zuerst die Stufe der Karten (z) übernehmen
function zoomCommandBase(zm, browser, z = MAIL_ZOOM) {
  if (browser?.id != "multiMessageBrowser" || !cardsShown(zoomTargets(browser).conv?.box)) {
    return;
  }
  if (Math.abs(zm.getZoomForBrowser(browser) - z) >= 0.005) {
    zm.setZoomForBrowser(browser, z);
  }
}

function mailZoomCommand(top, zm, browser) {
  const { mp, conv } = zoomTargets(browser);
  if (!mp && !conv) {
    return; // Webseite, Einstellungen, mehrere Mails
  }
  // „Zoom Text Only“: getZoomForBrowser liefert dann textZoom
  const z = zm.getZoomForBrowser(browser);
  const box = conv?.box;
  if (cardsShown(box)) {
    const r = box.getBoundingClientRect(), win = conv.win;
    conv.zoomCards(box, z, { screenX: win.mozInnerScreenX + r.left + r.width / 2, screenY: win.mozInnerScreenY + r.top + r.height / 2 });
    return;
  }
  if (!mp) {
    return; // Zusammenfassung ohne Karten
  }
  // der Mailtext folgt der Stufe (nach Pinch stand er sonst auf einer anderen als die Ansicht, ⌘0 schien wirkungslos)
  if (zm.useFullZoomForBrowser(browser) && mp.browsingContext && Math.abs((mp.browsingContext.fullZoom || 1) - z) >= 0.005) {
    mp.browsingContext.fullZoom = z;
  }
  showMailZoom(mp, z);
}

// Mailansicht auf Stufe z1; der Punkt unter dem Zeiger bzw. zwischen den Fingern bleibt stehen
function zoomMessagePane(mp, z1, event) {
  const bc = mp.browsingContext;
  if (!bc) {
    return;
  }
  const z0 = bc.fullZoom || 1;
  const iw = mp.contentWindow;
  // im Mailtext liegen clientX/Y in dessen Pixeln (bei Stufe z0); außerhalb um die Mitte der Ansicht
  const inside = event.target?.ownerDocument == mp.contentDocument;
  const cx = inside ? event.clientX : (iw?.innerWidth || 0) / 2;
  const cy = inside ? event.clientY : (iw?.innerHeight || 0) / 2;
  const px = (iw?.scrollX || 0) + cx;
  const py = (iw?.scrollY || 0) + cy;
  bc.fullZoom = z1;
  MAIL_ZOOM = z1;
  try {
    // zuerst die Breite der Seite für die neue Stufe setzen (sonst erst nach „resize“): bei der ersten Bewegung war die
    // Seite noch so schmal wie die Ansicht, ließ sich waagrecht nicht scrollen, und der Pinch zoomte um den linken Rand.
    // Beides gleich hier, damit die nächste Bewegung von der richtigen Stelle aus rechnet
    mp.contentDocument?.__mcZoomApply?.();
    iw?.scrollTo({ left: px - (cx * z0) / z1, top: py - (cy * z0) / z1, behavior: "instant" });
  } catch {} // gewollt: Mail inzwischen gewechselt
  showMailZoom(mp, z1);
}

function applyMailZoom(target) {
  try {
    const doc = target?.document || target?.ownerDocument || target;
    const mp = doc?.getElementById?.("messagepane");
    const cwin = doc?.defaultView;
    if (!mp || !cwin) {
      return;
    }
    // Tasten und Menü View › Zoom: Stufe einblenden (einmal je Fenster)
    hookZoomCommands(cwin.top);
    // Pinch und ⌘ + Rad: einmal je Mailansicht (die Ereignisse des Mailtexts steigen zum Browser-Element auf); in den
    // Karten hört der Kasten der Konversation
    if (!mp.__mcPinch && !doc.documentElement.hasAttribute("mc-conv-card")) {
      let start = null;
      const onGesture = event => {
        const bc = mp.browsingContext;
        if (!bc) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (event.type == "MozMagnifyGestureStart" || !start) {
          start = { z: bc.fullZoom || 1, acc: 0 };
        }
        if (event.type == "MozMagnifyGestureStart") {
          return;
        }
        start.acc += event.delta || 0;
        const z0 = bc.fullZoom || 1;
        const z1 = Math.max(MAIL_ZOOM_MIN, Math.min(MAIL_ZOOM_MAX, Math.round(start.z * (1 + start.acc / 100) * 100) / 100));
        if (Math.abs(z1 - z0) >= 0.005) {
          zoomMessagePane(mp, z1, event);
        }
      };
      const onEnd = () => {
        start = null;
      };
      const types = ["MozMagnifyGestureStart", "MozMagnifyGestureUpdate"];
      types.forEach(t => mp.addEventListener(t, onGesture, true));
      mp.addEventListener("MozMagnifyGesture", onEnd, true);
      const unhookWheel = hookZoomWheel(mp, () => mp.browsingContext?.fullZoom || 1, (z1, event) => zoomMessagePane(mp, z1, event));
      mp.__mcPinch = true;
      onStop(cwin, () => {
        unhookWheel();
        types.forEach(t => mp.removeEventListener(t, onGesture, true));
        mp.removeEventListener("MozMagnifyGesture", onEnd, true);
        mp.__mcZoomUndo?.();
        delete mp.__mcZoomUndo;
        delete mp.__mcPinch;
      });
    }
    const iw = mp.contentWindow;
    const mdoc = mp.contentDocument;
    const bc = mp.browsingContext;
    if (!iw || !mdoc?.documentElement || !bc || mdoc.__mcZoomHooked) {
      return;
    }
    mdoc.__mcZoomHooked = true;
    const root = mdoc.documentElement;
    const apply = () => {
      try {
        if (!root.isConnected) {
          return;
        }
        const z = bc.fullZoom || 1;
        // Stufe gilt für die nächsten Mails: geänderte Stufe merken (⌘0 = 1 setzt zurück)
        MAIL_ZOOM = z;
        const sc = mdoc.scrollingElement || root;
        if (Math.abs(z - 1) < 0.005) {
          delete mdoc.__mcZoomBase;
          delete mdoc.__mcZoomPane;
          root.style.removeProperty("width");
          root.style.removeProperty("min-width");
          root.style.removeProperty("max-width");
          root.style.removeProperty("--mc-mail-base");
          root.style.removeProperty("--mc-mail-zoom");
        } else {
          // Breite bei 100 % = sichtbare Breite jetzt × Zoom; feste Breite der Seite statt Neuumbruch (die sichtbare
          // Breite des scrollenden Elements hängt nicht an der Breite der Seite)
          // (gleich breite Ansicht: Breite behalten – klassische Scrollleisten zoomen nicht mit und änderten sie sonst
          // je Stufe um ein paar Pixel)
          const pane = Math.round(mp.getBoundingClientRect().width);
          const base = mdoc.__mcZoomBase && mdoc.__mcZoomPane == pane ? mdoc.__mcZoomBase : Math.round(sc.clientWidth * z);
          mdoc.__mcZoomPane = pane;
          if (base > 0 && mdoc.__mcZoomBase != base) {
            mdoc.__mcZoomBase = base;
            root.style.setProperty("width", `${base}px`, "important");
            root.style.setProperty("min-width", `${base}px`, "important");
            root.style.setProperty("max-width", "none", "important");
            root.style.setProperty("--mc-mail-base", `${base}px`);
          }
          // (Grenze der Bilder: noscroll.css)
          root.style.setProperty("--mc-mail-zoom", String(z));
        }
        mdoc.__mcFitApply?.();
      } catch {} // gewollt: Mail schon entladen
    };
    // neue Mail: die zuletzt gewählte Stufe übernehmen (setzt Thunderbird sie für das neue Dokument zurück oder ist es ein
    // neues Fenster), danach misst „resize“ jede Änderung
    if (Math.abs((bc.fullZoom || 1) - MAIL_ZOOM) >= 0.005) {
      bc.fullZoom = MAIL_ZOOM;
    }
    mdoc.__mcZoomApply = apply;
    apply();
    // (Zoomstufe und Breite der Ansicht ändern die sichtbare Breite in Pixeln des Mailtexts – beides löst „resize“ aus)
    const onResize = () => iw.requestAnimationFrame(apply);
    iw.addEventListener("resize", onResize);
    // Aufräumen: je Mailansicht nur das Dokument der gerade gezeigten Mail (das nächste ersetzt es)
    mp.__mcZoomUndo = () => {
      try {
        iw.removeEventListener("resize", onResize);
        root.style.removeProperty("width");
        root.style.removeProperty("min-width");
        root.style.removeProperty("max-width");
        root.style.removeProperty("--mc-mail-base");
        root.style.removeProperty("--mc-mail-zoom");
        delete mdoc.__mcZoomBase;
        delete mdoc.__mcZoomApply;
        delete mdoc.__mcZoomHooked;
      } catch {} // gewollt: Mail schon entladen
    };
  } catch (e) {
    log("mail zoom error", String(e).slice(0, 120));
  }
}

// Verteiler, bei denen die Ein-Klick-Abmeldung geklappt hat (List-ID, sonst
// Absenderadresse), als Liste in einer Einstellung – höchstens die letzten 500
const UNSUBSCRIBED_PREF = "extensions.mailcards.unsubscribedLists";
function unsubscribedLists() {
  try {
    const list = JSON.parse(Services.prefs.getStringPref(UNSUBSCRIBED_PREF, "[]"));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function rememberUnsubscribed(key) {
  if (!key) {
    return;
  }
  const list = unsubscribedLists().filter(k => k != key);
  list.push(key);
  Services.prefs.setStringPref(UNSUBSCRIBED_PREF, JSON.stringify(list.slice(-500)));
}
function unsubscribeKey(data, hdr) {
  const id = (data?.["list-id"]?.headerValue || "").match(/<([^>]+)>/)?.[1] || data?.["list-id"]?.headerValue || "";
  if (id.trim()) {
    return "list:" + id.trim().toLowerCase();
  }
  try {
    const email = MailServices.headerParser.parseDecodedHeader(hdr.mime2DecodedAuthor || hdr.author)[0]?.email;
    return email ? "from:" + email.toLowerCase() : "";
  } catch {
    return "";
  }
}

// Termin/Aufgabe: Datum und Uhrzeit wie in Apple Kalender – Klick aufs Datum
// öffnet nur die Datumsauswahl (Thunderbirds Minimonat), Klick auf die Uhrzeit
// nur ein kleines Popover mit dem Uhrzeitfeld (Stunden/Minuten, Pfeiltasten,
// Mausrad) statt Thunderbirds Stundenraster. Werte gehen in die vorhandenen
// Felder zurück – Dauer, Zeitzone und „Ganztägig“ regelt weiter Thunderbird
// Verfassen wie Apple Mail: Formatleiste nur bei Bedarf über „Aa“ (gemerkt),
// Weiterleitungskopf wie bei Apple – „Begin forwarded message:“, Absender
// zuerst, Datum in Ortszeit statt „+0000“ (Rahmen und Balken: compose-body.css)
const COMPOSE_FORMAT_PREF = "extensions.mailcards.composeFormatBar";

// Suchleiste (Verfassen, Leseansicht): Schließen heißt wie beim Mac „Done“
// und steht als Textknopf rechts (userChrome.css zeigt data-mc-label nur
// dann, ohne halo.spaces bleibt Thunderbirds ×). Thunderbird legt die Leiste
// in der Leseansicht erst beim ersten Öffnen an, darum beim Öffnen
// beschriften; kein „label“, das entfernt Fluent beim Übersetzen wieder
function hookFindbarDone(doc) {
  if (!doc || doc.__mcFindDone) {
    return;
  }
  doc.__mcFindDone = true;
  const label = bar => {
    const close = bar?.querySelector?.(".findbar-closebutton");
    if (close && close.dataset.mcLabel != tr("Done")) {
      close.dataset.mcLabel = tr("Done");
    }
  };
  doc.addEventListener("findbaropen", e => label(e.target), true);
  for (const bar of doc.querySelectorAll("findbar")) {
    label(bar);
  }
}

// Stärke des leisen Schattens beim Scrollen (Maintainer 18.12.2026, alle
// Bereiche): min(1, Weg / 12 px), auf zwei Stellen gerundet (gebrochene
// Scrollwege unter Windows und Linux), unter 0 gleich 0. 1 px ergibt 0,08.
function edgeStrength(px) {
  const weg = Math.max(0, Number(px) || 0);
  return Math.round(Math.min(1, weg / 12) * 100) / 100;
}

// Raster von Woche und Tag (nicht die gedrehte Tagesansicht): scrollt unter dem festen Kopf
const MULTIDAY_EDGE_SELECTOR = ":is(#day-view, #week-view) .multiday-grid:not(.multiday-grid-rotated)";

// Leiser Schatten beim Scrollen (Maintainer 18.12.2026: „ich möchte variante 1
// mit dem leisen schatten für alle bereiche“): wo Inhalt unter einer festen
// Kante weiterläuft (Symbolleiste, Kopf einer Liste), markiert data-mc-scrolled
// den gescrollten Zustand, --mc-edge-k die Stärke (edgeStrength, nur bei
// geändertem Wert geschrieben: nach 12 px kostet weiteres Scrollen nichts).
// Den Schatten zeichnet das Stilblatt nur dann, ganz oben nichts. Scroll-
// Ereignisse von Elementen steigen nicht auf, darum im Einfangen am Dokument;
// Attribut und Stärke sitzen am gescrollten Element selbst (Liste,
// Unterhaltung, Kontaktliste). Eigener Merkname (__mcEdgeK): ein Lauscher einer
// älteren Fassung (Update ohne Neustart) setzt nur das Attribut und schadet
// daneben nicht; restorers (mit push) baut den Lauscher wieder ab.
function hookScrollEdge(doc, selector, restorers) {
  if (!doc) {
    return;
  }
  // mehrere Aufrufe (Mailliste, Aufgaben) sammeln ihre Auswahl an einem Lauscher
  if (doc.__mcEdgeK) {
    if (!doc.__mcEdgeK.includes(selector)) {
      doc.__mcEdgeK.push(selector);
    }
    return;
  }
  const selectors = doc.__mcEdgeK = [selector];
  const onScroll = event => {
    const el = event.target;
    if (el?.nodeType == 1 && selectors.some(sel => el.matches(sel))) {
      const on = el.scrollTop > 0;
      if (on && !el.hasAttribute("data-mc-scrolled")) {
        // ein Innenabstand oben schiebt den klebenden Rand von der Kante weg
        // (Listen 2 px): um ihn zurück an die Kante
        el.style.setProperty("--mc-edge-top", `-${el.ownerDocument.defaultView.getComputedStyle(el).paddingTop}`);
      }
      const k = String(edgeStrength(el.scrollTop));
      setVar(el, "--mc-edge-k", k);
      // Kreuzung am Teiler Liste → Unterhaltung: der Teiler ist kein Elternteil
      // der Unterhaltung, er bekommt die Stärke eigens
      if (el.id == "mcConversation") {
        setVar(doc.getElementById("messagePaneSplitter"), "--mc-edge-k", k);
      }
      el.toggleAttribute("data-mc-scrolled", on);
    }
  };
  doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
  restorers?.push(() => {
    doc.removeEventListener("scroll", onScroll, { capture: true });
    if (doc.__mcEdgeK == selectors) {
      delete doc.__mcEdgeK;
    }
  });
}

// Inhalt in einem Browser-Element unter einer festen Kante (einzelne Mail unter
// dem Mailkopf, Chatverlauf unter der Symbolleiste): die Ereignisse kommen am
// Browser-Element an (Ereignis-Eltern des Inhalts); Attribut und Stärke
// (--mc-edge-k, edgeStrength) sitzen an box, die Oberkante des Inhalts in box
// als --mc-pane-top (nur gescrollt gemessen). Neuer Inhalt (load): zurück auf
// den Wert des Inhalts. resize: Größenänderung von Browser und box (eine
// Hinweisleiste darüber schiebt die Oberkante ohne Scroll-Ereignis) misst neu.
function hookBrowserScrollEdge(pane, box, restorers, { resize = false } = {}) {
  if (!pane || !box || pane.__mcBrowserEdge) {
    return;
  }
  pane.__mcBrowserEdge = true;
  const mark = () => {
    const y = pane.contentWindow?.scrollY || 0, on = y > 0;
    if (on) {
      // Oberkante des Inhalts in box (darüber liegt der Kopf)
      const top = pane.getBoundingClientRect().top - box.getBoundingClientRect().top;
      setVar(box, "--mc-pane-top", `${Math.round(top * 100) / 100}px`);
    }
    setVar(box, "--mc-edge-k", String(edgeStrength(y)));
    box.toggleAttribute("data-mc-scrolled", on);
  };
  pane.addEventListener("scroll", mark, { capture: true, passive: true });
  pane.addEventListener("DOMContentLoaded", mark, true);
  pane.addEventListener("load", mark, true);
  const ro = resize && pane.ownerDocument.defaultView?.ResizeObserver ? new pane.ownerDocument.defaultView.ResizeObserver(mark) : null;
  ro?.observe(pane);
  restorers?.push(() => {
    pane.removeEventListener("scroll", mark, { capture: true });
    pane.removeEventListener("DOMContentLoaded", mark, true);
    pane.removeEventListener("load", mark, true);
    ro?.disconnect();
    delete pane.__mcBrowserEdge;
  });
}

// Einzelne Mail: der Text scrollt im Inhaltsfenster unter dem festen Mailkopf;
// Attribut und Stärke sitzen an #messagepanebox. Eigener Merkname wie bei hookScrollEdge.
function hookMessageScrollEdge(doc, restorers) {
  if (!doc || doc.__mcMessageEdgeK) {
    return;
  }
  const pane = doc.getElementById("messagepane"), box = doc.getElementById("messagepanebox");
  if (!pane || !box) {
    return;
  }
  doc.__mcMessageEdgeK = true;
  hookBrowserScrollEdge(pane, box, restorers);
  restorers?.push(() => {
    delete doc.__mcMessageEdgeK;
  });
}

// Chat: der Verlauf der offenen Unterhaltung (Browser in .conv-top des
// chat-conversation) und die früheren Unterhaltungen (#conv-log-browser) laufen
// unter der Symbolleiste; derselbe leise Schatten wie bei der einzelnen Mail
// (Variante R, Board R01cg). Jede Unterhaltung hat ihren eigenen Browser und
// damit ihren Wert; neue Unterhaltungen holt der Beobachter nach.
function hookChatScrollEdge(doc, restorers) {
  const box = doc?.getElementById("conversationsBox");
  if (!box || doc.__mcChatEdge) {
    return;
  }
  doc.__mcChatEdge = true;
  const hookAll = () => {
    for (const conv of doc.querySelectorAll("chat-conversation")) {
      hookBrowserScrollEdge(conv.convBrowser, conv.convTop, restorers, { resize: true });
    }
    const log = doc.getElementById("conv-log-browser");
    hookBrowserScrollEdge(log, log?.parentNode, restorers, { resize: true });
  };
  hookAll();
  const mo = new doc.defaultView.MutationObserver(hookAll);
  mo.observe(box, { childList: true, subtree: true });
  restorers?.push(() => {
    mo.disconnect();
    delete doc.__mcChatEdge;
  });
}

// Wechsel hell/dunkel einer Mail ohne Neuladen (Schalter im Mailkopf, Einstellung
// mail.dark-reader.enabled, „Show with Light Background“). Thunderbirds
// Umfärbung (adaptMessageForDarkMode) löscht Farben aus der Mail unwiderruflich
// und lädt darum beim Zurückschalten neu: erst färbt messageBody.css die noch
// stehende Mail um, dann ist die Fläche leer, dann kommt die neu geladene Mail
// (Flackern). Hier merkt sich halo beim Umfärben, was gelöscht wurde, und gibt
// es beim Zurückschalten wieder zurück.
// k = { attrs: Map(Element → Map(Attribut → alter Wert)), rules: Map(Regel-style → alter cssText) }
const DarkSwitch = {
  // Eigenschaften im style eines Elements, die die Umfärbung entfernt
  COLOR: /^(color|background|mix-blend-mode)/,
  fresh() {
    return { attrs: new Map(), rules: new Map() };
  },
  // vor dem Umfärben: Text jeder Regel der <style>-Blöcke (dort schreibt halo nie)
  keepRules(k, doc) {
    for (const s of doc.querySelectorAll("style")) {
      const list = s.sheet?.cssRules;
      for (let i = 0; i < (list?.length || 0); i++) {
        const style = list[i].style;
        if (style && !k.rules.has(style)) {
          k.rules.set(style, style.cssText);
        }
      }
    }
  },
  // nach dem Umfärben: geänderte Attribute aus den Meldungen eines MutationObserver;
  // je Element und Attribut gilt der erste alte Wert, auch über mehrere Aufrufe
  // (die Umfärbung läuft beim Wechsel zweimal, die zweite fände sonst schon
  // umgefärbte Werte vor)
  keepRecords(k, records) {
    for (const m of records) {
      if (m.type && m.type != "attributes") {
        continue;
      }
      const a = k.attrs.get(m.target) || new Map();
      if (!a.has(m.attributeName)) {
        a.set(m.attributeName, m.oldValue);
      }
      k.attrs.set(m.target, a);
    }
  },
  // zurückgeben: Regeln ganz; Attribute wie vorher; im style nur die Farben,
  // alles andere bleibt, wie es jetzt ist (halo setzt dort zoom für breite Mails
  // und display am eingeklappten Zitat). Nicht mehr eingehängte Elemente
  // überspringen
  restore(k, doc) {
    for (const [style, text] of k.rules) {
      try {
        style.cssText = text;
      } catch {} // gewollt: Stilblatt schon entfernt
    }
    let tmp = null;
    for (const [el, attrs] of k.attrs) {
      if (!el.isConnected) {
        continue;
      }
      for (const [name, old] of attrs) {
        if (name != "style") {
          if (old == null) {
            el.removeAttribute(name);
          } else {
            el.setAttribute(name, old);
          }
          continue;
        }
        if (!old) {
          continue;
        }
        tmp ??= doc.createElement("span");
        tmp.setAttribute("style", old);
        const s = tmp.style;
        for (let i = 0; i < s.length; i++) {
          const prop = s.item(i);
          if (DarkSwitch.COLOR.test(prop)) {
            el.style.setProperty(prop, s.getPropertyValue(prop), s.getPropertyPriority(prop));
          }
        }
      }
    }
  },
};

// mw = Fenster einer Mailansicht (about:message: Vorschau, Tab, eigenes Fenster,
// Karte einer Unterhaltung); jede hat ihre eigene Umfärbung (DarkReader je
// Fenster), darum je Fenster einhängen. Ältere Thunderbird-Fassungen ohne diese
// Namen bleiben wie bisher (Neuladen)
function hookDarkSwitch(mw, restorers) {
  if (!mw || mw.__mcDarkSwitch || typeof mw.adaptMessageForDarkMode != "function" ||
      typeof mw.preferenceObserver?.observe != "function" || typeof mw.getMessagePaneBrowser != "function" ||
      !mw.document?.getElementById("darkReaderToggle")) {
    return;
  }
  const PREF = "mail.dark-reader.enabled";
  const origAdapt = mw.adaptMessageForDarkMode, observer = mw.preferenceObserver, origObserve = observer.observe;
  const kept = new WeakMap();
  const doc = mw.document;
  const darkQuery = mw.matchMedia("(prefers-color-scheme: dark)");
  // „Show with Light Background“ gilt für die angezeigte Mail
  const light = () => !!mw.__mcLight && mw.__mcLight == mw.gMessageURI;
  const enabled = () => Services.prefs.getBoolPref(PREF, true);
  // weiße Fläche unter dem Mailkopf (userChrome.css, data-mc-light)
  const syncLight = () => {
    doc.getElementById("messagepanebox")?.toggleAttribute("data-mc-light", darkQuery.matches && (!enabled() || light()));
  };
  const adapt = browser => {
    const mdoc = browser?.contentDocument;
    if (!mdoc?.documentElement || light()) {
      return;
    }
    const k = kept.get(mdoc) || DarkSwitch.fresh();
    DarkSwitch.keepRules(k, mdoc);
    const mo = new mw.MutationObserver(() => {});
    mo.observe(mdoc, { subtree: true, attributes: true, attributeOldValue: true });
    try {
      origAdapt(browser);
    } finally {
      DarkSwitch.keepRecords(k, mo.takeRecords());
      mo.disconnect();
      kept.set(mdoc, k);
    }
  };
  const restore = mdoc => {
    const k = mdoc && kept.get(mdoc);
    if (k) {
      kept.delete(mdoc);
      DarkSwitch.restore(k, mdoc);
    }
  };
  // lädt Thunderbird beim Wechsel neu? Nur dann, wenn halo nichts gemerkt hat
  // (Erweiterung bei offener Mail installiert oder aktualisiert)
  const needsReload = on => darkQuery.matches && !!mw.gMessageURI && !light() && !on &&
    !kept.has(mw.getMessagePaneBrowser()?.contentDocument);
  Object.defineProperty(mw, "adaptMessageForDarkMode", { configurable: true, writable: true, value: adapt });
  observer.observe = function (subject, topic, data) {
    if (data != PREF) {
      return origObserve.call(this, subject, topic, data);
    }
    const on = enabled();
    const toggle = doc.getElementById("disableDarkReader");
    if (toggle) {
      toggle.checked = !on;
    }
    if (needsReload(on)) {
      syncLight();
      return origObserve.call(this, subject, topic, data);
    }
    // helles Fenster, keine Mail, helle Einzelmail: nichts neu laden
    let fehler = false;
    try {
      if (darkQuery.matches && mw.gMessageURI && !light()) {
        const browser = mw.getMessagePaneBrowser();
        if (on) {
          // sofort und noch einmal vor dem nächsten Bild: die Umfärbung liest die
          // Einstellung über einen Zwischenspeicher, der erst mit seinem eigenen
          // Beobachter verfällt (Reihenfolge der Beobachter liegt im Programmkern)
          adapt(browser);
          mw.requestAnimationFrame(() => {
            try {
              adapt(browser);
            } catch (e) {
              log("dark switch error", e);
            }
          });
        } else {
          restore(browser?.contentDocument);
        }
      }
    } catch (e) {
      log("dark switch error", e);
      fehler = !on;
    } finally {
      syncLight();
    }
    // Fehler beim Zurückgeben (Wechsel auf hell): Thunderbirds eigener Weg
    return fehler ? origObserve.call(this, subject, topic, data) : undefined;
  };
  // Klick auf den Schalter: Thunderbird merkt sich dabei die Scrollstelle und
  // springt beim nächsten Laden dorthin; ohne Neuladen begänne sonst die nächste
  // geöffnete Mail mitten im Text. Darum den Klick selbst ausführen (ohne die
  // Scrollstelle), wenn nicht neu geladen wird; sonst Thunderbirds Weg. Der Klick
  // auf die Beschriftung löst einen zweiten auf dem Häkchen aus, nur der zählt
  const box = doc.getElementById("darkReaderToggle");
  const onClick = event => {
    const toggle = event.target;
    if (toggle?.id != "disableDarkReader" || needsReload(!toggle.checked)) {
      return;
    }
    event.stopPropagation();
    Services.prefs.setBoolPref(PREF, !toggle.checked);
    doc.l10n?.setAttributes(toggle, toggle.checked ? "dark-message-mode-toggle-disabled" : "dark-message-mode-toggle-enabled");
    mw.getMessagePaneBrowser()?.focus();
  };
  box?.addEventListener("click", onClick, true);
  mw.addEventListener("MsgLoaded", syncLight);
  darkQuery.addEventListener("change", syncLight);
  mw.__mcDarkSwitch = { adapt, restore, kept, syncLight };
  syncLight();
  restorers.push(() => {
    try {
      Object.defineProperty(mw, "adaptMessageForDarkMode", { configurable: true, writable: true, value: origAdapt });
      observer.observe = origObserve;
      box?.removeEventListener("click", onClick, true);
      mw.removeEventListener("MsgLoaded", syncLight);
      darkQuery.removeEventListener("change", syncLight);
      doc.getElementById("messagepanebox")?.removeAttribute("data-mc-light");
      delete mw.__mcDarkSwitch;
    } catch {} // gewollt: Fenster schon geschlossen, Rückbau nicht mehr nötig
  });
}

// Empfänger-Vorschläge (Verfassen, Einladungen, Listen-Dialoge): jede Zeile
// „Name — Adresse“ statt „Name <adresse>“, die Adresse grau (Stilblatt,
// --mt-ac-secondary); ohne Namen nur die Adresse; Verteilerlisten nur mit
// Namen und Gruppen-Symbol (mc-ac-list). Ins Feld eingefügt wird weiter der
// Wert der Zeile („Name <adresse>“), wir ändern nur die Anzeige. Thunderbird
// schreibt Name und Beschreibung der Zeile bei jeder neuen Eingabe neu
// (_appendAutocompleteResults, auch in Teilen nacheinander) – darum diese
// Methode der Liste umhüllen. Die Zeile legt Name und Beschreibung im
// Schattenbaum untereinander; ein eigenes Stilblatt dort stellt sie
// nebeneinander. Ältere Zeilen ohne autocomplete-row-item bleiben, wie sie sind.
const ADDRESS_SUGGEST_SHADOW_CSS = `
.labels-container { flex: 1 1 auto; flex-direction: row; align-items: baseline; min-width: 0; overflow: hidden; }
.labels-container > .label { flex: 0 1 auto; min-width: 0; }
.labels-container > .description { flex: 0 1000 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; color: var(--mt-ac-secondary, GrayText); }
.labels-container > .description::before { content: " \\2014  "; white-space: pre; }
`;

function hookAddressSuggest(win, cleanups) {
  const doc = win.document;
  if (doc.__mcAddressSuggest) {
    return;
  }
  doc.__mcAddressSuggest = true;
  let sheet = null;
  const adopt = row => {
    const root = row.shadowRoot;
    if (!root) {
      win.customElements.whenDefined("autocomplete-row-item").then(() => row.shadowRoot && adopt(row), () => {});
      return;
    }
    if (!sheet) {
      sheet = new win.CSSStyleSheet();
      sheet.replaceSync(ADDRESS_SUGGEST_SHADOW_CSS);
    }
    if (!root.adoptedStyleSheets.includes(sheet)) {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    }
  };
  const listNames = () => {
    const names = new Set();
    for (const dir of MailServices.ab.directories) {
      for (const list of dir.childNodes || []) {
        names.add(list.dirName);
      }
    }
    return names;
  };
  const format = popup => {
    const controller = popup.mInput?.controller;
    const items = popup.richlistbox?.children;
    if (!controller || !items) {
      return;
    }
    let lists = null;
    const count = Math.min(controller.matchCount, items.length);
    for (let i = 0; i < count; i++) {
      const item = items[i];
      const row = item.querySelector(":scope > autocomplete-row-item");
      if (!row || !/-abook$/.test(item.getAttribute("originaltype") || "")) {
        item.removeAttribute("mc-ac-list");
        continue;
      }
      const value = controller.getValueAt(i) || "";
      const label = controller.getLabelAt(i) || value;
      // Adressbuchname hinter dem Wert (mail.autoComplete.commentColumn) bleibt
      const extra = label.startsWith(value) ? label.slice(value.length) : "";
      const m = value.match(/^\s*(.*?)\s*<([^<>]*)>\s*$/);
      const name = (m ? m[1] : "").replace(/^"(.*)"$/, "$1").replace(/\\(["\\])/g, "$1");
      const address = m ? m[2] : value;
      lists ??= listNames();
      const isList = !address.includes("@") || (name && lists.has(name) && address == name);
      item.toggleAttribute("mc-ac-list", isList);
      if (isList) {
        row.label = name || address;
        row.description = extra.replace(/^\s*\u2014\s*/, "") || null;
      } else {
        row.label = (name || address) + (name ? "" : extra);
        row.description = name ? address + extra : null;
      }
      adopt(row);
    }
  };
  const onShowing = event => {
    const popup = event.target;
    if (popup.localName != "panel" || popup.getAttribute("type") != "autocomplete-richlistbox"
        || popup.id == "PopupGlodaAutocomplete" || typeof popup._appendAutocompleteResults != "function") {
      return;
    }
    if (!popup.__mcAddressSuggest) {
      const original = popup._appendAutocompleteResults;
      popup._appendAutocompleteResults = function (...args) {
        const result = original.apply(this, args);
        try {
          format(this);
        } catch (e) {
          log("address suggest error", e);
        }
        return result;
      };
      popup.__mcAddressSuggest = () => {
        popup._appendAutocompleteResults = original;
        delete popup.__mcAddressSuggest;
      };
    }
    // die erste Füllung lief schon vor dem Öffnen
    try {
      format(popup);
    } catch (e) {
      log("address suggest error", e);
    }
  };
  doc.addEventListener("popupshowing", onShowing, true);
  cleanups.add(() => {
    doc.removeEventListener("popupshowing", onShowing, true);
    for (const popup of doc.querySelectorAll('panel[type="autocomplete-richlistbox"]')) {
      popup.__mcAddressSuggest?.();
      for (const item of popup.richlistbox?.children || []) {
        item.removeAttribute("mc-ac-list");
        const root = item.querySelector(":scope > autocomplete-row-item")?.shadowRoot;
        if (root && sheet) {
          root.adoptedStyleSheets = root.adoptedStyleSheets.filter(s => s != sheet);
        }
      }
    }
    delete doc.__mcAddressSuggest;
  });
}

// Doppelte Empfänger-Vorschläge: Thunderbird fasst nur Karten mit gleichem
// „Name <adresse>“ zusammen. Liegt dieselbe Adresse auf einer Karte mit
// Namen und einer ohne (etwa im persönlichen Adressbuch und in „Gesammelte
// Adressen“), erscheint sie zweimal. Die Zeile ohne Namen fällt dann weg;
// Karten mit verschiedenen Namen bleiben beide. Rückgabe: Aufräumen.
function patchAddressDuplicates() {
  let proto;
  try {
    proto = ChromeUtils.importESModule("resource:///modules/AbAutoCompleteSearch.sys.mjs").AbAutoCompleteSearch?.prototype;
  } catch (e) {
    log("address duplicates: module", e);
  }
  const original = proto?._addToResult;
  if (typeof original != "function" || original.__mcOriginal) {
    return () => {};
  }
  const named = card => !!(card?.displayName || "").trim();
  const patched = function (commentColumn, directory, card, emailToUse, isPrimaryEmail, result) {
    try {
      const collected = result?._collectedValues;
      if (collected && card && !card.isMailList && emailToUse) {
        const key = emailToUse.toLowerCase();
        for (const [k, entry] of collected) {
          if (entry.card?.isMailList || (entry.emailToUse || "").toLowerCase() != key) {
            continue;
          }
          if (!named(card) && named(entry.card)) {
            return undefined;
          }
          if (named(card) && !named(entry.card)) {
            collected.delete(k);
          }
        }
      }
    } catch (e) {
      log("address duplicates", e);
    }
    return original.apply(this, arguments);
  };
  patched.__mcOriginal = original;
  proto._addToResult = patched;
  return () => {
    if (proto._addToResult == patched) {
      proto._addToResult = original;
    }
  };
}

function hookComposeApple(win, cleanups) {
  const doc = win.document;
  const bar = doc.getElementById("composeToolbar2");
  if (!bar || bar.__mcApple) {
    return;
  }
  bar.__mcApple = true;
  const root = doc.documentElement;
  // „Aa“: Formatleiste ein/aus
  const toggle = doc.createXULElement("toolbarbutton");
  toggle.id = "mcFormatToggle";
  toggle.className = "toolbarbutton-1";
  toggle.setAttribute("label", "Aa");
  toggle.setAttribute("tooltiptext", tr("Show Format Bar"));
  const apply = () => {
    const shown = Services.prefs.getBoolPref(COMPOSE_FORMAT_PREF, false);
    root.toggleAttribute("mc-format-hidden", !shown);
    toggle.toggleAttribute("checked", shown);
    toggle.setAttribute("tooltiptext", tr(shown ? "Hide Format Bar" : "Show Format Bar"));
  };
  toggle.addEventListener("command", () => {
    Services.prefs.setBoolPref(COMPOSE_FORMAT_PREF, !Services.prefs.getBoolPref(COMPOSE_FORMAT_PREF, false));
  });
  const send = doc.getElementById("button-send");
  (send?.nextElementSibling ? bar.insertBefore(toggle, send.nextElementSibling) : bar.append(toggle));
  const prefObs = () => apply();
  Services.prefs.addObserver(COMPOSE_FORMAT_PREF, prefObs);
  apply();
  // Tab im Betreff: gleich in den Mailtext wie Apple Mail (Thunderbird geht
  // der Reihe nach über den Trenner der Kopfzeilen und die Formatleiste)
  const subject = doc.getElementById("msgSubject");
  const onSubjectTab = event => {
    if (event.key != "Tab" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey ||
      typeof win.focusMsgBody != "function") {
      return;
    }
    event.preventDefault();
    win.focusMsgBody();
  };
  subject?.addEventListener("keydown", onSubjectTab);
  // Anhänge als Kacheln: Dateisymbol in 32 px statt 16 (scharf statt vergrößert)
  const bucket = doc.getElementById("attachmentBucket");
  const bigIcons = () => {
    for (const img of bucket?.querySelectorAll(".attachmentItem > img.attachmentcell-icon[srcset*='size=16']") || []) {
      img.setAttribute("srcset", img.getAttribute("srcset").replace(/size=16/g, "size=32"));
    }
  };
  // Name und Endung in einen Block (Name bis zwei Zeilen) und die Größe nur im Tooltip „Name (Größe)“, wie die
  // Anhang-Kachel der Leseansicht (E16)
  const names = attNameFitter(win);
  const tiles = () => {
    for (const item of bucket?.querySelectorAll(":scope > .attachmentItem") || []) {
      const name = item.querySelector(":scope > .attachmentcell-name");
      const ext = item.querySelector(":scope > .attachmentcell-extension");
      if (name && !name.parentElement.classList.contains("mc-att-title")) {
        const title = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
        title.className = "mc-att-title";
        item.insertBefore(title, name);
        title.append(...[name, ext].filter(Boolean));
      }
      const full = item.getAttribute("name") || item.attachment?.name || name?.textContent || "";
      const size = item.querySelector(":scope > .attachmentcell-size")?.textContent.trim();
      const tip = size ? `${full} (${size})` : full;
      if (full && item.getAttribute("tooltiptext") != tip) {
        item.setAttribute("tooltiptext", tip);
      }
      names.fit(item.querySelector(":scope > .mc-att-title"));
    }
  };
  const tileObserver = bucket ? new win.MutationObserver(tiles) : null;
  tileObserver?.observe(bucket, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["name", "tooltiptext"] });
  tiles();
  const iconObserver = bucket ? new win.MutationObserver(bigIcons) : null;
  iconObserver?.observe(bucket, { childList: true, subtree: true, attributes: true, attributeFilter: ["srcset"] });
  bigIcons();
  // Mailtext fertig (Antworten/Weiterleiten): Weiterleitungskopf umbauen
  let listener = null;
  const register = () => {
    if (listener || !win.gMsgCompose) {
      return;
    }
    listener = {
      NotifyComposeFieldsReady() {},
      ComposeProcessDone() {},
      SaveInFolderDone() {},
      NotifyComposeBodyReady() {
        win.setTimeout(() => appleForwardHeader(win), 0);
      },
      QueryInterface: ChromeUtils.generateQI(["nsIMsgComposeStateListener"]),
    };
    win.gMsgCompose.RegisterStateListener(listener);
  };
  // der Mailtext kommt oft schon, bevor das Fenster hier eingerichtet ist –
  // darum zusätzlich einige Sekunden lang nachsehen
  let tries = 0;
  const poll = win.setInterval(() => {
    if (win.closed || ++tries > 40 || appleForwardHeader(win) !== false) {
      win.clearInterval(poll);
    }
  }, 250);
  win.addEventListener("compose-window-init", register, { once: true });
  register();
  cleanups?.add(() => {
    iconObserver?.disconnect();
    tileObserver?.disconnect();
    names.stop();
    subject?.removeEventListener("keydown", onSubjectTab);
    Services.prefs.removeObserver(COMPOSE_FORMAT_PREF, prefObs);
    toggle.remove();
    root.removeAttribute("mc-format-hidden");
    try {
      if (listener) {
        win.gMsgCompose?.UnregisterStateListener(listener);
      }
    } catch {} // gewollt: Verfassen-Fenster schon geschlossen
    delete bar.__mcApple;
  });
}

// Verfassen-Fenster unter Windows und Linux (Fassung 3, Notiz des designers 17.12.2026, Freigabe Maintainer „gut
// fassung 5 passt“; Wortlaut: „Und was ist mit dem Menü oberhalb mit File, Edit, View? Sollten wir das auch per se
// ausblenden und und via gedrückter ALT-taste oder zusätzlichem button einblenden lassen?“): die Menüleiste ist
// anfangs aus; ≡ ganz links in der Kapselzeile blendet sie dauerhaft ein und aus, Alt vorübergehend (Thunderbirds
// AutoHideMenubar, wie im Hauptfenster). Bauart und Wirkung wie ≡ im Hauptfenster (hookMenuToggle): eingeschaltet
// steht das Symbol in der Systemfarbe; der Zustand gilt für alle Verfassen-Fenster und bleibt über den Neustart
// (eigene Einstellung, Thunderbirds xulStore kennt für diese Leiste kein „autohide“). Lage: userChrome.css
// „≡ im Verfassen-Fenster“. macOS: native Menüleiste, kein Knopf
const COMPOSE_MENUBAR_PREF = "extensions.mailcards.composeMenubar";

function hookComposeMenuToggle(win, cleanups) {
  const doc = win.document;
  const bar = doc.getElementById("compose-toolbar-menubar2");
  const tb = doc.getElementById("composeToolbar2");
  if (MENUBAR_MAC || !bar || !tb || bar.__mcMenuToggle) {
    return;
  }
  bar.__mcMenuToggle = true;
  const had = bar.getAttribute("autohide");
  const btn = doc.createXULElement("toolbarbutton");
  btn.id = "mcComposeMenu";
  btn.className = "toolbarbutton-1";
  btn.setAttribute("label", tr("Show Menu Bar"));
  btn.setAttribute("removable", "false");
  const sync = () => {
    // AutoHideMenubar (messenger-customization.js) passt „inactive“ und seine Ereignisse an; vor dessen init direkt
    if (win.AutoHideMenubar?._updateState) {
      win.AutoHideMenubar._updateState();
    } else if (bar.hasAttribute("autohide")) {
      bar.setAttribute("inactive", "true");
    } else {
      bar.removeAttribute("inactive");
    }
  };
  const update = () => {
    const on = !bar.hasAttribute("autohide");
    btn.setAttribute("tooltiptext", tr(on ? "Hide Menu Bar" : "Show Menu Bar"));
    btn.setAttribute("aria-pressed", String(on));
    btn.toggleAttribute("mc-on", on);
  };
  const apply = () => {
    const on = Services.prefs.getBoolPref(COMPOSE_MENUBAR_PREF, false);
    if (on == !bar.hasAttribute("autohide")) {
      update();
      return;
    }
    if (on) {
      bar.removeAttribute("autohide");
    } else {
      bar.setAttribute("autohide", "true");
    }
    sync();
    update();
  };
  btn.addEventListener("command", () => {
    Services.prefs.setBoolPref(COMPOSE_MENUBAR_PREF, bar.hasAttribute("autohide"));
  });
  // auch Thunderbirds „Menu Bar“ im Kontextmenü der Symbolleiste schaltet über autohide: Zustand übernehmen
  const observer = new win.MutationObserver(() => {
    const on = !bar.hasAttribute("autohide");
    if (on != Services.prefs.getBoolPref(COMPOSE_MENUBAR_PREF, false)) {
      Services.prefs.setBoolPref(COMPOSE_MENUBAR_PREF, on);
    }
    update();
  });
  // (gilt für alle offenen Verfassen-Fenster)
  const prefObs = () => apply();
  Services.prefs.addObserver(COMPOSE_MENUBAR_PREF, prefObs);
  tb.prepend(btn);
  apply();
  observer.observe(bar, { attributes: true, attributeFilter: ["autohide"] });
  cleanups?.add(() => {
    observer.disconnect();
    Services.prefs.removeObserver(COMPOSE_MENUBAR_PREF, prefObs);
    btn.remove();
    if (had == null) {
      bar.removeAttribute("autohide");
    } else {
      bar.setAttribute("autohide", had);
    }
    try {
      sync();
    } catch {} // gewollt: Verfassen-Fenster schon geschlossen
    delete bar.__mcMenuToggle;
  });
}

// Verfassen-Fenster unter Windows ohne Systemtitelleiste (Fassung 3, Notiz des designers 17.12.2026, Freigabe
// Maintainer „gut fassung 5 passt“; Wortlaut: „warum hat das fenster einen namen? ("Write: Re: Anfrage.....") - sollten
// wir das weglassen?“): Thunderbird zeichnet hier, anders als im Hauptfenster, die Titelleiste des Systems mit
// „Write: …“. customtitlebar nimmt sie weg (der Name bleibt für Taskleiste und Alt+Tab); die Kapselzeile wird die
// oberste Zeile und Ziehfläche, die Fensterknöpfe (minimieren, maximieren bzw. wiederherstellen, schließen) setzt halo
// selbst rechts hinein, Senden rückt davor (Lage und Zeichnung: spaces.css „Fensterknöpfe im Verfassen-Fenster“).
// Schließen geht über cmd_close wie das Kreuz des Systems (fragt bei Änderungen nach dem Speichern). Linux bleibt bei
// der Titelleiste des Fenstermanagers, macOS hat seine Ampel
function hookComposeTitlebar(win, cleanups) {
  const doc = win.document;
  const root = doc.documentElement;
  const tb = doc.getElementById("composeToolbar2");
  if (Services.appinfo.OS != "WINNT" || !tb || root.hasAttribute("mc-compose-titlebar")) {
    return;
  }
  const hadCustom = root.getAttribute("customtitlebar");
  root.setAttribute("customtitlebar", "true");
  root.setAttribute("mc-compose-titlebar", "");
  const box = doc.createXULElement("hbox");
  box.id = "mcComposeWinButtons";
  const knopf = (cls, label, fn) => {
    const b = doc.createXULElement("toolbarbutton");
    b.className = `mc-win-btn ${cls}`;
    b.setAttribute("tooltiptext", tr(label));
    b.setAttribute("aria-label", tr(label));
    b.setAttribute("removable", "false");
    b.addEventListener("command", fn);
    box.append(b);
  };
  knopf("mc-win-min", "Minimize", () => win.minimize());
  knopf("mc-win-max", "Maximize", () => win.maximize());
  knopf("mc-win-restore", "Restore Down", () => win.restore());
  knopf("mc-win-close", "Close", () => {
    if (typeof win.goDoCommand == "function") {
      win.goDoCommand("cmd_close");
    } else {
      win.close();
    }
  });
  tb.append(box);
  cleanups?.add(() => {
    box.remove();
    if (hadCustom == null) {
      root.removeAttribute("customtitlebar");
    } else {
      root.setAttribute("customtitlebar", hadCustom);
    }
    root.removeAttribute("mc-compose-titlebar");
  });
}

// Häkchen eines ausgeblendeten Knopfs für seinen Eintrag im Menü »: Thunderbird setzt „checked“ teils ohne Wert
// (toggleAttribute, z. B. „Encrypt“), also zählt das Attribut selbst, nur „false“ nicht; „Aa“ zeigt keins
function composeEntryChecked(el) {
  return el.id != "mcFormatToggle" && el.hasAttribute("checked") && el.getAttribute("checked") != "false";
}

// Schmales Verfassen-Fenster: Wie in den Symbolleisten der Spaces (G10) wird nichts abgeschnitten oder umbrochen.
// Kapseln werden von hinten ganz ausgeblendet, ebenso die Elemente der Formatleiste (sie bleibt einzeilig); » zeigt die
// ausgeblendeten Funktionen als Menü. Passt keine Kapsel mehr, rücken Senden und » direkt neben die Ampel (bzw. ≡),
// Attribut „mc-narrow“. Die Mindestbreite des Fensters steht in spaces.css. Gemessen wird nach der Umschaltung auf
// „nur Symbole“ (watchComposeToolbar)
function composeOverflow(win, tb) {
  const doc = win.document;
  const root = doc.documentElement;
  const SQ = "mc-squeezed";
  const fmt = doc.getElementById("FormatToolbar");
  const more = doc.createXULElement("toolbarbutton");
  more.id = "mcComposeOverflow";
  more.className = "toolbarbutton-1";
  more.setAttribute("tooltiptext", tr("More"));
  more.setAttribute("aria-label", tr("More"));
  more.setAttribute("aria-haspopup", "menu");
  more.setAttribute("removable", "false");
  more.hidden = true;
  tb.append(more);
  const rendered = el => !el.hidden && el.getAttribute("collapsed") != "true" && win.getComputedStyle(el).display != "none";
  const caps = () => [...tb.querySelectorAll(":scope > :is(toolbarbutton, toolbaritem)")].filter(b =>
    b != more && !["button-send", "mcSendLater", "mcComposeMenu"].includes(b.id) && !b.hidden && b.getAttribute("collapsed") != "true");
  const unsqueeze = el => el?.querySelectorAll(`:scope > [${SQ}]`).forEach(x => x.removeAttribute(SQ));
  // Kapseln und » liegen mittig zwischen den frei gehaltenen Rändern (Ampel links, Senden rechts)
  const capsFit = () => {
    const cs = win.getComputedStyle(tb);
    const box = tb.getBoundingClientRect();
    const rects = [...caps(), more].map(b => b.getBoundingClientRect()).filter(r => r.width);
    return rects.every(r => r.left >= box.left + parseFloat(cs.paddingLeft) - 0.5 && r.right <= box.right - parseFloat(cs.paddingRight) + 0.5);
  };
  const squeezeFormat = () => {
    if (!fmt?.clientWidth) {
      return;
    }
    const end = () => fmt.getBoundingClientRect().right - parseFloat(win.getComputedStyle(fmt).paddingRight) + 0.5;
    const items = [...fmt.children].filter(rendered);
    for (let i = items.length - 1; i >= 0 && items.some(el => !el.hasAttribute(SQ) && el.getBoundingClientRect().right > end()); i--) {
      items[i].setAttribute(SQ, "true");
    }
  };
  let busy = false;
  const update = () => {
    if (busy || win.closed || !tb.isConnected) {
      return;
    }
    busy = true;
    try {
      unsqueeze(tb);
      unsqueeze(fmt);
      tb.removeAttribute("mc-narrow");
      squeezeFormat();
      more.hidden = !fmt?.querySelector(`:scope > [${SQ}]`);
      const list = caps();
      for (let i = list.length - 1; i >= 0 && !capsFit(); i--) {
        list[i].setAttribute(SQ, "true");
        more.hidden = false;
      }
      if (list.length && list.every(b => b.hasAttribute(SQ))) {
        tb.setAttribute("mc-narrow", "true");
      }
    } finally {
      busy = false;
    }
  };
  // Menüeintrag zu einem ausgeblendeten Knopf, Auswahlfeld oder Farbfeld; Knöpfe mit eigenem Menü und
  // Auswahlfelder als Untermenü (der Befehl läuft über den Eintrag des Originals)
  const entry = el => {
    // („Aa“ heißt im Menü wie sein Tooltip, „Show/Hide Format Bar“)
    const named = el.localName != "menulist" && el.id != "mcFormatToggle" && el.getAttribute("label");
    const label = named || el.getAttribute("tooltiptext") || el.id;
    // (Auswahlfeld, auch wenn es in einem toolbaritem liegt wie die Priorität; die Verschlüsselung hat nur ein Aufklappmenü)
    const list = el.localName == "menulist" ? el : el.localName == "toolbaritem" ? el.querySelector(":scope > menulist") : null;
    const popup = el.querySelector(":scope > menupopup") || list?.querySelector(":scope > menupopup");
    const pureMenu = popup && (list || el.id == "button-encryption-options" || el.getAttribute("type") == "menu" && el.getAttribute("is") != "toolbarbutton-menu-button");
    const item = doc.createXULElement(pureMenu ? "menu" : "menuitem");
    item.setAttribute("label", label);
    item.setAttribute("mc-item", el.id);
    if (el.disabled || el.hasAttribute("disabled")) {
      item.setAttribute("disabled", "true");
    }
    if (composeEntryChecked(el)) {
      item.setAttribute("type", "checkbox");
      item.setAttribute("checked", "true");
    }
    if (pureMenu) {
      const sub = doc.createXULElement("menupopup");
      // Häkchen, Sperren und Sichtbarkeit der Verschlüsselung setzt Thunderbird erst beim Öffnen seines Menüs
      // (onpopupshowing); das Original öffnet hier nie, also vorher selbst – sonst schaltet ein Klick unbemerkt aus
      if (el.id == "button-encryption-options") {
        try {
          win.setSecuritySettings?.("_Toolbar");
        } catch (e) {
          log("Verfassen »: setSecuritySettings", e);
        }
      }
      for (const child of popup.children) {
        if (child.localName == "menuseparator" && !child.hidden) {
          sub.append(doc.createXULElement("menuseparator"));
        } else if (child.localName == "menuitem" && !child.hidden) {
          const copy = doc.createXULElement("menuitem");
          copy.setAttribute("label", child.getAttribute("label"));
          if (child.id) {
            copy.setAttribute("mc-item", child.id);
          }
          // (Thunderbird setzt „disabled“ und „checked“ teils ohne Wert, toggleAttribute)
          if (child.disabled || child.hasAttribute("disabled")) {
            copy.setAttribute("disabled", "true");
          }
          const type = list ? "radio" : child.getAttribute("type");
          if (type == "radio" || type == "checkbox") {
            copy.setAttribute("type", type);
            if (list ? list.selectedItem == child : child.hasAttribute("checked") && child.getAttribute("checked") != "false") {
              copy.setAttribute("checked", "true");
            }
          }
          copy.addEventListener("command", () => {
            if (list) {
              list.selectedItem = child;
              list.doCommand();
            } else {
              child.doCommand();
            }
          });
          sub.append(copy);
        }
      }
      item.append(sub);
    } else {
      // (ausgeblendete Knöpfe haben keinen Rahmen: doCommand statt click; die Farbfelder hören nur auf click)
      item.addEventListener("command", () => (el.classList.contains("color-button") ? el.click() : el.doCommand()));
    }
    return item;
  };
  more.addEventListener("command", event => {
    // (Befehle der Menüeinträge nicht als Klick auf » werten)
    if (event.target != more) {
      return;
    }
    doc.getElementById("mcComposeOverflowMenu")?.remove();
    const menu = doc.createXULElement("menupopup");
    menu.id = "mcComposeOverflowMenu";
    menu.append(...caps().filter(x => x.hasAttribute(SQ)).map(entry));
    const format = [...(fmt?.querySelectorAll(`:scope > [${SQ}]`) || [])].flatMap(el =>
      el.localName == "toolbaritem" ? [...el.querySelectorAll(".color-button, toolbarbutton")] : [el]).filter(el => !["toolbarseparator", "spacer"].includes(el.localName));
    if (format.length) {
      if (menu.children.length) {
        menu.append(doc.createXULElement("menuseparator"));
      }
      menu.append(...format.map(entry));
    }
    (doc.querySelector("popupset") || root).append(menu);
    more.setAttribute("open", "true");
    menu.addEventListener("popuphidden", event => {
      if (event.target == menu) {
        more.removeAttribute("open");
        menu.remove();
      }
    });
    menu.openPopup(more, "after_end", 0, 2, false, false);
  });
  // nach Thunderbirds bzw. watchComposeToolbar Umschaltung im nächsten Bild messen
  let frame = 0;
  const later = () => {
    frame ||= win.requestAnimationFrame(() => {
      frame = 0;
      update();
    });
  };
  const ro = new win.ResizeObserver(later);
  ro.observe(tb);
  if (fmt) {
    ro.observe(fmt);
  }
  const mo = new win.MutationObserver(later);
  // (ein Aufruf: ein zweites observe() auf demselben Element ersetzt die Angaben des ersten)
  mo.observe(tb, { attributes: true, attributeFilter: ["mc-icons-only"], childList: true });
  mo.observe(root, { attributes: true, attributeFilter: ["mc-format-hidden", "sizemode", "mc-compose-titlebar"] });
  later();
  return () => {
    ro.disconnect();
    mo.disconnect();
    if (frame) {
      win.cancelAnimationFrame(frame);
    }
    unsqueeze(tb);
    unsqueeze(fmt);
    tb.removeAttribute("mc-narrow");
    doc.getElementById("mcComposeOverflowMenu")?.remove();
    more.remove();
  };
}

function hookComposeOverflow(win, cleanups) {
  const tb = win.document.getElementById("composeToolbar2");
  if (!tb || win.document.getElementById("mcComposeOverflow")) {
    return;
  }
  cleanups?.add(composeOverflow(win, tb));
}

// Kopfzeilen beim Verfassen wie beim Mac (Variante B, Maintainer 21.11.2026:
// „cc und bcc … hier bitte ebenfalls die formulare von apple mail übernehmen“,
// „bei apple mail ist das bcc feld per default ausgeblendet und kann via menü
// view -> BCC Address Field eingeblendet werden“, „variante B“): Cc steht immer
// als eigene Zeile unter To; Bcc, Reply-To, Newsgroup und Followup-To schaltet
// das Menü View als Häkchen-Punkte ein und aus (statt der Knöpfe Cc, Bcc und
// „…“ rechts in der To-Zeile, die CSS ausblendet). Eine eingeschaltete Zeile
// bleibt für die nächsten Mails eingeschaltet. Zeilen mit Empfängern (Antwort,
// Entwurf, Vorlage) zeigt Thunderbird wie bisher von selbst
const COMPOSE_ROW_PREF = "extensions.mailcards.composeRow.";
const COMPOSE_ROWS = [
  ["addressRowBcc", "bcc", "Bcc Address Field"],
  ["addressRowReply", "replyTo", "Reply-To Address Field"],
  ["addressRowNewsgroups", "newsgroups", "Newsgroup Address Field"],
  ["addressRowFollowup", "followupTo", "Followup-To Address Field"],
];

function hookComposeRows(win, cleanups) {
  const doc = win.document;
  const cc = doc.getElementById("addressRowCc");
  const popup = doc.getElementById("menu_View_Popup");
  if (!cc || !popup || popup.__mcRows || typeof win.addressRowSetVisibility != "function") {
    return;
  }
  popup.__mcRows = true;
  const rows = COMPOSE_ROWS.map(([id, key, label]) => ({ row: doc.getElementById(id), pref: COMPOSE_ROW_PREF + key, label })).filter(r => r.row);
  const wanted = r => Services.prefs.getBoolPref(r.pref, false);
  // Cc und eingeschaltete Zeilen bleiben stehen, auch wenn Thunderbird sie
  // leer ausblendet (letzter Empfänger entfernt, Rücktaste im leeren Feld);
  // nur das Menü und das × blenden aus (closing). Während des Sendens sperrt
  // Thunderbird das Einblenden, dann bleibt es beim Stand
  const keep = [{ row: cc, always: true }, ...rows];
  const restore = () => {
    for (const r of keep) {
      if (r.row.classList.contains("hidden") && !r.closing && (r.always || wanted(r))) {
        win.addressRowSetVisibility(r.row, true);
      }
    }
  };
  const observer = new win.MutationObserver(restore);
  for (const r of keep) {
    observer.observe(r.row, { attributes: true, attributeFilter: ["class"] });
  }
  restore();
  const closeRow = async r => {
    r.closing = true;
    try {
      // wie Thunderbirds ×: bei eingetragenen Empfängern erst nachfragen
      await win.hideAddressRowFromWithin(r.row);
      if (r.row.classList.contains("hidden")) {
        Services.prefs.setBoolPref(r.pref, false);
      }
    } finally {
      r.closing = false;
    }
  };
  // Menü View: Thunderbirds „To Field“, „Cc Field“, „Bcc Field“ (nur Einblenden
  // und Fokus; die Tastenkürzel bleiben) weichen den Häkchen-Punkten
  const before = doc.getElementById("viewMenuBeforeAddressSidebarSeparator");
  const tbItems = ["menu_showToField", "menu_showCcField", "menu_showBccField"].map(id => doc.getElementById(id)).filter(Boolean);
  for (const item of tbItems) {
    item.hidden = true;
  }
  const items = rows.map(r => {
    const item = doc.createXULElement("menuitem");
    item.id = `mcShow-${r.row.id}`;
    item.setAttribute("type", "checkbox");
    item.setAttribute("label", tr(r.label));
    item.addEventListener("command", () => {
      if (!r.row.classList.contains("hidden")) {
        closeRow(r);
      } else {
        win.showAndFocusAddressRow(r.row.id);
        Services.prefs.setBoolPref(r.pref, !r.row.classList.contains("hidden"));
      }
    });
    popup.insertBefore(item, before);
    return { item, ...r };
  });
  const onShowing = event => {
    if (event.target != popup) {
      return;
    }
    for (const { item, row } of items) {
      // (Attribut da = Häkchen, auch bei „false“ – darum aus ganz entfernen)
      if (!row.classList.contains("hidden")) {
        item.setAttribute("checked", "true");
      } else {
        item.removeAttribute("checked");
      }
      const tbItem = doc.getElementById(row.dataset.showSelfMenuitem);
      item.disabled = !!tbItem?.hasAttribute("disabled");
    }
    const bccKey = doc.getElementById("menu_showBccField")?.getAttribute("acceltext");
    if (bccKey) {
      items[0]?.item.setAttribute("acceltext", bccKey);
    }
  };
  popup.addEventListener("popupshowing", onShowing);
  // × am Ende einer solchen Zeile: statt Thunderbirds Ausblenden dasselbe wie
  // im Menü, die Zeile bleibt auch für die nächsten Mails aus. Am Cc gibt es
  // kein × (CSS)
  const onRemove = event => {
    const r = rows.find(x => x.row.contains(event.target));
    if (r && event.target.closest?.(".remove-field-button")) {
      event.stopPropagation();
      event.preventDefault();
      closeRow(r);
    }
  };
  doc.addEventListener("click", onRemove, true);
  cleanups?.add(() => {
    observer.disconnect();
    popup.removeEventListener("popupshowing", onShowing);
    doc.removeEventListener("click", onRemove, true);
    for (const { item } of items) {
      item.remove();
    }
    for (const item of tbItems) {
      item.hidden = false;
    }
    delete popup.__mcRows;
  });
}

// Adressbuch: Regel für doppelte Kontakte (Zusammenführen in der Liste und
// Mitlöschen). Gleichnamige Kontakte sind nur dann derselbe Mensch, wenn sie
// – beide mit E-Mail – dieselbe E-Mail haben, sonst nur bei einer gemeinsamen
// Telefonnummer. Zwei verschiedene Personen gleichen Namens ohne E-Mail
// (verschiedene Nummern) galten früher als einer: die zweite war unsichtbar und
// wurde beim Löschen der ersten mitgelöscht.
// Telefonnummer zum Vergleich: nur Ziffern; ab 8 Ziffern zählen die letzten 8
// (+43 660 …, 0043 660 … und 0660 … sind gleich), kürzere nur ganz gleich
function phoneKey(text) {
  const digits = String(text || "").replace(/\D/g, "");
  return digits.length < 3 ? "" : digits.length > 8 ? digits.slice(-8) : digits;
}
// a, b: { name, email, phones } (phones: Liste von phoneKey-Werten, darf ein
// Getter sein – gelesen wird sie erst, wenn Name gleich und eine E-Mail fehlt)
function sameContact(a, b) {
  if (!a?.name || a.name != b?.name) {
    return false;
  }
  if (a.email && b.email) {
    return a.email == b.email;
  }
  const mine = new Set((a.phones || []).filter(Boolean));
  return mine.size > 0 && (b.phones || []).some(p => p && mine.has(p));
}
// Teilt Kontakte in Gruppen desselben Menschen (Liste von Index-Listen in der
// Reihenfolge der Eingabe; null-Einträge stehen allein). Zwei Durchgänge, damit
// die Sortierung nicht entscheidet: erst nach E-Mail, dann Kontakte ohne E-Mail
// über die Nummer. Passt ein Kontakt ohne E-Mail zu mehr als einer Gruppe, bleibt
// er allein; Kontakte ohne E-Mail untereinander nur, wenn er mit jedem der Gruppe
// eine Nummer teilt (keine Ketten über verschiedene Nummern)
function contactClusters(entries) {
  const clusters = [];
  const byName = new Map();
  entries.forEach((e, i) => {
    if (!e?.name) {
      clusters.push([i]);
      return;
    }
    const list = byName.get(e.name) || [];
    byName.set(e.name, list);
    list.push(i);
  });
  for (const list of byName.values()) {
    const groups = [];
    const byMail = new Map();
    const without = [];
    for (const i of list) {
      const mail = entries[i].email;
      if (!mail) {
        without.push(i);
        continue;
      }
      if (!byMail.has(mail)) {
        byMail.set(mail, []);
        groups.push(byMail.get(mail));
      }
      byMail.get(mail).push(i);
    }
    const mailGroups = [...groups];
    const loose = [];
    for (const i of without) {
      const e = entries[i];
      const hits = mailGroups.filter(g => g.some(j => sameContact(e, entries[j])));
      if (hits.length == 1) {
        hits[0].push(i);
      } else if (!hits.length) {
        const fits = loose.filter(g => g.every(j => sameContact(e, entries[j])));
        if (fits.length == 1) {
          fits[0].push(i);
        } else {
          const g = [i];
          loose.push(g);
          groups.push(g);
        }
      } else {
        groups.push([i]);
      }
    }
    clusters.push(...groups);
  }
  return clusters.map(g => g.sort((x, y) => x - y)).sort((x, y) => x[0] - y[0]);
}
// Welche Fassung eines doppelten Kontakts stehen bleibt: Einträge { writable, score };
// ein beschreibbarer hat Vorrang (nur er lässt sich bearbeiten und löschen), unter
// gleichen entscheidet die höhere Feldzahl, bei Gleichstand der erste. Gibt den Index zurück
function bestContact(items) {
  let best = 0;
  for (let i = 1; i < items.length; i++) {
    const a = items[i], b = items[best];
    if (!!a.writable != !!b.writable ? a.writable : a.score > b.score) {
      best = i;
    }
  }
  return best;
}

// Kontakte am ⊕ der Empfängerzeile (Board „Kontakte auswählen in einem
// schwebenden Fenster“, Maintainer 3.12.2026 auf die Empfehlung A: „ja“): ein
// schwebendes Fenster wie das des Mac statt der Tabelle in der Seitenleiste.
// Reine Logik für die rechte Spalte: Suche über Name und Adressen, Sortierung
// nach Namen, Gruppen nach dem Anfangsbuchstaben (Umlaute beim Grundbuchstaben,
// Ziffern und Zeichen unter „#“ am Ende), derselbe Eintrag aus zwei
// Adressbüchern nur einmal, ein namenloser Doppel weicht dem mit Namen; zwei Namen zur selben Adresse bleiben beide. Einträge:
// { name, email, emails: [], … } – email leer heißt nicht wählbar
function contactPickerGroups(entries, query = "", locale = undefined) {
  const q = String(query || "").trim().toLowerCase();
  const hit = e => !q || e.name.toLowerCase().includes(q) || (e.emails || [e.email]).some(a => a && a.toLowerCase().includes(q));
  const seen = new Set();
  let list = [];
  for (const e of entries) {
    if (!hit(e)) {
      continue;
    }
    // zwei Kontakte mit verschiedenen Namen und derselben Adresse bleiben beide stehen
    const key = e.email ? "@" + e.email.toLowerCase() + "|" + e.name.toLowerCase() : "#" + e.name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(e);
    }
  }
  // ohne eigenen Namen (nur die Adresse) weicht jedem Eintrag mit Namen und derselben Adresse
  const named = new Set(list.filter(e => e.email && e.name.toLowerCase() != e.email.toLowerCase()).map(e => e.email.toLowerCase()));
  list = list.filter(e => !e.email || e.name.toLowerCase() != e.email.toLowerCase() || !named.has(e.email.toLowerCase()));
  const letter = e => {
    const c = e.name.normalize("NFD").replace(/[̀-ͯ]/g, "").charAt(0).toUpperCase();
    return /\p{L}/u.test(c) ? c : "#";
  };
  list.sort((a, b) => {
    const la = letter(a), lb = letter(b);
    if ((la == "#") != (lb == "#")) {
      return la == "#" ? 1 : -1;
    }
    return a.name.localeCompare(b.name, locale, { sensitivity: "base" }) || (a.email || "").localeCompare(b.email || "");
  });
  const groups = [];
  for (const e of list) {
    const l = letter(e);
    if (groups.at(-1)?.letter != l) {
      groups.push({ letter: l, items: [] });
    }
    groups.at(-1).items.push(e);
  }
  return groups;
}

// Karte des Adressbuchs als Eintrag der Kontaktauswahl
function contactPickerEntry(card) {
  let emails = [];
  try {
    emails = card.emailAddresses || [];
  } catch {} // gewollt: ältere Karten ohne Liste, die Hauptadresse genügt
  const email = card.primaryEmail || emails[0] || "";
  const name = card.displayName || [card.firstName, card.lastName].filter(Boolean).join(" ").trim() || email ||
    card.getProperty?.("Company", "") || "";
  return { name, email, emails: emails.length ? emails : [email].filter(Boolean) };
}

// Text für die Empfängerzeile: „Name <Adresse>“, aber nur, wenn Thunderbird ihn beim Einsetzen und beim Senden wieder als
// genau diese eine Adresse liest. Ein Name wie „alt@firma.at, Chef“ ergab sonst zwei Empfänger, „Team: A; B“ wird beim
// Lesen zur Gruppe – dann nur die Adresse
function contactPickerAddress(e, parser) {
  if (!e.name || e.name == e.email) {
    return e.email;
  }
  const only = list => list.length == 1 && list[0].email == e.email;
  try {
    const full = parser.makeMimeAddress(e.name, e.email);
    const shown = parser.makeFromDisplayAddress(full);
    return only(shown) && only(parser.parseDecodedHeader(shown[0].toString())) ? full : e.email;
  } catch {
    return e.email; // gewollt: Name nicht lesbar, die Adresse genügt
  }
}

const CONTACT_PICKER_ROWS = ["addressRowTo", "addressRowCc", "addressRowBcc", "addressRowReply"];

// ⊕ rechts in der Empfängerzeile mit dem Cursor (nur dort, nicht beim bloßen
// Überfahren), öffnet das schwebende Fenster unter der Zeile; der Knopf
// „Contacts“ der Symbolleiste öffnet dasselbe Fenster für die Zeile mit dem
// Cursor bzw. To. Die alte Seitenleiste bleibt über View > Contacts Sidebar
// und F9 erreichbar (G2). Esc, ein zweiter Klick auf ⊕ oder den Knopf und ein
// Klick daneben schließen; ein Klick daneben löst sonst nichts aus (Senden
// sendet nicht), nur ein Klick in den Mailtext oder ein anderes Feld setzt
// dort den Cursor
function hookComposeContactPicker(win, cleanups) {
  const doc = win.document;
  const HTML = "http://www.w3.org/1999/xhtml";
  const rows = CONTACT_PICKER_ROWS.map(id => doc.getElementById(id)).filter(Boolean);
  if (!rows.length || doc.getElementById("mcContactPicker") || typeof win.addressRowAddRecipientsArray != "function") {
    return;
  }
  const el = (tag, cls, text) => {
    const e = doc.createElementNS(HTML, tag);
    if (cls) {
      e.className = cls;
    }
    if (text) {
      e.textContent = text;
    }
    return e;
  };
  // ⊕ je Zeile (nicht mit Tab erreichbar: To → Cc → Subject bleibt)
  const pluses = rows.map(row => {
    const plus = el("button", "mc-cp-plus");
    plus.type = "button";
    plus.tabIndex = -1;
    plus.title = tr("Add from Contacts");
    plus.setAttribute("aria-label", tr("Add from Contacts"));
    plus.append(el("img"));
    plus.firstChild.src = "resource://mailcards/icons/circle-add-20.svg";
    plus.firstChild.alt = "";
    const box = row.querySelector(":scope > .address-container");
    (box?.nextSibling ? row.insertBefore(plus, box.nextSibling) : row.append(plus));
    // Fokus bleibt im Feld, sonst wäre die Zeile beim Loslassen schon „ohne Cursor“
    plus.addEventListener("mousedown", event => event.preventDefault());
    plus.addEventListener("click", () => toggle(row));
    return plus;
  });

  const panel = doc.createXULElement("panel");
  panel.id = "mcContactPicker";
  panel.setAttribute("type", "arrow");
  panel.setAttribute("consumeoutsideclicks", "false");
  panel.setAttribute("noautofocus", "true");
  const root = el("div", "mc-cp");
  const books = el("div", "mc-cp-books");
  books.setAttribute("role", "listbox");
  const main = el("div", "mc-cp-main");
  const searchBox = el("div", "mc-cp-search");
  const search = el("input");
  search.type = "search";
  search.placeholder = tr("Search");
  searchBox.append(el("span", "mc-cp-lupe"), search);
  const list = el("div", "mc-cp-list");
  list.setAttribute("role", "listbox");
  main.append(searchBox, list);
  root.append(books, main);
  panel.append(root);
  (doc.getElementById("mainPopupSet") || doc.documentElement).append(panel);

  // rolledAt: Zeitpunkt, zu dem ein Klick daneben das Fenster geschlossen hat
  // (macOS schließt es, bevor der Klick ankommt); swallowedAt: letzter
  // verschluckter Klick
  const state = { row: null, source: "all", reason: "", rolledAt: -1e9, swallowedAt: -1e9, swallow: false, items: [], sel: -1 };
  const now = () => win.performance.now();
  const justRolled = () => now() - state.rolledAt < 300;
  const locale = (() => {
    try {
      return Services.locale.appLocaleAsBCP47;
    } catch {
      return undefined; // gewollt: Sortierung der Umgebung
    }
  })();
  const directories = () => {
    try {
      return MailServices.ab.directories.filter(d => !d.isRemote);
    } catch {
      return [];
    }
  };
  const cardsOf = dir => {
    try {
      return dir.childCards.filter(c => !c.isMailList);
    } catch {
      return [];
    }
  };
  const entriesFor = key => {
    if (key == "all") {
      return directories().flatMap(cardsOf).map(contactPickerEntry);
    }
    const [kind, uri] = [key.slice(0, 1), key.slice(2)];
    const dir = MailServices.ab.getDirectory(uri);
    return dir ? (kind == "b" || kind == "l" ? cardsOf(dir) : []).map(contactPickerEntry) : [];
  };
  // Adressbuch wählen; die gewählte Zeile ist die Tab-Station der Spalte (Pfeile wechseln, Eingabetaste zurück in die Suche)
  const chooseBook = (it, toSearch) => {
    state.source = it.dataset.key;
    for (const b of books.querySelectorAll(".mc-cp-book")) {
      b.toggleAttribute("selected", b == it);
      b.setAttribute("aria-selected", String(b == it));
      b.tabIndex = b == it ? 0 : -1;
    }
    render();
    (toSearch ? search : it).focus();
  };
  const bookItem = (key, label) => {
    const it = el("div", "mc-cp-book", label);
    it.dataset.key = key;
    it.setAttribute("role", "option");
    it.toggleAttribute("selected", key == state.source);
    it.setAttribute("aria-selected", String(key == state.source));
    it.tabIndex = key == state.source ? 0 : -1;
    it.addEventListener("click", () => chooseBook(it, true));
    return it;
  };
  const fillBooks = () => {
    const out = [bookItem("all", tr("All Contacts"))];
    for (const dir of directories()) {
      out.push(el("div", "mc-cp-group", dir.dirName));
      // („All Contacts“ des Adressbuchs „Contacts“ hieße wie die oberste Zeile: dann nur sein Name)
      const all = tr("All {name}", { name: dir.dirName });
      out.push(bookItem("b:" + dir.URI, all.toLowerCase() == tr("All Contacts").toLowerCase() ? dir.dirName : all));
      let lists = [];
      try {
        lists = dir.childNodes || [];
      } catch {} // gewollt: Adressbuch ohne Listen
      for (const l of [...lists].sort((a, b) => a.dirName.localeCompare(b.dirName, locale))) {
        out.push(bookItem("l:" + l.URI, l.dirName));
      }
    }
    if (!out.some(b => b.dataset.key == state.source)) {
      state.source = "all";
      out[0].toggleAttribute("selected", true);
      out[0].setAttribute("aria-selected", "true");
      out[0].tabIndex = 0;
    }
    books.replaceChildren(...out);
  };
  const select = i => {
    state.sel = i;
    state.items.forEach((it, k) => it.toggleAttribute("selected", k == i));
    state.items[i]?.scrollIntoView({ block: "nearest" });
  };
  const render = () => {
    const groups = contactPickerGroups(entriesFor(state.source), search.value, locale);
    const out = [];
    state.items = [];
    for (const g of groups) {
      out.push(el("div", "mc-cp-letter", g.letter));
      for (const e of g.items) {
        const it = el("div", "mc-cp-name", e.name);
        it.setAttribute("role", "option");
        if (e.email) {
          it.title = e.email;
          const k = state.items.length;
          it.addEventListener("mousemove", () => state.sel != k && select(k));
          it.addEventListener("click", () => pick(e));
          it.__mcEntry = e;
          state.items.push(it);
        } else {
          it.setAttribute("aria-disabled", "true");
        }
        out.push(it);
      }
    }
    if (!groups.length) {
      out.push(el("div", "mc-cp-empty", tr(search.value.trim() ? "No Results" : "No Contacts")));
    }
    list.replaceChildren(...out);
    list.scrollTop = 0;
    state.sel = -1;
  };
  const inputOf = row => row?.querySelector("input.address-row-input");
  const close = reason => {
    if (panel.state == "open" || panel.state == "showing") {
      state.reason = reason;
      panel.hidePopup();
    }
  };
  const pick = e => {
    const row = state.row;
    // (ein Kontakt je Öffnen: der zweite Klick eines Doppelklicks setzte ihn sonst doppelt ein)
    if (!row || !e?.email || state.reason || (panel.state != "open" && panel.state != "showing")) {
      return;
    }
    const address = contactPickerAddress(e, MailServices.headerParser);
    close("pick");
    win.addressRowAddRecipientsArray(row, [address]);
  };
  const open = row => {
    const plus = row.querySelector(":scope > .mc-cp-plus");
    if (!plus || row.classList.contains("hidden")) {
      return;
    }
    state.row = row;
    state.reason = "";
    search.value = "";
    fillBooks();
    render();
    row.setAttribute("mc-cp-open", "true");
    const gap = row.getBoundingClientRect().bottom - plus.getBoundingClientRect().bottom + 6;
    panel.openPopup(plus, "after_end", 0, gap);
  };
  function toggle(row) {
    // (gleich nach dem Schließen durch denselben Klick nicht wieder öffnen)
    if (panel.state != "closed") {
      close("toggle");
    } else if (!justRolled()) {
      open(row);
    }
  }
  panel.addEventListener("popupshown", event => {
    if (event.target == panel) {
      search.focus();
    }
  });
  panel.addEventListener("popuphiding", event => {
    if (event.target == panel && !state.reason) {
      state.rolledAt = now();
    }
  });
  panel.addEventListener("popuphidden", event => {
    if (event.target != panel) {
      return;
    }
    const row = state.row;
    row?.removeAttribute("mc-cp-open");
    search.value = "";
    // Cursor zurück in die Zeile (Esc, Auswahl, zweiter Klick, Klick auf einen
    // Knopf); ein Klick in den Mailtext oder ein Feld behält seinen Cursor
    if (state.reason && state.reason != "field") {
      inputOf(row)?.focus();
    }
    state.reason = "";
  });
  const onKey = event => {
    // (Eingabemethode offen, z. B. Japanisch: Enter und Esc gehören ihr)
    if (event.isComposing) {
      return;
    }
    if (event.key == "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close("esc");
    } else if (event.target.closest?.(".mc-cp-book") && (event.key == "ArrowDown" || event.key == "ArrowUp")) {
      // Fokus in der Adressbuch-Spalte: Pfeile wechseln das Adressbuch (nicht die Trefferliste)
      event.preventDefault();
      const all = [...books.querySelectorAll(".mc-cp-book")];
      const to = all[all.indexOf(event.target.closest(".mc-cp-book")) + (event.key == "ArrowDown" ? 1 : -1)];
      if (to) {
        chooseBook(to, false);
      }
    } else if (event.target.closest?.(".mc-cp-book") && event.key == "Enter") {
      event.preventDefault();
      search.focus(); // zurück ins Suchfeld, die Treffer des Adressbuchs stehen schon da
    } else if (event.key == "ArrowDown" || event.key == "ArrowUp") {
      event.preventDefault();
      if (state.items.length) {
        const d = event.key == "ArrowDown" ? 1 : -1;
        select(state.sel < 0 ? (d > 0 ? 0 : state.items.length - 1) : Math.max(0, Math.min(state.items.length - 1, state.sel + d)));
      }
    } else if (event.key == "Enter") {
      event.preventDefault();
      const i = state.sel >= 0 ? state.sel : (search.value.trim() && state.items.length ? 0 : -1);
      if (i >= 0) {
        pick(state.items[i].__mcEntry);
      }
    }
  };
  panel.addEventListener("keydown", onKey);
  search.addEventListener("input", () => render());

  // Klick neben das Fenster: schließt es; außer in einem Textfeld löst er
  // nichts weiter aus (auch nicht der Klick, der ein schon geschlossenes
  // Fenster eben zugemacht hat)
  const textTarget = t => !!t?.closest?.("input:not([type=button], [type=checkbox], [type=radio]), textarea, #messageEditor, .address-container, #msgSubject");
  const onDown = event => {
    if (event.button != 0) {
      return;
    }
    state.swallow = false;
    const t = event.composedTarget || event.target;
    if (panel.contains(t)) {
      return;
    }
    if (panel.state != "open" && panel.state != "showing" && !justRolled()) {
      return;
    }
    const field = textTarget(t) && !t.closest?.(".mc-cp-plus");
    if (panel.state == "open" || panel.state == "showing") {
      close(field ? "field" : "outside");
    }
    if (!field) {
      event.preventDefault();
      event.stopPropagation();
      // (auch der folgende Klick auf ⊕ oder den Knopf schließt nur)
      state.swallow = true;
    }
  };
  const onUpClick = event => {
    if (!state.swallow) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.type == "click") {
      state.swallow = false;
      state.swallowedAt = now();
    }
  };
  // Knopf „Contacts“ der Symbolleiste: Fenster statt Seitenleiste
  const onCommand = event => {
    // (Befehl aus dem verschluckten Klick, z. B. Senden: nicht ausführen)
    if (state.swallow || now() - state.swallowedAt < 300) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.target?.id != "button-contacts") {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (panel.state != "closed" || justRolled()) {
      close("toggle");
      return;
    }
    const focused = doc.activeElement?.closest?.(".address-row");
    const row = rows.find(r => r == focused && !r.classList.contains("hidden")) || rows[0];
    open(row);
  };
  win.addEventListener("mousedown", onDown, true);
  win.addEventListener("mouseup", onUpClick, true);
  win.addEventListener("click", onUpClick, true);
  win.addEventListener("command", onCommand, true);
  cleanups?.add(() => {
    win.removeEventListener("mousedown", onDown, true);
    win.removeEventListener("mouseup", onUpClick, true);
    win.removeEventListener("click", onUpClick, true);
    win.removeEventListener("command", onCommand, true);
    for (const plus of pluses) {
      plus.remove();
    }
    for (const row of rows) {
      row.removeAttribute("mc-cp-open");
    }
    panel.remove();
  });
}

// Kontopunkt vor dem Absender (GitHub #74): derselbe Punkt wie in der
// Ordnerliste (8 px, Kontofarbe accountColor) vor dem gewählten Absender und
// vor jeder Adresse im Menü, bei jedem Konto, nicht nur bei einer in
// Thunderbird gesetzten Farbe. --mc-acc an Eintrag und Feld, gezeichnet von
// userChrome.css (Menü) und parts.css (Feld, ::part); Thunderbirds eigener
// 6-px-Punkt weicht ihm. „Lokale Ordner“ bleiben wie in der Ordnerliste ohne
// Punkt, halten aber den Platz frei, damit die Adressen untereinander stehen
function hookComposeIdentityDots(win, cleanups) {
  const doc = win.document;
  const list = doc.getElementById("msgIdentity");
  const popup = doc.getElementById("msgIdentityPopup");
  if (!list || !popup || list.__mcAccDots) {
    return;
  }
  list.__mcAccDots = true;
  const colorFor = key => {
    try {
      const server = MailServices.accounts.getAccount(key)?.incomingServer;
      return server && server.type != "none" ? accountColor(server.prettyName) : "";
    } catch {
      return ""; // gewollt: Konto inzwischen entfernt, Eintrag ohne Punkt
    }
  };
  const set = (el, color) => {
    if (color) {
      if (el.style.getPropertyValue("--mc-acc") != color) {
        el.style.setProperty("--mc-acc", color);
      }
    } else if (el.style.getPropertyValue("--mc-acc")) {
      el.style.removeProperty("--mc-acc");
    }
  };
  const paint = () => {
    let any = false;
    for (const item of popup.querySelectorAll(":scope > menuitem[accountkey]")) {
      const color = colorFor(item.getAttribute("accountkey"));
      set(item, color);
      any ||= !!color;
    }
    list.toggleAttribute("mc-acc-dots", any);
    set(list, colorFor(list.getAttribute("accountkey")));
  };
  // Thunderbird füllt das Menü erst nach dem Laden (und neu bei geänderter
  // Kontofarbe), die Auswahl setzt accountkey am Feld
  const mo = new win.MutationObserver(paint);
  mo.observe(popup, { childList: true });
  mo.observe(list, { attributes: true, attributeFilter: ["accountkey"] });
  paint();
  cleanups?.add(() => {
    mo.disconnect();
    for (const el of [list, ...popup.children]) {
      el.style?.removeProperty("--mc-acc");
    }
    list.removeAttribute("mc-acc-dots");
    delete list.__mcAccDots;
  });
}

// false: noch kein Weiterleitungstext da (später erneut versuchen)
const appleForwardDone = new WeakSet();

// nsIMsgCompType.ForwardInline (New 0, Reply 1, ReplyAll 2, ForwardAsAttachment 3, ForwardInline 4)
const COMPOSE_FORWARD_INLINE = 4;

function appleForwardHeader(win) {
  try {
    // Art des Fensters noch nicht gesetzt: später erneut versuchen
    if (win.gComposeType == null) {
      return false;
    }
    // nur „Weiterleiten im Text“: in Antwort, Entwurf, Vorlage und „Als neu bearbeiten“ bleibt das Zitat unverändert
    if (win.gComposeType != COMPOSE_FORWARD_INLINE) {
      return true;
    }
    const body = win.GetCurrentEditorElement?.()?.contentDocument?.body;
    const box = body?.querySelector(".moz-forward-container");
    if (!box) {
      return false;
    }
    if (box.closest?.("blockquote")) {
      return true;
    }
    if (appleForwardDone.has(box)) {
      return true;
    }
    appleForwardDone.add(box);
    const compose = win.gMsgCompose;
    const wasModified = compose?.bodyModified;
    // Zeile „-------- Forwarded Message --------“: nur die erste Textzeile vor der Kopftabelle (davor stehen
    // höchstens Zeilenumbrüche). Ein wieder geöffneter Entwurf hat sie schon ersetzt; eine spätere Zeile
    // „-----Original Message-----“ im Zitat bleibt dann unverändert
    for (const node of box.childNodes) {
      if (node.nodeType == 1 && node.localName != "br") {
        break;
      }
      if (node.nodeType != 3 || !node.data.trim()) {
        continue;
      }
      if (/^\s*-{3,}.*-{3,}\s*$/.test(node.data)) {
        node.data = tr("Begin forwarded message:");
      }
      break;
    }
    const table = box.querySelector(":scope > table.moz-email-headers-table");
    if (table) {
      const rows = [...table.querySelectorAll("tr")];
      const label = row => row.querySelector("th")?.textContent.replace(/[:\s]+$/, "").trim();
      // Datum in Ortszeit, lang wie Apple („23. October 2026 at 13:21:33 CEST“);
      // die Zeile erkennt man am Inhalt (RFC-Datum), die Beschriftung ist übersetzt
      for (const row of rows) {
        const td = row.querySelector("td");
        if (td && /\b\d{1,2} \w{3} \d{4} \d{1,2}:\d{2}(:\d{2})? [+-]\d{4}\b/.test(td.textContent)) {
          const date = new Date(td.textContent.trim());
          if (!isNaN(date)) {
            td.textContent = new Intl.DateTimeFormat(regionLocale(), { dateStyle: "long", timeStyle: "long" }).format(date);
          }
        }
      }
      // Absender zuerst wie bei Apple (From, Subject, Date, To)
      const FROM_LABELS = ["From", "Von", "De", "Da"];
      const from = rows.find(r => FROM_LABELS.includes(label(r)));
      if (from && from != rows[0]) {
        rows[0].before(from);
      }
    }
    // nur zurücksetzen, wenn vorher nichts geändert war: wer schon getippt hat,
    // muss beim Schließen weiter „Änderungen speichern?“ bekommen
    if (!wasModified) {
      if (compose) {
        compose.bodyModified = false;
      }
      win.GetCurrentEditor?.()?.resetModificationCount?.();
    }
    return true;
  } catch (e) {
    log("forward header error", String(e).slice(0, 120));
    return true;
  }
}

// Dialogfenster wie Karten: ohne sichtbare Titelleiste (Inhalt reicht bis
// oben, macOS zeichnet nur die Fensterknöpfe), der freie Streifen oben bleibt
// zum Verschieben. Nur macOS – unter Windows/Linux zeichnet das System die
// Fensterknöpfe nicht in den Inhalt.
const CARD_WINDOWS = [
  "chrome://calendar/content/calendar-event-dialog.xhtml",
  "chrome://calendar/content/calendar-summary-dialog.xhtml",
  "chrome://messenger/content/folderProps.xhtml",
  "chrome://messenger/content/FilterListDialog.xhtml",
  "chrome://messenger/content/FilterEditor.xhtml",
  // kleine Original-Fenster ohne eigenen Titel: Rückfragen (nur als eigenes
  // Fenster, die Kachel im Fenster hat ohnehin keine Titelleiste), „Ordner
  // komprimieren“, „Über“ und der Chat-Konto-Assistent
  "chrome://global/content/commonDialog.xhtml",
  "chrome://messenger/content/commonDialog.xhtml",
  "chrome://messenger/content/compactFoldersDialog.xhtml",
  "chrome://messenger/content/aboutDialog.xhtml",
  "chrome://messenger/content/chat/imAccountWizard.xhtml",
];

// OpenPGP-Schlüsselassistent im Unterdialog: nach jedem Wechsel der Seite oder Warnung (hidden/collapsed)
// den Rahmen auf 1 px stellen und Thunderbirds resizeVertically() neu messen lassen, damit das Fenster
// auch schrumpfen kann; ohne Unterdialog (Schlüssel-Manager) bleibt alles Thunderbirds sizeToContent
function keyWizardFitHeight(win) {
  const top = win.arguments?.[0]?.gSubDialog?._topDialog;
  if (!top?.resizeVertically || !top._frame) {
    return;
  }
  let busy = false;
  const fit = () => {
    if (busy || win.closed) {
      return;
    }
    busy = true;
    try {
      top._frame.style.height = "1px";
      top._overlay?.style.removeProperty("--subdialog-inner-height");
      if (top._box) {
        top._box.style.minHeight = "";
      }
      top.resizeVertically();
    } catch (e) {
      log("keyWizard fit error", String(e).slice(0, 120));
    }
    // die Änderungen des eigenen Messens nicht erneut auswerten
    win.setTimeout(() => {
      busy = false;
    }, 0);
  };
  const obs = new win.MutationObserver(() => win.setTimeout(fit, 0));
  obs.observe(win.document.documentElement, { subtree: true, attributes: true, attributeFilter: ["hidden", "collapsed"] });
  win.addEventListener("unload", () => obs.disconnect(), { once: true });
  win.setTimeout(fit, 200);
}

function cardWindow(win) {
  if (Services.appinfo.OS != "Darwin") {
    return;
  }
  const root = win.document.documentElement;
  if (!root || root.hasAttribute("mc-card-window")) {
    return;
  }
  // nur eigene Fenster: dieselbe Rückfrage als Kachel im Fenster (Unterdialog) bleibt unberührt
  if (win.browsingContext?.parent) {
    return;
  }
  root.setAttribute("customtitlebar", "true");
  root.setAttribute("chromemargin", "0,-1,-1,-1");
  root.setAttribute("mc-card-window", "");
  cardWindowButtons(win);
  // der Streifen oben braucht Platz: Fenster, die sich nach ihrem Inhalt
  // richten, um das Fehlende verlängern statt unten abzuschneiden
  let grown = 0;
  const grow = () => {
    if (win.closed) {
      return;
    }
    const need = Math.ceil(root.scrollHeight - win.innerHeight);
    // höchstens um den Streifen (Schutz gegen Inhalte, die mitwachsen)
    if (need > 0 && grown + need <= 40) {
      grown += need;
      win.resizeBy(0, need);
    }
  };
  // (Thunderbirds Dialoge passen ihre Größe nach dem Laden teils selbst an)
  win.addEventListener("load", () => {
    for (const ms of [50, 400, 1200]) {
      win.setTimeout(grow, ms);
    }
  }, { once: true });
}

// Rückfrage und „Ordner komprimieren“ als eigenes Fenster unter Windows: Thunderbird stellt dort den dritten Knopf
// („Nicht speichern“, extra1) zwischen OK und Abbrechen und packt alle Knöpfe nach rechts (dialog.js, Aufbau ohne
// XP_UNIX); unter macOS und Linux steht er links, durch einen Zwischenraum von den übrigen getrennt. Dasselbe Muster
// auch unter Windows, damit Text und Knöpfe links und rechts bündig 20 px vom Rand stehen. Rechts davon Abbrechen vor
// OK, OK ganz rechts wie unter macOS und Linux und in den Assistenten (Windows hätte OK vor Abbrechen; Designer 1.12.2026)
function dialogExtraLeft(win) {
  if (Services.appinfo.OS != "WINNT" || win.browsingContext?.parent) {
    return;
  }
  const url = win.location?.href || "";
  if (!/(commonDialog|compactFoldersDialog)\.xhtml/.test(url)) {
    return;
  }
  const dlg = win.document.querySelector("dialog");
  const box = dlg?.shadowRoot?.querySelector(".dialog-button-box");
  const spacer = box?.querySelector(".button-spacer");
  if (!spacer || box.__mcExtraLeft) {
    return;
  }
  // dialog.js (_configureButtons) setzt unter Windows bei jeder Änderung der Knöpfe flex="0" am Zwischenraum, und
  // xul.css macht daraus „flex: none !important“ – eine Regel des Browsers mit !important, gegen die weder der Stil
  // des Elements noch ein Stilblatt ankommt. Darum das Attribut selbst auf 1 halten und den Knopf vor dem
  // Zwischenraum, auch wenn Thunderbird die Knöpfe später neu einrichtet
  const fix = () => {
    const extra1 = dlg.getButton?.("extra1");
    if (extra1?.parentNode == box && spacer.parentNode == box && spacer.previousElementSibling != extra1) {
      spacer.before(extra1);
    }
    if (spacer.hasAttribute("hidden")) {
      spacer.removeAttribute("hidden");
    }
    if (spacer.getAttribute("flex") != "1") {
      spacer.setAttribute("flex", "1");
    }
    const ok = dlg.getButton?.("accept"), cancel = dlg.getButton?.("cancel");
    // (nur wenn OK vor Abbrechen steht: kein Verschieben ohne Not, sonst weckt jede Änderung den Beobachter erneut)
    if (ok?.parentNode == box && cancel?.parentNode == box && cancel.compareDocumentPosition(ok) & win.Node.DOCUMENT_POSITION_PRECEDING) {
      ok.before(cancel);
    }
  };
  box.__mcExtraLeft = true;
  fix();
  new win.MutationObserver(fix).observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ["flex", "hidden"] });
}

// Platzhalter für die Fensterknöpfe (Ampel): Zeichnet ein Fenster seine Titelleiste selbst, setzt macOS die Knöpfe
// dorthin, wo ein Element mit -moz-window-button-box liegt; fehlt es, schiebt Gecko sie über den Fensterrand und sie
// sind weg (nsCocoaWindow.mm, FrameView__closeButtonOrigin: „Empty rect. Let's hide the buttons.“). Haupt-, Mail- und
// Verfassen-Fenster bringen ihn mit (.titlebar-buttonbox), die Kartenfenster nicht – ohne ihn ließen sie sich nicht
// mit der Maus schließen oder verkleinern. Lage im Streifen oben: spaces.css (.mc-card-buttons)
function cardWindowButtons(win) {
  const doc = win.document;
  // (im Aufgabenfenster ist die Wurzel XUL, document.body dort leer)
  const body = doc.body || doc.documentElement?.querySelector(":scope > body");
  if (!body || doc.querySelector(".mc-card-buttons")) {
    return;
  }
  const box = doc.createXULElement("hbox");
  box.className = "mc-card-buttons";
  const inner = doc.createXULElement("hbox");
  inner.className = "mc-card-buttonbox";
  // (-moz-default-appearance gilt nur in Stilblättern der Stufe AGENT, nicht im Stil des Elements oder im Theme)
  try {
    win.windowUtils.loadSheetUsingURIString(`resource://mailcards/window-buttons.css?v=${extensionVersion}`, win.windowUtils.AGENT_SHEET);
  } catch (e) {
    log("window buttons sheet", e);
  }
  box.append(inner);
  body.append(box);
}

// Nachfragen im Fenster statt als eigenes Fenster (wie in Firefox): Thunderbirds
// Prompter zeigt Nachfragen eines Fensters als Kachel darin, sobald das Fenster
// ein gDialogBox anbietet (Prompter.sys.mjs: MODAL_TYPE_INTERNAL_WINDOW). Wir
// bieten es im Haupt- und im Verfassen-Fenster an – mit Thunderbirds eigenem
// SubDialog (wie die Unterdialoge der Einstellungen). Immer an, wie die
// Blätter in Apple Mail (die Option entfiel am 17.11.2026)

function installDialogBox(win, restorers) {
  if (win.gDialogBox || !win.document?.documentElement) {
    return;
  }
  const doc = win.document;
  const { SubDialogManager } = ChromeUtils.importESModule("resource://gre/modules/SubDialog.sys.mjs");
  const X = "http://www.w3.org/1999/xhtml";
  // Behälter: ein modales <dialog> (oberste Ebene, sperrt das Fenster dahinter)
  const host = doc.createElementNS(X, "dialog");
  host.id = "mcDialogBox";
  host.__mcOwner = HOOK_OWNER;
  (doc.body || doc.documentElement).append(host);
  // Vorlage wie in den Einstellungen (preferences.xhtml #dialogTemplate)
  const template = doc.createXULElement("vbox");
  // ohne align/pack: die Lage bestimmt userChrome.css (oben mittig wie ein Sheet)
  template.className = "dialogOverlay";
  template.setAttribute("topmost", "true");
  template.hidden = true;
  const box = doc.createXULElement("vbox");
  box.className = "dialogBox";
  box.setAttribute("role", "dialog");
  const bar = doc.createXULElement("hbox");
  bar.className = "dialogTitleBar";
  bar.setAttribute("align", "center");
  const title = doc.createXULElement("label");
  title.className = "dialogTitle";
  title.setAttribute("flex", "1");
  const close = doc.createXULElement("button");
  close.className = "dialogClose close-icon";
  bar.append(title, close);
  const frame = doc.createXULElement("browser");
  frame.className = "dialogFrame";
  frame.setAttribute("autoscroll", "false");
  frame.setAttribute("disablehistory", "true");
  box.append(bar, frame);
  template.append(box);
  const waiting = [];
  let busy = false;
  const dialogBox = {
    get isOpen() {
      return busy;
    },
    async open(uri, args) {
      while (busy) {
        await new Promise(resolve => waiting.push(resolve));
      }
      busy = true;
      try {
        host.textContent = "";
        host.showModal();
        const manager = new SubDialogManager({
          dialogStack: host,
          dialogTemplate: template,
          orderType: SubDialogManager.ORDER_QUEUE,
          allowDuplicateDialogs: true,
          dialogOptions: {
            consumeOutsideClicks: false,
            styleSheets: [`resource://mailcards/dialog-box.css?v=${extensionVersion}`],
          },
        });
        await new Promise(resolve => {
          const opened = manager.open(uri, { features: "resizable=no", closedCallback: resolve }, args);
          if (!opened) {
            resolve();
          }
        });
      } finally {
        if (host.open) {
          host.close();
        }
        host.textContent = "";
        busy = false;
        waiting.shift()?.();
      }
    },
  };
  // Höhe nachziehen, wenn der Inhalt nach dem Messen höher wird (Text bricht
  // im schmalen Fenster um, Kachel höchstens fensterbreit): sonst lägen die
  // Knöpfe unter dem Rand der Kachel (GitHub #45)
  host.addEventListener("dialogopen", event => {
    const dialog = event.detail?.dialog, frame = dialog?._frame, overlay = dialog?._overlay;
    const cwin = frame?.contentWindow, root = frame?.contentDocument?.documentElement;
    if (!cwin || !root || !overlay || typeof cwin.ResizeObserver != "function") {
      return;
    }
    // gemessene Breite (SubDialog setzt sie beim Laden fest)
    let wide = parseFloat(frame.style.width) || 0;
    const fit = () => {
      if (!frame.isConnected) {
        win.removeEventListener("resize", fit);
        return;
      }
      // Breite nachziehen, wenn der Inhalt nach dem Messen breiter wird: beim
      // Nutzer (Intel-Mac, auch im breiten Fenster) stand die Kachel schmaler als
      // die Rückfrage mit ihrer Mindestbreite, Text und „Save“ ragten rechts
      // heraus (GitHub #45). Höchstens fensterbreit (max-inline-size in
      // userChrome.css), im schmalen Fall (mc-narrow) bricht der Text um
      const needW = Math.ceil(root.scrollWidth);
      if (!root.hasAttribute("mc-narrow") && needW > frame.clientWidth + 1) {
        wide = needW;
        frame.style.width = `${needW}px`;
      }
      root.toggleAttribute("mc-narrow", frame.getBoundingClientRect().width + 1 < wide);
      const need = Math.ceil(root.scrollHeight);
      if (need > frame.clientHeight + 1) {
        overlay.style.setProperty("--subdialog-inner-height", `${need}px`);
      }
    };
    new cwin.ResizeObserver(fit).observe(frame.contentDocument.body || root);
    win.addEventListener("resize", fit);
    fit();
  });
  win.gDialogBox = dialogBox;
  restorers?.push(() => {
    if (win.gDialogBox === dialogBox) {
      delete win.gDialogBox;
    }
    host.remove();
  });
}

// Seiten im Fenster (Mailansicht about:3pane/about:message) fragen über ihr
// eigenes Fenster nach – dort auf die Kachel des äußeren Fensters verweisen
function shareDialogBox(win, restorers) {
  if (Object.getOwnPropertyDescriptor(win, "gDialogBox")) {
    return;
  }
  Object.defineProperty(win, "gDialogBox", {
    configurable: true,
    get: () => {
      const top = win.browsingContext?.topChromeWindow;
      return top && top !== win ? top.gDialogBox : undefined;
    },
  });
  restorers?.push(() => {
    try {
      delete win.gDialogBox;
    } catch {} // gewollt: Fenster schon geschlossen
  });
}

// Aufgaben-Ansicht wie die Mailliste wählbar: „Liste“ (Standard) mit den
// Details rechts neben der Liste und nur Erledigt/Titel/Fälligkeit, „Tabelle“
// wie bisher mit allen Spalten und den Details darunter. In schmalen Fenstern
// rutschen die Details auch in der Liste wieder unter die Liste.
const TASK_VIEW_PREF = "extensions.mailcards.taskView";
const TASK_COLUMNS_PREF = "extensions.mailcards.taskTableColumns";
const TASK_DETAILS_WIDTH_PREF = "extensions.mailcards.taskDetailsWidth";
const TASK_LIST_COLUMNS = ["completed", "title", "dueDate"];
const TASK_SIDE_MIN = 760; // höchstens: Liste 360 + Details 360 + Teiler/Luft
// Kartenliste der Aufgaben wie die Mailliste: nie schmaler als ihre Karten, nie breiter als nötig
const TASK_LIST_MIN = 360;
const TASK_LIST_MAX = 640;

// „board“: Kanban-Ansicht – Karten in Spalten nach Fortschritt (0 %, 1–99 %,
// 100 %), ohne Detailspalte (Details über das eigene Fenster); Entscheidung des
// Maintainers vom 9.11.2026
// Die Tabellenansicht ist gestrichen: ein gespeichertes „table“ gilt als
// Kartenansicht und wird dabei einmal gelöscht (intern bleibt applyTaskView mit
// „table“ für den Weg beim Abschalten, der Thunderbirds eigene Ansicht zurückholt)
function taskView() {
  const v = Services.prefs.getCharPref(TASK_VIEW_PREF, "list");
  if (v == "table") {
    Services.prefs.clearUserPref(TASK_VIEW_PREF);
  }
  return v == "board" ? v : "list";
}

function applyTaskView(win, mode = taskView()) {
  const doc = win.document;
  const tree = doc.getElementById("calendar-task-tree");
  const splitter = doc.getElementById("calendar-task-view-splitter");
  const details = doc.getElementById("calendar-task-details-container");
  const box = tree?.parentElement;
  if (!tree || !splitter || !details || !box) {
    return;
  }
  const root = doc.documentElement;
  // (die Kanban-Ansicht zeigt dieselben Karten wie die Kartenansicht)
  const board = mode == "board";
  const list = mode == "list" || board;
  // Spalten: in der Liste nur Erledigt, Titel, Fälligkeit; die Auswahl der
  // Tabelle wird gemerkt und beim Zurückschalten wiederhergestellt
  const cols = [...tree.querySelectorAll("treecol[itemproperty]")];
  const key = c => c.getAttribute("itemproperty");
  if (cols.length) {
    const state = tree.dataset.mcCols || "table";
    if (list && state != "list") {
      const shown = cols.filter(c => !c.hidden).map(key);
      // nach einem Neustart zeigt die Liste schon die Listenspalten (Thunderbird
      // merkt sich die sichtbaren Spalten) – dann die gemerkte Tabelle behalten
      if (!shown.every(k => TASK_LIST_COLUMNS.includes(k)) || !Services.prefs.prefHasUserValue(TASK_COLUMNS_PREF)) {
        Services.prefs.setCharPref(TASK_COLUMNS_PREF, JSON.stringify(shown));
      }
      for (const c of cols) {
        c.hidden = !TASK_LIST_COLUMNS.includes(key(c));
      }
    } else if (!list && state == "list") {
      let shown = null;
      try {
        shown = JSON.parse(Services.prefs.getCharPref(TASK_COLUMNS_PREF, "null"));
      } catch {} // gewollt: gespeicherte Spalten unlesbar, Standardspalten
      if (Array.isArray(shown) && shown.length) {
        for (const c of cols) {
          c.hidden = !shown.includes(key(c));
        }
      }
    }
    tree.dataset.mcCols = list ? "list" : "table";
  }
  root.toggleAttribute("mc-task-list", list);
  root.toggleAttribute("mc-task-board", board);
  // ausgeblendeter Bereich (z. B. gerade in der Mail) hat keine Breite: dann
  // nichts umstellen – sonst stand nach dem Wechsel zuerst nur die Liste da und
  // die Details kamen erst mit dem nächsten Nachmessen
  const boxWidth = box.getBoundingClientRect().width;
  if (!boxWidth) {
    return;
  }
  // (Details neben der Liste, solange Liste und ihre Knopfzeile hineinpassen –
  // sonst hält die Mindestbreite des Fensters das ohnehin fest)
  const detailsMin = parseFloat(root.style.getPropertyValue("--mc-task-details-min")) || 360;
  const side = list && !board && boxWidth >= Math.min(TASK_SIDE_MIN, 280 + detailsMin + 10);
  if (side == root.hasAttribute("mc-task-side")) {
    return;
  }
  root.toggleAttribute("mc-task-side", side);
  if (side) {
    details.dataset.mcHeight = details.style.height || "";
    details.style.removeProperty("height");
    details.style.width = Services.prefs.getIntPref(TASK_DETAILS_WIDTH_PREF, 380) + "px";
    splitter.setAttribute("orient", "horizontal");
  } else {
    details.style.removeProperty("width");
    if (details.dataset.mcHeight != null) {
      details.style.height = details.dataset.mcHeight || "50%";
      delete details.dataset.mcHeight;
    }
    splitter.setAttribute("orient", "vertical");
  }
}

function setTaskView(win, key) {
  Services.prefs.setCharPref(TASK_VIEW_PREF, key);
  applyTaskView(win);
}

// eigene Liste gewählt: in der Kanban-Ansicht mit, sonst ohne Erledigte
function syncTaskListFilter(win) {
  const tree = win.document.getElementById("calendar-task-tree");
  const value = String(tree?.getAttribute("filterValue") || "");
  const name = taskListFilter(taskListKey(), taskView() == "board");
  if (value.startsWith("mcTasks-") && value != name && typeof win.taskViewUpdate == "function") {
    win.taskViewUpdate(name);
  }
}

// Aufgaben: Ansichten oben in der Seitenleiste wie in der Erinnerungen-App
// (Heute, Geplant, Alle, Wichtig, In Arbeit, Erledigt, je mit Anzahl) statt
// Filterknopf; darunter „Task Lists“ nur mit Kalendern, die Aufgaben können,
// kein Minimonat. Jede Ansicht ist ein eigener Filter in Thunderbirds
// calFilter (taskViewUpdate) – Liste, Suche und Auswahl bleiben Thunderbirds.
const TASK_LIST_PREF = "extensions.mailcards.taskList";
const TASK_LISTS = [
  // [Schlüssel, Text, Status, Fälligkeit, Zusatzbedingung]
  // Reihenfolge: offen → angefangen → erledigt, „Wichtig“ als Merkmal zuletzt;
  // „Open“ (Schlüssel all aus Kompatibilität) zeigt alle offenen Aufgaben
  ["today", "Today", "open", "upToToday"],
  ["scheduled", "Scheduled", "open", "dated"],
  ["all", "Open|tasks", "open", "any"],
  // (In Arbeit nach Zustand: auch IN-PROCESS ohne Prozentwert – Thunderbirds
  // eigener Filter kennt nur „mehr als 0 %“)
  ["progress", "In Progress", "open", "any", item => taskStage(item) == 1],
  // (Erledigte samt Abgesagten: Thunderbirds Filter kennt dafür keine Stufe)
  ["completed", "Completed", "closed", "any", item => taskShownStage(item) == 2],
  ["important", "Important", "open", "any", item => item.priority >= 1 && item.priority <= 4],
  // archivierte Aufgaben (offen wie erledigt) – nur hier, in keiner anderen Ansicht
  ["archived", "Archived", "any", "any"],
];

// Aufgaben archivieren wie Mails: ein Merkmal im Eintrag selbst (eigene
// X-Eigenschaft im iCalendar) – kein Löschen, keine Kategorie; so reist es über
// CalDAV mit, andere Programme lassen es stehen und zeigen die Aufgabe weiter
const TASK_ARCHIVED_PROP = "X-HALO-ARCHIVED";
function isTaskArchived(item) {
  try {
    return !!item?.isTodo?.() && String(item.getProperty(TASK_ARCHIVED_PROP) ?? "") == "1";
  } catch {
    return false;
  }
}
// zeigt die Ansicht key eine (nicht) archivierte Aufgabe?
const taskInList = (key, archived) => (key == "archived") == !!archived;
// Aktion für die Auswahl: alle archiviert → zurückholen, sonst archivieren
function archiveAction(flags) {
  if (!flags?.length) {
    return null;
  }
  return flags.every(Boolean) ? "unarchive" : "archive";
}
// Kanban-Ansicht: dieselbe Liste samt Erledigten (sonst bliebe die Spalte
// „Completed“ leer), als eigener Filter „mcTasks-<key>-board“
const taskListFilter = (key, board = false) => `mcTasks-${key}${board ? "-board" : ""}`;
const isTaskListFilter = (value, key) => value == taskListFilter(key) || value == taskListFilter(key, true);

// Rückfrage „Delete“ einer Liste im Bereich Aufgaben: eine Liste ist ein
// Kalender, darum nennt sie dessen Termine mit. modes = Thunderbirds
// capabilities.removeModes; kind wie dort: "delete" (nur Löschen), "both"
// (Abmelden oder Löschen), "unsubscribe" (nur Abmelden), null = nicht möglich
function listDeleteText(modes, name, events = 0) {
  const has = new Set(modes?.length ? modes : ["unsubscribe"]);
  const kind = has.has("delete") ? (has.has("unsubscribe") ? "both" : "delete") : (has.has("unsubscribe") ? "unsubscribe" : null);
  if (!kind) {
    return { kind, text: "" };
  }
  const main = {
    delete: "Do you want to permanently delete the list “{name}” and all its tasks?",
    both: "Do you want to remove the list “{name}”? Unsubscribing removes it from Thunderbird only, deleting also permanently deletes its tasks.",
    unsubscribe: "Do you want to unsubscribe from the list “{name}”?",
  }[kind];
  const lines = [tr(main, { name })];
  if (events > 0) {
    const gone = kind == "unsubscribe";
    lines.push(events == 1
      ? tr(gone ? "The calendar also has one event. It will disappear from the calendar too." : "The calendar also has one event. Deleting the list deletes it too.")
      : tr(gone ? "The calendar also has {count} events. They will disappear from the calendar too." : "The calendar also has {count} events. Deleting the list deletes them too.",
        { count: events.toLocaleString(Services.locale.appLocaleAsBCP47) }));
  }
  return { kind, text: lines.join("\n\n") };
}

function taskListKey() {
  const key = Services.prefs.getCharPref(TASK_LIST_PREF, "all");
  return TASK_LISTS.some(([k]) => k == key) ? key : "all";
}

function defineTaskLists(win) {
  if (typeof win.calFilter != "function" || typeof win.calFilterProperties != "function") {
    return false;
  }
  const filter = new win.calFilter();
  for (const [key, , status, due, extra] of TASK_LISTS) {
   for (const board of [false, true]) {
    const props = new win.calFilterProperties();
    props.start = props.FILTER_DATE_ALL;
    props.end = props.FILTER_DATE_ALL;
    props.occurrences = props.FILTER_OCCURRENCES_PAST_AND_NEXT;
    props.status = {
      open: props.FILTER_STATUS_INCOMPLETE | props.FILTER_STATUS_IN_PROGRESS,
      progress: props.FILTER_STATUS_IN_PROGRESS,
      done: props.FILTER_STATUS_COMPLETED_TODAY | props.FILTER_STATUS_COMPLETED_BEFORE,
      // (alle Stufen samt Abgesagten; die Zusatzbedingung wählt aus)
      closed: props.FILTER_STATUS_INCOMPLETE | props.FILTER_STATUS_IN_PROGRESS | props.FILTER_STATUS_COMPLETED_TODAY |
        props.FILTER_STATUS_COMPLETED_BEFORE | props.FILTER_STATUS_CANCELLED,
    }[status] ?? null;
    // (Kanban: Erledigte und Abgesagte für die Spalte „Completed“; nicht in „In Progress“)
    if (board && status == "open" && key != "progress") {
      props.status |= props.FILTER_STATUS_COMPLETED_TODAY | props.FILTER_STATUS_COMPLETED_BEFORE | props.FILTER_STATUS_CANCELLED;
    }
    props.due = {
      upToToday: props.FILTER_DUE_PAST | props.FILTER_DUE_TODAY,
      dated: props.FILTER_DUE_PAST | props.FILTER_DUE_TODAY | props.FILTER_DUE_FUTURE,
      any: props.FILTER_DUE_ALL,
    }[due];
    const accept = (item, result) => result && taskInList(key, isTaskArchived(item)) && (!extra || extra(item));
    // (Kennung für den Riegel in hideArchivedTasks: nur diese Ansicht zeigt Archiviertes)
    accept.mcArchived = key == "archived";
    props.onfilter = accept;
    // die definierten Filter teilen sich alle calFilter (am Prototyp)
    filter.defineFilter(taskListFilter(key, board), props);
   }
  }
  return true;
}

function hookTaskLists(win, restorers) {
  const doc = win.document;
  const panel = doc.getElementById("calendar-panel");
  const tree = doc.getElementById("calendar-task-tree");
  if (!panel || !tree || doc.getElementById("mcTaskLists") || !defineTaskLists(win)) {
    return;
  }
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const X = "http://www.w3.org/1999/xhtml";
  const el = (tag, cls, text) => {
    const e = doc.createElementNS(X, tag);
    if (cls) {
      e.className = cls;
    }
    if (text != null) {
      e.textContent = text;
    }
    return e;
  };
  const box = el("div");
  box.id = "mcTaskLists";
  const list = el("ul", "mc-tl-list");
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", tr("Tasks"));
  const rows = new Map();
  for (const [key, label] of TASK_LISTS) {
    const row = el("li", "mc-tl-row");
    row.dataset.list = key;
    row.setAttribute("role", "option");
    row.tabIndex = -1;
    const icon = el("span", `mc-tl-icon mc-tl-${key}`);
    row.append(icon, el("span", "mc-tl-name", tr(label)), el("span", "mc-tl-count", ""));
    row.addEventListener("click", () => select(key));
    rows.set(key, row);
    list.append(row);
  }
  list.addEventListener("keydown", event => {
    const keys = TASK_LISTS.map(([k]) => k);
    const i = keys.indexOf(taskListKey());
    const next = event.key == "ArrowDown" ? keys[Math.min(keys.length - 1, i + 1)] : event.key == "ArrowUp" ? keys[Math.max(0, i - 1)] : null;
    if (next) {
      event.preventDefault();
      select(next);
      rows.get(next).focus();
    }
  });
  list.tabIndex = 0;
  box.append(list);
  panel.prepend(box);

  const mark = () => {
    const key = taskListKey();
    for (const [k, row] of rows) {
      row.classList.toggle("selected", k == key);
      row.setAttribute("aria-selected", String(k == key));
    }
  };
  const apply = () => {
    const name = taskListFilter(taskListKey(), taskView() == "board");
    if (tree.getAttribute("filterValue") != name && typeof win.taskViewUpdate == "function") {
      win.taskViewUpdate(name);
    }
  };
  const select = key => {
    Services.prefs.setCharPref(TASK_LIST_PREF, key);
    mark();
    apply();
    win.setTimeout(() => enhancer?.updateListHeader(win), 0);
  };

  // Anzahlen: je Ansicht dieselben Filter über alle eingeblendeten Kalender
  let counting = 0, again = false;
  const count = async () => {
    if (counting) {
      again = true;
      return;
    }
    counting = 1;
    try {
      const composite = cal.view.getCompositeCalendar(win);
      for (const [key] of TASK_LISTS) {
        const f = new win.calFilter();
        f.itemType = Ci.calICalendar.ITEM_FILTER_TYPE_TODO;
        f.applyFilter(taskListFilter(key));
        let n = 0;
        for await (const chunk of cal.iterate.streamValues(f.getItems(composite))) {
          n += chunk.length;
        }
        rows.get(key).querySelector(".mc-tl-count").textContent = n ? n.toLocaleString(Services.locale.appLocaleAsBCP47) : "";
      }
    } catch (e) {
      log("task lists count", e);
    } finally {
      counting = 0;
    }
    if (again) {
      again = false;
      later();
    }
  };
  let timer = 0;
  const later = () => {
    if (win.closed) {
      return;
    }
    win.clearTimeout(timer);
    timer = win.setTimeout(count, 250);
  };
  const observer = {
    QueryInterface: ChromeUtils.generateQI(["calIObserver"]),
    onStartBatch() {},
    onEndBatch: later,
    onLoad: later,
    onAddItem: later,
    onModifyItem: later,
    onDeleteItem: later,
    onError() {},
    onPropertyChanged: later,
    onPropertyDeleting() {},
  };
  const composite = cal.view.getCompositeCalendar(win);
  composite.addObserver(observer);
  // Fenster zu: sofort abmelden (der Sammelkalender bleibt an den Kalendern angemeldet, siehe Kalendersuche)
  win.addEventListener("unload", () => {
    try {
      composite.removeObserver(observer);
    } catch {} // gewollt: Kalender-Dienst beim Beenden schon fort
  }, { once: true });

  // Kalender ohne Aufgaben in „Task Lists“ ausblenden
  const calList = doc.getElementById("calendar-list");
  const tagLists = () => {
    for (const li of calList?.querySelectorAll(":scope > li[calendar-id]") || []) {
      const c = cal.manager.getCalendarById(li.getAttribute("calendar-id"));
      li.toggleAttribute("mc-no-tasks", c?.getProperty("capabilities.tasks.supported") === false);
    }
  };
  const mo = calList ? new win.MutationObserver(tagLists) : null;
  mo?.observe(calList, { childList: true });
  tagLists();
  const header = doc.getElementById("calendar-list-header-label");
  const tasksMode = () => doc.getElementById("tabmail")?.currentTabInfo?.mode?.name == "tasks";

  // Neue Liste wie in Apple Erinnerungen (Aufgaben 4/5): unter den Listen
  // immer eine graue Zeile „⊕ New List“ (nur im Bereich Aufgaben, CSS; mit dem
  // Abschnitt eingeklappt). Klick → Farbpunkt und markierter Name, gleich
  // tippen; Enter (oder Klick daneben) legt eine lokale Liste an, Esc verwirft
  const inner = doc.getElementById("calendar-list-inner-pane");
  const newRow = el("div", "mc-nl-row");
  newRow.id = "mcNewList";
  newRow.setAttribute("role", "button");
  newRow.tabIndex = 0;
  const newIdle = [el("span", "mc-nl-plus"), el("span", "mc-nl-name", tr("New List|tasks"))];
  newRow.append(...newIdle);
  const LIST_COLORS = ["#FF3B30", "#FF9500", "#FFCC00", "#34C759", "#007AFF", "#5856D6", "#AF52DE", "#A2845E"];
  const startNewList = () => {
    if (newRow.hasAttribute("data-editing")) {
      return;
    }
    // Abschnitt eingeklappt: erst aufklappen
    if (inner && !inner.getBoundingClientRect().height) {
      doc.getElementById("calendarListHeader")?.click();
    }
    const all = cal.manager.getCalendars();
    const used = new Set(all.map(c => String(c.getProperty("color") || "").toUpperCase()));
    const color = LIST_COLORS.find(c => !used.has(c)) || LIST_COLORS[all.length % LIST_COLORS.length];
    const dot = el("span", "mc-nl-dot");
    dot.style.background = color;
    const input = el("input", "mc-nl-input");
    input.value = tr("New List|tasks");
    input.setAttribute("aria-label", tr("New List|tasks"));
    newRow.replaceChildren(dot, input);
    newRow.setAttribute("data-editing", "");
    let done = false;
    const finish = keep => {
      if (done) {
        return;
      }
      done = true;
      const name = input.value.trim();
      // Fokus nur zurückgeben, wenn er im Feld stand (nicht nach Klick woandershin)
      const hadFocus = doc.activeElement == input;
      newRow.replaceChildren(...newIdle);
      newRow.removeAttribute("data-editing");
      if (hadFocus) {
        list.focus();
      }
      if (!keep || !name) {
        return;
      }
      try {
        const c = cal.manager.createCalendar("storage", Services.io.newURI("moz-storage-calendar://"));
        c.name = name;
        c.setProperty("color", color);
        cal.manager.registerCalendar(c);
        // die neue Liste gleich wählen (neue Aufgaben landen dort)
        win.setTimeout(() => {
          const rows = calList?.rows || [...(calList?.children || [])];
          const i = rows.findIndex(li => li.getAttribute("calendar-id") == c.id);
          if (i >= 0) {
            calList.selectedIndex = i;
          }
        }, 0);
      } catch (e) {
        log("new list error", e);
      }
    };
    input.addEventListener("keydown", event => {
      if (event.key == "Enter") {
        event.preventDefault();
        finish(true);
      } else if (event.key == "Escape") {
        event.preventDefault();
        finish(false);
      }
      event.stopPropagation();
    });
    input.addEventListener("blur", () => win.setTimeout(() => finish(true), 0));
    input.focus();
    input.select();
  };
  newRow.addEventListener("click", startNewList);
  newRow.addEventListener("keydown", event => {
    if (event.target == newRow && (event.key == "Enter" || event.key == " ")) {
      event.preventDefault();
      startNewList();
    }
  });
  calList?.after(newRow);
  // für die Menüleiste (File → New List…) und den automatischen Test
  win.__mcStartNewList = startNewList;

  // Kontextmenü der Listenspalte im Bereich Aufgaben: „Show All Lists“,
  // „New List“, „Add Online List…“ (Thunderbirds Assistent „New Calendar…“);
  // im Bereich Kalender unverändert. Wie die Erinnerungen-App ohne Export und
  // Veröffentlichen; „Properties“ heißt „Show List Info“ (Dialog „List Info“,
  // siehe listInfoDialog), „Delete Calendar…“ wird „Delete“ mit eigener
  // Rückfrage, die mitgelöschte Termine des Kalenders nennt
  const ctx = doc.getElementById("list-calendars-context-menu");
  const ctxNew = doc.createXULElement("menuitem");
  ctxNew.id = "mcListContextNew";
  ctxNew.setAttribute("label", tr("New List|tasks"));
  ctxNew.addEventListener("command", () => win.setTimeout(startNewList, 0));
  doc.getElementById("list-calendars-context-new")?.before(ctxNew);
  const deleteList = async calendar => {
    if (!calendar || cal.manager.getCalendars().length <= 1) {
      return; // wie Thunderbird: den letzten Kalender nicht löschen
    }
    let events = 0;
    try {
      for await (const chunk of cal.iterate.streamValues(calendar.getItems(Ci.calICalendar.ITEM_FILTER_TYPE_EVENT, 0, null, null))) {
        events += chunk.length;
      }
    } catch (e) {
      log("delete list count", e);
    }
    const { kind, text } = listDeleteText(calendar.getProperty("capabilities.removeModes"), calendar.name, events);
    if (!kind) {
      return;
    }
    const res = await confirmDeleteList(win, kind, text);
    if (res == 1) {
      return;
    }
    const keepData = kind == "unsubscribe" || (kind == "both" && res == 0);
    cal.manager.removeCalendar(calendar, keepData ? Ci.calICalendarManager.REMOVE_NO_DELETE : 0);
  };
  const ctxDelete = doc.createXULElement("menuitem");
  ctxDelete.id = "mcListContextDelete";
  ctxDelete.setAttribute("label", tr("Delete"));
  ctxDelete.addEventListener("command", () => {
    const calendar = ctx.contextCalendar;
    win.setTimeout(() => deleteList(calendar).catch(e => log("delete list", e)), 0);
  });
  doc.getElementById("list-calendars-context-delete")?.after(ctxDelete);
  // „Rename“ wie in Apple Erinnerungen: der Name wird direkt in der Zeile zum
  // Feld (wie bei „New List“); Enter oder Klick daneben übernimmt, Esc verwirft
  const renameList = calendar => {
    const li = [...(calList?.children || [])].find(x => x.getAttribute("calendar-id") == calendar?.id);
    const label = li?.querySelector(".calendar-name");
    if (!label || li.querySelector(".mc-rename-input")) {
      return;
    }
    const input = el("input", "mc-nl-input mc-rename-input");
    input.value = calendar.name;
    input.setAttribute("aria-label", tr("Rename"));
    label.hidden = true;
    label.after(input);
    let done = false;
    const finish = keep => {
      if (done) {
        return;
      }
      done = true;
      const name = input.value.trim();
      const hadFocus = doc.activeElement == input;
      input.remove();
      label.hidden = false;
      if (hadFocus) {
        list.focus();
      }
      if (keep && name && name != calendar.name) {
        try {
          calendar.name = name;
        } catch (e) {
          log("rename list error", e);
        }
      }
    };
    input.addEventListener("keydown", event => {
      if (event.key == "Enter") {
        event.preventDefault();
        finish(true);
      } else if (event.key == "Escape") {
        event.preventDefault();
        finish(false);
      }
      event.stopPropagation();
    });
    // Klicks ins Feld nicht an die Liste (die nähme sonst den Fokus)
    for (const type of ["mousedown", "click", "dblclick"]) {
      input.addEventListener(type, event => event.stopPropagation());
    }
    input.addEventListener("blur", () => win.setTimeout(() => finish(true), 0));
    input.focus();
    input.select();
  };
  const ctxRename = doc.createXULElement("menuitem");
  ctxRename.id = "mcListContextRename";
  ctxRename.setAttribute("label", tr("Rename"));
  ctxRename.addEventListener("command", () => {
    const calendar = ctx.contextCalendar;
    win.setTimeout(() => renameList(calendar), 0);
  });
  doc.getElementById("list-calendars-context-edit")?.after(ctxRename);
  const relabel = [["list-calendars-context-showall", "Show All Lists"], ["list-calendars-context-new", "Add Online List…"],
    ["list-calendars-context-edit", "Show List Info"]];
  // im Bereich Aufgaben ausgeblendet (alle nur mit gewähltem Kalender sichtbar)
  const ctxHide = ["list-calendars-context-delete", "list-calendars-context-itemops-menuseparator",
    "list-calendars-context-export", "list-calendars-context-publish"];
  const ctxSaved = new Map();
  const onCtx = event => {
    if (event.target != ctx) {
      return;
    }
    const tasks = tasksMode();
    ctxNew.hidden = !tasks;
    ctxDelete.hidden = !tasks || !ctx.contextCalendar;
    ctxRename.hidden = !tasks || !ctx.contextCalendar;
    for (const id of ctxHide) {
      const item = doc.getElementById(id);
      if (item) {
        item.hidden = tasks || !ctx.contextCalendar;
      }
    }
    for (const [id, label] of relabel) {
      const item = doc.getElementById(id);
      if (!item) {
        continue;
      }
      if (tasks) {
        if (!ctxSaved.has(id)) {
          ctxSaved.set(id, item.getAttribute("data-l10n-id"));
        }
        item.removeAttribute("data-l10n-id");
        item.setAttribute("label", tr(label));
      } else if (ctxSaved.has(id)) {
        item.setAttribute("data-l10n-id", ctxSaved.get(id));
        doc.l10n?.translateElements([item]);
        ctxSaved.delete(id);
      }
    }
  };
  ctx?.addEventListener("popupshowing", onCtx);
  let oldHeader = null;
  const onTab = () => {
    if (!header) {
      return;
    }
    if (tasksMode()) {
      oldHeader ??= { l10n: header.getAttribute("data-l10n-id"), text: header.textContent };
      header.removeAttribute("data-l10n-id");
      header.textContent = tr("Task Lists");
      mark();
      apply();
      later();
    } else if (oldHeader) {
      if (oldHeader.l10n) {
        header.setAttribute("data-l10n-id", oldHeader.l10n);
        doc.l10n?.translateElements([header]);
      } else {
        header.textContent = oldHeader.text;
      }
      oldHeader = null;
    }
  };
  const tabs = doc.getElementById("tabmail")?.tabContainer;
  tabs?.addEventListener("TabSelect", onTab);
  onTab();
  mark();
  later();
  restorers.push(() => {
    composite.removeObserver(observer);
    mo?.disconnect();
    newRow.remove();
    ctxNew.remove();
    ctxDelete.remove();
    ctxRename.remove(); // (blieb stehen: nach einem Update ohne Neustart stand „Rename“ doppelt im Menü)
    ctx?.removeEventListener("popupshowing", onCtx);
    for (const [id, l10n] of ctxSaved) {
      const item = doc.getElementById(id);
      if (item && l10n) {
        item.setAttribute("data-l10n-id", l10n);
      }
    }
    delete win.__mcStartNewList;
    tabs?.removeEventListener("TabSelect", onTab);
    win.clearTimeout(timer);
    if (oldHeader) {
      header.textContent = oldHeader.text;
      if (oldHeader.l10n) {
        header.setAttribute("data-l10n-id", oldHeader.l10n);
      }
    }
    for (const li of calList?.querySelectorAll("[mc-no-tasks]") || []) {
      li.removeAttribute("mc-no-tasks");
    }
    box.remove();
    if (String(tree.getAttribute("filterValue")).startsWith("mcTasks-") && typeof win.taskViewUpdate == "function") {
      win.taskViewUpdate("throughcurrent");
    }
  });
}

// Menüleiste wie in den Apple-Apps: sieben feste Menüs – Thunderbird (macOS
// baut es aus Thunderbirds Einträgen selbst), File, Edit, View, Mail, Window,
// Help. Jeder Befehl genau einmal; Go, Events and Tasks und Tools entfallen,
// ihr Inhalt steht in den übrigen Menüs, in den Einstellungen oder in den
// Kontextmenüs der Bereiche. Thunderbirds Einträge werden nur umgehängt
// (Befehle, Tastenkürzel und Ein-/Ausblenden bleiben bei Thunderbird);
// Einträge, die nicht passen, sind ausgegraut statt verschwunden. In der
// nativen macOS-Leiste wirkt nur das hidden-Attribut, kein CSS.
const MENUBAR_MAC = Services.appinfo.OS == "Darwin";
// Knopf ≡ unter Windows und Linux (Fassung 5, Maintainer 17.12.2026: „wäre es nicht sinnvoller, wenn dieser
// button stattdessen die selbe funktion wie die alt-taste hast und das menü am oberen rand ein- und ausblenden
// würde?“, Freigabe „gut fassung 5 passt“): ein Klick blendet die Menüleiste dauerhaft ein bzw. aus, dieselbe
// Wirkung wie Thunderbirds „Menu Bar“ im Kontextmenü der Symbolleiste (Attribut autohide, über xulStore gemerkt,
// gilt nach dem Neustart weiter); Alt blendet sie weiter vorübergehend ein. Alles aus Thunderbirds App-Menü ist über
// die Menüleiste bzw. die Einstellungen erreichbar (File › Open neu in hookMenubar). Meldet Thunderbird etwas am
// Knopf (badge-status, z. B. Neustart für ein Update), öffnet er wie bisher das App-Menü mit dem Hinweis, sonst wäre
// der Hinweis nicht erreichbar. Lage und Aussehen: userChrome.css „≡ unter Windows und Linux“. macOS: Knopf
// ausgeblendet, native Menüleiste
function hookMenuToggle(win, restorers) {
  const doc = win.document;
  const btn = doc.getElementById("button-appmenu");
  const bar = doc.getElementById("toolbar-menubar");
  if (MENUBAR_MAC || !btn || !bar || btn.__mcMenuToggle) {
    return;
  }
  btn.__mcMenuToggle = true;
  const tip = btn.getAttribute("tooltiptext");
  // fest links oben über den Kacheln: direkt hinter die Bereiche-Leiste, auf deren Ebene (in der Toolbar-Zeile lag
  // er unter ihr, sie fing die Klicks ab); PanelUI hält den Knopf selbst fest und findet ihn auch dort
  const home = [btn.parentNode, btn.nextSibling];
  const spaces = doc.getElementById("spacesToolbar");
  spaces?.after(btn);
  const update = () => {
    const on = !bar.hasAttribute("autohide");
    btn.setAttribute("tooltiptext", tr(on ? "Hide Menu Bar" : "Show Menu Bar"));
    btn.setAttribute("aria-pressed", String(on));
  };
  const toggle = () => {
    if (bar.hasAttribute("autohide")) {
      bar.removeAttribute("autohide");
    } else {
      bar.setAttribute("autohide", "");
    }
    Services.xulStore.persist(bar, "autohide");
    // AutoHideMenubar (messenger-customization.js) passt „inactive“ und seine Ereignisse an; ohne Thunderbirds
    // Handler direkt
    if (win.AutoHideMenubar?._updateState) {
      win.AutoHideMenubar._updateState();
    } else if (bar.hasAttribute("autohide")) {
      bar.setAttribute("inactive", "true");
    } else {
      bar.removeAttribute("inactive");
    }
    update();
  };
  // vor Thunderbirds PanelUI (mousedown und keypress am Knopf): bei einer Meldung am Knopf bleibt dessen Menü
  const onEvent = event => {
    if (btn.hasAttribute("badge-status")) {
      return;
    }
    if (event.type == "mousedown" && event.button != 0) {
      return;
    }
    if (event.type == "keypress" && event.key != " " && event.key != "Enter") {
      return;
    }
    event.stopImmediatePropagation();
    event.preventDefault();
    if (event.type != "click") {
      toggle();
    }
  };
  for (const type of ["mousedown", "keypress", "click"]) {
    btn.addEventListener(type, onEvent, true);
  }
  win.__mcMenuToggle = toggle;
  update();
  restorers.push(() => {
    for (const type of ["mousedown", "keypress", "click"]) {
      btn.removeEventListener(type, onEvent, true);
    }
    if (tip == null) {
      btn.removeAttribute("tooltiptext");
    } else {
      btn.setAttribute("tooltiptext", tip);
    }
    btn.removeAttribute("aria-pressed");
    if (spaces && home[0]?.isConnected) {
      home[0].insertBefore(btn, home[1]?.parentNode == home[0] ? home[1] : null);
    }
    delete win.__mcMenuToggle;
    btn.__mcMenuToggle = false;
  });
}

function hookMenubar(win, restorers) {
  const doc = win.document;
  const bar = doc.getElementById("mail-menubar");
  if (!bar || bar.__mcMenubar) {
    return;
  }
  bar.__mcMenubar = true;
  // Mail → Rules… (auch im App-Menü) zeigt die Regeln in den Einstellungen wie
  // Apple Mail statt Thunderbirds Fenster; „Regel aus E-Mail erstellen …“
  // ruft Thunderbird weiter selbst auf (Editor vorbelegt)
  const onRulesCmd = e => {
    if (e.target?.id == "filtersCmd" || e.target?.id == "appmenu_filtersCmd") {
      e.stopImmediatePropagation();
      e.preventDefault();
      openRulesSettings(win);
    }
  };
  win.addEventListener("command", onRulesCmd, true);
  restorers.push(() => win.removeEventListener("command", onRulesCmd, true));
  const $ = id => doc.getElementById(id);
  const S = "-";
  const created = [];
  const moved = [];
  const relabeled = [];
  const make = (tag, id, label) => {
    const e = doc.createXULElement(tag);
    if (id) {
      e.id = id;
    }
    if (label) {
      e.setAttribute("label", tr(label));
    }
    created.push(e);
    return e;
  };
  const relabel = (el, label) => {
    if (!el || !label) {
      return;
    }
    relabeled.push([el, el.getAttribute("label"), el.getAttribute("data-l10n-id"), el.getAttribute("accesskey")]);
    el.removeAttribute("data-l10n-id");
    el.removeAttribute("accesskey");
    el.setAttribute("label", tr(label));
  };
  const own = (id, label, run) => {
    const item = make("menuitem", id, label);
    item.addEventListener("command", event => {
      event.stopPropagation();
      run();
    });
    return item;
  };
  const tab = () => doc.getElementById("tabmail")?.currentTabInfo;
  const a3 = () => doc.getElementById("tabmail")?.currentAbout3Pane;
  const inMail = () => ["mail3PaneTab", "mailMessageTab"].includes(tab()?.mode?.name);
  const inCalendar = () => tab()?.mode?.name == "calendar";
  const selected = () => {
    try {
      const view = tab()?.mode?.name == "mailMessageTab" ? tab().chromeBrowser?.contentWindow?.gDBView : a3()?.gDBView;
      return [...(view?.getSelectedMsgHdrs() || [])];
    } catch {
      return [];
    }
  };
  // Konversation mit umrandeter Karte: Menüleiste „Message“ zeigt deren Mail (wie das Kontextmenü der Karte);
  // null = kein Kartenziel, die Auswahl der Liste gilt
  const cardHdr = () => (tab()?.mode?.name == "mail3PaneTab" ? cardHdrOf(a3()) : null);

  // eigene Untermenüs
  const msgMenu = make("menu", "mcViewMessageMenu", "Message");
  const msgPopup = make("menupopup", "mcViewMessagePopup");
  msgMenu.append(msgPopup);
  // Window: ohne Mac gibt es das Menü nicht; es steht vor Help und enthält nur „Activity“ (ohne Alt-Kürzel)
  const helpMenu = $("helpMenu");
  if (!$("windowMenu") && helpMenu?.parentNode == bar) {
    const winMenu = make("menu", "mcWindowMenu", "Window");
    winMenu.append(make("menupopup", "mcWindowPopup"));
    helpMenu.before(winMenu);
  }
  const trouble = make("menu", "mcHelpTroubleMenu", "Troubleshooting");
  const troublePopup = make("menupopup", "mcHelpTroublePopup");
  trouble.append(troublePopup);
  const remind = make("menu", "mcMailRemindMenu", "Remind Me");
  const remindPopup = make("menupopup", "mcMailRemindPopup");
  remind.append(remindPopup);
  const wd = new Intl.DateTimeFormat(regionLocale(), { weekday: "short" });
  const fmt = { format: d => `${wd.format(d)}, ${systemTime(d)}` };
  remindPopup.addEventListener("popupshowing", event => {
    if (event.target != remindPopup) {
      return;
    }
    remindPopup.replaceChildren(...Remind.choices().map(([label, when]) => {
      const it = doc.createXULElement("menuitem");
      it.setAttribute("label", `${tr(label)} (${fmt.format(when)})`);
      it.addEventListener("command", () => !cardHdr() && Remind.remind(selected(), when).catch(e => log("remind error", e)));
      return it;
    }));
  });
  const getMail = own("mcMailGetNew", "Get New Mail", () => win.goDoCommand("cmd_getMsgsForAuthAccounts"));
  // zeigt Thunderbirds Kürzel für denselben Befehl (englisch ⇧⌘Y bzw. Strg+Umschalt+Y, alle Konten abrufen)
  getMail.setAttribute("key", "key_getAllNewMessages");
  // wie Apple Erinnerungen: File → New List… (wechselt in den Bereich Aufgaben)
  const newList = own("mcFileNewList", "New List…", () => {
    if (win.document.getElementById("tabmail")?.currentTabInfo?.mode?.name != "tasks") {
      win.document.getElementById("tabmail")?.openTab("tasks", {});
    }
    win.setTimeout(() => win.__mcStartNewList?.(), 300);
  });
  // Outlook-Datendatei (PST): im Import-Assistenten (File → Import…), kein eigener Menüpunkt mehr
  // für den automatischen Test
  win.__mcPstRead = path => PstImport.read(path);
  win.__mcPstIsPst = path => PstImport.isPst(path);
  // Import mit erfundenen Daten (CI hat keine PST) bzw. aus einer echten Datei
  win.__mcPstImport = (source, parts) => PstImport.run(source, win, undefined, undefined, parts);
  win.__mcPstWizard = source => PstImport.openWizard(win, source);
  win.__mcPstSource = path => {
    const file = PstImport.openFile(path);
    return { source: PstImport.source(file.pst, PathUtils.filename(path).replace(/\.(pst|ost)$/i, "")), close: () => file.close() };
  };
  // Link auf die Mail (mid:) – wie im Kontextmenü von Thunderbird, das ihn nicht mehr anbietet
  const copyLink = own("mcEditCopyMessageLink", "Copy Message Link", () => {
    const hdr = selected()[0];
    if (hdr?.messageId) {
      Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(`mid:${hdr.messageId}`);
    }
  });
  // Suchen-Gruppe im Menü „Edit“: „Search…“ führt wie Thunderbirds Kürzel (⌘K bzw. Strg+K) ins Suchfeld oben
  // und zeigt dieses Kürzel (Thunderbirds eigener Eintrag öffnete eine getrennte Suchansicht und hatte keines);
  // „Find Previous“ gibt es bei Thunderbird nur als Kürzel (⇧⌘G), hier steht es auch im Menü – Befehl und
  // Kürzel bleiben die von Thunderbird (ausgegraut wie „Find Again“)
  const searchItem = own("mcEditSearch", "Search…", () => win.QuickSearchFocus?.());
  searchItem.setAttribute("key", "key_quickSearchFocus");
  const findPrev = make("menuitem", "mcEditFindPrevious", "Find Previous");
  findPrev.setAttribute("command", "cmd_findPrevious");
  findPrev.setAttribute("key", "key_findPrev");
  // „Customize Toolbar…“ im Menü „View“: Thunderbirds Eintrag stand im Untermenü „Toolbars“, das hier fehlt –
  // sonst wäre die Anpassung nur über das Kontextmenü der Symbolleiste erreichbar (und für die Hilfe-Suche von
  // macOS unsichtbar); Befehl bleibt der von Thunderbird (ausgegraut, solange die Symbolleiste nicht geladen ist)
  const customize = make("menuitem", "mcViewCustomizeToolbar", "Customize Toolbar…");
  customize.setAttribute("command", "cmd_CustomizeMailToolbar");
  // Textgröße der Oberfläche im Menü „View“: dieselbe Wirkung wie Thunderbirds „Schriftgröße“ im ≡-Menü
  // (mail.uifontsize über UIFontSize, je Schritt 1 px in dessen Grenzen); am Mac ist ≡ ausgeblendet, ohne diese
  // Punkte wäre die Textgröße dort nur über den Konfigurationseditor erreichbar. Befehle als <command>, damit
  // Menüpunkt und Kürzel zusammen ausgegraut sind (an der Grenze bzw. „Default Size“ bei Standardgröße).
  // Kürzel ⌥⌘+ / ⌥⌘− nur am Mac (dort frei); unter Windows und Linux wäre Strg+Alt zugleich AltGr (z. B. „~“
  // auf deutscher Tastatur), dort ohne Kürzel
  let fontSize = null;
  try {
    ({ UIFontSize: fontSize } = ChromeUtils.importESModule("resource:///modules/UIFontSize.sys.mjs"));
  } catch {} // gewollt: ohne UIFontSize keine Punkte zur Textgröße
  const textCmds = make("commandset");
  const textKeys = make("keyset");
  const textItem = (id, label, run, keys) => {
    const cmd = make("command", `${id}Cmd`);
    cmd.addEventListener("command", () => {
      try {
        run();
      } catch (e) {
        log("text size error", e);
      }
    });
    textCmds.append(cmd);
    const item = make("menuitem", id, label);
    item.setAttribute("command", cmd.id);
    for (const [i, key] of (MENUBAR_MAC ? keys : []).entries()) {
      const k = make("key", i ? null : `${id}Key`);
      k.setAttribute("key", key);
      k.setAttribute("modifiers", "accel,alt");
      k.setAttribute("command", cmd.id);
      textKeys.append(k);
      if (!i) {
        item.setAttribute("key", k.id);
      }
    }
    return item;
  };
  const textBigger = textItem("mcViewTextBigger", "Bigger", () => fontSize.increaseSize(), ["+", "="]);
  const textSmaller = textItem("mcViewTextSmaller", "Smaller", () => fontSize.reduceSize(), ["-"]);
  const textDefault = textItem("mcViewTextDefault", "Default Size", () => fontSize.resetSize(), []);
  const textMenu = make("menu", "mcViewTextSizeMenu", "Interface Text Size");
  const textPopup = make("menupopup", "mcViewTextSizePopup");
  textMenu.append(textPopup);
  // „Zoom“ im Menü „View“: Thunderbirds drei Zoom-Punkte (Inhalt der Mail bzw. Seite) als eigenes Untermenü,
  // damit sie von „Interface Text Size“ (Oberfläche) klar getrennt sind
  const zoomMenu = make("menu", "mcViewZoomMenu", "Zoom");
  const zoomPopup = make("menupopup", "mcViewZoomPopup");
  zoomMenu.append(zoomPopup);
  const textState = () => {
    const size = fontSize.size;
    // am Befehl (sperrt auch das Kürzel) und am Punkt selbst (Thunderbird überträgt es vom erst später
    // eingehängten <command> nicht verlässlich); entfernen statt „false“: ein Kürzel gilt schon bei
    // disabled="false" als gesperrt
    const set = (item, off) => [$(item.getAttribute("command")), item].forEach(el => off ? el?.setAttribute("disabled", "true") : el?.removeAttribute("disabled"));
    set(textBigger, size >= fontSize.MAX_VALUE);
    set(textSmaller, size <= fontSize.MIN_VALUE);
    set(textDefault, fontSize.isDefault);
  };
  if (fontSize) {
    doc.documentElement.append(textCmds, textKeys);
    // Zustand auch ohne geöffnetes Menü aktuell halten (sonst bliebe ein Kürzel nach einem Schritt ausgegraut)
    const textObs = () => {
      if (win.closed) {
        Services.prefs.removeObserver("mail.uifontsize", textObs);
      } else {
        win.setTimeout(textState, 0);
      }
    };
    Services.prefs.addObserver("mail.uifontsize", textObs);
    restorers.push(() => Services.prefs.removeObserver("mail.uifontsize", textObs));
    textState();
  }
  // „Show/Hide Message Pane“ im Menü „View“ mit Kürzel (⌃⌘M bzw. Strg+M, paneShortcut); der Text wechselt statt
  // eines Häkchens (onShowing); F8 bleibt wirksam, steht aber nicht im Menü
  const msgPaneCmd = make("command", "mcViewMessagePaneCmd");
  msgPaneCmd.addEventListener("command", () => {
    if (inMail()) {
      win.goDoCommand("cmd_toggleMessagePane");
    }
  });
  const msgPaneKey = make("key", "mcViewMessagePaneKey");
  const msgPaneCombo = paneShortcut("message", Services.appinfo.OS);
  msgPaneKey.setAttribute("key", msgPaneCombo.key);
  msgPaneKey.setAttribute("modifiers", msgPaneCombo.modifiers);
  msgPaneKey.setAttribute("command", msgPaneCmd.id);
  const msgPaneKeys = make("keyset");
  msgPaneKeys.append(msgPaneKey);
  doc.documentElement.append(msgPaneCmd, msgPaneKeys);
  const msgPaneItem = make("menuitem", "mcViewMessagePane", "Hide Message Pane");
  msgPaneItem.setAttribute("command", msgPaneCmd.id);
  msgPaneItem.setAttribute("key", msgPaneKey.id);
  const space = (id, label, button) => {
    const item = own(id, label, () => $(button)?.click());
    item.dataset.space = button;
    // Häkchen setzt onShowing nach dem aktiven Bereich (ein Klick schaltet es nicht selbst um)
    item.setAttribute("type", "checkbox");
    item.setAttribute("autocheck", "false");
    return item;
  };
  const spaces = [
    space("mcWinMail", "Mail", "mailButton"),
    space("mcWinAddressBook", "Address Book", "addressBookButton"),
    space("mcWinCalendar", "Calendar", "calendarButton"),
    space("mcWinTasks", "Tasks", "tasksButton"),
    space("mcWinChat", "Chat", "chatButton"),
  ];

  // [Menü, Einträge] – Zeichenkette = Thunderbirds Eintrag (optional mit
  // eigenem Text), S = Trennlinie
  const L = (id, label) => [$(id), label];
  const layout = [
    ["menu_FilePopup", [
      L("menu_newNewMsgCmd", "New Message"), L("calendar-new-event-menuitem", "New Event…"), L("calendar-new-task-menuitem", "New Task…"), [newList],
      L("menu_newCard", "New Contact…"), S, L("menu_close"), S, L("menu_saveAsFile", "Save As…"),
      // „Open“ (gespeicherte Mail, Kalenderdatei; Thunderbirds Untermenü und Befehle): stand sonst nur im App-Menü ≡,
      // das unter Windows und Linux nur noch die Menüleiste ein- und ausblendet (hookMenuToggle)
      L("menu_saveAsTemplate", "Save as Template"), S, L("menu_Open", "Open"), L("menu_import"), L("menu_export"), S,
      L("printMenuItem"), ...(MENUBAR_MAC ? [] : [S]), L("menu_FileQuitItem"),
    ]],
    ["menu_EditPopup", [
      L("menu_undo"), L("menu_redo"), S, L("menu_cut"), L("menu_copy"), [copyLink], L("menu_paste"), L("menu_delete"),
      L("menu_SelectAll", "Select All"), L("menu_selectThread", "Select Thread"), S, [searchItem],
      L("menu_findCmd", "Find…"), L("menu_findAgainCmd"), [findPrev],
      ...(MENUBAR_MAC ? [] : [S, L("menu_preferences")]),
    ]],
    ["menu_View_Popup", [
      L("menu_showFolderPane", "Show Folder List"), [msgPaneItem], L("calShowTodayPane-2"), L("menu_showTaskbar", "Show Status Bar"), [customize], S,
      L("viewSortMenu"), L("viewMessageViewMenu", "Filter"), L("viewMessagesMenu"), L("menu_FolderViews", "Folder List"),
      // „Layout“ (darin „Message Pane“, F8) und „Preview Lines“ (hookPreviewMenu, läuft vorher): fehlten bis 3.43.4
      // im Menü, F8 und das App-Menü waren der einzige Weg
      L("menu_MessagePaneLayout"), L("mcPreviewLines"), [msgMenu], S,
      L("calChangeViewDay"), L("calChangeViewWeek"), L("calChangeViewMonth"), L("calendar-go-to-today-menuitem", "Go to Today"), S,
      [zoomMenu], ...(fontSize ? [[textMenu]] : []),
      ...(MENUBAR_MAC ? [] : [S, ...spaces.map(x => [x])]),
    ]],
    ["mcViewZoomPopup", [L("menu_fullZoomEnlarge"), L("menu_fullZoomReduce"), L("menu_fullZoomReset", "Actual Size")]],
    ["mcViewTextSizePopup", [[textBigger], [textSmaller], S, [textDefault]]],
    ["mcViewMessagePopup", [
      L("bodyAllowHTML"), L("bodySanitized"), L("bodyAsPlaintext"), S,
      L("viewallheaders", "All Headers"), L("viewnormalheaders", "Normal Headers"), S, L("pageSourceMenuItem"),
    ]],
    ["messageMenuPopup", [
      [getMail], L("goOfflineMenuItem"), S,
      L("replyMainMenu"), L("replySenderMainMenu"), L("menu_replyToAll", "Reply All"), L("menu_replyToList"),
      L("replyNewsgroupMainMenu"), L("menu_forwardMsg"), S,
      L("markReadMenuItem", "Mark as Read"), L("markUnreadMenuItem", "Mark as Unread"), L("markFlaggedMenuItem", "Star"),
      L("menu_markAsJunk", "Mark as Spam"), L("menu_markAsNotJunk", "Mark as Not Spam"), L("tagMenu"), [remind], S,
      L("archiveMainMenu"), L("moveMenu"), S, L("menu_markAllRead", "Mark Folder as Read"), S, L("filtersCmd", "Rules…"),
    ]],
    ["mcHelpTroublePopup", [
      L("aboutsupport_open"), L("helpTroubleshootMode"), S,
      // „Activity“ steht auf allen Systemen im Menü Window (am Mac im vorhandenen, sonst im eigenen, s. u.)
      L("javascriptConsole"), L("devtoolsToolbox"), L("addonDebugging"),
    ]],
    // nur ohne Mac: eigenes Menü Window mit „Activity“ (Thunderbird hat es nur am Mac)
    ["mcWindowPopup", [L("activityManager", "Activity")]],
    ["menu_HelpPopup", [
      L("menu_openHelp"), L("menu_keyboardShortcuts"), S, [trouble], S, L("mcHaloSpaces"), S,
      L("feedbackPage"), L("donationsPage"), S, L("aboutName"),
      // macOS holt diese ins Programm-Menü (aus jedem Menü der Leiste)
      ...(MENUBAR_MAC ? ["menu_preferences", "menu_mac_services", "menu_mac_hide_app", "menu_mac_hide_others", "menu_mac_show_all"].map(id => L(id)) : []),
    ]],
  ];
  const keep = new Set();
  for (const [popupId, entries] of layout) {
    const popup = popupId.startsWith("mc") ? created.find(e => e.id == popupId) : $(popupId);
    if (!popup) {
      continue;
    }
    const items = [];
    for (const entry of entries) {
      if (entry == S) {
        const sep = make("menuseparator");
        sep.classList.add("mc-menu-sep");
        items.push(sep);
        continue;
      }
      const [el, label] = entry;
      if (!el) {
        continue;
      }
      if (!created.includes(el)) {
        moved.push([el, el.parentNode, el.nextSibling]);
        relabel(el, label);
      }
      keep.add(el);
      items.push(el);
    }
    // vorn einreihen; Thunderbirds übrige Einträge bleiben dahinter ausgeblendet
    popup.prepend(...items);
  }
  // Fenster (nur macOS): Bereiche nach Minimieren/Zoomen – „zoomWindow“ gibt
  // es zweimal (Befehl im commandset und Eintrag im Menü); getElementById
  // liefert den Befehl, dort wären die Einträge unsichtbar (auch für die
  // Hilfe-Suche von macOS)
  const zoom = $("windowPopup")?.querySelector(":scope > menuitem#zoomWindow");
  // Thunderbirds eigene Trennlinien im Fenster-Menü: eine vor „Minimize“ und „sep-window-list“ am Ende (die
  // Fensterliste dahinter gibt es nicht mehr) – oben und unten stünde sonst eine Linie; ausgeblendet in sweep()
  const winSeps = MENUBAR_MAC && zoom ? [...zoom.parentNode.children].filter(el => el.localName == "menuseparator") : [];
  if (MENUBAR_MAC && zoom) {
    const sepA = make("menuseparator");
    sepA.classList.add("mc-menu-sep");
    zoom.after(sepA, ...spaces);
    spaces.forEach(x => keep.add(x));
    // „Activity“ (Aktivitätsfenster) wie Apple-Apps unter Window, nach den Bereichen, ohne Kürzel
    const activity = $("activityManager");
    if (activity) {
      const sepB = make("menuseparator");
      sepB.classList.add("mc-menu-sep");
      moved.push([activity, activity.parentNode, activity.nextSibling]);
      relabel(activity, "Activity");
      spaces.at(-1).after(sepB, activity);
      keep.add(activity);
    }
  }
  const menuLabel = $("messageMenu");
  relabel(menuLabel, "Mail");
  // ganze Menüs ohne Aufgabe
  const offMenus = ["menu_Go", "menu_Event_Task", "tasksMenu"].map($).filter(Boolean);
  const managed = ["menu_FilePopup", "menu_EditPopup", "menu_View_Popup", "messageMenuPopup", "menu_HelpPopup"].map($).filter(Boolean);
  // Ursprünglicher Zustand jedes Eintrags, den wir ein- oder ausblenden (auch beim Öffnen der Menüs), damit
  // Deaktivieren ihn zurückstellt
  const offState = new Map();
  const remember = el => {
    if (!offState.has(el)) {
      offState.set(el, el.hidden);
    }
  };
  const hide = (el, on) => {
    remember(el);
    el.hidden = on;
  };
  let starState = null;
  const toggleState = []; // [Punkt, Typ] der Ein-/Ausblenden-Punkte im Menü View (Typ „checkbox“ kommt beim Aufräumen zurück)
  const sweep = () => {
    for (const m of offMenus) {
      hide(m, true);
    }
    for (const sep of winSeps) {
      hide(sep, true);
    }
    for (const popup of managed) {
      for (const el of popup.children) {
        if (!keep.has(el) && !el.classList.contains("mc-menu-sep")) {
          hide(el, true);
        }
      }
    }
  };
  // Trennlinien: keine doppelten, keine am Anfang oder Ende
  const tidy = popup => {
    let last = null;
    for (const el of popup.children) {
      if (el.classList.contains("mc-menu-sep")) {
        el.hidden = !last || last.localName == "menuseparator";
        if (!el.hidden) {
          last = el;
        }
      } else if (!el.hidden && el.localName != "menuseparator") {
        last = el;
      }
    }
    if (last?.classList?.contains("mc-menu-sep")) {
      last.hidden = true;
    }
  };
  const onShowing = event => {
    const popup = event.target;
    if (!bar.contains(popup) && popup != msgPopup && popup != troublePopup && popup != textPopup) {
      return;
    }
    sweep();
    if ((popup == textPopup || popup.id == "menu_View_Popup") && fontSize) {
      textState();
    }
    const mail = inMail(), calendar = inCalendar();
    if (popup.id == "menu_View_Popup") {
      for (const id of ["viewSortMenu", "viewMessageViewMenu", "viewMessagesMenu", "menu_FolderViews"]) {
        const el = $(id);
        if (el) {
          hide(el, false); // Thunderbird blendet „Messages“ als alte Ansicht aus
          el.setAttribute("disabled", String(!mail));
        }
      }
      msgMenu.setAttribute("disabled", String(!mail));
      msgPaneItem.setAttribute("label", tr(a3()?.paneLayout?.messagePaneVisible === false ? "Show Message Pane" : "Hide Message Pane"));
      msgPaneItem.setAttribute("disabled", String(!mail));
      // Layout und Vorschauzeilen wirken nur in Mail; entfernen statt „false“ (Thunderbird wertet das Attribut aus)
      for (const id of ["menu_MessagePaneLayout", "mcPreviewLines"]) {
        const el = $(id);
        if (el) {
          hide(el, false);
          if (mail) {
            el.removeAttribute("disabled");
          } else {
            el.setAttribute("disabled", "true");
          }
        }
      }
      for (const id of ["calChangeViewDay", "calChangeViewWeek", "calChangeViewMonth", "calendar-go-to-today-menuitem"]) {
        $(id)?.setAttribute("disabled", String(!calendar));
      }
      // Folder List, Today Pane und Status Bar: wie Message Pane wechselnder Text statt Häkchen
      // („Hide …“ solange sichtbar, sonst „Show …“); Das Häkchen fällt am Punkt weg (Typ
      // entfernen, „checked“ ganz entfernen: das Attribut gilt schon als Häkchen)
      const toggle = (id, shown, name) => {
        const el = $(id);
        if (!el) {
          return;
        }
        if (!toggleState.some(x => x[0] == el)) {
          toggleState.push([el, el.getAttribute("type")]);
        }
        // nur am Punkt, nie am Befehl: Thunderbirds Umschalter (Today Pane) liest dessen „checked“
        el.removeAttribute("checked");
        el.removeAttribute("type");
        el.setAttribute("label", tr((shown ? "Hide " : "Show ") + name));
      };
      toggle("menu_showFolderPane", a3()?.paneLayout?.folderPaneVisible !== false, "Folder List");
      toggle("calShowTodayPane-2", !!win.TodayPane?.isVisible, "Today Pane");
      toggle("menu_showTaskbar", !$("status-bar")?.hidden, "Status Bar");
    }
    if (popup.id == "menu_EditPopup") {
      copyLink.disabled = !selected()[0]?.messageId;
    }
    if (popup.id == "messageMenuPopup") {
      const onCard = cardHdr();
      const hdrs = cardStateHdrs(onCard, selected());
      const unread = hdrs.some(h => !h.isRead);
      const junk = hdrs.length == 1 && hdrs[0].getStringProperty("junkscore") == Ci.nsIJunkMailPlugin.IS_SPAM_SCORE;
      const set = (id, on) => {
        const el = $(id);
        if (el) {
          hide(el, !on);
        }
      };
      set("markReadMenuItem", unread);
      set("markUnreadMenuItem", !unread);
      set("menu_markAsJunk", !junk);
      set("menu_markAsNotJunk", junk);
      // „Reply“ für Mails, „Reply to Sender“ zeigt Thunderbird nur bei Newsgroups
      if (!$("replySenderMainMenu")?.hidden && !$("replyMainMenu")?.hidden) {
        hide($("replySenderMainMenu"), true);
      }
      const star = $("markFlaggedMenuItem");
      if (star) {
        starState ??= [star, star.getAttribute("type")]; // (Beschriftung stellt relabeled zurück)
        star.removeAttribute("type");
        star.setAttribute("label", tr(hdrs[0]?.isFlagged ? "Remove Star" : "Star"));
      }
      // „Erinnern“ hat für eine einzelne Karte keinen Weg (im Kontextmenü der Karte ausgeblendet): grau, nie die Liste
      remind.disabled = !!onCard || !Remind.canRemind(hdrs);
      getMail.disabled = false;
    }
    // aktiver Bereich mit Häkchen (wie das aktive Fenster im Fenster-Menü)
    for (const x of spaces) {
      const button = $(x.dataset.space);
      x.hidden = !button || button.hidden;
      if (x.dataset.space == "chatButton") {
        // fünfter Bereich: bei „keiner“ ausblenden, bei Website/Erweiterung deren Name
        const mode = doc.documentElement.getAttribute("mc-fifth");
        if (mode == "none") {
          x.hidden = true;
        }
        x.setAttribute("label", ["addon", "web"].includes(mode) && button?.title ? button.title : tr("Chat"));
      }
      if (button?.classList.contains("current")) {
        x.setAttribute("checked", "true");
      } else {
        x.removeAttribute("checked");
      }
    }
    tidy(popup);
  };
  doc.addEventListener("popupshowing", onShowing);
  sweep();
  for (const popup of [...managed, msgPopup, troublePopup, textPopup]) {
    tidy(popup);
  }
  restorers.push(() => {
    doc.removeEventListener("popupshowing", onShowing);
    for (const [el, hidden] of offState) {
      el.hidden = hidden;
    }
    if (starState) {
      const [star, type] = starState;
      if (type != null) {
        star.setAttribute("type", type);
      }
    }
    for (const [el, type] of toggleState) {
      if (type != null) {
        el.setAttribute("type", type);
      }
    }
    for (const [el, label, l10n, key] of relabeled) {
      if (label != null) {
        el.setAttribute("label", label);
      }
      if (l10n) {
        el.setAttribute("data-l10n-id", l10n);
      }
      if (key) {
        el.setAttribute("accesskey", key);
      }
    }
    // nur zurück, was noch im Fenster steht: eigene Einträge (halo.spaces im Help-Menü) haben ihre Rücksetzer
    // schon entfernt; zurückgesetzt blieben sie nach einem Update ohne Neustart mit dem Code der alten Version
    // stehen (mit 3.34.0 kopierte „Recommend“ so nur den Text, bis zum Neustart)
    for (const [el, parent, next] of moved.reverse()) {
      if (el.isConnected) {
        parent?.insertBefore(el, next?.parentNode == parent ? next : null);
      }
    }
    created.forEach(e => e.remove());
    delete bar.__mcMenubar;
  });
}

// Thunderbirds Menüs „Progress“ (Kontextmenü der Aufgabenliste, Menü Tasks,
// Pfeil am Erledigt-Knopf) heißen „Status“ und zeigen statt der Prozentstufen
// die Zustände wie Liste und Kanban, dazu „Cancelled“ (designer 22.12.2026,
// D1). Mehrere gewählte Aufgaben ändern sich in einem Rückgängig-Schritt. Nur
// in einer als Tab geöffneten Aufgabe bleibt Thunderbirds Menü, es gilt dort dem Tab
function hookTaskStageMenus(win, restorers) {
  const doc = win.document;
  const root = doc.documentElement;
  const popups = [...doc.querySelectorAll('menupopup[is="calendar-task-progress-menupopup"]')];
  if (root.__mcStageMenus || !popups.length) {
    return;
  }
  root.__mcStageMenus = true;
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const selected = () => {
    try {
      return win.getSelectedTasks?.() || [];
    } catch {
      return [];
    }
  };
  const writable = task => {
    try {
      return cal.acl.isCalendarWritable(task.calendar) && cal.acl.userCanModifyItem(task);
    } catch {
      return false;
    }
  };
  // k: 0–2 Stufe, 3 abgesagt
  const stageOf = t => (isTaskCancelled(t) ? 3 : taskStage(t));
  const setStage = async k => {
    const tasks = selected().filter(t => writable(t) && stageOf(t) != k);
    if (!tasks.length) {
      return;
    }
    // (wie archiveTasks: Batch bis alle gespeichert sind, über die Speicher-Reihe)
    win.startBatchTransaction?.();
    try {
      const results = await Promise.allSettled(tasks.map(task => saveTaskChange(win, task, cur => {
        if (!cur || stageOf(cur) == k) {
          return null;
        }
        const item = cur.clone();
        if (k == 3) {
          setTaskCancelled(item);
        } else {
          setTaskStage(item, k);
        }
        return { item, old: cur, calendar: item.calendar };
      })));
      for (const r of results) {
        if (r.status == "rejected") {
          log("task stage menu error", r.reason);
        }
      }
    } finally {
      win.endBatchTransaction?.();
    }
  };
  const inTaskTab = () => win.gTabmail?.currentTabInfo?.mode?.type == "calendarTask";
  const labels = [...TASK_STAGES.map(([, label]) => label), "Cancelled"];
  const onShowing = event => {
    const popup = event.currentTarget;
    if (event.target != popup) {
      return;
    }
    let items = [...popup.querySelectorAll(":scope > menuitem.mc-stage")];
    if (!items.length) {
      items = labels.map((label, k) => {
        const m = doc.createXULElement("menuitem");
        m.className = `mc-stage mc-stage-${k}`;
        m.setAttribute("type", "checkbox");
        m.setAttribute("label", tr(label));
        m.addEventListener("command", () => setStage(k));
        return m;
      });
      popup.prepend(...items);
    }
    const tab = inTaskTab();
    for (const m of popup.querySelectorAll(':scope > menuitem[command^="calendar_percentComplete-"]')) {
      m.hidden = !tab;
    }
    const tasks = selected();
    const k0 = tasks.length ? stageOf(tasks[0]) : -1;
    const same = tasks.every(t => stageOf(t) == k0);
    items.forEach((m, k) => {
      m.hidden = tab;
      m.toggleAttribute("checked", same && k == k0);
    });
  };
  const menus = [];
  for (const popup of popups) {
    popup.addEventListener("popupshowing", onShowing);
    const menu = popup.parentElement;
    if (menu?.localName == "menu" && menu.hasAttribute("data-l10n-id")) {
      menus.push([menu, menu.getAttribute("data-l10n-id")]);
      menu.removeAttribute("data-l10n-id");
      menu.removeAttribute("accesskey");
      menu.setAttribute("label", tr("Status"));
    }
  }
  restorers?.push(() => {
    delete root.__mcStageMenus;
    for (const popup of popups) {
      popup.removeEventListener("popupshowing", onShowing);
      popup.querySelectorAll(":scope > menuitem.mc-stage").forEach(m => m.remove());
      popup.querySelectorAll(":scope > menuitem[command]").forEach(m => (m.hidden = false));
    }
    for (const [menu, id] of menus) {
      menu.setAttribute("data-l10n-id", id); // (Fluent setzt Text und Kürzel wieder)
    }
  });
}

function hookTaskView(win, restorers) {
  const doc = win.document;
  const details = doc.getElementById("calendar-task-details-container");
  const splitter = doc.getElementById("calendar-task-view-splitter");
  if (!details || !splitter || splitter.__mcTaskView) {
    return;
  }
  splitter.__mcTaskView = true;
  const apply = () => {
    try {
      applyTaskView(win);
    } catch (e) {
      log("task view error", e);
    }
  };
  // Kartenansicht (Details rechts): Ziehen am Teiler selbst – Thunderbirds
  // Teiler rechnet weiter mit Liste und Details untereinander und zog
  // verkehrt herum. Die Liste bleibt wie die Mailliste zwischen Mindest- und
  // Höchstbreite, Doppelklick stellt die Standardbreite her
  const listOf = () => doc.getElementById(doc.documentElement.hasAttribute("mc-task-list") ? "mcTaskCards" : "calendar-task-tree");
  const setListWidth = want => {
    const list = listOf()?.getBoundingClientRect();
    const box = details.parentElement.getBoundingClientRect();
    if (!list?.width || !box.width) {
      return;
    }
    const lw = Math.max(TASK_LIST_MIN, Math.min(TASK_LIST_MAX, want));
    // Details nehmen den Rest (Teiler 1 px), aber nie unter 300 px
    const dw = Math.max(300, Math.round(box.right - list.left - lw - 1));
    details.style.width = `${dw}px`;
    return dw;
  };
  const onSideDown = event => {
    if (event.button != 0 || !doc.documentElement.hasAttribute("mc-task-side")) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const list = listOf()?.getBoundingClientRect();
    if (!list?.width) {
      return;
    }
    const rtl = win.getComputedStyle(details).direction == "rtl" ? -1 : 1;
    const x0 = event.screenX, w0 = list.width;
    details.__mcDragging = true;
    // „+“ und die Aktionsknöpfe rechts davon stehen über den Details – sie
    // folgen dem Teiler (die Ausrichtung beobachtet die Liste nicht)
    const move = e => {
      setListWidth(w0 + (e.screenX - x0) * rtl);
      enhancer?.sideEdgeUpdaters?.forEach(fn => fn());
    };
    const up = () => {
      win.removeEventListener("mousemove", move, true);
      win.removeEventListener("mouseup", up, true);
    };
    win.addEventListener("mousemove", move, true);
    win.addEventListener("mouseup", up, true);
  };
  const onSideDbl = event => {
    if (!doc.documentElement.hasAttribute("mc-task-side")) {
      return;
    }
    event.preventDefault();
    const wd = setListWidth(Services.prefs.getIntPref(LIST_WIDTH_PREF, LIST_WIDTH_DEFAULT));
    if (wd) {
      Services.prefs.setIntPref(TASK_DETAILS_WIDTH_PREF, wd);
      details.__mcDragged = true;
      enhancer?.offsetUpdaters?.forEach(fn => fn());
    }
  };
  splitter.addEventListener("mousedown", onSideDown, true);
  splitter.addEventListener("dblclick", onSideDbl, true);
  // Greifzone in der Toolbar-Zeile (#mcTopGrip): derselbe Weg; preventDefault am „pointerdown“ unterdrückte dort
  // die Mausereignisse, denen das Ziehen folgt
  win.__mcTaskSideDown = event => onSideDown({ button: event.button, screenX: event.screenX, preventDefault() {}, stopPropagation() {} });
  // Breite der Details merken, wenn der Teiler in der Kartenansicht gezogen
  // wurde; die neue Listenbreite gilt dann wie im Adressbuch auch für die Mail
  // (__mcDragged liest die Ausrichtung der Toolbar)
  const onDown = () => (details.__mcDragging = true);
  const onUp = () => win.setTimeout(() => {
    if (!details.__mcDragging) {
      return;
    }
    delete details.__mcDragging;
    if (doc.documentElement.hasAttribute("mc-task-side")) {
      const wd = Math.round(details.getBoundingClientRect().width);
      if (wd >= 300) {
        Services.prefs.setIntPref(TASK_DETAILS_WIDTH_PREF, wd);
        details.__mcDragged = true;
      }
    }
  }, 0);
  splitter.addEventListener("mousedown", onDown);
  splitter.addEventListener("mouseup", onUp);
  win.addEventListener("mouseup", onUp, true);
  const ro = new win.ResizeObserver(() => apply());
  ro.observe(details.parentElement);
  const prefObs = () => {
    apply();
    syncTaskListFilter(win);
  };
  Services.prefs.addObserver(TASK_VIEW_PREF, prefObs);
  // geschlossenes Hauptfenster: gleich austragen, nicht erst beim Deaktivieren
  win.addEventListener("unload", () => Services.prefs.removeObserver(TASK_VIEW_PREF, prefObs), { once: true });
  apply();
  restorers?.push(() => {
    ro.disconnect();
    splitter.removeEventListener("mousedown", onSideDown, true);
    splitter.removeEventListener("dblclick", onSideDbl, true);
    splitter.removeEventListener("mousedown", onDown);
    splitter.removeEventListener("mouseup", onUp);
    win.removeEventListener("mouseup", onUp, true);
    Services.prefs.removeObserver(TASK_VIEW_PREF, prefObs);
    delete splitter.__mcTaskView;
    delete win.__mcTaskSideDown;
    // Tabelle wiederherstellen (Spalten, Details unten), die Wahl bleibt gemerkt
    applyTaskView(win, "table");
  });
}

// Fenstertitel einer Rückfrage leeren, wenn er die sichtbare Überschrift
// (#infoTitle) wiederholt; gibt true zurück, wenn er geleert wurde
function dropRepeatedTitle(w) {
  const doc = w.document;
  const head = doc.getElementById("infoTitle");
  const same = (a, b) => a.replace(/\s+/g, " ").trim() == b.replace(/\s+/g, " ").trim();
  if (!head || head.hidden || !doc.title || !same(head.textContent, doc.title)) {
    return false;
  }
  doc.title = "";
  return true;
}

// Erledigte Aufgaben wieder öffnen: erst kurz nachfragen (Karte wie die
// übrigen Rückfragen), dann wie neu – nicht erledigt, 0 %, ohne Erledigt-Datum.
// Über Thunderbirds Transaktion, damit Rückgängig geht
// (eigene Funktion: der Test ersetzt sie, Marionette schlösse den Dialog selbst)
var confirmReopen = async (win, n) => {
  const flags = Services.prompt.BUTTON_POS_0 * Services.prompt.BUTTON_TITLE_IS_STRING +
    Services.prompt.BUTTON_POS_1 * Services.prompt.BUTTON_TITLE_CANCEL;
  const result = await Services.prompt.asyncConfirmEx(win.browsingContext.top, Services.prompt.MODAL_TYPE_WINDOW,
    n == 1 ? tr("Reopen task?") : tr("Reopen {n} tasks?", { n }),
    tr("The task will be open again, as if it were new."), flags, tr("Reopen"), null, null, null, false);
  return result.getProperty("buttonNumClicked") == 0;
};
// Rückfrage „Delete“ einer Liste (Karte wie die übrigen Rückfragen); Ergebnis
// wie Thunderbirds confirmEx: 0 = erster Knopf, 1 = Abbrechen, 2 = „Delete“
// bei „both“ (eigene Funktion: der Test ersetzt sie, Marionette schlösse den
// Dialog selbst)
var confirmDeleteList = async (win, kind, text) => {
  const P = Services.prompt;
  let flags = P.BUTTON_POS_0 * P.BUTTON_TITLE_IS_STRING + P.BUTTON_POS_1 * P.BUTTON_TITLE_CANCEL;
  if (kind == "delete") {
    flags += P.BUTTON_DELAY_ENABLE;
  } else if (kind == "both") {
    flags += P.BUTTON_POS_2 * P.BUTTON_TITLE_IS_STRING;
  }
  const result = await P.asyncConfirmEx(win.browsingContext.top, P.MODAL_TYPE_WINDOW, tr("Delete List"), text, flags,
    tr(kind == "delete" ? "Delete" : "Unsubscribe"), null, kind == "both" ? tr("Delete") : null, null, false);
  return result.getProperty("buttonNumClicked");
};
// Rückfrage „Kontakt löschen“ mit mitgelöschten Dubletten (eigene Funktion:
// der Test ersetzt sie, Marionette schlösse den Dialog selbst); true = löschen
var confirmDeleteContacts = async (win, title, text) =>
  Services.prompt.confirmEx(win, title, text, Ci.nsIPromptService.STD_YES_NO_BUTTONS, null, null, null, null, {}) === 0;
// Zustand einer Aufgabe über den Standard-Status (RFC 5545): 0 offen, 1 in
// Arbeit, 2 erledigt. Prozentwerte anderer Programme zählen beim Lesen mit
// (auch NEEDS-ACTION mit 30 % ist „in Arbeit“)
function taskStage(task) {
  if (task.isCompleted || task.status == "COMPLETED" || task.percentComplete >= 100) {
    return 2;
  }
  return task.status == "IN-PROCESS" || task.percentComplete > 0 ? 1 : 0;
}

// Die drei Zustände in der Oberfläche statt Prozent (Maintainer 11.11.2026,
// Fortschrittsbalken „Durch drei Zustände ersetzen“): [Kennung, Text] je
// Stufe von taskStage – Karte, Kanban-Spalten, Detailzeile und Menü „Status“
const TASK_STAGES = [["open", "Open|tasks"], ["progress", "In Progress"], ["done", "Completed"]];
// abgesagt (und nicht erledigt): steht grau unter Completed (designer
// 22.12.2026, D5), die gespeicherten Werte bleiben unverändert
const isTaskCancelled = task => task?.status == "CANCELLED" && !task.isCompleted;
// Stufe für die Anzeige: Abgesagte zählen zu Completed (taskStage gäbe 0 oder 1)
const taskShownStage = task => (isTaskCancelled(task) ? 2 : taskStage(task));

// Zustand setzen (auf einer Kopie): geschrieben werden nur erlaubte Werte.
// „In Arbeit“ behält einen Prozentwert unter 100, sonst 50 % – Thunderbirds
// Filter erkennt „in Arbeit“ nur an einem Wert über 0
function setTaskStage(item, k) {
  if (k == 2) {
    item.isCompleted = true;
    return;
  }
  const pct = item.isCompleted ? 0 : item.percentComplete || 0;
  item.isCompleted = false; // (entfernt STATUS, PERCENT-COMPLETE und COMPLETED)
  item.status = k == 1 ? "IN-PROCESS" : "NEEDS-ACTION";
  if (k == 1) {
    item.percentComplete = pct > 0 && pct < 100 ? pct : 50;
  }
}

// Absagen behält einen Prozentwert unter 100 (auch zuvor erledigt: erst
// „nicht erledigt“, sonst bliebe die Aufgabe über Datum und 100 % erledigt)
function setTaskCancelled(item) {
  const pct = item.percentComplete;
  item.isCompleted = false;
  item.status = "CANCELLED";
  if (pct > 0 && pct < 100) {
    item.percentComplete = pct;
  }
}

async function reopenTasks(win, tasks) {
  const done = tasks.filter(t => t?.isCompleted);
  if (!done.length) {
    return false;
  }
  if (!await confirmReopen(win, done.length)) {
    return true;
  }
  if (typeof win.doTransaction != "function") {
    // (Fenster ohne Thunderbirds Transaktion: wie bisher direkt)
    for (const task of done) {
      try {
        const copy = task.clone();
        copy.isCompleted = false;
        copy.percentComplete = 0;
        copy.completedDate = null;
        await task.calendar.modifyItem(copy, task);
      } catch (e) {
        log("reopen task error", e);
      }
    }
    return true;
  }
  // (über die Speicher-Reihe, auf frischem Stand: eine Änderung davor geht nicht verloren)
  await Promise.all(done.map(task => saveTaskChange(win, task, cur => {
    if (!cur?.isCompleted) {
      return null; // inzwischen gelöscht oder schon offen
    }
    const copy = cur.clone();
    copy.isCompleted = false;
    copy.percentComplete = 0;
    copy.completedDate = null;
    return { item: copy, old: cur, calendar: copy.calendar };
  }).catch(e => log("reopen task error", e))));
  return true;
}

// Aufgaben archivieren bzw. zurückholen (on = true/false): Merkmal setzen oder
// entfernen, als eine rückgängig machbare Änderung; bei Serien die ganze Serie.
// Schreibgeschützte Listen bleiben unverändert. Ergebnis: Anzahl geänderter Aufgaben
async function archiveTasks(win, tasks, on) {
  const seen = new Set();
  const jobs = [];
  let n = 0;
  win.startBatchTransaction?.();
  try {
    for (const task of tasks || []) {
      const item = task?.parentItem || task;
      if (!item?.isTodo?.() || seen.has(item.hashId) || isTaskArchived(item) == on || item.calendar?.readOnly) {
        continue;
      }
      seen.add(item.hashId);
      const change = cur => {
        if (!cur || isTaskArchived(cur) == on || cur.calendar?.readOnly) {
          return null;
        }
        const copy = cur.clone();
        if (on) {
          copy.setProperty(TASK_ARCHIVED_PROP, "1");
        } else {
          copy.deleteProperty(TASK_ARCHIVED_PROP);
          // (U13bA) Verpasstes nicht nachholen: alles bis jetzt gilt als bestätigt, Künftiges meldet sich wieder
          // (ohne Zone als zweiten Wert: sonst nähme Thunderbird die örtliche Uhrzeit wörtlich als UTC)
          const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
          copy.alarmLastAck = cal.dtz.jsDateToDateTime(new Date());
        }
        return { item: copy, old: cur, calendar: copy.calendar };
      };
      // (über die Speicher-Reihe: eine Änderung davor, z. B. Complete, geht nicht verloren, ein Fehler wird gezählt)
      jobs.push(typeof win.doTransaction == "function"
        ? saveTaskChange(win, item, change)
        : Promise.resolve().then(() => item.calendar.modifyItem(change(item).item, item)));
    }
    for (const r of await Promise.allSettled(jobs)) {
      if (r.status == "fulfilled") {
        n++;
      } else {
        log("archive task error", r.reason);
      }
    }
  } finally {
    win.endBatchTransaction?.();
  }
  return n;
}

// Archivieren im Bereich Aufgaben wie im Mail-Bereich: Eintrag „Archive“ im
// Kontextmenü der Aufgaben (bei lauter archivierten „Unarchive“), Taste A in
// der Liste. Archivierte Aufgaben zeigt nur die Ansicht „Archived“ – auch die
// Today-Pane und alle übrigen Aufgabenlisten (Thunderbirds calFilter) lassen
// sie weg, so stehen sie auch im Kanban-Board nicht mehr unter „Completed“
function hookTaskArchive(win, restorers) {
  const doc = win.document;
  const proto = win.calFilter?.prototype;
  const menu = doc.getElementById("taskitem-context-menu");
  if (!proto?.propertyFilter || proto.__mcArchive || !menu) {
    return;
  }
  const origFilter = proto.propertyFilter;
  proto.propertyFilter = function (item) {
    const result = origFilter.call(this, item);
    return result && (!isTaskArchived(item) || !!this.mFilterProperties?.onfilter?.mcArchived);
  };
  proto.__mcArchive = true;
  const selected = () => {
    try {
      return win.getSelectedTasks?.() || [];
    } catch {
      return [];
    }
  };
  const run = tasks => {
    const action = archiveAction(tasks.map(t => isTaskArchived(t?.parentItem || t)));
    if (action) {
      archiveTasks(win, tasks, action == "archive").catch(e => log("archive tasks", e));
    }
  };
  const item = doc.createXULElement("menuitem");
  item.id = "mcTaskContextArchive";
  item.addEventListener("command", () => run(selected()));
  const anchor = doc.getElementById("calendar-context-markcompleted");
  if (anchor?.parentNode == menu) {
    anchor.after(item);
  } else {
    menu.append(item);
  }
  const onShowing = event => {
    if (event.target != menu) {
      return;
    }
    const tasks = selected();
    const action = archiveAction(tasks.map(t => isTaskArchived(t?.parentItem || t)));
    item.hidden = !action;
    item.setAttribute("label", tr(action == "unarchive" ? "Unarchive" : "Archive"));
    item.disabled = tasks.every(t => (t?.parentItem || t)?.calendar?.readOnly);
  };
  menu.addEventListener("popupshowing", onShowing);
  // Taste A wie im Mail-Bereich (ohne Umschalt- und Befehlstasten)
  const tree = doc.getElementById("calendar-task-tree");
  const onKey = event => {
    if (!isArchiveKey(event)) {
      return;
    }
    const tasks = tree.selectedTasks || [];
    if (tasks.length) {
      event.preventDefault();
      event.stopPropagation();
      run(tasks);
    }
  };
  tree?.addEventListener("keydown", onKey);
  // für den automatischen Test
  win.__mcArchiveTasks = (tasks, on) => archiveTasks(win, tasks, on);
  restorers?.push(() => {
    proto.propertyFilter = origFilter;
    delete proto.__mcArchive;
    menu.removeEventListener("popupshowing", onShowing);
    tree?.removeEventListener("keydown", onKey);
    item.remove();
    delete win.__mcArchiveTasks;
  });
}

// Kartenansicht der Aufgaben wie die Mail-Karten: Thunderbirds Liste (XUL-Baum)
// kann keine zweizeiligen, runden Zeilen – darüber liegt deshalb eine eigene
// Liste aus Karten (Kreis + Titel, darunter Fälligkeit, Kalender, Kategorien).
// Auswahl, Tastatur, Kontextmenü und Befehle bleiben bei Thunderbirds Liste
// (sie behält den Fokus und liegt unsichtbar darunter); die Karten zeigen nur
// deren Inhalt und Auswahl und geben Klicks an sie weiter.
// Aufgaben: Detailspalte wie das Info-Fenster von Apple Erinnerungen – Titel
// und Notiz (Thunderbirds Elemente) als hellgraue Kopfkarte, darunter
// Abschnitte „Date & Time“, „Organisation“, Priorität/Fortschritt und „Place“
// als graue Gruppen: feines Symbol, Bezeichnung links, Wert rechts, leer grau
// „None“. Nur Anzeige (Bearbeiten weiter per Doppelklick bzw. Menüs);
// Thunderbirds Zeilen bleiben im Dokument, das CSS blendet sie aus
// Die Ansicht einer Aufgabe (Kopfkarte, Abschnitte, Bearbeiten in Ort und Stelle)
// läuft in der Detailspalte des Hauptfensters und – mit `solo` (tree: Objekt mit
// currentTask, close: schließt das Fenster) – im eigenen Aufgabenfenster
// (openTaskWindow), das dieselben Elemente nachbaut. Rückgabe bei solo: refresh()
// Antwort der Rückfrage bei Vorkommen (Thunderbirds calendar-occurrence-prompt):
// 1 nur dieses Vorkommen, 3 alle (die Serie), 0 Abbrechen; 2 („dieses und alle
// folgenden“) blendet Thunderbird aus und führt es nicht aus – gilt als Abbrechen
function occurrenceScope(answer) {
  return answer == 1 ? "occurrence" : answer == 3 ? "series" : null;
}

// Umfang einer Änderung in den Aufgaben-Details: "series", "occurrence" oder "ask" (Rückfrage).
// closing: das Fenster schließt gerade – dann nie fragen, nur dieses Vorkommen speichern
function saveScope(series, occurrence, closing, isOccurrence) {
  if (series) {
    return "series";
  }
  return occurrence || closing || !isOccurrence ? "occurrence" : "ask";
}

// Datum der Serie, wenn bei „Alle Vorkommen“ das Datum eines Vorkommens geändert
// wurde (Wanduhrzeiten in ms): wie Apple um dieselbe Spanne verschoben statt auf
// den Tag des Vorkommens gesetzt; entfernt bleibt entfernt, fehlte es (bei der
// Serie oder dem Vorkommen), gilt der neue Wert
function shiftSeriesTime(series, occOld, occNew) {
  if (occNew == null) {
    return null;
  }
  if (series == null || occOld == null) {
    return occNew;
  }
  return series + (occNew - occOld);
}

// Thunderbird-Datum als Date mit denselben Feldern in Thunderbirds Zeitzone (Anzeige und
// Eingabefelder der Aufgaben; nicht derselbe Zeitpunkt, siehe wallDate). cal wird übergeben,
// es gibt es nur innerhalb der Funktionen
function zoneDate(cal, dt) {
  return wallDate(dt.isDate ? dt : dt.getInTimezone(cal.dtz.defaultTimezone));
}
// jetzt, nach der Uhr in Thunderbirds Zeitzone
function zoneNow(cal) {
  return wallDate(cal.dtz.now());
}
// zurück: die Felder eines solchen Date als Thunderbird-Datum in Thunderbirds Zeitzone
function fromZoneDate(cal, js, isDate) {
  const dt = cal.createDateTime();
  dt.resetTo(js.getFullYear(), js.getMonth(), js.getDate(), isDate ? 0 : js.getHours(), isDate ? 0 : js.getMinutes(), 0,
    isDate ? cal.dtz.floating : cal.dtz.defaultTimezone);
  dt.isDate = isDate;
  return dt;
}

// Wiederholung ohne Start und Fälligkeit bricht Thunderbirds Berechnung des nächsten
// Vorkommens ab (und damit das Einlesen der Aufgaben des Kalenders). Nach dem Ändern
// einer Aufgabe: "ok" (nichts zu tun), "drop" (Serie: Wiederholung entfernen, es bleibt
// eine einzelne Aufgabe ohne Datum) oder "refuse" (ein einzelnes Vorkommen darf nicht
// ohne beide Daten bleiben)
function datelessFix(recurring, isOccurrence, hasStart, hasDue) {
  if (!recurring || hasStart || hasDue) {
    return "ok";
  }
  return isOccurrence ? "refuse" : "drop";
}

// Wiederholung einer Aufgabe nur mit Fälligkeit: Thunderbird gibt jedem Vorkommen das Datum
// als Start und eine eigene Fälligkeit nur bei Start und Fälligkeit; ohne Start bliebe die
// erste Fälligkeit an allen Vorkommen (alle überfällig). "copyDue": Start auf die Fälligkeit
// setzen (wie Thunderbirds Fenster), sonst "ok"
function repeatStartFix(hasStart, hasDue) {
  return !hasStart && hasDue ? "copyDue" : "ok";
}

// Umschalter „Event | Task“ im großen Dialog, Aufgabe › Termin: Beginn ist der Start der Aufgabe, sonst ihre
// Fälligkeit; die Fälligkeit wird nur dann das Ende, wenn sie nach dem Start liegt (sonst Thunderbirds Vorgabe)
function eventSpanOfTask(entry, due) {
  return { start: entry || due || null, end: entry && due && due.compare(entry) > 0 ? due : null };
}

// Die eine schlichte Regel einer Wiederholung (kein Zusatztermin daneben, je Angabe höchstens ein Wochentag,
// Monatstag usw.), sonst null: nur sie zeigt „Repeat“ als „Every week“ usw., alles andere als „Custom“.
// rules: Einträge der Wiederholung ohne die gestrichenen Vorkommen
function repeatPlain(rules) {
  const r = rules.length == 1 ? rules[0] : null;
  if (!r || typeof r.interval != "number") {
    return null; // (ein Zusatztermin hat keinen Abstand)
  }
  const many = ["BYDAY", "BYMONTHDAY", "BYMONTH", "BYYEARDAY", "BYWEEKNO", "BYSETPOS"].some(part => {
    try {
      return (r.getComponent?.(part) || []).length > 1;
    } catch {
      return false; // gewollt: Angabe passt nicht zur Art der Regel
    }
  });
  return many ? null : r;
}

// Neue schlichte Regel in die vorhandene Wiederholung der Serie it: nur die Regel(n) werden getauscht; geänderte
// (z. B. erledigte) und gestrichene Vorkommen sowie Zusatztermine bleiben (wie Thunderbirds Dialog). Das Ende der
// bisherigen Regel (bis Datum bzw. Anzahl) geht mit. make(text): Regel aus iCalendar-Text; Info: Klasse CalRecurrenceInfo
function swapRepeatRule(it, type, make, Info) {
  const info = it.recurrenceInfo ? it.recurrenceInfo.clone() : new Info(it);
  const rule = make(`RRULE:FREQ=${type}`);
  // (getRecurrenceItems gibt Thunderbirds eigene Liste heraus: von hinten löschen)
  const items = info.getRecurrenceItems();
  let old = null;
  for (let i = items.length - 1; i >= 0; i--) {
    if (!items[i].isNegative && typeof items[i].interval == "number") {
      old = items[i];
      info.deleteRecurrenceItemAt(i);
    }
  }
  if (old?.isFinite) {
    if (old.isByCount) {
      rule.count = old.count;
    } else if (old.untilDate) {
      rule.untilDate = old.untilDate.clone();
    }
  }
  info.insertRecurrenceItemAt(rule, 0);
  info.item = it;
  it.recurrenceInfo = info;
}

// Aufgabe mit Wiederholung, aber ohne Start und Fälligkeit (recurrenceStartDate fehlt):
// Thunderbirds getNextOccurrence bricht dann ab, also gar nicht erst aufrufen
function datelessSeries(item) {
  return !!(item && item.recurrenceInfo && !item.recurrenceStartDate);
}

// Änderungen an derselben Aufgabe nacheinander speichern: Bis ein langsamer Server
// geantwortet hat, zeigt die Liste noch den alten Stand; eine zweite Änderung auf dieser
// Grundlage nähme die erste zurück (oder löste eine falsche Konfliktfrage aus). Je Aufgabe
// (id, für alle Fenster und Listen gemeinsam) eine Kette mit dem Kalender, in dem sie
// zuletzt lag – „Move to List“ kann noch laufen
const TASK_SAVES = new Map();
// so lange wartet die nächste Änderung höchstens auf eine Antwort des Servers
const TASK_SAVE_WAIT_MS = 30000;

// job(calendar, waited) läuft, sobald die vorige Änderung fertig, gescheitert oder
// waitMs ohne Antwort ist; gibt er einen Kalender zurück, liegt die Aufgabe ab dann dort.
// Rückgabe: Versprechen dieses Auftrags (auch sein Fehler)
function queueTaskSave(id, calendar, job, waitMs = TASK_SAVE_WAIT_MS) {
  const chain = TASK_SAVES.get(id) || { calendar, tail: null };
  const waited = !!chain.tail;
  let timer = null;
  const run = async () => {
    const moved = await job(chain.calendar, waited);
    if (moved) {
      chain.calendar = moved;
    }
  };
  // (die Frist zählt ab dem Beginn des Auftrags, nicht ab dem Einreihen)
  let giveUp;
  const expired = new Promise(resolve => (giveUp = resolve));
  const start = () => {
    timer = setTimeout(giveUp, waitMs);
    return run();
  };
  const done = waited ? chain.tail.then(start) : start();
  const tail = Promise.race([done.catch(() => {}), expired]).then(() => {
    clearTimeout(timer);
    if (chain.tail == tail) {
      TASK_SAVES.delete(id);
    }
  });
  chain.tail = tail;
  TASK_SAVES.set(id, chain);
  return done;
}

// Frischer Stand einer Aufgabe aus ihrem Kalender; null, wenn sie inzwischen gelöscht ist.
// Vorkommen einer Serie: dasselbe Vorkommen der frischen Serie (wurde die Serie seither
// verschoben, um dieselbe Spanne wie Thunderbirds Ausnahmen); ist aus der Serie eine
// einzelne Aufgabe geworden, diese
async function currentTaskState(task, calendar) {
  const fresh = await calendar.getItem(task.id);
  if (!fresh || !task.recurrenceId || !fresh.recurrenceInfo) {
    return fresh || null;
  }
  const info = fresh.recurrenceInfo;
  let rid = task.recurrenceId;
  const from = task.parentItem?.recurrenceStartDate, to = fresh.recurrenceStartDate;
  if (from && to && from.isDate != to.isDate) {
    // (ganztägig ein- oder ausgeschaltet: ganze Tage zählen, Uhrzeit der Serie)
    const day = dt => {
      const x = dt.clone();
      x.isDate = true;
      return x;
    };
    rid = day(rid.isDate ? rid : rid.getInTimezone(from.timezone));
    rid.addDuration(day(to).subtractDate(day(from)));
    if (!to.isDate) {
      rid.isDate = false;
      rid.timezone = to.timezone;
      rid.hour = to.hour;
      rid.minute = to.minute;
      rid.second = to.second;
    }
  } else if (from && to && from.compare(to) != 0) {
    // (gerechnet wie Thunderbirds onStartDateChange, damit vorhandene Ausnahmen passen)
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const diff = to.getInTimezone(cal.dtz.UTC).subtractDate(from.getInTimezone(cal.dtz.UTC));
    rid = (rid.isDate ? rid : rid.getInTimezone(to.timezone)).clone();
    rid.addDuration(diff);
  }
  if (info.getRecurrenceItems().some(x => x.isNegative && x.date?.compare(rid) == 0)) {
    return null;
  }
  return info.getOccurrenceFor(rid) || null;
}

// Eine Änderung an einer Aufgabe speichern: der Reihe nach und immer auf dem frischen Stand.
// change(stand) gibt { item, old, calendar } für Thunderbirds Transaktion oder null (nichts
// zu speichern); stand ist null, wenn die Aufgabe inzwischen gelöscht ist
function saveTaskChange(win, task, change) {
  // (gleich merken: das Aufgabenfenster kann schon zu sein, wenn der Auftrag an die Reihe kommt)
  const commit = win.doTransaction;
  return queueTaskSave(task.id, task.calendar, async (calendar, waited) => {
    let state;
    try {
      state = await currentTaskState(task, calendar);
    } catch (e) {
      // (nicht lesbar: der gezeigte Stand – nur, wenn keine eigene Änderung davor lag, die er nicht kennt)
      if (waited) {
        throw e;
      }
      log("task fresh state error", e);
      state = task;
    }
    const next = change(state);
    if (!next) {
      return null;
    }
    await commit("modify", next.item, next.calendar, next.old, null);
    return next.calendar;
  });
}

// Erinnerung am Inhalt wiedererkennen (Aktion, Bezug, Abstand bzw. fester Zeitpunkt)
const alarmKey = a => [a.action, a.related, a.offset ? a.offset.inSeconds : a.alarmDate?.icalString].join("|");

// Nur die sichtbare Erinnerung ersetzen (next null: entfernen), die übrigen bleiben. shown ist die beim Öffnen
// des Menüs sichtbare, chosen die seither aus diesem Stand gewählten (null: entfernt) – so ergibt eine zweite
// Wahl auf demselben alten Stand keine doppelte. Die neue steht an der Stelle der alten, bleibt also sichtbar
function swapAlarm(alarms, shown, chosen, next) {
  let at = -1;
  for (const want of [shown, ...[...chosen].reverse()]) {
    if (want == null) {
      break;
    }
    at = alarms.findIndex(a => alarmKey(a) == want);
    if (at >= 0) {
      break;
    }
  }
  const rest = alarms.filter((a, i) => i != at && !(next && alarmKey(a) == alarmKey(next)));
  if (next) {
    rest.splice(Math.max(at, 0), 0, next);
  }
  return rest;
}

// Zustand (setTaskStage) als Änderung für saveTaskChange
const stageChange = k => old => {
  if (!old) {
    return null;
  }
  const item = old.clone();
  setTaskStage(item, k);
  return { item, old, calendar: item.calendar };
};

// Schon beschädigte Serien (Wiederholung ohne Datum) vertragen: bricht Thunderbirds
// Ausdehnung der Vorkommen ab, zeigt die Liste die Aufgabe unausgedehnt als einzelne,
// statt dass alle Aufgaben des Kalenders fehlen
function hookTaskSeriesGuard(win, restorers) {
  const proto = win.calFilter?.prototype;
  if (!proto?.getOccurrences || proto.__mcSeriesGuard) {
    return;
  }
  const orig = proto.getOccurrences;
  proto.getOccurrences = function (item) {
    if (datelessSeries(item)) {
      // Abbruch vorab vermeiden (kein Fehler in Protokoll und Konsole), Ergebnis wie beim Auffangen
      return this.mFilterProperties ? this.filterItems([item]) : null;
    }
    try {
      return orig.call(this, item);
    } catch (e) {
      log("task series without date", e);
      return this.mFilterProperties ? this.filterItems([item]) : null;
    }
  };
  proto.__mcSeriesGuard = true;
  restorers?.push(() => {
    proto.getOccurrences = orig;
    delete proto.__mcSeriesGuard;
  });
}

// Bedienung ohne Maus in den Aufgaben-Details: Eingabe- oder Leertaste ohne
// Zusatztaste wirkt wie der Klick (wie ein Knopf)
function keyActivates(event) {
  return (event.key == "Enter" || event.key == " ") && !event.altKey && !event.ctrlKey && !event.metaKey &&
    !event.shiftKey && !event.isComposing;
}
// Taste A (auch mit Feststelltaste, dann liefert die Taste „A“) archiviert; mit Umschalt-,
// Befehls-, Wahl- oder Steuerungstaste und bei Wiederholung nicht
function isArchiveKey(event) {
  return String(event.key).toLowerCase() == "a" && !event.metaKey && !event.ctrlKey && !event.altKey &&
    !event.shiftKey && !event.repeat;
}
// Befehlstaste im Aufgabenfenster: "close" (⌘W, bleibt auch beim Tippen), "duplicate" (⌘D, nicht
// beim Tippen in Titel oder Notiz: inField), "open" (⌘O, nicht im eigenen Fenster) oder null
function taskWindowKey(event, { solo, mac, inField }) {
  if (event.altKey || event.shiftKey ||
    !(mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)) {
    return null;
  }
  const key = String(event.key).toLowerCase();
  if (solo && key == "w") {
    return "close";
  }
  if (key == "d") {
    return inField ? null : "duplicate";
  }
  return key == "o" && !solo ? "open" : null;
}
// Element als Tab-Station mit Namen; on=false nimmt die Station wieder weg (nur lesbare Aufgabe)
function keyStation(node, on, name = "") {
  if (!node) {
    return;
  }
  if (!on) {
    for (const a of ["tabindex", "role", "aria-label"]) {
      node.removeAttribute(a);
    }
    return;
  }
  node.setAttribute("tabindex", "0");
  node.setAttribute("role", "button");
  if (name) {
    node.setAttribute("aria-label", name);
  } else {
    node.removeAttribute("aria-label");
  }
}
// Taste an einer Station: nur auf ihr selbst (nicht aus einem Feld darin) und nur,
// solange sie Station ist; dann wie der Klick, ohne dass die Aufgabenliste die Taste bekommt
function keyStationPress(event, node, fn) {
  if (event.target != node || !node.hasAttribute("tabindex") || !keyActivates(event)) {
    return false;
  }
  event.preventDefault();
  event.stopPropagation();
  fn();
  return true;
}
// Entf und Rücktaste auf einem eigenen Bedienelement, das selbst keine Mail, kein Termin und keine Aufgabe ist:
// Thunderbirds Löschtasten fragen nicht, wo der Fokus steht (cmd_delete nur „genau auf der Ordnerliste?“,
// about3Pane.js; Termin und Aufgabe gar nicht, messenger.xhtml „calendar-delete-item-key“) und löschten die
// zuletzt gewählte Mail, den gewählten Termin oder die gewählte Aufgabe, Termin und Aufgabe ohne Rückfrage.
// Neue Stelle: hier eintragen. Nicht eintragen, wo die Taste das Gezeigte löschen soll (Karten, Suchtreffer)
const STRAY_DELETE_ZONES = [
  "li.mc-search-row", // Zeilen des Suchabschnitts in der Ordnerliste
  ".mc-mode-twisty", // Pfeil der Abschnitte der Ordnerliste
  "#mcQuickPanel", // Schnellfenster „Neuer Termin / Neue Aufgabe“
  "#mcTaskLists", // Aufgabenlisten (Today, Scheduled …)
  "#mcNewList", // „New List“
  ".mc-time-seg", // Zeit- und Datumsfelder (löschen sonst selbst; gesperrt oder leer nicht)
].join(", ");
// UxPoQ: ab 100 ungelesenen zeigt der Zähler am Chat-Symbol „99+“ (designer 25.12.2026)
function chatBadgeMany(count) {
  return Number(count) >= 100;
}

// wahr: Taste abbrechen (preventDefault auf keydown, dann kommt kein keypress bei Thunderbirds Tasten an).
// In Textfeldern tippt die Taste; mit Befehls-, Steuerungs- oder Wahltaste bleibt sie bei Thunderbird
function strayDeleteKey(event) {
  if ((event.key != "Delete" && event.key != "Backspace") || event.metaKey || event.ctrlKey || event.altKey ||
    event.isComposing) {
    return false;
  }
  const t = event.target;
  if (!t?.closest?.(STRAY_DELETE_ZONES)) {
    return false;
  }
  const text = t.isContentEditable || t.localName == "textarea" || (t.localName == "input" &&
    !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"].includes(t.type));
  return !text;
}
// Fokus verloren: nach dem Entfernen eines Felds steht er auf dem Dokument selbst
function focusLost(doc) {
  const a = doc.activeElement;
  return !a || a == doc.body || a == doc.documentElement || !a.isConnected;
}

function hookTaskInfo(win, restorers, solo = null) {
  const doc = win.document;
  const tree = solo ? solo.tree : doc.getElementById("calendar-task-tree");
  const wrapper = doc.getElementById("calendar-task-details-description-wrapper");
  const frame = doc.getElementById("calendar-task-details-description");
  const view = solo ? {} : win.taskDetailsView;
  if (!tree || !wrapper || !frame || (!solo && typeof view?.onSelect != "function") || doc.getElementById("mcTaskInfo")) {
    return;
  }
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const X = "http://www.w3.org/1999/xhtml";
  const el = (tag, cls, text) => {
    const e = doc.createElementNS(X, tag);
    if (cls) {
      e.className = cls;
    }
    if (text != null) {
      e.textContent = text;
    }
    return e;
  };
  const box = el("div");
  box.id = "mcTaskInfo";
  wrapper.after(box);
  doc.documentElement.setAttribute("mc-task-info", "");
  // Notiz nicht mehr über den ganzen Rest (flex="1" lässt sich per CSS nicht überstimmen)
  const wrapperFlex = wrapper.getAttribute("flex");
  wrapper.removeAttribute("flex");
  const locale = regionLocale();
  const fmtDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
  const fmtDayYear = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
  const fmtTime = { format: d => systemTime(d) };
  const rel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  // „Today, 16:00“, „Tomorrow“, „3 Nov“ – wie die Karten der Liste
  const when = dt => {
    if (!dt?.isValid) {
      return null;
    }
    const js = zoneDate(cal, dt);
    const now = zoneNow(cal);
    const days = Math.round((dayStart(js) - dayStart(now)) / 86400000);
    let text = Math.abs(days) <= 1 ? rel.format(days, "day") : (js.getFullYear() == now.getFullYear() ? fmtDay : fmtDayYear).format(js);
    text = text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
    if (!dt.isDate) {
      text += ", " + fmtTime.format(js);
    }
    // „überfällig“ bleibt am wirklichen Zeitpunkt
    return { text, past: dt.isDate ? days < 0 : cal.dtz.dateTimeToJsDate(dt.getInTimezone(cal.dtz.defaultTimezone)) < new Date() };
  };
  // Wiederholung kurz wie Apple („Every week“) statt Thunderbirds ganzem Satz
  const repeatText = item => {
    const info = (item.parentItem || item).recurrenceInfo;
    if (!info) {
      return null;
    }
    const rules = info.getRecurrenceItems().filter(r => !r.isNegative);
    const rule = repeatPlain(rules);
    const unit = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" }[rule?.type];
    if (!unit) {
      return tr("Custom");
    }
    return rule.interval > 1 ? tr(`Every {n} ${unit}s`, { n: rule.interval }) : tr(`Every ${unit}`);
  };
  // erste Erinnerung als „1 hour before“, „At time“
  const reminderText = item => {
    const alarm = item.getAlarms()[0];
    if (!alarm) {
      return null;
    }
    const offset = alarm.offset;
    if (!offset) {
      const date = when(alarm.alarmDate);
      return date ? date.text : tr("Custom");
    }
    return reminderOffsetText(offset.inSeconds);
  };
  const group = (title, rows) => {
    const shown = rows.filter(Boolean);
    if (!shown.length) {
      return [];
    }
    const g = el("div", "mc-ti-group");
    g.append(...shown);
    return title ? [el("div", "mc-ti-head", tr(title)), g] : [g];
  };
  // Zeile: Symbol, Bezeichnung, Wert (leer: graues „None“)
  const row = (icon, label, value, extra = null) => {
    const r = el("div", "mc-ti-row");
    r.dataset.icon = icon;
    const v = el("span", "mc-ti-value");
    if (value == null || value === "") {
      v.textContent = tr("None");
      v.setAttribute("data-none", "");
    } else {
      v.append(...(Array.isArray(value) ? value : [value]));
    }
    extra?.(r, v);
    r.append(el("span", "mc-ti-icon"), el("span", "mc-ti-label", tr(label)), v);
    return r;
  };
  // Zeile nur mit Symbol und Text (Anhänge, „Add Link…“), Text unübersetzt
  const plainRow = (icon, text, extra = null) => {
    const r = el("div", "mc-ti-row");
    r.dataset.icon = icon;
    r.append(el("span", "mc-ti-icon"), el("span", "mc-ti-label", text), el("span", "mc-ti-value"));
    extra?.(r);
    return r;
  };
  // Anhang kurz: Dateiname bzw. Rechner und Pfad einer Webseite
  const attachName = spec => {
    try {
      const uri = Services.io.newURI(spec);
      if (uri.schemeIs("file")) {
        return decodeURIComponent(uri.spec.split("/").pop() || spec);
      }
      return decodeURIComponent((uri.host || "") + (uri.filePath && uri.filePath != "/" ? uri.filePath : "")) || spec;
    } catch {
      return spec;
    }
  };
  const isAllDay = item => !!(item.entryDate?.isValid && item.entryDate.isDate) || !!(item.dueDate?.isValid && item.dueDate.isDate);
  // Zeile „Status“: Open / In Progress / Completed, dazu „Cancelled“
  const statusOf = item => (isTaskCancelled(item) ? 3 : taskStage(item));
  const STATUS_LABELS = [...TASK_STAGES.map(([, label]) => label), "Cancelled"];
  // Kopfkarte wie eine vergrößerte Karte (K2, Entscheidung des Maintainers
  // vom 6.11.2026): links der Streifen in Listenfarbe. Titel und Notiz bleiben
  // Thunderbirds Elemente – der Streifen liegt darüber und folgt der Höhe der
  // Karte (place). Kein Fortschrittsstrich und keine Zahl mehr, der Zustand
  // steht in der Zeile „Status“ (Maintainer 11.11.2026: Fortschrittsbalken
  // „Durch drei Zustände ersetzen“)
  const detailsEl = doc.getElementById("calendar-task-details");
  const cardBox = doc.getElementById("calendar-task-details-box");
  const stripe = el("div");
  stripe.id = "mcTaskStripe";
  detailsEl?.append(stripe);
  const head = (item, color) => {
    stripe.style.backgroundColor = color;
  };
  // Streifen an die Karte (Titel samt Notiz) legen
  const place = () => {
    if (!detailsEl || !cardBox) {
      return;
    }
    const base = detailsEl.getBoundingClientRect();
    const top = cardBox.getBoundingClientRect();
    const note = doc.documentElement.hasAttribute("mc-task-note") ? frame.getBoundingClientRect() : null;
    const shown = !!tree.currentTask && top.height > 0;
    stripe.hidden = !shown;
    if (!shown) {
      return;
    }
    const y0 = top.top - base.top + detailsEl.scrollTop + 16;
    const y1 = Math.max(top.bottom, note?.height ? note.bottom : 0) - base.top + detailsEl.scrollTop - 16;
    const h = Math.max(20, y1 - y0);
    const left = top.left - base.left + 14;
    Object.assign(stripe.style, { top: `${y0}px`, height: `${h}px`, insetInlineStart: `${left}px` });
  };
  const headRO = new win.ResizeObserver(() => place());
  for (const e of [detailsEl, cardBox, frame]) {
    e && headRO.observe(e);
  }
  restorers.push(() => {
    headRO.disconnect();
    stripe.remove();
  });
  const render = () => {
    const item = tree.currentTask;
    if (!item) {
      box.replaceChildren();
      keyStation(titleCell, false);
      place();
      return;
    }
    const start = when(item.entryDate), due = when(item.dueDate);
    const calColor = (() => {
      try {
        return item.calendar.getProperty("color") || "#007AFF";
      } catch {
        return "#007AFF";
      }
    })();
    const listDot = el("span", "mc-ti-dot");
    listDot.style.backgroundColor = calColor;
    const prio = item.priority;
    head(item, calColor);
    const privacy = { PRIVATE: "Private", CONFIDENTIAL: "Confidential" }[item.privacy] || "Public";
    const url = item.getProperty("URL");
    // Ganztägig als Schalter wie in Apple Erinnerungen (5d/5d)
    const allDay = el("input", "mc-ti-switch");
    allDay.type = "checkbox";
    allDay.checked = isAllDay(item);
    allDay.disabled = !writable(item);
    allDay.setAttribute("aria-label", tr("All Day"));
    const done = item.isCompleted ? when(item.completedDate) : null;
    box.replaceChildren(
      ...group(null, [url ? row("link", "URL", url) : null]),
      ...group("Date & Time", [
        row("calendar", "Start", start?.text),
        // (abgesagt: nie überfällig rot wie auf der Karte, D5)
        row("clock", "Due", due?.text, (r, v) => v.toggleAttribute("data-overdue", !!due?.past && !item.isCompleted && !isTaskCancelled(item))),
        row("sun", "All Day", allDay),
      ]),
      ...group(null, [
        row("repeat", "Repeat", repeatText(item)),
        row("bell", "Alert", reminderText(item)),
      ]),
      ...group("Organisation", [
        row("list", "List", [listDot, item.calendar?.name || ""]),
        row("tag", "Category", item.getCategories().join(", ")),
        row("lock", "Privacy", tr(privacy)),
      ]),
      ...group(null, [
        row("star", "Priority", prio >= 1 && prio <= 4 ? tr("High") : prio == 5 ? tr("Medium") : prio >= 6 && prio <= 9 ? tr("Low") : null),
        // Status wie im alten Dialog, erledigt mit Datum („Completed On …“, änderbar)
        row("status", "Status", tr(STATUS_LABELS[statusOf(item)])),
        item.isCompleted ? row("done", "Completed On", done?.text) : null,
      ]),
      ...group("Place", [row("location", "Location", item.getProperty("LOCATION"))]),
      ...group("Attachments", [
        ...item.getAttachments().map(a => plainRow("attach", attachName(a.uri?.spec || ""), r => {
          r.dataset.uri = a.uri?.spec || "";
          r.title = r.dataset.uri;
        })),
        writable(item) ? plainRow("attach-add", tr("Add Link…")) : null,
      ]),
    );
    wire(item);
    keyStation(titleCell, writable(item));
    // (die Zeilen sind neu gebaut: Fokus zurück auf die zuletzt bediente)
    refocus();
    sizeNote();
    place();
  };
  // Bearbeiten direkt in der Spalte wie im Info-Fenster von Apple Erinnerungen:
  // Klick auf einen Wert öffnet ein Menü bzw. ein Feld, gespeichert wird
  // sofort über Thunderbirds Transaktion (mit Rückgängig)
  const writable = item => {
    try {
      return cal.acl.isCalendarWritable(item.calendar) && cal.acl.userCanModifyItem(item);
    } catch {
      return false;
    }
  };
  // Rückfrage bei einem Vorkommen einer Serie wie Apple Kalender: Thunderbirds
  // eigene Rückfrage („Nur dieses Vorkommen“ / „Alle Vorkommen“, dieselbe wie
  // beim Löschen und im Termin-Dialog); Rückgabe "occurrence", "series" oder null
  const askOccurrence = (item, action) => {
    // (als Kachel im Fenster wie die übrigen Rückfragen: openOccurrencePrompt)
    const rv = { value: 0, items: [item], action };
    openOccurrencePrompt(win, rv);
    return occurrenceScope(rv.value);
  };
  // Offene Eingabe (Titel, Ort, URL, Notiz, Datum): { hashId, alive(), flush() }. Solange sie
  // offen ist, zeichnet ein Abgleich derselben Aufgabe nichts neu (pending), sonst wäre
  // das Getippte weg; nachgeholt wird nach dem Ende der Eingabe
  let editing = null;
  let closing = false; // (das eigene Fenster schließt gerade: keine Rückfrage mehr, nur dieses Vorkommen)
  let pending = false;
  const editOpen = () => {
    if (editing && !editing.alive()) {
      editing = null;
    }
    return editing;
  };
  // nach dem Ende einer Eingabe: aufgeschobenen Stand zeigen (hat das eigene Speichern
  // schon neu gezeichnet, ist pending wieder aus)
  const settle = async job => {
    try {
      await job;
    } catch {} // gewollt: Fehler beim Speichern meldet save selbst
    if (pending && !editOpen()) {
      pending = false;
      reshow();
    }
  };
  // abgebrochen: Feld bzw. Titel und Notiz wieder mit dem gespeicherten Stand
  const reshow = () => {
    try {
      solo ? solo.reshow?.() : view.onSelect();
    } catch (e) {
      log("task info reshow error", e);
    }
  };
  // Datum als Wanduhrzeit (ms, in der Zeitzone des Kalenders) und zurück – so
  // verschiebt eine Änderung über die Sommerzeit hinweg die Serie um ganze Tage
  const wall = dt => {
    if (!dt?.isValid) {
      return null;
    }
    const d = dt.isDate ? dt : dt.getInTimezone(cal.dtz.defaultTimezone);
    return Date.UTC(d.year, d.month, d.day, d.isDate ? 0 : d.hour, d.isDate ? 0 : d.minute, d.isDate ? 0 : d.second);
  };
  const fromWall = (ms, isDate) => {
    const j = new Date(ms);
    const dt = cal.createDateTime();
    dt.resetTo(j.getUTCFullYear(), j.getUTCMonth(), j.getUTCDate(), j.getUTCHours(), j.getUTCMinutes(), j.getUTCSeconds(),
      isDate ? cal.dtz.floating : cal.dtz.defaultTimezone);
    dt.isDate = isDate;
    return dt;
  };
  // series: immer die ganze Serie (Wiederholung, Liste); occurrence: immer nur
  // dieses Vorkommen ohne Rückfrage (Erledigen, Status – wie Apple Erinnerungen);
  // sonst fragt ein Vorkommen nach. shift: Datumsfeld, das bei „Alle“ die Serie
  // um dieselbe Spanne verschiebt wie das Vorkommen (statt sie auf dessen Tag zu setzen).
  // target: die Aufgabe, deren Feld bearbeitet wurde – gespeichert wird beim
  // Verlassen erst nach dem Klick, der schon eine andere Aufgabe gewählt haben kann
  const save = async (mutate, calendar = null, { series = false, occurrence = false, shift = null, target = null } = {}) => {
    const shown = target || tree.currentTask;
    let scope = saveScope(series, occurrence, closing,
      !!(shown && shown.parentItem && shown.parentItem != shown && writable(shown)));
    if (scope == "ask") {
      scope = askOccurrence(shown, "edit");
      if (!scope) {
        reshow();
        return;
      }
    }
    if (!shown || !writable(shown)) {
      return;
    }
    // (der gezeigte Stand bestimmt nur, welche Aufgabe gemeint ist; geändert wird der frische,
    // sonst nähme die Änderung eine fremde oder die eigene vorige zurück)
    let refused = false;
    if (calendar) {
      tree.__mcMovingTo = calendar; // das Aufgabenfenster zieht mit um statt zu schließen
    }
    try {
      await saveTaskChange(win, shown, cur => {
        const old = scope == "series" ? cur?.parentItem : cur;
        if (!old || !writable(old)) {
          refused = true;
          return null;
        }
        const item = old.clone();
        mutate(item);
        if (shift && scope == "series" && old != cur) {
          const ms = shiftSeriesTime(wall(old[shift]), wall(cur[shift]), wall(item[shift]));
          item[shift] = ms == null ? null : fromWall(ms, !!(old[shift]?.isValid ? old[shift] : item[shift]).isDate);
        }
        // eine Wiederholung braucht ein Datum: fällt das letzte weg, bleibt die Serie als einzelne Aufgabe
        const fix = datelessFix(!!(item.recurrenceInfo || item.parentItem?.recurrenceInfo), !!item.parentItem && item.parentItem != item,
          !!item.entryDate?.isValid, !!item.dueDate?.isValid);
        if (fix == "refuse") {
          refused = true;
          return null;
        }
        if (fix == "drop") {
          item.recurrenceInfo = null;
        }
        return { item, old, calendar: calendar || item.calendar };
      });
    } catch (e) {
      log("task info save error", e);
      tree.__mcMovingTo = null;
      throw e;
    }
    if (refused) {
      tree.__mcMovingTo = null;
      reshow();
    }
  };
  let menu = null;
  const openMenu = (anchor, entries) => {
    menu?.remove();
    menu = doc.createXULElement("menupopup");
    menu.id = "mcTaskInfoMenu";
    for (const e of entries) {
      if (!e) {
        menu.append(doc.createXULElement("menuseparator"));
        continue;
      }
      const mi = doc.createXULElement("menuitem");
      mi.setAttribute("label", e.label);
      if (e.type) {
        mi.setAttribute("type", e.type);
      }
      if (e.checked) {
        mi.setAttribute("checked", "true");
      }
      if (e.disabled) {
        mi.setAttribute("disabled", "true");
      }
      if (e.cls) {
        mi.className = e.cls;
      }
      mi.addEventListener("command", () => e.run());
      menu.append(mi);
    }
    doc.getElementById("mainPopupSet")?.append(menu) ?? doc.documentElement.append(menu);
    menu.addEventListener("popuphidden", event => {
      if (event.target == menu) {
        menu.remove();
        // (Esc schließt nur das Menü; danach steht der Fokus wieder auf der Zeile)
        win.setTimeout(refocus, 0);
      }
    }, { once: true });
    menu.openPopup(anchor, "after_end", 0, 2, false, false);
  };
  // Textfeld an Stelle eines Werts (Enter oder Verlassen speichert, Esc bricht ab)
  const editText = (host, value, apply, { type = "text", remove = null, track = true } = {}) => {
    const input = el("input", "mc-ti-input");
    input.type = type;
    input.value = value || "";
    const old = [...host.childNodes];
    let done = false;
    const finish = keep => {
      if (done) {
        return;
      }
      done = true;
      // (vor dem Speichern lösen, sonst bliebe die eigene Änderung aufgeschoben)
      if (editing?.input == input) {
        editing = null;
      }
      let job = null;
      if (keep && input.value != (value || "")) {
        job = apply(input.value);
      } else {
        host.replaceChildren(...old);
      }
      settle(job);
      // (erst nach dem Speichern: done ist gesetzt, ein weiteres blur speichert nicht noch einmal)
      refocus();
    };
    if (track) {
      editing = { input, hashId: tree.currentTask?.hashId, alive: () => !done && input.isConnected, flush: () => finish(true) };
    }
    input.addEventListener("keydown", event => {
      if (event.key == "Enter") {
        event.preventDefault();
        finish(true);
      } else if (event.key == "Escape") {
        event.preventDefault();
        finish(false);
      }
      event.stopPropagation();
    });
    input.addEventListener("blur", () => win.setTimeout(() => finish(true), 0));
    const parts = [input];
    if (remove) {
      const b = el("button", "mc-ti-remove", tr("Remove"));
      b.type = "button";
      b.addEventListener("mousedown", event => event.preventDefault());
      b.addEventListener("click", () => {
        done = true;
        remove();
      });
      parts.push(b);
    }
    host.replaceChildren(...parts);
    input.focus();
    input.select?.();
  };
  const RULES = { DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month", YEARLY: "Every year" };
  const ALARMS = [[0, "At time"], [5, "5 minutes before"], [15, "15 minutes before"], [30, "30 minutes before"],
    [60, "1 hour before"], [1440, "1 day before"]];
  // je gezeigtem Stand: die daraus gewählten Erinnerungen (swapAlarm)
  const alarmChoices = new WeakMap();
  const wire = item => {
    if (!writable(item)) {
      box.removeAttribute("data-editable");
      return;
    }
    box.setAttribute("data-editable", "");
    const rowOf = icon => box.querySelector(`.mc-ti-row[data-icon="${icon}"]`);
    const valueOf = r => r?.querySelector(".mc-ti-value");
    // Name der Station aus Bezeichnung und Wert („Due: Tomorrow“)
    const rowName = r => [".mc-ti-label", ".mc-ti-value"].map(s => r.querySelector(s)?.textContent.trim()).filter(Boolean).join(": ");
    const on = (icon, fn) => {
      const r = rowOf(icon);
      if (r) {
        r.setAttribute("data-edit", "");
        r.addEventListener("click", event => {
          if (!event.target.closest?.("input, button")) {
            fn(r, valueOf(r));
          }
        });
        // ohne Maus: Tab-Station, Eingabe- oder Leertaste wie der Klick
        keyStation(r, true, rowName(r));
        r.addEventListener("keydown", event => keyStationPress(event, r, () => {
          focusAfter = icon;
          fn(r, valueOf(r));
        }));
      }
    };
    // Start/Fällig: Datum (und Uhrzeit) zum Eintippen wie im Termin-Dialog, der
    // Monatskalender ist sofort offen; Enter oder Klick daneben speichert, Esc
    // bricht ab. Ohne Wert beginnt es bei der nächsten vollen Stunde heute
    const dateRow = (icon, prop, { removable = true } = {}) => on(icon, (r, v) => {
      if (v.querySelector(".mc-ti-dates")) {
        return;
      }
      const cur = item[prop];
      const isDate = cur?.isValid ? cur.isDate : false;
      let value;
      if (cur?.isValid) {
        value = zoneDate(cal, cur);
      } else {
        value = zoneNow(cal);
        value.setHours(value.getHours() + 1, 0, 0, 0);
      }
      const before = cur?.isValid ? value.getTime() : null;
      const dateIo = {
        get: () => value,
        set: t => {
          const n = new Date(value);
          n.setFullYear(t.getFullYear(), t.getMonth(), t.getDate());
          value = n;
        },
        off: () => false,
      };
      const edit = inlineDateEdit(win, dateIo);
      const mini = miniMonthPopover(win, edit, dateIo);
      const wrap = el("span", "mc-ti-dates");
      wrap.append(edit.box);
      if (!isDate) {
        wrap.append(timeSegEdit(win, {
          get: () => [value.getHours(), value.getMinutes()],
          set: ([h, m]) => {
            const n = new Date(value);
            n.setHours(h, m, 0, 0);
            value = n;
          },
          off: () => false,
        }).box);
      }
      const old = [...v.childNodes];
      let done = false;
      const finish = keep => {
        if (done) {
          return;
        }
        done = true;
        if (editing?.input == wrap) {
          editing = null;
        }
        edit.commit();
        mini.panel.hidePopup();
        mini.panel.remove();
        let job = null;
        if (keep && value.getTime() !== before) {
          const dt = fromZoneDate(cal, value, isDate);
          job = save(it => (it[prop] = dt), null, { shift: prop, occurrence: prop == "completedDate", target: item });
        } else {
          v.replaceChildren(...old);
        }
        settle(job);
        refocus();
      };
      // (auch das offene Datum bleibt stehen, wenn inzwischen eine vorige Änderung gespeichert ist)
      editing = { input: wrap, hashId: item.hashId, alive: () => !done && wrap.isConnected, flush: () => finish(true) };
      wrap.addEventListener("keydown", event => {
        if (event.key == "Enter") {
          event.preventDefault();
          finish(true);
        } else if (event.key == "Escape") {
          event.preventDefault();
          finish(false);
        }
        event.stopPropagation();
      });
      // (der Monatskalender nimmt nie den Fokus – Klick auf einen Tag bleibt drin)
      wrap.addEventListener("focusout", () => win.setTimeout(() => !wrap.contains(doc.activeElement) && finish(true), 0));
      const parts = [wrap];
      if (cur?.isValid && removable) {
        const b = el("button", "mc-ti-remove", tr("Remove"));
        b.type = "button";
        b.addEventListener("mousedown", event => event.preventDefault());
        b.addEventListener("click", () => {
          done = true;
          if (editing?.input == wrap) {
            editing = null;
          }
          mini.panel.hidePopup();
          mini.panel.remove();
          settle(save(it => (it[prop] = null), null, { shift: prop, target: item }));
        });
        parts.push(b);
      }
      v.replaceChildren(...parts);
      edit.pick(edit.segs[0]);
      mini.show();
    });
    dateRow("calendar", "entryDate");
    dateRow("clock", "dueDate");
    // Datum der Erledigung (nur bei erledigten Aufgaben, ohne „Remove“)
    dateRow("done", "completedDate", { removable: false });
    // Ganztägig: Start und Fälligkeit werden zu reinen Tagen bzw. bekommen eine
    // Uhrzeit (die nächste volle Stunde); ohne Datum wird es heute fällig
    rowOf("sun")?.querySelector("input")?.addEventListener("change", event => {
      const wantAll = event.target.checked;
      save(it => {
        const hour = zoneNow(cal).getHours() + 1;
        const dates = ["entryDate", "dueDate"].filter(p => it[p]?.isValid);
        if (!dates.length) {
          if (wantAll) {
            const today = cal.dtz.now();
            today.isDate = true;
            it.dueDate = today;
          }
          return;
        }
        let prev = null;
        for (const p of dates) {
          const cur = it[p];
          if (wantAll) {
            const d = cur.isDate ? cur.clone() : cur.getInTimezone(cal.dtz.defaultTimezone).clone();
            d.isDate = true;
            it[p] = d;
          } else if (cur.isDate) {
            const js = zoneDate(cal, cur);
            js.setHours(Math.min(23, hour), 0, 0, 0);
            // (Fälligkeit am selben Tag eine Stunde nach dem Start)
            if (prev && js <= prev) {
              js.setTime(prev.getTime() + 3600000);
            }
            prev = js;
            it[p] = fromZoneDate(cal, js, false);
          }
        }
      }).catch(() => {});
    });
    on("status", r => {
      const cur = statusOf(item);
      // (grauer Ring je Zustand wie im Menü „Status“ der Liste, designer 22.12.2026, D1)
      openMenu(r, STATUS_LABELS.map((label, k) => ({ label: tr(label), type: "radio", checked: cur == k, cls: `mc-stage-${k}`,
        run: () => k != cur && save(it => (k == 3 ? setTaskCancelled(it) : setTaskStage(it, k)), null, { occurrence: true }) })));
    });
    // Anhänge: Klick öffnet (Webseite im Browser, Datei mit ihrem Programm),
    // Rechtsklick bietet „Remove“; „Add Link…“ hängt eine Webseite an wie der Dialog
    for (const r of box.querySelectorAll('.mc-ti-row[data-icon="attach"]')) {
      r.setAttribute("data-edit", "");
      const openAttach = () => {
        try {
          openTaskLink(r.dataset.uri);
        } catch (e) {
          log("task attachment open error", e);
        }
      };
      r.addEventListener("click", openAttach);
      // (Kontextmenü-Taste öffnet „Remove“ über dasselbe contextmenu-Ereignis)
      keyStation(r, true, r.querySelector(".mc-ti-label")?.textContent.trim() || r.dataset.uri);
      r.addEventListener("keydown", event => keyStationPress(event, r, openAttach));
      r.addEventListener("contextmenu", event => {
        event.preventDefault();
        openMenu(r, [{ label: tr("Remove"), run: () => save(it => {
          for (const a of it.getAttachments()) {
            if (a.uri?.spec == r.dataset.uri) {
              it.removeAttachment(a);
            }
          }
        }) }]);
      });
    }
    on("attach-add", () => {
      const input = { value: "https://" };
      if (!Services.prompt.prompt(win, tr("Add Link…").replace(/\s*…$/, ""), tr("Address of the webpage:"), input, null, {})) {
        return;
      }
      let spec = input.value.trim();
      if (!spec || spec == "https://") {
        return;
      }
      if (!/^[a-z][a-z0-9+.-]*:/i.test(spec)) {
        spec = "https://" + spec;
      }
      let uri;
      try {
        uri = Services.io.newURI(spec);
      } catch {
        return;
      }
      save(it => {
        const { CalAttachment } = ChromeUtils.importESModule("resource:///modules/CalAttachment.sys.mjs");
        const a = new CalAttachment();
        a.uri = uri;
        it.addAttachment(a);
      }).catch(() => {});
    });
    const base = item.entryDate?.isValid || item.dueDate?.isValid;
    on("repeat", r => {
      const info = (item.parentItem || item).recurrenceInfo;
      const rules = info ? info.getRecurrenceItems().filter(x => !x.isNegative) : [];
      const plain = repeatPlain(rules);
      const curType = plain && plain.interval == 1 ? plain.type : info ? "custom" : "";
      openMenu(r, [
        { label: tr("Never"), type: "radio", checked: !curType, run: () => curType && save(it => (it.recurrenceInfo = null), null, { series: true }) },
        ...Object.entries(RULES).map(([type, label]) => ({ label: tr(label), type: "radio", checked: curType == type, disabled: !base,
          // der angehakte Eintrag ändert nichts (sonst würde die Serie ohne Anlass neu gespeichert)
          run: () => curType != type && save(it => {
            if (repeatStartFix(!!it.entryDate?.isValid, !!it.dueDate?.isValid) == "copyDue") {
              it.entryDate = it.dueDate.clone();
            }
            const { CalRecurrenceInfo } = ChromeUtils.importESModule("resource:///modules/CalRecurrenceInfo.sys.mjs");
            swapRepeatRule(it, type, text => cal.createRecurrenceRule(text), CalRecurrenceInfo);
          }, null, { series: true }) })),
      ]);
    });
    on("bell", r => {
      const alarm = item.getAlarms()[0];
      const mins = alarm?.offset ? Math.round(Math.abs(alarm.offset.inSeconds) / 60) : alarm ? -1 : null;
      // (nur die sichtbare ändern; weitere, etwa aus anderen Programmen, bleiben)
      const shown = alarm ? alarmKey(alarm) : null;
      const chosen = alarmChoices.get(item) || alarmChoices.set(item, []).get(item);
      const swap = (it, next) => {
        const list = swapAlarm(it.getAlarms(), shown, chosen, next);
        chosen.push(next ? alarmKey(next) : null);
        it.clearAlarms();
        list.forEach(a => it.addAlarm(a));
      };
      openMenu(r, [
        { label: tr("None"), type: "radio", checked: mins == null, run: () => save(it => swap(it, null)) },
        ...ALARMS.map(([n, label]) => ({ label: tr(label), type: "radio", checked: mins == n, disabled: !base,
          run: () => save(it => {
            const { CalAlarm } = ChromeUtils.importESModule("resource:///modules/CalAlarm.sys.mjs");
            const a = new CalAlarm();
            a.action = "DISPLAY";
            a.related = it.dueDate?.isValid ? Ci.calIAlarm.ALARM_RELATED_END : Ci.calIAlarm.ALARM_RELATED_START;
            const d = cal.createDuration();
            d.inSeconds = -n * 60;
            a.offset = d;
            swap(it, a);
          }) })),
      ]);
    });
    on("list", r => {
      const cals = cal.manager.getCalendars().filter(c => !c.getProperty("disabled") && cal.acl.isCalendarWritable(c) &&
        c.getProperty("capabilities.tasks.supported") !== false);
      openMenu(r, cals.map(c => ({ label: c.name, type: "radio", checked: c.id == item.calendar?.id,
        run: () => c.id != item.calendar?.id && save(it => (it.calendar = c), c, { series: true }) })));
    });
    on("tag", r => {
      const cats = [...new Set([...cal.category.fromPrefs(), ...item.getCategories()])].sort((a, b) => a.localeCompare(b));
      const has = new Set(item.getCategories());
      openMenu(r, cats.map(c => ({ label: c, type: "checkbox", checked: has.has(c),
        run: () => save(it => {
          const next = new Set(it.getCategories());
          // (nach dem gezeigten Häkchen: der frische Stand kann die vorige Änderung schon enthalten)
          has.has(c) ? next.delete(c) : next.add(c);
          it.setCategories([...next]);
        }) })));
    });
    on("lock", r => openMenu(r, [["PUBLIC", "Public"], ["PRIVATE", "Private"], ["CONFIDENTIAL", "Confidential"]].map(([v, label]) =>
      ({ label: tr(label), type: "radio", checked: (item.privacy || "PUBLIC") == v, run: () => save(it => (it.privacy = v)) }))));
    on("star", r => openMenu(r, [[0, "None|priority"], [1, "High"], [5, "Medium"], [9, "Low"]].map(([v, label]) => {
      const cur = item.priority >= 1 && item.priority <= 4 ? 1 : item.priority == 5 ? 5 : item.priority >= 6 ? 9 : 0;
      return { label: tr(label), type: "radio", checked: cur == v, run: () => save(it => (it.priority = v)) };
    })));
    on("location", (r, v) => editText(v, item.getProperty("LOCATION") || "",
      text => save(it => (text ? it.setProperty("LOCATION", text) : it.deleteProperty("LOCATION")), null, { target: item })));
    on("link", (r, v) => editText(v, item.getProperty("URL") || "",
      text => save(it => (text ? it.setProperty("URL", text) : it.deleteProperty("URL")), null, { target: item })));
  };
  // Titel in der Kopfkarte: Klick bearbeitet ihn
  const titleCell = doc.getElementById("calendar-task-details-title");
  const onTitle = () => {
    const item = tree.currentTask;
    if (!item || !writable(item) || titleCell.querySelector("input")) {
      return;
    }
    editText(titleCell, item.title || "", text => text.trim() && save(it => (it.title = text.trim()), null, { target: item }));
  };
  titleCell?.addEventListener("click", onTitle);
  // ohne Maus: Station nur bei beschreibbarer Aufgabe (render), Taste wie der Klick
  const onTitleKey = event => keyStationPress(event, titleCell, () => {
    focusAfter = "title";
    onTitle();
  });
  titleCell?.addEventListener("keydown", onTitleKey);
  // Fokus zurück auf die zuletzt per Tastatur bediente Station (Zeile, Titel, Zahl): nach
  // Enter oder Esc im Feld, nach dem Menü und nach dem Neuzeichnen, nur wenn er sonst verloren
  // wäre; steht er inzwischen woanders, ist die Bedienung vorbei
  let focusAfter = null;
  const stationOf = key => (key == "title" ? titleCell :
    box.querySelector(`.mc-ti-row[data-edit][data-icon="${key}"]`));
  function refocus() {
    if (!focusAfter) {
      return;
    }
    const node = stationOf(focusAfter);
    if (focusLost(doc)) {
      if (node?.hasAttribute("tabindex") && node.isConnected) {
        node.focus();
      }
      focusAfter = null;
    } else if (!node?.contains(doc.activeElement)) {
      focusAfter = null;
    }
  }
  // (neue Aufgabe ohne Dialog: Titel gleich zum Eintippen, siehe createTaskDirect)
  win.__mcEditTaskTitle = onTitle;
  // Notiz: Klick macht den Text bearbeitbar, Verlassen speichert ihn. Mit
  // Formatierung wie im alten Dialog (5d/5d): Leiste unter der Notiz mit Fett,
  // Kursiv, Unterstrichen, Listen und Link, dazu ⌘B, ⌘I, ⌘U; formatierter Text
  // wird als HTML gespeichert (Thunderbird zeigt ihn so auch an)
  const noteBar = el("div");
  noteBar.id = "mcTaskNoteBar";
  noteBar.setAttribute("role", "toolbar");
  noteBar.hidden = true;
  let noteBusy = false;
  const FORMATS = [["bold", "Bold"], ["italic", "Italic"], ["underline", "Underline"],
    ["insertUnorderedList", "Bulleted List"], ["insertOrderedList", "Numbered List"], ["createLink", "Link"]];
  for (const [cmd, label] of FORMATS) {
    const b = el("button");
    b.type = "button";
    b.dataset.cmd = cmd;
    // (Symbole aus dem Stilblatt; Fett, Kursiv, Unterstrichen und Listen zeigen ihren Zustand)
    if (cmd != "createLink") {
      b.setAttribute("aria-pressed", "false");
    }
    b.title = tr(label);
    b.setAttribute("aria-label", tr(label));
    b.addEventListener("mousedown", event => event.preventDefault());
    b.addEventListener("click", () => {
      const ndoc = frame.contentDocument;
      if (!ndoc || ndoc.designMode != "on") {
        return;
      }
      if (cmd == "createLink") {
        const input = { value: "https://" };
        noteBusy = true;
        const ok = Services.prompt.prompt(win, tr("Link"), tr("Address of the webpage:"), input, null, {});
        noteBusy = false;
        frame.contentWindow.focus();
        if (ok && input.value.trim() && input.value.trim() != "https://") {
          ndoc.execCommand("createLink", false, input.value.trim());
        }
        return;
      }
      frame.contentWindow.focus();
      ndoc.execCommand(cmd, false, null);
      noteState();
    });
    noteBar.append(b);
  }
  // eingeschaltete Formate an der Schreibmarke: Symbol in Systemfarbe
  function noteState() {
    const ndoc = frame.contentDocument;
    for (const b of noteBar.querySelectorAll("button[aria-pressed]")) {
      let on = false;
      try {
        on = ndoc?.designMode == "on" && ndoc.queryCommandState(b.dataset.cmd);
      } catch {} // gewollt: Zustand unbekannt, Knopf bleibt aus
      b.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }
  box.before(noteBar);
  const FORMATTED = "b, i, u, strong, em, a, ul, ol, h1, h2, h3, h4, blockquote, pre, font, span[style], p[style], div[style]";
  const onNoteKey = event => {
    const ndoc = frame.contentDocument;
    // ohne Maus: die Notiz ist über ihr Dokument eine Tab-Station, die Eingabetaste
    // macht sie bearbeitbar wie der Klick (Links behalten ihre eigene Taste)
    if (ndoc?.designMode != "on" && event.key == "Enter" && keyActivates(event) && !event.target?.closest?.("a")) {
      const item = tree.currentTask;
      if (item && writable(item)) {
        event.preventDefault();
        event.stopPropagation();
        onNoteClick(null);
        return;
      }
    }
    const accel = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    const cmd = { b: "bold", i: "italic", u: "underline" }[event.key.toLowerCase()];
    if (ndoc?.designMode == "on" && accel && !event.altKey && !event.shiftKey && cmd) {
      event.preventDefault();
      ndoc.execCommand(cmd, false, null);
      noteState();
    }
  };
  const onNoteClick = event => {
    const item = tree.currentTask, ndoc = frame.contentDocument;
    if (!item || !ndoc?.body || ndoc.designMode == "on") {
      return;
    }
    // (Links öffnen Thunderbirds Handler im Browser; beim Bearbeiten bleibt der Klick im Text)
    if (event?.target?.closest?.("a") || !writable(item)) {
      return;
    }
    const before = ndoc.body.innerHTML;
    ndoc.designMode = "on";
    try {
      ndoc.execCommand("styleWithCSS", false, false);
    } catch {} // gewollt: nur eine Vorgabe des Editors
    noteBar.hidden = false;
    ndoc.addEventListener("selectionchange", noteState);
    noteState();
    doc.documentElement.setAttribute("mc-task-note-edit", "");
    place();
    let finished = false;
    // Text schon beim Verlassen festhalten: ein Klick auf eine andere Aufgabe
    // lädt deren Notiz in dasselbe Dokument, bevor hier gespeichert wird
    const snapNow = () => ndoc.body ? { inner: ndoc.body.innerHTML, text: ndoc.body.innerText.replace(/\n+$/, ""),
      formatted: !!ndoc.body.querySelector(FORMATTED) } : null;
    const end = snap => {
      if (finished || frame.contentDocument != ndoc || !snap) {
        return;
      }
      finished = true;
      // (vor dem Speichern lösen, sonst bliebe die eigene Änderung aufgeschoben)
      if (editing?.ndoc == ndoc) {
        editing = null;
      }
      frame.contentWindow.removeEventListener("blur", onBlur);
      ndoc.removeEventListener("selectionchange", noteState);
      ndoc.designMode = "off";
      noteBar.hidden = true;
      doc.documentElement.removeAttribute("mc-task-note-edit");
      if (snap.inner == before) {
        place();
        settle(null);
        return;
      }
      const { text } = snap;
      const html = snap.formatted ? snap.inner : null;
      settle(save(it => {
        if (html && text.trim()) {
          it.descriptionHTML = html;
        } else {
          it.descriptionText = text;
        }
      }, null, { target: item }));
    };
    const onBlur = () => {
      const snap = snapNow();
      win.setTimeout(() => !noteBusy && end(snap), 0);
    };
    // offen, solange der Text bearbeitbar ist; ein Wechsel der Aufgabe speichert sofort
    editing = { ndoc, hashId: item.hashId, alive: () => !finished && frame.contentDocument == ndoc && ndoc.designMode == "on",
      flush: () => end(snapNow()) };
    frame.contentWindow.addEventListener("blur", onBlur);
  };
  const noteDoc = () => frame.contentDocument;
  const hookNote = () => {
    noteDoc()?.addEventListener("click", onNoteClick);
    noteDoc()?.addEventListener("keydown", onNoteKey, true);
  };
  // Notiz nur so hoch wie ihr Text (Thunderbird lässt sie den Rest füllen),
  // leer ganz weg – die Kopfkarte endet dann mit dem Titel
  const sizeNote = () => {
    const body = frame.contentDocument?.body;
    const text = body?.textContent.trim();
    doc.documentElement.toggleAttribute("mc-task-note", !!text);
    if (text) {
      // (Höhe samt Innenabstand der Karte unten)
      const st = win.getComputedStyle(frame);
      const pad = st.boxSizing == "border-box" ? parseFloat(st.paddingTop) + parseFloat(st.paddingBottom) : 0;
      // Höhe des Textes selbst (scrollHeight zählt Mindesthöhen der Notiz-Stile mit)
      const range = frame.contentDocument.createRange();
      range.selectNodeContents(body);
      frame.style.height = `${Math.ceil(range.getBoundingClientRect().height + pad) + 2}px`;
    }
  };
  // Knöpfe über der Aufgabe wie Apple Erinnerungen und Kanban-Karten: links
  // „Complete“, rechts „In eigenem Fenster öffnen“ und „…“ (Duplicate, Move to
  // List, Open in New Window, Delete Task). Kategorie, Priorität und Löschen
  // als eigene Knöpfe entfallen (Werte in den Zeilen darunter, Löschen über
  // „…“, Kontextmenü und Entf-Taste) – das CSS blendet sie aus.
  // Bis zur eigenen Ansicht im Fenster öffnet „In eigenem Fenster“ Thunderbirds
  // Bearbeiten-Fenster
  const actions = doc.getElementById("task-actions-toolbar");
  const btn = (id, title) => {
    const b = doc.createXULElement("toolbarbutton");
    b.id = id;
    b.className = "mc-ta-extra";
    b.setAttribute("tooltiptext", tr(title));
    b.setAttribute("aria-label", tr(title));
    b.setAttribute("tabindex", "0");
    actions?.append(b);
    return b;
  };
  // Der Pfeilteil von „Complete“ bekommt Mausereignisse selbst (CSS: pointer-events), damit nur er beim Überfahren
  // hervorgehoben wird; Thunderbird öffnet das Menü dann nicht mehr von allein, also hier
  const completeBtn = doc.getElementById("task-actions-markcompleted");
  const completeArrow = completeBtn?.querySelector(".toolbarbutton-menubutton-dropmarker");
  const onCompleteArrow = event => {
    const popup = completeBtn.querySelector("menupopup");
    if (event.button != 0 || completeBtn.disabled || !popup) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (popup.state == "open" || popup.state == "showing") {
      popup.hidePopup();
    } else {
      popup.openPopup(completeBtn, "after_start");
    }
  };
  completeArrow?.addEventListener("mousedown", onCompleteArrow);
  const openBtn = solo ? null : btn("mcTaskOpenWindow", "Open in New Window");
  const moreBtn = btn("mcTaskMore", "More");
  moreBtn.setAttribute("aria-haspopup", "menu");
  const openTask = () => {
    const item = tree.currentTask;
    if (item && !solo) {
      openTaskWindow(win, item);
    }
  };
  const duplicateTask = async () => {
    const old = tree.currentTask?.parentItem || tree.currentTask;
    if (!old || !cal.acl.isCalendarWritable(old.calendar)) {
      return;
    }
    const copy = old.clone();
    copy.id = cal.getUUID();
    try {
      await win.doTransaction("add", copy, copy.calendar, null, null);
    } catch (e) {
      log("task duplicate error", e);
    }
  };
  const deleteTask = async () => {
    if (!solo) {
      win.goDoCommand?.("calendar_delete_todo_command");
      return;
    }
    // (im eigenen Fenster: wie Thunderbird mit Rückfrage, dann schließt das Fenster)
    const item = tree.currentTask;
    if (item && cal.acl.isCalendarWritable(item.calendar) && (!Services.prefs.getBoolPref("calendar.item.promptDelete", true) ||
      Services.prompt.confirm(win, tr("Delete Task"), tr("Delete this task?")))) {
      try {
        // Vorkommen einer Serie: wie in der Liste nachfragen, „nur dieses“
        // nimmt das Vorkommen aus der Serie, „alle“ löscht die Serie
        const parent = item.parentItem;
        if (parent && parent != item) {
          const scope = askOccurrence(item, "delete");
          if (scope == "occurrence") {
            const next = parent.clone();
            next.recurrenceInfo.removeOccurrenceAt(item.recurrenceId);
            await win.doTransaction("modify", next, next.calendar, parent, null);
            solo.close();
          } else if (scope == "series") {
            await win.doTransaction("delete", parent, parent.calendar, null, null);
          }
          return;
        }
        await win.doTransaction("delete", item, item.calendar, null, null);
      } catch (e) {
        log("task delete error", e);
      }
    }
  };
  const accel = key => `${IS_MAC ? "⌘" : "Ctrl+"}${key}`;
  let moreMenu = null;
  const openMore = () => {
    const item = tree.currentTask;
    if (!item) {
      return;
    }
    moreMenu?.remove();
    moreMenu = doc.createXULElement("menupopup");
    moreMenu.id = "mcTaskMoreMenu";
    const mi = (label, run, { key = null, disabled = false, cls = null } = {}) => {
      const m = doc.createXULElement("menuitem");
      m.setAttribute("label", tr(label));
      if (key) {
        m.setAttribute("acceltext", key);
      }
      if (disabled) {
        m.setAttribute("disabled", "true");
      }
      if (cls) {
        m.className = cls;
      }
      m.addEventListener("command", run);
      return m;
    };
    const canEdit = writable(item);
    const move = doc.createXULElement("menu");
    move.setAttribute("label", tr("Move to List"));
    const movePop = doc.createXULElement("menupopup");
    const cals = cal.manager.getCalendars().filter(c => !c.getProperty("disabled") && cal.acl.isCalendarWritable(c) &&
      c.getProperty("capabilities.tasks.supported") !== false);
    for (const c of cals) {
      const m = mi(c.name, () => c.id != item.calendar?.id && save(it => (it.calendar = c), c, { series: true }));
      m.setAttribute("type", "radio");
      if (c.id == item.calendar?.id) {
        m.setAttribute("checked", "true");
      }
      movePop.append(m);
    }
    move.append(movePop);
    if (!canEdit || cals.length < 2) {
      move.setAttribute("disabled", "true");
    }
    moreMenu.append(
      mi("Duplicate", duplicateTask, { key: accel("D"), disabled: !cal.acl.isCalendarWritable(item.calendar) }),
      move,
      doc.createXULElement("menuseparator"),
      ...(solo ? [] : [mi("Open in New Window", openTask, { key: accel("O") }), doc.createXULElement("menuseparator")]),
      mi("Delete Task", deleteTask, { key: IS_MAC ? "⌫" : "Del", disabled: !canEdit, cls: "mc-ta-danger" }),
    );
    doc.getElementById("mainPopupSet")?.append(moreMenu) ?? doc.documentElement.append(moreMenu);
    moreMenu.addEventListener("popuphidden", event => event.target == moreMenu && moreMenu.remove());
    moreBtn.setAttribute("open", "true");
    moreMenu.addEventListener("popuphiding", event => event.target == moreMenu && moreBtn.removeAttribute("open"));
    moreMenu.openPopup(moreBtn, "after_end", 0, 2, false, false);
  };
  openBtn?.addEventListener("command", openTask);
  moreBtn.addEventListener("command", openMore);
  // ⌘D und ⌘O in der Aufgabenliste (wie im „…“-Menü angezeigt)
  const onKey = event => {
    if (doc.documentElement.getAttribute("mc-tab") != "tasks" ||
      (!solo && !(event.target == tree || event.target.closest?.("#calendar-task-tree, #mcTaskCards"))) || !tree.currentTask) {
      return;
    }
    // Tippen in Titel oder Notiz (die Notiz ist ein Rahmen mit designMode)
    const t = event.target;
    const inField = !!(t && (/^(input|textarea)$/i.test(t.localName || "") || t.isContentEditable ||
      t.ownerDocument?.designMode == "on"));
    const aktion = taskWindowKey(event, { solo, mac: IS_MAC, inField });
    if (aktion == "close") {
      event.preventDefault();
      win.close();
    } else if (aktion == "duplicate" || aktion == "open") {
      event.preventDefault();
      event.stopPropagation();
      (aktion == "duplicate" ? duplicateTask : openTask)();
    }
  };
  win.addEventListener("keydown", onKey, true);
  restorers.push(() => {
    win.removeEventListener("keydown", onKey, true);
    // (sonst hängt nach einem Update ohne Neustart ein zweiter Listener am Pfeil, das Menü geht auf und gleich wieder zu)
    completeArrow?.removeEventListener("mousedown", onCompleteArrow);
    moreMenu?.remove();
    openBtn?.remove();
    moreBtn.remove();
  });
  const orig = view.onSelect;
  const refresh = () => {
    try {
      render();
      win.requestAnimationFrame(() => {
        sizeNote();
        place();
      });
    } catch (e) {
      log("task info error", e);
    }
  };
  if (!solo) {
    view.onSelect = function (...args) {
      // Thunderbird wählt nach jeder geänderten Aufgabe neu aus (auch Abgleich, andere
      // Geräte): bei offener Eingabe in derselben Aufgabe nichts neu zeichnen, später
      // nachholen; bei einer anderen Aufgabe zuerst die Eingabe für die alte speichern
      const open = editOpen();
      if (open && open.hashId && tree.currentTask?.hashId == open.hashId) {
        pending = true;
        return undefined;
      }
      if (open) {
        try {
          open.flush();
        } catch (e) {
          log("task info flush error", e);
        }
        editing = null;
      }
      pending = false;
      const result = orig.apply(this, args);
      refresh();
      return result;
    };
  }
  frame.addEventListener("load", sizeNote, true);
  frame.addEventListener("load", hookNote, true);
  hookNote();
  render();
  // eigenes Fenster: Abgleich bei offener Eingabe aufschieben (true), nachgeholt über reshow
  if (solo) {
    solo.defer = () => {
      if (editOpen()) {
        pending = true;
        return true;
      }
      return false;
    };
    // Tippen und gleich schließen (⌘W, roter Knopf): offene Eingabe noch speichern – der
    // Zeitgeber nach dem Verlassen des Felds liefe im geschlossenen Fenster nicht mehr
    win.addEventListener("unload", () => {
      closing = true;
      try {
        editOpen()?.flush();
      } catch (e) {
        log("task window flush error", e);
      }
    }, { once: true });
  }
  restorers.push(() => {
    if (!solo) {
      view.onSelect = orig;
    }
    // (Update ohne Neustart mitten im Tippen: kein hängender Zustand)
    editing = null;
    pending = false;
    titleCell?.removeEventListener("click", onTitle);
    titleCell?.removeEventListener("keydown", onTitleKey);
    keyStation(titleCell, false);
    focusAfter = null;
    if (win.__mcEditTaskTitle === onTitle) {
      delete win.__mcEditTaskTitle;
    }
    frame.removeEventListener("load", hookNote, true);
    noteDoc()?.removeEventListener("click", onNoteClick);
    noteDoc()?.removeEventListener("keydown", onNoteKey, true);
    noteBar.remove();
    doc.documentElement.removeAttribute("mc-task-note-edit");
    menu?.remove();
    frame.removeEventListener("load", sizeNote, true);
    frame.style.removeProperty("height");
    if (wrapperFlex != null) {
      wrapper.setAttribute("flex", wrapperFlex);
    }
    box.remove();
    doc.documentElement.removeAttribute("mc-task-info");
    doc.documentElement.removeAttribute("mc-task-note");
  });
  return solo ? refresh : undefined;
}

// Aufgabe in eigenem Fenster (neue Detailansicht 5c/5d): dieselbe Ansicht wie die
// Detailspalte, oben „Complete“ und „…“. Doppelklick, Enter, ⌘O, „Edit Task“ und
// der Knopf „In eigenem Fenster öffnen“ kommen hierher. Das Fenster ist ein leeres
// Chrome-Fenster (leeres Chrome-Dokument), das die Elemente der Detailspalte unter denselben
// Kennungen nachbaut – so gelten Stil und Logik (hookTaskInfo) unverändert.
const TASK_WINDOWS = new Map();

// Thunderbirds „Aufgabe bearbeiten“ (Doppelklick in der Tabelle, Enter, Kontextmenü
// „Edit Task“, Erinnerungen …) öffnet das Aufgabenfenster statt des Bearbeiten-Dialogs
function hookTaskOpen(win, restorers) {
  const orig = win.modifyEventWithDialog;
  if (typeof orig != "function" || orig.__mcTaskWindow) {
    return;
  }
  const { outer: wrapped, restore } = wrapFn(win, "modifyEventWithDialog", () => function (item, ...rest) {
    let task = false;
    try {
      task = !!item && item instanceof Ci.calITodo && !rest[2];
    } catch {} // gewollt: kein Kalenderobjekt, wie Termin behandeln
    if (task) {
      openTaskWindow(win, item).catch(e => log("task window error", e));
      return undefined;
    }
    return orig.call(this, item, ...rest);
  });
  wrapped.__mcTaskWindow = true;
  restorers.push(restore);
  // Neue Aufgabe (5d/5d): ohne Bearbeiten-Dialog – sie entsteht sofort und steht
  // gewählt in der Detailspalte mit dem Titel zum Eintippen bzw. außerhalb des
  // Aufgaben-Space im eigenen Aufgabenfenster. (__mcOrig: alter Dialog, nur noch
  // für den Umschalter „Event | Task“ im großen Termin-Dialog)
  const origNew = win.createTodoWithDialog;
  if (typeof origNew == "function" && !origNew.__mcOrig) {
    const wrappedNew = function (...args) {
      createTaskDirect(win, ...args).then(done => {
        if (!done) {
          origNew.apply(win, args);
        }
      }, e => {
        log("task create error", e);
        origNew.apply(win, args);
      });
    };
    wrappedNew.__mcOrig = origNew;
    win.createTodoWithDialog = wrappedNew;
    restorers.push(() => {
      if (win.createTodoWithDialog === wrappedNew) {
        win.createTodoWithDialog = origNew;
      }
    });
  }
}

async function createTaskDirect(win, calendar, dueDate, summary, todo, initialDate) {
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const { CalTodo } = ChromeUtils.importESModule("resource:///modules/CalTodo.sys.mjs");
  const usable = c => {
    try {
      return !!c && !c.getProperty("disabled") && cal.acl.isCalendarWritable(c) && cal.acl.userCanAddItemsToCalendar(c) &&
        c.getProperty("capabilities.tasks.supported") !== false;
    } catch {
      return false;
    }
  };
  let item;
  if (todo) {
    item = todo.clone();
  } else {
    item = new CalTodo();
    win.setDefaultItemValues?.(item, calendar, null, dueDate, initialDate);
    if (summary) {
      item.title = summary;
    }
  }
  let target = [calendar, todo?.calendar, item.calendar, win.getSelectedCalendar?.()].find(usable) ||
    cal.manager.getCalendars().find(usable);
  if (!target) {
    return false;
  }
  const named = !!item.title;
  if (!named) {
    item.title = tr("New Task");
  }
  item.id = cal.getUUID();
  item.calendar = target;
  await win.doTransaction("add", item, target, null, null);
  let added = item;
  try {
    added = (await target.getItem(item.id)) || item;
  } catch {} // Kandidat fürs Protokoll: es geht mit dem eigenen Stand weiter
  // Titel erst zum Eintippen öffnen, wenn die Ansicht die Aufgabe zeigt
  const editTitle = async (w, ready) => {
    for (let i = 0; i < 40 && !ready(); i++) {
      await new Promise(r => win.setTimeout(r, 25));
    }
    w.__mcEditTaskTitle?.();
  };
  const doc = win.document;
  const tree = doc.getElementById("calendar-task-tree");
  // im Aufgaben-Space: neue Aufgabe in der Liste wählen, Titel zum Eintippen
  if (doc.documentElement.getAttribute("mc-tab") == "tasks" && tree?.view) {
    let index = -1;
    for (let i = 0; i < 40 && index < 0; i++) {
      index = (tree.mTaskArray || []).findIndex(t => t.id == item.id);
      if (index < 0) {
        await new Promise(r => win.setTimeout(r, 50));
      }
    }
    if (index >= 0) {
      tree.view.selection.select(index);
      tree.ensureRowIsVisible?.(index);
      if (!named) {
        const cell = doc.getElementById("calendar-task-details-title");
        await editTitle(win, () => tree.currentTask?.id == item.id && cell?.textContent == item.title);
      }
      return true;
    }
  }
  const nw = await openTaskWindow(win, added);
  if (nw && !named) {
    await editTitle(nw, () => nw.document?.getElementById("calendar-task-details-title")?.textContent == item.title);
  }
  return true;
}

// Schrift Inter im Aufgabenfenster: die Seite verbietet per Sicherheitsregel das Laden von Schriften (das @font-face
// in theme.css lässt sie deshalb aus), Schriften aus übergebenen Daten erlaubt sie – die Dateien einmal lesen und als
// FontFace übergeben. Auch am Mac (dort ungenutzt, die Prüfung „Schrift: Aufgabenfenster …“ blendet Inter ein)
let taskFontData = null;
async function addTaskWindowFont(main, nw) {
  try {
    taskFontData ??= Promise.all(["InterVariable.woff2", "InterVariable-Italic.woff2"].map(async name =>
      (await main.fetch(`chrome://mailcards/content/${name}`)).arrayBuffer()));
    const [normal, italic] = await taskFontData;
    for (const [data, style] of [[normal, "normal"], [italic, "italic"]]) {
      const face = new nw.FontFace("Inter", data.slice(0), { style, weight: "100 900", display: "block" });
      nw.document.fonts.add(face);
    }
  } catch (e) {
    taskFontData = null;
    log("task window font error", String(e).slice(0, 120));
  }
}

// Adresse aus einer Aufgabe öffnen: Webseiten im Standardbrowser (loadURI tut ohne Herkunft seit Thunderbird 140
// nichts, GitHub #56). Alles andere bleibt ohne Herkunft: die Aufgabe kann aus einem fremden Kalender stammen
function openTaskLink(url) {
  const main = Services.wm.getMostRecentWindow("mail:3pane");
  if (/^https?:/i.test(url) && typeof main?.openLinkExternally == "function") {
    main.openLinkExternally(url);
    return;
  }
  Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService)
    .loadURI(Services.io.newURI(url));
}

async function openTaskWindow(main, item) {
  let key = `${item.calendar?.id}:${item.hashId}`;
  const open = TASK_WINDOWS.get(key);
  if (open && !open.closed) {
    open.focus();
    return open;
  }
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  // Leeres Chrome-Dokument mit XUL-Wurzel statt about:blank: nur dort wirken customtitlebar/chromemargin
  // nachträglich (about:blank hat eine HTML-Wurzel – das Fenster behielt seine Titelleiste, Complete und „…“
  // standen darunter statt in der Zeile der Fensterknöpfe)
  const BLANK = "chrome://extensions/content/dummy.xhtml";
  const nw = main.openDialog(BLANK, "_blank", "chrome,dialog=no,resizable,minimizable,width=500,height=640");
  TASK_WINDOWS.set(key, nw);
  for (let tries = 0; tries < 200 && !(nw.location?.href == BLANK && nw.document?.readyState == "complete"); tries++) {
    await new Promise(r => main.setTimeout(r, 25));
  }
  const doc = nw.document;
  if (nw.closed || nw.location?.href != BLANK || !doc.documentElement) {
    TASK_WINDOWS.delete(key);
    return null;
  }
  try {
    Services.scriptloader.loadSubScript("chrome://global/content/customElements.js", nw);
    // (Stilblätter über windowUtils: die Seite erlaubt per CSP nur chrome:, das Design kommt als Nutzer-Stilblatt)
    for (const href of ["chrome://global/skin/global.css", "chrome://messenger/skin/messenger.css"]) {
      nw.windowUtils.loadSheetUsingURIString(href, nw.windowUtils.AUTHOR_SHEET);
    }
    if (ThemeSheet.active && nw.__mcTheme != ThemeSheet.uri) {
      nw.windowUtils.loadSheetUsingURIString(ThemeSheet.uri, nw.windowUtils.USER_SHEET);
      nw.__mcTheme = ThemeSheet.uri;
      await addTaskWindowFont(main, nw);
    }
    // Körper wie bisher (Stilregeln „:root[mc-task-window] > body“)
    const body = doc.createElementNS("http://www.w3.org/1999/xhtml", "body");
    doc.documentElement.append(body);
    cardWindow(nw);
    const root = doc.documentElement;
    root.setAttribute("mc-tab", "tasks");
    root.setAttribute("mc-task-window", "");
    const X = "http://www.w3.org/1999/xhtml";
    const xul = (tag, id, cls) => {
      const e = doc.createXULElement(tag);
      if (id) {
        e.id = id;
      }
      if (cls) {
        e.className = cls;
      }
      return e;
    };
    const html = (tag, id) => {
      const e = doc.createElementNS(X, tag);
      if (id) {
        e.id = id;
      }
      return e;
    };
    // Aufbau wie die Detailspalte der Aufgaben in Thunderbird (nur, was die Ansicht braucht)
    const container = xul("vbox", "calendar-task-details-container");
    const details = xul("hbox", "calendar-task-details");
    const actionsBox = xul("hbox", "other-actions-box");
    const toolbox = xul("vbox", "task-actions-toolbox");
    const toolbar = xul("hbox", "task-actions-toolbar");
    toolbar.setAttribute("role", "toolbar");
    const complete = xul("toolbarbutton", "task-actions-markcompleted", "toolbarbutton-1 message-header-view-button");
    complete.append(xul("image", null, "toolbarbutton-icon"), xul("label", null, "toolbarbutton-text"));
    complete.setAttribute("tabindex", "0");
    toolbar.append(complete);
    toolbox.append(toolbar);
    actionsBox.append(toolbox);
    const detailsBox = xul("hbox", "calendar-task-details-box");
    const grid = html("table", "calendar-task-details-grid");
    const titleRow = html("tr", "calendar-task-details-title-row");
    const titleCell = html("td", "calendar-task-details-title");
    titleCell.className = "task-details-value";
    titleRow.append(html("th"), titleCell);
    grid.append(titleRow);
    detailsBox.append(grid);
    details.append(actionsBox, detailsBox);
    const wrapper = xul("hbox", "calendar-task-details-description-wrapper");
    const frame = html("iframe", "calendar-task-details-description");
    // Inhaltsrahmen wie in Thunderbird (fremder Beschreibungstext, keine Programmrechte); vor dem Einhängen setzen
    frame.setAttribute("type", "content");
    wrapper.append(frame);
    container.append(details, wrapper);
    body.append(container);
    // (Thunderbirds Transaktionen, Rückgängig inklusive, liegen im Hauptfenster)
    nw.doTransaction = (...args) => main.doTransaction(...args);
    const solo = { tree: { currentTask: item }, close: () => nw.close() };
    const restorers = [];
    const refresh = hookTaskInfo(nw, restorers, solo);
    const taskCss = `resource://mailcards/taskdesc.css?v=${extensionVersion}`;
    const fill = () => {
      const task = solo.tree.currentTask;
      // (XUL-Wurzel: document.title lässt sich nicht setzen, es liest aber ein HTML-<title> – das legen wir an)
      let titleEl = doc.querySelector("title");
      if (!titleEl) {
        titleEl = doc.createElementNS("http://www.w3.org/1999/xhtml", "title");
        doc.documentElement.prepend(titleEl);
      }
      titleEl.textContent = task.title || tr("Task");
      titleCell.textContent = task.title || "";
      const body = frame.contentDocument?.body;
      if (body && frame.contentDocument.designMode != "on") {
        // (mit Formatierung wie in Thunderbirds Detailspalte; Links öffnen im Browser)
        const frag = cal.view.textToHtmlDocumentFragment(task.descriptionText || "", frame.contentDocument, task.descriptionHTML);
        for (const a of frag.querySelectorAll("a")) {
          a.addEventListener("click", event => {
            event.preventDefault();
            if (event.isTrusted && frame.contentDocument.designMode != "on") {
              try {
                openTaskLink(a.getAttribute("href"));
              } catch {} // Kandidat fürs Protokoll: Klick ohne Wirkung, der Nutzer merkt es
            }
          });
        }
        body.replaceChildren(frag);
        const cw = frame.contentWindow;
        if (cw && cw.__mcDesc != taskCss) {
          try {
            cw.windowUtils.loadSheetUsingURIString(taskCss, cw.windowUtils.USER_SHEET);
            cw.__mcDesc = taskCss;
          } catch {} // gewollt: Rahmen schon entladen, beim nächsten Laden erneut
        }
      }
      complete.setAttribute("tooltiptext", tr(task.isCompleted ? "Mark Not Completed" : "Complete"));
      complete.setAttribute("aria-label", tr(task.isCompleted ? "Mark Not Completed" : "Complete"));
      complete.toggleAttribute("data-done", !!task.isCompleted);
      complete.toggleAttribute("disabled", !cal.acl.isCalendarWritable(task.calendar));
    };
    const show = () => {
      fill();
      refresh?.();
    };
    // (abgebrochene Rückfrage bei einem Vorkommen: gespeicherten Stand wieder zeigen)
    solo.reshow = show;
    // Der Rahmen lädt about:blank erst nach dem Einhängen – dann erst füllen
    frame.addEventListener("load", show, { once: true });
    complete.addEventListener("command", () => {
      const task = solo.tree.currentTask;
      const done = !task.isCompleted;
      saveTaskChange(nw, task, stageChange(done ? 2 : 0)).catch(e => log("task complete error", e));
    });
    // (kein eigener Klick-Lauscher: der Klick löst „command“ schon selbst aus, mit doCommand()
    // dazu lief jede Änderung zweimal – die zweite schrieb noch, als das Fenster schon fertig aussah)
    // Änderungen von außen (auch die eigenen) zeigen: neuer Stand bzw. Fenster zu bei gelöschter Aufgabe
    const observer = {
      QueryInterface: ChromeUtils.generateQI(["calIObserver"]),
      onStartBatch() {},
      onEndBatch() {},
      onLoad() {},
      onAddItem() {},
      onError() {},
      onPropertyChanged() {},
      onPropertyDeleting() {},
      onModifyItem(newItem) {
        const cur = solo.tree.currentTask;
        if (newItem.id == cur.id && newItem.calendar?.id == cur.calendar?.id) {
          // (Vorkommen einer Serie: Thunderbird meldet die ganze Serie – das Fenster
          // bleibt beim Vorkommen, sonst zeigte es nach dem Ändern die Serie)
          const info = cur.recurrenceId ? newItem.recurrenceInfo : null;
          // Nur dieses Vorkommen gelöscht: Thunderbird ändert die Serie (removeOccurrenceAt → negatives
          // Datum) statt onDeleteItem zu melden, getOccurrenceFor liefert trotzdem ein Vorkommen – Fenster zu
          if (info?.getRecurrenceItems().some(r => r.isNegative && r.date?.compare(cur.recurrenceId) == 0)) {
            nw.close();
            return;
          }
          const occ = info ? info.getOccurrenceFor(cur.recurrenceId) : null;
          solo.tree.currentTask = occ || newItem;
          // (offene Eingabe: Getipptes bleibt, der neue Stand kommt nach ihrem Ende)
          if (!solo.defer?.()) {
            show();
          }
        }
      },
      onDeleteItem(gone) {
        const cur = solo.tree.currentTask;
        if (gone.id != cur.id) {
          return;
        }
        const target = solo.tree.__mcMovingTo;
        solo.tree.__mcMovingTo = null;
        if (!target || target.id == calendar.id) {
          nw.close();
          return;
        }
        // eigenes „Move to List“: Beobachter und Fensterschlüssel ziehen in die neue Liste um
        currentTaskState(cur, target).then(moved => {
          if (!moved || nw.closed) {
            nw.close();
            return;
          }
          calendar.removeObserver(observer);
          calendar = target;
          calendar.addObserver(observer);
          TASK_WINDOWS.delete(key);
          key = `${target.id}:${moved.hashId}`;
          TASK_WINDOWS.set(key, nw);
          solo.tree.currentTask = moved;
          if (!solo.defer?.()) {
            show();
          }
        }).catch(e => {
          log("task window move error", e);
          nw.close();
        });
      },
    };
    let calendar = item.calendar;
    calendar.addObserver(observer);
    const onKey = event => {
      if (event.key == "Escape" && !event.defaultPrevented && !doc.querySelector("input:focus, .mc-ti-input")) {
        nw.close();
      }
    };
    nw.addEventListener("keydown", onKey);
    const closeWith = () => nw.close();
    main.addEventListener("unload", closeWith, { once: true });
    nw.addEventListener("unload", () => {
      TASK_WINDOWS.delete(key);
      try {
        calendar.removeObserver(observer);
      } catch {} // gewollt: Beobachter schon entfernt
      main.removeEventListener("unload", closeWith);
      for (const r of restorers.reverse()) {
        try {
          r();
        } catch {} // gewollt: Fenster schon weg, übrige Aufräumer laufen weiter
      }
    }, { once: true });
    if (frame.contentDocument?.readyState == "complete") {
      show();
    }
    nw.focus();
  } catch (e) {
    log("task window error", e);
  }
  return nw;
}

function hookTaskCards(win, restorers) {
  const doc = win.document;
  const tree = doc.getElementById("calendar-task-tree");
  const box = tree?.parentElement;
  if (!tree || !box || doc.getElementById("mcTaskCards")) {
    return;
  }
  // leiser Schatten der Kanban-Spalten: gescrollt markieren (Aufgaben liegen im Hauptfenster)
  hookScrollEdge(doc, ".mc-tb-cards, #mcTaskCards", restorers);
  const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
  const X = "http://www.w3.org/1999/xhtml";
  const el = (tag, cls, text) => {
    const e = doc.createElementNS(X, tag);
    if (cls) {
      e.className = cls;
    }
    if (text != null) {
      e.textContent = text;
    }
    return e;
  };
  const list = el("div");
  list.id = "mcTaskCards";
  list.setAttribute("role", "presentation");
  tree.before(list);
  const locale = regionLocale();
  const fmtDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
  const fmtDayYear = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
  const fmtTime = { format: d => systemTime(d) };
  const rel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  // Fälligkeit wie in Apple Erinnerungen: „Heute, 14:00“, „Morgen“, „3. Nov.“
  const dateText = date => {
    if (!date?.isValid) {
      return null;
    }
    const js = zoneDate(cal, date);
    const now = zoneNow(cal);
    const days = Math.round((dayStart(js) - dayStart(now)) / 86400000);
    let text = Math.abs(days) <= 1 ? rel.format(days, "day") : (js.getFullYear() == now.getFullYear() ? fmtDay : fmtDayYear).format(js);
    text = text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
    if (!date.isDate) {
      text += ", " + fmtTime.format(js);
    }
    return text;
  };
  const dueText = task => {
    const due = task.dueDate;
    const text = dateText(due);
    if (!text) {
      return null;
    }
    const days = Math.round((dayStart(zoneDate(cal, due)) - dayStart(zoneNow(cal))) / 86400000);
    // (abgesagt: nie überfällig rot, D5)
    return { text, overdue: !task.isCompleted && !isTaskCancelled(task) && (due.isDate ? days < 0 : cal.dtz.dateTimeToJsDate(due.getInTimezone(cal.dtz.defaultTimezone)) < new Date()) };
  };
  const color = calendar => {
    try {
      return calendar.getProperty("color") || "#007AFF";
    } catch {
      return "#007AFF";
    }
  };
  let pending = false;
  // Karten wiederverwenden: Thunderbird ersetzt nur geänderte Aufgaben durch neue
  // Objekte, unveränderte bleiben dieselben. full: alles neu (Zeitgeber wegen
  // „Today“/überfällig, Ansichtswechsel); sonst nur neue und geänderte Karten bauen
  let full = true;
  let lastTerm = null;
  const cardKey = task => `${color(task.calendar)}|${task.calendar?.name || ""}|${cal.dtz.defaultTimezone?.tzid || ""}`;
  // eine Karte für eine Aufgabe (ohne Index, Auswahl und „wird gezogen“, die setzt render je Aufbau)
  const buildCard = (task, term) => {
    const card = el("div", "mc-tc");
    card.__mcTask = task;
    card.toggleAttribute("data-completed", !!task.isCompleted);
    const cancelled = isTaskCancelled(task);
    card.toggleAttribute("data-cancelled", cancelled);
    // Aufbau nach Entwurf I (Entscheidung des Maintainers vom 6.11.2026):
    // links der Farbstreifen der Liste (so hoch wie der Inhalt, mindestens
    // 48 px), oben der Titel mit Priorität; darunter nur, was es gibt: Datum,
    // Ort, Beschreibung, Kategorien. Statt Fortschrittsstrich und „n %“ steht
    // unten rechts der Zustand mit grauem Ring wie im Menü „Status“, eine
    // offene Aufgabe zeigt nichts (Maintainer 11.11.2026: Fortschrittsbalken
    // „Durch drei Zustände ersetzen“; designer 22.12.2026, D1); Abgesagte grau
    // mit „Cancelled“ (D5). Kein Abhak-Kreis mehr (zu oft versehentlich erledigt)
    card.style.setProperty("--mc-tc-color", color(task.calendar));
    const stage = taskShownStage(task);
    card.dataset.stage = cancelled ? "cancelled" : TASK_STAGES[stage][0];
    const title = el("div", "mc-tc-title");
    // Priorität wie Apple: „!!!“ hoch, „!!“ mittel, „!“ niedrig vor dem Titel
    const prio = task.priority;
    if (prio >= 1 && prio <= 9) {
      title.append(el("span", "mc-tc-prio", prio <= 4 ? "!!!" : prio == 5 ? "!!" : "!"));
    }
    title.append(task.title || "");
    card.append(el("span", "mc-tc-stripe"), title);
    if (stage) {
      card.append(el("span", "mc-tc-state", tr(cancelled ? "Cancelled" : TASK_STAGES[stage][1])));
    }
    const due = dueText(task);
    const start = dateText(task.entryDate);
    if (due || start) {
      const row = el("div", "mc-tc-row mc-tc-due", start && due ? `${start} – ${due.text}` : due ? due.text : start);
      row.dataset.icon = "calendar";
      row.toggleAttribute("data-overdue", !!due?.overdue);
      card.append(row);
    }
    const where = task.getProperty?.("LOCATION");
    if (where) {
      const row = el("div", "mc-tc-row mc-tc-where", where);
      row.dataset.icon = "location";
      card.append(row);
    }
    const note = (task.descriptionText || task.getProperty?.("DESCRIPTION") || "").trim();
    if (note) {
      card.append(el("div", "mc-tc-note", note));
    }
    // Kategorien als Kapseln; eine Liste mit ⚠️ im Namen (iCloud: nicht mehr
    // abgeglichen) ebenso – die Liste selbst zeigt der Streifen
    const chips = task.getCategories?.() || [];
    if (/⚠/.test(task.calendar?.name || "")) {
      chips.unshift(task.calendar.name);
    }
    if (chips.length) {
      const cats = el("div", "mc-tc-cats");
      cats.append(...chips.map(c => el("span", "mc-tc-chip", c)));
      card.append(cats);
    }
    // Suchtreffer gelb hinterlegt wie in der Mail (Suchfeld oben filtert die Liste)
    if (term) {
      for (const part of card.querySelectorAll(".mc-tc-title, .mc-tc-where, .mc-tc-note, .mc-tc-chip")) {
        markHits(part, term);
      }
    }
    // (Streifen und Zustand reichen über alle Zeilen der Karte)
    card.style.setProperty("--mc-tc-rows", card.children.length - (stage ? 2 : 1));
    card.__mcKey = cardKey(task);
    return card;
  };
  const render = () => {
    pending = false;
    if (!list.isConnected || !doc.documentElement.hasAttribute("mc-task-list")) {
      return;
    }
    const tasks = tree.mTaskArray || [];
    const sel = tree.view?.selection;
    const term = (doc.getElementById("task-text-filter-field")?.value || "").trim();
    // vorhandene Karten nach ihrer Aufgabe (nicht bei vollem Aufbau oder geändertem Suchbegriff)
    const old = !full && term === lastTerm
      ? new Map([...list.querySelectorAll(".mc-tc[data-index]")].filter(c => c != drag && c.__mcTask).map(c => [c.__mcTask, c]))
      : null;
    full = false;
    lastTerm = term;
    let built = 0;
    const cards = tasks.map((task, i) => {
      let card = old?.get(task);
      if (!card || card.__mcKey != cardKey(task)) {
        card = buildCard(task, term);
        built++;
      }
      card.dataset.index = i;
      card.toggleAttribute("data-dragging", !!drag && drag.__mcHash == task.hashId);
      if (sel?.isSelected(i)) {
        card.setAttribute("aria-selected", "true");
      } else {
        card.removeAttribute("aria-selected");
      }
      return card;
    });
    list.__mcBuilt = built; // (Zahl neu gebauter Karten des letzten Aufbaus, für die Prüfung)
    // (eine Zeile in Bearbeitung nicht umhängen – sie verlöre den Fokus)
    if (doc.documentElement.hasAttribute("mc-task-board")) {
      renderBoard(tasks, cards);
    } else if (editing?.parentNode == list) {
      for (const child of [...list.children]) {
        if (child != editing) {
          child.remove();
        }
      }
      editing.before(...cards);
    } else {
      // (in „Completed“ ohne Zeile „New Task“: eine neue Aufgabe wäre dort sofort verschwunden)
      const listKey = Services.prefs.getCharPref("extensions.mailcards.taskList", "all");
      const withRow = listKey != "completed";
      // (stimmt die Reihenfolge schon, nichts umhängen; eine Zeile „New Task“ nach
      // beendeter Eingabe noch mit data-editing wird dagegen durch eine frische ersetzt)
      const now = [...list.children];
      const last = now[cards.length];
      const same = now.length == cards.length + (withRow ? 1 : 0) && cards.every((c, i) => now[i] == c) &&
        (!withRow || (last.classList.contains("mc-tc-new") && !last.hasAttribute("data-editing")));
      if (!same) {
        list.replaceChildren(...cards, ...(withRow ? [newTaskRow()] : []));
      }
    }
    list.toggleAttribute("data-focused", doc.activeElement == tree);
    // Wechsel von gescrollten Karten zu Kanban (und zurück): die Liste steht
    // danach ohne Scroll-Ereignis wieder ganz oben, der Schatten blieb stehen
    // (Attribut und Stärke zurück)
    if (list.hasAttribute("data-mc-scrolled") && !list.scrollTop) {
      setVar(list, "--mc-edge-k", "0");
      list.removeAttribute("data-mc-scrolled");
    }
    enhancer?.updateListHeader?.(win); // Anzahl im Listenkopf
  };
  // Kanban-Ansicht: drei Spalten nach Zustand – „Open“, „In Progress“ (auch
  // Status in Arbeit ohne Prozentwert), „Completed“ (samt Abgesagten, D5), je
  // mit Anzahl im Kopf; „New Task“ unter der ersten Spalte. Die Karten sind
  // dieselben wie in der Kartenansicht (Auswahl, Kontextmenü, Doppelklick gleich)
  const BOARD_COLUMNS = TASK_STAGES;
  const stageOf = taskShownStage;
  const renderBoard = (tasks, cards) => {
    const groups = BOARD_COLUMNS.map(() => []);
    cards.forEach((card, i) => groups[stageOf(tasks[i])].push(card));
    let cols = [...list.children].filter(c => c.classList.contains("mc-tb-col"));
    if (cols.length != BOARD_COLUMNS.length || list.children.length != cols.length + (drag ? 1 : 0)) {
      cols = BOARD_COLUMNS.map(([key, label]) => {
        const col = el("div", "mc-tb-col");
        col.dataset.stage = key;
        const head = el("div", "mc-tb-head");
        head.append(el("span", "mc-tb-title", tr(label)), el("span", "mc-tb-count"));
        col.append(head, el("div", "mc-tb-cards"));
        return col;
      });
      // (eine gezogene Karte bleibt sichtbar)
      list.replaceChildren(...cols, ...(drag ? [drag] : []));
    }
    cols.forEach((col, k) => {
      col.querySelector(".mc-tb-count").textContent = String(groups[k].length);
      const body = col.querySelector(".mc-tb-cards");
      if (k == 0 && editing?.parentNode == body) {
        for (const child of [...body.children]) {
          if (child != editing) {
            child.remove();
          }
        }
        editing.before(...groups[k]);
      } else {
        body.replaceChildren(...groups[k], ...(k == 0 ? [newTaskRow()] : []));
      }
    });
  };
  // Karte in eine andere Spalte ziehen setzt den Zustand (setTaskStage; eine
  // abgesagte nach Open oder In Progress gilt wieder als offen bzw. in Arbeit,
  // D5; Entscheidung des Maintainers vom 9.11.2026), über Thunderbirds Transaktion (mit Rückgängig). Beim Ziehen
  // folgt eine Kopie der Karte der Maus, die Zielspalte ist umrandet
  const setStage = async (task, k) => {
    if (!task || stageOf(task) == k) {
      return;
    }
    try {
      if (!cal.acl.isCalendarWritable(task.calendar) || !cal.acl.userCanModifyItem(task)) {
        return;
      }
    } catch {
      return;
    }
    try {
      await saveTaskChange(win, task, stageChange(k));
    } catch (e) {
      log("task board move error", e);
    }
  };
  let drag = null, endDrag = null;
  const startDrag = (down, i) => {
    endDrag?.(false); // (ein Ziehen ohne mouseup nicht weiterführen)
    // (die Aufgabe der Karte selbst, nicht über die Zeilennummer – die Liste
    // ordnet sich nach einer Änderung neu, bevor die Karten nachziehen)
    const card = down.target.closest(".mc-tc");
    const task = card?.__mcTask || tree.mTaskArray?.[i];
    if (!card || !task) {
      return;
    }
    let over = null;
    const move = e => {
      if (!drag) {
        if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) {
          return;
        }
        const r = card.getBoundingClientRect();
        drag = card.cloneNode(true);
        drag.removeAttribute("data-index");
        drag.removeAttribute("aria-selected");
        drag.classList.add("mc-tb-ghost");
        drag.style.width = `${r.width}px`;
        drag.__dx = down.clientX - r.left;
        drag.__dy = down.clientY - r.top;
        drag.__mcHash = task.hashId;
        list.append(drag);
        for (const k of list.querySelectorAll(".mc-tc[data-index]")) {
          k.toggleAttribute("data-dragging", k.__mcTask?.hashId == task.hashId);
        }
      }
      drag.style.left = `${e.clientX - drag.__dx}px`;
      drag.style.top = `${e.clientY - drag.__dy}px`;
      const col = doc.elementFromPoint(e.clientX, e.clientY)?.closest?.(".mc-tb-col") || null;
      if (col != over) {
        over?.removeAttribute("data-drop");
        over = col;
        over?.setAttribute("data-drop", "");
      }
    };
    const up = (drop = true) => {
      endDrag = null;
      win.removeEventListener("mousemove", move, true);
      win.removeEventListener("mouseup", up, true);
      const moved = !!drag && drop !== false;
      drag?.remove();
      drag = null;
      for (const k of list.querySelectorAll("[data-dragging]")) {
        k.removeAttribute("data-dragging");
      }
      over?.removeAttribute("data-drop");
      if (moved && over) {
        setStage(task, [...list.querySelectorAll(".mc-tb-col")].indexOf(over));
      }
    };
    endDrag = up;
    win.addEventListener("mousemove", move, true);
    win.addEventListener("mouseup", up, true);
  };
  // Neue Aufgabe wie in Apple Erinnerungen (Aufgaben 4/5): unter der letzten
  // Karte eine leere Zeile mit grauem Kreis und „New Task“ – Klick und gleich
  // tippen, Enter legt die Aufgabe in der gewählten Liste an (und öffnet die
  // nächste Zeile), Esc bzw. leer verwirft; „+“ oben bleibt. Beim Neuaufbau der
  // Karten bleibt eine Zeile in Bearbeitung stehen
  let editing = null;
  const newTaskRow = () => {
    if (editing) {
      return editing;
    }
    const row = el("div", "mc-tc mc-tc-new");
    row.append(el("div", "mc-tc-body mc-tc-new-text", tr("New Task")));
    return row;
  };
  // vom Kalender abgelehnte neue Aufgabe: Hinweis, und der Titel steht wieder in
  // der Zeile, wenn sie noch leer offen ist; sonst holt ihn „Edit“ dorthin zurück
  // (ohne Zeile, z. B. in der Tabelle oder in Mail: ins Schnellfenster)
  const newTaskRejected = (row, task, calendar) => {
    const input = editing == row ? row.querySelector("input") : null;
    if (input && !input.value) {
      input.value = task.title;
      row.__mcRetry = { title: task.title, id: task.id };
      row.__mcFailed = showSaveFailed(win, task.title, calendar);
      return;
    }
    showSaveFailed(win, task.title, calendar, () => {
      const next = list.checkVisibility() ? list.querySelector(".mc-tc-new:not([data-editing])") : null;
      if (next && startNewTask(next, { title: task.title, id: task.id })) {
        return true;
      }
      if (!enhancer) {
        return false;
      }
      // (Titel wörtlich, Merkmale der Liste mitgeben: das Schnellfenster hat dafür keine Felder)
      const keep = {
        due: task.dueDate?.isValid ? new Date(task.dueDate.year, task.dueDate.month, task.dueDate.day) : null,
        priority: task.priority || 0,
        archived: isTaskArchived(task),
        inProgress: task.status == "IN-PROCESS",
      };
      enhancer.openQuickCreate(win, "task", null, null,
        { values: { title: task.title, calendar: calendar.id }, uid: task.id, literal: true, keep });
      return true;
    });
  };
  const startNewTask = (row, again = null) => {
    const calendar = win.getSelectedCalendar?.();
    if (!calendar || calendar.readOnly || editing) {
      return false;
    }
    const input = el("input", "mc-tc-new-input");
    input.value = again?.title || "";
    row.__mcRetry = again;
    input.setAttribute("aria-label", tr("New Task"));
    row.querySelector(".mc-tc-body").replaceChildren(input);
    row.setAttribute("data-editing", "");
    editing = row;
    const settled = () => {
      row.__mcFailed?.();
      row.__mcFailed = null;
      row.__mcRetry = null;
    };
    const stop = () => {
      settled();
      editing = null;
      // Fokus zurück auf die Liste, die die Pfeiltasten annimmt, nur wenn er im Feld stand
      if (doc.activeElement == input) {
        tree.focus();
      }
      schedule();
    };
    input.addEventListener("keydown", event => {
      event.stopPropagation();
      if (event.key == "Escape") {
        event.preventDefault();
        stop();
        return;
      }
      if (event.key != "Enter") {
        return;
      }
      event.preventDefault();
      const title = input.value.trim();
      if (!title) {
        stop();
        return;
      }
      try {
        const { CalTodo } = ChromeUtils.importESModule("resource:///modules/CalTodo.sys.mjs");
        const task = new CalTodo();
        task.title = title;
        task.calendar = calendar;
        // (derselbe Titel noch einmal: dieselbe Kennung, siehe Schnellfenster)
        task.id = row.__mcRetry?.title == title ? row.__mcRetry.id : cal.getUUID();
        // in „Today“ bzw. „Scheduled“ fällig heute, in „In Progress“ in Arbeit – sonst verschwände sie gleich aus der Ansicht
        const key = Services.prefs.getCharPref("extensions.mailcards.taskList", "all");
        if (key == "today" || key == "scheduled") {
          const due = cal.dtz.now();
          due.isDate = true;
          task.dueDate = due;
        } else if (key == "important") {
          task.priority = 1;
        } else if (key == "archived") {
          task.setProperty(TASK_ARCHIVED_PROP, "1");
        } else if (key == "progress") {
          setTaskStage(task, 1); // „in Arbeit“ mit 50 % (Thunderbirds Filter braucht den Prozentwert)
        }
        win.doTransaction("add", task, calendar, null, null).catch(e => {
          log("new task error", String(e).slice(0, 160));
          if (!win.closed && list.isConnected && !Services.startup.shuttingDown) {
            newTaskRejected(row, task, calendar);
          }
        });
      } catch (e) {
        log("new task error", e);
      }
      settled();
      input.value = "";
    });
    input.addEventListener("blur", () => win.setTimeout(() => {
      if (editing == row && doc.activeElement != input) {
        const title = input.value.trim();
        if (title) {
          input.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Enter" }));
        }
        stop();
      }
    }, 0));
    input.focus();
    return true;
  };
  const schedule = () => {
    if (!pending) {
      pending = true;
      win.requestAnimationFrame(render);
    }
  };
  // Thunderbird meldet Änderungen der Liste über diese Methoden des Baums
  const wrapped = [];
  for (const name of ["invalidate", "invalidateRow", "invalidateRange", "rowCountChanged"]) {
    const orig = tree[name];
    if (typeof orig != "function") {
      continue;
    }
    tree[name] = function (...args) {
      schedule();
      return orig.apply(this, args);
    };
    wrapped.push([name, orig]);
  }
  const onSelect = () => {
    const sel = tree.view?.selection;
    for (const card of list.querySelectorAll(".mc-tc[data-index]")) {
      card.toggleAttribute("aria-selected", !!sel?.isSelected(+card.dataset.index));
    }
    list.querySelector(`.mc-tc[data-index="${tree.currentIndex}"]`)?.scrollIntoView({ block: "nearest" });
  };
  const onFocus = () => list.toggleAttribute("data-focused", doc.activeElement == tree);
  tree.addEventListener("select", onSelect);
  tree.addEventListener("focus", onFocus);
  tree.addEventListener("blur", onFocus);
  const indexOf = event => {
    const card = event.target.closest?.(".mc-tc");
    return card ? +card.dataset.index : -1;
  };
  list.addEventListener("mousedown", event => {
    const newRow = event.target.closest?.(".mc-tc-new");
    if (newRow) {
      if (!newRow.hasAttribute("data-editing")) {
        event.preventDefault();
        startNewTask(newRow);
      }
      return;
    }
    const i = indexOf(event);
    const sel = tree.view?.selection;
    if (!sel) {
      return;
    }
    event.preventDefault();
    tree.focus();
    if (i < 0) {
      sel.clearSelection();
      return;
    }
    // (kein Abhak-Kreis: Erledigen über Kontextmenü, Detailansicht oder 100 %)
    if (event.button == 2 && sel.isSelected(i)) {
      return;
    }
    if (event.shiftKey) {
      sel.rangedSelect(tree.currentIndex >= 0 ? tree.currentIndex : i, i, event.metaKey || event.ctrlKey);
    } else if (event.metaKey || event.ctrlKey) {
      sel.toggleSelect(i);
    } else {
      sel.select(i);
    }
    tree.currentIndex = i;
    if (event.button == 0 && !event.shiftKey && doc.documentElement.hasAttribute("mc-task-board")) {
      startDrag(event, i);
    }
  });
  list.addEventListener("dblclick", event => {
    const i = indexOf(event);
    if (event.button != 0 || event.target.closest(".mc-tc-new")) {
      return;
    }
    const initialDate = cal.dtz.getDefaultStartDate(tree.getInitialDate?.());
    if (i >= 0) {
      win.modifyEventWithDialog?.(tree.mTaskArray[i], true, initialDate);
    } else {
      win.createTodoWithDialog?.(null, null, null, null, initialDate);
    }
  });
  list.addEventListener("contextmenu", event => {
    event.preventDefault();
    // SWI3w: langes Drücken schickt kein mousedown – die gedrückte Karte erst hier wählen (beim
    // Rechtsklick ist sie es schon)
    const at = indexOf(event);
    const touchSel = tree.view?.selection;
    if (touchSel && at >= 0 && !touchSel.isSelected(at)) {
      touchSel.select(at);
      tree.currentIndex = at;
    }
    const menu = doc.getElementById(tree.getAttribute("context") || "taskitem-context-menu");
    // wie für Thunderbirds Aufgabenliste: die Varianten der Today-Pane aus
    // (seine Menülogik findet in den Karten keine Aufgabenliste und ließ
    // „Open Task…“ und „New Task…“ doppelt stehen)
    for (const [id, hide] of [["task-context-menu-new", false], ["task-context-menu-modify", false],
      ["task-context-menu-new-todaypane", true], ["task-context-menu-modify-todaypane", true],
      ["task-context-menu-filter-todaypane", true], ["task-context-menu-separator-filter", true]]) {
      const item = doc.getElementById(id);
      if (item) {
        item.hidden = hide;
      }
    }
    // Auslöser des Menüs ist Thunderbirds Aufgabenliste (sein Menücode sucht
    // dort nach .calendar-task-tree – von der Karte aus brach er mit Fehler ab)
    const trigger = new win.MouseEvent("mc-task-context", { screenX: event.screenX, screenY: event.screenY, clientX: event.clientX, clientY: event.clientY });
    tree.dispatchEvent(trigger);
    menu?.openPopupAtScreen(event.screenX, event.screenY, true, trigger);
  });
  const prefObs = () => {
    full = true;
    schedule();
  };
  Services.prefs.addObserver(TASK_VIEW_PREF, prefObs);
  win.addEventListener("unload", () => Services.prefs.removeObserver(TASK_VIEW_PREF, prefObs), { once: true });
  // Suchbegriff geändert: Markierungen neu (auch wenn die Treffer gleich bleiben)
  const filterField = doc.getElementById("task-text-filter-field");
  filterField?.addEventListener("input", schedule);
  // Hinweis „schreibgeschützt“ wechselt mit dem Standardkalender → Listenkopf neu
  const field = doc.getElementById("view-task-edit-field");
  const fieldMo = field ? new win.MutationObserver(() => enhancer?.updateListHeader?.(win)) : null;
  fieldMo?.observe(field, { attributes: true, attributeFilter: ["readonly", "aria-disabled", "value", "placeholder"] });
  // (Mitternacht: „Heute“/„Morgen“ und überfällig neu)
  const timer = win.setInterval(() => {
    full = true;
    schedule();
  }, 10 * 60 * 1000);
  const toggleCmd = doc.getElementById("calendar_toggle_completed_command");
  const onToggle = event => {
    const sel = tree.selectedTasks || [];
    if (doc.documentElement.getAttribute("mc-tab") == "tasks" && sel.length && sel.every(t => t.isCompleted)) {
      event.stopImmediatePropagation();
      event.preventDefault();
      reopenTasks(win, sel);
    }
  };
  toggleCmd?.addEventListener("command", onToggle, true);
  // Priorität/Fortschritt: Thunderbird will beim Öffnen alle Häkchen löschen
  // (command.checked = false wirkt bei <command> nicht) und setzt dann das
  // richtige – alte blieben stehen, mehrere Prioritäten bzw. 25 % und 50 %
  // zugleich angehakt. Vorher (Fenster, Einfangphase) alle entfernen
  const onMenuShowing = event => {
    const popup = event.target;
    if (!/^calendar-task-(priority|progress)-menupopup$/.test(popup?.getAttribute?.("is") || "")) {
      return;
    }
    for (const item of popup.children) {
      const id = item.getAttribute("command");
      (id && doc.getElementById(id))?.removeAttribute("checked");
      item.removeAttribute("checked");
    }
  };
  win.addEventListener("popupshowing", onMenuShowing, true);
  // „Sort by category“/„Change priority“ (Thunderbirds Texte) passen nicht:
  // es wird nichts sortiert – kurz „Category“ und „Priority“
  const renamed = [];
  for (const [id, text] of [["task-actions-category", "Category"], ["task-actions-priority", "Priority"]]) {
    const b = doc.getElementById(id);
    if (b) {
      renamed.push([b, b.getAttribute("data-l10n-id")]);
      b.removeAttribute("data-l10n-id");
      b.setAttribute("label", tr(text));
      b.setAttribute("tooltiptext", tr(text));
      b.setAttribute("aria-label", tr(text));
    }
  }
  // Kontextmenü: „Edit Task…“ ganz oben statt Thunderbirds „Open Task…“
  // (Entscheidung des Maintainers: so heißt der Eintrag, solange es den Dialog gibt)
  const editItem = doc.getElementById("task-context-menu-modify");
  const editPlace = editItem && [editItem.parentNode, editItem.nextSibling, editItem.getAttribute("data-l10n-id")];
  if (editItem) {
    editItem.removeAttribute("data-l10n-id");
    editItem.setAttribute("label", tr("Edit Task…"));
    editItem.parentNode.prepend(editItem);
  }
  schedule();
  restorers?.push(() => {
    toggleCmd?.removeEventListener("command", onToggle, true);
    saveFailedNotes.forEach(remove => remove());
    win.removeEventListener("popupshowing", onMenuShowing, true);
    if (editPlace) {
      const [parent, next, l10n] = editPlace;
      parent.insertBefore(editItem, next?.parentNode == parent ? next : null);
      if (l10n) {
        editItem.setAttribute("data-l10n-id", l10n);
        doc.l10n?.translateElements([editItem]);
      }
    }
    for (const [b, l10n] of renamed) {
      b.removeAttribute("aria-label");
      if (l10n) {
        b.setAttribute("data-l10n-id", l10n);
        doc.l10n?.translateElements([b]);
      }
    }
    for (const [name, orig] of wrapped) {
      tree[name] = orig;
    }
    tree.removeEventListener("select", onSelect);
    tree.removeEventListener("focus", onFocus);
    tree.removeEventListener("blur", onFocus);
    Services.prefs.removeObserver(TASK_VIEW_PREF, prefObs);
    filterField?.removeEventListener("input", schedule);
    fieldMo?.disconnect();
    win.clearInterval(timer);
    list.remove();
  });
}

// Aufgabenliste: Thunderbird löst die Liste von den Kalendern, sobald sie kurz
// nicht angezeigt wird (z. B. beim Ein-/Ausblenden der Today-Pane), verbindet
// sie beim erneuten Anzeigen aber nur beim allerersten Mal wieder – danach
// erschienen neue Aufgaben erst nach einem Bereichswechsel. Beim Wiederanzeigen
// daher neu verbinden (refresh() fügt den Beobachter hinzu und lädt die Liste).
function relinkTaskTree(win, restorers) {
  const tree = win.document.getElementById("calendar-task-tree");
  const proto = tree?.mTreeView && Object.getPrototypeOf(tree.mTreeView);
  if (!proto?.setTree || proto.__mcRelink) {
    return;
  }
  const orig = proto.setTree;
  proto.__mcRelink = true;
  proto.setTree = function (newTree) {
    const relink = !this.tree && newTree?.isInitialized;
    const result = orig.call(this, newTree);
    if (relink) {
      win.setTimeout(() => {
        try {
          if (this.tree == newTree) {
            newTree.refresh();
          }
        } catch (e) {
          log("task tree relink error", e);
        }
      }, 0);
    }
    return result;
  };
  restorers?.push(() => {
    proto.setTree = orig;
    delete proto.__mcRelink;
  });
}

// Adressbuch: Thunderbirds „Personal Address Book“ heißt wie in Apple Kontakte
// „Contacts“ („Kontakte“) – einmalig und nur, solange der Name noch
// Thunderbirds Vorgabe ist (ein selbst gewählter Name bleibt)
const PAB_URI = "jsaddrbook://abook.sqlite";
const PAB_NAME_PREF = "ldap_2.servers.pab.description";
const PAB_RENAMED_PREF = "extensions.mailcards.pabRenamed";
// gesetzter Name, damit Deaktivieren/Deinstallieren ihn wieder zurücknehmen kann
const PAB_RENAMED_TO_PREF = "extensions.mailcards.pabRenamedTo";

function renamePersonalBookOnce() {
  if (Services.prefs.getBoolPref(PAB_RENAMED_PREF, false)) {
    return;
  }
  try {
    const book = MailServices.ab.getDirectory(PAB_URI);
    if (!book) {
      return;
    }
    let tbDefault = "";
    try {
      tbDefault = Services.strings
        .createBundle("chrome://messenger/locale/addressbook/addressBook.properties")
        .GetStringFromName(PAB_NAME_PREF);
    } catch {} // gewollt: ohne Thunderbirds Namen nur der eigene Vergleich
    if (!Services.prefs.prefHasUserValue(PAB_NAME_PREF) || (tbDefault && book.dirName == tbDefault)) {
      book.dirName = tr("Contacts");
      Services.prefs.setStringPref(PAB_RENAMED_TO_PREF, book.dirName);
      log("adressbuch: persönliches Adressbuch umbenannt", book.dirName);
    }
    Services.prefs.setBoolPref(PAB_RENAMED_PREF, true);
  } catch (e) {
    log("pab rename error", e);
  }
}

// Deaktivieren/Deinstallieren: trägt das Buch noch den von halo.spaces
// gesetzten Namen, wieder Thunderbirds (lokalisierten) Standardnamen nehmen –
// Thunderbird sperrt den Namen dieses Buchs im Dialog „Eigenschaften“
function restorePersonalBookName() {
  try {
    const ours = Services.prefs.getStringPref(PAB_RENAMED_TO_PREF, "");
    if (ours && Services.prefs.getStringPref(PAB_NAME_PREF, "") == ours) {
      Services.prefs.clearUserPref(PAB_NAME_PREF);
      log("adressbuch: Name des persönlichen Adressbuchs zurückgesetzt");
    }
    Services.prefs.clearUserPref(PAB_RENAMED_TO_PREF);
    Services.prefs.clearUserPref(PAB_RENAMED_PREF);
  } catch (e) {
    log("pab rename restore error", e);
  }
}

// Deinstallieren (nicht Deaktivieren oder Update): eigene Einstellungen
// (extensions.mailcards.*) löschen und die einmalig gesetzten Thunderbird-
// Einstellungen zurück auf Thunderbirds Standard, solange sie noch auf dem
// Wert von halo.spaces stehen – eine spätere Neuinstallation verhält sich
// dann wie die erste (vorher übersprangen alte Merker die Ersteinrichtung).
// Liefert die Bereiche, deren Toolbar zurückgesetzt wurde (für den Test)
function cleanupAfterUninstall() {
  const reverted = [];
  const applied = name => Services.prefs.getBoolPref(`extensions.mailcards.${name}`, false);
  const reset = (pref, ours) => {
    try {
      const type = Services.prefs.getPrefType(pref);
      const now = type == Services.prefs.PREF_INT ? Services.prefs.getIntPref(pref)
        : type == Services.prefs.PREF_BOOL ? Services.prefs.getBoolPref(pref) : undefined;
      if (Services.prefs.prefHasUserValue(pref) && now === ours) {
        Services.prefs.clearUserPref(pref);
      }
    } catch (e) {
      log("uninstall reset error", pref, e);
    }
  };
  if (applied("rowcountApplied")) {
    reset("mail.threadpane.cardsview.rowcount", 2);
  }
  if (applied("searchApplied")) {
    reset("gloda.show_as_list_by_default", true);
  }
  if (applied("toolbarApplied")) {
    reset("toolbar.unifiedtoolbar.buttonstyle", 2);
    // Bereiche mit der unveränderten halo.spaces-Anordnung wieder auf
    // Thunderbirds Standard; selbst angepasste bleiben
    try {
      const { getState, storeState } = ChromeUtils.importESModule("resource:///modules/CustomizationState.mjs");
      const { EXTENSION_PREFIX } = ChromeUtils.importESModule("resource:///modules/CustomizableItems.sys.mjs");
      const state = { ...getState() };
      for (const [space, items] of [["mail", OLD_MAIL_TOOLBAR], ...Object.entries({ mail: APPLE_TOOLBAR, ...SPACE_TOOLBARS })]) {
        if (state[space] && items.every((id, i) => state[space][i] == id)
            && state[space].slice(items.length).every(id => id.startsWith(EXTENSION_PREFIX))) {
          delete state[space];
          reverted.push(space);
        }
      }
      if (reverted.length) {
        storeState(state);
      }
    } catch (e) {
      log("uninstall toolbar error", e);
    }
  }
  restoreUserPrefs(); // (schon beim Entfernen geschehen; hier für den Fall ohne diese Meldung)
  // Protokollzeile vor dem Löschen; danach schreibt nichts mehr ins Protokoll
  log("deinstalliert: Einstellungen aufgeräumt");
  logOff = true;
  Services.prefs.getBranch("extensions.mailcards.").deleteBranch("");
  // (ein noch ausstehender Zeitgeber eines Fensters schrieb danach die
  // gemerkte Breite der Seitenleiste neu – kurz darauf noch einmal aufräumen,
  // aber nur, wenn halo.spaces dann nicht schon wieder installiert ist)
  try {
    const { setTimeout: later } = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    later(async () => {
      if (!(await AddonManager.getAddonByID("mail-cards@sebastian.local"))) {
        Services.prefs.clearUserPref("extensions.mailcards.sidebarWidth");
        // Dateien von halo.spaces im Profil entfernen: Logo-Speicher, Protokoll, Kopien der Kontaktfotos
        for (const c of [...LogoCache.open]) {
          c.close();
        }
        await logChain.catch(() => {});
        for (const path of [LOG_PATH, PathUtils.join(PathUtils.profileDir, CACHE_FILE), PathUtils.join(PathUtils.profileDir, CACHE_FILE + ".tmp")]) {
          await IOUtils.remove(path, { ignoreAbsent: true }).catch(() => {});
        }
        await IOUtils.remove(MacPhotos.folder(), { recursive: true, ignoreAbsent: true }).catch(() => {});
      } else {
        logOff = false; // wieder installiert: Protokoll läuft weiter
      }
    }, 2000);
  } catch {} // gewollt: beim Entfernen nur Aufräumen, Fehler ändern nichts
  return reverted;
}

// Beobachter für das Entfernen: bleibt nach dem Abschalten angemeldet (sonst bliebe nach „erst abschalten, dann
// entfernen“ alles von halo.spaces zurück), räumt nach der Deinstallation auf und meldet sich dann selbst ab;
// bricht der Nutzer ab oder schaltet wieder ein, wird er zurückgenommen
function uninstallWatcher(AddonManager, id, cleanup) {
  let listener = null;
  const disarm = () => {
    if (listener) AddonManager.removeAddonListener(listener);
    listener = null;
  };
  return {
    get armed() {
      return !!listener;
    },
    arm(addon) {
      if (addon.id != id || listener) return;
      listener = {
        onUninstalled: a => {
          if (a.id == id) {
            disarm();
            cleanup();
          }
        },
        onEnabled: a => {
          if (a.id == id) disarm();
        },
        onOperationCancelled: a => {
          // nur wenn das Add-on wieder aktiv ist; im abgeschalteten Zustand bleibt der Beobachter scharf
          if (a.id == id && a.isActive && !(a.pendingOperations & AddonManager.PENDING_UNINSTALL)) disarm();
        },
      };
      AddonManager.addAddonListener(listener);
    },
  };
}

// Adressbuch: „Collected Addresses“ (automatisch gesammelte Empfänger) nicht
// in der Seitenleiste – Apple Kontakte kennt so etwas nicht (Apple Mail führt
// sie getrennt als „Frühere Empfänger“). Das Adressbuch selbst bleibt, die
// Ergänzung beim Schreiben funktioniert weiter. Einblenden über das „…“-Menü
// der Kontaktliste (wie das persönliche Adressbuch), Standard: ausgeblendet.
const HIDE_COLLECTED_PREF = "extensions.mailcards.hideCollectedAddresses";

function collectedBook() {
  try {
    const { MailServices } = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
    return MailServices.ab.directories.find(d => d.dirPrefId == "ldap_2.servers.history") || null;
  } catch {
    return null; // gewollt: Adressbücher nicht lesbar, gesammelte nicht markiert
  }
}

// Zeile des gesammelten Buchs markieren (mc-hide-collected/data-mc-collected, spaces.css blendet sie aus)
function markCollectedRows(doc, books) {
  const hide = Services.prefs.getBoolPref(HIDE_COLLECTED_PREF, true);
  doc.documentElement.toggleAttribute("mc-hide-collected", hide);
  const uid = collectedBook()?.UID || null;
  for (const row of books.querySelectorAll(":scope > li")) {
    row.toggleAttribute("data-mc-collected", !!uid && row.dataset.uid == uid);
  }
  return hide;
}

// Schon beim Aufbau der Seite markieren, sobald die Liste der Adressbücher steht, nicht erst mit
// hookCollectedAddresses beim Nachlauf nach dem Laden – sonst stand die Zeile beim ersten Öffnen im ersten Bild mit
// Thunderbirds Adressbuch-Symbol da und verschwand nach rund 80 ms (gemessen). Neue Zeilen bis dahin ebenso; danach
// übernimmt der Beobachter von hookCollectedAddresses. Aufgerufen beim Einfügen des Dokuments (noch ohne Liste):
// Thunderbird legt die Zeilen schon beim Einlesen an (ab-tree-listbox), DOMContentLoaded kommt erst nach den
// Modul-Skripten der Seite – dazwischen kann ein Bild gezeichnet werden (CI Mac 9.12.2026 Lauf 48222439256: Zeile
// „Collected Addresses“ 533 ms sichtbar)
function markCollectedEarly(cw) {
  const doc = cw.document;
  const books = doc.getElementById("books");
  if (!books) {
    // Liste noch nicht eingelesen: warten, bis sie da ist (Beobachter-Rückruf vor dem nächsten Bild)
    if (!doc.documentElement || doc.__mcCollectedWait) {
      return;
    }
    doc.__mcCollectedWait = true;
    const wait = new cw.MutationObserver(() => {
      if (doc.getElementById("books")) {
        wait.disconnect();
        markCollectedEarly(cw);
      }
    });
    wait.observe(doc, { childList: true, subtree: true });
    cw.addEventListener("DOMContentLoaded", () => wait.disconnect(), { once: true });
    return;
  }
  if (books.__mcCollected || books.__mcCollectedEarly) {
    return;
  }
  books.__mcCollectedEarly = true;
  // ebenso das ausgeblendete persönliche Adressbuch (hookPersonalBook markiert sonst erst im Nachlauf, die Zeile stand
  // beim ersten Öffnen bis zu 700 ms mit Thunderbirds Symbol da, gemessen); Auswahl und Menü bleiben dort
  const markEarly = () => {
    markCollectedRows(doc, books);
    if (!books.__mcPersonal) {
      const { uid, hidden } = personalBookState();
      for (const row of books.querySelectorAll(":scope > li")) {
        row.toggleAttribute("data-mc-pab-hidden", hidden && !!uid && row.dataset.uid == uid);
      }
    }
  };
  markEarly();
  const mo = new cw.MutationObserver(() => {
    if (books.__mcCollected) {
      mo.disconnect();
      return;
    }
    markEarly();
  });
  mo.observe(books, { childList: true });
  cw.addEventListener("unload", () => mo.disconnect(), { once: true });
}

function hookCollectedAddresses(cw, restorers) {
  const doc = cw.document;
  const books = cw.booksList;
  if (!books || books.__mcCollected) {
    return;
  }
  books.__mcCollected = true;
  const collected = collectedBook;
  // abhakbarer Eintrag im „…“-Menü der Kontaktliste, gleich unter dem für
  // das persönliche Adressbuch (hookPersonalBook)
  const menu = doc.getElementById("sortContext");
  let item = null;
  const updateItem = () => {
    const dir = collected();
    item.hidden = !dir;
    item.setAttribute("label", tr("Show Address Book “{name}”", { name: dir?.dirName || "" }));
    item.toggleAttribute("checked", !Services.prefs.getBoolPref(HIDE_COLLECTED_PREF, true));
    const pab = doc.getElementById("mcShowPersonalBook");
    if (pab && pab.nextElementSibling != item) {
      pab.after(item);
    }
  };
  if (menu && !doc.getElementById("mcShowCollected")) {
    item = doc.createXULElement("menuitem");
    item.id = "mcShowCollected";
    item.setAttribute("type", "checkbox");
    item.addEventListener("command", () => {
      // Standard (ausgeblendet) nicht im Profil speichern
      if (item.hasAttribute("checked")) {
        Services.prefs.setBoolPref(HIDE_COLLECTED_PREF, false);
      } else {
        Services.prefs.clearUserPref(HIDE_COLLECTED_PREF);
      }
    });
    menu.append(item);
    menu.addEventListener("popupshowing", updateItem);
    updateItem();
  }
  const mark = () => {
    const hide = markCollectedRows(doc, books);
    // war das gesammelte Buch gewählt: auf „Alle Adressbücher“ wechseln
    if (hide && books.selectedRow?.hasAttribute("data-mc-collected")) {
      books.selectedIndex = 0;
    }
  };
  const mo = new cw.MutationObserver(mark);
  mo.observe(books, { childList: true });
  const prefObs = () => mark();
  Services.prefs.addObserver(HIDE_COLLECTED_PREF, prefObs);
  mark();
  // Tab geschlossen: Beobachter sofort abmelden (Fenster-Restorer werden
  // dann nur verworfen, nicht ausgeführt)
  const detach = () => {
    mo.disconnect();
    Services.prefs.removeObserver(HIDE_COLLECTED_PREF, prefObs);
  };
  cw.addEventListener("unload", detach, { once: true });
  restorers?.push(() => {
    detach();
    cw.removeEventListener("unload", detach);
    menu?.removeEventListener("popupshowing", updateItem);
    item?.remove();
    doc.documentElement.removeAttribute("mc-hide-collected");
    delete books.__mcCollected;
  });
}

// Adressbuch: das persönliche Adressbuch (ldap_2.servers.pab, lässt sich in
// Thunderbird nicht löschen) in der Seitenleiste ausblenden, solange es leer
// ist – wer Konten (CardDAV) nutzt, braucht es nicht. Ein- und Ausblenden über
// das „…“-Menü der Kontaktliste (Pref, ohne eigene Wahl gilt „leer = aus“).
// Nie ausgeblendet, wenn es das einzige sichtbare Adressbuch ist. Kommt ein
// Kontakt hinein (z. B. über den Stern im Mailkopf), wird es eingeblendet –
// sonst entstünden Kontakte in einem unsichtbaren Buch.
const SHOW_PAB_PREF = "extensions.mailcards.showPersonalAddressBook";

function personalBookState() {
  let pab = null;
  let others = [];
  try {
    const hideCollected = Services.prefs.getBoolPref(HIDE_COLLECTED_PREF, true);
    const dirs = MailServices.ab.directories;
    pab = dirs.find(d => d.URI == PAB_URI) || null;
    others = dirs.filter(d => d.URI != PAB_URI && !(hideCollected && d.dirPrefId == "ldap_2.servers.history"));
  } catch (e) {
    log("address books not readable", e);
  }
  if (!pab) {
    return { pab: null, uid: null, canHide: false, hidden: false };
  }
  const canHide = others.length > 0;
  let shown;
  if (Services.prefs.prefHasUserValue(SHOW_PAB_PREF)) {
    shown = Services.prefs.getBoolPref(SHOW_PAB_PREF, false);
  } else {
    try {
      shown = pab.childCardCount > 0 || pab.childNodes.length > 0;
    } catch {
      shown = true;
    }
  }
  return { pab, uid: pab.UID, canHide, hidden: canHide && !shown };
}

// global: neuer Kontakt oder neue Liste im persönlichen Adressbuch → einblenden
// (als eigene Wahl gemerkt, damit es nicht wieder verschwindet, wenn es leer wird)
function watchPersonalBook(restorers) {
  const obs = {
    observe(_subject, _topic, dirUID) {
      try {
        if (dirUID && dirUID == MailServices.ab.getDirectory(PAB_URI)?.UID && !Services.prefs.getBoolPref(SHOW_PAB_PREF, false)) {
          Services.prefs.setBoolPref(SHOW_PAB_PREF, true);
        }
      } catch (e) {
        log("pab watch error", e);
      }
    },
  };
  const TOPICS = ["addrbook-contact-created", "addrbook-list-created"];
  for (const t of TOPICS) {
    Services.obs.addObserver(obs, t);
  }
  restorers.push(() => {
    for (const t of TOPICS) {
      Services.obs.removeObserver(obs, t);
    }
  });
}

function hookPersonalBook(cw, restorers) {
  const doc = cw.document;
  const books = cw.booksList;
  if (!books || books.__mcPersonal) {
    return;
  }
  books.__mcPersonal = true;
  const mark = () => {
    const { uid, hidden } = personalBookState();
    for (const row of books.querySelectorAll(":scope > li")) {
      row.toggleAttribute("data-mc-pab-hidden", hidden && !!uid && row.dataset.uid == uid);
    }
    // war es (oder eine seiner Listen) gewählt: auf „Alle Adressbücher“ wechseln
    if (hidden && books.selectedRow?.closest("li[data-mc-pab-hidden]")) {
      books.selectedIndex = 0;
    }
    if (item) {
      updateItem();
    }
  };
  // abhakbarer Eintrag im „…“-Menü, Abschnitt „View“
  const menu = doc.getElementById("sortContext");
  let item = null;
  const updateItem = () => {
    const { pab, canHide, hidden } = personalBookState();
    item.hidden = !pab;
    item.setAttribute("label", tr("Show Address Book “{name}”", { name: pab?.dirName || "" }));
    item.toggleAttribute("checked", !hidden);
    item.toggleAttribute("disabled", !canHide);
  };
  if (menu && !doc.getElementById("mcShowPersonalBook")) {
    item = doc.createXULElement("menuitem");
    item.id = "mcShowPersonalBook";
    item.setAttribute("type", "checkbox");
    item.addEventListener("command", () => {
      Services.prefs.setBoolPref(SHOW_PAB_PREF, item.hasAttribute("checked"));
    });
    const after = doc.getElementById("mcHideDuplicates");
    if (after) {
      after.after(item);
    } else {
      menu.append(item);
    }
    menu.addEventListener("popupshowing", updateItem);
    updateItem();
  }
  const mo = new cw.MutationObserver(mark);
  mo.observe(books, { childList: true });
  const prefObs = () => mark();
  Services.prefs.addObserver(SHOW_PAB_PREF, prefObs);
  Services.prefs.addObserver(HIDE_COLLECTED_PREF, prefObs);
  mark();
  // Tab geschlossen: Beobachter sofort abmelden (siehe hookCollectedAddresses)
  const detach = () => {
    mo.disconnect();
    Services.prefs.removeObserver(SHOW_PAB_PREF, prefObs);
    Services.prefs.removeObserver(HIDE_COLLECTED_PREF, prefObs);
  };
  cw.addEventListener("unload", detach, { once: true });
  restorers?.push(() => {
    detach();
    cw.removeEventListener("unload", detach);
    menu?.removeEventListener("popupshowing", updateItem);
    item?.remove();
    for (const row of books.querySelectorAll("li[data-mc-pab-hidden]")) {
      row.removeAttribute("data-mc-pab-hidden");
    }
    delete books.__mcPersonal;
  });
}

// Adressbuch: „All Address Books“ heißt wie in Apple Kontakte „All Contacts“ („Alle Kontakte“);
// Thunderbird setzt den Text über Fluent, deshalb wird er bei jeder Änderung neu gesetzt
function hookAllContactsLabel(cw, restorers) {
  const doc = cw.document;
  const nameEl = doc.querySelector("#allAddressBooks .bookRow-name");
  if (!nameEl || nameEl.__mcAllContacts) {
    return;
  }
  nameEl.__mcAllContacts = { l10n: nameEl.getAttribute("data-l10n-id") };
  const apply = () => {
    nameEl.removeAttribute("data-l10n-id");
    const text = tr("All Contacts");
    if (nameEl.textContent != text) {
      nameEl.textContent = text;
    }
  };
  const mo = new cw.MutationObserver(apply);
  mo.observe(nameEl, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["data-l10n-id"] });
  apply();
  restorers?.push(() => {
    mo.disconnect();
    const { l10n } = nameEl.__mcAllContacts;
    delete nameEl.__mcAllContacts;
    if (l10n) {
      nameEl.setAttribute("data-l10n-id", l10n);
      doc.l10n?.translateElements([nameEl]);
    }
  });
}

// Langes Drücken am Touchscreen (SWI3w): Gecko schickt dafür „contextmenu“ mit der linken Taste (unter Windows beim
// Loslassen, unter Linux beim Halten). Thunderbird hält alles außer Taste 2 für die Tastatur und öffnet das Menü für
// die ausgewählte Zeile statt für die gedrückte – „Löschen“ träfe die falsche Mail. Darum an der Liste abfangen und
// an derselben Stelle als Rechtsklick weiterschicken; Maus, Trackpad und Tastatur bleiben unberührt. Gehört wird
// an der Liste, nicht am Fenster (dort hört ggf. das Ziehen mit dem Finger zuerst)
const TOUCH_SOURCE = 5; // MouseEvent.MOZ_SOURCE_TOUCH
function hookTouchMenu(el, restorers) {
  if (!el || el.__mcTouchMenu) {
    return;
  }
  el.__mcTouchMenu = true;
  const win = el.ownerDocument.defaultView;
  const onMenu = event => {
    if (event.button == 2 || (event.inputSource ?? event.mozInputSource) != TOUCH_SOURCE) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    event.target.dispatchEvent(new win.MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: win,
      button: 2,
      buttons: 2,
      clientX: event.clientX,
      clientY: event.clientY,
      screenX: event.screenX,
      screenY: event.screenY,
    }));
  };
  el.addEventListener("contextmenu", onMenu, true);
  restorers.push(() => {
    el.removeEventListener("contextmenu", onMenu, true);
    delete el.__mcTouchMenu;
  });
}

// ---------- Ziehen mit dem Finger nach kurzem Halten (Touchscreen) ----------
// Gemeinsame Grundlage für Mail auf Ordner und Termin verschieben bzw. verlängern: mit dem Finger beginnt das Ziehen
// erst, wenn er TOUCH_HOLD_MS lang fast still liegt (Vorbild iPad). Bewegt er sich vorher weiter als TOUCH_HOLD_SLOP,
// ist es Scrollen und bleibt es bis zum Loslassen; so wird Scrollen nie zum Ziehen. 500 ms: die Haltezeit des iPad und
// Geckos Wert für langes Drücken (ui.click_hold_context_menus.delay). 10 px: Fingerspitzen zittern beim Halten um
// einige Pixel (die Mehrwochen-Ansicht nimmt 6 px als Tippen), deutlich weniger, als ein Wischer zum Scrollen braucht.
// Maus, Trackpad und Stift laufen hier nicht durch (nur pointerType touch) und ziehen wie bisher.
const TOUCH_HOLD_MS = 500;
const TOUCH_HOLD_SLOP = 10;
// Angehoben wird beim langen Drücken des Systems (contextmenu während des Haltens, Linux): erst danach fragt Gecko bei
// der nächsten Touch-Bewegung neu, ob das Programm sie verhindert (NeedsContentResponseAfterLongTap). Der eigene
// Zeitgeber hebt nur als Rückfall an, TOUCH_HOLD_LATE nach der Haltezeit (Windows meldet langes Drücken erst beim
// Loslassen; ob Gecko dort neu fragt, zeigt nur die Messung am Gerät)
const TOUCH_HOLD_LATE = 50;
// Protokoll für die Messung am Touchgerät: je Ereignis Art, ms seit dem Aufsetzen, Lage, angehoben, verhindert
const TOUCH_LOG_PREF = "extensions.mailcards.touchLog";
// Was ein Finger gerade tut: dx, dy Weg seit dem Aufsetzen, ms Zeit seit dem Aufsetzen. "scroll": weiter als die
// Schwelle bewegt (Scrollen, nie mehr Ziehen), "lift": lange genug still (Ziehen beginnt), "wait": noch offen
function touchHoldDecide(dx, dy, ms, hold = TOUCH_HOLD_MS, slop = TOUCH_HOLD_SLOP) {
  if (dx * dx + dy * dy > slop * slop) {
    return "scroll";
  }
  return ms >= hold ? "lift" : "wait";
}

// Halten und Ziehen mit dem Finger im Fenster win, auf den Flächen areas (Elemente, auf denen gezogen werden kann, z. B.
// die Mailliste; ein Vorfahr des Elements, an dem hookTouchMenu hört, damit das lange Drücken zuerst hier ankommt).
// h.pick(event) liefert zum Aufsetzen den Gegenstand (oder null: nichts zu ziehen), h.lift(ctx, s) beginnt das Ziehen
// (false: doch nicht), h.move(ctx, event) folgt dem Finger, h.drop(ctx, event) legt ab, h.cancel(ctx) bricht ab (System
// bricht die Geste ab, Finger ohne Weg losgelassen), h.menuOk(ctx) (wahlweise) sagt, ob das Kontextmenü nach dem
// Halten ohne Weg noch an derselben Stelle nachgeholt werden darf. Nach dem Anheben verhindert ein nicht passiver touchmove-Hörer an
// den Flächen das Scrollen des Systems (sonst schickt Gecko pointercancel und das Ziehen bricht ab); vor dem Anheben
// tut er nichts, Wischen bleibt Scrollen. Nur an den Flächen, nie am Fenster: dort müsste jedes Scrollen mit dem Finger
// auf das Programm warten. Am Fenster hängen nur passive Zeiger-Hörer. Während des Ziehens zeigt der Finger kein
// Kontextmenü; hebt er nach dem Halten ohne Weg ab, kommt das unterdrückte Kontextmenü an derselben Stelle nach.
// Liefert die Funktion zum Aushängen.
function hookTouchHoldDrag(win, h, areas) {
  const places = [...(areas || [])].filter(Boolean);
  const holdMs = TOUCH_HOLD_MS + TOUCH_HOLD_LATE;
  let s = null;
  let replay = false;
  // (nach einem Ziehen mit Weg: ein langes Drücken, das Windows erst beim Loslassen meldet, öffnet kein Menü mehr)
  let quietUntil = 0;
  const now = () => win.performance.now();
  // Protokoll (Schalter TOUCH_LOG_PREF): Zeit seit dem letzten Aufsetzen eines Fingers, auch wenn kein Ziehen läuft
  // (Wischen vor dem Halten, Abbruch durch das System danach); pointermove höchstens alle 30 ms und bei jedem
  // Wechsel von „angehoben“, damit eine Messung nicht die Höchstzahl an Protokollzeilen aufbraucht
  let logT0 = null;
  let moveLogged = { t: -Infinity, lifted: null };
  const record = event => {
    if (!Services.prefs.getBoolPref(TOUCH_LOG_PREF, false)) {
      return;
    }
    const lifted = !!s?.lifted;
    if (event.type == "pointermove") {
      if (now() - moveLogged.t < 30 && moveLogged.lifted === lifted) {
        return;
      }
      moveLogged = { t: now(), lifted };
    }
    const p = event.changedTouches?.[0] || event;
    log("touch", event.type, logT0 == null ? "-" : Math.round(now() - logT0), Math.round(p.clientX), Math.round(p.clientY),
      lifted ? "angehoben" : "-", event.defaultPrevented ? "verhindert" : "-");
  };
  const stop = () => {
    if (s) {
      win.clearTimeout(s.timer);
    }
    s = null;
  };
  const lift = () => {
    if (!s || s.lifted) {
      return;
    }
    let ok = false;
    try {
      ok = h.lift(s.ctx, s);
    } catch (e) {
      log("touch lift error", String(e).slice(0, 160));
    }
    if (!ok) {
      stop();
      return;
    }
    s.lifted = true;
  };
  const onDown = event => {
    if (event.pointerType != "touch") {
      return;
    }
    // (ein zweiter Finger oder ein verlorenes Loslassen: alles Laufende abbrechen, nichts ablegen; der erste Finger
    // zieht danach nicht weiter, und ein zweiter Finger beginnt selbst kein Ziehen)
    if (s) {
      const old = s;
      stop();
      if (old.lifted) {
        h.cancel(old.ctx);
      }
    }
    if (!event.isPrimary) {
      record(event);
      return;
    }
    logT0 = now();
    moveLogged = { t: -Infinity, lifted: null };
    const ctx = h.pick(event);
    if (ctx) {
      s = { id: event.pointerId, x0: event.clientX, y0: event.clientY, t0: now(), ctx, lifted: false, moved: false, menu: null };
      s.timer = win.setTimeout(lift, holdMs);
    }
    record(event);
  };
  const onMove = event => {
    if (event.pointerType == "touch") {
      record(event);
    }
    if (!s || event.pointerId != s.id) {
      return;
    }
    const step = touchHoldDecide(event.clientX - s.x0, event.clientY - s.y0, now() - s.t0, holdMs);
    if (!s.lifted) {
      // (vor dem Halten bewegt: Scrollen; der Zeitgeber kann knapp hinter dem letzten Ereignis liegen)
      if (step == "scroll") {
        stop();
      } else if (step == "lift") {
        lift();
      }
      return;
    }
    // (passiver Hörer: kein preventDefault, nur andere Hörer fernhalten)
    event.stopPropagation();
    // (Zittern beim Halten zählt nicht als Weg: sonst würde ein Termin um eine Viertelstunde verschoben)
    s.moved ||= step == "scroll";
    if (s.moved) {
      h.move(s.ctx, event);
    }
  };
  const onUp = event => {
    if (event.pointerType == "touch") {
      record(event);
    }
    if (!s || event.pointerId != s.id) {
      return;
    }
    const old = s;
    stop();
    if (!old.lifted) {
      return;
    }
    event.stopPropagation();
    if (old.moved) {
      quietUntil = now() + 400;
    }
    if (event.type == "pointerup" && old.moved) {
      h.drop(old.ctx, event);
      return;
    }
    h.cancel(old.ctx);
    // gehalten und ohne Weg losgelassen: das unterdrückte Kontextmenü des Systems als Rechtsklick an derselben Stelle
    // nachholen, wie hookTouchMenu es tut (ein eigenes Ereignis mit Taste 2 geht in jeder Fassung; windowUtils.
    // sendMouseEvent gibt es seit Thunderbird 162 nicht mehr); h.menuOk(ctx) kann es verweigern (die Zeile zeigt
    // inzwischen etwas anderes)
    const menu = old.menu;
    let menuOk = true;
    try {
      menuOk = h.menuOk?.(old.ctx) ?? true;
    } catch (e) {
      menuOk = false;
      log("touch menu check error", String(e).slice(0, 160));
    }
    if (!old.moved && menu && menuOk && event.type == "pointerup" && menu.target?.isConnected) {
      replay = true;
      try {
        menu.target.dispatchEvent(new win.MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          composed: true,
          view: win,
          button: 2,
          buttons: 2,
          clientX: menu.x,
          clientY: menu.y,
          screenX: menu.screenX,
          screenY: menu.screenY,
        }));
      } catch (e) {
        log("touch menu replay error", String(e).slice(0, 160));
      } finally {
        replay = false;
      }
    }
  };
  const onMenu = event => {
    if (replay) {
      return;
    }
    if (!s) {
      if (now() < quietUntil && (event.inputSource ?? event.mozInputSource) == TOUCH_SOURCE) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    // (das lange Drücken des Systems: Ziehen beginnt jetzt, der eigene Zeitgeber ist nur der Rückfall)
    if (!s.lifted && touchHoldDecide(event.clientX - s.x0, event.clientY - s.y0, 0) != "scroll") {
      lift();
    }
    if (s?.lifted) {
      event.preventDefault();
      event.stopPropagation();
      s.menu = { x: event.clientX, y: event.clientY, screenX: event.screenX, screenY: event.screenY, target: event.target };
    }
    record(event);
  };
  const onTouch = event => {
    if (event.type == "touchmove" && s?.lifted) {
      event.preventDefault();
    }
    record(event);
  };
  // Fenster: nur passive Zeiger-Hörer (bremsen kein Scrollen); Flächen: touchmove nicht passiv, touchstart nur fürs Protokoll
  const atWin = [["pointerdown", onDown], ["pointermove", onMove], ["pointerup", onUp], ["pointercancel", onUp]];
  const atArea = [["touchstart", onTouch, true], ["touchmove", onTouch, false], ["contextmenu", onMenu, false]];
  for (const [type, fn] of atWin) {
    win.addEventListener(type, fn, { capture: true, passive: true });
  }
  for (const el of places) {
    for (const [type, fn, passive] of atArea) {
      el.addEventListener(type, fn, { capture: true, passive });
    }
  }
  return () => {
    for (const [type, fn] of atWin) {
      win.removeEventListener(type, fn, { capture: true });
    }
    for (const el of places) {
      for (const [type, fn] of atArea) {
        el.removeEventListener(type, fn, { capture: true });
      }
    }
    if (s?.lifted) {
      h.cancel(s.ctx);
    }
    stop();
  };
}

// Adressbuch wie Apple Kontakte: nie eine Kontaktliste ohne gewählten Kontakt.
// Beim Öffnen und nach jedem Neuaufbau der Liste (Buchwechsel, Suche, Löschen)
// den zuletzt gewählten Kontakt wieder wählen, sonst den ersten Kontakt aus
// einem sichtbaren Adressbuch. Gemerkt wird nur, was der Nutzer selbst wählt.
const LAST_CONTACT_PREF = "extensions.mailcards.lastContact";

function hookLastContact(cw, restorers) {
  const pane = cw.detailsPane;
  const books = cw.booksList;
  const list = cw.cardsPane?.cardsList;
  if (!pane || !books || !list || typeof pane.displayCards != "function" || pane.__mcLastContact) {
    return;
  }
  pane.__mcLastContact = true;
  let own = false;
  let initial = true;
  let timer = null;
  const bookVisible = uid => {
    const row = uid && books.querySelector(`:scope > li[data-uid="${uid}"]`);
    return !row || cw.getComputedStyle(row).display != "none";
  };
  const remember = () => {
    if (own) {
      return;
    }
    try {
      const idx = list.selectedIndices;
      const card = idx.length == 1 ? list.view?.getCardFromRow(idx[0]) : null;
      if (card?.UID) {
        Services.prefs.setStringPref(LAST_CONTACT_PREF, `${card.directoryUID || ""} ${card.UID}`);
      }
    } catch (e) {
      log("last contact save error", e);
    }
  };
  const ensure = () => {
    timer = null;
    try {
      const view = list.view;
      if (pane.isEditing || !view || list.selectedIndices.length) {
        initial = false;
        return;
      }
      const n = view.rowCount || 0;
      const [dirUID, cardUID] = Services.prefs.getStringPref(LAST_CONTACT_PREF, "").split(" ");
      let index = -1;
      for (let i = 0; cardUID && i < n; i++) {
        if (view.getCardFromRow(i)?.UID == cardUID) {
          index = i;
          break;
        }
      }
      // beim Öffnen: steht der Kontakt nicht im gewählten Buch, in sein Buch wechseln
      if (index < 0 && initial && dirUID && books.selectedIndex != 0) {
        initial = false;
        const bi = books.getIndexForUID?.(dirUID) ?? -1;
        if (bi > 0 && bi != books.selectedIndex && bookVisible(dirUID)) {
          books.selectedIndex = bi;
          return;
        }
      }
      initial = false;
      if (index < 0) {
        // Rückfall: erster Kontakt aus einem sichtbaren Adressbuch
        for (let i = 0; i < n; i++) {
          if (bookVisible(view.getCardFromRow(i)?.directoryUID)) {
            index = i;
            break;
          }
        }
      }
      if (index < 0 && n) {
        index = 0;
      }
      if (index >= 0) {
        own = true;
        try {
          list.selectedIndex = index;
        } finally {
          own = false;
        }
      }
    } catch (e) {
      log("last contact error", e);
    }
  };
  const schedule = () => {
    if (!timer) {
      timer = cw.setTimeout(ensure, 0);
    }
  };
  const origDisplay = pane.displayCards;
  pane.displayCards = function (cards = [], ...rest) {
    const result = origDisplay.call(this, cards, ...rest);
    if (!cards?.length) {
      schedule();
    }
    return result;
  };
  list.addEventListener("select", remember);
  schedule();
  restorers?.push(() => {
    pane.displayCards = origDisplay;
    list.removeEventListener("select", remember);
    if (timer) {
      cw.clearTimeout(timer);
    }
    delete pane.__mcLastContact;
  });
}

// Kontaktfoto wie Apple Kontakte: im Fotodialog jederzeit ein anderes Bild wählen
// („Choose…“, öffnet Thunderbirds Dateifeld), Ausschnitt rund mit Zoom-Regler
// darunter (vergrößert/verkleinert um die Mitte; verschieben per Ziehen wie bisher)
function hookPhotoDialog(cw, restorers = null) {
  const pd = cw.photoDialog;
  const doc = cw.document;
  const dialog = doc.getElementById("photoDialog");
  if (!pd || !dialog || ownedElement(doc, "mcPhotoChoose")) {
    return;
  }
  pd.init?.();
  const X = "http://www.w3.org/1999/xhtml";
  const choose = doc.createElementNS(X, "button");
  choose.id = "mcPhotoChoose";
  choose.__mcOwner = HOOK_OWNER;
  choose.className = "button";
  choose.type = "button";
  choose.textContent = tr("Choose…");
  // (ESR 153 hat noch keine Datei-Eingabe, dort öffnet _showFilePicker die Auswahl)
  choose.addEventListener("click", () => (pd._inputTarget ? pd._inputTarget.click() : pd._showFilePicker?.()));
  const menu = dialog.querySelector(".dialog-menu-container");
  menu?.prepend(choose);
  const zoom = doc.createElementNS(X, "input");
  zoom.id = "mcPhotoZoom";
  zoom.type = "range";
  zoom.min = "0";
  zoom.max = "100";
  zoom.value = "0";
  zoom.setAttribute("aria-label", tr("Zoom"));
  const svg = dialog.querySelector("svg");
  svg?.after(zoom);
  const smallSide = () => Math.min(pd._previewRect?.width || 0, pd._previewRect?.height || 0);
  // Regler 0 = größter Ausschnitt (ganzes Bild), 100 = 4-fach vergrößert
  const sizeFor = v => smallSide() / (1 + 3 * (v / 100));
  const valueFor = size => Math.round(Math.max(0, Math.min(100, ((smallSide() / size) - 1) / 3 * 100)));
  zoom.addEventListener("input", () => {
    const r = pd._cropRect;
    if (!r || !pd._previewRect) {
      return;
    }
    const size = sizeFor(Number(zoom.value));
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    r.width = r.height = size;
    r.x = Math.max(0, Math.min(pd._previewRect.width - size, cx - size / 2));
    r.y = Math.max(0, Math.min(pd._previewRect.height - size, cy - size / 2));
    pd._redrawCropRect();
  });
  // runder Ausschnitt statt Quadrat, Regler folgt der Größe
  const origRedraw = pd._redrawCropRect;
  pd._redrawCropRect = function (...args) {
    const result = origRedraw.apply(this, args);
    try {
      const { x, y, width } = this._cropRect;
      const rad = width / 2, cx = x + rad, cy = y + rad;
      this._cropMask.setAttribute("fill-rule", "evenodd");
      this._cropMask.setAttribute("d",
        `M0 0H${this._previewRect.width}V${this._previewRect.height}H0Z M${cx - rad} ${cy}a${rad} ${rad} 0 1 0 ${2 * rad} 0a${rad} ${rad} 0 1 0 ${-2 * rad} 0Z`);
      this._dragRect.setAttribute("rx", rad);
      this._dragRect.setAttribute("ry", rad);
      if (doc.activeElement != zoom) {
        zoom.value = String(valueFor(width));
      }
    } catch {} // gewollt: Zuschnitt-Dialog anders aufgebaut, Thunderbirds Darstellung bleibt
    return result;
  };
  // Regler nur, wenn ein Bild zum Zuschneiden da ist
  const sync = () => (zoom.hidden = !!svg?.hasAttribute("hidden"));
  const mo = new cw.MutationObserver(sync);
  if (svg) {
    mo.observe(svg, { attributes: true, attributeFilter: ["hidden"] });
  }
  sync();
  restorers?.push(() => {
    mo.disconnect();
    choose.remove();
    zoom.remove();
    pd._redrawCropRect = origRedraw;
  });
}

// Import und Archiv in api/import.js: Outlook-Datendatei lesen (PstFs,
// PstImport) und Konto lokal archivieren (ArchiveAccount, hookArchiveAccount)
// – hier geladen, damit die Reihenfolge bleibt
loadPart("import.js");

// Kontextmenü der Ordnerliste: „Run Spam Controls“ und „Mark as Read by Date…“
// – sie standen nur in der Menüleiste (Tools bzw. Message › Mark)
// Mailkarte mit dem Finger auf einen Ordner ziehen (Touchscreen): Halten wie oben (hookTouchHoldDrag), dann folgt
// der Finger bis zu einem Ordner der Ordnerliste; dieser ist markiert wie beim Ziehen mit der Maus (drop-target).
// Gezogen wird, was die Maus auch zöge: die Auswahl, wenn die Karte dazugehört, sonst nur diese Karte (sie wird
// gewählt, erst beim ersten Weg wie bei der Maus; Anheben allein wählt nicht). Abgelegt wird wie Thunderbirds Ablegen
// mit der Maus (copyMessages, verschieben; wo der Ordner nichts löschen darf, kopieren), nur auf Ordner, die Mails
// aufnehmen und nicht der eigene sind, und nur, solange die Auswahl noch genau die beim ersten Weg gemerkten Mails
// enthält – sonst bleibt alles, wo es ist.
function hookTouchMailDrag(a3, restorers) {
  const doc = a3.document;
  const tree = doc.getElementById("threadTree");
  const folders = doc.getElementById("folderTree");
  if (!tree || !folders || a3.__mcTouchMail) {
    return;
  }
  const keyOf = hdr => (hdr ? `${hdr.folder?.URI}#${hdr.messageKey}` : "");
  const keys = hdrs => hdrs.map(keyOf).join("\n");
  // Mail einer Zeilennummer ("" ohne Mail, z. B. Kopf einer Gruppe)
  const keyAt = index => {
    try {
      return keyOf(a3.gDBView?.getMsgHdrAt(index));
    } catch (e) {
      return "";
    }
  };
  const marked = () => folders.querySelector(".drop-target.mc-touch-drop");
  // Rückmeldung beim Anheben: die gehaltene Karte zeigt die Fläche wie beim Überfahren und einen leisen Schatten
  // (mc-touch-lift); mc-touch-held trägt den Übergang von 120 ms und bleibt nach dem Loslassen so lange, bis die
  // Karte zurück ist
  const TOUCH_LIFT_BACK_MS = 120;
  const liftLook = (ctx, on) => {
    const { row } = ctx;
    a3.clearTimeout(ctx.lookTimer);
    if (on) {
      row.classList.add("mc-touch-held", "mc-touch-lift");
      return;
    }
    row.classList.remove("mc-touch-lift");
    ctx.lookTimer = a3.setTimeout(() => row.classList.remove("mc-touch-held"), TOUCH_LIFT_BACK_MS + 30);
  };
  const unmark = () => marked()?.classList.remove("drop-target", "mc-touch-drop");
  // Ordner unter dem Finger, nur wenn die gezogenen Mails dort hinein dürfen
  const targetAt = (ctx, x, y) => {
    const row = doc.elementFromPoint(x, y)?.closest?.('li[is="folder-tree-row"]');
    if (!row || !folders.contains(row) || !row.uri) {
      return null;
    }
    const folder = MailServices.folderLookup.getFolderForURL(row.uri);
    if (!folder || folder.isServer || !folder.canFileMessages || ctx.hdrs.some(hdr => hdr.folder == folder)) {
      return null;
    }
    return { row, folder, uri: row.uri };
  };
  // Nummer der gehaltenen Zeile, solange sie noch die Mail vom Aufsetzen zeigt (-1: weg, Kopf einer Gruppe, keine
  // Ansicht, andere Mail). Thunderbird behält Zeile und Nummer und füllt sie nur neu, wenn sich die Liste ändert (oben
  // kommt eine Mail dazu); ohne den Vergleich würde die Nachbarmail angehoben und verschoben
  const rowIndex = ctx => {
    const { row } = ctx;
    const index = row.isConnected ? row.index : -1;
    if (!(index >= 0) || !a3.gDBView || a3.gViewWrapper?.isExpandedGroupedByHeaderAtIndex?.(index)) {
      return -1;
    }
    return keyAt(index) == ctx.key ? index : -1;
  };
  const stop = hookTouchHoldDrag(a3, {
    pick(event) {
      const row = event.target?.closest?.('tr[is^="thread-"]');
      const key = row && tree.contains(row) && row.closest("tbody") ? keyAt(row.index) : "";
      return key ? { row, key } : null;
    },
    // Anheben ändert die Auswahl nicht: Halten ohne Weg ist das Kontextmenü, und das wählt bei Thunderbird nicht (es
    // merkt die Zeile nur fürs Menü); sonst öffnete langes Drücken die Mail und eine Mehrfachauswahl ginge verloren
    lift(ctx) {
      if (rowIndex(ctx) < 0) {
        return false;
      }
      liftLook(ctx, true);
      return true;
    },
    move(ctx, event) {
      // erster Weg: jetzt wählen wie Thunderbird beim Ziehen mit der Maus (eine nicht gewählte Zeile allein, sonst
      // bleibt die Auswahl) und die gezogenen Mails merken
      if (!ctx.hdrs) {
        const index = ctx.dead ? -1 : rowIndex(ctx);
        const dead = why => {
          if (!ctx.dead && Services.prefs.getBoolPref(TOUCH_LOG_PREF, false)) {
            log("touch move ohne Ziehen", why);
          }
          ctx.dead = true;
        };
        if (index < 0) {
          dead("Zeile zeigt andere Mail");
          return;
        }
        if (!tree.selectedIndices.includes(index)) {
          tree.selectedIndex = index;
        }
        const hdrs = a3.gDBView.getSelectedMsgHdrs();
        if (!hdrs.some(hdr => keyOf(hdr) == ctx.key)) {
          dead("gehaltene Mail nicht in der Auswahl");
          return;
        }
        ctx.hdrs = hdrs;
        ctx.keys = keys(hdrs);
      }
      const hit = targetAt(ctx, event.clientX, event.clientY);
      ctx.target = hit;
      if (hit?.row != marked()) {
        unmark();
        hit?.row.classList.add("drop-target", "mc-touch-drop");
      }
    },
    // Abgelegt wird genau in den zuletzt markierten Ordner; beim Loslassen wird nicht neu gesucht (verschiebt sich die
    // Ordnerliste unter dem ruhigen Finger, weil ein Ordner dazukommt oder ein Abschnitt klappt, träfe es sonst den
    // Ordner, der jetzt darunter liegt). Ist er weg oder nicht mehr markiert, bleibt alles, wo es ist
    drop(ctx) {
      liftLook(ctx, false);
      const hit = ctx.target;
      // Protokoll (Schalter TOUCH_LOG_PREF): je Abbruch eine Zeile mit dem Grund, sonst wie viele Mails wohin gehen
      const logOn = Services.prefs.getBoolPref(TOUCH_LOG_PREF, false);
      const noShow = !hit ? "kein Ziel" : marked() != hit.row ? `Ziel nicht markiert (markiert: ${marked() ? "andere Zeile" : "keine"})`
        : !hit.row.isConnected ? "Zielzeile weg" : hit.row.uri != hit.uri ? "Zielzeile zeigt anderen Ordner" : "";
      unmark();
      // (inzwischen anders gewählt oder Mails verschwunden: lieber nichts tun als falsche Mails verschieben)
      const now = !noShow && ctx.hdrs && a3.gDBView ? keys(a3.gDBView.getSelectedMsgHdrs()) : "";
      const why = noShow || (!ctx.hdrs ? "keine gemerkten Mails" : MailServices.folderLookup.getFolderForURL(hit.uri) != hit.folder ? "Ordner ersetzt"
        : !hit.folder.canFileMessages ? "Ordner nimmt keine Mails" : !a3.gDBView ? "keine Ansicht"
        : now != ctx.keys ? `Auswahl geändert (gemerkt ${ctx.hdrs.length}, jetzt ${now ? now.split("\n").length : 0})` : "");
      if (why) {
        if (logOn) {
          log("touch drop abgebrochen", why);
        }
        return;
      }
      if (logOn) {
        log("touch drop verschiebt", ctx.hdrs.length);
      }
      const byFolder = new Map();
      for (const hdr of ctx.hdrs) {
        byFolder.set(hdr.folder, [...(byFolder.get(hdr.folder) || []), hdr]);
      }
      Services.prefs.setStringPref("mail.last_msg_movecopy_target_uri", hit.folder.URI);
      for (const [source, hdrs] of byFolder) {
        const isMove = !!source.canDeleteMessages && !(source.flags & Ci.nsMsgFolderFlags.Newsgroup);
        Services.prefs.setBoolPref("mail.last_msg_movecopy_was_move", isMove);
        if (isMove) {
          a3.dbViewWrapperListener?.threadPaneCommandUpdater?.updateNextMessageAfterDelete?.();
        }
        // (sechstes Argument: Thunderbird 153 und 161 erwarten dort ein nsIMsgWindow, neuere Fassungen ja/nein)
        const listener = logOn ? {
          QueryInterface: ChromeUtils.generateQI(["nsIMsgCopyServiceListener"]),
          onStartCopy() {},
          onProgress() {},
          setMessageKey() {},
          getMessageId() {
            return null;
          },
          onStopCopy: status => log("touch drop fertig", hdrs.length, Components.isSuccessCode(status) ? "ok" : `Fehler 0x${(status >>> 0).toString(16)}`),
        } : null;
        MailServices.copy.copyMessages(source, hdrs, hit.folder, isMove, listener, a3.top.msgWindow || true, true /* allowUndo */);
      }
    },
    cancel(ctx) {
      liftLook(ctx, false);
      unmark();
    },
    // Menü nach dem Halten ohne Weg nur, solange die gedrückte Zeile noch die Mail vom Aufsetzen zeigt (kam oben eine
    // Mail dazu, gälte es sonst für die Nachbarmail)
    menuOk(ctx) {
      return rowIndex(ctx) >= 0;
    },
  }, [tree.parentElement]);
  a3.__mcTouchMail = true;
  restorers?.push(() => {
    stop();
    unmark();
    delete a3.__mcTouchMail;
  });
}

function hookFolderContextExtras(a3, restorers) {
  const doc = a3.document;
  const popup = doc.getElementById("folderPaneContext");
  const anchor = doc.getElementById("folderPaneContext-markMailFolderAllRead");
  const mailWin = a3.browsingContext?.topChromeWindow;
  if (!popup || !anchor || !mailWin || doc.getElementById("mcFolderJunk")) {
    return;
  }
  const make = (id, sourceId, command, label = null) => {
    const src = mailWin.document.getElementById(sourceId);
    const item = doc.createXULElement("menuitem");
    item.id = id;
    item.setAttribute("label", label || src?.getAttribute("label") || id);
    item.addEventListener("command", () => {
      const folder = a3.folderPaneContextMenu?.activeFolder;
      const run = () => {
        // nie am falschen Ordner: nur, wenn der gezeigte Ordner der gemeinte ist
        if (folder && a3.gFolder != folder) {
          log("folder command skipped, folder not shown", command);
          return;
        }
        a3.commandController?.doCommand(command);
      };
      if (!folder || folder == a3.gFolder) {
        a3.setTimeout(run, 0);
        return;
      }
      // (läuft eine Suche, zöge sie sofort in den Ordner um und der Befehl träfe den Suchordner:
      // mailliste.js „leave“ wartet, bis der Befehl am Ordner gelaufen ist)
      mailWin.__mcHoldSearch = true;
      const release = () => {
        mailWin.__mcHoldSearch = false;
        const later = mailWin.__mcSearchLeave;
        mailWin.__mcSearchLeave = null;
        later?.();
      };
      try {
        a3.displayFolder(folder);
      } catch (e) {
        log("folder command displayFolder", e);
        release();
        return;
      }
      a3.setTimeout(() => {
        try {
          run();
        } finally {
          release();
        }
      }, 0);
    });
    return item;
  };
  const byDate = make("mcFolderReadByDate", "menu_markReadByDate", "cmd_markReadByDate");
  const junk = make("mcFolderJunk", "runJunkControls", "cmd_runJunkControls");
  // Thunderbirds Menü „Tools“ blendet halo.spaces aus: Filter auf den ganzen
  // Ordner und „Spam löschen“ (nur beim Spam-Ordner, wie Apple Mail) hier
  // Thunderbirds Nachrichtenfilter heißen wie in Apple Mail Regeln
  const filters = make("mcFolderRunFilters", "applyFilters", "cmd_applyFilters", tr("Apply Rules"));
  const eraseJunk = make("mcFolderEraseJunk", "deleteJunk", "cmd_deleteJunk", tr("Erase Junk Mail"));
  anchor.after(byDate, junk, filters, eraseJunk);
  // „On My Mac“ lässt sich nicht ausblenden: wie Apple Mail erscheint es von
  // selbst, sobald darin etwas liegt (decorateFolders)
  const onShow = event => {
    if (event.target != popup) {
      return;
    }
    const folder = a3.folderPaneContextMenu?.activeFolder;
    const mail = !!folder && !folder.isServer && !folder.getFlag(Ci.nsMsgFolderFlags.Virtual);
    byDate.hidden = !mail;
    junk.hidden = !mail || folder.server?.type == "nntp" || folder.server?.type == "rss";
    filters.hidden = !mail || !folder.server?.canHaveFilters;
    eraseJunk.hidden = junk.hidden || !folder.getFlag(Ci.nsMsgFolderFlags.Junk);
  };
  popup.addEventListener("popupshowing", onShow);
  restorers.push(() => {
    popup.removeEventListener("popupshowing", onShow);
    byDate.remove();
    junk.remove();
    filters.remove();
    eraseJunk.remove();
  });
}

// Kontextmenüs ohne „In neuem Tab/Fenster öffnen“ (alle Bereiche; Punkte per CSS
// ausgeblendet). Danach stünden Trennlinien doppelt oder am Rand – beim Öffnen
// aufräumen; ein Menü ohne sichtbare Einträge öffnet sich gar nicht erst
const NEW_TAB_POPUPS = ["folderPaneContext", "mailContext", "otherActionsPopup", "spacesContextMenu", "tabContextMenu"];
function tidyMenuSeparators(popup) {
  const shown = el => !el.hidden && el.getAttribute("collapsed") != "true" && el.ownerDocument.defaultView.getComputedStyle(el).display != "none";
  let last = null, any = false;
  for (const el of popup.children) {
    if (el.localName == "menuseparator") {
      el.toggleAttribute("mc-tidy-hidden", !last || last.localName == "menuseparator");
      if (!el.hasAttribute("mc-tidy-hidden")) {
        last = el;
      }
    } else if (shown(el)) {
      last = el;
      any = true;
    }
  }
  // Trennlinie am Ende
  if (last?.localName == "menuseparator") {
    last.setAttribute("mc-tidy-hidden", "");
  }
  return any;
}
function hookNewTabMenus(doc, restorers = null) {
  for (const id of NEW_TAB_POPUPS) {
    const popup = doc.getElementById(id);
    if (!popup || popup.__mcTidy === HOOK_OWNER) {
      continue;
    }
    popup.__mcTidy = HOOK_OWNER;
    const onShowing = event => {
      if (event.target != popup) {
        return;
      }
      // nach Thunderbirds eigenem onpopupshowing (Attribut, läuft zuerst)
      if (!tidyMenuSeparators(popup)) {
        event.preventDefault();
      }
    };
    // Thunderbird blendet manche Einträge erst danach aus (Ordnermenü) – nochmals aufräumen
    const onShown = event => {
      if (event.target == popup) {
        tidyMenuSeparators(popup);
      }
    };
    popup.addEventListener("popupshowing", onShowing);
    popup.addEventListener("popupshown", onShown);
    restorers?.push(() => {
      popup.removeEventListener("popupshowing", onShowing);
      popup.removeEventListener("popupshown", onShown);
      delete popup.__mcTidy;
      popup.querySelectorAll("[mc-tidy-hidden]").forEach(el => el.removeAttribute("mc-tidy-hidden"));
    });
  }
}

// Termin-Fenster wie Apple Kalender: Karten untereinander – Titel; Ganztägig,
// Beginn, Ende, Wiederholung, Erinnerung (mit Beschriftung rechtsbündig); Ort;
// Teilnehmer; Kalender; Kategorie; ganz unten die Notiz („Add Notes or URL“).
// Links ein Streifen in der Farbe des gewählten Kalenders. Thunderbirds Zeilen
// werden nur umgestellt – Felder, IDs und Logik bleiben (nur für Termine, nicht Aufgaben)
// „Show List Info“ im Bereich Aufgaben öffnet Thunderbirds Eigenschaften des
// Kalenders mit Listen-Bezeichnungen: Titel „List Info“, „Name:“, „Enable This
// List“; die Benachrichtigungen über anstehende Termine entfallen
function listInfoDialog(dw) {
  try {
    const d = dw.document;
    const set = (el, attr, text) => {
      if (el) {
        el.removeAttribute("data-l10n-id");
        el.setAttribute(attr, text);
      }
    };
    d.querySelector("title")?.removeAttribute("data-l10n-id");
    d.title = tr("List Info");
    d.documentElement.setAttribute("mc-list-info", "");
    set(d.getElementById("calendar-name-label"), "value", tr("Name"));
    set(d.getElementById("calendar-enabled-checkbox"), "label", tr("Enable This List"));
    const notes = d.getElementById("calendar-notifications");
    if (notes) {
      notes.hidden = true;
      if (notes.previousElementSibling?.localName == "separator") {
        notes.previousElementSibling.hidden = true;
      }
    }
  } catch (e) {
    log("list info dialog", e);
  }
}

// Dialogfenster: macOS dehnt ein Fenster per Doppelklick auf die linke bzw.
// rechte Kante bis zum Bildschirmrand aus, findet danach aber nicht zurück.
// Ein Doppelklick an der Kante eines schon breiteren Dialogs setzt ihn auf
// seine Standardbreite (wie beim Öffnen gemessen) zurück; die andere Kante
// bleibt stehen. Hauptfenster (Mail, Verfassen, Nachricht) nicht
const EDGE_RESET_SKIP = new Set(["mail:3pane", "msgcompose", "mail:messageWindow", "mail:addressbook", "mail:extensionPopup"]);
function dialogEdgeReset(win, url) {
  // das Zurücksetzen gibt es nur am Mac (Windows und Linux dehnen nicht per Doppelklick aus)
  if (Services.appinfo.OS != "Darwin" || !win || win.__mcEdgeReset || win.parent != win || !url.startsWith("chrome://") || !win.opener) {
    return;
  }
  win.__mcEdgeReset = true;
  let standard = 0;
  let wideAtDown = false;
  win.addEventListener("load", () => {
    if (EDGE_RESET_SKIP.has(win.document.documentElement.getAttribute("windowtype"))) {
      return;
    }
    // nach Thunderbirds eigenem Messen und unseren Anpassungen der Größe
    win.setTimeout(() => {
      standard = win.outerWidth;
    }, 1500);
    // die äußersten 3–4 px behält macOS selbst (Größe ändern) – Doppelklicks
    // dort kommen nie an, daher ein etwas breiterer Streifen nach innen
    const EDGE = 12;
    // über Bildschirmkoordinaten: an der Kante liegt oft ein eingebetteter
    // Inhalt (Terminfenster), dessen Ereignisse nur am Fenster-Wurzelobjekt
    // (windowRoot) ankommen, mit Koordinaten relativ zu diesem Inhalt
    const atEdge = event => {
      const x = event.screenX - win.mozInnerScreenX;
      return x <= EDGE ? "left" : (x >= win.innerWidth - EDGE ? "right" : null);
    };
    const root = win.windowRoot || win;
    root.addEventListener("mousedown", event => {
      // Breite vor dem Doppelklick: ein Doppelklick auf einen Dialog in
      // Standardbreite gehört macOS (Ausdehnen), nicht uns
      if (event.detail == 1) {
        wideAtDown = standard && win.outerWidth > standard + 2;
      }
    }, true);
    root.addEventListener("dblclick", event => {
      const side = atEdge(event);
      if (!side || !wideAtDown || !standard) {
        return;
      }
      const right = win.screenX + win.outerWidth;
      win.resizeTo(standard, win.outerHeight);
      if (side == "left") {
        win.moveTo(right - standard, win.screenY);
      }
    }, true);
  }, { once: true });
}

// Großer Termin-/Aufgaben-Dialog beim Anlegen: oben der Umschalter
// „Event | Task“ wie im Schnell-Dialog. Umschalten legt den neuen Eintrag
// als die andere Art an (Titel, Datum, Kalender, Ort, Notiz, Teilnehmer, Erinnerungen, Kategorien und Anhänge bleiben) – ohne Rückfrage,
// es ist ja noch nichts gespeichert. Beim Bearbeiten gibt es ihn nicht
function addTypeSwitch(iw) {
  const dlg = iw.parent;
  const doc = dlg?.document;
  if (!doc || iw.mode != "new" || doc.getElementById("mcTypeSwitch") || !dlg.location.href.startsWith("chrome://calendar/content/calendar-event-dialog.xhtml")) {
    return;
  }
  const isEvent = !!iw.calendarItem?.isEvent?.();
  const X = "http://www.w3.org/1999/xhtml";
  const seg = doc.createElementNS(X, "div");
  seg.id = "mcTypeSwitch";
  seg.className = "mc-qc-seg";
  const make = (mode, label) => {
    const b = doc.createElementNS(X, "button");
    b.type = "button";
    b.textContent = tr(label);
    b.toggleAttribute("selected", (mode == "event") == isEvent);
    b.addEventListener("click", () => {
      if ((mode == "event") == isEvent) {
        return;
      }
      const main = Services.wm.getMostRecentWindow("mail:3pane");
      if (!main) {
        return;
      }
      const title = iw.document.getElementById("item-title")?.value || "";
      let calendar = null;
      try {
        calendar = iw.getCurrentCalendar?.() || iw.calendarItem?.calendar || null;
      } catch {} // gewollt: Fenster ohne Kalenderwahl
      const start = iw.gStartTime?.clone?.() || null;
      const end = iw.gEndTime?.clone?.() || null;
      // Ort und Notiz gehen mit (der Dialog schließt ohne Rückfrage, sonst wären sie weg)
      let saved = null;
      try {
        saved = iw.saveItem?.() || null;
      } catch (e) {
        log("type switch save error", String(e).slice(0, 120));
      }
      // Datum, Uhrzeit und Wiederholung aus dem Stand des Dialogs (saved); null, wenn er sich nicht lesen ließ
      const date = name => {
        try {
          return saved?.[name]?.clone() || null;
        } catch {
          return null;
        }
      };
      const location = saved?.getProperty?.("LOCATION") || "";
      const description = saved?.descriptionText ? saved : null;
      // dazu Teilnehmer (mit Organisator), Erinnerungen, Kategorien und Anhänge – auch sie wären sonst ohne Rückfrage weg
      const list = fn => {
        try {
          return (saved && fn(saved)) || [];
        } catch {
          return [];
        }
      };
      const attendees = list(x => x.getAttendees());
      const alarms = list(x => x.getAlarms());
      const categories = list(x => x.getCategories());
      const attachments = list(x => x.getAttachments());
      // Vorlage für die andere Art wie Thunderbird sie ohne Vorlage anlegt, plus Datum, Wiederholung, Ort, Notiz und das Übrige
      const template = (Cls, ...dates) => {
        if (typeof main.setDefaultItemValues != "function") {
          return null;
        }
        const item = new Cls();
        main.setDefaultItemValues(item, calendar, ...dates);
        item.title = title;
        if (location) {
          item.setProperty("LOCATION", location);
        }
        if (description) {
          item.descriptionHTML = description.descriptionHTML;
        }
        try {
          if (attendees.length && saved.organizer) {
            item.organizer = saved.organizer.clone();
          }
          attendees.forEach(a => item.addAttendee(a.clone()));
          if (alarms.length) {
            item.clearAlarms();
            // Termin › Aufgabe: der Beginn ist jetzt die Fälligkeit; Aufgabe ohne Start › Termin: die Fälligkeit ist jetzt der Beginn
            const R = Ci.calIAlarm;
            const [from, to] = isEvent ? [R.ALARM_RELATED_START, R.ALARM_RELATED_END] : [R.ALARM_RELATED_END, R.ALARM_RELATED_START];
            const turn = isEvent || !date("entryDate");
            alarms.forEach(a => {
              const c = a.clone();
              if (turn && c.related == from) {
                c.related = to;
              }
              item.addAlarm(c);
            });
          }
          if (categories.length) {
            item.setCategories(categories);
          }
          attachments.forEach(a => item.addAttachment(a.clone()));
        } catch (e) {
          log("type switch copy error", String(e).slice(0, 120));
        }
        // Wiederholung: Kopie der gewählten; eine Aufgabe braucht dafür einen Start (repeatStartFix)
        try {
          const info = saved?.recurrenceInfo;
          if (info && (item.isEvent() || item.dueDate)) {
            if (item.isTodo() && repeatStartFix(!!item.entryDate, !!item.dueDate) == "copyDue") {
              item.entryDate = item.dueDate.clone();
            }
            const copy = info.clone();
            copy.item = item;
            item.recurrenceInfo = copy;
          }
        } catch (e) {
          log("type switch repeat error", String(e).slice(0, 120));
        }
        return item;
      };
      // ohne „Änderungen speichern?“ schließen
      iw.gConfirmCancel = false;
      dlg.close();
      main.setTimeout(() => {
        if (mode == "task") {
          const { CalTodo } = ChromeUtils.importESModule("resource:///modules/CalTodo.sys.mjs");
          // Fälligkeit = Beginn des Termins (wie im Schnellfenster); ganztägig bleibt es ein Tag ohne Uhrzeit
          const due = date("startDate") || start;
          const todo = template(CalTodo, null, due, start);
          // (Vorgabe „Erinnerung für Aufgaben: an“ setzt den Start auf die jetzige Uhrzeit: nie nach der Fälligkeit)
          if (todo?.entryDate && todo.dueDate && todo.entryDate.compare(todo.dueDate) > 0) {
            todo.entryDate = todo.dueDate.clone();
          }
          (main.createTodoWithDialog.__mcOrig || main.createTodoWithDialog)(calendar, due, title, todo, start);
        } else {
          const { CalEvent } = ChromeUtils.importESModule("resource:///modules/CalEvent.sys.mjs");
          const span = saved ? eventSpanOfTask(date("entryDate"), date("dueDate")) : { start, end };
          const event = template(CalEvent, span.start, span.end, main.currentView?.()?.selectedDay?.clone?.() || null);
          main.createEventWithDialog(calendar, span.start, span.end, title, event);
        }
      }, 0);
    });
    return b;
  };
  seg.append(make("event", "Event"), make("task", "Task"));
  const iframe = doc.getElementById("calendar-item-panel-iframe");
  iframe?.before(seg);
  doc.documentElement.setAttribute("mc-type-switch", "");
  // das Fenster wächst um den Umschalter – sonst fehlt der Platz unten bei den Notizen
  dlg.requestAnimationFrame(() => {
    const cs = dlg.getComputedStyle(seg);
    const h = Math.ceil(seg.getBoundingClientRect().height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom));
    if (h > 0 && h < 120) {
      dlg.resizeBy(0, h);
    }
  });
}

// Kalender-Hilfen in api/kalender.js: Mehrwochen-Ansicht (hookMultiweekScroll,
// hookMultiweekBuffer), Termin-Dialog (appleEventLayout, Zeit- und Datumsfelder),
// Kalender-Emoji (emojiFor) und Schnellfenster-Erkennung (parseNatural) – hier
// geladen, damit die Reihenfolge bleibt
loadPart("kalender.js");

// Einstellungen → halo.spaces öffnen (Info-Fenster, Begrüßung): Thunderbird
// springt beim Öffnen sofort zur Kategorie, die gibt es erst kurz danach
async function openHaloSettings(w, pane = HALO_PANE) {
  // (das Versprechen von openPreferencesTab erfüllt sich nur bei einem neuen
  // Tab – ist schon einer offen, wechselt Thunderbird nur dorthin)
  w.openPreferencesTab?.("paneGeneral");
  const prefsWindow = () => {
    const tab = w.document.getElementById("tabmail")?.currentTabInfo;
    return tab?.mode?.name == "preferencesTab" ? tab.browser?.contentWindow : null;
  };
  let pw = null;
  for (let i = 0; i < 80 && !(pw = prefsWindow())?.document?.getElementById("mcCat-" + pane); i++) {
    await new Promise(r => setTimeout(r, 100));
  }
  pw?.gotoPref?.(pane);
}

// Thunderbird-Seite (Kontoeinstellungen, Add-ons) über der Inhaltsfläche des
// Einstellungs-Tabs: eigener Browser wie in ihrem eigenen Tab
function embedPage(host, src) {
  const cdoc = host.ownerDocument;
  host.classList.add("mc-embed-host");
  const browserEl = cdoc.createXULElement("browser");
  browserEl.className = "mc-embed-page";
  browserEl.setAttribute("type", "content");
  browserEl.setAttribute("disableglobalhistory", "true");
  browserEl.setAttribute("src", src);
  browserEl.hidden = true;
  if (src == "about:addons") {
    // Die eingebettete Seite nicht als offene Add-on-Verwaltung melden: Thunderbirds openAddonsMgr sucht sie per
    // „EM-ping“, lud die Ansicht dann unsichtbar hier und scheiterte beim Wechsel in ihren (nicht vorhandenen) Tab –
    // „Add-ons and Themes“ öffnete nichts, solange die Einstellungen mit Add-ons offen waren. So öffnet es einen
    // eigenen Tab. Die Seite meldet sich beim Start an (gViewController.initialize), deshalb gleich danach abmelden
    const quiet = () => {
      const vc = browserEl.contentWindow?.gViewController;
      if (!vc || vc.__mcQuiet) {
        return;
      }
      vc.__mcQuiet = true;
      const observe = vc.observe;
      vc.observe = function (subject, topic, data) {
        if (topic != "EM-ping") {
          return observe.call(this, subject, topic, data);
        }
        return undefined;
      };
    };
    browserEl.addEventListener("DOMContentLoaded", quiet, true);
    browserEl.addEventListener("load", quiet, true);
    // ohne frühere Wahl die Liste der Erweiterungen statt der Empfehlungen (lädt aus dem Netz)
    const onLoad = () => {
      const aw = browserEl.contentWindow;
      if (!aw?.promiseInitialized) {
        return; // erst das leere Startdokument
      }
      browserEl.removeEventListener("load", onLoad, true);
      aw.promiseInitialized.then(() => {
        // (Thunderbird merkt sich die Empfehlungen selbst als zuletzt gewählt)
        if (aw.gViewController?.currentViewId?.startsWith("addons://discover")) {
          aw.gViewController.loadView("addons://list/extension");
        }
        // „Plugins“ ohne Plugins führt bei Thunderbird auf die Empfehlungen –
        // dann wie die übrigen leeren Arten ausblenden (auch in den Unterpunkten)
        const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
        AddonManager.getAddonsByTypes(["plugin"]).then(list => {
          const btn = aw.document?.querySelector("categories-box moz-page-nav-button[view='plugin'], categories-box .category[viewid='addons://list/plugin']");
          if (btn) {
            btn.hidden = !list.length;
          }
        }).catch(e => log("plugins error", e));
      });
    };
    browserEl.addEventListener("load", onLoad, true);
  }
  // Merkmal fürs CSS: eingebettet (Links zurück zu den Einstellungen ausblenden)
  browserEl.addEventListener("DOMContentLoaded", () => {
    browserEl.contentDocument?.documentElement?.setAttribute("mc-embedded", "");
  }, true);
  host.append(browserEl);
  return browserEl;
}

// Kontoeinstellungen nur einmal: Thunderbird hält die Felder der gezeigten
// Konto-Seite im Formular und schreibt beim Verlassen der Seite und bei jeder
// Änderung alle zurück, die vom gespeicherten Wert abweichen. Eine zweite, ältere
// Seite (Thunderbirds eigener Tab neben der eingebetteten, ein zweites Fenster)
// überschrieb so neuere Werte mit alten, z. B. die Signatur.
// accountPageReload liest die gezeigte Seite neu aus den Einstellungen, ohne das
// alte Formular zu speichern (ohne laufendes Konto speichert Thunderbird nichts,
// ohne laufende Seite lädt es die gewählte neu); mit Konto (server) bzw.
// Unterseite wählt sie diese wie Thunderbirds MsgAccountManager
function accountPageReload(aw, server = null, page = null) {
  if (typeof aw?.onAccountTreeSelect != "function") {
    return false;
  }
  aw.accountArray = {};
  aw.currentAccount = aw.currentPageId = null;
  aw.pendingAccount = aw.pendingPageId = null;
  aw.__mcStale = false;
  if (server || page) {
    aw.selectServer?.(server, page);
  }
  // (hat die Wahl die Seite schon angestoßen, nicht ein zweites Mal)
  if (!aw.pendingPageId) {
    aw.onAccountTreeSelect();
  }
  return true;
}

// eingebettete Kontoeinstellungen eines Hauptfensters samt ihrem Einstellungs-Tab
function embeddedAccountPage(win) {
  const doc = win?.document;
  const browserEl = [...(doc?.querySelectorAll("browser.mc-embed-page") || [])]
    .find(b => String(b.currentURI?.spec || "").startsWith("about:accountsettings"));
  const aw = browserEl?.contentWindow;
  if (typeof aw?.onAccountTreeSelect != "function") {
    return null;
  }
  const tab = doc.getElementById("tabmail")?.tabInfo
    .find(t => t.mode?.name == "preferencesTab" && t.browser?.parentNode == browserEl.parentNode);
  return tab ? { browserEl, aw, tab } : null;
}

// Thunderbirds Wege zu den Kontoeinstellungen (Rechtsklick auf ein Konto ›
// Einstellungen, Menüs, Verweise aus Konto-Assistent und Schlüsselverwaltung)
// suchen eine offene Seite nur unter den Tabs und öffneten neben der
// eingebetteten eine zweite: Ist eine eingebettet, führen sie dorthin (Konto und
// Unterseite wie verlangt), sonst bleibt es bei Thunderbirds Weg
function accountManagerVia(orig) {
  const via = function (selectPage = null, server = null) {
    const win = Services.wm.getMostRecentWindow("mail:3pane");
    const found = embeddedAccountPage(win);
    if (!found) {
      return orig.apply(this, arguments);
    }
    const tabmail = win.document.getElementById("tabmail");
    win.focus();
    // (Thunderbird nimmt ohne Konto das des gewählten Ordners)
    accountPageReload(found.aw, server || tabmail.currentAbout3Pane?.gFolder?.server || null, selectPage);
    tabmail.switchToTab(found.tab);
    const pw = found.tab.browser?.contentWindow;
    if (pw?.document?.getElementById("categories")?.selectedItem?.value != "paneMcAccounts") {
      pw?.gotoPref?.("paneMcAccounts");
    }
    return Promise.resolve();
  };
  via.__mcOrig = orig;
  return via;
}

// Eingebettete Kontoeinstellungen frisch halten: Ändert jemand anderes Werte der
// Konten (zweite Seite, Ordnerliste, anderes Fenster), gilt die Seite als
// veraltet; sobald sie wieder gezeigt wird (Kategorie, Tab, Fenster), liest sie
// den Stand neu, bevor sie etwas speichert. Eigenes Speichern zählt nicht
const ACCOUNT_PREF_BRANCHES = ["mail.account.", "mail.identity.", "mail.server.", "mail.smtpserver."];
function accountPageFreshen(browserEl) {
  const aw = browserEl?.contentWindow;
  if (!browserEl || browserEl.hidden || !aw?.__mcStale || aw.__mcSaving) {
    return false;
  }
  return accountPageReload(aw);
}
function watchAccountPage(browserEl, topWin, isShown) {
  const guard = () => {
    const aw = browserEl.contentWindow;
    const orig = aw?.onAccept;
    if (typeof orig != "function" || orig.__mcOrig) {
      return;
    }
    aw.onAccept = function (...args) {
      aw.__mcSaving = true;
      try {
        return orig.apply(this, args);
      } finally {
        aw.__mcSaving = false;
      }
    };
    aw.onAccept.__mcOrig = orig;
  };
  browserEl.addEventListener("load", guard, true);
  const observer = {
    observe() {
      const aw = browserEl.contentWindow;
      if (aw && !aw.__mcSaving) {
        aw.__mcStale = true;
      }
    },
  };
  for (const branch of ACCOUNT_PREF_BRANCHES) {
    Services.prefs.addObserver(branch, observer);
  }
  const again = () => {
    if (isShown()) {
      accountPageFreshen(browserEl);
    }
  };
  const tabs = topWin?.document.getElementById("tabmail")?.tabContainer;
  tabs?.addEventListener("TabSelect", again);
  topWin?.addEventListener("activate", again);
  // Thunderbirds eigene Konten-Seite in diesem Fenster wäre die zweite: schließen
  // (sie hat jede Änderung schon gespeichert)
  const tabmail = topWin?.document.getElementById("tabmail");
  for (const t of [...(tabmail?.tabInfo || [])]) {
    if (t.mode?.name == "contentTab" && String(t.browser?.currentURI?.spec || "").startsWith("about:accountsettings")) {
      tabmail.closeTab(t);
    }
  }
  if (topWin && typeof topWin.MsgAccountManager == "function" && !topWin.MsgAccountManager.__mcOrig) {
    topWin.MsgAccountManager = accountManagerVia(topWin.MsgAccountManager);
  }
  return () => {
    browserEl.removeEventListener("load", guard, true);
    for (const branch of ACCOUNT_PREF_BRANCHES) {
      Services.prefs.removeObserver(branch, observer);
    }
    tabs?.removeEventListener("TabSelect", again);
    topWin?.removeEventListener("activate", again);
    if (topWin?.MsgAccountManager?.__mcOrig) {
      topWin.MsgAccountManager = topWin.MsgAccountManager.__mcOrig;
    }
  };
}

// Unterpunkte der eingebetteten Seite (Konten mit ihren Seiten bzw.
// Extensions, Themes …) eingerückt unter ihrer Kategorie in der Seitenleiste
// der Einstellungen – wie die übrigen Kategorien ohne zweite Leiste dazwischen.
// Die Leiste der Seite selbst bleibt im Dokument (blendet nur das CSS aus),
// gewählt wird weiter über sie.
const ADDON_VIEWS = { discover: "addons://discover/", "available-updates": "addons://updates/available", "recent-updates": "addons://updates/recent" };
const SUBNAV = {
  "about:addons": d => {
    const box = d.querySelector("categories-box");
    if (!box) {
      return null;
    }
    const aw = d.defaultView;
    // Thunderbird 140+: moz-page-nav-button[view], 128: button.category[viewid]
    const entries = [...box.querySelectorAll("moz-page-nav-button[view], .category[viewid]")].filter(b => !b.hidden).map(b => {
      const view = b.getAttribute("viewid") || ADDON_VIEWS[b.getAttribute("view")] || `addons://list/${b.getAttribute("view")}`;
      return {
        label: (b.querySelector(".category-name, span[data-l10n-id]") || b).textContent.trim(),
        current: !!(b.selected || b.hasAttribute("selected")),
        level: 1,
        go: () => aw.gViewController?.loadView(view),
      };
    });
    return { watch: box, entries };
  },
  "about:accountsettings": d => {
    const tree = d.getElementById("accounttree");
    if (!tree?.children.length) {
      return null;
    }
    const sel = tree.selectedRow || tree.querySelector("li.selected");
    const pick = li => {
      const top = li.parentNode.closest("li");
      if (top?.classList.contains("collapsed")) {
        tree.expandRow(top);
      }
      const i = tree.rows.indexOf(li);
      if (i >= 0) {
        tree.selectedIndex = i;
      }
    };
    const name = li => li.querySelector(":scope > .container .name")?.textContent.trim() || li.title || "";
    const entries = [];
    // Konten in Thunderbirds aktueller Reihenfolge (auch nach Ziehen in der
    // Ordnerliste, Thunderbirds Kontenbaum sortiert dann nicht neu), der
    // Postausgangs-Server bleibt am Ende
    const order = MailServices.accounts.accounts.map(a => a.key);
    const lis = [...tree.querySelectorAll(":scope > li")];
    const rank = li => order.includes(li.id) ? order.indexOf(li.id) : order.length + lis.indexOf(li);
    lis.sort((a, b) => rank(a) - rank(b));
    for (const li of lis) {
      entries.push({ label: name(li), current: li == sel, level: 1, go: () => pick(li), account: order.includes(li.id) ? li.id : null });
      // Seiten eines Kontos nur beim gewählten Konto (wie aufgeklappt)
      if (sel && li.contains(sel)) {
        for (const kid of li.querySelectorAll(":scope > ul > li")) {
          entries.push({ label: name(kid), current: kid == sel, level: 2, go: () => pick(kid) });
        }
      }
    }
    // „Konto hinzufügen“ (128: „Kontenaktionen“) öffnet Thunderbirds Menü an diesem Eintrag
    const btn = d.getElementById("accountTreeCreateAccount") || d.getElementById("accountActionsButton");
    const popup = d.getElementById("accountAddPopup") || d.getElementById("accountActionsDropdown");
    const label = (btn?.textContent || btn?.getAttribute("label") || "").trim();
    if (popup && label) {
      entries.push({ label: label + "…", level: 1, action: true, go: el => {
        const cw = el.ownerDocument.defaultView, r = el.getBoundingClientRect();
        // Menüs gehen in Inhalts-Browsern nur mit Fokus auf
        d.defaultView.browsingContext.embedderElement?.focus();
        popup.openPopupAtScreen(Math.round(cw.mozInnerScreenX + r.left), Math.round(cw.mozInnerScreenY + r.bottom), false);
      } });
    }
    return { watch: tree, entries };
  },
};
// Konten per Ziehen umsortieren (Einstellungen-Seitenleiste und Ordnerliste),
// wie Apple Mail die Konten in der Seitenleiste: rowOf(Ziel, Start) liefert die
// Zeile eines Kontos, keyOf(Zeile) dessen Schlüssel (nur ziehbare Konten),
// targetKeyOf auch für Zeilen, die nur Ziel sein dürfen („Lokale Ordner“).
// Beim Ablegen gilt Thunderbirds Kontoreihenfolge (mail.accountmanager.accounts)
const ACCOUNTS_ORDERED_PREF = "extensions.mailcards.accountsOrdered";
function accountReorder(container, rowOf, keyOf, targetKeyOf = keyOf) {
  let dragging = null, marked = null;
  const unmark = () => {
    marked?.removeAttribute("mc-drop");
    marked = null;
  };
  const onStart = ev => {
    const row = rowOf(ev.target, true);
    const key = row && keyOf(row);
    if (!key) {
      return;
    }
    // Thunderbirds eigene Behandlung (Ordner ziehen, Server ablehnen) überspringen
    ev.stopPropagation();
    dragging = key;
    ev.dataTransfer?.setData("text/x-mc-account", key);
    if (ev.dataTransfer) {
      ev.dataTransfer.effectAllowed = "move";
    }
  };
  const target = ev => {
    const row = rowOf(ev.target);
    const key = row && targetKeyOf(row);
    if (!key) {
      return null;
    }
    const r = row.getBoundingClientRect();
    return { row, key, after: ev.clientY > r.top + r.height / 2 };
  };
  const onOver = ev => {
    if (!dragging) {
      return;
    }
    ev.stopPropagation();
    ev.preventDefault();
    if (ev.dataTransfer) {
      ev.dataTransfer.dropEffect = "move";
    }
    const t = target(ev);
    if (t?.row != marked) {
      unmark();
    }
    if (t && t.key != dragging) {
      marked = t.row;
      marked.setAttribute("mc-drop", t.after ? "after" : "before");
    }
  };
  const onDrop = ev => {
    if (!dragging) {
      return;
    }
    ev.stopPropagation();
    ev.preventDefault();
    const t = target(ev);
    const key = dragging;
    dragging = null;
    unmark();
    if (!t || t.key == key) {
      return;
    }
    try {
      const keys = MailServices.accounts.accounts.map(a => a.key).filter(k => k != key);
      // beim ersten Mal stehen „Lokale Ordner“ wie angezeigt vorn
      let local = null;
      try {
        local = MailServices.accounts.findAccountForServer(MailServices.accounts.localFoldersServer)?.key;
      } catch {} // gewollt: ohne „Lokale Ordner“
      if (local && local != key && !Services.prefs.getBoolPref(ACCOUNTS_ORDERED_PREF, false)) {
        keys.splice(keys.indexOf(local), 1);
        keys.unshift(local);
      }
      const i = keys.indexOf(t.key);
      if (i < 0) {
        return;
      }
      keys.splice(t.after ? i + 1 : i, 0, key);
      // ab jetzt gilt die eigene Reihenfolge auch für „Lokale Ordner“
      Services.prefs.setBoolPref(ACCOUNTS_ORDERED_PREF, true);
      MailServices.accounts.reorderAccounts(keys);
    } catch (e) {
      log("account reorder error", e);
    }
  };
  const onEnd = ev => {
    if (dragging) {
      ev.stopPropagation();
    }
    dragging = null;
    unmark();
  };
  const onLeave = ev => {
    if (dragging && !container.contains(ev.relatedTarget)) {
      unmark();
    }
  };
  const handlers = { dragstart: onStart, dragover: onOver, drop: onDrop, dragend: onEnd, dragleave: onLeave };
  for (const [type, fn] of Object.entries(handlers)) {
    container.addEventListener(type, fn, true);
  }
  return () => {
    for (const [type, fn] of Object.entries(handlers)) {
      container.removeEventListener(type, fn, true);
    }
    unmark();
  };
}
function attachSubnav(list, browserEl, src) {
  const read = SUBNAV[src];
  const cdoc = list.ownerDocument;
  let observed = null, timer = 0;
  const mo = new cdoc.defaultView.MutationObserver(() => schedule());
  const render = () => {
    timer = 0;
    const d = browserEl.contentDocument;
    const nav = d && read(d);
    if (nav && nav.watch != observed) {
      mo.disconnect();
      // Inhalt, Übersetzung, Auswahl (Klasse/hidden) und neu aufgebaute Konten
      mo.observe(nav.watch, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden", "selected"] });
      observed = nav.watch;
    }
    const rows = (nav?.entries || []).filter(e => e.label).map(e => {
      const row = cdoc.createElementNS("http://www.w3.org/1999/xhtml", "div");
      row.className = "mc-subcat" + (e.action ? " mc-subcat-action" : "");
      row.setAttribute("level", e.level);
      row.setAttribute("role", "button");
      row.tabIndex = 0;
      row.toggleAttribute("current", !!e.current);
      row.title = e.label;
      row.textContent = e.label;
      if (e.account) {
        row.dataset.account = e.account;
        row.draggable = true;
      }
      row.addEventListener("click", () => e.go(row));
      row.addEventListener("keydown", ev => {
        if (ev.key == "Enter" || ev.key == " ") {
          ev.preventDefault();
          e.go(row);
        }
      });
      return row;
    });
    list.replaceChildren(...rows);
    list.previousElementSibling?.classList.toggle("mc-has-current", rows.some(r => r.hasAttribute("current")));
  };
  const schedule = () => {
    timer ||= cdoc.defaultView?.setTimeout(render, 30) || 0;
  };
  // Thunderbird 140+ setzt die Auswahl der Add-ons nur als Eigenschaft
  const onView = () => schedule();
  browserEl.addEventListener("load", schedule, true);
  browserEl.addEventListener("view-selected", onView, true);
  browserEl.addEventListener("select", onView, true);
  // Konten per Ziehen umsortieren; neue Reihenfolge (auch aus der Ordnerliste) neu zeichnen
  const prefObs = { observe: () => schedule() };
  Services.prefs.addObserver("mail.accountmanager.accounts", prefObs);
  // angemeldete Unterlisten am Hauptfenster (für den automatischen Test)
  const mainWin = browserEl.ownerDocument.defaultView;
  mainWin.__mcSubnavLive = (mainWin.__mcSubnavLive || 0) + 1;
  // Seiten des gewählten Kontos (Stufe 2) zählen als Ziel zu ihrem Konto
  const accountRow = el => {
    let row = el?.closest?.(".mc-subcat");
    while (row?.getAttribute("level") == "2") {
      row = row.previousElementSibling;
    }
    return row;
  };
  const undrag = accountReorder(list, accountRow, row => row.dataset.account || null);
  schedule();
  let done = false;
  const detach = () => {
    if (done) {
      return;
    }
    done = true;
    if (!Cu.isDeadWrapper(mainWin)) {
      mainWin.__mcSubnavLive--;
    }
    undrag();
    Services.prefs.removeObserver("mail.accountmanager.accounts", prefObs);
    mo.disconnect();
    browserEl.removeEventListener("load", schedule, true);
    browserEl.removeEventListener("view-selected", onView, true);
    browserEl.removeEventListener("select", onView, true);
  };
  // Einstellungs-Tab geschlossen: sofort abmelden – die Restorer des Tabs werden
  // dann nur verworfen, nicht ausgeführt (addWinRestorer); sonst hielte der
  // Beobachter am Einstellungsdienst die geschlossene Seite samt eingebetteter
  // Kontoeinstellungen bzw. Add-ons im Speicher, bei jedem Öffnen eine mehr
  const win = cdoc.defaultView;
  win?.addEventListener("unload", detach, { once: true });
  return () => {
    if (!Cu.isDeadWrapper(win)) {
      win?.removeEventListener("unload", detach);
    }
    detach();
  };
}

// halo.spaces-Einstellungen (options_ui): Erweiterungsseiten laufen in einem
// eigenen Prozess – eingebettet wie in Thunderbirds Add-ons-Verwaltung
// (toolkit inline-options-browser.mjs)
// Einstellungen → Allgemein: Link zu den offiziellen Tastaturkürzeln von
// Thunderbird (Mozilla-Hilfe in der Sprache von Thunderbird), eigene Karte
// unter „Scrolling“; öffnet im Standardbrowser
function shortcutsURL() {
  const loc = Services.locale.appLocaleAsBCP47;
  const lang = loc == "en" || loc.startsWith("en-") ? "en-US" : loc;
  return `https://support.mozilla.org/${lang}/kb/keyboard-shortcuts-thunderbird`;
}
function hookShortcutsLink(cw, restorers = null) {
  const doc = cw.document;
  if (doc.getElementById("mcShortcuts")) {
    return;
  }
  const next = doc.getElementById("languageAndFontsCategory");
  if (!next || next.parentNode?.id != "paneDeck") {
    return;
  }
  const X = "http://www.w3.org/1999/xhtml";
  const card = doc.createElementNS(X, "div");
  card.id = "mcShortcuts";
  card.setAttribute("data-category", "paneGeneral");
  // wie Thunderbirds Karten: nur sichtbar, wenn „Allgemein“ gewählt ist
  card.hidden = next.hidden;
  const set = doc.createElementNS(X, "fieldset");
  const legend = doc.createElementNS(X, "legend");
  legend.textContent = tr("Keyboard Shortcuts");
  const line = doc.createElementNS(X, "div");
  line.className = "mc-shortcuts-line";
  const link = doc.createElementNS(X, "a");
  link.className = "text-link";
  link.href = shortcutsURL();
  link.textContent = tr("Show all keyboard shortcuts of Thunderbird");
  // loadURI braucht seit Thunderbird 140 einen Principal und tat ohne ihn nichts
  // (GitHub #56); wie „Danke sagen“ über Thunderbirds openLinkExternally
  link.addEventListener("click", event => {
    event.preventDefault();
    const main = Services.wm.getMostRecentWindow("mail:3pane");
    if (typeof main?.openLinkExternally == "function") {
      main.openLinkExternally(link.href);
    } else {
      Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService)
        .loadURI(Services.io.newURI(link.href), Services.scriptSecurityManager.getSystemPrincipal());
    }
  });
  line.append(link);
  set.append(legend, line);
  card.append(set);
  next.before(card);
  restorers?.push(() => card.remove());
}

// Befehle, die aus der Menüleiste gefallen sind, bekommen einen Platz in
// Thunderbirds Einstellungen (Knöpfe bzw. Schalter, die Thunderbirds
// Menüeintrag auslösen; Texte von Thunderbird, die Suche findet sie)
// Gibt zurück, wie viele markierte Mails geladen werden und wie viele schon
// offline lagen (für die Rückmeldung am Knopf: ist der Ordner wie in Thunderbird
// üblich ohnehin offline synchronisiert, gibt es nichts zu laden – ohne
// Rückmeldung sah das aus, als täte der Knopf nichts)
function downloadStarredForOffline(w) {
  const result = { queued: 0, already: 0, folder: "" };
  const folder = w.gFolder;
  if (!folder || folder.isServer) {
    return result;
  }
  result.folder = folder.prettyName || folder.name || "";
  let folders = [folder];
  if (folder.flags & Ci.nsMsgFolderFlags.Virtual) {
    try {
      const { VirtualFolderHelper } = ChromeUtils.importESModule("resource:///modules/VirtualFolderWrapper.sys.mjs");
      folders = VirtualFolderHelper.wrapVirtualFolder(folder).searchFolders;
    } catch (e) {
      log("download starred scope", e);
    }
  }
  for (const f of folders) {
    try {
      const starred = [...f.messages].filter(h => h.isFlagged);
      const hdrs = starred.filter(h => !(h.flags & Ci.nsMsgMessageFlags.Offline));
      result.already += starred.length - hdrs.length;
      if (hdrs.length) {
        f.downloadMessagesForOffline(hdrs, userAction(null));
        result.queued += hdrs.length;
      }
    } catch (e) {
      log("download starred", e);
    }
  }
  return result;
}

const PREF_TOOLS = [
  // [Karte, Bereich, vor/nach Thunderbird-Abschnitt, Überschrift, Einträge]
  ["mcPrefFiles", "paneGeneral", "languageAndFontsCategory", "Files and Display", [
    { button: "menu_openSavedFilesWnd" },
    // Zustand aus der Einstellung und Umschalten über sie: Thunderbird setzt
    // „checked“ dieser Einträge erst beim Öffnen ihres Menüs
    { toggle: "menu_fullZoomToggle", pref: "browser.zoom.full", def: true, invert: true },
    { toggle: "viewAttachmentsInlineMenuitem", pref: "mail.inline_attachments", def: true },
    // Dichte über ihre Einstellung: Thunderbirds Menüeinträge kennen ihren Wert
    // (mode, checked) erst, wenn das Menü Ansicht → Dichte einmal offen war –
    // über sie stellte jede Wahl „Compact“ ein und die Auswahl sprang zurück
    { choice: "menu_uiDensity", items: ["uiDensityCompact", "uiDensityNormal", "uiDensityTouch"], pref: "mail.uidensity", values: [0, 1, 2] },
  ]],
  ["mcPrefPrivacy", "panePrivacy", null, "History", [{ button: "sanitizeHistory" }]],
  // Filter heißen wie in Apple Mail Regeln: alle Regeln ansehen und anlegen
  ["mcPrefRules", "paneGeneral", null, "Rules", [{ button: "filtersCmd", pane: RULES_PANE }]],
  // „Get Starred Messages“ gilt in Thunderbird für den in der Mail gewählten
  // Ordner; der Befehl kennt nur die Mailansicht (pane3) – über Thunderbirds
  // Menüeintrag lief er im Einstellungen-Tab ins Leere (Knopf ohne Wirkung).
  // Auch der Befehl selbst warf, solange die Mailansicht keine Liste aufgebaut hat
  // (gDBView leer, z. B. Sammelordner): darum lädt downloadStarredForOffline die
  // markierten Mails des Ordners (bzw. der Ordner hinter einem virtuellen) selbst
  ["mcPrefOffline", "paneGeneral", null, "Offline", [
    { button: "menu_synchronizeOffline" },
    { button: "menu_downloadFlagged", pane3: "cmd_downloadFlagged" },
  ]],
  ["mcPrefCalendarView", "paneCalendar", null, "Calendar View", [
    // Arbeitstage und Drehen: Thunderbirds Befehle gelten nur bei offenem
    // Kalender (sonst ohne Wirkung) – darum direkt dessen Umschalter (call)
    { toggle: "calWorkdaysOnlyMenuitem", call: "toggleWorkdaysOnly" },
    { toggle: "calTasksInViewMenuitem" },
    { toggle: "calShowCompletedInViewMenuItem" },
    { toggle: "calViewRotated", call: "toggleOrientation" },
  ]],
];

// Einstellungen › Kalender: Thunderbirds Abschnitt „Multiweek View“ heißt
// „Month“ wie die Ansicht (hookMonthIsMultiweek); „vergangene Wochen“
// entfällt, der Monat beginnt immer mit der Woche des Ersten (Board
// 17.11.2026, Variante A)
function monthPrefs(doc, restorers) {
  const box = doc.getElementById("viewsMultiweekGroupbox");
  const legend = box?.querySelector(":scope > legend");
  const prev = doc.getElementById("previousWeeksBox");
  if (!legend || box.__mcMonth) {
    return;
  }
  box.__mcMonth = true;
  const l10n = legend.getAttribute("data-l10n-id");
  legend.removeAttribute("data-l10n-id");
  legend.textContent = tr("Month");
  const prevHidden = prev?.hidden;
  if (prev) {
    prev.hidden = true;
  }
  restorers?.push(() => {
    delete box.__mcMonth;
    if (l10n) {
      legend.setAttribute("data-l10n-id", l10n);
    }
    if (prev) {
      prev.hidden = !!prevHidden;
    }
  });
}

// Einstellungen › General: „Default Search Engine“ entfällt ohne Lücke (Board TD-k8). Die Karte
// wird für Thunderbirds Einstellungssuche ausgenommen (data-hidden-from-search) und über
// mc-gone ausgeblendet (spaces.css); die gewählte Suchmaschine (Services.search) bleibt
// unberührt, die Websuche im Kontextmenü nutzt sie weiter
function hideSearchEnginePref(doc, restorers) {
  const card = doc.getElementById("defaultWebSearch")?.closest("#paneDeck > div[data-category]");
  if (!card || card.hasAttribute("mc-gone")) {
    return;
  }
  card.setAttribute("mc-gone", "");
  card.setAttribute("data-hidden-from-search", "");
  restorers?.push(() => {
    card.removeAttribute("mc-gone");
    card.removeAttribute("data-hidden-from-search");
  });
}

// Hauptfenster, in dem die Einstellungsseite liegt (nicht das zuletzt benutzte: bei zwei
// Hauptfenstern wirkten die Karten sonst im falschen oder, nach dessen Schließen, in keinem
// Fenster); wird bei jedem Klick neu bestimmt, ersatzweise das zuletzt benutzte
function prefMailWin(doc) {
  let top = null;
  try {
    top = doc.defaultView?.browsingContext?.topChromeWindow;
  } catch {}
  if (top && !top.closed && top.document?.documentElement?.getAttribute("windowtype") == "mail:3pane") {
    return top;
  }
  return Services.wm.getMostRecentWindow("mail:3pane");
}

// Zugriffe auf das Hauptfenster der Einstellungsseite: ohne Hauptfenster (alle zu) tun sie nichts, statt zu werfen
function prefMailItem(doc, id) {
  return prefMailWin(doc)?.document?.getElementById(id) || null;
}

function prefMailRun(doc, name) {
  const mw = prefMailWin(doc);
  if (typeof mw?.[name] != "function") {
    return false;
  }
  mw[name]();
  return true;
}

function prefMailLater(doc, fn, ms) {
  doc.defaultView?.setTimeout(fn, ms);
}

function addPrefTools(doc, restorers) {
  const mailWin = prefMailWin(doc);
  const deck = doc.getElementById("paneDeck");
  if (!mailWin || !deck) {
    return;
  }
  monthPrefs(doc, restorers);
  hideSearchEnginePref(doc, restorers);
  // Thunderbird legt manche Bereiche erst beim ersten Öffnen an – dann nachziehen
  if (!deck.__mcPrefTools) {
    deck.__mcPrefTools = true;
    const mo = new doc.defaultView.MutationObserver(() => addPrefTools(doc, restorers));
    mo.observe(deck, { childList: true });
    restorers?.push(() => {
      mo.disconnect();
      delete deck.__mcPrefTools;
    });
  }
  const X = "http://www.w3.org/1999/xhtml";
  const item = id => prefMailItem(doc, id);
  const label = id => (item(id)?.getAttribute("label") || "").replace(/…$/, "") + (item(id)?.getAttribute("label")?.endsWith("…") ? "…" : "");
  for (const [id, pane, before, legendText, rows] of PREF_TOOLS) {
    if (doc.getElementById(id)) {
      continue;
    }
    const cards = [...deck.children].filter(c => c.getAttribute("data-category") == pane && !c.id.startsWith("mc"));
    if (!cards.length || rows.every(r => !item(r.button || r.toggle || r.choice))) {
      continue;
    }
    const card = doc.createElementNS(X, "div");
    card.id = id;
    card.setAttribute("data-category", pane);
    card.hidden = cards[0].hidden;
    const set = doc.createElementNS(X, "fieldset");
    const legend = doc.createElementNS(X, "legend");
    legend.textContent = tr(legendText);
    set.append(legend);
    for (const row of rows) {
      const src = item(row.button || row.toggle || row.choice);
      if (!src) {
        continue;
      }
      const line = doc.createElementNS(X, "div");
      line.className = "mc-pref-tool";
      if (row.choice) {
        // Auswahl aus Thunderbirds Optionsfeldern (z. B. Dichte)
        const lab = doc.createElementNS(X, "label");
        const select = doc.createElementNS(X, "select");
        for (const id of row.items) {
          const opt = doc.createElementNS(X, "option");
          opt.value = id;
          opt.textContent = label(id);
          select.append(opt);
        }
        const sync = () => (select.value = row.pref
          ? row.items[row.values.indexOf(Services.prefs.getIntPref(row.pref, row.values[1]))] || row.items[1]
          : row.items.find(id => item(id)?.getAttribute("checked") == "true") || row.items[1]);
        sync();
        select.addEventListener("change", () => (row.pref
          ? Services.prefs.setIntPref(row.pref, row.values[row.items.indexOf(select.value)])
          : item(select.value)?.doCommand()));
        card.addEventListener("focusin", sync);
        lab.append(label(row.choice), " ", select);
        line.append(lab);
      } else if (row.button && row.pane3) {
        // Befehl der Mailansicht: dort ausführen; grau, solange Thunderbird ihn
        // nicht anbietet (kein Ordner gewählt, offline) – wie im Menü
        const b = doc.createElementNS(X, "button");
        b.textContent = label(row.button);
        const pane = () => prefMailWin(doc)?.gTabmail?.tabInfo.find(t => t.mode?.name == "mail3PaneTab")?.chromeBrowser?.contentWindow;
        const ctl = () => pane()?.commandController;
        const able = () => {
          try {
            return !!ctl()?.isCommandEnabled(row.pane3);
          } catch {
            return false;
          }
        };
        // Rückmeldung neben dem Knopf (geladen, schon offline, keine markierten Mails)
        const note = doc.createElementNS(X, "span");
        note.className = "mc-pref-tool-note";
        note.setAttribute("role", "status");
        const sync = () => (b.disabled = !able());
        sync();
        b.addEventListener("click", () => {
          if (!able()) {
            return;
          }
          const r = downloadStarredForOffline(pane());
          note.textContent = r.queued
            ? trn("Downloading {n} starred message from {folder}.", "Downloading {n} starred messages from {folder}.", r.queued, { folder: r.folder })
            : r.already
              ? tr("All starred messages in {folder} are already available offline.", { folder: r.folder })
              : tr("No starred messages in {folder}.", { folder: r.folder });
        });
        card.addEventListener("focusin", sync);
        card.addEventListener("mouseover", sync);
        line.append(b, note);
      } else if (row.button) {
        const b = doc.createElementNS(X, "button");
        b.textContent = label(row.button);
        b.addEventListener("click", () => (row.pane ? doc.defaultView.gotoPref(row.pane) : item(row.button)?.doCommand()));
        line.append(b);
      } else {
        const lab = doc.createElementNS(X, "label");
        const box = doc.createElementNS(X, "input");
        box.type = "checkbox";
        // Thunderbird setzt „checked“ meist als leeres Attribut (toggleAttribute),
        // bei Einträgen mit command= am Befehl
        const checked = el => {
          const src = (el?.getAttribute("command") && prefMailItem(doc, el.getAttribute("command"))) || el;
          return !!src?.hasAttribute("checked") && src.getAttribute("checked") != "false";
        };
        const sync = () => (box.checked = row.pref
          ? Services.prefs.getBoolPref(row.pref, row.def) != !!row.invert
          : checked(item(row.toggle)));
        sync();
        box.addEventListener("change", () => {
          if (row.pref) {
            // über die Einstellung: Thunderbirds Befehl (Zoom) ist im
            // Einstellungs-Tab je nach Version gesperrt und bliebe ohne Wirkung
            Services.prefs.setBoolPref(row.pref, box.checked != !!row.invert);
          } else if (row.call && typeof prefMailWin(doc)?.[row.call] == "function") {
            try {
              prefMailRun(doc, row.call);
            } catch (e) {
              // umgeschaltet ist schon; nur das Neuzeichnen der (noch nie gezeigten) Kalenderansicht scheitert
              log("pref tool", row.call, String(e).slice(0, 120));
            }
          } else {
            item(row.toggle)?.doCommand();
          }
          prefMailLater(doc, sync, 50);
        });
        card.addEventListener("focusin", sync);
        lab.append(box, " ", label(row.toggle));
        line.append(lab);
      }
      set.append(line);
    }
    card.append(set);
    const anchor = before && doc.getElementById(before);
    // „Advanced settings“ (about:config) bleibt die letzte Karte unter Allgemein
    const advanced = doc.getElementById("configEditor")?.closest("#paneDeck > div");
    if (anchor && anchor.parentNode == deck) {
      anchor.before(card);
    } else if (advanced && advanced.parentNode == deck && cards.includes(advanced)) {
      advanced.before(card);
    } else {
      cards.at(-1).after(card);
    }
    restorers?.push(() => card.remove());
  }
  mapsPrefs(doc, restorers);
}

// Einstellungen › Kalender: eigene kleine Gruppe „Maps“ unter „Calendar View“
// mit der Auswahl, wo Adressen von Terminen öffnen (designer 1.12.2026, Board
// GwfbQ); Aussehen wie die übrigen Auswahlmenüs der Gruppen (mc-pref-tool)
function mapsPrefs(doc, restorers) {
  const deck = doc.getElementById("paneDeck");
  if (!deck || doc.getElementById("mcPrefMaps")) {
    return;
  }
  const cards = [...deck.children].filter(c => c.getAttribute("data-category") == "paneCalendar" && !c.id.startsWith("mc"));
  if (!cards.length) {
    return;
  }
  const X = "http://www.w3.org/1999/xhtml";
  const os = Services.appinfo.OS;
  const card = doc.createElementNS(X, "div");
  card.id = "mcPrefMaps";
  card.setAttribute("data-category", "paneCalendar");
  card.hidden = cards[0].hidden;
  const set = doc.createElementNS(X, "fieldset");
  const legend = doc.createElementNS(X, "legend");
  legend.textContent = tr("Maps");
  const line = doc.createElementNS(X, "div");
  line.className = "mc-pref-tool";
  const lab = doc.createElementNS(X, "label");
  const select = doc.createElementNS(X, "select");
  select.id = "mcMapsService";
  for (const id of mapsServices(os)) {
    const opt = doc.createElementNS(X, "option");
    opt.value = id;
    opt.textContent = tr(MAPS_NAMES[id]);
    select.append(opt);
  }
  const sync = () => (select.value = mapsService(os));
  sync();
  select.addEventListener("change", () => Services.prefs.setCharPref(MAPS_PREF, select.value));
  card.addEventListener("focusin", sync);
  lab.append(tr("Open addresses in"), " ", select);
  line.append(lab);
  set.append(legend, line);
  card.append(set);
  const view = doc.getElementById("mcPrefCalendarView");
  (view?.parentNode == deck ? view : cards.at(-1)).after(card);
  restorers?.push(() => card.remove());
}

// Optionen der halo.spaces-Seite (dieselbe Liste wie options.js), übersetzt
function haloSections() {
  try {
    const scope = {};
    Services.scriptloader.loadSubScript("resource://mailcards/options/sections.js", scope);
    return scope.SECTIONS(english => tr(english), IS_MAC);
  } catch (e) {
    log("halo sections error", String(e).slice(0, 120));
    return [];
  }
}

function loadOptionsPane(cw, box) {
  const doc = cw.document;
  if (box.firstChild) {
    return;
  }
  const { ExtensionParent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
  const { E10SUtils } = ChromeUtils.importESModule("resource://gre/modules/E10SUtils.sys.mjs");
  // ?in=prefs: Seite gestaltet sich wie die übrigen Kategorien der Einstellungen;
  // #s-<key>: aus der Suche gewählte Option zeigen
  // (das Sprungziel wird erst beim Laden gelesen: „Show“ kann zwischen Anlegen und Laden kommen)
  const url = extensionBaseURL + "options/options.html?in=prefs";
  const browserEl = doc.createXULElement("browser");
  browserEl.className = "mc-embed-frame";
  for (const [k, v] of [["type", "content"], ["disableglobalhistory", "true"], ["messagemanagergroup", "webext-browsers"],
    ["transparent", "true"], ["forcemessagemanager", "true"]]) {
    browserEl.setAttribute(k, v);
  }
  const policy = ExtensionParent.WebExtensionPolicy.getByID("mail-cards@sebastian.local");
  if (policy) {
    browserEl.setAttribute("initialBrowsingContextGroupId", policy.browsingContextGroupId);
  }
  const remoteType = ChromeUtils.predictRemoteTypeForURI(url, { window: cw, preferredRemoteType: E10SUtils.EXTENSION_REMOTE_TYPE });
  const remote = remoteType !== E10SUtils.NOT_REMOTE;
  if (remote) {
    browserEl.setAttribute("remote", "true");
    browserEl.setAttribute("remoteType", remoteType);
  }
  const ready = new Promise(resolve => browserEl.addEventListener(remote ? "XULFrameLoaderCreated" : "load", resolve, { once: true, capture: !remote }));
  box.append(browserEl);
  browserEl.clientTop; // Bindungen sofort anwenden
  ready.then(() => {
    const mm = browserEl.messageManager;
    if (!mm) {
      return; // inzwischen entfernt
    }
    ExtensionParent.apiManager.emit("extension-browser-inserted", browserEl);
    mm.loadFrameScript("chrome://extensions/content/ext-browser-content.js", false, true);
    mm.sendAsyncMessage("Extension:InitBrowser", { fixedWidth: false, isInline: true });
    box.__mcHash = box.__mcFocus ? `s-${box.__mcFocus}` : "";
    box.__mcLoadStarted = true;
    browserEl.fixupAndLoadURIString(url + (box.__mcHash ? `#${box.__mcHash}` : ""),
      { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
  }).catch(e => log("halo pane error", e));
}

// Schrift auf der Kontofarbe: weiß auf dunklen, dunkel auf hellen Farben
function textOnColor(color) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(color).trim());
  if (!m) {
    return "#fff";
  }
  const lin = c => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const n = parseInt(m[1], 16);
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.45 ? "rgba(0, 0, 0, 0.85)" : "#fff";
}

// Absender dieser Domains bekommen Initialen statt eines Firmenlogos.
const FREEMAIL = new Set([
  "gmail.com", "googlemail.com", "icloud.com", "me.com", "mac.com",
  "outlook.com", "outlook.de", "outlook.at", "hotmail.com", "hotmail.de",
  "live.com", "live.at", "msn.com", "yahoo.com", "yahoo.de", "ymail.com",
  "gmx.at", "gmx.de", "gmx.net", "gmx.ch", "web.de", "aon.at", "chello.at",
  "a1.net", "kabsi.at", "t-online.de", "freenet.de", "mail.com",
  "proton.me", "protonmail.com", "pm.me", "posteo.de", "mailbox.org",
  "aol.com", "zoho.com", "fastmail.com", "hey.com",
]);

// Zweistufige Endungen, bei denen die „Firmendomain“ drei Teile hat.
const SECOND_LEVEL = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "co.at", "or.at", "ac.at", "gv.at",
  "com.au", "net.au", "org.au", "co.nz", "co.jp", "ne.jp", "com.br",
  "com.tr", "co.za", "com.mx", "com.cn", "com.hk", "co.in", "co.il",
]);

const CSS = `
/* weitere Kopie derselben Mail (isDuplicateRow) */
#threadTree tr[is="thread-card"][data-mc-dup] {
  display: none !important;
}
/* Absenderbild so hoch wie der Textblock daneben (Absender, Betreff, Vorschau)
   und genau senkrecht mittig in der Karte; wächst mit der Schriftgröße mit. Bild zu
   Text bleibt 10 px. Die Zeichen links (Punkt, Pfeile) stehen auf der Bildmitte
   (--mc-status-top in userChrome.css). */
#threadTree {
  --mc-avatar-size: calc(44px * var(--mt-font-scale, 1));
}
#threadTree tr[is="thread-card"] .card-container {
  grid-template-columns: 16px calc(var(--mc-avatar-size) + 10px) minmax(0, 1fr) !important;
  /* Inhalt senkrecht mittig: Thunderbird stapelt ihn sonst oben, und der
     Rest der festen Zeilenhöhe landet unten (bei kompakter Dichte deutlich) */
  align-content: center !important;
}
/* Gruppenköpfe („Heute“, „Gestern“ … bei „Gruppiert nach Sortierung“): nur
   eine Spalte wie bei Thunderbird – sonst landet der Text in der 46-px-Spalte
   des Absenderbilds und wird abgeschnitten („Yesterd“). Unten an der Zeile,
   direkt über der ersten Mail der Gruppe, wie ein Abschnittstitel. */
#threadTree tr[is="thread-card"]:is(.dummy, [data-properties~="dummy"]) .card-container {
  grid-template-columns: minmax(0, 1fr) !important;
  align-content: end !important;
}
/* ohne Thunderbirds Innenabstand (nur bei normaler Dichte): das Mitteln
   übernimmt align-content, und das Bild sitzt bei jeder Dichte gleich zum Absender */
#threadTree tr[is="thread-card"] .card-container > .thread-card-column:not(.read-status-column, :has(> .read-status)) {
  align-self: start !important;
  padding-block: 0 !important;
}
/* optisch gleiche Abstände oben/unten wie bei Apple: oben zählt das Auge ab
   der Oberkante der Großbuchstaben, unten bis zur Grundlinie der Vorschau –
   der Text sitzt daher 1 px höher als rechnerisch mittig. Das Absenderbild
   nicht: ein Kreis wirkt nur genau mittig mittig (sein Schatten unten
   verschwindet auf der Auswahl, 1 px höher wirkt dort zu hoch) */
#threadTree tr[is="thread-card"] .card-container > .thread-card-column {
  position: relative;
  top: -1px;
}
#threadTree tr[is="thread-card"] .mc-avatar {
  /* Bezug für die Auflage ::after */
  position: relative;
  width: var(--mc-avatar-size);
  height: var(--mc-avatar-size);
  align-self: center;
  border-radius: 50%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  /* wie Apple Mail: Verlauf Blaugrau → Lavendel, Initialen ~54 % des Kreises */
  background: linear-gradient(180deg, #B4CAE4, #8A97C5);
  color: #fff;
  font: 600 calc(var(--mc-avatar-size) * 19 / 36) -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
  letter-spacing: 0;
  user-select: none;
  pointer-events: none;
}
#threadTree tr[is="thread-card"] .mc-avatar.mc-has-img {
  background: #fff;
  box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.12);
}
/* Absenderkreis wie die aktive Kachel (Variante C, Maintainer 1.12.2026:
   „ja deine variante c ist gut“): Körper, Auflage (::after, damit sie auch
   über Foto und Logo liegt) und Schatten aus den Token --mt-av-* von
   theme.css; der Schatten richtet sich nach dem Untergrund, auf der blauen
   Auswahl in hell und dunkel gleich (--mt-av-shadow-sel) */
#threadTree tr[is="thread-card"] .mc-avatar:not(.mc-has-img) {
  background: var(--mt-av-fill);
}
#threadTree tr[is="thread-card"] .mc-avatar,
#threadTree tr[is="thread-card"] .mc-avatar.mc-has-img {
  box-shadow: var(--mt-av-shadow);
}
#threadTree:focus-within tr[is="thread-card"]:is(.selected, [aria-selected="true"]) .mc-avatar {
  box-shadow: var(--mt-av-shadow-sel);
}
#threadTree tr[is="thread-card"] .mc-avatar::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: 50%;
  pointer-events: none;
  box-shadow: var(--mt-av-rim);
}
#threadTree tr[is="thread-card"] .mc-avatar.mc-has-img::after {
  box-shadow: var(--mt-av-rim-img);
}
#threadTree tr[is="thread-card"] .mc-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
#threadTree tr[is="thread-card"] .mc-avatar.mc-small img {
  width: 62%;
  height: 62%;
  object-fit: contain;
}
/* Suchtreffer gelb hinterlegt wie in Apple Mail (markHits): deckende Fläche,
   eckig, über die volle Zeilenhöhe (die Fläche eines Inline-Elements deckt nur
   die Schrifthöhe, etwa 1.2em; padding-block füllt bis zur Zeilenhöhe, ohne die
   Zeile zu verschieben), 1 px seitlich, jedes Wort einzeln (markRanges); gleiche
   Werte in den Aufgaben-Karten (spaces.css) */
#threadTree tr[is="thread-card"] mark.mc-hit {
  --mt-hit: #F4F0C1;
  background: var(--mt-hit);
  color: inherit;
  border-radius: 0;
  padding: max(0px, (1lh - 1.2em) / 2) 1px;
  margin: 0 -1px;
}
@media (prefers-color-scheme: dark) {
  #threadTree tr[is="thread-card"] mark.mc-hit {
    --mt-hit: #686748;
  }
}
#threadTree tr[is="thread-card"].selected mark.mc-hit {
  --mt-hit: rgba(255, 255, 255, 0.3);
}
#threadTree tr[is="thread-card"] .mc-preview {
  font-size: calc(12px * var(--mt-font-scale, 1));
  font-weight: 400 !important;
  line-height: calc(16px * var(--mt-font-scale, 1));
  margin-top: 1px;
  /* 3 px wie der Innenabstand des Absenders: bündig mit Absender und Betreff */
  padding-inline-start: 3px;
  color: color-mix(in srgb, currentColor 58%, transparent);
  white-space: normal;
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  word-break: break-word;
}
/* Ordnerliste wie Apple Mail (Attribute setzt decorateFolders) */
#folderTree li[data-mc-hide] {
  display: none !important;
}
#folderTree li[data-mc-flatten],
#folderTree li[data-mc-flatten] > ul {
  display: contents !important;
}
#folderTree li[data-mc-flatten] > .container {
  display: none !important;
}
#folderTree li[data-mode="all"] li[data-server-type] > ul {
  display: flex !important;
  flex-direction: column !important;
}
#folderTree > li[data-mode="all"] > .mode-container {
  display: none !important;
}
/* „On My Mac“ (lokale Ordner) wie bei Apple vor den Konten – bis die
   Konten einmal per Ziehen umsortiert wurden, dann gilt deren Reihenfolge */
#folderTree > li[data-mode="all"] > ul {
  display: flex !important;
  flex-direction: column !important;
}
#folderTree:not([mc-accounts-ordered]) > li[data-mode="all"] > ul > li[data-server-type="none"] {
  order: -1 !important;
}
/* Konto per Ziehen umsortieren: Einfügemarke als Linie in der Akzentfarbe */
#folderTree > li[data-mode="all"] > ul > li[mc-drop] {
  position: relative;
}
#folderTree > li[data-mode="all"] > ul > li[mc-drop]::after {
  content: "";
  position: absolute;
  inset-inline: 8px;
  height: 2px;
  border-radius: 1px;
  background: AccentColor;
  pointer-events: none;
}
/* ganz innerhalb des Abschnitts: unter dem letzten Konto endet die Liste,
   ein halb herausragender Strich wäre dort nur 1 px dick */
#folderTree > li[data-mode="all"] > ul > li[mc-drop="before"]::after { top: 0; }
#folderTree > li[data-mode="all"] > ul > li[mc-drop="after"]::after { bottom: 0; }
#folderTree > li[data-mode="all"] > ul > li[data-server-type="none"] > .container .twisty {
  visibility: hidden !important;
}
/* „On My Mac“ ist wie bei Apple nur eine Überschrift (nicht anklickbar) */
#folderTree > li[data-mode="all"] > ul > li[data-server-type="none"] > .container {
  pointer-events: none !important;
  background: transparent !important;
}
#folderTree > li[data-mode] {
  border: none !important;
}
/* Gruppenköpfe ohne Absenderbild und Vorschau (auch ohne deren Platz) */
#threadTree tr[is="thread-card"]:is(.dummy, [data-properties~="dummy"]) :is(.mc-avatar, .mc-preview) {
  display: none !important;
}
`;

// Grundlagen in api/grundlagen.js: Protokoll (log), Hilfsfunktionen, Suche,
// Logo-Cache, MacPhotos, Absenderbilder (AvatarResolver), Design aus der
// Erweiterung (EarlyTheme, ThemeSheet) – hier geladen, damit die Reihenfolge bleibt
loadPart("grundlagen.js");

// ---------------------------------------------------------------------------
// Kalender: Offline-Unterstützung standardmäßig an
// ---------------------------------------------------------------------------

// Online-Kalender (CalDAV, abonnierte ICS) ohne lokale Kopie lädt Thunderbird
// bei jedem Start komplett vom Server – bis dahin bleibt die Ansicht leer.
// Mit Offline-Unterstützung erscheinen die Termine sofort aus der lokalen
// Kopie, Änderungen kommen im Hintergrund nach. Eingeschaltet wird nur, wo
// die Einstellung nie angefasst wurde. Nur auf Wunsch
// (extensions.mailcards.calendarOffline = true): Thunderbird legt den
// Kalender dafür neu an (neue Kennung) – das stört Kalender, die andere
// Add-ons verwalten (TbSync, Provider), und lädt alles neu herunter.
const CALENDAR_OFFLINE_PREF = "extensions.mailcards.calendarOffline";
function enableCalendarOffline() {
  if (!Services.prefs.getBoolPref(CALENDAR_OFFLINE_PREF, false)) {
    return 0;
  }
  let changed = 0;
  try {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    for (const calendar of cal.manager.getCalendars()) {
      if (!["caldav", "ics"].includes(calendar.type) || !/^https?:/.test(calendar.uri?.spec || "")) {
        continue;
      }
      if (calendar.getProperty("cache.supported") === false || calendar.getProperty("cache.always")) {
        continue;
      }
      if (Services.prefs.prefHasUserValue(`calendar.registry.${calendar.id}.cache.enabled`)) {
        continue; // bewusst gesetzt – so lassen
      }
      calendar.setProperty("cache.enabled", true);
      changed++;
    }
  } catch (e) {
    log("calendar offline error", String(e).slice(0, 160));
  }
  if (changed) {
    log("calendar offline enabled", { changed });
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Einbindung in die Kartenansicht
// ---------------------------------------------------------------------------

class CardEnhancer {
  constructor(options) {
    // Zeilenzahl der Vorschau: Einstellung extensions.mailcards.previewLines
    // (Standard 1 wie in Apple Mail, 0 = keine Vorschau).
    const lines = Services.prefs.getIntPref(PREVIEW_PREF, options.previewLines ?? 1);
    this.previewLines = Math.max(0, Math.min(4, lines));
    migrateContactPhotos();
    this.contactPhotos = Services.prefs.getBoolPref(CONTACT_PHOTOS_PREF, true);
    this.windows = new Set();
    this.headerDocs = new Set(); // Dokumente mit eigenem Bild im Mailkopf (hookHeaderAvatar)
    this.searchPausers = new Set(); // je Mailansicht: laufende Suche beim Scrollen anhalten (hookSearchPause)
    this.restorers = [];
    this.winRestorers = new WeakMap();
    this.requested = new RequestMemo();
    this.pendingPreview = new Map();
    this.previewTimer = null;
    this.fullQueue = [];
    this.fullActive = 0;
    this.stats = { quick: 0, full: { ok: 0, empty: 0, nomime: 0, error: 0 } };
    this.statsLogged = false;
    this.avatars = new AvatarResolver(() => this.anyWindow());
    this.mainWindows = new Set();
  }

  // Gmail: dieselbe Mail liegt als Label in mehreren Ordnern (Posteingang,
  // Wichtig, Alle Nachrichten …). Thunderbird gleicht den Gelesen-Status der
  // anderen Ordner erst ab, wenn man sie öffnet – bis dahin zeigt z. B.
  // „Wichtig“ eine Zahl, obwohl alles gelesen ist. Darum die Kopien sofort
  // mitziehen (auf dem Server ist es ohnehin dieselbe Nachricht).
  syncGmailLabels() {
    const READ = Ci.nsMsgMessageFlags.Read;
    let busy = false;
    let stopped = false;
    // Der Abgleich sucht die Mail in jedem Gmail-Ordner (Datenbank öffnen,
    // Suche nach der Message-ID) – nie direkt im Melden der Änderung: das
    // geschieht beim Anzeigen einer Mail (gelesen) und beim Abruf vom Server
    // je Mail, und hielt so das Anzeigen auf (GitHub #38). Darum gesammelt im
    // Leerlauf, je Runde höchstens 20 Mails
    const queue = new Map(); // "Server Message-ID" → { folder, server, messageId, read }
    let scheduled = false;
    const schedule = () => {
      if (!scheduled && !stopped && queue.size) {
        scheduled = true;
        Services.tm.idleDispatchToMainThread(run, 2000);
      }
    };
    const syncOne = ({ folder, server, messageId, read }) => {
      for (const other of server.rootFolder.descendants) {
        if (other == folder || other.getFlag(Ci.nsMsgFolderFlags.Virtual)) {
          continue;
        }
        // nur Ordner, deren Zahl sich ändern kann – andere Datenbanken nicht öffnen
        const unread = other.getNumUnread(false);
        if (read ? unread <= 0 : other.getTotalMessages(false) - unread <= 0) {
          continue;
        }
        const copy = other.msgDatabase?.getMsgHdrForMessageID(messageId);
        if (copy && copy.isRead != read) {
          other.markMessagesRead([copy], read);
        }
      }
    };
    const run = () => {
      scheduled = false;
      if (stopped) {
        return;
      }
      let n = 0;
      for (const [key, item] of queue) {
        if (n++ >= 20) {
          break;
        }
        queue.delete(key);
        busy = true; // die eigenen Änderungen lösen den Listener erneut aus
        try {
          syncOne(item);
        } catch (e) {
          log("gmail label sync error", String(e).slice(0, 160));
        } finally {
          busy = false;
        }
      }
      schedule();
    };
    const listener = {
      onFolderPropertyFlagChanged(hdr, property, oldFlag, newFlag) {
        if (busy || property != "Status" || !((oldFlag ^ newFlag) & READ)) {
          return;
        }
        try {
          const folder = hdr.folder;
          const server = folder?.server;
          const messageId = hdr.messageId;
          if (server?.type != "imap" || !server.QueryInterface(Ci.nsIImapIncomingServer).isGMailServer || !messageId) {
            return;
          }
          // (spätere Änderung derselben Mail ersetzt die frühere)
          const key = `${server.key} ${messageId}`;
          queue.delete(key);
          queue.set(key, { folder, server, messageId, read: !!(newFlag & READ) });
          schedule();
        } catch (e) {
          log("gmail label sync error", String(e).slice(0, 160));
        }
      },
    };
    MailServices.mailSession.AddFolderListener(listener, Ci.nsIFolderListener.propertyFlagChanged);

    // Am Handy oder im Web Gelesenes erfährt Thunderbird außerhalb des
    // Posteingangs erst beim Öffnen des Ordners. Darum Gmail-Ordner, die noch
    // Ungelesenes zeigen, alle 5 Minuten abgleichen (nur diese, wenige Ordner)
    const F = Ci.nsMsgFolderFlags;
    const refresh = () => {
      if (Services.io.offline) {
        return;
      }
      for (const server of MailServices.accounts.allServers) {
        try {
          if (server.type != "imap" || !server.QueryInterface(Ci.nsIImapIncomingServer).isGMailServer) {
            continue;
          }
          for (const f of server.rootFolder.descendants) {
            if (f.getFlag(F.Inbox | F.Virtual | F.Trash | F.Junk | F.ImapNoselect) || f.getNumUnread(false) <= 0) {
              continue;
            }
            f.updateFolder(null);
          }
        } catch (e) {
          log("gmail refresh error", String(e).slice(0, 160));
        }
      }
    };
    const first = setTimeout(refresh, 60 * 1000);
    const every = setInterval(refresh, 5 * 60 * 1000);
    this.restorers.push(() => {
      MailServices.mailSession.RemoveFolderListener(listener);
      stopped = true;
      queue.clear();
      clearTimeout(first);
      clearInterval(every);
    });
  }

  // Erstinstallation: Theme auf „System – automatisch“, außer eins der drei
  // eingebauten (System, Hell, Dunkel) ist schon aktiv. Liefert, ob umgestellt wurde
  async applyThemeOnce() {
    try {
      const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
      const active = (await AddonManager.getAddonsByTypes(["theme"])).find(a => a.isActive)?.id;
      if (Object.values(APPEARANCE_THEMES).includes(active)) {
        return false;
      }
      const auto = await AddonManager.getAddonByID(APPEARANCE_THEMES.auto);
      await auto?.enable();
      log("theme: Erstinstallation – auf System umgestellt", active);
      return !!auto;
    } catch (e) {
      log("theme switch error", e);
      return false;
    }
  }

  // Start in zwei Hälften: ein Fehler in den Grundlagen (Einstellungen,
  // Beobachter, Dokument-Stilblätter) darf das Einhängen der Fenster nicht
  // verhindern – sonst bliebe halo.spaces bis zum Neustart ganz aus
  start() {
    runSteps([
      ["basics", () => this.startBasics()],
      ["windows", () => this.startWindows()],
    ], "start");
  }

  startBasics() {
    // Erstinstallation oder Update? Bestandsnutzer haben schon Einmal-Prefs einer
    // früheren Fassung (Suche, Toolbar, Kartenzeilen) – vor allem anderen prüfen, der Start setzt sie gleich
    const WELCOME_PREF = "extensions.mailcards.welcomeShown";
    const existing = ["searchApplied", "toolbarApplied", "rowcountApplied"]
      .some(name => Services.prefs.getBoolPref(`extensions.mailcards.${name}`, false));
    const firstInstall = !existing && !Services.prefs.getBoolPref(WELCOME_PREF, false);
    this.firstInstall = firstInstall;
    if (existing && !Services.prefs.getBoolPref(WELCOME_PREF, false)) {
      // Bestandsnutzer nach einem Update nicht begrüßen (und keine Plattform-Notiz mehr)
      Services.prefs.setBoolPref(WELCOME_PREF, true);
    }
    // Erstinstallation: Erscheinungsbild „System – automatisch“, damit das Design
    // hell/dunkel mit dem System wechselt (Thunderbirds Hell/Dunkel und fremde
    // Themes malen eigene Farben darüber). Eine bewusste Wahl unter den drei
    // eingebauten (System, Hell, Dunkel) bleibt erhalten
    const themeSwitched = firstInstall ? this.applyThemeOnce() : Promise.resolve(false);
    // „Danke sagen“: Nutzungstag zählen, stündlich erneut (über Mitternacht
    // hinaus laufendes Thunderbird); Änderungen an den Prefs zeigen Menü,
    // Info-Fenster und Einstellungen gleich an
    Thanks.countDay();
    const thanksTimer = setInterval(() => Thanks.countDay(), 60 * 60 * 1000);
    const thanksObs = { observe: () => Thanks.listeners.forEach(fn => fn()) };
    Services.prefs.addObserver(THANKS_BRANCH, thanksObs);
    this.restorers.push(() => {
      clearInterval(thanksTimer);
      Services.prefs.removeObserver(THANKS_BRANCH, thanksObs);
    });
    // Start ohne Aufblitzen: Datei im Profil passend zur Einstellung (nach Updates neu)
    EarlyTheme.sync();
    const earlyObs = { observe: () => EarlyTheme.sync() };
    Services.prefs.addObserver(EARLY_THEME_PREF, earlyObs);
    this.restorers.push(() => Services.prefs.removeObserver(EARLY_THEME_PREF, earlyObs));
    // Vorschauzeilen (Ansicht → Vorschauzeilen) gelten sofort, ohne Neustart
    const previewObs = { observe: () => this.applyPreviewLines() };
    Services.prefs.addObserver(PREVIEW_PREF, previewObs);
    this.restorers.push(() => Services.prefs.removeObserver(PREVIEW_PREF, previewObs));
    // Kontaktbilder ein/aus (Einstellungen) ebenso
    const photosObs = { observe: () => this.applyContactPhotos() };
    Services.prefs.addObserver(CONTACT_PHOTOS_PREF, photosObs);
    this.restorers.push(() => Services.prefs.removeObserver(CONTACT_PHOTOS_PREF, photosObs));
    // Mailliste nur als Karten, vertikal – beim Start bestehende Profile umstellen
    runSteps([
      ["holdUserPrefs", () => holdUserPrefs(firstInstall)],
      ["syncListView", syncListView],
      ["syncTitlebar", syncTitlebar],
    ], "start");
    const titleObs = { observe: () => Services.tm.dispatchToMainThread(syncTitlebar) };
    Services.prefs.addObserver(TITLEBAR_PREF, titleObs);
    this.restorers.push(() => Services.prefs.removeObserver(TITLEBAR_PREF, titleObs));
    // (nach der laufenden Meldung umstellen: Thunderbird baut die Liste erst
    // fertig um – zurück mitten im eigenen Umbau ließ die Karten verschoben stehen)
    const viewObs = { observe: () => Services.tm.dispatchToMainThread(syncListView) };
    Services.prefs.addObserver(LISTVIEW_PREF, viewObs);
    Services.prefs.addObserver(PANE_PREF, viewObs);
    this.restorers.push(() => {
      Services.prefs.removeObserver(LISTVIEW_PREF, viewObs);
      Services.prefs.removeObserver(PANE_PREF, viewObs);
    });
    // Kalender-Vorgaben fest (Termin 60 Minuten, Aufgaben ohne Datum, …)
    runSteps([["syncCalendarDefaults", syncCalendarDefaults]], "start");
    const calObs = { observe: () => syncCalendarDefaults() };
    for (const name of Object.keys(CAL_FIXED_PREFS)) Services.prefs.addObserver(name, calObs);
    this.restorers.push(() => {
      for (const name of Object.keys(CAL_FIXED_PREFS)) Services.prefs.removeObserver(name, calObs);
    });
    // Wie Apple Mail: Absender, Betreff mit Büroklammer und Stern daneben,
    // darunter die Vorschau. Thunderbirds dreizeilige Karte setzte die Symbole
    // in eine eigene Zeile – immer zwei Zeilen; die Auswahl in Thunderbirds
    // Einstellungen ist ausgeblendet (dafür gibt es die Vorschauzeilen)
    const ROWS_PREF = "mail.threadpane.cardsview.rowcount";
    const twoRows = () => {
      if (Services.prefs.getIntPref(ROWS_PREF, 3) != 2) {
        Services.prefs.setIntPref(ROWS_PREF, 2);
        Services.prefs.setBoolPref("extensions.mailcards.rowcountApplied", true);
      }
    };
    runSteps([["twoRows", twoRows]], "start");
    // gegen eine Wahl in Thunderbirds Einstellungen – nicht beim Deinstallieren:
    // dort räumt halo.spaces den Wert selbst weg und gleich danach seine eigenen
    // Einstellungen (dann fehlt rowcountApplied, es bleibt beim Standard)
    const rowsObs = { observe: () => setTimeout(() => {
      if (Services.prefs.getBoolPref("extensions.mailcards.rowcountApplied", false)) {
        twoRows();
      }
    }, 0) };
    Services.prefs.addObserver(ROWS_PREF, rowsObs);
    this.restorers.push(() => Services.prefs.removeObserver(ROWS_PREF, rowsObs));
    runSteps([
      ["applyToolbarOnce", () => this.applyToolbarOnce()],
      ["removedPrefs", () => {
        Services.prefs.clearUserPref(QUICK_REPLY_PREF); // (Schnellantwort entfernt)
        // entfernte Optionen (17.11.2026): alte Werte nicht im Profil lassen
        for (const pref of REMOVED_OPTION_PREFS) {
          Services.prefs.clearUserPref(pref);
        }
      }],
      // Suche über alle Konten und Treffer als einfache Liste (Einstellungen →
      // Allgemein) – einmalig, wer es danach abschaltet, behält das
      ["searchApplied", () => {
        if (!Services.prefs.getBoolPref("extensions.mailcards.searchApplied", false)) {
          Services.prefs.setBoolPref("mailnews.database.global.indexer.enabled", true);
          Services.prefs.setBoolPref("gloda.show_as_list_by_default", true);
          Services.prefs.setBoolPref("extensions.mailcards.searchApplied", true);
        }
      }],
    ], "start");
    // Wie Apple Mail: Doppelklick öffnet die Mail in einem eigenen Fenster
    // statt in einem Tab (die Tab-Leiste ist ausgeblendet, der Tab wäre
    // versteckt) – einmalig; wer danach in Thunderbirds Einstellungen wieder
    // Tab wählt, behält das. Beim Abschalten der alte Wert zurück, solange
    // noch unser Wert gilt
    runSteps([
      ["openMessageInWindowOnce", () => this.openMessageInWindowOnce()],
      // Ebenso PDF-Anhänge: mit dem Standardprogramm des Systems (Vorschau)
      // statt in einem Thunderbird-Tab
      ["pdfInSystemViewerOnce", () => this.pdfInSystemViewerOnce()],
    ], "start");
    // Wie Apple Mail: das Verfassen-Fenster schließt beim Senden sofort, die
    // Mail geht im Hintergrund über den Postausgang hinaus, ohne Fenster
    // „Nachricht wird gesendet“. Thunderbird meldet Fehler dabei nur in der
    // Aktivitätsanzeige – darum zeigt sendErrors() sie selbst als Dialog.
    // Die vorherigen Werte werden gemerkt und beim Ausschalten wiederhergestellt.
    runSteps([
      ["mailnews.show_send_progress", "extensions.mailcards.sendProgressSaved", false, true],
      ["mailnews.sendInBackground", "extensions.mailcards.sendBackgroundSaved", true, false],
    ].map(([pref, saved, value, def]) => [pref, () => {
      if (!Services.prefs.prefHasUserValue(saved)) {
        Services.prefs.setBoolPref(saved, Services.prefs.getBoolPref(pref, def));
      }
      Services.prefs.setBoolPref(pref, value);
      this.restorers.push(() => {
        if (!Services.prefs.prefHasUserValue(saved)) {
          return;
        }
        const was = Services.prefs.getBoolPref(saved, def);
        Services.prefs.clearUserPref(saved);
        if (was == def) {
          Services.prefs.clearUserPref(pref);
        } else {
          Services.prefs.setBoolPref(pref, was);
        }
      });
    }]), "start");
    this.sendErrors();
    this.flushOutbox();
    SendLater.start();
    // Verbindungszustand je Konto für das Warndreieck der Ordnerliste (ersetzt die Statusleiste): ein Dienst je
    // Programm, beim Abschalten wieder abgemeldet (kontostatus.js)
    KontoStatus.start();
    this.restorers.push(() => KontoStatus.stop());
    // Einmal nach der Erstinstallation begrüßen: was halo.spaces ändert und wo
    // die Einstellungen liegen. Windows/Linux: im selben Fenster der Hinweis,
    // dass halo.spaces für macOS gemacht ist (früher ein eigenes Fenster)
    const NOTE_PREF = "extensions.mailcards.platformNoteShown";
    const platformNote = Services.appinfo.OS != "Darwin" && !Services.prefs.getBoolPref(NOTE_PREF, false);
    if (!Services.prefs.getBoolPref(WELCOME_PREF, false) || platformNote) {
      const welcome = !Services.prefs.getBoolPref(WELCOME_PREF, false);
      const noteTimer = setTimeout(async () => {
        const w = Services.wm.getMostRecentWindow("mail:3pane");
        if (w) {
          Services.prefs.setBoolPref(WELCOME_PREF, true);
          if (platformNote) {
            Services.prefs.setBoolPref(NOTE_PREF, true);
          }
          this.openHaloWindow(w, { welcome, platformNote, themeSwitched: await themeSwitched });
        }
      }, 6000);
      this.restorers.push(() => clearTimeout(noteTimer));
    }
    // nach dem Start, wenn der Kalender-Manager bereit ist; beim Einschalten (auch über about:config) sofort
    // (galt sonst erst nach einem Neustart, ohne dass die Einstellung das sagte)
    const offlineTimer = setTimeout(() => enableCalendarOffline(), 8000);
    const offlineObs = { observe: () => enableCalendarOffline() };
    Services.prefs.addObserver(CALENDAR_OFFLINE_PREF, offlineObs);
    this.restorers.push(() => {
      clearTimeout(offlineTimer);
      Services.prefs.removeObserver(CALENDAR_OFFLINE_PREF, offlineObs);
    });
    // Fehlerbehebung (Design bzw. eigene Symbole aus/an) gilt sofort statt erst nach einem Neustart: beide werden
    // an vielen Stellen nur beim Aufbau gelesen – darum alles abbauen und neu aufbauen wie bei einem Update
    const rebuildObs = { observe: () => rebuildEnhancerSoon() };
    REBUILD_PREFS.forEach(pref => Services.prefs.addObserver(pref, rebuildObs));
    this.restorers.push(() => REBUILD_PREFS.forEach(pref => Services.prefs.removeObserver(pref, rebuildObs)));
    // Update gleich beim Start statt erst bei Thunderbirds täglicher Prüfung
    const updateTimer = setTimeout(() => this.autoUpdate(), 20000);
    this.restorers.push(() => clearTimeout(updateTimer));
    this.hookBirthdays();
    renamePersonalBookOnce();
    watchPersonalBook(this.restorers);
    // Fotos aus der macOS-Kontakte-App: kurz nach dem Start und dann stündlich
    MacPhotos.load();
    this.registerIconVars();
    // Unser Stylesheet in alle Thunderbird-Dokumente, für die userChrome.css
    // nicht gilt (Dialoge in Seiten, Unterdialoge, Inhalts-Tabs)
    const docObserver = {
      observe: doc => {
        try {
          const url = doc.documentURI || "";
          if (ThemeSheet.active) {
            ThemeSheet.apply(doc.defaultView);
          }
          // Einstellungen: Thunderbirds Fußzeile (Kontoeinstellungen, Add-ons) ersetzen eigene Kategorien
          // (hookPrefCategories), die erst nach der Übersetzung ihrer Namen entstehen – bis dahin stand die Fußzeile
          // mit Thunderbirds Symbolen da und verschwand nach rund 120 ms (gemessen beim ersten Öffnen). Sie bleibt von
          // Anfang an weg, bis feststeht, ob sie gebraucht wird; spätestens nach 8 s erscheint sie (falls die
          // Kategorien gar nicht kommen)
          if (url.startsWith("about:preferences") && doc.defaultView && doc.documentElement) {
            const root = doc.documentElement;
            root.setAttribute("mc-footer-wait", "");
            doc.defaultView.setTimeout(() => root.removeAttribute("mc-footer-wait"), 8000);
            // eigene Kategorien und Gruppen (halo.spaces, Konten, Hinweis unter „Chat & More“) nach dem Aufbau der
            // Seite noch einmal einhängen: der Abgleich beim Tabwechsel läuft nur bis 1,5 s danach – baute Thunderbird
            // die Seite langsamer auf (gemessen auf der Windows-VM), fehlten sie, bis man den Tab wechselte.
            // Erst nach Thunderbirds eigener Startauswahl: Das Laden endet oft, bevor Thunderbird die Startkategorie
            // gewählt hat (paneSelected, danach im nächsten Takt der verlangte Bereich über selectPrefPane). Liefen die
            // Kategorien davor an, galt die zuletzt gezeigte eigene Kategorie noch als Start (xulStore lastSelected), und
            // der verspätete Aufruf sprang danach auf General zurück – auch über eine eben getroffene Wahl hinweg
            const pw = doc.defaultView;
            pw.addEventListener("load", () => {
              const top = pw.browsingContext?.topChromeWindow;
              const browserEl = pw.browsingContext?.embedderElement;
              // (eigener Takt im Hauptfenster: nach dem dort schon geplanten selectPrefPane des Tabs)
              const run = () => top?.setTimeout(() => {
                try {
                  top.__mcStyleContentPages?.();
                } catch (e) {
                  log("preferences load error", e);
                }
              });
              if (!browserEl || pw.document.getElementById("paneDeck")?.hasAttribute("lastSelected")) {
                run();
              } else {
                browserEl.addEventListener("paneSelected", run, { once: true });
              }
            }, { once: true });
          }
          dialogEdgeReset(doc.defaultView, url);
          // Unterdialoge der Einstellungen (Schriften, Passwörter, Cookies, …):
          // Kennzeichen für das gemeinsame Muster in spaces.css; ihr eigenes
          // Dokument weiß sonst nicht, dass es in den Einstellungen steckt
          // (dieselben Seiten öffnen auch als eigenes Fenster)
          try {
            const fe = doc.defaultView?.frameElement;
            if (fe?.classList?.contains("dialogFrame") && fe.ownerDocument?.documentURI?.startsWith("about:preferences")) {
              doc.documentElement?.setAttribute("mc-pref-dialog", "true");
            }
            // ihr Größengriff unsichtbar, Ziehen an der Ecke bleibt; der Griff
            // ist ein anonymes Element, das nur ein Agent-Stilblatt erreicht
            if (url.startsWith("about:preferences") && doc.defaultView) {
              doc.defaultView.windowUtils.loadSheetUsingURIString("data:text/css,.dialogBox%20resizer%7Bopacity:0%20!important%7D", doc.defaultView.windowUtils.AGENT_SHEET);
            }
          } catch {} // Kandidat fürs Protokoll: betrifft nur das Aussehen
          // Termin-Details: Fenster so groß, dass alles sichtbar ist
          if (url.startsWith("chrome://calendar/content/calendar-summary-dialog.xhtml") && doc.defaultView) {
            const dlg = doc.defaultView;
            // im selben Ladeschritt direkt nach Thunderbirds eigenem Aufbau (dessen
            // load-Handler steht erst nach DOMContentLoaded fest), also bevor das
            // Fenster erscheint – mit Verzögerung sprang es sichtbar auf die neue Größe
            // Einladungen schmaler (halo-Design mit Karten, haloInvitationDialog)
            const invite = !!dlg.arguments?.[0]?.isInvitation;
            doc.documentElement.style.minWidth = invite ? "400px" : "480px";
            dlg.addEventListener("DOMContentLoaded", () => {
              dlg.addEventListener("load", () => {
                // Beschreibung steht hier in einem eigenen Inhaltsdokument
                // (iframe.item-description) – dunkel sonst schwarz auf grau; vor
                // dem ersten Messen, damit ihre Zeilenhöhe schon stimmt, wenn
                // die Fenstergröße gesetzt wird
                this.styleItemDescription(dlg, 0, ".item-description");
                this.haloInvitationDialog(dlg);
                this.linkSummaryLocation(dlg);
                this.fitSummaryDialog(dlg);
              }, { once: true });
            }, { once: true });
          }
          // Termin-/Aufgaben-Fenster: Titel und Beschriftungen ohne Doppelpunkt
          if (url.startsWith("chrome://calendar/content/calendar-event-dialog.xhtml") && doc.defaultView) {
            const dlg = doc.defaultView;
            // Termin (nicht Aufgabe): schmales Fenster wie Apple Kalender (spaces.css)
            // – schon jetzt, bevor Thunderbird die Größe nach dem Formular misst
            try {
              if (dlg.arguments?.[0]?.calendarEvent?.isEvent?.()) {
                doc.documentElement.setAttribute("mc-event", "");
              }
            } catch {} // gewollt: Dialog ohne Terminangabe, bleibt wie Thunderbird ihn zeigt
            dlg.addEventListener("load", () => this.tidyEventDialog(dlg), { once: true });
          }
          // Beschreibung eines Termins/einer Aufgabe (Fenster und Tab): Schrift
          // wie die Felder darüber (siehe event-description.css)
          if (url.startsWith("chrome://calendar/content/calendar-item-iframe.xhtml") && doc.defaultView) {
            const iw = doc.defaultView;
            // direkt nach Thunderbirds eigenem onLoad im selben Schritt (dessen
            // load-Handler steht erst nach DOMContentLoaded fest) – per Verzögerung
            // rückten die Felder sichtbar an ihre Apple-Plätze
            // Das Fenster erscheint schon, bevor dieses Formular fertig ist – bis
            // dahin unsichtbar, sonst sieht man die Felder an Thunderbirds Plätzen
            const root = doc.documentElement;
            root.style.visibility = "hidden";
            const reveal = () => root.style.removeProperty("visibility");
            iw.setTimeout(reveal, 2000);
            iw.addEventListener("DOMContentLoaded", () => iw.addEventListener("load", () => {
              try {
                this.styleItemDescription(iw);
                hookDateTimePickers(iw);
                keepDurationOneWay(iw);
                appleEventLayout(iw);
                addTypeSwitch(iw);
                if (iw.parent?.location?.href.startsWith("chrome://calendar/content/calendar-event-dialog.xhtml")) {
                  this.tidyEventDialog(iw.parent);
                }
              } finally {
                reveal();
              }
            }, { once: true }), { once: true });
          }
          // „Teilnehmer einladen“: Beginn/Ende ebenso
          if (url.startsWith("chrome://calendar/content/calendar-event-dialog-attendees.xhtml") && doc.defaultView) {
            const aw = doc.defaultView;
            aw.addEventListener("load", () => aw.setTimeout(() => hookDateTimePickers(aw), 0), { once: true });
          }
          // Protokoll der Regeln aus den Einstellungen: Titel „Rule Log“ (bzw. mit Konto)
          if (url.startsWith("chrome://messenger/content/viewLog.xhtml") && doc.defaultView && ruleLogTitle) {
            const lw = doc.defaultView;
            const logTitle = ruleLogTitle;
            ruleLogTitle = "";
            lw.addEventListener("DOMContentLoaded", () => {
              lw.document.querySelector("title")?.removeAttribute("data-l10n-id");
              lw.document.title = logTitle;
            }, { once: true });
          }
          // Filterliste und Filter-Editor heißen wie in Apple Mail „Rules“ bzw. „Rule“ (Titel unter Windows/Linux sichtbar)
          const ruleTitle = url.startsWith("chrome://messenger/content/FilterListDialog.xhtml") ? "Rules"
            : url.startsWith("chrome://messenger/content/FilterEditor.xhtml") ? "Rule" : null;
          if (ruleTitle && doc.defaultView) {
            const fw = doc.defaultView;
            fw.addEventListener("DOMContentLoaded", () => {
              const title = fw.document.querySelector("title");
              title?.removeAttribute("data-l10n-id");
              fw.document.title = tr(ruleTitle);
            }, { once: true });
          }
          if (url.startsWith("chrome://messenger/content/activity.xhtml") && doc.defaultView) {
            hookActivityWindow(doc.defaultView);
          }
          // Eigenschaften eines Kalenders aus dem Bereich Aufgaben: „List Info“
          if (url.startsWith("chrome://calendar/content/calendar-properties-dialog.xhtml") && doc.defaultView) {
            const lw = doc.defaultView;
            if (lw.opener?.document?.getElementById("tabmail")?.currentTabInfo?.mode?.name == "tasks") {
              lw.addEventListener("DOMContentLoaded", () => listInfoDialog(lw), { once: true });
            }
          }
          // Glasröhre: Add-ons und Kontoeinstellungen als eigener Tab: nach dem Laden die Kante des Hauptfensters nachziehen
          if (kanteNachLaden(url) && doc.defaultView) {
            const kw = doc.defaultView;
            kw.addEventListener("load", () => {
              try {
                kw.browsingContext?.topChromeWindow?.__mcSideEdgeNow?.();
              } catch {}
            }, { once: true });
          }
          // Import-Assistent: Outlook-Datendatei (PST) als eigene Quelle
          if (url.startsWith("about:import") && doc.defaultView) {
            const iw = doc.defaultView;
            iw.addEventListener("load", () => {
              try {
                iw.browsingContext?.topChromeWindow?.__mcMarkImportTab?.();
              } catch {} // gewollt: Hauptfenster nicht da
              try {
                PstImport.hookWizard(iw);
              } catch (e) {
                log("pst wizard error", e);
              }
              try {
                PstImport.tidyWizard(iw);
              } catch (e) {
                log("import wizard error", e);
              }
            }, { once: true });
          }
          // Dialogfenster als ruhige Karte ohne sichtbare Titelleiste (macOS)
          if (CARD_WINDOWS.some(u => url.startsWith(u)) && doc.defaultView) {
            const cw = doc.defaultView;
            cw.addEventListener("DOMContentLoaded", () => cardWindow(cw), { once: true });
            cw.addEventListener("load", () => dialogExtraLeft(cw), { once: true });
          }
          // OpenPGP-Schlüssel erzeugen als Unterdialog der Kontoeinstellungen: Thunderbird misst die Höhe an
          // body.scrollHeight und kann nur wachsen, nach „Go back“ bliebe Leerfläche über den Knöpfen;
          // darum den Rahmen vor dem Messen klein stellen (aus dem Schlüssel-Manager gibt es keinen Unterdialog)
          if (url.startsWith("chrome://openpgp/content/ui/keyWizard.xhtml") && doc.defaultView) {
            const cw = doc.defaultView;
            cw.addEventListener("load", () => {
              try {
                keyWizardFitHeight(cw);
              } catch (e) {
                log("keyWizard fit error", String(e).slice(0, 120));
              }
            }, { once: true });
          }
          // OpenPGP-Schlüssel erzeugen unter Windows: Cancel vor dem Hauptknopf wie unter macOS und Linux
          if (url.startsWith("chrome://openpgp/content/ui/keyWizard.xhtml") && doc.defaultView && Services.appinfo.OS == "WINNT") {
            const cw = doc.defaultView;
            cw.addEventListener("load", () => {
              const dlg = cw.document.querySelector("dialog");
              for (const [type, order] of [["cancel", -1], ["accept", 1]]) {
                const b = dlg?.getButton?.(type);
                if (b) {
                  b.style.order = order;
                }
              }
            }, { once: true });
          }
          // Neuer Kalender: Überschrift, Knöpfe und Höhe wie die übrigen Assistenten
          // (load-Handler nach dem des Dialogs, Bauregel bei calendarCreationLayout)
          if (url.startsWith("chrome://calendar/content/calendar-creation.xhtml") && doc.defaultView) {
            const cw = doc.defaultView;
            cw.addEventListener("DOMContentLoaded", () => cw.addEventListener("load", () => {
              try {
                calendarCreationLayout(cw);
              } catch (e) {
                log("calendar creation layout error", String(e).slice(0, 120));
              }
            }, { once: true }), { once: true });
          }
          // Erinnerungen: Fenster so hoch wie die Einträge (Thunderbird merkt
          // sich sonst eine feste Größe – bei einem Eintrag viel Leerraum)
          if (url.startsWith("chrome://calendar/content/calendar-alarm-dialog.xhtml") && doc.defaultView) {
            const dlg = doc.defaultView;
            dlg.addEventListener("load", () => dlg.setTimeout(() => this.fitAlarmDialog(dlg), 200), { once: true });
          }
          // Schreibfehler beim eigenen Erledigen einer Erinnerung: kein Fehlerfenster von selbst (siehe AlarmAlerts)
          if (url.startsWith("chrome://calendar/content/calendar-error-prompt.xhtml") && doc.defaultView && AlarmAlerts.quietWriteError(doc.defaultView)) {
            return;
          }
          if (!/^(chrome:\/\/(messenger|calendar|messenger-newsblog|openpgp)\/|chrome:\/\/mozapps\/content\/preferences\/changemp\.xhtml|about:(addressbook|preferences|addons|accountsettings|accountsetup|message|3pane))/.test(url)) {
            return;
          }
          const win = doc.defaultView;
          if (url.startsWith("about:addons") && win && Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true)) {
            win.addEventListener("DOMContentLoaded", () => hookAddonMenuOrder(win), { once: true });
          }
          // Beschriftungen ohne Doppelpunkt in Fenstern, Dialogen und Einstellungen
          // (nicht Hauptfenster, Mailansicht, Adressbuch und Verfassen-Fenster)
          if (win && /^(chrome:\/\/(messenger|calendar|messenger-newsblog|openpgp)\/|chrome:\/\/mozapps\/content\/preferences\/changemp\.xhtml|about:(preferences|accountsettings))/.test(url) &&
              !/^chrome:\/\/messenger\/content\/(messenger|messageWindow|messengercompose\/messengercompose)\.xhtml/.test(url)) {
            win.addEventListener("DOMContentLoaded", () => hookFieldColons(win), { once: true });
          }
          // Adressbuch: „Collected Addresses“ gleich beim Aufbau ausblenden (markCollectedEarly)
          if (url.startsWith("about:addressbook") && win) {
            try {
              markCollectedEarly(win);
            } catch (e) {
              log("collected addresses error", e);
            }
            // Spaltenbreiten wie in der Mail vor dem ersten Bild mit Inhalt setzen (__mcAbWidthsEarly): schon wenn der
            // Aufbau steht (DOMContentLoaded – bei langsamem Laden zeichnete Thunderbird die Kontaktliste vor „load“
            // bereits in eigener Breite) und noch einmal nach Thunderbirds eigenem Aufbau (load) im nächsten Bildwechsel
            const abWidths = () => win.browsingContext?.topChromeWindow?.__mcAbWidthsEarly?.();
            win.addEventListener("DOMContentLoaded", abWidths, { once: true });
            win.addEventListener("load", () => win.requestAnimationFrame(abWidths), { once: true });
          }
          // Suchfeld oben in der Toolbar (mc-search, markSearch): gleich beim Aufbau übernehmen – markSearch fand beim
          // Bereichswechsel die Seite noch nicht, bis zum nächsten Abgleich standen Suchfeld und Ansichtsknopf über der
          // Kontaktliste mit Thunderbirds Symbolen da (gemessen beim ersten Öffnen des Adressbuchs, rund 115 ms)
          if (/^about:(addressbook|preferences)/.test(url) && win && doc.documentElement &&
              win.browsingContext?.topChromeWindow?.document.documentElement.hasAttribute("mc-search")) {
            doc.documentElement.setAttribute("mc-search", "");
          }
          if (/^about:(3pane|message)/.test(url) && win) {
            win.addEventListener("DOMContentLoaded", () => {
              this.hookMailContext(doc);
              // neu geladene Mailansicht gleich einrichten (Karten, Bilder, …)
              if (url.startsWith("about:3pane")) {
                this.patch(win, 0);
                hookScrollEdge(doc, "#threadTree, #mcConversation", { push: fn => this.addWinRestorer(win, fn) });
              }
              if (url.startsWith("about:message")) {
                this.hookHeaderAvatar(doc);
                try {
                  TagColors.attachHeader(win, fn => this.addWinRestorer(win, fn));
                } catch (e) {
                  log("tag shield", e);
                }
                this.hookAddressSearch(doc);
                hookFindbarDone(doc);
                hookMessageScrollEdge(doc, { push: fn => this.addWinRestorer(win, fn) });
                try {
                  hookDarkSwitch(win, { push: fn => this.addWinRestorer(win, fn) });
                } catch (e) {
                  log("dark switch error", e);
                }
                this.hookMessageSearchPause(doc);
              }
              // Nachricht im eigenen Fenster: Knöpfe im Mailkopf zeigen
              // – ebenso, wenn die Mail-Toolbar keine Antworten-Knöpfe hat
              // (eigene Toolbar-Anordnung), sonst fehlten sie ganz
              if (url.startsWith("about:message") &&
                  (!this.replyInToolbar() || win.top?.document.documentElement.getAttribute("windowtype") == "mail:messageWindow")) {
                doc.documentElement.setAttribute("mc-standalone", "true");
              }
              if (url.startsWith("about:message") && win.top?.document.documentElement.getAttribute("windowtype") == "mail:messageWindow") {
                // Knopfzeile in der Zeile der Ampel (userChrome.css, nur Mac); nur die
                // Mailansicht des Fensters, nicht die Karten einer Konversation darin
                if (win.frameElement?.id == "messageBrowser") {
                  doc.documentElement.setAttribute("mc-msgwin", "true");
                  // Ziehflächen im eingebetteten Dokument (userChrome.css, Knopfzeile) wirken nur mit dieser Freigabe
                  if (Services.appinfo.OS == "Darwin") {
                    win.docShell.windowDraggingAllowed = true;
                  }
                }
                this.alwaysReplyAll(win);
                this.hookWindowConversation(win);
                this.hookWindowAttachments(win);
                this.hookWindowHeaderTools(win);
              }
            }, { once: true });
          }
          if (!win || win.__mcSheet || ThemeSheet.active) {
            return; // mit theme.css ist userChrome.css nicht nötig
          }
          // Dokumente in Chrome-Docshells bekommen userChrome.css schon selbst
          if (win.docShell?.itemType == Ci.nsIDocShellTreeItem.typeChrome) {
            return;
          }
          const file = Services.dirsvc.get("ProfD", Ci.nsIFile);
          file.append("chrome");
          file.append("userChrome.css");
          if (!file.exists()) {
            return;
          }
          const uri = Services.io.newFileURI(file).spec;
          win.windowUtils.loadSheetUsingURIString(uri, win.windowUtils.USER_SHEET);
          win.__mcSheet = uri;
        } catch (e) {
          log("doc sheet error", String(e).slice(0, 160));
        }
      },
    };
    Services.obs.addObserver(docObserver, "document-element-inserted");
    this.restorers.push(() => Services.obs.removeObserver(docObserver, "document-element-inserted"));
    this.restorers.push(restoreFieldColons);
    this.restorers.push(() => {
      // Ziehfläche der eigenen Nachrichtenfenster wieder zurücknehmen
      for (const w of Services.wm.getEnumerator("mail:messageWindow")) {
        const shell = w.document.getElementById("messageBrowser")?.docShell;
        if (shell && Services.appinfo.OS == "Darwin") {
          shell.windowDraggingAllowed = false;
        }
      }
    });
    this.restorers.push(restoreAddonMenuOrder);
    const onPhotos = () => this.avatars.byEmail.clear(); // neue Fotos beim nächsten Anzeigen nutzen
    MacPhotos.listeners.add(onPhotos);
    const t1 = setTimeout(() => MacPhotos.sync(), 20000);
    // alle 6 Stunden, nicht bei verdeckten Fenstern
    const t2 = setInterval(() => {
      const sichtbar = [...Services.wm.getEnumerator("mail:3pane")].some(w => !w.document.hidden);
      if (sichtbar) {
        MacPhotos.sync();
      }
    }, 6 * 3600 * 1000);
    this.restorers.push(() => {
      clearTimeout(t1);
      clearInterval(t2);
      MacPhotos.listeners.delete(onPhotos);
    });
    this.syncGmailLabels();
  }

  // zweite Hälfte des Starts: Fenster einhängen (Hauptfenster zuerst), Vorgaben
  // für Thunderbirds eigene Standardwerte, Verfassen-Fenster und Adressvorschläge
  startWindows() {
    // Thunderbird lädt die Mailansicht (about:3pane) beim Start oft erst,
    // nachdem die Erweiterung schon läuft – darum jedes Hauptfenster
    // beobachten und seine Tabs wiederholt nach neuen Mailansichten absuchen.
    ExtensionSupport.registerWindowListener("mail-cards", {
      chromeURLs: ["chrome://messenger/content/messenger.xhtml"],
      onLoadWindow: w => this.watchMainWindow(w),
    });
    ExtensionSupport.registerWindowListener("mail-cards-tags", {
      chromeURLs: ["chrome://messenger/content/messenger.xhtml", "chrome://messenger/content/messageWindow.xhtml"],
      onLoadWindow: w => TagMenus.attach(w),
      onUnloadWindow: w => TagMenus.detach(w),
    });
    this.restorers.push(() => {
      ExtensionSupport.unregisterWindowListener("mail-cards-tags");
      for (const w of Services.wm.getEnumerator(null)) {
        TagMenus.detach(w);
      }
    });
    // Suchleisten im Hauptfenster (Webseiten-Tabs, Chat-Verlauf) und im
    // Mailfenster: „Done“ wie im Verfassen-Fenster und in der Leseansicht
    ExtensionSupport.registerWindowListener("mail-cards-findbar", {
      chromeURLs: ["chrome://messenger/content/messenger.xhtml", "chrome://messenger/content/messageWindow.xhtml"],
      onLoadWindow: w => hookFindbarDone(w.document),
    });
    this.restorers.push(() => ExtensionSupport.unregisterWindowListener("mail-cards-findbar"));
    // Konto einrichten: „Sign in with Thundermail“ steht unter den Feldern
    // (spaces.css, order 2 in .email-form-body). Die ESR 153 hängt den Knopf
    // noch über den Slot „middle-content“ in den Kopf über dem Titel, wo CSS
    // ihn nicht unter die Felder bringt. Darum die Vorlage einmal je Fenster
    // so umstellen wie ab Thunderbird 161 (Kopfteil als erstes Kind des
    // Formulars); der Klick wird über closest() erkannt und wirkt weiter.
    const hubTemplate = (d, back) => {
      const t = d.getElementById("accountHubEmailAutoFormTemplate")?.content;
      if (!t) {
        return;
      }
      if (back) {
        const moved = t.querySelector(".email-form-body > .account-hub-thundermail-header[mc-moved]");
        if (moved) {
          moved.removeAttribute("mc-moved");
          moved.setAttribute("slot", "middle-content");
          t.prepend(moved);
        }
        return;
      }
      // :scope greift in einem DocumentFragment nicht, darum über children
      const head = [...t.children].find(e => e.matches('.account-hub-thundermail-header[slot="middle-content"]'));
      const body = t.querySelector(".email-form-body");
      if (head && body) {
        head.removeAttribute("slot");
        head.setAttribute("mc-moved", "true");
        body.prepend(head);
      }
    };
    ExtensionSupport.registerWindowListener("mail-cards-accounthub", {
      chromeURLs: ["chrome://messenger/content/messenger.xhtml"],
      onLoadWindow: w => hubTemplate(w.document, false),
    });
    this.restorers.push(() => {
      ExtensionSupport.unregisterWindowListener("mail-cards-accounthub");
      for (const w of Services.wm.getEnumerator("mail:3pane")) {
        hubTemplate(w.document, true);
      }
    });
    this.watchChatVariant();
    this.watchPromptTitles();
    AccessCues.start(Services.appinfo.OS);
    this.restorers.push(() => AccessCues.stop());
    // Datumsfelder (z. B. im Terminfenster) im Format des Systems: Thunderbirds
    // „Regionale Einstellungen des Systems verwenden“ als Vorgabe an – wer es
    // selbst eingestellt hat, behält seine Wahl
    const REGIONAL = "intl.regional_prefs.use_os_locales";
    const defaults = Services.prefs.getDefaultBranch("");
    const regionalBefore = defaults.getBoolPref(REGIONAL, false);
    defaults.setBoolPref(REGIONAL, true);
    this.restorers.push(() => defaults.setBoolPref(REGIONAL, regionalBefore));
    // Doppelklick auf einen Termin (Kalender, Today-Pane, Suche) öffnet wie Apple
    // Kalender direkt das Bearbeiten-Fenster statt erst der Übersicht mit „Edit“ –
    // Thunderbirds eigene Einstellung als Vorgabe, wer sie selbst gesetzt hat,
    // behält seine Wahl. Einladungen und schreibgeschützte Termine zeigen weiter
    // die Übersicht (Thunderbird selbst bzw. hookFollowingOccurrences ohne Rückfrage)
    const EDIT_ON_OPEN = "calendar.events.defaultActionEdit";
    const editOnOpenBefore = defaults.getBoolPref(EDIT_ON_OPEN, false);
    defaults.setBoolPref(EDIT_ON_OPEN, true);
    this.restorers.push(() => defaults.setBoolPref(EDIT_ON_OPEN, editOnOpenBefore));
    // Terminerinnerungen als Mitteilung des Systems (siehe AlarmAlerts)
    AlarmAlerts.start();
    this.restorers.push(() => AlarmAlerts.stop());
    // Anhänge unter der Mail von Anfang an aufgeklappt (wie Apple Mail) – als
    // Vorgabe, wer Thunderbirds Einstellung selbst geändert hat, behält sie
    const ATT_EXPANDED = "mailnews.attachments.display.start_expanded";
    const attExpandedBefore = defaults.getBoolPref(ATT_EXPANDED, false);
    defaults.setBoolPref(ATT_EXPANDED, true);
    this.restorers.push(() => defaults.setBoolPref(ATT_EXPANDED, attExpandedBefore));
    // Leseansicht ohne Auswahl ruhig leer („No Message Selected“, hookEmptyPane)
    // statt Thunderbirds Startseite aus dem Netz – nur als Vorgabe: wer sie in
    // den Einstellungen einschaltet, behält sie; Gehe zu > Startseite bleibt
    const START_PAGE = "mailnews.start_page.enabled";
    const startPageBefore = defaults.getBoolPref(START_PAGE, true);
    defaults.setBoolPref(START_PAGE, false);
    this.restorers.push(() => defaults.setBoolPref(START_PAGE, startPageBefore));
    // Mailliste nach Datum, neueste zuerst (wie Apple Mail) – nur als Vorgabe:
    // gilt für Ordner, deren Sortierung Thunderbird neu anlegt; eine gewählte
    // Sortierung (im Ordner gespeichert) bleibt, auch bei Updates
    const SORT = [["mailnews.default_sort_type", Ci.nsMsgViewSortType.byDate],
                  ["mailnews.default_sort_order", Ci.nsMsgViewSortOrder.descending]];
    for (const [pref, value] of SORT) {
      const before = defaults.getIntPref(pref, value);
      defaults.setIntPref(pref, value);
      this.restorers.push(() => defaults.setIntPref(pref, before));
    }
    // Verfassen-Fenster: Symbolleiste nur mit Symbolen, sobald Beschriftungen
    // gekürzt würden (siehe watchComposeToolbar)
    const composeCleanups = new Set();
    ExtensionSupport.registerWindowListener("mail-cards-compose", {
      chromeURLs: ["chrome://messenger/content/messengercompose/messengercompose.xhtml"],
      onLoadWindow: w => {
        // (Aufräumer nur bis zum Schließen dieses Fensters, siehe fensterAufraeumer)
        const cleanups = fensterAufraeumer(w, composeCleanups);
        this.watchComposeToolbar(w, cleanups);
        try {
          hookComposeApple(w, cleanups);
        } catch (e) {
          log("compose apple error", e);
        }
        try {
          hookComposeRows(w, cleanups);
        } catch (e) {
          log("compose rows error", e);
        }
        try {
          hookComposeMenuToggle(w, cleanups);
        } catch (e) {
          log("compose menu toggle error", e);
        }
        try {
          hookComposeTitlebar(w, cleanups);
        } catch (e) {
          log("compose titlebar error", e);
        }
        try {
          hookComposeOverflow(w, cleanups);
        } catch (e) {
          log("compose overflow error", e);
        }
        try {
          hookComposeContactPicker(w, cleanups);
        } catch (e) {
          log("compose contact picker error", e);
        }
        try {
          hookComposeIdentityDots(w, cleanups);
        } catch (e) {
          log("compose identity dots error", e);
        }
        try {
          hookFindbarDone(w.document);
        } catch (e) {
          log("compose find bar error", e);
        }
        try {
          cleanups.add(statusCompose(w));
        } catch (e) {
          log("compose status error", e);
        }
        try {
          UndoSend.hook(w, cleanups);
          SendLater.hook(w, cleanups);
        } catch (e) {
          log("undo send hook error", e);
        }
        try {
          installDialogBox(w, { push: fn => cleanups.add(fn) });
        } catch (e) {
          log("dialog box error", e);
        }
      },
    });
    this.restorers.push(() => {
      ExtensionSupport.unregisterWindowListener("mail-cards-compose");
      for (const cleanup of [...composeCleanups]) {
        try {
          cleanup();
        } catch {} // gewollt: Verfassen-Fenster schon geschlossen, nichts mehr aufzuräumen
      }
    });
    // Empfänger-Vorschläge in jedem Fenster (Verfassen, Einladungen,
    // Listen-Dialoge) als „Name — Adresse“, jede Adresse nur einmal
    const suggestCleanups = new Set();
    ExtensionSupport.registerWindowListener("mail-cards-address-suggest", {
      onLoadWindow: w => {
        try {
          hookAddressSuggest(w, fensterAufraeumer(w, suggestCleanups));
        } catch (e) {
          log("address suggest hook error", e);
        }
      },
    });
    const unpatchDuplicates = patchAddressDuplicates();
    this.restorers.push(() => {
      ExtensionSupport.unregisterWindowListener("mail-cards-address-suggest");
      unpatchDuplicates();
      for (const cleanup of [...suggestCleanups]) {
        try {
          cleanup();
        } catch {} // gewollt: Fenster schon geschlossen, nichts mehr aufzuräumen
      }
    });
  }

  // Rückfragen (Thunderbirds commonDialog als eigenes Fenster): unter macOS
  // steht der Titel schon fett als Überschrift im Dialog – die Titelleiste
  // bleibt dann leer wie bei Apple, statt denselben Text zu wiederholen.
  // Unter Windows/Linux zeigt nur die Titelleiste den Titel, dort unverändert
  watchPromptTitles() {
    ExtensionSupport.registerWindowListener("mail-cards-prompt-title", {
      chromeURLs: ["chrome://global/content/commonDialog.xhtml", "chrome://messenger/content/commonDialog.xhtml"],
      onLoadWindow: w => {
        try {
          dropRepeatedTitle(w);
        } catch (e) {
          log("prompt title error", e);
        }
      },
    });
    this.restorers.push(() => ExtensionSupport.unregisterWindowListener("mail-cards-prompt-title"));
  }

  // Chat-Stil „Thunderbird“ (mail): im Dunkelmodus die mitgelieferte Variante
  // „Dark“ statt der weißen „Light“ – für Vorschau in den Einstellungen und
  // Unterhaltungen. Nur der Standardwert wird umgestellt; wer eine Variante
  // oder einen anderen Stil gewählt hat, behält ihn.
  watchChatVariant() {
    const VARIANT = "messenger.options.messagesStyle.variant";
    const defaults = Services.prefs.getDefaultBranch("");
    let original;
    try {
      original = defaults.getCharPref(VARIANT);
    } catch {
      return;
    }
    const sync = w => {
      const theme = Services.prefs.getCharPref("messenger.options.messagesStyle.theme", "mail");
      const dark = theme == "mail" && w.matchMedia("(prefers-color-scheme: dark)").matches;
      const want = dark ? "Dark" : original;
      if (defaults.getCharPref(VARIANT) != want) {
        defaults.setCharPref(VARIANT, want);
        debugLog("Chat-Variante (Standard)", want);
      }
    };
    const queries = new Map();
    // anderer Stil gewählt: Standard zurück, sonst fehlte dort die Variante
    const themeObserver = () => {
      const w = Services.wm.getMostRecentWindow("mail:3pane");
      if (w) {
        sync(w);
      }
    };
    Services.prefs.addObserver("messenger.options.messagesStyle.theme", themeObserver);
    ExtensionSupport.registerWindowListener("mail-cards-chatvariant", {
      chromeURLs: ["chrome://messenger/content/messenger.xhtml"],
      onLoadWindow: w => {
        const mq = w.matchMedia("(prefers-color-scheme: dark)");
        const onChange = () => sync(w);
        mq.addEventListener("change", onChange);
        queries.set(w, () => mq.removeEventListener("change", onChange));
        w.addEventListener("unload", () => queries.delete(w), { once: true });
        sync(w);
      },
    });
    this.restorers.push(() => {
      ExtensionSupport.unregisterWindowListener("mail-cards-chatvariant");
      Services.prefs.removeObserver("messenger.options.messagesStyle.theme", themeObserver);
      for (const remove of queries.values()) {
        try {
          remove();
        } catch {} // gewollt: Abfrage schon entfernt
      }
      queries.clear();
      defaults.setCharPref(VARIANT, original);
    });
  }

  // Schmale Verfassen-Fenster: Thunderbird kürzt die Beschriftungen der
  // Symbolleiste („Se…“, sehr schmal mitten im Buchstaben). Wie Apple Mail
  // zeigt die Leiste dann nur Symbole (Attribut „mc-icons-only“, spaces.css;
  // Tooltips nennen die Knöpfe). Die Grenze hängt von der Sprache ab
  // („Verschlüsseln“ ist breiter als „Encrypt“), deshalb wird gemessen statt
  // eine feste Breite zu nehmen: nur Symbole, sobald eine Beschriftung oder
  // die Leiste überläuft; Beschriftungen zurück, sobald die Leiste so breit
  // ist, wie sie dafür sein muss.
  watchComposeToolbar(w, cleanups) {
    const d = w.document;
    const bar = d.getElementById("composeToolbar2");
    const box = d.getElementById("compose-toolbox");
    if (!bar || bar.__mcIconsWatched) {
      return;
    }
    bar.__mcIconsWatched = true;
    const ATTR = "mc-icons-only";
    let need = 0; // nötige Breite der Leiste für die Beschriftungen
    const update = () => {
      if (w.closed || !bar.isConnected) {
        return;
      }
      // Modus „nur Text“ bzw. „nur Symbole“ aus „Anpassen“ bleibt unberührt
      const mode = box?.getAttribute("mode");
      if (mode == "text" || mode == "icons") {
        bar.removeAttribute(ATTR);
        need = 0;
        return;
      }
      if (bar.hasAttribute(ATTR)) {
        if (bar.clientWidth >= need) {
          bar.removeAttribute(ATTR);
          // im nächsten Bild neu messen, falls es doch nicht passt
          w.requestAnimationFrame(update);
        }
        return;
      }
      let short = Math.max(0, bar.scrollWidth - bar.clientWidth);
      for (const button of bar.querySelectorAll(":scope > toolbarbutton")) {
        const text = button.querySelector(".toolbarbutton-text");
        if (!text?.getClientRects().length) {
          continue;
        }
        short += Math.max(0, text.scrollWidth - text.clientWidth, button.scrollWidth - button.clientWidth);
      }
      if (short > 1) {
        need = bar.clientWidth + short + 8;
        bar.setAttribute(ATTR, "true");
      }
    };
    const reset = () => {
      bar.removeAttribute(ATTR);
      need = 0;
      update();
    };
    const ro = new w.ResizeObserver(() => update());
    ro.observe(bar);
    // andere Knöpfe („Anpassen“) oder anderer Modus: neu messen
    const mo = new w.MutationObserver(reset);
    mo.observe(bar, { childList: true });
    if (box) {
      mo.observe(box, { attributes: true, attributeFilter: ["mode"] });
    }
    const cleanup = () => {
      ro.disconnect();
      mo.disconnect();
      cleanups.delete(cleanup);
      if (!w.closed) {
        bar.removeAttribute(ATTR);
        delete bar.__mcIconsWatched;
      }
    };
    cleanups.add(cleanup);
    w.addEventListener("unload", cleanup, { once: true });
    update();
  }

  // Kleinste Fensterbreite je Space: beim Verkleinern schrumpft nur ein
  // Bereich mit (die Mail, die Kalenderansicht, der Einstellungsinhalt …),
  // alle anderen behalten ihre Breite. Also darf das Fenster nur so schmal
  // werden, bis dieser Bereich seine Mindestbreite (CSS) erreicht – dann
  // überlappt nichts und nichts wird abgeschnitten.
  hookMinWindowWidth(w) {
    const d = w.document;
    const root = d.documentElement;
    const tabmail = d.getElementById("tabmail");
    const FLEX = ["messagePane", "detailsPane", "preferencesContainer", "calendar-task-details-container", "calendarDisplayBox", "conversationsBox"];
    // Elemente im Hauptdokument nur im passenden Tab (ausgeblendete Tabs behalten
    // ihre Breite: der Kalender maß sonst 560×0 px und sperrte die Fensterbreite)
    // (Aufgaben: die Details neben der Liste schrumpfen, mit ihrer Knopfzeile als Mindestbreite)
    const MODE = { calendarDisplayBox: ["calendar", "tasks"], conversationsBox: ["chat"], "calendar-task-details-container": ["tasks"] };
    const shown = el => {
      const r = el?.getBoundingClientRect();
      return !!r && r.width > 0 && r.height > 0 && (el.checkVisibility?.() ?? true);
    };
    let observed = new Set();
    const ro = new w.ResizeObserver(() => update());
    // { width, min, watch }: Breite und Mindestbreite des Bereichs, der beim
    // Verkleinern schrumpft, und die zu beobachtenden Elemente
    const measure = () => {
      const tab = tabmail?.currentTabInfo;
      const mode = tab?.mode?.name;
      const bd = tab?.browser?.contentDocument;
      if (mode == "addressBookTab" && bd?.getElementById("cardsPane")) {
        // Adressbuch: ohne Auswahl ist die Detailspalte ausgeblendet – dann zählt
        // der freie Platz rechts der Liste; das Ein- und Ausblenden meldet der
        // ResizeObserver (kein resize-Ereignis)
        const cw = bd.defaultView;
        const dp = bd.getElementById("detailsPane"), cp = bd.getElementById("cardsPane");
        const watch = [dp, cp].filter(Boolean);
        const min = (dp && parseFloat(cw.getComputedStyle(dp).minWidth)) || 560;
        if (shown(dp)) {
          return { width: dp.getBoundingClientRect().width, min: parseFloat(cw.getComputedStyle(dp).minWidth) || 0, watch };
        }
        if (!shown(cp)) {
          return { watch };
        }
        return { width: cw.innerWidth - cp.getBoundingClientRect().right, min, watch };
      }
      // Aufgaben als Kanban: keine Detailspalte, es schrumpfen die drei Spalten
      // bis zu ihrer Mindestbreite (CSS von #mcTaskCards, ohne Innenabstand
      // gerechnet). Unter der Mindestbreite läuft die Fläche über (rechts unter
      // die Today-Pane bzw. aus dem Fenster), darum zählt der Platz bis dorthin,
      // nicht die eigene Breite – sonst blieb „Completed“ abgeschnitten
      if (mode == "tasks" && root.hasAttribute("mc-task-board")) {
        const list = d.getElementById("mcTaskCards");
        if (shown(list)) {
          const cs = w.getComputedStyle(list);
          const pad = cs.boxSizing == "border-box" ? 0 : (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
          const tp = d.getElementById("today-pane-panel");
          // (rechts endet der Platz an der Innenkante des Bereichs: neben der
          // Today-Pane liegt noch die 1-px-Kante, ohne sie liefe die Tafel um
          // 1 px über, bei „Scrollbalken einblenden: Immer“ mit eigener Leiste)
          const area = d.getElementById("calendarDisplayBox");
          const end = Math.min(shown(tp) ? tp.getBoundingClientRect().left : w.innerWidth,
            shown(area) ? area.getBoundingClientRect().left + area.clientLeft + area.clientWidth : Infinity);
          const watch = [list, tp].filter(Boolean);
          return { width: end - list.getBoundingClientRect().left, min: (parseFloat(cs.minWidth) || 0) + pad, watch, overflow: true };
        }
      }
      const docs = [tab?.chromeBrowser?.contentDocument, bd, d].filter(Boolean);
      for (const doc of docs) {
        for (const id of FLEX) {
          if (doc == d && MODE[id] && !MODE[id].includes(mode)) {
            continue;
          }
          const el = doc.getElementById(id);
          if (shown(el)) {
            const min = parseFloat(el.ownerDocument.defaultView.getComputedStyle(el).minWidth) || 0;
            return { width: el.getBoundingClientRect().width, min, watch: [el] };
          }
        }
      }
      return { watch: [] };
    };
    let later = null;
    // freier Platz des schrumpfenden Bereichs über seiner Mindestbreite (für das
    // automatische Einklappen); null, wenn es keinen gibt
    w.__mcLayoutSlack = () => {
      const { width, min } = measure();
      return width === undefined ? null : width - min;
    };
    const update = () => {
      try {
        // während einer Seitenleisten-Animation nicht rechnen: das Setzen am
        // Fenster würde jedes Bild das ganze Fenster neu gestalten (Ruckeln)
        if (d.getElementById("today-pane-panel")?.__mcAnimating || w.__mcSpacesAnimating) {
          w.clearTimeout(later);
          later = w.setTimeout(update, 350);
          return;
        }
        const { width, min, watch, overflow } = measure();
        const next = new Set(watch);
        for (const el of observed) {
          if (!next.has(el)) {
            ro.unobserve(el);
          }
        }
        for (const el of next) {
          if (!observed.has(el)) {
            ro.observe(el);
          }
        }
        observed = next;
        // ohne sichtbares Element keine Mindestbreite (nie innerWidth sperren)
        if (width === undefined) {
          root.style.removeProperty("min-width");
          return;
        }
        // (Kanban: der Platz kann kleiner als die Mindestbreite sein, dann wird das Fenster breiter)
        const slack = overflow ? width - min : Math.max(0, width - min);
        // nie unter 800 px (dann wäre schon die Toolbar zu eng)
        let value = Math.max(800, Math.round(w.innerWidth - slack));
        // Chat: Kontaktspalte + Chat-Knöpfe + kleinstes Suchfeld (40 px) + was
        // rechts der Suche liegt müssen nebeneinander passen
        if (tabmail?.currentTabInfo?.mode?.name == "chat") {
          const lp = d.getElementById("listPaneBox")?.getBoundingClientRect();
          const tb = d.getElementById("chat-view-toolbox")?.getBoundingClientRect();
          const s = d.querySelector('#unifiedToolbarContent > li[item-id="search-bar"]')?.getBoundingClientRect();
          if (lp?.width && tb?.width && s?.width) {
            value = Math.max(value, Math.ceil(lp.right + 12 + tb.width + 12 + 40 + (w.innerWidth - s.right)));
          }
        }
        // nie breiter als der Bildschirm: auf kleinen Bildschirmen (oder mit
        // Today-Pane) ließe sich das Fenster sonst nicht mehr einpassen
        const screenWidth = w.screen?.availWidth;
        if (screenWidth > 0) {
          value = Math.min(value, Math.max(800, screenWidth - (w.outerWidth - w.innerWidth)));
        }
        // nur bei echter Änderung schreiben (jedes Setzen gestaltet das Fenster neu)
        // (Kanban: schon 1 px zu wenig ließe die Tafel überlaufen)
        const less = value - (parseFloat(root.style.minWidth) || 0);
        if (Math.abs(less) >= 2 || overflow && less > 0) {
          root.style.minWidth = `${value}px`;
        }
        if (value > w.innerWidth + 1) {
          grow(value);
        }
      } catch (e) {
        log("min window width error", e);
      }
    };
    // Neue Ansicht braucht mehr Platz, als das Fenster hat (z. B. Kanban nach
    // der schmalen Liste): breit genug machen und ganz im Bildschirm halten.
    // macOS verbreitert das Fenster durch die Mindestbreite selbst, aber nur
    // nach rechts – am rechten Rand lief es aus dem Bild. Nur im normalen
    // Fensterzustand (maximiert/Vollbild nichts tun), nicht unter Linux (siehe
    // fitScreen), und ein Fenster, das schon über den Rand ragte, bleibt stehen
    let growLater = null;
    const grow = value => {
      if (Services.appinfo.OS == "Linux" || w.windowState != w.STATE_NORMAL || w.fullScreen || !w.screen?.availWidth) {
        return;
      }
      const end = w.screen.availLeft + w.screen.availWidth;
      const inside = w.screenX + w.outerWidth <= end + 2;
      w.clearTimeout(growLater);
      growLater = w.setTimeout(() => {
        try {
          if (w.windowState != w.STATE_NORMAL || w.fullScreen) {
            return;
          }
          const outer = w.outerWidth + Math.max(0, value - w.innerWidth);
          const x = inside ? Math.max(w.screen.availLeft, Math.min(w.screenX, end - outer)) : w.screenX;
          if (x != w.screenX) {
            w.moveTo(x, w.screenY);
          }
          if (outer > w.outerWidth) {
            w.resizeTo(outer, w.outerHeight);
          }
        } catch (e) {
          log("grow window error", e);
        }
      }, 250);
    };
    const onTab = () => w.setTimeout(update, 300);
    tabmail?.tabContainer?.addEventListener("TabSelect", onTab);
    w.addEventListener("resize", update);
    // Fenster nie breiter als der Bildschirm (z. B. nach Doppelklick auf die
    // Titelleiste): auf die verfügbare Breite zurück und ganz ins Bild.
    // Nur am Mac: unter Linux zählt outerWidth unter Wayland den Schatten der
    // Fensterdekoration mit (+48 px), w.screen ist nicht sicher der Bildschirm
    // des Fensters, und Tiling-Fenstermanager setzen die Größe selbst; unter
    // Windows sprang ein über zwei Bildschirme gezogenes Fenster zurück
    let fitLater = null;
    const fitScreen = () => {
      if (Services.appinfo.OS != "Darwin") {
        return;
      }
      w.clearTimeout(fitLater);
      fitLater = w.setTimeout(() => {
        try {
          const sc = w.screen;
          // maximiert ist das Fenster unter Windows um die unsichtbaren Ränder
          // breiter als der Bildschirm (+16 px) – das ist richtig so, sonst
          // höbe resizeTo() das Maximieren gleich wieder auf
          if (!sc?.availWidth || w.windowState == w.STATE_FULLSCREEN || w.windowState == w.STATE_MAXIMIZED || w.fullScreen) {
            return;
          }
          if (w.outerWidth <= sc.availWidth + 2) {
            return;
          }
          update();
          w.resizeTo(sc.availWidth, w.outerHeight);
          w.moveTo(sc.availLeft, w.screenY);
        } catch (e) {
          log("fit screen error", e);
        }
      }, 250);
    };
    w.addEventListener("resize", fitScreen);
    w.addEventListener("sizemodechange", fitScreen);
    const timer = w.setTimeout(update, 2000);
    this.restorers.push(() => {
      ro.disconnect();
      w.clearTimeout(timer);
      w.clearTimeout(fitLater);
      w.clearTimeout(growLater);
      tabmail?.tabContainer?.removeEventListener("TabSelect", onTab);
      w.removeEventListener("resize", update);
      w.removeEventListener("resize", fitScreen);
      w.removeEventListener("sizemodechange", fitScreen);
      root.style.removeProperty("min-width");
    });
  }

  // Restorer, der nur so lange lebt wie sein (Inhalts-)Fenster: beim Schließen
  // verworfen – sonst hielte this.restorers das tote Fenster bis zum Beenden fest
  addWinRestorer(win, fn) {
    this.restorers.push(fn);
    if (!win) {
      return;
    }
    let set = this.winRestorers.get(win);
    if (!set) {
      set = new Set();
      this.winRestorers.set(win, set);
      win.addEventListener("unload", () => {
        this.winRestorers.delete(win);
        this.restorers = this.restorers.filter(f => !set.has(f));
      }, { once: true });
    }
    set.add(fn);
  }

  // UxPoQ: ab 100 ungelesenen zeigt der Zähler „99+“ (Merkmal mc-many, Rest in userChrome.css)
  hookChatBadge(w) {
    const button = w.document.getElementById("chatButton");
    const badge = button?.querySelector(".spaces-badge-container");
    if (!badge) {
      return;
    }
    const sync = () => {
      let count = 0;
      try {
        count = JSON.parse(badge.getAttribute("data-l10n-args") || "{}").count ?? Number(badge.textContent);
      } catch {
        count = Number(badge.textContent);
      }
      button.toggleAttribute("mc-many", chatBadgeMany(count));
    };
    const observer = new w.MutationObserver(sync);
    observer.observe(badge, { attributes: true, childList: true, characterData: true, subtree: true });
    sync();
    this.addWinRestorer(w, () => {
      observer.disconnect();
      button.removeAttribute("mc-many");
    });
  }

  // Löschtaste auf eigenen Bedienelementen abbrechen (strayDeleteKey), je Dokument einmal: Hauptfenster
  // und jeder Mail-Tab. Nur preventDefault, kein stopPropagation: eigene Hörer (Zeitfeld) bekommen die Taste weiter
  hookStrayDelete(win) {
    const onKey = event => {
      if (strayDeleteKey(event)) {
        event.preventDefault();
      }
    };
    win.addEventListener("keydown", onKey, true);
    this.addWinRestorer(win, () => win.removeEventListener("keydown", onKey, true));
  }

  watchMainWindow(w) {
    if (this.mainWindows.has(w)) {
      return;
    }
    this.mainWindows.add(w);
    ToolbarStart.begin(w); // vor den Knöpfen: Symbolleiste erst zeigen, wenn ihre Stelle feststeht
    try {
      installDialogBox(w, { push: fn => this.addWinRestorer(w, fn) });
    } catch (e) {
      log("dialog box error", e);
    }
    // je Fenster (nicht am gemeinsamen Enhancer, sonst wirkt der Knopf im zuletzt
    // geöffneten Fenster): Tooltip des Seitenleisten-Knopfs und „+“ der Today-Pane
    let sidebarTip = null;
    let newPopup = null;
    this.hookMinWindowWidth(w);
    this.hookStrayDelete(w);
    this.hookChatBadge(w);
    // Balken und Text unten in der Seitenleiste: Quelle Mail und Listenkopf (statusbaustein.js)
    try {
      statusAnmelden(w, fn => this.addWinRestorer(w, fn));
    } catch (e) {
      log("status piece error", e);
    }
    // Leerer Chat: Thunderbird fokussiert den Standardknopf („Get started“)
    // per Skript, Gecko zeigt dann dauerhaft den Fokusring – Fokus behalten
    // (Return löst ihn aus), den Ring aber nur bei Tastaturbedienung zeigen
    const ch = w.chatHandler;
    if (ch && typeof ch._updateFocus == "function" && !ch.__mcFocusHooked) {
      const origFocus = ch._updateFocus;
      ch._updateFocus = function (...args) {
        const res = origFocus.apply(this, args);
        const el = w.document.activeElement;
        if (el?.matches?.(".im-placeholder-screen button") && el.matches(":focus-visible")) {
          el.blur();
          el.focus({ focusVisible: false });
        }
        return res;
      };
      ch.__mcFocusHooked = true;
      this.restorers.push(() => {
        ch._updateFocus = origFocus;
        delete ch.__mcFocusHooked;
      });
    }
    log("main window", { tabs: w.document.getElementById("tabmail")?.tabInfo?.length ?? null });
    // Attribut „mc-mail“ am Hauptfenster, solange ein Mail-Tab vorne ist –
    // userChrome.css färbt Toolbar- und Tab-Leiste nur dann wie Apple Mail.
    // Rechte Kante der Seitenleiste in den übrigen Bereichen (Kalender,
    // Aufgaben, Adressbuch, Chat, Einstellungen) relativ zur Toolbar-Zeile:
    // userChrome.css färbt damit die Zeile darüber im Seitenleisten-Grau.
    const SIDEBARS = {
      calendar: () => w.document.getElementById("calSidebar"),
      tasks: () => w.document.getElementById("calSidebar"),
      chat: () => w.document.getElementById("listPaneBox"),
      addressBookTab: tab => tab.browser?.contentDocument?.getElementById("booksPane"),
      // (die animierte Leiste selbst – ihr Inhalt behält beim Ein-/Ausblenden
      // seine volle Breite)
      preferencesTab: tab => {
        const doc = tab.browser?.contentDocument;
        return doc?.getElementById("pref-category-box") || doc?.getElementById("categories");
      },
      contentTab: tab => {
        const doc = tab.browser?.contentDocument;
        const url = doc?.documentURI || "";
        return url.startsWith("about:addons") ? doc.getElementById("sidebar")
          : url.startsWith("about:accountsettings") ? doc.getElementById("accountTreeBox")
          : null;
      },
    };
    // Bereiche-Leiste ausgeblendet: Thunderbird zeigt unten links einen Knopf zum
    // Einblenden – die Statusleiste beginnt dann rechts davon statt darunter
    const updateStatusMin = () => {
      const d = w.document;
      const status = d.getElementById("status-bar");
      const reveal = d.getElementById("spacesToolbarReveal");
      if (!status) {
        return;
      }
      const sr = status.getBoundingClientRect();
      // Thunderbirds Knopf, wenn er über der Statusleiste liegt
      const min = [reveal].reduce((m, b) => {
        const rr = b && !b.hidden ? b.getBoundingClientRect() : null;
        return rr?.width && rr.bottom > sr.top && rr.top < sr.bottom ? Math.max(m, Math.round(rr.right - sr.left + 8)) : m;
      }, 0);
      setVar(status, "--mc-status-min", `${Math.max(0, min)}px`);
    };
    this.statusMinUpdaters ??= new Set();
    this.statusMinUpdaters.add(updateStatusMin);
    // gemeinsame Listen am Enhancer: ein geschlossenes Hauptfenster trägt sich
    // gleich aus, nicht erst beim Deaktivieren (hielte sonst das tote Fenster fest)
    w.addEventListener("unload", () => this.statusMinUpdaters?.delete(updateStatusMin), { once: true });
    this.restorers.push(() => {
      this.statusMinUpdaters?.delete(updateStatusMin);
      const status = w.document.getElementById("status-bar");
      status?.style.removeProperty("--mc-status-min");
      status?.style.removeProperty("--mc-status-side");
    });
    // Wachstum der Seitenleiste nach dem ersten Bild mit Breite (Add-ons,
    // Kontoeinstellungen; Board PnQWA) im Rest des 5-s-Fensters beobachten;
    // abgemeldet nach Ablauf, beim Tabwechsel, beim Schließen des Tabs bzw.
    // der Seite, des Fensters und beim Deaktivieren (kein Leck)
    const sideGrowStops = new Set();
    w.addEventListener("unload", () => [...sideGrowStops].forEach(s => s()), { once: true });
    this.restorers.push(() => [...sideGrowStops].forEach(s => s()));
    const watchSideGrow = (tab, el, ms) => {
      tab.__mcSideGrowStop?.();
      const page = el.ownerDocument.defaultView;
      const tabs = w.document.getElementById("tabmail")?.tabContainer;
      // (irgendein Tab schließt: aufhören genügt, es ist nur der Rest des Fensters)
      const onClose = () => stop();
      const onSelect = () => w.document.getElementById("tabmail")?.currentTabInfo != tab && stop();
      const stop = sideGrowWatch(el, {
        MO: page.MutationObserver,
        later: (fn, t) => w.setTimeout(fn, t),
        cancel: id => w.clearTimeout(id),
        ms,
        width: e => rectOf(e)?.width || 0,
        alive: () => !w.closed && w.document.getElementById("tabmail")?.currentTabInfo == tab,
        onChange: () => updateSideEdge(),
        onStop: () => {
          sideGrowStops.delete(stop);
          page.removeEventListener("pagehide", onClose);
          tabs?.removeEventListener("TabSelect", onSelect);
          tabs?.removeEventListener("TabClose", onClose);
          if (tab.__mcSideGrowStop == stop) {
            delete tab.__mcSideGrowStop;
          }
        },
      });
      sideGrowStops.add(stop);
      tab.__mcSideGrowStop = stop;
      page.addEventListener("pagehide", onClose);
      tabs?.addEventListener("TabSelect", onSelect);
      tabs?.addEventListener("TabClose", onClose);
    };
    // sobald die Seitenleiste der Seite Breite hat, einmal ausrichten; endet
    // beim Tabwechsel, wenn die Seite fertig geladen ist und keine Seitenleiste
    // hat, spätestens nach 5 s. Solange es die Leiste noch nicht gibt, je Bild
    // nachsehen; gibt es sie schon ohne Breite (noch nicht aufgebaut oder
    // eingeklappt), meldet ein Größenbeobachter die Breite im selben Bild –
    // sonst liefe die Abfrage bei eingeklappter Leiste 5 s lang in jedem Bild
    // (Plan Prüfzeit Nr. 5b, nachgereicht 21.12.2026 mit eigener Prüfung)
    const awaitSidebar = tab => {
      if (tab.__mcSideWait) {
        return;
      }
      tab.__mcSideWait = true;
      const t0 = Date.now();
      let ro = null, timer = 0;
      const done = () => {
        ro?.disconnect();
        ro = null;
        w.clearTimeout(timer);
        tab.browser?.removeEventListener("load", reload, true);
        delete tab.__mcSideWait;
      };
      const away = () => w.closed || w.document.getElementById("tabmail")?.currentTabInfo != tab || Date.now() - t0 > 5000;
      const ready = el => {
        if (!el || !rectOf(el)?.width) {
          return false;
        }
        done();
        updateSideEdge();
        // Add-ons/Kontoeinstellungen: die Leiste kann ein Bild später noch
        // wachsen (Board PnQWA) – bis zum Ende des Fensters beobachten
        if (tab.mode?.name == "contentTab") {
          watchSideGrow(tab, el, 5000 - (Date.now() - t0));
        }
        return true;
      };
      // Seite neu geladen, während der Beobachter an der alten Leiste hängt: wieder je Bild nachsehen
      const reload = () => {
        if (ro) {
          ro.disconnect();
          ro = null;
          w.clearTimeout(timer);
          w.requestAnimationFrame(poll);
        }
      };
      const poll = () => {
        if (away()) {
          return done();
        }
        const el = SIDEBARS[tab.mode?.name]?.(tab);
        if (ready(el)) {
          return;
        }
        const doc = tab.browser?.contentDocument;
        if (!el && doc?.readyState == "complete" && doc.documentURI != "about:blank") {
          return done();
        }
        if (el) {
          ro = new el.ownerDocument.defaultView.ResizeObserver(() => {
            if (away()) {
              done();
            } else {
              ready(el);
            }
          });
          ro.observe(el);
          tab.browser?.addEventListener("load", reload, true);
          // (Ende wie bisher nach 5 s; Zeitgeber statt Abfrage je Bild)
          timer = w.setTimeout(done, Math.max(0, 5000 - (Date.now() - t0)));
          return;
        }
        w.requestAnimationFrame(poll);
      };
      w.requestAnimationFrame(poll);
    };
    const updateSideEdgeLayout = () => {
      // während die Bereiche-Leiste animiert, nichts ans Fenster schreiben –
      // jede Variable dort kostet ein komplettes Neuberechnen (25–40 ms);
      // am Ende der Animation wird einmal ausgerichtet; die schwebende
      // Seitenleiste (Dia 3/4) verschiebt nichts – Kanten bleiben stehen
      if ((w.__mcSpacesAnimating && !w.__mcDry) || w.__mcSideFloat) {
        return;
      }
      const d = w.document;
      const tab = d.getElementById("tabmail")?.currentTabInfo;
      // Aufgaben, während die Today-Pane gleitet: Kanten stehen schon am
      // Endplatz (zu Beginn der Animation einmal gerechnet) – nachmessen
      // hinter der gleitenden Pane ließe „+“ und Suchfeld mitwandern und am
      // Ende zurückspringen
      const tpPanel = d.getElementById("today-pane-panel");
      if (tab?.mode?.name == "tasks" && tpPanel?.__mcSliding && !tpPanel.__mcEdgeNow) {
        return;
      }
      const el = SIDEBARS[tab?.mode?.name]?.(tab);
      const row = d.getElementById("unifiedToolbarContainer");
      // Seite im eigenen Browser (Einstellungen, Adressbuch …) noch nicht
      // aufgebaut: nachmessen, sobald ihre Seitenleiste steht – sonst fehlte das
      // Grau über und unter ihr bis zum nächsten Zeitgeber (bis 1,2 s weiß)
      if (tab?.browser && ["preferencesTab", "addressBookTab", "contentTab"].includes(tab.mode?.name) && (!el || !rectOf(el)?.width)) {
        awaitSidebar(tab);
      }
      if (!el || !row) {
        barTarget(d).style.removeProperty("--mc-side-right");
        d.getElementById("status-bar")?.style.removeProperty("--mc-status-side");
        updateStatusMin();
        // Tabs ohne eigene Seitenleiste (globale Suche, sonstige Inhalts-Tabs):
        // Abstandhalter nicht auf dem Wert des zuletzt besuchten Bereichs
        // lassen – Knöpfe und Suchfeld beginnen rechts vom Seitenleisten-Knopf
        // (gemessen nach dem Entfernen von --mc-side-right, also an seinem
        // Platz in diesem Tab)
        const content = row && d.getElementById("unifiedToolbarContent");
        const first = leadSpacer(content) || content;
        const pinned = rectOf(d.getElementById("spacesPinnedButton"));
        if (first && pinned?.width) {
          const start = rectOf(first).left;
          setBarVar(d, "--mc-tab-offset", `${Math.max(0, Math.round(pinned.right + 12 - start))}px`);
        }
        d.documentElement.removeAttribute("mc-search-wide");
        return;
      }
      // blenden die Knöpfe links vom offenen Suchfeld aus (Kalender, Chat; Urb0c)?
      let searchWide = false;
      const inContent = el.ownerDocument != d;
      const shift = inContent ? rectOf(tab.browser).left : 0;
      const r = rectOf(el);
      const rowLeft = rectOf(row).left;
      const right = r.width ? shift + r.right - rowLeft : 0;
      setBarVar(d, "--mc-side-right", `${Math.max(0, Math.round(right))}px`);
      // Statusleiste wie in der Mail: Inhalt (Online-Symbol …) beginnt rechts der
      // Seitenleiste dieses Bereichs statt am Fensterrand
      const status = d.getElementById("status-bar");
      if (status && tab.mode.name != "mail3PaneTab") {
        const sl = rectOf(status).left;
        setVar(status, "--mc-status-side", `${Math.max(0, Math.round(r.width ? shift + r.right - sl : 0))}px`);
      }
      updateStatusMin();
      // Wo die Knöpfe beginnen (erster Abstandhalter der Toolbar): im
      // Adressbuch über der Kontaktkarte rechts der Liste – wie in der Mail
      // über der geöffneten Nachricht –, sonst neben der Seitenleiste.
      const content = d.getElementById("unifiedToolbarContent");
      // Bezug: erster Abstandhalter (davor liegen ausgeblendete Knöpfe anderer Bereiche)
      const start = rectOf(leadSpacer(content) || content)?.left ?? rowLeft;
      const areaLeft = shift + (r.width ? r.right : 0);
      let edge = areaLeft + 12;
      // erste Knöpfe in jedem Bereich an derselben Stelle wie in der Mail
      // (Kalender und Aufgaben: „+“ wie in Apple Kalender gleich rechts der
      // Seitenleiste)
      const ownEdge = tab.mode.name == "calendar";
      if (this.mcButtonsLeft && !ownEdge) {
        edge = this.mcButtonsLeft;
      }
      if (tab.mode.name == "addressBookTab") {
        const cards = el.ownerDocument.getElementById("cardsPane");
        // (beim Abschalten/Update wieder abmelden – sonst richtet die alte
        // Fassung bis zum Neustart weiter aus und kämpft mit der neuen)
        if (cards && cards.__mcObserver?.owner !== this) {
          const ro = new el.ownerDocument.defaultView.ResizeObserver(() => updateSideEdge());
          ro.observe(cards);
          ro.observe(el); // Adressbuchliste ein-/ausgeblendet: Kontaktliste rückt
          el.ownerDocument.getElementById("booksSplitter") && ro.observe(el.ownerDocument.getElementById("booksSplitter"));
          cards.__mcObserver = { owner: this, ro };
          // am Adressbuch-Fenster: beim Schließen des Tabs verworfen (hielte sonst
          // das geschlossene Adressbuch samt Kontaktliste bis zum Beenden fest)
          this.addWinRestorer(el.ownerDocument.defaultView, () => {
            ro.disconnect();
            delete cards.__mcObserver;
          });
        }
        // Kontaktliste so breit wie die Mailliste – dann passen Kopfzeile und
        // Knöpfe genau ins selbe Raster
        const shared = el.ownerDocument.getElementById("sharedSplitter");
        // Ziehen am Teiler im Adressbuch: flüssig (währenddessen nicht
        // angleichen), nur so weit, dass Knöpfe und Suche Platz haben; die
        // neue Breite gilt danach auch für die Mailliste
        if (shared && !shared.__mcHooked && typeof shared._updateSize == "function") {
          shared.__mcHooked = true;
          const origUpdate = shared._updateSize;
          shared._updateSize = function (size) {
            const c = rectOf(cards);
            const b = rectOf(tab.browser);
            // (ohne Wert – beim Loslassen – nur die tatsächliche Größe übernehmen)
            if (typeof size == "number" && c && b) {
              const maxRight = rectOf(row).right - toolbarNeed(d);
              // nur am Wachsen hindern – nie unter die jetzige Breite drücken,
              // sonst springen Liste und Kontaktfoto beim Anfassen des Teilers
              size = Math.min(size, Math.max(160, Math.round(c.width), maxRight - (b.left + c.left)));
            }
            return origUpdate.call(this, size);
          };
          const onResizing = () => (shared.__mcDragging = true);
          const onResized = () => {
            if (!shared.__mcDragging) {
              return;
            }
            shared.__mcDragging = false;
            const c = rectOf(cards);
            const b = rectOf(tab.browser);
            if (c?.width && b) {
              this.mcListWidth = Math.round(c.width);
              this.mcButtonsLeft = b.left + c.right + 6;
              this.mcListPending = true; // die Mail übernimmt die Breite beim nächsten Anzeigen
            }
            updateSideEdge();
          };
          shared.addEventListener("splitter-resizing", onResizing);
          shared.addEventListener("splitter-resized", onResized);
          this.addWinRestorer(el.ownerDocument.defaultView, () => {
            shared._updateSize = origUpdate;
            shared.removeEventListener("splitter-resizing", onResizing);
            shared.removeEventListener("splitter-resized", onResized);
            delete shared.__mcHooked;
          });
        }
        // rechte Kante der Kontaktliste dort, wo in der Mail die Mailliste endet;
        // bei ausgeblendeter Adressbuchliste behält sie ihre Breite (wie die
        // Mailliste ohne Ordnerliste) – sonst wuchs sie um die frei gewordene
        // Spalte und das Fenster ließ sich nicht mehr schmaler machen
        const cl = rectOf(cards);
        // (nicht im Trockenlauf der Seitenleisten-Animation: der stellt den Endzustand nur zum Messen her – eine
        // Breite, die dort gesetzt wird, bliebe und ließe die Kontaktliste im ersten Bild um 260 px springen)
        if (this.mcButtonsLeft && shared && "width" in shared && !shared.__mcDragging && cl && !el.__mcShowing && !w.__mcDry) {
          // … aber nie so breit, dass die Kontaktdetails unter ihre Mindestbreite
          // kämen (mit Today-Pane ist das Adressbuch enger als die Mail – sonst
          // drückte das Raster die Adressbuchliste zusammen)
          const dp = el.ownerDocument.getElementById("detailsPane");
          const detailsMin = (dp && parseFloat(el.ownerDocument.defaultView.getComputedStyle(dp).minWidth)) || 0;
          const room = Math.floor(el.ownerDocument.documentElement.clientWidth - cl.left - detailsMin - 2);
          const books = el.ownerDocument.getElementById("booksPane");
          const booksHidden = !books || books.classList.contains("mc-side-hidden") || !rectOf(books)?.width;
          const want = Math.min(booksHidden && this.mcListWidth ? this.mcListWidth
            : Math.round(this.mcButtonsLeft - 6 - (shift + cl.left)), room);
          if (want >= 160 && Math.abs((shared.width || 0) - want) >= 1) {
            shared.width = want;
          }
        }
        const cr = rectOf(cards);
        if (cr?.width) {
          // Knöpfe nie über der Kontaktliste
          edge = Math.max(this.mcButtonsLeft ? edge : 0, shift + cr.right + 6);
          // (ungerundet: die Linie darüber setzt auf den Haarlinien-Rand der Liste auf)
          setBarVar(d, "--mc-ab-list-right", `${(shift + cr.right - rowLeft).toFixed(2)}px`);
        }
      }
      // Aufgaben wie die Mail: Kartenliste so breit wie die Mailliste (die Details
      // rechts nehmen den Rest), darüber Titel/Anzahl, Filter und „…“; die Knöpfe
      // beginnen rechts der Liste
      if (tab.mode.name == "tasks") {
        const side = d.documentElement.hasAttribute("mc-task-side");
        const details = d.getElementById("calendar-task-details-container");
        const taskList = d.documentElement.hasAttribute("mc-task-list") ? d.getElementById("mcTaskCards") : d.getElementById("calendar-task-tree");
        if (details?.__mcDragged) {
          // von Hand gezogen: diese Listenbreite gilt jetzt auch für Mail und Adressbuch
          delete details.__mcDragged;
          const lr0 = rectOf(taskList);
          if (lr0?.width) {
            this.mcListWidth = Math.round(lr0.width);
            this.mcButtonsLeft = lr0.right + 6;
            this.mcListPending = true;
          }
        }
        details?.setAttribute("data-mc-empty", tr("No Task Selected"));
        if (side && details && this.mcButtonsLeft && !details.__mcDragging) {
          const dr = rectOf(details);
          const lr = rectOf(taskList);
          // rechte Kante des Inhaltsbereichs (nicht der Details oder ihres Rahmens –
          // die wachsen mit der neuen Breite, das schaukelte sich auf)
          // (beim Ausblenden gilt schon das Endmaß: ohne Today-Pane)
          const tp = tpPanel?.__mcSliding == "out" ? null : rectOf(tpPanel);
          const right = Math.min(rectOf(d.getElementById("tabmail-container"))?.right || Infinity,
            tp?.width ? tp.left : Infinity, w.innerWidth);
          if (dr.width && lr?.width && right) {
            const splitW = Math.max(0, dr.left - lr.right);
            // wie die Mail: Liste so breit wie die Mailliste, die Details nehmen
            // den Rest – nie schmaler als ihre Knopfzeile (--mc-task-details-min)
            const want = Math.round(right - (this.mcButtonsLeft - 6) - splitW);
            const max = Math.round(right - lr.left - splitW - 280); // Liste mindestens 280 px
            const dmin = parseFloat(d.documentElement.style.getPropertyValue("--mc-task-details-min")) || 360;
            const width = Math.max(dmin, Math.min(want, max));
            if (Math.abs(dr.width - width) >= 1) {
              details.style.width = `${width}px`;
            }
          }
        }
        const lr = rectOf(taskList);
        const plus = [...d.querySelectorAll('#unifiedToolbarContent > li:is([item-id="new-task"], [item-id="new-event"])')]
          .find(li => rectOf(li).width);
        const pr = rectOf(plus?.querySelector("button"));
        let headRight;
        {
          if (side && lr?.width) {
            // (immer an der Liste, nicht am Platz der Mail-Knöpfe – beim Ziehen
            // des Teilers wird die Liste schmaler, „+“ und Aktionen folgen ihr)
            edge = lr.right + 6;
            headRight = lr.right;
            // Mindestbreite der Details: ihre Knopfzeile – „+“ samt dem Platz
            // der Aktionen rechts davon, Suchfeld als Lupe, was rechts der Suche
            // steht (Today-Knopf) und Innenabstand; darunter hält die
            // Mindestbreite des Fensters fest (Bezeichnungen nie gekürzt)
            const dr = rectOf(details);
            const pl = rectOf(plus);
            const search = d.querySelector('#unifiedToolbarContent > li[item-id="search-bar"]');
            const sr = rectOf(search);
            if (dr?.width && pl?.width && sr?.width) {
              const reserve = parseFloat(w.getComputedStyle(plus).marginInlineEnd) || 0;
              // (rechts der Suche bis zur Kante der Details, z. B. der Today-Knopf
              // bei geschlossener Today-Pane – nicht die Today-Pane selbst)
              // Rechte Kante der Details höchstens bis zur Kante des Inhaltsbereichs (wie oben bei ihrer Breite): Ragen
              // die Details über das Fenster hinaus, weil ihre Mindestbreite gerade zu groß ist, wuchs „tail“ mit dieser
              // Mindestbreite mit – jede Rechnung ergab die alte Mindestbreite plus einen festen Rest, sie lief in
              // engen Fenstern hoch (gemessen 1475 px bei 1200 px Fenster) und baute sich danach nur 191 px je
              // Nachmessen ab; nach dem Ausblenden der Today-Pane rückten Liste und „+“ so am Ende nach (Aufgaben
              // 1200 px im Einzellauf: macOS 2 px, Linux 6–7 px)
              const tpR = tpPanel?.__mcSliding == "out" ? null : rectOf(tpPanel);
              const kante = Math.min(dr.right, rectOf(d.getElementById("tabmail-container"))?.right || Infinity,
                tpR?.width ? tpR.left : Infinity, w.innerWidth);
              const tail = Math.max(0, kante - sr.right);
              // „+“ an seinem Platz an der Kante (Anfang = edge), nicht dort, wo es gerade steht: Ist die Zeile eng,
              // drückt das Suchfeld „+“ nach links, je nachdem, ob es gerade als Lupe festgehalten ist. Mit dem
              // gemessenen Platz hing die Mindestbreite daran (Suchfeld → „+“ → Mindestbreite → Kante der Liste →
              // Platz des Suchfelds → Lupe) und kam nicht zur Ruhe – die Vorberechnung beim Ausblenden der Today-Pane
              // endete auf einem anderen Maß als das Nachmessen danach, „+“, Aktionen und Suchfeld rückten am Ende nach
              // (Linux-CI, Aufgaben 1200 px: 7 bis 9 px)
              const plRight = edge + pl.width;
              // (mindestens 300 px wie beim Ziehen: Platz für die Knöpfe über der Aufgabe)
              const need = Math.max(300, Math.ceil(plRight + reserve - dr.left + 40 + tail + 6));
              if (Math.abs((parseFloat(d.documentElement.style.getPropertyValue("--mc-task-details-min")) || 0) - need) >= 1) {
                d.documentElement.style.setProperty("--mc-task-details-min", `${need}px`);
              }
            }
          } else {
            headRight = edge - 6;
          }
          // Kopf (Titel, Filter, „…“) endet immer vor dem „+“ und den Aktionen
          // rechts davon – auch wenn die Details bei schmalem Fenster unter die
          // Liste rutschen (dann galt sonst die alte, breitere Kante weiter)
          // (die Kapsel endet 8 px vor dieser Kante)
          if (pr?.width && pr.left - 2 < headRight) {
            headRight = pr.left - 2;
          }
          // Knöpfe der gewählten Aufgabe gleich rechts vom „+“ in der Toolbar-Zeile
          if (pr?.width) {
            setVar(d.getElementById("task-actions-toolbar"), "--mc-ta-left", `${Math.round(pr.right + 8)}px`);
          }
        }
        setBarVar(d, "--mc-task-list-right", `${Math.round(headRight - rowLeft)}px`);
        // Aktionen und Kopf richten sich nach dem gemessenen „+“ – das springt
        // erst mit dieser Rechnung an seinen Platz (z. B. beim Wechsel zwischen
        // „Details daneben“ und „darunter“): stand es woanders, im übernächsten
        // Bild noch einmal ausrichten (hört auf, sobald es still steht)
        const plusAt = `${side}:${Math.round(pr?.left ?? -1)}`;
        if (w.__mcPlusAt !== plusAt) {
          w.__mcPlusAt = plusAt;
          w.requestAnimationFrame(() => w.requestAnimationFrame(updateSideEdge));
        }
        // Haarlinie in der Toolbar-Zeile genau über dem Teiler zu den Details
        // (durchgehend vom oberen Rand bis unten)
        const split = rectOf(d.getElementById("calendar-task-view-splitter"));
        setBarVar(d, "--mc-task-line", split?.width ? `${Math.round(split.left - rowLeft)}px` : `${Math.round(headRight - rowLeft)}px`);
        d.documentElement.toggleAttribute("mc-task-table", !side);
      }
      const toggle = rectOf(d.getElementById("spacesPinnedButton"));
      if (toggle?.width) {
        edge = Math.max(edge, toggle.right + 12);
      }
      // Chat: Knöpfe und Suche dürfen sich nie überlagern – erst die Suche bis
      // 160 px kürzen, dann die Knöpfe nach links rücken (höchstens bis neben
      // die Kontaktspalte), zuletzt die Suche bis 40 px kürzen (das Suchfeld
      // steht rechtsbündig, seine rechte Kante bleibt beim Kürzen stehen)
      if (tab.mode.name == "chat") {
        const tb = rectOf(d.getElementById("chat-view-toolbox"));
        const sLi = d.querySelector('#unifiedToolbarContent > li[item-id="search-bar"]');
        const s = rectOf(sLi);
        if (tb?.width && s?.width) {
          const sideEdge = Math.max(shift + (r.width ? r.right : 0) + 12, toggle?.width ? toggle.right + 12 : 0);
          // (das Suchfeld ist höchstens so breit wie sein Text, oft unter 160 px)
          const sWant = Math.min(160, parseFloat(sLi.style.getPropertyValue("--mc-search-fit")) || 160);
          edge = Math.max(sideEdge, Math.min(edge, s.right - 12 - sWant - tb.width));
          // per Klick geöffnet (mc-search-open) wächst das Feld bei festem rechtem Ende auf seine offene Breite;
          // reicht die Lücke nicht, blenden die Chat-Knöpfe aus, statt dass sie rücken oder überdeckt werden (Urb0c)
          const room = Math.max(40, Math.floor(s.right - (edge + tb.width) - 12));
          const need = sLi.hasAttribute("mc-search-open") ? searchOpenWidth(parseFloat(sLi.style.getPropertyValue("--mc-search-fit")),
            !!sLi.querySelector("global-search-bar[mc-caps]")) : 0;
          setBarVar(d, "--mc-chat-search-max", `${Math.max(room, need)}px`);
          searchWide = room < need;
        }
      }
      setBarVar(d, "--mc-tab-offset", `${Math.max(0, Math.round(edge - start))}px`);
      // dieselbe Kante im Fenster und die Toolbar-Zeile – für Leisten, die
      // in diese Zeile verlegt werden (Chat)
      const rr = rectOf(row);
      // nur an den Leisten, die in die Toolbar-Zeile verlegt werden
      const rowVar = (name, value) => {
        for (const id of ["chat-view-toolbox", "viewToggle", "task-addition-box", "task-actions-toolbar"]) {
          setVar(d.getElementById(id), name, value);
        }
      };
      rowVar("--mc-caption-w", `${captionWidth(d)}px`);
      // Fensterknöpfe links (Linux): ≡, Seitenleisten-Knopf und Toolbar halten ihren Platz frei (GitHub #92)
      syncCaptionStart(d);
      // Minikalender der Today-Pane so breit wie der in der Kalenderleiste
      const calMm = d.getElementById("calMinimonth");
      if (calMm?.offsetWidth) {
        setVar(d.getElementById("today-minimonth"), "--mc-mm-w", `${calMm.offsetWidth}px`);
      }
      rowVar("--mc-tab-left", `${Math.round(edge)}px`);
      // Kalender: linke Kante der Kalenderfläche (rechte Kante der Seitenleiste, ausgeblendet 0) für die mittige
      // Ansichtskapsel – anders als --mc-tab-left nie an den Seitenleisten-Knopf gebunden, gleitet daher beim
      // Ein-/Ausblenden stetig bis zur Fenstermitte (vorher sprang die Kapsel am Ende bzw. Anfang um die halbe
      // Breite der Leiste)
      setVar(d.getElementById("viewToggle"), "--mc-cal-area-left", `${Math.max(0, Math.round(areaLeft))}px`);
      // linke Kante des Suchfelds: der Hinweis „schreibgeschützter Kalender“
      // in der Toolbar-Zeile endet davor
      const sb = rectOf(d.querySelector('#unifiedToolbarContent > li[item-id="search-bar"]:not([hidden])'));
      if (sb?.width) {
        rowVar("--mc-search-left", `${Math.round(sb.left)}px`);
        // Aufgaben: der Hinweis endet vor den Knöpfen der Aufgabe (stehen vor dem Suchfeld)
        const ta = tab.mode.name == "tasks" ? rectOf(d.getElementById("task-actions-toolbar")) : null;
        if (ta?.width) {
          setVar(d.getElementById("task-addition-box"), "--mc-search-left", `${Math.round(ta.left)}px`);
        }
      }
      rowVar("--mc-row-top", `${Math.round(rr.top)}px`);
      rowVar("--mc-row-h", `${Math.round(rr.height)}px`);
      const toggle2 = d.getElementById("viewToggle");
      if (toggle2?.offsetWidth) {
        setVar(toggle2, "--mc-toggle-half", `${Math.ceil(toggle2.offsetWidth / 2)}px`);
        // Suchfeld im Kalender nie unter der mittigen Umschaltung (Windows:
        // Fenstertasten und ≡-Menü nehmen rechts Platz weg)
        const sLi = d.querySelector('#unifiedToolbarContent > li[item-id="search-bar"]');
        const search = rectOf(sLi);
        if (search?.width) {
          const tr = rectOf(toggle2);
          // per Klick geöffnet wächst das Feld bei festem rechtem Ende auf seine offene Breite; reicht die Lücke
          // nicht, blendet die Umschaltung aus (sie bleibt messbar, visibility), nichts rückt (Urb0c)
          const room = Math.max(40, Math.floor(search.right - tr.right - 12));
          const need = sLi.hasAttribute("mc-search-open") ? searchOpenWidth(parseFloat(sLi.style.getPropertyValue("--mc-search-fit")),
            !!sLi.querySelector("global-search-bar[mc-caps]")) : 0;
          setBarVar(d, "--mc-cal-search-max", `${Math.max(room, need)}px`);
          searchWide ||= tab.mode.name == "calendar" && room < need;
        }
      }
      // in allen anderen Bereichen weicht nichts dem Suchfeld
      d.documentElement.toggleAttribute("mc-search-wide", searchWide);
    };
    // Mindestbreite des Fensters in der Mail im eigenen Tab: so breit, dass rechts
    // vom Seitenleisten-Knopf die Pillen, die nie weichen (Abrufen + Verfassen),
    // „»“ und das Suchfeld als Lupe Platz haben – ohne Ordner- und Mailliste
    // ließ sich das Fenster sonst so schmal machen, dass Knöpfe aus der Zeile
    // ragten bzw. über dem Seitenleisten-Knopf lagen (in der Mailansicht mit
    // Listen ist das Fenster durch deren Mindestbreiten ohnehin breiter)
    const fitMailWindow = mode => {
      const root = w.document.documentElement;
      if (mode != "mailMessageTab") {
        if (w.__mcMinWidth) {
          root.style.removeProperty("min-width");
          delete w.__mcMinWidth;
        }
        return;
      }
      const content = w.document.getElementById("unifiedToolbarContent");
      const pinned = rectOf(w.document.getElementById("spacesPinnedButton"));
      const left = pinned?.width ? pinned.right + 12 : rectOf(content)?.left || 0;
      const need = Math.ceil(left + toolbarNeed(w.document, true, 40));
      if (need > 200 && need != w.__mcMinWidth) {
        w.__mcMinWidth = need;
        root.style.setProperty("min-width", `${need}px`);
      }
      // schon schmaler (z. B. zuvor in einem anderen Bereich verkleinert): verbreitern
      if (w.__mcMinWidth && w.innerWidth < w.__mcMinWidth && w.windowState == w.STATE_NORMAL) {
        w.resizeBy(w.__mcMinWidth - w.innerWidth, 0);
      }
    };
    this.restorers.push(() => clearCaptionStart(w.document));
    this.restorers.push(() => w.document.documentElement.removeAttribute("mc-search-wide"));
    this.restorers.push(() => {
      if (w.__mcMinWidth) {
        w.document.documentElement.style.removeProperty("min-width");
        delete w.__mcMinWidth;
      }
    });
    // Überlauf der Toolbar in den übrigen Bereichen (die Mailansicht misst an
    // der Listenkante selbst, siehe squeezeToolbar im Mail-Layout)
    const squeezeSpace = () => {
      const d = w.document;
      const tpPanel = d.getElementById("today-pane-panel");
      // Ausnahme: die Vorberechnung der Endlage zu Beginn des Gleitens der Today-Pane (__mcEdgeNow, animateTodayPane)
      // – ohne sie wurde in Aufgaben erst nach dem letzten Bild eingeklappt bzw. aufgeklappt, und das Suchfeld sprang
      // dann von der Lupe auf volle Breite (Ausblenden, 1200 px: 84 px)
      if (w.__mcSpacesAnimating || (tpPanel?.__mcAnimating || tpPanel?.__mcSliding) && !tpPanel.__mcEdgeNow) {
        return;
      }
      const mode = d.getElementById("tabmail")?.currentTabInfo?.mode?.name;
      fitMailWindow(mode);
      if (mode == "mail3PaneTab") {
        return;
      }
      if (!OVERFLOW_TABS.includes(mode)) {
        squeezeToolbar(d, () => true);
        return;
      }
      const content = d.getElementById("unifiedToolbarContent");
      if (!content) {
        return;
      }
      const search = content.querySelector(':scope > li[item-id="search-bar"]');
      squeezeToolbar(d, () => {
        const right = rectOf(content).right - (parseFloat(w.getComputedStyle(content).paddingInlineEnd) || 0) + 1;
        return [...content.children].every(li => {
          const r = rectOf(li);
          return li.getAttribute("item-id") == "spacer" || !r?.width || r.right <= right;
        }) && !searchLackOf(content, search);
      });
    };
    const updateSideEdge = () => {
      // (wächst oder schrumpft das Suchfeld gerade, sind die Knöpfe nur verschoben: glideSearch misst am Ende nach)
      if (w.__mcSideFloat || w.__mcSearchGliding) {
        return;
      }
      updateSideEdgeLayout();
      try {
        squeezeSpace();
      } catch (e) {
        log("toolbar overflow error", e);
      }
    };
    this.restorers.push(() => removeOverflowButton(w.document));
    // Suchfeld, das nur noch die Lupe ist: ein Klick darauf (bzw. der Fokus,
    // z. B. mit ⌘K) öffnet es wie in Apple Mail auf Lupe + Platzhalter, dafür
    // weichen Pillen ins Menü „»“ (squeezeToolbar), alles in einer Bewegung
    // (glideSearch). Verliert es leer den Fokus, wird es ebenso wieder die
    // Lupe; solange eine Suche läuft, bleibt es offen (Maintainer 13.12.2026).
    // Vorher blieb es 40 px schmal, man tippte unsichtbar hinein (GitHub #67)
    const searchLiOf = e => e.target?.closest?.('#unifiedToolbarContent > li[item-id="search-bar"]');
    // Leiste neu rechnen, bis sie still steht: ein Durchgang führt den Abstand
    // nach „Verfassen“ erst teilweise nach (wie offsetsNow beim Gleiten der
    // Today-Pane) – der Rest käme sonst erst nach der Bewegung und spränge
    const relayoutToolbar = () => {
      const content = w.document.getElementById("unifiedToolbarContent");
      for (let i = 0, before = null; i < 4; i++) {
        this.sideEdgeUpdaters?.forEach(fn => fn());
        this.offsetUpdaters?.forEach(fn => fn());
        const now = [...(content?.children || [])].map(li => Math.round(rectOf(li).left)).join();
        if (now == before) {
          break;
        }
        before = now;
      }
    };
    // Darf sich das Feld öffnen? In der Mail, wenn es wegen weichender Pillen die Lupe ist; in Kalender und Chat,
    // wenn es schmaler ist als offen: dort blenden dafür die Knöpfe links daneben aus (mc-search-wide, Urb0c)
    const searchMayOpen = li => searchOpens(w.document) ? !!li.parentNode?.hasAttribute("mc-search-lupe")
      : searchLack(rectOf(li)?.width || 0, true, false, parseFloat(li.style.getPropertyValue("--mc-search-fit")),
        !!li.querySelector("global-search-bar[mc-caps]")) > 0;
    const openSearch = e => {
      const li = searchLiOf(e);
      if (!li || li.hasAttribute("mc-search-open") || !searchMayOpen(li)) {
        return;
      }
      // schwebt die Seitenleiste (⌘K, während sie offen ist), steht die Leiste oben still und das Feld bliebe 40 px
      // schmal, auch danach: erst sie wegschicken, floatCleanup öffnet das Feld dann über settleSearch
      if (w.__mcSideFloat) {
        // (der Fokusring kommt erst mit dem Wachsen, sonst blitzte er so lange um die Lupe auf)
        const bar = li.querySelector("global-search-bar");
        bar?.setAttribute("mc-growing", "");
        bar?.style.setProperty("--mc-search-ring", "0%");
        w.__mcSideFloatEnd?.();
        return;
      }
      glideSearch(w, () => li.setAttribute("mc-search-open", ""), relayoutToolbar, 250);
      // (die Lupe ist ein Knopf im Feld – der Klick soll ins Textfeld führen)
      const input = searchInputOf(li);
      if (input && input.getRootNode().activeElement != input) {
        input.focus();
      }
    };
    // offenes Feld wieder zur Lupe, wenn es leer ist und den Fokus nicht hat;
    // Lupe öffnen, wenn ohne Klick eine Suche beginnt („Mails von …“ einer
    // Kontaktkarte, Rückkehr in die Mail mit laufender Suche)
    // (erst nach dem Fokuswechsel: innerhalb des Felds wandert er nur)
    // afterFloat: die schwebende Seitenleiste ist weg, der Fokus kam schon vorher ins Feld
    const settleSearch = (afterFloat = false) => w.setTimeout(() => {
      const li = w.document.querySelector('#unifiedToolbarContent > li[item-id="search-bar"]');
      if (!li || w.__mcSideFloat) {
        return;
      }
      if (afterFloat) {
        const bar = li.querySelector("global-search-bar");
        bar?.removeAttribute("mc-growing");
        bar?.style.removeProperty("--mc-search-ring");
      }
      const open = li.hasAttribute("mc-search-open"), busy = searchBusy(li) || afterFloat && li.matches(":focus-within");
      if (open && !busy && !li.matches(":focus-within")) {
        glideSearch(w, () => li.removeAttribute("mc-search-open"), relayoutToolbar, 200);
      } else if (!open && busy && searchMayOpen(li)) {
        glideSearch(w, () => li.setAttribute("mc-search-open", ""), relayoutToolbar, 250);
      }
    }, 0);
    const closeSearch = e => {
      if (searchLiOf(e)?.hasAttribute("mc-search-open")) {
        settleSearch();
      }
    };
    w.__mcSearchSettle = settleSearch;
    w.__mcSearchGlide = change => glideSearch(w, change, relayoutToolbar, 250);
    // Bereichswechsel mitten in der Bewegung: sofort ans Ende
    const stopGlide = () => w.__mcSearchGlideStop?.();
    const tabBar = w.document.getElementById("tabmail")?.tabContainer;
    tabBar?.addEventListener("TabSelect", stopGlide);
    w.document.addEventListener("click", openSearch, true);
    w.document.addEventListener("focusin", openSearch, true);
    // (auch beim Tippen: lag der Fokus schon im Feld, als es zur Lupe wurde,
    // oder kam kein focusin, tippte man sonst in 40 px, und eine Kapsel der
    // Vorschläge stünde außerhalb des Felds)
    w.document.addEventListener("input", openSearch, true);
    w.document.addEventListener("focusout", closeSearch, true);
    this.restorers.push(() => {
      w.document.removeEventListener("click", openSearch, true);
      w.document.removeEventListener("focusin", openSearch, true);
      w.document.removeEventListener("input", openSearch, true);
      w.document.removeEventListener("focusout", closeSearch, true);
      tabBar?.removeEventListener("TabSelect", stopGlide);
      w.__mcSearchGlideStop?.(false);
      delete w.__mcSearchSettle;
      delete w.__mcSearchGlide;
      w.document.querySelector("#unifiedToolbarContent > li[mc-search-open]")?.removeAttribute("mc-search-open");
    });
    this.sideEdgeUpdaters ??= new Set();
    this.sideEdgeUpdaters.add(updateSideEdge);
    w.addEventListener("unload", () => this.sideEdgeUpdaters?.delete(updateSideEdge), { once: true });
    const sideRO = new w.ResizeObserver(updateSideEdge);
    // (chat-view-toolbox: andere Breite der Chat-Knöpfe, z. B. neuer Statustext)
    // (unifiedToolbarContent: Innenabstand für das Hinweis-Symbol einer Add-on-Installation, siehe Mail-Layout)
    for (const id of ["calSidebar", "listPaneBox", "tabmail-container", "chat-view-toolbox", "unifiedToolbarContent"]) {
      const el = w.document.getElementById(id);
      if (el) {
        sideRO.observe(el);
      }
    }
    this.restorers.push(() => sideRO.disconnect());

    // userChrome.css gilt nicht für Seiten in eigenen Browsern (Adressbuch,
    // Einstellungen, Add-ons). Dort dasselbe Stylesheet aus dem Profil als
    // User-Sheet laden, damit Farben und Regeln überall gleich sind.
    const CONTENT_PAGES = /^about:(addressbook|preferences|addons|accountsettings|accountsetup)/;
    const sheetURI = () => {
      if (ThemeSheet.active) {
        return ThemeSheet.uri;
      }
      const file = Services.dirsvc.get("ProfD", Ci.nsIFile);
      file.append("chrome");
      file.append("userChrome.css");
      return file.exists() ? Services.io.newFileURI(file).spec : null;
    };
    // Initialen wie Apple Kontakte: Vor- und Nachname → zwei Buchstaben
    // („AW“), sonst die ersten zwei Wörter des Namens, bei einem Wort einer.
    const firstLetter = word =>
      Array.from((word || "").normalize().replaceAll(/[^\p{Letter}\p{Nd}]+/gu, ""))[0] || "";
    const initialOf = (name, card) => {
      const first = firstLetter(card?.firstName);
      const last = firstLetter(card?.lastName);
      if (first && last) {
        return (first + last).toUpperCase();
      }
      const words = (name || "").normalize().split(/\s+/).map(firstLetter).filter(Boolean);
      return words.slice(0, 2).join("").toUpperCase();
    };
    // Firma statt Person (wie Apple Kontakte): als Firma markiert (iCloud:
    // X-ABShowAs:COMPANY) oder ohne Vor-/Nachname, aber mit Firmenname
    const isCompany = card => {
      if (!card || card.isMailList) {
        return false;
      }
      let props = null;
      try {
        props = card.supportsVCard ? card.vCardProperties : null;
      } catch {} // gewollt: Karte ohne lesbare vCard, Name wie von Thunderbird
      const showAs = String(props?.getFirstValue("x-abshowas") || "").toUpperCase();
      if (showAs == "COMPANY") {
        return true;
      }
      const prop = name => {
        try {
          return card.getProperty(name, "") || "";
        } catch {
          return "";
        }
      };
      const org = (props && [props.getFirstValue("org")].flat()[0]) || prop("Company");
      return !!org && !card.firstName && !card.lastName;
    };
    const COMPANY_AVATAR = "resource://mailcards/icons/company-avatar.svg";
    // neuer Kontakt noch ohne Namen: Person auf dem Verlauf statt Initialen
    const PERSON_AVATAR = "resource://mailcards/icons/person-avatar.svg";
    // großes Bild ohne Foto: Initialen auf dem Verlauf der Liste (statt
    // Thunderbirds Umriss-Figur)
    const initialsImage = text => {
      const esc = String(text).replace(/[<>&"']/g, ch => `&#${ch.charCodeAt(0)};`);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B4CAE4"/><stop offset="1" stop-color="#8A97C5"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><text x="50" y="50" dy="0.35em" text-anchor="middle" fill="#fff" font-family="-apple-system, BlinkMacSystemFont, system-ui, sans-serif" font-weight="600" font-size="44">${esc}</text></svg>`;
      return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    };
    // Kontaktfotos, die sich nicht laden lassen (z. B. verwaiste Foto-Datei),
    // zeigen sonst den Ersatztext „Profile picture …“. Dann wie bei Kontakten
    // ohne Foto die Initialen anzeigen.
    const fixAvatar = (el, name, card) => {
      const img = el.shadowRoot?.querySelector("img");
      const letters = el.shadowRoot?.querySelector("span");
      // Zeilen der Kontaktliste werden beim Scrollen für andere Kontakte
      // wiederverwendet: den Handler des vorigen Kontakts zuerst entfernen,
      // sonst schreibt er dessen Initialen in diese Zeile
      if (img && el.__mcFallback) {
        img.removeEventListener("error", el.__mcFallback);
        el.__mcFallback = null;
      }
      if (!img || !letters || !img.getAttribute("src") || el.classList.contains("is-mail-list")) {
        return;
      }
      const fallback = () => {
        if (img.hidden || !img.getAttribute("src")) {
          return;
        }
        img.hidden = true;
        letters.textContent = initialOf(typeof name == "function" ? name() : name, card);
        letters.hidden = false;
        el.classList.remove("mc-has-img");
      };
      // kein Ersatztext „Profile picture …“, auch nicht während des Ladens
      img.removeAttribute("data-l10n-id");
      img.removeAttribute("data-l10n-args");
      img.alt = "";
      if (img.complete && img.naturalWidth == 0) {
        fallback();
      } else {
        el.__mcFallback = fallback;
        img.addEventListener("error", fallback, { once: true });
      }
    };
    const hookAvatars = cw => {
      const restorers = { push: fn => this.addWinRestorer(cw, fn) };
      const Avatar = cw.customElements?.get("contact-avatar");
      if (!Avatar || Avatar.prototype.__mcFix) {
        return;
      }
      const orig = Avatar.prototype.setData;
      Avatar.prototype.setData = function (opts = {}) {
        const result = orig.call(this, opts);
        const c = opts.card;
        const name = c?.displayName || c?.primaryEmail || c?.name || c?.email || opts.recipient;
        const photoURL = c?.photoURL || "";
        if (c && !c.isMailList && !photoURL.startsWith("data:")) {
          const local = MacPhotos.lookup([c.primaryEmail, ...(c.emailAddresses || [])], c.displayName || opts.recipient);
          const img = this.shadowRoot?.querySelector("img");
          const span = this.shadowRoot?.querySelector("span");
          if (local && img && span) {
            img.src = MacPhotos.fileURL(local);
            img.hidden = false;
            span.hidden = true;
          }
        }
        // ohne Foto: zwei Initialen statt Thunderbirds einem Buchstaben,
        // bei Firmen ein Gebäude (Bild über CSS, Klasse mc-company)
        const letters = this.shadowRoot?.querySelector("span");
        if (letters && !letters.hidden && !c?.isMailList) {
          if (isCompany(c)) {
            letters.textContent = "";
            this.classList.add("mc-company");
          } else {
            const text = initialOf(opts.recipient || name, c);
            if (text) {
              letters.textContent = text;
            }
          }
        }
        fixAvatar(this, opts.recipient || name, c);
        // Foto sichtbar: Klasse für die Auflage des plastischen Kreises (das Bild
        // liegt im Shadow DOM, CSS sieht es von außen nicht)
        const shown = this.shadowRoot?.querySelector("img");
        this.classList.toggle("mc-has-img", !!shown && !shown.hidden && !c?.isMailList);
        // Kartenansicht wie macOS-Kontakte: nur Name bzw. Firma, nie die E-Mail-Adresse
        // (zweite Zeile: Firma; ohne Namen steht die Firma oben, nur ohne beides die Adresse)
        const row = this.closest?.('tr[is="ab-card-row"]');
        if (row?.address && c && !c.isMailList) {
          // Firma: vCard ORG (Thunderbird 158 füllt „Company“ nicht mehr), sonst die alte Eigenschaft
          let company = "";
          try {
            const org = c.supportsVCard ? c.vCardProperties?.getFirstValue("org") : null;
            company = String((Array.isArray(org) ? org[0] : org) || c.getProperty?.("Company", "") || "").trim();
          } catch {} // gewollt: Firma nicht lesbar, Name bleibt wie von Thunderbird
          const nameEl = row.querySelector(".ab-card-first-line .name");
          // ohne Namen erzeugt Thunderbird ihn aus der Adresse („nur.firma“)
          const named = !!(c.displayName || c.firstName || c.lastName);
          if (!named && nameEl) {
            nameEl.textContent = company || c.primaryEmail || nameEl.textContent;
            company = "";
          }
          row.address.textContent = company;
          row.classList.toggle("mc-one-line", !company);
        }
        return result;
      };
      Avatar.prototype.__mcFix = true;
      restorers.push(() => {
        Avatar.prototype.setData = orig;
        delete Avatar.prototype.__mcFix;
      });
      // Großes Foto in Detailansicht und Bearbeiten: Foto aus der macOS-Kontakte-App,
      // wenn iCloud nur den Link hat; ohne Foto (oder wenn es sich nicht laden
      // lässt) wie in der Liste die Initialen bzw. bei Firmen das Gebäude
      const PLACEHOLDER = "chrome://messenger/skin/icons/new/compact/user.svg";
      const hookPhoto = (photo, info) => {
        if (!photo) {
          return;
        }
        const generate = () => {
          const { card, name, first, last, person } = info();
          const text = initialOf(name, { firstName: first ?? card?.firstName, lastName: last ?? card?.lastName });
          const url = card && isCompany(card) ? COMPANY_AVATAR : text ? initialsImage(text) : person ? PERSON_AVATAR : "";
          if (url && url != photo.getAttribute("src")) {
            photo.__mcGenerated = url;
            photo.src = url;
          }
        };
        const fixPhoto = () => {
          const { card } = info();
          const src = photo.getAttribute("src") || "";
          if (src && src != PLACEHOLDER && src != photo.__mcGenerated) {
            // eigenes Foto: nur iCloud-Links durch das lokale Foto ersetzen
            if (card && !/^(data|file|blob):/.test(src)) {
              const local = MacPhotos.lookup([card.primaryEmail, ...(card.emailAddresses || [])], card.displayName);
              if (local) {
                photo.src = MacPhotos.fileURL(local);
              }
            }
            return;
          }
          generate();
        };
        const onError = () => {
          if (photo.getAttribute("src") != photo.__mcGenerated) {
            generate();
          }
        };
        photo.addEventListener("error", onError);
        const mo = new cw.MutationObserver(fixPhoto);
        mo.observe(photo, { attributes: true, attributeFilter: ["src"] });
        fixPhoto();
        restorers.push(() => {
          mo.disconnect();
          photo.removeEventListener("error", onError);
        });
        return fixPhoto;
      };
      hookPhoto(cw.document.getElementById("viewContactPhoto"), () => {
        const card = cw.detailsPane?.currentCard;
        return { card, name: card?.displayName || card?.primaryEmail };
      });
      // Bearbeiten: Initialen folgen dem Namen während der Eingabe
      const editHeading = cw.document.getElementById("editContactHeadingName");
      const fixEditPhoto = hookPhoto(cw.document.querySelector("#photoInput .contact-photo"), () => {
        const val = id => cw.document.getElementById(id)?.value?.trim();
        const card = cw.detailsPane?.currentCard;
        const first = val("vcard-n-firstname");
        const last = val("vcard-n-lastname");
        if (card) {
          return { card, name: editHeading?.textContent, first, last };
        }
        // neuer Kontakt: Überschrift ist anfangs der Platzhalter „New Contact“ –
        // Initialen nur aus den Feldern (Anzeigename, Vor-/Nachname, E-Mail)
        const email = cw.document.querySelector('#vcard-email input[type="email"]')?.value?.trim();
        const name = val("vCardDisplayName") || [first, last].filter(Boolean).join(" ") ||
          (email ? email.split("@")[0] : "");
        return { card: null, name, first, last, person: true };
      });
      if (fixEditPhoto && editHeading) {
        const mo = new cw.MutationObserver(fixEditPhoto);
        mo.observe(editHeading, { childList: true, characterData: true, subtree: true });
        restorers.push(() => mo.disconnect());
      }
      // schon angezeigte Fotos ebenfalls prüfen
      for (const el of cw.document.querySelectorAll("contact-avatar")) {
        fixAvatar(el, () =>
          el.closest(".card-container")?.querySelector(".name")?.textContent ||
          cw.document.getElementById("viewContactName")?.textContent || "");
        const shown = el.shadowRoot?.querySelector("img");
        el.classList.toggle("mc-has-img", !!shown && !shown.hidden && !el.classList.contains("is-mail-list"));
      }
    };

    // Bearbeiten wie Apple Kontakte: sichtbar sind Vor- und Nachname, E-Mail,
    // Telefon und Adressen; leere seltene Felder erst nach „Weitere Felder“,
    // Präfix, zweiter Vorname, Suffix, Spitzname, Anzeigename nach
    // „Weitere Namensfelder“. Was schon ausgefüllt ist, bleibt immer sichtbar.
    const hookEditLayout = cw => {
      const restorers = { push: fn => this.addWinRestorer(cw, fn) };
      // vcard-edit definiert erst edit.mjs am Ende des Dokuments – läuft der
      // erste Aufruf früher, auf die Definition warten statt das Fenster
      // ungepatcht zu lassen
      const EditCard = cw.customElements?.get("vcard-edit");
      if (!EditCard) {
        if (cw.customElements && !cw.__mcLayoutWait) {
          cw.__mcLayoutWait = true;
          cw.customElements.whenDefined("vcard-edit").then(() => {
            cw.__mcLayoutWait = false;
            try {
              hookEditLayout(cw);
            } catch (e) {
              log("contact edit layout error", e);
            }
          });
        }
        return;
      }
      if (EditCard.prototype.__mcLayout) {
        return;
      }
      const OPTIONAL = {
        url: ["url"],
        tz: ["tz"],
        impp: ["impp"],
        "bday-anniversary": ["bday", "anniversary"],
        note: ["note"],
        org: ["title", "role", "org"],
        custom: ["x-custom1", "x-custom2", "x-custom3", "x-custom4"],
      };
      const NAME_PARTS = ["prefix", "middlename", "suffix"];
      const filled = value => [value].flat().some(v => v != null && String(v).trim());
      const moreButton = (onClick) => {
        const b = cw.document.createElement("button");
        b.type = "button";
        b.className = "mc-more-button";
        b.addEventListener("click", onClick);
        return b;
      };
      const label = (b, open, more, fewer) => {
        if (b) {
          b.textContent = tr(open ? fewer : more);
          b.setAttribute("aria-expanded", String(open));
        }
      };
      // Thunderbird überträgt Eingaben erst beim Speichern (saveVCard →
      // fromUIToVCardPropertyEntry) in vCardProperties – gerade Getipptes
      // steht nur in den Feldern; deshalb auch die Textfelder der Gruppe lesen,
      // sonst verschwindet sie bei „Weniger Felder“ bis zum Speichern
      const typed = fs => [...fs.querySelectorAll("input, textarea")]
        .some(i => !/^(checkbox|radio|button|hidden)$/.test(i.type || "") && filled(i.value));
      const markOptional = ve => {
        const entries = ve.vCardProperties?.entries || [];
        for (const [id, keys] of Object.entries(OPTIONAL)) {
          const fs = ve.querySelector(`#addr-book-edit-${id}`);
          fs?.setAttribute("mc-optional", "");
          fs?.toggleAttribute("mc-filled", entries.some(e => keys.includes(e.name) && filled(e.value)) || (!!fs && typed(fs)));
        }
      };
      const markNames = n => {
        for (const part of NAME_PARTS) {
          const el = n.querySelector(`#n-list-component-${part}`);
          el?.toggleAttribute("mc-filled", filled(el.querySelector("input")?.value));
        }
        const nick = n.querySelector("vcard-nickname");
        nick?.toggleAttribute("mc-filled", filled(nick.querySelector("input")?.value));
      };
      const setNames = (n, open) => {
        if (open) {
          // gleich als Felder zeigen statt Thunderbirds einzelner „+“-Knöpfe
          for (const part of NAME_PARTS) {
            const el = n.querySelector(`#n-list-component-${part}`);
            if (el?.classList.contains("hasButton")) {
              el.querySelector("label").hidden = false;
              el.querySelector("input").hidden = false;
              el.querySelector("button").hidden = true;
              el.classList.remove("hasButton");
            }
          }
        } else {
          markNames(n);
        }
        n.classList.toggle("mc-more", open);
        label(n.__mcButton, open, "More name fields", "Fewer name fields");
      };
      const setMore = (ve, open) => {
        if (!open) {
          markOptional(ve);
        }
        ve.classList.toggle("mc-more", open);
        label(ve.__mcButton, open, "More fields", "Fewer fields");
      };
      const layout = ve => {
        const n = ve.querySelector("#addr-book-edit-n");
        if (!n || !ve.vCardProperties) {
          return;
        }
        markOptional(ve);
        n.__mcButton = moreButton(() => setNames(n, !n.classList.contains("mc-more")));
        n.append(n.__mcButton);
        setNames(n, false);
        if (!ve.__mcButton) {
          ve.__mcButton = moreButton(() => setMore(ve, !ve.classList.contains("mc-more")));
        }
        if (!ve.__mcButton.isConnected) {
          ve.after(ve.__mcButton);
        }
        setMore(ve, false);
      };
      const origUpdate = EditCard.prototype.updateView;
      EditCard.prototype.updateView = function (...args) {
        const result = origUpdate.apply(this, args);
        try {
          layout(this);
        } catch (e) {
          log("contact edit layout error", e);
        }
        return result;
      };
      EditCard.prototype.__mcLayout = true;
      restorers.push(() => {
        EditCard.prototype.updateView = origUpdate;
        delete EditCard.prototype.__mcLayout;
        for (const el of cw.document.querySelectorAll(".mc-more-button")) {
          el.remove();
        }
      });
      for (const ve of cw.document.querySelectorAll("vcard-edit")) {
        layout(ve);
      }
    };

    // Adressbuch: doppelte Kontakte zusammenführen (nur in der Anzeige – an den
    // Kontakten in Google/iCloud ändert sich nichts). Gleich ist, was denselben
    // Namen hat und – beide mit E-Mail – dieselbe E-Mail, sonst eine gemeinsame
    // Telefonnummer (Regel: sameContact, contactClusters).
    // Von mehreren gleichen bleibt der vollständigste Eintrag stehen.
    // Ein-/ausschalten im Darstellungsmenü der Kontaktliste.
    const DEDUPE_PREF = "extensions.mailcards.hideDuplicateContacts";
    // Telefonnummern einer Karte (vCard „tel“, sonst die alten Felder)
    const cardPhones = card => {
      let list = [];
      try {
        list = (card.vCardProperties?.getAllValues?.("tel") || []).map(v => String(v).replace(/^tel:/i, ""));
      } catch {} // gewollt: Karte ohne vCard, dann die Felder
      if (!list.length) {
        for (const k of ["HomePhone", "WorkPhone", "CellularNumber", "FaxNumber", "PagerNumber"]) {
          try {
            list.push(card.getProperty(k, ""));
          } catch {} // gewollt: Feld fehlt
        }
      }
      return list.map(phoneKey).filter(Boolean);
    };
    // Name, E-Mail und (erst bei Bedarf gelesen) Nummern, nach denen zusammengeführt
    // wird (null: Liste oder Zeile ohne Namen, bleibt stehen)
    const dupKey = row => {
      const norm = t => (t || "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
      const card = row?.card;
      if (!card || card.isMailList) {
        return null;
      }
      // der Name, den die Liste anzeigt (auch Firma, wenn kein Name gesetzt ist)
      let shown = "";
      try {
        shown = row.getText?.("GeneratedName") || "";
      } catch {} // gewollt: Zeile ohne Text, Name kommt aus der Karte
      const name = norm(shown) || norm(card.displayName) ||
        norm(`${card.firstName || ""} ${card.lastName || ""}`);
      if (!name) {
        return null;
      }
      let phones = null;
      return {
        name,
        email: norm(card.primaryEmail),
        get phones() {
          return (phones ??= cardPhones(card));
        },
      };
    };
    const isDuplicate = (a, b) => sameContact(a, b);
    const dedupeRows = rows => {
      const score = card => {
        let n = 0;
        try {
          n = card.vCardProperties?.entries?.length || 0;
        } catch {} // gewollt: Karte ohne vCard-Einträge, Zahl bleibt 0
        // lokal gespeicherte Fotos zeigen sicher an, Web-Adressen (iCloud) oft nicht
        const photo = card.photoURL || "";
        return n + (/^(data|file|moz-icon):/.test(photo) ? 6 : photo ? 1 : 0);
      };
      const keys = rows.map(dupKey);
      const keep = new Set();
      for (const idx of contactClusters(keys)) {
        const c = idx.map(i => rows[i]);
        if (!keys[idx[0]]) {
          keep.add(c[0]);
          continue;
        }
        const best = c[bestContact(c.map(r => ({ writable: !r.directory?.readOnly, score: score(r.card) })))];
        keep.add(best);
        // welcher Eintrag stehen bleibt (Auswahl beim Zusammenführen übertragen);
        // alle Zeilen des Kontakts (c enthält auch die ausgeblendeten aus
        // __mcHidden) merkt sich der verbliebene Eintrag – zum Löschen der Dubletten
        for (const r of c) {
          r.mcBest = best;
          if (r != best) {
            delete r.mcCluster;
          }
        }
        best.mcCluster = c;
        // in welchen Adressbüchern es diesen Kontakt gibt (für die Labels)
        best.mcSources = [...new Set(c.map(r => r.directory?.dirName).filter(Boolean))];
      }
      return rows.filter(r => keep.has(r));
    };
    // Karten, die das Löschen der gewählten Zeilen mitlöscht (ausgeblendete
    // Dubletten): nur aus beschreibbaren Büchern, in einer Verteilerliste nur
    // deren Mitglieder, Verteilerlisten selbst nie. Dieselbe Liste nennt die
    // Rückfrage und löscht deleteSelectedCards
    const dupExtras = (view, indices) => {
      const extra = new Map();
      const list = view?.directory?.isMailList ? view.directory : null;
      for (const i of indices || []) {
        const row = view?._rowMap?.[i];
        for (const r of row?.mcCluster || []) {
          const card = r.card;
          if (r == row || !card || card.isMailList) {
            continue;
          }
          try {
            const dir = list || MailServices.ab.getDirectoryFromUID(card.directoryUID);
            if (dir && !dir.readOnly && dir.hasCard(card)) {
              extra.set(`${card.directoryUID}\n${card.UID}`, card);
            }
          } catch (e) {
            log("dedupe delete collect error", e);
          }
        }
      }
      return [...extra.values()];
    };
    const hookDedupe = cw => {
      const restorers = { push: fn => this.addWinRestorer(cw, fn) };
      const view = cw.cardsPane?.cardsList?.view;
      const Adapter = view?.constructor;
      if (!Adapter?.prototype?.sortBy || Adapter.prototype.__mcDedupe) {
        return;
      }
      const orig = Adapter.prototype.sortBy;
      Adapter.prototype.sortBy = function (column, direction, resort = false) {
        let replaced = false;
        // Ausgeblendete Dubletten merkt sich die Liste (__mcHidden) und nimmt sie
        // bei jedem Sortieren wieder dazu: Thunderbird sortiert nach dem Speichern
        // eines Kontakts nur die Zeilen der Liste – ohne sie blieb die Dublette
        // eines umbenannten Kontakts verborgen, bis die Liste neu aufgebaut wurde
        // (Buchwechsel, Suche), ebenso nach dem Ausschalten des Zusammenführens.
        // Zeilen, die Thunderbird inzwischen selbst wieder führt, nicht doppelt
        const shown = new Set((this._rowMap || []).map(r => `${r.card?.directoryUID}\n${r.card?.UID}`));
        const hidden = (this.__mcHidden || []).filter(r => !shown.has(`${r.card?.directoryUID}\n${r.card?.UID}`));
        this.__mcHidden = [];
        if (!Services.prefs.getBoolPref(DEDUPE_PREF, true)) {
          if (hidden.length) {
            this._rowMap = this._rowMap.concat(hidden);
            resort = true;
          }
        } else if (this._rowMap?.length || hidden.length) {
          const old = this._rowMap;
          const all = hidden.length ? old.concat(hidden) : old;
          const rows = dedupeRows(all);
          const visible = new Set(rows);
          this.__mcHidden = all.filter(r => !visible.has(r));
          if (rows.length != old.length || hidden.length) {
            // Das Original liest die Auswahl über die Zeilennummern: sie über
            // die Zeilen auf die neuen Nummern übertragen, sonst rutscht die
            // Markierung auf den Nachbarkontakt. War eine weggefallene Dublette
            // gewählt, den stehen gebliebenen Eintrag wählen. Einmal neu
            // aufbauen statt Zeile für Zeile verschieben – jedes Verschieben
            // zeichnet die Liste ab dort neu (bei hunderten Dubletten aus
            // CardDAV fror das Adressbuch sonst sekundenlang ein).
            const sel = this.selection;
            const kept = new Set(rows);
            let picked = null;
            let current = null;
            if (sel?.count) {
              picked = new Set();
              for (let i = 0; i < old.length; i++) {
                if (sel.isSelected(i)) {
                  if (!kept.has(old[i])) {
                    replaced = true;
                  }
                  picked.add(kept.has(old[i]) ? old[i] : old[i].mcBest);
                }
              }
              const cur = old[sel.currentIndex];
              current = cur && (kept.has(cur) ? cur : cur.mcBest);
            }
            this._rowMap = rows;
            // weggefallene Dubletten → stehen gebliebener Eintrag (für getIndexForUID)
            this.__mcMerged ??= new Map();
            for (const r of all) {
              if (!kept.has(r) && r.card?.UID && r.mcBest) {
                this.__mcMerged.set(r.card.UID, r.mcBest);
              }
            }
            if (picked) {
              const at = new Map(rows.map((r, i) => [r, i]));
              sel.selectEventsSuppressed = true;
              sel.clearSelection();
              for (const r of picked) {
                const j = at.get(r);
                if (j !== undefined && !sel.isSelected(j)) {
                  sel.toggleSelect(j);
                }
              }
              sel.currentIndex = at.get(current) ?? -1;
              sel.selectEventsSuppressed = false;
            }
            resort = true;
          }
        }
        const result = orig.call(this, column, direction, resort);
        // Thunderbird meldet eine so geänderte Auswahl nicht: ohne „select“
        // zeigte die Detailansicht weiter die weggefallene Dublette
        if (replaced) {
          this._tree?.dispatchEvent(new this._tree.ownerDocument.defaultView.CustomEvent("select"));
        }
        return result;
      };
      // Thunderbird sucht Kontakte über die UID in der Liste („Kontakt anzeigen“
      // bzw. „bearbeiten“ aus dem Mailkopf, der Kontakte-Seitenleiste, der
      // Adresssuche): eine weggefallene Dublette fand es nicht und zeigte einen
      // anderen Kontakt – dann den stehen gebliebenen Eintrag liefern
      const origIndex = Adapter.prototype.getIndexForUID;
      if (typeof origIndex == "function") {
        Adapter.prototype.getIndexForUID = function (uid) {
          const index = origIndex.call(this, uid);
          const best = index < 0 ? this.__mcMerged?.get(uid) : null;
          return best ? this._rowMap.indexOf(best) : index;
        };
      }
      // Neue Kontakte (angelegt, Import, CardDAV) fügt Thunderbird ohne Sortieren
      // in die Liste ein – die Zusammenführung oben hängt am Sortieren, eine neue
      // Dublette stand deshalb doppelt in der Liste, bis etwas anderes neu sortierte.
      // Nur bei einer echten Dublette neu sortieren (sonst bleibt es beim Einfügen),
      // nicht während einer laufenden Suche (deren Treffer kommen auf demselben Weg,
      // Thunderbird sortiert am Ende der Suche ohnehin)
      const origObserve = Adapter.prototype.observe;
      if (typeof origObserve == "function") {
        Adapter.prototype.observe = function (subject, topic, data) {
          // Ausgeblendete Dubletten (siehe sortBy) wie Thunderbird die Zeilen der
          // Liste nachführen: geändert, gelöscht, Buch entfernt, Namensformat.
          // Ändert sich eine ausgeblendete, neu sortieren (eine andere Schreibweise
          // trennt sie vom stehen gebliebenen Eintrag)
          let hiddenChanged = false;
          if (this.__mcHidden?.length && (!this.directory || !data || this.directory.UID == data ||
            topic == "nsPref:changed")) {
            try {
              const same = r => {
                subject.QueryInterface(Ci.nsIAbCard);
                return r.card.equals(subject) && r.card.directoryUID == subject.directoryUID;
              };
              if (topic == "nsPref:changed" && data == "mail.addr_book.lastnamefirst") {
                this.__mcHidden.forEach(r => r.forgetCachedName?.());
              } else if (topic == "addrbook-contact-updated") {
                this.__mcHidden = this.__mcHidden.map(r => {
                  if (!same(r)) {
                    return r;
                  }
                  hiddenChanged = true;
                  return new r.constructor(subject);
                });
              } else if (topic == "addrbook-contact-deleted" ||
                (topic == "addrbook-list-member-removed" && this.directory)) {
                this.__mcHidden = this.__mcHidden.filter(r => !same(r));
              } else if (topic == "addrbook-directory-deleted" && !this.directory) {
                this.__mcHidden = this.__mcHidden.filter(r => r.directory?.UID != subject.UID);
              }
            } catch (e) {
              log("dedupe hidden rows error", e);
            }
          }
          const result = origObserve.call(this, subject, topic, data);
          if (hiddenChanged && this._tree && this.sortColumn) {
            this.sortBy(this.sortColumn, this.sortDirection, true);
          }
          if (topic == "addrbook-contact-created" && this._tree && !this._searchesInProgress && this.sortColumn &&
            Services.prefs.getBoolPref(DEDUPE_PREF, true)) {
            try {
              const uid = subject?.UID;
              const added = this._rowMap.find(r => r.card?.UID == uid && r.card?.directoryUID == subject.directoryUID);
              const key = dupKey(added);
              if (key && this._rowMap.some(r => r != added && isDuplicate(key, dupKey(r) || {}))) {
                this.sortBy(this.sortColumn, this.sortDirection, true);
              }
            } catch (e) {
              log("dedupe new contact error", e);
            }
          }
          return result;
        };
      }
      // Löschen eines zusammengeführten Kontakts löscht auch die ausgeblendeten
      // Dubletten (wie Apple Kontakte bei verknüpften Karten): Thunderbird
      // löscht nur die Karten der sichtbaren Zeilen, beim nächsten Neuaufbau der
      // Liste stand die Dublette sonst wieder da. In einer Verteilerliste
      // werden sie ebenso nur aus der Liste genommen.
      const origDelete = Adapter.prototype.deleteSelectedCards;
      if (typeof origDelete == "function") {
        Adapter.prototype.deleteSelectedCards = function (...args) {
          // von der Rückfrage festgehalten (genannt und gelöscht ist dasselbe),
          // sonst jetzt gesammelt
          let extra = this.__mcDeleteExtra;
          if (!extra) {
            try {
              extra = dupExtras(this, this._tree?.selectedIndices);
            } catch (e) {
              extra = [];
              log("dedupe delete collect error", e);
            }
          }
          const result = origDelete.apply(this, args);
          const list = this.directory?.isMailList ? this.directory : null;
          for (const card of extra) {
            try {
              const dir = list || MailServices.ab.getDirectoryFromUID(card.directoryUID);
              // schon anderswo gelöscht (Sync, zweites Fenster): nichts tun
              if (dir && !dir.readOnly && dir.hasCard(card)) {
                dir.deleteCards([card]);
              }
            } catch (e) {
              log("dedupe delete error", e);
            }
          }
          return result;
        };
      }
      // Rückfrage nennt die mitgelöschten Dubletten (Thunderbirds Rückfrage nannte
      // nur die gewählten Kontakte, ein Rückgängig gibt es nicht). Ohne Dubletten
      // bleibt es bei Thunderbirds Rückfrage
      const cardsPane = cw.cardsPane;
      if (cardsPane && typeof cardsPane.deleteSelected == "function" && !cardsPane.__mcDupDelete) {
        const origAsk = cardsPane.deleteSelected;
        cardsPane.deleteSelected = async function (...args) {
          const cardsList = this.cardsList;
          const view = cardsList?.view;
          let extra = [];
          try {
            if (Services.prefs.getBoolPref(DEDUPE_PREF, true) && this._canModifySelected?.()) {
              extra = dupExtras(view, cardsList.selectedIndices);
            }
          } catch (e) {
            log("dedupe delete ask error", e);
          }
          if (!extra.length) {
            return origAsk.apply(this, args);
          }
          // Titel und Frage wie bei Thunderbird, dazu ein Satz mit der Zahl
          const picked = cardsList.selectedIndices.map(i => view.getCardFromRow(i));
          const lists = picked.filter(c => c.isMailList);
          const contacts = picked.filter(c => !c.isMailList);
          const count = picked.length;
          const dir = view.directory;
          let action;
          let name;
          let listName;
          if (lists.length && contacts.length) {
            action = "delete-mixed";
          } else if (lists.length) {
            action = "delete-lists";
            name = lists[0].displayName;
          } else {
            name = contacts[0].generateName(Services.prefs.getIntPref("mail.addr_book.lastnamefirst", 0));
            action = dir?.isMailList ? "remove-contacts" : "delete-contacts";
            listName = dir?.isMailList ? dir.dirName : undefined;
          }
          const which = /-contacts$/.test(action) ? `${action}-${count > 1 ? "multi" : "single"}` : action;
          const [title, message] = await cw.document.l10n.formatValues([
            { id: `about-addressbook-confirm-${action}-title`, args: { count } },
            { id: `about-addressbook-confirm-${which}`, args: { count, name, list: listName } },
          ]);
          const n = extra.length;
          const remove = !!dir?.isMailList;
          const more = n == 1
            ? tr(remove ? "One duplicate of this selection will also be removed from the list." : "One duplicate of this selection will also be deleted.")
            : tr(remove ? "{n} duplicates of this selection will also be removed from the list." : "{n} duplicates of this selection will also be deleted.",
              { n: n.toLocaleString(Services.locale.appLocaleAsBCP47) });
          if (!(await confirmDeleteContacts(cw, title, `${message}\n\n${more}`))) {
            return;
          }
          const indexAfterDelete = cardsList.currentIndex;
          view.__mcDeleteExtra = extra;
          try {
            view.deleteSelectedCards();
          } finally {
            delete view.__mcDeleteExtra;
          }
          cardsList.currentIndex = Math.min(indexAfterDelete, view.rowCount - 1);
        };
        cardsPane.__mcDupDelete = true;
        restorers.push(() => {
          cardsPane.deleteSelected = origAsk;
          delete cardsPane.__mcDupDelete;
        });
      }
      Adapter.prototype.__mcDedupe = true;
      restorers.push(() => {
        Adapter.prototype.sortBy = orig;
        if (origDelete) {
          Adapter.prototype.deleteSelectedCards = origDelete;
        }
        if (typeof origObserve == "function") {
          Adapter.prototype.observe = origObserve;
        }
        if (typeof origIndex == "function") {
          Adapter.prototype.getIndexForUID = origIndex;
        }
        delete Adapter.prototype.__mcDedupe;
      });

      // Etiketten in Kontofarbe (Liste, Tabelle und Detailansicht)
      const bookPills = (doc, sources) => sources.map(n => {
        const pill = doc.createElement("span");
        pill.className = "mc-book";
        pill.textContent = n;
        const c = accountColor(n);
        pill.style.setProperty("--c", c);
        pill.classList.toggle("mc-dark-color", textOnColor(c) == "#fff" && isVeryDark(c));
        return pill;
      });
      // Detailansicht: unter dem Namen, zu welchen Konten der Kontakt gehört –
      // bei zusammengeführten Kontakten alle (wie in der Liste)
      const pane = cw.detailsPane;
      if (pane && typeof pane.displayContact == "function" && !pane.__mcBooks) {
        const origDisplay = pane.displayContact;
        pane.displayContact = function (card, ...rest) {
          const result = origDisplay.call(this, card, ...rest);
          try {
            const doc = cw.document;
            doc.getElementById("mcDetailBooks")?.remove();
            if (card && !card.isMailList) {
              const rows = Object.values(cw.cardsPane?.cardsList?.view?._rowMap || {});
              const row = rows.find(r => r?.card?.UID == card.UID);
              let sources = row?.mcSources?.length ? row.mcSources : [];
              if (!sources.length) {
                const dir = row?.directory || (card.directoryUID && MailServices.ab.getDirectoryFromUID(card.directoryUID));
                sources = [dir?.dirName].filter(Boolean);
              }
              const headings = doc.querySelector("#viewContact .contact-headings");
              if (sources.length && headings) {
                const box = doc.createElement("p");
                box.id = "mcDetailBooks";
                box.className = "mc-books";
                box.replaceChildren(...bookPills(doc, sources));
                headings.appendChild(box);
              }
            }
          } catch (e) {
            log("detail books error", e);
          }
          return result;
        };
        pane.__mcBooks = true;
        restorers.push(() => {
          pane.displayContact = origDisplay;
          delete pane.__mcBooks;
          cw.document.getElementById("mcDetailBooks")?.remove();
        });
      }

      // Labels je Kontakt: aus welchen Adressbüchern er stammt – nur in der
      // vereinigten Ansicht „Alle Adressbücher“
      const Row = cw.customElements.get("ab-card-row");
      // Kontaktkarten genau so hoch wie die Mailkarten (Thunderbird rechnet
      // die Liste mit ROW_HEIGHT, das Design übernimmt --mc-card-h)
      if (Row && !Object.getOwnPropertyDescriptor(Row, "ROW_HEIGHT")?.get) {
        const self = this;
        Object.defineProperty(Row, "ROW_HEIGHT", {
          configurable: true,
          get: () => self.mcCardHeight || 67,
          set: () => {},
        });
        cw.document.documentElement.style.setProperty("--mc-card-h", `${this.mcCardHeight || 67}px`);
        try {
          cw.cardsPane?.cardsList?.reset?.();
        } catch {} // gewollt: Liste noch nicht aufgebaut, baut sich beim Öffnen mit der neuen Höhe auf
        restorers.push(() => {
          delete Row.ROW_HEIGHT;
          Row.ROW_HEIGHT = 52;
        });
      }
      if (Row && !Row.prototype.__mcBooks) {
        const origFill = Row.prototype.fillRow;
        Row.prototype.fillRow = function (...args) {
          const result = origFill.apply(this, args);
          try {
            let box = this.querySelector(".mc-books");
            // Labels nur in „Alle Adressbücher“ und solange „Adressbuch“ im Menü angehakt ist
            const showBooks = cw.document.getElementById("sortContext")
              ?.querySelector('menuitem[value="addrbook"]')?.hasAttribute("checked") ?? true;
            const unified = cw.document.getElementById("books")?.selectedIndex == 0 && showBooks;
            const row = this.view?._rowMap?.[this._index];
            const sources = row?.mcSources?.length ? row.mcSources : [row?.directory?.dirName].filter(Boolean);
            if (!unified || !sources.length) {
              box?.remove();
            } else {
              if (!box) {
                box = cw.document.createElement("span");
                box.className = "mc-books";
                this.firstLine.appendChild(box);
              }
              box.replaceChildren(...bookPills(cw.document, sources));
              box.title = sources.join(", ");
            }
          } catch (e) {
            log("book labels error", e);
          }
          return result;
        };
        Row.prototype.__mcBooks = true;
        restorers.push(() => {
          Row.prototype.fillRow = origFill;
          delete Row.prototype.__mcBooks;
        });
      }

      // (die Tabellenansicht ist gestrichen, Maintainer 25.11.2026; die Spalte
      // „Adressbuch“ schaltet in der Liste die Konto-Etiketten der Karten)
      const TableRow = cw.customElements.get("ab-table-card-row");
      if (TableRow) {
        const COLUMN_PREF = "extensions.mailcards.abLabelColumn";
        const pane = cw.cardsPane;
        const abColumn = pane?.COLUMNS?.find(c => c.id == "addrbook");
        if (abColumn && !Services.prefs.getBoolPref(COLUMN_PREF, false)) {
          abColumn.hidden = false;
          const visible = pane.COLUMNS.filter(c => !c.hidden).map(c => c.id).join(",");
          Services.xulStore.setValue("about:addressbook", "cards", "columns", visible);
          try {
            pane.table.setColumns(pane.COLUMNS);
            pane.cardsList.reset?.();
          } catch {} // Kandidat fürs Protokoll: Spalten der Kontaktliste nicht neu gesetzt (Fenster schon entladen ist gewollt)
          Services.prefs.setBoolPref(COLUMN_PREF, true);
        }
      }

      // Schalter im Darstellungsmenü („…“ neben der Suche)
      const menu = cw.document.getElementById("sortContext");
      // Kontakte nur als Liste (Tabellenansicht gestrichen, Maintainer
      // 25.11.2026: „fassung 2 und auch addressbuch.“): eine gespeicherte
      // Tabelle wird zur Liste (Thunderbird merkt sich dann „list“), der Schalter
      // „Table Layout“ ist ausgeblendet
      if (Services.xulStore.getValue("about:addressbook", "cardsPane", "layout") == "table") {
        Services.xulStore.setValue("about:addressbook", "cardsPane", "layout", "list");
      }
      if (cw.document.body?.classList.contains("layout-table")) {
        try {
          cw.cardsPane?.toggleLayout(false);
        } catch (e) {
          log("ab layout error", e);
        }
      }
      const tableItem = cw.document.getElementById("sortContextTableLayout");
      if (tableItem && !tableItem.hidden) {
        tableItem.hidden = true;
        restorers.push(() => (tableItem.hidden = false));
      }
      // Abschnittstitel, damit klar ist, dass „Anzeigename“ eine Auswahl ist
      if (menu && !menu.querySelector(".mc-caption")) {
        const caption = (label, before, sep, section) => {
          if (!before) {
            return;
          }
          const c = cw.document.createXULElement("menucaption");
          c.className = "mc-caption";
          // Abschnitt für das CSS (Tabellenansicht blendet „Sort“ aus)
          c.setAttribute("mc-section", section);
          c.setAttribute("label", label);
          // „View“ folgt ohne Thunderbirds Trenner auf „Sort“: eigene Trennlinie davor
          const s = sep ? cw.document.createXULElement("menuseparator") : null;
          if (s) {
            s.className = "mc-caption-sep";
            before.before(s);
          }
          before.before(c);
          restorers.push(() => {
            c.remove();
            s?.remove();
          });
        };
        caption(tr("Show Names As"), menu.querySelector('menuitem[name="format"]'), false, "format");
        caption(tr("Sort"), menu.querySelector('menuitem[name="sort"]'), false, "sort");
        caption(tr("View"), menu.querySelector('menuitem[value="addrbook"]'), true, "view");
        // Thunderbirds Trenner vor „Table layout“ ausblenden: „View“ (Address
        // Book, Table layout, Merge Duplicate Contacts) hat innen keine Linie
        let tbSep = menu.querySelector("#sortContextTableLayout")?.previousElementSibling;
        while (tbSep && tbSep.localName != "menuseparator") {
          tbSep = tbSep.previousElementSibling;
        }
        if (tbSep && !tbSep.hidden && menu.querySelector(".mc-caption-sep")) {
          tbSep.hidden = true;
          restorers.push(() => {
            tbSep.hidden = false;
          });
        }
      }
      if (menu && !cw.document.getElementById("mcHideDuplicates")) {
        // ohne eigenen Trenner: gehört zum Abschnitt „View“
        const item = cw.document.createXULElement("menuitem");
        item.id = "mcHideDuplicates";
        item.setAttribute("type", "checkbox");
        item.setAttribute("label", tr("Merge Duplicate Contacts"));
        if (Services.prefs.getBoolPref(DEDUPE_PREF, true)) {
          item.setAttribute("checked", "true");
        }
        item.addEventListener("command", () => {
          Services.prefs.setBoolPref(DEDUPE_PREF, item.hasAttribute("checked"));
          // Liste neu aufbauen (ausgeschaltet kommen die Doppelten zurück)
          cw.booksList?.dispatchEvent(new cw.CustomEvent("select"));
        });
        menu.append(item);
        restorers.push(() => item.remove());
      }
      // aktuelle Liste sofort bereinigen – neu sortieren statt neu aufbauen:
      // ein Neuaufbau verwarf die Auswahl, ein von außen geöffneter Kontakt
      // („Kontakt anzeigen“ aus dem Mailkopf) wich dann dem zuletzt gewählten
      const current = cw.cardsPane?.cardsList?.view;
      if (current?.sortColumn && typeof current.sortBy == "function") {
        current.sortBy(current.sortColumn, current.sortDirection, true);
      } else {
        cw.booksList?.dispatchEvent(new cw.CustomEvent("select"));
      }
    };

    // Mails von und an einen Kontakt im Mail-Space: Name als Kapsel im Suchfeld, gesucht wird nach allen seinen Adressen
    const searchContact = card => this.contactMailSearch(w, card.displayName || card.generateName(0), [card.primaryEmail, ...(card.emailAddresses || [])]);

    // Knopf „Search“ am geöffneten Kontakt: Suche im Mail-Space statt
    // Thunderbirds Suchansicht ohne Ordnerliste (contactMailSearch)
    const hookContactSearch = (cw, restorers) => {
      const d = cw.document;
      if (d.__mcContactSearch) {
        return;
      }
      d.__mcContactSearch = true;
      const click = event => {
        if (event.button || !event.target.closest?.("#detailsSearchButton")) {
          return;
        }
        const card = cw.detailsPane?.currentCard;
        if (card && searchContact(card)) {
          event.stopImmediatePropagation();
          event.preventDefault();
        }
      };
      d.addEventListener("click", click, true);
      restorers.push(() => {
        d.removeEventListener("click", click, true);
        delete d.__mcContactSearch;
      });
    };

    // Kontaktkarte neu (Variante A, Board Qy5xg; Designer 16.11., 1.12. und 8.12.2026): die Hauptfarbe von Foto
    // oder Logo als leiser Schein hinter dem Bild und als Ring um das Bild (Logo: Ring folgt der eckigen Form),
    // ohne eigenes Bild die Farbe des Initialen-Kreises; darunter „Recent Mail“ mit den letzten drei Mails von und
    // an den Kontakt und „Show All“ (beides springt in den Mail-Space wie „Search“ am Kontakt). Die zwei Spalten bei
    // breitem Fenster macht das Stilblatt (spaces.css)
    const AV_COLOR = "#8A97C5";
    const hookContactCard = (cw, restorers) => {
      const d = cw.document;
      const pane = d.getElementById("detailsPane");
      const photo = d.getElementById("viewContactPhoto");
      const view = d.getElementById("viewContact");
      if (!pane || !photo || !view || d.__mcContactCard) {
        return;
      }
      d.__mcContactCard = true;
      // Foto in eine Hülle, die den Ring trägt (ein <img> hat kein ::after)
      const wrap = d.createElement("span");
      wrap.className = "mc-photo-ring";
      photo.before(wrap);
      wrap.appendChild(photo);

      const setColor = () => {
        const card = cw.detailsPane?.currentCard;
        const src = photo.getAttribute("src") || "";
        const own = !!src && src != photo.__mcGenerated && !/\/user\.svg$/.test(src);
        let color = null;
        if (own && photo.naturalWidth) {
          try {
            const c = d.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
            c.width = c.height = 24;
            const ctx = c.getContext("2d");
            ctx.drawImage(photo, 0, 0, 24, 24);
            color = bildFarbe(ctx.getImageData(0, 0, 24, 24).data);
          } catch (e) {
            log("contact card color error", e);
          }
        }
        pane.style.setProperty("--mc-card-color", color || AV_COLOR);
        // Logo: eigenes Bild einer Firma (wie Apple Kontakte eckig statt rund)
        pane.toggleAttribute("mc-card-logo", own && !!card && isCompany(card));
      };
      photo.addEventListener("load", setColor);

      // „Recent Mail“: zuerst Thunderbirds Suchindex (rechnet im Hintergrund und kennt den ganzen Bestand), danach die
      // Kopfzeilen der Ordner für alles, was im Index noch fehlt. Ein Ordner, dessen Datenbank nicht offen ist, wird nur
      // bis OPEN_MAX Mails geöffnet: das Öffnen lässt sich nicht unterbrechen (2 × 8000 Mails: Fenster stand 0,65 s).
      // Gelesen wird in Scheiben von SLICE_MS, ein Kontaktwechsel bricht ab (token)
      const PER_FOLDER = 3000, MAX_CLOSED = 60, OPEN_MAX = 1500, SLICE_MS = 6, LATER_IDLE_MS = 1000, START_MS = 60, INDEX_WAIT_MS = 1500;
      let token = 0, shownKey = null, timer = null;
      const known = new Map(); // Kontakt und Adressen → zuletzt gezeigte Mails (beim Zurückblättern sofort da)
      const F = Ci.nsMsgFolderFlags;
      const folders = () => {
        let all = [];
        try {
          all = MailServices.accounts.allFolders || [];
        } catch {} // gewollt: ohne Konten keine Mails
        // alle Postfächer außer Papierkorb, Werbung, Entwürfe, Vorlagen und Ausgang; Posteingänge und Gesendet zuerst
        const skip = F.Virtual | F.Trash | F.Junk | F.Drafts | F.Templates | F.Queue;
        return recentMailFolders(all.filter(f => !f.isServer && !(f.flags & skip) && !f.isSpecialFolder(F.Trash | F.Junk, true)),
          f => f.isSpecialFolder(F.Inbox | F.SentMail, true), MAX_CLOSED);
      };
      // Mails von und an die Adressen aus dem Suchindex; leer, wenn er aus ist oder nicht rechtzeitig antwortet
      const fromIndex = addresses => new Promise(resolve => {
        if (!this.glodaEnabled()) {
          resolve([]);
          return;
        }
        const wait = cw.setTimeout(() => resolve([]), INDEX_WAIT_MS);
        const finish = items => {
          cw.clearTimeout(wait);
          resolve(items);
        };
        try {
          const { Gloda } = ChromeUtils.importESModule("resource:///modules/gloda/GlodaPublic.sys.mjs");
          const { GlodaConstants } = ChromeUtils.importESModule("resource:///modules/gloda/GlodaConstants.sys.mjs");
          const ask = (query, then) => query.getCollection({
            onItemsAdded() {},
            onItemsModified() {},
            onItemsRemoved() {},
            onQueryCompleted: c => {
              try {
                then(c.items);
              } catch (e) {
                log("recent mail index error", e);
                finish([]);
              }
            },
          });
          const who = Gloda.newQuery(GlodaConstants.NOUN_IDENTITY);
          who.kind("email");
          who.value(...addresses.map(a => a.toLowerCase()));
          ask(who, ids => {
            if (!ids.length) {
              finish([]);
              return;
            }
            const query = Gloda.newQuery(GlodaConstants.NOUN_MESSAGE);
            query.involves(...ids);
            query.orderBy("-date");
            query.limit(12);
            const list = l => (l || []).map(i => `<${i.value}>`).join(", ");
            const skip = F.Trash | F.Junk | F.Drafts | F.Templates | F.Queue;
            ask(query, msgs => finish(msgs.filter(m => {
              const f = m.folderURI && MailServices.folderLookup.getFolderForURL(m.folderURI);
              return f && !f.isSpecialFolder(skip, true);
            }).map(m => ({ id: m.headerMessageID, author: `<${m.from?.value || ""}>`, recipients: list(m.to), ccList: list(m.cc),
              date: m.date.getTime() * 1000, subject: m.subject, name: m.from?.contact?.name, read: m.read !== false, index: m }))));
          });
        } catch (e) {
          log("recent mail index error", e);
          finish([]);
        }
      });
      // Kopfzeilen der Ordner, in Scheiben; show(items, fertig) nur, wenn der Kontakt noch derselbe ist: nach den ersten
      // Ordnern und, gibt es weitere, noch einmal am Ende
      const fromHeaders = (my, addresses, show) => {
        const want = addresses.map(a => a.toLowerCase());
        const { now, later } = folders();
        const list = [...now, ...later];
        const items = [];
        let shown = false;
        // selbst geöffnete Datenbanken der übrigen Ordner wieder freigeben, sonst bleiben Hunderte zugleich offen; nicht,
        // wenn der Ordner inzwischen in einem Fenster angezeigt wird (zwischen zwei Scheiben kann er gewählt worden sein)
        let opened = false;
        const displayed = f => [...Services.wm.getEnumerator("mail:3pane")].some(win =>
          win.document.getElementById("tabmail")?.tabInfo.some(t => t.chromeBrowser?.contentWindow?.gFolder == f));
        const release = f => {
          if (opened && i >= now.length && !displayed(f)) {
            f.msgDatabase = null;
          }
          opened = false;
        };
        let i = 0, en = null, k = 0;
        const step = () => {
          if (my != token) {
            return;
          }
          const end = cw.performance.now() + SLICE_MS;
          while (i < list.length && cw.performance.now() < end) {
            try {
              if (!en) {
                const f = list[i];
                const count = f.getTotalMessages(false);
                opened = !f.databaseOpen;
                en = count > 0 && (f.databaseOpen || count <= OPEN_MAX) ? f.msgDatabase?.reverseEnumerateMessages() : null;
                k = 0;
              }
              if (!en || k++ >= PER_FOLDER || !en.hasMoreElements()) {
                if (en) {
                  release(list[i]);
                }
                en = null;
                i++;
                continue;
              }
              const hdr = en.getNext().QueryInterface(Ci.nsIMsgDBHdr);
              const text = `${hdr.author},${hdr.recipients},${hdr.ccList}`.toLowerCase();
              if (want.some(a => text.includes(a))) {
                items.push({ id: hdr.messageId, author: hdr.author, recipients: hdr.recipients, ccList: hdr.ccList,
                  date: hdr.date, subject: (hdr.flags & Ci.nsMsgMessageFlags.HasRe ? "Re: " : "") + (hdr.mime2DecodedSubject || ""), name: senderName(hdr), read: hdr.isRead, hdr });
              }
            } catch {
              // gewollt: Ordner ohne lesbare Datenbank (IMAP noch nie geöffnet) auslassen
              en = null;
              i++;
            }
          }
          if (i >= list.length) {
            show(items, true);
            return;
          }
          if (i >= now.length && !shown) {
            shown = true;
            show(items, false);
          }
          cw.requestIdleCallback(step, { timeout: i >= now.length ? LATER_IDLE_MS : 200 });
        };
        step();
      };
      const senderName = hdr => {
        const a = MailServices.headerParser.parseDecodedHeader(hdr.mime2DecodedAuthor)[0];
        return a?.name || a?.email || "";
      };
      const collect = async (card, addresses, key) => {
        const my = ++token;
        const show = items => {
          const mails = recentMailPick(items, addresses, 3);
          known.delete(key);
          known.set(key, mails);
          if (known.size > 50) {
            known.delete(known.keys().next().value);
          }
          render(card, mails);
        };
        // Zwischenstände ergänzen, was schon dasteht: sonst verschwände beim Zurückblättern eine Mail aus einem der
        // übrigen Ordner, bis dieser wieder an der Reihe ist
        const before = known.get(key) || [];
        const index = await fromIndex(addresses);
        if (my != token) {
          return;
        }
        if (index.length) {
          show([...index, ...before]);
        }
        // Kopfzeilen zuerst: bei derselben Mail gilt deren Stand (gelesen, Betreff)
        fromHeaders(my, addresses, (items, complete) => show([...items, ...index, ...(complete ? [] : before)]));
      };
      const dateText = usec => {
        const t = new cw.Date(usec / 1000);
        const now = new cw.Date();
        const loc = Services.locale.appLocaleAsBCP47;
        if (t.toDateString() == now.toDateString()) {
          return tr("Today, {time}", { time: systemTime(t) });
        }
        // ältere Jahre mit Jahr statt Wochentag
        return t.toLocaleDateString(loc, t.getFullYear() == now.getFullYear() ? { weekday: "short", month: "short", day: "numeric" }
          : { year: "numeric", month: "short", day: "numeric" });
      };
      // Klick auf eine Mail: dieselbe Suche wie „Show All“, danach genau diese Mail auswählen
      const selectLater = mail => {
        let hdr = mail.hdr;
        try {
          hdr ||= mail.index.folderMessage;
        } catch {} // gewollt: Mail inzwischen verschoben, dann bleibt es bei der Suche
        if (!hdr) {
          return;
        }
        const until = Date.now() + 8000;
        const tryIt = () => {
          const a3 = w.document.getElementById("tabmail")?.currentAbout3Pane;
          let idx = -1;
          try {
            // erst in den Treffern der neuen Suche: solange der Index antwortet, steht noch die vorige Ansicht da
            const ready = this.isSearchFolder(a3?.gFolder) && this.searchRun?.stage != "index";
            idx = ready && a3.gDBView ? a3.gDBView.findIndexOfMsgHdr(hdr, true) : -1;
          } catch {} // gewollt: Suche läuft noch, später erneut
          if (idx >= 0 && a3.threadTree) {
            a3.threadTree.selectedIndex = idx;
            a3.threadTree.scrollToIndex?.(idx);
            return;
          }
          if (Date.now() < until) {
            w.setTimeout(tryIt, 200);
          }
        };
        w.setTimeout(tryIt, 200);
      };
      const render = (card, mails) => {
        const old = d.getElementById("mcRecentMail");
        const body = d.getElementById("detailsBody");
        if (!mails.length || !body) {
          old?.remove();
          return;
        }
        const state = JSON.stringify([card.UID, card.displayName, ...mails.map(m => [m.id, m.subject, m.read, dateText(m.date)])]);
        if (old?.__mcState == state) {
          old.hidden = false; // Thunderbird blendet beim Neuanzeigen alle Abschnitte aus, siehe refresh()
          return;
        }
        const own = new Set([card.primaryEmail, ...(card.emailAddresses || [])].map(a => String(a || "").toLowerCase()));
        const me = new Set([...MailServices.accounts.allIdentities].map(i => (i.email || "").toLowerCase()).filter(Boolean));
        const sec = d.createElement("section");
        sec.id = "mcRecentMail";
        sec.__mcState = state;
        const head = d.createElement("div");
        head.className = "mc-recent-head";
        const h2 = d.createElement("h2");
        h2.textContent = tr("Recent Mail");
        const all = d.createElement("button");
        all.className = "mc-recent-all";
        all.textContent = tr("Show All");
        all.addEventListener("click", () => searchContact(card));
        head.append(h2, all);
        const ul = d.createElement("ul");
        for (const m of mails) {
          const li = d.createElement("li");
          const row = d.createElement("button");
          row.className = "mc-recent-row";
          row.toggleAttribute("mc-unread", !m.read);
          // Absender: der Kontakt, ich oder jemand Drittes (Mail an mehrere)
          const from = String(m.author || "").toLowerCase().match(/[^\s<>,;"']+@[^\s<>,;"']+/g) || [];
          const who = d.createElement("strong");
          who.textContent = from.some(x => own.has(x)) ? (card.displayName || card.primaryEmail)
            : from.some(x => me.has(x)) ? tr("Me") : m.name || from[0] || "";
          const subj = d.createElement("span");
          subj.className = "mc-recent-subject";
          subj.append(who, m.subject ? ` – ${m.subject}` : "");
          const date = d.createElement("span");
          date.className = "mc-recent-date";
          date.textContent = dateText(m.date);
          row.append(subj, date);
          row.addEventListener("click", () => {
            if (searchContact(card)) {
              selectLater(m);
            }
          });
          li.appendChild(row);
          ul.appendChild(li);
        }
        sec.append(head, ul);
        if (old) {
          old.replaceWith(sec);
          return;
        }
        const notes = d.getElementById("notes");
        body.insertBefore(sec, notes?.parentNode == body ? notes : null);
      };
      const refresh = again => {
        const card = cw.detailsPane?.currentCard;
        const addresses = view.hidden || !card || card.isMailList ? []
          : [...new Set([card.primaryEmail, ...(card.emailAddresses || [])].filter(Boolean))];
        const key = addresses.length ? [card.UID, ...addresses].join("|") : null;
        if (key == shownKey && !again) {
          // derselbe Kontakt neu angezeigt (z. B. nach dem Abgleich geändert): Thunderbird blendet dabei alle Abschnitte
          // aus und nur seine eigenen wieder ein
          if (key && d.getElementById("mcRecentMail")?.hidden) {
            render(card, known.get(key) || []);
          }
          return;
        }
        shownKey = key;
        token++;
        cw.clearTimeout(timer);
        if (!key) {
          d.getElementById("mcRecentMail")?.remove();
          return;
        }
        render(card, known.get(key) || []);
        // kurz warten: beim Blättern durch die Liste sucht nur der Kontakt, bei dem man stehen bleibt
        timer = cw.setTimeout(() => collect(card, addresses, key).catch(e => log("recent mail error", e)), START_MS);
      };
      // zurück im Adressbuch: inzwischen gekommene oder gelesene Mails
      const onTab = () => {
        if (w.document.getElementById("tabmail")?.currentTabInfo?.browser?.contentWindow == cw) {
          refresh(true);
        }
      };
      const tabs = w.document.getElementById("tabmail")?.tabContainer;
      tabs?.addEventListener("TabSelect", onTab);
      let queued = false;
      const mo = new cw.MutationObserver(() => {
        if (!queued) {
          queued = true;
          cw.queueMicrotask(() => {
            queued = false;
            try {
              refresh();
            } catch (e) {
              log("recent mail error", e);
            }
          });
        }
      });
      mo.observe(view, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
      mo.observe(d.getElementById("viewContactName") || view, { characterData: true, subtree: true, childList: true });
      setColor();
      refresh();
      restorers.push(() => {
        mo.disconnect();
        token++;
        cw.clearTimeout(timer);
        tabs?.removeEventListener("TabSelect", onTab);
        photo.removeEventListener("load", setColor);
        wrap.before(photo);
        wrap.remove();
        d.getElementById("mcRecentMail")?.remove();
        pane.style.removeProperty("--mc-card-color");
        pane.removeAttribute("mc-card-logo");
        delete d.__mcContactCard;
      });
    };
    const styleContentPages = () => {
      markSearch();
      const uri = sheetURI();
      const tabmail = w.document.getElementById("tabmail");
      if (!uri || !tabmail) {
        return;
      }
      for (const tab of tabmail.tabInfo) {
        const cw = tab.browser?.contentWindow;
        const url = cw?.document?.documentURI || "";
        // Restorer dieses Tabs verfallen mit seinem Fenster
        const winRestorers = { push: fn => this.addWinRestorer(cw, fn) };
        if (cw && url.startsWith("about:preferences")) {
          try {
            hookAppearanceChoice(cw, winRestorers);
          } catch (e) {
            log("appearance choice error", e);
          }
          try {
            hookChatCategory(cw, winRestorers);
          } catch (e) {
            log("chat category error", e);
          }
          try {
            hookPrefCategories(cw, winRestorers);
          } catch (e) {
            log("pref categories error", e);
          }
          try {
            hookPrefKeyboardScroll(cw, winRestorers);
          } catch (e) {
            log("pref keyboard scroll error", e);
          }
          try {
            hookPrefLabelColons(cw, winRestorers);
          } catch (e) {
            log("pref label colons error", e);
          }
          try {
            addPrefTools(cw.document, winRestorers);
          } catch (e) {
            log("pref tools error", e);
          }
          try {
            hookShortcutsLink(cw, winRestorers);
          } catch (e) {
            log("shortcuts link error", e);
          }
        }
        if (cw && url.startsWith("about:addressbook")) {
          try {
            hookAvatars(cw);
            hookEditLayout(cw);
            hookBooksHeader(cw, winRestorers);
            hookSplitterReset(cw.document);
            hookScrollEdge(cw.document, "#cards, .contact-details-scroll", winRestorers);
          } catch (e) {
            log("avatar fix error", e);
          }
          try {
            hookCollectedAddresses(cw, winRestorers);
          } catch (e) {
            log("collected addresses error", e);
          }
          try {
            hookContactSearch(cw, winRestorers);
          } catch (e) {
            log("contact search error", e);
          }
          try {
            hookContactCard(cw, winRestorers);
          } catch (e) {
            log("contact card error", e);
          }
          try {
            hookPhotoDialog(cw, winRestorers);
          } catch (e) {
            log("photo dialog error", e);
          }
          try {
            hookDedupe(cw);
            colorAccountRows(cw.document, winRestorers);
            cacheCardCount(cw.document, winRestorers);
          } catch (e) {
            log("dedupe error", e);
          }
          try {
            hookPersonalBook(cw, winRestorers);
          } catch (e) {
            log("personal book error", e);
          }
          try {
            hookAllContactsLabel(cw, winRestorers);
          } catch (e) {
            log("all contacts label error", e);
          }
          try {
            hookLastContact(cw, winRestorers);
          } catch (e) {
            log("last contact error", e);
          }
          try {
            hookTouchMenu(cw.cardsPane?.cardsList, winRestorers);
            hookTouchMenu(cw.booksList, winRestorers);
          } catch (e) {
            log("touch menu error", e);
          }
        }
        if (!cw || !CONTENT_PAGES.test(url) || cw.__mcSheet == uri || cw.__mcTheme) {
          continue;
        }
        try {
          cw.windowUtils.loadSheetUsingURIString(uri, cw.windowUtils.USER_SHEET);
          cw.__mcSheet = uri;
        } catch (e) {
          log("content sheet error", url, e);
        }
      }
    };
    // (für den Ladeabschluss der Einstellungen im docObserver)
    w.__mcStyleContentPages = styleContentPages;
    this.restorers.push(() => delete w.__mcStyleContentPages);

    // Seitenleisten der übrigen Bereiche ein-/ausblenden wie die Ordnerliste
    // (gleiche Animation wie in der Mail). Bereiche-Leiste und linke Leiste
    // sind eine Spalte („Seitenleiste“, Reihe „Seitenleiste wie Dia“ 2/4): ein
    // Zustand je Fenster, gespeichert von Thunderbird als Zustand der
    // Bereiche-Leiste (xulstore); die linke Leiste jedes Bereichs folgt ihm.
    // Früher je Bereich gespeichert (Pref, beim ersten Start entfernt)
    const SIDE_PREF = "extensions.mailcards.hiddenSidebars";
    // (die frühere Automatik, die Leisten bei Platzmangel selbst einklappte,
    // ist entfernt – Leisten nur noch über die Knöpfe; ihr gemerkter Zustand
    // ließ Leisten sonst zu, auch wenn der Knopf sie öffnen sollte)
    Services.prefs.clearUserPref("extensions.mailcards.autoCollapsed");
    Services.prefs.clearUserPref("extensions.mailcards.autoCollapse");
    // Kalender und Aufgaben teilen sich die Seitenleiste
    const sideKey = mode => (mode == "tasks" ? "calendar" : mode);
    const SIDE_TOGGLE = {
      calendar: () => [w.document.getElementById("calSidebar"), w.document.getElementById("calsidebar_splitter")],
      tasks: () => [w.document.getElementById("calSidebar"), w.document.getElementById("calsidebar_splitter")],
      chat: () => [w.document.getElementById("listPaneBox"), w.document.getElementById("listSplitter")],
      addressBookTab: tab => {
        const doc = tab.browser?.contentDocument;
        return [doc?.getElementById("booksPane"), doc?.getElementById("booksSplitter")];
      },
      preferencesTab: tab => [tab.browser?.contentDocument?.getElementById("pref-category-box"), null],
      contentTab: tab => {
        const doc = tab.browser?.contentDocument;
        const url = doc?.documentURI || "";
        return url.startsWith("about:addons") ? [doc.getElementById("sidebar"), null]
          : url.startsWith("about:accountsettings") ? [doc.getElementById("accountTreeBox"), null]
          : [null, null];
      },
    };
    // Eine gemeinsame Breite für alle Seitenleisten: Wechselt man den Bereich,
    // bekommt dessen Seitenleiste dieselbe Breite – die Knöpfe springen nicht.
    // Zieht man eine Seitenleiste breiter/schmaler, gilt das für alle.
    const WIDTH_PREF = "extensions.mailcards.sidebarWidth";
    // gemeinsame Höchstbreite aller Seitenleisten (CSS-Variable, 360 px wie im Kalender)
    const sideMax = el => {
      const win = el.ownerDocument.defaultView;
      return parseFloat(win.getComputedStyle(el).getPropertyValue("--mt-sidebar-max-width")) || 360;
    };
    const sidebarFor = tab => {
      if (!tab) {
        return [null, null, null];
      }
      if (tab.mode?.name == "mail3PaneTab") {
        const ab = tab.chromeBrowser?.contentWindow;
        return [ab?.document?.getElementById("folderPane"), ab?.document?.getElementById("folderPaneSplitter"), ab];
      }
      const [el, splitter] = SIDE_TOGGLE[tab.mode?.name]?.(tab) || [];
      return [el, splitter, el?.ownerDocument?.defaultView];
    };
    const busy = (el, win) => !el || el.__mcAnimating || win?.__mcAnimating || el.classList.contains("mc-side-hidden");
    const applyCommonWidth = tab => {
      // Einstellungen: eigene feste Breite (206 px wie die Startbreite der übrigen, Gesamtentwurf 4/5; vorher 240 px)
      if (tab?.mode?.name == "preferencesTab") {
        return;
      }
      // (noch keine eigene Breite gespeichert: 206 px wie die Ordnerliste in Apple Mail)
      // (nie breiter als die gemeinsame Höchstbreite, --mt-sidebar-max-width)
      const [el, splitter, win] = sidebarFor(tab);
      // beim Ziehen an der Trennlinie nicht (der verzögerte Abgleich nach dem Bereichswechsel setzte die Breite mitten im
      // Ziehen kurz auf den gespeicherten Wert zurück); gespeichert wird beim Loslassen
      if (busy(el, win) || w.__mcSideDrag) {
        return;
      }
      const W = Math.min(sideMax(el), Services.prefs.getIntPref(WIDTH_PREF, 0) || 206);
      if (W < 160) {
        return;
      }
      // (Mail, Adressbuch: die Spalte des Teilers zählt – sie kann breiter
      // sein als die auf die Höchstbreite begrenzte Leiste)
      const hr = splitter?.localName == "hr" && "width" in splitter;
      const current = hr && splitter.width ? splitter.width : el.getBoundingClientRect().width;
      if (!current || Math.abs(current - W) < 1.5) {
        return;
      }
      // schon gesetzt, nur eine Mindestbreite hält die Leiste breiter (Kalender:
      // 206 px gesetzt, 228 px breit): nicht erneut setzen – sonst lief bei jedem
      // Bereichswechsel und in den ersten 30 s jede Sekunde das Nachmessen der
      // Toolbar dreimal an, ohne dass sich etwas änderte
      if (!hr && el.style.getPropertyValue("width") == `${W}px` && el.style.getPropertyPriority("width") == "important") {
        return;
      }
      el.__mcSetting = Date.now();
      if (splitter?.localName == "hr" && "width" in splitter) {
        // Thunderbirds Pane-Splitter (Mail, Adressbuch) – speichert selbst
        splitter.width = W;
        splitter.dispatchEvent(new win.CustomEvent("splitter-resized", { bubbles: true }));
        // feste Breite aus der Ein-/Ausblend-Animation mitziehen
        if (el.style.getPropertyPriority("width") == "important") {
          el.style.setProperty("width", `${W}px`, "important");
        }
      } else {
        el.style.setProperty("width", `${W}px`, "important");
        if (splitter) {
          el.setAttribute("width", String(W));
          try {
            Services.xulStore.persist(el, "width");
          } catch {} // gewollt: Breite nicht gemerkt, gilt nur für diese Sitzung
        }
      }
      // Toolbar-Kanten (Mail: Beginn der Knöpfe über der Nachricht) neu messen
      for (const ms of [50, 300, 700]) {
        w.setTimeout(() => {
          this.sideEdgeUpdaters?.forEach(fn => fn());
          this.offsetUpdaters?.forEach(fn => fn());
        }, ms);
      }
    };
    const watchWidth = tab => {
      const [el, splitter, win] = sidebarFor(tab);
      // Merkmal gehört dieser Fassung: ein liegengebliebenes „true“ einer älteren
      // (3.2.0 räumte es beim Update ohne Neustart nicht weg) blockiert nicht
      if (!el || el.__mcWidthWatch === this) {
        return;
      }
      el.__mcWidthWatch = this;
      // Startwert: die Breite der Ordnerliste in der Mail
      if (!Services.prefs.getIntPref(WIDTH_PREF, 0) && tab.mode?.name == "mail3PaneTab") {
        const width = Math.round(el.getBoundingClientRect().width);
        if (width >= 160) {
          // nie schmaler als Apple Mails 206 px; Thunderbirds Vorgabe (198) ist keine eigene Wahl
          Services.prefs.setIntPref(WIDTH_PREF, Math.max(width, 206));
        }
      }
      // Nur echtes Ziehen am Trenner zählt als neue Breite – übernommen erst
      // beim Loslassen und nie schmaler als 160 px (nicht das Einrichten der
      // Seite, Animationen oder Thunderbirds Mindestbreiten)
      if (splitter) {
        const onDown = () => {
          win.addEventListener("pointerup", () => win.setTimeout(() => {
            if (busy(el, win)) {
              return;
            }
            const width = Math.round(el.getBoundingClientRect().width);
            if (width >= 160 && Math.abs(width - Services.prefs.getIntPref(WIDTH_PREF, 0)) >= 2) {
              Services.prefs.setIntPref(WIDTH_PREF, width);
            }
          }, 300), { once: true });
        };
        splitter.addEventListener("pointerdown", onDown);
        this.addWinRestorer(win, () => {
          splitter.removeEventListener("pointerdown", onDown);
          if (el.__mcWidthWatch === this) {
            delete el.__mcWidthWatch;
          }
        });
      }
    };
    // Doppelklick auf eine Trennlinie stellt ihre Standardbreite wieder her:
    // Seitenleisten 206 px (gemeinsam), Mail-/Kontaktliste Thunderbirds
    // Standard (die andere Liste zieht mit), Today-Pane 280 px
    const hookSplitterReset = doc => {
      if (!doc || doc.__mcSplitterReset) {
        return;
      }
      doc.__mcSplitterReset = true;
      const SIDEBAR_SPLITTERS = new Set(["folderPaneSplitter", "booksSplitter", "calsidebar_splitter", "listSplitter"]);
      // Teiler fangen den Zeiger beim Drücken ein – Loslassen, Klick und
      // Doppelklick landen dann am Dokument statt am Teiler; deshalb den
      // Teiler vom letzten Drücken merken
      const SPLITTER = "splitter, hr[is='pane-splitter'], [is='pane-splitter']";
      let lastDown = null;
      const onDown = event => {
        const splitter = event.target.closest?.(SPLITTER);
        lastDown = splitter ? { splitter, time: Date.now() } : null;
      };
      const onDblClick = event => {
        const splitter = event.target.closest?.(SPLITTER) ||
          (lastDown && Date.now() - lastDown.time < 800 ? lastDown.splitter : null);
        if (!splitter?.id) {
          return;
        }
        if (SIDEBAR_SPLITTERS.has(splitter.id)) {
          event.preventDefault();
          Services.prefs.clearUserPref(WIDTH_PREF);
          syncSidebarWidth();
        } else if (splitter.id == "messagePaneSplitter") {
          event.preventDefault();
          // Mailliste zurück auf ihre Standardbreite (die Nachricht nimmt den Rest)
          Services.prefs.clearUserPref(LIST_WIDTH_PREF);
          w.setTimeout(() => this.offsetUpdaters?.forEach(fn => fn()), 50);
        } else if (splitter.id == "sharedSplitter") {
          event.preventDefault();
          this.mcButtonsLeft = undefined; // nicht gleich wieder an die Mailliste angleichen
          splitter.width = null;
          w.setTimeout(() => {
            const cards = doc.getElementById("cardsPane")?.getBoundingClientRect();
            const tab = w.document.getElementById("tabmail")?.currentTabInfo;
            const b = tab?.browser?.getBoundingClientRect();
            if (cards?.width && b) {
              this.mcListWidth = Math.round(cards.width);
              this.mcButtonsLeft = b.left + cards.right + 6;
              this.mcListPending = true; // die Mailliste übernimmt die Kante
            }
            updateSideEdge();
          }, 50);
        } else if (splitter.id == "today-splitter") {
          event.preventDefault();
          const panel = doc.getElementById("today-pane-panel");
          if (panel) {
            panel.setAttribute("width", "280");
            panel.style.width = "280px";
            panel.setModeAttribute?.("modewidths", "280");
          }
        }
      };
      doc.addEventListener("mousedown", onDown, true);
      doc.addEventListener("dblclick", onDblClick, true);
      this.addWinRestorer(doc.defaultView, () => {
        doc.removeEventListener("mousedown", onDown, true);
        doc.removeEventListener("dblclick", onDblClick, true);
        delete doc.__mcSplitterReset;
      });
    };

    const syncSidebarWidth = () => {
      const tabmail = w.document.getElementById("tabmail");
      const tab = tabmail?.currentTabInfo;
      const mail = tabmail?.tabInfo?.find(t => t.mode?.name == "mail3PaneTab");
      if (mail) {
        watchWidth(mail);
      }
      watchWidth(tab);
      applyCommonWidth(tab);
    };

    // Spalte ausgeblendet? (einzige Quelle: die Bereiche-Leiste)
    const columnHidden = () => !!w.gSpacesToolbar?.isHidden;
    const columnBusy = () => {
      const tab = w.document.getElementById("tabmail")?.currentTabInfo;
      const [el, , win] = sidebarFor(tab);
      return !!(w.__mcSpacesAnimating || el?.__mcAnimating || win?.__mcAnimating);
    };
    // Bereiche-Leiste an die linke Leiste angleichen (ohne Animation), wenn
    // Thunderbird bzw. das Ziehen nur die linke Leiste ein-/ausgeblendet hat –
    // nie „nur eins von beiden“
    // Bereiche-Leiste ohne Animation umschalten (Ziehen, Thunderbirds eigene
    // Wege): Reste einer früheren Animation an der Toolbar-Zeile entfernen –
    // ein dort stehengebliebener Platz für die Ampel (12 px aus der
    // eingeblendeten Lage) setzte den Seitenleisten-Knopf sonst nach dem
    // Einklappen per Ziehen über die Fensterknöpfe
    const toggleSpacesNow = hidden => {
      w.gSpacesToolbar.toggleToolbar(hidden);
      if (!w.__mcSpacesAnimating) {
        const row = w.document.getElementById("unifiedToolbarContainer");
        row?.style.removeProperty("--mc-tl-reserve");
        row?.style.removeProperty("--mc-tl-flow");
      }
    };
    const spacesFollow = hidden => {
      if (!w.gSpacesToolbar || w.__mcColumnQuiet || w.__mcSideDrag || columnBusy() || columnHidden() == hidden) {
        return;
      }
      toggleSpacesNow(hidden);
    };
    // Mailansicht fertig geladen? Beim Start zeigt Thunderbird die Ordnerliste erst immer und klappt sie Millisekunden
    // später zu, wenn sie zuletzt zu war. Folgte die Bereiche-Leiste diesem Zwischenstand, stand sie rund 30 ms lang
    // da und schob die Knöpfe der Symbolleiste um 5 px. Erst nach dem Laden zählt die Ordnerliste; dann wird angeglichen
    const sideSettled = ab => {
      if (ab.document.readyState == "complete") {
        return true;
      }
      if (!ab.__mcSideLoad) {
        ab.__mcSideLoad = true;
        ab.addEventListener("load", () => ab.setTimeout(() => {
          delete ab.__mcSideLoad;
          if (!ab.closed && !w.closed) {
            applySideState();
          }
        }, 0), { once: true });
      }
      return false;
    };
    // Ordnerliste: Thunderbirds eigene Wege (Ansicht → Layout → Ordnerliste,
    // F9, Teiler) melden sich am Teiler – die Bereiche-Leiste zieht mit
    const hookFolderSplitter = (ab, splitter) => {
      if (splitter.__mcColumn) {
        return;
      }
      splitter.__mcColumn = true;
      const follow = () => ab.setTimeout(() => {
        // (Mailansicht lädt noch: dort klappt die Liste kurz auf und wieder zu, siehe sideSettled)
        if (!ab.closed && sideSettled(ab) && w.document.getElementById("tabmail")?.currentTabInfo?.chromeBrowser?.contentWindow == ab) {
          spacesFollow(!!splitter.isCollapsed);
        }
      }, 0);
      splitter.addEventListener("splitter-collapsed", follow);
      splitter.addEventListener("splitter-expanded", follow);
      this.addWinRestorer(ab, () => {
        splitter.removeEventListener("splitter-collapsed", follow);
        splitter.removeEventListener("splitter-expanded", follow);
        delete splitter.__mcColumn;
      });
    };
    // Übernahme der alten, getrennten Zustände (einmal je Fenster, sobald die
    // Ordnerliste bereit ist): ist Bereiche-Leiste oder Ordnerliste sichtbar,
    // gilt die Seitenleiste als sichtbar; danach den alten Pref entfernen
    const migrateColumn = () => {
      if (w.__mcColumnMigrated || !w.gSpacesToolbar) {
        return;
      }
      const tabmail = w.document.getElementById("tabmail");
      const mail = tabmail?.tabInfo?.find(t => t.mode?.name == "mail3PaneTab");
      const splitter = mail?.chromeBrowser?.contentWindow?.paneLayout?.folderPaneSplitter;
      if (mail && (!splitter || !sideSettled(mail.chromeBrowser.contentWindow))) {
        return; // Ordnerliste noch nicht aufgebaut – beim nächsten Durchlauf bzw. nach dem Laden
      }
      w.__mcColumnMigrated = true;
      const shown = !columnHidden() || (splitter ? !splitter.isCollapsed : false);
      if (columnHidden() == shown) {
        w.gSpacesToolbar.toggleToolbar(!shown);
      }
      if (splitter && splitter.isCollapsed == shown) {
        splitter.isCollapsed = !shown;
      }
      Services.prefs.clearUserPref(SIDE_PREF);
    };
    // für die Prüfungen: Übernahme mit vorgegebenem alten Zustand nachstellen
    w.__mcColumnMigrate = (spacesHidden, folderCollapsed) => {
      const splitter = w.document.getElementById("tabmail")?.tabInfo?.find(t => t.mode?.name == "mail3PaneTab")
        ?.chromeBrowser?.contentWindow?.paneLayout?.folderPaneSplitter;
      w.__mcColumnQuiet = true;
      try {
        w.gSpacesToolbar.toggleToolbar(spacesHidden);
        if (splitter) {
          splitter.isCollapsed = folderCollapsed;
        }
      } finally {
        w.__mcColumnQuiet = false;
      }
      w.__mcColumnMigrated = false;
      migrateColumn();
      return { spaces: !columnHidden(), folder: splitter ? !splitter.isCollapsed : null };
    };
    this.restorers.push(() => {
      delete w.__mcColumnMigrate;
      delete w.__mcColumnMigrated;
    });
    const currentSide = () => {
      const tab = w.document.getElementById("tabmail")?.currentTabInfo;
      const mode = tab?.mode?.name;
      const [el, splitter] = SIDE_TOGGLE[mode]?.(tab) || [];
      return { mode, el, splitter };
    };
    // Thunderbirds eigenes Zuklappen der Leiste (Trenner ganz nach links
    // gezogen) aufheben und abschalten – ein-/ausgeblendet wird über den
    // Seitenleisten-Knopf, sonst bliebe die Leiste nach dem Einblenden leer
    const unCollapse = (el, splitter) => {
      if (splitter?.localName == "splitter") {
        if (splitter.getAttribute("collapse") != "none") {
          splitter.setAttribute("collapse", "none");
        }
        if (splitter.getAttribute("state") == "collapsed") {
          splitter.setAttribute("state", "open");
        }
      }
      if (el?.getAttribute("collapsed") == "true") {
        el.removeAttribute("collapsed");
      }
    };
    // linke Leiste des aktuellen Bereichs an die Spalte angleichen (ohne
    // Animation: Bereichswechsel, Start, Thunderbird blendet die
    // Bereiche-Leiste selbst ein/aus)
    const applySideState = () => {
      migrateColumn();
      if (w.__mcSpacesAnimating || w.__mcColumnQuiet) {
        return;
      }
      const tab = w.document.getElementById("tabmail")?.currentTabInfo;
      if (tab?.mode?.name == "mail3PaneTab") {
        const ab = tab.chromeBrowser?.contentWindow;
        const splitter = ab?.paneLayout?.folderPaneSplitter;
        // (vor der Übernahme nichts angleichen, sie braucht den Zustand beider Teile)
        if (!splitter || ab.__mcAnimating || !w.__mcColumnMigrated) {
          return;
        }
        hookFolderSplitter(ab, splitter);
        if (!!splitter.isCollapsed != columnHidden()) {
          sidePane(tab)?.setHidden(columnHidden());
        }
        return;
      }
      const { el, splitter } = currentSide();
      if (!el || el.__mcAnimating) {
        return;
      }
      unCollapse(el, splitter);
      const hidden = columnHidden();
      el.classList.toggle("mc-side-hidden", hidden);
      splitter?.classList.toggle("mc-side-hidden", hidden);
      placeSideGrip();
    };
    // reverse: Klick während der Animation kehrt sie an der aktuellen Stelle um
    const toggleSpaceSidebar = (reverse = false) => {
      const { mode, el, splitter } = currentSide();
      if (el?.__mcAnimating && reverse) {
        el.__mcReverse?.();
        return;
      }
      if (!el || el.__mcAnimating) {
        return;
      }
      w.__mcSearchGlideStop?.();
      const show = el.classList.contains("mc-side-hidden");
      const DURATION = motionMs(250);
      const curve = cubicBezier(0.25, 0.1, 0.25, 1);
      unCollapse(el, splitter);
      // Kalender, Mehrwochen-Ansicht: Puffer-Wochen schon vor der Vorabrechnung aus dem Aufbau (kalender.js, park) –
      // sie wurden sonst schon im Klick zweimal und danach in jedem Bild neu umbrochen
      if (mode == "calendar") {
        const mw = w.document.getElementById("multiweek-view");
        (mw?.wrappedJSObject || mw)?.__mcPark?.();
      }
      if (show) {
        el.classList.remove("mc-side-hidden");
        splitter?.classList.remove("mc-side-hidden");
        placeSideGrip();
      }
      const full = el.getBoundingClientRect().width;
      if (!full) {
        return;
      }
      // Adressbuch: Mindestbreite der Bücherspalte im Ruhezustand (halo.spaces: 160 px), bevor „mc-side-anim“ sie auf
      // 0 setzt – je Bild gilt dann höchstens die Breite des Bildes als Mindestbreite (--mc-ab-anim-min). Mit 0 drückte
      // das Raster die Spalte im schmalen Fenster (Kontaktliste und Details an ihren Mindestbreiten) auf 88 px, am Ende
      // galten wieder 160 px: Sprung um 72 px beim Ein- und Ausblenden. Obergrenze die Breite vor der Bewegung, nicht die
      // Mindestbreite: stand die Liste auf 161 px, drückte das Raster sie mit 160 px gleich beim Ausblenden vor dem ersten
      // Bild um 1 px zusammen (Ruck, das Aufbau-Bild zählte dann als verloren – lokal 3/10, Windows 2–4/10)
      const abMin = el.id == "booksPane"
        ? parseFloat(el.ownerDocument.defaultView.getComputedStyle(el.ownerDocument.body).getPropertyValue("--ab-pane-min-width")) || 0 : 0;
      el.__mcAnimating = true;
      el.classList.add("mc-side-anim");
      // gespeicherte Breite der Leiste (Inline-Stil) merken und danach wiederherstellen
      const PROPS = ["overflow", "min-width", "width", "max-width"];
      const saved = PROPS.map(p => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
      const kids = [...el.children];
      // (die Kinder behalten während der Bewegung die volle Breite der Leiste: als Innenmaß gerechnet, sonst machen
      // Innenabstände sie breiter als nach der Bewegung und Texte wie „All Address Books“ springen und werden am
      // Ende zusätzlich gekürzt, z. B. 222 statt 205 px in der Adressbuchliste)
      const base = el.clientWidth || full;
      kids.forEach(k => {
        const cs = k.ownerDocument.defaultView.getComputedStyle(k);
        const edge = cs.boxSizing == "border-box" ? 0 : ["paddingInlineStart", "paddingInlineEnd", "borderInlineStartWidth", "borderInlineEndWidth"]
          .reduce((n, prop) => n + (parseFloat(cs[prop]) || 0), 0);
        k.style.setProperty("min-width", `${Math.max(0, base - edge)}px`);
      });
      el.style.setProperty("overflow", "hidden", "important");
      el.style.setProperty("min-width", "0px", "important");
      // Adressbuch: die Rasterspalte der Liste mitziehen, sonst bliebe die
      // Kontaktliste stehen und spränge erst am Ende
      const gridBody = el.id == "booksPane" ? el.ownerDocument.body : null;
      const savedColumn = gridBody?.style.getPropertyValue("--booksSplitter-width");
      // Adressbuch: nur die Rasterspalte setzen, die Liste füllt sie aus –
      // eine eigene Breite ragte über die Spalte, wenn Thunderbird sie bei
      // knappem Fenster schmaler lässt (Kontaktliste und Details haben Mindestbreiten)
      const setW = v => {
        if (gridBody) {
          gridBody.style.setProperty("--booksSplitter-width", `${v}px`);
          gridBody.style.setProperty("--mc-ab-anim-min", `${Math.max(0, Math.min(v, Math.max(abMin, full)))}px`);
          return;
        }
        el.style.setProperty("width", `${v}px`, "important");
        el.style.setProperty("max-width", `${v}px`, "important");
      };
      // Adressbuch: beim Ausblenden die Breite der Kontaktliste merken; beim
      // Einblenden behält sie gleich wieder diese Breite (wie die Mailliste) und
      // die Details geben den Platz ab – sonst schrumpfte die Liste erst nach und
      // nach und drückte die Bücherliste unter ihre Breite (unter Windows sichtbar)
      const shared = gridBody?.querySelector("#sharedSplitter");
      const cardsPane = gridBody?.querySelector("#cardsPane");
      if (gridBody && !show && cardsPane) {
        el.__mcCardsWidth = Math.round(cardsPane.getBoundingClientRect().width);
      }
      if (gridBody && show && shared && el.__mcCardsWidth && "width" in shared) {
        shared.width = el.__mcCardsWidth;
        el.__mcShowing = true;
      }
      // beim Ausblenden gleich die volle Breite festhalten – ohne sie wird die
      // Leiste (min-width 0, overflow hidden) im ersten Bild schmaler und
      // springt dann zurück (Kalender/Aufgaben)
      setW(show ? 0 : full);
      // Kante der Leiste für die Toolbar (--mc-side-right: Seitenleisten-Knopf): linke Kante der Leiste
      // zur Toolbar-Zeile einmal messen, dann pro Bild nur Kante + Breite schreiben (ein Schreiben an der
      // Zeile, kein Messen) – sonst bliebe der Knopf stehen und spränge am Ende (Stufe 2)
      const topDoc = w.document;
      const barRow = topDoc.getElementById("unifiedToolbarContainer");
      const tabNow = topDoc.getElementById("tabmail")?.currentTabInfo;
      const edgeBase = barRow ? (el.ownerDocument != topDoc ? rectOf(tabNow?.browser)?.left || 0 : 0) + rectOf(el).left - rectOf(barRow).left : NaN;
      // Kalender: die Knöpfe beginnen gleich rechts der Leiste (--mc-tab-offset = Kante + 12 px − Anfang der Knöpfe),
      // der Wert wächst also mit der Breite – vom heutigen Wert aus mitführen
      const tabOffset0 = parseFloat(barTarget(topDoc).style.getPropertyValue("--mc-tab-offset"));
      const followTab = mode == "calendar" && Number.isFinite(tabOffset0);
      const W0 = show ? 0 : full;
      // Gemeinsam mit der Bereiche-Leiste (ab Dia 2/4, Ein- und Ausblenden): alle Werte, die das Ausrichten der
      // Toolbar-Zeile (updateSideEdge) an die Zeile und die in sie verlegten Leisten schreibt – Kanten
      // (--mc-side-right, --mc-tab-offset), Listenkopf (--mc-ab-list-right, --mc-task-list-right), Umschalter des
      // Kalenders (--mc-tab-left), Aktionen der Aufgabe (--mc-ta-left), Statusleiste –, einmal für den Endzustand
      // vorab rechnen (Endzustand synchron herstellen, nichts wird gezeichnet, dann zurückstellen) und pro Bild
      // zwischen Anfangs- und Endwert führen. Solange die Bereiche-Leiste animiert, richtet updateSideEdge nicht aus
      // (jedes Schreiben ans Fenster kostet einen vollen Layout-Durchlauf): ohne Vorabrechnung standen diese Werte
      // beim Einblenden ab dem ersten Bild am Endplatz und blieben beim Ausblenden bis zum letzten am Anfang –
      // „New“ und Anzeigeoptionen im Adressbuch sprangen 207 px, „Mark“ in den Aufgaben 28 px, Day/Week/Month im
      // Kalender 96 px (Stufe 4, auf alle Werte und beide Richtungen erweitert)
      const hosts = [barRow, topDoc.getElementById("status-bar"),
        ...["chat-view-toolbox", "viewToggle", "task-addition-box", "task-actions-toolbar"].map(id => topDoc.getElementById(id)),
        topDoc.documentElement].filter(Boolean);
      const snapshot = () => {
        const s = new Map();
        for (const host of hosts) {
          for (let i = 0; i < host.style.length; i++) {
            const n = host.style[i];
            if (n.startsWith("--mc-")) {
              s.set(`${host.id || host.localName}|${n}`, [host, n, host.style.getPropertyValue(n)]);
            }
          }
        }
        return s;
      };
      let edgeRun = null; // [Element, Variable, Anfang, Ende] je Wert, der sich ändert
      if (w.__mcSpacesJump && barRow) {
        const start = snapshot();
        w.__mcDry = true;
        try {
          w.__mcSpacesJump(show ? 1 : 0);
          setW(show ? full : 0);
          topDoc.documentElement.getBoundingClientRect();
          // bis die Werte stillstehen (höchstens vier Durchgänge): Aufgaben rechnen Kopf und Aktionen nach dem
          // gemessenen „+“, das erst mit dem Abstand des vorigen Durchgangs an seinem Platz steht
          let end = null;
          for (let i = 0, before = null; i < 4; i++) {
            this.sideEdgeUpdaters?.forEach(f => f());
            end = snapshot();
            const now = [...end.values()].map(v => v[2]).join("|");
            if (now == before) {
              break;
            }
            before = now;
          }
          edgeRun = [];
          for (const [key, [host, n, v1]] of end) {
            const v0 = start.get(key)?.[2];
            const a = parseFloat(v0), b = parseFloat(v1);
            // (das Wurzelelement nur zurückstellen, nicht je Bild schreiben – das rechnete das ganze Fenster neu)
            if (host != topDoc.documentElement && /px$/.test(v0 || "") && /px$/.test(v1) && Number.isFinite(a) && Number.isFinite(b) && a != b) {
              edgeRun.push([host, n, a, b]);
            }
            // Anfangswerte zurück; Werte, die erst der Trockenlauf anlegte, wieder weg
            if (v0) {
              host.style.setProperty(n, v0);
            } else {
              host.style.removeProperty(n);
            }
          }
        } catch (e) {
          log("dry-run error", e);
          edgeRun = null;
        } finally {
          setW(W0);
          w.__mcSpacesJump(show ? 0 : 1);
          w.__mcDry = false;
        }
      }
      // gemeinsamer Takt (animiere): Fortschritt läuft vor oder nach einer Umkehr zurück. Takt immer aus dem
      // Hauptfenster, auch wenn die Leiste in einem eigenen Dokument liegt (Adressbuch, Einstellungen): jedes Bild
      // schreibt Kanten an die Toolbar-Zeile des Hauptfensters; aus dem Bildtakt des eingebetteten Dokuments kamen
      // sie erst nach dessen Durchrechnen an, das Hauptfenster wurde je Bild zweimal neu berechnet (unter Windows
      // gingen dabei Bilder verloren)
      const anim = animiere(w, {
        dauer: DURATION,
        kurve: curve,
        beiUmkehr: dir => saveState(dir > 0 ? !show : show),
        bild: (p, k, letzt) => {
          const W = full * (show ? p : 1 - p);
          setW(W);
          if (edgeRun) {
            // Fortschritt vom Anfangs- zum Endzustand 0 → 1 (Einblenden: mit der Breite, Ausblenden: gegen sie)
            const q = full ? (show ? W / full : 1 - W / full) : 1;
            for (const [host, n, a, b] of edgeRun) {
              setVar(host, n, `${Math.max(0, Math.round(a + (b - a) * q))}px`);
            }
          } else if (Number.isFinite(edgeBase)) {
            setBarVar(topDoc, "--mc-side-right", `${Math.max(0, Math.round(edgeBase + W))}px`);
          }
          if (followTab && !edgeRun) {
            setBarVar(topDoc, "--mc-tab-offset", `${Math.max(0, Math.round(tabOffset0 + W - W0))}px`);
          }
          // im letzten Bild nicht: ende() stellt gleich darauf die Stile zurück und richtet dann einmal aus – ein
          // Ausrichten davor wäre ein zweiter voller Layout-Durchlauf im selben Bild (mit dem Ende der Bereiche-Leiste
          // im selben Bild der dritte; in der Windows-VM 20–26 ms Skript im Endbild, ein verlorenes Bild)
          if (!letzt) {
            updateSideEdge();
          }
        },
        ende: k => {
          const shown = show == (k >= 1);
          delete el.__mcReverse;
          for (const [prop, value, prio] of saved) {
            if (value) {
              el.style.setProperty(prop, value, prio);
            } else {
              el.style.removeProperty(prop);
            }
          }
          kids.forEach(kid => kid.style.removeProperty("min-width"));
          if (gridBody) {
            gridBody.style.removeProperty("--mc-ab-anim-min");
            if (savedColumn) {
              gridBody.style.setProperty("--booksSplitter-width", savedColumn);
            } else {
              gridBody.style.removeProperty("--booksSplitter-width");
            }
          }
          if (!shown) {
            el.classList.add("mc-side-hidden");
            splitter?.classList.add("mc-side-hidden");
          }
          el.classList.remove("mc-side-anim");
          el.__mcAnimating = false;
          delete el.__mcShowing;
          updateSideEdge();
          sidebarTip?.();
          placeSideGrip();
        },
      });
      el.__mcReverse = () => anim.umkehren();
    };

    // Seitenleiste per Trennlinie ziehen – in allen Bereichen dieselbe Logik
    // (dragPane): breiter/schmaler bis zur gemeinsamen Höchstbreite, unter
    // DRAG_HIDE px sofort und ohne Animation ausgeblendet, im selben Zug
    // zurückgezogen wieder da. Ausgeblendet bleibt am linken Rand eine schmale
    // Greifzone (#mcSideGrip), an der man sie wieder herauszieht. Die Breite
    // von vor dem Ziehen bleibt fürs Einblenden
    // (wie macOS: erst bei halber Mindestbreite, vorher klappte sie schon bei
    // 120 px und damit zu früh ein, kaum dass sie an der Mindestbreite stand)
    const DRAG_HIDE = 80;
    const SIDE_MIN = 160;
    const SIDE_ROOM = 400; // mindestens so viel Platz bleibt der Ansicht daneben
    const SIDE_GRIP = 5; // so breit wie die Trennlinien
    // an einer sichtbaren Leiste ohne eigenen Teiler (Einstellungen) so breit wie
    // deren Greifzone (--mt-grip-reach je Seite dazu, userChrome.css); am
    // Fensterrand der ausgeblendeten Leiste bleibt es bei 5 px
    const SIDE_GRIP_WIDE = SIDE_GRIP + 2 * 4;
    const setSideHidden = (mode, el, splitter, hidden) => {
      if (!hidden) {
        unCollapse(el, splitter);
      }
      el.classList.toggle("mc-side-hidden", hidden);
      splitter?.classList.toggle("mc-side-hidden", hidden);
      updateSideEdge();
      sidebarTip?.();
      placeSideGrip();
      // gezogen ein-/ausgeblendet: die Bereiche-Leiste zieht mit
      spacesFollow(hidden);
    };
    const hideSideNow = (mode, el, splitter) => setSideHidden(mode, el, splitter, true);
    // Seitenleiste des Tabs als Objekt für dragPane
    const sidePane = tab => {
      const mode = tab?.mode?.name;
      const [el, splitter, win] = sidebarFor(tab);
      if (!el || !win) {
        return null;
      }
      const commonWidth = () => Math.min(sideMax(el), Services.prefs.getIntPref(WIDTH_PREF, 0) || 206);
      // Mindestbreite der Leiste: die gemeinsame (SIDE_MIN) oder eine größere aus dem CSS (Kalender: 228 px für den
      // Minikalender) – mit 160 px gerechnet blieb die Kalenderleiste beim Zuziehen über 150 px Zeigerweg bei 228 px
      // stehen und sprang erst bei 80 px weg (ruckelte, klappte scheinbar unvermittelt ein). Eingeklappt wird bei der
      // Hälfte davon (wie macOS)
      const minWidth = () => Math.max(SIDE_MIN, parseFloat(win.getComputedStyle(el).minWidth) || 0);
      const pane = {
        el, splitter, win, mode,
        side: "left",
        width: () => el.getBoundingClientRect().width,
        min: minWidth,
        threshold: () => Math.max(DRAG_HIDE, minWidth() / 2),
      };
      const lock = W => {
        // Thunderbirds Sperre der Breite („width: …px !important“) mitziehen
        if (el.style.getPropertyPriority("width") == "important") {
          el.style.setProperty("width", `${W}px`, "important");
        }
      };
      if (mode == "mail3PaneTab") {
        if (!splitter) {
          return null;
        }
        // Mail: ausgeblendet heißt von Thunderbirds Teiler zugeklappt
        pane.hidden = () => splitter.isCollapsed;
        pane.setHidden = hidden => {
          splitter.isCollapsed = hidden;
          if (!hidden) {
            lock(splitter.width || commonWidth());
          }
          updateSideEdge();
          this.offsetUpdaters?.forEach(fn => fn());
          sidebarTip?.();
          placeSideGrip();
        };
        pane.setWidth = W => {
          splitter.width = W;
          lock(W);
        };
        pane.save = () => splitter.dispatchEvent(new win.CustomEvent("splitter-resized", { bubbles: true }));
      } else {
        const hr = splitter?.localName == "hr" && "width" in splitter;
        pane.hidden = () => el.classList.contains("mc-side-hidden");
        pane.setHidden = hidden => setSideHidden(mode, el, splitter, hidden);
        // ohne eigene Trennlinie (Einstellungen): feste Breite, nur ein-/ausblenden
        if (splitter) {
          pane.setWidth = W => {
            if (hr) {
              splitter.width = W;
            } else {
              el.style.setProperty("width", `${W}px`, "important");
            }
          };
          pane.save = () => {
            if (hr) {
              splitter.dispatchEvent(new win.CustomEvent("splitter-resized", { bubbles: true }));
              return;
            }
            const W = parseFloat(el.style.getPropertyValue("width"));
            if (W) {
              el.setAttribute("width", String(Math.round(W)));
              try {
                Services.xulStore.persist(el, "width");
              } catch {} // gewollt: Breite nicht gemerkt, gilt nur für diese Sitzung
            }
          };
        }
      }
      pane.commonWidth = commonWidth;
      return pane;
    };
    const startSideDrag = event => {
      const pane = sidePane(w.document.getElementById("tabmail")?.currentTabInfo);
      if (!pane || event.button != 0 || pane.el.__mcAnimating || pane.win.__mcAnimating) {
        return;
      }
      // höchstens die gemeinsame Höchstbreite, aber nie so breit, dass die
      // Ansicht daneben (Mailliste, Kalender, Chat) unter ihre Mindestbreite
      // gedrückt wird – Thunderbirds eigener Teiler (jetzt abgeschaltet) hat
      // das bisher selbst begrenzt
      let room = Infinity;
      try {
        const parent = pane.el.parentElement;
        let need = 0;
        for (const c of parent?.children || []) {
          if (c != pane.el && c != pane.splitter && c.getBoundingClientRect().width > 0) {
            need += parseFloat(pane.win.getComputedStyle(c).minWidth) || 0;
          }
        }
        if (parent) {
          room = parent.getBoundingClientRect().width - Math.max(SIDE_ROOM, need);
        }
      } catch {} // gewollt: Platz nicht messbar, Höchstbreite ohne Abzug
      const min = pane.min();
      const max = Math.max(min, Math.min(sideMax(pane.el), room));
      let resized = false;
      // Seitenleiste und Bereiche-Kacheln sind ein gemeinsamer Bereich: an
      // der Schwelle gehen beide zugleich weg bzw. kommen zurück (vorher blieben
      // die Kacheln bis zum Loslassen allein stehen). Der Sprung an der Schwelle
      // ist erlaubt; dazwischen bleibt die Bereiche-Leiste stehen
      w.__mcSideDrag = true;
      dragPane(event, {
        side: "left",
        hidden: pane.hidden,
        width: pane.width,
        threshold: pane.threshold,
        setHidden: h => {
          pane.setHidden(h);
          if (w.gSpacesToolbar && !w.__mcColumnQuiet && columnHidden() != h) {
            toggleSpacesNow(h);
          }
        },
        setWidth: pane.setWidth && (W => {
          pane.setWidth(Math.round(Math.min(max, Math.max(min, W))));
          resized = true;
          updateSideEdge();
        }),
        done: hidden => {
          if (pane.setWidth) {
            if (hidden) {
              // ausgeblendet losgelassen: beim Einblenden wieder die gemeinsame Breite
              pane.setWidth(pane.commonWidth());
            } else if (resized) {
              Services.prefs.setIntPref(WIDTH_PREF, Math.round(pane.width()));
            }
            pane.save?.();
          }
          placeSideGrip();
          updateSideEdge();
          this.offsetUpdaters?.forEach(fn => fn());
          w.__mcSideDrag = false;
          spacesFollow(hidden);
        },
      });
    };
    // Greifzone: bei ausgeblendeter Seitenleiste am linken Rand (gleich rechts
    // der Bereiche-Leiste), bei einer Leiste ohne eigene Trennlinie
    // (Einstellungen) auch an ihrem rechten Rand – eine je Dokument
    const sideGrip = doc => {
      let grip = doc.getElementById("mcSideGrip");
      if (grip) {
        return grip;
      }
      grip = doc.createElementNS("http://www.w3.org/1999/xhtml", "div");
      grip.id = "mcSideGrip";
      grip.setAttribute("aria-hidden", "true");
      grip.style.cssText = `position: fixed; z-index: 10; width: ${SIDE_GRIP}px; display: none;`;
      grip.addEventListener("pointerdown", startSideDrag);
      grip.addEventListener("mousedown", blockNativeSplitter, true);
      doc.documentElement.append(grip);
      this.addWinRestorer(doc.defaultView == w ? null : doc.defaultView, () => grip.remove());
      return grip;
    };
    // Schwebende Seitenleiste (Dia 3/4, unten bei hookSideFloat): Auslösestreifen
    // am Fensterrand mitsetzen; hier nur die Einsprungstellen
    const sideFloat = {};
    const placeSideGrip = () => {
      sideFloat.place?.();
      const pane = sidePane(w.document.getElementById("tabmail")?.currentTabInfo);
      const mainGrip = w.document.getElementById("mcSideGrip");
      if (mainGrip && pane?.el.ownerDocument != w.document) {
        mainGrip.style.display = "none";
      }
      if (!pane) {
        return;
      }
      const grip = sideGrip(pane.el.ownerDocument);
      const hidden = pane.hidden();
      if (!hidden && pane.splitter) {
        grip.style.display = "none";
        return;
      }
      const box = (hidden ? pane.el.parentNode : pane.el).getBoundingClientRect();
      if (!box.height) {
        grip.style.display = "none";
        return;
      }
      const gw = hidden ? SIDE_GRIP : SIDE_GRIP_WIDE;
      grip.style.width = `${gw}px`;
      grip.style.left = `${Math.round(hidden ? box.left : box.right - gw / 2)}px`;
      grip.style.top = `${Math.round(box.top)}px`;
      grip.style.height = `${Math.round(box.height)}px`;
      grip.style.cursor = hidden ? "e-resize" : "col-resize";
      grip.style.display = "block";
    };
    // Fenstergröße geändert oder Bereiche-Leiste ein-/ausgeblendet: neu setzen
    const gripRo = new w.ResizeObserver(() => placeSideGrip());
    const gripBox = w.document.getElementById("tabmail-container");
    gripBox && gripRo.observe(gripBox);
    this.restorers.push(() => gripRo.disconnect());
    // Trennlinie des Bereichs übernehmen (statt Thunderbirds eigenem Ziehen)
    const hookSideDrag = tab => {
      placeSideGrip();
      const [el, splitter, win] = sidebarFor(tab);
      if (!el || !splitter || !win || splitter.__mcSideDrag === this) {
        return;
      }
      splitter.__mcSideDrag = this;
      splitter.addEventListener("pointerdown", startSideDrag);
      splitter.addEventListener("mousedown", blockNativeSplitter, true);
      // Mail: Thunderbird klappt die Ordnerliste auch selbst (Menü Ansicht)
      splitter.addEventListener("splitter-collapsed", placeSideGrip);
      splitter.addEventListener("splitter-expanded", placeSideGrip);
      this.addWinRestorer(win, () => {
        splitter.removeEventListener("pointerdown", startSideDrag);
        splitter.removeEventListener("mousedown", blockNativeSplitter, true);
        splitter.removeEventListener("splitter-collapsed", placeSideGrip);
        splitter.removeEventListener("splitter-expanded", placeSideGrip);
        if (splitter.__mcSideDrag === this) {
          delete splitter.__mcSideDrag;
        }
      });
    };

    // Trennlinien in der Toolbar-Zeile: Seitenleiste, Mailliste, Kontaktliste und Today-Pane reichen optisch bis
    // ganz oben, ihre Teiler aber nur bis unter die Zeile – dort zeigte der Zeiger keinen Doppelpfeil und Ziehen
    // verschob das Fenster. Eine Greifzone (#mcTopGrip, kein Fenster-Ziehbereich) erscheint, sobald der Zeiger in der
    // Zeile über einer Linie steht (nicht über Knöpfen oder Feldern), mit dem Zeiger des Teilers darunter; Ziehen
    // läuft über denselben Weg wie am Teiler selbst (Seitenleiste und Today-Pane: dragPane; Aufgaben: hookTaskView;
    // Mail- und Kontaktliste: Thunderbirds Teiler, Zeigerlage in dessen Seite umgerechnet)
    const TOP_GRIP = 7;
    const topGrip = w.document.createElementNS("http://www.w3.org/1999/xhtml", "div");
    topGrip.id = "mcTopGrip";
    topGrip.setAttribute("aria-hidden", "true");
    topGrip.style.cssText = `position: fixed; z-index: 2147483000; width: ${TOP_GRIP}px; display: none; -moz-window-dragging: no-drag;`;
    w.document.documentElement.append(topGrip);
    let topLine = null;
    // Thunderbirds Teiler (Mail, Adressbuch) aus der Toolbar-Zeile heraus ziehen
    const forwardDrag = (event, splitter) => {
      const sw = splitter.ownerDocument.defaultView;
      const map = e => ({
        button: e.button, buttons: e.buttons,
        clientX: e.clientX + w.mozInnerScreenX - sw.mozInnerScreenX,
        clientY: e.clientY + w.mozInnerScreenY - sw.mozInnerScreenY,
        preventDefault() {},
      });
      splitter._onMouseDown(map(event));
      if (!splitter._dragStartInfo) {
        return;
      }
      try {
        topGrip.setPointerCapture(event.pointerId);
      } catch {} // gewollt: Zeiger schon losgelassen
      const move = e => (splitter._dragStartInfo ? splitter._onMouseMove(map(e)) : end());
      const end = () => {
        topGrip.removeEventListener("pointermove", move);
        topGrip.removeEventListener("pointerup", end);
        topGrip.removeEventListener("lostpointercapture", end);
        if (splitter._dragStartInfo) {
          splitter._onMouseUp(map({ button: 0, buttons: 0, clientX: 0, clientY: 0 }));
        }
        try {
          topGrip.releasePointerCapture(event.pointerId);
        } catch {} // gewollt: Zeiger schon losgelassen
      };
      topGrip.addEventListener("pointermove", move);
      topGrip.addEventListener("pointerup", end);
      topGrip.addEventListener("lostpointercapture", end);
    };
    // sichtbare Teiler mit Linie bis in die Toolbar-Zeile: [Teiler, Start des Ziehens]
    const topLines = () => {
      const tab = w.document.getElementById("tabmail")?.currentTabInfo;
      const out = [];
      const pane = sidePane(tab);
      if (pane?.splitter && !pane.hidden?.()) {
        out.push([pane.splitter, startSideDrag]);
      }
      const page = (tab?.chromeBrowser || tab?.browser)?.contentDocument;
      for (const id of ["messagePaneSplitter", "sharedSplitter"]) {
        const sp = page?.getElementById(id);
        if (sp && typeof sp._onMouseDown == "function" && !sp.isCollapsed && !sp.isDisabled) {
          out.push([sp, e => forwardDrag(e, sp)]);
        }
      }
      const taskSplit = w.document.getElementById("calendar-task-view-splitter");
      if (tab?.mode?.name == "tasks" && w.document.documentElement.hasAttribute("mc-task-side") && w.__mcTaskSideDown) {
        out.push([taskSplit, w.__mcTaskSideDown]);
      }
      if (w.TodayPane?.isVisible && w.__mcTodayDown) {
        out.push([w.document.getElementById("today-splitter"), w.__mcTodayDown]);
      }
      return out.filter(([sp]) => sp);
    };
    // Lage eines Teilers im Hauptfenster (eingebettete Seiten: um ihre Lage auf dem Bildschirm versetzt)
    const lineBox = sp => {
      const r = sp.getBoundingClientRect();
      if (!r.width || !r.height) {
        return null;
      }
      const dx = sp.ownerDocument.defaultView.mozInnerScreenX - w.mozInnerScreenX;
      return { left: r.left + dx, right: r.right + dx };
    };
    const placeTopGrip = event => {
      if (topGrip.hasPointerCapture?.(event.pointerId) || w.__mcSideDrag) {
        return;
      }
      const row = w.document.getElementById("unifiedToolbarContainer");
      const t = event.target;
      if (t == topGrip) {
        return;
      }
      topLine = null;
      if (row && t?.nodeType == 1 && row.contains(t) &&
        !t.closest("button, toolbarbutton, input, textarea, select, a, [role='button'], global-search-bar, search-bar")) {
        const rr = row.getBoundingClientRect();
        for (const [sp, start] of topLines()) {
          const b = lineBox(sp);
          if (b && event.clientX >= b.left - 2 && event.clientX <= b.right + 1) {
            const cursor = sp.ownerDocument.defaultView.getComputedStyle(sp).cursor;
            topLine = { sp, start };
            topGrip.style.cursor = cursor && cursor != "auto" ? cursor : "ew-resize";
            topGrip.style.left = `${Math.round((b.left + b.right) / 2 - TOP_GRIP / 2)}px`;
            topGrip.style.top = `${Math.round(rr.top)}px`;
            topGrip.style.height = `${Math.round(rr.height)}px`;
            break;
          }
        }
      }
      topGrip.style.display = topLine ? "block" : "none";
    };
    const leaveTopGrip = event => {
      if (!topGrip.hasPointerCapture?.(event.pointerId)) {
        topLine = null;
        topGrip.style.display = "none";
      }
    };
    const downTopGrip = event => {
      if (event.button != 0 || !topLine) {
        return;
      }
      topLine.start(event);
    };
    w.addEventListener("pointermove", placeTopGrip, true);
    topGrip.addEventListener("pointerleave", leaveTopGrip);
    topGrip.addEventListener("pointerdown", downTopGrip);
    topGrip.addEventListener("mousedown", blockNativeSplitter, true);
    w.__mcTopLines = () => topLines().map(([sp]) => sp.id);
    this.restorers.push(() => {
      w.removeEventListener("pointermove", placeTopGrip, true);
      topGrip.remove();
      delete w.__mcTopLines;
    });

    // Suchfeld oben rechts: im Adressbuch filtert es die Kontakte, im Kalender
    // die Terminliste, in den Aufgaben die Aufgabenliste, in den Einstellungen die Einstellungen (statt der
    // Mail-Volltextsuche) – die Suchfelder in diesen Seiten entfallen.
    const SEARCH_TARGETS = {
      addressBookTab: {
        label: "Search Contacts",
        input: cw => cw?.cardsPane?.searchInput,
        set: (input, text) => input.overrideSearchTerm(text), // löst dort selbst die Suche aus
      },
      tasks: {
        label: "Search Tasks",
        input: () => w.document.getElementById("task-text-filter-field"),
        set: (input, text) => {
          input.value = text;
          input.dispatchEvent(new w.Event("input", { bubbles: true }));
        },
      },
      // Kalender: Treffer wie bei Apple Kalender im rechten Bereich neben der
      // Ansicht, nach Tagen gruppiert, über alle Termine (CalSearch in
      // kalender.js); Leeren schließt den Bereich (GitHub #53)
      calendar: {
        label: "Search Calendar",
        input: () => ({ value: w.__mcCalSearch?.term || "" }),
        set: (input, text) => CalSearch.set(w, text),
      },
      // Mail: alle Postfächer (Suchordner), Tippen sucht kurz verzögert
      mail3PaneTab: {
        label: "Search All Mailboxes",
        input: () => ({ value: (this.ownsSearch(w.document.getElementById("tabmail")?.currentAbout3Pane) && this.mailSearchTerm) || "" }),
        mail: true,
      },
      preferencesTab: {
        label: "Search Settings",
        input: cw => cw?.document.getElementById("searchInput"),
        set: (input, text) => {
          input.value = text;
          input.dispatchEvent(new input.ownerDocument.defaultView.Event("input", { bubbles: true }));
        },
      },
    };
    this.restorers.push(() => CalSearch.remove(w));
    // Fenster zu bei offener Suche: Beobachter sofort abmelden. Thunderbirds Sammelkalender des Fensters bleibt an
    // den Kalendern angemeldet (beim Schließen meldet Thunderbird nur seinen Verwalter-Beobachter ab); der Beobachter
    // liefe sonst auf dem geschlossenen Fenster weiter und hielte es fest
    w.addEventListener("unload", () => w.__mcCalSearch && CalSearch.unwatch(w), { once: true });
    const currentTarget = () => {
      const tab = w.document.getElementById("tabmail")?.currentTabInfo;
      const target = SEARCH_TARGETS[tab?.mode?.name];
      return target ? { target, cw: tab.browser?.contentWindow } : null;
    };
    const abWindow = () => {
      const tab = w.document.getElementById("tabmail")?.currentTabInfo;
      return tab?.mode?.name == "addressBookTab" ? tab.browser?.contentWindow : null;
    };
    const globalSearch = () => w.document.querySelector("#unifiedToolbarContent global-search-bar");
    // Platzhalter einheitlich „Search …“ je Bereich; in der Mail je Ordner
    // („Search Sent“), bei Sammelordnern „Search All Mailboxes“
    const PLACEHOLDERS = { calendar: "Search Calendar", tasks: "Search Tasks", chat: "Search Chat",
      addressBookTab: "Search Contacts", preferencesTab: "Search Settings" };
    const placeholderText = mode => {
      if (mode == "mail3PaneTab") {
        const base = this.searchBase(w.document.getElementById("tabmail")?.currentAbout3Pane);
        return this.isUnifiedFolder(base) ? tr("Search All Mailboxes") : tr("Search {name}", { name: appleFolderName(base) });
      }
      return tr(PLACEHOLDERS[mode] || "Search");
    };
    const setPlaceholder = mode => {
      const placeholder = globalSearch()?.querySelector('[slot="placeholder"]');
      if (placeholder && !placeholder.hasAttribute("data-l10n-id")) {
        const text = placeholderText(mode);
        if (placeholder.textContent != text) {
          placeholder.textContent = text;
        }
      }
    };
    w.__mcSearchPlaceholder = () => setPlaceholder(w.document.getElementById("tabmail")?.currentTabInfo?.mode?.name);
    this.restorers.push(() => delete w.__mcSearchPlaceholder);
    // Tab, dessen Suchbegriff zuletzt ins Feld kam: nur beim Wechsel des Tabs
    // übernimmt das Feld den Begriff des Bereichs. markTab läuft auch ohne
    // Wechsel (in den ersten 30 s jede Sekunde) – schrieb es dann den alten
    // Begriff zurück, meldete Thunderbird ihn 250 ms später erneut und eine
    // inzwischen getippte Suche war weg (Kalender-Suche)
    let searchTab = null;
    this.restorers.push(() => (searchTab = null));
    const syncSearchForTab = mode => {
      const bar = globalSearch();
      if (!bar) {
        return;
      }
      const target = SEARCH_TARGETS[mode];
      const tab = w.document.getElementById("tabmail")?.currentTabInfo || null;
      const sameTab = !!target && tab == searchTab && w.__mcSearchMode == mode;
      searchTab = target ? tab : null;
      if (w.__mcSearchMode && w.__mcSearchMode != mode) {
        bar.reset(); // leert dabei auch die Suche der verlassenen Seite
      }
      w.__mcSearchMode = target ? mode : null;
      // Platzhalter je Bereich: Thunderbird gibt dem Suchfeld einen eigenen
      // <span slot="placeholder"> – das placeholder-Attribut (nur Ersatzinhalt
      // des Slots) bliebe unsichtbar. Erst nachdem styleSearch Thunderbirds
      // Text abgekoppelt hat (sonst bleibt dessen Übersetzung stehen).
      setPlaceholder(mode);
      // Kapseln der Mail-Suche nur im Mail-Space zeigen; beim Wechsel das
      // Vorschlagsmenü schließen (nicht im Sekundentakt von markTab ohne Wechsel)
      if (!sameTab) {
        // getippter, noch nicht gestarteter Begriff gehört zum verlassenen Tab: nicht im neuen suchen, aber merken
        // und bei der Rückkehr in den Tab nachholen (sonst blieb die Suche verworfen, das Feld ohne Treffer)
        w.clearTimeout(w.__mcMailSearchTimer);
        if (w.__mcMailSearchDue && w.__mcMailSearchDue.a3 != w.document.getElementById("tabmail")?.currentAbout3Pane) {
          w.__mcMailSearchPending = w.__mcMailSearchDue;
        }
        w.__mcMailSearchDue = null;
        this.closeSearchSuggest(w);
      }
      this.renderSearchCaps(w);
      if (target && !sameTab) {
        const term = target.input(currentTarget()?.cw)?.value || "";
        bar.overrideSearchTerm?.(term);
      }
      // zurück im Tab, in dem getippt wurde: die beim Wechsel noch wartende Suche jetzt ausführen
      const pend = w.__mcMailSearchPending;
      if (pend && target?.mail && !sameTab) {
        const a3now = w.document.getElementById("tabmail")?.currentAbout3Pane;
        if (a3now == pend.a3) {
          w.__mcMailSearchPending = null;
          bar.overrideSearchTerm?.(pend.text);
          this.mailSearch(w, pend.text);
        }
      }
      // im anderen Bereich läuft keine Suche mehr: Feld nicht offen stehen lassen
      if (!sameTab) {
        w.__mcSearchSettle?.();
      }
    };
    const hookSearchForwarding = () => {
      const content = w.document.getElementById("unifiedToolbarContent");
      if (!content || content.__mcSearchHook) {
        return;
      }
      content.__mcSearchHook = true;
      const forward = event => {
        if (!w.__mcSearchMode || event.target.localName != "global-search-bar") {
          return;
        }
        event.stopImmediatePropagation();
        event.preventDefault();
        const cur = currentTarget();
        if (cur?.target.mail) {
          const text = event.type == "search" ? event.detail ?? event.target.value : event.detail;
          w.clearTimeout(w.__mcMailSearchTimer);
          // Mail-Ansicht, in der getippt wurde: wechselt der Tab, bevor die verzögerte Suche fällig ist, sucht sie nicht
          // in der neuen Ansicht (sonst übernahm diese die Suche und beendete die im Tab, in dem gesucht wurde)
          const tabmail = w.document.getElementById("tabmail");
          const a3 = tabmail?.currentAbout3Pane;
          // die beim Tabwechsel gemerkte Suche verwirft nur ↩ oder neues Tippen in ihrer eigenen Ansicht: Thunderbirds
          // overrideSearchTerm meldet den beim Wechsel ins Feld geschriebenen Begriff des neuen Tabs 250 ms später als
          // „autocomplete“ zurück – das löschte die gemerkte Suche, bevor man in ihren Tab zurückkam
          if (event.type == "search" || w.__mcMailSearchPending?.a3 == a3) {
            w.__mcMailSearchPending = null;
          }
          const run = () => {
            w.__mcMailSearchDue = null;
            if (tabmail?.currentAbout3Pane == a3) {
              this.mailSearch(w, text || "");
            }
          };
          // ↩: Begriff für die Vorschläge merken (frühere Suchen)
          if (event.type == "search" && text) {
            this.rememberSearch(text);
          }
          // Eingabetaste oder leeres Feld sofort, beim Tippen kurz warten
          if (event.type == "search" || !text) {
            run();
          } else {
            w.__mcMailSearchDue = { a3, text };
            w.__mcMailSearchTimer = w.setTimeout(run, 250);
          }
          return;
        }
        const input = cur?.target.input(cur.cw);
        if (input && event.type == "autocomplete") {
          cur.target.set(input, event.detail || "");
        }
      };
      content.addEventListener("autocomplete", forward, true);
      content.addEventListener("search", forward, true);
      this.restorers.push(() => {
        content.removeEventListener("autocomplete", forward, true);
        content.removeEventListener("search", forward, true);
        delete content.__mcSearchHook;
      });
    };

    // Vorschläge der Suche oben (nur noch im Chat): Thunderbird macht die Liste
    // nur so breit wie das Feld – bei wenig Platz ist das Feld schmal und die
    // Einträge werden abgeschnitten. Die Liste ist darum so breit wie das
    // Suchfeld in voller Breite (--mt-suggest-min im Stilblatt), aber nie
    // breiter als der Platz bis zum Fensterrand (unter Windows ist das Feld
    // auch bei breitem Fenster schmal, das Fenster oft kaum breiter), und
    // schließt mit dem Feld bündig ab: rechts (links bei Schrift von rechts
    // nach links), denn das Feld steht am Ende der Leiste
    const hookSuggestWidth = () => {
      const d = w.document;
      if (d.__mcSuggestWidth) {
        return;
      }
      d.__mcSuggestWidth = true;
      const place = event => {
        const popup = event.target;
        if (popup.id != "PopupGlodaAutocomplete") {
          return;
        }
        const bar = globalSearch();
        const anchor = popup.anchorNode;
        popup.removeAttribute("mc-suggest-wide");
        popup.style.removeProperty("--mc-suggest-width");
        popup.style.removeProperty("--mc-suggest-shift");
        if (!bar || !anchor || !bar.getBoundingClientRect().width) {
          return;
        }
        const f = bar.getBoundingClientRect();
        const a = anchor.getBoundingClientRect();
        const cs = w.getComputedStyle(popup);
        const min = parseFloat(cs.getPropertyValue("--mt-suggest-min")) || 0;
        const edge = parseFloat(cs.getPropertyValue("--mt-suggest-edge")) || 0;
        const rtl = w.getComputedStyle(bar).direction == "rtl";
        // Platz vom Feldende bis zum gegenüberliegenden Fensterrand
        const room = (rtl ? w.innerWidth - f.left : f.right) - edge;
        const width = Math.floor(Math.max(f.width, Math.min(min, room)));
        popup.style.setProperty("--mc-suggest-width", `${width}px`);
        const shift = rtl ? a.right - (f.left + width) : f.right - width - a.left;
        popup.style.setProperty("--mc-suggest-shift", `${Math.round(shift)}px`);
        popup.setAttribute("mc-suggest-wide", "");
      };
      d.addEventListener("popupshowing", place, true);
      this.restorers.push(() => {
        d.removeEventListener("popupshowing", place, true);
        const popup = d.getElementById("PopupGlodaAutocomplete");
        popup?.removeAttribute("mc-suggest-wide");
        popup?.style.removeProperty("--mc-suggest-width");
        popup?.style.removeProperty("--mc-suggest-shift");
        delete d.__mcSuggestWidth;
      });
    };

    // Menüleiste → Help: „halo.spaces“ öffnet das Info-Fenster mit
    // Update-Prüfung, Feedback und „Danke sagen“.
    const hookHelpMenu = () => {
      const d = w.document;
      const popup = d.getElementById("menu_HelpPopup");
      const old = d.getElementById("mcHaloSpaces");
      if (!popup || ownHelpItems.has(old)) {
        return;
      }
      // liegengebliebener Eintrag einer älteren Version (bis 3.35 setzte die Menüleiste ihn beim Entladen
      // zurück): er öffnete das Info-Fenster mit deren Code, also durch unseren ersetzen
      old?.remove();
      d.getElementById("mcCheckUpdatesSeparator")?.remove();
      const sep = d.createXULElement("menuseparator");
      sep.id = "mcCheckUpdatesSeparator";
      const item = d.createXULElement("menuitem");
      item.id = "mcHaloSpaces";
      // ohne „…“ (öffnet nur ein Info-Fenster, wie „About“) und wie die übrigen Einträge ohne Symbol
      item.setAttribute("label", "halo.spaces");
      item.addEventListener("command", () => this.openHaloWindow(w));
      ownHelpItems.add(item);
      const anchor = d.getElementById("aboutName");
      popup.insertBefore(sep, anchor);
      popup.insertBefore(item, anchor);
      this.restorers.push(() => {
        sep.remove();
        item.remove();
      });
    };

    // Ansicht → Vorschauzeilen (Menüleiste und App-Menü → Ansicht): Keine,
    // 1–4 Zeilen, Häkchen am aktuellen Wert; gilt sofort (applyPreviewLines).
    // Nur in der Kartenansicht wirksam, in der Tabelle daher ausgegraut
    // Darstellung → „Show with Light Background“ wie Apple Mail: die gerade
    // angezeigte Nachricht im Dunkelmodus ohne Umfärbung hell zeigen; gilt nur
    // für sie (die nächste Nachricht ist wieder dunkel). Umfärben und
    // Zurückgeben ohne Neuladen übernimmt hookDarkSwitch (liest mw.__mcLight)
    const hookLightMessage = () => {
      const d = w.document;
      const anchorItem = d.getElementById("viewBodyMenu");
      if (!anchorItem || d.getElementById("mcLightMessage")) {
        return;
      }
      const tabmail = d.getElementById("tabmail");
      const patched = new Set();
      const patch = mw => {
        if (!mw || mw.__mcLightPatched || typeof mw.displayMessage != "function") {
          return;
        }
        mw.__mcLightPatched = true;
        const origDisplay = mw.displayMessage;
        const pane = () => mw.getMessagePaneBrowser?.();
        // andere Nachricht: wieder wie eingestellt (dunkel)
        mw.displayMessage = function (uri, ...rest) {
          if (mw.__mcLight && uri != mw.__mcLight) {
            mw.__mcLight = null;
            try {
              pane().browsingContext.prefersColorSchemeOverride = "none";
            } catch {} // gewollt: Nachrichtenbereich schon weg
            mw.__mcDarkSwitch?.syncLight();
          }
          return origDisplay.call(this, uri, ...rest);
        };
        patched.add([mw, origDisplay]);
      };
      const current = () => tabmail?.currentAboutMessage || d.getElementById("messageBrowser")?.contentWindow || null;
      const item = d.createXULElement("menuitem");
      item.id = "mcLightMessage";
      item.setAttribute("type", "checkbox");
      item.setAttribute("label", tr("Show with Light Background"));
      item.addEventListener("command", () => {
        const mw = current();
        if (!mw?.gMessageURI) {
          return;
        }
        patch(mw);
        const light = mw.__mcLight != mw.gMessageURI;
        mw.__mcLight = light ? mw.gMessageURI : null;
        try {
          mw.getMessagePaneBrowser().browsingContext.prefersColorSchemeOverride = light ? "light" : "none";
        } catch (e) {
          log("light message error", e);
        }
        // ohne Neuladen: auf hell das Gemerkte zurückgeben, auf dunkel neu umfärben;
        // ohne Gemerktes (oder ältere Thunderbird-Fassung) wie bisher neu laden
        const ds = mw.__mcDarkSwitch, browser = mw.getMessagePaneBrowser?.();
        try {
          if (ds && light && ds.kept.has(browser?.contentDocument)) {
            ds.restore(browser.contentDocument);
          } else if (ds && !light && browser?.contentDocument) {
            ds.adapt(browser);
          } else {
            mw.ReloadMessage?.();
          }
        } catch (e) {
          log("light message error", e);
          mw.ReloadMessage?.();
        } finally {
          ds?.syncLight();
        }
      });
      anchorItem.after(item);
      const viewPopup = d.getElementById("menu_View_Popup");
      const onView = event => {
        if (event.target != viewPopup) {
          return;
        }
        const mw = current();
        const dark = w.matchMedia("(prefers-color-scheme: dark)").matches;
        item.hidden = !dark;
        item.disabled = !mw?.gMessageURI;
        item.toggleAttribute("checked", !!mw?.gMessageURI && mw.__mcLight == mw.gMessageURI);
      };
      viewPopup?.addEventListener("popupshowing", onView);
      this.restorers.push(() => {
        viewPopup?.removeEventListener("popupshowing", onView);
        item.remove();
        for (const [mw, origDisplay] of patched) {
          try {
            if (mw.__mcLight) {
              mw.getMessagePaneBrowser().browsingContext.prefersColorSchemeOverride = "none";
            }
            mw.displayMessage = origDisplay;
            delete mw.__mcLight;
            mw.__mcDarkSwitch?.syncLight();
            delete mw.__mcLightPatched;
          } catch {} // gewollt: Fenster schon geschlossen, Rückbau nicht mehr nötig
        }
      });
    };
    const hookPreviewMenu = () => {
      const d = w.document;
      if (d.getElementById("mcPreviewLines")) {
        return;
      }
      const values = [0, 1, 2, 3, 4];
      const label = n => (n == 0 ? tr("None|lines") : n == 1 ? tr("1 Line") : tr("{n} Lines", { n }));
      const current = () => Math.max(0, Math.min(4, Services.prefs.getIntPref(PREVIEW_PREF, 1)));
      const choose = n => {
        if (n == 1) {
          Services.prefs.clearUserPref(PREVIEW_PREF); // Standard: nichts im Profil speichern
        } else {
          Services.prefs.setIntPref(PREVIEW_PREF, n);
        }
      };
      const added = [];
      // Menüleiste: Untermenü nach „Layout“
      const layout = d.getElementById("menu_MessagePaneLayout");
      if (layout) {
        const menu = d.createXULElement("menu");
        menu.id = "mcPreviewLines";
        menu.setAttribute("label", tr("Preview Lines"));
        const popup = d.createXULElement("menupopup");
        popup.id = "mcPreviewLinesPopup";
        for (const n of values) {
          const item = d.createXULElement("menuitem");
          item.setAttribute("type", "radio");
          item.setAttribute("name", "mcpreviewlines");
          item.setAttribute("label", label(n));
          item.setAttribute("value", String(n));
          item.addEventListener("command", () => choose(n));
          popup.append(item);
        }
        popup.addEventListener("popupshowing", event => {
          if (event.target != popup) {
            return;
          }
          for (const item of popup.children) {
            item.toggleAttribute("checked", item.getAttribute("value") == String(current()));
          }
        });
        menu.append(popup);
        layout.after(menu);
        added.push(menu);
      }
      // App-Menü → Ansicht: Knopf mit eigener Unteransicht wie „Layout“
      const appLayout = d.getElementById("appmenu_MessagePaneLayout");
      const viewView = d.getElementById("appMenu-viewView");
      if (appLayout && viewView) {
        const view = d.createXULElement("panelview");
        view.id = "mcPreviewLinesView";
        view.className = "PanelUI-subView";
        view.setAttribute("title", tr("Preview Lines"));
        const body = d.createXULElement("vbox");
        body.className = "panel-subview-body";
        for (const n of values) {
          const button = d.createXULElement("toolbarbutton");
          button.className = "subviewbutton subviewbutton-iconic";
          button.setAttribute("type", "radio");
          button.setAttribute("name", "mcpreviewlines");
          button.setAttribute("label", label(n));
          button.setAttribute("value", String(n));
          button.addEventListener("command", () => {
            choose(n);
            w.PanelUI?.hide();
          });
          body.append(button);
        }
        view.append(body);
        view.addEventListener("ViewShowing", () => {
          for (const button of body.children) {
            button.toggleAttribute("checked", button.getAttribute("value") == String(current()));
          }
        });
        viewView.after(view);
        const nav = d.createXULElement("toolbarbutton");
        nav.id = "appmenu_mcPreviewLines";
        nav.className = "subviewbutton subviewbutton-iconic subviewbutton-nav";
        nav.setAttribute("label", tr("Preview Lines"));
        nav.setAttribute("closemenu", "none");
        nav.addEventListener("command", () => w.PanelUI.showSubView("mcPreviewLinesView", nav));
        appLayout.after(nav);
        added.push(view, nav);
      }
      this.restorers.push(() => added.forEach(el => el.remove()));
    };

    // Aufgaben: die Filter („Current Tasks“, „Today“ …) als Menü hinter einem
    // Knopf wie „Quick Filter“ in der Mail statt als Liste in der Seitenleiste.
    // Die Auswahl klickt Thunderbirds eigene Liste (Filterlogik und Speicherung
    // bleiben); der Knopf ist in Akzentfarbe, solange ein anderer Filter als
    // „Current Tasks“ gilt
    // Aufgaben: Filter („Current Tasks“, „Today“ …) und Ansicht (Karten/Tabelle)
    // wie in der Mail über der Liste – Filter-Knopf und „…“ im Listenkopf
    // (#mcListHeader). Die Filter-Auswahl klickt Thunderbirds eigene Liste
    // (Filterlogik und Speicherung bleiben); der Filter-Knopf ist getönt, solange
    // ein anderer Filter als „Current Tasks“ gilt
    const hookTaskFilter = () => {
      const d = w.document;
      const group = d.getElementById("task-tree-filtergroup");
      if (!group || d.getElementById("mcTaskFilterPopup")?.__mcOwner === HOOK_OWNER) {
        return;
      }
      d.getElementById("mcTaskFilterPopup")?.remove();
      d.getElementById("mcTaskFilter")?.remove(); // (Knopf der Toolbar früherer Fassungen)
      const popup = d.createXULElement("menupopup");
      popup.id = "mcTaskFilterPopup";
      popup.__mcOwner = HOOK_OWNER;
      (d.getElementById("mainPopupSet") || d.querySelector("popupset") || d.documentElement).append(popup);
      const sync = () => {
        this.updateListHeader(w);
      };
      // Sortieren (Aufgaben 4/5) wie Apple Erinnerungen: Sort By ▸ Fälligkeit,
      // Priorität, Titel, Erstellungsdatum, Trenner, Aufsteigend/Absteigend –
      // über Thunderbirds Sortierung der Aufgabenliste (gilt für Karten und
      // Tabelle, bleibt gespeichert wie ein Klick auf den Spaltenkopf)
      const sortMenu = () => {
        const tree = d.getElementById("calendar-task-tree");
        const view = tree?.mTreeView;
        const cur = view?.selectedColumn?.getAttribute("itemproperty");
        const dir = view?.sortDirection == "descending" ? "descending" : "ascending";
        const menu = d.createXULElement("menu");
        menu.id = "mcTaskSortMenu";
        menu.setAttribute("label", tr("Sort By"));
        const pop = d.createXULElement("menupopup");
        const radio = (name, label, checked, fn) => {
          const item = d.createXULElement("menuitem");
          item.setAttribute("type", "radio");
          item.setAttribute("name", name);
          item.setAttribute("label", tr(label));
          if (checked) {
            item.setAttribute("checked", "true");
          }
          item.addEventListener("command", fn);
          return item;
        };
        const sortBy = (prop, direction) => {
          const col = tree?.querySelector(`treecol[itemproperty="${prop}"]`);
          if (!col || !view) {
            return;
          }
          for (const c of tree.querySelectorAll("treecol[sortDirection]")) {
            c.removeAttribute("sortDirection");
          }
          view.selectedColumn = col;
          view.sortDirection = direction;
          col.setAttribute("sortDirection", direction);
          try {
            tree.sortItems();
            tree.invalidate();
            tree.persistColumnState?.();
          } catch (e) {
            log("task sort error", e);
          }
        };
        for (const [prop, label] of [["dueDate", "Due Date"], ["priority", "Priority"], ["title", "Title"], ["creationDate", "Creation Date"]]) {
          const item = radio("mctasksort", label, cur == prop, () => sortBy(prop, dir));
          item.dataset.sort = prop;
          pop.append(item);
        }
        pop.append(d.createXULElement("menuseparator"));
        for (const [key, label] of [["ascending", "Ascending"], ["descending", "Descending"]]) {
          const item = radio("mctasksortdir", label, dir == key, () => sortBy(cur || "dueDate", key));
          item.dataset.dir = key;
          pop.append(item);
        }
        menu.append(pop);
        return menu;
      };
      popup.addEventListener("popupshowing", event => {
        if (event.target != popup) {
          return;
        }
        if (popup.dataset.kind == "view") {
          // „list“ bleibt der gespeicherte Wert (Kompatibilität), heißt aber wie in der Mail „Kartenansicht“
          popup.replaceChildren(...[["list", "Card View"], ["board", "Kanban View"]].map(([key, label]) => {
            const item = d.createXULElement("menuitem");
            item.setAttribute("type", "radio");
            item.setAttribute("name", "mctaskview");
            item.setAttribute("label", tr(label));
            item.dataset.view = key;
            if (taskView() == key) {
              item.setAttribute("checked", "true");
            }
            item.addEventListener("command", () => setTaskView(w, key));
            return item;
          }), d.createXULElement("menuseparator"), sortMenu());
          return;
        }
        popup.replaceChildren(...[...group.querySelectorAll("radio")].map(radio => {
          const item = d.createXULElement("menuitem");
          item.setAttribute("type", "radio");
          item.setAttribute("name", "mctaskfilter");
          item.setAttribute("label", radio.label || radio.getAttribute("label") || radio.value);
          if (radio.selected || group.value == radio.value) {
            item.setAttribute("checked", "true");
          }
          item.addEventListener("command", () => {
            // Thunderbirds eigene Umschaltung: setzt Liste und Auswahl gemeinsam
            // (ein Klick auf das ausgeblendete Optionsfeld erreicht die Liste
            // nicht immer – sie zeigte dann weiter den alten Filter)
            if (typeof w.taskViewUpdate == "function") {
              w.taskViewUpdate(radio.value);
            } else {
              radio.click();
            }
            w.setTimeout(sync, 0);
          });
          return item;
        }));
      });
      group.addEventListener("command", sync);
      group.addEventListener("select", sync);
      sync();
      this.restorers.push(() => {
        popup.remove();
        group.removeEventListener("command", sync);
        group.removeEventListener("select", sync);
      });
    };

    // Ansicht → Layout (Menüleiste, App-Menü): die Mailliste gibt es nur als
    // Karten (Tabellenansicht gestrichen, Maintainer 25.11.2026), also keine
    // Wahl der Anordnung mehr – „Classic“, „Wide“, „Vertical“ samt Trenner
    // ausgeblendet (syncListView hält Karten/vertikal), ebenso „Message List
    // Header“ (ohne Wirkung, eigener Listenkopf); Ordner- und Nachrichtenbereich bleiben
    const hookLayoutMenus = () => {
      const d = w.document;
      if (d.getElementById("messagePaneVertical")?.__mcLayout) {
        return;
      }
      for (const id of ["messagePaneClassic", "messagePaneWide", "messagePaneVertical", "viewMenuAfterPaneVerticalSeparator",
        "appmenu_messagePaneClassic", "appmenu_messagePaneWide", "appmenu_messagePaneVertical", "appmenu_viewMenuAfterPaneVerticalSeparator",
        "menu_toggleThreadPaneHeader", "appmenu_toggleThreadPaneHeader"]) {
        const el = d.getElementById(id);
        if (el && !el.hidden) {
          el.hidden = true;
          this.restorers.push(() => (el.hidden = false));
        }
      }
      const mark = d.getElementById("messagePaneVertical");
      if (mark) {
        mark.__mcLayout = true;
        this.restorers.push(() => delete mark.__mcLayout);
      }
    };

    // Gibt es oben das Suchfeld? (fehlt, wenn die globale Suche/Indexierung
    // aus ist oder es aus der Toolbar entfernt wurde) – nur dann blendet
    // userChrome.css die Suchfelder in Einstellungen, Adressbuch, Aufgaben aus
    const markSearch = () => {
      const has = !!w.document.querySelector('#unifiedToolbarContent > li[item-id="search-bar"]');
      w.document.documentElement.toggleAttribute("mc-search", has);
      for (const tab of w.document.getElementById("tabmail")?.tabInfo || []) {
        tab.browser?.contentDocument?.documentElement?.toggleAttribute("mc-search", has);
      }
    };
    // Import/Export-Tab (about:import): mc-import am Fenster, dort entfällt
    // das Suchfeld im Kopf (spaces.css)
    const markImportTab = () => {
      if (w.closed) {
        return;
      }
      const info = w.document.getElementById("tabmail")?.currentTabInfo;
      const spec = info?.mode?.name == "contentTab" ? info.browser?.currentURI?.spec || "" : "";
      w.document.documentElement.toggleAttribute("mc-import", spec.startsWith("about:import"));
    };
    w.__mcMarkImportTab = markImportTab;
    w.__mcSideEdgeNow = () => this.sideEdgeUpdaters?.forEach(fn => fn());
    const markTab = () => {
      hookSearchForwarding();
      hookSuggestWidth();
      this.hookSearchSuggest(w);
      hookHelpMenu();
      hookPreviewMenu();
      hookLightMessage();
      try {
        hookMenubar(w, this.restorers);
      } catch (e) {
        log("menubar error", e);
      }
      try {
        hookMenuToggle(w, this.restorers);
      } catch (e) {
        log("menu toggle error", e);
      }
      hookNewTabMenus(w.document, this.restorers);
      // Aufgaben-Hooks fragen den Kalender-Manager – erst, wenn Thunderbird
      // den Kalender dieses Fensters lädt (loadCalendarComponent). Vorher lud
      // der Manager die Kalender zu früh: Kalender von Add-on-Anbietern, die
      // noch nicht bereit waren, blieben deaktiviert (GitHub #38)
      if (w.loadCalendarComponent && !w.loadCalendarComponent.hasBeenCalled) {
        if (!w.__mcTaskHookWait) {
          w.__mcTaskHookWait = w.setTimeout(() => {
            w.__mcTaskHookWait = 0;
            if (!w.closed) {
              markTab();
            }
          }, 200);
        }
      } else {
        try {
          hookTaskFilter();
          hookTaskLists(w, this.restorers);
          hookTaskArchive(w, this.restorers);
          hookTaskSeriesGuard(w, this.restorers);
          relinkTaskTree(w, this.restorers);
          hookTaskView(w, this.restorers);
          hookTaskStageMenus(w, this.restorers);
          hookTaskCards(w, this.restorers);
          hookTaskInfo(w, this.restorers);
          hookFollowingOccurrences(w, this.restorers);
          hookOccurrencePrompt(w, this.restorers);
          hookTaskOpen(w, this.restorers);
        } catch (e) {
          log("task filter error", e);
        }
      }
      try {
        hookLayoutMenus();
      } catch (e) {
        log("layout menu error", e);
      }
      this.todayPaneEverywhere(w);
      this.hideTodayPaneInChatOnce(w);
      this.syncTodayModes(w);
      styleContentPages();
      applySideState();
      w.setTimeout(applySideState, 400);
      w.setTimeout(applySideState, 1500);
      w.setTimeout(styleContentPages, 400);
      w.setTimeout(styleContentPages, 1500);
      const mode = w.document.getElementById("tabmail")?.currentTabInfo?.mode?.name;
      w.document.documentElement.toggleAttribute(
        "mc-mail",
        mode == "mail3PaneTab" || mode == "mailMessageTab"
      );
      w.document.documentElement.setAttribute("mc-tab", mode || "");
      markImportTab();
      // (Glasröhre: Add-ons und Kontoeinstellungen als eigener Tab haben eine Seitenleiste; beim ersten Öffnen steht die
      // Adresse noch auf about:blank, darum nach dem Laden noch einmal, Board …UziIk)
      this.sideEdgeUpdaters?.forEach(fn => fn());
      w.setTimeout(() => {
        markImportTab();
        this.sideEdgeUpdaters?.forEach(fn => fn());
      }, 400); // Adresse des neuen Tabs steht evtl. erst später
      markSearch();
      if (mode == "calendar") {
        w.document.getElementById("month-view")?.__mcMoreRefresh?.();
      }
      syncSearchForTab(mode);
      this.updateListHeader(w);
      syncSidebarWidth();
      w.setTimeout(syncSidebarWidth, 400); // Inhalte (Adressbuch …) evtl. später
      const current = w.document.getElementById("tabmail")?.currentTabInfo;
      hookSideDrag(current);
      w.setTimeout(() => hookSideDrag(current), 400);
      updateSideEdge();
      // Inhalt (Adressbuch, Einstellungen) ist evtl. erst später aufgebaut
      w.setTimeout(updateSideEdge, 300);
      w.setTimeout(updateSideEdge, 1200);
      // Tab-Leiste erscheint/verschwindet mit dem zweiten Tab → Kanten neu messen
      w.setTimeout(() => this.offsetUpdaters?.forEach(fn => fn()), 50);
      // Knöpfe der Mail schon vor dem ersten Bild des Bereichs einklappen: Thunderbird blendet beim Wechsel die Knöpfe
      // des Bereichs wieder ein, der Bereich davor hat ihr Einklappen (mc-squeezed) zurückgenommen, und gemessen wurde
      // erst nach 50 ms – bis dahin standen „Verschieben“ und „Markieren“ als Thunderbird-Knöpfe da und verschwanden
      // dann (gemessen: im ersten gezeichneten Bild nach dem Wechsel in die Mail, 1500 px). Im nächsten Bildwechsel, also
      // nach Thunderbirds eigenem Umschalten der Leiste und vor dem Zeichnen
      w.requestAnimationFrame(() => this.offsetUpdaters?.forEach(fn => fn()));
    };
    // Adressbuch beim ersten Öffnen: Spaltenbreiten (Adressbuchliste wie die Ordnerliste, Kontaktliste wie die
    // Mailliste) gleich nach Thunderbirds eigenem Aufbau setzen, vor dem ersten Bild mit Inhalt – der Abgleich beim
    // Bereichswechsel fand die Seite noch leer und griff erst mit den Nachläufen nach 300/400 ms, bis dahin standen
    // Thunderbirds Breiten da (gemessen bei 1518 px: Adressbuchliste 161 → 206, Kontaktliste 505 → 459 px nach rund
    // 250 ms, der Platzhalter des leeren Adressbuchs sprang mit)
    w.__mcAbWidthsEarly = () => {
      try {
        syncSidebarWidth();
        updateSideEdge();
      } catch (e) {
        log("address book widths error", e);
      }
    };
    this.addWinRestorer(w, () => delete w.__mcAbWidthsEarly);
    // Esc in Einstellungen, Kalender, Adressbuch usw. schließt diesen Tab und
    // führt zurück zur vorherigen Ansicht (die Tab-Leiste ist ausgeblendet).
    // (ein Nachrichten-Tab gehört nicht dazu: ohne Tab-Leiste käme man aus ihm
    // sonst nur mit ⌘W zurück)
    const MAIL_MODES = new Set(["mail3PaneTab"]);
    const onEscape = event => {
      if (event.key != "Escape" || event.defaultPrevented ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
      }
      const tabmail = w.document.getElementById("tabmail");
      const tab = tabmail?.currentTabInfo;
      if (!tab || MAIL_MODES.has(tab.mode?.name) || tabmail.tabInfo.length < 2) {
        return;
      }
      // Webseite im Tab: Esc geht an die Seite, der Tab bleibt
      if (escapeBelongsToPage(event, tab)) {
        return;
      }
      // Konto einrichten nicht versehentlich mit Esc verwerfen
      if (/^about:accountsetup/.test(tab.browser?.currentURI?.spec || "")) {
        return;
      }
      // laufenden Import nicht mit Esc abbrechen (der Tab hielte ihn an)
      if (importBusy(tab)) {
        return;
      }
      // Text in einem Eingabefeld: Esc leert zuerst nur das Feld
      const target = event.composedTarget || event.target;
      if (target && /^(input|textarea)$/i.test(target.localName) && target.value) {
        return;
      }
      // offenes Menü oder Dialog: Esc schließt zuerst diesen
      const doc = target?.ownerDocument;
      if (doc?.querySelector("menupopup[open], panel[open], dialog[open]") ||
          w.document.querySelector("menupopup[open], panel[open]")) {
        return;
      }
      // Kontakt wird bearbeitet (auch ein neuer): Esc schließt den Tab nicht,
      // sonst wären die Änderungen ohne Rückfrage weg
      if (tab.browser?.contentWindow?.detailsPane?.isEditing) {
        return;
      }
      event.preventDefault();
      tabmail.closeTab(tab);
    };
    const hooked = new WeakSet();
    const hookEscape = () => {
      const tabmail = w.document.getElementById("tabmail");
      const targets = [w];
      for (const tab of tabmail?.tabInfo || []) {
        const cw = (tab.browser || tab.chromeBrowser)?.contentWindow;
        if (cw) {
          targets.push(cw);
        }
      }
      for (const target of targets) {
        if (!hooked.has(target)) {
          hooked.add(target);
          target.addEventListener("keydown", onEscape);
          this.addWinRestorer(target == w ? null : target, () => target.removeEventListener("keydown", onEscape));
        }
      }
    };

    // Seitenleisten-Knopf wie Apple Mail (statt das Bereiche-Menü zu öffnen):
    // blendet die ganze Spalte aus/ein – Bereiche-Leiste und die linke Leiste
    // des Bereichs (Ordnerliste, Kalenderliste, Adressbücher …) gleichzeitig,
    // mit gleicher Dauer und Kurve. Ein Klick währenddessen kehrt beide um.
    // Bereiche bleiben über ⌃1–⌃5 bzw. das Menü erreichbar.
    const toggleSidebar = () => {
      w.__mcSearchGlideStop?.(); // (ein gerade wachsendes Suchfeld zuerst an seine Endlage)
      // schwebt die Leiste gerade, sofort weg – der Knopf blendet sie richtig ein
      sideFloat.end?.(false);
      const spaces = w.gSpacesToolbar;
      const tab = w.document.getElementById("tabmail")?.currentTabInfo;
      const mail = tab?.mode?.name == "mail3PaneTab";
      const ab = mail ? tab.chromeBrowser?.contentWindow : null;
      const folder = ab?.paneLayout?.folderPaneSplitter;
      const side = mail ? null : currentSide().el;
      const sideBusy = mail ? !!ab?.__mcAnimating : !!side?.__mcAnimating;
      const after = () => {
        sidebarTip?.();
        placeSideGrip();
      };
      if (w.__mcSpacesAnimating || sideBusy) {
        if (w.__mcSpacesAnimating) {
          this.animateSpaces(w, after, true);
        }
        if (sideBusy) {
          if (mail) {
            this.animateSidebar(ab, folder, after, true);
          } else {
            toggleSpaceSidebar(true);
          }
        }
        return;
      }
      // sichtbar, wenn eins von beiden sichtbar ist (sollte nie getrennt sein)
      const sideShown = mail ? !!folder && !folder.isCollapsed : !!side && !side.classList.contains("mc-side-hidden");
      const show = !(spaces && !spaces.isHidden) && !sideShown;
      const withSpaces = spaces && !!spaces.isHidden == show;
      if (withSpaces) {
        this.animateSpaces(w, after);
      }
      if (mail && folder && !!folder.isCollapsed == show) {
        this.animateSidebar(ab, folder, after, false, withSpaces);
        // Einblenden: die Platzaufteilung der Toolbar (Pillen, Suchfeld, „»“) gilt für den Endzustand – einmal
        // dort rechnen (Endzustand synchron herstellen, nichts wird gezeichnet) und zurückstellen; sonst würde
        // sie erst am Ende neu verteilt und alles spränge (Stufe 4). Ausblenden: dort nur den Abstand nach
        // „Verfassen“ fürs Ende messen (mit der Pillenverteilung des Endes, sonst endete er im schmalen Fenster
        // 3 px daneben), danach die Pillen wieder wie am Anfang verteilen – sie passten sonst am Anfang nicht.
        // In beiden Richtungen gleitet der Abstand dann je Bild vom Anfangs- zum Endwert (vorher stand er beim
        // Einblenden ab dem ersten Bild am Endwert und beim Ausblenden bis zum letzten am Anfangswert: alle Knöpfe
        // rechts von „Verfassen“ sprangen 55 px)
        if ((!withSpaces || w.__mcSpacesJump) && ab.__mcJump) {
          const bar = barTarget(w.document);
          const write = w.document.querySelector('#unifiedToolbarContent > li[item-id="write-message"]');
          const gapNow = () => (write ? parseFloat(w.getComputedStyle(write).marginInlineEnd) : NaN);
          const gapStart = gapNow();
          const gapVar = bar.style.getPropertyValue("--mc-write-gap");
          let gapEnd = NaN;
          // Abstand vor der Mittelgruppe (Antworten … Markieren steht mittig zwischen „Verfassen“ und Suchfeld):
          // gleitet ebenso vom Anfangs- zum Endwert – sonst sprang die Gruppe, wenn am Ende Pillen dazukommen
          // oder am Anfang weichen (die Mitte verschiebt sich um die halbe Pillenbreite)
          const mid = w.document.querySelector('#unifiedToolbarContent > li[item-id="write-message"] + li[item-id="spacer"]');
          const midStart = mid ? mid.getBoundingClientRect().width : NaN;
          let midEnd = NaN;
          // Anteil der Bewegung am Einzug der Knöpfe ablesen (nicht an der Zeitkurve): so laufen „Verfassen“ und die
          // Mittelgruppe im selben Takt, die Gruppe eilt nie voraus oder hinterher
          const leadNow = () => parseFloat(bar.style.getPropertyValue("--mc-toolbar-offset"));
          const leadStart = leadNow();
          let leadEnd = NaN;
          w.__mcDry = true;
          try {
            if (withSpaces) {
              w.__mcSpacesJump(show ? 1 : 0);
            }
            ab.__mcJump(1);
            // Endzustand wie nach der Bewegung: Thunderbird verteilt dort mehrmals neu (Größenänderungen der Zeile), der
            // Abstand nach „Verfassen“ wächst je Durchgang nur um den Platz, den das Suchfeld gerade übrig lässt – erst
            // im zweiten steht er bei seinem Endwert. Mit nur einem Durchgang lag er im schmalen Fenster ohne Today-Pane
            // 20 px zu klein (49 statt 69 px): die Knöpfe rechts von „Verfassen“ liefen der Seitenleiste voraus und
            // sprangen im letzten Bild zurück
            for (let i = 0, vorher = NaN; i < 4; i++) {
              w.document.documentElement.getBoundingClientRect();
              this.offsetUpdaters?.forEach(fn => fn());
              const jetzt = gapNow();
              if (Math.abs(jetzt - vorher) < 1) {
                break;
              }
              vorher = jetzt;
            }
            gapEnd = gapNow();
            midEnd = mid ? mid.getBoundingClientRect().width : NaN;
            leadEnd = leadNow();
          } catch (e) {
            log("dry-run error", e);
          } finally {
            ab.__mcJump(0);
            if (withSpaces) {
              w.__mcSpacesJump(show ? 0 : 1);
            }
            w.__mcDry = false;
          }
          if (!show) {
            // Pillen und Suchfeld wieder für den Anfang verteilen (Ausblenden: bis zum Ende so)
            w.__mcDry = true;
            try {
              w.document.documentElement.getBoundingClientRect();
              this.offsetUpdaters?.forEach(fn => fn());
            } catch (e) {
              log("dry-run error", e);
            } finally {
              w.__mcDry = false;
            }
          }
          // Abstand und Kanten für den Anfangszustand wieder herstellen (die Vorabrechnung schrieb die Endwerte)
          if (gapVar) {
            bar.style.setProperty("--mc-write-gap", gapVar);
          } else {
            bar.style.removeProperty("--mc-write-gap");
          }
          if (Number.isFinite(gapStart) && Number.isFinite(gapEnd) && Math.abs(gapEnd - gapStart) >= 1) {
            ab.__mcGapRun = [gapStart, gapEnd];
          }
          if (Number.isFinite(midStart) && Number.isFinite(midEnd)) {
            const content = mid.parentNode;
            ab.__mcMidRun = [midStart, midEnd, leadStart, leadEnd];
            bar.style.setProperty("--mc-mid-gap", `${midStart.toFixed(2)}px`);
            content.setAttribute("mc-mid-run", "");
            ab.__mcMidEnde = () => {
              content.removeAttribute("mc-mid-run");
              bar.style.removeProperty("--mc-mid-gap");
            };
          }
          w.document.documentElement.getBoundingClientRect();
          this.offsetUpdaters?.forEach(fn => fn());
        }
      } else if (!mail && side && side.classList.contains("mc-side-hidden") == show) {
        toggleSpaceSidebar();
      }
    };
    const hookSidebarButton = () => {
      const button = w.document.getElementById("spacesPinnedButton");
      if (!button || button.dataset.mcSidebar) {
        return;
      }
      button.dataset.mcSidebar = "1";
      const popup = button.querySelector("menupopup");
      const blockPopup = event => event.preventDefault();
      const onPress = event => {
        if (event.type == "mousedown" && event.button != 0) {
          return;
        }
        if (event.type == "keydown" && event.key != "Enter" && event.key != " ") {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        toggleSidebar();
      };
      popup?.addEventListener("popupshowing", blockPopup);
      button.addEventListener("mousedown", onPress, true);
      button.addEventListener("keydown", onPress, true);
      // Tooltip je nach Zustand: „Hide Sidebar“ bzw. „Show Sidebar“
      const oldTooltip = button.getAttribute("tooltiptext");
      const updateTip = () => {
        button.setAttribute("tooltiptext", columnHidden() ? tr("Show Sidebar") : tr("Hide Sidebar"));
      };
      updateTip();
      sidebarTip = updateTip; // nach der Animation erneut aufrufen
      button.addEventListener("mouseenter", updateTip);
      this.restorers.push(() => {
        popup?.removeEventListener("popupshowing", blockPopup);
        button.removeEventListener("mousedown", onPress, true);
        button.removeEventListener("keydown", onPress, true);
        button.removeEventListener("mouseenter", updateTip);
        delete button.dataset.mcSidebar;
        sidebarTip = null;
        if (oldTooltip) {
          button.setAttribute("tooltiptext", oldTooltip);
        } else {
          button.removeAttribute("tooltiptext");
        }
      });
    };

    // Tastenkürzel wie „Seitenleiste ausblenden/einblenden“ in Apple Mail: dieselbe Aktion wie der
    // Seitenleisten-Knopf (GitHub #56). macOS ⌃⌘S, Windows und Linux Strg+B (GitHub #59; paneShortcut) –
    // nur im Hauptfenster; im Verfassen-Fenster und in der Notiz der Aufgaben bleibt Strg+B fett
    const OS = Services.appinfo.OS;
    // steht der Fokus in einem Feld mit Formatierung (designMode bzw. contenteditable)?
    const richTextFocus = () => {
      try {
        const el = Services.focus.focusedElement, fw = Services.focus.focusedWindow;
        return fw?.document?.designMode == "on" || !!el?.isContentEditable;
      } catch {
        return false; // gewollt: ohne Auskunft gilt das Kürzel
      }
    };
    // Kürzel im App-Menü (☰) anzeigen: Thunderbird liest „key“ nur beim ersten Öffnen einer Ansicht
    const showAppShortcut = (id, key) => {
      const button = w.document.getElementById(id);
      if (!button) {
        return;
      }
      const old = [button.getAttribute("key"), button.getAttribute("shortcut")];
      button.setAttribute("key", key.id);
      try {
        const { ShortcutUtils } = ChromeUtils.importESModule("resource://gre/modules/ShortcutUtils.sys.mjs");
        button.setAttribute("shortcut", ShortcutUtils.prettifyShortcut(key));
      } catch (e) {
        log("shortcut label error", e);
      }
      this.restorers.push(() => {
        for (const [i, name] of ["key", "shortcut"].entries()) {
          if (old[i] === null) {
            button.removeAttribute(name);
          } else {
            button.setAttribute(name, old[i]);
          }
        }
      });
    };
    const hookSidebarKey = () => {
      const d = w.document;
      if (d.getElementById("mcKeyToggleSidebar")) {
        return;
      }
      // <command> statt oncommand am <key>: kein Skript im Attribut
      const commandset = d.createXULElement("commandset");
      const command = d.createXULElement("command");
      command.id = "mcCmdToggleSidebar";
      command.addEventListener("command", () => {
        if (!paneShortcutBlocked("sidebar", OS, richTextFocus())) {
          toggleSidebar();
        }
      });
      commandset.append(command);
      const keyset = d.createXULElement("keyset");
      const key = d.createXULElement("key");
      const combo = paneShortcut("sidebar", OS);
      key.id = "mcKeyToggleSidebar";
      key.setAttribute("key", combo.key);
      key.setAttribute("modifiers", combo.modifiers);
      key.setAttribute("command", "mcCmdToggleSidebar");
      keyset.append(key);
      d.documentElement.append(commandset, keyset);
      this.restorers.push(() => {
        keyset.remove();
        commandset.remove();
      });
      // Thunderbirds Punkt zur Ordnerliste im Menü „Ansicht“ zeigt das Kürzel (auch macOS, wie der Punkt der Today-Pane
      // darunter) – er schaltet dieselbe Spalte (Thunderbirds Wege ziehen mit, hookSpacesToggle)
      const item = d.getElementById("menu_showFolderPane");
      if (item && !item.hasAttribute("key")) {
        item.setAttribute("key", key.id);
        this.restorers.push(() => item.removeAttribute("key"));
      }
      // App-Menü (☰ › Ansicht › Layout, dort führt Thunderbird beide Punkte): nur Windows und Linux, am Mac ist ☰ ausgeblendet
      if (!IS_MAC) {
        showAppShortcut("appmenu_showFolderPane", key);
      }
    };

    // Tastenkürzel blendet die Today-Pane ein/aus wie der Knopf #mcTodayToggle (Animation inklusive): macOS ⌃⌘T,
    // Windows und Linux Strg+T (paneShortcut); im Menü steht das Kürzel am Punkt „Today Pane“
    // (Thunderbirds F11 bleibt daneben bestehen)
    const hookTodayKey = () => {
      const d = w.document;
      if (d.getElementById("mcKeyToggleTodayPane")) {
        return;
      }
      const commandset = d.createXULElement("commandset");
      const command = d.createXULElement("command");
      command.id = "mcCmdToggleTodayPane";
      command.addEventListener("command", () => {
        if (paneShortcutBlocked("today", OS, richTextFocus())) {
          return;
        }
        const btn = d.getElementById("mcTodayToggle");
        if (btn) {
          btn.click();
        } else {
          d.getElementById("calendar_toggle_todaypane_command")?.doCommand();
        }
      });
      commandset.append(command);
      const keyset = d.createXULElement("keyset");
      const key = d.createXULElement("key");
      const combo = paneShortcut("today", OS);
      key.id = "mcKeyToggleTodayPane";
      key.setAttribute("key", combo.key);
      key.setAttribute("modifiers", combo.modifiers);
      key.setAttribute("command", "mcCmdToggleTodayPane");
      keyset.append(key);
      d.documentElement.append(commandset, keyset);
      // Menüpunkte zur Today-Pane zeigen das neue Kürzel statt F11
      const items = [...d.querySelectorAll('menuitem[command="calendar_toggle_todaypane_command"]')]
        .map(item => [item, item.getAttribute("key")]);
      for (const [item] of items) {
        item.setAttribute("key", "mcKeyToggleTodayPane");
      }
      this.restorers.push(() => {
        for (const [item, old] of items) {
          if (old) {
            item.setAttribute("key", old);
          } else {
            item.removeAttribute("key");
          }
        }
        keyset.remove();
        commandset.remove();
      });
      if (!IS_MAC) {
        showAppShortcut("appmenu_calShowTodayPane-2", key);
      }
    };

    // Bereiche-Leiste: ein eigener Knopf dafür entfällt (die Leiste gehört zur
    // Seitenleiste, der Seitenleisten-Knopf schaltet beides). Blendet
    // Thunderbird sie selbst ein/aus (Ansicht → Symbolleisten, Kontextmenü,
    // gespeicherter Zustand), folgt die linke Leiste des Bereichs.
    const hookSpacesToggle = () => {
      const d = w.document;
      const bar = d.getElementById("spacesToolbar");
      if (!bar || !w.gSpacesToolbar || bar.__mcColumnMo) {
        return;
      }
      const follow = () => {
        // (die schwebende Leiste nimmt der Bereiche-Leiste kurz „hidden“ –
        // das ist kein neuer Zustand)
        if (!w.__mcSpacesAnimating && !bar.hasAttribute("mc-float")) {
          applySideState();
          sidebarTip?.();
        }
      };
      // Ausgeblendet „ruht“ die Bereiche-Leiste: sie bleibt aufgebaut, nur unsichtbar und ohne Platz (userChrome.css
      // [mc-ruht]), statt hidden zu tragen. hidden heißt display:none (xul.css, !important, nicht überschreibbar) –
      // beim Einblenden baute Thunderbird die Leiste dann neu auf: 7–12 ms im Klick, mit dem Layout 14–19 ms (neon),
      // im vollen Testlauf bis 32 ms; das erste Bild nach dem Klick kam spät (Ruckeln am Anfang). Nur die
      // Sichtbarkeit wechseln kostet ≈1 ms. isHidden bleibt Thunderbirds Zustand (Menü, gespeichert); die schwebende
      // Leiste ([mc-float]) zeigt sich darüber hinweg. Auch aufgerufen von animateSpaces (im selben Bild)
      const ruhen = () => {
        if (w.gSpacesToolbar?.isHidden) {
          if (!bar.hasAttribute("mc-ruht")) {
            bar.setAttribute("mc-ruht", "true");
          }
          if (bar.hidden) {
            bar.hidden = false;
          }
        } else if (bar.hasAttribute("mc-ruht")) {
          bar.removeAttribute("mc-ruht");
        }
      };
      w.__mcSpacesRuhen = ruhen;
      const ruhMo = new w.MutationObserver(ruhen);
      ruhMo.observe(bar, { attributes: true, attributeFilter: ["hidden"] });
      ruhMo.observe(d.documentElement, { attributes: true, attributeFilter: ["spacestoolbar"] });
      ruhen();
      const columnMo = new w.MutationObserver(follow);
      columnMo.observe(bar, { attributes: true, attributeFilter: ["hidden"] });
      // (Einblenden ändert hidden nicht mehr – die ruhende Leiste trägt es nicht; Thunderbird setzt dann nur das
      // Attribut spacestoolbar am Wurzelelement)
      columnMo.observe(d.documentElement, { attributes: true, attributeFilter: ["spacestoolbar"] });
      bar.__mcColumnMo = columnMo;
      this.restorers.push(() => {
        columnMo.disconnect();
        delete bar.__mcColumnMo;
        ruhMo.disconnect();
        delete w.__mcSpacesRuhen;
        bar.removeAttribute("mc-ruht");
        if (w.gSpacesToolbar?.isHidden && !bar.hasAttribute("mc-float")) {
          bar.hidden = true;
        }
      });
      // „Anpassen…“ der Bereiche-Leiste ausblenden: Thunderbirds Panel hängt am
      // ausgeblendeten Knopf #collapseButton – es öffnet nicht und sperrt danach
      // das Ein-/Ausblenden der Leiste (isCustomizing bleibt gesetzt); die
      // Farben gibt ohnehin halo.spaces vor
      const custItems = ["spacesToolbarContextCustomize", "settingsContextOpenCustomizeItem"]
        .map(id => d.getElementById(id)).filter(Boolean);
      const custSep = d.getElementById("settingsContextOpenCustomizeItem")?.previousElementSibling;
      const custHide = [...custItems, ...(custSep?.localName == "menuseparator" ? [custSep] : [])];
      custHide.forEach(el => (el.hidden = true));
      // das Kontextmenü der leeren Leiste hat dann keinen Eintrag mehr – nicht
      // als leere Fläche öffnen
      const spacesMenu = d.getElementById("spacesToolbarContextMenu");
      const noEmpty = e => {
        if (e.target == spacesMenu && ![...spacesMenu.children].some(c => !c.hidden)) {
          e.preventDefault();
        }
      };
      spacesMenu?.addEventListener("popupshowing", noEmpty);
      // Kacheln ohne Kontextmenü: Rechtsklick auf eine Kachel der
      // Bereiche-Leiste öffnet kein Menü (Mail, Kalender, …, Einstellungen);
      // Thunderbird öffnet es selbst im contextmenu-Listener jeder Kachel,
      // darum das Ereignis schon beim Durchlauf durch die Leiste anhalten
      const noTileMenu = e => {
        if (e.target.closest?.("#spacesToolbar button, #spacesToolbar .spaces-toolbar-button")) {
          e.preventDefault();
          e.stopPropagation();
        }
      };
      bar.addEventListener("contextmenu", noTileMenu, true);
      this.restorers.push(() => {
        custHide.forEach(el => (el.hidden = false));
        spacesMenu?.removeEventListener("popupshowing", noEmpty);
        bar.removeEventListener("contextmenu", noTileMenu, true);
      });
      // Tooltips der Bereiche nur mit Namen („Mail“ statt „Mail (⌃ 1)“):
      // Thunderbird setzt sie per Fluent aus Titel und Kurzbefehl, auch
      // später noch (Übersetzung läuft verzögert) – also jedes Mal den
      // Titel aus den Fluent-Argumenten übernehmen
      const plainTitle = space => {
        if (space.id == "chatButton" && ["addon", "web"].includes(w.document.documentElement.getAttribute("mc-fifth"))) {
          return; // fünfter Bereich: Titel der Erweiterung bzw. Webseite
        }
        let name;
        try {
          name = JSON.parse(space.getAttribute("data-l10n-args") || "{}").title;
        } catch {} // gewollt: Titel nicht lesbar, Name bleibt wie er ist
        if (name && space.title != name) {
          space.title = name;
        }
      };
      // (alle Knöpfe beobachten – beim ersten Aufruf fehlen die Argumente evtl. noch)
      const spaces = [...bar.querySelectorAll("#mailButton, #addressBookButton, #calendarButton, #tasksButton, #chatButton")];
      spaces.forEach(plainTitle);
      const tipMo = new w.MutationObserver(records => records.forEach(r => plainTitle(r.target)));
      spaces.forEach(space => tipMo.observe(space, { attributes: true, attributeFilter: ["title", "data-l10n-args"] }));
      this.restorers.push(() => {
        tipMo.disconnect();
        spaces.forEach(space => w.document.l10n?.translateElements([space]));
      });
    };

    // Seitenleiste wie Dia 3/4: Ist die Seitenleiste ausgeblendet, schwebt sie
    // beim Zeigen an den linken Fensterrand über dem Inhalt ein – nichts
    // verschiebt sich, nichts wird gespeichert („schwebt“ ist flüchtig).
    // Werte an Dia gemessen (9.11.2026, Bildschirm 1×): Auslösestreifen 4 px am
    // Fensterrand, kaum Verzögerung, Einblenden ~120 ms von links, Ausblenden
    // ~80 ms, sobald der Zeiger mehr als ~64 px rechts der Leiste steht (bis
    // dahin bleibt sie); Abstand 3 px zum Fensterrand, Radius 10 px, zarter
    // Schatten (userChrome.css, --mt-float-*). Die Leiste besteht aus der
    // Bereiche-Leiste im Hauptfenster (Flächen über/unter der linken Leiste als
    // ::after/::before) und der linken Leiste des Bereichs in ihrem Dokument
    // (Klasse mc-float-pane). Offene Menüs und Ziehen halten sie offen, eine
    // an den Rand gezogene Mail öffnet sie bis zum Ablegen; Esc und Klick
    // daneben schließen sie.
    const FLOAT_HOT = 4;
    const FLOAT_KEEP = 64;
    // Finger am Touchscreen: Randzone und Mindestweg der Wischgeste (siehe floatHot)
    const FLOAT_TOUCH = 24;
    const FLOAT_SWIPE = 16;
    // erst nach kurzem Verweilen am Rand (wie das Dock von macOS): Vorbeistreifen,
    // Größenändern und ein Zeiger, der nur kurz an den Rand stößt, lösen nicht
    // aus (vorher 50 ms – die Leiste kam oft ungewollt; 400 ms war zu träge)
    const FLOAT_DELAY = 100;
    const FLOAT_IN = 120;
    const FLOAT_OUT = 80;
    const FLOAT_INSET = 3;
    const FLOAT_SPACES = 89; // Bereiche-Leiste samt Linie
    const FLOAT_VARS = ["--mc-float-left", "--mc-float-top", "--mc-float-h", "--mc-float-w", "--mc-float-rt",
      "--mc-float-rb", "--mc-float-ct", "--mc-float-cb"];
    let float = null;
    let floatTimer = null;
    const floatPaneHidden = (tab, el) => (tab?.mode?.name == "mail3PaneTab"
      ? el.classList.contains("collapsed-by-splitter") : el.classList.contains("mc-side-hidden"));
    // Bereiche-Leiste wieder ausblenden – nur, wenn die Seitenleiste noch
    // ausgeblendet ist (sonst hat sie der Knopf inzwischen eingeblendet)
    const floatBarOff = bar => {
      if (w.gSpacesToolbar?.isHidden) {
        bar.hidden = true;
      }
      bar.removeAttribute("mc-float");
      ["--mc-float-w", "--mc-float-top", "--mc-float-bottom"].forEach(p => bar.style.removeProperty(p));
    };
    // keepBar: nur für den Bereichswechsel aus der schwebenden Leiste (floatSwitch) – die Bereiche-Leiste bleibt
    // stehen, gleich danach schwebt die Leiste des neuen Bereichs ohne Bewegung ein
    const floatCleanup = (keepBar = false) => {
      const f = float;
      float = null;
      if (!f) {
        return;
      }
      f.anims.forEach(a => {
        try {
          a.cancel();
        } catch {} // gewollt: Dokument schon weg
      });
      f.off.forEach(fn => fn());
      f.catcher.remove();
      if (!keepBar) {
        floatBarOff(f.bar);
      }
      if (f.el) {
        f.el.classList.remove("mc-float-pane");
        FLOAT_VARS.forEach(p => f.el.style.removeProperty(p));
      }
      w.__mcSideFloat = false;
      // Suchfeld nachholen, das inzwischen den Fokus bekam oder verlor
      w.__mcSearchSettle?.(true);
    };
    const floatAnimate = show => {
      const f = float;
      const token = ++f.token;
      const running = f.anims.length && f.anims.every(a => a.playState == "running");
      if (running) {
        // mitten in der Bewegung: an der aktuellen Stelle umkehren
        f.anims.forEach(a => a.reverse());
      } else {
        f.anims.forEach(a => a.cancel());
        const kf = [{ translate: `-${f.right + 30}px 0` }, { translate: "0 0" }];
        const opts = {
          duration: motionMs(show ? FLOAT_IN : FLOAT_OUT),
          easing: show ? "cubic-bezier(0.25, 0.1, 0.25, 1)" : "cubic-bezier(0.42, 0, 1, 1)",
          direction: show ? "normal" : "reverse",
          fill: "both",
        };
        f.anims = [f.bar, f.el].filter(Boolean).map(e => e.animate(kf, opts));
      }
      f.state = show ? "in" : "out";
      f.anims[0].finished.then(() => {
        if (float != f || f.token != token) {
          return;
        }
        if (show) {
          f.state = "on";
        } else {
          floatCleanup();
        }
      }, () => {});
    };
    const floatEnd = (animate = true) => {
      w.clearTimeout(floatTimer);
      if (!float) {
        return;
      }
      if (animate && float.state != "out") {
        floatAnimate(false);
      } else if (!animate) {
        floatCleanup();
      }
    };
    const floatPopups = () => float?.popups.size > 0;
    // Bereichswechsel aus der schwebenden Leiste (Maintainer 20.11.2026, Gespräch mit dem Designer: „wäre es nicht
    // besser der space würde wechseln und die schwebende sidebar bleibt so lange sichtbar bis man mit der maus aus dem
    // bereich der sidebar weg fährt gemäß der existierenden logik?“): ein Klick auf eine Kachel der schwebenden Leiste
    // merkt sich die Zeit (hop); kommt der neue Tab kurz danach, schwebt sofort die linke Leiste des neuen Bereichs,
    // ohne weg- und wieder hereinzugleiten. Jeder andere Wechsel (Tastenkürzel, Tab, Mail im neuen Tab) schließt sie
    // wie bisher sofort
    const FLOAT_HOP = 600;
    const floatHop = () => !!float && float.state != "out" && Date.now() - float.hop < FLOAT_HOP;
    let floatRetry = null;
    const floatSwitch = () => {
      const f = float;
      const tabmail = w.document.getElementById("tabmail");
      const tab = tabmail?.currentTabInfo;
      if (!f || !tab || !columnHidden()) {
        floatEnd(false);
        return;
      }
      if (f.tab == tab) {
        // gleicher Tab: nur nachholen, wenn die linke Leiste des Bereichs beim Wechsel noch nicht bereit war
        // (Adressbuch, Einstellungen bauen sie erst später auf; Thunderbird blendet sie erst danach aus)
        if (f.el || !f.wantPane) {
          return;
        }
        const [el, , win] = sidebarFor(tab);
        if (!el || !win || el.__mcAnimating || win.__mcAnimating || !floatPaneHidden(tab, el)) {
          return;
        }
      }
      const hop = f.hop;
      floatCleanup(true);
      floatShow(false, true);
      if (!float) {
        // (Ziehen, Animation: geht gerade nicht – dann wie bisher weg)
        floatBarOff(f.bar);
        return;
      }
      // (Thunderbird meldet beim Öffnen eines Bereichs den Tab mitunter zweimal – der Klick gilt für die neue Leiste
      // weiter, bis FLOAT_HOP abgelaufen ist)
      float.hop = hop;
      float.wantPane = !float.el;
      if (float.wantPane) {
        w.clearTimeout(floatRetry);
        const g = float;
        let n = 0;
        const retry = () => {
          if (float != g || g.el || ++n > 15) {
            return;
          }
          floatSwitch();
          if (float == g) {
            floatRetry = w.setTimeout(retry, 100);
          }
        };
        floatRetry = w.setTimeout(retry, 50);
      }
    };
    const floatShow = (drag = false, instant = false) => {
      w.clearTimeout(floatTimer);
      if (float) {
        float.drag ||= drag;
        if (float.state == "out") {
          floatAnimate(true);
        }
        float.catcher.style.pointerEvents = float.drag ? "none" : "";
        return;
      }
      const d = w.document;
      const bar = d.getElementById("spacesToolbar");
      const tabmail = d.getElementById("tabmail");
      if (!bar || !w.gSpacesToolbar || !columnHidden() || columnBusy() || w.__mcSideDrag) {
        return;
      }
      const tab = tabmail?.currentTabInfo;
      let [el, , win] = sidebarFor(tab);
      if (!el || !win || el.__mcAnimating || win.__mcAnimating || !floatPaneHidden(tab, el)) {
        el = null;
      }
      const H = w.innerHeight;
      const I = FLOAT_INSET;
      let W = 0, topH = 0, bottomH = 0;
      if (el) {
        const off = el.ownerDocument == d ? { left: 0, top: 0 } : win.browsingContext.embedderElement.getBoundingClientRect();
        // Add-on-Tab (about:addons): die Leiste klebt mit Fensterhöhe am Rand (position: sticky), ihr Raster #full
        // ist aber nur so hoch wie die Liste der Add-ons – schwebend fehlte darunter alles, auch die Fußzeile
        // (GitHub #64); dort gilt die Höhe des Fensters
        const pr = tab.mode.name == "contentTab" && win.getComputedStyle(el).position == "sticky" ? { top: 0, bottom: win.innerHeight }
          : el.parentNode.getBoundingClientRect();
        W = tab.mode.name == "preferencesTab" ? 206 : Math.min(sideMax(el), Services.prefs.getIntPref(WIDTH_PREF, 0) || 206);
        // nie schmaler als die eingeblendete Leiste mit ihrer Mindestbreite (Kalender: 228 px für den Minikalender);
        // die schwebende setzt min-width selbst, mit der gemeinsamen Breite darunter schnitt sie den Minikalender
        // links und rechts ab (Sonntagsspalte am Rand der Leiste)
        if (!el.classList.contains("mc-float-pane")) {
          W = Math.max(W, Math.ceil(parseFloat(win.getComputedStyle(el).minWidth)) || 0);
        }
        const top = Math.max(pr.top, I - off.top);
        const bottom = Math.min(pr.bottom, H - I - off.top);
        if (bottom - top < 50) {
          el = null;
          W = 0;
        } else {
          topH = Math.max(0, Math.round(off.top + top - I));
          bottomH = Math.max(0, Math.round(H - I - (off.top + bottom)));
          const R = "var(--mt-float-radius)";
          const vals = {
            "--mc-float-left": `${Math.round(I + FLOAT_SPACES - off.left)}px`,
            "--mc-float-top": `${Math.round(top)}px`,
            "--mc-float-h": `${Math.round(bottom - top)}px`,
            "--mc-float-w": `${W}px`,
            "--mc-float-rt": topH ? "0px" : R,
            "--mc-float-rb": bottomH ? "0px" : R,
            "--mc-float-ct": topH ? "0px" : "-40px",
            "--mc-float-cb": bottomH ? "0px" : "-40px",
          };
          for (const [k, v] of Object.entries(vals)) {
            el.style.setProperty(k, v);
          }
          el.classList.add("mc-float-pane");
        }
      }
      bar.style.setProperty("--mc-float-w", `${W}px`);
      bar.style.setProperty("--mc-float-top", `${topH}px`);
      bar.style.setProperty("--mc-float-bottom", `${bottomH}px`);
      w.__mcSideFloat = true;
      bar.setAttribute("mc-float", "true");
      bar.hidden = false;
      const right = I + FLOAT_SPACES + W;
      // Fläche rechts der Leiste: Zeiger weiter als FLOAT_KEEP weg oder Klick → weg
      const catcher = d.createElementNS("http://www.w3.org/1999/xhtml", "div");
      catcher.id = "mcSideCatch";
      catcher.setAttribute("aria-hidden", "true");
      catcher.style.cssText = `position: fixed; z-index: 29; left: ${right}px; top: 0; right: 0; bottom: 0;`;
      d.documentElement.append(catcher);
      float = { state: "in", el, win, bar, tab, right, catcher, drag, anims: [], token: 0, off: [], popups: new Set(), hop: 0 };
      const f = float;
      // Einstellungen mit eingebetteter Seite (Add-ons, Kontoeinstellungen):
      // deren Browser liegt im Hauptfenster über dem Einstellungs-Dokument und
      // verdeckte die schwebende Kategorienliste darin (GitHub #64) – solange
      // sie schwebt, gibt die Seite links den Streifen samt Schatten frei
      if (el && tab.mode.name == "preferencesTab") {
        for (const page of tab.browser?.parentNode?.querySelectorAll(":scope > .mc-embed-page:not([hidden])") || []) {
          const cut = Math.round(right + 30 - page.getBoundingClientRect().left);
          if (cut > 0) {
            page.style.setProperty("clip-path", `inset(0 0 0 ${cut}px)`, "important");
            f.off.push(() => page.style.removeProperty("clip-path"));
          }
        }
      }
      catcher.style.pointerEvents = drag ? "none" : "";
      catcher.addEventListener("mousemove", e => {
        if (float == f && !f.drag && !floatPopups() && e.clientX > f.right + FLOAT_KEEP) {
          floatEnd();
        }
      });
      catcher.addEventListener("mousedown", e => {
        if (float != f || floatPopups()) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        floatEnd();
      });
      // offene Menüs (Kontextmenü der Ordnerliste …) halten die Leiste offen
      const onPopup = e => {
        const t = e.target;
        if (t?.localName == "tooltip" || e.originalTarget != t) {
          return;
        }
        if (e.type == "popupshown") {
          f.popups.add(t);
        } else {
          f.popups.delete(t);
        }
      };
      const onKey = e => {
        if (e.key == "Escape" && !floatPopups()) {
          e.preventDefault();
          e.stopPropagation();
          floatEnd();
        }
      };
      // abgelegt bzw. Ziehen beendet: die Leiste gleitet wieder weg
      const onDrop = () => {
        if (f.drag) {
          floatEnd();
        }
      };
      // (nur echte Größenänderung – ein verspätetes „resize“ ohne Änderung nicht)
      const size = `${w.innerWidth}x${w.innerHeight}`;
      const onResize = () => {
        if (`${w.innerWidth}x${w.innerHeight}` != size) {
          floatEnd(false);
        }
      };
      const onTab = () => (floatHop() ? floatSwitch() : floatEnd(false));
      // Klick auf eine Kachel der schwebenden Leiste (vor Thunderbirds eigenem Klick, der den Bereich wechselt)
      const onTile = e => {
        if (float == f && e.button == 0 && e.target.closest?.("#spacesToolbar button, #spacesToolbar .spaces-toolbar-button")) {
          f.hop = Date.now();
        }
      };
      bar.addEventListener("click", onTile, true);
      f.off.push(() => bar.removeEventListener("click", onTile, true));
      for (const target of new Set([w, win].filter(Boolean))) {
        target.addEventListener("popupshown", onPopup, true);
        target.addEventListener("popuphidden", onPopup, true);
        target.addEventListener("keydown", onKey, true);
        target.addEventListener("drop", onDrop, true);
        target.addEventListener("dragend", onDrop, true);
        f.off.push(() => {
          for (const [type, fn] of [["popupshown", onPopup], ["popuphidden", onPopup], ["keydown", onKey], ["drop", onDrop], ["dragend", onDrop]]) {
            target.removeEventListener(type, fn, true);
          }
        });
      }
      w.addEventListener("resize", onResize);
      tabmail.tabContainer?.addEventListener("TabSelect", onTab);
      f.off.push(() => {
        w.removeEventListener("resize", onResize);
        tabmail.tabContainer?.removeEventListener("TabSelect", onTab);
      });
      if (instant) {
        f.state = "on";
      } else {
        floatAnimate(true);
      }
    };
    // Auslösestreifen am linken Fensterrand (über allen Inhalten); Drücken
    // darin zieht die Leiste wie bisher an der Greifzone heraus
    const floatHot = () => {
      const d = w.document;
      let hot = d.getElementById("mcSideHot");
      if (hot?.__mcOwner === HOOK_OWNER) {
        return hot;
      }
      hot?.remove(); // von einer älteren Fassung
      hot = d.createElementNS("http://www.w3.org/1999/xhtml", "div");
      hot.id = "mcSideHot";
      hot.__mcOwner = HOOK_OWNER;
      hot.setAttribute("aria-hidden", "true");
      hot.style.cssText = `position: fixed; z-index: 31; left: 0; top: 0; bottom: 0; width: ${FLOAT_HOT}px; display: none;`;
      let armed = false;
      const disarm = () => {
        w.clearTimeout(floatTimer);
        armed = false;
      };
      const arm = () => {
        disarm();
        if (!float || float.state == "out") {
          armed = true;
          floatTimer = w.setTimeout(() => {
            armed = false;
            floatShow();
          }, FLOAT_DELAY);
        }
      };
      // Zeiger vor Ablauf wieder im Fenster rechts des Streifens: nicht einblenden
      const onMove = e => {
        if (armed && e.screenX - w.mozInnerScreenX >= FLOAT_HOT) {
          disarm();
        }
      };
      w.addEventListener("mousemove", onMove, true);
      // macOS meldet die innersten Pixel am Fensterrand (dort beginnt das
      // Größenändern des Fensters) nicht als Bewegung, sondern als Verlassen
      // des Fensters: Zeiger links hinaus zählt wie Ankommen im Streifen –
      // sonst löst nur ein Treffer genau auf x = 3 aus. Lage über die
      // Bildschirmkoordinaten: das Verlassen eines eingebetteten Dokuments
      // (Mailliste, Mail im Lesebereich) kommt hier auch ohne relatedTarget
      // an, mit clientX in dessen Koordinaten (links der Mail negativ)
      const outLeft = e => {
        const x = e.screenX - w.mozInnerScreenX;
        const y = e.screenY - w.mozInnerScreenY;
        return !e.relatedTarget && x < FLOAT_HOT && y >= 0 && y < w.innerHeight;
      };
      hot.addEventListener("mouseenter", arm);
      hot.addEventListener("mouseleave", e => {
        if (!float && !outLeft(e)) {
          disarm();
        }
      });
      const onOut = e => {
        if (outLeft(e) && hot.style.display != "none") {
          arm();
        }
      };
      w.addEventListener("mouseout", onOut, true);
      // Touchscreen (Tablets mit Windows): Ein Finger verweilt nicht wie ein Mauszeiger am Rand und trifft keinen
      // Streifen von 4 px. Die Leiste schwebt ein, wenn der Finger an den linken Fensterrand fährt (endet in der
      // Randzone FLOAT_TOUCH) oder dort aufsetzt und nach innen wischt, jeweils mindestens FLOAT_SWIPE weit und
      // eher waagrecht als senkrecht – ohne Verweilzeit, die Geste ist eindeutig. Ein Tippen am Rand und
      // senkrechtes Scrollen dort lösen nichts aus; zwei Finger (Zoomen) auch nicht. Schwebt die Leiste, schließt
      // sie ein Wisch nach links (ein Tippen daneben schließt sie schon über die Fläche mcSideCatch). Thunderbird
      // meldet den Finger als Zeiger-Ereignisse (pointerType touch) und, wo eingeschaltet, als Touch-Ereignisse;
      // sobald der Inhalt unter dem Finger scrollt, enden die Zeiger-Ereignisse (pointercancel), die
      // Touch-Ereignisse laufen weiter – beide speisen dieselbe Spur. Lage wie oben über Bildschirmkoordinaten
      const touchAt = p => ({ x: p.screenX - w.mozInnerScreenX, y: p.screenY - w.mozInnerScreenY });
      let trace = null;
      const touchStart = (p, viaTouch) => {
        const { x, y } = touchAt(p);
        if (trace && !trace.viaTouch && viaTouch && w.performance.now() - trace.t < 300) {
          // derselbe Finger, eben schon als Zeiger gemeldet
          trace.viaTouch = true;
          return;
        }
        trace = y >= 0 && y < w.innerHeight ? { x0: x, y0: y, edge: x < FLOAT_TOUCH, viaTouch, t: w.performance.now(), done: false } : null;
      };
      const touchMove = p => {
        if (!trace || trace.done) {
          return;
        }
        const { x, y } = touchAt(p);
        const dx = x - trace.x0;
        if (Math.abs(dx) < FLOAT_SWIPE || Math.abs(dx) <= Math.abs(y - trace.y0)) {
          return;
        }
        if (float && float.state != "out") {
          if (dx < 0 && !float.drag && !floatPopups()) {
            trace.done = true;
            floatEnd();
          }
        } else if (hot.style.display != "none" && (trace.edge ? dx > 0 : dx < 0 && x < FLOAT_TOUCH)) {
          trace.done = true;
          disarm();
          floatShow();
        }
      };
      const onTouch = e => {
        if (e.type == "touchstart") {
          if (e.touches?.length == 1) {
            touchStart(e.changedTouches[0], true);
          } else {
            trace = null;
          }
        } else if (e.type == "touchmove") {
          if (e.touches?.length == 1) {
            touchMove(e.changedTouches[0]);
          }
        } else {
          trace = null;
        }
      };
      const onTouchPointer = e => {
        if (e.pointerType != "touch") {
          return;
        }
        if (e.type == "pointerdown") {
          if (e.isPrimary) {
            touchStart(e, false);
          } else {
            trace = null;
          }
        } else if (e.type == "pointermove") {
          if (e.isPrimary) {
            touchMove(e);
          }
        } else if (e.type == "pointerup" || !trace?.viaTouch) {
          trace = null;
        }
      };
      const TOUCH_EVENTS = [["touchstart", onTouch], ["touchmove", onTouch], ["touchend", onTouch], ["touchcancel", onTouch],
        ["pointerdown", onTouchPointer], ["pointermove", onTouchPointer], ["pointerup", onTouchPointer], ["pointercancel", onTouchPointer]];
      for (const [type, fn] of TOUCH_EVENTS) {
        w.addEventListener(type, fn, { capture: true, passive: true });
      }
      // eine Mail an den Rand gezogen: sofort öffnen, offen bis zum Ablegen
      hot.addEventListener("dragenter", () => floatShow(true));
      hot.addEventListener("pointerdown", event => {
        // (Finger: die Wischgeste oben blendet die Leiste schwebend ein, kein Herausziehen)
        if (event.button != 0 || event.pointerType == "touch") {
          return;
        }
        floatEnd(false);
        startSideDrag(event);
      });
      d.documentElement.append(hot);
      this.restorers.push(() => {
        w.removeEventListener("mouseout", onOut, true);
        w.removeEventListener("mousemove", onMove, true);
        for (const [type, fn] of TOUCH_EVENTS) {
          w.removeEventListener(type, fn, { capture: true });
        }
        disarm();
        floatEnd(false);
        hot.remove();
      });
      return hot;
    };
    const hookSideFloat = () => {
      floatHot();
      if (sideFloat.place) {
        sideFloat.place();
        return;
      }
      sideFloat.end = floatEnd;
      sideFloat.place = () => {
        const hot = w.document.getElementById("mcSideHot");
        const on = columnHidden() && !columnBusy() && !w.__mcSideDrag;
        if (hot) {
          hot.style.display = on ? "block" : "none";
        }
        if (float && (!columnHidden() || float.tab != w.document.getElementById("tabmail")?.currentTabInfo)) {
          if (columnHidden() && floatHop()) {
            floatSwitch();
          } else {
            floatEnd(false);
          }
        } else if (float?.wantPane && !float.el) {
          floatSwitch();
        }
      };
      sideFloat.place();
      // für die Prüfungen
      w.__mcSideFloatState = () => float?.state || "off";
      w.__mcSideFloatEnd = floatEnd;
      this.restorers.push(() => {
        delete sideFloat.end;
        delete sideFloat.place;
        delete w.__mcSideFloatState;
        delete w.__mcSideFloatEnd;
      });
    };

    // Glasröhre (Board …UDeEA, Stand 23.12.2026; ersetzt Lichtschiene B6 und Lichtkegel, in der Ordnerliste liegt keine
    // Farbe mehr): eine Röhre in der Bereiche-Leiste mit so vielen gleich hohen Abschnitten wie sichtbare Knöpfe; der
    // aktive Kreis und sein Licht stehen im Abschnitt des aktiven Knopfs. Die Lage ergibt sich in userChrome.css allein aus
    // Anzahl und Platz (--mt-r-n, --mt-r-i), die Farben aus dem Bereich (mc-bereich); nichts wird je Bild gemessen oder
    // geschrieben. Der Beobachter ruft direkt auf, damit der Kreis im selben Bild wie die Klasse „current“ wechselt.
    // Ohne Seitenleiste (Webseite, Erweiterung) bleibt die Kante zwischen den Bereichen (mc-seite fehlt)
    const XHTML = "http://www.w3.org/1999/xhtml";
    const roehreEbenen = bar => {
      // (Ebenen der Lichtschiene einer älteren Fassung entfernen)
      bar.querySelector(":scope > .mc-b6")?.remove();
      let box = bar.querySelector(":scope > .mc-roehre");
      if (!box) {
        box = w.document.createElementNS(XHTML, "div");
        box.className = "mc-roehre";
        const glas = w.document.createElementNS(XHTML, "div");
        glas.className = "mc-roehre-glas";
        // (Licht im Glas unter dem Kreis; eine spätere Lichtform tauscht nur .mc-roehre-licht und seinen CSS-Block;
        // die Fläche zeigt sich nur während des Laufs, sonst zeichnet der Ring sie selbst)
        for (const k of ["licht", "flaeche", "ring"]) {
          const e = w.document.createElementNS(XHTML, "div");
          e.className = `mc-roehre-${k}`;
          glas.append(e);
        }
        box.append(glas);
        bar.prepend(box);
      } else if (!box.querySelector(".mc-roehre-flaeche")) {
        // (Röhre einer Fassung ohne Fläche, etwa nach einem Update ohne Neustart)
        const e = w.document.createElementNS(XHTML, "div");
        e.className = "mc-roehre-flaeche";
        box.querySelector(".mc-roehre-ring")?.before(e);
      }
      return box;
    };
    const setStyle = (el, k, v) => {
      if (el.style.getPropertyValue(k) != v) {
        el.style.setProperty(k, v);
      }
    };
    // Wechsel zwischen zwei Bereichen (Fassung 48, 26.12.2026; Rechnung in roehreNeu und roehreAlt): der Zielzustand an
    // .mc-roehre wechselt sofort wie bisher (Inhalt rechts wartet nie). Für die Dauer des Wechsels zeigt je Kreis eine
    // eigene Lage (.mc-roehre-k mit Platz --mt-r-i und Bereich mc-anzeige) den wachsenden neuen und den schrumpfenden
    // alten Kreis; die ruhenden Lagen sind solange aus. Fertige Lagen werden nur in Größe und Deckung geändert, Zeit nach
    // Uhr ab dem Loslassen, jedes Bild. Neuer Klick mitten im Wechsel: der wachsende Kreis schrumpft von seiner jetzigen
    // Größe und Helligkeit aus, ein schrumpfender wächst von seiner jetzigen Größe aus, nichts springt. Kein Wechsel beim
    // Start, beim Umsortieren, bei geänderter Zahl der Bereiche, ein- oder ausfahrender oder ausgeblendeter Leiste, Ziehen,
    // Schalter „Color glow“ aus, „Bewegung reduzieren“, „Kontrast erhöhen“, erzwungenen Farben, verdecktem Fenster und
    // Abschnitten unter 42 px; ein laufender Wechsel endet dann sofort am Ziel.
    // Für die Prüfungen: w.__mcRoehreLaufHalt = ms seit dem letzten Loslassen (0…500) hält alle Kreise dort an,
    // w.__mcRoehreLauf() liefert den Stand
    const lauf = { vor: null, kreise: [], raf: 0, t0: 0, ro: null, druck: null, ab: Date.now() + 3000 };
    const laufMedien = ["(prefers-reduced-motion: reduce)", "(prefers-contrast: more)", "(forced-colors: active)"];
    const laufErlaubt = (box, n) => Services.prefs.getBoolPref(GLOW_PREF, true)
      && !laufMedien.some(q => w.matchMedia(q).matches)
      && Date.now() >= lauf.ab && !w.document.hidden
      && !columnBusy() && (!columnHidden() || w.__mcSideFloatState?.() == "on")
      && !w.__mcSideDrag && !box.parentNode?.querySelector(".spaces-toolbar-button[mc-dragging]")
      && box.clientHeight / Math.max(1, n) >= 42;
    const symbolZurueck = k => {
      k.img?.style.removeProperty("scale");
      k.tile?.style.removeProperty("--mt-r-symw");
      k.tile?.removeAttribute("mc-lauf-sym");
    };
    const laufEnde = box => {
      w.cancelAnimationFrame(lauf.raf);
      lauf.raf = 0;
      for (const k of lauf.kreise) {
        symbolZurueck(k);
      }
      lauf.kreise = [];
      lauf.ro?.disconnect();
      lauf.ro = null;
      box.querySelectorAll(".mc-roehre-k, .mc-roehre-lauf").forEach(e => e.remove());
      box.removeAttribute("mc-lauf");
      box.parentNode?.removeAttribute("mc-lauf");
    };
    // Lagen eines Kreises, von unten nach oben (ROEHRE_LAGEN): neu mit gedrückter Fläche ganz unten, Licht, Aufblitzen,
    // Fläche und Ring; alt mit Licht (Ruheform), Licht am Ring, Fläche und Ring. Später ergänzte Lagen (Umklicken)
    // kommen an ihren Platz in dieser Reihenfolge
    const kreisLagen = (k, namen) => {
      for (const n of namen) {
        if (!k.el.querySelector(`:scope > .mc-roehre-${n}`)) {
          const e = w.document.createElementNS(XHTML, "div");
          e.className = `mc-roehre-${n}`;
          const vor = ROEHRE_LAGEN.slice(ROEHRE_LAGEN.indexOf(n) + 1)
            .map(x => k.el.querySelector(`:scope > .mc-roehre-${x}`)).find(Boolean);
          k.el.insertBefore(e, vor || null);
        }
      }
    };
    const kreisNeu = (box, tile, i, neu, jetzt) => {
      const el = w.document.createElementNS(XHTML, "div");
      el.className = "mc-roehre-k";
      el.setAttribute("mc-anzeige", tile.id);
      el.style.setProperty("--mt-r-i", `${i}`);
      box.querySelector(":scope > .mc-roehre-glas").append(el);
      const k = { id: tile.id, i, neu, el, tile, img: tile.querySelector("img"), start: jetzt, off: 0, s0: 1, maus: false,
        bAb: 0, g0: 1, b0: 0, dr0: 0, sym0: 1, fa0: 0, l0: 1, zurueck: null };
      kreisLagen(k, neu ? ["druck", "licht", "blitz", "flaeche", "ring"] : ["licht", "altlicht", "flaeche", "ring"]);
      return k;
    };
    // (Uhr des Wechsels: performance.now wie beim Loslassen; mit dem Haken der Prüfungen steht sie halt ms nach dem
    // letzten Loslassen)
    const laufUhr = () => typeof w.__mcRoehreLaufHalt == "number" && lauf.kreise.length
      ? lauf.t0 + roehreKl(w.__mcRoehreLaufHalt / ROEHRE_D) * ROEHRE_D : w.performance.now();
    const kreisZeit = (k, jetzt) => Math.min(ROEHRE_D, Math.max(k.off, k.off + jetzt - k.start));
    const kreisZeichne = (k, t, dunkel) => {
      const el = k.el, set = (n, v) => el.style.setProperty(n, v.toFixed(4));
      const licht = el.querySelector(":scope > .mc-roehre-licht"), al = el.querySelector(":scope > .mc-roehre-altlicht");
      const z = roehreZustand(k, t);
      k.hell = z.hell;
      set("--mt-r-g", z.G);
      set("--mt-r-op", z.op);
      set("--mt-r-b", z.B);
      set("--mt-r-dr", z.dr);
      set("--mt-r-fa", z.fa);
      set("--mt-r-u", z.u);
      if (k.neu) {
        if (licht) {
          // (solange das Ruhelicht noch nicht begonnen hat, L = 0 bis 136 ms, ist es ganz aus: sonst läge sein Kern als
          // Fleck auf der gedrückten Fläche)
          licht.style.visibility = roehreLichtAn(z.L) ? "" : "hidden";
          licht.style.maskImage = z.L >= 0.9999 ? "none" : `radial-gradient(circle at 50% 50%, #000 ${Math.max(0, z.f - z.w).toFixed(2)}px, rgba(0, 0, 0, 0.82) ${(z.f - z.w * 0.72).toFixed(2)}px, rgba(0, 0, 0, 0.18) ${(z.f - z.w * 0.28).toFixed(2)}px, transparent ${z.f.toFixed(2)}px)`;
        }
        // (zurück auf einen schrumpfenden: sein Licht am Ring bleibt, wie es war, und geht mit u weg)
        if (al && z.u <= 0) {
          al.remove();
        }
        if (k.img) {
          k.img.style.scale = z.sym.toFixed(4);
        }
        if (dunkel && k.tile) {
          k.tile.setAttribute("mc-lauf-sym", "true");
          k.tile.style.setProperty("--mt-r-symw", (0.5 * z.B).toFixed(4));
        }
        return;
      }
      // (ein wachsender Kreis, der schrumpft: Überschwingen, Aufblitzen, gedrückte Fläche und Symbol gehen weich zurück)
      if (k.img) {
        if (Math.abs(z.sym - 1) > 0.0001) {
          k.img.style.scale = z.sym.toFixed(4);
        } else {
          symbolZurueck(k);
        }
      }
      if (al) {
        // (Licht am Ring mal der Helligkeit beim Umschalten: ein wachsender ohne Ruhelicht wird beim Schrumpfen nicht heller)
        const g = z.g * z.l0, rand = (ROEHRE_RAND_ALT[dunkel ? "dunkel" : "hell"][k.id] ?? ROEHRE_RAND_ALT[dunkel ? "dunkel" : "hell"].chatButton) * g;
        al.style.background = `radial-gradient(circle closest-side, ${roehreAltLicht(z.R, z.lw, z.aop).map(([r, f, ruhe]) =>
          `color-mix(in srgb, var(--mt-r-licht) calc(${(f * rand).toFixed(2)}% + var(--mt-r-innen, var(--mt-r-s)) * ${(ruhe * g).toFixed(4)}), transparent) ${r.toFixed(2)}px`).join(", ")}, transparent 36px)`;
      }
    };
    const laufBild = box => {
      if (!box.isConnected || !lauf.kreise.length) {
        return;
      }
      const halt = typeof w.__mcRoehreLaufHalt == "number";
      // (das Bild zeichnet den Stand dieses Augenblicks)
      const jetzt = laufUhr();
      const dunkel = w.matchMedia("(prefers-color-scheme: dark)").matches;
      let offen = false;
      for (const k of lauf.kreise) {
        const t = kreisZeit(k, jetzt);
        kreisZeichne(k, t, dunkel);
        offen ||= t < ROEHRE_D;
      }
      if (offen || halt) {
        lauf.raf = w.requestAnimationFrame(() => laufBild(box));
      } else {
        laufEnde(box);
      }
    };
    const laufStart = (box, tiles, von, z) => {
      const jetzt = laufUhr(), dunkel = w.matchMedia("(prefers-color-scheme: dark)").matches;
      const ziel = tiles[z];
      // (mit der Maus gedrückt: gedrückte Fläche voll, das Symbol beginnt in seiner gehaltenen Größe)
      const echt = w.performance.now();
      const dr = lauf.druck?.id == ziel.id && echt - lauf.druck.t < 5000 ? echt - lauf.druck.t : null;
      lauf.druck = null;
      const s0 = dr == null ? 1 : 1 - 0.14 * roehreKl((dr - 150) / 80);
      let zurueck = null;
      for (const k of lauf.kreise) {
        const t = kreisZeit(k, jetzt);
        if (k.neu) {
          // wachsender Kreis schrumpft von seiner jetzigen Größe und Helligkeit aus
          Object.assign(k, roehreNeuZuAlt(k, t), { start: jetzt });
          kreisLagen(k, ["altlicht"]);
          k.tile?.removeAttribute("mc-lauf-sym");
          k.tile?.style.removeProperty("--mt-r-symw");
        } else if (k.id == ziel.id) {
          zurueck = k;
        }
      }
      if (zurueck) {
        // zurück auf den noch schrumpfenden: er wächst von seiner jetzigen Größe, Helligkeit und Symbolgröße aus
        Object.assign(zurueck, roehreAltZuNeu(zurueck, kreisZeit(zurueck, jetzt), s0, dr != null), { start: jetzt, i: z });
        kreisLagen(zurueck, ["blitz", "druck"]);
      } else {
        const k = kreisNeu(box, ziel, z, true, jetzt);
        Object.assign(k, { s0, maus: dr != null });
        lauf.kreise.push(k);
      }
      if (!lauf.kreise.some(k => k.id == tiles[von].id)) {
        lauf.kreise.push(kreisNeu(box, tiles[von], von, false, jetzt));
      }
      lauf.t0 = jetzt;
      if (!lauf.ro) {
        // Größenänderung der Röhre: sofort am Ziel
        let erst = true;
        lauf.ro = new w.ResizeObserver(() => {
          if (erst) {
            erst = false;
            return;
          }
          laufEnde(box);
        });
        lauf.ro.observe(box);
      }
      box.setAttribute("mc-lauf", "true");
      box.parentNode?.setAttribute("mc-lauf", "true");
      // (erstes Bild gleich im selben Bild wie die Klasse „current“, damit nichts springt)
      for (const k of lauf.kreise) {
        kreisZeichne(k, kreisZeit(k, jetzt), dunkel);
      }
      w.cancelAnimationFrame(lauf.raf);
      lauf.raf = w.requestAnimationFrame(() => laufBild(box));
    };
    // aus updateGlow: Liste der sichtbaren Knöpfe und Platz des aktiven; startet, lenkt um oder beendet den Wechsel
    const laufWechsel = (box, tiles, i) => {
      const ids = tiles.map(b => b.id).join();
      const vor = lauf.vor;
      lauf.vor = { ids, i, id: i >= 0 ? tiles[i].id : null };
      if (lauf.kreise.length && (vor?.ids != ids || i < 0 || !laufErlaubt(box, tiles.length))) {
        laufEnde(box);
      } else if (vor && vor.ids == ids && vor.i >= 0 && i >= 0 && vor.id != tiles[i].id && laufErlaubt(box, tiles.length)) {
        laufStart(box, tiles, vor.i, i);
      }
    };
    w.__mcRoehreLauf = () => lauf.kreise.length ? { D: ROEHRE_D, t0: lauf.t0, kreise: lauf.kreise.map(k => ({ id: k.id, i: k.i, neu: k.neu,
      t: kreisZeit(k, laufUhr()),
      ...Object.fromEntries(["g", "op", "b", "dr", "u"].map(n => [n, parseFloat(k.el.style.getPropertyValue(`--mt-r-${n}`))])),
      sym: parseFloat(k.img?.style.scale || "1"), hell: k.hell, altlicht: !!k.el.querySelector(":scope > .mc-roehre-altlicht") })) } : null;
    const updateGlow = () => {
      const d = w.document;
      const bar = d.getElementById("spacesToolbar");
      if (!bar) {
        return;
      }
      // Schalter „Color glow“ aus: Ring bleibt, sein Schein, das Licht im Glas und der Lauf entfallen (mc-glow-aus)
      const glowOn = Services.prefs.getBoolPref(GLOW_PREF, true);
      if (bar.hasAttribute("mc-glow-aus") == glowOn) {
        bar.toggleAttribute("mc-glow-aus", !glowOn);
      }
      const tab = d.getElementById("tabmail")?.currentTabInfo;
      const mode = tab?.mode?.name;
      // (diese sechs Bereiche haben neben der Spalte immer eine Seitenleiste; nicht warten, bis sie geladen ist, sonst
      // stand beim ersten Öffnen von Einstellungen oder Adressbuch kurz Kante und Schatten neben der Röhre, Board …UV9Yc)
      const seite = hasSidePane(mode, tab?.browser?.currentURI?.spec || "", !!(tab?.__mcFifth || tab?.__mcFifthChild));
      if (bar.hasAttribute("mc-seite") != seite) {
        bar.toggleAttribute("mc-seite", seite);
      }
      const box = roehreEbenen(bar);
      // (sichtbare Knöpfe in der Reihenfolge der Leiste; offsetTop ohne das transform beim Ziehen)
      const tiles = [...bar.querySelectorAll(".spaces-toolbar-button")].filter(b => b.offsetHeight > 0)
        .sort((a, b) => a.offsetTop - b.offsetTop);
      const i = tiles.findIndex(b => b.classList.contains("current"));
      setStyle(box, "--mt-r-n", `${Math.max(1, tiles.length)}`);
      laufWechsel(box, tiles, i);
      if (i < 0) {
        box.removeAttribute("mc-bereich");
        return;
      }
      setStyle(box, "--mt-r-i", `${i}`);
      if (box.getAttribute("mc-bereich") != tiles[i].id) {
        box.setAttribute("mc-bereich", tiles[i].id);
      }
    };
    const hookGlow = () => {
      const bar = w.document.getElementById("spacesToolbar");
      if (bar && !bar.__mcGlowMo) {
        // Wechsel des Bereichs, Umsortieren, fünfter Bereich ein/aus
        const mo = new w.MutationObserver(updateGlow);
        mo.observe(bar, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden", "mc-fifth-hidden"] });
        const moRoot = new w.MutationObserver(updateGlow);
        moRoot.observe(w.document.documentElement, { attributes: true, attributeFilter: ["mc-fifth"] });
        bar.__mcGlowMo = mo;
        // (Drücken mit der Maus auf einen passiven Knopf: beim Loslassen beginnt der neue Kreis mit voller gedrückter
        // Fläche und in der gehaltenen Größe des Symbols; ohne Maus wird die Fläche in 45 ms eingeblendet)
        const druck = e => {
          const b = e.button == 0 && e.target.closest?.(".spaces-toolbar-button");
          lauf.druck = b && !b.classList.contains("current") ? { id: b.id, t: w.performance.now() } : null;
        };
        bar.addEventListener("pointerdown", druck, true);
        Services.prefs.addObserver(GLOW_PREF, updateGlow);
        // (Bewegung reduzieren, Kontrast erhöhen, erzwungene Farben: ein laufender Lauf endet sofort am Ziel)
        const medien = laufMedien.map(q => w.matchMedia(q));
        medien.forEach(mq => mq.addEventListener("change", updateGlow));
        this.sideEdgeUpdaters ??= new Set();
        this.sideEdgeUpdaters.add(updateGlow);
        // geschlossenes Hauptfenster: Beobachter gleich austragen (nicht erst beim Deaktivieren)
        const unglow = () => {
          Services.prefs.removeObserver(GLOW_PREF, updateGlow);
          this.sideEdgeUpdaters?.delete(updateGlow);
        };
        w.addEventListener("unload", unglow, { once: true });
        this.restorers.push(() => {
          mo.disconnect();
          moRoot.disconnect();
          bar.removeEventListener("pointerdown", druck, true);
          medien.forEach(mq => mq.removeEventListener("change", updateGlow));
          const box = bar.querySelector(":scope > .mc-roehre");
          if (box) {
            laufEnde(box);
          }
          delete w.__mcRoehreLauf;
          unglow();
          w.removeEventListener("unload", unglow);
          delete bar.__mcGlowMo;
          bar.removeAttribute("mc-glow-aus");
          bar.removeAttribute("mc-seite");
          bar.querySelector(":scope > .mc-roehre")?.remove();
          bar.querySelector(":scope > .mc-b6")?.remove();
        });
      }
      updateGlow();
    };

    // Today-Pane-Knopf abschaltbar (Häkchen „Show Today Pane button“ im
    // Fenster „Customize Toolbar“, GitHub #92): Merkmal mc-no-today-btn am
    // Wurzelelement, beim Einrichten des Fensters und bei jeder Änderung der
    // Einstellung (auch aus einem anderen Hauptfenster); danach Toolbar neu
    // anordnen, damit Suchfeld und Knöpfe den Platz gleich nutzen
    const hookTodayBtnPref = () => {
      if (w.__mcTodayBtnObs) {
        return;
      }
      const root = w.document.documentElement;
      const sync = () => {
        const off = !Services.prefs.getBoolPref(TODAY_BTN_PREF, true);
        if (root.hasAttribute("mc-no-today-btn") == off) {
          return;
        }
        root.toggleAttribute("mc-no-today-btn", off);
        this.sideEdgeUpdaters?.forEach(fn => fn());
      };
      const obs = { observe: sync };
      w.__mcTodayBtnObs = obs;
      Services.prefs.addObserver(TODAY_BTN_PREF, obs);
      // geschlossenes Hauptfenster: gleich austragen, nicht erst beim Deaktivieren
      const unobserve = () => Services.prefs.removeObserver(TODAY_BTN_PREF, obs);
      w.addEventListener("unload", unobserve, { once: true });
      this.restorers.push(() => {
        unobserve();
        w.removeEventListener("unload", unobserve);
        root.removeAttribute("mc-no-today-btn");
        delete w.__mcTodayBtnObs;
      });
      sync();
    };

    // Today-Pane ein-/ausblenden: Knopf unten rechts (Gegenstück zum
    // Bereiche-Knopf unten links) statt des ✕ oben in der Today-Pane

    const hookTodayToggle = () => {
      const d = w.document;
      const panel = d.getElementById("today-pane-panel");
      const command = d.getElementById("calendar_toggle_todaypane_command");
      if (!command || d.getElementById("mcTodayToggle")?.__mcOwner === HOOK_OWNER) {
        return;
      }
      // Einfügungen einer älteren Fassung (Update oder Neustart der Erweiterung,
      // deren Aufräumen nicht lief) ersetzen statt eine zweite Überschrift
      // mit zweiter Sonne daneben zu setzen
      for (const id of ["mcTodayToggle", "mcTodayTop", "mcTodayTitle", "mcTodayNew", "mcTodayFoot", "mcTodayGrip"]) {
        for (const el of d.querySelectorAll("#" + id)) {
          el.remove();
        }
      }
      const btn = d.createElementNS("http://www.w3.org/1999/xhtml", "button");
      btn.id = "mcTodayToggle";
      btn.__mcOwner = HOOK_OWNER;
      btn.type = "button";
      // Tageszahl im Kalender-Symbol: übernommen von Thunderbirds Knopf in der
      // Statusleiste (dessen Kalender-Code aktualisiert sie um Mitternacht);
      // fehlt der, selbst aus dem heutigen Datum
      const day = d.createElementNS("http://www.w3.org/1999/xhtml", "span");
      day.className = "mc-today-day";
      day.setAttribute("aria-hidden", "true");
      btn.append(day);
      const source = () => d.querySelector("#calendar-status-todaypane-button .toolbarbutton-day-text");
      const setDay = () => {
        const tb = source();
        day.textContent = tb?.value || tb?.textContent || String(new Date().getDate());
      };
      setDay();
      const tbDay = source();
      const dayMo = tbDay ? new w.MutationObserver(setDay) : null;
      dayMo?.observe(tbDay, { attributes: true, childList: true, characterData: true, subtree: true });
      const dayTimer = tbDay ? null : w.setInterval(setDay, 60 * 1000);
      this.restorers.push(() => {
        dayMo?.disconnect();
        dayTimer && w.clearInterval(dayTimer);
      });
      const updateTip = () => {
        const shown = !!w.TodayPane?.isVisible;
        const label = shown
          ? (tr("Hide Today Pane"))
          : (tr("Show Today Pane"));
        btn.title = label;
        btn.setAttribute("aria-label", label);
        btn.toggleAttribute("data-shown", shown);
      };
      updateTip();
      btn.addEventListener("mouseenter", updateTip);
      btn.addEventListener("click", () => this.animateTodayPane(w, command, updateTip, true));
      const mo = panel ? new w.MutationObserver(() => {
        updateTip();
        w.__mcTodayTopSync?.();
        placeTodayGrip?.();
      }) : null;
      // (current: Bereich gewechselt)
      mo?.observe(panel, { attributes: true, attributeFilter: ["collapsed", "hidden", "collapsedinmodes", "current"] });
      let placeTodayGrip = null;
      // Breite der Today-Pane fest (CSS). Ziehen an der Trennlinie wie bei den
      // Seitenleisten (dragPane, gespiegelt): 12 px nach rechts blendet sie
      // sofort aus, ohne Animation, das „+“ gleich mit; im selben Zug zurück
      // nach links ist sie wieder da. Ausgeblendet bleibt am rechten Rand eine
      // schmale Greifzone (#mcTodayGrip), an der man sie wieder herauszieht
      const TODAY_SNAP = 12;
      const todaySplitter = d.getElementById("today-splitter");
      const row0 = d.getElementById("unifiedToolbarContainer");
      const grip = d.createElementNS("http://www.w3.org/1999/xhtml", "div");
      grip.id = "mcTodayGrip";
      grip.setAttribute("aria-hidden", "true");
      grip.style.cssText = "position: fixed; z-index: 10; width: 5px; cursor: w-resize; display: none;";
      d.documentElement.append(grip);
      // Greifzone nur, wo die Today-Pane erscheinen kann (Kalender aktiv, Bereich mit Today-Pane)
      const placeGrip = () => {
        const modes = (panel?.getAttribute("mode") || "").split(",");
        const box = d.getElementById("tabmail-container")?.getBoundingClientRect();
        const show = panel && !w.TodayPane?.isVisible && !d.documentElement.hasAttribute("calendar-deactivated") &&
          modes.includes(w.gCurrentMode) && box?.height;
        grip.style.display = show ? "block" : "none";
        if (show) {
          grip.style.left = `${Math.round(box.right - 5)}px`;
          grip.style.top = `${Math.round(box.top)}px`;
          grip.style.height = `${Math.round(box.height)}px`;
        }
      };
      const onTodayDown = event => {
        if (event.button != 0 || panel?.__mcAnimating) {
          return;
        }
        dragPane(event, {
          side: "right",
          hidden: () => !w.TodayPane?.isVisible,
          width: () => panel.getBoundingClientRect().width,
          threshold: (startHidden, startWidth) => (startHidden ? TODAY_SNAP : startWidth - TODAY_SNAP),
          setHidden: hidden => {
            if (hidden == !w.TodayPane?.isVisible) {
              return;
            }
            if (hidden) {
              row0?.removeAttribute("data-mc-tp-open");
            }
            command.doCommand();
            updateTip();
            w.__mcTodayTopSync?.();
            placeGrip();
          },
          done: () => {
            placeGrip();
            this.offsetUpdaters?.forEach(fn => fn());
          },
        });
      };
      w.__mcTodayDown = onTodayDown; // Greifzone in der Toolbar-Zeile (#mcTopGrip)
      for (const el of [todaySplitter, grip]) {
        el?.addEventListener("pointerdown", onTodayDown);
        el?.addEventListener("mousedown", blockNativeSplitter, true);
      }
      placeGrip();
      const gripMo = new w.MutationObserver(placeGrip);
      gripMo.observe(d.documentElement, { attributes: true, attributeFilter: ["calendar-deactivated", "mc-tab"] });
      // (Fenstergröße, Bereiche-Leiste)
      const gripRo = new w.ResizeObserver(placeGrip);
      const gripBox = d.getElementById("tabmail-container");
      gripBox && gripRo.observe(gripBox);
      this.restorers.push(() => {
        delete w.__mcTodayDown;
        todaySplitter?.removeEventListener("pointerdown", onTodayDown);
        todaySplitter?.removeEventListener("mousedown", blockNativeSplitter, true);
        gripMo.disconnect();
        gripRo.disconnect();
        grip.remove();
      });
      placeTodayGrip = placeGrip;
      // in die Toolbar-Zeile; darüber reicht die Today-Pane bis ganz oben
      // (#mcTodayTop in ihrer Breite) – wie die Seitenleiste links. Oben steht
      // nur der Today-Knopf (unter Windows/Linux rechts die Fensterknöpfe)
      const row = d.getElementById("unifiedToolbarContainer");
      const top = d.createElementNS("http://www.w3.org/1999/xhtml", "div");
      top.id = "mcTodayTop";
      row?.prepend(top);
      // „Today“ mit Sonne bzw. Wetter mittig zwischen Mini-Kalender und
      // Terminliste (über der Karte); Klick springt zum heutigen Tag
      const title = d.createElementNS("http://www.w3.org/1999/xhtml", "span");
      title.id = "mcTodayTitle";
      // Tooltip aus dem eigenen title (Thunderbirds Seiten-Tooltip): über der
      // Terminliste gilt sonst deren Termin-Quickinfo (itemTooltip am Vorfahren),
      // und über dem Wettersymbol erschien ein Termin statt des Wetters
      if (d.getElementById("aHTMLTooltip")) {
        title.setAttribute("tooltip", "aHTMLTooltip");
      }
      // Text und Sonne/Wetter als eigene Elemente: jedes mit eigenem Tooltip
      const titleText = d.createElementNS("http://www.w3.org/1999/xhtml", "span");
      titleText.className = "mc-tt-text";
      titleText.textContent = tr("Today");
      const weatherIcon = d.createElementNS("http://www.w3.org/1999/xhtml", "span");
      weatherIcon.id = "mcTodayWeather";
      weatherIcon.setAttribute("role", "img");
      // Temperatur neben dem Symbol (füllt Weather.show)
      const weatherTemp = d.createElementNS("http://www.w3.org/1999/xhtml", "span");
      weatherTemp.className = "mc-today-temp";
      weatherTemp.setAttribute("aria-hidden", "true");
      title.append(titleText, weatherIcon, weatherTemp);
      const agendaList = d.getElementById("agenda");
      if (agendaList?.parentNode) {
        agendaList.before(title);
      } else {
        panel?.prepend(title);
      }
      // Wetter statt der festen Sonne (Option, Standard aus)
      Weather.attach(w, title);
      title.setAttribute("role", "button");
      title.tabIndex = 0;
      title.title = tr("Go to Today");
      const goToday = event => {
        if (event.type == "keydown" && event.key != "Enter" && event.key != " ") {
          return;
        }
        event.preventDefault();
        this.agendaToday(w);
      };
      title.addEventListener("click", goToday);
      title.addEventListener("keydown", goToday);
      // Tooltip über „Today“ und dem Wettersymbol: der Titel liegt in
      // #agenda-container (tooltip="itemTooltip", Termin-Quickinfo); ein
      // Attribut „tooltip“ am HTML-Titel wertet Thunderbird nicht aus, und die
      // Liste füllt die Quickinfo über dem Titel nicht (leer) bzw. mit dem
      // Termin darunter. Darum hier vor der Liste: über dem Titel zeigt die
      // Quickinfo den eigenen title (Wetter bzw. „Go to Today“)
      const itemTip = d.getElementById("itemTooltip");
      const titleTip = event => {
        if (event.target != itemTip) {
          return;
        }
        const at = d.elementFromPoint(event.clientX, event.clientY);
        const node = title.contains(at) ? at : title.contains(itemTip.triggerNode) ? itemTip.triggerNode : null;
        if (!node) {
          return;
        }
        event.stopImmediatePropagation();
        const text = node.closest?.("[title]")?.getAttribute("title") || title.title;
        if (!text) {
          event.preventDefault();
          return;
        }
        const label = d.createXULElement("description");
        label.className = "mc-title-tip";
        label.textContent = text;
        itemTip.replaceChildren(label);
      };
      if (itemTip) {
        d.addEventListener("popupshowing", titleTip, true);
        this.restorers.push(() => d.removeEventListener("popupshowing", titleTip, true));
      }
      (row || d.body).append(btn);
      // „+“ fest mittig am unteren Rand der Today-Pane in eigenem Streifen
      // (#mcTodayFoot): die Liste rollt darüber und läuft aus, das „+“ bewegt
      // sich nie – öffnet das Schnellfenster nach oben
      const foot = d.createElementNS("http://www.w3.org/1999/xhtml", "div");
      foot.id = "mcTodayFoot";
      const plus = d.createElementNS("http://www.w3.org/1999/xhtml", "button");
      plus.id = "mcTodayNew";
      plus.type = "button";
      plus.title = tr("New Event") + " / " + tr("New Task");
      plus.setAttribute("aria-label", plus.title);
      plus.addEventListener("click", event => {
        event.stopPropagation();
        newPopup?.above(plus);
      });
      foot.append(plus);
      (panel || d.body).append(foot);
      this.restorers.push(() => {
        foot.remove();
        row?.removeAttribute("data-mc-tp-open");
        row?.removeAttribute("data-mc-tp-slide");
        row?.style.removeProperty("--mc-tp-full");
        row?.removeAttribute("data-mc-tp-none");
      });
      // leiser Schatten am Kartenboden nur, solange unten noch Termine verborgen
      // sind, oben nur, solange gescrollt ist; Stärke oben aus dem Scrollweg,
      // unten aus dem Restweg bis zum Ende (je edgeStrength, nur bei geändertem Wert)
      const agenda = d.getElementById("agenda");
      if (agenda) {
        const fade = () => {
          if (panel?.__mcAnimating) {
            return; // nach der Animation misst sync() ohnehin neu
          }
          // Restweg genau (scrollTopMax statt gerundeter Höhen; unter einem
          // halben Bildpunkt gilt die Liste als ganz unten)
          const max = agenda.scrollTopMax ?? agenda.scrollHeight - agenda.clientHeight;
          const rest = Math.max(0, max - agenda.scrollTop);
          setVar(agenda, "--mc-edge-k", String(edgeStrength(agenda.scrollTop)));
          setVar(agenda, "--mc-edge-kb", String(edgeStrength(rest)));
          agenda.toggleAttribute("data-mc-more", rest >= 0.5);
          // oben nur, wenn gescrollt ist (ganz oben nichts)
          agenda.toggleAttribute("data-mc-scrolled", agenda.scrollTop > 0);
        };
        const fadeRo = new w.ResizeObserver(fade);
        const fadeMo = new w.MutationObserver(fade);
        agenda.addEventListener("scroll", fade, { passive: true });
        fadeRo.observe(agenda);
        fadeMo.observe(agenda, { childList: true });
        fade();
        this.restorers.push(() => {
          agenda.removeEventListener("scroll", fade);
          fadeRo.disconnect();
          fadeMo.disconnect();
          agenda.removeAttribute("data-mc-more");
          agenda.removeAttribute("data-mc-scrolled");
          agenda.style.removeProperty("--mc-edge-k");
          agenda.style.removeProperty("--mc-edge-kb");
        });
      }
      // Breite der Today-Pane (0, wenn aus) an die Toolbar-Zeile – Suchfeld,
      // Fläche und Knopf richten sich danach, auch während der Animation
      // während der Animation übergibt sie die Breite (animWidth) – dann nur
      // diese setzen, ohne Fensterknöpfe/Titel neu zu vermessen (das kostet
      // pro Bild zwei Layout-Durchläufe und ließ die Animation ruckeln)
      const sync = animWidth => {
        if (!row) {
          return;
        }
        if (typeof animWidth == "number") {
          // nur an Fläche und Knopf selbst, nicht an der Zeile: ein Wert an der
          // Zeile vererbt sich an alle Knöpfe der Symbolleiste, die dann in
          // jedem Bild neu gestaltet wurden (rund 150 Elemente je Bild, auf
          // langsamen Rechnern reichte die Zeit eines Bildes nicht mehr)
          // (Fläche mit derselben ungerundeten Breite wie die Pane in
          // kalenderfenster.js: gerundet stand ihre Linie, sobald ein Bild auf
          // einen halben Bildpunkt fiel, 1 px links neben der Kante der Pane)
          setVar(top, "--mc-tp-w", `${animWidth}px`);
          setVar(btn, "--mc-tp-w", `${Math.round(animWidth)}px`);
          // „+“ gleitet mit (data-mc-tp-slide), braucht die Breite im Bild ebenso
          setVar(plus, "--mc-tp-w", `${Math.round(animWidth)}px`);
          row.toggleAttribute("data-mc-tp-none", Math.round(animWidth) <= 0);
          return;
        }
        if (panel?.__mcAnimating) {
          return; // Größen-Beobachter während der Animation: nichts vermessen
        }
        // (während der Vorberechnung am Anfang der Animation die dort gemessene volle Breite: data-mc-anim hebt die
        // feste Breite auf, gemessen wurde sonst Thunderbirds gespeicherte Breite der Pane – weicht sie von der festen
        // ab, standen Suchfeld und Knöpfe während des Einblendens am falschen Platz und sprangen am Ende um die
        // Differenz)
        const width = panel && w.TodayPane?.isVisible ? Math.round(panel.__mcFullW ?? panel.getBoundingClientRect().width) : 0;
        const caption = captionWidth(d);
        setVar(row, "--mc-tp-w", `${width}px`);
        top.style.removeProperty("--mc-tp-w");
        btn.style.removeProperty("--mc-tp-w");
        plus.style.removeProperty("--mc-tp-w");
        setVar(row, "--mc-tp-room", `${width}px`);
        row.toggleAttribute("data-mc-tp-open", width > 0);
        // ohne Today-Pane auch keine Fläche oben (ihr Innenabstand ließe
        // sonst rechts neben dem Knopf einen grauen Streifen stehen)
        row.toggleAttribute("data-mc-tp-none", width <= 0);
        setVar(row, "--mc-caption-w", `${caption}px`);
        syncCaptionStart(d);
        const tail = rowTail(d);
        setVar(row, "--mc-row-tail", `${tail}px`);
      };
      w.__mcTodayTopSync = sync;
      const ro = panel ? new w.ResizeObserver(sync) : null;
      ro?.observe(panel);
      sync();
      this.restorers.push(() => {
        mo?.disconnect();
        ro?.disconnect();
        btn.remove();
        top.remove();
        title.remove();
        row?.style.removeProperty("--mc-tp-w");
        delete w.__mcTodayTopSync;
      });
    };

    // Markieren-Knopf der Symbolleiste als geteilter Stern-Knopf: ein Klick
    // auf den Stern (die ersten 40 px) setzt bzw. entfernt den Stern
    // („Starred“) der gewählten Mail(s) wie Apple Mails Markierung, der Pfeil
    // rechts öffnet weiter Thunderbirds Menü. Mit der Tastatur bleibt es beim
    // Menü. Der Knopf zeigt den Stern der gewählten Mail gefüllt (mc-starred)
    // und hebt beim Überfahren nur die Hälfte unter der Maus hervor (mc-hot)
    const STAR_PART = 40;
    const hookStarButton = () => {
      if (w.__mcStarHook === HOOK_OWNER) {
        return;
      }
      w.__mcStarHook = HOOK_OWNER;
      const markButton = target => target?.closest?.('#unifiedToolbarContent > li[item-id="mark-as"] button');
      const onStar = (btn, event) => {
        const r = btn.getBoundingClientRect();
        const x = w.getComputedStyle(btn).direction == "rtl" ? r.right - event.clientX : event.clientX - r.left;
        return x < STAR_PART;
      };
      const onClick = event => {
        const btn = markButton(event.target);
        if (!btn || btn.disabled || event.button != 0 || !event.detail || !onStar(btn, event)) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        w.goDoCommand("cmd_markAsFlagged");
        this.updateStarButton(w);
      };
      const onMove = event => {
        const btn = markButton(event.target);
        const li = w.document.querySelector('#unifiedToolbarContent > li[item-id="mark-as"]');
        if (!li) {
          return;
        }
        if (!btn) {
          li.removeAttribute("mc-hot");
          return;
        }
        const part = onStar(btn, event) ? "star" : "menu";
        if (li.getAttribute("mc-hot") != part) {
          li.setAttribute("mc-hot", part);
        }
      };
      // Stern an anderer Stelle geändert (Mailliste, Taste S, Kontextmenü).
      // Ist die Liste nach Stern sortiert, ordnet Thunderbird die Mail erst
      // beim nächsten Aufbau ein – hier gleich neu sortieren (die Ansicht
      // behält dabei Auswahl und gewählte Mail)
      let resort = 0;
      const resortStarred = () => {
        resort = 0;
        for (const tab of w.gTabmail?.tabInfo || []) {
          const a3 = tab.mode?.name == "mail3PaneTab" ? tab.chromeBrowser?.contentWindow : null;
          const view = a3?.gDBView;
          try {
            if (view && view.sortType == Ci.nsMsgViewSortType.byFlagged) {
              this.resortView(a3);
            }
          } catch (e) {
            log("resort starred", e);
          }
        }
      };
      const listener = {
        onFolderPropertyFlagChanged: (hdr, property, oldFlag, newFlag) => {
          if (property == "Flagged") {
            this.updateStarButton(w);
            resort ||= w.setTimeout(resortStarred, 0);
          }
        },
      };
      // Tabwechsel und neu geladene Mail (Nachrichten-Tab: Weiterblättern,
      // nächste Mail nach dem Löschen) – „MsgLoaded“ steigt aus about:message auf
      const refresh = event => {
        w.setTimeout(() => this.updateStarButton(w), 0);
        if (event?.type == "MsgLoaded") {
          applyMailZoom(event.target);
          fitWideMessage(event.target);
          fitShortMessage(event.target);
          decorateAttachments(event.target);
          decorateInvitation(event.target);
          decorateCode(event.target);
        }
      };
      const tabs = w.document.getElementById("tabmail")?.tabContainer;
      w.addEventListener("click", onClick, true);
      w.addEventListener("mousemove", onMove, true);
      w.addEventListener("MsgLoaded", refresh, true);
      tabs?.addEventListener("TabSelect", refresh);
      MailServices.mailSession.AddFolderListener(listener, Ci.nsIFolderListener.propertyFlagChanged);
      const remove = () => MailServices.mailSession.RemoveFolderListener(listener);
      w.addEventListener("unload", remove, { once: true });
      this.restorers.push(() => {
        w.removeEventListener("click", onClick, true);
        w.removeEventListener("mousemove", onMove, true);
        w.removeEventListener("MsgLoaded", refresh, true);
        tabs?.removeEventListener("TabSelect", refresh);
        remove();
        for (const li of w.document.querySelectorAll('#unifiedToolbarContent > li[item-id="mark-as"]')) {
          li.removeAttribute("mc-starred");
          li.removeAttribute("mc-hot");
        }
        delete w.__mcStarHook;
      });
    };

    // Titel und Anzahl über der Mailliste in der Toolbar-Zeile, rechts davon
    // Filter und „…“ in einer Kapsel – wie Apple Mail. Thunderbirds eigene
    // Kopfzeile in der Liste wird per CSS ausgeblendet. Der Filter zeigt nur
    // ungelesene Mails (setUnreadFilter); Thunderbirds Schnellfilter-Leiste
    // gibt es nicht mehr, ihre Menüeinträge (Ansicht → Symbolleisten,
    // App-Menü) entfallen.
    // Bereiche-Leiste: Reihenfolge per Ziehen ändern wie im Dock bzw. in der
    // Seitenleiste von Apple Mail. Greifen (erst nach 4 px Bewegung, ein
    // Klick öffnet den Bereich weiter), die übrigen Knöpfe weichen animiert
    // aus, Loslassen speichert (SPACES_ORDER_PREF), Esc bricht ab. Die
    // Reihenfolge setzt CSS order (die Container sind display: contents),
    // Thunderbirds Aufbau bleibt; auch die Einstellungen lassen sich
    // verschieben (Board …O6lJk), ohne eigene Wahl stehen sie unten
    const hookSpacesOrder = () => {
      const d = w.document;
      const bar = d.getElementById("spacesToolbar");
      if (!bar || bar.__mcOrder) {
        return;
      }
      bar.__mcOrder = true;
      // Die aktive Kachel zeigt ihr gefülltes Symbol (Datei, userChrome.css „aktiver Bereich“), die übrigen das
      // eingebaute. Lädt Thunderbird die Datei erst beim Wechsel, bleibt die Kachel ohne Symbol, bis sie geladen ist:
      // im Test 1–2 Bilder, beim ersten Wechsel in den Kalender neben dessen Aufbau bis zu einer halben Sekunde.
      // Darum alle gefüllten Symbole gleich laden und geladen halten: ein unsichtbares Element trägt sie als Maske
      // (gleicher Ladeweg wie an der Kachel, der Bildspeicher liefert sie dann sofort)
      const preload = d.createElementNS("http://www.w3.org/1999/xhtml", "div");
      preload.id = "mcTileIconPreload";
      preload.setAttribute("aria-hidden", "true");
      preload.style.cssText = "position: fixed; left: -10px; top: -10px; width: 1px; height: 1px; visibility: hidden; pointer-events: none; mask-image: " +
        ["envelope", "contacts", "calendar", "tasks", "chat", "settings"].map(n => `url("resource://mailcards/icons/${n}-fill.svg")`).join(", ");
      d.documentElement.append(preload);
      const visible = () => SpacesOrder.visibleButtons(d);
      let drag = null;
      // Der Kreis der Röhre (Ring und Licht) wandert mit dem aktiven Symbol, ob es gezogen wird oder ausweicht: gleiche
      // Verschiebung, gleiche Dauer (Board …UDeEA Abschnitt 8, …UV9Yc)
      const ringFolgt = (b, dy, ms) => {
        const box = bar.querySelector(":scope > .mc-roehre");
        if (box && b?.classList.contains("current")) {
          box.style.setProperty("--mt-r-dt", `${ms}ms`);
          box.style.setProperty("--mt-r-dy", `${dy}px`);
        }
      };
      const clearMotion = () => {
        for (const b of visible()) {
          b.style.removeProperty("transform");
          b.style.removeProperty("transition");
          b.style.removeProperty("z-index");
          b.removeAttribute("mc-dragging");
        }
        const box = bar.querySelector(":scope > .mc-roehre");
        box?.style.removeProperty("--mt-r-dy");
        box?.style.removeProperty("--mt-r-dt");
      };
      const finish = (cancel) => {
        const g = drag;
        drag = null;
        if (!g?.active) {
          return;
        }
        w.removeEventListener("keydown", onKey, true);
        const ms = motionMs(160);
        const target = cancel ? g.from : g.to;
        // gezogenen Knopf in den Ziel-Platz gleiten lassen, dann übernehmen
        g.button.style.transition = `transform ${ms}ms ease`;
        g.button.style.transform = `translateY(${g.tops[target] - g.tops[g.from]}px)`;
        ringFolgt(g.button, g.tops[target] - g.tops[g.from], ms);
        if (cancel) {
          for (const b of g.list) {
            if (b != g.button) {
              b.style.transform = "";
              ringFolgt(b, 0, ms);
            }
          }
        }
        w.setTimeout(() => {
          if (!cancel && g.to != g.from) {
            const ids = g.list.map(b => b.id);
            ids.splice(g.to, 0, ids.splice(g.from, 1)[0]);
            SpacesOrder.save(ids);
            // neue Reihenfolge und Lage des Kreises im selben Bild wie das Ende der Bewegung: nichts springt, und der
            // Kreis steht danach am aktiven Symbol (der Beobachter der Leiste sieht das style-Attribut nicht, Board …UV9Yc)
            SpacesOrder.apply(w);
            updateGlow();
          }
          clearMotion();
        }, ms + 20);
        // der Klick nach dem Ziehen öffnet den Bereich nicht
        const swallow = event => {
          event.preventDefault();
          event.stopPropagation();
        };
        bar.addEventListener("click", swallow, { capture: true, once: true });
        w.setTimeout(() => bar.removeEventListener("click", swallow, { capture: true }), 400);
      };
      const onKey = event => {
        if (event.key == "Escape" && drag?.active) {
          event.preventDefault();
          event.stopPropagation();
          finish(true);
        }
      };
      const onDown = event => {
        const button = event.target.closest?.(".spaces-toolbar-button");
        if (event.button != 0 || !button || !SpacesOrder.IDS.includes(button.id) || w.__mcSpacesAnimating) {
          return;
        }
        const list = visible();
        const from = list.indexOf(button);
        if (from < 0) {
          return;
        }
        drag = { button, list, from, to: from, y: event.clientY, id: event.pointerId, active: false,
                 tops: list.map(b => b.getBoundingClientRect().top) };
      };
      const onMove = event => {
        const g = drag;
        if (!g || event.pointerId != g.id) {
          return;
        }
        const dy = event.clientY - g.y;
        if (!g.active) {
          if (Math.abs(dy) < 4) {
            return;
          }
          g.active = true;
          try {
            g.button.setPointerCapture(event.pointerId);
          } catch {} // (nachgestellte Zeiger ohne echtes Gerät)
          g.button.setAttribute("mc-dragging", "true");
          g.button.style.zIndex = "2";
          const ms = motionMs(180);
          for (const b of g.list) {
            if (b != g.button) {
              b.style.transition = `transform ${ms}ms ease`;
            }
          }
          w.addEventListener("keydown", onKey, true);
        }
        // nicht über den ersten bzw. letzten Platz hinaus
        const min = g.tops[0] - g.tops[g.from];
        const max = g.tops[g.tops.length - 1] - g.tops[g.from];
        const shift = Math.max(min, Math.min(max, dy));
        g.button.style.transform = `translateY(${shift}px)`;
        // Ziel: der Platz, dessen Mitte der gezogene Knopf erreicht hat
        const h = g.button.getBoundingClientRect().height;
        const mid = g.tops[g.from] + shift + h / 2;
        let to = 0;
        g.tops.forEach((top, i) => {
          if (mid >= top) {
            to = i;
          }
        });
        g.to = to;
        g.list.forEach((b, i) => {
          if (b == g.button) {
            return;
          }
          let offset = 0;
          if (g.from < to && i > g.from && i <= to) {
            offset = g.tops[i - 1] - g.tops[i];
          } else if (g.from > to && i < g.from && i >= to) {
            offset = g.tops[i + 1] - g.tops[i];
          }
          b.style.transform = offset ? `translateY(${offset}px)` : "";
          ringFolgt(b, offset, motionMs(180));
        });
        ringFolgt(g.button, shift, 0);
      };
      const onUp = event => {
        if (drag && event.pointerId == drag.id) {
          if (drag.active) {
            finish(false);
          } else {
            drag = null;
          }
        }
      };
      const onCancel = event => {
        if (drag && event.pointerId == drag.id) {
          finish(true);
        }
      };
      // Alt+Pfeil auf dem fokussierten Symbol verschiebt den Bereich um einen Platz (wie Ziehen, Board …U7Hbw)
      const onOrderKey = event => {
        const button = event.target.closest?.(".spaces-toolbar-button");
        if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && ["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key) &&
          button && d.documentElement.hasAttribute("mc-spaces-order") && w.gSpacesToolbar?.setFocusButton) {
          // nach dem Umstellen folgt der Fokus der sichtbaren, nicht der Dokument-Reihenfolge: alle sichtbaren Knöpfe der
          // Leiste, auch die anderer Add-ons und der Überlauf-Knopf (beide haben in Thunderbird immer eine id), gezeichnet
          const drawn = [...bar.querySelectorAll(".spaces-toolbar-button:not([hidden])")]
            .map(b => ({ b, r: b.getBoundingClientRect() })).filter(x => x.r.height > 0)
            .sort((a, b) => a.r.top - b.r.top).map(x => x.b);
          const target = d.getElementById(SpacesOrder.neighbor(drawn.map(b => b.id), button.id, event.key));
          if (target) {
            event.preventDefault();
            event.stopPropagation();
            w.gSpacesToolbar.setFocusButton(target, true);
          }
          return;
        }
        if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.getModifierState?.("AltGraph") || (event.key != "ArrowUp" && event.key != "ArrowDown") || !button || !SpacesOrder.IDS.includes(button.id) || w.__mcSpacesAnimating) {
          return;
        }
        event.preventDefault();
        event.stopPropagation(); // sonst wandert Thunderbirds Fokus mit dem Pfeil weiter
        const ids = SpacesOrder.step(visible().map(b => b.id), button.id, event.key);
        if (ids) {
          SpacesOrder.save(ids); // der Beobachter der Einstellung wendet an
          button.focus();
        }
      };
      bar.addEventListener("keydown", onOrderKey, true);
      bar.addEventListener("pointerdown", onDown);
      bar.addEventListener("pointermove", onMove);
      bar.addEventListener("pointerup", onUp);
      bar.addEventListener("pointercancel", onCancel);
      SpacesOrder.apply(w);
      // ⌘1 bis ⌘5: n-ter Bereich in der Reihenfolge der Leiste. Thunderbird
      // wählt damit den n-ten Tab – ohne Tab-Leiste passte das nur, solange
      // die Bereiche in Standard-Reihenfolge geöffnet wurden; ⌘6 bis ⌘9 und
      // Nummern ohne Bereich bleiben bei Thunderbird
      const keys = ["key_mail", "key_selectTab2", "key_selectTab3", "key_selectTab4", "key_selectTab5"]
        .map((id, n) => [d.getElementById(id), n]).filter(([k]) => k);
      const savedKeys = keys.map(([k]) => [k, k.getAttribute("oncommand")]);
      const onSpaceKey = [];
      for (const [k, n] of keys) {
        const fallback = k.getAttribute("oncommand");
        const fn = event => {
          const b = SpacesOrder.keyButtons(d)[n];
          if (b) {
            w.focus();
            b.click();
          } else {
            // wie bisher (Thunderbirds Befehl für diesen Tab)
            new w.Function("event", fallback).call(k, event);
          }
        };
        k.removeAttribute("oncommand");
        k.addEventListener("command", fn);
        onSpaceKey.push([k, fn]);
      }
      // geänderte Reihenfolge (auch aus einem anderen Fenster oder den
      // Einstellungen) und fünfter Bereich: neu anwenden
      // (danach steht der Kreis der Röhre am aktiven Symbol: Zurücksetzen, zweites Fenster, Board …UV9Yc)
      const obs = () => w.setTimeout(() => {
        SpacesOrder.apply(w);
        updateGlow();
      }, 0);
      Services.prefs.addObserver(SPACES_ORDER_PREF, obs);
      Services.prefs.addObserver(FIFTH_PREF, obs);
      const unobserve = () => {
        Services.prefs.removeObserver(SPACES_ORDER_PREF, obs);
        Services.prefs.removeObserver(FIFTH_PREF, obs);
      };
      w.addEventListener("unload", unobserve, { once: true });
      this.restorers.push(() => {
        unobserve();
        bar.removeEventListener("keydown", onOrderKey, true);
        bar.removeEventListener("pointerdown", onDown);
        bar.removeEventListener("pointermove", onMove);
        bar.removeEventListener("pointerup", onUp);
        bar.removeEventListener("pointercancel", onCancel);
        clearMotion();
        SpacesOrder.reset(w);
        preload.remove();
        for (const [k, fn] of onSpaceKey) {
          k.removeEventListener("command", fn);
        }
        for (const [k, cmd] of savedKeys) {
          k.setAttribute("oncommand", cmd);
        }
        delete bar.__mcOrder;
      });
    };

    // Chat: Teilnehmer mit Kreis und Anfangsbuchstaben wie die Kontakte in
    // Apple Nachrichten; nur ein Merkmal an Thunderbirds Einträgen (den Aufbau
    // der Liste braucht Thunderbird zum Einsortieren), den Kreis zeichnet CSS
    // in Thunderbirds Farbe des Namens
    const hookChatNicklist = () => {
      const list = w.document.getElementById("nicklist");
      if (!list || list.__mcNick) {
        return;
      }
      list.__mcNick = true;
      const mark = item => {
        const label = item.querySelector?.(".conv-nicklist-label");
        const name = (label?.getAttribute("value") || "").replace(/^[^\p{L}\p{N}]+/u, "");
        if (!label || !name) {
          return;
        }
        const initial = [...name][0].toUpperCase();
        if (item.dataset.mcInitial != initial) {
          item.dataset.mcInitial = initial;
        }
      };
      const all = () => [...list.children].forEach(mark);
      const mo = new w.MutationObserver(all);
      mo.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ["value"] });
      all();
      this.restorers.push(() => {
        mo.disconnect();
        delete list.__mcNick;
        for (const item of list.children) {
          delete item.dataset.mcInitial;
        }
      });
    };

    const hookListHeader = () => {
      const d = w.document;
      const row = d.getElementById("unifiedToolbarContainer");
      if (!row || d.getElementById("mcListHeader")) {
        return;
      }
      const X = "http://www.w3.org/1999/xhtml";
      const el = (tag, cls) => {
        const e = d.createElementNS(X, tag);
        if (cls) e.className = cls;
        return e;
      };
      const box = el("div");
      box.id = "mcListHeader";
      const text = el("div", "mc-lh-text");
      const title = el("div", "mc-lh-title");
      const count = el("div", "mc-lh-count");
      text.append(title, count);
      const tools = el("div", "mc-lh-tools");
      const filter = el("button", "mc-lh-filter");
      filter.title = tr("Enable Message Filter");
      filter.setAttribute("aria-pressed", "false");
      const more = el("button", "mc-lh-more");
      more.title = tr("Message List Display Options");
      tools.append(filter, more);
      // Adressbuch: „+“ ganz rechts über der Kontaktliste wie Apple Kontakte –
      // ein Menü nur zum Anlegen (statt dreier Knöpfe in der Toolbar)
      const plus = el("button", "mc-lh-plus");
      plus.title = tr("New");
      plus.setAttribute("aria-haspopup", "menu");
      const plusPopup = d.createXULElement("menupopup");
      plusPopup.id = "mcAbNewPopup";
      for (const [label, command] of [["New Contact", "cmd_newCard"], ["New Address Book", "cmd_createAddressBook"], ["New List", "cmd_createList"]]) {
        const mi = d.createXULElement("menuitem");
        mi.setAttribute("label", tr(label));
        mi.dataset.command = command;
        plusPopup.append(mi);
      }
      // was gerade nicht geht (Buch nur lesbar oder ohne Listen, Kontakt wird
      // bearbeitet), ausgrauen – Thunderbird führt gesperrte Befehle stumm nicht aus
      plusPopup.addEventListener("popupshowing", event => {
        if (event.target != plusPopup) {
          return;
        }
        const ctl = d.getElementById("tabmail")?.currentTabInfo?.browser?.contentWindow?.commandController;
        for (const mi of plusPopup.querySelectorAll("menuitem")) {
          let enabled = true;
          try {
            enabled = typeof ctl?.isCommandEnabled != "function" || ctl.isCommandEnabled(mi.dataset.command);
          } catch {} // gewollt: Zustand nicht lesbar, Eintrag bleibt wählbar
          mi.disabled = !enabled;
        }
      });
      plusPopup.addEventListener("command", event => {
        const command = event.target.dataset?.command;
        if (command) {
          w.goDoCommand(command);
        }
      });
      (d.getElementById("mainPopupSet") || d.querySelector("popupset") || d.documentElement).append(plusPopup);
      this.restorers.push(() => plusPopup.remove());
      plus.addEventListener("click", () => {
        const r = plus.getBoundingClientRect();
        plusPopup.openPopupAtScreen(w.mozInnerScreenX + r.left, w.mozInnerScreenY + r.bottom + 4, false);
      });
      box.append(text, tools, plus);
      const ab = () => d.getElementById("tabmail")?.currentAbout3Pane;
      const taskPopup = (button, kind) => {
        const popup = d.getElementById("mcTaskFilterPopup");
        if (!popup) {
          return false;
        }
        popup.dataset.kind = kind;
        const r = button.getBoundingClientRect();
        popup.openPopupAtScreen(w.mozInnerScreenX + r.left, w.mozInnerScreenY + r.bottom + 4, false);
        return true;
      };
      const inTasks = () => d.getElementById("tabmail")?.currentTabInfo?.mode?.name == "tasks";
      // Bedingungen wählen (wie Apple: Filter-Knopf halten oder Rechtsklick)
      const filterPopup = d.createXULElement("menupopup");
      filterPopup.id = "mcMailFilterPopup";
      (d.getElementById("mainPopupSet") || d.querySelector("popupset") || d.documentElement).append(filterPopup);
      this.restorers.push(() => filterPopup.remove());
      filterPopup.addEventListener("popupshowing", event => {
        if (event.target != filterPopup) {
          return;
        }
        const a3 = ab();
        const on = this.unreadFilterOn(a3);
        const chosen = this.filterCriteria();
        const item = (label, checked, onCommand) => {
          const mi = d.createXULElement("menuitem");
          mi.setAttribute("type", "checkbox");
          mi.setAttribute("label", tr(label));
          if (checked) {
            mi.setAttribute("checked", "true");
          }
          mi.addEventListener("command", onCommand);
          return mi;
        };
        filterPopup.replaceChildren(
          item("Enable Message Filter", on, () => a3 && this.setUnreadFilter(a3, !on)),
          d.createXULElement("menuseparator"),
          ...FILTER_CHOICES.map(([key, label]) => {
            const mi = item(label, on && chosen.includes(key), () => {
              // gewählte Bedingung schaltet den Filter ein; ohne Bedingung aus
              const next = on ? chosen.filter(k => k != key) : [key];
              if (on && !chosen.includes(key)) {
                next.push(key);
              }
              if (next.length) {
                Services.prefs.setStringPref(FILTER_PREF, next.join(","));
              } else {
                Services.prefs.clearUserPref(FILTER_PREF);
              }
              if (a3) {
                this.setUnreadFilter(a3, next.length > 0);
              }
            });
            mi.dataset.filter = key;
            return mi;
          })
        );
      });
      const openFilterPopup = () => {
        const r = filter.getBoundingClientRect();
        filterPopup.openPopupAtScreen(w.mozInnerScreenX + r.left, w.mozInnerScreenY + r.bottom + 4, false);
      };
      let holdTimer = null, held = false;
      filter.addEventListener("pointerdown", event => {
        held = false;
        if (event.button != 0 || inTasks()) {
          return;
        }
        holdTimer = w.setTimeout(() => {
          held = true;
          openFilterPopup();
        }, 500);
      });
      const stopHold = () => w.clearTimeout(holdTimer);
      filter.addEventListener("pointerup", stopHold);
      filter.addEventListener("pointerleave", stopHold);
      // „Gefiltert nach: …“ unter dem Titel öffnet ebenfalls die Auswahl
      count.addEventListener("click", () => {
        if (count.classList.contains("mc-lh-filtered") && !inTasks()) {
          const r = count.getBoundingClientRect();
          filterPopup.openPopupAtScreen(w.mozInnerScreenX + r.left, w.mozInnerScreenY + r.bottom + 4, false);
        }
      });
      filter.addEventListener("contextmenu", event => {
        if (inTasks()) {
          return;
        }
        event.preventDefault();
        stopHold();
        openFilterPopup();
      });
      filter.addEventListener("click", () => {
        if (held) {
          held = false;
          return; // Menü schon offen
        }
        if (inTasks()) {
          taskPopup(filter, "filter");
          return;
        }
        const a3 = ab();
        if (a3) {
          this.setUnreadFilter(a3, !this.unreadFilterOn(a3));
        }
      });
      more.addEventListener("click", () => {
        if (inTasks() && taskPopup(more, "view")) {
          return;
        }
        const cw = abWindow();
        const popup = cw
          ? cw.document.getElementById("sortContext")
          : ab()?.document.getElementById("threadPaneDisplayContext");
        const r = more.getBoundingClientRect();
        popup?.openPopupAtScreen(w.mozInnerScreenX + r.left, w.mozInnerScreenY + r.bottom + 4, false);
      });
      row.append(box);
      this.restorers.push(() => box.remove());
      for (const id of ["view_toolbars_popup_quickFilterBar", "appmenu_quickFilterBar"]) {
        const item = d.getElementById(id);
        if (item && !item.hidden) {
          item.hidden = true;
          this.restorers.push(() => (item.hidden = false));
        }
      }
      this.updateListHeader(w);
    };

    // Terminspalte rechts im Stil von Fastmail, in unserem Design:
    // Minikalender oben, darunter Monatstitel und Agenda mit Wochentag und
    // großer Tageszahl links, Termine als Farbblöcke rechts.
    // Monatsansicht wie Apple Kalender: passen nicht alle Termine in einen
    // Tag, steht unten „+N weitere“ – ein Klick öffnet den Tag in der
    // Tagesansicht. Dazu Zoom per Trackpad (Pinch) oder ⌘/Ctrl + Mausrad:
    // höhere Wochenzeilen, die Monatsansicht wird dann scrollbar.
    const ZOOM_PREF = "extensions.mailcards.monthZoom";
    const hookMonthView = () => {
      const d = w.document;
      const mv = d.getElementById("month-view");
      if (!mv || mv.__mcMore) {
        return;
      }
      mv.__mcMore = true;
      // Höhe der Monatstabelle in Pixeln: sichtbare Höhe × Zoom (eine
      // Prozentangabe greift in der scrollbaren Ansicht nicht mehr)
      const applyHeight = () => {
        const table = mv.querySelector("table.monthtable");
        const z = parseFloat(mv.style.getPropertyValue("--mc-month-zoom")) || 1;
        if (!table) {
          return;
        }
        if (z <= 1.01) {
          table.style.removeProperty("height");
          return;
        }
        const visible = mv.clientHeight - (table.getBoundingClientRect().top - mv.getBoundingClientRect().top - mv.scrollTop);
        table.style.setProperty("height", `${Math.round(Math.max(200, visible) * z)}px`, "important");
      };
      const setZoom = z => {
        const zoom = Math.max(1, Math.min(3, Math.round(z * 100) / 100));
        mv.style.setProperty("--mc-month-zoom", zoom);
        mv.toggleAttribute("mc-zoomed", zoom > 1.01);
        applyHeight();
        Services.prefs.setStringPref(ZOOM_PREF, String(zoom));
        return zoom;
      };
      let zoom = setZoom(parseFloat(Services.prefs.getStringPref(ZOOM_PREF, "1")) || 1);
      let pending = false;
      // in drei Durchgängen (Board UxbPc): erst alle Tage zurücksetzen, dann alle
      // messen, dann alle Merkmale und Texte setzen – abwechselnd Ändern und
      // Messen je Tag zwang Gecko zu einer Neuberechnung des Layouts je Tag;
      // so höchstens eine beim Messen und eine fürs nächste Bild
      const update = () => {
        pending = false;
        const days = [];
        for (const box of mv.querySelectorAll("calendar-month-day-box")) {
          const list = box.querySelector(".calendar-month-day-box-list");
          if (list) {
            days.push({ box, list, items: [...list.children] });
          }
        }
        // 1. zurücksetzen (nur schreiben)
        for (const { items } of days) {
          for (const i of items) {
            i.removeAttribute("data-mc-cut");
          }
        }
        // 2. messen (nur lesen). Ab Thunderbird 159 steckt die Liste in einem
        // eigenen Rollbereich (.calendar-month-day-box-scroll) und ist selbst
        // so hoch wie alle Termine – gemessen wird am sichtbaren Bereich
        for (const day of days) {
          const lr = (day.list.closest(".calendar-month-day-box-scroll") || day.list).getBoundingClientRect();
          day.cut = monthMoreCut(day.items.map(i => i.getBoundingClientRect().bottom), lr.bottom).map(n => day.items[n]);
        }
        // 3. setzen (nur schreiben); Platz für die Zeile „+N weitere“ ist beim
        // Messen schon freigehalten
        for (const { box, cut } of days) {
          let more = box.querySelector(":scope > .mc-more");
          const hidden = cut.length;
          for (const i of cut) {
            i.setAttribute("data-mc-cut", "true");
          }
          if (!hidden) {
            more?.remove();
            box.removeAttribute("mc-has-more");
            continue;
          }
          if (!more) {
            more = d.createElementNS("http://www.w3.org/1999/xhtml", "button");
            more.className = "mc-more";
            more.addEventListener("click", event => {
              event.stopPropagation();
              const date = box.date;
              if (date) {
                // über switchCalendarView: nur so folgen Umschalter oben und
                // gemerkte Ansicht (switchToView ließ „Month“ markiert)
                (w.switchCalendarView || w.switchToView)?.("day");
                w.currentView?.()?.goToDay?.(date);
              }
            });
            more.addEventListener("dblclick", event => event.stopPropagation());
            box.appendChild(more);
          }
          box.setAttribute("mc-has-more", "true");
          // nur bei neuem Text setzen – sonst ersetzt Gecko den Textknoten, der
          // Beobachter unten meldet das, und update() liefe in jedem Bild erneut
          const label = trn("+{n} more|one", "+{n} more", hidden);
          if (more.textContent != label) {
            more.textContent = label;
          }
        }
      };
      // für die Prüfung (Zahl der Neuberechnungen je Durchlauf)
      mv.__mcMoreUpdate = update;
      // nur messen, wenn der Kalender vorne ist – sonst liefe das bei jeder
      // Größenänderung (z. B. Ein-/Ausblend-Animation in der Mail) mit
      let dirty = false;
      const visible = () => w.document.getElementById("tabmail")?.currentTabInfo?.mode?.name == "calendar";
      const schedule = () => {
        if (!visible() || w.__mcSpacesAnimating) {
          dirty = true;
          return;
        }
        if (!pending) {
          pending = true;
          w.requestAnimationFrame(update);
        }
      };
      mv.__mcMoreRefresh = () => {
        if (dirty) {
          dirty = false;
          schedule();
        }
      };
      const mo = new w.MutationObserver(records => {
        // eigene Änderungen (die „+N“-Knöpfe) lösen keine neue Runde aus
        if (records.some(r => !r.target.closest?.(".mc-more") &&
            (![...r.addedNodes, ...r.removedNodes].every(n => n.classList?.contains("mc-more")) || r.type == "attributes"))) {
          schedule();
        }
      });
      mo.observe(mv, { childList: true, subtree: true });
      const ro = new w.ResizeObserver(() => {
        schedule();
      });
      ro.observe(mv);
      const table = mv.querySelector("table.monthtable");
      if (table) {
        ro.observe(table);
      }
      // Fenstergröße geändert: Tabellenhöhe neu berechnen
      const outer = new w.ResizeObserver(() => applyHeight());
      outer.observe(mv.parentElement || mv);
      // Zoom: Pinch-Geste auf dem Trackpad und ⌘/Ctrl + Mausrad
      const onGesture = event => {
        zoom = setZoom(zoom * (1 + (event.delta || 0) / 100));
        event.preventDefault();
        schedule();
      };
      const onWheel = event => {
        if (!(event.ctrlKey || event.metaKey)) {
          return;
        }
        event.preventDefault();
        zoom = setZoom(zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08));
        schedule();
      };
      // Mausrad blättert immer den Monat – Thunderbird gibt es sonst an einen
      // Tag weiter, dessen Einträge nicht ganz hineinpassen (der scrollt dann
      // unsichtbar in sich, und das Blättern scheint zu hängen); verborgene
      // Einträge zeigt „+N weitere“
      let pixels = 0;
      let lastWheel = -Infinity;
      let lastDir = 0;
      const onMonthWheel = event => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || mv.hasAttribute("mc-zoomed") ||
            !Services.prefs.getBoolPref("calendar.view.mousescroll", true)) {
          return;
        }
        event.stopPropagation();
        event.preventDefault();
        // Jede Raste blättert sofort einen Monat (macOS liefert eine Raste als
        // weiche Folge kleiner Schritte, zusammen ~100 px – Thunderbirds
        // Schwelle von 150 px verschluckte sie). Innerhalb einer Folge
        // (Abstand < 150 ms) erst nach weiteren 200 px den nächsten Monat –
        // schnelles Drehen und das Trackpad blättern so weiter.
        let delta = 0;
        if (!event.deltaY) {
          return;
        }
        const now = event.timeStamp;
        const dir = Math.sign(event.deltaY);
        if (event.deltaMode != event.DOM_DELTA_PIXEL) {
          delta = dir;
        } else if (now - lastWheel > 150 || dir != lastDir) {
          delta = dir;
          pixels = 0;
        } else {
          pixels += event.deltaY;
          if (Math.abs(pixels) >= 200) {
            delta = dir;
            pixels = 0;
          }
        }
        lastWheel = now;
        lastDir = dir;
        if (delta) {
          mv.moveView(delta);
        }
      };
      mv.addEventListener("wheel", onMonthWheel, { capture: true, passive: false });
      this.restorers.push(() => mv.removeEventListener("wheel", onMonthWheel, { capture: true }));
      mv.addEventListener("MozMagnifyGestureUpdate", onGesture);
      mv.addEventListener("MozMagnifyGesture", onGesture);
      mv.addEventListener("wheel", onWheel, { passive: false });
      this.restorers.push(() => {
        mo.disconnect();
        ro.disconnect();
        outer.disconnect();
        mv.querySelector("table.monthtable")?.style.removeProperty("height");
        mv.removeEventListener("MozMagnifyGestureUpdate", onGesture);
        mv.removeEventListener("MozMagnifyGesture", onGesture);
        mv.removeEventListener("wheel", onWheel);
        for (const el of mv.querySelectorAll(".mc-more")) {
          el.remove();
        }
        mv.style.removeProperty("--mc-month-zoom");
        mv.removeAttribute("mc-zoomed");
        delete mv.__mcMore;
        delete mv.__mcMoreUpdate;
      });
      schedule();
    };

    const decorateAgenda = () => {
      const d = w.document;
      const agenda = d.getElementById("agenda");
      if (!agenda || agenda.__mcAgenda) {
        return;
      }
      agenda.__mcAgenda = true;
      // einmalig: Minikalender statt Mini-Tagesanzeige in allen Bereichen und
      // eine breitere Spalte (beides über ▾-Menü bzw. Ziehen änderbar)
      const ONCE = "extensions.mailcards.todayPaneLayout";
      if (!Services.prefs.getBoolPref(ONCE, false)) {
        try {
          const panel = d.getElementById("today-pane-panel");
          const modes = (panel.getAttribute("mode") || "").split(",").filter(Boolean);
          const all = modes.join(",");
          d.getElementById("today-minimonth-box")?.setAttribute("collapsedinmodes", "");
          d.getElementById("mini-day-box")?.setAttribute("collapsedinmodes", all);
          d.getElementById("today-none-box")?.setAttribute("collapsedinmodes", all);
          panel.setAttribute("modewidths", modes.map(() => "280").join(","));
          panel.style.width = "280px";
          for (const id of ["today-minimonth-box", "mini-day-box", "today-none-box", "today-pane-panel"]) {
            const el = d.getElementById(id);
            for (const attr of ["collapsedinmodes", "modewidths"]) {
              if (el?.hasAttribute(attr)) {
                Services.xulStore.setValue(d.documentURI, id, attr, el.getAttribute(attr));
              }
            }
          }
          w.TodayPane?.displayMiniSection("minimonth");
          Services.prefs.setBoolPref(ONCE, true);
        } catch (e) {
          log("today pane layout error", String(e).slice(0, 160));
        }
      }
      this.syncTodayModes(w);
      const locale = Services.locale.appLocaleAsBCP47;
      const wdFmt = new Intl.DateTimeFormat(locale, { weekday: "short" });
      // Der Monat steht nur über dem Mini-Kalender (dessen Pfeile blättern
      // auch die Liste, hookAgendaMonthRange); keine eigene Monatszeile über
      // der Liste mehr (nichts doppelt)
      this.hookAgendaMonthRange(w);
      this.markMinimonthWeekStart(w);
      const apply = () => {
        const today = new Date();
        const todayKey = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, "0")}${String(today.getDate()).padStart(2, "0")}`;
        for (const li of agenda.querySelectorAll(":scope > li.agenda-listitem")) {
          const key = li.dateString || "";
          if (key.length >= 8) {
            const date = new Date(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8));
            // Tage vor heute blasser (wie vergangene Tage im Kalender)
            li.toggleAttribute("data-mc-past", key.slice(0, 8) < todayKey);
            const header = li.querySelector(".agenda-date-header");
            if (header) {
              header.dataset.mcWd = wdFmt.format(date).replace(/\.$/, "");
              header.dataset.mcDay = String(date.getDate());
              header.toggleAttribute("data-mc-today", key.slice(0, 8) == todayKey);
            }
          }
          // bald beginnend (in den nächsten 3 Stunden): Zusatz „in 2 hr“ zeigen
          try {
            const start = li.item?.startDate;
            const begins = start && !start.isDate ? start.nativeTime / 1000 - Date.now() : Infinity;
            li.toggleAttribute("data-mc-soon", begins > 0 && begins <= 3 * 3600 * 1000);
          } catch {} // gewollt: Termin ohne lesbaren Beginn, kein Zusatz „bald“
          // Kalenderfarbe für den Farbblock
          const dot = li.querySelector(".agenda-listitem-calendar");
          const details = li.querySelector(".agenda-listitem-details");
          let color = dot ? w.getComputedStyle(dot).backgroundColor : "";
          if ((!color || color == "rgba(0, 0, 0, 0)") && details) {
            color = details.style.backgroundColor || w.getComputedStyle(details).backgroundColor;
          }
          if (color && color != "rgba(0, 0, 0, 0)") {
            li.style.setProperty("--mc-c", color);
          }
        }
      };
      let pending = false;
      const mo = new w.MutationObserver(() => {
        if (!pending) {
          pending = true;
          w.requestAnimationFrame(() => {
            pending = false;
            apply();
          });
        }
      });
      mo.observe(agenda, { childList: true, subtree: true, characterData: true });
      apply();
      this.restorers.push(() => {
        mo.disconnect();
        delete agenda.__mcAgenda;
      });
    };

    // Emoji vor Termintiteln (Monat, Woche, Tag, ganztägig, Today-Pane):
    // Attribut am Titel, gezeichnet von spaces.css – der Termin bleibt unverändert
    const EMOJI_LABELS = ".event-name-label, .agenda-listitem-title";
    const annotateEmoji = root => {
      const on = Services.prefs.getBoolPref(EMOJI_PREF, true);
      for (const label of root.querySelectorAll(EMOJI_LABELS)) {
        const emoji = on ? emojiFor(label.textContent) : "";
        if (emoji) {
          if (label.getAttribute("data-mc-emoji") != emoji) {
            label.setAttribute("data-mc-emoji", emoji);
          }
        } else if (label.hasAttribute("data-mc-emoji")) {
          label.removeAttribute("data-mc-emoji");
        }
        // einfarbiges Symbol (eigenes Stichwort): in der Schrift des Titels (GitHub #82)
        const symbol = !!emoji && isTextSymbol(emoji);
        if (label.hasAttribute("data-mc-symbol") != symbol) {
          label.toggleAttribute("data-mc-symbol", symbol);
        }
      }
    };
    // Mehrtägige Termine in Monat/Mehrwochen als durchgehender Balken wie in
    // Apple Kalender – ganztägige wie solche mit Uhrzeit (data-mc-multi, mit
    // der Startzeit hinter dem Titel in data-mc-time): jedes Tagesstück weiß,
    // ob es links/rechts weitergeht (innerhalb einer Wochenzeile); der Titel
    // läuft über alle Stücke weiter: Folgestücke rücken ihn um ihren Abstand
    // zum ersten Stück derselben Zeile ein (--mc-span-x, data-mc-span)
    const annotateSpans = root => {
      const joined = [];
      // mehrtägige Stücke je Wochenzeile (für die gemeinsamen Spuren unten)
      const multiRows = new Map();
      for (const el of root.querySelectorAll("calendar-month-day-box-item")) {
        let left = false;
        let right = false;
        let time = "";
        try {
          const occ = el.occurrence;
          const day = el.parentBox?.date;
          const start = occ?.startDate;
          const end = occ?.endDate;
          if (day && start && end) {
            const cell = el.closest("td");
            const row = cell?.parentElement;
            const col = cell ? [...row.children].indexOf(cell) : -1;
            let before = false;
            let after = false;
            if (el.hasAttribute("allday")) {
              const next = day.clone();
              next.day += 1;
              before = day.compare(start) > 0;
              after = next.compare(end) < 0;
            } else if (!start.isDate) {
              // wie Thunderbird beim Einordnen (calendar-month-view.js): beginnt vor
              // diesem Tag bzw. endet nach dessen Mitternacht
              const from = day.clone();
              from.isDate = false;
              const to = from.clone();
              to.day += 1;
              before = start.compare(from) < 0;
              after = end.compare(to) > 0;
              if (before || after) {
                const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
                time = cal.dtz.formatter.formatTime(start.getInTimezone(day.timezone));
              }
            }
            left = before && col > 0;
            right = after && col >= 0 && col < row.children.length - 1;
            if ((before || after) && col >= 0 && el.parentElement?.localName == "li") {
              if (!multiRows.has(row)) {
                multiRows.set(row, []);
              }
              multiRows.get(row).push({ el, occ, start, end, day, col });
            }
          }
        } catch {} // gewollt: Termin ohne Layout, keine Verbindung zum Nachbartag
        el.toggleAttribute("data-mc-join-l", left);
        el.toggleAttribute("data-mc-join-r", right);
        el.toggleAttribute("data-mc-multi", !!time);
        const label = el.querySelector(".event-name-label");
        if (label && (label.getAttribute("data-mc-time") || "") != time) {
          if (time) {
            label.setAttribute("data-mc-time", time);
          } else {
            label.removeAttribute("data-mc-time");
          }
        }
        if (left) {
          joined.push(el);
        } else if (el.hasAttribute("data-mc-span")) {
          el.removeAttribute("data-mc-span");
          el.style.removeProperty("--mc-span-x");
        }
      }
      // Spuren wie Apple Kalender: Thunderbird sortiert jeden Tag für sich nach
      // Beginn – ein mehrtägiger Termin mit Uhrzeit stand am ersten Tag unter
      // früheren Terminen, an den Folgetagen oben, der Balken brach an den
      // Tagesgrenzen. Je Wochenzeile bekommt jeder mehrtägige Termin eine feste
      // Spur (früherer Beginn, dann längere zuerst), oben in jedem Tag; frei
      // bleibende Spuren eines Tages halten ihren Platz als Abstand
      const laned = new Set();
      for (const pieces of multiRows.values()) {
        const occs = new Map();
        for (const p of pieces) {
          const id = p.occ.hashId;
          if (!occs.has(id)) {
            const s = p.start.isDate ? p.start : p.start.getInTimezone(p.day.timezone);
            occs.set(id, { first: p, cols: new Set(), key: s.year * 10000 + (s.month + 1) * 100 + s.day });
          }
          occs.get(id).cols.add(p.col);
        }
        const order = [...occs.values()].sort((a, b) => a.key - b.key
          || b.first.end.nativeTime - a.first.end.nativeTime
          || (b.first.start.isDate ? 1 : 0) - (a.first.start.isDate ? 1 : 0)
          || a.first.start.nativeTime - b.first.start.nativeTime
          || String(a.first.occ.title).localeCompare(String(b.first.occ.title)));
        const used = [];
        for (const o of order) {
          let lane = 0;
          while ([...o.cols].some(c => used[lane]?.has(c))) {
            lane++;
          }
          (used[lane] ||= new Set());
          for (const c of o.cols) {
            used[lane].add(c);
          }
          o.lane = lane;
        }
        const byList = new Map();
        for (const p of pieces) {
          const list = p.el.parentElement.parentElement;
          if (!byList.has(list)) {
            byList.set(list, []);
          }
          byList.get(list).push({ li: p.el.parentElement, lane: occs.get(p.occ.hashId).lane });
        }
        for (const [list, items] of byList) {
          items.sort((a, b) => a.lane - b.lane);
          // Abstand einer Spur: Höhe eines Eintrags samt Zwischenraum
          const pitch = items[0].li.getBoundingClientRect().height + 2;
          let anchor = null;
          let prev = -1;
          for (const it of items) {
            const want = anchor ? anchor.nextElementSibling : list.firstElementChild;
            // nur bei falscher Reihenfolge verschieben – sonst meldet der
            // Beobachter jede Verschiebung, und das liefe endlos
            if (want != it.li) {
              list.insertBefore(it.li, want);
            }
            anchor = it.li;
            const gap = it.lane - prev - 1;
            prev = it.lane;
            const mt = gap > 0 && pitch > 2 ? `${Math.round(gap * pitch + 2)}px` : "";
            if (it.li.style.marginTop != mt) {
              it.li.style.marginTop = mt;
            }
            laned.add(it.li);
          }
        }
      }
      for (const li of root.querySelectorAll("li[data-mc-lane]")) {
        if (!laned.has(li)) {
          li.removeAttribute("data-mc-lane");
          li.style.removeProperty("margin-top");
        }
      }
      for (const li of laned) {
        if (!li.hasAttribute("data-mc-lane")) {
          li.setAttribute("data-mc-lane", "");
        }
      }
      indentSpans(joined);
    };
    // Einzug der Folgestücke (--mc-span-x) neu messen – hängt als einziges an
    // den Spaltenbreiten. Bei einer Größenänderung (Trennlinie ziehen, Fenster)
    // nur das statt der ganzen Auswertung: die lief über alle Termine im
    // Kalender (Mehrwochen mit den Puffer-Wochen rund 800) und kostete rund
    // 8 ms je Bild; mit dem teureren Layout der Mehrwochen-Ansicht (5 statt
    // 1,6 ms) ruckelte dort das Ziehen der Trennlinie.
    // Erst alle Stücke messen, dann alle schreiben: im Wechsel rechnete jedes
    // Messen nach dem Schreiben des vorigen Stücks das ganze Fenster neu (rund
    // 20 Neuberechnungen je Lauf, beim Ein-/Ausblenden der Seitenleiste in
    // jedem Bild). --mc-span-x wirkt nur als Texteinzug und verschiebt die
    // gemessenen Kästen nicht, die Messwerte bleiben also gültig
    const indentSpans = joined => {
      const found = [];
      for (const el of joined) {
        let dx = null;
        try {
          const id = el.occurrence?.hashId;
          const row = el.closest("tr");
          const first = id && row && [...row.querySelectorAll("calendar-month-day-box-item:is([allday], [data-mc-multi]):not([data-mc-join-l])")]
            .find(x => x.occurrence?.hashId == id);
          const a = el.querySelector(".event-name-label")?.getBoundingClientRect();
          const b = first?.querySelector(".event-name-label")?.getBoundingClientRect();
          // ohne Layout (verdeckte Ansicht) den letzten Einzug behalten; nie
          // gemessene Folgestücke zeigen keinen Titel
          if (a?.width && b?.width) {
            dx = Math.round((a.left - b.left) * 10) / 10;
          }
        } catch {} // gewollt: ohne Layout (verdeckte Ansicht) bleibt der letzte Einzug
        if (dx !== null) {
          found.push([el, dx]);
        }
      }
      for (const [el, dx] of found) {
        if (el.style.getPropertyValue("--mc-span-x") != `${dx}px`) {
          el.style.setProperty("--mc-span-x", `${dx}px`);
        }
        if (!el.hasAttribute("data-mc-span")) {
          el.setAttribute("data-mc-span", "");
        }
      }
    };
    // Termine in Tag, Woche, Mehrwochen und Monat ohne Tooltip beim
    // Überfahren (wie Apple Kalender); Details zeigt das Popover per Klick.
    // Thunderbird füllt #itemTooltip schon beim mouseover, das Öffnen wird
    // hier abgesagt; in der Today-Pane bleibt der Tooltip
    const hookItemTooltip = () => {
      const tip = w.document.getElementById("itemTooltip");
      if (!tip || tip.__mcNoTip) {
        return;
      }
      tip.__mcNoTip = true;
      const onShowing = event => {
        if (event.target == tip && tip.triggerNode?.closest?.("#view-box")) {
          event.preventDefault();
        }
      };
      tip.addEventListener("popupshowing", onShowing, true);
      this.restorers.push(() => {
        tip.removeEventListener("popupshowing", onShowing, true);
        delete tip.__mcNoTip;
      });
    };

    const hookCalendarEmoji = () => {
      for (const id of ["view-box", "agenda"]) {
        const root = w.document.getElementById(id);
        if (!root || root.__mcEmoji) {
          continue;
        }
        root.__mcEmoji = true;
        // full: ganze Auswertung nötig (sonst nur der Einzug)
        let full = true;
        const run = () => {
          // Zahl der Läufe je Art (für die Prüfung)
          root.__mcSpanRuns ||= { full: 0, indent: 0 };
          root.__mcSpanRuns[full || id != "view-box" ? "full" : "indent"]++;
          if (full || id != "view-box") {
            full = false;
            annotateEmoji(root);
            if (id == "view-box") {
              annotateSpans(root);
            }
          } else {
            indentSpans(root.querySelectorAll("calendar-month-day-box-item[data-mc-join-l]"));
          }
        };
        // neue oder geänderte Termine: gleich im Beobachter, also noch vor dem nächsten Bild. Mit dem Zeitgeber zeichnete
        // Thunderbird sie erst ohne Spuren, ein Bild später rutschten alle Einträge eines Tages unter die mehrtägigen
        // (Maintainer 11.12.2026). Auch ein Bildwechsel (requestAnimationFrame) oder ein ResizeObserver kämen zu spät:
        // die Mehrwochen-Ansicht trägt Termine selbst in beiden ein (kalender.js, Puffer-Wochen und Vorrat)
        const mo = new w.MutationObserver(() => {
          full = true;
          run();
        });
        mo.observe(root, { childList: true, subtree: true, characterData: true });
        // Spaltenbreiten ändern sich mit dem Fenster und beim Ziehen der Trennlinie – dann nur den Einzug der
        // Balkentitel neu messen. Bekommt eine Ansicht erst jetzt eine Größe (Wechsel zu Monat/Mehrwochen), alles:
        // die Abstände der Spuren brauchen die Höhe eines Eintrags, die es ohne Layout nicht gab
        let ro = null;
        if (id == "view-box" && w.ResizeObserver) {
          ro = new w.ResizeObserver(entries => {
            const fresh = entries.some(e => {
              const was = e.target.__mcSized;
              e.target.__mcSized = e.contentRect.width > 0 && e.contentRect.height > 0;
              return !was;
            });
            if (fresh) {
              // eben sichtbar geworden (Wechsel Woche → „Month“): sofort, noch vor dem ersten Bild – ein Lauf vor dem
              // nächsten Bild käme von hier aus erst ein Bild später, die im verdeckten Kalender geladenen Termine
              // stünden so lange ohne Spuren da
              full = true;
              run();
            } else {
              // nur die Breite geändert (Seitenleiste ein-/ausblenden, Trennlinie, Fenster): Einzug gleich hier im
              // Bild – das Layout ist an dieser Stelle schon gerechnet, Messen kostet nichts. Über den Zeitgeber lief
              // er zwischen zwei Bildern mit einer eigenen Neuberechnung des Fensters und hinkte ein Bild nach
              run();
            }
          });
          // auch die Ansichten selbst: beim Wechsel zu Monat/Mehrwochen bekommen sie erst dann eine Größe
          for (const v of [root, ...root.querySelectorAll(":scope > *")]) {
            ro.observe(v);
          }
        }
        // eigene Stichwörter kommen aus den Einstellungen bei jedem Tastendruck: erst nach einer Tipp-Pause neu zeichnen
        let emojiTimer = null;
        const emojiNow = () => { resetEmojiRules(); annotateEmoji(root); };
        const prefObs = { observe: (_s, _t, name) => {
          if (w.closed) {
            // geschlossen, aber noch nicht abgebaut (unload kommt auf macOS erst später): nur abmelden
            unobserve();
            return;
          }
          w.clearTimeout(emojiTimer);
          if (name == EMOJI_CUSTOM_PREF) {
            emojiTimer = w.setTimeout(emojiNow, 300);
          } else {
            emojiNow();
          }
        } };
        Services.prefs.addObserver(EMOJI_PREF, prefObs);
        Services.prefs.addObserver(EMOJI_CUSTOM_PREF, prefObs);
        // ein geschlossenes zweites Hauptfenster muss sich abmelden: sonst stellt jeder Tastendruck in „Own keywords“
        // einen Zeitgeber im toten Fenster (Linux: NS_ERROR_NOT_INITIALIZED)
        const unobserve = () => {
          Services.prefs.removeObserver(EMOJI_PREF, prefObs);
          Services.prefs.removeObserver(EMOJI_CUSTOM_PREF, prefObs);
          try {
            w.clearTimeout(emojiTimer);
          } catch {} // abgebautes Fenster: der Zeitgeber ist schon mit ihm weg
        };
        w.addEventListener("unload", unobserve, { once: true });
        run();
        this.restorers.push(() => {
          mo.disconnect();
          ro?.disconnect();
          for (const v of [root, ...root.children]) {
            delete v.__mcSized;
          }
          delete root.__mcSpanRuns;
          w.removeEventListener("unload", unobserve);
          unobserve();
          for (const label of root.querySelectorAll("[data-mc-emoji]")) {
            label.removeAttribute("data-mc-emoji");
            label.removeAttribute("data-mc-symbol");
          }
          for (const el of root.querySelectorAll("[data-mc-join-l], [data-mc-join-r], [data-mc-span]")) {
            el.removeAttribute("data-mc-join-l");
            el.removeAttribute("data-mc-join-r");
            el.removeAttribute("data-mc-span");
            el.style.removeProperty("--mc-span-x");
          }
          for (const li of root.querySelectorAll("li[data-mc-lane]")) {
            li.removeAttribute("data-mc-lane");
            li.style.removeProperty("margin-top");
          }
          delete root.__mcEmoji;
        });
      }
    };

    // Aufgaben ohne Einträge: mittig Symbol, Titel und kurzer Text statt
    // leerer Fläche (wie Apple Erinnerungen) – ohne Aufgabenkalender mit
    // Hinweis, wo man einen auswählt
    const hookTasksEmpty = () => {
      const d = w.document;
      const tree = d.getElementById("calendar-task-tree");
      const field = d.getElementById("view-task-edit-field");
      const filter = d.getElementById("task-text-filter-field");
      const group = d.getElementById("task-tree-filtergroup");
      if (!tree?.mTreeView || d.getElementById("mcTasksEmpty")) {
        return;
      }
      const HTML = "http://www.w3.org/1999/xhtml";
      const box = d.createElementNS(HTML, "div");
      box.id = "mcTasksEmpty";
      box.hidden = true;
      const icon = d.createElementNS(HTML, "div");
      icon.className = "mc-te-icon";
      const title = d.createElementNS(HTML, "div");
      title.className = "mc-te-title";
      const text = d.createElementNS(HTML, "div");
      text.className = "mc-te-text";
      box.append(icon, title, text);
      tree.after(box);
      const update = () => {
        const empty = !tree.mTreeView || tree.mTreeView.rowCount == 0;
        // ohne Aufgabenkalender ist das Eingabefeld schreibgeschützt (Hinweis als Wert)
        const noList = !!field && (field.readOnly || field.getAttribute("aria-disabled") == "true");
        // Suchfeld oben gefüllt: es gibt Aufgaben, nur passt keine zur Suche
        const searching = !!filter?.value.trim();
        // Filter „Überfällig“/„Erledigt“: neue Aufgaben erscheinen dort gerade
        // nicht – dann nicht „Neue Aufgaben erscheinen hier“ versprechen
        const shown = tree.getAttribute("filterValue") || group?.value || "all";
        const narrowed = ["overdue", "completed"].includes(shown);
        title.textContent = searching ? tr("No Results") : noList ? tr("No Task List Selected") : tr("No Tasks");
        text.textContent = searching ? tr("No tasks match your search.")
          : noList ? tr("Choose a calendar that supports tasks in the sidebar.")
          : narrowed ? tr("No tasks in this view.") : tr("Tasks you add appear here.");
        box.hidden = !empty;
      };
      let pending = false;
      const later = () => {
        if (!pending) {
          pending = true;
          w.setTimeout(() => {
            pending = false;
            update();
          }, 50);
        }
      };
      const view = tree.mTreeView;
      const wrapped = ["addItems", "removeItems", "modifyItems", "clear"].map(name => {
        const orig = view[name];
        view[name] = function (...args) {
          const result = orig.apply(this, args);
          later();
          return result;
        };
        return [name, orig];
      });
      tree.addEventListener("refresh", later);
      for (const type of ["input", "command"]) {
        filter?.addEventListener(type, later);
      }
      const mo = field ? new w.MutationObserver(later) : null;
      mo?.observe(field, { attributes: true, attributeFilter: ["readonly", "aria-disabled"] });
      // Filterwechsel (Seitenleiste oder Menü „Ansicht → Aufgaben“) setzt filterValue am Baum
      const moFilter = new w.MutationObserver(later);
      moFilter.observe(tree, { attributes: true, attributeFilter: ["filterValue"] });
      update();
      this.restorers.push(() => {
        for (const [name, orig] of wrapped) {
          view[name] = orig;
        }
        tree.removeEventListener("refresh", later);
        for (const type of ["input", "command"]) {
          filter?.removeEventListener(type, later);
        }
        mo?.disconnect();
        moFilter.disconnect();
        box.remove();
      });
    };

    // iCloud legt in umgestellte Erinnerungslisten Platzhalter-Aufgaben an
    // („Wo sind meine Erinnerungen?“, „Der Ersteller dieser Liste hat diese
    // Erinnerungen aktualisiert.“) – mit Verweis auf Apples Hilfeseite
    // HT210220. Sie sind keine echten Aufgaben: in allen Aufgabenlisten
    // ausblenden (an den Daten in iCloud ändert sich nichts).
    const hookTaskPlaceholders = () => {
      const proto = w.calFilter?.prototype;
      if (!proto || proto.__mcPlaceholders) {
        return;
      }
      const orig = proto.isItemInFilters;
      proto.isItemInFilters = function (item) {
        try {
          if (item?.isTodo?.() && /support\.apple\.com\/(?:[a-z-]+\/)?HT210220/i.test(item.getProperty("DESCRIPTION") || "")) {
            return false;
          }
        } catch {} // Kandidat fürs Protokoll: Aufgabe nicht geprüft, Thunderbirds Filter entscheidet (Fenster schon entladen ist gewollt)
        return orig.call(this, item);
      };
      proto.__mcPlaceholders = true;
      // schon angezeigte Listen neu füllen (refreshFromCalendar statt
      // refresh() – das meldet die Beobachter jedes Mal neu an)
      const refresh = () => {
        // vor dem Kalender des Fensters gibt es noch keine Listen – und den
        // Manager hier zu fragen, lüde die Kalender zu früh (GitHub #38)
        if (w.loadCalendarComponent && !w.loadCalendarComponent.hasBeenCalled) {
          return;
        }
        let cals = [];
        try {
          const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
          cals = cal.view.getCompositeCalendar(w).getCalendars() || [];
        } catch {} // gewollt: Kalender nicht lesbar, dann bleibt die Liste ohne Neuladen
        for (const tree of w.document.querySelectorAll(".calendar-task-tree")) {
          if (!tree.mTreeView || typeof tree.refreshFromCalendar != "function") {
            continue;
          }
          for (const calendar of cals.filter(c => !c.getProperty("disabled"))) {
            try {
              tree.refreshFromCalendar(calendar);
            } catch {} // Kandidat fürs Protokoll: Neuladen eines Kalenders fehlgeschlagen
          }
        }
      };
      refresh();
      this.restorers.push(() => {
        proto.isItemInFilters = orig;
        delete proto.__mcPlaceholders;
        refresh();
      });
    };

    // Doppelklick auf freie Zeit (Woche/Tag), die Ganztägig-Zeile oder einen
    // Tag im Monat: unser Schnellfenster an der Mausposition statt Thunderbirds
    // großem Dialog. Ziehen über einen Zeitraum legt weiter direkt an.
    // Terminliste unter dem Kalender („Find Events“): wie bei Apple beim
    // Start zu, Thunderbirds Knopf öffnet sie wieder (sein Zustand stimmt mit)
    const hideUnifinderOnce = () => {
      const d = w.document;
      if (d.documentElement.hasAttribute("mc-unifinder-ready")) {
        return;
      }
      const box = d.getElementById("bottom-events-box");
      if (!box) {
        return;
      }
      try {
        // (direkt – Thunderbirds toggleUnifinder ist beim Start oft noch nicht da;
        // sein Umschalten richtet sich nach hidden)
        if (!box.hidden) {
          box.hidden = true;
          const splitter = d.getElementById("calendar-view-splitter");
          if (splitter) {
            splitter.hidden = true;
          }
          // (Attribut entfernen: auch checked="false" zeigt ein Häkchen)
          d.getElementById("calendar_show_unifinder_command")?.removeAttribute("checked");
        }
      } catch (e) {
        log("unifinder hide error", e);
      }
      d.documentElement.setAttribute("mc-unifinder-ready", "");
      this.restorers.push(() => d.documentElement.removeAttribute("mc-unifinder-ready"));
    };
    const hookCalendarDoubleClick = () => {
      const ctrl = w.calendarViewController;
      const box = w.document.getElementById("view-box");
      if (!ctrl || !box || ctrl.__mcQuick) {
        return;
      }
      ctrl.__mcQuick = true;
      const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
      let lastClick = null;
      let lastContext = null;
      const clickAt = event => {
        const at = { x: event.screenX, y: event.screenY, time: Date.now() };
        // angeklickter Tag (Monat, Ganztägig-Zeile) bzw. Tagesspalte (Woche/Tag)
        // in Bildschirmkoordinaten – das Schnellfenster erscheint daneben
        const cell = event.target?.closest?.("calendar-month-day-box, calendar-header-container, calendar-event-column");
        const r = cell?.getBoundingClientRect();
        at.cell = cell || null;
        if (r?.width) {
          const column = cell.localName == "calendar-event-column";
          at.rect = {
            left: r.left + w.mozInnerScreenX,
            width: r.width,
            // in der Spalte zählt nur die angeklickte Uhrzeit, nicht der ganze Tag
            top: column ? event.screenY : r.top + w.mozInnerScreenY,
            height: column ? 0 : r.height,
          };
        }
        return at;
      };
      const onDbl = event => {
        lastClick = clickAt(event);
      };
      // Rechtsklick › „New Event“ öffnet dasselbe Schnellfenster an der Stelle
      // des Rechtsklicks (statt Thunderbirds großem Fenster)
      const onContext = event => {
        lastContext = clickAt(event);
        // angeklickte Uhrzeit gleich hier lesen (Thunderbirds eigene Auswahl ist beim Befehl teils schon wieder leer)
        try {
          if (lastContext.cell?.localName == "calendar-event-column") {
            lastContext.dateTime = lastContext.cell.getMouseDateTime(event);
          }
        } catch {} // gewollt: ohne Uhrzeit gilt Thunderbirds Auswahl
      };
      box.addEventListener("dblclick", onDbl, true);
      box.addEventListener("contextmenu", onContext, true);
      const orig = ctrl.createNewEvent;
      const self = this;
      ctrl.createNewEvent = function (calendar, startTime, endTime, forceAllday) {
        const fromDoubleClick = lastClick && Date.now() - lastClick.time < 1000;
        // gezogener Zeitraum oder Aufruf ohne Doppelklick (Menü, Tastatur): wie bisher
        if (!fromDoubleClick || (startTime && endTime && !startTime.isDate && !endTime.isDate)) {
          return orig.call(this, calendar, startTime, endTime, forceAllday);
        }
        const at = lastClick;
        lastClick = null;
        try {
          let start = null;
          let allDay = !!forceAllday;
          if (startTime) {
            start = wallDate(startTime.isDate ? startTime : startTime.getInTimezone(cal.dtz.defaultTimezone));
            allDay ||= startTime.isDate;
          } else {
            // Monat: der angeklickte Tag, wie bei Apple ein ganztägiger Termin
            const day = w.currentView?.()?.selectedDay;
            if (day) {
              start = new Date(day.year, day.month, day.day);
              allDay = true;
            }
          }
          if (start && startTime && !startTime.isDate) {
            // auf die Viertelstunde abrunden
            start.setMinutes(Math.floor(start.getMinutes() / 15) * 15, 0, 0);
          }
          self.openQuickCreate(w, "event", null, { start, allDay, at, calendar });
        } catch (e) {
          log("quick double-click error", e);
          return orig.call(this, calendar, startTime, endTime, forceAllday);
        }
        return undefined;
      };
      const commands = w.calendarController;
      const origDo = commands?.doCommand;
      if (origDo) {
        commands.doCommand = function (command, ...rest) {
          const at = lastContext;
          if (command != "calendar_new_event_context_command" || !at?.cell?.isConnected || Date.now() - at.time > 5 * 60000) {
            return origDo.call(this, command, ...rest);
          }
          lastContext = null;
          try {
            const view = w.currentView();
            // Woche/Tag: die angeklickte Uhrzeit (auf die Viertelstunde abgerundet); Monat und
            // Ganztägig-Zeile: der Tag, ganztägig wie beim Doppelklick
            const timed = at.cell.localName == "calendar-event-column";
            let start = null;
            const picked = timed ? at.dateTime || view?.selectedDateTime : null;
            if (picked && !picked.isDate) {
              start = wallDate(picked.getInTimezone(cal.dtz.defaultTimezone));
              start.setMinutes(Math.floor(start.getMinutes() / 15) * 15, 0, 0);
            } else {
              const day = at.cell.date || view?.selectedDay;
              start = day ? new Date(day.year, day.month, day.day) : null;
            }
            if (!start) {
              return origDo.call(this, command, ...rest);
            }
            self.openQuickCreate(w, "event", null, { start, allDay: !(picked && !picked.isDate), at, calendar: w.getSelectedCalendar?.() });
          } catch (e) {
            log("quick context error", e);
            return origDo.call(this, command, ...rest);
          }
          return undefined;
        };
      }
      this.restorers.push(() => {
        ctrl.createNewEvent = orig;
        if (origDo) {
          commands.doCommand = origDo;
        }
        box.removeEventListener("dblclick", onDbl, true);
        box.removeEventListener("contextmenu", onContext, true);
        delete ctrl.__mcQuick;
      });
    };

    // Tooltip mit Erklärung an Kalendern, die iCloud mit ⚠️ markiert
    const hookCalendarNotes = () => {
      const list = w.document.getElementById("calendar-list");
      if (!list || list.__mcNotes) {
        return;
      }
      list.__mcNotes = true;
      const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
      const annotate = () => {
        for (const li of list.querySelectorAll("li[calendar-id]")) {
          // Kästchen wie Apple Kalender: Farbe und passende Hakenfarbe (Thunderbird
          // rechnet je Kalender Schwarz/Weiß aus) – heller Kalender, dunkler Haken
          const box = li.querySelector(".calendar-color");
          if (box && !box.style.getPropertyValue("--mc-cal-back")) {
            const key = cal.view.formatStringForCSSRule(li.getAttribute("calendar-id"));
            box.style.setProperty("--mc-cal-back", `var(--calendar-${key}-backcolor)`);
            box.style.setProperty("--mc-cal-fore", `var(--calendar-${key}-forecolor, white)`);
          }
          const note = calendarNote(cal.manager.getCalendarById(li.getAttribute("calendar-id")));
          const name = li.querySelector(".calendar-name");
          if (note && name?.getAttribute("title") != note) {
            name.setAttribute("title", note);
          } else if (!note && name?.hasAttribute("title")) {
            name.removeAttribute("title");
          }
        }
      };
      const mo = new w.MutationObserver(annotate);
      mo.observe(list, { childList: true, subtree: true, characterData: true });
      annotate();
      this.restorers.push(() => {
        mo.disconnect();
        delete list.__mcNotes;
        for (const name of list.querySelectorAll(".calendar-name[title]")) {
          name.removeAttribute("title");
        }
        for (const box of list.querySelectorAll(".calendar-color")) {
          box.style.removeProperty("--mc-cal-back");
          box.style.removeProperty("--mc-cal-fore");
        }
      });
    };

    // Warndreieck an Kalendern mit Fehler (statt Thunderbirds Symbol, CSS in spaces.css): Klick auf das Dreieck oder
    // „Show Problem“ ganz oben im Kontextmenü des Kalenders (nicht Alt+Pfeil: das verschiebt den Kalender in der Liste)
    // öffnet ein Popover in der Bauart des Ordnerlisten-Dreiecks (#mcWarnPanel), Zustand aus kontostatus.js
    const hookCalendarProblem = () => {
      const list = w.document.getElementById("calendar-list");
      const menu = w.document.getElementById("list-calendars-context-menu");
      if (!list || list.__mcProblem) {
        return;
      }
      list.__mcProblem = true;
      const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
      const d = w.document;
      const mk = (tag, cls) => Object.assign(d.createElement(tag), { className: cls });
      const codes = () => ({ lesen: Ci.calIErrors.READ_FAILED, speichern: Ci.calIErrors.MODIFICATION_FAILED });
      const calOf = li => cal.manager.getCalendarById(li?.getAttribute("calendar-id"));
      // Art des Fehlers; null, solange Thunderbird die Zeile nicht als fehlerhaft führt
      const artOf = li => {
        try {
          const c = li.hasAttribute("calendar-readfailed") ? calOf(li) : null;
          return c ? kalenderFehlerArt(c.getProperty("currentStatus"), c.getProperty("force-disabled"), codes()) : null;
        } catch {
          return null; // gewollt: Kalender inzwischen entfernt, dann ohne Dreieck
        }
      };
      const inhaltOf = li => kalenderWarnInhalt(artOf(li), li.querySelector(".calendar-name")?.textContent || "");
      const sync = () => {
        for (const li of list.querySelectorAll(":scope > li[calendar-id]")) {
          const img = li.querySelector("img.calendar-readstatus");
          const inhalt = img && inhaltOf(li);
          if (inhalt) {
            if (img.title != inhalt.zeile) {
              img.title = inhalt.zeile;
              img.setAttribute("aria-label", inhalt.zeile);
            }
            li.setAttribute("mc-problem", "");
          } else if (li.hasAttribute("mc-problem")) {
            img?.removeAttribute("title");
            img?.removeAttribute("aria-label");
            li.removeAttribute("mc-problem");
          }
        }
        const panel = d.getElementById("mcCalWarnPanel");
        if (panel?.state == "open") {
          if (panel.__mcLi?.isConnected && inhaltOf(panel.__mcLi)) {
            fill(panel);
          } else {
            panel.hidePopup(); // Fehler behoben oder Kalender entfernt
          }
        }
      };
      const fill = panel => {
        const inhalt = inhaltOf(panel.__mcLi);
        const box = panel.querySelector(".mc-warn-box");
        box.querySelector(".mc-warn-line").textContent = inhalt.zeile;
        const row = box.querySelector(".mc-warn-buttons");
        const want = inhalt.knoepfe.join(",");
        if (row.dataset.knoepfe != want) {
          row.replaceChildren(...inhalt.knoepfe.map(what => {
            const b = d.createElement("button");
            b.className = "mc-warn-button";
            b.type = "button";
            b.dataset.what = what;
            b.textContent = tr(KONTO_WARN_KNOEPFE[what]);
            return b;
          }));
          row.dataset.knoepfe = want;
        }
      };
      const panelOf = () => {
        let panel = d.getElementById("mcCalWarnPanel");
        if (panel) {
          return panel;
        }
        panel = d.createXULElement("panel");
        panel.id = "mcCalWarnPanel";
        panel.className = "mc-warn-panel";
        panel.setAttribute("type", "arrow");
        panel.setAttribute("role", "dialog");
        const box = mk("div", "mc-warn-box");
        box.tabIndex = -1;
        const line = mk("div", "mc-warn-line");
        line.id = "mcCalWarnLine";
        const detail = mk("div", "mc-warn-detail");
        detail.hidden = true;
        box.append(line, detail, mk("div", "mc-warn-buttons"));
        panel.append(box);
        panel.setAttribute("aria-labelledby", "mcCalWarnLine");
        (d.querySelector("popupset") || d.documentElement).append(panel);
        box.addEventListener("click", event => {
          if (event.target.closest?.(".mc-warn-button")) {
            panel.hidePopup();
            try {
              calOf(panel.__mcLi)?.refresh(); // wie Thunderbirds Menüpunkt „Aktualisieren“
            } catch (e) {
              log("calendar problem refresh error", e);
            }
          }
        });
        panel.addEventListener("keydown", event => {
          if (event.key == "Escape") {
            event.preventDefault();
            panel.hidePopup();
          }
        });
        // danach wieder die Zeile: Fokus zurück auf die Liste
        panel.addEventListener("popuphidden", () => {
          if (panel.__mcByKey || panel.contains(d.activeElement)) {
            list.focus();
          }
          panel.__mcByKey = false;
        });
        return panel;
      };
      const open = (li, byKey) => {
        const img = li?.querySelector("img.calendar-readstatus");
        if (!img || !inhaltOf(li)) {
          return;
        }
        const panel = panelOf();
        panel.__mcLi = li;
        panel.__mcByKey = byKey;
        fill(panel);
        if (panel.state == "closed") {
          if (byKey) {
            // per Taste: Fokus auf den ersten Knopf, ohne Knopf auf das Popover selbst
            panel.addEventListener("popupshown", () => (panel.querySelector(".mc-warn-button") || panel.querySelector(".mc-warn-box")).focus(), { once: true });
          }
          panel.openPopup(img, "after_end", 0, 0);
        }
      };
      // Klick aufs Dreieck: nur das Popover, die Zeile wird dabei weder gewählt noch umgeschaltet
      const onPointer = event => {
        const img = event.target.closest?.("li[mc-problem] img.calendar-readstatus");
        if (!img || !list.contains(img)) {
          return;
        }
        event.stopPropagation();
        if (event.type == "mousedown") {
          event.preventDefault();
        } else if (event.type == "click" && event.button == 0) {
          open(img.closest("li"), false);
        }
      };
      list.addEventListener("mousedown", onPointer, true);
      list.addEventListener("click", onPointer, true);
      // „Show Problem“ ganz oben im Kontextmenü, darunter eine Trennlinie, nur solange das Dreieck da ist
      let item = null, sep = null;
      const liOfMenu = () => {
        const c = menu?.contextCalendar;
        return c ? list.querySelector(`:scope > li[calendar-id="${w.CSS.escape(c.id)}"]`) : null;
      };
      const onShowing = () => {
        if (!item) {
          item = d.createXULElement("menuitem");
          item.id = "mcCalProblemItem";
          item.setAttribute("label", tr("Show Problem"));
          item.addEventListener("command", () => open(liOfMenu(), true));
          sep = d.createXULElement("menuseparator");
          sep.id = "mcCalProblemSep";
          menu.prepend(item, sep);
        }
        const da = !!inhaltOf(liOfMenu() || list);
        item.hidden = sep.hidden = !da;
      };
      menu?.addEventListener("popupshowing", onShowing);
      list.__mcProblemMenu = onShowing; // für die Prüfung
      const mo = new w.MutationObserver(() => w.setTimeout(sync, 0));
      mo.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ["calendar-readfailed"] });
      // Fehlerart wechselt (Lesen → Speichern), ohne dass sich das Merkmal ändert
      const composite = cal.view.getCompositeCalendar(w);
      const observer = {
        QueryInterface: ChromeUtils.generateQI(["calIObserver"]),
        onStartBatch() {},
        onEndBatch() {},
        onLoad() {},
        onAddItem() {},
        onModifyItem() {},
        onDeleteItem() {},
        onError: () => w.setTimeout(sync, 0),
        onPropertyChanged: (_c, name) => name == "currentStatus" && w.setTimeout(sync, 0),
        onPropertyDeleting() {},
      };
      composite.addObserver(observer);
      sync();
      this.restorers.push(() => {
        mo.disconnect();
        try {
          composite.removeObserver(observer);
        } catch {} // gewollt: Kalender-Dienst beim Beenden schon fort
        list.removeEventListener("mousedown", onPointer, true);
        list.removeEventListener("click", onPointer, true);
        menu?.removeEventListener("popupshowing", onShowing);
        item?.remove();
        sep?.remove();
        d.getElementById("mcCalWarnPanel")?.remove();
        for (const li of list.querySelectorAll("li[mc-problem]")) {
          const img = li.querySelector("img.calendar-readstatus");
          img?.removeAttribute("title");
          img?.removeAttribute("aria-label");
          li.removeAttribute("mc-problem");
        }
        delete list.__mcProblem;
        delete list.__mcProblemMenu;
      });
    };

    // Thunderbird schreibt „Hier klicken, um eine neue Aufgabe hinzuzufügen“
    // als Wert ins Feld (nicht als Platzhalter) – markieren, damit er grau
    // wie ein Platzhalter erscheint
    const hookTaskHint = () => {
      for (const id of ["view-task-edit-field", "unifinder-task-edit-field"]) {
        const field = w.document.getElementById(id);
        if (!field || field.__mcHint) {
          continue;
        }
        field.__mcHint = true;
        const sync = () => w.setTimeout(() => field.toggleAttribute("mc-hint", !!field.showsInstructions), 0);
        for (const type of ["focus", "blur", "input"]) {
          field.addEventListener(type, sync);
        }
        sync();
        this.restorers.push(() => {
          for (const type of ["focus", "blur", "input"]) {
            field.removeEventListener(type, sync);
          }
          field.removeAttribute("mc-hint");
          delete field.__mcHint;
        });
      }
      // Thunderbird setzt den Hinweis auch ohne focus/blur (Wechsel des
      // Standardkalenders, Fensterstart) – dann über setupTaskField abgleichen;
      // showsInstructions setzt onBlur erst danach, daher setTimeout 0
      const te = w.taskEdit;
      if (te?.setupTaskField && !te.__mcHintWrapped) {
        const orig = te.setupTaskField;
        te.setupTaskField = function (target, ...rest) {
          const r = orig.call(this, target, ...rest);
          if (target?.__mcHint) {
            w.setTimeout(() => target.toggleAttribute("mc-hint", !!target.showsInstructions), 0);
          }
          return r;
        };
        te.__mcHintWrapped = true;
        this.restorers.push(() => {
          te.setupTaskField = orig;
          delete te.__mcHintWrapped;
        });
      }
    };

    // Beschreibung im Detailbereich der Aufgaben: eigenes Inhaltsdokument
    // (about:blank), das theme.css nicht erreicht – dunkel stand sie schwarz
    // auf dunkler Fläche, hell in der Inhaltsschrift mit 8 px Rand. Benutzer-
    // Stylesheet einmal je Dokument (Thunderbird tauscht nur den Inhalt aus)
    const hookTaskDescription = () => {
      const d = w.document;
      const frame = d.getElementById("calendar-task-details-description");
      if (!frame || frame.__mcDescHooked) {
        return;
      }
      frame.__mcDescHooked = true;
      const uri = `resource://mailcards/taskdesc.css?v=${extensionVersion}`;
      const apply = () => {
        const cw = frame.contentWindow;
        if (!cw || cw.__mcDesc == uri || !Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true)) {
          return;
        }
        try {
          cw.windowUtils.loadSheetUsingURIString(uri, cw.windowUtils.USER_SHEET);
          cw.__mcDesc = uri;
        } catch (e) {
          log("task description sheet error", String(e).slice(0, 120));
        }
      };
      const tree = d.getElementById("calendar-task-tree");
      frame.addEventListener("load", apply, true);
      tree?.addEventListener("select", apply);
      apply();
      this.restorers.push(() => {
        frame.removeEventListener("load", apply, true);
        tree?.removeEventListener("select", apply);
        const cw = frame.contentWindow;
        if (cw?.__mcDesc) {
          try {
            cw.windowUtils.removeSheetUsingURIString(cw.__mcDesc, cw.windowUtils.USER_SHEET);
          } catch {} // gewollt: Stylesheet schon entfernt
          delete cw.__mcDesc;
        }
        delete frame.__mcDescHooked;
      });
    };

    // Kalender und Aufgaben: ein „+“ wie in Apple Kalender – öffnet gleich das
    // Schnellfenster (der zweite Knopf ist per CSS ausgeblendet)
    const hookNewButton = () => {
      const d = w.document;
      const bar = d.querySelector("unified-toolbar");
      if (!bar || bar.__mcNewHooked) {
        return;
      }
      bar.__mcNewHooked = true;
      const onClick = event => {
        const li = event.target.closest?.('li[item-id="new-event"]');
        const mode = d.getElementById("tabmail")?.currentTabInfo?.mode?.name;
        if (!li || (mode != "calendar" && mode != "tasks")) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        // im Kalender gleich ein neuer Termin, in den Aufgaben gleich eine neue Aufgabe
        this.openQuickCreate(w, mode == "tasks" ? "task" : "event", li);
      };
      bar.addEventListener("click", onClick, true);
      // „+“ der Today-Pane (unten mittig): dasselbe Schnellfenster nach oben über
      // dem Knopf, vorgewählt wie beim „+“ des Bereichs (Aufgaben: Task, sonst
      // Event); ein zweiter Klick bei offenem Fenster schließt es
      newPopup = {
        above: anchor => {
          const qp = d.getElementById("mcQuickPanel");
          if (qp && (qp.state == "open" || qp.state == "showing")) {
            qp.hidePopup();
            return;
          }
          const mode = d.getElementById("tabmail")?.currentTabInfo?.mode?.name;
          this.openQuickCreate(w, mode == "tasks" ? "task" : "event", anchor);
        },
      };
      this.restorers.push(() => {
        bar.removeEventListener("click", onClick, true);
        delete bar.__mcNewHooked;
        newPopup = null;
      });
    };

    // Today-Pane: Titel „Today Pane“ (statt „Termine“/„Aufgaben“) und der Knopf
    // „Neuer Termin“ gleich rechts daneben in der Kopfzeile
    const hookTodayPaneHeader = () => {
      const d = w.document;
      const header = d.getElementById("today-pane-header");
      const button = d.getElementById("todaypane-new-event-button");
      if (!header || header.dataset.mcTitle) {
        return;
      }
      header.dataset.mcTitle = tr("Today Pane");
      const home = button?.parentElement;
      const next = button?.nextSibling;
      // ganz unten in der Today-Pane, unter den Einträgen: ein „+“ wie im
      // Kalender, öffnet das Schnellfenster
      const panel = d.getElementById("today-pane-panel");
      const savedCommand = button?.getAttribute("command");
      const onPlus = event => {
        event.preventDefault();
        event.stopPropagation();
        newPopup?.above(button);
      };
      if (button && panel) {
        panel.append(button);
        button.removeAttribute("command");
        button.addEventListener("click", onPlus);
      }
      this.restorers.push(() => {
        delete header.dataset.mcTitle;
        if (button && home) {
          button.removeEventListener("click", onPlus);
          if (savedCommand) {
            button.setAttribute("command", savedCommand);
          }
          home.insertBefore(button, next);
        }
      });
    };

    // „Heute“ in der Sprache der Oberfläche (Thunderbird hat dafür nur einen Tooltip)
    const labelToday = () => {
      const btn = w.document.getElementById("todayViewButton");
      if (!btn || btn.dataset.mcLabel) {
        return;
      }
      let text = "Today";
      try {
        text = new Intl.RelativeTimeFormat(Services.locale.appLocaleAsBCP47, { numeric: "auto" }).format(0, "day");
        text = text.charAt(0).toLocaleUpperCase(Services.locale.appLocaleAsBCP47) + text.slice(1);
      } catch {} // gewollt: Sprache nicht ermittelbar, es bleibt „Today“
      btn.dataset.mcLabel = text;
    };

    // Kalender-Titel wie in Apple Kalender: Monat fett, Jahreszahl dünn
    const hookTitle = () => {
      const el = w.document.getElementById("intervalDescription");
      if (!el || el.__mcTitle) {
        return;
      }
      el.__mcTitle = true;
      // Woche wie Apple Kalender nur Monat und Jahr („November 2026“, über
      // einen Monatswechsel „Nov. – Dez. 2026“) statt „Sonntag, 1. November –
      // Samstag, 7. November 2026“ – passt auch ins schmale Fenster
      const weekTitle = () => {
        try {
          const view = w.currentView?.();
          // Mehrwochen-Ansicht beim Scrollen (Schritt 4/6): der Monat, der oben steht
          const top = (view?.wrappedJSObject || view)?.__mcTopMonth;
          if (view?.id == "multiweek-view" && view.hasAttribute("mc-mw-scroll") && top >= 0) {
            return monthTitle(top);
          }
          if (view?.id != "week-view" || !view.startDate || !view.endDate) {
            return null;
          }
          const js = dt => new Date(dt.year, dt.month, dt.day);
          const a = js(view.startDate), b = js(view.endDate);
          const locale = Services.locale.appLocalesAsBCP47[0];
          if (a.getMonth() == b.getMonth() && a.getFullYear() == b.getFullYear()) {
            return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(a);
          }
          const short = new Intl.DateTimeFormat(locale, { month: "short", year: "numeric" });
          return a.getFullYear() == b.getFullYear()
            ? `${new Intl.DateTimeFormat(locale, { month: "short" }).format(a)} – ${short.format(b)}`
            : `${short.format(a)} – ${short.format(b)}`;
        } catch {
          return null;
        }
      };
      const split = () => {
        if (el.querySelector(".mc-year")) {
          return;
        }
        const week = weekTitle();
        if (week && el.textContent != week) {
          // ganzer Zeitraum weiter beim Überfahren
          el.dataset.mcLong = el.textContent;
          el.setAttribute("title", el.textContent);
          el.textContent = week;
        } else if (!week) {
          delete el.dataset.mcLong;
          el.removeAttribute("title");
        }
        const m = el.textContent.match(/^(.*\S)(\s+)(\d{4})\s*$/s);
        if (!m) {
          return;
        }
        const year = w.document.createElement("span");
        year.className = "mc-year";
        year.textContent = m[3];
        el.replaceChildren(m[1] + m[2], year);
      };
      const mo = new w.MutationObserver(split);
      mo.observe(el, { childList: true, characterData: true, subtree: true });
      split();
      this.restorers.push(() => {
        mo.disconnect();
        el.textContent = el.dataset.mcLong || el.textContent;
        delete el.dataset.mcLong;
        el.removeAttribute("title");
        delete el.__mcTitle;
      });
    };

    // Tag und Woche: Cmd + Mausrad (oder Zwei-Finger-Zoom) ändert wie
    // Cmd+Plus/Minus den Stundenabstand
    const hookMultidayZoom = () => {
      for (const id of ["day-view", "week-view"]) {
        const view = w.document.getElementById(id);
        if (!view || view.__mcZoom || typeof view.zoomIn != "function") {
          continue;
        }
        view.__mcZoom = true;
        let acc = 0;
        const STEP = 40; // Pixel Mausrad pro Zoomstufe
        const zoom = delta => {
          acc += delta;
          while (Math.abs(acc) >= STEP) {
            // wie Cmd+Plus/Minus: nach oben = größer (weniger Stunden sichtbar)
            if (acc < 0) {
              view.zoomOut();
              acc += STEP;
            } else {
              view.zoomIn();
              acc -= STEP;
            }
          }
        };
        const onWheel = event => {
          if (!event.metaKey && !event.ctrlKey) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          const px = event.deltaMode == 1 ? event.deltaY * 16 : event.deltaMode == 2 ? event.deltaY * 400 : event.deltaY;
          zoom(px);
        };
        const onGesture = event => {
          event.preventDefault();
          zoom(-event.delta * 2);
        };
        view.addEventListener("wheel", onWheel, { passive: false, capture: true });
        view.addEventListener("MozMagnifyGestureUpdate", onGesture);
        this.restorers.push(() => {
          view.removeEventListener("wheel", onWheel, { capture: true });
          view.removeEventListener("MozMagnifyGestureUpdate", onGesture);
          delete view.__mcZoom;
        });
      }
    };

    // Menü „Markieren“ der Toolbar (Pfeil neben dem Stern): darunter die
    // Schlagwörter, wie im Menü „Schlagwort“ – so lassen sie sich auch beim
    // Lesen einer Nachricht setzen, seit das Kontextmenü sie nicht mehr zeigt.
    // Thunderbirds InitMessageTags baut die Einträge (ersetzt alle Menüpunkte
    // nach dem letzten Trenner), TagMenus gibt ihnen das Aussehen
    const hookMarkTags = () => {
      const d = w.document;
      const popup = d.getElementById("toolbarMarkPopup");
      if (!popup || popup.__mcTags || typeof w.InitMessageTags != "function") {
        return;
      }
      popup.__mcTags = true;
      const sep = d.createXULElement("menuseparator");
      sep.id = "mcMarkTagsSeparator";
      popup.append(sep);
      const fill = event => {
        if (event.target != popup) {
          return; // Untermenüs
        }
        try {
          w.InitMessageTags(popup);
        } catch (e) {
          // keine Nachricht gewählt: alte Einträge weg, Trenner aus
          while (popup.lastElementChild != sep) {
            popup.lastElementChild.remove();
          }
          log("mark tags", e);
        }
        sep.hidden = popup.lastElementChild == sep;
      };
      popup.addEventListener("popupshowing", fill);
      this.restorers.push(() => {
        popup.removeEventListener("popupshowing", fill);
        while (popup.lastElementChild && popup.lastElementChild != sep) {
          popup.lastElementChild.remove();
        }
        sep.remove();
        delete popup.__mcTags;
      });
    };

    // Schritte eines Durchlaufs, jeder einzeln abgesichert (runSteps): ein
    // werfender Schritt hält weder die übrigen noch die Wiederholung und den
    // Tab-Beobachter dieses Fensters auf; Protokoll je Schritt einmal je Fenster
    const scanSeen = new Set();
    const scanSteps = [
      ["styleSearch", () => this.styleSearch(w)], // vor markTab, damit der Platzhalter des Bereichs gleich gilt
      ["markTab", markTab],
      ["decorateAgenda", decorateAgenda],
      ["hookMonthView", hookMonthView],
      ["hookMultiweekBuffer", () => hookMultiweekBuffer(w.document.getElementById("multiweek-view"), this.restorers)],
      ["hookMonthIsMultiweek", () => hookMonthIsMultiweek(w, this.restorers)],
      ["hookMultidayZoom", hookMultidayZoom],
      // leiser Schatten unter dem festen Kopf von Woche und Tag (mehrfacher Aufruf sammelt nur die Auswahl)
      ["hookChatEdge", () => hookChatScrollEdge(w.document, { push: fn => this.restorers.push(fn) })],
      ["hookMultidayEdge", () => hookScrollEdge(w.document, MULTIDAY_EDGE_SELECTOR, { push: fn => this.restorers.push(fn) })],
      ["hookNewButton", hookNewButton],
      ["hookCalendarNotes", hookCalendarNotes],
      ["hookCalendarProblem", hookCalendarProblem],
      ["hookCalendarEmoji", hookCalendarEmoji],
      ["hookItemTooltip", hookItemTooltip],
      ["hookTaskPlaceholders", hookTaskPlaceholders],
      ["hookTasksEmpty", hookTasksEmpty],
      ["hookCalendarDoubleClick", hookCalendarDoubleClick],
      ["hideUnifinderOnce", hideUnifinderOnce],
      ["hookTaskHint", hookTaskHint],
      ["hookTaskDescription", hookTaskDescription],
      ["hookTitle", hookTitle],
      ["labelToday", labelToday],
      ["hookTodayPaneHeader", hookTodayPaneHeader],
      ["hookEscape", hookEscape],
      ["hookSidebarButton", hookSidebarButton],
      ["hookSidebarKey", hookSidebarKey],
      ["hookTodayKey", hookTodayKey],
      ["hookSpacesToggle", hookSpacesToggle],
      ["hookSideFloat", hookSideFloat],
      ["hookGlow", hookGlow],
      ["hookMarkTags", hookMarkTags],
      ["UpdateNote.hook", () => UpdateNote.hook(w, this.restorers)],
      ["FifthSpace.attach", () => FifthSpace.attach(w, this.restorers)],
      ["hookLooseTabs", () => hookLooseTabs(w, this.restorers)],
      ["hookTodayBtnPref", hookTodayBtnPref],
      ["hookTodayToggle", hookTodayToggle],
      ["hookSplitterReset", () => hookSplitterReset(w.document)],
      ["hookListHeader", hookListHeader],
      ["hookChatNicklist", hookChatNicklist],
      ["hookSpacesOrder", hookSpacesOrder],
      ["updateListHeader", () => this.updateListHeader(w)],
      ["hookStarButton", hookStarButton],
      ["updateStarButton", () => this.updateStarButton(w)],
      ["3pane tabs", () => {
        const tabmail = w.document.getElementById("tabmail");
        for (const tab of tabmail?.tabInfo || []) {
          const cw = tab.chromeBrowser?.contentWindow;
          if (cw && cw.location?.href == "about:3pane") {
            runSteps([
              ["tab hookSplitterReset", () => hookSplitterReset(cw.document)],
              ["tab patch", () => this.patch(cw, 0)],
            ], "scan", scanSeen);
          }
        }
      }],
    ];
    const scan = () => runSteps(scanSteps, "scan", scanSeen);
    // Nach stop() (Deaktivieren, Update ohne Neustart) dürfen verspätete Zeitgeber nichts mehr neu einhängen
    let stopped = false;
    this.restorers.push(() => {
      stopped = true;
    });
    const later = (fn, ms) => w.setTimeout(() => stopped || fn(), ms);
    scan();
    let runs = 0;
    const interval = w.setInterval(() => {
      if (stopped) {
        w.clearInterval(interval);
        return;
      }
      scan();
      if (++runs >= 30) {
        w.clearInterval(interval);
      }
    }, 1000);
    const monitor = {
      monitorName: "mail-cards",
      onTabOpened: () => later(scan, 300),
      onTabSwitched: () => {
        if (stopped) {
          return;
        }
        scan(); // ruft markTab() selbst auf
        later(hookEscape, 800); // Inhalt des neuen Tabs ist evtl. erst jetzt geladen
      },
      onTabTitleChanged() {},
      onTabClosing() {},
      onTabPersist() {},
      onTabRestored() {},
    };
    const attach = () => {
      const tabmail = w.document.getElementById("tabmail");
      if (tabmail?.registerTabMonitor) {
        tabmail.registerTabMonitor(monitor);
        this.restorers.push(() => tabmail.unregisterTabMonitor(monitor));
      } else {
        later(attach, 500);
      }
    };
    attach();
    w.addEventListener("unload", () => this.mainWindows.delete(w), { once: true });
    this.restorers.push(() => w.document.documentElement.removeAttribute("mc-mail"));
    this.restorers.push(() => w.document.documentElement.removeAttribute("mc-tab"));
    this.restorers.push(() => { w.document.documentElement.removeAttribute("mc-import"); delete w.__mcMarkImportTab; delete w.__mcSideEdgeNow; });
    this.restorers.push(() => w.clearInterval(interval));
  }

  stop() {
    for (const timer of ["previewTimer", "fullTimer", "refreshTimer"]) {
      clearTimeout(this[timer]);
      this[timer] = null;
    }
    ExtensionSupport.unregisterWindowListener("mail-cards");
    this.mainWindows.clear();
    for (const restore of this.restorers.splice(0)) {
      try {
        restore();
      } catch {} // Kandidat fürs Protokoll: Zurücksetzen beim Entladen fehlgeschlagen (Fenster schon geschlossen ist gewollt)
    }
    // (nach allen anderen: manche von ihnen stoßen noch eine Messung der Symbolleiste an)
    for (const top of Services.wm.getEnumerator("mail:3pane")) {
      try {
        ToolbarStart.end(top);
      } catch {} // gewollt: Fenster schon geschlossen
    }
    this.windows.clear();
    this.headerDocs.clear();
    for (const cleanup of [...DOC_CLEANUPS]) {
      try {
        cleanup();
      } catch {} // gewollt: Dokument schon entladen, übrige Aufräumer laufen weiter
    }
    DOC_CLEANUPS.clear();
    // offene Aufgabenfenster schließen: sie liefen sonst mit dem alten Code weiter, ihr Kalender-Beobachter
    // bliebe angemeldet (er geht beim Schließen mit)
    for (const nw of [...TASK_WINDOWS.values()]) {
      try {
        nw.closed || nw.close();
      } catch {} // gewollt: Fenster schließt sich schon
    }
    TASK_WINDOWS.clear();
    // offenes Info-Fenster und offene Begrüßung schließen: sie überleben sonst ein Update ohne Neustart mit
    // der alten Seite und dem alten Code, und „halo.spaces“ im Menü holt nur dieses Fenster nach vorn (mit
    // 3.26.0 fehlte so „Recommend“ bis zum Neustart)
    for (const win of [...Services.wm.getEnumerator(null)]) {
      if ([HALO_PAGE, WELCOME_PAGE].some(url => win.location?.href.startsWith(url)) && !win.closed) {
        try {
          win.close();
        } catch {} // gewollt: Fenster schließt sich schon
      }
    }
  }

  anyWindow() {
    for (const w of this.windows) {
      if (!w.closed) {
        return w;
      }
      this.windows.delete(w);
    }
    return null;
  }
}

// Teile von CardEnhancer in eigenen Dateien neben dieser (api/…): Oberfläche
// und Symbolleisten (oberflaeche.js), Kalender und Today-Pane
// (kalenderfenster.js), halo.spaces-Fenster (halofenster.js), Mailliste und
// Ordner (mailliste.js), Karten, Suche und Vorschau (mailkarten.js). Ihre
// Methoden kommen unverändert (gleiche Eigenschaften wie Klassenmethoden) auf
// CardEnhancer.prototype; ein Name doppelt wäre ein Fehler beim Zerlegen
loadPart("oberflaeche.js");
loadPart("kalenderfenster.js");
loadPart("halofenster.js");
loadPart("mailliste.js");
loadPart("mailkarten.js");
loadPart("suchvorschlag.js");
// Verbindungszustand je Konto und Kalender für das Warndreieck (Dienst ohne Oberfläche)
loadPart("kontostatus.js");
// Balken und Text unten in der Seitenleiste statt in der Statusleiste (Zustand je Hauptfenster)
loadPart("statusbaustein.js");
for (const teil of [EnhancerOberflaeche, EnhancerKalender, EnhancerHaloFenster, EnhancerMailliste, EnhancerMailkarten, EnhancerSuchvorschlag]) {
  for (const [name, desc] of Object.entries(Object.getOwnPropertyDescriptors(teil.prototype))) {
    if (name == "constructor") {
      continue;
    }
    if (Object.hasOwn(CardEnhancer.prototype, name)) {
      throw new Error(`CardEnhancer.${name} doppelt (${teil.name})`);
    }
    Object.defineProperty(CardEnhancer.prototype, name, desc);
  }
}

// ---------------------------------------------------------------------------
// WebExtension-Experiment
// ---------------------------------------------------------------------------

// Einstellungen der Optionsseite: Schlüssel → Pref (Typ), nur diese sind erlaubt
// (Vorschauzeilen: Menü Ansicht, Geburtstage: Häkchen in der Kalenderliste)
const SETTINGS = {
  unreadTint: [UNREAD_TINT_PREF, "bool", false],
  sidebarGlow: [GLOW_PREF, "bool", true],
  earlyTheme: [EARLY_THEME_PREF, "bool", false],
  composeFormatBar: [COMPOSE_FORMAT_PREF, "bool", false],
  fullConversation: [CONVERSATION_PREF, "bool", true],
  conversationNewestFirst: [CONVERSATION_NEWEST_PREF, "bool", true],
  calendarEmoji: [EMOJI_PREF, "bool", true],
  emojiCustom: [EMOJI_CUSTOM_PREF, "string", ""],
  contactPhotos: [CONTACT_PHOTOS_PREF, "bool", true],
  plainTextSystemFont: [PLAIN_TEXT_PREF, "bool", true],
  calendarOffline: [CALENDAR_OFFLINE_PREF, "bool", false],
  debug: ["extensions.mailcards.debug", "bool", false],
  // Thunderbirds eigene Umfärbung von HTML-Mails im Dunkelmodus (ab Thunderbird 13x);
  // ihr Schalter im Mailkopf ist ausgeblendet, eingestellt wird hier wie in Apple Mail
  darkMessages: ["mail.dark-reader.enabled", "bool", true],
  undoSend: [UNDO_SEND_PREF, "int", 10],
  followUp: [FOLLOWUP_PREF, "bool", true],
  discardTo: [DISCARD_PREF, "string", "archive"],
  weather: [WEATHER_PREF, "bool", false],
  weatherPlace: [WEATHER_PLACE_PREF, "string", ""],
  timezoneSupport: [TIMEZONE_PREF, "bool", false],
  fifthSpace: [FIFTH_PREF, "string", "chat"],
  fifthSpaceAddon: [FIFTH_ADDON_PREF, "string", ""],
  fifthSpaceUrl: [FIFTH_URL_PREF, "string", ""],
};
// Voraussetzungen einzelner Optionen (needs in options/sections.js)
function settingNeeds() {
  return { darkReader: Services.prefs.getPrefType("mail.dark-reader.enabled") != Services.prefs.PREF_INVALID };
}
function readSetting([pref, type, def]) {
  if (type == "bool") return Services.prefs.getBoolPref(pref, def);
  if (type == "int") return Services.prefs.getIntPref(pref, def);
  return Services.prefs.getStringPref(pref, def);
}

// Einträge „halo.spaces“ im Help-Menü, die diese Version angelegt hat (hookHelpMenu)
const ownHelpItems = new WeakSet();
var enhancer = null;
// Fehlerbehebung: Design und eigene Symbole aus/an (about:config) – gelten sofort (rebuildEnhancerSoon)
const REBUILD_PREFS = ["extensions.mailcards.bundledTheme", "extensions.mailcards.appleIcons"];
// Einstellungen, die an vielen Stellen nur beim Aufbau gelesen werden (Fehlerbehebung: Design, eigene Symbole):
// eine Änderung baut die Erweiterung in allen offenen Fenstern ab und neu auf – derselbe Weg wie bei einem Update
// ohne Neustart (stop(), dann ein neuer Start), einmal je Änderung
let rebuildTimer = null;
function rebuildEnhancerSoon() {
  if (rebuildTimer) {
    return;
  }
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    if (!enhancer) {
      return;
    }
    log("rebuild", REBUILD_PREFS.map(pref => Services.prefs.getBoolPref(pref, true)));
    enhancer.stop();
    enhancer = new CardEnhancer({});
    enhancer.start();
  }, 0);
}
var extensionRoot = null; // rootURI der Erweiterung, für resource://mailcards/
var extensionVersion = ""; // hängt an den Stylesheet-Adressen, damit ein Update sofort greift
// Projektseite, einzige Quelle ist homepage_url im Manifest (Weiterempfehlen im Info-Fenster)
var extensionHomepage = "";
var extensionBaseURL = ""; // moz-extension://…/ – für die eingebettete Einstellungsseite

this.mailCards = class extends ExtensionCommon.ExtensionAPI {
  getAPI(context) {
    return {
      mailCards: {
        // Übersetzungstabelle für die Einstellungsseite (Schlüssel = englischer Text)
        async getTranslations() {
          const lang = uiLanguage();
          return { lang, table: TRANSLATIONS[lang] || {} };
        },
        async updateReady(version) {
          UpdateNote.set(version, true);
        },
        async getPendingUpdate() {
          return UpdateNote.pending;
        },
        async installUpdateNow() {
          return UpdateNote.installNow();
        },
        async getSettings() {
          const out = { mac: Services.appinfo.OS == "Darwin", german: Services.locale.appLocaleAsBCP47.startsWith("de"), ...settingNeeds() };
          // gesperrte Vorgaben (Richtlinie): die Seite zeigt sie ausgegraut
          out.locked = {};
          for (const [key, spec] of Object.entries(SETTINGS)) {
            out[key] = readSetting(spec);
            try {
              if (Services.prefs.prefIsLocked(spec[0])) out.locked[key] = true;
            } catch {}
          }
          out.timezoneSupport = timezoneSupport(); // (ohne eigene Wahl gilt Thunderbirds Häkchen)
          out.spacesOrderCustom = SpacesOrder.isCustom();
          out.thanksDue = Thanks.due();
          // fünfter Bereich: Bereiche fremder Erweiterungen zur Auswahl
          out.fifthSpaceAddons = FifthSpace.addonSpaces(Services.wm.getMostRecentWindow("mail:3pane"))
            .map(a => ({ value: a.name, label: a.title }));
          // Wetter: Ort und Zustand für die Zeile unter dem Ortsfeld
          const wst = Weather.status();
          out.weatherStatus = wst.text;
          out.weatherTone = wst.tone;
          out.weatherLink = !!wst.link;
          out.weatherCode = out.weather ? Weather.state().status || "" : "";
          out.weatherRecent = Weather.recent();
          return out;
        },
        // „Danke sagen“ in den Einstellungen: PayPal bzw. Buy Me a Coffee
        // öffnen, Erinnerung erledigt
        async sayThanks(provider) {
          Thanks.open(Services.wm.getMostRecentWindow("mail:3pane"), provider == "paypal" ? "paypal" : "bmc");
        },
        // Wetter: Ortsvorschläge beim Tippen und gewählten Ort übernehmen
        async searchPlaces(text) {
          return Weather.search(Services.wm.getMostRecentWindow("mail:3pane"), text);
        },
        async choosePlace(place) {
          await Weather.choose(place);
        },
        async openLocationSettings() {
          openLocationSettings();
        },
        async setSetting(key, value) {
          // Knopf „Reset“ in der Fehlerbehebung: ursprüngliche Reihenfolge der
          // Bereiche (geändert wird sie per Ziehen in der Leiste)
          if (key == "spacesOrderReset") {
            if (value) {
              Services.prefs.clearUserPref(SPACES_ORDER_PREF);
            }
            return SpacesOrder.isCustom();
          }
          const spec = SETTINGS[key];
          if (!spec) {
            throw new Error(`unknown setting ${key}`);
          }
          const [pref, type, def] = spec;
          // fünfter Bereich: nur bekannte Werte, Adresse nur http(s)
          if (key == "fifthSpace" && !FIFTH_CHOICES.includes(value)) throw new Error("not a choice");
          if (key == "discardTo" && value !== null && !DISCARD_CHOICES.includes(value)) throw new Error("not a choice");
          if (key == "fifthSpaceUrl") {
            const url = FifthSpace.normalizeURL(value);
            if (url === null) throw new Error("not a web address");
            value = url;
          }
          // die Zeitzone ausdrücklich speichern, sonst schaltete Thunderbirds altes Häkchen „Show Time Zones“
          // sie wieder ein (timezoneSupport)
          if ((value === null || value === def) && key != "timezoneSupport") {
            Services.prefs.clearUserPref(pref); // Standard: nichts im Profil speichern
          } else if (type == "bool") {
            Services.prefs.setBoolPref(pref, !!value);
          } else if (type == "int") {
            const n = Math.round(Number(value));
            if (!Number.isFinite(n)) throw new Error("not a number");
            if (key == "undoSend") {
              if (!UNDO_SEND_CHOICES.includes(n)) throw new Error("not a choice");
              Services.prefs.setIntPref(pref, n);
            } else {
              Services.prefs.setIntPref(pref, Math.max(0, Math.min(4, n)));
            }
          } else {
            Services.prefs.setStringPref(pref, String(value).slice(0, 10000));
          }
          if (key == "weather" || key == "weatherPlace") {
            await Weather.refresh(true); // Zeile unter dem Ortsfeld gleich mit Ergebnis
          }
          // Offline-Kopie gleich anlegen, nicht erst beim nächsten Start
          if (key == "calendarOffline" && value) {
            enableCalendarOffline();
          }
          return readSetting(spec);
        },
        async start(options) {
          extensionRoot ||= context.extension.rootURI;
          extensionVersion ||= context.extension.version;
          extensionBaseURL ||= context.extension.baseURL;
          if (enhancer) {
            return;
          }
          log("start", options || {}, Services.appinfo.version);
          enhancer = new CardEnhancer(options || {});
          enhancer.start();
        },
      },
    };
  }

  // Start direkt beim Programmstart („events: startup“ im Manifest) – ohne
  // Umweg über die Hintergrundseite. Thunderbird kann nach Updates eine
  // veraltete Hintergrundseite aus dem Zwischenspeicher laden; dann würde
  // background.js nie laufen. Die Hintergrundseite ist nur noch Reserve.
  onStartup() {
    if (enhancer) {
      return;
    }
    extensionRoot = this.extension.rootURI;
    extensionVersion = this.extension.version;
    extensionHomepage = this.extension.manifest.homepage_url || "";
    extensionBaseURL = this.extension.baseURL;
    log("start (onStartup)", { version: this.extension.version }, Services.appinfo.version);
    enhancer = new CardEnhancer({});
    enhancer.start();
  }

  onShutdown(isAppShutdown) {
    enhancer?.avatars?.cache?.flush();
    if (isAppShutdown) {
      return;
    }
    enhancer?.stop();
    enhancer = null;
  }
};
