// Mailliste: Wege von Thunderbird, die Mails ändern, verschieben oder kopieren, aber an der Hülle für zugeklappte
// Unterhaltungen vorbeigehen (hookCollapsedCommands in mailliste.js umhüllt nur die Namen ihrer Liste in _callbackCommands).
// Sie treffen auch die ausgeblendeten Kopien derselben Mail. Der Verteiler ist Thunderbird 162 nachgebaut (mailCommon.js
// doCommand, about3Pane.js _onDragStart und „toggle-flag“); wird eine Lücke an anderer Stelle als in hookCollapsedCommands
// geschlossen, muss der Aufbau hier diese Stelle mit anmelden.
// Kein Fall: Antworten und Weiterleiten (Thunderbird sperrt sie bei zugeklappten Unterhaltungen, halo nimmt die Karte),
// Unterhaltung ignorieren und beobachten (gelten ohnehin der ganzen Unterhaltung)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

// eine zugeklappte Unterhaltung an Zeile 0, Mails als „Ordner/Message-ID“
function aufbau(namen) {
  const l = lade();
  l.context.ChromeUtils.importESModule = () => ({ MailUtils: { confirmDelete: () => true } });
  const mails = namen.map((name, k) => ({ name, messageId: name.split("/")[1], messageKey: k + 1, folder: { URI: name.split("/")[0] } }));
  const st = { offen: false, getroffen: [] };
  let gewaehlt = [0];
  // wie Thunderbird: eine zugeklappte erste Zeile steht für alle Mails der Unterhaltung
  const mailsDer = i => (i == 0 && !st.offen ? mails : [mails[i]]);
  const auswahl = () => gewaehlt.flatMap(mailsDer);
  const treffe = liste => st.getroffen.push(...liste.map(h => h.name));
  const view = {
    sortType: 1, sortOrder: 1, viewFlags: 1,
    get rowCount() { return st.offen ? mails.length : 1; },
    get numSelected() { return auswahl().length; },
    selection: { get count() { return gewaehlt.length; } },
    isContainer: i => i == 0,
    isContainerOpen: () => st.offen,
    getLevel: i => (i ? 1 : 0),
    getFlagsAt: () => 0,
    getThreadContainingIndex: () => ({ numChildren: mails.length, getChildHdrAt: n => mails[n] }),
    getMsgHdrAt: i => mails[i],
    getSelectedMsgHdrs: auswahl,
    getCollapsedMsgHdrsAt: mailsDer,
    toggleOpenState() {
      st.offen = !st.offen;
      gewaehlt = st.offen ? gewaehlt : gewaehlt.filter(i => i == 0);
    },
    findIndexOfMsgHdr: h => (mails.indexOf(h) < view.rowCount ? mails.indexOf(h) : 0xffffffff),
    doCommand: () => treffe(auswahl()),
  };
  const tree = {
    currentIndex: 0,
    get selectedIndices() { return [...gewaehlt].sort((a, b) => a - b); },
    setSelectedIndices: x => (gewaehlt = [...x]),
    toggleSelectionAtIndex: (i, an) => (gewaehlt = [...gewaehlt.filter(k => k != i), ...(an ? [i] : [])]),
  };
  const ausAuswahl = () => treffe(view.getSelectedMsgHdrs());
  const cc = {
    _viewCommands: { cmd_markAsNotJunk: 7 },
    _callbackCommands: { cmd_markAsJunk: () => view.doCommand(6), cmd_copyMessage: ausAuswahl, cmd_applyFiltersToSelection: ausAuswahl,
      cmd_copyDecryptedTo: ausAuswahl },
    doCommand(command, ...args) {
      if (command in this._viewCommands) {
        view.doCommand(this._viewCommands[command]);
      } else {
        this._callbackCommands[command](...args);
      }
    },
  };
  const threadPane = {
    _onDragStart: ausAuswahl,
    toggleFlag: index => treffe(view.getCollapsedMsgHdrsAt(index)),
  };
  const win = { commandController: cc, gDBView: view, threadTree: tree, threadPane, gFolder: { isSpecialFolder: () => false } };
  const ich = Object.assign(Object.create(l.CardEnhancer.prototype), { addWinRestorer() {} });
  ich.hookCollapsedCommands(win);
  return { st, befehl: name => cc.doCommand(name, "ziel"), ziehen: () => threadPane._onDragStart({}), stern: () => threadPane.toggleFlag(0) };
}

const WEGE = {
  "Kein Spam": a => a.befehl("cmd_markAsNotJunk"),
  "Regeln anwenden": a => a.befehl("cmd_applyFiltersToSelection"),
  "Entschlüsselt kopieren": a => a.befehl("cmd_copyDecryptedTo"),
  "Ziehen auf einen Ordner": a => a.ziehen(),
  "Stern auf der Karte": a => a.stern(),
};
const KOPIE = ["Ein/a", "Ein/b", "Archiv/b"], SICHTBAR = ["Ein/a", "Ein/b"];
// Regeln lässt Thunderbird bei mehreren Mails nur in einem einzelnen Ordner zu: dort liegt die Kopie im selben Ordner
const mitKopie = name => (name == "Regeln anwenden" ? ["Ein/a", "Ein/b", "Ein/b"] : KOPIE);

test("Nachbau: „Spam“ und „Kopieren“ gehen durch die Hülle und lassen die ausgeblendete Kopie aus", () => {
  for (const name of ["cmd_markAsJunk", "cmd_copyMessage"]) {
    const a = aufbau(KOPIE);
    a.befehl(name);
    assert.deepEqual(a.st.getroffen, SICHTBAR, name);
    assert.equal(a.st.offen, false, name);
  }
});

test("Ohne Kopie trifft jeder dieser Wege die ganze zugeklappte Unterhaltung genau einmal", () => {
  for (const [name, weg] of Object.entries(WEGE)) {
    const a = aufbau(["Ein/a", "Ein/b", "Ein/c"]);
    weg(a);
    assert.deepEqual(a.st.getroffen, ["Ein/a", "Ein/b", "Ein/c"], name);
  }
});

const FOLGE = {
  "Kein Spam": "die Kopie wird mit umgestuft",
  "Regeln anwenden": "DATENVERLUST möglich, eine Regel mit „Löschen“ löscht die unsichtbare Kopie mit",
  "Entschlüsselt kopieren": "die Mail kommt doppelt im Ziel an",
  "Ziehen auf einen Ordner": "DATENVERLUST möglich, die Kopie verschwindet aus ihrem Ordner, beim Papierkorb ohne Rückfrage",
  "Stern auf der Karte": "ein Klick nimmt auch der Kopie den Stern, gesetzt wird er so nicht, weil halo ihn nur bei markierten zeigt",
};
for (const [name, weg] of Object.entries(WEGE)) {
  bekannterFehler(`Zugeklappt: „${name}“ lässt die ausgeblendete Kopie aus (heute: ${FOLGE[name]})`, () => {
    const a = aufbau(mitKopie(name));
    weg(a);
    assert.deepEqual(a.st.getroffen, SICHTBAR);
  });
}
