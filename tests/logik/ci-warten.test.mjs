// tests/ci-warten.sh, Frühmeldung (Plan Prüfzeit Nr. 1) mit Schalter: nur mit ~/halo-nacht/fruehmeldung-an meldet es Rot,
// solange der Lauf noch läuft (FEHLER-Zeile in ci-laufend-<Lauf>-<Versuch>.log oder gescheiterter Job), und das nur
// einmal je Lauf und Versuch; ohne die Datei wie früher Rot erst nach Ende des Laufs. gh ist hier nachgebaut
// (HALO_CI_WARTEN_PFAD), es geht nichts ins Netz. Braucht zsh (fehlt es, wird übersprungen).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "ci-warten.sh");
const ZSH = spawnSync("zsh", ["-c", "true"]).status === 0;
const GH = `#!/bin/sh
case "$*" in
  "run list"*) echo 4711 ;;
  *"--json status,conclusion"*) echo "$FAKE_STATUS 5 2" ;;
  *"select(env.NUR_WINDOWS"*) [ -n "$FAKE_ROT" ] && echo "99 linux (esr, 1/2)" ;;
  *"--json jobs"*) echo "  linux (esr, 1/2): $FAKE_JOB" ;;
esac
exit 0
`;

const umgebung = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-warten-"));
  fs.mkdirSync(path.join(dir, "bin")); fs.mkdirSync(path.join(dir, "halo-nacht"));
  fs.writeFileSync(path.join(dir, "bin", "gh"), GH, { mode: 0o755 });
  const lauf = (env = {}) => spawnSync("zsh", [SKRIPT, "HEAD", "0"], { encoding: "utf8", env: { ...process.env, HOME: dir,
    HALO_CI_WARTEN_PFAD: path.join(dir, "bin"), FAKE_STATUS: "in_progress ", FAKE_JOB: "in_progress", ...env } });
  const fehler = () => fs.writeFileSync(path.join(dir, "halo-nacht", "ci-laufend-4711-2.log"), "2026-12-04T12:00:00Z darwin hell FEHLER  Probe – rot\n");
  const an = () => fs.writeFileSync(path.join(dir, "halo-nacht", "fruehmeldung-an"), "");
  return { dir, lauf, fehler, an, weg: () => fs.rmSync(dir, { recursive: true, force: true }) };
};

test("Schalter aus (Standard): FEHLER-Zeile und gescheiterter Job melden kein Rot, solange der Lauf läuft", { skip: !ZSH }, () => {
  const u = umgebung();
  try {
    u.fehler();
    const r = u.lauf({ FAKE_ROT: "1" });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stdout, /läuft noch/);
    assert.ok(!fs.existsSync(path.join(u.dir, "halo-nacht", "ci-laufend-4711-2.gemeldet")));
  } finally { u.weg(); }
});

test("Schalter aus: nach Ende des Laufs Rot wie bisher", { skip: !ZSH }, () => {
  const u = umgebung();
  try {
    const r = u.lauf({ FAKE_STATUS: "completed failure" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /: rot nach 5 Min\./);
  } finally { u.weg(); }
});

test("Schalter an: FEHLER-Zeile meldet Rot, ein zweiter Aufruf wartet wieder aufs Ende", { skip: !ZSH }, () => {
  const u = umgebung();
  try {
    u.an(); u.fehler();
    const r = u.lauf();
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /rot \(Frühmeldung: FEHLER-Zeile auf neon;/);
    assert.match(r.stdout, /darwin hell FEHLER {2}Probe – rot/);
    const r2 = u.lauf({ FAKE_ROT: "1" });
    assert.equal(r2.status, 2, r2.stdout + r2.stderr);
  } finally { u.weg(); }
});

test("Schalter an: gescheiterter Job meldet Rot auch ohne FEHLER-Zeile", { skip: !ZSH }, () => {
  const u = umgebung();
  try {
    u.an();
    const r = u.lauf({ FAKE_ROT: "1" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /Frühmeldung: gescheitert: linux \(esr, 1\/2\)/);
  } finally { u.weg(); }
});
