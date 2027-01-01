// „Dieses und alle folgenden“ bei offenem Dialog, während sich die Serie anderswo ändert: Der gekürzte alte Teil und der neue
// Teil müssen zusammen genau die Termine ergeben, die jetzt im Kalender stehen. Jede Serie mit jeder Änderung; alle
// Zeitpunkte und Zahlen sind erfunden
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { Einzeldatum, Regel, TAG, dauer, serie, zeit } from "./serie-nachbau.mjs";

const { context } = lade();
context.ChromeUtils.importESModule = () => ({
  cal: { dtz: { UTC: "UTC" }, createDuration: s => dauer(s === undefined ? 0 : s == "-P1D" ? -TAG : -1000), getUUID: () => "neu" },
});
context.Ci.calIRecurrenceRule = Regel;

const BIS = "2027-06-01";
const termine = item => item.recurrenceInfo.vorkommen(zeit("2026-12-01"), zeit(BIS));
const texte = (...teile) => teile.flatMap(termine).sort((a, b) => a.start.utc - b.start.utc || a.title.localeCompare(b.title))
  .map(v => `${v.start.text} bis ${v.ende.text} ${v.title}`);

// wie das Speichern in hookFollowingOccurrences, ohne Dialog und Kalender
async function speichere(parent, rid, jetzt) {
  parent.calendar = { getItem: async () => jetzt.clone() };
  const split = context.splitSeries(parent, rid);
  const neu = context.withChanges(split.tail.clone(), await context.changesElsewhere(parent, rid), split.tail);
  const { head } = await context.currentHead(parent, rid, split, true);
  return { head, neu };
}

const NEUN = ["2027-01-04 09:00", "2027-01-04 10:00"]; // ein Montag
// [Beginn, Ende], Regel, Weiteres, gewählter Termin, dazu je ein Platz davor und danach, der ein Termin der Serie ist
const SERIEN = {
  "wöchentlich": [NEUN, {}, {}, "2027-01-18 09:00", "2027-01-11 09:00", "2027-01-25 09:00"],
  "mit Anzahl, an drei Wochentagen": [NEUN, { byday: ["MO", "WE", "FR"], zahl: 12 }, {}, "2027-01-13 09:00", "2027-01-08 09:00", "2027-01-20 09:00"],
  "jede zweite Woche mit Ende": [NEUN, { interval: 2, ende: "2027-03-15 08:00" }, {}, "2027-02-01 09:00", "2027-01-18 09:00", "2027-02-15 09:00"],
  "ganztägig": [["2027-01-04", "2027-01-05"], { freq: "DAILY", zahl: 9 }, {}, "2027-01-07", "2027-01-05", "2027-01-10"],
  "nachts über die Zeitumstellung": [["2027-03-25 23:00", "2027-03-26 07:00"], { freq: "DAILY", zahl: 8 }, {},
    "2027-03-27 23:00", "2027-03-26 23:00", "2027-03-29 23:00"],
  "am Zusatztermin geteilt": [NEUN, { zahl: 6 }, { rdate: ["2027-01-21 18:00"] }, "2027-01-21 18:00", "2027-01-11 09:00", "2027-02-01 09:00"],
  "am Serienbeginn geteilt, Zusatztermin davor": [NEUN, { zahl: 5 }, { rdate: ["2027-01-02 18:00", "2027-01-03 18:00"] },
    "2027-01-04 09:00", "2027-01-03 18:00", "2027-01-18 09:00"],
  "am Serienbeginn geteilt, geänderter Termin von früher davor": [NEUN, { zahl: 5 },
    { anders: [["2027-01-02 09:00", "2027-01-02 11:00", "Rest"], ["2027-01-03 09:00", "2027-01-03 11:00", "Rest 2"]] },
    "2027-01-04 09:00", "2027-01-03 09:00", "2027-01-18 09:00"],
  "schon mit gelöschten und geänderten Terminen": [NEUN, { zahl: 8 }, { exdate: ["2027-02-01 09:00"],
    anders: [["2027-01-11 09:00", "2027-01-12 11:00", "A"], ["2027-02-08 09:00", "2027-02-09 11:00", "B"]] },
  "2027-01-18 09:00", "2027-01-11 09:00", "2027-02-08 09:00"],
};
const platz = text => zeit(text, text.includes(" ") ? "Wien" : undefined);
const loesche = (item, text) => {
  item.recurrenceInfo.removeExceptionFor(platz(text));
  item.recurrenceInfo.items.push(new Einzeldatum(platz(text), true));
};
const aendere = (item, text, title) => item.recurrenceInfo.ausnahmen.set(platz(text).utc,
  { rid: platz(text), start: Object.assign(platz(text), { wand: platz(text).wand + TAG }), title });
const ergaenze = (item, text) => item.recurrenceInfo.items.push(new Einzeldatum(platz(text), false));
const uhr = (text, tag) => tag + (text.includes(" ") ? " 20:00" : "");

const AENDERUNGEN = {
  "nichts": () => {},
  "früherer Termin gelöscht": (s, davor) => loesche(s, davor),
  "früherer Termin geändert": (s, davor) => aendere(s, davor, "anders"),
  "späterer Termin gelöscht": (s, davor, danach) => loesche(s, danach),
  "späterer Termin geändert": (s, davor, danach) => aendere(s, danach, "anders"),
  "Zusatztermin davor": (s, davor) => ergaenze(s, uhr(davor, "2027-01-01")),
  "Zusatztermin danach": (s, davor, danach) => ergaenze(s, uhr(danach, "2027-05-20")),
  "alles zugleich": (s, davor, danach) => {
    loesche(s, davor);
    aendere(s, danach, "anders");
    ergaenze(s, uhr(danach, "2027-05-20"));
  },
};

for (const [name, [zeiten, regel, mehr, rid, davor, danach]] of Object.entries(SERIEN)) {
  for (const [was, tue] of Object.entries(AENDERUNGEN)) {
    test(`Alle folgenden ändern: Serie ${name}; anderswo: ${was} – kein Termin fehlt, keiner steht doppelt`, async () => {
      const parent = serie(zeiten, regel, mehr), jetzt = parent.clone();
      tue(jetzt, davor, danach);
      const { head, neu } = await speichere(parent, platz(rid), jetzt);
      assert.deepEqual(texte(...[head, neu].filter(Boolean)), texte(jetzt));
    });
  }

  test(`Alle folgenden ändern: Serie ${name}; anderswo verlängert – wird nicht gekürzt`, async () => {
    const parent = serie(zeiten, regel, mehr), jetzt = parent.clone();
    const r = jetzt.recurrenceInfo.items.find(i => i instanceof Regel);
    r.zahl = 40;
    r.ende = null;
    await assert.rejects(speichere(parent, platz(rid), jetzt), /changed elsewhere/);
  });

  test(`Alle folgenden ändern: Serie ${name}; schon gekürzt, nur die Antwort ging verloren – ein zweites Mal ändert nichts`, async () => {
    const parent = serie(zeiten, regel, mehr);
    const { head } = await speichere(parent, platz(rid), parent);
    const nochmal = await speichere(parent, platz(rid), head);
    assert.deepEqual(texte(nochmal.head), texte(head));
    assert.deepEqual(texte(nochmal.head, nochmal.neu), texte(parent));
  });
}
