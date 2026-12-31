// Funktionen aus extension/api/mailliste.js, die bisher ohne Logik-Test waren
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// Werte aus dem vm-Kontext für deepEqual in den eigenen Bereich holen
const roh = x => JSON.parse(JSON.stringify(x));
const mit = (opt) => {
  const x = lade(opt);
  return { ...x, hole: name => vm.runInContext(name, x.context) };
};

// ---- Ordnerliste: Geschwister und umsortierte Konten ----

const li = (name, { aufgeloest = false, kinder = null, tag = "li" } = {}) => ({
  name, localName: tag,
  hasAttribute: a => a == "data-mc-flatten" && aufgeloest,
  querySelector: () => kinder,
});

test("Ordner-Geschwister: nur Zeilen, der aufgelöste Zwischenordner wird durch seine Unterordner ersetzt", () => {
  const { folderSiblings } = lade();
  const gmail = li("[Gmail]", { aufgeloest: true, kinder: { children: [li("Sent"), li("x", { tag: "span" }), li("Spam")] } });
  const list = { children: [li("Inbox"), li("-", { tag: "template" }), gmail, li("Arbeit", { kinder: { children: [li("Unter")] } })] };
  assert.deepEqual(roh(folderSiblings(list).map(r => r.name)), ["Inbox", "Sent", "Spam", "Arbeit"]);
});

test("Ordner-Geschwister: aufgelöste Zeile ohne Unterliste bleibt stehen, verschachtelt aufgelöste werden durchgereicht", () => {
  const { folderSiblings } = lade();
  const innen = li("innen", { aufgeloest: true, kinder: { children: [li("A")] } });
  const aussen = li("aussen", { aufgeloest: true, kinder: { children: [innen, li("B")] } });
  const leer = li("leer", { aufgeloest: true });
  assert.deepEqual(roh(folderSiblings({ children: [aussen, leer] }).map(r => r.name)), ["A", "B", "leer"]);
});

test("Umsortierte Konten: Liste aus der Einstellung, leere Teile fallen weg", () => {
  assert.deepEqual(roh(mit().hole("orderedServers()")), []);
  const x = mit({ prefs: { "extensions.mailcards.foldersOrdered": "server1,,server3," } });
  assert.deepEqual(roh(x.hole("orderedServers()")), ["server1", "server3"]);
});
