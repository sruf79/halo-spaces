// hookComposeContactPicker (⊕ in der Empfängerzeile, schwebendes Kontaktfenster) mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { el, dokument } from "./dom-attrappe.mjs";

const klassen = n => String(n.className || "").split(" ");
const alle = n => n.children.flatMap(k => [k, ...alle(k)]);

// Element mit Klassen-Suche, replaceChildren, closest, Fokus-Zähler
function knoten(tag = "div") {
  const e = el(tag, { className: "", dataset: {}, fokus: 0, gerollt: 0 });
  e.getBoundingClientRect = () => ({ bottom: 120 });
  e.focus = () => e.fokus++;
  e.scrollIntoView = () => e.gerollt++;
  e.querySelectorAll = s => e.sel[s] ? [e.sel[s]].flat() : (s.startsWith(".") ? alle(e).filter(k => klassen(k).includes(s.slice(1))) : []);
  e.querySelector = s => e.querySelectorAll(s)[0] ?? null;
  e.closest = s => {
    for (let n = e; n; n = n.parentNode) {
      if (s.startsWith(".") && klassen(n).includes(s.slice(1))) {
        return n;
      }
    }
    return null;
  };
  e.contains = o => o === e || alle(e).includes(o);
  e.replaceChildren = (...k) => {
    for (const c of [...e.children]) {
      c.remove();
    }
    e.append(...k);
  };
  e.insertBefore = (neu, vor) => vor.before(neu);
  Object.defineProperty(e, "firstChild", { get: () => e.children[0] ?? null });
  Object.defineProperty(e, "nextSibling", { get: () => e.parentNode?.children[e.parentNode.children.indexOf(e) + 1] ?? null });
  return e;
}

function zeile(id) {
  const row = knoten();
  const box = knoten();
  const rest = knoten("span");
  const input = knoten("input");
  box.className = "address-container";
  row.append(box, rest);
  row.id = id;
  row.classList = { contains: c => klassen(row).includes(c) };
  row.getBoundingClientRect = () => ({ bottom: 130 });
  Object.assign(row.sel, { ":scope > .address-container": box, "input.address-row-input": input });
  row.querySelector = s => s == ":scope > .mc-cp-plus" ? row.children.find(k => k.className == "mc-cp-plus") ?? null : row.sel[s] ?? null;
  row.closest = s => (s == ".address-row" ? row : null);
  row.input = input;
  row.rest = rest;
  return row;
}

const karte = (name, email, extra = {}) => ({ displayName: name, primaryEmail: email, ...extra });
const buch = (name, uri, karten, listen = [], fern = false) => ({ dirName: name, URI: uri, childCards: karten, childNodes: listen, isRemote: fern });

function aufbau({ buecher, ids = ["addressRowTo", "addressRowCc"], vorhanden = {} } = {}) {
  const u = lade();
  const liste = buch("Team", "l1", [karte("Zoe", "zoe@x.org")]);
  const dirs = buecher ?? [
    buch("Contacts", "d1", [karte("Anna", "anna@x.org"), karte("Bernd", "bernd@x.org"), karte("Liste", "l@x.org", { isMailList: true }), karte("Ohne", "")], [liste]),
    buch("Firma", "d2", [karte("Carl", "carl@x.org")]),
    buch("LDAP", "d3", [karte("Fern", "fern@x.org")], [], true),
  ];
  u.context.MailServices = {
    ab: { directories: dirs, getDirectory: uri => [...dirs, liste].find(d => d.URI == uri) ?? null },
    headerParser: null,
  };
  u.context.contactPickerAddress = e => `${e.name} <${e.email}>`;
  const rows = Object.fromEntries(ids.map(id => [id, zeile(id)]));
  const doc = dokument({ ...rows, ...vorhanden });
  doc.createElementNS = (ns, tag) => knoten(tag);
  doc.createXULElement = tag => {
    const p = knoten(tag);
    p.state = "closed";
    p.openPopup = (...a) => { p.state = "open"; p.auf = a; };
    p.hidePopup = () => { p.state = "closed"; p.fire("popuphiding"); p.fire("popuphidden"); };
    return p;
  };
  const gesetzt = [];
  const uhr = { t: 1000 };
  const win = knoten("window");
  Object.assign(win, { document: doc, performance: { now: () => uhr.t }, addressRowAddRecipientsArray: (row, a) => gesetzt.push([row.id, [...a]]) });
  const aufraeumen = new Set();
  u.context.hookComposeContactPicker(win, aufraeumen);
  const panel = doc.documentElement.children.find(k => k.id == "mcContactPicker");
  const teil = c => panel && alle(panel).filter(k => klassen(k).includes(c));
  const plus = id => rows[id].querySelector(":scope > .mc-cp-plus");
  return {
    u, win, doc, rows, panel, teil, plus, gesetzt, uhr, aufraeumen,
    such: () => alle(panel).find(k => k.tag == "input"),
    namen: () => teil("mc-cp-name").map(n => n.textContent),
    auf: (id = "addressRowTo") => plus(id).fire("click"),
    taste: (key, target, extra = {}) => panel.fire("keydown", { key, target: target ?? knoten(), ...extra }),
    buecher: () => teil("mc-cp-book"),
    maus: (type, target, extra = {}) => win.fire(type, { target, button: 0, ...extra }),
  };
}

test("ohne Zeilen, mit vorhandenem Fenster oder ohne Einsetz-Funktion wird nichts gebaut", () => {
  assert.equal(aufbau({ ids: [] }).panel, undefined);
  const doppelt = aufbau({ vorhanden: { mcContactPicker: knoten() } });
  assert.equal(doppelt.plus("addressRowTo"), null);
  const u = lade();
  const row = zeile("addressRowTo");
  u.context.hookComposeContactPicker({ document: dokument({ addressRowTo: row }) }, new Set());
  assert.equal(row.children.length, 2);
});

test("⊕ steht hinter dem Adressfeld, ohne Tab-Station; Mausdruck nimmt den Fokus nicht", () => {
  const a = aufbau();
  const plus = a.plus("addressRowTo");
  assert.deepEqual(a.rows.addressRowTo.children.map(k => k.className), ["address-container", "mc-cp-plus", ""]);
  assert.equal(plus.tabIndex, -1);
  assert.equal(plus.getAttribute("aria-label"), "Add from Contacts");
  assert.equal(plus.firstChild.src, "resource://mailcards/icons/circle-add-20.svg");
  assert.equal(plus.fire("mousedown").prevented, true);
});

test("Öffnen: Bücher ohne Fernverzeichnis, Listen darunter, Kontakte ohne Verteiler, Abstand unter der Zeile", () => {
  const a = aufbau();
  a.plus("addressRowTo").getBoundingClientRect = () => ({ bottom: 120 });
  a.auf();
  assert.equal(a.panel.state, "open");
  assert.equal(a.panel.auf[0], a.plus("addressRowTo"));
  assert.equal(a.panel.auf[3], 16);
  assert.equal(a.rows.addressRowTo.getAttribute("mc-cp-open"), "true");
  assert.deepEqual(a.buecher().map(b => [b.dataset.key, b.textContent]), [["all", "All Contacts"], ["b:d1", "Contacts"], ["l:l1", "Team"], ["b:d2", "All Firma"]]);
  assert.deepEqual(a.namen(), ["Anna", "Bernd", "Carl", "Ohne"]);
  assert.deepEqual(a.teil("mc-cp-name").map(n => n.getAttribute("aria-disabled")), [null, null, null, "true"]);
});

test("Adressbuch wählen: nur seine Kontakte, eine Tab-Station, Klick führt ins Suchfeld", () => {
  const a = aufbau();
  a.auf();
  const [alleB, contacts, team] = a.buecher();
  team.fire("click");
  assert.deepEqual(a.namen(), ["Zoe"]);
  assert.deepEqual([alleB.tabIndex, contacts.tabIndex, team.tabIndex], [-1, -1, 0]);
  assert.equal(team.getAttribute("aria-selected"), "true");
  assert.equal(alleB.hasAttribute("selected"), false);
  assert.equal(a.such().fokus, 1);
});

test("verschwundenes Adressbuch fällt auf All Contacts zurück", () => {
  const a = aufbau();
  a.auf();
  a.buecher()[3].fire("click");
  a.auf();
  a.u.context.MailServices.ab.directories.splice(1, 1);
  a.auf();
  assert.equal(a.buecher()[0].getAttribute("aria-selected"), "true");
  assert.equal(a.buecher()[0].tabIndex, 0);
  assert.deepEqual(a.namen(), ["Anna", "Bernd", "Ohne"]);
});

test("Suche ohne Treffer zeigt No Results, leeres Buch No Contacts", () => {
  const a = aufbau({ buecher: [buch("Leer", "d9", [])] });
  a.auf();
  assert.equal(a.teil("mc-cp-empty")[0].textContent, "No Contacts");
  a.such().value = "xy";
  a.such().fire("input");
  assert.equal(a.teil("mc-cp-empty")[0].textContent, "No Results");
});

test("Pfeile wählen in der Trefferliste und bleiben an den Enden stehen; Enter setzt ein", () => {
  const a = aufbau();
  a.auf();
  const gewaehlt = () => a.teil("mc-cp-name").findIndex(n => n.hasAttribute("selected"));
  a.taste("Enter");
  assert.equal(a.gesetzt.length, 0);
  assert.equal(a.taste("ArrowUp").prevented, true);
  assert.equal(gewaehlt(), 2);
  a.taste("ArrowDown");
  assert.equal(gewaehlt(), 2);
  a.taste("ArrowUp");
  a.taste("ArrowUp");
  a.taste("ArrowUp");
  assert.equal(gewaehlt(), 0);
  a.taste("Enter");
  assert.deepEqual(a.gesetzt, [["addressRowTo", ["Anna <anna@x.org>"]]]);
  assert.equal(a.panel.state, "closed");
  assert.equal(a.rows.addressRowTo.input.fokus, 1);
  assert.equal(a.rows.addressRowTo.getAttribute("mc-cp-open"), null);
});

test("Enter mit Suchtext nimmt den ersten Treffer; bei offener Eingabemethode nichts", () => {
  const a = aufbau();
  a.auf("addressRowCc");
  a.such().value = "bern";
  a.such().fire("input");
  a.taste("Enter", null, { isComposing: true });
  assert.equal(a.gesetzt.length, 0);
  a.taste("Enter");
  assert.deepEqual(a.gesetzt, [["addressRowCc", ["Bernd <bernd@x.org>"]]]);
  assert.equal(a.such().value, "");
});

test("Doppelklick auf einen Namen setzt nur einmal ein", () => {
  const a = aufbau();
  a.auf();
  const [anna] = a.teil("mc-cp-name");
  a.panel.hidePopup = () => {}; // Schließen läuft noch
  anna.fire("click");
  anna.fire("click");
  assert.equal(a.gesetzt.length, 1);
});

test("Pfeile in der Buchspalte wechseln das Buch, Enter führt zurück ins Suchfeld, Esc schließt", () => {
  const a = aufbau();
  a.auf();
  const b = a.buecher();
  a.taste("ArrowDown", b[0]);
  assert.equal(b[1].getAttribute("aria-selected"), "true");
  assert.equal(b[1].fokus, 1);
  a.taste("ArrowUp", b[1]);
  a.taste("ArrowUp", b[0]);
  assert.equal(b[0].getAttribute("aria-selected"), "true");
  a.taste("Enter", b[0]);
  assert.equal(a.such().fokus, 1);
  assert.equal(a.gesetzt.length, 0);
  const esc = a.taste("Escape");
  assert.equal(esc.stopped, true);
  assert.equal(a.panel.state, "closed");
  assert.equal(a.rows.addressRowTo.input.fokus, 1);
});

test("zweiter Klick auf ⊕ schließt; ausgeblendete Zeile öffnet nicht", () => {
  const a = aufbau();
  a.auf();
  a.auf();
  assert.equal(a.panel.state, "closed");
  a.rows.addressRowCc.className = "hidden";
  a.auf("addressRowCc");
  assert.equal(a.panel.state, "closed");
});

test("Fenster von selbst zu (Klick daneben unter macOS): derselbe Klick öffnet nicht neu und wird verschluckt", () => {
  const a = aufbau();
  a.auf();
  a.panel.state = "closed";
  a.panel.fire("popuphiding");
  a.panel.fire("popuphidden");
  assert.equal(a.rows.addressRowTo.input.fokus, 0);
  a.uhr.t += 100;
  a.auf();
  assert.equal(a.panel.state, "closed");
  assert.equal(a.maus("mousedown", knoten()).prevented, true);
  assert.equal(a.maus("mouseup", knoten()).prevented, true);
  assert.equal(a.maus("click", knoten()).stopped, true);
  assert.equal(a.maus("command", knoten()).prevented, true); // noch keine 300 ms
  a.uhr.t += 400;
  assert.equal(a.maus("command", knoten()).prevented, false);
  assert.equal(a.maus("click", knoten()).prevented, false);
  a.auf();
  assert.equal(a.panel.state, "open");
});

test("Klick daneben schließt und löst nichts aus; im Textfeld bleibt er wirksam", () => {
  const a = aufbau();
  a.auf();
  const feld = knoten("input");
  feld.closest = s => (s.startsWith("input:not") ? feld : null);
  assert.equal(a.maus("mousedown", a.such()).prevented, false);
  assert.equal(a.panel.state, "open");
  assert.equal(a.maus("mousedown", knoten(), { button: 2 }).prevented, false);
  assert.equal(a.panel.state, "open");
  assert.equal(a.maus("mousedown", feld).prevented, false);
  assert.equal(a.panel.state, "closed");
  assert.equal(a.rows.addressRowTo.input.fokus, 0);
  a.auf();
  assert.equal(a.maus("mousedown", knoten()).prevented, true);
  assert.equal(a.panel.state, "closed");
  assert.equal(a.rows.addressRowTo.input.fokus, 1);
});

test("Knopf Contacts: Zeile mit dem Cursor, sonst To; andere Befehle bleiben", () => {
  const a = aufbau();
  const knopf = knoten("toolbarbutton");
  knopf.id = "button-contacts";
  assert.equal(a.maus("command", knoten()).prevented, false);
  a.doc.activeElement = a.rows.addressRowCc;
  assert.equal(a.maus("command", knopf).prevented, true);
  assert.equal(a.rows.addressRowCc.getAttribute("mc-cp-open"), "true");
  a.maus("command", knopf);
  assert.equal(a.panel.state, "closed");
  a.rows.addressRowCc.className = "hidden";
  a.maus("command", knopf);
  assert.equal(a.rows.addressRowTo.getAttribute("mc-cp-open"), "true");
});

test("Aufräumen entfernt ⊕, Fenster und Lauscher", () => {
  const a = aufbau();
  a.auf();
  a.aufraeumen.forEach(f => f());
  assert.equal(a.plus("addressRowTo"), null);
  assert.equal(a.plus("addressRowCc"), null);
  assert.equal(a.rows.addressRowTo.getAttribute("mc-cp-open"), null);
  assert.equal(a.panel.parentNode, null);
  assert.equal(a.win.listeners.length, 0);
});
