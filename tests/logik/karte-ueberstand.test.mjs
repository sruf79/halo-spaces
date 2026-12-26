// Zielhöhe einer Konversationskarte mit Überstand (Inhalt ragt unten über seinen Kasten): der gemerkte Überstand zählt
// nicht doppelt, wenn die Höhe aus scrollHeight kommt (nachladendes Bild), und gilt bei anderer Breite nicht mehr
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { cardFitHeight, cardViewCurrent, cardRestHeight } = lade();

test("Karte: ohne Überlauf zählt der Inhalt plus gemerkter Überstand (gleiche Breite)", () => {
  const r = cardFitHeight({ rest: 100, scrollH: 214, clientH: 214, content: 200, ueberstand: 14, breite: 600, breiteVorher: 600 });
  assert.deepEqual({ ...r }, { height: 316, ueberstand: 14 });
});

test("Karte: nachladendes Bild – Höhe aus scrollHeight enthält den Überstand schon, er kommt nicht noch einmal dazu", () => {
  // Bild 50 px: Inhalt 250, Überstand 14 ragt darüber hinaus, sichtbar sind noch 214
  const r = cardFitHeight({ rest: 100, scrollH: 264, clientH: 214, content: 250, ueberstand: 14, breite: 600, breiteVorher: 600 });
  assert.deepEqual({ ...r }, { height: 366, ueberstand: 14 });
  // nächste Messung ohne Überlauf: dieselbe Höhe, die Karte springt nicht
  const n = cardFitHeight({ rest: 100, scrollH: 364, clientH: 364, content: 250, ueberstand: r.ueberstand, breite: 600, breiteVorher: 600 });
  assert.equal(n.height, r.height);
});

test("Karte: andere Breite setzt den gemerkten Überstand zurück (kein Leerraum nach breiterem Fenster)", () => {
  const r = cardFitHeight({ rest: 100, scrollH: 250, clientH: 250, content: 200, ueberstand: 50, breite: 900, breiteVorher: 500 });
  assert.deepEqual({ ...r }, { height: 302, ueberstand: 0 });
});

test("Karte: Überlauf bei Zoom – Überstand in Pixeln der Karte, nie negativ", () => {
  const r = cardFitHeight({ rest: 10, scrollH: 120, clientH: 100, content: 110, zoom: 1.5, ueberstand: 0, breite: 400, breiteVorher: 400 });
  assert.deepEqual({ ...r }, { height: 192, ueberstand: 15 });
  const g = cardFitHeight({ rest: 10, scrollH: 120, clientH: 100, content: 130, ueberstand: 7, breite: 400, breiteVorher: 400 });
  assert.deepEqual({ ...g }, { height: 149, ueberstand: 7 });
});

test("Karte: erste Messung ohne gemerkte Werte", () => {
  const r = cardFitHeight({ rest: 40, scrollH: 80, clientH: 80, content: 60 });
  assert.deepEqual({ ...r }, { height: 102, ueberstand: 0 });
});

// Nachprüfen nur bei aktuellem Maß: unmittelbar nach dem Setzen einer neuen Höhe hat der Mailtext noch die alte, niedrige
// Ansicht; deren scrollMaxY zählte sonst als Überstand und blieb als Leerraum (gemessen unter Linux: die Karte war um
// genau den Zuwachs des Inhalts zu hoch, und beim Vergrößern wurde sie kleiner, weil die andere Breite ihn freigab)
test("Karte: Maß gilt erst, wenn die neue Höhe bei about:message und beim Mailtext angekommen ist", () => {
  // Höhe eben von 160 auf 330 gesetzt, about:message noch 160 hoch
  assert.equal(cardViewCurrent({ browserH: 330, cardViewH: 160, paneH: 60, textViewH: 60 }), false);
  // about:message schon 330, der Mailtext-Browser darin 230, die Ansicht des Mailtexts noch 60
  assert.equal(cardViewCurrent({ browserH: 330, cardViewH: 330, paneH: 230, textViewH: 60 }), false);
  // alles angekommen
  assert.equal(cardViewCurrent({ browserH: 330, cardViewH: 330, paneH: 230, textViewH: 230 }), true);
  // bei Zoom: Ansicht des Mailtexts in dessen Pixeln, Rundung bis eine Stufe
  assert.equal(cardViewCurrent({ browserH: 330.4, cardViewH: 330, paneH: 230, textViewH: 153, zoom: 1.5 }), true);
  assert.equal(cardViewCurrent({ browserH: 330, cardViewH: 330, paneH: 230, textViewH: 120, zoom: 1.5 }), false);
});

// Nachprüfen nach einem breiteren Fenster: der gemerkte Überstand gilt bei der neuen Breite nicht, die Zielhöhe aus
// cardFitHeight ist zu klein, und der Mailtext meldet beim aktuellen Maß noch rest2 zu scrollen. Die Karte wächst dann
// auf dieselbe Höhe wie bei einem Überlauf (2 px Luft unter dem Inhalt), nicht nur um rest2 (gemessen unter Linux: Text
// stieß bei breitem Fenster unten an die Kante, leer 0 statt 2), und bleibt bei der nächsten Messung so
test("Karte: Nachprüfen nach breiterem Fenster behält die 2 px Luft und bleibt stabil", () => {
  // Inhalt bis 200, Text ragt bis 260 aus seinem Kasten (Überstand 60); schmal war die Karte höher
  const plan = cardFitHeight({ rest: 100, scrollH: 380, clientH: 380, content: 200, ueberstand: 120, breite: 848, breiteVorher: 448 });
  assert.deepEqual({ ...plan }, { height: 302, ueberstand: 0 });
  // Höhe 302 angekommen: sichtbar 202, Inhalt bis 260 → noch 58 zu scrollen
  const nach = cardRestHeight({ height: plan.height, rest2: 58, rest: 100, scrollH: 260, content: 200, ueberstand: plan.ueberstand });
  // wie ein Überlauf in cardFitHeight bei derselben Messung
  const ueberlauf = cardFitHeight({ rest: 100, scrollH: 260, clientH: 202, content: 200, breite: 848, breiteVorher: 848 });
  assert.equal(nach.height, ueberlauf.height);
  assert.equal(nach.height - 100 - 260, 2);
  // nächste Messung ohne Überlauf bei gleicher Breite: dieselbe Höhe
  const weiter = cardFitHeight({ rest: 100, scrollH: 262, clientH: 262, content: 200, ueberstand: nach.ueberstand, breite: 848, breiteVorher: 848 });
  assert.equal(weiter.height, nach.height);
});

test("Karte: Nachprüfen bei Zoom und nie kleiner als um rest2 gewachsen", () => {
  const z = cardRestHeight({ height: 150, rest2: 15, rest: 10, scrollH: 110, content: 100, zoom: 1.5, ueberstand: 0 });
  assert.deepEqual({ ...z }, { height: 177, ueberstand: 15 });
  const g = cardRestHeight({ height: 400, rest2: 5, rest: 100, scrollH: 260, content: 200, ueberstand: 98 });
  assert.deepEqual({ ...g }, { height: 405, ueberstand: 103 });
});
