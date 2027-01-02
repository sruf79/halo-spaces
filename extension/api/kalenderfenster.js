/* halo.spaces – Kalender (Teil der Experiment-API mailCards).
 *
 * Methoden von CardEnhancer, ausgelagert aus implementation.js: Schnellfenster
 * (openQuickCreate), Agenda (hookAgendaMonthRange …), Today-Pane
 * (animateTodayPane, syncTodayModes, todayPaneEverywhere …) und Termin-,
 * Erinnerungs- und Übersichtsdialoge (tidyEventDialog, fitAlarmDialog,
 * fitSummaryDialog …). Sie stehen hier in der Klasse EnhancerKalender;
 * implementation.js lädt diese Datei mit loadPart() direkt nach CardEnhancer
 * und hängt die Methoden unverändert an CardEnhancer.prototype an (this ist
 * also weiter der CardEnhancer). Zur Ladezeit nur Namen nutzen, die vorher
 * schon da sind; alles andere erst zur Laufzeit. Reihe „Code: implementation.js
 * in Module zerlegen“ 8/8.
 */

"use strict";

// Grenzen, in die das Schnellfenster passen muss (Bildschirmkoordinaten). Nur unter Wayland das
// Fenster selbst: dort beginnt die Fensterlage bei 0, der Bildschirm (screen.availLeft) nicht, und auf
// einem zweiten Bildschirm landete das Fenster weit weg. Unter X11 (auch XWayland), macOS und Windows der
// Bildschirm: ragt das Programmfenster über dessen Rand, bliebe das Schnellfenster sonst halb draußen
function quickBounds(w, os, protocol = "") {
  if (os == "Linux" && protocol == "wayland") {
    return { left: w.mozInnerScreenX, top: w.mozInnerScreenY, width: w.innerWidth, height: w.innerHeight };
  }
  const s = w.screen;
  return { left: s.availLeft, top: s.availTop, width: s.availWidth, height: s.availHeight };
}

// Fensterprotokoll unter Linux ("wayland", "x11", "xwayland"); sonst und bei Fehlern leer
function windowProtocol() {
  try {
    return Cc["@mozilla.org/gfx/info;1"].getService(Ci.nsIGfxInfo).windowProtocol || "";
  } catch {
    return ""; // gewollt: kein Linux oder Angabe fehlt, dann wie X11 am Bildschirm
  }
}

// Alle Eingaben des Schnellfensters als ein Text (nur die sichtbaren Werte):
// gleich wie beim Öffnen = nichts eingegeben, beim Schließen verworfen. Ein
// neues Feld im Schnellfenster gehört hierher, sonst ginge seine Eingabe
// verloren (tests/logik/schnellfenster.test.mjs)
const QUICK_FIELDS = ["title", "location", "notes", "allDay", "startDate", "startTime", "endDate", "endTime",
  "hasDue", "dueDate", "dueTime", "repeat", "alert", "showAs", "privacy", "priority", "category", "timezone", "calendar",
  "notify", "undisclose", "noCounter"];
function quickFieldState(f) {
  return JSON.stringify(QUICK_FIELDS
    .map(k => (f[k].type == "checkbox" ? f[k].checked : String(f[k].value).trim())));
}

// Titel, sobald Datum oder Uhrzeit von Hand geändert sind: Zeitangaben im Text
// gelten dann nicht mehr, nur die schon übernommene bleibt draußen. last: Text
// und Erkennung (parseNatural) davor, parse: Erkennung für den jetzigen Text
function quickTitle(text, last, parse) {
  const now = text.trim();
  if (!last?.parsed?.start) {
    return now;
  }
  // nur angehängt: erkannter Titel und das Angehängte, wie getippt
  const before = last.text.trim();
  const added = now.startsWith(before) ? now.slice(before.length) : null;
  if (added != null && /^(?:$|[\s,;!?])/.test(added)) {
    return (last.parsed.title + added).trim();
  }
  // sonst die Zeitangabe nur weglassen, wenn es noch dieselbe ist
  const r = parse(now);
  const key = p => JSON.stringify([p.start, p.end, p.allDay, p.duration]);
  return r.start && key(r) == key(last.parsed) ? r.title : now;
}

// Die Felder des Schnellfensters gelten in Thunderbirds Zeitzone, gerechnet wird
// mit Date in der des Rechners: Date mit denselben Feldern wie das
// Thunderbird-Datum dt (schon in der gewünschten Zone) – nicht derselbe
// Zeitpunkt, der zeigte bei abweichender Zone eine andere Uhrzeit
function wallDate(dt) {
  return wallDateAt(dt.year, dt.month, dt.day, dt.hour || 0, dt.minute || 0, dt.second || 0);
}

// Date mit diesen Feldern (Stunde 24 = Folgetag). Gibt es die Uhrzeit am Rechner nicht (seine Umstellung auf
// Sommerzeit), rückt das Date eine Stunde weiter und merkt sich die gemeinte Uhrzeit (wallHM): in der Zone
// von Thunderbird kann es sie geben
function wallDateAt(year, month, day, hour, minute, second = 0) {
  const u = new Date(Date.UTC(year, month, day, hour, minute, second));
  const x = new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds());
  if (x.getHours() != u.getUTCHours() || x.getMinutes() != u.getUTCMinutes()) {
    x.__mcHM = [u.getUTCHours(), u.getUTCMinutes()];
  }
  return x;
}

const wallHM = dt => dt.__mcHM || [dt.getHours(), dt.getMinutes()];

// Uhr der Zone tzid; kennt Intl sie nicht (schwebend, eigene Definition), die des Rechners
const ZONE_CLOCKS = new Map();
function zoneClock(tzid) {
  let clock = ZONE_CLOCKS.get(tzid);
  if (!clock) {
    const opts = { hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" };
    try {
      clock = new Intl.DateTimeFormat("en-US", { ...opts, timeZone: tzid });
    } catch {
      clock = new Intl.DateTimeFormat("en-US", opts);
    }
    ZONE_CLOCKS.set(tzid, clock);
  }
  return clock;
}

// Zeitpunkt (ms) der Wanduhrzeit von dt in der Zone tzid. Doppelte Stunde: die zweite (so speichert sie der
// Kalender), ausfallende Stunde: eine Stunde weiter. Aus zoneShift() stammende Dates behalten ihren Zeitpunkt
function zoneInstant(tzid, dt) {
  if (dt.__mcZone?.tzid == tzid) {
    return dt.__mcZone.ms;
  }
  const [h, min] = wallHM(dt);
  const wall = Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate(), h, min, dt.getSeconds());
  const offset = ms => zoneFields(tzid, ms) - Math.floor(ms / 60000) * 60000;
  const before = offset(wall - 86400000), after = offset(wall + 86400000);
  const hits = [before, after].filter(o => offset(wall - o) == o).map(o => wall - o);
  return hits.length ? Math.max(...hits) : wall - before;
}

// Uhr der Zone zum Zeitpunkt ms, die Felder als UTC-Zahl (auf Minuten)
function zoneFields(tzid, ms) {
  const p = {};
  for (const x of zoneClock(tzid).formatToParts(ms)) {
    p[x.type] = +x.value;
  }
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}

// dt um min echte Minuten weiter, gerechnet nach den Uhren der Zone tzid (nicht nach denen des Rechners);
// mit min = 0 rückt eine Uhrzeit, die es in der Zone nicht gibt, auf die gültige
function zoneShift(tzid, dt, min = 0) {
  const ms = zoneInstant(tzid, dt) + min * 60000;
  const u = new Date(zoneFields(tzid, ms));
  const x = wallDateAt(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes());
  x.__mcZone = { tzid, ms };
  return x;
}

// Schnellfenster: fehlt das Ende oder liegt es nicht nach dem Beginn? Ein Beginn, den es in der Zone nicht gibt
// (Sommerzeit), rückt beim Rechnen auf den Zeitpunkt eine Stunde später: ein nach der Uhr späteres Ende zählt dann
// trotz gleichen Zeitpunkts (02:30–03:30 bleibt bis 03:30)
function quickEndInvalid(tzid, s, e) {
  if (!e) {
    return true;
  }
  const wall = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), ...wallHM(d));
  const diff = zoneInstant(tzid, e) - zoneInstant(tzid, s);
  return diff < 0 || (diff == 0 && wall(e) <= wall(s));
}

// Schnellfenster, zweite Zeile der Aufgabe: Erinnerung und gewählte Priorität, sonst der Platzhalter (N17)
function quickTaskLine(alertText, priority) {
  const set = [alertText, { 1: tr("High priority"), 5: tr("Medium priority"), 9: tr("Low priority") }[priority]].filter(Boolean);
  return set.length ? set.join(" · ") : tr("Add Due Date or Alert");
}

// übernommene Priorität (Thunderbird: 1–4 hoch, 5 mittel, 6–9 niedrig) als Wert des Feldes „Priority“
function quickPriority(prio) {
  const p = +prio || 0;
  return p < 1 || p > 9 ? "0" : p < 5 ? "1" : p == 5 ? "5" : "9";
}

// abgelehnte Aufgabe aus der Zeile „New Task“ im Schnellfenster (from.literal): Titel wie getippt, keine
// Zeiterkennung; Fälligkeit, Priorität und Merkmale der Liste (keep) übernehmen. Sonst false: Titel normal auswerten
function quickRestoreText(panel, f, root, from, dateValue) {
  if (!from.literal) {
    return false;
  }
  panel.__mcParsed = null;
  // (keine Zeiterkennung mehr in diesem Fenster: sie nähme beim Weitertippen die übernommene Fälligkeit wieder weg)
  panel.__mcManualTime = true;
  panel.__mcKeep = from.keep || null;
  // übernommene Priorität (Thunderbird: 1–4 hoch, 5 mittel, 6–9 niedrig) steht im Feld und lässt sich ändern
  f.priority.value = quickPriority(from.keep?.priority);
  if (from.keep?.due) {
    f.hasDue.checked = true;
    root.toggleAttribute("data-due", true);
    f.dueDate.value = dateValue(from.keep.due);
    f.dueTime.value = "";
  }
  return true;
}

// (N19) fremde Zone: Stunde und Minute wörtlich aus dem Zeitfeld – der Weg über das Date des Rechners
// verschiebt Uhrzeiten, die es dort wegen der Zeitumstellung nicht gibt
function quickWallTime(dt, value, use) {
  const m = use && /^(\d\d):(\d\d)$/.exec(value || "");
  if (m) {
    dt.hour = +m[1];
    dt.minute = +m[2];
  }
  return dt;
}

// Eigene Wiederholung „bis Datum“: Thunderbird merkt das Ende als festen Zeitpunkt (gewählter Tag mit der Uhrzeit des
// damaligen Beginns). Wird die Uhrzeit des Beginns danach später gestellt, läge das Ende vor dem letzten Termin und
// er fiele weg – darum gilt das Ende am Tag des Datums mit der Uhrzeit des Beginns, wie er beim Anlegen steht; auch nach
// dem Umschalten von „All Day“ hat das Ende dieselbe Art wie der Beginn (reines Datum bzw. Zeitpunkt)
// zone: Zone, in der das Ende gewählt wurde (bei ganztägigen Terminen steht sie nicht im Beginn)
function quickSerieEnde(info, start, zone = start?.timezone) {
  if (!info || !start) {
    return info;
  }
  for (const r of info.getRecurrenceItems()) {
    if (r.isFinite && !r.isByCount && r.untilDate) {
      const bis = r.untilDate.isDate ? r.untilDate : r.untilDate.getInTimezone(zone);
      const u = start.clone();
      u.resetTo(bis.year, bis.month, bis.day, start.hour, start.minute, start.second, start.timezone);
      u.isDate = start.isDate; // gleiche Art wie der Beginn: Datum bzw. Zeitpunkt
      r.untilDate = u;
    }
  }
  return info;
}

// Kategorien im Schnellfenster: wie viele der Kalender kann (ohne Angabe beliebig viele, 0 = keine)
function quickCatLimit(max) {
  return max === null || max === undefined ? Infinity : Math.max(0, +max || 0);
}

// Klick im Kategorien-Menü (value "" = „None“): neue Liste; null, wenn der Kalender nicht mehr kann
function quickCatPick(now, value, max) {
  if (!value) {
    return [];
  }
  if (max == 1) {
    return now.includes(value) ? [] : [value];
  }
  if (now.includes(value)) {
    return now.filter(x => x != value);
  }
  return now.length < max ? [...now, value] : null;
}

// Teilnehmer im Schnellfenster, ohne Thunderbirds großes Fenster (RSnwM Teil 5). Personen: Teilnehmer ohne den
// Organisator selbst (Thunderbirds Fenster führt ihn als ersten Teilnehmer mit)
const noMailto = id => String(id || "").replace(/^mailto:/i, "").toLowerCase();
function quickInvitees(attendees, organizer) {
  const own = noMailto(organizer?.id);
  return (attendees || []).filter(a => a?.id && noMailto(a.id) != own);
}
// Name einer Person in Feld und Rückfrage: Name, sonst Adresse ohne „mailto:“
function quickPersonName(a) {
  return String(a?.commonName || "").trim() || String(a?.id || "").replace(/^mailto:/i, "");
}
// Versand beim Speichern (designer 22.12.2026, Antwort 1): Rückfrage nur mit Personen, Organisator und
// „Notify attendees“; sonst speichern ohne Senden. Wird Thunderbird beendet, nie senden und nie fragen
function quickInviteStep({ people, organizer, notify, quitting }) {
  return people > 0 && !!organizer && !!notify && !quitting ? "ask" : "none";
}
// Rückfrage eines neuen Termins, Einzahl mit dem Namen, Mehrzahl mit der Zahl
function quickInviteQuestion(people) {
  return people.length == 1
    ? tr("Send invitation to {name}?", { name: quickPersonName(people[0]) })
    : tr("Send invitation to {n} people?", { n: people.length });
}
// Antwort der Rückfrage (Knopf wie confirmEx: 0 „Send“, 1 „Cancel“/Escape, 2 „Don’t Send“): „Cancel“ speichert nichts
// und sendet nichts (zurück ins Schnellfenster mit allen Eingaben)
function quickInviteAnswer(button) {
  if (button === 0) {
    return { save: true, send: true };
  }
  return button === 2 ? { save: true, send: false } : { save: false, send: false };
}
// Zeiten aus Thunderbirds Fenster „Invite Attendees“ zurück in die Felder (start/end mit year, month, day, hour,
// minute, isDate, schon in der Zone der Felder). Ganztägig bekommt es das Ende als Folgetag, zieht beim Öffnen einen
// Tag ab und liefert den letzten Tag zurück (calendar-event-dialog-attendees.js), so wie die Felder ihn zeigen
// (eintägig: Ende = Beginn)
function quickInviteTimes(start, end) {
  if (start.isDate) {
    const s = new Date(start.year, start.month, start.day);
    const e = end ? new Date(end.year, end.month, end.day) : s;
    return { allDay: true, start: s, end: e < s ? s : e };
  }
  return { allDay: false, start: wallDate(start), end: wallDate(end || start) };
}
// Kalender auf einem Server, der selbst einlädt (RFC 6638; dieselbe Bedingung wie Thunderbirds adaptScheduleAgent)
function quickServerInvites(calendar) {
  return calendar?.type == "caldav" && !!calendar.getProperty?.("capabilities.autoschedule.supported");
}
// Wird nicht gesendet („Don’t Send“, „Notify attendees“ aus, kein Absender, Thunderbird wird beendet), darf auch der
// Server nicht einladen: SCHEDULE-AGENT=CLIENT an jedem Teilnehmer außer dem Organisator, wie Thunderbirds
// adaptScheduleAgent bei „E-Mail-Einladungen bevorzugen“ (überschreibt nur SERVER oder nichts, z. B. nie NONE).
// Danach stimmt auch der Hinweis „This calendar can’t send invitations.“. Rückgabe: Zahl der gesetzten Teilnehmer
function quickHoldServerInvites(item, { serverInvites, send }) {
  if (!serverInvites || send || !item) {
    return 0;
  }
  const own = noMailto(item.organizer?.id);
  let n = 0;
  for (const a of item.getAttendees()) {
    const agent = a.getProperty("SCHEDULE-AGENT");
    if ((own && noMailto(a.id) == own) || (agent && agent != "SERVER")) {
      continue;
    }
    a.setProperty("SCHEDULE-AGENT", "CLIENT");
    a.deleteProperty("SCHEDULE-STATUS");
    a.deleteProperty("SCHEDULE-FORCE-SEND");
    n++;
  }
  return n;
}
// adaptScheduleAgent steht in neueren Versionen unter cal.itip, in ESR 153 noch als Funktion im Hauptfenster
// (calendar-dialog-utils.js); fehlt der Aufruf, erfährt der Server nicht, dass Thunderbird selbst sendet, und bei
// „E-Mail-Einladungen bevorzugen“ käme die Einladung doppelt (Server und E-Mail)
function quickScheduleAgentFn(itip, win) {
  if (typeof itip?.adaptScheduleAgent == "function") {
    return item => itip.adaptScheduleAgent(item);
  }
  return typeof win?.adaptScheduleAgent == "function" ? item => win.adaptScheduleAgent(item) : null;
}
// Organisator für den gewählten Kalender: der aus der Teilnehmerwahl; anderer Kalender gewählt, dessen Adresse und
// Name (wie Thunderbirds Fenster); hatte der Kalender beim Wählen keinen Absender, einer aus dem jetzigen Kalender
// (make: neuer Teilnehmer), sonst bliebe der Hinweis „can’t send“ stehen. Ohne Adresse beim Kalender: der bisherige
function quickOrganizerFor(current, calId, calCN, make) {
  if (!calId || (current && noMailto(calId) == noMailto(current.id))) {
    return current || null;
  }
  const o = current ? current.clone() : make();
  o.id = String(calId).replace(/^mailto:/i, "");
  o.commonName = calCN || "";
  if (!current) {
    o.isOrganizer = true;
  }
  return o;
}
// Teilnehmer zum Organisator: stand der bisherige Organisator als Teilnehmer drin (Thunderbirds Fenster führt ihn als
// ersten mit), steht dort jetzt der neue (gleiche Rolle und Zusage); steht der neue schon drin, fällt der alte weg.
// Sonst bekäme nach einem Kalenderwechsel die eigene alte Adresse die Einladung
function quickSwapOrganizer(attendees, before, after) {
  const list = [...(attendees || [])];
  const old = noMailto(before?.id), neu = noMailto(after?.id);
  if (!old || !neu || old == neu) {
    return list;
  }
  const hasNew = list.some(a => noMailto(a?.id) == neu);
  const out = [];
  for (const a of list) {
    if (noMailto(a?.id) != old) {
      out.push(a);
    } else if (!hasNew) {
      const c = a.clone();
      c.id = after.id;
      c.commonName = after.commonName || "";
      out.push(c);
    }
  }
  return out;
}
// Zeiten aus „Invite Attendees“ zurück, in der Zone nach der neuen Art des Termins (zoneFor(allDay)): wird „All day“ erst
// dort abgewählt, gilt schon die gewählte Zone, nicht die eigene des bisher ganztägigen Termins (sonst um den
// Zonenunterschied verschoben)
function quickInviteBack(start, end, zoneFor) {
  const zone = start.isDate ? null : zoneFor(false);
  return quickInviteTimes(zone ? start.getInTimezone(zone) : start, zone ? end.getInTimezone(zone) : end);
}
// Thunderbirds Fenster „Invite Attendees“ (modal; eigene Funktion: der Test ersetzt sie, Marionette schlösse es selbst)
var quickAttendeesDialog = (w, args) => w.openDialog("chrome://calendar/content/calendar-event-dialog-attendees.xhtml",
  "_blank", "chrome,titlebar,modal,resizable,centerscreen", args);
// Rückfrage vor dem Versand (Karte wie die übrigen Rückfragen); Ergebnis wie confirmEx: 0 „Send“, 1 „Cancel“,
// 2 „Don’t Send“ (eigene Funktion: der Test ersetzt sie, Marionette schlösse den Dialog selbst)
var confirmInvite = async (win, question, text) => {
  const P = Services.prompt;
  const flags = P.BUTTON_POS_0 * P.BUTTON_TITLE_IS_STRING + P.BUTTON_POS_1 * P.BUTTON_TITLE_CANCEL +
    P.BUTTON_POS_2 * P.BUTTON_TITLE_IS_STRING + P.BUTTON_POS_0_DEFAULT;
  const result = await P.asyncConfirmEx(win.browsingContext.top, P.MODAL_TYPE_WINDOW, question, text, flags,
    tr("Send"), null, tr("Don’t Send"), null, false);
  return result.getProperty("buttonNumClicked");
};
// Speichern des Schnellfensters samt Einladungen (eigene Funktion, damit die Logik-Tests es mit Attrappen prüfen).
// Einladungen nie still (designer 22.12.2026): mit Teilnehmern und „Notify attendees“ vorher fragen. Die Art
// des Versands geht immer ausdrücklich mit, sonst fragte Thunderbird zusätzlich selbst (Rückfall „USER“).
// Rückgabe false bei „Cancel“ (nichts gespeichert, nichts gesendet), sonst true. unasked: gespeichert, aber die
// Rückfrage ging nicht auf und niemand wurde eingeladen
async function quickSaveItem(w, item, calendar, { event, itip, unasked }) {
  const people = event ? quickInvitees(item.getAttendees(), item.organizer) : [];
  const step = quickInviteStep({
    people: people.length, organizer: item.organizer,
    notify: item.getProperty("X-MOZ-SEND-INVITATIONS") == "TRUE",
    quitting: Services.startup.shuttingDown || w.closed,
  });
  let send = false, failed = false;
  if (step == "ask") {
    let button = 2;
    try {
      button = await confirmInvite(w, quickInviteQuestion(people), people.map(quickPersonName).join(", "));
    } catch (e) {
      // Rückfrage nicht möglich: speichern, aber nichts senden (und es unten sagen)
      failed = true;
      log("quick create invite prompt error", String(e).slice(0, 160));
    }
    const answer = quickInviteAnswer(button);
    if (!answer.save) {
      return false;
    }
    send = answer.send;
  }
  quickScheduleAgentFn(itip, w)?.(item); // (wie Thunderbirds onCommandSave; ESR 153: im Hauptfenster)
  // Server, die selbst einladen: ohne Versand auch dort keine Einladung (sonst ginge sie trotz „Don’t Send“,
  // ausgeschaltetem „Notify attendees“ oder fehlendem Absender hinaus)
  quickHoldServerInvites(item, { serverInvites: quickServerInvites(calendar), send });
  await w.doTransaction("add", item, calendar, null, null,
    { responseMode: send ? Ci.calIItipItem.AUTO : Ci.calIItipItem.NONE });
  if (failed) {
    unasked?.();
  }
  return true;
}

// Zeile „Time Zone“ im Schnellfenster (Einstellungen › Calendar „Time zone support“). Ohne eigene Wahl
// gilt Thunderbirds gemerktes Häkchen „Show Time Zones“ aus dem großen Termin-Fenster, sonst aus
const TIMEZONE_PREF = "extensions.mailcards.timezoneSupport";
function timezoneSupport() {
  if (Services.prefs.prefHasUserValue(TIMEZONE_PREF)) {
    return Services.prefs.getBoolPref(TIMEZONE_PREF, false);
  }
  try {
    // Thunderbird setzt das Häkchen als Attribut ohne Wert: gemerkt ist dann "", nach dem Entfernen
    // "-moz-missing\n"; nie angefasst = kein Eintrag
    const url = "chrome://calendar/content/calendar-event-dialog.xhtml";
    return Services.xulStore.hasValue(url, "cmd_timezone", "checked") && Services.xulStore.getValue(url, "cmd_timezone", "checked") != "-moz-missing\n";
  } catch {
    return false; // gewollt: Speicher nicht lesbar, es gilt „aus“
  }
}

// Today-Pane: welcher Termin von heute soll sichtbar sein (UOovA, designer 23.12.2026)? Der laufende, sonst der
// nächste, sonst (alles vorbei) der letzte mit Uhrzeit; ganztägige zählen nicht. list: Termine von heute in der
// Reihenfolge der Liste als { allDay, end } (end in ms); Rückgabe: Stelle in list oder -1 (nur ganztägige, keine)
function agendaNowIndex(list, now) {
  let last = -1;
  for (let i = 0; i < list.length; i++) {
    if (list[i].allDay) {
      continue;
    }
    if (list[i].end > now) {
      return i;
    }
    last = i;
  }
  return last;
}

// Today-Pane: Datum bleibt oben stehen, der nächste Tag schiebt es hinaus (legt die Schiebelogik fest, auch für den
// Monatsnamen der Monatsansicht). Das Datum klebt per position: sticky in der ersten Zeile des Tages; damit es bis zum
// Ende des Tages mitgeht, reicht diese Zeile unsichtbar bis zur Unterkante der letzten Zeile des Tages (CSS
// --mc-day-rest, mit gleich großem negativem Rand: nichts verschiebt sich). Hier nur, wie weit: je Zeile (in
// Reihenfolge) { head: Zeile zeigt das Datum, bottom: Unterkante, rest: jetziger Wert } → neuer Wert je Zeile, 0 für
// alle ohne Datum und für Tage mit nur einer Zeile
function agendaDayRests(rows) {
  const out = rows.map(() => 0);
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].head) {
      continue;
    }
    let j = i;
    while (j + 1 < rows.length && !rows[j + 1].head) {
      j++;
    }
    if (j > i) {
      const own = rows[i].bottom - (rows[i].rest || 0);
      out[i] = Math.max(0, Math.round((rows[j].bottom - own) * 100) / 100);
    }
  }
  return out;
}

// Vor welchem Eintrag einer Tagesliste der vorläufige Termin steht: vor dem ersten mit Uhrzeit,
// der nicht als Leiste in einer Spur liegt (mehrtägige stehen oben, auch mit Uhrzeit)
function ghostBefore(items) {
  return [...(items || [])].find(x => {
    if (x.hasAttribute?.("data-mc-lane")) {
      return false;
    }
    const occ = x.firstElementChild?.occurrence;
    return occ && !(occ.startDate || occ.entryDate)?.isDate;
  }) || null;
}

// Senkrechte Lage des Schnellfensters neben dem vorläufigen Termin (Bildschirmpunkte): wie Apple Kalender
// sitzt die Spitze auf der Mitte der Titelzeile, der obere Fensterrand also bei Mitte des Termins − Rand (--mc-rim)
// − Mitte der Titelzeile (ab Oberkante der Karte); ohne bekannte Titelmitte senkrecht mittig wie zuvor
// (geschätzte Titelmitte bis zum ersten Messen: Innenabstand 12 + Umschalter 30 + Abstand 8 + halbe Titelzeile 23)
const QUICK_TITLE_MID = 73;
function quickSideY(cellMid, height, rim, titleMid) {
  return titleMid > 0 ? cellMid - rim - titleMid : cellMid - height / 2;
}

// Nach dem Aufklappen: wächst nach unten; passt das größere Fenster unten nicht mehr, rückt es um das Fehlende
// nach oben, höchstens bis zur Oberkante
function quickGrowY(y, height, top, bottom) {
  return y + height > bottom ? Math.max(top, bottom - height) : y;
}

// Senkrechte Lage beim Öffnen, wenn unten Platz für eine größere Höhe (room, Linux: aufgeklappt) frei bleiben soll:
// zuerst mit room in den Rahmen (spanY(size) → [oben, unten]); hebt das Freihalten das Fenster so weit, dass die
// Spitze (am Rand edge vor den Ecken begrenzt) den Termin (cellMid) nicht mehr erreicht, nur so weit oben, dass sie
// ihn noch erreicht, und dann mit der eigenen Höhe in den Rahmen (Aufklappen rückt danach nach, quickGrowY)
function quickRoomY(y, height, room, spanY, cellMid, rim, edge) {
  const fit = (v, size, lo, hi) => (hi - lo >= size ? Math.max(lo, Math.min(v, hi - size)) : lo);
  const held = fit(y, room, ...spanY(room));
  if (room <= height) {
    return held;
  }
  return fit(Math.max(held, cellMid - height + rim + edge), height, ...spanY(height));
}

// Liegt der Tag des Beginns („JJJJ-MM-TT“) nach dem letzten Tag der eigenen Wiederholung (in der Zone, in der ihr Ende
// gewählt wurde)? Dann gäbe es nur den ersten Termin
function quickSerieVorbei(info, day, zone) {
  return !!info?.getRecurrenceItems().some(r => {
    if (!r.isFinite || r.isByCount || !r.untilDate) {
      return false;
    }
    const bis = r.untilDate.isDate ? r.untilDate : r.untilDate.getInTimezone(zone);
    return [bis.year, bis.month + 1, bis.day].map(n => String(n).padStart(2, "0")).join("-") < day;
  });
}

// Voller Tag: so weit muss die Liste des Tages rollen, damit der vorläufige Termin ganz zu sehen ist
// (0: schon sichtbar; höher als die Liste: bis zu seiner Oberkante)
function ghostScrollBy(ghost, box) {
  return ghost.bottom > box.bottom + 0.5 ? Math.ceil(Math.min(ghost.bottom - box.bottom, ghost.top - box.top)) : 0;
}

// Neuer Termin bzw. neue Aufgabe vom Kalender abgelehnt (z. B. Schreibrecht auf
// dem Server entzogen; Thunderbird sagt bei Kalendern mit Zwischenspeicher
// nichts): Hinweis unten im Hauptfenster. edit (wenn die Eingabe nicht schon
// wieder offen ist): Knopf „Edit“, er holt sie zurück; gibt er false zurück,
// bleibt der Hinweis stehen. label: anderer Text. Ergebnis: Funktion, die den Hinweis entfernt
let saveFailedCount = 0;
const saveFailedNotes = new Set();
function showSaveFailed(w, title, calendar, edit = null,
  label = tr("“{title}” couldn’t be saved to “{calendar}”.", { title, calendar: calendar.name })) {
  const box = w.specialTabs.msgNotificationBar;
  let gone = false, note = null;
  const remove = () => {
    gone = true;
    saveFailedNotes.delete(remove);
    if (note?.isConnected && !w.closed) {
      box.removeNotification(note, true);
    }
  };
  saveFailedNotes.add(remove);
  const buttons = edit ? [{ label: tr("Edit"), accessKey: "", callback: () => {
    if (edit() !== false) {
      remove();
    }
    return true; // (entfernt ist er schon, ohne Animation)
  } }] : [];
  // (je Ablehnung ein eigener Hinweis: jeder hält seine Eingabe)
  Promise.resolve(box.appendNotification(`mc-save-failed-${++saveFailedCount}`, {
    label,
    priority: box.PRIORITY_WARNING_HIGH,
    eventCallback: what => what == "removed" && saveFailedNotes.delete(remove),
  }, buttons)).then(n => {
    note = n;
    if (gone) {
      box.removeNotification(note, true);
    }
  }).catch(e => log("save failed note error", String(e).slice(0, 160)));
  return remove;
}

class EnhancerKalender {
  // ---------------------------------------------------------------------------
  // Schnellfenster „Neuer Termin / Neue Aufgabe“ wie in Apple Kalender: ein
  // Fenster für alle Wege (Doppelklick, Rechtsklick › New Event, „+“), zu mit
  // den wichtigsten Feldern, ein Klick auf die Datumszeile klappt es auf. Keine
  // Knöpfe Cancel/Add: Schließen (Klick daneben, Esc, Eingabetaste im Titel)
  // legt an, ohne jede Eingabe verwirft es; „Delete“ unten links verwirft immer. Gespeichert wird über Thunderbirds
  // eigene Transaktion (damit „Rückgängig“ funktioniert).
  // ---------------------------------------------------------------------------
  // preset (Doppelklick im Kalender): { start: Date, allDay, at: {x, y} (Bildschirm), calendar }
  // restore: abgelehnte Eingabe wieder zeigen (panel.__mcEntered bzw. nur { values: { title } })
  openQuickCreate(w, mode = "event", anchor = null, preset = null, restore = null) {
    const d = w.document;
    const X = "http://www.w3.org/1999/xhtml";
    let cal, CalEvent, CalTodo, CalAlarm, CalRecurrenceInfo;
    try {
      ({ cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs"));
      ({ CalEvent } = ChromeUtils.importESModule("resource:///modules/CalEvent.sys.mjs"));
      ({ CalTodo } = ChromeUtils.importESModule("resource:///modules/CalTodo.sys.mjs"));
      ({ CalAlarm } = ChromeUtils.importESModule("resource:///modules/CalAlarm.sys.mjs"));
      ({ CalRecurrenceInfo } = ChromeUtils.importESModule("resource:///modules/CalRecurrenceInfo.sys.mjs"));
    } catch (e) {
      log("quick create import error", String(e).slice(0, 160));
      w.goDoCommand(mode == "task" ? "calendar_new_todo_command" : "calendar_new_event_command");
      return;
    }
    const el = (tag, props = {}, ...kids) => {
      const node = d.createElementNS(X, tag);
      for (const [k, v] of Object.entries(props)) {
        if (k == "class") {
          node.className = v;
        } else if (k in node && typeof v != "string") {
          node[k] = v;
        } else {
          node.setAttribute(k, v);
        }
      }
      node.append(...kids);
      return node;
    };
    const pad = n => String(n).padStart(2, "0");
    // Platz um die Karte mit Spitze (--mc-rim, CSS): das Fenster ist rundum so
    // viel größer, --mc-tip-x/-y zählen ab der Karte
    const rimOf = () => parseFloat(w.getComputedStyle(panel).getPropertyValue("--mc-rim")) || 0;
    const dateValue = dt => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
    const timeValue = dt => wallHM(dt).map(pad).join(":");
    const parse = (dateStr, timeStr) => {
      const [y, m, day] = (dateStr || "").split("-").map(Number);
      const [hh, mm] = (timeStr || "00:00").split(":").map(Number);
      return y ? wallDateAt(y, m - 1, day, hh || 0, mm || 0) : null;
    };
    // Dauer als echte Dauer rechnen (wie Apple Kalender): „2 Stunden“ bleiben auch über
    // die Zeitumstellung zwei echte Stunden – nach den Uhren der Zone, in der die Felder
    // gelten (Thunderbirds bzw. die gewählte), nicht nach denen des Rechners. Weil die
    // Felder nur Wanduhrzeit zeigen, merkt sich jedes Feldpaar den genauen Zeitpunkt
    // (die doppelte Stunde wäre sonst mehrdeutig) und nutzt ihn, solange die Felder passen
    const fieldZone = () => (panel?.__mcZoneId || (() => cal.dtz.defaultTimezone.tzid))();
    const instant = dt => zoneInstant(fieldZone(), dt);
    const plusMinutes = (dt, min) => zoneShift(fieldZone(), dt, min);
    const setWhen = (di, ti, dt) => {
      di.value = dateValue(dt);
      ti.value = timeValue(dt);
      di.__mcExact = dt;
    };
    const when = (di, ti, time = ti.value) => {
      const x = di.__mcExact;
      return x && dateValue(x) == di.value && timeValue(x) == time ? x : parse(di.value, time);
    };
    // jetzt, nach der Uhr in Thunderbirds Zeitzone (Vorbelegung, „morgen“)
    const zoneNow = () => wallDate(cal.dtz.jsDateToDateTime(new Date()).getInTimezone(cal.dtz.defaultTimezone));
    const fmtDate = systemDateFormat();
    // wie die Zeitfelder (timeSegEdit) nach dem Uhrzeitformat des Systems,
    // sonst zu „02:00 PM“ und aufgeklappt „14:00“
    const fmtTime = new Services.intl.DateTimeFormat(undefined, { timeStyle: "short" });
    // Uhrzeit anzeigen (an einem Tag ohne Umstellung, sonst zeigte eine am Rechner ausfallende Uhrzeit verschoben)
    const clockText = dt => fmtTime.format(new Date(2000, 0, 1, ...wallHM(dt)));
    const toCal = (js, dateOnly, zone = cal.dtz.defaultTimezone) => {
      // Stunde und Minute wörtlich: am Rechner kann es die Uhrzeit nicht geben (wallDateAt)
      const dt = quickWallTime(cal.dtz.jsDateToDateTime(js, zone), timeValue(js), !dateOnly);
      if (dateOnly) {
        dt.isDate = true;
      }
      return dt;
    };

    let panel = d.getElementById("mcQuickPanel");
    if (!panel) {
      panel = d.createXULElement("panel");
      panel.id = "mcQuickPanel";
      panel.setAttribute("type", "arrow");
      const f = {};
      f.segEvent = el("button", { type: "button", "data-mode": "event" }, tr("Event"));
      f.segTask = el("button", { type: "button", "data-mode": "task" }, tr("Task"));
      f.title = el("input", { class: "mc-qc-title", type: "text" });
      f.line1 = el("div", { class: "mc-qc-line1" });
      f.line2 = el("div", { class: "mc-qc-line2" });
      f.summary = el("div", { class: "mc-qc-summary", tabindex: "0", role: "button", "aria-expanded": "false" }, f.line1, f.line2);
      f.allDay = el("input", { type: "checkbox" });
      f.startDate = el("input", { type: "date" });
      f.startTime = el("input", { type: "time" });
      f.endDate = el("input", { type: "date" });
      f.endTime = el("input", { type: "time" });
      f.hasDue = el("input", { type: "checkbox" });
      f.dueDate = el("input", { type: "date" });
      f.dueTime = el("input", { type: "time" });
      // Fälligkeit ohne Uhrzeit: statt des Zeitfelds grau „Add Time“ (designer 25.12.2026)
      f.addTime = el("button", { type: "button", class: "mc-qc-addtime" }, tr("Add Time"));
      const options = (pairs) => pairs.map(([v, label]) => el("option", { value: v }, label));
      f.repeat = el("select", {}, ...options([
        ["", tr("Never")], ["DAILY", tr("Every Day")], ["WEEKLY", tr("Every Week")],
        ["MONTHLY", tr("Every Month")], ["YEARLY", tr("Every Year")], ["CUSTOM", tr("Custom…")],
      ]));
      // Erinnerung wie das Menü von Apple Kalender (Board RSn_4, Punkt 1): None bis 2 days before,
      // Trennlinie, „Custom…“
      f.alert = el("select", {}, ...options([
        ["", tr("None")], ["PT0M", tr("At time of event")], ["PT5M", tr("5 minutes before")],
        ["PT10M", tr("10 minutes before")], ["PT15M", tr("15 minutes before")], ["PT30M", tr("30 minutes before")],
        ["PT1H", tr("1 hour before")], ["PT2H", tr("2 hours before")], ["P1D", tr("1 day before")],
        ["P2D", tr("2 days before")],
      ]), el("hr"), ...options([["CUSTOM", tr("Custom…")]]));
      f.showAs = el("select", {}, ...options([["OPAQUE", tr("Busy")], ["TRANSPARENT", tr("Free")]]));
      // Sichtbarkeit aus Thunderbirds großem Fenster (CLASS), aufgeklappt unter „Show As“
      f.privacy = el("select", {}, ...options([["PUBLIC", tr("Public")], ["PRIVATE", tr("Private")], ["CONFIDENTIAL", tr("Confidential")]]));
      // Priorität aus Thunderbirds großem Fenster (PRIORITY 0/9/5/1), nur bei Aufgaben
      f.priority = el("select", {}, ...options([["0", tr("None|priority")], ["9", tr("Low")], ["5", tr("Medium")], ["1", tr("High")]]));
      // Zeitzone (N19): Liste füllt fillZones beim Öffnen
      f.timezone = el("select", {});
      const row = (label, cls, ...ctrls) => el("div", { class: `mc-qc-row ${cls || ""}` }, el("label", {}, label), el("div", { class: "mc-qc-ctrl" }, ...ctrls));
      f.details = el("div", { class: "mc-qc-details" },
        row(tr("All Day"), "mc-ev", f.allDay),
        row(tr("Starts"), "mc-ev", f.startDate, f.startTime),
        row(tr("Ends"), "mc-ev", f.endDate, f.endTime),
        row(tr("Time Zone"), "mc-ev mc-tz", f.timezone),
        row(tr("Due"), "mc-td", f.hasDue, f.dueDate, f.dueTime, f.addTime),
        row(tr("Repeat"), "mc-ev", f.repeat),
        row(tr("Alert"), "", f.alert),
        row(tr("Show As"), "mc-ev", f.showAs),
        row(tr("Privacy"), "", f.privacy),
        row(tr("Priority"), "mc-td", f.priority),
      );
      f.time = el("div", { class: "mc-qc-time mc-qc-card" }, f.summary, f.details);
      f.main = el("div", { class: "mc-qc-main" }, el("div", { class: "mc-qc-card mc-qc-titlecard" }, f.title), f.time);
      f.location = el("input", { class: "mc-qc-card mc-qc-field mc-ev-only", type: "text", placeholder: tr("Add Location") });
      f.invitees = el("button", { type: "button", class: "mc-qc-card mc-qc-field mc-qc-placeholder mc-ev-only" }, tr("Add Invitees…"));
      // Einladungs-Einstellungen unter „Add Invitees…“, nur mit Teilnehmern (designer 20.12.2026, Punkt 1 c)
      f.notify = el("input", { type: "checkbox" });
      f.undisclose = el("input", { type: "checkbox" });
      f.noCounter = el("input", { type: "checkbox" });
      f.inviteNote = el("div", { class: "mc-qc-invnote" }, tr("This calendar can’t send invitations."));
      const option = (input, label) => el("label", { class: "mc-qc-invopt" }, input, el("span", {}, label));
      f.inviteOpts = el("div", { class: "mc-qc-card mc-qc-invopts mc-ev-only" },
        option(f.notify, tr("Notify attendees")), option(f.undisclose, tr("Separate invitation per attendee")),
        option(f.noCounter, tr("Disallow counter proposals")), f.inviteNote);
      f.calendar = el("select", { class: "mc-qc-calsel" });
      f.calCard = el("div", { class: "mc-qc-card mc-qc-field mc-qc-calcard" }, f.calendar);
      // Kategorien: Karte unter der Kalenderwahl, nur aufgeklappt. Der Wert liegt als Text in einem versteckten
      // Feld (Form wie Thunderbirds Einstellung, Komma im Namen als „\,“): so zählt er über QUICK_FIELDS als
      // Eingabe und kommt nach einer Ablehnung zurück
      f.category = el("input", { type: "hidden" });
      f.catText = el("span", { class: "mc-qc-cattext" });
      f.catBtn = el("button", { type: "button", class: "mc-qc-catsel", "aria-haspopup": "menu" }, f.catText);
      f.catCard = el("div", { class: "mc-qc-card mc-qc-field mc-qc-catcard" }, f.catBtn, f.category);
      f.notes = el("textarea", { class: "mc-qc-card mc-qc-field", rows: "2", placeholder: tr("Add Notes or URL") });
      // unten links nur „Delete“ als grauer Textknopf, kein Hauptknopf (G15)
      f.del = el("button", { type: "button", class: "mc-qc-btn mc-qc-delete" }, tr("Delete"));
      const root = el("div", { class: "mc-qc" },
        el("div", { class: "mc-qc-seg" }, f.segEvent, f.segTask),
        f.main, f.location, f.invitees, f.inviteOpts, f.calCard, f.catCard, f.notes,
        el("div", { class: "mc-qc-footer" }, f.del),
      );
      panel.append(root);
      (d.getElementById("mainPopupSet") || d.documentElement).append(panel);
      panel.__mc = f;
      this.restorers.push(() => {
        // (beim Entladen nichts mehr anlegen)
        panel.__mcDone = true;
        panel.remove();
        saveFailedNotes.forEach(remove => remove());
      });

      // --- Verhalten ---
      const state = { mode: "event" };
      panel.__mcState = state;
      const writable = c => {
        try {
          return cal.acl.isCalendarWritable(c) && cal.acl.userCanAddItemsToCalendar(c);
        } catch {
          return !c.readOnly;
        }
      };
      const calendars = () => cal.manager.getCalendars().filter(c =>
        writable(c) && !c.getProperty("disabled") &&
        (state.mode == "task" ? c.getProperty("capabilities.tasks.supported") !== false
          : c.getProperty("capabilities.events.supported") !== false));
      const color = c => calendarColor(c, "#8E8E93");
      const fillCalendars = () => {
        const list = calendars();
        const current = f.calendar.value;
        f.calendar.replaceChildren(...list.map(c => el("option", { value: c.id }, c.name)));
        let def = null;
        try {
          def = w.getSelectedCalendar?.();
        } catch {} // gewollt: kein gewählter Kalender, der erste gilt
        f.calendar.value = list.some(c => c.id == current) ? current : (list.some(c => c.id == def?.id) ? def.id : list[0]?.id || "");
        // kein passender Kalender (z. B. keiner kann Aufgaben): sagen statt still nichts tun
        if (!list.length) {
          f.calendar.replaceChildren(el("option", { value: "" },
            state.mode == "task" ? tr("No calendar for tasks") : tr("No writable calendar")));
        }
        updateColor();
        updatePrivacy();
        updateCategory();
        updateInvite();
      };
      const selectedCalendar = () => cal.manager.getCalendarById(f.calendar.value);
      // Zeitzone: eigene Zone, zuletzt benutzte, „Other…“ (Thunderbirds Auswahl). Die Felder Starts/Ends
      // gelten in der gewählten Zone; ohne „Time zone support“ und bei ganztägigen Terminen in der eigenen
      const zones = new Map();
      const addZone = z => {
        if (z && !zones.has(z.tzid)) {
          zones.set(z.tzid, z);
          f.timezone.insertBefore(el("option", { value: z.tzid }, z.displayName), f.timezone.querySelector("hr"));
        }
        return z;
      };
      const eventZone = (allDay = f.allDay.checked) => (root.hasAttribute("data-tz") && !allDay && zones.get(f.timezone.value)) || cal.dtz.defaultTimezone;
      panel.__mcZoneId = () => eventZone().tzid;
      // Sichtbarkeit nur, soweit der Kalender sie kann (wie Thunderbirds Fenster)
      const updatePrivacy = () => {
        const c = selectedCalendar();
        const supported = c?.getProperty("capabilities.privacy.supported") !== false;
        const values = supported ? c?.getProperty("capabilities.privacy.values") : null;
        for (const o of f.privacy.options) {
          o.hidden = Array.isArray(values) && !values.includes(o.value);
        }
        if (!supported || f.privacy.selectedOptions[0]?.hidden) {
          f.privacy.value = "PUBLIC";
        }
        f.privacy.disabled = !supported;
        f.priority.disabled = c?.getProperty("capabilities.priority.supported") === false;
        if (f.priority.disabled) {
          f.priority.value = "0";
        }
      };
      // Kategorien nur, soweit der Kalender sie kann (wie Thunderbirds Fenster: ohne Angabe beliebig viele,
      // 0 = keine, dann fehlt die Karte)
      const catMax = () => {
        return quickCatLimit(selectedCalendar()?.getProperty("capabilities.categories.maxCount"));
      };
      const catList = () => cal.category.stringToArray(f.category.value).slice(0, catMax());
      const updateCategory = () => {
        const list = catList();
        f.category.value = cal.category.arrayToString(list);
        root.toggleAttribute("data-nocat", catMax() == 0);
        f.catText.textContent = list.length ? list.join(", ") : tr("Add Category");
        f.catBtn.toggleAttribute("data-empty", !list.length);
      };
      // Teilnehmer: das Feld zeigt die Namen, darunter die Einladungs-Einstellungen. Senden kann nur ein Kalender mit
      // E-Mail-Identität (dann gibt es einen Organisator); sonst bleiben die Teilnehmer, und die Karte sagt es
      const inviteOrganizer = () => {
        const att = panel.__mcAtt;
        if (!att?.attendees?.length) {
          return null;
        }
        // anderer Kalender gewählt: Organisator wie in Thunderbirds Fenster nachziehen; hatte der Kalender beim
        // Wählen keinen Absender, aus dem jetzigen bilden
        const c = selectedCalendar();
        const make = () => new (ChromeUtils.importESModule("resource:///modules/CalAttendee.sys.mjs").CalAttendee)();
        try {
          return quickOrganizerFor(att.organizer, c?.getProperty("organizerId"), c?.getProperty("organizerCN"), make);
        } catch (e) {
          log("quick create organizer error", String(e).slice(0, 160));
          return att.organizer || null;
        }
      };
      // Teilnehmer zum jetzigen Kalender: eigene alte Adresse nach einem Kalenderwechsel durch die neue ersetzt
      const inviteList = () => {
        const att = panel.__mcAtt;
        const organizer = inviteOrganizer();
        return { organizer, attendees: quickSwapOrganizer(att?.attendees, att?.organizer, organizer) };
      };
      const updateInvite = () => {
        const att = inviteList();
        const people = quickInvitees(att.attendees, att.organizer);
        root.toggleAttribute("data-invitees", people.length > 0);
        f.invitees.textContent = people.length ? people.map(quickPersonName).join(", ") : tr("Add Invitees…");
        f.invitees.classList.toggle("mc-qc-placeholder", !people.length);
        const can = !!(att.organizer && selectedCalendar()?.getProperty("imip.identity"));
        f.notify.disabled = !can;
        f.notify.checked = can && !!panel.__mcNotifyWant;
        f.undisclose.disabled = !f.notify.checked;
        f.inviteNote.hidden = can || !people.length;
      };
      panel.__mcUpdateInvite = updateInvite;
      f.notify.addEventListener("change", () => {
        panel.__mcNotifyWant = f.notify.checked;
        updateInvite();
      });
      const updateColor = () => {
        root.style.setProperty("--mc-qc-color", color(selectedCalendar()));
        panel.__mcGhost?.style.setProperty("--mc-ghost-color", color(selectedCalendar()));
      };
      const updateSummary = () => {
        root.toggleAttribute("data-due-notime", !f.dueTime.value);
        if (state.mode == "task") {
          // Erinnerung braucht eine Fälligkeit (sonst ginge sie beim Anlegen verloren)
          if (f.alert.value && !f.hasDue.checked) {
            f.hasDue.checked = true;
            root.toggleAttribute("data-due", true);
          }
          const due = f.hasDue.checked ? parse(f.dueDate.value, f.dueTime.value) : null;
          f.line1.textContent = due ? `${tr("Due")} ${fmtDate.format(due)}${f.dueTime.value ? ` ${clockText(due)}` : ""}` : tr("No Due Date");
          f.line2.textContent = quickTaskLine(f.alert.value ? chosen(f.alert) : "", f.priority.disabled ? "0" : f.priority.value);
          return;
        }
        const s = parse(f.startDate.value, f.startTime.value);
        const e = parse(f.endDate.value, f.endTime.value);
        // Beginn nach dem letzten Tag der eigenen Wiederholung: sie käme nie wieder, darum sichtbar zurück auf „Never“
        if (s && f.repeat.value == "CUSTOM" && quickSerieVorbei(panel.__mcRecurrence, f.startDate.value, repeatZone())) {
          dropRepeat();
        }
        if (!s) {
          f.line1.textContent = "";
        } else if (f.allDay.checked) {
          const sameDay = !e || f.startDate.value == f.endDate.value;
          f.line1.textContent = sameDay ? `${fmtDate.format(s)}  ${tr("all-day")}` : `${fmtDate.format(s)} – ${fmtDate.format(e)}`;
        } else {
          const sameDay = e && f.startDate.value == f.endDate.value;
          f.line1.textContent = sameDay
            ? `${fmtDate.format(s)}  ${clockText(s)} – ${clockText(e)}`
            : `${fmtDate.format(s)} ${clockText(s)} – ${e ? `${fmtDate.format(e)} ${clockText(e)}` : ""}`;
        }
        const set = [f.repeat, f.alert].filter(x => x.value).map(chosen);
        if (f.showAs.value != "OPAQUE") {
          set.push(chosen(f.showAs));
        }
        if (f.privacy.value != "PUBLIC") {
          set.push(chosen(f.privacy));
        }
        if (eventZone().tzid != cal.dtz.defaultTimezone.tzid) {
          set.push(eventZone().displayName);
        }
        f.line2.textContent = set.length ? set.join(" · ") : tr("Add Alert, Repeat or Show As");
      };
      // gewählte Wiederholung/Erinnerung als Text („Wöchentlich · 15 Minuten vorher“)
      function chosen(select) {
        const label = select.selectedOptions[0]?.textContent || "";
        return select == f.alert ? `${tr("Alert")}: ${label}` : label;
      }
      // „Custom…“ bei der Wiederholung: Thunderbirds eigener Dialog (wie im
      // großen Fenster), bei der Erinnerung das eigene Popover unten;
      // Abbrechen lässt die vorige Auswahl stehen
      const customOption = select => select.querySelector('option[value="CUSTOM"]');
      const resetCustom = () => {
        panel.__mcRecurrence = null;
        panel.__mcAlertSpec = null;
        customOption(f.repeat).textContent = tr("Custom…");
        customOption(f.alert).textContent = tr("Custom…");
        // (beim Öffnen: Abbrechen holt sonst die Wahl vom vorigen Mal zurück)
        lastChoice.set(f.repeat, f.repeat.value);
        lastChoice.set(f.alert, f.alert.value);
        panel.__mcAlertCustomParts?.panel.hidePopup();
      };
      panel.__mcResetCustom = resetCustom;
      // eigene Wiederholung verwerfen, die Zeile zeigt „Never“
      function dropRepeat() {
        f.repeat.value = "";
        panel.__mcRecurrence = null;
        customOption(f.repeat).textContent = tr("Custom…");
        lastChoice.set(f.repeat, "");
      }
      // Zone, in der das Ende der eigenen Wiederholung gewählt wurde (auch bei ganztägigen Terminen)
      function repeatZone() {
        return (root.hasAttribute("data-tz") && zones.get(f.timezone.value)) || cal.dtz.defaultTimezone;
      }
      // Alles Eingegebene festhalten und wieder einsetzen (abgelehnter Termin):
      // das Fenster kann bis zur Antwort des Servers schon neu benutzt sein
      const entered = () => ({
        mode: state.mode,
        values: Object.fromEntries(QUICK_FIELDS.map(k => [k, f[k].type == "checkbox" ? f[k].checked : f[k].value])),
        exact: [f.startDate.__mcExact, f.endDate.__mcExact],
        custom: [f.repeat, f.alert].map(x => customOption(x).textContent),
        state: Object.fromEntries(["__mcRecurrence", "__mcAlertSpec", "__mcParsed", "__mcManualTime", "__mcDefaults", "__mcKeep",
          "__mcAtt", "__mcNotifyWant"].map(k => [k, panel[k]])),
        attributes: ["data-expanded", "data-allday", "data-due", "data-due-notime", "data-tz"].filter(a => root.hasAttribute(a)),
        opened: panel.__mcOpened,
        uid: panel.__mcUid || cal.getUUID(),
      });
      panel.__mcRestore = from => {
        panel.__mcKeep = null;
        const values = from.values;
        // (Kalender zuerst: von ihm hängt ab, welche Sichtbarkeit es gibt)
        if ([...f.calendar.options].some(o => o.value == values.calendar)) {
          f.calendar.value = values.calendar;
          updateColor();
          updatePrivacy();
        }
        // (Zone aus „Other…“ steht nach dem Neuöffnen nicht mehr in der Liste)
        if (values.timezone && values.timezone != "OTHER") {
          addZone(cal.timezoneService.getTimezone(values.timezone));
        }
        for (const k of QUICK_FIELDS.filter(x => x in values && x != "calendar")) {
          f[k][f[k].type == "checkbox" ? "checked" : "value"] = values[k];
        }
        lastChoice.set(f.timezone, f.timezone.value);
        updateCategory();
        if (from.state) {
          Object.assign(panel, from.state);
          [f.startDate.__mcExact, f.endDate.__mcExact] = from.exact;
          [f.repeat, f.alert].forEach((x, i) => {
            customOption(x).textContent = from.custom[i];
            lastChoice.set(x, x.value);
          });
          from.attributes.forEach(a => root.toggleAttribute(a, true));
          panel.__mcSetLastStart(when(f.startDate, f.startTime));
          updateInvite();
          updateSummary();
        } else if (quickRestoreText(panel, f, root, from, dateValue)) {
          updateSummary();
        } else {
          panel.__mcApplyNatural();
        }
        panel.__mcUid = from.uid;
        panel.__mcRetry = true;
        // (gilt als Eingabe: Schließen speichert wieder)
        panel.__mcTouched = true;
      };
      const modal = (url, args) => {
        // das Fenster bleibt offen, während der Dialog den Fokus hat
        panel.setAttribute("noautohide", "true");
        try {
          w.openDialog(url, "_blank", "chrome,titlebar,modal,resizable,centerscreen", args);
        } finally {
          panel.removeAttribute("noautohide");
        }
      };
      const lastChoice = new WeakMap([[f.repeat, ""], [f.alert, ""]]);
      for (const input of [f.repeat, f.alert]) {
        input.addEventListener("change", () => {
          // Erinnerung „Custom…“: eigenes kleines Popover an der Zeile (unten);
          // OK bzw. Abbrechen setzen die Auswahl dort
          if (input == f.alert && input.value == "CUSTOM") {
            w.setTimeout(() => panel.__mcAlertCustom?.(), 0);
            return;
          }
          if (input.value == "CUSTOM") {
            const draft = buildItem({ plain: true }).item;
            let ok = false;
            if (input == f.repeat) {
              modal("chrome://calendar/content/calendar-event-dialog-recurrence.xhtml", {
                calendarEvent: draft,
                recurrenceInfo: panel.__mcRecurrence || null,
                startTime: draft.startDate,
                endTime: draft.endDate,
                onOk: info => {
                  panel.__mcRecurrence = info;
                  ok = !!info;
                },
              });
              if (ok) {
                const { recurrenceRule2String } = ChromeUtils.importESModule("resource:///modules/calendar/calRecurrenceUtils.sys.mjs");
                // nur die erste Zeile („Occurs every 2 weeks“), ohne Beginn und Uhrzeit
                const text = recurrenceRule2String(panel.__mcRecurrence, draft.startDate, draft.endDate, draft.startDate.isDate) || "";
                customOption(f.repeat).textContent = text.split("\n")[0].replace(/[.,;:]\s*$/, "").trim() || tr("Custom…");
              }
            }
            if (!ok) {
              input.value = lastChoice.get(input);
            }
          }
          lastChoice.set(input, input.value);
          updateSummary();
        });
      }
      const fillZones = () => {
        zones.clear();
        f.timezone.replaceChildren(el("hr"), el("option", { value: "OTHER" }, tr("Other…")));
        addZone(cal.dtz.defaultTimezone);
        cal.dtz.getRecentTimezones(true).forEach(addZone);
        f.timezone.value = cal.dtz.defaultTimezone.tzid;
        lastChoice.set(f.timezone, f.timezone.value);
      };
      panel.__mcFillZones = fillZones;
      f.timezone.addEventListener("change", () => {
        if (f.timezone.value == "OTHER") {
          // (erst zurück auf die vorige Wahl: der Entwurf und Thunderbirds Fenster gehen von ihr aus)
          f.timezone.value = lastChoice.get(f.timezone);
          const { item, calendar } = buildItem({ plain: true });
          let picked = null;
          if (calendar) {
            modal("chrome://calendar/content/calendar-event-dialog-timezone.xhtml", {
              time: item.startDate, calendar, onOk: dt => (picked = dt.timezone),
            });
          }
          if (picked) {
            cal.dtz.saveRecentTimezone(picked.tzid);
            f.timezone.value = addZone(picked).tzid;
          }
        }
        // (H7) eigene Wiederholung mit Enddatum: ihr Ende ist ein fester Zeitpunkt am alten Beginn; nach dem
        // Wechsel der Zone fiele der letzte Termin weg – darum zurück auf „None“ (die Zeile zeigt es)
        if (f.timezone.value != lastChoice.get(f.timezone) && f.repeat.value == "CUSTOM"
          && panel.__mcRecurrence?.getRecurrenceItems().some(r => r.untilDate)) {
          dropRepeat();
        }
        lastChoice.set(f.timezone, f.timezone.value);
        updateSummary();
      });
      // Erinnerung „Custom…“ wie in Apple Kalender (Board RSn_4, Soll 2 bis 5),
      // ohne dessen oberste Auswahl „Message with sound“: kleines Popover mit
      // Pfeil an der Zeile „Alert“, Zahl und Einheit (Menü wie die übrigen
      // Auswahllisten, mit Trennlinie vor „on date“); „on date“ ersetzt die
      // Zahl durch Datum (mit dem kleinen Monatskalender der Datumsfelder) und
      // Uhrzeit. OK übernimmt, die Zeile zeigt die Erinnerung kurz („20 minutes
      // before“); ein Wert aus dem Menü (z. B. 15 minutes before) wählt dort
      // diesen Eintrag. Cancel, Escape oder Klick daneben lassen die vorige Wahl
      const UNIT_WORD = { M: "minute", H: "hour", D: "day" };
      const ac = {};
      ac.num = el("input", { class: "mc-qa-num", type: "text", inputmode: "numeric", maxlength: "3", "aria-label": tr("Number") });
      ac.unit = el("select", { class: "mc-qa-unit" }, ...options([
        ["AT", tr("At time of event")],
        ["M-", tr("minutes before")], ["H-", tr("hours before")], ["D-", tr("days before")],
        ["M+", tr("minutes after")], ["H+", tr("hours after")], ["D+", tr("days after")],
      ]), el("hr"), ...options([["DATE", tr("on date")]]));
      let absAt = null;
      const dateEdit = inlineDateEdit(w, {
        get: () => (absAt ? new Date(absAt) : null),
        set: t => {
          absAt = new Date(t.getFullYear(), t.getMonth(), t.getDate(), absAt.getHours(), absAt.getMinutes());
          dateEdit.render();
        },
        off: () => false,
      });
      const timeEdit = timeSegEdit(w, {
        get: () => (absAt ? [absAt.getHours(), absAt.getMinutes()] : null),
        set: ([h, m]) => (absAt = new Date(absAt.getFullYear(), absAt.getMonth(), absAt.getDate(), h, m)),
        off: () => false,
      });
      ac.cancel = el("button", { type: "button", class: "mc-qc-btn" }, tr("Cancel"));
      ac.ok = el("button", { type: "button", class: "mc-qc-btn mc-qc-primary" }, tr("OK"));
      ac.root = el("div", { class: "mc-qa" },
        el("div", { class: "mc-qa-line mc-qc-ctrl" }, ac.num, ac.unit, dateEdit.box, timeEdit.box),
        el("div", { class: "mc-qa-footer" }, ac.cancel, ac.ok));
      const acPanel = d.createXULElement("panel");
      acPanel.id = "mcAlertCustom";
      acPanel.setAttribute("type", "arrow");
      acPanel.setAttribute("noautofocus", "true");
      acPanel.append(ac.root);
      // (im Schnellfenster als dessen Kind: Klicks darin schließen es nicht)
      panel.append(acPanel);
      const acMini = miniMonthPopover(w, dateEdit, {
        get: () => (absAt ? new Date(absAt) : null),
        set: t => (absAt = new Date(t.getFullYear(), t.getMonth(), t.getDate(), absAt.getHours(), absAt.getMinutes())),
        off: () => false,
      }, acPanel);
      ac.panel = acPanel;
      ac.mini = acMini.panel;
      panel.__mcAlertCustomParts = ac;
      const kind = () => (ac.unit.value == "AT" ? "at" : ac.unit.value == "DATE" ? "date" : "rel");
      const count = () => (/^\d{1,3}$/.test(ac.num.value.trim()) ? Number(ac.num.value.trim()) : 0);
      const syncKind = () => {
        ac.root.dataset.kind = kind();
        ac.ok.disabled = kind() == "rel" && count() < 1;
      };
      ac.unit.addEventListener("change", () => {
        if (kind() == "rel" && count() < 1) {
          ac.num.value = "15";
        }
        syncKind();
        dateEdit.render();
        timeEdit.render();
      });
      // nur Ziffern; ↑/↓ zählen wie bei Datum und Uhrzeit
      ac.num.addEventListener("input", () => {
        const v = ac.num.value.replace(/\D/g, "").slice(0, 3);
        if (v != ac.num.value) {
          ac.num.value = v;
        }
        syncKind();
      });
      ac.num.addEventListener("keydown", event => {
        if (event.key == "ArrowUp" || event.key == "ArrowDown") {
          ac.num.value = String(Math.min(999, Math.max(1, count() + (event.key == "ArrowUp" ? 1 : -1))));
          ac.num.select();
          syncKind();
          event.preventDefault();
        }
      });
      // Auswahl → Erinnerung; die Werte des Menüs der Zeile als solche
      const specOf = () => {
        dateEdit.commit();
        const k = kind();
        if (k == "date") {
          return { kind: k, at: new Date(absAt) };
        }
        return k == "at" ? { kind: k } : { kind: k, n: count(), unit: ac.unit.value[0], before: ac.unit.value[1] == "-" };
      };
      const presetOf = spec => {
        if (spec.kind == "at") {
          return "PT0M";
        }
        if (spec.kind != "rel" || !spec.before) {
          return null;
        }
        const iso = spec.unit == "D" ? `P${spec.n}D` : `PT${spec.n}${spec.unit}`;
        return customOption(f.alert).parentNode.querySelector(`option[value="${iso}"]`) ? iso : null;
      };
      const shortForm = spec => {
        if (spec.kind == "at") {
          return tr("At time of event");
        }
        if (spec.kind == "date") {
          return `${fmtDate.format(spec.at)} ${fmtTime.format(spec.at)}`;
        }
        const dir = spec.before ? "before" : "after", word = UNIT_WORD[spec.unit];
        return spec.n == 1 ? tr(`1 ${word} ${dir}`) : tr(`{n} ${word}s ${dir}`, { n: spec.n });
      };
      const alarmOf = spec => {
        const alarm = new CalAlarm();
        alarm.action = "DISPLAY";
        if (spec.kind == "date") {
          alarm.related = Ci.calIAlarm.ALARM_RELATED_ABSOLUTE;
          // gilt wie der Beginn in der Zone des Termins (Aufgaben haben keine eigene)
          alarm.alarmDate = toCal(spec.at, false, state.mode == "event" ? eventZone() : undefined).getInTimezone(cal.dtz.UTC);
        } else {
          alarm.related = state.mode == "task" ? Ci.calIAlarm.ALARM_RELATED_END : Ci.calIAlarm.ALARM_RELATED_START;
          const offset = cal.createDuration(spec.kind == "at" ? "PT0M" : spec.unit == "D" ? `P${spec.n}D` : `PT${spec.n}${spec.unit}`);
          offset.isNegative = spec.kind == "rel" && spec.before;
          alarm.offset = offset;
        }
        return alarm;
      };
      // Vorbelegung: die zuletzt eigene Erinnerung, sonst der Wert der Zeile, sonst 15 minutes before
      const fill = () => {
        const spec = panel.__mcAlertSpec;
        const prev = lastChoice.get(f.alert);
        const m = /^P(?:T(\d+)([MH])|(\d+)D)$/.exec(prev || "");
        ac.num.value = "15";
        ac.unit.value = "M-";
        if (spec?.kind == "rel") {
          ac.num.value = String(spec.n);
          ac.unit.value = spec.unit + (spec.before ? "-" : "+");
        } else if (spec?.kind) {
          ac.unit.value = spec.kind == "at" ? "AT" : "DATE";
        } else if (prev == "PT0M") {
          ac.unit.value = "AT";
        } else if (m) {
          ac.num.value = m[1] || m[3];
          ac.unit.value = `${m[2] || "D"}-`;
        }
        const start = state.mode == "task" ? parse(f.dueDate.value, f.dueTime.value) : when(f.startDate, f.startTime);
        absAt = spec?.kind == "date" ? new Date(spec.at) : start || new Date();
        absAt.setSeconds(0, 0);
        dateEdit.render();
        timeEdit.render();
        syncKind();
      };
      let acDone = false;
      // Spitze auf die Mitte des Auslösers („Alert“): oben, wenn das Popover
      // darunter steht, sonst unten. Die Seite steht schon vor dem Öffnen fest;
      // nach dem Öffnen (und wenn Gecko es verschiebt) aus der echten Lage
      const aimAlertTip = () => {
        // (in Bildschirmkoordinaten: unter Windows hat das Popup eigene)
        const q = panel.getOuterScreenRect(), p = panel.getBoundingClientRect(), a = f.alert.getBoundingClientRect();
        const left = q.left + (a.left - p.left), top = q.top + (a.top - p.top);
        const rim = rimOf();
        let below, acLeft;
        if (acPanel.state == "open") {
          const o = acPanel.getOuterScreenRect();
          below = o.top + o.height / 2 > top + a.height / 2;
          acLeft = o.left + rim;
        } else {
          below = top + a.height + (acPanel.__mcHeight || 130) <= w.screen.availTop + w.screen.availHeight;
          acLeft = left;
        }
        const width = ac.root.getBoundingClientRect().width || 248;
        acPanel.setAttribute("mc-tip", below ? "top" : "bottom");
        acPanel.style.setProperty("--mc-tip-x", `${Math.round(Math.max(32, Math.min(width - 32, left + a.width / 2 - acLeft)))}px`);
        return below;
      };
      acPanel.addEventListener("popuppositioned", event => event.target == acPanel && acPanel.state == "open" && aimAlertTip());
      const openAlertCustom = () => {
        if (panel.state != "open" || acPanel.state == "open" || acPanel.state == "showing") {
          return;
        }
        acDone = false;
        fill();
        // Pfeil auf die Zeile „Alert“ (dafür die Zeilen aufgeklappt), das Popover
        // darunter bzw. darüber, wo kein Platz ist
        root.toggleAttribute("data-expanded", true);
        f.summary.setAttribute("aria-expanded", "true");
        const below = aimAlertTip();
        acPanel.openPopup(f.alert, below ? "after_start" : "before_start", -rimOf(), 0, false, false);
      };
      panel.__mcAlertCustom = openAlertCustom;
      const okAlertCustom = () => {
        if (ac.ok.disabled) {
          return;
        }
        const spec = specOf();
        const preset = presetOf(spec);
        resetAlertCustom();
        if (preset) {
          f.alert.value = preset;
        } else {
          panel.__mcAlertSpec = spec;
          customOption(f.alert).textContent = shortForm(spec);
          f.alert.value = "CUSTOM";
        }
        lastChoice.set(f.alert, f.alert.value);
        acDone = true;
        acPanel.hidePopup();
        updateSummary();
      };
      function resetAlertCustom() {
        panel.__mcAlertSpec = null;
        customOption(f.alert).textContent = tr("Custom…");
      }
      ac.ok.addEventListener("click", okAlertCustom);
      ac.cancel.addEventListener("click", () => acPanel.hidePopup());
      ac.root.addEventListener("keydown", event => {
        if (event.key == "Enter" && !event.defaultPrevented && event.target != ac.cancel) {
          event.preventDefault();
          okAlertCustom();
        }
      });
      acPanel.addEventListener("popupshown", event => {
        if (event.target == acPanel) {
          acPanel.__mcHeight = acPanel.getOuterScreenRect().height || acPanel.__mcHeight;
          aimAlertTip();
        }
        if (event.target == acPanel && kind() == "rel") {
          ac.num.focus();
          ac.num.select();
        }
      });
      acPanel.addEventListener("popuphidden", event => {
        if (event.target != acPanel) {
          return;
        }
        acMini.panel.hidePopup();
        if (!acDone) {
          f.alert.value = lastChoice.get(f.alert);
          updateSummary();
        }
      });
      // Ereignisse nicht an das Schnellfenster weitergeben (dessen popuphidden räumt sonst auf)
      for (const type of ["popupshowing", "popupshown", "popuphiding", "popuphidden"]) {
        acPanel.addEventListener(type, event => event.stopPropagation());
      }
      const setMode = m => {
        // Umschalten ist keine Eingabe: war noch nichts geändert, gilt danach
        // der neue Stand als Ausgang (der Kalender kann dabei wechseln)
        const pristine = !panel.__mcTouched && quickFieldState(f) == panel.__mcStart;
        state.mode = m;
        root.dataset.mode = m;
        f.segEvent.toggleAttribute("selected", m == "event");
        f.segTask.toggleAttribute("selected", m == "task");
        f.segEvent.setAttribute("aria-pressed", m == "event" ? "true" : "false");
        f.segTask.setAttribute("aria-pressed", m == "task" ? "true" : "false");
        f.title.placeholder = m == "task" ? tr("New Task") : tr("New Event");
        fillCalendars();
        updateSummary();
        panel.__mcApplyNatural?.();
        if (pristine) {
          panel.__mcStart = quickFieldState(f);
        }
      };
      panel.__mcSetMode = setMode;
      // Aufgabe statt Termin: kein vorläufiger Termin im Tag (die Spitze am „+“
      // bleibt, sie zeigt weiter auf den Knopf)
      for (const seg of [f.segEvent, f.segTask]) {
        seg.addEventListener("click", () => {
          if (state.mode == "task" && panel.__mcGhost) {
            panel.__mcUnscroll?.();
            panel.__mcGhost.remove();
            panel.__mcGhost = null;
            panel.removeAttribute("mc-tip");
          }
        });
      }
      panel.__mcUpdate = updateSummary;
      panel.__mcFillCalendars = fillCalendars;
      f.segEvent.addEventListener("click", () => setMode("event"));
      f.segTask.addEventListener("click", () => setMode("task"));
      const expand = () => {
        root.toggleAttribute("data-expanded", true);
        f.summary.setAttribute("aria-expanded", "true");
        // neben dem vorläufigen Termin: Lage und Spitze für die neue Höhe (openQuickCreate)
        panel.__mcReflow?.();
      };
      f.summary.addEventListener("click", expand);
      f.summary.addEventListener("keydown", e => (e.key == "Enter" || e.key == " ") && expand());
      f.allDay.addEventListener("change", () => {
        root.toggleAttribute("data-allday", f.allDay.checked);
        // Ende um 0:00: ganztägig zeigt das Feld den letzten Tag, mit Uhrzeit den Folgetag (sonst läge das Ende
        // ab 22 Uhr, Vorbelegung 23:00 bis 0:00, vor dem Beginn)
        const e = parse(f.endDate.value, f.endTime.value);
        if (e && f.endTime.value == "00:00" && (!f.allDay.checked || f.endDate.value > f.startDate.value)) {
          f.endDate.value = dateValue(wallDateAt(e.getFullYear(), e.getMonth(), e.getDate() + (f.allDay.checked ? -1 : 1), 0, 0));
        }
        updateSummary();
      });
      // Beginn verschoben → Ende mitschieben (gleiche Dauer, ganztägig gleich viele Tage)
      let lastStart = null;
      const onStart = () => {
        const s = when(f.startDate, f.startTime);
        const e = when(f.endDate, f.endTime);
        if (s && e && lastStart && f.allDay.checked) {
          // (nicht in Minuten: die verborgenen Uhrzeiten rutschten über die Zeitumstellung auf einen anderen Tag)
          const dayOf = x => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / 86400000;
          f.endDate.value = dateValue(wallDateAt(e.getFullYear(), e.getMonth(), e.getDate() + dayOf(s) - dayOf(lastStart), 0, 0));
        } else if (s && e && lastStart) {
          setWhen(f.endDate, f.endTime, plusMinutes(e, (instant(s) - instant(lastStart)) / 60000));
        }
        lastStart = s;
        updateSummary();
      };
      panel.__mcSetLastStart = v => (lastStart = v);
      for (const input of [f.startDate, f.startTime]) {
        input.addEventListener("change", onStart);
      }
      for (const input of [f.endDate, f.endTime, f.dueDate, f.dueTime]) {
        input.addEventListener("change", updateSummary);
      }
      f.hasDue.addEventListener("change", () => {
        root.toggleAttribute("data-due", f.hasDue.checked);
        if (!f.hasDue.checked) {
          f.alert.value = "";
        }
        updateSummary();
      });
      // „Add Time“: Zeitfeld mit der nächsten vollen Stunde zeigen
      f.addTime.addEventListener("click", () => {
        const [y, m, d] = f.dueDate.value.split("-").map(Number);
        f.dueTime.value = timeValue(plusMinutes(wallDateAt(y, m - 1, d, Math.min(wallHM(zoneNow())[0] + 1, 23), 0), 0));
        panel.__mcManualTime = true;
        updateSummary();
        f.dueTime.nextElementSibling?.querySelector(".mc-time-seg")?.focus();
      });
      f.calendar.addEventListener("change", updateColor);
      f.calendar.addEventListener("change", updatePrivacy);
      f.calendar.addEventListener("change", updateCategory);
      f.calendar.addEventListener("change", updateInvite);
      for (const input of [f.showAs, f.privacy, f.priority]) {
        input.addEventListener("change", updateSummary);
      }

      // Natürliche Eingabe: Datum/Uhrzeit aus dem Titel übernehmen, solange
      // sie nicht von Hand geändert wurden; der Titel wird ohne sie angelegt
      for (const input of [f.allDay, f.startDate, f.startTime, f.endDate, f.endTime, f.hasDue, f.dueDate, f.dueTime]) {
        input.addEventListener("change", event => {
          if (event.isTrusted) {
            panel.__mcManualTime = true;
          }
        });
      }
      // Datum und Uhrzeit wie im Termin-Dialog als Text zum Eintippen, das
      // Datum mit kleinem Monatskalender; die Eingabefelder bleiben verborgen
      // und halten den Wert („JJJJ-MM-TT“ bzw. „hh:mm“)
      const valueDesc = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value");
      const textField = (input, kind) => {
        let after = () => {};
        // neuer Wert (auch aus dem Code, z. B. natürliche Eingabe): neu zeichnen
        Object.defineProperty(input, "value", {
          configurable: true,
          get() {
            return valueDesc.get.call(this);
          },
          set(v) {
            valueDesc.set.call(this, v);
            after();
          },
        });
        const put = v => {
          if (input.value == v) {
            return;
          }
          input.value = v;
          // von Hand geändert (das Ereignis unten gilt nicht als echte Eingabe)
          panel.__mcManualTime = true;
          input.dispatchEvent(new w.Event("change", { bubbles: true }));
        };
        const off = () => false;
        if (kind == "date") {
          const io = {
            get: () => {
              const [y, m, day] = (input.value || "").split("-").map(Number);
              if (!y) {
                return null;
              }
              const t = new Date(2000, 0, 1);
              t.setFullYear(y, m - 1, day);
              return t;
            },
            set: t => put(dateValue(t)),
            off,
          };
          const edit = inlineDateEdit(w, io), mini = miniMonthPopover(w, edit, io, panel);
          this.restorers.push(() => mini.panel.remove());
          after = () => {
            edit.render();
            mini.sync();
          };
          input.after(edit.box);
        } else {
          const edit = timeSegEdit(w, {
            get: () => {
              const [h, m] = (input.value || "").split(":").map(Number);
              return Number.isInteger(h) && Number.isInteger(m) ? [h, m] : null;
            },
            set: ([h, m]) => {
              // Ende vor dem Beginn am selben Tag → Folgetag (wie im Termin-Dialog)
              const s = when(f.startDate, f.startTime), e = when(f.endDate, f.endTime);
              if (input == f.endTime && !f.allDay.checked && s && e) {
                const day = dateValue(endFromTime(s, e, [h, m]));
                if (day != f.endDate.value) {
                  f.endDate.value = day;
                  f.endDate.dispatchEvent(new w.Event("change", { bubbles: true }));
                }
              }
              put(`${pad(h)}:${pad(m)}`);
            },
            off,
          });
          after = () => edit.render();
          input.after(edit.box);
          // Ende: Klick zeigt die Liste mit Halbstunden und Dauer wie im Termin-Dialog
          if (input == f.endTime) {
            const list = endTimeMenu(w, edit, {
              start: () => when(f.startDate, f.startTime),
              end: () => when(f.endDate, f.endTime),
              plus: plusMinutes,
              instant,
              label: clockText,
              set: t => {
                const day = dateValue(t);
                if (day != f.endDate.value) {
                  f.endDate.value = day;
                  panel.__mcManualTime = true;
                  f.endDate.dispatchEvent(new w.Event("change", { bubbles: true }));
                }
                put(timeValue(t));
                f.endDate.__mcExact = t;
              },
              usable: () => !f.allDay.checked && !!when(f.startDate, f.startTime) && !!when(f.endDate, f.endTime),
            }, panel);
            this.restorers.push(() => list.remove());
            after = () => {
              edit.render();
              list.__mcRefill();
            };
          }
        }
        input.setAttribute("mc-inline", "");
        after();
      };
      for (const input of [f.startDate, f.endDate, f.dueDate]) {
        textField(input, "date");
      }
      for (const input of [f.startTime, f.endTime, f.dueTime]) {
        textField(input, "time");
      }
      // (Uhrzeit ohne Datum: am angeklickten Tag, nicht heute)
      const readTitle = text => parseNatural(text, zoneNow(), panel.__mcDefaults.start);
      const titleNow = () => (panel.__mcManualTime
        ? quickTitle(f.title.value, panel.__mcParsed, readTitle)
        : (panel.__mcParsed?.parsed.title ?? f.title.value).trim());
      panel.__mcTitleNow = titleNow;
      const applyNatural = () => {
        if (panel.__mcManualTime) {
          return;
        }
        const r = readTitle(f.title.value);
        const def = panel.__mcDefaults;
        panel.__mcParsed = r.start ? { text: f.title.value, parsed: r } : null;
        let start = r.start || def.start;
        let end = r.end || (r.allDay ? start : plusMinutes(start, 60));
        // nur Tag und Dauer erkannt: Uhrzeit wie vorbelegt, Ende nach der Dauer
        // Uhrzeit von clock am Tag von day
        const onDay = (day, clock) => wallDateAt(day.getFullYear(), day.getMonth(), day.getDate(), ...wallHM(clock));
        if (r.start && !r.allDay && !r.end && r.duration != null) {
          start = onDay(r.start, def.start);
          end = plusMinutes(start, r.duration);
        } else if (r.start && !r.allDay && r.duration != null) {
          end = plusMinutes(start, r.duration);
        }
        if (r.start && !r.allDay) {
          // Uhrzeit, die es in der Zone der Felder nicht gibt (Sommerzeit): auf die gültige, das Ende danach
          start = plusMinutes(start, 0);
          end = plusMinutes(end, 0);
          if (instant(end) <= instant(start)) {
            end = plusMinutes(start, 60);
          }
        }
        const allDay = r.start ? !!r.allDay : def.allDay;
        if (state.mode == "task") {
          f.hasDue.checked = !!r.start || def.hasDue;
          root.toggleAttribute("data-due", f.hasDue.checked);
          f.dueDate.value = dateValue(start);
          if (!r.allDay) {
            f.dueTime.value = timeValue(start);
          }
        } else {
          f.allDay.checked = allDay;
          root.toggleAttribute("data-allday", allDay);
          const timed = r.start && !r.allDay;
          setWhen(f.startDate, f.startTime, timed || !r.start ? start : onDay(start, def.start));
          setWhen(f.endDate, f.endTime, timed ? end : allDay ? onDay(start, def.end) : def.end);
          panel.__mcSetLastStart(when(f.startDate, f.startTime));
        }
        updateSummary();
      };
      panel.__mcApplyNatural = applyNatural;
      f.title.addEventListener("input", applyNatural);
      // vorläufiger Termin im Tag zeigt den Titel gleich mit
      f.title.addEventListener("input", () => {
        const name = panel.__mcGhost?.querySelector(".mc-ghost-title");
        if (name) {
          name.textContent = titleNow() || tr("New Event");
        }
      });
      // zu (Klick daneben, Esc, Eingabetaste im Titel): wie Apple Kalender
      // angelegt, außer nach „Delete“ und wenn nichts eingegeben wurde (auch
      // wenn das Fenster von selbst gleich wieder zuklappt, z. B. unter Linux
      // ohne Fenstermanager); den vorläufigen Termin erst entfernen, wenn der
      // echte da ist (sonst kurz eine Lücke)
      panel.addEventListener("popuphidden", event => {
        // (__mcReopen: nur unsichtbar zum Neuöffnen an der richtigen Stelle geschlossen, siehe openQuickCreate)
        if (event.target != panel || panel.__mcReopen) {
          return;
        }
        const untouched = !panel.__mcTouched && quickFieldState(f) == panel.__mcStart;
        // (Hinweis zur wieder geöffneten Eingabe: mit ihr weg, ein neuer Versuch meldet sich selbst)
        panel.__mcFailed?.();
        panel.__mcFailed = null;
        const saving = !panel.__mcDone && !untouched;
        if (saving) {
          save();
        } else {
          // verworfen: die für den vorläufigen Termin gerollte Liste des Tages zurück
          panel.__mcUnscroll?.();
        }
        panel.__mcUnscroll = null;
        panel.__mcReflow = null;
        panel.__mcDone = true;
        panel.removeAttribute("mc-tip");
        const ghost = panel.__mcGhost;
        panel.__mcGhost = null;
        if (ghost) {
          (panel.__mcAdding || Promise.resolve()).finally(() => ghost.remove());
        }
      });

      // Eigenes Menü statt der Auswahlliste von macOS: dort gibt es keine
      // Farben pro Eintrag – hier steht vor jedem Kalender sein Farbpunkt
      const dot = c => `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="6" fill="${calendarColorHex(c, w.matchMedia("(prefers-color-scheme: dark)").matches, "#8E8E93")}"/></svg>`)}`;
      const calMenu = d.createXULElement("menupopup");
      calMenu.id = "mcQuickCalMenu";
      panel.append(calMenu);
      const openCalMenu = () => {
        if (!calendars().length) {
          return;
        }
        const current = f.calendar.value;
        calMenu.replaceChildren(...calendars().map(c => {
          const item = d.createXULElement("menuitem");
          item.className = "menuitem-iconic";
          item.setAttribute("label", c.name);
          item.setAttribute("image", dot(c));
          const note = calendarNote(c);
          if (note) {
            item.setAttribute("tooltiptext", note);
          }
          if (c.id == current) {
            item.setAttribute("mc-current", "true");
          }
          item.addEventListener("command", () => {
            // ein selbst gewählter Kalender ist eine Eingabe
            panel.__mcTouched ||= c.id != f.calendar.value;
            f.calendar.value = c.id;
            f.calendar.dispatchEvent(new w.Event("change", { bubbles: true }));
          });
          return item;
        }));
        calMenu.style.minWidth = `${Math.round(f.calCard.getBoundingClientRect().width)}px`;
        calMenu.openPopup(f.calCard, "after_start", 0, 2);
      };
      f.calendar.addEventListener("mousedown", event => {
        if (event.button == 0) {
          event.preventDefault();
          openCalMenu();
        }
      });
      f.calendar.addEventListener("keydown", event => {
        if ([" ", "Enter", "ArrowDown", "ArrowUp"].includes(event.key)) {
          event.preventDefault();
          openCalMenu();
        }
      });

      // Kategorien-Menü: Haken je Kategorie, bei Mehrfachwahl bleibt es offen. Kann der Kalender nur eine,
      // steht oben „None“, darunter eine Trennlinie, und das Menü schließt nach der Wahl (Antwort designer 25.12.2026).
      // Der Haken folgt dem Wert im Feld, nicht dem Umschalten des Menüeintrags
      const catMenu = d.createXULElement("menupopup");
      catMenu.id = "mcQuickCatMenu";
      panel.append(catMenu);
      const openCatMenu = () => {
        const max = catMax();
        const picked = catList();
        const names = [...new Set([...cal.category.fromPrefs(), ...picked])].sort(new Intl.Collator().compare);
        if (!max || !names.length) {
          return;
        }
        const entry = (label, value) => {
          const item = d.createXULElement("menuitem");
          item.setAttribute("label", label);
          item.setAttribute("type", "checkbox");
          if (max > 1) {
            item.setAttribute("closemenu", "none");
          }
          if (value ? picked.includes(value) : !picked.length) {
            item.setAttribute("checked", "true");
          }
          item.addEventListener("command", () => {
            const list = quickCatPick(catList(), value, max);
            if (!list) {
              // mehr, als der Kalender kann: die eben gewählte wieder abwählen
              item.removeAttribute("checked");
              return;
            }
            f.category.value = cal.category.arrayToString(list);
            updateCategory();
          });
          return item;
        };
        catMenu.replaceChildren(
          ...(max == 1 ? [entry(tr("None|category"), ""), d.createXULElement("menuseparator")] : []),
          ...names.map(n => entry(n, n)));
        catMenu.style.minWidth = `${Math.round(f.catCard.getBoundingClientRect().width)}px`;
        catMenu.openPopup(f.catCard, "after_start", 0, 2);
      };
      f.catBtn.addEventListener("click", openCatMenu);
      f.catBtn.addEventListener("keydown", event => {
        if (["ArrowDown", "ArrowUp"].includes(event.key)) {
          event.preventDefault();
          openCatMenu();
        }
      });

      const buildItem = ({ plain = false } = {}) => {
        const calendar = selectedCalendar();
        let item;
        if (state.mode == "task") {
          item = new CalTodo();
          item.title = titleNow() || tr("New Task");
          if (f.hasDue.checked) {
            const due = parse(f.dueDate.value, f.dueTime.value);
            if (due) {
              // (ganztägig, wenn keine Uhrzeit dasteht)
              item.dueDate = toCal(due, !f.dueTime.value);
            }
          }
          if (+f.priority.value && !f.priority.disabled) {
            item.priority = +f.priority.value;
          }
          if (panel.__mcKeep?.archived) {
            item.setProperty("X-HALO-ARCHIVED", "1");
          }
          if (panel.__mcKeep?.inProgress) {
            setTaskStage(item, 1); // wie die Zeile „New Task“ in „In Progress“ (implementation.js)
          }
        } else {
          item = new CalEvent();
          item.title = titleNow() || tr("New Event");
          let s = when(f.startDate, f.startTime, f.allDay.checked ? "00:00" : f.startTime.value) || new Date();
          let e = when(f.endDate, f.endTime, f.allDay.checked ? "00:00" : f.endTime.value);
          if (f.allDay.checked) {
            // Ende vor dem Beginn: ein Tag am Beginn
            const last = e && e >= s ? e : s;
            e = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
          } else if (quickEndInvalid(fieldZone(), s, e)) {
            e = plusMinutes(s, 60);
          }
          const zone = f.allDay.checked ? undefined : eventZone();
          item.startDate = toCal(s, f.allDay.checked, zone);
          item.endDate = toCal(e, f.allDay.checked, zone);
          const loc = f.location.value.trim();
          if (loc) {
            item.setProperty("LOCATION", loc);
          }
          item.setProperty("TRANSP", f.showAs.value);
          // Teilnehmer und Einladungs-Einstellungen wie Thunderbirds saveItem (calendar-item-iframe.js)
          const att = inviteList();
          if (att.attendees.length) {
            if (att.organizer) {
              item.organizer = att.organizer;
            }
            for (const a of att.attendees) {
              item.addAttendee(a.clone());
            }
            if (!f.notify.disabled) {
              item.setProperty("X-MOZ-SEND-INVITATIONS", f.notify.checked ? "TRUE" : "FALSE");
            }
            if (!f.undisclose.disabled) {
              item.setProperty("X-MOZ-SEND-INVITATIONS-UNDISCLOSED", f.undisclose.checked ? "TRUE" : "FALSE");
            }
            if (f.noCounter.checked) {
              item.setProperty("X-MICROSOFT-DISALLOW-COUNTER", "TRUE");
            }
          }
          if (!plain && f.repeat.value == "CUSTOM" && panel.__mcRecurrence) {
            const info = panel.__mcRecurrence.clone();
            info.item = item;
            quickSerieEnde(info, item.startDate, repeatZone());
            item.recurrenceInfo = info;
          } else if (!plain && f.repeat.value && f.repeat.value != "CUSTOM") {
            const info = new CalRecurrenceInfo(item);
            const rule = cal.createRecurrenceRule();
            rule.type = f.repeat.value;
            rule.interval = 1;
            info.appendRecurrenceItem(rule);
            item.recurrenceInfo = info;
          }
        }
        const notes = f.notes.value.trim();
        if (notes) {
          item.setProperty("DESCRIPTION", notes);
        }
        if (f.privacy.value != "PUBLIC" && !f.privacy.disabled) {
          item.setProperty("CLASS", f.privacy.value);
        }
        if (!plain && f.alert.value == "CUSTOM" && panel.__mcAlertSpec) {
          // erst jetzt aus der Wahl bauen: wer nach OK auf Task umschaltet, bekommt
          // die Erinnerung an der Fälligkeit statt am (fehlenden) Beginn
          const spec = panel.__mcAlertSpec;
          if (spec.kind == "date" || state.mode == "event" || item.dueDate) {
            item.addAlarm(alarmOf(spec));
          }
        } else if (!plain && f.alert.value && f.alert.value != "CUSTOM" && (state.mode == "event" || item.dueDate)) {
          const alarm = new CalAlarm();
          alarm.related = state.mode == "task" ? Ci.calIAlarm.ALARM_RELATED_END : Ci.calIAlarm.ALARM_RELATED_START;
          const offset = cal.createDuration(f.alert.value);
          offset.isNegative = f.alert.value != "PT0M";
          alarm.offset = offset;
          alarm.action = "DISPLAY";
          item.addAlarm(alarm);
        }
        const categories = catList();
        if (categories.length) {
          item.setCategories(categories);
        }
        item.calendar = calendar;
        return { item, calendar };
      };
      // anlegen (beim Schließen): der vorläufige Termin bleibt, bis der echte da ist
      const save = async () => {
        const input = entered();
        const retry = panel.__mcRetry;
        const tab = w.document.getElementById("tabmail")?.currentTabInfo;
        const title = titleNow() || (state.mode == "task" ? tr("New Task") : tr("New Event"));
        if (!selectedCalendar()) {
          // kein Kalender (mehr) da, z. B. bei offenem Fenster entfernt: Hinweis, „Edit“ bringt die Eingabe zurück
          // (nicht gleich wieder öffnen: ohne Kalender ginge das Fenster nie zu)
          if (panel.isConnected && !w.closed && !Services.startup.shuttingDown) {
            showSaveFailed(w, title, { name: f.calendar.selectedOptions[0]?.textContent || "" }, () => reopenWith(input));
          }
          return;
        }
        let built;
        try {
          built = buildItem();
        } catch (e) {
          log("quick create build error", String(e).slice(0, 160));
          await null; // (erst nach dem Aufräumen beim Schließen wieder öffnen)
          if (panel.isConnected && !w.closed && !Services.startup.shuttingDown) {
            rejected(title, selectedCalendar(), input, retry, tab);
          }
          return;
        }
        const { item, calendar } = built;
        // eigene Kennung: hat der Server den Termin trotz Fehler doch
        // angenommen, entsteht beim nächsten Versuch kein zweiter
        item.id = input.uid;
        let added, failed = false;
        const adding = new Promise(resolve => (added = resolve));
        panel.__mcAdding = adding;
        try {
          if (!await quickSaveItem(w, item, calendar, {
            event: state.mode == "event", itip: cal.itip,
            unasked: () => !w.closed && !Services.startup.shuttingDown && showSaveFailed(w, item.title, calendar, null,
              tr("“{title}” was saved, but no invitations were sent.", { title: item.title })),
          })) {
            // „Cancel“: nichts gespeichert, nichts gesendet, zurück ins Schnellfenster mit allen Eingaben
            if (panel.isConnected && !w.closed && panel.state == "closed") {
              reopenWith(input);
            }
            return;
          }
        } catch (e) {
          log("quick create add error", String(e).slice(0, 160));
          failed = true;
        } finally {
          added();
          if (panel.__mcAdding == adding) {
            panel.__mcAdding = null;
          }
        }
        if (failed && panel.isConnected && !w.closed && !Services.startup.shuttingDown) {
          rejected(item.title, calendar, input, retry, tab);
        }
      };
      // Abgelehnt: melden und die Eingabe zurückgeben. Beim ersten Mal gleich
      // wieder öffnen, sonst über „Edit“ im Hinweis: beim zweiten Mal (kein Kreis
      // aus Schließen, Ablehnen und Öffnen), in anderem Tab oder Fenster, bei
      // schon wieder benutztem Schnellfenster und bei Servern ohne
      // Zwischenspeicher (dort öffnet Thunderbird selbst ein Fehlerfenster, das
      // das Schnellfenster gleich wieder schlösse)
      const reopenWith = input => {
        const { anchor: at, preset: from } = input.opened;
        this.openQuickCreate(w, input.mode, at?.isConnected ? at : null, from, input);
      };
      const rejected = (title, calendar, input, retry, tab) => {
        const reopen = () => reopenWith(input);
        const active = Services.focus.activeWindow;
        const here = (!active || active == w) && w.document.getElementById("tabmail")?.currentTabInfo == tab;
        const ownDialog = calendar.type == "caldav" && !calendar.getProperty("cache.enabled");
        if (retry || !here || ownDialog || panel.state != "closed") {
          showSaveFailed(w, title, calendar, reopen);
          return;
        }
        reopen();
        panel.__mcFailed = showSaveFailed(w, title, calendar);
      };
      // Teilnehmer: Thunderbirds Fenster „Invite Attendees“ (mit Verfügbarkeit) über dem Schnellfenster, das offen
      // bleibt und nichts verliert (designer 22.12.2026, Antwort 6); das große Termin-Fenster öffnet nicht mehr
      const openInvitees = () => {
        const { item, calendar } = buildItem({ plain: true });
        if (!calendar) {
          return;
        }
        // (zum jetzigen Kalender: Organisator und eigene Adresse nach einem Kalenderwechsel schon nachgezogen)
        const att = panel.__mcAtt ? inviteList() : null;
        panel.setAttribute("noautohide", "true");
        try {
          quickAttendeesDialog(w, {
            // (ganztägig: Ende als Folgetag wie in Thunderbirds editAttendees, buildItem rechnet es schon so)
            startTime: item.startDate.clone(), endTime: item.endDate.clone(),
            displayTimezone: root.hasAttribute("data-tz"),
            attendees: (att?.attendees || []).map(a => a.clone()),
            organizer: att?.organizer?.clone() || null,
            calendar, item,
            onOk: (attendees, organizer, start, end) => {
              const before = JSON.stringify((att?.attendees || []).map(a => a.id));
              panel.__mcAtt = attendees?.length ? { attendees, organizer: organizer || null } : null;
              panel.__mcTouched ||= JSON.stringify((attendees || []).map(a => a.id)) != before;
              // im Fenster geänderte Zeit übernehmen (Felder in der Zone des Termins)
              if (start && end) {
                const t = quickInviteBack(start, end, eventZone);
                const was = quickFieldState(f);
                f.allDay.checked = t.allDay;
                root.toggleAttribute("data-allday", t.allDay);
                if (t.allDay) {
                  // (Uhrzeiten bleiben für das Zurückschalten stehen)
                  f.startDate.value = dateValue(t.start);
                  f.endDate.value = dateValue(t.end);
                } else {
                  setWhen(f.startDate, f.startTime, t.start);
                  setWhen(f.endDate, f.endTime, t.end);
                }
                if (quickFieldState(f) != was) {
                  // von Hand gewählte Zeit: die Erkennung im Titel ändert sie nicht mehr
                  panel.__mcManualTime = true;
                  panel.__mcSetLastStart(when(f.startDate, f.startTime));
                }
              }
              updateInvite();
              updateSummary();
            },
          });
        } catch (e) {
          log("quick create attendees error", String(e).slice(0, 160));
        } finally {
          panel.removeAttribute("noautohide");
        }
      };
      f.invitees.addEventListener("click", openInvitees);
      // „Delete“: verwerfen, nichts anlegen
      const discard = () => {
        panel.__mcDone = true;
        panel.hidePopup();
      };
      panel.__mcDiscard = discard;
      f.del.addEventListener("click", discard);
      root.addEventListener("keydown", e => {
        if (e.key == "Enter" && !e.isComposing && e.target.localName == "input" && e.target.type == "text") {
          e.preventDefault();
          panel.hidePopup();
        }
      });
    }

    // --- Vorbelegen und öffnen ---
    // noch offen (z. B. „+“ bei offenem Fenster): erst schließen (legt das
    // bisherige an), dann neu öffnen – sonst überschriebe das Vorbelegen
    // dessen Felder, bevor es angelegt ist
    if (["open", "showing", "hiding"].includes(panel.state) && !panel.__mcReopen) {
      const again = event => {
        if (event.target == panel) {
          panel.removeEventListener("popuphidden", again);
          this.openQuickCreate(w, mode, anchor, preset, restore);
        }
      };
      panel.addEventListener("popuphidden", again);
      if (panel.state != "hiding") {
        panel.hidePopup();
      }
      return;
    }
    panel.__mcDone = false;
    panel.__mcOpened = { anchor, preset };
    panel.__mcUid = null;
    panel.__mcKeep = null;
    panel.__mcRetry = false;
    panel.__mcTouched = false;
    panel.__mcStart = null;
    const f = panel.__mc;
    const root = panel.firstElementChild;
    root.removeAttribute("data-expanded");
    f.summary.setAttribute("aria-expanded", "false");
    root.removeAttribute("data-allday");
    root.removeAttribute("data-due");
    root.removeAttribute("data-due-notime");
    f.title.value = "";
    f.location.value = "";
    f.notes.value = "";
    f.allDay.checked = false;
    f.hasDue.checked = false;
    f.repeat.value = "";
    f.alert.value = "";
    panel.__mcResetCustom?.();
    f.showAs.value = "OPAQUE";
    f.privacy.value = "PUBLIC";
    f.priority.value = "0";
    f.category.value = "";
    // Teilnehmer: keine; Einladungs-Einstellungen wie Thunderbirds Fenster vorbelegt
    panel.__mcAtt = null;
    panel.__mcNotifyWant = Services.prefs.getBoolPref("calendar.itip.notify", true);
    f.undisclose.checked = Services.prefs.getBoolPref("calendar.itip.separateInvitationPerAttendee", false);
    f.noCounter.checked = false;
    panel.__mcUpdateInvite();
    root.toggleAttribute("data-tz", timezoneSupport());
    panel.__mcFillZones();
    // Tag: in der Today-Pane der dort gewählte Tag, sonst heute; Beginn zur
    // nächsten vollen Stunde, eine Stunde lang
    const now = zoneNow();
    let day = now;
    try {
      const ts = w.TodayPane?.start;
      if ((anchor?.id == "todaypane-new-event-button" || anchor?.id == "mcTodayNew") && ts) {
        day = wallDateAt(ts.year, ts.month, ts.day, ...wallHM(now));
      }
    } catch {} // gewollt: Beginn der Today-Pane nicht lesbar, es gilt heute
    // ein anderer Tag als heute bleibt auch nach 23 Uhr dieser Tag (23:00 statt
    // 0:00 am Folgetag); heute – auch per „+“ der Today-Pane – wie bisher 0:00 am
    // Folgetag statt eines Beginns in der Vergangenheit (Datum vergleichen, die
    // Today-Pane liefert ein eigenes Date-Objekt)
    const nowHour = wallHM(now)[0];
    const nextHour = Math.min(nowHour + 1, 23);
    const isToday = day.getFullYear() == now.getFullYear() && day.getMonth() == now.getMonth() && day.getDate() == now.getDate();
    let start = wallDateAt(day.getFullYear(), day.getMonth(), day.getDate(), isToday ? nowHour + 1 : nextHour, 0);
    if (preset?.start) {
      start = preset.allDay
        ? wallDateAt(preset.start.getFullYear(), preset.start.getMonth(), preset.start.getDate(), nextHour, 0)
        : preset.start;
    }
    // (die gewählte Zeitzone steht hier noch nicht fest, es gilt Thunderbirds)
    const tzid = cal.dtz.defaultTimezone.tzid;
    start = zoneShift(tzid, start);
    const end = zoneShift(tzid, start, 60);
    if (preset?.allDay) {
      f.allDay.checked = true;
      root.toggleAttribute("data-allday", true);
    }
    setWhen(f.startDate, f.startTime, start);
    setWhen(f.endDate, f.endTime, end);
    f.dueDate.value = dateValue(start);
    f.dueTime.value = timeValue(start);
    panel.__mcSetLastStart(start);
    // Ausgangswerte für die natürliche Eingabe (zurück, wenn „morgen“ wieder gelöscht wird)
    panel.__mcDefaults = { start, end, allDay: !!preset?.allDay, hasDue: false };
    panel.__mcParsed = null;
    panel.__mcManualTime = false;
    panel.__mcSetMode(mode);
    // Kalender, in den doppelgeklickt wurde (sonst der ausgewählte)
    if (preset?.calendar?.id && [...f.calendar.options].some(o => o.value == preset.calendar.id)) {
      f.calendar.value = preset.calendar.id;
      f.calendar.dispatchEvent(new w.Event("change", { bubbles: true }));
    }
    if (restore) {
      panel.__mcRestore(restore);
    }
    // Ausgangsstand nach allem Vorbelegen
    panel.__mcStart = quickFieldState(f);
    // Das Fenster ist 380 px breit. Thunderbird schiebt es am Bildschirmrand
    // nicht zurück, sondern drückt es zusammen (rechts abgeschnitten) – daher
    // selbst so weit nach links rücken, dass es ganz ins Fenster und auf den
    // Bildschirm passt (z. B. unter dem „+“ ganz rechts in der Today-Pane)
    const PANEL_W = 380;
    // Mitte der Spitze mindestens so weit vom Rand: Rundung 20 + halbe Breite 12
    const TIP_EDGE = 32;
    const bounds = quickBounds(w, Services.appinfo.OS, Services.appinfo.OS == "Linux" ? windowProtocol() : "");
    const screenRight = bounds.left + bounds.width;
    panel.__mcPlaced = null;
    panel.__mcReflow = null;
    // wie Apple Kalender: Doppelklick legt sofort sichtbar einen vorläufigen
    // Termin „New Event“ im Tag an (in der Farbe des Kalenders, kein echter
    // Termin bis „Add“); der Dialog zeigt mit einer Spitze darauf
    panel.__mcUnscroll?.();
    panel.__mcGhost?.remove();
    panel.__mcGhost = null;
    const ghostCell = mode == "event" && preset?.at?.rect && preset.at.cell?.isConnected ? preset.at.cell : null;
    if (ghostCell) {
      try {
        const gd = ghostCell.ownerDocument;
        const li = gd.createElementNS(X, "li");
        li.className = "mc-qc-ghost";
        const name = gd.createElementNS(X, "span");
        name.className = "mc-ghost-title";
        name.textContent = panel.__mcTitleNow() || tr("New Event");
        li.append(name);
        const start = f.startDate.value ? when(f.startDate, f.startTime) : null;
        if (start && !f.allDay.checked) {
          const time = gd.createElementNS(X, "span");
          time.className = "mc-ghost-time";
          time.textContent = clockText(start);
          li.append(time);
        }
        li.style.setProperty("--mc-ghost-color", calendarColor(f.calendar.value ? cal.manager.getCalendarById(f.calendar.value) : null, "#8E8E93"));
        // vorläufiger Termin ganztägig: hinter die schon vorhandenen Ganztagstermine des Tags (dorthin, wo Thunderbird
        // den echten Termin einsortiert), nicht an den Anfang der Liste – sonst stand er zuerst an der Stelle des
        // Ganztagstermins, der echte Termin danach darunter, und die Spitze des Dialogs zeigte auf die alte Stelle (Board Qe0ls)
        const afterAllDay = list => list?.insertBefore(li, ghostBefore(list.children));
        if (ghostCell.localName == "calendar-month-day-box") {
          li.classList.add("calendar-month-day-box-list-item");
          afterAllDay(ghostCell.dayList);
        } else if (ghostCell.localName == "calendar-event-column" && start && !f.allDay.checked) {
          // in der Tagesspalte an der Uhrzeit, eine Stunde hoch
          const ppm = ghostCell.pixelsPerMinute || 0.8;
          li.classList.add("mc-qc-ghost-timed");
          const [h, min] = wallHM(start);
          li.style.insetBlockStart = `${(h * 60 + min) * ppm}px`;
          li.style.height = `${60 * ppm}px`;
          ghostCell.eventsListElement?.append(li);
        } else {
          afterAllDay(ghostCell.eventsListElement);
        }
        if (li.isConnected) {
          panel.__mcGhost = li;
          // voller Tag: liegt der vorläufige Termin unter dem sichtbaren Teil der Liste, nur die Liste dieses Tages
          // so weit rollen, dass er ganz zu sehen ist (kein scrollIntoView: das rollte auch die Ansicht); der Stand
          // kommt beim Verwerfen zurück
          const box = ghostCell.localName == "calendar-month-day-box" ? li.closest(".calendar-month-day-box-scroll") : null;
          if (box) {
            const need = ghostScrollBy(li.getBoundingClientRect(), box.getBoundingClientRect());
            if (need > 0) {
              const was = box.scrollTop;
              box.scrollTop = was + need;
              panel.__mcUnscroll = () => {
                panel.__mcUnscroll = null;
                if (box.isConnected) {
                  box.scrollTop = was;
                }
              };
            }
          }
        }
      } catch (e) {
        log("quick ghost error", e);
      }
    }
    panel.removeEventListener("popupshown", panel.__mcReplace);
    if (panel.__mcBack) {
      panel.removeEventListener("popuphidden", panel.__mcBack);
      panel.__mcBack = null;
    }
    panel.__mcReopen = false;
    // Spitze nur, wo dieser Aufruf sie setzt (vorläufiger Termin, „+“)
    panel.removeAttribute("mc-tip");
    panel.style.removeProperty("--mc-tip-x");
    panel.style.removeProperty("--mc-tip-y");
    if (preset?.at?.rect) {
      // neben dem angeklickten Tag wie in Apple Kalender: auf der Seite zur
      // Fenstermitte hin (Tag rechts → links daneben), senkrecht mittig zur
      // Zelle bzw. Uhrzeit, dann ins Fenster und auf den Bildschirm geschoben
      // sehr breite Zelle (Tagesansicht: eine Spalte fast so breit wie das
      // Fenster): neben der Klickstelle statt neben der ganzen Spalte, sonst
      // landete das Fenster weit weg am Fensterrand
      const clickCell = preset.at.rect.width > 2 * PANEL_W ? { ...preset.at.rect, left: preset.at.x, width: 0 } : preset.at.rect;
      // mit vorläufigem Termin: daneben, senkrecht auf seiner Mitte
      const ghost = panel.__mcGhost;
      const TIP = 9;
      const gw = ghost?.ownerDocument.defaultView;
      const ghostRect = () => {
        const gr = ghost?.isConnected ? ghost.getBoundingClientRect() : null;
        return gr?.width && gw ? { left: gw.mozInnerScreenX + gr.left, top: gw.mozInnerScreenY + gr.top, width: gr.width, height: gr.height } : null;
      };
      const toRightOfCell = clickCell.left + clickCell.width / 2 < w.mozInnerScreenX + w.innerWidth / 2;
      const fit = (v, size, lo, hi) => (hi - lo >= size ? Math.max(lo, Math.min(v, hi - size)) : lo);
      // senkrechter Rahmen: im Fenster und auf dem Bildschirm, passt das Fenster dort nicht, nur auf dem Bildschirm
      const spanY = size => {
        const top = Math.max(w.mozInnerScreenY, bounds.top) + 8;
        const bottom = Math.min(w.mozInnerScreenY + w.innerHeight, bounds.top + bounds.height) - 8;
        return bottom - top >= size ? [top, bottom] : [bounds.top + 8, bounds.top + bounds.height - 8];
      };
      // Spitze genau auf der senkrechten Mitte des Termins (am Rand begrenzt: die
      // 24 px breite Spitze samt weichem Ansatz bleibt neben den runden Ecken)
      const tipFor = (cell, y, height, rim) => Math.round(Math.max(TIP_EDGE, Math.min(height - 2 * rim - TIP_EDGE, cell.top + cell.height / 2 - y - rim)));
      // Linux: moveTo kommt dort sichtbar verspätet an (siehe unten), darum schon beim Öffnen unten Platz für
      // das aufgeklappte Fenster frei halten (Höhe vom letzten Aufklappen); sonst nur die zugeklappte Höhe
      const roomFor = height => Math.max(height, ghost && Services.appinfo.OS == "Linux" ? panel.__mcHeightOpen || 0 : 0);
      const place = height => {
        // (die Spurenlogik kann den vorläufigen Termin nach dem ersten Messen verschieben: jedes Mal neu lesen)
        const cell = ghostRect() || clickCell;
        const winL = w.mozInnerScreenX;
        const scrL = bounds.left;
        const left = Math.max(winL, scrL) + 8;
        const right = Math.min(winL + w.innerWidth, scrL + bounds.width) - 8;
        const toRight = ghost ? toRightOfCell : cell.left + cell.width / 2 < winL + w.innerWidth / 2;
        // (mit Spitze: das Panel ist um sie breiter und berührt den Termin fast)
        const rim = ghost ? rimOf() : 0;
        const pw = ghost ? PANEL_W + TIP + rim : PANEL_W;
        const gap = ghost ? 2 : 6;
        const x = toRight ? cell.left + cell.width + gap : cell.left - gap - pw;
        // mit Spitze: Spitze auf Höhe der Titelzeile (gemessen beim letzten Öffnen, sonst geschätzt), ohne mittig
        const y = quickSideY(cell.top + cell.height / 2, height, rim, ghost ? panel.__mcTitleMid || QUICK_TITLE_MID : 0);
        const room = roomFor(height);
        const placed = {
          x: Math.round(right - left >= pw ? fit(x, pw, left, right) : fit(x, pw, scrL + 8, scrL + bounds.width - 8)),
          y: Math.round(quickRoomY(y, height, room, spanY, cell.top + cell.height / 2, rim, TIP_EDGE)),
          side: toRight ? "right" : "left",
        };
        placed.tip = tipFor(cell, placed.y, height, rim);
        return placed;
      };
      // Mitte der Titelzeile ab Oberkante der Karte (nur messbar, solange das Fenster offen ist)
      const titleMid = () => {
        const t = f.title.getBoundingClientRect(), c = root.getBoundingClientRect();
        return t.height && c.height ? t.top + t.height / 2 - c.top : 0;
      };
      // Höhe erst nach dem Öffnen bekannt: mit der Höhe vom letzten Mal öffnen
      // (meist dieselbe), unsichtbar, bis die echte gemessen und das Fenster
      // dorthin gerückt ist – sonst sprang es sichtbar ein Stück nach oben
      const tipAt = p => {
        if (ghost) {
          panel.setAttribute("mc-tip", p.side == "right" ? "start" : "end");
          panel.style.setProperty("--mc-tip-y", `${p.tip}px`);
        }
      };
      let at = place(panel.__mcHeight || 360);
      panel.__mcPlaced = at;
      tipAt(at);
      // (unsichtbar heißt wirklich unsichtbar: Thunderbirds Panel überblendet opacity mit einer Transition und
      // „animate=open“ setzt opacity 1, ein einfaches „opacity: 0“ blendete von der alten Deckkraft aus und
      // zeigte das Fenster kurz an der geschätzten Stelle; darum !important und ohne Transition)
      // macOS ab dem zweiten Öffnen (Höhe bekannt) nicht ausblenden: das System berechnet den Schatten aus dem
      // Fenster und nicht neu, während die Deckkraft einblendet – das Fenster flackerte jedes Mal einmal kurz.
      // Dort rückt moveTo ohnehin sofort, nötig ist das Ausblenden nur beim ersten Öffnen
      const hide = !(Services.appinfo.OS == "Darwin" && panel.__mcHeight);
      if (hide) {
        panel.style.setProperty("opacity", "0", "important");
        panel.style.setProperty("transition", "none", "important");
      } else {
        panel.style.removeProperty("opacity");
        panel.style.removeProperty("transition");
      }
      const reveal = () => {
        panel.style.removeProperty("transition");
        panel.style.removeProperty("opacity");
      };
      let reopened = false;
      panel.__mcReplace = event => {
        if (event && event.target != panel) {
          return;
        }
        panel.removeEventListener("popupshown", panel.__mcReplace);
        const height = panel.getOuterScreenRect().height;
        if (height) {
          panel.__mcHeight = height;
        }
        if (ghost) {
          // wie die Höhe für das nächste Öffnen merken (dann sitzt das Fenster gleich richtig)
          panel.__mcTitleMid = titleMid() || panel.__mcTitleMid;
        }
        const again = height ? place(height) : at;
        if ((again.x != at.x || again.y != at.y) && !reopened && Services.appinfo.OS != "Darwin") {
          // beim ersten Öffnen (noch keine Höhe vom letzten Mal) nicht nachrücken: unter Linux kam moveTo sichtbar
          // verspätet an (das Fenster stand kurz tiefer). Unsichtbar schließen und mit der jetzt bekannten Höhe
          // gleich an der richtigen Stelle neu öffnen, wie beim zweiten Öffnen
          reopened = true;
          at = again;
          panel.__mcPlaced = at;
          tipAt(at);
          panel.__mcReopen = true;
          const back = e => {
            if (e.target != panel) {
              return;
            }
            panel.removeEventListener("popuphidden", back);
            panel.__mcBack = null;
            panel.__mcReopen = false;
            panel.addEventListener("popupshown", panel.__mcReplace);
            panel.openPopupAtScreen(at.x, at.y, false);
            w.setTimeout(() => f.title.focus(), 50);
          };
          panel.__mcBack = back;
          panel.addEventListener("popuphidden", back);
          panel.hidePopup();
          return;
        } else if (again.x != at.x || again.y != at.y) {
          at = again;
          panel.__mcPlaced = at;
          panel.moveTo(at.x, at.y);
        }
        tipAt(again);
        w.requestAnimationFrame(() => w.requestAnimationFrame(reveal));
        w.setTimeout(reveal, 200); // (verdecktes Fenster: ohne Bilder)
      };
      // Aufklappen (Zeile mit Datum und Uhrzeit): das Fenster wächst nach unten; fehlt unten Platz, rückt es um das
      // Fehlende nach oben und die Spitze um denselben Betrag nach unten, im selben Bild (Höhe aus der Karte gelesen,
      // nicht aus dem Fenster: dessen Größe folgt erst später) – die Spitze bleibt auf dem Termin
      panel.__mcReflow = () => {
        if (!ghost || panel.__mcGhost != ghost || panel.state != "open" || panel.__mcReopen) {
          return;
        }
        const rim = rimOf();
        const card = root.getBoundingClientRect().height;
        if (!card) {
          return;
        }
        const height = Math.round(card + 2 * rim);
        if (root.hasAttribute("data-expanded")) {
          panel.__mcHeightOpen = height;
        }
        const y = Math.round(quickGrowY(at.y, height, ...spanY(height)));
        if (y != at.y) {
          at = { ...at, y };
          panel.__mcPlaced = at;
          panel.moveTo(at.x, at.y);
        }
        at.tip = tipFor(ghostRect() || clickCell, at.y, height, rim);
        tipAt(at);
      };
      panel.addEventListener("popupshown", panel.__mcReplace);
      panel.openPopupAtScreen(at.x, at.y, false);
    } else if (preset?.at) {
      // an der Mausposition, etwas nach rechts unten versetzt
      const x = Math.max(bounds.left + 8, Math.min(preset.at.x + 8, screenRight - PANEL_W - 8));
      panel.openPopupAtScreen(x, preset.at.y + 8, false);
    } else if (anchor) {
      // am „+“ (Symbolleiste, Today-Pane): Fenster mittig über bzw. unter dem
      // Knopf, am Fenster- und Bildschirmrand eingeschoben; die Spitze steht
      // schon vor dem Öffnen genau über der Knopfmitte und wandert bei einer
      // Randverschiebung um genau diese mit (nicht nach dem Öffnen gemessen:
      // sonst sprang sie oder erschien erst nach dem Fenster)
      const target = anchor.querySelector?.("button") || anchor;
      const r = target.getBoundingClientRect();
      const below = r.top < w.innerHeight / 2;
      const lo = Math.max(8, bounds.left - w.mozInnerScreenX + 8);
      const right = Math.min(w.innerWidth, screenRight - w.mozInnerScreenX) - 8;
      const mid = r.left + r.width / 2;
      const rim = rimOf();
      const pw = PANEL_W + 2 * rim;
      // (die 8 px Abstand zum Rand gelten für die Karte, nicht für den
      // durchsichtigen Rand um sie: sonst rückte die Karte am Bildschirmrand
      // um --mc-rim ein und die Spitze stieß an ihre Grenze neben der Ecke).
      // Das Fenster selbst bleibt 1 px innerhalb des Bildschirms: reicht es bis
      // an den Rand oder darüber, setzt Gecko es unter Linux neu an den Knopf
      const pLo = Math.max(lo - rim, Math.ceil(bounds.left - w.mozInnerScreenX) + 1);
      const pHi = Math.min(right + rim, Math.floor(screenRight - w.mozInnerScreenX) - 1);
      const left = Math.round(pHi - pLo >= pw ? Math.max(pLo, Math.min(mid - pw / 2, pHi - pw)) : pLo);
      // (Gecko rundet den Versatz zum Knopf auf ganze Pixel: die Spitze vom
      // tatsächlichen linken Rand aus rechnen, nicht vom gewünschten)
      const off = Math.round(left - r.left);
      panel.setAttribute("mc-tip", below ? "top" : "bottom");
      panel.style.setProperty("--mc-tip-x", `${Math.max(TIP_EDGE, Math.min(PANEL_W - TIP_EDGE, mid - Math.round(r.left + off) - rim))}px`);
      panel.openPopup(target, below ? "after_start" : "before_start", off, below ? 4 : -4);
    } else {
      panel.openPopup(null, "", Math.round(w.innerWidth / 2 - 190), 80, false, false);
    }
    w.setTimeout(() => f.title.focus(), 50);
  }

  // Terminliste der Today-Pane: der ganze Monat des gewählten Tags (passt zum
  // Monat über dem Mini-Kalender), dazu ab dem gewählten Tag immer mindestens
  // calendar.agenda.days Tage (Thunderbird: 14) – auch über das Monatsende
  // hinaus, sonst sah man am Monatsletzten für morgen und die nächsten Tage
  // nichts (Datumsreihe 47384835726: Silvester, Schalttag, Monatsende)
  hookAgendaMonthRange(w) {
    const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
    // (beim Start ist TodayPane.agenda manchmal noch nicht gesetzt – dann
    // blieb die Liste bei Thunderbirds 14 Tagen ab heute)
    const agenda = w.TodayPane?.agenda || w.document.getElementById("agenda");
    if (!agenda || agenda.__mcMonthRange) {
      return;
    }
    agenda.__mcMonthRange = true;
    Object.defineProperty(agenda, "numberOfDays", {
      configurable: true,
      get() {
        try {
          const start = this.startDate || w.TodayPane.start;
          const last = new Date(start.year, start.month + 1, 0).getDate();
          const a = this.__mcAnchor;
          const ahead = a && a.year == start.year && a.month == start.month
            ? a.day - start.day + Math.max(1, Services.prefs.getIntPref("calendar.agenda.days", 14))
            : 0;
          return Math.max(1, last - start.day + 1, ahead);
        } catch {
          return 14;
        }
      },
    });
    // gewählter Tag (meist heute) als Zeile ganz oben; die Termine des Monats
    // davor liegen darüber und erscheinen beim Hochscrollen. Solange niemand
    // scrollt, bleibt der Tag oben, auch wenn Netzkalender später Termine
    // darüber einfügen (sonst rutschte die Liste weg)
    const dayKey = dt => `${dt.year}${String(dt.month + 1).padStart(2, "0")}${String(dt.day).padStart(2, "0")}`;
    let pinned = true;
    const anchorRow = () => {
      const key = agenda.__mcAnchor ? dayKey(agenda.__mcAnchor) : "";
      return [...agenda.querySelectorAll(":scope > li.agenda-listitem")].find(li => (li.dateString || "").slice(0, 8) >= key);
    };
    // Heute gewählt: Der laufende (sonst nächste, sonst letzte) Termin mit Uhrzeit muss ganz zu sehen sein. Liegt er
    // mit der ersten Zeile von heute oben nicht ganz in der oberen Hälfte der Liste, rückt er selbst nach oben,
    // AGENDA_GAP unter den Rand (dort blendet der Schatten ein). Welcher Termin das ist, wird nur neu bestimmt, wenn
    // seine Zeile fort ist (Nachladen) oder ausdrücklich neu gestellt wird („Heute“, Tageswahl): Die Liste springt
    // nicht von selbst weiter, nur weil ein Termin endet
    // Auch die erste Zeile eines Tages (heute wie jeder gewählte Tag) steht AGENDA_GAP unter dem Rand: zwischen zwei
    // Tagen sind 14 px frei, der Schatten fällt in die Lücke, vom Vortag bleibt nichts sichtbar (gleiche Lücke wie in
    // der Monatsansicht des Kalenders); am Listenanfang nie unter 0, im vergangenen Monat bleibt es am Ende
    const AGENDA_GAP = 12;
    let nowRow = null;
    const anchorSpot = fresh => {
      const first = anchorRow();
      const key = agenda.__mcAnchor ? dayKey(agenda.__mcAnchor) : "";
      const today = dayKey(cal.dtz.now()); // Thunderbirds Zeitzone, wie die Zeilen
      if (!first || key != today || (first.dateString || "").slice(0, 8) != today) {
        nowRow = null;
        return { row: first, gap: AGENDA_GAP };
      }
      if (fresh || !nowRow?.isConnected) {
        const rows = [...agenda.querySelectorAll(":scope > li.agenda-listitem")].filter(li => (li.dateString || "").slice(0, 8) == today && li.item);
        const ms = dt => {
          try {
            return cal.dtz.dateTimeToJsDate(dt).getTime();
          } catch {
            return 0; // gewollt: Zeile ohne lesbares Ende zählt als vorbei
          }
        };
        const at = agendaNowIndex(rows.map(li => ({ allDay: !!li.item.startDate?.isDate, end: ms(li.item.endDate || li.item.startDate) })), Date.now());
        nowRow = at < 0 ? null : rows[at];
      }
      if (!nowRow || nowRow == first) {
        return { row: first, gap: AGENDA_GAP };
      }
      const inHalf = nowRow.getBoundingClientRect().bottom - first.getBoundingClientRect().top + AGENDA_GAP <= agenda.clientHeight / 2;
      return inHalf ? { row: first, gap: AGENDA_GAP } : { row: nowRow, gap: AGENDA_GAP };
    };
    // vergangener Monat (‹): ans Ende, die letzten Termine zuerst sichtbar,
    // Älteres darüber (Entscheidung des Maintainers vom 5.11.2026)
    const scrollToAnchor = (fresh = false) => {
      const { row, gap } = agenda.__mcAtEnd ? { row: null, gap: 0 } : anchorSpot(fresh);
      // (designer 25.12.2026) der oben stehende Termin ist auch der gewählte, solange niemand selbst gewählt hat;
      // vor dem Stellen, weil Thunderbird beim Wählen die Zeile ins Bild rollt (tree-listbox-mixin.mjs)
      if (pinned && row && agenda.selectedRow != row) {
        const at = agenda.rows.indexOf(row);
        if (at >= 0) {
          agenda.selectedIndex = at;
        }
      }
      const to = row ? agenda.scrollTop + row.getBoundingClientRect().top - agenda.getBoundingClientRect().top - gap : agenda.scrollHeight;
      // (gebrochene Scrollwege unter Windows/Linux: auf zwei Stellen)
      agenda.scrollTop = Math.max(0, Math.round(to * 100) / 100);
    };
    // Inzwischen selbst einen Termin gewählt (Klick, Taste): der bleibt gewählt, auch wenn das Laden erst danach
    // fertig wird – sonst träfen Entf und „Delete“ im Kontextmenü einen anderen Termin
    const chosen = () => !pinned && !!agenda.selectedRow;
    agenda.__mcScrollToAnchor = (later = false) => {
      if (later && chosen()) {
        return;
      }
      pinned = true;
      scrollToAnchor(true);
    };
    const unpin = () => (pinned = false);
    const pinEvents = ["wheel", "pointerdown", "keydown", "touchstart"];
    pinEvents.forEach(type => agenda.addEventListener(type, unpin, { passive: true }));
    // Zeilen wachsen oft erst nach dem Einfügen (Emoji vor dem Titel lässt ihn
    // umbrechen, Zusatz „in 2 hr“ kommt dazu): dann rutschte der Tag um eine
    // Zeile nach unten bzw. die Liste stand nicht mehr am Ende – nach jeder
    // Größenänderung einer Zeile neu ausrichten, solange niemand gescrollt hat
    // Datum bleibt oben stehen (agendaDayRests): nach jedem Einfügen und jeder Größenänderung einer Zeile die Länge des
    // Tages neu setzen. Nur bei Änderung schreiben, sonst meldete der ResizeObserver endlos; versteckte Liste: nichts
    const dayRests = () => {
      const lis = [...agenda.querySelectorAll(":scope > li.agenda-listitem")];
      if (!lis.length || !agenda.clientHeight) {
        return;
      }
      const cur = li => parseFloat(li.style.getPropertyValue("--mc-day-rest")) || 0;
      const rests = agendaDayRests(lis.map(li => ({
        head: !!li.querySelector(":scope > .agenda-date-header:not([hidden])"),
        bottom: li.getBoundingClientRect().bottom,
        rest: cur(li),
      })));
      lis.forEach((li, i) => {
        if (Math.abs(rests[i] - cur(li)) >= 0.01) {
          if (rests[i] > 0) {
            li.style.setProperty("--mc-day-rest", `${rests[i]}px`);
          } else {
            li.style.removeProperty("--mc-day-rest");
          }
        }
      });
    };
    const pinRo = w.ResizeObserver ? new w.ResizeObserver(() => {
      dayRests();
      if (pinned) {
        scrollToAnchor();
      }
    }) : null;
    const pinMo = new w.MutationObserver(records => {
      dayRests();
      if (pinRo) {
        for (const r of records) {
          r.removedNodes.forEach(n => n.nodeType == 1 && pinRo.unobserve(n));
          r.addedNodes.forEach(n => n.nodeType == 1 && pinRo.observe(n));
        }
      }
      if (pinned) {
        scrollToAnchor();
      }
    });
    pinMo.observe(agenda, { childList: true });
    if (pinRo) {
      for (const li of agenda.children) {
        pinRo.observe(li);
      }
    }
    dayRests();
    // grauer Kreis im Mini-Kalender folgt beim Scrollen dem obersten
    // sichtbaren Tag der Liste. Nur die Markierung wandert: der gewählte Tag
    // des Mini-Kalenders bleibt, sonst lüde Thunderbird die Liste neu und
    // sie spränge zurück
    const mm = w.document.getElementById("today-minimonth");
    const follow = () => {
      if (pinned || !mm?.getBoxForDate) {
        return;
      }
      const top = agenda.getBoundingClientRect().top + 1;
      const row = [...agenda.querySelectorAll(":scope > li.agenda-listitem")].find(li => li.getBoundingClientRect().bottom > top);
      const s = (row?.dateString || "").slice(0, 8);
      if (!/^\d{8}$/.test(s)) {
        return;
      }
      // (Tage des Folgemonats hinter dem Monatsende: nur die blassen Tage im
      // Mini-Kalender haben ein Feld, für spätere bleibt der Kreis stehen)
      let box = null;
      try {
        box = mm.getBoxForDate(new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
      } catch {} // gewollt: Tag nicht im gezeigten Monat
      if (box && box != mm.mSelected) {
        mm.mSelected?.removeAttribute("selected");
        mm.mSelected = box;
        box.toggleAttribute("selected", true);
      }
    };
    agenda.addEventListener("scroll", follow, { passive: true });
    // (auch für das Einblenden der Pane: das Scroll-Ereignis kommt dort erst
    // am Ende, der Kreis stand bis dahin auf einem alten Tag und sprang dann).
    // Vorher die Länge der Tage (dayRests) neu setzen: der ResizeObserver
    // meldet erst nach dem ersten Bild, bis dahin galt noch die Länge aus der
    // zugeklappten Pane, die erste Zeile eines Tages reichte zu weit nach unten
    // und der Kreis landete auf dem Tag davor (Linux-CI 26.12.: Kreis 10., Liste 11.)
    agenda.__mcFollow = () => {
      dayRests();
      follow();
    };
    // Klick auf den noch gewählten Tag, während der Kreis woanders steht:
    // Thunderbird meldet keine Änderung – die Liste springt hier selbst zu
    // ihm zurück, der Mini-Kalender stellt den Kreis dabei selbst zurück
    // (Thunderbird setzt bei jedem Klick ein neues Datumsobjekt; meldete es
    // dabei eine Änderung, ist es dasselbe wie beim letzten „change“ – ein
    // bloßer Merker blieb nach setDay() ohne Klick stehen). Der Merker gilt nur
    // für den Klick, der die Änderung meldete: Thunderbird baut die Tage eines
    // schon gezeigten Monats nicht neu, ein späterer Klick auf denselben Tag
    // liefert dasselbe Datumsobjekt und sah sonst wie schon erledigt aus (Tag
    // anklicken, wegscrollen, wieder anklicken: die Liste blieb stehen)
    let mmChanged = null;
    const onMmChange = () => (mmChanged = mm.value);
    const onMmSelect = () => {
      if (mm.value !== mmChanged && agenda.__mcScrollToAnchor) {
        delete agenda.__mcAtEnd;
        agenda.__mcScrollToAnchor();
      }
      mmChanged = null;
    };
    mm?.addEventListener("change", onMmChange);
    mm?.addEventListener("select", onMmSelect);
    // Pfeile des Mini-Kalenders blättern auch die Liste (eine eigene
    // Monatszeile über der Liste gibt es nicht mehr): zeigt er einen anderen
    // Monat als die Liste, wechselt sie in diesen Monat. Klick auf einen Tag
    // und setDay() stellen Liste und Mini-Kalender selbst auf denselben Monat,
    // dann ist nichts zu tun. (Die Liste reicht höchstens die Vorschautage über
    // das Monatsende hinaus; beim Scrollen dorthin wandert der graue Kreis auf
    // die blassen Tage des Folgemonats, der Monat des Mini-Kalenders bleibt)
    const onMmMonth = () => {
      // geschlossenes Hauptfenster: sein Mini-Kalender hört weiter auf den Wochenbeginn und meldet dabei
      // „monthchange“ – das Fenster nicht mehr aufrufen (die ESR wirft NS_ERROR_NOT_INITIALIZED)
      if (w.closed) {
        return;
      }
      w.setTimeout(() => {
        const y = Number(mm.getAttribute("year"));
        const m = Number(mm.getAttribute("month"));
        const start = w.TodayPane?.start;
        if (!start || !mm.hasAttribute("month") || (start.year == y && start.month == m)) {
          return;
        }
        this.showAgendaMonth(w, y, m);
      }, 0);
    };
    mm?.addEventListener("monthchange", onMmMonth);
    // Thunderbird zeigt für andere Tage als heute nur diesen einen Tag –
    // hier immer den Monat des Tags (mit den Vorschautagen, s. numberOfDays)
    agenda.update = async function (date) {
      // (Thunderbird lädt neu mit startDate – das ist hier der Monatserste.
      // Nur genau dieses Objekt zählt als Neuladen: ein gewählter Monatserster
      // (Klick im Mini-Kalender) kam sonst nie an, die Liste blieb stehen)
      if (date && this.__mcAnchor && date === this.startDate) {
        date = this.__mcAnchor;
      }
      date ||= this.__mcAnchor || w.TodayPane.start;
      if (!date) {
        return;
      }
      this.__mcAnchor = date.clone();
      this.__mcAnchor.isDate = true;
      this.startDate = this.__mcAnchor.clone();
      this.startDate.day = 1;
      this.endDate = this.startDate.clone();
      this.endDate.day += this.numberOfDays;
      this.itemType = Ci.calICalendar.ITEM_FILTER_TYPE_EVENT;
      pinned = true;
      if (this.isActive) {
        await this.refreshItems();
      } else {
        await this.ensureInitialized();
      }
      if (chosen()) {
        return;
      }
      const row = this.__mcAtEnd ? null : anchorRow();
      this.selectedIndex = row ? Math.max(0, this.rows.indexOf(row)) : this.__mcAtEnd ? Math.max(0, this.rows.length - 1) : 0;
      scrollToAnchor(true);
    };
    try {
      w.TodayPane.updatePeriod();
    } catch {} // gewollt: Today-Pane noch nicht bereit
    this.restorers.push(() => {
      delete agenda.update;
      delete agenda.__mcAnchor;
      delete agenda.__mcScrollToAnchor;
      delete agenda.__mcFollow;
      delete agenda.__mcAtEnd;
      pinEvents.forEach(type => agenda.removeEventListener(type, unpin));
      agenda.removeEventListener("scroll", follow);
      mm?.removeEventListener("change", onMmChange);
      mm?.removeEventListener("select", onMmSelect);
      mm?.removeEventListener("monthchange", onMmMonth);
      pinMo.disconnect();
      pinRo?.disconnect();
      for (const li of agenda.querySelectorAll(":scope > li.agenda-listitem")) {
        li.style.removeProperty("--mc-day-rest");
      }
      Object.defineProperty(agenda, "numberOfDays", {
        configurable: true,
        get: () => Services.prefs.getIntPref("calendar.agenda.days", 14),
      });
      delete agenda.__mcMonthRange;
      try {
        w.TodayPane.updatePeriod();
      } catch {} // gewollt: Today-Pane schon entladen
    });
  }

  // Wochenbeginn an den Mini-Kalendern der Today-Pane und der Kalenderleiste:
  // damit färbt das CSS Samstag und Sonntag grau (data-mc-wkst)
  markMinimonthWeekStart(w) {
    const d = w.document;
    const PREF = "calendar.week.start";
    const IDS = ["today-minimonth", "calMinimonth"];
    if (d.documentElement.__mcWkst) {
      return;
    }
    d.documentElement.__mcWkst = true;
    const set = () => {
      const ws = ((Services.prefs.getIntPref(PREF, 0) % 7) + 7) % 7;
      for (const id of IDS) {
        d.getElementById(id)?.setAttribute("data-mc-wkst", String(ws));
      }
    };
    set();
    const obs = { observe: set };
    Services.prefs.addObserver(PREF, obs);
    this.restorers.push(() => {
      Services.prefs.removeObserver(PREF, obs);
      for (const id of IDS) {
        d.getElementById(id)?.removeAttribute("data-mc-wkst");
      }
      delete d.documentElement.__mcWkst;
    });
  }

  // Today-Pane auf heute stellen und die Liste ganz nach oben
  agendaToday(w) {
    try {
      const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
      const now = new Date();
      const dt = cal.dtz.jsDateToDateTime(new Date(now.getFullYear(), now.getMonth(), now.getDate()), cal.dtz.defaultTimezone);
      dt.isDate = true;
      w.TodayPane.setDay(dt);
      // heute ganz oben (darüber die vergangenen Termine des Monats), auch
      // nach dem Neuladen der Termine
      const agenda = w.document.getElementById("agenda");
      if (agenda) {
        delete agenda.__mcAtEnd;
      }
      const top = later => (agenda.__mcScrollToAnchor ? agenda.__mcScrollToAnchor(later) : (agenda.scrollTop = 0));
      if (agenda) {
        top(false);
        w.setTimeout(() => top(true), 150);
      }
    } catch (e) {
      log("agenda today error", String(e).slice(0, 160));
    }
  }

  // Today-Pane auf einen Monat stellen (Pfeile des Mini-Kalenders): im
  // laufenden Monat ab heute, sonst ab dem 1.
  showAgendaMonth(w, year, month) {
    try {
      const { cal } = ChromeUtils.importESModule("resource:///modules/calendar/calUtils.sys.mjs");
      const target = new Date(year, month, 1);
      const now = new Date();
      const day = target.getFullYear() == now.getFullYear() && target.getMonth() == now.getMonth()
        ? now : target;
      const dt = cal.dtz.jsDateToDateTime(new Date(day.getFullYear(), day.getMonth(), day.getDate()), cal.dtz.defaultTimezone);
      dt.isDate = true;
      // vergangener Monat: die Liste beginnt am Ende (jüngste Termine zuerst sichtbar)
      const agenda = w.TodayPane?.agenda || w.document.getElementById("agenda");
      if (agenda) {
        agenda.__mcAtEnd = target < new Date(now.getFullYear(), now.getMonth(), 1);
      }
      w.TodayPane.setDay(dt);
    } catch (e) {
      log("agenda month error", String(e).slice(0, 160));
    }
  }

  // Today-Pane weich ein-/ausblenden wie die Seitenleisten: die Breite
  // gleitet zwischen 0 und voller Breite, der Inhalt behält seine Breite und
  // wird nur zugedeckt. Während der Animation liegt sie über dem Mailbereich
  // (position: absolute) – schob sie ihn pro Bild zur Seite, musste
  // Thunderbird Mailliste und geöffnete Mail jedes Mal neu anordnen (20–35 ms
  // pro Bild, sichtbares Ruckeln). So ändert sich der Mailbereich nur einmal:
  // beim Ausblenden am Anfang, beim Einblenden am Ende, jeweils unter der Pane.
  // reverse: Klick während der Animation kehrt sie an der aktuellen Stelle um
  animateTodayPane(w, command, onDone, reverse = false) {
    const d = w.document;
    const panel = d.getElementById("today-pane-panel");
    if (panel?.__mcAnimating && reverse) {
      panel.__mcReverse?.();
      return;
    }
    if (!panel || panel.__mcAnimating) {
      return;
    }
    // Nachgleiten vom letzten Mal (settleToolbar) beenden, bevor gemessen wird
    panel.__mcSettleStop?.();
    // ebenso ein gerade wachsendes oder schrumpfendes Suchfeld (glideSearch)
    w.__mcSearchGlideStop?.();
    const showing = !w.TodayPane?.isVisible;
    const startMode = panel.currentMode;
    // Lage und Breite von Suchfeld und Knöpfen rechts davon VOR dem Umschalten
    // messen – danach steht die Toolbar schon am Ende (das Suchfeld sprang
    // sonst gleich zu Beginn auf seine neue Breite und Lage)
    // Alle Knöpfe der Zeile, nicht nur ab dem Suchfeld: klappen Knöpfe weiter
    // links ein (Junk, Mark), rückten die übrigen sonst gleich zu Beginn nach
    const content = d.getElementById("unifiedToolbarContent");
    // Auch die Hinweis-Box (Add-on-Puzzle) gleitet mit: sie ist in Thunderbird ein Geschwister der Leiste, kein
    // Kind, und stand sonst gleich im ersten Bild am Ziel (sprang); ohne Symbol ist sie 0 px breit und fällt raus
    const noteBox = d.getElementById("notification-popup-box");
    const kidsAll = content ? [...content.children, ...(noteBox ? [noteBox] : [])] : [];
    const place = li => {
      const r = !li.hidden && li.getBoundingClientRect();
      return r?.width ? r.left : null;
    };
    const fromAll = kidsAll.map(place);
    // dazu die Breite des Suchfelds und Lage/Darstellung der übrigen Knöpfe
    // (für die, die gleich einklappen)
    const searchLi = kidsAll.find(li => li.getAttribute("item-id") == "search-bar");
    const fromSearchW = searchLi && fromAll[kidsAll.indexOf(searchLi)] != null ? searchLi.getBoundingClientRect().width : null;
    const fromBox = kidsAll.map((li, i) => (fromAll[i] != null ? { top: li.getBoundingClientRect().top, display: w.getComputedStyle(li).display } : null));
    // Mailliste: spaces.css begrenzt sie auf den Platz neben der Today-Pane
    // (Mail mindestens 480 px). Ändert sich ihre Breite dadurch, gleitet sie
    // wie die Knöpfe darüber (--mt-list-hold pro Bild) statt am Anfang bzw.
    // Ende um bis zu 18 px zu springen; die Trennlinie in der Toolbar-Zeile
    // gleitet mit
    const listEl = (() => {
      const doc = d.getElementById("tabmail")?.currentTabInfo?.chromeBrowser?.contentDocument;
      return doc?.documentURI?.startsWith("about:3pane") && doc.body?.classList.contains("layout-vertical") ? doc.getElementById("threadPane") : null;
    })();
    const listFrom = listEl?.getBoundingClientRect().width || null;
    // Mail neben der Liste: Die Liste gleitet nur als Element (--mt-list-hold). Füllt Thunderbirds Mailspalte den Rest
    // (--messagePaneSplitter-width: 100%), folgt ihr die Mail von selbst; steht dort eine feste Breite in px (nach
    // jedem gesetzten Maß am Teiler), behält die Listenspalte ihre Breite, neben der schmaleren Liste blieb eine Lücke
    // und die ganze Mail rückte erst im Bild nach dem Ende um bis zu 20 px nach (bzw. sprang beim Ausblenden am
    // Anfang). Abstand der Mail vom Anfang des Fensters vorher und nachher messen und pro Bild nur verschieben, was
    // das Raster nicht selbst nachführt
    // (Mailbereich auch ohne gleitende Liste und in den übrigen Ansichten: seine Endkante folgt unten der Pane)
    const msgEl = (() => {
      const doc = d.getElementById("tabmail")?.currentTabInfo?.chromeBrowser?.contentDocument;
      return doc?.documentURI?.startsWith("about:3pane") ? doc.getElementById("messagePane") : null;
    })();
    const msgWin = msgEl?.ownerDocument.defaultView || null;
    const msgRtl = msgWin ? msgWin.getComputedStyle(msgEl).direction == "rtl" : false;
    const msgStart = () => {
      if (!msgWin || !msgEl.isConnected || !msgEl.offsetWidth) {
        return null;
      }
      return msgRtl ? msgWin.innerWidth - msgEl.offsetLeft - msgEl.offsetWidth : msgEl.offsetLeft;
    };
    const msgFrom = listEl ? msgStart() : null;
    let msgTo = null;
    // Geöffnete Mail: Die Pane liegt während der Bewegung über dem Mailbereich, der seine Breite erst am Ende
    // (Einblenden) bzw. schon am Anfang (Ausblenden) ändert – die Mail wurde nur zugedeckt bzw. aufgedeckt, ihre
    // rechte Seite (Datum, Knöpfe, Zeilenumbruch) sprang dann um die ganze Breite der Pane. Endkante des Mailbereichs
    // ohne Pane und mit Pane im Fluss messen und pro Bild über einen Innenabstand am Ende genau an die Kante der Pane
    // führen (ordnet nur die Mail neu an, nicht Liste und Toolbar)
    const msgEnd = () => {
      if (!msgWin || !msgEl.isConnected || !msgEl.offsetWidth) {
        return null;
      }
      const r = msgEl.getBoundingClientRect();
      return msgRtl ? msgWin.innerWidth - r.left : r.right;
    };
    const msgPadSaved = msgEl ? [msgEl.style.getPropertyValue("padding-inline-end"), msgEl.style.getPropertyPriority("padding-inline-end")] : null;
    const msgPadBase = msgWin && msgEl.isConnected ? parseFloat(msgWin.getComputedStyle(msgEl).paddingInlineEnd) || 0 : 0;
    let msgEndNarrow = showing ? null : msgEnd();
    const lineVars = ["--mc-list-right", "--mc-lh-right"];
    const lineOf = () => lineVars.map(v => parseFloat(barTarget(d).style.getPropertyValue(v)));
    const lineFrom = lineOf();
    let listTo = null, lineTo = null;
    const listToNow = () => {
      listTo = listEl?.isConnected ? listEl.getBoundingClientRect().width || null : null;
      msgTo = msgStart();
      lineTo = lineOf();
    };
    if (showing) {
      command.doCommand();
    }
    const full = panel.getBoundingClientRect().width;
    if (!full) {
      if (!showing) {
        command.doCommand();
      }
      onDone?.();
      return;
    }
    // Verteiler-Hinweis über der geöffneten Mail (#mcListBanner): füllt die Breite des Mailbereichs, der sich nur am
    // Anfang bzw. Ende ändert – Abmelden-Knopf und Kreuz sprangen deshalb am Ende (Einblenden) bzw. Anfang (Ausblenden).
    // Schmale Breite (Pane im Fluss) jetzt messen, breite (Pane darüber) unten; pro Bild dazwischen gleiten
    // (ebenso der Code-Hinweis #mcCodeBanner)
    const bannerEl = (id = "mcListBanner") => {
      const el = d.getElementById("tabmail")?.currentTabInfo?.chromeBrowser?.contentWindow?.messageBrowser?.contentDocument?.getElementById(id);
      return el?.isConnected ? el : null;
    };
    const bannerNarrow = bannerEl()?.getBoundingClientRect().width || null;
    const codeNarrow = bannerEl("mcCodeBanner")?.getBoundingClientRect().width || null;
    const remoteNarrow = bannerEl("mcRemoteBanner")?.getBoundingClientRect().width || null;
    // Mehrfachauswahl-Stapel (#mcConversation.mc-stack): liegt mittig mit Rand in Prozent im Mailbereich und rückte
    // deshalb am Ende des Einblendens (Anfang des Ausblendens) mit dessen neuer Breite um ein paar Pixel – wie den
    // Hinweis pro Bild in der Breite mitführen
    const stackEl = () => {
      const el = d.getElementById("tabmail")?.currentTabInfo?.chromeBrowser?.contentDocument?.querySelector("#mcConversation.mc-stack");
      return el?.isConnected ? el : null;
    };
    const stackNarrow = stackEl()?.getBoundingClientRect().width || null;
    // Aufgaben: Liste, Details, „+“ und Aktionen gleich für das Endmaß
    // rechnen (die Rechnung richtet sich nach dem gemessenen „+“ – bis sie
    // still steht, wie sonst über zwei Bilder verteilt); danach ruht sie bis
    // zum Ende der Animation. Beim Einblenden jetzt, solange die Pane noch
    // mit voller Breite im Fluss liegt
    const sideEdgesNow = () => {
      const bar = d.getElementById("unifiedToolbarContainer");
      panel.__mcEdgeNow = true;
      try {
        for (let i = 0, before = null; i < 4; i++) {
          for (const f of this.sideEdgeUpdaters || []) {
            try {
              f();
            } catch {} // Kandidat fürs Protokoll: Aktualisierung einer Seitenkante fehlgeschlagen (Fenster schon geschlossen ist gewollt)
          }
          const now = barTarget(d).style.getPropertyValue("--mc-tab-offset") + "|" + (bar?.style.getPropertyValue("--mc-task-line") || "");
          if (now == before) {
            break;
          }
          before = now;
        }
      } finally {
        delete panel.__mcEdgeNow;
      }
    };
    // Platzaufteilung der Toolbar (Einzug, Abstand nach „Verfassen“, Suchfeld,
    // eingeklappte Knöpfe) für das Endmaß, bis sie still steht: ein Durchgang
    // gibt dem Abstand nach „Verfassen“ nur den Platz, den der Abstandhalter
    // vor dem Suchfeld gerade hat – den Rest holte erst das Nachmessen nach der
    // Animation, und alle Knöpfe rechts von „Verfassen“ sprangen dann (Mail mit
    // gewählter Nachricht, 1500 px, Ausblenden: 13 px)
    const offsetsNow = () => {
      const bar = barTarget(d).style;
      const vars = ["--mc-toolbar-offset", "--mc-write-gap", "--mc-mid-gap"];
      for (let i = 0, before = null; i < 4; i++) {
        for (const f of this.offsetUpdaters || []) {
          try {
            f();
          } catch {} // Kandidat fürs Protokoll: Aktualisierung eines Abstands fehlgeschlagen (Fenster schon geschlossen ist gewollt)
        }
        const now = vars.map(v => bar.getPropertyValue(v)).join("|");
        if (now == before) {
          break;
        }
        before = now;
      }
    };
    if (showing) {
      d.getElementById("unifiedToolbarContainer")?.style.setProperty("--mc-tp-room", `${Math.round(full)}px`);
      panel.__mcSliding = "in";
      sideEdgesNow();
      // ebenso die Platzaufteilung der Toolbar (Suchfeld, ausgeblendete
      // Pillen): Die Mailliste hat nur jetzt ihr Endmaß – liegt die Pane erst
      // über dem Inhalt, ist der Mailbereich breiter, die Liste reicht weiter
      // nach rechts und es wichen mehr Pillen als am Ende (ESR: ganze Pille
      // „Archivieren | Löschen | Werbung“ weg und am Ende wieder da, Suchfeld
      // sprang um 120 px)
      w.__mcTodayTopSync?.();
      d.getElementById("unifiedToolbarContainer")?.removeAttribute("data-mc-tp-open");
      offsetsNow();
      // Endmaß der Mailliste (die Pane liegt noch im Fluss)
      listToNow();
      msgEndNarrow = msgEnd();
    }
    panel.__mcAnimating = true;
    panel.setAttribute("data-mc-anim", "true"); // Mindestbreite (CSS) solange aussetzen
    // Der Today-Knopf gleitet mit der Kante der Pane herein bzw. hinaus, im
    // Abstand seines Endplatzes (--mc-tp-full, CSS); unter Windows rückte er
    // sonst am Ende des Einblendens nach (gemessen 9 px im schmalen Fenster).
    // Überschrift „Today“ und „+“ liegen in der Pane und gleiten mit ihr.
    if (!showing) {
      d.getElementById("unifiedToolbarContainer")?.removeAttribute("data-mc-tp-open");
    }
    {
      const bar = d.getElementById("unifiedToolbarContainer");
      bar?.style.setProperty("--mc-tp-full", `${Math.round(full)}px`);
      bar?.setAttribute("data-mc-tp-slide", "");
    }
    // Platz für die Today-Pane in der Toolbar beim Einblenden gleich am Anfang
    // (beim Ausblenden erst am Ende, über todayTopSync) – nicht mittendrin
    if (showing) {
      d.getElementById("unifiedToolbarContainer")?.style.setProperty("--mc-tp-room", `${Math.round(full)}px`);
    }
    const DURATION = motionMs(250);
    const curve = cubicBezier(0.25, 0.1, 0.25, 1);
    const PROPS = ["overflow", "clip-path", "min-width", "width", "max-width", "position", "inset-block", "inset-inline-end", "z-index"];
    const saved = PROPS.map(p => [p, panel.style.getPropertyValue(p), panel.style.getPropertyPriority(p)]);
    const box = panel.parentElement;
    const savedBox = box.style.getPropertyValue("position");
    const kids = [...panel.children];
    kids.forEach(k => k.style.setProperty("min-width", `${full}px`));
    box.style.setProperty("position", "relative");
    panel.style.setProperty("position", "absolute", "important");
    panel.style.setProperty("inset-block", "0", "important");
    panel.style.setProperty("inset-inline-end", "0", "important");
    panel.style.setProperty("z-index", "2", "important");
    // Inhalt, der über die schmale Fläche hinausreicht, nur am Ende und unten abschneiden, nicht zur Mail hin und nicht
    // nach oben (Toolbar-Zeile): Schatten links der Linie (::before, auch durch die Toolbar-Zeile) liegt außerhalb der Pane – mit
    // overflow: hidden fehlte er die ganze Bewegung über und tauchte beim Einblenden erst am Ende auf (bzw. verschwand
    // beim Ausblenden gleich zu Beginn)
    const startPad = "-80px", topPad = "-80px";
    const panelRtl = w.getComputedStyle(panel).direction == "rtl";
    panel.style.setProperty("overflow", "visible", "important");
    panel.style.setProperty("clip-path", panelRtl ? `inset(${topPad} ${startPad} 0 0)` : `inset(${topPad} 0 0 ${startPad})`, "important");
    panel.style.setProperty("min-width", "0px", "important");
    // Ausblenden: Thunderbirds Teiler vor der Pane (#today-splitter) lag die ganze Bewegung über noch im Fluss am
    // rechten Rand und verschwand erst mit dem Kommando am Ende – die Vorberechnung der Endlage (sideEdgesNow,
    // offsetsNow) rechnete mit seiner Breite, und am Ende rückten Liste, „+“ und Knöpfe um sie nach (Aufgaben
    // 1200 px: macOS 1 px, Linux-CI 6 px). Er ist durchsichtig und liegt dann ohnehin nicht an der Kante der Pane:
    // schon jetzt aus dem Fluss nehmen, am Ende zurück (Thunderbird blendet ihn mit der Pane aus)
    const splitterEl = showing ? null : d.getElementById("today-splitter");
    const splitterSaved = splitterEl ? [splitterEl.style.getPropertyValue("display"), splitterEl.style.getPropertyPriority("display")] : null;
    splitterEl?.style.setProperty("display", "none", "important");
    // Neuanordnung je Bild eingrenzen (Mail): Die Breite der Pane (absolut in #tabmail-container) und Suchfeld bzw.
    // Fläche oben in der Toolbar ändern sich in jedem Bild; ohne Grenze ordnete Thunderbird dafür jedes Mal das
    // Fenster vom Wurzelelement an neu an (rund 280 Rahmen je Bild im Hauptfenster). „contain: size layout“ macht
    // Toolbar-Kasten und Mailbereich für die Dauer der Bewegung zu eigenen Wurzeln der Neuanordnung; beide behalten
    // ihre Größe (Toolbar-Kasten mit seiner gemessenen Höhe, der Mailbereich füllt den Rest), das Bild bleibt gleich
    // (gemessen: kein Element und kein Bildpunkt verschoben). Nur in Mail: in Aufgaben liegt das Suchfeld der
    // Aufgaben fest positioniert im Mailbereich und hätte sich mit der Grenze verschoben
    const containMode = d.getElementById("tabmail")?.currentTabInfo?.mode?.name;
    const containEls = ["mail3PaneTab", "mailMessageTab"].includes(containMode) ? [d.getElementById("navigation-toolbox"), box].filter(Boolean) : [];
    const containSaved = containEls.map(el => ["contain", "height"].map(prop => [prop, el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]));
    containEls.forEach(el => {
      if (el != box) {
        el.style.setProperty("height", `${el.getBoundingClientRect().height}px`, "important");
      }
      el.style.setProperty("contain", "size layout", "important");
    });
    const setW = v => {
      panel.style.setProperty("width", `${v}px`, "important");
      panel.style.setProperty("max-width", `${v}px`, "important");
    };
    const bannerWide = bannerNarrow ? bannerEl()?.getBoundingClientRect().width || null : null;
    const bannerFollow = bannerNarrow && bannerWide && Math.abs(bannerWide - bannerNarrow) >= 1 ? bannerEl() : null;
    const codeWide = codeNarrow ? bannerEl("mcCodeBanner")?.getBoundingClientRect().width || null : null;
    const codeFollow = codeNarrow && codeWide && Math.abs(codeWide - codeNarrow) >= 1 ? bannerEl("mcCodeBanner") : null;
    const remoteWide = remoteNarrow ? bannerEl("mcRemoteBanner")?.getBoundingClientRect().width || null : null;
    const remoteFollow = remoteNarrow && remoteWide && Math.abs(remoteWide - remoteNarrow) >= 1 ? bannerEl("mcRemoteBanner") : null;
    const stackWide = stackNarrow ? stackEl()?.getBoundingClientRect().width || null : null;
    const stackFollow = stackNarrow && stackWide && Math.abs(stackWide - stackNarrow) >= 1 ? stackEl() : null;
    const msgEndWide = msgEndNarrow != null ? msgEnd() : null;
    const msgEdgeRide = msgEndWide != null && msgEndWide - msgEndNarrow >= 1;
    const msgMarginSaved = msgEl ? [msgEl.style.getPropertyValue("margin-inline-start"), msgEl.style.getPropertyPriority("margin-inline-start")] : null;
    let msgMargin = 0; // Außenabstand am Anfang der Mail (statt Verschiebung, siehe ride)
    const moveBanner = value => {
      const share = Math.min(1, Math.max(0, value / full));
      for (const [el, wide, narrow] of [[bannerFollow, bannerWide, bannerNarrow], [codeFollow, codeWide, codeNarrow], [remoteFollow, remoteWide, remoteNarrow], [stackFollow, stackWide, stackNarrow]]) {
        if (!el?.isConnected) {
          continue;
        }
        const wNow = wide - (wide - narrow) * share;
        el.style.setProperty("box-sizing", "border-box", "important");
        el.style.setProperty("width", `${wNow.toFixed(2)}px`, "important");
      }
    };
    // Mitgleiten ohne Neuanordnung: Toolbar-Zeile und Inhalt ändern ihr
    // Layout nur einmal (Anfang bzw. Ende). Dazwischen werden Suchfeld und
    // Knöpfe rechts davon sowie „Bearbeiten“ im Adressbuch nur verschoben
    // (transform), die Überschrift oben steht schon an ihrem Endplatz und wird
    // von der Fläche aufgedeckt
    const row = d.getElementById("unifiedToolbarContainer");
    const rtl = w.getComputedStyle(d.documentElement).direction == "rtl" ? -1 : 1;
    const editBlock = d.getElementById("tabmail")?.currentTabInfo?.browser?.contentDocument?.querySelector("#detailsActions .edit-block");
    // Die Toolbar-Zeile bekommt gleich ihr Endmaß (einmal neu anordnen),
    // Suchfeld und Knöpfe rechts werden dann vom alten an den neuen Platz
    // geschoben – in beide Richtungen gleich
    if (showing) {
      panel.__mcAnimating = false; // (sync misst sonst nicht)
      panel.__mcFullW = full; // (die feste Breite gilt mit data-mc-anim nicht – nicht neu messen)
      w.__mcTodayTopSync?.();
      delete panel.__mcFullW;
      panel.__mcAnimating = true;
      row?.removeAttribute("data-mc-tp-open");
    } else {
      row?.style.setProperty("--mc-tp-room", "0px");
      // Ausblenden: die Pane liegt schon über dem Inhalt – Endmaß ohne sie
      panel.__mcSliding = "out";
      sideEdgesNow();
    }
    // Platzaufteilung der Toolbar (Suchfeldbreite, eingeklappte Knöpfe) gleich
    // für das Endmaß berechnen, nicht erst nach der Animation (beim Einblenden
    // schon oben, solange die Pane im Fluss lag)
    if (!showing) {
      panel.__mcAnimating = false;
      offsetsNow();
      panel.__mcAnimating = true;
      // Endmaß der Mailliste (die Pane liegt schon über dem Inhalt)
      listToNow();
    }
    // Liste gleitet nur, wenn sich ihre Breite ändert; solange hält
    // __mcListRide das Nachmessen der Toolbar-Kanten an (oberflaeche.js) –
    // Knöpfe und Trennlinie gleiten hier mit derselben Kurve
    const listRide = listFrom && listTo && Math.abs(listTo - listFrom) >= 0.5;
    if (listRide) {
      panel.__mcListRide = true;
    }
    const lineRide = listRide && lineFrom.every(Number.isFinite) && lineTo.every(Number.isFinite);
    const msgRide = listRide && msgFrom != null && msgTo != null && Math.abs(msgTo - msgFrom) >= 1;
    const toAll = kidsAll.map(place);
    // gleiten: vorher und nachher sichtbar; erscheinen: werden eingeblendet
    const riders = kidsAll.filter((_, i) => fromAll[i] != null && toAll[i] != null);
    const from = kidsAll.map((_, i) => fromAll[i]).filter((_, i) => fromAll[i] != null && toAll[i] != null);
    const to = kidsAll.map((_, i) => toAll[i]).filter((_, i) => fromAll[i] != null && toAll[i] != null);
    const appear = kidsAll.filter((_, i) => fromAll[i] == null && toAll[i] != null);
    // einklappende Knöpfe: an ihrer alten Stelle stehen lassen (außerhalb des
    // Flusses, das Endmaß der Zeile bleibt) und ausblenden
    const vanish = kidsAll.filter((li, i) => fromAll[i] != null && toAll[i] == null && li.hasAttribute("mc-squeezed"));
    const vanishShift = vanish.map(li => {
      const i = kidsAll.indexOf(li);
      li.style.setProperty("--mc-vanish-display", fromBox[i].display);
      li.setAttribute("data-mc-vanish", "");
      const r = li.getBoundingClientRect();
      return `translate(${(fromAll[i] - r.left).toFixed(2)}px, ${(fromBox[i].top - r.top).toFixed(2)}px)`;
    });
    vanish.forEach((li, i) => (li.style.transform = vanishShift[i]));
    // Suchfeld: Breite stufenlos vom alten zum neuen Maß (der Rahmen steht
    // schon am Endmaß, das Feld darin reicht weiter bzw. weniger weit)
    const toSearchW = searchLi && fromSearchW != null && toAll[kidsAll.indexOf(searchLi)] != null ? searchLi.getBoundingClientRect().width : null;
    const searchExtra = toSearchW != null ? fromSearchW - toSearchW : 0;
    // Anteil der Bewegung p (0 → 1); das Layout steht schon am Ende (to),
    // Suchfeld und Knöpfe gleiten von ihrer alten an die neue Stelle, das
    // Suchfeld ändert dabei stufenlos seine Breite (die Stufe – nur Lupe,
    // „Search“, ganzer Text – folgt ihr; am Ende wird nichts neu bestimmt)
    const ride = value => {
      const p = showing ? value / full : 1 - value / full;
      riders.forEach((li, i) => {
        const shift = (from[i] - to[i]) * (1 - p);
        li.style.transform = Math.abs(shift) >= 0.5 ? `translateX(${shift}px)` : "";
      });
      appear.forEach(li => li.style.setProperty("opacity", p.toFixed(3)));
      // in der ersten Hälfte weg – die Nachbarn gleiten an ihren Platz
      vanish.forEach(li => li.style.setProperty("opacity", Math.max(0, 1 - 2 * p).toFixed(3)));
      if (Math.abs(searchExtra) >= 0.5) {
        searchLi.style.setProperty("--mc-search-extra", `${(searchExtra * (1 - p)).toFixed(2)}px`);
      }
      if (editBlock) {
        editBlock.style.transform = value ? `translateX(${-value * rtl}px)` : "";
      }
      moveBanner(value);
      if (msgEdgeRide && msgEl.isConnected) {
        // Ziel: Endkante mit Pane (ganz eingeblendet) bis ohne Pane, im Anteil ihrer Breite. Außen- und Innenabstand
        // ändern die Außenkante nicht, sie bleibt die ganze Bewegung bei msgEndWide (gemessen: in jedem Bild gleich) –
        // darum ohne Messen und vor der Liste unten setzen: msgStart() ordnet dann Liste und Mail in einem Durchgang neu
        // an; stand der Innenabstand dahinter, ordnete er den Mailbereich in jedem Bild ein zweites Mal an (66 Rahmen)
        const share = Math.min(1, Math.max(0, value / full));
        const extra = Math.max(0, msgEndWide - (msgEndWide - (msgEndWide - msgEndNarrow) * share));
        msgEl.style.setProperty("padding-inline-end", `${(msgPadBase + extra).toFixed(2)}px`, "important");
        // „No Message Selected“ (::before, absolut über dem ganzen Mailbereich samt Innenabstand) ebenso an der Kante
        // der Pane enden lassen: sonst stand der Text mittig samt der Fläche unter der Pane und sprang am Ende des
        // Einblendens bzw. am Anfang des Ausblendens um die halbe Breite der Pane
        msgEl.style.setProperty("--mc-empty-end", `${extra.toFixed(2)}px`);
      }
      if (listRide && listEl.isConnected) {
        listEl.style.setProperty("--mt-list-hold", `${(listFrom + (listTo - listFrom) * p).toFixed(2)}px`);
        if (lineRide) {
          lineVars.forEach((v, i) => barTarget(d).style.setProperty(v, `${(lineFrom[i] + (lineTo[i] - lineFrom[i]) * p).toFixed(2)}px`));
        }
        // (msgStart misst die Lage im Raster ohne die Verschiebung; unter 1 px führt das Raster selbst nach)
        // Folgt die Endkante der Pane (unten), rückt nur der Anfang der Mail über einen Außenabstand an die Liste,
        // die Endkante bleibt am Ende ihrer Spalte: Hat die Mailspalte eine feste Breite (ESR: Teiler ohne
        // „resize-with-window“, die Liste füllt den Rest), schob die Verschiebung die ganze Mail nach links, rechts
        // davon blieb ein leerer Streifen in Breite der Pane und die Mail konnte deren Kante nicht folgen
        const msgNow = msgRide ? msgStart() - (msgEdgeRide ? msgMargin : 0) : null;
        if (msgNow != null) {
          const shift = msgFrom + (msgTo - msgFrom) * p - msgNow;
          if (msgEdgeRide) {
            msgMargin = Math.abs(shift) >= 1 ? shift : 0;
            msgEl.style.setProperty("margin-inline-start", `${msgMargin.toFixed(2)}px`, "important");
          } else {
            msgEl.style.transform = Math.abs(shift) >= 1 ? `translateX(${((msgRtl ? -1 : 1) * shift).toFixed(2)}px)` : "";
          }
        }
      }
    };
    // Grauer Kreis im Mini-Kalender schon jetzt auf den obersten sichtbaren
    // Tag der Liste (beim Einblenden, einmal vor dem ersten Bild), nicht erst
    // mit dem Scroll-Ereignis am Ende: sonst stand er die ganze Animation auf
    // einem alten Tag und sprang dann. Nicht je Bild: das ordnete in jedem
    // Bild neu an (Windows-CI 4.12. Lauf 47255927032: Neuanordnung je Bild
    // beim Einblenden 1001 statt rund 880, Prüfung „flüssig“ rot)
    const agendaFollow = showing ? d.getElementById("agenda")?.__mcFollow : null;
    agendaFollow?.();
    if (showing) {
      setW(0);
      ride(0);
      // Fläche und Today-Knopf der Toolbar-Zeile schon im ersten Bild auf
      // Breite 0 (die Bewegung beginnt erst zwei Bilder später): sync() oben
      // hatte für die Messungen die volle Breite gesetzt, und bis zum ersten
      // Schritt standen Kopf und Knopf ein, zwei Bilder lang schon am
      // Endplatz und sprangen dann zurück
      w.__mcTodayTopSync?.(0);
    } else {
      ride(full);
    }
    // Fortschritt k läuft vor (dir 1) oder nach einer Umkehr zurück (dir -1)
    let k = 0, dir = 1, last = null;
    panel.__mcReverse = () => {
      dir = -dir;
    };
    const step = now => {
      k = Math.min(1, Math.max(0, k + dir * bildAnteil(now, last, DURATION))); // (höchstens BILD_MAX_MS je Bild)
      last = now;
      const value = full * (showing ? curve(k) : 1 - curve(k));
      setW(value);
      w.__mcTodayTopSync?.(value);
      if (dir > 0 ? k < 1 : k > 0) {
        ride(value);
        w.requestAnimationFrame(step);
        return;
      }
      const shown = showing == (k >= 1);
      // Knöpfe und Suchfeld im letzten Bild mit der Pane an ihren Endplatz (Kurve am Ende): ohne das standen sie noch
      // um den Rest des vorletzten Bilds verschoben, und das Nachgleiten unten schob diesen Rest nach dem Ende der Pane
      // nach (bei langen Bildern über 1 px, Linux-CI beta: 2 px)
      if (shown == showing) {
        ride(value);
      }
      // Lage von Knöpfen und Suchfeld im letzten Bild (samt Verschiebung) – Ausgang für das Nachgleiten unten
      const lastShown = shown == showing ? riders.map(li => (li.isConnected ? place(li) : null)) : null;
      const lastSearchW = lastShown && toSearchW != null && searchLi.isConnected ? searchLi.getBoundingClientRect().width : null;
      delete panel.__mcReverse;
      for (const [prop, value, prio] of saved) {
        if (value) {
          panel.style.setProperty(prop, value, prio);
        } else {
          panel.style.removeProperty(prop);
        }
      }
      kids.forEach(k2 => k2.style.removeProperty("min-width"));
      if (splitterSaved?.[0]) {
        splitterEl.style.setProperty("display", ...splitterSaved);
      } else {
        splitterEl?.style.removeProperty("display");
      }
      if (savedBox) {
        box.style.setProperty("position", savedBox);
      } else {
        box.style.removeProperty("position");
      }
      containEls.forEach((el, i) => {
        for (const [prop, value, prio] of containSaved[i]) {
          if (value) {
            el.style.setProperty(prop, value, prio);
          } else {
            el.style.removeProperty(prop);
          }
        }
      });
      if (!shown && panel.currentMode != startMode && typeof panel.isVisible == "function") {
        // inzwischen Bereich gewechselt: im Ausgangsbereich zuklappen
        // (sonst bliebe die Pane dort offen, das Kommando gilt nur für den aktuellen)
        if (panel.isVisible(startMode)) {
          const modes = (panel.getAttribute("collapsedinmodes") || "").split(",").filter(Boolean);
          panel.setAttribute("collapsedinmodes", [...modes, startMode].join(","));
          Services.xulStore.persist(panel, "collapsedinmodes");
        }
      } else if (!shown && w.TodayPane?.isVisible) {
        command.doCommand();
      }
      panel.__mcAnimating = false;
      delete panel.__mcSliding;
      panel.removeAttribute("data-mc-anim");
      w.__mcTodayTopSync?.();
      // Layout ist jetzt am Endplatz – Verschiebungen weg (im selben Bild)
      riders.forEach(li => (li.style.transform = ""));
      appear.forEach(li => li.style.removeProperty("opacity"));
      vanish.forEach(li => {
        li.removeAttribute("data-mc-vanish");
        li.style.removeProperty("--mc-vanish-display");
        li.style.removeProperty("opacity");
        li.style.transform = "";
      });
      searchLi?.style.removeProperty("--mc-search-extra");
      if (editBlock) {
        editBlock.style.transform = "";
      }
      for (const el of [bannerFollow, codeFollow, remoteFollow, stackFollow]) {
        if (el?.isConnected) {
          el.style.removeProperty("width");
          el.style.removeProperty("box-sizing");
        }
      }
      listEl?.style.removeProperty("--mt-list-hold");
      if (msgRide) {
        msgEl.style.removeProperty("transform");
      }
      if (msgEdgeRide) {
        msgEl.style.removeProperty("--mc-empty-end");
        for (const [prop, saved] of [["padding-inline-end", msgPadSaved], ["margin-inline-start", msgMarginSaved]]) {
          if (saved[0]) {
            msgEl.style.setProperty(prop, ...saved);
          } else {
            msgEl.style.removeProperty(prop);
          }
        }
      }
      delete panel.__mcListRide;
      row?.removeAttribute("data-mc-tp-slide");
      row?.style.removeProperty("--mc-tp-full");
      // Toolbar einmal neu anordnen (während der Animation ausgesetzt)
      for (const f of [...(this.sideEdgeUpdaters || []), ...(this.offsetUpdaters || [])]) {
        try {
          f();
        } catch {} // Kandidat fürs Protokoll: Neuanordnung der Toolbar fehlgeschlagen (Fenster schon geschlossen ist gewollt)
      }
      // Sicherheitsnetz: Weicht die Neuanordnung jetzt von der Endlage ab, die am Anfang vorberechnet wurde und an der
      // Knöpfe und Suchfeld im letzten Bild standen, gleitet der Rest in 120 ms nach statt zu springen (Board: auf dem
      // Rechner des Maintainers sprangen am Ende alle Knöpfe, im Testprofil nicht nachstellbar). Mit
      // extensions.mailcards.debug steht dann eine Zeile mit den Maßen im Protokoll (ohne Inhalte)
      if (lastShown) {
        settleToolbar(lastShown, lastSearchW);
      }
      d.getElementById("agenda")?.dispatchEvent(new w.Event("scroll"));
      onDone?.();
    };
    const settleToolbar = (lastShown, lastSearchW) => {
      const nowAll = riders.map(li => (li.isConnected ? place(li) : null));
      const shifts = nowAll.map((now, i) => (now == null || lastShown[i] == null ? 0 : lastShown[i] - now));
      const nowSearchW = lastSearchW != null && place(searchLi) != null ? searchLi.getBoundingClientRect().width : null;
      const searchRest = nowSearchW != null ? lastSearchW - nowSearchW : 0;
      if (!shifts.some(s => Math.abs(s) >= 1) && Math.abs(searchRest) < 1) {
        return;
      }
      // (Abweichung von der vorberechneten Endlage; ein Rest unter 1 px aus dem letzten Bild der Kurve ist keine)
      const off = nowAll.map((now, i) => [riders[i].getAttribute("item-id") || riders[i].id, now == null ? 0 : Math.round((to[i] - now) * 10) / 10])
        .filter(([, s]) => Math.abs(s) >= 1);
      if (off.length || nowSearchW != null && Math.abs(toSearchW - nowSearchW) >= 1) try {
        const bar = barTarget(d).style;
        debugLog("today-pane: Leiste weicht am Ende ab", JSON.stringify({
          showing, win: w.outerWidth, dpr: w.devicePixelRatio, pane: Math.round(full),
          paneNow: Math.round(panel.getBoundingClientRect().width), list: listTo && Math.round(listTo),
          font: Services.prefs.getIntPref("mail.uifontsize", 0), density: Services.prefs.getIntPref("mail.uidensity", -1),
          search: [fromSearchW && Math.round(fromSearchW), toSearchW && Math.round(toSearchW), nowSearchW && Math.round(nowSearchW)],
          off, vars: ["--mc-toolbar-offset", "--mc-write-gap", "--mc-mid-gap", "--mc-tab-offset"].map(v => bar.getPropertyValue(v)),
        }));
      } catch {} // Kandidat fürs Protokoll: Diagnose der Endlage fehlgeschlagen (nur Protokoll)
      const SETTLE = motionMs(120);
      let t0 = null, stopped = false;
      const apply = p => {
        riders.forEach((li, i) => {
          const s = shifts[i] * (1 - p);
          li.style.transform = Math.abs(shifts[i]) >= 1 && Math.abs(s) >= 0.25 ? `translateX(${s.toFixed(2)}px)` : "";
        });
        if (Math.abs(searchRest) >= 1) {
          const s = searchRest * (1 - p);
          if (Math.abs(s) >= 0.25) {
            searchLi.style.setProperty("--mc-search-extra", `${s.toFixed(2)}px`);
          } else {
            searchLi.style.removeProperty("--mc-search-extra");
          }
        }
      };
      panel.__mcSettleStop = () => {
        stopped = true;
        delete panel.__mcSettleStop;
        apply(1);
      };
      apply(0);
      const tick = now => {
        if (stopped) {
          return;
        }
        t0 ??= now;
        const k = SETTLE ? Math.min(1, (now - t0) / SETTLE) : 1;
        apply(curve(k));
        if (k < 1) {
          w.requestAnimationFrame(tick);
        } else {
          panel.__mcSettleStop?.();
        }
      };
      w.requestAnimationFrame(tick);
    };
    w.requestAnimationFrame(() => w.requestAnimationFrame(step));
  }

  // Today-Pane in allen Bereichen außer dem Kalender (der zeigt den Tag selbst):
  // Thunderbird kennt sie nur in Mail, Aufgaben, Chat und Termin-Tabs –
  // Adressbuch, Einstellungen und übrige Tabs (Modus „special“) kommen dazu,
  // auch für ihre Teile (Minimonat, Termine, Aufgaben). Nach der
  // Erstinstallation einmal überall eingeblendet; danach gilt die eigene Wahl
  // Today-Pane überall gleich (wie in der Mail): Thunderbird merkt sich je
  // Bereich, ob Minikalender und Terminliste zu sind – im Chat z. B. aus
  // einem früheren Umschalten „nur Aufgaben“; den Umschalter dafür blendet
  // halo.spaces aus, die Pane blieb dort leer. Jeden Bereich wie Mail
  // (beim Start und bei jedem Wechsel des Bereichs)
  syncTodayModes(w) {
    const d = w.document;
    try {
      const panel = d.getElementById("today-pane-panel");
      const modes = (panel?.getAttribute("mode") || "").split(",").filter(m => m && m != "calendar");
      for (const id of ["agenda-panel", "today-minimonth-box", "mini-day-box", "today-none-box"]) {
        const box = d.getElementById(id);
        if (!box?.hasAttribute("collapsedinmodes") || box.getAttribute("collapsedinmodes") == ",") {
          continue;
        }
        const was = box.getAttribute("collapsedinmodes").split(",").filter(Boolean);
        const set = new Set(was);
        const mailClosed = set.has("mail");
        for (const m of modes) {
          mailClosed ? set.add(m) : set.delete(m);
        }
        const now = [...set].join(",");
        if (now != was.join(",")) {
          box.setAttribute("collapsedinmodes", now || ",");
          Services.xulStore.persist(box, "collapsedinmodes");
          if (typeof box.isVisible == "function") {
            box.collapsed = !box.isVisible();
          }
        }
      }
    } catch (e) {
      log("today pane modes error", String(e).slice(0, 160));
    }
  }

  todayPaneEverywhere(w) {
    const d = w.document;
    const panel = d.getElementById("today-pane-panel");
    if (!panel || panel.__mcEverywhere) {
      return;
    }
    panel.__mcEverywhere = true;
    // (der Aufgabenteil unten bleibt außen vor: die Today-Pane zeigt überall nur
    // Minikalender und Termine, wie in der Mail)
    for (const box of [panel, ...panel.querySelectorAll("[mode]")].filter(b => b.id != "todo-tab-panel")) {
      const modes = box.getAttribute("mode").split(",");
      const widths = (box.getAttribute("modewidths") || "").split(",");
      const pairs = modes.map((m, i) => [m, widths[i] || "200"]).filter(([m]) => !(box == panel && m == "calendar"));
      if (modes.includes("mail") && !modes.includes("special")) {
        pairs.push(["special", widths[modes.indexOf("mail")] || "200"]);
      }
      box.setAttribute("mode", pairs.map(([m]) => m).join(","));
      if (box.hasAttribute("modewidths")) {
        box.setAttribute("modewidths", pairs.map(([, v]) => v).join(","));
      }
    }
    const PREF = "extensions.mailcards.todayPaneEverywhere";
    if (this.firstInstall && !Services.prefs.getBoolPref(PREF, false)) {
      panel.setAttribute("collapsedinmodes", ","); // (Thunderbirds Zeichen für „nirgends zu“)
      Services.xulStore.persist(panel, "collapsedinmodes");
      Services.prefs.setBoolPref(PREF, true);
    }
    // Ansicht für den aktuellen Bereich neu bestimmen (Thunderbird tut das sonst
    // erst beim nächsten Bereichswechsel)
    try {
      panel.setVisible(panel.isVisible(w.gCurrentMode), false, true);
    } catch (e) {
      log("today pane modes error", e);
    }
  }

  // Heute-Leiste (Aufgaben/Termine rechts) gehört nicht in den Chat – wie in
  // Apples Nachrichten-App. Einmalig für den Chat-Bereich ausblenden; danach
  // gilt wieder, was man selbst einstellt.
  hideTodayPaneInChatOnce(w) {
    const PREF = "extensions.mailcards.todayPaneChatHidden";
    if (Services.prefs.getBoolPref(PREF, false)) {
      return;
    }
    // neu installiert: Today-Pane überall außer im Kalender (todayPaneEverywhere)
    if (this.firstInstall) {
      Services.prefs.setBoolPref(PREF, true);
      return;
    }
    const pane = w.document.getElementById("today-pane-panel");
    if (!pane) {
      return;
    }
    const modes = new Set((pane.getAttribute("collapsedinmodes") || "").split(",").filter(Boolean));
    modes.add("chat");
    pane.setAttribute("collapsedinmodes", [...modes].join(","));
    Services.xulStore.persist(pane, "collapsedinmodes");
    if (w.gCurrentMode == "chat") {
      w.TodayPane?.setVisible?.(false);
    }
    Services.prefs.setBoolPref(PREF, true);
  }

  // Termin-Details: an den Inhalt anpassen (mindestens 480 px breit, höchstens
  // so groß wie der Bildschirm) und iClouds Platzhalter-Erinnerung ausblenden
  // (Apple legt für Standard-Erinnerungen eine feste vom 1. April 1976 an)
  tidyEventDialog(dlg, tries = 0) {
    try {
      if (dlg.__mcTidy) {
        return;
      }
      const frame = dlg.document.getElementById("calendar-item-panel-iframe")?.contentDocument;
      if ((!frame || frame.readyState != "complete" || !frame.querySelector("label")) && tries < 20) {
        dlg.setTimeout(() => this.tidyEventDialog(dlg, tries + 1), 250);
        return;
      }
      const strip = text => text.replace(/\s*:\s*$/, "").replace(/:\s+$/, "");
      // Fenstertitel „Neuer Termin:“ → „Neuer Termin“ (auch nach Änderungen)
      const fixTitle = () => {
        const t = dlg.document.title;
        const fixed = t.replace(/:\s*$/, "");
        if (fixed != t) {
          dlg.document.title = fixed;
        }
      };
      fixTitle();
      const titleEl = dlg.document.querySelector("title");
      if (titleEl) {
        new dlg.MutationObserver(fixTitle).observe(titleEl, { childList: true, characterData: true, subtree: true });
      }
      const idoc = dlg.document.getElementById("calendar-item-panel-iframe")?.contentDocument;
      if (!idoc) {
        return;
      }
      // Beschriftungen und Reiter ohne Doppelpunkt (Fluent setzt sie neu → beobachten)
      const fixLabels = () => {
        for (const el of idoc.querySelectorAll("label, tab")) {
          const v = el.getAttribute("value");
          if (v && /:\s*$/.test(v)) {
            el.setAttribute("value", strip(v));
          }
          const l = el.getAttribute("label");
          if (l && /:\s*$/.test(l)) {
            el.setAttribute("label", strip(l));
          }
          if (!v && !l && el.childElementCount == 0 && /:\s*$/.test(el.textContent)) {
            el.textContent = strip(el.textContent);
          }
        }
      };
      dlg.__mcTidy = true;
      fixLabels();
      // nach dem Schließen meldet das Formular noch Änderungen (Abbau, Wochenbeginn): das geschlossene Fenster
      // nicht mehr aufrufen – die ESR wirft dann NS_ERROR_NOT_INITIALIZED in die Fehlerkonsole
      const labelObserver = new dlg.MutationObserver(() => {
        if (dlg.closed) {
          labelObserver.disconnect();
          return;
        }
        dlg.setTimeout(fixLabels, 0);
      });
      labelObserver.observe(idoc.documentElement, {
        subtree: true, attributes: true, attributeFilter: ["value", "label"], childList: true, characterData: true,
      });
      dlg.addEventListener("unload", () => labelObserver.disconnect(), { once: true });
    } catch (e) {
      log("event dialog tidy error", String(e).slice(0, 120));
    }
  }

  // Beschreibung im Termin-Fenster: Systemschrift 13 px als Benutzer-
  // Stylesheet im Editor-Dokument – kein <style> und kein Inline-Stil, die
  // landeten sonst im gespeicherten Text der Beschreibung. Ebenso im
  // Lesefenster (Termin → Öffnen), dort mit selector ".item-description"
  styleItemDescription(iw, tries = 0, selector = "#item-description") {
    try {
      if (iw.closed || !Services.prefs.getBoolPref("extensions.mailcards.bundledTheme", true)) {
        return;
      }
      const cw = iw.document.querySelector(selector)?.contentWindow;
      const doc = cw?.document;
      // gleich setzen (ab Thunderbird 160 hängt editorContent.css nicht mehr als
      // <link> im Dokument, auf das bisher gewartet wurde); noch 5 s nachsehen,
      // ob der Editor sein Dokument ersetzt hat, dann dort erneut
      if (doc?.body && !doc.__mcDescSheet) {
        cw.windowUtils.loadSheetUsingURIString(`resource://mailcards/event-description.css?v=${extensionVersion}`, cw.windowUtils.USER_SHEET);
        doc.__mcDescSheet = true;
        // Windows, Linux: Inter für Platzhalter und Notiz, als erste Schrift der Liste – unter Linux ersetzt das
        // System schon „-apple-system“ durch DejaVu Sans, ein Name dahinter käme nie dran
        if (Services.appinfo.OS != "Darwin") {
          cw.windowUtils.loadSheetUsingURIString(`data:text/css,${encodeURIComponent('body { font-family: "Inter", system-ui, sans-serif; }')}`,
            cw.windowUtils.USER_SHEET);
        }
        addDocumentFont(iw, cw); // die Schrift selbst: das Dokument darf sie nicht laden
      }
      if (tries < 20) {
        iw.setTimeout(() => this.styleItemDescription(iw, tries + 1, selector), 250);
      }
    } catch (e) {
      log("item description sheet error", String(e).slice(0, 120));
    }
  }

  // Kalendersymbol wie das App-Symbol von Apple Kalender: Monat klein in Rot,
  // darunter groß der Tag des Termins (bzw. der Aufgabe oder Erinnerung)
  alarmDateIcon(dlg, item) {
    try {
      const doc = dlg.document;
      const ev = item.item, alarm = item.alarm;
      if (!ev) {
        return;
      }
      let date = ev.startDate || ev.entryDate || ev.dueDate || alarm?.alarmDate;
      if (!date) {
        return;
      }
      date = date.getInTimezone(dlg.cal?.dtz?.defaultTimezone || date.timezone);
      const X = "http://www.w3.org/1999/xhtml";
      // wie die Mitteilung von Apple Kalender: kleine graue Kopfzeile mit dem
      // Namen des Kalenders über dem Titel, Pfeil rechts oben öffnet den
      // Termin im Kalender (statt des Links „Details…“)
      const block = item.querySelector(".alarm-calendar-event");
      if (!block) {
        return; // Eintrag noch nicht aufgebaut – beim nächsten Messen
      }
      let head = item.querySelector(".mc-alarm-cal");
      if (!head) {
        head = doc.createElementNS(X, "div");
        head.className = "mc-alarm-cal";
        block.prepend(head);
      }
      if (head && head.textContent != (ev.calendar?.name || "")) {
        head.textContent = ev.calendar?.name || "";
      }
      if (!item.querySelector(".mc-alarm-open")) {
        const open = doc.createElementNS(X, "button");
        open.type = "button";
        open.className = "mc-alarm-open";
        open.title = tr("Show in Calendar");
        open.setAttribute("aria-label", tr("Show in Calendar"));
        open.addEventListener("click", event => {
          event.stopPropagation();
          this.showAlarmItem(item.item);
        });
        block.append(open);
      }
      const key = `${date.year}-${date.month}-${date.day}`;
      let box = item.querySelector(".mc-alarm-date");
      if (box?.dataset.key == key) {
        return;
      }
      if (!box) {
        box = doc.createElementNS(X, "div");
        box.className = "mc-alarm-date";
        box.append(doc.createElementNS(X, "span"), doc.createElementNS(X, "span"));
        box.firstChild.className = "mc-alarm-month";
        box.lastChild.className = "mc-alarm-day";
        const img = item.querySelector(".alarm-calendar-image");
        (img?.parentNode || item).insertBefore(box, img || item.firstChild);
      }
      const js = new Date(date.year, date.month, date.day);
      const locale = Services.locale.appLocaleAsBCP47;
      box.dataset.key = key;
      box.firstChild.textContent = new Intl.DateTimeFormat(locale, { month: "short" }).format(js).replace(/\.$/, "");
      box.lastChild.textContent = String(date.day);
    } catch (e) {
      log("alarm icon error", String(e).slice(0, 120));
    }
  }

  // Pfeil der Erinnerung: Kalender-Bereich in der Monatsansicht, Termin
  // gewählt und seine Details offen
  async showAlarmItem(ev) {
    try {
      const w = Services.wm.getMostRecentWindow("mail:3pane");
      if (!w || !ev) {
        return;
      }
      w.focus();
      w.document.getElementById("tabmail")?.openTab("calendar");
      (w.switchCalendarView || w.switchToView)?.("month");
      const start = ev.startDate || ev.entryDate || ev.dueDate;
      if (start) {
        w.goToDate?.(start);
      }
      await new Promise(r => w.setTimeout(r, 300));
      try {
        w.currentView?.().setSelectedItems([ev]);
      } catch {} // gewollt: Ansicht kann das Element nicht wählen, der Dialog öffnet trotzdem
      w.modifyEventWithDialog?.(ev, true);
    } catch (e) {
      log("alarm open error", String(e).slice(0, 120));
    }
  }

  fitAlarmDialog(dlg) {
    const ALARM_WIDTH = 346;
    try {
      const doc = dlg.document;
      const list = doc.getElementById("alarm-richlist");
      if (!list) {
        return;
      }
      const fit = () => {
        if (dlg.closed) {
          return;
        }
        const items = [...list.children].filter(i => i.getBoundingClientRect().height);
        // wie Apple Kalender: „Alle …“-Knöpfe nur bei mehreren Erinnerungen,
        // Datumssymbol (Monat/Tag) des Termins statt des Liniensymbols
        const multi = list.children.length > 1;
        if (doc.documentElement.hasAttribute("mc-alarm-multi") != multi) {
          doc.documentElement.toggleAttribute("mc-alarm-multi", multi);
          // die Knopfzeile erscheint bzw. geht – gleich danach nachmessen (per
          // Zeitgeber: verdeckte Fenster zeichnen kein nächstes Bild)
          dlg.setTimeout(fit, 50);
        }
        for (const item of list.children) {
          this.alarmDateIcon(dlg, item);
        }
        if (!items.length) {
          return;
        }
        // höchstens vier Einträge ohne Scrollen, darüber scrollt die Liste
        const shown = items.slice(0, 4);
        const cs = dlg.getComputedStyle(list);
        let content = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
        for (const item of shown) {
          const ics = dlg.getComputedStyle(item);
          content += item.getBoundingClientRect().height + (parseFloat(ics.marginTop) || 0) + (parseFloat(ics.marginBottom) || 0);
        }
        // Fensterinhalt (Körper) statt Fensterhöhe: ohne Titelleiste ragt er sonst unten hinaus
        const rest = Math.max(doc.body.getBoundingClientRect().height, dlg.innerHeight) - list.getBoundingClientRect().height;
        const inner = Math.ceil(rest + content);
        // so breit wie die Mitteilung (346 px)
        const width = dlg.outerWidth - dlg.innerWidth + ALARM_WIDTH;
        if (Math.abs(inner - dlg.innerHeight) >= 2 || Math.abs(dlg.innerWidth - ALARM_WIDTH) >= 2) {
          dlg.resizeTo(width, dlg.outerHeight - dlg.innerHeight + inner);
        }
      };
      // ohne sichtbare Titelleiste wie eine Mitteilung (macOS zeichnet die
      // Fensterknöpfe weiter; die Fläche oben bleibt zum Verschieben)
      if (Services.appinfo.OS == "Darwin") {
        doc.documentElement.setAttribute("customtitlebar", "true");
        doc.documentElement.setAttribute("chromemargin", "0,-1,-1,-1");
        doc.documentElement.setAttribute("mc-alarm-card", "");
      }
      fit();
      // Einträge kommen hinzu oder werden erledigt
      new dlg.MutationObserver(() => dlg.setTimeout(fit, 50)).observe(list, { childList: true });
      // Texte eines Eintrags kommen erst nach dem Einfügen (Höhe wächst) – nachmessen
      const ro = new dlg.ResizeObserver(() => dlg.setTimeout(fit, 0));
      new dlg.MutationObserver(() => [...list.children].forEach(i => ro.observe(i))).observe(list, { childList: true });
      [...list.children].forEach(i => ro.observe(i));
    } catch (e) {
      log("alarm size error", String(e).slice(0, 120));
    }
  }

  // Termin-Details: Ort (keine Webadresse) als Link, der die Karten-App öffnet
  linkSummaryLocation(dlg) {
    try {
      const cell = dlg.document.querySelector(".item-location");
      if (cell && !cell.mcMapWatch) {
        // Thunderbird schreibt den Ort bei Änderungen des Termins neu
        cell.mcMapWatch = new dlg.MutationObserver(() => this.linkSummaryLocation(dlg));
        cell.mcMapWatch.observe(cell, { childList: true });
      }
      const text = cell?.textContent.trim();
      // Webadressen macht Thunderbird selbst zum Link
      if (!text || cell.querySelector("label, a, .mc-map-link") || /https?:\/\//.test(text)) {
        return;
      }
      // gewählter Dienst (Einstellungen › Kalender › Karten); beim Klick neu
      // gelesen, falls er bei offenem Fenster gewechselt wurde
      const os = Services.appinfo.OS;
      const url = mapsUrl(text, os);
      if (!url || !mapsAppExists(url)) {
        return;
      }
      // Tests ersetzen dlg.mcOpenMaps, um nichts wirklich zu öffnen
      dlg.mcOpenMaps ??= openMaps;
      const link = dlg.document.createElementNS("http://www.w3.org/1999/xhtml", "span");
      link.className = "text-link mc-map-link";
      link.setAttribute("role", "link");
      link.tabIndex = 0;
      link.textContent = cell.textContent;
      // Tooltip nennt den gewählten Dienst („Open in Google Maps“)
      const tip = () => link.setAttribute("title", tr("Open in {service}", { service: tr(MAPS_NAMES[mapsService(os)]) }));
      tip();
      link.addEventListener("mouseenter", tip);
      const go = () => {
        const now = mapsUrl(text, os);
        if (now && mapsAppExists(now)) {
          dlg.mcOpenMaps(now);
        }
      };
      link.addEventListener("click", e => e.button == 0 && go());
      link.addEventListener("keydown", e => {
        if (e.key == "Enter" || e.key == " ") {
          e.preventDefault();
          go();
        }
      });
      cell.replaceChildren(link);
    } catch (e) {
      log("summary location error", String(e).slice(0, 120));
    }
  }

  // Einladungsfenster (Termin-Details einer offenen Einladung) im halo-Design,
  // Variante A des Designers (Maintainer 15.11.2026), nach einer Antwort
  // Variante „nach-a“ (17.11.2026); Gestaltung in spaces.css (:root[mc-invite]).
  // Statt Werkzeugleiste und blauer Hinweisleiste oben eine graue Zeile mit
  // Thunderbirds Text zum Stand; Titel als eigene Karte mit der Kalenderfarbe
  // als Strich; Thunderbirds Tabelle bleibt die Zeitkarte (Beschriftungen
  // Starts, Ends, Alert); Kalender mit Farbpunkt; Organisator und Teilnehmer in
  // einer Gruppe „Invitees“ (Thunderbirds Liste samt Kontextmenü und Tooltip,
  // nur umgestellt wie die Einladung in der Mail); unten „…“ mit allem aus den
  // Pfeilmenüs (Antwort senden bzw. nicht senden) und „Save and Close“, rechts
  // Decline, Tentative und Accept als Hauptknopf. Alle Antworten laufen über
  // Thunderbirds reply()/saveAndClose() im Fenster. Nur für Termine, in die
  // man antworten kann; Aufgaben und nur lesbare Kalender bleiben wie bisher.
  haloInvitationDialog(dlg) {
    try {
      const doc = dlg.document;
      const root = doc.documentElement;
      const item = dlg.calendarItem;
      if (dlg.isInvitation !== true || dlg.readOnly || !item?.isEvent?.() || root.hasAttribute("mc-invite")) {
        return;
      }
      const summary = doc.getElementById("calendar-item-summary");
      const box = summary?.querySelector(".item-summary-box");
      const table = box?.querySelector(".calendar-summary-table");
      const dialog = doc.querySelector("dialog");
      if (!box || !table || !dialog) {
        return;
      }
      const X = "http://www.w3.org/1999/xhtml";
      const el = (tag, cls, ...kids) => {
        const n = doc.createElementNS(X, tag);
        if (cls) {
          n.className = cls;
        }
        n.append(...kids);
        return n;
      };
      root.setAttribute("mc-invite", "");
      // Inhalt nicht strecken: mit Thunderbirds flex="1" maß sizeToContent das
      // Fenster rund 300 px zu hoch (das Attribut schlägt die Regel in spaces.css)
      summary.removeAttribute("flex");
      summary.style.setProperty("flex", "none", "important");
      root.style.setProperty("--mc-inv-cal", calendarColor(item.calendar));
      const partstat = () => dlg.attendee?.participationStatus || "NEEDS-ACTION";

      // graue Zeile oben: Kalendersymbol, nach einer Antwort deren Zeichen
      const status = el("div", "mc-inv-status");
      status.id = "mc-inv-status";
      const statusText = el("span", "mc-inv-status-text");
      summary.before(status);

      // Titel als Karte mit Strich in der Kalenderfarbe
      const title = el("div", "mc-inv-title");
      title.textContent = item.title || "";
      const head = el("div", "mc-inv-card mc-inv-head", el("span", "mc-inv-stripe"), title);
      head.id = "mc-inv-head";
      table.before(head);

      // Kalender mit Farbpunkt
      const calName = el("span", "mc-inv-calname");
      calName.textContent = item.calendar?.name || "";
      const calCard = el("div", "mc-inv-card mc-inv-cal", el("span", "mc-inv-dot"), calName);
      calCard.id = "mc-inv-cal";

      // Invitees: Thunderbirds Liste (Kontextmenü, Tooltip, attendeeid) in
      // einer grauen Karte, der Organisator als erste Zeile
      const label = el("div", "mc-inv-label");
      label.textContent = tr("Invitees");
      const people = el("div", "mc-inv-card mc-inv-people");
      people.id = "mc-inv-people";
      const group = el("div", "mc-inv-group", label, people);
      group.id = "mc-inv-group";
      const rest = box.querySelector(":scope > .item-attendees-description");
      box.insertBefore(calCard, rest);
      box.insertBefore(group, rest);
      const list = box.querySelector(".item-attendees-list-container");
      if (list) {
        people.append(list);
      }
      const own = new Set([...MailServices.accounts.allIdentities].map(i => (i.email || "").toLowerCase()).filter(Boolean));
      const myId = (dlg.attendee?.id || "").toLowerCase();
      const orgId = (item.organizer?.id || "").toLowerCase();
      const decorate = lab => {
        const id = (lab.getAttribute("attendeeid") || "").toLowerCase();
        const att = item.getAttendees().find(a => a.id.toLowerCase() == id) || (id == orgId ? item.organizer : null);
        const mail = id.replace(/^mailto:/, "");
        const name = att?.commonName || "";
        const isOrg = lab.hasAttribute("mc-inv-org") || id == orgId;
        const self = id == myId || own.has(mail);
        let st = lab.querySelector(":scope > .mc-inv-st");
        if (!lab.hasAttribute("mc-inv")) {
          lab.setAttribute("mc-inv", "");
          const av = el("span", "mc-inv-av");
          av.textContent = initialsFor(name, mail);
          av.dataset.email = mail;
          const nm = el("span", "mc-inv-name");
          nm.textContent = name || mail;
          const sub = el("span", "mc-inv-mail");
          sub.textContent = isOrg ? tr("Organizer") : self ? tr("You") : name ? mail : "";
          const text = lab.querySelector(":scope > .attendee-name");
          if (text) {
            text.replaceChildren(nm, sub);
          }
          lab.insertBefore(av, lab.firstChild);
          // Foto bzw. Logo in derselben Reihenfolge wie in der Mailliste
          this.avatars?.resolve(mail, { name, localOnly: true }).then(r => {
            if (r?.src && av.isConnected) {
              const img = el("img");
              img.alt = "";
              img.src = r.src;
              av.replaceChildren(img);
              av.classList.add("mc-has-img");
            }
          }).catch(() => {}); // gewollt: ohne Bild bleiben die Initialen
          st = el("span", "mc-inv-st");
          lab.append(st);
        }
        // Zeichen nur, wo die Einladung einen Stand trägt (nicht beim Organisator ohne Teilnahme)
        const icon = lab.querySelector(":scope > .itip-icon");
        const stat = self && dlg.attendee ? partstat() : icon?.getAttribute("partstat") || "NEEDS-ACTION";
        const known = !(isOrg && !item.getAttendees().some(a => a.id.toLowerCase() == id));
        st.hidden = !known;
        if (st.dataset.st != stat) {
          st.dataset.st = stat;
        }
      };
      const fillPeople = () => {
        if (!list) {
          return;
        }
        // Organisator aus Thunderbirds Zeile „Organizer“ (mit Klick zum Schreiben),
        // außer er steht ohnehin unter den Teilnehmern
        const orgLabel = box.querySelector(".item-organizer-cell > .attendee-label");
        const inList = [...list.querySelectorAll(".attendee-list .attendee-label")]
          .find(l => (l.getAttribute("attendeeid") || "").toLowerCase() == orgId);
        if (orgLabel && !inList) {
          let ul = list.querySelector(":scope > .mc-inv-org");
          if (!ul) {
            ul = el("ul", "attendee-list mc-inv-org");
            list.prepend(ul);
          }
          const li = el("li", "attendee-list-item");
          orgLabel.setAttribute("mc-inv-org", "");
          li.append(orgLabel);
          ul.replaceChildren(li);
        } else if (inList) {
          inList.setAttribute("mc-inv-org", "");
          const li = inList.closest("li");
          if (li && li.parentNode.firstElementChild != li) {
            li.parentNode.prepend(li);
          }
        }
        for (const lab of list.querySelectorAll(".attendee-label")) {
          decorate(lab);
        }
        group.hidden = !list.querySelector(".attendee-label");
      };

      // Beschriftungen der Zeitkarte ohne Doppelpunkt, Beginn/Ende/Hinweis wie
      // im Termin-Fenster; Thunderbird bzw. Fluent schreiben den Text selbst –
      // er bleibt, angezeigt wird data-mc-label (spaces.css)
      const own2 = { "item-start-row-label": "Starts", "item-due-row-label": "Ends", "reminder-label": "Alert" };
      const fillLabels = () => {
        for (const th of table.querySelectorAll("th")) {
          const key = Object.keys(own2).find(k => th.classList.contains(k));
          const text = key ? tr(own2[key]) : th.textContent.replace(/\s*:\s*$/, "").trim();
          if (th.dataset.mcLabel != text) {
            th.dataset.mcLabel = text;
          }
        }
      };

      // Stand oben: Thunderbirds Texte (event-needs-action, event-accepted …)
      const fillStatus = () => {
        const p = partstat();
        const sign = el("span", p == "NEEDS-ACTION" ? "mc-inv-status-icon" : "mc-inv-st");
        if (p != "NEEDS-ACTION") {
          sign.dataset.st = p;
        }
        // ESR 153 hat diese Texte noch nicht in calendar-summary-dialog.ftl, sondern in
        // calendar-event-dialog.properties (eventNeedsAction …); ohne diesen Weg blieb
        // die Zeile dort leer (CI linux esr 23.11.2026)
        let old = "";
        try {
          const key = "event" + p.toLowerCase().split("-").map(s => s[0].toUpperCase() + s.slice(1)).join("");
          old = Services.strings.createBundle("chrome://calendar/locale/calendar-event-dialog.properties").GetStringFromName(key);
        } catch (e) {} // gewollt: Text fehlt in dieser Version, unten kommt der Text der neueren Fassung
        if (old) {
          statusText.removeAttribute("data-l10n-id");
          statusText.textContent = old;
        } else {
          doc.l10n.setAttributes(statusText, `event-${p.toLowerCase()}`);
        }
        status.replaceChildren(sign, statusText);
      };

      // Knopfzeile unten
      const tbLabel = id => doc.getElementById(id)?.getAttribute("label") || "";
      const call = (fn, ...args) => {
        try {
          dlg[fn](...args);
        } catch (e) {
          log("invitation reply error", String(e).slice(0, 120));
        }
      };
      const answers = [
        ["DECLINED", "declineButton", "mc-inv-decline", "Declined"],
        ["TENTATIVE", "tentativeButton", "mc-inv-tentative", null],
        ["ACCEPTED", "acceptButton", "mc-inv-accept", "Accepted"],
      ];
      const bar = el("div", "mc-inv-buttons");
      bar.id = "mc-inv-buttons";
      const more = el("button", "mc-inv-more");
      more.id = "mc-inv-more";
      more.type = "button";
      more.title = tr("More");
      more.setAttribute("aria-label", tr("More"));
      more.setAttribute("aria-haspopup", "menu");
      // Menü „…“: je Antwort mit bzw. ohne Nachricht (Thunderbirds Pfeilmenüs), dann Save and Close
      const menu = doc.createXULElement("menupopup");
      menu.id = "mc-inv-menu";
      const sendLabel = doc.getElementById("acceptButton_Send")?.getAttribute("label") || "";
      const quietLabel = doc.getElementById("acceptButton_DontSend")?.getAttribute("label") || "";
      for (const [stat, tbId] of [...answers].reverse()) {
        const sub = doc.createXULElement("menu");
        sub.setAttribute("label", tbLabel(tbId));
        const pop = doc.createXULElement("menupopup");
        for (const [mode, text] of [["AUTO", sendLabel], ["NONE", quietLabel]]) {
          const mi = doc.createXULElement("menuitem");
          mi.setAttribute("label", text);
          mi.addEventListener("command", e => {
            e.stopPropagation();
            call("reply", mode, stat);
          });
          pop.append(mi);
        }
        sub.append(pop);
        menu.append(sub);
      }
      menu.append(doc.createXULElement("menuseparator"));
      const save = doc.createXULElement("menuitem");
      save.setAttribute("label", tbLabel("saveandcloseButton"));
      save.setAttribute("tooltiptext", doc.getElementById("saveandcloseButton")?.getAttribute("tooltiptext") || "");
      save.addEventListener("command", () => call("saveAndClose", "NONE"));
      menu.append(save);
      dialog.append(menu);
      more.addEventListener("click", () => menu.openPopup(more, "before_start", 0, -4));
      bar.append(more, el("span", "mc-inv-gap"));
      const buttons = {};
      for (const [stat, tbId, id] of answers) {
        const b = el("button", "mc-inv-answer");
        b.id = id;
        b.type = "button";
        b.title = doc.getElementById(tbId)?.getAttribute("tooltiptext") || "";
        b.addEventListener("click", () => {
          if (b.getAttribute("aria-pressed") != "true") {
            call("reply", "AUTO", stat);
          }
        });
        buttons[stat] = b;
        bar.append(b);
      }
      const fillButtons = () => {
        const p = partstat();
        for (const [stat, tbId, , done] of answers) {
          const b = buttons[stat];
          const chosen = p == stat;
          b.textContent = chosen && done ? tr(done) : tbLabel(tbId);
          b.setAttribute("aria-pressed", chosen ? "true" : "false");
          // Hauptknopf nur, solange die Antwort offen ist (G15)
          b.classList.toggle("primary", stat == "ACCEPTED" && p == "NEEDS-ACTION");
        }
      };
      summary.after(bar);

      // Fensterhöhe: Inhalt und Knopfzeile ohne Leerraum dazwischen, unter den
      // Knöpfen so viel Luft wie rechts daneben (Innenabstand der Knopfzeile);
      // fitSummaryDialog ruft das statt seines Nachwachsens auf, solange
      // Thunderbird noch Zeilen nachträgt
      // Breite fest wie ein Popover (lange Titel und Zeilen brechen um), nur
      // breiter, wenn die Knöpfe in einer Sprache mit langen Texten sonst nicht
      // passten. Feste Zielwerte statt sizeToContent: wiederholte Aufrufe ändern
      // nichts mehr (unter Linux setzt das Fenster Größen erst später)
      let width = 0;
      // Der Inhalt bekommt dieselbe Mindestbreite wie das Fenster: unter Linux
      // hat das Fenster beim Laden noch keine Größe (innen 1 × 1 px), der
      // Inhalt schrumpfte dann auf seine kleinste Breite, die Beschreibung
      // brach in zwei Zeilen um und die erste Fensterhöhe geriet eine Zeile
      // (17 px) zu hoch, bis rund 35 ms später neu gemessen wurde
      const fitWidth = () => {
        if (!width) {
          bar.style.width = "max-content";
          const barW = Math.ceil(bar.getBoundingClientRect().width);
          bar.style.removeProperty("width");
          width = Math.min(dlg.screen.availWidth - 40, Math.max(400, barW));
          root.style.minWidth = `${width}px`;
          summary.style.minWidth = `${width}px`;
        }
      };
      const fitHeight = () => {
        try {
          if (dlg.closed) {
            return;
          }
          fitWidth();
          const dw = Math.max(0, dlg.outerWidth - dlg.innerWidth), dh = Math.max(0, dlg.outerHeight - dlg.innerHeight);
          if (Math.abs(dlg.innerWidth - width) >= 1) {
            dlg.resizeTo(width + dw, dlg.outerHeight);
          }
          const need = Math.ceil(summary.getBoundingClientRect().bottom + bar.getBoundingClientRect().height);
          const want = Math.min(dlg.screen.availHeight - 40 - dh, need);
          if (Math.abs(want - dlg.innerHeight) >= 2) {
            dlg.resizeTo(dlg.outerWidth, want + dh);
          }
        } catch {} // gewollt: Fenster schon zu
      };
      dlg.__mcFitInvite = fitHeight;
      // Beschreibung so hoch wie ihr Text (eigenes Inhaltsdokument, rollt erst
      // ab 200 px)
      const frame = box.querySelector("iframe.item-description");
      const fitFrame = () => {
        try {
          const fd = frame?.contentWindow?.document, body = fd?.body;
          if (!body || dlg.closed) {
            return;
          }
          fitWidth();
          // erst das Fenster neu auslegen (die Abfrage erzwingt es), dann im
          // Inhaltsdokument messen: das rechnet von sich aus noch mit der
          // alten, schmalen Breite des Feldes
          const now = Math.round(frame.getBoundingClientRect().height);
          const r = fd.createRange();
          r.selectNodeContents(body);
          const pad = parseFloat(fd.defaultView.getComputedStyle(body).marginBottom) || 0;
          const want = Math.min(200, Math.max(18, Math.ceil(r.getBoundingClientRect().bottom + pad)));
          if (Math.abs(want - now) >= 2) {
            frame.style.setProperty("height", `${want}px`, "important");
            fitHeight();
          }
        } catch {} // gewollt: Inhalt noch nicht geladen, der nächste Anlauf misst
      };
      if (frame) {
        // Thunderbirds flex="1" streckt sonst auf die Standardhöhe (150 px)
        frame.removeAttribute("flex");
        frame.style.setProperty("flex", "none", "important");
        frame.style.setProperty("height", "40px", "important");
        frame.addEventListener("load", () => dlg.setTimeout(fitFrame, 0));
        for (const ms of [0, 200, 600, 1500]) {
          dlg.setTimeout(fitFrame, ms);
        }
      }

      // Platzhalterjahr der Erinnerungszelle vor dem ersten Messen entfernen
      this.tidyReminderCell(dlg);
      fillStatus();
      fillLabels();
      fillPeople();
      fillButtons();
      // Beschreibung gleich messen, wenn ihr Text schon da ist (nach dem Füllen,
      // fitHeight merkt sich die Breite der Knopfzeile): sonst setzte die erste
      // Fenstergröße die 40 px an und das Fenster schrumpfte kurz danach
      // sichtbar (unter Linux um 7 px nach rund 30 ms); die späteren Anläufe
      // ziehen nur bei langsam ladender Beschreibung nach
      fitFrame();
      // Thunderbird füllt Zeilen, Teilnehmer und Beschriftungen teils erst nach dem Laden
      const mo = new dlg.MutationObserver(() => {
        fillLabels();
        fillPeople();
      });
      mo.observe(box, { subtree: true, childList: true, characterData: true });
    } catch (e) {
      log("invitation dialog error", String(e).slice(0, 160));
    }
  }

  // Thunderbirds Platzhalterjahr (1976) und den Zeilenumbruch dahinter aus der
  // Erinnerungszelle nehmen. Steht schon vor dem ersten Messen des
  // Einladungsfensters (haloInvitationDialog), sonst misst es die Zelle um
  // eine Zeile zu hoch und das Fenster schrumpft rund 20 ms später sichtbar
  // (unter Linux um 10 px); mehrfaches Aufrufen ändert nichts
  tidyReminderCell(dlg) {
    const doc = dlg.document;
    const cell = doc.querySelector(".reminder-details");
    if (cell) {
      const year = /\b1976\b/;
      for (const node of [...cell.childNodes]) {
        if (node.nodeType == 3 && year.test(node.textContent)) {
          if (node.nextSibling?.localName == "br") {
            node.nextSibling.remove();
          }
          node.remove();
        }
      }
      if (cell.lastChild?.localName == "br") {
        cell.lastChild.remove();
      }
    }
  }

  fitSummaryDialog(dlg) {
    try {
      const doc = dlg.document;
      this.tidyReminderCell(dlg);
      // Titel steht groß im Inhalt – nicht zusätzlich in der Fensterleiste
      if (doc.querySelector(".item-title")?.textContent.trim()) {
        doc.title = " ";
      }
      // Größe anpassen, mittig auf dem Bildschirm wie bei Thunderbird
      const maxW = dlg.screen.availWidth - 40;
      const maxH = dlg.screen.availHeight - 40;
      // Mindestbreite per CSS, damit sizeToContent die Höhe gleich für die
      // endgültige Breite rechnet (vorher ein zweiter Durchgang nach 50 ms)
      // Bildschirmmitte wie Thunderbird selbst (das eigene Fenster hat hier teils noch keine Größe)
      const sc = dlg.screen;
      const cx = sc.availLeft + sc.availWidth / 2, cy = sc.availTop + sc.availHeight / 2;
      if (dlg.__mcFitInvite) {
        // Einladungsfenster: Größe aus Inhalt und Knopfzeile (haloInvitationDialog)
        dlg.__mcFitInvite();
      } else {
        doc.documentElement.style.minWidth = `${Math.min(maxW, 480) - (dlg.outerWidth - dlg.innerWidth)}px`;
        dlg.sizeToContent();
        if (dlg.outerWidth > maxW || dlg.outerHeight > maxH) {
          dlg.resizeTo(Math.min(maxW, dlg.outerWidth), Math.min(maxH, dlg.outerHeight));
        }
      }
      dlg.moveTo(Math.round(cx - dlg.outerWidth / 2), Math.round(cy - dlg.outerHeight / 2));
      // die Beschreibung lädt später, rollt aber in ihrem eigenen Feld – nicht
      // nachführen. Nur wenn das Fenster zu niedrig gemessen wurde (beim ersten
      // Öffnen sind Schrift oder umbrochene Zeilen manchmal noch nicht fertig,
      // „Edit“ stand dann fast am Rand), die Höhe nach dem Zeichnen nachziehen –
      // nie kleiner, Breite und Lage bleiben, sonst springt nichts
      let passes = 0;
      const grow = () => {
        try {
          if (dlg.closed) {
            return;
          }
          // Einladungsfenster: Höhe aus Inhalt und Knopfzeile (haloInvitationDialog)
          if (dlg.__mcFitInvite) {
            dlg.__mcFitInvite();
            return;
          }
          const w0 = dlg.outerWidth, h0 = dlg.outerHeight;
          // kein erneutes sizeToContent: unter macOS greift es teils erst nach
          // dem folgenden resizeTo und nähme die Zugabe wieder zurück – die
          // Höhe ergibt sich allein aus dem Abstand unter dem untersten Knopf
          // sizeToContent lässt unter dem untersten Knopf („Edit“) manchmal nur
          // wenige Pixel – so viel Luft wie rechts daneben
          let extra = 0;
          const buttons = [...doc.querySelectorAll("button")].filter(b => b.getBoundingClientRect().height > 0);
          const low = buttons.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
          if (low) {
            const r = low.getBoundingClientRect();
            const want = Math.max(16, Math.round(dlg.innerWidth - r.right));
            extra = Math.max(0, Math.round(want - (dlg.innerHeight - r.bottom)));
          }
          // unter Linux setzt sizeToContent die Größe erst später – dann nicht
          // mit der alten Größe überschreiben und kleine Rundungsreste (1 px)
          // nicht aufsummieren, sondern gleich noch einmal nachmessen
          const shrunk = dlg.outerHeight < h0 - 1;
          if (extra >= 3 || shrunk || dlg.outerWidth != w0) {
            const h = Math.min(maxH, Math.max(h0, dlg.outerHeight) + (extra >= 3 ? extra : 0));
            if (h != dlg.outerHeight || dlg.outerWidth != w0) {
              dlg.resizeTo(w0, h);
            }
          }
          if (extra >= 3 && ++passes < 5) {
            dlg.setTimeout(later, 200);
          }
        } catch {} // gewollt: Dialog schon geschlossen, nichts mehr anzupassen
      };
      let queued = false;
      const later = () => {
        if (!queued) {
          queued = true;
          dlg.requestAnimationFrame(() => {
            queued = false;
            grow();
          });
        }
      };
      later();
      doc.fonts?.ready.then(later);
      dlg.setTimeout(later, 300);
      // Text, der in den ersten Sekunden noch nachkommt (Wiederholung, Ort …)
      const mo = new dlg.MutationObserver(later);
      mo.observe(doc.documentElement, { subtree: true, childList: true, characterData: true });
      dlg.setTimeout(() => mo.disconnect(), 3000);
      // Titel oder Zeilen, die erst später umbrechen (Schrift geladen, Breite
      // knapper als gemessen), werden höher, ohne dass sich Text ändert
      const ro = new dlg.ResizeObserver(later);
      for (const el of doc.querySelectorAll(".item-title, .repeat-details, .reminder-details, td")) {
        ro.observe(el);
      }
    } catch (e) {
      log("summary size error", String(e).slice(0, 120));
    }
  }
}
