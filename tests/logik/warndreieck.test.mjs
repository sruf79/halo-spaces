// Warndreieck der Ordnerliste: Inhalt von Popover und Tooltip je Zustand (api/kontostatus.js, kontoWarnInhalt)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function namen() {
  const { context } = lade();
  return Object.fromEntries(["kontoWarnInhalt", "kontoGroesse", "kontoZustand", "KONTO_WARN_KNOEPFE", "kontoHinweisTitel", "kalenderFehlerArt", "kalenderWarnInhalt"].map(n => [n, vm.runInContext(n, context)]));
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
  assert.deepEqual(Object.keys(KONTO_WARN_KNOEPFE).sort(), ["aktualisieren", "details", "einstellungen", "nochmal", "online"]);
});

test("Warndreieck: Postfach voll nur an der Kontoüberschrift, 75 bis 95 % nur als Tooltip", () => {
  const { kontoWarnInhalt, kontoZustand, kontoHinweisTitel } = namen();
  const voll = { prozent: 96, belegt: 4.8 * 1024 * 1024, gesamt: 5 * 1024 * 1024, speicher: true, stufe: "voll" };
  const z = kontoZustand("imap", { voll });
  assert.ok(kontoWarnInhalt(z, "Work", undefined, true));
  assert.equal(kontoWarnInhalt(z, "Work", undefined, false), null); // Konto unter All Inboxes, Archive …
  // Verbindungsfehler bleiben an allen Konten-Zeilen
  const v = kontoZustand("imap", { fehler: new Map([["verbindung", { text: "x" }]]) });
  assert.ok(kontoWarnInhalt(v, "Work", undefined, false));
  const hinweis = kontoZustand("imap", { voll: { ...voll, prozent: 82, stufe: "hinweis" } });
  assert.equal(kontoHinweisTitel(hinweis), "82% full");
  assert.equal(kontoHinweisTitel(z), null);
  assert.equal(kontoHinweisTitel(null), null);
});

test("Warndreieck: Kontingent nach Zahl der Mails nennt „messages“, Größen nicht", () => {
  const { kontoWarnInhalt, kontoZustand } = namen();
  const zahl = { prozent: 96, belegt: 9600, gesamt: 10000, speicher: false, stufe: "voll" };
  assert.equal(kontoWarnInhalt(kontoZustand("imap", { voll: zahl }), "Work").zeile, "Work is 96% full (9,600 of 10,000 messages).");
  const groesse = { prozent: 96, belegt: 4.8 * 1024 * 1024, gesamt: 5 * 1024 * 1024, speicher: true, stufe: "voll" };
  assert.doesNotMatch(kontoWarnInhalt(kontoZustand("imap", { voll: groesse }), "Work").zeile, /messages/);
});

test("Kalender-Dreieck: Art des Fehlers aus currentStatus und force-disabled", () => {
  const { kalenderFehlerArt } = namen();
  const codes = { lesen: 0x80780001, speichern: 0x80780002 };
  assert.equal(kalenderFehlerArt(0, false, codes), null);
  assert.equal(kalenderFehlerArt(undefined, false, codes), null);
  assert.equal(kalenderFehlerArt(0x80780001, false, codes), "lesen");
  assert.equal(kalenderFehlerArt(0x80780002, false, codes), "speichern");
  assert.equal(kalenderFehlerArt(0x804b000d, false, codes), "unbekannt");
  assert.equal(kalenderFehlerArt(0, true, codes), "nichtda"); // Erweiterung fehlt, gewinnt vor dem Status
  assert.equal(kalenderFehlerArt(0x80780001, true, codes), "nichtda");
  assert.equal(kalenderFehlerArt(0x80780001, false, {}), "unbekannt"); // ohne bekannte Codes nie geraten
});

test("Kalender-Dreieck: Text und Knöpfe je Art (Speichern: Refresh statt Try Again, fehlende Erweiterung ohne Knopf)", () => {
  const { kalenderWarnInhalt, KONTO_WARN_KNOEPFE } = namen();
  const lesen = kalenderWarnInhalt("lesen", "Work");
  assert.equal(lesen.zeile, "Cannot read Work.");
  assert.deepEqual([...lesen.knoepfe], ["nochmal"]);
  const speichern = kalenderWarnInhalt("speichern", "Work");
  assert.equal(speichern.zeile, "Cannot save to Work. Your last change may be missing.");
  assert.deepEqual([...speichern.knoepfe], ["aktualisieren"]);
  const nichtda = kalenderWarnInhalt("nichtda", "Work");
  assert.equal(nichtda.zeile, "Work is not available.");
  assert.deepEqual([...nichtda.knoepfe], []);
  const unbekannt = kalenderWarnInhalt("unbekannt", "Work");
  assert.equal(unbekannt.zeile, "There is a problem with Work.");
  assert.deepEqual([...unbekannt.knoepfe], ["aktualisieren"]);
  assert.equal(kalenderWarnInhalt(null, "Work"), null);
  assert.equal(KONTO_WARN_KNOEPFE.aktualisieren, "Refresh");
});
