// Mail: Seitenleiste – Wege, auf denen Ordner, Konten oder geplante Mails aus der Ordnerliste verschwinden oder die eigene
// Reihenfolge verloren geht (localIsEmpty und countScheduled in extension/api/mailkarten.js, folderReorder und folderMoved in
// extension/api/mailliste.js, accountReorder in extension/api/einstellseiten.js). Alle Ordner und Konten sind erfunden
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const flach = x => JSON.parse(JSON.stringify(x));

// ---- „On My Mac“: ausgeblendet, solange dort nichts liegt ----

const F = { Trash: 0x100, Queue: 0x800, Virtual: 0x20, Drafts: 0x400 };

function lokal(...ordner) {
  const { CardEnhancer, context } = lade();
  context.Ci.nsMsgFolderFlags = F;
  const server = {};
  context.MailServices = { accounts: { localFoldersServer: server } };
  const wurzel = { isServer: true };
  wurzel.subFolders = ordner.map(o => ({
    flags: 0, mails: 0, hasSubFolders: false, parent: wurzel, server, ...o,
    getFlag(f) { return !!(this.flags & f); }, getTotalMessages() { return this.mails; },
  }));
  return CardEnhancer.prototype.localIsEmpty.call(Object.create(CardEnhancer.prototype), wurzel);
}
const PAPIERKORB = { name: "Trash", flags: F.Trash }, AUSGANG = { name: "Unsent Messages", flags: F.Queue };

test("„On My Mac“: nur leere Standardordner blendet aus; Mails, Unterordner und eine noch unbekannte Anzahl nicht", () => {
  assert.equal(lokal(PAPIERKORB, AUSGANG), true);
  assert.equal(lokal(PAPIERKORB, AUSGANG, { name: "halo.spaces starred", flags: F.Virtual, mails: 7 }), true, "eigener Suchordner zählt nicht");
  assert.equal(lokal(PAPIERKORB, AUSGANG, { name: "Projekte", mails: 1 }), false);
  assert.equal(lokal(PAPIERKORB, AUSGANG, { name: "Projekte", hasSubFolders: true }), false);
  assert.equal(lokal(PAPIERKORB, AUSGANG, { name: "Projekte", mails: -1 }), false, "Anzahl noch nicht gelesen");
  assert.equal(lokal(PAPIERKORB, AUSGANG, { name: "halo.spaces starred", mails: 1 }), false, "echter Ordner mit demselben Namen");
});

test("„On My Mac“: ein eben angelegter, noch leerer eigener Ordner bleibt sichtbar", () => {
  assert.equal(lokal(PAPIERKORB, AUSGANG, { name: "Projekte" }), false);
});

test("„On My Mac“: eine gespeicherte Suche ohne Treffer bleibt sichtbar", () => {
  assert.equal(lokal(PAPIERKORB, AUSGANG, { name: "Rechnungen", flags: F.Virtual }), false);
});

// ---- Ordner umsortieren ----

test("Ordner ziehen: jede mögliche Ablage behält jeden Ordner genau einmal, die übrigen in ihrer Folge", () => {
  const { folderMoved } = lade();
  const alle = ["A", "B", "C", "D", "E"];
  for (const versteckt of [[], ["B"], ["A", "D"]]) {
    for (const von of alle) {
      for (const nach of [null, ...alle]) {
        for (const danach of [false, true]) {
          const neu = folderMoved(alle, von, nach, danach, r => versteckt.includes(r));
          if (neu) {
            const wo = `${von} ${danach ? "nach" : "vor"} ${nach}, versteckt ${versteckt}`;
            assert.deepEqual([...neu].sort(), alle, wo);
            assert.deepEqual([...neu].filter(r => r != von), alle.filter(r => r != von), wo);
          }
        }
      }
    }
  }
});

const PREF = "extensions.mailcards.foldersOrdered";
const NONE = 0xffffffff;

// Konto „k1“ mit drei Ordnern, jede Zeile 40 px hoch (oberes Viertel = davor ablegen)
function ordnerliste({ prefs = {}, server = () => null } = {}) {
  const { context, prefs: store } = lade({ prefs });
  context.Ci.nsIMsgFolder.NO_SORT_VALUE = NONE;
  const ordner = new Map(), wurzel = { isServer: true }, konto1 = { key: "k1" };
  const zeilen = ["A", "B", "C"].map((name, i) => {
    const f = { name, URI: `k1/${name}`, server: konto1, parent: wurzel, userSortOrder: NONE, isAncestorOf: () => false, QueryInterface: () => f };
    ordner.set(f.URI, f);
    const li = {
      name, localName: "li", uri: f.URI, modeName: "all", style: { order: String(10 + i) }, classList: { contains: () => false },
      hasAttribute: () => false, setAttribute() {}, removeAttribute() {}, querySelector: () => null,
      closest: s => (s == "li" ? li : { querySelector: () => ({ children: zeilen }) }),
    };
    return li;
  });
  context.MailServices = { folderLookup: { getFolderForURL: u => ordner.get(u) || null }, accounts: { getIncomingServer: server } };
  const hoerer = {}, warten = [];
  let neu = 0;
  const merke = { addEventListener: (t, fn) => (hoerer[t] = fn), removeEventListener() {} };
  const win = {
    ...merke, setTimeout: fn => warten.push(fn), clearTimeout() {},
    folderPane: {
      _calculateElementPosition: r => ({ targetCenter: zeilen.indexOf(r) * 40 + 20, quarterOfHeight: 10 }),
      _timedExpand() {}, _clearDropTarget() {}, _clearDragTarget() {}, _autoExpandedRows: [], setOrderToRowInAllModes() {},
    },
  };
  const tree = { ...merke, rows: zeilen, selection: new Map(), querySelector: () => null, updateRowClasses() {} };
  context.folderReorder(win, tree, () => neu++);
  return {
    ordner, store, hoerer, neu: () => neu, plaetze: () => [...ordner.values()].map(f => `${f.name}=${f.userSortOrder}`),
    // legt „was“ am oberen Rand von „ziel“ ab
    legeVor: (was, ziel) => hoerer.drop({
      target: zeilen.find(z => z.name == ziel), clientY: zeilen.findIndex(z => z.name == ziel) * 40 + 2, preventDefault() {}, stopPropagation() {},
      dataTransfer: { mozItemCount: 1, dropEffect: "move", mozTypesAt: () => ["text/x-moz-folder"], mozGetDataAt: () => ordner.get(`k1/${was}`) },
    }),
    weiter: () => warten.splice(0).forEach(fn => fn()),
  };
}

test("Ordner ziehen: verschwindet beim Ablegen ein anderer Ordner als der oberste, gilt die neue Folge für die übrigen", () => {
  const l = ordnerliste();
  l.legeVor("C", "A");
  l.ordner.delete("k1/B");
  l.weiter();
  assert.deepEqual(l.plaetze(), ["A=200", "C=100"]);
  assert.equal(l.store.get(PREF), "k1");
  assert.equal(l.neu(), 1);
});

test("Ordner ziehen: verschwindet beim Ablegen der oberste Ordner, bleibt die neue Folge trotzdem gespeichert", () => {
  const l = ordnerliste();
  l.legeVor("C", "B"); // A, C, B
  l.ordner.delete("k1/A");
  l.weiter();
  assert.deepEqual(l.plaetze(), ["B=300", "C=200"]);
  assert.equal(l.store.get(PREF), "k1");
  assert.equal(l.neu(), 1);
});

// (k9 = gelöschtes Konto, dessen Schlüssel noch in der Einstellung steht; Thunderbird wirft dann bei getIncomingServer)
test("Ordner zurücksetzen: geht auch, wenn ein früher umsortiertes Konto inzwischen gelöscht ist", () => {
  const l = ordnerliste({
    prefs: { [PREF]: "k9,k1" },
    server: key => {
      if (key == "k9") {
        throw new Error("NS_ERROR_NOT_INITIALIZED");
      }
      return { rootFolder: { descendants: [...l.ordner.values()] } };
    },
  });
  l.hoerer["folder-sort-order-restored"]();
  assert.equal(l.store.get(PREF), "");
  assert.equal(l.neu(), 1);
});

// ---- Konten umsortieren ----

const GEORDNET = "extensions.mailcards.accountsOrdered";

// sichtbar = Konten, die Thunderbird nennt; „l“ = „Lokale Ordner“, auch verborgen (mail.server.….hidden) auffindbar
function konten(sichtbar, prefs = {}) {
  const { context } = lade({ prefs });
  let folge = null;
  context.MailServices = { accounts: {
    accounts: sichtbar.map(key => ({ key })), localFoldersServer: {}, findAccountForServer: () => ({ key: "l" }),
    reorderAccounts: k => (folge = [...k]),
  } };
  const h = {};
  context.accountReorder({ addEventListener: (t, fn) => (h[t] = fn) }, z => z, z => z.key);
  const ereignis = (key, y) => ({ clientY: y, stopPropagation() {}, preventDefault() {},
    target: { key, getBoundingClientRect: () => ({ top: 0, height: 20 }), setAttribute() {}, removeAttribute() {} } });
  return (von, nach, danach) => {
    folge = null;
    h.dragstart(ereignis(von, 0));
    h.drop(ereignis(nach, danach ? 15 : 5));
    return folge && flach(folge);
  };
}

test("Konten ziehen: bei jeder Ablage nennt die neue Reihenfolge jedes Konto genau einmal", () => {
  const alle = ["a", "b", "c", "l"];
  for (const prefs of [{}, { [GEORDNET]: true }]) {
    for (const von of ["a", "b", "c"]) {
      for (const nach of alle.filter(k => k != von)) {
        for (const danach of [false, true]) {
          assert.deepEqual(konten(alle, prefs)(von, nach, danach).sort(), alle, `${von} ${danach ? "nach" : "vor"} ${nach}`);
        }
      }
    }
  }
});

test("Konten ziehen: sind „Lokale Ordner“ in Thunderbird verborgen, fehlt beim ersten Ziehen kein Konto", () => {
  const folge = konten(["a", "b", "c"])("a", "b", true);
  // nur die sichtbaren Konten, wie Thunderbirds Kontoeinstellungen (AccountManager.js, „ordered“)
  assert.deepEqual(folge, ["b", "a", "c"]);
});

// ---- Zeile „Send Later“ ----

// ein Entwurfsordner mit einer geplanten Mail, dessen Datenbank beim ersten Zählen noch nicht lesbar ist
async function geplant() {
  const { CardEnhancer, SendLater, context } = lade();
  const warten = [];
  context.setTimeout = fn => warten.push(fn);
  let lesbar = false;
  SendLater.plannedAt = h => h.um;
  SendLater.draftFolders = async () => [{
    URI: "k1/Drafts",
    get msgDatabase() {
      if (!lesbar) {
        throw new Error("noch nicht lesbar");
      }
      return { enumerateMessages: () => [{ um: 1000 }, { um: 0 }] };
    },
  }];
  const ich = Object.assign(Object.create(CardEnhancer.prototype), { scheduledWatchers: new Set() });
  await ich.countScheduled();
  lesbar = true;
  return { ich, warten };
}

test("„Send Later“: war der Entwurfsordner beim Start nicht lesbar, zeigt das nächste Zählen die geplante Mail", async () => {
  const { ich } = await geplant();
  let neu = 0;
  ich.scheduledWatchers.add(() => neu++);
  await ich.countScheduled();
  assert.deepEqual([ich.scheduledCount, neu], [1, 1]);
});

test("„Send Later“: war der Entwurfsordner beim Start nicht lesbar, wird von selbst noch einmal gezählt (wie beim Postausgang)", async () => {
  const { ich, warten } = await geplant();
  for (const fn of warten.splice(0)) {
    await fn();
  }
  await new Promise(fertig => setImmediate(fertig));
  assert.equal(ich.scheduledCount, 1);
  assert.equal(warten.length, 0, "nach dem Erfolg kein weiterer Versuch");
});

test("„Send Later“: bleibt der Entwurfsordner unlesbar, enden die Versuche; nach dem Abbau beginnt keiner", async () => {
  for (const [ende, versuche] of [[false, 6], [true, 0]]) {
    const { CardEnhancer, SendLater, context } = lade();
    const warten = [];
    context.setTimeout = (fn, ms) => warten.push({ fn, ms });
    SendLater.draftFolders = async () => [{ URI: "k1/Drafts", get msgDatabase() { throw new Error("nicht lesbar"); } }];
    const ich = Object.assign(Object.create(CardEnhancer.prototype), { scheduledEnded: ende });
    await ich.countScheduled();
    const abstaende = [];
    while (warten.length && abstaende.length < 20) {
      const { fn, ms } = warten.shift();
      abstaende.push(ms);
      await fn();
    }
    assert.deepEqual(abstaende, [2000, 4000, 8000, 16000, 32000, 64000].slice(0, versuche));
  }
});
