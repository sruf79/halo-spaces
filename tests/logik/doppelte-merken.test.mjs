// Mailliste: Doppelte und neueste Mail einer zugeklappten Unterhaltung je Unterhaltung gemerkt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { isDuplicateAt, latestInThread } = lade();
const DUMMY = 0x20000000;

// Zeilen: { id, level, dummy }; zählt die Abfragen an der Ansicht
function ansicht(zeilen) {
  const v = {
    zeilen, abfragen: 0, sortType: 1, sortOrder: 1, viewFlags: 1,
    get rowCount() {
      return this.zeilen.length;
    },
    getLevel(i) {
      v.abfragen++;
      return v.zeilen[i].level;
    },
    getFlagsAt(i) {
      v.abfragen++;
      return v.zeilen[i].dummy ? DUMMY : 0;
    },
    getMsgHdrAt(i) {
      v.abfragen++;
      return { messageId: v.zeilen[i].id };
    },
  };
  return v;
}

// alter Ablauf (vor der Merkliste) als Vergleich
function alt(view, index) {
  let hdr, top;
  try {
    top = !view?.getLevel(index);
    hdr = view.getMsgHdrAt(index);
  } catch {
    return false;
  }
  const dummy = i => !!(view.getFlagsAt(i) & DUMMY);
  if (!hdr?.messageId || index < 1 || dummy(index)) {
    return false;
  }
  for (let i = index - 1; i >= 0 && index - i <= 500; i--) {
    if (dummy(i)) {
      return false;
    }
    const root = !view.getLevel(i);
    if ((!top || root) && view.getMsgHdrAt(i)?.messageId == hdr.messageId) {
      return true;
    }
    if (root) {
      return false;
    }
  }
  return false;
}

// zufällige Liste mit Gruppenüberschriften, Unterhaltungen (auch über 500 Zeilen) und Kopien
function zufall(seed) {
  let s = seed;
  const r = n => ((s = (s * 1103515245 + 12345) % 2147483648) % n);
  const zeilen = [];
  while (zeilen.length < 1500) {
    if (!r(15)) {
      zeilen.push({ id: "g", level: 0, dummy: true });
    }
    const lang = r(20) ? 1 + r(8) : 520 + r(200);
    zeilen.push({ id: `m${r(40)}`, level: r(10) ? 0 : 1 });
    for (let k = 1; k < lang; k++) {
      zeilen.push({ id: r(4) ? `m${r(40)}` : "", level: 1 + r(3) });
    }
  }
  return zeilen;
}

test("Doppelte mit Merkliste: dieselben Karten ausgeblendet wie vorher (zufällige Listen mit Gruppen, langen Unterhaltungen und Kopien)", () => {
  for (const seed of [1, 7, 42, 2026]) {
    const v = ansicht(zufall(seed));
    const memo = new WeakMap();
    for (let i = 0; i < v.rowCount; i++) {
      assert.equal(isDuplicateAt(v, i, memo), alt(v, i), `Zeile ${i} (seed ${seed})`);
    }
    // Rückwärts (Scrollen nach oben) mit frischer Merkliste
    const memo2 = new WeakMap();
    for (let i = v.rowCount - 1; i >= 0; i--) {
      assert.equal(isDuplicateAt(v, i, memo2), alt(v, i), `rückwärts Zeile ${i} (seed ${seed})`);
    }
  }
});

test("Doppelte: 50 Karten einer aufgeklappten Unterhaltung mit 300 Mails lesen die Unterhaltung einmal statt je Karte bis zu ihrem Anfang", () => {
  const zeilen = [{ id: "a", level: 0 }];
  for (let k = 1; k < 300; k++) {
    zeilen.push({ id: k % 97 ? `m${k}` : "a", level: 1 });
  }
  zeilen.push({ id: "z", level: 0 });
  const v = ansicht(zeilen);
  const memo = new WeakMap();
  for (let i = 200; i < 250; i++) {
    isDuplicateAt(v, i, memo);
  }
  const mit = v.abfragen;
  v.abfragen = 0;
  for (let i = 200; i < 250; i++) {
    alt(v, i);
  }
  const ohne = v.abfragen;
  assert.ok(mit <= 300 * 3 + 50 * 5, `Abfragen mit Merkliste: ${mit}`);
  assert.ok(mit * 10 < ohne, `mit ${mit}, ohne ${ohne}`);
});

test("Doppelte: geänderte Zeilenzahl oder umsortierte Zeilen werden neu gelesen", () => {
  const zeilen = [{ id: "a", level: 0 }, { id: "b", level: 1 }, { id: "c", level: 1 }, { id: "b", level: 1 }];
  const v = ansicht(zeilen);
  const memo = new WeakMap();
  assert.equal(isDuplicateAt(v, 3, memo), true);
  // neue Mail in der Unterhaltung: Zeilenzahl ändert sich
  v.zeilen = [{ id: "a", level: 0 }, { id: "b", level: 1 }, { id: "c", level: 1 }, { id: "d", level: 1 }, { id: "b", level: 1 }];
  assert.equal(isDuplicateAt(v, 3, memo), false);
  assert.equal(isDuplicateAt(v, 4, memo), true);
  // gleiche Zeilenzahl, andere Reihenfolge
  v.zeilen = [{ id: "a", level: 0 }, { id: "c", level: 1 }, { id: "d", level: 1 }, { id: "b", level: 1 }, { id: "x", level: 1 }];
  assert.equal(isDuplicateAt(v, 3, memo), false);
  assert.equal(isDuplicateAt(v, 4, memo), false);
});

test("Zugeklappte Unterhaltung: neueste Mail gemerkt, neu gesucht bei anderer Zahl der Mails oder anderer Zeile", () => {
  let gelesen = 0;
  const kinder = Array.from({ length: 300 }, (_, k) => ({ messageId: `m${k}`, date: k == 123 ? 9999 : k }));
  const thread = {
    get numChildren() {
      return kinder.length;
    },
    getChildHdrAt(i) {
      gelesen++;
      return kinder[i];
    },
  };
  const v = { rowCount: 10, sortType: 1, sortOrder: 1, viewFlags: 1, getThreadContainingIndex: () => thread };
  const memo = new WeakMap();
  const erste = kinder[0];
  for (let n = 0; n < 50; n++) {
    assert.equal(latestInThread(v, 4, erste, memo).messageId, "m123");
  }
  assert.equal(gelesen, 300);
  kinder.push({ messageId: "neu", date: 20000 });
  assert.equal(latestInThread(v, 4, erste, memo).messageId, "neu");
  assert.equal(latestInThread(v, 4, { messageId: "andere", date: 0 }, memo).messageId, "neu");
  assert.equal(gelesen, 300 + 301 * 2);
  // ohne Merkliste wie vorher
  assert.equal(latestInThread(v, 4, erste, null).messageId, "neu");
});

test("Doppelte: verschwundene frühere Kopie bei gleicher Zeilenzahl und gleichem Anfang blendet die verbliebene Kopie nicht aus", () => {
  const v = ansicht([{ id: "r", level: 0 }, { id: "x", level: 1 }, { id: "b", level: 1 }, { id: "x", level: 1 }]);
  const memo = new WeakMap();
  assert.equal(isDuplicateAt(v, 3, memo), true);
  // erste Kopie gelöscht, neue Antwort vor der zweiten Kopie: Zeilenzahl, Anfang und Zeile 3 gleich
  v.zeilen = [{ id: "r", level: 0 }, { id: "b", level: 1 }, { id: "neu", level: 1 }, { id: "x", level: 1 }];
  assert.equal(isDuplicateAt(v, 3, memo), false);
  assert.equal(isDuplicateAt(v, 2, memo), false);
});
