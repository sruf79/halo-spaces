// „Diesen und alle folgenden“: splitSeries und untilBefore mit Attrappen für Thunderbirds Datum, Regel und Serie,
// Zeitzone Europe/Vienna (Umstellung 28.3.2027)
process.env.TZ = "Europe/Vienna";
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

class Zeit {
  constructor(date, isDate = false, timezone = "Europe/Vienna") {
    this.date = new Date(date.getTime());
    this.isDate = isDate;
    this.timezone = timezone;
  }
  clone() { return new Zeit(this.date, this.isDate, this.timezone); }
  compare(o) { return Math.sign(this.date - o.date); }
  getInTimezone(z) { const c = this.clone(); c.timezone = z; return c; }
  addDuration(d) {
    if (d == "-P1D") this.date.setDate(this.date.getDate() - 1);
    else if (d == "-PT1S") this.date.setTime(this.date.getTime() - 1000);
    else this.date.setTime(this.date.getTime() + d.ms);
  }
  subtractDate(o) { return dauer(this.date - o.date); }
}
const dauer = ms => ({ ms, get inSeconds() { return this.ms / 1000; }, set inSeconds(n) { this.ms = n * 1000; }, clone() { return dauer(this.ms); } });
const um = (m, d, h = 9, min = 0) => new Zeit(new Date(2027, m - 1, d, h, min));
const tag = (m, d) => new Zeit(new Date(2027, m - 1, d), true);
const s = z => `${z.date.getMonth() + 1}-${z.date.getDate()} ${z.date.getHours()}:${String(z.date.getMinutes()).padStart(2, "0")}:${String(z.date.getSeconds()).padStart(2, "0")}`;

class Regel {
  constructor(o) { Object.assign(this, { isNegative: false, isByCount: false, count: 0, untilDate: null, termine: [] }, o); }
  clone() { return new Regel(this); }
  getOccurrences(start, von, bis) { return this.termine.filter(t => t.compare(von) >= 0 && t.compare(bis) <= 0); } // Ende mitgezählt: die Teilung filtert selbst
  getNextOccurrence(start, nach) { return this.termine.find(t => t.compare(nach) > 0) ?? null; }
}
const zusatz = (date, isNegative = false) => ({ date, isNegative, clone() { return zusatz(date.clone(), isNegative); } });

class Serie {
  constructor(items, exceptions, termine) { Object.assign(this, { items, exceptions, termine }); }
  clone() { return new Serie(this.items.map(i => i.clone()), this.exceptions.map(e => e.clone()), this.termine); }
  getRecurrenceItems() { return this.items; }
  setRecurrenceItems(i) { this.items = i; }
  getExceptionIds() { return this.exceptions.slice(); }
  removeExceptionFor(id) { this.exceptions = this.exceptions.filter(e => e !== id); }
  getOccurrenceDates(von, bis) { return this.termine.filter(t => t.compare(von) >= 0 && t.compare(bis) <= 0); }
}
const termin = (o) => ({
  ...o,
  clone() {
    return termin({ id: this.id, startDate: this.startDate.clone(), endDate: this.endDate.clone(), duration: this.duration, recurrenceInfo: this.recurrenceInfo?.clone() ?? null });
  },
});

function umgebung() {
  const api = lade();
  const { context } = api;
  context.Ci = { calIRecurrenceRule: Regel };
  context.ChromeUtils.importESModule = () => ({ cal: { createDuration: x => x ?? dauer(0), getUUID: () => "neu" } });
  return context;
}

// täglich ab 25.3. 9–10 Uhr
const taeglich = (rule, exceptions = [], extra = []) => {
  const termine = Array.from({ length: 10 }, (_, i) => um(3, 25 + i));
  const r = new Regel({ termine, ...rule });
  return termin({ id: "alt", startDate: um(3, 25), endDate: um(3, 25, 10), duration: null,
    recurrenceInfo: new Serie([r, ...extra], exceptions, termine) });
};

test("untilBefore: mit Uhrzeit eine Sekunde, ganztägig einen Tag vorher; das Vorkommen bleibt unberührt", () => {
  const { untilBefore } = umgebung();
  const a = um(3, 29), b = tag(3, 29);
  assert.equal(s(untilBefore(a)), "3-29 8:59:59");
  assert.equal(s(untilBefore(b)), "3-28 0:00:00");
  assert.equal(s(a), "3-29 9:00:00");
  assert.equal(s(b), "3-29 0:00:00");
});

test("splitSeries: am ersten Vorkommen oder ohne Serie nichts zu teilen", () => {
  const { splitSeries } = umgebung();
  const p = taeglich({ isByCount: true, count: 10 });
  assert.equal(splitSeries(p, um(3, 25)), null);
  assert.equal(splitSeries(termin({ id: "x", startDate: um(3, 25), recurrenceInfo: null }), um(3, 29)), null);
  assert.equal(splitSeries(p, null), null);
});

test("splitSeries: Regel mit Zahl – vorn UNTIL statt Zahl, hinten die restliche Zahl; über die Umstellung bleibt 9–10 Uhr", () => {
  const { splitSeries } = umgebung();
  const p = taeglich({ isByCount: true, count: 10 });
  const { head, tail } = splitSeries(p, um(3, 29));
  const [h] = head.recurrenceInfo.items, [t] = tail.recurrenceInfo.items;
  assert.equal(head.id, "alt");
  assert.equal(h.count, 0);
  assert.equal(s(h.untilDate), "3-29 8:59:59");
  assert.equal(tail.id, "neu");
  assert.equal(t.count, 6);
  assert.equal(s(tail.startDate), "3-29 9:00:00");
  assert.equal(s(tail.endDate), "3-29 10:00:00");
  // die Serie selbst bleibt unverändert
  assert.equal(p.recurrenceInfo.items[0].count, 10);
  assert.equal(p.id, "alt");
});

test("splitSeries: Regel mit Ende – nur ein späteres Ende wird gekürzt; verneinte Regel bleibt", () => {
  const { splitSeries } = umgebung();
  const frueh = splitSeries(taeglich({ untilDate: um(3, 27) }, [], [zusatz(um(4, 5))]), um(3, 29));
  assert.equal(s(frueh.head.recurrenceInfo.items[0].untilDate), "3-27 9:00:00");
  const offen = splitSeries(taeglich({}, [], [new Regel({ isNegative: true })]), um(3, 29));
  assert.equal(s(offen.head.recurrenceInfo.items[0].untilDate), "3-29 8:59:59");
  assert.equal(offen.head.recurrenceInfo.items[1].untilDate, null);
  assert.equal(offen.tail.recurrenceInfo.items[0].untilDate, null);
});

test("splitSeries: COUNT schon vorbei, späterer Zusatztermin – vorn keine Verlängerung durch UNTIL, hinten nur der Zusatztermin", () => {
  const { splitSeries } = umgebung();
  const termine = [um(3, 25), um(3, 26), um(3, 27)];
  const p = termin({ id: "alt", startDate: um(3, 25), endDate: um(3, 25, 10), duration: null,
    recurrenceInfo: new Serie([new Regel({ isByCount: true, count: 3, termine }), zusatz(um(4, 5))], [], [...termine, um(4, 5)]) });
  const { head, tail } = splitSeries(p, um(4, 5));
  assert.equal(head.recurrenceInfo.items.length, 1);
  assert.equal(head.recurrenceInfo.items[0].count, 3);
  assert.equal(head.recurrenceInfo.items[0].untilDate, null);
  assert.equal(tail.recurrenceInfo.items.length, 1);
  assert.equal(s(tail.recurrenceInfo.items[0].date), "4-5 9:00:00");
});

test("splitSeries: geänderte Vorkommen und Ausnahmedaten landen nur auf ihrer Seite", () => {
  const { splitSeries } = umgebung();
  const p = taeglich({ isByCount: true, count: 10 }, [um(3, 26), um(3, 29), um(4, 1)], [zusatz(um(3, 27), true), zusatz(um(3, 30), true)]);
  const { head, tail } = splitSeries(p, um(3, 29));
  assert.deepEqual(head.recurrenceInfo.exceptions.map(s), ["3-26 9:00:00"]);
  assert.deepEqual(tail.recurrenceInfo.exceptions.map(s), ["3-29 9:00:00", "4-1 9:00:00"]);
  assert.deepEqual([...tail.recurrenceInfo.items].slice(1).map(i => s(i.date)), ["3-30 9:00:00"]);
  assert.deepEqual([...head.recurrenceInfo.items].slice(1).map(i => s(i.date)), ["3-27 9:00:00", "3-30 9:00:00"]); // Ausnahmedaten bleiben vorn alle
});

test("splitSeries: ganztägig – vorn bis zum Vortag, hinten ein Tag lang ab dem Vorkommen, auch am Tag der Umstellung", () => {
  const { splitSeries } = umgebung();
  const termine = [tag(3, 27), tag(3, 28), tag(3, 29)];
  const p = termin({ id: "alt", startDate: tag(3, 27), endDate: tag(3, 28), duration: null,
    recurrenceInfo: new Serie([new Regel({ termine })], [], termine) });
  const { head, tail } = splitSeries(p, tag(3, 28));
  assert.equal(s(head.recurrenceInfo.items[0].untilDate), "3-27 0:00:00");
  assert.equal(tail.startDate.isDate, true);
  assert.equal(s(tail.startDate), "3-28 0:00:00");
  // Dauer kommt hier als 24 Stunden aus subtractDate; Thunderbirds echte Dauer „P1D“ prüft die Attrappe nicht
  assert.equal(tail.endDate.date - tail.startDate.date, 86400000);
});

test("splitSeries: am letzten Vorkommen bleibt hinten genau eines", () => {
  const { splitSeries } = umgebung();
  const { tail } = splitSeries(taeglich({ isByCount: true, count: 10 }), um(4, 3));
  assert.equal(tail.recurrenceInfo.items[0].count, 1);
});
