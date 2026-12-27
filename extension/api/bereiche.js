/* halo.spaces – Bereiche und Hinweise (Teil der Experiment-API mailCards).
 *
 * Lädt implementation.js direkt nach mail.js in dieselbe Umgebung (gemeinsamer
 * globaler Bereich der Experiment-API): Thanks („Danke sagen“), Weather
 * (Wetter in der Today-Pane, Karten-Links), SpacesOrder (Reihenfolge der
 * Bereiche), FifthSpace (fünfter Bereich) und UpdateNote (Hinweis auf ein
 * Update) samt ihren Konstanten stehen danach dort direkt zur Verfügung. Zur
 * Ladezeit nur Namen nutzen, die vorher schon da sind; Namen aus
 * implementation.js (tr, log, extensionVersion …) erst zur Laufzeit.
 * Reihe „Code: implementation.js in Module zerlegen“ 3/8.
 */

"use strict";

// „Danke sagen“ mit leiser Erinnerung (Vorbild: derStandard Comment Ranker):
// kein Fenster, keine Mitteilung, kein Server – nur lokale Prefs. Gezählt werden
// Nutzungstage (Tage, an denen Thunderbird mit halo.spaces lief), nicht
// Kalendertage: Wer Thunderbird eine Woche nicht öffnet, wird nicht früher
// erinnert. Ist eine Erinnerung fällig, öffnet das Info-Fenster mit
// aufgeklapptem Danke-Feld, und „Danke sagen“ trägt dort und in den
// Einstellungen einen Ring (das Help-Menü zeigt nichts). Ein Klick auf „Danke
// sagen“ und dann auf PayPal oder Buy Me a Coffee gilt als erledigt (höchstens einmal am Tag), ebenso eine Erinnerung,
// die THANKS_SHOW_DAYS Nutzungstage unbeachtet blieb – sie leuchtet also nie
// dauerhaft. Ob jemand wirklich spendet, wissen wir nicht (gewollt).
const THANKS_BRANCH = "extensions.mailcards.thanks.";
const THANKS_DAYS_PREF = THANKS_BRANCH + "usageDays";
const THANKS_LAST_DAY_PREF = THANKS_BRANCH + "lastDay";
const THANKS_COUNT_PREF = THANKS_BRANCH + "count";
const THANKS_ACK_DAY_PREF = THANKS_BRANCH + "ackDay";
// Tag des letzten Update-Hinweises: eine Bitte zur Zeit – an diesem Tag (und
// solange das Update bereitliegt) keine Danke-Erinnerung
const THANKS_UPDATE_DAY_PREF = THANKS_BRANCH + "updateDay";
const THANKS_SHOW_DAYS = 7;
const Thanks = {
  listeners: new Set(),
  // Nutzungstag der Erinnerung nach n erledigten: erste am 14. Tag (zwei
  // Wochen im Alltag, man kennt halo.spaces dann), danach Abstände von 21
  // Tagen, die jeweils um die Hälfte wachsen, höchstens ein Jahr:
  // 14, 35, 67, 114, 185, 291, 451, 690, 1049, 1414, … – nach dem ersten Jahr
  // also etwa zweimal im Jahr, später einmal
  dueDay(n) {
    let day = 14, gap = 21;
    for (let i = 0; i < n; i++) {
      day += gap;
      gap = Math.min(gap * 1.5, 365);
    }
    return Math.ceil(day);
  },
  today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  },
  days() {
    return Services.prefs.getIntPref(THANKS_DAYS_PREF, 0);
  },
  count() {
    return Services.prefs.getIntPref(THANKS_COUNT_PREF, 0);
  },
  due() {
    if (UpdateNote.pending || Services.prefs.getStringPref(THANKS_UPDATE_DAY_PREF, "") == this.today()) {
      return false;
    }
    const days = this.days(), from = this.dueDay(this.count());
    return days >= from && days < from + THANKS_SHOW_DAYS;
  },
  // beim Start und stündlich: heutigen Tag zählen (Thunderbird läuft oft
  // tagelang durch), unbeachtete Erinnerungen nach THANKS_SHOW_DAYS beenden
  countDay() {
    const today = this.today();
    if (Services.prefs.getStringPref(THANKS_LAST_DAY_PREF, "") == today) {
      return;
    }
    const days = this.days() + 1;
    let n = this.count();
    while (days >= this.dueDay(n) + THANKS_SHOW_DAYS) {
      n++;
    }
    Services.prefs.setStringPref(THANKS_LAST_DAY_PREF, today);
    if (n != this.count()) {
      Services.prefs.setIntPref(THANKS_COUNT_PREF, n);
    }
    Services.prefs.setIntPref(THANKS_DAYS_PREF, days);
    log("thanks: Nutzungstag", days, "fällig ab", this.dueDay(n), this.due() ? "→ Erinnerung" : "");
  },
  // Klick auf „Danke sagen“: nächste Erinnerung erst am nächsten berechneten Tag
  ack() {
    const today = this.today();
    if (Services.prefs.getStringPref(THANKS_ACK_DAY_PREF, "") == today) {
      return;
    }
    Services.prefs.setStringPref(THANKS_ACK_DAY_PREF, today);
    Services.prefs.setIntPref(THANKS_COUNT_PREF, this.count() + 1);
  },
  // Spendenseite im Standardbrowser öffnen: „paypal“ oder sonst Buy Me a
  // Coffee (loadURI braucht seit Thunderbird 140 einen Principal und tat ohne
  // ihn nichts)
  open(w, provider = "bmc") {
    this.ack();
    const url = provider == "paypal" ? PAYPAL_URL : DONATE_URL;
    const main = Services.wm.getMostRecentWindow("mail:3pane") || w;
    if (typeof main?.openLinkExternally == "function") {
      main.openLinkExternally(url);
    } else {
      Cc["@mozilla.org/uriloader/external-protocol-service;1"]
        .getService(Ci.nsIExternalProtocolService)
        .loadURI(Services.io.newURI(url), Services.scriptSecurityManager.getSystemPrincipal());
    }
  },
};

// ---------- Wetter in der Today-Pane (Option, Standard aus) ----------
// Das Symbol neben dem Titel zeigt das aktuelle Wetter statt der festen Sonne.
// Quelle: Open-Meteo (ohne Schlüssel, CC BY 4.0), höchstens alle 30 Minuten,
// der letzte Wert bleibt gespeichert; ohne Netz bleibt die Sonne. Ort: eine
// Stadt (einmal über die Geocoding-API von Open-Meteo in Koordinaten
// übersetzt) oder – ohne Stadt – der aktuelle Standort des Systems (macOS
// fragt einmal nach den Ortungsdiensten). Koordinaten auf 2 Nachkommastellen
// (etwa 1 km) gerundet, bevor sie das Gerät verlassen.
const WEATHER_PREF = "extensions.mailcards.weather";
const WEATHER_PLACE_PREF = "extensions.mailcards.weatherPlace";
const WEATHER_STATE_PREF = "extensions.mailcards.weatherState"; // JSON: Ort, Koordinaten, letzter Wert, Status
const WEATHER_EVERY = 30 * 60 * 1000;
// Systemeinstellung der Ortung (macOS, Windows; Linux: kein einheitlicher Ort)
const LOCATION_SETTINGS_URL = Services.appinfo.OS == "Darwin" ? "x-apple.systempreferences:com.apple.preference.security?Privacy_LocationServices"
  : Services.appinfo.OS == "WINNT" ? "ms-settings:privacy-location" : null;
function openLocationSettings() {
  if (LOCATION_SETTINGS_URL) {
    Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService)
      .loadURI(Services.io.newURI(LOCATION_SETTINGS_URL), Services.scriptSecurityManager.getSystemPrincipal());
  }
}
// Ort eines Termins in einer Karten-App bzw. -Webseite (wie Apple Kalender →
// Karten). Auswahl je System (designer 1.12.2026 auf Wunsch des Maintainers,
// Board GwfbQ): macOS Karten-App (Standard, maps:), Google Maps, OpenStreetMap;
// Windows und Linux Google Maps (Standard), OpenStreetMap – bingmaps:/geo:
// öffneten dort oft nichts (die Karten-App von Windows ist eingestellt).
// Webdienste öffnen im Standardbrowser; die Adresse geht erst nach dem Klick
// an den gewählten Dienst, die Erweiterung selbst stellt keine Verbindung her.
const MAPS_PREF = "extensions.mailcards.maps";
// Name des Dienstes (Auswahl und Tooltip); „Maps“ ist die Karten-App von macOS
const MAPS_NAMES = { apple: "Maps", google: "Google Maps", osm: "OpenStreetMap" };
function mapsServices(os) {
  return os == "Darwin" ? ["apple", "google", "osm"] : ["google", "osm"];
}
// gewählter Dienst; Unbekanntes (oder „apple“ außerhalb von macOS) → Standard des Systems
function mapsService(os, pref = Services.prefs.getCharPref(MAPS_PREF, "")) {
  const list = mapsServices(os);
  return list.includes(pref) ? pref : list[0];
}
function mapsUrl(address, os, service = mapsService(os)) {
  const q = encodeURIComponent(String(address ?? "").replace(/\s+/g, " ").trim());
  if (!q) {
    return null;
  }
  service = mapsServices(os).includes(service) ? service : mapsServices(os)[0];
  if (service == "apple") {
    return `maps://?q=${q}`;
  }
  if (service == "osm") {
    return `https://www.openstreetmap.org/search?query=${q}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}
// Webseiten öffnet immer der Browser; für maps: muss die App da sein
function mapsAppExists(url) {
  if (/^https:/.test(url)) {
    return true;
  }
  try {
    return Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService)
      .externalProtocolHandlerExists(url.slice(0, url.indexOf(":")));
  } catch {
    return false;
  }
}
// Karten-App direkt mit der Standard-App des Systems wie Apple Kalender – ohne
// Thunderbirds Rückfrage „Open in …“ (über loadURI fragt Thunderbird bei maps:
// jedes Mal, solange „immer fragen“ gilt). Thunderbirds gespeicherte Wahl für
// das Schema bleibt unverändert (nur diese Kopie der Angaben, kein store()).
// Webdienste im Standardbrowser wie jeder Link (nie in einem Thunderbird-Fenster).
// svc, uri: Protokolldienst und Adresse (Logik-Tests setzen eigene)
function openMaps(url, svc = null, uri = null) {
  if (/^https:/.test(url)) {
    const main = svc ? null : Services.wm.getMostRecentWindow("mail:3pane");
    if (typeof main?.openLinkExternally == "function") {
      main.openLinkExternally(url);
      return;
    }
    svc ??= Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService);
    svc.loadURI(uri ?? Services.io.newURI(url), Services.scriptSecurityManager.getSystemPrincipal());
    return;
  }
  svc ??= Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService);
  uri ??= Services.io.newURI(url);
  const handler = svc.getProtocolHandlerInfo(url.slice(0, url.indexOf(":")));
  handler.preferredAction = Ci.nsIHandlerInfo.useSystemDefault;
  handler.alwaysAskBeforeHandling = false;
  handler.launchWithURI(uri, null);
}
// Wetter in Worten (Tooltip des Wettersymbols)
const WEATHER_WORDS = {
  "clear-day": "Sunny", "clear-night": "Clear", "partly-day": "Partly Cloudy", "partly-night": "Partly Cloudy",
  cloudy: "Cloudy", fog: "Fog", rain: "Rain", snow: "Snow", thunder: "Thunderstorm",
};

const Weather = {
  titles: new Set(),
  timer: null,
  observer: null,
  state() {
    try {
      return JSON.parse(Services.prefs.getStringPref(WEATHER_STATE_PREF, "{}")) || {};
    } catch {
      return {};
    }
  },
  save(state) {
    Services.prefs.setStringPref(WEATHER_STATE_PREF, JSON.stringify(state));
  },
  enabled() {
    return Services.prefs.getBoolPref(WEATHER_PREF, false);
  },
  // Einheit der Temperatur nach der Region des Systems, keine eigene Option:
  // Fahrenheit in den Regionen, für die Unicode (CLDR, Wetter) sie vorsieht,
  // sonst Celsius; eine ausdrückliche Wahl im Gebietsschema (-u-mu-…) geht vor,
  // danach der Ort selbst (Zeitzone aus der Wetterantwort, auch bei „Meinen
  // Standort“), erst zuletzt die Region des Systems (en-US-Oberfläche in Österreich)
  FAHRENHEIT_ZONES: /^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|Menominee|Puerto_Rico|St_Thomas|Nassau|Belize|Cayman|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+)|Pacific\/(Honolulu|Guam|Saipan|Pago_Pago|Palau|Wake|Midway)|US\/.+)$/,
  tempUnit(locale = regionLocale(), zone = "") {
    const tag = String(locale || "");
    const mu = /-u(?:-[a-z0-9]{2,8})*?-mu-(celsius|fahrenhe)\b/i.exec(tag);
    if (mu) {
      return mu[1].toLowerCase() == "celsius" ? "C" : "F";
    }
    if (/^[A-Za-z_]+\/[A-Za-z_\/+-]+$/.test(String(zone || ""))) {
      return this.FAHRENHEIT_ZONES.test(zone) ? "F" : "C";
    }
    let region = "";
    try {
      region = new Intl.Locale(tag).maximize().region || "";
    } catch {
      // ungültiges Gebietsschema: Celsius
    }
    return ["US", "BS", "BZ", "KY", "PR", "PW"].includes(region) ? "F" : "C";
  },
  // Temperatur aus Open-Meteo (immer Celsius) als „12 °C“ bzw. „54 °F“,
  // unter null mit dem kurzen Bindestrich (U+002D): „-1 °C“
  tempText(celsius, locale = regionLocale(), zone = "") {
    if (celsius == null || !Number.isFinite(Number(celsius))) {
      return "";
    }
    const f = this.tempUnit(locale, zone) == "F";
    const n = Math.round(f ? celsius * 9 / 5 + 32 : celsius);
    return `${n || 0} ${f ? "°F" : "°C"}`;
  },
  // dieselbe Temperatur ohne Einheit für die Today-Pane: „-12°“
  tempShort(celsius, locale = regionLocale(), zone = "") {
    return this.tempText(celsius, locale, zone).replace(/ °[CF]$/, "°");
  },
  // WMO-Wettercode → Symbol
  kind(code, isDay) {
    if (code <= 1) return isDay ? "clear-day" : "clear-night";
    if (code == 2) return isDay ? "partly-day" : "partly-night";
    if (code == 3) return "cloudy";
    if (code == 45 || code == 48) return "fog";
    if ((code >= 71 && code <= 77) || code == 85 || code == 86) return "snow";
    if (code >= 95) return "thunder";
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
    return isDay ? "clear-day" : "clear-night";
  },
  attach(win, title) {
    this.titles.add(title);
    win.addEventListener("unload", () => this.titles.delete(title), { once: true });
    if (!this.observer) {
      // addObserver horcht auf den Präfix: ohne Filter löst auch jedes Schreiben von
      // weatherState (und weatherPlaceName usw.) einen neuen Abruf samt Ortung aus
      this.observer = { observe: (subject, topic, pref) => { if (pref == WEATHER_PREF || pref == WEATHER_PLACE_PREF) this.refresh(true); } };
      Services.prefs.addObserver(WEATHER_PREF, this.observer);
      Services.prefs.addObserver(WEATHER_PLACE_PREF, this.observer);
      // Zeitgeber im Erweiterungs-Scope, nicht an einem Fenster: schließt das
      // Fenster, an dem er hing, liefe sonst kein Abruf mehr bis zum Neustart
      this.timer = setInterval(() => this.refresh(), 5 * 60 * 1000);
      enhancer?.restorers.push(() => this.stop());
    }
    this.show();
    this.refresh();
  },
  stop() {
    if (this.observer) {
      Services.prefs.removeObserver(WEATHER_PREF, this.observer);
      Services.prefs.removeObserver(WEATHER_PLACE_PREF, this.observer);
      this.observer = null;
    }
    clearInterval(this.timer);
    this.timer = null;
    for (const t of this.titles) {
      t.removeAttribute("data-weather");
      t.removeAttribute("data-weather-off");
      t.querySelector("#mcTodayWeather")?.removeAttribute("title");
      t.querySelector("#mcTodayWeather")?.removeAttribute("aria-label");
      t.querySelector(".mc-today-temp")?.replaceChildren();
    }
    this.titles.clear();
  },
  // gespeicherten Wert an alle Titel
  show() {
    const st = this.state();
    const on = this.enabled() && st.kind;
    // Titeltext: „Go to Today“ (am Titel); Symbol daneben: nur das Wetter –
    // eingeschaltet, aber noch ohne Daten die feste Sonne (erbt den Tooltip
    // des Titels), ausgeschaltet gar kein Symbol (data-weather-off)
    for (const t of this.titles) {
      t.toggleAttribute("data-weather-off", !this.enabled());
      const icon = t.querySelector("#mcTodayWeather");
      const temp = t.querySelector(".mc-today-temp");
      let tip = "", short = "";
      if (on) {
        t.dataset.weather = st.kind;
        // Temperatur und Wetter wie unter „Place“ in den Einstellungen, ohne Ort
        const ws = this.status();
        tip = ws.tip || ws.text;
        short = ws.short || "";
      } else {
        t.removeAttribute("data-weather");
        // eingeschaltet, aber ohne Daten: eigener Hinweis (erbte sonst „Go to Today“)
        if (this.enabled()) {
          tip = this.status().text || tr("Locating…");
        }
      }
      // Hinweis am Symbol und an der Zahl; vorgelesen wird nur der des Symbols
      // (die Zahl ist aria-hidden), so kommt die Temperatur nur einmal
      for (const [el, names] of [[icon, ["title", "aria-label"]], [temp, ["title"]]]) {
        for (const name of names) {
          if (tip) {
            el?.setAttribute(name, tip);
          } else {
            el?.removeAttribute(name);
          }
        }
      }
      if (temp && temp.textContent != short) {
        temp.textContent = short;
      }
    }
  },
  // Zustand in Worten – Zeile unter „Place“, Begrüßung und Tooltip des Symbols:
  // tone „ok“ (grüner Punkt), „warn“ (oranger Punkt) oder leer (noch nichts);
  // link: Systemeinstellung der Ortung öffnen
  status() {
    const st = this.state();
    if (!this.enabled()) {
      return { tone: "", text: "" };
    }
    if (st.status == "ok" && st.kind) {
      const tt = this.tempText(st.temp, undefined, st.tz);
      const temp = tt ? `${tt}, ` : "";
      const word = tr(WEATHER_WORDS[st.kind] || "Clear");
      // text mit Ort für die Zeile unter „Place“ und die Begrüßung; tip ohne Ort
      // für den Tooltip des Symbols (sonst zu breit)
      return { tone: "ok", text: `${st.place || tr("Current Location")} · ${temp}${word}`, tip: `${temp}${word}`,
               short: this.tempShort(st.temp, undefined, st.tz) };
    }
    if (st.status == "denied") {
      return { tone: "warn", text: tr("Location access is off."), link: !!LOCATION_SETTINGS_URL };
    }
    if (st.status == "unavailable") {
      return { tone: "warn", text: tr("Location unavailable. Choose a city."), link: !!LOCATION_SETTINGS_URL };
    }
    if (st.status == "notfound") {
      return { tone: "warn", text: tr("City not found") };
    }
    return { tone: "", text: tr("Locating…") };
  },
  // zuletzt gewählte Orte (Auswahlmenü unter „Place“), neueste zuerst
  recent() {
    const list = this.state().recent;
    return Array.isArray(list) ? list.filter(p => p?.label && Number.isFinite(p.lat) && Number.isFinite(p.lon)).slice(0, 5) : [];
  },
  // Standort des Systems über Thunderbirds Standortdienst (CoreLocation,
  // Windows-Standort, GeoClue) – navigator.geolocation im Fenster wartete auf
  // eine Freigabe-Abfrage, die Thunderbird nie zeigt, und kam nie zurück.
  // Unter macOS holt sich Thunderbird selbst keine Freigabe für die Ortung
  // (auch ein Skript über osascript bekommt keine – macOS fragt dafür nicht):
  // dann „nicht verfügbar“, und „Choose City…“ führt zur Stadtwahl.
  // Eigene Zeitgrenze zusätzlich
  locate(win) {
    return this.locateGecko(win);
  },
  locateGecko(win) {
    return new Promise(resolve => {
      let geo = null;
      try {
        geo = Cc["@mozilla.org/geolocation;1"].getService(Ci.nsISupports);
      } catch {} // gewollt: ohne Dienst folgt der Ersatz über das Fenster
      geo = geo?.getCurrentPosition ? geo : win?.navigator?.geolocation;
      if (!geo) {
        resolve({ error: "unavailable" });
        return;
      }
      const timer = setTimeout(() => resolve({ error: "unavailable" }), 20000);
      try {
        geo.getCurrentPosition(
          pos => {
            clearTimeout(timer);
            resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude });
          },
          err => {
            clearTimeout(timer);
            resolve({ error: err?.code == 1 ? "denied" : "unavailable" });
          },
          { timeout: 15000, maximumAge: 60 * 60 * 1000 });
      } catch {
        clearTimeout(timer);
        resolve({ error: "unavailable" });
      }
    });
  },
  // Vorschläge beim Tippen: bis zu fünf Orte („Wien, Österreich“; bei gleichen
  // Namen mit Bundesland), nur der eingetippte Text geht an Open-Meteo
  async search(win, text) {
    const name = String(text || "").trim().slice(0, 80);
    if (name.length < 2 || !win) {
      return [];
    }
    const lang = Services.locale.appLocaleAsBCP47.split("-")[0];
    const url = `https://geocoding-api.open-meteo.com/v1/search?count=5&format=json&language=${encodeURIComponent(lang)}&name=${encodeURIComponent(name)}`;
    try {
      const res = await fetchWithTimeout(win, url, { max: 64 * 1024 });
      const hits = JSON.parse(await res.text())?.results || [];
      const seen = new Set();
      return hits.map(h => {
        let label = [h.name, h.country].filter(Boolean).join(", ");
        if (seen.has(label) && h.admin1) {
          label = [h.name, h.admin1, h.country].filter(Boolean).join(", ");
        }
        seen.add(label);
        return { label, lat: h.latitude, lon: h.longitude };
      }).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon));
    } catch {
      return [];
    }
  },
  // gewählter Vorschlag: Koordinaten gleich merken (keine zweite Suche nach dem Namen)
  async choose(place) {
    const label = String(place?.label || "").slice(0, 120);
    const lat = Math.round(Number(place?.lat) * 100) / 100, lon = Math.round(Number(place?.lon) * 100) / 100;
    if (!label || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      throw new Error("not a place");
    }
    const recent = [{ label, lat, lon }, ...this.recent().filter(p => p.label != label)].slice(0, 5);
    this.save({ ...this.state(), for: label, lat, lon, place: label, time: 0, recent });
    Services.prefs.setStringPref(WEATHER_PLACE_PREF, label);
    await this.refresh(true);
  },
  async geocode(win, name) {
    const lang = Services.locale.appLocaleAsBCP47.split("-")[0];
    const url = `https://geocoding-api.open-meteo.com/v1/search?count=1&format=json&language=${encodeURIComponent(lang)}&name=${encodeURIComponent(name)}`;
    const res = await fetchWithTimeout(win, url, { max: 64 * 1024 });
    const hit = JSON.parse(await res.text())?.results?.[0];
    return hit ? { lat: hit.latitude, lon: hit.longitude, place: [hit.name, hit.country].filter(Boolean).join(", ") } : null;
  },
  // jede Abfrage läuft für sich; gespeichert wird nur das Ergebnis der neuesten
  // (eine langsame Standortabfrage überschreibt keinen inzwischen gewählten Ort)
  gen: 0,
  async refresh(force = false) {
    const win = Services.wm.getMostRecentWindow("mail:3pane");
    if (!this.enabled() || !win) {
      this.show();
      return;
    }
    const st = this.state();
    const wanted = Services.prefs.getStringPref(WEATHER_PLACE_PREF, "").trim();
    if (!force && st.time && Date.now() - st.time < WEATHER_EVERY && st.for == wanted) {
      this.show();
      return;
    }
    const gen = ++this.gen;
    const latest = () => gen == this.gen;
    try {
      let where = null;
      if (wanted) {
        where = st.for == wanted && st.lat != null ? { lat: st.lat, lon: st.lon, place: st.place } : await this.geocode(win, wanted);
        if (!where) {
          // Koordinaten des alten Orts verwerfen, sonst gälte beim nächsten
          // Abruf wieder er statt des Hinweises „City not found“
          if (latest()) this.save({ ...st, for: wanted, status: "notfound", time: Date.now(), kind: null, lat: null, lon: null, place: null });
          this.show();
          return;
        }
      } else {
        // Nach einem Ortungsfehler nicht von selbst wiederholen (sonst alle
        // 30 Minuten eine Anfrage an den Standortdienst); neu geortet wird nur
        // auf Wunsch (force: Einstellungen, Info-Fenster, Wetter ein)
        if (!force && !st.for && st.lat == null && (st.status == "denied" || st.status == "unavailable")) {
          this.show();
          return;
        }
        // Standort nur auf ausdrücklichen Wunsch neu bestimmen (gespeicherte
        // Koordinaten gelten ohne Zeitgrenze), das Wetter dazu alle 30 Minuten
        const fresh = !force && !st.for && st.lat != null && st.locTime;
        where = fresh ? { lat: st.lat, lon: st.lon, locTime: st.locTime } : await this.locate(win);
        // Ortung gescheitert, aber ein Standort gespeichert: mit ihm weiter
        // abrufen (keine zusätzliche Ortung von selbst)
        if (where.error && !st.for && st.lat != null) {
          where = { lat: st.lat, lon: st.lon, locTime: st.locTime };
        }
        where.locTime ||= Date.now();
        if (where.error) {
          if (latest()) this.save({ ...st, for: wanted, status: where.error, time: Date.now(), kind: null, place: null });
          this.show();
          return;
        }
        where.place = null;
      }
      // während der Ortung oder Ortssuche ausgeschaltet: kein Abruf mehr
      if (!this.enabled()) {
        this.show();
        return;
      }
      const lat =Math.round(where.lat * 100) / 100, lon = Math.round(where.lon * 100) / 100;
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code,is_day,temperature_2m&timezone=auto`;
      const res = await fetchWithTimeout(win, url, { max: 64 * 1024 });
      const body = JSON.parse(await res.text());
      const cur = body?.current;
      if (!res.ok || !cur) {
        throw new Error(`weather ${res.status}`);
      }
      if (!latest()) {
        return;
      }
      this.save({ for: wanted, lat, lon, place: where.place, status: "ok", time: Date.now(), recent: this.recent(),
                  locTime: wanted ? undefined : where.locTime,
                  kind: this.kind(cur.weather_code, cur.is_day), tz: String(body?.timezone || ""), temp: cur.temperature_2m, code: cur.weather_code });
    } catch (e) {
      log("weather error", String(e).slice(0, 120));
    }
    this.show();
  },
};

// Reihenfolge der Bereiche in der Leiste (per Ziehen geändert, siehe
// hookSpacesOrder): Liste der Knopf-IDs; ohne Eintrag Thunderbirds Reihenfolge.
// Gilt auch für das Bereiche-Menü bei ausgeblendeter Leiste. Die Einstellungen lassen sich wie die übrigen Bereiche
// verschieben (Board …O6lJk); ohne gespeicherte Wahl stehen sie unten
const SPACES_ORDER_PREF = "extensions.mailcards.spacesOrder";
const SpacesOrder = {
  IDS: ["mailButton", "addressBookButton", "calendarButton", "tasksButton", "chatButton", "settingsButton"],
  MENU: {
    mailButton: "spacesPopupButtonMail",
    addressBookButton: "spacesPopupButtonAddressBook",
    calendarButton: "spacesPopupButtonCalendar",
    tasksButton: "spacesPopupButtonTasks",
    chatButton: "spacesPopupButtonChat",
    settingsButton: "spacesPopupButtonSettings",
  },
  // Sichtbare Bereichsknöpfe in Reihenfolge der Leiste (ohne hidden und ohne Knöpfe, die nur das Stilblatt
  // ausblendet, z. B. Chat bei „Nothing“): gleiche Auswahl für Ziehen und ⌘1 bis ⌘5 (Board …UxPXI)
  visibleButtons(d) {
    return this.current().map(id => d.getElementById(id))
      .filter(b => b && !b.hidden && b.getBoundingClientRect().height > 0);
  },
  // Knöpfe für ⌘1 bis ⌘5: nicht hidden und nicht per Stilblatt ausgeblendet (Chat bei „Nothing“). Bewusst ohne
  // Höhenprüfung: bei ausgeblendeter Bereiche-Leiste haben die Knöpfe Höhe 0, ⌘1 bis ⌘5 sollen dort weiter gehen (Board …UxPXI)
  keyButtons(d) {
    const w = d.defaultView;
    return this.current().map(id => d.getElementById(id))
      .filter(b => b && !b.hidden && w.getComputedStyle(b).display != "none");
  },
  current() {
    const saved = Services.prefs.getStringPref(SPACES_ORDER_PREF, "").split(",").filter(id => this.IDS.includes(id));
    return [...new Set([...saved, ...this.IDS])];
  },
  isCustom() {
    return this.current().join() != this.IDS.join();
  },
  save(ids) {
    const clean = [...new Set([...ids.filter(id => this.IDS.includes(id)), ...this.IDS])];
    if (clean.join() == this.IDS.join()) {
      Services.prefs.clearUserPref(SPACES_ORDER_PREF);
    } else {
      Services.prefs.setStringPref(SPACES_ORDER_PREF, clean.join(","));
    }
  },
  // Bereiche-Menü: Einträge umstellen (order wirkt im Menü nicht); die
  // übrigen Einträge (Bereiche anderer Add-ons, Leiste zeigen) bleiben
  // dahinter. Der Trenner vor den Einstellungen steht nur, solange sie die
  // letzten sind, sonst ist er ausgeblendet
  sortMenu(d, ids) {
    const items = ids.map(id => d.getElementById(this.MENU[id])).filter(Boolean);
    const parent = items[0]?.parentNode;
    if (!parent || items.some(item => item.parentNode != parent)) {
      return;
    }
    const all = [...parent.children];
    const anchor = all[Math.max(...items.map(item => all.indexOf(item))) + 1] || null;
    for (const item of items) {
      parent.insertBefore(item, anchor);
    }
    const sep = d.getElementById("spacesPopupSettingsSeparator");
    const settings = d.getElementById(this.MENU.settingsButton);
    if (sep?.parentNode == parent && settings?.parentNode == parent) {
      const last = ids[ids.length - 1] == "settingsButton";
      if (last) {
        parent.insertBefore(sep, settings);
      }
      sep.hidden = !last;
    }
  },
  // negative order: vor allem anderen in der Leiste (Bereiche anderer
  // Add-ons bleiben danach); stehen die Einstellungen zuletzt, behalten sie
  // ihren Platz hinter den Bereichen anderer Add-ons (kein order)
  apply(w) {
    const d = w?.document;
    const root = d?.documentElement;
    if (!root) {
      return;
    }
    const ids = this.current();
    ids.forEach((id, i) => {
      const b = d.getElementById(id);
      if (id == "settingsButton" && i == ids.length - 1) {
        b?.style.removeProperty("order");
      } else {
        b?.style.setProperty("order", String(i - ids.length));
      }
    });
    this.sortMenu(d, ids);
    root.toggleAttribute("mc-spaces-order", this.isCustom());
  },
  reset(w) {
    const d = w?.document;
    if (!d?.documentElement) {
      return;
    }
    for (const id of this.IDS) {
      d.getElementById(id)?.style.removeProperty("order");
    }
    this.sortMenu(d, this.IDS);
    d.documentElement.removeAttribute("mc-spaces-order");
  },
};

// Fünfter Bereich (Platz des Chats in der Bereichsleiste): Chat wie bisher,
// der Bereich einer anderen Erweiterung, eine feste Webseite oder keiner.
// Höchstens fünf Bereiche – Chat und Ersatz nie gleichzeitig (sonst würden
// die Knöpfe kleiner). Der Ersatz läuft 1:1 in seinem eigenen Tab (ohne
// Today-Pane); halo.spaces leiht ihm nur Platz, Farbe und Knopf des Chats.
const FIFTH_PREF = "extensions.mailcards.fifthSpace"; // chat | addon | web | none
const FIFTH_ADDON_PREF = "extensions.mailcards.fifthSpaceAddon"; // Name des Bereichs (Knopf-ID)
const FIFTH_URL_PREF = "extensions.mailcards.fifthSpaceUrl";
// Symbol immer einfarbig in der Bereichsfarbe wie alle Kacheln (die Wahl
// „Original“ entfiel am 17.11.2026, extensions.mailcards.fifthSpaceIcon wird
// beim Start gelöscht): Erweiterung mit ihrem Leistensymbol als Maske,
// Webseite mit dem halo-Symbol (kein Favicon)
const FIFTH_CHOICES = ["chat", "addon", "web", "none"];

// Add-on-Seite von Mozilla, geöffnet aus der Add-ons-Verwaltung (Suche „Find more add-ons“, Karten unter
// „Recommended“): Thunderbird öffnet sie in einem neuen Tab ohne Verlauf, sein Zurück-Knopf war grau, es gab keinen
// Weg zurück. Der Tab merkt sich deshalb seine Herkunft (__mcAddonHome: Tab und Ansicht der Verwaltung); der erste
// Schritt zurück führt dorthin, innerhalb der Seite geht Zurück wie gewohnt. Er zählt zu den Einstellungen
// (Kachel bleibt markiert) und sieht aus wie eine Webseite im fünften Bereich (mc-addon-web, FifthSpace.attach)
const ADDONS_PAGE = "about:addons";
const AddonWeb = {
  // gezeigte Add-ons-Verwaltung eines Tabs: eingebettet in den Einstellungen oder als eigener Tab
  page(tab) {
    if (tab?.mode?.name == "preferencesTab") {
      return tab.browser?.parentNode?.querySelector(`:scope > .mc-embed-page[src="${ADDONS_PAGE}"]:not([hidden])`) || null;
    }
    return tab?.mode?.name == "contentTab" && tab.browser?.currentURI?.spec?.startsWith(ADDONS_PAGE) ? tab.browser : null;
  },
  // Herkunft für eine Add-on-Seite, die gerade aus diesem Tab geöffnet wird (aus einer solchen Seite: deren Herkunft)
  origin(tab) {
    if (tab?.__mcAddonHome) {
      return tab.__mcAddonHome;
    }
    const page = this.page(tab);
    return page ? { tab, view: page.contentWindow?.gViewController?.currentViewId || "" } : null;
  },
  // gemerkte Herkunft eines Tabs. Während tm.openTab (__mcAddonOpening) bekommt sie der neue Tab beim ersten Fragen:
  // Thunderbirds Beobachter laufen schon vor der Rückkehr von openTab
  home(w, tab) {
    const opening = w?.__mcAddonOpening;
    if (opening && tab && !tab.__mcAddonHome && tab.mode?.name == "contentTab" && !opening.known.has(tab)) {
      tab.__mcAddonHome = opening.home;
    }
    return tab?.__mcAddonHome || null;
  },
  // führt Zurück in diesem Tab in die Verwaltung? (sonst eine Seite zurück, macht Thunderbird)
  leaves(w, tab) {
    return !!this.home(w, tab) && !tab.browser?.canGoBack;
  },
  // Zurück-Knopf: bleibt aktiv, Thunderbird schaltet ihn ohne Verlauf nach jedem Seitenwechsel ab
  hook(w, tab) {
    const btn = tab.backButton;
    if (!btn || tab.__mcAddonOff) {
      return;
    }
    const enable = () => {
      if (btn.hasAttribute("disabled")) {
        btn.disabled = false;
      }
    };
    const onBack = event => {
      if (event.target == btn && this.leaves(w, tab)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.back(w, tab);
      }
    };
    const mo = new w.MutationObserver(enable);
    mo.observe(btn, { attributes: true, attributeFilter: ["disabled"] });
    tab.toolbar.addEventListener("command", onBack, true);
    enable();
    tab.__mcAddonOff = () => {
      mo.disconnect();
      tab.toolbar?.removeEventListener("command", onBack, true);
      delete tab.__mcAddonOff;
    };
  },
  // zurück in die Verwaltung, in die Ansicht, aus der die Seite geöffnet wurde
  back(w, tab) {
    const tm = w.document.getElementById("tabmail"), home = tab.__mcAddonHome;
    const alive = tm.tabInfo.includes(home.tab);
    if (alive) {
      tm.switchToTab(home.tab);
    }
    const done = this.show(w, alive ? home.tab : null, home.view).catch(e => log("addon page back error", e));
    // (auch weitere Tabs, die die Seite selbst geöffnet hat: die Tab-Leiste ist ausgeblendet)
    w.setTimeout(() => {
      for (const t of tm.tabInfo.filter(x => x.__mcAddonHome == home && x != tm.currentTabInfo)) {
        tm.closeTab(t);
      }
    }, 0);
    return done;
  },
  async show(w, tab, view) {
    const tm = w.document.getElementById("tabmail");
    if (!tab) {
      await openHaloSettings(w, "paneMcAddons"); // Einstellungen inzwischen geschlossen
      tab = tm.currentTabInfo;
    } else if (tab.mode.name == "preferencesTab" && !this.page(tab)) {
      tab.browser.contentWindow?.gotoPref?.("paneMcAddons");
    }
    let win = null;
    for (let i = 0; i < 80 && !(win = this.page(tab)?.contentWindow)?.promiseInitialized; i++) {
      await new Promise(resolve => w.setTimeout(resolve, 100));
      if (w.closed || tm.currentTabInfo != tab) {
        return;
      }
    }
    await win?.promiseInitialized;
    if (view && win?.gViewController && win.gViewController.currentViewId != view) {
      win.gViewController.loadView(view);
    }
  },
};

const FifthSpace = {
  mode() {
    const m = Services.prefs.getStringPref(FIFTH_PREF, "chat");
    return FIFTH_CHOICES.includes(m) ? m : "chat";
  },
  // nur http(s); ohne Schema wird https:// vorangestellt
  normalizeURL(text) {
    let t = String(text || "").trim();
    if (!t) {
      return "";
    }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) {
      t = "https://" + t;
    }
    try {
      // (im Experiment gibt es kein URL – Thunderbirds eigene Adressprüfung)
      const u = Services.io.newURI(t);
      return /^https?$/.test(u.scheme) && u.host.includes(".") ? u.spec : null;
    } catch {
      return null;
    }
  },
  url() {
    return this.normalizeURL(Services.prefs.getStringPref(FIFTH_URL_PREF, "")) || "";
  },
  // Inhalts-Tab, der entsteht, während die Website vorn ist: kommt nur dann von der Seite (und geht an den
  // Standardbrowser), wenn er eine Webadresse öffnet; about:, chrome: usw. sind Thunderbirds eigene Seiten
  fromPage(params) {
    return /^https?:/i.test(String(params?.url ?? ""));
  },
  // erlaubt sind nur Bereiche fremder Erweiterungen (Thunderbirds spaces-API)
  addonSpaces(w) {
    return (w?.gSpacesToolbar?.spaces || []).filter(s => s.isExtensionSpace && s.button)
      .map(s => ({ name: s.name, title: s.button.title || s.name, space: s }));
  },
  // gewählter Bereich; fehlt dessen Erweiterung (entfernt, abgeschaltet), der erste vorhandene – so,
  // wie ihn die Auswahl in den Einstellungen zeigt (vorher zeigte sie ihn, der Platz blieb aber leer).
  // Die Wahl bleibt gespeichert und gilt wieder, sobald die Erweiterung zurück ist.
  addonChoice(w) {
    const spaces = this.addonSpaces(w);
    const want = Services.prefs.getStringPref(FIFTH_ADDON_PREF, "");
    return spaces.find(s => s.name == want) || spaces[0] || null;
  },
  // wirksamer Zustand: keine Erweiterung mit Bereich oder Adresse ungültig → wie „keiner“
  target(w) {
    const mode = this.mode();
    if (mode == "addon") {
      const hit = this.addonChoice(w);
      return hit ? { mode, space: hit.space, title: hit.title } : { mode: "none" };
    }
    if (mode == "web") {
      const url = this.url();
      return url ? { mode, url, title: Services.io.newURI(url).host.replace(/^www\./, "") } : { mode: "none" };
    }
    return { mode };
  },
  isTarget(w, target, tab) {
    // (Add-on-Seite aus der Add-ons-Verwaltung gehört zu den Einstellungen, auch wenn der fünfte Platz denselben Rechner zeigt)
    if (!tab || AddonWeb.home(w, tab)) {
      return false;
    }
    if (target.mode == "addon") {
      return !!target.space.tabInSpace(tab);
    }
    if (target.mode == "web") {
      if (tab.mode?.name != "contentTab") {
        return false;
      }
      // markierter Tab: nur für die Adresse, mit der er geöffnet wurde (true: aus einer älteren Fassung)
      if (tab.__mcFifth) {
        return tab.__mcFifth === true || tab.__mcFifth === target.url;
      }
      // (während tm.openTab in open() gilt der neue Tab schon als fünfter Bereich: die Beobachter laufen vor dem Setzen
      // von __mcFifth, sonst fehlte dem Wechsel der Startpunkt und die Lichtlinie der Glasröhre entfiel beim ersten Öffnen)
      if (w?.__mcFifthOpening && !w.__mcFifthOpening.has(tab)) {
        return true;
      }
      try {
        return tab.browser?.currentURI?.host == Services.io.newURI(target.url).host;
      } catch {
        return false;
      }
    }
    return false;
  },
  // markierter Website-Tab, der nicht mehr zur Einstellung passt (andere Adresse, Chat, Erweiterung, keiner):
  // wird geschlossen, statt unsichtbar weiterzulaufen
  staleTab(target, tab) {
    if (!tab?.__mcFifth) {
      return false;
    }
    return target.mode != "web" || (tab.__mcFifth !== true && tab.__mcFifth !== target.url);
  },
  // Markierung übersteht den Neustart: Thunderbird stellt Inhalts-Tabs wieder her und reicht je Tab-Wächter den
  // gemerkten Wert durch (onTabPersist/onTabRestored). Ohne sie galt eine Seite, die auf einem anderen Rechnernamen
  // gelandet war (notion.so → www.notion.so), als lose Seite (eigenes Fenster oder doppelter Tab), und Links der
  // Seite gingen nicht mehr an den Standardbrowser
  persist(tab) {
    return typeof tab?.__mcFifth == "string" && tab.__mcFifth ? { url: tab.__mcFifth } : null;
  },
  restore(tab, state) {
    if (tab?.mode?.name == "contentTab" && typeof state?.url == "string" && state.url) {
      tab.__mcFifth = state.url;
      return true;
    }
    return false;
  },
  open(w, target) {
    const tm = w.document.getElementById("tabmail");
    if (target.mode == "addon") {
      w.gSpacesToolbar.openSpace(tm, target.space);
      return;
    }
    const existing = tm.tabInfo.find(t => this.isTarget(w, target, t));
    if (existing) {
      tm.switchToTab(existing);
      return;
    }
    // wie eine App: keine Adressleiste; Links auf andere Seiten öffnen im Standardbrowser
    w.__mcFifthOpening = new Set(tm.tabInfo);
    let tab;
    try {
      tab = tm.openTab("contentTab", { url: target.url, linkHandler: "single-site", background: false });
    } finally {
      delete w.__mcFifthOpening;
    }
    if (tab) {
      tab.__mcFifth = target.url; // (Markierung merkt sich die Adresse)
      // (openTab schaltete schon um, bevor der Tab als fünfter Bereich galt: Knopf gleich nachziehen)
      w.__mcFifthSync?.();
    }
  },
  attach(w, restorers) {
    const d = w.document;
    const chat = d.getElementById("chatButton");
    const tm = d.getElementById("tabmail");
    if (!chat || !tm || !w.gSpacesToolbar || w.__mcFifth) {
      return;
    }
    w.__mcFifth = true;
    const root = d.documentElement;
    const item = () => d.getElementById("spacesPopupButtonChat");
    let target = { mode: "chat" };
    // Webseite: Zurück/Vor und Adresse oben in der Toolbar-Zeile (wie der
    // Chat, wie ein Browser) statt in einer eigenen Zeile darunter – die
    // Toolbar-Zeile war sonst ein leerer Streifen über der Seite. Lage aus der
    // Toolbar-Zeile, der Seite und dem Today-Knopf; neu bei jeder Größenänderung
    // der Seite (Fenster, Today-Pane)
    const webTabs = new Set();
    const webOn = tab => target.mode == "web" || !!AddonWeb.home(w, tab);
    // Leiste in der Farbe der Seite wie Safari mit Website-Färbung: eine
    // Fläche hinter der Toolbar-Zeile über der Breite der Seite (#mcWebBand),
    // Farbe am oberen Rand der Seite (Bildprobe nach dem Laden), Pfeile und
    // Name im Kontrast; keine eindeutige Farbe → neutrale Leiste. Die Leiste
    // folgt der Seite, nicht dem Erscheinungsbild der App. Nur der Host als
    // Name, volle Adresse im Tooltip, kein Schloss (CSS)
    const XHTML = "http://www.w3.org/1999/xhtml";
    const band = () => {
      let b = d.getElementById("mcWebBand");
      if (!b) {
        b = d.createElementNS(XHTML, "div");
        b.id = "mcWebBand";
        d.getElementById("unifiedToolbarContainer")?.prepend(b);
      }
      return b;
    };
    // vorherrschende Farbe einer Pixelreihe: mindestens 85 % gleich (auf
    // 8er-Stufen gerundet), sonst null (Bild, Verlauf); Seiten ohne eigene
    // Hintergrundfarbe zeigt Thunderbird weiß, sie bekommen die weiße Leiste
    const dominant = px => {
      const n = px.length / 4, count = new Map();
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 250) {
          return null;
        }
        const k = (px[i] >> 3) << 10 | (px[i + 1] >> 3) << 5 | px[i + 2] >> 3;
        const c = count.get(k) || { n: 0, r: 0, g: 0, b: 0 };
        c.n++;
        c.r += px[i];
        c.g += px[i + 1];
        c.b += px[i + 2];
        count.set(k, c);
      }
      const top = [...count.values()].sort((a, b) => b.n - a.n)[0];
      return top && top.n >= n * 0.85 ? [top.r, top.g, top.b].map(v => Math.round(v / top.n)) : null;
    };
    const luminance = rgb => {
      const [r, g, b] = rgb.map(v => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const paintWeb = rgb => {
      if (!rgb) {
        for (const a of ["mc-web-color", "mc-web-dark", "mc-web-white"]) {
          root.removeAttribute(a);
        }
        return;
      }
      const l = luminance(rgb);
      root.style.setProperty("--mc-web-bg", `rgb(${rgb.join(", ")})`);
      root.setAttribute("mc-web-color", "");
      // Schwelle etwa 0,4: darüber dunkle Schrift, darunter weiße
      root.toggleAttribute("mc-web-dark", l < 0.4);
      // fast weiß: Haarlinie zur Seite
      root.toggleAttribute("mc-web-white", l > 0.9);
    };
    // meta theme-color der Seite (bei mehreren die zu prefers-color-scheme passende, sonst die ohne media); die
    // Seite läuft in einem eigenen Prozess, deshalb liest ein kurzes Rahmenskript sie und meldet zurück.
    // Rückgabe: [r, g, b] oder null (keine, ungültige oder durchsichtige Farbe)
    const themeColor = tab => new Promise(resolve => {
      const mm = tab?.browser?.messageManager;
      if (!mm) {
        resolve(null);
        return;
      }
      const msg = "mailcards:themeColor";
      let timer = 0;
      const done = v => {
        w.clearTimeout(timer);
        try {
          mm.removeMessageListener(msg, listener);
        } catch {} // gewollt: Tab schon geschlossen
        resolve(v);
      };
      const listener = ({ data }) => {
        let rgb = null;
        try {
          const c = d.createElementNS(XHTML, "canvas").getContext("2d");
          c.fillStyle = "#000001";
          c.fillStyle = String(data || "");
          const v = c.fillStyle;
          const m = v.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i) || v.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
          if (data && m && (m[4] === undefined || +m[4] >= 0.98) && v != "#000001") {
            rgb = v[0] == "#" ? [1, 2, 3].map(i => parseInt(m[i], 16)) : [1, 2, 3].map(i => +m[i]);
          }
        } catch {} // gewollt: ungültige Farbe → Bildprobe
        done(rgb);
      };
      mm.addMessageListener(msg, listener);
      timer = w.setTimeout(() => done(null), 1500);
      try {
        const script = `(${(() => {
          const metas = [...content.document.querySelectorAll('meta[name="theme-color" i]')].filter(x => x.content);
          const ok = x => !x.media || content.matchMedia(x.media).matches;
          const pick = metas.find(x => x.media && ok(x)) || metas.find(x => !x.media);
          sendAsyncMessage("mailcards:themeColor", pick ? pick.content : "");
        }).toString()})()`;
        mm.loadFrameScript("data:application/javascript," + encodeURIComponent(script), false);
      } catch {
        done(null); // gewollt: ohne Rahmenskript bleibt die Bildprobe
      }
    });
    const probeWeb = async tab => {
      const wg = tab?.browser?.browsingContext?.currentWindowGlobal;
      // (nur fertig geladen und mit Größe: sonst scheitert die Bildprobe mit „Data conversion failed“; nach dem
      // Laden folgt ohnehin eine)
      const br = tab.browser.getBoundingClientRect();
      if (!wg || tm.currentTabInfo != tab || !webOn(tab) || tab.browser.webProgress?.isLoadingDocument || !br.width || !br.height) {
        return;
      }
      // theme-color der Seite hat Vorrang vor der Bildprobe
      let rgb = await themeColor(tab);
      if (!rgb) {
        try {
          // nur ein schmaler Streifen am oberen Rand (die ganze Seite zu zeichnen ist teuer und scheitert bei
          // großen Seiten mit „Data conversion failed“)
          const bmp = await wg.drawSnapshot(new w.DOMRect(0, 0, Math.max(1, Math.round(br.width)), 4), 0.5, "white");
          const c = d.createElementNS(XHTML, "canvas");
          c.width = bmp.width;
          c.height = 1;
          const g = c.getContext("2d", { willReadFrequently: true });
          g.drawImage(bmp, 0, 0);
          bmp.close?.();
          rgb = dominant(g.getImageData(0, 0, c.width, 1).data);
        } catch (e) {
          log("web bar color", String(e).slice(0, 120));
        }
      }
      if (tm.currentTabInfo == tab && webTabs.has(tab)) {
        paintWeb(rgb);
      }
    };
    // Laden: statt des Kreisels (fällt mit dem Schloss weg) eine feine Linie
    // am unteren Rand der Leiste, von Start bis Ende des Ladens (CSS
    // mc-web-loading); nur für die gerade gezeigte Seite
    const loadingWeb = tab => {
      const on = tm.currentTabInfo == tab && webTabs.has(tab) && !!tab?.browser?.webProgress?.isLoadingDocument;
      root.toggleAttribute("mc-web-loading", on);
    };
    const nameWeb = tab => {
      const uri = tab?.browser?.currentURI, url = tab?.urlbar;
      if (!url || !uri?.schemeIs?.("http") && !uri?.schemeIs?.("https")) {
        return;
      }
      url.value = uri.host.replace(/^www\./, "");
      url.closest(".contentTabAddress")?.setAttribute("tooltiptext", uri.spec);
    };
    const NOTIFY = Ci.nsIWebProgress.NOTIFY_LOCATION | Ci.nsIWebProgress.NOTIFY_STATE_WINDOW;
    const webListener = tab => ({
      QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
      // nach Thunderbirds eigenem Listener (setzt die volle Adresse)
      onLocationChange(wp) {
        if (wp?.isTopLevel !== false) {
          w.setTimeout(() => nameWeb(tab), 0);
        }
      },
      // Farbe erst nach dem Laden messen (bis dahin bleibt die alte: kein
      // Flackern); zweite Probe für Seiten, die ihren Kopf nachträglich färben
      onStateChange(wp, req, state) {
        const L = Ci.nsIWebProgressListener;
        if (wp?.isTopLevel !== false && state & L.STATE_IS_WINDOW && state & (L.STATE_START | L.STATE_STOP)) {
          if (tm.currentTabInfo == tab) {
            root.toggleAttribute("mc-web-loading", !!(state & L.STATE_START));
          }
        }
        if (wp?.isTopLevel !== false && state & L.STATE_STOP && state & L.STATE_IS_WINDOW) {
          w.setTimeout(() => probeWeb(tab), 50);
          w.setTimeout(() => probeWeb(tab), 800);
        }
      },
      onProgressChange() {},
      onStatusChange() {},
      onSecurityChange() {},
      onContentBlockingEvent() {},
    });
    const placeWeb = tab => {
      const box = tab?.root?.querySelector?.(".contentTabToolbox");
      const row = d.getElementById("unifiedToolbarContainer")?.getBoundingClientRect();
      const br = tab?.browser?.getBoundingClientRect();
      if (!box || !row?.height || !br?.width || tm.currentTabInfo != tab) {
        return;
      }
      const tg = d.getElementById("mcTodayToggle")?.getBoundingClientRect();
      const left = Math.max(row.left, br.left) + 12;
      let right = Math.min(row.right, br.right) - 12;
      if (tg?.width && tg.left < right + 12) {
        right = tg.left - 12;
      } else if (!tg?.width) {
        // ohne Today-Knopf (abgeschaltet, GitHub #92): 12 px vor den
        // Fensterknöpfen von Windows/Linux bzw. dem Fensterrand
        right = Math.min(right, row.right - 12 - Math.max(captionWidth(d), rowTail(d)));
      }
      const st = tab.root.style;
      st.setProperty("--mc-web-top", `${Math.round(row.top)}px`);
      st.setProperty("--mc-web-h", `${Math.round(row.height)}px`);
      st.setProperty("--mc-web-left", `${Math.round(left)}px`);
      st.setProperty("--mc-web-w", `${Math.max(120, Math.round(right - left))}px`);
      tab.root.setAttribute("mc-web-bar", "");
      // Fläche der Leiste: Breite der Seite, Höhe der Toolbar-Zeile
      band();
      root.style.setProperty("--mc-web-band-l", `${Math.round(br.left - row.left)}px`);
      root.style.setProperty("--mc-web-band-w", `${Math.round(br.width)}px`);
      // Adresse nur zur Anzeige: kein Fokus über die Tabulatortaste
      if (tab.urlbar) {
        tab.urlbar.tabIndex = -1;
      }
      if (!webTabs.has(tab)) {
        webTabs.add(tab);
        tab.__mcWebRo = new w.ResizeObserver(() => placeWeb(tab));
        tab.__mcWebRo.observe(tab.browser);
        tab.__mcWebPl = webListener(tab);
        tab.browser.addProgressListener(tab.__mcWebPl, NOTIFY);
        nameWeb(tab);
        probeWeb(tab);
      }
    };
    const unplaceWeb = tab => {
      tab.__mcWebRo?.disconnect();
      delete tab.__mcWebRo;
      if (tab.__mcWebPl) {
        try {
          tab.browser?.removeProgressListener(tab.__mcWebPl);
        } catch {} // gewollt: Tab schon zu
        delete tab.__mcWebPl;
      }
      // volle Adresse und Thunderbirds Tooltip-loses Adressfeld zurück
      const uri = tab.browser?.currentURI;
      if (tab.urlbar && uri && !uri.schemeIs("about")) {
        tab.urlbar.value = uri.spec;
      }
      tab.urlbar?.closest(".contentTabAddress")?.removeAttribute("tooltiptext");
      tab.root?.removeAttribute?.("mc-web-bar");
      for (const v of ["--mc-web-top", "--mc-web-h", "--mc-web-left", "--mc-web-w"]) {
        tab.root?.style?.removeProperty(v);
      }
      if (tab.urlbar) {
        tab.urlbar.removeAttribute("tabindex");
      }
      webTabs.delete(tab);
    };
    const sync = () => {
      const on = (target.mode == "addon" || target.mode == "web") && this.isTarget(w, target, tm.currentTabInfo);
      chat.classList.toggle("current", on || (target.mode == "chat" && w.gSpacesToolbar.currentSpace?.button == chat));
      root.toggleAttribute("mc-fifth-current", on);
      // Add-on-Seite aus der Add-ons-Verwaltung: gleiche Leiste, eigenes Merkmal (die Chat-Kachel bleibt unmarkiert)
      const fromAddons = !!AddonWeb.home(w, tm.currentTabInfo);
      root.toggleAttribute("mc-addon-web", fromAddons);
      const web = fromAddons || (on && target.mode == "web");
      if (web) {
        placeWeb(tm.currentTabInfo);
      }
      for (const t of [...webTabs]) {
        if (!tm.tabInfo.includes(t) || !webOn(t)) {
          unplaceWeb(t);
        }
      }
      if (!webTabs.size) {
        paintWeb(null);
        d.getElementById("mcWebBand")?.remove();
        for (const v of ["--mc-web-bg", "--mc-web-band-l", "--mc-web-band-w"]) {
          root.style.removeProperty(v);
        }
      } else if (web) {
        probeWeb(tm.currentTabInfo);
      }
      if (web) {
        loadingWeb(tm.currentTabInfo);
      } else {
        root.removeAttribute("mc-web-loading");
      }
    };
    const reset = () => {
      for (const e of d.querySelectorAll("[mc-fifth-hidden]")) {
        e.removeAttribute("mc-fifth-hidden");
      }
      for (const e of [chat, item()].filter(Boolean)) {
        e.style.removeProperty("--mc-fifth-img");
        e.style.removeProperty("--mc-fifth-img-dark");
      }
    };
    const apply = () => {
      target = this.target(w);
      // andere Adresse oder Wahl: die alte Seite schließen (die Tab-Leiste ist ausgeblendet, sie liefe sonst
      // unsichtbar weiter, angemeldet und mit Tönen)
      for (const t of [...tm.tabInfo]) {
        if (this.staleTab(target, t)) {
          tm.closeTab(t);
        }
      }
      reset();
      root.setAttribute("mc-fifth", target.mode);
      const mi = item();
      if (mi) {
        mi.hidden = target.mode == "none";
      }
      // höchstens fünf Bereiche: Knöpfe fremder Bereiche nie zusätzlich in der
      // Leiste (sie sind über „Fünfter Bereich: Erweiterung“ und das Bereiche-Menü da)
      for (const a of this.addonSpaces(w)) {
        a.space.button.setAttribute("mc-fifth-hidden", "");
      }
      d.getElementById("spacesToolbarAddonsOverflowButton")?.setAttribute("mc-fifth-hidden", "");
      if (target.mode == "addon" || target.mode == "web") {
        let img = "", dark = "";
        if (target.mode == "addon") {
          target.space.menuitem?.setAttribute("mc-fifth-hidden", "");
          const s = target.space.button.querySelector("img")?.style;
          img = s?.getPropertyValue("--webextension-toolbar-image") || "";
          dark = s?.getPropertyValue("--webextension-toolbar-image-dark") || "";
        }
        for (const e of [chat, mi].filter(Boolean)) {
          if (img) {
            e.style.setProperty("--mc-fifth-img", img);
          }
          if (dark) {
            e.style.setProperty("--mc-fifth-img-dark", dark);
          }
        }
        chat.title = target.title;
        if (mi) {
          mi.label = target.title;
        }
      } else {
        // Thunderbirds eigene Beschriftung zurück
        d.l10n?.translateElements([chat, mi].filter(Boolean));
      }
      sync();
    };
    const onClick = event => {
      if (target.mode == "addon" || target.mode == "web") {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.open(w, target);
      }
    };
    // auf der Leiste abfangen: Thunderbirds eigener Klick am Knopf käme sonst zuerst
    const bar = d.getElementById("spacesToolbar");
    const onBarClick = event => {
      if (event.target?.closest?.("#chatButton")) {
        onClick(event);
      }
    };
    bar.addEventListener("click", onBarClick, true);
    const onCommand = event => {
      if (event.target?.id == "spacesPopupButtonChat") {
        onClick(event);
      }
    };
    d.addEventListener("command", onCommand, true);
    // Tab wurde von der Seite eines Webseiten-Tabs geöffnet (Opener im Browsing-Context)
    const fromFifth = tab => {
      try {
        const el = tab.browser?.browsingContext?.opener?.top?.embedderElement;
        return !!el && tm.tabInfo.some(t => t.__mcFifth && t.browser == el);
      } catch {
        return false;
      }
    };
    // Adresse steht bei window.open erst nach einem Moment fest
    const forward = (tab, tries = 0) => {
      if (!tm.tabInfo.includes(tab)) {
        return;
      }
      const url = tab.browser?.currentURI?.spec || "";
      if (!/^https?:/i.test(url)) {
        if (tries < 25 && /^about:blank$|^$/.test(url)) {
          w.setTimeout(() => forward(tab, tries + 1), 200);
        } else {
          tm.closeTab(tab);
        }
        return;
      }
      if (typeof w.openLinkExternally == "function") {
        w.openLinkExternally(url);
      } else {
        Cc["@mozilla.org/uriloader/external-protocol-service;1"].getService(Ci.nsIExternalProtocolService)
          .loadURI(Services.io.newURI(url), Services.scriptSecurityManager.getSystemPrincipal());
      }
      tm.closeTab(tab);
    };
    const monitor = {
      monitorName: "mcFifthSpace",
      onTabTitleChanged() {},
      // Thunderbird ist kein Browser: ein neues Fenster oder ein neuer Tab, den die Seite des Webseiten-Space
      // aufmacht (window.open, target=_blank), geht an den Standardbrowser, in halo.spaces entsteht nichts
      onTabOpened(tab) {
        if (tab?.mode?.name != "contentTab" || tab.__mcFifth || !fromFifth(tab)) {
          return;
        }
        tab.__mcFifthChild = true;
        w.setTimeout(() => forward(tab), 0);
      },
      onTabPersist: tab => this.persist(tab),
      onTabRestored: (tab, state) => {
        // (Thunderbird ruft dann onTabOpened nicht auf); gilt die Einstellung inzwischen anders: schließen
        if (this.restore(tab, state) && this.staleTab(this.target(w), tab)) {
          w.setTimeout(() => tm.tabInfo.includes(tab) && tm.closeTab(tab), 0);
        }
      },
      onTabClosing(tab) {
        if (webTabs.has(tab)) {
          w.setTimeout(sync, 0); // Listener und Fläche der geschlossenen Seite gleich abräumen
        }
      },
      // (beim Wechsel ZUM fünften Bereich „current“ gleich im selben Schritt setzen, nicht erst später: Thunderbird nimmt dem
      // alten Knopf es sofort weg, sonst war kurz kein Knopf aktiv und die Lichtlinie der Glasröhre entfiel. Beim Wechsel
      // WEG nimmt erst der Zeitgeber es zurück, da Thunderbird „current“ am neuen Knopf erst nach den Beobachtern setzt)
      onTabSwitched: () => {
        if (AddonWeb.home(w, tm.currentTabInfo) || ((target.mode == "addon" || target.mode == "web") && this.isTarget(w, target, tm.currentTabInfo))) {
          sync();
        }
        w.setTimeout(sync, 0);
      },
    };
    tm.registerTabMonitor(monitor);
    w.__mcFifthSync = sync;
    // target=_blank gilt als noopener (kein Opener): ein Inhalts-Tab, der entsteht, während der Webseiten-Tab
    // aktiv ist, kommt von dessen Seite
    // (nur Webadressen: Thunderbirds eigene Seiten aus dem Menü, etwa Informationen zur Fehlerbehebung, Importieren,
    // Add-ons oder Konten, sind auch Inhalts-Tabs und blieben sonst nicht offen)
    const openTab = wrapFn(tm, "openTab", originalOpenTab => function(mode, params, ...rest) {
      const from = tm.currentTabInfo;
      const tab = originalOpenTab.call(this, mode, params, ...rest);
      if (tab && mode == "contentTab" && from?.__mcFifth && tab != from && !tab.__mcFifth && !params?.duplicate
          && !tab.__mcFifthChild && FifthSpace.fromPage(params)) {
        tab.__mcFifthChild = true;
        w.setTimeout(() => forward(tab), 0);
      }
      return tab;
    });
    // Seiten mit eigenem Dunkelmodus wechseln ihre Farbe mit dem System
    const scheme = w.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => w.setTimeout(() => webTabs.size && probeWeb(tm.currentTabInfo), 300);
    scheme.addEventListener("change", onScheme);
    // Bereiche anderer Erweiterungen entstehen erst nach dem Start
    const addons = d.getElementById("spacesToolbarAddonsContainer");
    let pending = false;
    const later = () => {
      if (!pending && !w.closed) {
        pending = true;
        w.setTimeout(() => {
          pending = false;
          apply();
        }, 0);
      }
    };
    const mo = addons ? new w.MutationObserver(later) : null;
    mo?.observe(addons, { childList: true });
    // Today-Knopf ein- oder abgeschaltet (GitHub #92): die Adresszeile nutzt
    // den Platz gleich, ohne Neustart (die Seite selbst ändert ihre Größe nicht)
    const moBtn = new w.MutationObserver(() => {
      if (webTabs.has(tm.currentTabInfo)) {
        placeWeb(tm.currentTabInfo);
      }
    });
    moBtn.observe(root, { attributes: true, attributeFilter: ["mc-no-today-btn"] });
    const prefs = [FIFTH_PREF, FIFTH_ADDON_PREF, FIFTH_URL_PREF];
    const obs = { observe: later };
    prefs.forEach(p => Services.prefs.addObserver(p, obs));
    // geschlossenes Hauptfenster: gleich austragen, nicht erst beim Deaktivieren
    const unobserve = () => prefs.forEach(p => Services.prefs.removeObserver(p, obs));
    w.addEventListener("unload", unobserve, { once: true });
    apply();
    restorers?.push(() => {
      bar.removeEventListener("click", onBarClick, true);
      d.removeEventListener("command", onCommand, true);
      tm.unregisterTabMonitor(monitor);
      openTab.restore(); // (tote Hüllen ab, fremde bleiben; die Funktion des Elements gilt wieder)
      scheme.removeEventListener("change", onScheme);
      mo?.disconnect();
      moBtn.disconnect();
      unobserve();
      w.removeEventListener("unload", unobserve);
      reset();
      for (const t of [...webTabs]) {
        unplaceWeb(t);
      }
      paintWeb(null);
      root.removeAttribute("mc-web-loading");
      d.getElementById("mcWebBand")?.remove();
      for (const v of ["--mc-web-bg", "--mc-web-band-l", "--mc-web-band-w"]) {
        root.style.removeProperty(v);
      }
      if (item()) {
        item().hidden = false;
      }
      root.removeAttribute("mc-fifth");
      root.removeAttribute("mc-fifth-current");
      root.removeAttribute("mc-addon-web");
      d.l10n?.translateElements([chat, item()].filter(Boolean));
      delete w.__mcFifth;
      delete w.__mcFifthSync;
    });
  },
};

// Hinweis auf ein bereitliegendes Update: roter Punkt an der Einstellungen-
// Kachel der Spaces-Leiste und am Eintrag „halo.spaces“ der Einstellungen,
// oben in „halo.spaces“ eine Zeile mit „Install Now“. Mit automatischen
// Updates liegt das Update schon zurückgestellt bereit (kommt beim nächsten
// Start), sonst ist es nur gefunden (auto: false)
const UpdateNote = {
  pending: null,
  set(version, auto) {
    if (!version || version == extensionVersion) {
      return;
    }
    this.pending = { version, auto };
    for (const w of Services.wm.getEnumerator("mail:3pane")) {
      this.mark(w);
    }
    // keine Danke-Erinnerung am selben Tag (Punkt am Symbol, Ring) – siehe Thanks.due()
    Services.prefs.setStringPref(THANKS_UPDATE_DAY_PREF, Thanks.today());
    for (const fn of Thanks.listeners) {
      try {
        fn();
      } catch {} // Kandidat fürs Protokoll: ein Zuhörer scheitert still
    }
  },
  mark(w) {
    const d = w.document;
    const btn = d.getElementById("settingsButton");
    if (btn) {
      btn.toggleAttribute("mc-update", !!this.pending);
      if (this.pending) {
        btn.dataset.mcTitle ??= btn.getAttribute("title") || "";
        btn.setAttribute("title", tr("halo.spaces {version} is available", { version: this.pending.version }));
      } else {
        this.unmark(btn);
      }
    }
    // Einstellungen (falls offen): Punkt am Eintrag „halo.spaces“
    for (const tab of d.getElementById("tabmail")?.tabInfo || []) {
      const cat = tab.browser?.contentDocument?.getElementById("mcCat-" + HALO_PANE);
      cat?.toggleAttribute("mc-update", !!this.pending);
    }
  },
  // ursprünglichen Tooltip der Kachel zurück (kein Update mehr bzw. Deaktivieren)
  unmark(btn) {
    if (btn.dataset.mcTitle != null) {
      if (btn.dataset.mcTitle) {
        btn.setAttribute("title", btn.dataset.mcTitle);
      } else {
        btn.removeAttribute("title");
      }
      delete btn.dataset.mcTitle;
    }
  },
  // Kachel „Einstellungen“ führt bei bereitliegendem Update gleich zu halo.spaces
  hook(w, restorers) {
    const btn = w.document.getElementById("settingsButton");
    if (!btn || btn.__mcUpdateHook) {
      return;
    }
    btn.__mcUpdateHook = true;
    const onClick = event => {
      if (!this.pending || event.button) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      openHaloSettings(w);
    };
    btn.addEventListener("click", onClick, true);
    this.mark(w);
    restorers.push(() => {
      btn.removeEventListener("click", onClick, true);
      btn.removeAttribute("mc-update");
      this.unmark(btn);
      delete btn.__mcUpdateHook;
    });
  },
  // „Install Now“: zurückgestelltes Update fortsetzen bzw. gefundenes laden und gleich einspielen
  async installNow() {
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const ID = "mail-cards@sebastian.local";
    const waiting = (await AddonManager.getAllInstalls()).find(i =>
      (i.existingAddon?.id == ID || i.addon?.id == ID) && i.state == AddonManager.STATE_POSTPONED);
    if (waiting) {
      waiting.continuePostponedInstall();
      return true;
    }
    const addon = await AddonManager.getAddonByID(ID);
    if (!addon) {
      return false;
    }
    return new Promise(resolve => {
      addon.findUpdates({
        onUpdateAvailable: (_a, install) => {
          install.addListener({ onInstallPostponed: () => install.continuePostponedInstall() });
          install.install();
          resolve(true);
        },
        onNoUpdateAvailable: () => resolve(false),
        onUpdateFinished: () => {},
      }, AddonManager.UPDATE_WHEN_USER_REQUESTED);
    });
  },
};
