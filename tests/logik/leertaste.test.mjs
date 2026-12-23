// Leertaste in der Mailliste wie Apple Mail: Leseansicht einblenden, blättern, am Ende die nächste Mail der Liste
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

test("Umschalt+Leertaste: eine sichtbare Höhe zurück, am Anfang Thunderbird mit dem Tastenereignis", () => {
  const { spaceAction } = lade();
  assert.equal(spaceAction({ single: true, paneVisible: true, scrollY: 1450, scrollMaxY: 7400, back: true }), "back");
  assert.equal(spaceAction({ single: true, paneVisible: true, scrollY: 0.4, scrollMaxY: 7400, back: true }), "back");
  // auch am Ende zurück, nicht zur nächsten Mail
  assert.equal(spaceAction({ single: true, paneVisible: true, scrollY: 900, scrollMaxY: 900, back: true }), "back");
  assert.equal(spaceAction({ single: true, paneVisible: true, scrollY: 0, scrollMaxY: 900, back: true }), "native");
  // ausgeblendete Leseansicht oder keine einzelne Mail: Thunderbird überlassen
  assert.equal(spaceAction({ single: true, paneVisible: false, scrollY: 0, scrollMaxY: 0, back: true }), null);
  assert.equal(spaceAction({ single: false, paneVisible: true, scrollY: 500, scrollMaxY: 900, back: true }), null);
});

test("Leertaste: am Ende die nächste Mail in der Reihenfolge der Liste, Gruppenköpfe übersprungen", () => {
  const { nextMailRow } = lade();
  const rows = ["kopf", "mail", "mail", "kopf", "mail"];
  const isMail = k => rows[k] == "mail";
  assert.equal(nextMailRow(rows.length, 1, isMail), 2);
  assert.equal(nextMailRow(rows.length, 2, isMail), 4);
  // unter der letzten Zeile kommt nichts mehr, zurück wird nicht gesprungen
  assert.equal(nextMailRow(rows.length, 4, isMail), -1);
});
