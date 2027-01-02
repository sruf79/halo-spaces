// Mailliste: Befehl auf eine zugeklappte Unterhaltung trifft ihre Mails, aber nicht die ausgeblendeten Kopien
// derselben Mail aus anderen Ordnern (collapsedSelection, collapsedDeleteAsk, hookCollapsedCommands in mailliste.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Zugeklappt: Auswahl nach dem Aufklappen ohne Kopien, Zeilen darunter verschoben", () => {
  const { collapsedSelection } = lade();
  // Zeile 5 klappt um 3 auf (Zeile 7 ist Kopie), Zeile 2 um 2 (keine Kopie)
  const auf = { 5: 3, 2: 2 };
  // (von unten nach oben: dup fragt erst 5–8 im Stand nach dem Aufklappen von 5, dann 2–4)
  assert.deepEqual([...collapsedSelection([2, 5], i => auf[i] ?? 0, k => k == 7)], [2, 3, 4, 7, 8, 10]);
});

test("Zugeklappt: nichts aufzuklappen lässt die Auswahl unverändert", () => {
  const { collapsedSelection } = lade();
  assert.deepEqual([...collapsedSelection([1, 4, 6], () => 0, () => true)], [1, 4, 6]);
});

test("Zugeklappt: nur Kopien aufgeklappt ergibt die Wurzel, Wurzel als Kopie fehlt", () => {
  const { collapsedSelection } = lade();
  assert.deepEqual([...collapsedSelection([3], i => (i == 3 ? 2 : 0), k => k > 3)], [3]);
  assert.deepEqual([...collapsedSelection([3], i => (i == 3 ? 2 : 0), k => k == 3)], [4, 5]);
});

test("Zugeklappt: eigene Rückfrage nur, wenn Thunderbird danach keine Löschwarnung zeigt", () => {
  const { collapsedDeleteAsk } = lade();
  const an = { warnTrash: true, warnShift: true, warnCollapsed: true };
  assert.equal(collapsedDeleteAsk({ ...an, warnCollapsed: false }), false);
  assert.equal(collapsedDeleteAsk({ ...an, trash: true }), false);
  assert.equal(collapsedDeleteAsk({ ...an, shift: true }), false);
  assert.equal(collapsedDeleteAsk({ ...an, shift: true, trash: true, warnTrash: false }), true);
  assert.equal(collapsedDeleteAsk(an), true);
  assert.equal(collapsedDeleteAsk({ ...an, shift: true, warnShift: false }), true);
});

// Attrappe: eine zugeklappte Unterhaltung aus drei Mails an Zeile 0; mit Kopie ist die dritte dieselbe Mail wie die zweite
function aufbau({ kopie, antwort = true }) {
  const { CardEnhancer, context } = lade();
  const st = { open: false, toggles: 0, fragen: 0, orig: 0, platz: 0, auswahl: null, gewaehlt: [] };
  context.ChromeUtils.importESModule = () => ({
    MailUtils: { confirmDelete: () => (st.fragen++, antwort) },
  });
  const ids = kopie ? ["a", "b", "b"] : ["a", "b", "c"];
  const hdrs = ids.map(messageId => ({ messageId }));
  const view = {
    get rowCount() {
      return st.open ? 3 : 1;
    },
    numSelected: 3,
    selection: { count: 1 },
    isContainer: i => i == 0,
    isContainerOpen: () => st.open,
    getFlagsAt: () => 0,
    getThreadContainingIndex: () => ({ numChildren: 3, getChildHdrAt: n => hdrs[n] }),
    getMsgHdrAt: i => hdrs[i],
    toggleOpenState: () => {
      st.open = !st.open;
      st.toggles++;
    },
    findIndexOfMsgHdr: h => (hdrs.indexOf(h) < view.rowCount ? hdrs.indexOf(h) : 0xffffffff),
  };
  const tree = {
    selectedIndices: [0],
    currentIndex: 0,
    _selection: {},
    _updateCurrentIndexClasses: () => st.platz++,
    setSelectedIndices: l => (st.auswahl = l),
    toggleSelectionAtIndex: i => st.gewaehlt.push(i),
  };
  const table = {
    cmd_deleteMessage() {
      st.orig++;
      st.offenBeimBefehl = st.open;
    },
  };
  const win = { commandController: { _callbackCommands: table }, gDBView: view, threadTree: tree, gFolder: { isSpecialFolder: () => false } };
  const rueck = [];
  const ich = { isDuplicateIndex: (v, k) => st.open && kopie && k == 2, addWinRestorer: (w, fn) => rueck.push(fn) };
  const orig = table.cmd_deleteMessage;
  CardEnhancer.prototype.hookCollapsedCommands.call(ich, win);
  return { st, table, orig, rueck };
}

test("Zugeklappt: Unterhaltung ohne Kopie, halo fragt nicht und klappt nicht auf, Befehl genau einmal (Ä11)", () => {
  const { st, table } = aufbau({ kopie: false });
  table.cmd_deleteMessage();
  assert.equal(st.fragen, 0);
  assert.equal(st.toggles, 0);
  assert.equal(st.orig, 1);
});

test("Zugeklappt: Unterhaltung mit Kopie, eine Rückfrage, Befehl aufgeklappt ohne Kopie, danach wieder zu", () => {
  const { st, table } = aufbau({ kopie: true });
  table.cmd_deleteMessage();
  assert.equal(st.fragen, 1);
  assert.equal(st.orig, 1);
  assert.equal(st.offenBeimBefehl, true);
  assert.deepEqual([...st.auswahl], [0, 1]); // (Feld aus dem vm-Kontext)
  assert.equal(st.open, false);
  assert.equal(st.toggles, 2);
  assert.deepEqual(st.gewaehlt, [0]);
  assert.equal(st.platz, 1); // Tastatur-Platz zurückgestellt
});

test("Zugeklappt: Abbrechen in der Rückfrage lässt Liste und Auswahl unverändert", () => {
  const { st, table } = aufbau({ kopie: true, antwort: false });
  table.cmd_deleteMessage();
  assert.equal(st.fragen, 1);
  assert.equal(st.orig, 0);
  assert.equal(st.toggles, 0);
  assert.equal(st.auswahl, null);
});

test("Zugeklappt: Abschalten setzt Thunderbirds Befehl zurück", () => {
  const { table, orig, rueck } = aufbau({ kopie: true });
  assert.notEqual(table.cmd_deleteMessage, orig);
  rueck.forEach(fn => fn());
  assert.equal(table.cmd_deleteMessage, orig);
  assert.equal(table.__mcCollapsed, undefined);
});
