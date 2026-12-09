// Leertaste in der Mailliste wie Apple Mail: Leseansicht einblenden, blättern, am Ende die nächste neuere Mail
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Leertaste: ausgeblendete Leseansicht zuerst einblenden, dann blättern, am Ende weiter", () => {
  const { spaceAction } = lade();
  assert.equal(spaceAction({ single: true, paneVisible: false, scrollY: 0, scrollMaxY: 900 }), "show");
  assert.equal(spaceAction({ single: true, paneVisible: true, scrollY: 0, scrollMaxY: 900 }), "scroll");
  assert.equal(spaceAction({ single: true, paneVisible: true, scrollY: 899.4, scrollMaxY: 900 }), "next");
  assert.equal(spaceAction({ single: true, paneVisible: true, scrollY: 900, scrollMaxY: 900 }), "next");
  // kurze Mail ohne Bildlauf: gleich weiter
  assert.equal(spaceAction({ single: true, paneVisible: true, scrollY: 0, scrollMaxY: 0 }), "next");
  // keine oder mehrere Mails markiert: Thunderbird überlassen
  assert.equal(spaceAction({ single: false, paneVisible: false, scrollY: 0, scrollMaxY: 0 }), null);
  assert.equal(spaceAction({ single: false, paneVisible: true, scrollY: 0, scrollMaxY: 900 }), null);
});

test("Leertaste: nächste neuere Mail gleich wie sortiert", () => {
  const { nextNewerRow } = lade();
  // nach Datum absteigend (neueste oben): die neuere steht eine Zeile höher
  assert.equal(nextNewerRow([50, 40, 30, 20], 2, -1), 1);
  // aufsteigend: eine Zeile tiefer
  assert.equal(nextNewerRow([20, 30, 40, 50], 1, 1), 2);
  // nach Betreff sortiert: die zeitlich nächste, nicht die Nachbarzeile
  assert.equal(nextNewerRow([30, 10, 50, 20], 1, 1), 3);
  assert.equal(nextNewerRow([30, 10, 50, 20], 3, 1), 0);
  // die neueste hat keine neuere
  assert.equal(nextNewerRow([30, 10, 50, 20], 2, 1), -1);
  // Gruppenköpfe ohne Datum zählen nicht
  assert.equal(nextNewerRow([null, 50, null, 30, 10], 4, -1), 3);
  assert.equal(nextNewerRow([null, 50, null, 30, 10], 0, -1), -1);
  // gleiche Zeit: in Leserichtung weiter, die nähere zuerst, nie zurück
  assert.equal(nextNewerRow([10, 20, 20, 20], 1, 1), 2);
  assert.equal(nextNewerRow([10, 20, 20, 20], 3, 1), -1);
  assert.equal(nextNewerRow([20, 20, 20, 10], 2, -1), 1);
});
