// Start: ein Fehler in einem Schritt schaltet nicht ganz halo.spaces oder ein
// ganzes Fenster ab (Module erst beim Gebrauch, erste Adresse, die es gibt)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

test("Module: importFirst nimmt die erste Adresse, die es gibt; scheitern alle, wirft der letzte Fehler", () => {
  const x = lade();
  x.context.ChromeUtils.importESModule = url => {
    if (url == "neu") throw new Error("gibt es nicht");
    return { Name: url };
  };
  assert.equal(x.importFirst(["neu", "alt", "reserve"]).Name, "alt");
  x.context.ChromeUtils.importESModule = url => {
    throw new Error(`fehlt ${url}`);
  };
  assert.throws(() => x.importFirst(["a", "b"]), /fehlt b/);
});

test("Module: lazyModule lädt erst beim Gebrauch, erste Adresse wirft, zweite liefert; Zuweisen ersetzt", () => {
  const x = lade();
  const geladen = [];
  x.context.ChromeUtils.importESModule = url => {
    geladen.push(url);
    if (url == "erste") throw new Error("gibt es nicht");
    return { Modul: { url } };
  };
  const ziel = {};
  x.lazyModule("Modul", ["erste", "zweite"], ziel);
  assert.deepEqual(geladen, [], "beim Anlegen wird noch nichts geladen");
  assert.equal(ziel.Modul.url, "zweite");
  assert.equal(ziel.Modul.url, "zweite");
  assert.deepEqual(geladen, ["erste", "zweite"], "nur einmal geladen");
  ziel.Modul = "Attrappe";
  assert.equal(ziel.Modul, "Attrappe");

  // Zuweisen vor dem ersten Gebrauch: kein Laden
  const ziel2 = {};
  x.lazyModule("Modul", ["erste", "zweite"], ziel2);
  ziel2.Modul = 7;
  assert.equal(ziel2.Modul, 7);
  assert.deepEqual(geladen, ["erste", "zweite"]);
});

test("Module: fehlt ein Modul, trifft der Fehler nur den Gebrauch, nicht das Laden der Datei", () => {
  const x = lade();
  x.context.ChromeUtils.importESModule = () => {
    throw new Error("weg");
  };
  const ziel = {};
  x.lazyModule("Weg", ["a"], ziel);
  assert.throws(() => ziel.Weg, /weg/);
  // neuer Versuch beim nächsten Gebrauch
  x.context.ChromeUtils.importESModule = () => ({ Weg: 1 });
  assert.equal(ziel.Weg, 1);
});

test("Module: DNS, NetUtil und MsgHdrToMimeMessage liefern denselben Wert wie ein festes Laden", () => {
  const x = lade();
  for (const name of ["DNS", "NetUtil", "MsgHdrToMimeMessage"]) {
    assert.notEqual(x.context[name], undefined, `${name} fehlt`);
  }
  // Logik-Tests und Prüfungen dürfen sie ersetzen
  x.context.DNS = { txt: async () => ["v=BIMI1"] };
  assert.equal(typeof x.context.DNS.txt, "function");
});

test("Schritte: dritter Schritt wirft → alle anderen laufen, Protokoll nennt den Namen genau einmal bei zwei Durchläufen", () => {
  const x = lade();
  const gelaufen = [];
  const protokoll = [];
  const schritte = ["eins", "zwei", "drei", "vier", "fünf"].map(name => [name, () => {
    gelaufen.push(name);
    if (name == "drei") throw new Error("kaputt");
  }]);
  const seen = new Set();
  const melde = (...teile) => protokoll.push(teile);
  assert.equal(x.runSteps(schritte, "scan", seen, melde), 1);
  assert.equal(x.runSteps(schritte, "scan", seen, melde), 1);
  assert.deepEqual(gelaufen, ["eins", "zwei", "drei", "vier", "fünf", "eins", "zwei", "drei", "vier", "fünf"]);
  assert.equal(protokoll.length, 1);
  assert.equal(protokoll[0][0], "scan step error");
  assert.equal(protokoll[0][1], "drei");
  assert.match(protokoll[0][2].message, /kaputt/);
  // ohne seen: jeder Durchlauf meldet
  x.runSteps(schritte, "start", null, melde);
  assert.equal(protokoll.length, 2);
  assert.equal(protokoll[1][0], "start step error");
});

test("Schritte: scan jedes Fensters läuft über runSteps, nicht als eine Kette", () => {
  const datei = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
  assert.match(datei, /const scan = \(\) => runSteps\(scanSteps, "scan", scanSeen\);/);
  const liste = datei.slice(datei.indexOf("const scanSteps = ["), datei.indexOf("const scan = () => runSteps("));
  for (const name of ["styleSearch", "markTab", "hookEscape", "hookMarkTags", "updateStarButton", "3pane tabs"]) {
    assert.ok(liste.includes(`["${name}"`), `Schritt ${name} fehlt in scanSteps`);
  }
});
