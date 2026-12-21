// Zuschnitt eines Symbols für die Einstellungs-Kategorie (cropSvg): neuer viewBox, nur die Kachel
// fällt weg – ein Rechteck im clipPath bleibt (sonst zeigte die Kategorie ein leeres weißes Quadrat)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lade } from "./lader.mjs";

const { cropSvg } = lade();
const LOGO = readFileSync(fileURLToPath(new URL("../../extension/about/icon.svg", import.meta.url)), "utf8");
const rects = t => t.match(/<rect\b[^>]*\/>/g) || [];

test("Zuschnitt: Logo behält das Rechteck im clipPath und die fünf Teile samt Bogen, nur die Kachel fällt weg", () => {
  const out = cropSvg(LOGO, "3 3 58 58");
  assert.match(out, /viewBox="3 3 58 58"/);
  assert.match(out, /<clipPath id="kc"><rect\b[^>]*\/><\/clipPath>/);
  // Kachel = Fläche, Lichtkante und Haarlinie (Klasse „kachel“): alle drei fallen weg, nichts sonst
  const kachel = rects(LOGO).filter(r => /class="[^"]*\bkachel\b/.test(r));
  assert.equal(kachel.length, 3);
  assert.equal(rects(out).length, rects(LOGO).length - 3);
  assert.ok(!/class="[^"]*\bkachel\b/.test(out), "Kachel ist noch da");
  assert.match(out, /<g class="ring"[^>]*>(<path [^>]*fill="#[0-9A-F]{6}"\/>){5}<\/g>/);
  for (const farbe of ["#0A84FF", "#30B850", "#FF8A00", "#FF2D78", "#AF52DE"]) {
    assert.ok(out.includes(`fill="${farbe}"`), farbe);
  }
  assert.equal((out.match(/class="kern"/g) || []).length, 2, "Neonbogen hell und dunkel");
});

test("Zuschnitt: ohne defs fällt das erste Rechteck weg, ohne Rechteck bleibt alles", () => {
  const alt = '<svg viewBox="0 0 64 64"><rect x="2" y="2" width="60" height="60" fill="#FFF"/><circle r="5"/></svg>';
  assert.equal(cropSvg(alt, "3 3 58 58"), '<svg viewBox="3 3 58 58"><circle r="5"/></svg>');
  const ohne = '<svg viewBox="0 0 64 64"><defs><mask id="m"><rect width="9" height="9"/></mask></defs><circle r="5"/></svg>';
  assert.equal(cropSvg(ohne, "1 1 2 2"), ohne.replace("0 0 64 64", "1 1 2 2"));
});
