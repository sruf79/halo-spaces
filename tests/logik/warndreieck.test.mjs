// Warndreieck der Ordnerliste: Inhalt von Popover und Tooltip je Zustand (api/kontostatus.js, kontoWarnInhalt)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function namen() {
  const { context } = lade();
  return Object.fromEntries(["kontoWarnInhalt", "kontoGroesse", "kontoZustand", "KONTO_WARN_KNOEPFE"].map(n => [n, vm.runInContext(n, context)]));
}

test("Warndreieck: offline gewählt oder ohne Netz, je eine Zeile und ein Knopf", () => {
  const { kontoWarnInhalt, kontoZustand } = namen();
  const gewaehlt = kontoWarnInhalt(kontoZustand("imap", { offline: "gewaehlt" }), "Google");
  assert.equal(gewaehlt.zeile, "You are offline.");
  assert.deepEqual([...gewaehlt.knoepfe], ["online"]);
  const netz = kontoWarnInhalt(kontoZustand("rss", { offline: "netz" }), "Blogs");
  assert.equal(netz.zeile, "No internet connection.");
  assert.deepEqual([...netz.knoepfe], ["nochmal"]);
});

test("Warndreieck: Verbindung, Zertifikat und Anmeldung mit Kontonamen, Thunderbirds Text klein darunter", () => {
  const { kontoWarnInhalt, kontoZustand } = namen();
  const fehler = (art, angabe) => kontoZustand("imap", { fehler: new Map([[art, angabe]]) });
  const v = kontoWarnInhalt(fehler("verbindung", { text: "Connection to server imap.a.com timed out." }), "iCloud");
  assert.equal(v.zeile, "Cannot connect to iCloud.");
  assert.equal(v.text, "Connection to server imap.a.com timed out.");
  assert.deepEqual([...v.knoepfe], ["nochmal", "einstellungen"]);
  const l10n = { id: "cert-error-expired", args: { hostname: "a.com" } };
  const z = kontoWarnInhalt(fehler("zertifikat", { l10n }), "iCloud");
  assert.equal(z.zeile, "Cannot connect securely to iCloud.");
  assert.equal(z.l10n, l10n);
  assert.deepEqual([...z.knoepfe], ["nochmal", "einstellungen"]);
  const a = kontoWarnInhalt(fehler("anmeldung", { text: "Login to server a.com with username anna failed." }), "iCloud");
  assert.equal(a.zeile, "Cannot sign in to iCloud.");
  assert.match(a.text, /anna failed/);
});

test("Warndreieck: Postfach voll mit Größe, Hinweis unter der Schwelle und lokale Ordner ohne Dreieck", () => {
  const { kontoWarnInhalt, kontoZustand, kontoGroesse } = namen();
  const voll = { prozent: 96, belegt: 4.8 * 1024 * 1024, gesamt: 5 * 1024 * 1024, speicher: true, stufe: "voll" };
  const v = kontoWarnInhalt(kontoZustand("imap", { voll }), "Work");
  assert.equal(v.zeile, "Work is 96% full (4.8 GB of 5 GB).");
  assert.deepEqual([...v.knoepfe], ["details"]);
  assert.equal(kontoWarnInhalt(kontoZustand("imap", { voll: { ...voll, prozent: 82, stufe: "hinweis" } }), "Work"), null);
  assert.equal(kontoWarnInhalt(kontoZustand("none", { offline: "gewaehlt" }), "Local Folders"), null);
  assert.equal(kontoWarnInhalt(null, "Work"), null);
  assert.equal(kontoGroesse(512), "512 KB");
  assert.equal(kontoGroesse(1536), "1.5 MB");
});

test("Warndreieck: jeder Knopf hat eine Beschriftung", () => {
  const { KONTO_WARN_KNOEPFE } = namen();
  assert.deepEqual(Object.keys(KONTO_WARN_KNOEPFE).sort(), ["details", "einstellungen", "nochmal", "online"]);
});
