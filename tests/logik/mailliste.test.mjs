// Funktionen aus extension/api/mailliste.js, die bisher ohne Logik-Test waren
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// Werte aus dem vm-Kontext für deepEqual in den eigenen Bereich holen
const roh = x => JSON.parse(JSON.stringify(x));
const mit = (opt) => {
  const x = lade(opt);
  return { ...x, hole: name => vm.runInContext(name, x.context) };
};

// ---- Ordnerliste: Geschwister und umsortierte Konten ----

const li = (name, { aufgeloest = false, kinder = null, tag = "li" } = {}) => ({
  name, localName: tag,
  hasAttribute: a => a == "data-mc-flatten" && aufgeloest,
  querySelector: () => kinder,
});

test("Ordner-Geschwister: nur Zeilen, der aufgelöste Zwischenordner wird durch seine Unterordner ersetzt", () => {
  const { folderSiblings } = lade();
  const gmail = li("[Gmail]", { aufgeloest: true, kinder: { children: [li("Sent"), li("x", { tag: "span" }), li("Spam")] } });
  const list = { children: [li("Inbox"), li("-", { tag: "template" }), gmail, li("Arbeit", { kinder: { children: [li("Unter")] } })] };
  assert.deepEqual(roh(folderSiblings(list).map(r => r.name)), ["Inbox", "Sent", "Spam", "Arbeit"]);
});

test("Ordner-Geschwister: aufgelöste Zeile ohne Unterliste bleibt stehen, verschachtelt aufgelöste werden durchgereicht", () => {
  const { folderSiblings } = lade();
  const innen = li("innen", { aufgeloest: true, kinder: { children: [li("A")] } });
  const aussen = li("aussen", { aufgeloest: true, kinder: { children: [innen, li("B")] } });
  const leer = li("leer", { aufgeloest: true });
  assert.deepEqual(roh(folderSiblings({ children: [aussen, leer] }).map(r => r.name)), ["A", "B", "leer"]);
});

test("Umsortierte Konten: Liste aus der Einstellung, leere Teile fallen weg", () => {
  assert.deepEqual(roh(mit().hole("orderedServers()")), []);
  const x = mit({ prefs: { "extensions.mailcards.foldersOrdered": "server1,,server3," } });
  assert.deepEqual(roh(x.hole("orderedServers()")), ["server1", "server3"]);
});

// ---- Popover des Warndreiecks: Konto-Name und Knöpfe ----

function konten(x, server = {}) {
  x.hole("MailServices").accounts = { getIncomingServer: key => {
    if (!(key in server)) throw new Error("unbekannt");
    return server[key];
  } };
}

test("Warndreieck: Kontoname aus Thunderbird, gelöschtes oder namenloses Konto gibt einen leeren Text", () => {
  const x = mit();
  konten(x, { s1: { prettyName: "Arbeit" }, s2: {} });
  const name = x.hole("kontoWarnName");
  assert.equal(name("s1"), "Arbeit");
  assert.equal(name("s2"), "");
  assert.equal(name("weg"), "");
});

function aktionen(x) {
  const getan = [];
  const top = {
    MailOfflineMgr: { toggleOfflineStatus: () => getan.push(["online"]) },
    GetMessagesForInboxOnServer: s => getan.push(["abrufen", s.prettyName]),
    MsgAccountManager: (seite, s) => getan.push([seite, s.prettyName]),
  };
  x.hole("KontoStatus").offlineLesen = () => getan.push(["offlineLesen"]);
  return { getan, win: { browsingContext: { topChromeWindow: top } } };
}

test("Warndreieck: „Go Online“, „Try Again“ und „Account Settings“ rufen Thunderbirds Wege auf", () => {
  const x = mit();
  konten(x, { s1: { prettyName: "Arbeit" } });
  const { getan, win } = aktionen(x);
  const tue = x.hole("kontoWarnAktion");
  tue(win, "online", "s1");
  tue(win, "nochmal", "s1");
  tue(win, "einstellungen", "s1");
  assert.deepEqual(roh(getan), [["online"], ["abrufen", "Arbeit"], ["am-server.xhtml", "Arbeit"]]);
});

test("Warndreieck: ohne Konto (gelöscht oder kein Schlüssel) tun die Konto-Knöpfe nichts", () => {
  const x = mit();
  konten(x, {});
  const { getan, win } = aktionen(x);
  const tue = x.hole("kontoWarnAktion");
  for (const what of ["nochmal", "einstellungen", "details"]) {
    tue(win, what, "weg");
    tue(win, what, "");
  }
  assert.deepEqual(roh(getan), []);
});

test("Warndreieck: „Try Again“ bei offline schaltet Thunderbird wieder online und liest den Zustand neu", () => {
  const x = mit();
  konten(x, { s1: { prettyName: "Arbeit" } });
  const { getan, win } = aktionen(x);
  Object.defineProperty(x.hole("KontoStatus"), "offline", { value: true, configurable: true, writable: true });
  x.context.Services.io.offline = true;
  x.hole("kontoWarnAktion")(win, "nochmal", "s1");
  assert.equal(x.context.Services.io.offline, false);
  assert.deepEqual(roh(getan), [["offlineLesen"]]);
});

test("Warndreieck: ohne oberes Fenster gilt das eigene", () => {
  const x = mit();
  const { getan, win } = aktionen(x);
  x.hole("kontoWarnAktion")({ ...win.browsingContext.topChromeWindow }, "online", "");
  assert.deepEqual(roh(getan), [["online"]]);
});

// ---- Filter „Ungelesen“ ----

test("Filter: gespeicherte Bedingungen, Unbekanntes fällt weg, mindestens „Ungelesen“", () => {
  const { CardEnhancer, context, prefs } = lade();
  const ich = Object.create(CardEnhancer.prototype);
  const keys = vm.runInContext("FILTER_CHOICES.map(([k]) => k)", context);
  const kriterien = () => roh(ich.filterCriteria());
  assert.deepEqual(kriterien(), ["unread"]);
  prefs.set("extensions.mailcards.filterBy", `${keys.at(-1)},quatsch`);
  assert.deepEqual(kriterien(), [keys.at(-1)]);
  prefs.set("extensions.mailcards.filterBy", "quatsch");
  assert.deepEqual(kriterien(), ["unread"]);
  prefs.set("extensions.mailcards.filterBy", "");
  assert.deepEqual(kriterien(), ["unread"]);
});

test("Filter: aktiv nur, wenn eine der wählbaren Bedingungen gesetzt ist", () => {
  const { CardEnhancer } = lade();
  const ich = Object.create(CardEnhancer.prototype);
  const a3 = values => ({ quickFilterBar: { _filterer: { filterValues: values } } });
  assert.equal(ich.unreadFilterOn(a3({ unread: true })), true);
  assert.equal(ich.unreadFilterOn(a3({ sticky: true })), false);
  assert.equal(ich.unreadFilterOn(a3({ unread: false })), false);
  assert.equal(ich.unreadFilterOn(a3(undefined)), false);
  assert.equal(ich.unreadFilterOn({}), false);
  assert.equal(ich.unreadFilterOn(null), false);
});

test("Filter setzen: erst leeren, dann „behalten“ und die Bedingungen; Ausschalten leert nur; Listenkopf neu", () => {
  const { CardEnhancer } = lade();
  const ruf = [];
  const ich = Object.assign(Object.create(CardEnhancer.prototype), { updateListHeader: top => ruf.push(["kopf", top]) });
  const a3 = { quickFilterBar: { filterer: { clear: () => ruf.push(["leer"]), setFilterValue: (...p) => ruf.push(p) },
    updateSearch: () => ruf.push(["suche"]) }, browsingContext: { topChromeWindow: "fenster" } };
  ich.setUnreadFilter(a3, true);
  assert.deepEqual(roh(ruf), [["leer"], ["sticky", true, true], ["unread", true], ["suche"], ["kopf", "fenster"]]);
  ruf.length = 0;
  ich.setUnreadFilter(a3, false);
  assert.deepEqual(roh(ruf), [["leer"], ["suche"], ["kopf", "fenster"]]);
  ruf.length = 0;
  ich.setUnreadFilter({}, true);
  assert.deepEqual(ruf, []);
});

test("Filter-Knopf der Symbolleiste zeigt den Zustand, sofort und noch einmal danach; geschlossenes Fenster stört nicht", () => {
  const { CardEnhancer } = lade();
  const ich = Object.create(CardEnhancer.prototype);
  const attrs = {}, spaeter = [];
  const b = { getAttribute: n => attrs[n] ?? null, setAttribute: (n, v) => (attrs[n] = v) };
  let ab = { document: {}, quickFilterBar: { _filterer: { filterValues: { unread: true } } } };
  const w = { setTimeout: fn => spaeter.push(fn),
    document: { getElementById: () => ({ get currentAbout3Pane() { return ab; } }), querySelectorAll: () => [b] } };
  ich.syncQuickFilterToggle(w);
  assert.equal(attrs["aria-pressed"], "true");
  ab = null;
  spaeter[0]();
  assert.equal(attrs["aria-pressed"], "false");
  assert.doesNotThrow(() => ich.syncQuickFilterToggle(undefined));
  assert.doesNotThrow(() => ich.syncQuickFilterToggle({ document: w.document, setTimeout: () => { throw new Error("zu"); } }));
});

// ---- Postausgang ----

const Q = 0x800;
function zeitgeber(x) {
  const t = { offen: new Map(), n: 0 };
  x.context.setTimeout = (fn, ms) => (t.offen.set(++t.n, { fn, ms }), t.n);
  x.context.clearTimeout = id => t.offen.delete(id);
  t.laufen = () => {
    const alle = [...t.offen.values()];
    t.offen.clear();
    alle.forEach(z => z.fn());
  };
  return t;
}

function postausgang({ keys = [], kaputt = false, ohneKonto = false } = {}) {
  const x = mit();
  const zeit = zeitgeber(x);
  x.context.Ci.nsMsgFolderFlags.Queue = Q;
  const lage = { keys, kaputt, ohneKonto };
  const outbox = {
    get msgDatabase() {
      if (lage.kaputt) throw new Error("noch nicht lesbar");
      return { enumerateMessages: () => lage.keys.map(messageKey => ({ messageKey })) };
    },
    getTotalMessages: () => lage.keys.length,
  };
  x.hole("MailServices").accounts = {
    get localFoldersServer() {
      if (lage.ohneKonto) throw new Error("kein Konto");
      return { rootFolder: { getFolderWithFlags: f => (assert.equal(f, Q), outbox) } };
    },
  };
  let nachgezogen = 0;
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), {
    restorers: [], scheduledWatchers: new Set([() => nachgezogen++]),
  });
  return { x, ich, zeit, lage, outbox, nachgezogen: () => nachgezogen };
}

test("Postausgang: ohne Konto als leer gemerkt, damit die erste Mail danach nicht als „lag beim Start“ zählt", () => {
  const p = postausgang({ ohneKonto: true });
  p.ich.outboxCheck();
  assert.equal(p.ich.outboxState.shown, false);
  p.lage.ohneKonto = false;
  p.lage.keys = [5];
  p.ich.outboxCheck();
  assert.equal(p.ich.outboxState.shown, false);
  assert.equal(p.nachgezogen(), 0);
  assert.equal([...p.zeit.offen.values()].length, 1);
});

test("Postausgang: liegt beim Start eine Mail, sofort anzeigen und die Ordnerlisten nachziehen; leer wieder weg", () => {
  const p = postausgang({ keys: [1] });
  p.ich.outboxCheck();
  assert.equal(p.ich.outboxState.shown, true);
  assert.equal(p.nachgezogen(), 1);
  assert.equal(p.zeit.offen.size, 0);
  p.ich.outboxCheck();
  assert.equal(p.nachgezogen(), 1);
  p.lage.keys = [];
  p.ich.outboxCheck();
  assert.equal(p.ich.outboxState.shown, false);
  assert.equal(p.nachgezogen(), 2);
});

test("Postausgang: nicht lesbar ist nicht leer – nach 2 s noch einmal, mit demselben „gescheitert“", () => {
  const p = postausgang({ keys: [1], kaputt: true });
  p.ich.outboxCheck(true);
  assert.equal(p.ich.outboxState, undefined);
  assert.deepEqual([...p.zeit.offen.values()].map(z => z.ms), [2000]);
  p.lage.kaputt = false;
  p.zeit.laufen();
  assert.equal(p.ich.outboxState.shown, true);
});

test("Postausgang: nach dem Senden nur anstoßen, wenn im Hintergrund, online, etwas liegt und nicht schon gesendet wird", () => {
  const p = postausgang({ keys: [1] });
  let angestossen = 0, beobachter = null, sendet = false;
  p.x.context.sendOutboxInBackground = () => angestossen++;
  p.x.context.Cc["@mozilla.org/messengercompose/sendlater;1"] = { getService: () => ({ get sendingMessages() { return sendet; } }) };
  Object.assign(p.x.context.Services, { obs: { addObserver: o => (beobachter = o), removeObserver: () => (beobachter = null) } });
  p.ich.flushOutbox();
  const lauf = () => (beobachter.observe(), p.zeit.laufen());
  const PREF = "mailnews.sendInBackground";
  p.x.context.Services.io.offline = false;
  lauf();
  assert.equal(angestossen, 0, "ohne Einstellung");
  p.x.prefs.set(PREF, true);
  lauf();
  assert.equal(angestossen, 1);
  p.x.context.Services.io.offline = true;
  lauf();
  p.x.context.Services.io.offline = false;
  sendet = true;
  lauf();
  sendet = false;
  p.lage.keys = [];
  lauf();
  assert.equal(angestossen, 1);
  p.ich.restorers.forEach(fn => fn());
  assert.equal(beobachter, null);
});

test("Sendefehler: Zuhörer anmelden, bei Fehler Postausgang zeigen und Dialog, beim Aufräumen abmelden", () => {
  const p = postausgang({ keys: [1] });
  const hoerer = new Set(), gezeigt = [];
  p.x.context.Cc["@mozilla.org/messengercompose/sendlater;1"] =
    { getService: () => ({ addListener: l => hoerer.add(l), removeListener: l => hoerer.delete(l) }) };
  p.ich.showSendError = async (hdr, message) => gezeigt.push([hdr, message]);
  assert.equal(p.ich.sendErrors(), true);
  const [l] = hoerer;
  l.onMessageSendError(1, "kopf", 0, "Server lehnt ab");
  assert.equal(p.ich.outboxState.shown, true);
  assert.deepEqual(gezeigt, [["kopf", "Server lehnt ab"]]);
  p.ich.restorers.forEach(fn => fn());
  assert.equal(hoerer.size, 0);
});

test("Sendefehler: ohne Thunderbirds Versanddienst false (kein Senden im Hintergrund)", () => {
  const p = postausgang();
  p.x.context.Cc["@mozilla.org/messengercompose/sendlater;1"] = { getService: () => { throw new Error("fehlt"); } };
  assert.equal(p.ich.sendErrors(), false);
  assert.equal(p.ich.restorers.length, 0);
});

function dialog(knopf) {
  const p = postausgang();
  const ruf = [];
  const win = {
    browsingContext: { top: "oben" }, focus: () => ruf.push("vorne"),
    document: { getElementById: () => ({ switchToTab: i => ruf.push(`tab ${i}`) }) },
    gTabmail: { currentAbout3Pane: { displayFolder: uri => ruf.push(uri) } },
  };
  p.x.context.Services.wm.getMostRecentWindow = () => win;
  p.x.context.Services.prompt = {
    asyncConfirmEx: async (...a) => (ruf.push(["dialog", a[3]]), { getProperty: () => knopf }),
  };
  return { p, ruf };
}

test("Sendefehler-Dialog: Betreff, Grund und Hinweis; „OK“ öffnet nichts", async () => {
  const { p, ruf } = dialog(0);
  await p.ich.showSendError({ mime2DecodedSubject: "Rechnung" }, "Server lehnt ab");
  assert.deepEqual(ruf, [["dialog", "„Rechnung“\n\nServer lehnt ab\n\nThe message was kept in the Outbox."]]);
});

test("Sendefehler-Dialog: „Show Outbox“ holt das Hauptfenster vor und öffnet den Ordner der Mail bzw. den Postausgang", async () => {
  const { p, ruf } = dialog(1);
  await p.ich.showSendError({ folder: { URI: "mailbox://ausgang" } }, "");
  assert.deepEqual(ruf, [["dialog", "The message was kept in the Outbox."], "vorne", "tab 0", "mailbox://ausgang"]);
  ruf.length = 0;
  p.outbox.URI = "mailbox://local";
  await p.ich.showSendError(null, null);
  assert.equal(ruf.at(-1), "mailbox://local");
});

// ---- Sortieren ----

function sortMenue() {
  const hoerer = new Set();
  const knoten = name => ({ name, kinder: [], parentNode: null,
    append(c) { c.parentNode = this; }, after(c) { c.parentNode = "neben " + name; } });
  const home = knoten("home"), outer = knoten("outer"), geoeffnet = [];
  const popup = { parentNode: home, openPopupAtScreen: (...a) => geoeffnet.push(a),
    addEventListener: (_t, fn) => hoerer.add(fn), removeEventListener: (_t, fn) => hoerer.delete(fn) };
  const ids = { menu_threadPaneSortPopup: popup, threadPaneSortMenu: home, threadPaneDisplayContext: outer };
  return { popup, home, outer, hoerer, geoeffnet, doc: { getElementById: id => ids[id] ?? null } };
}

test("Sortiermenü: zum Öffnen aus dem Untermenü herausgehoben, beim Schließen zurück (Untermenüs stören nicht)", () => {
  const { CardEnhancer } = lade();
  const ich = Object.create(CardEnhancer.prototype);
  const m = sortMenue();
  ich.openSortMenu(m.doc, 10, 20);
  assert.equal(m.popup.parentNode, "neben outer");
  assert.deepEqual(m.geoeffnet, [[10, 20, false]]);
  const [zurueck] = m.hoerer;
  zurueck({ target: {} });
  assert.equal(m.popup.parentNode, "neben outer");
  zurueck({ target: m.popup });
  assert.equal(m.popup.parentNode, m.home);
  assert.equal(m.hoerer.size, 0);
});

test("Sortiermenü: schon herausgehoben nur öffnen; fehlt ein Teil, nichts tun", () => {
  const { CardEnhancer } = lade();
  const ich = Object.create(CardEnhancer.prototype);
  const m = sortMenue();
  m.popup.parentNode = "anderswo";
  ich.openSortMenu(m.doc, 1, 2);
  assert.equal(m.hoerer.size, 0);
  assert.equal(m.geoeffnet.length, 1);
  ich.openSortMenu(undefined, 1, 2);
  ich.openSortMenu({ getElementById: () => null }, 1, 2);
});

function ansicht({ sortType = 18, sortType2 = 18, offen = [] } = {}) {
  const ruf = [];
  const zeilen = offen.map(([hdr, container, auf]) => ({ hdr, container, auf }));
  const view = {
    sortType, sortOrder: 2, secondarySortType: sortType2, secondarySortOrder: 1,
    get rowCount() { return zeilen.length; },
    isContainer: i => zeilen[i].container, isContainerOpen: i => zeilen[i].auf,
    getMsgHdrAt: i => zeilen[i].hdr,
    findIndexOfMsgHdr: hdr => zeilen.findIndex(z => z.hdr === hdr),
    toggleOpenState: i => (zeilen[i].auf = !zeilen[i].auf),
    sort(t, o) { ruf.push(["view", t, o]); zeilen.forEach(z => (z.auf = true)); },
  };
  const wrapper = { primarySortColumnId: "dateCol", sort: (c, o) => ruf.push(["wrapper", c, o]) };
  return { ruf, zeilen, a3: { gDBView: view, gViewWrapper: wrapper } };
}
const sortTypen = x => {
  Object.assign(x.context.Ci.nsMsgViewSortType, { byNone: 17, byDate: 18, byId: 21, byCustom: 40 });
  Object.assign(x.context.Ci.nsMsgViewSortOrder, { ascending: 1, descending: 2 });
};

test("Neu sortieren: zugeklappte Konversationen bleiben zu, offene offen", () => {
  const x = lade();
  sortTypen(x);
  const ich = Object.create(x.CardEnhancer.prototype);
  const s = ansicht({ sortType: 22, offen: [["a", true, false], ["b", true, true], ["c", false, false]] });
  ich.resortView(s.a3);
  assert.deepEqual(s.zeilen.map(z => z.auf), [false, true, true]);
  assert.deepEqual(roh(s.ruf), [["view", 18, 1], ["wrapper", "dateCol", 2]]);
  ich.resortView(null);
  ich.resortView({ gDBView: s.a3.gDBView });
  assert.equal(s.ruf.length, 2);
});

test("Neu sortieren: gleiche oder fehlende Zweitsortierung wird durch Datum (bei Datum: Eingang) ersetzt", () => {
  const x = lade();
  sortTypen(x);
  const ich = Object.create(x.CardEnhancer.prototype);
  for (const [haupt, zweit, will] of [[18, 18, 21], [18, 17, 21], [22, 40, 18], [22, 22, 18]]) {
    const s = ansicht({ sortType: haupt, sortType2: zweit });
    ich.resortView(s.a3);
    assert.deepEqual(roh(s.ruf[0]), ["view", will, 2], `${haupt}/${zweit}`);
  }
});

function alleOrdner(ordner) {
  const x = lade();
  sortTypen(x);
  const module = {
    "resource:///modules/MailServices.sys.mjs": { MailServices: { accounts: { allServers: ordner.map(o => ({ rootFolder: o })) } } },
    "resource:///modules/MailUtils.sys.mjs": { MailUtils: { takeActionOnFolderAndDescendents: async (f, fn) => fn(f) } },
  };
  x.context.ChromeUtils.importESModule = name => module[name];
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), { isScheduledFolder: f => !!f?.geplant });
  return { x, ich };
}
function ordnerAttrappe(extra = {}) {
  const geschrieben = [];
  const info = { set sortOrder(v) { geschrieben.push(v); } };
  return { geschrieben, ordner: { isServer: false, msgDatabase: { dBFolderInfo: info }, ...extra } };
}

test("Richtung für alle Ordner: speichern (nicht für Konto und „Send Later“), offene Liste umdrehen", async () => {
  const a = ordnerAttrappe(), konto = ordnerAttrappe({ isServer: true }), geplant = ordnerAttrappe({ geplant: true });
  const { x, ich } = alleOrdner([a.ordner, konto.ordner, geplant.ordner]);
  const ruf = [];
  const a3 = { gDBView: { sortOrder: 2 }, gFolder: {},
    sortController: { sortAscending: () => ruf.push("auf"), sortDescending: () => ruf.push("ab") } };
  ich.applySortOrderToAll(a3, 1);
  await a3.__mcSortOrderDone;
  assert.equal(x.prefs.get("mailnews.default_sort_order"), 1);
  assert.deepEqual([a.geschrieben, konto.geschrieben, geplant.geschrieben], [[1], [], []]);
  assert.equal(a.ordner.msgDatabase, null);
  assert.deepEqual(ruf, ["auf"]);
  a3.gFolder = { geplant: true };
  ich.applySortOrderToAll(a3, 1);
  a3.gFolder = {};
  a3.gDBView.sortOrder = 1;
  ich.applySortOrderToAll(a3, 1);
  assert.deepEqual(ruf, ["auf"], "„Send Later“ offen oder schon richtig: nicht umdrehen");
});

test("Richtung für alle Ordner: ein zweiter Wechsel beendet den ersten Durchgang", async () => {
  const a = ordnerAttrappe(), b = ordnerAttrappe();
  const { ich } = alleOrdner([a.ordner, b.ordner]);
  const a3 = {}, erster = {};
  ich.applySortOrderToAll(erster, 1);
  ich.applySortOrderToAll(a3, 2);
  await Promise.all([erster.__mcSortOrderDone, a3.__mcSortOrderDone]);
  assert.deepEqual(b.geschrieben, [2]);
});
