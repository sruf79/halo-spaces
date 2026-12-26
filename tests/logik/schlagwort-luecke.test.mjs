// Schlagwort-Symbole der Mailliste: Maske mit Spalt am überlappten Symbol über die Klasse mc-tag-over (tagGapMarks),
// nicht über :has(+ .tag-icon:not([hidden])), das Gecko ab 162 im Schattenbaum beim Umschalten von `hidden` nicht erneuert
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lade } from "./lader.mjs";

// Schattenbaum wie thread-card-tags.mjs: drei feste Symbole, danach span.tag-more
function baum(sichtbar, mehr = false) {
  const el = (tag, klasse, hidden) => {
    const cls = new Set([klasse]);
    return { localName: tag, hidden, nextElementSibling: null,
      classList: { contains: k => cls.has(k), toggle: (k, an) => (an ? cls.add(k) : cls.delete(k)), has: k => cls.has(k) } };
  };
  const kinder = [0, 1, 2].map(i => el("img", "tag-icon", i >= sichtbar));
  kinder.push(el("span", "tag-more", !mehr));
  kinder.forEach((k, i) => (k.nextElementSibling = kinder[i + 1] || null));
  const imgs = kinder.slice(0, 3);
  return { imgs, root: { querySelectorAll: s => (s == "img.tag-icon" ? imgs : []) } };
}
const marken = imgs => imgs.map(i => i.classList.has("mc-tag-over"));

test("Schlagwort-Symbole: nur Symbole mit sichtbarem Nachfolger bekommen die Maske, auch nach Umschalten von hidden", () => {
  const { tagGapMarks } = lade();
  const { imgs, root } = baum(3, true);
  tagGapMarks(root);
  assert.deepEqual(marken(imgs), [true, true, false]);
  imgs[2].hidden = true;
  tagGapMarks(root);
  assert.deepEqual(marken(imgs), [true, false, false]);
  imgs[1].hidden = true;
  tagGapMarks(root);
  assert.deepEqual(marken(imgs), [false, false, false]);
  imgs[1].hidden = false;
  imgs[2].hidden = false;
  tagGapMarks(root);
  assert.deepEqual(marken(imgs), [true, true, false]);
});

test("Schlagwort-Symbole: tagsymbole.css hängt die Maske an mc-tag-over, nicht an :has()", () => {
  const css = readFileSync(fileURLToPath(new URL("../../extension/tagsymbole.css", import.meta.url)), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /:host \.tag-icon\.mc-tag-over \{\s*mask: url\("resource:\/\/mailcards\/icons\/tag-luecke\.svg"\)/);
  assert.doesNotMatch(css, /:has\(/);
});
