// Erinnerungen, die verloren gehen oder zur falschen Zeit kommen: Termine (AlarmAlerts in api/kalender.js) mit gestellter
// Uhr über Ruhezustand, Verschieben und Lesefehler, Mails (Remind in api/mail.js) und die Erinnerung im Schnellfenster
process.env.TZ = "Europe/Vienna";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const MIN = 60_000, STD = 60 * MIN;
const ZEHN = new Date(2027, 0, 4, 10, 0).getTime(); // Mo, 4.1.2027, 10:00
const quelle = name => readFileSync(new URL(`../../extension/api/${name}`, import.meta.url), "utf8");

// Uhr und Zeitgeber von Hand: bis(t) lässt Fälliges der Reihe nach laufen, schlafen(t) stellt nur die Uhr vor
// (Ruhezustand: überfällige Zeitgeber laufen erst beim nächsten bis())
function uhr(context, jetzt) {
  const wecker = new Map();
  let n = 0;
  context.Date = class extends Date {
    constructor(...a) {
      super(...(a.length ? a : [jetzt]));
    }
    static now() {
      return jetzt;
    }
  };
  context.setTimeout = (fn, ms = 0) => (wecker.set(++n, { fn, um: jetzt + ms }), n);
  context.clearTimeout = id => wecker.delete(id);
  const ruhe = () => new Promise(r => setImmediate(r));
  return {
    schlafen: t => { jetzt = t; },
    async bis(t) {
      for (;;) {
        const [id, w] = [...wecker].filter(([, x]) => x.um <= t).sort((a, b) => a[1].um - b[1].um)[0] || [];
        if (!w) {
          break;
        }
        wecker.delete(id);
        jetzt = Math.max(jetzt, w.um);
        w.fn();
        await ruhe();
      }
      jetzt = Math.max(jetzt, t);
      await ruhe();
    },
  };
}

// Termin um 10:00 mit Erinnerungen in Minuten vorher. „Erledigt“ lässt sich nicht speichern (abonnierter Kalender):
// nach der ersten Mitteilung hängt alles Weitere an den eigenen Zeitgebern. gezeigt: Uhrzeiten der Mitteilungen
function termin(vorher, start) {
  const { AlarmAlerts: AA, context } = lade();
  const u = uhr(context, start);
  const alarms = vorher.map(m => ({ action: "DISPLAY", icalString: `-PT${m}M`, m }));
  const calendar = { name: "Abo", getProperty: () => false, getItem: async () => item };
  const item = { id: "t", hashId: "abo#t", title: "Halo", status: "CONFIRMED", beginn: ZEHN, calendar, recurrenceId: null,
    getAlarms: () => alarms, getProperty: () => "" };
  const gezeigt = [];
  const zeigen = () => gezeigt.push((context.Date.now() - ZEHN) / MIN);
  AA.alerts = { showAlertWithCallbacks: zeigen, showAlert: zeigen };
  AA.observer = {};
  AA.service = { dismissAlarm() {}, removeObserver() {} };
  AA.alarmMs = (it, al) => it.beginn - al.m * MIN;
  AA.text = () => "";
  return { AA, item, alarms, calendar, gezeigt, u };
}

test("Terminerinnerung: 15 und 5 Minuten vorher, beide pünktlich und je einmal", async () => {
  const { AA, item, alarms, gezeigt, u } = termin([15, 5], ZEHN - 15 * MIN);
  AA.onAlarm(item, alarms[0]);
  await u.bis(ZEHN + STD);
  assert.deepEqual(gezeigt.map(Math.round), [-15, -5]);
});

test("Terminerinnerung: eigene Zeitgeber bis genau sechs Stunden voraus; zwei Vorkommen (eigene Kennung) stören sich nicht", async () => {
  const { AA, item, alarms, calendar, gezeigt, u } = termin([365, 6, 5], ZEHN - 365 * MIN);
  AA.onAlarm(item, alarms[0]);
  assert.deepEqual([...AA.own.keys()], ["abo#t|-PT6M", "abo#t|-PT5M"]);
  const zweites = { ...item, hashId: "abo#t#2", calendar: { ...calendar, getItem: async () => zweites } };
  AA.onAlarm(zweites, alarms[0]);
  assert.equal(AA.own.size, 4);
  await u.bis(ZEHN);
  assert.equal(gezeigt.length, 6);
  const weit = termin([366, 5], ZEHN - 366 * MIN);
  weit.AA.onAlarm(weit.item, weit.alarms[0]);
  assert.equal(weit.AA.own.size, 0);
});

test("Terminerinnerung: Aufwachen innerhalb einer Minute nach der Zeit meldet die zweite Erinnerung noch", async () => {
  const { AA, item, alarms, gezeigt, u } = termin([15, 5], ZEHN - 15 * MIN);
  AA.onAlarm(item, alarms[0]);
  u.schlafen(ZEHN - 4.2 * MIN);
  await u.bis(ZEHN);
  assert.equal(gezeigt.length, 2);
});

// fire() hält jede Abweichung über einer Minute für einen verschobenen Termin
bekannterFehler("Terminerinnerung: wacht der Rechner drei Minuten nach der zweiten Erinnerung auf, kommt sie noch vor dem Termin", async () => {
  const { AA, item, alarms, gezeigt, u } = termin([15, 5], ZEHN - 15 * MIN);
  AA.onAlarm(item, alarms[0]);
  u.schlafen(ZEHN - 2 * MIN);
  await u.bis(ZEHN);
  assert.equal(gezeigt.length, 2);
});

// keep() stellt keinen neuen Zeitgeber, solange der zur alten Zeit noch läuft; der läuft ab und meldet nichts
bekannterFehler("Terminerinnerung: Termin nach der ersten Erinnerung um fünf Minuten verschoben, die zweite kommt zur neuen Zeit", async () => {
  const { AA, item, alarms, gezeigt, u } = termin([15, 5], ZEHN - 15 * MIN);
  AA.onAlarm(item, alarms[0]);
  await u.bis(ZEHN - 14 * MIN);
  item.beginn = ZEHN + 5 * MIN;
  await u.bis(ZEHN - 10 * MIN);
  AA.onAlarm(item, alarms[0]); // Thunderbird meldet die erste zur neuen Zeit
  await u.bis(ZEHN + STD);
  assert.deepEqual(gezeigt.map(Math.round), [-15, -10, 0]);
});

// fire() fragt „schon gemeldet?“ ohne Zeitgrenze, onAlarm() nur für die letzte Minute
bekannterFehler("Terminerinnerung: nach beiden Erinnerungen um zwölf Minuten verschoben, auch die zweite kommt noch einmal", async () => {
  const { AA, item, alarms, gezeigt, u } = termin([15, 5], ZEHN - 15 * MIN);
  AA.onAlarm(item, alarms[0]);
  await u.bis(ZEHN - 4 * MIN);
  assert.equal(gezeigt.length, 2);
  item.beginn = ZEHN + 12 * MIN;
  await u.bis(ZEHN - 3 * MIN);
  AA.onAlarm(item, alarms[0]);
  await u.bis(ZEHN + STD);
  assert.deepEqual(gezeigt.map(Math.round), [-15, -5, -3, 7]);
});

bekannterFehler("Terminerinnerung: lässt sich der Termin gerade nicht lesen (Server weg), kommt die zweite Erinnerung trotzdem", async () => {
  const { AA, item, alarms, calendar, gezeigt, u } = termin([15, 5], ZEHN - 15 * MIN);
  AA.onAlarm(item, alarms[0]);
  calendar.getItem = async () => {
    throw new Error("NS_ERROR_NET_TIMEOUT");
  };
  await u.bis(ZEHN);
  assert.equal(gezeigt.length, 2);
});

// fire() prüft den Beobachter nur vor dem Lesen
bekannterFehler("Terminerinnerung: während des Lesens abgeschaltet, danach keine Mitteilung mehr", async () => {
  const { AA, item, alarms, calendar, gezeigt, u } = termin([15, 5], ZEHN - 15 * MIN);
  AA.onAlarm(item, alarms[0]);
  let fertig;
  calendar.getItem = () => new Promise(r => { fertig = () => r(item); });
  await u.bis(ZEHN - 4 * MIN);
  AA.stop();
  fertig();
  await u.bis(ZEHN - 4 * MIN);
  assert.equal(gezeigt.length, 1);
});

// ---------- Mails ----------
function mail(jetzt) {
  const l = lade();
  const u = uhr(l.context, jetzt);
  return { ...l, u, liste: () => JSON.parse(l.prefs.get("extensions.mailcards.reminders") || "[]") };
}
const wahl = (...a) => Object.fromEntries(mail(new Date(...a).getTime()).Remind.choices().map(([k, d]) =>
  [k.replace("Remind Me ", ""), `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`]));

test("Mail erinnern, Zeiten: heute Abend nur vor 20 Uhr, Jahreswechsel, nächste Woche immer ein kommender Montag", () => {
  assert.deepEqual(wahl(2026, 11, 31, 19, 59), { "in 1 Hour": "12/31 20:59", Tonight: "12/31 21:00", Tomorrow: "1/1 8:00", "Next Week": "1/4 8:00" });
  assert.deepEqual(wahl(2026, 11, 31, 23, 30), { "in 1 Hour": "1/1 0:30", Tomorrow: "1/1 8:00", "Next Week": "1/4 8:00" });
  assert.equal(wahl(2027, 0, 4, 7)["Next Week"], "1/11 8:00"); // Montag: nicht heute
  assert.equal(wahl(2027, 0, 3, 7)["Next Week"], "1/4 8:00"); // Sonntag
});

test("Mail erinnern, Zeiten über die Zeitumstellung: eine echte Stunde, morgen um 8 nach der Uhr", () => {
  assert.deepEqual(wahl(2027, 2, 28, 1, 30), { "in 1 Hour": "3/28 3:30", Tonight: "3/28 21:00", Tomorrow: "3/29 8:00", "Next Week": "3/29 8:00" });
  assert.equal(wahl(2027, 2, 27, 22).Tomorrow, "3/28 8:00");
  assert.equal(wahl(2027, 9, 30, 22).Tomorrow, "10/31 8:00");
});

// save() behält nur die letzten 500 Einträge, verschoben werden alle
bekannterFehler("Mail erinnern: 501 Mails auf einmal, jede nach „Remind Me“ gelegte Mail hat ihren Eintrag", async () => {
  const { Remind, liste } = mail(ZEHN);
  const posteingang = { URI: "imap://x/INBOX" }, ziel = { URI: "imap://x/Remind Me" };
  Remind.folderFor = async () => ziel;
  let verschoben = 0;
  Remind.move = async (src, hdrs) => {
    verschoben += hdrs.length;
    return true;
  };
  const hdrs = Array.from({ length: 501 }, (_, i) => ({ messageId: `${i}@x`, folder: posteingang }));
  await Remind.remind(hdrs, new Date(ZEHN + STD));
  assert.equal(liste().length, verschoben);
});

// der Ordner liegt auf dem Server, der Eintrag nur in diesem Profil: auf dem zweiten Rechner gibt es keinen
bekannterFehler("Mail erinnern: Mail liegt ohne Eintrag in „Remind Me“, die Wahl einer Zeit wirkt oder wird als gescheitert gemeldet", async () => {
  const { Remind, liste } = mail(ZEHN);
  const ziel = { URI: "imap://x/Remind Me" };
  Remind.folderFor = async () => ziel;
  const gemeldet = [];
  Remind.notify = e => gemeldet.push(e.id);
  await Remind.remind([{ messageId: "a@x", folder: ziel }], new Date(ZEHN + STD));
  assert.equal(liste().length + gemeldet.length, 1);
});

// ---------- Schnellfenster und Aufgabe: Ausschnitte aus dem Quelltext mit Attrappen ----------
// Erinnerung „on date“: Zone, in der die gewählte Uhrzeit gilt (Termin in der Zone von New York, Nutzer in Wien)
function festeZeit(eventZone) {
  const m = quelle("kalenderfenster.js").match(/\n( +)const alarmOf = (spec => \{\n[\s\S]*?\n)\1\};\n/);
  const context = vm.createContext({
    CalAlarm: class {}, Ci: { calIAlarm: {} }, state: { mode: "event" }, cal: { dtz: { UTC: "UTC" } }, eventZone,
    toCal: (js, dateOnly, zone = "Europe/Vienna") => ({ getInTimezone: () => `${js.getHours()}:00 ${zone}` }),
  });
  return vm.runInContext(`(${m[2]}})`, context)({ kind: "date", at: new Date(ZEHN) }).alarmDate;
}

test("Schnellfenster: feste Erinnerungszeit gilt in der Zone des Nutzers, wenn der Termin keine eigene hat", () => {
  assert.equal(festeZeit(() => "Europe/Vienna"), "10:00 Europe/Vienna");
});

// fill() belegt Datum und Uhrzeit mit dem Beginn in der Zone des Termins vor, alarmOf() liest sie in der des Nutzers:
// OK ohne Änderung erinnert sechs Stunden vor dem Beginn
bekannterFehler("Schnellfenster: feste Erinnerungszeit eines Termins in New York gilt nach der New Yorker Uhr wie der Beginn", () => {
  assert.equal(festeZeit(() => "America/New_York"), "10:00 America/New_York");
});

const minuten = s => vm.runInNewContext(`${quelle("aufgabeninfo.js").match(/const mins = alarm\?\.offset[^\n]*/)[0]} mins`,
  { alarm: { offset: { inSeconds: s } } });

test("Aufgabe: das Menü der Erinnerung erkennt 15 Minuten vorher und zum Zeitpunkt", () => {
  assert.equal(minuten(-900), 15);
  assert.equal(minuten(0), 0);
});

bekannterFehler("Aufgabe: 15 Minuten nach der Fälligkeit ist im Menü nicht als „15 minutes before“ angehakt", () => {
  assert.notEqual(minuten(900), 15);
});
