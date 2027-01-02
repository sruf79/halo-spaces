// Suche über dem Postfach: welcher Weg (Index, Ordnersuche, Anhang), „Search“ am Kontakt, Schlagwort-Menü (erfundene Daten)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const flach = x => JSON.parse(JSON.stringify(x));

function umgebung({ gloda = true, filter = [] } = {}) {
  const l = lade();
  const P = l.CardEnhancer.prototype;
  const spur = [];
  const attr = new Map();
  const a3 = {
    displayFolder: {}, browsingContext: { id: 7 },
    document: { documentElement: { setAttribute: (n, v) => attr.set(n, v), removeAttribute: n => attr.delete(n) } },
  };
  const top = {};
  const d = {
    mailSearchFilters: filter, searchRun: null,
    ownsSearch: () => true, takeSearch: () => spur.push("uebernehmen"), searchFolder: () => "ordner",
    endSearch: () => spur.push("ende"), updateListHeader: () => {}, glodaEnabled: () => gloda,
    startMailSearch: (t, a, f, run, hits) => spur.push(["start", hits ? "treffer" : "ohne"]),
    glodaHits: async (term, people) => { spur.push(["gloda", term, people]); return new Map(); },
    attachmentHits: async names => { spur.push(["anhang", names]); return new Map(); },
    setSearchAttach: h => spur.push(["merken", h ? "treffer" : "offen"]),
  };
  const suche = async text => {
    P.mailSearch.call(d, top, text, a3);
    await new Promise(r => setImmediate(r));
    return flach(spur.splice(0));
  };
  return { ...l, d, a3, top, attr, spur, suche, P };
}

test("Suche: ab drei Zeichen zuerst der Index, darunter gleich die Ordnersuche", async () => {
  const u = umgebung();
  assert.deepEqual(await u.suche("  Rechnung "), [["gloda", "Rechnung", null], ["start", "treffer"]]);
  assert.equal(u.attr.get("mc-search-stage"), "index");
  assert.equal(u.d.mailSearchTerm, "Rechnung");
  assert.equal(u.d.searchViewId, 7);
  assert.deepEqual(await u.suche("Re"), [["start", "ohne"]]);
  assert.deepEqual(await umgebung({ gloda: false }).suche("Rechnung"), [["start", "ohne"]]);
});

test("Suche: leer beendet; in einer anderen Ansicht gibt es mit leerem Feld nichts zu tun", async () => {
  const u = umgebung();
  assert.deepEqual(await u.suche("   "), ["ende"]);
  u.d.ownsSearch = () => false;
  assert.deepEqual(await u.suche(""), []);
  assert.deepEqual((await u.suche("abc"))[0], "uebernehmen");
  u.a3.displayFolder = null;
  assert.deepEqual(await u.suche("abc"), []);
});

test("Suche: allein ein Kontakt geht über seine Adressen an den Index, mit weiterer Eingrenzung nicht", async () => {
  const kontakt = { kind: "person", field: "any", contact: true, value: "a@firma.example", addresses: ["a@firma.example"] };
  const u = umgebung({ filter: [kontakt] });
  assert.deepEqual(await u.suche(""), [["gloda", "", ["a@firma.example"]], ["start", "treffer"]]);
  u.d.mailSearchFilters = [kontakt, { kind: "subject", value: "x" }];
  assert.deepEqual(await u.suche("Rechnung"), [["start", "ohne"]]);
});

test("Suche nach Anhangnamen: sofort leer öffnen, mit den Treffern neu; eine neuere Suche gewinnt", async () => {
  const probe = lade();
  const u = umgebung({ filter: [{ kind: "attachment", value: "plan" }] });
  const art = probe.searchFilterSpecs(u.d.mailSearchFilters)[0].attrib;
  assert.equal(art, probe.SEARCH_ATTACH_ATTRIB);
  assert.deepEqual(await u.suche(""), [["merken", "offen"], ["start", "ohne"], ["anhang", ["plan"]], ["merken", "treffer"], ["start", "ohne"]]);
  let antwort;
  u.d.attachmentHits = () => new Promise(r => (antwort = r));
  await u.suche("");
  u.d.searchRun = {};
  antwort(new Map());
  await new Promise(r => setImmediate(r));
  assert.deepEqual(flach(u.spur), []);
});

test("„Search“ am Kontakt: in den Mail-Space, alle Postfächer, Name als Kapsel", () => {
  const u = umgebung();
  const spur = [];
  const tab = { mode: { name: "mail3PaneTab" } };
  const tm = { tabInfo: [{ mode: { name: "calendar" } }, tab], switchToTab: t => spur.push(t === tab), currentAbout3Pane: "a3" };
  const top = { document: { getElementById: () => tm }, clearTimeout() {}, setTimeout: f => f() };
  const d = {
    takeSearch: a => spur.push(a), searchFieldBar: () => null, closeSearchSuggest: () => spur.push("zu"),
    setSearchFilters: (t, f, text) => spur.push(flach([f, text])),
  };
  assert.equal(u.P.contactMailSearch.call(d, top, "Anna", [" a@firma.example", "a@firma.example", ""]), true);
  assert.equal(d.searchAllMailboxes, true);
  assert.equal(spur[0], true);
  assert.deepEqual(flach(spur.at(-1)[0][0].addresses), ["a@firma.example"]);
  assert.equal(spur.at(-1)[0][0].name, "Anna");
  assert.equal(u.P.contactMailSearch.call(d, top, "Ohne", []), false);
  tm.tabInfo = [];
  assert.equal(u.P.contactMailSearch.call(d, top, "Anna", ["a@firma.example"]), false);
});

test("Schlagwort-Menü: nur Schlagwörter bekommen Farbe und Häkchen, die Zuhörer nur einmal", () => {
  const u = lade();
  u.context.MailServices = { tags: { getAllTags: () => [{ key: "rot", tag: "Wichtig", color: "#f00" }] } };
  const eintrag = (value, localName = "menuitem") => {
    const a = new Map([["value", value], ["data-l10n-id", "x"], ["type", "checkbox"]]);
    const klassen = new Set();
    return {
      localName, a, klassen, getAttribute: n => a.get(n), hasAttribute: n => a.has(n), setAttribute: (n, v) => a.set(n, v),
      removeAttribute: n => a.delete(n), classList: { add: (...k) => k.forEach(x => klassen.add(x)), contains: k => klassen.has(k) },
      toggleAttribute: n => (a.has(n) ? a.delete(n) : a.set(n, "")),
    };
  };
  const zuhoerer = [];
  const rot = eintrag("rot"), fremd = eintrag("neu"), strich = eintrag("rot", "menuseparator");
  const popup = { children: [rot, fremd, strich], ownerDocument: {}, addEventListener: (n, f) => zuhoerer.push([n, f]) };
  const d = { icon: farbe => `bild:${farbe}`, placeIcons() {} };
  u.TagMenus.decorate.call(d, popup);
  u.TagMenus.decorate.call(d, popup);
  assert.equal(zuhoerer.length, 2);
  assert.equal(rot.a.get("label"), "Wichtig");
  assert.equal(rot.a.get("image"), "bild:#f00");
  assert.equal(rot.a.has("type"), false);
  assert.equal(fremd.a.has("type"), true);
  assert.equal(strich.klassen.size, 0);
  const klick = zuhoerer.find(z => z[0] === "command")[1];
  klick({ target: rot });
  assert.equal(rot.a.has("checked"), true);
  klick({ target: fremd });
  assert.equal(fremd.a.has("checked"), false);
});
