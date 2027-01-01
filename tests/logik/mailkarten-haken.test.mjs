// Mailkarte, Aufräumen beim Abschalten, Übersicht am Anhang und Geburtstagsabgleich mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function umgebung() {
  const l = lade({ prefs: {} });
  const proto = vm.runInContext("EnhancerMailkarten", l.context).prototype;
  const e = { __proto__: proto };
  return { ...l, e };
}

test("Zugeklappte Unterhaltung zeigt die neueste Mail, sonst die der Zeile; weg ist weg", () => {
  const { e, context } = umgebung();
  context.latestInThread = (_v, _i, h) => { if (h === "kaputt") throw new Error("x"); return `neu:${h}`; };
  const zeile = (klassen, hdr) => ({ classList: { contains: c => klassen.includes(c) }, _index: 0,
    view: { getMsgHdrAt: () => { if (hdr === "weg") throw new Error("weg"); return hdr; } } });
  assert.equal(e.hdrForRow(zeile(["children", "collapsed"], "h")), "neu:h");
  assert.equal(e.hdrForRow(zeile(["children"], "h")), "h");
  assert.equal(e.hdrForRow(zeile(["collapsed"], "h")), "h");
  assert.equal(e.hdrForRow(zeile(["children", "collapsed"], "kaputt")), "kaputt");
  assert.equal(e.hdrForRow(zeile(["children", "collapsed"], "weg")), null);
  assert.equal(e.hdrForRow(zeile(["children", "collapsed"], null)), null);
});

test("Auswahl geändert: die Tönung nur an Zeilen, die noch in der Ansicht stehen", () => {
  const { e, context } = umgebung();
  context.rowGone = r => r.weg;
  const zeile = (index, o = {}) => ({ _index: index, view: { rowCount: 3, getLevel: i => (i === 1 ? 1 : 0), getFlagsAt: () => 0 }, getan: null,
    toggleAttribute(_n, an) { this.getan = an; }, ...o });
  const rows = [zeile(1), zeile(2), zeile(0, { weg: true }), zeile(0, { view: null })];
  e.selectedConversations = () => new Set([0]);
  e.updateConversationSelection({ document: { querySelectorAll: () => rows } });
  assert.deepEqual(rows.map(r => r.getan), [true, false, null, null]);
  e.selectedConversations = () => new Set();
  e.updateConversationSelection({ document: { querySelectorAll: () => rows } });
  assert.deepEqual(rows.map(r => r.getan), [false, false, null, null]);
});

function karte({ properties = "", vorschau = 2, dup = false, gespeichert = "Hallo Welt", geplant = 0, datum = 1000000 } = {}) {
  const u = umgebung();
  const tat = [];
  const el = () => ({ attrs: {}, textContent: "", className: "", toggleAttribute(n, an) { an ? (this.attrs[n] = "") : delete this.attrs[n]; } });
  let avatar = null, preview = null;
  const date = el();
  const container = { children: [{}, {}], querySelector: () => avatar, insertBefore: a => (avatar = a) };
  const row = { dataset: { properties }, removed: [], removeAttribute(n) { this.removed.push(n); }, attrs: {}, setAttribute(n, v) { this.attrs[n] = v; },
    querySelector: s => (s === ".card-container" ? container : s === ".mc-preview" ? preview : s === ".thread-card-row .date" ? date
      : s === ".thread-card-dynamic-row" ? { after: p => (preview = p) } : null) };
  const hdr = { date: datum, mime2DecodedSubject: "Betreff", getStringProperty: () => gespeichert };
  u.context.cleanPreview = t => (t || "").trim();
  u.context.appleListDate = (_d, _n, lang) => (lang ? "Sendezeit" : "Datum");
  Object.assign(u.e, { previewLines: vorschau, markConversation: () => tat.push("faden"), hdrForRow: () => hdr, isDuplicateRow: () => dup,
    requestPreview: () => tat.push("holen"), isOutgoingView: () => false, fillAvatar: () => tat.push("bild"), fillSender: () => tat.push("name"),
    scheduledTime: () => geplant, isScheduledFolder: () => false, markSearchHits: () => tat.push("treffer"), fillLocation: () => tat.push("ort") });
  u.e.decorate({ document: { createElement: () => el() }, gFolder: {} }, row);
  return { tat, row, date, preview: () => preview, avatar: () => avatar, e: u.e };
}

test("Karte schmücken: Bild, Vorschau, Name, Datum, Treffer und Ort", () => {
  const k = karte();
  assert.deepEqual(k.tat, ["faden", "bild", "name", "treffer", "ort"]);
  assert.equal(k.avatar().className, "mc-avatar");
  assert.equal(k.preview().textContent, "Hallo Welt");
  assert.equal(k.date.textContent, "Datum");
  assert.equal("data-mc-later" in k.date.attrs, false);
  assert.deepEqual(k.row.removed, ["data-mc-dup"]);
});

test("Karte schmücken: geplant mit Sendezeit, ohne Vorschautext nachholen, Überschrift und Doppel nur kurz", () => {
  const g = karte({ geplant: 5 });
  assert.equal(g.date.textContent, "Sendezeit");
  assert.equal("data-mc-later" in g.date.attrs, true);
  assert.ok(karte({ gespeichert: "" }).tat.includes("holen"));
  const ohne = karte({ vorschau: 0, gespeichert: "" });
  assert.equal(ohne.preview(), null);
  assert.equal(ohne.tat.includes("holen"), false);
  assert.deepEqual(karte({ properties: "x dummy" }).tat, []);
  const d = karte({ dup: true });
  assert.deepEqual(d.tat, ["faden"]);
  assert.equal(d.row.attrs["data-mc-dup"], "");
});

test("Abschalten: Suchordner aller Art entfernen und speichern, laufende Abfrage abbrechen", () => {
  const { e, context } = umgebung();
  const weg = [], tat = [];
  const ordner = n => ({ n, parent: { propagateDelete: (f, tief) => weg.push([f.n, tief]) } });
  context.MailServices = { accounts: { saveVirtualFolders: () => tat.push("speichern") } };
  Object.assign(e, { searchRun: {}, cancelAttachmentQuery: () => tat.push("abbruch"), searchFolder: c => (c ? null : ordner("s")), starredFolder: () => ordner("m"),
    scheduledFolder: () => null, accountStarredFolders: () => [ordner("k1"), ordner("k2")] });
  e.removeSearchFolder();
  assert.deepEqual(weg, [["s", true], ["m", true], ["k1", true], ["k2", true]]);
  assert.deepEqual([tat, e.searchRun], [["abbruch", "speichern"], null]);
  e.searchFolder = () => { throw new Error("weg"); };
  e.removeSearchFolder();
  assert.equal(tat.filter(t => t === "speichern").length, 1);
});

test("Abschalten: Geburtstagskalender abmelden und den Merker löschen, auch wenn der Kalender fehlt", () => {
  const { e, context } = umgebung();
  const ab = [], geloescht = [];
  let kalender = "k";
  context.ChromeUtils = { importESModule: () => ({ cal: { manager: { getCalendarById: () => kalender, unregisterCalendar: c => ab.push(c) } } }) };
  context.Services.prefs.clearUserPref = n => geloescht.push(n);
  e.removeBirthdayCalendar();
  kalender = null;
  e.removeBirthdayCalendar();
  context.ChromeUtils = { importESModule: () => { throw new Error("ohne Kalender"); } };
  e.removeBirthdayCalendar();
  assert.deepEqual([ab, geloescht.length], [["k"], 3]);
});

function uebersicht({ verfuegbar = true, fertig = false, attachments, current } = {}) {
  const u = umgebung();
  const hoerer = {}, getan = [];
  let item = null, zurueck = null;
  const anh = { hasFile: true, isDeleted: false, name: "b" };
  const zeilen = [{ attachment: {} }, { attachment: anh }];
  const popup = { attachments: attachments ?? [anh], addEventListener: (t, f) => (hoerer[t] = f), removeEventListener: t => delete hoerer[t] };
  const win = { gQuickLookManager: { get isAvailable() { if (verfuegbar === "fehler") throw new Error("x"); return verfuegbar; }, toggle: (a, i) => getan.push([a.length, i]) },
    currentAttachments: current ?? [anh, anh] };
  const doc = { defaultView: win, getElementById: id => ({ attachmentItemContext: popup, "context-openAttachment": { after: x => (item = x) },
    attachmentList: { querySelectorAll: () => zeilen }, mcContextQuickLook: fertig ? {} : item })[id] ?? null,
    createXULElement: () => ({ hoerer: {}, setAttribute() {}, addEventListener(t, f) { this.hoerer[t] = f; }, remove: () => (item = null) }) };
  Object.assign(u.e, { addWinRestorer: (_w, f) => (zurueck = f) });
  u.e.hookAttachmentQuickLook(doc);
  return { item: () => item, popup, hoerer, getan, zurueck: () => zurueck(), anh };
}

test("Übersicht am Anhang: Menüpunkt nur mit Datei und verfügbarer Übersicht, öffnet beim gewählten Anhang", () => {
  const k = uebersicht();
  const zeigt = () => { k.hoerer.popupshowing({ target: k.popup }); return !k.item().hidden; };
  assert.equal(zeigt(), true);
  k.anh.isDeleted = true;
  assert.equal(zeigt(), false);
  k.anh.isDeleted = false;
  k.anh.hasFile = false;
  assert.equal(zeigt(), false);
  k.popup.attachments = [];
  assert.equal(zeigt(), false);
  k.popup.attachments = [k.anh];
  k.item().hidden = "unberührt";
  k.hoerer.popupshowing({ target: {} });
  assert.equal(k.item().hidden, "unberührt");
  k.item().hoerer.command();
  assert.deepEqual(k.getan, [[2, 1]]);
  k.zurueck();
  assert.equal(k.item(), null);
  assert.equal(k.hoerer.popupshowing, undefined);
});

test("Übersicht am Anhang: nicht verfügbar verborgen, ohne Anhänge nichts, nicht zweimal", () => {
  for (const verfuegbar of [false, "fehler"]) {
    const k = uebersicht({ verfuegbar });
    k.hoerer.popupshowing({ target: k.popup });
    assert.equal(k.item().hidden, true);
  }
  const leer = uebersicht({ current: [] });
  leer.item().hoerer.command();
  assert.deepEqual(leer.getan, []);
  assert.equal(uebersicht({ fertig: true }).item(), null);
});
