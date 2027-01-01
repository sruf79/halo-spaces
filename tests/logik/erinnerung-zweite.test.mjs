// Terminerinnerungen: nach der ersten Mitteilung nimmt Thunderbirds dismissAlarm die Zeitgeber aller Erinnerungen des
// Termins weg (schreibgeschützt oder Speichern abgelehnt: nie neu gestellt). AlarmAlerts stellt für die übrigen eigene
// Zeitgeber; keine Erinnerung kommt doppelt, gelöschte Termine melden nichts mehr.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { AlarmAlerts: AA } = lade();
// überschriebene Eigenschaften nach jedem Test wiederherstellen (nicht löschen: es sind AAs eigene), sonst hängt das
// Ergebnis von der Reihenfolge der Tests ab
const ECHT = Object.fromEntries(["alarmMs", "text", "KEEP_LATE_MS", "editing", "PENDING_MS"].map(n => [n, AA[n]]));

// Vorkommens-Kennung als Attrappe: Zeitpunkte haben nur einen Zählwert, die erste addDuration-Änderung eines Klons
// (Anfang, „minus“) setzt -1, die zweite (Ende, „plus“) +1; reines Datum liest „second += 1“ nie (wie Thunderbird)
function rid(ganztaegig = false) {
  let n = 0;
  const r = { isDate: ganztaegig, t: 0, compare: () => 0,
    clone() {
      const c = { isDate: ganztaegig, t: 0, set second(v) { if (!ganztaegig) { c.t = v; } }, addDuration() { c.t = n++ == 0 ? -1 : 1; } };
      return c;
    } };
  return r;
}

// Termin mit Erinnerungen in ms ab jetzt; dismissAlarm tut nichts (wie ein schreibgeschützter Kalender)
function aufbau(abstaende, { geloescht = false, serie = null } = {}) {
  const jetzt = Date.now();
  const calendar = { name: "Halo", getProperty: () => false, getItem: async () => (geloescht ? null : item) };
  const alarms = abstaende.map((ms, i) => ({ action: "DISPLAY", icalString: `ALARM-${i}`, at: jetzt + ms }));
  const item = { hashId: `termin-${Math.random()}`, id: "t", title: "Halo Zweimal", status: "CONFIRMED", calendar,
    recurrenceId: serie ? rid(serie.ganztaegig) : null, isCompleted: false,
    getAlarms: () => alarms, getProperty: () => "" };
  if (serie) {
    item.recurrenceInfo = { getOccurrenceFor: () => item, getExceptionFor: () => null, getOccurrences: () => serie.vorkommen(item) };
  }
  const gezeigt = [], erledigt = [];
  AA.stop();
  AA.observer = {};
  AA.service = { dismissAlarm: (it, al) => erledigt.push(al.icalString), removeObserver() {} };
  AA.alerts = { showAlertWithCallbacks: () => gezeigt.push(1), showAlert: () => gezeigt.push(1) };
  AA.alarmMs = (it, al) => al.at;
  AA.text = () => "";
  AA.KEEP_LATE_MS = 30;
  return { item, alarms, gezeigt, erledigt };
}

function ende() {
  AA.stop();
  AA.alerts = null;
  AA.service = null;
  Object.assign(AA, ECHT);
}

// Thunderbirds Zeitgeber sind im Lader Attrappen: den eigenen Zeitgeber hier von Hand ablaufen lassen
const ablaufen = async (item, alarm) => {
  const key = AA.key(item, alarm);
  assert.ok(AA.own.has(key), `eigener Zeitgeber für ${alarm.icalString} gestellt`);
  AA.own.delete(key);
  await AA.fire(key, item, alarm);
};

test("Erinnerungen: nach der ersten kommt auch die zweite, ohne Thunderbirds Zeitgeber, und genau einmal", async () => {
  const { item, alarms, gezeigt, erledigt } = aufbau([-10, 5000]);
  try {
    AA.onAlarm(item, alarms[0]);
    assert.equal(gezeigt.length, 1);
    assert.equal(AA.own.size, 1, "eigener Zeitgeber für die zweite Erinnerung");
    await ablaufen(item, alarms[1]);
    assert.equal(gezeigt.length, 2);
    assert.deepEqual([...erledigt], ["ALARM-0", "ALARM-1"]);
    assert.equal(AA.own.size, 0);
  } finally {
    ende();
  }
});

test("Erinnerungen: meldet Thunderbird die zweite selbst, bleibt der eigene Zeitgeber still", async () => {
  const { item, alarms, gezeigt } = aufbau([-10, 5000]);
  try {
    AA.onAlarm(item, alarms[0]);
    AA.onAlarm(item, alarms[1]);
    await ablaufen(item, alarms[1]);
    assert.equal(gezeigt.length, 2);
  } finally {
    ende();
  }
});

test("Erinnerungen: dieselbe Erinnerung zweimal kurz hintereinander nur einmal gemeldet", () => {
  const { item, alarms, gezeigt } = aufbau([0]);
  try {
    AA.onAlarm(item, alarms[0]);
    AA.onAlarm(item, alarms[0]);
    assert.equal(gezeigt.length, 1);
  } finally {
    ende();
  }
});

test("Erinnerungen: Termin gelöscht, abgesagt oder Erinnerung geändert: keine zweite Mitteilung", async () => {
  for (const art of ["gelöscht", "abgesagt", "geändert", "später"]) {
    const { item, alarms, gezeigt } = aufbau([-10, 5000], { geloescht: art == "gelöscht" });
    try {
      AA.onAlarm(item, alarms[0]);
      if (art == "abgesagt") { item.status = "CANCELLED"; }
      if (art == "geändert") { alarms[1].icalString = "ALARM-NEU"; }
      if (art == "später") { alarms[1].at += 120000; }
      const key = AA.key(item, { icalString: "ALARM-1" });
      assert.ok(AA.own.has(key));
      AA.own.delete(key);
      await AA.fire(key, item, { action: "DISPLAY", icalString: "ALARM-1", at: alarms[1].at });
      assert.equal(gezeigt.length, 1, art);
    } finally {
      ende();
    }
  }
});

test("Erinnerungen: weit entfernte oder vergangene Erinnerungen bekommen keinen eigenen Zeitgeber; stop() räumt auf", async () => {
  const { item, alarms } = aufbau([0, -5000, 7 * 3600 * 1000, 100]);
  try {
    AA.onAlarm(item, alarms[0]);
    assert.deepEqual([...AA.own.keys()], [AA.key(item, alarms[3])]);
    AA.stop();
    assert.equal(AA.own.size, 0);
    assert.equal(AA.seen.size, 0);
  } finally {
    ende();
  }
});

test("Erinnerungen: gelöschtes Serien-Vorkommen oder erledigte Aufgabe: keine zweite Mitteilung", async () => {
  for (const art of ["gelöscht", "besteht", "erledigt"]) {
    const { item, alarms, gezeigt } = aufbau([-10, 5000], art == "erledigt" ? {} : { serie: { vorkommen: it => (art == "besteht" ? [it] : []) } });
    try {
      AA.onAlarm(item, alarms[0]);
      if (art == "erledigt") { item.isCompleted = true; }
      await ablaufen(item, alarms[1]);
      assert.equal(gezeigt.length, art == "besteht" ? 2 : 1, art);
    } finally {
      ende();
    }
  }
});

// Thunderbird findet bei Anfang = Ende nichts und bei Höchstzahl 1 ein fremdes, überlappendes Vorkommen:
// die Prüfung muss einen echten Bereich um das Vorkommen ohne Höchstzahl abfragen
test("Erinnerungen: ganztägiges oder überlapptes Serien-Vorkommen besteht: auch die zweite Mitteilung kommt", async () => {
  for (const art of ["ganztägig", "überlappt"]) {
    const ganz = art == "ganztägig";
    const vorkommen = (it, von, bis, max) => {
      const echt = [it];
      const fremd = { recurrenceId: { compare: () => 1 } };
      if (von === bis || von.t >= 0 || bis.t <= 0) { return []; } // Anfang = Ende oder kein Spielraum: nichts
      return max == 1 ? [fremd] : [fremd, ...echt];
    };
    const { item, alarms, gezeigt } = aufbau([-10, 5000], { serie: { ganztaegig: ganz, vorkommen: () => [] } });
    item.recurrenceInfo.getOccurrences = (von, bis, max) => vorkommen(item, von, bis, max);
    try {
      AA.onAlarm(item, alarms[0]);
      await ablaufen(item, alarms[1]);
      assert.equal(gezeigt.length, 2, art);
    } finally {
      ende();
    }
  }
});

test("Erinnerungen: archivierte Aufgaben melden nichts (U13bA), nicht archivierte wie bisher", () => {
  for (const archiviert of [true, false]) {
    const { item, alarms, gezeigt } = aufbau([0]);
    item.isTodo = () => true;
    item.getProperty = k => (archiviert && k == "X-HALO-ARCHIVED" ? "1" : "");
    try {
      AA.onAlarm(item, alarms[0]);
      assert.equal(gezeigt.length, archiviert ? 0 : 1, archiviert ? "archiviert: keine Meldung" : "nicht archiviert: Meldung");
    } finally {
      ende();
    }
  }
});

// (U13bA) Wecker, die Thunderbird beim Start vor halo.spaces gestellt hat, laufen über alarmFired am Dienst: für archivierte
// Aufgaben weder Ton noch Fenster; nach dem Ausschalten wieder Thunderbirds eigene Fassung
test("Erinnerungen: schon gestellte Wecker archivierter Aufgaben feuern nicht, nach dem Ausschalten wie Thunderbird (U13bA)", () => {
  const { AlarmAlerts, context } = lade();
  const gefeuert = [];
  const svc = {
    addAlarmsForItem() {},
    alarmFired(item) {
      gefeuert.push(item.title);
    },
  };
  const echtesFired = svc.alarmFired;
  const alterCc = context.Cc;
  context.Cc = { "@mozilla.org/calendar/alarm-service;1": { getService: () => ({ wrappedJSObject: svc, addObserver() {}, removeObserver() {} }) } };
  const aufgabe = (title, archiviert) => ({ title, isTodo: () => true, getProperty: k => (archiviert && k == "X-HALO-ARCHIVED" ? "1" : "") });
  try {
    AlarmAlerts.start();
    svc.alarmFired(aufgabe("archiviert", true), {});
    svc.alarmFired(aufgabe("offen", false), {});
    svc.alarmFired({ title: "Vorkommen", parentItem: aufgabe("Serie archiviert", true) }, {});
    assert.deepEqual(gefeuert, ["offen"]);
    AlarmAlerts.stop();
    assert.equal(svc.alarmFired, echtesFired, "Ausschalten stellt Thunderbirds alarmFired wieder her");
    assert.equal("__mcAlarmFired" in svc, false);
  } finally {
    AlarmAlerts.stop();
    context.Cc = alterCc;
  }
});

// (UrdJ0) Termin im Bearbeiten-Fenster: „erledigt“ erst nach dem Schließen, mit dem dann aktuellen Termin
function zurueckstellen() {
  const a = aufbau([0]);
  let offen = true, stand = a.item;
  a.item.calendar.getItem = async () => stand;
  AA.editing = () => offen;
  AA.PENDING_MS = 3600000;
  return { ...a, zu: () => { offen = false; }, auf: () => { offen = true; }, neu: it => { stand = it; },
    fertig() { ende(); } };
}

test("Erinnerungen: Bearbeiten-Fenster offen: Mitteilung kommt, „erledigt“ erst nach dem Schließen und mit dem neuen Stand (UrdJ0)", async () => {
  const t = zurueckstellen();
  const geschrieben = [];
  AA.service = { dismissAlarm: it => geschrieben.push(it.title), removeObserver() {} };
  try {
    AA.onAlarm(t.item, t.alarms[0]);
    assert.equal(t.gezeigt.length, 1);
    await AA.release();
    await AA.release();
    AA.seen.clear();
    AA.onAlarm(t.item, t.alarms[0]);
    assert.equal(t.gezeigt.length, 1, "während des Wartens nicht noch einmal gemeldet");
    assert.deepEqual(geschrieben, []);
    t.neu({ ...t.item, title: "Halo geändert" });
    t.zu();
    await AA.release();
    assert.deepEqual(geschrieben, [], "erst nach einem Takt Ruhe");
    await AA.release();
    assert.deepEqual(geschrieben, ["Halo geändert"]);
    assert.equal(AA.pending.size, 0);
  } finally {
    t.fertig();
  }
});

test("Erinnerungen: beim Bearbeiten gelöscht, neu aufgeschoben oder abgeschaltet: nichts geschrieben (UrdJ0)", async () => {
  for (const art of ["gelöscht", "aufgeschoben", "abgeschaltet"]) {
    const t = zurueckstellen();
    try {
      AA.onAlarm(t.item, t.alarms[0]);
      if (art == "gelöscht") { t.neu(null); }
      if (art == "aufgeschoben") { t.neu({ ...t.item, getProperty: () => "20301231T000000Z" }); }
      t.zu();
      if (art == "abgeschaltet") { AA.stop(); }
      await AA.release();
      await AA.release();
      assert.deepEqual([...t.erledigt], [], art);
      assert.equal(AA.pending.size, 0, art);
    } finally {
      t.fertig();
    }
  }
});
