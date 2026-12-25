// Suche: „N results“ zieht ausgeblendete Kopien derselben Mail ab (hiddenCopyCount in oberflaeche.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { hiddenCopyCount } = lade();
const DUMMY = 0x20000000;

function ansicht(zeilen) {
  return {
    sortType: 1, sortOrder: 1, viewFlags: 1,
    get rowCount() {
      return zeilen.length;
    },
    getLevel: i => zeilen[i].level ?? 0,
    getFlagsAt: i => (zeilen[i].dummy ? DUMMY : 0),
    getMsgHdrAt: i => ({ messageId: zeilen[i].id }),
  };
}

test("Suche: zwei Zeilen mit gleicher Message-ID ergeben eine Kopie, verschiedene keine", () => {
  assert.equal(hiddenCopyCount(ansicht([{ id: "a" }, { id: "a" }]), 2), 1);
  assert.equal(hiddenCopyCount(ansicht([{ id: "a" }, { id: "b" }]), 2), 0);
});

test("Suche: Gruppenköpfe zählen nie als Kopie", () => {
  const v = ansicht([{ id: "g", dummy: true }, { id: "a" }, { id: "g", dummy: true }, { id: "b" }]);
  assert.equal(hiddenCopyCount(v, 4), 0);
});

test("Suche: über 5000 Zeilen und ohne Ansicht bleibt die rohe Zahl", () => {
  assert.equal(hiddenCopyCount(ansicht([{ id: "a" }, { id: "a" }]), 5001), 0);
  assert.equal(hiddenCopyCount(null, 3), 0);
});
