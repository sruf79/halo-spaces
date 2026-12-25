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

test("Zoom: verkleinerte Mail wird nicht ein zweites Mal auf die Breite verkleinert", () => {
  const { mailWidthNeed } = lade();
  // 80 %: Seite fest auf 800 px, Ansicht 1000 px breit – das Maß der Seite meldet nur die Ansicht
  assert.equal(mailWidthNeed(784, 1000, 1000, true), 784);
  // ragt etwas über die Ansicht hinaus, zählt es weiter
  assert.equal(mailWidthNeed(784, 1600, 1000, true), 1600);
  // ohne festgehaltene Seite wie bisher
  assert.equal(mailWidthNeed(784, 1000, 1000, false), 1000);
  // vergrößert (Ansicht schmaler als die Seite): die Seite zählt
  assert.equal(mailWidthNeed(784, 800, 400, true), 800);
});

test("Zoom: der Punkt unter dem Zeiger bleibt beim Zoomen stehen", () => {
  const { zoomScrollKeep } = lade();
  // 100 → 200 %: Zeiger 300 px vom Rand, Stelle im Text bei 300 px → neuer Scrollstand 150 (150 + 300 / 2 = 300)
  assert.equal(zoomScrollKeep(0, 300, 1, 2), 150);
  // zurück auf 100 %
  assert.equal(zoomScrollKeep(150, 300, 2, 1), 0);
  // am linken Rand bleibt der Stand
  assert.equal(zoomScrollKeep(40, 0, 1.25, 2), 40);
});

test("Zoom: die eingeblendete Stufe steht in ganzen Prozent im Zahlenformat der Sprache", () => {
  const { zoomPercentText } = lade();
  assert.equal(zoomPercentText(1.25, "en-US"), "125%");
  assert.equal(zoomPercentText(1.254, "de-DE"), "125 %");
  assert.equal(zoomPercentText(0.5, "fr-FR").replace(/\D/g, ""), "50");
  assert.equal(zoomPercentText(1, "de-DE"), "100 %");
});
