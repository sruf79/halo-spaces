// Wischen auf Karten der Mailliste: die Geste selbst (hookSwipe in extension/api/mailwischen.js) mit einer Attrappe für
// Fenster, Liste, Zeilen und Mails, ohne Thunderbird. Uhr und Zeitgeber laufen von Hand (Rad-Ereignisse alle 16 ms).
// Abgedeckt: welche Mail eine Geste trifft, wenn die Ansicht der Zeile voraus ist; Kapsel und Geste beim Neufüllen der
// Zeilen; Archivieren ohne Rückmeldung; zweiter Wisch, bevor der erste Auftrag entschieden ist
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";

class Stil {
  removeProperty(k) {
    delete this[k];
  }
}

function el(tag) {
  const e = {
    tag, children: [], style: new Stil(), dataset: {}, attrs: {}, l: {}, hidden: false, isConnected: true, parent: null,
    className: "", textContent: "",
    append(...cs) {
      for (const c of cs) {
        c.parent = e;
        c.isConnected = e.isConnected;
        e.children.push(c);
      }
    },
    appendChild(c) {
      e.append(c);
      return c;
    },
    remove() {
      if (e.parent) {
        e.parent.children = e.parent.children.filter(x => x !== e);
        e.parent = null;
      }
      e.isConnected = false;
    },
    setAttribute(k, v) {
      e.attrs[k] = v;
    },
    toggleAttribute(k, an) {
      if (an) {
        e.attrs[k] = "";
      } else {
        delete e.attrs[k];
      }
    },
    addEventListener(t, f) {
      (e.l[t] ??= []).push(f);
    },
    removeEventListener() {},
    contains(x) {
      for (let p = x; p; p = p.parent) {
        if (p === e) {
          return true;
        }
      }
      return false;
    },
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 400, height: 70, right: 400, bottom: 70 }),
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  return e;
}

// Aufbau: Mails (Namen) in der Ansicht, so viele Zeilen wie Mails, alle gefüllt
function aufbau(namen, { ziel = "trash", prefs: mehr = {}, kartenBreite = 384 } = {}) {
  const prefs = { "extensions.mailcards.discardTo": ziel, ...mehr };
  const { context } = lade({ prefs });
  // Protokoll abgefangen
  const protokoll = [];
  context.log = (...teile) => protokoll.push(teile.map(String));
  const geloescht = [], gelesen = [], fehler = [], archivierer = [], rueckfragen = [];
  const imOrdner = new Set();
  const folder = {
    URI: "imap://x/INBOX", canDeleteMessages: true,
    deleteMessages: list => geloescht.push(...list.map(h => h.name)),
    markMessagesRead: list => gelesen.push(...list.map(h => h.name)),
    isSpecialFolder: () => false,
    msgDatabase: { containsKey: k => imOrdner.has(k) },
  };
  let naechster = 1;
  const mails = new Map();
  const mail = name => {
    if (!mails.has(name)) {
      const h = { name, messageKey: naechster++, folder, isRead: false };
      mails.set(name, h);
      imOrdner.add(h.messageKey);
    }
    return mails.get(name);
  };
  const ansicht = { liste: namen.map(mail) };
  const view = {
    getMsgHdrAt(i) {
      const h = ansicht.liste[i];
      if (!h) {
        throw new Error("NS_MSG_INVALID_DBVIEW_INDEX");
      }
      return h;
    },
    getCollapsedMsgHdrsAt(i) {
      return [view.getMsgHdrAt(i)];
    },
  };
  // Uhr und Zeitgeber
  let uhr = 1000, nr = 0;
  const zeitgeber = new Map();
  const setTimeout = (fn, ms = 0) => {
    zeitgeber.set(++nr, { at: uhr + ms, fn });
    return nr;
  };
  const clearTimeout = id => zeitgeber.delete(id);
  const tree = el("tree");
  const zeilen = [];
  tree.clientWidth = 400;
  tree.clientHeight = 700;
  tree.selectedIndices = [];
  tree.querySelectorAll = sel => (sel.includes("thread-card") ? zeilen.filter(z => z.isConnected) : []);
  const neueZeile = i => {
    const row = el("tr");
    const karte = el("div");
    row.append(karte);
    row.parent = tree;
    row._index = i;
    row.karte = karte;
    row.classList = { contains: () => false };
    row.dataset.properties = "";
    row.querySelector = s => (s == ".card-container" ? karte : null);
    row.getBoundingClientRect = () => ({ top: row._index * 70, left: 0, width: 400, height: 70, right: 400, bottom: row._index * 70 + 70 });
    karte.getBoundingClientRect = () => ({ top: row._index * 70 + 4, left: 8, width: kartenBreite, height: 62, right: 8 + kartenBreite, bottom: row._index * 70 + 66 });
    zeilen.push(row);
    return row;
  };
  namen.forEach((_, i) => neueZeile(i));
  const doc = { createElementNS: (ns, tag) => el(tag), documentElement: {} };
  // Hörer an Fenster (Liste) und Hauptfenster: Art → [Funktion, Optionen]
  const hoerer = () => {
    const l = {};
    return {
      l,
      addEventListener(t, f, o) {
        (l[t] ??= []).push([f, o]);
      },
      removeEventListener(t, f) {
        l[t] = (l[t] ?? []).filter(([g]) => g !== f);
      },
    };
  };
  const haupt = { msgWindow: null, ...hoerer() };
  const win = {
    threadTree: tree, document: doc, gDBView: view,
    performance: { now: () => uhr },
    setTimeout, clearTimeout,
    requestAnimationFrame: fn => setTimeout(fn, 16), cancelAnimationFrame: clearTimeout,
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    ...hoerer(),
    browsingContext: { topChromeWindow: haupt },
  };
  class Archiver {
    static canArchive() {
      return true;
    }
    constructor() {
      archivierer.push(this);
    }
    archiveMessages(hdrs) {
      this.hdrs = hdrs;
      return Promise.resolve(); // oncomplete kommt nur, wenn der Test es ruft
    }
  }
  context.ChromeUtils.importESModule = name => (/MailUtils/.test(name) ? { MailUtils: { confirmDelete: () => rueckfragen.push(1) > 0 } } : { MessageArchiver: Archiver });
  const enh = vm.runInContext("new EnhancerMailwischen()", context);
  enh.addWinRestorer = () => {};
  enh.showArchiveError = (top, e) => {
    fehler.push(String(e));
    return Promise.resolve();
  };
  enh.hookSwipe(win);
  const fuellen = () => {
    for (const row of zeilen) {
      if (row.isConnected) {
        win.__mcWischen.gefuellt(row);
      }
    }
  };
  const ruhe = () => new Promise(res => setImmediate(res));
  // Uhr vorstellen, fällige Zeitgeber der Reihe nach
  const warte = async ms => {
    const ende = uhr + ms;
    for (;;) {
      await ruhe();
      const faellig = [...zeitgeber].filter(([, z]) => z.at <= ende).sort((a, b) => a[1].at - b[1].at)[0];
      if (!faellig) {
        break;
      }
      zeitgeber.delete(faellig[0]);
      uhr = Math.max(uhr, faellig[1].at);
      faellig[1].fn();
    }
    uhr = ende;
    await ruhe();
  };
  const rad = row => tree.l.wheel[0]({
    deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, shiftKey: false, preventDefault() {},
    target: { closest: () => row },
  });
  // Wischen auf einer Zeile: Schritte (deltaX, positiv = nach links) alle 16 ms; danach lassen (pause = Pause in ms)
  const wische = async (row, schritte, pause = 0) => {
    for (const dx of schritte) {
      tree.l.wheel[0]({
        deltaX: dx, deltaY: 0, deltaMode: 0, ctrlKey: false, shiftKey: false, preventDefault() {},
        target: { closest: () => row },
      });
      await warte(16);
    }
    if (pause) {
      await warte(pause);
    }
  };
  // ein Rad-Ereignis mit beiden Richtungen
  const rad2 = (row, dx, dy) => tree.l.wheel[0]({
    deltaX: dx, deltaY: dy, deltaMode: 0, ctrlKey: false, shiftKey: false, preventDefault() {},
    target: { closest: () => row },
  });
  const ganz = Array(10).fill(40); // 400 px nach links, über die volle Schwelle
  const rahmen = () => tree.children.filter(c => c.className == "mc-wisch");
  const kapsel = () => rahmen()[0]?.children[0]?.children[0]?.children[0];
  return { win, haupt, tree, zeilen, ansicht, mail, imOrdner, geloescht, gelesen, fehler, archivierer, rueckfragen, protokoll, fuellen, warte, wische, rad, rad2, ganz, rahmen, kapsel };
}

test("Wischen (Geste): ist die Ansicht der Zeile voraus (neue Mail, Zeile noch nicht neu gefüllt), trifft die Geste nie die unsichtbare Mail", async () => {
  const a = aufbau(["M", "K"]);
  // NEU kommt oben in die Ansicht, Thunderbird füllt die Zeilen erst im nächsten Bild: Zeile 0 zeigt noch M
  a.ansicht.liste.unshift(a.mail("NEU"));
  await a.wische(a.zeilen[0], a.ganz, 400);
  assert.ok(!a.geloescht.includes("NEU"), `gelöscht: ${a.geloescht}`);
  assert.deepEqual(a.geloescht, []);
  // nach dem Neufüllen gilt die Geste der Mail, die die Zeile jetzt zeigt
  a.fuellen();
  await a.warte(500);
  await a.wische(a.zeilen[1], a.ganz, 400);
  assert.deepEqual(a.geloescht, ["M"]);
});

test("Wischen (Geste): wird die Zeile zwischen erstem Rad-Ereignis und Beginn neu gefüllt, beginnt der Weg neu", async () => {
  const a = aufbau(["M", "K"]);
  await a.wische(a.zeilen[0], [4]); // noch unter 8 px
  a.ansicht.liste.unshift(a.mail("NEU"));
  a.fuellen(); // Zeile 0 zeigt jetzt NEU
  await a.wische(a.zeilen[0], a.ganz, 400);
  assert.deepEqual(a.geloescht, ["NEU"]); // die sichtbare Mail, nie M über den alten Weg
});

test("Wischen (Geste): fällt über der gewischten Mail eine weg, wandert die Kapsel mit der Mail eine Zeile hinauf", async () => {
  const a = aufbau(["A", "M", "K"]);
  const [r0, r1, r2] = a.zeilen;
  await a.wische(r1, [20, 20, 20], 250); // halb: Kapsel bleibt offen
  assert.equal(a.rahmen().length, 1);
  assert.match(r1.karte.style.transform ?? "", /translateX\(-102px\)/);
  // A ist weg (Server bestätigt erst jetzt): Thunderbird füllt von oben nach unten
  a.ansicht.liste.shift();
  a.win.__mcWischen.gefuellt(r0); // zeigt M
  a.win.__mcWischen.gefuellt(r1); // zeigt K
  r2.remove();
  await a.warte(50); // zwei Bilder: Prüfung der Zuordnung
  assert.match(r0.karte.style.transform ?? "", /translateX\(-102px\)/, "Karte von M (jetzt Zeile 0) bleibt verschoben");
  assert.ok(!r1.karte.style.transform, "Karte von K liegt in Ruhe");
  assert.equal(a.rahmen().length, 1);
  // Klick auf die Kapsel gilt M, die daneben steht
  a.kapsel().l.click[0]({ preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(a.geloescht, ["M"]);
});

test("Wischen (Geste): gehört nach dem Neufüllen keine sichtbare Zeile mehr zur Geste, verschwindet die Kapsel und nichts wird ausgelöst", async () => {
  const a = aufbau(["A", "M", "K"]);
  const [r0, r1, r2] = a.zeilen;
  await a.wische(r1, [40, 40, 40, 40, 40]); // weit gezogen, Finger liegen noch
  assert.equal(a.rahmen().length, 1);
  // Liste neu aufgebaut, M ist nicht mehr zu sehen
  a.ansicht.liste = [a.mail("A"), a.mail("K")];
  a.win.__mcWischen.gefuellt(r0);
  a.win.__mcWischen.gefuellt(r1);
  r2.remove();
  await a.warte(50); // zwei Bilder: Prüfung der Zuordnung
  assert.equal(a.rahmen().length, 0, "Kapsel weg");
  assert.equal(a.win.__mcWischen.laeuft(), false, "Geste abgebrochen");
  await a.wische(r1, [40, 40, 40, 40, 40], 400); // weiterer Weg beginnt neu auf K
  assert.ok(!a.geloescht.includes("M"), `gelöscht: ${a.geloescht}`);
});

test("Wischen (Geste): Archivieren ohne Rückmeldung – Karte nach 2 s zurück, nach der Frist Fehlermeldung, späte Rückmeldung tut nichts doppelt", async () => {
  const a = aufbau(["M", "K"], { ziel: "archive" });
  const r0 = a.zeilen[0];
  await a.wische(r0, a.ganz, 400);
  assert.equal(a.archivierer.length, 1);
  assert.match(r0.karte.style.transform ?? "", /translateX/); // hinausgeschoben
  await a.warte(2000);
  assert.ok(!r0.karte.style.transform, "Karte nach 2 s zurück");
  assert.deepEqual(a.fehler, []);
  // solange der Auftrag läuft: kein zweiter Wisch auf dieselbe Mail
  await a.wische(r0, a.ganz, 400);
  assert.equal(a.archivierer.length, 1);
  await a.warte(30000);
  assert.equal(a.fehler.length, 1, `Fehler: ${a.fehler}`);
  // späte Rückmeldung von Thunderbird
  a.archivierer[0].oncomplete?.();
  await a.warte(1000);
  assert.equal(a.fehler.length, 1);
  assert.ok(!r0.karte.style.transform);
  // danach ist die Mail wieder frei
  await a.wische(r0, a.ganz, 400);
  assert.equal(a.archivierer.length, 2);
});

test("Wischen (Geste): zweiter Wisch auf dieselbe Zeile, bevor der Server die Löschung bestätigt, löscht nicht zweimal", async () => {
  const a = aufbau(["M", "K"]);
  const r0 = a.zeilen[0];
  await a.wische(r0, a.ganz, 400);
  assert.deepEqual(a.geloescht, ["M"]);
  await a.warte(400); // Schwung ist geschluckt, Server hat noch nicht bestätigt
  await a.wische(r0, a.ganz, 400);
  assert.deepEqual(a.geloescht, ["M"]);
});

test("Wischen (Geste): Papierkorb ohne Bestätigung – Karte nach 1,5 s zurück, gesperrt bis die Mail weg ist, spätestens 30 s", async () => {
  const a = aufbau(["M", "K"]);
  const r0 = a.zeilen[0];
  await a.wische(r0, a.ganz, 400);
  assert.deepEqual(a.geloescht, ["M"]);
  assert.match(r0.karte.style.transform ?? "", /translateX/); // hinausgeschoben
  await a.warte(1500);
  assert.ok(!r0.karte.style.transform, "Karte nach 1,5 s zurück");
  // der Server arbeitet noch: auch nach 1,5 s kein zweiter Auftrag
  await a.wische(r0, a.ganz, 400);
  await a.warte(5000);
  await a.wische(r0, a.ganz, 400);
  assert.deepEqual(a.geloescht, ["M"]);
  // nach 30 s ohne Erfolg ist die Mail wieder frei
  await a.warte(30000);
  await a.wische(r0, a.ganz, 400);
  assert.deepEqual(a.geloescht, ["M", "M"]);
  // verschwindet die Mail nach dem Zurückholen der Karte, ist die Sperre gleich gelöst, nicht erst nach 30 s
  const b = aufbau(["M", "K"]);
  const s0 = b.zeilen[0];
  await b.wische(s0, b.ganz, 400);
  await b.warte(3000); // Karte ist zurück, Mail liegt noch im Ordner
  await b.wische(s0, b.ganz, 400);
  assert.deepEqual(b.geloescht, ["M"]);
  // Server bestätigt: Mail ist weg; danach liegt sie (gleiche Kennung) wieder dort und ist frei für einen Wisch
  b.imOrdner.delete(b.mail("M").messageKey);
  await b.warte(1000);
  b.imOrdner.add(b.mail("M").messageKey);
  await b.wische(s0, b.ganz, 400);
  assert.deepEqual(b.geloescht, ["M", "M"], "Sperre lange vor 30 s gelöst");
});

// Messprotokoll und Messen am Trackpad (extensions.mailcards.wischLog, extensions.mailcards.wischMessen)
const MOZ = ["MozSwipeGestureMayStart", "MozSwipeGestureStart", "MozSwipeGestureUpdate", "MozSwipeGestureEnd", "MozSwipeGesture"];
const wischZeilen = a => a.protokoll.filter(z => z[0] == "swipe log");
const LOG = { "extensions.mailcards.wischLog": true };

test("Wischen (Messprotokoll): Standard aus – kein Eintrag im Protokoll, keine Hörer für Geckos Wisch-Ereignisse", async () => {
  const a = aufbau(["Geheimer Betreff", "K"]);
  await a.wische(a.zeilen[0], a.ganz, 400);
  await a.warte(1000);
  assert.deepEqual(a.geloescht, ["Geheimer Betreff"]);
  assert.deepEqual(wischZeilen(a), []);
  for (const t of MOZ) {
    assert.equal((a.haupt.l[t] ?? []).length, 0, t);
    assert.equal((a.win.l[t] ?? []).length, 0, t);
  }
});

test("Wischen (Messprotokoll): an – eine Zeile je Wisch nur mit Zeiten, Deltas, deltaMode, Breite, Ausgang, Nachlauf und Geckos Ereignissen", async () => {
  const a = aufbau(["Geheimer Betreff", "K"], { prefs: LOG });
  // Hörer passiv an Hauptfenster und Liste, nie angenommen
  for (const t of MOZ) {
    assert.equal(a.haupt.l[t]?.length, 1, t);
    assert.equal(a.haupt.l[t][0][1].passive, true, t);
    assert.equal(a.win.l[t]?.length, 1, t);
  }
  let verhindert = 0;
  a.haupt.l.MozSwipeGestureMayStart[0][0]({ type: "MozSwipeGestureMayStart", preventDefault: () => verhindert++ });
  a.win.l.MozSwipeGestureStart[0][0]({ type: "MozSwipeGestureStart", preventDefault: () => verhindert++ });
  await a.wische(a.zeilen[0], a.ganz, 400);
  await a.warte(1000);
  assert.equal(verhindert, 0);
  const zeilen = wischZeilen(a);
  assert.equal(zeilen.length, 1, JSON.stringify(a.protokoll));
  const text = zeilen[0].join(" ");
  for (const verboten of ["Geheim", "Betreff", "imap", "INBOX", "#", "@"]) {
    assert.ok(!text.includes(verboten), `${verboten} in ${text}`);
  }
  const p = JSON.parse(zeilen[0][1]);
  assert.deepEqual(Object.keys(p), ["breite", "ausgang", "nachlauf", "rad", "moz"]);
  assert.equal(p.breite, 384);
  assert.equal(p.ausgang, "ausgelöst");
  assert.equal(p.nachlauf, false);
  assert.equal(p.rad.length, 10);
  assert.deepEqual(p.rad.map(r => r.slice(1)), Array(10).fill([40, 0, 0, 0]));
  assert.deepEqual(p.rad.map(r => r[0]), p.rad.map((_, i) => p.rad[0][0] + 16 * i), "ms seit Beginn, je 16 ms");
  assert.deepEqual(p.moz, [[0, "MayStart", "haupt"], [0, "Start", "liste"]]);
  // Ausgänge zurück und offen (abklingend weit gezogen bleibt sie vor der vollen Schwelle), Nachlauf aus dem bestehenden Code gelesen
  const b = aufbau(["A", "B"], { prefs: LOG });
  await b.wische(b.zeilen[0], [10, 10], 1000);
  await b.wische(b.zeilen[1], [20, 20, 20], 1000);
  await b.wische(b.zeilen[0], [40, 40, 30, 20, 10, 5], 1000);
  const q = wischZeilen(b).map(z => JSON.parse(z[1]));
  assert.deepEqual(q.map(x => x.ausgang), ["zurück", "offen", "offen"], JSON.stringify(q));
  assert.equal(q[0].nachlauf, false);
  assert.equal(q[2].nachlauf, true);
  assert.deepEqual(q[2].rad.map(r => r[4]), [0, 0, 0, 0, 1, 1], "Nachlauf ab dem vierten fallenden Schritt");
});

test("Wischen (Messen): wischMessen an – ganz gewischt löst nichts aus (kein Löschen, Archivieren, Gelesen, keine Rückfrage), die Karte gleitet zurück", async () => {
  const MESSEN = { "extensions.mailcards.wischMessen": true };
  const a = aufbau(["M", "K"], { prefs: MESSEN });
  const r0 = a.zeilen[0];
  await a.wische(r0, a.ganz, 400);
  assert.deepEqual(a.geloescht, []);
  assert.deepEqual(a.rueckfragen, []);
  await a.warte(1000);
  assert.ok(!r0.karte.style.transform, "Karte zurück");
  assert.equal(a.rahmen().length, 0, "Kapsel weg");
  // halb gewischt und Klick auf die Kapsel: ebenfalls nichts
  await a.wische(r0, [20, 20, 20], 250);
  a.kapsel().l.click[0]({ preventDefault() {}, stopPropagation() {} });
  await a.warte(1000);
  assert.deepEqual(a.geloescht, []);
  // Archivieren und Gelesen
  const b = aufbau(["M", "K"], { ziel: "archive", prefs: MESSEN });
  await b.wische(b.zeilen[0], b.ganz, 400);
  await b.wische(b.zeilen[1], Array(10).fill(-40), 400);
  await b.warte(3000);
  assert.equal(b.archivierer.length, 0);
  assert.deepEqual(b.gelesen, []);
  assert.deepEqual(b.fehler, []);
});

// Echte Trackpad-Reihen (Messprotokoll des Maintainers, nur Zeiten und Deltas): [ms, deltaX, deltaY] bei Kartenbreite 530,5
// (volle Schwelle rechts 292 px). Langsames, geführtes Wischen mit Schritten von 1 bis 4 px und ein einzelnes Ereignis
// mit größerem dy als dx brechen nicht mehr ab und lösen keine Sperre des Nachlaufs aus.
const REIHEN = JSON.parse(readFileSync(new URL("./wischen-reihen.json", import.meta.url), "utf8"));
const OFFEN_ERWARTET = ["5", "22", "74"];
const VOLL_ERWARTET = ["15", "16", "33", "35", "78"];

async function reiheSpielen(nr) {
  const { breite, rad } = REIHEN[nr];
  const a = aufbau(["M", "K"], { prefs: LOG, kartenBreite: breite });
  let vorher = 0;
  for (const [t, dx, dy] of rad) {
    await a.warte(Math.max(0, t - vorher));
    vorher = t;
    a.rad2(a.zeilen[0], dx, dy);
  }
  await a.warte(4000);
  const z = wischZeilen(a).map(x => JSON.parse(x[1]));
  return { a, ausgang: z.at(-1)?.ausgang, zeilen: z.length };
}

test("Wischen (echte Reihen): Reihen 5, 22 und 74 bleiben offen, 15, 16, 33, 35 und 78 lösen aus – kein Abbruch durch einzelne Zitterschritte, keine Sperre bei langsamem Führen", async () => {
  for (const nr of OFFEN_ERWARTET) {
    const r = await reiheSpielen(nr);
    assert.equal(r.ausgang, "offen", `Reihe ${nr}`);
    assert.deepEqual(r.a.gelesen, [], `Reihe ${nr}`);
  }
  for (const nr of VOLL_ERWARTET) {
    const r = await reiheSpielen(nr);
    assert.equal(r.ausgang, "ausgelöst", `Reihe ${nr}`);
    assert.deepEqual(r.a.gelesen, ["M"], `Reihe ${nr}`);
  }
});

test("Wischen (Richtung): ein einzelner Zitterschritt mit dy größer als dx bricht die laufende Geste und die offene Kapsel nicht ab", async () => {
  const a = aufbau(["M", "K"]);
  const r0 = a.zeilen[0];
  await a.wische(r0, [40, 40, 40, 40], 0);
  a.rad2(r0, 0, 1);
  await a.warte(16);
  await a.wische(r0, [40, 40, 40, 40, 40, 40], 400);
  assert.deepEqual(a.geloescht, ["M"], "Zitterschritt mitten im Wisch");
  // offene Kapsel
  const b = aufbau(["M", "K"]);
  await b.wische(b.zeilen[0], [20, 20, 20], 250);
  assert.equal(b.rahmen().length, 1);
  b.rad2(b.zeilen[0], 0, 1);
  await b.warte(600);
  assert.equal(b.rahmen().length, 1, "Zitterschritt schließt die offene Kapsel nicht");
});

test("Wischen (Richtung): echtes senkrechtes Scrollen mitten in der Geste und bei offener Kapsel bricht ab", async () => {
  const a = aufbau(["M", "K"]);
  const r0 = a.zeilen[0];
  await a.wische(r0, [40, 40], 0);
  for (const dy of [-40, -40, -40, -40]) {
    a.rad2(r0, 0, dy);
    await a.warte(16);
  }
  await a.warte(1000);
  assert.deepEqual(a.geloescht, []);
  assert.equal(a.rahmen().length, 0, "Karte zurück, Kapsel weg");
  const b = aufbau(["M", "K"]);
  await b.wische(b.zeilen[0], [20, 20, 20], 250);
  assert.equal(b.rahmen().length, 1);
  for (const dy of [-5, -5]) {
    b.rad2(b.zeilen[0], 0, dy);
    await b.warte(16);
  }
  await b.warte(600);
  assert.equal(b.rahmen().length, 0, "Scrollen schließt die offene Kapsel");
});
