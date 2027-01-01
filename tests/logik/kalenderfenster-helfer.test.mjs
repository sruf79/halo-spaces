// Kalender-Fenster (api/kalenderfenster.js) und Rückfragen: Uhr einer Zone, Fensterprotokoll, Hinweis „nicht gespeichert“, Knöpfe der
// Rückfragen, Today Pane auf einen Monat, Wochenbeginn, Erinnerungszelle; Kalender offline halten
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const offen = (context, name) => vm.runInContext(name, context);
const methode = (context, name) => offen(context, "EnhancerKalender").prototype[name];

test("Uhr einer Zone: Felder in Winter- und Sommerzeit, Mitternacht ist 0 Uhr, unbekannte Zone wie der Rechner", () => {
  const { context } = lade();
  const zoneFields = offen(context, "zoneFields"), zoneClock = offen(context, "zoneClock");
  const utc = Date.UTC;
  assert.equal(zoneFields("Europe/Vienna", utc(2027, 0, 1, 12, 5)), utc(2027, 0, 1, 13, 5));
  assert.equal(zoneFields("Europe/Vienna", utc(2027, 6, 1, 12, 5)), utc(2027, 6, 1, 14, 5));
  assert.equal(zoneFields("Europe/Vienna", utc(2026, 11, 31, 23, 0)), utc(2027, 0, 1, 0, 0));
  assert.equal(zoneFields("Asia/Kolkata", utc(2027, 0, 1, 0, 0)), utc(2027, 0, 1, 5, 30));
  assert.equal(zoneFields("Europe/Vienna", utc(2026, 6, 1, 22, 0, 59)), utc(2026, 6, 2, 0, 0), "auf Minuten");
  assert.equal(zoneFields("America/New_York", utc(2026, 0, 1, 3, 30)), utc(2025, 11, 31, 22, 30), "zurück ins alte Jahr");
  const d = new Date(2027, 2, 3, 4, 5);
  assert.equal(zoneFields("floating!", d.getTime()), utc(2027, 2, 3, 4, 5));
  assert.equal(zoneClock("Eigene/Definition").resolvedOptions().timeZone, new Intl.DateTimeFormat("en-US").resolvedOptions().timeZone);
  assert.equal(zoneClock("Europe/Vienna"), zoneClock("Europe/Vienna")); // gemerkt
});

test("Fensterprotokoll: Angabe von Thunderbird, sonst leer", () => {
  const { context } = lade();
  const lies = offen(context, "windowProtocol");
  const mit = getService => { context.Cc = { "@mozilla.org/gfx/info;1": { getService } }; return lies(); };
  assert.equal(mit(() => ({ windowProtocol: "wayland" })), "wayland");
  assert.equal(mit(() => ({})), "");
  assert.equal(mit(() => { throw new Error("x"); }), "");
});

function hinweisLeiste() {
  const hinweise = [], weg = [];
  const box = { PRIORITY_WARNING_HIGH: 5, removeNotification: n => weg.push(n.id),
    appendNotification: async (id, o, knoepfe) => { const n = { id, ...o, knoepfe, isConnected: true }; hinweise.push(n); return n; } };
  return { hinweise, weg, w: { closed: false, specialTabs: { msgNotificationBar: box } } };
}
const ruhe = () => new Promise(r => setTimeout(r, 0));

test("Nicht gespeichert: je Ablehnung ein eigener Hinweis mit Titel und Kalender; „Edit“ entfernt ihn nur bei Erfolg", async () => {
  const { context } = lade();
  const zeige = offen(context, "showSaveFailed"), offene = offen(context, "saveFailedNotes");
  const { hinweise, weg, w } = hinweisLeiste();
  let ergebnis = false;
  zeige(w, "Besprechung", { name: "Arbeit" }, () => ergebnis);
  zeige(w, "Besprechung", { name: "Arbeit" });
  await ruhe();
  assert.equal(hinweise.length, 2);
  assert.notEqual(hinweise[0].id, hinweise[1].id);
  assert.match(hinweise[0].label, /Besprechung.*Arbeit/);
  assert.equal(hinweise[1].knoepfe.length, 0);
  const [edit] = hinweise[0].knoepfe;
  assert.equal(edit.callback(), true); // Fenster ging nicht auf: Hinweis bleibt
  assert.deepEqual(weg, []);
  assert.equal(offene.size, 2);
  ergebnis = undefined;
  assert.equal(edit.callback(), true);
  assert.deepEqual(weg, [hinweise[0].id]);
  hinweise[1].eventCallback("removed"); // von Hand geschlossen
  assert.equal(offene.size, 0);
});

test("Nicht gespeichert: vor dem Erscheinen zurückgenommen oder Fenster schon zu", async () => {
  const { context } = lade();
  const zeige = offen(context, "showSaveFailed");
  const a = hinweisLeiste();
  zeige(a.w, "T", { name: "K" })();
  assert.deepEqual(a.weg, []);
  await ruhe();
  assert.deepEqual(a.weg, [a.hinweise[0].id]);
  const b = hinweisLeiste();
  const entferne = zeige(b.w, "T", { name: "K" });
  await ruhe();
  b.w.closed = true;
  entferne();
  assert.deepEqual(b.weg, []);
});

// Knöpfe wie nsIPromptService: Stelle 0, 1, 2 je ein Byte
function fragen() {
  const { context } = lade();
  const P = { BUTTON_POS_0: 1, BUTTON_POS_1: 256, BUTTON_POS_2: 65536, BUTTON_TITLE_CANCEL: 2, BUTTON_TITLE_IS_STRING: 127,
    BUTTON_POS_0_DEFAULT: 0, BUTTON_DELAY_ENABLE: 1 << 26, MODAL_TYPE_WINDOW: 3, knopf: 0,
    async asyncConfirmEx(bc, modal, titel, text, flags, k0, k1, k2) {
      const art = n => (flags >> (8 * n)) & 255;
      P.letzte = { bc, titel, text, warten: !!(flags & (1 << 26)),
        knoepfe: [k0, k1, k2].map((k, n) => (art(n) == 127 ? k : art(n) == 2 ? "<Cancel>" : null)) };
      return { getProperty: k => (k == "buttonNumClicked" ? P.knopf : null) };
    } };
  context.Services.prompt = P;
  return { context, P, win: { browsingContext: { top: "oben" } } };
}

test("Rückfrage „Delete List“: Knöpfe passen zur Art des Kalenders, Löschen ohne Abmelden wartet kurz", async () => {
  const { context, P, win } = fragen();
  const frage = offen(context, "confirmDeleteList");
  await frage(win, "delete", "Text");
  assert.deepEqual([P.letzte.titel, P.letzte.text, P.letzte.bc], ["Delete List", "Text", "oben"]);
  assert.deepEqual([P.letzte.knoepfe, P.letzte.warten], [["Delete", "<Cancel>", null], true]);
  await frage(win, "unsubscribe", "Text");
  assert.deepEqual([P.letzte.knoepfe, P.letzte.warten], [["Unsubscribe", "<Cancel>", null], false]);
  P.knopf = 2;
  assert.equal(await frage(win, "both", "Text"), 2);
  assert.deepEqual(P.letzte.knoepfe, ["Unsubscribe", "<Cancel>", "Delete"]);
});

test("Rückfrage Einladung und „Reopen“: Knöpfe und Antworten, Einzahl und Mehrzahl", async () => {
  const { context, P, win } = fragen();
  P.knopf = 2;
  assert.equal(await offen(context, "confirmInvite")(win, "Frage?", "Namen"), 2);
  assert.deepEqual([P.letzte.titel, P.letzte.text, P.letzte.knoepfe], ["Frage?", "Namen", ["Send", "<Cancel>", "Don’t Send"]]);
  const reopen = offen(context, "confirmReopen");
  P.knopf = 0;
  assert.equal(await reopen(win, 1), true);
  assert.equal(P.letzte.titel, "Reopen task?");
  assert.deepEqual(P.letzte.knoepfe, ["Reopen", "<Cancel>", null]);
  P.knopf = 1;
  assert.equal(await reopen(win, 3), false);
  assert.equal(P.letzte.titel, "Reopen 3 tasks?");
});

test("Today Pane: laufender Monat ab heute, andere ab dem 1.; vergangene beginnen am Ende, Monate laufen über das Jahr", () => {
  const { context } = lade();
  context.ChromeUtils.importESModule = () => ({ cal: { dtz: { jsDateToDateTime: d => ({ d, isDate: false }) } } });
  const agenda = {}, gesetzt = [];
  const w = { TodayPane: { agenda, setDay: dt => gesetzt.push(dt) } };
  const zeige = (y, m) => {
    methode(context, "showAgendaMonth").call({}, w, y, m);
    const { d, isDate } = gesetzt.at(-1);
    assert.equal(isDate, true);
    return [d.getFullYear(), d.getMonth(), d.getDate(), agenda.__mcAtEnd].join();
  };
  const heute = new Date(), y = heute.getFullYear();
  assert.equal(zeige(y, heute.getMonth()), [y, heute.getMonth(), heute.getDate(), false].join());
  assert.equal(zeige(y + 1, 12), [y + 2, 0, 1, false].join());
  assert.equal(zeige(y - 1, -1), [y - 2, 11, 1, true].join());
});

test("Minikalender: Wochenbeginn aus der Einstellung, folgt Änderungen, Abschalten räumt auf", () => {
  const { context, prefs } = lade({ prefs: { "calendar.week.start": 1 } });
  const mini = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  const beobachter = new Set();
  context.Services.prefs.addObserver = (p, o) => beobachter.add(o);
  context.Services.prefs.removeObserver = (p, o) => beobachter.delete(o);
  const w = { document: { documentElement: {}, getElementById: id => (id == "calMinimonth" ? mini : null) } };
  const ich = { restorers: [] };
  const start = () => methode(context, "markMinimonthWeekStart").call(ich, w);
  start();
  start(); // nicht doppelt
  assert.equal(beobachter.size, 1);
  assert.equal(mini.attrs["data-mc-wkst"], "1");
  for (const [wert, soll] of [[0, "0"], [6, "6"], [7, "0"], [-1, "6"]]) {
    prefs.set("calendar.week.start", wert);
    beobachter.forEach(o => o.observe());
    assert.equal(mini.attrs["data-mc-wkst"], soll);
  }
  ich.restorers.forEach(r => r());
  assert.equal(beobachter.size, 0);
  assert.deepEqual(mini.attrs, {});
});

test("Erinnerung im Terminfenster: Zeile mit dem Ersatzdatum 1976 samt Umbruch weg, echte Zeilen bleiben", () => {
  const { context } = lade();
  const zelle = (...teile) => {
    const cell = { childNodes: [], get lastChild() { return cell.childNodes.at(-1); } };
    for (const t of teile) {
      const n = t == "br" ? { nodeType: 1, localName: "br", textContent: "" } : { nodeType: 3, textContent: t };
      n.remove = () => cell.childNodes.splice(cell.childNodes.indexOf(n), 1);
      Object.defineProperty(n, "nextSibling", { get: () => cell.childNodes[cell.childNodes.indexOf(n) + 1] || null });
      cell.childNodes.push(n);
    }
    methode(context, "tidyReminderCell").call({}, { document: { querySelector: () => cell } });
    return cell.childNodes.map(n => n.localName || n.textContent).join("|");
  };
  assert.equal(zelle("1 Jan 1976", "br", "15 minutes before", "br"), "15 minutes before");
  assert.equal(zelle("15 minutes before", "br", "1 Jan 1976"), "15 minutes before");
  assert.equal(zelle("Raum 19761", "br", "1 day before"), "Raum 19761|br|1 day before");
  assert.doesNotThrow(() => methode(context, "tidyReminderCell").call({}, { document: { querySelector: () => null } }));
});

test("Kalender offline halten: nur auf Wunsch, nur Netzkalender, nichts bewusst Gesetztes", () => {
  const kalender = (id, o = {}) => ({ id, type: o.type || "caldav", uri: { spec: o.url || "https://example.org/" }, gesetzt: [],
    getProperty: k => o[k] ?? null, setProperty(k, v) { this.gesetzt.push([k, v]); } });
  const alle = () => [kalender("netz"), kalender("abo", { type: "ics", url: "http://example.org/" }), kalender("fremd", { type: "gdata" }), kalender("datei", { type: "ics", url: "file:///k.ics" }),
    kalender("lokal", { type: "storage" }), kalender("kann-nicht", { "cache.supported": false }), kalender("immer", { "cache.always": true }),
    kalender("bewusst"), kalender("abo-kann-nicht", { type: "ics", url: "http://example.org/", "cache.supported": false })];
  const lauf = an => {
    const { context } = lade({ prefs: { "extensions.mailcards.calendarOffline": an, "calendar.registry.bewusst.cache.enabled": false } });
    const liste = alle();
    context.ChromeUtils.importESModule = () => ({ cal: { manager: { getCalendars: () => liste } } });
    const n = offen(context, "enableCalendarOffline")();
    return [n, liste.flatMap(k => k.gesetzt.map(([was, wert]) => `${k.id} ${was}=${wert}`)).join()];
  };
  assert.deepEqual(lauf(false), [0, ""]);
  assert.deepEqual(lauf(true), [2, "netz cache.enabled=true,abo cache.enabled=true"]);
});
