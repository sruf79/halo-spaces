// Kalender-Suche: nach dem Wählen eines Treffers bleibt die Tastatur in der Trefferliste (CalSearch.keepFocus)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

function aufbau() {
  const { CalSearch, context } = lade();
  const win = fenster(), d = win.document;
  // Uhr des Fensters auch für Date.now() der Suche
  let ms = 1e6;
  context.Date = class extends Date { static now() { return ms; } };
  const zeile = (n, an) => el(d, `li#${n}`, an ? { selected: "" } : {});
  const a = zeile("a", true), b = zeile("b"), termin = el(d, "calendar-event-box"), feld = el(d, "input");
  d.body.append(a, b, termin, feld);
  const weiter = n => {
    for (let i = 0; i < n; i += 30) {
      ms += 30;
      win.weiter(30);
    }
  };
  a.focus();
  return { S: CalSearch, win, d, a, b, termin, feld, weiter };
}

test("Kalender-Suche: nimmt sich der gewählte Termin den Fokus oder geht er verloren, kehrt er in die Zeile zurück", () => {
  const { S, win, d, a, termin, weiter } = aufbau();
  S.keepFocus(win, a);
  termin.focus();
  weiter(30);
  assert.equal(d.activeElement, a);
  weiter(600); // verspätet nach dem Wechsel der Woche
  d.activeElement = null;
  weiter(30);
  assert.equal(d.activeElement, a);
  d.body.focus();
  weiter(30);
  assert.equal(d.activeElement, a);
});

test("Kalender-Suche: in ein anderes Feld gewechselt bleibt der Fokus dort; nach 1,5 s ist Schluss", () => {
  const { S, win, d, a, feld, termin, weiter } = aufbau();
  S.keepFocus(win, a);
  feld.focus();
  weiter(90);
  assert.equal(d.activeElement, feld);
  weiter(1500);
  termin.focus();
  weiter(60);
  assert.equal(d.activeElement, termin);
  assert.deepEqual([win.wartend().length, win.zahlHoerer("mousedown")], [0, 0]);
});

test("Kalender-Suche: Mausklick, andere Zeile gewählt oder Zeile weg beendet das Festhalten", () => {
  for (const ende of [x => x.win.rufe({ type: "mousedown" }, true), x => x.a.removeAttribute("selected"), x => x.a.remove()]) {
    const x = aufbau();
    x.S.keepFocus(x.win, x.a);
    ende(x);
    x.termin.focus();
    x.weiter(60);
    assert.equal(x.d.activeElement, x.termin);
    assert.deepEqual([x.win.wartend().length, x.win.zahlHoerer("mousedown")], [0, 0]);
  }
});

test("Kalender-Suche: schnell weitergeblättert hält nur die zuletzt gewählte Zeile den Fokus", () => {
  const { S, win, d, a, b, termin, weiter } = aufbau();
  S.keepFocus(win, a);
  b.setAttribute("selected", "");
  b.focus();
  S.keepFocus(win, b);
  termin.focus();
  weiter(30);
  assert.equal(d.activeElement, b);
  assert.equal(win.wartend().length, 1);
});
