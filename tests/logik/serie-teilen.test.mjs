// „Dieses und alle zukünftigen“: splitSeries() teilt eine Serie am gewählten Vorkommen. Ohne Bearbeitung müssen der
// vordere Teil (head) und die neue Serie (tail) zusammen genau die Termine ergeben, die vorher da waren.
// Die Serie ist ein Nachbau von Thunderbirds CalEvent/CalRecurrenceInfo/CalRecurrenceRule, so weit splitSeries() ihn
// braucht (Zeiten in 2027; täglich und wöchentlich mit INTERVAL, BYDAY, COUNT, UNTIL; RDATE, EXDATE, geänderte Termine)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const H = 3600000, TAG = 24 * H;
const zwei = n => String(n).padStart(2, "0");

// Abstand zu UTC; „Wien“ mit Sommerzeit 2027 (28.3. bis 31.10., jeweils 01:00 UTC)
function versatz(zone, wand) {
  if (zone != "Wien") {
    return 0;
  }
  const utc = wand - H;
  return utc >= Date.UTC(2027, 2, 28, 1) && utc < Date.UTC(2027, 9, 31, 1) ? 2 * H : H;
}

// Zeitpunkt wie CalDateTime: wand = Uhrzeit der Zone als Zahl
class Zeit {
  constructor(wand, timezone, isDate) {
    Object.assign(this, { wand, timezone, ganztag: isDate });
  }
  get isDate() { return this.ganztag; }
  set isDate(v) {
    this.ganztag = v;
    if (v) {
      this.wand = Math.floor(this.wand / TAG) * TAG;
    }
  }
  get utc() { return this.wand - (this.isDate ? 0 : versatz(this.timezone, this.wand)); }
  clone() { return new Zeit(this.wand, this.timezone, this.isDate); }
  getInTimezone(z) {
    if (this.isDate || z == "floating" || this.timezone == "floating") {
      return new Zeit(this.wand, z, this.isDate);
    }
    const wand = [2 * H, H, 0].map(v => this.utc + v).find(w => w - versatz(z, w) == this.utc);
    return new Zeit(wand, z, false);
  }
  // wie Thunderbird auf der Uhr der Zone gerechnet, nicht in verstrichener Zeit
  addDuration(d) { this.wand += d.ms; }
  // wie Thunderbird in verstrichener Zeit
  subtractDate(o) { return dauer(this.utc - o.utc); }
  // ist eine Seite ein reines Datum, zählt nur der Tag
  compare(o) {
    if (this.isDate || o.isDate) {
      const tag = z => Math.floor(z.wand / TAG);
      return Math.sign(tag(this) - tag(o.getInTimezone(this.timezone)));
    }
    return Math.sign(this.utc - o.utc);
  }
  get text() {
    const d = new Date(this.wand);
    return `${zwei(d.getUTCDate())}.${d.getUTCMonth() + 1}.` + (this.isDate ? "" : ` ${zwei(d.getUTCHours())}:${zwei(d.getUTCMinutes())}`);
  }
}
const dauer = ms => ({
  ms,
  get inSeconds() { return this.ms / 1000; },
  set inSeconds(n) { this.ms = n * 1000; },
  clone() { return dauer(this.ms); },
});
// „2027-01-18 09:00“ oder „2027-01-18“ (ganztägig)
function zeit(text, zone = "Wien") {
  const [tag, uhr] = text.split(" ");
  return new Zeit(Date.parse(`${tag}T${uhr ?? "00:00"}:00Z`), uhr ? zone : "floating", !uhr);
}

const TAGE = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
class Regel {
  constructor(r) {
    Object.assign(this, { freq: "WEEKLY", interval: 1, byday: null, zahl: null, ende: null, isNegative: false }, r);
  }
  clone() { return new Regel({ ...this, ende: this.ende?.clone() ?? null }); }
  get isByCount() { return this.zahl !== null; }
  get count() { return this.zahl; }
  set count(n) { this.zahl = n > 0 ? n : null; }
  get untilDate() { return this.ende?.clone() ?? null; }
  set untilDate(z) { this.ende = z.isDate ? z.clone() : z.getInTimezone("UTC"); }
  getOccurrences(start, von, bis) {
    const out = [], ersterTag = Math.floor(start.wand / TAG);
    const montag = ersterTag - (new Date(start.wand).getUTCDay() + 6) % 7;
    const tage = this.byday ?? [TAGE[new Date(start.wand).getUTCDay()]];
    for (let i = 0, n = 0; i < 400 && (!this.isByCount || n < this.zahl); i++) {
      const d = start.clone();
      d.wand += i * TAG;
      const passt = this.freq == "DAILY" ? i % this.interval == 0
        : Math.floor((ersterTag + i - montag) / 7) % this.interval == 0 && tage.includes(TAGE[new Date(d.wand).getUTCDay()]);
      if (!passt) {
        continue;
      }
      // ein Ende als reines Datum liegt am Tagesbeginn
      if (this.ende && d.utc > this.ende.utc || d.compare(bis) >= 0) {
        break;
      }
      n++;
      if (d.compare(von) >= 0) {
        out.push(d);
      }
    }
    return out;
  }
  // splitSeries() fragt es heute nicht; der Weg zur Korrektur am Zusatztermin braucht es
  getNextOccurrence(start, nach) {
    const bis = nach.clone();
    bis.wand += 60 * TAG;
    return this.getOccurrences(start, start, bis).find(d => d.compare(nach) > 0) ?? null;
  }
}
class Einzeldatum {
  constructor(date, isNegative) { Object.assign(this, { date, isNegative }); }
  clone() { return new Einzeldatum(this.date.clone(), this.isNegative); }
}

class Wiederholung {
  constructor(items, ausnahmen = new Map()) { Object.assign(this, { items, ausnahmen, item: null }); }
  clone() { return new Wiederholung(this.items.map(r => r.clone()), new Map(this.ausnahmen)); }
  getRecurrenceItems() { return this.items; }
  setRecurrenceItems(items) { this.items = items; }
  getExceptionIds() { return [...this.ausnahmen.values()].map(a => a.rid); }
  removeExceptionFor(rid) { this.ausnahmen.delete(rid.utc); }
  // Der Beginn zählt immer als Termin; geänderte Termine zählen mit ihrem neuen Beginn
  vorkommen(von, bis) {
    const { startDate, title, duration } = this.item;
    const ids = new Map();
    const dazu = d => d.compare(bis) < 0 && ids.set(d.utc, d);
    dazu(startDate);
    const regel = this.items.find(r => r instanceof Regel); // nur die erste, wie Thunderbird (MAX_RULES)
    for (const r of this.items) {
      if (r instanceof Regel && r != regel) {
        continue;
      }
      if (r instanceof Regel) {
        r.getOccurrences(startDate, startDate, bis).forEach(dazu);
      } else if (!r.isNegative) {
        dazu(r.date);
      }
    }
    for (const r of this.items.filter(x => x.isNegative)) {
      for (const [k, d] of ids) {
        if (r.date.isDate ? r.date.compare(d) == 0 : r.date.utc == k) {
          ids.delete(k);
        }
      }
    }
    const aus = [...this.ausnahmen.values()].filter(a => a.start.compare(bis) < 0);
    for (const k of this.ausnahmen.keys()) {
      ids.delete(k);
    }
    const ende = d => {
      const e = d.clone();
      e.addDuration(duration);
      return e;
    };
    return [...[...ids.values()].map(start => ({ start, title })), ...aus]
      .map(v => ({ ...v, ende: ende(v.start) }))
      .filter(v => v.ende.compare(von) > 0)
      .sort((a, b) => a.start.utc - b.start.utc);
  }
  getOccurrenceDates(von, bis) { return this.vorkommen(von, bis).map(v => v.start); }
}

class Termin {
  constructor({ id = "alt", title = "Termin", start, endDate, ri }) {
    Object.assign(this, { id, title, start, endDate });
    this.recurrenceInfo = ri;
  }
  get recurrenceInfo() { return this.ri; }
  set recurrenceInfo(ri) {
    this.ri = ri;
    if (ri) {
      ri.item = this;
    }
  }
  get startDate() { return this.start; }
  set startDate(z) {
    assert.equal(this.ri, null, "Beginn nur ohne Wiederholung setzen: Thunderbird verschiebt sonst Regeln und Ausnahmen mit");
    this.start = z;
  }
  get duration() { return this.endDate.subtractDate(this.startDate); }
  clone() { return new Termin({ ...this, start: this.start.clone(), endDate: this.endDate.clone(), ri: this.ri.clone() }); }
}

// Serie: [Beginn, Ende], Regel (oder null, oder mehrere), Zusatztermine, Ausnahmedaten, geänderte Termine [Platz, neuer Beginn, Titel]
function serie([start, ende], regel, { rdate = [], exdate = [], anders = [], zone } = {}) {
  const z = t => zeit(t, zone);
  const items = [...[regel ?? []].flat().map(r => new Regel({ ...r, ende: r.ende ? zeit(r.ende, "UTC") : null })),
    ...rdate.map(t => new Einzeldatum(z(t), false)), ...exdate.map(t => new Einzeldatum(z(t), true))];
  const ausnahmen = new Map(anders.map(([rid, neu, title]) => [z(rid).utc, { rid: z(rid), start: z(neu), title }]));
  return new Termin({ start: z(start), endDate: z(ende), ri: new Wiederholung(items, ausnahmen) });
}

const { context } = lade();
context.ChromeUtils.importESModule = () => ({
  cal: { createDuration: s => dauer(s === undefined ? 0 : s == "-P1D" ? -TAG : s == "-PT1S" ? -1000 : NaN), getUUID: () => "neu" },
});
context.Ci.calIRecurrenceRule = Regel;

const liste = (item, bis = "2027-03-01") => item.recurrenceInfo.vorkommen(zeit("2026-12-01"), zeit(bis))
  .map(v => v.start.text + (v.title == "Termin" ? "" : ` ${v.title}`));
const mitEnde = (item, bis) => item.recurrenceInfo.vorkommen(zeit("2026-12-01"), zeit(bis)).map(v => `${v.start.text} bis ${v.ende.text}`);
// teilen; ausserhalb von bekannterFehler() aufrufen, damit ein Absturz nicht als „Fehler besteht noch“ durchgeht
function teile(item, rid, zone) {
  const vorher = liste(item);
  const split = context.splitSeries(item, zeit(rid, zone));
  assert.deepEqual(liste(item), vorher, "die bisherige Serie selbst bleibt unberührt");
  return split && { ...split, vorher, head_: liste(split.head), tail_: liste(split.tail) };
}
const NEUN = ["2027-01-04 09:00", "2027-01-04 10:00"]; // ein Montag

// ---- Regeln, Anzahl, Ende ----

test("Serie teilen: wöchentlich ohne Ende – vorn bis vor den Termin, ab ihm eine neue Serie", () => {
  const t = teile(serie(NEUN, {}), "2027-01-18 09:00");
  assert.deepEqual(t.head_, ["04.1. 09:00", "11.1. 09:00"]);
  assert.deepEqual(t.tail_.slice(0, 2), ["18.1. 09:00", "25.1. 09:00"]);
  assert.deepEqual([...t.head_, ...t.tail_], t.vorher);
  assert.equal(t.head.id, "alt");
  assert.equal(t.tail.id, "neu");
});

test("Serie teilen: am ersten Termin (auch wenn nur gelöschte davor liegen) gilt die ganze Serie", () => {
  assert.equal(teile(serie(NEUN, {}), "2027-01-04 09:00"), null);
  assert.equal(teile(serie(NEUN, { zahl: 4 }, { exdate: ["2027-01-04 09:00"] }), "2027-01-11 09:00"), null);
});

for (const [name, item, rid] of [
  ["Anzahl", () => serie(NEUN, { zahl: 5 }), "2027-01-18 09:00"],
  ["Anzahl, am letzten Termin", () => serie(NEUN, { zahl: 3 }), "2027-01-18 09:00"],
  ["Anzahl, jede zweite Woche an drei Tagen", () => serie(NEUN, { interval: 2, byday: ["MO", "WE", "SU"], zahl: 9 }), "2027-01-10 09:00"],
  ["Anzahl, der Beginn passt nicht zur Regel", () => serie(["2027-01-05 09:00", "2027-01-05 10:00"], { byday: ["MO"], zahl: 4 }), "2027-01-18 09:00"],
  ["Ende genau am gewählten Termin", () => serie(NEUN, { ende: "2027-01-18 08:00" }), "2027-01-18 09:00"],
  ["Ende später", () => serie(NEUN, { ende: "2027-02-08 08:00" }), "2027-01-18 09:00"],
  ["Ende als reines Datum", () => serie(NEUN, { ende: "2027-01-26" }), "2027-01-18 09:00"],
  ["ganztägig mit Anzahl", () => serie(["2027-01-04", "2027-01-05"], { freq: "DAILY", zahl: 6 }), "2027-01-07"],
  ["ganztägig mit Ende", () => serie(["2027-01-04", "2027-01-05"], { freq: "DAILY", ende: "2027-01-09" }), "2027-01-07"],
  ["gelöschte Termine davor und danach zählen in der Anzahl mit",
    () => serie(NEUN, { zahl: 6 }, { exdate: ["2027-01-11 09:00", "2027-01-25 09:00"] }), "2027-01-18 09:00"],
  ["gelöschte Termine als reines Datum", () => serie(NEUN, { zahl: 6 }, { exdate: ["2027-01-11", "2027-01-25"] }), "2027-01-18 09:00"],
  ["Zusatztermine davor und danach, am Regeltermin geteilt",
    () => serie(NEUN, { zahl: 5 }, { rdate: ["2027-01-07 18:00", "2027-01-21 18:00"] }), "2027-01-18 09:00"],
  ["nur Zusatztermine, keine Regel", () => serie(NEUN, null, { rdate: ["2027-01-07 18:00", "2027-01-21 18:00"] }), "2027-01-07 18:00"],
  ["Zusatztermin nach dem letzten der Anzahl",
    () => serie(NEUN, { zahl: 3 }, { rdate: ["2027-01-21 18:00", "2027-01-28 18:00"] }), "2027-01-21 18:00"],
  ["Zusatztermin nach dem Ende",
    () => serie(NEUN, { ende: "2027-01-18 08:00" }, { rdate: ["2027-01-21 18:00", "2027-01-28 18:00"] }), "2027-01-21 18:00"],
]) {
  test(`Serie teilen: ${name} – beide Teile zusammen ergeben die Termine von vorher, keiner doppelt`, () => {
    const t = teile(item(), rid);
    assert.ok(t.head_.length && t.tail_.length);
    assert.deepEqual([...t.head_, ...t.tail_], t.vorher);
    assert.equal(t.tail_[0], zeit(rid).text, "die neue Serie beginnt am gewählten Termin");
  });
}

test("Serie teilen: die Anzahl der neuen Serie ist um die gewesenen Termine kürzer, die alte endet über ein Datum", () => {
  const t = teile(serie(NEUN, { zahl: 5 }), "2027-01-18 09:00");
  assert.equal(t.tail.recurrenceInfo.getRecurrenceItems()[0].count, 3);
  const vorn = t.head.recurrenceInfo.getRecurrenceItems()[0];
  assert.equal(vorn.isByCount, false);
  assert.equal(vorn.untilDate.utc, zeit("2027-01-18 09:00").utc - 1000);
});

// ---- geänderte Einzeltermine ----

test("Serie teilen: geänderte Termine gehen mit ihrem ursprünglichen Platz in den richtigen Teil, auch über die Teilung verschoben", () => {
  const nah = teile(serie(NEUN, { zahl: 5 }, {
    anders: [["2027-01-11 09:00", "2027-01-12 11:00", "A"], ["2027-01-25 09:00", "2027-01-26 11:00", "C"]] }), "2027-01-18 09:00");
  assert.deepEqual(nah.head_, ["04.1. 09:00", "12.1. 11:00 A"]);
  assert.deepEqual(nah.tail_, ["18.1. 09:00", "26.1. 11:00 C", "01.2. 09:00"]);
  const quer = teile(serie(NEUN, { zahl: 5 }, {
    anders: [["2027-01-11 09:00", "2027-01-22 11:00", "A"], ["2027-01-25 09:00", "2027-01-14 11:00", "C"]] }), "2027-01-18 09:00");
  assert.deepEqual(quer.head_, ["04.1. 09:00", "22.1. 11:00 A"]);
  assert.deepEqual(quer.tail_, ["14.1. 11:00 C", "18.1. 09:00", "01.2. 09:00"]);
});

// ---- Zeitzone und Sommerzeit ----

test("Serie teilen: über die Umstellung auf Sommerzeit bleibt die Uhrzeit, auch wenn die Kennung des Termins in UTC steht", () => {
  for (const [rid, zone] of [["2027-03-29 09:00", "Wien"], ["2027-03-29 07:00", "UTC"]]) {
    const s = serie(["2027-03-15 09:00", "2027-03-15 10:00"], { zahl: 5 });
    const t = teile(s, rid, zone);
    assert.deepEqual(liste(t.head, "2027-06-01"), ["15.3. 09:00", "22.3. 09:00"]);
    assert.deepEqual(liste(t.tail, "2027-06-01"), ["29.3. 09:00", "05.4. 09:00", "12.4. 09:00"]);
    assert.equal(t.tail.startDate.timezone, "Wien");
  }
});

test("Serie teilen: kurz nach Mitternacht, Kennung in UTC am Vortag – Wochentage und Anzahl stimmen", () => {
  const t = teile(serie(["2027-01-04 00:30", "2027-01-04 01:30"], { byday: ["MO", "WE"], zahl: 6 }), "2027-01-12 23:30", "UTC");
  assert.deepEqual(t.head_, ["04.1. 00:30", "06.1. 00:30", "11.1. 00:30"]);
  assert.deepEqual(t.tail_, ["13.1. 00:30", "18.1. 00:30", "20.1. 00:30"]);
});

test("Serie teilen: ohne Zeitzone (schwebend) bleibt die neue Serie schwebend", () => {
  const t = teile(serie(NEUN, { zahl: 4 }, { zone: "floating" }), "2027-01-18 09:00", "floating");
  assert.deepEqual([...t.head_, ...t.tail_], t.vorher);
  assert.equal(t.tail.startDate.timezone, "floating");
});

// Thunderbird liest die Dauer in verstrichener Zeit zurück: Auf der Uhr addiert wäre die neue Serie, geteilt am Termin
// über die Umstellung, an jedem Tag eine Stunde kürzer (März) bzw. länger (Oktober)
for (const [name, start, ende, rid, bis] of [
  ["März", "2027-03-25 23:00", "2027-03-26 07:00", "2027-03-27 23:00", "2027-04-15"],
  ["Oktober", "2027-10-28 23:00", "2027-10-29 07:00", "2027-10-30 23:00", "2027-11-15"],
]) {
  test(`Serie teilen: nachts 23 bis 7 Uhr, geteilt in der Nacht der Zeitumstellung (${name}) – die folgenden Nächte enden weiter um 7 Uhr`, () => {
    const s = serie([start, ende], { freq: "DAILY", zahl: 6 });
    const t = teile(s, rid);
    const spaeter = item => mitEnde(item, bis).slice(-3); // die Nächte nach der Umstellung
    assert.deepEqual(spaeter(t.tail), spaeter(s));
  });
}

// ---- Zusatztermin einer weiterlaufenden Serie ----

const ZUSATZ = { rdate: ["2027-01-21 18:00"] }; // ein Donnerstag

test("Serie teilen: am Zusatztermin – der vordere Teil stimmt („alle zukünftigen löschen“ braucht nur ihn)", () => {
  for (const regel of [{}, { zahl: 5 }, { byday: ["MO"] }]) {
    assert.deepEqual(teile(serie(NEUN, regel, ZUSATZ), "2027-01-21 18:00").head_, ["04.1. 09:00", "11.1. 09:00", "18.1. 09:00"]);
  }
});

// Begänne der neue Teil am Zusatztermin, nähme die Regel Uhrzeit, Wochentag, Wochentakt und Anzahl von dort
for (const [name, regel, rid, mehr] of [
  ["wöchentlich ohne Ende", {}],
  ["mit festem Wochentag", { byday: ["MO"] }],
  ["mit Anzahl", { zahl: 5 }],
  ["jede zweite Woche", { interval: 2, byday: ["MO"] }, "2027-01-28 18:00"],
  ["jede zweite Woche, in der Woche ohne Termin", { interval: 2 }],
  ["Ende später", { ende: "2027-02-08 08:00" }],
  ["der nächste Regeltermin ist gelöscht", { zahl: 5 }, null, { exdate: ["2027-01-25 09:00"] }],
  ["der nächste Regeltermin ist geändert", { zahl: 5 }, null, { anders: [["2027-01-25 09:00", "2027-01-26 11:00", "A"]] }],
  ["der Zusatztermin liegt auf einem Regeltermin", { zahl: 5 }, "2027-01-18 09:00"],
]) {
  const wann = rid ?? "2027-01-21 18:00";
  test(`Serie teilen: am Zusatztermin (${name}) – die folgenden Regeltermine bleiben an Tag und Uhrzeit`, () => {
    const t = teile(serie(NEUN, regel, { rdate: [wann], ...mehr }), wann);
    assert.deepEqual([...t.head_, ...t.tail_], t.vorher);
  });
}

// Zusatztermin und Zeitumstellung zusammen: Der neue Teil (oder der vordere) beginnt in der Nacht der Umstellung
for (const [name, start, ende, regel, rdate, rid, bis] of [
  ["der nächste Regeltermin liegt in der Nacht der Umstellung (März)", "2027-03-13 23:00", "2027-03-14 07:00",
    { zahl: 5 }, ["2027-03-25 18:00"], "2027-03-25 18:00", "2027-05-01"],
  ["der nächste Regeltermin liegt in der Nacht der Umstellung (Oktober)", "2027-10-16 23:00", "2027-10-17 07:00",
    { zahl: 5 }, ["2027-10-28 18:00"], "2027-10-28 18:00", "2027-12-01"],
  ["er selbst liegt in der Nacht der Umstellung, kein Regeltermin mehr", "2027-03-08 23:00", "2027-03-09 07:00",
    { zahl: 2 }, ["2027-03-27 23:00", "2027-04-01 23:00"], "2027-03-27 23:00", "2027-05-01"],
]) {
  test(`Serie teilen: am Zusatztermin, ${name} – Beginn und Ende aller Termine bleiben`, () => {
    const s = serie([start, ende], regel, { rdate });
    const t = teile(s, rid);
    assert.deepEqual([...mitEnde(t.head, bis), ...mitEnde(t.tail, bis)], mitEnde(s, bis));
  });
}

// Eine zweite Regel wertet Thunderbird nicht aus; sie darf den Beginn des neuen Teils nicht bestimmen
{
  const wann = "2027-01-20 18:00"; // Mittwoch; die zweite Regel träfe schon am Donnerstag
  test("Serie teilen: am Zusatztermin, zwei Regeln – der neue Teil beginnt am nächsten Termin der ersten", () => {
    const t = teile(serie(NEUN, [{ zahl: 5 }, { byday: ["TH"] }], { rdate: [wann] }), wann);
    assert.deepEqual([...t.head_, ...t.tail_], t.vorher);
  });
}

// Nach dem letzten Regeltermin bleiben nur Zusatztermine. Liefen die Regeln im neuen Teil weiter, zählte die erste vom
// Zusatztermin neu (auch „alle 3 Monate am ersten Montag“ mit Ende), oder statt der abgelaufenen ersten gälte die zweite
for (const [name, regel, mehr] of [
  ["zwei Regeln, die erste mit Anzahl", [{ zahl: 3 }, { byday: ["TH"] }]],
  ["jede sechste Woche an zwei Tagen mit Ende", { interval: 6, byday: ["MO", "FR"], ende: "2027-02-12 08:00" }],
  ["ebenso, der folgende Zusatztermin ist gelöscht", { interval: 6, byday: ["MO", "FR"], ende: "2027-02-12 08:00" },
    { exdate: ["2027-01-28 18:00"] }],
  ["ebenso, der gewählte Zusatztermin ist geändert", { interval: 6, byday: ["MO", "FR"], ende: "2027-02-12 08:00" },
    { anders: [["2027-01-26 18:00", "2027-01-27 20:00", "A"]] }],
]) {
  const t = teile(serie(NEUN, regel, { rdate: ["2027-01-26 18:00", "2027-01-28 18:00"], ...mehr }), "2027-01-26 18:00");
  bekannterFehler(`Serie teilen: am Zusatztermin nach dem letzten Regeltermin (${name}) – kein Termin kommt dazu`, () => {
    assert.deepEqual([...t.head_, ...t.tail_], t.vorher);
  });
}

// ---- weitere offene Fehler ----

{
  // Der Dialog zeigt den neuen Teil (Platz und Titel der Serie), der angeklickte Termin behält aber seine Ausnahme
  const t = teile(serie(NEUN, { zahl: 5 }, { anders: [["2027-01-18 09:00", "2027-01-19 11:00", "A"]] }), "2027-01-18 09:00");
  t.tail.title = "Neu";
  const nachher = liste(t.tail);
  bekannterFehler("Serie teilen: am selbst geänderten Termin – eine Änderung an „diesem und allen zukünftigen“ gilt auch für ihn", () => {
    assert.ok(nachher.every(z => z.endsWith("Neu")), nachher.join(", "));
  });
}

{
  // „alle zukünftigen löschen“ behält nur den vorderen Teil: der frühere Termin muss darin stehen, der Beginn nicht mehr
  const davor = { rdate: ["2027-01-02 18:00", "2027-01-03 18:00"] };
  for (const [name, regel, mehr, rid, head] of [
    ["am Serienbeginn", { zahl: 5 }, davor, "2027-01-04 09:00", ["02.1. 18:00", "03.1. 18:00"]],
    ["am Serienbeginn, täglich ohne Ende", { freq: "DAILY" }, davor, "2027-01-04 09:00", ["02.1. 18:00", "03.1. 18:00"]],
    ["am zweiten Zusatztermin", { zahl: 5 }, davor, "2027-01-03 18:00", ["02.1. 18:00"]],
    ["am Serienbeginn, früher Zusatztermin geändert", { zahl: 5 },
      { ...davor, anders: [["2027-01-02 18:00", "2027-01-02 20:00", "A"]] }, "2027-01-04 09:00", ["02.1. 20:00 A", "03.1. 18:00"]],
    ["am zweiten Regeltermin", { zahl: 5 }, davor, "2027-01-11 09:00", ["02.1. 18:00", "03.1. 18:00", "04.1. 09:00"]],
  ]) {
    test(`Serie teilen: Zusatztermine vor dem Serienbeginn, ${name} – sie bleiben im vorderen Teil, kein Termin fehlt oder steht doppelt`, () => {
      const t = teile(serie(NEUN, regel, mehr), rid);
      assert.deepEqual(t?.head_, head);
      assert.deepEqual([...t.head_, ...t.tail_], t.vorher);
    });
  }
  test("Serie teilen: am ersten Zusatztermin vor dem Serienbeginn, oder wenn die davor gelöscht sind, gilt die ganze Serie", () => {
    assert.equal(teile(serie(NEUN, { zahl: 5 }, davor), "2027-01-02 18:00"), null);
    assert.equal(teile(serie(NEUN, { zahl: 5 }, { ...davor, exdate: davor.rdate }), "2027-01-04 09:00"), null);
  });
}
