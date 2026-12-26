// Mac: Kontaktfotos – das Hilfsskript darf an einem Kontakt ohne Vorschaubild nie die ganze Aufzählung abbrechen (GitHub #89)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Kontaktfotos: Lesen und Schreiben des Vorschaubilds sind je Kontakt abgesichert", () => {
  const src = readFileSync(new URL("../../extension/api/grundlagen.js", import.meta.url), "utf8");
  const skript = src.slice(src.indexOf("const MAC_PHOTOS_SCRIPT"), src.indexOf("const MacPhotos"));
  const t = skript.indexOf("try {");
  const w = skript.indexOf("writeToFileAtomically(dir");
  const th = skript.indexOf("c.thumbnailImageData");
  const ende = skript.indexOf("} catch", t);
  assert.ok(t > 0 && ende > t, "try/catch fehlt");
  assert.ok(th > t && th < ende, "Vorschaubild wird außerhalb von try gelesen");
  assert.ok(w > t && w < ende, "Schreiben liegt außerhalb von try");
});

test("Kontaktfotos: Fotos und Liste werden nur bei Änderung geschrieben, Takt 6 Stunden", () => {
  const src = readFileSync(new URL("../../extension/api/grundlagen.js", import.meta.url), "utf8");
  const skript = src.slice(src.indexOf("const MAC_PHOTOS_SCRIPT"), src.indexOf("const MacPhotos"));
  assert.ok(skript.indexOf("isEqualToData") > 0 && skript.indexOf("isEqualToData") < skript.indexOf("writeToFileAtomically(dir"), "Foto wird ohne Vergleich geschrieben");
  assert.ok(skript.includes("altIndex"), "Liste wird ohne Vergleich geschrieben");
  assert.ok(src.includes("geaendert || this.version == 0"), "Neuladen und Bilder verwerfen nicht an Änderung gebunden");
  const impl = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
  assert.ok(/MacPhotos\.sync\(\);\s*\}\s*\}, 6 \* 3600 \* 1000\)/.test(impl), "Takt nicht 6 Stunden");
});
