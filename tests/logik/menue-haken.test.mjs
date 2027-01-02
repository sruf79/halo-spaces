// Menüs: Knopf ≡ (Windows/Linux), Ordner-Kontextmenü und Trennlinien ohne „In neuem Tab öffnen“
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// Element-Attrappe mit Attributen, Lauschern und Kindern
function el(localName = "x", attrs = {}) {
  const lauscher = new Map();
  return {
    localName, hidden: false, children: [], attrs: { ...attrs },
    getAttribute(k) { return this.attrs[k] ?? null; },
    hasAttribute(k) { return k in this.attrs; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
    toggleAttribute(k, on) { if (on) this.attrs[k] = ""; else delete this.attrs[k]; },
    // Lauscher in der Fangphase stehen unter „Art!“: an- und abgemeldet werden sie in derselben Phase
    addEventListener(t, f, c) { const k = c === true ? `${t}!` : t; lauscher.set(k, [...(lauscher.get(k) || []), f]); },
    removeEventListener(t, f, c) { const k = c === true ? `${t}!` : t; lauscher.set(k, (lauscher.get(k) || []).filter(x => x != f)); },
    feuere(t, e) { for (const f of [...(lauscher.get(`${t}!`) || []), ...(lauscher.get(t) || [])]) f(e); },
    fang(t) { return (lauscher.get(`${t}!`) || []).length; },
    zahl() { return [...lauscher.values()].flat().length; },
    remove() { this.weg = true; },
  };
}

function knopfFenster() {
  const persist = [];
  const { context } = lade({ os: "Linux" });
  context.Services.xulStore.persist = (e, a) => persist.push(a);
  const bar = el("toolbar", { autohide: "" });
  const home = { isConnected: true, eingefuegt: null, insertBefore(b) { this.eingefuegt = b; } };
  const btn = Object.assign(el("toolbarbutton", { tooltiptext: "App Menu" }), { parentNode: home, nextSibling: null });
  const spaces = { after(b) { this.danach = b; } };
  const byId = { "button-appmenu": btn, "toolbar-menubar": bar, spacesToolbar: spaces };
  const win = { document: { getElementById: id => byId[id] || null } };
  const restorers = [];
  context.hookMenuToggle(win, restorers);
  const ereignis = (type, extra = {}) => {
    const e = { type, button: 0, gestoppt: false, stopImmediatePropagation() { this.gestoppt = true; }, preventDefault() {}, ...extra };
    btn.feuere(type, e);
    return e;
  };
  return { context, win, bar, btn, home, spaces, restorers, persist, ereignis };
}

test("hookMenuToggle: Klick, Eingabe- und Leertaste blenden die Menüleiste ein und aus und merken es", () => {
  const { bar, btn, spaces, persist, ereignis } = knopfFenster();
  assert.ok(spaces.danach === btn);
  assert.equal(btn.attrs.tooltiptext, "Show Menu Bar");
  ereignis("mousedown");
  assert.equal(bar.hasAttribute("autohide"), false);
  assert.equal(bar.hasAttribute("inactive"), false);
  assert.equal(btn.attrs["aria-pressed"], "true");
  assert.equal(btn.attrs.tooltiptext, "Hide Menu Bar");
  ereignis("keypress", { key: "Enter" });
  assert.equal(bar.hasAttribute("autohide"), true);
  assert.equal(bar.attrs.inactive, "true");
  ereignis("keypress", { key: " " });
  assert.equal(bar.hasAttribute("autohide"), false);
  assert.deepEqual(persist, ["autohide", "autohide", "autohide"]);
  // click wird nur geschluckt
  assert.equal(ereignis("click").gestoppt, true);
  assert.equal(persist.length, 3);
});

test("hookMenuToggle: rechte Taste, andere Tasten und ein Knopf mit Meldung bleiben bei Thunderbird", () => {
  const { btn, persist, ereignis } = knopfFenster();
  assert.equal(ereignis("mousedown", { button: 2 }).gestoppt, false);
  assert.equal(ereignis("keypress", { key: "ArrowDown" }).gestoppt, false);
  btn.setAttribute("badge-status", "update");
  assert.equal(ereignis("mousedown").gestoppt, false);
  assert.equal(persist.length, 0);
});

test("hookMenuToggle: nur einmal; Abbau stellt Platz und Tooltip her; auf dem Mac gar nicht", () => {
  const { context, win, btn, home, restorers } = knopfFenster();
  context.hookMenuToggle(win, restorers);
  assert.equal(restorers.length, 1);
  restorers[0]();
  assert.ok(home.eingefuegt === btn);
  assert.equal(btn.attrs.tooltiptext, "App Menu");
  assert.equal(btn.hasAttribute("aria-pressed"), false);
  assert.equal(btn.zahl(), 0);
  assert.equal("__mcMenuToggle" in win, false);
  const mac = lade().context;
  const leer = [];
  mac.hookMenuToggle({ document: { getElementById: () => el() } }, leer);
  assert.equal(leer.length, 0);
});

test("hookMenuToggle: Lauscher in der Fangphase vor Thunderbird, das Ereignis wird ganz geschluckt", () => {
  const { btn, ereignis } = knopfFenster();
  for (const t of ["mousedown", "keypress", "click"]) {
    assert.equal(btn.fang(t), 1, t);
  }
  let verhindert = 0;
  ereignis("mousedown", { preventDefault: () => verhindert++ });
  assert.equal(verhindert, 1);
});

test("hookMenuToggle: Thunderbirds AutoHideMenubar passt die Leiste selbst an", () => {
  const { win, bar, ereignis } = knopfFenster();
  let rufe = 0;
  win.AutoHideMenubar = { _updateState: () => rufe++ };
  ereignis("mousedown");
  ereignis("mousedown");
  assert.equal(rufe, 2);
  assert.equal(bar.hasAttribute("inactive"), false);
});

test("hookMenuToggle: Abbau ohne früheren Tooltip und mit altem Platz vor dem Nachbarn; ein abgehängter Platz bleibt leer", () => {
  for (const verbunden of [true, false]) {
    const { context } = lade({ os: "Linux" });
    context.Services.xulStore.persist = () => {};
    const eingefuegt = [];
    const home = { isConnected: verbunden, insertBefore: (b, vor) => eingefuegt.push(vor) };
    const nachbar = { parentNode: home };
    const btn = Object.assign(el(), { parentNode: home, nextSibling: nachbar });
    const byId = { "button-appmenu": btn, "toolbar-menubar": el(), spacesToolbar: { after() {} } };
    const restorers = [];
    context.hookMenuToggle({ document: { getElementById: id => byId[id] || null } }, restorers);
    restorers[0]();
    assert.equal(btn.hasAttribute("tooltiptext"), false);
    assert.equal(btn.__mcMenuToggle, false);
    assert.ok(eingefuegt.length === (verbunden ? 1 : 0) && (!verbunden || eingefuegt[0] === nachbar));
  }
});

const sep = () => el("menuseparator");
const eintrag = (extra = {}) => Object.assign(el("menuitem", extra.attrs), { display: extra.display || "block", hidden: !!extra.hidden });
function popup(...kinder) {
  const p = el("menupopup");
  p.children = kinder;
  for (const k of kinder) k.ownerDocument = { defaultView: { getComputedStyle: e => ({ display: e.display }) } };
  return p;
}
const versteckt = p => p.children.map(k => k.hasAttribute("mc-tidy-hidden"));

test("tidyMenuSeparators: keine Trennlinie am Anfang, am Ende oder doppelt; unsichtbare Einträge zählen nicht", () => {
  const { context } = lade();
  const p = popup(sep(), eintrag(), sep(), eintrag({ hidden: true }), sep(), eintrag({ attrs: { collapsed: "true" } }),
    eintrag(), sep(), eintrag({ display: "none" }));
  assert.equal(context.tidyMenuSeparators(p), true);
  assert.deepEqual(versteckt(p), [true, false, false, false, true, false, false, true, false]);
  const leer = popup(sep(), eintrag({ hidden: true }), sep());
  assert.equal(context.tidyMenuSeparators(leer), false);
  assert.deepEqual(versteckt(leer), [true, false, true]);
});

test("hookNewTabMenus: ein leeres Menü öffnet sich nicht; nach dem Zeigen wird nochmals aufgeräumt; Abbau", () => {
  const { context } = lade();
  const e1 = eintrag(), s = sep(), e2 = eintrag();
  const p = popup(e1, s, e2);
  p.querySelectorAll = () => p.children.filter(k => k.hasAttribute("mc-tidy-hidden"));
  const doc = { getElementById: id => (id == "mailContext" ? p : null) };
  const restorers = [];
  context.hookNewTabMenus(doc, restorers);
  context.hookNewTabMenus(doc, restorers);
  assert.equal(restorers.length, 1);
  let zu = 0;
  const zeige = type => p.feuere(type, { target: p, preventDefault: () => zu++ });
  zeige("popupshowing");
  assert.equal(zu, 0);
  e2.hidden = true;
  zeige("popupshown");
  assert.equal(s.hasAttribute("mc-tidy-hidden"), true);
  e1.hidden = true;
  zeige("popupshowing");
  assert.equal(zu, 1);
  // ein Untermenü meldet sich nicht für das äußere
  p.feuere("popupshowing", { target: e1, preventDefault: () => zu++ });
  assert.equal(zu, 1);
  restorers[0]();
  assert.equal(p.zahl(), 0);
  assert.equal(s.hasAttribute("mc-tidy-hidden"), false);
  assert.equal("__mcTidy" in p, false);
});

function ordnerMenue() {
  const { context } = lade();
  context.Ci = { nsMsgFolderFlags: { Virtual: 1, Junk: 2 } };
  const befehle = [], gezeigt = [], zeit = [], neu = [];
  const popupEl = el("menupopup");
  const anchor = { after(...x) { neu.push(...x); } };
  const byId = { folderPaneContext: popupEl, "folderPaneContext-markMailFolderAllRead": anchor };
  const mailWin = { document: { getElementById: () => null } };
  const a3 = {
    document: { getElementById: id => byId[id] || null, createXULElement: () => el("menuitem") },
    browsingContext: { topChromeWindow: mailWin },
    folderPaneContextMenu: { activeFolder: null }, gFolder: null,
    commandController: { doCommand: c => befehle.push(c) },
    setTimeout: f => zeit.push(f),
    displayFolder: f => { gezeigt.push(f); a3.gFolder = f; },
  };
  const restorers = [];
  context.hookFolderContextExtras(a3, restorers);
  const laufe = () => { while (zeit.length) zeit.shift()(); };
  return { a3, mailWin, popupEl, neu, befehle, gezeigt, restorers, laufe };
}
const ordner = (flags = 0, extra = {}) => ({ getFlag: f => !!(flags & f), server: { type: "imap", canHaveFilters: true }, ...extra });

test("hookFolderContextExtras: welche Einträge der Ordner zeigt", () => {
  const { a3, popupEl, neu } = ordnerMenue();
  assert.deepEqual(neu.map(x => x.id), ["mcFolderReadByDate", "mcFolderJunk", "mcFolderRunFilters", "mcFolderEraseJunk"]);
  const sichtbar = f => {
    a3.folderPaneContextMenu.activeFolder = f;
    popupEl.feuere("popupshowing", { target: popupEl });
    return neu.map(x => !x.hidden);
  };
  assert.deepEqual(sichtbar(ordner()), [true, true, true, false]);
  assert.deepEqual(sichtbar(ordner(2)), [true, true, true, true]);
  assert.deepEqual(sichtbar(ordner(1)), [false, false, false, false]);
  assert.deepEqual(sichtbar(ordner(0, { isServer: true })), [false, false, false, false]);
  assert.deepEqual(sichtbar(ordner(2, { server: { type: "rss" } })), [true, false, false, false]);
  assert.deepEqual(sichtbar(null), [false, false, false, false]);
});

test("hookFolderContextExtras: Beschriftung von Thunderbirds Eintrag, sonst die Kennung; nur einmal, nur mit Hauptfenster", () => {
  const { context } = lade();
  context.Ci = { nsMsgFolderFlags: {} };
  const bauen = ({ fehlt, schon } = {}) => {
    const neu = [];
    const byId = { folderPaneContext: el("menupopup"), "folderPaneContext-markMailFolderAllRead": { after: (...x) => neu.push(...x) } };
    if (schon) {
      byId.mcFolderJunk = el();
    }
    delete byId[fehlt];
    const src = el("menuitem", { label: "Nach Datum" });
    const mailWin = { document: { getElementById: id => (id == "menu_markReadByDate" ? src : null) } };
    context.hookFolderContextExtras({
      document: { getElementById: id => byId[id] || null, createXULElement: () => el("menuitem") },
      browsingContext: { topChromeWindow: fehlt == "fenster" ? null : mailWin },
    }, []);
    return neu.map(x => x.attrs.label);
  };
  assert.deepEqual(bauen(), ["Nach Datum", "mcFolderJunk", "Apply Rules", "Erase Junk Mail"]);
  for (const opt of [{ fehlt: "folderPaneContext" }, { fehlt: "folderPaneContext-markMailFolderAllRead" }, { fehlt: "fenster" }, { schon: true }]) {
    assert.deepEqual(bauen(opt), [], JSON.stringify(opt));
  }
});

test("hookFolderContextExtras: Befehl erst am gezeigten Ordner, die Suche wartet solange", () => {
  const { a3, mailWin, neu, befehle, gezeigt, restorers, laufe } = ordnerMenue();
  const junk = neu[1];
  const ziel = ordner();
  a3.folderPaneContextMenu.activeFolder = ziel;
  let verlassen = 0;
  junk.feuere("command");
  assert.deepEqual(gezeigt, [ziel]);
  assert.equal(mailWin.__mcHoldSearch, true);
  mailWin.__mcSearchLeave = () => verlassen++;
  laufe();
  assert.deepEqual(befehle, ["cmd_runJunkControls"]);
  assert.equal(mailWin.__mcHoldSearch, false);
  assert.equal(verlassen, 1);
  assert.equal(mailWin.__mcSearchLeave, null);
  // schon gezeigt: ohne Wechsel; inzwischen woanders: gar nicht
  junk.feuere("command");
  laufe();
  assert.equal(gezeigt.length, 1);
  assert.equal(befehle.length, 2);
  junk.feuere("command");
  a3.gFolder = ordner();
  laufe();
  assert.equal(befehle.length, 2);
  // Ordner nicht zeigbar: kein Befehl, Suche wieder frei
  a3.displayFolder = () => { throw new Error("weg"); };
  junk.feuere("command");
  laufe();
  assert.equal(mailWin.__mcHoldSearch, false);
  assert.equal(befehle.length, 2);
  restorers[0]();
  assert.equal(neu.every(x => x.weg), true);
});
