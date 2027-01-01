// Ordner und Ablegen: nie der falsche Ordner, nie mehr Mails als gewählt. Ordnermenü bei mehreren gewählten Ordnern
// (hookFolderContextExtras), Unterordner ziehen (folderReorder), Ziele beim Ablegen mit dem Finger (hookTouchMailDrag),
// „Remind Me“ auf eine zugeklappte Unterhaltung (Remind) und Verschieben einer Karte, das erst nachträglich scheitert.
// Umbenennen, Leeren und Löschen von Ordnern selbst macht Thunderbird, halo.spaces greift dort nicht ein
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const klassen = () => {
  const s = new Set();
  return { add: (...k) => k.forEach(x => s.add(x)), remove: (...k) => k.forEach(x => s.delete(x)), contains: x => s.has(x) };
};
// Ereignisziel: Hörer je Art, melde() ruft sie auf
function ziel(extra = {}) {
  const hoerer = [];
  return Object.assign({
    addEventListener: (type, fn) => hoerer.push([type, fn]),
    removeEventListener() {},
    melde(type, ev = {}) {
      hoerer.filter(h => h[0] == type).forEach(h => h[1]({ type, target: this, ...ev }));
    },
  }, extra);
}

// ---------- Ordnermenü ----------
const SPAM = 2;

// gewaehlt: gewählte Ordner; rechts: Ordner unter dem Rechtsklick. Wie Thunderbirds about3Pane.js: gehört er nicht zur
// Auswahl, gilt er allein (_overrideFolder); bei mehreren gewählten ist gFolder null und activeFolder die gewählte Zeile
function ordnerMenue(gewaehlt, rechts) {
  const { context } = lade();
  context.Ci.nsMsgFolderFlags = { Junk: SPAM, Virtual: 1 };
  const neu = [], befehle = [], zeit = [];
  const popup = ziel();
  const byId = { folderPaneContext: popup, "folderPaneContext-markMailFolderAllRead": { after: (...x) => neu.push(...x) } };
  const allein = gewaehlt.includes(rechts) ? null : rechts;
  const a3 = {
    document: { getElementById: id => byId[id] ?? null, createXULElement: () => ziel({ setAttribute() {} }) },
    browsingContext: { topChromeWindow: { document: { getElementById: () => null } } },
    folderTree: {
      selection: new Map(gewaehlt.map((f, i) => [i, { uri: f.URI }])),
      selectedRow: { uri: gewaehlt.at(-1).URI },
    },
    gFolder: gewaehlt.length > 1 ? null : gewaehlt[0],
    folderPaneContextMenu: {
      _overrideFolder: allein,
      get activeFolder() {
        return this._overrideFolder || a3.gFolder || gewaehlt.at(-1);
      },
    },
    commandController: { doCommand: c => befehle.push([c, a3.gFolder?.name]) },
    setTimeout: fn => zeit.push(fn),
    displayFolder: f => (a3.gFolder = f),
  };
  context.hookFolderContextExtras(a3, []);
  popup.melde("popupshowing");
  return {
    befehle,
    sichtbar: () => neu.filter(x => !x.hidden).map(x => x.id),
    waehle(id) {
      neu.find(x => x.id == id).melde("command");
      zeit.splice(0).forEach(fn => fn());
    },
  };
}
const ordner = (name, flags = 0) => ({
  name, URI: `imap://x/${name}`, isServer: false, getFlag: f => !!(flags & f), server: { type: "imap", canHaveFilters: true },
});

test("Ordnermenü: Rechtsklick auf einen nicht gewählten Spam-Ordner gilt nur ihm, auch wenn mehrere andere gewählt sind", () => {
  const spam = ordner("Spam", SPAM);
  const m = ordnerMenue([ordner("A"), ordner("B")], spam);
  assert.ok(m.sichtbar().includes("mcFolderEraseJunk"));
  m.waehle("mcFolderEraseJunk");
  assert.deepEqual(m.befehle, [["cmd_deleteJunk", "Spam"]]);
});

test("Ordnermenü: bei mehreren gewählten Ordnern fehlen „Erase Junk Mail“, „Apply Rules“ u. a. wie Thunderbirds eigene Befehle für einen Ordner", () => {
  const a = ordner("Spam A", SPAM), b = ordner("Spam B", SPAM);
  assert.deepEqual(ordnerMenue([a, b], a).sichtbar(), []);
});

// ---------- Ordner ziehen ----------
test("Ordner ziehen: ein Unterordner am Rand eines Ordners der obersten Ebene wird weder verschoben noch umsortiert", () => {
  const { context, prefs } = lade();
  context.Ci.nsIMsgFolder.NO_SORT_VALUE = 0xffffffff;
  const server = { key: "k1" }, wurzel = { isServer: true, server }, alle = new Map();
  const neu = (name, parent) => {
    const f = { URI: `k1/${name}`, server, parent, isServer: false, userSortOrder: 0xffffffff, isAncestorOf: () => false, QueryInterface: () => f };
    alle.set(f.URI, f);
    return f;
  };
  const oben = ["A", "B"].map(n => neu(n, wurzel)), kind = neu("A/Kind", oben[0]);
  const zeilen = oben.map((f, i) => {
    const li = {
      localName: "li", uri: f.URI, modeName: "all", style: { order: String(i + 1) }, classList: klassen(), marken: [],
      hasAttribute: () => false, setAttribute: (n, v) => li.marken.push(`${n}=${v}`), removeAttribute() {}, querySelector: () => null,
      closest: s => (s == "li" ? li : { querySelector: () => ({ children: zeilen }) }),
    };
    return li;
  });
  context.MailServices = { folderLookup: { getFolderForURL: u => alle.get(u) ?? null } };
  const fang = {}, spaeter = [], gesetzt = [];
  const tree = { addEventListener: (t, fn, c) => c && (fang[t] = fn), removeEventListener() {}, rows: zeilen, selection: new Map() };
  const win = {
    addEventListener() {}, clearTimeout() {}, setTimeout: fn => spaeter.push(fn),
    folderPane: {
      _calculateElementPosition: li => ({ targetCenter: zeilen.indexOf(li) * 40 + 20, quarterOfHeight: 10 }), _autoExpandedRows: [],
      _timedExpand() {}, _clearCollapseTimer() {}, _clearDropTarget() {}, _clearDragTarget() {}, setOrderToRowInAllModes: (...x) => gesetzt.push(x),
    },
  };
  context.folderReorder(win, tree, () => gesetzt.push("neu"));
  for (const y of [42, 78]) {
    for (const typ of ["dragover", "drop"]) {
      let geschluckt = 0;
      const dt = { mozItemCount: 1, dropEffect: "move", mozTypesAt: () => ["text/x-moz-folder"], mozGetDataAt: () => kind };
      fang[typ]({ target: zeilen[1], clientY: y, dataTransfer: dt, preventDefault: () => geschluckt++, stopPropagation: () => geschluckt++ });
      // (ginge das Ereignis an Thunderbird weiter, verschöbe es den Ordner auf dem Server)
      assert.equal(geschluckt, 2, `${typ} ${y}`);
      assert.equal(dt.dropEffect, typ == "dragover" ? "none" : "move");
    }
  }
  spaeter.forEach(fn => fn());
  assert.deepEqual([gesetzt.length, zeilen[1].marken.length, prefs.has("extensions.mailcards.foldersOrdered")], [0, 0, false]);
});

// ---------- Mit dem Finger ablegen ----------
// zwei gewählte Mails aus „Ein“, gehalten und über die Zeile eines Ordners gezogen; zwischen wirkt vor dem Loslassen
function ablegen(zielOrdner, zwischen = () => {}) {
  const { context } = lade();
  const ein = { URI: "imap://x/Ein", canDeleteMessages: true, flags: 0 };
  const mail = messageKey => ({ folder: ein, messageKey });
  const st = { auswahl: [mail(1), mail(2)], ziel: zielOrdner, mail };
  const zeile = { index: 0, isConnected: true, classList: klassen(), closest: s => (/^tr/.test(s) ? zeile : s == "tbody" ? {} : null) };
  const ordnerZeile = { uri: "imap://x/Ziel", isConnected: true, classList: klassen(), closest: () => ordnerZeile };
  const geste = {}, kopien = [];
  const tree = { contains: () => true, parentElement: {}, selectedIndices: [0, 1] };
  const folders = { contains: () => true, querySelector: () => (ordnerZeile.classList.contains("mc-touch-drop") ? ordnerZeile : null) };
  // nur die Entscheidungen von hookTouchMailDrag, ohne die Erkennung der Geste (die prüft finger-mail.test.mjs)
  context.hookTouchHoldDrag = (_a3, g) => (Object.assign(geste, g), () => {});
  context.MailServices = {
    folderLookup: { getFolderForURL: () => st.ziel },
    copy: { copyMessages: (von, hdrs, nach) => kopien.push([von.URI, Array.from(hdrs, h => h.messageKey), nach.URI]) },
  };
  context.hookTouchMailDrag({
    document: { getElementById: id => ({ threadTree: tree, folderTree: folders })[id] ?? null, elementFromPoint: () => ordnerZeile },
    gDBView: { getMsgHdrAt: i => st.auswahl[i], getSelectedMsgHdrs: () => [...st.auswahl] },
    setTimeout() {}, clearTimeout() {}, top: {},
  }, []);
  const ctx = geste.pick({ target: zeile });
  geste.lift(ctx);
  geste.move(ctx, { clientX: 1, clientY: 1 });
  const markiert = ordnerZeile.classList.contains("drop-target");
  zwischen(st);
  geste.drop(ctx);
  return { markiert, kopien };
}
const annehmend = () => ({ URI: "imap://x/Ziel", canFileMessages: true, isServer: false });

test("Finger: abgelegt werden genau die gewählten Mails; Konto, unbekannter Ordner und einer, der keine Mails nimmt, sind kein Ziel", () => {
  assert.deepEqual(ablegen(annehmend()), { markiert: true, kopien: [["imap://x/Ein", [1, 2], "imap://x/Ziel"]] });
  for (const f of [{ ...annehmend(), isServer: true }, { ...annehmend(), canFileMessages: false }, null]) {
    assert.deepEqual(ablegen(f), { markiert: false, kopien: [] });
  }
});

test("Finger: nimmt der Ordner beim Loslassen keine Mails mehr, ist er ersetzt oder sind gleich viele, aber andere Mails gewählt, bleibt alles liegen", () => {
  const faelle = {
    "nimmt keine Mails mehr": st => (st.ziel.canFileMessages = false),
    "gleichnamig neu angelegt": st => (st.ziel = annehmend()),
    "andere Mail gewählt": st => (st.auswahl = [st.mail(1), st.mail(3)]),
    "eine Mail weniger": st => st.auswahl.pop(),
    "eine Mail mehr": st => st.auswahl.push(st.mail(3)),
  };
  for (const [name, tun] of Object.entries(faelle)) {
    assert.deepEqual(ablegen(annehmend(), tun), { markiert: true, kopien: [] }, name);
  }
});

// ---------- „Remind Me“ auf eine zugeklappte Unterhaltung ----------
// Mails als „Ordner/Message-ID“; gewählt ist die eine zugeklappte Zeile (Thunderbird zählt alle ihre Mails als gewählt)
async function erinnern(namen) {
  const { Remind, CardEnhancer, context } = lade();
  const kopiert = [], erinnern = { URI: "x/Remind Me" };
  const server = { rootFolder: { containsChildNamed: () => true, getChildNamed: () => erinnern } };
  const ordnerVon = new Map();
  const mails = namen.map((name, i) => {
    const [o, messageId] = name.split("/");
    if (!ordnerVon.has(o)) {
      ordnerVon.set(o, { URI: `x/${o}`, name: o, server, isSpecialFolder: () => false });
    }
    return { name, messageId, messageKey: i + 1, folder: ordnerVon.get(o), mime2DecodedSubject: messageId };
  });
  context.Components = { isSuccessCode: s => s === 0 };
  context.MailServices = { copy: { copyMessages(_von, hdrs, _nach, _weg, listener) {
    kopiert.push(...Array.from(hdrs, h => h.name));
    listener.onStopCopy(0);
  } } };
  context.enhancer = Object.assign(Object.create(CardEnhancer.prototype), { addWinRestorer() {} });
  let offen = false, gewaehlt = [0];
  const auswahl = () => gewaehlt.flatMap(i => (i == 0 && !offen ? mails : [mails[i]]));
  const view = {
    sortType: 1, sortOrder: 1, viewFlags: 1,
    get rowCount() { return offen ? mails.length : 1; },
    get numSelected() { return auswahl().length; },
    selection: { get count() { return gewaehlt.length; } },
    isContainer: i => i == 0, isContainerOpen: () => offen, getLevel: i => (i ? 1 : 0), getFlagsAt: () => 0,
    getThreadContainingIndex: () => ({ numChildren: mails.length, getChildHdrAt: n => mails[n] }),
    getMsgHdrAt: i => mails[i], getSelectedMsgHdrs: auswahl,
    toggleOpenState: () => (offen = !offen),
    findIndexOfMsgHdr: h => (mails.indexOf(h) < view.rowCount ? mails.indexOf(h) : 0xffffffff),
  };
  const threadTree = {
    currentIndex: 0, get selectedIndices() { return [...gewaehlt]; }, setSelectedIndices: x => (gewaehlt = [...x]),
    toggleSelectionAtIndex: (i, an) => (gewaehlt = [...gewaehlt.filter(k => k != i), ...(an ? [i] : [])]),
  };
  const element = () => ziel({ kinder: [], setAttribute() {}, append(...k) { this.kinder.push(...k); }, replaceChildren(...k) { this.kinder = k; } });
  let menue = null;
  const teile = { mailContext: ziel(), "mailContext-mark": { after: m => (menue = m) } };
  const win = { gDBView: view, threadTree };
  Remind.start = () => {};
  Remind.choices = () => [["Remind Me Tomorrow", new Date(2027, 0, 5, 8)]];
  context.Services.intl.DateTimeFormat = Intl.DateTimeFormat;
  Remind.hookMenu({ defaultView: win, getElementById: id => teile[id] ?? null, createXULElement: element });
  const innen = menue.kinder[0];
  innen.melde("popupshowing");
  innen.kinder[0].melde("command");
  await new Promise(r => setTimeout(r, 20));
  return { kopiert, danach: [offen, gewaehlt], gemerkt: Remind.list().map(e => `${e.back.slice(2)}/${e.id}`) };
}

test("Erinnern: eine zugeklappte Unterhaltung geht als Ganzes, jede Mail einmal und mit ihrem eigenen Ordner als Rückweg", async () => {
  const mails = ["Ein/a", "Gesendet/b", "Ein/c"];
  const { kopiert, gemerkt } = await erinnern(mails);
  assert.deepEqual(kopiert.sort(), [...mails].sort());
  assert.deepEqual(Array.from(gemerkt).sort(), [...mails].sort());
});

test("Erinnern: zugeklappte Unterhaltung, die ausgeblendete Kopie aus einem anderen Ordner bleibt dort liegen", async () => {
  const { kopiert, danach } = await erinnern(["Ein/a", "Ein/b", "Archiv/b"]);
  assert.deepEqual(kopiert, ["Ein/a", "Ein/b"]);
  // danach wieder zugeklappt und gewählt
  assert.deepEqual(danach, [false, [0]]);
});

// ---------- Karte verschieben ----------
// umrandete Karte nach „Ziel“ verschieben; der Kopierdienst meldet das Ende erst danach (wie bei IMAP)
function karteVerschieben(status) {
  const { CardEnhancer, context } = lade();
  class Ordner {
    constructor(name) {
      Object.assign(this, { name, URI: `imap://x/${name}`, canDeleteMessages: true });
    }
  }
  context.Ci.nsIMsgFolder = Ordner;
  context.Components = { isSuccessCode: s => s === 0 };
  let melden = null;
  const wecker = [];
  context.setTimeout = fn => wecker.push(fn);
  context.MailServices = { copy: { copyMessages: (_von, _hdrs, _nach, _weg, listener) => (melden = () => listener?.onStopCopy(status)) } };
  const pane = { displayMessage() {}, displayMessages() {}, classList: klassen() };
  const cc = { doCommand() {}, isCommandEnabled: () => true };
  const win = {
    commandController: cc, addEventListener() {}, document: { getElementById: id => (id == "messagePane" ? pane : null) },
    gDBView: { getSelectedMsgHdrs: () => [] },
  };
  const enhancer = { __proto__: CardEnhancer.prototype, addWinRestorer() {}, hookConversationArrivals: () => () => {}, updateStarButton() {} };
  CardEnhancer.prototype.hookConversation.call(enhancer, win);
  const box = { isConnected: true, classList: klassen(), karten: [] };
  box.querySelectorAll = s => box.karten.filter(k => !s.includes("mc-selected") || k.classList.contains("mc-selected"));
  box.querySelector = s => box.querySelectorAll(s)[0] ?? null;
  // (eine einzelne Mail wird nie umrandet, deshalb zwei Karten)
  const ein = new Ordner("Ein");
  for (const messageKey of [1, 2]) {
    const k = { isConnected: true, parentNode: box, classList: klassen(), querySelector: () => null, closest: () => null,
      __mcHdr: { messageKey, date: messageKey, folder: ein, isRead: true } };
    k.remove = () => (box.karten = box.karten.filter(x => x != k));
    box.karten.push(k);
  }
  const [karte] = box.karten;
  pane.__mcConversation.box = box;
  pane.__mcConversation.select(karte);
  cc.doCommand("cmd_moveMessage", new Ordner("Ziel"));
  assert.ok(melden, "es wurde verschoben");
  return { melden, zeitUm: () => wecker.splice(0).forEach(fn => fn()), gesperrt: () => !!pane.__mcConversation.gesperrt, steht: () => box.karten.map(k => k.__mcHdr.messageKey) };
}
const warten = () => new Promise(r => setTimeout(r, 5));

test("Karte verschieben: gelingt es, ist die Karte danach weg", async () => {
  const k = karteVerschieben(0);
  k.melden();
  await warten();
  assert.deepEqual(k.steht(), [2]);
});

test("Karte verschieben: lehnt der Server es nachträglich ab, steht die Karte noch da (die Mail liegt ja noch in ihrem Ordner; beim Archivieren ist es so)", async () => {
  const k = karteVerschieben(0x80004005);
  k.melden();
  await warten();
  assert.deepEqual(k.steht(), [1, 2]);
});

test("Karte verschieben: solange der Server nicht geantwortet hat, steht die Karte und ein zweiter Befehl tut nichts; bleibt die Antwort aus, ist sie wieder bedienbar, ein später Erfolg nimmt sie weg", async () => {
  const k = karteVerschieben(0);
  await warten();
  assert.deepEqual([k.steht(), k.gesperrt()], [[1, 2], true]);
  k.zeitUm();
  await warten();
  assert.deepEqual([k.steht(), k.gesperrt()], [[1, 2], false]);
  k.melden();
  await warten();
  assert.deepEqual(k.steht(), [2]);
});
