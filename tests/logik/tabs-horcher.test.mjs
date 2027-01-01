// Lose Web-Tabs, Chat-Variante, Rückfragetitel, Fensterliste und Gmail-Abgleich (implementation.js) mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

const j = x => JSON.parse(JSON.stringify(x));

function tabs({ erlaubt = [] } = {}) {
  const { context } = lade();
  context.log = () => {};
  context.importBusy = tab => !!tab.beschaeftigt;
  vm.runInContext("AddonWeb.home = () => null; AddonWeb.leaves = () => false; FifthSpace.isTarget = () => false; FifthSpace.target = () => null", context);
  context.Services.io.newURI = url => ({ host: new URL(url).host, url });
  context.Services.scriptSecurityManager.createContentPrincipal = uri => uri;
  context.Services.perms.ALLOW_ACTION = 1;
  context.Services.perms.testExactPermissionFromPrincipal = p => (erlaubt.includes(p.host) ? 1 : 0);
  const zu = [], fenster = [], timer = [];
  let monitor, abgemeldet = 0;
  const tm = {
    tabInfo: [], currentTabInfo: null,
    openTab: (mode, params) => ({ mode: { name: mode }, params }),
    registerTabMonitor: m => (monitor = m), unregisterTabMonitor: () => abgemeldet++,
    closeTab(tab) { zu.push(tab.name); this.tabInfo.splice(this.tabInfo.indexOf(tab), 1); },
  };
  const w = {
    document: dokument({ tabmail: tm }), setTimeout: fn => timer.push(fn),
    openDialog: (...a) => fenster.push(a.at(-1)),
    gSpacesToolbar: { spaces: [{ name: "mail", tabInSpace: tab => tab.imBereich }], openSpace: () => "orig" },
  };
  const tab = (name, url, extra = {}) => {
    const t = { name, mode: { name: "contentTab" }, browser: { currentURI: { spec: url } }, ...extra };
    tm.tabInfo.push(t);
    return t;
  };
  const restorers = [];
  const orig = tm.openTab;
  context.hookLooseTabs(w, restorers);
  context.hookLooseTabs(w, restorers);
  const laufe = () => timer.splice(0).forEach(fn => fn());
  return { context, w, tm, tab, restorers, orig, zu, fenster, timer, laufe, monitor: () => monitor, abgemeldet: () => abgemeldet };
}
const oeffne = (h, t) => {
  h.monitor().onTabOpened(t);
  h.laufe();
};

test("Lose Webseite: neuer Tab wird zum eigenen Fenster und geschlossen", () => {
  const h = tabs();
  oeffne(h, h.tab("web", "https://example.org/x"));
  assert.deepEqual([h.fenster, h.zu], [["https://example.org/x"], ["web"]]);
});

test("Tab bleibt: Add-on-Seite, erlaubte Installationsseite, keine Webadresse, eigener Bereich, Termin, fünfter Platz, tabs.create", () => {
  const h = tabs({ erlaubt: ["darf.example.org"] });
  oeffne(h, h.tab("atn", "https://addons.thunderbird.net/a"));
  oeffne(h, h.tab("darf", "https://darf.example.org/"));
  oeffne(h, h.tab("about", "about:preferences"));
  oeffne(h, h.tab("bereich", "https://a.example.org/", { imBereich: true }));
  oeffne(h, h.tab("termin", "https://a.example.org/", { mode: { name: "calendarEvent" } }));
  oeffne(h, h.tab("fuenfter", "https://a.example.org/", { __mcFifth: "x" }));
  oeffne(h, h.tab("addon", "https://a.example.org/", { __mcByAddon: true }));
  assert.deepEqual([h.fenster, h.zu], [[], []]);
});

test("Adresse steht erst später fest: es wird nachgesehen, höchstens 25-mal", () => {
  const h = tabs();
  const spaet = h.tab("spaet", "about:blank");
  oeffne(h, spaet);
  spaet.browser.currentURI.spec = "https://example.org/";
  h.laufe();
  assert.deepEqual(h.zu, ["spaet"]);
  oeffne(h, h.tab("leer", "about:blank"));
  let runden = 0;
  while (h.timer.length && runden < 100) {
    h.laufe();
    runden++;
  }
  assert.equal(runden, 25);
});

test("Tab-Wechsel schließt den verlassenen losen Tab, nicht beim Kontoassistenten oder laufendem Import", () => {
  const h = tabs();
  const mail = h.tab("mail", "", { mode: { name: "mail3PaneTab" } });
  const wechsle = (alt, neu = mail) => {
    h.tm.currentTabInfo = neu;
    h.monitor().onTabSwitched(neu, alt);
    h.laufe();
  };
  wechsle(h.tab("assistent", "about:accountsetup"));
  wechsle(h.tab("import", "about:import", { beschaeftigt: true }));
  const a = h.tab("a", "about:x"), b = h.tab("b", "about:y");
  wechsle(a, b); // von lose zu lose bleibt
  assert.deepEqual(h.zu, []);
  wechsle(a);
  assert.deepEqual(h.zu, ["a"]);
});

test("Add-on-Tab gemerkt (tabs.create), Abbau stellt openTab und openSpace wieder her", () => {
  const h = tabs();
  assert.equal(h.tm.openTab("contentTab", { duplicate: true }).__mcByAddon, true);
  assert.equal(h.tm.openTab("contentTab", {}).__mcByAddon, undefined);
  assert.equal(h.w.gSpacesToolbar.openSpace(h.tm, { name: "mail" }), "orig");
  assert.equal(h.restorers.length, 1);
  h.restorers[0]();
  assert.equal(h.tm.openTab, h.orig);
  assert.equal(h.abgemeldet(), 1);
  assert.equal(h.w.__mcLooseTabs, undefined);
});

function horcher(name, { stil = "mail", dunkel = true } = {}) {
  const { context } = lade();
  const fenster = {}, weg = [];
  context.ExtensionSupport = {
    registerWindowListener: (id, o) => (fenster[id] = o), unregisterWindowListener: id => weg.push(id),
  };
  vm.runInContext("ExtensionSupport", context);
  const werte = { "messenger.options.messagesStyle.variant": "Light" };
  context.Services.prefs.getDefaultBranch = () => ({ getCharPref: k => werte[k], setCharPref: (k, v) => (werte[k] = v) });
  const wahl = { theme: stil };
  context.Services.prefs.getCharPref = () => wahl.theme;
  const mq = el("mq", { matches: dunkel });
  const w = el("window", { matchMedia: () => mq });
  context.Services.wm.getMostRecentWindow = () => w;
  let beobachter;
  context.Services.prefs.addObserver = (k, f) => (beobachter = f);
  context.Services.prefs.removeObserver = () => (beobachter = null);
  const self = { restorers: [] };
  vm.runInContext("CardEnhancer", context).prototype[name].call(self);
  return { context, fenster, weg, werte, wahl, mq, w, self, beobachter: () => beobachter };
}

test("Chat-Variante: „Dark“ nur im Stil „mail“ im Dunkeln, folgt Wechseln, Abbau stellt den Standard her", () => {
  const h = horcher("watchChatVariant");
  const v = () => h.werte["messenger.options.messagesStyle.variant"];
  h.fenster["mail-cards-chatvariant"].onLoadWindow(h.w);
  assert.equal(v(), "Dark");
  h.mq.matches = false;
  h.mq.fire("change");
  assert.equal(v(), "Light");
  h.mq.matches = true;
  h.mq.fire("change");
  h.wahl.theme = "bubbles";
  h.beobachter()();
  assert.equal(v(), "Light");
  h.wahl.theme = "mail";
  h.beobachter()();
  h.self.restorers[0]();
  assert.deepEqual([v(), h.mq.listeners.length, h.beobachter(), h.weg], ["Light", 0, null, ["mail-cards-chatvariant"]]);
});

test("Rückfragetitel: nur in Rückfragefenstern, Abbau meldet den Horcher ab", () => {
  const h = horcher("watchPromptTitles");
  const o = h.fenster["mail-cards-prompt-title"];
  assert.ok(o.chromeURLs.every(u => u.endsWith("commonDialog.xhtml")));
  const doc = dokument({ infoTitle: el("h", { textContent: "Löschen?" }) });
  doc.title = "Löschen?";
  o.onLoadWindow({ document: doc });
  assert.equal(doc.title, "");
  h.self.restorers[0]();
  assert.deepEqual(h.weg, ["mail-cards-prompt-title"]);
});

test("Irgendein Fenster: geschlossene fallen aus der Liste", () => {
  const { context } = lade();
  const anyWindow = vm.runInContext("CardEnhancer", context).prototype.anyWindow;
  const zu = { closed: true }, offen = { closed: false };
  const self = { windows: new Set([zu, offen]) };
  assert.equal(anyWindow.call(self), offen);
  assert.deepEqual([...self.windows], [offen]);
  assert.equal(anyWindow.call({ windows: new Set([{ closed: true }]) }), null);
});

function gmail() {
  const { context } = lade();
  context.log = () => {};
  context.Ci.nsMsgMessageFlags.Read = 1;
  context.Ci.nsMsgFolderFlags.Virtual = 32;
  const lauf = [], markiert = [];
  context.Services.tm.idleDispatchToMainThread = f => lauf.push(f);
  let listener;
  const ms = vm.runInContext("MailServices", context);
  ms.mailSession.AddFolderListener = l => (listener = l);
  ms.accounts.allServers = [];
  const ordner = (name, { ungelesen = 1, alle = 2, virtuell = false, gelesen = false } = {}) => ({
    getFlag: () => virtuell, getNumUnread: () => ungelesen, getTotalMessages: () => alle,
    msgDatabase: { getMsgHdrForMessageID: id => ({ id, isRead: gelesen }) },
    markMessagesRead: (hdrs, read) => markiert.push([name, hdrs[0].id, read]),
  });
  const quelle = ordner("quelle");
  const server = { type: "imap", key: "s1", QueryInterface: () => ({ isGMailServer: true }) };
  server.rootFolder = { descendants: [quelle] };
  quelle.server = server;
  vm.runInContext("CardEnhancer", context).prototype.syncGmailLabels.call({ restorers: [] });
  const melde = (id, alt, neu, s = server) => listener.onFolderPropertyFlagChanged({ folder: Object.assign(quelle, { server: s }), messageId: id }, "Status", alt, neu);
  return { server, ordner, lauf, markiert, melde };
}

test("Gmail: gelesene Mail zieht die Kopien in Ordnern mit Ungelesenem nach; je Mail zählt der letzte Stand", () => {
  const h = gmail();
  h.server.rootFolder.descendants.push(h.ordner("label"), h.ordner("leer", { ungelesen: 0 }), h.ordner("suche", { virtuell: true }),
    h.ordner("schon", { gelesen: true }));
  h.melde("m1", 1, 0);
  h.melde("m1", 0, 1);
  h.melde("m2", 4, 6); // Gelesen-Merker unverändert
  h.melde("m3", 0, 1, { type: "pop3" });
  assert.equal(h.lauf.length, 1);
  h.lauf.shift()();
  assert.deepEqual(j(h.markiert), [["label", "m1", true]]);
  assert.equal(h.lauf.length, 0);
});

test("Gmail: je Runde höchstens 20 Mails, der Rest in der nächsten", () => {
  const h = gmail();
  h.server.rootFolder.descendants.push(h.ordner("label"));
  for (let i = 0; i < 25; i++) {
    h.melde(`m${i}`, 0, 1);
  }
  h.lauf.shift()();
  assert.equal(h.markiert.length, 20);
  h.lauf.shift()();
  assert.equal(h.markiert.length, 25);
});
