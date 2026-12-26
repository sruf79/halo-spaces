// Wischen auf Karten der Mailliste am Trackpad: reine Rechnung (extension/api/mailwischen.js). Die Tests zu
// wischZaehlt, wischVersatz, wischSeite, wischFortschritt und wischRutsch stammen aus PR #88 von DDespo und sind an die
// Vorgaben des designers angepasst (aufsummierte Schwelle 8 px, keine Wisch-Einstellung, Kapsel statt Fläche)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function teil() {
  const { context } = lade();
  const namen = ["wischZaehlt", "wischVersatz", "wischSeite", "wischSchwelle", "wischFortschritt", "wischRutsch", "wischKapselBreite",
    "wischNachlauf", "wischNeu", "wischZustand", "wischArt", "wischRaus", "wischSchlange", "WISCH_TEXT", "WISCH_MAX", "WISCH_RUHE_PX",
    "WISCH_HALB_PX", "WISCH_VOLL_MIN", "NACHRUECK_RAUS_MS", "tr"];
  return Object.fromEntries(namen.map(n => [n, vm.runInContext(n, context)]));
}
const beide = { left: true, right: true };

test("Wischen: Beginn erst ab 8 px aufsummiert und mehr als doppelt so viel waagerecht, laufend solange nicht überwiegend senkrecht", () => {
  const { wischZaehlt } = teil();
  assert.equal(wischZaehlt(10, 2, false), true);
  assert.equal(wischZaehlt(-10, 2, false), true);
  assert.equal(wischZaehlt(8, 0, false), true);
  // PR #88 begann schon bei 2 px in einem Ereignis
  assert.equal(wischZaehlt(2, 0, false), false);
  assert.equal(wischZaehlt(7.9, 0, false), false);
  // schräg: die Liste scrollt wie immer
  assert.equal(wischZaehlt(10, 6, false), false);
  assert.equal(wischZaehlt(10, 5, false), false);
  // einmal begonnen: bis die Bewegung überwiegend senkrecht wird
  assert.equal(wischZaehlt(4, 4, true), true);
  assert.equal(wischZaehlt(3, 4, true), false);
  assert.equal(wischZaehlt(0, 0, true), true);
});

test("Wischen: Karte folgt dem Scrollen, bleibt in der Grenze und geht nicht zu einer Seite ohne Aktion", () => {
  const { wischVersatz, WISCH_MAX } = teil();
  assert.equal(wischVersatz(0, 30, 400, beide), -30);
  assert.equal(wischVersatz(-30, -50, 400, beide), 20);
  assert.equal(wischVersatz(-370, 50, 400, beide), -400 * WISCH_MAX);
  assert.equal(wischVersatz(370, -50, 400, beide), 400 * WISCH_MAX);
  // Archiv im Konto nicht möglich: keine Bewegung nach links, nach rechts geht es
  assert.equal(wischVersatz(0, 30, 400, { left: false, right: true }), 0);
  assert.equal(wischVersatz(0, -30, 400, { left: false, right: true }), 30);
  assert.equal(wischVersatz(10, 30, 400, { left: false, right: true }), 0);
});

test("Wischen: Totzone um die Mitte, danach wechselt die Seite mit der Richtung", () => {
  const { wischSeite } = teil();
  assert.equal(wischSeite(0), null);
  assert.equal(wischSeite(-7), null);
  assert.equal(wischSeite(7), null);
  assert.equal(wischSeite(-8), "left");
  assert.equal(wischSeite(8), "right");
});

test("Wischen: Kapsel blendet bis zur Ruhelage ein und wächst danach mit, Abstand 10 px; volle Schwelle 80 % links, 55 % rechts, nie unter 162 px", () => {
  const { wischFortschritt, wischKapselBreite, wischSchwelle, WISCH_RUHE_PX, WISCH_VOLL_MIN } = teil();
  assert.equal(WISCH_RUHE_PX, 102);
  assert.equal(WISCH_VOLL_MIN, 162);
  assert.equal(wischFortschritt(0), 0);
  assert.equal(wischFortschritt(-51), 0.5);
  assert.equal(wischFortschritt(102), 1);
  assert.equal(wischFortschritt(-300), 1);
  assert.equal(wischKapselBreite(-40), 82);
  assert.equal(wischKapselBreite(-102), 82);
  assert.equal(wischKapselBreite(-200), 180);
  assert.equal(wischSchwelle("left", 400), 320);
  assert.equal(wischSchwelle("right", 400), 220);
  // schmale Liste
  assert.equal(wischSchwelle("left", 150), 162);
  assert.equal(wischSchwelle("right", 200), 162);
});

test("Wischen: Symbol steht ab der vollen Schwelle an der Kartenkante, darunter mittig", () => {
  const { wischRutsch } = teil();
  assert.equal(wischRutsch(0, 400), 0);
  assert.equal(wischRutsch(-319, 400), 0);
  assert.equal(wischRutsch(-320, 400), 1);
  assert.equal(wischRutsch(219, 400), 0);
  assert.equal(wischRutsch(220, 400), 1);
});

test("Wischen: Nachlauf erkennt mehrmals nacheinander kleinere Schritte", () => {
  const { wischNachlauf } = teil();
  assert.equal(wischNachlauf([]), false);
  assert.equal(wischNachlauf([20, 15, 10]), false);
  assert.equal(wischNachlauf([20, 15, 10, 6]), true);
  assert.equal(wischNachlauf([20, 15, 15, 6]), false);
  assert.equal(wischNachlauf([5, 20, 15, 10, 6]), true);
  assert.equal(wischNachlauf([20, 15, 10, 12]), false);
});

// Bewegungen nacheinander (dx in px, je 16 ms), ab t0
function ziehe(wischZustand, z, schritte, breite = 400, t0 = 0, seiten = beide) {
  let t = t0;
  for (const dx of schritte) {
    t += 16;
    z = wischZustand(z, { typ: "bewegung", dx, breite, seiten, t });
  }
  return { z, t };
}

test("Wischen: Zustände – halb gezogen bleibt die Kapsel offen, darunter zurück, ganz gezogen löst die Pause aus", () => {
  const { wischZustand, wischNeu } = teil();
  // 60 px nach links, Pause: offen in der Ruhelage
  let { z, t } = ziehe(wischZustand, wischNeu(), [20, 20, 20]);
  assert.equal(z.phase, "zieht");
  assert.equal(z.seite, "left");
  let p = wischZustand(z, { typ: "pause", t: t + 200 });
  assert.equal(p.phase, "offen");
  assert.equal(p.x, -102);
  // aus der offenen Lage weiter: geht von dort weiter
  ({ z } = ziehe(wischZustand, p, [10], 400, t + 300));
  assert.equal(z.x, -112);
  // unter der halben Schwelle: zurück
  ({ z, t } = ziehe(wischZustand, wischNeu(), [-25, -25]));
  assert.equal(z.seite, "right");
  p = wischZustand(z, { typ: "pause", t: t + 200 });
  assert.equal(p.phase, "zurueck");
  assert.equal(p.x, 0);
  // über die volle Schwelle (rechts 220 px bei 400): voll, nach 0,2 s Ruhe ausgelöst
  ({ z, t } = ziehe(wischZustand, wischNeu(), [-60, -60, -60, -60]));
  assert.equal(z.phase, "voll");
  p = wischZustand(z, { typ: "pause", t: t + 200 });
  assert.equal(p.phase, "aus");
  // noch keine 0,2 s über der Schwelle (Symbol unterwegs): warten
  p = wischZustand(z, { typ: "pause", t: t + 50 });
  assert.equal(p.phase, "voll");
  assert.equal(p.warte, 150);
  // zurückgezogen unter die Schwelle: kein Auslösen
  ({ z, t } = ziehe(wischZustand, z, [100], 400, t));
  assert.equal(z.phase, "zieht");
  assert.notEqual(wischZustand(z, { typ: "pause", t: t + 200 }).phase, "aus");
});

test("Wischen: Nachlauf trägt nie von halb nach voll, auch ein schneller Schubs löst nicht aus", () => {
  const { wischZustand, wischNeu, wischSchwelle } = teil();
  // halb gezogen, dann abklingender Schwung über die Schwelle hinaus
  const { z, t } = ziehe(wischZustand, wischNeu(), [30, 30, 30, 30, 28, 25, 20, 15, 12, 9, 7, 5, 4, 3]);
  assert.equal(z.phase, "zieht");
  assert.ok(Math.abs(z.x) < wischSchwelle("left", 400), `Lage ${z.x}`);
  assert.notEqual(wischZustand(z, { typ: "pause", t: t + 200 }).phase, "aus");
  // gleichmäßig weiter gezogen erreicht die Schwelle
  const v = ziehe(wischZustand, wischNeu(), [40, 40, 40, 40, 40, 40, 40, 40, 40]).z;
  assert.equal(v.phase, "voll");
  // schon voll: weiteres Abklingen hält voll
  const w = ziehe(wischZustand, v, [30, 20, 10, 5]).z;
  assert.equal(w.phase, "voll");
});

// Fingerweg in gleichen Schritten, danach abklingender Schwung (je Ereignis um rate kleiner), auf ganze px gerundet:
// gerundet bleiben Schritte oft gleich (…20, 20, 19, 19…), der alte Nachlauf verlangte streng kleinere
function schwung(finger, schritt, rate) {
  const r = [];
  for (let weg = 0; weg < finger; weg += schritt) {
    r.push(Math.min(schritt, finger - weg));
  }
  for (let v = schritt * (1 - rate); Math.round(v) >= 1; v *= 1 - rate) {
    r.push(Math.round(v));
  }
  return r;
}

test("Wischen: abklingender Schwung mit gleich bleibenden Schritten löst nie aus, auch bei mehreren Abklingraten und schmaler Liste", () => {
  const { wischZustand, wischNeu, wischSchwelle } = teil();
  for (const breite of [400, 600, 200]) {
    for (const rate of [0.03, 0.05, 0.07, 0.1, 0.15]) {
      for (const [finger, schritt] of [[60, 20], [79, 20], [99, 20], [100, 25], [90, 30], [70, 10]]) {
        for (const vz of [1, -1]) {
          const reihe = schwung(finger, schritt, rate).map(d => d * vz);
          const { z, t } = ziehe(wischZustand, wischNeu(), reihe, breite);
          const fall = `Breite ${breite}, Rate ${rate}, Finger ${finger}/${schritt}, Richtung ${vz}, Lage ${z.x}`;
          assert.notEqual(z.phase, "voll", fall);
          assert.ok(Math.abs(z.x) < wischSchwelle(z.seite ?? "left", breite), fall);
          assert.notEqual(wischZustand(z, { typ: "pause", t: t + 200 }).phase, "aus", fall);
        }
      }
    }
  }
});

test("Wischen: schwankende Schritte der Finger erreichen die volle Schwelle, ein deutlicher Anstieg nach erkanntem Nachlauf auch", () => {
  const { wischZustand, wischNeu, wischNachlauf } = teil();
  // Finger ziehen ungleichmäßig (steigt und fällt): kein Nachlauf, voll
  const schwankend = [20, 25, 18, 22, 30, 19, 24, 21, 26, 23, 28, 20, 25, 22, 27];
  let { z, t } = ziehe(wischZustand, wischNeu(), schwankend);
  assert.equal(z.phase, "voll");
  assert.equal(wischZustand(z, { typ: "pause", t: t + 200 }).phase, "aus");
  // gleich bleibende Schritte sind kein Nachlauf (gleichmäßiges Ziehen)
  assert.equal(wischNachlauf([20, 20, 20, 20, 20, 20]), false);
  // gleich bleibend und fallend über das Fenster: Nachlauf
  assert.equal(wischNachlauf([20, 20, 19, 19, 18, 18]), true);
  assert.equal(wischNachlauf([20, 15, 15, 15, 15, 15]), true);
  assert.equal(wischNachlauf([20, 15, 15, 16, 15, 14]), false);
  // erst abklingend (Sperre), dann ziehen die Finger wieder deutlich: erreicht die Schwelle
  ({ z, t } = ziehe(wischZustand, wischNeu(), [30, 30, 30, 28, 25, 22, 20, 18, 16]));
  assert.equal(z.nachlauf, true);
  ({ z } = ziehe(wischZustand, z, [30, 40, 40, 40, 40], 400, t));
  assert.equal(z.phase, "voll");
  // nach der Pause ist die Sperre aufgehoben
  ({ z, t } = ziehe(wischZustand, wischNeu(), [30, 30, 28, 25, 22, 20]));
  assert.equal(z.nachlauf, true);
  const p = wischZustand(z, { typ: "pause", t: t + 200 });
  assert.equal(p.nachlauf, false);
});

test("Wischen: Aktion je Seite – links das eingestellte Ziel, rechts Gelesen erst, wenn alles gelesen ist, sonst alles gelesen", () => {
  const { wischArt, WISCH_TEXT, tr } = teil();
  assert.equal(wischArt("left", "archive", []), "archive");
  assert.equal(wischArt("left", "trash", []), "trash");
  assert.equal(wischArt("left", "bogus", []), "archive");
  assert.equal(wischArt("right", "archive", [true, true]), "unread");
  assert.equal(wischArt("right", "archive", [true, false]), "read");
  assert.equal(wischArt("right", "archive", [false]), "read");
  assert.equal(wischArt("right", "archive", []), "read");
  // Beschriftungen wie Apple Mail, im Englischen ohne Zusatz
  assert.deepEqual(Object.keys(WISCH_TEXT).map(k => tr(WISCH_TEXT[k])), ["Archive", "Trash", "Read", "Unread"]);
});

test("Wischen: Hinausgleiten ab der losgelassenen Lage, beschleunigend bis ganz hinaus, Deckkraft bis 0,65", () => {
  const { wischRaus, NACHRUECK_RAUS_MS } = teil();
  assert.equal(NACHRUECK_RAUS_MS, 185);
  const a = wischRaus(-330, 400, 0);
  assert.equal(a.x, -330);
  assert.equal(a.deckkraft, 1);
  assert.equal(a.fertig, false);
  const m = wischRaus(-330, 400, NACHRUECK_RAUS_MS / 2);
  assert.ok(m.x < -330 && m.x > -380, `Mitte ${m.x}`); // beschleunigend: zur Hälfte der Zeit erst ein Viertel des Wegs
  const e = wischRaus(-330, 400, 500);
  assert.equal(e.x, -420);
  assert.ok(Math.abs(e.deckkraft - 0.65) < 1e-9);
  assert.equal(e.fertig, true);
});

test("Wischen: Archivieren läuft nacheinander, ein Fehler hält die Schlange nicht an", async () => {
  const { wischSchlange } = teil();
  const add = wischSchlange();
  const log = [];
  const auftrag = (n, ms, fehler) => () => new Promise((res, rej) => setTimeout(() => {
    log.push(n);
    fehler ? rej(new Error(n)) : res(n);
  }, ms));
  const p1 = add(auftrag("a", 30));
  const p2 = add(auftrag("b", 5, true));
  const p3 = add(auftrag("c", 1));
  assert.equal(await p1, "a");
  await assert.rejects(p2, /b/);
  assert.equal(await p3, "c");
  assert.deepEqual(log, ["a", "b", "c"]);
});
