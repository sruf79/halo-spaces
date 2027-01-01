// Einstellungen und Dialoge: Doppelpunkte hinter Beschriftungen, Menü der Add-on-Karten, Regel-Listen, kleine Haken
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context } = lade();
const run = code => vm.runInContext(code, context);

test("isShortLabel: ohne Komma und höchstens acht Wörter", () => {
  const kurz = run("isShortLabel");
  assert.equal(kurz("Filter name"), true);
  assert.equal(kurz("a b c d e f g h"), true);
  assert.equal(kurz("a b c d e f g h i"), false);
  assert.equal(kurz("Yes, do it"), false);
  assert.equal(kurz(""), false);
});

test("colonLabelText: wo der Text steht (label, value, Inhalt), bei Kindern nirgends", () => {
  const e = (localName, attrs = {}, extra = {}) => ({ localName, getAttribute: k => attrs[k] ?? null, hasAttribute: k => k in attrs,
    childElementCount: 0, textContent: "T:", ...extra });
  const t = x => [...context.colonLabelText(x)];
  assert.deepEqual(t(e("moz-input-text", { label: "A:" })), ["label", "A:"]);
  assert.deepEqual(t(e("checkbox", { label: "B:" })), ["label", "B:"]);
  assert.deepEqual(t(e("label", { value: "C:" })), ["value", "C:"]);
  assert.deepEqual(t(e("label")), ["text", "T:"]);
  assert.deepEqual(t(e("label", {}, { childElementCount: 1 })), [null, null]);
});

// Dialog mit Meldungstext vor einem Eingabefeld
function rueckfrage(text, { loginLabel = "", versteckt = false } = {}) {
  const body = { textContent: text, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
  const byId = { infoBody: body, loginContainer: { hidden: versteckt }, loginLabel: { getAttribute: () => loginLabel } };
  return { body, doc: { documentElement: { id: "commonDialogWindow" }, getElementById: id => byId[id] } };
}

test("fixFieldColons in Rückfragen: nur der kurze Meldungstext vor dem Feld verliert den Doppelpunkt", () => {
  const gut = rueckfrage("New folder name :"), changed = new Map();
  context.fixFieldColons(gut.doc, changed);
  assert.equal(gut.body.textContent, "New folder name");
  assert.equal(gut.body.attrs["mc-field-label"], "");
  assert.deepEqual([...changed.get(gut.body)], ["text", "New folder name :"]);
  for (const x of [rueckfrage("Please note, enter a name:"), rueckfrage("Are you sure?"), rueckfrage("Name:", { versteckt: true }),
    rueckfrage("Name:", { loginLabel: "User" })]) {
    const vorher = x.body.textContent;
    context.fixFieldColons(x.doc, new Map());
    assert.equal(x.body.textContent, vorher);
  }
});

test("hookFieldColons und restoreFieldColons: einmal je Fenster, der Abbau setzt den alten Text zurück", () => {
  const x = rueckfrage("Name:");
  let beobachtet = 0, getrennt = 0;
  const win = {
    document: x.doc, addEventListener() {}, setTimeout: f => f(),
    MutationObserver: class { observe() { beobachtet++; } disconnect() { getrennt++; } },
  };
  context.hookFieldColons(win);
  context.hookFieldColons(win);
  assert.equal(x.body.textContent, "Name");
  assert.equal(beobachtet, 1);
  context.restoreFieldColons();
  assert.equal(x.body.textContent, "Name:");
  assert.equal(getrennt, 1);
  assert.equal("__mcFieldColons" in x.doc, false);
});

const hr = () => ({ localName: "hr" });
const punkt = action => ({ localName: "panel-item", getAttribute: () => action });
function menue(...kinder) {
  return {
    children: kinder,
    append(...x) { this.children = [...this.children.filter(c => !x.includes(c)), ...x]; },
  };
}
const folge = m => m.children.map(c => (c.localName == "hr" ? "-" : c.getAttribute()));

test("orderAddonMenu: „Remove“ ans Ende hinter eine Trennlinie, Unbekanntes davor", () => {
  const m = menue(punkt("remove"), punkt("install-update"), hr(), punkt("preferences"), punkt("expand"), punkt("neu"), hr(), punkt("report"));
  assert.equal(context.orderAddonMenu(m), true);
  assert.deepEqual(folge(m), ["install-update", "preferences", "expand", "-", "report", "neu", "-", "remove"]);
  const ohne = menue(punkt("preferences"), hr(), hr());
  assert.equal(context.orderAddonMenu(ohne), false);
  const eineLinie = menue(punkt("remove"), hr(), punkt("preferences"));
  assert.equal(context.orderAddonMenu(eineLinie), false);
  assert.deepEqual(folge(eineLinie), ["remove", "-", "preferences"]);
});

test("ruleLists: nur Server mit Filtern, in Kontenreihenfolge; ein Fehler lässt die übrigen stehen", () => {
  const server = (name, can = true, list = () => name) => ({ prettyName: name, canHaveFilters: can, rootFolder: { getEditableFilterList: list } });
  context.MailServices = { accounts: { accounts: [
    { incomingServer: server("a") }, { incomingServer: null }, { incomingServer: server("b", false) },
    { incomingServer: server("c", true, () => { throw new Error("kaputt"); }) }, { incomingServer: server("d") },
  ] } };
  assert.deepEqual([...context.ruleLists()].map(x => x.list), ["a", "d"]);
});

test("ownedElement: eigenes Element bleibt, das einer älteren Fassung wird entfernt", () => {
  const eigen = { __mcOwner: run("HOOK_OWNER") }, alt = { __mcOwner: {}, weg: false, remove() { this.weg = true; } };
  const doc = x => ({ getElementById: () => x });
  assert.equal(context.ownedElement(doc(eigen), "i"), eigen);
  assert.equal(context.ownedElement(doc(alt), "i"), null);
  assert.equal(alt.weg, true);
  assert.equal(context.ownedElement(doc(null), "i"), null);
});

test("hookPrefKeyboardScroll: Klick auf freie Fläche holt den Fokus, Klick auf Bedienelemente nicht; Abbau", () => {
  const attrs = {}, lauscher = {};
  let fokus = 0;
  const box = {
    hasAttribute: k => k in attrs, setAttribute: (k, v) => (attrs[k] = v), removeAttribute: k => delete attrs[k],
    contains: t => t.drin, focus: () => fokus++,
  };
  const doc = { getElementById: () => box, addEventListener: (t, f) => (lauscher[t] = f), removeEventListener: t => delete lauscher[t] };
  const restorers = [];
  context.hookPrefKeyboardScroll({ document: doc }, restorers);
  context.hookPrefKeyboardScroll({ document: doc }, restorers);
  assert.equal(restorers.length, 1);
  assert.equal(attrs.tabindex, "-1");
  const klick = (drin, bedien, button = 0) => lauscher.mousedown({ button, target: { drin, closest: () => bedien } });
  klick(true, null);
  klick(true, {});
  klick(false, null);
  klick(true, null, 2);
  assert.equal(fokus, 1);
  restorers[0]();
  assert.equal("tabindex" in attrs, false);
  assert.equal(lauscher.mousedown, undefined);
});

test("hookPrefLabelColons: nur die zwei Beschriftungen ohne Doppelpunkt, ohne sie bleibt die Seite ungehängt", () => {
  let wert = "Select view style :";
  const label = { getAttribute: () => wert, setAttribute: (k, v) => (wert = v) };
  const cw = { document: { querySelectorAll: () => [label] }, MutationObserver: class { observe() {} disconnect() {} } };
  context.hookPrefLabelColons(cw, []);
  assert.equal(wert, "Select view style");
  const leer = { document: { querySelectorAll: () => [] } };
  context.hookPrefLabelColons(leer, []);
  assert.equal("__mcLabelColons" in leer.document, false);
});

// Beschriftung vor Feld, Liste oder Text: `felder` sagt, welches Element ein Feld ist
function seite() {
  const byId = {}, doc = {
    documentElement: { id: "" }, getElementById: id => byId[id] || null, querySelector: () => null,
    defaultView: { CSS: { escape: s => s }, getComputedStyle: e => ({ display: e.display || "block" }) },
  };
  const el = (localName, extra = {}) => {
    const attrs = extra.attrs || {};
    const e = {
      localName, ownerDocument: doc, hidden: false, childElementCount: 0, textContent: "", nextElementSibling: null, firstElementChild: null,
      parentElement: { localName: "vbox", closest: () => null }, feld: false, attrs,
      getAttribute: k => attrs[k] ?? null, hasAttribute: k => k in attrs, setAttribute: (k, v) => (attrs[k] = v),
      matches() { return this.feld; }, closest: () => null, ...extra,
    };
    if (e.id) byId[e.id] = e;
    return e;
  };
  return { doc, el };
}

test("isFieldLabel: Feld daneben, über control/for, in der Zeile darunter; sonst ein einleitender Satz", () => {
  const { el } = seite();
  const feld = () => el("input", { feld: true });
  assert.equal(context.isFieldLabel(el("label", { nextElementSibling: feld() })), true);
  // Verstecktes dazwischen zählt nicht
  assert.equal(context.isFieldLabel(el("label", { nextElementSibling: el("x", { hidden: true, nextElementSibling: feld() }) })), true);
  assert.equal(context.isFieldLabel(el("label", { nextElementSibling: el("hbox", { firstElementChild: feld() }) })), true);
  assert.equal(context.isFieldLabel(el("label", { nextElementSibling: el("richlistbox") })), false);
  el("input", { id: "ziel", feld: true });
  assert.equal(context.isFieldLabel(el("label", { attrs: { control: "ziel" } })), true);
  assert.equal(context.isFieldLabel(el("label", { attrs: { for: "fehlt" } })), false);
  assert.equal(context.isFieldLabel(el("th", { nextElementSibling: el("td") })), true);
  assert.equal(context.isFieldLabel(el("th", { nextElementSibling: el("th") })), false);
  el("description", { id: "account.name.text" });
  assert.equal(context.isFieldLabel(el("label", { id: "account.name.label" })), true);
  // allein in ihrer hbox, der Nachbar der hbox ist das Feld
  const box = { localName: "hbox", childElementCount: 1, hidden: false, hasAttribute: () => false, nextElementSibling: feld(), ownerDocument: el("x").ownerDocument };
  assert.equal(context.isFieldLabel(el("label", { parentElement: box })), true);
});

test("fixFieldColons: kurze Beschriftungen vor Feldern, Menüs und lange Sätze bleiben", () => {
  const { doc, el } = seite();
  const feld = () => el("input", { feld: true });
  const wert = el("label", { attrs: { value: "Width:" }, nextElementSibling: feld() });
  const text = el("label", { textContent: "Location :", nextElementSibling: feld() });
  const satz = el("label", { textContent: "If it matches, do this:", nextElementSibling: feld() });
  const menu = el("label", { textContent: "Sort:", nextElementSibling: feld(), closest: () => ({}) });
  doc.querySelectorAll = () => [wert, text, satz, menu];
  const changed = new Map();
  context.fixFieldColons(doc, changed);
  assert.equal(wert.attrs.value, "Width");
  assert.equal(text.textContent, "Location");
  assert.equal(satz.textContent, "If it matches, do this:");
  assert.equal(menu.textContent, "Sort:");
  assert.equal(changed.size, 2);
  context.fixFieldColons(doc, changed);
  assert.equal(changed.size, 2);
});

test("isFieldLabel: die Eingabefelder mit eigener Beschriftung und ein Feld, das sich auf sie bezieht", () => {
  const { doc, el } = seite();
  assert.equal(context.isFieldLabel(el("moz-input-text")), true);
  assert.equal(context.isFieldLabel(el("moz-input-password")), true);
  let gefragt, bezogen = null;
  doc.querySelector = s => ((gefragt = s), bezogen);
  const name = el("label", { id: "alt" });
  assert.equal(context.isFieldLabel(name), false);
  bezogen = el("input", { feld: true });
  assert.equal(context.isFieldLabel(name), true);
  assert.equal(gefragt, '[aria-labelledby~="alt"]');
});

test("fixFieldColons: ein übersprungenes Element beendet den Durchgang nicht; Abbau setzt auch Attribute zurück", () => {
  const { doc, el } = seite();
  const feld = () => el("input", { feld: true });
  const imMenue = el("label", { textContent: "A:", nextElementSibling: feld(), closest: () => ({}) });
  const ohneDoppelpunkt = el("label", { textContent: "B", nextElementSibling: feld() });
  const ohneFeld = el("label", { textContent: "C:" });
  const gut = el("label", { attrs: { value: "D:" }, nextElementSibling: feld() });
  doc.querySelectorAll = () => [imMenue, ohneDoppelpunkt, ohneFeld, gut];
  doc.documentElement = { id: "" };
  const win = { document: doc, addEventListener() {}, MutationObserver: class { observe() {} disconnect() {} } };
  context.hookFieldColons(win);
  assert.equal(gut.attrs.value, "D");
  context.restoreFieldColons();
  assert.equal(gut.attrs.value, "D:");
});

test("hookFieldColons: viele Änderungen ergeben einen Lauf, danach wieder; Fensterschluss vergisst das Fenster", () => {
  const x = rueckfrage("Name:");
  const zeitgeber = [], lauscher = {};
  let melde, optionen, getrennt = 0;
  const win = {
    document: x.doc, addEventListener: (t, f) => (lauscher[t] = f), setTimeout: f => zeitgeber.push(f),
    MutationObserver: class {
      constructor(f) { melde = f; }
      observe(el, o) { optionen = o; }
      disconnect() { getrennt++; }
    },
  };
  context.hookFieldColons(win);
  assert.deepEqual([optionen.subtree, optionen.childList, optionen.characterData, optionen.attributes], [true, true, true, true]);
  melde();
  melde();
  assert.equal(zeitgeber.length, 1);
  x.body.textContent = "Neu:";
  zeitgeber.pop()();
  assert.equal(x.body.textContent, "Neu");
  melde();
  assert.equal(zeitgeber.length, 1);
  lauscher.unload();
  assert.equal(getrennt, 1);
  context.restoreFieldColons();
  assert.equal(x.body.textContent, "Neu");
  delete x.doc.__mcFieldColons;
});

test("hookPrefKeyboardScroll: ein vorhandenes tabindex bleibt, der Fokus verschiebt nichts", () => {
  const lauscher = {};
  let entfernt = 0, optionen;
  const box = { hasAttribute: () => true, setAttribute() {}, removeAttribute: () => entfernt++, contains: () => true, focus: o => (optionen = o) };
  const doc = { getElementById: () => box, addEventListener: (t, f) => (lauscher[t] = f), removeEventListener() {} };
  const restorers = [];
  context.hookPrefKeyboardScroll({ document: doc }, restorers);
  lauscher.mousedown({ button: 0, target: {} });
  assert.equal(optionen.preventScroll, true);
  restorers[0]();
  assert.equal(entfernt, 0);
});

test("hookPrefLabelColons: neu gesetzte Werte werden wieder gekürzt, nur einmal gehängt; Abbau übersetzt neu", () => {
  let wert = "Default Threading:";
  const label = { getAttribute: () => wert, setAttribute: (k, v) => (wert = v) };
  const beobachtet = [], restorers = [];
  let melde, getrennt = 0, uebersetzt = null;
  const doc = { querySelectorAll: () => [label], l10n: { translateElements: async e => (uebersetzt = [...e]) } };
  const cw = { document: doc, MutationObserver: class {
    constructor(f) { melde = f; }
    observe(el, o) { beobachtet.push([el, o.attributes]); }
    disconnect() { getrennt++; }
  } };
  context.hookPrefLabelColons(cw, restorers);
  context.hookPrefLabelColons(cw, restorers);
  assert.equal(restorers.length, 1);
  assert.deepEqual(beobachtet, [[label, true]]);
  wert = "Again :";
  melde();
  assert.equal(wert, "Again");
  restorers[0]();
  assert.equal(getrennt, 1);
  assert.equal(uebersetzt[0], label);
  assert.equal("__mcLabelColons" in doc, false);
});
