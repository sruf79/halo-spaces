// Kalender-Suche, Laden und Beobachten (CalSearch.load/watch/unwatch/open) ohne Thunderbird: ein Laden, das vor einer
// Änderung begann, wird verworfen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const tick = () => new Promise(r => setTimeout(r, 0));

function umgebung() {
  const api = lade();
  const abfragen = [], beobachter = new Set();
  const composite = {
    getItemsAsArray: () => new Promise((ok, fehler) => abfragen.push({ ok, fehler })),
    addObserver: o => beobachter.add(o),
    removeObserver: o => beobachter.delete(o),
  };
  api.context.ChromeUtils.importESModule = () => ({ cal: { view: { getCompositeCalendar: () => composite } } });
  api.context.ChromeUtils.generateQI = () => () => {};
  const CalSearch = vm.runInContext("CalSearch", api.context);
  const zeit = [];
  const w = { setTimeout: fn => zeit.push(fn) - 1, clearTimeout: i => { if (i != null) zeit[i] = null; } };
  return { CalSearch, abfragen, beobachter, w, zeit, context: api.context };
}

test("Suche: Zustand je Fenster nur einmal angelegt", () => {
  const { CalSearch, w } = umgebung();
  const st = CalSearch.state(w);
  assert.equal(st.term, "");
  assert.equal(CalSearch.state(w), st);
  assert.notEqual(CalSearch.state({}), st);
});

test("Suche: eine Abfrage für gleichzeitige Aufrufe, danach aus dem Speicher; Fehler ergibt eine leere Liste", async () => {
  const { CalSearch, abfragen, w } = umgebung();
  const a = CalSearch.load(w), b = CalSearch.load(w);
  assert.equal(abfragen.length, 1);
  abfragen[0].ok(["t1"]);
  await a;
  await b;
  assert.deepEqual([...CalSearch.state(w).items], ["t1"]);
  await CalSearch.load(w);
  assert.equal(abfragen.length, 1);
  const w2 = { ...w, __mcCalSearch: undefined };
  const c = CalSearch.load(w2);
  abfragen[1].fehler(new Error("x"));
  await c;
  assert.equal(CalSearch.state(w2).items.length, 0);
});

test("Suche: Änderung während des Ladens – das alte Ergebnis wird verworfen und neu gefragt", async () => {
  const { CalSearch, abfragen, beobachter, w, zeit } = umgebung();
  const st = CalSearch.state(w);
  st.term = "a";
  CalSearch.watch(w);
  CalSearch.watch(w);
  assert.equal(beobachter.size, 1);
  let gezeichnet = 0;
  CalSearch.render = () => gezeichnet++;
  let fertig = false;
  CalSearch.load(w).then(() => (fertig = true));
  const [o] = beobachter;
  o.onAddItem();
  o.onModifyItem(); // zwei Meldungen kurz nacheinander: ein Neuladen
  assert.equal(zeit.filter(Boolean).length, 1);
  zeit.filter(Boolean)[0]();
  assert.equal(abfragen.length, 2);
  abfragen[0].ok(["alt"]);
  await tick();
  assert.equal(st.items, null);
  assert.equal(fertig, false);
  abfragen[1].ok(["neu"]);
  await tick();
  assert.deepEqual([...st.items], ["neu"]);
  assert.equal(fertig, true);
  assert.equal(gezeichnet, 1);
});

test("Suche: ohne Begriff oder nach dem Ende lädt eine gemeldete Änderung nicht neu", () => {
  const { CalSearch, abfragen, beobachter, w, zeit } = umgebung();
  const st = CalSearch.state(w);
  CalSearch.watch(w);
  const [o] = beobachter;
  o.onLoad();
  zeit.filter(Boolean)[0]();
  assert.equal(abfragen.length, 0);
  st.term = "a";
  o.onDeleteItem();
  CalSearch.unwatch(w);
  assert.equal(beobachter.size, 0);
  assert.equal(st.observer, null);
  zeit.filter(Boolean).at(-1)();
  assert.equal(abfragen.length, 0);
});

test("Suche: Öffnen wie der Doppelklick – je nach Einstellung Bearbeiten oder Ansehen", () => {
  const { CalSearch, context } = umgebung();
  const lauf = [];
  const w = { modifyEventWithDialog: (i, x) => lauf.push(["bearbeiten", i, x]), openEventDialogForViewing: i => lauf.push(["ansehen", i]) };
  CalSearch.open(w, "t");
  context.Services.prefs.setBoolPref("calendar.events.defaultActionEdit", false);
  CalSearch.open(w, "t");
  assert.deepEqual(lauf, [["bearbeiten", "t", true], ["ansehen", "t"]]);
});
