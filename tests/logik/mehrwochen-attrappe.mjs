// Mehrwochen-Ansicht für die Logik-Tests: Kalenderdatum, Thunderbirds calendar-multiweek-view (nur was hookMultiweekBuffer
// und hookMultiweekScroll in extension/api/kalender.js brauchen: Zeilen, Tage, Bereich, Auswahl), Kalender und Bilder nach
// der Uhr des Fensters. Eine Woche ist 100 px hoch, sechs sind sichtbar
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

export const ruhe = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };

export class Tag {
  constructor(y, m, d) { this.t = Date.UTC(y, m, d); this.isDate = true; }
  #teil(k) { return new Date(this.t)[`getUTC${k}`](); }
  #setze(y, m, d) { this.t = Date.UTC(y, m, d); }
  get year() { return this.#teil("FullYear"); }
  get month() { return this.#teil("Month"); }
  get day() { return this.#teil("Date"); }
  get weekday() { return this.#teil("Day"); }
  set year(v) { this.#setze(v, this.month, this.day); }
  set month(v) { this.#setze(this.year, v, this.day); }
  set day(v) { this.#setze(this.year, this.month, v); }
  get nativeTime() { return this.t * 1000; }
  get endOfMonth() { return new Tag(this.year, this.month + 1, 0); }
  clone() { return new Tag(this.year, this.month, this.day); }
  compare(o) { return Math.sign(this.t - o.t); }
  getInTimezone() { return this.clone(); }
  toString() { return new Date(this.t).toISOString().slice(0, 10); }
}
export const tag = s => new Tag(...s.split("-").map((x, i) => Number(x) - (i == 1)));
export const termin = (id, von, calendar = { id: "k" }) => ({ hashId: id, startDate: tag(von), endDate: tag(von), calendar });

export function ansicht({ wochen = 6, heute = "2026-10-15", kalender = [], ruhig = false, os = "Darwin", prefs = {} } = {}) {
  const h = lade({ os, prefs });
  const { context } = h;
  const win = fenster({ devicePixelRatio: 1 }), doc = win.document;
  Object.assign(win, { performance: { now: win.jetzt }, requestAnimationFrame: fn => win.setTimeout(() => fn(win.jetzt()), 16),
    cancelAnimationFrame: win.clearTimeout, getComputedStyle: () => ({}) });
  context.Services.locale.appLocalesAsBCP47 = ["en-US"];
  context.Services.wm.getMostRecentWindow = () => (ruhig ? { matchMedia: () => ({ matches: true }) } : null);
  context.Ci.calICalendar = { ITEM_FILTER_TYPE_EVENT: 8, ITEM_FILTER_CLASS_OCCURRENCES: 256 };
  const beobachter = new Set();
  const cal = { dtz: { now: () => tag(heute) }, manager: { getCalendars: () => kalender,
    addCalendarObserver: o => beobachter.add(o), removeCalendarObserver: o => beobachter.delete(o) } };
  const importiere = context.ChromeUtils.importESModule;
  context.ChromeUtils.importESModule = url => (url.endsWith("/calUtils.sys.mjs") ? { cal } : importiere(url));

  // Elemente, die Thunderbird selbst mit Leben füllt: Tageszelle und Tabellenzeile
  const baue = doc.createElement;
  doc.createElement = name => {
    const e = baue(name);
    name == "tr" && Object.defineProperty(e, "cells", { get: () => e.children });
    return e;
  };
  doc.createXULElement = name => {
    const e = baue(name);
    if (name == "calendar-month-day-box") {
      Object.defineProperty(e, "date", { get: () => e.mDate });
      e.setDate = d => (e.mDate = d);
    }
    return e;
  };

  const ruf = { termine: [], weg: [], geleert: 0, bereich: [], aufbau: 0, wochentage: 0 };
  class View {
    isVisible() { return this.sichtbar; }
    get weeksInView() { return wochen; }
    get startDate() { return this.mStartDate; }
    get endDate() { return this.mEndDate; }
    get selectedDay() { return this.mSelectedDayBox?.mDate.clone() ?? null; }
    set selectedDay(d) {
      this.mSelectedDayBox && (this.mSelectedDayBox.selected = false);
      const box = this.findDayBoxForDate(d);
      box && (box.selected = true);
      this.mSelectedDayBox = box;
    }
    adjustWeekdayLength() { ruf.wochentage++; }
    findDayBoxForDate(d) { return this.mDateBoxes?.find(b => b.mDate.compare(d) == 0) || null; }
    setDateRange(s, e) {
      this.rangeStartDate = s;
      this.rangeEndDate = e;
      if (this.mViewStart && !this.mViewStart.compare(s) && !this.mViewEnd.compare(e)) return;
      this.mStartDate = s.clone();
      this.mEndDate = e.clone();
      this.relayout();
      this.clearItems();
      this.ready = new Promise(r => (this.fertig = r));
    }
    relayout() {
      ruf.aufbau++;
      const d = this.mStartDate.clone();
      this.mDateBoxes = [];
      for (const row of this.monthbody.children) {
        const weg = d.compare(this.mEndDate) > 0;
        row.toggleAttribute("hidden", weg);
        for (const zelle of row.cells) {
          const box = zelle.firstElementChild;
          box.setDate(weg ? undefined : d.clone());
          if (weg) continue;
          box.showMonthLabel = d.day == 1 || d.day == d.endOfMonth.day;
          this.mDateBoxes.push(box);
          d.day++;
        }
      }
      this.adjustWeekdayLength();
      this.mViewStart = this.mStartDate;
      this.mViewEnd = this.mEndDate;
    }
    goToDay(d) {
      const s = d.clone();
      s.day -= (s.weekday + 6) % 7; // Woche beginnt am Montag
      s.day -= 7 * (prefs["calendar.previousweeks.inview"] || 0);
      const e = s.clone();
      e.day += 7 * wochen - 1;
      this.setDateRange(s, e);
      this.selectedDay = d;
    }
    moveView(n) {
      const d = n ? this.startDate.clone() : tag(heute);
      n && (d.day += 7 * n);
      this.goToDay(d);
    }
    addItems(l) { ruf.termine.push(...[...l].map(i => i.hashId)); }
    removeItems(l) { [...l].forEach(i => this.doRemoveItem(i)); }
    doRemoveItem(i) { ruf.weg.push(i.hashId); }
    removeItemsFromCalendar(id) { ruf.weg.push(`kalender ${id}`); }
    clearItems() { ruf.geleert++; }
  }
  win.customElements = { get: name => (name == "calendar-multiweek-view" ? View : undefined) };
  win.calendarNavigationBar = { setDateRange: (s, e) => ruf.bereich.push(`${s}..${e}`) };
  const titel = el(doc, "span#intervalDescription"), koerper = el(doc, "tbody.monthbody");
  const v = el(doc, "div#multiweek-view", {}, el(doc, "table.monthtable", {}, el(doc, "thead", {}, doc.createXULElement("calendar-day-label")), koerper));
  Object.setPrototypeOf(View.prototype, Object.getPrototypeOf(v));
  Object.setPrototypeOf(v, View.prototype);
  for (let i = 0; i < 6; i++) {
    const row = doc.createElement("tr");
    for (let k = 0; k < 7; k++) row.append(el(doc, "td", {}, doc.createXULElement("calendar-month-day-box")));
    koerper.append(row);
  }
  v.querySelector("calendar-day-label").rect = { width: 700, height: 20 };
  Object.assign(v, { monthbody: koerper, sichtbar: true, itemType: 8, clientHeight: 20 + 100 * wochen, rect: { width: 700, height: 20 + 100 * wochen },
    setPointerCapture: id => (v.gefangen = id) });
  doc.body.append(el(doc, "div#calendarViewHeader", {}, titel), v);
  v.goToDay(tag(heute));

  const zurueck = [];
  const einhaengen = () => h.hookMultiweekBuffer(v, zurueck);
  return { h, win, doc, v, View, ruf, titel, koerper, beobachter, zurueck, einhaengen,
    rad: (deltaY, mehr = {}) => v.feuere("wheel", { deltaY, deltaMode: 0, DOM_DELTA_PIXEL: 0, DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2, timeStamp: win.jetzt(), ...mehr }),
    finger: (type, clientY, mehr = {}) => v.feuere(type, { pointerType: "touch", isPrimary: true, pointerId: 1, clientY, timeStamp: win.jetzt(), ...mehr }),
    lage: () => Number(/translate3d\(0, (-?[\d.]+)px/.exec(v.querySelector(".monthtable").style.transform)?.[1]),
    sichtbar: () => `${v.rangeStartDate}..${v.rangeEndDate}`, geladen: () => `${v.startDate}..${v.endDate}`, gewaehlt: () => String(v.selectedDay) };
}
