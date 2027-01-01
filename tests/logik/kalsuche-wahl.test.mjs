// Kalender-Suche: neuer und geleerter Suchbegriff (CalSearch.set), Wählen eines Treffers (select) und Nachladen beim
// Rollen (grow), mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const tick = () => new Promise(r => setTimeout(r, 0));
const element = () => {
  const e = { attrs: {}, hidden: false, kinder: [1], setAttribute(k, v) { e.attrs[k] = v; }, removeAttribute(k) { delete e.attrs[k]; } };
  e.replaceChildren = () => (e.kinder = []);
  return e;
};

function umgebung() {
  const api = lade();
  const CalSearch = vm.runInContext("CalSearch", api.context);
  const panel = element(), list = element(), root = element();
  panel.querySelector = () => list;
  const gezeichnet = [];
  let warte = [], unwatch = 0;
  CalSearch.panel = () => panel;
  CalSearch.watch = () => {};
  CalSearch.unwatch = () => unwatch++;
  CalSearch.load = () => new Promise(ok => warte.push(ok));
  CalSearch.render = (w, heute) => gezeichnet.push(heute);
  const w = { document: { documentElement: root } };
  return { CalSearch, context: api.context, w, panel, list, root, gezeichnet, warte: () => warte, unwatch: () => unwatch };
}

test("Suchbegriff: neuer Begriff setzt Fenster und Treffer zurück und rollt zu heute, derselbe nicht", async () => {
  const u = umgebung();
  u.CalSearch.set(u.w, "a");
  const st = u.CalSearch.state(u.w);
  assert.equal(u.panel.hidden, false);
  assert.equal("mc-cal-searching" in u.root.attrs, true);
  u.warte()[0]();
  await tick();
  Object.assign(st, { sorted: [1], ext: {}, win: {} });
  u.CalSearch.set(u.w, "a");
  assert.notEqual(st.sorted, null);
  u.warte()[1]();
  await tick();
  u.CalSearch.set(u.w, "ab");
  assert.equal(st.sorted, null);
  assert.equal(st.win, null);
  assert.deepEqual(u.gezeichnet, [true, false]);
});

test("Suchbegriff: ein überholtes Laden zeichnet nicht", async () => {
  const u = umgebung();
  u.CalSearch.set(u.w, "a");
  u.CalSearch.set(u.w, "ab");
  u.warte()[0]();
  await tick();
  assert.deepEqual(u.gezeichnet, []);
  u.warte()[1]();
  await tick();
  assert.deepEqual(u.gezeichnet, [true]);
});

test("Suchbegriff: nur Leerzeichen schließt den Bereich und verwirft Treffer, Wahl und laufendes Laden", () => {
  const u = umgebung();
  u.CalSearch.set(u.w, "a");
  const st = u.CalSearch.state(u.w);
  Object.assign(st, { items: [1], selected: "h", gen: 4 });
  u.CalSearch.set(u.w, "   ");
  assert.equal(u.panel.hidden, true);
  assert.equal(u.list.kinder.length, 0);
  assert.equal("mc-cal-searching" in u.root.attrs, false);
  assert.equal(u.unwatch(), 1);
  assert.deepEqual([st.items, st.selected, st.gen], [null, null, 5]);
});

function ansicht(von, bis) {
  const lauf = [];
  const zeit = t => ({ t, compare: o => Math.sign(t - o.t) });
  const view = { startDate: zeit(von), endDate: zeit(bis), ready: Promise.resolve(),
    goToDay: s => lauf.push(["gehe", s.t]), setSelectedItems: i => lauf.push(["waehle", i.length]) };
  return { lauf, zeit, view };
}

test("Treffer wählen: nur außerhalb der Ansicht wird gesprungen (Ende zählt als außerhalb), alte Wahl abgehakt", async () => {
  const u = umgebung();
  for (const [start, sprung] of [[10, false], [19, false], [20, true], [9, true]]) {
    const a = ansicht(10, 20), alt = element();
    const w = { document: { querySelectorAll: () => [alt] }, currentView: () => a.view,
      calendarController: { onSelectionChanged: e => a.lauf.push(["meldung", e.detail.length]) } };
    const row = element();
    row.__mcItem = { hashId: "h" + start, startDate: a.zeit(start) };
    await u.CalSearch.select(w, row);
    assert.deepEqual(a.lauf.map(x => x[0]), [...(sprung ? ["gehe"] : []), "waehle", "meldung"], `Beginn ${start}`);
    assert.equal(row.attrs["aria-selected"], "true");
    assert.equal(alt.attrs["aria-selected"], "false");
    assert.equal(u.CalSearch.state(w).selected, "h" + start);
  }
});

test("Nachladen beim Rollen: nur am Rand; oben bleibt die Stelle beim Lesen stehen", () => {
  const u = umgebung();
  const sorted = Array.from({ length: 1000 }, (_, i) => ({ key: 20260101 + i }));
  const list = { scrollHeight: 1000 };
  u.panel.querySelector = () => list;
  Object.assign(u.panel, { clientHeight: 500, scrollHeight: 2000 });
  const st = u.CalSearch.state(u.w);
  Object.assign(st, { sorted, sortedDay: sorted[500].key, win: { from: 400, to: 600 } });
  let n = 0;
  u.CalSearch.render = () => { n++; list.scrollHeight = 1600; };
  u.panel.scrollTop = 700;
  u.CalSearch.grow(u.w);
  assert.equal(n, 0);
  u.panel.scrollTop = 100;
  u.CalSearch.grow(u.w);
  assert.equal(n, 1);
  assert.equal(u.panel.scrollTop, 700);
  assert.ok(st.ext.before > 100, JSON.stringify(st.ext));
  assert.equal(st.ext.after, 100);
  assert.equal(st.growing, false);
});

test("Treffer wählen: die Markierung wandert, der Termin wird in der Ansicht angesprungen ausgewählt", async () => {
  const u = umgebung();
  const a = ansicht(10, 20), alt = element(), row = element();
  alt.attrs.selected = "";
  const args = [];
  a.view.setSelectedItems = (...x) => args.push(x);
  row.__mcItem = { hashId: "h", startDate: a.zeit(12) };
  await u.CalSearch.select({ document: { querySelectorAll: () => [alt] }, currentView: () => a.view }, row);
  assert.equal("selected" in alt.attrs, false);
  assert.equal("selected" in row.attrs, true);
  assert.deepEqual(args.map(([items, tell]) => [items.length, tell]), [[1, true]]);
});

test("Suchbegriff: ein neuer Begriff verwirft auch die Erweiterung beim Rollen", () => {
  const u = umgebung();
  u.CalSearch.set(u.w, "a");
  const st = u.CalSearch.state(u.w);
  st.ext = { before: 1, after: 1 };
  u.CalSearch.set(u.w, "ab");
  assert.equal(st.ext, null);
});

test("Nachladen beim Rollen: unten ohne Sprung, bei verborgenem Bereich gar nicht", () => {
  const u = umgebung();
  const sorted = Array.from({ length: 1000 }, (_, i) => ({ key: 20260101 + i }));
  const list = { scrollHeight: 1000 };
  u.panel.querySelector = () => list;
  Object.assign(u.panel, { clientHeight: 500, scrollHeight: 2000, scrollTop: 1500 });
  const st = u.CalSearch.state(u.w);
  Object.assign(st, { sorted, sortedDay: sorted[500].key, win: { from: 400, to: 600 } });
  let n = 0;
  u.CalSearch.render = () => { n++; list.scrollHeight = 1600; };
  u.panel.hidden = true;
  u.CalSearch.grow(u.w);
  assert.equal(n, 0);
  u.panel.hidden = false;
  u.CalSearch.grow(u.w);
  assert.equal(n, 1);
  assert.equal(u.panel.scrollTop, 1500);
});
