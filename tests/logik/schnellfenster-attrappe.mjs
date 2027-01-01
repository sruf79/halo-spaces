// Schnellfenster „New Event“ als Ganzes für die Logik-Tests: openQuickCreate() läuft unverändert mit kleinem DOM und
// Attrappen für Thunderbirds Kalender. Der Test stellt Uhr, Zone des Rechners und Zone von Thunderbird, ändert Felder wie
// der Nutzer (über die Eingabehilfen für Datum und Uhrzeit), schließt das Fenster und liest, was gespeichert würde.
// Nichts wird wirklich gespeichert oder verschickt: doTransaction sammelt nur die Aufrufe
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster } from "./minidom.mjs";

const zwei = n => String(n).padStart(2, "0");
const felder = (tzid, ms) => {
  const p = {};
  for (const x of new Intl.DateTimeFormat("en-US", { timeZone: tzid, hourCycle: "h23", year: "numeric", month: "numeric",
    day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(ms)) {
    p[x.type] = +x.value;
  }
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
};
export const zone = tzid => ({ tzid, displayName: tzid });
export const UTC = zone("UTC");

// Zeitangabe wie CalDateTime: Felder der Zone; eine doppelte Stunde ist die zweite, eine ausfallende rückt eine Stunde weiter
export class Zeit {
  constructor(wand, timezone, ganztag = false) { Object.assign(this, { wand, timezone, ganztag }); }
  get isDate() { return this.ganztag; }
  set isDate(v) {
    this.ganztag = v;
    if (v) this.wand = Math.floor(this.wand / 86400000) * 86400000;
  }
  get ms() {
    const ab = [-86400000, 86400000].map(d => felder(this.timezone.tzid, this.wand + d) - (this.wand + d));
    const treffer = ab.map(a => this.wand - a).filter(t => felder(this.timezone.tzid, t) == this.wand);
    return treffer.length ? Math.max(...treffer) : this.wand - ab[0];
  }
  clone() { return new Zeit(this.wand, this.timezone, this.ganztag); }
  getInTimezone(z) { return this.ganztag ? this.clone() : new Zeit(felder(z.tzid, this.ms), z); }
  resetTo(y, m, d, h, min, s, z) { Object.assign(this, { wand: Date.UTC(y, m, d, h, min, s), timezone: z, ganztag: false }); }
  #setze(teil, v) { const d = new Date(this.wand); d[teil](v); this.wand = d.getTime(); }
  get year() { return new Date(this.wand).getUTCFullYear(); }
  get month() { return new Date(this.wand).getUTCMonth(); }
  get day() { return new Date(this.wand).getUTCDate(); }
  get hour() { return new Date(this.wand).getUTCHours(); }
  set hour(v) { this.#setze("setUTCHours", v); }
  get minute() { return new Date(this.wand).getUTCMinutes(); }
  set minute(v) { this.#setze("setUTCMinutes", v); }
  get second() { return new Date(this.wand).getUTCSeconds(); }
  // „2027-03-28 03:30 Europe/Vienna“ bzw. „2027-03-28“
  get text() {
    const tag = `${this.year}-${zwei(this.month + 1)}-${zwei(this.day)}`;
    return this.ganztag ? tag : `${tag} ${zwei(this.hour)}:${zwei(this.minute)} ${this.timezone.tzid}`;
  }
}
export const zeit = (text, tzid) => new Zeit(Date.parse(`${text.replace(" ", "T")}${text.includes(" ") ? ":00Z" : "T00:00Z"}`), zone(tzid), !text.includes(" "));

class Eintrag {
  constructor() { Object.assign(this, { props: new Map(), teilnehmer: [], erinnerungen: [], recurrenceInfo: null, organizer: null }); }
  setProperty(k, v) { this.props.set(k, v); }
  getProperty(k) { return this.props.get(k) ?? null; }
  addAttendee(a) { this.teilnehmer.push(a); }
  getAttendees() { return [...this.teilnehmer]; }
  addAlarm(a) { this.erinnerungen.push(a); }
  setCategories(l) { this.kategorien = l; }
}
export class Person {
  constructor(id = "", commonName = "") { Object.assign(this, { id, commonName, props: new Map() }); }
  clone() { const p = new Person(this.id, this.commonName); p.props = new Map(this.props); return p; }
  getProperty(k) { return this.props.get(k) ?? null; }
  setProperty(k, v) { this.props.set(k, v); }
  deleteProperty(k) { this.props.delete(k); }
}
// Regel mit Ende: wie Thunderbird wird das Ende gelesen und gesetzt, UNTIL steht intern in UTC (ganztägig als Datum)
export class Regel {
  constructor(r = {}) { Object.assign(this, { type: "", interval: 1, ende: null, isByCount: false, count: -1 }, r); }
  get isFinite() { return this.isByCount || !!this.ende; }
  get untilDate() { return this.ende?.clone() ?? null; }
  set untilDate(z) { this.ende = z.isDate ? z.clone() : z.getInTimezone(UTC); }
  clone() { return new Regel({ ...this }); }
}
export class Wiederholung {
  constructor(item = null) { Object.assign(this, { item, regeln: [] }); }
  appendRecurrenceItem(r) { this.regeln.push(r); }
  getRecurrenceItems() { return this.regeln; }
  clone() { const w = new Wiederholung(this.item); w.regeln = this.regeln.map(r => r.clone()); return w; }
}

export const kalender = (id, mehr = {}) => {
  const eigenschaften = { organizerId: "mailto:halo@example.invalid", organizerCN: "Halo Test", "imip.identity": {}, ...mehr.eigenschaften };
  return { id, name: id, type: "storage", readOnly: false, ...mehr, getProperty: k => eigenschaften[k] ?? null };
};

// jetzt: Zeitpunkt (ISO), rechner/tb: Zone des Rechners bzw. von Thunderbird
export function schnellfenster({ jetzt = "2027-01-15T09:20:00Z", rechner = "Europe/Vienna", tb = rechner, zonenzeile = false,
  kalenderliste = [kalender("Privat")], antwort = 0 } = {}) {
  process.env.TZ = rechner;
  const geladen = lade({ prefs: { "calendar.itip.notify": true, "extensions.mailcards.timezoneSupport": zonenzeile } });
  const { context } = geladen;
  const aufrufe = [], fragen = [], hinweise = [], dialoge = [];
  const w = fenster({
    screen: { availLeft: 0, availTop: 0, availWidth: 1600, availHeight: 1000 }, mozInnerScreenX: 0, mozInnerScreenY: 0,
    innerWidth: 1600, innerHeight: 1000, getComputedStyle: () => ({ getPropertyValue: () => "" }),
    requestAnimationFrame: fn => fn(), getSelectedCalendar: () => kalenderliste[0],
    doTransaction: async (art, item, ziel, alt, hoerer, antwortArt) => void aufrufe.push({ art, item, ziel, antwortArt }),
    Event: class { constructor(type, opt) { Object.assign(this, { type, ...opt }); } },
    openDialog: (url, name, opt, args) => dialoge.shift()?.(args, url),
  });
  // Eingabefelder, Auswahllisten und Panels auf dem kleinen DOM
  const proto = Object.getPrototypeOf(w.document.createElement("input"));
  const werte = new WeakMap();
  const eigen = {
    value: {
      get() { return this.localName == "option" ? this.getAttribute("value") : werte.get(this) ?? (this.localName == "select" ? this.options[0]?.value ?? "" : ""); },
      set(v) { werte.set(this, this.localName == "select" && !this.options.some(o => o.value == v) ? "" : String(v)); },
    },
    options: { get() { return this.querySelectorAll("option"); } },
    selectedOptions: { get() { return this.options.filter(o => o.value == this.value); } },
  };
  for (const [k, d] of Object.entries(eigen)) Object.defineProperty(proto, k, { configurable: true, ...d });
  const zu = function () {
    if (this.state == "open") {
      this.state = "closed";
      this.feuere("popuphidden");
    }
  };
  const auf = function () { this.state = "open"; };
  Object.assign(proto, { state: "closed", hidePopup: zu, openPopup: auf, openPopupAtScreen: auf, moveTo() {},
    getOuterScreenRect: () => ({ left: 0, top: 0, width: 380, height: 360 }), dispatchEvent(ev) { this.feuere(ev.type, ev); } });
  w.HTMLInputElement = { prototype: proto };
  const halter = w.document.createElement("div");
  halter.id = "mainPopupSet";
  w.document.body.append(halter);

  const eigeneZone = zone(tb);
  const cal = {
    dtz: {
      defaultTimezone: eigeneZone, UTC, getRecentTimezones: () => [zone("America/New_York"), zone("Asia/Tokyo")], saveRecentTimezone() {},
      // wie Thunderbird: mit Zone die Felder des Date, ohne Zone der Zeitpunkt
      jsDateToDateTime: (d, z) => (z ? new Zeit(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()), z)
        : new Zeit(d.getTime(), UTC)),
    },
    acl: { isCalendarWritable: c => !c.readOnly, userCanAddItemsToCalendar: () => true },
    manager: { getCalendars: () => kalenderliste, getCalendarById: id => kalenderliste.find(c => c.id == id) ?? null },
    category: { stringToArray: s => (s ? s.split(",") : []), arrayToString: l => l.join(","), fromPrefs: () => [] },
    timezoneService: { getTimezone: zone }, getUUID: () => "uid-1", itip: {},
    createDuration: iso => ({ iso, isNegative: false }), createRecurrenceRule: () => new Regel(),
  };
  const module = { calUtils: { cal }, CalEvent: { CalEvent: Eintrag }, CalTodo: { CalTodo: Eintrag }, CalAlarm: { CalAlarm: class {} },
    CalRecurrenceInfo: { CalRecurrenceInfo: Wiederholung }, CalAttendee: { CalAttendee: Person },
    calRecurrenceUtils: { recurrenceRule2String: () => "Occurs every week" } };
  context.ChromeUtils.importESModule = url => {
    const name = /([^/]+)\.sys\.mjs$/.exec(url)[1];
    if (!module[name]) throw new Error(`Attrappe fehlt: ${url}`);
    return module[name];
  };
  context.Ci = { calIItipItem: { AUTO: 2, NONE: 0 }, calIAlarm: { ALARM_RELATED_ABSOLUTE: 0, ALARM_RELATED_START: 1, ALARM_RELATED_END: 2 } };
  Object.assign(context.Services, { startup: { shuttingDown: false }, intl: { DateTimeFormat: Intl.DateTimeFormat }, focus: { activeWindow: w } });
  context.systemDateFormat = () => new Intl.DateTimeFormat("en-US", { dateStyle: "short" });
  context.__jetzt = Date.parse(jetzt);
  vm.runInContext(`{ const D = Date; globalThis.Date = class extends D {
    constructor(...a) { a.length ? super(...a) : super(__jetzt); } static now() { return __jetzt; } }; }`, context);
  // Eingabehilfen: nur ihre Anbindung an das Feld (get/set) behalten, in der Reihenfolge, in der das Fenster sie baut
  const hilfen = { datum: [], uhr: [] };
  const kasten = () => ({ box: w.document.createElement("span"), render() {}, commit() {} });
  context.inlineDateEdit = (_, io) => (hilfen.datum.push(io), kasten());
  context.timeSegEdit = (_, io) => (hilfen.uhr.push(io), kasten());
  context.miniMonthPopover = () => ({ panel: w.document.createElement("panel"), sync() {} });
  context.endTimeMenu = (_, edit, io) => (hilfen.liste = io, Object.assign(w.document.createElement("ul"), { __mcRefill() {} }));
  context.confirmInvite = async (_, frage, text) => {
    fragen.push({ frage, text });
    if (antwort instanceof Error) throw antwort;
    return antwort;
  };
  context.showSaveFailed = (_, titel) => (hinweise.push(titel), () => {});

  const halo = Object.create(geladen.CardEnhancer.prototype);
  Object.defineProperty(halo, "restorers", { value: [] });
  const feld = () => w.document.getElementById("mcQuickPanel").__mc;
  const nummer = { startDate: 1, endDate: 2, dueDate: 3, startTime: 1, endTime: 2, dueTime: 3 };
  const q = {
    w, halo, context, geladen, aufrufe, fragen, hinweise, dialoge, hilfen, cal,
    get panel() { return w.document.getElementById("mcQuickPanel"); },
    get f() { return feld(); },
    oeffne(preset = null, mode = "event") { halo.openQuickCreate(w, mode, null, preset); return q; },
    titel(t) { feld().title.value = t; feld().title.feuere("input"); return q; },
    // Datum „2027-03-28“ bzw. Uhrzeit „02:30“ von Hand einstellen (Nummer 0 ist die eigene Erinnerung)
    datum(name, text) {
      const [y, m, d] = text.split("-").map(Number);
      hilfen.datum[nummer[name]].set(new Date(y, m - 1, d, 12));
      return q;
    },
    uhr(name, text) { hilfen.uhr[nummer[name]].set(text.split(":").map(Number)); return q; },
    haken(name, an) { feld()[name].checked = an; feld()[name].feuere("change", { isTrusted: true }); return q; },
    wahl(name, v) { feld()[name].value = v; feld()[name].feuere("change", { isTrusted: true }); return q; },
    get stand() { const f = feld(); return `${f.startDate.value} ${f.startTime.value} – ${f.endDate.value} ${f.endTime.value}`; },
    // schließen speichert (wie Klick daneben, Esc, Eingabetaste im Titel); Rückgabe: der gespeicherte Eintrag oder null
    async schliesse() {
      const vorher = aufrufe.length;
      this.panel.hidePopup();
      for (let i = 0; i < 10; i++) await null;
      return aufrufe[vorher]?.item ?? null;
    },
  };
  return q;
}
