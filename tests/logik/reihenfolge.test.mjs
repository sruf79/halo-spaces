// Reihenfolge der Bereiche (SpacesOrder, bereiche.js): auch die Einstellungen lassen sich verschieben (Board …O6lJk)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const P = "extensions.mailcards.spacesOrder";
const STD = ["mailButton", "addressBookButton", "calendarButton", "tasksButton", "chatButton", "settingsButton"];

test("SpacesOrder: ohne Wahl die Standardfolge mit den Einstellungen unten", () => {
  const { SpacesOrder } = lade();
  assert.deepEqual([...SpacesOrder.current()], STD);
  assert.equal(SpacesOrder.isCustom(), false);
});

test("SpacesOrder: gespeicherte Folge älterer Fassungen (ohne Einstellungen) lässt die Einstellungen unten", () => {
  const { SpacesOrder } = lade({ prefs: { [P]: "calendarButton,mailButton,addressBookButton,tasksButton,chatButton" } });
  assert.deepEqual([...SpacesOrder.current()], ["calendarButton", "mailButton", "addressBookButton", "tasksButton", "chatButton", "settingsButton"]);
});

test("SpacesOrder: Einstellungen nach oben gespeichert und gelesen; zurück an die Standardstelle löscht die Einstellung", () => {
  const { SpacesOrder, prefs } = lade();
  SpacesOrder.save(["settingsButton", ...STD.slice(0, -1)]);
  assert.equal(prefs.get(P), ["settingsButton", ...STD.slice(0, -1)].join(","));
  assert.equal(SpacesOrder.current()[0], "settingsButton");
  assert.equal(SpacesOrder.isCustom(), true);
  SpacesOrder.save(STD);
  assert.equal(prefs.has(P), false);
});

test("SpacesOrder.visibleButtons: ⌘n zählt nur sichtbare Bereiche (Chat bei „Nothing“ nur per Stilblatt ausgeblendet; Board …UxPXI)", () => {
  const { SpacesOrder } = lade();
  const el = (h, hidden = false) => ({ hidden, getBoundingClientRect: () => ({ height: h }) });
  const alle = { chatButton: el(0), settingsButton: el(30), mailButton: el(30), addressBookButton: el(30), calendarButton: el(30), tasksButton: el(30) };
  const d = { getElementById: id => alle[id] };
  const ids = SpacesOrder.visibleButtons(d);
  assert.equal(ids.length, 5);
  assert.equal(ids[4], d.getElementById("settingsButton"));
  SpacesOrder.save(["settingsButton", "mailButton", "addressBookButton", "calendarButton", "tasksButton", "chatButton"]);
  assert.equal(SpacesOrder.visibleButtons(d)[0], d.getElementById("settingsButton"));
  const e2 = { getElementById: id => (id == "mailButton" ? el(30, true) : el(30)) };
  assert.equal(SpacesOrder.visibleButtons(e2).includes(undefined), false);
  assert.equal(SpacesOrder.visibleButtons(e2).length, 5);
});

test("SpacesOrder.keyButtons: ⌘n überspringt per Stilblatt ausgeblendeten Chat, zählt aber Knöpfe der ausgeblendeten Leiste (Höhe 0) mit (Board …UxPXI)", () => {
  const { SpacesOrder } = lade();
  const el = (display, hidden = false) => ({ hidden, display, getBoundingClientRect: () => ({ height: 0 }) });
  const mk = alle => ({ defaultView: { getComputedStyle: b => ({ display: b.display }) }, getElementById: id => alle[id] });
  const alle = { mailButton: el("flex"), addressBookButton: el("flex"), calendarButton: el("flex"), tasksButton: el("flex"), chatButton: el("none"), settingsButton: el("flex") };
  const d = mk(alle);
  const k = SpacesOrder.keyButtons(d);
  assert.equal(k.length, 5);
  assert.equal(k[4], alle.settingsButton);
  assert.equal(k[2], alle.calendarButton);
  assert.equal(SpacesOrder.keyButtons(mk({ ...alle, mailButton: el("flex", true) })).length, 4);
});
