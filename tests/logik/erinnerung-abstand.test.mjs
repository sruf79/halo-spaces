// Aufgaben, Info-Spalte: Erinnerung „nachher“ stand als „vorher“
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Erinnerung: Vorzeichen bestimmt vorher/nachher, 0 ist zum Zeitpunkt", () => {
  const { reminderOffsetText: t } = lade();
  assert.equal(t(900), "15 minutes after");
  assert.equal(t(-900), "15 minutes before");
  assert.equal(t(0), "At time");
  assert.equal(t(3600), "1 hour after");
  assert.equal(t(-86400), "1 day before");
  assert.equal(t(2 * 86400), "2 days after");
});

test("Erinnerung: deutsch „nachher“ und „vorher“", () => {
  const { reminderOffsetText: t } = lade({ locale: "de-DE" });
  assert.equal(t(900), "15 Minuten nachher");
  assert.equal(t(-900), "15 Minuten vorher");
});
