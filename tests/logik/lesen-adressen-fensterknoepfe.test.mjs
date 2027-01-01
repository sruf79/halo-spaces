// Doppelte Adressen beim Vervollständigen (api/lesen.js), Fensterknöpfe in der Toolbar-Zeile (api/grundlagen.js) und
// Suche im Index nur mit passender Message-ID (api/unterhaltung.js, GitHub #60)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const hole = (name, opt) => {
  const g = lade(opt);
  return { g, f: vm.runInContext(name, g.context) };
};
const j = x => JSON.parse(JSON.stringify(x));

test("patchAddressDuplicates: je Adresse bleibt der Eintrag mit Namen, Verteiler zählen nicht, Abschalten setzt zurück", () => {
  const { g, f } = hole("patchAddressDuplicates");
  const original = function (spalte, buch, card, mail, primaer, result) {
    result._collectedValues.set(card.id, { card, emailToUse: mail });
  };
  const proto = { _addToResult: original };
  g.context.ChromeUtils.importESModule = () => ({ AbAutoCompleteSearch: { prototype: proto } });
  const zurueck = f();
  assert.notEqual(proto._addToResult, original);
  assert.equal(f().name, "");
  const result = { _collectedValues: new Map() };
  const rein = (id, displayName, mail, isMailList = false) => proto._addToResult("", {}, { id, displayName, isMailList }, mail, true, result);
  rein(1, "", "A@example.invalid");
  rein(2, "Anna", "a@example.invalid");
  rein(3, " ", "a@example.invalid");
  rein(4, "Liste", "a@example.invalid", true);
  assert.deepEqual([...result._collectedValues.keys()], [2, 4]);
  zurueck();
  assert.equal(proto._addToResult, original);
});

const toolbar = (links, breite = 90) => {
  const rect = (left, width) => ({ getBoundingClientRect: () => ({ left, width, right: left + width }) });
  const merkmale = new Map(), stil = new Map();
  const doc = {
    __mcRtl: false,
    documentElement: {
      hasAttribute: n => merkmale.has(n), setAttribute: (n, v) => merkmale.set(n, v), removeAttribute: n => merkmale.delete(n),
      style: { getPropertyValue: n => stil.get(n) || "", setProperty: (n, v) => stil.set(n, v), removeProperty: n => stil.delete(n) },
    },
  };
  const row = { ...rect(0, 1000), ownerDocument: doc }, box = { ...rect(links ? 0 : 1000 - breite, breite), ownerDocument: doc };
  doc.getElementById = () => row;
  doc.querySelector = () => box;
  return { doc, merkmale, stil };
};

test("Fensterknöpfe: am Mac keine, rechts zählt die Breite am Ende, links der Platz am Anfang", () => {
  assert.equal(hole("captionBox").f(toolbar(false).doc), null);
  const { g } = hole("captionBox", { os: "Linux" });
  const [breite, vorn] = ["captionWidth", "captionLead"].map(n => vm.runInContext(n, g.context));
  assert.deepEqual([breite(toolbar(false).doc), vorn(toolbar(false).doc)], [90, 0]);
  assert.deepEqual([breite(toolbar(true).doc), vorn(toolbar(true).doc)], [0, 90]);
  assert.equal(breite(toolbar(false, 0).doc), 0);
});

test("syncCaptionStart: Merkmal und --mc-cap-b nur bei Knöpfen links, sonst wieder weg", () => {
  const { f } = hole("syncCaptionStart", { os: "Linux" });
  const t = toolbar(true);
  f(t.doc);
  assert.deepEqual([t.merkmale.get("mc-caption-start"), t.stil.get("--mc-cap-b")], ["true", "90px"]);
  t.doc.querySelector = () => null;
  f(t.doc);
  assert.deepEqual([t.merkmale.size, t.stil.size], [0, 0]);
  f(null);
});

test("fromGloda: ohne passende Message-ID unter dem Schlüssel keine Konversation (fremde Mail)", async () => {
  const { g } = hole("ConversationCards");
  const Klasse = vm.runInContext("ConversationCards", g.context);
  const fragen = items => {
    g.context.ChromeUtils.importESModule = () => ({ Gloda: { getMessageCollectionForHeader: (_, l) => l.onQueryCompleted({ items }) } });
    return Klasse.prototype.fromGloda.call({}, { messageId: "ich" });
  };
  const gespraech = { getMessagesCollection: l => l.onQueryCompleted({ items: [{ folderMessage: "m1" }, { folderMessage: null }] }) };
  assert.deepEqual(j(await fragen([{ headerMessageID: "ich", conversation: gespraech }])), ["m1"]);
  assert.deepEqual(j(await fragen([{ headerMessageID: "fremd", conversation: gespraech }])), []);
  assert.deepEqual(j(await fragen([])), []);
});
