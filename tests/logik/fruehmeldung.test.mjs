// Frühmeldung (Plan Prüfzeit Nr. 1): halo_test.py schreibt jede FEHLER-Zeile sofort in eine Datei auf neon, die
// tests/ci-warten.sh liest, solange der CI-Lauf noch läuft. Geprüft werden die reinen Funktionen fruehmeldung_datei
// und fruehmeldung_zeile sowie fehler_ausgeben mit einer Probedatei (ohne Thunderbird, macOS und Linux).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const py = code => JSON.parse(execFileSync("python3", ["-c", `import json, sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport halo_test as h\n${code}`], { encoding: "utf8" }));

test("Datei: im CI-Job auf neon je Lauf und Versuch", () => {
  assert.equal(py(`print(json.dumps(h.fruehmeldung_datei({"GITHUB_RUN_ID": "4711", "GITHUB_RUN_ATTEMPT": "2"}, "/n", True)))`), "/n/ci-laufend-4711-2.log");
  assert.equal(py(`print(json.dumps(h.fruehmeldung_datei({"GITHUB_RUN_ID": "4711"}, "/n", True)))`), "/n/ci-laufend-4711-1.log");
});

test("Datei: keine ohne CI-Lauf, ohne ~/halo-nacht (GitHub-Rechner) oder mit HALO_FRUEHMELDUNG=aus", () => {
  assert.equal(py(`print(json.dumps(h.fruehmeldung_datei({}, "/n", True)))`), null);
  assert.equal(py(`print(json.dumps(h.fruehmeldung_datei({"GITHUB_RUN_ID": "4711"}, "/n", False)))`), null);
  assert.equal(py(`print(json.dumps(h.fruehmeldung_datei({"GITHUB_RUN_ID": "x; rm"}, "/n", True)))`), null);
  assert.equal(py(`print(json.dumps(h.fruehmeldung_datei({"GITHUB_RUN_ID": "4711", "HALO_FRUEHMELDUNG": "aus"}, "/n", True)))`), null);
  assert.equal(py(`print(json.dumps(h.fruehmeldung_datei({"HALO_FRUEHMELDUNG": "/tmp/f.log"}, "/n", False)))`), "/tmp/f.log");
});

test("Zeile: UTC-Zeit, Art, FEHLER-Zeile in einer Zeile", () => {
  assert.equal(py(`print(json.dumps(h.fruehmeldung_zeile("FEHLER  Name – a\\nb", "darwin hell", 0)))`),
    "1970-01-01T00:00:00Z darwin hell FEHLER  Name – a b\n");
  assert.ok(py(`print(json.dumps(h.fruehmeldung_zeile("FEHLER  " + "x" * 900, "windows hell", 0)))`).length < 450);
});

test("fehler_ausgeben: Ausgabe wie bisher und sofort in der Datei; ohne Datei nur Ausgabe", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frueh-"));
  const datei = path.join(dir, "f.log");
  try {
    const aus = execFileSync("python3", ["-c", `import sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport halo_test as h
h.fehler_ausgeben("FEHLER  ohne Datei")
h.FRUEH, h.FRUEH_ART = ${JSON.stringify(datei)}, "darwin dunkel"
h.fehler_ausgeben("FEHLER  Erste – kaputt")
h.fehler_ausgeben("FEHLER  Zweite – kaputt")`], { encoding: "utf8" });
    assert.equal(aus, "FEHLER  ohne Datei\nFEHLER  Erste – kaputt\nFEHLER  Zweite – kaputt\n");
    const zeilen = fs.readFileSync(datei, "utf8").trimEnd().split("\n");
    assert.equal(zeilen.length, 2);
    assert.match(zeilen[0], /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ darwin dunkel FEHLER {2}Erste – kaputt$/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
