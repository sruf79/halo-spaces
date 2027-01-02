// Mailliste: Wege von Thunderbird, die Mails ändern, verschieben oder kopieren, ohne in _callbackCommands zu stehen oder
// dort früher nicht umhüllt (hookCollapsedCommands in mailliste.js). Die ausgeblendeten Kopien derselben Mail dürfen sie
// nicht treffen. Der Verteiler ist Thunderbird 162 nachgebaut (mailCommon.js doCommand, about3Pane.js _onDragStart und
// „toggle-flag“).
// Kein Fall: Antworten und Weiterleiten (Thunderbird sperrt sie bei zugeklappten Unterhaltungen, halo nimmt die Karte),
// Unterhaltung ignorieren und beobachten (gelten ohnehin der ganzen Unterhaltung)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// Befehle, die Thunderbird 162 auf gDBView.getSelectedMsgHdrs() anwendet
const AUS_AUSWAHL = ["cmd_archive", "cmd_moveMessage", "cmd_copyMessage", "cmd_markAsRead", "cmd_markAsUnread", "cmd_toggleRead",
  "cmd_markAsFlagged", "cmd_applyFiltersToSelection", "cmd_copyDecryptedTo", "cmd_tag1", "cmd_addTag", "cmd_removeTags", "cmd_toggleTag"];
// Löschen und Spam: gDBView.doCommand
const AUS_ANSICHT = ["cmd_deleteMessage", "cmd_shiftDeleteMessage", "cmd_markAsJunk", "cmd_markAsNotJunk"];

// eine zugeklappte Unterhaltung an Zeile 0, Mails als „Ordner/Message-ID“; was mit „-“ beginnt, zeigt die Ansicht auch
// aufgeklappt nicht (gelesen in „Themen: Ungelesene“, ignorierter Teilbaum); was mit „~“ beginnt, gehört gar nicht zur
// Ansicht (Schnellfilter, „Ungelesene“): Thunderbird nimmt es auch zugeklappt nicht. alt: ohne getCollapsedMsgHdrsAt (ESR 153)
function aufbau(liste, { alt = false, befehle } = {}) {
  const namen = liste.map(name => name.replace(/^[-~]/, ""));
  const l = lade();
  const bild = [];
  l.context.ChromeUtils.importESModule = () => ({
    MailUtils: { confirmDelete: () => true },
    DragUtils: { setMultiDragImage: (_event, zahl) => bild.push(zahl) },
  });
  const mails = namen.map((name, k) => ({ name, messageId: name.split("/")[1], messageKey: k + 1, folder: null }));
  const gezeigt = mails.filter((_, k) => !/^[-~]/.test(liste[k]));
  const inAnsicht = mails.filter((_, k) => !liste[k].startsWith("~"));
  const st = { offen: false, getroffen: [], bild, gesetzt: [], gerollt: 0, laeufe: 0 };
  let gewaehlt = [0];
  // wie Thunderbird: eine zugeklappte erste Zeile steht für alle Mails der Unterhaltung
  const mailsDer = i => (i == 0 && !st.offen ? inAnsicht : [gezeigt[i]]);
  const auswahl = () => gewaehlt.flatMap(mailsDer);
  const treffe = liste => st.getroffen.push(...liste.map(h => h.name));
  const ordner = new Map();
  for (const m of mails) {
    const URI = m.name.split("/")[0];
    ordner.has(URI) || ordner.set(URI, { URI, markMessagesFlagged: (hdrs, an) => (treffe(hdrs), st.gesetzt.push(an)) });
    m.folder = ordner.get(URI);
  }
  const view = {
    sortType: 1, sortOrder: 1, viewFlags: 1,
    get rowCount() { return st.offen ? gezeigt.length : 1; },
    get numSelected() { return auswahl().length; },
    selection: { get count() { return gewaehlt.length; } },
    isContainer: i => i == 0,
    isContainerOpen: () => st.offen,
    getLevel: i => (i ? 1 : 0),
    getFlagsAt: () => 0,
    getThreadContainingIndex: () => ({ numChildren: mails.length, getChildHdrAt: n => mails[n] }),
    getMsgHdrAt: i => gezeigt[i],
    getSelectedMsgHdrs: auswahl,
    ...(alt ? {} : { getCollapsedMsgHdrsAt: mailsDer }),
    getURIsForSelection: () => auswahl().map(h => h.messageKey),
    toggleOpenState() {
      st.offen = !st.offen;
      gewaehlt = st.offen ? gewaehlt : gewaehlt.filter(i => i == 0);
    },
    findIndexOfMsgHdr: h => (gezeigt.indexOf(h) < view.rowCount ? gezeigt.indexOf(h) : 0xffffffff),
    doCommand: () => (st.laeufe++, treffe(auswahl())),
  };
  const empfaenger = new Set();
  // wie Thunderbird: Wählen verstellt den Tastatur-Platz, ohne zu rollen; der Setter der Liste rollt zur Zeile
  const tree = {
    _selection: { currentIndex: 0 },
    _updateCurrentIndexClasses() {},
    get currentIndex() { return this._selection.currentIndex; },
    set currentIndex(i) {
      this._selection.currentIndex = i;
      st.gerollt++;
    },
    get selectedIndices() { return [...gewaehlt].sort((a, b) => a - b); },
    setSelectedIndices(x) {
      gewaehlt = [...x];
      this._selection.currentIndex = gewaehlt.at(-1) ?? this._selection.currentIndex;
    },
    toggleSelectionAtIndex(i, an) {
      if (gewaehlt.includes(i) != an) {
        gewaehlt = [...gewaehlt.filter(k => k != i), ...(an ? [i] : [])];
        this._selection.currentIndex = i;
      }
    },
    set selectedIndex(i) { gewaehlt = [i]; },
    addEventListener: (art, fn, capture) => art == "toggle-flag" && capture && empfaenger.add(fn),
    removeEventListener: (art, fn) => empfaenger.delete(fn),
  };
  const ausAuswahl = () => (st.laeufe++, treffe(win.gDBView.getSelectedMsgHdrs()));
  const cc = {
    _viewCommands: { cmd_markAsNotJunk: 7 },
    _callbackCommands: { cmd_markAsJunk: () => win.gDBView.doCommand(6), cmd_deleteMessage: () => win.gDBView.doCommand(4),
      cmd_shiftDeleteMessage: () => win.gDBView.doCommand(5), cmd_moveToFolderAgain: () => cc.doCommand("cmd_moveMessage", "ziel"),
      ...Object.fromEntries(AUS_AUSWAHL.map(name => [name, ausAuswahl])) },
    doCommand(command, ...args) {
      if (command in this._viewCommands) {
        win.gDBView.doCommand(this._viewCommands[command]);
      } else {
        this._callbackCommands[command](...args);
      }
    },
  };
  const threadPane = {
    // wie Thunderbird: jede Mail der Auswahl kommt unter ihrer Nummer (als Text) in event.dataTransfer
    _onDragStart(event) {
      const row = event.target.closest("tr");
      if (!tree.selectedIndices.includes(row.index)) {
        tree.selectedIndex = row.index;
      }
      for (const [nummer, key] of Object.entries(view.getURIsForSelection())) {
        event.dataTransfer.mozSetDataAt("text/plain", key, nummer);
        event.dataTransfer.mozSetDataAt("text/x-moz-message", key, nummer);
      }
      event.dataTransfer.effectAllowed = "copyMove";
    },
    toggleFlag: index => treffe(mailsDer(index)),
  };
  // wie Thunderbird: gDBView ist nur lesbar und kommt aus gViewWrapper.dbView
  const win = { commandController: cc, gViewWrapper: { dbView: view, isExpandedGroupedByHeaderAtIndex: () => false },
    get gDBView() { return this.gViewWrapper.dbView; }, threadTree: tree, threadPane, gFolder: { isSpecialFolder: () => false } };
  const vorher = { drag: threadPane._onDragStart, callback: Object.keys(cc._callbackCommands) };
  const ich = Object.assign(Object.create(l.CardEnhancer.prototype), { addWinRestorer: (_win, fn) => (st.zurueck = fn) });
  Object.assign(cc._callbackCommands, befehle?.(win)); // eigene Fassung einzelner Befehle
  ich.hookCollapsedCommands(win);
  // abgelegt wird, was in dataTransfer liegt, lückenlos ab 0
  const ziehen = () => {
    const daten = [];
    const row = { index: 0, getBoundingClientRect: () => ({ x: 0, y: 0 }) };
    const event = { target: { closest: () => row }, clientX: 1, clientY: 1,
      dataTransfer: { mozSetDataAt: (art, key, n) => ((daten[n] ||= {})[art] = key), setDragImage: () => bild.push(1) } };
    threadPane._onDragStart(event);
    assert.equal(event.dataTransfer.effectAllowed, "copyMove");
    for (const d of Array.from(daten)) {
      assert.equal(d["text/plain"], d["text/x-moz-message"]);
      treffe([mails[d["text/x-moz-message"] - 1]]);
    }
  };
  const stern = () => {
    let weiter = true;
    for (const fn of empfaenger) {
      fn({ detail: { index: 0 }, stopImmediatePropagation: () => (weiter = false) });
    }
    weiter && threadPane.toggleFlag(0);
  };
  return { st, cc, win, view, threadPane, empfaenger, vorher, befehl: name => cc.doCommand(name, "ziel"), ziehen, stern,
    tree, waehle: (...x) => (gewaehlt = x), gewaehlt: () => tree.selectedIndices };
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

// was sonst geschähe
const FOLGE = {
  "Kein Spam": "die Kopie würde mit umgestuft",
  "Regeln anwenden": "DATENVERLUST, eine Regel mit „Löschen“ löschte die unsichtbare Kopie mit",
  "Entschlüsselt kopieren": "die Mail käme doppelt im Ziel an",
  "Ziehen auf einen Ordner": "DATENVERLUST, die Kopie verschwände aus ihrem Ordner, beim Papierkorb ohne Rückfrage",
  "Stern auf der Karte": "ein Klick nähme auch der Kopie den Stern",
};
for (const [name, weg] of Object.entries(WEGE)) {
  test(`Zugeklappt: „${name}“ lässt die ausgeblendete Kopie aus (sonst: ${FOLGE[name]})`, () => {
    const a = aufbau(mitKopie(name));
    weg(a);
    assert.deepEqual(a.st.getroffen, SICHTBAR);
    // die Unterhaltung ist danach wieder zugeklappt und gewählt
    assert.equal(a.st.offen, false);
    assert.deepEqual(a.gewaehlt(), [0]);
    assert.equal(a.tree.currentIndex, 0);
    assert.equal(a.st.gerollt, 0, "die Liste rollt nicht");
  });
}

test("Ziehen und Stern: was die Ansicht aus anderem Grund nicht zeigt, geht mit; nur Kopien sichtbarer Mails bleiben liegen", () => {
  const faelle = [
    // gelesene Antwort c nicht gezeigt, b gezeigt, Kopie von b einmal gezeigt (halo blendet sie aus), einmal nicht
    [["Ein/a", "-Ein/c", "Ein/b", "Archiv/b"], ["Ein/a", "Ein/c", "Ein/b"]],
    [["Ein/a", "-Ein/c", "Ein/b", "-Archiv/b"], ["Ein/a", "Ein/c", "Ein/b"]],
    // beide Fassungen von c nicht gezeigt: keine sichtbare Mail steht für sie
    [["Ein/a", "-Ein/c", "-Archiv/c", "Ein/b", "Archiv/b"], ["Ein/a", "Ein/c", "Archiv/c", "Ein/b"]],
    // Aufklappen bringt keine neue Zeile
    [["Ein/a", "-Archiv/a", "-Ein/c"], ["Ein/a", "Ein/c"]],
    [["Ein/a", "-Ein/c", "-Archiv/c"], ["Ein/a", "Ein/c", "Archiv/c"]],
  ];
  for (const [mails, soll] of faelle) {
    for (const weg of ["ziehen", "stern"]) {
      const a = aufbau(mails);
      a[weg]();
      const was = `${weg}: ${mails}`;
      assert.deepEqual([...a.st.getroffen].sort(), [...soll].sort(), was);
      assert.equal(a.st.offen, false, was);
      assert.deepEqual(a.gewaehlt(), [0], was);
      assert.equal(a.st.gerollt, 0, was);
    }
  }
});

test("Befehle auf die Auswahl: was die Ansicht nicht zeigt, geht mit; ausgeblendete Kopien und Weggefiltertes bleiben liegen", () => {
  for (const [mails, soll] of [
    [["Ein/a", "-Ein/c", "Ein/b", "Archiv/b"], ["Ein/a", "Ein/c", "Ein/b"]],
    [["Ein/a", "-Ein/c", "Ein/b", "-Archiv/b"], ["Ein/a", "Ein/c", "Ein/b"]],
    [["Ein/a", "-Ein/c", "-Archiv/c", "Ein/b", "Archiv/b"], ["Ein/a", "Ein/c", "Archiv/c", "Ein/b"]],
    [["Ein/a", "-Archiv/a", "-Ein/c"], ["Ein/a", "Ein/c"]],
    [["Ein/a", "~Ein/c", "-Ein/d", "Ein/b", "Archiv/b"], ["Ein/a", "Ein/d", "Ein/b"]],
  ]) {
    for (const name of ["cmd_moveToFolderAgain", ...AUS_AUSWAHL]) {
      const a = aufbau(mails);
      a.befehl(name);
      const was = `${name}: ${mails}`;
      assert.deepEqual(a.st.getroffen, soll, was);
      assert.equal(a.st.laeufe, 1, `${was}: ein einziger Vorgang`);
      assert.equal(a.st.offen, false, was);
      assert.deepEqual(a.gewaehlt(), [0], was);
      assert.equal(a.st.gerollt, 0, was);
      assert.equal(a.win.gDBView, a.view, `${was}: wieder die Ansicht von Thunderbird`);
    }
  }
});

test("Löschen und Spam: nur die gezeigten Mails, in einem Vorgang, nichts wird nachgeholt", () => {
  for (const name of AUS_ANSICHT) {
    const a = aufbau(["Ein/a", "-Ein/c", "-Archiv/d", "Ein/b", "Archiv/b"]);
    a.befehl(name);
    assert.deepEqual(a.st.getroffen, ["Ein/a", "Ein/b"], name);
    assert.equal(a.st.laeufe, 1, name);
    assert.equal(a.st.offen, false, name);
    // tut Thunderbird nichts (läuft noch ein Löschen), geschieht gar nichts
    const b = aufbau(["Ein/a", "-Ein/c", "Ein/b", "Archiv/b"]);
    b.view.doCommand = () => {};
    b.befehl(name);
    assert.deepEqual(b.st.getroffen, [], name);
  }
});

test("Befehl über doCommand der Ansicht (Thunderbird vor 162) trifft nur die gezeigten Mails", () => {
  const a = aufbau(["Ein/a", "-Ein/c", "Ein/b", "Archiv/b"], { befehle: win => ({ cmd_moveMessage: () => win.gDBView.doCommand(1) }) });
  a.befehl("cmd_moveMessage");
  assert.deepEqual(a.st.getroffen, ["Ein/a", "Ein/b"]);
  assert.equal(a.win.gDBView, a.view);
});

test("Scheitert ein Befehl, steht danach wieder die Ansicht von Thunderbird und die Unterhaltung ist zu", () => {
  const a = aufbau(["Ein/a", "-Ein/c", "Ein/b", "Archiv/b"], { befehle: () => ({ cmd_archive() {
    throw new Error("Probe");
  } }) });
  assert.throws(() => a.befehl("cmd_archive"), /Probe/);
  assert.equal(a.win.gDBView, a.view);
  assert.equal(a.st.offen, false);
});

test("Ziehen: die Zahl am Zeiger zählt die ausgeblendete Kopie nicht mit; eine nicht gewählte Karte wird zuerst gewählt", () => {
  const a = aufbau(KOPIE);
  a.waehle();
  a.ziehen();
  assert.deepEqual(a.st.getroffen, SICHTBAR);
  assert.deepEqual(a.st.bild, [2]);
  assert.deepEqual(a.gewaehlt(), [0]);
  const b = aufbau(["Ein/a", "Archiv/a", "Archiv/b"]);
  b.ziehen();
  assert.deepEqual(b.st.getroffen, ["Ein/a", "Archiv/b"], "Kopie in der Mitte: keine Lücke in den Nummern");
  const c = aufbau(["Ein/a", "Archiv/a"]);
  c.ziehen();
  assert.deepEqual([c.st.getroffen, c.st.bild], [["Ein/a"], [1]]);
});

test("Stern: eine nicht gewählte Karte bleibt ungewählt", () => {
  const a = aufbau(KOPIE);
  a.waehle();
  a.stern();
  assert.deepEqual(a.st.getroffen, SICHTBAR);
  assert.deepEqual(a.st.gesetzt, [true]);
  assert.deepEqual(a.gewaehlt(), []);
});

test("Stern bei Schnellfilter oder „Ungelesene“: nur Mails, die auch Thunderbird nimmt, ohne die ausgeblendete Kopie", () => {
  for (const alt of [false, true]) {
    for (const [mails, soll] of [
      [["Ein/a", "~Ein/c", "Ein/b", "Archiv/b"], ["Ein/a", "Ein/b"]],
      [["Ein/a", "~Ein/c", "-Ein/d", "Ein/b", "Archiv/b"], ["Ein/a", "Ein/b", "Ein/d"]],
      // die Kopie gehört nicht zur Ansicht: nichts auszulassen
      [["Ein/a", "~Ein/c", "Ein/b", "~Archiv/b"], ["Ein/a", "Ein/b"]],
    ]) {
      for (const wahl of [[], [0]]) {
        const a = aufbau(mails, { alt });
        a.waehle(...wahl);
        a.stern();
        const was = `${mails}, gewählt ${wahl}, ${alt ? "ESR" : "162"}`;
        assert.deepEqual([...a.st.getroffen].sort(), [...soll].sort(), was);
        assert.equal(a.st.offen, false, was);
        assert.deepEqual(a.gewaehlt(), wahl, was);
        assert.equal(a.tree.currentIndex, 0, was);
        assert.equal(a.st.gerollt, 0, was);
      }
    }
  }
});

test("Ziehen bei Schnellfilter: nur Mails, die auch Thunderbird nimmt, ohne die ausgeblendete Kopie", () => {
  const a = aufbau(["Ein/a", "~Ein/c", "Ein/b", "Archiv/b"]);
  a.ziehen();
  assert.deepEqual(a.st.getroffen, ["Ein/a", "Ein/b"]);
});

test("Nach dem Abschalten steht alles wieder wie bei Thunderbird", () => {
  const a = aufbau(KOPIE);
  a.st.zurueck();
  assert.deepEqual(a.cc._viewCommands, { cmd_markAsNotJunk: 7 });
  assert.deepEqual(Object.keys(a.cc._callbackCommands), a.vorher.callback);
  assert.equal(a.threadPane._onDragStart, a.vorher.drag);
  assert.equal(a.empfaenger.size, 0);
});
