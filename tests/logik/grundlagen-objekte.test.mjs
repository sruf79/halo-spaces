// Kleine Methoden aus api/grundlagen.js: Logo-Speicher aufräumen und schreiben, Fotonamen, Design in allen Dokumenten,
// Plätze der Toolbar beim Start, Kalender neu einfärben
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const hole = (name, opt) => {
  const g = lade(opt);
  return { g, o: vm.runInContext(name, g.context) };
};

test("LogoCache.aufraeumen: Abgelaufene und zu große fallen weg, über 500 die am längsten ungenutzten", () => {
  const { o: LogoCache } = hole("LogoCache");
  const c = Object.create(LogoCache.prototype);
  const jetzt = 1e12;
  c.jetzt = () => jetzt;
  c.entries = { alt: { t: 0, src: "x" }, gross: { t: jetzt, src: "x".repeat(64 * 1024 + 1) }, gut: { t: jetzt, src: "x" } };
  assert.equal(c.aufraeumen(), true);
  assert.deepEqual(Object.keys(c.entries), ["gut"]);
  assert.equal(c.aufraeumen(), false);
  c.entries = Object.fromEntries(Array.from({ length: 502 }, (_, i) => ["d" + i, { t: jetzt, u: jetzt - 1000 + i, src: "x" }]));
  assert.equal(c.aufraeumen(), true);
  assert.equal(Object.keys(c.entries).length, 500);
  assert.ok(!c.entries.d0 && !c.entries.d1 && c.entries.d2);
});

test("LogoCache.scheduleSave: ein Zeitgeber, höchstens ein Schreiben je Minute, nach close nichts", async () => {
  const { o: LogoCache } = hole("LogoCache");
  const c = Object.create(LogoCache.prototype);
  const geplant = [];
  let geschrieben = 0;
  Object.assign(c, { jetzt: () => 100000, lastSave: 90000, saveTimer: null, closed: false,
    plane: (fn, ms) => geplant.push({ fn, ms }), schreiben: async () => geschrieben++ });
  c.scheduleSave();
  c.scheduleSave();
  assert.deepEqual([geplant.length, geplant[0].ms, c.dirty], [1, 50000, true]);
  await geplant[0].fn();
  assert.equal(geschrieben, 1);
  c.lastSave = 0;
  c.scheduleSave();
  assert.equal(geplant[1].ms, 2000);
  c.closed = true;
  await geplant[1].fn();
  c.scheduleSave();
  assert.deepEqual([geschrieben, geplant.length], [1, 2]);
});

test("MacPhotos: Namen ohne Unterschied in Schreibweise und Leerraum, Adresse vor Name, Fassung an der Datei-URL", () => {
  const { g, o } = hole("MacPhotos");
  assert.equal(o.norm("  Anna \t O\u0308l "), "anna öl");
  assert.equal(o.norm(undefined), "");
  o.byEmail.set("a@example.invalid", "/a");
  o.byName.set("anna öl", "/n");
  assert.equal(o.lookup(["", "A@Example.invalid"], "Anna Öl"), "/a");
  assert.equal(o.lookup([], "ANNA  ÖL"), "/n");
  assert.equal(o.lookup([], "Ben"), null);
  g.context.PathUtils = { toFileURI: p => "file://" + p };
  o.version = 3;
  assert.equal(o.fileURL("/a"), "file:///a?v=3");
});

test("ToolbarStart.inPlace: gleiche Knöpfe, höchstens 1 px daneben", () => {
  const { o } = hole("ToolbarStart");
  assert.equal(o.inPlace({ a: 10, b: 20 }, { a: 11, b: 19 }), true);
  assert.equal(o.inPlace({ a: 10 }, { a: 12 }), false);
  assert.equal(o.inPlace({ a: 10 }, { a: 10, b: 20 }), false);
  assert.equal(o.inPlace({ a: 10 }, { b: 10 }), false);
});

test("ThemeSheet: alle Dokumente samt Inhalts-Tabs einmal; Entfernen räumt nur geladene", () => {
  const { g, o } = hole("ThemeSheet");
  const weg = [];
  const fenster = uri => ({ __mcTheme: uri, windowUtils: { USER_SHEET: 1, removeSheetUsingURIString: u => weg.push(u) } });
  const a = { window: fenster("u1") }, b = { window: fenster(undefined) }, c = { window: null };
  const top = { browsingContext: { getAllBrowsingContextsInSubtree: () => [a, b] },
    document: { querySelectorAll: () => [{ browsingContext: { getAllBrowsingContextsInSubtree: () => [b, c] } }, {}] } };
  assert.equal(o.contexts(top).size, 3);
  assert.equal(o.contexts(null).size, 0);
  g.context.Services.wm.getEnumerator = () => [top];
  o.removeAll();
  assert.deepEqual(weg, ["u1"]);
  assert.equal("__mcTheme" in a.window, false);
});
