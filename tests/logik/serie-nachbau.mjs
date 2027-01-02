// Serie als Nachbau von Thunderbirds CalEvent/CalRecurrenceInfo/CalRecurrenceRule (derselbe wie in serie-teilen.test.mjs,
// dazu Vergleich und Übernahme geänderter Einzeltermine), für kalender-serie-abgleich.test.mjs
import assert from "node:assert/strict";

export const H = 3600000, TAG = 24 * H;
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
export const dauer = ms => ({
  ms,
  get inSeconds() { return this.ms / 1000; },
  set inSeconds(n) { this.ms = n * 1000; },
  clone() { return dauer(this.ms); },
});
// „2027-01-18 09:00“ oder „2027-01-18“ (ganztägig)
export function zeit(text, zone = "Wien") {
  const [tag, uhr] = text.split(" ");
  return new Zeit(Date.parse(`${tag}T${uhr ?? "00:00"}:00Z`), uhr ? zone : "floating", !uhr);
}

const TAGE = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
export class Regel {
  constructor(r) {
    Object.assign(this, { freq: "WEEKLY", interval: 1, byday: null, zahl: null, ende: null, isNegative: false }, r);
  }
  clone() { return new Regel({ ...this, ende: this.ende?.clone() ?? null }); }
  get isByCount() { return this.zahl !== null; }
  get icalString() { return ["RRULE", this.freq, this.interval, this.byday ?? "", this.zahl ?? "", this.ende?.utc ?? ""].join(";"); }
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
export class Einzeldatum {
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
  // geänderter Einzeltermin als eigener Termin, so weit changesElsewhere() und withChanges() ihn brauchen
  getExceptionFor(rid) {
    const a = this.ausnahmen.get(rid.utc);
    const als = ({ rid: recurrenceId, start, title }) => ({ recurrenceId, start, title, icalString: `${start.utc} ${title}`,
      clone() { return als({ rid: this.recurrenceId.clone(), start: this.start.clone(), title: this.title }); } });
    return a ? als(a) : null;
  }
  modifyException(ex) { this.ausnahmen.set(ex.recurrenceId.utc, { rid: ex.recurrenceId, start: ex.start, title: ex.title }); }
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
export function serie([start, ende], regel, { rdate = [], exdate = [], anders = [], zone } = {}) {
  const z = t => zeit(t, zone);
  const items = [...[regel ?? []].flat().map(r => new Regel({ ...r, ende: r.ende ? zeit(r.ende, "UTC") : null })),
    ...rdate.map(t => new Einzeldatum(z(t), false)), ...exdate.map(t => new Einzeldatum(z(t), true))];
  const ausnahmen = new Map(anders.map(([rid, neu, title]) => [z(rid).utc, { rid: z(rid), start: z(neu), title }]));
  return new Termin({ start: z(start), endDate: z(ende), ri: new Wiederholung(items, ausnahmen) });
}
