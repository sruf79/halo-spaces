// Mailsuche: fehlt der Suchordner („Lokale Ordner“ nicht bereit), endet der Lauf still
// statt „mail search error … this.virtualFolder is null“ zu melden
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

test("Mailsuche ohne Suchordner: kein Wurf, kein Fehlerprotokoll, Lauf beendet, Listenkopf aktualisiert", () => {
  const { context } = lade();
  const gemeldet = [];
  context.log = (...a) => gemeldet.push(a);
  const Klasse = vm.runInContext("EnhancerMailkarten", context);
  const entfernt = [];
  const a3 = { document: { documentElement: { removeAttribute: n => entfernt.push(n), setAttribute() {} } } };
  const run = { term: "x", created: 0 };
  let kopf = 0;
  const diese = { searchRun: run, searchFolder: () => null, updateListHeader: () => kopf++ };
  Klasse.prototype.startMailSearch.call(diese, {}, a3, null, run, null);
  assert.deepEqual(gemeldet, []);
  assert.equal(diese.searchRun, null);
  assert.ok(entfernt.includes("mc-search-stage"));
  assert.equal(kopf, 1);
});

test("Suchbereich: Unterordner von Papierkorb und Spam bleiben draußen, ein Ordner darin gewählt wird gesucht", () => {
  const { context } = lade();
  context.Ci = { nsMsgFolderFlags: { Virtual: 1, Trash: 2, Junk: 4, ImapNoselect: 8 } };
  const mk = (name, eltern = null, flags = 0) => {
    const f = { name, flags, isServer: false, server: "s", eltern };
    f.isSpecialFolder = (maske, rauf) => {
      for (let o = f; o; o = rauf ? o.eltern : null) {
        if (o.flags & maske) {
          return true;
        }
      }
      return false;
    };
    return f;
  };
  const eingang = mk("Eingang");
  const korb = mk("Papierkorb", null, 2);
  const unterKorb = mk("Alt", korb);
  const spam = mk("Spam", null, 4);
  const unterSpam = mk("Weg", spam);
  context.MailServices = { accounts: { allFolders: [eingang, korb, unterKorb, spam, unterSpam] } };
  const Klasse = vm.runInContext("EnhancerMailkarten", context);
  const diese = { isUnifiedFolder: () => false };
  assert.deepEqual(Array.from(Klasse.prototype.searchScope.call(diese), f => f.name), ["Eingang"]);
  assert.deepEqual(Array.from(Klasse.prototype.searchScope.call(diese, unterKorb), f => f.name), ["Alt"]);
});
