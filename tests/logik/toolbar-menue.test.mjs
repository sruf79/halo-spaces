// Rechtsklick auf die freie Fläche der Toolbar öffnet ihr Menü „Customize Toolbar…“
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const n = (tag, extra = {}) => ({ tag, id: "", cls: [], role: null, editable: false, parentId: "", ...extra });

test("Toolbar-Menü: freie Fläche der Zeile, der Leiste und zwischen den Knöpfen gilt als frei", () => {
  const { toolbarFreiflaeche } = lade();
  assert.equal(toolbarFreiflaeche([]), true); // die Zeile selbst
  assert.equal(toolbarFreiflaeche([n("div", { id: "unifiedToolbar" })]), true);
  assert.equal(toolbarFreiflaeche([n("ul", { id: "unifiedToolbarContent" }), n("div", { id: "unifiedToolbar" })]), true);
  assert.equal(toolbarFreiflaeche([n("div", { id: "mcListHeader" })]), true);
  assert.equal(toolbarFreiflaeche([n("div", { id: "mcWebBand" })]), true);
});

test("Toolbar-Menü: Knöpfe, Suchfeld, Titel und Fensterknöpfe behalten ihr eigenes Verhalten", () => {
  const { toolbarFreiflaeche } = lade();
  const leiste = [n("ul", { id: "unifiedToolbarContent" }), n("div", { id: "unifiedToolbar" })];
  // Knöpfe der Toolbar bedient Thunderbird selbst
  assert.equal(toolbarFreiflaeche([n("span"), n("button"), n("li", { parentId: "unifiedToolbarContent" }), ...leiste]), false);
  assert.equal(toolbarFreiflaeche([n("li", { parentId: "unifiedToolbarContent" }), ...leiste]), false);
  assert.equal(toolbarFreiflaeche([n("input"), n("global-search-bar")]), false);
  assert.equal(toolbarFreiflaeche([n("div", { editable: true })]), false);
  assert.equal(toolbarFreiflaeche([n("img", { role: "button", id: "addons-notification-icon" }), n("div", { id: "notification-popup-box" })]), false);
  // Filter, Titel und Zahl im Listenkopf, Name der Seite, „Today“
  assert.equal(toolbarFreiflaeche([n("button", { cls: ["mc-lh-filter"] }), n("div", { cls: ["mc-lh-tools"] }), n("div", { id: "mcListHeader" })]), false);
  assert.equal(toolbarFreiflaeche([n("div", { cls: ["mc-lh-title"] }), n("div", { cls: ["mc-lh-text"] }), n("div", { id: "mcListHeader" })]), false);
  assert.equal(toolbarFreiflaeche([n("span"), n("div", { id: "mcWebBand" })]), false);
  assert.equal(toolbarFreiflaeche([n("span", { cls: ["mc-tt-text"] }), n("div", { id: "mcTodayTitle" })]), false);
  // Fensterknöpfe unter Windows und Linux, ≡ und „+“
  assert.equal(toolbarFreiflaeche([n("toolbarbutton", { cls: ["titlebar-close"] }), n("div", { cls: ["titlebar-buttonbox-container"] })]), false);
  assert.equal(toolbarFreiflaeche([n("div", { cls: ["titlebar-buttonbox-container"] })]), false);
  assert.equal(toolbarFreiflaeche([n("toolbarbutton", { id: "button-appmenu" })]), false);
});
