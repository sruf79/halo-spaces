// Wischen auf Karten der Mailliste: reine Logik (extension/api/mailwischen.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Wischen: Beginn nur bei deutlich waagerechter Bewegung, laufend solange nicht überwiegend senkrecht", () => {
  const { wischZaehlt } = lade();
  assert.equal(wischZaehlt(10, 2, false), true);
  assert.equal(wischZaehlt(-10, 2, false), true);
  // schräg: die Liste scrollt wie immer
  assert.equal(wischZaehlt(10, 6, false), false);
  assert.equal(wischZaehlt(10, 5, false), false);
  // zu klein, um eine Absicht zu zeigen
  assert.equal(wischZaehlt(1, 0, false), false);
  // einmal begonnen: bis die Bewegung überwiegend senkrecht wird
  assert.equal(wischZaehlt(4, 4, true), true);
  assert.equal(wischZaehlt(3, 4, true), false);
  assert.equal(wischZaehlt(0, 0, true), true);
});

test("Wischen: Karte folgt dem Scrollen, bleibt in der Grenze und steht still ohne Aktion", () => {
  const { wischVersatz, WISCH_MAX } = lade();
  const beide = { left: "archive", right: "read" };
  // Rad deltaX > 0 (Inhalt nach links): Karte nach links
  assert.equal(wischVersatz(0, 30, 400, beide), -30);
  assert.equal(wischVersatz(-30, -50, 400, beide), 20);
  // Grenze
  assert.equal(wischVersatz(-230, 50, 400, beide), -400 * WISCH_MAX);
  assert.equal(wischVersatz(230, -50, 400, beide), 400 * WISCH_MAX);
  // Seite ohne Aktion: keine Bewegung dorthin
  assert.equal(wischVersatz(0, 30, 400, { left: "none", right: "read" }), 0);
  assert.equal(wischVersatz(0, -30, 400, { left: "archive", right: "none" }), 0);
  // die andere Seite geht weiter
  assert.equal(wischVersatz(0, -30, 400, { left: "none", right: "read" }), 30);
  // von einer Seite ohne Aktion zurück über die Mitte: bleibt bei 0 statt zu überspringen
  assert.equal(wischVersatz(10, 30, 400, { left: "none", right: "read" }), 0);
});

test("Wischen: Schwelle löst je Richtung aus, Fortschritt wächst bis 1", () => {
  const { wischEntscheid, wischFortschritt, WISCH_SCHWELLE } = lade();
  const breite = 500;
  const grenze = breite * WISCH_SCHWELLE;
  assert.equal(wischEntscheid(0, breite), null);
  assert.equal(wischEntscheid(-(grenze - 1), breite), null);
  assert.equal(wischEntscheid(-grenze, breite), "left");
  assert.equal(wischEntscheid(grenze, breite), "right");
  assert.equal(wischEntscheid(grenze - 1, breite), null);
  // Breite unbekannt: nie auslösen
  assert.equal(wischEntscheid(-999, 0), null);
  assert.equal(wischEntscheid(-999, NaN), null);
  assert.equal(wischFortschritt(0, breite), 0);
  assert.equal(wischFortschritt(-grenze / 2, breite), 0.5);
  assert.equal(wischFortschritt(grenze * 3, breite), 1);
  assert.equal(wischFortschritt(10, 0), 0);
});

test("Wischen: Einstellung und Beschriftung", () => {
  const { wischAktion, wischText } = lade();
  assert.equal(wischAktion("delete", "archive"), "delete");
  assert.equal(wischAktion("none", "archive"), "none");
  // unbekannter oder leerer Wert: Standard
  assert.equal(wischAktion("bogus", "archive"), "archive");
  assert.equal(wischAktion("", "read"), "read");
  assert.equal(wischText("archive", false, false), "Archive");
  assert.equal(wischText("delete", false, false), "Delete");
  // zeigt, was der Wisch jetzt täte
  assert.equal(wischText("read", false, false), "Mark as Read");
  assert.equal(wischText("read", true, false), "Mark as Unread");
  assert.equal(wischText("star", false, false), "Star");
  assert.equal(wischText("star", false, true), "Remove Star");
  assert.equal(wischText("none", false, false), "");
});

test("Wischen: Totzone um die Mitte, danach wechselt die Aktion mit der Richtung", () => {
  const { wischSeite, wischVersatz } = lade();
  const beide = { left: "archive", right: "read" };
  assert.equal(wischSeite(0), null);
  assert.equal(wischSeite(-7), null);
  assert.equal(wischSeite(7), null);
  assert.equal(wischSeite(-8), "left");
  assert.equal(wischSeite(8), "right");
  // über die Mitte zurück: die Karte folgt, die Gegenaktion erscheint erst hinter der Totzone
  let x = wischVersatz(0, 40, 400, beide); // 40 Pixel nach links
  assert.equal(wischSeite(x), "left");
  x = wischVersatz(x, -45, 400, beide); // 5 Pixel nach rechts: noch Totzone
  assert.equal(x, 5);
  assert.equal(wischSeite(x), null);
  x = wischVersatz(x, -30, 400, beide);
  assert.equal(wischSeite(x), "right");
});

test("Wischen: Geschwindigkeit wird geglättet, Schnipsen braucht Tempo, Richtung und ein Stück Weg", () => {
  const { wischGeschw, wischFlick } = lade();
  // 30 px nach links in 10 ms = -3 px/ms; geglättet aus 0 ergibt -1.8
  assert.ok(Math.abs(wischGeschw(0, 30, 10) - -1.8) < 1e-9);
  // sehr kurze Zeitabstände zählen wie 4 ms (keine unendliche Geschwindigkeit)
  assert.ok(Math.abs(wischGeschw(0, 8, 0) - -1.2) < 1e-9);
  // langsames Wischen: kein Schnipsen
  assert.equal(wischFlick(-100, -0.3, 500), null);
  // schnell, aber noch kaum ausgelenkt (< 12 %)
  assert.equal(wischFlick(-20, -3, 500), null);
  // schnell und ein Stück weit: löst aus
  assert.equal(wischFlick(-80, -2, 500), "left");
  assert.equal(wischFlick(80, 2, 500), "right");
  // schnell, aber Karte läuft gerade zurück: nicht auslösen
  assert.equal(wischFlick(-80, 2, 500), null);
  assert.equal(wischFlick(-80, -2, 0), null);
});

test("Wischen: Symbol rutscht in der zweiten Hälfte des Wegs zur Kartenkante", () => {
  const { wischRutsch, WISCH_SCHWELLE } = lade();
  const breite = 500;
  const t = breite * WISCH_SCHWELLE;
  assert.equal(wischRutsch(0, breite), 0);
  assert.equal(wischRutsch(-t * 0.5, breite), 0);
  assert.ok(Math.abs(wischRutsch(-t * 0.75, breite) - 0.5) < 1e-9);
  assert.equal(wischRutsch(t, breite), 1);
  assert.equal(wischRutsch(t * 2, breite), 1);
  assert.equal(wischRutsch(5, 0), 0);
});

test("Wischen: Symbol und Farbe zur Beschriftung, Abstand des Inhalts", () => {
  const { wischIcon, wischInhaltBreite, wischAbstand } = lade();
  assert.equal(wischIcon("Archive"), "archive");
  assert.equal(wischIcon("Delete"), "delete");
  assert.equal(wischIcon("Mark as Read"), "read");
  assert.equal(wischIcon("Mark as Unread"), "unread");
  assert.equal(wischIcon("Star"), "star");
  assert.equal(wischIcon("Remove Star"), "star");
  // kurze Beschriftung: mindestens Symbolbreite; lange wächst
  assert.equal(wischInhaltBreite("Hi"), 26);
  assert.ok(wischInhaltBreite("Als ungelesen markieren") > 100);
  // Ruhelage 12 px, beim Rutschen bis an die Kartenkante (Streifen 200, Inhalt 70: 12 + 106)
  assert.equal(wischAbstand(200, 70, 0), 12);
  assert.equal(wischAbstand(200, 70, 1), 12 + (200 - 24 - 70));
  assert.equal(wischAbstand(200, 70, 0.5), 12 + 0.5 * (200 - 24 - 70));
  // zu schmaler Streifen: kein negativer Weg, Inhalt bleibt am Rand
  assert.equal(wischAbstand(30, 70, 1), 12);
});

test("Wischen: Text der Rückgängig-Pille", () => {
  const { wischPilleText } = lade();
  const J = JSON.stringify;
  assert.equal(J(wischPilleText("archive", 1, "Rechnung Dezember")), J(["Archived “{s}”", { s: "Rechnung Dezember" }]));
  assert.equal(J(wischPilleText("delete", 1, "  Hallo  ")), J(["Deleted “{s}”", { s: "Hallo" }]));
  // ohne Betreff nur die Tat
  assert.equal(J(wischPilleText("archive", 1, "")), J(["Archived", null]));
  assert.equal(J(wischPilleText("delete", 1, undefined)), J(["Deleted", null]));
  // mehrere Mails (zugeklappte Konversation): Anzahl statt Betreff
  assert.equal(J(wischPilleText("archive", 4, "egal")), J(["{n} messages archived", { n: 4 }]));
  assert.equal(J(wischPilleText("delete", 2, "egal")), J(["{n} messages deleted", { n: 2 }]));
});
