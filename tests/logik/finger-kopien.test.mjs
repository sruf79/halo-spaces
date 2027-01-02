// Mailkarte mit dem Finger auf einen Ordner ziehen (hookTouchMailDrag), wenn die Karte für eine zugeklappte Unterhaltung
// mit ausgeblendeter Kopie derselben Mail steht: gezogen werden dürfen nur die sichtbaren Mails, wie bei den Befehlen aus
// hookCollapsedCommands. Beide Haken laufen hier zusammen an derselben Ansicht, in der Reihenfolge von patch()
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// unterhaltungen: je eine Liste von Mails „Ordner/Message-ID“, alle zugeklappt; gewaehlt: Zeilennummern. Was mit „-“
// beginnt, zeigt die Ansicht auch aufgeklappt nicht (gelesen in „Themen: Ungelesene“, ignorierter Teilbaum)
function aufbau(unterhaltungen, gewaehlt = []) {
  const { CardEnhancer, hookTouchMailDrag, context } = lade();
  const ordner = new Map(["Ein", "Archiv", "Projekt"].map(URI => [URI, { URI, canDeleteMessages: true, canFileMessages: true, flags: 0, isServer: false }]));
  let key = 0;
  const faeden = unterhaltungen.map(namen => namen.map(name => {
    const verdeckt = name.startsWith("-");
    name = name.replace(/^-/, "");
    const [ort, messageId] = name.split("/");
    return { name, verdeckt, messageId, messageKey: ++key, folder: ordner.get(ort) };
  }));
  const offen = new Set();
  // Zeilen der Liste: { faden, n } – zugeklappt nur die erste Mail
  const zeilen = () => faeden.flatMap(faden => (offen.has(faden) ? faden.filter(h => !h.verdeckt) : faden.slice(0, 1)).map((hdr, n) => ({ faden, hdr, n })));
  let auswahl = gewaehlt.map(i => zeilen()[i].hdr);
  const nummern = () => zeilen().flatMap((z, i) => (auswahl.includes(z.hdr) ? [i] : []));
  // wie Thunderbird: eine zugeklappte Zeile steht für alle Mails ihrer Unterhaltung
  const mailsDer = i => {
    const { faden, hdr } = zeilen()[i];
    return offen.has(faden) ? [hdr] : faden;
  };
  const view = {
    sortType: 1, sortOrder: 1, viewFlags: 1,
    get rowCount() { return zeilen().length; },
    get numSelected() { return nummern().flatMap(mailsDer).length; },
    selection: { get count() { return nummern().length; } },
    isContainer: i => zeilen()[i].n == 0 && zeilen()[i].faden.length > 1,
    isContainerOpen: i => offen.has(zeilen()[i].faden),
    getLevel: i => (zeilen()[i].n ? 1 : 0),
    getFlagsAt: () => 0,
    getThreadContainingIndex: i => ({ numChildren: zeilen()[i].faden.length, getChildHdrAt: n => zeilen()[i].faden[n] }),
    getMsgHdrAt: i => zeilen()[i].hdr,
    getSelectedMsgHdrs: () => nummern().flatMap(mailsDer),
    getURIsForSelection: () => nummern().flatMap(mailsDer).map(h => h.messageKey),
    findIndexOfMsgHdr: h => {
      const i = zeilen().findIndex(z => z.hdr == h);
      return i < 0 ? 0xffffffff : i;
    },
    toggleOpenState(i) {
      const { faden } = zeilen()[i];
      if (!offen.delete(faden)) {
        offen.add(faden);
      }
      auswahl = auswahl.filter(h => zeilen().some(z => z.hdr == h));
    },
  };
  const waehle = liste => (auswahl = liste.map(i => zeilen()[i].hdr));
  let gerollt = 0;
  const tree = {
    _selection: { currentIndex: 0 },
    _updateCurrentIndexClasses() {},
    get currentIndex() { return this._selection.currentIndex; },
    set currentIndex(i) { // wie Thunderbird: der Setter rollt zur Zeile
      this._selection.currentIndex = i;
      gerollt++;
    },
    parentElement: { addEventListener() {}, removeEventListener() {} },
    contains: () => true,
    addEventListener() {}, removeEventListener() {},
    get selectedIndices() { return nummern(); },
    set selectedIndex(i) { waehle([i]); },
    setSelectedIndices: waehle,
    toggleSelectionAtIndex: (i, an) => waehle([...nummern().filter(k => k != i), ...(an ? [i] : [])]),
  };
  const klassen = () => {
    const set = new Set();
    return { add: (...k) => k.forEach(x => set.add(x)), remove: (...k) => k.forEach(x => set.delete(x)), contains: k => set.has(k) };
  };
  const ziele = [...ordner.keys()].map(uri => ({ uri, isConnected: true, classList: klassen(), closest() { return this; } }));
  const folders = { contains: () => true, querySelector: () => ziele.find(z => z.classList.contains("mc-touch-drop")) ?? null };
  const hoerer = [], zeitgeber = [], uhr = { t: 0 };
  const a3 = {
    document: {
      getElementById: id => ({ threadTree: tree, folderTree: folders })[id] ?? null,
      elementFromPoint: x => ziele[x] ?? null,
    },
    performance: { now: () => uhr.t },
    setTimeout: fn => zeitgeber.push(fn), clearTimeout() {},
    addEventListener: (type, fn) => hoerer.push({ type, fn }), removeEventListener() {},
    gDBView: view, threadTree: tree, threadPane: {}, gFolder: { isSpecialFolder: () => false }, top: { msgWindow: null },
    gViewWrapper: { isExpandedGroupedByHeaderAtIndex: () => false },
    commandController: { _viewCommands: {}, _callbackCommands: {} },
  };
  const verschoben = [];
  context.MailServices = {
    folderLookup: { getFolderForURL: uri => ordner.get(uri) ?? null },
    copy: { copyMessages: (von, hdrs, nach, isMove) => {
      assert.ok(isMove && Array.from(hdrs).every(h => h.folder == von));
      verschoben.push(...Array.from(hdrs, h => `${h.name} → ${nach.URI}`));
    } },
  };
  hookTouchMailDrag(a3, []);
  Object.assign(Object.create(CardEnhancer.prototype), { addWinRestorer() {} }).hookCollapsedCommands(a3);
  const feuere = (type, x, y, target) => hoerer.filter(h => h.type == type).forEach(h => h.fn({
    type, clientX: x, clientY: y, target, pointerType: "touch", isPrimary: true, pointerId: 1,
    preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {},
  }));
  // Finger auf Zeile i setzen, halten, auf den Ordner ziehen, loslassen
  const ziehe = (i, nach) => {
    const row = { index: i, isConnected: true, classList: klassen(), closest: sel => (/^tr/.test(sel) ? row : {}) };
    const x = ziele.findIndex(z => z.uri == nach);
    feuere("pointerdown", 200, 10, row);
    uhr.t += 2000;
    zeitgeber.splice(0).forEach(fn => fn());
    feuere("pointermove", 150, 10);
    feuere("pointermove", x, 10);
    feuere("pointerup", x, 10);
  };
  return { a3, ziehe, verschoben, nummern, view, offeneFaeden: () => offen.size, gerollt: () => gerollt };
}

const KOPIE = ["Ein/a", "Ein/b", "Archiv/b"];

test("Finger, zugeklappt ohne Kopie: die ganze Unterhaltung geht in den Ordner, jede Mail genau einmal", () => {
  const a = aufbau([["Ein/a", "Ein/b", "Archiv/c"]]);
  a.ziehe(0, "Projekt");
  assert.deepEqual(a.verschoben, ["Ein/a → Projekt", "Ein/b → Projekt", "Archiv/c → Projekt"]);
  assert.equal(a.offeneFaeden(), 0);
});

test("Finger, aufgeklappt: nur die gehaltene Mail wird gezogen, die Kopie bleibt liegen", () => {
  const a = aufbau([KOPIE]);
  a.view.toggleOpenState(0);
  a.ziehe(1, "Projekt");
  assert.deepEqual(a.verschoben, ["Ein/b → Projekt"]);
});

test("Finger, zugeklappt: die ausgeblendete Kopie wird nicht mit verschoben (sonst verschwände sie aus ihrem Ordner und läge doppelt im Ziel)", () => {
  const a = aufbau([KOPIE]);
  a.ziehe(0, "Projekt");
  assert.deepEqual(a.verschoben, ["Ein/a → Projekt", "Ein/b → Projekt"]);
  // danach wieder zugeklappt und gewählt
  assert.equal(a.offeneFaeden(), 0);
  assert.deepEqual(a.nummern(), [0]);
});

test("Finger, Mehrfachauswahl: auch aus einer mitgewählten zugeklappten Unterhaltung bleibt die Kopie liegen", () => {
  const a = aufbau([["Ein/x"], KOPIE, ["Ein/y"]], [0, 1]);
  a.ziehe(0, "Projekt");
  assert.deepEqual(a.verschoben, ["Ein/x → Projekt", "Ein/a → Projekt", "Ein/b → Projekt"]);
  assert.deepEqual(a.nummern(), [0, 1]);
});

test("Finger: was die Ansicht aus anderem Grund nicht zeigt, geht mit; nur Kopien sichtbarer Mails bleiben liegen", () => {
  for (const [mails, soll] of [
    [["Ein/a", "-Ein/c", "Ein/b", "Archiv/b"], ["Ein/a", "Ein/c", "Ein/b"]],
    [["Ein/a", "-Ein/c", "Ein/b", "-Archiv/b"], ["Ein/a", "Ein/c", "Ein/b"]],
    [["Ein/a", "-Ein/c", "-Archiv/c", "Ein/b"], ["Ein/a", "Ein/c", "Ein/b", "Archiv/c"]],
    [["Ein/a", "-Archiv/a", "-Ein/c"], ["Ein/a", "Ein/c"]],
  ]) {
    const a = aufbau([mails]);
    a.ziehe(0, "Projekt");
    assert.deepEqual(a.verschoben, soll.map(name => `${name} → Projekt`));
    assert.equal(a.offeneFaeden(), 0);
    assert.deepEqual(a.nummern(), [0]);
    assert.equal(a.gerollt(), 0, "die Liste rollt nicht");
  }
});

test("Finger: lassen sich die sichtbaren Mails nicht feststellen, wird nichts verschoben", () => {
  const a = aufbau([KOPIE]);
  a.a3.__mcShownSelection = () => {
    throw new Error("Ansicht im Abbau");
  };
  a.ziehe(0, "Projekt");
  assert.deepEqual(a.verschoben, []);
});
