// Haken der Sammel-Änderungen mit DOM-Attrappen: Kalender-Warndreieck (watchMainWindow), Teile des Schnellfensters
// (openQuickCreate), Aufgaben-Status-Menü und Zoom. Was als Funktion darin steckt, wird aus der Quelle
// herausgeschnitten und mit eigenen Attrappen ausgeführt
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";
import { el } from "./dom-attrappe.mjs";

// Quelltext von der Zeile mit von bis ausschließlich der ersten Zeile danach mit bis
function ausschnitt(datei, von, bis) {
  const L = readFileSync(new URL(`../../extension/api/${datei}`, import.meta.url), "utf8").split("\n");
  const a = L.findIndex(l => l.includes(von));
  const b = L.findIndex((l, i) => i > a && (bis instanceof RegExp ? bis.test(l) : l.includes(bis)));
  assert.ok(a >= 0 && b > a, `Ausschnitt ${von} … ${bis} fehlt`);
  return L.slice(a, b).join("\n");
}
// Stück ausführen; freie Namen kommen aus umgebung (sonst aus der geladenen Erweiterung), zurueck = Ergebnis
const fuehre = (context, code, umgebung, zurueck = "undefined") =>
  vm.runInContext(`(function (umgebung) { with (umgebung) { ${code}\n; return ${zurueck}; } })`, context).call(null, umgebung);

const beobachter = alle => class {
  constructor(fn) { this.fn = fn; alle.push(this); }
  observe(ziel, o) { this.ziel = ziel; this.o = o; }
  disconnect() { this.aus = true; }
};
const element = (tag = "div", props = {}) => {
  const e = el(tag, { className: "", dataset: {}, isConnected: true, ...props });
  e.prepend = (...k) => [...k].reverse().forEach(x => { x.remove(); x.parentNode = e; e.children.unshift(x); });
  e.replaceChildren = (...k) => { e.children.length = 0; e.append(...k); };
  e.contains = x => x === e || e.children.some(k => k.contains?.(x));
  e.focus = () => (e.fokus = (e.fokus || 0) + 1);
  e.click = () => e.fire("click");
  return e;
};

function kalenderDreieck() {
  const { context } = lade();
  context.Ci = { calIErrors: { READ_FAILED: 0x80550001, MODIFICATION_FAILED: 0x80550002 } };
  const kalender = { c1: { id: "c1", status: 0x80550001, gesperrt: false, neu: 0, getProperty(n) { return n == "currentStatus" ? this.status : this.gesperrt; }, refresh() { this.neu++; } } };
  const beob = [], composite = [], zeiten = [], restorers = [];
  const cal = { manager: { getCalendarById: id => kalender[id] },
    view: { getCompositeCalendar: () => ({ addObserver: o => composite.push(o), removeObserver: o => composite.splice(composite.indexOf(o), 1) }) } };
  context.ChromeUtils.importESModule = () => ({ cal });
  const img = element("img");
  const name = element("span", { textContent: "Arbeit" });
  const li = element("li", { sel: { "img.calendar-readstatus": img, ".calendar-name": name } });
  li.setAttribute("calendar-id", "c1");
  li.setAttribute("calendar-readfailed", "true");
  img.closest = s => (s == "li" || (s.startsWith("li[mc-problem]") && li.hasAttribute("mc-problem")) ? (s == "li" ? li : img) : null);
  const list = element("ul", { sel: { ":scope > li[calendar-id]": [li], 'li[mc-problem]': [li], ':scope > li[calendar-id="c1"]': li } });
  list.contains = () => true;
  const menu = element("menupopup", { contextCalendar: kalender.c1 });
  const ids = { "calendar-list": list, "list-calendars-context-menu": menu };
  let panel = null;
  const gebaut = tag => {
    const e = element(tag, { state: "closed", offen: [], hidePopup() { this.state = "closed"; this.zu = (this.zu || 0) + 1; }, openPopup(...a) { this.state = "open"; this.offen.push(a); } });
    e.querySelector = s => {
      const k = s.slice(1);
      const such = x => (x.className.split(" ").includes(k) ? x : x.children.map(such).find(Boolean));
      return e.children.map(such).find(Boolean) ?? null;
    };
    const fire = e.fire;
    e.fire = (t, ev) => fire(t, ev);
    return e;
  };
  const popupset = element("popupset");
  const d = {
    getElementById: id => (id == "mcCalWarnPanel" ? popupset.children.find(c => c.id == id) ?? null : ids[id] ?? null),
    createElement: gebaut, createXULElement: gebaut, querySelector: () => popupset, documentElement: element("html"), activeElement: null,
  };
  const w = { document: d, MutationObserver: beobachter(beob), setTimeout: fn => zeiten.push(fn), CSS: { escape: x => x } };
  const code = ausschnitt("implementation.js", "const hookCalendarProblem = () => {", "const hookTaskHint = () => {");
  const haken = () => fuehre(context, code, { w, self: null, __r: restorers }, "hookCalendarProblem");
  const starten = () => vm.runInContext(`(function (w) { ${code}\n hookCalendarProblem(); })`, context).call({ restorers }, w);
  starten();
  return { img, li, list, menu, kalender, popupset, d, beob, composite, restorers, starten, lauf: () => zeiten.splice(0).forEach(f => f()),
    panel: () => popupset.children[0] };
}

test("Kalender-Dreieck: Text am Symbol, solange Thunderbird die Zeile als fehlerhaft führt", () => {
  const k = kalenderDreieck();
  assert.equal(k.li.hasAttribute("mc-problem"), true);
  assert.ok(k.img.title.includes("Arbeit"), k.img.title);
  assert.equal(k.img.getAttribute("aria-label"), k.img.title);
  assert.ok(k.beob[0].ziel === k.list);
  assert.equal(k.beob[0].o.attributes, true);
  assert.equal(k.beob[0].o.subtree, true);
  k.li.removeAttribute("calendar-readfailed");
  k.beob[0].fn();
  k.lauf();
  assert.equal(k.li.hasAttribute("mc-problem"), false);
  assert.equal(k.img.getAttribute("aria-label"), null);
  k.li.setAttribute("calendar-readfailed", "true");
  k.composite[0].onPropertyChanged(null, "name");
  k.lauf();
  assert.equal(k.li.hasAttribute("mc-problem"), false);
  k.composite[0].onPropertyChanged(null, "currentStatus");
  k.lauf();
  assert.equal(k.li.hasAttribute("mc-problem"), true);
  k.starten();
  assert.equal(k.restorers.length, 1);
});

test("Kalender-Dreieck: Klick öffnet nur das Popover, „Aktualisieren“ lädt neu, Esc schließt", () => {
  const k = kalenderDreieck();
  const down = k.list.fire("mousedown", { target: k.img, button: 0 });
  assert.deepEqual([down.prevented, down.stopped, !!k.panel()], [true, true, false]);
  k.list.fire("click", { target: k.img, button: 2 });
  assert.ok(k.panel() === undefined);
  k.list.fire("click", { target: k.img, button: 0 });
  const panel = k.panel();
  assert.equal(panel.state, "open");
  assert.equal(panel.offen[0][1], "after_end");
  assert.equal(panel.getAttribute("role"), "dialog");
  assert.equal(panel.getAttribute("aria-labelledby"), "mcCalWarnLine");
  const box = panel.querySelector(".mc-warn-box");
  assert.ok(box.children[0].textContent.includes("Arbeit"));
  assert.equal(box.children[1].hidden, true);
  const knoepfe = box.children[2].children;
  assert.ok(knoepfe.length >= 1 && knoepfe.every(b => b.type == "button" && b.textContent));
  box.fire("click", { target: { closest: () => knoepfe[0] } });
  assert.equal(k.kalender.c1.neu, 1);
  assert.equal(panel.state, "closed");
  const esc = panel.fire("keydown", { key: "Escape" });
  assert.equal(esc.prevented, true);
  assert.equal(panel.zu, 2);
  panel.fire("popuphidden");
  assert.equal(k.list.fokus, undefined);
});

test("Kalender-Dreieck: „Show Problem“ im Kontextmenü nur bei Fehler; per Tastatur danach zurück zur Liste", () => {
  const k = kalenderDreieck();
  k.menu.fire("popupshowing");
  k.menu.fire("popupshowing");
  const [item, sep] = k.menu.children;
  assert.equal(k.menu.children.length, 2);
  assert.deepEqual([item.hidden, sep.hidden], [false, false]);
  item.fire("command");
  assert.equal(k.panel().state, "open");
  k.panel().fire("popuphidden");
  assert.equal(k.list.fokus, 1);
  k.li.removeAttribute("calendar-readfailed");
  k.menu.fire("popupshowing");
  assert.deepEqual([item.hidden, sep.hidden], [true, true]);
  k.beob[0].fn();
  k.lauf();
  assert.equal(k.panel().state, "closed");
});

test("Kalender-Dreieck: Abschalten nimmt Symboltexte, Menüpunkt, Popover und Hörer zurück", () => {
  const k = kalenderDreieck();
  k.menu.fire("popupshowing");
  k.list.fire("click", { target: k.img, button: 0 });
  k.restorers[0]();
  assert.equal(k.li.hasAttribute("mc-problem"), false);
  assert.equal(k.img.getAttribute("aria-label"), null);
  assert.deepEqual([k.menu.children.length, k.popupset.children.length, k.composite.length, k.list.listeners.length, k.menu.listeners.length], [0, 0, 0, 0, 0]);
  assert.equal(k.beob[0].aus, true);
  k.starten();
  assert.equal(k.restorers.length, 2);
});

const teilnehmer = (id, name) => ({ id: `mailto:${id}`, commonName: name, clone() { return { ...this }; } });

function einladung({ identitaet = true, gewuenscht = true, att = true } = {}) {
  const { context } = lade();
  const ich = teilnehmer("ich@x", "Ich"), du = teilnehmer("du@x", "Du");
  const kalender = { getProperty: n => ({ organizerId: "mailto:ich@x", organizerCN: "Ich", "imip.identity": identitaet })[n] };
  const panel = { __mcAtt: att ? { attendees: [du], organizer: ich } : null, __mcNotifyWant: gewuenscht };
  const knopf = () => element("input", { disabled: false, checked: false });
  const f = { notify: knopf(), undisclose: knopf(), noCounter: knopf(), inviteNote: element("div"),
    invitees: element("div", { classList: { toggle: (_, an) => (f.invitees.platzhalter = an) } }) };
  const root = element("div");
  const code = ausschnitt("kalenderfenster.js", "const inviteOrganizer = () => {", "panel.__mcUpdateInvite = updateInvite;");
  const umgebung = { panel, f, root, selectedCalendar: () => kalender };
  const funktionen = fuehre(context, code, umgebung, "{ updateInvite, inviteList }");
  return { context, panel, f, root, umgebung, ...funktionen };
}

test("Schnellfenster Einladungen: Namen im Feld, „Notify“ nur mit Absender, Hinweis nur ohne", () => {
  const e = einladung();
  e.updateInvite();
  assert.equal(e.f.invitees.textContent, "Du");
  assert.equal(e.f.invitees.platzhalter, false);
  assert.equal(e.root.hasAttribute("data-invitees"), true);
  assert.deepEqual([e.f.notify.disabled, e.f.notify.checked, e.f.undisclose.disabled, e.f.inviteNote.hidden], [false, true, false, true]);
  const ohne = einladung({ identitaet: false });
  ohne.updateInvite();
  assert.deepEqual([ohne.f.notify.disabled, ohne.f.notify.checked, ohne.f.undisclose.disabled, ohne.f.inviteNote.hidden], [true, false, true, false]);
  const leer = einladung({ att: false });
  leer.updateInvite();
  assert.equal(leer.f.invitees.platzhalter, true);
  assert.equal(leer.root.hasAttribute("data-invitees"), false);
  assert.equal(leer.f.inviteNote.hidden, true);
  const abgewaehlt = einladung({ gewuenscht: false });
  abgewaehlt.updateInvite();
  assert.deepEqual([abgewaehlt.f.notify.checked, abgewaehlt.f.undisclose.disabled], [false, true]);
});

test("Schnellfenster Einladungen: beim Speichern Organisator, Teilnehmer und Häkchen wie Thunderbird", () => {
  const code = ausschnitt("kalenderfenster.js", "Einladungs-Einstellungen wie Thunderbirds saveItem", /^          \}$/) + "\n}";
  for (const [f, erwartet] of [
    [{ notify: { disabled: false, checked: true }, undisclose: { disabled: false, checked: false }, noCounter: { checked: true } },
      { "X-MOZ-SEND-INVITATIONS": "TRUE", "X-MOZ-SEND-INVITATIONS-UNDISCLOSED": "FALSE", "X-MICROSOFT-DISALLOW-COUNTER": "TRUE" }],
    [{ notify: { disabled: false, checked: false }, undisclose: { disabled: false, checked: true }, noCounter: { checked: false } },
      { "X-MOZ-SEND-INVITATIONS": "FALSE", "X-MOZ-SEND-INVITATIONS-UNDISCLOSED": "TRUE" }],
    [{ notify: { disabled: true }, undisclose: { disabled: true }, noCounter: { checked: false } }, {}],
  ]) {
    const e = einladung();
    const merkmale = {}, leute = [];
    const item = { setProperty: (n, v) => (merkmale[n] = v), addAttendee: a => leute.push(a.commonName) };
    fuehre(e.context, code, { item, f, inviteList: e.inviteList });
    assert.deepEqual(merkmale, erwartet);
    assert.deepEqual(leute, ["Du"]);
    assert.equal(item.organizer.commonName, "Ich");
  }
});

test("Schnellfenster voller Tag: nur im Monat wird die Tagesliste gerollt und beim Verwerfen zurückgestellt", () => {
  const { context } = lade();
  const code = ausschnitt("kalenderfenster.js", 'const box = ghostCell.localName == "calendar-month-day-box"', /^        \}$/);
  const lauf = (zelle, unten) => {
    const box = { scrollTop: 5, isConnected: true, getBoundingClientRect: () => ({ top: 0, bottom: 100 }) };
    const li = { closest: () => box, getBoundingClientRect: () => ({ top: 90, bottom: unten }) };
    const panel = {};
    fuehre(context, code, { ghostCell: { localName: zelle }, li, panel });
    return { box, panel };
  };
  const a = lauf("calendar-month-day-box", 120);
  assert.equal(a.box.scrollTop, 25);
  a.panel.__mcUnscroll();
  assert.equal(a.box.scrollTop, 5);
  assert.equal(a.panel.__mcUnscroll, null);
  assert.equal(lauf("calendar-month-day-box", 100).panel.__mcUnscroll, undefined);
  assert.equal(lauf("calendar-event-column", 120).box.scrollTop, 5);
});

test("Schnellfenster Aufklappen: rückt um das Fehlende nach oben, die Spitze bleibt auf dem Termin", () => {
  const { context } = lade();
  const code = ausschnitt("kalenderfenster.js", "panel.__mcReflow = () => {", /^      \};$/) + "\n};";
  const bewegt = [], spitzen = [];
  const ghost = {};
  const root = element("div", { getBoundingClientRect: () => ({ height: 300 }) });
  const panel = { __mcGhost: ghost, state: "open", moveTo: (x, y) => bewegt.push([x, y]) };
  const at = { x: 10, y: 500 };
  const umgebung = { panel, ghost, root, at, rimOf: () => 4, spanY: () => [0, 700], tipFor: (z, y, h) => y + h,
    ghostRect: () => null, clickCell: {}, tipAt: a => spitzen.push(a.tip) };
  fuehre(context, code, umgebung);
  root.setAttribute("data-expanded", "");
  panel.__mcReflow();
  assert.deepEqual(bewegt, [[10, 392]]);
  assert.equal(panel.__mcHeightOpen, 308);
  assert.deepEqual(spitzen, [700]);
  panel.state = "closed";
  panel.__mcReflow();
  panel.state = "open";
  panel.__mcReopen = true;
  panel.__mcReflow();
  assert.equal(spitzen.length, 1);
});

test("Today Pane: die Länge des Datums-Haftens wird je Tag gesetzt und nur bei Änderung", () => {
  const { context } = lade();
  const code = ausschnitt("kalenderfenster.js", "const dayRests = () => {", "const pinRo = w.ResizeObserver");
  const zeile = (kopf, unten) => {
    const props = new Map();
    let n = 0;
    return { querySelector: () => (kopf ? {} : null), getBoundingClientRect: () => ({ bottom: unten + (parseFloat(props.get("--mc-day-rest")) || 0) }),
      style: { getPropertyValue: k => props.get(k) ?? "", setProperty: (k, v) => (n++, props.set(k, v)), removeProperty: k => props.delete(k) },
      wert: () => props.get("--mc-day-rest"), geschrieben: () => n };
  };
  const zeilen = [zeile(true, 20), zeile(false, 60), zeile(true, 80)];
  const agenda = { clientHeight: 100, querySelectorAll: () => zeilen };
  const dayRests = fuehre(context, code, { agenda }, "dayRests");
  dayRests();
  dayRests();
  assert.equal(zeilen[0].geschrieben(), 1);
  assert.equal(zeilen[0].wert(), "40px");
  assert.equal(zeilen[2].wert(), undefined);
  zeilen[1].querySelector = () => ({});
  dayRests();
  assert.equal(zeilen[0].wert(), undefined);
  agenda.clientHeight = 0;
  zeilen[1].querySelector = () => null;
  dayRests();
  assert.equal(zeilen[0].wert(), undefined);
});

function statusMenue({ tab = false, stufen = [0, 0] } = {}) {
  const { context } = lade();
  const cal = { acl: { isCalendarWritable: c => !c.nurLesen, userCanModifyItem: () => true } };
  context.ChromeUtils.importESModule = () => ({ cal });
  const gespeichert = [], stapel = [];
  context.saveTaskChange = async (win, task, fn, commit) => {
    const r = fn({ ...task, clone: () => ({ ...task }) });
    if (r) {
      await commit("modify", r.item, r.calendar, r.old, null);
      gespeichert.push(r.item);
    }
    if (task.kaputt) {
      throw new Error("x");
    }
  };
  context.isTaskCancelled = t => t.stufe == 3;
  context.taskStage = t => t.stufe;
  context.setTaskStage = (i, k) => (i.stufe = k);
  context.setTaskCancelled = i => (i.stufe = 3);
  const aufgaben = stufen.map((stufe, i) => ({ id: i, stufe, calendar: {} }));
  const thunderbird = [element("menuitem"), element("menuitem")];
  const popup = element("menupopup");
  popup.querySelectorAll = s => (s.includes("mc-stage") ? popup.children.filter(c => c.className.includes("mc-stage")) : thunderbird);
  const menu = element("menu", { localName: "menu" });
  menu.setAttribute("data-l10n-id", "progress");
  menu.setAttribute("accesskey", "P");
  popup.parentElement = menu;
  const doc = { documentElement: element("html"), querySelectorAll: () => [popup], createXULElement: t => element(t) };
  const win = { document: doc, getSelectedTasks: () => aufgaben, gTabmail: { currentTabInfo: { mode: { type: tab ? "calendarTask" : "tasks" } } },
    doTransaction: async () => {}, startBatchTransaction: () => stapel.push("an"), endBatchTransaction: () => stapel.push("aus") };
  const restorers = [];
  const hook = vm.runInContext("hookTaskStageMenus", context);
  hook(win, restorers);
  return { popup, menu, aufgaben, thunderbird, restorers, gespeichert, stapel, noch: () => hook(win, restorers),
    zeigen: () => popup.fire("popupshowing", { target: popup, currentTarget: popup }), punkte: () => popup.children };
}
const ruhe = () => new Promise(r => setImmediate(r));

test("Status-Menü der Aufgaben: vier Zustände statt Prozent, Häkchen nur bei gleichem Zustand", () => {
  const m = statusMenue({ stufen: [1, 1] });
  assert.equal(m.menu.getAttribute("data-l10n-id"), null);
  assert.equal(m.menu.getAttribute("accesskey"), null);
  assert.equal(m.menu.getAttribute("label"), "Status");
  m.zeigen();
  m.zeigen();
  assert.equal(m.punkte().length, 4);
  assert.deepEqual(m.punkte().map(p => p.hasAttribute("checked")), [false, true, false, false]);
  assert.deepEqual(m.punkte().map(p => p.hidden), [false, false, false, false]);
  assert.deepEqual(m.thunderbird.map(p => p.hidden), [true, true]);
  m.aufgaben[1].stufe = 2;
  m.zeigen();
  assert.deepEqual(m.punkte().map(p => p.hasAttribute("checked")), [false, false, false, false]);
  m.popup.fire("popupshowing", { target: {}, currentTarget: m.popup });
  m.noch();
  assert.equal(m.restorers.length, 1);
  const t = statusMenue({ tab: true });
  t.zeigen();
  assert.deepEqual(t.punkte().map(p => p.hidden), [true, true, true, true]);
  assert.deepEqual(t.thunderbird.map(p => p.hidden), [false, false]);
});

test("Status-Menü der Aufgaben: alle gewählten in einem Schritt, schon passende und nur lesbare nicht", async () => {
  const m = statusMenue({ stufen: [0, 2, 0] });
  m.aufgaben[2].calendar.nurLesen = true;
  m.zeigen();
  m.punkte()[2].fire("command");
  await ruhe();
  assert.deepEqual(m.gespeichert.map(i => [i.id, i.stufe]), [[0, 2]]);
  assert.deepEqual(m.stapel, ["an", "aus"]);
  m.punkte()[3].fire("command");
  await ruhe();
  assert.deepEqual(m.gespeichert.slice(1).map(i => i.stufe), [3, 3]);
  m.aufgaben.forEach(a => (a.stufe = 1));
  m.punkte()[1].fire("command");
  await ruhe();
  assert.equal(m.gespeichert.length, 3);
  assert.equal(m.stapel.length, 4);
});

test("Status-Menü der Aufgaben: Abschalten stellt Thunderbirds Menü wieder her", () => {
  const m = statusMenue();
  m.zeigen();
  m.restorers[0]();
  assert.equal(m.menu.getAttribute("data-l10n-id"), "progress");
  assert.equal(m.punkte().length, 0);
  assert.deepEqual(m.thunderbird.map(p => p.hidden), [false, false]);
  assert.equal(m.popup.listeners.length, 0);
  m.noch();
  assert.equal(m.restorers.length, 2);
});

function zoomFenster() {
  const { context } = lade({ locale: "de" });
  const stopps = [], gezeigt = [];
  context.onStop = (_, fn) => stopps.push(fn);
  const hoerer = element("window");
  const tabs = element("tabs");
  const rufe = [];
  const zm = { enlarge(b) { rufe.push("enlarge"); return "e"; }, reduce() { rufe.push("reduce"); },
    getZoomForBrowser: () => 1.25, useFullZoomForBrowser: () => true, setZoomForBrowser() {} };
  const original = zm.enlarge;
  const top = Object.assign(hoerer, { ZoomManager: zm, getBrowser: () => null, document: { getElementById: id => (id == "tabmail" ? { tabContainer: tabs } : null) } });
  context.hideMailZoom = () => gezeigt.push("weg");
  context.mailZoomCommand = (...a) => gezeigt.push("zeigen");
  context.zoomCommandBase = () => gezeigt.push("basis");
  const hook = vm.runInContext("hookZoomCommands", context);
  hook(top);
  return { context, zm, top, tabs, rufe, gezeigt, stopps, original, hook };
}

test("Zoom-Tasten: erst Thunderbirds Methode mit Ergebnis, davor und danach Halo; beim Abschalten die alte", () => {
  const z = zoomFenster();
  assert.equal(z.zm.enlarge("b"), "e");
  assert.deepEqual([z.rufe, z.gezeigt], [["enlarge"], ["basis", "zeigen"]]);
  assert.equal("reset" in z.zm, false);
  z.hook(z.top);
  assert.equal(z.stopps.length, 1);
  z.tabs.fire("TabSelect");
  z.top.fire("MsgLoaded");
  assert.deepEqual(z.gezeigt.slice(2), ["weg", "weg"]);
  z.stopps[0]();
  assert.equal(z.zm.enlarge, z.original);
  assert.equal(z.tabs.listeners.length + z.top.listeners.length, 0);
  assert.equal(z.top.__mcZoomCmd, undefined);
});

test("Zoomstufe einblenden: Kapsel über der Mitte, 1 s, dann nur der Endwert für Vorleser", () => {
  const { context } = lade({ locale: "de" });
  const zeiten = [];
  const wurzel = element("html");
  const d = { documentElement: wurzel, getElementById: id => wurzel.children.find(c => c.id == id) ?? null,
    createElementNS: (_, t) => {
      const e = element(t);
      e.querySelector = s => e.children.find(c => "." + c.className == s) ?? null;
      return e;
    } };
  const top = { document: d, setTimeout: (fn, ms) => zeiten.push({ fn, ms }), clearTimeout() {} };
  const frame = { getBoundingClientRect: () => ({ left: 100, top: 50 }) };
  const view = { top, frameElement: frame, parent: top };
  const area = { isConnected: true, ownerDocument: { defaultView: view }, getBoundingClientRect: () => ({ left: 10, top: 20, width: 200 }) };
  const zeige = vm.runInContext("showMailZoom", context);
  zeige(area, 1.25);
  zeige(area, 1.5);
  assert.equal(wurzel.children.length, 1);
  const kapsel = wurzel.children[0];
  const [num, live] = kapsel.children;
  assert.equal(num.getAttribute("aria-hidden"), "true");
  assert.equal(live.getAttribute("role"), "status");
  assert.match(num.textContent, /^150\s?%$/);
  assert.deepEqual([kapsel.style.left, kapsel.style.top], ["210px", "82px"]);
  assert.equal(kapsel.hasAttribute("mc-show"), true);
  assert.equal(live.textContent, "");
  assert.equal(zeiten.at(-1).ms, 1000);
  zeiten.at(-1).fn();
  assert.equal(kapsel.hasAttribute("mc-show"), false);
  assert.equal(live.textContent, num.textContent);
  zeige({ ...area, isConnected: false }, 2);
  assert.match(num.textContent, /^150/);
});

function mailZoom({ z = 1, gemerkt = 1, breite = 800 } = {}) {
  const { context } = lade();
  const stopps = [], gezoomt = [], rad = [], bild = [];
  vm.runInContext(`MAIL_ZOOM = ${gemerkt}`, context);
  Object.assign(context, {
    applyMailStrip() {}, hookZoomCommands() {}, onStop: (_, fn) => stopps.push(fn), mailZoomWirksam: () => 2,
    zoomMessagePane: (_, z1) => gezoomt.push(z1), hookZoomWheel: (mp, ist, fn) => (rad.push([ist, fn]), () => rad.push("ab")),
  });
  const props = new Map();
  const root = element("html", { style: { setProperty: (k, v) => props.set(k, v), removeProperty: k => props.delete(k) } });
  const mdoc = { documentElement: root, scrollingElement: { clientWidth: 500 } };
  const iw = element("window", { requestAnimationFrame: fn => bild.push(fn) });
  const lage = { breite };
  const bc = { fullZoom: z };
  const mp = element("browser", { browsingContext: bc, contentWindow: iw, contentDocument: mdoc, getBoundingClientRect: () => ({ width: lage.breite }) });
  const doc = { documentElement: element("html"), defaultView: { top: {} }, getElementById: id => (id == "messagepane" ? mp : null) };
  const anwenden = () => vm.runInContext("applyMailZoom", context)({ document: doc });
  anwenden();
  return { context, mp, bc, iw, root, mdoc, props, lage, stopps, gezoomt, rad, bild, anwenden, stufe: () => vm.runInContext("MAIL_ZOOM", context) };
}

test("Mail-Zoom: die gemerkte Stufe gilt für die neue Mail, feste Breite der Seite bei Zoom, bei 100 % nichts", () => {
  const m = mailZoom({ gemerkt: 1.5 });
  assert.equal(m.bc.fullZoom, 1.5);
  assert.equal(m.props.get("width"), "1000px");
  assert.equal(m.props.get("min-width"), "1000px");
  assert.equal(m.props.get("max-width"), "none");
  assert.equal(m.props.get("--mc-mail-base"), "1000px");
  assert.equal(m.props.get("--mc-mail-zoom"), "2");
  // gleich breite Ansicht: Breite behalten; neue Breite: neu rechnen
  m.mdoc.scrollingElement.clientWidth = 400;
  m.iw.fire("resize");
  m.bild.shift()();
  assert.equal(m.props.get("width"), "1000px");
  m.lage.breite = 600;
  m.iw.fire("resize");
  m.bild.shift()();
  assert.equal(m.props.get("width"), "800px");
  m.bc.fullZoom = 1;
  m.iw.fire("resize");
  m.bild.shift()();
  assert.equal(m.props.size, 0);
  assert.equal(m.stufe(), 1);
});

test("Mail-Zoom: Zwei-Finger-Geste zoomt in den Grenzen; Abschalten nimmt Hörer und Breite zurück", () => {
  const m = mailZoom({ gemerkt: 2, z: 2 });
  const geste = (type, delta) => m.mp.fire(type, { delta });
  assert.equal(geste("MozMagnifyGestureStart").prevented, true);
  assert.equal(m.gezoomt.length, 0);
  geste("MozMagnifyGestureUpdate", 10);
  assert.deepEqual(m.gezoomt, [2.2]);
  geste("MozMagnifyGestureUpdate", 500);
  assert.equal(m.gezoomt.at(-1), 3);
  m.mp.fire("MozMagnifyGesture");
  geste("MozMagnifyGestureUpdate", -500);
  assert.equal(m.gezoomt.at(-1), 0.5);
  m.anwenden();
  assert.equal(m.rad.length, 1);
  assert.equal(m.rad[0][0](), 2);
  m.stopps[0]();
  assert.equal(m.rad.at(-1), "ab");
  assert.equal(m.mp.listeners.length, 0);
  assert.equal(m.iw.listeners.length, 0);
  assert.equal(m.props.size, 0);
  assert.equal(m.mp.__mcPinch, undefined);
  assert.equal(m.mdoc.__mcZoomApply, undefined);
});

test("Mail-Zoom: ohne Mailansicht geschieht nichts; Schritte summieren sich, Stillstand zoomt nicht; neue Mail folgt", () => {
  const m = mailZoom({ gemerkt: 2, z: 2 });
  let rand = 0;
  m.context.applyMailStrip = () => rand++;
  vm.runInContext("applyMailZoom", m.context)({ document: { documentElement: element("html"), defaultView: { top: {} }, getElementById: () => null } });
  assert.equal(rand, 0);
  m.mp.fire("MozMagnifyGestureStart");
  m.mp.fire("MozMagnifyGestureUpdate", { delta: 0 });
  assert.deepEqual(m.gezoomt, []);
  m.mp.fire("MozMagnifyGestureUpdate", { delta: 10 });
  m.mp.fire("MozMagnifyGestureUpdate", { delta: 10 });
  assert.deepEqual(m.gezoomt, [2.2, 2.4]);
  assert.equal(mailZoom({ gemerkt: 1, z: 1.5 }).bc.fullZoom, 1);
  const ohne = mailZoom();
  ohne.mp.contentWindow = null;
  ohne.mp.contentDocument = { documentElement: element("html") };
  ohne.anwenden();
  assert.equal(ohne.mp.contentDocument.__mcZoomHooked, undefined);
});

test("Zoom-Tasten ohne Angabe: gezoomt wird der Browser des Fensters", () => {
  const z = zoomFenster();
  const browser = { id: "b" }, gesehen = [];
  z.top.getBrowser = () => browser;
  z.context.zoomCommandBase = (_, b) => gesehen.push(b);
  z.context.mailZoomCommand = (_, __, b) => gesehen.push(b);
  z.zm.enlarge();
  assert.deepEqual(gesehen.map(b => b === browser), [true, true]);
});

function karten({ voll = true, stufe = 1.5 } = {}) {
  const { context } = lade();
  const gezoomt = [], gezeigt = [], gesetzt = [];
  context.showMailZoom = (mp, z) => gezeigt.push(z);
  const box = { isConnected: true, classList: { contains: () => false }, getClientRects: () => [1],
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 40 }) };
  const conv = { box, win: { mozInnerScreenX: 1000, mozInnerScreenY: 500 }, zoomCards: (b, z, p) => gezoomt.push([z, p.screenX, p.screenY]) };
  const zm = { getZoomForBrowser: () => stufe, useFullZoomForBrowser: () => voll, setZoomForBrowser: (b, z) => gesetzt.push(z) };
  const mp = { id: "messagepane", browsingContext: { fullZoom: 1 }, ownerDocument: { defaultView: { frameElement: null } } };
  return { context, gezoomt, gezeigt, gesetzt, conv, zm, mp, fn: n => vm.runInContext(n, context) };
}

test("Zoom der Konversation: um die Mitte der Karten; ohne Karten folgt der Mailtext nur bei ganzem Zoom", () => {
  const k = karten();
  k.mp.ownerDocument.defaultView.frameElement = { parentNode: { __mcConversation: k.conv } };
  k.fn("mailZoomCommand")({}, k.zm, k.mp);
  assert.deepEqual(k.gezoomt, [[1.5, 1060, 540]]);
  assert.deepEqual([k.gezeigt, k.mp.browsingContext.fullZoom], [[], 1]);
  const ohne = karten();
  ohne.fn("mailZoomCommand")({}, ohne.zm, ohne.mp);
  assert.deepEqual([ohne.mp.browsingContext.fullZoom, ohne.gezeigt], [1.5, [1.5]]);
  const text = karten({ voll: false });
  text.fn("mailZoomCommand")({}, text.zm, text.mp);
  assert.deepEqual([text.mp.browsingContext.fullZoom, text.gezeigt], [1, [1.5]]);
});

test("Zoom bei zugeklapptem Faden: die Stufe der Karten gilt als Ausgang, ab einem halben Prozent Unterschied", () => {
  for (const [stufe, ziel, erwartet] of [[0.005, 0, [0]], [0.004, 0, []], [1, 1.5, [1.5]]]) {
    const k = karten({ stufe });
    k.fn("zoomCommandBase")(k.zm, { id: "multiMessageBrowser", parentNode: { __mcConversation: k.conv } }, ziel);
    assert.deepEqual(k.gesetzt, erwartet, `${stufe} ${ziel}`);
  }
});

test("Zoom-Kapsel: HTML-Elemente auch im XUL-Fenster; ein Fehler steht gekürzt im Protokoll", () => {
  const { context } = lade();
  const raeume = [], protokoll = [];
  context.log = (...a) => protokoll.push(a);
  const wurzel = element("html");
  const d = { documentElement: wurzel, getElementById: () => null, createElementNS: (ns, t) => {
    raeume.push(ns);
    const e = element(t);
    e.querySelector = () => ({});
    return e;
  } };
  const top = { document: d, setTimeout: () => 1, clearTimeout() {} };
  const area = { isConnected: true, ownerDocument: { defaultView: { top } }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10 }) };
  const zeige = vm.runInContext("showMailZoom", context);
  zeige(area, 1);
  assert.deepEqual(raeume, Array(3).fill("http://www.w3.org/1999/xhtml"));
  zeige({ ...area, getBoundingClientRect: () => { throw new Error("x".repeat(300)); } }, 1);
  assert.equal(protokoll.length, 1);
  assert.equal(protokoll[0][1].length, 120);
});

test("Kalender-Dreieck: dasselbe Popover wieder, Fokus nur nach Tastatur, ohne Fehler und außerhalb der Liste nichts", () => {
  const k = kalenderDreieck();
  assert.equal(k.beob[0].o.childList, true);
  k.menu.fire("popupshowing");
  const [item] = k.menu.children;
  k.list.contains = () => false;
  assert.equal(k.list.fire("mousedown", { target: k.img, button: 0 }).stopped, false);
  k.list.contains = () => true;
  item.fire("command");
  const panel = k.panel();
  let knopf = 0;
  const erster = panel.querySelector(".mc-warn-button");
  erster.focus = () => knopf++;
  panel.fire("popupshown");
  assert.equal(knopf, 1);
  panel.fire("popuphidden");
  assert.equal(k.list.fokus, 1);
  panel.fire("popuphidden");
  assert.equal(k.list.fokus, 1);
  panel.state = "closed";
  k.list.fire("click", { target: k.img, button: 0 });
  assert.equal(k.popupset.children.length, 1);
  assert.ok(k.panel() === panel);
  assert.equal(panel.offen.length, 2);
  // Fehler behoben: „Show Problem“ öffnet nichts mehr
  panel.state = "closed";
  k.li.removeAttribute("calendar-readfailed");
  item.fire("command");
  assert.equal(panel.offen.length, 2);
});
