// Löschtaste auf eigenen Bedienelementen (strayDeleteKey, hookStrayDelete in extension/api/implementation.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

const impl = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
const ml = readFileSync(new URL("../../extension/api/mailliste.js", import.meta.url), "utf8");

// Ziel-Attrappe: liegt in genau einer Zone; closest prüft den Wortlaut der Zonenliste
const ziel = (zone, { localName = "li", type, editierbar = false } = {}) => ({
  localName, type, isContentEditable: editierbar,
  closest: sel => (zone && sel.split(", ").includes(zone) ? {} : null),
});
const taste = (key, target, mod = {}) => ({ key, target, ...mod });

test("Löschtaste: Entf und Rücktaste auf Zeilen des Suchabschnitts werden abgebrochen", () => {
  const { strayDeleteKey } = lade();
  assert.equal(strayDeleteKey(taste("Delete", ziel("li.mc-search-row"))), true);
  assert.equal(strayDeleteKey(taste("Backspace", ziel("li.mc-search-row"))), true);
});

test("Löschtaste: auch Pfeil der Abschnitte, Aufgabenlisten, New List und Zeitfelder", () => {
  const { strayDeleteKey } = lade();
  for (const zone of [".mc-mode-twisty", "#mcTaskLists", "#mcNewList", ".mc-time-seg"]) {
    assert.equal(strayDeleteKey(taste("Delete", ziel(zone))), true, zone);
    assert.equal(strayDeleteKey(taste("Backspace", ziel(zone))), true, zone);
  }
});

test("Löschtaste: Umschalt+Entf wird abgebrochen, Befehl, Steuerung und Wahl bleiben bei Thunderbird", () => {
  const { strayDeleteKey } = lade();
  const z = ziel("li.mc-search-row");
  assert.equal(strayDeleteKey(taste("Delete", z, { shiftKey: true })), true);
  assert.equal(strayDeleteKey(taste("Backspace", z, { metaKey: true })), false);
  assert.equal(strayDeleteKey(taste("Delete", z, { ctrlKey: true })), false);
  assert.equal(strayDeleteKey(taste("Backspace", z, { altKey: true })), false);
});

test("Löschtaste: im Schnellfenster tippt sie in Textfeldern, sonst wird sie abgebrochen", () => {
  const { strayDeleteKey } = lade();
  const q = o => ziel("#mcQuickPanel", o);
  assert.equal(strayDeleteKey(taste("Backspace", q({ localName: "input", type: "text" }))), false);
  assert.equal(strayDeleteKey(taste("Backspace", q({ localName: "textarea" }))), false);
  assert.equal(strayDeleteKey(taste("Backspace", q({ editierbar: true }))), false);
  assert.equal(strayDeleteKey(taste("Backspace", q({ localName: "input", type: "checkbox" }))), true);
  assert.equal(strayDeleteKey(taste("Backspace", q({ localName: "select" }))), true);
  assert.equal(strayDeleteKey(taste("Backspace", q({ localName: "button" }))), true);
});

test("Löschtaste: ohne Zone und mit anderen Tasten bleibt alles bei Thunderbird", () => {
  const { strayDeleteKey } = lade();
  assert.equal(strayDeleteKey(taste("Delete", ziel(null))), false);
  for (const key of ["Enter", "a", "ArrowDown"]) {
    assert.equal(strayDeleteKey(taste(key, ziel("li.mc-search-row"))), false, key);
  }
});

test("Löschtaste: der Hörer hängt am Hauptfenster und an jedem Mail-Tab, in der Einfangphase", () => {
  assert.match(impl, /this\.hookMinWindowWidth\(w\);\s*this\.hookStrayDelete\(w\);/);
  assert.match(ml, /safely\("stray delete", \(\) => this\.hookStrayDelete\(win\)\);/);
  const h = impl.slice(impl.indexOf("  hookStrayDelete(win) {"));
  assert.match(h.slice(0, 500), /win\.addEventListener\("keydown", onKey, true\)/);
  assert.match(h.slice(0, 500), /this\.addWinRestorer\(win, \(\) => win\.removeEventListener\("keydown", onKey, true\)\)/);
});
