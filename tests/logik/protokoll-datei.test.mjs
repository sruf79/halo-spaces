// Protokolldatei schreiben (log, debugLog) und was logLine aus Werten macht; die Adressen ohne „Detailed log“ und die
// einmalige Altlast prüft protokoll.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const DEBUG = "extensions.mailcards.debug";
const BEREINIGT = "extensions.mailcards.logBereinigt";

// Datei als Text im Speicher; groesse ersetzt die gemeldete Größe, schreibFehler lässt so viele Schreibversuche scheitern
function mitDatei({ prefs = { [BEREINIGT]: true }, text = null, groesse = null, schreibFehler = 0 } = {}) {
  const x = lade({ prefs });
  const datei = { text, groesse, geloescht: 0, modus: new Set() };
  x.context.IOUtils = {
    remove: async () => {
      if (datei.text === null) {
        throw new Error("NotFoundError");
      }
      datei.text = null;
      datei.groesse = null;
      datei.geloescht++;
    },
    stat: async () => {
      if (datei.text === null) {
        throw new Error("NotFoundError");
      }
      return { size: datei.groesse ?? datei.text.length };
    },
    writeUTF8: async (pfad, zeile, { mode }) => {
      if (schreibFehler-- > 0) {
        throw new Error("Platte voll");
      }
      datei.modus.add(mode);
      datei.text = (datei.text ?? "") + zeile;
    },
  };
  const fertig = () => vm.runInContext("logChain", x.context);
  const zeilen = () => (datei.text ?? "").split("\n").filter(Boolean).map(z => z.replace(/^\S+ /, ""));
  return { ...x, datei, fertig, zeilen, debugLog: vm.runInContext("debugLog", x.context) };
}

test("Protokolldatei: Einträge in ihrer Reihenfolge, je eine Zeile mit Zeitstempel, immer angehängt", async () => {
  const x = mitDatei();
  x.log("eins");
  x.log("zwei", 2, { a: 1 });
  x.log("drei");
  await x.fertig();
  assert.deepEqual(x.zeilen(), ["eins", 'zwei 2 {"a":1}', "drei"]);
  assert.match(x.datei.text, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z eins\n/);
  assert.deepEqual([...x.datei.modus], ["appendOrCreate"]);
  assert.equal(x.datei.geloescht, 0);
});

test("Protokolldatei: über 200 KB beginnt sie neu, genau 200 KB bleiben", async () => {
  const gross = mitDatei({ text: "alt\n", groesse: 200 * 1024 + 1 });
  gross.log("neu");
  await gross.fertig();
  assert.deepEqual(gross.zeilen(), ["neu"]);
  assert.equal(gross.datei.geloescht, 1);
  const voll = mitDatei({ text: "2027 alt\n", groesse: 200 * 1024 });
  voll.log("neu");
  await voll.fertig();
  assert.deepEqual(voll.zeilen(), ["alt", "neu"]);
});

test("Protokolldatei: höchstens 2000 Einträge je Programmlauf", async () => {
  const x = mitDatei();
  for (let i = 1; i <= 2005; i++) {
    x.log(`n${i}`);
  }
  await x.fertig();
  const z = x.zeilen();
  assert.equal(z.length, 2000);
  assert.equal(z.at(-1), "n2000");
});

test("Protokolldatei: ein gescheiterter Schreibversuch verliert nur seine Zeile, log wirft nicht", async () => {
  const x = mitDatei({ schreibFehler: 1 });
  x.log("weg");
  x.log("da");
  await x.fertig();
  assert.deepEqual(x.zeilen(), ["da"]);
});

test("Protokolldatei: Altlast leeren, obwohl es noch keine Datei gibt; der neue Eintrag steht danach drin", async () => {
  const x = mitDatei({ prefs: {} });
  x.log("erster");
  await x.fertig();
  assert.deepEqual(x.zeilen(), ["erster"]);
  assert.equal(x.prefs.get(BEREINIGT), true);
  const y = mitDatei({ prefs: {}, text: "2026 u@firma.example\n" });
  y.log("erster");
  y.log("zweiter");
  await y.fertig();
  assert.deepEqual(y.zeilen(), ["erster", "zweiter"]);
  assert.equal(y.datei.geloescht, 1);
});

test("debugLog: nur mit „Detailed log“, der Schalter gilt sofort", async () => {
  const x = mitDatei();
  x.debugLog("avatar", "u@firma.example");
  await x.fertig();
  assert.equal(x.datei.text, null);
  x.prefs.set(DEBUG, true);
  x.debugLog("avatar", "u@firma.example");
  x.prefs.set(DEBUG, false);
  x.debugLog("avatar", "v@firma.example");
  await x.fertig();
  assert.deepEqual(x.zeilen(), ["avatar u@firma.example"]);
});

test("logLine: Fehler aus anderen Bereichen mit Name, Text und nur der ersten Zeile des Stapels", () => {
  const { logLine } = lade();
  const text = (...teile) => logLine(teile, true).replace(/^\S+ /, "");
  assert.equal(text("x", { name: "TypeError", message: "kaputt", stack: "a.js:1\nb.js:2" }), "x TypeError: kaputt @ a.js:1\n");
  assert.equal(text({ message: "ohne Name" }), "Error: ohne Name\n");
  assert.equal(text(null, undefined, true, [1, "a"]), 'null  true [1,"a"]\n');
});

test("logLine ohne „Detailed log“: mehrere Adressen je Zeile, auch in Klammern, Anführungszeichen und JSON; der Rest bleibt", () => {
  const { logLine } = lade();
  const text = (...teile) => logLine(teile, false).replace(/^\S+ /, "").trimEnd();
  assert.equal(text("von <a.b+c@firma.example>, an (d@sub.firma.example);"), "von <<adresse>>, an (<adresse>);");
  assert.equal(text({ mail: "a@firma.example", n: 3 }), '{"mail":"<adresse>","n":3}');
  assert.equal(text("open imap://u@host/INBOX", "smtp://u@host:465"), "open <ordner> <ordner>");
  assert.equal(text("geladen https://firma.example/logo.png 12:30 @media"), "geladen https://firma.example/logo.png 12:30 @media");
});

// store/privacy-en.md: nur mit „Detailed log“ dürfen Absenderadressen im Protokoll stehen
bekannterFehler("Protokoll ohne „Detailed log“: Adressen mit Umlaut-Endung (firma.рф) oder ohne Punkt (u@intranet) bleiben lesbar", () => {
  const { logLine } = lade();
  for (const adresse of ["ivan@firma.рф", "anna@intranet"]) {
    assert.ok(!logLine(["avatar error", adresse], false).includes("@"), adresse);
  }
});
