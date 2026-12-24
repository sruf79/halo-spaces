// Glasröhre: Lauf zwischen zwei Bereichen (Board …UD8pw, Fassung 23): Zeiten, Weg, Licht, Komet
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { roehrePlan, roehreWeg, roehreKreisTeil, roehreScheinW, roehreKeil, roehreFront, roehreKomet, roehreMitten, roehreHalbkreis, ROEHRE_A0 } = lade();
const A0 = ROEHRE_A0, a = 120, P0 = A0 + a - 40;
const ruhend = z => [z * P0, z * P0 + A0];
const plan = (von, nach) => roehrePlan(ruhend(von), nach, new Map([[von, 1]]), 0, new Map([[von, 1]]), P0);
const nah = (x, y, d = 1e-6) => assert.ok(Math.abs(x - y) <= d, `${x} statt ${y}`);

test("Dauer: zum Nachbarn 685 ms, je weiterem Bereich 25 ms mehr (Mail zu Settings 785 ms), nach oben gleich", () => {
  nah(plan(0, 1).D, 685);
  nah(plan(0, 2).D, 710);
  nah(plan(0, 5).D, 785);
  nah(plan(5, 0).D, 785);
  nah(plan(3, 2).D, 685);
});

test("Ablauf nach unten: Kreis geht zum unteren Punkt zurück (1 − (t/240)²), Linie erst danach, neuer Kreis wächst ab oben", () => {
  const { D, f } = plan(0, 1);
  // Anfang: voller alter Kreis, Licht und Fläche voll
  let s = f(0);
  assert.deepEqual([...s.th], ruhend(0));
  nah(s.X.get(0), 1);
  // nach 120 ms: Rest 1 − 0,25 = 75 %, Ende des Stücks wandert nach unten, Spitze bleibt am unteren Punkt
  s = f(120 / D);
  nah(s.th[1], A0);
  nah(s.th[1] - s.th[0], A0 * 0.75, 1e-9);
  nah(s.X.get(0), 0.5);
  // nach 240 ms nur noch der Punkt, die Linie hat noch nicht begonnen
  s = f(240 / D);
  nah(s.th[1] - s.th[0], 0, 1e-9);
  // Linie unterwegs (38 px, durch die Beschleunigung kurz etwas länger)
  s = f((240 + 60) / D);
  assert.ok(s.th[0] > A0 && s.th[1] < P0 && s.th[1] - s.th[0] <= 48, `${s.th}`);
  // Ankunft: neuer Kreis wächst von oben, 1 − (1 − t/240)²
  s = f((240 + 125 + 120) / D);
  nah(s.th[0], P0);
  nah(s.th[1] - P0, A0 * 0.75, 1e-9);
  // Licht wächst mit 320 ms: nach 120 ms 37,5 %
  nah(s.X.get(1), 120 / 320, 1e-9);
  s = f(1);
  assert.deepEqual([...s.th], ruhend(1));
  nah(s.X.get(1), 1);
  nah(s.X.get(0), 0);
});

test("Ablauf nach oben gespiegelt: Weg beginnt am oberen Punkt des alten Kreises und endet am unteren des neuen", () => {
  const { D, f } = plan(2, 0);
  const s = f(120 / D);
  nah(s.th[0], 2 * P0);
  const e = f((240 + 150 + 120) / D);
  nah(e.th[1], A0);
  nah(A0 - e.th[0], A0 * 0.75, 1e-9);
});

test("Umlenken: aus jedem Zwischenstand weiter ohne Sprung (erstes Bild gleich dem Stand)", () => {
  const { D, f } = plan(0, 3);
  for (const p of [0.1, 0.35, 0.5, 0.7, 0.9]) {
    const s = f(p);
    const neu = roehrePlan(s.th, 1, s.X, s.c, s.Y, P0);
    const s0 = neu.f(0);
    nah(s0.th[0], s.th[0], 1e-6);
    nah(s0.th[1], s.th[1], 1e-6);
    assert.ok(neu.D > 0 && neu.D < 2 * D);
    assert.deepEqual([...neu.f(1).th], ruhend(1));
  }
});

test("Weg: Halbkreis bei Halbmesser 20 ist π·rr lang, die Gerade a − 2·rr; dunkel mit 19,75 px", () => {
  nah(roehreWeg(A0, P0, a, 20), Math.PI * 20);
  nah(roehreWeg(P0, P0, a, 20), Math.PI * 20 + a - 40);
  nah(roehreWeg(A0, P0, a, 19.75), Math.PI * 19.75);
  nah(roehreWeg(P0 + A0 / 2, P0, a, 19.75), Math.PI * 19.75 + a - 39.5 + Math.PI * 19.75 / 2);
});

test("Scheine des Rings erst ab 60 % stehendem Ring, bei vollem Ring und vollem Licht ganz", () => {
  nah(roehreScheinW(ruhend(1), 1, 1, P0), 1);
  nah(roehreScheinW([P0, P0 + A0 * 0.5], 1, 1, P0), 0);
  assert.ok(roehreScheinW([P0, P0 + A0 * 0.8], 1, 1, P0) > 0);
  assert.deepEqual([...roehreKreisTeil([P0, P0 + A0 / 2], 1, P0)].map(x => +x.toFixed(6)), [0, 0.5]);
});

test("Licht: Winkelausschnitt vom Ankunftspunkt, links und rechts gleich; voller Kreis ohne Ausschnitt; Front 20 + 50·s^1,6", () => {
  assert.equal(roehreKeil(0, 1), null);
  const k = roehreKeil(0, 0.5);
  assert.equal(k.length, 8);
  // symmetrisch: Winkel a und 360 − a mit gleicher Deckung
  k.slice(0, 4).forEach(([w, o], i) => {
    nah(k[7 - i][0], 360 - w);
    nah(k[7 - i][1], o);
  });
  assert.equal(k[0][1], 1);
  const { f, w } = roehreFront(1);
  nah(f - w, 36);
  nah(roehreFront(0).f, 20);
});

test("Komet: ohne Schweif eine volle Schicht; mit Schweif nach unten hinten leiser und schmaler (55 %), Summe am Kopf voll", () => {
  const ruhig = roehreKomet(0, 100, 0, 48);
  assert.equal(ruhig[0].o, 1);
  assert.ok(ruhig.slice(1).every(s => s.o == 0));
  const k = roehreKomet(0, 100, 1, 48);
  nah(k[0].breite, 0.55);
  nah(k[13].breite, 1);
  assert.ok(k.every(s => s.B == 100));
  nah(k[13].A, 48);
  // Gesamtdeckung am Kopf: 1 − Π(1 − o) = 1
  nah(1 - k.reduce((p, s) => p * (1 - s.o), 1), 1, 1e-9);
});

test("Kreismitten wie der Ring auf ganze Bildpunkte; der Weg folgt dem Versatz", () => {
  // Abschnitt 122,333 px, Röhre ab 55: Mitte des zweiten Kreises 238,5 → Ring 220 bis 258, Mitte 239
  const d = roehreMitten(6, 122 + 1 / 3, 55, 19, 1);
  nah(d[1], 0.5);
  assert.ok(d.every(x => Math.abs(x) <= 0.5));
  // Retina: halbe Bildpunkte bleiben
  assert.ok(roehreMitten(6, 122 + 1 / 3, 55, 19, 2).every(x => Math.abs(x) <= 0.25 + 1e-9));
  // ohne Versatz wie bisher; mit Versatz: Kreis i um d[i] − d[0] verschoben, Linie dazwischen gleitend
  const rr = 20, dd = [0.25, 0.5, -0.5];
  nah(roehreWeg(P0 + 10, P0, a, rr, null), roehreWeg(P0 + 10, P0, a, rr));
  nah(roehreWeg(P0 + 10, P0, a, rr, dd), roehreWeg(P0 + 10, P0, a, rr) + 0.25);
  nah(roehreWeg(P0 + A0, P0, a, rr, dd), roehreWeg(P0 + A0, P0, a, rr) + 0.25);
  nah(roehreWeg(2 * P0 - 1e-6, P0, a, rr, dd), roehreWeg(2 * P0 - 1e-6, P0, a, rr) - 0.75, 1e-4);
  nah(roehreWeg(2 * P0, P0, a, rr, dd), roehreWeg(2 * P0, P0, a, rr) - 0.75);
});

test("Halbkreis als Vieleck: endet unten genau auf dem Punkt, Länge der Sehnen knapp unter π·r, Abweichung vom Kreis unter 0,03 px", () => {
  const h = roehreHalbkreis(100, 20, 1);
  assert.ok(h.d.endsWith("L24.000 120.000"));
  assert.ok(h.laenge < Math.PI * 20 && Math.PI * 20 - h.laenge < 0.03);
  assert.ok(20 * (1 - Math.cos(Math.PI / 64)) < 0.03);
  assert.ok(roehreHalbkreis(100, 20, -1).d.startsWith("L"));
  assert.match(roehreHalbkreis(100, 20, -1).d, /^L2[0-3]\./);
});

test("Schalter heißt „Color glow“, übersetzt in allen Sprachen (interner Schlüssel sidebarGlow bleibt)", () => {
  const { DE, FR, ES, IT } = lade();
  assert.equal(DE["Color glow"], "Farbiges Leuchten");
  assert.equal(FR["Color glow"], "Lueur colorée");
  assert.equal(ES["Color glow"], "Brillo de color");
  assert.equal(IT["Color glow"], "Bagliore colorato");
  assert.equal(DE["Sidebar glow"], undefined);
});
