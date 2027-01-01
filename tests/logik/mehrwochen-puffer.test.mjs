// Mehrwochen-Ansicht, Puffer-Wochen (hookMultiweekBuffer in extension/api/kalender.js): Zeilen, Bereich, Blättern,
// Termine in Häppchen, Vorrat an Vorkommen und Rückbau; Ansicht und Kalender sind Attrappen (mehrwochen-attrappe.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { ansicht, tag, termin, ruhe } from "./mehrwochen-attrappe.mjs";

const offen = a => (a.v.__mcQueue ? [...a.v.__mcQueue.items].map(x => x.item.hashId) : null);
const kalender = (id, termine, mehr = {}) => ({ id, abfragen: 0, getProperty: k => k == "calendar-main-in-composite",
  async getItemsAsArray() { this.abfragen++; return termine(); }, ...mehr });

test("Mehrwochen-Puffer: zwölf Wochen davor und danach geladen, angezeigt wird weiter nur der sichtbare Bereich", () => {
  const a = ansicht();
  assert.equal(a.sichtbar(), "2026-10-12..2026-11-22");
  a.einhaengen();
  assert.equal(a.sichtbar(), "2026-10-12..2026-11-22");
  assert.equal(a.geladen(), "2026-07-20..2027-02-14");
  const zeilen = a.koerper.children;
  assert.equal(zeilen.length, 30);
  assert.deepEqual(zeilen.map(z => (z.hasAttribute("mc-buffer") ? "p" : "s")).join(""), "p".repeat(12) + "s".repeat(6) + "p".repeat(12));
  assert.deepEqual(zeilen.map(z => z.cells[0].firstElementChild.style.gridRow), zeilen.map((_, i) => i + 2));
  assert.equal(a.ruf.bereich.at(-1), "2026-10-12..2026-11-22");
});

test("Mehrwochen-Puffer: zweites Einhängen und ein Fenster ohne die Ansicht ändern nichts", () => {
  const a = ansicht();
  a.einhaengen();
  const fn = a.View.prototype.setDateRange;
  a.einhaengen();
  assert.equal(a.View.prototype.setDateRange, fn);
  assert.equal(a.zurueck.length, 1);
  const b = ansicht();
  b.win.customElements.get = () => undefined;
  b.einhaengen();
  assert.equal(b.zurueck.length, 0);
  b.h.hookMultiweekBuffer(null, b.zurueck);
  assert.equal(b.zurueck.length, 0);
});

test("Mehrwochen-Puffer: ein Tag von außen zeigt seinen Monat ab der Woche des Ersten, auch mit „vergangenen Wochen“", () => {
  for (const prefs of [{}, { "calendar.previousweeks.inview": 2 }]) {
    const a = ansicht({ prefs });
    a.einhaengen();
    a.v.goToDay(tag("2026-12-24"));
    assert.equal(a.sichtbar(), "2026-11-30..2027-01-10");
    assert.equal(a.gewaehlt(), "2026-12-24");
  }
});

test("Mehrwochen-Puffer: bei zwei bis vier Wochen steht die Woche des Tages oben, Pfeile gehen um die gezeigten Wochen", () => {
  const a = ansicht({ wochen: 3 });
  a.einhaengen();
  a.v.goToDay(tag("2026-12-24"));
  assert.equal(a.sichtbar(), "2026-12-21..2027-01-10");
  a.v.moveView(1);
  assert.deepEqual([a.sichtbar(), a.gewaehlt()], ["2027-01-11..2027-01-31", "2027-01-14"]);
  a.v.moveView(-2);
  assert.deepEqual([a.sichtbar(), a.gewaehlt()], ["2026-11-30..2026-12-20", "2026-12-03"]);
});

test("Mehrwochen-Puffer: Pfeile gehen um einen Monat, der 31. wird zum Monatsletzten; ohne Zahl heute", () => {
  const a = ansicht();
  a.einhaengen();
  a.v.goToDay(tag("2027-01-31"));
  a.v.moveView(1);
  assert.deepEqual([a.sichtbar(), a.gewaehlt()], ["2027-02-01..2027-03-14", "2027-02-28"]);
  a.v.moveView(-2);
  assert.deepEqual([a.sichtbar(), a.gewaehlt()], ["2026-11-30..2027-01-10", "2026-12-28"]);
  a.v.moveView(0);
  assert.deepEqual([a.sichtbar(), a.gewaehlt()], ["2026-09-28..2026-11-08", "2026-10-15"]);
});

test("Mehrwochen-Puffer: die Tageszelle kommt aus der Tabelle und folgt jedem Neuaufbau", () => {
  const a = ansicht();
  a.einhaengen();
  const box = a.v.findDayBoxForDate(tag("2026-10-20"));
  assert.equal(String(box.mDate), "2026-10-20");
  a.v.goToDay(tag("2027-03-05"));
  assert.equal(String(a.v.findDayBoxForDate(tag("2027-03-05")).mDate), "2027-03-05");
  assert.equal(a.v.findDayBoxForDate(tag("2026-07-20")), null);
});

const viele = () => [...Array.from({ length: 40 }, (_, i) => termin(`s${i}`, "2026-10-20")),
  ...Array.from({ length: 10 }, (_, i) => termin(`weit${i}`, "2027-02-10")), ...Array.from({ length: 10 }, (_, i) => termin(`nah${i}`, "2026-12-10"))];

test("Mehrwochen-Puffer: wenige Termine sofort; bei vielen zuerst die sichtbaren, die übrigen nach Entfernung in den nächsten Bildern", () => {
  const a = ansicht();
  a.einhaengen();
  a.v.addItems(viele().slice(0, 59));
  assert.equal(a.ruf.termine.length, 59);
  a.v.clearItems();
  a.ruf.termine.length = 0;
  a.v.addItems(viele());
  assert.equal(a.ruf.termine.length, 40);
  assert.ok(a.ruf.termine.every(id => id.startsWith("s")));
  assert.deepEqual(offen(a).map(id => id.replace(/\d/, "")), [...Array(10).fill("nah"), ...Array(10).fill("weit")]);
  a.win.weiter(200);
  assert.equal(a.ruf.termine.length, 60);
  assert.equal(offen(a), null);
});

test("Mehrwochen-Puffer: kommt eine Woche ins Bild, stehen ihre wartenden Termine sofort; Leeren verwirft die Warteschlange", () => {
  const a = ansicht();
  a.einhaengen();
  a.v.addItems(viele());
  const von = tag("2026-12-07").t, bis = tag("2026-12-14").t;
  assert.equal(a.v.__mcPending(von, bis), true);
  a.v.__mcFlush(von, bis);
  assert.equal(a.v.__mcPending(von, bis), false);
  assert.equal(a.ruf.termine.length, 50);
  assert.equal(offen(a).length, 10);
  a.v.clearItems();
  a.win.weiter(200);
  assert.equal(a.ruf.termine.length, 50);
});

test("Mehrwochen-Puffer: gelöschte Termine und Kalender verschwinden auch aus der Warteschlange", () => {
  const a = ansicht();
  a.einhaengen();
  const liste = viele();
  liste.at(-1).calendar = { id: "anderer" };
  a.v.addItems(liste);
  a.v.doRemoveItem(liste.find(i => i.hashId == "nah3"));
  assert.ok(!offen(a).includes("nah3"));
  a.v.removeItemsFromCalendar("k");
  assert.deepEqual(offen(a), ["nah9"]);
  assert.deepEqual(a.ruf.weg, ["nah3", "kalender k"]);
});

test("Mehrwochen-Puffer: der Vorrat füllt einen Neuaufbau sofort; Thunderbird bestätigt ohne Doppelte, Überholtes geht weg", async () => {
  const bleibt = termin("bleibt", "2026-12-10"), alt = termin("alt", "2026-12-11"), fern = termin("fern", "2027-08-01");
  const k = kalender("k", () => [bleibt, alt, fern]);
  const a = ansicht({ kalender: [k] });
  a.einhaengen();
  await ruhe();
  await a.v.__mcPreload();
  assert.equal(k.abfragen, 1);
  assert.equal(a.v.__mcPreload(), null); // Vorrat reicht
  a.v.fertig(); // erste Abfrage der Ansicht zu Ende
  await ruhe();
  a.ruf.termine.length = 0;
  a.v.goToDay(tag("2026-11-05"));
  await ruhe();
  assert.deepEqual(a.ruf.termine, ["bleibt", "alt"]);
  assert.equal(a.v.hasAttribute("mc-mw-wait"), false);
  a.v.addItems([bleibt, termin("neu", "2026-12-12")]);
  assert.deepEqual(a.ruf.termine, ["bleibt", "alt", "neu"]);
  a.v.fertig();
  await ruhe();
  assert.deepEqual(a.ruf.weg, ["alt"]);
});

test("Mehrwochen-Puffer: jede Änderung verwirft den Vorrat ihres Kalenders, auch mitten in der Abfrage; ausgeblendete werden nicht gefragt", async () => {
  let los;
  const k = kalender("k", () => new Promise(r => (los = r))), aus = kalender("aus", () => [], { getProperty: () => false });
  const a = ansicht({ kalender: [k, aus] });
  a.einhaengen();
  const lauf = a.v.__mcPreload();
  assert.equal(a.v.__mcPreload(), lauf); // läuft schon
  const [b] = a.beobachter;
  b.onAddItem({ calendar: k });
  los([termin("x", "2026-10-20")]);
  await lauf;
  const zweiter = a.v.__mcPreload();
  assert.ok(zweiter);
  los([]);
  await zweiter;
  assert.equal(a.v.__mcPreload(), null);
  b.onPropertyChanged(k);
  assert.ok(a.v.__mcPreload());
  assert.deepEqual([k.abfragen, aus.abfragen], [3, 0]);
  los([]);
});

test("Mehrwochen-Puffer: ohne Vorrat bleibt das erste Bild verdeckt, bis alles abgefragt ist, höchstens 500 ms", async () => {
  const a = ansicht({ kalender: [kalender("k", () => [])] });
  a.einhaengen();
  await ruhe();
  assert.equal(a.v.hasAttribute("mc-mw-wait"), true);
  a.v.fertig();
  await ruhe();
  assert.equal(a.v.hasAttribute("mc-mw-wait"), false);
  a.v.goToDay(tag("2027-05-05"));
  await ruhe();
  assert.equal(a.v.hasAttribute("mc-mw-wait"), true);
  a.win.weiter(499);
  assert.equal(a.v.hasAttribute("mc-mw-wait"), true);
  a.win.weiter(1);
  assert.equal(a.v.hasAttribute("mc-mw-wait"), false);
});

test("Mehrwochen-Puffer: der Mini-Kalender bekommt den Monat der Ansicht nicht mehr, andere Ansichten geben ihn weiter", () => {
  const a = ansicht(), bekam = [];
  const mini = a.doc.createElement("div");
  mini.id = "calMinimonth";
  Object.setPrototypeOf(mini, Object.assign(Object.create(Object.getPrototypeOf(mini)), { selectDate: (d, m) => bekam.push(m) }));
  a.doc.body.append(mini);
  let jetzt = a.v;
  a.win.currentView = () => jetzt;
  a.einhaengen();
  mini.selectDate("d", "oktober");
  jetzt = {};
  mini.selectDate("d", "oktober");
  assert.deepEqual(bekam, [undefined, "oktober"]);
  a.zurueck[0]();
  assert.equal(Object.hasOwn(mini, "selectDate"), false);
});

test("Mehrwochen-Puffer: der Rückbau stellt Thunderbirds Ansicht, Zeilen, Bereich und Auswahl wieder her", () => {
  const a = ansicht();
  const vorher = Object.getOwnPropertyNames(a.View.prototype), fn = a.View.prototype.setDateRange;
  a.einhaengen();
  a.v.goToDay(tag("2026-12-24"));
  a.zurueck[0]();
  assert.deepEqual(Object.getOwnPropertyNames(a.View.prototype), vorher);
  assert.equal(a.View.prototype.setDateRange, fn);
  assert.equal(a.koerper.children.length, 6);
  assert.deepEqual([a.sichtbar(), a.geladen(), a.gewaehlt()], ["2026-11-30..2027-01-10", "2026-11-30..2027-01-10", "2026-12-24"]);
  assert.equal(a.v.querySelectorAll("[mc-buffer], .mc-mw-monthlabel, [mc-other]").length, 0);
  assert.equal(a.v.hasAttribute("mc-mw-scroll"), false);
  // (die Tabelle der Tageszellen bleibt liegen, sie gilt nur für genau ihre Zellen)
  assert.deepEqual(Object.keys(a.v).filter(k => k.startsWith("__mc") && a.v[k] && k != "__mcBoxIndex"), []);
  assert.equal(a.beobachter.size, 0);
  assert.deepEqual(a.win.wartend(), []);
});
