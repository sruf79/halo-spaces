// Übersetzungstabellen: jede Sprache kennt dieselben Texte; Platzhalter bleiben erhalten
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lade } from "./lader.mjs";

// bewusst nur in einzelnen Tabellen (Deutsch: „Updates“ heißt gleich; „en“ nur in der deutschen)
const AUSNAHMEN = new Set(["en", "Updates"]);

test("Texte: Französisch, Spanisch und Italienisch haben dieselben Schlüssel wie Deutsch", () => {
  const x = lade();
  const de = Object.keys(x.DE).filter(k => !AUSNAHMEN.has(k));
  for (const lang of ["FR", "ES", "IT"]) {
    const t = x[lang];
    const fehlt = de.filter(k => !(k in t));
    const zuviel = Object.keys(t).filter(k => !(k in x.DE) && !AUSNAHMEN.has(k));
    assert.deepEqual(fehlt, [], `${lang}: fehlende Übersetzungen`);
    assert.deepEqual(zuviel, [], `${lang}: Texte ohne deutsche Übersetzung`);
  }
});

test("Texte: Platzhalter {…} stehen auch in jeder Übersetzung, keine leeren Texte", () => {
  const x = lade();
  for (const lang of ["DE", "FR", "ES", "IT"]) {
    for (const [en, text] of Object.entries(x[lang])) {
      assert.ok(String(text).trim(), `${lang}: leer für „${en}“`);
      const want = (en.match(/\{\w+\}/g) || []).sort().join();
      const have = (String(text).match(/\{\w+\}/g) || []).sort().join();
      assert.equal(have, want, `${lang}: Platzhalter in „${en}“`);
    }
  }
});

test("Texte: tr() übersetzt und setzt Platzhalter ein, unbekannte Texte bleiben englisch", () => {
  const de = lade({ locale: "de-DE" });
  assert.equal(de.tr("New List"), "Neue Liste");
  assert.equal(de.tr("Kein Schlüssel {n}", { n: 3 }), "Kein Schlüssel 3");
  const en = lade({ locale: "en-US" });
  assert.equal(en.tr("New List"), "New List");
});

test("Texte: „None|priority“, „None|lines“ und „New List|tasks“ haben das richtige Geschlecht, Englisch ohne Zusatz", () => {
  for (const [loc, keine, liste] of [["es-ES", "Ninguna", "Nueva lista"], ["it-IT", "Nessuna", "Nuovo elenco"], ["fr-FR", "Aucune", "Nouvelle liste"], ["de-DE", "Keine", "Neue Liste"]]) {
    const x = lade({ locale: loc });
    assert.equal(x.tr("None|priority"), keine);
    assert.equal(x.tr("None|lines"), keine);
    assert.equal(x.tr("New List|tasks"), liste);
  }
  const en = lade({ locale: "en-US" });
  assert.equal(en.tr("None|priority"), "None");
  assert.equal(en.tr("New List|tasks"), "New List");
  assert.equal(lade({ locale: "it-IT" }).tr("None"), "Nessuno");
});

test("Texte: „Version {v}“ und der iCloud-Listenhinweis sind in allen vier Sprachen übersetzt, calendarNote ohne Sprachweiche", () => {
  const liste = { name: "Einkauf ⚠️", uri: { host: "p01-caldav.icloud.com" } };
  for (const [loc, version, teil] of [["de-DE", "Version 3.1", "Erinnerungen-App"], ["fr-FR", "Version 3.1", "app Rappels"], ["es-ES", "Versión 3.1", "app Recordatorios"], ["it-IT", "Versione 3.1", "app Promemoria"], ["en-US", "Version 3.1", "Reminders app"]]) {
    const x = lade({ locale: loc });
    assert.equal(x.tr("Version {v}", { v: "3.1" }), version);
    assert.ok(x.calendarNote(liste).includes(teil), `${loc}: iCloud-Hinweis`);
  }
  const x = lade({ locale: "fr-FR" });
  assert.equal(x.calendarNote({ name: "Einkauf", uri: { host: "p01-caldav.icloud.com" } }), null);
});

test("Texte: „New List…“ im Menü Ablage heißt auf Italienisch „Nuovo elenco…“ wie in den Aufgaben, Englisch bleibt", () => {
  assert.equal(lade({ locale: "it-IT" }).tr("New List…"), "Nuovo elenco…");
  assert.equal(lade({ locale: "fr-FR" }).tr("New List…"), "Nouvelle liste…");
  assert.equal(lade({ locale: "en-US" }).tr("New List…"), "New List…");
});

// Info-Fenster mit Knöpfen von 196 px (UOfiM): kurze Knopftexte, der volle Text bleibt als Tooltip
const KNOPF_NEU = ["Check for Updates|button", "Checking …", "Up to date", "No connection", "Installed ✓", "Installation failed|short", "Link copied ✓"];

test("Texte: die kurzen Knopftexte des Info-Fensters sind in allen vier Sprachen übersetzt, Englisch ohne Zusatz", () => {
  const x = lade();
  for (const lang of ["DE", "FR", "ES", "IT"]) {
    const fehlt = KNOPF_NEU.filter(k => !(k in x[lang]));
    assert.deepEqual(fehlt, [], `${lang}: fehlende Knopftexte`);
  }
  const en = lade({ locale: "en-US" });
  assert.equal(en.tr("Check for Updates|button"), "Check for Updates");
  assert.equal(en.tr("Installation failed|short"), "Installation failed");
  assert.equal(lade({ locale: "de-DE" }).tr("Installation failed|short"), "Nicht installiert");
});

// grobe Wache: alles, was im Knopf des Info-Fensters stehen kann, höchstens 24 Zeichen
// („Install version {v}“ bewusst nicht, das misst die Geräteprüfung)
const KNOPF_ALLE = [...KNOPF_NEU, "Settings…", "Send Feedback", "Say Thanks", "Recommend", "Installing …", "Copying not possible"];

test("Texte: Knopftexte des Info-Fensters sind in allen fünf Sprachen höchstens 24 Zeichen lang", () => {
  for (const [loc, tab] of [["en-US", null], ["de-DE", "DE"], ["fr-FR", "FR"], ["es-ES", "ES"], ["it-IT", "IT"]]) {
    const x = lade({ locale: loc });
    for (const k of KNOPF_ALLE) {
      // ohne Übersetzung zeigte tr() still den englischen Text: das zählt hier als Fehler
      assert.ok(!tab || k in x[tab], `${loc}: „${k}“ fehlt`);
      const text = x.tr(k);
      assert.ok([...text].length <= 24, `${loc}: „${text}“ (${k}) ist länger als 24 Zeichen`);
    }
  }
});

// Zeile „Time Zone“ im Schnellfenster und Schalter in Einstellungen › Calendar (N19)
test("Texte: Zeitzone im Schnellfenster und ihr Schalter sind in allen vier Sprachen übersetzt", () => {
  const x = lade();
  const NEU = ["Time Zone", "Other…", "Time zone support", "Choose a time zone for each event."];
  for (const lang of ["DE", "FR", "ES", "IT"]) {
    assert.deepEqual(NEU.filter(k => !(k in x[lang])), [], `${lang}: fehlende Texte`);
  }
});

// Zeile „Priority“ und Karte „Category“ im Schnellfenster (N17, N18)
test("Texte: Priorität und Kategorie im Schnellfenster sind in allen vier Sprachen übersetzt", () => {
  const x = lade();
  const NEU = ["None|priority", "High priority", "Medium priority", "Low priority", "Add Category", "None|category"];
  for (const lang of ["DE", "FR", "ES", "IT"]) {
    assert.deepEqual(NEU.filter(k => !(k in x[lang])), [], `${lang}: fehlende Texte`);
  }
  assert.equal(lade({ locale: "en-US" }).tr("None|category"), "None");
  assert.equal(lade({ locale: "es-ES" }).tr("None|category"), "Ninguna");
  assert.equal(lade({ locale: "it-IT" }).tr("None|category"), "Nessuna");
  assert.equal(lade({ locale: "de-DE" }).tr("High priority"), "Hohe Priorität");
});

test("Texte: „Custom“ (Wiederholung, Erinnerung) heißt deutsch „Benutzerdefiniert“, nicht „Eigene“ (Board …U7A88)", () => {
  assert.equal(lade({ locale: "de-DE" }).tr("Custom"), "Benutzerdefiniert");
  assert.equal(lade({ locale: "de-DE" }).tr("Custom…"), "Benutzerdefiniert…");
  assert.equal(lade({ locale: "en-US" }).tr("Custom"), "Custom");
});

test("UxmvM: „Reminder Not Set“ nach designer 25.12.2026", () => {
  const x = lade();
  assert.equal(x.DE["Reminder Not Set"], "Erinnerung nicht gesetzt");
  assert.equal(x.FR["Reminder Not Set"], "Rappel non défini");
  assert.equal(x.ES["Reminder Not Set"], "Recordatorio no establecido");
  assert.equal(x.IT["Reminder Not Set"], "Promemoria non impostato");
});

test("UOfiM: Update-Knopf „Install version {v}“ nennt nur Version und Tätigkeitswort (designer 25.12.2026)", () => {
  const x = lade();
  assert.equal(x.DE["Install version {v}"], "{v} installieren");
  assert.equal(x.FR["Install version {v}"], "Installer {v}");
  assert.equal(x.ES["Install version {v}"], "Instalar {v}");
  assert.equal(x.IT["Install version {v}"], "Installa {v}");
});

test("Texte: kein Schlüssel steht in einer Tabelle zweimal (im Quelltext gelesen, im geladenen Objekt ist ein doppelter schon verschwunden)", () => {
  const quelle = readFileSync(fileURLToPath(new URL("../../extension/api/texte.js", import.meta.url)), "utf8");
  for (const [, name, koerper] of quelle.matchAll(/^const (DE|FR|ES|IT) = \{\n([\s\S]*?)^\};/gm)) {
    const keys = [...koerper.matchAll(/^ {2}"((?:[^"\\]|\\.)*)":/gm)].map(m => m[1]);
    const doppelt = keys.filter((k, i) => keys.indexOf(k) != i);
    assert.deepEqual(doppelt, [], `${name}: doppelte Schlüssel`);
  }
});

test("Texte: jeder deutsche Schlüssel kommt wörtlich in einer Datei unter extension/ vor (außer den zusammengesetzten Formen)", () => {
  const wurzel = fileURLToPath(new URL("../../extension/", import.meta.url));
  const alle = [];
  const geh = dir => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name != "vendor" && e.name != "icons") geh(p);
      } else if (/\.(js|mjs|html|xhtml|json)$/.test(e.name) && e.name != "texte.js") {
        alle.push(readFileSync(p, "utf8"));
      }
    }
  };
  geh(wurzel);
  const code = alle.join("\n");
  const x = lade();
  // zusammengesetzt im Code: „Hide|Show Folder List“ (tr((shown ? "Hide " : "Show ") + name)), Erinnerungsabstände, Wiederholungen
  const zusammen = [/^(Hide|Show) /, /^(1|\{n\}) (minutes?|hours?|days?)( before| after)$/, /^Every (\{n\} )?(days?|weeks?|months?|years?)$/];
  const unbenutzt = Object.keys(x.DE).filter(k => {
    const teil = k.split("|")[0];
    if (zusammen.some(re => re.test(k))) return false;
    // nur von tests/logik/verwerfen.test.mjs benutzt (Mechanismus „Schlüssel|Zusatz“), im Code steht „Archive“ ohne Zusatz
    if (k == "Archive|folder") return false;
    return !code.includes(JSON.stringify(k).slice(1, -1)) && !code.includes(JSON.stringify(teil).slice(1, -1) + "|");
  });
  assert.deepEqual(unbenutzt, [], "Schlüssel ohne Fundstelle im Code");
});
