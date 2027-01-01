// Mail-Suche: Vorschlagsmenü und Kapseln (Klasse EnhancerSuchvorschlag in extension/api/suchvorschlag.js) mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const roh = x => JSON.parse(JSON.stringify(x));
const RECENT = "extensions.mailcards.searchRecent";
const warte = () => new Promise(r => setImmediate(r));

function knoten(name = "div") {
  const hoerer = new Map(), attrs = new Map();
  const k = {
    name, kinder: [], dataset: {}, style: { setProperty(n, v) { this[n] = v; }, removeProperty(n) { delete this[n]; }, getPropertyValue(n) { return this[n] || ""; } },
    value: "", selectionStart: 0, selectionEnd: 0, state: "closed", geoeffnet: 0,
    setAttribute: (a, v) => attrs.set(a, String(v)), getAttribute: a => attrs.get(a) ?? null, hasAttribute: a => attrs.has(a),
    removeAttribute: a => attrs.delete(a), toggleAttribute: (a, on) => (on ? attrs.set(a, "") : attrs.delete(a), on),
    addEventListener: (t, f) => hoerer.set(t, f), removeEventListener: t => hoerer.delete(t),
    feuere: (t, e) => hoerer.get(t)?.(e), hoerer,
    append(...x) { this.kinder.push(...x); }, replaceChildren(...x) { this.kinder = x; },
    get children() { return this.kinder; }, remove() { this.weg = true; },
    focus() { this.fokus = (this.fokus || 0) + 1; },
    openPopup() { this.state = "open"; this.geoeffnet++; }, hidePopup() { this.state = "closed"; },
    querySelectorAll: () => k.kinder,
    getBoundingClientRect: () => ({ width: 200, left: 100, right: 300 }),
    closest: () => null,
  };
  return k;
}

function klasse({ prefs = {}, mode = "mail3PaneTab", personen = [], filter = [] } = {}) {
  const x = lade({ prefs });
  const C = vm.runInContext("EnhancerSuchvorschlag", x.context);
  const input = knoten("input"), bar = knoten("bar"), popups = knoten("popupset");
  bar.shadowRoot = { querySelector: s => (s == "input" ? input : null), querySelectorAll: () => [], getElementById: () => null };
  const ids = { mainPopupSet: popups };
  const d = {
    createXULElement: n => { const e = knoten(n); Object.defineProperty(e, "id", { set: v => (ids[v] = e), get: () => undefined }); return e; },
    createElementNS: (_ns, n) => knoten(n),
    getElementById: id => ids[id] || null,
    querySelector: () => bar,
    documentElement: popups,
  };
  const w = { document: d, __mcSearchMode: mode, innerWidth: 1000, getComputedStyle: () => ({ direction: "ltr" }), clearTimeout() {} };
  const ruf = [];
  const ich = Object.assign(Object.create(C.prototype), {
    restorers: [], mailSearchFilters: filter, ruf,
    glodaEnabled: () => false, ownsSearch: () => true, takeSearch() {}, renderSearchCaps() {},
    searchFiltersIn: () => ich.mailSearchFilters,
    mailSearch: (_w, text) => ruf.push(["suche", text]),
    searchPersons: async () => personen,
  });
  return { x, ich, w, input, bar, popups, ids, ruf, C };
}
function menue(opt) {
  const s = klasse(opt);
  s.ich.hookSearchSuggest(s.w);
  s.st = s.w.__mcSearchSuggest;
  s.liste = s.st.panel.kinder[0];
  s.tippe = async text => (s.input.value = text, s.bar.feuere("input", {}), await warte());
  s.taste = (key, extra = {}) => {
    let gestoppt = false;
    s.bar.feuere("keydown", { key, preventDefault: () => (gestoppt = true), stopPropagation() {}, ...extra });
    return gestoppt;
  };
  return s;
}

test("Frühere Suchen: nur Texte, Unlesbares zählt als leer, unverändert wird nicht gespeichert", () => {
  const { ich, x } = klasse({ prefs: { [RECENT]: '["ab",1]' } });
  assert.deepEqual(roh(ich.searchRecentList()), ["ab"]);
  x.prefs.set(RECENT, "{");
  assert.deepEqual(roh(ich.searchRecentList()), []);
  x.prefs.delete(RECENT);
  ich.rememberSearch("a");
  assert.equal(x.prefs.has(RECENT), false);
  ich.rememberSearch("rechnung");
  assert.equal(x.prefs.get(RECENT), '["rechnung"]');
});

test("Personen: Adressen je Treffer mit Kontakt, am Ende der Suche fertig; Fehler gibt eine leere Liste", async () => {
  const { x, C } = klasse();
  const R = { RESULT_NOMATCH_ONGOING: 1, RESULT_SUCCESS_ONGOING: 2 };
  class Treffer {}
  x.context.Ci = { nsIAutoCompleteResult: R, nsIAbAutoCompleteResult: Treffer, nsIAutoCompleteSearch: {} };
  vm.runInContext("MailServices", x.context).headerParser = { makeFromDisplayAddress: v => [{ name: "Ada", email: v }] };
  const ergebnis = Object.assign(new Treffer(), { matchCount: 2, searchResult: 3,
    getValueAt: i => ["ada@example.org", "liste"][i], getCardAt: () => ({ directoryUID: "d", UID: "u" }) });
  x.context.Cc = { "@mozilla.org/autocomplete/search;1?name=addrbook": { createInstance: () => ({
    startSearch: (_t, _p, _r, l) => (l.onSearchResult(null, Object.assign(Object.create(ergebnis), { searchResult: 2 })), l.onSearchResult(null, ergebnis)),
  }) } };
  const p = roh(await C.prototype.searchPersons.call({}, "ad"));
  assert.equal(p.length, 2);
  assert.deepEqual(p[0], { name: "Ada", address: "ada@example.org", card: "d/u" });
  x.context.Cc = {};
  assert.deepEqual(roh(await C.prototype.searchPersons.call({}, "ad")), []);
});

test("Vorschlagsmenü: Zeilen zum Text, Pfeile wählen im Kreis, Eingabe übernimmt als Kapsel", async () => {
  const s = menue({ personen: [{ name: "Ada Muster", address: "ada@example.org" }] });
  await s.tippe("ad");
  assert.deepEqual(roh(s.st.rows.map(r => r.kind)), ["person", "subject", "body"]);
  assert.equal(s.st.panel.state, "open");
  assert.equal(s.liste.kinder.length, 3);
  assert.equal(s.taste("ArrowUp"), true);
  assert.equal(s.st.index, 2);
  s.taste("ArrowDown");
  assert.equal(s.st.index, -1);
  s.taste("ArrowDown");
  assert.equal(s.st.index, 0);
  assert.equal(s.liste.kinder[0].getAttribute("aria-selected"), "true");
  assert.equal(s.liste.kinder[1].getAttribute("aria-selected"), "false");
  assert.equal(s.taste("Enter"), true);
  assert.deepEqual(roh(s.ich.mailSearchFilters), [{ kind: "person", field: "from", value: "ada@example.org", name: "Ada Muster", addresses: ["ada@example.org"] }]);
  assert.equal(s.input.value, "");
  assert.equal(s.st.panel.state, "closed");
  assert.deepEqual(s.ruf, [["suche", ""]]);
});

test("Vorschlagsmenü: Eingabe ohne Wahl und Esc schließen nur; außerhalb der Mail und ohne Text keine Zeilen", async () => {
  const s = menue();
  await s.tippe("abc");
  assert.equal(s.taste("Enter"), false);
  assert.equal(s.st.rows.length, 0);
  await s.tippe("abc");
  assert.equal(s.taste("Escape"), true);
  assert.equal(s.st.panel.state, "closed");
  await s.tippe("abc");
  await s.tippe("   ");
  assert.equal(s.st.panel.state, "closed");
  s.w.__mcSearchMode = "calendar";
  await s.tippe("abc");
  assert.equal(s.st.rows.length, 0);
  assert.equal(s.taste("Escape"), false);
});

test("Vorschlagsmenü: frühere Suche übernehmen merkt sie und sucht mit ihrem Text; Klick wie Eingabe", async () => {
  const s = menue({ prefs: { [RECENT]: '["abc alt"]' } });
  await s.tippe("abc");
  const zeile = s.st.rows.findIndex(r => r.kind == "recent");
  s.liste.feuere("click", { target: { closest: () => ({ dataset: { i: String(zeile) } }) } });
  assert.equal(s.input.value, "abc alt");
  assert.deepEqual(s.ruf, [["suche", "abc alt"]]);
  s.liste.feuere("click", { target: { closest: () => null } });
  assert.equal(s.ruf.length, 1);
});

test("Kapseln per Tastatur: Rücktaste am Anfang löscht die letzte, Pfeil wählt, Entfernen löscht die gewählte, Esc leert", () => {
  const drei = () => [{ kind: "subject", value: "a" }, { kind: "body", value: "b" }, { kind: "body", value: "c" }];
  const s = menue({ filter: drei() });
  // die gezeichneten Kapseln: ohne sie verfiele die Wahl gleich wieder
  s.bar.shadowRoot.querySelectorAll = () => s.ich.mailSearchFilters.map(() => knoten());
  s.input.selectionEnd = 1;
  assert.equal(s.taste("Backspace"), false);
  s.input.selectionEnd = 0;
  assert.equal(s.taste("Backspace"), true);
  assert.deepEqual(roh(s.ich.mailSearchFilters.map(f => f.value)), ["a", "b"]);
  assert.equal(s.taste("ArrowLeft"), true);
  assert.equal(s.st.cap, 1);
  s.taste("ArrowLeft");
  assert.equal(s.taste("Delete"), true);
  assert.deepEqual(roh(s.ich.mailSearchFilters.map(f => f.value)), ["b"]);
  assert.equal(s.st.cap, -1);
  assert.equal(s.taste("Escape"), true);
  assert.deepEqual(roh(s.ich.mailSearchFilters), []);
});

test("Vorschlagsmenü: spätes „popuphidden“ öffnet bei neuen Zeilen wieder, sonst verfallen die Zeilen; Abbau meldet ab", async () => {
  const s = menue();
  await s.tippe("abc");
  const panel = s.st.panel;
  s.st.reopen = true;
  panel.state = "closed";
  panel.feuere("popuphidden", { target: panel });
  assert.equal(panel.state, "open");
  panel.state = "closed";
  panel.feuere("popuphidden", { target: panel });
  assert.equal(s.st.rows.length, 0);
  s.st.closing = true;
  panel.feuere("popupshown", { target: panel });
  assert.equal(s.st.closing, false);
  s.bar.feuere("blur", {});
  s.ich.hookSearchSuggest(s.w);
  assert.equal(s.ich.restorers.length, 1);
  s.ich.restorers[0]();
  assert.equal(s.bar.hoerer.size, 0);
  assert.equal(panel.weg, true);
  assert.equal(s.w.__mcSearchSuggest, undefined);
});

test("Kapselmenü: Personen wählen From/To/Any, sonst den Bereich ohne Anhang ohne Suchindex; die Wahl sucht neu", () => {
  for (const [f, werte, gewaehlt, neu] of [[{ kind: "person", value: "x" }, ["from", "to", "any"], "from", { field: "to" }],
    [{ kind: "body", value: "x" }, ["subject", "body"], "body", { kind: "body" }]]) {
    const s = klasse({ filter: [f] });
    s.ich.openSearchCapMenu(s.w, knoten(), 0);
    const popup = s.ids.mcSearchCapMenu;
    assert.deepEqual(popup.kinder.map(i => i.getAttribute("value")), werte);
    assert.deepEqual(popup.kinder.filter(i => i.getAttribute("checked")).map(i => i.getAttribute("value")), [gewaehlt]);
    popup.kinder[1].feuere("command", {});
    assert.deepEqual(roh(s.ich.mailSearchFilters), [{ ...f, ...neu }]);
    s.ich.openSearchCapMenu(s.w, knoten(), 5);
    assert.equal(popup.geoeffnet, 1);
  }
});

test("Kapseln zeichnen: im Mail-Space je Eingrenzung eine mit Art und Wert, außerhalb keine; das Kreuz leert alles", () => {
  const s = klasse({ filter: [{ kind: "subject", value: "miete" }] });
  delete s.ich.renderSearchCaps;
  const teile = [];
  const form = { append: (...x) => teile.push(...x) };
  let box = null;
  s.bar.shadowRoot = { querySelector: q => (q == "form" ? form : q == "input" ? s.input : null), querySelectorAll: () => box?.kinder || [],
    getElementById: id => (id == "mc-caps" ? box : null), append() {} };
  s.ich.renderSearchCaps(s.w);
  box = teile[0];
  assert.equal(box.kinder.length, 1);
  assert.equal(box.kinder[0].getAttribute("aria-label"), "Subject miete");
  assert.deepEqual(box.kinder[0].kinder.map(k => k.textContent), ["Subject", "miete"]);
  assert.equal(s.bar.hasAttribute("mc-caps"), true);
  s.w.__mcSearchMode = "calendar";
  s.ich.renderSearchCaps(s.w);
  assert.equal(box.kinder.length, 0);
  assert.equal(s.bar.hasAttribute("mc-caps"), false);
  s.input.value = "text";
  teile[1].feuere("click", {});
  assert.equal(s.input.value, "");
  assert.deepEqual(roh(s.ich.mailSearchFilters), []);
  s.ich.restorers[0]();
  assert.equal(box.weg, true);
});

test("Personen: solange die Suche läuft, wird gewartet", async () => {
  const { x, C } = klasse();
  x.context.Ci = { nsIAutoCompleteResult: { RESULT_NOMATCH_ONGOING: 1, RESULT_SUCCESS_ONGOING: 2 }, nsIAbAutoCompleteResult: class {}, nsIAutoCompleteSearch: {} };
  let melde;
  x.context.Cc = { "@mozilla.org/autocomplete/search;1?name=addrbook": { createInstance: () => ({ startSearch: (_t, _p, _r, l) => (melde = l) }) } };
  for (const laufend of [1, 2]) {
    let fertig = false;
    const p = C.prototype.searchPersons.call({}, "ad").then(() => (fertig = true));
    melde.onSearchResult(null, { matchCount: 0, searchResult: laufend });
    await warte();
    assert.equal(fertig, false, String(laufend));
    melde.onSearchResult(null, { matchCount: 0, searchResult: 3 });
    await p;
  }
});

test("Vorschlagsmenü: Sondertasten bleiben beim Feld, Rücktaste und Esc mit Text oder Auswahl löschen keine Kapsel", async () => {
  const s = menue({ filter: [{ kind: "subject", value: "a" }] });
  s.input.selectionEnd = 2;
  assert.equal(s.taste("Backspace"), false);
  s.input.value = "x";
  assert.equal(s.taste("Escape"), false);
  assert.equal(s.ich.mailSearchFilters.length, 1);
  await s.tippe("abc");
  for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    assert.equal(s.taste("ArrowDown", extra), false);
    assert.equal(s.st.index, -1);
  }
});

test("Kapseln: nur die gewählte ist markiert und dem Feld genannt", () => {
  const s = menue({ filter: [{ kind: "subject", value: "a" }, { kind: "body", value: "b" }] });
  const caps = [knoten(), knoten()];
  caps.forEach((c, i) => (c.id = `mc-cap-${i}`));
  s.bar.shadowRoot.querySelectorAll = () => caps;
  s.taste("ArrowLeft");
  assert.deepEqual(caps.map(c => c.hasAttribute("data-sel")), [false, true]);
  assert.equal(s.input.getAttribute("aria-activedescendant"), "mc-cap-1");
  s.taste("Escape");
  assert.deepEqual(caps.map(c => c.hasAttribute("data-sel")), [false, false]);
  assert.equal(s.input.getAttribute("aria-activedescendant"), null);
});
