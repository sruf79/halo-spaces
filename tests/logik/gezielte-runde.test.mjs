// Gezielte Reparaturrunde (Plan Prüfzeit Nr. 3, tests/gezielte_runde.py, docs/release.md): reine Teile – Zeilen aus dem
// Job-Protokoll, „rot im Vorstand = genau die korrigierten Prüfungen“, „nur rote Prüfungen geändert“, Linux voll.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const py = (code) => JSON.parse(execFileSync("python3", ["-c",
  `import json, sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport gezielte_runde as g\n${code}`], { encoding: "utf8" }));

const A = { name: "Kalender: Abstand 8 px", ausdruck: "Kalender:\\ Abstand\\ 8\\ px" };
const B = { name: "Liste: Zeile … hoch", ausdruck: "Liste:\\ Zeile\\ .*\\ hoch" };

test("Protokoll: OK- und FEHLER-Zeilen mit Schritt", () => {
  const log = "mac\tTest hell\t2026-12-04T01:00:00.1Z OK      Kalender: Abstand 8 px\n"
    + "mac\tTest dunkel\t2026-12-04T01:00:01.1Z FEHLER  Kalender: Abstand 8 px – 9 px\nmac\tPaket\t2026-12-04T01:00:02Z sonst\n";
  assert.deepEqual(py(`print(json.dumps(g.zeilen_lesen(${JSON.stringify(log)})))`),
    [["Test hell", "OK", "Kalender: Abstand 8 px"], ["Test dunkel", "FEHLER", "Kalender: Abstand 8 px – 9 px"]]);
});

test("Vorstand: rot genau die korrigierten (auch f-String und bekannter Fehler)", () => {
  const r = py(`print(json.dumps(g.rot_gleich_korrigiert(["Kalender: Abstand 8 px – 9 px", "BEKANNTER FEHLER: Liste: Zeile 3 hoch"],
    ${JSON.stringify([A, B])})))`);
  assert.equal(r[0], true, r[1].join("; "));
});

test("Vorstand: eine weitere rote Prüfung oder eine korrigierte, die grün war, verhindert die gezielte Runde", () => {
  const mehr = py(`print(json.dumps(g.rot_gleich_korrigiert(["Kalender: Abstand 8 px – 9", "Mail: Kopf – rot"], ${JSON.stringify([A])})))`);
  assert.equal(mehr[0], false);
  assert.match(mehr[1][0], /nicht korrigiert: Mail: Kopf/);
  const gruen = py(`print(json.dumps(g.rot_gleich_korrigiert(["Kalender: Abstand 8 px – 9"], ${JSON.stringify([A, B])})))`);
  assert.equal(gruen[0], false);
  assert.match(gruen[1][0], /war im Vorstand auf Mac und Windows nicht rot: Liste/);
  const praefix = py(`print(json.dumps(g.rot_gleich_korrigiert(["Kalender: Abstand 8 px breit – 9"], ${JSON.stringify([A])})))`);
  assert.equal(praefix[0], false, "Name mit gleichem Anfang ist eine andere Prüfung");
});

test("Diff: nur Abschnitte roter Prüfungen; Hilfen, PRELUDE, neue, entfernte und fremde Zeilen verhindern sie", () => {
  const gut = { voll: false, prelude: false, hilfen: [], neu: [], entfernt: [], fremd: [], pruefungen: [A] };
  assert.equal(py(`print(json.dumps(g.nur_rote_geaendert(json.loads(${JSON.stringify(JSON.stringify(gut))}))))`)[0], true);
  for (const [k, v] of [["prelude", true], ["hilfen", ["hilfe"]], ["neu", ["X"]], ["entfernt", ["Y"]], ["fremd", [12]], ["pruefungen", []]]) {
    assert.equal(py(`print(json.dumps(g.nur_rote_geaendert(json.loads(${JSON.stringify(JSON.stringify({ ...gut, [k]: v }))}))))`)[0], false, k);
  }
});

test("Linux voll: vier Teile je Kanal und teile grün; ein Teil fehlt oder teile fehlt: nicht voll", () => {
  const jobs = (n, ohne = "") => [...["release", "beta", "esr"].flatMap(k => Array.from({ length: n }, (_, i) => `linux (${k}, ${i + 1}/${n})`)), "teile"]
    .filter(x => x !== ohne).map(name => ({ name, conclusion: "success" }));
  assert.equal(py(`print(json.dumps(g.linux_voll(${JSON.stringify(jobs(4))})))`)[0], true);
  assert.equal(py(`print(json.dumps(g.linux_voll(${JSON.stringify(jobs(4, "linux (esr, 4/4)"))})))`)[0], false);
  assert.equal(py(`print(json.dumps(g.linux_voll(${JSON.stringify(jobs(4, "teile"))})))`)[0], false);
});

test("Schrittgruppe: alt ein Schritt, neu drei Teile; dunkel nur grün, wenn alle Teile grün", () => {
  const g = (steps) => py(`print(json.dumps(g.schritt_gruppe({"steps": ${JSON.stringify(steps)}}, "Test dunkel")))`);
  const s = (n, c) => ({ name: n, conclusion: c });
  assert.equal(g([s("Test dunkel", "success")]), "success");
  assert.equal(g([1, 2, 3].map((k) => s(`Test dunkel (Teil ${k}/3)`, "success"))), "success");
  assert.equal(g([s("Test dunkel (Teil 1/3)", "success"), s("Test dunkel (Teil 2/3)", "failure"), s("Test dunkel (Teil 3/3)", "success")]), "failure");
  assert.equal(g([1, 2, 3].map((k) => s(`Test dunkel (Teil ${k}/3)`, "skipped"))), "skipped");
  assert.equal(g([s("Test hell (Teil 1/3)", "success")]), null);
  assert.equal(py(`print(json.dumps(g.schritt_stamm("Test hell (Teil 2/3)")))`), "Test hell");
  assert.equal(py(`print(json.dumps(g.schritt_stamm("Test hell")))`), "Test hell");
});
