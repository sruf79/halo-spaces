/* halo.spaces – Grundlagen (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js an der alten Stelle in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): Protokoll (log), Hilfsfunktionen, Suche
 * wie Apple Mail, Logo-Cache (LogoCache), Fotos aus der Mediathek (MacPhotos),
 * Absenderbilder (AvatarResolver) und Design aus der Erweiterung (EarlyTheme,
 * ThemeSheet) stehen danach dort direkt zur Verfügung. Zur Ladezeit nur Namen
 * nutzen, die vorher schon da sind; Namen aus implementation.js (tr,
 * extensionRoot …) erst zur Laufzeit.
 * Reihe „Code: implementation.js in Module zerlegen“ 6/8.
 */

"use strict";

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

// Kontoarten mit eigenen Postfächern (server.type); Exchange heißt je nach Zugang „ews“ oder „graph“. Eine Liste für
// alle Stellen, die Mailkonten aufzählen („Starred“ je Konto, Suchbereiche, Kontostatus)
const MAIL_KONTOARTEN = ["imap", "pop3", "ews", "graph"];
// Adresse einer angezeigten Mail; Thunderbird zeigt Exchange-Mails unter x-moz-ews: bzw. x-moz-graph:. Dieselben
// Adressen stehen in den @-moz-document-Blöcken der Stilblätter (noscroll.css, mail-rand.css …)
const MAIL_ADRESSE = /^(imap|mailbox|news|nntp|ews|owl|x-moz-ews|x-moz-graph|file):/;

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
/* „On My Mac“ (lokale Ordner) immer unter allen Konten, auch nach dem
   Umsortieren per Ziehen */
#folderTree > li[data-mode="all"] > ul {
  display: flex !important;
  flex-direction: column !important;
}
#folderTree > li[data-mode="all"] > ul > li[data-server-type="none"] {
  order: 1 !important;
}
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

// ---------------------------------------------------------------------------
// Protokoll (mail-cards-debug.log im Profilordner, max. ~200 KB)
// ---------------------------------------------------------------------------

const LOG_PATH = PathUtils.join(PathUtils.profileDir, "mail-cards-debug.log");
let logChain = Promise.resolve();
let logged = 0;
// Beim Entfernen schreibt nichts mehr ins Protokoll (sonst legt ein später laufender Schreibvorgang die Datei wieder an)
let logOff = false;
// Alte Protokolle (aus Versionen, die Adressen mitschrieben) einmal leeren, wenn
// „Detailed log“ aus ist; Merker in den Einstellungen (bei „Detailed log“ an wird
// es nachgeholt, sobald der Schalter aus ist)
// Ausführliche Einträge (z. B. Absenderadressen beim Bild-Auflösen) nur mit
// extensions.mailcards.debug = true – Fehler werden immer protokolliert
function debugLog(...parts) {
  if (Services.prefs.getBoolPref("extensions.mailcards.debug", false)) {
    log(...parts);
  }
}

// Ohne „Detailed log“ darf im Protokoll nichts Privates stehen: keine Mail- und Ordneradressen, keine Pfade (sie nennen
// den Benutzer, oft auch Ordner). Im Zweifel fällt mehr weg; Programmstellen (moz-extension://…, resource://…) bleiben.
const LOG_RULES = [
  // Pfade, auch mit Leerzeichen und als file:///… oder mailbox:///…: bis zum schließenden Zeichen oder „: “; hinter
  // einem Paket (….xpi!/) bleibt die Programmstelle
  [/(?:(?<![a-z0-9+.-])(?!(?:resource|chrome|moz-[a-z]+|https?):)[a-z][a-z0-9+.-]*:\/\/(?=\/)|(?<![\p{L}\p{N}_.%\/\\-]|\.(?:xpi|ja)!))(?:\/[^\/\s"'`<>]+\/|(?<!\p{L})[a-z]:[\\\/]|\\{2,4}[^\\\s"]+\\)(?:(?!["`]|:\s|\s@\s|'(?=[\s:.,;)\]]|$)(?![^"`\n:]*(?:[\/\\]|':))|(?<=\.(?:xpi|ja))!\/)[^\n])*/giu, "<pfad>"],
  // Ordner-, Konto- und Verzeichnisadressen: jedes Schema außer denen für Programmstellen und Webseiten
  [/(?<![a-z0-9+.-])(?!(?:resource|chrome|moz-(?:extension|src|icon)|https?):)[a-z][a-z0-9+.-]*:\/\/[^\s"<>]+/gi, "<ordner>"],
  // Webadressen ohne Anmeldenamen und ohne Angaben hinter „?“ oder „#“
  [/(https?:\/\/)[^\/\s"<>?#]*@/gi, "$1"],
  [/(https?:\/\/[^\s"<>?#]*)[?#][^\s"<>]*/gi, "$1?…"],
  // Mailadressen mit jeder Endung, auch ohne Punkt, als IP-Adresse, mit Namen in Anführungszeichen oder abgeschnitten;
  // „funktion@moz-extension://…“ ist eine Programmstelle
  [/(?:\\?"[^"\n]*"|(?<![^\s"'<>(),;:])[^\s"'<>(),;:][^\s"<>(),;:]*)@(?![a-z][a-z0-9+.-]*:\/\/|(?:jar|about):)(?:\[[^\]\s]*\]|[^\s"'<>(),;:]*)/gi, "<adresse>"],
  [/(?<![^\s"'<>(),;:\/?&=])[^\s"'<>(),;:\/?&=][^\s"<>(),;:\/?&=]*%(?:25)*40[^\s"'<>(),;:\/?&=]*/gi, "<adresse>"],
];

// längere Teile werden vor dem Kürzen gekappt (bei vielen Apostrophen brauchten die Muster sonst Sekunden), und zwar
// an einer Leerstelle: von einer angeschnittenen Adresse bliebe sonst der Anfang lesbar
const LOG_PART_MAX = 4000;
function capPart(t) {
  return t.length > LOG_PART_MAX ? `${t.slice(0, LOG_PART_MAX).replace(/\S*$/, "")}…` : t;
}

// Zeile des Protokolls; ohne ausführliches Protokoll jeder Teil für sich nach LOG_RULES gekürzt
function logLine(parts, detailed) {
  const text = parts
    // Fehler aus anderen Bereichen sind kein „instanceof Error“ – an message erkennen
    .map(p => (p && typeof p == "object" && typeof p.message == "string"
      ? `${p.name || "Error"}: ${p.message}${p.stack ? ` @ ${String(p.stack).split("\n")[0]}` : ""}`
      : typeof p == "string" ? p : JSON.stringify(p)))
    .map(t => (detailed || !t ? t : LOG_RULES.reduce((s, [muster, ersatz]) => s.replace(muster, ersatz), capPart(t))))
    .join(" ");
  return new Date().toISOString() + " " + text + "\n";
}

function log(...parts) {
  if (logOff || ++logged > 2000) {
    return;
  }
  const detailed = Services.prefs.getBoolPref("extensions.mailcards.debug", false);
  const line = logLine(parts, detailed);
  let altlastLeeren = false;
  if (!detailed && !Services.prefs.getBoolPref("extensions.mailcards.logBereinigt", false)) {
    Services.prefs.setBoolPref("extensions.mailcards.logBereinigt", true);
    altlastLeeren = true;
  }
  logChain = logChain
    .then(async () => {
      if (altlastLeeren) {
        try {
          await IOUtils.remove(LOG_PATH);
        } catch {} // gewollt: Protokoll fehlt schon
      }
      try {
        const info = await IOUtils.stat(LOG_PATH);
        if (info.size > 200 * 1024) {
          await IOUtils.remove(LOG_PATH);
        }
      } catch {} // gewollt: Protokoll fehlt noch, wird neu angelegt
      await IOUtils.writeUTF8(LOG_PATH, line, { mode: "appendOrCreate" });
    })
    .catch(() => {}); // gewollt: Protokoll nicht schreibbar, darüber lässt sich nichts melden
}

// Platz des früheren Nachrichtenfensters (nsIMsgWindow) in Thunderbirds Aufrufen: Ab Thunderbird 162 steht dort
// ein Ja/Nein „vom Nutzer ausgelöst“. Für Handlungen des Nutzers: neue Fassung → true (wie Thunderbird selbst,
// z. B. FolderCommands.mjs), alte Fassung → das Nachrichtenfenster, soweit vorhanden
function userAction(msgWindow) {
  return typeof Ci.nsIMsgWindow == "undefined" ? true : msgWindow || null;
}

// ---------------------------------------------------------------------------
// Hilfsfunktionen
// ---------------------------------------------------------------------------

// Umhüllt obj[name] mit make(orig) so, dass das Aufräumen in jeder Reihenfolge
// wieder Thunderbirds Funktion einsetzt: restore() schaltet die eigene Hülle tot
// (sie reicht nur noch an orig durch) und nimmt tote halo-Hüllen obenauf ab, bis
// eine lebende oder fremde Funktion kommt. Liegt eine fremde Hülle obenauf, bleibt
// sie stehen. War die Funktion keine eigene Eigenschaft (Funktion der Klasse, z. B.
// tabmail.openTab), wird die eigene Eigenschaft gelöscht.
function wrapFn(obj, name, make) {
  const own = Object.prototype.hasOwnProperty.call(obj, name);
  const orig = obj[name];
  const inner = make(orig);
  const outer = function (...args) {
    return outer.__mcDead ? orig.apply(this, args) : inner.apply(this, args);
  };
  outer.__mcWrapFn = true;
  outer.__mcOrig = orig;
  outer.__mcOwn = own;
  obj[name] = outer;
  const restore = () => {
    outer.__mcDead = true;
    let top = obj[name], below = null;
    while (top?.__mcWrapFn && top.__mcDead) {
      below = top;
      top = top.__mcOrig;
    }
    if (!below) {
      return; // lebende oder fremde Hülle obenauf: die eigene reicht nur noch durch
    }
    if (!below.__mcOwn) {
      delete obj[name];
      if (obj[name] === top) {
        return;
      }
    }
    obj[name] = top;
  };
  return { outer, restore };
}

function orgDomain(domain) {
  // Thunderbirds Liste der Domain-Endungen (co.uk, com.pl, co.kr …)
  try {
    return Services.eTLD.getBaseDomainFromHost(domain.toLowerCase().replace(/\.$/, ""));
  } catch {} // gewollt: eigene Liste der Domain-Endungen darunter
  const parts = domain.toLowerCase().replace(/\.$/, "").split(".");
  if (parts.length <= 2) {
    return parts.join(".");
  }
  const lastTwo = parts.slice(-2).join(".");
  return SECOND_LEVEL.has(lastTwo)
    ? parts.slice(-3).join(".")
    : lastTwo;
}

// Hauptdomain unter einer Anbieter-Endung (DynDNS, Hosting, Blogdienste: kennung.github.io, kennung.dyndns.org):
// Die Liste der Domain-Endungen führt solche Anbieter wie Länder-Endungen, jede Kennung gilt dort als eigene
// Hauptdomain. Mehrteilige Endungen sind Anbieter, außer der üblichen zweiten Ebene unter einer Länder-Endung (co.uk).
const LAND_ZWEITE_EBENE = new Set([
  "co", "com", "net", "org", "or", "ac", "gv", "gov", "go", "gob", "gouv", "govt", "edu", "ed", "ne", "nom", "ltd",
  "plc", "me", "sch", "mil", "info", "biz", "int", "nic", "gen", "ind", "firm", "nhs", "lg", "gr", "ad", "re", "tm",
  "pro", "asso", "web", "art", "k12", "school", "police",
]);
function anbieterName(org) {
  const labels = String(org || "").toLowerCase().replace(/\.$/, "").split(".").filter(Boolean);
  if (labels.length < 3) {
    return false;
  }
  const endung = labels.slice(1);
  return !(endung.length == 2 && endung[1].length == 2 && LAND_ZWEITE_EBENE.has(endung[0]));
}

// Merkliste der Vorschau-Anfragen (mailkarten.js requestPreview): ein Eintrag steht nur, solange die Anfrage läuft.
// Endet sie mit Text, verschwindet er; endet sie ohne Text, bleibt er für die Wartezeit (retryMs) stehen und gibt
// die Mail danach wieder frei. Obergrenze: ältester Eintrag zuerst weg.
class RequestMemo {
  constructor(max = 5000, retryMs = 10 * 60 * 1000) {
    this.max = max;
    this.retryMs = retryMs;
    this.map = new Map();
  }

  get size() {
    return this.map.size;
  }

  has(id, now = Date.now()) {
    const e = this.map.get(id);
    if (!e) {
      return false;
    }
    if (e.failedAt && now - e.failedAt >= this.retryMs) {
      this.map.delete(id);
      return false;
    }
    return true;
  }

  add(id) {
    this.map.delete(id);
    this.map.set(id, {});
    while (this.map.size > this.max) {
      this.map.delete(this.map.keys().next().value);
    }
  }

  done(id, gotText, now = Date.now()) {
    if (!this.map.has(id)) {
      return;
    }
    if (gotText) {
      this.map.delete(id);
    } else {
      this.map.set(id, { failedAt: now });
    }
  }

  // wie bei der früheren Set: Eintrag freigeben, damit die Vorschau neu angefordert werden kann
  delete(id) {
    return this.map.delete(id);
  }
}

// Mehrere Auslöser bis zum nächsten Bild ergeben einen Durchlauf von fn (fitWideMessage: je geladenem Bild
// sonst ein eigener Durchlauf mit zwei Neuberechnungen der ganzen Mail)
function coalesceFrame(raf, fn) {
  let queued = false;
  return () => {
    if (queued) {
      return;
    }
    queued = true;
    raf(() => {
      queued = false;
      fn();
    });
  };
}

// Schlüssel einer Mail in der Merkliste der Vorschau-Anfragen
function previewKey(hdr) {
  return `${hdr.folder?.URI}#${hdr.messageKey}`;
}

// Datum in der Mailliste wie Apple Mail: heute nur die Uhrzeit (14:32), dann
// „Gestern, 14:32“, davor das kurze Datum (17.10.26, 14:32) – kein Wochentag.
// Formatiert wie der Mailkopf: Thunderbirds eigener Formatierer ohne Sprache
// nimmt die Regionaleinstellungen des Systems (auch 12/24 Stunden) – sonst
// stand in der Liste „12:49 AM“ neben „00:49“ im Kopf
// planned: Sendezeit einer geplanten Mail – nur dort heißt der nächste Tag „Morgen, 08:00“
// Die beiden Formatierer werden einmal angelegt und gemerkt (je Karte neu anzulegen kostete beim Scrollen);
// verworfen werden sie bei geänderter Sprache/Region, geänderter Zeitzone und spätestens beim Tageswechsel;
// eine Umstellung von 12/24 Stunden im System meldet Thunderbird nicht: höchstens alle 30 Sekunden prüft ein frischer
// Formatierer, ob die Stundenform noch dieselbe ist (sonst blieb die alte Form bis Mitternacht).
let listDateFormats = null;
const LIST_CYCLE_CHECK_MS = 30000;
function listDateFormatters() {
  const nowMs = Date.now();
  if (listDateFormats && nowMs - listDateFormats.checked >= LIST_CYCLE_CHECK_MS) {
    const cycle = new Services.intl.DateTimeFormat(undefined, { timeStyle: "short" }).resolvedOptions?.().hourCycle;
    if (cycle !== listDateFormats.cycle) {
      listDateFormats = null;
    } else {
      listDateFormats.checked = nowMs;
    }
  }
  const loc = Services.locale;
  const key = [String(loc?.appLocaleAsBCP47 ?? ""), String(loc?.regionalPrefsLocales?.join?.(",") ?? ""), new Date().getTimezoneOffset(), new Date().toDateString()].join("|");
  if (listDateFormats?.key != key) {
    const make = opts => new Services.intl.DateTimeFormat(undefined, opts);
    const time = make({ timeStyle: "short" });
    listDateFormats = { key, time, date: make({ dateStyle: "short" }), cycle: time.resolvedOptions?.().hourCycle, checked: nowMs };
  }
  return listDateFormats;
}

function appleListDate(ms, now = new Date(), planned = false) {
  const formats = listDateFormatters();
  const d = new Date(ms);
  const startOfDay = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
  // heute nur „14:32“, „Gestern, 14:32“, sonst „17.10.26, 14:32“ – Datum in der
  // Zukunft (falsche Uhr beim Absender, Spam „oben halten“) zeigt das Datum
  const time = formats.time.format(d);
  if (days == 0) {
    return time;
  }
  if (days == 1) {
    return tr("Yesterday, {time}", { time });
  }
  if (days == -1 && planned) {
    return tr("Tomorrow, {time}", { time });
  }
  // „kurz“ ist das Datum im Muster des Systems (17.10.26); Datum und Uhrzeit
  // getrennt formatiert und mit Komma verbunden – zusammen setzt Englisch
  // „at“ dazwischen („17.10.26 at 14:32“)
  return `${formats.date.format(d)}, ${time}`;
}

// Datum im Lesefenster, Kopf rechts, wie Apple Mail ausgeschrieben („28. December 2026 at 09:50“; Monatsname in der
// Sprache der Oberfläche, Reihenfolge nach dem System, „at“ kommt von der gemeinsamen Formatierung). Heute und ohne
// gültiges Datum null: dann bleibt Thunderbirds Text (heute nur die Uhrzeit). Ohne Wochentag wie Apple Mail: Windows
// nimmt für „long“ sein langes Datum mit Wochentag („Saturday, October 17, 2026, 9:41 AM“), das schob im schmalen
// Kopf den Absendernamen auf null Breite
function headerDateText(d, now = new Date(), make = opts => new Services.intl.DateTimeFormat(undefined, opts)) {
  if (isNaN(d) || d.toDateString() == now.toDateString()) {
    return null;
  }
  const parts = make({ dateStyle: "long", timeStyle: "short" }).formatToParts(d);
  const i = parts.findIndex(p => p.type == "weekday");
  if (i < 0) {
    return parts.map(p => p.value).join("");
  }
  // vorn mit dem Trenner danach („Saturday, “), sonst nur das Wort (Japanisch „28日月曜日 9:50“)
  parts.splice(i, i == 0 && parts[1]?.type == "literal" ? 2 : 1);
  return parts.map(p => p.value).join("").replace(/\s{2,}/g, " ").trim();
}

// Absender ohne eigenen Namen (nur die Adresse, oft auch als Name
// wiederholt): wie Apple Mail der Firmenname aus der Domain
// („rueckgabe@amazon.de“ → „Amazon“). Bei Freemail-Adressen bleibt die Adresse.
// Ebenso, wenn der Name die Adresse einer anderen Firma nennt („Bank service@bank.example“ von einer fremden Adresse):
// so tarnen sich betrügerische Mails, und die wahre Adresse stünde nur im Tooltip
function senderLabel(name, email) {
  name = (name || "").trim();
  const real = orgDomain((email || "").split("@")[1] || "");
  const foreign = real && (name.match(/[^\s@<>()"'„“”«»,;:]+@[^\s@<>()"'„“”«»,;:]+\.[^\s@<>()"'„“”«»,;:]+/g) || [])
    .map(a => a.toLowerCase().replace(/\.+$/, ""))
    // bei Freemail gehört jede Adresse jemand anderem
    .some(a => (FREEMAIL.has(real) ? a != email.toLowerCase() : orgDomain(a.split("@")[1]) != real));
  if (name && !foreign && !/^[^\s@]+@[^\s@]+$/.test(name)) {
    return name;
  }
  email ||= name.toLowerCase();
  const domain = email.split("@")[1] || "";
  const org = domain ? orgDomain(domain) : "";
  if (!org || FREEMAIL.has(org)) {
    return email;
  }
  const label = org.split(".")[0];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Wer in der Karte steht: der Absender – in Gesendet, Entwürfen, Vorlagen und
// Postausgang wie bei Thunderbird die Empfänger (ohne Empfänger der Absender)
function personsFor(hdr, outgoing = false) {
  const parse = header => {
    try {
      return MailServices.headerParser.parseDecodedHeader(header || "")
        .filter(p => p?.email || p?.name)
        .map(p => ({ name: p.name || "", email: (p.email || "").toLowerCase() }));
    } catch {
      return [];
    }
  };
  const list = outgoing ? parse(hdr.mime2DecodedRecipients || hdr.recipients) : [];
  return list.length ? list : parse(hdr.mime2DecodedAuthor || hdr.author);
}

function initialsFor(name, email) {
  let source = (name || "").replace(/["'<>()[\]]/g, "").trim();
  if (!source || source.includes("@")) {
    source = (email || "").split("@")[0].replace(/[._\-+0-9]+/g, " ").trim();
  }
  const words = source.split(/\s+/).filter(w => /\p{L}/u.test(w));
  if (!words.length) {
    return "?";
  }
  const first = [...words[0]][0] || "";
  const second = words.length > 1 ? [...words[words.length - 1]][0] : "";
  return (first + second).toUpperCase();
}

// Vorschautext wie in Apple Mail: Fließtext ohne Zitate, Links und
// unsichtbare Füllzeichen (Newsletter verstecken damit ihren „Preheader“).
// Manche Absender (z. B. Amazon) schicken im Text-Teil in Wahrheit HTML –
// dann stünde Code in der Vorschau. Tags, Stile und Skripte entfernen.
// Benannte Zeichen (&zwnj;, &hellip; …) stehen oft auch in reinen Text-Teilen.
const ENTITIES = {
  nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", shy: "",
  zwnj: "", zwj: "", lrm: "", rlm: "", ensp: " ", emsp: " ", thinsp: " ",
  hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", sbquo: "‚",
  ldquo: "“", rdquo: "”", bdquo: "„", laquo: "«", raquo: "»", bull: "•",
  middot: "·", copy: "©", reg: "®", trade: "™", euro: "€", deg: "°",
  auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß",
};

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
    if (e[0] == "#") {
      const n = e[1].toLowerCase() == "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
    }
    return ENTITIES[e] ?? ENTITIES[e.toLowerCase()] ?? all;
  });
}

function stripHtml(text) {
  if (!/<(?:!doctype|html|head|body|div|table|p|span|br|style|meta|td)\b/i.test(text)) {
    return decodeEntities(text);
  }
  return decodeEntities(text
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(style|script|head)\b[\s\S]*$/i, " ") // angeschnitten (Vorschau gekürzt)
    .replace(/<!--[\s\S]*?(-->|$)/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/<[^>]*$/, " ")); // angeschnittenes Tag am Ende
}

// Liegt die Mail noch im Ordner? Nach Löschen/Verschieben kennt der Ordner
// ihren Schlüssel nicht mehr – Vorschau-Abruf dann auslassen statt Fehler
function msgStillInFolder(hdr) {
  try {
    const db = hdr?.folder?.msgDatabase;
    return !!db && db.containsKey(hdr.messageKey);
  } catch {
    return false;
  }
}

// Zeile der Mailliste, die es in der Ansicht nicht mehr gibt: Thunderbird
// füllt Zeilen erst im nächsten Bild (requestAnimationFrame). Wird die
// Ansicht dazwischen kleiner (Suche beim Tippen grenzt ein), zeigt die Zeile
// noch auf eine alte Position – die Ansicht wirft dann
// NS_MSG_INVALID_DBVIEW_INDEX. Solche Zeilen auslassen, die Liste setzt
// ihre Positionen gleich neu und füllt sie dann.
function rowGone(row) {
  try {
    const index = row?._index;
    const count = row?.view?.rowCount;
    return !Number.isInteger(index) || !Number.isInteger(count) || index < 0 || index >= count;
  } catch {
    return true;
  }
}

// Trennlinien aus Newslettern (Striche, Unicode-Linien, Rahmenzeichen) und Leerraum:
// führend ganz, sonst nur Folgen ab drei Zeichen (ein einzelner Strich im Satz bleibt)
const PREVIEW_RULE = "\\-_=*~\\u00b7\\u2010-\\u2015\\u2212\\u2022\\u2500-\\u257f\\u2580-\\u259f";
const PREVIEW_LEAD_RE = new RegExp(`^[\\s${PREVIEW_RULE}]+`);
const PREVIEW_RUN_RE = new RegExp(`[${PREVIEW_RULE}]{3,}`, "g");

// Markdown im Textteil (z. B. Ticket-Mails): Bilder ganz weg, Links auf ihren Text, ** und __ um Wörter weg.
// Ein einzelner Stern und gewöhnliche Klammern bleiben. Adresse ohne Leerraum, sonst ist es kein Link.
const PREVIEW_TARGET = "\\((?:[^\\s()]|\\([^\\s()]*\\))*(?:\\s+\"[^\"]*\")?\\)";
const PREVIEW_IMAGE_RE = new RegExp(`!\\[[^\\[\\]]*\\]${PREVIEW_TARGET}`, "g");
const PREVIEW_LINK_RE = new RegExp(`\\[([^\\[\\]]*)\\]${PREVIEW_TARGET}`, "g");
const PREVIEW_STRONG_RE = /(?<![\p{L}\p{N}_*])(\*\*|__)(?![\s*_])((?:(?!\1).)+?)(?<![\s*_])\1(?![\p{L}\p{N}_*])/gu;

// Reste, wenn die Adresse schon fehlt (früher gespeicherte oder gekürzte Vorschau): „[ ![Name]( ](“
function stripMarkdownRest(text) {
  return text
    .replace(/!\[[^\[\]]*\](?:\((?=\s|$)\s*\)?)/g, " ")
    .replace(/!\[[^\[\]]*$/, "")
    .replace(/\[([^\[\]]*)\]\((?=\s|$)(?:\s*\))?/g, "$1")
    .replace(/(?<=^|\s)(?:\[\s*\]|\(\s*\)|\]\(|\[(?=\s*$))(?=\s|$)/g, "");
}

// subject: beginnt die Vorschau mit dem Betreff (Seitentitel eines HTML-Newsletters), fällt dieser Anfang weg
function cleanPreview(text, subject = "") {
  const clean = stripHtml(text || "")
    .replace(/[\u034f\u00ad\u200b-\u200f\u2060\ufeff]/g, "")
    .split(/\r?\n/)
    .filter(line => !/^\s*>/.test(line))
    .join(" ")
    .replace(PREVIEW_IMAGE_RE, " ")
    .replace(PREVIEW_LINK_RE, "$1")
    .replace(PREVIEW_STRONG_RE, "$2")
    .replace(/<https?:[^>]*>/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\[(?:image|cid):[^\]]*\]/gi, "");
  return stripPreviewSubject(stripMarkdownRest(clean)
    .replace(PREVIEW_RUN_RE, " ")
    .replace(/\s+/g, " ")
    .replace(PREVIEW_LEAD_RE, "")
    .trim(), subject)
    .slice(0, 300);
}

// Betreff am Anfang samt folgendem Leerraum und Trennzeichen entfernen (ohne „Re:“/„Fwd:“, Groß/Klein und
// Leerraum egal); weiter hinten bleibt er stehen
const PREVIEW_PREFIX = "(?:(?:re|aw|fwd?|wg)\\s*:\\s*)*";
function stripPreviewSubject(text, subject) {
  const words = subject ? cleanPreview(subject).replace(new RegExp(`^${PREVIEW_PREFIX}`, "i"), "").split(" ").filter(Boolean) : [];
  if (!words.length) {
    return text;
  }
  const pattern = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*");
  // nicht mitten im Wort abschneiden (Betreff „Test“, Text „Testlauf …“)
  const end = /[\p{L}\p{N}]$/u.test(words.at(-1)) ? "(?![\\p{L}\\p{N}])" : "";
  const found = new RegExp(`^${PREVIEW_PREFIX}${pattern}${end}`, "iu").exec(text);
  return found ? text.slice(found[0].length).replace(/^[\s\-\u2010-\u2015|:;,.\u00b7\u2022\/>»]+/, "") : text;
}

// ---------------------------------------------------------------------------
// Suche wie Apple Mail: das Suchfeld oben durchsucht in der Mail alle
// Postfächer (außer Papierkorb und Spam) über einen versteckten Suchordner;
// Treffer stehen in der Kartenliste, gelb markiert, oben mit Anzahl.
// ---------------------------------------------------------------------------
const SEARCH_FOLDER_NAME = "halo.spaces search";
// Suchordner für „Markiert“ unter den Favoriten (versteckt unter „Lokale Ordner“)
const STARRED_FOLDER_NAME = "halo.spaces starred";
// versteckter Suchordner für „Send Later“ (mit SendLater geplante Mails aller Konten)
const SCHEDULED_FOLDER_NAME = "halo.spaces send later";
// Thunderbirds Index (Gloda): so lange wird vor der Suche auf seine Treffer
// gewartet (sonst ohne ihn), höchstens so viele Treffer (neueste zuerst);
// kürzere Begriffe fragen ihn nicht (riesige Präfix-Abfragen, die sich beim
// Tippen im Gloda-Thread stauen und nicht abbrechen lassen)
const GLODA_WAIT_MS = 400;
const GLODA_LIMIT = 3000;
const GLODA_MIN_CHARS = 3;

// Datum im Suchbegriff („12.10“, „12.10.“, „12.10.26“, „12.10.2026“) – ohne
// Jahr das letzte vergangene Vorkommen
function searchDate(text, now = new Date()) {
  const m = /^\s*(\d{1,2})\.(\d{1,2})\.?(\d{2}|\d{4})?\s*$/.exec(text || "");
  if (!m) {
    return null;
  }
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (m[3]) {
    const year = m[3].length == 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const date = new Date(year, month - 1, day);
    return date.getMonth() == month - 1 && date.getDate() == day ? date : null;
  }
  // ohne Jahr: letztes vergangenes Vorkommen, auch für den 29.2. (8 Jahre
  // reichen auch über Jahrhundertjahre ohne Schalttag; „31.4“ gibt es nie)
  for (let year = now.getFullYear(), i = 0; i < 8; i++, year--) {
    const date = new Date(year, month - 1, day);
    if (date.getMonth() == month - 1 && date.getDate() == day && date <= now) {
      return date;
    }
  }
  return null;
}

// Fundstellen von needle (schon klein geschrieben) in text als [Anfang, Ende]
// im Originaltext. Wird ein Zeichen klein geschrieben länger („İ“ → „i̇“),
// stimmen die Positionen der Kleinschreibung nicht mehr mit dem Original
// überein; dann je Zeichen klein schreiben und zurückrechnen.
function hitRanges(text, needle) {
  const ranges = [];
  if (!needle) {
    return ranges;
  }
  let lower = text.toLowerCase();
  let start = null;
  let end = null;
  if (lower.length != text.length) {
    lower = "";
    start = [];
    end = [];
    let pos = 0;
    for (const ch of text) {
      const low = ch.toLowerCase();
      for (let i = 0; i < low.length; i++) {
        start.push(pos);
        end.push(pos + ch.length);
      }
      lower += low;
      pos += ch.length;
    }
  }
  let at = lower.indexOf(needle);
  while (at >= 0) {
    const last = at + needle.length;
    ranges.push(start ? [start[at], end[last - 1]] : [at, last]);
    at = lower.indexOf(needle, last);
  }
  return ranges;
}

// Zu markierende Stellen in text, jede Wort für Wort (Leerraum bleibt frei,
// wie in Apple Mail): die Fundstellen von needle (klein
// geschrieben) und dazu jeder Name aus wholes ganz, Wort für Wort (die
// Lücken bleiben frei). So wird wie in Apple Mail der angezeigte Name
// markiert, wenn der Suchbegriff nur auf die nicht sichtbare Adresse passt.
// Sortiert, Überlappungen zusammengelegt
function markRanges(text, needle, wholes = []) {
  const ranges = [];
  // jede Fundstelle Wort für Wort: Leerraum innerhalb bleibt ungefärbt
  const words = ([at, to]) => {
    for (const word of text.slice(at, to).matchAll(/\S+/g)) {
      ranges.push([at + word.index, at + word.index + word[0].length]);
    }
  };
  hitRanges(text, needle).forEach(words);
  for (const whole of wholes) {
    const name = (whole || "").trim().toLowerCase();
    (name ? hitRanges(text, name) : []).forEach(words);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) {
      last[1] = Math.max(last[1], range[1]);
    } else {
      merged.push([...range]);
    }
  }
  return merged;
}

// Suchbegriff in einem Element gelb hinterlegen (nur Text, per DOM); Namen
// in wholes ganz (siehe markRanges)
function markHits(el, term, wholes = []) {
  if (!el) {
    return;
  }
  for (const old of el.querySelectorAll("mark.mc-hit")) {
    old.replaceWith(old.textContent);
  }
  el.normalize();
  const needle = (term || "").trim().toLowerCase();
  if (needle.length < 2) {
    return;
  }
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes = [];
  while (walker.nextNode()) {
    nodes.push(walker.currentNode);
  }
  for (const node of nodes) {
    const text = node.nodeValue;
    const ranges = markRanges(text, needle, wholes);
    if (!ranges.length) {
      continue;
    }
    const frag = doc.createDocumentFragment();
    let from = 0;
    for (const [at, to] of ranges) {
      frag.append(text.slice(from, at));
      const mark = doc.createElementNS("http://www.w3.org/1999/xhtml", "mark");
      mark.className = "mc-hit";
      mark.textContent = text.slice(at, to);
      frag.append(mark);
      from = to;
    }
    frag.append(text.slice(from));
    node.replaceWith(frag);
  }
}

function bytesToBase64(win, bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return win.btoa(binary);
}

// Einen Kopfeintrag der Nachricht lesen, den Thunderbird nicht in der
// Datenbank hält (z. B. List-Unsubscribe-Post); "" wenn nicht vorhanden
function readHeader(hdr, name) {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(""), 5000);
    try {
      MsgHdrToMimeMessage(hdr, null, (msgHdr, mime) => {
        clearTimeout(timer);
        resolve(String(mime?.headers?.[name.toLowerCase()]?.[0] || ""));
      }, true, { partsOnDemand: true, examineEncryptedParts: false });
    } catch {
      clearTimeout(timer);
      resolve("");
    }
  });
}

// Nur öffentliche https-Adressen – Absender bestimmen die Adresse (BIMI,
// Kontaktfotos), damit darf kein Zugriff auf lokale Geräte oder Firmennetze
// ausgelöst werden
// eigenesNetz: nur für Adressen aus dem eigenen Adressbuch (Foto-Verweise): der
// Port ist dann frei; Absender-Adressen bleiben auf 443 beschränkt
function isPublicHttps(url, eigenesNetz = false) {
  try {
    // nsIURI statt URL: URL gibt es im Experiment-Kontext nicht (new URL
    // warf, damit galt jede Adresse als gesperrt und es kamen keine Logos)
    const u = Services.io.newURI(url);
    if (u.scheme != "https") {
      return false;
    }
    // nur der Standardport (-1 = keiner angegeben)
    if (!eigenesNetz && u.port != -1 && u.port != 443) {
      return false;
    }
    // Punkt am Ende („nas.local.“) ist derselbe Name; home.arpa: Heimnetz (RFC 8375)
    const host = u.host.toLowerCase().replace(/\.+$/, "");
    return !(host == "localhost" || host == "home.arpa" || host.endsWith(".home.arpa") ||
      host.endsWith(".local") || host.endsWith(".localhost") ||
      /\.(invalid|example|test|onion)$/.test(host) || host.endsWith(".example.com") ||
      host.endsWith(".internal") || host.endsWith(".lan") || host.endsWith(".home") ||
      /^[\d.]+$/.test(host) || host.includes(":") || !host.includes("."));
  } catch {
    return false;
  }
}

// Private, lokale oder reservierte Adresse (Text einer IPv4- oder IPv6-Adresse)?
// Unlesbares gilt als privat. IPv4 in IPv6 (::ffff:a.b.c.d) zählt wie die IPv4-Adresse.
function isPrivateAddress(text) {
  let a = String(text || "").trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const mapped = a.match(/^(?:0*:){2,5}ffff:(.+)$/) || a.match(/^::ffff:(.+)$/);
  if (mapped) {
    a = mapped[1];
    const hex = a.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hex) {
      const hi = parseInt(hex[1], 16), lo = parseInt(hex[2], 16);
      a = `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
    }
  }
  const v4 = a.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [x, y] = [Number(v4[1]), Number(v4[2])];
    if (v4.slice(1).some(n => Number(n) > 255)) {
      return true;
    }
    return x == 10 || x == 127 || x == 0 || (x == 172 && y >= 16 && y <= 31) || (x == 192 && y == 168) ||
      (x == 169 && y == 254) || (x == 100 && y >= 64 && y <= 127);
  }
  if (a.includes(":") && /^[0-9a-f:]+$/.test(a)) {
    return a == "::1" || a == "::" || /^f[cd][0-9a-f]{2}:/.test(a) || /^fe[89ab][0-9a-f]:/.test(a);
  }
  return true;
}

// Was tun, wenn die Gegenstelle eine private Adresse hat? "ok" (keine Prüfung:
// leer, eigenes Netz), "abbruch" oder "ergebnis" (nurErgebnis: der Server hat die
// Anfrage schon erhalten, die Antwort wird als Ergebnis gewertet, ihr Inhalt nie gelesen)
function gegenstelleUrteil(remote, { eigenesNetz = false, nurErgebnis = false } = {}) {
  if (eigenesNetz || !remote || !isPrivateAddress(remote)) {
    return "ok";
  }
  return nurErgebnis ? "ergebnis" : "abbruch";
}

// Adressen des Namens vor dem Verbinden ansehen: ist eine davon privat, geht gar keine Anfrage hinaus. Mit Proxy
// (oder wenn er sich nicht ermitteln lässt) keine eigene DNS-Frage: den Namen löst dann der Proxy auf. Die Prüfung in
// onStartRequest bleibt für den Fall, dass der Name beim Verbinden eine andere Adresse liefert.
async function gegenstelleVorab(uri) {
  const direkt = await new Promise(resolve => {
    try {
      Cc["@mozilla.org/network/protocol-proxy-service;1"].getService(Ci.nsIProtocolProxyService).asyncResolve(uri, 0, {
        QueryInterface: ChromeUtils.generateQI(["nsIProtocolProxyCallback"]),
        onProxyAvailable(request, asked, info, status) {
          resolve(Components.isSuccessCode(status) && (!info || info.type == "direct"));
        },
      });
    } catch {
      resolve(false);
    }
  });
  if (!direkt) {
    return;
  }
  const adressen = await new Promise((resolve, reject) => {
    Services.dns.asyncResolve(uri.asciiHost, Ci.nsIDNSService.RESOLVE_TYPE_DEFAULT, 0, null, {
      QueryInterface: ChromeUtils.generateQI(["nsIDNSListener"]),
      onLookupComplete(request, record, status) {
        if (!Components.isSuccessCode(status)) {
          reject(new Error(`network error 0x${(status >>> 0).toString(16)}`));
          return;
        }
        try {
          const liste = [];
          record.QueryInterface(Ci.nsIDNSAddrRecord);
          while (record.hasMore()) {
            liste.push(record.getNextAddrAsString());
          }
          resolve(liste);
        } catch (e) {
          reject(e);
        }
      },
    }, Services.tm.mainThread, {});
  });
  if (adressen.some(isPrivateAddress)) {
    throw new Error("blocked address");
  }
}

// Zeitüberschreitungen zählen: dann kein „kein Logo“ merken (nur langsames Netz)
let fetchTimeouts = 0;

// Kontaktbilder eingeschaltet? Vor jeder einzelnen Anfrage gefragt, nicht nur am Anfang der Suche. Abgebrochene
// Suchen zählen wie Zeitüberschreitungen: kein „kein Logo“ merken
let photoStops = 0;
function photosAllowed() {
  if (Services.prefs.getBoolPref(CONTACT_PHOTOS_PREF, true)) {
    return true;
  }
  photoStops++;
  return false;
}

// Abruf für Absenderbilder und Kontaktfotos: nur, solange die Kontaktbilder eingeschaltet sind
async function fetchPhoto(win, url, options = {}) {
  if (!photosAllowed()) {
    throw new Error("contact photos off");
  }
  return fetchWithTimeout(win, url, { ...options, allowed: photosAllowed });
}

// Abruf über einen eigenen Kanal statt fetch: fetch folgt Umleitungen, bevor
// sich ihr Ziel prüfen lässt – der Absender könnte so auf Geräte im lokalen
// Netz umleiten. Hier wird jedes Umleitungsziel vor dem Verbinden geprüft.
// Zeitlimit und Größengrenze (max Bytes) gelten für die ganze Antwort, danach
// wird abgebrochen; mit truncate liefert eine längere Antwort nur ihren Anfang.
// Vor dem Verbinden (auch nach jeder Umleitung) werden die Adressen des Namens geprüft und allowed() gefragt; false
// heißt: nichts senden.
// Ergebnis wie bei fetch: ok, status, url, headers.get(), text(), arrayBuffer()
function fetchWithTimeout(win, url, { method = "GET", headers = {}, body = null, max = 2 * 1024 * 1024, truncate = false, followRedirects = true, eigenesNetz = false, nurErgebnis = false, allowed = () => true } = {}) {
  return new Promise((resolve, reject) => {
    if (!isPublicHttps(url, eigenesNetz)) {
      reject(new Error("blocked url"));
      return;
    }
    const channel = NetUtil.newChannel({ uri: url, loadUsingSystemPrincipal: true })
      .QueryInterface(Ci.nsIHttpChannel);
    // ohne Cookies und Anmeldedaten (wie credentials: "omit")
    channel.loadFlags |= Ci.nsIRequest.LOAD_ANONYMOUS;
    if (body != null) {
      const stream = Cc["@mozilla.org/io/string-input-stream;1"].createInstance(Ci.nsIStringInputStream);
      // setUTF8Data statt setByteStringData: das gibt es in Thunderbird 128 ESR
      // noch nicht, dort scheiterte sonst jeder POST (Ein-Klick-Abmeldung); der
      // Body ist reines ASCII („List-Unsubscribe=One-Click“)
      stream.setUTF8Data(body);
      channel.QueryInterface(Ci.nsIUploadChannel2).explicitSetUploadStream(stream, null, -1, method, false);
    } else {
      channel.requestMethod = method;
    }
    for (const [name, value] of Object.entries(headers)) {
      channel.setRequestHeader(name, value, false);
    }
    let current = channel;
    let settled = false;
    const parts = [];
    let size = 0;
    // redirected: Antwort 3xx, der nicht gefolgt wurde – gilt als Erfolg
    const finish = (request, redirected = false) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      const bytes = new Uint8Array(size);
      let at = 0;
      for (const part of parts) {
        bytes.set(part, at);
        at += part.length;
      }
      try {
        const http = request.QueryInterface(Ci.nsIHttpChannel);
        resolve({
          ok: http.requestSucceeded || (redirected && http.responseStatus >= 300 && http.responseStatus < 400),
          status: http.responseStatus,
          url: http.URI.spec,
          headers: {
            get(name) {
              try {
                return http.getResponseHeader(name);
              } catch {
                return null;
              }
            },
          },
          arrayBuffer: async () => bytes.buffer,
          text: async () => new win.TextDecoder().decode(bytes),
        });
      } catch (e) {
        reject(e);
      }
    };
    const fail = error => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
      try {
        current.cancel(Cr.NS_BINDING_ABORTED);
      } catch {} // gewollt: Anfrage schon beendet
    };
    const timer = setTimeout(() => {
      fetchTimeouts++;
      fail(new Error("timeout"));
    }, FETCH_TIMEOUT);
    // eigenes Netz erlaubt oder Ein-Klick-Abmeldung (Verteiler im eigenen Netz): keine Adressprüfung
    const beforeSend = async uri => {
      if (!eigenesNetz && !nurErgebnis) {
        await gegenstelleVorab(uri);
      }
      if (!settled && !allowed()) {
        throw new Error("no longer allowed");
      }
    };
    channel.notificationCallbacks = {
      QueryInterface: ChromeUtils.generateQI(["nsIInterfaceRequestor", "nsIChannelEventSink"]),
      getInterface(iid) {
        return this.QueryInterface(iid);
      },
      asyncOnChannelRedirect(oldChannel, newChannel, flags, callback) {
        // ohne Weiterleiten (Ein-Klick-Abmeldung): der Server hat die Anfrage
        // schon erhalten – die 3xx-Antwort ist das Ergebnis, die Bestätigungsseite
        // (oft http oder intern) wird nicht mehr geladen
        if (!followRedirects) {
          callback.onRedirectVerifyCallback(Cr.NS_ERROR_ABORT);
          finish(oldChannel, true);
          fail(new Error("redirect not followed"));
          return;
        }
        // das Ziel muss ebenfalls öffentlich sein – sonst gar nicht erst verbinden
        if (!isPublicHttps(newChannel.URI.spec, eigenesNetz)) {
          callback.onRedirectVerifyCallback(Cr.NS_ERROR_ABORT);
          fail(new Error("blocked redirect"));
          return;
        }
        beforeSend(newChannel.URI).then(() => {
          if (settled) { // Zeitlimit während der Prüfung
            callback.onRedirectVerifyCallback(Cr.NS_ERROR_ABORT);
            return;
          }
          current = newChannel;
          callback.onRedirectVerifyCallback(Cr.NS_OK);
        }, e => {
          callback.onRedirectVerifyCallback(Cr.NS_ERROR_ABORT);
          fail(e);
        });
      },
    };
    const listener = {
      QueryInterface: ChromeUtils.generateQI(["nsIStreamListener", "nsIRequestObserver"]),
      onStartRequest(request) {
        current = request;
        // Gegenstelle ansehen: zeigt der Name auf eine private Adresse, abbrechen
        // (über einen Proxy ist die Gegenstelle der Proxy, dann keine Prüfung)
        let remote = "";
        try {
          if (!request.QueryInterface(Ci.nsIProxiedChannel).proxyInfo) {
            remote = request.QueryInterface(Ci.nsIHttpChannelInternal).remoteAddress;
          }
        } catch {} // gewollt: Kanal ohne diese Angaben, dann keine Prüfung
        const urteil = gegenstelleUrteil(remote, { eigenesNetz, nurErgebnis });
        if (urteil == "abbruch") {
          fail(new Error("blocked address"));
        } else if (urteil == "ergebnis") {
          // Verteiler im eigenen Netz: die Anfrage ist angekommen, nichts lesen
          finish(request);
          try {
            request.cancel(Cr.NS_BINDING_ABORTED);
          } catch {} // gewollt: Anfrage schon beendet
        }
      },
      onDataAvailable(request, stream, offset, count) {
        const input = Cc["@mozilla.org/binaryinputstream;1"].createInstance(Ci.nsIBinaryInputStream);
        input.setInputStream(stream);
        const chunk = new Uint8Array(count);
        input.readArrayBuffer(count, chunk.buffer);
        if (size + count > max) {
          if (!truncate) {
            fail(new Error("too large"));
            return;
          }
          parts.push(chunk.subarray(0, max - size));
          size = max;
          finish(request);
          request.cancel(Cr.NS_BINDING_ABORTED);
          return;
        }
        parts.push(chunk);
        size += count;
      },
      onStopRequest(request, status) {
        if (request != current) {
          return; // alter Kanal nach einer Umleitung
        }
        if (Components.isSuccessCode(status)) {
          finish(request);
        } else {
          fail(new Error(`network error 0x${(status >>> 0).toString(16)}`));
        }
      },
    };
    beforeSend(channel.URI).then(() => {
      if (!settled) {
        channel.asyncOpen(listener);
      }
    }).catch(fail);
  });
}

// Zeitkurve wie CSS cubic-bezier(x1, y1, x2, y2)
// Ordnernamen wie in Apple Mail (Ordnerliste und Titel über der Mailliste)
function appleLabels() {
  const lang = Services.locale.appLocaleAsBCP47;
  // andere Sprachen: Thunderbirds eigene, übersetzte Namen behalten
  if (!lang.startsWith("de") && !lang.startsWith("en")) {
    return { native: true };
  }
  return lang.startsWith("de")
    ? { favourites: "Favoriten", allInboxes: "Alle Eingänge", allSent: "Alle gesendeten", onMyMac: IS_MAC ? "Auf meinem Mac" : "Auf diesem Computer",
        Inbox: "Posteingang", Drafts: "Entwürfe", SentMail: "Gesendet", Junk: "Werbung", Trash: "Papierkorb", Archive: "Archiv", Templates: "Vorlagen" }
    : { favourites: "Favorites", allInboxes: "All Inboxes", allSent: "All Sent", onMyMac: IS_MAC ? "On My Mac" : "On This Computer",
        Inbox: "Inbox", Drafts: "Drafts", SentMail: "Sent", Junk: "Junk", Trash: "Bin", Archive: "Archive", Templates: "Templates" };
}
// Name der lokalen Ordner in der Ordnerliste („On My Mac“, „On This
// Computer“, in anderen Sprachen Thunderbirds eigener)
function localFoldersName() {
  const L = appleLabels();
  if (!L.native) {
    return L.onMyMac;
  }
  // ohne lokale Ordner wirft localFoldersServer (NS_ERROR_UNEXPECTED): dann „Local Folders“, bis es sie gibt
  try {
    return MailServices.accounts.localFoldersServer?.prettyName || "Local Folders";
  } catch {
    return "Local Folders";
  }
}
// Posteingang immer zuerst (order 0), Gmails „Wichtig“ direkt danach (1)
// Breite der Mailliste wie in Apple Mail fest; die Nachricht nimmt den Rest
// (Thunderbird hält sonst die Nachricht fest und lässt die Liste auf großen
// Bildschirmen auf über 2000 px wachsen)
const LIST_WIDTH_PREF = "extensions.mailcards.listWidth";
const LIST_WIDTH_DEFAULT = 460;
const FOLDER_ORDER = { Inbox: 0, Drafts: 2, SentMail: 3, Junk: 4, Trash: 5, Archive: 6, Templates: 7 };
function folderRole(folder) {
  return Object.keys(FOLDER_ORDER).find(k => folder?.getFlag(Ci.nsMsgFolderFlags[k]));
}

// Anzeigename eines Ordners: prettyName, sonst localizedName, sonst name. Frisch angelegte Ordner haben noch keinen
// prettyName (null), ab Thunderbird 162 ist er leer – ohne die Rückfälle stünde „undefined“ in Texten
function folderPlainName(folder) {
  return folder?.prettyName || folder?.localizedName || folder?.name || "";
}

// „Starred“ eines Kontos (Suchordner in der Wurzel eines Kontos außer „On My Mac“) statt „All Starred“
function starredOfAccount(folder) {
  try {
    return !!folder.parent?.isServer && folder.server != MailServices.accounts.localFoldersServer;
  } catch {
    return false;
  }
}

// Titel über der Mailliste wie Apple: „All Inboxes“ bzw. „Inbox – Google“
// Ordnername wie in der Ordnerliste (ohne Konto) – z. B. „Sent“ im Platzhalter der Suche
function appleFolderName(folder) {
  const L = appleLabels();
  const role = folderRole(folder);
  const plain = folderPlainName(folder);
  // „All Starred“ in den Favoriten (lokaler Suchordner), „Starred“ je Konto (in der Wurzel des Kontos, WHXO8)
  if (folder.name == STARRED_FOLDER_NAME && folder.getFlag(Ci.nsMsgFolderFlags.Virtual)) {
    return tr(starredOfAccount(folder) ? "Starred" : "All Starred");
  }
  if (folder.name == SCHEDULED_FOLDER_NAME && folder.getFlag(Ci.nsMsgFolderFlags.Virtual)) {
    return tr("Send Later");
  }
  if (/^mailbox:\/\/[^/]*smart%20mailboxes\//i.test(folder.URI)) {
    if (role == "Inbox" && !L.native) return L.allInboxes;
    if (role == "SentMail" && !L.native) return L.allSent;
    return plain;
  }
  return role && !L.native ? L[role] : plain;
}

function appleFolderTitle(folder) {
  const L = appleLabels();
  const name = appleFolderName(folder);
  if (/^mailbox:\/\/[^/]*smart%20mailboxes\//i.test(folder.URI) || (folder.name == STARRED_FOLDER_NAME && !starredOfAccount(folder)) ||
      folder.name == SCHEDULED_FOLDER_NAME) {
    return name;
  }
  const account = folder.server?.type == "none" && !L.native ? L.onMyMac : folder.server?.prettyName;
  return account ? `${name} – ${account}` : name;
}

function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sampleX = t => ((ax * t + bx) * t + cx) * t;
  const sampleY = t => ((ay * t + by) * t + cy) * t;
  const slopeX = t => (3 * ax * t + 2 * bx) * t + cx;
  return x => {
    if (x <= 0 || x >= 1) {
      return Math.min(1, Math.max(0, x));
    }
    let t = x;
    for (let i = 0; i < 8; i++) {
      const dx = sampleX(t) - x;
      const d = slopeX(t);
      if (Math.abs(dx) < 1e-6 || Math.abs(d) < 1e-6) {
        break;
      }
      t -= dx / d;
    }
    return sampleY(Math.min(1, Math.max(0, t)));
  };
}

// Ziehen an der Trennlinie einer Seitenleiste (links) bzw. der Today-Pane
// (rechts, gespiegelt) – eine Logik für alle Bereiche, wie in Apple Mail:
// unter der Schwelle verschwindet die Leiste sofort, zurückgezogen kommt sie
// im selben Zug wieder (beliebig oft, bis zum Loslassen), alles ohne
// Animation. Aus der ausgeblendeten Lage heraus (Greifzone am Rand) ebenso.
// Die Breite folgt dem Zeiger, wenn pane.setWidth da ist (sonst feste Breite:
// nur ein-/ausblenden).
//   pane.side: "left" | "right"
//   pane.hidden(), pane.setHidden(bool), pane.width()
//   pane.threshold(startHidden, startWidth): Breite, unter der die Leiste aus ist
//   pane.setWidth(px) (optional), pane.done(hidden) (optional, beim Loslassen)
function dragPane(event, pane) {
  if (event.button != 0) {
    return;
  }
  const doc = event.currentTarget.ownerDocument;
  const win = doc.defaultView;
  const root = doc.documentElement;
  const dir = pane.side == "right" ? -1 : 1;
  // Lage auf dem Bildschirm statt im Dokument: blendet das Ziehen die
  // Bereiche-Leiste aus, rutscht ein eingebettetes Dokument (Adressbuch,
  // Einstellungen, Mail) mit – clientX spränge dann unter dem Zeiger
  const posX = e => e.clientX + (win.mozInnerScreenX || 0);
  const startX = posX(event);
  const startHidden = pane.hidden();
  const startWidth = startHidden ? 0 : pane.width();
  const threshold = pane.threshold(startHidden, startWidth);
  let hidden = startHidden;
  // Zeiger an die Seite binden: Bewegungen kommen weiter an, auch wenn die
  // Trennlinie mit der Leiste verschwindet oder der Zeiger die Seite verlässt
  try {
    root.setPointerCapture(event.pointerId);
  } catch {} // gewollt: Zeiger schon losgelassen
  const cursor = root.style.cursor;
  root.style.cursor = "col-resize";
  const onMove = e => {
    if (!(e.buttons & 1)) {
      end();
      return;
    }
    const size = startWidth + dir * (posX(e) - startX);
    const hide = size < threshold;
    if (hide != hidden) {
      hidden = hide;
      pane.setHidden(hide);
    }
    if (!hide) {
      pane.setWidth?.(size);
    }
  };
  const end = () => {
    win.removeEventListener("pointermove", onMove, true);
    win.removeEventListener("pointerup", end, true);
    root.style.cursor = cursor;
    try {
      root.releasePointerCapture(event.pointerId);
    } catch {} // gewollt: Zeiger schon losgelassen
    pane.done?.(hidden);
  };
  win.addEventListener("pointermove", onMove, true);
  win.addEventListener("pointerup", end, true);
}

// Thunderbirds eigenes Ziehen an einer Trennlinie (XUL-Splitter, Pane-Splitter)
// abschalten – dragPane übernimmt es (beide reagieren auf „mousedown“)
function blockNativeSplitter(event) {
  if (event.button == 0) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

// ---------------------------------------------------------------------------
// Logo-Cache (pro Domain, im Profil gespeichert)
// ---------------------------------------------------------------------------

// Fotos aus der macOS-Kontakte-App. iCloud liefert Kontaktfotos nur als Link,
// der eine iCloud-Web-Anmeldung verlangt – die Kontakte-App hat sie aber lokal.
// Ein Hilfsskript (eigener Prozess, nur lesend) legt beim Start und alle 6 Stunden Vorschaubilder
// und eine Zuordnungsliste (E-Mail, Name) im Profilordner „mail-cards-photos“
// ab. An den Kontakten selbst ändert sich nichts.
// Ein Schalter für alle Kontaktbilder (CONTACT_PHOTOS_PREF): aus heißt auch keine Abfrage der Kontakte-App.
// Nur Testprofile setzen diese Einstellung auf false: die erste Abfrage öffnet den Zugriffsdialog von macOS,
// der den Testrechner anhält (keine Option in der Oberfläche)
const CONTACTS_APP_PREF = "extensions.mailcards.contactsAppQuery";
// Updates beim Start suchen und installieren (höchstens alle 6 Stunden)
const AUTO_UPDATE_LAST_PREF = "extensions.mailcards.autoUpdateLast";
// reine Textmails in der Systemschrift (plaintext.css)
const PLAIN_TEXT_PREF = "extensions.mailcards.plainTextSystemFont";
// Verfassen-Fenster in der Systemschrift (compose-font.css, compose-font-text.css): nur, solange in Thunderbirds
// Schrifteinstellungen nichts geändert ist. geaendert = Namen der font.*-Einstellungen mit eigenem Wert; reine
// Textmails stehen ab Werk in der Schreibmaschinenschrift, dort hat auch eine eigene solche Schrift Vorrang
function verfassenSchrift(geaendert) {
  const eigen = muster => geaendert.some(p => muster.test(p));
  const html = !eigen(/^font\.(default(\.|$)|name(-list)?\.(serif|sans-serif)\.)/);
  return { html, text: html && !eigen(/^font\.name(-list)?\.monospace\./) };
}
const MAC_PHOTOS_SCRIPT = `
ObjC.import('Contacts');
ObjC.import('Foundation');
ObjC.import('AppKit');
ObjC.import('ImageIO');
// volles Foto als JPEG, höchstens 320 px, nach EXIF gedreht (das Original kann ein großes TIFF sein);
// bei einem beschädigten Bild wirft die Funktion
function klein(data) {
  const src = $.CGImageSourceCreateWithData(data, $());
  const img = $.CGImageSourceCreateThumbnailAtIndex(src, 0, $({ kCGImageSourceCreateThumbnailFromImageAlways: true,
    kCGImageSourceThumbnailMaxPixelSize: 320, kCGImageSourceCreateThumbnailWithTransform: true }));
  return $.NSBitmapImageRep.alloc.initWithCGImage(img)
    .representationUsingTypeProperties($.NSBitmapImageFileTypeJPEG, $({}));
}
function run(argv) {
  const dir = argv[0];
  const store = $.CNContactStore.alloc.init;
  const keys = $([$.CNContactIdentifierKey, $.CNContactImageDataAvailableKey, $.CNContactThumbnailImageDataKey,
    $.CNContactEmailAddressesKey, $.CNContactGivenNameKey, $.CNContactFamilyNameKey, $.CNContactOrganizationNameKey]);
  const req = $.CNContactFetchRequest.alloc.initWithKeysToFetch(keys);
  const out = [];
  let geaendert = 0;
  store.enumerateContactsWithFetchRequestErrorUsingBlock(req, null, function (c, stop) {
    if (!c.imageDataAvailable) return;
    // Kontakte ohne Vorschaubild (z. B. Google/CardDAV) liefern ein nil-Objekt, das "!data" passiert:
    // jeder Fehler an einem Kontakt überspringt nur diesen, nie die ganze Aufzählung (GitHub #89)
    const file = ObjC.unwrap(c.identifier).replace(/[^A-Za-z0-9]/g, "_") + ".img";
    try {
      let data = c.thumbnailImageData;
      if (data.isNil()) {
        // ohne Vorschaubild das volle Foto – nur für diesen Kontakt geladen, damit nicht alle Originale im Speicher liegen
        const voll = store.unifiedContactWithIdentifierKeysToFetchError(c.identifier, $([$.CNContactImageDataKey]), null);
        if (voll.isNil() || voll.imageData.isNil()) return;
        data = klein(voll.imageData);
      }
      if (data.isNil() || Number(data.length) == 0) return;
      // nur schreiben, wenn sich der Inhalt geändert hat (sonst bleibt die Datei und der Bilder-Speicher unberührt)
      const alt = $.NSData.dataWithContentsOfFile(dir + "/" + file);
      if (alt.isNil() || !alt.isEqualToData(data)) {
        if (!data.writeToFileAtomically(dir + "/" + file, true)) return;
        geaendert = 1;
      }
    } catch (e) {
      return;
    }
    const emails = [];
    for (let i = 0; i < Number(c.emailAddresses.count); i++) {
      emails.push(String(ObjC.unwrap(c.emailAddresses.objectAtIndex(i).value)).toLowerCase());
    }
    out.push({ f: file, e: emails,
      n: (String(ObjC.unwrap(c.givenName) || "") + " " + String(ObjC.unwrap(c.familyName) || "")).trim(),
      o: String(ObjC.unwrap(c.organizationName) || "") });
  });
  const neu = JSON.stringify(out);
  const altIndex = $.NSString.stringWithContentsOfFileEncodingError(dir + "/index.json", $.NSUTF8StringEncoding, null);
  if (altIndex.isNil() || String(ObjC.unwrap(altIndex)) != neu) {
    $(neu).writeToFileAtomicallyEncodingError(dir + "/index.json", true, $.NSUTF8StringEncoding, null);
    geaendert = 1;
  }
  // erste Zahl: Fotos, zweite: 1 = Liste oder ein Foto hat sich geändert
  return out.length + " " + geaendert;
}`;

const MacPhotos = {
  byEmail: new Map(), // E-Mail → Dateipfad
  byName: new Map(), // Name (klein) → Dateipfad
  version: 0,
  running: false,
  listeners: new Set(),

  folder() {
    const f = Services.dirsvc.get("ProfD", Ci.nsIFile);
    f.append("mail-cards-photos");
    return f.path;
  },

  norm(name) {
    return (name || "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
  },

  async load() {
    if (!Services.prefs.getBoolPref(CONTACT_PHOTOS_PREF, true)) {
      return; // Kontaktbilder ausgeschaltet
    }
    try {
      const list = await IOUtils.readJSON(PathUtils.join(this.folder(), "index.json"));
      this.byEmail.clear();
      this.byName.clear();
      for (const entry of list) {
        const path = PathUtils.join(this.folder(), entry.f);
        for (const e of entry.e || []) {
          this.byEmail.set(e, path);
        }
        for (const n of [entry.n, entry.o]) {
          if (n && !this.byName.has(this.norm(n))) {
            this.byName.set(this.norm(n), path);
          }
        }
      }
      this.version++;
      log("mac photos loaded", { photos: list.length, emails: this.byEmail.size });
    } catch {} // Kandidat fürs Protokoll: Bilder aus Fotos nicht ladbar
  },

  // Dateipfad zum Foto eines Kontakts (über E-Mail-Adressen, sonst Name)
  lookup(emails = [], name = "") {
    for (const e of emails) {
      const hit = e && this.byEmail.get(String(e).toLowerCase());
      if (hit) {
        return hit;
      }
    }
    return this.byName.get(this.norm(name)) || null;
  },

  fileURL(path) {
    return PathUtils.toFileURI(path) + "?v=" + this.version;
  },

  // Liest die macOS-Kontakte (dafür fragt macOS einmal nach Zugriff) – nur,
  // solange die Kontaktbilder eingeschaltet sind (extensions.mailcards.contactPhotos)
  async enabled() {
    return Services.prefs.getBoolPref(CONTACT_PHOTOS_PREF, true) && Services.prefs.getBoolPref(CONTACTS_APP_PREF, true);
  },

  // Kontaktbilder ausgeschaltet: sofort keine Fotos aus der Kontakte-App mehr
  forget() {
    this.byEmail.clear();
    this.byName.clear();
    this.version++;
    this.listeners.forEach(fn => fn());
  },

  async sync() {
    if (Services.appinfo.OS != "Darwin" || this.running || !(await this.enabled())) {
      return;
    }
    this.running = true;
    const t0 = Date.now();
    const dir = this.folder();
    let script = null;
    try {
      script = await IOUtils.createUniqueFile(PathUtils.tempDir, "mail-cards-contact-photos.js", 0o600);
      await IOUtils.makeDirectory(dir, { ignoreExisting: true });
      await IOUtils.writeUTF8(script, MAC_PHOTOS_SCRIPT);
      const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
      const proc = await Subprocess.call({ command: "/usr/bin/osascript", arguments: ["-l", "JavaScript", script, dir], stderr: "pipe" });
      const killer = setTimeout(() => proc.kill(), 120000);
      const [out, err] = await Promise.all([proc.stdout.readString(), proc.stderr.readString()]);
      const { exitCode } = await proc.wait();
      clearTimeout(killer);
      log("mac photos sync", { ms: Date.now() - t0, exitCode, photos: out.trim(), err: err.trim().slice(0, 160) });
      // unverändert: nichts neu laden und die Absenderbilder behalten
      const geaendert = out.trim().split(" ")[1] != "0";
      if (exitCode == 0 && (geaendert || this.version == 0)) {
        await this.load();
        // Dateien von Kontakten, die es nicht mehr gibt, entfernen
        const keep = new Set([...this.byEmail.values(), ...this.byName.values()]);
        for (const child of await IOUtils.getChildren(dir)) {
          if (child.endsWith(".img") && !keep.has(child)) {
            await IOUtils.remove(child).catch(() => {}); // gewollt: alte Bilddatei bleibt liegen, der nächste Abgleich versucht es erneut
          }
        }
        this.listeners.forEach(fn => fn());
      }
    } catch (e) {
      log("mac photos sync error", String(e).slice(0, 200));
    } finally {
      this.running = false;
      if (script) {
        await IOUtils.remove(script).catch(() => {}); // gewollt: Skript im Temp-Ordner bleibt höchstens liegen
      }
    }
  },
};

// Stand der Suche, mit dem ein „kein Logo“ gemerkt wurde: ältere Einträge gelten nicht mehr (2: bis 3.0.82
// scheiterte jeder Abruf; 3: ohne Weiterleitung auf andere Websites
// und ohne Web-App-Manifest gesucht)
const LOGO_MISS_V = 3;

// Grenzen des Logo-Speichers: höchstens 500 Logos, je Logo höchstens 64 KB (Länge des Bildtexts); die am längsten
// ungenutzten fallen heraus. Geschrieben wird höchstens einmal je Minute und beim Beenden.
const LOGO_MAX_ANZAHL = 500;
const LOGO_MAX_BYTES = 64 * 1024;
const LOGO_SCHREIB_ABSTAND = 60 * 1000;

// Eine Map auf höchstens `max` Einträge kürzen: die ältesten (zuerst eingefügten) fallen heraus
function mapBegrenzen(map, max) {
  while (map.size > max) {
    map.delete(map.keys().next().value);
  }
}

class LogoCache {
  constructor() {
    this.path = PathUtils.join(PathUtils.profileDir, CACHE_FILE);
    this.entries = {};
    this.loaded = this.load();
    this.saveTimer = null;
    this.lastSave = 0;
    this.dirty = false;
    this.closed = false;
    LogoCache.open.add(this);
  }

  // Beim Entfernen: Zeitgeber anhalten und nicht mehr speichern, damit die Datei nicht wieder entsteht
  close() {
    this.closed = true;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    LogoCache.open.delete(this);
  }

  jetzt() {
    return Date.now();
  }

  plane(fn, ms) {
    return setTimeout(fn, ms);
  }

  abgelaufen(e) {
    return !e || !e.t || this.jetzt() - e.t > (e.src ? HIT_TTL : MISS_TTL) || (!e.src && e.v !== LOGO_MISS_V);
  }

  // Abgelaufenes entfernen und auf die Obergrenze kürzen (die am längsten ungenutzten zuerst); true, wenn etwas fiel
  aufraeumen() {
    let dropped = 0;
    for (const [domain, e] of Object.entries(this.entries)) {
      if (this.abgelaufen(e) || (e.src && String(e.src).length > LOGO_MAX_BYTES)) {
        delete this.entries[domain];
        dropped++;
      }
    }
    const keys = Object.keys(this.entries);
    if (keys.length > LOGO_MAX_ANZAHL) {
      keys.sort((x, y) => (this.entries[x].u || this.entries[x].t) - (this.entries[y].u || this.entries[y].t));
      for (const k of keys.slice(0, keys.length - LOGO_MAX_ANZAHL)) {
        delete this.entries[k];
        dropped++;
      }
    }
    return dropped > 0;
  }

  async load() {
    try {
      this.entries = await IOUtils.readJSON(this.path);
    } catch {
      this.entries = {};
    }
    // Abgelaufenes entfernen – sonst wächst die Datei mit jedem Absender
    if (this.aufraeumen()) {
      this.scheduleSave();
    }
  }

  get(domain) {
    const e = this.entries[domain];
    if (!e) {
      return undefined;
    }
    if (this.abgelaufen(e)) {
      // abgelaufen (auch „kein Logo“ aus älteren Versionen, LOGO_MISS_V): auch im Betrieb entfernen
      delete this.entries[domain];
      this.scheduleSave();
      return undefined;
    }
    e.u = this.jetzt(); // zuletzt genutzt; schreibt nicht von selbst
    return e;
  }

  set(domain, value) {
    if (value?.src && String(value.src).length > LOGO_MAX_BYTES) {
      return; // zu groß: nicht merken
    }
    this.entries[domain] = { ...value, t: this.jetzt(), u: this.jetzt() };
    this.aufraeumen();
    this.scheduleSave();
  }

  async schreiben() {
    // nach dem Entfernen (close) nichts mehr schreiben, auch nicht aus flush() beim Beenden
    if (this.closed) {
      return;
    }
    this.dirty = false;
    this.lastSave = this.jetzt();
    try {
      await IOUtils.writeJSON(this.path, this.entries, {
        tmpPath: this.path + ".tmp",
      });
    } catch (e) {
      log("cache save failed", e);
    }
  }

  scheduleSave() {
    if (this.closed) {
      return;
    }
    this.dirty = true;
    if (this.saveTimer) {
      return;
    }
    const warte = Math.max(2000, LOGO_SCHREIB_ABSTAND - (this.jetzt() - this.lastSave));
    this.saveTimer = this.plane(async () => {
      this.saveTimer = null;
      if (this.closed) {
        return;
      }
      await this.schreiben();
    }, warte);
  }

  // Beim Beenden: Ausstehendes sofort schreiben
  async flush() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.dirty) {
      await this.schreiben();
    }
  }
}

LogoCache.open = new Set();

// ---------------------------------------------------------------------------
// Absenderbilder
// ---------------------------------------------------------------------------

// Logo, das selbst eine gefüllte Kachel mit runden Ecken ist (Beispiel: dunkle Kachel mit Streifen unten): misst
// den Eckradius ρ als Anteil der Kantenlänge (über die Diagonale vom Eck nach innen: dort trifft sie den Bogen
// bei r·(1 − 1/√2)) und die Füllung der Fläche. `fest(x, y)` sagt, ob ein Bildpunkt zum Logo gehört. Liefert
// null, wenn es keine Kachel mit runden Ecken ist (Favicon ohne Fläche, Foto, eckige Kachel). Eine ganz runde
// Scheibe (Verlauf oder Bild) gilt als Kachel mit ρ 0,5 und füllt damit den Kreis.
function kachelMessen(fest, minX, minY, maxX, maxY) {
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const kante = Math.max(bw, bh);
  if (Math.min(bw, bh) < kante * 0.9) {
    return null;
  }
  let voll = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (fest(x, y)) {
        voll++;
      }
    }
  }
  const fuellung = voll / (bw * bh);
  // Kantenmitten müssen belegt sein (Fläche reicht bis an die Begrenzung)
  const cx = Math.round((minX + maxX) / 2);
  const cy = Math.round((minY + maxY) / 2);
  if (![[cx, minY], [cx, maxY], [minX, cy], [maxX, cy]].every(([x, y]) => fest(x, y))) {
    return null;
  }
  const ecken = [[minX, minY, 1, 1], [maxX, minY, -1, 1], [minX, maxY, 1, -1], [maxX, maxY, -1, -1]];
  let summe = 0;
  for (const [x0, y0, dx, dy] of ecken) {
    let t = 0;
    while (t < kante / 2 && !fest(x0 + dx * t, y0 + dy * t)) {
      t++;
    }
    summe += t;
  }
  // Obergrenze ρ 0,5 (Scheibe); deutlich darüber (Raute, Stern) ist keine Kachel. Kleine Messfehler am Pixelraster
  // der Scheibe (bis 0,55) gelten noch als 0,5
  const rohRho = (summe / 4) / (1 - Math.SQRT1_2) / kante;
  if (rohRho > 0.55) {
    return null;
  }
  // Scheiben messen am Raster etwas unter 0,5 (Diagonale trifft den Bogen auf ganzen Pixeln, Kante ohne Glättung
  // z. B. aus einem Beschneidungspfad); hat die Fläche dazu höchstens die Füllung einer Kachel mit ρ 0,45 (0,83), gilt
  // sie als Scheibe. Eine echte Kachel mit ρ 0,45 verliert dabei höchstens 4 % ihrer Ecken am Kreisrand
  const rho = rohRho >= 0.45 && fuellung <= 0.83 ? 0.5 : Math.min(0.5, rohRho);
  // Füllung gegen den Erwartungswert der Form prüfen (Fläche einer Kachel mit Eckradius ρ: 1 − (4 − π)·ρ²,
  // Scheibe 0,785): mindestens 95 % davon; die frühere feste Schwelle 0,88 bleibt die Obergrenze, damit alles,
  // was bisher als Kachel galt, weiter so gilt
  const erwartet = 1 - (4 - Math.PI) * rho * rho;
  if (rho < 0.05 || fuellung < Math.min(0.88, 0.95 * erwartet)) {
    return null;
  }
  return { rho, fuellung };
}

// Icons aus einem Web-App-Manifest (JSON mit „icons“: [{ src, sizes, type }]), größte zuerst, SVG vor Pixelbildern;
// Icons nur für den Zweck „monochrome“ (einfarbige Maske) fallen weg. Liefert die Adressen wie im Manifest (relativ
// zum Manifest auflösen); ungültiges Manifest: leere Liste. Gebraucht, wo die Startseite keine Icon-Verweise hat
// (z. B. eine Einwilligungsseite vor jeder Seite, die nur das Manifest verlinkt).
function manifestIcons(text) {
  let icons;
  try {
    icons = JSON.parse(text)?.icons;
  } catch {
    return [];
  }
  if (!Array.isArray(icons)) {
    return [];
  }
  const groesse = sizes => Math.max(0, ...String(sizes || "").split(/\s+/).map(s => /^any$/i.test(s) ? 1024 : parseInt(s, 10) || 0));
  return icons
    .filter(i => i && typeof i.src == "string" && i.src && !/^\s*monochrome\s*$/i.test(String(i.purpose || "")))
    .map(i => ({ src: i.src, score: groesse(i.sizes) + (/svg/i.test(String(i.type || "")) || /\.svg(\?|$)/i.test(i.src) ? 500 : 0) }))
    .sort((a, b) => b.score - a.score)
    .map(i => i.src);
}

// Anteil der Kreisbreite, den eine Kachel mit Eckradius ρ einnehmen darf, damit ihre runden Ecken gerade den
// Kreisrand berühren: Kante = Kreis / (√2 − 2ρ(√2 − 1)), höchstens 100 %
function kachelAnteil(rho) {
  return Math.min(1, 1 / (Math.SQRT2 - 2 * rho * (Math.SQRT2 - 1)));
}

class AvatarResolver {
  constructor(getWindow) {
    this.getWindow = getWindow;
    this.cache = new LogoCache();
    this.byEmail = new Map(); // email -> {src, small} | null
    this.pending = new Map(); // email -> Promise
    this.domainPending = new Map();
    this.generation = 0;
  }

  peek(email) {
    return this.byEmail.get(email);
  }

  // Kontaktbilder ein/aus: alles Gemerkte vergessen; Ergebnisse noch laufender Suchen werden nicht mehr gemerkt
  forget() {
    this.generation++;
    this.byEmail.clear();
    this.pending.clear();
    // aus: die laufende Suche bricht ab; nach dem Einschalten neu suchen statt auf ihr leeres Ergebnis zu warten
    if (!Services.prefs.getBoolPref(CONTACT_PHOTOS_PREF, true)) {
      this.domainPending.clear();
    }
  }

  resolve(email, hint = {}) {
    if (this.byEmail.has(email)) {
      return Promise.resolve(this.byEmail.get(email));
    }
    if (hint.localOnly && !this.pending.has(email)) {
      // Nur Adressbuch und Speicher, kein Netzabruf (Terminfenster): Treffer merken, ein leeres Ergebnis nicht,
      // sonst bekäme dieselbe Adresse danach in der Mailliste kein Logo mehr
      const generation = this.generation;
      return this._resolve(email, hint)
        .catch(e => {
          log("avatar error", email, e);
          return null;
        })
        .then(result => {
          if (generation != this.generation) {
            return null; // inzwischen umgeschaltet: nicht merken, nicht zeigen
          }
          if (result) {
            this.byEmail.set(email, result);
            mapBegrenzen(this.byEmail, LOGO_MAX_ANZAHL);
          }
          return result;
        });
    }
    if (!this.pending.has(email)) {
      const generation = this.generation;
      const p = this._resolve(email, hint)
        .catch(e => {
          log("avatar error", email, e);
          return null;
        })
        .then(result => {
          if (generation != this.generation) {
            return null; // inzwischen umgeschaltet: nicht merken, nicht zeigen
          }
          this.byEmail.set(email, result);
          mapBegrenzen(this.byEmail, LOGO_MAX_ANZAHL);
          this.pending.delete(email);
          return result;
        });
      this.pending.set(email, p);
    }
    return this.pending.get(email);
  }

  async _resolve(email, hint = {}) {
    const fromAb = await this.fromAddressBook(email);
    if (fromAb) {
      debugLog("avatar", email, "Adressbuch");
      return { src: await this.normalize(fromAb), small: false };
    }
    const domain = email.split("@")[1];
    if (!domain) {
      return null;
    }
    const org = orgDomain(domain);
    if (FREEMAIL.has(org) || FREEMAIL.has(domain)) {
      debugLog("avatar", email, "Initialen (Freemail)");
      return null;
    }
    let logo = await this.domainLogo(domain, org, !!hint.localOnly);
    let used = org;
    // Versand über fremde Dienste (z. B. brave.discoursemail.com): Die Marke
    // steckt dann oft nur in der Message-ID (…@community.brave.app). Nur
    // nutzen, wenn ihr Name auch im Absender vorkommt – sonst kämen Logos von
    // Versanddiensten wie Amazon SES oder Mailchimp.
    const idHost = ((hint.messageId || "").split("@")[1] || "").replace(/[>\s]/g, "").toLowerCase();
    if (!logo && !hint.localOnly && idHost && idHost.includes(".")) {
      // von der Basisdomain aufwärts: community.brave.app → brave.app
      // (brave.app steht selbst in der Liste der Domain-Endungen)
      const sender = `${hint.name || ""} ${domain}`.toLowerCase();
      const labels = orgDomain(idHost).split(".");
      for (let i = 0; !logo && labels.length - i >= 2; i++) {
        const d = labels.slice(i).join(".");
        const brand = labels[i];
        if (d != org && brand.length >= 3 && sender.includes(brand) && !FREEMAIL.has(d)) {
          logo = await this.domainLogo(d, d);
          used = d;
        }
      }
    }
    debugLog("avatar", email, logo ? `Logo ${used} (${logo.source || "Speicher"})` : "Initialen (kein Logo)");
    return logo;
  }

  // Einheitliche Größe: einfarbigen bzw. durchsichtigen Rand eines Logos
  // erkennen, wegschneiden und das Motiv mit gleichem Abstand neu zentrieren.
  // Bilder ohne erkennbaren Rand (Fotos, randlose Logos) bleiben unverändert.
  async normalize(src) {
    const win = this.getWindow();
    if (!win || !src) {
      return src;
    }
    try {
      const img = new win.Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = src;
      });
      const N = 128;
      const XHTML = "http://www.w3.org/1999/xhtml";
      const canvas = win.document.createElementNS(XHTML, "canvas");
      canvas.width = canvas.height = N;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const iw = img.naturalWidth || N;
      const ih = img.naturalHeight || N;
      const scale = Math.min(N / iw, N / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const ox = (N - dw) / 2;
      const oy = (N - dh) / 2;
      ctx.drawImage(img, ox, oy, dw, dh);
      const data = ctx.getImageData(0, 0, N, N).data;
      const at = (x, y) => {
        const i = (Math.min(N - 1, Math.max(0, Math.round(y))) * N + Math.min(N - 1, Math.max(0, Math.round(x)))) * 4;
        return [data[i], data[i + 1], data[i + 2], data[i + 3]];
      };
      const corners = [
        at(ox + 1, oy + 1), at(ox + dw - 2, oy + 1),
        at(ox + 1, oy + dh - 2), at(ox + dw - 2, oy + dh - 2),
      ];
      const opaque = corners.filter(c => c[3] > 200).length >= 3;
      // Fotos erkennt man an unterschiedlichen Ecken – die bleiben unverändert
      if (opaque) {
        const spread = k => Math.max(...corners.map(c => c[k])) - Math.min(...corners.map(c => c[k]));
        if (spread(0) + spread(1) + spread(2) > 60) {
          return src;
        }
      }
      const bg = opaque
        ? [0, 1, 2].map(k => Math.round(corners.reduce((a, c) => a + c[k], 0) / 4))
        : null;
      let minX = N, minY = N, maxX = -1, maxY = -1;
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const i = (y * N + x) * 4;
          const a = data[i + 3];
          const content = opaque
            ? a > 24 && Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) > 48
            : a > 24;
          if (content) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < 0) {
        return src;
      }
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      // Randlose, durchsichtige Logos (z. B. ein runder Spotify-Kreis) sind
      // bereits für den Kreis gestaltet. Alle anderen Logos – zu kleine wie
      // zu große – kommen auf dieselbe Größe.
      if (!opaque && bw > N * 0.9 && bh > N * 0.9) {
        return src;
      }
      const cx = (minX + maxX + 1) / 2;
      const cy = (minY + maxY + 1) / 2;
      // Scheibe auf durchsichtigem Grund (z. B. Tasse auf farbigem Kreis oder
      // Rundquadrat mit Rand): Berührt die Fläche an allen vier Kantenmitten
      // einfarbig den Rand, ist sie selbst der Hintergrund – zuschneiden und
      // den Kreis damit füllen statt sie verkleinert auf Weiß zu setzen.
      // Hat die Scheibe innen durchsichtige Aussparungen (mehr als 2 %), ist sie
      // ein Zeichen: gefüllt verschwänden die Aussparungen in gleicher Farbe
      let disc = null, hollow = false;
      if (!opaque) {
        const pts = [at(minX + 3, cy), at(maxX - 3, cy), at(cx, minY + 3), at(cx, maxY - 3)];
        const same = [0, 1, 2].every(k => Math.max(...pts.map(c => c[k])) - Math.min(...pts.map(c => c[k])) <= 16);
        if (same && pts.every(c => c[3] > 200)) {
          disc = [0, 1, 2].map(k => Math.round(pts.reduce((t, c) => t + c[k], 0) / 4));
          const r = Math.min(bw, bh) / 2 - 2;
          let inside = 0, holes = 0;
          for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) {
                inside++;
                holes += data[(y * N + x) * 4 + 3] < 128 ? 1 : 0;
              }
            }
          }
          hollow = holes > inside * 0.02;
          if (hollow) {
            disc = null;
          }
        }
      }
      // Kachel mit runden Ecken (Eckradius gemessen): so groß, dass die Ecken gerade den Kreisrand berühren (bei
      // ρ 0,22 ca. 81 %, Scheibe 100 %); sonst Motiv auf ca. 69 % der Kantenlänge – passt auch diagonal in den Kreis
      const mask = (x, y) => {
        const i = (Math.min(N - 1, Math.max(0, Math.round(y))) * N + Math.min(N - 1, Math.max(0, Math.round(x)))) * 4;
        return opaque
          ? data[i + 3] > 24 && Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) > 48
          : data[i + 3] > 24;
      };
      // ein Zeichen mit Aussparungen kommt wie jedes Zeichen auf Weiß, auch wenn sein Umriss rund ist
      const tile = disc || hollow ? null : kachelMessen(mask, minX, minY, maxX, maxY);
      // Scheibe mit Verlauf oder Bild (ρ 0,5) füllt den Kreis: 1 px je Seite enger zuschneiden, damit der
      // halbdurchsichtige Kantensaum nicht als weißer Ring stehen bleibt
      const side = Math.max(bw, bh) / (tile ? kachelAnteil(tile.rho) : disc ? 1 : 1 / 1.45) - (tile?.rho >= 0.5 ? 2 : 0);
      const out = win.document.createElementNS(XHTML, "canvas");
      out.width = out.height = N;
      const octx = out.getContext("2d");
      // Grund unter einer Scheibe mit Verlauf oder Bild: mittlere Farbe knapp innerhalb ihres Rands statt Weiß, damit
      // der halbdurchsichtige Kantensaum keinen hellen Ring zeichnet
      let saum = null;
      if (!opaque && tile?.rho >= 0.5) {
        const r = Math.max(bw, bh) / 2 - 3;
        const pts = Array.from({ length: 16 }, (_, i) => at(cx + r * Math.cos(i * Math.PI / 8), cy + r * Math.sin(i * Math.PI / 8)))
          .filter(c => c[3] > 200);
        if (pts.length) {
          saum = [0, 1, 2].map(k => Math.round(pts.reduce((t, c) => t + c[k], 0) / pts.length));
        }
      }
      octx.fillStyle = opaque ? `rgb(${bg.join(",")})` : disc ? `rgb(${disc.join(",")})` : saum ? `rgb(${saum.join(",")})` : "#fff";
      octx.fillRect(0, 0, N, N);
      octx.drawImage(canvas, cx - side / 2, cy - side / 2, side, side, 0, 0, N, N);
      return out.toDataURL("image/png");
    } catch (e) {
      log("normalize error", e);
      return src;
    }
  }

  async fromAddressBook(email) {
    let card = null;
    try {
      card = MailServices.ab.cardForEmailAddress(email);
    } catch {
      return null;
    }
    const url = card?.photoURL;
    if (url?.startsWith("data:")) {
      return url;
    }
    if (url?.startsWith("file:")) {
      // Foto im lokalen Adressbuch: Thunderbird legt es als Datei in <Profil>/Photos ab
      const win = this.getWindow();
      if (win) {
        try {
          const path = Services.io.newURI(url).QueryInterface(Ci.nsIFileURL).file.path;
          // nur ganze Dateien bis 2 MB – größere (alte Profile: Kamerafoto
          // unverändert kopiert) nicht abgeschnitten anzeigen, sondern wie im
          // Netz-Zweig überspringen
          const { size } = await IOUtils.stat(path);
          if (size >= 100 && size <= 2 * 1024 * 1024) {
            const buf = await IOUtils.read(path);
            return `data:image/jpeg;base64,${bytesToBase64(win, buf)}`;
          }
        } catch {} // gewollt: kein Bild in diesem Ordner, nächster Weg
      }
    }
    // Kontaktbilder aus: keine Kontakte-App und keine Anfrage nach außen (Netzadresse des Fotos)
    if (!Services.prefs.getBoolPref(CONTACT_PHOTOS_PREF, true)) {
      return null;
    }
    // Foto aus der macOS-Kontakte-App (iCloud-Fotos sind nur als Link hinterlegt)
    const local = MacPhotos.lookup([email, ...(card?.emailAddresses || [])], card?.displayName);
    if (local) {
      const win = this.getWindow();
      try {
        const buf = await IOUtils.read(local);
        return `data:image/jpeg;base64,${bytesToBase64(win, buf)}`;
      } catch {} // gewollt: kein lokales Bild, nächster Weg
    }
    if (!url) {
      return null;
    }
    const win = this.getWindow();
    if (!win) {
      return null;
    }
    try {
      const res = await fetchPhoto(win, url, { eigenesNetz: true });
      const type = (res.headers.get("content-type") || "").split(";")[0].trim();
      // Anmeldeseiten (iCloud: 401 mit HTML) sind kein Foto – dann Initialen
      if (!res.ok || !type.startsWith("image/")) {
        return null;
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.length < 100 || buf.length > 2 * 1024 * 1024) {
        return null;
      }
      return `data:${type};base64,${bytesToBase64(win, buf)}`;
    } catch {
      return null;
    }
  }

  async domainLogo(domain, org, localOnly = false) {
    // Kontaktbilder aus: keine Anfrage an Absender-Websites (Favicon, BIMI, Startseite), auch kein gemerktes Logo
    if (!Services.prefs.getBoolPref(CONTACT_PHOTOS_PREF, true)) {
      return null;
    }
    await this.cache.loaded;
    const key = org;
    let cached = this.cache.get(key);
    // BIMI-Logos bis 3.23.1 wurden wie Favicons verkleinert (weißer Ring im
    // Kreis) – das Original ist dann verloren, also einmal neu holen
    if (cached?.source == "BIMI" && cached.n !== 3) {
      cached = undefined;
    }
    // Website-Logos bis 3.45 (n: 2) sind schon zugeschnitten, das Original ist verloren: einmal neu holen, damit
    // Kachel-Logos mit runden Ecken größer in den Kreis kommen (n: 4)
    // Website-Logos bis 3.48 (n: 4): runde Logos (Scheibe mit Verlauf oder Bild) füllen jetzt den Kreis, also ebenso
    // einmal neu holen (n: 5)
    // Website-Logos bis 3.64 (n: 5): runde einfarbige Zeichen mit Aussparungen waren zur leeren Farbfläche gefüllt,
    // also ebenso einmal neu holen (n: 6)
    if (cached && cached.source != "BIMI" && cached.src && [2, 4, 5].includes(cached.n)) {
      cached = undefined;
    }
    if (cached) {
      if (!cached.src) {
        return null;
      }
      if (cached.n !== 6 && cached.source != "BIMI") {
        // Logo aus einer älteren Version: einmalig zuschneiden und merken
        const src = await this.normalize(cached.src);
        this.cache.set(key, { src, small: false, n: 6, source: cached.source });
        return { src, small: false, source: cached.source };
      }
      return { src: cached.src, small: false, source: cached.source };
    }
    // Anbieter-Endung: die Kennung vergibt der Absender selbst, daher kein Abruf (Initialen)
    if (localOnly || anbieterName(org)) {
      return null;
    }
    if (!this.domainPending.has(key)) {
      const p = (async () => {
        const win = this.getWindow();
        if (!win) {
          return null;
        }
        let found = null;
        const timeoutsBefore = fetchTimeouts, stopsBefore = photoStops;
        // Nur die Hauptdomain: eine vom Absender frei gewählte Unterdomain darf das Gerät nie verlassen
        // (weder DNS-Frage noch Abruf), sonst verrät der Abruf, dass seine Mail gezeigt wurde
        found = await this.bimi(win, org);
        if (!found) {
          found = await this.siteIcon(win, org);
        }
        // BIMI-Logos sind laut Vorgabe für den Kreis gestaltet (quadratisch,
        // Motiv in der Mitte) – wie Apple Mail randlos in den Kreis, nicht
        // zuschneiden und verkleinern wie Favicons
        if (found?.source == "BIMI") {
          found = { src: found.src, small: false, n: 3, source: "BIMI" };
        } else if (found) {
          found = { src: await this.normalize(found.src), small: false, n: 6, source: found.source };
        }
        if (found || (fetchTimeouts == timeoutsBefore && photoStops == stopsBefore)) {
          this.cache.set(key, found || { src: null, v: LOGO_MISS_V });
        }
        return found;
      })().finally(() => {
        if (this.domainPending.get(key) == p) {
          this.domainPending.delete(key);
        }
      });
      this.domainPending.set(key, p);
    }
    return this.domainPending.get(key);
  }

  async bimi(win, domain) {
    if (!photosAllowed()) {
      return null;
    }
    let records;
    try {
      records = await DNS.txt(`default._bimi.${domain}`);
    } catch {
      return null;
    }
    for (const rec of records || []) {
      const txt = (rec.strings || [rec.data || ""]).join("");
      if (!/v=BIMI1/i.test(txt)) {
        continue;
      }
      const m = txt.match(/(?:^|;)\s*l=([^;\s]+)/i);
      if (!m || !m[1].startsWith("https://")) {
        continue;
      }
      try {
        const res = await fetchPhoto(win, m[1], { max: 256 * 1024 });
        if (!res.ok) {
          continue;
        }
        const svg = await res.text();
        if (svg.length > 256 * 1024 || !/<svg[\s>]/i.test(svg.slice(0, 4096))) {
          continue;
        }
        return {
          src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg),
          small: false,
          source: "BIMI",
        };
      } catch {
        // nächster Eintrag oder nächste Quelle
      }
    }
    return null;
  }

  async siteIcon(win, org) {
    const candidates = [
      `https://${org}/apple-touch-icon.png`,
      `https://www.${org}/apple-touch-icon.png`,
    ];
    let redirHost = null;
    // Icons aus dem <head> der Startseite (apple-touch-icon bevorzugt)
    for (const home of [`https://www.${org}/`, `https://${org}/`]) try {
      // nur der Anfang mit dem <head> wird gebraucht
      const res = await fetchPhoto(win, home, {
        headers: { Accept: "text/html" },
        max: 1000000,
        truncate: true,
      });
      if (res.ok) {
        // bis </head> lesen (große Seiten haben die Icon-Verweise weit hinten)
        let html = (await res.text()).slice(0, 1000000);
        // Verweis auf das Web-App-Manifest auf der ganzen Seite suchen: manche Seiten setzen ihn erst nach </head>
        const manifestTag = [...html.matchAll(/<link\b[^>]*>/gi)].map(x => x[0])
          .find(tag => /\brel\s*=\s*["']?\s*manifest(?=["'\s>\/])/i.test(tag));
        const manifest = manifestTag && (manifestTag.match(/\bhref\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
        const headEnd = html.search(/<\/head>/i);
        if (headEnd >= 0) {
          html = html.slice(0, headEnd);
        }
        const base = res.url;
        // Weiterleitung auf einen anderen Host: feste Kandidaten auch dort
        try {
          const host = new URL(base).hostname;
          if (host != new URL(home).hostname) {
            redirHost = host;
          }
        } catch {} // gewollt: ungültige Adresse, dann bleibt es bei der Absender-Domain
        const links = [...html.matchAll(/<link\b[^>]*>/gi)].map(x => x[0]);
        const scored = [];
        for (const tag of links) {
          const rel = (tag.match(/\brel\s*=\s*["']?([^"'>]+)/i) || [])[1] || "";
          const href = (tag.match(/\bhref\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
          if (!href || !/icon/i.test(rel)) {
            continue;
          }
          const sizes = (tag.match(/\bsizes\s*=\s*["']?(\d+)/i) || [])[1];
          let score = Number(sizes) || 32;
          if (/apple-touch-icon/i.test(rel)) {
            score += 1000;
          }
          if (/\.svg(\?|$)/i.test(href)) {
            score += 500;
          }
          try {
            scored.push({ url: Services.io.newURI(base).resolve(href), score });
          } catch {} // gewollt: ungültige Adresse im Logo-Verweis
        }
        scored.sort((a, b) => b.score - a.score);
        // keine Icon-Verweise, aber ein Web-App-Manifest (Einwilligungsseite vor jeder Seite: auch die festen
        // Adressen wie /favicon.ico landen dort auf HTML): Icons aus dem Manifest
        if (!scored.length && manifest) {
          try {
            const murl = Services.io.newURI(base).resolve(manifest);
            const mres = await fetchPhoto(win, murl, { max: 64 * 1024 });
            if (mres.ok) {
              const mbase = mres.url;
              for (const src of manifestIcons(await mres.text()).slice(0, 3)) {
                try {
                  scored.push({ url: Services.io.newURI(mbase).resolve(src), score: 0 });
                } catch {} // gewollt: ungültige Adresse im Manifest
              }
            }
          } catch (e) {
            debugLog("siteIcon", "Manifest", "Fehler", String(e));
          }
        }
        candidates.unshift(...scored.slice(0, 3).map(s => s.url));
        if (redirHost) {
          candidates.splice(scored.slice(0, 3).length, 0, `https://${redirHost}/apple-touch-icon.png`);
        }
        break;
      }
    } catch (e) {
      debugLog("siteIcon", home, "Fehler", String(e));
    }
    if (redirHost) {
      candidates.push(`https://${redirHost}/favicon.ico`);
    }
    candidates.push(`https://www.${org}/favicon.ico`, `https://${org}/favicon.ico`);

    for (const url of new Set(candidates)) {
      if (!url.startsWith("https://")) {
        continue;
      }
      try {
        const res = await fetchPhoto(win, url, { max: 512 * 1024 });
        const type = (res.headers.get("content-type") || "").split(";")[0];
        if (!res.ok || !type.startsWith("image/")) {
          continue;
        }
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.length < 100 || buf.length > 512 * 1024) {
          continue;
        }
        const small = !/apple-touch-icon|\.svg/i.test(url) && buf.length < 6000;
        return {
          src: `data:${type};base64,${bytesToBase64(win, buf)}`,
          small,
          source: "Website",
        };
      } catch (e) {
        debugLog("siteIcon", url, "Fehler", String(e));
      }
    }
    return null;
  }
}

// CSS-Variable nur setzen, wenn sich der Wert ändert – jede Änderung am
// Wurzelelement lässt Thunderbird das ganze Fenster neu durchrechnen (~10 ms)
function setVar(el, name, value) {
  if (el && el.style.getPropertyValue(name) != value) {
    el.style.setProperty(name, value);
  }
}

// Platz, den die Toolbar rechts der Mailliste braucht: alle Knöpfe in
// natürlicher Breite, das Suchfeld mit 333 px, der kleinste Abstand nach
// „Verfassen“ (12 px), der Rand rechts und 6 px Einzug an der Listenkante
// Knopfkasten der Fensterknöpfe in der Toolbar-Zeile und ob er am Anfang der
// Zeile steht (Linux mit Fensterknöpfen links; Thunderbird dreht die Zeile dann
// um) – die einzige Stelle, die die Lage ermittelt (captionWidth, captionLead)
function captionBox(doc) {
  if (Services.appinfo.OS == "Darwin") {
    return null; // auf dem Mac sitzen sie links (Ampel)
  }
  const row = rectOf(doc.getElementById("unifiedToolbarContainer"));
  const box = rectOf(doc.querySelector("#unifiedToolbarContainer .titlebar-buttonbox-container"));
  if (!row?.width || !box?.width) {
    return null;
  }
  return { width: Math.round(box.width), lead: box.left + box.width / 2 <= row.left + row.width / 2 };
}

// Breite der Fensterknöpfe rechts in der Toolbar-Zeile (Windows/Linux:
// Minimieren, Maximieren, Schließen; auf dem Mac 0)
function captionWidth(doc) {
  const cap = captionBox(doc);
  // Knöpfe am Anfang der Zeile (Linux, Fensterknöpfe links) nehmen am Ende keinen Platz weg
  return cap && !cap.lead ? cap.width : 0;
}

// Rechte Kante der Fensterknöpfe ab Fensterrand (in Schreibrichtung), wenn sie
// am Anfang der Zeile stehen, sonst 0 (GitHub #92). Gemeldet wird die Breite:
// userChrome.css setzt den Kasten dann fest an den Fensterrand
// (:root[mc-caption-start]), seine rechte Kante ist dort genau die Breite –
// so hängt der Wert nicht davon ab, ob schon vor oder nach dem Festsetzen
// gemessen wird
function captionLead(doc) {
  const cap = captionBox(doc);
  return cap?.lead ? cap.width : 0;
}

// Platz links oben bei Fensterknöpfen links (Vorgabe designer 23.12.2026 am
// Eintrag zu GitHub #92): ≡ bei L = max(96, B + 8) ab Fensterrand, der
// Seitenleisten-Knopf nie links von L + 52 (12 px Luft nach ≡, 40 px breit),
// Toolbar und Listenkopf rücken um dieselbe Breite mit. Werte ab Anfang der
// Toolbar-Zeile, die mit Bereiche-Leiste erst bei 88 px beginnt. Dieselben
// Zahlen stehen in userChrome.css unter :root[mc-caption-start]; ohne Knöpfe
// links (B = 0) die festen Werte von dort (12/84 bzw. 0/84 px). Für das
// Gleiten der Bereiche-Leiste (oberflaeche.js), das die Endwerte mitführt
function topLeftReserve(capB) {
  if (!(capB > 0)) {
    return { reserveWith: 12, reserveWithout: 84, flowWith: 0, flowWithout: 84 };
  }
  const reach = Math.max(96, capB + 8) + 52;
  return { reserveWith: Math.max(12, reach - 88), reserveWithout: reach, flowWith: 0, flowWithout: reach };
}

// Merkmal mc-caption-start und --mc-cap-b (B) am Wurzelelement nachführen;
// nur bei geändertem Wert schreiben (jede Änderung dort lässt Thunderbird das
// ganze Fenster neu durchrechnen; der Wert wechselt nur mit der Einstellung
// des Desktops)
function syncCaptionStart(doc) {
  const root = doc?.documentElement;
  if (!root) {
    return;
  }
  const b = captionLead(doc);
  if (b > 0) {
    setVar(root, "--mc-cap-b", `${b}px`);
    if (!root.hasAttribute("mc-caption-start")) {
      root.setAttribute("mc-caption-start", "true");
    }
  } else {
    clearCaptionStart(doc);
  }
}

function clearCaptionStart(doc) {
  const root = doc?.documentElement;
  if (root?.hasAttribute("mc-caption-start")) {
    root.removeAttribute("mc-caption-start");
  }
  root?.style.removeProperty("--mc-cap-b");
}

// Platz rechts neben der Knopfleiste in der Toolbar-Zeile (Windows/Linux:
// ≡-Menü und Fensterknöpfe stehen dort neben #unifiedToolbarContent und
// nehmen ihm Breite weg; auf dem Mac 0)
function rowTail(doc) {
  if (Services.appinfo.OS == "Darwin") {
    return 0;
  }
  const row = doc.getElementById("unifiedToolbarContainer")?.getBoundingClientRect();
  const content = doc.getElementById("unifiedToolbarContent")?.getBoundingClientRect();
  if (!row?.width || !content?.width) {
    return 0;
  }
  return Math.max(0, Math.round(row.right - content.right));
}

// Platz rechts der Knopfleiste für den Today-Pane-Knopf (12 + 40 + 8 px);
// ist er abgeschaltet (mc-no-today-btn, GitHub #92), nur der Rand von 12 px,
// dieselben Zahlen wie --mc-tp-btn-room in spaces.css
function todayBtnRoom(doc) {
  return doc?.documentElement?.hasAttribute("mc-no-today-btn") ? 12 : 60;
}

// Zustand der Knöpfe im Fenster „Customize Toolbar“ mit dem Häkchen „Show
// Today Pane button“ (GitHub #92): Thunderbirds eigenes Urteil (ungesicherte
// Änderungen an Knöpfen oder Knopfdarstellung, alle Leisten im Standard,
// Änderungen in anderen Bereichen) plus das Häkchen. Es gilt für alle
// Bereiche: geändert macht „Save“ bedienbar und zeigt den Hinweis auf
// ungesicherte Änderungen, aus (Standard ist an) macht „Restore Default“ bedienbar
function customizeButtons({ unsaved, isDefault, otherUnsaved, checked, saved }) {
  const changed = checked != saved;
  return { saveDisabled: !(unsaved || changed), resetDisabled: isDefault && checked, hintHidden: !(otherUnsaved || changed) };
}

// Rechtsklick in der Toolbar-Zeile: Liegt er auf freier Fläche (dann öffnet
// halo.spaces das Menü der Toolbar)? kette = vom Ziel aufwärts bis vor
// #unifiedToolbarContainer, je Knoten { tag, id, cls, role, editable, parentId }.
// Nicht frei: Knöpfe der Toolbar (li in #unifiedToolbarContent; die bedient
// Thunderbird selbst, mit eigenem Menü oder „Customize Toolbar…“), Bedienelemente
// und Eingabefelder, Fensterknöpfe, Titel (#mcTodayTitle, Inhalt von
// #mcListHeader und #mcWebBand); deren Fläche selbst gilt als frei
const TOOLBAR_NICHT_FREI_TAGS = new Set(["button", "toolbarbutton", "input", "textarea", "select", "a", "menulist", "search-bar", "global-search-bar"]);
const TOOLBAR_NICHT_FREI_ROLLEN = new Set(["button", "menu", "textbox", "searchbox", "combobox", "link"]);
function toolbarFreiflaeche(kette) {
  return (kette || []).every((n, i) => {
    if (!n) {
      return true;
    }
    if (TOOLBAR_NICHT_FREI_TAGS.has(n.tag) || TOOLBAR_NICHT_FREI_ROLLEN.has(n.role) || n.editable) {
      return false;
    }
    if (n.tag == "li" && n.parentId == "unifiedToolbarContent") {
      return false;
    }
    if (["mcTodayTitle", "notification-popup-box"].includes(n.id) || (n.cls || []).includes("titlebar-buttonbox-container")) {
      return false;
    }
    return !(i > 0 && ["mcListHeader", "mcWebBand"].includes(n.id));
  });
}

// minimal: nur die Pillen, die bei Platzmangel nie weichen (KEEP_PILLS), der
// Überlauf-Knopf und das Suchfeld in seiner kleinsten sinnvollen Breite – für
// Ziehgrenzen
function toolbarNeed(doc, minimal = false, searchMin = 160) {
  const content = doc.getElementById("unifiedToolbarContent");
  if (!content) {
    return 0;
  }
  const win = doc.defaultView;
  // rechts: Abstand für Today-Pane/-Knopf und was unter Windows/Linux neben
  // der Knopfleiste steht (≡-Menü, Fensterknöpfe – das Padding ist darum
  // kleiner, siehe --mc-row-tail)
  const pad = parseFloat(win.getComputedStyle(content).paddingInlineEnd) || 0;
  let need = 10 + Math.max(pad, todayBtnRoom(doc)) + rowTail(doc) + 12 + (minimal ? OVERFLOW_W : 0);
  let afterFirst = false;
  for (const li of content.children) {
    const id = li.getAttribute("item-id");
    if (id == "spacer") {
      afterFirst = true;
      continue;
    }
    if (!afterFirst || li.hidden || li.id == OVERFLOW_ID || (!li.getBoundingClientRect().width && !li.hasAttribute("mc-squeezed"))) {
      continue;
    }
    if (minimal && id != "search-bar" && !KEEP_PILLS.flat().includes(id)) {
      continue;
    }
    if (!minimal && li.hasAttribute("mc-squeezed")) {
      continue;
    }
    const cs = win.getComputedStyle(li);
    const margins = (parseFloat(cs.marginInlineStart) || 0) + (id == "write-message" ? 12 : parseFloat(cs.marginInlineEnd) || 0);
    need += (id == "search-bar" ? (minimal ? searchMin : 333) : li.getBoundingClientRect().width) + margins;
  }
  if (!minimal) {
    const ov = doc.getElementById(OVERFLOW_ID);
    if (ov && !ov.hasAttribute("mc-squeezed")) {
      need += OVERFLOW_W;
    }
  }
  return Math.ceil(need);
}

// Zu wenig Platz in der Toolbar-Zeile (z. B. 1280 px mit Today-Pane): wie
// Apple Mail zuerst das Suchfeld bis auf die Lupe, dann ganze Pillen
// (Knopfgruppen) ausblenden – nie eine Pille abschneiden oder nur einzelne
// Knöpfe daraus. Links neben dem Suchfeld erscheint dann der Überlauf-Knopf
// „»“, sein Menü zeigt die Aktionen aller ausgeblendeten Pillen. Gilt in
// allen eigenen Bereichen (nicht in Bereichen fremder Add-ons, z. B. einem
// ersetzten Chat). fits() misst nach jedem Schritt. Streng in dieser
// Reihenfolge (zurück umgekehrt) – eine schmalere Pille kommt nicht vor einer
// wichtigeren zurück, sonst wechselten sie sich beim Ändern der Breite ab.
// Pillen weichen von rechts nach links wie in Apple Mail; Knöpfe von Add-ons
// (unbekannte item-id) zuerst, jeder als eigene Pille.
const SQUEEZE_PILLS = [
  ["mark-as"], ["move-to"], ["archive", "delete", "junk"], ["reply", "reply-all", "forward-inline"],
  ["create-address-book", "create-list"],
];
// weichen nie: Abrufen + Verfassen, „Neu“ in Kalender, Aufgaben und Adressbuch
const KEEP_PILLS = [["get-messages", "write-message"], ["new-event", "new-task"], ["create-contact"]];
const OVERFLOW_ID = "mcToolbarOverflow";
// Kapsel 40 px + 6 px Abstand zum Suchfeld
const OVERFLOW_W = 46;
// Bereiche, deren Toolbar halo.spaces gestaltet (sonst, z. B. ein von einem
// Add-on ersetzter Chat, bleibt die Leiste unberührt)
const OVERFLOW_TABS = ["mail3PaneTab", "mailMessageTab", "calendar", "tasks", "addressBookTab", "chat", "preferencesTab"];

// Knopfzeile im Fenster einer geöffneten Mail (Board Nwzeo): bei Platzmangel
// weichen ganze Gruppen wie in der Mail-Toolbar (G10), zuerst Knöpfe anderer
// Erweiterungen (von rechts), dann die rechte Gruppe von außen nach innen
// (Ordner, Stern mit Pfeil, Drucken), dann Archivieren/Löschen/Werbung, zuletzt
// die Antworten-Kapsel. „Mehr“ (…) und „»“ weichen nie
const HDR_SQUEEZE_PILLS = [
  ["mcHdrMoveButton"], ["starMessageButton", "mcHdrFlagMenuButton"], ["mcHdrPrintButton"],
  ["hdrArchiveButton", "hdrTrashButton", "hdrJunkButton"], ["hdrReplyToSenderButton", "hdrSmartReplyButton", "hdrForwardButton"],
];
const HDR_KEEP = ["otherActionsButton", "mcHdrOverflowButton"];

// ids der sichtbaren Knöpfe in der Reihenfolge der Zeile → Gruppen in der
// Reihenfolge, in der sie weichen (reine Funktion, tests/logik/ueberlauf.test.mjs)
function headerPills(ids) {
  const known = new Set([...HDR_SQUEEZE_PILLS.flat(), ...HDR_KEEP]);
  const foreign = ids.filter(id => id && !known.has(id)).reverse().map(id => [id]);
  return [...foreign, ...HDR_SQUEEZE_PILLS.map(pill => pill.filter(id => ids.includes(id))).filter(pill => pill.length)];
}

// ids der Knöpfe in Toolbar-Reihenfolge → Pillen in der Reihenfolge, in der
// sie weichen (reine Funktion, siehe tests/logik/ueberlauf.test.mjs)
function overflowPills(ids) {
  const known = new Set([...SQUEEZE_PILLS, ...KEEP_PILLS].flat());
  const foreign = ids.filter(id => id && !["spacer", "search-bar"].includes(id) && !known.has(id)).reverse().map(id => [id]);
  return [...foreign, ...SQUEEZE_PILLS.map(pill => pill.filter(id => ids.includes(id))).filter(pill => pill.length)];
}

// Thunderbirds Pfeiltasten in der Symbolleiste kennen weder mc-squeezed noch hidden: der Fokus lief auf unsichtbare
// Knöpfe, der sichtbare verlor seinen Tab-Platz. Darum bekommen ausgeblendete Einträge skip-focus (Marke
// mc-skip-focus, damit Thunderbirds eigenes skip-focus bei Abstandhalter und Suchfeld bleibt)
function syncSkipFocus(content) {
  const items = [...content.querySelectorAll('li[is="customizable-element"]')].filter(li => li.id != OVERFLOW_ID);
  const gone = li => li.hidden || li.hasAttribute("mc-squeezed");
  for (const li of items) {
    if (gone(li)) {
      if (!li.classList.contains("skip-focus")) {
        li.classList.add("skip-focus");
        li.setAttribute("mc-skip-focus", "");
      }
    } else if (li.hasAttribute("mc-skip-focus")) {
      li.classList.remove("skip-focus");
      li.removeAttribute("mc-skip-focus");
    }
  }
  // (Thunderbird nimmt dem Eintrag tabindex sofort wieder weg und reicht es an den Knopf weiter: Tab-Platz am Knopf suchen)
  const stop = li => !!li.querySelector('.live-content button[tabindex="0"]');
  const lost = items.filter(li => gone(li) && stop(li));
  for (const li of lost) {
    li.tabIndex = -1;
  }
  tabStopEnsure(items.filter(li => !gone(li)), lost.length > 0);
}

// Hat kein sichtbarer Eintrag mehr einen Tab-Platz (nur nach Verlust nötig), bekommt ihn der erste sichtbare ohne
// skip-focus mit bedienbarem Knopf
function tabStopEnsure(visible, lostOne) {
  const stop = li => !!li.querySelector('.live-content button[tabindex="0"]');
  if (!lostOne || visible.some(stop)) {
    return;
  }
  const target = visible.find(li => !li.classList.contains("skip-focus") && !li.hasAttribute("disabled") && li.querySelector(".live-content button"));
  if (target) {
    target.tabIndex = 0;
  }
}

// Halo abgeschaltet: keine Marke und kein skip-focus von uns bleibt zurück, auch nicht am ausgeblendeten Eintrag
function clearSkipFocus(content) {
  const items = [...content.querySelectorAll('li[is="customizable-element"]')];
  let had = false;
  for (const li of items) {
    if (li.hasAttribute("mc-skip-focus")) {
      had = true;
      li.classList.remove("skip-focus");
      li.removeAttribute("mc-skip-focus");
    }
  }
  tabStopEnsure(items.filter(li => !li.hidden && li.id != OVERFLOW_ID), had);
}

function squeezeToolbar(doc, fits) {
  const content = doc.getElementById("unifiedToolbarContent");
  if (!content) {
    return;
  }
  try {
    squeezeToolbarCore(doc, content, fits);
  } finally {
    syncSkipFocus(content);
    watchTabStop(content);
  }
}

// Thunderbird vergibt den Tab-Platz auch selbst neu, wenn ein Knopf frei oder gesperrt wird (buttonenabled/buttondisabled,
// unified-toolbar.mjs): hat dann kein Eintrag ohne skip-focus einen Tab-Platz, bekommt ihn der auslösende Eintrag, auch
// ein eingeklappter (skip-focus prüft Thunderbird dort nur bei der Suche nach einem vorhandenen Platz). Die Toolbar war
// so per Tab nicht erreichbar bis zum nächsten Einklappen. Danach zieht syncSkipFocus den Platz auf einen sichtbaren
// Knopf (Thunderbirds Lauscher hängt früher am selben Element und läuft zuerst)
const TAB_STOP_EVENTS = ["buttonenabled", "buttondisabled"];
function watchTabStop(content) {
  if (!content || content.__mcTabStop) {
    return;
  }
  content.__mcTabStop = () => syncSkipFocus(content);
  for (const type of TAB_STOP_EVENTS) {
    content.addEventListener(type, content.__mcTabStop, true);
  }
}

function unwatchTabStop(content) {
  if (!content?.__mcTabStop) {
    return;
  }
  for (const type of TAB_STOP_EVENTS) {
    content.removeEventListener(type, content.__mcTabStop, true);
  }
  delete content.__mcTabStop;
}

function squeezeToolbarCore(doc, content, fits) {
  for (const li of content.querySelectorAll(":scope > li[mc-squeezed]")) {
    li.removeAttribute("mc-squeezed");
  }
  // (der Überlauf-Knopf ist ausgeblendet wie eine Pille: so blendet er beim
  // Ein-/Ausblenden der Today-Pane mit aus, statt zu springen)
  const ov = overflowButton(doc, content);
  ov.setAttribute("mc-squeezed", "");
  // Suchfeld erst wieder frei (es misst sich mit allen Pillen)
  const search = content.querySelector(':scope > li[item-id="search-bar"]');
  lockSearch(content, search, false);
  if (fits()) {
    return;
  }
  // Ab hier weichen Pillen: das Suchfeld bleibt dabei die Lupe (40 px) und
  // wird auch nicht wieder breiter, wenn das Fenster weiter schrumpft – sonst
  // nahm es den Platz jeder gewichenen Pille, wurde 47 → 66 → 46 → 104 px
  // (Mail, 1620 → 1580 px) und sprang beim Ziehen hin und her. Erst wenn alle
  // Pillen wieder passen, gibt die Messung oben das Feld wieder frei
  // (Maintainer 11.11.2026).
  // Ausnahme: per Klick auf die Lupe geöffnet (mc-search-open, wie Apple Mail)
  // bleibt es offen, dafür weichen die Pillen (GitHub #67). Ebenso, solange
  // eine Suche läuft: als Lupe sähe man nicht, dass gesucht wird
  if (searchBusy(search) && searchOpens(doc)) {
    search.setAttribute("mc-search-open", "");
  }
  if (!search?.hasAttribute("mc-search-open")) {
    lockSearch(content, search, true);
  }
  if (fits()) {
    return;
  }
  // nur Knöpfe, die ohne Ausblenden zu sehen wären (Thunderbird blendet
  // manche selbst aus, z. B. „Neue Aufgabe“ im Kalender)
  const win = doc.defaultView;
  const shown = [...content.children].filter(li => !li.hidden && li.id != OVERFLOW_ID && win.getComputedStyle(li).display != "none");
  const byId = new Map(shown.map(li => [li.getAttribute("item-id"), li]));
  const pills = overflowPills(shown.map(li => li.getAttribute("item-id")));
  if (!pills.length) {
    return;
  }
  ov.removeAttribute("mc-squeezed");
  for (const pill of pills) {
    for (const id of pill) {
      byId.get(id)?.setAttribute("mc-squeezed", "");
    }
    if (fits()) {
      break;
    }
  }
}

// Breite des offenen Suchfelds: 160 px, mit Kapseln bis 333 px, nie mehr als
// sein Text (fit) – auch das Maß, auf das es sich in Kalender und Chat öffnet
// (reine Funktion, siehe tests/logik/ueberlauf.test.mjs)
function searchOpenWidth(fit, caps = false) {
  const most = caps ? 333 : 160;
  return Math.min(most, fit || most);
}

// Wie viele px fehlen dem Suchfeld (0 = genug Platz)? Zu genügt alles über
// der Lupe (40 px) bzw. die festgehaltene Lupe. Per Klick geöffnet
// (mc-search-open) braucht es Lupe + Platzhalter (160 px bzw.
// --mc-search-fit, wenn kürzer) – sonst hörten die Pillen auf zu weichen,
// sobald es 42 px breit war, und man tippte weiter in ein fast unsichtbares
// Feld (GitHub #67; reine Funktion, siehe tests/logik/ueberlauf.test.mjs).
// Mit Kapseln (caps, „From …“) braucht es seine ganze Breite (--mc-search-fit,
// höchstens 333 px), sonst ist die Kapsel auf zwei Buchstaben gekürzt
function searchLack(width, open, lupe, fit, caps = false) {
  if (open) {
    return Math.max(0, searchOpenWidth(fit, caps) - 1 - width);
  }
  return lupe || width > 41 ? 0 : 42 - width;
}

// … gemessen am Suchfeld der Leiste (fehlt es, fehlt ihm nichts)
function searchLackOf(content, search) {
  const width = search?.getBoundingClientRect().width;
  if (!width) {
    return 0;
  }
  return searchLack(width, search.hasAttribute("mc-search-open"), content.hasAttribute("mc-search-lupe"),
    parseFloat(search.style.getPropertyValue("--mc-search-fit")), !!search.querySelector("global-search-bar[mc-caps]"));
}

// Eingabefeld im Suchfeld der Leiste (liegt im Schatten-DOM)
function searchInputOf(li) {
  const bar = li?.querySelector("global-search-bar, search-bar, .search-bar");
  return bar?.shadowRoot?.querySelector("input") || li?.querySelector("input") || null;
}

// Läuft eine Suche (Text im Feld oder Kapseln)?
function searchBusy(li) {
  return !!(li && (searchInputOf(li)?.value?.trim() || li.querySelector("global-search-bar[mc-caps]")));
}

// Öffnet sich die Lupe in diesem Bereich durch weichende Pillen? Im Kalender
// und im Chat begrenzt die Umschaltung bzw. die Chat-Leiste die Breite des
// Suchfelds, dort brächte das Weichen der Pillen ihm keinen Platz: dort öffnet
// es sich, wenn es schmaler als searchOpenWidth ist, und die Knöpfe links
// daneben blenden aus (mc-search-wide, Urb0c)
function searchOpens(doc) {
  return !["calendar", "chat"].includes(doc.documentElement.getAttribute("mc-tab"));
}

// Eine Bewegung der Symbolleiste zum Zeitpunkt p (0 → 1, schon mit Kurve):
// Verschiebung gegenüber der Endlage und Deckkraft. Wer weicht, ist nach der
// Hälfte weg, wer zurückkommt, erscheint in der zweiten Hälfte (die Nachbarn
// gleiten dazwischen an ihren Platz); fade verlegt das Fenster (reine
// Funktion, siehe tests/logik/ueberlauf.test.mjs)
function glideAt({ x0, x1, o0, o1, fade }, p) {
  const [a, b] = fade || (o1 < o0 ? [0, 0.5] : o0 > 0 ? [0, 1] : [0.5, 1]);
  const k = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return { x: x0 + (x1 - x0) * p, opacity: o0 + (o1 - o0) * k };
}

// Suchfeld öffnen, schließen oder in der Breite ändern, in einer Bewegung wie
// in Apple Mail: Das Feld wächst nach links (Ende fest), weichende Pillen
// schieben sich zum Überlauf-Knopf „»“ und blenden aus, „»“ und die übrigen
// Knöpfe gleiten an ihren Platz; zurück genau umgekehrt. Das Layout steht vom
// ersten Bild an am Ende, dazwischen wird nur verschoben (wie beim Gleiten der
// Today-Pane, animateTodayPane), darum springt am Ende nichts.
// change() schaltet um, relayout() rechnet die Leiste danach neu. Ein neuer
// Aufruf während der Bewegung setzt an der sichtbaren Stelle an. Solange
// __mcSearchGliding steht, messen die Kanten der Leiste nicht nach.
const GLIDE_VARS = ["--mc-search-left", "--mc-ta-left"];
const GLIDE_VAR_IDS = ["task-addition-box", "task-actions-toolbar"];
function glideSearch(win, change, relayout, ms) {
  const doc = win.document;
  const content = doc.getElementById("unifiedToolbarContent");
  const search = content?.querySelector(':scope > li[item-id="search-bar"]');
  const DURATION = motionMs(ms);
  const still = DURATION <= 1 || !search || win.__mcSpacesAnimating || doc.getElementById("today-pane-panel")?.__mcAnimating ||
    doc.getElementById("tabmail")?.currentAbout3Pane?.__mcAnimating;
  if (still) {
    win.__mcSearchGlideStop?.(false);
    change();
    relayout();
    return;
  }
  const isSpacer = li => li.getAttribute("item-id") == "spacer";
  const look = () => new Map([...content.children].filter(li => !isSpacer(li) && !li.hidden).map(li => {
    const r = rectOf(li);
    const cs = r.width ? win.getComputedStyle(li) : null;
    return [li, cs && { left: r.left, right: r.right, width: r.width, top: li.getBoundingClientRect().top, display: cs.display, opacity: parseFloat(cs.opacity) }];
  }).filter(([, at]) => at));
  // Leisten in derselben Zeile, die sich nach dem Suchfeld richten (Aufgaben)
  const looseVars = () => GLIDE_VAR_IDS.flatMap(id => {
    const el = doc.getElementById(id);
    return el ? GLIDE_VARS.map(name => [el, name, parseFloat(el.style.getPropertyValue(name))]) : [];
  });
  const from = look();
  const varsFrom = looseVars();
  const extraNow = parseFloat(search.style.getPropertyValue("--mc-search-extra")) || 0;
  const widthFrom = from.get(search)?.width + extraNow;
  win.__mcSearchGlideStop?.(false);
  change();
  relayout();
  const to = look();
  const varsTo = looseVars();
  if (!from.has(search) || !to.has(search)) {
    return;
  }
  const dir = doc.__mcRtl ? -1 : 1; // (Lagen aus rectOf zählen in Schreibrichtung)
  const chevron = doc.getElementById(OVERFLOW_ID);
  const edgeMove = from.get(search).left - to.get(search).left;
  const extra = widthFrom - to.get(search).width;
  // ganze Pillen bewegen sich gemeinsam: Ende der Pille, zu der ein Knopf gehört
  const pillOf = li => SQUEEZE_PILLS.find(pill => pill.includes(li.getAttribute("item-id"))) || [li.getAttribute("item-id")];
  const pillEnd = (li, at) => Math.max(...[...at].filter(([other]) => pillOf(li).includes(other.getAttribute("item-id"))).map(([, r]) => r.right));
  // Weg einer Pille bis unter „»“, nie von ihm weg: über weiter rechts stehende gleitet „»“ hinweg
  const intoChevron = (li, at, chevronEnd) => Math.max(0, chevronEnd - pillEnd(li, at));
  const chevronFrom = from.get(chevron)?.right ?? (to.has(chevron) ? to.get(chevron).right + edgeMove : from.get(search).left);
  const chevronTo = to.get(chevron)?.right ?? (from.has(chevron) ? from.get(chevron).right - edgeMove : to.get(search).left);
  const moves = [];
  const leaving = [];
  for (const [li, at] of from) {
    const end = to.get(li);
    if (end) {
      if (Math.abs(at.left - end.left) >= 0.5 || at.opacity < end.opacity) {
        moves.push({ li, y: 0, x0: at.left - end.left, x1: 0, o0: at.opacity, o1: end.opacity });
      }
    } else if (li.hasAttribute("mc-squeezed")) {
      leaving.push([li, at]);
    }
  }
  for (const [li, end] of to) {
    if (!from.has(li)) {
      moves.push(li == chevron
        ? { li, y: 0, x0: edgeMove, x1: 0, o0: 0, o1: end.opacity, fade: [0, 0.4] }
        : { li, y: 0, x0: intoChevron(li, to, chevronFrom), x1: 0, o0: 0, o1: end.opacity });
    }
  }
  if (!moves.length && !leaving.length && Math.abs(extra) < 0.5) {
    return;
  }
  // Weichende bleiben außerhalb des Flusses sichtbar (data-mc-vanish), von ihrer alten Stelle aus
  for (const [li, at] of leaving) {
    li.style.setProperty("--mc-vanish-display", at.display);
    li.setAttribute("data-mc-vanish", "");
    const base = rectOf(li);
    const x0 = at.left - base.left;
    moves.push({
      li, y: at.top - li.getBoundingClientRect().top, x0, o0: at.opacity, o1: 0,
      ...(li == chevron ? { x1: x0 - edgeMove, fade: [0.6, 1] } : { x1: x0 + intoChevron(li, from, chevronTo) }),
    });
  }
  const vars = varsTo.map(([el, name, end], i) => ({ el, name, start: varsFrom[i]?.[2], end }))
    .filter(v => Number.isFinite(v.start) && Number.isFinite(v.end) && Math.abs(v.start - v.end) >= 1);
  const bar = search.querySelector("global-search-bar");
  const grows = extra < -0.5;
  // das Feld deckt zu, was unter ihm weicht (erstes Stück einer Kapsel liegt sonst höher)
  search.style.setProperty("z-index", "3", "important");
  bar?.toggleAttribute("mc-growing", grows);
  // Das × des Felds (Text oder Kapsel) kommt erst mit dem Platz: solange das Feld kaum breiter als die Lupe ist,
  // stünde es in voller Größe über ihr. Es blendet zwischen 60 px Feldbreite und der Endbreite (höchstens 160 px)
  // ein, beim Schrumpfen umgekehrt aus; das Feld wächst stufenlos, also das × auch
  const barTo = bar ? bar.getBoundingClientRect().width : 0;
  const crossAt = p => {
    const width = barTo + extra * (1 - p);
    const full = Math.min(160, Math.max(barTo, barTo + extra));
    return full <= 61 ? 0 : Math.min(1, Math.max(0, (width - 60) / (full - 60)));
  };
  const show = p => {
    for (const m of moves) {
      const { x, opacity } = glideAt(m, p);
      m.li.style.transform = Math.abs(x) >= 0.25 || m.y ? `translate(${(dir * x).toFixed(2)}px, ${m.y.toFixed(2)}px)` : "";
      m.li.style.setProperty("opacity", opacity.toFixed(3));
    }
    search.style.setProperty("--mc-search-extra", `${(extra * (1 - p)).toFixed(2)}px`);
    // der Fokusring und mit ihm der helle Grund kommen erst gegen Ende
    bar?.style.setProperty("--mc-search-ring", `${Math.round(Math.max(0, p - 0.8) * 500)}%`);
    bar?.style.setProperty("--mc-search-x", crossAt(p).toFixed(3));
    for (const v of vars) {
      v.el.style.setProperty(v.name, `${(v.start + (v.end - v.start) * p).toFixed(2)}px`);
    }
  };
  let timer = null;
  // aufräumen: alles steht damit an der Endlage; again: danach nachmessen
  const stop = (again = true) => {
    if (win.__mcSearchGlideStop != stop) {
      return;
    }
    delete win.__mcSearchGlideStop;
    delete win.__mcSearchGliding;
    win.clearTimeout(timer);
    win.removeEventListener("resize", stop);
    for (const { li } of moves) {
      li.style.transform = "";
      li.style.removeProperty("opacity");
      li.removeAttribute("data-mc-vanish");
      li.style.removeProperty("--mc-vanish-display");
    }
    search.style.removeProperty("--mc-search-extra");
    search.style.removeProperty("z-index");
    bar?.removeAttribute("mc-growing");
    bar?.style.removeProperty("--mc-search-ring");
    bar?.style.removeProperty("--mc-search-x");
    for (const v of vars) {
      v.el.style.setProperty(v.name, `${v.end}px`);
    }
    if (again) {
      relayout();
    }
  };
  win.__mcSearchGliding = true;
  win.__mcSearchGlideStop = stop;
  // beim Ziehen der Fensterbreite keine Bewegung: sofort ans Ende
  win.addEventListener("resize", stop);
  // (Sicherheitsnetz: in einem verdeckten Fenster kommen keine Bilder)
  timer = win.setTimeout(stop, 2000);
  show(0);
  animiere(win, {
    dauer: DURATION,
    kurve: cubicBezier(0.25, 0.1, 0.25, 1),
    bild: p => win.__mcSearchGlideStop == stop && show(p),
    ende: () => stop(),
  });
}

// Suchfeld auf die Lupe festhalten (mc-search-lupe), solange Pillen weichen
function lockSearch(content, search, lock) {
  content.toggleAttribute("mc-search-lupe", lock);
  if (!search) {
    return;
  }
  // (über eine Variable, die userChrome.css in min() liest – Inline-Stile
  // schlagen die !important-Regeln des Nutzer-Stilblatts nicht)
  if (lock) {
    search.style.setProperty("--mc-search-lock", "40px");
  } else {
    search.style.removeProperty("--mc-search-lock");
  }
}

// Überlauf-Knopf „»“ direkt links neben dem Suchfeld (eigene Kapsel); wird
// angelegt, wenn er fehlt (Thunderbird baut die Leiste beim Anpassen neu)
function overflowButton(doc, content) {
  let li = doc.getElementById(OVERFLOW_ID);
  // (Thunderbird blendet beim Bereichswechsel alle Einträge, die nicht zum
  // Bereich gehören, mit hidden aus – auch diesen; sichtbar macht ihn nur
  // mc-squeezed)
  if (li) {
    li.hidden = false;
  }
  const search = content.querySelector(':scope > li[item-id="search-bar"]:not([hidden])');
  if (li && li.parentNode == content && (!search || li.nextElementSibling == search)) {
    return li;
  }
  if (!li) {
    li = doc.createElement("li");
    li.id = OVERFLOW_ID;
    li.setAttribute("mc-squeezed", "");
    // Thunderbirds Toolbar ruft bei jedem Tab-Wechsel bzw. Schließen diese
    // Methoden aller Einträge auf (sonst TypeError in der Fehlerkonsole)
    li.onTabSwitched = () => {};
    li.onTabClosing = () => {};
    const button = doc.createElement("button");
    button.className = "unified-toolbar-button button";
    button.title = tr("More");
    button.setAttribute("aria-label", tr("More"));
    button.setAttribute("aria-haspopup", "menu");
    const icon = doc.createElement("img");
    icon.className = "button-icon";
    icon.alt = "";
    button.append(icon);
    li.append(button);
    button.addEventListener("click", () => openOverflowMenu(doc, button));
  }
  if (search) {
    search.before(li);
  } else {
    content.append(li);
  }
  return li;
}

// Menü mit den Aktionen aller ausgeblendeten Pillen (Toolbar-Reihenfolge):
// Symbol und Name des Knopfs; Knöpfe mit eigenem Menü (Verschieben,
// Markieren) öffnen es am Überlauf-Knopf
function openOverflowMenu(doc, button) {
  const win = doc.defaultView;
  doc.getElementById("mcToolbarOverflowMenu")?.remove();
  const menu = doc.createXULElement("menupopup");
  menu.id = "mcToolbarOverflowMenu";
  const hidden = [...doc.querySelectorAll(`#unifiedToolbarContent > li[mc-squeezed]:not([hidden], #${OVERFLOW_ID})`)];
  for (const li of hidden) {
    const b = li.querySelector("button");
    if (!b) {
      continue;
    }
    // ausgeblendete Knöpfe erfahren nicht immer, dass sich die Auswahl
    // geändert hat (z. B. „Antworten“ blieb grau): Zustand jetzt abfragen
    try {
      b.onCommandContextChange?.();
    } catch {} // gewollt: Knopf ohne Zustandsabfrage
    const label = (b.querySelector(".button-label")?.textContent || b.getAttribute("aria-label") || b.title || "").trim();
    const item = doc.createXULElement("menuitem");
    item.className = "menuitem-iconic";
    item.setAttribute("label", label || li.getAttribute("item-id"));
    item.setAttribute("mc-item", li.getAttribute("item-id") || "");
    if (b.disabled || b.hasAttribute("disabled")) {
      item.setAttribute("disabled", "true");
    }
    const icon = b.querySelector(".button-icon");
    const mask = icon ? win.getComputedStyle(icon).maskImage : "none";
    if (mask && mask != "none") {
      item.style.setProperty("--mc-ov-icon", mask);
    }
    const popupId = b.getAttribute("popup");
    item.addEventListener("command", () => {
      if (popupId) {
        // erst nach dem Schließen dieses Menüs (sonst schließt es das neue mit)
        win.setTimeout(() => doc.getElementById(popupId)?.openPopup(button, "after_end", 0, 2, false, false), 0);
      } else {
        b.click();
      }
    });
    menu.append(item);
  }
  (doc.getElementById("mainPopupSet") || doc.documentElement).append(menu);
  button.setAttribute("open", "true");
  menu.addEventListener("popuphiding", event => event.target == menu && button.removeAttribute("open"));
  menu.addEventListener("popuphidden", event => event.target == menu && menu.remove());
  menu.openPopup(button, "after_end", 0, 2, false, false);
}

function removeOverflowButton(doc) {
  squeezeToolbar(doc, () => true);
  const content = doc.getElementById("unifiedToolbarContent");
  if (content) {
    unwatchTabStop(content);
    clearSkipFocus(content);
  }
  doc.getElementById(OVERFLOW_ID)?.remove();
  doc.getElementById("mcToolbarOverflowMenu")?.remove();
}

const UNREAD_TINT_PREF = "extensions.mailcards.unreadTint";
const BDAY_PREF = "extensions.mailcards.birthdays";
const BDAY_CAL_PREF = "extensions.mailcards.birthdayCalendarId";
// iCloud hängt alten Erinnerungslisten nach dem Update der Erinnerungen-App
// ein ⚠️ an den Namen – diese Listen werden nicht mehr über CalDAV abgeglichen
function calendarNote(calendar) {
  const name = calendar?.name || "";
  let host = "";
  try {
    host = calendar?.uri?.host || "";
  } catch {} // gewollt: Kalender ohne Adresse
  if (!/\u26A0\uFE0F?\s*$/.test(name) || !/(^|\.)icloud\.com$/i.test(host)) {
    return null;
  }
  return tr("iCloud marks this list with ⚠️: it was upgraded in the Reminders app and no longer syncs over CalDAV – new reminders won't appear here.");
}

// Kanten für die Toolbar-Zeile nur dort setzen, wo sie gebraucht werden:
// an der Wurzel ließe jede Änderung alle ~5000 Elemente neu berechnen
// (25–40 ms pro Bild – die Seitenleisten-Animation ruckelt), an der
// Toolbar-Zeile sind es ~80.
function barTarget(doc) {
  return doc.getElementById("unifiedToolbarContainer") || doc.documentElement;
}
// Rechteck in Schreibrichtung: bei Rechts-nach-links-Sprachen gespiegelt
// (left = Abstand vom rechten Fensterrand), damit die Positionsrechnungen der
// Toolbar-Zeile für beide Richtungen gelten – die Werte landen in
// inset-inline-start & Co., die sich selbst spiegeln
function rectOf(el) {
  if (!el) {
    return undefined;
  }
  const r = el.getBoundingClientRect();
  const doc = el.ownerDocument;
  if (doc.__mcRtl === undefined) {
    doc.__mcRtl = doc.defaultView?.getComputedStyle(doc.documentElement).direction == "rtl";
  }
  if (!doc.__mcRtl) {
    return r;
  }
  const W = doc.documentElement.clientWidth;
  return { left: W - r.right, right: W - r.left, x: W - r.right, top: r.top, bottom: r.bottom, y: r.y, width: r.width, height: r.height };
}

// Erster Abstandhalter der Toolbar, an dem die Knöpfe ausgerichtet werden –
// nur wenn er wirklich vorn steht (davor können ausgeblendete Knöpfe anderer
// Bereiche liegen). Eigene Anordnungen ohne ihn (z. B. „Synchronisieren, Neu,
// Bearbeiten, Löschen“) bekommen den Abstand als Einzug der ganzen Zeile
// (mc-no-lead), sonst lagen ihre Knöpfe über der Seitenleiste
function leadSpacer(content) {
  if (!content) {
    return null;
  }
  const view = content.ownerDocument.defaultView;
  if (!view) {
    return null;
  }
  const first = [...content.children].find(li => !li.hidden && view.getComputedStyle(li).display != "none");
  const lead = first?.getAttribute("item-id") == "spacer" ? first : null;
  content.toggleAttribute("mc-no-lead", !!first && !lead);
  return lead;
}
function setBarVar(doc, name, value) {
  setVar(barTarget(doc), name, value);
}

// ---------------------------------------------------------------------------
// Design aus der Erweiterung (theme.css)
// ---------------------------------------------------------------------------

// Das komplette Design liegt als theme.css in der Erweiterung – so kommt es
// mit jedem Update automatisch mit, ohne userChrome.css im Profil. Liegt dort
// noch eine (ältere, manuell kopierte) userChrome.css dieses Designs, gilt
// diese und theme.css bleibt aus, damit nichts doppelt greift.
// Kopfzeile der eigenen userChrome.css (ältere Fassungen trugen noch den alten Text)
const THEME_MARKERS = ["halo.spaces – ruhiges Design für Thunderbird", "Thunderbird im Stil von Apple Mail"];
// Start ohne Aufblitzen (Einstellung, Standard aus): Thunderbird zeichnet das
// Fenster, bevor Erweiterungen starten – nur eine userChrome.css im Profil gilt
// von Anfang an. Ist die Option an, schreibt halo.spaces sein Design dorthin
// (mit eigener Kopfzeile) und schaltet toolkit.legacyUserProfileCustomizations.
// stylesheets ein; nach Updates neu geschrieben. Aus, deaktiviert oder
// deinstalliert: Datei weg, Einstellung zurück. Eine userChrome.css ohne unsere
// Kopfzeile (selbst angelegt, alte Handinstallation) wird nie angefasst
const EARLY_THEME_PREF = "extensions.mailcards.earlyTheme";
const EARLY_LEGACY_PREF = "extensions.mailcards.earlyThemeSetLegacy";
const LEGACY_PREF = "toolkit.legacyUserProfileCustomizations.stylesheets";
const EarlyTheme = {
  HEAD: "/* halo.spaces: automatisch geschrieben (Start ohne Aufblitzen), Version ",
  file() {
    const file = Services.dirsvc.get("ProfD", Ci.nsIFile);
    file.append("chrome");
    file.append("userChrome.css");
    return file;
  },
  // Fassung aus unserer Kopfzeile, sonst null (fremde oder keine Datei)
  versionOf(head) {
    const at = (head || "").indexOf(this.HEAD);
    return at < 0 ? null : head.slice(at + this.HEAD.length).split(" ")[0];
  },
  // Stand des Designs in der Kopfzeile („Stand <Prüfsumme>“), sonst null (ältere Kopie ohne Stand)
  stampOf(head) {
    const at = (head || "").indexOf(this.HEAD);
    const m = at < 0 ? null : / Stand ([0-9a-f]{8}) /.exec(head.slice(at, at + this.HEAD.length + 80));
    return m ? m[1] : null;
  },
  // Prüfsumme (FNV-1a, 32 Bit) über den Text von theme.css: ein Paket mit derselben Version, aber anderem
  // Design (Testpaket über /vorab, gleiche Versionsnummer wie das letzte Release) galt sonst als aktuell –
  // Thunderbird lud dann die alte Kopie und theme.css gar nicht, neue Regeln (Lichtschein) fehlten
  hash(css) {
    let h = 0x811c9dc5;
    for (let i = 0; i < css.length; i++) {
      h = Math.imul(h ^ css.charCodeAt(i), 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  },
  css() {
    const channel = NetUtil.newChannel({ uri: "resource://mailcards/theme.css", loadUsingSystemPrincipal: true });
    const stream = channel.open();
    const css = NetUtil.readInputStreamToString(stream, stream.available(), { charset: "UTF-8" });
    stream.close();
    return css;
  },
  // Kopie im Profil gehört genau zu diesem Paket: gleiche Version und gleicher Stand
  current(head, css = this.css()) {
    return this.versionOf(head) == extensionVersion && this.stampOf(head) == this.hash(css);
  },
  async head() {
    const path = this.file().path;
    if (!(await IOUtils.exists(path))) {
      return null;
    }
    return (await IOUtils.readUTF8(path)).slice(0, 4096);
  },
  async sync() {
    try {
      if (Services.prefs.getBoolPref(EARLY_THEME_PREF, false) && Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true)) {
        await this.write();
      } else {
        await this.remove();
      }
    } catch (e) {
      log("early theme error", e);
    }
  },
  async write() {
    const head = await this.head();
    if (head !== null && this.versionOf(head) === null) {
      log("early theme: eigene userChrome.css des Nutzers – nicht überschrieben");
      return false;
    }
    const css = this.css();
    if (head !== null && this.current(head, css)) {
      this.legacyOn();
      return true;
    }
    const file = this.file();
    await IOUtils.makeDirectory(file.parent.path, { ignoreExisting: true });
    await IOUtils.writeUTF8(file.path, `${this.HEAD}${extensionVersion} Stand ${this.hash(css)} – nicht von Hand ändern, wird ersetzt */\n${css}`);
    this.legacyOn();
    return true;
  },
  legacyOn() {
    if (!Services.prefs.getBoolPref(LEGACY_PREF, false)) {
      Services.prefs.setBoolPref(LEGACY_PREF, true);
      Services.prefs.setBoolPref(EARLY_LEGACY_PREF, true);
    }
  },
  async remove() {
    const head = await this.head();
    if (head !== null && this.versionOf(head) !== null) {
      await IOUtils.remove(this.file().path);
    }
    // nur zurücksetzen, was halo.spaces selbst eingeschaltet hat
    if (Services.prefs.getBoolPref(EARLY_LEGACY_PREF, false)) {
      Services.prefs.clearUserPref(LEGACY_PREF);
      Services.prefs.clearUserPref(EARLY_LEGACY_PREF);
    }
  },
  // Altes Design aus dem Profil stilllegen, sobald theme.css gilt (ThemeSheet.apply): Thunderbird lädt die Kopie im
  // Profil nur beim Programmstart und behält sie bis zum Beenden – nach einem Update ohne Neustart galten sonst die
  // alte und die neue Fassung zugleich, und Regeln, die es in der neuen nicht mehr gibt, griffen weiter (3.30.0: bei
  // ausgeblendeter Seitenleiste lag der Seitenleisten-Knopf auf den Fensterknöpfen, gemessen 12 statt 84 px).
  // Thunderbird hält dafür EIN Stilblatt für alle Fenster (auch für später geöffnete); abschalten (disabled) wirkt
  // an ihm nicht (gemessen), leeren schon. Nur unser eigenes Design (erste Regel setzt --mt-accent) – ein fremdes
  // Stilblatt des Nutzers bleibt unberührt. Ebenso die Kopie, die die vorige Fassung selbst in Inhaltsseiten
  // (Adressbuch, Einstellungen) geladen hat (__mcSheet)
  retire(win) {
    try {
      if (win.__mcSheet) {
        try {
          win.windowUtils.removeSheetUsingURIString(win.__mcSheet, win.windowUtils.USER_SHEET);
        } catch {} // gewollt: Kopie schon entfernt
        delete win.__mcSheet;
      }
      const url = (this.url ??= Services.io.newFileURI(this.file()).spec);
      for (const sheet of win.InspectorUtils.getAllStyleSheets(win.document, false)) {
        if (sheet.href == url && sheet.cssRules.length && this.ours(sheet)) {
          win.InspectorUtils.parseStyleSheet(sheet, "");
          log("early theme: alte Kopie aus dem Profil stillgelegt");
        }
      }
    } catch (e) {
      log("early theme retire error", e);
    }
  },
  ours(sheet) {
    for (let i = 0; i < Math.min(sheet.cssRules.length, 3); i++) {
      if (sheet.cssRules[i].style?.getPropertyValue("--mt-accent")) {
        return true;
      }
    }
    return false;
  },
};

// Knöpfe der Mail-Symbolleiste beim Start sofort an der richtigen Stelle: Thunderbird zeigt sie nach rund 0,3 s, ihre
// Stelle (Kante der Mailliste) steht aber erst nach rund 0,6 s fest, dazwischen sprangen sie mehrmals. Darum merkt sich
// halo.spaces die letzte Anordnung (Einzug, Abstand nach „Verfassen“, gewichene Pillen, Suchfeld) samt der Lage jedes
// Knopfs. Beim Öffnen des Fensters bleibt die Leiste unsichtbar (mc-bar-wait, userChrome.css), bis die Knöpfe genau
// an den gemerkten Stellen stehen; diese Anordnung bleibt dann, bis die Messung zur Ruhe gekommen ist (die ersten Werte
// sind oft falsch). Ohne passende gemerkte Anordnung (erster Start, andere Fensterbreite, Seitenleiste oder Today-Pane)
// blenden die Knöpfe ein, sobald die Messung steht. Rückfall ohne Messung: nach LIMIT_MS hier, bei einem Fehler
// sofort, und unabhängig vom Skript nach 5 s in userChrome.css. In die userChrome.css im Profil (EarlyTheme) kommt
// davon nichts: halo.spaces hängt vor den Knöpfen am Fenster (gemessen 0,2 gegen 0,3 s)
const BAR_PLACE_PREF = "extensions.mailcards.toolbarPlace";
const ToolbarStart = {
  STILL_MS: 150, // so lange unverändert: Messung steht (falsche Zwischenwerte lagen höchstens 35 ms auseinander)
  LIMIT_MS: 4000,
  YOUNG_MS: 10000, // nur frisch geöffnete Fenster (nicht beim Einschalten oder Update im laufenden Thunderbird)
  VARS: ["--mc-toolbar-offset", "--mc-write-gap", "--mc-row-tail"],
  // Kanten der Kopfzeile über der Mailliste (Titel, Filter, „…“): erst setzen und zeigen (mc-lh-wait), wenn die
  // Mailansicht fertig ist; sie gehören nicht zur Anordnung der Knöpfe (same/inPlace ignorieren sie)
  LH_VARS: ["--mc-lh-right", "--mc-list-right", "--mc-sidebar-right"],

  content: top => top.document.getElementById("unifiedToolbarContent"),
  searchOf: content => content?.querySelector(':scope > li[item-id="search-bar"]'),
  mode: top => top.document.getElementById("tabmail")?.currentTabInfo?.mode?.name,
  // vordere Mailansicht fertig geladen (ohne Mailansicht nichts abzuwarten)
  ready: top => {
    const doc = top.document.getElementById("tabmail")?.currentAbout3Pane?.document;
    return !doc || (doc.readyState == "complete" && doc.URL.startsWith("about:3pane"));
  },

  begin(top) {
    if (top.__mcBarStart || top.performance.now() > this.YOUNG_MS) {
      return;
    }
    const s = { held: this.load(), shown: false, last: null, lastAt: 0, measure: null };
    top.__mcBarStart = s;
    top.document.documentElement.setAttribute("mc-bar-wait", "");
    top.document.documentElement.setAttribute("mc-lh-wait", "");
    s.timer = top.setTimeout(() => this.finish(top), this.LIMIT_MS);
    const step = () => {
      if (top.__mcBarStart != s) {
        return;
      }
      s.raf = top.requestAnimationFrame(step);
      try {
        this.tick(top, s);
      } catch (e) {
        log("toolbar start error", e);
        this.finish(top, true);
      }
    };
    s.raf = top.requestAnimationFrame(step);
  },

  // je Bild, bis die Leiste steht
  tick(top, s) {
    const mode = this.mode(top);
    if (mode && mode != "mail3PaneTab") {
      this.finish(top); // anderer Bereich vorne: dort misst die Mail nicht
      return;
    }
    if (s.held && !s.held.key.side) {
      this.keepSideClosed(top);
    }
    if (s.held) {
      const fits = this.sameKey(this.key(top), s.held.key);
      if (s.shown && !fits) {
        // Fenster, Seitenleiste oder Today-Pane inzwischen anders: gemerkte Stelle gilt nicht mehr
        s.shown = false;
        s.lhOn = false;
        s.held = null;
        top.document.documentElement.setAttribute("mc-bar-wait", "");
      } else if (!s.shown && !s.last && fits && this.present(top, s.held)) {
        this.apply(top, s.held);
        if (this.inPlace(this.places(top), s.held.x)) {
          s.shown = true;
          top.document.documentElement.removeAttribute("mc-bar-wait");
        }
      }
    }
    // gemerkte Kanten der Kopfzeile über der Mailliste erst bei fertiger Mailansicht (vorher sind die Breiten noch nicht da)
    if (s.shown && !s.lhOn && s.held?.lh && this.ready(top) && this.sameKey(this.key(top), s.held.key)) {
      s.lhOn = true;
      this.apply(top, s.held, true);
      top.document.documentElement.removeAttribute("mc-lh-wait");
    }
    // Die Mailansicht lädt noch (readyState nicht „complete“): Ordnerliste, Mailliste und Nachricht haben ihre Breiten
    // noch nicht, die Mailliste reicht bis zum rechten Rand. Diese Messung stand auf langsamen Rechnern länger als
    // STILL_MS still, die Leiste blendete an falscher Stelle ein und sprang beim Laden. Still zählt erst ab „complete“
    if (!s.readyAt && this.ready(top)) {
      s.readyAt = top.performance.now();
    }
    if (s.last && s.readyAt && top.performance.now() - Math.max(s.lastAt, s.readyAt) >= this.STILL_MS) {
      const at = s.lastAt;
      s.measure();
      if (top.__mcBarStart == s && s.lastAt == at) {
        this.finish(top);
      }
    }
  },

  // Seitenleiste war zuletzt ausgeblendet: Thunderbird zeigt die Ordnerliste beim Laden der Mailansicht trotzdem kurz und
  // schiebt damit Mailliste und Listenkopf samt Knöpfen unter die Knöpfe rechts davon. Noch vor dem Zeichnen wieder zu
  keepSideClosed(top) {
    const splitter = top.document.getElementById("tabmail")?.currentAbout3Pane?.paneLayout?.folderPaneSplitter;
    if (splitter && !splitter.isCollapsed && top.gSpacesToolbar?.isHidden && !this.ready(top)) {
      splitter.isCollapsed = true;
    }
  },

  // Messung der Mailansicht (trackToolbarOffset): measure misst und setzt einmal, liefert true, wenn sie zuständig war;
  // update ist derselbe Aufruf von außen; moving: es gleitet gerade etwas (dann hat jemand geklickt)
  run(top, measure, update, moving) {
    if (top.__mcBarStart && moving) {
      this.finish(top);
    }
    const s = top.__mcBarStart;
    if (!s) {
      if (measure() && !moving) {
        this.remember(top);
      }
      return;
    }
    let found = null;
    try {
      // bis zum Stillstand: ein Durchgang führt den Abstand nach „Verfassen“ erst teilweise nach
      let before = s.shown ? s.held : null;
      for (let i = 0; i < 4 && measure(); i++) {
        found = this.read(top);
        if (before && this.same(found, before)) {
          break;
        }
        before = found;
      }
    } catch (e) {
      this.finish(top, true);
      throw e;
    }
    if (s.shown) {
      this.apply(top, s.held, s.lhOn); // noch vor dem Zeichnen zurück auf die gemerkte Anordnung
    }
    if (found) {
      s.measure = update;
      if (!s.last || !this.same(found, s.last)) {
        s.last = found;
        s.lastAt = top.performance.now();
      }
    }
  },

  // Leiste freigeben; weicht die Messung von der gezeigten gemerkten Anordnung ab, blendet sie an der neuen Stelle ein
  finish(top, failed = false) {
    const s = top.__mcBarStart;
    if (!s) {
      return;
    }
    top.__mcBarStart = null;
    top.clearTimeout(s.timer);
    top.cancelAnimationFrame(s.raf);
    let fade = !s.shown;
    try {
      if (!failed && s.measure) {
        for (let i = 0, before = null; i < 4; i++) {
          s.measure();
          const now = this.read(top);
          if (before && this.same(now, before)) {
            break;
          }
          before = now;
        }
        fade ||= !this.same(this.read(top), s.held);
      }
    } catch (e) {
      log("toolbar start error", e);
    } finally {
      const root = top.document.documentElement;
      root.removeAttribute("mc-lh-wait");
      if (fade) {
        root.setAttribute("mc-bar-wait", "in");
        top.__mcBarFade = top.setTimeout(() => root.removeAttribute("mc-bar-wait"), 400);
      } else {
        root.removeAttribute("mc-bar-wait");
      }
    }
  },

  // Abschalten: nichts zurücklassen
  end(top) {
    const s = top.__mcBarStart;
    if (s) {
      top.clearTimeout(s.timer);
      top.cancelAnimationFrame(s.raf);
    }
    top.clearTimeout(top.__mcBarSave);
    top.clearTimeout(top.__mcBarFade);
    delete top.__mcBarStart;
    delete top.__mcBarSave;
    delete top.__mcBarFade;
    top.document.documentElement.removeAttribute("mc-bar-wait");
    top.document.documentElement.removeAttribute("mc-lh-wait");
    for (const name of this.VARS) {
      barTarget(top.document).style.removeProperty(name);
    }
    this.searchOf(this.content(top))?.style.removeProperty("--mc-search-fit");
  },

  // Deaktivieren/Deinstallieren: gemerkte Stelle weg
  forget() {
    for (const top of Services.wm.getEnumerator("mail:3pane")) {
      top.clearTimeout(top.__mcBarSave);
      top.__mcBarSave = null;
    }
    Services.prefs.clearUserPref(BAR_PLACE_PREF);
  },

  load() {
    try {
      const p = JSON.parse(Services.prefs.getStringPref(BAR_PLACE_PREF, "") || "null");
      return p && p.key && p.vars && Array.isArray(p.away) && p.x && Object.keys(p.x).length ? p : null;
    } catch {
      return null; // gewollt: unlesbarer Wert zählt als nicht gemerkt
    }
  },

  // höchstens einmal je Sekunde merken (nicht bei jedem Bild einer Größenänderung), immer mit dem Stand danach
  remember(top) {
    // (läuft schon: nicht neu ansetzen, sonst schieben dicht folgende Messungen das Merken endlos hinaus)
    if (top.__mcBarSave) {
      return;
    }
    top.__mcBarSave = top.setTimeout(() => {
      top.__mcBarSave = null;
      try {
        // (mitten im Ein-/Ausblenden der Seitenleiste oder Today-Pane kein Zwischenstand: danach)
        if (!top.closed && (top.__mcSpacesAnimating || top.document.getElementById("today-pane-panel")?.__mcAnimating ||
            top.document.getElementById("tabmail")?.currentAbout3Pane?.__mcAnimating)) {
          this.remember(top);
          return;
        }
        const content = this.content(top);
        // (per Klick geöffnetes Suchfeld lässt Pillen weichen, das gilt beim nächsten Start nicht)
        if (top.closed || !content || top.__mcSideFloat || this.mode(top) != "mail3PaneTab" ||
            this.searchOf(content)?.hasAttribute("mc-search-open")) {
          return;
        }
        const text = JSON.stringify({ key: this.key(top), ...this.read(top), x: this.places(top) });
        if (Services.prefs.getStringPref(BAR_PLACE_PREF, "") != text) {
          Services.prefs.setStringPref(BAR_PLACE_PREF, text);
        }
      } catch (e) {
        log("toolbar place error", e);
      }
    }, 1000);
  },

  // wofür eine gemerkte Anordnung gilt: Fensterbreite, Bereiche-Leiste, Breite der Today-Pane
  key(top) {
    const pane = top.document.getElementById("today-pane-panel");
    // btn: Today-Pane-Knopf gezeigt (GitHub #92), ohne ihn rückt das letzte Element nach rechts
    return { width: top.innerWidth, side: !top.gSpacesToolbar?.isHidden, today: Math.round(pane?.getBoundingClientRect().width || 0),
      btn: !top.document.documentElement?.hasAttribute("mc-no-today-btn") };
  },
  sameKey(a, b) {
    // (gemerkte Stellen älterer Fassungen ohne btn galten mit Knopf)
    return a.width == b.width && a.side == b.side && Math.abs(a.today - b.today) <= 1 && (a.btn ?? true) == (b.btn ?? true);
  },

  // Anordnung der Leiste lesen und setzen
  read(top) {
    const content = this.content(top);
    const row = barTarget(top.document).style;
    return {
      vars: Object.fromEntries(this.VARS.map(name => [name, row.getPropertyValue(name)])),
      lh: Object.fromEntries(this.LH_VARS.map(name => [name, row.getPropertyValue(name)])),
      fit: this.searchOf(content)?.style.getPropertyValue("--mc-search-fit") || "",
      away: [...content.children].filter(li => li.id != OVERFLOW_ID && li.hasAttribute("mc-squeezed")).map(li => li.getAttribute("item-id")),
      lupe: content.hasAttribute("mc-search-lupe"),
      noLead: content.hasAttribute("mc-no-lead"),
    };
  },
  apply(top, place, lh = false) {
    const content = this.content(top);
    for (const name of lh && place.lh ? this.LH_VARS : []) {
      if (place.lh[name]) {
        setBarVar(top.document, name, place.lh[name]);
      }
    }
    for (const name of this.VARS) {
      if (place.vars[name]) {
        setBarVar(top.document, name, place.vars[name]);
      } else {
        barTarget(top.document).style.removeProperty(name);
      }
    }
    for (const li of content.children) {
      if (li.id != OVERFLOW_ID) {
        li.toggleAttribute("mc-squeezed", place.away.includes(li.getAttribute("item-id")));
      }
    }
    overflowButton(top.document, content).toggleAttribute("mc-squeezed", !place.away.length);
    syncSkipFocus(content);
    content.toggleAttribute("mc-no-lead", !!place.noLead);
    const search = this.searchOf(content);
    lockSearch(content, search, !!place.lupe);
    // (misst das Suchfeld selbst nach, sobald sein Platzhalter steht)
    if (search && place.fit && !search.style.getPropertyValue("--mc-search-fit")) {
      search.style.setProperty("--mc-search-fit", place.fit);
    }
  },
  same(a, b) {
    const near = (x, y) => x == y || Math.abs(parseFloat(x) - parseFloat(y)) <= 1;
    return this.VARS.every(name => near(a.vars[name] || "", b.vars[name] || "")) && near(a.fit || "", b.fit || "") &&
      !!a.lupe == !!b.lupe && !!a.noLead == !!b.noLead && a.away.join() == b.away.join();
  },

  // sichtbare Knöpfe mit linker Kante; gezeigt wird nur, wenn alle da sind und genau wie gemerkt stehen
  places(top) {
    const x = {};
    for (const li of this.content(top).children) {
      const r = li.getAttribute("item-id") == "spacer" ? null : li.getBoundingClientRect();
      if (r?.width) {
        x[li.id == OVERFLOW_ID ? OVERFLOW_ID : li.getAttribute("item-id")] = Math.round(r.left * 2) / 2;
      }
    }
    return x;
  },
  present(top, place) {
    const ids = new Set([...this.content(top)?.children || []].filter(li => !li.hidden).map(li => li.getAttribute("item-id")));
    return Object.keys(place.x).every(id => id == OVERFLOW_ID || ids.has(id));
  },
  inPlace(now, want) {
    const ids = Object.keys(now);
    return ids.length == Object.keys(want).length && ids.every(id => Math.abs(now[id] - want[id]) <= 1);
  },
};

const ThemeSheet = {
  uri: "resource://mailcards/theme.css",
  active: false,
  init() {
    this.active = false;
    if (!Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true)) {
      return;
    }
    try {
      const file = Services.dirsvc.get("ProfD", Ci.nsIFile);
      file.append("chrome");
      file.append("userChrome.css");
      if (file.exists()) {
        const stream = Cc["@mozilla.org/network/file-input-stream;1"].createInstance(Ci.nsIFileInputStream);
        stream.init(file, -1, 0, 0);
        const head = NetUtil.readInputStreamToString(stream, Math.min(stream.available(), 4096));
        stream.close();
        // eigene Kopie für den Start ohne Aufblitzen (EarlyTheme): gilt nur in der
        // aktuellen Fassung – nach einem Update lud Thunderbird noch die alte; gleiche Version mit anderem
        // Design (Testpaket) zählt ebenfalls als alt (Stand in der Kopfzeile)
        const managed = EarlyTheme.versionOf(head);
        if (managed !== null) {
          // (erst in diesem Programmlauf geschrieben – nach einem neuen Paket startet die Erweiterung zweimal, der
          // erste Start schreibt die Datei –: Thunderbird hat beim Öffnen der Fenster noch die alte geladen)
          const started = Services.startup.getStartupInfo().process?.getTime() || 0;
          if (EarlyTheme.current(head) && !(started && file.lastModifiedTime > started)) {
            log("theme: eigene userChrome.css (Start ohne Aufblitzen) ist aktuell");
            return;
          }
        } else if (THEME_MARKERS.some(m => head.includes(m))) {
          log("theme: userChrome.css im Profil hat Vorrang");
          return;
        }
      }
    } catch (e) {
      log("theme check error", String(e).slice(0, 120));
    }
    this.active = true;
  },
  // alle Thunderbird-eigenen Dokumente (wie userChrome.css: chrome://-Seiten)
  // sowie die Inhalts-Tabs Adressbuch, Einstellungen, Add-ons …; nicht die leere
  // Seite dummy.xhtml: sie trägt unsichtbar die Hintergrundseiten der Erweiterungen
  // (dort lud das Design nur die Schrift und scheiterte an ihrer Sicherheitsregel);
  // das Aufgabenfenster auf derselben Seite lädt das Design selbst (openTaskWindow)
  wanted(doc) {
    const url = doc?.documentURI || "";
    if (url == "chrome://extensions/content/dummy.xhtml") {
      return false;
    }
    return url.startsWith("chrome://") ||
      /^about:(addressbook|preferences|addons|accountsettings|accountsetup|message|3pane|import|profiling|downloads|support|config)/.test(url);
  },
  apply(win) {
    if (!this.active || !win || win.__mcTheme == this.uri || !this.wanted(win.document)) {
      return;
    }
    EarlyTheme.retire(win);
    try {
      // nach einem Update: die alte Fassung in schon offenen Seiten ersetzen
      if (win.__mcTheme) {
        try {
          win.windowUtils.removeSheetUsingURIString(win.__mcTheme, win.windowUtils.USER_SHEET);
        } catch {} // gewollt: alte Fassung schon entfernt
      }
      win.windowUtils.loadSheetUsingURIString(this.uri, win.windowUtils.USER_SHEET);
      win.__mcTheme = this.uri;
    } catch {} // Kandidat fürs Protokoll: Design lässt sich im Fenster nicht laden
  },
  // alle Dokumente eines Fensters – auch die der Inhalts-Tabs (Einstellungen,
  // Adressbuch …): deren Browser sind eigene Bäume, nicht Teil des Fensters
  contexts(top) {
    const roots = [top?.browsingContext];
    for (const browserEl of top?.document?.querySelectorAll("browser") || []) {
      roots.push(browserEl.browsingContext);
    }
    const all = new Set();
    for (const root of roots) {
      for (const bc of root?.getAllBrowsingContextsInSubtree?.() || []) {
        all.add(bc);
      }
    }
    return all;
  },
  applyTree(top) {
    for (const bc of this.contexts(top)) {
      this.apply(bc.window); // null für Inhalte in anderen Prozessen (Mails)
    }
  },
  removeAll() {
    for (const top of Services.wm.getEnumerator(null)) {
      for (const bc of this.contexts(top)) {
        const win = bc.window;
        if (win?.__mcTheme) {
          try {
            win.windowUtils.removeSheetUsingURIString(win.__mcTheme, win.windowUtils.USER_SHEET);
          } catch {} // gewollt: Fassung schon entfernt
          delete win.__mcTheme;
        }
      }
    }
  },
};

// ---------------------------------------------------------------------------
// Kalenderfarben: eine Stelle für alle Anzeigen
// ---------------------------------------------------------------------------

// Thunderbirds blasse Standardfarbe (gleich in ESR 153 und 162; Kalender ganz ohne Farbe zeigt Thunderbird ebenso)
// erscheint im Blau der Palette, hell #007AFF, dunkel #0A84FF (--mt-cal-default in spaces.css). Nur die Anzeige:
// die gespeicherte Farbe bleibt, jede andere Farbe auch. Wer eine Kalenderfarbe zeigt, nimmt calendarColor(),
// für Bilder ohne CSS-Variablen calendarColorHex(), nie getProperty("color") direkt.
const CAL_DEFAULT_COLOR = "#A8C2E1";
const CAL_DEFAULT_SHOWN = { light: "#007AFF", dark: "#0A84FF" };
// Farben für neue Kalender und Listen, in dieser Reihenfolge vergeben
const CAL_PALETTE = ["#FF3B30", "#FF9500", "#FFCC00", "#34C759", "#007AFF", "#5856D6", "#AF52DE", "#A2845E"];
function isDefaultCalendarColor(color) {
  return !color || String(color).toUpperCase() == CAL_DEFAULT_COLOR;
}
// fallback: Farbe, wenn es keinen Kalender gibt
function calendarColor(calendar, fallback = "#007AFF") {
  if (!calendar) {
    return fallback;
  }
  let color;
  try {
    color = calendar.getProperty("color");
  } catch {
    return fallback;
  }
  return isDefaultCalendarColor(color) ? `var(--mt-cal-default, ${CAL_DEFAULT_SHOWN.light})` : color;
}
function calendarColorHex(calendar, dark, fallback) {
  const color = calendarColor(calendar, fallback);
  return color.startsWith("var(") ? CAL_DEFAULT_SHOWN[dark ? "dark" : "light"] : color;
}
// erste noch freie Farbe der Palette (die Standardfarbe belegt das Blau, in dem sie erscheint)
function nextCalendarColor(calendars) {
  const used = new Set(calendars.map(c => calendarColorHex(c, false).toUpperCase()));
  return CAL_PALETTE.find(c => !used.has(c)) || CAL_PALETTE[calendars.length % CAL_PALETTE.length];
}
// Thunderbird schreibt je Kalender --calendar-…-backcolor und -forecolor an seine Fenster (Kalenderliste, Termine,
// Today Pane, Terminfenster, Druck); hinter dieser einen Stelle die Standardfarbe ersetzen, samt passender Schrift
const CalendarColors = {
  tracker: null,
  original: null,
  start() {
    if (this.tracker) {
      return;
    }
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    const tracker = cal.view.colorTracker;
    const original = tracker._addCalendarToDocument;
    tracker._addCalendarToDocument = function (doc, calendar) {
      original.call(this, doc, calendar);
      if (isDefaultCalendarColor(calendar.getProperty("color"))) {
        const key = `--calendar-${cal.view.formatStringForCSSRule(calendar.id)}`;
        doc.documentElement.style.setProperty(`${key}-backcolor`, calendarColor(calendar));
        doc.documentElement.style.setProperty(`${key}-forecolor`, cal.view.getContrastingTextColor(CAL_DEFAULT_SHOWN.light));
      }
    };
    this.tracker = tracker;
    this.original = original;
    this.repaint();
  },
  stop() {
    if (!this.tracker) {
      return;
    }
    this.tracker._addCalendarToDocument = this.original;
    this.repaint();
    this.tracker = this.original = null;
  },
  // schon offene Fenster neu einfärben (vor dem ersten Fenster gibt es nichts zu tun)
  repaint() {
    for (const win of this.tracker.windows) {
      for (const calendar of this.tracker.calendars || []) {
        this.tracker._addCalendarToDocument(win.document, calendar);
      }
    }
  },
};
