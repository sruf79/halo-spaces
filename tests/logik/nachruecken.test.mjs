// Weiches Nachrücken in der Mailliste: Kurve, Versatz über Plätze, Abbilder und Vergleich vorher/nachher
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { NACHRUECK_MS, nachrueckWeg, nachrueckVersatz, nachrueckAbbild, nachrueckVergleich } = lade();

test("nachrueckWeg: 0 am Anfang, 1 am Ende, streng steigend, sanfter Anlauf", () => {
  assert.equal(NACHRUECK_MS, 340);
  assert.equal(nachrueckWeg(0), 0);
  assert.equal(nachrueckWeg(1), 1);
  assert.equal(nachrueckWeg(-1), 0);
  assert.equal(nachrueckWeg(2), 1);
  let vor = 0;
  for (let i = 1; i <= 1000; i++) {
    const x = nachrueckWeg(i / 1000);
    assert.ok(x > vor, `steigt bei ${i}`);
    vor = x;
  }
  // kein harter Start: erster Schritt klein
  assert.ok(nachrueckWeg(1 / 60) < 0.01);
});

test("nachrueckWeg: größter Schritt je Bild bei 60 Bildern rund 8 px bei 72 px Kartenhöhe", () => {
  const bilder = Math.round(NACHRUECK_MS / (1000 / 60));
  let gross = 0;
  for (let i = 1; i <= bilder; i++) {
    gross = Math.max(gross, 72 * (nachrueckWeg(i / bilder) - nachrueckWeg((i - 1) / bilder)));
  }
  assert.ok(gross > 7 && gross < 10.5, String(gross));
});

const H = 72;
const bew = (t, weg, klemm = 0) => ({ t, dauer: NACHRUECK_MS, warte: 0, weg, dazu: [], klemm });

test("nachrueckVersatz: eine Mail weg – darüber still, darunter eine Höhe tiefer, am Ende 0", () => {
  const bs = [bew(0, [2])];
  assert.equal(nachrueckVersatz(bs, 1, 0, H).y, 0);
  assert.equal(nachrueckVersatz(bs, 2, 0, H).y, H);
  assert.equal(nachrueckVersatz(bs, 5, 0, H).y, H);
  assert.equal(nachrueckVersatz(bs, 2, NACHRUECK_MS, H).y, 0);
  const mitte = nachrueckVersatz(bs, 2, NACHRUECK_MS / 2, H).y;
  assert.ok(mitte > 0 && mitte < H);
});

test("nachrueckVersatz: drei auf einmal (verteilt) – gleiche Dauer, Versatz je Zahl der Lücken darüber", () => {
  const bs = [bew(0, [1, 3, 4])];
  assert.equal(nachrueckVersatz(bs, 0, 0, H).y, 0);
  assert.equal(nachrueckVersatz(bs, 1, 0, H).y, H); // alte 2
  assert.equal(nachrueckVersatz(bs, 2, 0, H).y, 3 * H); // alte 5
  assert.equal(nachrueckVersatz(bs, 2, NACHRUECK_MS, H).y, 0);
});

test("nachrueckVersatz: ans Ende gescrollt – Karten darüber rücken von oben nach", () => {
  const bs = [bew(0, [9], -H)];
  assert.equal(nachrueckVersatz(bs, 3, 0, H).y, -H);
  assert.equal(nachrueckVersatz(bs, 3, NACHRUECK_MS, H).y, 0);
});

// Bildschirmlage jeder Mail Bild für Bild: dreimal schnell gelöscht, kein Sprung, Endlage = Ruhezustand
test("nachrueckVersatz: schnell mehrfach gelöscht – jede Mail gleitet ohne Sprung, am Ende an ihrem Platz", () => {
  // 12 Mails a..l; Löschungen bei t = 0 (Platz 2), 60 ms (Platz 2), 130 ms (Platz 0) – Plätze der jeweils aktuellen Liste
  const folge = [[0, 2], [60, 2], [130, 0]];
  let liste = [..."abcdefghijkl"];
  const listen = [liste];
  for (const [, p] of folge) {
    liste = liste.filter((_, i) => i != p);
    listen.push(liste);
  }
  const lage = new Map();
  for (let t = 0; t <= 600; t += 1000 / 60) {
    const bs = folge.filter(([s]) => s <= t).map(([s, p]) => bew(s, [p]));
    const aktuell = listen[bs.length];
    aktuell.forEach((m, i) => {
      const y = i * H + nachrueckVersatz(bs, i, t, H).y;
      if (lage.has(m)) {
        // je laufender Bewegung höchstens rund 8 px je Bild, sie addieren sich
        assert.ok(Math.abs(y - lage.get(m)) <= 8.5 * bs.length, `${m} springt bei ${t}: ${lage.get(m)} -> ${y}`);
        assert.ok(y <= lage.get(m) + 1e-9, `${m} läuft zurück bei ${t}`);
      }
      lage.set(m, y);
    });
  }
  listen.at(-1).forEach((m, i) => assert.equal(lage.get(m), i * H));
});

test("nachrueckAbbild: Abbild schließt sich von unten, Nachbar-Abbilder lückenlos", () => {
  const bs = [bew(0, [2, 3])];
  const a = nachrueckAbbild(bs, 0, 2, 0, H), b = nachrueckAbbild(bs, 0, 3, 0, H);
  assert.equal(a.top, 2 * H);
  assert.equal(a.hoch, H);
  assert.equal(b.top, a.top + a.hoch);
  const m = NACHRUECK_MS / 2;
  const a2 = nachrueckAbbild(bs, 0, 2, m, H), b2 = nachrueckAbbild(bs, 0, 3, m, H);
  assert.ok(Math.abs(b2.top - (a2.top + a2.hoch)) < 1e-9);
  // die Karte darunter schließt genau an das zweite Abbild an
  assert.ok(Math.abs(2 * H + nachrueckVersatz(bs, 2, m, H).y - (b2.top + b2.hoch)) < 1e-9);
  assert.equal(nachrueckAbbild(bs, 0, 2, NACHRUECK_MS, H).hoch, 0);
});

test("nachrueckVergleich: Bewegung nur bei wirklich verschwundenen Mails und gleichmäßigem Aufrücken", () => {
  const e = (alt, neu) => ({ alt, neu });
  assert.deepEqual([...nachrueckVergleich([e(0, 0), e(1, null), e(2, 1), e(3, 2)])], [1]);
  assert.deepEqual([...nachrueckVergleich([e(0, null), e(1, null), e(2, 0), e(3, null), e(4, 1)])], [0, 1, 3]);
  // nichts verschwunden (Sortieren, neue Mail oben)
  assert.equal(nachrueckVergleich([e(0, 1), e(1, 2)]), null);
  // noch im Ordner, nur nicht mehr sichtbar (Filter, Zuklappen)
  assert.equal(nachrueckVergleich([e(0, 0), e(1, undefined), e(2, 1)]), null);
  // gelöscht und zugleich umsortiert
  assert.equal(nachrueckVergleich([e(0, null), e(1, 1), e(2, 0)]), null);
  // gelöscht und oben eine neue Mail
  assert.equal(nachrueckVergleich([e(0, 1), e(1, null), e(2, 2)]), null);
});
