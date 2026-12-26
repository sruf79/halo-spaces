// Symbolleiste anpassen: eine bewusst gespeicherte Anordnung gleich Thunderbirds Standard („Abstand, Suchfeld,
// Abstand“) bleibt erhalten (Board UWM2Y); fillToolbarDefaults lässt solche Bereiche aus, das Speichern im
// Anpassen-Fenster führt die Liste nach (Hörer am Formular in der Einfang-Phase)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lade } from "./lader.mjs";

const { toolbarGewaehlt, toolbarMerker } = lade();
const quelle = readFileSync(fileURLToPath(new URL("../../extension/api/oberflaeche.js", import.meta.url)), "utf8");

test("toolbarGewaehlt: nur genannte Bereiche", () => {
  assert.equal(toolbarGewaehlt("addressbook,chat", "chat"), true);
  assert.equal(toolbarGewaehlt("addressbook,chat", "mail"), false);
  assert.equal(toolbarGewaehlt("", "mail"), false);
  assert.equal(toolbarGewaehlt(undefined, "mail"), false);
});

test("toolbarMerker: Standard wird gemerkt, eigene Anordnung (auch Zurücksetzen auf halo) löscht den Merker", () => {
  assert.equal(toolbarMerker("", [["addressbook", true], ["mail", false]]), "addressbook");
  assert.equal(toolbarMerker("addressbook,chat", [["addressbook", false], ["chat", true]]), "chat");
  assert.equal(toolbarMerker("chat", [["chat", true], ["chat", true]]), "chat");
  assert.equal(toolbarMerker(undefined, []), "");
});

test("fillToolbarDefaults lässt gemerkte Bereiche aus, das Speichern führt den Merker nach", () => {
  assert.match(quelle, /isTbDefault\(space, stored\)\) && !toolbarGewaehlt\(Services\.prefs\.getStringPref\(TOOLBAR_CHOSEN_PREF/);
  assert.match(quelle, /form\.addEventListener\("submit"[\s\S]*?toolbarMerker\([\s\S]*?\}, true\);/);
  assert.match(quelle, /self\.hookToolbarSave\(this\)/);
});
