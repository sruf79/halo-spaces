// Schnellfenster: Fälligkeit ohne Uhrzeit zeigt nur das Datum und grau „Add Time“ (designer 25.12.2026)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

const lies = p => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const kf = lies("extension/api/kalenderfenster.js");
const sp = lies("chrome/spaces.css");

test("Schnellfenster: gespeichert wird ohne Uhrzeit, wenn kein Zeitfeld dasteht (nicht nur bei übernommener Fälligkeit)", () => {
  assert.ok(kf.includes("toCal(due, !f.dueTime.value)"));
  assert.ok(!kf.includes("__mcKeep?.due && !f.dueTime.value"));
});

test("Schnellfenster: „Add Time“ steht in der Zeile Fällig, setzt die nächste volle Stunde und ist bei Zurücksetzen und Wiederherstellen berücksichtigt", () => {
  assert.match(kf, /f\.addTime = el\("button", \{ type: "button", class: "mc-qc-addtime" \}, tr\("Add Time"\)\)/);
  assert.match(kf, /row\(tr\("Due"\), "mc-td", f\.hasDue, f\.dueDate, f\.dueTime, f\.addTime\)/);
  assert.match(kf, /toggleAttribute\("data-due-notime", !f\.dueTime\.value\)/);
  assert.match(kf, /f\.addTime\.addEventListener\("click"/);
  assert.match(kf, /Math\.min\(wallHM\(zoneNow\(\)\)\[0\] \+ 1, 23\)/);
  assert.match(kf, /root\.removeAttribute\("data-due-notime"\)/);
  assert.match(kf, /attributes: \["data-expanded", "data-allday", "data-due", "data-due-notime", "data-tz"\]/);
});

test("Schnellfenster: ohne Uhrzeit ist das Zeitfeld weg und „Add Time“ grau da (spaces.css)", () => {
  assert.ok(sp.includes('.mc-qc[data-due-notime] .mc-td .mc-time-edit'));
  assert.ok(sp.includes(".mc-qc-addtime"));
});

test("Texte: „Add Time“ ist in allen vier Sprachen übersetzt", () => {
  const x = lade();
  assert.equal(x.DE["Add Time"], "Uhrzeit hinzufügen");
  assert.equal(x.FR["Add Time"], "Ajouter une heure");
  assert.equal(x.ES["Add Time"], "Añadir hora");
  assert.equal(x.IT["Add Time"], "Aggiungi orario");
});
