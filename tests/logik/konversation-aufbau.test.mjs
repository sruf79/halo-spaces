// Mail: Konversation erscheint erst fertig und ohne markierte Mail (Board Qywmk) – wann sie sichtbar wird und
// auf welche Mail Antworten und Weiterleiten wirken
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { conversationTarget, conversationReady } = lade();
const ordner = {};
const karte = (date, sel = false, folder = ordner) => ({ __mcHdr: { folder, date }, sel });
const gewaehlt = c => c.sel;

test("Konversation: ohne gewählte Karte wirkt Antworten auf die neueste Mail, gleich in welcher Reihenfolge", () => {
  const alt = karte(100), neu = karte(300), mitte = karte(200);
  assert.equal(conversationTarget([neu, mitte, alt], gewaehlt), neu);
  assert.equal(conversationTarget([alt, mitte, neu], gewaehlt), neu);
});

test("Konversation: angeklickte Karte ist das Ziel, auch wenn sie älter ist", () => {
  const alt = karte(100, true), neu = karte(300);
  assert.equal(conversationTarget([neu, alt], gewaehlt), alt);
});

test("Konversation: Karten ohne Ordner zählen nicht, ohne Karten kein Ziel", () => {
  const ohne = karte(500, false, null), alt = karte(100);
  assert.equal(conversationTarget([ohne, alt], gewaehlt), alt);
  assert.equal(conversationTarget([], gewaehlt), null);
  assert.equal(conversationTarget([ohne], gewaehlt), null);
});

test("Konversation: sichtbar erst, wenn jede Karte im Blickfeld vermessen ist", () => {
  // oberste fertig, zweite beginnt noch im Blickfeld und ist leer: noch nicht zeigen
  assert.equal(conversationReady([{ top: 60, fitted: true }, { top: 400, fitted: false }], 800), false);
  // oberste noch leer, die ältere schon fertig (der Fehler aus dem Video): nicht zeigen
  assert.equal(conversationReady([{ top: 60, fitted: false }, { top: 400, fitted: true }], 800), false);
  assert.equal(conversationReady([{ top: 60, fitted: true }, { top: 400, fitted: true }], 800), true);
});

test("Konversation: Karten unterhalb des Blickfelds dürfen nachladen", () => {
  assert.equal(conversationReady([{ top: 60, fitted: true }, { top: 900, fitted: false }, { top: 1500, fitted: false }], 800), true);
  // Karte genau an der Unterkante beginnt nicht im Blickfeld
  assert.equal(conversationReady([{ top: 60, fitted: true }, { top: 800, fitted: false }], 800), true);
});

test("Konversation: ohne Karte im Blickfeld nie fertig (dann zeigt sie die Höchstzeit)", () => {
  assert.equal(conversationReady([], 800), false);
  assert.equal(conversationReady([{ top: 900, fitted: true }], 800), false);
});
