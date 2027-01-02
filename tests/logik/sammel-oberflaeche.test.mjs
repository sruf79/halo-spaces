// Oberflächen-Funktionen der Sammel-Änderungen mit DOM-Attrappen: Baustein im Verfassen-Fenster, Listenkopf,
// Rand neben der Mail, Ordnerliste
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el } from "./dom-attrappe.mjs";

// Element, das „:scope > .klasse“ unter seinen Kindern selbst findet und dataset und prepend kennt
function knoten(tag = "div", props = {}) {
  const e = el(tag, { dataset: {}, className: "", isConnected: true, ...props });
  const sel = e.querySelector;
  e.querySelector = s => {
    const m = s.match(/^:scope > \.([\w-]+)$/);
    return m ? e.children.find(k => k.className.split(" ").includes(m[1])) ?? null : sel(s);
  };
  e.prepend = k => {
    k.remove?.();
    k.parentNode = e;
    e.children.unshift(k);
  };
  return e;
}

function beobachter() {
  const alle = [];
  return {
    alle,
    Klasse: class {
      constructor(fn) { this.fn = fn; alle.push(this); }
      observe(ziel, o) { this.ziel = ziel; this.o = o; (this.ziele ||= []).push(o); }
      disconnect() { this.aus = true; }
    },
  };
}

function verfassen() {
  const { context } = lade();
  context.Ci = { nsIMsgCompDeliverMode: { Now: 0, Later: 1 } };
  vm.runInContext("Date.now = () => globalThis.__t", context);
  context.__t = 0;
  const meter = knoten("progress", { hidden: true, value: 40 });
  const textEl = knoten("label", { textContent: " Sende … " });
  const area = knoten("vbox");
  const suche = knoten("findbar", { hidden: true, getBoundingClientRect: () => ({ height: 31.6 }) });
  const leiste = knoten("menuitem");
  const ids = { "compose-progressmeter": meter, statusText: textEl, messageArea: area, FindToolbar: suche, menu_showTaskbar: leiste };
  const mo = beobachter(), ro = beobachter(), takt = [], aus = [];
  const win = knoten("window", {
    document: { getElementById: id => ids[id] ?? null, createElement: t => knoten(t) },
    setTimeout: () => 1, clearTimeout() {},
    setInterval: fn => (takt.push(fn), 7), clearInterval: id => aus.push(id),
    MutationObserver: mo.Klasse, ResizeObserver: ro.Klasse,
    gFocusAreas: [{ root: { id: "a" } }, { root: { id: "status-bar" } }, { root: { id: "b" } }],
  });
  const statusCompose = vm.runInContext("statusCompose", context);
  const ab = statusCompose(win);
  const baustein = area.children[0];
  const [spur, text] = baustein.children;
  const aendern = () => mo.alle[0].fn();
  return { context, win, meter, textEl, area, suche, leiste, mo, ro, takt, aus, statusCompose, ab, baustein, fuellung: spur.children[0], text, aendern };
}

test("Verfassen-Baustein: Senden erscheint sofort mit Anteil und Text und ist beim Ende sofort weg", () => {
  const v = verfassen();
  assert.equal(v.baustein.dataset.phase, "weg");
  assert.equal(v.baustein.getAttribute("role"), "status");
  assert.equal(v.text.getAttribute("aria-hidden"), "true");
  v.win.gSendOperationInProgress = true;
  v.meter.hidden = false;
  v.meter.setAttribute("value", "40");
  v.aendern();
  assert.equal(v.baustein.dataset.phase, "laeuft");
  assert.equal(v.text.textContent, "Sende …");
  assert.equal(v.text.title, "Sende …");
  assert.equal(v.baustein.getAttribute("aria-label"), "Sende …");
  assert.equal(v.fuellung.style.width, "40%");
  assert.equal(v.baustein.hasAttribute("mc-unbestimmt"), false);
  v.meter.removeAttribute("value");
  v.aendern();
  assert.equal(v.fuellung.style.width, "");
  assert.equal(v.baustein.hasAttribute("mc-unbestimmt"), true);
  v.meter.hidden = true;
  v.aendern();
  assert.equal(v.baustein.dataset.phase, "weg");
});

test("Verfassen-Baustein: Speichern wartet 0,5 s, Auto-Speichern zeigt nichts, „Später senden“ wartet auch", () => {
  for (const [name, lage, sofort, spaeter] of [
    ["senden", { gSendOperationInProgress: true }, "laeuft"],
    ["speichern", { gSaveOperationInProgress: true }, "weg", "laeuft"],
    ["auto", { gSaveOperationInProgress: true, gAutoSaving: true }, "weg", "weg"],
    ["später", { gSendOperationInProgress: true }, "weg", "laeuft"],
  ]) {
    const v = verfassen();
    if (name == "später") {
      v.win.fire("compose-send-message", { detail: { msgType: 1 } });
    }
    Object.assign(v.win, lage);
    v.meter.hidden = false;
    v.aendern();
    assert.equal(v.baustein.dataset.phase, sofort, name);
    if (spaeter) {
      v.context.__t = 600;
      v.aendern();
      assert.equal(v.baustein.dataset.phase, spaeter, name);
    }
  }
});

test("Verfassen-Baustein: Suchleiste hebt ihn um ihre Höhe; Menüeintrag und Fokusbereich beim Abschalten zurück", () => {
  const v = verfassen();
  assert.equal(v.leiste.hidden, true);
  assert.deepEqual(v.win.gFocusAreas.map(a => a.root.id), ["a", "b"]);
  assert.deepEqual(v.aus, [7]); // sofort gefunden: der Takt wird gleich wieder beendet
  assert.equal(v.baustein.style.getPropertyValue("--mc-find-h"), "0px");
  v.suche.hidden = false;
  v.ro.alle[0].fn();
  assert.equal(v.baustein.style.getPropertyValue("--mc-find-h"), "32px");
  assert.equal(typeof v.statusCompose(v.win), "function");
  assert.equal(v.area.children.length, 1);
  v.ab();
  assert.equal(v.leiste.hidden, false);
  assert.deepEqual(v.win.gFocusAreas.map(a => a.root.id), ["a", "status-bar", "b"]);
  assert.equal(v.area.children.length, 0);
  assert.equal(v.win.listeners.length, 0);
  assert.ok([...v.mo.alle, ...v.ro.alle].every(o => o.aus));
});

function listenkopf() {
  const { context } = lade();
  const box = knoten("div");
  const kopf = knoten("div");
  box.className = "mc-lh-text";
  kopf.append(box);
  let panel = null;
  const geoeffnet = [];
  let lage = { gFolder: { flags: 0, server: { key: "s1" } } };
  let zustand = null, zeigen;
  context.statusMailVersteckt = () => lage;
  context.kontoWarnOeffnen = (btn, byKey) => geoeffnet.push([btn.dataset.serverKey, byKey]);
  context.kontoWarnName = () => "Konto";
  const KontoStatus = vm.runInContext("KontoStatus", context);
  KontoStatus.zustand = () => zustand;
  const w = knoten("window", {
    document: { getElementById: id => (id == "mcListHeader" ? kopf : id == "mcWarnPanel" ? panel : null), createElementNS: (_, t) => knoten(t) },
  });
  let anzeige = { phase: "weg" }, getrennt = false;
  const s = { beobachten: fn => ((zeigen = fn), () => (getrennt = true)), anzeige: () => anzeige, anzeigen() {} };
  const ab = vm.runInContext("statusKopf", context)(w, s);
  return { box, w, ab, geoeffnet, getrennt: () => getrennt,
    zeichne: (a = { phase: "weg" }) => zeigen(a),
    setze: (z, l) => { zustand = z; if (l !== undefined) lage = l; },
    panel: p => (panel = p) };
}

test("Listenkopf: laufender Text statt der Zahl, danach wieder die Zahl; bei sichtbarer Seitenleiste nichts", () => {
  const k = listenkopf();
  k.zeichne({ phase: "laeuft", text: "Lädt" });
  const zeile = k.box.children[0];
  assert.equal(zeile.className, "mc-lh-status");
  assert.equal(zeile.children[0].textContent, "Lädt");
  assert.equal(zeile.title, "Lädt");
  assert.equal(k.box.hasAttribute("mc-status"), true);
  k.zeichne();
  assert.equal(k.box.children.length, 0);
  assert.equal(k.box.hasAttribute("mc-status"), false);
  k.setze(null, null);
  k.zeichne({ phase: "laeuft", text: "Lädt" });
  assert.equal(k.box.children.length, 0);
});

test("Listenkopf: Dauerzustand mit Dreieck-Knopf, ein Vorgang geht vor, Klick öffnet das Popover", () => {
  const k = listenkopf();
  k.setze({ art: "anmeldung", dreieck: true });
  k.zeichne();
  const zeile = k.box.children[0];
  const [btn, text] = zeile.children;
  assert.equal(btn.className, "mc-lh-warn");
  assert.equal(btn.type, "button");
  assert.equal(btn.dataset.serverKey, "s1");
  assert.ok(text.textContent);
  assert.equal(btn.getAttribute("aria-label"), text.textContent);
  btn.fire("click");
  assert.deepEqual(k.geoeffnet, [["s1", false]]);
  k.zeichne({ phase: "laeuft", text: "Lädt" });
  assert.deepEqual(zeile.children.map(c => c.className), ["mc-lh-status-text"]);
  assert.equal(text.textContent, "Lädt");
});

test("Listenkopf: ein offenes Popover ohne Knopf schließt; Abschalten räumt auf und meldet ab", () => {
  const k = listenkopf();
  let zu = 0, weg = 0;
  k.panel({ state: "open", __mcBtn: { isConnected: false }, hidePopup: () => zu++, remove: () => weg++ });
  k.zeichne();
  assert.equal(zu, 1);
  k.setze({ art: "offline", dreieck: true });
  k.zeichne();
  k.ab();
  assert.equal(weg, 1);
  assert.equal(k.box.children.length, 0);
  assert.equal(k.box.hasAttribute("mc-status"), false);
  assert.equal(k.getrennt(), true);
  assert.equal(k.w.listeners.length, 0);
});

function mailrand({ uri = "imap://x/INBOX", karte = false } = {}) {
  const { context } = lade();
  const stopps = [], mo = beobachter(), ro = beobachter(), bild = [], rollen = [];
  context.onStop = (_, fn) => stopps.push(fn);
  const root = knoten("html", { scrollWidth: 0, clientWidth: 100, getBoundingClientRect: () => ({ right: 80 }) });
  const body = knoten("body", { scrollWidth: 100, getBoundingClientRect: () => ({ left: 5 }) });
  const mwin = { scrollX: 3, scrollY: 9, getComputedStyle: () => ({ paddingRight: "10px" }), requestAnimationFrame: fn => bild.push(fn),
    ResizeObserver: ro.Klasse, scrollTo: (x, y) => rollen.push([x, y]) };
  const mdoc = knoten("#document", { documentElement: root, body, defaultView: mwin, documentURI: uri });
  const mp = knoten("browser", { contentDocument: mdoc });
  const box = knoten("vbox");
  const wurzel = knoten("html");
  karte && wurzel.setAttribute("mc-conv-card", "");
  const dunkel = knoten("mql");
  const win = { getComputedStyle: () => ({ getPropertyValue: () => " #222 " }), MutationObserver: mo.Klasse, matchMedia: () => dunkel };
  const doc = { documentElement: wurzel, defaultView: win, getElementById: id => ({ messagepane: mp, messagepanebox: box })[id] ?? null };
  const rand = vm.runInContext("applyMailStrip", context);
  rand({ document: doc });
  return { rand: () => rand({ document: doc }), root, body, mdoc, mwin, mp, box, dunkel, mo, ro, bild, rollen, stopps };
}

test("Rand neben der Mail: nur bei echter Mail außerhalb der Gesprächskarten", () => {
  for (const lage of [{ uri: "about:blank" }, { karte: true }]) {
    const m = mailrand(lage);
    assert.equal(m.mp.hasAttribute("mc-strip"), false, JSON.stringify(lage));
    assert.equal(m.root.hasAttribute("data-mc-strip"), false, JSON.stringify(lage));
  }
});

test("Rand neben der Mail: Farbe folgt Fenster bzw. heller Mail, einmal angemeldet, beim Abschalten alles zurück", () => {
  const m = mailrand();
  assert.equal(m.mp.hasAttribute("mc-strip"), true);
  assert.equal(m.root.hasAttribute("data-mc-strip"), true);
  assert.equal(m.root.style.getPropertyValue("--mc-strip-color"), "#222");
  m.box.setAttribute("data-mc-light", "");
  m.mo.alle[0].fn();
  assert.equal(m.root.style.getPropertyValue("--mc-strip-color"), "#FFFFFF");
  assert.deepEqual([...m.mo.alle[0].o.attributeFilter], ["data-mc-light"]);
  m.box.removeAttribute("data-mc-light");
  m.dunkel.fire("change");
  assert.equal(m.root.style.getPropertyValue("--mc-strip-color"), "#222");
  m.rand();
  assert.equal(m.mo.alle.length, 1);
  assert.equal(m.stopps.length, 1);
  m.stopps[0]();
  assert.equal(m.mp.hasAttribute("mc-strip"), false);
  assert.equal(m.root.hasAttribute("data-mc-strip"), false);
  assert.equal(m.root.style.getPropertyValue("--mc-strip-color"), "");
  assert.equal(m.root.style.getPropertyValue("--mc-strip-reach"), "");
  assert.equal(m.dunkel.listeners.length, 0);
  assert.equal(m.mo.alle[0].aus, true);
});

test("Rand neben der Mail: Überbreite wird gemessen und bei Größenänderung neu gerechnet, die Rollstelle bleibt", () => {
  const m = mailrand();
  assert.equal(m.root.style.getPropertyValue("--mc-strip-reach"), "108px");
  m.body.scrollWidth = 200;
  m.mwin.scrollTo = (x, y) => m.rollen.push([x, y]);
  Object.defineProperty(m.body, "scrollWidth", { get: () => ((m.mwin.scrollX = 0), 200) });
  m.ro.alle[0].fn();
  m.bild.shift()();
  assert.equal(m.root.style.getPropertyValue("--mc-strip-reach"), "208px");
  assert.deepEqual(m.rollen, [[3, 9]]);
  // wo fitWideMessage misst, rechnet der Rand nicht selbst
  m.mdoc.__mcFitHooked = true;
  m.root.style.setProperty("--mc-strip-reach", "1px");
  m.mdoc.fire("load");
  m.bild.shift()();
  assert.equal(m.root.style.getPropertyValue("--mc-strip-reach"), "1px");
});

function ordnerliste({ gestirnt = false } = {}) {
  const { context } = lade({ locale: "de" });
  const flags = { Inbox: 1, Drafts: 2, SentMail: 4, Junk: 8, Trash: 16, Archive: 32, Templates: 64, Queue: 128 };
  context.Ci = { nsMsgFolderFlags: flags, nsIMsgFolder: { NO_SORT_VALUE: 0 }, nsIFolderListener: {}, nsMsgMessageFlags: { Marked: 4 } };
  const ordner = new Map();
  context.MailServices = {
    folderLookup: { getFolderForURL: u => ordner.get(u) ?? null },
    accounts: { localFoldersServer: null, accounts: [{ incomingServer: { type: "imap" } }] },
    mailSession: { AddFolderListener() {}, RemoveFolderListener() {} },
  };
  context.orderedServers = () => [];
  context.accountReorder = () => () => {};
  context.folderReorder = () => () => {};
  const reihen = [];
  const abschnitte = {};
  const abschnitt = mode => (abschnitte[mode] ||= knoten("li", { dataset: { mode } }));
  const reihe = (mode, { name, flag = 0, typ, server, serverType, eltern, gmail, anzahl = 0, ordnerName = name, ohneOrdner } = {}) => {
    const label = { textContent: name };
    const oben = eltern ?? knoten("ul");
    const li = knoten("li", { dataset: {}, sel: { ":scope > .container .name": label } });
    // wie Thunderbird: die Zeile bringt ihre eigene Zählung am Prototyp mit
    Object.setPrototypeOf(li, Object.create(Object.getPrototypeOf(li), { updateUnreadMessageCount: { value() {}, writable: true, configurable: true } }));
    li.classList = { contains: c => li.className.split(" ").includes(c) };
    typ && (li.dataset.folderType = typ);
    server && li.setAttribute("data-server-type", server);
    serverType && (li.dataset.serverType = serverType);
    li.uri = `${gmail ? "imap://a@imap.gmail.com" : "imap://x"}/${reihen.length}/${name}`;
    li.parentElement = eltern ? knoten("ul", { parentElement: eltern }) : knoten("ul", { parentElement: abschnitt(mode) });
    li.closest = s => (s == "li[data-mode]" ? abschnitt(mode) : s == "li" ? li : null);
    li.parentElement.closest = s => (s == "li" ? eltern ?? null : null);
    if (!ohneOrdner) {
      ordner.set(li.uri, { name: ordnerName, getFlag: m => flag & m, hasSubFolders: false, getTotalMessages: () => anzahl,
        server: { key: "k", prettyName: "iCloud" }, parent: { isServer: !eltern, name: eltern?.ordnerName ?? "" } });
    }
    li.label = label;
    reihen.push(li);
    return li;
  };
  const tree = knoten("ul", { sel: {}, focus() {} });
  tree.querySelectorAll = s => (s == 'li[is="folder-tree-row"]' ? reihen : s == 'li[data-mode="all"]' ? [] : []);
  tree.querySelector = s => (s == ':scope > li[data-mode="all"]' ? abschnitte.all ?? null : null);
  const doc = { getElementById: id => (id == "folderTree" ? tree : null), documentElement: knoten("html"), createElement: t => knoten(t) };
  const beob = beobachter();
  const win = knoten("window", { document: doc, MutationObserver: beob.Klasse, setTimeout: () => 1, clearTimeout() {}, requestAnimationFrame() {},
    closed: false, browsingContext: { embedderElement: { isConnected: true } } });
  const restorer = [];
  const ich = {
    enableUnifiedOnce() {}, localIsEmpty: () => true, accountStarredFolders() {}, scheduledCount: 0,
    isSearchFolder: f => f?.name == "suche", isStarredFolder: () => false, isScheduledFolder: () => false,
    isAccountStarredFolder: f => gestirnt && f?.name == "stern",
    countStarred() {}, countScheduled() {}, outboxCheck() {}, addWinRestorer: (_, fn) => restorer.push(fn),
  };
  const bauen = () => vm.runInContext("EnhancerMailliste", context).prototype.decorateFolders.call(ich, win);
  return { flags, reihe, abschnitt, bauen, restorer, tree, win, beob };
}
const zustand = li => ({ text: li.label.textContent, order: li.style.order, weg: li.hasAttribute("data-mc-hide") });

test("Ordnerliste: Standardordner heißen und stehen wie in Apple Mail, eigene danach, Suchordner nie", () => {
  const o = ordnerliste();
  const f = o.flags;
  const inbox = o.reihe("all", { name: "INBOX", flag: f.Inbox });
  const trash = o.reihe("all", { name: "Bin", flag: f.Trash });
  const suche = o.reihe("all", { name: "suche" });
  const konto = o.reihe("all", { name: "Konto", server: "imap" });
  const unter = o.reihe("all", { name: "Projekte", eltern: inbox });
  o.bauen();
  assert.equal(zustand(inbox).text, "Posteingang");
  assert.equal(zustand(trash).text, "Papierkorb");
  assert.ok(Number(inbox.style.order) < Number(trash.style.order), `${inbox.style.order} ${trash.style.order}`);
  assert.equal(zustand(suche).weg, true);
  assert.equal(konto.getAttribute("draggable"), "true");
  assert.equal(zustand(unter).text, "Projekte");
});

test("Ordnerliste: gruppierte Ordner – Sammelzeilen benannt, Konten darunter wie das Konto, Kontoabschnitte ausgeblendet", () => {
  const o = ordnerliste();
  o.abschnitt("all");
  const alle = o.reihe("smart", { name: "Inbox", typ: "inbox" });
  const gesendet = o.reihe("smart", { name: "Sent", typ: "sent" });
  const papier = o.reihe("smart", { name: "Trash", typ: "trash" });
  const konto = o.reihe("smart", { name: "me@x", server: "imap" });
  const darunter = o.reihe("smart", { name: "Inbox", eltern: alle });
  o.bauen();
  assert.equal(zustand(alle).text, "Alle Eingänge");
  assert.equal(zustand(gesendet).text, "Alle gesendeten");
  assert.deepEqual([alle, gesendet, papier, konto].map(r => zustand(r).weg), [false, false, true, true]);
  assert.equal(zustand(darunter).text, "iCloud");
});

test("Ordnerliste: Gmail wie Apple Mail und „Starred“ je Konto nur unter „Alle Ordner“ ganz oben", () => {
  const o = ordnerliste({ gestirnt: true });
  const huelle = o.reihe("all", { name: "[Gmail]", gmail: true });
  const starred = o.reihe("all", { name: "Notes", gmail: true });
  const wichtig = o.reihe("all", { name: "Important", gmail: true });
  const stern = o.reihe("all", { name: "stern" });
  const sternAnders = o.reihe("unread", { name: "stern" });
  o.bauen();
  assert.equal(huelle.hasAttribute("data-mc-flatten"), true);
  assert.equal(zustand(starred).weg, true);
  assert.equal(zustand(wichtig).weg, false);
  assert.ok(wichtig.style.order, "Wichtig hat einen Platz gleich unter dem Posteingang");
  assert.deepEqual([zustand(stern).text, stern.style.order, stern.hasAttribute("data-mc-starred-account")], ["Markiert", "-1", true]);
  assert.equal(zustand(sternAnders).weg, true);
});

test("Ordnerliste: „Auf meinem Mac“ verschwindet, solange dort nichts liegt, und Abschalten stellt alles her", () => {
  const o = ordnerliste();
  const papier = knoten("li", { uri: "imap://x/lokal/Trash" });
  const post = knoten("li", { uri: "imap://x/lokal/Outbox" });
  const lokal = o.reihe("all", { name: "Local", server: "none", serverType: "none", ohneOrdner: true });
  lokal.sel[":scope > ul > li"] = [papier, post];
  const flaches = o.reihe("all", { name: "[Gmail]", gmail: true });
  o.bauen();
  assert.equal(zustand(lokal).weg, true);
  assert.ok(["Auf meinem Mac", "Auf diesem Computer"].includes(lokal.label.textContent), lokal.label.textContent);
  assert.equal(papier.hasAttribute("data-mc-hide"), true);
  assert.equal(o.beob.alle[0].ziel, o.tree);
  o.tree.querySelectorAll = s => (s == 'li[is="folder-tree-row"]' ? [] : s.startsWith("[data-mc-hide]") ? [lokal, papier, post, flaches] : []);
  o.restorer[0]();
  assert.deepEqual([lokal, papier, flaches].map(r => r.hasAttribute("data-mc-hide") || r.hasAttribute("data-mc-flatten")), [false, false, false]);
  assert.equal(o.beob.alle[0].aus, true);
  assert.equal(o.tree.listeners.length, 0);
});

test("Verfassen-Baustein: beobachtet Balken, Text und Suchleiste; nach einem Ende beginnt der nächste Vorgang neu", () => {
  const v = verfassen();
  const [mo, mo2] = v.mo.alle;
  const [meter, text] = mo.ziele;
  assert.equal(meter.attributes, true);
  assert.deepEqual([text.childList, text.characterData, text.subtree], [true, true, true]);
  assert.equal(mo2.o.attributes, true);
  for (const runde of [1, 2]) {
    v.win.gSendOperationInProgress = true;
    v.meter.hidden = false;
    v.aendern();
    assert.equal(v.baustein.dataset.phase, "laeuft", `Runde ${runde}`);
    v.meter.hidden = true;
    v.aendern();
    assert.equal(v.baustein.dataset.phase, "weg", `Runde ${runde}`);
  }
});

test("Rand neben der Mail: nachgeladene Bilder werden in der Einfangphase gehört, eigene Beobachter für Kasten und Seite", () => {
  const m = mailrand();
  assert.equal(m.mdoc.listeners[0].capture, true);
  assert.equal(m.mo.alle[0].o.attributes, true);
  assert.equal(m.ro.alle[0].ziel, m.root);
});

test("Listenkopf: nach dem Schließen des Fensters zeichnet ein neuer Kontozustand nicht mehr; abgemeldet wird einmal", () => {
  const { context } = lade();
  const geplant = [];
  let melden;
  vm.runInContext("KontoStatus", context).beobachten = fn => ((melden = fn), () => {});
  const w = knoten("window", { document: { getElementById: () => null }, setTimeout: fn => geplant.push(fn), closed: false });
  const einmal = [];
  w.addEventListener = (t, fn, o) => einmal.push([t, o?.once]);
  vm.runInContext("statusKopf", context)(w, { beobachten: () => () => {}, anzeige: () => ({ phase: "weg" }), anzeigen() {} });
  melden();
  w.closed = true;
  melden();
  assert.equal(geplant.length, 1);
  assert.deepEqual(einmal, [["unload", true]]);
});
