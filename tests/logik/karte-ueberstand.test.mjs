// Zielhöhe einer Konversationskarte mit Überstand (Inhalt ragt unten über seinen Kasten): der gemerkte Überstand zählt
// nicht doppelt, wenn die Höhe aus scrollHeight kommt (nachladendes Bild), und gilt bei anderer Breite nicht mehr
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { cardFitHeight, cardViewCurrent } = lade();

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
