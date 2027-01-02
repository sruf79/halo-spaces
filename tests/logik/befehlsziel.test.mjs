// Welche Mail Löschen, Archivieren, Stern, Spam … treffen, wenn der Fokus nach einem Klick in Karte A liegt und danach
// (Alt+↓ bewegt den Fokus nicht) Karte B umrandet ist. Kürzel und Menü gehen an die Mailansicht mit dem Fokus. Sonderfall:
// B ist zugleich die Mail der Liste bzw. des eigenen Fensters; cardCommandTarget überlässt sie dann Thunderbird, und zwar
// dem Verteiler der Liste bzw. des Fensters, nie dem der Karte mit dem Fokus (mailliste.js, hookCardCommands)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

// Drei Karten (anna, ben, clara), jede mit eigener Mailansicht. an: [Ansicht, Befehl, Mail, …] je Befehl, der bei Thunderbird
// ankommt; geloescht: Mails, die der Weg über die Karte löscht. liste: in der Liste gewählte Mails (Leseansicht)
function konversation({ eigenesFenster = false, liste = [1] } = {}) {
  const x = lade();
  const an = [], geloescht = [], frei = { Liste: true, Fenster: true, Karte: true };
  const verteiler = (name, mail) => ({ isCommandEnabled: () => frei[name], doCommand: (befehl, ...rest) => an.push([name, befehl, mail()?.name, ...rest]) });
  const win = fenster({ matchMedia: () => ({ matches: true }), gDBView: { selection: { count: 1 }, numSelected: liste.length } });
  const doc = win.document;
  const box = el(doc, "div#mcConversation");
  Object.assign(box, { scrollTop: 0, scrollTo() {}, rect: { top: 0, height: 600 } });
  const folder = { URI: "ordner", flags: 0, canDeleteMessages: true, isSpecialFolder: () => false, getUriForMsg: h => h.name,
    deleteMessages: hdrs => geloescht.push(...hdrs.map(h => h.name)) };
  const koepfe = ["anna", "ben", "clara"].map((name, i) => ({ name, date: i, messageKey: i + 1, isRead: true, author: `${name}@x.invalid`, folder }));
  x.context.ChromeUtils.importESModule = () => ({ MailUtils: { confirmDelete: () => true } });
  const enhancer = Object.assign(Object.create(x.CardEnhancer.prototype), {
    addWinRestorer() {}, hookConversationArrivals: () => () => {}, updateStarButton() {},
  });
  let conv, cc;
  if (eigenesFenster) {
    const stack = el(doc, "stack");
    const mwin = { frameElement: el(doc, "browser#messageBrowser"), top: win, gMessage: null, document: { getElementById: () => null },
      addEventListener() {}, displayMessage(uri) { this.gMessage = koepfe.find(h => h.name == uri); } };
    mwin.frameElement.contentWindow = mwin;
    stack.append(mwin.frameElement, box);
    doc.body.append(stack);
    cc = mwin.commandController = verteiler("Fenster", () => mwin.gMessage);
    enhancer.hookWindowConversation(mwin);
    mwin.gMessage = koepfe[0];
    conv = stack.__mcConversation;
  } else {
    const pane = el(doc, "div#messagePane");
    pane.displayMessage = pane.displayMessages = () => {};
    doc.body.append(pane);
    win.gDBView.getSelectedMsgHdrs = () => liste.map(i => koepfe[i]);
    cc = win.commandController = verteiler("Liste", () => koepfe[liste[0]]);
    enhancer.hookConversation(win);
    conv = pane.__mcConversation;
    pane.append(box); // (das Einhängen räumt Karten einer älteren Fassung weg)
  }
  const ansichten = koepfe.map(hdr => ({ gMessage: hdr, commandController: verteiler("Karte", () => hdr) }));
  const karten = koepfe.map((hdr, i) => {
    const k = el(doc, "div.mc-conv-card"), browser = el(doc, "browser.mc-conv-browser");
    browser.contentWindow = ansichten[i];
    Object.assign(k, { __mcHdr: hdr, rect: { top: i * 150, height: 140 } });
    k.append(browser);
    box.append(k);
    return k;
  });
  Object.assign(conv, { box, selectedHdr: koepfe[0] });
  ansichten.forEach(cw => conv.onCardWindow(cw));
  const taste = (key, i) => conv.onCardKey({ key, altKey: key != "Escape", target: karten[i], defaultPrevented: false, preventDefault() {}, stopPropagation() {} }, true);
  const umrandet = () => karten.filter(k => k.classList.contains("mc-selected")).map(k => k.__mcHdr.name).join();
  return { conv, cc, karten, an, geloescht, frei, taste, umrandet, fokus: i => ansichten[i].commandController };
}

// Klick in Karte anna (Fokus bleibt dort), Alt+↓ umrandet ben
function annaDannBen(k) {
  k.conv.select(k.karten[0]);
  k.taste("ArrowDown", 0);
  assert.equal(k.umrandet(), "ben");
  return k.fokus(0);
}
const WEG = ["cmd_deleteMessage", "cmd_shiftDeleteMessage", "cmd_archive", "cmd_moveMessage", "cmd_moveToFolderAgain", "cmd_markAsJunk"];

test("Eigenes Fenster: Klick in eine Karte, Alt+↓ – Löschen, Archivieren, Verschieben und Spam treffen die umrandete Karte, nicht die mit dem Fokus", () => {
  const k = konversation({ eigenesFenster: true });
  const fokus = annaDannBen(k);
  for (const befehl of WEG) fokus.doCommand(befehl, "ziel");
  assert.deepEqual(k.an, WEG.map(befehl => ["Fenster", befehl, "ben", "ziel"]));
  assert.deepEqual(k.geloescht, []);
});

// (Löschen, Archivieren und Verschieben reicht Thunderbirds Karte in der Leseansicht selbst an die Liste weiter, diese nicht)
test("Leseansicht: umrandete Karte ist die Mail der Liste – Stern, Spam, Schlagwort und Kopieren treffen sie, nicht die Karte mit dem Fokus", () => {
  const k = konversation();
  const fokus = annaDannBen(k);
  const befehle = ["cmd_markAsFlagged", "cmd_markAsJunk", "cmd_tag1", "cmd_copyMessage", "cmd_markAsUnread"];
  for (const befehl of befehle) fokus.doCommand(befehl);
  assert.deepEqual(k.an, befehle.map(befehl => ["Liste", befehl, "ben"]));
});

test("Ob ein Befehl frei ist, sagt dieselbe Ansicht, die ihn ausführt", () => {
  for (const eigenesFenster of [false, true]) {
    const k = konversation({ eigenesFenster });
    const fokus = annaDannBen(k);
    k.frei[eigenesFenster ? "Fenster" : "Liste"] = false;
    assert.equal(fokus.isCommandEnabled("cmd_archive"), false);
    Object.assign(k.frei, { Liste: true, Fenster: true, Karte: false });
    assert.equal(fokus.isCommandEnabled("cmd_archive"), true);
  }
});

test("Rechtsklick auf die Karte der Listenmail bei Fokus in einer anderen: der Befehl trifft die angeklickte", () => {
  const k = konversation();
  k.conv.select(k.karten[0]);
  Object.assign(k.conv, { menuOpen: true, menuCard: k.karten[1] });
  k.fokus(0).doCommand("cmd_markAsFlagged");
  assert.deepEqual(k.an, [["Liste", "cmd_markAsFlagged", "ben"]]);
});

// Esc nimmt den Rahmen weg, danach gelten die Befehle der geöffneten Mail (unselect in unterhaltung.js); der Fokus bleibt in
// der angeklickten Karte
test("Eigenes Fenster: nach Klick in eine Karte und Esc löscht das Kürzel die geöffnete Mail, nicht die Karte mit dem Fokus", () => {
  const k = konversation({ eigenesFenster: true });
  k.conv.select(k.karten[2]);
  k.taste("Escape", 2);
  assert.equal(k.umrandet(), "");
  k.fokus(2).doCommand("cmd_deleteMessage");
  assert.deepEqual(k.an.map(a => a[2]), ["anna"]);
});

// Klick in Karte clara, Esc: kein Rahmen, Fokus noch in clara, geöffnet ist anna
function claraDannEsc() {
  const k = konversation({ eigenesFenster: true });
  k.conv.select(k.karten[2]);
  k.taste("Escape", 2);
  assert.equal(k.umrandet(), "");
  return k;
}

test("Eigenes Fenster ohne Rahmen: alle Mailbefehle gehen samt Angaben an das Fenster, das auch sagt, ob sie frei sind", () => {
  const k = claraDannEsc(), befehle = [...WEG, "cmd_markAsFlagged", "cmd_tag1"];
  for (const befehl of befehle) k.fokus(2).doCommand(befehl, "ziel");
  assert.deepEqual([k.an, k.geloescht], [befehle.map(befehl => ["Fenster", befehl, "anna", "ziel"]), []]);
  k.frei.Fenster = false;
  assert.equal(k.fokus(2).isCommandEnabled("cmd_deleteMessage"), false);
  Object.assign(k.frei, { Fenster: true, Karte: false });
  assert.equal(k.fokus(2).isCommandEnabled("cmd_deleteMessage"), true);
});

test("Eigenes Fenster ohne Rahmen: Fokus in der Karte der geöffneten Mail – der Befehl bleibt dort", () => {
  const k = claraDannEsc();
  k.fokus(0).doCommand("cmd_deleteMessage");
  assert.deepEqual([k.an, k.geloescht], [[["Karte", "cmd_deleteMessage", "anna"]], []]);
});

test("Eigenes Fenster ohne Rahmen: ist die geöffnete Mail weg, löscht das Kürzel nichts, auch nicht die Karte mit dem Fokus", () => {
  for (const weg of [karte => karte.remove(), karte => { karte.__mcGone = true; }]) {
    const k = claraDannEsc();
    weg(k.karten[0]);
    assert.equal(k.fokus(2).isCommandEnabled("cmd_deleteMessage"), false);
    for (const befehl of WEG) k.fokus(2).doCommand(befehl);
    assert.deepEqual([k.an, k.geloescht], [[], []]);
  }
});

test("Eigenes Fenster ohne Rahmen: zeigt das Fenster noch eine andere als die geöffnete Mail, löscht weder Kürzel noch Knopf etwas", () => {
  const k = claraDannEsc();
  k.conv.selectedHdr = k.karten[1].__mcHdr;
  for (const ziel of [k.fokus(2), k.cc]) {
    assert.equal(ziel.isCommandEnabled("cmd_deleteMessage"), false);
    ziel.doCommand("cmd_deleteMessage");
  }
  assert.deepEqual([k.an, k.geloescht], [[], []]);
});

test("Eigenes Fenster: umrandete Karte gelöscht – ein zweites Löschen mit Fokus in einer anderen Karte trifft nichts", () => {
  const k = konversation({ eigenesFenster: true });
  k.conv.select(k.karten[1]);
  k.karten[1].remove();
  k.conv.gesperrt = true; // (so lässt dropCard es zurück)
  k.fokus(2).doCommand("cmd_deleteMessage");
  k.fokus(2).doCommand("cmd_markAsFlagged");
  assert.deepEqual([k.an, k.geloescht], [[], []]);
});

// Leseansicht: Klick in Karte clara, Esc: kein Rahmen, Fokus noch in clara; gewählt sind die Mails liste
function leseansichtDannEsc(liste) {
  const k = konversation({ liste });
  k.conv.select(k.karten[2]);
  k.taste("Escape", 2);
  assert.equal(k.umrandet(), "");
  return k;
}
const ALLE = [...WEG, "cmd_markAsNotJunk", "cmd_markAsFlagged", "cmd_tag1", "cmd_toggleTag", "cmd_markAsUnread", "cmd_copyMessage"];

// (mehrere gewählte Mails: zugeklappter Faden; der Verteiler hier nennt die erste)
test("Leseansicht: nach Klick in eine Karte und Esc treffen Spam, Stern, Schlagwort und die übrigen Mailbefehle die Auswahl der Liste, nicht die Karte mit dem Fokus", () => {
  for (const liste of [[1], [1, 0, 2]]) {
    const k = leseansichtDannEsc(liste);
    for (const befehl of ALLE) k.fokus(2).doCommand(befehl, "ziel");
    assert.deepEqual([k.an, k.geloescht], [ALLE.map(befehl => ["Liste", befehl, "ben", "ziel"]), []]);
  }
});

test("Leseansicht ohne Rahmen: ob ein Befehl frei ist, sagt die Liste; ohne gewählte Mail trifft er auch die Karte mit dem Fokus nicht", () => {
  const k = leseansichtDannEsc([1]);
  k.frei.Liste = false;
  assert.equal(k.fokus(2).isCommandEnabled("cmd_markAsJunk"), false);
  Object.assign(k.frei, { Liste: true, Karte: false });
  assert.equal(k.fokus(2).isCommandEnabled("cmd_markAsJunk"), true);
  const leer = leseansichtDannEsc([]);
  leer.fokus(2).doCommand("cmd_markAsJunk");
  assert.deepEqual(leer.an.filter(a => a[0] == "Karte"), []);
});

test("Leseansicht ohne Rahmen: Fokus in der Karte der gewählten Mail – der Befehl bleibt dort", () => {
  const k = leseansichtDannEsc([1]);
  k.fokus(1).doCommand("cmd_markAsJunk");
  assert.deepEqual(k.an, [["Karte", "cmd_markAsJunk", "ben"]]);
});

test("Leseansicht: umrandete Karte gelöscht – Löschen und Spam treffen nichts, der Stern die Mail der Liste", () => {
  const k = konversation();
  k.conv.select(k.karten[0]);
  k.karten[0].remove();
  k.conv.gesperrt = true; // (so lässt dropCard es zurück)
  for (const befehl of [...WEG, "cmd_markAsFlagged"]) k.fokus(2).doCommand(befehl);
  assert.deepEqual([k.an, k.geloescht], [[["Liste", "cmd_markAsFlagged", "ben"]], []]);
});

test("Leseansicht: Stapel der Mehrfachauswahl und offenes Kontextmenü der Liste bleiben bei Thunderbird", () => {
  const stapel = leseansichtDannEsc([1, 0, 2]), menue = leseansichtDannEsc([1]);
  stapel.conv.box.classList.add("mc-stack");
  menue.conv.menuOpen = true;
  for (const k of [stapel, menue]) {
    k.fokus(2).doCommand("cmd_markAsJunk");
    assert.deepEqual(k.an, [["Karte", "cmd_markAsJunk", "clara"]]);
  }
});

test("Fokus in der umrandeten Karte selbst: der Befehl bleibt bei ihrer Ansicht und trifft sie", () => {
  for (const eigenesFenster of [false, true]) {
    const k = konversation({ eigenesFenster });
    annaDannBen(k);
    k.fokus(1).doCommand("cmd_deleteMessage");
    assert.deepEqual([k.an, k.geloescht], [[["Karte", "cmd_deleteMessage", "ben"]], []]);
  }
});

test("Leseansicht: umrandete Karte ist nicht (allein) die Mail der Liste – Löschen trifft nur sie, auch mit Fokus in einer anderen", () => {
  for (const liste of [[0], [2], [0, 1, 2]]) {
    const k = konversation({ liste });
    annaDannBen(k).doCommand("cmd_deleteMessage");
    assert.deepEqual([k.an, k.geloescht], [[], ["ben"]]);
  }
});

test("Befehle, die keiner Karte gelten (Suchen, Zoom), bleiben in der Ansicht mit dem Fokus", () => {
  for (const eigenesFenster of [false, true]) {
    const k = konversation({ eigenesFenster });
    annaDannBen(k).doCommand("cmd_find");
    assert.deepEqual(k.an, [["Karte", "cmd_find", "anna"]]);
  }
});
