// Dauerabfrage nach einem Posteingang (enableUnifiedOnce): der Abstand wächst von 2 s auf höchstens 60 s
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Sammelordner: Abstand der Posteingang-Abfrage 2, 4, 8, 16, 32, dann höchstens 60 Sekunden", () => {
  const { unifiedWait } = lade();
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 40].map(n => unifiedWait(n)), [2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000]);
});
