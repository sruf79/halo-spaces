// Mail-Suche: gesucht und gewählt wird nur dort, wo der Nutzer es wollte – Getipptes gehört zu seinem Mail-Tab, „Recent
// Mail“ am Kontakt wählt genau die angeklickte Mail, eine beendete Suche öffnet sich nicht wieder
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const QUELLE = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");

// innerer Abschnitt von implementation.js (unverändert) von „ab“ bis vor „bis“; beide müssen genau einmal vorkommen
function abschnitt(ab, bis) {
  const teile = QUELLE.split(ab);
  assert.equal(teile.length, 2, `Anfang nicht eindeutig: ${ab}`);
  const ende = teile[1].indexOf(bis);
  assert.ok(ende > 0, `Ende fehlt: ${bis}`);
  return ab + teile[1].slice(0, ende);
}

// Uhr von Hand: vor(ms) führt Fälliges der Reihe nach aus
function uhr() {
  let jetzt = 0, nr = 0;
  const offen = new Map();
  return {
    now: () => jetzt,
    setTimeout: (fn, ms) => (offen.set(++nr, { fn, um: jetzt + ms }), nr),
    clearTimeout: id => offen.delete(id),
    offen: () => offen.size,
    vor(ms) {
      const ziel = jetzt + ms;
      for (;;) {
        const [id, t] = [...offen].filter(([, x]) => x.um <= ziel).sort((a, b) => a[1].um - b[1].um)[0] || [];
        if (!t) {
          break;
        }
        offen.delete(id);
        jetzt = t.um;
        t.fn();
      }
      jetzt = ziel;
    },
  };
}

// ---- Suchfeld oben: zwei Mail-Tabs (A, B) in einem Fenster ----

function suchfeld() {
  const { context } = lade();
  const zeit = uhr();
  const gesucht = [], gemerkt = [], horcher = {};
  const tab = id => ({ mode: { name: "mail3PaneTab" }, a3: { id, browsingContext: { id } }, browser: { contentWindow: {} } });
  const a = tab("A"), b = tab("B");
  const tabmail = { currentTabInfo: a, get currentAbout3Pane() { return this.currentTabInfo.a3; } };
  const feld = { value: "" };
  const melde = (type, detail) => horcher[type]({ type, detail, target: bar, stopImmediatePropagation() {}, preventDefault() {} });
  const bar = {
    localName: "global-search-bar", get value() { return feld.value; }, querySelector: () => null, reset() {},
    // wie Thunderbird: setzt das Feld und meldet den Begriff nur, wenn er sich ändert
    overrideSearchTerm(text) {
      if (feld.value != text) {
        feld.value = text;
        melde("autocomplete", text);
      }
    },
  };
  const content = { addEventListener: (type, fn) => (horcher[type] = fn), removeEventListener() {} };
  const w = {
    setTimeout: zeit.setTimeout, clearTimeout: zeit.clearTimeout, addEventListener() {},
    document: { getElementById: id => ({ tabmail, unifiedToolbarContent: content })[id] || null, querySelector: () => bar },
  };
  const diese = {
    restorers: [], mailSearchTerm: "", ownsSearch: () => false, searchBase: () => null, isUnifiedFolder: () => true,
    closeSearchSuggest() {}, renderSearchCaps() {}, searchFieldInput: () => feld, rememberSearch: t => gemerkt.push(t),
    mailSearch: (_w, text) => gesucht.push([tabmail.currentTabInfo.a3.id, text]),
  };
  const bau = vm.runInContext(`(function (w) { ${abschnitt("const SEARCH_TARGETS = {", "// Vorschläge der Suche oben (nur noch im Chat)")}
    return { syncSearchForTab, hookSearchForwarding }; })`, context).call(diese, w);
  bau.hookSearchForwarding();
  bau.syncSearchForTab("mail3PaneTab");
  return {
    a, b, zeit, gesucht, gemerkt, feld, melde,
    tippe(text) {
      feld.value = text;
      horcher.input({ target: bar });
    },
    wechsle(ziel) {
      tabmail.currentTabInfo = ziel;
      bau.syncSearchForTab("mail3PaneTab");
    },
  };
}

test("Suchfeld: Tippen sucht einmal nach 250 ms mit dem letzten Text, Eingabetaste und leeres Feld sofort und nur einmal", () => {
  const s = suchfeld();
  s.tippe("rech");
  s.melde("autocomplete", "rech");
  s.zeit.vor(200);
  s.tippe("rechnung");
  s.melde("autocomplete", "rechnung");
  s.zeit.vor(249);
  assert.deepEqual(s.gesucht, []);
  s.zeit.vor(1);
  assert.deepEqual(s.gesucht, [["A", "rechnung"]]);
  s.tippe("mai");
  s.melde("autocomplete", "mai");
  s.melde("search", "mai");
  s.zeit.vor(1000);
  assert.deepEqual(s.gesucht.slice(1), [["A", "mai"]]);
  assert.deepEqual(s.gemerkt, ["mai"]);
  s.tippe("");
  s.melde("autocomplete", "");
  assert.deepEqual(s.gesucht.slice(2), [["A", ""]]);
});

test("Suchfeld: in Tab A getippt und gewechselt – Tab B sucht nicht danach, zurück in A wird es genau einmal nachgeholt", () => {
  const s = suchfeld();
  s.tippe("rechnung");
  s.melde("autocomplete", "rechnung");
  s.wechsle(s.b);
  s.zeit.vor(1000);
  assert.deepEqual(s.gesucht.filter(([, t]) => t), []);
  s.wechsle(s.a);
  assert.equal(s.feld.value, "rechnung");
  s.zeit.vor(1000);
  assert.deepEqual(s.gesucht.filter(([, t]) => t), [["A", "rechnung"]]);
});

test("Suchfeld: meldet Thunderbird den Begriff aus Tab A erst in Tab B, sucht B nicht; dort selbst Getipptes schon", () => {
  const s = suchfeld();
  s.tippe("rechnung");
  s.wechsle(s.b);
  s.melde("autocomplete", "rechnung");
  s.zeit.vor(1000);
  assert.deepEqual(s.gesucht.filter(([, t]) => t), []);
  s.tippe("angebot");
  s.melde("autocomplete", "angebot");
  s.zeit.vor(1000);
  assert.deepEqual(s.gesucht.filter(([, t]) => t), [["B", "angebot"]]);
});

// ---- „Recent Mail“ am Kontakt: die angeklickte Mail in den Treffern wählen ----

function kontaktmail() {
  const { context } = lade();
  const zeit = uhr();
  const treffer = [];
  const a3 = { gFolder: "suche", gDBView: { findIndexOfMsgHdr: h => treffer.indexOf(h) }, threadTree: { selectedIndex: -1 } };
  const diese = { isSearchFolder: f => f == "suche", searchRun: { stage: "index" }, mailSearchTerm: "" };
  const w = { setTimeout: zeit.setTimeout, clearTimeout: zeit.clearTimeout, document: { getElementById: () => ({ currentAbout3Pane: a3 }) } };
  const selectLater = vm.runInContext(`(function (w, Date) { ${abschnitt("const selectLater = mail => {", "const render = (card, mails) => {")}
    return selectLater; })`, context).call(diese, w, { now: zeit.now });
  return { zeit, treffer, a3, diese, selectLater, gewaehlt: () => treffer[a3.threadTree.selectedIndex] };
}

test("Kontakt, „Recent Mail“: gewählt wird genau die angeklickte Mail, nicht in der vorigen Ansicht und nie eine andere", () => {
  const k = kontaktmail();
  k.treffer.push("fremd", "ziel");
  k.selectLater({ hdr: "ziel" });
  k.zeit.vor(1000);
  assert.equal(k.gewaehlt(), undefined); // der Index antwortet noch: die alte Ansicht bleibt unberührt
  k.diese.searchRun.stage = "body";
  k.zeit.vor(200);
  assert.equal(k.gewaehlt(), "ziel");
  assert.equal(k.zeit.offen(), 0);
  const ohne = kontaktmail();
  ohne.diese.searchRun = null;
  ohne.treffer.push("fremd");
  ohne.selectLater({ hdr: "ziel" });
  ohne.zeit.vor(9000);
  assert.equal(ohne.gewaehlt(), undefined);
  assert.equal(ohne.zeit.offen(), 0); // nach 8 s wird nicht weiter gewartet
});

test("Kontakt, „Recent Mail“: wählt der Nutzer inzwischen selbst eine andere Mail, springt die Auswahl nicht mehr weg", () => {
  const k = kontaktmail();
  k.diese.searchRun.stage = "body";
  k.treffer.push("andere");
  k.selectLater({ hdr: "ziel" });
  k.zeit.vor(400);
  k.a3.threadTree.selectedIndex = 0; // Klick des Nutzers, der nächste Befehl gilt dieser Mail
  k.treffer.push("ziel");
  k.zeit.vor(1000);
  assert.equal(k.gewaehlt(), "andere");
});

test("Kontakt, „Recent Mail“: zwei Mails kurz nacheinander angeklickt – gewählt wird die zweite, die erste nie", () => {
  const k = kontaktmail();
  k.diese.searchRun.stage = "body";
  k.selectLater({ hdr: "erste" });
  k.zeit.vor(100);
  k.selectLater({ hdr: "zweite" });
  k.treffer.push("erste");
  k.zeit.vor(500);
  assert.equal(k.gewaehlt(), undefined);
  k.treffer.push("zweite");
  k.zeit.vor(200);
  assert.equal(k.gewaehlt(), "zweite");
  assert.equal(k.zeit.offen(), 0);
});

// ---- erste Suche überhaupt: die Zeile des frisch angelegten Suchordners fehlt noch ----

function ersteSuche(term) {
  const { context } = lade();
  const zeit = uhr();
  const e = Object.create(vm.runInContext("CardEnhancer", context).prototype);
  context.ChromeUtils.importESModule = () => ({ VirtualFolderHelper: { wrapVirtualFolder: () => ({ searchFolders: [], cleanUpMessageDatabase() {} }) } });
  context.MailServices = { accounts: { saveVirtualFolders() {} } };
  const gezeigt = [];
  const a3 = { gFolder: { URI: "eingang" }, document: { documentElement: { setAttribute() {}, removeAttribute() {} } }, displayFolder: u => gezeigt.push(u) };
  Object.assign(e, {
    isSearchFolder: f => f?.URI == "suche", searchBase: () => null, searchScope: () => [], searchTerms: () => [], clearSearchSelection() {},
    updateListHeader() {}, mailSearchTerm: term, mailSearchFilters: term ? [] : [{ kind: "subject", value: "rechnung" }],
  });
  e.startMailSearchIn({ setTimeout: zeit.setTimeout }, a3, { URI: "suche" }, { term, created: 0 }, null);
  return { e, a3, zeit, gezeigt };
}

test("Erste Suche mit Text: nach dem Leeren innerhalb von 300 ms bleibt der Ordner, sonst folgt der zweite Versuch", () => {
  const s = ersteSuche("rechnung");
  s.e.endSearch({}, s.a3);
  s.zeit.vor(300);
  assert.deepEqual(s.gezeigt, ["suche"]);
  for (const term of ["rechnung", ""]) {
    const weiter = ersteSuche(term);
    weiter.zeit.vor(300);
    assert.deepEqual(weiter.gezeigt, ["suche", "suche"]);
  }
});

test("Erste Suche nur mit Kapsel: nach dem Leeren innerhalb von 300 ms öffnet sich der Suchordner nicht wieder", () => {
  const s = ersteSuche("");
  s.e.endSearch({}, s.a3);
  s.zeit.vor(300);
  assert.deepEqual(s.gezeigt, ["suche"]);
});
