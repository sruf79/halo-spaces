// Scrollleiste bleibt nur mit der Systemwahl „immer anzeigen“ stehen (Mac, Windows, Linux)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { leistenImmer } = lade();

test("Scrollleiste: stehend nur mit der Systemwahl „immer“", () => {
  assert.equal(leistenImmer("Darwin", "Always"), true);
  for (const e of ["Automatic", "WhenScrolling", null]) assert.equal(leistenImmer("Darwin", e), false);
  assert.equal(leistenImmer("WINNT", "Always"), true);
  assert.equal(leistenImmer("WINNT", null), false);
  assert.equal(leistenImmer("Linux", "Always"), true);
  assert.equal(leistenImmer("Linux", null), false);
});

test("Scrollleiste: ctypes-Modul von moz-src (163) oder resource (153, 161), beide fehlen wirft", () => {
  const { ladeCtypes } = lade();
  const modul = { ctypes: {} };
  const ohne = adresse => { throw new Error(`fehlt: ${adresse}`); };
  assert.equal(ladeCtypes(a => (a.startsWith("moz-src:") ? modul : ohne(a))), modul);
  assert.equal(ladeCtypes(a => (a.startsWith("resource:") ? modul : ohne(a))), modul);
  assert.throws(() => ladeCtypes(ohne), /fehlt/);
});

// Nachgestelltes GTK: value = Wert von gtk-overlay-scrolling, undefined = diese GTK-Version kennt die Einstellung nicht
// (GLib lässt den übergebenen Wert dann unverändert); settings false = keine Anzeige, fehlt = Bibliothek nicht da
function gtkAttrappe({ value, settings = true, fehlt = null }) {
  const offen = new Set(), gelesen = [];
  const fn = {
    gtk_settings_get_default: () => ({ isNull: () => !settings }),
    g_value_init: v => { v.wert = 0; },
    g_value_set_boolean: (v, an) => { v.wert = an; },
    g_object_get_property: (s, name, v) => { gelesen.push(name); if (value !== undefined) v.wert = value ? 1 : 0; },
    g_value_get_boolean: v => v.wert,
  };
  const typ = () => Object.assign(function () { this.address = () => this; }, { array: () => typ(), ptr: {} });
  const ctypes = { default_abi: {}, voidptr_t: typ(), size_t: typ(), int64_t: typ(), void_t: typ(), int: typ(), char: typ(), StructType: function () { return typ(); },
    open: name => {
      if (name == fehlt) throw new Error(`couldn't open library ${name}`);
      offen.add(name);
      return { declare: n => fn[n], close: () => offen.delete(name) };
    } };
  const { context } = lade({ os: "Linux" });
  context.ChromeUtils.importESModule = () => ({ ctypes });
  return { wahl: vm.runInContext("Rollbalken", context).einstellung(), offen: offen.size, gelesen };
}

test("Scrollleiste: Linux liest „immer anzeigen“ aus GTK und gibt die Bibliotheken wieder frei", () => {
  assert.deepEqual(gtkAttrappe({ value: false }), { wahl: "Always", offen: 0, gelesen: ["gtk-overlay-scrolling"] });
  assert.deepEqual(gtkAttrappe({ value: true }), { wahl: null, offen: 0, gelesen: ["gtk-overlay-scrolling"] });
});

test("Scrollleiste: Linux ohne die Einstellung (älteres GTK), ohne Anzeige oder ohne GTK 3 bleibt beim Ausblenden", () => {
  assert.deepEqual(gtkAttrappe({}), { wahl: null, offen: 0, gelesen: ["gtk-overlay-scrolling"] });
  assert.deepEqual(gtkAttrappe({ value: false, settings: false }), { wahl: null, offen: 0, gelesen: [] });
  assert.deepEqual(gtkAttrappe({ value: false, fehlt: "libgtk-3.so.0" }), { wahl: null, offen: 0, gelesen: [] });
  assert.deepEqual(gtkAttrappe({ value: false, fehlt: "libgobject-2.0.so.0" }), { wahl: null, offen: 0, gelesen: [] });
});

// Der Abschnitt aus EnhancerOberflaeche, der das Stilblatt der stehenden Leiste setzt, unverändert herausgeschnitten:
// Linux meldet keinen Wechsel der Einstellung, dort liest das Aktivieren eines Hauptfensters neu
function leistenLauf(os, wahl) {
  const quelle = readFileSync(new URL("../../extension/api/oberflaeche.js", import.meta.url), "utf8");
  const a = quelle.indexOf("const immer = Services.io.newURI("), b = quelle.indexOf("// Textmails in der Systemschrift", a);
  assert.ok(a > 0 && b > a, "Abschnitt der stehenden Leiste nicht gefunden");
  const { context } = lade({ os });
  const s = { wahl, blatt: false, fenster: null, themen: new Set(), restorers: [] };
  const sss = { AGENT_SHEET: 0, sheetRegistered: () => s.blatt, loadAndRegisterSheet: () => { s.blatt = true; }, unregisterSheet: () => { s.blatt = false; } };
  Object.assign(context.Services.obs, { addObserver: (o, t) => s.themen.add(t), removeObserver: (o, t) => s.themen.delete(t) });
  context.ExtensionSupport = { registerWindowListener: (id, h) => { s.fenster = h; }, unregisterWindowListener: () => { s.fenster = null; } };
  vm.runInContext("Rollbalken", context).einstellung = () => s.wahl;
  vm.runInContext(`(function (sss) { ${quelle.slice(a, b)} })`, context).call({ restorers: s.restorers }, sss);
  return s;
}
const hauptfenster = () => {
  const hoerer = new Set();
  return { hoerer, addEventListener: (t, fn) => hoerer.add(fn), removeEventListener: (t, fn) => hoerer.delete(fn), aktiv: () => hoerer.forEach(fn => fn()) };
};

test("Scrollleiste: unter Linux folgt die stehende Leiste der Einstellung, sobald ein Hauptfenster nach vorn kommt", () => {
  const s = leistenLauf("Linux", null), w = hauptfenster(), zu = hauptfenster();
  assert.equal(s.blatt, false);
  s.fenster.onLoadWindow(w);
  s.fenster.onLoadWindow(zu);
  s.wahl = "Always";
  w.aktiv();
  assert.equal(s.blatt, true);
  w.aktiv();
  assert.equal(s.blatt, true);
  s.wahl = null;
  w.aktiv();
  assert.equal(s.blatt, false);
  s.fenster.onUnloadWindow(zu);
  assert.equal(zu.hoerer.size, 0);
  // Abschalten: Stilblatt weg, kein Hörer bleibt an offenen Fenstern
  s.wahl = "Always";
  w.aktiv();
  s.restorers.forEach(fn => fn());
  assert.deepEqual([s.blatt, w.hoerer.size, s.fenster, s.themen.size], [false, 0, null, 0]);
});

test("Scrollleiste: am Mac und unter Windows kein Hörer je Fenster, die Wahl gilt gleich beim Start", () => {
  for (const os of ["Darwin", "WINNT"]) {
    const s = leistenLauf(os, "Always");
    assert.deepEqual([s.blatt, s.fenster], [true, null], os);
  }
});
