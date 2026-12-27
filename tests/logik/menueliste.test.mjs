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

test("Menü-Liste: Zugriffsbuchstabe für Menüs ohne eigenen – Anfangsbuchstabe, nur wenn frei, sonst keiner", () => {
  const { menuAccessPick } = lade();
  assert.equal(menuAccessPick("Mail", new Set(["f", "e", "v", "h"])), "M");
  assert.equal(menuAccessPick("Window", new Set(["f", "e", "v", "m", "h"])), "W");
  assert.equal(menuAccessPick("Fenster", new Set(["d", "b", "a", "m", "h"])), "F");
  assert.equal(menuAccessPick("Mail", new Set(["m"])), "");
  assert.equal(menuAccessPick("…", new Set()), "");
  assert.equal(menuAccessPick(null, new Set()), "");
});

// Zugriffstasten von Thunderbird für File, Edit, View, Help je Sprache (thunderbird-l10n, main, gelesen 27.12.2026:
// mail/chrome/communicator/utilityOverlay.dtd und mail/messenger/menubar.ftl); Go, Events and Tasks und Tools sind
// ausgeblendet und zählen nicht
const TB_KEYS = { en: ["F", "E", "V", "H"], de: ["D", "B", "A", "H"], fr: ["F", "n", "A", "e"], es: ["a", "E", "V", "A"], it: ["F", "m", "V", "A"] };

test("Menü-Liste: je Sprache aus texte.js keine doppelte Zugriffstaste durch Mail und Window (sonst bekommt das Menü keine)", () => {
  const { menuAccessPick, TRANSLATIONS } = lade();
  const picks = {};
  for (const [lang, keys] of Object.entries(TB_KEYS)) {
    const t = TRANSLATIONS[lang] || {};
    const used = new Set(keys.map(k => k.toLowerCase()));
    const ownKeys = [];
    for (const label of ["Mail", "Window"]) {
      const k = menuAccessPick(t[label] || label, used);
      if (k) {
        assert.ok(!used.has(k.toLowerCase()), `${lang}: ${label} doppelt`);
        used.add(k.toLowerCase());
      }
      ownKeys.push(k);
    }
    picks[lang] = ownKeys;
  }
  // jede Sprache aus texte.js ist erfasst
  for (const lang of Object.keys(TRANSLATIONS)) {
    assert.ok(lang in TB_KEYS, `Sprache ${lang} fehlt in TB_KEYS`);
  }
  assert.deepEqual(picks, { en: ["M", "W"], de: ["M", "F"], fr: ["M", ""], es: ["C", ""], it: ["P", ""] });
});

test("Menü-Liste: Menüleiste des Nutzers einmal merken und beim Abschalten nur zurückstellen, wenn noch der Wert von halo.spaces steht", () => {
  const { menubarRemember, menubarRestorePlan } = lade();
  const key = "chrome://messenger/content/messenger.xhtml#toolbar-menubar";
  // eingeblendet gespeichert (Thunderbird: „-moz-missing\n“), danach bleibt der erste Wert
  const s1 = menubarRemember({}, key, { had: true, value: "-moz-missing\n" });
  assert.deepEqual(JSON.parse(JSON.stringify(s1)), { [key]: { had: true, value: "-moz-missing\n" } });
  assert.equal(menubarRemember(s1, key, { had: true, value: "true" }), s1);
  // nichts gespeichert
  assert.deepEqual(JSON.parse(JSON.stringify(menubarRemember({}, key, { had: false, value: null }))), { [key]: { had: false } });
  // zurück: nur bei „true“ (Wert von halo.spaces)
  assert.deepEqual(JSON.parse(JSON.stringify(menubarRestorePlan(s1[key], { had: true, value: "true" }))), { set: "-moz-missing\n" });
  assert.deepEqual(JSON.parse(JSON.stringify(menubarRestorePlan({ had: false }, { had: true, value: "true" }))), { remove: true });
  assert.equal(menubarRestorePlan(s1[key], { had: true, value: "-moz-missing\n" }), null);
  assert.equal(menubarRestorePlan(s1[key], { had: false, value: null }), null);
  assert.equal(menubarRestorePlan(undefined, { had: true, value: "true" }), null);
});

test("Menü-Liste: offene Fenster bekommen das Attribut autohide so zurück, wie es vor dem Stilllegen stand (Verfassen: fehlte es, bleibt es weg)", () => {
  const { menubarRemember, menubarRestorePlan, menubarAttrPlan } = lade();
  const plain = x => JSON.parse(JSON.stringify(x));
  // Verfassen-Fenster: kein gespeicherter Wert, Attribut fehlte → nach dem Abschalten entfernen (Menüzeile wieder da)
  const kc = "chrome://messenger/content/messengercompose/messengercompose.xhtml#compose-toolbar-menubar2";
  const sc = menubarRemember({}, kc, { had: false, value: null }, { had: false, value: null });
  assert.deepEqual(plain(sc), { [kc]: { had: false, attr: { had: false } } });
  const pc = menubarRestorePlan(sc[kc], { had: true, value: "true" });
  assert.deepEqual(plain(pc), { remove: true });
  assert.deepEqual(plain(menubarAttrPlan(sc[kc], pc)), { remove: true });
  // Hauptfenster: kein gespeicherter Wert, Attribut „true“ aus Thunderbirds Vorgabe → wieder „true“
  const km = "chrome://messenger/content/messenger.xhtml#toolbar-menubar";
  const sm = menubarRemember({}, km, { had: false, value: null }, { had: true, value: "true" });
  assert.deepEqual(plain(menubarAttrPlan(sm[km], menubarRestorePlan(sm[km], { had: true, value: "true" }))), { set: "true" });
  // eingeblendet gespeichert, Attribut fehlte → entfernen
  const se = menubarRemember({}, km, { had: true, value: "-moz-missing\n" }, { had: false, value: null });
  assert.deepEqual(plain(menubarAttrPlan(se[km], menubarRestorePlan(se[km], { had: true, value: "true" }))), { remove: true });
  // ohne gemerktes Attribut (älterer Stand) wie bisher: nach dem gespeicherten Wert, ohne ihn „true“
  assert.deepEqual(plain(menubarAttrPlan({ had: false }, { remove: true })), { set: "true" });
  assert.deepEqual(plain(menubarAttrPlan({ had: true, value: "-moz-missing\n" }, { set: "-moz-missing\n" })), { remove: true });
  // das erste Merken bleibt, auch wenn später ein anderes Attribut steht
  assert.equal(menubarRemember(sc, kc, { had: true, value: "true" }, { had: true, value: "true" }), sc);
});
