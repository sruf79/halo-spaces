// Aktionen, die viele Mails auf einmal treffen: Mehrfachauswahl aus mehreren Ordnern mit dem Finger ablegen
// (hookTouchMailDrag), Gelesen-Abgleich der Gmail-Labels (syncGmailLabels), „Erase Junk Mail“ am Ordner
// (hookFolderContextExtras)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const NEWSGROUP = 1, ABBRUCH = 0x804b0002, FEHLER = 0x80550001;
// (Werte aus dem Lader-Kontext haben fremde Prototypen)
const j = x => JSON.parse(JSON.stringify(x));

function hoerer(extra = {}) {
  const liste = [];
  return Object.assign({
    addEventListener: (type, fn) => liste.push({ type, fn }),
    removeEventListener() {},
    // wie der Ereignisverteiler: ein Wurf in einem Lauscher trifft den Aufrufer nicht
    fire(e) {
      for (const x of liste.filter(x => x.type == e.type)) {
        try {
          x.fn(e);
        } catch (err) {
          e.wurf = err;
        }
      }
      return e;
    },
  }, extra);
}

const klassen = () => {
  const set = new Set();
  return { add: (...k) => k.forEach(x => set.add(x)), remove: (...k) => k.forEach(x => set.delete(x)), contains: k => set.has(k) };
};

// Sammelansicht: mails = [[Ordner, Schlüssel], …], alle gewählt; der Finger zieht die erste auf den Ordner „Ziel“
function ziehen({ mails, quellen = {}, kopiere = () => {} }) {
  const { hookTouchMailDrag, context } = lade();
  const ordner = {};
  for (const name of [...new Set(mails.map(m => m[0])), "Ziel"]) {
    ordner[name] ??= { URI: `mailbox://q/${name}`, name, prettyName: name, canDeleteMessages: true, canFileMessages: true, isServer: false, flags: 0,
      ...quellen[name] };
  }
  const hdrs = mails.map(([o, k]) => ({ folder: ordner[o], messageKey: k }));
  const zeilen = hdrs.map((_, index) => ({
    index, isConnected: true, classList: klassen(),
    closest(sel) {
      return /^tr/.test(sel) ? this : sel == "tbody" ? {} : null;
    },
  }));
  const zielZeile = {
    uri: ordner.Ziel.URI, isConnected: true, classList: klassen(),
    closest() {
      return this;
    },
  };
  const tree = { parentElement: hoerer(), contains: () => true, selectedIndices: hdrs.map((_, i) => i) };
  const folders = { contains: () => true, querySelector: () => (zielZeile.classList.contains("mc-touch-drop") ? zielZeile : null) };
  let zeit = 0;
  const a3 = hoerer({
    performance: { now: () => zeit },
    setTimeout: () => 0,
    clearTimeout() {},
    document: {
      getElementById: id => ({ threadTree: tree, folderTree: folders })[id] ?? null,
      elementFromPoint: x => (x < 100 ? zielZeile : zeilen[0]),
    },
    gDBView: { getMsgHdrAt: i => hdrs[i], getSelectedMsgHdrs: () => [...hdrs] },
    gViewWrapper: { isExpandedGroupedByHeaderAtIndex: () => false },
    top: { msgWindow: null },
    browsingContext: { topChromeWindow: { browsingContext: {} } },
  });
  const kopien = [], meldungen = [];
  context.log = () => {};
  context.Ci.nsMsgFolderFlags = { Newsgroup: NEWSGROUP };
  context.Cr = { NS_BINDING_ABORTED: ABBRUCH };
  context.Components = { isSuccessCode: s => s < 0x80000000 };
  context.Services.prompt.asyncAlert = async (bc, art, titel, text) => void meldungen.push(text);
  context.MailServices = {
    folderLookup: { getFolderForURL: uri => Object.values(ordner).find(o => o.URI == uri) ?? null },
    copy: {
      copyMessages(src, liste, dest, isMove, listener) {
        kopiere(src);
        kopien.push({ von: src.name, mails: Array.from(liste, h => h.messageKey), nach: dest.name, isMove, listener });
      },
    },
  };
  hookTouchMailDrag(a3, []);
  const ev = (type, x, y) => ({
    type, pointerType: "touch", isPrimary: true, pointerId: 7, cancelable: true, clientX: x, clientY: y, target: zeilen[0],
    preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {},
  });
  a3.fire(ev("pointerdown", 200, 10));
  zeit = 500;
  tree.parentElement.fire(ev("contextmenu", 200, 10));
  a3.fire(ev("pointermove", 150, 10));
  a3.fire(ev("pointermove", 50, 10));
  a3.fire(ev("pointerup", 50, 10));
  const kurz = () => j(kopien.map(({ von, mails: m, nach, isMove }) => ({ von, mails: m, nach, isMove })));
  return { kopien, kurz, meldungen };
}

test("Viele Mails ablegen: Auswahl aus mehreren Ordnern – jede Mail genau einmal, je Ordner ein Auftrag", () => {
  const { kurz } = ziehen({ mails: [["A", 1], ["B", 1], ["A", 2], ["B", 7]] });
  assert.deepEqual(kurz(), [
    { von: "A", mails: [1, 2], nach: "Ziel", isMove: true },
    { von: "B", mails: [1, 7], nach: "Ziel", isMove: true },
  ]);
});

test("Viele Mails ablegen: wo nichts gelöscht werden darf und aus Newsgroups wird kopiert, die übrigen werden verschoben", () => {
  const { kurz } = ziehen({
    mails: [["A", 1], ["NurLesen", 2], ["Gruppe", 3]],
    quellen: { NurLesen: { canDeleteMessages: false }, Gruppe: { flags: NEWSGROUP } },
  });
  assert.deepEqual(kurz().map(k => [k.von, k.isMove]), [["A", true], ["NurLesen", false], ["Gruppe", false]]);
});

test("Viele Mails ablegen: liegt eine der gewählten Mails schon im Zielordner, bleibt alles, wo es ist", () => {
  assert.deepEqual(ziehen({ mails: [["A", 1], ["Ziel", 2]] }).kurz(), []);
});

test("Viele Mails ablegen: scheitert ein Ordner, nennt eine Meldung den Zielordner; Gelingen und eigener Abbruch melden nichts", () => {
  const { kopien, meldungen } = ziehen({ mails: [["A", 1], ["A", 2], ["B", 3], ["C", 4]] });
  kopien[1].listener.onStopCopy(0);
  kopien[2].listener.onStopCopy(ABBRUCH);
  assert.deepEqual(meldungen, []);
  kopien[0].listener.onStopCopy(FEHLER);
  assert.deepEqual(meldungen, ["The messages could not be moved to “Ziel”."]);
});

// Der Kopierdienst kann schon beim Auftrag werfen (Ordner gesperrt): Gegenprobe zuerst, damit die bekannten Fehler
// unten nicht aus einem anderen Grund scheitern
const gesperrt = name => src => {
  if (src.name == name) {
    throw new Error("NS_MSG_FOLDER_BUSY");
  }
};

test("Viele Mails ablegen: wirft der Auftrag des letzten Ordners, sind die davor verschoben", () => {
  assert.deepEqual(ziehen({ mails: [["A", 1], ["B", 2]], kopiere: gesperrt("B") }).kurz().map(k => k.von), ["A"]);
});

bekannterFehler("Viele Mails ablegen: wirft der Auftrag des ersten Ordners, werden die Mails der übrigen trotzdem verschoben", () => {
  assert.deepEqual(ziehen({ mails: [["A", 1], ["B", 2]], kopiere: gesperrt("A") }).kurz().map(k => k.von), ["B"]);
});

bekannterFehler("Viele Mails ablegen: wirft der Auftrag, bekommt der Nutzer die Meldung „could not be moved“", () => {
  assert.equal(ziehen({ mails: [["A", 1]], kopiere: gesperrt("A") }).meldungen.length, 1);
});

// Gmail-Konto mit den Ordnern aus ordner; melde() ist Thunderbirds Meldung „Status geändert“ im Posteingang
function gmail(ordner, { gmailKonto = true } = {}) {
  const { context } = lade();
  const READ = 1, VIRTUELL = 32;
  context.log = () => {};
  context.Ci.nsMsgMessageFlags.Read = READ;
  context.Ci.nsMsgFolderFlags.Virtual = VIRTUELL;
  const lauf = [], markiert = [], restorers = [];
  let listener = null;
  context.Services.tm.idleDispatchToMainThread = f => lauf.push(f);
  const ms = vm.runInContext("MailServices", context);
  ms.mailSession.AddFolderListener = l => (listener = l);
  ms.mailSession.RemoveFolderListener = l => l == listener && (listener = null);
  const server = { type: "imap", key: "s1", QueryInterface: () => ({ isGMailServer: gmailKonto }) };
  const baue = ({ name, mails = {}, virtuell = false, kaputt = false }) => {
    const o = {
      name, server,
      getFlag: f => virtuell && f == VIRTUELL,
      getNumUnread: () => Object.values(mails).filter(gelesen => !gelesen).length,
      getTotalMessages: () => Object.keys(mails).length,
      get msgDatabase() {
        if (kaputt) {
          throw new Error("NS_MSG_ERROR_FOLDER_SUMMARY_OUT_OF_DATE");
        }
        return { getMsgHdrForMessageID: id => (id in mails ? { messageId: id, folder: o, isRead: mails[id] } : null) };
      },
      markMessagesRead(hdrs, read) {
        for (const h of hdrs) {
          markiert.push([name, h.messageId, read]);
          mails[h.messageId] = read;
          // Thunderbird meldet auch die eigene Änderung
          listener?.onFolderPropertyFlagChanged(h, "Status", read ? 0 : READ, read ? READ : 0);
        }
      },
    };
    return o;
  };
  const alle = ordner.map(baue);
  server.rootFolder = { descendants: alle };
  vm.runInContext("CardEnhancer", context).prototype.syncGmailLabels.call({ restorers });
  const melde = (id, read, von = alle[0]) => listener?.onFolderPropertyFlagChanged({ messageId: id, folder: von }, "Status", read ? 0 : READ, read ? READ : 0);
  const laufen = () => {
    for (let n = 0; lauf.length && n < 100; n++) {
      lauf.shift()();
    }
  };
  // (die Zeitgeber des Abrufs laufen sonst nach dem Test weiter)
  const ende = () => restorers.forEach(f => f());
  return { melde, laufen, lauf, markiert, ende };
}

test("Gmail, ganzer Ordner gelesen: alle Kopien folgen, auch über mehrere Runden, und die eigenen Änderungen lösen nichts Neues aus", () => {
  const ids = Array.from({ length: 45 }, (_, i) => `m${i}`);
  const g = gmail([{ name: "INBOX" }, { name: "Wichtig", mails: Object.fromEntries(ids.map(id => [id, false])) }]);
  ids.forEach(id => g.melde(id, true));
  g.laufen();
  assert.deepEqual(g.markiert, ids.map(id => ["Wichtig", id, true]));
  assert.equal(g.lauf.length, 0);
  g.ende();
});

test("Gmail, viele Mails auf ungelesen: Kopien folgen, Suchordner und der auslösende Ordner bleiben unberührt", () => {
  const g = gmail([{ name: "INBOX", mails: { a: true, b: true } }, { name: "Wichtig", mails: { a: true, b: true, fremd: true } },
    { name: "Suche", mails: { a: true }, virtuell: true }]);
  g.melde("a", false);
  g.melde("b", false);
  g.laufen();
  assert.deepEqual(g.markiert, [["Wichtig", "a", false], ["Wichtig", "b", false]]);
  g.ende();
});

test("Gmail: ein anderes IMAP-Konto und Mails ohne Message-ID lösen keinen Abgleich aus", () => {
  const anderes = gmail([{ name: "INBOX" }, { name: "Kopie", mails: { a: false } }], { gmailKonto: false });
  anderes.melde("a", true);
  assert.equal(anderes.lauf.length, 0);
  anderes.ende();
  const g = gmail([{ name: "INBOX" }, { name: "Kopie", mails: { "": false } }]);
  g.melde("", true);
  assert.equal(g.lauf.length, 0);
  g.ende();
});

test("Gmail: nach dem Abschalten wird nichts mehr markiert, auch nicht das schon Vorgemerkte", () => {
  const g = gmail([{ name: "INBOX" }, { name: "Wichtig", mails: { a: false, b: false } }]);
  g.melde("a", true);
  g.ende();
  g.melde("b", true);
  g.laufen();
  assert.deepEqual(g.markiert, []);
});

test("Gmail: ein Ordner ohne lesbare Übersicht hält die Ordner davor und die nächsten Mails nicht auf", () => {
  const g = gmail([{ name: "INBOX" }, { name: "Wichtig", mails: { a: false, b: false } }, { name: "Kaputt", mails: { a: false }, kaputt: true }]);
  g.melde("a", true);
  g.melde("b", true);
  g.laufen();
  assert.deepEqual(g.markiert, [["Wichtig", "a", true], ["Wichtig", "b", true]]);
  g.ende();
});

bekannterFehler("Gmail: ein Ordner ohne lesbare Übersicht hält auch die Ordner danach nicht auf", () => {
  const g = gmail([{ name: "INBOX" }, { name: "Kaputt", mails: { a: false }, kaputt: true }, { name: "Wichtig", mails: { a: false } }]);
  try {
    g.melde("a", true);
    g.laufen();
    assert.deepEqual(g.markiert, [["Wichtig", "a", true]]);
  } finally {
    g.ende();
  }
});

// „Erase Junk Mail“ am Ordner: befehle hält fest, welcher Ordner beim Befehl gezeigt war
function ordnerMenue() {
  const { context } = lade();
  context.log = () => {};
  const befehle = [], zeit = [], neu = [];
  const popup = { addEventListener() {}, removeEventListener() {} };
  const byId = { folderPaneContext: popup, "folderPaneContext-markMailFolderAllRead": { after: (...x) => neu.push(...x) } };
  const a3 = {
    document: {
      getElementById: id => byId[id] ?? null,
      createXULElement: () => ({
        setAttribute() {},
        addEventListener(type, fn) {
          this.klick = fn;
        },
      }),
    },
    browsingContext: { topChromeWindow: { document: { getElementById: () => null } } },
    folderPaneContextMenu: { activeFolder: null },
    gFolder: { name: "INBOX" },
    commandController: { doCommand: c => befehle.push([c, a3.gFolder.name]) },
    setTimeout: f => zeit.push(f),
    displayFolder: f => (a3.gFolder = f),
  };
  vm.runInContext("hookFolderContextExtras", context)(a3, []);
  const loeschen = ordner => {
    a3.folderPaneContextMenu.activeFolder = ordner;
    neu.find(x => x.id == "mcFolderEraseJunk").klick();
  };
  const laufen = () => {
    while (zeit.length) {
      zeit.shift()();
    }
  };
  return { a3, befehle, loeschen, laufen };
}

test("Spam löschen am Ordner: genau ein Befehl, erst wenn der Spam-Ordner gezeigt ist, nie im Ordner davor", () => {
  const { befehle, loeschen, laufen } = ordnerMenue();
  loeschen({ name: "Spam" });
  assert.deepEqual(befehle, []);
  laufen();
  assert.deepEqual(befehle, [["cmd_deleteJunk", "Spam"]]);
});

test("Spam löschen am Ordner: zeigt Thunderbird den Ordner nicht, wird im gezeigten Ordner nichts gelöscht", () => {
  const { a3, befehle, loeschen, laufen } = ordnerMenue();
  a3.displayFolder = () => {};
  loeschen({ name: "Spam" });
  laufen();
  assert.deepEqual(befehle, []);
});

test("Spam löschen an zwei Konten kurz hintereinander: gelöscht wird nur am zuletzt gezeigten, keiner zweimal", () => {
  const { befehle, loeschen, laufen } = ordnerMenue();
  loeschen({ name: "Spam A" });
  loeschen({ name: "Spam B" });
  laufen();
  assert.deepEqual(befehle, [["cmd_deleteJunk", "Spam B"]]);
});
