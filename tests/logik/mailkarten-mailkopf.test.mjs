// Mailkarten: Kapsel-Knöpfe im Mailkopf, Quick Look, Hinweisleiste und hookHeaderAvatar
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
const klassen = (...s) => ({ contains: c => s.includes(c) });

function kapsel({ karte = null, commands = {}, vorhanden = false } = {}) {
  const { m } = neu();
  const header = el("div");
  const doc = dokument({ messageHeader: header, ...(vorhanden ? { mcHoverActions: el() } : {}) });
  const gerufen = [];
  const win = {
    commandController: { doCommand: c => gerufen.push(c), isCommandEnabled: c => commands[c] ?? true },
  };
  if (karte) {
    win.frameElement = { classList: klassen("mc-conv-browser"), closest: () => karte };
  }
  doc.defaultView = win;
  doc.createElementNS = (ns, tag) => el(tag, { dataset: {} });
  m.cardAction = (w, k, c) => gerufen.push(["karte", c]);
  m.hookHoverActions(doc);
  const box = header.children[0];
  const knoepfe = box ? box.children.filter(k => k.tag == "button") : [];
  return { m, doc, win, header, box, knoepfe, gerufen };
}

test("Kapsel im Mailkopf: Löschen und Antworten ohne Tab-Station, Klick führt Thunderbirds Befehl aus", () => {
  const k = kapsel();
  assert.equal(k.box.id, "mcHoverActions");
  assert.deepEqual(k.knoepfe.map(b => b.dataset.command), ["cmd_deleteMessage", "cmd_reply", "cmd_replyall", "cmd_forward"]);
  assert.ok(k.knoepfe.every(b => b.tabIndex == -1 && b.getAttribute("aria-label") == b.title));
  const ev = k.knoepfe[1].fire("click");
  assert.equal(ev.stopped, true);
  assert.deepEqual(k.gerufen, ["cmd_reply"]);
});

test("Kapsel: zweiter Aufruf baut nichts; ohne Kopf oder Fenster auch nicht", () => {
  assert.equal(kapsel({ vorhanden: true }).header.children.length, 0);
  const { m } = neu();
  const doc = dokument({});
  doc.defaultView = {};
  m.hookHoverActions(doc);
  assert.equal(m.auf.length, 0);
});

test("Kapsel: beim Überfahren ausgegraut, was nicht geht; Aufräumen nimmt sie weg", () => {
  const k = kapsel({ commands: { cmd_reply: false } });
  k.doc.documentElement.fire("mouseenter");
  assert.deepEqual(k.knoepfe.map(b => b.disabled), [false, true, false, false]);
  k.win.commandController.isCommandEnabled = () => { throw new Error("x"); };
  k.doc.documentElement.fire("mouseenter");
  assert.deepEqual(k.knoepfe.map(b => b.disabled), [false, false, false, false]);
  k.m.auf.forEach(f => f());
  assert.equal(k.header.children.length, 0);
  assert.equal(k.doc.documentElement.listeners.length, 0);
});

test("Kapsel in der Konversationskarte: Befehle wirken auf die Karte; Entwurf nur Löschen", () => {
  const karte = { classList: klassen(), __mcHdr: { folder: { canDeleteMessages: false } } };
  const k = kapsel({ karte });
  k.knoepfe[0].fire("click");
  assert.deepEqual(k.gerufen, [["karte", "cmd_deleteMessage"]]);
  k.doc.documentElement.fire("mouseenter");
  assert.deepEqual(k.knoepfe.map(b => b.disabled), [true, false, false, false]);
  k.win.gMessage = { folder: { canDeleteMessages: true } };
  k.doc.documentElement.fire("mouseenter");
  assert.equal(k.knoepfe[0].disabled, false);
  karte.__mcHdr = null;
  k.win.gMessage = null;
  k.doc.documentElement.fire("mouseenter");
  assert.ok(k.knoepfe.every(b => b.disabled));
  const entwurf = kapsel({ karte: { classList: klassen("mc-draft") } });
  assert.deepEqual(entwurf.knoepfe.map(b => b.dataset.command), ["cmd_deleteMessage"]);
});

function quicklook({ available = true, atts = [] } = {}) {
  const { m } = neu();
  const popup = el("menupopup");
  const menue = el("menupopup");
  const open = el("menuitem");
  menue.append(open);
  const liste = el("list");
  const doc = dokument({ attachmentItemContext: popup, "context-openAttachment": open, attachmentList: liste });
  const gezeigt = [];
  const win = { gQuickLookManager: { isAvailable: available, toggle: (a, i) => gezeigt.push([a.length, i]) }, currentAttachments: atts };
  doc.defaultView = win;
  m.hookAttachmentQuickLook(doc);
  const item = menue.children[1];
  return { m, popup, liste, win, item, menue, gezeigt, zeigen: (a, target = popup) => { popup.attachments = a; popup.fire("popupshowing", { target }); } };
}

test("Quick Look steht nach Öffnen und zeigt den gewählten Anhang", () => {
  const b = { hasFile: true }, a = { hasFile: true };
  const q = quicklook({ atts: [a, b] });
  assert.equal(q.item.id, "mcContextQuickLook");
  assert.equal(q.item.getAttribute("label"), "Quick Look");
  q.liste.sel.richlistitem = [{ attachment: a }, { attachment: b }];
  q.zeigen([b]);
  assert.equal(q.item.hidden, false);
  q.item.fire("command");
  assert.deepEqual(q.gezeigt, [[2, 1]]);
  q.popup.attachments = [{}];
  q.item.fire("command");
  assert.deepEqual(q.gezeigt.at(-1), [2, 0]);
});

test("Quick Look verborgen ohne Vorschau des Systems, ohne Datei oder bei gelöschtem Anhang; ohne Anhänge kein Aufruf", () => {
  for (const [opt, att, verborgen] of [[{}, { hasFile: true }, false], [{ available: false }, { hasFile: true }, true], [{}, { hasFile: false }, true],
    [{}, { hasFile: true, isDeleted: true }, true], [{}, undefined, true]]) {
    const q = quicklook(opt);
    q.zeigen(att ? [att] : []);
    assert.equal(!!q.item.hidden, verborgen, JSON.stringify([opt, att]));
  }
  const q = quicklook();
  q.zeigen([{ hasFile: false }], el("menupopup"));
  assert.equal(q.item.hidden, false);
  q.item.fire("command");
  assert.equal(q.gezeigt.length, 0);
  q.win.gQuickLookManager = { get isAvailable() { throw new Error("x"); } };
  q.zeigen([{ hasFile: true }]);
  assert.equal(q.item.hidden, true);
  q.m.auf.forEach(f => f());
  assert.equal(q.menue.children.length, 1);
  assert.equal(q.popup.listeners.length, 0);
});

test("Hinweisleiste: Stil genau einmal in jede Meldung, auch in spätere; Aufräumen nimmt ihn weg", () => {
  const { m } = neu();
  const meldung = () => {
    const root = el("shadow");
    root.querySelector = () => root.children[0] ?? null;
    return { shadowRoot: root };
  };
  const meldungen = [meldung(), { shadowRoot: null }];
  const box = el("div");
  box.querySelectorAll = () => meldungen;
  const doc = dokument({ "mail-notification-top": box });
  doc.createElementNS = (ns, tag) => el(tag);
  let beobachtet = null, getrennt = 0;
  const uhr = [];
  doc.defaultView = {
    setTimeout: f => uhr.push(f),
    MutationObserver: class { constructor(f) { this.f = f; beobachtet = f; } observe() {} disconnect() { getrennt++; } },
  };
  m.hookNotificationLayout(doc);
  m.hookNotificationLayout(doc);
  assert.equal(m.auf.length, 1);
  assert.equal(meldungen[0].shadowRoot.children.length, 1);
  assert.match(meldungen[0].shadowRoot.children[0].textContent, /moz-button\.close/);
  meldungen.push(meldung());
  beobachtet();
  uhr.forEach(f => f());
  assert.equal(meldungen[2].shadowRoot.children.length, 1);
  assert.equal(meldungen[0].shadowRoot.children.length, 1);
  m.auf[0]();
  assert.equal(getrennt, 1);
  assert.equal(meldungen[0].shadowRoot.children.length, 0);
  assert.equal(box.__mcLayout, undefined);
});

function mailkopf({ prefs = {} } = {}) {
  const { m, g, c } = neu();
  for (const [k, v] of Object.entries(prefs)) {
    g.prefs.set(k, v);
  }
  c.senderLabel = (n, e) => n || e.split("@")[1];
  const bild = el("div", { dataset: {} });
  const fremd = el("span");
  bild.classList = { add: k => bild.setAttribute("k-" + k, ""), remove: (...k) => k.forEach(x => bild.removeAttribute("k-" + x)) };
  bild.replaceChildren = () => (bild.sel[":scope > span, :scope > img[data-l10n-id]"] = null);
  const zeile = el("span", { textContent: "alt" });
  const li = (id, displayName, emailAddress) => el("li", { id, displayName, emailAddress, title: "", sel: { ".recipient-single-line": zeile } });
  const empf = [li("fromRecipient0", "", "rueck@amazon.de"), li("toRecipient0", "\"Bo Berg\" <bo@x.org>", "bo@x.org")];
  const doc = dokument({ messageHeader: el("div") });
  doc.querySelector = s => (s == "#fromRecipient0 .recipient-avatar" ? bild : null);
  doc.querySelectorAll = s => (s.includes("header-recipient") ? empf : s == ".mc-hdr-avatar" ? [bild] : []);
  const uhr = [];
  let beobachter = null;
  const win = el("window", {
    gMessage: { messageId: "m1" }, gMessageListeners: [], setTimeout: f => uhr.push(f),
    MutationObserver: class { constructor(f) { beobachter = f; } observe() {} disconnect() { this.ab = true; } },
  });
  doc.defaultView = win;
  const rufe = [];
  m.headerDocs = new Set();
  for (const n of ["hookNotificationLayout", "hookHoverActions", "hookAttachmentQuickLook", "keepDateInMeta"]) {
    m[n] = () => rufe.push(n);
  }
  m.hookImipReset = () => () => rufe.push("imip weg");
  m.writeHeaderDate = (d, zurueck) => rufe.push(zurueck ? "datum zurueck" : "datum");
  m.fillAvatar = () => rufe.push("bild");
  m.decorateHeader = () => rufe.push("schmuck");
  m.hookHeaderAvatar(doc);
  return { m, doc, win, bild, zeile, empf, uhr, rufe, melde: () => beobachter() };
}

test("Mailkopf: Bild und Schmuck je Mail einmal; fremdes Bild wird ersetzt, ohne neu zu schmücken", () => {
  const k = mailkopf();
  const zahl = n => k.rufe.filter(r => r == n).length;
  assert.equal(zahl("bild"), 1);
  assert.equal(zahl("schmuck"), 1);
  assert.equal(k.bild.dataset.mcFor, "m1");
  k.win.gMessageListeners[0].onEndHeaders();
  assert.equal(zahl("bild"), 1);
  k.bild.sel[":scope > span, :scope > img[data-l10n-id]"] = el("span");
  k.win.gMessageListeners[0].onEndHeaders();
  assert.equal(zahl("bild"), 2);
  assert.equal(zahl("schmuck"), 1);
  k.win.gMessage = { messageId: "m2" };
  k.win.gMessageListeners[0].onEndHeaders();
  assert.equal(zahl("schmuck"), 2);
});

test("Mailkopf: Empfänger nur mit Namen, Absender ohne Namen aus der Domain, Adresse als Tooltip", () => {
  const k = mailkopf();
  const [von, an] = k.empf;
  assert.equal(von.title, "rueck@amazon.de");
  assert.equal(an.title, "bo@x.org");
  k.empf.length = 1;
  von.displayName = "";
  k.win.gMessageListeners[0].onEndHeaders();
  assert.equal(k.zeile.textContent, "amazon.de");
  k.empf[0] = an;
  k.win.gMessageListeners[0].onEndHeaders();
  assert.equal(k.zeile.textContent, "Bo Berg");
});

test("Mailkopf: viele Änderungen ergeben einen Lauf; ohne Design und beim zweiten Aufruf nichts", () => {
  const k = mailkopf();
  k.rufe.length = 0;
  k.melde();
  k.melde();
  assert.equal(k.uhr.length, 1);
  k.uhr.shift()();
  assert.deepEqual(k.rufe, ["datum", "keepDateInMeta"]);
  k.melde();
  assert.equal(k.uhr.length, 1);
  k.m.hookHeaderAvatar(k.doc);
  assert.equal(k.win.gMessageListeners.length, 1);
  const aus = mailkopf({ prefs: { "extensions.mailcards.bundledTheme": false } });
  assert.equal(aus.win.gMessageListeners.length, 0);
});

test("Mailkopf: Aufräumen und Schließen geben Dokument und Lauscher frei", () => {
  const k = mailkopf();
  assert.equal(k.m.headerDocs.size, 1);
  k.win.fire("unload");
  assert.equal(k.m.headerDocs.size, 0);
  k.m.headerDocs.add(k.doc);
  k.m.auf.at(-1)();
  assert.equal(k.win.gMessageListeners.length, 0);
  assert.equal(k.m.headerDocs.size, 0);
  assert.ok(k.rufe.includes("imip weg") && k.rufe.includes("datum zurueck"));
  assert.equal(k.bild.dataset.mcFor, undefined);
  assert.equal(k.bild.hasAttribute("k-mc-hdr-avatar"), false);
  assert.equal(k.doc.__mcHdrAvatar, undefined);
});
