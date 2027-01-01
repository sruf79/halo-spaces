// Mail: Ordner per Ziehen umsortieren – Ereignisse an der Ordnerliste (folderReorder in extension/api/mailliste.js). Die neue
// Folge selbst (folderMoved, folderPlace) prüft ordnerliste.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const PREF = "extensions.mailcards.foldersOrdered";
const NONE = 0xffffffff;

// Konto „k1“ mit vier Ordnern; jede Zeile 40 px hoch, Viertel 10 px: oberes Viertel = davor, unteres = danach
function aufbau({ prefs = {}, versteckt = [], unter = false } = {}) {
  const { context, prefs: store } = lade({ prefs });
  const bau = context.folderReorder;
  context.Ci.nsIMsgFolder.NO_SORT_VALUE = NONE;
  const server = { key: "k1" }, wurzel = { isServer: true, server, URI: "k1" };
  const ordner = new Map(), zeilen = [];
  const klassen = (...k) => {
    const s = new Set(k);
    return { contains: x => s.has(x), add: x => s.add(x), delete: x => s.delete(x) };
  };
  const zeile = (name, order, mehr = {}) => {
    const attr = new Map(versteckt.includes(name) ? [["data-mc-hide", ""]] : []);
    const li = {
      name, localName: "li", uri: `k1/${name}`, modeName: "all", style: { order: String(order) }, classList: klassen(), ...mehr,
      hasAttribute: a => attr.has(a), setAttribute: (a, v) => attr.set(a, v), removeAttribute: a => attr.delete(a), getAttribute: a => attr.get(a),
      querySelector: () => null,
      closest: s => (s == "li" ? li : s.startsWith("li[data-server-type]") ? konto : null),
    };
    const f = { name, URI: li.uri, server, parent: wurzel, isServer: false, userSortOrder: NONE, isAncestorOf: () => false, QueryInterface: () => f };
    ordner.set(li.uri, f);
    return li;
  };
  const konto = { querySelector: () => ({ children: zeilen }) };
  zeilen.push(zeile("A", 10), zeile("B", 20), zeile("C", 30), zeile("D", 40));
  const kind = unter ? zeile("Kind", 0) : null;
  context.MailServices = {
    folderLookup: { getFolderForURL: u => ordner.get(u) || null }, accounts: { getIncomingServer: () => null },
  };
  const hoerer = {}, fensterHoerer = {}, rufe = [];
  const merke = ziel => ({
    addEventListener: (t, fn, c = false) => (ziel[`${t}${c ? "!" : ""}`] = fn),
    removeEventListener: (t, fn, c = false) => ziel[`${t}${c ? "!" : ""}`] === fn && delete ziel[`${t}${c ? "!" : ""}`],
  });
  const tree = {
    ...merke(hoerer), rows: [...zeilen], selectedIndex: -1, selection: new Map(), contains: el => zeilen.includes(el),
    get selectedRow() {
      return this.rows[this.selectedIndex];
    },
    updateRowClasses: () => rufe.push("klassen"),
  };
  let spaeter = [];
  const win = {
    ...merke(fensterHoerer),
    setTimeout: (fn, ms) => spaeter.push({ fn, ms }),
    clearTimeout: id => id && spaeter[id - 1] && (spaeter[id - 1].fn = () => {}),
    folderPane: {
      _calculateElementPosition: row => ({ targetCenter: zeilen.indexOf(row) * 40 + 20, quarterOfHeight: 10 }),
      _timedExpand() {}, _clearCollapseTimer() {}, _clearDropTarget() {}, _clearDragTarget() {}, _autoExpandedRows: [1],
      _dropIndicator: { hidden: true }, setOrderToRowInAllModes: (f, o) => rufe.push(`${f.name}=${o}`),
    },
  };
  const aus = bau(win, tree, () => rufe.push("neu"));
  const ereignis = (was, ziel, y, mehr = {}) => {
    const f = ordner.get(`k1/${was}`);
    const ev = {
      target: ziel, clientY: y, gestoppt: 0, preventDefault: () => ev.gestoppt++, stopPropagation: () => ev.gestoppt++,
      dataTransfer: { mozItemCount: 1, dropEffect: "move", mozTypesAt: () => ["text/x-moz-folder"], mozGetDataAt: () => f, ...mehr },
    };
    return ev;
  };
  const feuer = (typ, ...a) => {
    const ev = ereignis(...a);
    hoerer[typ](ev);
    return ev;
  };
  return {
    zeilen: Object.fromEntries(zeilen.map(z => [z.name, z])), kind, ordner, tree, win, rufe, store, hoerer, fensterHoerer, aus, feuer, context, wurzel,
    weiter: () => {
      const jetzt = spaeter;
      spaeter = [];
      jetzt.forEach(t => t.fn());
    },
    marken: () => zeilen.filter(z => z.hasAttribute("mc-drop")).map(z => `${z.name}:${z.getAttribute("mc-drop")}`),
  };
}

test("Ordner ziehen: unter einer aufgeklappten Zeile mit Unterordnern gibt es kein „danach“, zugeklappt schon", () => {
  const a = aufbau();
  a.zeilen.B.classList.add("children");
  assert.equal(a.feuer("dragover!", "D", a.zeilen.B, 78).gestoppt, 0);
  a.zeilen.B.classList.add("collapsed");
  a.feuer("dragover!", "D", a.zeilen.B, 78);
  assert.deepEqual(a.marken(), ["B:after"]);
});

test("Ordner ziehen: das Konto steht nur einmal in der Einstellung, andere bleiben", () => {
  const a = aufbau({ prefs: { [PREF]: "k9,k1" } });
  a.feuer("drop!", "D", a.zeilen.B, 42);
  a.weiter();
  assert.equal(a.store.get(PREF), "k9,k1");
});

test("Ordner ziehen: ausgeblendete Nachbarn zählen nicht als Änderung, behalten aber einen Platz", () => {
  const a = aufbau({ versteckt: ["B"] });
  assert.equal(a.feuer("dragover!", "C", a.zeilen.A, 38).dataTransfer.dropEffect, "none"); // dazwischen nur B
  a.feuer("drop!", "D", a.zeilen.A, 38);
  a.weiter();
  assert.deepEqual(a.rufe.slice(0, 4), ["A=100", "D=200", "B=300", "C=400"]);
});

test("Ordner ziehen: „Starred“ ist nicht ziehbar und bleibt oben; darunter abgelegt steht der Ordner an erster Stelle", () => {
  const a = aufbau();
  a.zeilen.A.setAttribute("data-mc-starred-account", "");
  assert.equal(a.feuer("dragstart!", "A", a.zeilen.A, 20).gestoppt, 2);
  assert.equal(a.feuer("dragstart!", "B", a.zeilen.B, 60).gestoppt, 0);
  a.tree.selection = new Map([[a.zeilen.A, a.zeilen.A], [a.zeilen.B, a.zeilen.B]]);
  assert.equal(a.feuer("dragstart!", "B", a.zeilen.B, 60).gestoppt, 2); // mitgewählt
  assert.equal(a.feuer("dragover!", "D", a.zeilen.A, 2).dataTransfer.dropEffect, "none");
  a.feuer("drop!", "D", a.zeilen.A, 38);
  a.weiter();
  assert.deepEqual(a.rufe.slice(0, 4), ["D=100", "B=200", "C=300", "neu"]);
});

test("Ordner ziehen: Zurücksetzen behält nur Konten, in denen noch ein Ordner der obersten Ebene einen eigenen Platz hat", () => {
  const a = aufbau({ prefs: { [PREF]: "k1,k2,k3,k4" } });
  const oben = { isServer: true };
  const gmail = { name: "[Gmail]", parent: oben }, normal = { name: "Projekte", parent: oben };
  const konten = {
    k1: [{ userSortOrder: 100, parent: oben }],
    k2: [{ userSortOrder: NONE, parent: oben }],
    k3: [{ userSortOrder: 100, parent: gmail }], // steht aufgelöst zwischen den Labels
    k4: [{ userSortOrder: 100, parent: normal }], // echter Unterordner
  };
  a.context.MailServices.accounts.getIncomingServer = k => ({ rootFolder: { descendants: konten[k] } });
  a.tree.querySelector = () => null;
  a.fensterHoerer["folder-sort-order-restored"]();
  assert.equal(a.store.get(PREF), "k1,k3");
  assert.deepEqual(a.rufe, ["neu"]);
});
