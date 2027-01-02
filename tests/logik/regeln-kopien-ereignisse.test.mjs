// Regeln umsortieren (moveRule, stepRule in extension/api/einstellungen.js), Wahl der angezeigten Kopie (copyOf) und
// Meldungen über gelöschte, verschobene und gesendete Mails (hookConversationArrivals, extension/api/mailliste.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const hole = (datei, name) => {
  const text = readFileSync(new URL(`../../extension/api/${datei}`, import.meta.url), "utf8");
  const m = text.match(new RegExp(`\\n( +)const ${name} = ((?:\\w+|\\(.*?\\)) => \\{\\n[\\s\\S]*?\\n)\\1\\};\\n`));
  assert.ok(m, `${name} in ${datei}`);
  return m[2] + "}";
};

// Regelliste eines Kontos wie nsIMsgFilterList
function regeln(...namen) {
  const { context } = lade();
  const filter = namen.map(filterName => ({ filterName }));
  const l = {
    get filterCount() { return filter.length; },
    getFilterAt: i => filter[i],
    removeFilter: f => filter.splice(filter.indexOf(f), 1),
    insertFilterAt: (i, f) => filter.splice(i, 0, f),
  };
  const r = { gesichert: [], sagt: { textContent: "" } };
  const kopf = `const indexOf = ${hole("einstellungen.js", "indexOf")};\nconst moveRule = ${hole("einstellungen.js", "moveRule")};`;
  const bau = vm.runInContext(`((selected, save, fill, say, list) => { ${kopf}
    return { moveRule, stepRule: ${hole("einstellungen.js", "stepRule")} }; })`, context);
  const mit = f => bau(f && { list: l, filter: f }, () => r.gesichert.push(r.folge()), () => {}, r.sagt, { querySelector: () => null });
  r.folge = () => filter.map(f => f.filterName).join("");
  r.ziehe = (name, to) => mit(null).moveRule({ list: l, filter: filter.find(f => f.filterName == name) ?? { filterName: name } }, to);
  r.schritt = (name, dir) => mit(filter.find(f => f.filterName == name)).stepRule(dir);
  return r;
}

test("Regeln verschieben: jede Einfügestelle ergibt die erwartete Reihenfolge, keine Regel geht verloren oder doppelt", () => {
  const soll = { A: ["ABCD", "ABCD", "BACD", "BCAD", "BCDA"], C: ["CABD", "ACBD", "ABCD", "ABCD", "ABDC"], D: ["DABC", "ADBC", "ABDC", "ABCD", "ABCD"] };
  for (const [name, folgen] of Object.entries(soll)) {
    folgen.forEach((folge, to) => {
      const r = regeln("A", "B", "C", "D");
      const bewegt = r.ziehe(name, to);
      assert.equal(r.folge(), folge, `${name} nach ${to}`);
      // gesichert wird genau einmal und der fertige Stand; ohne Änderung gar nicht
      assert.equal(bewegt, folge != "ABCD");
      assert.deepEqual(r.gesichert, bewegt ? [folge] : []);
    });
  }
});

test("Regeln verschieben: unbekannte Regel oder Stelle außerhalb ändert nichts", () => {
  const r = regeln("A", "B");
  assert.deepEqual([r.ziehe("fremd", 0), r.ziehe("A", -1), r.ziehe("A", 3)], [false, false, false]);
  assert.deepEqual([r.folge(), r.gesichert.length], ["AB", 0]);
});

test("Regeln schrittweise: ein Platz auf oder ab, an den Enden und ohne Wahl nichts; der neue Platz wird angesagt", () => {
  const r = regeln("A", "B", "C");
  r.schritt("A", -1);
  r.schritt("C", 1);
  r.schritt("keine", 1);
  assert.deepEqual([r.folge(), r.gesichert.length], ["ABC", 0]);
  r.schritt("A", 1);
  assert.equal(r.folge(), "BAC");
  assert.equal(r.sagt.textContent, "A, 2 of 3");
  r.schritt("C", -1);
  assert.equal(r.folge(), "BCA");
});

// copyOf: zugeklappte Zeile aus lauter Kopien derselben Mail
function kopien({ zeilen = 1, kopf = false } = {}) {
  const { context } = lade();
  context.Ci.nsMsgFolderFlags = { Trash: 0x100, Junk: 0x40000000 };
  return vm.runInContext(`((win, groupHeadSelected) => ${hole("mailliste.js", "copyOf")})`, context)(
    { gDBView: { selection: { count: zeilen } } }, () => kopf);
}
const mail = (messageId, flags = 0) => ({ messageId, folder: { getFlag: f => !!(flags & f) } });

test("Kopien derselben Mail: gezeigt wird eine außerhalb von Papierkorb und Spam, sonst die erste", () => {
  const weg = mail("a", 0x100), spam = mail("a", 0x40000000), gut = mail("a"), ohne = { messageId: "a", folder: null };
  assert.equal(kopien()([weg, spam, ohne, gut]), gut);
  assert.equal(kopien()([spam, weg]), spam);
});

test("Kopien derselben Mail: verschiedene oder unbekannte Mails gelten nie als Kopien (sonst verschwände eine)", () => {
  assert.equal(kopien()([mail("a"), mail("b")]), null);
  assert.equal(kopien()([mail("a"), mail("a"), null]), null);
  assert.equal(kopien()([mail(""), mail("")]), null);
  assert.equal(kopien()([mail("a")]), null);
  assert.equal(kopien({ zeilen: 2 })([mail("a"), mail("a")]), null);
  assert.equal(kopien({ kopf: true })([mail("a"), mail("a")]), null);
});

// Meldungen von Thunderbird an die Konversation; kaputt: Name einer Methode, die scheitert
function ereignisse({ kaputt = null, sendLater = true } = {}) {
  const { context, CardEnhancer } = lade();
  context.Ci.nsMsgFolderFlags = { Queue: 0x800 };
  context.ChromeUtils.generateQI = () => () => {};
  const r = { ruf: [], an: 0, entladen: [] };
  const mfn = vm.runInContext("MailServices", context).mfn;
  mfn.addListener = l => {
    r.an++;
    r.mail = l;
  };
  mfn.removeListener = () => r.an--;
  context.Cc["@mozilla.org/messengercompose/sendlater;1"].getService = () => {
    if (!sendLater) {
      throw new Error("NS_ERROR_FAILURE");
    }
    return { addListener: l => {
      r.an++;
      r.senden = l;
    }, removeListener: () => r.an-- };
  };
  const conv = Object.fromEntries(["restGone", "arrived", "draftsGone", "cardsGone", "leftOutbox", "syncSent"].map(n => [n, (...a) => {
    r.ruf.push([n, ...a.filter(x => x !== undefined).map(x => (Array.isArray(x) ? [...x].map(h => h.id) : x.id))]);
    if (n == kaputt) {
      throw new Error("kaputt");
    }
  }]));
  const win = { setTimeout: f => f(), addEventListener: (_t, f) => r.entladen.push(f) };
  r.aus = CardEnhancer.prototype.hookConversationArrivals.call({}, win, conv);
  return r;
}
const m = (id, queue = false) => ({ id, folder: { getFlag: f => queue && f == 0x800 } });

test("Konversation, gelöschte Mails: alle Stellen erfahren es, der Postausgang nur seine eigenen", () => {
  const r = ereignisse();
  r.mail.msgsDeleted([m("a"), m("b", true), { id: "c", folder: null }]);
  assert.deepEqual(r.ruf, [["restGone", ["a", "b", "c"]], ["draftsGone", ["a", "b", "c"]], ["cardsGone", ["a", "b", "c"]], ["leftOutbox", ["b"]]]);
  r.ruf.length = 0;
  r.mail.msgsDeleted([m("a")]);
  assert.equal(r.ruf.some(([n]) => n == "leftOutbox"), false);
});

test("Konversation, gelöschte Mails: scheitert eine Stelle, erfahren es die übrigen trotzdem", () => {
  for (const kaputt of ["restGone", "draftsGone", "cardsGone", "leftOutbox"]) {
    const r = ereignisse({ kaputt });
    r.mail.msgsDeleted([m("b", true)]);
    assert.deepEqual(r.ruf.map(([n]) => n), ["restGone", "draftsGone", "cardsGone", "leftOutbox"], kaputt);
  }
});

test("Konversation: nur ein Verschieben nimmt Mails weg, ein Kopieren nie; Gesendet wird nach dem Ende des Sendens abgeglichen", () => {
  const r = ereignisse();
  r.mail.msgsMoveCopyCompleted(false, [m("a")], {}, [m("a2")]);
  assert.deepEqual(r.ruf, []);
  r.mail.msgsMoveCopyCompleted(true, [m("a")], {}, [m("a2")]);
  r.mail.msgsMoveCopyCompleted(true, [m("b")], {}, null); // IMAP: neue Köpfe noch unbekannt
  assert.deepEqual(r.ruf, [["restGone", ["a"], ["a2"]], ["restGone", ["b"], []]]);
  r.ruf.length = 0;
  r.senden.onStopSending();
  assert.deepEqual(r.ruf, [["syncSent"]]);
});

test("Konversation: Abmelden genau einmal, auch wenn der Tab schließt; ohne Sendedienst bleiben die übrigen Meldungen", () => {
  const r = ereignisse();
  assert.equal(r.an, 2);
  r.entladen.forEach(f => f());
  r.aus();
  assert.equal(r.an, 0);
  const ohne = ereignisse({ sendLater: false });
  assert.equal(ohne.an, 1);
  ohne.mail.msgsDeleted([m("a")]);
  assert.equal(ohne.ruf.length, 3);
  ohne.aus();
  assert.equal(ohne.an, 0);
});
