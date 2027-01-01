// Aufgabenlisten (aufgaben.js): „New List“ und „Rename“ direkt in der Zeile. Esc verwirft, Enter und Klick daneben
// übernehmen genau einmal, leere Namen ändern nichts. startNewList und renameList aus der Closure, nur Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const QUELLE = readFileSync(new URL("../../extension/api/aufgaben.js", import.meta.url), "utf8");
const hole = name => {
  const m = QUELLE.match(new RegExp(`\\n( +)const ${name} = ((?:\\w+|\\(.*?\\)) => \\{\\n[\\s\\S]*?\\n)\\1\\};\\n`));
  assert.ok(m, name);
  return m[2] + "}";
};

function knoten(doc) {
  const attrs = new Map(), hoerer = {};
  const e = {
    attrs, style: {}, hidden: false, value: "", kinder: [],
    setAttribute: (k, v) => attrs.set(k, v), getAttribute: k => attrs.get(k) ?? null, hasAttribute: k => attrs.has(k), removeAttribute: k => attrs.delete(k),
    replaceChildren: (...k) => (e.kinder = k), after: n => (e.danach = n), remove: () => (e.weg = true), select() {},
    focus: () => (doc.activeElement = e),
    addEventListener: (t, fn) => (hoerer[t] ||= []).push(fn),
    sende: (t, ev = {}) => (hoerer[t] || []).forEach(fn => fn({ preventDefault() {}, stopPropagation() {}, ...ev })),
  };
  return e;
}

// Umgebung der Closure; später: Zeitgeber laufen erst mit ablaufen()
function umgebung({ kalender = [], scheitert = false } = {}) {
  const h = lade();
  const doc = { activeElement: null, getElementById: () => null };
  const spaeter = [], angelegt = [];
  const win = { setTimeout: fn => spaeter.push(fn) };
  const el = () => knoten(doc);
  const list = el(), newRow = el(), leer = [el(), el()];
  newRow.kinder = leer;
  const cal = { manager: {
    getCalendars: () => kalender,
    createCalendar: art => ({ id: "neu", art, setProperty(k, v) { this[k] = v; } }),
    registerCalendar: c => {
      if (scheitert) throw new Error("NS_ERROR_FAILURE");
      angelegt.push(c);
    },
  } };
  const zeilen = kalender.map(k => {
    const label = el();
    const li = { label, getAttribute: () => k.id, querySelector: s => (s == ".calendar-name" ? label : label.danach && !label.danach.weg ? label.danach : null) };
    return li;
  });
  const calList = { children: zeilen, rows: [...zeilen, { getAttribute: () => "neu" }], selectedIndex: -1 };
  const namen = { cal, win, doc, el, list, newRow, newIdle: leer, inner: null, calList };
  const starte = name => vm.runInContext(`((${Object.keys(namen).join(", ")}) => ${hole(name)})`, h.context)(...Object.values(namen));
  return { doc, list, newRow, leer, angelegt, zeilen, calList, starte, ablaufen: () => spaeter.splice(0).forEach(fn => fn()) };
}

test("Neue Liste: Enter legt genau eine lokale Liste mit dem getippten Namen an und wählt sie, auch wenn danach der Fokus geht", () => {
  const u = umgebung();
  u.starte("startNewList")();
  const feld = u.newRow.kinder[1];
  feld.value = "  Einkauf ";
  feld.sende("keydown", { key: "Enter" });
  feld.sende("blur");
  u.ablaufen();
  assert.deepEqual(u.angelegt.map(c => [c.art, c.name]), [["storage", "Einkauf"]]);
  assert.match(u.angelegt[0].color, /^#/);
  assert.equal(u.calList.selectedIndex, 0);
  assert.deepEqual(u.newRow.kinder, u.leer);
  assert.equal(u.newRow.hasAttribute("data-editing"), false);
});

test("Neue Liste: Esc verwirft auch nach dem Verlassen des Felds, ein leerer Name legt nichts an, Klick daneben schon", () => {
  for (const [name, taste, anzahl] of [["Einkauf", "Escape", 0], ["   ", "Enter", 0], ["Einkauf", null, 1]]) {
    const u = umgebung();
    u.starte("startNewList")();
    const feld = u.newRow.kinder[1];
    feld.value = name;
    if (taste) {
      feld.sende("keydown", { key: taste });
    }
    feld.sende("blur");
    u.ablaufen();
    assert.equal(u.angelegt.length, anzahl, `${name} ${taste}`);
  }
});

test("Neue Liste: ein zweiter Klick auf die Zeile behält das schon Getippte; scheitert das Anlegen, geht es danach wieder", () => {
  const u = umgebung({ scheitert: true });
  const start = u.starte("startNewList");
  start();
  const feld = u.newRow.kinder[1];
  feld.value = "Einkauf";
  start();
  assert.equal(u.newRow.kinder[1], feld);
  feld.sende("keydown", { key: "Enter" });
  assert.equal(u.angelegt.length, 0);
  start();
  assert.notEqual(u.newRow.kinder[1], feld);
  assert.equal(u.newRow.hasAttribute("data-editing"), true);
});

// zählt, wie oft der Name geschrieben wird
function liste(id, name, fest = false) {
  const k = { id, geschrieben: [] };
  Object.defineProperty(k, "name", { get: () => name, set: v => {
    k.geschrieben.push(v);
    if (fest) throw new Error("NS_ERROR_FAILURE");
    name = v;
  } });
  return k;
}

test("Liste umbenennen: Enter übernimmt genau einmal und nur bei dieser Liste", () => {
  const a = liste("a", "Arbeit"), b = liste("b", "Privat");
  const u = umgebung({ kalender: [a, b] });
  u.starte("renameList")(b);
  const label = u.zeilen[1].label, feld = label.danach;
  assert.equal(feld.value, "Privat");
  assert.equal(label.hidden, true);
  feld.value = " Zuhause ";
  feld.sende("keydown", { key: "Enter" });
  feld.sende("blur");
  u.ablaufen();
  assert.deepEqual([a.geschrieben, b.geschrieben], [[], ["Zuhause"]]);
  assert.equal(label.hidden, false);
  assert.equal(feld.weg, true);
});

test("Liste umbenennen: Esc, leerer und gleicher Name schreiben nichts, Klick daneben übernimmt", () => {
  for (const [text, taste, soll] of [["Neu", "Escape", []], ["  ", "Enter", []], ["Arbeit ", "Enter", []], ["Neu", null, ["Neu"]]]) {
    const a = liste("a", "Arbeit");
    const u = umgebung({ kalender: [a] });
    u.starte("renameList")(a);
    const feld = u.zeilen[0].label.danach;
    feld.value = text;
    if (taste) {
      feld.sende("keydown", { key: taste });
    }
    feld.sende("blur");
    u.ablaufen();
    assert.deepEqual(a.geschrieben, soll, `${text} ${taste}`);
  }
});

test("Liste umbenennen: lehnt der Kalender ab, steht wieder der alte Name da; ein zweiter Aufruf behält das offene Feld", () => {
  const a = liste("a", "Arbeit", true);
  const u = umgebung({ kalender: [a] });
  const um = u.starte("renameList");
  um(a);
  const label = u.zeilen[0].label, feld = label.danach;
  feld.value = "Neu";
  um(a);
  assert.equal(label.danach, feld);
  feld.sende("keydown", { key: "Enter" });
  assert.deepEqual([a.name, label.hidden, feld.weg], ["Arbeit", false, true]);
  um({ id: "fehlt", name: "x" });
  assert.equal(label.hidden, false);
});
