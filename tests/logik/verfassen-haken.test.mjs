// Verfassen-Fenster (lesen.js): Menüleisten-Knopf, Fensterknöpfe unter Windows, Schriftmenü, Cc/Bcc-Zeilen,
// Kontopunkte und Adressvorschläge – mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

const j = x => JSON.parse(JSON.stringify(x));
const neu = o => {
  const { context, prefs } = lade(o);
  context.log = () => {};
  return Object.assign(context, { __prefs: prefs });
};
const aufraeumer = () => {
  const s = new Set();
  return Object.assign(s, { alle: () => [...s].forEach(f => f()) });
};
const beobachter = liste => class {
  constructor(f) { this.f = f; liste.push(f); }
  observe() {}
  disconnect() { liste.splice(liste.indexOf(this.f), 1); }
};

function menueleiste(os, autohide = "true") {
  const context = neu({ os });
  const bar = el("toolbar"), tb = el("toolbar");
  autohide != null && bar.setAttribute("autohide", autohide);
  tb.prepend = (...k) => tb.append(...k);
  const prefBeob = [], dom = [];
  context.Services.prefs.addObserver = (k, f) => prefBeob.push(f);
  context.Services.prefs.removeObserver = (k, f) => prefBeob.splice(prefBeob.indexOf(f), 1);
  const win = { document: dokument({ "compose-toolbar-menubar2": bar, composeToolbar2: tb }), MutationObserver: beobachter(dom) };
  const clean = aufraeumer();
  context.hookComposeMenuToggle(win, clean);
  context.hookComposeMenuToggle(win, clean);
  const pref = vm.runInContext("COMPOSE_MENUBAR_PREF", context);
  return { context, bar, tb, btn: tb.children[0], clean, prefBeob, dom, pref };
}

test("Menüleiste im Verfassen-Fenster: am Mac kein Knopf", () => {
  assert.equal(menueleiste("Darwin").tb.children.length, 0);
});

test("Menüleiste: Knopf schaltet über die Einstellung, folgt Thunderbirds Menü und stellt beim Abbau her", () => {
  const h = menueleiste("Linux");
  const stand = () => [h.bar.hasAttribute("autohide"), h.btn.getAttribute("aria-pressed"), h.btn.getAttribute("tooltiptext"), h.bar.getAttribute("inactive")];
  assert.equal(h.tb.children.length, 1);
  assert.deepEqual(stand(), [true, "false", "Show Menu Bar", null]);
  h.btn.fire("command");
  assert.equal(h.context.__prefs.get(h.pref), true);
  h.prefBeob[0]();
  assert.deepEqual(stand(), [false, "true", "Hide Menu Bar", null]);
  // „Menu Bar“ im Kontextmenü
  h.bar.setAttribute("autohide", "true");
  h.dom[0]();
  assert.equal(h.context.__prefs.get(h.pref), false);
  assert.equal(h.btn.getAttribute("aria-pressed"), "false");
  h.bar.removeAttribute("autohide");
  h.clean.alle();
  assert.equal(h.bar.getAttribute("autohide"), "true");
  assert.equal(h.bar.getAttribute("inactive"), "true");
  assert.deepEqual([h.tb.children.length, h.prefBeob.length, h.dom.length, h.bar.__mcMenuToggle], [0, 0, 0, undefined]);
});

test("Fensterknöpfe nur unter Windows: vier Knöpfe, Schließen über cmd_close, Abbau stellt die Titelleiste her", () => {
  for (const os of ["Darwin", "Linux"]) {
    const context = neu({ os });
    const win = { document: dokument({ composeToolbar2: el("toolbar") }) };
    context.hookComposeTitlebar(win, aufraeumer());
    assert.equal(win.document.documentElement.attrs.size, 0);
  }
  const context = neu({ os: "WINNT" });
  const tb = el("toolbar");
  const getan = [];
  const win = {
    document: dokument({ composeToolbar2: tb }), minimize: () => getan.push("min"), maximize: () => getan.push("max"),
    restore: () => getan.push("her"), close: () => getan.push("zu"), goDoCommand: c => getan.push(c),
  };
  const clean = aufraeumer();
  context.hookComposeTitlebar(win, clean);
  context.hookComposeTitlebar(win, clean);
  const [box] = tb.children;
  assert.equal(tb.children.length, 1);
  assert.deepEqual(box.children.map(b => b.getAttribute("aria-label")), ["Minimize", "Maximize", "Restore Down", "Close"]);
  box.children.forEach(b => b.fire("command"));
  delete win.goDoCommand;
  box.children[3].fire("command");
  assert.deepEqual(getan, ["min", "max", "her", "cmd_close", "zu"]);
  clean.alle();
  assert.equal(tb.children.length, 0);
  assert.equal(win.document.documentElement.attrs.size, 0);
});

test("Schriftmenü: Systemschrift wählt den ersten Eintrag, ihr Eintrag „zuletzt benutzt“ fällt weg", () => {
  const context = neu();
  context.isComposeSystemFont = v => v == "system";
  const zustand = el("command");
  zustand.setAttribute("state", "system");
  const eintrag = wert => { const i = el("menuitem"); i.setAttribute("value", wert); return i; };
  const popup = el("menupopup");
  popup.append(eintrag("system"), eintrag("Arial"));
  popup.sel['menuitem[used="true"]'] = [...popup.children];
  const menu = { menupopup: popup, selectedIndex: 7 };
  const gerufen = [];
  const orig = v => gerufen.push(v);
  const win = { document: dokument({ FontFaceSelect: menu, cmd_fontFace: zustand }), onFontFaceChange: orig };
  const clean = aufraeumer();
  context.hookComposeFontMenu(win, clean);
  assert.equal(menu.selectedIndex, 0);
  assert.deepEqual(popup.children.map(i => i.getAttribute("value")), ["Arial"]);
  zustand.setAttribute("state", "Arial");
  win.onFontFaceChange("x");
  assert.deepEqual(gerufen, ["x"]);
  clean.alle();
  assert.equal(win.onFontFaceChange, orig);
});

function zeilen({ an = ["bcc"] } = {}) {
  const context = neu();
  const zeile = (id, versteckt = true) => {
    const kl = new Set(versteckt ? ["hidden"] : []);
    const r = el("div", { classList: { contains: c => kl.has(c), add: c => kl.add(c), remove: c => kl.delete(c) }, dataset: { showSelfMenuitem: `m-${id}` }, contains: t => t.zeile == id });
    r.id = id;
    return r;
  };
  const cc = zeile("addressRowCc"), bcc = zeile("addressRowBcc"), reply = zeile("addressRowReply");
  const popup = el("menupopup");
  popup.insertBefore = (n, vor) => vor.before(n);
  const trenner = el("menuseparator");
  popup.append(trenner);
  const alt = el("menuitem");
  alt.setAttribute("acceltext", "⇧⌘B");
  const gesperrt = el("menuitem");
  gesperrt.setAttribute("disabled", "true");
  const doc = dokument({
    addressRowCc: cc, addressRowBcc: bcc, addressRowReply: reply, menu_View_Popup: popup,
    viewMenuBeforeAddressSidebarSeparator: trenner, menu_showBccField: alt, "m-addressRowReply": gesperrt,
  });
  an.forEach(k => context.__prefs.set(`extensions.mailcards.composeRow.${k}`, true));
  const dom = [], ab = el("doc");
  doc.addEventListener = ab.addEventListener;
  doc.removeEventListener = ab.removeEventListener;
  const win = {
    document: doc, MutationObserver: beobachter(dom),
    addressRowSetVisibility: (r, v) => v && r.classList.remove("hidden"),
    showAndFocusAddressRow: id => doc.getElementById(id).classList.remove("hidden"),
    hideAddressRowFromWithin: async r => r.nein || r.classList.add("hidden"),
  };
  const clean = aufraeumer();
  context.hookComposeRows(win, clean);
  context.hookComposeRows(win, clean);
  const versteckt = () => [cc, bcc, reply].map(r => r.classList.contains("hidden"));
  return { context, win, doc, popup, cc, bcc, reply, alt, ab, dom, clean, versteckt, items: () => popup.children.slice(0, -1) };
}

test("Kopfzeilen: Cc und eingeschaltete Zeilen stehen, auch wenn Thunderbird sie ausblendet", () => {
  const h = zeilen();
  assert.deepEqual(h.versteckt(), [false, false, true]);
  h.cc.classList.add("hidden");
  h.bcc.classList.add("hidden");
  h.dom[0]();
  assert.deepEqual(h.versteckt(), [false, false, true]);
});

test("Kopfzeilen im Menü View: Häkchen nach Stand, Sperre und Kürzel; Wahl merkt sich die Zeile", async () => {
  const h = zeilen();
  h.popup.fire("popupshowing", { target: h.popup });
  const [bcc, reply] = h.items();
  assert.deepEqual([bcc.getAttribute("checked"), reply.getAttribute("checked")], ["true", null]);
  assert.deepEqual([!!bcc.disabled, reply.disabled, bcc.getAttribute("acceltext")], [false, true, "⇧⌘B"]);
  reply.fire("command");
  assert.equal(h.context.__prefs.get("extensions.mailcards.composeRow.replyTo"), true);
  bcc.fire("command");
  await new Promise(r => setImmediate(r));
  assert.equal(h.context.__prefs.get("extensions.mailcards.composeRow.bcc"), false);
  assert.equal(h.bcc.classList.contains("hidden"), true);
});

test("Kopfzeilen: × fragt nach wie Thunderbird; bleibt die Zeile, bleibt sie eingeschaltet; Abbau", async () => {
  const h = zeilen();
  h.bcc.nein = true;
  const klick = (zeile, knopf) => h.ab.fire("click", { target: { zeile, closest: () => knopf } });
  assert.equal(klick("addressRowBcc", true).prevented, true);
  assert.equal(klick("addressRowBcc", null).prevented, false);
  assert.equal(klick("addressRowCc", true).prevented, false);
  await new Promise(r => setImmediate(r));
  assert.equal(h.context.__prefs.get("extensions.mailcards.composeRow.bcc"), true);
  h.clean.alle();
  assert.equal(h.items().length, 0);
  assert.equal(h.ab.listeners.length + h.popup.listeners.length + h.dom.length, 0);
  assert.equal(h.alt.hidden, false);
  assert.equal(h.popup.__mcRows, undefined);
});

test("Kontopunkte im Absenderfeld: Farbe je Konto, ohne Konto keiner; Abbau", () => {
  const context = neu();
  context.accountColor = n => `farbe-${n}`;
  vm.runInContext("MailServices", context).accounts.getAccount = k =>
    ({ a: { incomingServer: { type: "imap", prettyName: "A" } }, lok: { incomingServer: { type: "none" } } })[k] ?? null;
  const item = k => { const i = el("menuitem"); i.setAttribute("accountkey", k); return i; };
  const popup = el("menupopup"), list = el("menulist");
  const [a, lok, weg] = [item("a"), item("lok"), item("weg")];
  popup.append(a, lok, weg);
  popup.sel[":scope > menuitem[accountkey]"] = [a, lok, weg];
  list.setAttribute("accountkey", "a");
  const dom = [];
  const win = { document: dokument({ msgIdentity: list, msgIdentityPopup: popup }), MutationObserver: beobachter(dom) };
  const clean = aufraeumer();
  context.hookComposeIdentityDots(win, clean);
  const farben = () => [a, lok, weg, list].map(e => e.style.getPropertyValue("--mc-acc"));
  assert.deepEqual(farben(), ["farbe-A", "", "", "farbe-A"]);
  assert.equal(list.hasAttribute("mc-acc-dots"), true);
  list.setAttribute("accountkey", "lok");
  dom[0]();
  assert.deepEqual(farben(), ["farbe-A", "", "", ""]);
  clean.alle();
  assert.deepEqual(farben(), ["", "", "", ""]);
  assert.deepEqual([list.hasAttribute("mc-acc-dots"), list.__mcAccDots], [false, undefined]);
});

function vorschlaege(eintraege) {
  const context = neu();
  vm.runInContext("MailServices", context).ab.directories = [{ childNodes: [{ dirName: "Team" }, { dirName: "rund@example.org" }] }];
  const rows = eintraege.map(([, typ = "gloda-abook"]) => {
    const row = el("autocomplete-row-item");
    row.shadowRoot = { adoptedStyleSheets: [] };
    const item = el("richlistitem");
    item.sel[":scope > autocomplete-row-item"] = row;
    item.setAttribute("originaltype", typ);
    return { item, row };
  });
  const popup = el("panel", {
    localName: "panel", richlistbox: { children: rows.map(r => r.item) },
    mInput: { controller: { matchCount: eintraege.length, getValueAt: i => eintraege[i][0], getLabelAt: i => eintraege[i][2] ?? eintraege[i][0] } },
  });
  popup.setAttribute("type", "autocomplete-richlistbox");
  const orig = () => "ergebnis";
  popup._appendAutocompleteResults = orig;
  const doc = dokument();
  doc.sel['panel[type="autocomplete-richlistbox"]'] = [popup];
  const win = { document: doc, CSSStyleSheet: class { replaceSync() {} } };
  const clean = aufraeumer();
  context.hookAddressSuggest(win, clean);
  doc.fire("popupshowing", { target: popup });
  return { context, rows, popup, doc, orig, clean };
}

test("Adressvorschläge: Name über Adresse mit Buchname; Liste nur als Name; anderes bleibt", () => {
  const h = vorschlaege([
    ['"Muster, Anna" <anna@example.org>', "gloda-abook", '"Muster, Anna" <anna@example.org> — Privat'],
    ["solo@example.org", "gloda-abook", "solo@example.org — Privat"],
    ["Team <Team>", "gloda-abook", "Team <Team> — Privat"],
    ["x@example.org", "history"],
    ["rund@example.org <rund@example.org>"],
  ]);
  const zeile = i => [h.rows[i].row.label ?? null, h.rows[i].row.description ?? null, h.rows[i].item.hasAttribute("mc-ac-list")];
  assert.deepEqual(zeile(0), ["Muster, Anna", "anna@example.org — Privat", false]);
  assert.deepEqual(zeile(1), ["solo@example.org — Privat", null, false]);
  assert.deepEqual(zeile(2), ["Team", "Privat", true]);
  assert.deepEqual(zeile(3), [null, null, false]);
  assert.deepEqual(zeile(4), ["rund@example.org", null, true]);
  assert.deepEqual(h.rows.map(r => r.row.shadowRoot.adoptedStyleSheets.length), [1, 1, 1, 0, 1]);
  assert.equal(h.popup._appendAutocompleteResults(), "ergebnis");
  assert.deepEqual(h.rows.map(r => r.row.shadowRoot.adoptedStyleSheets.length), [1, 1, 1, 0, 1]);
  h.clean.alle();
  assert.equal(h.popup._appendAutocompleteResults, h.orig);
  assert.deepEqual(h.rows.map(r => r.row.shadowRoot.adoptedStyleSheets.length), [0, 0, 0, 0, 0]);
  assert.equal(h.rows.some(r => r.item.hasAttribute("mc-ac-list")), false);
  assert.equal(h.doc.listeners.length, 0);
});
