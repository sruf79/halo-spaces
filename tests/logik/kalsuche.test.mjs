// Kalender-Suche wie Apple Kalender: Treffer und Gruppierung nach Tagen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { calDayKey, calSearchMatch, calSearchGroups, calSearchStep, calSearchKeyApplies, calSearchSort, calSearchTodayIndex, calSearchWindow, calSearchGrow, calSearchEdge } = lade();
// (Felder aus dem Lader stammen aus einem anderen Kontext – als JSON vergleichen)
const n = x => JSON.parse(JSON.stringify(x));

test("Kalender-Suche: Tag als JJJJMMTT, Monat wie in Thunderbird ab 0", () => {
  assert.equal(calDayKey(2026, 10, 9), 20261109);
  assert.equal(calDayKey(2027, 0, 5), 20270105);
});

test("Kalender-Suche: Teiltext ohne Groß-/Kleinschreibung in irgendeinem Feld, leerer Text findet nichts", () => {
  assert.equal(calSearchMatch("geburtsta", ["Tina hat Geburtstag", null, ""]), true);
  assert.equal(calSearchMatch("WIEN", [null, "Treffen", "Café in Wien"]), true);
  assert.equal(calSearchMatch("zahnarzt", ["Arzt", "", null]), false);
  assert.equal(calSearchMatch("  ", ["irgendwas"]), false);
  assert.equal(calSearchMatch("", ["irgendwas"]), false);
});

test("Kalender-Suche: nach Tagen gruppiert, ganztägig zuerst, Today immer dabei (auch leer), Tomorrow erkannt", () => {
  const today = 20261109, tomorrow = 20261110;
  const groups = n(calSearchGroups([
    { key: 20261128, allDay: false, time: 5, id: "c" },
    { key: tomorrow, allDay: false, time: 9, id: "b2" },
    { key: tomorrow, allDay: true, time: 0, id: "b1" },
    { key: 20261128, allDay: false, time: 2, id: "c0" },
    { key: 20260101, allDay: true, time: 0, id: "alt" },
  ], today, tomorrow));
  assert.deepEqual(groups.map(g => [g.key, g.kind, g.items.map(e => e.id)]), [
    [20260101, "date", ["alt"]],
    [today, "today", []],
    [tomorrow, "tomorrow", ["b1", "b2"]],
    [20261128, "date", ["c0", "c"]],
  ]);
  // nur Vergangenes: Today steht am Ende
  assert.deepEqual(n(calSearchGroups([{ key: 20250101, allDay: true, time: 0 }], today, tomorrow)).map(g => g.kind), ["date", "today"]);
  // Treffer heute: keine zweite Today-Gruppe
  assert.deepEqual(n(calSearchGroups([{ key: today, allDay: false, time: 1 }], today, tomorrow)).map(g => [g.kind, g.items.length]), [["today", 1]]);
});

test("Kalender-Suche: Tastatur wählt Zeilen mit Pfeilen, Pos1 und Ende, bleibt an den Rändern", () => {
  assert.equal(calSearchStep(3, -1, "ArrowDown"), 0);
  assert.equal(calSearchStep(3, -1, "ArrowUp"), 2);
  assert.equal(calSearchStep(3, 0, "ArrowDown"), 1);
  assert.equal(calSearchStep(3, 2, "ArrowDown"), 2);
  assert.equal(calSearchStep(3, 0, "ArrowUp"), 0);
  assert.equal(calSearchStep(3, 1, "End"), 2);
  assert.equal(calSearchStep(3, 1, "Home"), 0);
  assert.equal(calSearchStep(0, -1, "ArrowDown"), -1);
  assert.equal(calSearchStep(3, 1, "x"), 1);
});

test("Kalender-Suche: Pfeil nach unten im Suchfeld greift nur im Kalender-Tab, nicht in Mail und anderen Bereichen", () => {
  assert.equal(calSearchKeyApplies("calendar", "ArrowDown", false, true), true);
  assert.equal(calSearchKeyApplies("mail3PaneTab", "ArrowDown", false, true), false);
  assert.equal(calSearchKeyApplies("addressBookTab", "ArrowDown", false, true), false);
  assert.equal(calSearchKeyApplies("tasks", "ArrowDown", false, true), false);
  assert.equal(calSearchKeyApplies("calendar", "ArrowDown", true, true), false);
  assert.equal(calSearchKeyApplies("calendar", "ArrowDown", false, false), false);
  assert.equal(calSearchKeyApplies("calendar", "ArrowUp", false, true), false);
});

// höchstens 400 Treffer um heute zeichnen, beim Rollen an beiden Enden nachladen (U7Lc0, U7Hqk)
const mk = (cnt, first) => Array.from({ length: cnt }, (_, k) => ({ key: first + k, allDay: false, time: 0 }));
test("Kalendersuche: 1000 Treffer um heute → 400, ein Viertel davor", () => {
  assert.deepEqual(n(calSearchWindow(mk(1000, 0), 600, 400, null)), { from: 500, to: 900 });
});
test("Kalendersuche: nur künftige / nur vergangene Treffer füllen von der anderen Seite auf", () => {
  assert.deepEqual(n(calSearchWindow(mk(1000, 10), 5, 400, null)), { from: 0, to: 400 });
  assert.deepEqual(n(calSearchWindow(mk(1000, 0), 5000, 400, null)), { from: 600, to: 1000 });
});
test("Kalendersuche: bis 400 Treffer alles", () => {
  assert.deepEqual(n(calSearchWindow(mk(400, 0), 200, 400, null)), { from: 0, to: 400 });
});
test("Kalendersuche: Nachladen oben und unten bis zu den Enden, jeder Treffer erreichbar", () => {
  let win = { from: 500, to: 900 };
  win = calSearchGrow(win, 1000, -1, 200); assert.deepEqual(n(win), { from: 300, to: 900 });
  win = calSearchGrow(win, 1000, 1, 200); assert.deepEqual(n(win), { from: 300, to: 1000 });
  win = calSearchGrow(calSearchGrow(win, 1000, -1, 200), 1000, -1, 200); assert.deepEqual(n(win), { from: 0, to: 1000 });
  assert.deepEqual(n(calSearchWindow(mk(1000, 0), 600, 400, { before: 600, after: 400 })), { from: 0, to: 1000 });
});
test("Kalendersuche: Rand erkennen", () => {
  assert.equal(calSearchEdge(0, 500, 5000, { from: 100, to: 500 }, 1000, 300), -1);
  assert.equal(calSearchEdge(4400, 500, 5000, { from: 100, to: 500 }, 1000, 300), 1);
  assert.equal(calSearchEdge(2000, 500, 5000, { from: 100, to: 500 }, 1000, 300), 0);
  assert.equal(calSearchEdge(0, 500, 5000, { from: 0, to: 1000 }, 1000, 300), 0);
});
test("Kalendersuche: Sortierung wie die Tagesgruppen, Index von heute", () => {
  const s = n(calSearchSort([{ key: 2, allDay: false, time: 5 }, { key: 1, allDay: false, time: 0 }, { key: 2, allDay: true, time: 9 }]));
  assert.deepEqual(s.map(e => [e.key, e.allDay]), [[1, false], [2, true], [2, false]]);
  assert.equal(calSearchTodayIndex(s, 2), 1);
  assert.equal(calSearchTodayIndex(s, 3), 3);
});

// Urb0c F4: Bei „Bewegung reduzieren“ blenden die Knöpfe auch beim Öffnen (mc-search-wide) ohne Übergang aus
test("Urb0c: Bewegung reduzieren schaltet den Übergang auch bei mc-search-wide ab", async () => {
  const { readFileSync } = await import("node:fs");
  for (const datei of ["spaces.css", "userChrome.css"]) {
    const css = readFileSync(new URL(`../../chrome/${datei}`, import.meta.url), "utf8");
    const i = css.indexOf('@media (prefers-reduced-motion: reduce) {\n  :root[mc-tab="calendar"] #viewToggle');
    assert.ok(i > 0, `${datei}: Block für Bewegung reduzieren`);
    const block = css.slice(i, css.indexOf("\n}\n", i));
    assert.match(block, /:root\[mc-search-wide\]\[mc-tab="calendar"\] #viewToggle/);
    assert.match(block, /:root\[mc-search-wide\]\[mc-tab="chat"\] #chat-view-toolbox/);
    assert.match(block, /transition: none !important/);
  }
});

// U1324: Kalender ausblenden löscht nur das Merkmal „calendar-main-in-composite“ bzw. entfernt ihn aus der Ansicht
for (const [name, args] of [["onPropertyDeleting", [{}, "calendar-main-in-composite"]], ["onCalendarRemoved", [{}]]]) {
  test(`Kalender-Suche: Beobachter lädt nach ${name} die Trefferliste neu`, async () => {
    const { CalSearch, context } = lade();
    let beobachter = null;
    const composite = { addObserver: o => { beobachter = o; }, removeObserver() {} };
    context.ChromeUtils.importESModule = () => ({ cal: { view: { getCompositeCalendar: () => composite } } });
    const zeitgeber = [];
    const w = { setTimeout: fn => zeitgeber.push(fn), clearTimeout() {} };
    const geladen = [], gezeichnet = [];
    CalSearch.load = () => { geladen.push(CalSearch.state(w).items); return Promise.resolve(); };
    CalSearch.render = fenster => gezeichnet.push(fenster === w);
    const st = CalSearch.state(w);
    st.term = "test";
    st.items = ["alt"];
    CalSearch.watch(w);
    beobachter[name](...args);
    assert.equal(zeitgeber.length, 1);
    zeitgeber[0]();
    await Promise.resolve();
    assert.deepEqual(geladen, [null]);
    assert.deepEqual(gezeichnet, [true]);
  });
}
