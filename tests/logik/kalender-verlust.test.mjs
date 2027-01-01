// Termine und Aufgaben kopieren, verschieben, duplizieren: nichts geht verloren, nichts gilt zu Unrecht als gesichert.
// Archiv und Outlook-Import (import.js), Serie teilen mit Kalenderwechsel (kalender.js), „Move to List“ und „Duplicate“
// (aufgabeninfo.js); nur erfundene Daten
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const n = x => JSON.parse(JSON.stringify(x));

// ---- Archiv: Kalender eines Kontos ----

// werte: weitere Eigenschaften (X-MOZ-LASTACK führt Thunderbird getrennt davon als alarmLastAck); ausnahmen: geänderte Einzeltermine einer Serie { Zeit: Termin }
const termin = (id, title = id, { werte = {}, ausnahmen = null } = {}) => {
  const { "X-MOZ-LASTACK": alarmLastAck = null, ...rest } = werte;
  const p = new Map(Object.entries(rest));
  return { id, title, alarmLastAck, get properties() { return p.entries(); }, deleteProperty: name => void p.delete(name),
    inhalt() { return JSON.stringify([title, this.alarmLastAck, ...p]); },
    recurrenceInfo: ausnahmen && { getExceptionIds: () => Object.keys(ausnahmen).map(z => ({ nativeTime: Number(z) })),
      getExceptionFor: z => ausnahmen[z.nativeTime] },
    clone() { return termin(id, title, { werte: { ...Object.fromEntries(p), "X-MOZ-LASTACK": this.alarmLastAck }, ausnahmen }); } };
};
// Kalender mit Inhalt; lehnt: Kennungen, die er nicht annimmt (wie Thunderbirds Speicher auch eine schon vorhandene)
function kalender(liste, lehnt = new Set()) {
  return { liste, lehnt, getItemsAsArray: async () => [...liste],
    async addItem(i) {
      if (lehnt.has(i.id) || liste.some(x => x.id == i.id)) {
        throw new Error("abgelehnt");
      }
      liste.push(i);
    } };
}
function archiv(quelle, ziel) {
  const { ArchiveAccount: A, context } = lade();
  // wie Thunderbird: vergleicht nur den Termin selbst, nicht die geänderten Einzeltermine
  context.ChromeUtils.importESModule = () => ({ cal: { item: { compareContent: (a, b) => a.inhalt() == b.inhalt() } } });
  A.extras = () => [{ kind: "calendar", source: quelle, URI: "cal:1", name: "Arbeit" }];
  A.targetCalendar = () => ziel;
  return async (melde = () => {}) => {
    const job = { stop: false, contacts: 0, events: 0, results: [], failed: [] };
    await A.runExtras({}, job, (x, s) => melde(job, s));
    return job;
  };
}

test("Archiv: lehnt der Zielkalender einen Termin ab, gibt es kein „✓“; der nächste Lauf holt das Fehlende nach", async () => {
  const quelle = kalender([termin("1"), termin("2"), termin("3")]), ziel = kalender([], new Set(["2"]));
  const lauf = archiv(quelle, ziel);
  const erster = await lauf();
  assert.equal(erster.results[0].ok, false);
  assert.deepEqual(n(erster.failed), ["Arbeit"]);
  ziel.lehnt.clear();
  const zweiter = await lauf();
  assert.equal(zweiter.results[0].ok, true);
  assert.deepEqual(ziel.liste.map(i => i.id).sort(), ["1", "2", "3"]);
  assert.equal(quelle.liste.length, 3, "die Quelle bleibt unverändert");
});

// Bräche der Fehler die Schleife ab, hielte ein einziger solcher Termin bei jedem Lauf alle dahinter auf
bekannterFehler("Archiv: ein nicht speicherbarer Termin hält die Termine danach nicht auf (wie bei Mails)", async () => {
  const ziel = kalender([], new Set(["2"]));
  const job = await archiv(kalender([termin("1"), termin("2"), termin("3")]), ziel)();
  assert.deepEqual(ziel.liste.map(i => i.id), ["1", "3"]);
  assert.equal(job.events, 2);
  assert.equal(job.results[0].ok, false);
});

// Zählte nur die Kennung: wer nach dem „✓“ das Konto löscht, verliert die neue Fassung
bekannterFehler("Archiv: ein seit dem letzten Lauf geänderter Termin bekommt kein „✓“, solange im Archiv die alte Fassung liegt", async () => {
  const ziel = kalender([termin("1", "Arzt 10 Uhr")]);
  const job = await archiv(kalender([termin("1", "Arzt 14 Uhr")]), ziel)();
  assert.ok(!job.results[0].ok || ziel.liste.some(i => i.title == "Arzt 14 Uhr"));
});

bekannterFehler("Archiv: auch ein geänderter, neuer oder entfallener Einzeltermin einer Serie kostet das „✓“, eine unveränderte Serie nicht", async () => {
  const serie = ausnahmen => termin("s", "Training", { ausnahmen });
  const ok = async (quelle, ziel) => (await archiv(kalender([quelle]), kalender([ziel]))()).results[0].ok;
  const alt = () => serie({ 1: termin("s", "Training 18 Uhr") });
  assert.equal(await ok(alt(), alt()), true);
  assert.equal(await ok(serie({ 1: termin("s", "Training 20 Uhr") }), alt()), false);
  assert.equal(await ok(serie({ 1: termin("s", "Training 18 Uhr"), 2: termin("s", "Training 9 Uhr") }), alt()), false);
  assert.equal(await ok(serie({}), alt()), false);
});

test("Archiv: eine nur im Konto oder nur im Archiv quittierte oder verschobene Erinnerung kostet das „✓“ nicht", async () => {
  const quittiert = termin("1", "Arzt", { werte: { "X-MOZ-LASTACK": "a", "X-MOZ-SNOOZE-TIME-5": "b" } });
  for (const [quelle, ziel] of [[quittiert, termin("1", "Arzt")], [termin("1", "Arzt"), quittiert]]) {
    assert.equal((await archiv(kalender([quelle]), kalender([ziel]))()).results[0].ok, true);
  }
});

test("Archiv: mitten im Kalender angehalten gilt er nicht als fertig; der nächste Lauf ergänzt den Rest ohne Doppelte", async () => {
  const ziel = kalender([]);
  const lauf = archiv(kalender([termin("1"), termin("2"), termin("3")]), ziel);
  let jobJetzt = null;
  const add = ziel.addItem;
  ziel.addItem = async i => {
    await add(i);
    jobJetzt.stop = true;
  };
  const halb = await lauf(job => (jobJetzt = job));
  assert.deepEqual(ziel.liste.map(i => i.id), ["1"]);
  assert.equal(halb.results[0].ok, false);
  ziel.addItem = add;
  const ganz = await lauf();
  assert.equal(ganz.results[0].ok, true);
  assert.equal(ganz.events, 2);
  assert.deepEqual(ziel.liste.map(i => i.id), ["1", "2", "3"]);
});

test("Archiv: ist das Ziel nicht lesbar, gilt nichts als gesichert", async () => {
  const ziel = kalender([termin("1")]);
  ziel.getItemsAsArray = async () => { throw new Error("nicht lesbar"); };
  const job = await archiv(kalender([termin("1")]), ziel)();
  assert.equal(job.results[0].ok, false);
  assert.equal(ziel.liste.length, 1);
});

// ---- Outlook-Import ----

test("PST-Import: ein abgelehnter oder nicht prüfbarer Termin zählt als Fehler, die übrigen kommen an; ein zweiter Lauf holt ihn nach", async () => {
  const h = lade();
  const P = h.PstImport;
  P.pause = async () => {};
  P.vevent = x => `UID:${x.uid}`;
  const items = new Map();
  let stoerung = true;
  const ziel = { name: "Probe", type: "storage",
    async getItem(uid) {
      if (stoerung && uid == "b") {
        throw new Error("nicht lesbar");
      }
      return items.get(uid) || null;
    },
    async addItem(i) {
      if (stoerung && i.icalString == "UID:a") {
        throw new Error("abgelehnt");
      }
      items.set(i.icalString.slice(4), i);
    } };
  const cal = { manager: { getCalendars: () => [ziel] }, dtz: {}, timezoneService: { getTimezone: () => null } };
  h.context.ChromeUtils.importESModule = () => ({ cal, CalEvent: class {}, CalTodo: class {} });
  const lauf = async () => {
    const job = { stop: false, events: { added: 0, skipped: 0, failed: 0 } };
    await P.runCalendar(job, { name: "Probe", calendar: [{ items: [{ uid: "a" }, { uid: "b" }, { uid: "c" }] }] });
    return n(job.events);
  };
  assert.deepEqual(await lauf(), { added: 1, skipped: 0, failed: 2 });
  assert.deepEqual([...items.keys()], ["c"]);
  stoerung = false;
  assert.deepEqual(await lauf(), { added: 2, skipped: 1, failed: 0 });
});

// ---- Serie teilen und dabei den Kalender wechseln ----

function teilen() {
  const { context: ctx } = lade();
  const cal = { acl: { isCalendarWritable: () => true, userCanModifyItem: () => true }, item: { findWindow: () => null } };
  class CalModifyTransaction {
    constructor(...args) { this.args = args; }
  }
  ctx.ChromeUtils.importESModule = name => (String(name).includes("calUtils") ? { cal } : { CalModifyTransaction });
  ctx.askOccurrenceFollowing = () => 2;
  const gelesen = [];
  let umgezogen = false; // wie Thunderbird: nach dem Umzug steht die Serie nicht mehr im alten Kalender
  const k1 = { id: "k1", getItem: async id => (gelesen.push(id), umgezogen ? null : frisch) }, k2 = { id: "k2", getItem: async () => null };
  const parent = { id: "serie", calendar: k1 }, frisch = { id: "serie", calendar: k1, frisch: true };
  ctx.splitSeries = von => ({ head: { teil: "alt", von, calendar: k1 }, tail: { teil: "neu" } });
  const s = { k1, k2, frisch, gelesen, tx: [], gekuerzt: [], onSave: null };
  const batch = { commit: async t => {
    s.gekuerzt.push(t.args);
    umgezogen = t.args[1] != k1;
  } };
  const win = { calendarViewController: { deleteOccurrences() {} }, modifyEventWithDialog() {}, gCalBatchTransaction: null,
    openEventDialog: (item, c, mode, onSave) => (s.onSave = onSave),
    doTransaction: async (was, item, c, alt) => void s.tx.push([was, item.teil, c.id, alt?.teil ?? null]),
    startBatchTransaction: () => void (win.gCalBatchTransaction = batch), endBatchTransaction: () => void (win.gCalBatchTransaction = null) };
  ctx.hookFollowingOccurrences(win, []);
  win.modifyEventWithDialog({ isEvent: () => true, parentItem: parent, recurrenceId: {}, calendar: k1 });
  return s;
}

test("Serie teilen mit Kalenderwechsel: beide Teile liegen danach im neuen Kalender, gekürzt wird der frische alte Stand", async () => {
  const s = teilen();
  await s.onSave({ teil: "neu" }, s.k2, null, null);
  assert.deepEqual(s.tx, [["add", "neu", "k2", null]]);
  assert.ok(s.gelesen.length && s.gelesen.every(id => id == "serie"));
  assert.equal(s.gekuerzt.length, 1);
  const [head, ziel, alt] = s.gekuerzt[0];
  assert.equal(head.von, s.frisch);
  assert.equal(head.calendar, s.k2);
  assert.equal(ziel, s.k2);
  // der alte Stand nennt den alten Kalender: daran löscht Thunderbird die Serie dort
  assert.equal(alt, s.frisch);
  assert.equal(alt.calendar, s.k1);
});

test("Serie teilen: im selben Kalender bleibt der alte Teil dort; erneutes Speichern ändert nur den neuen Teil", async () => {
  const s = teilen();
  await s.onSave({ teil: "neu" }, s.k1, null, null);
  await s.onSave({ teil: "neu 2" }, s.k1, { teil: "neu" }, null);
  assert.deepEqual(s.tx, [["add", "neu", "k1", null], ["modify", "neu 2", "k1", "neu"]]);
  assert.equal(s.gekuerzt.length, 1);
  assert.equal(s.gekuerzt[0][0].calendar, s.k1);
  assert.equal(s.gekuerzt[0][1], s.k1);
});

// ---- Aufgaben: „Move to List“ und „Duplicate“ ----

const INFO = readFileSync(new URL("../../extension/api/aufgabeninfo.js", import.meta.url), "utf8");
// „const name = async (…) => { … };“ aus der Closure der Aufgaben-Details, bis zur schließenden Klammer gleicher Einrückung
const hole = name => {
  const m = INFO.match(new RegExp(`\\n( +)const ${name} = (async \\(.*\\) => \\{\\n[\\s\\S]*?\\n)\\1\\};\\n`));
  assert.ok(m, `${name} in aufgabeninfo.js`);
  return `${m[2]}}`;
};

function aufgaben({ serie = false } = {}) {
  const { context } = lade();
  const r = { tx: [], gefragt: 0, neuGezeigt: 0, lehnt: false, fest: new Set() };
  const liste = id => ({ id, stand: new Map(), getItem: async function (x) { return this.stand.get(x) || null; } });
  r.a = liste("a");
  r.b = liste("b");
  const aufgabe = werte => {
    const t = { recurrenceId: null, recurrenceInfo: null, dueDate: { isValid: true }, ...werte };
    t.parentItem ||= t;
    t.clone = () => aufgabe({ ...t, parentItem: t.parentItem == t ? null : t.parentItem });
    return t;
  };
  r.haupt = aufgabe({ id: "1", title: "Milch", calendar: r.a });
  r.gezeigt = r.haupt;
  if (serie) {
    r.gezeigt = aufgabe({ id: "1", title: "Milch", calendar: r.a, recurrenceId: {}, parentItem: r.haupt });
    r.haupt.recurrenceInfo = { getRecurrenceItems: () => [], getOccurrenceFor: () => r.gezeigt };
  }
  r.a.stand.set("1", r.haupt);
  // wie Thunderbird: im neuen Kalender anlegen, dann im alten löschen; abgelehnt ändert nichts
  const win = { doTransaction: async (was, item, ziel, alt) => {
    r.tx.push([was, item.title, ziel.id, alt ? alt.calendar.id : null]);
    if (r.lehnt) {
      throw new Error("abgelehnt");
    }
    ziel.stand.set(item.id, item);
    if (alt && alt.calendar != ziel) {
      alt.calendar.stand.delete(alt.id);
    }
  } };
  r.tree = { currentTask: r.gezeigt };
  const schreibbar = c => !r.fest.has(c.id);
  const cal = { acl: { isCalendarWritable: schreibbar }, getUUID: () => "neu" };
  const umgebung = [r.tree, win, cal, t => schreibbar(t.calendar), () => (r.gefragt++, null), () => r.neuGezeigt++];
  const baue = name => vm.runInContext(
    `((tree, win, cal, writable, askOccurrence, reshow, closing = false, wall = null, fromWall = null) => ${hole(name)})`, context)(...umgebung);
  r.save = baue("save");
  r.verschiebe = () => r.save(it => (it.calendar = r.b), r.b, { series: true });
  r.dupliziere = baue("duplicateTask");
  return r;
}

test("Move to List: die Aufgabe liegt danach nur in der neuen Liste; eine Änderung gleich danach trifft sie dort", async () => {
  const r = aufgaben();
  // (beides auf dem alten gezeigten Stand, ohne das Verschieben abzuwarten)
  await Promise.all([r.verschiebe(), r.save(it => (it.title = "Hafermilch"))]);
  assert.equal(r.a.stand.size, 0);
  assert.deepEqual([...r.b.stand.values()].map(t => t.title), ["Hafermilch"]);
  assert.deepEqual(r.tx, [["modify", "Milch", "b", "a"], ["modify", "Hafermilch", "b", "b"]]);
});

test("Move to List: aus einem Vorkommen zieht ohne Rückfrage die ganze Serie um, nicht nur das Vorkommen", async () => {
  const r = aufgaben({ serie: true });
  await r.verschiebe();
  assert.equal(r.gefragt, 0);
  assert.equal(r.a.stand.size, 0);
  assert.ok(r.b.stand.get("1").recurrenceInfo, "die Wiederholung bleibt");
  assert.equal(r.b.stand.get("1").recurrenceId, null);
});

test("Move to List: lehnt die neue Liste ab, bleibt die Aufgabe in der alten und der Aufrufer erfährt es", async () => {
  const r = aufgaben();
  r.lehnt = true;
  await assert.rejects(r.verschiebe(), /abgelehnt/);
  assert.equal(r.a.stand.get("1"), r.haupt);
  assert.equal(r.haupt.calendar, r.a);
  assert.equal(r.b.stand.size, 0);
  assert.equal(r.tree.__mcMovingTo, null);
  // die Kette merkt sich das gescheiterte Ziel nicht: die nächste Änderung geht in die alte Liste
  r.lehnt = false;
  await r.save(it => (it.title = "Hafermilch"));
  assert.equal(r.a.stand.get("1").title, "Hafermilch");
});

test("Move to List: inzwischen gelöscht oder schreibgeschützt – nichts gespeichert, nichts wiederbelebt", async () => {
  const weg = aufgaben(), fest = aufgaben();
  weg.a.stand.clear();
  await weg.verschiebe();
  assert.deepEqual([weg.tx, weg.b.stand.size, weg.neuGezeigt, weg.tree.__mcMovingTo], [[], 0, 1, null]);
  fest.fest.add("a");
  await fest.verschiebe();
  assert.deepEqual([fest.tx, fest.a.stand.size, fest.b.stand.size], [[], 1, 0]);
});

test("Duplicate: eine Kopie mit eigener Kennung, das Original bleibt; aus einem Vorkommen die ganze Serie", async () => {
  for (const serie of [false, true]) {
    const r = aufgaben({ serie });
    await r.dupliziere();
    assert.deepEqual([...r.a.stand.keys()], ["1", "neu"]);
    assert.equal(r.a.stand.get("1"), r.haupt);
    assert.equal(r.haupt.id, "1");
    assert.equal(!!r.a.stand.get("neu").recurrenceInfo, serie);
    assert.equal(r.a.stand.get("neu").recurrenceId, null);
  }
});

test("Duplicate: schreibgeschützte Liste, keine Auswahl oder Ablehnung ändern nichts", async () => {
  const fest = aufgaben(), leer = aufgaben(), nein = aufgaben();
  fest.fest.add("a");
  leer.tree.currentTask = null;
  nein.lehnt = true;
  for (const r of [fest, leer, nein]) {
    await r.dupliziere();
    assert.deepEqual([...r.a.stand.values()], [r.haupt]);
  }
  assert.deepEqual([fest.tx.length, leer.tx.length, nein.tx.length], [0, 0, 1]);
});
