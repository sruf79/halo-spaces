// Kalenderfarben (api/grundlagen.js): Thunderbirds Standardfarbe erscheint im Blau der Palette, gespeichert bleibt sie
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const offen = name => vm.runInContext(name, lade().context);
const kalender = (color, id = "k") => ({ id, getProperty: name => (name == "color" ? color : null) });

test("Standardfarbe (Groß- und Kleinschreibung egal) und Kalender ohne Farbe erscheinen im Blau, andere Farben bleiben", () => {
  const calendarColor = offen("calendarColor");
  for (const c of ["#A8C2E1", "#a8c2e1", "", null, undefined]) {
    assert.equal(calendarColor(kalender(c)), "var(--mt-cal-default, #007AFF)");
  }
  for (const c of ["#A8C2E2", "#34C759", "#ff9500", "red"]) {
    assert.equal(calendarColor(kalender(c)), c);
  }
});

test("ohne Kalender oder bei einem Fehler gilt die Ersatzfarbe der Stelle", () => {
  const calendarColor = offen("calendarColor");
  assert.equal(calendarColor(null, "#8E8E93"), "#8E8E93");
  assert.equal(calendarColor(undefined), "#007AFF");
  assert.equal(calendarColor({ getProperty() { throw new Error("weg"); } }, "#8E8E93"), "#8E8E93");
});

test("Bilder ohne CSS-Variablen bekommen den Wert für Hell oder Dunkel", () => {
  const hex = offen("calendarColorHex");
  assert.equal(hex(kalender("#a8c2e1"), false), "#007AFF");
  assert.equal(hex(kalender("#a8c2e1"), true), "#0A84FF");
  assert.equal(hex(kalender("#34C759"), true), "#34C759");
  assert.equal(hex(null, true, "#8E8E93"), "#8E8E93");
});

test("neuer Kalender: erste freie Farbe der Palette, die Standardfarbe belegt das Blau, voll beginnt sie von vorn", () => {
  const next = offen("nextCalendarColor"), palette = [...offen("CAL_PALETTE")];
  assert.equal(next([]), "#FF3B30");
  assert.equal(next([kalender("#a8c2e1"), kalender("#ff3b30")]), "#FF9500");
  assert.equal(next([...palette.slice(0, 4).map(c => kalender(c)), kalender(null)]), "#5856D6");
  assert.equal(next(palette.map(c => kalender(c))), palette[0]);
});

test("Thunderbirds Farbvariablen: ersetzt samt Schrift, eigene Farben unberührt, nach stop() wieder wie in Thunderbird", () => {
  const { context } = lade();
  const werte = new Map();
  const win = { document: { documentElement: { style: { setProperty: (k, v) => werte.set(k, v) } } } };
  const std = kalender("#A8C2E1", "std"), eigen = kalender("#FFCC00", "eigen");
  const original = function (doc, c) {
    doc.documentElement.style.setProperty(`--calendar-${c.id}-backcolor`, c.getProperty("color"));
    doc.documentElement.style.setProperty(`--calendar-${c.id}-forecolor`, "#222");
  };
  const colorTracker = { windows: new Set([win]), calendars: new Set([std, eigen]), _addCalendarToDocument: original };
  context.ChromeUtils.importESModule = () => ({ cal: { view: { colorTracker, formatStringForCSSRule: s => s, getContrastingTextColor: c => (c == "#007AFF" ? "white" : "#222") } } });
  const farben = vm.runInContext("CalendarColors", context);
  farben.start();
  farben.start(); // (zweimal: nicht doppelt eingehängt)
  assert.equal(werte.get("--calendar-std-backcolor"), "var(--mt-cal-default, #007AFF)");
  assert.equal(werte.get("--calendar-std-forecolor"), "white");
  assert.equal(werte.get("--calendar-eigen-backcolor"), "#FFCC00");
  assert.equal(werte.get("--calendar-eigen-forecolor"), "#222");
  farben.stop();
  assert.equal(colorTracker._addCalendarToDocument, original);
  assert.equal(werte.get("--calendar-std-backcolor"), "#A8C2E1");
  assert.equal(werte.get("--calendar-std-forecolor"), "#222");
});

test("keine Anzeige liest die Kalenderfarbe an der gemeinsamen Stelle vorbei", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const ordner = new URL("../../extension/api/", import.meta.url);
  for (const datei of readdirSync(ordner).filter(f => f.endsWith(".js") && f != "grundlagen.js")) {
    assert.doesNotMatch(readFileSync(new URL(datei, ordner), "utf8"), /getProperty\(["']color["']\)/, datei);
  }
});
