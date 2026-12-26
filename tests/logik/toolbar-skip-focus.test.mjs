// Toolbar: Tab-Platz beim Ausblenden und Abschalten (skip-focus), ohne Thunderbird mit nachgebauten Einträgen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// Eintrag wie Thunderbirds customizable-element: tabIndex gehört dem Knopf, der Eintrag selbst hat nie einen Tab-Platz
function eintrag(id, { hidden = false, squeezed = false, stop = false, klassen = [] } = {}) {
  const cls = new Set(klassen);
  const attr = new Map();
  if (squeezed) attr.set("mc-squeezed", "");
  const knopf = { tabindex: stop ? "0" : "-1" };
  return {
    id: "", hidden, knopf,
    classList: { contains: c => cls.has(c), add: c => cls.add(c), remove: c => cls.delete(c) },
    hasAttribute: n => attr.has(n), setAttribute: (n, v) => attr.set(n, v), removeAttribute: n => attr.delete(n),
    getAttribute: n => (n == "item-id" ? id : attr.get(n)),
    get tabIndex() { return -1; },
    set tabIndex(v) { knopf.tabindex = String(v); },
    querySelector(sel) {
      if (sel == '.live-content button[tabindex="0"]') return knopf.tabindex == "0" ? knopf : null;
      if (sel == ".live-content button") return knopf;
      return null;
    },
    cls,
  };
}
const leiste = lis => ({ querySelectorAll: () => lis });
const stops = lis => lis.filter(l => l.knopf.tabindex == "0").map(l => l.getAttribute("item-id"));

test("Toolbar: ausgeblendeter Eintrag mit Tab-Platz gibt ihn ab, der erste sichtbare Knopf bekommt ihn", () => {
  const { syncSkipFocus } = lade();
  const a = eintrag("a", { squeezed: true, stop: true }), b = eintrag("b"), c = eintrag("c");
  syncSkipFocus(leiste([a, b, c]));
  assert.ok(a.cls.has("skip-focus"));
  assert.deepEqual(stops([a, b, c]), ["b"]);
});

test("Toolbar: Tab-Platz auf einem sichtbaren Knopf bleibt unberührt", () => {
  const { syncSkipFocus } = lade();
  const a = eintrag("a", { squeezed: true }), b = eintrag("b"), c = eintrag("c", { stop: true });
  syncSkipFocus(leiste([a, b, c]));
  assert.deepEqual(stops([a, b, c]), ["c"]);
});

test("Toolbar: Abschalten nimmt allen Einträgen Klasse und Marke, auch dem ausgeblendeten; Abstandhalter behält seines", () => {
  const { syncSkipFocus, clearSkipFocus } = lade();
  const sp = eintrag("spacer", { klassen: ["skip-focus"] });
  const a = eintrag("a", { hidden: true, stop: true }), b = eintrag("b");
  const lis = [sp, a, b];
  syncSkipFocus(leiste(lis));
  assert.ok(a.hasAttribute("mc-skip-focus"));
  clearSkipFocus(leiste(lis));
  assert.ok(!lis.some(l => l.hasAttribute("mc-skip-focus")));
  assert.ok(!a.cls.has("skip-focus"));
  assert.ok(sp.cls.has("skip-focus"));
  assert.equal(stops(lis).length, 1);
});

test("Toolbar: gibt Thunderbird den Tab-Platz beim Freiwerden eines Knopfs einem eingeklappten Eintrag, zieht er auf den ersten sichtbaren; abgeschaltet lauscht nichts mehr", () => {
  const { syncSkipFocus, watchTabStop, unwatchTabStop } = lade();
  const a = eintrag("a", { squeezed: true }), b = eintrag("b"), c = eintrag("c");
  const lauscher = new Map();
  const content = { ...leiste([a, b, c]),
    addEventListener: (t, f, cap) => { assert.equal(cap, true); lauscher.set(t, f); },
    removeEventListener: (t, f) => { if (lauscher.get(t) == f) lauscher.delete(t); } };
  syncSkipFocus(content);
  watchTabStop(content);
  watchTabStop(content);
  assert.deepEqual([...lauscher.keys()].sort(), ["buttondisabled", "buttonenabled"]);
  // Thunderbirds #handleButtonEnabled: kein Platz ohne skip-focus da → der auslösende (eingeklappte) Eintrag bekommt ihn
  a.tabIndex = 0;
  lauscher.get("buttonenabled")();
  assert.deepEqual(stops([a, b, c]), ["b"]);
  unwatchTabStop(content);
  assert.equal(lauscher.size, 0);
});
