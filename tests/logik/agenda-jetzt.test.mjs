// Today-Pane: welcher Termin von heute sichtbar sein soll (UOovA)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { agendaNowIndex } = lade();
const t = (end, allDay = false) => ({ allDay, end });

test("laufender Termin, ganztägige übersprungen", () => {
  assert.equal(agendaNowIndex([t(9e9, true), t(500), t(1500), t(3000)], 1000), 2);
});
test("alles vorbei: der letzte mit Uhrzeit", () => {
  assert.equal(agendaNowIndex([t(100), t(200), t(300, true)], 1000), 1);
});
test("nur ganztägige oder keine: -1", () => {
  assert.equal(agendaNowIndex([t(9e9, true)], 1000), -1);
  assert.equal(agendaNowIndex([], 1000), -1);
});
test("Ende genau jetzt gilt als vorbei", () => {
  assert.equal(agendaNowIndex([t(1000), t(2000)], 1000), 1);
});

// Nachbesserung UOovA (25.12.2026): der oben stehende Termin ist auch der gewählte
import { readFileSync } from "node:fs";
test("scrollToAnchor wählt den oberen Termin, bevor die Rolllage gestellt wird", () => {
  const q = readFileSync(new URL("../../extension/api/kalenderfenster.js", import.meta.url), "utf8");
  const start = q.indexOf("const scrollToAnchor = (fresh = false) => {");
  assert.ok(start > 0);
  const body = q.slice(start, q.indexOf("agenda.__mcScrollToAnchor", start));
  const wahl = body.indexOf("agenda.selectedIndex = at");
  assert.ok(wahl > 0, "agenda.selectedIndex = at fehlt");
  assert.ok(wahl < body.indexOf("agenda.scrollTop ="), "Wählen muss vor dem Stellen der Rolllage stehen");
});

// Nachbesserung UOovA (25.12.2026): auch die erste Zeile eines Tages steht AGENDA_GAP unter dem Rand
test("anchorSpot: erste Zeile mit AGENDA_GAP, die Hälftenprüfung rechnet ihn mit", () => {
  const q = readFileSync(new URL("../../extension/api/kalenderfenster.js", import.meta.url), "utf8");
  const start = q.indexOf("const anchorSpot = fresh => {");
  assert.ok(start > 0);
  const body = q.slice(start, q.indexOf("const scrollToAnchor", start));
  assert.ok(!/row: first, gap: 0/.test(body), "erste Zeile ohne Abstand");
  assert.ok(/\+ AGENDA_GAP <= agenda\.clientHeight \/ 2/.test(body), "Hälftenprüfung ohne AGENDA_GAP");
});

// Datum bleibt beim Scrollen oben stehen (Kalender: Today Pane): wie weit die erste Zeile eines Tages unsichtbar reicht
const { agendaDayRests } = lade();
const z = (head, bottom, rest = 0) => ({ head, bottom, rest });
test("agendaDayRests: erste Zeile reicht bis zur Unterkante der letzten Zeile des Tages", () => {
  // Tag 1: drei Zeilen (Unterkanten 30, 60, 90), Tag 2: eine Zeile, Tag 3: zwei Zeilen
  assert.deepEqual(agendaDayRests([z(true, 30), z(false, 60), z(false, 90), z(true, 144), z(true, 200), z(false, 230)]), [60, 0, 0, 0, 30, 0]);
});
test("agendaDayRests: der jetzige Wert steckt schon in der Unterkante und zählt nicht doppelt", () => {
  assert.deepEqual(agendaDayRests([z(true, 90, 60), z(false, 60), z(false, 90)]), [60, 0, 0]);
  // Zeile ist gewachsen: neu gerechnet aus der eigenen Höhe
  assert.deepEqual(agendaDayRests([z(true, 100, 60), z(false, 70), z(false, 100)]), [60, 0, 0]);
});
test("agendaDayRests: Tag mit nur einer Zeile, leere Liste, Zeilen vor dem ersten Datum, nie negativ", () => {
  assert.deepEqual(agendaDayRests([z(true, 40, 12)]), [0]);
  assert.deepEqual(agendaDayRests([]), []);
  assert.deepEqual(agendaDayRests([z(false, 30), z(true, 60), z(false, 90.333)]), [0, 30.33, 0]);
  assert.deepEqual(agendaDayRests([z(true, 50), z(false, 20)]), [0, 0]);
});

// Einblenden der Today-Pane: der graue Kreis wird einmal vor dem ersten Bild gesetzt; die Länge der Tage muss dafür
// frisch sein (sonst reichte die erste Zeile eines Tages noch so weit wie in der zugeklappten Pane, Kreis auf dem Vortag)
test("Einblenden: __mcFollow setzt erst die Länge der Tage neu, dann den Kreis", () => {
  const q = readFileSync(new URL("../../extension/api/kalenderfenster.js", import.meta.url), "utf8");
  const start = q.indexOf("agenda.__mcFollow =");
  assert.ok(start > 0, "agenda.__mcFollow fehlt");
  const body = q.slice(start, q.indexOf("};", start) + 2);
  const rests = body.indexOf("dayRests()"), follow = body.indexOf("follow()");
  assert.ok(rests > 0, "dayRests() fehlt vor dem Setzen des Kreises");
  assert.ok(follow > rests, "follow() muss nach dayRests() kommen");
});
