// Mailkarten: Suche – Abschnitt in der Ordnerliste, Tastatur, Kontaktsuche, zweite Stufe und Aufräumen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el, dokument } from "./dom-attrappe.mjs";

const neu = () => {
  const g = lade();
  const m = Object.create(vm.runInContext("CardEnhancer", g.context).prototype);
  m.auf = [];
  m.addWinRestorer = (win, f) => m.auf.push(f);
  return { g, c: g.context, m };
};
const j = x => JSON.parse(JSON.stringify(x));
const alle = n => n.children.flatMap(k => [k, ...alle(k)]);

// Element, das die wenigen Selektoren des Abschnitts selbst beantwortet
function knoten(tag) {
  const e = el(tag, { dataset: {}, className: "", fokus: 0 });
  e.focus = () => e.fokus++;
  e.querySelector = s => {
    if (s == ':scope > li[data-mode="mc-search"]') return e.children.find(k => k.dataset.mode == "mc-search") ?? null;
    if (s == ":scope > ul") return e.children.find(k => k.tag == "ul") ?? null;
    if (s == ":scope > li[mc-current]") return e.children.find(k => k.hasAttribute("mc-current")) ?? null;
    return null;
  };
  e.querySelectorAll = s => (s == ":scope > ul > li.mc-search-row" ? e.querySelector(":scope > ul").children : []);
  e.prepend = k => { e.append(k); e.children.unshift(e.children.pop()); };
  e.contains = o => alle(e).includes(o);
  e.replaceChildren = (...k) => { e.children.length = 0; e.append(...k); };
  Object.defineProperty(e, "firstElementChild", { get: () => e.children[0] ?? null });
  e.closest = () => (e.className.includes("mc-search-row") ? e : null);
  return e;
}

function abschnitt({ suche = true, ursprung = null } = {}) {
  const { c, m } = neu();
  c.appleFolderName = f => f.name;
  c.localFoldersName = () => "Lokal";
  c.accountColor = n => `farbe-${n}`;
  c.MailServices = { accounts: { accounts: [
    { key: "a1", incomingServer: { type: "imap", prettyName: "Firma" } },
    { key: "a2", incomingServer: { type: "rss", prettyName: "News" } },
    { key: "a3", incomingServer: null },
    { key: "a4", incomingServer: { type: "none", prettyName: "Local Folders" } },
  ] } };
  m.isSearchFolder = () => zustand.suche;
  m.searchOrigin = () => zustand.ursprung;
  m.isUnifiedFolder = f => !!f.unified;
  const gewaehlt = [];
  m.setSearchScope = (top, key) => gewaehlt.push(key);
  const zustand = { suche, ursprung };
  const tree = knoten("ul");
  const doc = dokument({ folderTree: tree });
  doc.createElement = tag => knoten(tag);
  tree.ownerDocument = { defaultView: {} };
  const a3 = { document: doc, gFolder: {}, browsingContext: { topChromeWindow: "top" }, folderPane: { getRowForFolder: () => ({ dataset: { folderType: "sent" } }) } };
  const zeilen = () => tree.children[0].querySelector(":scope > ul").children;
  return { m, c, tree, doc, a3, zustand, gewaehlt, zeilen, lauf: () => m.renderSearchSection(a3) };
}

test("Abschnitt „Search“: alle Postfächer, Konten mit Farbe, lokale Ordner; RSS und kontolose fehlen", () => {
  const a = abschnitt();
  a.lauf();
  const [section] = a.tree.children;
  assert.equal(section.dataset.mode, "mc-search");
  assert.deepEqual(a.zeilen().map(l => l.dataset.mcScope), ["all", "account:a1", "account:a4"]);
  assert.deepEqual(a.zeilen().map(l => alle(l).find(k => k.className == "name").textContent), ["All Mailboxes", "Firma", "Lokal"]);
  assert.equal(a.zeilen()[1].style.getPropertyValue("--mc-acc"), "farbe-Firma");
  assert.equal(a.zeilen()[2].style.getPropertyValue("--mc-acc"), "");
  assert.deepEqual(a.zeilen().map(l => l.hasAttribute("mc-search-account")), [false, true, true]);
  assert.deepEqual(a.zeilen().map(l => l.getAttribute("aria-selected")), ["true", "false", "false"]);
});

test("Abschnitt: Ausgangsordner als eigene Zeile, nicht beim Sammelordner oder Konto selbst", () => {
  for (const [ursprung, soll] of [[{ name: "Gesendet", URI: "u" }, ["Gesendet", "sent"]], [{ name: "Alle", unified: true }, null], [{ name: "Konto", isServer: true }, null]]) {
    const a = abschnitt({ ursprung });
    a.lauf();
    const letzte = a.zeilen().at(-1);
    if (soll) {
      assert.equal(letzte.dataset.mcScope, "folder");
      assert.equal(letzte.dataset.folderType, soll[1]);
    } else {
      assert.equal(letzte.dataset.mcScope, "account:a4");
    }
  }
});

test("Abschnitt: gewählte Zeile folgt dem Bereich, gleicher Stand baut nicht neu, Fokus bleibt drin", () => {
  const a = abschnitt();
  a.lauf();
  const vorher = a.zeilen()[0];
  a.lauf();
  assert.equal(a.zeilen()[0], vorher);
  a.m.searchScopeKey = "account:a1";
  a.doc.activeElement = vorher;
  a.lauf();
  assert.notEqual(a.zeilen()[0], vorher);
  assert.deepEqual(a.zeilen().map(l => l.hasAttribute("mc-current")), [false, true, false]);
  assert.equal(a.zeilen()[1].fokus, 1);
  a.m.searchAllMailboxes = true;
  a.doc.activeElement = null;
  a.lauf();
  assert.equal(a.zeilen()[0].hasAttribute("mc-current"), true);
  assert.equal(a.zeilen()[0].fokus, 0);
});

test("Abschnitt: rutscht nach oben zurück und verschwindet ohne Suche", () => {
  const a = abschnitt();
  a.lauf();
  const [section] = a.tree.children;
  const fremd = knoten("li");
  a.tree.prepend(fremd);
  a.lauf();
  assert.equal(a.tree.children[0], section);
  a.zustand.suche = false;
  a.lauf();
  assert.deepEqual(a.tree.children, [fremd]);
});

test("Klick auf eine Zeile wechselt den Bereich, rechte Taste nicht", () => {
  const a = abschnitt();
  a.lauf();
  const [section] = a.tree.children;
  const zeile = a.zeilen()[1];
  const ev = section.fire("click", { target: zeile, button: 0 });
  assert.equal(ev.stopped, true);
  section.fire("click", { target: zeile, button: 2 });
  section.fire("click", { target: knoten("div"), button: 0 });
  assert.deepEqual(a.gewaehlt, ["account:a1"]);
});

test("Tastatur im Abschnitt: Pfeile wandern, unten zurück zur Liste, von der Liste hinauf; Enter wählt", () => {
  const a = abschnitt();
  a.lauf();
  const z = a.zeilen();
  a.tree.focus = () => (a.tree.fokus = (a.tree.fokus || 0) + 1);
  const taste = (key, target, extra = {}) => a.tree.fire("keydown", { key, target, ...extra });
  assert.equal(taste("ArrowDown", z[0]).prevented, true);
  assert.equal(z[1].fokus, 1);
  taste("ArrowUp", z[0]);
  assert.equal(z[0].fokus, 1);
  taste("ArrowDown", z[2]);
  assert.equal(a.tree.fokus, 1);
  taste("ArrowUp", a.tree);
  assert.equal(z[2].fokus, 1);
  assert.equal(taste("ArrowDown", a.tree).prevented, false);
  assert.equal(taste("ArrowUp", knoten("li")).prevented, false);
  taste("Enter", z[1]);
  taste(" ", z[2]);
  assert.deepEqual(a.gewaehlt, ["account:a1", "account:a4"]);
  assert.equal(taste("x", z[0]).prevented, false);
  assert.equal(taste("ArrowDown", z[0], { metaKey: true }).prevented, false);
  a.m.auf.forEach(f => f());
  assert.equal(a.tree.listeners.length, 0);
  assert.equal(a.tree.__mcSearchKeys, undefined);
});

test("setSearchScope: derselbe Bereich sucht nicht neu, sonst mit demselben Begriff", () => {
  const { m } = neu();
  const rufe = [];
  m.mailSearch = (top, t) => rufe.push([top, t]);
  m.mailSearchTerm = "x";
  m.setSearchScope("t", "all");
  assert.equal(rufe.length, 0);
  m.searchAllMailboxes = true;
  m.setSearchScope("t", "all");
  assert.equal(m.searchAllMailboxes, false);
  m.setSearchScope("t", "account:a1");
  assert.equal(m.searchScopeChanged, true);
  assert.deepEqual(rufe, [["t", "x"], ["t", "x"]]);
});

test("Kontaktsuche: Mail-Tab nach vorn, über alle Postfächer mit Kapsel; ohne Filter oder Tab nichts", () => {
  const { c, m } = neu();
  c.searchContactFilter = (n, a) => (a.length ? { n, a } : null);
  const rufe = [];
  m.takeSearch = x => rufe.push(["take", x]);
  m.searchFieldBar = () => ({ overrideSearchTerm: t => rufe.push(["feld", t]) });
  m.closeSearchSuggest = () => rufe.push(["zu"]);
  m.setSearchFilters = (top, f, t) => rufe.push(["filter", f[0].n, t, m.searchAllMailboxes]);
  const tab = { mode: { name: "mail3PaneTab" } };
  const tm = { tabInfo: [{ mode: { name: "calendar" } }, tab], currentAbout3Pane: "a3", switchToTab: t => rufe.push(["tab", t === tab]) };
  const uhr = [];
  const top = { document: { getElementById: () => tm }, clearTimeout: () => {}, setTimeout: f => uhr.push(f) };
  assert.equal(m.contactMailSearch(top, "Bo", []), false);
  assert.equal(m.contactMailSearch({ document: { getElementById: () => ({ tabInfo: [] }) } }, "Bo", ["b@x"]), false);
  m.mailSearchFilters = ["alt"];
  assert.equal(m.contactMailSearch(top, "Bo", ["b@x"]), true);
  assert.deepEqual(j(m.mailSearchFilters), []);
  uhr[0]();
  assert.deepEqual(rufe, [["tab", true], ["take", "a3"], ["feld", ""], ["zu"], ["filter", "Bo", "", true]]);
});

test("Adressmenü: Eintrag mit Name oder Adresse, Suche im Hauptfenster mit allen Adressen der Karte", () => {
  const { c, m } = neu();
  const gesucht = [];
  m.contactMailSearch = (top, name, adr) => gesucht.push([top.id, name, [...adr]]);
  c.MailServices = { ab: { cardForEmailAddress: e => (e == "bo@x.org" ? { emailAddresses: ["bo@y.org"] } : null) } };
  const popup = el("menupopup");
  const send = el("menuitem");
  popup.append(send);
  popup.insertBefore = (neu_, vor) => (vor ? vor.before(neu_) : popup.append(neu_));
  const doc = dokument({ emailAddressPopup: popup, sendMailToItem: send });
  let fokus = 0;
  const haupt = { id: "haupt", focus: () => fokus++ };
  c.Services.wm.getMostRecentWindow = () => haupt;
  const win = { browsingContext: { topChromeWindow: { id: "eigen", document: { getElementById: () => null } } } };
  doc.defaultView = win;
  m.hookAddressSearch(doc);
  const [item] = popup.children;
  assert.equal(item.id, "mcSearchAddressItem");
  popup.headerField = { emailAddress: "bo@x.org", displayName: "\"Bo\" <bo@x.org>" };
  popup.fire("popupshowing");
  assert.equal(item.hidden, false);
  assert.equal(item.getAttribute("label"), "Search for “Bo”");
  assert.equal(item.fire("command").stopped, true);
  assert.deepEqual(gesucht, [["haupt", "Bo", ["bo@x.org", "bo@y.org"]]]);
  assert.equal(fokus, 1);
  popup.headerField = { emailAddress: "cy@x.org" };
  popup.fire("popupshowing");
  assert.equal(item.getAttribute("label"), "Search for “cy@x.org”");
  win.browsingContext.topChromeWindow.document.getElementById = () => ({});
  item.fire("command");
  assert.deepEqual(gesucht.at(-1), ["eigen", "", ["cy@x.org"]]);
  popup.headerField = null;
  popup.fire("popupshowing");
  assert.equal(item.hidden, true);
  item.fire("command");
  assert.equal(gesucht.length, 2);
  m.auf.forEach(f => f());
  assert.deepEqual(popup.children, [send]);
  assert.equal(popup.listeners.length, 0);
});

function stufe({ stage = "headers", term = "x", wurf = false, scroll = 0, searching = false } = {}) {
  const { c, m } = neu();
  const rufe = [];
  const wrapper = { searchTermsSession: "s", set searchTerms(v) { rufe.push(["gespeichert", v]); } };
  c.ChromeUtils.importESModule = () => ({ VirtualFolderHelper: { wrapVirtualFolder: () => { if (wurf) { throw new Error("x"); } return wrapper; } } });
  c.MailServices = { accounts: { saveVirtualFolders: () => rufe.push(["sichern"]) } };
  m.isSearchFolder = f => f == "such";
  m.searchTerms = (s, t, body) => `begriffe:${t}:${body}`;
  m.mailSearchTerm = term;
  m.searchRun = { stage, term: "x", start: 0 };
  const attrs = el();
  attrs.setAttribute("mc-search-stage", stage);
  const view = { search: {}, searching };
  const tree = { scrollTop: scroll };
  Object.defineProperty(view.search, "virtualFolderTerms", { set: v => { rufe.push(["ansicht", v]); tree.scrollTop = 0; } });
  const pane = {};
  const win = { gFolder: "such", gViewWrapper: view, gDBView: { rowCount: 3 }, threadTree: tree, threadPane: pane, document: { documentElement: attrs } };
  return { m, c, win, attrs, tree, pane, rufe, view, lauf: () => m.searchStageDone(win) };
}

test("Zweite Suchstufe: nach den Kopfzeilen den Text suchen, gespeichert vor der Ansicht, Rollstand bleibt", () => {
  const s = stufe({ scroll: 50 });
  s.lauf();
  assert.deepEqual(s.rufe, [["gespeichert", "begriffe:x:true"], ["sichern"], ["ansicht", "begriffe:x:true"]]);
  assert.equal(s.attrs.getAttribute("mc-search-stage"), "body");
  assert.equal(s.m.searchRun.stage, "body");
  assert.equal(s.tree.scrollTop, 50);
  assert.equal(s.pane.scrollDetected, true);
  const oben = stufe();
  oben.lauf();
  assert.equal(oben.pane.scrollDetected, undefined);
});

test("Suchstufe: fertig nach dem Text; veralteter Begriff, laufende Suche oder Index ändern nichts; Fehler räumt auf", () => {
  const fertig = stufe({ stage: "body" });
  fertig.lauf();
  assert.equal(fertig.m.searchRun, null);
  assert.equal(fertig.attrs.hasAttribute("mc-search-stage"), false);
  for (const opt of [{ term: "y" }, { searching: true }, { stage: "index" }]) {
    const s = stufe(opt);
    s.lauf();
    assert.equal(s.rufe.length, 0, JSON.stringify(opt));
    assert.notEqual(s.m.searchRun, null);
  }
  const alt = stufe();
  alt.attrs.setAttribute("mc-search-stage", "body");
  alt.lauf();
  assert.equal(alt.rufe.length, 0);
  const kaputt = stufe({ wurf: true });
  kaputt.lauf();
  assert.equal(kaputt.m.searchRun, null);
  assert.equal(kaputt.attrs.hasAttribute("mc-search-stage"), false);
});

test("hookSearchStages: nach dem Laden weiterschalten, beim Aufräumen Merkmale weg", () => {
  const { m } = neu();
  const rufe = [];
  m.searchStageDone = () => rufe.push("stufe");
  const attrs = el();
  attrs.setAttribute("mc-search-stage", "body");
  attrs.setAttribute("mc-search-gloda", "2");
  const win = el("window", { setTimeout: f => f(), document: { documentElement: attrs } });
  m.hookSearchStages(win);
  win.fire("allMessagesLoaded");
  assert.deepEqual(rufe, ["stufe"]);
  m.auf.forEach(f => f());
  assert.equal(win.listeners.length, 0);
  assert.equal(attrs.attrs.size, 0);
});

test("Suche vergessen, Ansicht finden, Eingrenzungen, gemerkte Treffer leeren und Auswahl lösen", () => {
  const { c, m } = neu();
  let ab = 0;
  m.cancelAttachmentQuery = () => ab++;
  m.mailSearchFilters = ["f"];
  m.mailSearchTerm = "x";
  m.ownsSearch = a => a == "a3";
  const w = a => ({ document: { getElementById: () => ({ currentAbout3Pane: a }) } });
  assert.deepEqual(j(m.searchFiltersIn(w("a3"))), ["f"]);
  assert.deepEqual(j(m.searchFiltersIn(w("b"))), []);
  assert.equal(m.searchView(), null);
  const tab = { mode: { name: "mail3PaneTab" }, chromeBrowser: { browsingContext: { id: 5 }, contentWindow: "inhalt" } };
  const fenster = { document: { getElementById: () => ({ tabInfo: [{ mode: { name: "calendar" } }, tab] }) } };
  c.Services.wm.getEnumerator = () => [fenster];
  m.searchViewId = 5;
  assert.equal(m.searchView().a3, "inhalt");
  assert.equal(m.searchView().top, fenster);
  m.searchViewId = 6;
  assert.equal(m.searchView(), null);
  assert.equal(ab, 1);
  assert.deepEqual([m.mailSearchTerm, m.searchViewId, m.searchScopeKey, m.searchAllMailboxes, m.searchRun], ["", null, "all", false, null]);
  assert.equal(m.mailSearchFilters.length, 0);

  const geleert = [];
  m.clearSearchCache({ URI: "such" }, [{ msgDatabase: { refreshCache: (u, l) => geleert.push([u, l.length]) } }, { get msgDatabase() { throw new Error("x"); } }, {}]);
  assert.deepEqual(geleert, [["such", 0]]);

  const rufe = [];
  const tree = { selectedIndex: 3 };
  const a3 = { threadPane: { forgetSavedSelection: () => rufe.push("vergessen") }, threadTree: tree, gDBView: { numSelected: 1 }, messagePane: { clearAll: () => rufe.push("leer") },
    top: { document: { querySelectorAll: () => [{ onCommandContextChange: () => rufe.push("knopf") }, {}] } } };
  m.clearSearchSelection(a3);
  assert.equal(tree.selectedIndex, -1);
  assert.deepEqual(rufe, ["vergessen", "leer", "knopf"]);
  tree.selectedIndex = 3;
  a3.gDBView.numSelected = 0;
  m.clearSearchSelection({ wrappedJSObject: a3 });
  assert.equal(tree.selectedIndex, 3);
});
