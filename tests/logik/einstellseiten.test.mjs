// Einstellungsseiten: markierte Mails laden, Kurzbefehl-Verweis, Karten, Konten umsortieren, zweite Konten-Seite
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context, prefs } = lade();
const run = code => vm.runInContext(code, context);
context.Ci = { nsMsgFolderFlags: { Virtual: 1 }, nsMsgMessageFlags: { Offline: 2 } };

const mail = (isFlagged, flags = 0) => ({ isFlagged, flags });
const ordner = (messages, extra = {}) => ({
  prettyName: "Inbox", flags: 0, messages, geladen: [],
  downloadMessagesForOffline(h) { this.geladen.push(...h); }, ...extra,
});

test("downloadStarredForOffline: nur markierte, noch nicht geladene Mails; ohne Ordner nichts", () => {
  const a = mail(true), f = ordner([a, mail(true, 2), mail(false)]);
  const r = { ...context.downloadStarredForOffline({ gFolder: f }) };
  assert.deepEqual(r, { queued: 1, already: 1, folder: "Inbox" });
  assert.deepEqual([...f.geladen], [a]);
  for (const gFolder of [null, ordner([], { isServer: true })]) {
    assert.deepEqual({ ...context.downloadStarredForOffline({ gFolder }) }, { queued: 0, already: 0, folder: "" });
  }
});

test("downloadStarredForOffline: virtueller Ordner lädt aus den Ordnern dahinter, ein Fehler hält die übrigen nicht auf", () => {
  const kaputt = { get messages() { throw new Error("x"); } }, gut = ordner([mail(true)]);
  context.ChromeUtils.importESModule = () => ({ VirtualFolderHelper: { wrapVirtualFolder: () => ({ searchFolders: [kaputt, gut] }) } });
  const r = context.downloadStarredForOffline({ gFolder: ordner([], { flags: 1, prettyName: "", name: "Suche" }) });
  assert.equal(r.queued, 1);
  assert.equal(r.folder, "Suche");
});

test("shortcutsURL: Englisch immer en-US, sonst die Sprache der Oberfläche", () => {
  for (const [loc, lang] of [["en", "en-US"], ["en-GB", "en-US"], ["de", "de"], ["pt-BR", "pt-BR"]]) {
    context.Services.locale.appLocaleAsBCP47 = loc;
    assert.equal(context.shortcutsURL(), `https://support.mozilla.org/${lang}/kb/keyboard-shortcuts-thunderbird`);
  }
});

const karte = (attrs = {}) => ({
  attrs, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, hasAttribute(k) { return k in this.attrs; },
});

test("hideSearchEnginePref: Karte weg und aus der Suche, Abbau holt sie zurück, einmal gehängt", () => {
  const c = karte();
  const doc = { getElementById: () => ({ closest: () => c }) };
  const restorers = [];
  context.hideSearchEnginePref(doc, restorers);
  context.hideSearchEnginePref(doc, restorers);
  assert.equal(restorers.length, 1);
  assert.deepEqual(Object.keys(c.attrs), ["mc-gone", "data-hidden-from-search"]);
  restorers[0]();
  assert.deepEqual(Object.keys(c.attrs), []);
  context.hideSearchEnginePref({ getElementById: () => null }, restorers);
  assert.equal(restorers.length, 1);
});

test("monthPrefs: Abschnitt heißt „Month“, „vergangene Wochen“ weg; Abbau wie zuvor", () => {
  const legend = { textContent: "Multiweek View", l10n: "x", getAttribute() { return this.l10n; },
    removeAttribute() { this.l10n = null; }, setAttribute(k, v) { this.l10n = v; } };
  const box = { querySelector: () => legend }, prev = { hidden: false };
  const doc = { getElementById: id => (id == "previousWeeksBox" ? prev : box) };
  const restorers = [];
  context.monthPrefs(doc, restorers);
  context.monthPrefs(doc, restorers);
  assert.equal(restorers.length, 1);
  assert.equal(legend.textContent, "Month");
  assert.equal(legend.l10n, null);
  assert.equal(prev.hidden, true);
  restorers[0]();
  assert.equal(legend.l10n, "x");
  assert.equal(prev.hidden, false);
  assert.equal("__mcMonth" in box, false);
});

// Konten ziehen: Zeilen 0–20 px hoch, clientY über der Mitte = davor
function konten(order, local = "L") {
  const accounts = order.map(key => ({ key }));
  const neu = [];
  context.MailServices = { accounts: {
    accounts, localFoldersServer: {}, findAccountForServer: () => ({ key: local }), reorderAccounts: k => neu.push([...k]),
  } };
  const lauscher = {};
  const container = {
    addEventListener: (t, f) => (lauscher[t] = f), removeEventListener: t => delete lauscher[t], contains: () => false,
  };
  const zeile = key => ({ key, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; },
    getBoundingClientRect: () => ({ top: 0, height: 20 }) });
  const rows = Object.fromEntries(order.map(k => [k, zeile(k)]));
  container.contains = x => x == "innen";
  const ab = context.accountReorder(container, t => t, r => r.key);
  const ereignis = (type, key, clientY = 0) => lauscher[type]({ target: rows[key], clientY, stopPropagation() {}, preventDefault() {} });
  return { lauscher, rows, neu, ab, ereignis };
}

test("accountReorder: Ablegen davor oder dahinter; beim ersten Mal stehen die lokalen Ordner vorn", () => {
  prefs.clear();
  const k = konten(["a", "b", "L", "c"]);
  k.ereignis("dragstart", "c");
  k.ereignis("dragover", "a", 15);
  assert.equal(k.rows.a.attrs["mc-drop"], "after");
  k.ereignis("drop", "a", 15);
  assert.deepEqual(k.neu[0], ["L", "a", "c", "b"]);
  assert.equal("mc-drop" in k.rows.a.attrs, false);
  assert.equal(prefs.get(run("ACCOUNTS_ORDERED_PREF")), true);
  // ab dann bleiben sie, wo sie stehen
  k.ereignis("dragstart", "c");
  k.ereignis("drop", "a", 5);
  assert.deepEqual(k.neu[1], ["c", "a", "b", "L"]);
});

test("accountReorder: auf sich selbst oder ohne Ziehen passiert nichts; der Abbau nimmt alle Lauscher", () => {
  const k = konten(["a", "b"]);
  k.ereignis("drop", "b");
  k.ereignis("dragstart", "a");
  k.ereignis("drop", "a");
  k.ereignis("dragstart", "a");
  k.ereignis("dragover", "b", 5);
  k.ereignis("dragend", "a");
  assert.equal("mc-drop" in k.rows.b.attrs, false);
  k.ereignis("drop", "b");
  assert.equal(k.neu.length, 0);
  k.ab();
  assert.deepEqual(Object.keys(k.lauscher), []);
});

test("accountReorder: beim Ziehen bleiben die Ereignisse hier, die Marke folgt dem Ziel; Verlassen nimmt sie weg", () => {
  prefs.clear();
  const k = konten(["a", "b", "c"]);
  let fest = [];
  const e = (key, extra = {}) => ({ target: k.rows[key], clientY: 5, stopPropagation: () => fest.push("halt"),
    preventDefault: () => fest.push("nein"), dataTransfer: { setData: (t, v) => fest.push(`${t}=${v}`) }, ...extra });
  const tu = (type, ev) => {
    fest = [];
    k.lauscher[type](ev);
    return fest;
  };
  const start = e("a");
  assert.deepEqual(tu("dragstart", start), ["halt", "text/x-mc-account=a"]);
  assert.equal(start.dataTransfer.effectAllowed, "move");
  const ueber = e("b");
  assert.deepEqual(tu("dragover", ueber), ["halt", "nein"]);
  assert.equal(ueber.dataTransfer.dropEffect, "move");
  assert.equal(k.rows.b.attrs["mc-drop"], "before");
  k.lauscher.dragover(e("c"));
  assert.deepEqual(["mc-drop" in k.rows.b.attrs, k.rows.c.attrs["mc-drop"]], [false, "before"]);
  // über sich selbst keine Marke
  k.lauscher.dragover(e("a"));
  assert.deepEqual(["mc-drop" in k.rows.a.attrs, "mc-drop" in k.rows.c.attrs], [false, false]);
  k.lauscher.dragover(e("b"));
  k.lauscher.dragleave({ relatedTarget: "innen" });
  assert.equal("mc-drop" in k.rows.b.attrs, true);
  k.lauscher.dragleave({ relatedTarget: null });
  assert.equal("mc-drop" in k.rows.b.attrs, false);
  assert.deepEqual(tu("dragend", e("a")), ["halt"]);
  assert.deepEqual(tu("dragend", e("a")), []);
  assert.deepEqual(tu("dragover", e("b")), []);
  k.lauscher.dragstart(e("a"));
  assert.deepEqual(tu("drop", e("a")), ["halt", "nein"]);
  assert.deepEqual(tu("drop", e("b")), []);
});

test("watchAccountPage: merkt fremde Änderungen (nicht das eigene Speichern), schließt Thunderbirds zweite Seite, Abbau", () => {
  const beobachter = new Map();
  context.Services.prefs.addObserver = (b, o) => beobachter.set(b, o);
  context.Services.prefs.removeObserver = b => beobachter.delete(b);
  const lauscher = () => ({ l: {}, addEventListener(t, f) { this.l[t] = f; }, removeEventListener(t) { delete this.l[t]; } });
  let waehrend = null;
  const aw = { onAccept() { beobachter.values().next().value.observe(); waehrend = aw.__mcStale; return 7; } };
  const browser = Object.assign(lauscher(), { contentWindow: aw });
  const zu = [];
  const tabs = lauscher();
  const tab = (name, spec) => ({ mode: { name }, browser: { currentURI: { spec } } });
  const tabmail = { tabContainer: tabs, closeTab: t => zu.push(t),
    tabInfo: [tab("contentTab", "about:accountsettings"), tab("contentTab", "about:addons"), tab("mail3PaneTab", "about:accountsettings")] };
  const manager = () => {};
  const top = Object.assign(lauscher(), { document: { getElementById: () => tabmail }, MsgAccountManager: manager });
  const ab = context.watchAccountPage(browser, top, () => false);
  assert.equal(beobachter.size, run("ACCOUNT_PREF_BRANCHES").length);
  assert.equal(zu.length, 1);
  assert.equal(zu[0], tabmail.tabInfo[0]);
  assert.equal(top.MsgAccountManager.__mcOrig, manager);
  browser.l.load();
  assert.equal(aw.onAccept(), 7);
  assert.equal(waehrend, undefined);
  assert.equal(aw.__mcSaving, false);
  beobachter.values().next().value.observe();
  assert.equal(aw.__mcStale, true);
  ab();
  assert.equal(beobachter.size, 0);
  assert.equal(top.MsgAccountManager, manager);
  assert.deepEqual([Object.keys(browser.l), Object.keys(tabs.l), Object.keys(top.l)], [[], [], []]);
});

test("haloSections: Liste der Optionsseite, bei einem Ladefehler leer", () => {
  context.Services.scriptloader.loadSubScript = (url, scope) => (scope.SECTIONS = t => [t("Appearance")]);
  assert.deepEqual([...context.haloSections()], ["Appearance"]);
  context.Services.scriptloader.loadSubScript = () => { throw new Error("x"); };
  assert.deepEqual([...context.haloSections()], []);
});
