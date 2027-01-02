// Ordner per Ziehen umsortieren (folderReorder): Linie an der Zeile, Zeit bis zum Umsortieren, Wahl danach, gezogenes
// Abbild und Reihenfolge nach dem Zurücksetzen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const PREF = "extensions.mailcards.foldersOrdered", NONE = 0xffffffff;

// Konto k1 mit Ordnern in gezeichneter Folge, jede Zeile 20 px hoch ab 0; Ablegen im oberen Viertel = davor
function aufbau(namen = ["Inbox", "Alpha", "Beta", "Gamma"]) {
  const x = lade();
  x.context.log = () => {};
  const server = { key: "k1" }, ordner = new Map();
  const konto = { isServer: true, server, URI: "k1://", get descendants() { return [...ordner.values()]; } };
  server.rootFolder = konto;
  const neuerOrdner = n => {
    const f = { URI: `k1://${n}`, abbreviatedName: n, name: n, server, parent: konto, userSortOrder: NONE, isAncestorOf: () => false, QueryInterface: () => f };
    ordner.set(f.URI, f);
    return f;
  };
  x.context.Ci = { nsIMsgFolder: { NO_SORT_VALUE: NONE } };
  x.context.T = { folderLookup: { getFolderForURL: u => ordner.get(u) || null }, accounts: { getIncomingServer: () => server } };
  vm.runInContext("MailServices = T", x.context);
  x.context.ChromeUtils.importESModule = () => ({ FolderUtils: { folderNameCollator: { compare: (a, b) => a.localeCompare(b, "en") } } });
  const win = fenster(), d = win.document;
  const zeilen = namen.map((n, i) => {
    const li = el(d, "li", { is: "folder-tree-row" }, el(d, "div.container"));
    Object.assign(li, { uri: neuerOrdner(n).URI, modeName: "all", folderSortOrder: i });
    li.rect = { top: i * 20, left: 10, width: 200, height: 20 };
    li.querySelector(".container").rect = li.rect;
    li.style.order = String(i + 1);
    return li;
  });
  const liste = el(d, "ul", {}, ...zeilen);
  const kontoZeile = el(d, "li", { "data-server-type": "imap", "data-server-key": "k1" }, liste);
  const tree = el(d, "ul#folderTree", {}, el(d, "li", { "data-mode": "all" }, el(d, "ul", {}, kontoZeile)));
  d.body.append(tree);
  Object.defineProperties(tree, { rows: { get: () => zeilen }, selectedRow: { get: () => zeilen[tree.selectedIndex] } });
  Object.assign(tree, { selectedIndex: -1, selection: new Map() });
  const gesetzt = [];
  win.folderPane = { _calculateElementPosition: r => ({ targetCenter: r.rect.top + 10, quarterOfHeight: 5 }), _timedExpand() {}, _clearCollapseTimer() {}, _clearDropTarget() {},
    _clearDragTarget() {}, _autoExpandedRows: [], _dropIndicator: { hidden: true }, setOrderToRowInAllModes: (f, o) => gesetzt.push([f.name, o]) };
  let aufgefrischt = 0;
  const aus = x.folderReorder = x.context.folderReorder(win, tree, () => aufgefrischt++);
  const daten = (quelle, mehr = {}) => ({ mozItemCount: 1, dropEffect: "move", mozTypesAt: () => ["text/x-moz-folder"], mozGetDataAt: () => ordner.get(`k1://${quelle}`), ...mehr });
  const zeile = n => zeilen.find(z => z.uri == `k1://${n}`);
  const ziehe = (typ, quelle, ziel, y, mehr) => zeile(ziel).feuere(typ, { dataTransfer: daten(quelle, mehr), clientY: y, clientX: 30 });
  const linie = () => zeilen.filter(z => z.hasAttribute("mc-drop")).map(z => [ordner.get(z.uri).name, z.getAttribute("mc-drop")]);
  return { x, win, tree, zeilen, zeile, liste, ordner, gesetzt, ziehe, linie, aus, aufgefrischt: () => aufgefrischt };
}

test("Umsortieren: Linie über oder unter der Zeile, immer nur eine; Zeilenmitte und eigener Platz ohne Linie", () => {
  const a = aufbau();
  a.ziehe("dragover", "Gamma", "Alpha", 21);
  assert.deepEqual(a.linie(), [["Alpha", "before"]]);
  a.ziehe("dragover", "Inbox", "Beta", 59);
  assert.deepEqual(a.linie(), [["Beta", "after"]]);
  a.ziehe("dragover", "Inbox", "Beta", 50); // Mitte: in den Ordner, Sache von Thunderbird
  assert.deepEqual(a.linie(), []);
  a.ziehe("dragover", "Inbox", "Beta", 59);
  const ev = a.ziehe("dragover", "Alpha", "Inbox", 19); // steht schon dort
  assert.deepEqual(a.linie(), []);
  assert.equal(ev.dataTransfer.dropEffect, "none");
});

test("Umsortieren: nach dem Loslassen steht die Linie 150 ms, dann Folge, Auffrischen und Wahl", async () => {
  const a = aufbau();
  a.ziehe("dragover", "Gamma", "Alpha", 21);
  a.ziehe("drop", "Gamma", "Alpha", 21);
  a.zeile("Gamma").feuere("dragend");
  a.tree.feuere("dragleave", { relatedTarget: null });
  assert.deepEqual(a.linie(), [["Alpha", "before"]], "Linie bleibt bis zum Umsortieren");
  a.win.weiter(149);
  assert.deepEqual(a.gesetzt, []);
  let klassen = 0;
  a.tree.updateRowClasses = () => klassen++;
  a.win.weiter(1);
  assert.deepEqual(a.linie(), []);
  assert.deepEqual(a.gesetzt, [["Inbox", 100], ["Gamma", 200], ["Alpha", 300], ["Beta", 400]]);
  assert.equal(a.ordner.get("k1://Gamma").userSortOrder, 200);
  assert.equal(a.x.prefs.get(PREF), "k1");
  assert.equal(a.aufgefrischt(), 1);
  assert.ok(a.tree.selectedRow === a.zeile("Gamma"));
  await Promise.resolve();
  assert.equal(klassen, 1, "Markierung erneuert, wenn die Liste sie der Zeile genommen hat");
});

test("Umsortieren: Ziehen abgebrochen oder Liste verlassen nimmt die Linie weg, innerhalb der Liste nicht", () => {
  const a = aufbau();
  a.ziehe("dragover", "Gamma", "Alpha", 21);
  a.zeile("Alpha").feuere("dragleave", { relatedTarget: a.zeile("Beta") });
  assert.deepEqual(a.linie(), [["Alpha", "before"]]);
  a.zeile("Alpha").feuere("dragleave", { relatedTarget: a.win.document.body });
  assert.deepEqual(a.linie(), []);
  a.ziehe("dragover", "Gamma", "Alpha", 21);
  a.zeile("Gamma").feuere("dragend");
  assert.deepEqual(a.linie(), []);
  // am eigenen Platz losgelassen: nichts geändert
  a.ziehe("drop", "Alpha", "Inbox", 19);
  a.win.weiter(500);
  assert.deepEqual(a.gesetzt, []);
});

test("Umsortieren: sortiert Thunderbird selbst (Konten, Regeln), folgt unsere Linie seiner", () => {
  const a = aufbau(), fremd = { mozTypesAt: () => ["text/x-moz-anderes"] };
  a.ziehe("dragover", "Inbox", "Beta", 41, fremd);
  assert.deepEqual(a.linie(), []);
  a.win.folderPane._dropIndicator.hidden = false;
  a.ziehe("dragover", "Inbox", "Beta", 41, fremd);
  assert.deepEqual(a.linie(), [["Beta", "before"]]);
  a.ziehe("dragover", "Inbox", "Beta", 55, fremd);
  assert.deepEqual(a.linie(), [["Beta", "after"]]);
  a.win.folderPane._dropIndicator.hidden = true;
  a.ziehe("dragover", "Inbox", "Beta", 55, fremd);
  assert.deepEqual(a.linie(), []);
});

test("Umsortieren: gezogenes Abbild ist die Zeile allein, nur für einen einzelnen Ordner", () => {
  const a = aufbau(), bilder = [];
  const mehr = { setDragImage: (...b) => bilder.push(b) };
  a.ziehe("dragstart", "Beta", "Beta", 47, mehr);
  assert.deepEqual(bilder.map(([, x, y]) => [x, y]), [[20, 7]]);
  assert.ok(bilder[0][0] === a.zeile("Beta").querySelector(".container"));
  assert.equal(a.zeile("Beta").hasAttribute("mc-drag-image"), true);
  a.win.weiter(0);
  assert.equal(a.zeile("Beta").hasAttribute("mc-drag-image"), false);
  a.ziehe("dragstart", "Beta", "Beta", 47, { ...mehr, mozItemCount: 2 });
  a.ziehe("dragstart", "Beta", "Beta", 47, { ...mehr, mozTypesAt: () => ["text/x-moz-message"] });
  assert.equal(bilder.length, 1);
});

test("Zurücksetzen: gleich eingereihte Ordner stehen wieder nach ihrem Namen, das Konto gilt nicht mehr als umsortiert", () => {
  const a = aufbau(["Inbox", "Sent Messages", "Sent", "Archiv"]);
  a.x.prefs.set(PREF, "k1");
  ["Inbox", "Sent Messages", "Sent", "Archiv"].forEach((n, i) => (a.zeile(n).folderSortOrder = [0, 2, 2, 9][i]));
  a.win.rufe({ type: "folder-sort-order-restored" }, false);
  assert.deepEqual(a.liste.children.map(z => a.ordner.get(z.uri).name), ["Inbox", "Sent", "Sent Messages", "Archiv"]);
  assert.equal(a.x.prefs.get(PREF), "");
  assert.equal(a.aufgefrischt(), 1);
});

test("Zurücksetzen: ein Konto mit weiter gesetzten Plätzen bleibt, wie es ist", () => {
  const a = aufbau(["Inbox", "Sent Messages", "Sent"]);
  a.x.prefs.set(PREF, "k1");
  a.ordner.get("k1://Sent").userSortOrder = 200;
  a.zeilen.forEach(z => (z.folderSortOrder = 2));
  a.win.rufe({ type: "folder-sort-order-restored" }, false);
  assert.deepEqual(a.liste.children.map(z => a.ordner.get(z.uri).name), ["Inbox", "Sent Messages", "Sent"]);
  assert.equal(a.x.prefs.get(PREF), "k1");
});

test("Umsortieren: Abschalten während der 150 ms sortiert nicht mehr um und hinterlässt nichts", () => {
  const a = aufbau();
  a.ziehe("drop", "Gamma", "Alpha", 21);
  a.aus();
  a.win.weiter(500);
  assert.deepEqual([a.gesetzt, a.linie()], [[], []]);
  assert.equal(a.tree.zahlHoerer() + a.win.zahlHoerer(), 0);
});
