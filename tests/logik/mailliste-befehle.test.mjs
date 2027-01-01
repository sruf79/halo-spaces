// Mail: Befehle und Zustände der Mailliste am Fenster (extension/api/mailliste.js): Abschalten des
// Filters „Ungelesen“, Sortieren in „Send Later“ und der Blick in den Postausgang nach dem Senden
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function start(opt) {
  const geladen = lade(opt);
  const zurueck = [];
  const ich = Object.assign(Object.create(geladen.CardEnhancer.prototype), {
    restorers: zurueck, addWinRestorer: (w, fn) => zurueck.push(fn), updateListHeader() {}, isScheduledFolder: f => !!f?.geplant,
    isSearchFolder: f => !!f?.suche,
  });
  return { ...geladen, ich, zurueck, abschalten: () => zurueck.forEach(fn => fn()) };
}

// Schnellfilter-Attrappe samt Befehlstabelle wie Thunderbirds commandController
function filterFenster() {
  const gezeigt = [];
  const werte = {};
  const filterer = {
    visible: true, filterValues: werte, clear: () => Object.keys(werte).forEach(k => delete werte[k]), setFilterValue: (k, v) => (werte[k] = v),
  };
  const qfb = { _filterer: filterer, filterer, updateSearch: () => gezeigt.push("suche"), _showFilterBar: (an, init) => gezeigt.push([an, !!init]) };
  const cc = {
    _callbackCommands: { cmd_toggleQuickFilterBar: () => "tb" }, _isCallbackEnabled: { cmd_toggleQuickFilterBar: () => false },
    registerCallback(name, fn, an = () => true) {
      this._callbackCommands[name] = fn;
      this._isCallbackEnabled[name] = an;
    },
  };
  const hoerer = {};
  const win = { quickFilterBar: qfb, commandController: cc, addEventListener: (t, fn) => (hoerer[t] = fn), removeEventListener: t => delete hoerer[t] };
  return { win, qfb, cc, werte, gezeigt, hoerer };
}

test("Filter: später angemeldete Befehle Thunderbirds verdrängen unsere nicht, fremde gehen durch; Abschalten stellt alles her", () => {
  const { ich, abschalten } = start();
  const { win, qfb, cc, werte, hoerer } = filterFenster();
  const show = qfb._showFilterBar, toggle = cc._callbackCommands.cmd_toggleQuickFilterBar, register = cc.registerCallback;
  ich.hookUnreadFilter(win);
  const tbReset = () => "tb reset", an = () => false, fremd = () => "fremd";
  cc.registerCallback("cmd_resetQuickFilterBar", tbReset, an);
  cc.registerCallback("cmd_fremd", fremd, an);
  assert.notEqual(cc._callbackCommands.cmd_resetQuickFilterBar, tbReset);
  assert.equal(cc._callbackCommands.cmd_fremd, fremd);
  cc._callbackCommands.cmd_toggleQuickFilterBar();
  abschalten();
  assert.deepEqual(werte, {}); // Filter bleibt nicht unsichtbar an
  assert.equal(cc._callbackCommands.cmd_resetQuickFilterBar, tbReset);
  assert.equal(cc._isCallbackEnabled.cmd_resetQuickFilterBar, an);
  assert.equal(cc._callbackCommands.cmd_toggleQuickFilterBar, toggle);
  assert.equal("cmd_showQuickFilterBar" in cc._callbackCommands, false); // gab es vorher nicht
  assert.equal(cc.registerCallback, register);
  assert.equal(qfb._showFilterBar, show);
  assert.deepEqual(Object.keys(hoerer), []);
});

function sortTypen(context) {
  context.Ci.nsMsgViewSortType = { byNone: 0, byDate: 18, byId: 21, byCustom: 99 };
  context.Ci.nsMsgViewSortOrder = { ascending: 1, descending: 2 };
}

// Ansicht „Send Later“
function geplant(zeigt = true) {
  const s = start();
  sortTypen(s.context);
  Object.assign(s.ich, { scheduledTerm() {}, attachmentTerm() {} });
  const log = [];
  s.context.Ci.nsIMsgCompType.Draft = "Entwurf";
  Object.assign(s.context.Ci.nsIMsgCompFormat, { Default: "normal", OppositeOfDefault: "andere" });
  const view = { addColumnHandler: n => log.push(`spalte ${n}`), sort: (t, o) => log.push(`sort ${t} ${o}`), numSelected: 1, getSelectedMsgHdrs: () => [] };
  class Huelle {
    dbView = view;
    listener = { onSortChanged: () => log.push("gemeldet") };
    refresh() {
      log.push("neu laden");
    }
    sort(c, o) {
      log.push(`thunderbird ${c} ${o}`);
    }
  }
  const info = {};
  const win = {
    dbViewWrapperListener: { onCreatedView: () => "ergebnis" }, gViewWrapper: new Huelle(), gDBView: view,
    gFolder: { geplant: zeigt, msgDatabase: { dBFolderInfo: info } },
    commandController: { isCommandEnabled: () => "tb", doCommand: b => log.push(`tb ${b}`) },
    top: { ComposeMessage: (art, format, ordner, uris) => log.push(`${art} ${format} ${ordner.name} ${uris.join()}`) },
  };
  const vorher = { created: win.dbViewWrapperListener.onCreatedView, enabled: win.commandController.isCommandEnabled, run: win.commandController.doCommand };
  s.ich.hookScheduledView(win);
  return { ...s, win, view, info, log, vorher };
}

test("„Send Later“: „Datum“ im Sortiermenü meint die Sendezeit, andere Spalten sortiert Thunderbird", () => {
  const g = geplant();
  g.win.dbViewWrapperListener.onCreatedView();
  g.log.length = 0;
  g.win.gViewWrapper.sort("dateCol", 2);
  assert.deepEqual(g.log.splice(0), ["sort 99 2", "gemeldet"]);
  g.win.gViewWrapper.sort("subjectCol", 1);
  assert.deepEqual(g.log.splice(0), ["thunderbird subjectCol 1"]);
  g.win.gViewWrapper.dbView = {}; // inzwischen ein anderer Ordner
  g.win.gViewWrapper.sort("dateCol", 1);
  assert.deepEqual(g.log, ["thunderbird dateCol 1"]);
});

// Postausgang: stand.mails = Schlüssel; Zeitgeber von Hand
function postausgang({ konto = true } = {}) {
  const s = start();
  const stand = { mails: [], lesbar: true, neu: 0 }, zeit = [];
  s.context.setTimeout = (fn, ms) => zeit.push({ fn, ms });
  s.context.clearTimeout = id => id && zeit[id - 1] && (zeit[id - 1].weg = true);
  const box = { msgDatabase: { enumerateMessages: () => {
    if (!stand.lesbar) {
      throw new Error("noch nicht lesbar");
    }
    return stand.mails.map(messageKey => ({ messageKey }));
  } } };
  s.context.MailServices = { accounts: { get localFoldersServer() {
    if (!konto) {
      throw new Error("NS_ERROR_UNEXPECTED");
    }
    return { rootFolder: { getFolderWithFlags: () => box } };
  } } };
  s.ich.scheduledWatchers = new Set([() => stand.neu++]);
  return { ...s, stand, offen: () => zeit.filter(z => !z.weg), setzeKonto: k => (konto = k) };
}

test("Postausgang: normale Mail löst nur einen Blick nach 10 s aus, die Ordnerliste zeichnet nicht neu", () => {
  const p = postausgang();
  p.ich.outboxCheck();
  p.stand.mails = [1];
  p.ich.outboxCheck();
  p.ich.outboxCheck(); // mehrere Meldungen: trotzdem nur ein Zeitgeber
  assert.equal(p.offen().length, 1);
  assert.ok(p.offen()[0].ms > 9000 && p.offen()[0].ms <= 10000);
  assert.equal(p.stand.neu, 0);
});
