// Streifen rechts im Mailtext: Farbe, Breite der Mail ohne Streifen, Breite der Seite bei Zoom, Überbreite, Kasten der
// Wurzel. Zahlen wie gemessen: Ansicht 600 px, Streifen 16 px, Thunderbirds Rand des Body 8 px; die Scrollbreite der
// Wurzel enthält das Polster nur, solange der Inhalt in ihrem Kasten bleibt (ragt er hinaus, endet sie am Inhalt)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

const noscroll = readFileSync(new URL("../../extension/noscroll.css", import.meta.url), "utf8");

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
  // gewöhnliche Mail: Body 568 px (584 minus 2 × 8 Rand) ab 8 px, Wurzel 600 (Polster darin) – passt, kein Verkleinern
  let r = mailFitWidths({ clientWidth: 600, rootScrollWidth: 600, bodyLeft: 8, bodyScrollWidth: 568, strip: 16 });
  assert.equal(r.avail, 584);
  assert.equal(r.need, 576);
  // genau 584 px breit ohne eigenen Rand: passt gerade neben den Streifen
  r = mailFitWidths({ clientWidth: 600, rootScrollWidth: 600, bodyLeft: 0, bodyScrollWidth: 584, strip: 16 });
  assert.ok(r.need <= r.avail + 2);
  // 598 px breit ohne Rand: bleibt im Kasten der Wurzel (600), läge aber unter dem Streifen – wird verkleinert
  r = mailFitWidths({ clientWidth: 600, rootScrollWidth: 600, bodyLeft: 0, bodyScrollWidth: 598, strip: 16 });
  assert.equal(r.need, 598);
  assert.ok(r.need > r.avail + 2);
  // ohne Streifen (Karte der Unterhaltung) wie bisher
  r = mailFitWidths({ clientWidth: 600, rootScrollWidth: 600, bodyLeft: 0, bodyScrollWidth: 598 });
  assert.equal(r.avail, 600);
  assert.ok(r.need <= r.avail + 2);
});

test("Mailstreifen: der linke Rand des Body zählt zur gebrauchten Breite, verkleinert endet die Mail vor dem Streifen", () => {
  const { mailFitWidths } = lade();
  // Tabelle 700 px, Rand 8 px: rechte Kante bei 708, Scrollbreite der Wurzel 708 (kein Polster dahinter)
  const r = mailFitWidths({ clientWidth: 600, rootScrollWidth: 708, bodyLeft: 8, bodyScrollWidth: 700, strip: 16 });
  assert.equal(r.need, 708);
  // Verkleinern wie fitWideMessage (Rand und Inhalt schrumpfen mit): rechte Kante höchstens an der Kante des Streifens
  const f = Math.floor((r.avail / r.need) * 1000) / 1000;
  assert.ok(708 * f <= 584, `rechte Kante ${708 * f} statt höchstens 584`);
  // Inhalt außerhalb des Body (Scrollbreite der Wurzel über ihren Kasten hinaus) zählt ebenfalls ganz
  assert.equal(mailFitWidths({ clientWidth: 600, rootScrollWidth: 760, bodyLeft: 8, bodyScrollWidth: 568, strip: 16 }).need, 760);
});

test("Mailstreifen: bei Zoom gilt die Breite bei 100 % ohne Streifen, das Polster ist durch die Stufe geteilt", () => {
  const { mailFitWidths, mailZoomBase } = lade();
  // Ansicht 600 px bei 100 %, Stufe 150 %: sichtbare Breite 400 Mail-Pixel, Seite 584 breit plus Polster 16 / 1,5
  const base = mailZoomBase(400, 1.5, 16);
  assert.equal(base, 584);
  assert.equal(mailZoomBase(400, 1.5), 600);
  let r = mailFitWidths({ clientWidth: 400, rootScrollWidth: base + 16 / 1.5, bodyLeft: 8, bodyScrollWidth: 568, base, z: 1.5, strip: 16 });
  assert.equal(r.avail, 584);
  assert.equal(r.need, 576);
  // Tabelle 700 px: rechte Kante 708, wird verkleinert
  r = mailFitWidths({ clientWidth: 400, rootScrollWidth: 708, bodyLeft: 8, bodyScrollWidth: 700, base, z: 1.5, strip: 16 });
  assert.equal(r.need, 708);
});

test("Mailstreifen: ragt der Inhalt über die Seite, wird die Wurzel breiter und das Polster liegt dahinter", () => {
  const { mailStripReach } = lade();
  // passt: rechte Kante 576 vor dem Polster (Kasten 600, Polster 16) – nichts ändern
  assert.equal(mailStripReach({ right: 576, boxRight: 600, width: 600, pad: 16 }), null);
  assert.equal(mailStripReach({ right: 584, boxRight: 600, width: 600, pad: 16 }), null);
  // Mail mehr als doppelt so breit (bei 50 % rechte Kante 900): Wurzel (border-box) 916, letzte 16 px erreichbar
  assert.equal(mailStripReach({ right: 900, boxRight: 600, width: 600, pad: 16 }), 916);
  // nur unter dem Streifen (rechte Kante 590, im Kasten): ebenfalls breiter, sonst ohne Scrollen verdeckt
  assert.equal(mailStripReach({ right: 590, boxRight: 600, width: 600, pad: 16 }), 606);
  // Zoom 150 % (content-box, Breite 584, Polster 16 / 1,5): Inhaltsbreite = rechte Kante
  const pad = 16 / 1.5;
  assert.ok(Math.abs(mailStripReach({ right: 700, boxRight: 584 + pad, width: 584, pad }) - 700) < 1e-9);
});

test("Mailstreifen: ohne Zoom border-box (Vorlagen mit html { width: 100% } bleiben so breit wie die Ansicht), mit Zoom content-box", () => {
  const regel = sel => {
    const i = noscroll.indexOf(sel + " {");
    assert.ok(i >= 0, `Regel ${sel} fehlt`);
    return noscroll.slice(i, noscroll.indexOf("}", i));
  };
  const ohne = regel(":root[data-mc-strip]");
  assert.match(ohne, /box-sizing:\s*border-box\s*!important/);
  assert.match(ohne, /padding-right:\s*var\(--mc-strip-w\)\s*!important/);
  // feste Breite der Seite bei Zoom (applyMailZoom setzt width = --mc-mail-base): das Polster liegt daneben
  assert.match(regel(':root[data-mc-strip][style*="--mc-mail-base"]'), /box-sizing:\s*content-box\s*!important/);
});
