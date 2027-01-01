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

// ---- Sammelordner einmal einschalten ----

const INBOX = 0x1000;
function sammel({ flags = [0], bereit = true, modes = ["all"] } = {}) {
  const x = lade();
  x.context.Ci.nsMsgFolderFlags.Inbox = INBOX;
  const lage = { flags, bereit };
  const hoerer = new Set(), uhr = new Map(), aufraeumen = [];
  let n = 0;
  const MailServices = vm.runInContext("MailServices", x.context);
  MailServices.accounts = { get allFolders() { return lage.flags.map(f => ({ flags: f })); } };
  MailServices.mfn = { folderAdded: 1, addListener: l => hoerer.add(l), removeListener: l => hoerer.delete(l) };
  const pane = { get isInitialized() { return lage.bereit; }, activeModes: modes };
  const win = { closed: false, folderPane: pane, addEventListener() {},
    setTimeout: (fn, ms) => (uhr.set(++n, { fn, ms }), n), clearTimeout: id => uhr.delete(id) };
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), { addWinRestorer: (_w, fn) => aufraeumen.push(fn) });
  const laufen = () => {
    const alle = [...uhr.values()];
    uhr.clear();
    alle.forEach(z => z.fn());
  };
  return { x, ich, win, pane, lage, hoerer, uhr, aufraeumen, laufen, zeiten: () => [...uhr.values()].map(z => z.ms),
    angewandt: () => x.prefs.get("extensions.mailcards.unifiedApplied") };
}

test("Sammelordner: mit Posteingang einmal vorn einschalten und merken, danach nie wieder", () => {
  const s = sammel({ flags: [0, INBOX] });
  s.ich.enableUnifiedOnce(s.win);
  assert.deepEqual(roh(s.pane.activeModes), ["smart", "all"]);
  assert.equal(s.angewandt(), true);
  s.pane.activeModes = ["all"];
  s.ich.enableUnifiedOnce(s.win);
  assert.deepEqual(s.pane.activeModes, ["all"]);
});

test("Sammelordner: schon eingeschaltet bleibt an seinem Platz", () => {
  const s = sammel({ flags: [INBOX], modes: ["all", "smart"] });
  s.ich.enableUnifiedOnce(s.win);
  assert.deepEqual(s.pane.activeModes, ["all", "smart"]);
  assert.equal(s.angewandt(), true);
});

test("Sammelordner: ohne Posteingang warten (ein Listener, ein Zeitgeber), neuer Ordner prüft nach 300 ms", () => {
  const s = sammel();
  s.ich.enableUnifiedOnce(s.win);
  assert.equal(s.angewandt(), undefined);
  assert.equal(s.hoerer.size, 1);
  assert.deepEqual(s.zeiten(), [2000]);
  s.ich.enableUnifiedOnce(s.win, 0, 2);
  assert.equal(s.hoerer.size, 1);
  assert.deepEqual(s.zeiten(), [8000]);
  const [l] = s.hoerer;
  s.lage.flags = [INBOX];
  l.folderAdded();
  assert.deepEqual(s.zeiten(), [300]);
  s.laufen();
  assert.equal(s.angewandt(), true);
  assert.equal(s.hoerer.size, 0);
});

test("Sammelordner: Ordnerliste noch nicht bereit – höchstens 40-mal nach 500 ms, in geschlossenem Fenster gar nicht", () => {
  const s = sammel({ bereit: false, flags: [INBOX] });
  s.ich.enableUnifiedOnce(s.win, 39);
  assert.deepEqual(s.zeiten(), [500]);
  s.uhr.clear();
  s.ich.enableUnifiedOnce(s.win, 40);
  s.win.closed = true;
  s.ich.enableUnifiedOnce(s.win);
  assert.equal(s.uhr.size, 0);
  assert.equal(s.angewandt(), undefined);
});

test("Sammelordner: Aufräumen meldet den Listener ab und stoppt den Zeitgeber", () => {
  const s = sammel();
  s.ich.enableUnifiedOnce(s.win);
  s.aufraeumen.forEach(fn => fn());
  assert.equal(s.hoerer.size, 0);
  assert.equal(s.uhr.size, 0);
  assert.equal(s.win.__mcUnifiedListener, undefined);
});

// ---- Leertaste in der Mailliste und leere Leseansicht ----

function taste({ sichtbar = true, scrollY = 0, scrollMaxY = 1000, zeilen = 3, gewaehlt = 0, karten = null, dup = [] } = {}) {
  const x = lade();
  const ruf = [];
  let onKey;
  const blatt = { scrollY, scrollMaxY, innerHeight: 400, scrollTo: o => ruf.push(["blättern", o.top]) };
  const win = {
    addEventListener: (_t, fn) => (onKey = fn), removeEventListener() {},
    paneLayout: { messagePaneVisible: sichtbar },
    threadTree: { selectedIndex: gewaehlt, scrollToIndex: i => ruf.push(["zeigen", i]) },
    gDBView: { rowCount: zeilen, numSelected: 1, selection: { count: 1 }, getMsgHdrAt: () => ({}), getFlagsAt: () => 0 },
    messageBrowser: { contentWindow: { getMessagePaneBrowser: () => ({ contentWindow: blatt }) } },
    top: { goDoCommand: name => ruf.push([name]) },
  };
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), {
    addWinRestorer() {}, spaceCards: () => karten, isDuplicateIndex: (_v, k) => dup.includes(k),
  });
  ich.hookSpaceKey(win);
  const drueck = (extra = {}) => {
    let gestoppt = false;
    onKey({ key: " ", target: { closest: s => (s == "#threadTree" ? {} : null) },
      preventDefault: () => (gestoppt = true), stopPropagation() {}, ...extra });
    return gestoppt;
  };
  return { ruf, win, blatt, drueck };
}

test("Leertaste: blättert eine Höhe; zwei schnelle Drücke zwei Höhen, nie über das Ende", () => {
  const t = taste({ scrollMaxY: 700 });
  assert.equal(t.drueck(), true);
  t.drueck();
  t.drueck({ shiftKey: true });
  assert.deepEqual(t.ruf, [["blättern", 400], ["blättern", 700], ["blättern", 300]]);
});

test("Leertaste: am Ende nächste sichtbare Mail, ausgeblendete Kopien übersprungen", () => {
  const t = taste({ scrollY: 1000, dup: [1] });
  t.drueck();
  assert.equal(t.win.threadTree.selectedIndex, 2);
  assert.deepEqual(t.ruf, [["zeigen", 2]]);
});

test("Leertaste: ausgeblendete Leseansicht erst einblenden", () => {
  const t = taste({ sichtbar: false });
  assert.equal(t.drueck(), true);
  assert.deepEqual(t.ruf, [["cmd_toggleMessagePane"]]);
});

test("Leertaste: Karten im Aufbau – nichts tun; fertige Karten blättern selbst", () => {
  const scroller = { scrollTop: 100, scrollHeight: 900, clientHeight: 300, scrollTo: o => (scroller.ziel = o.top) };
  const bau = taste({ karten: { scroller, loading: true } });
  assert.equal(bau.drueck(), true);
  assert.equal(scroller.ziel, undefined);
  taste({ karten: { scroller, loading: false } }).drueck();
  assert.equal(scroller.ziel, 400);
});

test("Leertaste: mit anderen Tasten, außerhalb der Liste, im Kopf oder schon behandelt bleibt sie bei Thunderbird", () => {
  const t = taste();
  for (const extra of [{ key: "a" }, { altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true },
    { defaultPrevented: true }, { target: { closest: () => null } }, { target: { closest: () => ({}) } }]) {
    assert.equal(t.drueck(extra), false, JSON.stringify(extra));
  }
  assert.deepEqual(t.ruf, []);
});

function leseansicht({ box = true, klassen = [], karten = [], verbunden = true } = {}) {
  const b = box && { isConnected: verbunden, classList: { contains: k => klassen.includes(k) },
    getBoundingClientRect: () => ({ bottom: 500 }), querySelectorAll: () => karten };
  return { document: { getElementById: () => ({ __mcConversation: { box: b } }) } };
}
const karte = (top, fitted) => ({ __mcFitted: fitted, getBoundingClientRect: () => ({ top }) });

test("Leertaste: Karten zählen als Aufbau, solange eine im Blickfeld unvermessen ist; Stapel und keine Karten: null", () => {
  const { CardEnhancer } = lade();
  const ich = Object.create(CardEnhancer.prototype);
  assert.equal(ich.spaceCards(leseansicht({ karten: [karte(10, true), karte(900, false)] })).loading, false);
  assert.equal(ich.spaceCards(leseansicht({ karten: [karte(400, false)] })).loading, true);
  assert.equal(ich.spaceCards(leseansicht({ klassen: ["mc-conv-loading"] })).loading, true);
  for (const opt of [{ box: false }, { verbunden: false }, { klassen: ["mc-stack"] }]) {
    assert.equal(ich.spaceCards(leseansicht(opt)), null, JSON.stringify(opt));
  }
});

function start({ spec = "about:blank", start = "https://start.example/seite", an = false, gewaehlt = 0, versteckt = false } = {}) {
  const x = lade({ prefs: { "mailnews.start_page.enabled": an } });
  x.context.Services.urlFormatter = { formatURLPref: () => start };
  const lage = { geleert: 0, text: null };
  const pane = { setAttribute: (_n, v) => (lage.text = v), clearAll: () => lage.geleert++,
    webBrowser: { hidden: versteckt, currentURI: { spec } } };
  Object.create(x.CardEnhancer.prototype).hookEmptyPane({ document: { getElementById: () => pane }, gDBView: { numSelected: gewaehlt } });
  return lage;
}

test("Leere Leseansicht: Text setzen, die schon geöffnete Startseite wieder leeren", () => {
  assert.deepEqual(start(), { geleert: 1, text: "No Message Selected" });
  assert.equal(start({ spec: "https://start.example/anders?x=1" }).geleert, 1);
});

test("Leere Leseansicht: fremde Seite, gewünschte Startseite, gewählte Mail und versteckter Browser bleiben", () => {
  for (const opt of [{ spec: "https://andere.example/" }, { spec: "about:about" }, { an: true }, { gewaehlt: 1 },
    { versteckt: true }, { spec: "https://start.example/", start: "" }]) {
    assert.equal(start(opt).geleert, 0, JSON.stringify(opt));
  }
});

// ---- Schnellfilter-Leiste nie zeigen ----

function schnellfilter({ offen = false } = {}) {
  const x = lade();
  const ruf = [], hoerer = new Map(), aufraeumen = [];
  const vorhanden = () => "alt";
  const cc = {
    _callbackCommands: { cmd_toggleQuickFilterBar: vorhanden }, _isCallbackEnabled: { cmd_toggleQuickFilterBar: true },
    registerCallback(name, cb, enabled) { this._callbackCommands[name] = cb; this._isCallbackEnabled[name] = enabled; },
  };
  const original = cc.registerCallback;
  const zeigen = function (show, init) { ruf.push(["leiste", show, init]); };
  const qfb = { _showFilterBar: zeigen, _filterer: { visible: offen } };
  const win = { quickFilterBar: qfb, commandController: cc, browsingContext: { topChromeWindow: { QuickSearchFocus: () => ruf.push(["suchfeld"]) } },
    addEventListener: (t, fn) => hoerer.set(t, fn), removeEventListener: t => hoerer.delete(t) };
  let an = false;
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), {
    addWinRestorer: (_w, fn) => aufraeumen.push(fn), unreadFilterOn: () => an,
    setUnreadFilter: (_w, on) => ((an = on), ruf.push(["filter", on])), syncQuickFilterToggle: () => ruf.push(["knopf"]),
  });
  ich.hookUnreadFilter(win);
  return { ich, win, cc, qfb, ruf, hoerer, aufraeumen, original, zeigen, vorhanden };
}

test("Schnellfilter: Leiste nie zeigen, eine gemerkt offene schließen", () => {
  const s = schnellfilter({ offen: true });
  assert.deepEqual(s.ruf, [["leiste", false, true]]);
  s.ruf.length = 0;
  s.qfb._showFilterBar(true);
  assert.deepEqual(s.ruf, []);
  s.qfb._showFilterBar(true, true);
  s.qfb._showFilterBar(false);
  assert.deepEqual(s.ruf, [["leiste", false, true], ["leiste", false, undefined]]);
});

test("Schnellfilter: die Befehle schalten den Filter um, setzen ins Suchfeld, setzen zurück – auch nach spätem Anmelden", () => {
  const s = schnellfilter();
  const c = s.cc._callbackCommands;
  c.cmd_toggleQuickFilterBar();
  c.cmd_toggleQuickFilterBar();
  c.cmd_showQuickFilterBar();
  c.cmd_resetQuickFilterBar();
  assert.deepEqual(s.ruf, [["filter", true], ["filter", false], ["suchfeld"], ["filter", false]]);
  const unsere = c.cmd_resetQuickFilterBar;
  s.cc.registerCallback("cmd_resetQuickFilterBar", () => "thunderbird", true);
  assert.equal(s.cc._callbackCommands.cmd_resetQuickFilterBar, unsere);
  s.cc.registerCallback("cmd_fremd", s.vorhanden, true);
  assert.equal(s.cc._callbackCommands.cmd_fremd, s.vorhanden);
  s.ruf.length = 0;
  for (const fn of s.hoerer.values()) fn();
  assert.equal(s.ruf.length, 3);
});

test("Schnellfilter: Aufräumen hebt den Filter auf und gibt Thunderbirds Befehle und Leiste zurück", () => {
  const s = schnellfilter();
  s.cc._callbackCommands.cmd_toggleQuickFilterBar();
  s.ruf.length = 0;
  s.aufraeumen.forEach(fn => fn());
  assert.deepEqual(s.ruf, [["filter", false]]);
  assert.equal(s.cc.registerCallback, s.original);
  assert.equal(s.cc._callbackCommands.cmd_toggleQuickFilterBar, s.vorhanden);
  assert.ok(!("cmd_showQuickFilterBar" in s.cc._callbackCommands));
  assert.ok(!("cmd_resetQuickFilterBar" in s.cc._callbackCommands));
  assert.equal(s.qfb._showFilterBar, s.zeigen);
  assert.equal(s.hoerer.size, 0);
  assert.equal(s.qfb.__mcUnread, undefined);
});

// ---- Zugeklappte Konversation öffnen ----

function oeffnen({ offen = false, mails = [1, 3, 2], geplant = false } = {}) {
  const x = lade();
  const ruf = [], aufraeumen = [];
  const orig = () => (ruf.push(["thunderbird"]), "orig");
  const cc = { _callbackCommands: { cmd_openMessage: orig }, doCommand: name => ruf.push([name]) };
  x.context.ChromeUtils.importESModule = () => ({ MailUtils: { displayMessages: (hdrs, _w, _t, tab, shift) =>
    ruf.push(["fenster", hdrs.map(h => h.dateInSeconds), tab, shift]) } });
  const view = { selection: { count: 1 }, isContainer: () => true, isContainerOpen: () => offen,
    getSelectedMsgHdrs: () => mails.map(dateInSeconds => ({ dateInSeconds })) };
  const win = { commandController: cc, gDBView: view, threadTree: { selectedIndex: 0 }, gFolder: {},
    top: { document: { getElementById: () => null } } };
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), {
    addWinRestorer: (_w, fn) => aufraeumen.push(fn), isScheduledFolder: () => geplant,
  });
  ich.hookOpenThread(win);
  return { ich, win, cc, ruf, orig, aufraeumen };
}

test("Konversation öffnen: zugeklappt ein Fenster mit der neuesten Mail (Mittelklick und Umschalt gehen mit)", () => {
  const s = oeffnen();
  s.cc._callbackCommands.cmd_openMessage({ button: 1, shiftKey: true });
  assert.deepEqual(roh(s.ruf), [["fenster", [3], true, true]]);
});

test("Konversation öffnen: aufgeklappt, Einzelmail und mehrere gewählt bleiben bei Thunderbird", () => {
  for (const opt of [{ offen: true }, { mails: [1] }]) {
    const s = oeffnen(opt);
    assert.equal(s.cc._callbackCommands.cmd_openMessage(), "orig");
  }
  const s = oeffnen();
  s.win.gDBView.selection.count = 2;
  assert.equal(s.cc._callbackCommands.cmd_openMessage(), "orig");
  s.win.gDBView = { get selection() { throw new Error("weg"); } };
  assert.equal(s.cc._callbackCommands.cmd_openMessage(), "orig");
});

test("Konversation öffnen: in „Send Later“ zum Bearbeiten; nur einmal umhüllt, Aufräumen stellt her", () => {
  const s = oeffnen({ geplant: true });
  s.cc._callbackCommands.cmd_openMessage();
  assert.deepEqual(s.ruf, [["cmd_editDraftMsg"]]);
  const huelle = s.cc._callbackCommands.cmd_openMessage;
  s.ich.hookOpenThread(s.win);
  assert.equal(s.cc._callbackCommands.cmd_openMessage, huelle);
  assert.equal(s.aufraeumen.length, 1);
  s.aufraeumen[0]();
  assert.equal(s.cc._callbackCommands.cmd_openMessage, s.orig);
});

// ---- Ordner eines Kontos per Ziehen umsortieren ----

const KEIN_PLATZ = 0x7fffffff;
const OPREF = "extensions.mailcards.foldersOrdered";

function ziehen() {
  const x = lade();
  x.context.Ci.nsIMsgFolder.NO_SORT_VALUE = KEIN_PLATZ;
  const server = { key: "s1" };
  const wurzel = { isServer: true, server, name: "Konto" };
  const ordner = {};
  const neu = (name, parent = wurzel) => (ordner[name] = { name, URI: name, server, parent, isServer: false, userSortOrder: KEIN_PLATZ,
    isAncestorOf: f => f.parent === ordner[name], QueryInterface() { return this; } });
  ["Inbox", "Sent", "Arbeit"].forEach(n => neu(n));
  neu("Unter", ordner.Arbeit);
  const liste = [];
  const zeile = (name, order, attrs = []) => {
    const r = { uri: name, modeName: "all", style: { order: String(order) }, localName: "li",
      hasAttribute: a => attrs.includes(a),
      querySelector: s => (s == ":scope > .container" ? { getBoundingClientRect: () => ({ left: 0, top: 0 }) } : null),
      setAttribute: (a, v) => ruf.push([a, name, v]), removeAttribute: a => ruf.push([a, name, null]),
      classList: { contains: () => false }, closest: s => (s == "li" ? r : { querySelector: () => ({ children: liste }) }) };
    return r;
  };
  const rows = { Inbox: zeile("Inbox", 1), Sent: zeile("Sent", 2), Arbeit: zeile("Arbeit", 3), Unter: zeile("Unter", 1),
    "Starred": zeile("Starred", 0, ["data-mc-starred-account"]) };
  ordner.Starred = neu("Starred");
  liste.push(rows.Starred, rows.Inbox, rows.Sent, rows.Arbeit);
  const MailServices = vm.runInContext("MailServices", x.context);
  MailServices.folderLookup = { getFolderForURL: uri => ordner[uri] };
  MailServices.accounts = { getIncomingServer: () => ({ rootFolder: { get descendants() { return Object.values(ordner); } } }) };
  // je Ereignis erst die Lauscher der Einfangphase, dann die übrigen (nicht nach stopPropagation)
  const hoerer = [], uhr = new Map(), ruf = [];
  const ziel = { addEventListener: (t, fn, fang = false) => hoerer.push({ t, fn, fang }),
    removeEventListener: (t, fn, fang = false) => {
      const i = hoerer.findIndex(h => h.t == t && h.fn == fn && h.fang == fang);
      i >= 0 && hoerer.splice(i, 1);
    } };
  const melde = (t, ev = {}) => {
    for (const h of hoerer.filter(h => h.t == t).sort((a, b) => b.fang - a.fang)) {
      ev.gestoppt || h.fn(ev);
    }
    return ev;
  };
  const tree = { ...ziel, selection: new Map(), rows: Object.values(rows), querySelector: () => null,
    set selectedIndex(i) { ruf.push(["gewählt", this.rows[i].uri]); } };
  let nr = 0;
  const win = { ...ziel, setTimeout: (fn, ms) => (uhr.set(++nr, { fn, ms }), nr), clearTimeout: id => uhr.delete(id),
    folderPane: {
      _calculateElementPosition: () => ({ targetCenter: 100, quarterOfHeight: 5, targetTop: 90, targetBottom: 110, targetInline: 7 }),
      _timedExpand() {}, _clearCollapseTimer() {}, _clearDropTarget() {}, _clearDragTarget() {}, _autoExpandedRows: [1],
      _dropIndicator: { hidden: true },
      setOrderToRowInAllModes: (f, o) => ruf.push(["platz", f.name, o]),
    } };
  const ab = vm.runInContext("folderReorder", x.context)(win, tree, () => ruf.push(["neu"]));
  const ereignis = (quelle, ziel, y, { effekt = "move", anzahl = 1, typ = "text/x-moz-folder" } = {}) => {
    const ev = { genommen: false, gestoppt: false, clientX: 0, clientY: y, target: rows[ziel],
      preventDefault() { this.genommen = this.defaultPrevented = true; }, stopPropagation() { this.gestoppt = true; },
      dataTransfer: { setDragImage() {}, mozItemCount: anzahl, dropEffect: effekt, mozTypesAt: () => [typ], mozGetDataAt: () => ordner[quelle] } };
    return ev;
  };
  const ablaufen = () => {
    const faellig = [...uhr.values()];
    uhr.clear();
    faellig.forEach(u => u.fn());
    return faellig.map(u => u.ms);
  };
  return { x, ab, hoerer, ruf, melde, ablaufen, tree, rows, liste, ordner, ereignis, tue: melde, win };
}

test("Ordner ziehen: am oberen Rand davor – Linie zeigen, beim Ablegen Plätze im Abstand 100 und Konto merken", () => {
  const z = ziehen();
  const ueber = z.tue("dragover", z.ereignis("Arbeit", "Inbox", 80));
  assert.equal(ueber.genommen, true);
  assert.equal(ueber.dataTransfer.dropEffect, "move");
  assert.deepEqual(z.ruf, [["mc-drop", "Inbox", "before"]]);
  z.ruf.length = 0;
  z.tue("drop", z.ereignis("Arbeit", "Inbox", 80));
  // die Linie bleibt kurz stehen, erst danach wird umsortiert und der Ordner gewählt
  assert.deepEqual(z.ruf, [["mc-drop", "Inbox", "before"]]);
  z.ruf.length = 0;
  assert.deepEqual(z.ablaufen(), [150]);
  assert.deepEqual(roh(z.ruf), [["mc-drop", "Inbox", null], ["platz", "Arbeit", 100], ["platz", "Inbox", 200], ["platz", "Sent", 300],
    ["neu"], ["gewählt", "Arbeit"]]);
  assert.equal(z.ordner.Sent.userSortOrder, 300);
  assert.equal(z.x.prefs.get(OPREF), "s1");
  assert.equal(z.win.folderPane._autoExpandedRows.length, 0);
});

test("Ordner ziehen: wo sich nichts ändert, vor „Starred“ oder in einen Unterordner keine Linie und nichts ablegen", () => {
  const z = ziehen();
  for (const [quelle, ziel, y] of [["Inbox", "Sent", 80], ["Arbeit", "Starred", 80], ["Sent", "Unter", 80]]) {
    const ueber = z.tue("dragover", z.ereignis(quelle, ziel, y));
    assert.equal(ueber.genommen, true, ziel);
    assert.equal(ueber.dataTransfer.dropEffect, "none", ziel);
    z.tue("drop", z.ereignis(quelle, ziel, y));
  }
  assert.deepEqual(z.ablaufen(), []);
  assert.deepEqual(z.ruf, []);
  assert.equal(z.x.prefs.get(OPREF), undefined);
});

test("Ordner ziehen: Zeilenmitte, Kopieren, mehrere, Mails und Unterordner untereinander macht Thunderbird", () => {
  const z = ziehen();
  for (const ev of [z.ereignis("Arbeit", "Inbox", 100), z.ereignis("Arbeit", "Inbox", 80, { effekt: "copy" }),
    z.ereignis("Arbeit", "Inbox", 80, { anzahl: 2 }), z.ereignis("Arbeit", "Inbox", 80, { typ: "text/x-moz-message" }),
    z.ereignis("Inbox", "Inbox", 80), z.ereignis("Arbeit", "Unter", 80), z.ereignis("Unter", "Unter", 80)]) {
    z.tue("dragover", ev);
    assert.equal(ev.genommen, false);
  }
  assert.deepEqual(z.ruf, []);
});

test("Ordner ziehen: „Starred“ lässt sich nicht greifen, auch nicht in einer Mehrfachauswahl", () => {
  const z = ziehen();
  assert.equal(z.tue("dragstart", z.ereignis("Starred", "Starred", 0)).genommen, true);
  assert.equal(z.tue("dragstart", z.ereignis("Inbox", "Inbox", 0)).genommen, false);
  z.tree.selection.set(z.rows.Inbox, z.rows.Inbox);
  z.tree.selection.set(z.rows.Starred, z.rows.Starred);
  assert.equal(z.tue("dragstart", z.ereignis("Inbox", "Inbox", 0)).genommen, true);
});

test("Ordner ziehen: Zurücksetzen behält nur Konten mit verbliebenen Plätzen; Aufräumen meldet alles ab", () => {
  const z = ziehen();
  z.x.prefs.set(OPREF, "s1");
  z.melde("folder-sort-order-restored");
  assert.equal(z.x.prefs.get(OPREF), "");
  z.x.prefs.set(OPREF, "s1");
  z.ordner.Sent.userSortOrder = 100;
  z.melde("folder-sort-order-restored");
  assert.equal(z.x.prefs.get(OPREF), "s1");
  z.ab();
  assert.equal(z.hoerer.length, 0);
});

// ---- Popover des Warndreiecks: Aufbau, Füllen, Fokus ----

function element(tag) {
  const e = {
    tag, className: "", kinder: [], dataset: {}, attrs: {}, hoerer: new Map(), hidden: false, textContent: "", state: "closed",
    append(...k) { e.kinder.push(...k); }, replaceChildren(...k) { e.kinder = k; },
    setAttribute(n, v) { e.attrs[n] = v; }, removeAttribute(n) { delete e.attrs[n]; },
    addEventListener(t, fn) { e.hoerer.set(t, fn); },
    querySelector(s) {
      for (const k of e.kinder) {
        const tref = "." + k.className == s ? k : k.querySelector(s);
        if (tref) return tref;
      }
      return null;
    },
    contains: x => x === e || e.kinder.some(k => k.contains(x)),
    focus() { e.fokus = true; },
    hidePopup() { e.state = "closed"; e.versteckt = (e.versteckt || 0) + 1; },
    openPopup(...a) { e.state = "open"; e.auf = a; },
  };
  return e;
}

function warnfenster({ inhalt = { zeile: "Offline", knoepfe: ["online"] } } = {}) {
  const x = mit();
  const lage = { inhalt };
  x.context.kontoWarnInhalt = () => lage.inhalt;
  x.hole("KontoStatus").zustand = () => ({});
  konten(x, { s1: { prettyName: "Arbeit" } });
  const root = element("html");
  const doc = { documentElement: root, activeElement: null, defaultView: {}, querySelector: () => null,
    getElementById: id => root.kinder.find(k => k.id == id) || null,
    createElement: t => Object.assign(element(t), { ownerDocument: doc }),
    createXULElement: t => Object.assign(element(t), { ownerDocument: doc }) };
  const btn = { dataset: { serverKey: "s1" }, ownerDocument: doc };
  return { x, lage, doc, root, btn, oeffne: x.hole("kontoWarnOeffnen") };
}

test("Warndreieck-Popover: je Dokument eines, mit Zeile und Knöpfen; erneutes Öffnen baut nicht neu", () => {
  const w = warnfenster({ inhalt: { zeile: "Keine Verbindung", text: "Zeitüberschreitung", knoepfe: ["nochmal", "einstellungen"] } });
  const panel = w.oeffne(w.btn, false);
  assert.equal(panel.state, "open");
  assert.equal(panel.auf[0], w.btn);
  assert.equal(panel.querySelector(".mc-warn-line").textContent, "Keine Verbindung");
  assert.equal(panel.querySelector(".mc-warn-detail").hidden, false);
  const knoepfe = panel.querySelector(".mc-warn-buttons").kinder;
  assert.deepEqual(roh(knoepfe.map(b => [b.dataset.what, b.textContent])), [["nochmal", "Try Again"], ["einstellungen", "Account Settings…"]]);
  assert.equal(w.oeffne(w.btn, false), panel);
  assert.equal(panel.querySelector(".mc-warn-buttons").kinder[0], knoepfe[0]);
  assert.equal(w.root.kinder.length, 1);
});

test("Warndreieck-Popover: ohne Text keine Detailzeile; ist der Fehler weg, schließt es", () => {
  const w = warnfenster();
  const panel = w.oeffne(w.btn, false);
  assert.equal(panel.querySelector(".mc-warn-detail").hidden, true);
  w.lage.inhalt = null;
  w.x.hole("kontoWarnFuellen")(panel, w.btn);
  assert.equal(panel.versteckt, 1);
});

test("Warndreieck-Popover: per Taste Fokus auf den ersten Knopf und danach zurück, per Maus nur, wenn er darin stand", () => {
  const w = warnfenster();
  let zurueck = 0;
  const panel = w.oeffne(w.btn, true, () => zurueck++);
  panel.hoerer.get("popupshown")();
  assert.equal(panel.querySelector(".mc-warn-button").fokus, true);
  panel.hoerer.get("popuphidden")();
  assert.equal(zurueck, 1);
  panel.hoerer.get("popuphidden")();
  assert.equal(zurueck, 1, "Merker „per Taste“ ist gelöscht");
  w.doc.activeElement = panel.querySelector(".mc-warn-button");
  panel.hoerer.get("popuphidden")();
  assert.equal(zurueck, 2);
});

test("Warndreieck-Popover: Knopfklick schließt und führt aus (Fehler nur ins Protokoll), Esc schließt", () => {
  const w = warnfenster();
  const getan = [];
  w.x.context.kontoWarnAktion = (_win, what, key) => {
    getan.push([what, key]);
    throw new Error("kaputt");
  };
  const panel = w.oeffne(w.btn, false);
  const reihe = panel.querySelector(".mc-warn-buttons");
  const klick = what => reihe.hoerer.get("click")({ target: { closest: () => what && { dataset: { what } } } });
  klick(null);
  assert.equal(panel.state, "open");
  assert.doesNotThrow(() => klick("online"));
  assert.deepEqual(getan, [["online", "s1"]]);
  assert.equal(panel.state, "closed");
  w.oeffne(w.btn, false);
  let verhindert = false;
  panel.hoerer.get("keydown")({ key: "Escape", preventDefault: () => (verhindert = true) });
  assert.equal(panel.state, "closed");
  assert.equal(verhindert, true);
});

// ---- Neue Mails: Zahl hüpft, Karte gleitet ein, Fäden rücken nach oben ----

function ankunft({ sortType = 29, ruhig = false, faden = 2 } = {}) {
  const x = lade();
  x.context.Ci.nsMsgViewSortType.byDate = 18;
  const hoerer = new Set(), uhr = [], animiert = [], aufraeumen = [];
  let sortiert = 0, beobachter;
  vm.runInContext("MailServices", x.context).mfn = { msgAdded: 2, addListener: l => hoerer.add(l), removeListener: l => hoerer.delete(l) };
  x.context.Services.wm.getMostRecentWindow = () => ({ matchMedia: () => ({ matches: ruhig }) });
  const ordner = {};
  const tree = {};
  const karte = { animate: (...a) => animiert.push(["karte", a[1].duration]) };
  const win = {
    document: { getElementById: () => tree }, gFolder: ordner, addEventListener() {},
    gViewWrapper: { showThreaded: true, _underlyingFolders: [] },
    gDBView: { sortType, getThreadContainingMsgHdr: () => ({ numChildren: faden }), findIndexOfMsgHdr: () => 0 },
    threadTree: { getRowAtIndex: () => ({ querySelector: () => karte }) },
    setTimeout: (fn, ms) => uhr.push({ fn, ms }),
    MutationObserver: class { constructor(fn) { beobachter = fn; } observe() {} disconnect() { beobachter = null; } },
  };
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), {
    addWinRestorer: (_w, fn) => aufraeumen.push(fn), resortView: () => sortiert++,
  });
  ich.hookArrivals(win);
  const laufen = () => uhr.splice(0).forEach(z => z.fn());
  return { ich, win, tree, ordner, hoerer, uhr, animiert, aufraeumen, laufen, sortiert: () => sortiert,
    aenderung: r => beobachter?.(r), neu: (hdr = { folder: ordner }) => [...hoerer].forEach(l => l.msgAdded(hdr)) };
}

test("Neue Mail: Karte gleitet ein; mehrere auf einmal sortieren einen Faden nur einmal neu", () => {
  const a = ankunft();
  a.neu();
  a.neu();
  assert.equal(a.uhr.filter(z => z.ms == 200).length, 1);
  a.laufen();
  assert.equal(a.sortiert(), 1);
  assert.deepEqual(a.animiert, [["karte", 250], ["karte", 250]]);
});

test("Neue Mail: nach Datum sortiert, ohne älteren Faden oder in fremdem Ordner kein Neu-Sortieren", () => {
  for (const [opt, hdr] of [[{ sortType: 18 }], [{ faden: 1 }], [{}, { folder: {} }]]) {
    const a = ankunft(opt);
    a.neu(hdr);
    a.laufen();
    assert.equal(a.sortiert(), 0, JSON.stringify(opt));
  }
});

test("Neue Mail: bei „Bewegung reduzieren“ keine Animation, sortiert wird trotzdem", () => {
  const a = ankunft({ ruhig: true });
  a.neu();
  a.laufen();
  assert.deepEqual(a.animiert, []);
  assert.equal(a.sortiert(), 1);
});

test("Ungelesen-Zahl: nur eine sichtbare Zahl mit Ziffern hüpft, je Änderung einmal", () => {
  const a = ankunft();
  let huepfer = 0;
  const zahl = (text, sichtbar = true) => ({ textContent: text, getClientRects: () => (sichtbar ? [1] : []), animate: () => huepfer++ });
  const rec = badge => ({ target: { nodeType: 3, parentElement: { closest: () => badge } } });
  const drei = zahl("3");
  a.aenderung([rec(drei), rec(drei), rec(zahl("")), rec(zahl("5", false)), rec(null)]);
  assert.equal(huepfer, 1);
});

test("Neue Mail: nur einmal je Ordnerliste angehängt, Aufräumen meldet ab", () => {
  const a = ankunft();
  a.ich.hookArrivals(a.win);
  assert.equal(a.hoerer.size, 1);
  a.aufraeumen.forEach(fn => fn());
  assert.equal(a.hoerer.size, 0);
  assert.equal(a.tree.__mcArrivals, undefined);
});

// ---- „Send Later“: Liste nach Sendezeit, Entwürfe mit eigenem Ordner öffnen ----

function geplantAnsicht({ geplant = true, gewaehlt = [] } = {}) {
  const x = lade();
  Object.assign(x.context.Ci.nsMsgViewSortType, { byDate: 18, byCustom: 40 });
  Object.assign(x.context.Ci.nsMsgViewSortOrder, { ascending: 1, descending: 2 });
  Object.assign(x.context.Ci.nsIMsgCompFormat, { Default: 0, OppositeOfDefault: 4 });
  x.context.Ci.nsIMsgCompType.Draft = 9;
  const lage = { geplant };
  const ruf = [], aufraeumen = [];
  let handler;
  const info = {};
  const view = { addColumnHandler: (n, h) => (ruf.push(["spalte", n]), (handler = h)), sort: (t, o) => ruf.push(["sort", t, o]) };
  const basis = { sort: (c, o) => ruf.push(["thunderbird sort", c, o]) };
  const wrapper = Object.assign(Object.create(basis), { dbView: view, listener: { onSortChanged: () => ruf.push(["gemeldet"]) },
    refresh: () => ruf.push(["neu"]) });
  const onCreatedView = () => "erzeugt";
  const isCommandEnabled = () => "tb-enabled";
  const doCommand = () => "tb-do";
  const listener = { onCreatedView };
  const cc = { isCommandEnabled, doCommand };
  const win = { dbViewWrapperListener: listener, commandController: cc, gViewWrapper: wrapper,
    gFolder: { msgDatabase: { dBFolderInfo: info } },
    gDBView: { get numSelected() { return gewaehlt.length; }, getSelectedMsgHdrs: () => gewaehlt },
    top: { ComposeMessage: (...a) => ruf.push(["verfassen", ...a]) } };
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), {
    isScheduledFolder: () => lage.geplant, scheduledTerm() {}, attachmentTerm() {}, addWinRestorer: (_w, fn) => aufraeumen.push(fn),
  });
  ich.hookScheduledView(win);
  return { x, ich, win, cc, listener, wrapper, ruf, info, lage, aufraeumen, handler: () => handler,
    original: { onCreatedView, isCommandEnabled, doCommand } };
}

test("Send Later: nach Sendezeit aufsteigend, nach außen „nach Datum“; „Date“ im Menü dreht die Sendezeit", () => {
  const g = geplantAnsicht();
  assert.deepEqual(roh(g.ruf), [["neu"]]);
  g.ruf.length = 0;
  assert.equal(g.listener.onCreatedView(), "erzeugt");
  assert.deepEqual(roh(g.ruf), [["spalte", "mcSendAt"], ["sort", 40, 1]]);
  assert.deepEqual(roh(g.wrapper._sort), [[18, 1]]);
  assert.equal(g.info.sortType, 18);
  g.ruf.length = 0;
  g.wrapper.sort("dateCol", 2);
  assert.deepEqual(roh(g.ruf), [["sort", 40, 2], ["gemeldet"]]);
  g.ruf.length = 0;
  g.wrapper.sort("subjectCol", 1);
  assert.deepEqual(roh(g.ruf), [["thunderbird sort", "subjectCol", 1]]);
});

test("Send Later: die Sortierspalte liefert die Sendezeit (Sekunden als Zahl)", () => {
  const g = geplantAnsicht();
  g.listener.onCreatedView();
  g.x.hole = vm.runInContext("SendLater", g.x.context);
  g.x.hole.scheduledAt = () => 1234567;
  const h = g.handler();
  assert.equal(h.getCellText({}), "1234567");
  assert.equal(h.getSortStringForRow({}), "1234567");
  assert.equal(h.getSortLongForRow({}), 1234);
  assert.equal(h.isString(), false);
});

test("Send Later: „Bearbeiten“ je gewählter Mail mit ihrem eigenen Ordner; anderswo alles wie bei Thunderbird", () => {
  const ordner = { getUriForMsg: h => `uri:${h.k}` };
  const g = geplantAnsicht({ gewaehlt: [{ k: 1, folder: ordner }, { k: 2, folder: ordner }] });
  g.ruf.length = 0;
  assert.equal(g.cc.isCommandEnabled("cmd_editDraftMsg"), true);
  g.cc.doCommand("cmd_editDraftMsg", { shiftKey: true });
  assert.deepEqual(g.ruf.map(r => [r[0], r[1], r[2], roh(r[4])]), [["verfassen", 9, 4, ["uri:1"]], ["verfassen", 9, 4, ["uri:2"]]]);
  assert.equal(g.cc.isCommandEnabled("cmd_delete"), "tb-enabled");
  g.lage.geplant = false;
  assert.equal(g.cc.isCommandEnabled("cmd_editDraftMsg"), "tb-enabled");
  assert.equal(g.cc.doCommand("cmd_editDraftMsg"), "tb-do");
});

test("Send Later: nur einmal angehängt, Aufräumen gibt Thunderbirds Funktionen zurück", () => {
  const g = geplantAnsicht({ geplant: false });
  assert.deepEqual(g.ruf, []);
  g.ich.hookScheduledView(g.win);
  assert.equal(g.aufraeumen.length, 1);
  g.aufraeumen[0]();
  assert.equal(g.listener.onCreatedView, g.original.onCreatedView);
  assert.equal(g.cc.isCommandEnabled, g.original.isCommandEnabled);
  assert.equal(g.cc.doCommand, g.original.doCommand);
  assert.equal(g.listener.__mcScheduled, undefined);
});

// ---- Hinweis der leeren Liste ----

test("Leere Liste: „geladen“ erst, wenn der Ordner offen, fertig gesucht und gelesen ist", () => {
  const { CardEnhancer } = lade();
  const attrs = new Set(), hoerer = new Map(), aufraeumen = [];
  const tree = { toggleAttribute: (n, on) => (on ? attrs.add(n) : attrs.delete(n)), removeAttribute: n => attrs.delete(n),
    addEventListener: (t, fn) => hoerer.set(t, fn), removeEventListener: t => hoerer.delete(t) };
  const seite = {};
  const ich = Object.assign(Object.create(CardEnhancer.prototype), { addWinRestorer: (_w, fn) => aufraeumen.push(fn) });
  ich.hookListPlaceholder({ threadTree: tree, wrappedJSObject: seite });
  const zeigen = () => (hoerer.get("showplaceholder")(), attrs.has("data-mc-loaded"));
  assert.equal(zeigen(), false);
  seite.gViewWrapper = { searching: true };
  seite.dbViewWrapperListener = { allMessagesLoaded: true };
  assert.equal(zeigen(), false);
  seite.gViewWrapper.searching = false;
  assert.equal(zeigen(), true);
  seite.dbViewWrapperListener.allMessagesLoaded = false;
  assert.equal(zeigen(), false);
  aufraeumen.forEach(fn => fn());
  assert.equal(hoerer.size, 0);
});

// ---- Listenkopf bei Ordnerwechsel und laufender Suche ----

function ordnerEreignisse({ suche = false, begriff = "" } = {}) {
  const x = lade();
  const ruf = [], uhr = [], hoerer = new Map(), aufraeumen = [];
  const top = {};
  const tph = { onFolderSelected: () => "gewaehlt", updateMessageCount: () => "gezaehlt" };
  const jsTree = { rowCountChanged: () => "zeilen", invalidate: () => "neu" };
  const orig = { ...tph, ...jsTree };
  const win = { browsingContext: { topChromeWindow: top }, threadPaneHeader: tph, threadPane: { _jsTree: jsTree },
    gFolder: { URI: "ordner://neu" }, folderTree: { addEventListener: (t, fn) => hoerer.set("baum " + t, fn), removeEventListener: t => hoerer.delete("baum " + t) },
    setTimeout: (fn, ms) => uhr.push({ fn, ms }), clearTimeout() {},
    addEventListener: (t, fn) => hoerer.set(`${t} ${hoerer.size}`, fn),
    removeEventListener: (t, fn) => { for (const [k, v] of hoerer) if (v === fn) hoerer.delete(k); } };
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), {
    mailSearchTerm: begriff, isSearchFolder: () => suche, ownsSearch: () => true, updateListHeader: () => ruf.push(["kopf"]),
    searchGroupView: () => ruf.push(["klammern"]), mailSearch: (_t, b) => ruf.push(["suchen", b]), addWinRestorer: (_w, fn) => aufraeumen.push(fn),
  });
  ich.hookFolderEvents(win);
  const laufen = () => uhr.splice(0).forEach(z => z.fn());
  const wechsel = () => { for (const [k, fn] of hoerer) if (k.startsWith("folderURIChanged")) fn(); };
  return { ich, win, top, tph, jsTree, orig, ruf, uhr, hoerer, aufraeumen, laufen, wechsel };
}

test("Listenkopf: bei Ordnerwahl und neuer Anzahl nachziehen, Thunderbirds Ergebnis bleibt", () => {
  const o = ordnerEreignisse();
  o.laufen();
  o.ruf.length = 0;
  assert.equal(o.tph.onFolderSelected(), "gewaehlt");
  assert.equal(o.tph.updateMessageCount(), "gezaehlt");
  o.laufen();
  assert.equal(o.ruf.length, 2);
  assert.equal(o.jsTree.rowCountChanged(), "zeilen");
  assert.equal(o.uhr.length, 0, "kein Suchordner: kein Nachziehen je Zeile");
});

test("Listenkopf: während einer Suche Zeilenänderungen gesammelt nach 150 ms", () => {
  const o = ordnerEreignisse({ suche: true });
  o.laufen();
  o.ruf.length = 0;
  o.jsTree.rowCountChanged();
  o.jsTree.invalidate();
  o.jsTree.rowCountChanged();
  assert.deepEqual(o.uhr.map(z => z.ms), [150]);
  o.laufen();
  assert.equal(o.ruf.length, 1);
  o.jsTree.invalidate();
  assert.equal(o.uhr.length, 1);
});

test("Ordnerwechsel während der Suche: dort weitersuchen; läuft ein Menübefehl, erst danach", () => {
  const o = ordnerEreignisse({ begriff: "rechnung" });
  o.wechsel();
  assert.deepEqual(o.ruf, [["suchen", "rechnung"]]);
  assert.deepEqual([o.ich.searchAllMailboxes, o.ich.searchScopeKey, o.ich.searchPrevURI], [false, "folder", "ordner://neu"]);
  o.ruf.length = 0;
  o.top.__mcHoldSearch = true;
  o.wechsel();
  assert.deepEqual(o.ruf, []);
  o.top.__mcHoldSearch = false;
  o.top.__mcSearchLeave();
  assert.deepEqual(o.ruf, [["suchen", "rechnung"]]);
});

test("Ordnerwechsel: ohne Suche nichts, im Suchordner nur die Klammern; Aufräumen stellt alles zurück", () => {
  const ohne = ordnerEreignisse();
  ohne.wechsel();
  assert.deepEqual(ohne.ruf, []);
  const o = ordnerEreignisse({ suche: true, begriff: "x" });
  o.wechsel();
  assert.deepEqual(o.ruf, [["klammern"]]);
  o.aufraeumen.forEach(fn => fn());
  assert.equal(o.hoerer.size, 0);
  assert.equal(o.tph.onFolderSelected, o.orig.onFolderSelected);
  assert.equal(o.tph.updateMessageCount, o.orig.updateMessageCount);
  assert.equal(o.jsTree.rowCountChanged, o.orig.rowCountChanged);
  assert.equal(o.jsTree.invalidate, o.orig.invalidate);
  assert.equal(o.tph.__mcHooked, undefined);
});

// ---- Fenster-Attrappe mit Knoten (Menüs, Knopfzeile) ----

function knoten(tag, id = "") {
  const k = {
    localName: tag, id, className: "", children: [], parentNode: null, attrs: {}, dataset: {}, hidden: false, disabled: false,
    hoerer: new Map(), textContent: "", style: { setProperty() {} },
    setAttribute(n, v) { this.attrs[n] = String(v); },
    getAttribute(n) { return this.attrs[n] ?? null; },
    hasAttribute(n) { return n in this.attrs; },
    removeAttribute(n) { delete this.attrs[n]; },
    toggleAttribute(n, on) { on ? (this.attrs[n] = "") : delete this.attrs[n]; },
    addEventListener(t, fn) { this.hoerer.set(t, fn); },
    removeEventListener(t) { this.hoerer.delete(t); },
    openPopup(...a) { this.auf = a; },
    remove() {
      const geschwister = this.parentNode?.children;
      if (geschwister) geschwister.splice(geschwister.indexOf(this), 1);
      this.parentNode = null;
    },
    rein(kinder) {
      kinder.forEach(c => { c.remove(); c.parentNode = this; });
      return kinder;
    },
    append(...c) { this.children.push(...this.rein(c)); },
    prepend(...c) { this.children.unshift(...this.rein(c)); },
    after(...c) {
      const p = this.parentNode;
      p.rein(c);
      p.children.splice(p.children.indexOf(this) + 1, 0, ...c);
    },
    alle() { return this.children.flatMap(c => [c, ...c.alle()]); },
  };
  return k;
}

function dokument(wurzel) {
  return {
    documentElement: wurzel,
    getElementById: id => wurzel.alle().find(k => k.id == id) || null,
    createXULElement: t => knoten(t),
    querySelector: () => null,
  };
}

// ---- Drei-Punkte-Menü: Ansichtswahl ausblenden ----

test("Kopfmenü: Tabelle/Karten, „Ausblenden“ und Trennlinien weg; alte „Kontaktfoto“-Zeile entfernt; Aufräumen zeigt wieder", () => {
  const { CardEnhancer } = lade();
  const wurzel = knoten("root"), popup = knoten("menupopup", "threadPaneDisplayContext");
  const ids = ["threadPaneTableView", "threadPaneCardsView", "separatorBeforeHideThreadHeaderOption", "separatorAfterSortOptions", "mcContactPhoto"];
  wurzel.append(popup, ...ids.map(id => knoten("menuitem", id)));
  const hide = knoten("menuitem", "hide");
  popup.querySelector = () => hide;
  const doc = dokument(wurzel);
  const aufraeumen = [];
  const ich = Object.assign(Object.create(CardEnhancer.prototype), { addWinRestorer: (_w, fn) => aufraeumen.push(fn) });
  ich.hookViewChoice(doc);
  ich.hookViewChoice(doc);
  const versteckt = () => [...ids.slice(0, 4).map(id => doc.getElementById(id).hidden), hide.hidden];
  assert.deepEqual(versteckt(), [true, true, true, true, true]);
  assert.equal(doc.getElementById("mcContactPhoto"), null);
  assert.equal(aufraeumen.length, 1);
  aufraeumen[0]();
  assert.deepEqual(versteckt(), [false, false, false, false, false]);
  assert.equal(popup.__mcViewChoice, undefined);
});

// ---- Menü „Sort by“ ----

function sortierMenue() {
  const x = lade();
  Object.assign(x.context.Ci.nsMsgViewSortOrder, { ascending: 1, descending: 2 });
  const choices = vm.runInContext("SORT_CHOICES", x.context);
  const wurzel = knoten("root"), home = knoten("menu", "threadPaneSortMenu"), popup = knoten("menupopup", "menu_threadPaneSortPopup");
  wurzel.append(home);
  home.append(popup);
  const eintrag = (id, label, sortby = false) => {
    const e = knoten("menuitem", id);
    if (label) e.setAttribute("label", label);
    if (sortby) e.setAttribute("name", "sortby");
    return e;
  };
  const byKey = k => `threadPaneSortBy${k}Menuitem`;
  // Thunderbirds Folge: Zusatz zuerst, dann die üblichen rückwärts
  popup.append(eintrag(byKey("Extra"), "Extra", true), ...[...choices].reverse().map(([k]) => eintrag(byKey(k), k, true)),
    eintrag("threadPaneSortAscending", "Ascending"), eintrag("threadPaneSortDescending", "Descending"),
    eintrag("threadPaneSortAfterDescendingSeparator"), eintrag("threadPaneSortThreaded", "Threaded"),
    eintrag("threadPaneSortUnthreaded", "Unthreaded"), eintrag("threadPaneGroupBySort", "Grouped"));
  popup.querySelectorAll = () => popup.children.filter(c => c.getAttribute("name") == "sortby");
  popup.querySelector = () => popup.children.find(c => c.getAttribute("name") == "sortby" && c.hasAttribute("checked")) || null;
  popup.hidePopup = () => (popup.zu = true);
  const doc = dokument(wurzel), angewandt = [], aufraeumen = [];
  doc.defaultView = { name: "fenster" };
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), {
    applySortOrderToAll: (_w, o) => angewandt.push(o), addWinRestorer: (_w, fn) => aufraeumen.push(fn),
  });
  const vorher = popup.children.map(c => c.id);
  ich.hookSortMenu(doc);
  const el = id => doc.getElementById(id);
  const zeigen = () => popup.hoerer.get("popupshowing")({ target: popup });
  return { x, ich, doc, popup, home, el, byKey, choices, vorher, angewandt, aufraeumen, zeigen };
}

test("Sortiermenü: Apples Reihenfolge vorn, Gruppierung umbenannt, „Newest on Top/Bottom“ hinter der Richtung", () => {
  const s = sortierMenue();
  assert.deepEqual(s.popup.children.slice(0, s.choices.length + 1).map(c => c.id),
    [...s.choices.map(([k]) => s.byKey(k)), s.byKey("Extra")]);
  assert.deepEqual(["threadPaneSortThreaded", "threadPaneSortUnthreaded", "threadPaneGroupBySort"].map(id => s.el(id).getAttribute("label")),
    ["Organize by Conversation", "Individual Messages", "In Sections"]);
  const ids = s.popup.children.map(c => c.id);
  const i = ids.indexOf("threadPaneSortAfterDescendingSeparator");
  assert.deepEqual(ids.slice(i + 1, i + 4), ["mcSortNewestOnTop", "mcSortNewestOnBottom", "mcSortDefaultOrderSeparator"]);
  let gestoppt = false;
  s.el("mcSortNewestOnBottom").hoerer.get("command")({ stopPropagation: () => (gestoppt = true) });
  assert.deepEqual([s.angewandt, gestoppt], [[1], true]);
});

test("Sortiermenü beim Öffnen: Unübliches nur, wenn aktiv; Haken der Standardrichtung; Richtung je Sortierung benannt", () => {
  const s = sortierMenue();
  s.zeigen();
  assert.equal(s.el(s.byKey("Extra")).hidden, true);
  assert.equal(s.el("mcSortNewestOnTop").getAttribute("checked"), "true");
  assert.equal(s.el("mcSortNewestOnBottom").getAttribute("checked"), null);
  assert.equal(s.el("threadPaneSortAscending").getAttribute("label"), "Ascending");
  s.el(s.byKey("Date")).setAttribute("checked", "true");
  s.x.prefs.set("mailnews.default_sort_order", 1);
  s.zeigen();
  assert.equal(s.el("threadPaneSortAscending").getAttribute("label"), "Oldest Message on Top");
  assert.equal(s.el("threadPaneSortDescending").getAttribute("label"), "Newest Message on Top");
  assert.equal(s.el("mcSortNewestOnBottom").getAttribute("checked"), "true");
  assert.equal(s.el("mcSortNewestOnTop").getAttribute("checked"), null);
  s.el(s.byKey("Date")).removeAttribute("checked");
  s.el(s.byKey("Extra")).setAttribute("checked", "true");
  s.zeigen();
  assert.equal(s.el(s.byKey("Extra")).hidden, false);
  assert.equal(s.el("threadPaneSortDescending").getAttribute("label"), "Descending");
});

test("Sortiermenü: Aufräumen stellt Folge, Namen und Sichtbarkeit her, auch bei gerade direkt geöffnetem Menü", () => {
  const s = sortierMenue();
  s.zeigen();
  s.popup.remove();
  s.aufraeumen.forEach(fn => fn());
  assert.equal(s.popup.zu, true);
  assert.equal(s.popup.parentNode, s.home);
  assert.deepEqual(s.popup.children.map(c => c.id), s.vorher);
  assert.equal(s.el(s.byKey("Extra")).hidden, false);
  assert.equal(s.el("threadPaneSortThreaded").getAttribute("label"), "Threaded");
  assert.equal(s.popup.__mcSortMenu, undefined);
});

// ---- Fenster einer geöffneten Mail: Anhänge ----

test("Mailfenster: Zoom, Anhänge, Einladung, Code bei jedem Laden; nur einmal, Aufräumen meldet ab", () => {
  const x = lade();
  const ruf = [];
  for (const n of ["applyMailZoom", "decorateAttachments", "decorateInvitation", "decorateCode"]) {
    x.context[n] = () => ruf.push(n);
  }
  const browser = knoten("browser"), aufraeumen = [];
  const mwin = { frameElement: browser, document: {}, top: {} };
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), { addWinRestorer: (_w, fn) => aufraeumen.push(fn) });
  ich.hookWindowAttachments(mwin);
  ich.hookWindowAttachments(mwin);
  assert.equal(ruf.length, 4);
  browser.hoerer.get("MsgLoaded")();
  assert.equal(ruf.length, 8);
  aufraeumen.forEach(fn => fn());
  assert.equal(browser.hoerer.size, 0);
  assert.equal(browser.__mcWinAttachments, undefined);
  ich.hookWindowAttachments({ frameElement: null });
});

// ---- Mailfenster: Knopfzeile im Kopf ----

function kopfknoepfe({ isFlagged = false, erlaubt = () => true } = {}) {
  const x = lade();
  const wurzel = knoten("root"), bar = knoten("toolbar", "header-view-toolbar"), lesen = knoten("menuitem", "mailContext-markRead");
  lesen.setAttribute("data-l10n-id", "tb-read");
  wurzel.append(bar, lesen);
  const befehle = [], aufraeumen = [], browser = knoten("browser");
  const doc = dokument(wurzel);
  const mwin = { document: doc, frameElement: browser, top: {}, gMessage: { isFlagged },
    commandController: { doCommand: (...a) => befehle.push(a), isCommandEnabled: erlaubt } };
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), {
    addWinRestorer: (_w, fn) => aufraeumen.push(fn), hookHeaderOverflow() {},
  });
  ich.hookWindowHeaderTools(mwin);
  const el = id => doc.getElementById(id);
  return { ich, mwin, bar, browser, befehle, aufraeumen, el };
}

test("Mailkopf-Knöpfe: Drucken, Markieren (Thunderbirds Beschriftung, sonst eigene) und Verschieben, nur einmal", () => {
  const k = kopfknoepfe();
  k.ich.hookWindowHeaderTools(k.mwin);
  assert.deepEqual(k.bar.children.map(c => c.id), ["mcHdrPrintButton", "mcHdrFlagMenuButton", "mcHdrMoveButton"]);
  const eintraege = k.el("mcHdrFlagPopup").children;
  assert.equal(eintraege[0].getAttribute("data-l10n-id"), "tb-read");
  assert.equal(eintraege[1].getAttribute("label"), "Mark as Unread");
  assert.equal(eintraege.filter(e => e.localName == "menuseparator").length, 2);
  k.el("mcHdrPrintButton").hoerer.get("command")();
  k.el("mcHdrFlagPopup").hoerer.get("command")({ target: eintraege[1] });
  k.el("mcHdrFlagPopup").hoerer.get("command")({ target: eintraege[2] });
  k.el("mcHdrMovePopup").hoerer.get("command")({ target: { _folder: "archiv" } });
  k.el("mcHdrMovePopup").hoerer.get("command")({ target: {} });
  assert.deepEqual(k.befehle, [["cmd_print"], ["cmd_markAsUnread"], ["cmd_moveMessage", "archiv"]]);
});

test("Mailkopf-Knöpfe: Einträge grau, wenn der Befehl nicht geht; Stern mit Haken; ohne Mail alles gesperrt", () => {
  const k = kopfknoepfe({ isFlagged: true, erlaubt: cmd => cmd != "cmd_markAsRead" });
  const popup = k.el("mcHdrFlagPopup");
  popup.querySelectorAll = () => popup.children.filter(c => c.localName == "menuitem");
  popup.hoerer.get("popupshowing")({ target: popup });
  const [gelesen, ungelesen, , stern] = popup.children;
  assert.deepEqual([gelesen.disabled, ungelesen.disabled, stern.hasAttribute("checked")], [true, false, true]);
  assert.equal(k.el("mcHdrPrintButton").disabled, false);
  k.mwin.gMessage = null;
  k.browser.hoerer.get("MsgLoaded")();
  assert.equal(k.el("mcHdrPrintButton").disabled, true);
  assert.equal(k.el("mcHdrMoveButton").disabled, true);
  k.aufraeumen.forEach(fn => fn());
  assert.deepEqual(k.bar.children, []);
  assert.equal(k.browser.hoerer.size, 0);
});

// ---- Mailfenster: Knopfzeile bei Platzmangel ----

function knopfzeile({ breite = 500, knopfBreite = 100, ids = ["a-erweiterung", "starMessageButton", "mcHdrPrintButton"], fenster = "messageBrowser" } = {}) {
  const x = lade();
  const wurzel = knoten("root"), bar = knoten("toolbar", "bar");
  wurzel.append(bar);
  const befehle = [], aufraeumen = [];
  ids.forEach((id, i) => {
    const b = knoten("toolbarbutton", id);
    b.setAttribute("label", "Befehl " + id);
    b.doCommand = () => befehle.push(id);
    b.getBoundingClientRect = () => ({ left: i });
    b.querySelector = () => null;
    bar.append(b);
  });
  // („»“ selbst zählt in dieser Attrappe keine Breite)
  const sichtbar = () => bar.children.filter(c => !c.hasAttribute("mc-squeezed") && !c.hidden && c.id != "mcHdrOverflowButton");
  const lage = { breite };
  Object.defineProperties(bar, {
    clientWidth: { get: () => lage.breite }, scrollWidth: { get: () => sichtbar().length * knopfBreite }, isConnected: { get: () => true },
  });
  bar.querySelectorAll = s => bar.children.filter(c => (s.includes("mc-squeezed") && c.hasAttribute("mc-squeezed")) ||
    (s.includes("mc-lead") && c.hasAttribute("mc-lead")));
  const doc = dokument(wurzel);
  let beiGroesse;
  const browser = knoten("browser", fenster), bild = [];
  const mwin = {
    document: doc, frameElement: browser, top: {},
    getComputedStyle: () => ({ display: "block", order: "0" }),
    requestAnimationFrame: fn => bild.push(fn), cancelAnimationFrame() {},
    ResizeObserver: class { constructor(fn) { beiGroesse = fn; } observe() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
  };
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), { addWinRestorer: (_w, fn) => aufraeumen.push(fn) });
  ich.hookHeaderOverflow(mwin, bar);
  const el = id => doc.getElementById(id);
  const weg = () => bar.children.filter(c => c.hasAttribute("mc-squeezed") && c.id != "mcHdrOverflowButton").map(c => c.id);
  const groesse = px => {
    lage.breite = px;
    beiGroesse?.();
    beiGroesse?.();
    bild.splice(0).forEach(fn => fn());
  };
  const menue = () => {
    el("mcHdrOverflowButton").hoerer.get("command")();
    return el("mcToolbarOverflowMenu");
  };
  return { ich, mwin, bar, el, weg, groesse, menue, aufraeumen, befehle, bild };
}

test("Knopfzeile: passt alles, ist „»“ verborgen; wird es eng, weicht zuerst Fremdes und „»“ erscheint", () => {
  const z = knopfzeile();
  assert.deepEqual(z.weg(), []);
  assert.equal(z.el("mcHdrOverflowButton").hasAttribute("mc-squeezed"), true);
  z.groesse(250);
  assert.deepEqual(z.weg(), ["a-erweiterung"]);
  assert.equal(z.el("mcHdrOverflowButton").hasAttribute("mc-squeezed"), false);
  assert.equal(z.el("mcHdrPrintButton").hasAttribute("mc-lead"), true);
  z.groesse(500);
  assert.deepEqual(z.weg(), []);
});

test("Knopfzeile: „»“ führt die ausgeblendeten Befehle aus; gesperrte bleiben gesperrt", () => {
  const z = knopfzeile({ breite: 250 });
  z.el("a-erweiterung").setAttribute("disabled", "true");
  const menu = z.menue();
  const [item] = menu.children;
  assert.deepEqual([item.getAttribute("label"), item.getAttribute("disabled")], ["Befehl a-erweiterung", "true"]);
  assert.equal(z.el("mcHdrOverflowButton").getAttribute("open"), "true");
  item.hoerer.get("command")();
  assert.deepEqual(z.befehle, ["a-erweiterung"]);
  menu.hoerer.get("popuphidden")({ target: menu });
  assert.equal(z.el("mcToolbarOverflowMenu"), null);
});

test("Knopfzeile: nur im Mailfenster selbst und nur einmal; Aufräumen entfernt „»“ und Merkmale", () => {
  const fremd = knopfzeile({ fenster: "conversationBrowser" });
  assert.equal(fremd.el("mcHdrOverflowButton"), null);
  const z = knopfzeile({ breite: 250 });
  z.ich.hookHeaderOverflow(z.mwin, z.bar);
  assert.equal(z.bar.children.filter(c => c.id == "mcHdrOverflowButton").length, 1);
  assert.equal(z.aufraeumen.length, 1);
  z.aufraeumen[0]();
  assert.equal(z.el("mcHdrOverflowButton"), null);
  assert.ok(z.bar.children.every(c => !c.hasAttribute("mc-squeezed") && !c.hasAttribute("mc-lead")));
});

// ---- patch: Kartenliste einrichten; ausgeblendete Kopien in Auswahl und Sortieren ----

function liste({ kopien = [], zeilen = 6, wiederherstellen = false } = {}) {
  const x = lade();
  const ruf = [], aufraeumen = [];
  const fill = function () { ruf.push(["fill"]); };
  const Card = function () {};
  Card.prototype.fillRow = fill;
  Card.ROW_HEIGHT = 70;
  const density = async () => {};
  const threadPane = { densityChange: density, updateThreadItemSize: () => ruf.push(["höhe"]), _selectionIsBeingRestored: wiederherstellen };
  const kopie = new Set(kopien);
  const hdrs = Array.from({ length: zeilen }, (_, i) => ({ folder: { URI: "o" }, messageKey: i, messageId: "m" + i }));
  const view = { rowCount: zeilen, getFlagsAt: () => 0, getMsgHdrAt: i => hdrs[i], findIndexOfMsgHdr: h => hdrs.indexOf(h) };
  let gewaehlt = [];
  const tree = {
    view, currentIndex: -1,
    addEventListener() {}, removeEventListener() {},
    get selectedIndices() { return [...gewaehlt]; },
    setSelectedIndices(l) { gewaehlt = [...l]; },
    set selectedIndex(i) { gewaehlt = [i]; this.currentIndex = i; },
    toggleSelectionAtIndex(i) {
      gewaehlt = gewaehlt.includes(i) ? gewaehlt.filter(k => k != i) : [...gewaehlt, i];
      this.currentIndex = i;
    },
    scrollToIndex: i => ruf.push(["zeigen", i]),
    // Platz zurückstellen ohne zu rollen (der Setter der echten Liste rollt zur Zeile)
    _selection: { set currentIndex(i) { ruf.push(["platz ohne rollen", i]); tree.currentIndex = i; } },
    _updateCurrentIndexClasses() {},
  };
  tree.onSelectionChanged = (delay, suppress) => ruf.push(["auswahl", suppress]);
  const eigen = tree.onSelectionChanged;
  const sortListener = { onSortChanged: () => "sortiert" };
  const sortiert = sortListener.onSortChanged;
  const doc = { getElementById: () => null, createElement: () => ({ remove: () => ruf.push(["stil weg"]) }),
    head: { appendChild() {} }, querySelectorAll: () => [] };
  const win = {
    document: doc, customElements: { get: n => (n == "thread-card" ? Card : null) }, threadPane, threadTree: tree, gDBView: view,
    dbViewWrapperListener: sortListener, addEventListener() {}, removeEventListener() {},
    messageBrowser: { contentWindow: { gMessage: null } },
  };
  const ich = Object.create(x.CardEnhancer.prototype);
  for (const n of Object.getOwnPropertyNames(x.CardEnhancer.prototype)) {
    if (/^hook|^trackToolbarOffset$|^decorateFolders$|^updateStarButton$/.test(n)) ich[n] = () => {};
  }
  Object.assign(ich, { windows: new Set(), previewLines: 0, cardStyle: () => "", isDuplicateIndex: (_v, i) => kopie.has(i),
    addWinRestorer: (_w, fn) => aufraeumen.push(fn), decorate() {} });
  ich.patch(win, 0);
  const waehle = (indizes, current, unterdruecken = false) => {
    gewaehlt = [...indizes];
    tree.currentIndex = current;
    ruf.length = 0;
    tree.onSelectionChanged(false, unterdruecken);
    return { gewaehlt: [...gewaehlt], current: tree.currentIndex };
  };
  return { x, ich, win, tree, view, hdrs, ruf, aufraeumen, waehle, Card, fill, density, threadPane, eigen, sortiert, sortListener, kopie,
    setze: l => (gewaehlt = [...l]), gewaehlt: () => [...gewaehlt] };
}

test("Liste einrichten: nur einmal je Seite; ohne Thunderbirds Karten höchstens 100 neue Versuche", () => {
  const l = liste();
  const huelle = l.Card.prototype.fillRow;
  l.ich.patch(l.win, 0);
  assert.equal(l.Card.prototype.fillRow, huelle);
  const ich = Object.assign(Object.create(l.x.CardEnhancer.prototype), { windows: new Set() });
  const uhr = [];
  const leer = { customElements: { get: () => null }, setTimeout: (_fn, ms) => uhr.push(ms) };
  ich.patch(leer, 99);
  ich.patch(leer, 100);
  ich.patch({ closed: true }, 0);
  assert.deepEqual(uhr, [200]);
});

test("Kopien in der Auswahl: mitgewählte Kopie fällt heraus, der Tastaturplatz bleibt", () => {
  const l = liste({ kopien: [2] });
  assert.deepEqual(l.waehle([1, 2, 3], 3), { gewaehlt: [1, 3], current: 3 });
  assert.deepEqual(l.ruf.filter(r => r[0] == "platz ohne rollen"), [["platz ohne rollen", 3]]);
});

test("Kopien in der Auswahl: Umschalt+Pfeil auf einer Kopie nimmt die nächste sichtbare Zeile in Laufrichtung mit", () => {
  const l = liste({ kopien: [2] });
  l.waehle([1], 1);
  assert.deepEqual(l.waehle([1, 2], 2), { gewaehlt: [1, 3], current: 3 });
  l.waehle([4], 4);
  assert.deepEqual(l.waehle([4, 2], 2), { gewaehlt: [4, 1], current: 1 });
});

test("Kopien in der Auswahl: steht sie nur auf einer Kopie, zur nächsten sichtbaren Zeile – Thunderbird erfährt es", () => {
  const l = liste({ kopien: [2] });
  l.waehle([1], 1);
  assert.deepEqual(l.waehle([2], 2, true), { gewaehlt: [3], current: 3 });
  assert.deepEqual(l.ruf.filter(r => r[0] == "auswahl"), [["auswahl", false]]);
  l.waehle([1], 1, true);
  assert.deepEqual(l.ruf, [["auswahl", true]]);
});

test("Kopien beim Wiederherstellen: sichtbare Fassung derselben Mail statt der Kopie; ohne eine solche abwählen", () => {
  const l = liste({ kopien: [4], wiederherstellen: true });
  l.hdrs[1].messageId = l.hdrs[4].messageId = "gleich";
  assert.deepEqual(l.waehle([4], 4), { gewaehlt: [1], current: 1 });
  const ohne = liste({ kopien: [1], wiederherstellen: true });
  assert.deepEqual(ohne.waehle([1, 3], 3).gewaehlt, [3]);
});

test("Nach dem Sortieren: gezeigte Mail wieder wählen; Thunderbirds Ergebnis bleibt", () => {
  const l = liste();
  l.win.messageBrowser.contentWindow.gMessage = l.hdrs[4];
  l.setze([0]);
  l.ruf.length = 0;
  assert.equal(l.sortListener.onSortChanged(), "sortiert");
  assert.deepEqual(l.gewaehlt(), [4]);
  assert.deepEqual(l.ruf, [["zeigen", 4]]);
});

test("Liste abschalten: Karten, Höhe, Auswahl- und Sortierhülle zurück", () => {
  const l = liste();
  l.aufraeumen.forEach(fn => fn());
  assert.equal(l.Card.prototype.fillRow, l.fill);
  assert.equal(l.threadPane.densityChange, l.density);
  assert.equal(l.tree.onSelectionChanged, l.eigen);
  assert.equal(l.sortListener.onSortChanged, l.sortiert);
  assert.equal(l.win.__mailCards, undefined);
});

// ---- Konversation im eigenen Mailfenster: Mailansicht und Karten ----

function fensterKarten({ an = true, gezeigt = null, id = "messageBrowser" } = {}) {
  const x = lade();
  const ruf = [], aufraeumen = [], klassen = new Set();
  const conv = { syncing: false, hide: () => ruf.push("weg"), enabled: () => an, hdrFromURI: uri => "kopf " + uri,
    show: h => ruf.push("zeigen " + h), box: null };
  const stack = { __mcConversation: conv, classList: { add: k => klassen.add(k) } };
  const anzeigen = function (uri) { ruf.push("thunderbird " + uri); return "ok"; };
  const mwin = { frameElement: { id, parentNode: stack }, top: {}, displayMessage: anzeigen, gMessage: gezeigt, commandController: {} };
  let listHdrs, antwort;
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), {
    addWinRestorer: (_w, fn) => aufraeumen.push(fn),
    hookCardCommands: (_w, _c, o) => {
      listHdrs = o.listHdrs;
      return { menuCard: () => null, hookController: (_cc, fn) => ((antwort = fn), true) };
    },
  });
  ich.hookWindowConversation(mwin);
  return { ich, mwin, conv, ruf, klassen, anzeigen, aufraeumen, listHdrs: () => listHdrs(), antwort: c => antwort(c) };
}

test("Mailfenster: neue Mail blendet alte Karten aus und zeigt die ihre; beim Klick auf eine Karte bleiben sie", () => {
  const f = fensterKarten();
  assert.equal(f.mwin.displayMessage("m1"), "ok");
  assert.deepEqual(f.ruf, ["weg", "thunderbird m1", "zeigen kopf m1"]);
  assert.ok(f.klassen.has("mc-conv-pending"));
  f.ruf.length = 0;
  f.conv.syncing = true;
  f.mwin.displayMessage("m2");
  assert.deepEqual(f.ruf, ["thunderbird m2"]);
});

test("Mailfenster: Karten aus oder leere Ansicht ohne Wartezustand; schon gezeigte Mail gleich nachholen", () => {
  const aus = fensterKarten({ an: false });
  aus.mwin.displayMessage("m1");
  assert.equal(aus.klassen.size, 0);
  aus.ruf.length = 0;
  aus.mwin.displayMessage(null);
  assert.deepEqual(aus.ruf, ["weg", "thunderbird null"]);
  assert.deepEqual(fensterKarten({ gezeigt: "da" }).ruf, ["zeigen da"]);
});

test("Mailfenster: Befehle wirken auf die Karte der gezeigten Mail; ein gewählter Entwurf wird nicht beantwortet", () => {
  const f = fensterKarten();
  assert.deepEqual(roh(f.listHdrs()), []);
  f.mwin.gMessage = { messageKey: 1, folder: { URI: "o" } };
  assert.equal(f.listHdrs()[0], f.mwin.gMessage);
  assert.equal(f.antwort("cmd_reply"), null);
  assert.equal(f.antwort("cmd_replylist"), false);
});

test("Mailfenster: nur in der Mailansicht des Fensters und nur einmal; Aufräumen gibt displayMessage zurück", () => {
  const fremd = fensterKarten({ id: "andere" });
  assert.equal(fremd.mwin.displayMessage, fremd.anzeigen);
  const f = fensterKarten();
  const huelle = f.mwin.displayMessage;
  f.ich.hookWindowConversation(f.mwin);
  assert.equal(f.mwin.displayMessage, huelle);
  f.aufraeumen.forEach(fn => fn());
  assert.equal(f.mwin.displayMessage, f.anzeigen);
});

test("Ordner ziehen: am unteren Rand dahinter ablegen", () => {
  const z = ziehen();
  z.tue("drop", z.ereignis("Inbox", "Arbeit", 120));
  assert.deepEqual(z.ruf, [["mc-drop", "Arbeit", "after"]]);
  z.ablaufen();
  assert.deepEqual(roh(z.ruf).filter(r => r[0] == "platz"), [["platz", "Sent", 100], ["platz", "Arbeit", 200], ["platz", "Inbox", 300]]);
});

test("Neue Mail: auch aus einem Quellordner des Sammelordners wird neu sortiert, ohne Konversationsansicht nicht", () => {
  const quelle = {};
  const a = ankunft();
  a.win.gViewWrapper._underlyingFolders = [quelle];
  a.neu({ folder: quelle });
  a.laufen();
  assert.equal(a.sortiert(), 1);
  const flach = ankunft();
  flach.win.gViewWrapper.showThreaded = false;
  flach.neu();
  flach.laufen();
  assert.equal(flach.sortiert(), 0);
});

test("Leertaste: eine zugeklappte Zeile mit mehreren Mails bleibt ohne Karten bei Thunderbird", () => {
  const t = taste();
  t.win.gDBView.numSelected = 3;
  assert.equal(t.drueck(), false);
  assert.deepEqual(t.ruf, []);
});

test("Sendefehler-Dialog: „OK“ und „Show Outbox“ als Knöpfe, ohne Häkchen; ohne Hauptfenster kein Dialog", async () => {
  const { p } = dialog(0);
  const P = p.x.context.Services.prompt;
  Object.assign(P, { BUTTON_POS_0: 1, BUTTON_POS_1: 256, BUTTON_TITLE_OK: 1, BUTTON_TITLE_IS_STRING: 127 });
  let args;
  P.asyncConfirmEx = async (...a) => ((args = a), { getProperty: () => 0 });
  await p.ich.showSendError(null, "x");
  assert.equal(args[4], 1 + 256 * 127);
  assert.deepEqual([args[0], args[6], args[9]], ["oben", "Show Outbox", false]);
  args = null;
  p.x.context.Services.wm.getMostRecentWindow = () => null;
  await p.ich.showSendError(null, "x");
  assert.equal(args, null);
});

test("Leere Leseansicht: ohne Leseansicht oder Browser passiert nichts, geleert wird immer auch der Browser", () => {
  const x = lade({ prefs: { "mailnews.start_page.enabled": false } });
  const ich = Object.create(x.CardEnhancer.prototype);
  ich.hookEmptyPane({ document: { getElementById: () => null } });
  let text;
  ich.hookEmptyPane({ document: { getElementById: () => ({ setAttribute: (_n, v) => (text = v) }) } });
  assert.equal(text, "No Message Selected");
  let wie;
  ich.hookEmptyPane({ document: { getElementById: () => ({ setAttribute() {}, clearAll: o => (wie = o),
    webBrowser: { hidden: false, currentURI: null } }) } });
  assert.deepEqual(roh(wie), { alwaysClearWebBrowser: true });
});

test("Ordner ziehen: Konto, fremdes Konto, unbekannte Zeile und die Grenzen der Zeilenmitte bleiben bei Thunderbird", () => {
  const z = ziehen();
  for (const y of [95, 105]) {
    assert.equal(z.tue("dragover", z.ereignis("Arbeit", "Inbox", y)).genommen, false, String(y));
  }
  z.ordner.Inbox.isServer = true;
  assert.equal(z.tue("dragover", z.ereignis("Arbeit", "Inbox", 80)).genommen, false);
  z.ordner.Inbox.isServer = false;
  z.ordner.Inbox.server = {};
  assert.equal(z.tue("dragover", z.ereignis("Arbeit", "Inbox", 80)).genommen, false);
  delete z.ordner.Inbox;
  assert.equal(z.tue("dragover", z.ereignis("Arbeit", "Inbox", 80)).genommen, false);
  assert.deepEqual(z.ruf, []);
});

test("Ordner ziehen: es zählt die gezeichnete Folge, nicht die der Zeilen", () => {
  const z = ziehen();
  z.rows.Sent.style.order = "3";
  z.rows.Arbeit.style.order = "2";
  z.tue("drop", z.ereignis("Sent", "Inbox", 80));
  z.ablaufen();
  assert.deepEqual(roh(z.ruf).filter(r => r[0] == "platz"), [["platz", "Sent", 100], ["platz", "Inbox", 200], ["platz", "Arbeit", 300]]);
});

test("Leertaste: ohne Mail in der Zeile, mit mehreren Mails ohne Karten oder ohne Leseansicht bleibt sie bei Thunderbird", () => {
  const leer = taste();
  leer.win.gDBView.getMsgHdrAt = () => null;
  assert.equal(leer.drueck(), false);
  const mehrere = taste();
  mehrere.win.gDBView.numSelected = 3;
  assert.equal(mehrere.drueck(), false);
  const ohne = taste();
  ohne.win.messageBrowser = null;
  assert.equal(ohne.drueck(), false);
  assert.deepEqual([...leer.ruf, ...mehrere.ruf, ...ohne.ruf], []);
  const scroller = { scrollTop: 500, scrollHeight: 900, clientHeight: 300, scrollTo: o => (scroller.ziel = o.top) };
  taste({ karten: { scroller, loading: false } }).drueck();
  assert.equal(scroller.ziel, 600);
});

test("Schnellfilter: ein zweites Einhängen umhüllt nicht noch einmal, ein Fenster ohne Leiste bleibt unberührt", () => {
  const s = schnellfilter();
  const huelle = s.qfb._showFilterBar;
  s.ich.hookUnreadFilter(s.win);
  assert.equal(s.qfb._showFilterBar, huelle);
  assert.equal(s.aufraeumen.length, 1);
  s.ich.hookUnreadFilter({ commandController: s.cc });
  s.ich.hookUnreadFilter({ quickFilterBar: {} });
  assert.equal(s.aufraeumen.length, 1);
});
