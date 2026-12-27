// Ziehen mit dem Finger erst nach kurzem Halten: Scrollen wird nie zum Ziehen; nach dem Anheben verhindert die
// Grundlage die Touch-Bewegung (sonst scrollt das System und bricht das Ziehen ab), nur an den ziehbaren Flächen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { touchHoldDecide, hookTouchHoldDrag, TOUCH_HOLD_MS, TOUCH_HOLD_SLOP, TOUCH_HOLD_LATE } = lade();

test("Finger halten: Haltezeit eine halbe Sekunde, Schwelle 10 px, Rückfall einige zehn ms später", () => {
  assert.equal(TOUCH_HOLD_MS, 500);
  assert.equal(TOUCH_HOLD_SLOP, 10);
  assert.ok(TOUCH_HOLD_LATE > 0 && TOUCH_HOLD_LATE < 100, String(TOUCH_HOLD_LATE));
});

test("Finger halten: still bis zur Haltezeit wartet, danach beginnt das Ziehen", () => {
  assert.equal(touchHoldDecide(0, 0, 0), "wait");
  assert.equal(touchHoldDecide(0, 0, 499), "wait");
  assert.equal(touchHoldDecide(0, 0, 500), "lift");
  assert.equal(touchHoldDecide(0, 0, 2000), "lift");
});

test("Finger halten: Zittern unter der Schwelle zählt nicht als Bewegung", () => {
  assert.equal(touchHoldDecide(6, -7, 520), "lift");
  assert.equal(touchHoldDecide(-10, 0, 100), "wait");
  assert.equal(touchHoldDecide(7, 7, 100), "wait");
});

test("Finger halten: weiter als die Schwelle ist Scrollen, auch nach langer Zeit (Weg schlägt Zeit)", () => {
  assert.equal(touchHoldDecide(0, 11, 50), "scroll");
  assert.equal(touchHoldDecide(-8, 8, 200), "scroll");
  assert.equal(touchHoldDecide(0, -40, 900), "scroll");
});

test("Finger halten: andere Werte für Zeit und Schwelle", () => {
  assert.equal(touchHoldDecide(0, 0, 300, 300), "lift");
  assert.equal(touchHoldDecide(0, 5, 0, 500, 4), "scroll");
});

// Attrappen: Ziel mit Hörern, Fenster mit Uhr und Zeitgeber, Ereignis
function ziel() {
  const hoerer = [];
  return {
    hoerer,
    addEventListener(type, fn, opt) {
      hoerer.push({ type, fn, opt });
    },
    removeEventListener(type, fn) {
      const i = hoerer.findIndex(x => x.type == type && x.fn == fn);
      if (i >= 0) {
        hoerer.splice(i, 1);
      }
    },
    fire(e) {
      for (const x of hoerer.filter(x => x.type == e.type)) {
        x.fn(e);
      }
      return e;
    },
  };
}

function aufbau({ lift = true, hook = hookTouchHoldDrag } = {}) {
  const win = ziel();
  const uhr = { t: 0 };
  const zeitgeber = [];
  const gesendet = [];
  win.performance = { now: () => uhr.t };
  win.setTimeout = (fn, ms) => zeitgeber.push({ fn, ms, aus: false }) - 1;
  win.clearTimeout = id => {
    if (zeitgeber[id]) {
      zeitgeber[id].aus = true;
    }
  };
  // (nur, was es in jeder Fassung gibt: kein windowUtils.sendMouseEvent, das fehlt seit Thunderbird 162)
  win.MouseEvent = class {
    constructor(type, init) {
      Object.assign(this, init, { type });
    }
  };
  const flaeche = ziel();
  const anderswo = ziel();
  const ruf = [];
  const h = {
    pick: e => (e.pointerType == "touch" ? (ruf.push("pick"), { gegenstand: 1 }) : null),
    lift: () => (ruf.push("lift"), lift),
    move: () => ruf.push("move"),
    drop: () => ruf.push("drop"),
    cancel: () => ruf.push("cancel"),
  };
  const aus = hook(win, h, [flaeche, null]);
  // Zeitgeber, die bis jetzt fällig wären, laufen lassen
  const laufen = () => {
    for (const z of zeitgeber) {
      if (!z.aus) {
        z.aus = true;
        z.fn();
      }
    }
  };
  return { win, uhr, zeitgeber, gesendet, flaeche, anderswo, ruf, aus, laufen };
}

const ev = (type, o = {}) => ({
  type, pointerType: "touch", isPrimary: true, pointerId: 3, clientX: 100, clientY: 100, cancelable: true, defaultPrevented: false,
  preventDefault() {
    if (this.cancelable) {
      this.defaultPrevented = true;
    }
  },
  stopPropagation() {
    this.gestoppt = true;
  },
  ...o,
});

test("Finger halten: kein Touch-Hörer und kein Kontextmenü-Hörer am Fenster, dort nur passive Zeiger-Hörer", () => {
  const { win } = aufbau();
  assert.deepEqual(win.hoerer.filter(x => /^touch|contextmenu/.test(x.type)), []);
  assert.deepEqual(win.hoerer.map(x => x.type).sort(), ["pointercancel", "pointerdown", "pointermove", "pointerup"]);
  assert.ok(win.hoerer.every(x => x.opt.passive === true && x.opt.capture === true));
});

test("Finger halten: an der ziehbaren Fläche hängt ein nicht passiver touchmove-Hörer, touchstart passiv", () => {
  const { flaeche } = aufbau();
  const art = t => flaeche.hoerer.filter(x => x.type == t).map(x => x.opt.passive);
  assert.deepEqual(art("touchmove"), [false]);
  assert.deepEqual(art("touchstart"), [true]);
  assert.deepEqual(art("contextmenu"), [false]);
});

test("Finger halten: vor dem Anheben bleibt die Touch-Bewegung frei, nach dem langen Drücken des Systems verhindert", () => {
  const { win, uhr, flaeche, ruf } = aufbau();
  win.fire(ev("pointerdown"));
  uhr.t = 200;
  assert.equal(flaeche.fire(ev("touchmove", { clientX: 103 })).defaultPrevented, false);
  uhr.t = 500;
  const menu = flaeche.fire(ev("contextmenu", { clientX: 103 }));
  assert.deepEqual(ruf, ["pick", "lift"]);
  assert.equal(menu.defaultPrevented, true);
  assert.equal(flaeche.fire(ev("touchmove", { clientX: 104 })).defaultPrevented, true);
});

test("Finger halten: Rückfall – der eigene Zeitgeber hebt erst nach Haltezeit plus Verspätung an", () => {
  const { win, uhr, zeitgeber, flaeche, ruf, laufen } = aufbau();
  win.fire(ev("pointerdown"));
  assert.deepEqual(zeitgeber.map(z => z.ms), [TOUCH_HOLD_MS + TOUCH_HOLD_LATE]);
  // (bei 520 ms noch nicht: zuerst kommt das lange Drücken des Systems zum Zug)
  uhr.t = TOUCH_HOLD_MS + 20;
  win.fire(ev("pointermove", { clientX: 102 }));
  assert.deepEqual(ruf, ["pick"]);
  assert.equal(flaeche.fire(ev("touchmove")).defaultPrevented, false);
  uhr.t = TOUCH_HOLD_MS + TOUCH_HOLD_LATE;
  laufen();
  assert.deepEqual(ruf, ["pick", "lift"]);
  assert.equal(flaeche.fire(ev("touchmove")).defaultPrevented, true);
});

test("Finger halten: Wischen vor dem Anheben bleibt Scrollen, das lange Drücken danach hebt nicht mehr an", () => {
  const { win, uhr, flaeche, ruf, laufen } = aufbau();
  win.fire(ev("pointerdown"));
  uhr.t = 80;
  win.fire(ev("pointermove", { clientY: 130 }));
  uhr.t = 600;
  laufen();
  const menu = flaeche.fire(ev("contextmenu", { clientY: 130 }));
  assert.equal(menu.defaultPrevented, false);
  assert.equal(flaeche.fire(ev("touchmove", { clientY: 160 })).defaultPrevented, false);
  assert.deepEqual(ruf, ["pick"]);
});

test("Finger halten: Maus und Stift laufen nicht durch", () => {
  const { win, flaeche, ruf, laufen } = aufbau();
  win.fire(ev("pointerdown", { pointerType: "mouse" }));
  win.fire(ev("pointerdown", { pointerType: "pen" }));
  laufen();
  assert.deepEqual(ruf, []);
  assert.equal(flaeche.fire(ev("touchmove")).defaultPrevented, false);
});

test("Finger halten: angehoben, gezogen und abgelegt; danach ist die Touch-Bewegung wieder frei", () => {
  const { win, uhr, flaeche, ruf } = aufbau();
  win.fire(ev("pointerdown"));
  uhr.t = 500;
  flaeche.fire(ev("contextmenu"));
  uhr.t = 520;
  const zittern = win.fire(ev("pointermove", { clientX: 104 }));
  uhr.t = 600;
  const zug = win.fire(ev("pointermove", { clientX: 160 }));
  assert.equal(zittern.gestoppt, true);
  assert.equal(zug.gestoppt, true);
  win.fire(ev("pointerup", { clientX: 160 }));
  assert.deepEqual(ruf, ["pick", "lift", "move", "drop"]);
  assert.equal(flaeche.fire(ev("touchmove")).defaultPrevented, false);
});

test("Finger halten: abgebrochene Geste (pointercancel) legt nicht ab", () => {
  const { win, uhr, flaeche, ruf } = aufbau();
  win.fire(ev("pointerdown"));
  uhr.t = 500;
  flaeche.fire(ev("contextmenu"));
  win.fire(ev("pointermove", { clientX: 160 }));
  win.fire(ev("pointercancel", { clientX: 160 }));
  assert.deepEqual(ruf, ["pick", "lift", "move", "cancel"]);
});

test("Finger halten: gehalten und ohne Weg losgelassen holt das Kontextmenü als Rechtsklick am gedrückten Element nach", () => {
  const { win, uhr, flaeche, ruf, gesendet } = aufbau();
  const zeile = { isConnected: true, dispatchEvent: e => gesendet.push(e) };
  win.fire(ev("pointerdown"));
  uhr.t = 500;
  flaeche.fire(ev("contextmenu", { clientX: 101, clientY: 99, screenX: 501, screenY: 399, target: zeile }));
  win.fire(ev("pointerup"));
  assert.deepEqual(ruf, ["pick", "lift", "cancel"]);
  assert.equal(gesendet.length, 1);
  const e = gesendet[0];
  assert.deepEqual([e.type, e.button, e.clientX, e.clientY, e.screenX, e.screenY, e.bubbles, e.cancelable, e.view],
    ["contextmenu", 2, 101, 99, 501, 399, true, true, win]);
});

test("Finger halten: ist das gedrückte Element inzwischen weg, kommt kein Menü nach", () => {
  const { win, uhr, flaeche, gesendet } = aufbau();
  const zeile = { isConnected: true, dispatchEvent: e => gesendet.push(e) };
  win.fire(ev("pointerdown"));
  uhr.t = 500;
  flaeche.fire(ev("contextmenu", { target: zeile }));
  zeile.isConnected = false;
  win.fire(ev("pointerup"));
  assert.equal(gesendet.length, 0);
});

test("Finger halten: lehnt der Verbraucher das Anheben ab, wird nichts verhindert", () => {
  const { win, uhr, flaeche, ruf } = aufbau({ lift: false });
  win.fire(ev("pointerdown"));
  uhr.t = 500;
  assert.equal(flaeche.fire(ev("contextmenu")).defaultPrevented, false);
  assert.equal(flaeche.fire(ev("touchmove")).defaultPrevented, false);
  assert.deepEqual(ruf, ["pick", "lift"]);
});

test("Finger halten: Aushängen nimmt alle Hörer an Fenster und Fläche weg", () => {
  const { win, flaeche, aus } = aufbau();
  aus();
  assert.deepEqual(win.hoerer, []);
  assert.deepEqual(flaeche.hoerer, []);
});

// Protokoll für die Messung am Gerät: mit eigenem Lader, Schalter an, log() abgefangen
function mitProtokoll() {
  const geladen = lade({ prefs: { "extensions.mailcards.touchLog": true } });
  const zeilen = [];
  geladen.context.log = (...teile) => zeilen.push(teile.map(String));
  return { ...aufbau({ hook: geladen.hookTouchHoldDrag }), zeilen };
}

test("Finger halten: Protokoll nennt touchstart, touchmove, contextmenu, pointermove, pointercancel und pointerup", () => {
  const { win, uhr, flaeche, zeilen } = mitProtokoll();
  win.fire(ev("pointerdown"));
  flaeche.fire(ev("touchstart", { changedTouches: [{ clientX: 100, clientY: 100 }] }));
  uhr.t = 100;
  win.fire(ev("pointermove", { clientX: 102 }));
  uhr.t = 500;
  flaeche.fire(ev("contextmenu"));
  uhr.t = 540;
  flaeche.fire(ev("touchmove", { changedTouches: [{ clientX: 140, clientY: 100 }] }));
  win.fire(ev("pointermove", { clientX: 140 }));
  win.fire(ev("pointerup", { clientX: 140 }));
  const arten = zeilen.map(z => z[1]);
  for (const art of ["pointerdown", "touchstart", "pointermove", "contextmenu", "touchmove", "pointerup"]) {
    assert.ok(arten.includes(art), `${art} in ${arten}`);
  }
  // (pointermove vor und nach dem Anheben, mit Zeit seit dem Aufsetzen und Zustand)
  const zuege = zeilen.filter(z => z[1] == "pointermove");
  assert.deepEqual(zuege.map(z => [z[2], z[5]]), [["100", "-"], ["540", "angehoben"]]);
  assert.deepEqual(zeilen.find(z => z[1] == "touchmove").slice(5), ["angehoben", "verhindert"]);
});

test("Finger halten: Protokoll nennt auch den Abbruch nach Wischen vor dem Anheben (pointercancel)", () => {
  const { win, uhr, zeilen } = mitProtokoll();
  win.fire(ev("pointerdown"));
  uhr.t = 60;
  win.fire(ev("pointermove", { clientY: 140 }));
  uhr.t = 120;
  win.fire(ev("pointercancel", { clientY: 160 }));
  assert.deepEqual(zeilen.map(z => [z[1], z[2]]), [["pointerdown", "0"], ["pointermove", "60"], ["pointercancel", "120"]]);
});

test("Finger halten: Protokoll schreibt pointermove höchstens alle 30 ms, beim Anheben sofort", () => {
  const { win, uhr, flaeche, zeilen } = mitProtokoll();
  win.fire(ev("pointerdown"));
  for (const t of [10, 20, 30, 45, 70]) {
    uhr.t = t;
    win.fire(ev("pointermove", { clientX: 101 }));
  }
  uhr.t = 500;
  flaeche.fire(ev("contextmenu"));
  uhr.t = 505;
  win.fire(ev("pointermove", { clientX: 101 }));
  const zeiten = zeilen.filter(z => z[1] == "pointermove").map(z => z[2]);
  assert.deepEqual(zeiten, ["10", "45", "505"]);
});

test("Finger halten: ein zweiter Finger bricht das Ziehen ab, der erste legt danach nichts ab", () => {
  const { win, uhr, flaeche, ruf } = aufbau();
  win.fire(ev("pointerdown"));
  uhr.t = 500;
  flaeche.fire(ev("contextmenu"));
  win.fire(ev("pointermove", { clientX: 160 }));
  win.fire(ev("pointerdown", { isPrimary: false, pointerId: 4, clientX: 300 }));
  assert.deepEqual(ruf, ["pick", "lift", "move", "cancel"]);
  // (danach bleibt die Touch-Bewegung frei: zwei Finger dürfen scrollen und zoomen)
  assert.equal(flaeche.fire(ev("touchmove", { clientX: 170 })).defaultPrevented, false);
  win.fire(ev("pointermove", { clientX: 180 }));
  win.fire(ev("pointerup", { clientX: 180 }));
  assert.deepEqual(ruf, ["pick", "lift", "move", "cancel"]);
});

test("Finger halten: ein zweiter Finger vor dem Anheben beendet das Warten, es wird nicht mehr angehoben", () => {
  const { win, uhr, flaeche, ruf, laufen } = aufbau();
  win.fire(ev("pointerdown"));
  uhr.t = 200;
  win.fire(ev("pointerdown", { isPrimary: false, pointerId: 4, clientX: 300 }));
  uhr.t = 600;
  laufen();
  assert.equal(flaeche.fire(ev("contextmenu")).defaultPrevented, false);
  assert.deepEqual(ruf, ["pick"]);
});
