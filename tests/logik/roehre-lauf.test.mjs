// Glasröhre: Wechsel zwischen zwei Bereichen (Fassung 48, 26.12.2026): keine Linie, alter und neuer Kreis enden
// gemeinsam nach 500 ms; neuer Kreis wächst, federt und blitzt auf, alter schrumpft mit seinem Licht von außen nach innen
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lade } from "./lader.mjs";

const { roehreNeu, roehreAlt, roehreAltLicht, roehreNeuAb, roehreAltAb, ROEHRE_D, ROEHRE_RAND_ALT } = lade();
const nah = (x, y, d = 1e-6) => assert.ok(Math.abs(x - y) <= d, `${x} statt ${y}`);
const rein = x => JSON.parse(JSON.stringify(x)); // (Werte aus dem Lader-Kontext)
const co = x => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));

test("Dauer: 500 ms für jeden Weg, beide Kreise am Ende in Ruhe (neu Größe 1, kein Aufblitzen; alt ohne Fläche und Licht)", () => {
  assert.equal(ROEHRE_D, 500);
  const n = roehreNeu(500), a = roehreAlt(500);
  nah(n.G, 1);
  nah(n.B, 0);
  nah(n.dr, 0);
  nah(n.sym, 1);
  nah(n.L, 1);
  nah(a.op, 0);
  nah(a.g, 0);
  nah(a.R, 19 * 0.07);
});

test("Neuer Kreis: Größe 0,28 → 1,076 bei 261 ms (38 auf 41 px), dann ohne Unterschwingen zurück auf 1; Einblenden in 40 ms", () => {
  nah(roehreNeu(0).G, 0.28);
  nah(roehreNeu(130.5).G, 0.28 + 0.796 * 0.75);
  nah(roehreNeu(261).G, 1.076);
  nah(roehreNeu(261 + 113.5).G, 1 + 0.076 * 0.5);
  nah(roehreNeu(488).G, 1);
  let max = 0, min = 9;
  for (let t = 0; t <= 500; t++) {
    const g = roehreNeu(t).G;
    max = Math.max(max, g);
    if (t > 261) {
      min = Math.min(min, g);
    }
  }
  nah(max, 1.076);
  assert.ok(min >= 1 - 1e-9, `Unterschwingen ${min}`);
  nah(roehreNeu(20).ein, 0.5);
  nah(roehreNeu(40).ein, 1);
});

test("Aufblitzen: ab 102 ms mit co() bis 261 ms voll, danach (1 − (t − 261) / 239)^1,5 bis 0 bei 500 ms", () => {
  nah(roehreNeu(102).B, 0);
  nah(roehreNeu(181.5).B, 0.5);
  nah(roehreNeu(261).B, 1);
  nah(roehreNeu(380.5).B, 0.5 ** 1.5);
  nah(roehreNeu(500).B, 0);
});

test("Gedrückte Fläche: mit der Maus voll bis 193 ms, weg bis 364 ms; Tastatur und Menü in 45 ms eingeblendet", () => {
  nah(roehreNeu(0).dr, 1);
  nah(roehreNeu(193).dr, 1);
  nah(roehreNeu(278.5).dr, 0.5);
  nah(roehreNeu(364).dr, 0);
  nah(roehreNeu(0, 1, false).dr, 0);
  nah(roehreNeu(22.5, 1, false).dr, 0.5);
  nah(roehreNeu(45, 1, false).dr, 1);
});

test("Symbol: 24 → 27 px in 148 ms mit aus(), auf 23 px bis 313 ms, auf 24 px bis 466 ms; beginnt in der gehaltenen Größe", () => {
  nah(roehreNeu(0).sym, 1);
  nah(roehreNeu(148).sym, 1.14);
  nah(roehreNeu(74).sym, 1 + 0.14 * (1 - 0.5 ** 3));
  nah(roehreNeu(313).sym, 0.96);
  nah(roehreNeu(466).sym, 1);
  nah(roehreNeu(0, 0.86).sym, 0.86);
  nah(roehreNeu(148, 0.86).sym, 1.14);
});

test("Ruhelicht wächst rund nach außen: L = aus((t − 136) / 239), Front 20 + 43,8·L^1,6, weicher Rand 8 + 26·L; Fläche dunkel", () => {
  const n0 = roehreNeu(136), n1 = roehreNeu(375), nm = roehreNeu(136 + 119.5);
  nah(n0.L, 0);
  nah(n0.f, 20);
  nah(n0.w, 8);
  nah(nm.L, 1 - 0.5 ** 3);
  nah(nm.f, 20 + 43.8 * nm.L ** 1.6);
  nah(n1.f, 63.8);
  nah(n1.w, 34);
  nah(roehreNeu(102).fa, 0.3);
  nah(roehreNeu(261).fa, 0.3 * (1 - co(159 / 295)) + 0.22);
});

test("Alter Kreis: R = 19·(1 − 0,93·co(t/500)), Fläche und Ring gehen erst unter R = 13 px weg, Licht gesamt nach Formel", () => {
  nah(roehreAlt(0).R, 19);
  nah(roehreAlt(0).op, 1);
  nah(roehreAlt(250).R, 19 * (1 - 0.93 * 0.5));
  nah(roehreAlt(250).g, 1 - 0.25 * 0.5);
  for (let t = 0; t <= 500; t += 5) {
    const a = roehreAlt(t);
    if (a.R >= 13) {
      nah(a.op, 1);
    }
    if (a.R <= 6) {
      nah(a.op, 0);
    }
    nah(a.e, a.R / 19);
    nah(a.lw, 11.3 * (0.4 + 0.6 * a.e));
  }
  nah(roehreAlt(40).u, 0.5);
  nah(roehreAlt(80).u, 1);
});

test("Licht des alten Kreises hängt am Ring: am Ring voll, außen über lw auf 0, innen füllt es die Mitte, wie Fläche und Ring weggehen", () => {
  const st = roehreAltLicht(19, 11.3, 1);
  assert.deepEqual(rein(st.slice(0, 4).map(s => s.slice(1))), [[0, 1], [0, 1], [0, 1], [1, 0]]);
  nah(st.at(-1)[0], 30.3);
  nah(st.at(-1)[1], 0);
  nah(st[4][1], (1 - (1 / 64) * (3 - 0.25)) ** 1.25);
  const leer = roehreAltLicht(8, 6, 0);
  assert.deepEqual(rein(leer.slice(0, 4).map(([r, f, ruhe]) => [+r.toFixed(3), +f.toFixed(3), ruhe])), [[0, 0.45, 0], [5.6, 0.8, 0], [7.68, 0.97, 0], [8, 1, 0]]);
  assert.deepEqual(rein(ROEHRE_RAND_ALT.hell), { mailButton: 75, addressBookButton: 77, calendarButton: 82, tasksButton: 78, chatButton: 77, settingsButton: 92 });
  assert.deepEqual(rein(ROEHRE_RAND_ALT.dunkel), { mailButton: 80, addressBookButton: 76, calendarButton: 73, tasksButton: 77, chatButton: 78, settingsButton: 79 });
});

test("Neuer Klick mitten im Wechsel ohne Sprung: der wachsende schrumpft von seiner Größe aus, der schrumpfende wächst von seiner aus", () => {
  for (const e of [0.3, 0.5, 0.8, 0.95, 1]) {
    nah(roehreAlt(roehreAltAb(e)).e, e, 1e-9);
    nah(roehreNeu(roehreNeuAb(e)).G, e, 1e-9);
  }
  nah(roehreNeuAb(0.1), 0);
  nah(roehreAltAb(1), 0);
});

test("Keine Linie mehr: kein Weg, kein Komet, kein SVG des Laufs in Code und Stil; Licht in Ruhe bis 29,8 statt 36 px", () => {
  const js = readFileSync(fileURLToPath(new URL("../../extension/api/implementation.js", import.meta.url)), "utf8");
  const css = readFileSync(fileURLToPath(new URL("../../chrome/userChrome.css", import.meta.url)), "utf8");
  for (const alt of ["roehrePlan", "roehreKomet", "roehreWeg", "mc-rl-", "createElementNS(SVGNS"]) {
    assert.ok(!js.includes(alt), alt);
  }
  assert.ok(!css.includes(".mc-roehre-lauf"), ".mc-roehre-lauf im Stil");
  const licht = css.slice(css.indexOf("#spacesToolbar > .mc-roehre .mc-roehre-licht {"));
  const block = licht.slice(0, licht.indexOf("}"));
  assert.ok(block.includes("calc(var(--mt-r-s) * 0), transparent) 29.8px"), block);
  assert.ok(!block.includes(") 30px") && !block.includes(") 36px"), "Licht reicht über 29,8 px");
});

test("Schalter heißt „Color glow“, übersetzt in allen Sprachen (interner Schlüssel sidebarGlow bleibt)", () => {
  const { DE, FR, ES, IT } = lade();
  assert.equal(DE["Color glow"], "Farbiges Leuchten");
  assert.equal(FR["Color glow"], "Lueur colorée");
  assert.equal(ES["Color glow"], "Brillo de color");
  assert.equal(IT["Color glow"], "Bagliore colorato");
  assert.equal(DE["Sidebar glow"], undefined);
});
