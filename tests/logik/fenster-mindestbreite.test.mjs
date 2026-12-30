// VgoXU: Mindestbreite des Hauptfensters im Mail-Tab zählt die schrumpfbare Mailliste mit
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { mailSlack } = lade();

test("VgoXU: Spielraum = Leseansicht über ihrer Mindestbreite plus Liste über ihrer", () => {
  assert.equal(mailSlack(480, 480, 442, 300), 142);
  assert.equal(mailSlack(882, 480, 460, 300), 402 + 160);
});

test("VgoXU: Hin und zurück (1500 → 1920 → 1500) ergibt dieselbe Mindestbreite", () => {
  // Fenster minus Spielraum: unabhängig davon, wie breit Liste und Leseansicht gerade stehen
  const minBreite = (fenster, msg, liste) => fenster - mailSlack(msg, 480, liste, 300);
  assert.equal(minBreite(1500, 480, 442), minBreite(1920, 882, 460));
  assert.equal(minBreite(1500, 480, 442), 1500 - 142);
  // 1920 px: Leseansicht 882, Liste 460 (Summe 1342 = 1500-Fall 922 + 420)
  assert.equal(minBreite(1920, 882, 460), 1920 - 562);
  assert.ok(minBreite(1920, 882, 460) <= 1500);
});

test("VgoXU: keine Liste, negative oder fehlende Werte geben nie negativen Spielraum", () => {
  assert.equal(mailSlack(400, 480, 0, 300), 0);
  assert.equal(mailSlack(500, 480, 200, 300), 20);
  assert.equal(mailSlack(undefined, 480, NaN, 300), 0);
});
