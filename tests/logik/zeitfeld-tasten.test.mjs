// Uhrzeit zum Eintippen (timeSegEdit): Tasten, angefangene Ziffer und Mausrad, mit Attrappen für die Elemente
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

class El {
  constructor() { this.attrs = {}; this.children = []; this.hoerer = {}; this.dataset = {}; this.textContent = ""; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  toggleAttribute(k, an) { an ? (this.attrs[k] = "") : delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  append(c) { this.children.push(c); }
  addEventListener(t, fn) { (this.hoerer[t] ||= []).push(fn); }
  focus() {}
  contains(e) { return e == this || this.children.includes(e); }
  closest(s) { return s == ".mc-time-seg" && this.className == "mc-time-seg" ? this : null; }
  getBoundingClientRect() { return { left: 0, width: 100 }; }
}

// Format mit 24 oder 12 Stunden, Teile wie Intl
function feld(wert, { h12 = false, aus = false } = {}) {
  const { context } = lade();
  context.Services.intl.DateTimeFormat = function () {
    return { formatToParts: d => new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: h12 ? "h12" : "h23" }).formatToParts(d) };
  };
  const gesetzt = [];
  let value = wert;
  const edit = context.timeSegEdit({ document: { createElementNS: () => new El() } },
    { get: () => value, set: v => { value = [...v]; gesetzt.push(value); }, off: () => aus });
  const sende = (typ, ev) => {
    const e = { preventDefault() { e.verhindert = true; }, stopPropagation() {}, ...ev };
    for (const fn of edit.box.hoerer[typ] || []) fn(e);
    return e;
  };
  const taste = (i, key, extra) => sende("keydown", { key, target: edit.segs[i], ...extra });
  const text = () => edit.box.children.map(c => c.textContent).join("");
  const wahl = () => edit.segs.findIndex(s => s.hasAttribute("selected"));
  return { edit, taste, sende, text, wahl, gesetzt, wert: () => value };
}

test("Zeitfeld: die erste Ziffer wird nur gezeigt, die zweite übernimmt und geht zu den Minuten", () => {
  const f = feld([9, 30]);
  assert.equal(f.text(), "09:30");
  f.taste(0, "1");
  assert.equal(f.text(), "01:30");
  assert.equal(f.gesetzt.length, 0);
  f.taste(0, "1");
  assert.deepEqual(f.gesetzt, [[11, 30]]);
  assert.equal(f.wahl(), 1);
  assert.equal(f.edit.segs[0].getAttribute("aria-valuenow"), "11");
});

test("Zeitfeld: Weitergehen übernimmt die angefangene Ziffer, Rücktaste verwirft sie", () => {
  const f = feld([9, 30]);
  f.taste(0, "2");
  f.taste(0, "Backspace");
  assert.equal(f.text(), "09:30");
  assert.equal(f.taste(0, "Tab").verhindert, undefined);
  assert.equal(f.gesetzt.length, 0);
  f.taste(0, "2");
  f.taste(0, "ArrowRight");
  assert.deepEqual(f.gesetzt, [[2, 30]]);
  assert.equal(f.wahl(), 1);
});

test("Zeitfeld: ↑ nach angefangener Ziffer zählt vom getippten Wert weiter", () => {
  const f = feld([9, 30]);
  f.taste(0, "1");
  f.taste(0, "ArrowUp");
  assert.deepEqual(f.gesetzt, [[1, 30], [2, 30]]);
});

test("Zeitfeld 12 Stunden: a/p wechselt nur die Tageshälfte, gleiche Hälfte ändert nichts", () => {
  const f = feld([9, 30], { h12: true });
  assert.equal(f.edit.segs.length, 3);
  f.taste(2, "a");
  assert.equal(f.gesetzt.length, 0);
  f.taste(2, "P");
  assert.deepEqual(f.wert(), [21, 30]);
  assert.match(f.text(), /^09:30.PM$/);
  f.taste(2, "5"); // Ziffern gelten im Feld AM/PM nicht
  assert.equal(f.gesetzt.length, 1);
});

test("Zeitfeld: Mausrad links ändert Stunden, rechts Minuten, über Mitternacht; Trackpad-Schritte summieren sich", () => {
  const f = feld([23, 59]);
  f.sende("wheel", { deltaY: -1, deltaMode: 1, clientX: 10 });
  assert.deepEqual(f.wert(), [0, 59]);
  f.sende("wheel", { deltaY: -1, deltaMode: 1, clientX: 90 });
  assert.deepEqual(f.wert(), [1, 0]);
  for (let i = 0; i < 3; i++) f.sende("wheel", { deltaY: 10, deltaMode: 0, clientX: 90 });
  assert.equal(f.gesetzt.length, 2);
  f.sende("wheel", { deltaY: 10, deltaMode: 0, clientX: 90 });
  assert.deepEqual(f.wert(), [0, 59]);
});

test("Zeitfeld: gesperrt, ohne Wert oder mit Befehlstaste bleiben die Tasten bei Thunderbird", () => {
  const zu = feld([9, 30], { aus: true });
  assert.equal(zu.taste(0, "ArrowUp").verhindert, undefined);
  zu.sende("wheel", { deltaY: -1, deltaMode: 1, clientX: 10 });
  assert.equal(zu.gesetzt.length, 0);
  assert.equal(zu.edit.segs[0].tabIndex, -1);
  assert.equal(feld(null).taste(0, "ArrowUp").verhindert, undefined);
  const f = feld([9, 30]);
  assert.equal(f.taste(0, "ArrowUp", { metaKey: true }).verhindert, undefined);
  assert.equal(f.gesetzt.length, 0);
});

test("Zeitfeld: Klick wählt je nach Hälfte Stunden oder Minuten, rechte Taste und gesperrt nichts", () => {
  const f = feld([9, 30]);
  f.sende("mousedown", { button: 0, clientX: 10, target: f.edit.box });
  assert.equal(f.wahl(), 0);
  f.sende("mousedown", { button: 0, clientX: 90, target: f.edit.box });
  assert.equal(f.wahl(), 1);
  f.sende("mousedown", { button: 0, clientX: 90, target: f.edit.segs[0] });
  assert.equal(f.wahl(), 0);
  f.sende("mousedown", { button: 2, clientX: 90, target: f.edit.box });
  assert.equal(f.wahl(), 0);
  const zu = feld([9, 30], { aus: true });
  assert.equal(zu.sende("mousedown", { button: 0, clientX: 10, target: zu.edit.box }).verhindert, undefined);
  assert.equal(zu.wahl(), -1);
});

test("Zeitfeld: ← geht zurück; mit Ctrl oder Alt bleiben die Tasten bei Thunderbird", () => {
  const f = feld([9, 30]);
  f.taste(1, "ArrowLeft");
  assert.equal(f.wahl(), 0);
  for (const mit of ["ctrlKey", "altKey"]) {
    assert.equal(f.taste(0, "ArrowUp", { [mit]: true }).verhindert, undefined);
  }
  assert.equal(f.gesetzt.length, 0);
});

test("Zeitfeld: ↓ zählt herunter; in der Mittagsstunde macht „a“ daraus 0 Uhr", () => {
  const f = feld([9, 30]);
  f.taste(0, "ArrowDown");
  assert.deepEqual(f.wert(), [8, 30]);
  const m = feld([12, 30], { h12: true });
  m.taste(2, "p");
  assert.equal(m.gesetzt.length, 0);
  m.taste(2, "a");
  assert.deepEqual(m.wert(), [0, 30]);
});

test("Zeitfeld: Fokus aus dem Feld übernimmt die angefangene Ziffer, Fokus innerhalb nicht", () => {
  const f = feld([9, 30]);
  f.taste(0, "2");
  f.sende("focusout", { relatedTarget: f.edit.segs[1] });
  assert.equal(f.gesetzt.length, 0);
  f.sende("focusout", { relatedTarget: null });
  assert.deepEqual(f.gesetzt, [[2, 30]]);
  assert.equal(f.wahl(), -1);
});
