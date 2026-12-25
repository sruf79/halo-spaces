// Mail: Ziel von Antworten, Weiterleiten, „Edit As New Message“ und „Redirect“ bei einer zugeklappten Konversation
// (Kontextmenü und Symbolleiste; wie Apple Mail auf die gewählte bzw. neueste Mail)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { threadCommandTarget } = lade();
const ordner = {};
const alt = { folder: ordner, date: 100 }, neu = { folder: ordner, date: 300 }, mitte = { folder: ordner, date: 200 };
const karte = { __mcHdr: mitte };

test("Konversation: gewählte bzw. neueste Karte der Leseansicht gilt", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 3, overridden: false, card: karte, hdrs: [alt, neu, mitte] }), karte);
});

test("Konversation: ohne Karten die neueste Mail des zugeklappten Fadens", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 3, overridden: false, card: null, hdrs: [alt, neu, mitte] }).__mcHdr, neu);
});

test("Konversation: Rechtsklick auf eine andere Konversation nimmt deren neueste Mail, nicht die Karte der Leseansicht", () => {
  const andere = [{ folder: ordner, date: 50 }, { folder: ordner, date: 70 }];
  assert.equal(threadCommandTarget({ count: 1, numSelected: 2, overridden: true, card: karte, hdrs: andere }).__mcHdr, andere[1]);
});

test("Konversation: einzelne Mail und Mehrfachauswahl einzelner Zeilen bleiben bei Thunderbird", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 1, overridden: true, card: karte, hdrs: [alt] }), null);
  assert.equal(threadCommandTarget({ count: 2, numSelected: 2, overridden: false, card: null, hdrs: [alt, neu] }), null);
  assert.equal(threadCommandTarget({ count: 0, numSelected: 0, overridden: false, card: null, hdrs: [] }), null);
});

test("Konversation: Köpfe ohne Ordner zählen nicht", () => {
  assert.equal(threadCommandTarget({ count: 1, numSelected: 2, overridden: false, card: null, hdrs: [{ date: 9 }, { date: 10 }] }), null);
});

// Löschen, Archivieren, Verschieben … auf die umrandete Karte bzw. die Karte unter dem Rechtsklick
const { cardCommandTarget } = lade();
const anna = { folder: ordner, date: 100 }, antwort = { folder: {}, date: 200 };
const kA = { __mcHdr: anna }, kB = { __mcHdr: antwort };

test("Konversation: umrandete Karte ist Ziel der Mailbefehle, auch bei zugeklapptem Faden", () => {
  assert.equal(cardCommandTarget({ selectedCard: kB, listHdrs: [anna] }), kB);
  assert.equal(cardCommandTarget({ selectedCard: kA, listHdrs: [anna, antwort] }), kA);
});

test("Konversation: Rechtsklick auf eine Karte geht vor der umrandeten", () => {
  assert.equal(cardCommandTarget({ menuOpen: true, menuCard: kA, selectedCard: kB, listHdrs: [antwort, anna] }), kA);
  assert.equal(cardCommandTarget({ menuOpen: true, menuCard: kB, listHdrs: [anna] }), kB);
});

test("Konversation: Kontextmenü der Liste, Stapel und ohne Rahmen bleiben bei Thunderbird", () => {
  assert.equal(cardCommandTarget({ menuOpen: true, selectedCard: kB, listHdrs: [anna] }), null);
  assert.equal(cardCommandTarget({ overridden: true, selectedCard: kB, listHdrs: [anna] }), null);
  assert.equal(cardCommandTarget({ stack: true, menuCard: kB, selectedCard: kB, listHdrs: [anna] }), null);
  assert.equal(cardCommandTarget({ listHdrs: [anna] }), null);
});

test("Konversation: Zielkarte ist die eine gewählte Mail der Liste → Thunderbird", () => {
  assert.equal(cardCommandTarget({ selectedCard: kA, listHdrs: [anna] }), null);
  assert.equal(cardCommandTarget({ menuOpen: true, menuCard: kA, listHdrs: [anna] }), null);
});

test("Konversation: nach dem Löschen der umrandeten Karte wirkt nichts, bis wieder gewählt wird", () => {
  assert.equal(cardCommandTarget({ gesperrt: true, listHdrs: [anna] }), "gesperrt");
  assert.equal(cardCommandTarget({ gesperrt: true, selectedCard: kB, listHdrs: [anna] }), kB);
  assert.equal(cardCommandTarget({ gesperrt: true, menuOpen: true, listHdrs: [anna] }), null);
});

test("Konversation: Karten ohne Ordner sind kein Ziel", () => {
  assert.equal(cardCommandTarget({ selectedCard: { __mcHdr: { date: 1 } }, listHdrs: [anna] }), null);
});

// Entwürfe: in der Konversation sichtbar, nie Ziel einer Antwort, kein Platz unter den 30
const { conversationTarget, conversationPick, isDraft } = lade();
const entwuerfe = { isSpecialFolder: () => true }, post = { isSpecialFolder: () => false };

test("Konversation: Entwurf erkannt am Entwürfe-Ordner", () => {
  assert.equal(isDraft({ folder: entwuerfe }), true);
  assert.equal(isDraft({ folder: post }), false);
  assert.equal(isDraft({ folder: {} }), false);
  assert.equal(isDraft(null), false);
});

test("Konversation: ohne gewählte Karte nie der Entwurf, auch wenn er der neueste ist", () => {
  const k = (date, folder) => ({ __mcHdr: { folder, date } });
  const empfangen = k(100, post), entwurf = k(300, entwuerfe);
  assert.equal(conversationTarget([entwurf, empfangen], () => false), empfangen);
  // angeklickt bleibt er das Ziel (die Antwort-Befehle sind dann gesperrt)
  assert.equal(conversationTarget([entwurf, empfangen], c => c == entwurf), entwurf);
});

test("Konversation: zugeklappter Faden antwortet nicht auf den Entwurf", () => {
  const empfangen = { folder: post, date: 100 }, entwurf = { folder: entwuerfe, date: 300 };
  assert.equal(threadCommandTarget({ count: 1, numSelected: 2, overridden: false, card: null, hdrs: [entwurf, empfangen] }).__mcHdr, empfangen);
});

test("Konversation: Entwürfe stehen immer dabei und belegen keinen der Plätze", () => {
  const mails = Array.from({ length: 5 }, (_, i) => ({ date: 100 - i * 10 }));
  const neu = { date: 200, entwurf: true }, alt = { date: 1, entwurf: true };
  const r = conversationPick([neu, ...mails, alt], mails[0], 3, (a, b) => a == b, m => !!m.entwurf);
  assert.equal(r.shown.length, 5);
  assert.deepEqual([...r.shown].map(m => m.date), [200, 100, 90, 80, 1]);
  assert.equal(r.rest.length, 2);
});
