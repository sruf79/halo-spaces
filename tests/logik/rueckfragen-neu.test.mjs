// Zwei Rückfragen in eigener Funktion: gescheitertes Verschieben mit dem Finger (showTouchMoveError) und Versand einer
// Einladung aus dem Schnellfenster (confirmInvite)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Finger: Meldung am richtigen Fenster mit Ordnernamen, Einzahl und Mehrzahl", async () => {
  const { context } = lade();
  const rufe = [];
  context.Services.prompt = { MODAL_TYPE_WINDOW: 3, asyncAlert: async (...a) => void rufe.push(a) };
  const win = { browsingContext: "bc" };
  await context.showTouchMoveError(win, { prettyName: "Projekte", name: "projects" }, 1);
  await context.showTouchMoveError(win, { name: "Archiv" }, 3);
  assert.deepEqual(rufe, [["bc", 3, "Moving failed", "The message could not be moved to “Projekte”."],
    ["bc", 3, "Moving failed", "The messages could not be moved to “Archiv”."]]);
});

test("Finger: scheitert die Meldung selbst (Fenster zu), steht es im Protokoll statt als offener Fehler", async () => {
  const { context } = lade();
  const protokoll = [];
  context.log = (...a) => protokoll.push(a);
  context.Services.prompt = { asyncAlert: async () => {
    throw new Error("Fenster zu");
  } };
  await context.showTouchMoveError({}, { name: "Archiv" }, 1);
  assert.equal(protokoll.length, 1);
});

test("Einladung: Knöpfe „Send“ (Vorgabe), „Cancel“, „Don’t Send“ in Thunderbirds Reihenfolge, Ergebnis ist die Nummer", async () => {
  const { context, quickInviteAnswer } = lade();
  const P = { BUTTON_POS_0: 1, BUTTON_POS_1: 256, BUTTON_POS_2: 65536, BUTTON_TITLE_IS_STRING: 127, BUTTON_TITLE_CANCEL: 2, BUTTON_POS_0_DEFAULT: 0, MODAL_TYPE_WINDOW: 3 };
  let ruf = null;
  context.Services.prompt = { ...P, asyncConfirmEx: async (...a) => {
    ruf = a;
    return { getProperty: n => (n == "buttonNumClicked" ? 2 : null) };
  } };
  const n = await context.confirmInvite({ browsingContext: { top: "oben" } }, "Send invitation to Anna?", "Anna");
  assert.equal(n, 2);
  assert.deepEqual({ ...quickInviteAnswer(n) }, { save: true, send: false });
  const [bc, art, titel, text, flags, k0, k1, k2] = ruf;
  assert.deepEqual([bc, art, titel, text], ["oben", 3, "Send invitation to Anna?", "Anna"]);
  assert.deepEqual([flags & 255, (flags >> 8) & 255, (flags >> 16) & 255], [127, 2, 127]);
  assert.deepEqual([k0, k1, k2], ["Send", null, "Don’t Send"]);
});
