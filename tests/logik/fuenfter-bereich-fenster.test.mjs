// Fünfter Bereich im Hauptfenster (FifthSpace.attach/open), Zurück aus einer Add-on-Seite (AddonWeb.hook/back) und die
// Kachel „Einstellungen“ mit Update (UpdateNote.hook) – bereiche.js mit nachgebautem Fenster und Tabs
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { el, fenster } from "./minidom.mjs";

const PREF = "extensions.mailcards.fifthSpace", URLP = "extensions.mailcards.fifthSpaceUrl", ADDON = "extensions.mailcards.fifthSpaceAddon";
const A = "https://www.a.example.org/", B = "https://b.example.org/";
const uri = spec => {
  const u = new URL(spec);
  return { spec, host: u.hostname, scheme: u.protocol.slice(0, -1), schemeIs: s => u.protocol == `${s}:` };
};
const klick = { stopImmediatePropagation() { this.gestoppt = true; }, button: 0 };

function aufbau(prefs = {}, { addons = [], tabs = [] } = {}) {
  const geladen = lade({ prefs });
  const { context, FifthSpace } = geladen;
  context.Services.io.newURI = uri;
  const beob = new Map();
  context.Services.prefs.addObserver = (p, o) => beob.set(p, o);
  context.Services.prefs.removeObserver = (p, o) => beob.get(p) == o && beob.delete(p);
  const w = fenster();
  const d = w.document, root = d.documentElement;
  const uebersetzt = [];
  d.l10n = { translateElements: l => uebersetzt.push(...l.map(e => e.id)) };
  const chat = el(d, "button#chatButton", { title: "Chat" });
  const bar = el(d, "div#spacesToolbar", {}, chat, el(d, "div#spacesToolbarAddonsContainer"));
  bar.rect = { left: 0, top: 30, width: 89, height: 770 };
  const zeile = el(d, "div#unifiedToolbarContainer");
  zeile.rect = { left: 0, top: 0, width: 1200, height: 52 };
  const mi = el(d, "menuitem#spacesPopupButtonChat");
  const tm = el(d, "div#tabmail");
  d.body.append(bar, zeile, mi, tm);
  const spaces = addons.map(name => {
    const img = el(d, "img");
    img.style.setProperty("--webextension-toolbar-image", `url(${name}.svg)`);
    const s = { name, isExtensionSpace: true, button: el(d, "button", { title: `Titel ${name}` }, img), menuitem: el(d, "menuitem"), tabInSpace: t => t.space == name };
    bar.append(s.button);
    d.body.append(s.menuitem);
    return s;
  });
  const geoeffnet = [], extern = [], bereiche = [];
  w.gSpacesToolbar = { spaces: [{ name: "mail", button: el(d, "button") }, ...spaces], currentSpace: null, openSpace: (_, s) => bereiche.push(s.name) };
  w.openLinkExternally = u => extern.push(u);
  const mail = { mode: { name: "mail3PaneTab" } };
  const waechter = new Set();
  const inhalt = (spec, mehr = {}) => {
    const wurzel = el(d, "div", {}, el(d, "div.contentTabToolbox"));
    const browser = el(d, "browser");
    browser.rect = { left: 89, top: 52, width: 1111, height: 748 };
    const urlbar = el(d, "input");
    wurzel.append(el(d, "div.contentTabAddress", {}, urlbar), browser);
    browser.lauscher = new Set();
    Object.assign(browser, { currentURI: uri(spec), addProgressListener: l => browser.lauscher.add(l), removeProgressListener: l => browser.lauscher.delete(l) });
    return { mode: { name: "contentTab" }, root: wurzel, browser, urlbar, ...mehr };
  };
  Object.assign(tm, {
    tabInfo: [mail, ...tabs.map(t => inhalt(...t))], currentTabInfo: mail,
    registerTabMonitor: m => waechter.add(m), unregisterTabMonitor: m => waechter.delete(m),
    openTab(modus, p) {
      const t = modus == "contentTab" ? inhalt(p.url || "about:blank") : { mode: { name: modus } };
      geoeffnet.push([modus, p]);
      tm.tabInfo.push(t);
      waechter.forEach(m => m.onTabOpened(t));
      if (!p?.background) tm.switchToTab(t);
      return t;
    },
    closeTab(t) {
      waechter.forEach(m => m.onTabClosing(t));
      tm.tabInfo.splice(tm.tabInfo.indexOf(t), 1);
      if (tm.currentTabInfo == t) tm.switchToTab(tm.tabInfo[0]);
    },
    switchToTab(t) { tm.currentTabInfo = t; waechter.forEach(m => m.onTabSwitched()); },
  });
  const restorers = [];
  FifthSpace.attach(w, restorers);
  return { ...geladen, w, d, root, chat, mi, bar, tm, mail, spaces, geoeffnet, extern, bereiche, waechter, beob, restorers, uebersetzt, inhalt,
    setze(p, v) { geladen.prefs.set(p, v); beob.get(p)?.observe(); w.weiter(0); } };
}
const web = (url = A) => ({ [PREF]: "web", [URLP]: url });

test("Fünfter Bereich Website: Klick öffnet die Seite einmal ohne Adressleiste, der nächste wechselt nur hin; Kachel und Menü heißen wie die Seite", () => {
  const h = aufbau(web());
  assert.deepEqual([h.root.getAttribute("mc-fifth"), h.chat.title, h.mi.label], ["web", "a.example.org", "a.example.org"]);
  const ev = h.chat.feuere("click", { ...klick });
  assert.deepEqual([ev.defaultPrevented, ev.gestoppt], [true, true]);
  assert.deepEqual(JSON.parse(JSON.stringify(h.geoeffnet)), [["contentTab", { url: A, linkHandler: "single-site", background: false }]]);
  const tab = h.tm.currentTabInfo;
  assert.deepEqual([tab.__mcFifth, h.chat.classList.contains("current"), h.root.hasAttribute("mc-fifth-current"), h.w.__mcFifthOpening], [A, true, true, undefined]);
  h.tm.switchToTab(h.mail);
  h.w.weiter(0);
  assert.deepEqual([h.chat.classList.contains("current"), h.root.hasAttribute("mc-fifth-current")], [false, false]);
  h.mi.feuere("command", { ...klick });
  assert.deepEqual([h.geoeffnet.length, h.tm.currentTabInfo == tab], [1, true]);
});

test("Fünfter Bereich Website: scheitert das Öffnen, gilt danach kein fremder Tab als Website", () => {
  const h = aufbau(web());
  h.tm.openTab = () => { throw new Error("zu"); };
  assert.throws(() => h.FifthSpace.open(h.w, h.FifthSpace.target(h.w)), /zu/);
  assert.equal(h.w.__mcFifthOpening, undefined);
});

test("Website-Leiste: Lage über der Seite, endet 12 px vor dem Today-Knopf; kurzer Name im Feld, volle Adresse als Hinweis", () => {
  const h = aufbau(web());
  const today = el(h.d, "button#mcTodayToggle");
  today.rect = { left: 1150, top: 10, width: 40, height: 30 };
  h.d.body.append(today);
  h.chat.feuere("click", { ...klick });
  const tab = h.tm.currentTabInfo, s = tab.root.style;
  assert.deepEqual(["top", "h", "left", "w"].map(k => s[`--mc-web-${k}`]), ["0px", "52px", "101px", "1037px"]);
  assert.deepEqual([tab.urlbar.value, tab.urlbar.closest(".contentTabAddress").getAttribute("tooltiptext"), tab.urlbar.tabIndex], ["a.example.org", A, -1]);
  assert.deepEqual(["l", "w", "b"].map(k => h.root.style[`--mc-web-band-${k}`]), ["89px", "1111px", "22px"]);
  assert.ok(h.d.getElementById("mcWebBand"));
  // Seite geschlossen: Fläche, Lauscher und Maße sind weg
  h.tm.closeTab(tab);
  h.w.weiter(0);
  assert.deepEqual([h.d.getElementById("mcWebBand"), tab.browser.lauscher.size, tab.root.hasAttribute("mc-web-bar"), h.root.style["--mc-web-band-l"]], [null, 0, false, undefined]);
});

test("Website: andere Adresse oder andere Wahl schließt die alte Seite, mehrere Änderungen auf einmal nur ein Durchgang", () => {
  const h = aufbau(web());
  h.chat.feuere("click", { ...klick });
  h.setze(URLP, B);
  assert.deepEqual([h.tm.tabInfo.length, h.chat.title], [1, "b.example.org"]);
  h.chat.feuere("click", { ...klick });
  h.setze(PREF, "none");
  assert.deepEqual([h.tm.tabInfo.length, h.root.getAttribute("mc-fifth"), h.mi.hidden], [1, "none", true]);
  h.setze(PREF, "chat");
  assert.deepEqual([h.mi.hidden, h.uebersetzt.slice(-2)], [false, ["chatButton", "spacesPopupButtonChat"]]);
  // Chat: der Klick gehört wieder Thunderbird
  assert.equal(h.chat.feuere("click", { ...klick }).defaultPrevented, false);
  h.beob.get(PREF).observe();
  h.beob.get(URLP).observe();
  assert.equal(h.w.wartend().length, 1);
});

test("Website: ein Tab, den die Seite öffnet, geht an den Standardbrowser; Thunderbirds eigene Seiten und Tabs aus der Mail bleiben", () => {
  const h = aufbau(web());
  h.tm.openTab("contentTab", { url: "https://vorher.example.org/" });
  h.w.weiter(0);
  assert.deepEqual(h.extern, []);
  h.chat.feuere("click", { ...klick });
  const seite = h.tm.currentTabInfo;
  h.tm.openTab("contentTab", { url: "https://c.example.org/x" });
  h.w.weiter(0);
  assert.deepEqual([h.extern, h.tm.tabInfo.length], [["https://c.example.org/x"], 3]);
  h.tm.switchToTab(seite);
  h.tm.openTab("contentTab", { url: "about:support" });
  h.w.weiter(10000);
  assert.deepEqual([h.extern.length, h.tm.tabInfo.length], [1, 4]);
});

test("Website: window.open mit noch leerer Adresse wird abgewartet, bleibt sie 5 s leer, schließt der Tab", () => {
  const h = aufbau(web());
  h.chat.feuere("click", { ...klick });
  const seite = h.tm.currentTabInfo;
  const fenster = spaet => {
    const t = h.inhalt("about:blank");
    t.browser.browsingContext = { opener: { top: { embedderElement: seite.browser } } };
    h.tm.tabInfo.push(t);
    h.waechter.forEach(m => m.onTabOpened(t));
    h.w.weiter(600);
    assert.equal(h.tm.tabInfo.includes(t), true);
    if (spaet) t.browser.currentURI = uri(spaet);
    h.w.weiter(5000);
    assert.equal(h.tm.tabInfo.includes(t), false);
  };
  fenster("https://d.example.org/");
  assert.deepEqual(h.extern, ["https://d.example.org/"]);
  fenster("");
  assert.equal(h.extern.length, 1);
});

test("Website nach dem Neustart: passt der wiederhergestellte Tab nicht mehr zur Einstellung, wird er geschlossen", () => {
  const h = aufbau(web(B), { tabs: [[A], [B]] });
  const [, alt, neu] = h.tm.tabInfo;
  const [m] = h.waechter;
  m.onTabRestored(alt, { url: A });
  m.onTabRestored(neu, { url: B });
  h.w.weiter(0);
  assert.ok(h.tm.tabInfo.length === 2 && h.tm.tabInfo[0] === h.mail && h.tm.tabInfo[1] === neu);
  assert.equal(m.onTabPersist(neu).url, B);
});

test("Fünfter Bereich Erweiterung: Kachel mit deren Bild und Titel, alle Knöpfe fremder Bereiche weg; Klick öffnet den Bereich", () => {
  const h = aufbau({ [PREF]: "addon", [ADDON]: "zwei" }, { addons: ["eins", "zwei"] });
  assert.deepEqual([h.chat.title, h.chat.style["--mc-fifth-img"], h.mi.style["--mc-fifth-img"]], ["Titel zwei", "url(zwei.svg)", "url(zwei.svg)"]);
  assert.deepEqual(h.spaces.map(s => [s.button, s.menuitem].map(e => e.hasAttribute("mc-fifth-hidden"))), [[true, false], [true, true]]);
  h.chat.feuere("click", { ...klick });
  assert.deepEqual(h.bereiche, ["zwei"]);
  // Erweiterung entfernt: der verbleibende Bereich rückt nach
  h.w.gSpacesToolbar.spaces.pop();
  h.w.beobachter.find(b => b.ziele.some(z => z.z.id == "spacesToolbarAddonsContainer")).fn();
  h.w.weiter(0);
  assert.deepEqual([h.chat.title, h.spaces[0].menuitem.hasAttribute("mc-fifth-hidden")], ["Titel eins", true]);
});

test("Fünfter Bereich abgeschaltet: Merkmale, Beobachter, Hörer und Hüllen sind weg, die offene Seite zeigt wieder ihre volle Adresse", () => {
  const h = aufbau(web(), { addons: ["eins"] });
  const hoerer = () => h.bar.zahlHoerer() + h.d.zahlHoerer() + h.w.zahlHoerer();
  h.chat.feuere("click", { ...klick });
  const tab = h.tm.currentTabInfo, huelle = h.tm.openTab;
  // zweites Anhängen im selben Fenster tut nichts
  const n = hoerer();
  h.FifthSpace.attach(h.w, h.restorers);
  assert.deepEqual([hoerer(), h.restorers.length], [n, 1]);
  h.restorers[0]();
  assert.deepEqual([hoerer(), h.waechter.size, h.beob.size, h.tm.openTab == huelle], [0, 0, 0, false]);
  assert.deepEqual(["mc-fifth", "mc-fifth-current", "mc-addon-web", "mc-web-loading"].filter(a => h.root.hasAttribute(a)), []);
  assert.deepEqual([tab.urlbar.value, h.d.getElementById("mcWebBand"), h.spaces[0].button.hasAttribute("mc-fifth-hidden"), h.w.__mcFifth, h.w.__mcFifthSync], [A, null, false, undefined, undefined]);
  assert.deepEqual(h.w.beobachter.filter(b => b.ziele.length), []);
});

test("Add-on-Seite: Zurück bleibt ohne Verlauf bedienbar und führt in die Verwaltung; mit Verlauf blättert die Seite selbst", async () => {
  const { AddonWeb } = lade();
  const w = fenster(), d = w.document;
  const ansichten = [];
  const verwaltung = { promiseInitialized: Promise.resolve(), gViewController: { currentViewId: "addons://discover/", loadView: v => ansichten.push(v) } };
  const start = { mode: { name: "preferencesTab" }, browser: { parentNode: { querySelector: () => ({ contentWindow: verwaltung }) } } };
  const heim = { tab: start, view: "addons://list/theme" };
  const zurueck = el(d, "button", { disabled: "" });
  Object.defineProperty(zurueck, "disabled", { set: an => zurueck.toggleAttribute("disabled", an) });
  const leiste = el(d, "div", {}, zurueck);
  const seite = { mode: { name: "contentTab" }, __mcAddonHome: heim, backButton: zurueck, toolbar: leiste, browser: { canGoBack: true } };
  const zweite = { mode: { name: "contentTab" }, __mcAddonHome: heim }, fremd = { mode: { name: "contentTab" } };
  const tm = el(d, "div#tabmail");
  Object.assign(tm, { tabInfo: [start, seite, zweite, fremd], currentTabInfo: seite, switchToTab: t => (tm.currentTabInfo = t),
    closeTab: t => tm.tabInfo.splice(tm.tabInfo.indexOf(t), 1) });
  d.body.append(tm);
  AddonWeb.hook(w, seite);
  AddonWeb.hook(w, seite);
  assert.deepEqual([zurueck.hasAttribute("disabled"), leiste.zahlHoerer("command")], [false, 1]);
  zurueck.setAttribute("disabled", "");
  w.beobachter[0].fn();
  assert.equal(zurueck.hasAttribute("disabled"), false);
  assert.equal(zurueck.feuere("command", { ...klick }).defaultPrevented, false);
  seite.browser.canGoBack = false;
  assert.equal(zurueck.feuere("command", { ...klick }).defaultPrevented, true);
  await new Promise(r => setImmediate(r));
  w.weiter(0);
  assert.deepEqual([tm.currentTabInfo == start, tm.tabInfo.length, tm.tabInfo[1] == fremd, ansichten], [true, 2, true, ["addons://list/theme"]]);
  seite.__mcAddonOff();
  assert.deepEqual([leiste.zahlHoerer("command"), w.beobachter[0].ziele.length, seite.__mcAddonOff], [0, 0, undefined]);
});

test("Update liegt bereit: die Kachel „Einstellungen“ führt gleich zu halo.spaces, rechte Taste und ohne Update wie gewohnt", () => {
  const { context, UpdateNote } = lade();
  const auf = [];
  context.openHaloSettings = w => auf.push(w);
  const w = fenster(), d = w.document;
  const btn = el(d, "button#settingsButton", { title: "Settings" });
  d.body.append(btn);
  const restorers = [];
  UpdateNote.hook(w, restorers);
  UpdateNote.hook(w, restorers);
  assert.equal(restorers.length, 1);
  assert.equal(btn.feuere("click", { ...klick }).defaultPrevented, false);
  UpdateNote.pending = { version: "9.9.9", auto: true };
  UpdateNote.mark(w);
  assert.ok(btn.hasAttribute("mc-update"));
  assert.equal(btn.feuere("click", { ...klick, button: 2 }).defaultPrevented, false);
  assert.equal(btn.feuere("click", { ...klick }).defaultPrevented, true);
  assert.deepEqual(auf, [w]);
  restorers[0]();
  assert.deepEqual([btn.title, btn.hasAttribute("mc-update"), btn.zahlHoerer(), btn.__mcUpdateHook], ["Settings", false, 0, undefined]);
});
