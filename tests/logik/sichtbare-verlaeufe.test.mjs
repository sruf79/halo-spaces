// Kapseln im Dunkeln (Freigabe director 27.12.2026): die Prüfungen „Kapseln: Mail-Symbolleiste plastisch …“ und „Knöpfe:
// plastisch in allen Spaces …“ verlangen genau zwei sichtbare Verläufe; die dritte, ganz durchsichtige Schicht in Ruhe
// (53e38ddd) zählt nicht mit. Als durchsichtig gilt nur ein Verlauf, dessen Farbstufen alle Deckkraft 0 haben; eine
// dritte sichtbare Schicht macht die Prüfung weiter rot. Geprüft wird visible_gradients aus halo_test.py (ohne Thunderbird).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const zaehle = img => JSON.parse(execFileSync("python3", ["-c",
  `import json, sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport halo_test as h\nprint(json.dumps(h.visible_gradients(${JSON.stringify(img)})))`], { encoding: "utf8" }));

// gemessen im Teil 4 am 27.12.2026 (Mac dunkel, Ruhe)
const DURCHSICHTIG = "linear-gradient(rgba(255, 255, 255, 0), rgba(255, 255, 255, 0) 45%, rgba(255, 255, 255, 0))";
const GLANZ = "linear-gradient(rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0) 45%, rgba(0, 0, 0, 0.06))";
const GRUND = "linear-gradient(color(srgb 0.241176 0.241176 0.241176), color(srgb 0.241176 0.241176 0.241176))";

test("Ruhe im Dunkeln: durchsichtige Schicht über Glanz und Grundfarbe zählt als zwei", () => {
  assert.equal(zaehle([DURCHSICHTIG, GLANZ, GRUND].join(", ")), 2);
  assert.equal(zaehle([GLANZ, GRUND].join(", ")), 2);
});

test("Gegenprobe: eine dritte sichtbare Schicht bleibt sichtbar (Prüfung rot)", () => {
  // schon eine Stufe mit Deckkraft über 0 reicht
  assert.equal(zaehle(["linear-gradient(rgba(255, 255, 255, 0), rgba(255, 255, 255, 0.01) 45%, rgba(255, 255, 255, 0))", GLANZ, GRUND].join(", ")), 3);
  assert.equal(zaehle([GLANZ, GLANZ, GRUND].join(", ")), 3);
  // Farben ohne Deckkraftangabe, unbekannte Farbwörter und Verläufe ohne erkennbare Farbe gelten als sichtbar
  assert.equal(zaehle("linear-gradient(transparent, white)"), 1);
  assert.equal(zaehle("linear-gradient(rgb(0, 0, 0), rgba(0, 0, 0, 0))"), 1);
  assert.equal(zaehle("linear-gradient(color(srgb 1 1 1 / 0.2), transparent)"), 1);
});

test("durchsichtig nur, wenn alle Farbstufen Deckkraft 0 haben", () => {
  assert.equal(zaehle("linear-gradient(transparent, transparent)"), 0);
  assert.equal(zaehle("linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, 50%, color(srgb 1 1 1 / 0) 100%)"), 0);
  assert.equal(zaehle("linear-gradient(180deg, hsla(0, 0%, 100%, 0), rgba(255, 255, 255, 0))"), 0);
  assert.equal(zaehle("repeating-linear-gradient(rgba(0, 0, 0, 0) 0px, rgba(0, 0, 0, 0) 4px)"), 0);
});

test("andere Bilder und leere Werte zählen nicht", () => {
  assert.equal(zaehle("none"), 0);
  assert.equal(zaehle(""), 0);
  assert.equal(zaehle(`radial-gradient(rgba(255, 255, 255, 0.5), transparent), ${GRUND}`), 1);
  assert.equal(zaehle(`url("chrome://x/y.svg"), ${GLANZ}`), 1);
});
