#!/usr/bin/env python3
"""Bilder für README und Store aus einem frischen Testprofil mit erfundenen,
englischen Beispieldaten (Mails, Kontakte, Termine, Aufgaben) – nie echte Daten.

README-Bilder (Standard, Vorgabe des Designers, nur macOS):

    python3 tests/store_shots.py --port 2852 [--out /tmp/halo-readme-bilder] [--only mail-inbox,search]
        [--calendar week|month] [--search-menu] [--today-closed] [--snapshot]

- Ganze Fenster 1500 × 940 pt in der Auflösung des Bildschirms (Testrechner 1x: 1500 × 940 px, Weg A des
  Designers), einzeln per `screencapture -l <Fenster-ID>` MIT Schatten, Rahmen und durchsichtigen Rändern,
  Ampel sichtbar, kein Schreibtisch dahinter. Die Fenster-ID kommt aus der Fensterliste der Test-PID
  (CGWindowListCopyWindowInfo über osascript, wie ui_tour.py). PNGs ohne Verkleinern und ohne Nachschärfen.
- Ausschnitte (sender-pictures, today-pane) aus derselben Fensteraufnahme wie mail-inbox zugeschnitten (kein
  zweiter Aufnahmevorgang, kein Skalieren); der Schattenrand wird aus dem Alphakanal gelesen. quick-event: ist
  das Schnellfenster ein eigenes Fenster, wird es wie die ganzen Fenster samt Schatten aufgenommen, sonst aus
  der Aufnahme des Hauptfensters zugeschnitten.
- --snapshot (nicht Standard): drawSnapshot in 2x, nur der Fensterinhalt ohne Schatten, Ampel und Rahmen.
- Fester Tag: Freitag, 20.11.2026, 09:41. Die Systemuhr bleibt unberührt: im Testprofil wird `Date` in
  den Fenstern, im gemeinsamen Modul-Global (cal.dtz.now) und im Global der Erweiterung um den Abstand
  verschoben (die Uhr läuft ab 09:41 weiter). Mails und Termine hängen an diesem Zeitpunkt.
- Akzent Blau (ui.accentcolor wie die Systemfarbe), Lichtschein an, alle Schalter auf Werkseinstellung
  (nur das Wetter ist eingeschaltet, wie nach „Yes“ in der Begrüßung). Alles hell außer mail-dark (dieselbe
  Szene wie mail-inbox in einem zweiten, dunklen Lauf).
- Bilder: mail-inbox, sender-pictures, mail-dark, today-pane, search (--search-menu: offenes
  Vorschlagsmenü statt Trefferliste), conversation (Unterhaltung mit eigener Antwort aus „Sent“, zitierter
  Verlauf eingeklappt, „Show More“), calendar-week bzw. calendar-month (--calendar), quick-event, tasks
  (Kanban-Ansicht, drei Spalten), addressbook-contacts (--today-closed: Today Pane dafür zu), welcome, compose
  (Verfassen-Fenster mit To, Subject, kurzem Text und Kontopunkt, ohne Kontaktfenster). Szenen mit eigenen
  Daten nur für ihr Bild räumen nach der Aufnahme über w.__shotAfter auf.
- Ausgabe nur außerhalb des Repos (--out); ins Repo nur mit --ins-repo, nach Freigabe des Maintainers.

Store-Bilder (bisheriger Weg, unverändert):

    python3 tests/store_shots.py --store --port 2852 [--dark] [--out /tmp/halo-store-bilder]

Ergebnis: mail.png, search.png, calendar.png, addressbook.png in 1728 × 1024 und
dieselben als store-*.png in 1280 × 759 (Store). Fenster 1620 × 960, das Bild
wird auf 1728 × 1024 hochgerechnet (passt auf den 1080-px-Bildschirm des Testrechners).
Dazu welcome.png (Begrüßung mit Wetter und Ersatz für Chat) in doppelter Auflösung.
"""

import argparse
import base64
import json
import os
import shutil
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import halo_test as ht  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Testdaten in Teilen: der Store-Weg nimmt alle vier (DATA_JS), der README-Weg Kontakte und Wetter
DATA_MAIL_JS = r"""
const { MailServices } = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
const { CalEvent } = ChromeUtils.importESModule("resource:///modules/CalEvent.sys.mjs");
const { CalRecurrenceInfo } = ChromeUtils.importESModule("resource:///modules/CalRecurrenceInfo.sys.mjs");
for (const x of [...Services.wm.getEnumerator(null)]) if (!x.location.href.includes("messenger.xhtml")) x.close();
w.moveTo(0, 0); w.resizeTo(1620, 960); await wait(800);
// Mails (Lokale Ordner, erfundene Absender)
try { MailServices.accounts.localFoldersServer; } catch { MailServices.accounts.createLocalMailAccount(); await wait(500); }
const root = MailServices.accounts.localFoldersServer.rootFolder;
if (!root.subFolders.some(f => f.name == "Inbox")) { root.createSubfolder("Inbox", null); await wait(400); }
const inbox = root.subFolders.find(f => f.name == "Inbox");
inbox.setFlag(Ci.nsMsgFolderFlags.Inbox);
const now = Date.now();
const date = min => new Date(now - min * 60000).toUTCString().replace("GMT", "+0000");
const mails = [
  ["Mia Johnson <mia@northwind.example>", "Dinner on Friday?", "Hi! Are you free for dinner on Friday? I found a lovely little place near the river. Let me know and I'll book a table for seven.", 12, false, { star: true }],
  ["Studio North <team@studionorth.example>", "New icons for the app", "Here are the new icons for the app. We kept them simple and calm, with a little more space around each symbol.", 48, false, { att: ["App icons.zip"] }],
  ["Ben Carter <ben@carter.example>", "Photos from the trip", "The photos from our trip are online now. The sunset at the lake turned out even better than I hoped.", 95, false],
  ["SkyWay Air <trips@skyway.example>", "Your flight to Berlin", "Your booking is confirmed: Thursday, 07:10, seat 14A. Online check-in opens 24 hours before departure.", 180, true, { star: true, att: ["Boarding pass.pdf"] }],
  ["Olivia Brown <olivia@brown.example>", "Book club: next meeting", "The next book club meets on the 16th. We are reading a short novel this time, so there is still time to join.", 300, true],
  ["Weekly Notes <hello@weeklynotes.example>", "Five ideas for a calm week", "A short read for your Sunday: five small ideas for a calmer, more focused week.", 520, true],
  ["Lucas Meyer <lucas@meyer.example>", "Re: Garden project", "Sounds great. I can bring the tools on Saturday morning, around nine.", 900, true],
  ["City Library <info@citylibrary.example>", "Your books are ready", "The books you reserved are ready for pickup at the front desk until next Tuesday.", 1500, true],
  ["Emma Davis <emma@davis.example>", "Quick question about the offer", "Could you send me the updated offer by Wednesday? Then I can share it with the team before our call.", 2100, true, { star: true }],
  ["Green Market <news@greenmarket.example>", "Fresh this week: apples and pumpkins", "Autumn is here: fresh apples, pumpkins and warm bread at the market every Saturday.", 2900, true],
  ["Noah Wilson <noah@wilson.example>", "Running on Sunday", "Same time as last week? Meet at the park entrance at eight.", 3600, true],
  ["Summit Outdoor <hello@summit.example>", "Your order is on its way", "Good news: your new hiking boots left our warehouse today and should arrive on Thursday.", 4400, true],
  ["Sophia Martin <sophia@martin.example>", "Sketches for the poster", "Attached are three sketches for the poster. I like the second one best, what do you think?", 5200, true, { att: ["Poster sketches.pdf"] }],
];
// Anhänge: kleine erfundene Dateien (nur ein paar Bytes Inhalt)
mails.forEach(([from, subject, body, min, read, opt = {}], i) => {
  const text = `${body}\r\n\r\nBest,\r\n${from.split(" ")[0]}\r\n`;
  const type = n => n.endsWith(".pdf") ? "application/pdf" : "application/zip";
  const content = opt.att ? `Content-Type: multipart/mixed; boundary="halo-${i}"\r\n\r\n--halo-${i}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${text}\r\n` +
      opt.att.map(n => `--halo-${i}\r\nContent-Type: ${type(n)}; name="${n}"\r\nContent-Disposition: attachment; filename="${n}"\r\n` +
        `Content-Transfer-Encoding: base64\r\n\r\n${btoa("halo.spaces example " + n)}\r\n`).join("") + `--halo-${i}--\r\n`
    : `Content-Type: text/plain; charset=UTF-8\r\n\r\n${text}`;
  inbox.QueryInterface(Ci.nsIMsgLocalMailFolder).addMessage(
    // (ohne eigene Trennzeile – die schreibt Thunderbird selbst)
    `From: ${from}\r\nTo: You <you@example.invalid>\r\nSubject: ${subject}\r\nDate: ${date(min)}\r\n` +
    `Message-ID: <store-${i}@example.invalid>\r\nMIME-Version: 1.0\r\n${content}\r\n`);
});
await wait(800);
for (const h of inbox.messages) {
  const m = mails.find(x => x[1] == h.mime2DecodedSubject);
  if (m && m[4]) h.markRead(true);
  if (m?.[5]?.star) inbox.markMessagesFlagged([h], true);
}
"""

DATA_CONTACTS_JS = r"""
// Kontakte mit Bild: Personen als gezeichnete Gesichter, erfundene Firmen mit
// einfachem eigenem Logo – alles selbst gezeichnet (keine echten Fotos, keine echten Marken)
const { VCardUtils } = ChromeUtils.importESModule("resource:///modules/VCardUtils.sys.mjs");
const book = MailServices.ab.directories.find(b => b.dirPrefId == "ldap_2.servers.pab") || MailServices.ab.directories[0];
const X = "http://www.w3.org/1999/xhtml";
const canvas = () => { const c = d.createElementNS(X, "canvas"); c.width = c.height = 256; return c; };
const face = ([bg1, bg2, skin, hair, style, shirt]) => {
  const c = canvas(), g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 256); grad.addColorStop(0, bg1); grad.addColorStop(1, bg2);
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  if (style == "long") { g.fillStyle = hair; g.beginPath(); g.ellipse(128, 128, 66, 78, 0, 0, Math.PI * 2); g.fill(); g.fillRect(62, 128, 132, 70); }
  g.fillStyle = shirt; g.beginPath(); g.ellipse(128, 262, 92, 64, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = skin; g.fillRect(112, 160, 32, 34); g.beginPath(); g.ellipse(128, 124, 50, 58, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = hair; g.beginPath();
  if (style == "bun") { g.arc(128, 58, 24, 0, Math.PI * 2); g.fill(); g.beginPath(); }
  g.ellipse(128, 100, 54, 40, 0, Math.PI, Math.PI * 2); g.fill();
  if (style == "short") { g.beginPath(); g.ellipse(128, 86, 50, 22, 0, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = "#2b2b2e"; for (const x of [108, 148]) { g.beginPath(); g.arc(x, 128, 5.5, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = "#2b2b2e"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.arc(128, 146, 18, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
  g.fillStyle = "rgba(255,120,120,0.25)"; for (const x of [96, 160]) { g.beginPath(); g.arc(x, 148, 10, 0, Math.PI * 2); g.fill(); }
  return c.toDataURL("image/png");
};
const logo = (bg, draw) => {
  const c = canvas(), g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#fff"; g.strokeStyle = "#fff"; g.lineWidth = 16; g.lineCap = "round"; g.lineJoin = "round";
  draw(g); return c.toDataURL("image/png");
};
const glyphs = {
  studio: g => { g.beginPath(); g.arc(128, 128, 64, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(128, 128, 22, 0, Math.PI * 2); g.fill(); },
  plane: g => { g.beginPath(); g.moveTo(60, 140); g.lineTo(196, 96); g.lineTo(150, 150); g.lineTo(196, 196); g.lineTo(128, 160); g.lineTo(96, 196); g.lineTo(100, 150); g.closePath(); g.fill(); },
  notes: g => { for (const y of [96, 128, 160]) { g.beginPath(); g.moveTo(64, y); g.bezierCurveTo(96, y - 24, 128, y + 24, 160, y); g.bezierCurveTo(176, y - 12, 186, y - 12, 192, y); g.stroke(); } },
  library: g => { g.beginPath(); g.moveTo(128, 88); g.lineTo(128, 184); g.moveTo(128, 88); g.quadraticCurveTo(96, 72, 64, 84); g.lineTo(64, 176); g.quadraticCurveTo(96, 166, 128, 184);
    g.moveTo(128, 88); g.quadraticCurveTo(160, 72, 192, 84); g.lineTo(192, 176); g.quadraticCurveTo(160, 166, 128, 184); g.stroke(); },
  market: g => { g.beginPath(); g.moveTo(80, 184); g.bezierCurveTo(70, 110, 130, 64, 192, 68); g.bezierCurveTo(196, 140, 150, 190, 80, 184); g.fill();
    g.strokeStyle = "rgba(0,0,0,0.18)"; g.lineWidth = 8; g.beginPath(); g.moveTo(84, 180); g.quadraticCurveTo(130, 130, 180, 82); g.stroke(); },
  summit: g => { g.beginPath(); g.moveTo(48, 188); g.lineTo(110, 92); g.lineTo(140, 136); g.lineTo(160, 112); g.lineTo(208, 188); g.closePath(); g.fill(); },
};
const people = [
  ["Mia", "Johnson", "mia@northwind.example", "Northwind Studio", ["#FFD6A5", "#FFB4A2", "#F2C4A0", "#6B3E26", "long", "#5E81F4"]],
  ["Ben", "Carter", "ben@carter.example", "", ["#BDE0FE", "#A2D2FF", "#C68B59", "#2E2E2E", "short", "#34C759"]],
  ["Olivia", "Brown", "olivia@brown.example", "City Library", ["#E4C1F9", "#D0A2F7", "#F5D1B5", "#C0392B", "bun", "#FF9500"]],
  ["Lucas", "Meyer", "lucas@meyer.example", "", ["#CAFFBF", "#9BF6A0", "#EAC09A", "#8D5524", "short", "#AF52DE"]],
  ["Emma", "Davis", "emma@davis.example", "Davis & Co.", ["#FFC8DD", "#FFAFCC", "#8D5524", "#1F1F1F", "long", "#0A84FF"]],
  ["Noah", "Wilson", "noah@wilson.example", "", ["#FDFFB6", "#FFE680", "#F1C27D", "#D9A441", "short", "#FF3B30"]],
  ["Sophia", "Martin", "sophia@martin.example", "Martin Design", ["#A0C4FF", "#BDB2FF", "#E0AC69", "#4A2C1D", "bun", "#30B0C7"]],
];
const companies = [
  ["Studio North", "team@studionorth.example", logo("#1C1C1E", glyphs.studio)],
  ["SkyWay Air", "trips@skyway.example", logo("#0A84FF", glyphs.plane)],
  ["Weekly Notes", "hello@weeklynotes.example", logo("#FF9F0A", glyphs.notes)],
  ["City Library", "info@citylibrary.example", logo("#8E5CF7", glyphs.library)],
  ["Green Market", "news@greenmarket.example", logo("#30B050", glyphs.market)],
  ["Summit Outdoor", "hello@summit.example", logo("#3A6B8C", glyphs.summit)],
];
const addCard = lines => book.addCard(VCardUtils.vCardToAbCard(["BEGIN:VCARD", "VERSION:4.0", ...lines, "END:VCARD"].join("\r\n")));
for (const [first, last, mail, org, look] of people) {
  addCard([`FN:${first} ${last}`, `N:${last};${first};;;`, `EMAIL;PREF=1:${mail}`, ...(org ? [`ORG:${org}`] : []),
           "TEL;TYPE=cell:+1 555 01" + String(10 + people.findIndex(p => p[0] == first)), `PHOTO:${face(look)}`]);
}
for (const [org, mail, photo] of companies) {
  addCard([`FN:${org}`, `ORG:${org}`, `EMAIL;PREF=1:${mail}`, `PHOTO:${photo}`]);
}
"""

DATA_CAL_JS = r"""
// Kalender: Personal, Work, Family mit englischen Terminen (Emojis aus den Stichwörtern)
// Thunderbirds Standardkalender wird „Personal“ (bleibt der gewählte, beschreibbare Kalender)
const mk = (name, color) => { const c = cal.manager.createCalendar("storage", Services.io.newURI("moz-storage-calendar://")); c.name = name; c.setProperty("color", color); cal.manager.registerCalendar(c); return c; };
const home = cal.manager.getCalendars().find(c => c.type == "storage") || mk("Personal", "#34C759");
home.name = "Personal"; home.setProperty("color", "#34C759"); home.setProperty("disabled", false);
const work = mk("Work", "#FF9500"), fam = mk("Family", "#AF52DE");
const t0 = cal.dtz.now();
const at = (d, h, m = 0) => { const t = t0.clone(); t.day = d; t.hour = h; t.minute = m; t.second = 0; return t; };
const day = d => { const t = t0.clone(); t.day = d; t.isDate = true; return t; };
const ev = async (c, title, s, e, rrule) => { const x = new CalEvent(); x.title = title; x.startDate = s; x.endDate = e;
  if (rrule) { x.recurrenceInfo = new CalRecurrenceInfo(x); x.recurrenceInfo.appendRecurrenceItem(cal.createRecurrenceRule(rrule)); }
  return c.addItem(x); };
const monday = (() => { for (let d = 1; d <= 7; d++) { const t = t0.clone(); t.day = d; if (t.weekday == 1) return d; } return 1; })();
await ev(work, "Team meeting", at(monday, 9, 30), at(monday, 10, 30), "RRULE:FREQ=WEEKLY;COUNT=6");
await ev(home, "Yoga", at(monday + 1, 7), at(monday + 1, 8), "RRULE:FREQ=WEEKLY;COUNT=6");
await ev(home, "Tennis", at(monday + 3, 18), at(monday + 3, 19, 30), "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3");
await ev(fam, "Anna's birthday", day(3), day(4));
await ev(home, "Dentist", at(6, 8, 30), at(6, 9, 15));
await ev(work, "Flight to Berlin", at(8, 7, 10), at(8, 8, 25));
await ev(work, "Workshop in Berlin", day(8), day(10));
await ev(work, "Lunch with Ben", at(13, 12, 30), at(13, 13, 30));
await ev(home, "Haircut", at(14, 17), at(14, 17, 45));
await ev(fam, "Concert", at(16, 20), at(16, 22, 30));
await ev(work, "Call with the client", at(20, 15), at(20, 15, 45));
await ev(home, "Coffee with Mia", at(21, 10), at(21, 11));
await ev(home, "Doctor", at(22, 11), at(22, 11, 30));
await ev(fam, "Dinner with friends", at(23, 19, 30), at(23, 22));
await ev(fam, "Shopping", at(24, 10), at(24, 11, 30));
await ev(work, "Workshop", at(Math.min(t0.day + 1, 28), 13), at(Math.min(t0.day + 1, 28), 16));
await ev(fam, "Movie night", at(Math.min(t0.day + 2, 28), 20), at(Math.min(t0.day + 2, 28), 22));
await ev(home, "Gym", at(Math.min(t0.day + 3, 28), 18), at(Math.min(t0.day + 3, 28), 19));
await ev(fam, "Halloween party", at(31, 19), at(31, 23));
await ev(home, "Vacation", day(17), day(20));
await ev(work, "Design review", at(t0.day, 14), at(t0.day, 15));
"""

DATA_WEATHER_JS = r"""
// Wetter in der Today-Pane: Open-Meteo nachgestellt (feste Antwort, kein Netz, kein echter Ort)
const { ExtensionParent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
Cu.evalInSandbox(`fetchWithTimeout = async (win, url) => {
    const body = url.includes("geocoding") ? { results: [{ name: "Vienna", country: "Austria", latitude: 48.21, longitude: 16.37 }] }
      : { current: { weather_code: 2, is_day: 1, temperature_2m: 18.4 } };
    return { ok: true, status: 200, text: async () => JSON.stringify(body) }; };`,
  ExtensionParent.GlobalManager.getExtension("mail-cards@sebastian.local").experimentAPIManager.global);
Services.prefs.setStringPref("extensions.mailcards.weatherPlace", "Vienna");
Services.prefs.setBoolPref("extensions.mailcards.weather", true);
await wait(1500);
"""

DATA_JS = DATA_MAIL_JS + DATA_CONTACTS_JS + DATA_CAL_JS + DATA_WEATHER_JS + r"""
return { mails: inbox.getTotalMessages(false), contacts: book.childCards.length };
"""

# sw: anderes Fenster (z. B. Begrüßung) statt des Hauptfensters, dann in doppelter Auflösung
SNAP_JS = r"""
const tw = typeof sw != "undefined" ? sw : w;
const bmp = await tw.browsingContext.currentWindowGlobal.drawSnapshot(null, tw == w ? 1728 / w.innerWidth : 2, "white");
const c = d.createElementNS("http://www.w3.org/1999/xhtml", "canvas"); c.width = bmp.width; c.height = bmp.height;
c.getContext("2d").drawImage(bmp, 0, 0);
return c.toDataURL("image/png");
"""

SHOTS = [
    ("mail", r"""
      const a3 = await toMail();
      const { MailServices } = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
      const inbox = MailServices.accounts.localFoldersServer.rootFolder.getFolderWithFlags(Ci.nsMsgFolderFlags.Inbox);
      a3.displayFolder(inbox.URI); await wait(1500);
      for (let i = 0; i < a3.gDBView.rowCount; i++) if (a3.gDBView.getMsgHdrAt(i).mime2DecodedSubject == "Photos from the trip") a3.threadTree.selectedIndex = i;
      await wait(2500); a3.threadTree.focus(); await wait(400);"""),
    # Suche oben rechts: Treffer gleich in der Mailliste, auch nur im Mailtext
    ("search", r"""
      const a3 = await toMail();
      const bar = d.querySelector("#unifiedToolbarContent global-search-bar");
      const input = bar.shadowRoot?.querySelector("input") || bar.querySelector("input");
      if (input) { input.value = "week"; }
      bar.dispatchEvent(new w.CustomEvent("search", { detail: "week", bubbles: true, composed: true })); await wait(3500);
      a3.threadTree.selectedIndex = 0; await wait(2500);"""),
    ("calendar", r"""
      tm.openTab("calendar", {}); await wait(2000); w.switchCalendarView("month", true); await wait(2500); w.currentView().goToDay(cal.dtz.now()); await wait(1500);"""),
    ("addressbook", r"""
      tm.openTab("addressBookTab", {}); await wait(2500);
      const ab = tm.currentTabInfo.browser.contentWindow;
      const list = ab.document.getElementById("cards");
      for (let i = 0; i < (list?.view?.rowCount || 0); i++) { if (list.view.getCardFromRow(i)?.displayName == "Mia Johnson") { list.selectedIndex = i; break; } }
      await wait(2000);"""),
    # Begrüßung nach der Installation: Wetter und Chat (Ersatz durch Bereich eines Add-ons oder Webseite)
    ("welcome", r"""
      const { ExtensionParent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
      const g = ExtensionParent.GlobalManager.getExtension("mail-cards@sebastian.local").experimentAPIManager.global;
      Cu.evalInSandbox(`enhancer.openHaloWindow(Services.wm.getMostRecentWindow("mail:3pane"), { welcome: true });`, g);
      const sw = await until(() => [...Services.wm.getEnumerator(null)].find(x => x.location?.href.startsWith("resource://mailcards/about/halo.html")
        && x.document.getElementById("fifth")), 8000);
      await wait(800);
      const btn = (sec, text) => [...sw.document.querySelectorAll(`#${sec} button`)].find(b => b.textContent == text);
      btn("weather", "Yes")?.click(); await wait(900);
      btn("fifth", "No")?.click(); await wait(900);"""),
]
# nur Bilder des Hauptfensters bekommen eine Store-Fassung
NO_STORE = {"welcome"}


def find_xpi(args):
    import glob
    return args.xpi or max((x for x in glob.glob(os.path.join(ROOT, "dist", "halo-spaces-*.xpi")) if not x.endswith("-atn.xpi")),
                           key=os.path.getmtime)


def store_main(args):
    """Bisheriger Weg: Store-Bilder (store-*.png, 1280 × 759) und ihre großen Fassungen."""
    xpi = find_xpi(args)
    args.out = args.out or "/tmp/halo-store-bilder"
    os.makedirs(args.out, exist_ok=True)
    profile = ht.create_profile(xpi, args.port, args.dark, prefix="halo-store-")
    proc = ht.start_thunderbird(ht.DEFAULT_TB, profile)
    try:
        if not ht.wait_port(args.port):
            sys.exit("Thunderbird hat Marionette nicht geöffnet")
        time.sleep(8)
        m = ht.Marionette(args.port)
        m.cmd("WebDriver:SetTimeouts", {"script": 120000})
        print("Daten:", m.js(DATA_JS), flush=True)
        m.js("await wait(3000); return 1;")
        prefix = "dunkel-" if args.dark else ""
        for name, js in SHOTS:
            data = m.js(js + SNAP_JS)
            path = os.path.join(args.out, f"{prefix}{name}.png")
            with open(path, "wb") as f:
                f.write(base64.b64decode(data.split(",", 1)[1]))
            print("Bild:", path, flush=True)
            if name in NO_STORE:
                continue
            store = os.path.join(args.out, f"{prefix}store-{name}.png")
            subprocess.run(["sips", "-z", "759", "1280", path, "--out", store], capture_output=True, check=True)
    finally:
        ht.stop_thunderbird(args.port, proc)
        shutil.rmtree(profile, ignore_errors=True)


# ====================================================================== README-Bilder (Vorgabe des Designers)
# Telefonnummern bleiben im README weg (keine Zahlen über 99); Zeile muss es im Kontaktteil geben
_TEL = '\n           "TEL;TYPE=cell:+1 555 01" + String(10 + people.findIndex(p => p[0] == first)), `PHOTO:${face(look)}`]);'
assert _TEL in DATA_CONTACTS_JS, "Kontaktteil geändert: Telefonzeile nicht gefunden"
WIN_W, WIN_H = 1500, 940  # Fenster in pt, Aufnahme in der Auflösung des Bildschirms (Testrechner 1x)
COMPOSE_W, COMPOSE_H = 900, 620  # Verfassen-Fenster in eigener Größe (Vorgabe des Designers 21.12.2026)
README_OUT = "/tmp/halo-readme-bilder"

# Uhr des Testprofils auf Freitag, 20.11.2026, 09:41 (Ortszeit) stellen, ohne die Systemuhr zu ändern: in jedem
# betroffenen Global ersetzt eine kleine Datei `Date` durch eine Fassung mit festem Abstand (läuft ab 09:41 weiter,
# damit Zeitgeber, die mit Date.now() rechnen, nicht stehen bleiben). Betroffen: Hauptfenster, eingebettete Seiten
# (about:3pane, Adressbuch), das gemeinsame Global der Module (cal.dtz.now() → Today Pane, Kalender, Agenda) und das
# Global der Erweiterung (Datum in den Karten, „now“/„in 2 hr“). Die Marionette-Sandbox behält die echte Uhr.
CLOCK_JS = r"""
const FIXED = new Date(2026, 10, 20, 9, 41, 0).getTime();
const OFF = FIXED - Date.now();
const uhrDatei = PathUtils.join(PathUtils.profileDir, "halo-uhr.js");
await IOUtils.writeUTF8(uhrDatei, `(function (g) { if (g.__haloUhr) return; const D = g.Date, off = ${OFF};
  const F = function Date(...a) { if (!new.target) return new D(D.now() + off).toString(); return a.length ? new D(...a) : new D(D.now() + off); };
  Object.setPrototypeOf(F, D); F.prototype = D.prototype; F.now = () => D.now() + off;
  Object.defineProperty(g, "Date", { value: F, writable: true, configurable: true }); g.__haloUhr = D; })(this);`);
// (über resource: laden – file:-Adressen lehnt loadSubScript ab, gesehen mit Thunderbird 162: „Trying to load untrusted URI“)
Services.io.getProtocolHandler("resource").QueryInterface(Ci.nsIResProtocolHandler)
  .setSubstitution("halo-uhr", Services.io.newURI(PathUtils.toFileURI(PathUtils.profileDir) + "/"));
const uhrUrl = "resource://halo-uhr/halo-uhr.js";
const uhr = g => { try { if (!g) return "fehlt"; Services.scriptloader.loadSubScript(uhrUrl, g); return (g.wrappedJSObject || g).__haloUhr ? "ok" : "?"; }
  catch (e) { return String(e).slice(0, 80); } };
const haloGlobal = () => ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs").ExtensionParent
  .GlobalManager.getExtension("mail-cards@sebastian.local").experimentAPIManager.global;
const uhrAlle = () => { const r = { fenster: uhr(w), module: uhr(Cu.getGlobalForObject(cal)), halo: uhr(haloGlobal()) };
  tm.tabInfo.forEach((t, i) => { try { const b = t.chromeBrowser || t.browser; if (b?.contentWindow) r["tab" + i] = uhr(b.contentWindow); } catch {} });
  return r; };
"""

README_DATA_JS = CLOCK_JS + r"""
const { MailServices } = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
const { CalEvent } = ChromeUtils.importESModule("resource:///modules/CalEvent.sys.mjs");
const { CalTodo } = ChromeUtils.importESModule("resource:///modules/CalTodo.sys.mjs");
const { CalRecurrenceInfo } = ChromeUtils.importESModule("resource:///modules/CalRecurrenceInfo.sys.mjs");
// nur das Hauptfenster mit dem Mail-Tab (Begrüßung, Kontoeinrichtung u. Ä. zu)
for (const x of [...Services.wm.getEnumerator(null)]) if (!x.location.href.includes("messenger.xhtml")) x.close();
while (tm.tabInfo.length > 1) tm.closeTab(tm.tabInfo[tm.tabInfo.length - 1]);
w.moveTo(40, 60); w.resizeTo(@WIN_W@, @WIN_H@); await stabil(() => [w.outerWidth, w.outerHeight]);
const uhrStand = uhrAlle();
// zwei Konten (Personal, Work) als POP3 ohne Abruf (kein Biff, keine Anmeldung beim Start, Adressen unter .example:
// nie eine Verbindung); „Lokale Ordner“ ausgeblendet, damit die Seitenleiste nur Favoriten und die zwei Konten zeigt.
// (Nicht Typ „none“: solche Konten heißen in der Seitenleiste alle „On My Mac“, haben keinen Kontopunkt und dürfen nicht
// Standardkonto sein – der Setter warf NS_ERROR_ILLEGAL_VALUE)
const konto = (user, host, pretty, email) => {
  const s = MailServices.accounts.createIncomingServer(user, host, "pop3"); s.prettyName = pretty; s.doBiff = false;
  try { s.loginAtStartUp = false; } catch {}
  const id = MailServices.accounts.createIdentity(); id.fullName = "Alex Morgan"; id.email = email;
  const a = MailServices.accounts.createAccount(); a.incomingServer = s; a.addIdentity(id);
  const root = s.rootFolder;
  for (const [n, f] of [["Inbox", "Inbox"], ["Drafts", "Drafts"], ["Sent", "SentMail"], ["Archives", "Archive"], ["Trash", "Trash"]]) {
    if (!root.containsChildNamed(n)) root.createSubfolder(n, null);
    root.getChildNamed(n).setFlag(Ci.nsMsgFolderFlags[f]); }
  return a; };
// „Lokale Ordner“ zuerst anlegen (frisches Profil ohne Kontoeinrichtung hat noch keine), damit das Ausblenden unten sie trifft
try { MailServices.accounts.localFoldersServer; } catch { MailServices.accounts.createLocalMailAccount(); }
const personal = konto("alex", "personal.example", "Personal", "alex@morgan.example");
const workAcc = konto("alex.morgan", "work.example", "Work", "alex@brightlane.example");
MailServices.accounts.defaultAccount = personal;
w.__readmePersonal = personal;
try { MailServices.accounts.localFoldersServer.hidden = true; } catch {}
await wait(800);  // Ordner anlegen (kein Fertig-Zeichen)
// Mails relativ zu Freitag 09:41 (Minuten davor); Anhang-Bild selbst gezeichnet
const date = min => new Date(FIXED - min * 60000).toUTCString().replace("GMT", "+0000");
const bild = (() => { const c = d.createElementNS("http://www.w3.org/1999/xhtml", "canvas"); c.width = 320; c.height = 200; const g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 320, 200); gr.addColorStop(0, "#5E81F4"); gr.addColorStop(1, "#AF52DE"); g.fillStyle = gr; g.fillRect(0, 0, 320, 200);
  g.fillStyle = "rgba(255,255,255,0.9)"; for (const [x, s] of [[40, 64], [130, 48], [204, 32], [262, 20]]) { g.beginPath(); g.roundRect(x, 100 - s / 2, s, s, s * 0.22); g.fill(); }
  return c.toDataURL("image/png").split(",")[1]; })();
const att = n => n.endsWith(".png") ? ["image/png", bild] : [n.endsWith(".pdf") ? "application/pdf" : "application/zip", btoa("halo.spaces example " + n)];
const post = (folder, list, tag) => list.forEach(([from, subject, body, min, read, opt = {}], i) => {
  const text = `${body}\r\n\r\nBest,\r\n${from.split(" ")[0]}\r\n`;
  const content = opt.att ? `Content-Type: multipart/mixed; boundary="halo-${tag}${i}"\r\n\r\n--halo-${tag}${i}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${text}\r\n` +
      opt.att.map(n => `--halo-${tag}${i}\r\nContent-Type: ${att(n)[0]}; name="${n}"\r\nContent-Disposition: attachment; filename="${n}"\r\n` +
        `Content-Transfer-Encoding: base64\r\n\r\n${att(n)[1]}\r\n`).join("") + `--halo-${tag}${i}--\r\n`
    : `Content-Type: text/plain; charset=UTF-8\r\n\r\n${text}`;
  folder.QueryInterface(Ci.nsIMsgLocalMailFolder).addMessage(
    `From: ${from}\r\nTo: Alex Morgan <alex@morgan.example>\r\nSubject: ${subject}\r\nDate: ${date(min)}\r\n` +
    `Message-ID: <readme-${tag}${i}@example.invalid>\r\nMIME-Version: 1.0\r\n${content}\r\n`); });
const mailsP = [
  ["Mia Johnson <mia@northwind.example>", "Dinner tonight?", "Are we still on for dinner tonight? I booked a table for seven at the little place near the river.", 6, false, { star: true }],
  ["Studio North <team@studionorth.example>", "New icons for the app", "Hi Alex,\r\n\r\nhere are the new icons for the app. We kept them calm and simple. The preview shows all sizes on one sheet.", 24, true, { att: ["Icon preview.png", "App icons.zip"] }],
  ["Grace Lee <grace@lee.example>", "Coffee next week?", "It has been far too long. Do you have time for a coffee next week? Any morning works for me.", 58, false],
  ["SkyWay Air <trips@skyway.example>", "Your flight to Lisbon", "Your booking is confirmed. Online check-in opens one day before departure.", 95, true, { star: true, att: ["Boarding pass.pdf"] }],
  ["Ben Carter <ben@carter.example>", "Photos from the trip", "The photos from our trip are online now. The sunset at the lake turned out even better than I hoped.", 140, true],
  ["Weekly Notes <hello@weeklynotes.example>", "Five ideas for a calm week", "A short read for your weekend: five small ideas for a calmer, more focused week.", 700, true],
  ["Olivia Brown <olivia@brown.example>", "Book club: next meeting", "The next book club meets on Thursday. We are reading a short novel this time, so there is still time to join.", 1100, true],
  ["Daniel Kim <daniel@kim.example>", "Re: Garden project", "Sounds great. I can bring the tools on Saturday morning, around nine.", 1500, true],
  ["City Library <info@citylibrary.example>", "Your books are ready", "The books you reserved are ready for pickup at the front desk until next Tuesday.", 2300, true],
  ["Emma Davis <emma@davis.example>", "Quick question about the offer", "Could you send me the updated offer by Wednesday? Then I can share it with the team before our call.", 2900, true, { star: true }],
  ["Green Market <news@greenmarket.example>", "Fresh this week: apples and pumpkins", "Autumn is here: fresh apples, pumpkins and warm bread at the market every Saturday.", 3700, true],
  ["Noah Wilson <noah@wilson.example>", "Running on Sunday", "Same time as last week? Meet at the park entrance at eight.", 4600, true],
  ["Summit Outdoor <hello@summit.example>", "Your order is on its way", "Good news: your new hiking boots left our warehouse today and should arrive soon.", 5400, true],
  ["Sophia Martin <sophia@martin.example>", "Sketches for the poster", "Attached are three sketches for the poster. I like the second one best, what do you think?", 6800, true, { att: ["Poster sketches.pdf"] }],
];
const mailsW = [
  ["Lucas Meyer <lucas@meyer.example>", "Agenda for Monday", "Here is the agenda for Monday. Let me know if anything is missing.", 35, false],
  ["Emma Davis <emma@davis.example>", "Updated offer", "Thanks for the quick reply. The updated offer looks good to us.", 300, true],
  ["Studio North <team@studionorth.example>", "Plans for December", "Shall we plan the next round of icons for early December?", 1800, true],
  ["Noah Wilson <noah@wilson.example>", "Team lunch", "Team lunch is on Wednesday at half past twelve.", 3000, true],
];
const inboxOf = a => a.incomingServer.rootFolder.getChildNamed("Inbox");
post(inboxOf(personal), mailsP, "p"); post(inboxOf(workAcc), mailsW, "w");
await wait(800);  // Mails schreiben (kein Fertig-Zeichen)
for (const [a, list] of [[personal, mailsP], [workAcc, mailsW]]) { const f = inboxOf(a);
  for (const h of f.messages) { const m = list.find(x => x[1] == h.mime2DecodedSubject);
    if (m && m[4]) h.markRead(true); if (m?.[5]?.star) f.markMessagesFlagged([h], true); } }
""" + DATA_CONTACTS_JS.replace(_TEL, ' `PHOTO:${face(look)}`]);') + r"""
// Kalender (Personal, Work, Family) und Aufgaben im November 2026, Woche Mo 16. bis So 22.; heute Freitag, 20.
const mk = (name, color) => { const c = cal.manager.createCalendar("storage", Services.io.newURI("moz-storage-calendar://")); c.name = name; c.setProperty("color", color); cal.manager.registerCalendar(c); return c; };
const home = cal.manager.getCalendars().find(c => c.type == "storage") || mk("Personal", "#34C759");
home.name = "Personal"; home.setProperty("color", "#34C759"); home.setProperty("disabled", false);
const work = mk("Work", "#FF9500"), fam = mk("Family", "#AF52DE");
const t0 = cal.dtz.now();
const at = (dd, h, m = 0) => { const t = t0.clone(); t.year = 2026; t.month = 10; t.day = dd; t.hour = h; t.minute = m; t.second = 0; return t; };
const day = dd => { const t = at(dd, 0); t.isDate = true; return t; };
const ev = async (c, title, s, e, rrule) => { const x = new CalEvent(); x.title = title; x.startDate = s; x.endDate = e;
  if (rrule) { x.recurrenceInfo = new CalRecurrenceInfo(x); x.recurrenceInfo.appendRecurrenceItem(cal.createRecurrenceRule(rrule)); }
  return c.addItem(x); };
await ev(work, "Team meeting", at(2, 9, 30), at(2, 10, 30), "RRULE:FREQ=WEEKLY;COUNT=5");
await ev(home, "Yoga", at(3, 7), at(3, 8), "RRULE:FREQ=WEEKLY;COUNT=5");
await ev(home, "Tennis", at(5, 18), at(5, 19, 30), "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3");
await ev(fam, "Anna's birthday", day(3), day(4));
await ev(home, "Dentist", at(6, 8, 30), at(6, 9, 15));
await ev(work, "Flight to Lisbon", at(10, 7, 10), at(10, 9, 25));
await ev(work, "Workshop in Lisbon", day(10), day(13));
await ev(work, "Lunch with Ben", at(13, 12, 30), at(13, 13, 30));
await ev(home, "Haircut", at(14, 17), at(14, 17, 45));
await ev(fam, "Concert", at(17, 20), at(17, 22, 30));
await ev(work, "Call with the client", at(18, 15), at(18, 15, 45));
await ev(home, "Doctor", at(19, 11), at(19, 11, 30));
await ev(work, "Team stand-up", at(20, 9, 30), at(20, 10));
await ev(work, "Design review", at(20, 11, 45), at(20, 12, 30));
await ev(home, "Coffee with Grace", at(20, 16), at(20, 16, 45));
await ev(fam, "Dinner with Mia", at(20, 19), at(20, 21));
await ev(home, "Farmers market", at(21, 10), at(21, 11, 30));
await ev(fam, "Movie night", at(21, 20), at(21, 22));
await ev(home, "Run in the park", at(22, 8), at(22, 9));
await ev(fam, "Family brunch", at(22, 11), at(22, 13));
await ev(fam, "Shopping", at(24, 10), at(24, 11, 30));
await ev(home, "Gym", at(26, 18), at(26, 19));
await ev(fam, "Weekend trip", day(27), day(30));
const todo = async (c, title, due, opt = {}) => { const x = new CalTodo(); x.title = title; if (due) x.dueDate = due;
  if (opt.prio) x.priority = opt.prio; if (opt.text) x.setProperty("DESCRIPTION", opt.text); if (opt.done) x.isCompleted = true; return c.addItem(x); };
await todo(home, "Pay the electricity bill", at(20, 18), { prio: 1 });
await todo(home, "Pick up dry cleaning", at(20, 17));
await todo(work, "Prepare slides for Monday", at(23, 9), { text: "Ten slides at most. Start with the new icons, then the plans for December." });
await todo(home, "Book train tickets", at(21, 12));
await todo(fam, "Send photos to Ben", at(22, 20));
await todo(home, "Renew library card", at(18, 12), { done: true });
""" + DATA_WEATHER_JS + r"""
// Today Pane und Minikalender auf den festen Tag
try { w.TodayPane.setDay(cal.dtz.now()); } catch {}
for (const mm of d.querySelectorAll("calendar-minimonth")) { try { mm.showMonth(new Date(FIXED)); } catch {} }
await ruhig(1500);
return { uhr: uhrStand, heute: cal.dtz.now().icalString, mails: inboxOf(personal).getTotalMessages(false) + inboxOf(workAcc).getTotalMessages(false),
  kontakte: book.childCards.length, dpr: w.devicePixelRatio };
"""

# gemeinsame Hilfen der Szenen (Rechtecke in Koordinaten des Hauptfensters)
SCENE_JS = r"""
const { MailServices } = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
const personalAccount = () => w.__readmePersonal || MailServices.accounts.accounts.find(a => a.incomingServer?.prettyName == "Personal");
const personalInbox = () => personalAccount().incomingServer.rootFolder.getChildNamed("Inbox");
const todayPane = async open => { if (w.TodayPane.isVisible != open) { d.getElementById("calendar_toggle_todaypane_command").doCommand(); await ruhig(1200); } };
// Suchfeld der Mail (es gibt je Bereich eines; nur das sichtbare nimmt die Suche an)
const searchInput = () => { const bar = [...d.querySelectorAll("#unifiedToolbarContent global-search-bar")].find(b => b.getBoundingClientRect().width > 0);
  return bar && { bar, input: bar.shadowRoot?.querySelector("input") || bar.querySelector("input") }; };
const box = (el, off = { x: 0, y: 0 }) => { const r = el.getBoundingClientRect(); return { x: r.left + off.x, y: r.top + off.y, w: r.width, h: r.height }; };
const mailScene = async () => { const a3 = await toMail();
  try { a3.paneLayout.folderPaneVisible = true; } catch {}
  a3.displayFolder(personalInbox().URI); await bis(() => a3.gDBView?.rowCount > 0, "Mails im Posteingang");
  for (let i = 0; i < a3.gDBView.rowCount; i++) if (a3.gDBView.getMsgHdrAt(i).mime2DecodedSubject == "New icons for the app") a3.threadTree.selectedIndex = i;
  await todayPane(true); await ruhig(2500); a3.threadTree.focus(); await ruhig(600); return a3; };
"""

# Szenen: name → (Datei, Art, JS). Art: window = ganzes Hauptfenster, crop = Ausschnitt (JS liefert das Rechteck),
# popup = Popup w.__shotPopup, other = anderes Fenster w.__shotWin
SCENES = {
    "mail-inbox": ("mail-inbox.png", "window", "await mailScene();"),
    "sender-pictures": ("sender-pictures.png", "crop", r"""
      const a3 = await mailScene(); const b = tm.tabInfo[0].chromeBrowser.getBoundingClientRect();
      return box(a3.document.getElementById("threadTree"), { x: b.left, y: b.top });"""),
    "today-pane": ("today-pane.png", "crop", r"""
      await mailScene(); return box(d.getElementById("today-pane-panel"));"""),
    # Suche oben rechts: Treffer in der Kartenliste mit Kopf „Searching … results“
    # Suchbegriff im Feld, Kopf „Searching“ mit Ort und Anzahl, Wort in den Karten markiert, erster Treffer geöffnet
    "search": ("search.png", "window", r"""
      // (der Suchordner liegt in „Lokale Ordner“: solange sie ausgeblendet sind, öffnet die Mail ihn nicht – für die Suche
      // kurz einblenden, danach wieder aus, solange der Suchordner offen bleibt)
      const a3 = await mailScene();
      MailServices.accounts.localFoldersServer.hidden = false; await ruhig(800);
      w.__shotKeepSearch = true;
      // danach Suche beenden wie von Hand (Feld leeren, Fokus weg): sonst blieb das Feld offen samt Fokusring in den
      // folgenden Bildern (li[mc-search-open] schließt erst bei leerem Feld)
      w.__shotAfter = async () => { w.__shotKeepSearch = false;
        const s2 = searchInput();
        if (s2?.input) { s2.input.value = ""; s2.input.dispatchEvent(new w.InputEvent("input", { bubbles: true, composed: true }));
          s2.bar.dispatchEvent(new w.CustomEvent("search", { detail: "", bubbles: true, composed: true })); s2.input.blur(); }
        await ruhig(800);
        d.querySelector("#unifiedToolbarContent > li[mc-search-open]")?.removeAttribute("mc-search-open");
        MailServices.accounts.localFoldersServer.hidden = true; await ruhig(800); };
      const s = searchInput(); if (!s?.input) throw new Error("Suchfeld fehlt");
      s.input.focus(); s.input.value = "week";
      s.input.dispatchEvent(new w.InputEvent("input", { bubbles: true, composed: true, data: "k", inputType: "insertText" }));
      s.bar.dispatchEvent(new w.CustomEvent("search", { detail: "week", bubbles: true, composed: true }));
      const kopf = () => d.querySelector("#mcListHeader .mc-lh-count")?.textContent || "";
      await bis(() => /[1-9]\d* results?/.test(kopf()) && tm.currentAbout3Pane.gDBView?.rowCount > 0, "Trefferliste", 15000);
      await ruhig(1500);
      const b3 = tm.currentAbout3Pane, suchordner = b3.gFolder?.URI;
      MailServices.accounts.localFoldersServer.hidden = true; await ruhig(1200);
      if (b3.gFolder?.URI != suchordner) { MailServices.accounts.localFoldersServer.hidden = false; await ruhig(800); b3.displayFolder(suchordner); await ruhig(1500); }
      b3.threadTree.selectedIndex = 0; await ruhig(2500); b3.threadTree.focus(); await ruhig(800);"""),
    # Ausweich (--search-menu): offenes Vorschlagsmenü der Suche
    "search-menu": ("search.png", "window", r"""
      await mailScene();
      const bar = d.querySelector("#unifiedToolbarContent global-search-bar");
      const input = bar.shadowRoot?.querySelector("input") || bar.querySelector("input");
      if (!input) throw new Error("Suchfeld fehlt");
      input.focus(); input.value = "wee"; input.dispatchEvent(new w.InputEvent("input", { bubbles: true, composed: true, data: "e", inputType: "insertText" }));
      await ruhig(2000);"""),
    # Unterhaltung als Karten (Board Qywmk: beim Öffnen keine Karte umrandet): zwei empfangene Mails von Ben Carter und
    # die eigene Antwort dazwischen aus „Sent“ (Personal), neueste oben; der zitierte ältere Verlauf jeder Antwort ist
    # eingeklappt, darunter „Show More“. Die drei Mails gibt es nur für dieses Bild (danach wieder gelöscht)
    "conversation": ("conversation.png", "window", r"""
      const { GlodaMsgIndexer } = ChromeUtils.importESModule("resource:///modules/gloda/IndexMsg.sys.mjs");
      const { Gloda } = ChromeUtils.importESModule("resource:///modules/gloda/GlodaPublic.sys.mjs");
      if (!Services.prefs.getBoolPref("mailnews.database.global.indexer.enabled", false)) throw new Error("Suchindex (Gloda) aus");
      const FIX = new Date(2026, 10, 20, 9, 41, 0).getTime();
      const inbox = personalInbox(), sent = inbox.parent.getChildNamed("Sent");
      const ALEX = "Alex Morgan <alex@morgan.example>", BEN = "Ben Carter <ben@carter.example>";
      const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const when = min => new Date(FIX - min * 60000);
      const prefix = (min, who) => `On ${when(min).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", year: "numeric" })} at ` +
        `${when(min).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}, ${esc(who)} wrote:`;
      const html = (paras, sign, quote) => `<html><body><p>${paras.map(esc).join("</p><p>")}</p><p>Best,<br>${sign}</p>` +
        (quote ? `<div class="moz-cite-prefix">${prefix(quote.min, quote.from)}</div><blockquote type="cite">${quote.body}</blockquote>` : "") + "</body></html>";
      const m1 = { from: BEN, min: 2950, body: html(["Hi Alex,", "the cabin at the lake is free on the first weekend of December. Shall we go? There is room for four, and the boat is included."], "Ben") };
      const m2 = { from: ALEX, min: 2400, body: html(["Hi Ben,", "that sounds wonderful, count me in! I can drive and bring food for Saturday. Shall we ask Mia and Noah too?"], "Alex", m1) };
      const m3 = { from: BEN, min: 18, body: html(["Great news: Mia and Noah are in as well. We leave on Friday at four, and I will book the boat for Saturday morning."], "Ben", m2) };
      const put = (folder, m, subject, id, ref) => folder.QueryInterface(Ci.nsIMsgLocalMailFolder).addMessage(
        `From: ${m.from}\r\nTo: ${m.from == ALEX ? BEN : ALEX}\r\nSubject: ${subject}\r\nDate: ${when(m.min).toUTCString().replace("GMT", "+0000")}\r\n` +
        `Message-ID: <readme-lake${id}@example.invalid>\r\n` + (ref ? `In-Reply-To: <readme-lake${ref}@example.invalid>\r\nReferences: ${ref == 2 ? "<readme-lake1@example.invalid> " : ""}<readme-lake${ref}@example.invalid>\r\n` : "") +
        `MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n${m.body}\r\n`);
      put(inbox, m1, "Weekend at the lake", 1); put(sent, m2, "Re: Weekend at the lake", 2, 1); put(inbox, m3, "Re: Weekend at the lake", 3, 2);
      const mine = f => [...f.messages].filter(h => /^<?readme-lake/.test(h.messageId));
      await bis(() => mine(inbox).length == 2 && mine(sent).length == 1, "Mails der Unterhaltung gespeichert", 8000);
      for (const h of mine(inbox)) h.markRead(true);
      const all = [...mine(inbox), ...mine(sent)];
      GlodaMsgIndexer.indexMessages(all.map(h => [h.folder, h.messageKey]));
      const newest = mine(inbox).find(h => h.messageId.startsWith("readme-lake3"));
      // Suchindex abfragen im 100-ms-Takt, höchstens 30 s, bis die Unterhaltung alle drei Mails kennt
      for (let i = 0; i < 300; i++) { const ok = await new Promise(r => Gloda.getMessageCollectionForHeader(newest, { onItemsAdded() {}, onItemsModified() {}, onItemsRemoved() {},
          onQueryCompleted: c => { const conv = c.items[0]?.conversation; if (!conv) return r(false);
            conv.getMessagesCollection({ onItemsAdded() {}, onItemsModified() {}, onItemsRemoved() {}, onQueryCompleted: x => r(x.items.filter(y => y.folderMessage).length >= 3) }); } }));
        if (ok) break; await wait(100); }
      const a3 = await toMail();
      // Suchfeld leeren (die Szene search davor ließ „week“ und den Löschknopf stehen)
      try { const s = searchInput(); if (s?.input?.value) { s.input.value = ""; s.input.dispatchEvent(new w.InputEvent("input", { bubbles: true, composed: true }));
        s.bar.dispatchEvent(new w.CustomEvent("search", { detail: "", bubbles: true, composed: true })); await ruhig(1200); } s?.input?.blur(); } catch {}
      try { a3.paneLayout.folderPaneVisible = true; } catch {}
      a3.displayFolder(inbox.URI); await bis(() => a3.gDBView?.rowCount > 0, "Mails im Posteingang");
      await todayPane(true);
      // (die neueste Mail steckt im Faden der ersten: Faden aufklappen und sie wählen)
      const row = a3.gDBView.findIndexOfMsgHdr(newest, true);
      if (row < 0) throw new Error("neueste Mail der Unterhaltung nicht in der Liste");
      a3.threadTree.selectedIndex = row;
      const convBox = () => a3.document.getElementById("mcConversation");
      const shown = () => { const b = convBox(); if (!b || a3.getComputedStyle(b).visibility != "visible") return 0;
        const cards = [...b.querySelectorAll(".mc-conv-card")];
        return cards.length == 3 && cards.every(c => (c.querySelector(".mc-conv-browser")?.contentDocument?.getElementById("messagepane")?.contentDocument?.body?.textContent || "").trim()) && cards.length; };
      await bis(shown, "Unterhaltung mit drei Karten", 15000).catch(e => { const b = convBox();
        throw new Error(e.message + " " + JSON.stringify({ box: !!b, vis: b && a3.getComputedStyle(b).visibility, cards: b?.querySelectorAll(".mc-conv-card").length,
          gloda: Services.prefs.getBoolPref("mailnews.database.global.indexer.enabled", false), sel: a3.gDBView.hdrForFirstSelectedMessage?.messageId,
          texte: [...(b?.querySelectorAll(".mc-conv-card") || [])].map(c => (c.querySelector(".mc-conv-browser")?.contentDocument?.getElementById("messagepane")?.contentDocument?.body?.textContent || "").trim().slice(0, 30)) })); });
      await bis(() => [...convBox().querySelectorAll(".mc-conv-browser")].some(b => b.contentDocument?.getElementById("messagepane")?.contentDocument?.querySelector(".mc-show-more")), "„Show More“", 8000);
      a3.threadTree.focus(); await ruhig(2500);
      // Statuszeile ohne „Loading Message…“ (die Karten laden ihre Mails einzeln nach)
      await bis(() => !(d.getElementById("statusText")?.value || d.getElementById("statusText")?.textContent || "").trim(), "Statuszeile leer", 8000).catch(() => {});
      await ruhig(500);
      w.__shotAfter = async () => {
        for (const f of [inbox, sent]) { const hs = mine(f); if (hs.length) f.deleteMessages(hs, null, true, false, null, false); }
        await ruhig(800); };"""),
    "calendar-week": ("calendar-week.png", "window", r"""
      await toCalendar(); w.switchCalendarView("week", true); await ruhig(1500); w.currentView().goToDay(cal.dtz.now()); await ruhig(2000);"""),
    "calendar-month": ("calendar-month.png", "window", r"""
      await toCalendar(); w.switchCalendarView("month", true); await ruhig(1500); w.currentView().goToDay(cal.dtz.now()); await ruhig(2000);"""),
    # Schnellfenster „Neuer Termin“ mit Beispiel (wie ui_tour.py „kal-schnellfenster-beispiel“)
    "quick-event": ("quick-event.png", "popup", r"""
      await toCalendar(); w.switchCalendarView("week", true); await ruhig(800);
      const li = [...d.querySelectorAll(`#unifiedToolbarContent li[item-id="new-event"]`)].find(x => x.getBoundingClientRect().width > 0);
      if (!li) throw new Error("„+“ fehlt");
      li.querySelector("button").click();
      const p = await bis(() => (x => x?.state == "open" && x)(d.getElementById("mcQuickPanel")), "Schnellfenster offen");
      const f = p.__mc; f.title.value = "Team Lunch"; f.location.value = "Café Central";
      f.repeat.value = "WEEKLY"; f.repeat.dispatchEvent(new w.Event("change")); f.alert.value = "PT15M"; f.alert.dispatchEvent(new w.Event("change"));
      f.title.blur(); await ruhig(800); w.__shotPopup = p;"""),
    # Aufgaben in der Kanban-Ansicht (Not Started, In Progress, Completed), je Spalte mindestens zwei Karten, Today Pane
    # offen wie bei mail-inbox; die Aufgaben für „In Progress“ und „Completed“ gibt es nur für dieses Bild
    # (w.__shotAfter nimmt sie und die Ansicht nach der Aufnahme zurück, die übrigen Szenen bleiben wie bisher)
    "tasks": ("tasks.png", "window", r"""
      const { CalTodo } = ChromeUtils.importESModule("resource:///modules/CalTodo.sys.mjs");
      const kal = n => cal.manager.getCalendars().find(c => c.name == n);
      const due = dd => { const t = cal.dtz.now().clone(); t.day = dd; t.hour = 12; t.minute = 0; t.second = 0; return t; };
      const extra = [];
      for (const [c, title, dd, pct] of [["Personal", "Plan the garden project", 25, 40], ["Work", "Draft the newsletter", 23, 60],
                                         ["Family", "Order new hiking boots", 17, 100], ["Work", "Send the updated offer", 18, 100]]) {
        const x = new CalTodo(); x.title = title; x.dueDate = due(dd);
        if (pct == 100) x.isCompleted = true; else { x.percentComplete = pct; x.status = "IN-PROCESS"; }
        extra.push(await kal(c).addItem(x)); }
      Services.prefs.setCharPref("extensions.mailcards.taskView", "board");
      tm.openTab("tasks", {}); await todayPane(true);
      const list = d.getElementById("mcTaskCards");
      await bis(() => { const cols = [...(list?.querySelectorAll(".mc-tb-col") || [])];
        return cols.length == 3 && cols.every(col => col.querySelectorAll(".mc-tc[data-index]").length >= 2); }, "drei Spalten mit je zwei Karten", 10000);
      await ruhig(2000);
      w.__shotAfter = async () => {
        Services.prefs.clearUserPref("extensions.mailcards.taskView");
        for (const x of extra) { try { await x.calendar.deleteItem(x); } catch {} }
        for (const t of [...tm.tabInfo].slice(1)) tm.closeTab(t);
        await ruhig(800); };"""),
    "addressbook-contacts": ("addressbook-contacts.png", "window", r"""
      tm.openTab("addressBookTab", {}); await ruhig(2500);
      if (@TODAY_CLOSED@) await todayPane(false);
      const ab = tm.currentTabInfo.browser.contentWindow;
      const list = ab.document.getElementById("cards");
      for (let i = 0; i < (list?.view?.rowCount || 0); i++) { if (list.view.getCardFromRow(i)?.displayName == "Mia Johnson") { list.selectedIndex = i; break; } }
      await ruhig(2000);"""),
    # Begrüßung nach der Installation: Wetter und Chat (Ersatz durch Bereich eines Add-ons oder Webseite)
    "welcome": ("welcome.png", "other", r"""
      const { ExtensionParent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
      const g = ExtensionParent.GlobalManager.getExtension("mail-cards@sebastian.local").experimentAPIManager.global;
      Cu.evalInSandbox(`enhancer.openHaloWindow(Services.wm.getMostRecentWindow("mail:3pane"), { welcome: true });`, g);
      const sw = await bis(() => [...Services.wm.getEnumerator(null)].find(x => x.location?.href.startsWith("resource://mailcards/about/halo.html")
        && x.document.getElementById("fifth")), "Begrüßung offen", 8000);
      await ruhig(800);
      const btn = (sec, text) => [...sw.document.querySelectorAll(`#${sec} button`)].find(b => b.textContent == text);
      btn("weather", "Yes")?.click(); await ruhig(900);
      btn("fifth", "No")?.click(); await ruhig(900);
      w.__shotWin = sw;"""),
    # Verfassen-Fenster: To und Subject ausgefüllt, kurzer Text, Kontopunkt vor dem Absender (Konto Personal), ohne
    # Kontaktfenster, Knöpfe in Ruhe (Fokus im Text)
    "compose": ("compose.png", "other", r"""
      const id = personalAccount().defaultIdentity;
      const params = Cc["@mozilla.org/messengercompose/composeparams;1"].createInstance(Ci.nsIMsgComposeParams);
      const fields = Cc["@mozilla.org/messengercompose/composefields;1"].createInstance(Ci.nsIMsgCompFields);
      fields.to = "Grace Lee <grace@lee.example>"; fields.subject = "Coffee on Tuesday";
      fields.body = "<p>Hi Grace,</p><p>Tuesday morning works great for me. Shall we meet at nine at the little café by the park?</p><p>See you soon,<br>Alex</p>";
      params.composeFields = fields; params.identity = id; params.format = Ci.nsIMsgCompFormat.HTML;
      const before = new Set(Services.wm.getEnumerator("msgcompose"));
      MailServices.compose.OpenComposeWindowWithParams(null, params);
      const cw = await bis(() => [...Services.wm.getEnumerator("msgcompose")].find(x => !before.has(x) && x.document.readyState == "complete" && x.gMsgCompose), "Verfassen-Fenster", 15000);
      w.__shotAfter = async () => { if (!cw.closed) { cw.gContentChanged = false; if (cw.gMsgCompose) cw.gMsgCompose.bodyModified = false; cw.close(); await bis(() => cw.closed, "Verfassen zu", 5000); }
        await ruhig(600); };
      cw.moveTo(40, 60); cw.resizeTo(@COMPOSE_W@, @COMPOSE_H@); await stabil(() => [cw.outerWidth, cw.outerHeight]);
      const cd = cw.document;
      const side = cd.getElementById("contactsSidebar");
      if (side && side.getBoundingClientRect().width > 0) { cw.toggleContactsSidebar(); await ruhig(600); }
      await bis(() => cd.getElementById("msgIdentity")?.style.getPropertyValue("--mc-acc"), "Kontopunkt am Absender", 6000);
      try { cw.SetMsgBodyFrameFocus(); } catch { cd.getElementById("messageEditor")?.focus(); }
      await ruhig(2000);
      w.__shotWin = cw;"""),
}
# (conversation nach den Szenen des Posteingangs, compose zuletzt: beide legen für ihr Bild kurz eigene Daten an)
README_ORDER = ["mail-inbox", "sender-pictures", "mail-dark", "today-pane", "search", "conversation", "calendar", "quick-event",
                "tasks", "addressbook-contacts", "welcome", "compose"]

WIN_INFO_JS = r"""
const tw = (@WHICH@) || w;
return { pid: Services.appinfo.processID, x: tw.screenX, y: tw.screenY, w: tw.outerWidth, h: tw.outerHeight,
         ix: tw.mozInnerScreenX, iy: tw.mozInnerScreenY, dpr: tw.devicePixelRatio };
"""
POPUP_INFO_JS = r"""
const p = w.__shotPopup; if (!p) return null;
const r = p.getOuterScreenRect(); return { state: p.state, x: r.left, y: r.top, w: r.width, h: r.height, pid: Services.appinfo.processID };
"""
# Ausweich ohne HiDPI (--snapshot): Fensterinhalt bzw. Rechteck in 2x per drawSnapshot (ohne Schatten, Ampel, Rand)
SNAP2_JS = r"""
const tw = (@WHICH@) || w, rc = @RECT@;
const bmp = await tw.browsingContext.currentWindowGlobal.drawSnapshot(rc ? new tw.DOMRect(rc.x, rc.y, rc.w, rc.h) : null, 2, "white");
const c = d.createElementNS("http://www.w3.org/1999/xhtml", "canvas"); c.width = bmp.width; c.height = bmp.height;
c.getContext("2d").drawImage(bmp, 0, 0);
return c.toDataURL("image/png");
"""


# Vor jeder Aufnahme: Zielfenster aktiv (sonst graue Ampel, Thunderbird blendet inaktive Fenster ab), Statuszeile leer
# („Done“, „Loading Message…“). Today Pane: der Glasrand oben gilt, sobald die Liste gescrollt ist – heute steht als
# erste Zeile ganz oben (darüber liegen die früheren Termine des Monats), der Rand verdeckt sie also halb. Fehler der App,
# nicht des Skripts (Messung 21.12.2026: erste Zeile von heute bei 0 px, data-mc-scrolled gesetzt); bis zur Korrektur
# nimmt das Skript den Rand vor der Aufnahme weg, damit der laufende Termin ganz zu sehen ist
BEFORE_SHOT_JS = r"""
const tw = (@WHICH@) || w;
tw.focus(); await bis(() => tw.document.hasFocus(), "Fenster aktiv", 3000).catch(() => {});
// Suchfeld in Ruhe (kein Fokusring), außer die Szene zeigt die Suche (w.__shotKeepSearch)
// (Thunderbird gibt dem Fenster den Fokus erst kurz nach dem Aktivieren zurück, oft an das Suchfeld: mehrmals prüfen)
if (tw == w && !w.__shotKeepSearch) {
  for (let i = 0; i < 8; i++) {
    const bar = [...d.querySelectorAll("#unifiedToolbarContent global-search-bar")].find(b => b.getBoundingClientRect().width > 0);
    const inp = bar && (bar.shadowRoot?.querySelector("input") || bar.querySelector("input"));
    // (das Feld im Schatten-DOM: :focus des Eingabefelds selbst prüfen, :focus-within am Feld meldete es nicht)
    if (bar && (inp?.matches(":focus") || bar.matches(":focus-within") || d.activeElement == bar || bar.shadowRoot?.activeElement)) {
      // (nach der Suche zeigte das Feld :focus, obwohl der Fokus längst in der Liste lag (Services.focus ohne Element):
      // einmal richtig hinein und wieder heraus setzt den Zustand zurück)
      inp?.focus(); inp?.blur(); Services.focus.clearFocus(w);
      if (tm.currentTabInfo?.mode?.name == "mail3PaneTab") tm.currentAbout3Pane?.threadTree.focus();
    }
    await ruhig(250);
  }
  const bar = [...d.querySelectorAll("#unifiedToolbarContent global-search-bar")].find(b => b.getBoundingClientRect().width > 0);
  if ((bar?.shadowRoot?.querySelector("input") || bar?.querySelector("input"))?.matches(":focus")) console.warn("README-Bild: Suchfeld hat noch den Fokus");
}
const st = d.getElementById("statusText"); if (st) { if ("value" in st) st.value = ""; st.textContent = ""; }
d.getElementById("agenda")?.removeAttribute("data-mc-scrolled");
await ruhig(600); return 1;
"""
# Hintergrund hinter dem Schnellfenster (es ist kein eigenes Fenster für screencapture): Fläche über dem Hauptfenster
BACKDROP_JS = r"""
let b = d.getElementById("haloShotBackdrop");
if (!b) { b = d.createElementNS("http://www.w3.org/1999/xhtml", "div"); b.id = "haloShotBackdrop"; d.documentElement.appendChild(b); }
b.setAttribute("style", "position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; background: @COLOR@;");
await ruhig(500); return 1;
"""


def activate(m):
    """Thunderbird nach vorn holen (NSRunningApplication der Test-PID, ohne System Events)."""
    pid = m.js("return Services.appinfo.processID;")
    subprocess.run(["osascript", "-l", "JavaScript", "-e",
                    f'ObjC.import("AppKit"); $.NSRunningApplication.runningApplicationWithProcessIdentifier({int(pid)}).activateWithOptions(3)'],
                   capture_output=True, timeout=20)


def png_read(path):
    """PNG (8 Bit, RGB oder RGBA, ohne Zeilensprung) → Breite, Höhe, RGBA-Bytes. Nur Standardbibliothek."""
    import struct
    import zlib
    with open(path, "rb") as f:
        raw = f.read()
    pos, idat, ihdr = 8, [], None
    while pos < len(raw):
        n, typ = struct.unpack(">I4s", raw[pos:pos + 8])
        body = raw[pos + 8:pos + 8 + n]
        if typ == b"IHDR":
            ihdr = struct.unpack(">IIBBBBB", body)
        elif typ == b"IDAT":
            idat.append(body)
        elif typ == b"IEND":
            break
        pos += 12 + n
    width, height, depth, ctype, _, _, interlace = ihdr
    if depth != 8 or ctype not in (2, 6) or interlace:
        raise RuntimeError(f"PNG-Form nicht unterstützt: {path}")
    bpp = 4 if ctype == 6 else 3
    stride = width * bpp
    data = zlib.decompress(b"".join(idat))
    out, prev = bytearray(), bytearray(stride)
    for y in range(height):
        line = data[y * (stride + 1):(y + 1) * (stride + 1)]
        ft, cur = line[0], bytearray(line[1:])
        for i in range(stride):
            a = cur[i - bpp] if i >= bpp else 0
            b = prev[i]
            c = prev[i - bpp] if i >= bpp else 0
            if ft == 1:
                cur[i] = (cur[i] + a) & 255
            elif ft == 2:
                cur[i] = (cur[i] + b) & 255
            elif ft == 3:
                cur[i] = (cur[i] + ((a + b) >> 1)) & 255
            elif ft == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                cur[i] = (cur[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        out += cur if bpp == 4 else b"".join(bytes(cur[i:i + 3]) + b"\xff" for i in range(0, stride, 3))
        prev = cur
    return width, height, out


def png_write(path, width, height, rgba):
    import struct
    import zlib
    chunk = lambda t, b: struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b) & 0xFFFFFFFF)
    rows = b"".join(b"\x00" + bytes(rgba[y * width * 4:(y + 1) * width * 4]) for y in range(height))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def popup_matte(m, info, path, margin=32):
    """Schnellfenster samt Spitze und Systemschatten freistellen: screencapture liefert für das Popup das Hauptfenster
    mit dem Popup darüber. Zwei Aufnahmen mit schwarzer bzw. weißer Fläche im Hauptfenster hinter dem Popup ergeben
    Deckkraft und Farbe je Pixel (a = 1 − (weiß − schwarz)), der Rand rund um das Popup bleibt durchsichtig."""
    main = m.js(WIN_INFO_JS.replace("@WHICH@", "null"))
    mwin = cg_window(main["pid"], main)
    scale = info.get("dpr") or 1
    shots = []
    try:
        for color in ("#000", "#fff"):
            m.js(BACKDROP_JS.replace("@COLOR@", color))
            full = f"{path}.{color[1:]}.png"
            screencapture(mwin["id"], full, shadow=False)  # ohne Schatten: Bild beginnt an der Fensterecke
            cut = f"{path}.{color[1:]}.ausschnitt.png"
            x = max(0, (info["x"] - margin - mwin["x"]) * scale)
            y = max(0, (info["y"] - margin - mwin["y"]) * scale)
            sips_crop(full, x, y, (info["w"] + 2 * margin) * scale, (info["h"] + 2 * margin) * scale, cut)
            os.remove(full)
            shots.append(cut)
    finally:
        m.js('d.getElementById("haloShotBackdrop")?.remove(); return 1;')
    wb, hb, black = png_read(shots[0])
    ww, hw, white = png_read(shots[1])
    if (wb, hb) != (ww, hw):
        raise RuntimeError("Aufnahmen des Schnellfensters verschieden groß")
    out = bytearray(len(black))
    for i in range(0, len(black), 4):
        diff = ((white[i] - black[i]) + (white[i + 1] - black[i + 1]) + (white[i + 2] - black[i + 2])) / 3
        a = max(0.0, min(1.0, 1 - diff / 255))
        if a > 0.004:
            for k in range(3):
                out[i + k] = max(0, min(255, round(black[i + k] / a)))
        out[i + 3] = round(a * 255)
    png_write(path, wb, hb, out)
    for p in shots:
        os.remove(p)


def _ut():
    # Fensterliste der Test-PID und Zuschnitt von Popups aus dem Rundgang (erst bei Bedarf laden)
    import ui_tour
    return ui_tour


def cg_window(pid, info, popup=False):
    """Fenster-ID (CGWindowList) der Test-PID, deren Rahmen am besten zu info passt."""
    dist = lambda c: abs(c["x"] - info["x"]) + abs(c["y"] - info["y"]) + abs(c["w"] - info["w"]) + abs(c["h"] - info["h"])
    for _ in range(12):
        wins = [c for c in _ut().windows_of(pid) if c["w"] > 4 and c["h"] > 4 and (popup or c["layer"] == 0)]
        if popup:
            wins = [c for c in wins if c["layer"] > 0 or not c["name"]]
        wins.sort(key=dist)
        if wins and dist(wins[0]) <= 80:
            return wins[0]
        time.sleep(0.3)
    raise RuntimeError(f"kein passendes Fenster der Test-PID {pid} für {info}")


def screencapture(wid, path, shadow):
    # -x ohne Ton; ohne -o mit Schatten und durchsichtigem Rand (nur dieses Fenster, kein Schreibtisch)
    subprocess.run(["screencapture", "-x", *([] if shadow else ["-o"]), "-l", str(wid), path], check=True, timeout=30)


def sips_crop(path, x, y, cw, ch, out):
    subprocess.run(["sips", "-c", str(int(ch)), str(int(cw)), "--cropOffset", str(int(y)), str(int(x)), path, "--out", out],
                   check=True, capture_output=True, timeout=30)


def save_data_url(data, path):
    with open(path, "wb") as f:
        f.write(base64.b64decode(data.split(",", 1)[1]))


def png_alpha_top(path, x):
    """Erste Zeile, in der Spalte x deckend ist (Alpha 255) – der obere Schattenrand einer Fensteraufnahme.
    Nur Standardbibliothek (zlib); ohne Alphakanal 0."""
    import struct
    import zlib
    with open(path, "rb") as f:
        raw = f.read()
    pos, idat, ihdr = 8, [], None
    while pos < len(raw):
        n, typ = struct.unpack(">I4s", raw[pos:pos + 8])
        body = raw[pos + 8:pos + 8 + n]
        if typ == b"IHDR":
            ihdr = struct.unpack(">IIBBBBB", body)
        elif typ == b"IDAT":
            idat.append(body)
        elif typ == b"IEND":
            break
        pos += 12 + n
    width, height, depth, ctype, _, _, interlace = ihdr
    if ctype != 6 or depth != 8 or interlace:
        return 0
    data, bpp, stride = zlib.decompressobj(), 4, width * 4
    buf, prev, y, src = b"", bytearray(stride), 0, b"".join(idat)
    out = data.decompress(src)
    while y < height and len(out) >= (y + 1) * (stride + 1):
        line = out[y * (stride + 1):(y + 1) * (stride + 1)]
        ft, cur = line[0], bytearray(line[1:])
        for i in range(stride):
            a = cur[i - bpp] if i >= bpp else 0
            b = prev[i]
            c = prev[i - bpp] if i >= bpp else 0
            if ft == 1:
                cur[i] = (cur[i] + a) & 255
            elif ft == 2:
                cur[i] = (cur[i] + b) & 255
            elif ft == 3:
                cur[i] = (cur[i] + ((a + b) >> 1)) & 255
            elif ft == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                cur[i] = (cur[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        if cur[x * 4 + 3] == 255:
            return y
        prev, y = cur, y + 1
    return 0


def crop_from_window(path, info, win, rect, out):
    """Rechteck (Fensterkoordinaten in pt bzw. Bildschirm-Rechteck mit screen=True) aus einer Fensteraufnahme
    MIT Schatten zuschneiden, ohne zu skalieren: links liegt der Schatten gleich breit wie rechts, oben wird er
    im Alphakanal gemessen."""
    scale = info.get("dpr") or 1
    width, _ = _ut().png_size(path)
    left = round((width - win["w"] * scale) / 2)
    top = png_alpha_top(path, width // 2)
    x, y = rect["x"] - win["x"], rect["y"] - win["y"]
    if not rect.get("screen"):
        x, y = x + info["ix"], y + info["iy"]
    sips_crop(path, left + x * scale, top + y * scale, rect["w"] * scale, rect["h"] * scale, out)


def readme_shot(m, args, name, out, cache):
    """Eine Szene stellen und aufnehmen; liefert den Pfad. cache: Fensteraufnahme von mail-inbox in diesem Lauf
    (Ausschnitte kommen aus derselben Aufnahme)."""
    file, kind, js = SCENES[name]
    path = os.path.join(out, file)
    js = js.replace("@TODAY_CLOSED@", "true" if args.today_closed else "false").replace("@WIN_W@", str(WIN_W)).replace("@WIN_H@", str(WIN_H))
    js = js.replace("@COMPOSE_W@", str(COMPOSE_W)).replace("@COMPOSE_H@", str(COMPOSE_H))
    activate(m)
    rect = m.js(SCENE_JS + "w.__shotAfter = null;\n" + js + "\nreturn null;")
    which = "w.__shotWin" if kind == "other" else "null"
    if kind == "popup":
        info = None
        for _ in range(20):
            info = m.js(POPUP_INFO_JS)
            if info and info["state"] == "open":
                break
            time.sleep(0.2)
        if not info or info["state"] != "open":
            raise RuntimeError("Popup nicht offen")
        info["dpr"] = m.js("return w.devicePixelRatio;") or 1
        popup_matte(m, info, path)
        m.js("const sp = w.__shotPopup; sp?.__mcDiscard ? sp.__mcDiscard() : sp?.hidePopup?.(); w.__shotPopup = null; await ruhig(600); return 1;")
        return path
    if args.snapshot:
        save_data_url(m.js(SNAP2_JS.replace("@WHICH@", which).replace("@RECT@", json.dumps(rect if kind == "crop" else None))), path)
    else:
        m.js(BEFORE_SHOT_JS.replace("@WHICH@", which))
        info = m.js(WIN_INFO_JS.replace("@WHICH@", which))
        win = cg_window(info["pid"], info)
        if kind == "crop":
            full = cache.get("mail-inbox")
            if not full or not os.path.exists(full):
                full = path + ".fenster.png"
                screencapture(win["id"], full, shadow=True)
            crop_from_window(full, info, win, rect, path)
            if full.endswith(".fenster.png"):
                cache["mail-inbox"] = full  # für den nächsten Ausschnitt derselben Szene
        else:
            screencapture(win["id"], path, shadow=True)
            if name == "mail-inbox":
                cache["mail-inbox"] = path
    # Aufräumen der Szene (eigene Daten nur für dieses Bild, siehe tasks, conversation, compose), dann anderes Fenster zu
    m.js("try { await w.__shotAfter?.(); } catch (e) { console.error('README-Szene aufräumen:', e); } w.__shotAfter = null; return 1;")
    if kind == "other":
        m.js("try { w.__shotWin?.close(); } catch {} w.__shotWin = null; await ruhig(600); return 1;")
    return path


def readme_run(args, xpi, names, dark):
    """Ein Thunderbird-Lauf (hell oder dunkel) für die angegebenen Szenen."""
    profile = ht.create_profile(xpi, args.port, dark, prefix="halo-readme-")
    # Profil für Bilder: keine alte Designkopie der Prüfung „Design: alte Kopie“, Akzent fest auf Systemblau
    shutil.rmtree(os.path.join(profile, "chrome"), ignore_errors=True)
    try:
        os.remove(os.path.join(profile, "prefs.js"))
    except FileNotFoundError:
        pass
    with open(os.path.join(profile, "user.js"), "a") as f:
        f.write(f'user_pref("ui.accentcolor", "{"#0A84FF" if dark else "#007AFF"}");\n'
                'user_pref("ui.accentcolortext", "#FFFFFF");\n')
    proc = ht.start_thunderbird(ht.DEFAULT_TB, profile)
    done, cache = [], {}
    try:
        if not ht.wait_port(args.port):
            sys.exit("Thunderbird hat Marionette nicht geöffnet")
        time.sleep(8)  # wie der Store-Weg: Hauptfenster muss stehen, bevor PRELUDE es greift
        m = ht.Marionette(args.port)
        m.cmd("WebDriver:SetTimeouts", {"script": 180000})
        # Start abwarten: Hauptfenster mit Mail-Tab bereit
        m.js('await bis(() => tm?.currentAbout3Pane?.document.readyState == "complete", "Mail-Tab", 60000); await ruhig(3000); return 1;')
        data = m.js(README_DATA_JS.replace("@WIN_W@", str(WIN_W)).replace("@WIN_H@", str(WIN_H)))
        print("Daten:", json.dumps(data, ensure_ascii=False), flush=True)
        bad = [k for k, v in (data or {}).get("uhr", {}).items() if v != "ok"]
        if bad:
            print("Hinweis: Uhr nicht festgenagelt in", ", ".join(bad), flush=True)
        for name in names:
            scene = "mail-inbox" if name == "mail-dark" else name
            if name == "mail-dark":
                # (erst in einen eigenen Ordner aufnehmen: sonst überschrieb die dunkle Aufnahme mail-inbox.png des hellen Laufs)
                tmp = os.path.join(args.out, ".dunkel")
                os.makedirs(tmp, exist_ok=True)
                path = os.path.join(args.out, "mail-dark.png")
                os.replace(readme_shot(m, args, scene, tmp, cache), path)
                shutil.rmtree(tmp, ignore_errors=True)
                cache.pop("mail-inbox", None)
            else:
                path = readme_shot(m, args, scene, args.out, cache)
            w_, h_ = _ut().png_size(path)
            print(f"Bild: {path} ({w_} × {h_})", flush=True)
            done.append(path)
            if name == "search-menu":
                # Vorschlagsmenü als eigenes Fenster (Ebene > 0)? Dann zusätzlich für sich aufnehmen
                pid = m.js("return Services.appinfo.processID;")
                extra = [c for c in _ut().windows_of(pid) if c["layer"] > 0 and c["w"] > 40 and c["h"] > 40]
                if extra:
                    p2 = os.path.join(args.out, "search-popup.png")
                    screencapture(extra[0]["id"], p2, shadow=True)
                    print("Hinweis: Vorschlagsmenü ist ein eigenes Fenster, zusätzlich", p2, flush=True)
    finally:
        ht.stop_thunderbird(args.port, proc)
        shutil.rmtree(profile, ignore_errors=True)
        for full in cache.values():
            if full.endswith(".fenster.png") and os.path.exists(full):
                os.remove(full)  # Zwischenaufnahme für Ausschnitte (ohne mail-inbox im Lauf)
    return done


def readme_names(args):
    """Szenen in Reihenfolge nach --only und den Optionen."""
    wanted = [x.strip() for x in args.only.split(",")] if args.only else list(README_ORDER)
    unknown = [x for x in wanted if x not in README_ORDER and x not in SCENES]
    if unknown:
        sys.exit("Unbekannte Bilder: " + ", ".join(unknown) + " (möglich: " + ", ".join(README_ORDER) + ")")
    names = []
    for x in wanted:
        if x == "calendar":
            x = f"calendar-{args.calendar}"
        if x == "search" and args.search_menu:
            x = "search-menu"
        names.append(x)
    return names


def readme_main(args):
    if sys.platform != "darwin" and not args.snapshot:
        sys.exit("README-Bilder nur unter macOS (screencapture); sonst --snapshot")
    args.out = os.path.abspath(args.out or README_OUT)
    if (args.out + os.sep).startswith(ROOT + os.sep) and not args.ins_repo:
        sys.exit(f"--out {args.out} liegt im Repo: nur mit --ins-repo (Freigabe des Maintainers)")
    names = readme_names(args)
    light = [n for n in names if n != "mail-dark"]
    os.makedirs(args.out, exist_ok=True)
    xpi = find_xpi(args)
    done = []
    if light:
        done += readme_run(args, xpi, light, dark=False)
    if "mail-dark" in names:
        done += readme_run(args, xpi, ["mail-dark"], dark=True)
    print(f"Fertig: {len(done)} Bilder in {args.out}", flush=True)


def main():
    ap = argparse.ArgumentParser(description="Bilder für README und Store (Testprofil, erfundene Daten)")
    ap.add_argument("--port", type=int, default=2852)
    ap.add_argument("--xpi", default=None)
    ap.add_argument("--out", default=None, help=f"Zielordner (README: {README_OUT}, Store: /tmp/halo-store-bilder)")
    ap.add_argument("--store", action="store_true", help="bisherige Store-Bilder (store-*.png, 1280 × 759)")
    ap.add_argument("--dark", action="store_true", help="nur mit --store: dunkel (README: mail-dark kommt von selbst)")
    ap.add_argument("--only", default=None, help="README: nur diese Bilder, mit Komma getrennt (" + ", ".join(README_ORDER) + ")")
    ap.add_argument("--calendar", choices=["week", "month"], default="week", help="README: calendar-week.png oder calendar-month.png")
    ap.add_argument("--search-menu", action="store_true", help="README: search.png mit offenem Vorschlagsmenü statt Trefferliste")
    ap.add_argument("--today-closed", action="store_true", help="README: Today Pane für addressbook-contacts zu")
    ap.add_argument("--compose", action="store_true", help="README: ohne Wirkung (compose gehört seit 21.12.2026 zu den Standardbildern)")
    ap.add_argument("--snapshot", action="store_true", help="README: drawSnapshot in 2x statt screencapture (ohne Schatten, Ampel und Rahmen; nicht Standard)")
    ap.add_argument("--ins-repo", action="store_true", help="README: --out im Repo erlauben (nur nach Freigabe des Maintainers)")
    args = ap.parse_args()
    if args.store:
        store_main(args)
    else:
        if args.dark:
            sys.exit("--dark gilt nur mit --store; mail-dark entsteht im README-Weg von selbst")
        readme_main(args)


if __name__ == "__main__":
    main()
