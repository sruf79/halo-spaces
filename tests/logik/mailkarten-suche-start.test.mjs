// Mailkarten startMailSearchIn: erste Stufe, Index-Treffer, laufende Suche, Bereichswechsel
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el } from "./dom-attrappe.mjs";

const j = x => JSON.parse(JSON.stringify(x));

function aufbau({ gezeigt = "normal", saat = 0, anhang = null, body = false, laeuft = false, gewechselt = false, zeileDa = true } = {}) {
  const g = lade();
  const c = g.context;
  const m = Object.create(vm.runInContext("CardEnhancer", c).prototype);
  const rufe = [];
  const wrapper = { searchFolders: ["alt"], searchTermsSession: "s", cleanUpMessageDatabase: () => rufe.push("leeren") };
  c.ChromeUtils.importESModule = () => ({ VirtualFolderHelper: { wrapVirtualFolder: () => wrapper } });
  c.MailServices = { accounts: { saveVirtualFolders: () => rufe.push("sichern") } };
  c.searchFilterSpecs = () => (body ? [{ attrib: "Body" }] : [{ attrib: "Subject" }]);
  c.searchGroupTerms = () => false;
  m.isSearchFolder = f => f?.such === true;
  m.searchBase = () => "basis";
  m.searchScope = () => ["a", "b"];
  m.clearSearchCache = (f, l) => rufe.push(["cache", [...l]]);
  m.glodaSeed = () => saat;
  m.attachmentTerm = () => "anhang";
  m.searchTerms = (s, t, b) => `${t}:${b}`;
  m.searchViewTerms = () => null;
  m.clearSearchSelection = () => rufe.push("auswahl");
  m.mailSearchTerm = "x";
  m.searchAttach = anhang;
  m.searchScopeChanged = gewechselt;
  const folder = { URI: "such-uri", such: true };
  const attrs = el();
  const viewSearch = {};
  const geoeffnet = [];
  const a3 = {
    gFolder: gezeigt == "such" ? { such: true, URI: "such-uri" } : { URI: "inbox" },
    gViewWrapper: laeuft ? { search: viewSearch, open: f => geoeffnet.push(["open", f.URI]) } : { open: f => geoeffnet.push(["open", f.URI]) },
    document: { documentElement: attrs },
    displayFolder: u => { geoeffnet.push(["zeige", u]); if (zeileDa) { a3.gFolder = { such: true, URI: u }; } },
  };
  const uhr = [];
  const run = { term: "x", created: 0 };
  m.startMailSearchIn({ setTimeout: (f, ms) => uhr.push([f, ms]) }, a3, folder, run, anhang ? null : saat ? [1] : null);
  return { m, wrapper, rufe, attrs, run, geoeffnet, viewSearch, uhr, a3 };
}

test("Neue Suche: Cache aller Postfächer leeren, erst Kopfzeilen, Ausgangsordner merken, Suchordner öffnen", () => {
  const a = aufbau();
  assert.deepEqual(j(a.wrapper.searchFolders), ["a", "b"]);
  assert.deepEqual(a.rufe.find(r => r[0] == "cache")[1], ["alt", "a", "b"]);
  assert.equal(a.wrapper.searchTerms, "x:false");
  assert.equal(a.wrapper.onlineSearch, false);
  assert.equal(a.run.stage, "headers");
  assert.equal(a.attrs.getAttribute("mc-search-stage"), "headers");
  assert.equal(a.attrs.hasAttribute("mc-search-gloda"), false);
  assert.equal(a.m.searchPrevURI, "inbox");
  assert.deepEqual(a.geoeffnet, [["zeige", "such-uri"]]);
  assert.ok(a.rufe.includes("leeren") && a.rufe.includes("auswahl") && a.rufe.includes("sichern"));
  assert.equal(a.uhr.length, 0);
});

test("Index-Treffer oder „Message contains“: gleich mit dem Text", () => {
  const a = aufbau({ saat: 3 });
  assert.equal(a.run.stage, "body");
  assert.equal(a.wrapper.searchTerms, "x:true");
  assert.equal(a.attrs.getAttribute("mc-search-gloda"), "3");
  assert.equal(aufbau({ body: true }).run.stage, "body");
});

test("Anhangsuche ohne Antwort des Index wartet, ohne Mails zu lesen", () => {
  const a = aufbau({ anhang: {} });
  assert.equal(a.run.stage, "index");
  assert.deepEqual(j(a.wrapper.searchTerms), ["anhang"]);
});

test("Laufende Suche bekommt nur neue Begriffe; bei anderem Bereich wird die Ansicht neu geöffnet", () => {
  const a = aufbau({ gezeigt: "such", laeuft: true });
  assert.equal(a.viewSearch.virtualFolderTerms, "x:false");
  assert.deepEqual(a.geoeffnet, []);
  assert.ok(!a.rufe.includes("leeren"));
  const b = aufbau({ gezeigt: "such", laeuft: true, gewechselt: true });
  assert.deepEqual(b.geoeffnet, [["open", "such-uri"]]);
  assert.equal(b.m.searchScopeChanged, false);
  assert.equal(b.m.searchPrevURI, undefined);
});

test("Frisch angelegter Suchordner: die Ordnerliste bekommt nach 300 ms einen zweiten Versuch, nur beim selben Begriff", () => {
  const a = aufbau({ zeileDa: false });
  assert.deepEqual(a.uhr.map(u => u[1]), [300]);
  a.uhr[0][0]();
  assert.equal(a.geoeffnet.length, 2);
  a.m.mailSearchTerm = "y";
  a.uhr[0][0]();
  assert.equal(a.geoeffnet.length, 2);
});
