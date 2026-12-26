// Glasröhre hell T7.2 (26.12.2026): leiseres Glas, Kante 1 px innen und rundum gleich bei jeder Auflösung, neuer
// Schatten; dunkel unverändert (0,5 px außen, einfache Auflösung halbe Deckung). Liest die Stilblätter statisch: die
// Röhre der Seitenleiste (chrome/userChrome.css) und die Bilder der Begrüßung Seite 3 und 4 (welcome.css).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const lies = p => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), "utf8");
const UC = lies("chrome/userChrome.css");
const WC = lies("extension/about/welcome.css");
const T7 = "#DCDCDE 0%, #E2E2E4 5%, #E8E8EA 12%, #EDEDEF 23%, #F1F1F2 36%, #F3F3F4 50%, #F1F1F2 64%, #EDEDEF 77%, #E8E8EA 88%, #E2E2E4 95%, #DCDCDE 100%";
const SCHATTEN = "0 1px 0 rgba(0, 0, 0, 0.1), 0 7px 3px -5px rgba(0, 0, 0, 0.1)";
const KANTE = "rgba(142, 142, 147, 0.28)";

// Inhalt des ersten Blocks „sel {“ ab einer Stelle (ohne verschachtelte Blöcke)
const block = (css, sel, ab = 0) => {
  const i = css.indexOf(sel + " {", ab);
  assert.ok(i >= 0, `Regel ${sel} fehlt`);
  return css.slice(i, css.indexOf("}", i));
};
const wert = (b, name) => (b.match(new RegExp(`${name}:\\s*([^;]+);`)) || [])[1];
const dunkelAb = css => css.indexOf("@media (prefers-color-scheme: dark)");

test("Röhre hell: Glas T7.2, Kante 1 px innen .28 ohne Auslaufen an den Enden, Schatten T7.2", () => {
  const b = block(UC, "#spacesToolbar > .mc-roehre");
  assert.equal(wert(b, "--mt-r-glas"), `linear-gradient(to right, ${T7})`);
  assert.equal(wert(b, "--mt-r-rand"), KANTE);
  assert.equal(wert(b, "--mt-r-rand-w"), "1px");
  assert.equal(wert(b, "--mt-r-rand-aus"), "0px");
  assert.equal(wert(b, "--mt-r-rand-oben"), "1");
  assert.equal(wert(b, "--mt-r-rand-unten"), "1");
  assert.equal(wert(b, "--mt-r-schatten"), SCHATTEN);
  assert.equal(wert(b, "--mt-r-oben"), "0.7");
  assert.equal(wert(b, "--mt-r-unten"), "0.24");
  assert.equal(wert(b, "--mt-r-kante"), "0px"); // weiterhin keine Lichtkante innen
  const nach = block(UC, "#spacesToolbar > .mc-roehre::after");
  assert.equal(wert(nach, "inset"), "calc(0px - var(--mt-r-rand-aus))");
  assert.equal(wert(nach, "border"), "var(--mt-r-rand-w) solid var(--mt-r-rand)");
  assert.equal(wert(nach, "border-radius"), "calc(24px + var(--mt-r-rand-aus))");
});

test("Röhre dunkel unverändert: 0,5 px außen, #111112, an den Enden 40 %; einfache Auflösung nur dunkel mit halber Deckung", () => {
  const d = block(UC, "#spacesToolbar > .mc-roehre", UC.indexOf("@media (prefers-color-scheme: dark) {\n  #spacesToolbar > .mc-roehre {"));
  assert.equal(wert(d, "--mt-r-rand"), "#111112");
  assert.equal(wert(d, "--mt-r-rand-w"), "0.5px");
  assert.equal(wert(d, "--mt-r-rand-aus"), "0.5px");
  assert.equal(wert(d, "--mt-r-rand-oben"), "0.4");
  assert.equal(wert(d, "--mt-r-schatten"), "none");
  assert.match(UC, /@media \(max-resolution: 1\.49dppx\) and \(prefers-color-scheme: dark\) \{\s*#spacesToolbar > \.mc-roehre \{\s*--mt-r-rand: rgba\(17, 17, 18, 0\.5\);/);
  // hell kein eigener Wert bei einfacher Auflösung mehr
  assert.doesNotMatch(UC, /@media \(max-resolution: 1\.49dppx\) \{\s*#spacesToolbar > \.mc-roehre/);
  assert.ok(!UC.includes("rgba(52, 56, 70"), "T6-Kante rgba(52,56,70,…) noch vorhanden");
});

test("Begrüßung hell: liegende Röhre quer, stehende Röhre waagrecht mit T7.2, Kante 1 px innen, Schatten T7.2", () => {
  const hell = WC.slice(0, dunkelAb(WC.slice(WC.indexOf(".k3,"))) + WC.indexOf(".k3,"));
  const rq = block(hell, ".rq");
  assert.equal(wert(rq, "background"), `linear-gradient(to bottom, ${T7})`);
  assert.equal(wert(rq, "box-shadow"), SCHATTEN);
  const rt = block(hell, ".rt");
  assert.ok(wert(rt, "background").endsWith(`linear-gradient(to right, ${T7})`), wert(rt, "background"));
  assert.equal(wert(rt, "box-shadow"), SCHATTEN);
  const rand = block(hell, ".rq-rand,\n.rs4");
  assert.equal(wert(rand, "border"), `1px solid ${KANTE}`);
  assert.equal(wert(rand, "box-sizing"), "border-box");
  const rqr = block(hell, ".rq-rand", hell.indexOf(".rq-rand {"));
  assert.deepEqual([wert(rqr, "width"), wert(rqr, "height"), wert(rqr, "border-radius")], ["288px", "48px", "24px"]);
  const rs4 = block(hell, ".rs4", hell.indexOf(".rs4 {\n  left"));
  assert.deepEqual([wert(rs4, "left"), wert(rs4, "top"), wert(rs4, "width"), wert(rs4, "border-radius")], ["20px", "12px", "48px", "24px"]);
  assert.equal(wert(rs4, "mask-image"), undefined); // rundum gleich stark
  assert.ok(!WC.includes("rgba(52, 56, 70") && !WC.includes("#C6C8CF"), "T6-Werte in welcome.css");
  assert.doesNotMatch(WC, /max-resolution: 1\.49dppx\) \{\s*\.rq-rand/);
});

test("Begrüßung Fassung 48: Schein bis 29,8 px, weiter Schein entfällt, Hauch an den langen Seiten, dunkel Space-Farbe 72 % mit Weiß, 50 %", () => {
  const lt = block(WC, ".lt");
  assert.equal(wert(lt, "--hd"), "45%");
  assert.ok(wert(lt, "--rundum").endsWith("calc(var(--st)*0),transparent) 29.8px)"), wert(lt, "--rundum"));
  assert.ok(!/\) (30|31|32|33|34|35|36)px/.test(wert(lt, "--rundum")), "Licht reicht über 29,8 px");
  assert.match(wert(lt, "background"), /5px 17px at 12px 50%.*5px 17px at 60px 50%.*var\(--rundum\)/);
  assert.match(wert(block(WC, ".p5 .lt"), "background"), /17px 5px at 50% 12px.*17px 5px at 50% 60px.*var\(--rundum\)/);
  assert.ok(!WC.includes("14px 5px") && !WC.includes("15px 4px"), "weiter Schein noch da");
  const d = WC.slice(WC.indexOf("@media (prefers-color-scheme: dark)", WC.indexOf(".k3 {")));
  assert.equal(wert(block(d, "  .lt"), "--hauch"), "color-mix(in srgb, var(--c) 72%, white)");
  assert.equal(wert(block(d, "  .lt"), "--hd"), "50%");
});
