// Natürliche Eingabe im Schnellformular (parseNatural): Titel ohne Datum, Beginn, Ende, ganztägig, Dauer
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { parseNatural } = lade();
const NOW = new Date(2026, 10, 5, 10, 0); // Donnerstag, 5. November 2026, 10:00
const at = (d, h, m = 0) => new Date(2026, 10, d, h, m).getTime();

test("Natürlich: „Lunch mit Anna morgen 12 Uhr“ → morgen 12–13 Uhr", () => {
  const r = parseNatural("Lunch mit Anna morgen 12 Uhr", NOW);
  assert.equal(r.title, "Lunch mit Anna");
  assert.equal(r.start.getTime(), at(6, 12));
  assert.equal(r.end.getTime(), at(6, 13));
  assert.equal(r.allDay, false);
});

test("Natürlich: Englisch „Meeting tomorrow 3pm“", () => {
  const r = parseNatural("Meeting tomorrow 3pm", NOW);
  assert.equal(r.title, "Meeting");
  assert.equal(r.start.getTime(), at(6, 15));
});

test("Natürlich: Datum „17.11. 9:30“ und Zeitraum „von 10 bis 12“", () => {
  const a = parseNatural("Zahnarzt 17.11. 9:30", NOW);
  assert.equal(a.title, "Zahnarzt");
  assert.equal(a.start.getTime(), at(17, 9, 30));
  const b = parseNatural("Workshop von 10 bis 12", NOW);
  assert.equal(b.start.getTime(), at(5, 10));
  assert.equal(b.end.getTime(), at(5, 12));
});

test("Natürlich: „übermorgen ganztägig“ und „Freitag für 2 Stunden“", () => {
  const a = parseNatural("Urlaub übermorgen ganztägig", NOW);
  assert.equal(a.title, "Urlaub");
  assert.equal(a.allDay, true);
  assert.equal(a.start.getTime(), at(7, 0));
  const b = parseNatural("Call Freitag für 2 Stunden", NOW);
  assert.equal(b.title, "Call");
  assert.equal(b.duration, 120);
  assert.equal(b.start.getTime(), at(6, 0));
});

test("Natürlich: ungültiges Datum („31.02.“, „0.5.“, „17.13.“, „31. Februar“, „Feb 30“) wird nicht erkannt statt in den Folgemonat zu rutschen", () => {
  for (const text of ["Termin 31.02.", "Termin 0.5.", "Termin 17.13.", "Termin 31.4.2027", "Party 31. Februar", "Feb 30 lunch"]) {
    const r = parseNatural(text, NOW);
    assert.equal(r.title, text, text);
    assert.equal(r.start, undefined, text);
  }
  // gültige Grenzfälle bleiben
  assert.equal(parseNatural("Silvester 31.12.", NOW).start.getTime(), new Date(2026, 11, 31).getTime());
  assert.equal(parseNatural("Schalttag 29.2.2028", NOW).start.getTime(), new Date(2028, 1, 29).getTime());
});

test("Natürlich: „nächsten Donnerstag“/„next Thursday“ ist der Tag in der nächsten Kalenderwoche, ohne Zusatz das nächste Vorkommen", () => {
  // Woche ab Montag (calendar.week.start = 1); NOW ist Donnerstag, 5.11.: nächste Woche 9.–15.11.
  const tag = text => parseNatural(text, NOW).start.getDate();
  assert.equal(tag("Lunch Freitag"), 6);
  assert.equal(tag("Lunch next Friday"), 13);
  assert.equal(tag("Lunch nächsten Freitag"), 13);
  assert.equal(tag("Lunch Donnerstag"), 12);
  assert.equal(tag("Lunch nächsten Donnerstag"), 12);
  assert.equal(tag("Lunch next Monday"), 9);
  assert.equal(tag("Lunch nächster Sonntag"), 15);
  assert.equal(parseNatural("Lunch next Friday", NOW).title, "Lunch");
  // Woche ab Sonntag: gemessen mit der Datumserkennung von macOS am Mittwoch, 18.11.2026
  const us = lade({ prefs: { "calendar.week.start": 0 } }).parseNatural;
  const MI = new Date(2026, 10, 18, 3, 0);
  const erwartet = { "Lunch next Thursday": 26, "Lunch Thursday": 19, "Lunch next Saturday": 28, "Lunch Saturday": 21,
    "Lunch next Wednesday": 25, "Lunch Wednesday": 25, "Lunch next Monday": 23, "Lunch next Sunday": 22, "Lunch next Tuesday": 24 };
  for (const [text, d] of Object.entries(erwartet)) {
    assert.equal(us(text, MI).start.getDate(), d, text);
  }
});

test("Natürlich: „29.2.“ ohne Jahr im Jahr vor einem Schaltjahr → 29. Februar des Schaltjahres, sonst nicht erkannt", () => {
  const vorSchaltjahr = new Date(2027, 10, 18, 10, 0); // 18. November 2027, nächster 29.2. ist 2028
  for (const text of ["Schalttag 29.2.", "Schalttag 29. Februar", "Leap day Feb 29"]) {
    const r = parseNatural(text, vorSchaltjahr);
    assert.equal(r.start?.getTime(), new Date(2028, 1, 29).getTime(), text);
  }
  // im Schaltjahr selbst vor dem 29.2. weiterhin dieses Jahr
  assert.equal(parseNatural("Schalttag 29.2.", new Date(2028, 0, 10)).start.getTime(), new Date(2028, 1, 29).getTime());
  // kein Schaltjahr als nächstes Vorkommen: nicht erkannt statt still 1. März
  for (const now of [NOW, new Date(2027, 0, 15), new Date(2028, 2, 1)]) {
    const r = parseNatural("Schalttag 29.2.", now);
    assert.equal(r.start, undefined, String(now));
    assert.equal(r.title, "Schalttag 29.2.");
  }
});

test("Natürlich: Uhrzeit ohne Datum gilt am angeklickten Tag, ein Datum im Text geht vor und zählt ab heute", () => {
  const TAG = new Date(2026, 10, 26, 11, 0); // angeklickter Tag in drei Wochen
  const a = parseNatural("Zahnarzt 10 Uhr", NOW, TAG);
  assert.equal(a.title, "Zahnarzt");
  assert.equal(a.start.getTime(), at(26, 10));
  assert.equal(a.end.getTime(), at(26, 11));
  assert.equal(parseNatural("Workshop von 10 bis 12", NOW, TAG).start.getTime(), at(26, 10));
  const g = parseNatural("Urlaub ganztägig", NOW, TAG);
  assert.equal(g.allDay, true);
  assert.equal(g.start.getTime(), at(26, 0));
  assert.equal(parseNatural("Zahnarzt morgen 10 Uhr", NOW, TAG).start.getTime(), at(6, 10));
  assert.equal(parseNatural("Zahnarzt Freitag 10 Uhr", NOW, TAG).start.getTime(), at(6, 10));
  assert.equal(parseNatural("Zahnarzt heute 18 Uhr", NOW, TAG).start.getTime(), at(5, 18));
  assert.equal(parseNatural("Zahnarzt 10 Uhr", NOW).start.getTime(), at(5, 10)); // ohne Tag: heute
});

test("Natürlich: ein Zahlenbereich ist nur mit „von/um“, „:“, am/pm oder „Uhr“ eine Uhrzeit", () => {
  for (const text of ["Kapitel 3-4 lesen", "10-12 Personen einladen", "Besprechung 9-5", "Urlaub 3.10-5.10", "Version 1.10-2.00", "Gruppe 2 bis 4"]) {
    const r = parseNatural(text, NOW);
    assert.equal(r.title, text);
    assert.equal(r.start, undefined, text);
  }
  const zeit = text => {
    const r = parseNatural(text, NOW);
    return [r.title, r.start?.getTime(), r.end?.getTime()];
  };
  assert.deepEqual(zeit("Lesen 3-4 Uhr"), ["Lesen", at(5, 3), at(5, 4)]);
  assert.deepEqual(zeit("Lesen um 3-4"), ["Lesen", at(5, 3), at(5, 4)]);
  assert.deepEqual(zeit("Lesen 10:30-12"), ["Lesen", at(5, 10, 30), at(5, 12)]);
  assert.deepEqual(zeit("Lesen 10-12:30"), ["Lesen", at(5, 10), at(5, 12, 30)]);
  assert.deepEqual(zeit("Call 2-4pm"), ["Call", at(5, 14), at(5, 16)]);
  assert.deepEqual(zeit("Lesen 10.30-12.00 Uhr"), ["Lesen", at(5, 10, 30), at(5, 12)]);
  // der erste Bereich ohne Angabe bleibt im Titel, der zweite gilt
  assert.deepEqual(zeit("Seite 3-4 von 10-12 Uhr"), ["Seite 3-4", at(5, 10), at(5, 12)]);
  assert.deepEqual(zeit("10-12 Personen um 18 Uhr"), ["10-12 Personen", at(5, 18), at(5, 19)]);
});

test("Natürlich: Vorname „Jan“, „April“, „August“ vor einer Uhrzeit ist kein Monat", () => {
  const zeit = text => {
    const r = parseNatural(text, NOW);
    return [r.title, r.start?.getTime(), r.allDay];
  };
  assert.deepEqual(zeit("Meeting mit Jan 10 Uhr"), ["Meeting mit Jan", at(5, 10), false]);
  assert.deepEqual(zeit("Lunch with April 12:30"), ["Lunch with April", at(5, 12, 30), false]);
  assert.deepEqual(zeit("Lunch with April 2pm"), ["Lunch with April", at(5, 14), false]);
  assert.deepEqual(zeit("Treffen August 10-12 Uhr"), ["Treffen August", at(5, 10), false]);
  // Datum bleibt Datum
  assert.deepEqual(zeit("Lunch Nov 17"), ["Lunch", at(17, 0), true]);
  assert.deepEqual(zeit("Lunch Nov 17 14:00"), ["Lunch", at(17, 14), false]);
  assert.deepEqual(zeit("Lunch Nov 17 10 Uhr"), ["Lunch", at(17, 10), false]);
  assert.deepEqual(zeit("Lunch November 17th, 2026"), ["Lunch", at(17, 0), true]);
});
