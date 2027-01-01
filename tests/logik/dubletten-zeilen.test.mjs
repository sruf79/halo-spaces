// Kontaktliste ohne Dubletten (dedupeRows in implementation.js, Closure): welche Zeile je Gruppe stehen bleibt und
// was sie sich merkt. Die Gruppen kommen als Attrappe, bestContact ist echt
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context } = lade();
const quelle = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
const [, , rumpf] = quelle.match(/\n( +)const dedupeRows = (rows => \{\n[\s\S]*?\n)\1\};\n/);
const dedupeRows = vm.runInContext("((ContactDups) => " + rumpf + "})", context)({ groupsOf: cards => cards.map(c => c.gruppe) });

const zeile = (id, gruppe, { felder = 0, foto = "", buch = "A", nurLesen = false } = {}) => ({
  id,
  card: { gruppe, photoURL: foto, vCardProperties: { entries: Array(felder).fill(0) } },
  directory: { dirName: buch, readOnly: nurLesen },
});

test("Dubletten ausblenden: der vollständigste beschreibbare Eintrag bleibt, Verteilerlisten immer", () => {
  const rows = [
    zeile("a", "g", { felder: 2 }),
    zeile("b", "g", { felder: 3, buch: "B" }),
    zeile("c", "g", { felder: 20, buch: "C", nurLesen: true }),
    zeile("liste", null),
  ];
  const bleibt = [...dedupeRows(rows)];
  assert.deepEqual(bleibt.map(r => r.id), ["b", "liste"]);
  assert.deepEqual([...bleibt[0].mcCluster].map(r => r.id), ["a", "b", "c"]);
  assert.deepEqual([...bleibt[0].mcSources], ["A", "B", "C"]);
  assert.ok(rows.slice(0, 3).every(r => r.mcBest == rows[1]));
});

test("Dubletten ausblenden: ein lokales Foto zählt mehr als eine Web-Adresse; alte Merker fallen weg", () => {
  const rows = [
    zeile("web", "g", { felder: 4, foto: "https://example.invalid/a.jpg" }),
    zeile("lokal", "g", { felder: 1, foto: "file:///a.jpg" }),
  ];
  rows[0].mcCluster = ["alt"];
  assert.deepEqual([...dedupeRows(rows)].map(r => r.id), ["lokal"]);
  assert.equal(rows[0].mcCluster, undefined);
});
