// Auswahlliste der Endzeit (endTimeMenu, endTimeList) mit Attrappen für Fenster und Feld; Rechner in Europe/Vienna
process.env.TZ = "Europe/Vienna";
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

class El {
  constructor() { this.attrs = {}; this.children = []; this.hoerer = {}; this.state = "closed"; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  append(...c) { this.children.push(...c); }
  replaceChildren() { this.children = []; }
  addEventListener(typ, fn) { (this.hoerer[typ] ||= []).push(fn); }
  sende(typ, ev = {}) {
    const e = { target: this, button: 0, preventDefault() { e.verhindert = true; }, stopPropagation() {}, ...ev };
    for (const fn of this.hoerer[typ] || []) fn(e);
    return e;
  }
  openPopup() { this.state = "open"; }
  hidePopup() { this.state = "closed"; }
  querySelectorAll() { return []; }
  contains() { return false; }
}

const api = lade();
const { context, wallDateAt, wallHM, zoneShift, zoneInstant } = api;
context.Services.intl.DateTimeFormat = function () { return { format: t => hm(t) }; };
const hm = t => wallHM(t).map(x => String(x).padStart(2, "0")).join(":");

function menue(io) {
  const doc = { createXULElement: () => new El(), querySelector: () => null, documentElement: new El() };
  const edit = { box: new El(), pick() {}, drop() {} };
  const list = context.endTimeMenu({ document: doc }, edit, io);
  const taste = (key, extra = {}) => edit.box.sende("keydown", { key, target: {}, ...extra });
  return { list, edit, doc, taste, maus: () => edit.box.sende("mousedown") };
}
const d = (h, m = 0, tag = 10) => new Date(2027, 0, tag, h, m);

test("Endzeit-Liste: sechs Halbstunden ab dem Beginn mit Dauer, die aktuelle mit Häkchen, auch über Mitternacht", () => {
  const { list, maus } = menue({ start: () => d(22, 30), end: () => d(0, 0, 11), set() {}, usable: () => true });
  maus();
  assert.equal(list.state, "open");
  assert.deepEqual(list.children.map(m => m.getAttribute("label")), ["23:00", "23:30", "00:00", "00:30", "01:00", "01:30"]);
  assert.deepEqual(list.children.map(m => m.hasAttribute("checked")), [false, false, true, false, false, false]);
  assert.deepEqual(list.children.map(m => m.getAttribute("acceltext")),
    ["30 minutes", "1 hour", "1.5 hours", "2 hours", "2.5 hours", "3 hours"]);
});

test("Endzeit-Liste: nicht nutzbar (ganztägig) oder andere Maustaste öffnet nichts", () => {
  let geht = false;
  const { list, edit, taste, maus } = menue({ start: () => d(9), end: () => d(10), set() {}, usable: () => geht });
  maus();
  taste("ArrowDown", { altKey: true });
  assert.equal(list.state, "closed");
  geht = true;
  edit.box.sende("mousedown", { button: 2 });
  assert.equal(list.state, "closed");
});

test("Endzeit-Liste: Alt+↓ öffnet beim Häkchen, ↑/↓ bleiben in den sechs Zeilen, Eingabetaste übernimmt, Esc schließt", () => {
  const gesetzt = [];
  const { list, taste } = menue({ start: () => d(9), end: () => d(10), set: t => gesetzt.push(hm(t)), usable: () => true });
  taste("ArrowDown", { altKey: true });
  const aktiv = () => list.children.findIndex(m => m.hasAttribute("_moz-menuactive"));
  assert.equal(aktiv(), 1);
  for (let i = 0; i < 9; i++) taste("ArrowDown");
  assert.equal(aktiv(), 5);
  for (let i = 0; i < 9; i++) taste("ArrowUp");
  assert.equal(aktiv(), 0);
  taste("Enter");
  assert.deepEqual(gesetzt, ["09:30"]);
  assert.equal(list.state, "closed");
  taste("ArrowDown", { altKey: true });
  assert.equal(taste("Escape").verhindert, true);
  assert.equal(list.state, "closed");
  // geschlossen gehören die Tasten dem Feld
  assert.equal(taste("Enter").verhindert, undefined);
});

test("Endzeit-Liste: mit der Maus geöffnet gehören Pfeile und Eingabetaste nicht der Liste", () => {
  const { taste, maus } = menue({ start: () => d(9), end: () => d(10), set() {}, usable: () => true });
  maus();
  assert.equal(taste("ArrowDown").verhindert, undefined);
  assert.equal(taste("Enter").verhindert, undefined);
});

// Schnellfenster mit anderer Zone des Kalenders: die Zeilen rechnen mit io.plus (Zone), die Eingabetaste mit den
// Millisekunden des Rechners. Über die Umstellung des Rechners (28.3.2027, 2 Uhr) weichen beide voneinander ab
bekannterFehler("Endzeit-Liste: Eingabetaste übernimmt eine andere Uhrzeit als die gewählte Zeile (io.plus wird übergangen)", () => {
  const zone = "Asia/Tokyo", gesetzt = [];
  const start = wallDateAt(2027, 2, 28, 1, 0);
  const { list, taste } = menue({ start: () => start, end: () => zoneShift(zone, start, 60), usable: () => true,
    plus: (t, min) => zoneShift(zone, t, min), instant: t => zoneInstant(zone, t), label: t => hm(t), set: t => gesetzt.push(hm(t)) });
  taste("ArrowDown", { altKey: true });
  const zeile = list.children.find(m => m.hasAttribute("_moz-menuactive")).getAttribute("label");
  assert.equal(zeile, "02:00");
  taste("Enter");
  assert.deepEqual(gesetzt, [zeile]);
});

test("Endzeit im Termin-Fenster: beim Setzen liegt das Ende auch zwischendurch nie vor dem Beginn", () => {
  const start = d(9);
  let ende = d(10);
  const gesehen = [];
  const dp = { set value(t) { ende = new Date(t.getFullYear(), t.getMonth(), t.getDate(), ende.getHours(), ende.getMinutes()); gesehen.push(ende); } };
  const tp = { set value([h, m]) { ende = new Date(ende.getFullYear(), ende.getMonth(), ende.getDate(), h, m); gesehen.push(ende); }, hasAttribute: () => false };
  const dtp = new El();
  dtp.querySelector = s => (s == "datepicker" ? dp : tp);
  Object.defineProperty(dtp, "value", { get: () => ende });
  let io;
  const echt = context.endTimeMenu;
  context.endTimeMenu = (win, edit, x) => { io = x; return { __mcRefill() {} }; };
  try {
    context.endTimeList({ document: { getElementById: () => ({ value: start }) } }, dtp, {});
  } finally {
    context.endTimeMenu = echt;
  }
  for (const ziel of [d(0, 30, 11), d(9, 30), d(23, 30, 10), d(9, 30, 12), d(9, 30)]) {
    io.set(ziel);
    assert.equal(ende.getTime(), ziel.getTime());
  }
  assert.ok(gesehen.every(t => t >= start), gesehen.map(String).join("; "));
});

test("Endzeit-Liste: Klick auf eine Zeile setzt deren Zeit; offene Liste zieht geänderte Zeiten nach, geschlossene nicht", () => {
  const gesetzt = [];
  let ende = d(10);
  const { list, maus } = menue({ start: () => d(9), end: () => ende, set: t => gesetzt.push(hm(t)), usable: () => true });
  maus();
  list.children[3].sende("command");
  assert.deepEqual(gesetzt, ["11:00"]);
  const haken = () => list.children.findIndex(m => m.hasAttribute("checked"));
  ende = d(11);
  list.__mcRefill();
  assert.equal(haken(), 3);
  assert.equal(list.children.some(m => m.hasAttribute("_moz-menuactive")), false);
  list.hidePopup();
  ende = d(12);
  list.__mcRefill();
  assert.equal(haken(), 3);
});

test("Endzeit-Liste: Fokus aus dem Feld schließt, Fokus innerhalb nicht; das Feld mit Fokus nennt die gewählte Zeile", () => {
  const { list, edit, doc, taste } = menue({ start: () => d(9), end: () => d(10), set() {}, usable: () => true });
  const seg = new El(), anderes = new El(), innen = new El();
  edit.box.querySelectorAll = () => [seg, anderes];
  edit.box.contains = x => x === innen;
  doc.activeElement = seg;
  const genannt = () => seg.getAttribute("aria-activedescendant");
  taste("ArrowDown", { altKey: true });
  assert.equal(genannt(), list.children[1].id);
  assert.equal(anderes.hasAttribute("aria-activedescendant"), false);
  taste("ArrowDown");
  assert.equal(genannt(), list.children[2].id);
  edit.box.sende("focusout", { relatedTarget: innen });
  assert.equal(list.state, "open");
  edit.box.sende("focusout", { relatedTarget: new El() });
  assert.equal(list.state, "closed");
  list.sende("popuphidden");
  assert.equal(genannt(), null);
});

test("Endzeit im Termin-Fenster: nutzbar nur mit Apple-Termin, Uhrzeit und Beginn; bei Änderung zieht die Liste nach", () => {
  let apple = true, ganztags = false, beginn = d(9);
  const dp = {}, tp = { hasAttribute: () => ganztags };
  const dtp = new El();
  dtp.querySelector = x => (x == "datepicker" ? dp : tp);
  let io;
  const nachziehen = () => {};
  const echt = context.endTimeMenu;
  context.endTimeMenu = (win, edit, x) => { io = x; return { __mcRefill: nachziehen }; };
  try {
    context.endTimeList({ document: { documentElement: { hasAttribute: () => apple }, getElementById: () => ({ value: beginn }) } }, dtp, {});
  } finally {
    context.endTimeMenu = echt;
  }
  assert.equal(io.usable(), true);
  apple = false;
  assert.equal(io.usable(), false);
  apple = true;
  ganztags = true;
  assert.equal(io.usable(), false);
  ganztags = false;
  beginn = null;
  assert.equal(io.usable(), false);
  assert.ok(dtp.hoerer.change.includes(nachziehen));
});
