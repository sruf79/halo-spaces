// Zoomstufe der Mail kurz einblenden (showMailZoom, hideMailZoom), sichtbare Karten (cardsShown) und die Umleitung von
// Thunderbirds ZoomManager (hookZoomCommands)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

function teil() {
  const { context } = lade();
  context.log = (...a) => (context.protokoll ??= []).push(a);
  return { context, ...Object.fromEntries(["cardsShown", "showMailZoom", "hideMailZoom", "hookZoomCommands", "DOC_CLEANUPS"].map(n => [n, vm.runInContext(n, context)])) };
}

test("Zoom: Karten zählen nur sichtbar, eingehängt und nicht im Stapel der Mehrfachauswahl", () => {
  const { cardsShown } = teil();
  const { document: d } = fenster();
  const box = el(d, "div");
  box.rect = { width: 400, height: 300 };
  assert.equal(cardsShown(null), false);
  assert.equal(cardsShown(box), false, "nicht eingehängt");
  d.body.append(box);
  assert.equal(cardsShown(box), true);
  box.classList.add("mc-stack");
  assert.equal(cardsShown(box), false);
  box.classList.remove("mc-stack");
  box.rect = null;
  assert.equal(cardsShown(box), false, "nicht dargestellt");
});

// Hauptfenster › Leseansicht (ab 300, 50) › Mailtext (ab 20, 100, 600 breit)
function ansicht() {
  const top = fenster(), a3 = fenster({ top });
  a3.parent = top;
  a3.frameElement = el(top.document, "browser");
  a3.frameElement.rect = { left: 300, top: 50, width: 700, height: 800 };
  const mp = el(a3.document, "browser#messagepane");
  mp.rect = { left: 20, top: 100, width: 600, height: 500 };
  a3.document.body.append(mp);
  return { top, a3, mp, info: () => top.document.getElementById("mcZoomInfo") };
}

test("Zoom: Kapsel steht mittig 12 px unter der Oberkante des Mailtexts, auch durch verschachtelte Fenster gerechnet", () => {
  const { showMailZoom } = teil();
  const { mp, info } = ansicht();
  showMailZoom(mp, 1.25);
  assert.equal(info().querySelector(".mc-zi-num").textContent, "125%");
  assert.deepEqual([info().style.left, info().style.top], ["620px", "162px"]);
  assert.equal(info().hasAttribute("mc-show"), true);
});

test("Zoom: Weiterzoomen ändert nur die Zahl und verlängert die Zeit; vorgelesen wird nur der Endwert", () => {
  const { showMailZoom } = teil();
  const { mp, info, top } = ansicht();
  showMailZoom(mp, 1.1);
  const erste = info(), live = erste.querySelector(".mc-zi-live");
  top.weiter(900);
  showMailZoom(mp, 1.2);
  top.weiter(900);
  assert.ok(info() === erste);
  assert.equal(erste.hasAttribute("mc-show"), true);
  assert.equal(live.textContent, "");
  top.weiter(100);
  assert.equal(erste.hasAttribute("mc-show"), false);
  assert.equal(live.textContent, "120%");
});

test("Zoom: Kapsel sofort weg bei Mail- oder Tabwechsel, kein Zeitgeber bleibt; entladene Mail zeigt nichts", () => {
  const { showMailZoom, hideMailZoom } = teil();
  const { mp, info, top } = ansicht();
  showMailZoom(mp, 1.1);
  hideMailZoom(top);
  assert.equal(info(), null);
  assert.deepEqual(top.wartend(), []);
  hideMailZoom(top);
  hideMailZoom(null);
  mp.remove();
  showMailZoom(mp, 1.1);
  assert.equal(info(), null);
  showMailZoom(null, 1);
});

function zoomManager() {
  const aufrufe = [];
  const proto = { enlarge(...a) { aufrufe.push(["enlarge", this === zm, ...a]); return "r"; }, reset() { aufrufe.push(["reset"]); } };
  const zm = Object.create(proto);
  zm.reduce = function () { aufrufe.push(["reduce"]); };
  return { zm, aufrufe, reduce: zm.reduce };
}

test("Zoom: ⌘+, ⌘− und ⌘0 laufen zuerst durch Thunderbird, danach zeigt halo die Stufe; einmal je Fenster", () => {
  const { context, hookZoomCommands } = teil();
  const { zm, aufrufe } = zoomManager();
  const folge = [];
  context.zoomCommandBase = (_z, b) => folge.push(["vorher", aufrufe.length, b]);
  context.mailZoomCommand = (_t, _z, b) => folge.push(["nachher", aufrufe.length, b]);
  const top = fenster({ ZoomManager: zm, getBrowser: () => "vorne" });
  hookZoomCommands(top);
  const huelle = zm.enlarge;
  hookZoomCommands(top);
  assert.equal(zm.enlarge, huelle);
  assert.equal(zm.enlarge("b", 1), "r");
  assert.deepEqual(aufrufe, [["enlarge", true, "b", 1]]);
  zm.reset();
  assert.deepEqual(folge, [["vorher", 0, "b"], ["nachher", 1, "b"], ["vorher", 1, "vorne"], ["nachher", 2, "vorne"]]);
});

test("Zoom: ein Fehler bei uns hält Thunderbirds Zoom nicht auf", () => {
  const { context, hookZoomCommands } = teil();
  const { zm, aufrufe } = zoomManager();
  context.zoomCommandBase = context.mailZoomCommand = () => {
    throw new Error("Mail weg");
  };
  hookZoomCommands(fenster({ ZoomManager: zm }));
  assert.equal(zm.enlarge("b"), "r");
  assert.equal(aufrufe.length, 1);
  assert.equal(context.protokoll.length, 2);
});

test("Zoom: Abschalten gibt Thunderbirds Methoden zurück (eigene wie geerbte) und entfernt Kapsel und Hörer", () => {
  const { context, hookZoomCommands, showMailZoom, DOC_CLEANUPS } = teil();
  const { zm, reduce } = zoomManager();
  context.mailZoomCommand = context.zoomCommandBase = () => {};
  const { top, mp, info } = ansicht();
  top.ZoomManager = zm;
  const tabs = el(top.document, "tabs");
  top.document.body.append(Object.assign(el(top.document, "tabmail#tabmail"), { tabContainer: tabs }));
  hookZoomCommands(top);
  showMailZoom(mp, 1.5);
  tabs.feuere("TabSelect");
  assert.equal(info(), null, "Tabwechsel");
  showMailZoom(mp, 1.5);
  for (const fn of [...DOC_CLEANUPS]) {
    fn();
  }
  assert.equal(info(), null);
  assert.deepEqual(Object.keys(zm), ["reduce"]);
  assert.equal(zm.reduce, reduce);
  assert.equal(tabs.zahlHoerer() + top.zahlHoerer("MsgLoaded"), 0);
  hookZoomCommands(top); // wieder anschaltbar
  assert.notEqual(zm.reduce, reduce);
});
