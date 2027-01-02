// Ordnerliste (decorateFolders) mit DOM-Attrappen: Warndreiecke, eigene Zeilen der Favoriten, Abschnitte, Tasten,
// Beobachter und Abschalten
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// Kleiner Baum mit den gebrauchten Selektoren (Typ, #id, .klasse, [attr], [attr="wert"], :not(…), :scope, > und Abstand)
const kebab = k => "data-" + k.replace(/[A-Z]/g, c => "-" + c.toLowerCase());
function teile(sel, zeichen) {
  const out = [""];
  let tiefe = 0;
  for (const c of sel) {
    tiefe += c == "(" || c == "[" ? 1 : c == ")" || c == "]" ? -1 : 0;
    if (!tiefe && zeichen.includes(c)) {
      out.push("");
    } else {
      out[out.length - 1] += c;
    }
  }
  return out;
}
function einfach(e, teil, scope) {
  const stuecke = teil.match(/:not\((?:[^()]|\([^()]*\))*\)|\[[^\]]*\]|[.#:]?[\w-]+/g) || [];
  return stuecke.every(s => {
    if (s.startsWith(":not(")) {
      return !teile(s.slice(5, -1), ",").some(x => einfach(e, x.trim(), scope));
    }
    if (s == ":scope") {
      return e === scope;
    }
    if (s.startsWith(".")) {
      return e.classList.contains(s.slice(1));
    }
    if (s.startsWith("#")) {
      return e.getAttribute("id") == s.slice(1);
    }
    if (s.startsWith("[")) {
      const [, name, wert] = s.match(/^\[([\w-]+)(?:=['"]?([^'"\]]*)['"]?)?\]$/);
      return wert == null ? e.hasAttribute(name) : e.getAttribute(name) == wert;
    }
    return e.localName == s;
  });
}
function passt(e, sel, scope) {
  return teile(sel, ",").some(eins => {
    const kette = eins.trim().replace(/\s*>\s*/g, ">");
    const glieder = teile(kette, "> "), zeichen = [];
    let tiefe = 0;
    for (const c of kette) {
      tiefe += c == "(" || c == "[" ? 1 : c == ")" || c == "]" ? -1 : 0;
      if (!tiefe && (c == ">" || c == " ")) {
        zeichen.push(c);
      }
    }
    const ab = (el, i) => {
      if (!el || !einfach(el, glieder[i], scope)) {
        return false;
      }
      if (!i) {
        return true;
      }
      if (zeichen[i - 1] == ">") {
        return ab(el.parentElement, i - 1);
      }
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (ab(p, i - 1)) {
          return true;
        }
      }
      return false;
    };
    return ab(e, glieder.length - 1);
  });
}
function h(tag, attrs = {}, ...kinder) {
  const a = new Map();
  const e = {
    localName: tag, nodeType: 1, children: [], parentElement: null, textContent: "", listeners: [],
    get parentNode() { return this.parentElement; },
    get firstElementChild() { return this.children[0] ?? null; },
    get lastElementChild() { return this.children.at(-1) ?? null; },
    setAttribute: (n, v) => a.set(n, String(v)),
    getAttribute: n => (a.has(n) ? a.get(n) : null),
    hasAttribute: n => a.has(n),
    removeAttribute: n => a.delete(n),
    get className() { return a.get("class") ?? ""; },
    set className(v) { a.set("class", v); },
    get title() { return a.get("title") ?? ""; },
    set title(v) { a.set("title", v); },
    classList: { contains: c => (a.get("class") ?? "").split(" ").includes(c) },
    dataset: new Proxy({}, {
      get: (_, k) => a.get(kebab(k)),
      set: (_, k, v) => (a.set(kebab(k), String(v)), true),
    }),
    style: { props: {}, setProperty(n, v) { this.props[n] = v; }, removeProperty(n) { delete this.props[n]; if (n == "order") { delete this.order; } } },
    remove() {
      const p = this.parentElement;
      p && p.children.splice(p.children.indexOf(this), 1);
      this.parentElement = null;
    },
    setzen(k, i) { k.remove(); k.parentElement = this; this.children.splice(i, 0, k); },
    append(...k) { k.forEach(x => this.setzen(x, this.children.length)); },
    prepend(k) { this.setzen(k, 0); },
    before(k) { k.remove(); this.parentElement.setzen(k, this.parentElement.children.indexOf(this)); },
    after(k) { k.remove(); this.parentElement.setzen(k, this.parentElement.children.indexOf(this) + 1); },
    replaceChildren(...k) { [...this.children].forEach(x => x.remove()); this.append(...k); },
    alle() { return this.children.flatMap(k => [k, ...k.alle()]); },
    querySelectorAll(s) { return this.alle().filter(k => passt(k, s, this)); },
    querySelector(s) { return this.querySelectorAll(s)[0] ?? null; },
    matches(s) { return passt(this, s, null); },
    closest(s) {
      for (let p = this; p; p = p.parentElement) {
        if (passt(p, s, null)) {
          return p;
        }
      }
      return null;
    },
    contains(k) { return k === this || this.alle().includes(k); },
    addEventListener(type, fn, capture) { this.listeners.push({ type, fn, capture: capture === true }); },
    removeEventListener(type, fn, capture) {
      const i = this.listeners.findIndex(l => l.type == type && l.fn == fn && l.capture == (capture === true));
      i >= 0 && this.listeners.splice(i, 1);
    },
    fire(type, ev = {}) {
      const event = { type, target: this, prevented: false, stopped: false, preventDefault() { this.prevented = true; },
        stopPropagation() { this.stopped = true; }, ...ev };
      this.listeners.filter(l => l.type == type).forEach(l => l.fn(event));
      return event;
    },
  };
  for (const [n, v] of Object.entries(attrs)) {
    a.set(n, String(v));
  }
  e.append(...kinder);
  return e;
}

const FLAGS = { Inbox: 1, Drafts: 2, SentMail: 4, Junk: 8, Trash: 16, Archive: 32, Templates: 64, Queue: 128 };

function liste({ gruppiert = true, lokal = true, smartModi = [] } = {}) {
  const { context } = lade({ locale: "de" });
  context.Ci = { nsMsgFolderFlags: FLAGS, nsIMsgFolder: { NO_SORT_VALUE: 0 }, nsIFolderListener: { added: 1, removed: 2, propertyFlagChanged: 4 },
    nsMsgMessageFlags: { Marked: 4, IMAPDeleted: 8 } };
  const ordner = new Map();
  const hoerer = [];
  context.MailServices = {
    folderLookup: { getFolderForURL: u => ordner.get(u) ?? null },
    accounts: { localFoldersServer: lokal ? {} : null, accounts: [], getIncomingServer: k => ({ prettyName: `Konto ${k}` }) },
    mailSession: { AddFolderListener: (l, f) => hoerer.push({ l, f }), RemoveFolderListener: l => hoerer.splice(hoerer.findIndex(x => x.l == l), 1) },
  };
  context.orderedServers = () => [];
  context.accountReorder = () => () => {};
  context.folderReorder = () => () => {};
  context.folderDrawnOrder = (_, r) => r;
  const geoeffnet = [], gefuellt = [];
  context.kontoWarnOeffnen = (btn, byKey, zurueck) => { geoeffnet.push([btn.dataset.serverKey, byKey]); zurueck(); };
  context.kontoWarnFuellen = (panel, btn) => gefuellt.push(btn);
  const outbox = { URI: "x://outbox" };
  vm.runInContext("SendLater", context).outbox = () => outbox;
  const KontoStatus = vm.runInContext("KontoStatus", context);
  const zustaende = {};
  KontoStatus.zustand = k => zustaende[k] ?? { dreieck: false };
  let neuZustand;
  KontoStatus.beobachten = fn => ((neuZustand = fn), () => (neuZustand = null));

  let nr = 0;
  const reihe = (name, { flag = 0, typ, konto, serverKey, server = "k1", uri } = {}, ...kinder) => {
    const li = h("li", { is: "folder-tree-row", ...(typ && { "data-folder-type": typ }), ...(konto && { "data-server-type": konto, "data-server-key": serverKey }) },
      h("div", { class: "container" }, h("span", { class: "name" })), h("ul", {}, ...kinder));
    // wie Thunderbird: die Zeile bringt ihre eigene Zählung am Prototyp mit
    Object.setPrototypeOf(li, Object.create(Object.getPrototypeOf(li), { updateUnreadMessageCount: { value() {}, writable: true, configurable: true } }));
    li.querySelector(".name").textContent = name;
    li.uri = uri ?? `imap://x/${nr++}/${name}`;
    ordner.set(li.uri, { name, getFlag: m => flag & m, server: { key: server, prettyName: "iCloud" }, parent: { isServer: true, name: "" },
      getTotalMessages: () => 1 });
    return li;
  };
  const abschnitt = (mode, titel, ...zeilen) => h("li", { "data-mode": mode },
    h("div", { class: "mode-container" }, h("div", { class: "mode-name" })), h("ul", {}, ...zeilen));
  const doc = { documentElement: h("html"), activeElement: null, createElement: t => h(t), getElementById: id => (id == "folderTree" ? tree : id == "mcWarnPanel" ? panel : null) };
  let panel = null;
  const fokus = [], auswahl = [];
  const tree = h("ul");
  tree.focus = () => fokus.push(1);
  tree.updateSelection = x => auswahl.push(x);
  const proto = Object.create(Object.getPrototypeOf(tree), { rows: { get() { return this.querySelectorAll('li[is="folder-tree-row"]'); }, configurable: true } });
  Object.setPrototypeOf(tree, proto);
  tree.matches = () => false;

  const zeiten = [], bilder = [], beob = [], wartet = [];
  let erzeugen = null;
  const win = h("window");
  Object.assign(win, {
    document: doc, closed: false, browsingContext: { embedderElement: { isConnected: true } },
    MutationObserver: class { constructor(fn) { this.fn = fn; this.n = 0; beob.push(this); } observe() { this.n++; } disconnect() {} },
    setTimeout: (fn, ms) => zeiten.push({ fn, ms }), clearTimeout() {}, requestAnimationFrame: fn => bilder.push(fn),
    customElements: { get: () => true, whenDefined: () => ({ then: fn => wartet.push(fn) }) },
    folderPane: {
      _createFolderRow: (_, folder) => {
        erzeugen?.();
        const li = h("li", { is: "folder-tree-row" }, h("div", { class: "container" }, h("span", { class: "name" })), h("ul"));
        li.uri = folder.URI;
        return li;
      },
    },
  });
  const zaehler = { stern: 0, geplant: 0, outbox: 0, konten: [] };
  const restorer = [];
  const ich = {
    enableUnifiedOnce() {}, localIsEmpty: () => true, scheduledCount: 0, outboxState: { shown: false },
    accountStarredFolders: x => zaehler.konten.push(x),
    scheduledFolder: () => ({ URI: "x://geplant" }), starredFolder: () => ({ URI: "x://stern" }),
    isSearchFolder: () => false, isStarredFolder: () => false, isScheduledFolder: () => false, isAccountStarredFolder: () => false,
    countStarred: fn => { zaehler.stern++; }, countScheduled: () => zaehler.geplant++, outboxCheck: () => zaehler.outbox++,
    addWinRestorer: (_, fn) => restorer.push(fn),
  };
  const bauen = () => vm.runInContext("EnhancerMailliste", context).prototype.decorateFolders.call(ich, win);
  const laufen = ms => zeiten.splice(0).forEach(z => (ms == null || z.ms == ms) && z.fn());
  return { context, tree, win, doc, ich, reihe, abschnitt, bauen, laufen, zeiten, bilder, beob, wartet, zustaende, geoeffnet, gefuellt,
    fokus, auswahl, zaehler, restorer, hoerer, ordner, panel: p => (panel = p), erzeugen: fn => (erzeugen = fn), neuZustand: () => neuZustand };
}

const knopf = li => li.querySelector(":scope > .container > .mc-warn");
const anmeldung = { dreieck: true, art: "anmeldung" };

test("Ordnerliste: Dreieck an der Kontoüberschrift und den Konten unter den Sammelzeilen, sonst nirgends", () => {
  const o = liste();
  const ordner = o.reihe("Projekte");
  const konto = o.reihe("Konto", { konto: "imap", serverKey: "k1" }, ordner);
  const darunter = o.reihe("Inbox", { server: "k1" });
  const tiefer = o.reihe("Tief", { server: "k1" });
  darunter.querySelector("ul").append(tiefer);
  const sammel = o.reihe("Inbox", { typ: "inbox" }, darunter);
  const stern = o.reihe("Stern", { server: "k1" });
  stern.setAttribute("data-mc-starred", "");
  sammel.querySelector("ul").append(stern);
  o.tree.append(o.abschnitt("smart", "", sammel), o.abschnitt("all", "", konto));
  o.zustaende.k1 = anmeldung;
  o.bauen();
  assert.deepEqual([konto, darunter, sammel, ordner, tiefer, stern].map(li => !!knopf(li)), [true, true, false, false, false, false]);
  const b = knopf(konto);
  assert.equal(b.type, "button");
  assert.equal(b.tabIndex, -1);
  assert.equal(b.dataset.serverKey, "k1");
  assert.ok(b.title.includes("Konto k1"), b.title);
  assert.equal(b.getAttribute("aria-label"), b.title);
  assert.equal(konto.getAttribute("aria-description"), b.title);
  assert.equal(konto.hasAttribute("mc-warn"), true);
  // wieder verbunden: alles weg
  o.zustaende.k1 = { dreieck: false };
  o.neuZustand()();
  o.laufen(0);
  assert.deepEqual([!!knopf(konto), konto.hasAttribute("mc-warn"), konto.hasAttribute("aria-description")], [false, false, false]);
});

test("Ordnerliste: 75 bis 95 % voll nur als Tooltip der Überschrift; ein offenes Popover folgt dem Zustand", () => {
  const o = liste();
  const konto = o.reihe("Konto", { konto: "imap", serverKey: "k1" });
  o.tree.append(o.abschnitt("all", "", konto));
  o.context.kontoHinweisTitel = z => z.hinweis ?? null;
  o.zustaende.k1 = { dreieck: false, hinweis: "80 % belegt" };
  let zu = 0;
  const panel = { state: "open", __mcBtn: null, hidePopup: () => zu++, remove() {} };
  o.panel(panel);
  o.bauen();
  const box = konto.querySelector(":scope > .container");
  assert.equal(box.title, "80 % belegt");
  assert.equal(konto.hasAttribute("mc-quota-hint"), true);
  assert.equal(zu, 1);
  panel.__mcBtn = { isConnected: true };
  o.zustaende.k1 = { dreieck: false };
  o.neuZustand()();
  o.laufen(0);
  assert.equal(box.hasAttribute("title"), false);
  assert.equal(konto.hasAttribute("mc-quota-hint"), false);
  assert.deepEqual([o.gefuellt.length, o.gefuellt[0] === panel.__mcBtn, zu], [1, true, 1]);
});

test("Ordnerliste: Klick aufs Dreieck und Alt+Pfeil runter öffnen nur das Popover", () => {
  const o = liste();
  const konto = o.reihe("Konto", { konto: "imap", serverKey: "k1" });
  o.tree.append(o.abschnitt("all", "", konto));
  o.zustaende.k1 = anmeldung;
  o.bauen();
  const b = knopf(konto);
  b.getClientRects = () => [1];
  const ev = o.tree.fire("mousedown", { target: b, button: 0 });
  assert.deepEqual([ev.prevented, ev.stopped, o.geoeffnet.length], [true, true, 0]);
  const klick = o.tree.fire("click", { target: b, button: 0 });
  assert.deepEqual([klick.stopped, klick.prevented], [true, false]);
  assert.deepEqual(o.geoeffnet, [["k1", false]]);
  o.tree.fire("click", { target: b, button: 2 });
  assert.equal(o.geoeffnet.length, 1);
  o.tree.selectedRow = konto;
  const taste = o.win.fire("keydown", { key: "ArrowDown", altKey: true, target: konto });
  assert.deepEqual([taste.prevented, taste.stopped], [true, true]);
  assert.deepEqual(o.geoeffnet[1], ["k1", true]);
  assert.equal(o.fokus.length, 2);
  for (const mit of ["ctrlKey", "metaKey", "shiftKey"]) {
    o.win.fire("keydown", { key: "ArrowDown", altKey: true, target: konto, [mit]: true });
  }
  assert.equal(o.geoeffnet.length, 2);
});

test("Ordnerliste: Pfeil rechts und links gehen auf Thunderbirds Ziel, ausgeblendete Zeilen übersprungen", () => {
  const o = liste();
  const a = o.reihe("A"), b = o.reihe("B");
  o.tree.append(o.abschnitt("all", "", a, b));
  const rufe = [];
  let ziel = b;
  o.context.folderSideTarget = (rows, sel, vor) => (rufe.push(vor), ziel);
  o.bauen();
  o.tree.selectedRow = a;
  const taste = (key, extra) => o.win.fire("keydown", { key, target: a, ...extra });
  assert.equal(taste("ArrowRight").prevented, true);
  assert.equal(taste("ArrowLeft").stopped, true);
  assert.deepEqual(rufe, [true, false]);
  assert.ok(o.auswahl.length === 2 && o.auswahl[0] === b && o.auswahl[1] === b);
  ziel = null;
  assert.equal(taste("ArrowRight").prevented, true);
  ziel = undefined;
  assert.equal(taste("ArrowRight").prevented, false);
  assert.equal(o.auswahl.length, 2);
  assert.equal(taste("ArrowRight", { altKey: true }).prevented, false);
  assert.equal(taste("x").prevented, false);
  b.setAttribute("data-mc-hide", "");
  assert.deepEqual([o.tree.rows.includes(a), o.tree.rows.includes(b)], [true, false]);
});

test("Ordnerliste: Abschnitte klappen per Klick und Taste, Zustand in der Einstellung, Pfeil mit Namen", () => {
  const o = liste();
  const smart = o.abschnitt("smart", ""), alle = o.abschnitt("all", "");
  const tags = o.abschnitt("tags", "");
  tags.querySelector(".mode-name").textContent = " Schlagwörter ";
  o.tree.append(smart, alle, tags);
  o.context.keyStationPress = (_, __, fn) => fn();
  o.bauen();
  const tw = tags.querySelector(".mc-mode-twisty");
  assert.ok(alle.querySelector(".mc-mode-twisty") === null);
  assert.equal(tw.getAttribute("role"), "button");
  assert.match(tw.getAttribute("aria-label"), /^Schlagwörter: /);
  assert.equal(tw.getAttribute("aria-expanded"), "true");
  assert.equal(smart.querySelector(".mode-name").textContent, "Favoriten");
  const pref = () => o.context.Services.prefs.getStringPref("extensions.mailcards.collapsedFolderModes", "");
  const kopf = tags.querySelector(".mode-container");
  o.tree.fire("click", { target: kopf, button: 2 });
  assert.equal(pref(), "");
  o.doc.activeElement = tw;
  o.tree.fire("click", { target: kopf, button: 0 });
  assert.equal(pref(), "tags");
  assert.equal(tags.hasAttribute("mc-collapsed"), true);
  assert.equal(tw.getAttribute("aria-expanded"), "false");
  assert.equal(o.fokus.length, 1);
  assert.equal(tags.querySelectorAll(".mc-mode-twisty").length, 1);
  o.tree.fire("keydown", { target: tw, key: "Enter" });
  assert.equal(pref(), "");
  assert.equal(tags.hasAttribute("mc-collapsed"), false);
});

const zeile = (o, merkmal) => o.tree.querySelector(`li[${merkmal}]`);
const benannt = li => li.querySelector(".name").textContent;

test("Ordnerliste: „All Starred“ zuerst, „Send Later“ nach „Alle gesendeten“, „Outbox“ zuletzt und unsichtbar", () => {
  const o = liste();
  const inbox = o.reihe("Inbox", { typ: "inbox" }), sent = o.reihe("Sent", { typ: "sent" }), trash = o.reihe("Trash", { typ: "trash" });
  const smart = o.abschnitt("smart", "", inbox, sent, trash);
  o.tree.append(smart, o.abschnitt("all", ""));
  o.ich.scheduledCount = 1;
  o.bauen();
  const reihen = smart.querySelector(":scope > ul").children;
  const art = li => ["data-mc-starred", "data-mc-scheduled", "data-mc-outbox"].find(x => li.hasAttribute(x)) ?? li.getAttribute("data-folder-type");
  assert.deepEqual(reihen.map(art), ["data-mc-starred", "inbox", "sent", "data-mc-scheduled", "trash", "data-mc-outbox"]);
  const out = zeile(o, "data-mc-outbox");
  assert.equal(out.hasAttribute("data-mc-idle"), true);
  assert.equal(out.hasAttribute("data-mc-hide"), false);
  assert.ok(benannt(out) && benannt(zeile(o, "data-mc-starred")));
  assert.deepEqual(o.zaehler.konten, [true]);
  // später geplant nichts mehr, Outbox sichtbar, Thunderbird hat davor eingefügt
  o.ich.scheduledCount = 0;
  o.ich.outboxState.shown = true;
  const list = smart.querySelector(":scope > ul");
  list.prepend(list.children[1]);
  list.append(list.children.find(li => li === zeile(o, "data-mc-scheduled")));
  o.beob[0].fn([{ target: smart, type: "childList", addedNodes: [], removedNodes: [] }]);
  o.bilder.shift()();
  assert.equal(art(list.children[0]), "data-mc-starred");
  assert.equal(art(list.children.at(-1)), "data-mc-outbox");
  assert.equal(zeile(o, "data-mc-outbox").hasAttribute("data-mc-idle"), false);
  assert.equal(zeile(o, "data-mc-scheduled").hasAttribute("data-mc-hide"), true);
  assert.equal(o.tree.querySelectorAll("li[data-mc-starred]").length, 1);
});

test("Ordnerliste: ohne gruppierte Ordner eigener Abschnitt „Favoriten“ oben; ohne „Lokale Ordner“ keiner", () => {
  const o = liste();
  const alle = o.abschnitt("all", "");
  o.tree.append(alle);
  o.bauen();
  const fav = o.tree.children[0];
  assert.equal(fav.dataset.mode, "mc-fav");
  assert.equal(fav.querySelector(".mode-name").textContent, "Favoriten");
  assert.ok(zeile(o, "data-mc-starred"));
  // „Gruppierte Ordner“ ein: Zeilen wandern, der eigene Abschnitt geht
  const smart = o.abschnitt("smart", "");
  o.tree.prepend(smart);
  o.beob[0].fn([{ target: o.tree, type: "childList", addedNodes: [], removedNodes: [] }]);
  o.bilder.shift()();
  assert.ok(o.tree.querySelector('li[data-mode="mc-fav"]') === null);
  assert.equal(o.tree.querySelectorAll("li[data-mc-starred]").length, 1);
  assert.ok(smart.contains(zeile(o, "data-mc-starred")));
  const ohne = liste({ lokal: false });
  ohne.tree.append(ohne.abschnitt("all", ""));
  ohne.bauen();
  assert.ok(ohne.tree.querySelector('li[data-mode="mc-fav"]') === null);
});

test("Ordnerliste: gewählte Zeile hält den eigenen Abschnitt, bis eine andere gewählt ist", () => {
  const o = liste();
  o.tree.append(o.abschnitt("all", ""));
  o.bauen();
  zeile(o, "data-mc-starred").className = "selected";
  o.context.MailServices.accounts.localFoldersServer = null;
  o.tree.fire("select");
  o.laufen(0);
  assert.ok(o.tree.querySelector('li[data-mode="mc-fav"]'));
  zeile(o, "data-mc-starred").className = "";
  o.tree.fire("select");
  o.laufen(0);
  assert.ok(o.tree.querySelector('li[data-mode="mc-fav"]') === null);
});

test("Ordnerliste: Zeilenklasse noch nicht geladen – warten; wirft das Anlegen, einmal nach 0,5 s erneut", () => {
  const o = liste();
  o.tree.append(o.abschnitt("smart", ""));
  let da = false;
  o.win.customElements.get = () => da;
  o.bauen();
  assert.ok(zeile(o, "data-mc-starred") === null);
  assert.ok(o.wartet.length >= 1);
  da = true;
  o.wartet.forEach(fn => fn());
  assert.ok(zeile(o, "data-mc-starred"));
  const p = liste();
  p.tree.append(p.abschnitt("smart", ""));
  let kaputt = true;
  p.erzeugen(() => { if (kaputt) { throw new Error("noch nicht fertig"); } });
  p.bauen();
  assert.ok(zeile(p, "data-mc-starred") === null);
  kaputt = false;
  p.laufen(500);
  assert.ok(zeile(p, "data-mc-starred"));
});

test("Ordnerliste: nur geänderte Zahlen werden gesammelt, anderes baut im nächsten Bild einmal neu", () => {
  const o = liste();
  const a = o.reihe("A");
  o.tree.append(o.abschnitt("all", "", a));
  const zahl = h("span", { class: "unread-count" });
  a.append(zahl);
  o.bauen();
  const vorher = o.tree.__mcApplyCount;
  o.zeiten.length = 0;
  o.beob[0].fn([{ target: zahl, type: "childList" }]);
  o.beob[0].fn([{ target: { nodeType: 3, parentElement: zahl }, type: "characterData" }]);
  assert.deepEqual([o.zeiten.map(z => z.ms), o.bilder.length], [[1000], 0]);
  o.laufen(1000);
  assert.ok(o.tree.__mcApplyCount > (vorher ?? 0));
  const rec = [{ target: a, type: "childList", addedNodes: [{ nodeName: "LI" }], removedNodes: [{ id: "weg" }] }];
  o.beob[0].fn(rec);
  o.beob[0].fn(rec);
  assert.equal(o.bilder.length, 1);
  o.bilder.shift()();
  assert.match(o.tree.__mcApplyLog.at(-1), /^1 bild li childList \+LI -weg$/);
  o.beob[0].fn(rec);
  assert.equal(o.bilder.length, 1);
});

test("Ordnerliste: Stern, Postausgang und Entwürfe stoßen Zählen an; nach dem Abschalten hört niemand mehr", () => {
  const o = liste();
  o.tree.append(o.abschnitt("all", ""));
  o.bauen();
  const [stern, entwurf] = o.hoerer.map(x => x.l);
  assert.deepEqual(o.hoerer.map(x => x.f), [4, 7]);
  o.zeiten.length = 0;
  stern.onFolderPropertyFlagChanged(null, "Keywords", 0, 4);
  assert.equal(o.zeiten.length, 0);
  const vor = o.zaehler.stern;
  stern.onFolderPropertyFlagChanged(null, "Flagged", 0, 4);
  o.laufen(0);
  assert.equal(o.ich.starredAny, true);
  assert.equal(o.zaehler.stern, vor);
  stern.onFolderPropertyFlagChanged(null, "Flagged", 4, 0);
  o.laufen(0);
  assert.equal(o.zaehler.stern, vor + 1);
  const [outbox, geplant] = [o.zaehler.outbox, o.zaehler.geplant];
  entwurf.onMessageAdded({ getFlag: () => true });
  o.laufen(0);
  assert.equal(o.zaehler.outbox, outbox + 1);
  const drafts = { getFlag: () => false, isSpecialFolder: () => true };
  entwurf.onMessageRemoved(drafts);
  entwurf.onMessageAdded(drafts);
  assert.deepEqual(o.zeiten.map(z => z.ms), [100]);
  o.laufen(100);
  assert.equal(o.zaehler.geplant, geplant + 1);
  entwurf.onFolderPropertyFlagChanged({ folder: drafts }, "x", 0, 0);
  assert.equal(o.zeiten.length, 0);
  entwurf.onFolderPropertyFlagChanged({ folder: drafts }, "x", 0, 8);
  assert.deepEqual(o.zeiten.map(z => z.ms), [100]);
  o.restorer[0]();
  assert.equal(o.hoerer.length, 0);
  assert.equal(o.tree.listeners.length, 0);
  assert.equal(o.win.listeners.filter(l => l.type != "unload").length, 0);
});

test("Ordnerliste: Abschalten nimmt Zeilen, Dreiecke, Pfeile und verwaiste Suchordner weg", () => {
  const o = liste();
  const konto = o.reihe("Konto", { konto: "imap", serverKey: "k1" });
  const smartName = vm.runInContext("STARRED_FOLDER_NAME", o.context);
  const verwaist = o.reihe("s", { uri: `imap://x/${encodeURIComponent(smartName)}` });
  o.ordner.delete(verwaist.uri);
  const leer = o.reihe("Leer", { konto: "imap", serverKey: "k2" }, verwaist);
  const smart = o.abschnitt("smart", "", leer), alle = o.abschnitt("all", "", konto);
  o.tree.append(smart, alle);
  o.zustaende.k1 = anmeldung;
  o.ich.scheduledCount = 1;
  o.bauen();
  alle.setAttribute("mc-collapsed", "");
  o.restorer[0]();
  assert.ok(o.tree.querySelector("li[data-mc-starred], li[data-mc-scheduled], li[data-mc-outbox]") === null);
  assert.ok(o.tree.querySelector(".mc-warn") === null);
  assert.ok(o.tree.querySelector(".mc-mode-twisty") === null);
  assert.equal(konto.hasAttribute("mc-warn"), false);
  assert.equal(konto.hasAttribute("aria-description"), false);
  assert.equal(alle.hasAttribute("mc-collapsed"), false);
  assert.equal(o.tree.contains(verwaist), false);
  assert.equal(o.tree.contains(leer), false);
  assert.equal(o.tree.contains(konto), true);
});

function mitZiehen() {
  const o = liste();
  const zug = {};
  o.context.accountReorder = (tree, rowOf, keyOf) => (Object.assign(zug, { tree, rowOf, keyOf }), () => (zug.ab = true));
  o.context.folderReorder = (win, tree, fn) => ((zug.neu = fn), () => (zug.ordnerAb = true));
  o.context.MailServices.accounts.getIncomingServer = k => ({ k });
  o.context.MailServices.accounts.findAccountForServer = s => (s.k == "weg" ? null : { key: `account-${s.k}` });
  return { o, zug };
}

test("Ordnerliste ziehen: nur Konten unter „Alle Ordner“, am Kopf beginnt, das Ziel ist der ganze Abschnitt; „Auf meinem Mac“ nie", () => {
  const { o, zug } = mitZiehen();
  const unter = o.reihe("Unter");
  const konto = o.reihe("Konto", { konto: "imap", serverKey: "k1" }, unter);
  const lokal = o.reihe("Lokal", { konto: "none", serverKey: "l" });
  lokal.setAttribute("data-server-type", "none");
  const smart = o.reihe("Smart", { konto: "imap", serverKey: "k2" });
  o.tree.append(o.abschnitt("smart", "", smart), o.abschnitt("all", "", konto, lokal));
  o.bauen();
  assert.ok(zug.tree === o.tree);
  assert.ok(zug.rowOf(konto, true) === konto);
  assert.equal(zug.rowOf(unter, true), null);
  assert.ok(zug.rowOf(unter.querySelector(".name"), false) === konto);
  assert.equal(zug.rowOf(smart, true), null);
  assert.equal(zug.keyOf(konto), "account-k1");
  assert.equal(zug.keyOf(lokal), null);
  konto.setAttribute("data-server-key", "weg");
  assert.equal(zug.keyOf(konto), null);
  let neu = 0;
  o.ich.scheduledWatchers.add(() => neu++);
  zug.neu();
  assert.equal(neu, 1);
  o.restorer[0]();
  assert.deepEqual([zug.ab, zug.ordnerAb], [true, true]);
});

test("Ordnerliste: Fenster im Hintergrund wird gemerkt; Entladen und Abschalten melden alles ab", () => {
  const o = liste();
  const oben = o.win.browsingContext.topChromeWindow = h("window");
  o.context.Services.focus.activeWindow = null;
  const beobachtet = [];
  o.context.Services.prefs.addObserver = (p, x) => beobachtet.push(x);
  o.context.Services.prefs.removeObserver = (p, x) => beobachtet.includes(x) && beobachtet.splice(beobachtet.indexOf(x), 1);
  o.tree.append(o.abschnitt("all", ""));
  o.bauen();
  const inaktiv = () => o.doc.documentElement.hasAttribute("mc-inactive");
  assert.equal(inaktiv(), true);
  o.context.Services.focus.activeWindow = oben;
  oben.fire("activate");
  assert.equal(inaktiv(), false);
  o.context.Services.focus.activeWindow = {};
  oben.fire("deactivate");
  assert.equal(inaktiv(), true);
  const [pref] = beobachtet;
  o.context.Services.prefs.setBoolPref(vm.runInContext("ACCOUNTS_ORDERED_PREF", o.context), true);
  pref.observe();
  assert.equal(o.tree.hasAttribute("mc-accounts-ordered"), true);
  o.restorer[0]();
  assert.equal(inaktiv(), false);
  assert.equal(oben.listeners.length, 0);
  assert.equal(beobachtet.length, 0);
  assert.equal(o.tree.hasAttribute("mc-accounts-ordered"), false);
  assert.equal(o.ich.scheduledWatchers.size, 0);
  assert.equal(o.tree.__mcApplyCount, undefined);
  assert.equal(o.tree.__mcApplyLog, undefined);
  // beim Entladen des Fensters (ohne Abschalten) ebenso
  const p = liste();
  const top = p.win.browsingContext.topChromeWindow = h("window");
  const weg = [];
  p.context.Services.prefs.removeObserver = () => weg.push(1);
  p.tree.append(p.abschnitt("all", ""));
  p.bauen();
  p.win.fire("unload");
  assert.deepEqual([top.listeners.length, p.hoerer.length, weg.length, p.neuZustand()], [0, 0, 1, null]);
});

test("Ordnerliste: die Auswahl findet die Zeilen der Favoriten; Thunderbirds Methoden kommen beim Abschalten zurück", () => {
  const o = liste();
  const pane = o.win.folderPane;
  const orig = () => "thunderbird";
  pane.getRowForFolder = orig;
  pane._modes = { all: 1 };
  Object.defineProperty(pane, "activeModes", { configurable: true, enumerable: true, get: () => ["all", "mc-search"], set() {} });
  const vorher = Object.getOwnPropertyDescriptor(pane, "activeModes");
  o.tree.append(o.abschnitt("all", ""));
  o.bauen();
  assert.deepEqual([...pane.activeModes], ["all"]);
  const stern = zeile(o, "data-mc-starred");
  assert.ok(pane.getRowForFolder("x://stern") === stern);
  assert.ok(pane.getRowForFolder({ URI: "x://stern" }) === stern);
  assert.equal(pane.getRowForFolder("x://stern", "all"), "thunderbird");
  assert.equal(pane.getRowForFolder("x://anders"), "thunderbird");
  stern.setAttribute("data-mc-hide", "");
  assert.equal(pane.getRowForFolder("x://stern"), "thunderbird");
  o.restorer[0]();
  assert.equal(pane.getRowForFolder, orig);
  assert.equal(pane.__mcRowFor, undefined);
  assert.equal(Object.getOwnPropertyDescriptor(pane, "activeModes").get, vorher.get);
});

test("Ordnerliste: Abschalten setzt Reihenfolge, Einrückung, Namen, Ausblendungen und Überschriften zurück", () => {
  const o = liste();
  const gesetzt = [];
  o.doc.l10n = { setAttributes: (el, id) => gesetzt.push(id) };
  const reihe = o.reihe("INBOX", { flag: FLAGS.Inbox });
  let benannt = 0;
  reihe._setName = () => benannt++;
  reihe.childList = reihe.querySelector("ul");
  reihe.depth = 2;
  const suche = h("li", { "data-mode": "mc-search" });
  const alle = o.abschnitt("all", "", reihe);
  o.tree.append(suche, alle);
  o.bauen();
  assert.ok(reihe.style.order);
  for (const n of ["data-mc-hide", "data-mc-flatten", "data-mc-starred-account"]) {
    reihe.setAttribute(n, "");
  }
  gesetzt.length = 0;
  o.restorer[0]();
  assert.equal(reihe.style.order, undefined);
  assert.equal(reihe.childList.style.props["--depth"], 2);
  assert.equal(benannt, 1);
  assert.deepEqual(["data-mc-hide", "data-mc-flatten", "data-mc-starred-account"].map(n => reihe.hasAttribute(n)), [false, false, false]);
  assert.equal(o.tree.contains(suche), false);
  assert.ok(gesetzt.includes("folder-pane-mode-header-all"), gesetzt.join());
  assert.equal(Object.getOwnPropertyDescriptor(o.tree, "rows"), undefined);
});

test("Ordnerliste: Abschalten nimmt den Tooltip „fast voll“ und den eigenen Abschnitt weg; ein fälliges Bild baut nichts mehr", () => {
  const o = liste();
  const konto = o.reihe("Konto", { konto: "imap", serverKey: "k1" });
  konto.depth = 3;
  o.context.kontoHinweisTitel = z => z.hinweis ?? null;
  o.zustaende.k1 = { dreieck: false, hinweis: "80 % belegt" };
  o.tree.append(o.abschnitt("all", "", konto));
  o.bauen();
  assert.ok(o.tree.querySelector('li[data-mode="mc-fav"]'));
  o.beob[0].fn([{ target: o.tree, type: "childList", addedNodes: [], removedNodes: [] }]);
  o.restorer[0]();
  assert.equal(konto.querySelector(":scope > .container").hasAttribute("title"), false);
  assert.equal(konto.hasAttribute("mc-quota-hint"), false);
  assert.ok(o.tree.querySelector('li[data-mode="mc-fav"]') === null);
  o.bilder.shift()();
  assert.ok(o.tree.querySelector('li[data-mode="mc-fav"]') === null);
  assert.equal(o.tree.__mcApplyCount, undefined);
});
