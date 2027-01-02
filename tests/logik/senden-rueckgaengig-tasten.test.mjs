// „Senden rückgängig“ im Hauptfenster (UndoSend.attachMain in extension/api/mail.js): wann ⌘Z bzw. Strg+Z die wartende
// Mail zurückholt und wann es Thunderbirds „Rückgängig“ bleibt; dazu das automatische Speichern danach
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// Hauptfenster mit wartender Mail; taste()/befehl() melden, ob das Ereignis angehalten wurde
function aufbau({ os = "Darwin", canUndo = () => false } = {}) {
  const { UndoSend } = lade({ os });
  const hoerer = new Map();
  const w = {
    messenger: { canUndo },
    addEventListener: (typ, fn, capture) => hoerer.set(`${typ}|${capture}`, fn),
    removeEventListener: (typ, fn, capture) => hoerer.get(`${typ}|${capture}`) == fn && hoerer.delete(`${typ}|${capture}`),
  };
  const zurueck = [];
  UndoSend.undo = win => {
    zurueck.push(win.name);
    UndoSend.pending.delete(win);
  };
  const warten = name => {
    UndoSend.pending.set({ name }, {});
    UndoSend.lastWasSend = true;
  };
  const taste = (key, extra = {}) => {
    let halt = 0;
    hoerer.get("keydown|true")?.({ key, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, target: { localName: "tree" },
      preventDefault: () => halt++, stopPropagation: () => halt++, ...extra });
    return halt == 2;
  };
  const befehl = (id, command = null) => hoerer.get("command|true")?.({ target: { id, getAttribute: () => command } });
  UndoSend.attachMain(w);
  return { UndoSend, w, hoerer, zurueck, warten, taste, befehl };
}

test("Senden rückgängig: ⌘Z am Mac, Strg+Z anderswo; die jeweils andere Taste und beide zusammen nicht", () => {
  for (const [os, richtig, falsch] of [["Darwin", "metaKey", "ctrlKey"], ["WINNT", "ctrlKey", "metaKey"], ["Linux", "ctrlKey", "metaKey"]]) {
    const { zurueck, warten, taste } = aufbau({ os });
    warten("a");
    assert.equal(taste("z", { [falsch]: true }), false, os);
    assert.equal(taste("z", { metaKey: true, ctrlKey: true }), false, os);
    assert.deepEqual(zurueck, [], os);
    assert.equal(taste("z", { [richtig]: true }), true, os);
    assert.deepEqual(zurueck, ["a"], os);
  }
});

test("Senden rückgängig: in Textfeldern und bearbeitbaren Bereichen bleibt ⌘Z beim Text", () => {
  const { zurueck, warten, taste } = aufbau();
  warten("a");
  const felder = [{ localName: "input" }, { localName: "TEXTAREA" }, { localName: "div", isContentEditable: true },
    { localName: "span", closest: s => (s.includes("contenteditable") ? {} : null) }];
  for (const feld of felder) {
    assert.equal(taste("z", { metaKey: true, target: feld }), false, feld.localName);
    // im Shadow-DOM (Suchfeld) nennt nur originalTarget das Feld
    assert.equal(taste("z", { metaKey: true, originalTarget: feld }), false, feld.localName);
  }
  assert.deepEqual(zurueck, []);
});

test("Senden rückgängig: nach Löschen per Taste oder Verschieben, Archivieren und Spam per Befehl gehört ⌘Z wieder Thunderbird", () => {
  const taten = [t => t.taste("Delete"), t => t.taste("Backspace"), t => t.befehl("cmd_delete"), t => t.befehl("button-archive"),
    t => t.befehl("x", "cmd_moveToFolder"), t => t.befehl("junkButton")];
  for (const tat of taten) {
    const t = aufbau();
    t.warten("a");
    tat(t);
    assert.equal(t.taste("z", { metaKey: true }), false, String(tat));
    assert.deepEqual(t.zurueck, [], String(tat));
  }
  const t = aufbau();
  t.warten("a");
  t.befehl("cmd_newMessage");
  assert.equal(t.taste("z", { metaKey: true }), true, "ein anderer Befehl stört nicht");
});

test("Senden rückgängig: hat Thunderbird seit dem Senden etwas Eigenes rückgängig zu machen, geht das vor", () => {
  let kann = false;
  const { UndoSend, zurueck, warten, taste } = aufbau({ canUndo: () => kann });
  warten("a");
  kann = true;
  assert.equal(taste("z", { metaKey: true }), false);
  // schon vor dem Senden vorhanden: zählt nicht
  UndoSend.canUndoAtHold = true;
  assert.equal(taste("z", { metaKey: true }), true);
  assert.deepEqual(zurueck, ["a"]);
});

test("Senden rückgängig: ein zweites ⌘Z direkt danach holt keine ältere wartende Mail zurück", () => {
  const { UndoSend, zurueck, warten, taste } = aufbau();
  warten("erste");
  warten("zweite");
  assert.equal(taste("z", { metaKey: true }), true);
  assert.equal(taste("z", { metaKey: true }), false);
  assert.deepEqual(zurueck, ["zweite"]);
  assert.equal(UndoSend.pending.size, 1);
});

test("Senden rückgängig: je Fenster nur einmal eingehängt, Abschalten nimmt beide Beobachter weg und erlaubt neues Einhängen", () => {
  const { UndoSend, w, hoerer, zurueck, warten, taste } = aufbau();
  const erster = hoerer.get("keydown|true");
  UndoSend.attachMain(w);
  assert.equal(hoerer.get("keydown|true"), erster);
  UndoSend.detachMain(w);
  assert.equal(hoerer.size, 0);
  UndoSend.detachMain(w);
  UndoSend.attachMain(w);
  warten("a");
  assert.equal(taste("z", { metaKey: true }), true);
  assert.deepEqual(zurueck, ["a"]);
});

test("Senden rückgängig: das automatische Speichern beginnt neu, ein alter Zeitgeber läuft nicht mit; ausgeschaltet bleibt es aus", () => {
  const { UndoSend } = aufbau();
  const geloescht = [], gesetzt = [];
  const AutoSave = () => {};
  const win = { gAutoSaveInterval: 300000, gAutoSaveTimeout: 7, AutoSave, clearTimeout: id => geloescht.push(id), setTimeout: (...a) => gesetzt.push(a) && 8 };
  UndoSend.restartAutoSave(win);
  assert.deepEqual([geloescht, gesetzt, win.gAutoSaveTimeout], [[7], [[AutoSave, 300000]], 8]);
  UndoSend.restartAutoSave(Object.assign(win, { gAutoSaveInterval: 0 }));
  assert.equal(gesetzt.length, 1);
});
