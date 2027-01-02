/* halo.spaces – Oberfläche (Teil der Experiment-API mailCards).
 *
 * Methoden von CardEnhancer, ausgelagert aus implementation.js: Suchfeld
 * (styleSearch), Seitenleiste und Bereiche (animateSidebar, animateSpaces),
 * Listenköpfe (updateListHeader …), eigene Fenster für Mails und PDF,
 * Symbolleisten (applyToolbarOnce, trackToolbarOffset …), Symbole
 * (registerIconVars) und Kontextmenü der Mail (hookMailContext). Sie stehen
 * hier in der Klasse EnhancerOberflaeche; implementation.js lädt diese Datei
 * mit loadPart() direkt nach CardEnhancer und hängt die Methoden unverändert an
 * CardEnhancer.prototype an (this ist also weiter der CardEnhancer). Zur
 * Ladezeit nur Namen nutzen, die vorher schon da sind; alles andere erst zur
 * Laufzeit. Reihe „Code: implementation.js in Module zerlegen“ 8/8.
 */

"use strict";

// volle Breite der Bereiche-Leiste (CSS-Pixel, wie --mc-spaces-w)
const SPALTE_VOLL = 89;

// Bleiben die Scrollleisten stehen? Am Mac mit „Scrollbalken einblenden:
// Immer“, unter Windows mit „Bildlaufleisten immer anzeigen“ und unter Linux mit
// „Scrollleisten immer anzeigen“; „Automatisch“ (auch mit Maus) und „Beim Scrollen“ nicht
const leistenImmer = (os, einstellung) => ["Darwin", "WINNT", "Linux"].includes(os) && einstellung == "Always";

// ctypes-Modul laden: Thunderbird 163 hat es nach moz-src:/// verschoben, 153 und
// 161 haben es noch unter resource://. Beide Adressen der Reihe nach; erst wenn
// beide fehlen, wird der letzte Fehler geworfen
const ladeCtypes = (importieren = ChromeUtils.importESModule.bind(ChromeUtils)) => {
  const adressen = ["moz-src:///toolkit/components/ctypes/ctypes.sys.mjs", "resource://gre/modules/ctypes.sys.mjs"];
  let fehler;
  for (const adresse of adressen) {
    try {
      return importieren(adresse);
    } catch (e) {
      fehler = e;
    }
  }
  throw fehler;
};

// Symbolleiste anpassen: Bereiche, deren Anordnung der Nutzer bewusst als Thunderbirds Standard
// gespeichert hat (Thunderbird legt sie nicht ab, sie sähen aus wie „nie angepasst“); die Liste
// steht in TOOLBAR_CHOSEN_PREF (Bereichsnamen, Komma getrennt)
const TOOLBAR_CHOSEN_PREF = "extensions.mailcards.toolbarChosen";
const toolbarGewaehlt = (liste, bereich) => String(liste || "").split(",").includes(bereich);
// neue Liste nach dem Speichern: bereiche = [[Name, gleicht Thunderbirds Standard], …]
const toolbarMerker = (liste, bereiche) => {
  const namen = new Set(String(liste || "").split(",").filter(Boolean));
  for (const [name, standard] of bereiche) {
    if (standard) {
      namen.add(name);
    } else {
      namen.delete(name);
    }
  }
  return [...namen].join(",");
};

// Aufräumen des Haken am „Zurücksetzen“ (hookToolbarReset): merkt „abgebrochen“, nimmt den Haken
// weg, falls schon eingehängt, und löscht den Merker am Fenster
// „Send“ im Postausgang: ohne Netz wie Thunderbirds Befehl fragen, ob online gegangen und gesendet werden soll;
// sonst direkt senden, ohne beides im Fenster der Hintergrundweg (bewusst nicht goDoCommand: der Befehl hängt am
// gewählten Ordner der Ordnerliste und könnte aus dem Mailmenü still nichts tun)
const sendOutboxNow = (top, hintergrund = () => sendOutboxInBackground()) => {
  const offline = top?.MailOfflineMgr;
  if (typeof offline?.isOnline == "function" && !offline.isOnline() && typeof offline.goOnlineToSendMessages == "function") {
    offline.goOnlineToSendMessages();
  } else if (typeof top?.SendUnsentMessages == "function") {
    top.SendUnsentMessages();
  } else {
    hintergrund();
  }
};
const toolbarHakenAb = (top, wegnehmen) => {
  wegnehmen.abgebrochen = true;
  wegnehmen.fn?.();
  delete top.__mcResetHook;
};

// Meldet einen Fenster-Helfer an, auch wenn derselbe Name noch von einem früheren Start (ohne Neustart,
// z. B. nach Update oder Neuaufbau) belegt ist: erst abmelden (tut nichts, wenn nicht angemeldet), dann anmelden,
// sodass nach jedem Start die Adresse der laufenden Version gilt. Fehler beim Anmelden wirft sie weiter.
const registerActorFresh = (chromeUtils, name, options) => {
  try {
    chromeUtils.unregisterWindowActor(name);
  } catch {} // gewollt: nicht angemeldet, nichts zu tun
  chromeUtils.registerWindowActor(name, options);
};

const Rollbalken = {
  // Systemeinstellung des Macs (AppleShowScrollBars: "Always", "Automatic",
  // "WhenScrolling"), null ohne Eintrag und auf anderen Systemen. Nur lesend;
  // Thunderbird selbst verrät nur die Darstellung, nicht die Wahl
  einstellung() {
    if (Services.appinfo.OS == "WINNT") {
      // „Bildlaufleisten immer anzeigen“: DynamicScrollbars = 0 (Vorgabe 1)
      try {
        const key = Cc["@mozilla.org/windows-registry-key;1"].createInstance(Ci.nsIWindowsRegKey);
        key.open(key.ROOT_KEY_CURRENT_USER, "Control Panel\\Accessibility", key.ACCESS_READ);
        try {
          return key.readIntValue("DynamicScrollbars") === 0 ? "Always" : null;
        } finally {
          key.close();
        }
      } catch {
        return null; // gewollt: Wert fehlt, dann wie Windows ab Werk (Leisten blenden aus)
      }
    }
    if (Services.appinfo.OS == "Linux") {
      return this.gtk();
    }
    if (Services.appinfo.OS != "Darwin") {
      return null;
    }
    const { ctypes } = ladeCtypes();
    const cf = ctypes.open("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation");
    try {
      const ref = ctypes.voidptr_t, abi = ctypes.default_abi, UTF8 = 0x08000100;
      const create = cf.declare("CFStringCreateWithCString", abi, ref, ref, ctypes.char.ptr, ctypes.uint32_t);
      const copy = cf.declare("CFPreferencesCopyAppValue", abi, ref, ref, ref);
      const text = cf.declare("CFStringGetCString", abi, ctypes.unsigned_char, ref, ctypes.char.ptr, ctypes.long, ctypes.uint32_t);
      const release = cf.declare("CFRelease", abi, ctypes.void_t, ref);
      const app = cf.declare("kCFPreferencesCurrentApplication", ref);
      const key = create(null, "AppleShowScrollBars", UTF8);
      const value = copy(key, app);
      release(key);
      if (value.isNull()) {
        return null;
      }
      const buf = ctypes.char.array(64)();
      const ok = text(value, buf, 64, UTF8);
      release(value);
      return ok ? buf.readString() : null;
    } finally {
      cf.close();
    }
  },
  // Linux: GNOMEs „Scrollleisten immer anzeigen“ (org.gnome.desktop.interface overlay-scrolling = false) steht in
  // GTK als „gtk-overlay-scrolling“, unter Wayland wie unter X11 (dort über XSettings); andere Arbeitsflächen setzen
  // denselben Wert in settings.ini. Thunderbird selbst beachtet ihn nicht. Gelesen aus dem GTK, das Thunderbird
  // schon geladen hat; ohne Anzeige oder ohne GTK 3 null
  gtk() {
    const { ctypes } = ladeCtypes();
    const libs = [];
    try {
      const open = name => {
        const lib = ctypes.open(name);
        libs.push(lib);
        return lib;
      };
      const gtk = open("libgtk-3.so.0");
      const gobject = open("libgobject-2.0.so.0");
      const abi = ctypes.default_abi, ref = ctypes.voidptr_t;
      const GValue = new ctypes.StructType("GValue", [{ type: ctypes.size_t }, { data: ctypes.int64_t.array(2) }]);
      const settings = gtk.declare("gtk_settings_get_default", abi, ref)();
      if (settings.isNull()) {
        return null;
      }
      const value = new GValue();
      const G_TYPE_BOOLEAN = 5 << 2;
      gobject.declare("g_value_init", abi, ref, GValue.ptr, ctypes.size_t)(value.address(), G_TYPE_BOOLEAN);
      // vorab „wahr“: GTK vor 3.24.9 kennt die Einstellung nicht und lässt den Wert stehen – als „falsch“ gelesen, blieben
      // die Leisten dort immer stehen
      gobject.declare("g_value_set_boolean", abi, ctypes.void_t, GValue.ptr, ctypes.int)(value.address(), 1);
      gobject.declare("g_object_get_property", abi, ctypes.void_t, ref, ctypes.char.ptr, GValue.ptr)(settings, "gtk-overlay-scrolling", value.address());
      const overlay = gobject.declare("g_value_get_boolean", abi, ctypes.int, GValue.ptr)(value.address());
      return overlay ? null : "Always";
    } catch (e) {
      log("gtk scrollbar setting error", String(e).slice(0, 120));
      return null;
    } finally {
      libs.forEach(lib => lib.close());
    }
  },
};

// Ausgeblendete Kopien derselben Mail (mailkarten.js isDuplicateAt) unter den ersten rows Zeilen der Ansicht; über
// 5000 Zeilen nicht gezählt (dann bleibt die rohe Trefferzahl). Gruppenköpfe und Zeile 0 zählen nie als Kopie
function hiddenCopyCount(view, rows) {
  if (!view || rows > 5000) {
    return 0;
  }
  let n = 0;
  const memo = new WeakMap(); // rowMemoFor erwartet eine WeakMap je Ansicht
  for (let i = 1; i < rows; i++) {
    if (isDuplicateAt(view, i, memo)) {
      n++;
    }
  }
  return n;
}

class EnhancerOberflaeche {
  // Suchfeld wie Apple Mail: Lupe links, Platzhalter nur „Search“/„Suchen“
  // (ohne „…“ und ohne ⌘+K-Hinweis). Liegt im Shadow-DOM, daher hier statt CSS.
  styleSearch(w) {
    const bar = w.document.querySelector("global-search-bar");
    if (!bar?.shadowRoot || bar.shadowRoot.getElementById("mail-cards-search")) {
      return;
    }
    // eigener Text nur in Sprachen mit eigener Übersetzung (und Englisch) –
    // sonst bleibt Thunderbirds übersetzter Platzhalter
    const own = uiLanguage() != "en" || Services.locale.appLocaleAsBCP47.startsWith("en");
    // langer eigener Platzhalter („Alle Postfächer durchsuchen“) endet bei
    // schmalem Feld mit „…“ statt mitten im Wort
    // (Platzhalter als Block, damit sich messen lässt, ob er noch ganz hineinpasst)
    const ellipsis = `::slotted([slot="placeholder"]) { display: block !important; overflow: hidden !important; white-space: nowrap !important;${own ? " text-overflow: ellipsis !important;" : ""} }`;
    const style = w.document.createElementNS("http://www.w3.org/1999/xhtml", "style");
    style.id = "mail-cards-search";
    // Nur Lupe (Kreis 38 px): Innenabstände samt Rand höchstens so breit wie das Feld, sonst bleibt es breiter als sein Platz
    // (42 px, mit Kapseln 82 px) und läuft rechts unter den Knopf der Today-Pane; dazu die Lupe mittig (6 statt 4 px).
    // Beides folgt stufenlos der Feldbreite, damit beim Gleiten nichts springt; ab 50 px gelten 30, 10 und 4 px
    style.textContent = `
      .button { inset-inline-start: clamp(4px, calc(25px - 50%), 6px) !important; inset-inline-end: auto !important; }
      input { padding-inline: clamp(30px, calc(76px - 100%), 36px) clamp(0px, calc(100% - 38px), 10px) !important; }
      /* (als Lupe ohne ×, es stünde rechts neben dem Feld; --mc-search-lock siehe lockSearch) */
      input::-moz-search-clear-button { inline-size: clamp(0px, calc((var(--mc-search-lock, 999px) - 40px) * 999), 22px) !important; }
      /* (beim Gleiten blendet das × mit der Feldbreite ein, --mc-search-x siehe glideSearch) */
      input::-moz-search-clear-button { opacity: var(--mc-search-x, 1) !important; }
      div { inset-inline-start: 30px !important; inset-inline-end: 10px !important; }
      ${ellipsis}
      :host([mc-growing]) input:focus-visible {
        outline-color: color-mix(in srgb, var(--focus-outline-color) var(--mc-search-ring, 0%), transparent) !important;
        /* (Fokusgrund erst mit dem Ring: ohne ihn stünde die Lupe beim Wachsen ohne Fläche im Weiß) */
        background-color: color-mix(in srgb, var(--search-bar-focus-background) var(--mc-search-ring, 0%), var(--search-bar-background)) !important;
      }
    `;
    bar.shadowRoot.appendChild(style);

    const placeholder = bar.querySelector('[slot="placeholder"]');
    const l10nId = placeholder?.getAttribute("data-l10n-id");
    if (placeholder && own) {
      placeholder.removeAttribute("data-l10n-id");
      placeholder.textContent = tr("Search");
    }
    // Feld höchstens so breit wie Lupe + Platzhalter + Innenabstand (in allen
    // Bereichen, auch bei breitem Fenster); wird es schmaler, endet der Zusatz
    // mit „…“, das erste Wort („Search“, „Kontakte“) aber nie abgeschnitten –
    // passt nicht einmal das, nur die Lupe. Gemessen wird der Text selbst
    // (Range), nicht sein Kasten, und gegen die sichtbare Innenbreite des Felds
    const li = bar.closest("li");
    const canvas = w.document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    const textWidth = (node, end) => {
      const range = w.document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, end);
      return range.getBoundingClientRect().width;
    };
    const fitPlaceholder = () => {
      const node = placeholder?.firstChild;
      if (!node || node.nodeType != 3 || !node.length) {
        return;
      }
      const text = node.data;
      const caps = bar.__mcCapsWidth || 0;
      const full = textWidth(node, text.length);
      if (caps) {
        // (der Platzhalter ist dann ausgeblendet und lässt sich nicht messen) Lupe, Kapseln, Platz für
        // etwa zwölf Zeichen, Kreuz; der Text beginnt hinter dem sichtbaren Teil der Kapseln
        setVar(li, "--mc-search-fit", `${Math.ceil(32 + caps + 90 + 28)}px`);
        bar.__mcCapsFollow?.();
        return;
      }
      if (!full) {
        return; // (noch nicht dargestellt)
      }
      const space = text.indexOf(" ");
      const word = space > 0 ? textWidth(node, space) : full;
      const ctx = canvas.getContext("2d");
      ctx.font = w.getComputedStyle(placeholder).font;
      const dots = ctx.measureText("…").width;
      // 30 px links (Lupe), 14 px rechts
      const fit = `${Math.ceil(30 + full + 14)}px`;
      if (li && li.style.getPropertyValue("--mc-search-fit") != fit) {
        li.style.setProperty("--mc-search-fit", fit);
      }
      const inner = bar.getBoundingClientRect().width - 30 - 10;
      const shown = inner + 1 >= full || inner >= word + (space > 0 ? dots : 0);
      placeholder.style.visibility = shown ? "" : "hidden";
    };
    const ro = placeholder ? new w.ResizeObserver(fitPlaceholder) : null;
    ro?.observe(placeholder);
    ro?.observe(bar);
    // anderer Bereich bzw. Ordner: neuer Text, neue Breite
    const mo = placeholder ? new w.MutationObserver(fitPlaceholder) : null;
    mo?.observe(placeholder, { childList: true, characterData: true, subtree: true });
    fitPlaceholder();
    bar.__mcFit = fitPlaceholder;
    this.restorers.push(() => {
      delete bar.__mcFit;
      ro?.disconnect();
      mo?.disconnect();
      li?.style.removeProperty("--mc-search-fit");
      placeholder?.style.removeProperty("visibility");
      style.remove();
      if (placeholder && l10nId) {
        placeholder.setAttribute("data-l10n-id", l10nId);
        w.document.l10n?.translateElements([placeholder]);
      }
    });
  }

  // Ordnerliste ein-/ausblenden wie in Apple Mail: die Ordnerliste bleibt
  // stehen, Mailliste und Mail schieben sich mit ihrer linken Kante nach links
  // darüber und decken sie zu (beim Einblenden umgekehrt). Dauer und Kurve sind die macOS-Standardwerte für
  // Seitenleisten: 0,25 s, cubic-bezier(0.25, 0.1, 0.25, 1).
  // Thunderbird steuert die Breite über --folderPaneSplitter-width am Raster.
  // reverse: Klick während der Animation kehrt sie an der aktuellen Stelle um
  // (sonst, z. B. bei der Automatik, wird er ignoriert)
  // column: die Bereiche-Leiste läuft gleichzeitig mit (Seitenleisten-Knopf) –
  // die Ansicht wird dabei Bild für Bild breiter bzw. schmaler; im vertikalen
  // Layout nimmt die Leseansicht das gleich mit auf, statt im letzten Bild zu
  // springen
  animateSidebar(ab, splitter, onDone, reverse = false, column = false) {
    if (ab.__mcAnimating) {
      if (reverse) {
        ab.__mcReverse?.();
      }
      return;
    }
    const pane = ab.document.getElementById("folderPane");
    const grid = splitter.parentNode;
    const prop = "--folderPaneSplitter-width";
    const DURATION = motionMs(250);
    const curve = cubicBezier(0.25, 0.1, 0.25, 1);
    const collapsing = !splitter.isCollapsed;
    // Leseansicht vor jeder Änderung messen (beim Einblenden klappt Thunderbird
    // die Ordnerliste gleich auf und nimmt ihr die Breite)
    const msgBefore = ab.document.getElementById("messagePane")?.getBoundingClientRect().width || 0;
    // ebenso die Mailliste: nach dem Aufklappen hält die Leseansicht ihre volle Breite, die Liste stand dann auf
    // ihrer Mindestbreite (300 statt 460 px), und das Mitführen (listAt) hielt sie die ersten Bilder dort fest
    const threadPane = ab.document.getElementById("threadPane");
    const listStart = threadPane?.getBoundingClientRect().width || 0;
    let full;
    if (collapsing) {
      full = pane.getBoundingClientRect().width;
      // (gilt nur, solange Fenster und gespeicherte Breite gleich bleiben)
      pane.__mcShown = { full, grid: grid.getBoundingClientRect().width, saved: splitter.width };
    } else {
      splitter.isCollapsed = false;
      // Zielbreite: so breit wie vor dem Ausblenden (in engen Fenstern schmaler
      // als die gespeicherte des Teilers – sonst sprang sie im letzten Bild),
      // sonst die gespeicherte – gemessen wäre sie hier noch zu schmal (die
      // Leseansicht hält im Raster noch ihre volle Breite)
      const shownBefore = pane.__mcShown;
      const same = shownBefore && Math.abs(shownBefore.grid - grid.getBoundingClientRect().width) < 2 && shownBefore.saved == splitter.width;
      full = same ? shownBefore.full : Math.max(splitter.width || 0, pane.getBoundingClientRect().width);
      delete pane.__mcShown;
    }
    if (!full) {
      return;
    }
    const saved = grid.style.getPropertyValue(prop);
    // Vertikales Layout: die Mailliste ist die flexible Spalte – sie würde jedes
    // Bild breiter/schmaler und neu umbrochen (Karten), das ruckelt. Stattdessen
    // nimmt die Leseansicht die Breite auf, die Liste bleibt stehen
    const msgSplitter = ab.paneLayout?.messagePaneSplitter;
    const msgPane = ab.document.getElementById("messagePane");
    const vertical = Services.prefs.getIntPref("mail.pane_config.dynamic", 0) == 2 && msgSplitter && msgPane &&
      !msgSplitter.isCollapsed && msgBefore > 0;
    // Ausgangsbreite der Leseansicht vor dem Aufklappen – sonst schrumpfte sie beim
    // Einblenden währenddessen weiter und spränge am Ende zurück
    const msgStart = vertical ? msgBefore : 0;
    const msgProp = "--messagePaneSplitter-width";
    const msgSaved = vertical ? grid.style.getPropertyValue(msgProp) : "";
    // die Leseansicht ist etwas breiter als ihre Rastervariable (Rand/Teiler,
    // unter Windows samt Bildlaufleiste gut 12 px) – abziehen
    const msgVar = vertical ? parseFloat(ab.getComputedStyle(grid).getPropertyValue(msgProp)) : NaN;
    const msgExtra = Number.isFinite(msgVar) && Math.abs(msgBefore - msgVar) < 24 ? msgBefore - msgVar : 0;
    const inner = [...pane.children];
    // Inhalt der Ordnerliste behält seine volle Breite und bleibt stehen –
    // er wird nur von rechts her zugedeckt
    inner.forEach(el => (el.style.minWidth = `${full}px`));
    pane.style.overflow = "hidden";
    pane.style.minWidth = "0px"; // Thunderbirds Mindestbreite (100 px) würde die Animation stoppen
    pane.classList.add("mc-side-anim"); // (auch unsere 160 px)
    // Der Teiler fixiert die Ordnerliste beim Ändern der Fenstergröße mit
    // „width: …px !important“ – das hält sonst das Raster fest
    // (beim Ausblenden merken: das Einblenden stellt sie wieder her – ohne sie
    // legte Windows die Ordnerliste 11 px schmaler an als vorher)
    const lockedWidth = pane.style.getPropertyValue("width") || (collapsing ? "" : pane.__mcLockedWidth || "");
    if (collapsing) {
      pane.__mcLockedWidth = lockedWidth;
    } else {
      delete pane.__mcLockedWidth;
    }
    pane.style.removeProperty("width");
    // Endzustand vorab herstellen und messen (im selben Schritt, nichts wird
    // gezeichnet): danach greifen noch „Mailliste behält ihre Breite“ und die
    // Mindestbreite der Leseansicht – die Animation läuft genau dorthin, statt
    // im letzten Bild zu springen
    let endFolder = collapsing ? 0 : full;
    let endMsg = vertical ? (collapsing ? msgStart + full : msgStart - full) : 0;
    let endMsgProp = "";
    // Breite der Mailliste im Endzustand (0 = nicht gemessen)
    let listEnd = 0;
    if (vertical) {
      const startProp = grid.style.getPropertyValue(prop);
      const startMsgProp = grid.style.getPropertyValue(msgProp);
      grid.style.setProperty(prop, collapsing ? "0px" : saved || `${full}px`);
      grid.style.setProperty(msgProp, `${Math.max(0, Math.round(endMsg - msgExtra))}px`);
      if (!collapsing) {
        // eingeblendet gelten wieder Mindestbreite und Sperre der Ordnerliste
        pane.style.minWidth = "";
        pane.classList.remove("mc-side-anim");
        if (lockedWidth) {
          pane.style.setProperty("width", `${full}px`, "important");
        }
      }
      this.offsetUpdaters?.forEach(fn => fn());
      // „Mailliste behält ihre gemerkte Breite“ gilt auch für diesen Endzustand. Thunderbird 160 hält die Liste
      // selbst fest (width … !important), die Leseansicht bekommt den Rest. Die ESR 153 tut das nicht: dort folgt
      // die Liste der Rastervariable der Leseansicht, und das Nachführen (keepListWidth) ruht, solange die
      // Bereiche-Leiste mitläuft – die Bewegung endete mit der engen Liste (382 statt 460 px), erst 30 ms nach dem
      // Ende sprang sie samt allen Knöpfen der Toolbar auf ihre Breite (am Mac 77 px, unter Linux 9 px), und jedes
      // zweite Mal blieb sie eng, weil Thunderbirds Teiler den Wert schon für gesetzt hielt. Darum hier gleich
      // ausrechnen: was die Liste von ihrer gemerkten Breite abweicht, bekommt bzw. gibt die Leseansicht
      // (nicht, wenn spaces.css die Liste auf den Platz begrenzt, und nie unter die Mindestbreite der Leseansicht)
      const listEl = ab.document.getElementById("threadPane");
      const listRect = listEl?.getBoundingClientRect();
      const listNow = listRect?.width || 0;
      // Platz der Liste bis zum Teiler: Thunderbird 160 hält die Liste per CSS auf ihrer Breite, ihre Rasterspalte
      // kann trotzdem breiter sein (gerundete Rastervariable, z. B. 401 zu 400 px). Dann lag zwischen Linie und
      // Schatten 1 px Grund, das sah wie eine doppelte Linie aus (GitHub #84). Gemessen ab dem Beginn der Spalte des
      // Teilers (er ragt mit negativem Rand über die Liste), wie keepListWidth
      const splitStart = msgSplitter.getBoundingClientRect().left - (parseFloat(ab.getComputedStyle(msgSplitter).marginInlineStart) || 0);
      const listGap = listRect ? splitStart - listRect.right : 0;
      const listSpan = listNow + (listGap >= 0.5 ? listGap : 0);
      const listWant = Services.prefs.getIntPref(LIST_WIDTH_PREF, LIST_WIDTH_DEFAULT);
      const listCap = listEl ? parseFloat(ab.getComputedStyle(listEl).maxWidth) : NaN;
      const msgNow = parseFloat(grid.style.getPropertyValue(msgProp));
      if (listNow && Number.isFinite(msgNow) && Math.abs(listSpan - listWant) >= 1 &&
          !(Number.isFinite(listCap) && listNow < listWant - 0.5 && listNow >= listCap - 0.5)) {
        const msgMin = (parseFloat(ab.getComputedStyle(msgPane).minWidth) || 300) - msgExtra;
        const msgNext = Math.max(msgMin, msgNow + listSpan - listWant);
        grid.style.setProperty(msgProp, `${Math.round(msgNext)}px`);
      } else if (listNow && Number.isFinite(msgNow) && listGap >= 0.5) {
        // Liste begrenzt (oder schon richtig breit), ihre Spalte aber breiter: die Lücke bekommt die Mail
        grid.style.setProperty(msgProp, `${Math.round(msgNow + listGap)}px`);
      }
      listEnd = listEl?.getBoundingClientRect().width || 0;
      endFolder = collapsing ? 0 : pane.getBoundingClientRect().width;
      endMsg = msgPane.getBoundingClientRect().width;
      endMsgProp = grid.style.getPropertyValue(msgProp) || ab.getComputedStyle(grid).getPropertyValue(msgProp);
      pane.style.minWidth = "0px";
      pane.classList.add("mc-side-anim");
      pane.style.removeProperty("width");
      grid.style.setProperty(prop, startProp || `${collapsing ? full : 0}px`);
      if (startMsgProp) {
        grid.style.setProperty(msgProp, startMsgProp);
      } else {
        grid.style.removeProperty(msgProp);
      }
    }
    // Breite der Ansicht am Anfang (mit der Bereiche-Leiste ändert sie sich)
    const gridStart = column ? grid.getBoundingClientRect().width : 0;
    const grow = () => (column ? grid.getBoundingClientRect().width - gridStart : 0);
    // Fortschritt der Animation (0 → 1); steht vor msgAt, das ihn liest
    let k = 0;
    // Leseansicht für den aktuellen Fortschritt k und die aktuelle Breite der
    // Ansicht setzen. Mit der Bereiche-Leiste ruft auch deren Animation das in
    // jedem ihrer Bilder auf: sie startet ein Bild früher und läuft im
    // Hauptfenster – sonst nahm die Mailliste je Bild deren Schritt auf
    // (ESR: bis 27 px hin und her)
    const msgAt = (dazu = grow()) => {
      const from = msgStart - msgExtra;
      const to = parseFloat(endMsgProp);
      return (Number.isFinite(to) ? from + (to - from) * curve(k) : msgStart + (endMsg - msgStart) * curve(k) - msgExtra) + dazu;
    };
    // Liste begrenzt (spaces.css hält sie mit max-width auf dem Platz): Die Seitenleiste hält sie nicht mehr über
    // --mt-list-hold fest. Ihre Rasterspalte bekommt in jedem Bild schon min(eigene Breite, max-width nach spaces.css);
    // eine gleichmäßig geführte Breite blieb dahinter zurück und ließ zwischen Liste und Teiler eine Lücke (gemessen bis
    // 16 px bei 443 → 460 px, Linux-CI 52844018097). Ohne Halten füllt die Liste ihre Spalte und folgt der Ordnerliste
    // je Bild. (Die Today-Pane führt die Variable weiter selbst; was „side“ hielt, räumt listFree weg)
    const listFree = () => {
      if (threadPane?.__mcListHold == "side") {
        delete threadPane.__mcListHold;
        threadPane.style.removeProperty("--mt-list-hold");
      }
    };
    const top = column && vertical ? ab.browsingContext?.topChromeWindow : null;
    // spalte: Breite, die die Bereiche-Leiste gerade gesetzt hat. Was sie weniger braucht, wird die Ansicht breiter – das
    // steht damit fest und muss nicht gemessen werden. Gemessen ließ es Thunderbird die ganze Mailansicht samt geöffneter
    // Mail erst mit der neuen Breite des Fensters und gleich danach noch einmal mit der neuen Breite der Mail anordnen,
    // in jedem Bild. Beim ersten Aufruf wird verglichen; passt die Rechnung nicht (andere Breite der Leiste), wird wie bisher
    // gemessen. Kanten liegen auf ganzen Bildpunkten des Bildschirms, darum gerundet
    let spalteStart = null; // Breite der Bereiche-Leiste bei gridStart, false: passt nicht
    const follow = spalte => {
      if (ab.closed) {
        return;
      }
      let dazu;
      if (Number.isFinite(spalte) && spalteStart !== false) {
        const dpr = ab.devicePixelRatio || 1;
        const px = Math.round(spalte * dpr) / dpr;
        if (spalteStart === null) {
          dazu = grow();
          const start = dazu + px;
          spalteStart = [0, SPALTE_VOLL].find(v => Math.abs(v - start) < 0.75) ?? false;
        } else {
          dazu = spalteStart - px;
        }
      }
      grid.style.setProperty(msgProp, `${Math.max(0, msgAt(dazu))}px`);
    };
    if (top) {
      top.__mcColumnFollow = follow;
    }
    // am Ende loslassen – läuft die Bereiche-Leiste noch, übernimmt sie das
    // (ruft follow ein letztes Mal und löscht es)
    const unfollow = () => {
      if (top?.__mcColumnFollow == follow && !top.__mcSpacesAnimating) {
        delete top.__mcColumnFollow;
      }
    };
    let relocked = false;
    ab.__mcAnimating = true;
    // Die Uhr läuft erst ab dem ersten gezeichneten Bild: beim Einblenden baut
    // Thunderbird die Ordnerliste zuerst neu auf, das würde sonst den Anfang
    // der Bewegung verschlucken und sie ruckartig starten lassen.
    // (Takt, Umkehr bei erneutem Klick und Bildablauf: der gemeinsame animiere())
    let anim = null;
    ab.__mcReverse = () => anim?.umkehren();
    // Breite der Ordnerliste und der Leseansicht für den Fortschritt k setzen
    const apply = () => {
      const shown = collapsing ? 1 - curve(k) : curve(k); // sichtbarer Anteil 1 → 0 bzw. 0 → 1
      const width = vertical ? (collapsing ? endFolder + (full - endFolder) * shown : endFolder * shown) : full * shown;
      grid.style.setProperty(prop, `${width}px`);
      // Mindestbreite = aktuelle Breite: die Spalte verhält sich wie am Ende (in
      // engen Fenstern hielt das Raster sie sonst bei 150 px fest, und sie
      // sprang im letzten Bild auf ihre Mindestbreite von 160 px)
      pane.style.minWidth = `${width}px`;
      if (vertical) {
        // Leseansicht gleichmäßig von ihrer Ausgangs- zur gemessenen Endbreite – als
        // Rastervariable, damit das letzte Bild genau dem Endwert entspricht (unter
        // Windows ändert sich unterwegs der Zuschlag für die Bildlaufleiste)
        grid.style.setProperty(msgProp, `${Math.max(0, msgAt())}px`);
      }
    };
    // sichtbarer Fortschritt 0 → 1 vom Anfang zum Ende (für Werte der Toolbar, die mitgleiten)
    ab.__mcFortschritt = () => curve(k);
    // Endzustand kurz herstellen (Platzaufteilung der Toolbar vorab rechnen, siehe toggleSidebar)
    ab.__mcJump = to => {
      const keep = k;
      k = to;
      apply();
      k = keep;
    };
    const bildSetzen = kk => {
      k = kk;
      // setzt Thunderbird währenddessen eine neue Sperre, gilt sie dem
      // Zwischenstand – entfernen und am Ende durch die volle Breite ersetzen
      if (pane.style.getPropertyPriority("width") == "important") {
        relocked = true;
        pane.style.removeProperty("width");
      }
      apply();
      this.offsetUpdaters?.forEach(fn => fn());
    };
    const ende = kk => {
      k = kk;
      delete ab.__mcReverse;
      delete ab.__mcJump;
      delete ab.__mcFortschritt;
      delete ab.__mcGapRun;
      delete ab.__mcMidRun;
      ab.__mcMidEnde?.();
      delete ab.__mcMidEnde;
      unfollow();
      listFree();
      inner.forEach(el => (el.style.minWidth = ""));
      pane.style.overflow = "";
      pane.style.minWidth = "";
      pane.classList.remove("mc-side-anim");
      if (k <= 0) {
        // umgekehrt und wieder am Anfang: Ausgangszustand herstellen
        if (vertical) {
          if (msgSaved) {
            grid.style.setProperty(msgProp, msgSaved);
          } else {
            grid.style.removeProperty(msgProp);
          }
        }
        if (collapsing) {
          // bleibt eingeblendet
          delete pane.__mcShown;
          delete pane.__mcLockedWidth;
          if (saved) {
            grid.style.setProperty(prop, saved);
          } else {
            grid.style.removeProperty(prop);
          }
          if (lockedWidth || relocked) {
            pane.style.setProperty("width", `${full}px`, "important");
          }
        } else {
          // bleibt ausgeblendet (wie vorher, samt Breite fürs nächste Einblenden)
          pane.__mcShown = { full, grid: grid.getBoundingClientRect().width, saved: splitter.width };
          pane.__mcLockedWidth = lockedWidth;
          splitter.isCollapsed = true;
        }
        ab.__mcAnimating = false;
        onDone?.();
        ab.setTimeout(() => this.offsetUpdaters?.forEach(fn => fn()), 30);
        return;
      }
      if ((lockedWidth || relocked) && !collapsing) {
        pane.style.setProperty("width", `${full}px`, "important");
      }
      if (vertical) {
        // Endbreite der Leseansicht wie beim Ziehen am Teiler übernehmen (Thunderbird speichert sie)
        // Endbreite direkt als Rastervariable (wie Thunderbirds Teiler es tut) – über
        // msgSplitter.width rechnet Thunderbird selbst um, die Liste sprang dann ein Bild lang
        const msg = Math.round(endMsg - msgExtra);
        if (endMsgProp && column && Number.isFinite(parseFloat(endMsgProp))) {
          grid.style.setProperty(msgProp, `${parseFloat(endMsgProp) + grow()}px`);
        } else if (endMsgProp) {
          grid.style.setProperty(msgProp, endMsgProp);
        } else if (msg > 0) {
          grid.style.setProperty(msgProp, `${msg}px`);
        } else if (msgSaved) {
          grid.style.setProperty(msgProp, msgSaved);
        } else {
          grid.style.removeProperty(msgProp);
        }
      }
      if (collapsing) {
        splitter.isCollapsed = true; // setzt die Variable selbst auf 0px
        // ESR 153 gibt die 1-px-Spur des Teilers erst danach frei – die Liste
        // wäre ein Bild lang breiter: Leseansicht im selben Schritt angleichen
        // (Bezug ist die vorab gemessene Endbreite der Liste, nicht ihre Breite am Anfang: kehrt sie beim Ausblenden
        // von der engen auf ihre gemerkte Breite zurück, drückte der Ausgleich sie sonst wieder auf die enge)
        // Gemessen wird der Platz der Liste bis zur Spalte des Teilers, nicht nur die Liste: Thunderbird 160 hält
        // sie mit „width … !important“ fest, die frei werdenden Spuren landeten dann neben ihr in ihrer Rasterspalte
        // (1 px Grund zwischen Linie und Schatten, GitHub #84). Gleicht das erst keepListWidth über
        // msgSplitter.width aus, stößt das Thunderbirds „Größe mit dem Fenster wiederherstellen“ an: das läuft bis
        // ins nächste Einblenden weiter, setzt dort mitten in der Bewegung die alte Breite der Mail und hält die
        // Liste 2 px schmaler fest (Knöpfe der Toolbar springen zurück, Release-CI 48701778041)
        const listRef = listEnd || listStart;
        if (vertical && listRef) {
          const listRect = threadPane.getBoundingClientRect();
          const splitStart = msgSplitter.getBoundingClientRect().left - (parseFloat(ab.getComputedStyle(msgSplitter).marginInlineStart) || 0);
          const gapEnd = splitStart - listRect.right;
          const drift = (listRect.width || listRef) + (listRect.width && gapEnd >= 0.5 ? gapEnd : 0) - listRef;
          if (Math.abs(drift) >= 0.5) {
            const now = parseFloat(grid.style.getPropertyValue(msgProp)) || parseFloat(ab.getComputedStyle(grid).getPropertyValue(msgProp));
            if (Number.isFinite(now)) {
              grid.style.setProperty(msgProp, `${now + drift}px`);
            }
          }
        }
      } else if (saved) {
        grid.style.setProperty(prop, saved);
      } else {
        grid.style.removeProperty(prop);
      }
      ab.__mcAnimating = false;
      onDone?.();
      ab.setTimeout(() => this.offsetUpdaters?.forEach(fn => fn()), 30);
    };
    // erstes Bild sofort setzen, damit nichts aufblitzt (auch nach der Vorab-
    // Messung des Endzustands, die Thunderbirds Teiler mit verstellt)
    grid.style.setProperty(prop, `${collapsing ? full : 0}px`);
    pane.style.minWidth = `${collapsing ? full : 0}px`;
    if (vertical) {
      grid.style.setProperty(msgProp, `${msgStart - msgExtra}px`);
    }
    // Toolbar-Knöpfe gleich an den Anfang – sonst standen sie ein Bild lang
    // am Endplatz der Vorab-Messung bzw. an Thunderbirds sofort voller
    // Breite und sprangen dann zurück (Flackern oben beim Einblenden); die
    // Platzaufteilung bleibt die des Endes (__mcAnimating)
    this.offsetUpdaters?.forEach(fn => fn());
    pane.getBoundingClientRect(); // Aufbau der Ordnerliste jetzt erzwingen, nicht im ersten Bild
    // apply() rechnet den Verlauf selbst aus k: der Takt liefert hier k unverändert
    anim = animiere(ab, { dauer: DURATION, kurve: p => p, bild: (p, kk) => bildSetzen(kk), ende });
  }

  // Titel und Anzahl der Kopfzeile aus dem aktuellen Mail-Tab übernehmen
  // Stern-Knopf der Symbolleiste: gefüllt, wenn die (erste) gewählte Mail
  // im vorderen Tab einen Stern hat
  updateStarButton(w) {
    const li = w?.document?.querySelector('#unifiedToolbarContent > li[item-id="mark-as"]');
    if (!li) {
      return;
    }
    let starred = false;
    try {
      const tab = w.document.getElementById("tabmail")?.currentTabInfo;
      // Konversation mit umrandeter Karte: deren Stern, nicht der der Listen-Mail (der Befehl wirkt auf die Karte)
      const onCard = tab?.mode?.name == "mail3PaneTab" ? cardHdrOf(tab.chromeBrowser?.contentWindow) : null;
      starred = !!cardStateHdrs(onCard, tab?.message ? [tab.message] : [])[0]?.isFlagged;
    } catch {} // gewollt: kein Tab oder keine Nachricht, nicht markiert
    li.toggleAttribute("mc-starred", starred);
  }

  // Trefferzahl einer Suche: Thunderbirds Zähler der Ansicht läuft beim Start
  // jeder Suche wieder von 0 an, während die gemerkten Treffer schon in der
  // Liste stehen – darum mindestens die Zeilen der Liste (ohne Gruppenköpfe)
  searchHitCount(ab) {
    const view = ab.gDBView;
    let n = 0;
    try {
      n = view?.numMsgsInView || 0;
    } catch {} // gewollt: Ansicht ohne Zähler, dann nur die Zeilen
    const rows = view?.rowCount || 0;
    if (rows <= n) {
      return Math.max(n ? 1 : 0, n - this.hiddenCopies(view, rows));
    }
    let mails = rows;
    if (view.viewFlags & Ci.nsMsgViewFlagsType.kGroupBySort) {
      const DUMMY = 0x20000000; // MSG_VIEW_FLAG_DUMMY: Kopfzeile einer Gruppe
      for (let i = 0; i < rows; i++) {
        if (view.getFlagsAt(i) & DUMMY) {
          mails--;
        }
      }
    }
    const total = Math.max(n, mails);
    return Math.max(total ? 1 : 0, total - this.hiddenCopies(view, rows));
  }

  // hiddenCopyCount je Ansicht und Zeilenzahl nur einmal (während eine Suche Treffer nachliefert, ändert sich die
  // Zeilenzahl oft); der Merker hält die Ansicht bis zur nächsten Suche bzw. bis die Suche geschlossen ist
  hiddenCopies(view, rows) {
    // (Sortierung im Schlüssel: nach dem Umsortieren stehen Kopien anders, die Zeilenzahl bleibt gleich)
    const key = `${rows}|${view?.sortType}|${view?.sortOrder}|${view?.viewFlags}`;
    const last = this._copyCount;
    if (last?.view == view && last.key == key) {
      return last.n;
    }
    const n = hiddenCopyCount(view, rows);
    this._copyCount = { view, key, n };
    return n;
  }

  updateListHeader(w) {
    const d = w.document;
    const box = d.getElementById("mcListHeader");
    const tab = d.getElementById("tabmail")?.currentTabInfo;
    if (box && tab?.mode?.name == "addressBookTab") {
      const cw = tab.browser?.contentWindow;
      this.updateAbHeader(box, cw);
      // Seite beim Tabwechsel noch nicht aufgebaut (langsamer Rechner, frisch geöffnetes Adressbuch): Titel, Anzahl
      // und Fokus-Umleitung erst, wenn Thunderbird sie fertig meldet – sonst blieben sie aus, bis man den Tab wechselt
      // (Pfeiltasten wirkten nach „Abbrechen“ eines neuen Kontakts nicht, die Kopfzeile zeigte die der Mailliste)
      const browser = tab.browser;
      if (browser && !cw?.__mcHeaderHook && !browser.__mcAbWait) {
        browser.__mcAbWait = true;
        browser.addEventListener("about-addressbook-ready", () => {
          delete browser.__mcAbWait;
          w.setTimeout(() => this.updateListHeader(w), 0);
        }, { capture: true, once: true });
      }
      return;
    }
    if (box && tab?.mode?.name == "tasks") {
      this.updateTaskHeader(w, box);
      return;
    }
    const ab = d.getElementById("tabmail")?.currentAbout3Pane;
    this.syncQuickFilterToggle(w);
    if (!box || !ab?.document) {
      return;
    }
    const filter = box.querySelector(".mc-lh-filter");
    if (filter) {
      const on = this.unreadFilterOn(ab);
      filter.setAttribute("aria-pressed", String(on));
      filter.title = tr(on ? "Disable Message Filter" : "Enable Message Filter");
    }
    const more = box.querySelector(".mc-lh-more");
    if (more) {
      more.title = tr("Sort by"); // (Aufgaben und Adressbuch setzen einen eigenen Titel)
    }
    const title = box.querySelector(".mc-lh-title");
    const count = box.querySelector(".mc-lh-count");
    try {
      const folder = ab.gFolder;
      // Abschnitt „Search“ in der Ordnerliste (Bereich der Suche) ein- bzw. ausblenden
      this.renderSearchSection(ab);
      if (this.isSearchFolder(folder)) {
        // Suche wie Apple Mail: „Searching – All Mailboxes“ (bzw. Konto oder Postfach), darunter „12 results“
        const n = this.searchHitCount(ab);
        const base = this.searchBase(ab);
        const scope = this.isUnifiedFolder(base) ? tr("All Mailboxes")
          : base.isServer ? (base.server.type == "none" ? localFoldersName() : base.server.prettyName) : appleFolderName(base);
        title.textContent = tr("Searching – {scope}", { scope });
        count.textContent = tr(n == 1 ? "{n} result" : "{n} results", { n: n.toLocaleString(Services.locale.appLocaleAsBCP47) });
        return;
      }
      this._copyCount = null; // Suche geschlossen: Ansicht nicht festhalten
      title.textContent = folder ? appleFolderTitle(folder) : ab.document.title || "";
      count.classList.toggle("mc-lh-filtered", this.unreadFilterOn(ab));
      if (this.unreadFilterOn(ab)) {
        // wie Apple Mail: „Gefiltert nach: Ungelesen“ statt der Anzahl
        const labels = FILTER_CHOICES.filter(([key]) => this.filterCriteria().includes(key)).map(([, label]) => tr(label));
        count.textContent = tr("Filtered by: {list}", { list: labels.join(", ") });
        return;
      }
      const n = folder?.getTotalMessages(false) || ab.gDBView?.numMsgsInView || 0;
      count.textContent = folder || ab.gDBView
        ? tr(n == 1 ? "{n} message" : "{n} messages", { n: n.toLocaleString(Services.locale.appLocaleAsBCP47) })
        : "";
    } catch (e) {
      log("list header error", e);
    }
  }

  // Kopfzeile über der Aufgabenliste: gewählter Filter („Current Tasks“ …) und
  // Anzahl der Aufgaben; Filter-Knopf getönt, wenn nicht der Standardfilter gilt
  updateTaskHeader(w, box) {
    const d = w.document;
    const group = d.getElementById("task-tree-filtergroup");
    const tree = d.getElementById("calendar-task-tree");
    const radio = group && ([...group.querySelectorAll("radio")].find(r => r.selected || r.value == group.value));
    const own = TASK_LISTS.find(([key]) => isTaskListFilter(tree?.getAttribute("filterValue"), key));
    box.querySelector(".mc-lh-title").textContent = own ? tr(own[1]) : radio?.label || radio?.getAttribute("label") || tr("Tasks");
    const n = tree?.mTaskArray?.length || 0;
    let count = tr(n == 1 ? "{n} task" : "{n} tasks", { n: n.toLocaleString(Services.locale.appLocaleAsBCP47) });
    // Hinweis „bitte einen beschreibbaren Kalender wählen“ unter dem Titel (wie Apple
    // Erinnerungen) statt neben dem „+“ – dort stehen jetzt die Aktionen
    const field = d.getElementById("view-task-edit-field");
    if (field?.readOnly && field.value) {
      count += " · " + field.value;
    }
    box.querySelector(".mc-lh-count").textContent = count;
    const filter = box.querySelector(".mc-lh-filter");
    const on = (group?.value || "throughcurrent") != "throughcurrent";
    filter?.setAttribute("aria-pressed", String(on));
    if (filter) {
      filter.title = tr("Filter Tasks");
    }
    const more = box.querySelector(".mc-lh-more");
    if (more) {
      more.title = tr("Task List Display Options");
    }
  }

  // Kopfzeile über der Kontaktliste: gewähltes Adressbuch und Anzahl der
  // (sichtbaren) Kontakte; aktualisiert sich bei Auswahl und Suche.
  updateAbHeader(box, cw) {
    // eigener Tooltip (sonst blieb der des zuletzt gewählten Bereichs stehen)
    const more = box.querySelector(".mc-lh-more");
    if (more) {
      more.title = tr("Contact List Display Options");
    }
    const title = box.querySelector(".mc-lh-title");
    const count = box.querySelector(".mc-lh-count");
    const books = cw?.booksList;
    const list = cw?.cardsPane?.cardsList;
    if (!books || !list) {
      return;
    }
    if (!cw.__mcHeaderHook) {
      cw.__mcHeaderHook = true;
      // nur solange das Adressbuch vorne ist: die Kopfzeile steht auch über der
      // Mailliste, und die Kontaktliste ändert sich im Hintergrund (gesammelte
      // Adressen, CardDAV). Beim Zurückwechseln füllt updateListHeader sie neu.
      const update = () => !cw.closed && cw.setTimeout(() => {
        const tab = box.ownerDocument.getElementById("tabmail")?.currentTabInfo;
        if (tab?.browser?.contentWindow == cw) {
          this.updateAbHeader(box, cw);
        }
      }, 0);
      const search = cw.cardsPane.searchInput;
      books.addEventListener("select", update);
      search?.addEventListener("autocomplete", update);
      const mo = new cw.MutationObserver(update);
      mo.observe(list, { childList: true, subtree: true });
      // Thunderbird setzt den Fokus an mehreren Stellen auf sein Suchfeld über der
      // Liste (Abbrechen eines neuen Kontakts, letzter Kontakt gelöscht, leere
      // Liste); das ist ausgeblendet (Suche oben in der Toolbar), der Fokus ginge
      // ins Leere und Pfeiltasten wirkten erst nach einem Klick – dann in die
      // Kontaktliste wie Apple Kontakte
      const ownFocus = search && !Object.hasOwn(search, "focus");
      if (ownFocus) {
        const focusSearch = search.focus;
        search.focus = function (...args) {
          if (!this.getClientRects().length && list.table?.body) {
            return list.table.body.focus();
          }
          return focusSearch.apply(this, args);
        };
      }
      this.addWinRestorer(cw, () => {
        if (ownFocus) {
          delete search.focus;
        }
        books.removeEventListener("select", update);
        search?.removeEventListener("autocomplete", update);
        mo.disconnect();
        delete cw.__mcHeaderHook;
      });
    }
    try {
      const row = books.getRowAtIndex?.(books.selectedIndex) || books.selectedRow;
      const name = row?.querySelector(".bookRow-name, .listRow-name, span")?.textContent || row?.textContent || "";
      title.textContent = name.trim();
      // nur Kontakte zählen: Verteilerlisten stehen bei Thunderbird als eigene Zeilen
      // zwischen den Kontakten, Apple Kontakte zählt sie nicht mit
      const view = list.view;
      let n = view?.rowCount ?? 0;
      if (view?.getCardFromRow) {
        for (let i = n - 1; i >= 0; i--) {
          if (view.getCardFromRow(i)?.isMailList) {
            n--;
          }
        }
      }
      count.textContent = tr(n == 1 ? "{n} contact" : "{n} contacts", { n: n.toLocaleString(Services.locale.appLocaleAsBCP47) });
    } catch (e) {
      log("ab header error", e);
    }
  }

  // Bereiche-Leiste wie die Ordnerliste animieren: Breite 0 ↔ 89 px über
  // --mc-spaces-w (userChrome.css leitet --spaces-total-width davon ab), die
  // Leiste schiebt sich dabei von links herein bzw. hinaus.
  // reverse: Klick während der Animation kehrt sie an der aktuellen Stelle um
  // (sonst, z. B. bei der Automatik, wird er ignoriert)
  animateSpaces(w, onDone, reverse = false) {
    const spaces = w.gSpacesToolbar;
    const root = w.document.documentElement;
    if (w.__mcSpacesAnimating && reverse) {
      w.__mcSpacesReverse?.();
      return;
    }
    if (!spaces || w.__mcSpacesAnimating) {
      return;
    }
    const FULL = SPALTE_VOLL;
    const DURATION = motionMs(250);
    const curve = cubicBezier(0.25, 0.1, 0.25, 1);
    const showing = spaces.isHidden;
    // Die Breite nicht als Variable am Wurzelelement ändern – das ließe
    // Thunderbird pro Bild alle ~5000 Elemente des Fensters neu durchrechnen
    // (~20 ms, die Animation ruckelt). Stattdessen direkt an den Elementen,
    // die sich bewegen (und der Menüleiste, die dabei stillsteht); am Ende wieder entfernen.
    const d = w.document;
    const bar = d.getElementById("spacesToolbar");
    const body = d.getElementById("messengerBody");
    const title = d.getElementById("titlebar");
    // Menüleiste (Windows, Linux): gleicht die Einrückung von #titlebar bis an den Fensterrand aus
    // (userChrome.css, margin -var(--spaces-total-width)) und braucht darum in jedem Bild denselben Wert,
    // sonst rutscht sie mit
    const menubar = Services.appinfo.OS == "Darwin" ? null : d.getElementById("toolbar-menubar");
    const row = d.getElementById("unifiedToolbarContainer");
    // Platz für die Ampel (Mac) bzw. ≡ (Windows, Linux) (--mc-tl-reserve) wechselt von 12 auf 84 px, sobald die
    // Bereiche-Leiste weg ist – mitführen, sonst springt der Seitenleisten-Knopf am Ende um 72 px. Bei
    // Fensterknöpfen links (Linux) liegen beide Endwerte weiter rechts (topLeftReserve, GitHub #92)
    const ends = topLeftReserve(d.documentElement.hasAttribute("mc-caption-start")
      ? parseFloat(d.documentElement.style.getPropertyValue("--mc-cap-b")) || 0 : 0);
    const set = v => {
      const px = `${v}px`;
      if (row) {
        const t = 1 - v / FULL;
        row.style.setProperty("--mc-tl-reserve", `${Math.round(ends.reserveWith + (ends.reserveWithout - ends.reserveWith) * t)}px`);
        // ebenso der Platz der Ampel-Fläche im Fluss der Zeile (84 → 0 px, userChrome.css --mc-tl-flow)
        row.style.setProperty("--mc-tl-flow", `${Math.round(ends.flowWith + (ends.flowWithout - ends.flowWith) * t)}px`);
      }
      bar?.style.setProperty("--spaces-total-width", px);
      menubar?.style.setProperty("--spaces-total-width", px);
      if (body) {
        body.style.marginInlineStart = px;
      }
      if (title) {
        title.style.marginInlineStart = px;
      }
      if (row) {
        row.style.inlineSize = `calc(100vw - ${px})`;
      }
      // gemeinsame Animation mit der Ordnerliste: Leseansicht im selben Bild
      // nachziehen, die Mailliste bleibt stehen (animateSidebar, column)
      w.__mcColumnFollow?.(v);
    };
    const clear = () => {
      bar?.style.removeProperty("--spaces-total-width");
      menubar?.style.removeProperty("--spaces-total-width");
      body?.style.removeProperty("margin-inline-start");
      title?.style.removeProperty("margin-inline-start");
      row?.style.removeProperty("inline-size");
      row?.style.removeProperty("--mc-tl-reserve");
      row?.style.removeProperty("--mc-tl-flow");
    };
    w.__mcSpacesAnimating = true;
    w.__mcSpacesJump = v => set(v * FULL);
    if (showing) {
      set(0);
      spaces.toggleToolbar(false);
      w.__mcSpacesRuhen?.(); // (ruhende Leiste sichtbar machen, im Klick statt erst nach dem Beobachter)
      root.getBoundingClientRect(); // Aufbau jetzt erzwingen, nicht im ersten Bild
    }
    // Fortschritt k läuft vor (dir 1) oder nach einer Umkehr zurück (dir -1)
    let k = 0, dir = 1, last = null;
    w.__mcSpacesReverse = () => {
      dir = -dir;
    };
    const step = now => {
      k = Math.min(1, Math.max(0, k + dir * bildAnteil(now, last, DURATION))); // (höchstens BILD_MAX_MS je Bild)
      last = now;
      set(FULL * (showing ? curve(k) : 1 - curve(k)));
      if (dir > 0 ? k < 1 : k > 0) {
        w.requestAnimationFrame(step);
        return;
      }
      const shown = showing == (k >= 1);
      if (!shown && !spaces.isHidden) {
        spaces.toggleToolbar(true);
        // gleich ruhen lassen (sichtbar bleibt sie nicht, aufgebaut schon): sonst nähme ein erzwungenes Layout danach
        // (realign) die Leiste ganz aus dem Aufbau, und der Beobachter baute sie im nächsten Bild wieder auf
        w.__mcSpacesRuhen?.();
      }
      clear();
      root.style.removeProperty("--mc-spaces-w");
      w.__mcColumnFollow?.();
      delete w.__mcColumnFollow;
      delete w.__mcSpacesJump;
      w.__mcSpacesAnimating = false;
      delete w.__mcSpacesReverse;
      onDone?.();
      const realign = () => {
        this.offsetUpdaters?.forEach(fn => fn());
        this.sideEdgeUpdaters?.forEach(fn => fn());
      };
      realign();
      w.setTimeout(realign, 30);
    };
    w.requestAnimationFrame(() => w.requestAnimationFrame(step));
  }

  openMessageInWindowOnce() {
    const PREF = "mail.openMessageBehavior";
    const APPLIED = "extensions.mailcards.openMessageApplied";
    const SAVED = "extensions.mailcards.openMessageSaved"; // -1: Thunderbirds Standard
    try {
      const { MailConsts } = ChromeUtils.importESModule("resource:///modules/MailConsts.sys.mjs");
      const WINDOW = MailConsts.OpenMessageBehavior.NEW_WINDOW;
      if (!Services.prefs.getBoolPref(APPLIED, false)) {
        Services.prefs.setIntPref(SAVED, Services.prefs.prefHasUserValue(PREF) ? Services.prefs.getIntPref(PREF) : -1);
        Services.prefs.setIntPref(PREF, WINDOW);
        Services.prefs.setBoolPref(APPLIED, true);
      }
      this.restorers.push(() => {
        if (!Services.prefs.prefHasUserValue(SAVED) || Services.prefs.getIntPref(PREF, -1) != WINDOW) {
          return; // inzwischen selbst umgestellt: so lassen
        }
        const was = Services.prefs.getIntPref(SAVED, -1);
        if (was < 0) {
          Services.prefs.clearUserPref(PREF);
        } else {
          Services.prefs.setIntPref(PREF, was);
        }
        // beim nächsten Einschalten wieder Fenster
        Services.prefs.clearUserPref(SAVED);
        Services.prefs.clearUserPref(APPLIED);
      });
    } catch (e) {
      log("open message behavior error", e);
    }
  }

  pdfInSystemViewerOnce() {
    const APPLIED = "extensions.mailcards.pdfApplied";
    const SAVED = "extensions.mailcards.pdfSaved"; // vorherige Aktion
    try {
      const mime = Cc["@mozilla.org/mime;1"].getService(Ci.nsIMIMEService);
      const handlers = Cc["@mozilla.org/uriloader/handler-service;1"].getService(Ci.nsIHandlerService);
      const pdf = () => mime.getFromTypeAndExtension("application/pdf", "pdf");
      const info = pdf();
      if (!Services.prefs.getBoolPref(APPLIED, false)) {
        // ohne Standardprogramm im System (manche Linux) bleibt Thunderbirds Anzeige
        if (!info.hasDefaultHandler) {
          return;
        }
        if (info.preferredAction == Ci.nsIHandlerInfo.handleInternally && !info.alwaysAskBeforeHandling) {
          Services.prefs.setIntPref(SAVED, info.preferredAction);
          info.preferredAction = Ci.nsIHandlerInfo.useSystemDefault;
          handlers.store(info);
        }
        Services.prefs.setBoolPref(APPLIED, true);
      }
      this.restorers.push(() => {
        if (!Services.prefs.prefHasUserValue(SAVED)) {
          return;
        }
        const now = pdf();
        if (now.preferredAction == Ci.nsIHandlerInfo.useSystemDefault && !now.alwaysAskBeforeHandling) {
          now.preferredAction = Services.prefs.getIntPref(SAVED);
          handlers.store(now);
          // beim nächsten Einschalten wieder das System
          Services.prefs.clearUserPref(APPLIED);
        }
        Services.prefs.clearUserPref(SAVED);
      });
    } catch (e) {
      log("pdf handler error", e);
    }
  }

  // Einmalig: nur Symbole statt Symbol und Text, wenn die Mail-Toolbar beim
  // ersten Start noch auf Thunderbirds Standard steht; danach die Bereiche
  // mit der halo.spaces-Anordnung füllen
  applyToolbarOnce() {
    if (!Services.prefs.getBoolPref(TOOLBAR_PREF, false)) {
      try {
        const { getState } = ChromeUtils.importESModule("resource:///modules/CustomizationState.mjs");
        if (!getState().mail) {
          const STYLE = "toolbar.unifiedtoolbar.buttonstyle";
          if (Services.prefs.prefHasUserValue(STYLE) && Services.prefs.getIntPref(STYLE, 0) != 2) {
            Services.prefs.setIntPref(BUTTONSTYLE_BEFORE, Services.prefs.getIntPref(STYLE, 0)); // (zurück beim Entfernen)
          }
          Services.prefs.setIntPref(STYLE, 2); // nur Symbole
        }
        Services.prefs.setBoolPref(TOOLBAR_PREF, true);
      } catch (e) {
        log("toolbar error", e);
      }
    }
    this.fillToolbarDefaults();
    // „Zurücksetzen“ in „Symbolleiste anpassen“ speichert den Bereich ohne
    // Eintrag (= Thunderbirds Standard): gleich wieder füllen und den
    // Mailkopf neu bewerten (Antworten-Knöpfe dort nur ohne Toolbar-Knöpfe)
    const obs = () => {
      this.fillToolbarDefaults();
      this.updateStandalone();
      // Thunderbird baut die Knöpfe danach neu auf: Lage und Einklappen bei
      // Platzmangel neu messen (sonst blieben z. B. nach dem Zurücksetzen
      // Knöpfe eingeklappt, obwohl wieder Platz ist)
      const top = Services.wm.getMostRecentWindow("mail:3pane");
      for (const ms of [50, 400]) {
        top?.setTimeout(() => this.offsetUpdaters?.forEach(fn => fn()), ms);
      }
    };
    Services.obs.addObserver(obs, "unified-toolbar-state-change");
    this.restorers.push(() => Services.obs.removeObserver(obs, "unified-toolbar-state-change"));
  }

  // Bereiche ohne eigenen Eintrag stehen auf Thunderbirds Standard: mit der
  // halo.spaces-Anordnung füllen; eigene Anordnungen bleiben erhalten,
  // Knöpfe anderer Add-ons aus Thunderbirds Standard kommen ans Ende
  haloToolbar(space) {
    const items = { mail: APPLE_TOOLBAR, ...SPACE_TOOLBARS }[space];
    if (!items) {
      return null;
    }
    const { getDefaultItemIdsForSpace, EXTENSION_PREFIX } = ChromeUtils.importESModule("resource:///modules/CustomizableItems.sys.mjs");
    return [...items, ...getDefaultItemIdsForSpace(space).filter(id => id.startsWith(EXTENSION_PREFIX))];
  }

  fillToolbarDefaults() {
    try {
      const { getState, storeState } = ChromeUtils.importESModule("resource:///modules/CustomizationState.mjs");
      const state = { ...getState() };
      let changed = false;
      const { EXTENSION_PREFIX: EXT } = ChromeUtils.importESModule("resource:///modules/CustomizableItems.sys.mjs");
      const ml = state.mail;
      if (ml && OLD_MAIL_TOOLBAR.every((id, i) => ml[i] == id) &&
          ml.slice(OLD_MAIL_TOOLBAR.length).every(id => id.startsWith(EXT))) {
        state.mail = [...APPLE_TOOLBAR, ...ml.slice(OLD_MAIL_TOOLBAR.length)];
        changed = true;
      }
      const ab = state.addressbook;
      if (ab && OLD_ADDRESSBOOK_TOOLBAR.every((id, i) => ab[i] == id) &&
          ab.slice(OLD_ADDRESSBOOK_TOOLBAR.length).every(id => !SPACE_TOOLBARS.addressbook.includes(id))) {
        state.addressbook = [...SPACE_TOOLBARS.addressbook, ...ab.slice(OLD_ADDRESSBOOK_TOOLBAR.length)];
        changed = true;
      }
      // Thunderbird speichert seinen Standard samt Knopf eines Add-ons, sobald
      // es eins installiert oder aktualisiert (GitHub-Issue #33) – das ist
      // keine eigene Anordnung: ebenso füllen, Knöpfe der Add-ons bleiben
      const { getDefaultItemIdsForSpace, EXTENSION_PREFIX } = ChromeUtils.importESModule("resource:///modules/CustomizableItems.sys.mjs");
      const own = ids => ids.filter(id => !id.startsWith(EXTENSION_PREFIX));
      const isTbDefault = (space, ids) => {
        const a = own(ids);
        const b = own(getDefaultItemIdsForSpace(space));
        return a.length == b.length && a.every((id, i) => id == b[i]);
      };
      for (const space of ["mail", ...Object.keys(SPACE_TOOLBARS)]) {
        const stored = state[space];
        if ((!stored || isTbDefault(space, stored)) && !toolbarGewaehlt(Services.prefs.getStringPref(TOOLBAR_CHOSEN_PREF, ""), space)) {
          const ids = this.haloToolbar(space);
          if (ids) {
            state[space] = [...ids, ...(stored || []).filter(id => id.startsWith(EXTENSION_PREFIX) && !ids.includes(id))];
            changed = true;
          }
        }
      }
      if (changed) {
        storeState(state);
      }
    } catch (e) {
      log("toolbar error", e);
    }
  }

  // Speichern in der Anpassung: Bereiche, die Thunderbirds Standard gleichen, in
  // TOOLBAR_CHOSEN_PREF merken (fillToolbarDefaults lässt sie dann stehen). Der
  // Hörer sitzt in der Einfang-Phase am Formular und läuft vor Thunderbirds Speichern
  hookToolbarSave(pane) {
    const cust = pane.closest("unified-toolbar-customization");
    const form = cust?.querySelector("form");
    if (!form || form.__mcSaveHook) {
      return;
    }
    form.__mcSaveHook = true;
    form.addEventListener("submit", () => {
      try {
        const bereiche = [...cust.querySelectorAll("unified-toolbar-customization-pane")]
          .map(p => [p.getAttribute("space"), p.matchesDefaultState]);
        Services.prefs.setStringPref(TOOLBAR_CHOSEN_PREF, toolbarMerker(Services.prefs.getStringPref(TOOLBAR_CHOSEN_PREF, ""), bereiche));
      } catch (e) {
        log("toolbar save error", e);
      }
    }, true);
  }

  // „Zurücksetzen“ in der Anpassung zeigt gleich die halo.spaces-Anordnung
  // (gespeichert wird sie über fillToolbarDefaults)
  hookToolbarReset(top) {
    const ce = top?.customElements;
    if (!ce || top.__mcResetHook) {
      return;
    }
    top.__mcResetHook = true;
    const self = this;
    // Aufräumer sofort anmelden: Thunderbird lädt das Anpassen-Fenster erst beim
    // ersten Öffnen, das Warten unten kann also lange offen sein und nach dem
    // Abschalten noch ablaufen (dann nichts mehr einhängen)
    const wegnehmen = { fn: null };
    self.addWinRestorer(top, () => {
      toolbarHakenAb(top, wegnehmen);
    });
    ce.whenDefined("unified-toolbar-customization-pane").then(() => {
      if (wegnehmen.abgebrochen) {
        return;
      }
      const proto = ce.get("unified-toolbar-customization-pane").prototype;
      if (proto.__mcReset) {
        return;
      }
      const orig = proto.reset;
      proto.__mcReset = orig;
      proto.reset = function () {
        orig.call(this);
        try {
          const ids = self.haloToolbar(this.getAttribute("space"));
          for (const el of ids ? this.shadowRoot?.querySelectorAll(".toolbar-target, .space-specific-palette, .generic-palette") ?? [] : []) {
            el.setItems(ids);
          }
        } catch (e) {
          log("toolbar reset error", e);
        }
        // Knopfdarstellung wie halo.spaces „nur Symbole“ statt Thunderbirds
        // „Symbol und Text“ (das Formular setzt die Auswahl erst nach diesem
        // Aufruf zurück, daher danach); sonst werden die Knöpfe breiter und
        // „Abrufen“ & Co. klappen mangels Platz ein
        const select = this.closest("unified-toolbar-customization")?.querySelector("#buttonStyle");
        if (select) {
          top.setTimeout(() => {
            select.value = "icons-only";
            select.dispatchEvent(new top.Event("change", { bubbles: true }));
          }, 0);
        }
      };
      // Suche über der Auswahl wie jedes Suchfeld: Lupe links (wie styleSearch;
      // liegt im Schatten-DOM des search-bar, CSS erreicht ihn nicht gezielt).
      // initialize läuft bei jedem Öffnen der Anpassung erneut
      const origInit = proto.initialize;
      proto.initialize = function (...args) {
        const result = origInit.apply(this, args);
        try {
          self.hookToolbarSave(this);
        } catch (e) {
          log("toolbar save hook error", e);
        }
        try {
          const sr = this.shadowRoot?.querySelector("search-bar.palette-search")?.shadowRoot;
          if (sr && !sr.getElementById("mail-cards-search")) {
            const style = top.document.createElementNS("http://www.w3.org/1999/xhtml", "style");
            style.id = "mail-cards-search";
            style.textContent = `
              .button { inset-inline-start: 4px !important; inset-inline-end: auto !important; }
              input { padding-inline: 30px 10px !important; }
              div { inset-inline-start: 30px !important; inset-inline-end: 10px !important; }
            `;
            sr.appendChild(style);
          }
        } catch (e) {
          log("toolbar search error", e);
        }
        return result;
      };
      wegnehmen.fn = () => {
        proto.reset = orig;
        proto.initialize = origInit;
        for (const pane of top.document.querySelectorAll("unified-toolbar-customization-pane")) {
          pane.shadowRoot?.querySelector("search-bar.palette-search")?.shadowRoot?.getElementById("mail-cards-search")?.remove();
        }
        delete proto.__mcReset;
      };
    });
  }

  // Häkchen „Show Today Pane button“ im Fenster „Customize Toolbar“ (GitHub
  // #92, Vorgabe designer 24.12.2026): in der Gruppe mit „Button Style“, gilt
  // für alle Bereiche, Standard an. Wie die übrigen Angaben des Fensters: eine
  // Änderung macht „Save“ bedienbar, übernommen wird mit „Save“, „Cancel“
  // verwirft, „Restore Default“ setzt es auf an. Der Knopf selbst bleibt ein
  // eigener Knopf an seinem festen Platz (keine Zeile in der Auswahl)
  hookTodayBtnCheck(top) {
    const ce = top?.customElements;
    if (!ce || top.__mcTodayBtnHook) {
      return;
    }
    top.__mcTodayBtnHook = true;
    const self = this;
    ce.whenDefined("unified-toolbar-customization").then(() => {
      const proto = ce.get("unified-toolbar-customization").prototype;
      if (proto.__mcTodayBtn) {
        return;
      }
      const orig = proto.toggle;
      proto.__mcTodayBtn = orig;
      // toggle(true) läuft bei jedem Öffnen (Thunderbird liest dabei seine
      // Angaben neu ein); danach das Häkchen einsetzen bzw. auf den
      // gespeicherten Wert stellen, auch nach „Cancel“
      proto.toggle = function (visible) {
        const result = orig.call(this, visible);
        if (visible) {
          try {
            self.attachTodayBtnCheck(top, this);
          } catch (e) {
            log("today button check error", e);
          }
        }
        return result;
      };
      self.addWinRestorer(top, () => {
        proto.toggle = orig;
        delete proto.__mcTodayBtn;
        delete top.__mcTodayBtnHook;
        // beim Abschalten verschwindet das Häkchen, die Wahl bleibt gespeichert
        for (const cust of top.document.querySelectorAll("unified-toolbar-customization")) {
          cust.__mcTodayBtnOff?.();
        }
      });
    });
  }

  // Menü der Toolbar wie in anderen Apps (Maintainer 27.12.2026): Rechtsklick
  // auf jede freie Fläche der Toolbar-Zeile öffnet am Zeiger Thunderbirds Menü
  // der Toolbar mit genau einem Punkt „Customize Toolbar…“ (Name und
  // Übersetzung wie im Menü „View“, statt „Customize…“), auch auf Knöpfen
  // ohne eigenes Menü; „Get Messages“ bekommt ihn unter einer Trennlinie
  // dazu. Ursache, warum auf der freien Fläche nichts kam: die Leiste reicht
  // dort Klicks durch (pointer-events: none, damit die Zeile darunter das
  // Fenster zieht), Thunderbird öffnet sein Menü aber nur für Ziele in
  // #unifiedToolbarContent. Der Linksklick (Ziehen, Doppelklick) bleibt
  // unberührt. „Menu Bar“ fällt unter Windows und Linux aus dem Menü, der
  // Knopf ≡ schaltet die Menüleiste (hookMenuToggle)
  hookToolbarMenu(top) {
    const d = top?.document;
    const row = d?.getElementById("unifiedToolbarContainer");
    const popup = d?.getElementById("unifiedToolbarMenu");
    const item = d?.getElementById("unifiedToolbarCustomize");
    if (!row || !popup || !item || row.__mcToolbarMenu) {
      return;
    }
    row.__mcToolbarMenu = true;
    // Name wie im Menü „View“ (Fluent schriebe sonst „Customize…“ zurück)
    const l10nId = item.getAttribute("data-l10n-id");
    item.removeAttribute("data-l10n-id");
    item.setAttribute("label", tr("Customize Toolbar…"));
    // Windows und Linux: „Menu Bar“ samt Trennlinie aus (am Mac entfernt
    // Thunderbird beides selbst beim ersten Öffnen)
    const ohne = ["menuBarToggleVisible", "menuBarToggleMenuSeparator"].map(id => d.getElementById(id)).filter(el => el && !el.hidden);
    ohne.forEach(el => (el.hidden = true));
    const kette = ziel => {
      const out = [];
      for (let n = ziel; n && n != row && n.nodeType == 1; n = n.parentNode) {
        out.push({
          tag: n.localName,
          id: n.id,
          cls: [...(n.classList || [])],
          role: n.getAttribute("role"),
          editable: n.isContentEditable,
          parentId: n.parentNode?.id,
        });
      }
      return out;
    };
    // nach Thunderbirds eigenem Hörer an derselben Zeile: was er oder ein Knopf
    // schon bedient hat, ist abgewiesen (defaultPrevented)
    const onMenu = event => {
      if (event.defaultPrevented || d.documentElement.classList.contains("customizingUnifiedToolbar")) {
        return;
      }
      if (!toolbarFreiflaeche(kette(event.target))) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      popup.openPopupAtScreen(event.screenX, event.screenY, true, event);
      item.toggleAttribute("disabled", !top.gSpacesToolbar?.isLoaded);
      try {
        top.ToolbarContextMenu?.updateExtension(popup);
      } catch (e) {
        log("toolbar menu error", e);
      }
    };
    row.addEventListener("contextmenu", onMenu);
    // „Get Messages“: Thunderbird baut das Menü bei jedem Öffnen neu auf
    // (replaceChildren), darum Trennlinie und Punkt jedes Mal anhängen
    const getMsg = d.getElementById("toolbarGetMessagesContext");
    const XUL = (tag, id) => {
      const el = d.createXULElement(tag);
      el.id = id;
      return el;
    };
    const onGetMsg = event => {
      if (event.target != getMsg || getMsg.querySelector("#mcGetMsgCustomize")) {
        return;
      }
      const mi = XUL("menuitem", "mcGetMsgCustomize");
      mi.setAttribute("label", tr("Customize Toolbar…"));
      mi.setAttribute("command", "cmd_CustomizeMailToolbar");
      getMsg.append(XUL("menuseparator", "mcGetMsgCustomizeSep"), mi);
    };
    getMsg?.addEventListener("popupshowing", onGetMsg);
    this.addWinRestorer(top, () => {
      row.removeEventListener("contextmenu", onMenu);
      delete row.__mcToolbarMenu;
      getMsg?.removeEventListener("popupshowing", onGetMsg);
      getMsg?.querySelectorAll("#mcGetMsgCustomize, #mcGetMsgCustomizeSep").forEach(el => el.remove());
      ohne.forEach(el => (el.hidden = false));
      item.removeAttribute("label");
      if (l10nId) {
        item.setAttribute("data-l10n-id", l10nId);
        d.l10n?.translateElements([item]);
      }
    });
  }

  attachTodayBtnCheck(top, cust) {
    const d = top.document;
    const form = cust.querySelector("form");
    const select = cust.querySelector("#buttonStyle");
    const save = cust.querySelector('button[type="submit"]');
    const reset = cust.querySelector('button[type="reset"]');
    const hint = d.getElementById("unifiedToolbarCustomizationUnsavedChanges");
    if (!form || !select || !save || !reset) {
      return;
    }
    const saved = () => Services.prefs.getBoolPref(TODAY_BTN_PREF, true);
    let box = cust.querySelector("#mcTodayBtnCheck");
    if (!box) {
      const XHTML = "http://www.w3.org/1999/xhtml";
      const label = d.createElementNS(XHTML, "label");
      label.id = "mcTodayBtnLabel";
      box = d.createElementNS(XHTML, "input");
      box.type = "checkbox";
      box.id = "mcTodayBtnCheck";
      // „Restore Default“ setzt das Formular zurück: dann wieder an
      box.defaultChecked = true;
      label.append(box, d.createTextNode(tr("Show Today Pane button")));
      select.after(label);
      const { BUTTON_STYLE_MAP, BUTTON_STYLE_PREF } = ChromeUtils.importESModule("resource:///modules/ButtonStyle.mjs");
      // Thunderbird schaltet „Save“, „Restore Default“ und den Hinweis auf
      // ungesicherte Änderungen in privaten Funktionen und überschreibt dabei
      // jede fremde Freigabe bei der nächsten Änderung an Knöpfen. Darum hier
      // dasselbe Urteil aus den öffentlichen Angaben der Leisten, dazu das
      // Häkchen, und nach jeder Änderung durch Thunderbird erneut angewandt
      // (geschrieben wird nur ein abweichender Wert, also keine Schleife)
      const update = () => {
        const panes = [...cust.querySelectorAll("unified-toolbar-customization-pane")];
        if (!box.isConnected || panes.some(p => typeof p.hasChanges != "boolean" || typeof p.matchesDefaultState != "boolean")) {
          return; // Thunderbird hat die Leisten umgebaut: sein eigenes Urteil gilt
        }
        const want = customizeButtons({
          unsaved: panes.some(p => p.hasChanges) || select.value != BUTTON_STYLE_MAP[Services.prefs.getIntPref(BUTTON_STYLE_PREF, 0)],
          isDefault: panes.every(p => p.matchesDefaultState),
          otherUnsaved: panes.some(p => p.hidden && p.hasChanges),
          checked: box.checked,
          saved: saved(),
        });
        if (save.disabled != want.saveDisabled) {
          save.disabled = want.saveDisabled;
        }
        if (reset.disabled != want.resetDisabled) {
          reset.disabled = want.resetDisabled;
        }
        if (hint && hint.hidden != want.hintHidden) {
          hint.hidden = want.hintHidden;
        }
      };
      const mo = new top.MutationObserver(update);
      mo.observe(save, { attributes: true, attributeFilter: ["disabled"] });
      mo.observe(reset, { attributes: true, attributeFilter: ["disabled"] });
      if (hint) {
        mo.observe(hint, { attributes: true, attributeFilter: ["hidden"] });
      }
      box.addEventListener("change", update);
      // Zurücksetzen: das Formular stellt das Häkchen erst nach diesem
      // Ereignis auf an, daher eine Aufgabe später neu bewerten
      const onReset = () => top.setTimeout(update, 0);
      // Speichern: Thunderbirds eigenes Speichern läuft daneben unverändert
      const onSubmit = () => {
        if (box.checked != saved()) {
          Services.prefs.setBoolPref(TODAY_BTN_PREF, box.checked);
        }
      };
      form.addEventListener("reset", onReset);
      form.addEventListener("submit", onSubmit);
      cust.__mcUpdateTodayBtn = update;
      cust.__mcTodayBtnOff = () => {
        mo.disconnect();
        form.removeEventListener("reset", onReset);
        form.removeEventListener("submit", onSubmit);
        label.remove();
        delete cust.__mcUpdateTodayBtn;
        delete cust.__mcTodayBtnOff;
      };
    }
    box.checked = saved();
    cust.__mcUpdateTodayBtn?.();
  }

  // Mailkopf mit eigenen Antworten-Knöpfen (mc-standalone): im eigenen
  // Fenster immer, im Mailbereich nur, wenn die Toolbar keine hat
  replyInToolbar() {
    try {
      const { getState } = ChromeUtils.importESModule("resource:///modules/CustomizationState.mjs");
      return getState().mail?.includes("reply") ?? false;
    } catch {
      return false;
    }
  }

  updateStandalone() {
    const inToolbar = this.replyInToolbar();
    for (const top of Services.wm.getEnumerator("mail:3pane")) {
      for (const bc of ThemeSheet.contexts(top)) {
        const doc = bc.window?.document;
        if (doc?.documentURI?.startsWith("about:message") && !doc.documentElement.hasAttribute("mc-conv-card")) {
          doc.documentElement.toggleAttribute("mc-standalone", !inToolbar);
        }
      }
    }
  }

  // Die Toolbar-Knöpfe sollen – wie in Apple Mail – genau über der linken
  // Kante der geöffneten Mail beginnen. Die Breite der Spalten davor wird
  // als CSS-Variable ans Hauptfenster gegeben (userChrome.css nutzt sie).
  trackToolbarOffset(win) {
    const top = win.browsingContext?.topChromeWindow;
    const threadPane = win.document.getElementById("threadPane");
    if (!top || !threadPane) {
      return;
    }
    // Thunderbird sperrt die Ordnerliste zeitweise mit „width: …px !important“
    // (Teiler „resize-lock-ids“). Wird diese Sperre in einem ungünstigen Moment
    // gesetzt (z. B. mitten in einer Animation), bleibt die Liste schmaler als
    // ihre Spalte und rechts davon entsteht eine weiße Lücke. Dann die Sperre
    // auf die echte Spaltenbreite korrigieren.
    const fixFolderLock = () => {
      const splitter = win.paneLayout?.folderPaneSplitter;
      const pane = win.document.getElementById("folderPane");
      if (!splitter || !pane || splitter.isCollapsed || win.__mcAnimating) {
        return;
      }
      if (pane.style.getPropertyPriority("width") != "important") {
        return;
      }
      const column = parseFloat(win.getComputedStyle(splitter.parentNode).gridTemplateColumns);
      const locked = parseFloat(pane.style.getPropertyValue("width"));
      if (Number.isFinite(column) && column > 0 && Math.abs(column - locked) > 1) {
        log("folder lock fixed", { locked, column });
        pane.style.setProperty("width", `${column}px`, "important");
      }
    };
    // Die Mailliste lässt sich nur so weit nach rechts ziehen, dass Knöpfe
    // und Suchfeld rechts davon Platz haben (wie in Apple Mail) – Thunderbirds
    // Teiler kennt kein Maximum, daher hier die kleinste Breite der Nachricht
    const minMessageWidth = () => {
      const pane = win.document.getElementById("messagePane");
      const browserEl = win.browsingContext.embedderElement;
      const row = top.document.getElementById("unifiedToolbarContainer");
      if (!pane || !browserEl || !row || !win.document.body.classList.contains("layout-vertical")) {
        return 0;
      }
      const msgRight = rectOf(browserEl).left + rectOf(pane).right;
      const want = toolbarNeed(top.document, true) - (rectOf(row).right - msgRight);
      // die Liste selbst nie schmaler als ihre Mindestbreite (CSS) machen
      const list = rectOf(threadPane);
      const listMin = parseFloat(win.getComputedStyle(threadPane).minWidth) || 240;
      const room = rectOf(pane).right - list.left - listMin;
      // mindestens 300 px (Thunderbirds Grenze), sonst so viel, wie die Knöpfe darüber brauchen
      return Math.max(0, Math.min(Math.max(want, 300), room));
    };
    const msgSplitter = win.document.getElementById("messagePaneSplitter");
    if (msgSplitter && typeof msgSplitter._updateSize == "function" && !msgSplitter.__mcClamp) {
      msgSplitter.__mcClamp = true;
      const origUpdate = msgSplitter._updateSize;
      msgSplitter._updateSize = function (size) {
        return origUpdate.call(this, typeof size == "number" ? Math.max(size, minMessageWidth()) : size);
      };
      // Ziehen klappt die Mail nicht mehr weg (Thunderbird klappt unter
      // „collapse-width“ zu, noch bevor die Mindestbreite greift); Ausblenden
      // über Ansicht → Layout geht weiter
      const collapseWidth = msgSplitter.getAttribute("collapse-width");
      msgSplitter.removeAttribute("collapse-width");
      this.addWinRestorer(win, () => {
        msgSplitter._updateSize = origUpdate;
        if (collapseWidth) {
          msgSplitter.setAttribute("collapse-width", collapseWidth);
        }
        delete msgSplitter.__mcClamp;
      });
    }
    // Breite der Mail am Teiler setzen. Das Ein-/Ausblenden der Seitenleiste schreibt die Rastervariable am Teiler vorbei
    // (animateSidebar), der Teiler kennt dann noch die Breite von vorher und übergeht genau diesen Wert als „schon
    // gesetzt“: Today-Pane offen, Seitenleiste aus und ein, Today-Pane zu – die Mail blieb bei 480 px, neben der
    // Mailliste stand eine Lücke von rund 260 px. Dann erst zurücksetzen (im selben Schritt, nichts wird gezeichnet)
    const setMsgWidth = width => {
      // („100%“: Thunderbird gibt der Mail den Rest, da ist nichts vorbeigeschrieben)
      const drawn = msgSplitter.parentNode.style.getPropertyValue("--messagePaneSplitter-width").trim();
      if (msgSplitter.width == width && drawn.endsWith("px") && Math.abs(parseFloat(drawn) - width) >= 1) {
        msgSplitter.width = null;
      }
      msgSplitter.width = width;
    };
    // Mailliste in ihrer gemerkten Breite halten: ändert sich die Fensterbreite
    // (oder Today-Pane/Ordnerliste), bekommt die Nachricht die Differenz
    const keepListWidth = () => {
      if (!msgSplitter || msgSplitter.isCollapsed || win.__mcAnimating || top.__mcSpacesAnimating ||
          msgSplitter.resizeElement?.id != "messagePane" || !win.document.body.classList.contains("layout-vertical") ||
          msgSplitter.__mcDragging) {
        return;
      }
      const pane = win.document.getElementById("messagePane");
      const list = threadPane.getBoundingClientRect();
      const msg = pane.getBoundingClientRect();
      if (!list.width || !msg.width) {
        return;
      }
      const want = Services.prefs.getIntPref(LIST_WIDTH_PREF, LIST_WIDTH_DEFAULT);
      // Liste von spaces.css auf den Platz begrenzt (max-width, z. B. mit
      // Today-Pane): so lassen – die Mail hat dann schon nur ihre Mindestbreite,
      // ein Nachführen gäbe ihr hier weniger und danach (Pane zu) eine Lücke
      // Platz der Liste bis zum Teiler (nicht nur die Liste selbst: Thunderbird
      // hält sie beim Ändern der Fenstergröße fest, die Spalte wächst trotzdem –
      // daneben bliebe eine Lücke)
      // Gemessen ab dem Beginn der Rasterspalte des Teilers: der Teiler ist breiter als seine Spalte und ragt mit
      // negativem Rand über die Liste (Rand abziehen). Jede Lücke ab einem halben Pixel zählt: ausgeblendete
      // Seitenleiste mit gemerkter Breite ließ die Spalte 1 px breiter als die Liste, der Grund schien zwischen Linie
      // und Schatten durch und wirkte wie eine doppelte Linie (GitHub #84; vorher erst ab 8 px)
      const splitStart = msgSplitter.getBoundingClientRect().left - (parseFloat(win.getComputedStyle(msgSplitter).marginInlineStart) || 0);
      const gap = splitStart - list.right;
      const cap = parseFloat(win.getComputedStyle(threadPane).maxWidth);
      if (Number.isFinite(cap) && list.width < want - 0.5 && list.width >= cap - 0.5) {
        // begrenzt bleibt die Liste, nur eine Lücke daneben bekommt die Mail (die Grenze hängt nur an der
        // Fensterbreite, nicht an der Mail: kein Aufschaukeln)
        const msgGap = Math.round(msg.width + gap);
        if (gap >= 0.5 && msgGap > msg.width) {
          setMsgWidth(msgGap);
          return;
        }
        // Ohne gesetzte Mailbreite (nach dem Start) teilt Thunderbirds Raster den Platz zwischen Ordnerliste und Mail
        // auf: Bei 1280 px mit Today-Pane war die Ordnerliste 183 statt 206 px breit, Mailliste und Knöpfe standen
        // 23 px weiter links als vor dem Beenden. Was der Ordnerliste fehlt, gibt die Mail bis zu ihrer Mindestbreite
        const folderSplitter = win.paneLayout?.folderPaneSplitter;
        const folder = win.document.getElementById("folderPane")?.getBoundingClientRect().width;
        if (msgSplitter.width == null && folder && folderSplitter?.width && !folderSplitter.isCollapsed) {
          const spare = msg.width - (parseFloat(win.getComputedStyle(pane).minWidth) || 300);
          const give = Math.min(folderSplitter.width - folder, spare);
          if (give >= 1) {
            msgSplitter.width = Math.round(msg.width - give);
          }
        }
        return;
      }
      const span = gap >= 0.5 ? list.width + gap : list.width;
      // was die Liste zu breit ist, bekommt die Nachricht dazu (und umgekehrt)
      const msgWant = Math.round(msg.width + span - want);
      if (msgWant > 0 && Math.abs(msgWant - msg.width) >= 1) {
        setMsgWidth(Math.max(msgWant, Math.min(300, minMessageWidth())));
      }
    };
    // gezogene Listenbreite an spaces.css (--mt-list-want): die Liste behält sie,
    // bei wenig Platz gibt die Mail nach (bis 300 px); nie gezogen: wie bisher gibt
    // zuerst die Liste nach. Während des Ziehens gilt nur 300/300 (GitHub #75: mit
    // Today-Pane in schmalen Fenstern ließ sich die Trennlinie sonst nicht bewegen)
    const syncListWant = () => {
      const body = win.document.body;
      if (!body) {
        return;
      }
      const value = msgSplitter?.__mcDragging ? "100000px"
        : Services.prefs.prefHasUserValue(LIST_WIDTH_PREF) ? `${Services.prefs.getIntPref(LIST_WIDTH_PREF, LIST_WIDTH_DEFAULT)}px` : "";
      if (body.style.getPropertyValue("--mt-list-want") != value) {
        if (value) {
          body.style.setProperty("--mt-list-want", value);
        } else {
          body.style.removeProperty("--mt-list-want");
        }
      }
    };
    this.addWinRestorer(win, () => win.document.body?.style.removeProperty("--mt-list-want"));
    // gezogen: neue Listenbreite merken
    if (msgSplitter && !msgSplitter.__mcListWatch) {
      msgSplitter.__mcListWatch = true;
      const onResizing = () => {
        msgSplitter.__mcDragging = true;
        syncListWant();
      };
      const onResized = () => {
        if (!msgSplitter.__mcDragging) {
          return;
        }
        msgSplitter.__mcDragging = false;
        // nur nebeneinander (vertikales Layout): im klassischen Layout ist die
        // Liste so breit wie das Fenster – gemerkt kam sie nach dem Wechsel
        // zurück viel zu breit
        if (msgSplitter.resizeDirection == "vertical") {
          syncListWant();
          return;
        }
        const width = Math.round(threadPane.getBoundingClientRect().width);
        if (width >= 200) {
          Services.prefs.setIntPref(LIST_WIDTH_PREF, width);
        }
        syncListWant();
      };
      msgSplitter.addEventListener("splitter-resizing", onResizing);
      msgSplitter.addEventListener("splitter-resized", onResized);
      this.addWinRestorer(win, () => {
        msgSplitter.removeEventListener("splitter-resizing", onResizing);
        msgSplitter.removeEventListener("splitter-resized", onResized);
        delete msgSplitter.__mcListWatch;
        delete msgSplitter.__mcDragging;
      });
    }
    // (außerhalb des Ziehens der Mailliste nur Thunderbirds 300 px – mit dem
    // Platzbedarf der Knöpfe ließ sich sonst auf kleineren Bildschirmen die
    // Seitenleiste kaum noch verbreitern; die Knöpfe weichen dann wie sonst)
    const enforceMessageWidth = () => {
      if (!msgSplitter || msgSplitter.isCollapsed || win.__mcAnimating || top.__mcSpacesAnimating ||
          msgSplitter.resizeElement?.id != "messagePane") {
        return;
      }
      const min = Math.min(300, minMessageWidth());
      const pane = win.document.getElementById("messagePane");
      if (min && pane.getBoundingClientRect().width < min - 1) {
        msgSplitter.width = Math.ceil(min);
      }
    };
    // (liefert true, wenn diese Mailansicht vorne ist und gemessen hat)
    const measure = () => {
      const content = top.document.getElementById("unifiedToolbarContent");
      const browserEl = win.browsingContext.embedderElement;
      // (schwebende Seitenleiste: die Ordnerliste liegt nur darüber)
      if (!content || !browserEl || win.closed || top.__mcSideFloat) {
        return;
      }
      // Today-Pane gleitet und führt die Mailliste samt Knöpfen und Trennlinie
      // selbst mit (kalenderfenster.js): hier nichts nachmessen, sonst rückten
      // die Knöpfe doppelt
      if (top.document.getElementById("today-pane-panel")?.__mcListRide) {
        return;
      }
      // Bereiche-Leiste animiert: nur die Kanten an der Toolbar-Zeile und die der Statusleiste mitführen (wenige
      // Schreibzugriffe), das Übrige (Listenbreite, Tab-Leiste, Platzaufteilung) erst am Ende – sonst springen die Knöpfe
      // am Ende, bzw. mit allem pro Bild ruckelt es (Stufe 3)
      const spacesMoving = !!top.__mcSpacesAnimating && !top.__mcDry;
      if (!spacesMoving) {
        syncListWant();
        keepListWidth();
        enforceMessageWidth();
      }
      // nur der Mail-Tab, der gerade vorne ist, richtet die Toolbar aus –
      // sonst überschreibt ein zweiter Mail-Tab im Hintergrund die Kanten
      // (auch nicht, solange ein anderer Bereich vorne ist)
      const current = top.document.getElementById("tabmail")?.currentTabInfo;
      if (current?.chromeBrowser != browserEl) {
        return;
      }
      if (!spacesMoving) {
        fixFolderLock();
      }
      // im Adressbuch neu gezogene Listenbreite übernehmen
      if (this.mcListPending && msgSplitter && !msgSplitter.isCollapsed && msgSplitter.resizeElement?.id == "messagePane") {
        const listNow = rectOf(threadPane).width;
        const pane = win.document.getElementById("messagePane");
        if (listNow > 1 && this.mcButtonsLeft) {
          this.mcListPending = false;
          // rechte Listenkante auf die im Adressbuch gezogene Stelle
          const browserLeft = rectOf(win.browsingContext.embedderElement).left;
          const diff = browserLeft + rectOf(threadPane).right - (this.mcButtonsLeft - 6);
          if (Math.abs(diff) >= 1) {
            Services.prefs.setIntPref(LIST_WIDTH_PREF, Math.max(200, Math.round(listNow - diff)));
            msgSplitter.width = Math.max(minMessageWidth(), Math.round(rectOf(pane).width + diff));
          }
        }
      }
      // Ohne sichtbare Mailliste (z. B. Kontoübersicht) bleiben die Knöpfe
      // dort, wo sie in der Mailansicht zuletzt standen.
      const listRect = rectOf(threadPane);
      const folderRect = rectOf(win.document.getElementById("folderPane"));
      let listRight;
      if (listRect.width > 1) {
        listRight = listRect.right;
        // Breite der Mailliste merken – nicht, solange das Fenster noch aufgeht: Beim Laden ist die Liste kurz zu breit;
        // öffnete es danach die Kontoübersicht (ohne Liste), blieben die Knöpfe je nach Zeitpunkt 190 px zu weit rechts
        if (!top.__mcBarStart) {
          this.lastListRight = listRight - (folderRect?.right || 0);
        }
      } else {
        listRight = (folderRect?.right || 0) + (this.lastListRight ?? Services.prefs.getIntPref(LIST_WIDTH_PREF, LIST_WIDTH_DEFAULT));
      }
      const browserLeft = rectOf(browserEl).left;
      const paneRight = browserLeft + listRight;
      // für die übrigen Bereiche merken: dort beginnen die Knöpfe an derselben
      // Stelle, und die Kontaktliste im Adressbuch ist so breit wie die Mailliste
      this.mcButtonsLeft = paneRight + 6;
      if (listRect.width > 1) {
        this.mcListWidth = Math.round(listRect.width);
      }
      // Bezug ist der Anfang des ersten Abstandhalters (die Toolbar hat
      // eigenen Innenabstand); +6 px wie der Einzug in Apple Mail.
      const lead = leadSpacer(content);
      const start = rectOf(lead || content).left;
      let offset = Math.max(0, Math.round(paneRight - start + 6));
      // nie links vom Seitenleisten-Knopf beginnen
      const toggle = top.document.getElementById("spacesPinnedButton");
      const tb = rectOf(toggle);
      if (tb && tb.width) {
        // (1 px: der Kreis von 38 px steht mitten in seinem 40er Platz)
        offset = Math.max(offset, Math.round(tb.right - start + 13));
      }
      // auch während die Today-Pane ein-/ausgleitet: sonst blendet das
      // Nachmessen mitten in der Animation Knöpfe um (ein 45-ms-Hänger)
      const animating = !top.__mcDry && (top.__mcSpacesAnimating || win.__mcAnimating ||
        top.document.getElementById("today-pane-panel")?.__mcAnimating);
      const row = top.document.getElementById("unifiedToolbarContainer");
      // Während einer Ein-/Ausblend-Bewegung alles, was die Kanten weiter unten brauchen, schon hier messen – vor dem
      // ersten Schreiben an die Toolbar-Zeile. Jede Variable dort lässt Thunderbird alle rund 150 Elemente der Zeile
      // neu berechnen, sobald danach wieder gemessen wird; mit Messen und Schreiben im Wechsel waren das in der Mail
      // vier Durchgänge je Bild, jetzt sind es zwei (gemessen im Hauptfenster: rund 580 statt 390 neu berechnete
      // Elemente je Bild, Stil-Zeit der Bewegung etwa ein Siebtel kleiner). Ordnerliste, Ansicht und Zeile ändern ihre
      // Lage durch diese Variablen nicht. Der Anfang der Knöpfe (Ende des ersten Abstandhalters) folgt dem Einzug genau, solange der
      // Abstandhalter vorn steht und nicht gestaucht ist – das zeigt das Bild davor (Ende = Anfang + bisheriger Einzug);
      // sonst wird wie bisher nach dem Schreiben gemessen
      let vorab = null;
      if (animating && row) {
        const offsetBefore = parseFloat(barTarget(top.document).style.getPropertyValue("--mc-toolbar-offset"));
        vorab = {
          rowLeft: rectOf(row).left,
          statusLeft: rectOf(top.document.getElementById("status-bar"))?.left ?? 0,
          leadExact: !!lead && Math.abs(rectOf(lead).right - (start + offsetBefore)) < 0.75,
          // Windows/Linux: Platz rechts neben der Knopfleiste (Fensterknöpfe) ebenfalls vorab; der Einzug ändert ihn
          // nicht. Nach dem Schreiben gemessen war das ein dritter Durchgang je Bild, seit die Bewegung auch dort den
          // Platz links oben (≡, --mc-tl-reserve) mitführt (Linux- und Windows-Lauf 50252951795/50252972140)
          tail: rowTail(top.document),
        };
      }
      // Today-Pane gleitet ein: Der Einzug steht seit Beginn der Bewegung am Endmaß (gemessen, solange die Pane im
      // Fluss lag). Liegt sie über dem Inhalt, ist die Mailliste vorübergehend breiter, wenn sie mit offener Pane
      // schmaler wird (ESR, 1500 px: 667 statt 650 px) – wer jetzt nachmisst, schöbe alle Knöpfe um diese Differenz
      // nach rechts und am Ende zurück (Sprung um 17 px im ersten und im letzten Bild)
      const tpPanel = top.document.getElementById("today-pane-panel");
      const tpSlidingIn = !top.__mcDry && !!tpPanel?.__mcAnimating && tpPanel.__mcSliding == "in";
      if (!tpSlidingIn) {
        setBarVar(top.document, "--mc-toolbar-offset", `${offset}px`);
      }
      setVar(top.document.getElementById("unifiedToolbarContainer"), "--mc-row-tail", `${vorab ? vorab.tail : rowTail(top.document)}px`);
      if (!animating) {
        // passt, wenn die Knöpfe an der Listenkante beginnen und das Suchfeld
        // noch nicht ganz zur Lupe (40 px) geschrumpft ist – wie Apple Mail
        // wird zuerst die Suche schmaler, erst dann weichen Knöpfe
        const search = content.querySelector(':scope > li[item-id="search-bar"]');
        // Der Abstand nach „Verfassen“ (69 px) schrumpft vor allem anderen bis
        // auf 12 px, wird aber erst unten nachgeführt: was er noch hergeben
        // kann, zählt hier als Platz. Sonst wichen nach einem Sprung der
        // Breite (Start, Today-Pane, geöffnetes Suchfeld wieder zu) mehr
        // Pillen als nötig, der Abstand blieb dank des frei gewordenen Platzes
        // bei 69 px, und die Pillen kamen bei gleicher Fensterbreite nicht
        // zurück (GitHub #67)
        const writeLi = content.querySelector(':scope > li[item-id="write-message"]');
        const slack = writeLi && rectOf(writeLi).width
          ? Math.max(0, (parseFloat(top.getComputedStyle(writeLi).marginInlineEnd) || 0) - 12)
          : 0;
        // Gemessen wird am Abstandhalter vorn (lead), nicht am ersten
        // Abstandhalter der Leiste: bei eigener Belegung ohne Abstandhalter
        // vorn ist der erste ein ausgeblendeter eines anderen Bereichs (Kante
        // 0 – dann wichen alle Knöpfe, obwohl Platz war) oder einer mitten in
        // der Leiste (passt immer – dann wich keiner, und die Knöpfe liefen
        // rechts unter den Today-Knopf, GitHub #52). Ohne Abstandhalter vorn
        // passt es, solange kein Knopf rechts über die Leiste hinausragt
        const fitsRow = () => {
          const lack = searchLackOf(content, search);
          if (lack > slack) {
            return false;
          }
          if (lead) {
            return rectOf(lead).right + slack - lack >= start + offset - 2;
          }
          const right = rectOf(content).right - (parseFloat(top.getComputedStyle(content).paddingInlineEnd) || 0) + 1;
          let over = 0;
          for (const li of content.children) {
            const r = li.getAttribute("item-id") == "spacer" ? null : rectOf(li);
            if (r?.width) {
              over = Math.max(over, r.right - right);
            }
          }
          return over + lack <= slack;
        };
        squeezeToolbar(top.document, fitsRow);
      }
      // Suchfeld in jedem Bereich gleich breit (333 px wie Apple Mail, bzw. so
      // breit wie sein Platzhalter): fehlt dafür Platz, wird zuerst der Abstand
      // nach „Verfassen“ kleiner (69 → 12 px)
      const write = content.querySelector(':scope > li[item-id="write-message"]');
      const search = content.querySelector(':scope > li[item-id="search-bar"]');
      // (nicht während einer Ein-/Ausblend-Animation – das kostet pro Bild ein
      // komplettes Neuberechnen; am Ende wird einmal gemessen)
      if (!animating && write && search && rectOf(write).width) {
        // Abstandhalter vor dem Suchfeld – der Überlauf-Knopf „»“ steht
        // dazwischen (auch ausgeblendet), ebenso ausgeblendete Einträge
        let spacer = search.previousElementSibling;
        while (spacer && spacer.getAttribute("item-id") != "spacer" &&
               (spacer.id == OVERFLOW_ID || spacer.hidden || !rectOf(spacer).width)) {
          spacer = spacer.previousElementSibling;
        }
        const gap = parseFloat(top.getComputedStyle(write).marginInlineEnd) || 0;
        // das Suchfeld wird höchstens so breit wie Lupe + Platzhalter
        // (max-width mit --mc-search-fit, z. B. 169 px bei „Search All
        // Mailboxes“) – fehlt ihm nur bis dahin Platz
        // (aus --mc-search-fit, nicht aus der berechneten max-width: die hält das
        // Feld auf der Lupe, solange Pillen weichen – der Abstand muss trotzdem
        // zuerst auf 12 px, sonst stand er bei 69 px und „Abrufen“ rutschte im
        // schmalsten Fenster über den Seitenleisten-Knopf)
        const searchMax = Math.min(333, parseFloat(search.style.getPropertyValue("--mc-search-fit")) || 333);
        const spare = (spacer?.getAttribute("item-id") == "spacer" ? rectOf(spacer).width : 0) -
          Math.max(0, searchMax - rectOf(search).width);
        const next = Math.max(12, Math.min(69, Math.round(gap + spare)));
        if (Math.abs(next - gap) >= 1) {
          setBarVar(top.document, "--mc-write-gap", `${next}px`);
        }
      } else if (animating && win.__mcGapRun && win.__mcFortschritt) {
        // Ein-/Ausblenden der Seitenleiste: der Abstand gleitet je Bild vom
        // Anfangs- zum vorab gerechneten Endwert (toggleSidebar) – sonst blieb
        // er bis zum Ende stehen, und alle Knöpfe rechts von „Verfassen“
        // sprangen dann um bis zu 57 px (12 → 69 px)
        const [a, b] = win.__mcGapRun;
        setBarVar(top.document, "--mc-write-gap", `${Math.round(a + (b - a) * win.__mcFortschritt())}px`);
      }
      // ebenso der Abstand vor der Mittelgruppe (Mail, siehe toggleSidebar)
      if (animating && win.__mcMidRun && win.__mcFortschritt) {
        const [a, b, l0, l1] = win.__mcMidRun;
        const p = Number.isFinite(l0) && Number.isFinite(l1) && Math.abs(l1 - l0) >= 1
          ? Math.min(1, Math.max(0, (offset - l0) / (l1 - l0)))
          : win.__mcFortschritt();
        setBarVar(top.document, "--mc-mid-gap", `${(a + (b - a) * p).toFixed(2)}px`);
      }
      // Rechte Kante der Ordnerliste relativ zur Toolbar-Zeile: damit färbt
      // userChrome.css die Seitenleiste bis ganz nach oben grau wie in Apple Mail.
      const folderPane = win.document.getElementById("folderPane");
      if (folderPane && row) {
        const fr = vorab ? folderRect : rectOf(folderPane);
        const right = fr.width
          ? (vorab ? browserLeft : rectOf(browserEl).left) + fr.right - (vorab ? vorab.rowLeft : rectOf(row).left)
          : 0;
        setBarVar(top.document, "--mc-sidebar-right", `${Math.max(0, Math.round(right))}px`
        );
        // rechte Kante der Mailliste für die Trennlinie in der Toolbar-Zeile
        // Ist das Fenster für alle Knöpfe zu schmal, schrumpft der Einzug davor –
        // die Kopfzeile über der Liste endet dann vor dem ersten Knopf
        // (ohne Abstandhalter vorn: linke Kante des ersten sichtbaren Knopfs)
        const firstShown = lead ? null : [...content.children].find(li => !li.hidden && rectOf(li)?.width);
        const buttonsStart = vorab?.leadExact ? start + offset
          : lead ? rectOf(lead).right : firstShown ? rectOf(firstShown).left : paneRight;
        const rowLeft = vorab ? vorab.rowLeft : rectOf(row).left;
        // Trennlinie an der echten Kante der Mailliste; reicht der Platz nicht
        // und die Knöpfe beginnen schon links davon, entfällt sie in der
        // Toolbar-Zeile (statt versetzt quer durch die Knöpfe zu laufen)
        const listRight = buttonsStart >= paneRight - 2 ? paneRight - rowLeft : -10;
        setBarVar(top.document, "--mc-lh-right", `${Math.round(Math.min(paneRight, buttonsStart - 6) - rowLeft)}px`);
        // auf ganze Bildpunkte des Bildschirms (Retina: 0,5 px) – wie der
        // Rand der Mailliste, sonst steht die Linie oben um einen Punkt daneben
        const dpr = top.devicePixelRatio || 1;
        setBarVar(top.document, "--mc-list-right", `${Math.round(listRight * dpr) / dpr}px`
        );
        // Die Tab-Leiste kann weiter rechts beginnen (z. B. neben der
        // Bereiche-Leiste) – dort dieselben Kanten, um den Versatz korrigiert.
        const tabs = !spacesMoving && top.document.getElementById("tabs-toolbar");
        if (tabs) {
          const shift = rectOf(tabs).left - rectOf(row).left;
          setVar(tabs, "--mc-sidebar-right", `${Math.max(0, Math.round(right - shift))}px`);
          setVar(tabs, "--mc-list-right", `${Math.round((listRight - shift) * dpr) / dpr}px`);
        }
        // Statusleiste ebenso: Seitenleisten-Grau läuft unten bis zum Fensterrand, auch in jedem Bild der
        // Bereiche-Leiste (sonst blieb es beim Ausblenden bis zum Ende stehen und das Online-Zeichen sprang; es ist
        // der einzige Wert dort, und ihre Lage ist vor dem ersten Schreiben gemessen)
        const status = top.document.getElementById("status-bar");
        if (status) {
          const shift = (vorab ? vorab.statusLeft : rectOf(status).left) - (vorab ? vorab.rowLeft : rectOf(row).left);
          setVar(status, "--mc-sidebar-right", `${Math.max(0, Math.round(right - shift))}px`);
        }
      }
      return true;
    };
    // beim Öffnen des Fensters erst zeigen, wenn die Stelle feststeht, danach die Stelle merken (ToolbarStart)
    // (nicht, solange das Suchfeld wächst oder schrumpft: Knöpfe sind dann nur verschoben, glideSearch misst am Ende nach)
    const update = () => top.__mcSearchGliding || ToolbarStart.run(top, measure, update, !!(top.__mcDry || top.__mcSpacesAnimating || win.__mcAnimating ||
      top.document.getElementById("today-pane-panel")?.__mcAnimating));
    this.offsetUpdaters ??= new Set();
    this.offsetUpdaters.add(update);
    // von außen anstoßen (automatisches Einklappen misst danach den Platz)
    win.__mcRelayout = update;
    const ro = new win.ResizeObserver(update);
    ro.observe(threadPane);
    const fp = win.document.getElementById("folderPane");
    if (fp) {
      ro.observe(fp);
    }
    // Ordnerliste ein-/ausgeklappt: sofort neu ausrichten (ein eingeklapptes
    // Element meldet der ResizeObserver nicht zuverlässig)
    const splitterEl = win.document.getElementById("folderPaneSplitter");
    const onSplitter = () => win.setTimeout(update, 0);
    for (const type of ["splitter-collapsed", "splitter-expanded", "splitter-resized"]) {
      splitterEl?.addEventListener(type, onSplitter);
    }
    this.addWinRestorer(win, () => {
      for (const type of ["splitter-collapsed", "splitter-expanded", "splitter-resized"]) {
        splitterEl?.removeEventListener(type, onSplitter);
      }
    });
    ro.observe(win.document.documentElement);
    // auch die Toolbar-Zeile selbst: ändert sich nur sie (Fenster wird auf
    // seine Mindestbreite nachgezogen, Today-Pane), blieben sonst Knöpfe aus
    // einem engeren Zwischenstand ausgeblendet, obwohl wieder Platz ist
    // Ebenso die Knopfleiste darin (ohne Innenabstand gemessen): das Hinweis-Symbol einer Add-on-Installation
    // steht in derselben Zeile, die Knopfleiste macht ihm mit ihrem Innenabstand Platz – die Zeile bleibt dabei
    // gleich breit, und ohne neue Messung wich keine Pille bzw. blieb danach eingeklappt (GitHub #67)
    const toolbarRow = top.document.getElementById("unifiedToolbarContainer");
    const rowRo = toolbarRow ? new top.ResizeObserver(() => update()) : null;
    rowRo?.observe(toolbarRow);
    const toolbarContent = top.document.getElementById("unifiedToolbarContent");
    if (toolbarContent) {
      rowRo?.observe(toolbarContent);
    }
    // Tab mit dieser Mailansicht geschlossen: Beobachter am Hauptfenster und Eintrag in der gemeinsamen Liste lösen –
    // beide hielten sonst die geschlossene Mailansicht samt Dokument im Speicher (je Ordner-Tab rund 11 MB)
    win.addEventListener("unload", () => {
      ro.disconnect();
      rowRo?.disconnect();
      this.offsetUpdaters?.delete(update);
    }, { once: true });
    update();
    this.addWinRestorer(win, () => {
      ro.disconnect();
      rowRo?.disconnect();
      this.offsetUpdaters?.delete(update);
      const tabsBar = top.document.getElementById("tabs-toolbar");
      tabsBar?.style.removeProperty("--mc-sidebar-right");
      tabsBar?.style.removeProperty("--mc-list-right");
      top.document.getElementById("status-bar")?.style.removeProperty("--mc-sidebar-right");
      barTarget(top.document).style.removeProperty("--mc-toolbar-offset");
      barTarget(top.document).style.removeProperty("--mc-sidebar-right");
      barTarget(top.document).style.removeProperty("--mc-list-right");
      barTarget(top.document).style.removeProperty("--mc-lh-right");
    });
  }

  // Eigene Symbole statt Thunderbirds --icon-*-Grafiken. Die SVGs nutzen
  // context-stroke/-fill (Farbe vom Element) – das erlauben nur chrome:// und
  // resource://, deshalb resource://mailcards/ auf die Erweiterung zeigen lassen
  // und icon-vars.css als Benutzer-Stylesheet für alle Dokumente anmelden.
  registerIconVars() {
    if (!extensionRoot) {
      return;
    }
    const res = Services.io.getProtocolHandler("resource").QueryInterface(Ci.nsIResProtocolHandler);
    res.setSubstitution("mailcards", extensionRoot);
    this.restorers.push(() => res.setSubstitution("mailcards", null));
    // Schrift Inter (Windows, Linux; @font-face in theme.css) als chrome://mailcards/content/…: von
    // resource:// lädt Thunderbird keine Schriften (NetworkError, gemessen), von chrome:// schon. Nur der
    // Schriftordner, ohne contentaccessible – Webseiten in Mails erreichen ihn nicht
    try {
      const aom = Cc["@mozilla.org/addons/addon-manager-startup;1"].getService(Ci.amIAddonManagerStartup);
      const fonts = aom.registerChrome(Services.io.newURI("manifest.json", null, extensionRoot),
        [["content", "mailcards", "vendor/inter/"]]);
      this.restorers.push(() => fonts.destruct());
    } catch (e) {
      log("font chrome error", String(e).slice(0, 120));
    }
    // Stilblätter mit fester Adresse (Info-Fenster, Einstellungsseite: <link> ohne Version): nach einem
    // Paketwechsel ohne Neustart lieferte Thunderbirds Zwischenspeicher dort noch die alte Fassung – leeren
    try {
      if (typeof ChromeUtils.clearResourceCache == "function") {
        ChromeUtils.clearResourceCache({ types: ["stylesheet"] });
      } else {
        ChromeUtils.clearStyleSheetCache?.();
      }
    } catch (e) {
      log("stylesheet cache error", String(e).slice(0, 120));
    }
    // Design in alle offenen Fenster (neue übernimmt der docObserver);
    // die Version in der Adresse umgeht Thunderbirds Stylesheet-Zwischenspeicher
    ThemeSheet.uri = `resource://mailcards/theme.css?v=${extensionVersion}`;
    ThemeSheet.init();
    for (const win of Services.wm.getEnumerator(null)) {
      ThemeSheet.applyTree(win);
    }
    this.restorers.push(() => ThemeSheet.removeAll());
    const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
    // Scrollleisten nur beim Scrollen, Griff flach (GitHub #76) – global, damit
    // auch Nachrichtentexte und Dialoge ohne eigenes Design-Stylesheet erfasst
    // sind: noscroll.css nimmt sie dort ganz weg, wo der Scrollbereich begrenzt
    // ist, scrollbar.css (Agent-Stilblatt, nur das erreicht die Teile der
    // Leiste) zeichnet Griff und Spur
    const noScroll = Services.io.newURI(`resource://mailcards/noscroll.css?v=${extensionVersion}`);
    const scrollbar = Services.io.newURI(`resource://mailcards/scrollbar.css?v=${extensionVersion}`);
    // Mailtext ohne Standardrand an der linken Kante der Mail (mail-rand.css, Board WKHrw)
    const mailRand = Services.io.newURI(`resource://mailcards/mail-rand.css?v=${extensionVersion}`);
    for (const [uri, type] of [[noScroll, sss.USER_SHEET], [scrollbar, sss.AGENT_SHEET], [mailRand, sss.USER_SHEET]]) {
      if (!sss.sheetRegistered(uri, type)) {
        sss.loadAndRegisterSheet(uri, type);
      }
      this.restorers.push(() => {
        if (sss.sheetRegistered(uri, type)) {
          sss.unregisterSheet(uri, type);
        }
      });
    }
    // Leisten über dem Inhalt auf jedem System, nur beim Scrollen (am Mac mit
    // „immer“ bleiben sie stehen, unten); ausblenden 0,45 s nach dem Scrollen (wie
    // unter macOS, dazu 0,2 s Ausblenden). Als Vorgabe: eine eigene Einstellung in about:config bleibt.
    // Eine Vorgabe, die es vorher nicht gab, bleibt beim Zurücknehmen bis zum
    // Neustart stehen (Vorgaben werden nicht gespeichert): nach deleteBranch
    // scheiterte unter Thunderbird 153 ESR das erneute setIntPref beim
    // Aus- und Einschalten mit NS_ERROR_UNEXPECTED, und halo.spaces lud nicht
    const scrollDefaults = Services.prefs.getDefaultBranch("");
    for (const [pref, value] of [["ui.useOverlayScrollbars", 1], ["ui.scrollbarFadeBeginDelay", 450]]) {
      try {
        const had = scrollDefaults.getPrefType(pref) == Ci.nsIPrefBranch.PREF_INT;
        const before = had ? scrollDefaults.getIntPref(pref) : null;
        scrollDefaults.setIntPref(pref, value);
        if (had) {
          this.restorers.push(() => scrollDefaults.setIntPref(pref, before));
        }
      } catch (e) {
        // nie den Start des Designs abbrechen
        log("scrollbar pref error", pref, String(e).slice(0, 120));
      }
    }
    // Am Mac „Scrollbalken einblenden: Immer“, unter Windows und Linux „immer anzeigen“: dieselbe Leiste bleibt stehen.
    // Neu gelesen bei Wechsel der Darstellung und wenn Thunderbird wieder nach
    // vorn kommt (dazwischen liegen die Systemeinstellungen)
    const immer = Services.io.newURI(`resource://mailcards/scrollbar-always.css?v=${extensionVersion}`);
    const applyImmer = () => {
      try {
        const on = leistenImmer(Services.appinfo.OS, Rollbalken.einstellung());
        const has = sss.sheetRegistered(immer, sss.AGENT_SHEET);
        if (on && !has) {
          sss.loadAndRegisterSheet(immer, sss.AGENT_SHEET);
        } else if (!on && has) {
          sss.unregisterSheet(immer, sss.AGENT_SHEET);
        }
      } catch (e) {
        log("scrollbar setting error", String(e).slice(0, 120));
      }
    };
    const immerObs = { observe: applyImmer };
    const immerTopics = ["look-and-feel-changed", "mac_app_activate"];
    immerTopics.forEach(t => Services.obs.addObserver(immerObs, t));
    applyImmer();
    this.restorers.push(() => {
      immerTopics.forEach(t => Services.obs.removeObserver(immerObs, t));
      if (sss.sheetRegistered(immer, sss.AGENT_SHEET)) {
        sss.unregisterSheet(immer, sss.AGENT_SHEET);
      }
    });
    // Linux meldet weder den Wechsel der Einstellung noch die Rückkehr zu Thunderbird als Ereignis des Programms:
    // dort beim Aktivieren eines Hauptfensters neu lesen
    if (Services.appinfo.OS == "Linux") {
      const watched = new Set();
      const unwatch = w => {
        w.removeEventListener("activate", applyImmer);
        watched.delete(w);
      };
      ExtensionSupport.registerWindowListener("mail-cards-scrollbars", {
        chromeURLs: ["chrome://messenger/content/messenger.xhtml"],
        onLoadWindow: w => {
          w.addEventListener("activate", applyImmer);
          watched.add(w);
        },
        onUnloadWindow: unwatch,
      });
      this.restorers.push(() => {
        ExtensionSupport.unregisterWindowListener("mail-cards-scrollbars");
        [...watched].forEach(unwatch);
      });
    }
    // Textmails in der Systemschrift – schaltet sofort mit der Einstellung um
    const plain = Services.io.newURI(`resource://mailcards/plaintext.css?v=${extensionVersion}`);
    const systemSchrift = () => Services.prefs.getBoolPref(PLAIN_TEXT_PREF, true) && Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true);
    const applyPlain = () => {
      const on = systemSchrift();
      const has = sss.sheetRegistered(plain, sss.USER_SHEET);
      if (on && !has) {
        sss.loadAndRegisterSheet(plain, sss.USER_SHEET);
      } else if (!on && has) {
        sss.unregisterSheet(plain, sss.USER_SHEET);
      }
    };
    const plainObs = { observe: applyPlain };
    Services.prefs.addObserver(PLAIN_TEXT_PREF, plainObs);
    applyPlain();
    this.restorers.push(() => {
      Services.prefs.removeObserver(PLAIN_TEXT_PREF, plainObs);
      if (sss.sheetRegistered(plain, sss.USER_SHEET)) {
        sss.unregisterSheet(plain, sss.USER_SHEET);
      }
    });
    // Verfassen-Fenster in derselben Schrift, nur Anzeige (Stilblatt des Nutzers, nie Teil der Mail); gilt wie
    // plaintext.css schon beim Laden des Editor-Dokuments, eigene Schriftwahl in Thunderbird hat Vorrang
    const fontSheets = ["compose-font", "compose-font-text"].map(n => Services.io.newURI(`resource://mailcards/${n}.css?v=${extensionVersion}`));
    const setSheet = (uri, on) => {
      const has = sss.sheetRegistered(uri, sss.USER_SHEET);
      if (on && !has) {
        sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
      } else if (!on && has) {
        sss.unregisterSheet(uri, sss.USER_SHEET);
      }
    };
    const applyComposeFont = () => {
      const on = systemSchrift();
      const use = verfassenSchrift(Services.prefs.getChildList("font.").filter(p => Services.prefs.prefHasUserValue(p)));
      setSheet(fontSheets[0], on && use.html);
      setSheet(fontSheets[1], on && use.text);
    };
    const composeFontObs = { observe: applyComposeFont };
    Services.prefs.addObserver(PLAIN_TEXT_PREF, composeFontObs);
    Services.prefs.addObserver("font.", composeFontObs);
    applyComposeFont();
    this.restorers.push(() => {
      Services.prefs.removeObserver(PLAIN_TEXT_PREF, composeFontObs);
      Services.prefs.removeObserver("font.", composeFontObs);
      fontSheets.forEach(uri => setSheet(uri, false));
    });
    // Thunderbirds Schriftgröße auch für die festen Größen des Designs:
    // --mt-font-scale (fontScale) global für alle Seiten; bei Standardgröße
    // kein Blatt
    let scaleUri = null;
    const applyFontScale = () => {
      const scale = fontScale();
      const uri = scale == 1 ? null : Services.io.newURI(`data:text/css,:root{--mt-font-scale:${scale}}`);
      if (uri?.spec == scaleUri?.spec) {
        return;
      }
      if (scaleUri && sss.sheetRegistered(scaleUri, sss.USER_SHEET)) {
        sss.unregisterSheet(scaleUri, sss.USER_SHEET);
      }
      if (uri) {
        sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
      }
      scaleUri = uri;
    };
    const scaleObs = { observe: applyFontScale };
    Services.prefs.addObserver("mail.uifontsize", scaleObs);
    applyFontScale();
    // Standardgröße des Systems kennt Thunderbird erst mit dem ersten Fenster
    const scaleTimer = setTimeout(applyFontScale, 3000);
    this.restorers.push(() => {
      clearTimeout(scaleTimer);
      Services.prefs.removeObserver("mail.uifontsize", scaleObs);
      if (scaleUri && sss.sheetRegistered(scaleUri, sss.USER_SHEET)) {
        sss.unregisterSheet(scaleUri, sss.USER_SHEET);
      }
    });
    // gedruckte Mail im Stil von Apple Mail (print.css) – gehört zum Design
    const print = Services.io.newURI(`resource://mailcards/print.css?v=${extensionVersion}`);
    if (Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true) && !sss.sheetRegistered(print, sss.USER_SHEET)) {
      sss.loadAndRegisterSheet(print, sss.USER_SHEET);
    }
    this.restorers.push(() => {
      if (sss.sheetRegistered(print, sss.USER_SHEET)) {
        sss.unregisterSheet(print, sss.USER_SHEET);
      }
    });
    // Ungelesene Mails leicht in Akzentfarbe (Option, Standard aus) – schaltet sofort um
    const tint = Services.io.newURI(`resource://mailcards/unread-tint.css?v=${extensionVersion}`);
    const applyTint = () => {
      const on = Services.prefs.getBoolPref(UNREAD_TINT_PREF, false);
      const has = sss.sheetRegistered(tint, sss.USER_SHEET);
      if (on && !has) {
        sss.loadAndRegisterSheet(tint, sss.USER_SHEET);
      } else if (!on && has) {
        sss.unregisterSheet(tint, sss.USER_SHEET);
      }
    };
    const tintObs = { observe: applyTint };
    Services.prefs.addObserver(UNREAD_TINT_PREF, tintObs);
    applyTint();
    this.restorers.push(() => {
      Services.prefs.removeObserver(UNREAD_TINT_PREF, tintObs);
      if (sss.sheetRegistered(tint, sss.USER_SHEET)) {
        sss.unregisterSheet(tint, sss.USER_SHEET);
      }
    });
    // ::part-Regeln gelten nur aus Author-Stylesheets (siehe parts.css)
    if (Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true)) {
      const parts = Services.io.newURI(`resource://mailcards/parts.css?v=${extensionVersion}`);
      if (!sss.sheetRegistered(parts, sss.AUTHOR_SHEET)) {
        sss.loadAndRegisterSheet(parts, sss.AUTHOR_SHEET);
      }
      this.restorers.push(() => {
        if (sss.sheetRegistered(parts, sss.AUTHOR_SHEET)) {
          sss.unregisterSheet(parts, sss.AUTHOR_SHEET);
        }
      });
      // reine Textmails ruhiger (textmail.css): Zitate grau, ein Balken je Ebene,
      // eine Kante mit dem Mailkopf, Zeilen höchstens 680 px – mit dem Design,
      // unabhängig vom Schalter „Mails in Systemschrift“
      const textmail = Services.io.newURI(`resource://mailcards/textmail.css?v=${extensionVersion}`);
      if (!sss.sheetRegistered(textmail, sss.USER_SHEET)) {
        sss.loadAndRegisterSheet(textmail, sss.USER_SHEET);
      }
      this.restorers.push(() => {
        if (sss.sheetRegistered(textmail, sss.USER_SHEET)) {
          sss.unregisterSheet(textmail, sss.USER_SHEET);
        }
      });
      // Quelltext einer Mail: Systemschrift für Code, Rand, Fläche des Fensters
      // (viewsource.css); die Namen der Kopfzeilen markiert ein kleiner Actor
      // im Inhaltsprozess (viewsource-child.mjs), damit sie grau stehen
      const src = Services.io.newURI(`resource://mailcards/viewsource.css?v=${extensionVersion}`);
      if (!sss.sheetRegistered(src, sss.USER_SHEET)) {
        sss.loadAndRegisterSheet(src, sss.USER_SHEET);
      }
      try {
        registerActorFresh(ChromeUtils, "McViewSource", {
          child: { esModuleURI: `resource://mailcards/viewsource-child.mjs?v=${extensionVersion}`, events: { DOMContentLoaded: {} } },
          messageManagerGroups: ["browsers"],
        });
      } catch (e) {
        log("viewsource actor", e);
      }
      this.restorers.push(() => {
        if (sss.sheetRegistered(src, sss.USER_SHEET)) {
          sss.unregisterSheet(src, sss.USER_SHEET);
        }
        try {
          ChromeUtils.unregisterWindowActor("McViewSource");
        } catch {} // gewollt: nicht registriert (Fehler beim Start), nichts zu tun
      });
      // Standard-Tooltip (anonymer Inhalt) wie die übrigen Tooltips – dort
      // wirken nur Stilblätter der Stufe AGENT (siehe tooltip.css)
      const tip = Services.io.newURI(`resource://mailcards/tooltip.css?v=${extensionVersion}`);
      if (!sss.sheetRegistered(tip, sss.AGENT_SHEET)) {
        sss.loadAndRegisterSheet(tip, sss.AGENT_SHEET);
      }
      this.restorers.push(() => {
        if (sss.sheetRegistered(tip, sss.AGENT_SHEET)) {
          sss.unregisterSheet(tip, sss.AGENT_SHEET);
        }
      });
      // Textfläche des Verfassen-Fensters (about:blank?compose) dunkel in der
      // Fläche des Fensters – theme.css gilt dort nicht (siehe compose-body.css)
      const body = Services.io.newURI(`resource://mailcards/compose-body.css?v=${extensionVersion}`);
      if (!sss.sheetRegistered(body, sss.USER_SHEET)) {
        sss.loadAndRegisterSheet(body, sss.USER_SHEET);
      }
      this.restorers.push(() => {
        if (sss.sheetRegistered(body, sss.USER_SHEET)) {
          sss.unregisterSheet(body, sss.USER_SHEET);
        }
      });
    }
    if (!Services.prefs.getBoolPref("extensions.mailcards.appleIcons", true)) {
      return;
    }
    const uri = Services.io.newURI(`resource://mailcards/icon-vars.css?v=${extensionVersion}`);
    if (!sss.sheetRegistered(uri, sss.USER_SHEET)) {
      sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
    }
    this.restorers.push(() => {
      if (sss.sheetRegistered(uri, sss.USER_SHEET)) {
        sss.unregisterSheet(uri, sss.USER_SHEET);
      }
    });
  }

  // Kontextmenü der Nachrichten wie in Apple Mail, ohne Untermenüs für das
  // Häufige: Öffnen, Als neue Nachricht bearbeiten | Antworten, Allen
  // antworten, (Liste, Newsgroup), Weiterleiten, als Anhang, Umleiten |
  // Erinnern | Gelesen/Ungelesen, Stern, Spam, Ignorieren, Beobachten,
  // Löschen | Archivieren, Verschieben, Kopieren | Umwandeln | Filter
  // anwenden. Thunderbirds Einträge werden nur umgehängt (Befehle, Tasten und
  // Ein-/Ausblenden bleiben bei Thunderbird); Untermenüs, Schlagwörter,
  // Speichern und Drucken (Menüleiste) fallen weg.
  hookMailContext(doc) {
    hookNewTabMenus(doc, { push: fn => this.addWinRestorer(doc.defaultView, fn) });
    // Schlagwort-Menüs der Mailansicht (Kontextmenü, Mailkopf) – eigenes InitMessageTags je Dokument
    if (doc.defaultView && !TagMenus.attached(doc.defaultView)) {
      TagMenus.attach(doc.defaultView);
      this.addWinRestorer(doc.defaultView, () => TagMenus.detach(doc.defaultView));
    }
    const popup = doc.getElementById("mailContext");
    const start = doc.getElementById("mailContext-open");
    if (!popup || !start || popup.__mcList) {
      return;
    }
    popup.__mcList = true;
    const win = doc.defaultView;
    const $ = id => doc.getElementById(id);
    const enabled = command => {
      try {
        return !!win.commandController?.isCommandEnabled(command);
      } catch {
        return false;
      }
    };
    const own = (id, label, command) => {
      const item = doc.createXULElement("menuitem");
      item.id = id;
      item.setAttribute("label", tr(label));
      item.addEventListener("command", event => {
        event.stopPropagation();
        win.commandController?.doCommand(command, event);
      });
      return item;
    };
    // eigener Text statt Thunderbirds Untermenü-Kurzform („Read“, „As Spam“)
    const relabel = (id, label) => {
      const el = $(id);
      if (el) {
        el.removeAttribute("data-l10n-id");
        el.removeAttribute("data-l10n-args");
        el.setAttribute("label", tr(label));
        el.classList.remove("menuitem-iconic");
      }
      return el;
    };
    const open = own("mcContextOpen", "Open", "cmd_openMessage");
    const filters = own("mcContextRunFilters", "Apply Rules", "cmd_applyFiltersToSelection");
    // Filter aus dieser Mail anlegen – stand nur im ausgeblendeten Menü Message
    const makeFilter = own("mcContextCreateFilter", "Create Rule from Message…", "cmd_createFilterFromMenu");
    // Postausgang: „Send“ sendet die wartenden Mails (z. B. nach einer
    // Netzunterbrechung steckengeblieben) – wie Thunderbirds „Send Unsent
    // Messages“, das sonst nur im Menü File steht
    const sendOutbox = doc.createXULElement("menuitem");
    sendOutbox.id = "mcContextSendOutbox";
    sendOutbox.setAttribute("label", tr("Send"));
    sendOutbox.addEventListener("command", event => {
      event.stopPropagation();
      sendOutboxNow(win.browsingContext?.topChromeWindow);
    });
    const remindSep = doc.createXULElement("menuseparator");
    remindSep.id = "mcContextRemindSep";
    const S = "-";
    const order = [
      sendOutbox, open, "mailContext-editAsNew", S,
      relabel("mailContext-replySender", "Reply"), relabel("mailContext-replyAll", "Reply All"), "mailContext-replyList",
      "mailContext-replyNewsgroup", "mailContext-forward", relabel("mailContext-forwardAsAttachment", "Forward as Attachment"),
      "mailContext-redirect", remindSep, S,
      relabel("mailContext-markRead", "Mark as Read"), relabel("mailContext-markUnread", "Mark as Unread"),
      "mailContext-markFlagged", relabel("mailContext-markAsJunk", "Mark as Spam"),
      relabel("mailContext-markAsNotJunk", "Mark as Not Spam"), "mailContext-ignoreThread", "mailContext-ignoreSubthread",
      "mailContext-watchThread", relabel("navContext-delete", "Delete"), "mailContext-cancel", S,
      "mailContext-archive", "mailContext-moveMenu", "mailContext-copyMenu", S,
      "mailContext-calendar-convert-menu", S,
      filters, makeFilter, "mailContext-downloadSelected",
    ];
    const moved = [];
    for (const entry of order) {
      const el = entry == S ? doc.createXULElement("menuseparator") : typeof entry == "string" ? $(entry) : entry;
      if (el?.localName == "menuseparator") {
        el.classList.add("mc-ctx-sep");
      }
      if (el) {
        moved.push([el, el.parentNode, el.nextSibling]);
        start.before(el);
      }
    }
    // Stern als Ein-/Ausschalter mit Text statt Häkchen (Merkmal und Thunderbirds Text merken: der Rückbau gibt beides zurück)
    const star = $("mailContext-markFlagged");
    const starWas = star && { type: star.getAttribute("type"), label: star.getAttribute("label") };
    star?.removeAttribute("type");
    const off = ["mailContext-open", "mailContext-reply", "mailContext-forwardRedirect", "mailContext-moveToFolderAgain",
      "mailContext-tags", "mailContext-mark", "mailContext-organize", "mailContext-threads", "mailContext-saveAs",
      "mailContext-print", "mailContext-navigation", "mailContext-sep-navigation"].map($).filter(Boolean);
    off.forEach(el => el.setAttribute("mc-ctx-off", ""));
    const onShowing = event => {
      if (event.target != popup) {
        return;
      }
      // nach Thunderbirds eigenem Aufbau: von Gelesen/Ungelesen und Spam/kein
      // Spam nur den passenden Eintrag zeigen (Thunderbird zeigt beide)
      const messages = !$("navContext-delete")?.hidden || !$("mailContext-moveMenu")?.hidden;
      let hdrs = [];
      try {
        hdrs = [...(win.gDBView?.getSelectedMsgHdrs() || [])];
      } catch {} // gewollt: ohne Mailliste (z. B. Kontextmenü eines Ordners) gibt es keine gewählten Mails
      // Konversation: gilt das Menü einer Karte, zählt deren Mail (mailliste.js)
      hdrs = cardStateHdrs(popup.__mcCardHdr?.(), hdrs);
      const first = hdrs[0];
      const unread = hdrs.some(h => !h.isRead);
      const junk = first?.getStringProperty("junkscore") == Ci.nsIJunkMailPlugin.IS_SPAM_SCORE && hdrs.length == 1;
      const show = (id, on) => {
        const el = $(id);
        if (el) {
          el.hidden = !messages || !first || !on;
        }
      };
      show("mailContext-markRead", unread);
      show("mailContext-markUnread", !unread);
      show("mailContext-markAsJunk", !junk);
      show("mailContext-markAsNotJunk", junk);
      $("mailContext-markFlagged")?.setAttribute("label", tr(first?.isFlagged ? "Remove Star" : "Star"));
      // Thunderbird setzt hier bei jedem Öffnen eigene Texte („As Attachment“,
      // „Delete Message“) – nach dem Aufbau wieder durch die eigenen ersetzen
      relabel("mailContext-forwardAsAttachment", "Forward as Attachment");
      const del = $("navContext-delete");
      if (del && del.dataset.imapDeleted != "true") {
        relabel("navContext-delete", "Delete");
      }
      // „Teilfaden ignorieren“ nur bei einer Antwort innerhalb einer Konversation
      const sub = $("mailContext-ignoreSubthread");
      if (sub && !sub.hidden) {
        let reply = false;
        try {
          const thread = first.folder.msgDatabase.getThreadContainingMsgHdr(first);
          reply = thread.numChildren > 1 && thread.getRootHdr().messageKey != first.messageKey;
        } catch {} // gewollt: Mail ohne lesbaren Faden, dann kein Teilfaden
        sub.hidden = !reply;
      }
      // zugeklappte Konversation: Thunderbird zeigt „Forward“ nur bei genau
      // einer Mail; wirkt hier wie Antworten auf die neueste bzw. gewählte Mail
      const fwd = $("mailContext-forward");
      let collapsed = false;
      try {
        collapsed = win.gDBView?.selection?.count == 1 && hdrs.length > 1;
      } catch {} // gewollt: ohne Mailliste keine Konversation
      if (fwd && fwd.hidden && messages && collapsed && enabled("cmd_forward")) {
        fwd.hidden = false;
        fwd.disabled = false;
      }
      open.hidden = !messages || !enabled("cmd_openMessage");
      let queued = false;
      try {
        queued = hdrs.length > 0 && hdrs.every(h => h.folder?.getFlag(Ci.nsMsgFolderFlags.Queue));
      } catch {} // gewollt: Mail ohne lesbaren Ordner, dann kein „Send“
      sendOutbox.hidden = !messages || !queued;
      filters.hidden = !messages || !enabled("cmd_applyFiltersToSelection");
      // Thunderbird erlaubt „Create Rule“ nur bei genau einer gewählten Mail; sonst wäre der Punkt ohne Wirkung
      makeFilter.hidden = !messages || !enabled("cmd_createFilterFromMenu");
      // „Erinnern“ (Remind.hookMenu) hinter die Antworten
      const remind = $("mcRemindMenu");
      if (remind && remind.previousElementSibling != remindSep) {
        remindSep.after(remind);
      }
      // Thunderbird blendet beim Aufbau Trennlinien neben leeren Gruppen aus –
      // die eigenen ordnet das Aufräumen danach selbst
      popup.querySelectorAll(":scope > .mc-ctx-sep").forEach(el => (el.hidden = false));
      tidyMenuSeparators(popup);
    };
    // am Dokument statt am Menü: läuft so nach Thunderbirds eigenem Aufbau
    // (dessen Listener hängt am Menü selbst)
    doc.addEventListener("popupshowing", onShowing);
    this.addWinRestorer(win, () => {
      doc.removeEventListener("popupshowing", onShowing);
      off.forEach(el => el.removeAttribute("mc-ctx-off"));
      if (star && starWas) {
        for (const [name, value] of Object.entries(starWas)) {
          if (value != null) {
            star.setAttribute(name, value);
          }
        }
      }
      for (const [el, parent, next] of moved.reverse()) {
        // (auch „Create Rule from Message…“: blieb sonst stehen und stand nach einem Update ohne Neustart doppelt)
        if (el == open || el == filters || el == makeFilter || el == sendOutbox || el.classList.contains("mc-ctx-sep")) {
          el.remove();
        } else if (parent) {
          parent.insertBefore(el, next?.parentNode == parent ? next : null);
        }
      }
      delete popup.__mcList;
    });
  }
}
