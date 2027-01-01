// Datumstexte und Initialenbild aus Closures in implementation.js: die Funktion wird aus dem Quelltext geholt und
// mit Attrappen ausgeführt (weekTitle: Titel der Wochenansicht; dateText: Datum in der Mail-Liste eines Kontakts)
process.env.TZ = "Europe/Vienna";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context } = lade();
const quelle = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
// „const name = … => { … };“ samt Einrückung bis zur schließenden Klammer
function hole(name) {
  const m = quelle.match(new RegExp(`\n( +)const ${name} = ((?:\\w+|\\(\\)) => \\{\n[\\s\\S]*?\n)\\1\\};\n`));
  return m[2] + "}";
}

function titel(start, ende) {
  const tag = ([year, month, day]) => ({ year, month: month - 1, day });
  const view = { id: "week-view", startDate: tag(start), endDate: tag(ende), hasAttribute: () => false };
  context.Services.locale.appLocalesAsBCP47 = ["en-US"];
  return vm.runInContext(`((w, monthTitle) => ${hole("weekTitle")})`, context)({ currentView: () => view }, () => "")();
}

test("Wochentitel: ein Monat, über den Monatswechsel, über den Jahreswechsel", () => {
  assert.equal(titel([2026, 11, 1], [2026, 11, 7]), "November 2026");
  assert.equal(titel([2026, 11, 29], [2026, 12, 5]), "Nov – Dec 2026");
  assert.equal(titel([2026, 12, 27], [2027, 1, 2]), "Dec 2026 – Jan 2027");
  // Woche der Umstellung auf Sommerzeit
  assert.equal(titel([2027, 3, 28], [2027, 4, 3]), "Mar – Apr 2027");
});

function datumText(jetzt, wann) {
  class Uhr extends Date {
    constructor(...a) {
      super(...(a.length ? a : [jetzt.getTime()]));
    }
  }
  context.Services.locale.appLocaleAsBCP47 = "en-US";
  const f = vm.runInContext(`((cw, systemTime) => ${hole("dateText")})`, context)({ Date: Uhr }, () => "UHR");
  return f(wann.getTime() * 1000);
}

test("Datum einer Mail: heute mit Uhrzeit, dieses Jahr mit Wochentag, ältere mit Jahr", () => {
  const jetzt = new Date(2027, 0, 1, 0, 5);
  assert.equal(datumText(jetzt, new Date(2027, 0, 1, 0, 0)), "Today, UHR");
  assert.equal(datumText(jetzt, new Date(2026, 11, 31, 23, 59)), "Dec 31, 2026");
  assert.equal(datumText(new Date(2027, 5, 1, 12), new Date(2027, 2, 28, 3, 30)), "Sun, Mar 28");
});

test("Initialenbild: Sonderzeichen werden als Zeichennummern geschrieben, das SVG bleibt heil", () => {
  const bild = vm.runInContext(`(${hole("initialsImage")})`, context);
  const svg = decodeURIComponent(bild("<&\"'>").split(",")[1]);
  assert.ok(svg.includes(">&#60;&#38;&#34;&#39;&#62;</text></svg>"));
  assert.ok(decodeURIComponent(bild("ÄÖ").split(",")[1]).includes(">ÄÖ</text>"));
});
