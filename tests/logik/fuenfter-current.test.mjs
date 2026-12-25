// Fünfter Bereich (Webseite, Erweiterung): „current“ steht am fünften Knopf im selben Schritt wie Thunderbirds Wechsel,
// nicht erst einen Moment später (Board …U9br8). Sonst sieht der Beobachter der Glasröhre dazwischen keinen aktiven Knopf
// und der Lauf der Lichtlinie entfällt. Hier: Hauptfenster als Attrappe, Zeitgeber werden nicht abgearbeitet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const knopf = id => {
  const klassen = new Set();
  return {
    id, style: { setProperty() {}, removeProperty() {} }, title: "", klassen,
    classList: {
      contains: k => klassen.has(k), add: k => klassen.add(k), remove: k => klassen.delete(k),
      toggle(k, an) { (an ?? !klassen.has(k)) ? klassen.add(k) : klassen.delete(k); return klassen.has(k); },
    },
    setAttribute() {}, removeAttribute() {}, querySelector: () => null,
  };
};

// Fenster mit Mail-Knopf (aktiv), fünftem Knopf und Tab-Verwaltung; Thunderbirds Wechsel: dem alten Knopf „current“ weg,
// neuer Tab, dann die Tab-Wächter in der Reihenfolge der Anmeldung (Thunderbird zuerst)
function fenster(modus) {
  const { context, prefs, FifthSpace } = lade({ prefs: { "extensions.mailcards.fifthSpace": modus, "extensions.mailcards.fifthSpaceUrl": "https://wetter.example.org/" } });
  context.Services.io.newURI = u => {
    const x = new URL(u);
    return { host: x.host, scheme: x.protocol.slice(0, -1), spec: x.href };
  };
  const mail = knopf("mailButton"), chat = knopf("chatButton");
  mail.classList.add("current");
  const root = { setAttribute() {}, removeAttribute() {}, toggleAttribute() {}, style: { setProperty() {}, removeProperty() {} } };
  const tabs = [{ mode: { name: "mail3PaneTab" } }];
  const wacht = [];
  const tm = {
    tabInfo: tabs, currentTabInfo: tabs[0], registerTabMonitor: m => wacht.push(m), unregisterTabMonitor() {},
    closeTab() {}, openTab(art, par) {
      const tab = { mode: { name: art }, browser: { currentURI: { host: "" } } };
      tabs.push(tab);
      umschalten(tab);
      return tab;
    },
  };
  const umschalten = tab => {
    mail.classList.remove("current");
    chat.classList.remove("current");
    tm.currentTabInfo = tab;
    wacht.forEach(m => m.onTabSwitched?.());
  };
  tm.switchToTab = umschalten;
  const raum = { tabInSpace: tab => tab.__raum === true };
  const leiste = { addEventListener() {} };
  const d = {
    documentElement: root, addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [],
    getElementById: id => ({ chatButton: chat, tabmail: tm, spacesToolbar: leiste })[id] || null,
    createElementNS: () => knopf("x"),
  };
  const zeit = [];
  const w = {
    document: d, closed: false, setTimeout: f => zeit.push(f), clearTimeout() {}, addEventListener() {}, removeEventListener() {},
    MutationObserver: class { observe() {} disconnect() {} }, matchMedia: () => ({ addEventListener() {}, removeEventListener() {} }),
    gSpacesToolbar: { currentSpace: null, spaces: modus == "addon" ? [{ name: "erw", isExtensionSpace: true, button: Object.assign(knopf("erw"), { title: "Erw" }), tabInSpace: raum.tabInSpace }] : [] },
  };
  if (modus == "addon") {
    prefs.set("extensions.mailcards.fifthSpaceAddon", "erw");
  }
  FifthSpace.attach(w, []);
  return { FifthSpace, w, tm, mail, chat, tabs, umschalten, zeit };
}

const jemand = f => f.mail.classList.contains("current") || f.chat.classList.contains("current");

test("Webseite, Tab schon offen: nach dem Wechsel im selben Schritt „current“ am fünften Knopf (kein Zwischenstand ohne aktiven Knopf)", () => {
  const f = fenster("web");
  const tab = { mode: { name: "contentTab" }, browser: { currentURI: { host: "wetter.example.org" } }, __mcFifth: true };
  f.tabs.push(tab);
  f.umschalten(tab);
  assert.equal(f.zeit.length, 1, "sync ist weiter verzögert");
  assert.ok(f.chat.classList.contains("current"));
  assert.ok(jemand(f));
});

test("Webseite, erstes Öffnen: nach open() hat der fünfte Knopf „current“", () => {
  const f = fenster("web");
  f.FifthSpace.open(f.w, { mode: "web", url: "https://wetter.example.org/", title: "wetter.example.org" });
  assert.equal(f.tabs.length, 2);
  assert.ok(f.chat.classList.contains("current"));
  assert.ok(jemand(f));
});

test("Webseite → Mail: fünfter Knopf verliert „current“ im selben Schritt", () => {
  const f = fenster("web");
  const tab = { mode: { name: "contentTab" }, browser: { currentURI: { host: "wetter.example.org" } }, __mcFifth: true };
  f.tabs.push(tab);
  f.umschalten(tab);
  f.umschalten(f.tabs[0]);
  assert.ok(!f.chat.classList.contains("current"));
});

test("Tab ohne Bereich (andere Webseite): fünfter Knopf bleibt ohne „current“", () => {
  const f = fenster("web");
  const tab = { mode: { name: "contentTab" }, browser: { currentURI: { host: "anderswo.example.com" } } };
  f.tabs.push(tab);
  f.umschalten(tab);
  assert.ok(!jemand(f));
});

test("Erweiterung: Tab des Bereichs bekommt „current“ am fünften Knopf im selben Schritt", () => {
  const f = fenster("addon");
  const tab = { mode: { name: "contentTab" }, browser: { currentURI: { host: "" } }, __raum: true };
  f.tabs.push(tab);
  f.umschalten(tab);
  assert.ok(f.chat.classList.contains("current"));
});
