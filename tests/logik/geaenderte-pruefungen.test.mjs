// Geänderte Prüfungen vor dem Push (Plan Prüfzeit Nr. 9, tests/geaenderte_pruefungen.py): welche Prüfungen ein Diff von
// halo_test.py betrifft, der Ausdruck für --only und ob sie auch dunkel laufen müssen (Farbe, Schatten, Licht, Kante).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const py = (code, ...a) => JSON.parse(execFileSync("python3", ["-c",
  `import json, re, sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport geaenderte_pruefungen as g\n${code}`, ...a], { encoding: "utf8" }));

const ALT = `PRELUDE = r"""
const x = 1;
"""


def hilfe(m):
    return m


def run_checks(m, results):
    def eins():
        return True, ""
    check("Eins: Abstand 8 px", eins, results)

    def zwei():
        return hilfe(m), ""
    check("Zwei: Schatten der Karte", zwei, results)

    def drei():
        return True, ""
    check(f"Drei {m}: Text", drei, results)
`;
// Zeilen: PRELUDE 1–3, hilfe 6–7, run_checks ab 10; eins 11–13, zwei 14–17, drei 18–21
const lauf = (neu, zeilen) => py(`e = g.betroffen(sys.argv[1], sys.argv[2], set(json.loads(sys.argv[3])))
e["ausdruck"] = g.only_ausdruck(e["liste"]); e["dunkel"] = g.dunkel_noetig(e["liste"]); del e["liste"]
print(json.dumps(e))`, neu, ALT, JSON.stringify(zeilen));

test("Diff -U0: geänderte Zeilen der neuen Seite, reine Löschung an der Stelle", () => {
  assert.deepEqual(py(`print(json.dumps(sorted(g.geaenderte_zeilen(sys.argv[1]))))`,
    "@@ -3 +3 @@\n-a\n+b\n@@ -10,2 +10,3 @@\n@@ -20,2 +21,0 @@\n"), [3, 10, 11, 12, 21, 22]);
});

test("Zeile in der Prüffunktion: nur diese Prüfung, mit --only-Ausdruck", () => {
  const e = lauf(ALT, [12]);
  assert.deepEqual([e.neu, e.geaendert, e.voll], [[], ["Eins: Abstand 8 px"], false]);
  assert.equal(e.ausdruck, "Eins: Abstand 8 px");
  assert.deepEqual(e.dunkel, []);
});

test("geänderte Hilfe: jede Prüfung, die sie nennt; Schatten heißt auch dunkel", () => {
  const e = lauf(ALT, [7]);
  assert.deepEqual([e.geaendert, e.hilfen], [["Zwei: Schatten der Karte"], ["hilfe"]]);
  assert.deepEqual(e.dunkel, ["Zwei: Schatten der Karte"]);
});

test("neue Prüfung und f-String-Name als Ausdruck mit .*", () => {
  const neu = ALT + `
    def vier():
        return True, ""
    check("Vier: neu (mit Klammern)", vier, results)
`;
  const e = lauf(neu, [22, 23, 24, 25]);
  assert.deepEqual([e.neu, e.geaendert], [["Vier: neu (mit Klammern)"], []]);
  assert.equal(e.ausdruck, "Vier: neu \\(mit Klammern\\)");
  assert.ok(py(`print(json.dumps(bool(re.search(g.only_ausdruck(g.betroffen(sys.argv[1], sys.argv[1], {20})["liste"]), "Drei 5: Text"))))`, ALT));
});

test("PRELUDE oder check() geändert: voller Lauf, kein Ausdruck", () => {
  assert.equal(lauf(ALT, [2]).voll, true);
  assert.equal(lauf("def check(name, fn, results):\n    pass\n\n\n" + ALT, [1]).voll, true);
});

test("ohne Änderung nichts zu prüfen", () => {
  const e = lauf(ALT, []);
  assert.deepEqual([e.neu, e.geaendert, e.entfernt, e.ausdruck], [[], [], [], ""]);
});
