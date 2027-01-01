// „Dieses und alle folgenden“ löschen, ändern und dabei in einen anderen Kalender verschieben, mit Serienausnahmen
// (gelöschte und geänderte Einzeltermine): echte Teilung (splitSeries, currentHead) an einem Kalender, der wie
// Thunderbird einen veralteten Stand ablehnt. Die Zeit zählt in Tagen, die Serie läuft täglich ab Tag 0
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

class Zeit {
  constructor(t) { Object.assign(this, { t, isDate: false, timezone: "UTC" }); }
  clone() { return new Zeit(this.t); }
  compare(o) { return Math.sign(this.t - o.t); }
  getInTimezone() { return this.clone(); }
  addDuration(d) { this.t += d; }
  subtractDate(o) { return this.t - o.t; }
}
class Regel {
  constructor(count, untilDate = null) { Object.assign(this, { count, untilDate, isNegative: false }); }
  get isByCount() { return this.count > 0; }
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
const entfallen = t => ({ isNegative: true, date: new Zeit(t), clone: () => entfallen(t) });
// geaendert: ursprünglicher Platz → Titel des geänderten Einzeltermins
class Wiederholung {
  constructor(items, geaendert = new Map()) { Object.assign(this, { items, geaendert }); }
  clone() { return new Wiederholung(this.items.map(i => i.clone()), new Map(this.geaendert)); }
  getRecurrenceItems() { return this.items; }
  setRecurrenceItems(items) { this.items = items; }
  getExceptionIds() { return [...this.geaendert.keys()].map(t => new Zeit(t)); }
  removeExceptionFor(id) { this.geaendert.delete(id.t); }
  getOccurrenceDates(von, bis) {
    const weg = new Set(this.items.filter(i => i.isNegative).map(i => i.date.t));
    return this.items.filter(i => !i.isNegative).flatMap(r => r.getOccurrences(von, von, bis)).filter(d => !weg.has(d.t));
  }
}
class Termin {
  constructor(werte) { Object.assign(this, werte); }
  get parentItem() { return this; }
  isEvent() { return true; }
  clone() {
    return new Termin({ ...this, startDate: this.startDate.clone(), endDate: this.endDate.clone(), recurrenceInfo: this.recurrenceInfo?.clone() ?? null });
  }
  // was der Nutzer sieht: „Tag Titel“
  termine() {
    return this.recurrenceInfo.getOccurrenceDates(this.startDate, new Zeit(99))
      .map(d => `${d.t} ${this.recurrenceInfo.geaendert.get(d.t) ?? this.title}`);
  }
}

class Kalender {
  constructor(id) { Object.assign(this, { id, stand: new Map(), fassung: 0 }); }
  async getItem(id) { return this.stand.get(id)?.clone() ?? null; }
  schreibe(item) {
    const neu = item.clone();
    Object.assign(neu, { calendar: this, fassung: ++this.fassung });
    this.stand.set(neu.id, neu);
  }
  pruefe(alt) {
    if (this.stand.get(alt.id)?.fassung !== alt.fassung) {
      throw new Error("veralteter Stand");
    }
  }
  // Änderung von anderswo (Abgleich, zweites Gerät)
  anderswo(id, aendere) {
    const item = this.stand.get(id).clone();
    aendere(item.recurrenceInfo);
    this.schreibe(item);
  }
  termine() { return [...this.stand.values()].flatMap(s => s.termine()).sort((a, b) => parseInt(a) - parseInt(b)); }
}

// Serie mit sechs Terminen: Tag 1 und 4 geändert, Tag 2 gelöscht; gewählt ist der Termin an Tag ab
function fenster({ ab = 3, antwort = 2 } = {}) {
  const { context: ctx, hookFollowingOccurrences } = lade();
  const cal = { createDuration: d => ({ "-PT1S": -0.001, "-P1D": -1 })[d], getUUID: () => "neu",
    acl: { isCalendarWritable: () => true, userCanModifyItem: () => true },
    item: { findWindow: () => null }, window: { promptDeleteItems: () => true } };
  class CalModifyTransaction {
    constructor(item, ziel, alt) { Object.assign(this, { item, ziel, alt }); }
  }
  ctx.Ci = { calIRecurrenceRule: Regel, calISchedulingSupport: class {} };
  ctx.ChromeUtils.importESModule = name => (String(name).includes("calUtils") ? { cal } : { CalModifyTransaction });
  ctx.askOccurrenceFollowing = () => antwort;
  const f = { k1: new Kalender("k1"), k2: new Kalender("k2"), stoerung: 0, schritte: [], thunderbird: [], tail: null, onSave: null };
  f.k1.schreibe(new Termin({ id: "serie", title: "Kurs", startDate: new Zeit(0), endDate: new Zeit(0.1),
    recurrenceInfo: new Wiederholung([new Regel(6), entfallen(2)], new Map([[1, "Kurs früher"], [4, "Kurs später"]])) }));
  // wie Thunderbird: im neuen Kalender anlegen, dann im alten löschen
  const fuehreAus = async (was, item, ziel, alt) => {
    f.schritte.push(was);
    if (was == "modify") {
      alt.calendar.pruefe(alt);
      if (f.stoerung-- > 0) {
        throw new Error("Server nicht erreichbar");
      }
    }
    ziel.schreibe(item);
    if (alt && alt.calendar != ziel) {
      alt.calendar.stand.delete(alt.id);
    }
  };
  const win = { modifyEventWithDialog() {}, gCalBatchTransaction: null,
    calendarViewController: { deleteOccurrences: (items, ganze) => void f.thunderbird.push(ganze ? "ganze Serie" : "nur dieses") },
    openEventDialog: (item, c, art, onSave) => Object.assign(f, { tail: item, onSave }),
    doTransaction: fuehreAus,
    startBatchTransaction: () => void (win.gCalBatchTransaction = { commit: t => fuehreAus("modify", t.item, t.ziel, t.alt) }),
    endBatchTransaction: () => void (win.gCalBatchTransaction = null) };
  hookFollowingOccurrences(win, []);
  const parent = f.k1.stand.get("serie").clone();
  const occ = { isEvent: () => true, parentItem: parent, recurrenceId: new Zeit(ab), calendar: f.k1 };
  f.loesche = async () => {
    win.calendarViewController.deleteOccurrences([occ], false, false);
    await new Promise(r => setTimeout(r, 0));
  };
  f.bearbeite = () => win.modifyEventWithDialog(occ);
  f.speichere = (ziel = f.k1) => {
    const neu = f.tail.clone();
    neu.title = "Kurs neu";
    return f.onSave(neu, ziel, null, null);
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
// Terminen geschah, steht danach in keinem der beiden Teile
bekannterFehler("Alle folgenden ändern: ein bei offenem Dialog anderswo gelöschter späterer Termin kommt nicht wieder", async () => {
  const f = fenster();
  f.bearbeite();
  f.k1.anderswo("serie", w => w.items.push(entfallen(5)));
  await f.speichere();
  assert.deepEqual(f.k1.termine(), [...VORHER, "3 Kurs neu", "4 Kurs später"]);
});

bekannterFehler("Alle folgenden ändern: ein bei offenem Dialog anderswo geänderter späterer Termin behält seine Änderung", async () => {
  const f = fenster();
  f.bearbeite();
  f.k1.anderswo("serie", w => w.geaendert.set(5, "Kurs im Saal"));
  await f.speichere();
  assert.deepEqual(f.k1.termine(), [...VORHER, "3 Kurs neu", "4 Kurs später", "5 Kurs im Saal"]);
});

// Ohne früheren Termin liefert die frische Serie keinen vorderen Teil; currentHead nimmt dann den alten Stand, den
// der Kalender ablehnt (richtig wäre: die ganze alte Serie löschen)
const ohneFruehere = w => {
  w.geaendert.delete(1);
  w.items.push(entfallen(0), entfallen(1));
};
bekannterFehler("Alle folgenden löschen: sind die früheren Termine inzwischen anderswo gelöscht, bleibt nichts stehen", async () => {
  const f = fenster();
  f.k1.anderswo("serie", ohneFruehere);
  await f.loesche();
  assert.ok(f.k1.termine().length == 0 || f.thunderbird.includes("ganze Serie"));
});

// Nach gescheitertem Kürzen gilt der neue Teil als angelegt; erneutes Speichern ändert nur ihn, die alte Serie läuft weiter
bekannterFehler("Alle folgenden ändern: scheiterte das Kürzen einmal, holt erneutes Speichern es nach (sonst steht alles doppelt)", async () => {
  const f = fenster();
  f.stoerung = 1;
  f.bearbeite();
  await assert.rejects(f.speichere(), /nicht erreichbar/);
  const neu = f.k1.stand.get("neu");
  await f.onSave(neu.clone(), f.k1, neu, null);
  assert.deepEqual(f.k1.termine(), [...VORHER, ...NACHHER]);
});
