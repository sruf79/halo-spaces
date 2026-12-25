// Anzeigefarben der Schlagwörter (Soll des designers 25.12.2026): Zuordnung nach dem Farbwert, gespeicherte und
// eigene Farben unverändert; die Schlagwortliste der Einstellungen (spaces.css) nennt dieselben Werte
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lade } from "./lader.mjs";

test("Schlagwörter: die fünf Grundfarben hell und dunkel in der Palette, Groß- und Kleinschreibung egal, eigene Farben bleiben", () => {
  const { tagDisplayColor } = lade();
  assert.equal(tagDisplayColor("#FF0000", false), "#FF3B30");
  assert.equal(tagDisplayColor("#ff0000", true), "#FF453A");
  assert.equal(tagDisplayColor("#FF9900", false), "#E07F00");
  assert.equal(tagDisplayColor("#009900", true), "#30D158");
  assert.equal(tagDisplayColor("#3333ff", false), "#5856D6");
  assert.equal(tagDisplayColor("#993399", true), "#BF5AF2");
  assert.equal(tagDisplayColor("#12AB34", false), "#12AB34");
  assert.equal(tagDisplayColor("", true), "");
  assert.equal(tagDisplayColor(undefined, false), undefined);
});

test("Schlagwörter: Stilregeln nur für Grundfarben, hell und dunkel, nicht bei hohem Kontrast", () => {
  const { tagColorRules } = lade();
  const esc = s => s.replace(/\$/g, "\\$");
  const css = tagColorRules([{ key: "$label1", color: "#FF0000" }, { key: "eigen", color: "#12AB34" }, { key: "leer", color: "" }], esc);
  assert.match(css, /@media not \(forced-colors: active\) \{\nbody \{ --tag-\\\$label1-backcolor: #FF3B30 !important; \}/);
  assert.match(css, /prefers-color-scheme: dark\) \{\nbody \{ --tag-\\\$label1-backcolor: #FF453A !important; \}/);
  assert.match(css, /li\[data-tag-key="\\\$label1"\] > \.container \.icon \{ --icon-color: #FF3B30 !important; \}/);
  assert.doesNotMatch(css, /eigen|leer/);
  assert.equal(tagColorRules([{ key: "eigen", color: "#12AB34" }], esc), "");
});

test("Schlagwörter: Einstellungen (spaces.css) mit denselben Anzeigefarben wie TAG_DISPLAY_COLORS", () => {
  const { TAG_DISPLAY_COLORS } = lade();
  const css = readFileSync(fileURLToPath(new URL("../../chrome/spaces.css", import.meta.url)), "utf8");
  const dunkel = css.indexOf("@media (not (forced-colors: active)) and (prefers-color-scheme: dark) {\n  #tagList");
  assert.ok(dunkel > 0);
  for (const [hex, [hell, dunkelWert]] of Object.entries(TAG_DISPLAY_COLORS)) {
    const n = parseInt(hex.slice(1), 16);
    const rgb = `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
    // die Regel sitzt am Symbol selbst: der Wert ist die angezeigte Farbe
    const regel = wert => `#tagList > richlistitem:not([selected])[style*="color: ${rgb}"]::before { background-color: ${wert} !important; }`;
    const a = css.indexOf(regel(hell)), b = css.indexOf(regel(dunkelWert), dunkel);
    assert.ok(a > 0 && a < dunkel, `hell ${hex}`);
    assert.ok(b > dunkel, `dunkel ${hex}`);
  }
  // Symbol in der reinen Farbe (eigene Farben: currentColor), Name in der normalen Schriftfarbe, nirgends gemischt
  const block = css.slice(css.indexOf("/* Schlagwortliste"), css.indexOf("/* Schlagwort-Schild im Mailkopf"));
  assert.match(block, /#tagList > richlistitem::before \{[^}]*background-color: currentColor !important;/);
  assert.match(block, /#tagList > richlistitem > label \{\s*color: var\(--mt-text\) !important;/);
  assert.doesNotMatch(css.split("\n").filter(z => z.includes("#tagList")).join("\n") + block, /color-mix/);
  assert.doesNotMatch(block, /richlistitem[^{]*\{ color: #/);
});

test("Schlagwörter: Schild im Mailkopf, fünf Grundfarben wie in der Tabelle des designers (höchstens 1 je Kanal daneben), Kontrast und Grauton", () => {
  const { tagShield } = lade();
  const tabelle = {
    "#FF0000": ["#FFE4E2", "#BA2B23", "#542725", "#FF7F77", "#91221B", "#FFAFAA"],
    "#FF9900": ["#FBEDDB", "#965500", "#543D19", "#FFA10F", "#774300", "#FFCF84"],
    "#009900": ["#E1F2E5", "#1D7332", "#22492C", "#30D158", "#175B28", "#98E8AC"],
    "#3333FF": ["#E8E7F9", "#5351C9", "#353454", "#A19FFF", "#41409E", "#C3C2FF"],
    "#993399": ["#F4E7FA", "#8A41AF", "#452C51", "#D28AF6", "#6C338A", "#E2B5F9"],
  };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const nah = (a, b) => rgb(a).every((v, i) => Math.abs(v - rgb(b)[i]) <= 1);
  for (const [farbe, [hf, ht, df, dt, hh, dh]] of Object.entries(tabelle)) {
    const s = tagShield(farbe.toLowerCase());
    assert.ok(nah(s.hell.fl, hf) && nah(s.hell.tx, ht) && nah(s.hell.hc, hh), `hell ${farbe} ${JSON.stringify(s.hell)}`);
    assert.ok(nah(s.dunkel.fl, df) && nah(s.dunkel.tx, dt) && nah(s.dunkel.hc, dh), `dunkel ${farbe} ${JSON.stringify(s.dunkel)}`);
  }
  // Grauton, der im Grund verschwindet: Schwarz im Dunkeln, Weiß im Hellen
  const schwarz = tagShield("#000000");
  assert.equal(schwarz.dunkel.fl, "var(--mt-control)");
  assert.equal(schwarz.dunkel.tx, "var(--mt-text)");
  assert.match(schwarz.hell.fl, /^#/);
  assert.equal(tagShield("#FFFFFF").hell.fl, "var(--mt-control)");
  assert.equal(tagShield("kein Wert"), null);
  assert.match(tagShield("#12AB34").hell.tx, /^#[0-9A-F]{6}$/);
});
