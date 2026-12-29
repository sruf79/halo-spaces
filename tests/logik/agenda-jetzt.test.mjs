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
