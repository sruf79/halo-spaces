// Farbpunkte in Ordner- und Adressbuchliste, Status-Menü der Aufgaben, „List Info“, Offline-Kalender, Meldung beim
// gescheiterten Verschieben (implementation.js) – mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

const j = x => JSON.parse(JSON.stringify(x));
const tick = () => new Promise(r => setImmediate(r));

test("Farbpunkte: nur Konten bekommen ihre Farbe, fremde verlieren sie; Änderungen und Abbau", () => {
  const { context } = lade();
  const server = [{ type: "imap", prettyName: "A" }, { type: "none", prettyName: "Lokal" }];
  vm.runInContext("MailServices", context).accounts.allServers = server;
  context.accountColor = name => `farbe-${name}`;
  const beobachter = [];
  context.Services.obs.addObserver = o => beobachter.push(o);
  context.Services.obs.removeObserver = o => beobachter.splice(beobachter.indexOf(o), 1);
  const li = name => {
    const e = el("li");
    e.sel[":scope > .container .name, .bookRow-name"] = el("span", { textContent: ` ${name} ` });
    return e;
  };
  const a = li("A"), lokal = li("Lokal"), neu = li("B");
  lokal.style.setProperty("--mc-acc", "alt");
  const doc = dokument({ folderTree: el("ul") });
  doc.sel["#folderTree li, #books li.bookRow"] = [a, lokal, neu];
  const timer = [];
  let gesehen, getrennt = 0;
  doc.defaultView = el("window", { setTimeout: fn => timer.push(fn) });
  doc.defaultView.MutationObserver = class { constructor(f) { gesehen = f; } observe() {} disconnect() { getrennt++; } };
  const restorers = [];
  context.colorAccountRows(doc, restorers);
  const farben = () => [a, lokal, neu].map(e => e.style.getPropertyValue("--mc-acc"));
  assert.deepEqual(farben(), ["farbe-A", "", ""]);
  server.push({ type: "imap", prettyName: "B" });
  gesehen();
  gesehen();
  assert.equal(timer.length, 1); // gebündelt
  timer.shift()();
  assert.deepEqual(farben(), ["farbe-A", "", "farbe-B"]);
  context.accountColor = () => "neu";
  beobachter[0].observe();
  assert.deepEqual(farben(), ["neu", "", "neu"]);
  context.colorAccountRows(doc, restorers);
  assert.equal(restorers.length, 1);
  restorers[0]();
  doc.defaultView.fire("unload");
  assert.equal(beobachter.length, 0);
  assert.equal(doc.__mcAccRows, undefined);
  assert.ok(getrennt > 0);
});

function statusMenue(tasks, { tab = false } = {}) {
  const { context } = lade();
  context.ChromeUtils.importESModule = () => ({ cal: { acl: { isCalendarWritable: c => !c.nurLesen, userCanModifyItem: () => true } } });
  const gespeichert = [], stapel = [];
  context.saveTaskChange = async (w, task, change) => gespeichert.push(change(task));
  const befehl = el("menuitem", { command: true });
  const popup = el("menupopup");
  const menu = el("menu", { localName: "menu" });
  menu.setAttribute("data-l10n-id", "progress");
  popup.parentElement = menu;
  popup.sel[':scope > menuitem[command^="calendar_percentComplete-"]'] = [befehl];
  popup.sel[":scope > menuitem[command]"] = [befehl];
  Object.defineProperty(popup.sel, ":scope > menuitem.mc-stage", { get: () => popup.children.filter(c => c.className?.startsWith("mc-stage ")), configurable: true });
  popup.prepend = (...k) => popup.append(...k);
  const doc = dokument();
  doc.sel['menupopup[is="calendar-task-progress-menupopup"]'] = [popup];
  const win = {
    document: doc, getSelectedTasks: () => tasks, startBatchTransaction: () => stapel.push("an"), endBatchTransaction: () => stapel.push("aus"),
    gTabmail: { currentTabInfo: { mode: { type: tab ? "calendarTask" : "tasks" } } },
  };
  const restorers = [];
  context.hookTaskStageMenus(win, restorers);
  context.hookTaskStageMenus(win, restorers);
  popup.fire("popupshowing", { target: popup, currentTarget: popup });
  popup.fire("popupshowing", { target: popup, currentTarget: popup });
  const items = popup.children.slice();
  return { popup, menu, befehl, items, restorers, gespeichert, stapel };
}
const aufgabe = (status, pct = 0, nurLesen = false) => {
  const t = { status, percentComplete: pct, isCompleted: status == "COMPLETED", calendar: { nurLesen } };
  t.clone = () => ({ ...t });
  return t;
};

test("Status-Menü: vier Zustände einmal, Haken nur bei einheitlicher Auswahl, Prozentstufen ausgeblendet", () => {
  const h = statusMenue([aufgabe("IN-PROCESS", 50), aufgabe("IN-PROCESS", 10)]);
  assert.equal(h.items.length, 4);
  assert.deepEqual(h.items.map(m => m.hasAttribute("checked")), [false, true, false, false]);
  assert.equal(h.befehl.hidden, true);
  assert.equal(h.menu.getAttribute("label"), "Status");
  assert.equal(h.menu.hasAttribute("data-l10n-id"), false);
  assert.ok(statusMenue([aufgabe("COMPLETED", 100), aufgabe("NEEDS-ACTION")]).items.every(m => !m.hasAttribute("checked")));
  assert.deepEqual(statusMenue([aufgabe("CANCELLED")]).items.map(m => m.hasAttribute("checked")), [false, false, false, true]);
});

test("Status-Menü: im Aufgaben-Tab bleibt Thunderbirds Menü", () => {
  const h = statusMenue([aufgabe("NEEDS-ACTION")], { tab: true });
  assert.ok(h.items.every(m => m.hidden));
  assert.equal(h.befehl.hidden, false);
});

test("Status-Menü: Wahl ändert nur beschreibbare Aufgaben in anderem Zustand, in einem Schritt; Abbau", async () => {
  const h = statusMenue([aufgabe("NEEDS-ACTION"), aufgabe("IN-PROCESS", 20), aufgabe("NEEDS-ACTION", 0, true)]);
  h.items[1].fire("command");
  await tick();
  assert.deepEqual(h.gespeichert.map(g => [g.item.status, g.item.percentComplete]), [["IN-PROCESS", 50]]);
  assert.deepEqual(h.stapel, ["an", "aus"]);
  h.items[3].fire("command");
  await tick();
  assert.deepEqual(h.gespeichert.slice(1).map(g => g.item.status), ["CANCELLED", "CANCELLED"]);
  h.restorers[0]();
  assert.equal(h.popup.children.length, 0);
  assert.equal(h.popup.listeners.length, 0);
  assert.equal(h.befehl.hidden, false);
  assert.equal(h.menu.getAttribute("data-l10n-id"), "progress");
});

test("„List Info“: Titel und Beschriftungen ersetzt, Benachrichtigungen samt Trenner ausgeblendet", () => {
  const { context } = lade();
  const name = el("label"), haken = el("checkbox"), titel = el("title"), trenner = el("separator", { localName: "separator" });
  const meldungen = el("vbox", { previousElementSibling: trenner });
  for (const e of [name, haken, titel]) {
    e.setAttribute("data-l10n-id", "x");
  }
  const d = dokument({ "calendar-name-label": name, "calendar-enabled-checkbox": haken, "calendar-notifications": meldungen });
  d.sel.title = titel;
  context.listInfoDialog({ document: d });
  assert.equal(d.title, "List Info");
  assert.deepEqual([name.getAttribute("value"), haken.getAttribute("label")], ["Name", "Enable This List"]);
  assert.ok([name, haken, titel].every(e => !e.hasAttribute("data-l10n-id")));
  assert.deepEqual([meldungen.hidden, trenner.hidden, d.documentElement.hasAttribute("mc-list-info")], [true, true, true]);
});

test("Offline-Kalender: nur Netzkalender ohne eigene Wahl werden zwischengespeichert", () => {
  const { context } = lade();
  context.log = () => {};
  const pref = vm.runInContext("CALENDAR_OFFLINE_PREF", context);
  const gesetzt = [];
  const k = (id, type, spec, props = {}) => ({ id, type, uri: { spec }, getProperty: n => props[n], setProperty: n => gesetzt.push(`${id} ${n}`) });
  const alle = [
    k("a", "caldav", "https://x"), k("b", "ics", "http://x"), k("c", "storage", "moz-storage-calendar://"), k("h", "gdata", "https://x"),
    k("d", "ics", "file:///x.ics"), k("e", "caldav", "https://x", { "cache.supported": false }),
    k("f", "caldav", "https://x", { "cache.always": true }), k("g", "caldav", "https://x"),
  ];
  context.ChromeUtils.importESModule = () => ({ cal: { manager: { getCalendars: () => alle } } });
  context.Services.prefs.prefHasUserValue = n => n == "calendar.registry.g.cache.enabled";
  context.Services.prefs.getBoolPref = () => false;
  assert.equal(context.enableCalendarOffline(), 0);
  context.Services.prefs.getBoolPref = n => n == pref;
  assert.equal(context.enableCalendarOffline(), 2);
  assert.deepEqual(gesetzt, ["a cache.enabled", "b cache.enabled"]);
});

test("Verschieben mit dem Finger gescheitert: Meldung in Ein- oder Mehrzahl mit dem Ordnernamen", async () => {
  const { context } = lade();
  const texte = [];
  context.Services.prompt.asyncAlert = (bc, art, titel, text) => (texte.push([titel, text]), Promise.resolve());
  await context.showTouchMoveError({}, { prettyName: "Ablage" }, 1);
  await context.showTouchMoveError({}, { name: "Kurz" }, 2);
  assert.deepEqual(j(texte), [
    ["Moving failed", "The message could not be moved to “Ablage”."],
    ["Moving failed", "The messages could not be moved to “Kurz”."],
  ]);
});
