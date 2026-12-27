// Knopf ≡ unter Windows und Linux: Alt, F10 und Alt+Buchstabe öffnen die Liste mit den Menüs (UCQmo)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const altDown = (open = false, mods = {}) => ({ type: "keydown", key: "Alt", altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, open, ...mods });
const altUp = (open = false) => ({ type: "keyup", key: "Alt", altKey: false, open });
const lauf = (step, evs) => {
  let state = { down: false, combo: false, wasOpen: false };
  const actions = [];
  for (const ev of evs) {
    const r = step(state, ev);
    state = r.state;
    actions.push(r.action);
  }
  return actions;
};

test("Menü-Liste: Alt allein öffnet beim Loslassen, nochmals Alt schließt (Liste war beim Drücken offen)", () => {
  const { menuListKeyStep } = lade();
  assert.deepEqual(lauf(menuListKeyStep, [altDown(), altUp()]), [null, "open"]);
  assert.deepEqual(lauf(menuListKeyStep, [altDown(true), altUp(false)]), [null, "close"]);
  // das Loslassen verhindert Firefox' eigene Menüleiste
  const r = menuListKeyStep({ down: true, combo: false, wasOpen: false }, altUp());
  assert.equal(r.prevent, true);
});

test("Menü-Liste: AltGr, Umschalt+Alt, Alt+Tab (Fensterwechsel), Alt+Klick und Alt mit anderer Taste öffnen nichts", () => {
  const { menuListKeyStep } = lade();
  assert.deepEqual(lauf(menuListKeyStep, [altDown(false, { ctrlKey: true }), altUp()]), [null, null]);
  assert.deepEqual(lauf(menuListKeyStep, [altDown(false, { shiftKey: true }), altUp()]), [null, null]);
  assert.deepEqual(lauf(menuListKeyStep, [altDown(), { type: "blur" }, altUp()]), [null, null, null]);
  assert.deepEqual(lauf(menuListKeyStep, [altDown(), { type: "mousedown" }, altUp()]), [null, null, null]);
  assert.deepEqual(lauf(menuListKeyStep, [altDown(), { type: "keydown", key: "Tab", altKey: true }, altUp()]), [null, null, null]);
  assert.deepEqual(lauf(menuListKeyStep, [altDown(), { type: "keydown", key: "ArrowLeft", altKey: true }, altUp()]), [null, null, null]);
  // ein Loslassen ohne gesehenes Drücken (Liste von Firefox schon geschlossen) öffnet nicht wieder
  assert.deepEqual(lauf(menuListKeyStep, [altUp()]), [null]);
});

test("Menü-Liste: Alt+Buchstabe fragt nach dem Menü, nur bei geschlossener Liste und ohne Strg/Meta", () => {
  const { menuListKeyStep } = lade();
  const f = { type: "keydown", key: "f", altKey: true, ctrlKey: false, metaKey: false, open: false };
  assert.deepEqual(lauf(menuListKeyStep, [altDown(), f, altUp()]), [null, "letter", null]);
  assert.equal(menuListKeyStep({}, { ...f, key: "D" }).action, "letter");
  assert.equal(menuListKeyStep({}, { ...f, key: "ä" }).action, "letter");
  assert.equal(menuListKeyStep({}, { ...f, open: true }).action, null);
  assert.equal(menuListKeyStep({}, { ...f, ctrlKey: true }).action, null);
  assert.equal(menuListKeyStep({}, { ...f, key: "ArrowDown" }).action, null);
  assert.equal(menuListKeyStep({}, { ...f, key: "-" }).action, null);
});

test("Menü-Liste: F10 schaltet wie Alt, Umschalt+F10 (Kontextmenü) und Strg+F10 nicht", () => {
  const { menuListKeyStep } = lade();
  const f10 = { type: "keydown", key: "F10", altKey: false, ctrlKey: false, shiftKey: false, metaKey: false };
  assert.deepEqual(menuListKeyStep({}, f10).action, "toggle");
  assert.equal(menuListKeyStep({}, f10).prevent, true);
  assert.equal(menuListKeyStep({}, { ...f10, shiftKey: true }).action, null);
  assert.equal(menuListKeyStep({}, { ...f10, ctrlKey: true }).action, null);
});

test("Menü-Liste: Zugriffsbuchstabe für Menüs ohne eigenen – erster freier Buchstabe der Beschriftung", () => {
  const { menuAccessPick } = lade();
  assert.equal(menuAccessPick("Mail", new Set(["f", "e", "v", "h"])), "M");
  assert.equal(menuAccessPick("Window", new Set(["f", "e", "v", "m", "h"])), "W");
  // Deutsch: Datei, Bearbeiten, Ansicht, Mail, Hilfe – „Fenster“ bekommt F
  assert.equal(menuAccessPick("Fenster", new Set(["d", "b", "a", "m", "h"])), "F");
  assert.equal(menuAccessPick("Mail", new Set(["m"])), "a");
  assert.equal(menuAccessPick("…", new Set()), "");
  assert.equal(menuAccessPick(null, new Set()), "");
});
