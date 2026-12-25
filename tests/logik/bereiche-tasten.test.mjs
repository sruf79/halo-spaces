// Alt+Pfeil verschiebt einen Bereich in der Leiste um einen Platz (Board …U7Hbw); Hinweis in den Einstellungen
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const abschnitte = (t, mac) => {
  const sb = {};
  vm.runInNewContext(readFileSync(new URL("../../extension/options/sections.js", import.meta.url), "utf8"), sb);
  return vm.runInNewContext("(t, mac) => SECTIONS(t, mac)", sb)(t, mac);
};
const hinweis = (t, mac) => abschnitte(t, mac).flatMap(([, rows]) => rows).find(r => r.key == "spacesOrderReset").hint;

test("Bereiche: Alt+Pfeil verschiebt um einen Platz, am Rand und bei Unbekanntem null", () => {
  const { SpacesOrder } = lade();
  const ids = ["mailButton", "calendarButton", "tasksButton"];
  assert.deepEqual([...SpacesOrder.step(ids, "mailButton", "ArrowDown")], ["calendarButton", "mailButton", "tasksButton"]);
  assert.deepEqual([...SpacesOrder.step(ids, "tasksButton", "ArrowUp")], ["mailButton", "tasksButton", "calendarButton"]);
  assert.equal(SpacesOrder.step(ids, "mailButton", "ArrowUp"), null);
  assert.equal(SpacesOrder.step(ids, "tasksButton", "ArrowDown"), null);
  assert.equal(SpacesOrder.step(ids, "chatButton", "ArrowDown"), null);
  assert.deepEqual(ids, ["mailButton", "calendarButton", "tasksButton"], "Eingabe bleibt unverändert");
});

test("Bereiche: Hinweis nennt die Tastatur in allen Sprachen, am Mac mit ⌥", () => {
  for (const [loc, satz] of [["en-US", "With the keyboard: Alt+↑ or Alt+↓."], ["de-DE", "Mit der Tastatur: Alt+↑ oder Alt+↓."], ["fr-FR", "Au clavier : Alt+↑ ou Alt+↓."], ["es-ES", "Con el teclado: Alt+↑ o Alt+↓."], ["it-IT", "Con la tastiera: Alt+↑ o Alt+↓."]]) {
    const x = lade({ locale: loc });
    assert.ok(hinweis(x.tr, false).endsWith(" " + satz), `${loc}: ${hinweis(x.tr, false)}`);
    const mac = hinweis(x.tr, true);
    assert.ok(mac.endsWith(satz.replaceAll("Alt+", "⌥")), `${loc} Mac: ${mac}`);
    assert.ok(!mac.includes("Alt+"));
  }
});

test("Bereiche: die Leiste fängt Alt+Pfeil ab und baut den Beobachter zurück", () => {
  const src = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
  assert.ok(src.includes('bar.addEventListener("keydown", onOrderKey, true)'));
  assert.ok(src.includes('bar.removeEventListener("keydown", onOrderKey, true)'));
});

test("Bereiche: nur Alt allein verschiebt, AltGr, Strg, ⌘ und Umschalt nicht", () => {
  const src = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
  const zeile = src.split("\n").find(l => l.includes("!event.altKey") && l.includes('"ArrowUp"') && l.includes("SpacesOrder.IDS"));
  assert.ok(zeile, "Prüfzeile von onOrderKey gefunden");
  for (const m of ["ctrlKey", "metaKey", "shiftKey", 'getModifierState?.("AltGraph")']) {
    assert.ok(zeile.includes("event." + m), `onOrderKey schließt ${m} aus`);
  }
});

test("Bereiche: Pfeil ohne Alt folgt der sichtbaren Reihenfolge mit Umlauf, Pos1 und Ende", () => {
  const { SpacesOrder } = lade();
  const ids = ["calendarButton", "mailButton", "tasksButton"]; // nach dem Umstellen sichtbar so, im Dokument anders
  assert.equal(SpacesOrder.neighbor(ids, "calendarButton", "ArrowDown"), "mailButton");
  assert.equal(SpacesOrder.neighbor(ids, "mailButton", "ArrowUp"), "calendarButton");
  assert.equal(SpacesOrder.neighbor(ids, "tasksButton", "ArrowDown"), "calendarButton");
  assert.equal(SpacesOrder.neighbor(ids, "calendarButton", "ArrowUp"), "tasksButton");
  assert.equal(SpacesOrder.neighbor(ids, "mailButton", "Home"), "calendarButton");
  assert.equal(SpacesOrder.neighbor(ids, "mailButton", "End"), "tasksButton");
  assert.equal(SpacesOrder.neighbor(ids, "chatButton", "ArrowDown"), null);
  assert.equal(SpacesOrder.neighbor(ids, "mailButton", "ArrowLeft"), null);
});

test("Bereiche: Pfeil ohne Alt erreicht auch den Knopf eines anderen Add-ons zwischen Chat und Settings", () => {
  const { SpacesOrder } = lade();
  const ids = ["calendarButton", "mailButton", "chatButton", "fremdes_addon-spacesButton", "settingsButton"];
  assert.equal(SpacesOrder.neighbor(ids, "chatButton", "ArrowDown"), "fremdes_addon-spacesButton");
  assert.equal(SpacesOrder.neighbor(ids, "settingsButton", "ArrowUp"), "fremdes_addon-spacesButton");
  assert.equal(SpacesOrder.neighbor(ids, "fremdes_addon-spacesButton", "ArrowDown"), "settingsButton");
  assert.equal(SpacesOrder.neighbor(ids, "fremdes_addon-spacesButton", "ArrowUp"), "chatButton");
});

test("Bereiche: onOrderKey lenkt Pfeil ohne Alt über neighbor und Thunderbirds setFocusButton", () => {
  const src = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
  // alle sichtbaren Knöpfe der Leiste in gezeichneter Reihenfolge, auch die anderer Add-ons und der Überlauf-Knopf
  assert.ok(src.includes("SpacesOrder.neighbor(drawn.map("));
  assert.ok(src.includes('bar.querySelectorAll(".spaces-toolbar-button:not([hidden])")'));
  assert.ok(src.includes("w.gSpacesToolbar.setFocusButton(target, true)"));
});
