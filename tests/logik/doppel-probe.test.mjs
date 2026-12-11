// Probeschalter HALO_DOPPEL_PROBE=1 (Plan Prüfzeit Nr. 11): nur mit dem Schalter wartet ein von Hand gestarteter Lauf
// nicht auf die andere Plattform; die Sperre gegen Wartung bleibt, in der CI wirkt der Schalter nie. Geprüft werden
// die reinen Funktionen aus halo_test.py und lock_zweck aus vm_frisch.py (ohne Thunderbird, ohne VM).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const py = code => JSON.parse(execFileSync("python3", ["-c", `import json, sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport halo_test as h\n${code}`], { encoding: "utf8" }));

test("Schalter: nur HALO_DOPPEL_PROBE=1 von Hand, nie in der CI", () => {
  assert.equal(py(`print(json.dumps(h.doppel_probe({})))`), false);
  assert.equal(py(`print(json.dumps(h.doppel_probe({"HALO_DOPPEL_PROBE": "0"})))`), false);
  assert.equal(py(`print(json.dumps(h.doppel_probe({"HALO_DOPPEL_PROBE": "ja"})))`), false);
  assert.equal(py(`print(json.dumps(h.doppel_probe({"HALO_DOPPEL_PROBE": "1"})))`), true);
  assert.equal(py(`print(json.dumps(h.doppel_probe({"HALO_DOPPEL_PROBE": "1", "GITHUB_ACTIONS": "true"})))`), false);
  assert.equal(py(`print(json.dumps(h.doppel_probe({"HALO_DOPPEL_PROBE": "1", "GITHUB_RUN_ID": "4711"})))`), false);
});

test("Windows-Lauf: wartet auf einen Mac-Lauf, mit Schalter nicht", () => {
  assert.equal(py(`print(json.dumps(h.vm_lauf_sperrt(False, True)))`), true);
  assert.equal(py(`print(json.dumps(h.vm_lauf_sperrt(True, True)))`), false);
  assert.equal(py(`print(json.dumps(h.vm_lauf_sperrt(False, False)))`), false);
});

test("Mac-Lauf: wartet auf die VM-Sperre, mit Schalter nur nicht auf einen Lauf in der VM; Wartung sperrt weiter", () => {
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(False, True, "lauf")))`), true);
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(True, True, "lauf")))`), false);
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(True, True, "wartung")))`), true);
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(True, True, None)))`), true);
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(True, False, None)))`), false);
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(False, False, None)))`), false);
});

test("lock_zweck liest den Zweck der lebenden Sperre", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sperre-"));
  const datei = path.join(dir, "lauf.lock");
  try {
    const z = () => py(`import vm_frisch as v\nv.VM_LOCK = ${JSON.stringify(datei)}\nprint(json.dumps(v.lock_zweck()))`);
    assert.equal(z(), null);
    fs.writeFileSync(datei, `${process.pid} 2026-12-11 10:00:00 wartung\n`);
    assert.equal(z(), "wartung");
    fs.writeFileSync(datei, `${process.pid} 2026-12-11 10:00:00 lauf\n`);
    assert.equal(z(), "lauf");
    fs.writeFileSync(datei, `999999999 2026-12-11 10:00:00 lauf\n`); // tot
    assert.equal(z(), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
