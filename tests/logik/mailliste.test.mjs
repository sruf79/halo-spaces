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
