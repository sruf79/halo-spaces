// Aufgaben: zwei schnelle Änderungen bei langsamem Server – jede baut auf dem Stand der vorigen auf
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

const { queueTaskSave, saveTaskChange, archiveTasks, currentTaskState, TASK_SAVES, context } = lade();
// (der Lader ersetzt Thunderbirds Timer.sys.mjs durch eine Attrappe; die Frist braucht echte Zeitgeber)
Object.assign(context, { setTimeout, clearTimeout });
const pause = ms => new Promise(r => setTimeout(r, ms));

// Kalender, der erst nach `ms` speichert; lehnt eine Änderung auf altem Stand ab (wie ein
// Server mit Versionskennung) und hält die Grundlage jeder Änderung fest
function kalender(ms = 40) {
  const daten = new Map();
  const c = {
    daten, grundlagen: [], laufend: 0, zugleich: 0, scheitern: 0,
    lege(id, werte) {
      daten.set(id, aufgabe({ id, ...werte }, c));
      return daten.get(id);
    },
    getItem: async id => daten.get(id) ?? null,
  };
  const win = {
    async doTransaction(was, neu, ziel, alt) {
      c.grundlagen.push(alt.title);
      c.zugleich = Math.max(c.zugleich, ++c.laufend);
      await pause(ms);
      c.laufend--;
      if (c.scheitern-- > 0) {
        throw new Error("abgelehnt");
      }
      if (alt.calendar.daten.get(neu.id) !== alt) {
        throw new Error("Konflikt");
      }
      alt.calendar.daten.delete(neu.id);
      neu.calendar = ziel;
      ziel.daten.set(neu.id, neu);
    },
  };
  return { c, win };
}
const aufgabe = (werte, calendar) => ({ ...werte, calendar, clone() {
  return aufgabe({ ...this }, this.calendar);
} });
const setze = werte => cur => cur && { item: Object.assign(cur.clone(), werte), old: cur, calendar: werte.calendar || cur.calendar };

test("Aufgaben: Titel, dann Fälligkeit – die zweite Änderung enthält den neuen Titel, die Kette ist danach leer", async () => {
  const { c, win } = kalender();
  const a = c.lege("a", { title: "alt", due: 1 });
  await Promise.all([saveTaskChange(win, a, setze({ title: "neu" })), saveTaskChange(win, a, setze({ due: 2 }))]);
  assert.deepEqual([c.daten.get("a").title, c.daten.get("a").due], ["neu", 2]);
  assert.deepEqual(c.grundlagen, ["alt", "neu"]);
  assert.equal(c.zugleich, 1);
  await pause(0);
  assert.equal(TASK_SAVES.size, 0);
});

test("Aufgaben: scheitert die erste Änderung, meldet sie ihren Fehler und die zweite läuft trotzdem", async () => {
  const { c, win } = kalender();
  const a = c.lege("a", { title: "alt", due: 1 });
  c.scheitern = 1;
  const erste = saveTaskChange(win, a, setze({ title: "neu" }));
  const zweite = saveTaskChange(win, a, setze({ due: 2 }));
  await assert.rejects(erste, /abgelehnt/);
  await zweite;
  assert.deepEqual([c.daten.get("a").title, c.daten.get("a").due], ["alt", 2]);
});

test("Aufgaben: verschiedene Aufgaben speichern gleichzeitig", async () => {
  const { c, win } = kalender();
  const a = c.lege("a", { title: "A" }), b = c.lege("b", { title: "B" });
  await Promise.all([saveTaskChange(win, a, setze({ title: "A2" })), saveTaskChange(win, b, setze({ title: "B2" }))]);
  assert.equal(c.zugleich, 2);
});

test("Aufgaben: nach dem Wechsel der Liste landet die nächste Änderung in der neuen Liste", async () => {
  const { c, win } = kalender(), { c: ziel } = kalender();
  const a = c.lege("a", { title: "alt" });
  await Promise.all([saveTaskChange(win, a, setze({ calendar: ziel })), saveTaskChange(win, a, setze({ title: "neu" }))]);
  assert.equal(c.daten.size, 0);
  assert.equal(ziel.daten.get("a").title, "neu");
});

test("Aufgaben: gleiche Kennung in zwei Listen – jede Änderung bleibt in ihrer Liste, keine wartet auf die andere", async () => {
  const { c, win } = kalender(), { c: b } = kalender();
  Object.assign(c, { id: "A" });
  Object.assign(b, { id: "B" });
  const a = c.lege("x", { title: "a" }), z = b.lege("x", { title: "b" });
  await Promise.all([saveTaskChange(win, a, setze({ title: "a2" })), saveTaskChange(win, z, setze({ title: "b2" }))]);
  assert.deepEqual([c.daten.get("x").title, b.daten.get("x").title, c.zugleich], ["a2", "b2", 2]);
});

test("Aufgaben: „Move to List“ hin und zurück – Änderungen aus beiden Listen warten und treffen die Aufgabe, danach ist alles leer", async () => {
  const { c, win } = kalender(), { c: b } = kalender();
  Object.assign(c, { id: "A" });
  Object.assign(b, { id: "B" });
  const a = c.lege("x", { title: "alt", due: 1 });
  const hin = saveTaskChange(win, a, setze({ calendar: b }));
  await pause(5); // der Umzug läuft: die neue Liste zeigt die Aufgabe schon
  const dort = Object.assign(a.clone(), { calendar: b });
  await Promise.all([hin, saveTaskChange(win, dort, setze({ title: "neu" })), saveTaskChange(win, a, setze({ due: 2 })),
    saveTaskChange(win, dort, setze({ calendar: c })), saveTaskChange(win, dort, setze({ rang: 3 })), saveTaskChange(win, a, setze({ ort: 4 }))]);
  const { title, due, rang, ort } = c.daten.get("x");
  assert.deepEqual([title, due, rang, ort, b.daten.size, c.zugleich], ["neu", 2, 3, 4, 0, 1]);
  await pause(0);
  assert.equal(TASK_SAVES.size, 0);
});

test("Aufgaben: scheitert „Move to List“, bleibt eine gleichnamige Aufgabe der anderen Liste unberührt", async () => {
  const { c, win } = kalender(), { c: b } = kalender();
  Object.assign(c, { id: "A" });
  Object.assign(b, { id: "B" });
  const a = c.lege("x", { title: "a" }), z = b.lege("x", { title: "b" });
  c.scheitern = 1;
  const hin = saveTaskChange(win, a, setze({ calendar: b }));
  await pause(5);
  const danach = [saveTaskChange(win, z, setze({ title: "b2" })), saveTaskChange(win, a, setze({ title: "a2" }))];
  await assert.rejects(hin, /abgelehnt/);
  await Promise.all(danach);
  assert.deepEqual([c.daten.get("x").title, b.daten.get("x").title], ["a2", "b2"]);
});

test("Aufgaben: inzwischen gelöscht – nichts wird gespeichert", async () => {
  const { c, win } = kalender();
  const a = c.lege("a", { title: "alt" });
  c.daten.clear();
  let stand = "?";
  await saveTaskChange(win, a, cur => ((stand = cur), null));
  assert.equal(stand, null);
  assert.deepEqual(c.grundlagen, []);
});

test("Aufgaben: antwortet der Server nicht, wartet jede folgende Änderung höchstens die Frist ab dem Beginn der vorigen", async () => {
  const folge = [];
  const haengt = () => new Promise(() => {});
  queueTaskSave("h", null, () => (folge.push(1), haengt()), 30);
  queueTaskSave("h", null, async () => {
    folge.push(2);
    await pause(20);
    folge.push("2 fertig");
  }, 1000);
  await queueTaskSave("h", null, async () => void folge.push(3), 1000);
  assert.deepEqual(folge, [1, 2, "2 fertig", 3]);
});

test("Aufgaben: aus der Serie wurde eine einzelne Aufgabe – die Änderung am Vorkommen gilt ihr; gelöschtes Vorkommen bleibt gelöscht", async () => {
  const rid = { isDate: true, compare: x => (x === rid ? 0 : 1) };
  const vorkommen = { id: "s", recurrenceId: rid, parentItem: {} };
  const einzeln = { id: "s", recurrenceInfo: null };
  assert.equal(await currentTaskState(vorkommen, { getItem: async () => einzeln }), einzeln);
  const serie = weg => ({ id: "s", recurrenceInfo: { getRecurrenceItems: () => (weg ? [{ isNegative: true, date: rid }] : []),
    getOccurrenceFor: r => ({ r }) } });
  assert.equal((await currentTaskState(vorkommen, { getItem: async () => serie(false) })).r, rid);
  assert.equal(await currentTaskState(vorkommen, { getItem: async () => serie(true) }), null);
});

// Aufgabe mit Merkmalen, wie archiveTasks und reopenTasks sie brauchen
const mitMerkmal = (werte, calendar) => {
  const a = aufgabe({ hashId: werte.id, props: {}, isCompleted: false, ...werte }, calendar);
  a.isTodo = () => true;
  a.getProperty = k => a.props[k] ?? null;
  a.setProperty = (k, v) => void (a.props = { ...a.props, [k]: v });
  a.deleteProperty = k => void (a.props = { ...a.props, [k]: undefined });
  a.clone = () => {
    const k = mitMerkmal({ ...a, props: { ...a.props } }, a.calendar);
    return k;
  };
  return a;
};

test("Aufgaben: Archivieren läuft über die Speicher-Reihe – eine Änderung davor geht nicht verloren, Fehler zählen nicht", async () => {
  const { c, win } = kalender();
  const a = c.lege("a", { title: "alt" }), b = c.lege("b", { title: "B" });
  for (const x of [a, b]) {
    Object.assign(x, mitMerkmal(x, c), { id: x.id });
  }
  c.daten.set("a", a);
  c.daten.set("b", b);
  const titel = saveTaskChange(win, a, setze({ title: "neu" }));
  const n = await archiveTasks(win, [a, b], true);
  await titel;
  assert.equal(n, 2);
  assert.equal(c.daten.get("a").title, "neu");
  assert.equal(c.daten.get("a").getProperty("X-HALO-ARCHIVED"), "1");
  assert.equal(c.daten.get("b").getProperty("X-HALO-ARCHIVED"), "1");
  // eine abgelehnte Änderung zählt nicht
  c.scheitern = 1;
  assert.equal(await archiveTasks(win, [c.daten.get("a")], false), 0);
});

test("Aufgaben: Archivieren lässt die Erinnerung unberührt, Zurückholen bestätigt alles bis jetzt (U13bA)", async () => {
  const { c, win } = kalender();
  const a = c.lege("a", { title: "A" });
  Object.assign(a, mitMerkmal(a, c), { id: a.id });
  c.daten.set("a", a);
  assert.equal(await archiveTasks(win, [a], true), 1);
  assert.equal(c.daten.get("a").alarmLastAck, undefined, "Archivieren ändert die Erinnerung nicht");
  assert.equal(await archiveTasks(win, [c.daten.get("a")], false), 1);
  assert.ok(c.daten.get("a").alarmLastAck, "Zurückholen setzt alarmLastAck (Verpasstes wird nicht nachgeholt)");
});

test("Aufgaben: Zurückholen bestätigt den wirklichen Zeitpunkt, nicht die örtliche Uhrzeit als UTC (U13bA)", () => {
  const q = readFileSync(new URL("../../extension/api/aufgabeninfo.js", import.meta.url), "utf8");
  assert.ok(q.includes("copy.alarmLastAck = cal.dtz.jsDateToDateTime(new Date());"));
});
