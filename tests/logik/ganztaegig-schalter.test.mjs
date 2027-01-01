// „Ganztägig“ aus in der Aufgaben-Info (aufgabeninfo.js, Closure in hookTaskInfo): Start und Fälligkeit bekommen die
// nächste volle Stunde. Der Lauscher wird aus dem Quelltext geholt und mit Attrappen für cal und save ausgeführt.
// Rechner in Europe/Vienna (Umstellung 28.3.2027), Zeitzone des Kalenders ohne Sommerzeit (Attrappe hält nur Felder)
process.env.TZ = "Europe/Vienna";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const { context } = lade();
const quelle = readFileSync(new URL("../../extension/api/aufgabeninfo.js", import.meta.url), "utf8");
const lauscher = quelle.match(/rowOf\("sun"\)\?\.querySelector\("input"\)\?\.addEventListener\("change", (event => \{[\s\S]*?\}\)\.catch\(\(\) => \{\}\);(?: \/\/[^\n]*)?\n {4}\})\);/)[1];
const baue = vm.runInContext(`((cal, save) => ${lauscher})`, context);

// Ergebnis: [Start, Fälligkeit] als „Tag.Monat. Stunde“ in der Zeitzone des Kalenders
function ganztaegigAus(monat, tag, jetztStunde) {
  const cal = {
    createDateTime: () => ({
      resetTo(year, month, day, hour) {
        Object.assign(this, { year, month, day, hour });
      },
    }),
    dtz: { now: () => ({ year: 2027, month: monat - 1, day: tag, hour: jetztStunde, minute: 30, second: 0 }), defaultTimezone: {}, floating: {} },
  };
  const datum = () => ({ isValid: true, isDate: true, year: 2027, month: monat - 1, day: tag });
  const item = { entryDate: datum(), dueDate: datum() };
  baue(cal, async mutate => mutate(item))({ target: { checked: false } });
  return [item.entryDate, item.dueDate].map(d => `${d.day}.${d.month + 1}. ${d.hour}`);
}

test("Ganztägig aus: nächste volle Stunde, Fälligkeit eine Stunde nach dem Start", () => {
  assert.deepEqual([...ganztaegigAus(3, 10, 0)], ["10.3. 1", "10.3. 2"]);
  assert.deepEqual([...ganztaegigAus(3, 10, 22)], ["10.3. 23", "11.3. 0"]);
  assert.deepEqual([...ganztaegigAus(3, 28, 9)], ["28.3. 10", "28.3. 11"]);
});

// 2:00 fehlt nur am Rechner, im Kalender gibt es die Uhrzeit: gerechnet wird trotzdem mit dem Date des Rechners
bekannterFehler("Ganztägig aus um 0:30 am Umstellungstag: Fälligkeit 3:00 statt 2:00 (Kalender ohne Sommerzeit)", () => {
  assert.deepEqual([...ganztaegigAus(3, 28, 0)], ["28.3. 1", "28.3. 2"]);
});

bekannterFehler("Ganztägig aus um 1:30 am Umstellungstag: Start 3:00 statt 2:00 (Kalender ohne Sommerzeit)", () => {
  assert.deepEqual([...ganztaegigAus(3, 28, 1)], ["28.3. 2", "28.3. 3"]);
});
