// Beschriftungen vor Feldern ohne Doppelpunkt (fixFieldColons): auch Firefox’ Felder moz-input-password und
// moz-input-text, die ihre Beschriftung selbst tragen (Hauptpasswort-Dialog)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const { context } = lade();
const [colonLabelText, isFieldLabel, fixFieldColons] = ["colonLabelText", "isFieldLabel", "fixFieldColons"].map(n => vm.runInContext(n, context));
const seite = (...k) => {
  const win = fenster({ getComputedStyle: () => ({ display: "block" }), CSS: { escape: s => s } });
  win.document.body.append(...k.map(f => f(win.document)));
  return win.document;
};

test("Feldbezeichnung: woher der Text kommt", () => {
  const { document: d } = fenster();
  const von = (...a) => [...colonLabelText(el(d, ...a))];
  assert.deepEqual(von("moz-input-password", { label: "New password:" }), ["label", "New password:"]);
  assert.deepEqual(von("moz-input-text", { label: "Name:", value: "anna" }), ["label", "Name:"], "nicht der eingetippte Wert");
  assert.deepEqual(von("moz-input-password"), ["label", null]);
  assert.deepEqual(von("checkbox", { label: "Check:" }), ["label", "Check:"]);
  assert.deepEqual(von("label", { value: "Port:" }), ["value", "Port:"]);
  assert.deepEqual(von("label", {}, "Port:"), ["text", "Port:"]);
  assert.deepEqual([...colonLabelText(el(d, "label", {}, el(d, "b", {}, "Port:")))], [null, null]);
});

test("Feldbezeichnung: Doppelpunkt an Passwort- und Textfeld weg, der eingegebene Wert bleibt, alter Text gemerkt", () => {
  const d = seite(x => el(x, "moz-input-password#pw", { label: "Current password:", value: "geheim:" }), x => el(x, "moz-input-text#t", { label: "Name :" }),
    x => el(x, "moz-input-password#ohne"), x => el(x, "moz-input-text#kein", { label: "Name" }));
  const geaendert = new Map();
  fixFieldColons(d, geaendert);
  const pw = d.getElementById("pw");
  assert.equal(isFieldLabel(pw), true);
  assert.deepEqual([pw.getAttribute("label"), pw.getAttribute("value")], ["Current password", "geheim:"]);
  assert.equal(d.getElementById("t").getAttribute("label"), "Name");
  assert.equal(d.getElementById("ohne").hasAttribute("label"), false);
  assert.deepEqual([...geaendert].map(([e, [art, text]]) => [e.id, art, text]), [["pw", "label", "Current password:"], ["t", "label", "Name :"]]);
  // Text neu gesetzt (Sprachwechsel): wieder ohne, gemerkt bleibt der erste
  pw.setAttribute("label", "Aktuelles Passwort:");
  fixFieldColons(d, geaendert);
  assert.equal(pw.getAttribute("label"), "Aktuelles Passwort");
  assert.equal(geaendert.get(pw)[1], "Current password:");
});

test("Feldbezeichnung: lange Sätze und solche mit Komma behalten ihn, in Menüs und Listen auch", () => {
  const d = seite(x => el(x, "moz-input-text", { label: "Enter the name that other people will see here:" }), x => el(x, "moz-input-text", { label: "Name, first:" }),
    x => el(x, "richlistitem", {}, el(x, "moz-input-text", { label: "Name:" })), x => el(x, "label", {}, "Options:"));
  const geaendert = new Map();
  fixFieldColons(d, geaendert);
  assert.equal(geaendert.size, 0);
});

test("Feldbezeichnung: gewöhnliche Beschriftung nur direkt vor einem Feld", () => {
  const d = seite(x => el(x, "label#a", {}, "Port:"), x => el(x, "input", { type: "text" }), x => el(x, "label#b", {}, "Choose:"), x => el(x, "input", { type: "checkbox" }),
    x => el(x, "label#c", { value: "Server:", control: "ziel" }), x => el(x, "div", {}, el(x, "input#ziel")));
  fixFieldColons(d, new Map());
  assert.deepEqual([d.getElementById("a").textContent, d.getElementById("b").textContent, d.getElementById("c").getAttribute("value")], ["Port", "Choose:", "Server"]);
});
