// Add-on-Verwaltung: eine Liste statt „Enabled“ und „Disabled“, Themes als
// Kacheln. Die Attrappe bildet Thunderbirds addon-list und addon-card nach
// (setSections, createSectionHeading, renderSection, insertCardInto, updateMessage)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { hookAddonList, restoreAddonList, themeColors, enableThemeTile, THEME_TILE_EVENTS, context } = lade();

function fenster() {
  class List {
    constructor(type) {
      this.type = type;
      this.attrs = new Set();
      this.ownerDocument = { createDocumentFragment: () => "leer" };
    }
    toggleAttribute(name, on) {
      this.attrs[on ? "add" : "delete"](name);
    }
    hasAttribute(name) {
      return this.attrs.has(name);
    }
    setSections(sections) {
      this.sections = sections;
    }
    createSectionHeading(index) {
      return `Überschrift ${index}`;
    }
    renderSection() {
      return "Abschnitt";
    }
    insertCardInto() {}
  }
  class Card {
    updateMessage() {
      this.gesehen = [...this.klassen];
      if (this.wirft) {
        throw new Error("Meldung");
      }
    }
  }
  const listener = new Set();
  const win = {
    closed: false,
    customElements: {
      whenDefined: () => Promise.resolve(),
      get: name => ({ "addon-list": List, "addon-card": Card })[name],
    },
    document: {
      addEventListener: type => listener.add(type),
      removeEventListener: type => listener.delete(type),
      querySelectorAll: () => [],
    },
  };
  return { win, List, Card, listener };
}

const abschnitte = type => [
  { headingId: "an", sectionClass: `${type}-enabled-section`, filterFn: a => !a.hidden && a.isActive },
  { headingId: "aus", sectionClass: `${type}-disabled-section`, filterFn: a => !a.hidden && !a.isActive },
];

async function eingehaengt() {
  // schwache Verweise gibt es in der Attrappe nicht
  context.Cu.getWeakReference = ziel => ({ get: () => ziel });
  const f = fenster();
  hookAddonList(f.win);
  await new Promise(resolve => setTimeout(resolve, 0));
  return f;
}

test("Add-on-Liste: an und aus stehen in einem Abschnitt ohne Überschrift, Verborgenes bleibt draußen", async () => {
  const { List } = await eingehaengt();
  const list = new List("extension");
  list.setSections(abschnitte("extension"));
  assert.equal(list.sections.length, 1);
  assert.equal(list.sections[0].sectionClass, undefined);
  const drin = a => !!list.sections[0].filterFn(a);
  assert.equal(drin({ isActive: true }), true);
  assert.equal(drin({ isActive: false }), true);
  assert.equal(drin({ isActive: true, hidden: true }), false);
  assert.equal(drin({ isActive: false, hidden: true }), false);
  assert.equal(list.createSectionHeading(0), "leer");
  assert.equal(list.hasAttribute("mc-one"), true);
  assert.equal(list.hasAttribute("mc-tiles"), false, "Kacheln nur bei Themes");
  restoreAddonList();
});

test("Add-on-Liste: Themes bekommen Kacheln, unbekannte Gliederungen bleiben, wie Thunderbird sie baut", async () => {
  const { List } = await eingehaengt();
  const themes = new List("theme");
  themes.setSections(abschnitte("theme"));
  assert.equal(themes.hasAttribute("mc-tiles"), true);

  const andere = [{ sectionClass: "recent", filterFn: () => true }, { sectionClass: "available", filterFn: () => true }];
  themes.setSections(andere);
  assert.equal(themes.sections, andere);
  assert.equal(themes.hasAttribute("mc-one"), false);
  assert.equal(themes.hasAttribute("mc-tiles"), false);
  assert.equal(themes.createSectionHeading(1), "Überschrift 1");
  assert.equal(themes.renderSection([], 0), "Abschnitt");
  restoreAddonList();
});

test("Add-on-Liste: der Abschnitt trägt „disabled“ nur während der Abfrage eines ausgeschalteten Add-ons, auch nach einem Fehler", async () => {
  const { Card } = await eingehaengt();
  const klassen = new Set();
  const section = { classList: klassen };
  klassen.remove = name => klassen.delete(name);
  const karte = (isActive, mehr = {}) => Object.assign(new Card(), {
    klassen, expanded: false, addon: { type: "extension", isActive }, closest: () => section, ...mehr });
  const aus = karte(false);
  aus.updateMessage();
  assert.deepEqual(aus.gesehen, ["extension-disabled-section"]);
  assert.equal(klassen.size, 0);
  const an = karte(true);
  an.updateMessage();
  assert.deepEqual(an.gesehen, []);
  const detail = karte(false, { expanded: true });
  detail.updateMessage();
  assert.deepEqual(detail.gesehen, []);
  assert.throws(() => karte(false, { wirft: true }).updateMessage(), /Meldung/);
  assert.equal(klassen.size, 0);
  restoreAddonList();
});

test("Add-on-Liste: zweimal einhängen verschachtelt nicht, Zurücknehmen stellt Thunderbirds Methoden und Ereignisse wieder her", async () => {
  const f = fenster();
  context.Cu.getWeakReference = ziel => ({ get: () => ziel });
  const namen = ["setSections", "createSectionHeading", "renderSection", "insertCardInto"];
  const vorher = namen.map(n => f.List.prototype[n]);
  const meldung = f.Card.prototype.updateMessage;
  hookAddonList(f.win);
  hookAddonList(f.win);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.notEqual(f.List.prototype.setSections, vorher[0]);
  assert.deepEqual([...f.listener].sort(), Object.keys(THEME_TILE_EVENTS).sort());
  restoreAddonList();
  namen.forEach((n, i) => assert.equal(f.List.prototype[n], vorher[i], n));
  assert.equal(f.Card.prototype.updateMessage, meldung);
  assert.equal(f.listener.size, 0);
  assert.equal("__mcOne" in f.List.prototype, false);
});

// Farben eines Themes: was am leeren Vorschaufenster ankommt
function farben(manifest, dark = false) {
  context.NetUtil = {
    newChannel: () => ({ open: () => ({ available: () => 1, close() {} }) }),
    readInputStreamToString: () => JSON.stringify(manifest),
  };
  const gesetzt = {};
  const win = {
    matchMedia: () => ({ matches: dark }),
    CSS: { supports: (_, wert) => /^(#[0-9a-f]{3,8}|[a-z]+|rgb\(\d+,\d+,\d+\))$/i.test(wert) },
  };
  themeColors(win, { getResourceURI: () => "manifest.json" }, { style: { setProperty: (k, v) => (gesetzt[k] = v) } });
  return gesetzt;
}

test("Theme-Kachel: Farben als Text und als Zahlenliste, dunkles Theme nur im Dunkeln, Fremdes bleibt draußen", () => {
  const hell = { frame: "#112233", toolbar: [1, 2, 3] };
  assert.deepEqual(farben({ theme: { colors: hell } }), { "--mc-frame": "#112233", "--mc-toolbar": "rgb(1,2,3)" });
  assert.deepEqual(farben({ theme: { colors: { frame: [1, 2, 3, 0.5] } } }), { "--mc-frame": "rgb(1,2,3)" });
  const beide = { theme: { colors: { frame: "white" } }, dark_theme: { colors: { frame: "black" } } };
  assert.deepEqual(farben(beide), { "--mc-frame": "white" });
  assert.deepEqual(farben(beide, true), { "--mc-frame": "black" });
  assert.deepEqual(farben({ theme: { colors: { frame: "white" } } }, true), { "--mc-frame": "white" });
  assert.deepEqual(farben({ theme: { colors: { frame: "url(http://x)", toolbar: null } } }), {});
  assert.deepEqual(farben({}), {});
});

test("Theme-Kachel: ein Klick schaltet nur ein nicht gewähltes Theme ein", () => {
  let klicks = 0;
  const karte = isActive => ({ addon: { isActive }, card: { querySelector: () => ({ click: () => klicks++ }) } });
  enableThemeTile(karte(true));
  assert.equal(klicks, 0);
  enableThemeTile(karte(false));
  assert.equal(klicks, 1);
  enableThemeTile({ addon: { isActive: false }, card: { querySelector: () => null } });
  assert.equal(klicks, 1);
});
