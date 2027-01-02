// Kontofarben (accountColors, accountColor) und „sehr dunkel“ (isVeryDark) aus implementation.js
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function baue(konten) {
  const { context } = lade();
  const farben = new Map(konten.map((k, i) => [`uri${i}`, k.farbe || ""]));
  vm.runInContext("MailServices", context).accounts.accounts = konten.map((k, i) => ({
    incomingServer: { type: k.typ || "imap", prettyName: k.name, rootFolder: { URI: `uri${i}` } },
  }));
  context.ChromeUtils.importESModule = () => ({ FolderTreeProperties: { getColor: uri => farben.get(uri) } });
  return context;
}
const liste = c => JSON.parse(JSON.stringify([...c.accountColors()]));

test("Kontofarben: gewählte Farbe bleibt, die übrigen Konten bekommen die freien in Kontenreihenfolge", () => {
  const c = baue([{ name: "A" }, { name: "B", farbe: "#0a84ff" }, { name: "C" }, { name: "Lokal", typ: "none" }]);
  assert.deepEqual(liste(c), [["A", "#30B850"], ["B", "#0a84ff"], ["C", "#FF8A00"]]);
});

test("Kontofarben: nach der sechsten beginnt die Palette von vorn", () => {
  const c = baue([..."ABCDEFGH"].map(name => ({ name })));
  assert.deepEqual(liste(c).slice(5), [["F", "#8E8E93"], ["G", "#0A84FF"], ["H", "#30B850"]]);
});

test("Kontofarben: fremder Name (Adressbuch) bekommt eine feste Farbe aus der Palette, auch ohne Konten", () => {
  const c = baue([]);
  const a = c.accountColor("Persönliches Adressbuch");
  assert.equal(a, c.accountColor("Persönliches Adressbuch"));
  assert.ok(["#0A84FF", "#30B850", "#FF8A00", "#FF2D78", "#AF52DE", "#8E8E93"].includes(a));
});

test("isVeryDark: Schwarz und Dunkelgrau ja, Blau der Palette und Unlesbares nein", () => {
  const { context: c } = lade();
  assert.deepEqual(["#000000", " 333333 ", "#454545", "#000080"].map(x => c.isVeryDark(x)), [true, true, true, true]);
  assert.deepEqual(["#464646", "#0A84FF", "#fff", "rot", null].map(x => c.isVeryDark(x)), [false, false, false, false, false]);
});
