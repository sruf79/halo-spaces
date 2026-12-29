// Wechsel hell/dunkel einer Mail ohne Neuladen (DarkSwitch): was Thunderbirds Umfärbung löscht, merkt halo sich
// beim Umfärben und gibt es beim Zurückschalten zurück; im style nur die Farben (zoom und display setzt halo selbst)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { DarkSwitch, hookDarkSwitch, lightEdge } = lade();

// kleines style wie CSSStyleDeclaration: Eigenschaften mit Wert und Vorrang, Text als cssText
function stil(text = "") {
  const props = new Map();
  const s = {
    get length() {
      return props.size;
    },
    item: i => [...props.keys()][i],
    getPropertyValue: p => props.get(p)?.[0] ?? "",
    getPropertyPriority: p => props.get(p)?.[1] ?? "",
    setProperty: (p, v, prio = "") => props.set(p, [v, prio]),
    removeProperty: p => props.delete(p),
    get cssText() {
      return [...props].map(([p, [v, prio]]) => `${p}: ${v}${prio ? " !" + prio : ""};`).join(" ");
    },
    set cssText(t) {
      props.clear();
      for (const teil of t.split(";")) {
        const m = teil.match(/^\s*([\w-]+)\s*:\s*(.*?)\s*(!important)?\s*$/);
        if (m) {
          props.set(m[1], [m[2], m[3] ? "important" : ""]);
        }
      }
    },
  };
  s.cssText = text;
  return s;
}

function element(attrs = {}) {
  const a = new Map(Object.entries(attrs));
  const el = {
    isConnected: true,
    style: stil(a.get("style") || ""),
    getAttribute: n => (n == "style" ? el.style.cssText || null : a.get(n) ?? null),
    setAttribute: (n, v) => (n == "style" ? (el.style.cssText = v) : a.set(n, v)),
    removeAttribute: n => (n == "style" ? (el.style.cssText = "") : a.delete(n)),
  };
  return el;
}

// Dokument mit einem <style>-Block (Regeln) und Elementen
function dokument(rules = []) {
  const sheet = { cssRules: rules.map(t => ({ style: stil(t) })) };
  return { sheet, querySelectorAll: sel => (sel == "style" ? [{ sheet }] : []), createElement: () => element() };
}

// Umfärbung nachgestellt: Meldungen wie ein MutationObserver (alter Wert vor der Änderung)
function aendern(el, name, wert, records) {
  records.push({ type: "attributes", target: el, attributeName: name, oldValue: el.getAttribute(name) });
  if (wert == null) {
    el.removeAttribute(name);
  } else {
    el.setAttribute(name, wert);
  }
}

test("Hell/dunkel: Funktionen da", () => {
  assert.equal(typeof hookDarkSwitch, "function");
  assert.equal(typeof DarkSwitch.restore, "function");
});

test("Hell/dunkel: bei zwei Umfärbungen gilt je Attribut der erste alte Wert", () => {
  const k = DarkSwitch.fresh();
  const body = element({ bgcolor: "#ffffff" });
  const r1 = [];
  aendern(body, "bgcolor", null, r1);
  DarkSwitch.keepRecords(k, r1);
  const r2 = [];
  aendern(body, "bgcolor", "#000000", r2); // zweiter Lauf fände den schon geänderten Wert vor
  DarkSwitch.keepRecords(k, r2);
  assert.equal(k.attrs.get(body).get("bgcolor"), "#ffffff");
  DarkSwitch.restore(k, dokument());
  assert.equal(body.getAttribute("bgcolor"), "#ffffff");
});

test("Hell/dunkel: Zurückgeben stellt Farben und Attribute her, zoom und display bleiben wie zuletzt gesetzt", () => {
  const k = DarkSwitch.fresh();
  const doc = dokument();
  const td = element({ color: "#333333", style: "background-color: #ffffff; color: #111111 !important; display: block" });
  const svg = element({ fill: "#222222" });
  const neu = element(); // Attribut, das es vorher nicht gab, wird wieder entfernt
  const r = [];
  aendern(td, "color", null, r);
  // style: die Umfärbung entfernt Grund und Schriftfarbe (eine Meldung mit dem alten Text)
  r.push({ type: "attributes", target: td, attributeName: "style", oldValue: td.getAttribute("style") });
  td.style.removeProperty("background-color");
  td.style.removeProperty("color");
  aendern(svg, "fill", "currentColor", r);
  aendern(neu, "data-x", "1", r);
  DarkSwitch.keepRecords(k, r);
  // danach setzt halo selbst zoom (breite Mail) und klappt das Zitat ein
  td.style.setProperty("zoom", "0.8");
  td.style.setProperty("display", "none");
  DarkSwitch.restore(k, doc);
  assert.equal(td.getAttribute("color"), "#333333");
  assert.equal(td.style.getPropertyValue("background-color"), "#ffffff");
  assert.equal(td.style.getPropertyValue("color"), "#111111");
  assert.equal(td.style.getPropertyPriority("color"), "important");
  assert.equal(td.style.getPropertyValue("zoom"), "0.8");
  assert.equal(td.style.getPropertyValue("display"), "none");
  assert.equal(svg.getAttribute("fill"), "#222222");
  assert.equal(neu.getAttribute("data-x"), null);
});

test("Hell/dunkel: Regeln der <style>-Blöcke zurück wie vorher, erster Text gewinnt", () => {
  const k = DarkSwitch.fresh();
  const doc = dokument(["background-color: #ffffff; color: #000000", "margin: 0"]);
  const vorher = doc.sheet.cssRules.map(r => r.style.cssText);
  DarkSwitch.keepRules(k, doc);
  doc.sheet.cssRules[0].style.removeProperty("background-color");
  DarkSwitch.keepRules(k, doc); // zweiter Lauf: der schon geänderte Text zählt nicht
  doc.sheet.cssRules[0].style.removeProperty("color");
  DarkSwitch.restore(k, doc);
  assert.deepEqual(doc.sheet.cssRules.map(r => r.style.cssText), vorher);
});

test("Hell/dunkel: nicht mehr eingehängte Elemente werden übersprungen", () => {
  const k = DarkSwitch.fresh();
  const weg = element({ bgcolor: "#ffffff" });
  const r = [];
  aendern(weg, "bgcolor", null, r);
  DarkSwitch.keepRecords(k, r);
  weg.isConnected = false;
  weg.setAttribute = () => assert.fail("nicht eingehängtes Element geändert");
  DarkSwitch.restore(k, dokument());
  assert.equal(weg.getAttribute("bgcolor"), null);
});

test("Hell/dunkel: ohne Thunderbirds Umfärbung wird nichts eingehängt", () => {
  const mw = { document: {}, getMessagePaneBrowser() {} };
  const restorers = [];
  hookDarkSwitch(mw, restorers);
  assert.equal(restorers.length, 0);
  assert.equal(mw.__mcDarkSwitch, undefined);
});

// Fenster-Attrappe für die Hülle um Thunderbirds Beobachter; `fehler` lässt die Umfärbung scheitern
function fenster({ ohneKasten = false, fehler = false } = {}) {
  const mdoc = { documentElement: {}, ...dokument(["color: red"]) };
  const box = { toggleAttribute: (n, v) => (box.licht = v) };
  const live = { checked: false };
  const aufrufe = [];
  const mw = {
    gMessageURI: "mid:1",
    document: { getElementById: id => (id == "darkReaderToggle" ? (ohneKasten ? null : { addEventListener() {} }) : id == "messagepanebox" ? box : id == "disableDarkReader" ? live : null), l10n: null },
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    MutationObserver: class { observe() {} takeRecords() { return []; } disconnect() {} },
    adaptMessageForDarkMode() {
      if (fehler) {
        throw new Error("Umfärbung kaputt");
      }
    },
    preferenceObserver: { observe: (...a) => aufrufe.push(a) },
    getMessagePaneBrowser: () => ({ contentDocument: mdoc, focus() {} }),
    requestAnimationFrame: fn => fn(),
    addEventListener() {},
  };
  return { mw, mdoc, box, aufrufe };
}

test("Hell/dunkel: fehlt der Schalter-Kasten, wird nichts eingehängt (N2)", () => {
  const { mw } = fenster({ ohneKasten: true });
  const restorers = [];
  hookDarkSwitch(mw, restorers);
  assert.equal(restorers.length, 0);
  assert.equal(mw.__mcDarkSwitch, undefined);
});

test("Hell/dunkel: wirft die Umfärbung beim Wechsel auf dunkel, läuft syncLight trotzdem (N1)", () => {
  const { mw, box } = fenster({ fehler: true });
  hookDarkSwitch(mw, []);
  box.licht = "unberührt";
  mw.preferenceObserver.observe({}, "nsPref:changed", "mail.dark-reader.enabled");
  assert.notEqual(box.licht, "unberührt");
});

test("Hell/dunkel: wirft das Zurückgeben beim Wechsel auf hell, läuft syncLight und danach Thunderbirds Weg (N1)", () => {
  const { prefs, hookDarkSwitch: hook } = lade({ prefs: { "mail.dark-reader.enabled": true } });
  const { mw, mdoc, box, aufrufe } = fenster();
  hook(mw, []);
  mw.__mcDarkSwitch.adapt(mw.getMessagePaneBrowser());
  mw.__mcDarkSwitch.kept.set(mdoc, {}); // kaputter Merker: Zurückgeben wirft
  prefs.set("mail.dark-reader.enabled", false);
  box.licht = "unberührt";
  mw.preferenceObserver.observe({}, "nsPref:changed", "mail.dark-reader.enabled");
  assert.notEqual(box.licht, "unberührt");
  assert.equal(aufrufe.length, 1);
});

test("Hell/dunkel: Rand der Unterhaltung kennt die Grenze zwischen dunklem Kopf und heller Mail", () => {
  const l = (a, b) => { const r = lightEdge(a, b); return r && [r.cut, r.side]; };
  assert.deepEqual(l(-200, 400), [26, "oben"]); // ganz über der hellen Mail: ganzer Rand weiß
  assert.deepEqual(l(0, 26), [26, "oben"]);
  assert.deepEqual(l(10.126, 400), [10.13, "unten"]); // Kopf noch 10 px unter der Kante, darunter die helle Mail
  assert.deepEqual(l(-200, 12), [12, "oben"]); // Ende der hellen Mail, darunter der nächste Kopf
  assert.equal(l(26, 400), null);
  assert.equal(l(-200, 0), null);
  assert.equal(l(5, 5), null); // leere Mail
});
