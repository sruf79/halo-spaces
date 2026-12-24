// Fensterverhalten je System: Knöpfe der Toolbar-Zeile gelten für alle Systeme als no-drag (Linux verschob/maximierte
// das Fenster), Breite zurücksetzen und Doppelklick an der Dialogkante nur am Mac (Windows/Linux sprangen zurück)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../chrome/userChrome.css", import.meta.url), "utf8");
const impl = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");

test("Toolbar-Zeile: no-drag für Listenkopf und Today-Knöpfe ohne Plattform-Einschränkung", () => {
  const i = css.indexOf("#mcListHeader button,\n#mcTodayToggle,\n#mcTodayNew {");
  assert.ok(i > 0, "Regel steht auf oberster Ebene");
  assert.match(css.slice(i, i + 200), /-moz-window-dragging: no-drag !important/);
  assert.doesNotMatch(css.slice(Math.max(0, i - 400), i), /@media \(-moz-platform: windows\) \{\s*$/);
});

test("Fenster auf Bildschirmbreite zurück nur am Mac", () => {
  const f = impl.slice(impl.indexOf("const fitScreen = () => {"));
  assert.match(f.slice(0, 120), /Services\.appinfo\.OS != "Darwin"/);
});

test("Dialog-Kantenreset nur am Mac", () => {
  const d = impl.slice(impl.indexOf("function dialogEdgeReset("));
  assert.match(d.slice(0, 300), /Services\.appinfo\.OS != "Darwin"/);
});
