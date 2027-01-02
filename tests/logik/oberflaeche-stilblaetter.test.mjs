// registerIconVars: welche Stilblätter je nach Einstellung eingetragen und beim Aufräumen wieder entfernt werden
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function aufbau({ prefs = {}, os = "Darwin", einstellung = "WhenScrolling", vorhanden = {} } = {}) {
  const u = lade({ prefs, os });
  const c = u.context;
  const in_ = s => vm.runInContext(s, c);
  in_('extensionRoot = { spec: "jar:x/" }; extensionVersion = "9.9"');
  const blaetter = new Set();
  const kurz = uri => uri.spec.replace("resource://mailcards/", "").replace("?v=9.9", "");
  const sss = {
    AGENT_SHEET: "agent", USER_SHEET: "user", AUTHOR_SHEET: "author",
    sheetRegistered: (uri, t) => blaetter.has(`${kurz(uri)}|${t}`),
    loadAndRegisterSheet(uri, t) {
      assert.ok(!blaetter.has(`${kurz(uri)}|${t}`), "doppelt eingetragen");
      blaetter.add(`${kurz(uri)}|${t}`);
    },
    unregisterSheet(uri, t) {
      assert.ok(blaetter.delete(`${kurz(uri)}|${t}`), "nicht eingetragen");
    },
  };
  const subst = [];
  const S = c.Services;
  S.io.getProtocolHandler = () => ({ QueryInterface: () => ({ setSubstitution: (n, v) => subst.push([n, v?.spec ?? null]) }) });
  S.io.newURI = spec => ({ spec });
  c.Cc = new Proxy({}, { get: (t, k) => ({ getService: () => k.includes("style-sheet") ? sss : { registerChrome: () => ({ destruct: () => subst.push(["fonts", "weg"]) }) } }) });
  const beobachter = new Map();
  const obsListe = [];
  S.prefs.addObserver = (p, o) => beobachter.set(p, [...(beobachter.get(p) || []), o]);
  S.prefs.removeObserver = (p, o) => beobachter.set(p, (beobachter.get(p) || []).filter(x => x != o));
  S.prefs.getChildList = () => [...u.prefs.keys()].filter(k => k.startsWith("font."));
  S.obs.addObserver = (o, t) => obsListe.push([o, t]);
  S.obs.removeObserver = (o, t) => obsListe.splice(obsListe.findIndex(x => x[0] == o && x[1] == t), 1);
  const vorgaben = new Map(Object.entries(vorhanden));
  S.prefs.getDefaultBranch = () => ({
    getPrefType: p => (vorgaben.has(p) ? c.Ci.nsIPrefBranch.PREF_INT : 0),
    getIntPref: p => vorgaben.get(p),
    setIntPref: (p, v) => vorgaben.set(p, v),
  });
  c.einstellungWert = einstellung;
  in_("Rollbalken.einstellung = () => einstellungWert; ThemeSheet.init = () => {}; ThemeSheet.applyTree = () => {}; ThemeSheet.removeAll = () => { globalThis.themeWeg = true; }");
  const uhr = { timer: null, gestoppt: null, scale: 1 };
  c.setTimeout = fn => (uhr.timer = fn, 7);
  c.clearTimeout = id => (uhr.gestoppt = id);
  c.fontScale = () => uhr.scale;
  const akteure = [];
  c.ChromeUtils.registerWindowActor = name => akteure.push(name);
  c.ChromeUtils.unregisterWindowActor = name => akteure.includes(name) && akteure.splice(akteure.indexOf(name), 1);
  c.Ci.nsIPrefBranch.PREF_INT = 64;
  const das = { restorers: [] };
  in_("CardEnhancer").prototype.registerIconVars.call(das);
  return {
    u, c, das, blaetter, subst, obsListe, vorgaben, uhr, akteure, beobachter,
    hat: name => [...blaetter].some(b => b.startsWith(name + "|")),
    melde: p => (beobachter.get(p) || []).forEach(o => o.observe()),
    systemMeldet: () => obsListe.filter(([, t]) => t == "look-and-feel-changed").forEach(([o]) => o.observe()),
    zurueck: () => das.restorers.reverse().forEach(f => f()),
  };
}

test("ohne Erweiterungsadresse passiert nichts", () => {
  const u = lade();
  const das = { restorers: [] };
  vm.runInContext("CardEnhancer", u.context).prototype.registerIconVars.call(das);
  assert.equal(das.restorers.length, 0);
});

test("Grundausstattung mit Stufe je Blatt, Symbole und Druckbild", () => {
  const a = aufbau();
  for (const b of ["noscroll.css|user", "scrollbar.css|agent", "mail-rand.css|user", "plaintext.css|user", "print.css|user",
    "parts.css|author", "textmail.css|user", "viewsource.css|user", "tooltip.css|agent", "compose-body.css|user", "icon-vars.css|user"]) {
    assert.ok(a.blaetter.has(b), b);
  }
  assert.ok(!a.hat("unread-tint.css"));
  assert.ok(!a.hat("scrollbar-always.css"));
  assert.deepEqual(a.akteure, ["McViewSource"]);
  assert.deepEqual(a.subst[0], ["mailcards", "jar:x/"]);
});

test("Aufräumen nimmt jedes Blatt, jeden Beobachter und die Adresse zurück", () => {
  const a = aufbau({ prefs: { "extensions.mailcards.unreadTint": true }, einstellung: "Always" });
  a.uhr.scale = 1.25;
  a.uhr.timer();
  assert.ok(a.blaetter.size > 11);
  a.zurueck();
  assert.deepEqual([...a.blaetter], []);
  assert.equal(a.obsListe.length, 0);
  assert.deepEqual([...a.beobachter.values()].flat(), []);
  assert.equal(a.uhr.gestoppt, 7);
  assert.equal(a.c.themeWeg, true);
  assert.equal(vm.runInContext("ThemeSheet.uri", a.c), "resource://mailcards/theme.css?v=9.9");
  assert.ok(a.subst.some(s => s[0] == "mailcards" && s[1] === null));
  assert.ok(a.subst.some(s => s[0] == "fonts"));
  assert.deepEqual(a.akteure, []);
});

test("ohne eigenes Design: keine Design-Blätter, aber Symbole", () => {
  const a = aufbau({ prefs: { "extensions.mailcards.bundledTheme": false } });
  for (const b of ["print.css", "parts.css", "textmail.css", "viewsource.css", "tooltip.css", "compose-body.css", "plaintext.css", "compose-font.css"]) {
    assert.ok(!a.hat(b), b);
  }
  assert.ok(a.hat("icon-vars.css"));
  assert.equal(a.akteure.length, 0);
});

test("ohne Ersatzsymbole fehlt icon-vars.css", () => {
  const a = aufbau({ prefs: { "extensions.mailcards.appleIcons": false } });
  assert.ok(!a.hat("icon-vars.css"));
  assert.ok(a.hat("parts.css"));
});

test("Systemschrift und Akzentton schalten sofort um", () => {
  const a = aufbau();
  const plain = [...a.u.prefs.keys()];
  assert.equal(plain.length, 0);
  const PLAIN = vm.runInContext("PLAIN_TEXT_PREF", a.c);
  const TINT = vm.runInContext("UNREAD_TINT_PREF", a.c);
  a.u.prefs.set(PLAIN, false);
  a.melde(PLAIN);
  assert.ok(!a.hat("plaintext.css"));
  assert.ok(!a.hat("compose-font.css"));
  a.u.prefs.set(PLAIN, true);
  a.melde(PLAIN);
  assert.ok(a.hat("plaintext.css"));
  a.u.prefs.set(TINT, true);
  a.melde(TINT);
  assert.ok(a.hat("unread-tint.css"));
  a.u.prefs.set(TINT, false);
  a.melde(TINT);
  assert.ok(!a.hat("unread-tint.css"));
});

test("eigene Schriftwahl im Verfassen-Fenster hat Vorrang", () => {
  const a = aufbau();
  assert.ok(a.hat("compose-font.css"));
  assert.ok(a.hat("compose-font-text.css"));
  a.u.prefs.set("font.name.sans-serif.x-western", "Arial");
  a.melde("font.");
  const use = a.c.verfassenSchrift(["font.name.sans-serif.x-western"]);
  assert.equal(a.hat("compose-font.css"), use.html);
  assert.equal(a.hat("compose-font-text.css"), use.text);
  assert.ok(!(use.html && use.text));
});

test("Scrollleisten „immer“ folgen der Systemeinstellung", () => {
  const a = aufbau();
  a.c.einstellungWert = "Always";
  assert.ok(!a.hat("scrollbar-always.css"));
  a.systemMeldet();
  assert.ok(a.hat("scrollbar-always.css"));
  a.c.einstellungWert = "WhenScrolling";
  a.systemMeldet();
  assert.ok(!a.hat("scrollbar-always.css"));
});

test("Schriftgröße: bei Standard kein Blatt, sonst genau eines mit dem Faktor", () => {
  const a = aufbau();
  const skala = () => [...a.blaetter].filter(b => b.startsWith("data:"));
  assert.equal(skala().length, 0);
  a.uhr.scale = 1.2;
  a.uhr.timer();
  a.melde("mail.uifontsize");
  assert.deepEqual(skala(), ["data:text/css,:root{--mt-font-scale:1.2}|user"]);
  a.uhr.scale = 0.9;
  a.melde("mail.uifontsize");
  assert.deepEqual(skala(), ["data:text/css,:root{--mt-font-scale:0.9}|user"]);
  a.uhr.scale = 1;
  a.melde("mail.uifontsize");
  assert.equal(skala().length, 0);
});

test("Scrollleisten-Vorgaben werden gesetzt und nur dann zurückgestellt, wenn es sie gab", () => {
  const a = aufbau({ vorhanden: { "ui.scrollbarFadeBeginDelay": 99 } });
  assert.equal(a.vorgaben.get("ui.useOverlayScrollbars"), 1);
  assert.equal(a.vorgaben.get("ui.scrollbarFadeBeginDelay"), 450);
  a.zurueck();
  assert.equal(a.vorgaben.get("ui.scrollbarFadeBeginDelay"), 99);
  assert.equal(a.vorgaben.get("ui.useOverlayScrollbars"), 1);
});
