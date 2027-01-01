// Kalender-Suche: schnell durch die Treffer geblättert. Entf löscht den in der Ansicht gewählten Termin, er muss immer der
// markierte Treffer sein, auch wenn die Ansicht für einen früheren noch lädt.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const ruhe = () => new Promise(r => setTimeout(r, 0));
const zeit = n => ({ n, compare: o => Math.sign(n - o.n) });

// Ansicht zeigt zehn Tage ab „von“; nach goToDay ist sie erst bereit, wenn der Test es sagt
function aufbau() {
  const CalSearch = vm.runInContext("CalSearch", lade().context);
  const zeilen = [], gewaehlt = [], bereit = [];
  const view = { startDate: zeit(0), endDate: zeit(10), ready: Promise.resolve(),
    goToDay(t) {
      const von = Math.floor(t.n / 10) * 10;
      view.startDate = zeit(von);
      view.endDate = zeit(von + 10);
      view.ready = new Promise(r => bereit.push(r));
    },
    setSelectedItems: items => gewaehlt.push(items[0].hashId) };
  const gemeldet = [];
  const w = { document: { querySelectorAll: () => zeilen.filter(z => z.attrs.has("selected")) }, currentView: () => view,
    calendarController: { onSelectionChanged: e => gemeldet.push(e.detail[0].hashId) } };
  const zeile = (hashId, n) => {
    const attrs = new Map();
    const z = { attrs, __mcItem: { hashId, startDate: zeit(n) }, setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k) };
    zeilen.push(z);
    return z;
  };
  return { CalSearch, w, zeile, gewaehlt, gemeldet, bereit, markiert: () => zeilen.filter(z => z.attrs.has("selected")).map(z => z.__mcItem.hashId) };
}

bekannterFehler("Kalender-Suche: nächster Treffer in derselben Woche, während sie noch lädt – gewählt ist der markierte", async () => {
  const s = aufbau();
  const a = s.zeile("a", 21), b = s.zeile("b", 22);
  s.CalSearch.select(s.w, a);
  s.CalSearch.select(s.w, b);
  await ruhe();
  s.bereit.forEach(r => r());
  await ruhe();
  assert.deepEqual(s.markiert(), ["b"]);
  assert.equal(s.gewaehlt.at(-1), "b");
  assert.equal(s.gemeldet.at(-1), "b");
});

bekannterFehler("Kalender-Suche: über mehrere Wochen geblättert, frühere werden später fertig – gewählt ist der letzte", async () => {
  const s = aufbau();
  for (const z of [s.zeile("a", 21), s.zeile("b", 31), s.zeile("c", 41)]) {
    s.CalSearch.select(s.w, z);
  }
  for (const r of [s.bereit[2], s.bereit[1], s.bereit[0]]) {
    r();
    await ruhe();
  }
  assert.deepEqual(s.markiert(), ["c"]);
  assert.equal(s.gewaehlt.at(-1), "c");
  assert.deepEqual(s.gemeldet, ["c"]);
});

bekannterFehler("Kalender-Suche: geschlossen, während die Ansicht noch lädt – danach wird nichts mehr gewählt", async () => {
  const s = aufbau();
  s.CalSearch.select(s.w, s.zeile("a", 21));
  s.CalSearch.state(s.w).selected = null; // (wie set("") beim Schließen)
  s.bereit[0]();
  await ruhe();
  assert.deepEqual(s.gewaehlt, []);
});

test("Kalender-Suche: Treffer in der gezeigten Woche ist sofort gewählt", async () => {
  const s = aufbau();
  await s.CalSearch.select(s.w, s.zeile("a", 3));
  assert.deepEqual([s.gewaehlt, s.gemeldet], [["a"], ["a"]]);
});
