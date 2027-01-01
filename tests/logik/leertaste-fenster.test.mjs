// Mail: Leertaste in der Mailliste am Fenster (hookSpaceKey in extension/api/mailliste.js). Die reinen Rechnungen dazu prüft leertaste.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

// Fenster-Attrappe: Liste mit zeilen Mails, Leseansicht mit Scrollstand; drueck() liefert, was geschah
function aufbau({ zeilen = 3, index = 0, sichtbar = true, scrollY = 0, scrollMaxY = 1000, innerHeight = 400, karten = null,
  numSelected = 1, count = 1, koepfe = [], kopien = [] } = {}) {
  const { CardEnhancer } = lade();
  const log = [];
  const seite = { scrollY, scrollMaxY, innerHeight, scrollTo: o => log.push(["scroll", o.top]) };
  let handler = null, zurueck = null;
  const win = {
    addEventListener: (typ, fn, capture) => (handler = { typ, fn, capture }),
    removeEventListener: (typ, fn) => (handler = handler?.fn === fn ? null : handler),
    threadTree: { selectedIndex: index, scrollToIndex: i => log.push(["zeige", i]) },
    gDBView: {
      rowCount: zeilen, numSelected, selection: { count },
      getMsgHdrAt: i => {
        if (koepfe.includes(i)) {
          throw new Error("Gruppenkopf");
        }
        return { i };
      },
      getFlagsAt: i => (koepfe.includes(i) ? 0x20000000 : 0),
    },
    paneLayout: { messagePaneVisible: sichtbar },
    messageBrowser: { contentWindow: { getMessagePaneBrowser: () => ({ contentWindow: seite }) } },
    top: { goDoCommand: (befehl, ev) => log.push(ev ? [befehl, "mit Ereignis"] : [befehl]) },
  };
  const ich = Object.assign(Object.create(CardEnhancer.prototype), {
    addWinRestorer: (w, fn) => (zurueck = fn),
    spaceCards: () => karten,
    isDuplicateIndex: (view, k) => kopien.includes(k),
  });
  ich.hookSpaceKey(win);
  const drueck = (extra = {}, ziel = "liste") => {
    log.length = 0;
    const ev = {
      key: " ", gestoppt: 0, ...extra,
      target: { closest: s => (s == "#threadTree" ? (ziel == "fremd" ? null : {}) : ziel == "feld" ? {} : null) },
      preventDefault: () => ev.gestoppt++, stopPropagation: () => ev.gestoppt++,
    };
    handler.fn(ev);
    return { log: log.map(e => e.join(" ")), ganz: ev.gestoppt == 2, gar: ev.gestoppt == 0 };
  };
  return { win, seite, drueck, handler: () => handler, zurueck: () => zurueck() };
}

test("Leertaste am Fenster: nie über das Ende hinaus, Umschalttaste nie vor den Anfang", () => {
  assert.deepEqual(aufbau({ scrollY: 800 }).drueck().log, ["scroll 1000"]);
  assert.deepEqual(aufbau({ scrollY: 150 }).drueck({ shiftKey: true }).log, ["scroll 0"]);
});

test("Leertaste am Fenster: am Ende die nächste Mail, Gruppenköpfe und ausgeblendete Kopien übersprungen", () => {
  const { win, drueck } = aufbau({ zeilen: 5, scrollY: 1000, koepfe: [1], kopien: [2] });
  assert.deepEqual(drueck().log, ["zeige 3"]);
  assert.equal(win.threadTree.selectedIndex, 3);
});

test("Leertaste am Fenster: letzte Mail am Ende bleibt gewählt, die Taste geht nicht an Thunderbird", () => {
  const { win, drueck } = aufbau({ zeilen: 2, index: 1, scrollY: 1000 });
  const r = drueck();
  assert.deepEqual(r.log, []);
  assert.ok(r.ganz);
  assert.equal(win.threadTree.selectedIndex, 1);
});

test("Leertaste am Fenster: Umschalttaste am Anfang gibt Thunderbird das Ereignis mit", () => {
  assert.deepEqual(aufbau().drueck({ shiftKey: true }).log, ["cmd_space mit Ereignis"]);
});

test("Leertaste am Fenster: Gruppenkopf, keine oder mehrere Mails gewählt: Thunderbird machen lassen", () => {
  assert.ok(aufbau({ koepfe: [0] }).drueck().gar);
  assert.ok(aufbau({ index: -1 }).drueck().gar);
  assert.ok(aufbau({ numSelected: 2, count: 2 }).drueck().gar);
});

test("Leertaste am Fenster: Leseansicht in eigenem Prozess (kein Fensterzugriff) bleibt bei Thunderbird", () => {
  const { win, drueck } = aufbau();
  win.messageBrowser.contentWindow.getMessagePaneBrowser = () => ({ contentWindow: null });
  assert.ok(drueck().gar);
});

// Das gemerkte Ziel des weichen Blätterns gilt je Leseansicht, nicht je Mail. Das Fensterobjekt der Leseansicht bleibt beim
// Mailwechsel dasselbe; der nächste Druck innerhalb einer Sekunde rechnet dann vom Ziel der vorigen Mail aus
bekannterFehler("Leertaste: nach dem schnellen Sprung zur nächsten Mail beginnt das Blättern dort am Anfang", () => {
  const { win, seite, drueck } = aufbau({ scrollY: 800 });
  assert.deepEqual(drueck().log, ["scroll 1000"]);
  assert.deepEqual(drueck().log, ["zeige 1"]);
  assert.equal(win.threadTree.selectedIndex, 1);
  Object.assign(seite, { scrollY: 0, scrollMaxY: 3000 }); // die neue Mail steht am Anfang
  assert.deepEqual(drueck().log, ["scroll 400"]);
});
