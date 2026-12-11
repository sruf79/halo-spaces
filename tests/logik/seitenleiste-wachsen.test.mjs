// Seitenleiste wächst nach dem ersten Bild mit Breite (Add-ons 63 → 191 px, Board PnQWA): sideGrowWatch beobachtet die
// Leiste mit einem MutationObserver im Rest des 5-s-Fensters, richtet bei geänderter Breite sofort aus und meldet sich
// sicher wieder ab (Ablauf, Tab nicht mehr vorne, Leiste aus dem Dokument, stop())
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// Attrappen: MutationObserver, den der Test von Hand auslöst; Zeitgeber, die der Test von Hand ablaufen lässt
function umgebung({ breite = 63 } = {}) {
  const beobachter = [];
  class MO {
    constructor(cb) {
      this.cb = cb;
      this.ziele = [];
      beobachter.push(this);
    }
    observe(el, opt) {
      this.ziele.push([el, opt]);
    }
    disconnect() {
      this.ziele = [];
    }
  }
  const uhren = new Map();
  let n = 0;
  const el = { isConnected: true, breite };
  const u = {
    el, beobachter, uhren,
    aenderung: () => beobachter.filter(o => o.ziele.length).forEach(o => o.cb([{ type: "childList" }], o)),
    ablaufen: () => [...uhren.values()].forEach(f => f()),
    aktiv: () => beobachter.filter(o => o.ziele.length).length,
    lebt: true, aenderungen: [], stops: 0,
  };
  u.opt = {
    MO,
    later: (fn, ms) => {
      const id = ++n;
      uhren.set(id, () => {
        uhren.delete(id);
        fn();
      });
      u.letzteMs = ms;
      return id;
    },
    cancel: id => uhren.delete(id),
    ms: 4900,
    width: e => e.breite,
    alive: () => u.lebt,
    onChange: b => u.aenderungen.push(b),
    onStop: () => u.stops++,
  };
  return u;
}

test("Seitenleiste wächst: Wachstum nach dem ersten Bild mit Breite richtet in derselben Meldung aus (63 → 191 px)", () => {
  const { sideGrowWatch } = lade();
  const u = umgebung();
  sideGrowWatch(u.el, u.opt);
  assert.equal(u.aktiv(), 1);
  const [ziel, opt] = u.beobachter[0].ziele[0];
  assert.equal(ziel, u.el);
  // Beschriftungen (Fluent) kommen als Text/Kinder/Attribute irgendwo in der Leiste
  assert.deepEqual({ ...opt }, { subtree: true, childList: true, characterData: true, attributes: true });
  u.aenderung(); // Änderung ohne neue Breite: nichts ausrichten
  assert.deepEqual(u.aenderungen, []);
  u.el.breite = 191;
  u.aenderung();
  assert.deepEqual(u.aenderungen, [191]);
  u.aenderung(); // gleiche Breite: kein zweites Ausrichten (keine Schleife über eigene Schreibvorgänge)
  assert.deepEqual(u.aenderungen, [191]);
});

test("Seitenleiste wächst: meldet sich nach dem Rest des 5-s-Fensters ab, danach keine Wirkung mehr", () => {
  const { sideGrowWatch } = lade();
  const u = umgebung();
  sideGrowWatch(u.el, u.opt);
  assert.equal(u.letzteMs, 4900);
  assert.equal(u.uhren.size, 1);
  u.ablaufen();
  assert.equal(u.aktiv(), 0);
  assert.equal(u.uhren.size, 0);
  assert.equal(u.stops, 1);
  u.el.breite = 191;
  u.beobachter[0].cb([], u.beobachter[0]); // verspätete Meldung nach dem Abmelden
  assert.deepEqual(u.aenderungen, []);
});

test("Seitenleiste wächst: Fenster schon abgelaufen (negativer Rest) → Zeitgeber mit 0 ms, nie negativ", () => {
  const { sideGrowWatch } = lade();
  const u = umgebung();
  sideGrowWatch(u.el, { ...u.opt, ms: -20 });
  assert.equal(u.letzteMs, 0);
});

test("Seitenleiste wächst: Tab nicht mehr vorne oder Leiste aus dem Dokument → sofort abgemeldet, Zeitgeber weg", () => {
  const { sideGrowWatch } = lade();
  for (const fall of ["tab", "dom"]) {
    const u = umgebung();
    sideGrowWatch(u.el, u.opt);
    if (fall == "tab") {
      u.lebt = false;
    } else {
      u.el.isConnected = false;
    }
    u.el.breite = 191;
    u.aenderung();
    assert.deepEqual(u.aenderungen, [], fall);
    assert.equal(u.aktiv(), 0, fall);
    assert.equal(u.uhren.size, 0, fall);
    assert.equal(u.stops, 1, fall);
  }
});

test("Seitenleiste wächst: stop() (Schließen, Tabwechsel, Deaktivieren) meldet ab, mehrfach aufgerufen nur einmal", () => {
  const { sideGrowWatch } = lade();
  const u = umgebung();
  const stop = sideGrowWatch(u.el, u.opt);
  stop();
  stop();
  u.ablaufen();
  assert.equal(u.aktiv(), 0);
  assert.equal(u.uhren.size, 0);
  assert.equal(u.stops, 1);
});
