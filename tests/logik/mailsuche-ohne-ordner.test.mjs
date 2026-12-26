// Mailsuche: fehlt der Suchordner („Lokale Ordner“ nicht bereit), endet der Lauf still
// statt „mail search error … this.virtualFolder is null“ zu melden
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

test("Mailsuche ohne Suchordner: kein Wurf, kein Fehlerprotokoll, Lauf beendet, Listenkopf aktualisiert", () => {
  const { context } = lade();
  const gemeldet = [];
  context.log = (...a) => gemeldet.push(a);
  const Klasse = vm.runInContext("EnhancerMailkarten", context);
  const entfernt = [];
  const a3 = { document: { documentElement: { removeAttribute: n => entfernt.push(n), setAttribute() {} } } };
  const run = { term: "x", created: 0 };
  let kopf = 0;
  const diese = { searchRun: run, searchFolder: () => null, updateListHeader: () => kopf++ };
  Klasse.prototype.startMailSearch.call(diese, {}, a3, null, run, null);
  assert.deepEqual(gemeldet, []);
  assert.equal(diese.searchRun, null);
  assert.ok(entfernt.includes("mc-search-stage"));
  assert.equal(kopf, 1);
});
