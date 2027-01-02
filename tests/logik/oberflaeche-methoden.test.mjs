// Methoden aus oberflaeche.js: Listenköpfe von Aufgaben und Adressbuch, eigenes Fenster und PDF einmalig, Toolbar,
// Menü auf freier Fläche und Today-Häkchen – am Prototyp mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

const j = x => JSON.parse(JSON.stringify(x));
function neu(o) {
  const { context, prefs } = lade(o);
  context.log = () => {};
  const P = vm.runInContext("CardEnhancer", context).prototype;
  const self = Object.assign(Object.create(P), { restorers: [], fenster: [], addWinRestorer(w, f) { this.fenster.push(f); } });
  context.Services.prefs.prefHasUserValue = k => prefs.has(k);
  return { context, prefs, self };
}

function kopf() {
  const box = el("div");
  for (const c of [".mc-lh-title", ".mc-lh-count", ".mc-lh-filter", ".mc-lh-more"]) {
    box.sel[c] = el("span");
  }
  return { box, t: () => box.sel[".mc-lh-title"].textContent, n: () => box.sel[".mc-lh-count"].textContent };
}

test("Aufgaben-Kopf: eigene Liste oder gewählter Filter, Anzahl, Hinweis ohne beschreibbaren Kalender", () => {
  const { context, self } = neu();
  context.Services.locale.appLocaleAsBCP47 = "en-US";
  const filterVon = key => vm.runInContext("taskListFilter", context)(key);
  const [[eigen, name]] = vm.runInContext("TASK_LISTS", context);
  const h = kopf();
  const radio = el("radio", { value: "all", label: "All Tasks" });
  const group = el("radiogroup", { value: "all" });
  group.sel.radio = [radio];
  const tree = el("tree", { mTaskArray: [1] });
  const feld = { readOnly: false, value: "Bitte wählen" };
  const w = { document: dokument({ "task-tree-filtergroup": group, "calendar-task-tree": tree, "view-task-edit-field": feld }) };
  self.updateTaskHeader(w, h.box);
  assert.deepEqual([h.t(), h.n()], ["All Tasks", "1 task"]);
  assert.equal(h.box.sel[".mc-lh-filter"].getAttribute("aria-pressed"), "true");
  assert.equal(h.box.sel[".mc-lh-filter"].title, "Filter Tasks");
  assert.equal(h.box.sel[".mc-lh-more"].title, "Task List Display Options");
  tree.setAttribute("filterValue", filterVon(eigen));
  tree.mTaskArray = Array(1500);
  feld.readOnly = true;
  group.value = "throughcurrent";
  self.updateTaskHeader(w, h.box);
  assert.deepEqual([h.t(), h.n()], [name, "1,500 tasks · Bitte wählen"]);
  assert.equal(h.box.sel[".mc-lh-filter"].getAttribute("aria-pressed"), "false");
});

test("Adressbuch-Kopf: Buchname und Kontakte ohne Verteilerlisten; folgt der Auswahl nur, solange es vorne ist", () => {
  const { context, self } = neu();
  context.Services.locale.appLocaleAsBCP47 = "en-US";
  const h = kopf();
  let name = " Privat ";
  const row = { querySelector: () => ({ textContent: name }) };
  const books = el("books", { selectedIndex: 0, getRowAtIndex: () => row });
  const fokus = [];
  const suche = Object.assign(Object.create({ focus: () => fokus.push("suche") }), el("search", { getClientRects: () => [] }));
  const karten = [false, true, false];
  const list = { view: { rowCount: 3, getCardFromRow: i => ({ isMailList: karten[i] }) }, table: { body: { focus: () => fokus.push("liste") } } };
  let tab = null, geaendert, getrennt = 0;
  h.box.ownerDocument = { getElementById: () => ({ currentTabInfo: tab }) };
  const cw = { booksList: books, cardsPane: { cardsList: list, searchInput: suche }, setTimeout: f => f(), MutationObserver: class { constructor(f) { geaendert = f; } observe() {} disconnect() { getrennt++; } } };
  self.updateAbHeader(h.box, cw);
  assert.deepEqual([h.t(), h.n()], ["Privat", "2 contacts"]);
  suche.focus();
  assert.deepEqual(fokus, ["liste"]);
  name = "Arbeit";
  books.fire("select");
  assert.equal(h.t(), "Privat");
  tab = { browser: { contentWindow: cw } };
  list.view.rowCount = 1;
  geaendert();
  assert.deepEqual([h.t(), h.n()], ["Arbeit", "1 contact"]);
  self.updateAbHeader(h.box, cw);
  assert.equal(self.fenster.length, 1);
  self.fenster[0]();
  assert.equal(books.listeners.length + suche.listeners.length, 0);
  assert.equal(Object.hasOwn(suche, "focus"), false);
  assert.equal(getrennt, 1);
  assert.equal(cw.__mcHeaderHook, undefined);
});

function oeffnen() {
  const h = neu();
  h.context.ChromeUtils.importESModule = () => ({ MailConsts: { OpenMessageBehavior: { NEW_WINDOW: 0 } } });
  h.context.Services.prefs.getIntPref = (k, d) => (h.prefs.has(k) ? h.prefs.get(k) : d ?? 1);
  return h;
}

test("Mail im Fenster: einmal umgestellt; beim Abschalten zurück, eigene Wahl bleibt", () => {
  const PREF = "mail.openMessageBehavior";
  const h = oeffnen();
  h.prefs.set(PREF, 2);
  h.self.openMessageInWindowOnce();
  assert.equal(h.prefs.get(PREF), 0);
  h.self.restorers[0]();
  assert.equal(h.prefs.get(PREF), 2);
  assert.equal(h.prefs.has("extensions.mailcards.openMessageApplied"), false);
  const ohne = oeffnen();
  ohne.self.openMessageInWindowOnce();
  ohne.self.restorers[0]();
  assert.equal(ohne.prefs.has(PREF), false);
  const eigen = oeffnen();
  eigen.self.openMessageInWindowOnce();
  eigen.prefs.set(PREF, 2);
  eigen.self.restorers[0]();
  assert.equal(eigen.prefs.get(PREF), 2);
  eigen.self.openMessageInWindowOnce();
  assert.equal(eigen.prefs.get(PREF), 2);
});

function pdf({ aktion = 3, fragt = false, standard = true } = {}) {
  const h = neu();
  const info = { hasDefaultHandler: standard, preferredAction: aktion, alwaysAskBeforeHandling: fragt };
  const gespeichert = [];
  h.context.Ci.nsIHandlerInfo = { handleInternally: 3, useSystemDefault: 4 };
  h.context.Cc["@mozilla.org/mime;1"].getService = () => ({ getFromTypeAndExtension: () => info });
  h.context.Cc["@mozilla.org/uriloader/handler-service;1"].getService = () => ({ store: i => gespeichert.push(i.preferredAction) });
  h.context.Services.prefs.getIntPref = k => h.prefs.get(k);
  h.self.pdfInSystemViewerOnce();
  return { ...h, info, gespeichert };
}

test("PDF im System-Programm: nur von Thunderbirds Anzeige aus, beim Abschalten zurück", () => {
  const h = pdf();
  assert.deepEqual([h.info.preferredAction, h.gespeichert], [4, [4]]);
  h.self.restorers[0]();
  assert.equal(h.info.preferredAction, 3);
  assert.equal(h.prefs.has("extensions.mailcards.pdfApplied"), false);
  for (const o of [{ aktion: 0 }, { fragt: true }]) {
    const anders = pdf(o);
    assert.deepEqual(anders.gespeichert, []);
    assert.equal(anders.prefs.get("extensions.mailcards.pdfApplied"), true);
  }
  const ohne = pdf({ standard: false });
  assert.deepEqual([ohne.gespeichert, ohne.self.restorers.length, ohne.prefs.size], [[], 0, 0]);
  const selbst = pdf();
  selbst.info.preferredAction = 0;
  selbst.self.restorers[0]();
  assert.equal(selbst.info.preferredAction, 0);
});

test("Toolbar beim ersten Start: nur Symbole bei unberührter Leiste; Änderungen füllen nach und messen neu", () => {
  for (const [stand, stil] of [[{}, 2], [{ mail: ["x"] }, undefined]]) {
    const h = neu();
    h.context.ChromeUtils.importESModule = () => ({ getState: () => stand });
    const getan = [], timer = [];
    let obs, weg = 0;
    h.context.Services.obs.addObserver = f => (obs = f);
    h.context.Services.obs.removeObserver = () => weg++;
    h.context.Services.wm.getMostRecentWindow = () => ({ setTimeout: (f, ms) => timer.push(ms) });
    h.self.fillToolbarDefaults = () => getan.push("füllen");
    h.self.updateStandalone = () => getan.push("kopf");
    h.self.applyToolbarOnce();
    assert.equal(h.prefs.get("toolbar.unifiedtoolbar.buttonstyle"), stil);
    assert.equal(h.prefs.get("extensions.mailcards.toolbarApplied"), true);
    obs();
    assert.deepEqual(getan, ["füllen", "füllen", "kopf"]);
    assert.deepEqual(timer, [50, 400]);
    h.self.restorers[0]();
    assert.equal(weg, 1);
  }
});

test("Halo-Anordnung: eigene Knöpfe, Knöpfe anderer Add-ons ans Ende; unbekannter Bereich keine", () => {
  const h = neu();
  h.context.ChromeUtils.importESModule = () => ({ EXTENSION_PREFIX: "ext-", getDefaultItemIdsForSpace: () => ["reply", "ext-a", "junk"] });
  const mail = [...h.self.haloToolbar("mail")];
  assert.equal(mail.at(-1), "ext-a");
  assert.equal(mail.filter(x => x.startsWith("ext-")).length, 1);
  assert.equal(h.self.haloToolbar("nirgends"), null);
});

test("Antworten-Knöpfe im Mailkopf: nur ohne Antworten in der Toolbar, nicht in Konversationskarten", () => {
  const h = neu();
  let mail = ["reply"];
  h.context.ChromeUtils.importESModule = () => ({ getState: () => ({ mail }) });
  const doc = (uri, karte) => {
    const d = { documentURI: uri, documentElement: el("html") };
    karte && d.documentElement.setAttribute("mc-conv-card", "");
    return d;
  };
  const docs = [doc("about:message"), doc("about:message", true), doc("about:3pane")];
  h.context.Services.wm.getEnumerator = () => [{}];
  vm.runInContext("ThemeSheet", h.context).contexts = () => [...docs.map(document => ({ window: { document } })), {}];
  const stand = () => docs.map(d => d.documentElement.hasAttribute("mc-standalone"));
  h.self.updateStandalone();
  assert.deepEqual(stand(), [false, false, false]);
  mail = [];
  h.self.updateStandalone();
  assert.deepEqual(stand(), [true, false, false]);
  h.context.ChromeUtils.importESModule = () => { throw new Error("weg"); };
  assert.equal(h.self.replyInToolbar(), false);
});

function leistenmenue() {
  const h = neu();
  const item = el("menuitem");
  item.setAttribute("data-l10n-id", "customize");
  const menubar = el("menuitem"), trenner = el("menuseparator", { hidden: true });
  const getMsg = el("menupopup");
  getMsg.querySelector = s => getMsg.children.find(c => `#${c.id}` == s) ?? null;
  getMsg.querySelectorAll = () => [...getMsg.children];
  const offen = [];
  const popup = el("menupopup", { openPopupAtScreen: (x, y) => offen.push([x, y]) });
  const row = el("div");
  const d = dokument({
    unifiedToolbarContainer: row, unifiedToolbarMenu: popup, unifiedToolbarCustomize: item, toolbarGetMessagesContext: getMsg,
    menuBarToggleVisible: menubar, menuBarToggleMenuSeparator: trenner,
  });
  d.documentElement.classList = { contains: () => false };
  d.createXULElement = t => el(t);
  const top = { document: d, gSpacesToolbar: { isLoaded: true } };
  h.self.hookToolbarMenu(top);
  h.self.hookToolbarMenu(top);
  const knoten = (localName, extra = {}) => ({ nodeType: 1, localName, id: "", getAttribute: () => null, parentNode: row, ...extra });
  return { ...h, item, menubar, trenner, getMsg, popup, row, offen, knoten, d };
}

test("Menü der Toolbar: auf freier Fläche am Zeiger, nicht auf Knöpfen oder nach einem anderen Hörer", () => {
  const h = leistenmenue();
  const klick = (ziel, extra = {}) => h.row.fire("contextmenu", { target: ziel, screenX: 7, screenY: 9, ...extra });
  assert.equal(klick(h.knoten("div")).prevented, true);
  assert.equal(klick(h.knoten("button")).prevented, false);
  klick(h.knoten("div"), { defaultPrevented: true });
  assert.deepEqual(h.offen, [[7, 9]]);
  assert.equal(h.item.hasAttribute("disabled"), false);
  assert.equal(h.item.getAttribute("label"), "Customize Toolbar…");
  assert.deepEqual([h.menubar.hidden, h.item.hasAttribute("data-l10n-id")], [true, false]);
});

test("Menü „Get Messages“: Trennlinie und Punkt einmal; Abbau stellt alles her", () => {
  const h = leistenmenue();
  h.getMsg.fire("popupshowing", { target: h.getMsg });
  h.getMsg.fire("popupshowing", { target: h.getMsg });
  h.getMsg.fire("popupshowing", { target: el("menupopup") });
  assert.deepEqual(h.getMsg.children.map(c => c.id), ["mcGetMsgCustomizeSep", "mcGetMsgCustomize"]);
  assert.equal(h.getMsg.children[1].getAttribute("command"), "cmd_CustomizeMailToolbar");
  assert.equal(h.self.fenster.length, 1);
  h.self.fenster[0]();
  assert.equal(h.getMsg.children.length, 0);
  assert.equal(h.row.listeners.length + h.getMsg.listeners.length, 0);
  assert.deepEqual([h.menubar.hidden, h.trenner.hidden], [false, true]);
  assert.deepEqual([h.item.getAttribute("label"), h.item.getAttribute("data-l10n-id")], [null, "customize"]);
});

test("Today-Häkchen im Anpassen-Fenster: Knöpfe folgen Häkchen und Leisten; „Save“ merkt die Wahl; Aus entfernt es", () => {
  const h = neu();
  h.context.ChromeUtils.importESModule = () => ({ BUTTON_STYLE_MAP: ["a", "b"], BUTTON_STYLE_PREF: "stil" });
  h.context.Services.prefs.getBoolPref = (k, d) => (h.prefs.has(k) ? h.prefs.get(k) : d);
  h.context.Services.prefs.getIntPref = (k, d) => d;
  const form = el("form"), select = el("select", { value: "a" }), save = el("button", { disabled: true }), reset = el("button", { disabled: false });
  const hint = el("div", { hidden: true });
  const pane = { hasChanges: false, matchesDefaultState: true, hidden: false };
  const cust = el("cust");
  cust.sel = { form, "#buttonStyle": select, 'button[type="submit"]': save, 'button[type="reset"]': reset, "unified-toolbar-customization-pane": [pane] };
  const wrap = el("div");
  wrap.append(select);
  let box;
  const d = {
    getElementById: () => hint, createTextNode: t => el("#text", { textContent: t }),
    createElementNS: (ns, t) => el(t, { isConnected: true }),
  };
  const top = { document: d, setTimeout: f => f(), MutationObserver: class { observe() {} disconnect() {} } };
  Object.defineProperty(cust.sel, "#mcTodayBtnCheck", { get: () => wrap.children[1]?.children[0], configurable: true });
  h.self.attachTodayBtnCheck(top, cust);
  h.self.attachTodayBtnCheck(top, cust);
  assert.equal(wrap.children.length, 2);
  box = wrap.children[1].children[0];
  const stand = () => [box.checked, save.disabled, reset.disabled, hint.hidden];
  assert.deepEqual(stand(), [true, true, true, true]);
  box.checked = false;
  box.fire("change");
  assert.deepEqual(stand(), [false, false, false, false]);
  form.fire("submit");
  assert.equal(h.prefs.get("extensions.mailcards.todayButton"), false);
  box.checked = true;
  form.fire("reset");
  assert.deepEqual(stand(), [true, false, true, false]);
  cust.__mcTodayBtnOff();
  assert.equal(wrap.children.length, 1);
  assert.equal(form.listeners.length, 0);
  assert.equal(cust.__mcUpdateTodayBtn, undefined);
});
