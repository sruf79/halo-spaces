// Zoom der Mailansicht: Stufe aus Rad-Ereignissen mit ⌘ oder Strg (Pinch am Mac)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Zoom: Pinch und ⌘ + Mausrad vergrößern bei negativem deltaY, in den Grenzen 50–300 %", () => {
  const { mailZoomStep } = lade();
  // Pinch (Strg, Pixel): Spreizung 0,1 ergibt rund +10 %
  assert.ok(Math.abs(mailZoomStep(1, { deltaY: -10, deltaMode: 0 }) - 1.105) < 0.001);
  // ⌘ + Mausrad in Zeilen bzw. Pixeln
  assert.ok(mailZoomStep(1, { deltaY: -3, deltaMode: 1, metaKey: true }) > 1.1);
  assert.ok(mailZoomStep(1, { deltaY: 40, deltaMode: 0, metaKey: true }) < 0.85);
  // ein großer Ausschlag springt nicht, die Grenzen halten
  assert.ok(mailZoomStep(1, { deltaY: -4000, deltaMode: 0 }) < 1.3);
  assert.equal(mailZoomStep(2.9, { deltaY: -400, deltaMode: 0 }), 3);
  assert.equal(mailZoomStep(0.52, { deltaY: 400, deltaMode: 0 }), 0.5);
});

test("Zoom: eine Raste am Mausrad zoomt gleich weit, auch wenn Windows die Zeilen verdoppelt", () => {
  const { mailZoomStep } = lade();
  for (const richtung of [-1, 1]) {
    const mac = mailZoomStep(1, { deltaY: 3 * richtung, deltaMode: 1, metaKey: true });
    const windows = mailZoomStep(1, { deltaY: 6 * richtung, deltaMode: 1, metaKey: true });
    assert.equal(windows, mac);
  }
  // Strg + Mausrad (Windows, Linux) ebenso
  assert.equal(mailZoomStep(1, { deltaY: -6, deltaMode: 1 }), mailZoomStep(1, { deltaY: -3, deltaMode: 1 }));
});
