// Das kleine DOM der Logik-Tests selbst: was die Prüfzweige einzeln ergänzt hatten (:checked, lastElementChild, after,
// jetzt) und die Grundlagen, auf die sich die anderen Tests verlassen
import { test } from "node:test";
import assert from "node:assert/strict";
import { el, fenster } from "./minidom.mjs";

const namen = liste => liste.map(e => e.id);

test("Selektoren: :checked folgt der Eigenschaft, auch in :not() und mit Kindzeichen; Unbekanntes wirft", () => {
  const { document: doc } = fenster();
  const a = el(doc, "input#a"), b = el(doc, "input#b");
  doc.body.append(el(doc, "div.reihe", {}, a, b));
  a.checked = true;
  assert.deepEqual(namen(doc.querySelectorAll("input:checked")), ["a"]);
  assert.deepEqual(namen(doc.querySelectorAll(".reihe > input:not(:checked)")), ["b"]);
  a.checked = false;
  assert.equal(doc.querySelector(":checked"), null);
  assert.throws(() => doc.querySelector("input:hover"), /nicht unterstützt/);
});

test("lastElementChild überspringt Text, ohne Kinder null", () => {
  const { document: doc } = fenster();
  const ul = el(doc, "ul", {}, el(doc, "li#eins"), el(doc, "li#zwei"), "Text");
  assert.equal(ul.lastElementChild.id, "zwei");
  assert.ok(ul.lastElementChild.lastElementChild === null);
});

test("after: fügt dahinter in der genannten Reihenfolge ein, am Ende ebenso, und hängt Vorhandenes um", () => {
  const { document: doc } = fenster();
  const a = el(doc, "li#a"), b = el(doc, "li#b"), ul = el(doc, "ul", {}, a, b);
  a.after(el(doc, "li#c"), el(doc, "li#d"));
  assert.deepEqual(namen(ul.children), ["a", "c", "d", "b"]);
  b.after(a);
  assert.deepEqual(namen(ul.children), ["c", "d", "b", "a"]);
  b.after(a);
  assert.deepEqual(namen(ul.children), ["c", "d", "b", "a"]);
});

test("Uhr: jetzt() steht beim Auslösen auf der Fälligkeit und danach am Ende; gelöschte Zeitgeber feuern nicht", () => {
  const win = fenster(), zeiten = [];
  win.setTimeout(() => zeiten.push(win.jetzt()), 200);
  win.setTimeout(() => { zeiten.push(win.jetzt()); win.setTimeout(() => zeiten.push(win.jetzt()), 50); }, 100);
  win.clearTimeout(win.setTimeout(() => zeiten.push("nie"), 120));
  win.weiter(300);
  assert.deepEqual(zeiten, [100, 150, 200]);
  assert.equal(win.jetzt(), 300);
  assert.deepEqual(win.wartend(), []);
});
