// Mailliste: erste Zeile der Unterhaltung zu einer Zeile (Tönung der Antworten bei gewählter Unterhaltung)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { conversationRoot } = lade();
// Stufen der Zeilen: Einzelmail, Unterhaltung mit Antworten (auch verschachtelt), Einzelmail
const view = levels => ({ getLevel: i => levels[i] });

test("Unterhaltung: Antworten (auch verschachtelte) gehören zur ersten Zeile ihrer Unterhaltung", () => {
  const v = view([0, 0, 1, 2, 1, 0]);
  assert.equal(conversationRoot(v, 0), 0);
  assert.equal(conversationRoot(v, 1), 1);
  assert.equal(conversationRoot(v, 2), 1);
  assert.equal(conversationRoot(v, 3), 1);
  assert.equal(conversationRoot(v, 4), 1);
  assert.equal(conversationRoot(v, 5), 5);
});

test("Unterhaltung: Zeile, die die Ansicht nicht mehr kennt, ergibt -1", () => {
  const v = { getLevel: () => { throw new Error("NS_MSG_INVALID_DBVIEW_INDEX"); } };
  assert.equal(conversationRoot(v, 3), -1);
});
