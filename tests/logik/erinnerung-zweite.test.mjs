// Terminerinnerungen: nach der ersten Mitteilung nimmt Thunderbirds dismissAlarm die Zeitgeber aller Erinnerungen des
// Termins weg (schreibgeschützt oder Speichern abgelehnt: nie neu gestellt). AlarmAlerts stellt für die übrigen eigene
// Zeitgeber; keine Erinnerung kommt doppelt, gelöschte Termine melden nichts mehr.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { AlarmAlerts: AA } = lade();

// Termin mit Erinnerungen in ms ab jetzt; dismissAlarm tut nichts (wie ein schreibgeschützter Kalender)
function aufbau(abstaende, { geloescht = false, serie = null } = {}) {
  const jetzt = Date.now();
  const calendar = { name: "Halo", getProperty: () => false, getItem: async () => (geloescht ? null : item) };
  const alarms = abstaende.map((ms, i) => ({ action: "DISPLAY", icalString: `ALARM-${i}`, at: jetzt + ms }));
  const item = { hashId: `termin-${Math.random()}`, id: "t", title: "Halo Zweimal", status: "CONFIRMED", calendar,
    recurrenceId: serie ? { clone() { return { second: 0 }; }, compare: () => 0 } : null, isCompleted: false,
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
  delete AA.alarmMs;
  delete AA.text;
  delete AA.KEEP_LATE_MS;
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
