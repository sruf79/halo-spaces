// Symbolleisten: Anordnung füllen, Merker beim Speichern und „Zurücksetzen“ im Anpassen-Fenster (api/oberflaeche.js
// haloToolbar, fillToolbarDefaults, applyToolbarOnce, hookToolbarSave, hookToolbarReset) – Verhalten, nicht Quelltext
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const EXT = "ext-";
const STYLE = "toolbar.unifiedtoolbar.buttonstyle";
const GEWAEHLT = "extensions.mailcards.toolbarChosen";
const TB = {
  mail: ["spacer", "search-bar", "spacer"], addressbook: ["spacer", "search-bar", "spacer"], calendar: ["spacer", "search-bar", "spacer"],
  tasks: ["spacer", "search-bar", "spacer"], chat: ["spacer", "search-bar", "spacer"], settings: ["spacer", "search-bar", "spacer"],
};
const klar = x => JSON.parse(JSON.stringify(x));

// state: gespeicherte Anordnung; addons: Knöpfe anderer Add-ons in Thunderbirds Standard je Bereich
function aufbau({ state = {}, addons = {}, prefs = {} } = {}) {
  const x = lade({ prefs });
  const gespeichert = [];
  const hoerer = new Map();
  x.context.ChromeUtils.importESModule = url => url.includes("CustomizationState")
    ? { getState: () => state, storeState: s => { state = klar(s); gespeichert.push(state); } }
    : { EXTENSION_PREFIX: EXT, getDefaultItemIdsForSpace: space => [...TB[space], ...(addons[space] || [])] };
  Object.assign(x.context.Services.obs, { addObserver: (fn, thema) => hoerer.set(thema, fn), removeObserver: (fn, thema) => hoerer.get(thema) == fn && hoerer.delete(thema) });
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), { restorers: [], updateStandalone() {} });
  const [apple, alt, altAb, bereiche, pref] = ["APPLE_TOOLBAR", "OLD_MAIL_TOOLBAR", "OLD_ADDRESSBOOK_TOOLBAR", "SPACE_TOOLBARS", "TOOLBAR_PREF"]
    .map(n => klar(vm.runInContext(n, x.context)));
  return { ...x, ich, gespeichert, hoerer, stand: () => klar(state), apple, alt, altAb, bereiche, pref };
}

test("Symbolleiste: halo.spaces-Anordnung je Bereich, Knöpfe anderer Add-ons am Ende, unbekannter Bereich keine", () => {
  const { ich, apple, bereiche } = aufbau({ addons: { mail: ["ext-a"], chat: ["ext-b"] } });
  assert.deepEqual(klar(ich.haloToolbar("mail")), [...apple, "ext-a"]);
  assert.deepEqual(klar(ich.haloToolbar("calendar")), bereiche.calendar);
  assert.deepEqual(klar(ich.haloToolbar("chat")), [...bereiche.chat, "ext-b"]);
  assert.equal(ich.haloToolbar("default"), null);
});

test("Symbolleiste: beim ersten Start alle Bereiche gefüllt; ein zweiter Lauf ändert und speichert nichts", () => {
  const { ich, apple, bereiche, stand, gespeichert } = aufbau();
  ich.fillToolbarDefaults();
  assert.deepEqual(stand(), { mail: apple, ...bereiche });
  ich.fillToolbarDefaults();
  assert.equal(gespeichert.length, 1);
});

test("Symbolleiste: eigene Anordnungen bleiben, auch eine leere und eine nur anders gereihte", () => {
  const eigene = { mail: ["reply", "search-bar"], calendar: [], chat: ["search-bar", "spacer", "spacer"] };
  const { ich, stand, bereiche } = aufbau({ state: eigene });
  ich.fillToolbarDefaults();
  assert.deepEqual(stand(), { ...bereiche, ...eigene });
});

test("Symbolleiste: Thunderbirds Standard samt Add-on-Knopf gilt nicht als eigene Anordnung, der Knopf bleibt genau einmal", () => {
  const { ich, stand, apple, bereiche } = aufbau({
    state: { mail: [...TB.mail, "ext-a", "ext-alt"], tasks: ["ext-c", ...TB.tasks] }, addons: { mail: ["ext-a"] },
  });
  ich.fillToolbarDefaults();
  assert.deepEqual(stand().mail, [...apple, "ext-a", "ext-alt"]);
  assert.deepEqual(stand().tasks, [...bereiche.tasks, "ext-c"]);
});

test("Symbolleiste: bewusst gewählter Thunderbird-Standard bleibt, die übrigen Bereiche werden gefüllt", () => {
  const { ich, stand, apple } = aufbau({ state: { chat: TB.chat }, prefs: { [GEWAEHLT]: "chat,settings" } });
  ich.fillToolbarDefaults();
  assert.deepEqual(stand().chat, TB.chat);
  assert.equal(stand().settings, undefined);
  assert.deepEqual(stand().mail, apple);
});

test("Symbolleiste: frühere halo.spaces-Vorgaben werden ersetzt, mit eigenen Knöpfen dahinter nicht", () => {
  const a = aufbau();
  const b = aufbau({ state: { mail: [...a.alt, "ext-a"], addressbook: [...a.altAb, "ext-b"] } });
  b.ich.fillToolbarDefaults();
  assert.deepEqual(b.stand().mail, [...a.apple, "ext-a"]);
  assert.deepEqual(b.stand().addressbook, [...a.bereiche.addressbook, "ext-b"]);
  const eigen = { mail: [...a.alt, "print"], addressbook: [...a.altAb, "spacer"] };
  const c = aufbau({ state: eigen });
  c.ich.fillToolbarDefaults();
  assert.deepEqual(c.stand().mail, eigen.mail);
  assert.deepEqual(c.stand().addressbook, eigen.addressbook);
});

test("Symbolleiste: „nur Symbole“ einmal und nur ohne eigene Mail-Anordnung", () => {
  const neu = aufbau();
  neu.ich.applyToolbarOnce();
  assert.equal(neu.prefs.get(STYLE), 2);
  assert.equal(neu.prefs.get(neu.pref), true);
  const eigen = aufbau({ state: { mail: ["reply"] } });
  eigen.ich.applyToolbarOnce();
  assert.equal(eigen.prefs.has(STYLE), false);
  assert.equal(eigen.prefs.get(eigen.pref), true);
  const spaeter = aufbau({ prefs: { [neu.pref]: true, [STYLE]: 0 } });
  spaeter.ich.applyToolbarOnce();
  assert.equal(spaeter.prefs.get(STYLE), 0);
});

test("Symbolleiste: ändert Thunderbird den Stand, wird wieder gefüllt und neu gemessen; Abschalten meldet den Hörer ab", () => {
  const { ich, context, hoerer, gespeichert } = aufbau();
  const fristen = [];
  let gemessen = 0, kopf = 0;
  context.Services.wm.getMostRecentWindow = () => ({ setTimeout: (fn, ms) => { fristen.push(ms); fn(); } });
  ich.offsetUpdaters = new Set([() => gemessen++]);
  ich.updateStandalone = () => kopf++;
  ich.applyToolbarOnce();
  assert.equal(gespeichert.length, 1);
  hoerer.get("unified-toolbar-state-change")();
  assert.equal(gespeichert.length, 1); // schon gefüllt: kein Speichern, sonst liefe die Meldung im Kreis
  assert.deepEqual([fristen, gemessen, kopf], [[50, 400], 2, 1]);
  ich.restorers.forEach(fn => fn());
  assert.equal(hoerer.size, 0);
});

// Anpassen-Fenster: Formular mit Seiten je Bereich
function formular(seiten) {
  const hoerer = [];
  const form = { addEventListener: (art, fn, einfangen) => hoerer.push({ art, fn, einfangen }) };
  const cust = { querySelector: s => (s == "form" ? form : null), querySelectorAll: () => seiten };
  return { hoerer, pane: { closest: () => cust } };
}
const seite = (space, standard) => ({ getAttribute: () => space, matchesDefaultState: standard });

test("Anpassen: Speichern merkt Bereiche im Standard vor Thunderbirds Speichern, der Hörer hängt nur einmal", () => {
  const { ich, prefs } = aufbau({ prefs: { [GEWAEHLT]: "mail,tasks" } });
  const seiten = [seite("mail", false), seite("chat", true)];
  const { hoerer, pane } = formular(seiten);
  ich.hookToolbarSave(pane);
  ich.hookToolbarSave(pane);
  assert.deepEqual(hoerer.map(h => [h.art, h.einfangen]), [["submit", true]]);
  assert.equal(prefs.get(GEWAEHLT), "mail,tasks"); // erst beim Speichern
  hoerer[0].fn();
  assert.equal(prefs.get(GEWAEHLT), "tasks,chat");
  ich.hookToolbarSave({ closest: () => null }); // Seite außerhalb des Fensters: nichts
});

// Fenster mit Thunderbirds Klasse der Anpassen-Seite
function anpassen({ definiert = Promise.resolve() } = {}) {
  const a = aufbau();
  const ablauf = [], spaeter = [], aufraeumer = [];
  class Pane {
    reset() { ablauf.push("tb"); }
    initialize(x) { ablauf.push(`init ${x}`); return "ok"; }
  }
  const { reset, initialize } = Pane.prototype;
  const top = {
    customElements: { whenDefined: () => definiert, get: () => Pane },
    Event: class { constructor(art) { this.type = art; } },
    setTimeout: fn => spaeter.push(fn),
    document: { querySelectorAll: () => [] },
  };
  a.ich.addWinRestorer = (w, fn) => aufraeumer.push(fn);
  return { ...a, Pane, reset, initialize, top, ablauf, spaeter, aufraeumer };
}

test("Anpassen: „Zurücksetzen“ zeigt nach Thunderbirds Zurücksetzen die halo.spaces-Anordnung und danach „nur Symbole“", async () => {
  const a = anpassen();
  a.ich.hookToolbarReset(a.top);
  await Promise.resolve();
  const wahl = { value: "icons-beside-text", dispatchEvent: e => a.ablauf.push(e.type) };
  const ziele = [];
  const p = new a.Pane();
  Object.assign(p, {
    getAttribute: () => "calendar", closest: () => ({ querySelector: () => wahl }),
    shadowRoot: { querySelectorAll: () => [1, 2, 3].map(() => ({ setItems: ids => { a.ablauf.push("halo"); ziele.push(klar(ids)); } })) },
  });
  p.reset();
  assert.deepEqual(a.ablauf, ["tb", "halo", "halo", "halo"]);
  assert.deepEqual(ziele[0], a.bereiche.calendar);
  assert.equal(wahl.value, "icons-beside-text"); // das Formular setzt seine Auswahl erst noch zurück
  a.spaeter.forEach(fn => fn());
  assert.equal(wahl.value, "icons-only");
  assert.equal(a.ablauf.at(-1), "change");
});

test("Anpassen: jedes Öffnen behält Thunderbirds Ergebnis und hängt das Speichern ein, Abschalten stellt beides her", async () => {
  const a = anpassen();
  a.ich.hookToolbarReset(a.top);
  a.ich.hookToolbarReset(a.top);
  await Promise.resolve();
  assert.equal(a.aufraeumer.length, 1);
  let gesehen = 0;
  a.ich.hookToolbarSave = () => gesehen++;
  assert.equal(new a.Pane().initialize(7), "ok");
  assert.deepEqual([a.ablauf, gesehen], [["init 7"], 1]);
  a.aufraeumer[0]();
  assert.equal(a.Pane.prototype.reset, a.reset);
  assert.equal(a.Pane.prototype.initialize, a.initialize);
  assert.equal("__mcReset" in a.Pane.prototype, false);
  assert.equal("__mcResetHook" in a.top, false);
});

test("Anpassen: vor dem ersten Öffnen abgeschaltet hängt später nichts mehr ein", async () => {
  let fertig;
  const a = anpassen({ definiert: new Promise(r => (fertig = r)) });
  a.ich.hookToolbarReset(a.top);
  a.aufraeumer[0]();
  fertig();
  await new Promise(r => setImmediate(r));
  assert.equal(a.Pane.prototype.reset, a.reset);
  assert.equal(a.Pane.prototype.initialize, a.initialize);
});
