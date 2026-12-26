// Einstellungsseite: Ortsvorschläge fürs Wetter per Tastatur (Pfeile, Eingabe, Esc)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../extension/options/options.js", import.meta.url), "utf8");
const teil = src.match(/^\/\/ Auswahl in der Vorschlagsliste[\s\S]*?^function placeSuggestions[\s\S]*?^}\n/m)[0];

// kleine Attrappe für Elemente: Ereignisse, Kinder, Attribute
class Knoten {
  constructor(tag, props = {}) {
    this.tag = tag; this.children = []; this.attrs = {}; this.handlers = {}; this.hidden = false;
    Object.assign(this, props);
  }
  addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = v; }
  removeAttribute(k) { delete this.attrs[k]; }
  replaceChildren(...kids) { this.children = kids; }
  scrollIntoView() {}
  click() { (this.handlers.click || []).forEach(fn => fn({})); }
  taste(key) {
    const e = { key, stop: false, prevented: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stop = true; } };
    for (const fn of this.handlers.keydown || []) { fn(e); if (e.stop) break; }
    return e;
  }
}

function aufbau(hits) {
  const el = (tag, props = {}) => new Knoten(tag, props);
  const api = { searchPlaces: async () => hits };
  const f = new Function("el", "api", "setTimeout", `${teil}\nreturn { placeSuggestions, nextSuggestion };`);
  const { placeSuggestions, nextSuggestion } = f(el, api, (fn, ms) => ms == 250 ? (fn(), 0) : 0);
  const input = new Knoten("input", { value: "", hidden: false });
  const gewaehlt = [];
  const list = placeSuggestions(input, p => gewaehlt.push(p.label));
  return { input, list, gewaehlt, nextSuggestion };
}

const ORTE = [{ label: "Berlin, Deutschland" }, { label: "Berlin, New Hampshire" }];

async function tippen(s) {
  s.input.value = "Berlin";
  s.input.handlers.input.forEach(fn => fn());
  await new Promise(r => setImmediate(r));
}

test("Ortsvorschläge: Pfeil nach unten zweimal, Eingabetaste wählt den zweiten Treffer", async () => {
  const s = aufbau(ORTE);
  await tippen(s);
  assert.equal(s.list.hidden, false);
  s.input.taste("ArrowDown");
  s.input.taste("ArrowDown");
  assert.equal(s.list.children[1].attrs["aria-selected"], "true");
  assert.equal(s.list.children[0].attrs["aria-selected"], "false");
  const e = s.input.taste("Enter");
  assert.ok(e.prevented);
  assert.deepEqual(s.gewaehlt, ["Berlin, New Hampshire"]);
});

test("Ortsvorschläge: Eingabetaste ohne Pfeile nimmt den ersten, Pfeil nach oben beginnt unten", async () => {
  const s = aufbau(ORTE);
  await tippen(s);
  s.input.taste("Enter");
  assert.deepEqual(s.gewaehlt, ["Berlin, Deutschland"]);
  const t = aufbau(ORTE);
  await tippen(t);
  t.input.taste("ArrowUp");
  assert.equal(t.list.children[1].attrs["aria-selected"], "true");
});

test("Ortsvorschläge: Esc schließt nur die Liste und reicht die Taste nicht weiter", async () => {
  const s = aufbau(ORTE);
  await tippen(s);
  const e = s.input.taste("Escape");
  assert.equal(s.list.hidden, true);
  assert.ok(e.stop);
  // Liste zu: Esc geht weiter (Feld schließen)
  assert.equal(s.input.taste("Escape").stop, false);
});

test("Ortsvorschläge: Auswahl bleibt am Rand stehen", () => {
  const { nextSuggestion } = aufbau(ORTE);
  assert.equal(nextSuggestion(-1, 1, 2), 0);
  assert.equal(nextSuggestion(1, 1, 2), 1);
  assert.equal(nextSuggestion(0, -1, 2), 0);
  assert.equal(nextSuggestion(-1, 1, 0), -1);
});
