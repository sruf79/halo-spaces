// Linux: Zeilenhöhen und Schriftgröße wie am Mac, unabhängig von der Schrift des Desktops
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// Thunderbirds densityChange() in normaler Dichte
const tb = (size, rowCount) => ({ card: Math.round(1.5 * rowCount * size) + 3 * rowCount + 7, row: Math.ceil(size * 1.4) + 7 });

test("Linux: Karten und Tabellenzeilen so hoch wie mit der Mac-Größe 11 px", () => {
  const { linuxRowHeights } = lade({ os: "Linux" });
  for (const rowCount of [2, 3]) {
    for (const size of [11, 13, 15]) {
      assert.deepEqual({ ...linuxRowHeights({ ...tb(size, rowCount), rowCount, size, scale: 1 }) }, tb(11, rowCount));
    }
  }
});

test("Linux: gewählte Schriftgröße vergrößert die Tabellenzeile im Verhältnis zur Systemgröße", () => {
  const { linuxRowHeights } = lade({ os: "Linux" });
  const scale = 20 / 15;
  const r = linuxRowHeights({ ...tb(20, 2), rowCount: 2, size: 20, scale });
  assert.equal(r.card, tb(11, 2).card); // der Faktor kommt in densityChange dazu
  assert.equal(r.row, Math.ceil(1.4 * 11 * scale) + 7);
});

test("Linux: vor dem ersten Fenster bleibt die Standardgröße unbekannt", () => {
  const { linuxFontSize } = lade({ os: "Linux" });
  const U = { osValue: 0 };
  assert.equal(linuxFontSize(U), 0);
  assert.equal(U.osValue, 0);
});

// Hauptfenster mit der Systemschrift px; Thunderbirds Schriftgrößen-Modul mit osValue und gewählter Größe (0 = keine)
function system({ px, osValue, wahl = 0 }) {
  const { context, linuxFontSize } = lade({ os: "Linux", prefs: { "mail.uifontsize": wahl } });
  const UIFontSize = { osValue, MIN_VALUE: 9, MAX_VALUE: 30, get size() { return Math.min(Math.max(wahl || this.osValue, 9), 30); } };
  const proben = { gesetzt: 0, da: 0, schrift: null };
  const probe = { style: {}, remove: () => { proben.da--; } };
  const doc = { createElementNS: () => probe, documentElement: { append: () => { proben.gesetzt++; proben.da++; proben.schrift = probe.style.font; } },
    defaultView: { getComputedStyle: () => ({ fontSize: `${px}px` }) } };
  context.Services.wm.getMostRecentWindow = () => ({ document: doc });
  context.ChromeUtils.importESModule = () => ({ UIFontSize });
  return { UIFontSize, linuxFontSize, proben, ruf: name => vm.runInContext(name, context)() };
}

test("Linux: die vom Design verkleinerte Standardgröße wird einmal an der Systemschrift berichtigt", () => {
  const { UIFontSize, linuxFontSize, proben } = system({ px: 14.667, osValue: 11 });
  assert.equal(linuxFontSize(UIFontSize), 15);
  assert.equal(UIFontSize.osValue, 15);
  // nur eine Messung, das Hilfselement ist wieder weg; ein später erneut falscher Wert wird trotzdem berichtigt
  UIFontSize.osValue = 11;
  assert.equal(linuxFontSize(UIFontSize), 15);
  assert.deepEqual(proben, { gesetzt: 1, da: 0, schrift: "message-box" });
});

test("Linux: die Mailliste rechnet schon beim ersten Aufruf mit der berichtigten Größe", () => {
  // Design galt schon beim ersten Fenster: vorher rechnete Thunderbird mit 11 px, der Ausgleich danach mit 15 px
  assert.equal(system({ px: 15, osValue: 11 }).ruf("linuxListFont"), 15);
  assert.equal(system({ px: 15, osValue: 11, wahl: 20 }).ruf("linuxListFont"), 20);
});

test("Linux: dieselbe gewählte Größe ergibt denselben Faktor, ob das Design beim Start schon galt oder nicht", () => {
  for (const osValue of [11, 15]) {
    assert.equal(system({ px: 15, osValue, wahl: 20 }).ruf("fontScale"), 1.333);
    assert.equal(system({ px: 15, osValue }).ruf("fontScale"), 1);
  }
});
