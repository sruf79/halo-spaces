// Monat (Mehrwochen-Ansicht): welche Woche oben steht, wenn ein Tag von außen kommt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { monthDayOnTop } = lade();

test("zwei bis vier Wochen: Woche des Tages oben (GitHub #94)", () => {
  for (const w of [2, 3, 4]) {
    assert.equal(monthDayOnTop(w), true, `${w} Wochen`);
  }
});

test("eine sowie ab fünf Wochen (auch Vorgabe sechs): Woche des Monatsersten oben wie bisher", () => {
  for (const w of [1, 5, 6, 0, undefined]) {
    assert.equal(monthDayOnTop(w), false, `${w} Wochen`);
  }
});

test("Pfeile: bei zwei bis vier Wochen um die gezeigten Wochen, sonst je Monat (GitHub #96)", () => {
  const { monthArrowWeeks } = lade();
  for (const w of [2, 3, 4]) {
    assert.equal(monthArrowWeeks(w, 1), w);
    assert.equal(monthArrowWeeks(w, -1), -w);
  }
  for (const w of [1, 5, 6]) {
    assert.equal(monthArrowWeeks(w, 1), 0);
    assert.equal(monthArrowWeeks(w, -1), 0);
  }
});

const { monthMoreCut } = lade();
const n = x => JSON.parse(JSON.stringify(x));

test("„+N more“: alles passt (höchstens 1 px drüber) – nichts gekürzt", () => {
  assert.deepEqual(n(monthMoreCut([20, 40, 60], 60)), []);
  assert.deepEqual(n(monthMoreCut([20, 40, 61], 60)), []);
  assert.deepEqual(n(monthMoreCut([], 60)), []);
});

test("„+N more“: ragt einer hinaus, fallen alle in den letzten 18 px weg (Platz für die Zeile)", () => {
  // Tag bis 100: 80 und 90 reichen in die Zone ab 82, 120 und 140 ragen hinaus
  assert.deepEqual(n(monthMoreCut([20, 40, 60, 80, 90, 120, 140], 100)), [4, 5, 6]);
  // genau an der Grenze der Zone (82) bleibt stehen
  assert.deepEqual(n(monthMoreCut([82, 83, 102], 100)), [1, 2]);
});

test("Mausrad: eine Raste mit der Vorgabe des Systems sind überall 54 px (Windows meldet 6 statt 3 Zeilen)", () => {
  assert.equal(lade({ os: "Darwin" }).wheelNotch(3, false, 130), 54);
  assert.equal(lade({ os: "Linux" }).wheelNotch(-3, false, 130), -54);
  assert.equal(lade({ os: "WINNT" }).wheelNotch(6, false, 130), 54);
  // andere Zeilenzahl in den Einstellungen von Windows wirkt weiter; seitenweise: eine Woche
  assert.equal(lade({ os: "WINNT" }).wheelNotch(2, false, 130), 18);
  assert.equal(lade({ os: "WINNT" }).wheelNotch(1, true, 130), 130);
});

test("Mausrad: Feder ohne Überschwingen, nach 0,2 s zu 95 % da, bei 60 und 120 Bildern je Sekunde gleich", () => {
  const { wheelSpring } = lade();
  const lauf = (hz, sek, nach = () => 0) => {
    let s = { rest: 54, v: 0 };
    const lagen = [];
    for (let i = 0; i < Math.round(hz * sek); i++) {
      s.rest += nach(i / hz);
      const vor = s.rest;
      s = wheelSpring(s.rest, s.v, 1 / hz);
      assert.ok(s.rest >= 0 && s.rest < vor && s.v >= 0, `Bild ${i}: ${vor} → ${s.rest}`);
      lagen.push(s.rest);
    }
    return lagen.at(-1);
  };
  assert.ok(lauf(60, 0.2) < 54 * 0.05 && lauf(60, 0.1) > 54 * 0.2);
  assert.ok(Math.abs(lauf(60, 0.2) - lauf(120, 0.2)) < 1e-9);
  // weitere Rasten mitten in der Bewegung: weiter nie über das Ziel, nie zurück
  lauf(60, 1, t => (Math.round(t * 60) % 2 ? 54 : 0));
});

test("Gewählter Tag: bleibt in einer sichtbaren Woche, sonst derselbe Wochentag in der obersten", () => {
  const { dayIntoView } = lade();
  const tag = (year, month, day) => ({ year, month: month - 1, day }), first = tag(2026, 11, 1);
  assert.equal(dayIntoView(tag(2026, 11, 1), first, 6), 0);
  assert.equal(dayIntoView(tag(2026, 12, 12), first, 6), 0);
  // 26. Oktober eine Woche darüber → 2. November; 13. Dezember eine Woche darunter → 1. November
  assert.equal(dayIntoView(tag(2026, 10, 26), first, 6), 7);
  assert.equal(dayIntoView(tag(2026, 12, 13), first, 6), -42);
  // über die Zeitumstellung und den Jahreswechsel
  assert.equal(dayIntoView(tag(2027, 3, 29), tag(2027, 3, 14), 2), -14);
  assert.equal(dayIntoView(tag(2026, 12, 31), tag(2027, 1, 3), 6), 7);
});
