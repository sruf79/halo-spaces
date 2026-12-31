// Datum zum Eintippen (inlineDateEdit) und kleiner Monatskalender (miniMonthPopover) mit Attrappen für die Elemente;
// Europe/Vienna, damit die Nächte der Zeitumstellung dabei sind
process.env.TZ = "Europe/Vienna";
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

class El {
  constructor() { this.attrs = {}; this.children = []; this.hoerer = {}; this.dataset = {}; this.textContent = ""; this.state = "closed"; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  toggleAttribute(k, an) { an ? (this.attrs[k] = "") : delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  append(...c) { this.children.push(...c); }
  replaceChildren() { this.children = []; }
  addEventListener(t, fn) { (this.hoerer[t] ||= []).push(fn); }
  sende(t, ev = {}) {
    const e = { target: this, button: 0, preventDefault() { e.verhindert = true; }, stopPropagation() {}, ...ev };
    for (const fn of this.hoerer[t] || []) fn(e);
    return e;
  }
  focus() {}
  contains(e) { return e == this || this.children.includes(e); }
  closest(s) { return String(this.className).split(" ").includes(s.slice(1)) ? this : null; }
  openPopup() { this.state = "open"; this.sende("popupshowing"); }
  hidePopup() { if (this.state == "open") { this.state = "closed"; this.sende("popuphidden"); } }
}

function feld(start) {
  const { context } = lade();
  context.systemDateFormat = () => new Intl.DateTimeFormat("de-AT", { day: "2-digit", month: "2-digit", year: "numeric" });
  context.Services.intl.DateTimeFormat = function (l, o) { return new Intl.DateTimeFormat("de-AT", o); };
  const doc = { createElementNS: () => new El(), createXULElement: () => new El(), querySelector: () => null, documentElement: new El() };
  let value = start;
  const io = { get: () => value, set: t => (value = t), off: () => false };
  const edit = context.inlineDateEdit({ document: doc }, io);
  const mini = context.miniMonthPopover({ document: doc }, edit, io);
  const taste = (i, ...keys) => keys.map(key => edit.box.sende("keydown", { key, target: edit.segs[i] })).at(-1);
  const tippe = ziffern => {
    let i = 0;
    edit.pick(edit.segs[0]);
    for (const z of ziffern) {
      taste(i, z);
      i = Math.max(0, edit.segs.findIndex(s => s.hasAttribute("selected")));
    }
    edit.commit();
  };
  const text = () => edit.box.children.map(c => c.textContent).join("");
  const datum = () => [value.getFullYear(), value.getMonth() + 1, value.getDate(), value.getHours()];
  return { edit, mini, taste, tippe, text, datum, doc };
}
const d = (y, m, t) => new Date(y, m - 1, t);

test("Datumsfeld: Tag, Monat, Jahr nacheinander getippt; „31“ vor dem Monat bleibt gewünscht", () => {
  const f = feld(d(2026, 11, 16));
  assert.equal(f.text(), "16.11.2026");
  f.tippe("31122026");
  assert.deepEqual(f.datum(), [2026, 12, 31, 0]);
  assert.equal(f.text(), "31.12.2026");
});

test("Datumsfeld: angefangenes Jahr steht wie getippt, zweistellig wird beim Übernehmen 20xx", () => {
  const f = feld(d(2026, 11, 16));
  f.taste(2, "2");
  f.taste(2, "7");
  assert.equal(f.text(), "16.11.27");
  assert.deepEqual(f.datum(), [2026, 11, 16, 0]);
  f.taste(2, "Enter");
  assert.deepEqual(f.datum(), [2027, 11, 16, 0]);
});

test("Datumsfeld: Rücktaste verwirft Angefangenes, ↑/↓ ändern nur das Feld, auch über die Zeitumstellung", () => {
  const f = feld(d(2027, 3, 27));
  f.taste(0, "1");
  f.taste(0, "Backspace");
  assert.equal(f.text(), "27.03.2027");
  f.taste(0, "ArrowUp");
  f.taste(0, "ArrowUp");
  assert.deepEqual(f.datum(), [2027, 3, 29, 0]);
  f.taste(1, "ArrowDown");
  assert.deepEqual(f.datum(), [2027, 2, 28, 0]);
});

const gitter = f => f.mini.panel.children[0].children[2].children;
const titel = f => f.mini.panel.children[0].children[0].children[0].textContent;

test("Monatskalender: sechs Wochen ab Montag, gewählter Tag und fremde Monate markiert, Rad blättert über das Jahr", () => {
  const f = feld(d(2026, 12, 31));
  f.mini.show();
  assert.equal(f.mini.panel.state, "open");
  assert.equal(f.edit.box.hasAttribute("open"), true);
  assert.equal(gitter(f).length, 42);
  assert.equal(gitter(f)[0].dataset.date, "2026-10-30");
  assert.equal(gitter(f)[0].hasAttribute("othermonth"), true);
  assert.deepEqual(gitter(f).filter(c => c.hasAttribute("selected")).map(c => c.dataset.date), ["2026-11-31"]);
  f.mini.panel.sende("wheel", { deltaY: 1, deltaMode: 1 });
  assert.equal(titel(f), "Jän. 2027");
});

test("Monatskalender: Klick auf einen Tag übernimmt ihn und schließt; ◀ blättert ohne zu wählen; Esc schließt", () => {
  const f = feld(d(2027, 3, 31));
  f.mini.show();
  const zurueck = f.mini.panel.children[0].children[0].children[1];
  f.mini.panel.sende("click", { target: zurueck });
  assert.match(titel(f), /2027/);
  assert.equal(gitter(f).some(c => c.dataset.date == "2027-1-28" && !c.hasAttribute("othermonth")), true);
  assert.deepEqual(f.datum(), [2027, 3, 31, 0]);
  f.mini.panel.sende("click", { target: gitter(f).find(c => c.dataset.date == "2027-1-28") });
  assert.deepEqual(f.datum(), [2027, 2, 28, 0]);
  assert.equal(f.text(), "28.02.2027");
  assert.equal(f.mini.panel.state, "closed");
  assert.equal(f.edit.box.hasAttribute("open"), false);
  f.mini.show();
  assert.equal(f.edit.box.sende("keydown", { key: "Escape", target: f.edit.segs[0] }).verhindert, true);
  assert.equal(f.mini.panel.state, "closed");
});

test("Monatskalender: Alt+↓ öffnet ihn", () => {
  const f = feld(d(2027, 3, 31));
  assert.equal(f.edit.box.sende("keydown", { key: "ArrowDown", altKey: true, target: f.edit.segs[0] }).verhindert, true);
  assert.equal(f.mini.panel.state, "open");
});

test("Monatskalender: Wochentage ab Montag; ◀ ▶ blättern genau einen Monat, ● zurück zum heutigen", () => {
  const f = feld(d(2027, 1, 31));
  const [, wochentage] = f.mini.panel.children[0].children;
  assert.deepEqual(wochentage.children.map(c => c.children[0]), ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]);
  f.mini.show();
  const [, zurueck, heute, vor] = f.mini.panel.children[0].children[0].children;
  const klick = b => f.mini.panel.sende("click", { target: b });
  assert.equal(titel(f), "Jän. 2027");
  klick(vor);
  assert.equal(titel(f), "Feb. 2027");
  klick(zurueck);
  klick(zurueck);
  assert.equal(titel(f), "Dez. 2026");
  klick(heute);
  assert.equal(titel(f), new Intl.DateTimeFormat("de-AT", { month: "short", year: "numeric" }).format(new Date()));
});

test("Datumsfeld: ←/→ wechseln das Feld, mit Befehlstaste bleiben Tasten bei Thunderbird", () => {
  const f = feld(d(2026, 11, 16));
  const wahl = () => f.edit.segs.findIndex(s => s.hasAttribute("selected"));
  f.taste(0, "ArrowRight");
  assert.equal(wahl(), 1);
  f.taste(1, "ArrowRight");
  assert.equal(wahl(), 2);
  f.taste(2, "ArrowLeft");
  assert.equal(wahl(), 1);
  assert.equal(f.taste(0, "ArrowUp", "ArrowUp").verhindert, true);
  const vorher = f.datum();
  for (const mit of ["metaKey", "ctrlKey", "altKey"]) {
    assert.equal(f.edit.box.sende("keydown", { key: "ArrowUp", [mit]: true, target: f.edit.segs[0] }).verhindert, undefined);
  }
  assert.deepEqual(f.datum(), vorher);
});

test("Datumsfeld: Klick zwischen die Felder wählt das nächste und öffnet den Monatskalender, rechte Taste nicht", () => {
  const f = feld(d(2026, 11, 16));
  f.edit.segs.forEach((s, i) => (s.getBoundingClientRect = () => ({ left: i * 100, right: i * 100 + 40 })));
  const wahl = () => f.edit.segs.findIndex(s => s.hasAttribute("selected"));
  f.edit.box.sende("mousedown", { button: 2 });
  assert.equal(wahl(), -1);
  assert.equal(f.mini.panel.state, "closed");
  f.edit.box.sende("mousedown", { clientX: 75 });
  assert.equal(wahl(), 1);
  assert.equal(f.mini.panel.state, "open");
  f.edit.box.sende("mousedown", { clientX: 190 });
  assert.equal(wahl(), 2);
});

test("Datumsfeld: Fokus weg übernimmt Angefangenes, hebt die Wahl auf und schließt den Kalender", () => {
  const f = feld(d(2026, 11, 16));
  f.mini.show();
  f.edit.pick(f.edit.segs[0]);
  f.taste(0, "2");
  f.edit.box.sende("focusout", { relatedTarget: f.edit.box.children[0] });
  assert.equal(f.mini.panel.state, "open");
  assert.deepEqual(f.datum(), [2026, 11, 16, 0]);
  f.edit.box.sende("focusout", { relatedTarget: null });
  assert.deepEqual(f.datum(), [2026, 11, 2, 0]);
  assert.equal(f.edit.segs.some(s => s.hasAttribute("selected")), false);
  assert.equal(f.mini.panel.state, "closed");
});

test("Datumsfeld: ↑ und Rücktaste vergessen den gewünschten 31.", () => {
  for (const taste of ["ArrowUp", "Backspace"]) {
    const f = feld(d(2026, 11, 16));
    f.tippe("31");
    f.taste(1, taste);
    f.edit.commit();
    f.taste(1, "1", "2");
    assert.equal(f.datum()[2], 30, taste);
  }
});

test("Monatskalender: offen zieht er ein von außen geändertes Datum nach, geschlossen nicht", () => {
  const f = feld(d(2026, 11, 16));
  f.mini.show();
  const gewaehlt = () => gitter(f).find(c => c.hasAttribute("selected")).dataset.date;
  f.taste(1, "ArrowUp");
  f.mini.sync();
  assert.equal(titel(f), "Dez. 2026");
  assert.equal(gewaehlt(), "2026-11-16");
  f.mini.panel.hidePopup();
  f.taste(1, "ArrowUp");
  f.mini.sync();
  assert.equal(titel(f), "Dez. 2026");
});
