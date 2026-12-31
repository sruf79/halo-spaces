// Datum-Uhrzeit-Felder im Termin (hookDateTimePickers): eine getippte Uhrzeit vor dem Beginn legt das Ende auf den
// Folgetag, ohne dass es zwischendurch vor dem Beginn liegt; jedes Feld nur einmal verdrahtet
process.env.TZ = "Europe/Vienna";
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const d = (tag, h, m = 0) => new Date(2027, 2, tag, h, m); // 28.3.2027: Umstellung auf Sommerzeit

function fenster(beginn, ende, { gesperrt = false } = {}) {
  const { context } = lade();
  let wert = new Date(ende);
  const gesehen = [], verdrahtet = [], popups = [];
  const feld = setzen => ({
    _popup: { addEventListener: (t, fn) => popups.push(fn) },
    hasAttribute: () => gesperrt,
    set value(v) { setzen(v); gesehen.push(new Date(wert)); },
  });
  const dp = feld(t => (wert = new Date(t.getFullYear(), t.getMonth(), t.getDate(), wert.getHours(), wert.getMinutes())));
  const tp = feld(([h, m]) => (wert = new Date(wert.getFullYear(), wert.getMonth(), wert.getDate(), h, m)));
  const dtp = id => ({ id, querySelector: s => (s == "datepicker" ? dp : tp), get value() { return wert; } });
  const enden = dtp("event-endtime");
  const win = { document: { querySelectorAll: () => [enden], getElementById: () => ({ value: beginn }) }, setTimeout: fn => fn() };
  let setzer;
  context.inlineTimeEdit = (w, p, set) => { setzer = set; verdrahtet.push("zeit"); return { segs: ["h"], pick: x => verdrahtet.push("wahl " + x) }; };
  context.inlineDatePicker = () => verdrahtet.push("datum");
  context.endTimeList = () => verdrahtet.push("liste");
  context.hookDateTimePickers(win);
  context.hookDateTimePickers(win);
  return { tippe: v => setzer(v), wert: () => wert, gesehen, verdrahtet, popups };
}

test("Ende-Feld: verdrahtet Uhrzeit, Endzeit-Liste und Datum genau einmal; das Stundenraster öffnet nie", () => {
  const f = fenster(d(10, 9), d(10, 10));
  assert.deepEqual(f.verdrahtet, ["zeit", "liste", "datum"]);
  let verhindert = 0;
  const popup = f.popups[0];
  popup({ target: {}, preventDefault: () => verhindert++ });
  assert.equal(verhindert, 0);
});

test("Ende-Feld: Uhrzeit vor dem Beginn → Folgetag, wieder danach → zurück; nie zwischendurch vor dem Beginn", () => {
  const beginn = d(27, 22);
  const f = fenster(beginn, d(27, 23));
  f.tippe([1, 0]);
  assert.equal(f.wert().getTime(), d(28, 1).getTime());
  f.tippe([23, 30]);
  assert.equal(f.wert().getTime(), d(27, 23, 30).getTime());
  assert.ok(f.gesehen.every(t => t >= beginn), f.gesehen.map(String).join("; "));
});

test("Ende-Feld: am selben Tag oder gesperrt wird nur die Uhrzeit gesetzt", () => {
  const a = fenster(d(10, 9), d(10, 10));
  a.tippe([11, 15]);
  assert.equal(a.wert().getTime(), d(10, 11, 15).getTime());
  assert.equal(a.gesehen.length, 1);
  const b = fenster(d(10, 22), d(10, 23), { gesperrt: true });
  b.tippe([1, 0]);
  assert.equal(b.wert().getTime(), d(10, 1).getTime());
});
