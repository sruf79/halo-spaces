// „Dieses und alle folgenden“ löschen, ändern und dabei in einen anderen Kalender verschieben, mit Serienausnahmen
// (gelöschte und geänderte Einzeltermine): echte Teilung (splitSeries, currentHead) an einem Kalender, der wie
// Thunderbird einen veralteten Stand ablehnt. Die Zeit zählt in Tagen, die Serie läuft täglich ab Tag 0
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// Dauer in Tagen; wie calIDuration in ganzen Sekunden lesbar und setzbar
const dauer = tage => ({ tage, clone() { return dauer(this.tage); },
  get inSeconds() { return Math.round(this.tage * 86400); }, set inSeconds(s) { this.tage = s / 86400; } });
class Zeit {
  constructor(t) { Object.assign(this, { t, isDate: false, timezone: "UTC" }); }
  clone() { return new Zeit(this.t); }
  compare(o) { return Math.sign(this.t - o.t); }
  getInTimezone() { return this.clone(); }
  addDuration(d) { this.t += d.tage; }
  subtractDate(o) { return dauer(this.t - o.t); }
}
class Regel {
  constructor(count, untilDate = null) { Object.assign(this, { count, untilDate, isNegative: false }); }
  get isByCount() { return this.count > 0; }
  get icalString() { return `RRULE:${this.count}/${this.untilDate?.t ?? ""}`; }
  clone() { return new Regel(this.count, this.untilDate?.clone() ?? null); }
  getOccurrences(start, von, bis) {
    const tage = [];
    for (let i = 0; i < (this.isByCount ? this.count : 99); i++) {
      const t = start.t + i;
      if (t < bis.t && t >= von.t && (!this.untilDate || t <= this.untilDate.t)) {
        tage.push(new Zeit(t));
      }
    }
    return tage;
  }
}
const entfallen = t => ({ isNegative: true, date: new Zeit(t), clone() { return entfallen(this.date.t); } });
const zusatz = t => ({ isNegative: false, date: new Zeit(t), clone() { return zusatz(this.date.t); },
  getOccurrences(start, von, bis) { return this.date.t >= von.t && this.date.t < bis.t ? [this.date.clone()] : []; } });
// geänderter Einzeltermin, wie getExceptionFor ihn liefert
const einzeln = (t, title) => ({ recurrenceId: new Zeit(t), title, icalString: title, clone: () => einzeln(t, title) });
// geaendert: ursprünglicher Platz → Titel des geänderten Einzeltermins
class Wiederholung {
  constructor(items, geaendert = new Map()) { Object.assign(this, { items, geaendert }); }
  clone() { return new Wiederholung(this.items.map(i => i.clone()), new Map(this.geaendert)); }
  getRecurrenceItems() { return this.items; }
  setRecurrenceItems(items) { this.items = items; }
  getExceptionIds() { return [...this.geaendert.keys()].map(t => new Zeit(t)); }
  getExceptionFor(id) { return this.geaendert.has(id.t) ? einzeln(id.t, this.geaendert.get(id.t)) : null; }
  modifyException(ex) { this.geaendert.set(ex.recurrenceId.t, ex.title); }
  removeExceptionFor(id) { this.geaendert.delete(id.t); }
  // wie CalRecurrenceInfo.onStartDateChange: Einzeldaten, UNTIL und Plätze geänderter Termine wandern mit dem Beginn
  verschiebe(d) {
    this.items.forEach(i => (i instanceof Regel ? i.untilDate : i.date)?.addDuration(d));
    this.geaendert = new Map([...this.geaendert].map(([t, title]) => [t + d.tage, title]));
  }
  // wie CalRecurrenceInfo.calculateDates: der Serienbeginn und geänderte Einzeltermine zählen auch, wenn keine Regel sie ergibt
  getOccurrenceDates(von, bis) {
    const weg = new Set(this.items.filter(i => i.isNegative).map(i => i.date.t));
    const start = this.item.startDate;
    const tage = new Set([start, ...this.items.filter(i => !i.isNegative).flatMap(r => r.getOccurrences(start, von, bis)),
      ...this.getExceptionIds()].map(d => d.t));
    return [...tage].filter(t => !weg.has(t) && t >= von.t && t < bis.t).sort((a, b) => a - b).map(t => new Zeit(t));
  }
}
class Termin {
  constructor({ recurrenceInfo = null, ...werte }) { Object.assign(this, werte, { recurrenceInfo }); }
  get recurrenceInfo() { return this.wiederholung; }
  set recurrenceInfo(w) {
    this.wiederholung = w;
    w && (w.item = this);
  }
  get parentItem() { return this; }
  isEvent() { return true; }
  clone() {
    return new Termin({ ...this, startDate: this.startDate.clone(), endDate: this.endDate.clone(), recurrenceInfo: this.recurrenceInfo?.clone() ?? null });
  }
  // was der Nutzer sieht: „Tag Titel“
  termine() {
    return this.recurrenceInfo.getOccurrenceDates(new Zeit(-99), new Zeit(99))
      .map(d => `${d.t} ${this.recurrenceInfo.geaendert.get(d.t) ?? this.title}`);
  }
}

class Kalender {
  // wie CalCachedCalendar: lehnt der Server das Löschen ab (verschluckt), meldet deleteItem trotzdem keinen Fehler; offline
  // bleibt der Termin im Zwischenspeicher und ist nur als gelöscht vermerkt
  constructor(id) {
    Object.assign(this, { id, stand: new Map(), fassung: 0, verschluckt: 0, offline: false, vermerkt: new Set() });
    this.mCachedCalendar = { getItemOfflineFlag: async item => (this.vermerkt.has(item.id) ? 4 : null) };
  }
  // (fragt nicht nach der Fassung, anders als modifyItem)
  async deleteItem(item) {
    if (this.verschluckt-- > 0) {
      return;
    }
    this.offline ? this.vermerkt.add(item.id) : this.stand.delete(item.id);
  }
  async getItem(id) { return this.stand.get(id)?.clone() ?? null; }
  schreibe(item) {
    const neu = item.clone();
    Object.assign(neu, { calendar: this, fassung: ++this.fassung });
    this.stand.set(neu.id, neu);
    return neu.clone();
  }
  pruefe(alt) {
    if (this.stand.get(alt.id)?.fassung !== alt.fassung) {
      throw new Error("veralteter Stand");
    }
  }
  // Änderung von anderswo (Abgleich, zweites Gerät)
  anderswo(id, aendere) {
    const item = this.stand.get(id).clone();
    aendere(item.recurrenceInfo, item);
    this.schreibe(item);
  }
  termine() { return [...this.stand.values()].filter(s => !this.vermerkt.has(s.id)).flatMap(s => s.termine()).sort((a, b) => parseInt(a) - parseInt(b)); }
}

// Serie mit sechs Terminen: Tag 1 und 4 geändert, Tag 2 gelöscht; gewählt ist der Termin an Tag ab
function fenster({ ab = 3, antwort = 2 } = {}) {
  const { context: ctx, hookFollowingOccurrences } = lade();
  const cal = { dtz: { UTC: "UTC" }, createDuration: d => dauer({ "-PT1S": -0.001, "-P1D": -1 }[d] ?? 0), getUUID: () => "neu",
    acl: { isCalendarWritable: () => true, userCanModifyItem: () => true },
    item: { findWindow: () => null }, window: { promptDeleteItems: () => true } };
  class CalModifyTransaction {
    constructor(item, ziel, alt) { Object.assign(this, { was: "modify", item, ziel, alt }); }
  }
  class CalDeleteTransaction {
    constructor(item, ziel) { Object.assign(this, { was: "delete", item, ziel }); }
  }
  ctx.Ci = { calIRecurrenceRule: Regel, calISchedulingSupport: class {}, calIChangeLog: { OFFLINE_FLAG_DELETED_RECORD: 4 } };
  ctx.ChromeUtils.importESModule = name => (String(name).includes("calUtils") ? { cal } : { CalModifyTransaction, CalDeleteTransaction });
  ctx.askOccurrenceFollowing = () => antwort;
  const f = { k1: new Kalender("k1"), k2: new Kalender("k2"), stoerung: 0, antwortWeg: 0, schritte: [], thunderbird: [], meldungen: [], tail: null, onSave: null };
  ctx.Services.prompt.alert = (_, __, text) => f.meldungen.push(text);
  f.k1.schreibe(new Termin({ id: "serie", title: "Kurs", startDate: new Zeit(0), endDate: new Zeit(0.1),
    recurrenceInfo: new Wiederholung([new Regel(6), entfallen(2)], new Map([[1, "Kurs früher"], [4, "Kurs später"]])) }));
  // wie Thunderbird: im neuen Kalender anlegen, dann im alten löschen
  const fuehreAus = async (was, item, ziel, alt) => {
    f.schritte.push(was);
    if (was == "delete") {
      return ziel.deleteItem(item);
    }
    if (was == "modify") {
      alt.calendar.pruefe(alt);
      if (f.stoerung-- > 0) {
        throw new Error("Server nicht erreichbar");
      }
    }
    if (alt?.calendar != ziel && ziel.stand.has(item.id)) {
      throw new Error("ID already exists for addItem");
    }
    const neu = ziel.schreibe(item);
    if (alt && alt.calendar != ziel) {
      await alt.calendar.deleteItem(alt);
    }
    // (geändert, aber die Antwort des Servers ging verloren)
    if (was == "modify" && f.antwortWeg-- > 0) {
      throw new Error("keine Antwort");
    }
    return neu;
  };
  // wie CalTransactionManager: ein Stapel ist ein Schritt; was scheitert, fliegt heraus
  const begehe = async (liste, t) => {
    liste.push(t);
    try {
      t.item = await fuehreAus(t.was, t.item, t.ziel, t.alt) ?? t.item;
    } catch (e) {
      liste.splice(liste.indexOf(t), 1);
      throw e;
    }
  };
  const verlauf = []; // Schritte zum Rückgängigmachen
  const nimmZurueck = async t => {
    if (t.transactions) {
      for (const x of [...t.transactions].reverse()) {
        await nimmZurueck(x);
      }
    } else if (t.was == "modify" && t.alt.calendar == t.ziel) {
      await fuehreAus("modify", t.alt, t.ziel, t.item);
    } else {
      t.was != "delete" && await t.ziel.deleteItem(t.item);
      t.was != "add" && await fuehreAus("add", t.alt ?? t.item, t.alt?.calendar ?? t.ziel, null);
    }
  };
  f.rueckgaengig = () => nimmZurueck(verlauf.pop());
  f.verlauf = verlauf;
  const win = { modifyEventWithDialog() {}, gCalBatchTransaction: null,
    calendarViewController: { deleteOccurrences: (items, ganze) => void f.thunderbird.push(ganze ? "ganze Serie" : "nur dieses") },
    openEventDialog: (item, c, art, onSave) => Object.assign(f, { tail: item, onSave }),
    doTransaction: (was, item, ziel, alt) => begehe(win.gCalBatchTransaction?.transactions ?? verlauf, { was, item, ziel, alt }),
    startBatchTransaction: () => {
      f.stapel = win.gCalBatchTransaction = { transactions: [], commit(t) { return begehe(this.transactions, t); } };
      verlauf.push(f.stapel);
    },
    endBatchTransaction: () => void (win.gCalBatchTransaction = null) };
  hookFollowingOccurrences(win, []);
  const parent = f.k1.stand.get("serie").clone();
  const occ = { isEvent: () => true, parentItem: parent, recurrenceId: new Zeit(ab), calendar: f.k1 };
  f.loesche = async () => {
    win.calendarViewController.deleteOccurrences([occ], false, false);
    await new Promise(r => setTimeout(r, 0));
  };
  f.bearbeite = () => win.modifyEventWithDialog(occ);
  f.speichere = (ziel = f.k1, verschoben = 0) => {
    const neu = f.tail.clone();
    neu.startDate.addDuration(dauer(verschoben));
    neu.recurrenceInfo?.verschiebe(dauer(verschoben));
    neu.title = "Kurs neu";
    // (ab dem zweiten Mal ändert der Dialog den schon angelegten neuen Teil; die Wiederholung hat er noch vom Öffnen)
    return f.onSave(neu, ziel, f.k1.stand.get("neu") || f.k2.stand.get("neu") || null, null);
  };
  return f;
}
const VORHER = ["0 Kurs", "1 Kurs früher"];
const NACHHER = ["3 Kurs neu", "4 Kurs später", "5 Kurs neu"];

test("Alle folgenden löschen: frühere Termine bleiben samt geänderten und gelöschten Einzelterminen, in einem Schritt", async () => {
  const f = fenster();
  assert.deepEqual(f.k1.termine(), [...VORHER, "3 Kurs", "4 Kurs später", "5 Kurs"]);
  await f.loesche();
  assert.deepEqual(f.k1.termine(), VORHER);
  assert.deepEqual(f.schritte, ["modify"]);
  assert.deepEqual(f.thunderbird, []);
});

test("Alle folgenden löschen: ein inzwischen anderswo geänderter früherer Termin behält seine neue Fassung", async () => {
  const f = fenster();
  f.k1.anderswo("serie", w => w.geaendert.set(0, "Kurs im Saal"));
  await f.loesche();
  assert.deepEqual(f.k1.termine(), ["0 Kurs im Saal", "1 Kurs früher"]);
});

test("Alle folgenden löschen: ab dem ersten Termin löscht Thunderbird die ganze Serie, nichts wird gekürzt", async () => {
  const f = fenster({ ab: 0 });
  await f.loesche();
  assert.deepEqual(f.thunderbird, ["ganze Serie"]);
  assert.deepEqual(f.schritte, []);
});

test("Alle folgenden ändern: kein Termin fehlt oder steht doppelt, Ausnahmen bleiben auf beiden Seiten", async () => {
  const f = fenster();
  f.bearbeite();
  await f.speichere();
  assert.deepEqual(f.k1.termine(), [...VORHER, ...NACHHER]);
});

test("Alle folgenden in einen anderen Kalender: dort steht alles samt Ausnahmen, im alten bleibt nichts zurück", async () => {
  const f = fenster();
  f.bearbeite();
  await f.speichere(f.k2);
  assert.deepEqual(f.k2.termine(), [...VORHER, ...NACHHER]);
  assert.deepEqual(f.k1.termine(), []);
});

test("Alle folgenden in einen anderen Kalender: scheitert der Umzug des alten Teils, bleibt er im alten Kalender ganz", async () => {
  const f = fenster();
  f.stoerung = 1;
  f.bearbeite();
  await assert.rejects(f.speichere(f.k2), /nicht erreichbar/);
  assert.deepEqual(f.k1.termine(), [...VORHER, "3 Kurs", "4 Kurs später", "5 Kurs"]);
  assert.deepEqual(f.k2.termine(), NACHHER);
});

// Der neue Teil stammt vom Stand beim Öffnen des Dialogs, gekürzt wird der frische: was dazwischen an späteren
// Terminen geschah, übernehmen changesElsewhere und withChanges in den neuen Teil
test("Alle folgenden ändern: ein bei offenem Dialog anderswo gelöschter späterer Termin kommt nicht wieder", async () => {
  const f = fenster();
  f.bearbeite();
  f.k1.anderswo("serie", w => w.items.push(entfallen(5)));
  await f.speichere();
  assert.deepEqual(f.k1.termine(), [...VORHER, "3 Kurs neu", "4 Kurs später"]);
});

test("Alle folgenden ändern: ein bei offenem Dialog anderswo geänderter späterer Termin behält seine Änderung", async () => {
  const f = fenster();
  f.bearbeite();
  f.k1.anderswo("serie", w => w.geaendert.set(5, "Kurs im Saal"));
  await f.speichere();
  assert.deepEqual(f.k1.termine(), [...VORHER, "3 Kurs neu", "4 Kurs später", "5 Kurs im Saal"]);
});

test("Alle folgenden ändern: ein anderswo auf den Stand der Serie zurückgesetzter Termin verliert seine alte Änderung, auch mit verschobenem Beginn", async () => {
  for (const [um, soll] of [[0, ["3 Kurs neu", "4 Kurs neu", "5 Kurs neu"]], [0.5, ["3.5 Kurs neu", "4.5 Kurs neu", "5.5 Kurs neu"]]]) {
    const f = fenster();
    f.bearbeite();
    f.k1.anderswo("serie", w => void w.geaendert.delete(4));
    await f.speichere(f.k1, um);
    assert.deepEqual(f.k1.termine(), [...VORHER, ...soll]);
  }
});

test("Alle folgenden ändern: ein anderswo hinzugekommener späterer Termin bleibt", async () => {
  const f = fenster();
  f.bearbeite();
  f.k1.anderswo("serie", w => w.items.push(zusatz(8)));
  await f.speichere();
  assert.deepEqual(f.k1.termine(), [...VORHER, ...NACHHER, "8 Kurs neu"]);
});

test("Alle folgenden ändern: mit verschobenem Beginn entfällt der anderswo gelöschte Termin an seinem neuen Platz", async () => {
  const f = fenster();
  f.bearbeite();
  f.k1.anderswo("serie", w => w.items.push(entfallen(5)));
  await f.speichere(f.k1, 0.5);
  assert.deepEqual(f.k1.termine(), [...VORHER, "3.5 Kurs neu", "4.5 Kurs später"]);
});

test("Alle folgenden ändern: der gewählte Termin bleibt, auch wenn er inzwischen anderswo gelöscht wurde", async () => {
  const f = fenster();
  f.bearbeite();
  f.k1.anderswo("serie", w => w.items.push(entfallen(3)));
  await f.speichere();
  assert.deepEqual(f.k1.termine(), [...VORHER, ...NACHHER]);
});

// Ohne früheren Termin liefert die frische Serie keinen vorderen Teil: die ganze alte Serie wird gelöscht
const ohneFruehere = w => {
  w.geaendert.delete(1);
  w.items.push(entfallen(0), entfallen(1));
};
test("Alle folgenden löschen: sind die früheren Termine inzwischen anderswo gelöscht, bleibt nichts stehen", async () => {
  const f = fenster();
  f.k1.anderswo("serie", ohneFruehere);
  await f.loesche();
  assert.ok(f.k1.termine().length == 0 || f.thunderbird.includes("ganze Serie"));
});

test("Alle folgenden ändern: sind die früheren Termine inzwischen anderswo gelöscht, bleibt nur der neue Teil", async () => {
  for (const ziel of ["k1", "k2"]) {
    const f = fenster();
    f.bearbeite();
    f.k1.anderswo("serie", ohneFruehere);
    await f.speichere(f[ziel]);
    assert.deepEqual([...f.k1.termine(), ...f.k2.termine()], NACHHER, ziel);
  }
});

// Nach gescheitertem Kürzen ist der neue Teil schon angelegt; erneutes Speichern ändert ihn und kürzt die alte Serie
test("Alle folgenden ändern: scheiterte das Kürzen einmal, holt erneutes Speichern es nach (sonst steht alles doppelt)", async () => {
  const f = fenster();
  f.stoerung = 1;
  f.bearbeite();
  await assert.rejects(f.speichere(), /nicht erreichbar/);
  const neu = f.k1.stand.get("neu");
  await f.onSave(neu.clone(), f.k1, neu, null);
  assert.deepEqual(f.k1.termine(), [...VORHER, ...NACHHER]);
});

// Der Dialog behält die Wiederholung vom Öffnen und gibt sie bei jedem Speichern wieder mit
test("Alle folgenden ändern: zweimal speichern verliert nichts, was vor dem ersten Mal anderswo geschah", async () => {
  const f = fenster();
  f.bearbeite();
  f.k1.anderswo("serie", w => {
    w.items.push(entfallen(5), zusatz(8));
    w.geaendert.set(4, "Kurs im Saal");
  });
  const soll = [...VORHER, "3 Kurs neu", "4 Kurs im Saal", "8 Kurs neu"];
  for (let i = 0; i < 3; i++) {
    await f.speichere();
    assert.deepEqual(f.k1.termine(), soll, `Speichern ${i + 1}`);
  }
  await f.speichere(f.k1, 0.5);
  assert.deepEqual(f.k1.termine(), [...VORHER, "3.5 Kurs neu", "4.5 Kurs im Saal", "8.5 Kurs neu"]);
});

test("Alle folgenden ändern: ging nur die Antwort auf das Kürzen verloren, bleibt das Übernommene beim nächsten Speichern", async () => {
  const f = fenster();
  f.antwortWeg = 1;
  f.bearbeite();
  f.k1.anderswo("serie", w => w.items.push(entfallen(5)));
  await assert.rejects(f.speichere(), /keine Antwort/);
  await f.speichere();
  assert.deepEqual(f.k1.termine(), [...VORHER, "3 Kurs neu", "4 Kurs später"]);
});

// Gelöscht statt gekürzt wird nur eine sonst unveränderte Serie, der die früheren Termine fehlen
const UMGEBAUT = {
  "später beginnend": (w, item) => item.startDate.addDuration(dauer(10)),
  "andere Regel": w => {
    ohneFruehere(w);
    w.items[0] = new Regel(9);
  },
  "nur noch ein einzelner späterer Termin": (w, item) => {
    item.startDate.addDuration(dauer(10));
    item.recurrenceInfo = null;
  },
};
for (const [wie, aendere] of Object.entries(UMGEBAUT)) {
  test(`Serie anderswo umgebaut (${wie}): „alle folgenden“ löscht sie nie, sondern meldet es; Getipptes wird gespeichert`, async () => {
    const f = fenster();
    f.k1.anderswo("serie", aendere);
    const fassung = () => f.k1.stand.get("serie")?.fassung, vorher = fassung();
    await f.loesche();
    assert.deepEqual([fassung(), f.schritte, f.meldungen.length], [vorher, [], 1]);
    const g = fenster();
    g.bearbeite();
    g.k1.anderswo("serie", aendere);
    const stand = g.k1.stand.get("serie").fassung;
    await assert.rejects(g.speichere(), /changed elsewhere/);
    assert.deepEqual([g.k1.stand.get("serie").fassung, g.k1.stand.get("neu").title, g.meldungen.length], [stand, "Kurs neu", 1]);
  });
}

// Die früheren Termine gelöscht, dafür einer vor dem Serienbeginn: entweder wird richtig gekürzt (er allein bleibt) oder
// gemeldet und nichts angetastet; still verschwinden darf er nie
test("Alle folgenden: ein anderswo hinzugekommener Zusatztermin vor dem Serienbeginn geht nie verloren", async () => {
  const aendere = w => {
    ohneFruehere(w);
    w.items.push(zusatz(-3));
  };
  const pruefe = (f, gemeldet) => assert.deepEqual([...f.k1.stand.get("serie").termine()],
    gemeldet ? ["-3 Kurs", "3 Kurs", "4 Kurs später", "5 Kurs"] : ["-3 Kurs"]);
  const f = fenster();
  f.k1.anderswo("serie", aendere);
  await f.loesche();
  pruefe(f, f.meldungen.length);
  const g = fenster();
  g.bearbeite();
  g.k1.anderswo("serie", aendere);
  await g.speichere().catch(e => assert.match(String(e), /changed elsewhere/));
  pruefe(g, g.meldungen.length);
  assert.deepEqual([...g.k1.stand.get("neu").termine()], NACHHER);
});

test("Alle folgenden löschen: lehnt der Server das Löschen der alten Serie ab, ohne dass Thunderbird es meldet, steht es da", async () => {
  const f = fenster();
  f.k1.anderswo("serie", ohneFruehere);
  f.k1.verschluckt = 1;
  await f.loesche();
  assert.equal(f.meldungen.length, 1);
  await f.loesche();
  assert.deepEqual([f.k1.termine(), f.meldungen.length], [[], 1]);
});

test("Alle folgenden ändern: ein verschluckter Serverfehler beim Löschen gilt nicht als gekürzt, erneutes Speichern holt es nach", async () => {
  for (const [ziel, anderswo] of [["k1", ohneFruehere], ["k2", ohneFruehere], ["k2", () => {}]]) {
    const f = fenster();
    f.bearbeite();
    f.k1.anderswo("serie", anderswo);
    f.k1.verschluckt = 1;
    await assert.rejects(f.speichere(f[ziel]), /still there/);
    assert.ok(f.k1.stand.has("serie"));
    assert.equal(f.meldungen.length, 1);
    await f.speichere(f[ziel]);
    const davor = anderswo == ohneFruehere ? [] : VORHER;
    assert.deepEqual([...f.k1.termine(), ...f.k2.termine()], [...davor, ...NACHHER], ziel);
    // Rückgängig: jeder Schritt genau einmal
    assert.equal(f.stapel.transactions.length, 2, "das Anlegen und das Kürzen");
  }
});

test("Alle folgenden offline: die alte Serie ist zum Löschen vermerkt, das gilt als gelöscht und meldet nichts", async () => {
  for (const ziel of ["k1", "k2"]) {
    const f = fenster();
    f.bearbeite();
    f.k1.anderswo("serie", ohneFruehere);
    f.k1.offline = true;
    await f.speichere(f[ziel]);
    assert.deepEqual([[...f.k1.termine(), ...f.k2.termine()], f.meldungen], [NACHHER, []], ziel);
  }
});

// Der neue Teil kennt nur die Regel vom Öffnen: Gekürzt würde die neue Fassung, und die Termine, die es nur in ihr gibt,
// verschwänden ohne Hinweis
const ANDERER_LAUF = {
  "verlängert": w => void (w.items[0] = new Regel(20)),
  "verschoben": (w, item) => item.startDate.addDuration(dauer(0.5)),
};
for (const [wie, aendere] of Object.entries(ANDERER_LAUF)) {
  test(`Alle folgenden ändern: bei offenem Dialog anderswo ${wie}e Serie wird nicht gekürzt, sondern gemeldet`, async () => {
    const f = fenster();
    f.bearbeite();
    f.k1.anderswo("serie", aendere);
    const termine = id => [...f.k1.stand.get(id).termine()];
    const vorher = termine("serie");
    for (let i = 1; i <= 2; i++) {
      await assert.rejects(f.speichere(), /changed elsewhere/);
      assert.deepEqual(termine("serie"), vorher);
      assert.deepEqual(termine("neu"), NACHHER);
      assert.equal(f.meldungen.length, i);
    }
  });
}

// ---- Rückgängig ----

const ALLES = [...VORHER, "3 Kurs", "4 Kurs später", "5 Kurs"];
const alle = f => [...f.k1.termine(), ...f.k2.termine()];

test("Alle folgenden ändern, dann Rückgängig: die Serie ist wieder ganz, der neue Teil weg, in einem Schritt", async () => {
  for (const ziel of ["k1", "k2"]) {
    const f = fenster();
    f.bearbeite();
    await f.speichere(f[ziel]);
    assert.equal(f.verlauf.length, 1);
    await f.rueckgaengig();
    assert.deepEqual([f.k1.termine(), f.k2.termine()], [ALLES, []], ziel);
  }
});

test("Alle folgenden löschen, dann Rückgängig: alle Termine sind wieder da", async () => {
  const f = fenster();
  await f.loesche();
  await f.rueckgaengig();
  assert.deepEqual(f.k1.termine(), ALLES);
});

test("Alle folgenden ändern: mehrmals gespeichert, dazwischen scheiterte das Kürzen – Rückgängig führt Schritt für Schritt zurück", async () => {
  const faelle = {
    "Kürzen abgelehnt": f => void (f.stoerung = 1),
    "Umzug, Löschen verschluckt": f => void (f.k1.verschluckt = 1),
  };
  for (const [wie, stoere] of Object.entries(faelle)) {
    const f = fenster(), ziel = wie.startsWith("Umzug") ? f.k2 : f.k1;
    f.bearbeite();
    stoere(f);
    await assert.rejects(f.speichere(ziel));
    await f.speichere(ziel);
    assert.deepEqual(alle(f), [...VORHER, ...NACHHER], wie);
    assert.equal(f.verlauf.length, 2);
    await f.rueckgaengig();
    await f.rueckgaengig();
    assert.deepEqual([f.k1.termine(), f.k2.termine()], [ALLES, []], wie);
  }
});

test("Alle folgenden ändern: auch direkt nach einem gescheiterten Kürzen verliert Rückgängig keinen Termin der alten Serie", async () => {
  for (const [ziel, stoere] of [["k1", f => void (f.stoerung = 1)], ["k2", f => void (f.stoerung = 1)], ["k2", f => void (f.k1.verschluckt = 1)]]) {
    const f = fenster();
    f.bearbeite();
    stoere(f);
    await assert.rejects(f.speichere(f[ziel]));
    await f.rueckgaengig().catch(() => {});
    assert.deepEqual(f.k1.termine(), ALLES, ziel);
  }
});
