// Mac- und Windows-Läufe dürfen gleichzeitig laufen (Maintainer 12.12.2026 nach der Probe Plan Prüfzeit Nr. 11): ein
// von Hand gestarteter Lauf wartet nicht auf die andere Plattform, außer mit dem Rückweg HALO_NACHEINANDER=1; die
// Sperre gegen Wartung bleibt; seit dem zweiten Runner (Maintainer 19.12.2026 über director) auch in der CI gleichzeitig,
// Rückweg dort über test.yml. Geprüft werden die reinen Funktionen aus
// halo_test.py und lock_zweck aus vm_frisch.py (ohne Thunderbird, ohne VM).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const py = code => JSON.parse(execFileSync("python3", ["-c", `import json, sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport halo_test as h\n${code}`], { encoding: "utf8" }));

test("Standard gleichzeitig, auch in der CI; Rückweg HALO_NACHEINANDER=1, auch in der CI", () => {
  const g = env => py(`print(json.dumps(h.gleichzeitig_erlaubt(${JSON.stringify(env)})))`);
  assert.equal(g({}), true);
  assert.equal(g({ HALO_NACHEINANDER: "0" }), true);
  assert.equal(g({ HALO_NACHEINANDER: "ja" }), true);
  assert.equal(g({ HALO_NACHEINANDER: "1" }), false);
  assert.equal(g({ GITHUB_ACTIONS: "true" }), true);
  assert.equal(g({ GITHUB_RUN_ID: "4711" }), true);
  assert.equal(g({ GITHUB_ACTIONS: "true", GITHUB_RUN_ID: "4711" }), true);
  assert.equal(g({ GITHUB_ACTIONS: "true", GITHUB_RUN_ID: "4711", HALO_NACHEINANDER: "1" }), false);
  // der frühere Probeschalter ändert nichts mehr, auch nicht in der CI
  assert.equal(g({ HALO_DOPPEL_PROBE: "1", GITHUB_ACTIONS: "true" }), true);
  assert.equal(g({ HALO_DOPPEL_PROBE: "0" }), true);
});

test("Windows-Lauf: wartet auf einen Mac-Lauf nur nacheinander", () => {
  assert.equal(py(`print(json.dumps(h.vm_lauf_sperrt(False, True)))`), true);
  assert.equal(py(`print(json.dumps(h.vm_lauf_sperrt(True, True)))`), false);
  assert.equal(py(`print(json.dumps(h.vm_lauf_sperrt(False, False)))`), false);
});

test("Mac-Lauf: wartet gleichzeitig nicht auf einen Lauf in der VM, nacheinander auf jede Sperre; Wartung sperrt immer", () => {
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(False, True, "lauf")))`), true);
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(True, True, "lauf")))`), false);
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(True, True, "wartung")))`), true);
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(True, True, "vm-frisch")))`), true);
  assert.equal(py(`print(json.dumps(h.mac_lauf_sperrt(True, True, "lauf linux")))`), true); // Linux-VM sperrt weiter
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
    fs.writeFileSync(datei, `${process.pid} 2026-12-11 10:00:00 lauf linux\n`); // Linux-VM (linux_vm.sperre_nehmen)
    assert.equal(z(), "lauf linux");
    fs.writeFileSync(datei, `${process.pid} 2026-12-11 10:00:00\n`); // ohne Zweck
    assert.equal(z(), null);
    fs.writeFileSync(datei, `999999999 2026-12-11 10:00:00 lauf\n`); // tot
    assert.equal(z(), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
