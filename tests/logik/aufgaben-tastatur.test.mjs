// Aufgaben-Details ohne Maus: Zeilen, Titel und Prozentzahl sind Tab-Stationen mit Namen,
// Eingabe- und Leertaste wirken wie der Klick, nur lesbare Aufgaben bekommen keine Station
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// Element mit Attributen, genug für keyStation und keyStationPress
function knoten() {
  const attr = new Map();
  return {
    attr,
    setAttribute: (k, v) => attr.set(k, String(v)),
    removeAttribute: k => attr.delete(k),
    hasAttribute: k => attr.has(k),
  };
}
function taste(key, target, mods = {}) {
  return {
    key, target, ...mods,
    prevented: false, stopped: false,
    preventDefault() {
      this.prevented = true;
    },
    stopPropagation() {
      this.stopped = true;
    },
  };
}

test("Aufgaben-Details: Eingabe- und Leertaste ohne Zusatztaste wirken wie der Klick", () => {
  const { keyActivates } = lade();
  assert.equal(keyActivates({ key: "Enter" }), true);
  assert.equal(keyActivates({ key: " " }), true);
  assert.equal(keyActivates({ key: "Tab" }), false);
  assert.equal(keyActivates({ key: "a" }), false);
  assert.equal(keyActivates({ key: "Escape" }), false);
  for (const mod of ["altKey", "ctrlKey", "metaKey", "shiftKey", "isComposing"]) {
    assert.equal(keyActivates({ key: "Enter", [mod]: true }), false, mod);
  }
});

test("Aufgaben-Details: beschreibbare Zeile wird Station mit Namen, nur lesbare verliert sie", () => {
  const { keyStation } = lade();
  const r = knoten();
  keyStation(r, true, "Due: Tomorrow");
  assert.equal(r.attr.get("tabindex"), "0");
  assert.equal(r.attr.get("role"), "button");
  assert.equal(r.attr.get("aria-label"), "Due: Tomorrow");
  // Titel: Name aus dem eigenen Text, kein alter Name bleibt hängen
  keyStation(r, true);
  assert.equal(r.attr.has("aria-label"), false);
  assert.equal(r.attr.get("tabindex"), "0");
  keyStation(r, false);
  assert.deepEqual([...r.attr.keys()], []);
  // (ohne Element nichts tun, z. B. fehlender Titel)
  assert.doesNotThrow(() => keyStation(null, true, "x"));
});

test("Aufgaben-Details: Taste an der Station ruft die Klick-Funktion, die Aufgabenliste bekommt sie nicht", () => {
  const { keyStation, keyStationPress } = lade();
  const r = knoten();
  keyStation(r, true, "Priority: None");
  let calls = 0;
  const fn = () => calls++;
  for (const key of ["Enter", " "]) {
    const e = taste(key, r);
    assert.equal(keyStationPress(e, r, fn), true, key);
    assert.equal(e.prevented, true);
    assert.equal(e.stopped, true);
  }
  assert.equal(calls, 2);
  // andere Tasten und Zusatztasten: unverändert durchlassen
  for (const e of [taste("ArrowDown", r), taste("Tab", r), taste("Enter", r, { metaKey: true })]) {
    assert.equal(keyStationPress(e, r, fn), false);
    assert.equal(e.prevented || e.stopped, false);
  }
  // aus einem Feld in der Zeile (Leertaste beim Tippen): nicht die Zeile auslösen
  const feld = knoten();
  assert.equal(keyStationPress(taste(" ", feld), r, fn), false);
  // nur lesbare Aufgabe: keine Station, keine Wirkung
  keyStation(r, false);
  assert.equal(keyStationPress(taste("Enter", r), r, fn), false);
  assert.equal(calls, 2);
});

test("Aufgaben-Details: Fokus gilt als verloren auf Dokument, Körper oder entferntem Element", () => {
  const { focusLost } = lade();
  const body = {}, root = {};
  const doc = a => ({ activeElement: a, body, documentElement: root });
  assert.equal(focusLost(doc(null)), true);
  assert.equal(focusLost(doc(body)), true);
  assert.equal(focusLost(doc(root)), true);
  assert.equal(focusLost(doc({ isConnected: false })), true);
  assert.equal(focusLost(doc({ isConnected: true })), false);
});
