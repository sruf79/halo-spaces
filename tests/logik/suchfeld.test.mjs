// Suchfeld der Symbolleiste: Bewegung beim Öffnen und Schließen (glideSearch, searchOpens in grundlagen.js) und die Teile
// der Mail-Suche, die suchvorschlag-klasse.test.mjs nicht abdeckt (setSearchFilters, closeSearchSuggest, markSearchCap,
// Messen der Kapseln, Zeitgrenze der Adressbuchsuche in suchvorschlag.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const roh = x => JSON.parse(JSON.stringify(x));
const warte = () => new Promise(r => setImmediate(r));

function stil() {
  const werte = new Map();
  return { werte, transform: "", setProperty: (n, v) => werte.set(n, String(v)), getPropertyValue: n => werte.get(n) ?? "", removeProperty: n => werte.delete(n) };
}
function knoten(attrs = {}) {
  const a = new Map(Object.entries(attrs));
  return {
    style: stil(), attrs: a,
    getAttribute: n => a.get(n) ?? null, hasAttribute: n => a.has(n), setAttribute: (n, v) => a.set(n, String(v)),
    removeAttribute: n => a.delete(n), toggleAttribute: (n, an) => (an ? a.set(n, "") : a.delete(n), an),
  };
}

// --- Bewegung -----------------------------------------------------------------------------------------------------

// Leiste: Antworten-Pille, Überlauf-Knopf „»“, Suchfeld. Lagen [links, rechts] vor und nach change()
const ZU = { reply: [100, 140], chevron: null, search: [460, 500] };
const AUF = { reply: null, chevron: [294, 334], search: [340, 500] };

function leiste({ von = ZU, nach = AUF, ruhig = false } = {}) {
  const x = lade();
  x.context.Services.wm.getMostRecentWindow = () => ({ matchMedia: () => ({ matches: ruhig }) });
  let lage = von;
  const doc = { __mcRtl: false, documentElement: knoten() };
  const teil = (name, id) => {
    const li = knoten({ "item-id": id });
    // (ausgeblendet hat ein Eintrag keine Breite; weichend steht er außerhalb des Flusses bei 0)
    li.getBoundingClientRect = () => {
      const [left, right] = lage[name] ?? (li.hasAttribute("data-mc-vanish") ? [0, 40] : [0, 0]);
      return { left, right, width: right - left, top: 10 };
    };
    li.ownerDocument = doc;
    return li;
  };
  const reply = teil("reply", "reply"), chevron = teil("chevron", "mcToolbarOverflow"), search = teil("search", "search-bar");
  const bar = knoten();
  bar.getBoundingClientRect = search.getBoundingClientRect;
  search.querySelector = () => bar;
  const content = { children: [reply, chevron, search], querySelector: () => search };
  const aufgaben = knoten();
  aufgaben.style.setProperty("--mc-search-left", "460px");
  const ids = { unifiedToolbarContent: content, mcToolbarOverflow: chevron, "task-addition-box": aufgaben };
  doc.getElementById = id => ids[id] ?? null;
  const bilder = [], zeitgeber = new Map(), hoerer = new Map();
  const win = {
    document: doc, getComputedStyle: () => ({ display: "flex", opacity: "1" }),
    requestAnimationFrame: fn => bilder.push(fn),
    setTimeout: fn => (zeitgeber.set(zeitgeber.size + 1, fn), zeitgeber.size), clearTimeout: id => zeitgeber.delete(id),
    addEventListener: (t, fn) => hoerer.set(t, fn), removeEventListener: t => hoerer.delete(t),
  };
  let jetzt = 0;
  const s = { x, win, content, reply, chevron, search, bar, aufgaben, zeitgeber, hoerer, bilder, ruf: [] };
  s.gleite = (ziel = nach, links = "340px") => x.context.glideSearch(win, () => {
    s.ruf.push("change");
    lage = ziel;
    reply.toggleAttribute("mc-squeezed", !ziel.reply);
    aufgaben.style.setProperty("--mc-search-left", links);
  }, () => s.ruf.push("relayout"), 200);
  // ein Bild nach ms
  s.bild = ms => bilder.splice(0).forEach(fn => fn(jetzt += ms));
  s.bisEnde = () => {
    for (let n = 0; bilder.length && n < 1000; n++) {
      s.bild(16);
    }
  };
  s.sauber = () => {
    assert.equal(win.__mcSearchGliding, undefined);
    assert.equal(win.__mcSearchGlideStop, undefined);
    assert.equal(zeitgeber.size, 0);
    assert.equal(hoerer.size, 0);
    for (const li of content.children) {
      assert.deepEqual([li.style.transform, li.style.getPropertyValue("opacity"), li.hasAttribute("data-mc-vanish")], ["", "", false]);
    }
    assert.deepEqual([...search.style.werte], []);
    assert.deepEqual([...bar.style.werte], []);
    assert.equal(bar.hasAttribute("mc-growing"), false);
  };
  return s;
}
const extra = s => parseFloat(s.search.style.getPropertyValue("--mc-search-extra"));

test("Suchfeld öffnen: beginnt in alter Breite, die weichende Pille an ihrer alten Stelle; am Ende ist alles aufgeräumt", () => {
  const s = leiste();
  s.gleite();
  assert.deepEqual(s.ruf, ["change", "relayout"]);
  assert.equal(s.win.__mcSearchGliding, true);
  // Endbreite 160, Anfang 40
  assert.equal(extra(s), -120);
  assert.equal(s.bar.hasAttribute("mc-growing"), true);
  assert.equal(s.reply.hasAttribute("data-mc-vanish"), true);
  assert.equal(s.reply.style.transform, "translate(100.00px, 0.00px)");
  assert.equal(s.reply.style.getPropertyValue("opacity"), "1.000");
  assert.equal(s.chevron.style.getPropertyValue("opacity"), "0.000");
  // × erst mit dem Platz, die Leiste der Aufgaben geht vom alten Wert aus mit
  assert.equal(s.bar.style.getPropertyValue("--mc-search-x"), "0.000");
  assert.equal(s.aufgaben.style.getPropertyValue("--mc-search-left"), "460.00px");
  let vorher = -120;
  for (let n = 0; n < 6; n++) {
    s.bild(16);
    assert.ok(extra(s) >= vorher, `Bild ${n}: das Feld wächst nur`);
    vorher = extra(s);
  }
  assert.ok(vorher > -120 && vorher < 0);
  s.bisEnde();
  s.sauber();
  assert.equal(s.aufgaben.style.getPropertyValue("--mc-search-left"), "340px");
  assert.deepEqual(s.ruf, ["change", "relayout", "relayout"]);
});

test("Suchfeld schließen: das Feld beginnt breit, die Pille kommt unter „»“ hervor, „»“ beginnt sichtbar an seiner alten Stelle", () => {
  const s = leiste({ von: AUF, nach: ZU });
  s.reply.setAttribute("mc-squeezed", "");
  s.chevron.setAttribute("mc-squeezed", "");
  s.gleite(ZU, "460px");
  assert.equal(extra(s), 120);
  assert.equal(s.bar.hasAttribute("mc-growing"), false);
  assert.equal(s.bar.style.getPropertyValue("--mc-search-x"), "1.000");
  // Ende der Pille (140) liegt zu Beginn am Ende von „»“ (334)
  assert.equal(s.reply.style.transform, "translate(194.00px, 0.00px)");
  assert.equal(s.reply.style.getPropertyValue("opacity"), "0.000");
  assert.equal(s.chevron.style.transform, "translate(294.00px, 0.00px)");
  assert.equal(s.chevron.style.getPropertyValue("opacity"), "1.000");
  s.bisEnde();
  s.sauber();
});

test("Suchfeld: ohne Bewegung (Bewegung reduzieren, anderes Gleiten, kein Feld) wird nur umgeschaltet", () => {
  for (const [was, bereite, opt] of [["reduziert", () => {}, { ruhig: true }], ["Bereiche-Leiste", s => (s.win.__mcSpacesAnimating = true)],
    ["kein Suchfeld", s => (s.content.querySelector = () => null)]]) {
    const s = leiste(opt);
    bereite(s);
    s.gleite();
    assert.deepEqual(s.ruf, ["change", "relayout"], was);
    assert.equal(s.bilder.length, 0, was);
    assert.equal(s.win.__mcSearchGliding, undefined, was);
  }
});

test("Suchfeld: ändert sich keine Lage, beginnt keine Bewegung", () => {
  const s = leiste({ von: ZU, nach: ZU });
  s.gleite(ZU, "460px");
  assert.equal(s.bilder.length, 0);
  s.sauber();
});

test("Suchfeld: Umkehr mitten in der Bewegung setzt an der sichtbaren Breite an, das alte Gleiten malt nicht weiter", () => {
  const s = leiste();
  s.gleite();
  for (let n = 0; n < 6; n++) {
    s.bild(16);
  }
  const sichtbar = 160 + extra(s);
  s.gleite(ZU, "460px");
  assert.ok(Math.abs(40 + extra(s) - sichtbar) < 0.02, `${40 + extra(s)} statt ${sichtbar}`);
  // (beide Läufe haben noch ein Bild vor sich; nur der neue darf enden)
  s.bisEnde();
  s.sauber();
  assert.deepEqual(s.ruf, ["change", "relayout", "change", "relayout", "relayout"]);
});

test("Suchfeld: Ziehen der Fensterbreite und das Sicherheitsnetz ohne Bilder springen ans Ende", () => {
  for (const ende of [s => s.hoerer.get("resize")(), s => [...s.zeitgeber.values()][0]()]) {
    const s = leiste();
    s.gleite();
    ende(s);
    s.sauber();
    // späte Bilder ändern nichts mehr
    s.bisEnde();
    s.sauber();
    assert.equal(s.ruf.filter(r => r == "relayout").length, 2);
  }
});

test("Lupe: nur im Kalender und im Chat öffnet sie sich nicht durch weichende Pillen", () => {
  const { context } = lade();
  const offen = tab => context.searchOpens({ documentElement: knoten(tab ? { "mc-tab": tab } : {}) });
  assert.deepEqual(["mail3PaneTab", "tasks", "addressBookTab", null].map(offen), [true, true, true, true]);
  assert.deepEqual(["calendar", "chat"].map(offen), [false, false]);
});

// --- Mail-Suche ---------------------------------------------------------------------------------------------------

function klasse({ a3 = {}, eigen = true, text = "getippt" } = {}) {
  const x = lade();
  const C = vm.runInContext("EnhancerSuchvorschlag", x.context);
  const input = Object.assign(knoten(), { value: text });
  const caps = [];
  const bar = Object.assign(knoten(), { shadowRoot: { querySelector: () => input, querySelectorAll: () => caps, getElementById: () => null } });
  const ruf = [];
  const w = {
    document: { getElementById: id => (id == "tabmail" ? { currentAbout3Pane: a3 } : null), querySelector: () => bar },
    clearTimeout: id => ruf.push(["halt", id]), __mcMailSearchTimer: 7, __mcMailSearchPending: "alt",
  };
  const ich = Object.assign(Object.create(C.prototype), {
    restorers: [], mailSearchFilters: ["vorher"],
    takeSearch: a => ruf.push(["nimm", a === a3]), ownsSearch: () => eigen,
    renderSearchCaps: () => ruf.push(["kapseln"]), mailSearch: (_w, t) => ruf.push(["suche", t]),
  });
  return { x, C, ich, w, ruf, input, bar, caps };
}

test("Eingrenzung setzen: Liste übernehmen, Kapseln zeichnen, Getipptes verwerfen, mit dem Text im Feld suchen", () => {
  const s = klasse();
  const f = [{ kind: "subject", value: "miete" }];
  s.w.__mcSearchPlaceholder = () => s.ruf.push(["platzhalter"]);
  s.w.__mcSearchSettle = () => s.ruf.push(["ruhe"]);
  s.ich.setSearchFilters(s.w, f);
  assert.equal(s.ich.mailSearchFilters, f);
  assert.equal(s.w.__mcMailSearchPending, null);
  assert.deepEqual(s.ruf, [["nimm", true], ["kapseln"], ["halt", 7], ["suche", "getippt"], ["platzhalter"], ["ruhe"]]);
});

test("Eingrenzung setzen: leer übernimmt keine fremde Liste und lässt deren Eingrenzungen stehen; Text \"\" gilt als Text", () => {
  const s = klasse({ eigen: false });
  s.ich.setSearchFilters(s.w, [], "");
  assert.deepEqual(s.ich.mailSearchFilters, ["vorher"]);
  assert.deepEqual(s.ruf, [["kapseln"], ["halt", 7], ["suche", ""]]);
});

test("Eingrenzung setzen: mit Gleiten zeichnet erst die Bewegung die Kapseln; ohne Feld sucht sie mit leerem Text", () => {
  const s = klasse();
  s.w.__mcSearchGlide = fn => (s.ruf.push(["gleite"]), fn());
  s.w.document.querySelector = () => null;
  s.ich.setSearchFilters(s.w, []);
  assert.deepEqual(s.ruf, [["gleite"], ["kapseln"], ["halt", 7], ["suche", ""]]);
});

test("Vorschläge schließen: Zeilen und Wahl weg, laufende Adressbuchsuche verfällt, ein offenes Menü geht zu", () => {
  const s = klasse();
  s.ich.closeSearchSuggest(s.w); // ohne Menü: nichts zu tun
  for (const state of ["open", "closed"]) {
    let zu = 0;
    const st = (s.w.__mcSearchSuggest = { rows: [1], index: 0, token: 4, cap: -1, reopen: true, panel: { state, hidePopup: () => zu++ } });
    s.ich.closeSearchSuggest(s.w);
    assert.deepEqual(roh([st.rows, st.index, st.token, st.reopen]), [[], -1, 5, false], state);
    assert.deepEqual([zu, !!st.closing], state == "open" ? [1, true] : [0, false], state);
  }
});

test("Vorleser: ohne gewählte Kapsel nennt das Feld die gewählte Zeile; eine Wahl hinter der letzten Kapsel verfällt", () => {
  const s = klasse();
  const zeilen = [{}, {}];
  const st = (s.w.__mcSearchSuggest = { index: 1, cap: 2, panel: { querySelectorAll: () => zeilen } });
  s.caps.push(Object.assign(knoten(), { id: "mc-cap-0" }), Object.assign(knoten(), { id: "mc-cap-1" }));
  s.input.setAttribute("aria-activedescendant", "mc-cap-2");
  s.ich.markSearchCap(s.w);
  assert.equal(st.cap, -1);
  assert.equal(s.input.hasAttribute("aria-activedescendant"), false);
  assert.equal(s.input.ariaActiveDescendantElement, zeilen[1]);
  assert.deepEqual(s.caps.map(c => c.hasAttribute("data-sel")), [false, false]);
});

test("Kapseln messen: in natürlicher Breite, der Text folgt der sichtbaren; gleicher Stand fasst nichts an", () => {
  const s = klasse();
  delete s.ich.renderSearchCaps;
  let filter = [{ kind: "subject", value: "a" }], gezeichnet = 0;
  s.ich.searchFiltersIn = () => filter;
  s.w.__mcSearchMode = "mail3PaneTab";
  s.w.document.createElementNS = () => Object.assign(knoten(), { dataset: {}, append() {} });
  const box = Object.assign(knoten(), { replaceChildren: () => gezeichnet++ });
  // (im schmalen Feld gestaucht auf 50 px, ohne Grenze 120,4 px)
  box.getBoundingClientRect = () => ({ width: box.style.inlineSize == "max-content" ? 120.4 : 50 });
  const weg = box.style.removeProperty;
  box.style.removeProperty = n => (n == "inline-size" && (box.style.inlineSize = ""), weg(n));
  s.bar.shadowRoot.getElementById = () => box;
  s.ich.renderSearchCaps(s.w);
  assert.equal(s.bar.__mcCapsWidth, 121);
  assert.equal(s.bar.style.getPropertyValue("--mc-caps-w"), "50px");
  s.ich.renderSearchCaps(s.w);
  assert.equal(gezeichnet, 1);
  filter = [];
  s.ich.renderSearchCaps(s.w);
  assert.equal(gezeichnet, 2);
  assert.equal(s.bar.__mcCapsWidth, 0);
  assert.equal(s.bar.style.getPropertyValue("--mc-caps-w"), "0px");
});

test("Personen: antwortet das Adressbuch nicht, geht es nach 400 ms mit dem bisher Gefundenen weiter", async () => {
  const { x, C } = klasse();
  let frist = null, ms = 0, melde;
  x.context.setTimeout = (fn, t) => ((frist = fn), (ms = t), 1);
  x.context.clearTimeout = () => {};
  x.context.Ci = { nsIAutoCompleteResult: { RESULT_NOMATCH_ONGOING: 1, RESULT_SUCCESS_ONGOING: 2 }, nsIAbAutoCompleteResult: class {}, nsIAutoCompleteSearch: {} };
  x.context.Cc = { "@mozilla.org/autocomplete/search;1?name=addrbook": { createInstance: () => ({ startSearch: (_t, _p, _r, l) => (melde = l) }) } };
  vm.runInContext("MailServices", x.context).headerParser = { makeFromDisplayAddress: email => [{ name: "", email }] };
  const p = C.prototype.searchPersons.call({}, "ad");
  melde.onSearchResult(null, { matchCount: 1, searchResult: 2, getValueAt: () => "ada@example.org" });
  await warte();
  assert.equal(ms, 400);
  frist();
  assert.deepEqual(roh(await p), [{ name: "", address: "ada@example.org", card: "" }]);
});
