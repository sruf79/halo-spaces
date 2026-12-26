// Symbolleiste beim Öffnen des Fensters (ToolbarStart): unsichtbar, bis die Stelle feststeht, bzw. sofort an der
// gemerkten; nie dauerhaft unsichtbar, auch nicht ohne Messung oder bei Fehlern darin
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const PREF = "extensions.mailcards.toolbarPlace";
const platz = (offset, more = {}) => ({ vars: { "--mc-toolbar-offset": `${offset}px`, "--mc-write-gap": "12px", "--mc-row-tail": "0px" },
  fit: "88px", away: ["mark-as"], lupe: true, noLead: false, ...more });
const KEY = { width: 1280, side: true, today: 0 };

// Fenster mit eigener Uhr; die Leiste ist hier nur ein Wert (jetzt), kein DOM
function fenster({ gemerkt = null, mode = "mail3PaneTab", key = KEY, alter = 200 } = {}) {
  const x = lade({ prefs: gemerkt ? { [PREF]: JSON.stringify(gemerkt) } : {} });
  const T = x.ToolbarStart, attrs = new Map();
  let uhr = alter, nr = 0;
  const timer = new Map(), bilder = new Map();
  const top = {
    jetzt: platz(0), key, mode, verlauf: [],
    performance: { now: () => uhr },
    setTimeout: (fn, ms) => (timer.set(++nr, { fn, at: uhr + ms }), nr), clearTimeout: id => timer.delete(id),
    requestAnimationFrame: fn => (bilder.set(++nr, fn), nr), cancelAnimationFrame: id => bilder.delete(id),
    document: { documentElement: { setAttribute: (n, v) => attrs.set(n, v), removeAttribute: n => attrs.delete(n) } },
  };
  Object.assign(T, {
    mode: t => t.mode, ready: t => t.bereit ?? true, key: t => t.key, read: t => structuredClone(t.jetzt), present: () => true,
    apply: (t, p) => { t.jetzt = { vars: p.vars, fit: p.fit, away: p.away, lupe: p.lupe, noLead: p.noLead }; },
    places: t => ({ "write-message": parseFloat(t.jetzt.vars["--mc-toolbar-offset"]) + 163 }),
    remember: t => { t.gemerkt = (t.gemerkt || 0) + 1; },
  });
  const warten = () => attrs.get("mc-bar-wait");
  const vor = ms => {
    for (const ende = uhr + ms; uhr < ende;) {
      uhr += 10;
      for (const [id, t] of [...timer]) if (t.at <= uhr) { timer.delete(id); t.fn(); }
      const jetzt = [...bilder.values()]; bilder.clear(); jetzt.forEach(fn => fn());
      top.verlauf.push([uhr, warten(), top.jetzt.vars["--mc-toolbar-offset"]]);
    }
  };
  // Messung der Mailansicht: setzt die Leiste auf soll
  const messung = { soll: 1167, zahl: 0, fehler: null };
  const measure = () => {
    if (messung.fehler) throw messung.fehler;
    messung.zahl++;
    top.jetzt = platz(messung.soll);
    return true;
  };
  const update = (moving = false) => T.run(top, measure, update, moving);
  return { T, top, vor, warten, messung, update, prefs: x.prefs };
}

test("Start mit ausgeblendeter Seitenleiste: beim Laden aufgeklappte Ordnerliste geht im selben Bild wieder zu, nach dem Laden nicht mehr", () => {
  const T = lade({}).ToolbarStart;
  const lauf = (rs, versteckt) => {
    const splitter = { isCollapsed: false }, doc = { readyState: rs, URL: "about:3pane" };
    T.keepSideClosed({ gSpacesToolbar: { isHidden: versteckt },
      document: { getElementById: () => ({ currentAbout3Pane: { document: doc, paneLayout: { folderPaneSplitter: splitter } } }) } });
    return splitter.isCollapsed;
  };
  assert.equal(lauf("interactive", true), true);
  assert.equal(lauf("complete", true), false, "fertig geladen: Klicks des Nutzers gelten");
  assert.equal(lauf("interactive", false), false, "Seitenleiste eingeblendet: nichts zu tun");
});

const gemerkt = offset => ({ key: KEY, ...platz(offset), x: { "write-message": offset + 163 } });

test("Start ohne gemerkte Stelle: erst nach ruhiger Messung einblenden, falsche erste Werte bleiben unsichtbar", () => {
  const f = fenster();
  f.T.begin(f.top);
  assert.equal(f.warten(), "");
  f.vor(300); f.update(); f.vor(30); f.messung.soll = 643; f.update();
  f.vor(100);
  assert.equal(f.warten(), "", "noch nicht ruhig");
  f.vor(100);
  assert.equal(f.warten(), "in", "blendet ein");
  assert.equal(f.top.jetzt.vars["--mc-toolbar-offset"], "643px");
  assert.ok(f.top.verlauf.filter(v => v[1] !== "").every(v => v[2] == "643px"), "nie an falscher Stelle sichtbar");
  f.vor(500);
  assert.equal(f.warten(), undefined);
  assert.equal(f.top.__mcBarStart, null);
});

test("Start mit gemerkter Stelle: sofort sichtbar, falsche Zwischenmessungen verschieben nichts, kein Einblenden", () => {
  const f = fenster({ gemerkt: gemerkt(643) });
  f.T.begin(f.top); f.vor(20);
  assert.equal(f.warten(), undefined, "sofort gezeigt");
  f.update(); // 1167
  assert.equal(f.top.jetzt.vars["--mc-toolbar-offset"], "643px");
  f.vor(30); f.messung.soll = 643; f.update(); f.vor(400);
  assert.ok(f.top.verlauf.every(v => v[1] === undefined && v[2] == "643px"));
  assert.equal(f.top.__mcBarStart, null, "Warten vorbei");
  f.update();
  assert.ok(f.top.gemerkt, "danach wird wieder gemerkt");
});

test("Gemerkte Stelle stimmt nicht mehr: Wechsel nur zusammen mit neuem Einblenden", () => {
  const f = fenster({ gemerkt: gemerkt(500) });
  f.T.begin(f.top); f.vor(20);
  f.messung.soll = 643; f.update(); f.vor(400);
  const wechsel = f.top.verlauf.findIndex(v => v[2] == "643px");
  assert.ok(wechsel > 0);
  assert.equal(f.top.verlauf[wechsel - 1][2], "500px");
  assert.equal(f.top.verlauf[wechsel][1], "in");
});

test("Gemerkte Stelle gilt nur bei gleicher Breite, Seitenleiste und Today-Pane und nur, wenn die Knöpfe genau dort stehen", () => {
  for (const key of [{ ...KEY, width: 1500 }, { ...KEY, side: false }, { ...KEY, today: 280 }]) {
    const f = fenster({ gemerkt: gemerkt(643), key });
    f.T.begin(f.top); f.vor(100);
    assert.equal(f.warten(), "", JSON.stringify(key));
  }
  const f = fenster({ gemerkt: { ...gemerkt(643), x: { "write-message": 700 } } });
  f.T.begin(f.top); f.vor(100);
  assert.equal(f.warten(), "", "andere Lage");
  // Fenster ändert sich, während die gemerkte Stelle gezeigt wird
  const h = fenster({ gemerkt: gemerkt(643) });
  h.T.begin(h.top); h.vor(20);
  h.top.key = { ...KEY, width: 1500 }; h.vor(20);
  assert.equal(h.warten(), "", "wieder unsichtbar bis zur Messung");
  h.messung.soll = 800; h.update(); h.vor(700);
  assert.equal(h.warten(), undefined);
  assert.equal(h.top.jetzt.vars["--mc-toolbar-offset"], "800px");
});

test("Today-Pane-Knopf ein- oder abgeschaltet: gemerkte Stelle gilt nur im selben Zustand, alte ohne Angabe galten mit Knopf (GitHub #92)", () => {
  const x = lade();
  const T = x.ToolbarStart;
  const top = aus => ({
    innerWidth: 1280, gSpacesToolbar: { isHidden: false },
    document: { getElementById: () => null, documentElement: { hasAttribute: n => aus && n == "mc-no-today-btn" } },
  });
  assert.equal(T.key(top(false)).btn, true);
  assert.equal(T.key(top(true)).btn, false);
  assert.equal(T.sameKey(T.key(top(false)), T.key(top(false))), true);
  assert.equal(T.sameKey(T.key(top(true)), T.key(top(false))), false, "anderer Zustand verwirft die gemerkte Stelle");
  assert.equal(T.sameKey(T.key(top(false)), KEY), true, "gemerkt ohne btn = mit Knopf");
  assert.equal(T.sameKey(T.key(top(true)), KEY), false);
  // und im Ablauf: gemerkt mit Knopf, jetzt ohne → unsichtbar bis zur Messung
  const f = fenster({ gemerkt: gemerkt(643), key: { ...KEY, btn: false } });
  f.T.begin(f.top); f.vor(100);
  assert.equal(f.warten(), "", "wartet auf die Messung");
});

test("Mailansicht lädt noch: eine lange ruhige Messung zählt erst ab dem fertigen Laden, dann an der neuen Stelle", () => {
  // (langsamer Rechner: vor dem Laden reicht die Mailliste bis zum Rand, erst danach haben die Spalten ihre Breiten)
  const f = fenster();
  f.top.bereit = false;
  f.T.begin(f.top);
  f.vor(100); f.update(); f.vor(400);
  assert.equal(f.warten(), "", "lädt noch: unsichtbar trotz ruhiger Messung");
  f.top.bereit = true; f.messung.soll = 643; f.update(); f.vor(100);
  assert.equal(f.warten(), "", "nach dem Laden erst wieder ruhig werden");
  f.vor(100);
  assert.equal(f.warten(), "in", "blendet ein");
  assert.ok(f.top.verlauf.filter(v => v[1] !== "").every(v => v[2] == "643px"), "nie an der Stelle vor dem Laden sichtbar");
});

test("Rückfall: ohne Messung spätestens nach 4 s sichtbar, bei einem Fehler in der Messung sofort", () => {
  const f = fenster();
  f.T.begin(f.top); f.vor(3900);
  assert.equal(f.warten(), "");
  f.vor(200);
  assert.equal(f.warten(), "in");
  const k = fenster();
  k.T.begin(k.top); k.vor(100);
  k.messung.fehler = new Error("kaputt");
  assert.throws(() => k.update(), /kaputt/);
  assert.equal(k.warten(), "in");
  k.vor(500);
  assert.equal(k.warten(), undefined);
  // Fehler im Bildtakt selbst
  const b = fenster({ gemerkt: gemerkt(643) });
  b.T.present = () => { throw new Error("kaputt"); };
  b.T.begin(b.top); b.vor(20);
  assert.equal(b.warten(), "in");
  // Messwerte, die nie zur Ruhe kommen
  const u = fenster();
  u.T.begin(u.top);
  for (let i = 0; i < 90; i++) { u.messung.soll = 500 + (i % 2) * 50; u.update(); u.vor(50); }
  assert.equal(u.warten(), undefined);
});

test("Anderer Bereich vorne, Klick während des Wartens und ältere Fenster: nichts bleibt unsichtbar", () => {
  const f = fenster({ mode: "calendar" });
  f.T.begin(f.top); f.vor(20);
  assert.equal(f.warten(), "in");
  const g = fenster({ gemerkt: gemerkt(643) });
  g.T.begin(g.top); g.vor(20); g.update(true);
  assert.equal(g.top.__mcBarStart, null, "Bewegung beendet das Festhalten");
  assert.equal(g.top.jetzt.vars["--mc-toolbar-offset"], "1167px");
  const alt = fenster({ alter: 60000 });
  alt.T.begin(alt.top);
  assert.equal(alt.warten(), undefined, "Einschalten im laufenden Thunderbird: Leiste bleibt sichtbar");
});

test("Gemerkter Wert: unlesbar oder unvollständig zählt als nicht gemerkt; Deaktivieren löscht ihn", () => {
  for (const text of ["", "{", "null", "[]", "{}", JSON.stringify({ ...gemerkt(1), x: {} })]) {
    const x = lade({ prefs: { [PREF]: text } });
    assert.equal(x.ToolbarStart.load(), null, text);
  }
  const x = lade({ prefs: { [PREF]: JSON.stringify(gemerkt(643)) } });
  assert.equal(x.ToolbarStart.load().vars["--mc-toolbar-offset"], "643px");
  x.ToolbarStart.forget();
  assert.equal(x.prefs.has(PREF), false);
});
