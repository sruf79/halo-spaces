// Glasröhre hell gewölbt (T6, Board …U9lHY, designer 25.12.2026): die Werte stehen im Stilblatt; dunkel bleibt unverändert.
// Liest nur die Dateien, startet nichts. Rot, sobald hell wieder weiß und flach ist, eine Lichtkante innen hat oder dunkel
// einen Schatten erbt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const wurzel = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const css = readFileSync(join(wurzel, "chrome", "userChrome.css"), "utf8");
const welcome = readFileSync(join(wurzel, "extension", "about", "welcome.css"), "utf8");
const norm = t => t.replace(/\s+/g, " ");

// Regelblock zu genau diesem Selektor (erste Fundstelle ab von), ohne verschachtelte Klammern
function block(text, selektor, von = 0) {
  const i = text.indexOf(selektor + " {", von);
  assert.ok(i >= 0, `Regel fehlt: ${selektor}`);
  return { text: text.slice(text.indexOf("{", i) + 1, text.indexOf("}", i)), ende: i };
}

const STUFEN = ["#C6C8CF 0%", "#D1D3D9 5%", "#DBDDE2 12%", "#E4E6EA 23%", "#EBECF0 36%", "#EEEFF2 50%", "#EBECF0 64%", "#E4E6EA 77%", "#DBDDE2 88%", "#D1D3D9 95%", "#C6C8CF 100%"];
const SCHATTEN = "0 1px 1.5px rgba(30, 34, 48, 0.07), 0 5px 12px rgba(30, 34, 48, 0.07)";

test("Röhre hell: elf Glasstufen, Lichteinfall 70 / 24 %, Haarlinie 15 %, Maske 80 / 90 % nach 40 px, Schatten außen", () => {
  const b = norm(block(css, "#spacesToolbar > .mc-roehre").text);
  const glas = b.match(/--mt-r-glas: ([^;]*);/)[1];
  assert.deepEqual(glas.match(/#[0-9A-Fa-f]{6} \d+%/g), STUFEN);
  assert.match(b, /--mt-r-oben: 0\.7;/);
  assert.match(b, /--mt-r-unten: 0\.24;/);
  assert.match(b, /--mt-r-rand: rgba\(52, 56, 70, 0\.15\);/);
  assert.match(b, /--mt-r-maske: linear-gradient\(to bottom, rgba\(0, 0, 0, 0\.8\) 0, black 40px, black calc\(100% - 40px\), rgba\(0, 0, 0, 0\.9\) 100%\);/);
  assert.ok(b.includes(`box-shadow: ${SCHATTEN};`));
  assert.match(b, /--mt-r-kante-da: none;/, "hell keine Lichtkante innen");
});

test("Röhre hell: einfache Auflösung rgba(52, 56, 70, 0.08)", () => {
  const i = css.indexOf("@media (max-resolution: 1.49dppx) {");
  assert.ok(i >= 0);
  assert.match(norm(block(css, "#spacesToolbar > .mc-roehre", i).text), /--mt-r-rand: rgba\(52, 56, 70, 0\.08\);/);
});

test("Röhre dunkel unverändert: Schatten ausdrücklich none, Lichtkante an, Maske 40 % / 54 px, Glas und Rand wie vorher", () => {
  const m = css.indexOf("@media (prefers-color-scheme: dark) {", css.indexOf("#spacesToolbar[mc-float] > .mc-roehre {"));
  const b = norm(block(css, "#spacesToolbar > .mc-roehre", m).text);
  assert.match(b, /--mt-r-glas: linear-gradient\(to right, #272729, #2D2D2F 28%, #303032 50%, #2D2D2F 72%, #272729\);/);
  assert.match(b, /--mt-r-oben: 0\.105;/);
  assert.match(b, /--mt-r-unten: 0\.032;/);
  assert.match(b, /--mt-r-rand: #111112;/);
  assert.match(b, /--mt-r-kante-da: block;/);
  assert.match(b, /--mt-r-maske: linear-gradient\(to bottom, rgba\(0, 0, 0, 0\.4\) 0, black 54px, black calc\(100% - 54px\), rgba\(0, 0, 0, 0\.4\) 100%\);/);
  assert.match(b, /box-shadow: none;/);
});

test("Röhre: Lichtkante innen nur über die Variable (hell aus, dunkel an), Haarlinie nimmt die Maske aus der Variable", () => {
  assert.match(norm(block(css, "#spacesToolbar > .mc-roehre::before").text), /display: var\(--mt-r-kante-da\);/);
  assert.match(norm(block(css, "#spacesToolbar > .mc-roehre::after").text), /mask-image: var\(--mt-r-maske\);/);
});

test("Begrüßung: Röhren hell mit den Werten von T6, keine weiße Linie innen; dunkel ohne Schatten und mit Lichtkante", () => {
  const dunkel = welcome.indexOf("@media (prefers-color-scheme: dark) {", welcome.indexOf("/* Röhre liegend"));
  const hell = welcome.slice(0, dunkel), dk = welcome.slice(dunkel);
  for (const sel of [".rq", ".rt"]) {
    const b = norm(block(hell, sel).text);
    for (const st of STUFEN) assert.ok(b.includes(st), `${sel}: ${st}`);
    assert.ok(b.includes(`box-shadow: ${SCHATTEN};`), `${sel}: Schatten`);
    assert.ok(!/38, 38, 44/.test(b));
  }
  assert.match(norm(block(hell, ".rq::before").text), /display: none;/);
  assert.match(norm(hell), /\.rt-kante \{ display: none; box-shadow: inset 0 1\.25px 0 #fff;/);
  assert.match(norm(welcome), /border: 0\.5px solid rgba\(52, 56, 70, 0\.15\);/);
  assert.match(norm(hell), /\.rs4 \{[^}]*mask-image: linear-gradient\(to bottom, rgba\(0, 0, 0, 0\.8\), #000 40px\);/);
  assert.match(norm(dk), /\.rq \{ box-shadow: none; \}/);
  assert.match(norm(dk), /\.rt \{ box-shadow: none; \}/);
  assert.match(norm(dk), /\.rq::before \{ display: block;/);
  assert.match(norm(dk), /\.rt-kante \{ display: block;/);
});
