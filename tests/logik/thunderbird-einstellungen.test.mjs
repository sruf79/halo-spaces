// Thunderbird-Einstellungen, die halo.spaces anfasst: Karten in den Einstellungen (addPrefTools, api/einstellseiten.js)
// und die Zahl der Wochen im Monat (hookMonthIsMultiweek, api/kalender.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

function karten(prefs = {}) {
  const h = lade({ prefs });
  const rufe = [];
  const haupt = fenster(), hdoc = haupt.document;
  const eintrag = (id, attrs = {}) => {
    const e = el(hdoc, `menuitem#${id}`, { label: id, ...attrs });
    e.doCommand = () => rufe.push(id);
    hdoc.body.append(e);
    return e;
  };
  for (const id of ["menu_fullZoomToggle", "viewAttachmentsInlineMenuitem", "menu_uiDensity", "uiDensityCompact", "uiDensityNormal",
    "uiDensityTouch", "calWorkdaysOnlyMenuitem", "calTasksInViewMenuitem"]) eintrag(id);
  haupt.toggleWorkdaysOnly = () => {
    rufe.push("toggleWorkdaysOnly");
    hdoc.getElementById("calWorkdaysOnlyMenuitem").toggleAttribute("checked");
    throw new Error("Ansicht nie gezeigt");
  };
  h.context.Services.wm.getMostRecentWindow = () => haupt;
  const cw = fenster(), doc = cw.document;
  doc.body.append(el(doc, "div#paneDeck", {}, el(doc, "div", { "data-category": "paneGeneral" }), el(doc, "div", { "data-category": "paneCalendar" })));
  const restorers = [];
  vm.runInContext("addPrefTools", h.context)(doc, restorers);
  const feld = (karte, text) => doc.getElementById(karte).querySelectorAll("label").find(l => l.textContent.includes(text)).querySelector("input");
  return { ...h, cw, doc, hdoc, rufe, restorers, feld, vorher: JSON.stringify([...h.prefs]),
    setze(box, an) { box.checked = an; box.feuere("change"); cw.weiter(50); } };
}

test("Einstellungskarten: das bloße Anzeigen und der Abbau ändern keine Thunderbird-Einstellung", () => {
  const s = karten({ "browser.zoom.full": false, "mail.uidensity": 2 });
  s.doc.getElementById("mcPrefFiles").feuere("focusin");
  s.restorers.forEach(f => f());
  assert.equal(s.doc.getElementById("mcPrefFiles"), null);
  assert.deepEqual([JSON.stringify([...s.prefs]), s.rufe], [s.vorher, []]);
});

test("Einstellungskarten: „nur Text vergrößern“ steht umgekehrt zur Einstellung, Anhänge gleich; geschrieben wird nur die eigene", () => {
  const s = karten();
  const zoom = s.feld("mcPrefFiles", "menu_fullZoomToggle"), anhang = s.feld("mcPrefFiles", "viewAttachmentsInlineMenuitem");
  assert.deepEqual([zoom.checked, anhang.checked], [false, true], "Thunderbirds Vorgaben");
  s.setze(zoom, true);
  assert.deepEqual([...s.prefs], [["browser.zoom.full", false]]);
  s.setze(anhang, false);
  s.setze(zoom, false);
  assert.deepEqual([...s.prefs], [["browser.zoom.full", true], ["mail.inline_attachments", false]]);
  assert.deepEqual([zoom.checked, anhang.checked, s.rufe], [false, false, []]);
});

test("Einstellungskarten: die Dichte zeigt den gespeicherten Wert und schreibt genau den gewählten", () => {
  const ids = ["uiDensityCompact", "uiDensityNormal", "uiDensityTouch"];
  ids.forEach((id, wert) => {
    const s = karten({ "mail.uidensity": wert });
    const wahl = s.doc.getElementById("mcPrefFiles").querySelector("select");
    assert.equal(wahl.value, id);
    wahl.value = ids[(wert + 1) % 3];
    wahl.feuere("change");
    assert.deepEqual([...s.prefs], [["mail.uidensity", (wert + 1) % 3]]);
  });
});

test("Einstellungskarten: Arbeitstage schalten genau einmal um, auch wenn die Kalenderansicht dabei wirft; das Häkchen folgt", () => {
  const s = karten();
  const box = s.feld("mcPrefCalendarView", "calWorkdaysOnlyMenuitem");
  s.setze(box, true);
  assert.deepEqual([s.rufe, box.checked], [["toggleWorkdaysOnly"], true]);
  // schaltet Thunderbird nicht um, springt das Häkchen zurück
  const aufgaben = s.feld("mcPrefCalendarView", "calTasksInViewMenuitem");
  s.setze(aufgaben, true);
  assert.deepEqual([s.rufe.at(-1), aufgaben.checked], ["calTasksInViewMenuitem", false]);
});

// Kalender mit Vorgabe (4 Wochen) und eigenem Wert; je Aufruf von fenster2() ein Hauptfenster
function wochen(eigen) {
  const P = "calendar.weeks.inview";
  const h = lade({ prefs: eigen ? { [P]: eigen } : {} });
  const std = new Map([[P, 4]]);
  const prefs = h.context.Services.prefs;
  prefs.getDefaultBranch = () => ({ getIntPref: k => std.get(k), setIntPref: (k, v) => std.set(k, v) });
  prefs.getIntPref = (k, d) => h.prefs.get(k) ?? std.get(k) ?? d;
  const auf = () => {
    const win = fenster(), doc = win.document, restorers = [], ansicht = [];
    const mv = el(doc, "div#multiweek-view");
    mv.mWeeksInView = eigen ?? 4;
    doc.body.append(el(doc, "button#calTabMultiweek"), el(doc, "button#calTabMonth", { value: "month" }), mv);
    win.switchCalendarView = typ => ansicht.push(typ);
    vm.runInContext("hookMonthIsMultiweek", h.context)(win, restorers);
    return { win, mv, ansicht, ab: () => restorers.forEach(f => f()) };
  };
  return { auf, std: () => std.get(P), eigen: () => h.prefs.get(P) };
}

test("Wochen im Monat: sechs nur als Vorgabe, nach dem Abschalten wieder Thunderbirds vier – auch mit zwei Fenstern und beim zweiten Mal", () => {
  const w = wochen();
  for (let mal = 0; mal < 2; mal++) {
    const a = w.auf(), b = w.auf();
    assert.deepEqual([w.std(), a.mv.mWeeksInView, b.mv.mWeeksInView, w.eigen()], [6, 6, 6, undefined]);
    a.win.switchCalendarView("month");
    a.ab();
    b.ab();
    a.win.switchCalendarView("month");
    assert.deepEqual([w.std(), a.mv.mWeeksInView, b.mv.mWeeksInView, w.eigen()], [4, 4, 4, undefined]);
    assert.deepEqual(a.ansicht, ["multiweek", "month"]);
  }
});

test("Wochen im Monat: eine eigene Zahl gilt weiter und bleibt beim Ein- und Abschalten gespeichert", () => {
  const w = wochen(3);
  const a = w.auf();
  assert.deepEqual([a.mv.mWeeksInView, w.eigen()], [3, 3]);
  a.ab();
  assert.deepEqual([a.mv.mWeeksInView, w.eigen(), w.std()], [3, 3, 4]);
});
