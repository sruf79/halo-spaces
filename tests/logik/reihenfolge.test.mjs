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
