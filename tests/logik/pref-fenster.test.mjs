// Einstellungen: die Werkzeug-Karten wirken auf das Hauptfenster, in dem die Einstellungsseite liegt,
// nicht auf das zuletzt benutzte (Board U0SG8; Hauptfenster hier erfundene Attrappen)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { prefMailWin } = lade();

const fenster = (typ, closed = false) => ({ closed, document: { documentElement: { getAttribute: () => typ } } });
const seite = top => ({ defaultView: { browsingContext: { topChromeWindow: top } } });

test("Einstellungsseite in Fenster A: Klick trifft A, nicht das zuletzt benutzte B", () => {
  const a = fenster("mail:3pane");
  assert.equal(prefMailWin(seite(a)), a);
});

test("Eigenes Fenster ist kein Hauptfenster oder schon zu: ersatzweise das zuletzt benutzte", () => {
  for (const top of [fenster("mail:3pane", true), fenster("other"), null]) {
    const r = prefMailWin(seite(top));
    assert.notEqual(r, top);
    assert.ok(r);
  }
});
