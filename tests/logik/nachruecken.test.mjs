// Weiches Nachrücken in der Mailliste: Kurve, Versatz über Plätze, Abbilder und Vergleich vorher/nachher
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { NACHRUECK_MS, nachrueckWeg, nachrueckVersatz, nachrueckAbbild, nachrueckVergleich, nachrueckOeffnen, nachrueckAnmelden,
  nachrueckAbmelden, nachrueckWarte, NACHRUECK_FLUECHTIG, nachrueckKlassen } = lade();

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
  assert.deepEqual(nachrueckVergleich([e(0, 0), e(1, null), e(2, 1), e(3, 2)]).weg, [1]);
  assert.deepEqual(nachrueckVergleich([e(0, null), e(1, null), e(2, 0), e(3, null), e(4, 1)]).weg, [0, 1, 3]);
  // nichts verschwunden (Sortieren, neue Mail oben)
  assert.equal(nachrueckVergleich([e(0, 1), e(1, 2)]), null);
  // noch im Ordner, nur nicht mehr sichtbar (Filter, Zuklappen)
  assert.equal(nachrueckVergleich([e(0, 0), e(1, undefined), e(2, 1)]), null);
  // gelöscht und zugleich umsortiert
  assert.equal(nachrueckVergleich([e(0, null), e(1, 1), e(2, 0)]), null);
  // gelöscht und oben eine neue Mail
  assert.equal(nachrueckVergleich([e(0, 1), e(1, null), e(2, 2)]), null);
});

test("nachrueckVergleich: Rückgängig – zurückgeholte Mail öffnet ihren Platz, die übrigen rücken genau darum hinunter", () => {
  const e = (alt, neu) => ({ alt, neu });
  assert.deepEqual(JSON.parse(JSON.stringify(nachrueckVergleich([e(0, 0), e(1, 2), e(2, 3)], [1]))), { weg: [], dazu: [1] });
  // ohne bekannte Mail: neue Mail oben, keine Bewegung
  assert.equal(nachrueckVergleich([e(0, 1), e(1, 2)]), null);
  // zurückgeholt, aber die übrigen passen nicht dazu (zugleich umsortiert)
  assert.equal(nachrueckVergleich([e(0, 0), e(1, 3), e(2, 2)], [1]), null);
});

test("nachrueckVersatz/nachrueckOeffnen: Rückgängig – Lücke öffnet sich weich, die Karte blendet ein, Ende in Ruhe", () => {
  const b = { t: 0, dauer: NACHRUECK_MS, warte: 0, weg: [], dazu: [2], klemm: 0 };
  const bs = [b];
  assert.equal(nachrueckVersatz(bs, 1, 0, H).y, 0);
  assert.equal(nachrueckVersatz(bs, 3, 0, H).y, -H); // Karte darunter steht noch am alten Platz
  assert.equal(nachrueckVersatz(bs, 2, 0, H).b, b); // die zurückgeholte öffnet sich
  assert.equal(nachrueckVersatz(bs, 3, NACHRUECK_MS, H).y, 0);
  const o0 = nachrueckOeffnen(b, 0, H), om = nachrueckOeffnen(b, NACHRUECK_MS / 2, H), o1 = nachrueckOeffnen(b, NACHRUECK_MS, H);
  assert.equal(o0.clip, H);
  assert.equal(o0.opacity, 0);
  assert.ok(om.clip > 0 && om.clip < H && om.opacity > 0 && om.opacity <= 1);
  assert.equal(o1.clip, 0);
  assert.equal(o1.opacity, 1);
  // die Unterkante der sich öffnenden Karte liegt genau auf der Oberkante der Karte darunter
  const m = NACHRUECK_MS / 3;
  assert.ok(Math.abs(2 * H + (H - nachrueckOeffnen(b, m, H).clip) - (3 * H + nachrueckVersatz(bs, 3, m, H).y)) < 1e-9);
});

// Zufallsfolgen schneller Änderungen (1–3 Mails weg, eine zurück, Klemme am Ende): im Moment jeder neuen Änderung
// steht jede bleibende Mail genau dort, wo sie vorher stand (kein Sprung), am Ende alle in Ruhe
test("nachrueckVersatz: Zufallsfolgen – kein Sprung beim Hinzukommen einer Änderung, Endlage immer der Ruhezustand", () => {
  let seed = 7;
  const zufall = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let lauf = 0; lauf < 400; lauf++) {
    let liste = Array.from({ length: 20 }, (_, i) => `m${lauf}-${i}`);
    const entfernt = [];
    const bs = [];
    let t = 0;
    const lage = (l, zeit) => new Map(l.map((m, i) => [m, i * H + nachrueckVersatz(bs, i, zeit, H).y]));
    for (let k = 0; k < 4; k++) {
      t += zufall(200);
      const vorher = lage(liste, t);
      let b;
      if (k == 3 && entfernt.length) {
        const m = entfernt.pop(), p = zufall(liste.length + 1);
        liste = [...liste.slice(0, p), m, ...liste.slice(p)];
        b = { t, dauer: NACHRUECK_MS, warte: 0, weg: [], dazu: [p], klemm: 0 };
      } else {
        const zahl = 1 + zufall(3), weg = [];
        while (weg.length < zahl) {
          const p = zufall(liste.length);
          if (!weg.includes(p)) weg.push(p);
        }
        weg.sort((a, c) => a - c);
        entfernt.push(...weg.map(p => liste[p]));
        liste = liste.filter((_, i) => !weg.includes(i));
        b = { t, dauer: NACHRUECK_MS, warte: 0, weg, dazu: [], klemm: zufall(4) == 0 ? -H * zahl : 0 };
      }
      bs.push(b);
      const nachher = lage(liste, t);
      for (const [m, y] of nachher) {
        if (vorher.has(m)) {
          assert.ok(Math.abs(y - vorher.get(m) - b.klemm) < 1e-6, `Lauf ${lauf}, Änderung ${k}: ${m} springt ${vorher.get(m)} -> ${y}`);
        }
      }
    }
    for (const [m, y] of lage(liste, t + NACHRUECK_MS + 1)) {
      assert.equal(y, liste.indexOf(m) * H);
    }
  }
});

test("nachrueckAnmelden/nachrueckWarte/nachrueckAbmelden: Wischen meldet vorher an, Nachrücken wartet die Restzeit", () => {
  const reg = new Map();
  nachrueckAnmelden(reg, ["a", "b", null], { warte: 100, seit: 1000, x: -40 });
  assert.equal(reg.size, 2);
  // 30 ms später fällt a weg: 70 ms Rest, Lage der Karte und Zeit des Auslösens mitgeliefert (das Abbild gleitet
  // von dort weiter hinaus), Anmeldung verbraucht
  assert.deepEqual({ ...nachrueckWarte(reg, ["a"], 1030) }, { warte: 70, x: -40, seit: 1000 });
  assert.equal(reg.has("a"), false);
  // nicht angemeldet: kein Warten
  assert.equal(nachrueckWarte(reg, ["c"], 1030), null);
  // nach Ablauf der Wartezeit: 0, nie negativ
  assert.equal(nachrueckWarte(reg, ["b"], 1500).warte, 0);
  // Löschen gescheitert: abmelden
  nachrueckAnmelden(reg, ["d"], { warte: 100, seit: 2000 });
  nachrueckAbmelden(reg, ["d"]);
  assert.equal(nachrueckWarte(reg, ["d"], 2010), null);
  // alte Anmeldungen verfallen
  nachrueckAnmelden(reg, ["e"], { warte: 100, seit: 0 });
  assert.equal(nachrueckWarte(reg, ["e"], 70000), null);
  // mit Wartezeit beginnt die Bewegung erst danach
  const b = { t: 0, dauer: NACHRUECK_MS, warte: 100, weg: [1], dazu: [], klemm: 0 };
  assert.equal(nachrueckVersatz([b], 1, 100, H).y, H);
  assert.equal(nachrueckVersatz([b], 1, 100 + NACHRUECK_MS, H).y, 0);
});

test("nachrueckKlassen: Abbild ohne flüchtige Zustände (Finger, Ziehen), Auswahl und Gelesen bleiben", () => {
  assert.equal(nachrueckKlassen("card-layout selected current unread mc-touch-held mc-touch-lift flagged"),
    "card-layout selected current unread flagged");
  assert.equal(nachrueckKlassen("children collapsed drop-target mc-touch-drop"), "children collapsed");
  assert.equal(nachrueckKlassen("  read   new "), "read new");
  assert.equal(nachrueckKlassen(""), "");
  assert.equal(nachrueckKlassen(undefined), "");
  for (const k of NACHRUECK_FLUECHTIG) {
    assert.equal(nachrueckKlassen(`selected ${k}`), "selected", k);
  }
});
