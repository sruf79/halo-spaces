// Kalender (api/kalender.js): Monatsname, Datum am Monatsende, Kopplung Beginn/Ende, Nachziehen nach _inputBoxValue, Rückfrage bei Serien und das
// Teilen einer Serie ab einem Vorkommen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const offen = (context, name) => vm.runInContext(name, context);
const TAG = 86400;

test("Monat als Zahl: Name über den Jahreswechsel, in der Sprache der Oberfläche, leer statt Fehler", () => {
  const { context } = lade();
  const monthKey = offen(context, "monthKey"), monthTitle = offen(context, "monthTitle");
  assert.equal(monthKey(2027, 0), monthKey(2026, 11) + 1);
  context.Services.locale.appLocalesAsBCP47 = ["en-US"];
  assert.equal(monthTitle(monthKey(2026, 11)), "December 2026");
  assert.equal(monthTitle(2026 * 12 + 11), "December 2026"); // feste Zahl, unabhängig von monthKey
  assert.equal(monthTitle(monthKey(2026, 11) + 1), "January 2027");
  context.Services.locale.appLocalesAsBCP47 = ["de-DE"];
  assert.equal(monthTitle(monthKey(2027, 2)), "März 2027");
  context.Services.locale.appLocalesAsBCP47 = ["keine_Sprache!"];
  assert.equal(monthTitle(monthKey(2027, 2)), "");
  context.Services.locale.appLocalesAsBCP47 = ["!"];
  assert.equal(monthTitle(2027 * 12), "");
});

test("Tag passend zum Monat: 31. wird 30. bzw. 28./29., Jahrhunderte ohne Schalttag", () => {
  const clampDate = offen(lade().context, "clampDate");
  const c = (...d) => [...clampDate(d)].join("-");
  assert.equal(c(2026, 10, 31), "2026-10-30");
  assert.equal(c(2027, 1, 31), "2027-1-28");
  assert.equal(c(2028, 1, 31), "2028-1-29");
  assert.equal(c(2100, 1, 29), "2100-1-28");
  assert.equal(c(2000, 1, 30), "2000-1-29");
  assert.equal(c(2026, 11, 31), "2026-11-31");
  assert.equal(c(2026, 11, 5), "2026-11-5");
});

test("Auswahlfeld von Thunderbird: nach jedem neuen Wert folgt der eigene Aufruf, der Wert bleibt lesbar", async () => {
  const afterInputBoxValue = offen(lade().context, "afterInputBoxValue");
  class Basis {
    set _inputBoxValue(v) { this.wert = v; }
    get _inputBoxValue() { return this.wert; }
  }
  class Feld extends Basis {} // (Setzer erst eine Stufe höher)
  const feld = new Feld(), anderes = new Feld(), gesehen = [];
  afterInputBoxValue(feld, () => gesehen.push(feld.wert));
  feld._inputBoxValue = "10:30";
  assert.deepEqual(gesehen, [], "erst nach Thunderbirds Setzer");
  await null;
  assert.deepEqual(gesehen, ["10:30"]);
  assert.equal(feld._inputBoxValue, "10:30");
  anderes._inputBoxValue = "11:00";
  await null;
  assert.equal(gesehen.length, 1, "andere Felder unberührt");
  const ohne = {}; // ohne den Setzer: nichts
  afterInputBoxValue(ohne, () => {});
  assert.equal(Object.getOwnPropertyDescriptor(ohne, "_inputBoxValue"), undefined);
});

test("Beginn und Ende: Thunderbirds Kopplung ist aus, auch wenn „an“ gemerkt war", () => {
  const keepDurationOneWay = offen(lade().context, "keepDurationOneWay");
  const el = attrs => ({ attrs, getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; } });
  const teile = { "keepduration-button": el({ keep: "true", "aria-pressed": "true" }), "link-image-top": el({ keep: "true" }) };
  const root = el({});
  keepDurationOneWay({ document: { documentElement: root, getElementById: id => teile[id] || null } });
  assert.deepEqual(teile["keepduration-button"].attrs, { keep: "false", "aria-pressed": "false" });
  assert.equal(teile["link-image-top"].attrs.keep, "false");
  assert.equal(root.attrs["mc-keep-duration"], "");
  // Fenster ohne den Knopf: nichts verändert
  const leer = el({});
  keepDurationOneWay({ document: { documentElement: leer, getElementById: () => null } });
  assert.deepEqual(leer.attrs, {});
});

test("Rückfrage bei Serien: jede Wahl hat eigene, übersetzte Texte; Termin und Aufgabe nennen das Richtige", () => {
  const de = lade({ locale: "de-DE" });
  const texte = offen(de.context, "occurrencePromptTexts");
  for (const action of ["delete", "edit"]) {
    for (const type of ["event", "task"]) {
      for (const following of [true, false]) {
        const t = { ...texte(action, type, following) }, fall = `${action} ${type} ${following}`;
        assert.deepEqual(Object.keys(t), ["title", "text", "one", "future", "all"], fall);
        assert.equal(new Set(Object.values(t)).size, 5, fall);
        for (const s of Object.values(t)) {
          assert.notEqual(de.tr(s), s, `ohne Übersetzung: ${s}`);
        }
        assert.match(t.title, new RegExp(type), fall);
        assert.match(t.one, action == "delete" ? /^Delete/ : /^Change/, fall);
        // der Satz nennt nur, was zur Wahl steht
        if (type == "event") {
          assert.equal(/future/.test(t.text), following, fall);
        }
      }
    }
  }
});

// Zeitpunkte als Sekunden; Regeln sind tägliche Serien ab dem Beginn
class Zeit {
  constructor(s, isDate = false) { this.s = s; this.isDate = isDate; }
  clone() { return new Zeit(this.s, this.isDate); }
  getInTimezone() { return this.clone(); }
  compare(o) { return Math.sign(this.s - o.s); }
  addDuration(d) { this.s += d.inSeconds; }
  subtractDate(o) { return dauer(this.s - o.s); }
}
const dauer = inSeconds => ({ inSeconds, clone() { return dauer(this.inSeconds); } });
class Regel {
  constructor({ count = 0, until = null, isNegative = false } = {}) {
    Object.assign(this, { count, untilDate: until, isNegative });
  }
  get isByCount() { return this.count > 0; }
  clone() { return new Regel({ count: this.count, until: this.untilDate, isNegative: this.isNegative }); }
  getOccurrences(start, von, bis) {
    const out = [];
    for (let i = 0; (!this.isByCount || i < this.count) && start.s + i * TAG < bis.s; i++) {
      out.push(new Zeit(start.s + i * TAG));
    }
    return out;
  }
  getNextOccurrence(start, nach) {
    return this.getOccurrences(start, start, new Zeit(nach.s + 2 * TAG)).find(d => d.compare(nach) > 0) ?? null;
  }
}
const datum = (s, isNegative = false) => ({ date: new Zeit(s), isNegative, clone: () => datum(s, isNegative) });
function serie(regeln, { ausnahmen = [], isDate = false } = {}) {
  const info = (items, ids) => ({
    items, ids,
    clone: () => info(items.map(i => i.clone()), [...ids]),
    getRecurrenceItems() { return this.items; },
    setRecurrenceItems(l) { this.items = [...l]; },
    getExceptionIds() { return this.ids.map(s => new Zeit(s)); },
    removeExceptionFor(id) { this.ids = this.ids.filter(s => s != id.s); },
    getOccurrenceDates: (a, b) => regeln.filter(r => r instanceof Regel).flatMap(r => r.getOccurrences(start, a, b)),
  });
  const start = new Zeit(0, isDate);
  const termin = (id, ri) => ({
    id, startDate: start.clone(), endDate: new Zeit(3600), recurrenceInfo: ri,
    clone() { return termin(id, this.recurrenceInfo.clone()); },
  });
  return termin("alt", info(regeln, ausnahmen));
}
function teilen(parent, rid) {
  const { context } = lade();
  context.Ci.calIRecurrenceRule = Regel;
  const sekunden = { "-P1D": -TAG, "-PT1S": -1 };
  context.ChromeUtils.importESModule = () => ({ cal: { createDuration: s => dauer(s === undefined ? 0 : sekunden[s]), getUUID: () => "neu" } });
  return offen(context, "splitSeries")(parent, rid);
}

test("Serie teilen: mit Anzahl bekommt jeder Teil seine Vorkommen, keines doppelt, keines verloren", () => {
  const { head, tail } = teilen(serie([new Regel({ count: 10 })]), new Zeit(3 * TAG));
  const [vorn] = head.recurrenceInfo.items, [hinten] = tail.recurrenceInfo.items;
  assert.equal(vorn.isByCount, false);
  assert.equal(vorn.untilDate.s, 3 * TAG - 1); // eine Sekunde vor dem Vorkommen
  assert.equal(hinten.count, 7);
  assert.equal(head.id, "alt");
  assert.equal(tail.id, "neu");
  assert.equal(tail.startDate.s, 3 * TAG);
  assert.equal(tail.endDate.s, 3 * TAG + 3600); // Dauer wie die Serie
});

test("Serie teilen: ganztägig endet der vordere Teil am Vortag", () => {
  const { head, tail } = teilen(serie([new Regel()], { isDate: true }), new Zeit(3 * TAG, true));
  assert.equal(head.recurrenceInfo.items[0].untilDate.s, 2 * TAG);
  assert.equal(tail.startDate.isDate, true);
  assert.equal(tail.recurrenceInfo.items[0].untilDate, null); // ohne Ende bleibt ohne Ende
});

test("Serie teilen: eine schon früher endende Regel wird vorn nicht verlängert", () => {
  const bis = new Zeit(TAG);
  const mitDatum = teilen(serie([new Regel({ until: bis })]), new Zeit(5 * TAG));
  assert.equal(mitDatum.head.recurrenceInfo.items[0].untilDate.s, TAG);
  // drei Vorkommen und ein späterer Zusatztermin, geteilt am Zusatztermin
  const mitZahl = teilen(serie([new Regel({ count: 3 }), datum(5 * TAG)]), new Zeit(5 * TAG));
  assert.equal(mitZahl.head.recurrenceInfo.items.length, 1);
  assert.equal(mitZahl.head.recurrenceInfo.items[0].count, 3);
  assert.deepEqual(mitZahl.tail.recurrenceInfo.items.map(i => i.date?.s), [5 * TAG]); // die Regel ist aufgebraucht
});

test("Serie teilen: Zusatztermine, gelöschte Tage und geänderte Vorkommen gehen zum richtigen Teil, das Original bleibt", () => {
  const parent = serie([new Regel(), datum(TAG + 60), datum(4 * TAG + 60), datum(TAG, true), datum(6 * TAG, true)],
    { ausnahmen: [2 * TAG, 3 * TAG, 5 * TAG] });
  const { head, tail } = teilen(parent, new Zeit(3 * TAG));
  const zusatz = t => t.recurrenceInfo.items.filter(i => i.date && !i.isNegative).map(i => i.date.s);
  assert.deepEqual(zusatz(head), [TAG + 60]);
  assert.deepEqual(zusatz(tail), [4 * TAG + 60]);
  assert.deepEqual(tail.recurrenceInfo.items.filter(i => i.isNegative).map(i => i.date.s), [6 * TAG]);
  assert.ok(head.recurrenceInfo.items.some(i => i.isNegative && i.date.s == TAG));
  assert.deepEqual(head.recurrenceInfo.ids, [2 * TAG]);
  assert.deepEqual(tail.recurrenceInfo.ids, [3 * TAG, 5 * TAG]);
  assert.equal(parent.recurrenceInfo.items.length, 5);
  assert.equal(parent.recurrenceInfo.items[0].untilDate, null);
  assert.deepEqual(parent.recurrenceInfo.ids, [2 * TAG, 3 * TAG, 5 * TAG]);
});

test("Serie teilen: am ersten Vorkommen, ohne Serie oder ohne Vorkommen gibt es nichts zu teilen", () => {
  assert.equal(teilen(serie([new Regel()]), new Zeit(0)), null);
  assert.equal(teilen(serie([new Regel()]), null), null);
  assert.equal(teilen({ startDate: new Zeit(0), recurrenceInfo: null }, new Zeit(TAG)), null);
});
