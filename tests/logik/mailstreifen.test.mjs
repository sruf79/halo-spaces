// Streifen rechts im Mailtext: Farbe, Breite der Mail ohne Streifen, Breite der Seite bei Zoom
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Mailstreifen: Fensterfarbe, bei heller Mail im dunklen Fenster weiß", () => {
  const { mailStripColor } = lade();
  assert.equal(mailStripColor(false, " #1E1E1E "), "#1E1E1E");
  assert.equal(mailStripColor(false, "#FFFFFF"), "#FFFFFF");
  assert.equal(mailStripColor(true, "#1E1E1E"), "#FFFFFF");
  // ohne Wert (Stilblatt fehlt) nie durchsichtig
  assert.equal(mailStripColor(false, ""), "#FFFFFF");
});

test("Mailstreifen: der Streifen zählt nicht zur Breite der Mail", () => {
  const { mailFitWidths } = lade();
  // Ansicht 600 px, Seite ohne Überbreite: Scrollbreite der Wurzel = Ansicht (Polster liegt darin) – passt, kein Verkleinern
  let r = mailFitWidths({ clientWidth: 600, rootScrollWidth: 600, bodyScrollWidth: 584, strip: 16 });
  assert.equal(r.avail, 584);
  assert.ok(r.need <= r.avail + 2);
  // Newsletter 700 px breit: zu breit für 584 px
  r = mailFitWidths({ clientWidth: 600, rootScrollWidth: 716, bodyScrollWidth: 700, strip: 16 });
  assert.equal(r.need, 700);
  assert.ok(r.need > r.avail + 2);
  // genau 584 px breit: passt gerade neben den Streifen
  r = mailFitWidths({ clientWidth: 600, rootScrollWidth: 600, bodyScrollWidth: 584, strip: 16 });
  assert.ok(r.need <= r.avail + 2);
  // 598 px breit: läge unter dem Streifen, wird verkleinert
  r = mailFitWidths({ clientWidth: 600, rootScrollWidth: 614, bodyScrollWidth: 598, strip: 16 });
  assert.ok(r.need > r.avail + 2);
  // ohne Streifen (Karte der Unterhaltung) wie bisher
  r = mailFitWidths({ clientWidth: 600, rootScrollWidth: 600, bodyScrollWidth: 598 });
  assert.equal(r.avail, 600);
  assert.ok(r.need <= r.avail + 2);
});

test("Mailstreifen: bei Zoom gilt die Breite bei 100 % ohne Streifen, das Polster ist durch die Stufe geteilt", () => {
  const { mailFitWidths, mailZoomBase } = lade();
  // Ansicht 600 px bei 100 %, Stufe 150 %: sichtbare Breite 400 Mail-Pixel, Seite 584 breit plus Polster 16 / 1,5
  const base = mailZoomBase(400, 1.5, 16);
  assert.equal(base, 584);
  assert.equal(mailZoomBase(400, 1.5), 600);
  const r = mailFitWidths({ clientWidth: 400, rootScrollWidth: base + 16 / 1.5, bodyScrollWidth: 560, base, z: 1.5, strip: 16 });
  assert.equal(r.avail, 584);
  assert.ok(Math.abs(r.need - 584) < 0.01);
  assert.ok(r.need <= r.avail + 2);
});
