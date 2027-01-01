// Termin-Fenster (appleEventLayout) und Einladungsfenster (haloInvitationDialog): was beim Speichern in der Notiz
// landet, welche Antwort an wen geht und wessen Stand die Zeilen zeigen.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const welt = (opt = {}) => {
  const h = lade(opt);
  h.im = code => vm.runInContext(code, h.context);
  return h;
};

// ---- Termin-Fenster ----

// Notizfeld: eigenes Editor-Dokument im Feld #item-description
const notizfeld = html => {
  const ew = fenster();
  ew.document.body.append(...(html ? [html] : []));
  return ew;
};
function terminFenster(h, { notiz = "", attendees = [], showAs = true } = {}) {
  const ew = notizfeld(notiz);
  const pw = fenster();
  const gesetzt = [];
  if (showAs) {
    pw.document.body.append(el(pw.document, "menuitem#options-freebusy-busy-menuitem", { label: "Busy" }),
      el(pw.document, "menuitem#options-freebusy-free-menuitem", { label: "Free" }),
      el(pw.document, "label#status-freebusy-busy-label"));
    pw.editShowTimeAs = ziel => gesetzt.push(ziel.getAttribute("value"));
  }
  const geoeffnet = [];
  const win = fenster({ parent: pw, calendarItem: { isEvent: () => true }, attendees,
    editAttendees: () => geoeffnet.push("attendees"), getCurrentCalendar: () => null });
  win.window = win;
  const d = win.document;
  const zeile = (id, ...k) => el(d, `tr#${id}`, {}, el(d, "th", {}, el(d, "label", { value: "x:" })), el(d, "td", {}, ...k));
  const body = el(d, "tbody", {}, zeile("event-grid-title-row", el(d, "input#item-title")),
    zeile("event-grid-allday-row", el(d, "checkbox#event-all-day")), zeile("event-grid-startdate-row"), zeile("event-grid-enddate-row"),
    zeile("event-grid-recurrence-row"), zeile("event-grid-alarm-row"), zeile("event-grid-location-row", el(d, "input#item-location")),
    el(d, "tr", {}, el(d, "td", {}, el(d, "menulist#item-calendar"))));
  const grid = el(d, "table#event-grid", {}, body);
  grid.tBodies = [body];
  const desc = el(d, "editor#item-description");
  desc.contentDocument = ew.document;
  desc.contentWindow = ew;
  d.body.append(grid, desc);
  h.appleEventLayout(win);
  return { win, d, ew, gesetzt, geoeffnet, pw };
}

// Wie Thunderbird beim Speichern (calendar-item-iframe.js, saveDialog): der Editor gibt das Element <body> samt allen
// Attributen aus (nsHTMLContentSerializer lässt nur _moz… und -moz… weg), Thunderbird entfernt nur ein nacktes <body>
const gespeicherteNotiz = ew => {
  const b = ew.document.body;
  const attrs = [...b.attrs].filter(([k]) => !/^[_-]moz/.test(k)).map(([k, v]) => ` ${k}="${v}"`).join("");
  return `<body${attrs}>${b.textContent}</body>`.replace(/^<body>(.+)<\/body>$/s, "$1");
};

test("Termin-Fenster: die gespeicherte Notiz enthält nur den eigenen Text, nichts vom Platzhalter", () => {
  const { ew } = terminFenster(welt(), { notiz: "Unterlagen mitbringen" });
  assert.equal(gespeicherteNotiz(ew), "Unterlagen mitbringen");
});

test("Termin-Fenster: auch eine erst im Fenster getippte Notiz wird ohne den Platzhalter gespeichert", () => {
  const { ew } = terminFenster(welt());
  ew.document.body.append("Neu getippt");
  ew.document.body.feuere("input");
  assert.equal(gespeicherteNotiz(ew), "Neu getippt");
});

test("Termin-Fenster: Platzhalter nur in der leeren Notiz, auch nach dem Leeren wieder; ein Bild zählt als Inhalt", () => {
  const { ew } = terminFenster(welt());
  const root = ew.document.documentElement, b = ew.document.body;
  assert.equal(root.style.getPropertyValue("--mc-placeholder"), '"Add Notes or URL"');
  assert.equal(root.classList.contains("mc-empty"), true);
  b.replaceChildren("Text");
  b.feuere("input");
  assert.equal(root.classList.contains("mc-empty"), false);
  b.replaceChildren(el(ew.document, "img"));
  b.feuere("input");
  assert.equal(root.classList.contains("mc-empty"), false);
  b.replaceChildren();
  b.feuere("input");
  assert.equal(root.classList.contains("mc-empty"), true);
});

test("Termin-Fenster: „Add Invitees“ nennt die Eingeladenen ohne den Organisator und öffnet Thunderbirds Fenster", () => {
  const h = welt();
  const a = (id, commonName, isOrganizer = false) => ({ id, commonName, isOrganizer, toString: () => id });
  const { d, geoeffnet, win } = terminFenster(h, { attendees: [a("mailto:ich@example.org", "Ich", true), a("mailto:anna@example.org", "Anna"), a("MAILTO:b@example.org", "")] });
  const knopf = d.querySelector(".mc-invitees");
  assert.equal(knopf.textContent, "Anna, b@example.org");
  knopf.feuere("click");
  assert.deepEqual(geoeffnet, ["attendees"]);
  // alle wieder entfernt: erneut die Einladung zum Hinzufügen
  win.attendees = [];
  win.beobachter.forEach(b => b.fn([]));
  assert.equal(knopf.textContent, "Add Invitees");
});

test("Termin-Fenster: „Show As“ zeigt Thunderbirds Stand und setzt ihn über dessen Befehl", () => {
  const { d, gesetzt, pw } = terminFenster(welt());
  const ml = d.getElementById("mc-showas");
  assert.equal(ml.value, "OPAQUE");
  ml.value = "TRANSPARENT";
  ml.feuere("command");
  assert.deepEqual(gesetzt, ["TRANSPARENT"]);
  pw.document.getElementById("status-freebusy-busy-label").hidden = true;
  assert.equal(terminFenster(welt(), { showAs: false }).d.getElementById("mc-showas"), null);
});

// ---- Einladungsfenster ----

const person = (mail, commonName, participationStatus = "NEEDS-ACTION") => ({ id: `mailto:${mail}`, commonName, participationStatus });

function einladung({ ich = "ich@example.org", konten = [ich], stand = "NEEDS-ACTION", weitere = [], organisator = person("chefin@example.org", "Chefin"),
  isInvitation = true, readOnly = false, event = true, os } = {}) {
  const h = welt(os ? { os } : {});
  h.im("MailServices").accounts.allIdentities = konten.map(email => ({ email }));
  const teilnehmer = [person(ich, "Ich", stand), ...weitere];
  const rufe = [];
  const win = fenster({
    isInvitation, readOnly, attendee: teilnehmer[0], screen: { availWidth: 1600, availHeight: 1000 }, outerWidth: 480, innerWidth: 480, outerHeight: 400, innerHeight: 400,
    resizeTo() {}, reply: (...a) => rufe.push(["reply", ...a]), saveAndClose: (...a) => rufe.push(["saveAndClose", ...a]),
    calendarItem: { title: "Budget", calendar: { name: "Arbeit", getProperty: () => null }, organizer: organisator, getAttendees: () => teilnehmer, isEvent: () => event },
  });
  const d = win.document;
  d.l10n = { setAttributes: (n, id) => n.setAttribute("data-l10n-id", id) };
  d.createRange = () => ({ selectNodeContents() {}, getBoundingClientRect: () => ({ bottom: 20 }) });
  const etikett = p => el(d, "li.attendee-list-item", {}, el(d, "div.attendee-label", { attendeeid: p.id },
    el(d, "div.itip-icon", { partstat: p.participationStatus || "NEEDS-ACTION" }), el(d, "div.attendee-name", {}, p.commonName || p.id)));
  const liste = el(d, "ul.attendee-list", {}, ...teilnehmer.map(etikett));
  const tabelle = el(d, "table.calendar-summary-table", {}, el(d, "tr", {}, el(d, "th.item-start-row-label", {}, "Start:"), el(d, "td")),
    el(d, "tr", {}, el(d, "th", {}, "Organizer:"), el(d, "td.item-organizer-cell", {},
      ...(organisator ? [el(d, "div.attendee-label", { attendeeid: organisator.id }, el(d, "div.itip-icon"), el(d, "div.attendee-name", {}, organisator.commonName))] : []))));
  const box = el(d, "div.item-summary-box", {}, tabelle, el(d, "div.item-attendees-description", {}, el(d, "div.item-attendees-list-container", {}, liste)));
  const knopf = (id, label) => el(d, `toolbarbutton#${id}`, { label, tooltiptext: `Tip ${label}` });
  d.body.append(el(d, "dialog", {}, knopf("acceptButton", "Accept"), knopf("tentativeButton", "Tentative"), knopf("declineButton", "Decline"),
    knopf("saveandcloseButton", "Save and Close"), el(d, "menuitem#acceptButton_Send", { label: "Send a response now" }),
    el(d, "menuitem#acceptButton_DontSend", { label: "Do not send a response" }), el(d, "div#calendar-item-summary", {}, box)));
  const p = Object.create(h.CardEnhancer.prototype);
  p.tidyReminderCell = () => {};
  p.haloInvitationDialog(win);
  const zeile = mail => d.querySelectorAll(".attendee-label").find(l => l.getAttribute("attendeeid") == `mailto:${mail}`);
  const stat = mail => {
    const st = zeile(mail).querySelector(".mc-inv-st");
    return st.hidden ? null : st.dataset.st;
  };
  return { win, d, rufe, zeile, stat, teilnehmer, liste, etikett, nochmal: () => p.haloInvitationDialog(win) };
}

test("Einladung: Accept, Tentative und Decline senden genau diese Antwort, jede über Thunderbirds reply()", () => {
  const { d, rufe } = einladung();
  for (const id of ["mc-inv-accept", "mc-inv-tentative", "mc-inv-decline"]) {
    d.getElementById(id).feuere("click");
  }
  assert.deepEqual(rufe, [["reply", "AUTO", "ACCEPTED"], ["reply", "AUTO", "TENTATIVE"], ["reply", "AUTO", "DECLINED"]]);
});

test("Einladung: schon gegebene Antwort wird nicht noch einmal gesendet, eine andere schon", () => {
  const { d, rufe } = einladung({ stand: "ACCEPTED" });
  const ja = d.getElementById("mc-inv-accept");
  assert.equal(ja.textContent, "Accepted");
  assert.equal(ja.classList.contains("primary"), false);
  ja.feuere("click");
  assert.deepEqual(rufe, []);
  d.getElementById("mc-inv-decline").feuere("click");
  assert.deepEqual(rufe, [["reply", "AUTO", "DECLINED"]]);
});

test("Einladung: Menü „…“ – je Antwort einmal mit und einmal ohne Nachricht, „Save and Close“ sendet nichts", () => {
  const { d, rufe } = einladung();
  const menue = d.getElementById("mc-inv-menu");
  const beschriftet = menue.querySelectorAll("menu").map(m => [m.getAttribute("label"), ...m.querySelectorAll("menuitem").map(i => i.getAttribute("label"))]);
  const beide = ["Send a response now", "Do not send a response"];
  assert.deepEqual(beschriftet, [["Accept", ...beide], ["Tentative", ...beide], ["Decline", ...beide]]);
  for (const mi of menue.querySelectorAll("menuitem")) {
    mi.feuere("command");
  }
  assert.deepEqual(rufe, [["reply", "AUTO", "ACCEPTED"], ["reply", "NONE", "ACCEPTED"], ["reply", "AUTO", "TENTATIVE"], ["reply", "NONE", "TENTATIVE"],
    ["reply", "AUTO", "DECLINED"], ["reply", "NONE", "DECLINED"], ["saveAndClose", "NONE"]]);
});

test("Einladung: keine eigenen Knöpfe, wo man nicht antworten kann (keine Einladung, nur lesbar, Aufgabe); zweiter Aufruf ändert nichts", () => {
  for (const wie of [{ isInvitation: false }, { readOnly: true }, { event: false }]) {
    assert.equal(einladung(wie).d.getElementById("mc-inv-buttons"), null);
  }
  const { win, d, nochmal } = einladung();
  nochmal();
  assert.equal(d.querySelectorAll(".mc-inv-buttons").length, 1);
  assert.equal(win.document.documentElement.hasAttribute("mc-invite"), true);
});

test("Einladung: der Organisator steht zuerst und ohne Stand, die Übrigen mit ihrem; nachgeladene Zeilen ebenso", () => {
  const e = einladung({ weitere: [person("anna@example.org", "Anna", "DECLINED")] });
  const erste = e.d.querySelectorAll("#mc-inv-people .attendee-label")[0];
  assert.equal(erste.getAttribute("attendeeid"), "mailto:chefin@example.org");
  assert.equal(erste.querySelector(".mc-inv-mail").textContent, "Organizer");
  assert.equal(e.stat("chefin@example.org"), null);
  assert.equal(e.stat("anna@example.org"), "DECLINED");
  const neu = person("neu@example.org", "Neu", "TENTATIVE");
  e.teilnehmer.push(neu);
  e.liste.append(e.etikett(neu));
  e.win.beobachter.forEach(b => b.fn([]));
  assert.equal(e.stat("neu@example.org"), "TENTATIVE");
});

test("Einladung: „You“ an der eigenen Zeile, deren Stand aus der Einladung kommt", () => {
  const e = einladung({ stand: "TENTATIVE", weitere: [person("anna@example.org", "Anna", "ACCEPTED")] });
  assert.equal(e.zeile("ich@example.org").querySelector(".mc-inv-mail").textContent, "You");
  assert.equal(e.stat("ich@example.org"), "TENTATIVE");
  assert.equal(e.zeile("anna@example.org").querySelector(".mc-inv-mail").textContent, "anna@example.org");
});

test("Einladung an zwei eigene Adressen: jede Zeile zeigt ihren eigenen Stand, nicht den der antwortenden", () => {
  const e = einladung({ konten: ["ich@example.org", "privat@example.org"], stand: "ACCEPTED", weitere: [person("privat@example.org", "Ich privat", "DECLINED")] });
  assert.equal(e.stat("ich@example.org"), "ACCEPTED");
  assert.equal(e.stat("privat@example.org"), "DECLINED");
});
