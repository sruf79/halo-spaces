// Schnellfenster „New Event“ vom Öffnen bis zum Speichern: Zonen, Sommerzeit, ganztägig, Ende vor Beginn, Serien,
// Teilnehmer; dazu Doppelklick und gezogener Zeitraum im Kalender. Die Bausteine einzeln prüfen schnellfenster*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { Person, Regel, Wiederholung, kalender, schnellfenster, zeit } from "./schnellfenster-attrappe.mjs";

const WIEN = "Europe/Vienna", NY = "America/New_York";
const SENDEN = 2, NICHTS = 0;
const tag = (y, m, d) => new Date(y, m - 1, d);
const von = i => i && `${i.startDate.text} – ${i.endDate.text}`;
const ABENDS = "2027-01-15T21:20:00Z"; // 22:20 in Wien: die Vorbelegung ist 23:00 bis 0:00

// --- Zeiten ---
test("Schnellfenster: nur öffnen und schließen speichert nichts, mit Titel die nächste volle Stunde", async () => {
  assert.equal(await schnellfenster().oeffne().schliesse(), null);
  const i = await schnellfenster().oeffne().titel("Essen").schliesse();
  assert.equal(i.title, "Essen");
  assert.equal(von(i), `2027-01-15 11:00 ${WIEN} – 2027-01-15 12:00 ${WIEN}`);
});

test("Schnellfenster: gewählte Zone gilt für die Uhrzeit, ganztägig gibt es keine", async () => {
  const q = () => schnellfenster({ zonenzeile: true }).oeffne().titel("X").wahl("timezone", "Asia/Tokyo");
  assert.equal(von(await q().schliesse()), "2027-01-15 11:00 Asia/Tokyo – 2027-01-15 12:00 Asia/Tokyo");
  assert.equal(von(await q().haken("allDay", true).schliesse()), "2027-01-15 – 2027-01-16");
});

test("Schnellfenster: auf den Tag der Sommerzeit verschoben behält der Termin seine echte Dauer", async () => {
  // 3 Stunden ab 0:30, um 2:00 fehlt eine Stunde
  const q = schnellfenster().oeffne().titel("X").uhr("endTime", "14:00").datum("startDate", "2027-03-28").uhr("startTime", "00:30");
  assert.equal(von(await q.schliesse()), `2027-03-28 00:30 ${WIEN} – 2027-03-28 04:30 ${WIEN}`);
});

test("Schnellfenster: von Hand gestellte Uhrzeit, die es nur am Rechner nicht gibt, wird genau so gespeichert", async () => {
  const q = schnellfenster({ rechner: NY, tb: WIEN }).oeffne().titel("X").datum("startDate", "2027-03-14").uhr("startTime", "02:30");
  assert.equal(von(await q.schliesse()), `2027-03-14 02:30 ${WIEN} – 2027-03-14 03:30 ${WIEN}`);
});

test("Schnellfenster: Uhrzeit aus dem Titel, die es nur am Rechner nicht gibt, wird genau so gespeichert", async () => {
  const q = schnellfenster({ rechner: NY, tb: WIEN }).oeffne().titel("X 14.3. 2:30 Uhr");
  const i = await q.schliesse();
  assert.equal(von(i), `2027-03-14 02:30 ${WIEN} – 2027-03-14 03:30 ${WIEN}`);
});

test("Schnellfenster: Uhrzeit aus dem Titel, die es auch im Kalender nicht gibt, rückt eine Stunde weiter", async () => {
  const q = schnellfenster().oeffne().titel("X 28.3. 2:30 Uhr");
  assert.equal(q.stand, "2027-03-28 03:30 – 2027-03-28 04:30");
  assert.equal(von(await q.schliesse()), `2027-03-28 03:30 ${WIEN} – 2027-03-28 04:30 ${WIEN}`);
});

test("Schnellfenster: Ende vor dem Beginn – über Mitternacht der Folgetag, ein früherer Tag ergibt eine Stunde bzw. einen Tag", async () => {
  const nacht = schnellfenster().oeffne().titel("X").uhr("startTime", "22:00").uhr("endTime", "01:00");
  assert.equal(von(await nacht.schliesse()), `2027-01-15 22:00 ${WIEN} – 2027-01-16 01:00 ${WIEN}`);
  const frueher = schnellfenster().oeffne().titel("X").datum("endDate", "2027-01-10");
  assert.equal(von(await frueher.schliesse()), `2027-01-15 11:00 ${WIEN} – 2027-01-15 12:00 ${WIEN}`);
  const ganztag = schnellfenster().oeffne({ start: tag(2027, 1, 20), allDay: true }).titel("X").datum("endDate", "2027-01-10");
  assert.equal(von(await ganztag.schliesse()), "2027-01-20 – 2027-01-21");
});

test("Schnellfenster: ganztägiger Tag angeklickt, auch spät am Abend genau ein Tag", async () => {
  for (const jetzt of ["2027-01-15T09:20:00Z", ABENDS, "2027-01-15T22:40:00Z"]) {
    const q = schnellfenster({ jetzt }).oeffne({ start: tag(2027, 1, 20), allDay: true }).titel("X");
    assert.equal(von(await q.schliesse()), "2027-01-20 – 2027-01-21", jetzt);
  }
});

// Tag angeklickt, „All Day“ aus, 10:00 bis 14:00 eingestellt
const zehnBisVierzehn = jetzt => schnellfenster({ jetzt }).oeffne({ start: tag(2027, 1, 20), allDay: true }).titel("X")
  .haken("allDay", false).uhr("startTime", "10:00").uhr("endTime", "14:00").schliesse();

test("Schnellfenster: „All Day“ ausgeschaltet und 10:00 bis 14:00 eingestellt gilt (tagsüber)", async () => {
  assert.equal(von(await zehnBisVierzehn("2027-01-15T13:20:00Z")), `2027-01-20 10:00 ${WIEN} – 2027-01-20 14:00 ${WIEN}`);
});

test("Schnellfenster: ab 22 Uhr „All Day“ aus und 10:00 bis 14:00 eingestellt gilt ebenso, hin und her geschaltet bleibt es ein Tag", async () => {
  const i = await zehnBisVierzehn(ABENDS);
  assert.equal(von(i), `2027-01-20 10:00 ${WIEN} – 2027-01-20 14:00 ${WIEN}`);
  const q = schnellfenster({ jetzt: ABENDS }).oeffne({ start: tag(2027, 1, 20), allDay: true }).titel("X").haken("allDay", false);
  assert.equal(q.stand, "2027-01-20 23:00 – 2027-01-21 00:00");
  assert.equal(von(await q.haken("allDay", true).schliesse()), "2027-01-20 – 2027-01-21");
});

// drei ganze Tage, Beginn 27. März, einen Tag weiter geschoben
const dreiTage = jetzt => schnellfenster({ jetzt }).oeffne({ start: tag(2027, 3, 27), allDay: true }).titel("X")
  .datum("endDate", "2027-03-29").datum("startDate", "2027-03-28").schliesse();

test("Schnellfenster: drei ganze Tage über die Sommerzeit verschoben bleiben drei Tage (tagsüber)", async () => {
  assert.equal(von(await dreiTage("2027-03-20T09:20:00Z")), "2027-03-28 – 2027-03-31");
});

test("Schnellfenster: drei ganze Tage bleiben auch ab 22 Uhr über Sommer- und Winterzeit drei Tage", async () => {
  assert.equal(von(await dreiTage("2027-03-20T21:20:00Z")), "2027-03-28 – 2027-03-31");
  const herbst = schnellfenster({ jetzt: "2027-10-20T20:20:00Z" }).oeffne({ start: tag(2027, 10, 30), allDay: true }).titel("X")
    .datum("endDate", "2027-11-01").datum("startDate", "2027-10-31");
  assert.equal(von(await herbst.schliesse()), "2027-10-31 – 2027-11-03");
});

// --- Serien ---
const eigeneSerie = (q, bis) => {
  const info = new Wiederholung();
  info.appendRecurrenceItem(new Regel({ type: "WEEKLY" }));
  info.regeln[0].untilDate = zeit(bis, WIEN);
  q.dialoge.push(args => args.onOk(info));
  return q.wahl("repeat", "CUSTOM");
};

test("Schnellfenster: eigene Serie mit Ende – Beginn später am Tag, der letzte Tag bleibt", async () => {
  const q = eigeneSerie(schnellfenster().oeffne().titel("X"), "2027-02-12 11:00").uhr("startTime", "16:00");
  const i = await q.schliesse();
  assert.equal(i.recurrenceInfo.regeln[0].untilDate.getInTimezone(zeit("2027-01-01", WIEN).timezone).text, `2027-02-12 16:00 ${WIEN}`);
});

test("Schnellfenster: eigene Serie mit Ende fällt beim Wechsel der Zone sichtbar auf „Never“ zurück", async () => {
  const q = eigeneSerie(schnellfenster({ zonenzeile: true }).oeffne().titel("X"), "2027-02-12 11:00").wahl("timezone", "Asia/Tokyo");
  assert.equal(q.f.repeat.value, "");
  assert.equal((await q.schliesse()).recurrenceInfo, null);
});

// Thunderbird zeigte sonst nur den ersten Termin (calculateDates: der Beginn zählt immer, die Regel liefert nichts)
test("Schnellfenster: Beginn hinter das Ende der eigenen Serie verschoben – sichtbar zurück auf „Never“, am letzten Tag noch nicht", async () => {
  const q = eigeneSerie(schnellfenster().oeffne().titel("X"), "2027-02-12 11:00").datum("startDate", "2027-03-05");
  assert.equal(q.f.repeat.value, "");
  assert.equal((await q.schliesse()).recurrenceInfo, null);
  const letzter = eigeneSerie(schnellfenster().oeffne().titel("X"), "2027-02-12 11:00").datum("startDate", "2027-02-12");
  assert.equal(letzter.f.repeat.value, "CUSTOM");
  assert.equal((await letzter.schliesse()).recurrenceInfo.regeln.length, 1);
});

// --- Teilnehmer ---
const ICH = new Person("mailto:halo@example.invalid", "Halo Test"), ANNA = new Person("mailto:anna@example.invalid", "Anna");
const einladen = q => {
  q.dialoge.push(args => args.onOk([ICH.clone(), ANNA.clone()], ICH.clone(), args.startTime, args.endTime));
  q.f.invitees.feuere("click");
  return q;
};
const arten = q => q.aufrufe.map(a => a.antwortArt.responseMode);

test("Schnellfenster mit Teilnehmern: Send verschickt, Don’t Send nicht; gefragt wird genau einmal, auch bei Serien", async () => {
  for (const [antwort, soll] of [[0, SENDEN], [2, NICHTS]]) {
    const q = einladen(schnellfenster({ antwort }).oeffne().titel("X").wahl("repeat", "MONTHLY"));
    const i = await q.schliesse();
    assert.equal(q.fragen.length, 1);
    assert.equal(q.fragen[0].text, "Anna");
    assert.equal(arten(q).join(), String(soll));
    assert.equal(i.recurrenceInfo.regeln[0].type, "MONTHLY");
    assert.equal(i.teilnehmer.length, 2);
  }
});

test("Schnellfenster mit Teilnehmern: Cancel speichert nichts und öffnet mit allen Eingaben wieder, danach Send", async () => {
  const q = einladen(schnellfenster({ antwort: 1, zonenzeile: true }).oeffne().titel("X").wahl("timezone", "Asia/Tokyo").uhr("endTime", "13:15"));
  assert.equal(await q.schliesse(), null);
  assert.equal(q.panel.state, "open");
  assert.equal(q.f.invitees.textContent, "Anna");
  q.context.confirmInvite = async () => 0;
  const i = await q.schliesse();
  assert.equal(von(i), "2027-01-15 11:00 Asia/Tokyo – 2027-01-15 13:15 Asia/Tokyo");
  assert.equal(i.teilnehmer.length, 2);
  assert.equal(arten(q).join(), String(SENDEN));
});

test("Schnellfenster mit Teilnehmern: lehnt der Kalender nach „Send“ ab, kommt alles zurück und der nächste Versuch fragt neu", async () => {
  const q = einladen(schnellfenster().oeffne().titel("X"));
  const speichern = q.w.doTransaction;
  q.w.doTransaction = async () => { throw new Error("403"); };
  await q.schliesse();
  assert.equal(q.hinweise.join(), "X");
  assert.equal(q.f.invitees.textContent, "Anna");
  q.w.doTransaction = speichern;
  await q.schliesse();
  assert.equal(q.fragen.length, 2);
  assert.equal(arten(q).join(), String(SENDEN));
});

test("Schnellfenster mit Teilnehmern: Kalender ohne Absender sagt es und sendet nicht; zurückgewechselt wird wieder gefragt", async () => {
  const liste = () => [kalender("Mit"), kalender("Ohne", { eigenschaften: { organizerId: null, organizerCN: null, "imip.identity": null } })];
  const ohne = einladen(schnellfenster({ kalenderliste: liste() }).oeffne().titel("X")).wahl("calendar", "Ohne");
  assert.equal(ohne.f.inviteNote.hidden, false);
  assert.equal(ohne.f.notify.checked, false);
  await ohne.schliesse();
  assert.equal(ohne.fragen.length, 0);
  assert.equal(arten(ohne).join(), String(NICHTS));
  const zurueck = einladen(schnellfenster({ kalenderliste: liste() }).oeffne().titel("X")).wahl("calendar", "Ohne").wahl("calendar", "Mit");
  assert.equal(zurueck.f.inviteNote.hidden, true);
  await zurueck.schliesse();
  assert.equal(zurueck.fragen.length, 1);
  assert.equal(arten(zurueck).join(), String(SENDEN));
});

test("Schnellfenster mit Teilnehmern: „Delete“ und Umschalten auf „Task“ laden niemanden ein", async () => {
  const weg = einladen(schnellfenster().oeffne().titel("X"));
  weg.f.del.feuere("click");
  assert.equal(await weg.schliesse(), null);
  const aufgabe = einladen(schnellfenster().oeffne().titel("X"));
  aufgabe.f.segTask.feuere("click");
  assert.equal((await aufgabe.schliesse()).teilnehmer.length, 0);
  assert.equal(weg.fragen.length + aufgabe.fragen.length, 0);
  assert.equal(arten(aufgabe).join(), String(NICHTS));
});

test("Schnellfenster mit Teilnehmern: geht die Rückfrage nicht auf, wird gespeichert, nicht eingeladen und darauf hingewiesen", async () => {
  const q = einladen(schnellfenster({ antwort: new Error("Rückfrage nicht möglich") }).oeffne().titel("X"));
  const i = await q.schliesse();
  assert.equal(i.teilnehmer.length, 2);
  assert.equal(arten(q).join(), String(NICHTS));
  assert.equal(q.hinweise.join(), "X");
});

// --- Doppelklick und Ziehen im Kalender ---
const QUELLE = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
const KLICK = /\n    const hookCalendarDoubleClick = \(\) => \{[\s\S]*?\n    \};\n/.exec(QUELLE)[0];
// Kalenderansicht mit Thunderbirds createNewEvent (sammelt in nativ); geoeffnet: Aufrufe des Schnellfensters
function ansicht(opt = {}) {
  const q = schnellfenster(opt);
  const nativ = [], geoeffnet = [];
  const box = q.w.document.createElement("div");
  box.id = "view-box";
  q.w.document.body.append(box);
  const ctrl = q.w.calendarViewController = { createNewEvent: (...a) => void nativ.push(a) };
  q.w.currentView = () => ({ selectedDay: zeit("2027-03-28", q.cal.dtz.defaultTimezone.tzid) });
  const halo = { restorers: [], openQuickCreate: (w, art, anker, vorgabe) => void geoeffnet.push({ art, ...vorgabe }) };
  vm.runInContext(`(function (w) {${KLICK}; hookCalendarDoubleClick(); })`, q.context).call(halo, q.w);
  const doppelklick = () => box.feuere("dblclick", { screenX: 5, screenY: 5 });
  return { ctrl, nativ, geoeffnet, doppelklick, halo };
}

test("Kalender: gezogener Zeitraum geht unverändert an Thunderbird, auch gleich nach einem Doppelklick", () => {
  const a = ansicht();
  const s = zeit("2027-03-28 01:30", WIEN), e = zeit("2027-03-28 03:30", WIEN);
  a.ctrl.createNewEvent("Privat", s, e, false);
  a.doppelklick();
  a.ctrl.createNewEvent("Privat", s, e, false);
  const g = zeit("2027-03-27", WIEN), h = zeit("2027-03-29", WIEN);
  const b = ansicht();
  b.ctrl.createNewEvent("Privat", g, h, true);
  assert.equal(a.nativ.length, 2);
  assert.ok(a.nativ.every(x => x[1] == s && x[2] == e));
  assert.ok(b.nativ.length == 1 && b.nativ[0][1] == g && b.nativ[0][2] == h && b.nativ[0][3] === true);
  assert.equal(a.geoeffnet.length + b.geoeffnet.length, 0);
});

test("Kalender: Doppelklick öffnet das Schnellfenster – Uhrzeit in Thunderbirds Zone auf die Viertelstunde, Tag ganztägig", () => {
  const a = ansicht({ rechner: NY, tb: WIEN });
  a.doppelklick();
  a.ctrl.createNewEvent("Privat", zeit("2027-01-15 09:40", "UTC"), null, false); // 10:40 in Wien, 4:40 am Rechner
  a.doppelklick();
  a.ctrl.createNewEvent("Privat", zeit("2027-03-28", WIEN), null, false);
  a.doppelklick();
  a.ctrl.createNewEvent("Privat", null, null, false);
  assert.equal(a.nativ.length, 0);
  const [mit, ganz, monat] = a.geoeffnet;
  assert.equal(mit.allDay, false);
  assert.equal(`${mit.start.getHours()}:${mit.start.getMinutes()}`, "10:30");
  for (const x of [ganz, monat]) {
    assert.equal(x.allDay, true);
    assert.equal([x.start.getFullYear(), x.start.getMonth(), x.start.getDate()].join(), "2027,2,28");
  }
});

test("Kalender: Abschalten gibt Thunderbird das Anlegen zurück", () => {
  const a = ansicht();
  a.halo.restorers.forEach(f => f());
  a.doppelklick();
  a.ctrl.createNewEvent("Privat", zeit("2027-03-28", WIEN), null, false);
  assert.equal(a.nativ.length, 1);
  assert.equal(a.geoeffnet.length, 0);
});
