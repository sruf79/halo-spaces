// Mailliste und Konversation: Löschen, Verschieben und Markieren treffen genau die sichtbaren gewählten Mails, und keine Mail
// verschwindet ungewollt aus der Liste (hookCollapsedCommands in mailliste.js, isDuplicateIndex und cardAction in mailkarten.js).
// Anders als zugeklappt.test.mjs mit mehreren Unterhaltungen und der echten Erkennung der Kopien
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

// Liste aus Unterhaltungen: je Unterhaltung ihre Mails als „Ordner/Message-ID“; offen: Nummern der aufgeklappten
function liste(faeden, { offen = [], antwort = true } = {}) {
  const l = lade();
  const st = { fragen: 0, getroffen: [], argumente: [], wirft: false };
  l.context.ChromeUtils.importESModule = () => ({ MailUtils: { confirmDelete: () => (st.fragen++, antwort) } });
  const f = faeden.map((mails, n) => ({
    offen: offen.includes(n),
    mails: mails.map((name, k) => ({ name, messageId: name.split("/")[1], messageKey: n * 100 + k, folder: { URI: name.split("/")[0] } })),
  }));
  const zeilen = () => f.flatMap(t => (t.offen ? t.mails : t.mails.slice(0, 1)).map((hdr, k) => ({ t, hdr, k })));
  let gewaehlt = [];
  const mailsDer = z => (z.k == 0 && !z.t.offen ? z.t.mails : [z.hdr]);
  const view = {
    sortType: 1, sortOrder: 1, viewFlags: 1,
    get rowCount() { return zeilen().length; },
    get numSelected() { return gewaehlt.flatMap(i => mailsDer(zeilen()[i])).length; },
    selection: { get count() { return gewaehlt.length; } },
    isContainer: i => zeilen()[i].k == 0 && zeilen()[i].t.mails.length > 1,
    isContainerOpen: i => zeilen()[i].t.offen,
    getLevel: i => (zeilen()[i].k ? 1 : 0),
    getFlagsAt: () => 0,
    getThreadContainingIndex: i => ({ numChildren: zeilen()[i].t.mails.length, getChildHdrAt: n => zeilen()[i].t.mails[n] }),
    getMsgHdrAt: i => zeilen()[i].hdr,
    getSelectedMsgHdrs: () => [...gewaehlt].sort((a, b) => a - b).flatMap(i => mailsDer(zeilen()[i])),
    // wie Thunderbird: die gewählten Zeilen darunter wandern mit, beim Zuklappen fallen die verschwundenen heraus
    toggleOpenState(i) {
      const t = zeilen()[i].t, n = t.mails.length - 1;
      t.offen = !t.offen;
      gewaehlt = t.offen ? gewaehlt.map(k => (k > i ? k + n : k))
        : gewaehlt.filter(k => k <= i || k > i + n).map(k => (k > i ? k - n : k));
    },
    findIndexOfMsgHdr: h => {
      const i = zeilen().findIndex(z => z.hdr == h);
      return i < 0 ? 0xffffffff : i;
    },
  };
  const tree = {
    _selection: { currentIndex: 0 },
    _updateCurrentIndexClasses() {},
    get currentIndex() { return this._selection.currentIndex; },
    set currentIndex(i) { this._selection.currentIndex = i; },
    get selectedIndices() { return [...gewaehlt].sort((a, b) => a - b); },
    setSelectedIndices: x => (gewaehlt = [...x]),
    toggleSelectionAtIndex: (i, an) => (gewaehlt = [...gewaehlt.filter(k => k != i), ...(an ? [i] : [])]),
  };
  const befehl = (...a) => {
    st.argumente.push(a);
    if (st.wirft) {
      throw new Error("Ordner beschäftigt");
    }
    st.getroffen.push(...tree.selectedIndices.flatMap(i => mailsDer(zeilen()[i])).map(h => h.name));
  };
  const table = Object.fromEntries(["cmd_deleteMessage", "cmd_shiftDeleteMessage", "cmd_archive", "cmd_moveMessage", "cmd_markAsRead",
    "cmd_markAsFlagged", "cmd_tag1"].map(c => [c, befehl]));
  const win = { commandController: { _callbackCommands: table }, gDBView: view, threadTree: tree, gFolder: { isSpecialFolder: () => false } };
  const ich = Object.assign(Object.create(l.CardEnhancer.prototype), { addWinRestorer() {} });
  ich.hookCollapsedCommands(win);
  return { st, table, view, tree, ich, context: { isDuplicateAt: l.isDuplicateAt }, waehle: (...x) => (gewaehlt = x), gewaehlt: () => tree.selectedIndices, offen: () => f.map(t => t.offen) };
}

// drei Unterhaltungen: mit Kopie aus „Archiv“, einzelne Mail, ohne Kopie; darunter eine nicht gewählte Mail
const FAEDEN = [["Ein/a", "Ein/b", "Archiv/b"], ["Ein/c"], ["Ein/d", "Ein/e"], ["Ein/f"]];

test("Befehl auf mehrere gewählte Zeilen: alle Mails der zugeklappten Unterhaltungen, keine ausgeblendete Kopie, keine fremde Zeile", () => {
  for (const befehl of ["cmd_deleteMessage", "cmd_shiftDeleteMessage", "cmd_archive", "cmd_moveMessage", "cmd_markAsRead", "cmd_markAsFlagged", "cmd_tag1"]) {
    const l = liste(FAEDEN);
    l.waehle(0, 1, 2);
    l.table[befehl]("ziel");
    assert.deepEqual(l.st.getroffen, ["Ein/a", "Ein/b", "Ein/c", "Ein/d", "Ein/e"], befehl);
    assert.deepEqual(l.st.argumente, [["ziel"]], befehl);
    assert.deepEqual(l.offen(), [false, false, false, false], befehl);
    assert.deepEqual(l.gewaehlt(), [0, 1, 2], befehl);
  }
});

test("Befehl auf zwei zugeklappte Unterhaltungen mit Kopien: beide ohne ihre Kopien, die offene dazwischen bleibt unberührt", () => {
  const l = liste([["Ein/a", "Archiv/a", "Ein/b"], ["Ein/c", "Ein/d"], ["Ein/e", "Ein/g", "Archiv/g"]], { offen: [1] });
  l.waehle(0, 3);
  l.table.cmd_deleteMessage();
  assert.deepEqual(l.st.getroffen, ["Ein/a", "Ein/b", "Ein/e", "Ein/g"]);
  assert.deepEqual(l.offen(), [false, true, false]);
});

test("Scheitert der Befehl, ist die Unterhaltung wieder zu und der nächste Befehl trifft wieder keine Kopie", () => {
  const l = liste(FAEDEN);
  l.waehle(0);
  l.st.wirft = true;
  assert.throws(() => l.table.cmd_moveMessage("ziel"), /beschäftigt/);
  assert.deepEqual(l.offen(), [false, false, false, false]);
  assert.deepEqual(l.gewaehlt(), [0]);
  l.st.wirft = false;
  l.table.cmd_moveMessage("ziel");
  assert.deepEqual(l.st.getroffen, ["Ein/a", "Ein/b"]);
});

test("Mails ohne Message-ID gelten nie als Kopien: die Unterhaltung wird als Ganzes getroffen, ohne eigene Rückfrage", () => {
  const l = liste([["Ein/", "Ein/", "Ein/x"]]);
  l.waehle(0);
  l.table.cmd_deleteMessage();
  assert.deepEqual(l.st.getroffen, ["Ein/", "Ein/", "Ein/x"]);
  assert.equal(l.st.fragen, 0);
});

test("Ausgeblendet wird nur eine einzelne Kopie direkt hinter der Unterhaltung mit derselben ersten Mail", () => {
  const l = liste([["Ein/a", "Ein/b"], ["Archiv/a"], ["Ein/c"]]);
  assert.deepEqual([0, 1, 2].map(i => l.ich.isDuplicateIndex(l.view, i)), [false, true, false]);
});

// Älteste oben: die einzelne Kopie steht vor der Unterhaltung, an die Thunderbird die Antwort gehängt hat. Gälte deren
// erste Zeile als Kopie, wäre zugeklappt auch die Antwort nicht mehr zu sehen
test("Liste: zugeklappte Unterhaltung mit eigener Antwort bleibt sichtbar, auch wenn davor eine Kopie ihrer ersten Mail steht", () => {
  for (const offen of [[], [1]]) {
    const l = liste([["Archiv/a"], ["Ein/a", "Ein/antwort"], ["Ein/c"]], { offen });
    assert.equal(l.ich.isDuplicateIndex(l.view, 1), false);
    assert.equal(l.context.isDuplicateAt(l.view, 1, null), false, "ohne Merkliste");
  }
});

test("Liste: Unterhaltung, deren Mails alle schon in der davor stehen, bleibt ausgeblendet", () => {
  for (const davor of [["Archiv/a", "Archiv/b"], ["Archiv/a", "Archiv/b", "Archiv/c"]]) {
    const l = liste([davor, ["Ein/a", "Ein/b"]]);
    assert.equal(l.ich.isDuplicateIndex(l.view, 1), true);
    assert.equal(l.context.isDuplicateAt(l.view, 1, null), true, "ohne Merkliste");
  }
  const l = liste([["Archiv/a"], ["Ein/a", "Ein/a"]]);
  assert.equal(l.ich.isDuplicateIndex(l.view, 1), true);
});

// ---- Löschen-Knopf in der Kapsel einer Konversationskarte ----

function kapselLoeschen({ papierkorb, bestaetigt }) {
  const { context } = lade();
  const st = { geloescht: 0, weg: false };
  context.Ci.nsMsgFolderFlags = { Trash: 0x100, Newsgroup: 1, Drafts: 0x400 };
  context.ChromeUtils.importESModule = () => ({ MailUtils: { confirmDelete: () => bestaetigt } });
  const folder = { URI: "o", flags: papierkorb ? 0x100 : 0, getFlag: f => papierkorb && f == 0x100, isSpecialFolder: f => papierkorb && f == 0x100,
    getUriForMsg: () => "o#7", deleteMessages: () => st.geloescht++ };
  const box = { parentNode: { __mcConversation: { archiving: new Set(), refreshToolbar() {} } }, querySelectorAll: () => [], querySelector: () => null };
  const karte = { parentNode: box, classList: { contains: () => false }, remove: () => (st.weg = true) };
  vm.runInContext("EnhancerMailkarten.prototype", context).cardAction({ gMessage: { messageKey: 7, folder } }, karte, "cmd_deleteMessage");
  return st;
}

test("Kapsel einer Karte: Löschen legt die Mail aus einem gewöhnlichen Ordner einmal in den Papierkorb, die Karte geht", () => {
  assert.deepEqual(kapselLoeschen({ papierkorb: false, bestaetigt: true }), { geloescht: 1, weg: true });
});

// Im Papierkorb löscht deleteMessages endgültig. Thunderbird und die Entf-Taste auf der Karte (cardRun) fragen vorher
// (MailUtils.confirmDelete, mail.warn_on_delete_from_trash), der Knopf der Kapsel ebenso
test("Kapsel einer Karte: Löschen im Papierkorb fragt vorher; wer abbricht, behält Mail und Karte", () => {
  assert.deepEqual(kapselLoeschen({ papierkorb: true, bestaetigt: false }), { geloescht: 0, weg: false });
  assert.deepEqual(kapselLoeschen({ papierkorb: true, bestaetigt: true }), { geloescht: 1, weg: true });
});
