// „Zurücksetzen“-Haken der Symbolleistenanpassung (Board UWOic): der Aufräumer ist sofort angemeldet; wird er vor
// dem ersten Öffnen des Anpassen-Fensters aufgerufen, löscht er den Merker, setzt „abgebrochen“ (das Warten hängt
// dann nichts mehr ein); ist schon eingehängt, nimmt er den Haken weg
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lade } from "./lader.mjs";

const { toolbarHakenAb } = lade();
const quelle = readFileSync(fileURLToPath(new URL("../../extension/api/oberflaeche.js", import.meta.url)), "utf8");

test("Aufräumer vor dem ersten Öffnen: Merker weg, abgebrochen gesetzt", () => {
  const top = { __mcResetHook: true };
  const w = { fn: null };
  toolbarHakenAb(top, w);
  assert.equal("__mcResetHook" in top, false);
  assert.equal(w.abgebrochen, true);
});

test("Aufräumer nach dem Einhängen: Haken wird weggenommen", () => {
  const top = { __mcResetHook: true };
  let weg = 0;
  toolbarHakenAb(top, { fn: () => weg++ });
  assert.equal(weg, 1);
  assert.equal("__mcResetHook" in top, false);
});

test("hookToolbarReset meldet den Aufräumer vor dem Warten an und prüft danach „abgebrochen“", () => {
  const i = quelle.indexOf("hookToolbarReset(top) {");
  const koerper = quelle.slice(i, i + 2500);
  assert.ok(koerper.indexOf("toolbarHakenAb(top, wegnehmen)") < koerper.indexOf("whenDefined"));
  assert.match(koerper, /whenDefined\([^)]*\)\.then\(\(\) => \{\s*if \(wegnehmen\.abgebrochen\)/);
});
