// Terminliste der Today-Pane: Zeitraum, gewählte Zeile und wann sie jemandem unter der Hand wechselt.
// (Entf und „Delete“ im Kontextmenü löschen ohne Rückfrage den gerade gewählten Termin.)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";
import { bekannterFehler } from "./bekannt.mjs";

class Tag {
  constructor(y, m, d) { this.js = new Date(y, m, d); this.isDate = true; }
  get year() { return this.js.getFullYear(); }
  get month() { return this.js.getMonth(); }
  get day() { return this.js.getDate(); }
  set day(d) { this.js.setDate(d); }
  clone() { return new Tag(this.year, this.month, this.day); }
}
const schluessel = t => `${t.year}${String(t.month + 1).padStart(2, "0")}${String(t.day).padStart(2, "0")}`;
const ruhe = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setImmediate(r));
  }
};

function aufbau({ heute = new Tag(2027, 0, 15), termine = [] } = {}) {
  const h = lade();
  const cal = { dtz: { now: () => heute.clone(), dateTimeToJsDate: dt => dt.js, jsDateToDateTime: j => new Tag(j.getFullYear(), j.getMonth(), j.getDate()), defaultTimezone: {} } };
  const orig = h.context.ChromeUtils.importESModule;
  h.context.ChromeUtils.importESModule = n => n.endsWith("calUtils.sys.mjs") ? { cal } : orig(n);
  const win = fenster();
  const d = win.document;
  const agenda = el(d, "ul#agenda");
  d.body.append(agenda);
  agenda.clientHeight = 400;
  let index = -1;
  Object.defineProperties(agenda, {
    rows: { get: () => [...agenda.children] },
    selectedIndex: { get: () => index, set: i => { index = i; } },
    selectedRow: { get: () => agenda.children[index] ?? null },
  });
  agenda.isActive = true;
  const wartend = [];
  // wie Thunderbird: erst leeren, die Termine kommen nach und nach
  agenda.refreshItems = () => {
    agenda.replaceChildren();
    index = -1;
    return new Promise(r => wartend.push(r));
  };
  const zeile = ([y, m, t, titel]) => {
    const li = el(d, "li.agenda-listitem");
    const start = new Tag(y, m, t);
    li.dateString = schluessel(start);
    li.titel = titel;
    li.item = { title: titel, startDate: start, endDate: start };
    return li;
  };
  const laden = (liste = termine) => agenda.append(...liste.map(zeile));
  const fertig = async () => {
    wartend.splice(0).forEach(r => r());
    await ruhe();
  };
  win.TodayPane = { agenda, start: heute.clone(), updatePeriod() { agenda.update(this.start); }, setDay(t) { this.start = t; agenda.update(t); } };
  const selbst = { restorers: [], showAgendaMonth() {} };
  const K = vm.runInContext("EnhancerKalender", h.context).prototype;
  K.hookAgendaMonthRange.call(selbst, win);
  const gewaehlt = () => agenda.selectedRow?.titel ?? null;
  const klicke = titel => {
    const li = [...agenda.children].find(x => x.titel == titel);
    li.feuere("pointerdown", { button: 0 });
    agenda.selectedIndex = agenda.rows.indexOf(li);
  };
  return { h, K, win, d, agenda, selbst, laden, fertig, gewaehlt, klicke };
}
const TERMINE = [[2027, 0, 4, "Zahnarzt"], [2027, 0, 15, "Besprechung"], [2027, 0, 20, "Konzert"]];

test("Today-Pane: die Liste lädt den ganzen Monat, heute reicht sie mindestens die Vorschautage weit", async () => {
  const s = aufbau({ heute: new Tag(2027, 0, 25) });
  await s.fertig();
  assert.equal(schluessel(s.agenda.startDate), "20270101");
  assert.ok(schluessel(s.agenda.endDate) >= "20270207");
  s.win.TodayPane.setDay(new Tag(2027, 1, 1));
  await s.fertig();
  assert.equal(schluessel(s.agenda.startDate), "20270201");
  assert.ok(schluessel(s.agenda.endDate) >= "20270301");
});

test("Today-Pane: nach dem Laden ist der erste Termin von heute gewählt, nicht der älteste des Monats", async () => {
  const s = aufbau({ termine: TERMINE });
  s.laden();
  await s.fertig();
  assert.equal(s.gewaehlt(), "Besprechung");
});

test("Today-Pane: vergangener Monat, der letzte Termin ist gewählt", async () => {
  const s = aufbau({ termine: TERMINE });
  await s.fertig();
  s.agenda.__mcAtEnd = true;
  s.win.TodayPane.setDay(new Tag(2026, 11, 1));
  s.laden([[2026, 11, 3, "Nikolo"], [2026, 11, 24, "Heiligabend"]]);
  await s.fertig();
  assert.equal(s.gewaehlt(), "Heiligabend");
});

test("Today-Pane: selbst gewählter Termin bleibt gewählt, wenn ein Netzkalender später Zeilen einfügt", async () => {
  const s = aufbau({ termine: TERMINE });
  s.laden();
  await s.fertig();
  s.klicke("Konzert");
  for (const b of s.win.beobachter) {
    b.fn([{ removedNodes: [], addedNodes: [] }]);
  }
  assert.equal(s.gewaehlt(), "Konzert");
});

bekannterFehler("Today-Pane: Termin angeklickt, während der Monat noch lädt – er bleibt gewählt", async () => {
  const s = aufbau({ termine: TERMINE });
  s.laden(); // die ersten Kalender sind da, ein langsamer fehlt noch
  s.klicke("Konzert");
  await s.fertig();
  assert.equal(s.gewaehlt(), "Konzert");
});

bekannterFehler("Today-Pane: gleich nach „Heute“ einen Termin angeklickt – er bleibt gewählt", async () => {
  const s = aufbau({ termine: TERMINE });
  s.K.agendaToday.call(s.selbst, s.win);
  s.laden();
  await s.fertig();
  s.klicke("Konzert");
  s.win.weiter(200);
  assert.equal(s.gewaehlt(), "Konzert");
});

test("Today-Pane: Abschalten der Erweiterung gibt Thunderbirds Liste zurück", async () => {
  const s = aufbau({ termine: TERMINE });
  await s.fertig();
  s.selbst.restorers.forEach(f => f());
  assert.equal(Object.hasOwn(s.agenda, "update"), false);
  assert.equal(s.agenda.numberOfDays, 14);
  assert.equal(s.agenda.__mcMonthRange, undefined);
});
