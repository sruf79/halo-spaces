// Starten, Abschalten und Neuaufbau der Erweiterung (onStartup, start, onShutdown, rebuildEnhancerSoon,
// CardEnhancer.stop) und was beim Abschalten abgemeldet wird (AccessCues, ToolbarStart.end)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const erweiterung = { rootURI: "root", version: "9.9.9", baseURL: "moz-extension://x/", manifest: { homepage_url: "https://example.com/" } };

// Erweiterung mit gezähltem Start und Stopp statt der echten Klasse
function huelle() {
  const x = lade();
  const folge = [];
  let nr = 0;
  const innen = (code, wert) => {
    x.context.__wert = wert;
    return vm.runInContext(code, x.context);
  };
  const P = innen("CardEnhancer.prototype");
  P.start = function () {
    this.nr = ++nr;
    folge.push(`start ${this.nr}`);
  };
  P.stop = function () {
    folge.push(`stop ${this.nr}`);
  };
  const karten = x.context.mailCards.prototype;
  const selbst = { extension: erweiterung };
  return {
    ...x, folge, innen,
    hoch: () => karten.onStartup.call(selbst),
    runter: beenden => karten.onShutdown.call(selbst, beenden),
    seite: () => karten.getAPI.call(selbst, { extension: erweiterung }).mailCards,
    laeuft: () => innen("!!enhancer"),
  };
}

test("Start: beim Programmstart einmal, die Hintergrundseite danach startet nicht doppelt", async () => {
  const x = huelle();
  x.hoch();
  await x.seite().start({});
  x.hoch();
  assert.deepEqual(x.folge, ["start 1"]);
  assert.equal(x.innen("[extensionRoot, extensionVersion, extensionHomepage, extensionBaseURL].join()"),
    "root,9.9.9,https://example.com/,moz-extension://x/");
});

test("Start: ohne Programmstart (Reserve) startet die Hintergrundseite", async () => {
  const x = huelle();
  await x.seite().start();
  await x.seite().start();
  assert.deepEqual(x.folge, ["start 1"]);
  assert.equal(x.innen("extensionVersion"), "9.9.9");
});

test("Abschalten: Logos sichern und abbauen, danach startet sie neu; zweites Abschalten tut nichts", () => {
  const x = huelle();
  x.hoch();
  x.innen("enhancer.avatars = { cache: { flush: __wert } }", () => x.folge.push("logos"));
  x.runter(false);
  x.runter(false);
  assert.deepEqual(x.folge, ["start 1", "logos", "stop 1"]);
  assert.equal(x.laeuft(), false);
  x.hoch();
  assert.equal(x.folge.at(-1), "start 2");
});

test("Beenden von Thunderbird: nur die Logos sichern, nichts abbauen", () => {
  const x = huelle();
  x.hoch();
  x.innen("enhancer.avatars = { cache: { flush: __wert } }", () => x.folge.push("logos"));
  x.runter(true);
  assert.deepEqual(x.folge, ["start 1", "logos"]);
});

test("Abschalten ohne vorherigen Start wirft nicht", () => {
  const x = huelle();
  x.runter(false);
  x.runter(true);
  assert.deepEqual(x.folge, []);
});

test("Neuaufbau: mehrere Änderungen ergeben einen Durchgang, erst Abbau, dann Start; danach wieder möglich", () => {
  const x = huelle();
  const uhr = [];
  x.context.setTimeout = fn => uhr.push(fn);
  x.hoch();
  x.innen("rebuildEnhancerSoon(); rebuildEnhancerSoon()");
  assert.equal(uhr.length, 1);
  assert.deepEqual(x.folge, ["start 1"], "nicht mitten in der Meldung");
  uhr.shift()();
  assert.deepEqual(x.folge, ["start 1", "stop 1", "start 2"]);
  x.innen("rebuildEnhancerSoon()");
  uhr.shift()();
  assert.deepEqual(x.folge.slice(3), ["stop 2", "start 3"]);
});

test("Neuaufbau: inzwischen abgeschaltet, dann startet der Zeitgeber nichts mehr", () => {
  const x = huelle();
  const uhr = [];
  x.context.setTimeout = fn => uhr.push(fn);
  x.hoch();
  x.innen("rebuildEnhancerSoon()");
  x.runter(false);
  uhr.shift()();
  assert.deepEqual(x.folge, ["start 1", "stop 1"]);
  assert.equal(x.laeuft(), false);
});

// echtes stop() an einem leeren CardEnhancer
function gestartet({ hauptfenster = [], alle = [] } = {}) {
  const x = lade();
  const innen = code => vm.runInContext(code, x.context);
  x.context.Services.wm.getEnumerator = art => (art == "mail:3pane" ? hauptfenster : alle);
  const abgemeldet = [];
  x.context.ExtensionSupport = { unregisterWindowListener: n => abgemeldet.push(n), registerWindowListener() {} };
  const geloescht = [];
  x.context.clearTimeout = t => geloescht.push(t);
  const e = Object.create(x.CardEnhancer.prototype);
  Object.assign(e, { restorers: [], mainWindows: new Map([[1, 1]]), windows: new Set([1]), headerDocs: new Set([1]),
    previewTimer: 11, fullTimer: 12, refreshTimer: 13 });
  return { ...x, innen, e, abgemeldet, geloescht };
}

test("stop: Zeitgeber und Fensterbeobachter weg, Merker leer", () => {
  const x = gestartet();
  x.e.stop();
  assert.deepEqual(x.geloescht.slice(0, 3), [11, 12, 13]);
  assert.deepEqual([x.e.previewTimer, x.e.fullTimer, x.e.refreshTimer], [null, null, null]);
  assert.deepEqual(x.abgemeldet, ["mail-cards"]);
  assert.deepEqual([x.e.mainWindows.size, x.e.windows.size, x.e.headerDocs.size], [0, 0, 0]);
});

test("stop: ein werfender Aufräumer hält die übrigen nicht auf; zweites stop räumt nicht doppelt", () => {
  const x = gestartet();
  const folge = [];
  const wirft = name => () => {
    folge.push(name);
    throw new Error("Fenster zu");
  };
  x.e.restorers = [() => folge.push("a"), wirft("b"), () => folge.push("c")];
  const doks = x.innen("DOC_CLEANUPS");
  doks.add(wirft("dok1"));
  doks.add(() => folge.push("dok2"));
  x.e.stop();
  assert.deepEqual(folge, ["a", "b", "c", "dok1", "dok2"]);
  assert.equal(doks.size, 0);
  x.e.stop();
  assert.equal(folge.length, 5);
});

test("stop: offene Aufgabenfenster, Info-Fenster und Begrüßung schließen, andere Fenster bleiben", () => {
  const zu = [];
  const fenster = (name, href, closed = false) => ({ closed, location: { href }, close: () => zu.push(name) });
  const x = gestartet();
  const [info, willkommen] = [x.innen("HALO_PAGE"), x.innen("WELCOME_PAGE")];
  x.context.Services.wm.getEnumerator = art => (art == "mail:3pane" ? [] : [fenster("haupt", "chrome://messenger/content/messenger.xhtml"),
    { closed: false, close: () => zu.push("ohne Adresse") }, { ...fenster("", info), close() { throw new Error("schließt schon"); } },
    fenster("info", `${info}?v=1`), fenster("schon zu", info, true), fenster("willkommen", willkommen)]);
  const aufgaben = x.innen("TASK_WINDOWS");
  aufgaben.set("1", fenster("aufgabe", ""));
  aufgaben.set("2", fenster("aufgabe zu", "", true));
  x.e.stop();
  assert.deepEqual(zu, ["aufgabe", "info", "willkommen"]);
  assert.equal(aufgaben.size, 0);
});

test("anyWindow: erstes offenes Fenster, geschlossene fallen heraus", () => {
  const x = gestartet();
  const offen = { closed: false };
  x.e.windows = new Set([{ closed: true }, offen, { closed: true }]);
  assert.equal(x.e.anyWindow(), offen);
  assert.equal(x.e.windows.size, 2);
  x.e.windows = new Set([{ closed: true }]);
  assert.equal(x.e.anyWindow(), null);
});

// Element mit Attributen und CSS-Variablen
function knoten(attribute = [], vars = {}) {
  const a = new Set(attribute), v = new Map(Object.entries(vars));
  return {
    a, v,
    removeAttribute: n => a.delete(n),
    toggleAttribute: (n, an) => (an ? a.add(n) : a.delete(n)),
    style: { removeProperty: n => v.delete(n) },
  };
}

test("ToolbarStart.end: Zeitgeber, Wartemarken und eigene Werte weg, auch ohne laufendes Warten", () => {
  const { ToolbarStart } = lade();
  for (const wartet of [true, false]) {
    const wurzel = knoten(["mc-bar-wait", "mc-lh-wait", "lang"]);
    const zeile = knoten([], { "--mc-toolbar-offset": "1px", "--mc-write-gap": "2px", "--mc-row-tail": "3px", "--fremd": "4px" });
    const suche = knoten([], { "--mc-search-fit": "200px" });
    const weg = [];
    const top = {
      document: { documentElement: wurzel, getElementById: id => (id == "unifiedToolbarContainer" ? zeile : { querySelector: () => suche }) },
      clearTimeout: t => t && weg.push(t), cancelAnimationFrame: r => weg.push(r), __mcBarSave: "merken", __mcBarFade: "blende",
    };
    if (wartet) {
      top.__mcBarStart = { timer: "grenze", raf: "bild" };
    }
    ToolbarStart.end(top);
    assert.deepEqual(weg, wartet ? ["grenze", "bild", "merken", "blende"] : ["merken", "blende"]);
    assert.deepEqual([...wurzel.a], ["lang"]);
    assert.deepEqual([...zeile.v.keys()], ["--fremd"]);
    assert.equal(suche.v.size, 0);
    assert.deepEqual(Object.keys(top).filter(k => k.startsWith("__mc")), []);
  }
});

// Zugriffstasten: Stilblatt-Dienst und Fenster als Attrappe
function striche(os) {
  const x = lade({ os, prefs: { "ui.key.menuAccessKey": 18 } });
  const A = vm.runInContext("AccessCues", x.context);
  const blaetter = new Set();
  const dienst = { USER_SHEET: 1, sheetRegistered: u => blaetter.has(u), loadAndRegisterSheet: u => blaetter.add(u), unregisterSheet: u => blaetter.delete(u) };
  x.context.Cc = { "@mozilla.org/content/style-sheet-service;1": { getService: () => dienst } };
  x.context.Services.io.newURI = u => u;
  let lauscher = null;
  x.context.ExtensionSupport = { registerWindowListener: (n, l) => (lauscher = l), unregisterWindowListener: () => (lauscher = null) };
  const fenster = () => {
    const l = [];
    const wurzel = knoten();
    const w = { l, wurzel, document: { documentElement: wurzel, querySelectorAll: () => [] },
      addEventListener: (t, f, c = false) => l.push([t, f, c]),
      removeEventListener: (t, f, c = false) => l.splice(l.findIndex(e => e[0] == t && e[1] == f && e[2] == c), 1) };
    w.browsingContext = { getAllBrowsingContextsInSubtree: () => [{ window: w }] };
    return w;
  };
  const fensterliste = [];
  x.context.Services.wm.getEnumerator = () => fensterliste;
  const druecke = (w, type, mehr = {}) => w.l.filter(e => e[0] == type).forEach(e => e[1]({ type, ...mehr }));
  return { A, blaetter, fenster, fensterliste, druecke, lauscher: () => lauscher };
}

test("Zugriffstasten unter Linux: Alt zeigt die Striche in allen Fenstern, stop meldet alles ab und nimmt sie weg", () => {
  const x = striche("Linux");
  x.A.start("Linux");
  assert.equal(x.blaetter.size, 1);
  const [a, b] = [x.fenster(), x.fenster()];
  x.fensterliste.push(a, b);
  for (const w of [a, a, b]) {
    x.lauscher().onLoadWindow(w);
  }
  assert.equal(a.l.length, 5, "je Fenster nur einmal angehängt");
  x.druecke(a, "keydown", { key: "Alt", altKey: true });
  assert.deepEqual([a.wurzel.a.has("mc-access-cues"), b.wurzel.a.has("mc-access-cues")], [true, true]);
  x.A.stop();
  assert.deepEqual([a.l.length, b.l.length, a.wurzel.a.size, b.wurzel.a.size, x.blaetter.size], [0, 0, 0, 0, 0]);
  assert.equal(x.lauscher(), null);
});

test("Zugriffstasten: erneuter Start hängt nichts doppelt an, geschlossenes Fenster wird vergessen", () => {
  const x = striche("Linux");
  x.A.start("Linux");
  const w = x.fenster();
  x.lauscher().onLoadWindow(w);
  x.A.start("Linux");
  assert.equal(w.l.length, 0);
  assert.equal(x.blaetter.size, 1);
  x.lauscher().onLoadWindow(w);
  x.lauscher().onUnloadWindow(w);
  x.lauscher().onUnloadWindow(w);
  assert.equal(w.l.length, 0);
  assert.equal(x.A.handlers.size, 0);
});

test("Zugriffstasten am Mac: kein Stilblatt, kein Fensterbeobachter", () => {
  const x = striche("Darwin");
  x.A.start("Darwin");
  assert.equal(x.blaetter.size, 0);
  assert.equal(x.lauscher(), null);
  x.A.stop();
  assert.equal(x.blaetter.size, 0);
});
