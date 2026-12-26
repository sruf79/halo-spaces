// Thunderbird 153 und 162 kennen Node.ownerGlobal nicht mehr (es heißt documentGlobal): halo nutzt
// stattdessen el.ownerDocument.defaultView. Die Eigenschaft darf in extension/ nicht vorkommen.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "extension");

function dateien(ordner) {
  return fs.readdirSync(ordner, { withFileTypes: true }).flatMap(e => {
    const p = path.join(ordner, e.name);
    if (e.isDirectory()) return dateien(p);
    return /\.(js|mjs|json|css|xhtml|html)$/.test(e.name) ? [p] : [];
  });
}

test("ownerGlobal kommt in extension/ nicht vor", () => {
  const treffer = dateien(wurzel).filter(f => fs.readFileSync(f, "utf8").includes("ownerGlobal"));
  assert.deepEqual(treffer, []);
});
