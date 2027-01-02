// Regeln treffen nur, was gemeint ist: „Create Rule from Message…“ und „Apply Rules“ auf einer Karte der Konversation
// (hookCardCommands, mailliste.js) und die Auswahl der Seite „Regeln“ nach dem Entfernen (buildRulesPane, einstellungen.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

function klassen() {
  const s = new Set();
  return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c) };
}

// Leseansicht mit einer umrandeten Karte; in der Liste ist eine andere Mail gewählt
function karte({ filter = true, autor = "Anna <anna@firma.invalid>" } = {}) {
  const { context, CardEnhancer } = lade();
  const r = { regeln: [], anListe: [] };
  vm.runInContext("MailServices", context).headerParser.parseDecodedHeader = a => [{ email: /<(.+)>/.exec(a)?.[1] || "" }];
  const ordner = (name, canHaveFilters) => ({ name, URI: `imap://${name}`, flags: 0, getFlag: () => false, isSpecialFolder: () => false, server: { canHaveFilters } });
  const pane = { displayMessage() {}, displayMessages() {}, classList: klassen() };
  const win = {
    commandController: { doCommand: c => r.anListe.push(c), isCommandEnabled: () => true }, browsingContext: { top: {} }, closed: false, addEventListener() {},
    document: { getElementById: id => (id == "messagePane" ? pane : null) },
    gDBView: { getSelectedMsgHdrs: () => [{ folder: ordner("liste", true), messageKey: 99, author: "Falsch <falsch@liste.invalid>" }] },
    top: { document: { getElementById: () => null, querySelectorAll: () => [] }, addEventListener() {}, removeEventListener() {},
      MsgFilters: (adresse, f) => r.regeln.push([adresse, f.name]) },
  };
  CardEnhancer.prototype.hookConversation.call({ __proto__: CardEnhancer.prototype, addWinRestorer() {},
    hookConversationArrivals: () => () => {}, updateStarButton() {} }, win);
  const box = { isConnected: true, classList: klassen() };
  // (umrandet wird nur in einer Konversation mit mindestens zwei Mails)
  const [k, zweite] = [1, 2].map(messageKey => ({
    isConnected: true, parentNode: box, classList: klassen(), querySelector: () => null, closest: () => null, remove() {},
    __mcHdr: { messageKey, date: messageKey, folder: ordner("karte", filter), author: autor, isRead: true, getStringProperty: () => "" },
  }));
  box.querySelectorAll = sel => [k, zweite].filter(c => !sel.includes("mc-selected") || c.classList.contains("mc-selected"));
  box.querySelector = sel => box.querySelectorAll(sel)[0] || null;
  pane.__mcConversation.box = box;
  pane.__mcConversation.select(k);
  return Object.assign(r, { cc: win.commandController });
}

test("Regel aus einer Karte: Absender und Konto der Karte, nie die der gewählten Mail der Liste", () => {
  const r = karte();
  assert.equal(r.cc.isCommandEnabled("cmd_createFilterFromMenu"), true);
  r.cc.doCommand("cmd_createFilterFromMenu");
  assert.deepEqual([r.regeln, r.anListe], [[["anna@firma.invalid", "karte"]], []]);
});

test("Regel aus einer Karte: kann ihr Konto keine Regeln, ist der Befehl grau und legt auch im Konto der Liste keine an", () => {
  const r = karte({ filter: false });
  assert.equal(r.cc.isCommandEnabled("cmd_createFilterFromMenu"), false);
  r.cc.doCommand("cmd_createFilterFromMenu");
  assert.deepEqual([r.regeln, r.anListe], [[], []]);
});

test("Regeln anwenden: auf einer Karte grau und ohne Wirkung, die Auswahl der Liste wird nicht einsortiert", () => {
  const r = karte();
  assert.equal(r.cc.isCommandEnabled("cmd_applyFiltersToSelection"), false);
  r.cc.doCommand("cmd_applyFiltersToSelection");
  assert.deepEqual(r.anListe, []);
});

function seite(namen) {
  const { context } = lade();
  const filter = [...namen].map(filterName => ({ filterName, enabled: true, unparseable: false }));
  const s = { gefragt: 0, gespeichert: 0, filter };
  context.__listen = [{ server: { prettyName: "Konto" }, list: {
    get filterCount() { return filter.length; }, getFilterAt: i => filter[i], removeFilter: f => filter.splice(filter.indexOf(f), 1),
    insertFilterAt: (i, f) => filter.splice(i, 0, f), saveToDefaultFile: () => s.gespeichert++,
  } }];
  vm.runInContext("ruleLists = () => __listen", context);
  context.Services.prompt.confirmEx = () => (s.gefragt++, 0);
  const cw = fenster({ setInterval: () => 1, clearInterval() {} });
  const doc = cw.document, box = el(doc, "vbox");
  doc.body.append(box);
  vm.runInContext("buildRulesPane", context)(cw, box);
  const liste = doc.getElementById("mcRulesList"), weg = doc.getElementById("mcRuleRemove");
  // wie im Browser: ein gesperrter Knopf nimmt keinen Klick an
  weg.click = () => { if (!weg.disabled) weg.feuere("click"); };
  return Object.assign(s, {
    folge: () => filter.map(f => f.filterName).join(""), taste: key => liste.feuere("keydown", { key }),
    waehle: i => liste.querySelectorAll(".mc-rule")[i].feuere("mousedown", { button: 2 }),
    zurueck: () => box.feuere("paneSelected"),
    gesperrt: () => ["mcRuleEdit", "mcRuleDuplicate", "mcRuleRemove"].map(id => !!doc.getElementById(id).disabled),
  });
}

test("Regeln, Entf: nach dem Entfernen ist keine Regel gewählt, ein zweites Entf entfernt nicht die nächste", () => {
  const s = seite("ABC");
  s.waehle(1);
  s.taste("Delete");
  s.taste("Backspace");
  assert.deepEqual([s.folge(), s.gefragt, s.gespeichert], ["AC", 1, 1]);
  assert.deepEqual(s.gesperrt(), [true, true, true]);
});

test("Regeln, gleicher Name: entfernt wird die gewählte, nicht die erste mit diesem Namen", () => {
  const s = seite("AAB"), erste = s.filter[0];
  s.waehle(1);
  s.taste("Delete");
  assert.equal(s.folge(), "AB");
  assert.ok(s.filter[0] === erste);
});

test("Regeln, anderswo geändert: beim Zurückkommen bleibt dieselbe Regel gewählt; ist sie weg, ist keine gewählt", () => {
  const s = seite("ABC");
  s.waehle(1);
  s.filter.unshift({ filterName: "N", enabled: true, unparseable: false });
  s.zurueck();
  s.taste("Delete");
  assert.equal(s.folge(), "NAC");
  s.waehle(1);
  s.filter.splice(1, 1);
  s.zurueck();
  s.taste("Delete");
  assert.deepEqual([s.folge(), s.gefragt], ["NC", 1]);
});
