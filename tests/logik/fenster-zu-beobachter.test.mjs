// Fenster zu: Beobachter am Sammelkalender sofort abmelden (Kalendersuche, Zähler der Aufgabenlisten)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const impl = ["aufgaben.js", "implementation.js"].map(f => readFileSync(new URL("../../extension/api/" + f, import.meta.url), "utf8")).join("\n");
const nach = (anker, zeilen) => impl.slice(impl.indexOf(anker)).split("\n").slice(0, zeilen + 1).join("\n");

test("Kalendersuche: beim Schließen des Fensters wird der Beobachter abgemeldet", () => {
  const t = nach("this.restorers.push(() => CalSearch.remove(w));", 6);
  assert.match(t, /w\.addEventListener\("unload", \(\) => w\.__mcCalSearch && CalSearch\.unwatch\(w\), \{ once: true \}\)/);
});

test("Aufgabenlisten: beim Schließen des Fensters wird der Zähler abgemeldet", () => {
  const t = nach("composite.addObserver(observer);", 8);
  assert.match(t, /win\.addEventListener\("unload"/);
  assert.match(t, /composite\.removeObserver\(observer\)/);
});
