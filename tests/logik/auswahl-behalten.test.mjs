// Mailliste über mehrere Ordner: gewählte Mails bleiben beim Umsortieren und beim Hochrücken einer Unterhaltung gewählt
// (sortAuswahl, umzugAuswahl in mailliste.js). Die Liste hier stellt ihre Auswahl wie Thunderbird nur nach Nummern wieder her
// (nsMsgDBView::SaveAndClearSelection/RestoreSelection); ohne die zwei Funktionen ist danach eine fremde Mail gewählt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

class Auswahl {
  rows = [];
  currentIndex = -1;
  #still = false;
  get selectEventsSuppressed() {
    return this.#still;
  }
  set selectEventsSuppressed(v) {
    this.#still = v;
  }
  clearSelection() {
    this.rows = [];
  }
  toggleSelect(i) {
    this.rows = this.rows.includes(i) ? this.rows.filter(k => k != i) : [...this.rows, i].sort((a, b) => a - b);
    this.currentIndex = i;
  }
}

class Huelle {
  isSingleFolder = false;
  showUnthreaded = true;
  constructor(view, listener) {
    this.dbView = view;
    this.listener = listener;
  }
  sort() {
    this.dbView.umbauen(z => z.reverse());
    this.listener.onSortChanged();
  }
}

// zeilen: „<Ordner>#<Nummer>“; mit: welche Korrekturen eingehängt werden (fehlen sie im Code, läuft die Liste ohne)
function liste(zeilen) {
  const { context } = lade();
  const sel = new Auswahl();
  const mails = zeilen.map(z => ({ folder: { URI: z.split("#")[0] }, messageKey: Number(z.split("#")[1]) }));
  const view = {
    get rowCount() { return mails.length; },
    getFlagsAt: () => 0, isContainer: () => false, isContainerOpen: () => false,
    getKeyAt: i => mails[i].messageKey, getMsgHdrAt: i => mails[i], findIndexOfMsgHdr: h => mails.indexOf(h),
    // wie Thunderbird: Nummern merken, Auswahl leeren, Zeilen umstellen, je Nummer die erste Zeile wählen
    umbauen(run) {
      sel.selectEventsSuppressed = true;
      const keys = sel.rows.map(i => mails[i].messageKey);
      sel.clearSelection();
      run(mails);
      for (const key of keys) {
        const i = mails.findIndex(m => m.messageKey == key);
        if (i >= 0) {
          sel.toggleSelect(i);
        }
      }
      sel.selectEventsSuppressed = false;
    },
  };
  const tree = {
    _selection: sel, addEventListener() {}, removeEventListener() {}, onSelectionChanged() {},
    get selectedIndices() { return [...sel.rows]; },
    get currentIndex() { return sel.currentIndex; },
    set currentIndex(i) { sel.currentIndex = i; },
    setSelectedIndices(rows) { sel.clearSelection(); for (const i of rows) { sel.toggleSelect(i); } },
  };
  const listener = { onSortChanged() {}, onCreatedView() {} };
  const win = { threadTree: tree, gDBView: view, dbViewWrapperListener: listener };
  win.gViewWrapper = new Huelle(view, listener);
  const wache = context.sortAuswahl?.(win, { sichtbar: (v, i) => i, still: run => run() });
  const loesen = wache && context.umzugAuswahl?.(win, wache);
  return { win, tree, mails, loesen: () => { loesen?.(); wache?.loesen(); },
    waehle: (...z) => tree.setSelectedIndices(z.map(x => zeilen.indexOf(x))),
    gewaehlt: () => tree.selectedIndices.map(i => `${mails[i].folder.URI}#${mails[i].messageKey}`).sort() };
}
const ZEILEN = ["zwei#1", "zwei#2", "eins#2", "eins#3", "eins#1"];

test("Umsortieren: mehrere gewählte Mails bleiben gewählt, nicht die mit gleicher Nummer aus dem anderen Ordner", () => {
  const l = liste(ZEILEN);
  l.waehle("zwei#1", "zwei#2");
  l.win.gViewWrapper.sort();
  assert.deepEqual(l.gewaehlt(), ["zwei#1", "zwei#2"]);
});

test("Umsortieren: zwei gewählte Mails mit derselben Nummer bleiben beide gewählt", () => {
  const l = liste(ZEILEN);
  l.waehle("zwei#1", "eins#1");
  l.win.gViewWrapper.sort();
  assert.deepEqual(l.gewaehlt(), ["eins#1", "zwei#1"]);
});

test("Umsortieren: verschwindet eine gewählte Mail dabei, bleibt sie abgewählt und keine andere wird gewählt", () => {
  const l = liste(ZEILEN);
  l.waehle("zwei#1", "zwei#2");
  l.win.gViewWrapper.dbView.umbauen = (orig => run => orig(z => { run(z); z.splice(z.findIndex(m => m.folder.URI == "zwei" && m.messageKey == 1), 1); }))(l.win.gDBView.umbauen);
  l.win.gViewWrapper.sort();
  assert.deepEqual(l.gewaehlt(), ["zwei#2"]);
});

test("Neue Antwort: rückt eine Unterhaltung nach oben, bleibt die gewählte Mail gewählt (eine und mehrere)", () => {
  for (const wahl of [["eins#1"], ["eins#1", "eins#3"]]) {
    const l = liste(ZEILEN);
    l.waehle(...wahl);
    l.win.gDBView.umbauen(z => z.unshift(...z.splice(2, 1)));
    assert.deepEqual(l.gewaehlt(), wahl);
  }
});

test("Abschalten: danach arbeitet die Liste wieder wie ohne halo.spaces", () => {
  const l = liste(ZEILEN);
  l.loesen();
  assert.equal(Object.hasOwn(l.win.gViewWrapper, "sort"), false);
  assert.equal(Object.hasOwn(l.tree._selection, "selectEventsSuppressed"), false);
  l.waehle("zwei#1");
  l.win.gDBView.umbauen(z => z.reverse());
  assert.deepEqual(l.gewaehlt(), ["eins#1"]);
});
