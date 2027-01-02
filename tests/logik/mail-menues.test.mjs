// Mail: Schlagwort-Menüs (TagMenus), Untermenü „Remind Me“ (Remind.hookMenu), eigene Sendezeit (SendLater.askTime) und
// die Pfeiltasten im Abschnitt „Search“ der Ordnerliste; Menüs und Fenster sind kleine Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// kleines Element: Attribute, Klassen, Kinder, Ereignisse; selektor → Ergebnis über finde
function element(localName, { attrs = {}, finde = {} } = {}) {
  const a = new Map(Object.entries(attrs)), hoerer = [];
  const el = {
    localName, children: [], hidden: false, nachbarn: [], weg: false, hoerer, __proto__: null,
    classList: { liste: new Set(), add: (...n) => n.forEach(x => el.classList.liste.add(x)), contains: n => el.classList.liste.has(n) },
    getAttribute: n => a.get(n) ?? null, setAttribute: (n, v) => a.set(n, String(v)), removeAttribute: n => a.delete(n), hasAttribute: n => a.has(n),
    toggleAttribute: n => (a.has(n) ? a.delete(n) : a.set(n, "")),
    append: (...k) => el.children.push(...k), replaceChildren: (...k) => { el.children = k; }, after: n => el.nachbarn.push(n), remove: () => { el.weg = true; },
    addEventListener: (typ, fn) => hoerer.push([typ, fn]),
    removeEventListener: (typ, fn) => { const i = hoerer.findIndex(h => h[0] == typ && h[1] == fn); i >= 0 && hoerer.splice(i, 1); },
    melde: (typ, event = {}) => [...hoerer].filter(h => h[0] == typ).forEach(h => h[1]({ target: el, ...event })),
    querySelector: s => finde[s] ?? null, querySelectorAll: s => finde[s] ?? [],
  };
  return el;
}

function schlagworte() {
  const x = lade();
  x.context.MailServices.tags.getAllTags = () => [{ key: "$label1", tag: "Wichtig & neu", color: "#FF0000" }, { key: "$label2", tag: "Arbeit", color: "#FF9900" }];
  const doc = { defaultView: { matchMedia: () => ({ matches: false }) } };
  const popup = Object.assign(element("menupopup"), { ownerDocument: doc });
  const punkt = (value, attrs = {}) => Object.assign(element("menuitem", { attrs: { value, ...attrs } }), { ownerDocument: doc });
  return { ...x, popup, punkt };
}

test("Schlagwort-Menü: Einträge mit Namen ohne Ziffer und Farbsymbol, übrige Einträge bleiben", () => {
  const { TagMenus, popup, punkt } = schlagworte();
  const eins = punkt("$label1", { type: "checkbox", checked: "true", style: "color: red", "data-l10n-id": "tag", label: "1 Wichtig" });
  const zwei = punkt("$label2", { type: "checkbox" });
  const neu = punkt("", { label: "New Tag…" });
  popup.children = [neu, element("menuseparator", { attrs: { value: "$label1" } }), eins, zwei];
  TagMenus.decorate(popup);
  assert.deepEqual(["label", "type", "style", "data-l10n-id"].map(n => eins.getAttribute(n)), ["Wichtig & neu", null, null, null]);
  assert.ok(eins.classList.contains("mc-tag-item") && zwei.classList.contains("mc-tag-item"));
  assert.match(decodeURIComponent(eins.getAttribute("image")), /fill="#/);
  assert.match(decodeURIComponent(zwei.getAttribute("image")), /fill="none"/);
  assert.deepEqual([neu.getAttribute("label"), neu.getAttribute("image"), neu.classList.contains("mc-tag-item")], ["New Tag…", null, false]);
  assert.equal(popup.children[1].classList.contains("mc-tag-item"), false);
});

test("Schlagwort-Menü: eine Wahl schaltet das Häkchen genau einmal um, auch wenn das Menü mehrmals aufgebaut wurde", () => {
  const { TagMenus, popup, punkt } = schlagworte();
  const eins = punkt("$label1"), fremd = punkt("x");
  popup.children = [eins, fremd];
  TagMenus.decorate(popup);
  TagMenus.decorate(popup);
  popup.melde("command", { target: eins });
  assert.equal(eins.hasAttribute("checked"), true);
  popup.melde("command", { target: eins });
  assert.equal(eins.hasAttribute("checked"), false);
  popup.melde("command", { target: fremd });
  assert.equal(fremd.hasAttribute("checked"), false);
});

test("Schlagwort-Menü: nach jedem Aufbau durch Thunderbird geschmückt, Argumente und this bleiben; Abschalten stellt her", () => {
  const { TagMenus } = schlagworte();
  const rufe = [], geschmueckt = [];
  const tagpopup = {};
  function InitMessageTags(...a) { rufe.push(["fenster", this, ...a]); }
  function _initMessageTags(...a) { rufe.push(["kontext", this, ...a]); }
  const ctx = { _initMessageTags };
  const w = { InitMessageTags, mailContextMenu: ctx, document: { getElementById: id => (id == "mailContext-tagpopup" ? tagpopup : null) } };
  TagMenus.decorate = p => geschmueckt.push(p);
  assert.equal(TagMenus.attached(w), false);
  TagMenus.attach(w);
  TagMenus.attach(w); // zweimal: nicht doppelt geschmückt
  assert.equal(TagMenus.attached(w), true);
  const parent = {};
  w.InitMessageTags(parent, 1);
  ctx._initMessageTags("a");
  assert.equal(rufe.length, 2);
  assert.ok(rufe[0][1] == w && rufe[0][2] == parent && rufe[0][3] == 1 && rufe[1][1] == ctx && rufe[1][2] == "a");
  assert.ok(geschmueckt.length == 2 && geschmueckt[0] == parent && geschmueckt[1] == tagpopup);
  TagMenus.detach(w);
  assert.ok(w.InitMessageTags == InitMessageTags && ctx._initMessageTags == _initMessageTags && !TagMenus.attached(w));
});

test("Schlagwort-Menü: scheitert das Schmücken, ist Thunderbirds Menü trotzdem aufgebaut; Fenster ohne die Funktionen bleiben unberührt", () => {
  const { TagMenus } = schlagworte();
  let gebaut = 0;
  const w = { InitMessageTags: () => gebaut++ };
  TagMenus.decorate = () => {
    throw new Error("kaputt");
  };
  TagMenus.attach(w);
  w.InitMessageTags({});
  assert.equal(gebaut, 1);
  const leer = {};
  TagMenus.attach(leer);
  assert.equal(TagMenus.attached(leer), false);
  TagMenus.detach(leer);
  assert.deepEqual(Object.keys(leer), []);
});

// Kontextmenü der Mailliste mit dem Untermenü „Remind Me“
function erinnern() {
  const x = lade();
  x.context.Services.intl.DateTimeFormat = Intl.DateTimeFormat;
  const teile = { mailContext: element("menupopup"), "mailContext-mark": element("menu") };
  const erinnert = [];
  const win = { gDBView: { getSelectedMsgHdrs: () => ["mail"] } };
  const doc = { defaultView: win, createXULElement: element, getElementById: id => teile[id] ?? null };
  Object.assign(x.Remind, { start() {}, remind: async (hdrs, when) => erinnert.push([hdrs, when]), canRemind: hdrs => hdrs.length > 0 });
  x.Remind.hookMenu(doc);
  const menu = teile["mailContext-mark"].nachbarn[0];
  return { ...x, teile, doc, win, menu, innen: menu?.children[0], erinnert };
}

test("Erinnern im Kontextmenü: Zeiten entstehen erst beim Öffnen und immer frisch, die Wahl gilt für die gewählten Mails", () => {
  const { Remind, innen, win, erinnert } = erinnern();
  const wann = new Date(2027, 0, 4, 8, 0);
  Remind.choices = () => [["Remind Me Tomorrow", new Date(2027, 0, 2, 8, 0)], ["Remind Me Next Week", wann]];
  assert.equal(innen.children.length, 0);
  innen.melde("popupshowing");
  innen.melde("popupshowing");
  assert.equal(innen.children.length, 2);
  assert.match(innen.children[1].getAttribute("label"), /^Remind Me Next Week \(Mon, .*8:00.*\)$/);
  // erst die Mails beim Klick zählen
  win.gDBView.getSelectedMsgHdrs = () => ["a", "b"];
  innen.children[1].melde("command");
  assert.deepEqual([...erinnert[0][0]], ["a", "b"]);
  assert.equal(erinnert[0][1], wann);
});

test("Erinnern im Kontextmenü: ohne passende Mail oder Ansicht ausgeblendet; Untermenüs lösen die Prüfung nicht aus", () => {
  const { teile, menu, win } = erinnern();
  const popup = teile.mailContext;
  popup.melde("popupshowing");
  assert.equal(menu.hidden, false);
  win.gDBView = null;
  popup.melde("popupshowing", { target: {} });
  assert.equal(menu.hidden, false);
  popup.melde("popupshowing");
  assert.equal(menu.hidden, true);
});

test("Erinnern im Kontextmenü: kein zweites Untermenü, keines ohne Thunderbirds „Mark“", () => {
  const { Remind, teile, doc, menu } = erinnern();
  teile.mcRemindMenu = menu;
  Remind.hookMenu(doc);
  assert.equal(teile["mailContext-mark"].nachbarn.length, 1);
  delete teile.mcRemindMenu;
  const popup = teile.mailContext, vorher = popup.hoerer.length;
  delete teile["mailContext-mark"];
  Remind.hookMenu(doc);
  assert.equal(popup.hoerer.length, vorher);
});

// Uhr der geladenen Datei anhalten
function uhr(context, jetzt) {
  const Echt = Date;
  context.Date = class extends Echt {
    constructor(...a) { super(...(a.length ? a : [jetzt])); }
    static now() { return jetzt; }
  };
}

function sendezeit(jetzt) {
  const { SendLater, context } = lade();
  uhr(context, jetzt.getTime());
  const teile = {}, geoeffnet = [], geplant = [];
  let zu = 0;
  const doc = {
    getElementById: id => teile[id] ?? null, createElementNS: (_, name) => element(name),
    createXULElement: name => {
      const p = Object.assign(element(name), { openPopup: (...a) => geoeffnet.push(a), hidePopup: () => zu++ });
      p.querySelector = () => p.children[0].children[1];
      return p;
    },
    documentElement: { append: p => { teile[p.id] = p; } },
  };
  const win = { document: doc };
  SendLater.schedule = (w, when) => geplant.push([w, when.getTime()]);
  const frage = () => SendLater.askTime(win, "knopf");
  return { frage, geoeffnet, geplant, win, zu: () => zu, panel: () => teile.mcSendLaterPanel, feld: () => teile.mcSendLaterPanel.children[0].children[1],
    ok: () => teile.mcSendLaterPanel.children[0].children[2].melde("click") };
}

test("Später senden, eigene Zeit: vorgeschlagen ist die nächste volle Stunde, auch über Mitternacht und Jahreswechsel", () => {
  for (const [jetzt, soll] of [[new Date(2026, 10, 5, 9, 50), "2026-11-05T10:00"], [new Date(2026, 11, 31, 23, 10), "2027-01-01T00:00"]]) {
    const s = sendezeit(jetzt);
    s.frage();
    assert.equal(s.feld().value, soll);
    assert.equal(s.geoeffnet[0][0], "knopf");
  }
});

test("Später senden, eigene Zeit: leere, vergangene und die jetzige Zeit planen nichts und lassen das Fenster offen", () => {
  const jetzt = new Date(2026, 10, 5, 9, 0);
  const s = sendezeit(jetzt);
  s.frage();
  for (const wert of ["", "2026-11-05T08:59", "2026-11-05T09:00"]) {
    s.feld().value = wert;
    s.ok();
  }
  assert.deepEqual([s.geplant.length, s.zu()], [0, 0]);
  s.feld().value = "2026-11-05T09:01";
  s.ok();
  assert.deepEqual([s.geplant.length, s.geplant[0][0] == s.win, s.geplant[0][1], s.zu()], [1, true, new Date(2026, 10, 5, 9, 1).getTime(), 1]);
});

test("Später senden, eigene Zeit: erneut geöffnet dasselbe Fenster mit frischem Vorschlag, ein Klick plant einmal", () => {
  const s = sendezeit(new Date(2026, 10, 5, 9, 50));
  s.frage();
  const erstes = s.panel();
  s.feld().value = "2030-01-01T00:00";
  s.frage();
  assert.ok(s.panel() === erstes);
  assert.equal(s.feld().value, "2026-11-05T10:00");
  s.ok();
  assert.equal(s.geplant.length, 1);
});

// Ordnerliste mit dem Abschnitt „Search“ (drei Bereiche)
function suchbereich() {
  const { CardEnhancer } = lade();
  const fokus = [], gewaehlt = [], aufraeumen = [];
  const zeile = mcScope => ({ dataset: { mcScope }, focus: () => fokus.push(mcScope) });
  const zeilen = ["all", "account:1", "folder"].map(zeile);
  const abschnitt = { querySelectorAll: () => zeilen };
  const tree = Object.assign(element("ul", { finde: { ':scope > li[data-mode="mc-search"]': abschnitt } }), { ownerDocument: {}, focus: () => fokus.push("liste") });
  const ich = Object.assign(Object.create(CardEnhancer.prototype), { setSearchScope: (top, key) => gewaehlt.push(key), addWinRestorer: (w, fn) => aufraeumen.push(fn) });
  ich.hookSearchSectionKeys(tree, {});
  const taste = (target, key, extra = {}) => {
    let halt = 0;
    tree.melde("keydown", { target, key, preventDefault: () => halt++, stopPropagation: () => halt++, ...extra });
    return halt == 2;
  };
  return { ich, tree, zeilen, fokus, gewaehlt, aufraeumen, taste };
}

test("Suchbereiche per Tastatur: Pfeile gehen durch die Zeilen, oben ist Schluss, unten zurück in die Ordnerliste", () => {
  const { tree, zeilen, fokus, taste } = suchbereich();
  assert.equal(taste(tree, "ArrowUp"), true);
  taste(zeilen[2], "ArrowUp");
  taste(zeilen[0], "ArrowUp");
  taste(zeilen[0], "ArrowDown");
  taste(zeilen[2], "ArrowDown");
  assert.deepEqual(fokus, ["folder", "account:1", "all", "account:1", "liste"]);
});

test("Suchbereiche per Tastatur: Eingabe und Leertaste wählen den Bereich, der Fokus bleibt", () => {
  const { zeilen, fokus, gewaehlt, taste } = suchbereich();
  assert.equal(taste(zeilen[1], "Enter"), true);
  assert.equal(taste(zeilen[2], " "), true);
  assert.deepEqual([gewaehlt, fokus], [["account:1", "folder"], []]);
});

test("Suchbereiche per Tastatur: alles andere bleibt bei Thunderbird (Pfeil runter in der Liste, Ordnerzeilen, Sondertasten, Buchstaben)", () => {
  const { tree, zeilen, fokus, gewaehlt, taste } = suchbereich();
  assert.equal(taste(tree, "ArrowDown"), false);
  assert.equal(taste({}, "ArrowUp"), false);
  assert.equal(taste(zeilen[0], "a"), false);
  for (const extra of ["ctrlKey", "metaKey", "altKey", "shiftKey"]) {
    assert.equal(taste(zeilen[0], "ArrowDown", { [extra]: true }), false, extra);
  }
  tree.querySelector = () => null; // ohne Suche kein Abschnitt
  assert.equal(taste(tree, "ArrowUp"), false);
  assert.deepEqual([fokus, gewaehlt], [[], []]);
});

test("Suchbereiche per Tastatur: je Ordnerliste ein Beobachter, Abschalten nimmt ihn weg", () => {
  const { ich, tree, aufraeumen } = suchbereich();
  ich.hookSearchSectionKeys(tree, {});
  assert.deepEqual([tree.hoerer.length, aufraeumen.length], [1, 1]);
  aufraeumen[0]();
  assert.equal(tree.hoerer.length, 0);
  ich.hookSearchSectionKeys(tree, {});
  assert.equal(tree.hoerer.length, 1);
});
