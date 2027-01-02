// Mehrwochen-Ansicht stufenlos scrollen (hookMultiweekScroll in extension/api/kalender.js): Trackpad, Mausrad, Finger,
// Einrasten, Schwung, Neuaufbau, Monatsnamen; Ansicht und Uhr sind Attrappen (mehrwochen-attrappe.mjs, Woche 100 px)
import { test } from "node:test";
import assert from "node:assert/strict";
import { ansicht, tag } from "./mehrwochen-attrappe.mjs";

const START = -1200; // zwölf Puffer-Wochen über dem Bild
function bereit(opt) {
  const a = ansicht(opt);
  a.einhaengen();
  a.v.goToDay(tag("2026-10-15"));
  return a;
}

test("Mehrwochen-Scrollen: in Ruhe steht die Woche des Ersten oben, der Kopf nennt den Monat, Tage anderer Monate sind grau", () => {
  const a = bereit();
  assert.equal(a.v.hasAttribute("mc-mw-scroll"), true);
  assert.equal(a.v.style.getPropertyValue("--mc-mw-row"), "100.00px");
  assert.equal(a.lage(), START);
  assert.equal(a.titel.textContent, "October 2026");
  const grau = d => a.v.findDayBoxForDate(tag(d)).hasAttribute("mc-other");
  assert.deepEqual(["2026-09-30", "2026-10-01", "2026-10-31", "2026-11-01"].map(grau), [true, false, false, true]);
  // Monatsname an jedem Ersten im geladenen Bereich, der im Kopf gezeigte ausgeblendet; „31. Okt.“ verliert seinen Monat
  const namen = a.v.querySelectorAll(".mc-mw-monthlabel");
  assert.deepEqual(namen.map(n => n.textContent), ["August 2026", "September 2026", "October 2026", "November 2026", "December 2026", "January 2027"]);
  assert.deepEqual(namen.filter(n => n.hasAttribute("mc-mw-top")).map(n => n.textContent), ["October 2026"]);
  assert.equal(a.v.findDayBoxForDate(tag("2026-10-31")).showMonthLabel, false);
  assert.equal(a.v.findDayBoxForDate(tag("2026-11-01")).showMonthLabel, true);
});

test("Mehrwochen-Scrollen: das Trackpad schiebt pixelgenau, danach rastet die nächste Woche ein; Bereich und gewählter Tag folgen", () => {
  const a = bereit();
  const aufbau = a.ruf.aufbau;
  const ev = a.rad(130);
  assert.equal(ev.defaultPrevented && ev.gestoppt, true);
  a.win.weiter(16);
  assert.equal(a.lage(), START - 130);
  assert.equal(a.v.querySelector("calendar-day-label").style.transform, "translate3d(0, 1330.00px, 0)"); // Kopfzeile steht still
  assert.equal(a.v.hasAttribute("mc-mw-moving"), true);
  assert.equal(a.v.__mcScrollBusy(), true);
  a.win.weiter(1000);
  assert.equal(a.lage(), START - 100);
  assert.deepEqual([a.sichtbar(), a.gewaehlt()], ["2026-10-05..2026-11-15", "2026-10-22"]);
  assert.equal(a.ruf.bereich.at(-1), "2026-10-05..2026-11-15");
  assert.equal(a.v.hasAttribute("mc-mw-moving"), false);
  assert.equal(a.v.__mcScrollBusy(), false);
  assert.equal(a.ruf.aufbau, aufbau); // ohne Neuaufbau
});

test("Mehrwochen-Scrollen: der Kopf wechselt, sobald die Woche des nächsten Ersten oben ankommt", () => {
  const a = bereit();
  a.rad(399);
  a.win.weiter(16);
  assert.equal(a.titel.textContent, "October 2026");
  a.rad(1);
  a.win.weiter(16);
  assert.equal(a.titel.textContent, "November 2026"); // Woche 26.10. bis 1.11.
  assert.deepEqual(a.v.querySelectorAll(".mc-mw-monthlabel[mc-mw-top]").map(n => n.textContent), ["November 2026"]);
});

test("Mehrwochen-Scrollen: mit Zusatztaste, ohne senkrechten Weg oder verborgen bleibt das Rad bei Thunderbird", () => {
  const a = bereit();
  for (const mehr of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { deltaY: 0 }]) {
    assert.equal(a.rad(100, mehr).defaultPrevented, false);
  }
  a.v.sichtbar = false;
  assert.equal(a.rad(100).defaultPrevented, false);
  a.win.weiter(500);
  assert.equal(a.v.__mcScrollPos(), 0);
});

test("Mehrwochen-Scrollen: ein schneller Wischer läuft aus, höchstens bis kurz vor das Ende des Vorrats; danach wird im Leerlauf neu aufgebaut", () => {
  const a = bereit();
  const wisch = dy => { for (let i = 0; i < 4; i++) { a.rad(dy); a.win.weiter(10); } };
  wisch(20); // 80 px in 30 ms: 2,7 px/ms, rund 870 px Nachlauf
  a.win.weiter(2500);
  assert.equal(a.v.__mcScrollPos() % 100, 0);
  const weit = a.sichtbar();
  assert.equal(weit, "2026-11-30..2027-01-10"); // neun Wochen weiter
  a.win.weiter(3000);
  assert.deepEqual([a.v.__mcScrollShifts, a.v.__mcScrollPos(), a.lage()], [1, 0, START]);
  assert.equal(a.sichtbar(), weit);
  assert.equal(a.geladen(), "2026-09-07..2027-04-04");
  assert.equal(a.gewaehlt(), "2026-12-17");
  const b = bereit();
  for (let i = 0; i < 4; i++) { b.rad(-200); b.win.weiter(10); }
  b.win.weiter(600);
  assert.equal(b.v.__mcScrollPos(), -1100);
});

test("Mehrwochen-Scrollen: kurz vor dem Ende des Vorrats rückt der geladene Bereich nach, das Bild bleibt an derselben Stelle", () => {
  const a = bereit();
  a.rad(1150);
  a.win.weiter(16);
  assert.deepEqual([a.v.__mcScrollShifts, a.v.__mcScrollPos(), a.lage()], [1, 50, START - 50]);
  // 11 Wochen weiter geladen, oben steht die Woche 14.12.
  assert.equal(a.geladen(), "2026-09-21..2027-04-18");
  assert.equal(String(a.koerper.children[12].cells[0].firstElementChild.mDate), "2026-12-14");
  assert.equal(a.ruf.wochentage > 0, true);
});

test("Mehrwochen-Scrollen: Mausrad mit Rasten gleitet um seinen Weg und rastet nicht ein; Windows zählt die Zeile halb", () => {
  for (const [os, weg] of [["Darwin", 54], ["WINNT", 27]]) {
    const a = bereit({ os });
    a.rad(3, { deltaMode: 1 });
    a.win.weiter(48);
    const unterwegs = a.v.__mcScrollPos();
    assert.ok(unterwegs > 0 && unterwegs < weg, `${unterwegs}`);
    a.win.weiter(1500);
    assert.equal(a.v.__mcScrollPos(), weg);
    assert.equal(a.sichtbar(), os == "Darwin" ? "2026-10-05..2026-11-15" : "2026-09-28..2026-11-08");
  }
});

test("Mehrwochen-Scrollen: weitere Rasten addieren sich, die Gegenrichtung beginnt an der gezeigten Lage, ein Klick hält an", () => {
  const a = bereit();
  a.rad(3, { deltaMode: 1 });
  a.win.weiter(32);
  a.rad(3, { deltaMode: 1 });
  a.win.weiter(1500);
  assert.equal(a.v.__mcScrollPos(), 108);
  a.rad(3, { deltaMode: 1 });
  a.win.weiter(48);
  const da = a.v.__mcScrollPos();
  a.rad(-3, { deltaMode: 1 });
  a.win.weiter(1500);
  assert.ok(Math.abs(a.v.__mcScrollPos() - (da - 54)) <= 1);
  a.rad(3, { deltaMode: 1 });
  a.win.weiter(48);
  a.finger("pointerdown", 100, { pointerType: "mouse" });
  const halt = a.v.__mcScrollPos();
  assert.equal(halt, Math.round(halt));
  a.win.weiter(1500);
  assert.equal(a.v.__mcScrollPos(), halt);
});

test("Mehrwochen-Scrollen: „Bewegung reduzieren“ springt sofort um den Weg der Raste und rastet ohne Gleiten ein", () => {
  const a = bereit({ ruhig: true });
  a.rad(3, { deltaMode: 1 });
  a.win.weiter(16);
  assert.equal(a.v.__mcScrollPos(), 54);
  a.win.weiter(1000);
  assert.equal(a.v.__mcScrollPos(), 54);
  a.rad(20);
  a.win.weiter(160 + 32);
  assert.equal(a.v.__mcScrollPos(), 100);
});

test("Mehrwochen-Scrollen: der Finger führt erst nach sechs Pixeln, Loslassen rastet ein, das Rad wartet so lange", () => {
  const a = bereit();
  a.finger("pointerdown", 300);
  a.finger("pointermove", 296);
  assert.equal(a.v.__mcScrollPos(), 0);
  a.finger("pointermove", 234);
  assert.deepEqual([a.v.__mcScrollPos(), a.v.gefangen], [60, 1]);
  a.finger("pointermove", 200, { pointerId: 2 });
  a.rad(50);
  assert.equal(a.v.__mcScrollPos(), 60);
  a.finger("pointerup", 234);
  a.win.weiter(1000);
  assert.deepEqual([a.v.__mcScrollPos(), a.sichtbar()], [100, "2026-10-05..2026-11-15"]);
  // bloßes Tippen und die Maus bewegen nichts
  a.finger("pointerdown", 300);
  a.finger("pointerup", 300);
  a.finger("pointerdown", 300, { pointerType: "mouse" });
  a.finger("pointermove", 100, { pointerType: "mouse" });
  a.win.weiter(1000);
  assert.equal(a.v.__mcScrollPos(), 100);
});

test("Mehrwochen-Scrollen: ein Wischer mit dem Finger hat Schwung, nach Stillstand oder Abbruch nicht", () => {
  const wisch = (ende, pause = 0) => {
    const a = bereit();
    a.finger("pointerdown", 500);
    for (const y of [480, 450, 420, 390]) { a.win.weiter(10); a.finger("pointermove", y); }
    a.win.weiter(pause);
    a.finger(ende, 390);
    a.win.weiter(1900);
    return a.sichtbar().slice(0, 10);
  };
  assert.equal(wisch("pointerup"), "2026-12-14"); // elf Wochen, so weit der Vorrat reicht
  assert.equal(wisch("pointerup", 150), "2026-10-05");
  assert.equal(wisch("pointercancel"), "2026-10-05");
});

test("Mehrwochen-Scrollen: „Today“ oder ein Pfeil mitten im Auslaufen beendet die Bewegung genau an der Wochengrenze", () => {
  const a = bereit();
  a.rad(330);
  a.win.weiter(200);
  a.v.goToDay(tag("2026-10-15")); // derselbe geladene Bereich, kein Neuaufbau
  assert.deepEqual([a.v.__mcScrollPos(), a.lage(), a.sichtbar()], [0, START, "2026-09-28..2026-11-08"]);
  assert.equal(a.v.hasAttribute("mc-mw-moving"), false);
  a.win.weiter(1000);
  assert.equal(a.lage(), START);
  assert.equal(a.titel.textContent, "October 2026");
});

test("Mehrwochen-Scrollen: der alte Monatsname im Kopf blendet beim Scrollen aus, ohne Bewegung nicht", async () => {
  const blende = ruhig => {
    const a = bereit({ ruhig });
    const baue = a.doc.createElementNS;
    a.doc.createElementNS = (ns, n) => Object.assign(baue(ns, n), { animate: () => ({ finished: Promise.resolve() }) });
    a.titel.animate = () => ({});
    a.titel.rect = { left: 10, top: 5, width: 120, height: 20 };
    a.rad(400);
    a.win.weiter(16);
    return a.doc.querySelectorAll(".mc-title-ghost");
  };
  const [geist] = blende(false);
  assert.deepEqual([geist.textContent, geist.style.left, geist.getAttribute("aria-hidden")], ["October 2026", "10px", "true"]);
  await new Promise(r => setImmediate(r));
  assert.ok(geist.parentNode === null);
  assert.equal(blende(true).length, 0);
});

test("Mehrwochen-Scrollen: ändert sich die Breite, ruht der Inhalt der Wochen außerhalb des Bildes bis 300 ms danach", () => {
  const a = bereit();
  a.v.mDateBoxes.forEach((b, i) => (b.rect = { left: 0, top: START + 20 + 100 * Math.floor(i / 7), width: 100, height: 100 }));
  const groesse = (inlineSize, blockSize = 620) => a.win.beobachter.at(-1).fn([{ borderBoxSize: [{ inlineSize, blockSize }] }]);
  const ruht = () => a.v.querySelectorAll("[mc-mw-park]").length;
  groesse(700);
  assert.equal(ruht(), 0);
  groesse(690);
  assert.equal(ruht(), (30 - 10) * 7); // es bleiben sechs sichtbare Wochen und je Seite die zwei, die der Rand von 100 px noch berührt
  a.win.weiter(299);
  assert.ok(ruht());
  a.win.weiter(1);
  assert.equal(ruht(), 0);
  groesse(680);
  a.rad(10);
  assert.equal(ruht(), 0); // vor jeder Bewegung zurück
});

test("Mehrwochen-Scrollen: verborgen bleibt die zuletzt gemessene Wochenhöhe", () => {
  const a = bereit();
  a.v.clientHeight = 0;
  a.v.goToDay(tag("2027-03-05"));
  assert.equal(a.v.style.getPropertyValue("--mc-mw-row"), "100.00px");
});

test("Mehrwochen-Scrollen: der Rückbau mitten in einer Bewegung lässt weder Horcher noch Zeitgeber noch Verschiebung zurück", () => {
  const a = bereit();
  a.rad(130);
  a.win.weiter(200);
  a.zurueck[0]();
  assert.equal(a.v.zahlHoerer(), 0);
  assert.equal(a.v.querySelector(".monthtable").style.transform, undefined);
  assert.equal(a.v.findDayBoxForDate(tag("2026-10-31")).showMonthLabel, true);
  assert.deepEqual(a.win.wartend(), []);
});
