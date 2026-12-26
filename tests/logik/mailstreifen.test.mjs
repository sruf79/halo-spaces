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

test("Mailstreifen: ragt der Inhalt über die Seite, steht die Marke an seiner rechten Kante und das Polster liegt dahinter", () => {
  const { mailStripReach } = lade();
  // passt: rechte Kante 576 vor dem Polster (Kasten 600, Polster 16) – nichts ändern
  assert.equal(mailStripReach({ right: 576, boxRight: 600, pad: 16 }), null);
  assert.equal(mailStripReach({ right: 584, boxRight: 600, pad: 16 }), null);
  // Mail mehr als doppelt so breit (bei 50 % rechte Kante 900): Marke ab 900, Scrollbereich bis 916, letzte 16 px erreichbar
  assert.equal(mailStripReach({ right: 900, boxRight: 600, pad: 16 }), 900);
  // nur unter dem Streifen (rechte Kante 590, im Kasten): ebenfalls, sonst ohne Scrollen verdeckt
  assert.equal(mailStripReach({ right: 590, boxRight: 600, pad: 16 }), 590);
  // Zoom 150 % (content-box, Breite 584, Polster 16 / 1,5)
  const pad = 16 / 1.5;
  assert.equal(mailStripReach({ right: 700, boxRight: 584 + pad, pad }), 700);
});

// Attrappe der Mail: Wurzel 600 px (border-box, Polster 16), Body ab 8 px; style wie CSSStyleDeclaration
function mailDoc({ bodyScrollWidth = 568, rootScrollWidth = 600 } = {}) {
  const props = new Map();
  const style = {
    setProperty: (k, v) => props.set(k, v), removeProperty: k => props.delete(k), getPropertyValue: k => props.get(k) ?? "",
  };
  const root = { style, hasAttribute: n => n == "data-mc-strip", getBoundingClientRect: () => ({ left: 0, right: 600 }), scrollWidth: rootScrollWidth, clientWidth: 600 };
  const body = { getBoundingClientRect: () => ({ left: 8, right: 576 }), scrollWidth: bodyScrollWidth };
  const defaultView = { scrollX: 0, getComputedStyle: () => ({ width: "600px", paddingRight: "16px" }) };
  return { mdoc: { documentElement: root, body, defaultView }, props };
}

test("Mailstreifen: eine überlange Zeile verlängert nur den Scrollbereich, die Seite wird nicht breiter (Textmails laufen nicht über das Fenster)", () => {
  const { stripReach, stripReachReset } = lade();
  // Textmail mit einer Zeile von 1200 px: Marke an ihrer rechten Kante, keine Mindestbreite der Wurzel
  const { mdoc, props } = mailDoc({ bodyScrollWidth: 1200 });
  stripReach(mdoc);
  assert.equal(props.get("--mc-strip-reach"), "1208px");
  assert.ok(!props.has("min-width"), `Mindestbreite ${props.get("min-width")} verbreitert alle Absätze`);
  // vor dem nächsten Messen zurückgenommen
  stripReachReset(mdoc);
  assert.equal(props.size, 0);
  // passt die Mail, bleibt alles unberührt
  const passt = mailDoc();
  stripReach(passt.mdoc);
  assert.equal(passt.props.size, 0);
});

test("Mailstreifen: verkleinert zu klein gerechnet (Body 100 % breit mit Innenabstand), zählt die Scrollbreite der Wurzel", () => {
  const { mailStripReach, stripReach } = lade();
  // gerechnet 583,6 (need * f), tatsächlich reicht der Body bis 621: Marke an der gemessenen Kante
  assert.equal(mailStripReach({ right: 583.6, rootScrollWidth: 621, boxRight: 600, pad: 16 }), 621);
  // Scrollbreite im Kasten (600 enthält das Polster): zählt nicht, sonst scrollte jede passende Mail um den Streifen
  assert.equal(mailStripReach({ right: 576, rootScrollWidth: 600, boxRight: 600, pad: 16 }), null);
  // gerechnete Kante größer: sie gilt
  assert.equal(mailStripReach({ right: 900, rootScrollWidth: 621, boxRight: 600, pad: 16 }), 900);
  // so ruft fitWideMessage stripReach auf (rechte Kante gerechnet)
  const { mdoc, props } = mailDoc({ rootScrollWidth: 621 });
  stripReach(mdoc, 583.6);
  assert.equal(props.get("--mc-strip-reach"), "621px");
});

test("Mailstreifen: die Marke ist unsichtbar, 1 px hoch, streifenbreit und liegt absolut an der rechten Kante des Inhalts", () => {
  const i = noscroll.indexOf(':root[data-mc-strip][style*="--mc-strip-reach"]::before {');
  assert.ok(i >= 0, "Regel der Marke fehlt");
  const r = noscroll.slice(i, noscroll.indexOf("}", i));
  assert.match(r, /position:\s*absolute\s*!important/);
  assert.match(r, /left:\s*var\(--mc-strip-reach\)\s*!important/);
  assert.match(r, /width:\s*var\(--mc-strip-w\)\s*!important/);
  assert.match(r, /height:\s*1px\s*!important/);
  assert.match(r, /visibility:\s*hidden\s*!important/);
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

test("Mailstreifen: unter 100 % (Stufe 50 %) wird eine passende HTML-Mail nicht ein zweites Mal verkleinert", () => {
  const { mailFitWidths, mailZoomBase } = lade();
  // Ansicht 600 px bei 100 %, Stufe 50 %: sichtbare Breite 1200 Mail-Pixel, Seite 584 breit plus Polster 16 / 0,5;
  // die Scrollbreite der Wurzel ist nie kleiner als die Ansicht (1200), obwohl die Seite nur 616 breit ist
  const base = mailZoomBase(1200, 0.5, 16);
  assert.equal(base, 584);
  let r = mailFitWidths({ clientWidth: 1200, rootScrollWidth: 1200, bodyLeft: 8, bodyScrollWidth: 568, base, z: 0.5, strip: 16 });
  assert.equal(r.avail, 584);
  assert.equal(r.need, 576, `gebraucht ${r.need}: die Breite der Ansicht zählte als Überstand`);
  // Tabelle 700 px: verkleinert nur auf 584 / 708, nicht auf 584 / 1200
  r = mailFitWidths({ clientWidth: 1200, rootScrollWidth: 1200, bodyLeft: 8, bodyScrollWidth: 700, base, z: 0.5, strip: 16 });
  assert.equal(r.need, 708);
  // was wirklich über die Ansicht hinausreicht, zählt weiter
  assert.equal(mailFitWidths({ clientWidth: 1200, rootScrollWidth: 1300, bodyLeft: 8, bodyScrollWidth: 568, base, z: 0.5, strip: 16 }).need, 1300);
});

test("Mailstreifen: unter 100 % (Stufe 50 %) lässt sich eine passende Mail nicht um den Streifen ins Leere scrollen", () => {
  const { mailStripReach, stripReach } = lade();
  // Seite 584 plus Polster 32 (Kasten bis 616), Ansicht 1200, Scrollbreite der Wurzel 1200: kein Überstand
  assert.equal(mailStripReach({ right: 576, rootScrollWidth: 1200, boxRight: 616, pad: 32, clientWidth: 1200 }), null);
  // über die Ansicht hinaus: Marke an der gemessenen Kante
  assert.equal(mailStripReach({ right: 576, rootScrollWidth: 1300, boxRight: 616, pad: 32, clientWidth: 1200 }), 1300);
  // so misst stripReach (clientWidth der Wurzel = Ansicht)
  const props = new Map();
  const style = { setProperty: (k, v) => props.set(k, v), removeProperty: k => props.delete(k), getPropertyValue: k => props.get(k) ?? "" };
  const root = { style, hasAttribute: n => n == "data-mc-strip", getBoundingClientRect: () => ({ left: 0, right: 616 }), scrollWidth: 1200, clientWidth: 1200 };
  const body = { getBoundingClientRect: () => ({ left: 8, right: 576 }), scrollWidth: 568 };
  const defaultView = { scrollX: 0, getComputedStyle: () => ({ width: "584px", paddingRight: "32px" }) };
  stripReach({ documentElement: root, body, defaultView });
  assert.ok(!props.has("--mc-strip-reach"), `Marke ${props.get("--mc-strip-reach")} bei passender Mail`);
});
