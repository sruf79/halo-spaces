/* halo.spaces – halo.spaces-Fenster (Teil der Experiment-API mailCards).
 *
 * Methoden von CardEnhancer, ausgelagert aus implementation.js: Rückmeldung
 * (sendFeedback), Updates (autoUpdate, findUpdate), Info- und
 * Willkommensfenster (openHaloWindow, openWelcomeWindow, wireHaloWindow …) und „Allen
 * antworten“ (alwaysReplyAll). Sie stehen hier in der Klasse
 * EnhancerHaloFenster; implementation.js lädt diese Datei mit loadPart() direkt
 * nach CardEnhancer und hängt die Methoden unverändert an
 * CardEnhancer.prototype an (this ist also weiter der CardEnhancer). Zur
 * Ladezeit nur Namen nutzen, die vorher schon da sind; alles andere erst zur
 * Laufzeit. Reihe „Code: implementation.js in Module zerlegen“ 8/8.
 */

"use strict";

// Info-Fenster (Help-Menü) und Begrüßung nach der Erstinstallation: zwei eigene
// Seiten. Alles, was nach diesen Fenstern sucht (Fenster öffnen, Update-Weg),
// kennt beide (implementation.js schließt sie bei einem Update)
const HALO_PAGE = "resource://mailcards/about/halo.html";
const WELCOME_PAGE = "resource://mailcards/about/welcome.html";

// Begrüßung, Texte der Seiten 3 und 4 (Element → englischer Schlüssel, die
// Übersetzungen in texte.js). Änderungswünsche an diesen Seiten nur hier und
// in welcome-bilder.js (Bilder)
const WELCOME_TEXTS = {
  "fifth-title": "What goes in the fifth space?",
  "fifth-sub": "Chat, a website you use often, or nothing.",
  "fifth-chat": "Chat",
  "fifth-web": "Website …",
  "fifth-addon": "Add-on",
  "fifth-none": "Nothing",
  "glow-title": "Do you like colors?",
  "glow-sub": "The active space glows softly in the sidebar.",
  "glow-yes": "Yes, let it glow",
  "glow-no": "No, keep it clean",
};

class EnhancerHaloFenster {
  // Feedback: neue Mail an die Feedback-Adresse, mit Versionen zum Nachvollziehen
  async sendFeedback() {
    let version = extensionVersion;
    try {
      const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
      version = (await AddonManager.getAddonByID("mail-cards@sebastian.local"))?.version || version;
    } catch {} // gewollt: Version aus dem Manifest genügt für das Feedback
    const osVersion = Services.sysinfo.getProperty("version");
    const os = Services.appinfo.OS == "Darwin" ? `macOS (Darwin ${osVersion})`
      : Services.appinfo.OS == "WINNT" ? `Windows (${osVersion})` : `${Services.appinfo.OS} (${osVersion})`;
    const subject = `halo.spaces ${version} – Feedback`;
    const body = `${tr("Hi,")}\n\n\n\n—\n` +
      `halo.spaces ${version} · Thunderbird ${Services.appinfo.version} · ${os}`;
    const params = Cc["@mozilla.org/messengercompose/composeparams;1"].createInstance(Ci.nsIMsgComposeParams);
    const fields = Cc["@mozilla.org/messengercompose/composefields;1"].createInstance(Ci.nsIMsgCompFields);
    fields.to = FEEDBACK_ADDRESS;
    fields.subject = subject;
    fields.body = body;
    params.type = Ci.nsIMsgCompType.New;
    params.format = Ci.nsIMsgCompFormat.PlainText;
    params.composeFields = fields;
    MailServices.compose.OpenComposeWindowWithParams(null, params);
  }

  // Weiterempfehlen: neue Mail mit Betreff und kurzem Text samt Link der
  // Projektseite, Empfänger leer – sofort versandbereit (Thunderbird ist hier
  // selbst das Mailprogramm). Wirft, wenn es nicht geht; dann kopiert das
  // Fenster den Text wie bisher in die Zwischenablage
  recommend() {
    // ohne Konto öffnet Thunderbird kein Verfassen-Fenster
    const identity = MailServices.accounts.defaultAccount?.defaultIdentity || MailServices.accounts.allIdentities[0];
    if (!extensionHomepage || !identity) {
      throw new Error(identity ? "no homepage" : "no identity");
    }
    const params = Cc["@mozilla.org/messengercompose/composeparams;1"].createInstance(Ci.nsIMsgComposeParams);
    const fields = Cc["@mozilla.org/messengercompose/composefields;1"].createInstance(Ci.nsIMsgCompFields);
    fields.subject = tr("halo.spaces for Thunderbird");
    fields.body = `${tr("Hi,")}\n\n` +
      `${tr("halo.spaces gives Thunderbird a calm, modern look on macOS. Free. Screenshots and download:")} ${extensionHomepage}\n`;
    params.type = Ci.nsIMsgCompType.New;
    params.format = Ci.nsIMsgCompFormat.PlainText;
    params.composeFields = fields;
    params.identity = identity;
    MailServices.compose.OpenComposeWindowWithParams(null, params);
  }

  // Beim Start nach einem Update suchen und es gleich installieren – höchstens
  // alle 6 Stunden, und nur wenn automatische Updates erlaubt sind
  // (Thunderbirds Einstellung und die des Add-ons im Add-ons-Manager; einen
  // eigenen Schalter gibt es seit 17.11.2026 nicht mehr)
  async autoUpdate() {
    try {
      const now = Math.floor(Date.now() / 1000);
      const last = Services.prefs.getIntPref(AUTO_UPDATE_LAST_PREF, 0);
      if (last && now - last < 6 * 3600 && now >= last) {
        return;
      }
      const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
      const addon = await AddonManager.getAddonByID("mail-cards@sebastian.local");
      if (!addon || !AddonManager.updateEnabled) {
        return;
      }
      const mode = addon.applyBackgroundUpdates;
      const allowed = (mode == AddonManager.AUTOUPDATE_ENABLE ||
        (mode == AddonManager.AUTOUPDATE_DEFAULT && AddonManager.autoUpdateDefault));
      Services.prefs.setIntPref(AUTO_UPDATE_LAST_PREF, now);
      const result = await this.findUpdate();
      if (!result.available) {
        return;
      }
      if (!allowed) {
        // automatische Updates aus: nur Hinweis, installiert wird auf Wunsch
        UpdateNote.set(result.version, false);
        return;
      }
      // lädt und hält es bis zum nächsten Start zurück (background.js) – dann
      // kommt der Hinweis über updateReady
      log("auto update", extensionVersion, "→", result.version);
      await result.install();
    } catch (e) {
      log("auto update error", e);
    }
  }

  // Update auf Wunsch: dieselbe Prüfung wie Thunderbirds tägliche, nur sofort.
  // Ergebnis: { available, version, install(now) } | { error } | {} (aktuell)
  // install(): wie die automatischen Updates – background.js hält es bis zum
  // nächsten Start zurück. install(true) (Knopf im Info-Fenster): die
  // zurückgestellte Installation gleich fortsetzen; erfüllt sich, sobald sie
  // eingespielt ist (sonst wartete der Knopf ewig auf „Installing …“)
  async findUpdate() {
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const addon = await AddonManager.getAddonByID("mail-cards@sebastian.local");
    if (!addon) {
      return { error: true };
    }
    // schon geladene oder zurückgestellte Installation: Thunderbird meldet für
    // dieselbe Version „kein Update“ (sonst stand „up to date“, obwohl das
    // Update bereitlag und die Einstellungen es nannten)
    const states = [AddonManager.STATE_POSTPONED, AddonManager.STATE_DOWNLOADING, AddonManager.STATE_DOWNLOADED];
    const waiting = (await AddonManager.getAllInstalls()).find(i =>
      (i.existingAddon?.id == addon.id || i.addon?.id == addon.id) && states.includes(i.state));
    const net = await this.findNetworkUpdate(addon, AddonManager);
    if (net.available || !waiting) {
      return net; // eine noch neuere Version im Netz gilt
    }
    return {
      available: true,
      version: waiting.version,
      install: (now = false) => {
        if (!now) {
          return Promise.resolve(); // liegt schon bereit, wird beim nächsten Start eingespielt
        }
        return new Promise((resolve, reject) => {
          waiting.addListener({
            onInstallPostponed: () => waiting.continuePostponedInstall(),
            onInstallEnded: () => resolve(),
            onInstallFailed: () => reject(new Error("install failed")),
            onDownloadFailed: () => reject(new Error("download failed")),
            onInstallCancelled: () => reject(new Error("install cancelled")),
          });
          if (waiting.state == AddonManager.STATE_POSTPONED) {
            waiting.continuePostponedInstall();
          }
        });
      },
    };
  }

  // Suche im Netz (Thunderbirds Update-Prüfung)
  findNetworkUpdate(addon, AddonManager) {
    return new Promise(resolve => {
      let found = null;
      addon.findUpdates({
        onUpdateAvailable: (_addon, install) => {
          found = {
            available: true,
            version: install.version,
            install: (now = false) => {
              if (!now) {
                return install.install();
              }
              return new Promise((resolve, reject) => {
                install.addListener({
                  onInstallPostponed: () => install.continuePostponedInstall(),
                  onInstallEnded: () => resolve(),
                  onInstallFailed: () => reject(new Error("install failed")),
                  onDownloadFailed: () => reject(new Error("download failed")),
                  onInstallCancelled: () => reject(new Error("install cancelled")),
                });
                install.install().catch(() => {}); // gewollt: Fehler melden die Zuhörer oben
              });
            },
          };
        },
        onUpdateFinished: (_addon, error) => resolve(found || (error ? { error: true } : {})),
      }, AddonManager.UPDATE_WHEN_USER_REQUESTED);
    });
  }

  // Info-Fenster „Halo Spaces“ (Help-Menü): Version, Updates, Feedback, Spenden.
  // { welcome: true } öffnet stattdessen die Begrüßung (eigene Seite welcome.html)
  async openHaloWindow(w, { platformNote = false, welcome = false, themeSwitched = false } = {}) {
    if (welcome) {
      return this.openWelcomeWindow(w, { platformNote, themeSwitched });
    }
    const open = [...Services.wm.getEnumerator(null)].find(win => win.location?.href.startsWith(HALO_PAGE));
    if (open) {
      open.focus();
      return;
    }
    let version = extensionVersion;
    try {
      const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
      version = (await AddonManager.getAddonByID("mail-cards@sebastian.local"))?.version || version;
    } catch {} // gewollt: Version aus dem Manifest genügt
    const api = {
      german: Services.locale.appLocaleAsBCP47.startsWith("de"),
      version,
      checkUpdate: () => this.findUpdate(),
      mac: Services.appinfo.OS == "Darwin",
      platformNote,
      openSettings: () => openHaloSettings(w),
      sendFeedback: () => this.sendFeedback(),
      recommend: () => this.recommend(),
      // PayPal bzw. Buy Me a Coffee im Standardbrowser öffnen; erst das gilt
      // als erledigte Erinnerung (das Aufklappen allein nicht)
      donate: provider => Thanks.open(w, provider),
    };
    const hw = w.openDialog("resource://mailcards/about/halo.html", "halo-spaces",
      `chrome,dialog=yes,centerscreen,resizable=no,width=280,height=${395 + (platformNote ? 64 : 0)}`);
    this.closeWithMain(w, hw);
    this.whenLoaded(w, hw, HALO_PAGE, "version", () => this.wireHaloWindow(hw, api));
  }

  // schließt mit dem Hauptfenster – sonst lief Thunderbird unter Windows und
  // Linux nach dem Schließen des Hauptfensters weiter, solange das kleine
  // Fenster (oft dahinter) offen war
  closeWithMain(w, hw) {
    const main = w.document?.documentElement.getAttribute("windowtype") == "mail:3pane" ? w : Services.wm.getMostRecentWindow("mail:3pane");
    main?.addEventListener("unload", () => {
      if (!hw.closed) {
        hw.close();
      }
    }, { once: true });
  }

  // erst lädt das Fenster about:blank, dann unsere Seite – darauf warten
  whenLoaded(w, hw, url, marker, wire) {
    let tries = 0;
    const step = () => {
      if (hw.closed || tries++ > 100) {
        return;
      }
      const doc = hw.document;
      if (doc?.documentURI?.startsWith(url) && doc.readyState == "complete" && doc.getElementById(marker)) {
        wire();
      } else {
        w.setTimeout(step, 30);
      }
    };
    w.setTimeout(step, 30);
  }

  // Begrüßung nach der Erstinstallation (Variante D, Maintainer 22.12.2026):
  // ein Fenster 400 × 536 px mit vier Seiten. Am Mac zählt die Titelzeile mit
  // (ohne Titelleiste des Systems), unter Windows und Linux ist der Inhalt
  // 504 px hoch, die Titelleiste des Systems kommt dazu
  async openWelcomeWindow(w, { platformNote = false, themeSwitched = false } = {}) {
    const open = [...Services.wm.getEnumerator(null)].find(win => win.location?.href.startsWith(WELCOME_PAGE));
    if (open) {
      open.focus();
      return;
    }
    const mainWin = () => Services.wm.getMostRecentWindow("mail:3pane");
    const weatherResult = () => {
      const st = Weather.state(), ws = Weather.status();
      return { ok: ws.tone == "ok", status: st.status, text: ws.text };
    };
    const api = {
      version: extensionVersion,
      mac: Services.appinfo.OS == "Darwin",
      platformNote,
      themeSwitched,
      openSettings: () => openHaloSettings(w),
      // Wetter in der Today-Pane (dieselben Prefs wie die Einstellungsseite);
      // Ergebnis als Zeile: Ort/Temperatur oder Hinweis
      weather: () => ({ on: Services.prefs.getBoolPref(WEATHER_PREF, false), place: Services.prefs.getStringPref(WEATHER_PLACE_PREF, "") }),
      // (aus: zuerst ausschalten, dann den Ort leeren; ein leerer Ort bei noch
      // eingeschaltetem Wetter hieße „My Location“ und weckte die Ortung)
      setWeather: async (on, place = "") => {
        if (!on) {
          Services.prefs.setBoolPref(WEATHER_PREF, false);
          Services.prefs.setStringPref(WEATHER_PLACE_PREF, "");
          return { ok: true, text: "" };
        }
        Services.prefs.setStringPref(WEATHER_PLACE_PREF, place);
        Services.prefs.setBoolPref(WEATHER_PREF, true);
        await Weather.refresh(true);
        return weatherResult();
      },
      // Ortsvorschläge beim Tippen und gewählter Ort (mit Koordinaten)
      searchPlaces: text => Weather.search(w, text),
      choosePlace: async place => {
        await Weather.choose(place);
        // inzwischen „Not now“ oder ein anderer Ort: das Wetter nicht wieder einschalten
        if (Services.prefs.getStringPref(WEATHER_PLACE_PREF, "") == String(place.label).slice(0, 120)) {
          Services.prefs.setBoolPref(WEATHER_PREF, true);
          await Weather.refresh(true);
        }
        return weatherResult();
      },
      // fünfter Bereich (dieselben Prefs wie die Einstellungsseite); Add-ons
      // mit eigenem Bereich samt Symbol (Leistensymbol hell und dunkel)
      fifthMode: () => FifthSpace.mode(),
      fifthUrl: () => Services.prefs.getStringPref(FIFTH_URL_PREF, ""),
      fifthAddons: () => FifthSpace.addonSpaces(mainWin()).map(a => {
        const s = a.space.button?.querySelector("img")?.style;
        return { name: a.name, title: a.title,
                 icon: s?.getPropertyValue("--webextension-toolbar-image") || "",
                 iconDark: s?.getPropertyValue("--webextension-toolbar-image-dark") || "" };
      }),
      fifthAddonChoice: () => FifthSpace.addonChoice(mainWin())?.name || "",
      // Symbol eines Add-ons als data:-Adresse (die Seite hat keine Rechte, Bilder
      // anderer Erweiterungen zu laden); { icon, iconDark }, leer ohne Symbol
      fifthAddonIcon: async name => {
        const a = api.fifthAddons().find(x => x.name == name);
        const read = async css => {
          const url = /url\(["']?([^"')]+)["']?\)/.exec(css || "")?.[1];
          if (!url) {
            return "";
          }
          try {
            return await new Promise(resolve => {
              const channel = NetUtil.newChannel({ uri: url, loadUsingSystemPrincipal: true });
              NetUtil.asyncFetch(channel, (stream, status) => {
                try {
                  if (!Components.isSuccessCode(status)) {
                    resolve("");
                    return;
                  }
                  const bytes = NetUtil.readInputStreamToString(stream, stream.available());
                  resolve(`data:${channel.contentType || "image/png"};base64,${w.btoa(bytes)}`);
                } catch {
                  resolve("");
                }
              });
            });
          } catch {
            return ""; // gewollt: ohne lesbares Symbol das Ersatzsymbol
          }
        };
        return a ? { icon: await read(a.icon), iconDark: await read(a.iconDark) } : { icon: "", iconDark: "" };
      },
      setFifthSpace: (mode, extra = "") => {
        if (mode == "web") {
          const url = FifthSpace.normalizeURL(extra);
          if (!url) {
            return false;
          }
          Services.prefs.setStringPref(FIFTH_URL_PREF, url);
        } else if (mode == "addon") {
          Services.prefs.setStringPref(FIFTH_ADDON_PREF, extra);
        }
        if (mode == "chat") {
          Services.prefs.clearUserPref(FIFTH_PREF);
        } else {
          Services.prefs.setStringPref(FIFTH_PREF, mode);
        }
        return true;
      },
      // „Do you like colors?“ schaltet Color glow
      glow: () => Services.prefs.getBoolPref(GLOW_PREF, true),
      setGlow: on => Services.prefs.setBoolPref(GLOW_PREF, on),
      // Systemeinstellung der Ortung (macOS, Windows; Linux: kein einheitlicher Ort)
      locationSettingsURL: LOCATION_SETTINGS_URL,
      openURL: url => Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService)
        .loadURI(Services.io.newURI(url), Services.scriptSecurityManager.getSystemPrincipal()),
    };
    const hw = w.openDialog("resource://mailcards/about/welcome.html", "halo-welcome",
      `chrome,dialog=yes,centerscreen,resizable=no,width=400,height=${api.mac ? 536 : 504}`);
    this.closeWithMain(w, hw);
    this.whenLoaded(w, hw, WELCOME_PAGE, "primary", () => this.wireWelcomeWindow(hw, api));
  }

  // Begrüßung verbinden: Texte, vier Seiten mit je einer Auswahl, Blättern,
  // Tastatur. Jede Wahl wirkt sofort; „Skip“ schließt und lässt alles, wie es ist
  wireWelcomeWindow(hw, api) {
    const doc = hw.document;
    const root = doc.documentElement;
    const $ = id => doc.getElementById(id);
    const el = (tag, cls, text) => {
      const e = doc.createElement(tag);
      if (cls) {
        e.className = cls;
      }
      if (text != null) {
        e.textContent = text;
      }
      return e;
    };
    root.lang = uiLanguage();
    for (const [id, en] of Object.entries(WELCOME_TEXTS)) {
      const e = $(id);
      if (e) {
        e.dataset.l10nEn = en;
      }
    }
    for (const e of doc.querySelectorAll("[data-l10n-en]")) {
      e.textContent = tr(e.dataset.l10nEn);
    }
    $("city-input").placeholder = tr("e.g. Vienna");
    $("city-input").setAttribute("aria-label", tr("City …"));
    $("web-input").placeholder = tr("e.g. calendar.example.com");
    $("web-input").setAttribute("aria-label", tr("Website …"));
    $("addon-select").setAttribute("aria-label", tr("Add-on"));
    // Logo mit Versionsnummer laden (sonst zeigt Thunderbird nach einem Update
    // noch das zwischengespeicherte alte); es wechselt selbst hell/dunkel
    doc.querySelector(".logo").src = `icon.svg?v=${api.version}`;
    // Seite 1: grau unter dem Spruch, wenn nötig
    const lines = [];
    if (api.themeSwitched) {
      lines.push(tr("Light and dark now follow your system."));
    }
    if (api.platformNote) {
      lines.push(tr("halo.spaces is made for macOS. On Windows and Linux it is still being tested. If something looks odd, we'd love a quick note!"));
    }
    if (lines.length) {
      $("notes").replaceChildren(...lines.map(text => el("span", "", text)));
      $("notes").hidden = false;
    }

    // Größe: am Mac ohne Titelleiste des Systems 536 px mit Titelzeile (nur
    // zum Ziehen und für die Fensterknöpfe, der Pfeil steht überall im Fuß); greift
    // customtitlebar nicht (welcome-kopf.js), bleibt die Titelleiste und der
    // Inhalt wird 504 px hoch wie unter Windows und Linux. Größere
    // Oberflächenschrift: einmal beim Öffnen mit dem Faktor (welcome.css zoom)
    if (api.mac && root.getAttribute("customtitlebar") == "true" && hw.outerHeight - hw.innerHeight < 8) {
      root.setAttribute("mc-titlebar", "");
      const box = el("div", "mc-card-buttons");
      box.append(el("div", "mc-card-buttonbox"));
      try {
        hw.windowUtils.loadSheetUsingURIString(`resource://mailcards/window-buttons.css?v=${extensionVersion}`, hw.windowUtils.AGENT_SHEET);
      } catch (e) {
        log("welcome window buttons", e);
      }
      doc.querySelector(".titlebar").append(box);
    }
    // (nie größer als der Bildschirm: sonst schnitte er das Fenster ab)
    const high = root.hasAttribute("mc-titlebar") ? 536 : 504;
    const scale = Math.max(1, Math.min(fontScale(), (hw.screen.availWidth - 40) / 400, (hw.screen.availHeight - 60) / high));
    root.style.zoom = String(scale);
    const size = { w: Math.round(400 * scale), h: Math.round(high * scale) };
    if (hw.innerWidth != size.w || hw.innerHeight != size.h) {
      hw.resizeBy(size.w - hw.innerWidth, size.h - hw.innerHeight);
    }

    const pages = [...doc.querySelectorAll(".page")];
    const dots = [...doc.querySelectorAll(".dots i")];
    const primary = $("primary"), secondary = $("secondary");
    let page = 0;

    // Auswahl als radiogroup: eine Tab-Station je Gruppe, Pfeiltasten wählen,
    // Leertaste wählt, ganze Zeile klickbar
    const radios = (box, value, onPick) => {
      const rows = [...box.querySelectorAll(".row")];
      const enabled = () => rows.filter(r => r.getAttribute("aria-disabled") != "true");
      const g = {
        value,
        mark(v) {
          g.value = v;
          for (const r of rows) {
            const on = r.dataset.value == v;
            r.setAttribute("aria-checked", String(on));
          }
          const focusRow = rows.find(r => r.dataset.value == v && r.getAttribute("aria-disabled") != "true") || enabled()[0];
          for (const r of rows) {
            r.tabIndex = r == focusRow ? 0 : -1;
          }
        },
        pick(v) {
          const row = rows.find(r => r.dataset.value == v);
          if (!row || row.getAttribute("aria-disabled") == "true") {
            return;
          }
          g.mark(v);
          onPick(v);
        },
        focus() {
          rows.find(r => r.tabIndex == 0)?.focus();
        },
      };
      for (const r of rows) {
        r.addEventListener("click", e => {
          // Eingabefeld und Auswahlmenü in der Zeile wählen selbst
          if (e.target.closest("input, select")) {
            return;
          }
          g.pick(r.dataset.value);
        });
        r.addEventListener("keydown", e => {
          if (e.target != r) {
            return;
          }
          const list = enabled(), i = list.indexOf(r);
          let to = null;
          if (e.key == "ArrowDown" || e.key == "ArrowRight") {
            to = list[(i + 1) % list.length];
          } else if (e.key == "ArrowUp" || e.key == "ArrowLeft") {
            to = list[(i - 1 + list.length) % list.length];
          } else if (e.key == " ") {
            e.preventDefault();
            g.pick(r.dataset.value);
            return;
          }
          if (to) {
            e.preventDefault();
            g.pick(to.dataset.value);
            // „City …“/„Website …“ legen den Fokus ins Feld; sonst die Zeile
            if (!to.querySelector("input:not([hidden])") || doc.activeElement == r) {
              to.focus();
            }
          }
        });
      }
      g.mark(value);
      return g;
    };

    // ungültige Eingabe: der Hinweis ersetzt den Untertitel der Seite (gleiche
    // Größe, kein Sprung), bis weitergetippt wird
    const hint = (pageEl, text) => {
      const sub = pageEl.querySelector("[data-sub]");
      if (text && !sub.classList.contains("bad")) {
        sub.style.minHeight = `${sub.offsetHeight}px`;
      }
      sub.textContent = text || tr(sub.dataset.l10nEn);
      sub.classList.toggle("bad", !!text);
      if (!text) {
        sub.style.removeProperty("min-height");
      }
    };

    // Seite 2: Wetter. Vorauswahl „Not now“ (ohne Wahl keine Anfrage nach außen)
    const weatherPage = $("page-weather");
    const cityInput = $("city-input"), suggest = $("suggest"), status = $("weather-status");
    const settingsLink = $("location-settings");
    const start = api.weather();
    let weatherDone = start.on ? (start.place ? "city" : "here") : "off";
    let placeDone = start.on ? start.place : "";
    // nach einem Fehlschlag (Ort nicht gefunden, Ortung nicht möglich) gilt
    // auch gespeichert wieder die letzte gelungene Wahl
    const keepWeather = () => weatherDone == "off" ? api.setWeather(false) : api.setWeather(true, weatherDone == "city" ? placeDone : "");
    const showWeather = v => {
      weatherPage.dataset.weather = v == "off" ? "off" : "on";
    };
    const hideSuggest = () => {
      suggest.hidden = true;
      suggest.replaceChildren();
    };
    const weatherResult = r => {
      status.textContent = r.text || "";
      status.classList.toggle("bad", !r.ok);
      settingsLink.hidden = !(r.status == "denied" && api.locationSettingsURL);
      if (!r.ok && weather.value == "here") {
        weather.mark("city");
        cityInput.hidden = false;
      }
    };
    let locating = 0; // laufende „My Location“-Anfragen dieser Seite
    // Stadt übernehmen (Eingabe oder Vorschlag): jede neue Wahl zählt cityRun weiter, ein spätes Ergebnis gilt dann
    // nicht mehr (null); citySearching: laufende Anfragen
    let cityRun = 0, citySearching = 0;
    const requestCity = async request => {
      const mine = ++cityRun;
      status.classList.remove("bad");
      status.textContent = tr("Searching …");
      citySearching++;
      try {
        const r = await request();
        return mine == cityRun ? r : null;
      } finally {
        citySearching--;
      }
    };
    const weather = radios($("weather-group"), weatherDone, async v => {
      cityRun++;
      showWeather(v);
      hint(weatherPage, "");
      cityInput.hidden = v != "city";
      if (v != "city") {
        stopSuggest(); // auch wartenden Zeitgeber und laufende Suche verwerfen (sonst klappt die Liste unter „Not now“ auf)
      }
      settingsLink.hidden = true;
      if (v == "off") {
        weatherDone = "off";
        placeDone = "";
        status.textContent = "";
        await api.setWeather(false);
      } else if (v == "here") {
        status.classList.remove("bad");
        status.textContent = tr("Locating …");
        locating++;
        let r;
        try {
          r = await api.setWeather(true, "");
        } finally {
          locating--;
        }
        // inzwischen anders gewählt: diese Wahl gilt
        if (weather.value != "here") {
          return;
        }
        if (r.ok) {
          weatherDone = "here";
          placeDone = "";
        } else {
          keepWeather();
        }
        if (!hw.closed) {
          weatherResult(r);
        }
      } else {
        // „City …“ während „Locating …“: bis eine Stadt übernommen ist, gilt auch gespeichert wieder die letzte
        // gelungene Wahl (sonst bliebe „Wetter an mit Standort“ stehen, obwohl die Seite etwas anderes zeigt)
        if (locating) {
          keepWeather();
        }
        cityInput.value = placeDone;
        cityInput.focus();
      }
    });
    showWeather(weatherDone);
    cityInput.hidden = weatherDone != "city";
    cityInput.value = placeDone;
    // Ort übernehmen (Return im Feld, Continue): leer = vorige Wahl gilt
    // wieder; ungültig = Seite bleibt stehen. Ergebnis: weiter möglich?
    const applyCity = async () => {
      const text = cityInput.value.trim();
      stopSuggest();
      if (!text) {
        // eine noch laufende Ortssuche gilt nicht mehr, auch gespeichert
        if (citySearching) {
          cityRun++;
          status.textContent = "";
          keepWeather();
        }
        weather.mark(weatherDone);
        showWeather(weatherDone);
        cityInput.hidden = weatherDone != "city";
        cityInput.value = placeDone;
        return true;
      }
      if (!citySearching && weatherDone == "city" && text == placeDone) {
        return true;
      }
      const r = await requestCity(() => api.setWeather(true, text));
      // inzwischen anders gewählt: diese Wahl gilt („Continue“ geht mit ihr weiter)
      if (!r) {
        return !hw.closed && weather.value != "city";
      }
      if (!r.ok && weather.value == "city") {
        keepWeather();
      }
      // (inzwischen anders gewählt: diese Wahl gilt)
      if (hw.closed || weather.value != "city") {
        return false;
      }
      status.textContent = r.ok ? r.text || "" : "";
      if (!r.ok) {
        hint(weatherPage, r.text || tr("No place found"));
        return false;
      }
      weatherDone = "city";
      placeDone = text;
      return true;
    };
    // Vorschläge beim Tippen, als Liste über dem Inhalt unter der Zeile; ein
    // Klick übernimmt den Ort samt Koordinaten
    let timer = null, seq = 0;
    // Liste zu und keine mehr aufklappen (Ort übernommen, Seite verlassen):
    // wartender Zeitgeber und laufende Suche verfallen
    const stopSuggest = () => {
      hw.clearTimeout(timer);
      seq++;
      hideSuggest();
    };
    const placeSuggest = () => {
      const row = cityInput.closest(".row"), box = $("weather-group");
      suggest.style.top = `${box.offsetTop + row.offsetTop + row.offsetHeight + 2}px`;
    };
    cityInput.addEventListener("input", () => {
      hint(weatherPage, "");
      hw.clearTimeout(timer);
      const text = cityInput.value.trim();
      if (text.length < 2) {
        hideSuggest();
        return;
      }
      timer = hw.setTimeout(async () => {
        const mine = ++seq;
        const hits = await api.searchPlaces(text);
        if (mine != seq || hw.closed) {
          return;
        }
        suggest.replaceChildren(...hits.slice(0, 5).map(p => {
          const b = el("button", "suggestion", p.label);
          b.type = "button";
          b.setAttribute("role", "option");
          b.addEventListener("click", async () => {
            if (weather.value != "city") {
              stopSuggest();
              return;
            }
            cityInput.value = p.label;
            hideSuggest();
            const r = await requestCity(() => api.choosePlace(p));
            if (!r || hw.closed) {
              return;
            }
            weatherDone = "city";
            placeDone = p.label;
            weatherResult(r);
          });
          b.addEventListener("keydown", e => {
            const all = [...suggest.children], i = all.indexOf(b);
            if (e.key == "ArrowDown" || e.key == "ArrowUp") {
              e.preventDefault();
              const to = all[i + (e.key == "ArrowDown" ? 1 : -1)];
              (to || cityInput).focus();
            }
          });
          return b;
        }));
        placeSuggest();
        suggest.hidden = !hits.length;
      }, 250);
    });
    cityInput.addEventListener("keydown", async e => {
      if (e.key == "Enter") {
        e.preventDefault();
        e.stopPropagation();
        await applyCity();
      } else if (e.key == "ArrowDown" && !suggest.hidden) {
        e.preventDefault();
        suggest.firstElementChild?.focus();
      }
    });
    settingsLink.addEventListener("click", () => api.openURL(api.locationSettingsURL));

    // Seite 3: fünfter Bereich. Vorauswahl aus dem gespeicherten Wert
    const fifthPage = $("page-fifth");
    const webInput = $("web-input");
    const addonRow = fifthPage.querySelector('.row[data-value="addon"]');
    const addonName = $("addon-name"), addonPick = $("addon-pick"), addonLabel = $("addon-label"), addonSelect = $("addon-select");
    let addons = api.fifthAddons();
    let shownAddon = api.fifthAddonChoice() || addons[0]?.name || "";
    let fifthDone = api.fifthMode();
    if (fifthDone == "addon" && !addons.length) {
      fifthDone = "none";
    }
    // Bild auf Seite 3: am fünften Platz das Symbol der Auswahl, bei einem
    // Add-on dessen Symbol (einfarbig wie in der Seitenleiste), ohne Symbol
    // das Ersatzsymbol (welcome-bilder.js, welcome.css)
    let iconFor = null;
    const addonIcon = async name => {
      if (iconFor == name) {
        return;
      }
      iconFor = name;
      const { icon, iconDark } = name ? await api.fifthAddonIcon(name) : { icon: "", iconDark: "" };
      if (hw.closed || iconFor != name) {
        return;
      }
      for (const [prop, url] of [["--mt-addon-icon", icon], ["--mt-addon-icon-dunkel", iconDark]]) {
        if (url) {
          fifthPage.style.setProperty(prop, `url("${url}")`);
        } else {
          fifthPage.style.removeProperty(prop);
        }
      }
      fifthPage.dataset.addonIcon = icon ? "1" : "0";
    };
    const showFifth = v => {
      fifthPage.dataset.fifth = v;
      fifthPage.dataset.addon = v == "addon" ? shownAddon : "";
      addonIcon(shownAddon);
    };
    const fifth = radios($("fifth-group"), fifthDone, v => {
      showFifth(v);
      hint(fifthPage, "");
      webInput.hidden = v != "web";
      if (v == "web") {
        webInput.value = fifthDone == "web" ? api.fifthUrl() : webInput.value;
        webInput.focus();
        return;
      }
      fifthDone = v;
      api.setFifthSpace(v, v == "addon" ? shownAddon : "");
    });
    // Zeile Add-on: keines (grau, „None available“), eines (Name grau, Klick
    // wählt), mehrere (Name mit Pfeilpaar, echtes Auswahlmenü darüber). Beim
    // Betreten der Seite neu gelesen: Add-ons melden ihren Bereich evtl. spät
    const fillAddons = () => {
      addons = api.fifthAddons();
      if (!addons.some(a => a.name == shownAddon)) {
        shownAddon = api.fifthAddonChoice() || addons[0]?.name || "";
      }
      const shown = addons.find(a => a.name == shownAddon);
      addonRow.setAttribute("aria-disabled", String(!addons.length));
      addonName.textContent = !addons.length ? tr("None available") : addons.length == 1 ? addons[0].title : "";
      addonPick.hidden = addons.length < 2;
      addonSelect.replaceChildren(...addons.map(a => {
        const o = el("option", "", a.title);
        o.value = a.name;
        o.selected = a.name == shownAddon;
        return o;
      }));
      addonSelect.tabIndex = addons.length > 1 ? 0 : -1;
      addonLabel.textContent = shown?.title || "";
      if (!addons.length && fifth.value == "addon") {
        fifth.pick("none");
      }
      fifth.mark(fifth.value);
      showFifth(fifth.value);
    };
    addonSelect.addEventListener("change", () => {
      shownAddon = addonSelect.value;
      addonLabel.textContent = addons.find(a => a.name == shownAddon)?.title || "";
      fifth.pick("addon");
    });
    // Return, Leertaste und Pfeile bleiben beim Menü; Escape schließt wie sonst
    addonSelect.addEventListener("keydown", e => e.key != "Escape" && e.stopPropagation());
    fillAddons();
    webInput.hidden = fifthDone != "web";
    webInput.value = fifthDone == "web" ? api.fifthUrl() : "";
    showFifth(fifthDone);
    // Webseite übernehmen (Return im Feld, Continue): leer = vorige Wahl gilt
    // wieder; ungültig = Seite bleibt stehen
    const applyWeb = () => {
      const text = webInput.value.trim();
      if (!text) {
        fifth.mark(fifthDone);
        showFifth(fifthDone);
        webInput.hidden = fifthDone != "web";
        webInput.value = fifthDone == "web" ? api.fifthUrl() : "";
        return true;
      }
      if (!api.setFifthSpace("web", text)) {
        hint(fifthPage, tr("Not a valid web address"));
        return false;
      }
      fifthDone = "web";
      return true;
    };
    webInput.addEventListener("input", () => hint(fifthPage, ""));
    webInput.addEventListener("keydown", e => {
      if (e.key == "Enter") {
        e.preventDefault();
        e.stopPropagation();
        applyWeb();
      }
    });

    // Seite 4: Farben. Vorauswahl = heutiger Wert von Color glow
    const glowPage = $("page-glow");
    const glow = radios($("glow-group"), api.glow() ? "yes" : "no", v => {
      glowPage.dataset.glow = v;
      api.setGlow(v == "yes");
    });
    glowPage.dataset.glow = glow.value;

    // Bilder auf Seite 2 bis 4 gleich hoch: 112 px, so weit nötig bis 72 px
    // kleiner (längere Übersetzungen dürfen umbrechen, nichts wird abgeschnitten)
    const fitPictures = () => {
      root.style.setProperty("--mt-picture-h", "112px");
      let over = 0;
      for (const p of pages.slice(1)) {
        const last = p.id == "page-weather" ? status : p.id == "page-glow" ? $("open-settings") : p.querySelector(".group");
        const bottom = last.offsetTop + last.offsetHeight;
        over = Math.max(over, bottom - p.clientHeight);
      }
      root.style.setProperty("--mt-picture-h", `${Math.max(72, Math.min(112, 112 - Math.ceil(over)))}px`);
    };
    fitPictures();
    doc.fonts?.ready.then(() => !hw.closed && fitPictures());

    // Klicksperre 0,5 s nur für die Maus (Doppelklick): „Skip“ nach dem
    // Wechsel von Seite 2 auf 1, „Done“ nach dem Wechsel auf Seite 4 – sonst
    // schlösse der zweite Klick das Fenster. Tastatur (detail 0) nie gesperrt
    const lock = { el: null, until: 0 };
    const locked = (e, el) => e.detail > 0 && lock.el == el && Date.now() < lock.until;

    // Blättern: Inhalt gleitet 28 px und blendet über (welcome.css), Punkte,
    // Hauptknopf und der graue Text darunter bleiben stehen; unsichtbare
    // Seiten sind inert
    const show = (n, focus = true) => {
      const from = page;
      page = n;
      if ((from == 1 && n == 0) || (from == 2 && n == 3)) {
        lock.el = n == 0 ? secondary : primary;
        lock.until = Date.now() + 500;
      }
      pages.forEach((p, i) => {
        p.classList.toggle("current", i == n);
        p.classList.toggle("before", i < n);
        p.inert = i != n;
      });
      dots.forEach((d, i) => d.classList.toggle("on", i == n));
      primary.textContent = tr(n == 3 ? "Done" : "Continue");
      // grau unter dem Hauptknopf: Seite 1 „Skip“, Seite 2 bis 4 „Back“
      secondary.textContent = tr(n == 0 ? "Skip" : "Back");
      root.dataset.page = String(n);
      if (from == 1 && n != 1) {
        stopSuggest();
      }
      if (n == 2) {
        fillAddons();
      }
      if (focus) {
        if (n == 0) {
          primary.focus();
        } else {
          [weather, fifth, glow][n - 1].focus();
        }
      }
    };
    let busy = false;
    const next = async () => {
      if (busy) {
        return;
      }
      busy = true;
      try {
        if (page == 1 && weather.value == "city" && !(await applyCity())) {
          return;
        }
        if (page == 2 && fifth.value == "web" && !applyWeb()) {
          return;
        }
        if (page == 3) {
          hw.close();
          return;
        }
        show(page + 1);
      } finally {
        busy = false;
      }
    };
    primary.addEventListener("click", e => !locked(e, primary) && next());
    secondary.addEventListener("click", e => {
      if (locked(e, secondary)) {
        return;
      }
      if (page == 0) {
        // Skip: schließt, alle Vorgaben (und getroffene Wahlen) bleiben
        hw.close();
      } else {
        show(page - 1);
      }
    });
    // Seite 4: „Open Settings“ mittig unter der Auswahl
    $("open-settings").addEventListener("click", () => {
      api.openSettings();
      hw.close();
    });
    // Tastatur: Escape schließt (zuerst die Ortsvorschläge), Return = Continue
    // (im Eingabefeld übernimmt Return zuerst die Eingabe, Knöpfe tun ihr Eigenes)
    hw.addEventListener("keydown", e => {
      if (e.defaultPrevented) {
        return;
      }
      if (e.key == "Escape") {
        e.preventDefault();
        if (!suggest.hidden) {
          hideSuggest();
          cityInput.focus();
        } else {
          hw.close();
        }
      } else if (e.key == "Enter" && !e.target.closest?.("button, select, input")) {
        e.preventDefault();
        next();
      }
    });
    show(0);
  }

  // Fenster einer geöffneten Mail wie im Vorbild: immer Antworten, Allen
  // antworten, Weiterleiten – Thunderbird zeigt bei nur einem Empfänger allein
  // „Antworten“. Nachrichtengruppen (Followup) und Feeds bleiben, wie sie sind.
  // (Bleibt nach dem Abschalten bis zum Schließen des Fensters; ruft nur
  // Thunderbirds eigene Fassung und schaltet sichtbare Knöpfe um)
  alwaysReplyAll(win) {
    const orig = win.UpdateReplyButtons;
    if (typeof orig != "function" || orig.__mcReplyAll) {
      return;
    }
    const wrapped = function (...args) {
      const result = orig.apply(this, args);
      const d = win.document;
      const reply = d.getElementById("hdrReplyButton"), all = d.getElementById("hdrReplyAllButton");
      const sender = d.getElementById("hdrReplyToSenderButton");
      if (reply && all && sender && !reply.hidden && win.gMessage) {
        reply.hidden = true;
        all.hidden = false;
        sender.hidden = false;
      }
      return result;
    };
    wrapped.__mcReplyAll = true;
    win.UpdateReplyButtons = wrapped;
  }

  // Texte setzen und Knöpfe verbinden (aus der Erweiterung heraus)
  wireHaloWindow(hw, api) {
    const doc = hw.document;
    const $ = id => doc.getElementById(id);
    doc.documentElement.lang = uiLanguage();
    for (const el of doc.querySelectorAll("[data-l10n-en]")) {
      el.textContent = tr(el.dataset.l10nEn);
    }
    $("version").textContent = tr("Version {v}", { v: api.version });
    // Windows/Linux ohne Begrüßung: Hinweis zur Plattform (sonst steht er in der Begrüßung)
    const note = $("platform-note");
    const lines = [];
    if (api.platformNote) {
      lines.push(tr("halo.spaces is made for macOS. On Windows and Linux it is still being tested. If something looks odd, we'd love a quick note!"));
    }
    if (note && lines.length) {
      note.replaceChildren(...lines.map(text => {
        const p = doc.createElement("span");
        p.className = "line";
        p.textContent = text;
        return p;
      }));
      note.hidden = false;
    }
    const button = $("update");
    const label = button.querySelector(".label");
    const status = $("update-status");
    // Knopf 196 px (UOfiM): kurzer Text im Knopf, der volle als Tooltip und für die Sprachausgabe
    const show = (short, full = "") => {
      label.textContent = short;
      if (full && full != short) {
        button.title = full;
        button.setAttribute("aria-label", full);
      } else {
        button.removeAttribute("title");
        button.removeAttribute("aria-label");
      }
    };
    const rest = () => {
      status.textContent = "";
      show(tr("Check for Updates|button"), tr("Check for Updates"));
    };
    // „No connection“ und „Installation failed“ stehen 3 s, dann wieder der normale Text
    let back = null;
    const brief = (short, full) => {
      show(short, full);
      hw.clearTimeout(back);
      back = hw.setTimeout(() => !hw.closed && rest(), 3000);
    };
    rest();
    let install = null;
    button.addEventListener("click", async () => {
      hw.clearTimeout(back);
      if (install) {
        button.disabled = true;
        show(tr("Installing …"));
        try {
          await install(true);
          show(tr("Installed ✓"), tr("Installed. Active in a moment."));
          // die alte Version wird gleich entladen – ihr Fenster mit ihr
          hw.setTimeout(() => hw.close(), 1500);
        } catch {
          brief(tr("Installation failed|short"), tr("Installation failed"));
          button.disabled = false;
        }
        button.classList.remove("available");
        install = null;
        return;
      }
      button.disabled = true;
      status.textContent = "";
      show(tr("Checking …"), tr("Checking for updates …"));
      const result = await api.checkUpdate();
      button.disabled = false;
      if (result.available) {
        install = result.install;
        button.classList.add("available");
        show(tr("Install version {v}", { v: result.version }));
      } else if (result.error) {
        brief(tr("No connection"), tr("No connection. Try again."));
      } else {
        show(tr("Up to date"), tr("halo.spaces is up to date"));
        status.textContent = "✓";
      }
    });
    const feedback = event => {
      event.preventDefault();
      api.sendFeedback();
      hw.close();
    };
    $("settings")?.addEventListener("click", () => {
      api.openSettings();
      hw.close();
    });
    $("feedback").addEventListener("click", feedback);
    // Erinnerung fällig: Dampf über der Tasse läuft von selbst, bis geklickt
    // (auch wenn sie währenddessen anderswo erledigt wird)
    const donate = $("donate");
    const ring = () => !hw.closed && donate.classList.toggle("due", Thanks.due());
    ring();
    Thanks.listeners.add(ring);
    hw.addEventListener("unload", () => Thanks.listeners.delete(ring), { once: true });
    // Klick auf „Say Thanks“ lässt den Knopf zur Fläche mit PayPal und Buy Me
    // a Coffee wachsen bzw. wieder schrumpfen (auch Escape); ein Anbieter öffnet seine
    // Seite und klappt zu. Das Fenster wächst und schrumpft Bild für Bild mit
    // (wie die Fragen der Begrüßung). Ist die Erinnerung fällig, öffnet das
    // Fenster gleich mit offener Fläche
    const fold = $("thanks-fold");
    const say = $("thanks-say");
    // ein Absatz, bricht im 172 px schmalen Feld von selbst um (UOfiM)
    say.textContent = tr("halo.spaces will always be free. If you like it, I’d appreciate a small contribution.");
    const mainEl = doc.querySelector("main");
    let follow = null;
    const setFold = show => {
      if (fold.classList.contains("open") == show) {
        return;
      }
      // Ausgangslage merken: das Fenster ändert sich genau um das, was main wächst
      const base = { inner: hw.innerHeight, main: mainEl.getBoundingClientRect().height };
      fold.classList.toggle("open", show);
      fold.inert = !show;
      donate.setAttribute("aria-expanded", String(show));
      const end = Date.now() + 420;
      const id = follow = {};
      const step = () => {
        if (hw.closed || follow != id) {
          return;
        }
        const want = Math.round(base.inner + mainEl.getBoundingClientRect().height - base.main);
        if (Math.abs(want - hw.innerHeight) >= 1) {
          hw.resizeBy(0, want - hw.innerHeight);
        }
        if (Date.now() < end) {
          hw.requestAnimationFrame(step);
        }
      };
      hw.requestAnimationFrame(step);
    };
    donate.setAttribute("aria-expanded", "false");
    donate.setAttribute("aria-controls", "thanks-fold");
    donate.addEventListener("click", () => setFold(!fold.classList.contains("open")));
    hw.addEventListener("keydown", event => {
      if (event.key == "Escape" && fold.classList.contains("open")) {
        event.preventDefault();
        setFold(false);
        donate.focus();
      }
    });
    for (const pay of fold.querySelectorAll(".pay-btn")) {
      pay.addEventListener("click", () => {
        api.donate(pay.dataset.provider);
        setFold(false);
      });
    }
    // fällig: gleich offen (ohne Gleiten); die Höhe folgt unten mit dem Inhalt
    const openAtStart = Thanks.due();
    if (openAtStart) {
      fold.classList.add("instant", "open");
      fold.inert = false;
      donate.setAttribute("aria-expanded", "true");
      void fold.offsetHeight;
      fold.classList.remove("instant");
    }
    // Weiterempfehlen: neue Mail mit Text und Link (api.recommend); geht das
    // nicht, kurzer Text mit Link in die Zwischenablage, 2,5 s Bestätigung im
    // Knopf (grün), danach wieder „Recommend“
    const recommend = $("recommend");
    const recLabel = recommend?.querySelector(".label");
    let recTimer = null;
    recommend?.addEventListener("click", () => {
      try {
        api.recommend();
        hw.close();
        return;
      } catch (e) {
        log("recommend mail failed", String(e));
      }
      let ok = false;
      try {
        if (!extensionHomepage) {
          throw new Error("no homepage");
        }
        Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper)
          .copyString(`${tr("halo.spaces gives Thunderbird a calm, modern look on macOS. Free. Screenshots and download:")} ${extensionHomepage}`);
        ok = true;
      } catch (e) {
        log("recommend copy failed", String(e));
      }
      recLabel.textContent = ok ? tr("Link copied ✓") : tr("Copying not possible");
      recommend.title = ok ? tr("Text with link copied ✓") : "";
      recommend.classList.toggle("copied", ok);
      recommend.classList.toggle("failed", !ok);
      hw.clearTimeout(recTimer);
      recTimer = hw.setTimeout(() => {
        recLabel.textContent = tr("Recommend");
        recommend.removeAttribute("title");
        recommend.classList.remove("copied", "failed");
      }, 2500);
    });
    // Logo mit Versionsnummer laden (sonst zeigt Thunderbird nach einem
    // Update noch das zwischengespeicherte alte)
    const icon = doc.querySelector(".icon");
    if (icon) {
      icon.src = `icon.svg?v=${api.version}`;
    }
    // Windows/Linux: die feste Höhe passt zu den Schriftmaßen von macOS –
    // mit anderen Systemschriften wäre das Fenster sonst scrollbar
    if (!api.mac || openAtStart) {
      const need = doc.documentElement.scrollHeight;
      const extra = need - hw.innerHeight;
      // Windows mit 125/150 % Zoom: das Fenster landet auf ganzen Gerätepixeln
      // und kann um Bruchteile zu niedrig sein – dann wäre es scrollbar.
      // Erst nach der eigentlichen Größenänderung prüfen, sonst überschreibt
      // das Nachbessern sie mit der alten Höhe
      const settle = () => {
        const short = doc.documentElement.scrollHeight - hw.innerHeight;
        if (short > 0 && short <= 3) {
          hw.resizeBy(0, short);
        }
      };
      if (extra > 0) {
        hw.addEventListener("resize", () => hw.setTimeout(settle, 0), { once: true });
        hw.resizeBy(0, extra);
      } else {
        settle();
      }
    }
  }
}
