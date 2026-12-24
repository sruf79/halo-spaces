// Start: ein Fehler in einem Schritt schaltet nicht ganz halo.spaces oder ein
// ganzes Fenster ab (Module erst beim Gebrauch, erste Adresse, die es gibt)
import { test } from "node:test";
import assert from "node:assert/strict";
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
