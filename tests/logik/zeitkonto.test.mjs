// Zeitkonto (Plan Prüfzeit Nr. 5a): halo_test.py misst je Prüfung Zahl und Wartezeit von ruhig() (getrennt: bis zur
// Höchstzeit), bis()/until(), stabil(), wait() und time.sleep und gibt sie am Laufende aus (zeitkonto_zeilen).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const zeilen = (eintraege, gesamt) => JSON.parse(execFileSync("python3", ["-c",
  `import json, sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport halo_test as h\nprint(json.dumps(h.zeitkonto_zeilen(json.loads(sys.argv[1]), ${gesamt})))`,
  JSON.stringify(eintraege)], { encoding: "utf8" }));

test("Summen je Warte-Hilfe in fester Reihenfolge mit Anteil an der Dauer", () => {
  const z = zeilen([
    ["A", 60, { "bis": [2, 6000], "ruhig": [10, 3000], "ruhig bis Höchstzeit": [1, 1000] }],
    ["B", 60, { "ruhig": [5, 1500], "time.sleep": [1, 8000] }],
  ], 120);
  assert.match(z[0], /^Zeitkonto der Warte-Hilfen: 0\.3 von 2\.0 Min\. \(16 %/);
  assert.deepEqual(z.slice(1, 5).map(l => l.trim().split(/\s{2,}/)[0]), ["ruhig", "ruhig bis Höchstzeit", "bis", "time.sleep"]);
  assert.match(z[1], /ruhig\s+15×\s+0\.1 Min\.\s+\(4 %\)/);
});

test("je Prüfung eine ZEIT-Zeile, meiste Wartezeit zuerst, mit Aufschlüsselung", () => {
  const z = zeilen([
    ["wenig", 10, { "ruhig": [1, 100] }],
    ["viel", 20, { "wait": [2, 4000], "ruhig": [3, 900] }],
    ["nichts", 1, {}],
  ], 31);
  const zeit = z.filter(l => l.startsWith("ZEIT  "));
  assert.equal(zeit.length, 3);
  assert.match(zeit[0], /^ZEIT\s+4\.9 s von\s+20\.0 s {2}viel {2}\[ruhig 3×\/0\.9 s, wait 2×\/4\.0 s\]$/);
  assert.match(zeit[1], /wenig/);
  assert.match(zeit[2], /^ZEIT\s+0\.0 s von\s+1\.0 s {2}nichts$/);
});

test("ohne Prüfungen oder Dauer kein Absturz", () => {
  assert.match(zeilen([], 0)[0], /0\.0 von 0\.0 Min\. \(\?/);
});
