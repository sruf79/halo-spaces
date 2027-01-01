// Ordnerliste ein- und ausblenden (animateSidebar, oberflaeche.js) im Layout ohne Leseansicht daneben: Breite je Bild,
// Umkehr mitten im Lauf und der Zustand danach – mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { el, fenster } from "./minidom.mjs";

const PROP = "--folderPaneSplitter-width";

function aufbau({ zu = false, breite = 206, gesperrt = true } = {}) {
  const { context, CardEnhancer } = lade();
  context.motionMs = ms => ms;
  const bilder = [];
  const ab = fenster({ requestAnimationFrame: f => bilder.push(f) });
  const d = ab.document;
  const inhalt = el(d, "ul");
  const pane = el(d, "div#folderPane", {}, inhalt), splitter = el(d, "hr#folderPaneSplitter");
  const setze = pane.style.setProperty, wichtig = new Set();
  Object.assign(pane.style, {
    setProperty(k, v, p) { setze.call(this, k, v); p == "important" ? wichtig.add(k) : wichtig.delete(k); },
    getPropertyPriority: k => (wichtig.has(k) && pane.style[k] ? "important" : ""),
  });
  const grid = el(d, "div", {}, pane, splitter);
  // Thunderbirds Teiler setzt beim Zu- und Aufklappen die Rastervariable selbst
  splitter.width = breite;
  Object.defineProperty(splitter, "isCollapsed", {
    get: () => zu,
    set(an) { zu = an; grid.style.setProperty(PROP, an ? "0px" : `${splitter.width}px`); },
  });
  grid.rect = { left: 0, top: 0, width: 1000, height: 700 };
  pane.rect = zu ? { left: 0, top: 0, width: 0, height: 0 } : { left: 0, top: 0, width: breite, height: 700 };
  if (gesperrt) pane.style.setProperty("width", `${breite}px`, "important");
  d.body.append(grid);
  const getan = [];
  const self = Object.assign(Object.create(CardEnhancer.prototype), { offsetUpdaters: [] });
  let t = 1000;
  const bild = (ms = 0) => { t += ms; bilder.splice(0).forEach(f => f(t)); };
  return {
    ab, pane, inhalt, splitter, grid, getan, bilder, bild, self,
    start(reverse = false) { self.animateSidebar(ab, splitter, () => getan.push("fertig"), reverse); },
    // die ersten beiden Bilder (Aufbau abwarten, Uhr stellen)
    los() { this.start(); bild(); bild(); },
    lauf(ms) { for (; ms > 0; ms -= 25) bild(25); },
    weit: () => parseFloat(grid.style[PROP]),
  };
}

test("Ordnerliste ausblenden: Breite nimmt in jedem Bild ab, der Inhalt behält seine; danach zugeklappt ohne Reste", () => {
  const h = aufbau();
  h.los();
  assert.deepEqual([h.weit(), h.inhalt.style.minWidth, h.pane.classList.contains("mc-side-anim"), h.splitter.isCollapsed], [206, "206px", true, false]);
  let vor = h.weit();
  for (let i = 0; i < 5; i++) {
    h.lauf(25);
    assert.ok(h.weit() < vor, `${h.weit()} nach ${vor}`);
    assert.equal(h.pane.style.minWidth, `${h.weit()}px`);
    vor = h.weit();
  }
  h.lauf(200);
  assert.deepEqual([h.splitter.isCollapsed, h.getan, h.ab.__mcAnimating, h.bilder.length], [true, ["fertig"], false, 0]);
  assert.deepEqual([h.pane.style.minWidth, h.pane.style.overflow, h.inhalt.style.minWidth, h.pane.classList.contains("mc-side-anim")], ["", "", "", false]);
  assert.deepEqual([h.ab.__mcReverse, h.ab.__mcJump, h.ab.__mcFortschritt], [undefined, undefined, undefined]);
});

test("Ordnerliste wieder einblenden: genau so breit und gesperrt wie vor dem Ausblenden, im geänderten Fenster die gespeicherte Breite", () => {
  for (const [fensterBreite, soll] of [[1000, "190px"], [800, "206px"]]) {
    const h = aufbau();
    h.pane.rect.width = 190; // enges Fenster: schmaler als gespeichert
    h.los();
    h.lauf(300);
    h.pane.rect = { left: 0, top: 0, width: 0, height: 0 };
    h.grid.rect.width = fensterBreite;
    h.los();
    assert.deepEqual([h.splitter.isCollapsed, h.weit()], [false, 0]);
    h.lauf(300);
    assert.deepEqual([h.pane.style.width, h.pane.style.getPropertyPriority("width"), h.grid.style[PROP]], [soll, "important", "206px"]);
    assert.equal(h.getan.length, 2);
  }
});

test("Ordnerliste: Klick mitten im Ausblenden kehrt an der Stelle um und lässt alles wie vorher, ohne Umkehr-Wunsch zählt er nicht", () => {
  const h = aufbau();
  h.grid.style.setProperty(PROP, "206px");
  h.los();
  h.lauf(100);
  const mitte = h.weit();
  h.start(false);
  h.lauf(25);
  assert.ok(h.weit() < mitte);
  h.start(true);
  h.lauf(25);
  assert.ok(Math.abs(h.weit() - mitte) < 1e-6, `${h.weit()} statt ${mitte}`);
  h.lauf(300);
  assert.deepEqual([h.splitter.isCollapsed, h.grid.style[PROP], h.pane.style.width, h.getan, h.pane.__mcShown], [false, "206px", "206px", ["fertig"], undefined]);
});

test("Ordnerliste: Klick mitten im Einblenden lässt sie zu und merkt die Breite fürs nächste Mal", () => {
  const h = aufbau({ zu: true });
  h.los();
  h.lauf(100);
  h.start(true);
  h.lauf(300);
  assert.deepEqual([h.splitter.isCollapsed, h.pane.__mcShown.full, h.pane.__mcLockedWidth, h.ab.__mcAnimating], [true, 206, "206px", false]);
});

test("Ordnerliste: sperrt Thunderbird mitten in der Bewegung die Breite, gilt am Ende die volle statt des Zwischenstands", () => {
  const h = aufbau({ zu: true, gesperrt: false });
  h.los();
  h.lauf(50);
  h.pane.style.setProperty("width", "77px", "important");
  h.lauf(25);
  assert.equal(h.pane.style.width, undefined);
  h.lauf(300);
  assert.equal(h.pane.style.width, "206px");
});

test("Ordnerliste ohne messbare Breite: keine Bewegung, nichts bleibt hängen", () => {
  const h = aufbau({ breite: 0, gesperrt: false });
  h.start();
  assert.deepEqual([h.bilder.length, h.ab.__mcAnimating, h.pane.classList.contains("mc-side-anim")], [0, undefined, false]);
});
