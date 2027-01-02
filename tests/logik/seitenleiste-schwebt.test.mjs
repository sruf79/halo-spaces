// Schwebende Seitenleiste (floatShow, floatSwitch, floatHot, hookSideFloat in implementation.js): der Abschnitt steckt
// in watchMainWindow und wird hier unverändert herausgeschnitten und mit Attrappen für Fenster und Bereiche ausgeführt
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el, fenster } from "./minidom.mjs";

const src = readFileSync(fileURLToPath(new URL("../../extension/api/implementation.js", import.meta.url)), "utf8");
const von = src.indexOf("    const FLOAT_HOT = 4;"), bis = src.indexOf("    // Glasröhre (Board", von);
assert.ok(von > 0 && bis > von, "Abschnitt der schwebenden Seitenleiste nicht gefunden");
const abschnitt = src.slice(von, bis);

const WIDTH_PREF = "extensions.mailcards.sidebarWidth";
const ruhe = () => new Promise(r => setImmediate(r));

function aufbau({ prefs = {}, modus = "calendar", kasten = { left: 89, top: 52, width: 900, height: 748 }, minWidth = "0px", ruhig = false } = {}) {
  const { context, prefs: speicher } = lade({ prefs });
  const w = fenster({ innerWidth: 1200, innerHeight: 800, mozInnerScreenX: 100, mozInnerScreenY: 50 });
  const d = w.document;
  let uhr = 1e6; // (wie Date.now(): weit weg von 0)
  context.Services.wm.getMostRecentWindow = () => ({ matchMedia: () => ({ matches: ruhig }) });
  w.performance = { now: () => uhr };
  w.getComputedStyle = e => ({ minWidth, position: e.klebt ? "sticky" : "static" });
  const laeufe = [];
  const beweglich = e => {
    e.animate = (bilder, opt) => {
      const a = { e, bilder, opt, playState: "running", umgekehrt: 0, reverse() { this.umgekehrt++; }, cancel() { this.playState = "idle"; } };
      a.finished = new Promise(r => (a.fertig = () => { a.playState = "finished"; r(); }));
      laeufe.push(a);
      return a;
    };
    return e;
  };
  const kachel = el(d, "button#calendarButton");
  const bar = beweglich(el(d, "div#spacesToolbar", { hidden: "" }, kachel));
  const tabmail = el(d, "div#tabmail");
  tabmail.tabContainer = el(d, "div#tabs");
  d.body.append(bar, tabmail);
  // Bereich: linke Leiste in einem eigenen Kasten, ausgeblendet wie nach dem Seitenleisten-Knopf
  const bereich = (name, { zu = true } = {}) => {
    const pane = beweglich(el(d, "div", { class: zu ? name == "mail3PaneTab" ? "collapsed-by-splitter" : "mc-side-hidden" : "" }));
    const box = el(d, "div", {}, pane);
    box.rect = kasten;
    d.body.append(box);
    return { mode: { name }, pane };
  };
  const tab = bereich(modus);
  tabmail.currentTabInfo = tab;
  w.gSpacesToolbar = { isHidden: true };
  const gezogen = [], restorers = [], sideFloat = {};
  const z = { beschaeftigt: false };
  const teil = vm.runInContext(`(function (w, sideFloat, columnHidden, columnBusy, sidebarFor, sideMax, WIDTH_PREF, startSideDrag, Date) {
${abschnitt}
    return { hookSideFloat, floatShow, floatEnd };
  })`, context).call({ restorers }, w, sideFloat, () => w.gSpacesToolbar.isHidden, () => z.beschaeftigt,
    t => [t?.pane ?? null, null, w], () => 360, WIDTH_PREF, e => gezogen.push(e), { now: () => uhr });
  teil.hookSideFloat();
  const hot = d.getElementById("mcSideHot");
  return {
    w, d, bar, kachel, tabmail, tab, bereich, hot, laeufe, gezogen, restorers, sideFloat, speicher, z, ...teil,
    zustand: () => w.__mcSideFloatState(),
    flaeche: () => d.getElementById("mcSideCatch"),
    weiter(ms) { uhr += ms; w.weiter(ms); },
    // laufende Bewegung zu Ende bringen
    async ende() { laeufe.filter(a => a.playState == "running").forEach(a => a.fertig()); await ruhe(); },
    async offen() { this.hot.feuere("mouseenter"); this.weiter(100); await this.ende(); assert.equal(this.zustand(), "on"); },
    // Lage im Fenster → Ereignis mit Bildschirmkoordinaten
    amFenster(type, x, y, mehr = {}) { w.rufe({ type, screenX: 100 + x, screenY: 50 + y, ...mehr }, true); },
    wechsel(t) { tabmail.currentTabInfo = t; tabmail.tabContainer.feuere("TabSelect", { bubbles: false }); },
  };
}

test("Schwebende Leiste: erst nach 100 ms am Rand, gleitet ein und gilt dann als „on“; gespeichert wird nichts", async () => {
  const h = aufbau({ prefs: { [WIDTH_PREF]: 240 } });
  assert.deepEqual([h.zustand(), h.hot.style.display], ["off", "block"]);
  h.hot.feuere("mouseenter");
  h.weiter(99);
  assert.equal(h.zustand(), "off");
  h.weiter(1);
  assert.equal(h.zustand(), "in");
  assert.deepEqual([h.bar.hidden, h.bar.getAttribute("mc-float"), h.tab.pane.classList.contains("mc-float-pane"), h.w.__mcSideFloat], [false, "true", true, true]);
  assert.deepEqual(h.laeufe.map(a => [a.e == h.bar ? "bar" : "pane", a.opt.duration, a.opt.direction]), [["bar", 120, "normal"], ["pane", 120, "normal"]]);
  await h.ende();
  assert.equal(h.zustand(), "on");
  assert.equal(h.w.gSpacesToolbar.isHidden, true);
  assert.deepEqual([...h.speicher], [[WIDTH_PREF, 240]]);
  // „Bewegung reduzieren“: springt ans Ende
  const r = aufbau({ ruhig: true });
  await r.offen();
  assert.deepEqual(r.laeufe.map(a => a.opt.duration), [1, 1]);
});

test("Schwebende Leiste: Vorbeistreifen löst nicht aus – Zeiger vor Ablauf rechts des Streifens oder wieder draußen", () => {
  const h = aufbau();
  h.hot.feuere("mouseenter");
  h.amFenster("mousemove", 3, 300);
  h.weiter(50);
  h.amFenster("mousemove", 4, 300);
  h.weiter(500);
  assert.equal(h.zustand(), "off");
  h.hot.feuere("mouseenter");
  h.hot.feuere("mouseleave", { screenX: 130, screenY: 300, relatedTarget: h.d.body });
  h.weiter(500);
  assert.equal(h.zustand(), "off");
});

test("Schwebende Leiste: links aus dem Fenster hinaus zählt wie Ankommen am Rand, ober- und unterhalb oder mit sichtbarer Leiste nicht", () => {
  for (const [x, y, mehr, soll] of [[-5, 300, {}, "in"], [-5, -1, {}, "off"], [-5, 800, {}, "off"], [40, 300, {}, "off"], [-5, 300, { relatedTarget: {} }, "off"]]) {
    const h = aufbau();
    h.amFenster("mouseout", x, y, mehr);
    h.weiter(100);
    assert.equal(h.zustand(), soll, `${x}/${y}`);
  }
  const sichtbar = aufbau();
  sichtbar.w.gSpacesToolbar.isHidden = false;
  sichtbar.sideFloat.place();
  assert.equal(sichtbar.hot.style.display, "none");
  sichtbar.amFenster("mouseout", -5, 300);
  sichtbar.weiter(100);
  assert.equal(sichtbar.zustand(), "off");
});

test("Schwebende Leiste: bleibt bis 64 px rechts der Leiste, danach gleitet sie weg und räumt alles auf", async () => {
  const h = aufbau();
  const hoerer = () => [h.w, h.bar, h.tabmail.tabContainer].map(z => z.zahlHoerer());
  const vorher = hoerer();
  await h.offen();
  const rechts = 3 + 89 + 206;
  h.flaeche().feuere("mousemove", { clientX: rechts + 64 });
  assert.equal(h.zustand(), "on");
  h.flaeche().feuere("mousemove", { clientX: rechts + 65 });
  assert.equal(h.zustand(), "out");
  assert.deepEqual(h.laeufe.slice(-2).map(a => [a.opt.duration, a.opt.direction]), [[80, "reverse"], [80, "reverse"]]);
  assert.equal(h.bar.hidden, false);
  await h.ende();
  assert.deepEqual([h.zustand(), h.bar.hidden, h.bar.hasAttribute("mc-float"), h.flaeche(), h.w.__mcSideFloat], ["off", true, false, null, false]);
  assert.equal(h.tab.pane.classList.contains("mc-float-pane"), false);
  assert.deepEqual([h.tab.pane, h.bar].flatMap(e => Object.keys(e.style).filter(k => k.startsWith("--"))), []);
  assert.deepEqual(hoerer(), vorher);
});

test("Schwebende Leiste: am Rand zurück, während sie weggleitet, kehrt an der Stelle um; das alte Ende zählt nicht mehr", async () => {
  const h = aufbau();
  await h.offen();
  h.flaeche().feuere("mousedown");
  assert.equal(h.zustand(), "out");
  const zahl = h.laeufe.length;
  h.hot.feuere("mouseenter");
  h.weiter(100);
  assert.deepEqual([h.zustand(), h.laeufe.length, h.laeufe.at(-1).umgekehrt], ["in", zahl, 1]);
  await h.ende();
  assert.deepEqual([h.zustand(), h.bar.hidden], ["on", false]);
});

test("Schwebende Leiste: Esc und Klick daneben schließen und werden verbraucht; ein offenes Menü hält sie, ein Tooltip nicht", async () => {
  const h = aufbau();
  await h.offen();
  const menue = el(h.d, "menupopup"), tipp = el(h.d, "tooltip");
  h.d.body.append(menue, tipp);
  const popup = (e, type) => e.feuere(type, { originalTarget: e });
  popup(menue, "popupshown");
  assert.equal(h.tab.pane.feuere("keydown", { key: "Escape" }).defaultPrevented, false);
  assert.equal(h.flaeche().feuere("mousedown").defaultPrevented, false);
  h.flaeche().feuere("mousemove", { clientX: 1000 });
  assert.equal(h.zustand(), "on");
  popup(menue, "popuphidden");
  popup(tipp, "popupshown");
  h.tab.pane.feuere("keydown", { key: "a" });
  assert.equal(h.zustand(), "on");
  assert.equal(h.tab.pane.feuere("keydown", { key: "Escape" }).defaultPrevented, true);
  assert.equal(h.zustand(), "out");
  await h.ende();
  await h.offen();
  const klick = h.flaeche().feuere("mousedown");
  assert.deepEqual([klick.defaultPrevented, klick.gestoppt, h.zustand()], [true, true, "out"]);
});

test("Schwebende Leiste: eine an den Rand gezogene Mail öffnet sie sofort und hält sie bis zum Ablegen", async () => {
  for (const art of ["drop", "dragend"]) {
    const h = aufbau();
    h.hot.feuere("dragenter");
    assert.deepEqual([h.zustand(), h.flaeche().style.pointerEvents], ["in", "none"]);
    await h.ende();
    h.flaeche().feuere("mousemove", { clientX: 1100 });
    assert.equal(h.zustand(), "on");
    h.tab.pane.feuere(art);
    assert.equal(h.zustand(), "out", art);
  }
  const ohne = aufbau();
  await ohne.offen();
  ohne.tab.pane.feuere("drop");
  assert.equal(ohne.zustand(), "on");
});

test("Schwebende Leiste: Fenstergröße geändert schließt sofort, ein „resize“ ohne Änderung nicht", async () => {
  const h = aufbau();
  await h.offen();
  h.w.rufe({ type: "resize" }, false);
  assert.equal(h.zustand(), "on");
  h.w.innerWidth = 1100;
  h.w.rufe({ type: "resize" }, false);
  assert.deepEqual([h.zustand(), h.bar.hidden], ["off", true]);
});

test("Schwebende Leiste: Bereichswechsel per Tastenkürzel schließt sofort, nach Klick auf eine Kachel schwebt der neue Bereich ohne Bewegung", async () => {
  const h = aufbau();
  await h.offen();
  h.wechsel(h.bereich("tasks"));
  assert.deepEqual([h.zustand(), h.bar.hidden], ["off", true]);

  const k = aufbau();
  await k.offen();
  const neu = k.bereich("tasks"), zahl = k.laeufe.length;
  k.kachel.feuere("click", { button: 0 });
  k.weiter(599);
  k.wechsel(neu);
  assert.deepEqual([k.zustand(), k.bar.hidden, k.laeufe.length], ["on", false, zahl]);
  assert.deepEqual([k.tab.pane, neu.pane].map(p => p.classList.contains("mc-float-pane")), [false, true]);
  assert.equal(k.d.querySelectorAll("#mcSideCatch").length, 1);

  const spaet = aufbau();
  await spaet.offen();
  spaet.kachel.feuere("click", { button: 0 });
  spaet.weiter(600);
  spaet.wechsel(spaet.bereich("tasks"));
  assert.equal(spaet.zustand(), "off");

  const rechts = aufbau();
  await rechts.offen();
  rechts.kachel.feuere("click", { button: 2 });
  rechts.wechsel(rechts.bereich("tasks"));
  assert.equal(rechts.zustand(), "off");
});

test("Schwebende Leiste: baut der neue Bereich seine Leiste erst später auf, kommt sie nach; bleibt sie aus, endet das Nachsehen", async () => {
  const h = aufbau();
  await h.offen();
  const neu = h.bereich("addressBookTab", { zu: false });
  h.kachel.feuere("click", { button: 0 });
  h.wechsel(neu);
  assert.deepEqual([h.zustand(), h.bar.style["--mc-float-w"]], ["on", "0px"]);
  h.weiter(200);
  assert.equal(neu.pane.classList.contains("mc-float-pane"), false);
  neu.pane.classList.add("mc-side-hidden");
  h.weiter(100);
  assert.deepEqual([neu.pane.classList.contains("mc-float-pane"), h.bar.style["--mc-float-w"]], [true, "206px"]);

  const nie = aufbau();
  await nie.offen();
  nie.kachel.feuere("click", { button: 0 });
  nie.wechsel(nie.bereich("addressBookTab", { zu: false }));
  nie.weiter(5000);
  assert.deepEqual([nie.zustand(), nie.w.wartend()], ["on", []]);
});

test("Schwebende Leiste: Breite gemeinsam, höchstens 360 px, nie unter der Mindestbreite; Einstellungen fest 206 px", async () => {
  for (const [opt, soll] of [[{}, "206px"], [{ prefs: { [WIDTH_PREF]: 300 } }, "300px"], [{ prefs: { [WIDTH_PREF]: 900 } }, "360px"],
    [{ minWidth: "227.5px" }, "228px"], [{ modus: "preferencesTab", prefs: { [WIDTH_PREF]: 300 } }, "206px"], [{ modus: "mail3PaneTab" }, "206px"]]) {
    const h = aufbau(opt);
    await h.offen();
    assert.equal(h.tab.pane.style["--mc-float-w"], soll, JSON.stringify(opt));
    assert.equal(h.bar.style["--mc-float-w"], soll);
  }
});

test("Schwebende Leiste: Lage mit 3 px Abstand, runde Ecken nur dort, wo nichts anschließt; unter 50 px Höhe nur die Bereiche-Leiste", async () => {
  const h = aufbau();
  await h.offen();
  const s = h.tab.pane.style;
  assert.deepEqual(["left", "top", "h", "rt", "rb"].map(k => s[`--mc-float-${k}`]), ["92px", "52px", "745px", "0px", "var(--mt-float-radius)"]);
  assert.deepEqual(["top", "bottom"].map(k => h.bar.style[`--mc-float-${k}`]), ["49px", "0px"]);
  const flach = aufbau({ kasten: { left: 89, top: 700, width: 900, height: 49 } });
  await flach.offen();
  assert.deepEqual([flach.tab.pane.classList.contains("mc-float-pane"), flach.bar.style["--mc-float-w"]], [false, "0px"]);
});

test("Schwebende Leiste: Seitenleiste inzwischen richtig eingeblendet – die schwebende weicht, die Bereiche-Leiste bleibt sichtbar", async () => {
  const h = aufbau();
  await h.offen();
  h.w.gSpacesToolbar.isHidden = false;
  h.sideFloat.place();
  assert.deepEqual([h.zustand(), h.hot.style.display, h.bar.hidden, h.bar.hasAttribute("mc-float")], ["off", "none", false, false]);
});

test("Schwebende Leiste: während einer Bewegung der Spalte oder beim Ziehen schwebt nichts ein", () => {
  const h = aufbau();
  h.z.beschaeftigt = true;
  h.floatShow();
  assert.equal(h.zustand(), "off");
  h.z.beschaeftigt = false;
  h.w.__mcSideDrag = true;
  h.floatShow();
  h.sideFloat.place();
  assert.deepEqual([h.zustand(), h.hot.style.display, h.bar.hidden], ["off", "none", true]);
});

test("Schwebende Leiste mit dem Finger: Wisch vom Rand nach innen öffnet, Tippen, senkrechtes Scrollen und zwei Finger nicht; Wisch nach links schließt", async () => {
  const wisch = (h, punkte, mehr = {}) => punkte.forEach(([x, y], i) =>
    h.amFenster(i ? "pointermove" : "pointerdown", x, y, { pointerType: "touch", isPrimary: true, ...mehr }));
  const nach = (punkte, mehr) => {
    const h = aufbau();
    wisch(h, punkte, mehr);
    return h.zustand();
  };
  assert.equal(nach([[10, 300], [26, 302]]), "in");
  assert.equal(nach([[10, 300], [25, 300]]), "off"); // unter 16 px: Tippen
  assert.equal(nach([[10, 300], [30, 340]]), "off"); // eher senkrecht
  assert.equal(nach([[24, 300], [60, 300]]), "off"); // außerhalb der Randzone begonnen
  assert.equal(nach([[80, 300], [20, 300]]), "in"); // an den Rand gefahren
  assert.equal(nach([[10, 300], [60, 300]], { pointerType: "mouse" }), "off");
  const zwei = aufbau();
  wisch(zwei, [[10, 300]]);
  zwei.amFenster("pointerdown", 200, 300, { pointerType: "touch", isPrimary: false });
  zwei.amFenster("pointermove", 60, 300, { pointerType: "touch", isPrimary: true });
  assert.equal(zwei.zustand(), "off");
  const offen = aufbau();
  await offen.offen();
  wisch(offen, [[200, 300], [180, 300]]);
  assert.equal(offen.zustand(), "out");
});

test("Schwebende Leiste mit dem Finger: scrollt der Inhalt mit (pointercancel), läuft die Geste über Touch-Ereignisse weiter", () => {
  const h = aufbau();
  const finger = (x, y) => ({ touches: [{}], changedTouches: [{ screenX: 100 + x, screenY: 50 + y }] });
  h.amFenster("pointerdown", 10, 300, { pointerType: "touch", isPrimary: true });
  h.w.rufe({ type: "touchstart", ...finger(10, 300) }, true);
  h.amFenster("pointercancel", 10, 300, { pointerType: "touch", isPrimary: true });
  h.w.rufe({ type: "touchmove", ...finger(40, 300) }, true);
  assert.equal(h.zustand(), "in");
});

test("Auslösestreifen: Drücken mit der Maus zieht die Leiste heraus statt zu schweben, Finger und rechte Taste nicht", async () => {
  const h = aufbau();
  await h.offen();
  h.hot.feuere("pointerdown", { button: 2 });
  h.hot.feuere("pointerdown", { button: 0, pointerType: "touch" });
  assert.deepEqual([h.gezogen.length, h.zustand()], [0, "on"]);
  h.hot.feuere("pointerdown", { button: 0, pointerType: "mouse" });
  assert.deepEqual([h.gezogen.length, h.zustand()], [1, "off"]);
});

test("Schwebende Leiste abgeschaltet: offene Leiste, Streifen, Hörer und Prüf-Zugänge sind weg", async () => {
  const h = aufbau();
  await h.offen();
  h.restorers.forEach(fn => fn());
  assert.deepEqual([h.bar.hidden, h.flaeche(), h.d.getElementById("mcSideHot"), h.w.zahlHoerer()], [true, null, null, 0]);
  assert.deepEqual([h.w.__mcSideFloatState, h.w.__mcSideFloatEnd, h.sideFloat.place, h.sideFloat.end], [undefined, undefined, undefined, undefined]);
  assert.deepEqual(h.w.wartend(), []);
});
