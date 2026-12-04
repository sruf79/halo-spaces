// Wiederholung im selben Job (Plan Prüfzeit Nr. 6, tests/halo_test.py --wiederholen): Bereich einer Prüfung und Plan der
// Wiederholung – jede rote Prüfung mit allen vorangehenden Prüfungen ihres Bereichs, höchstens 5 rote.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const py = (code) => JSON.parse(execFileSync("python3", ["-c",
  `import json, sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport halo_test as h\n${code}`], { encoding: "utf8" }));
const R = (ergebnisse) => JSON.stringify(ergebnisse.map(([n, ok]) => [n, ok, ""]));

test("Bereich: Teil vor dem ersten Doppelpunkt, ohne „BEKANNTER FEHLER: “", () => {
  assert.deepEqual(py(`print(json.dumps([h.bereich_von(x) for x in ["Kalender: Woche: Kopf", "BEKANNTER FEHLER: Today-Pane: Glas", "Ohne"]]))`),
    ["Kalender", "Today-Pane", "Ohne"]);
});

test("Plan: rote Prüfung mit allen vorangehenden ihres Bereichs in der Reihenfolge, andere Bereiche nicht", () => {
  const r = [["Kalender: A", true], ["Mail: B", true], ["Kalender: C", true], ["Kalender: D", false], ["Kalender: E", true], ["Mail: F", false]];
  assert.deepEqual(py(`print(json.dumps(h.wiederholung_plan(json.loads(${JSON.stringify(R(r))}))))`),
    [["Kalender: D", ["Kalender: A", "Kalender: C"]], ["Mail: F", ["Mail: B"]]]);
});

test("Plan: mehr als 5 rote Prüfungen – keine Wiederholung (echter Fehler); keine rote – nichts", () => {
  const sechs = Array.from({ length: 6 }, (_, i) => [`X: ${i}`, false]);
  assert.equal(py(`print(json.dumps(h.wiederholung_plan(json.loads(${JSON.stringify(R(sechs))}))))`), null);
  assert.equal(py(`print(json.dumps(h.wiederholung_plan(json.loads(${JSON.stringify(R(sechs.slice(0, 5)))}))))`).length, 5);
  assert.equal(py(`print(json.dumps(h.wiederholung_plan(json.loads(${JSON.stringify(R([["X: 1", true]]))}))))`), null);
});
