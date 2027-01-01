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

test("Texte: die Zeile „Priority“ der Aufgaben-Info nennt den leeren Wert mit „None|priority“", () => {
  const quelle = readFileSync(new URL("../../extension/api/aufgabeninfo.js", import.meta.url), "utf8");
  assert.match(quelle, /row\("star", "Priority", [^\n]*, null, "None\|priority"\),/);
  assert.match(quelle, /v\.textContent = tr\(none\);/);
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
test("Texte: bei der Zahl 1 Einzahl, bei 2 Mehrzahl (Import, Archiv, „+1 weitere“) in DE/FR/ES/IT", () => {
  // je Sprache: Mehrzahlwörter, die bei 1 nicht vorkommen dürfen
  const mehrzahl = { de: /Nachrichten|Mails|Ordnern|Kontakte|Termine/, fr: /messages|dossiers|contacts|événements|autres|importés|copiés|archivés|présents/,
    es: /mensajes|carpetas|contactos|eventos|importados|copiados|archivados|destacados/, it: /messaggi|cartelle|contatti|eventi|importati|copiati|archiviati|speciali|altri/ };
  // ganze Wörter (sonst trifft „messaggi“ auch „messaggio“)
  for (const k of Object.keys(mehrzahl)) {
    mehrzahl[k] = new RegExp(`(?<!\\p{L})(?:${mehrzahl[k].source})(?!\\p{L})`, "u");
  }
  const locale = { de: "de-DE", fr: "fr-FR", es: "es-ES", it: "it-IT" };
  const faelle = x => [
    n => x.trn("{n} message imported in {folders}.", "{n} messages imported in {folders}.", n, { folders: x.foldersText(n, "into") }),
    n => x.trn("{n} message copied in {folders}.", "{n} messages copied in {folders}.", n, { folders: x.foldersText(n) }),
    n => x.trn("{n} message in {folders}", "{n} messages in {folders}", n, { folders: x.foldersText(n) }),
    n => x.trn("{n} contact", "{n} contacts", n),
    n => x.trn("{n} event or task", "{n} events and tasks", n),
    n => x.trn("{n} message was already there.", "{n} messages were already there.", n),
    n => x.trn("{n} contact was already there.", "{n} contacts were already there.", n),
    n => x.trn("{n} event or task was already there.", "{n} events and tasks were already there.", n),
    n => x.trn("{n} contact added to the address book {name}.", "{n} contacts added to the address book {name}.", n, { name: "X" }),
    n => x.trn("{n} event or task added to the calendar {name}.", "{n} events and tasks added to the calendar {name}.", n, { name: "X" }),
    n => x.trn("{n} message was already archived.", "{n} messages were already archived.", n),
    n => x.trn("{n} message could not be copied.", "{n} messages could not be copied.", n),
    n => x.trn("Archiving {folder}… {n} message", "Archiving {folder}… {n} messages", n, { folder: "X" }),
    n => x.trn("Downloading {n} starred message from {folder}.", "Downloading {n} starred messages from {folder}.", n, { folder: "X" }),
    n => x.trn("+{n} more|one", "+{n} more", n),
    n => x.tr("{a} and {b} copied.", { a: x.trn("{n} contact", "{n} contacts", n), b: x.trn("{n} event", "{n} events", n) }),
  ];
  for (const lang of Object.keys(locale)) {
    const x = lade({ locale: locale[lang] });
    faelle(x).forEach((f, i) => {
      const eins = f(1), zwei = f(2);
      // Fall 15 (zwei Dinge zusammen) darf im Partizip Mehrzahl tragen
      i === 15 || assert.ok(!mehrzahl[lang].test(eins), `${lang} Fall ${i}: Mehrzahl bei 1: „${eins}“`);
      assert.ok(!/\{\w+\}/.test(eins + zwei), `${lang} Fall ${i}: offener Platzhalter`);
      assert.notEqual(eins, zwei, `${lang} Fall ${i}: gleich bei 1 und 2`);
      assert.match(eins, /1/, `${lang} Fall ${i}: Zahl fehlt bei 1`);
    });
    assert.match(x.foldersText(1), /^1 /);
    assert.match(x.foldersText(3, "into"), /^3 /);
  }
  const de = lade({ locale: "de-DE" });
  assert.equal(de.trn("{n} message imported in {folders}.", "{n} messages imported in {folders}.", 1, { folders: de.foldersText(1, "into") }), "1 Nachricht in 1 Ordner importiert.");
  assert.equal(de.trn("{n} message copied in {folders}.", "{n} messages copied in {folders}.", 12, { folders: de.foldersText(1) }), "12 Nachrichten in 1 Ordner kopiert.");
  assert.equal(de.trn("{n} message copied in {folders}.", "{n} messages copied in {folders}.", 12, { folders: de.foldersText(3) }), "12 Nachrichten in 3 Ordnern kopiert.");
  assert.equal(de.tr("{a} and {b} copied.", { a: "1 Kontakt", b: "1 Termin" }), "1 Kontakt und 1 Termin kopiert.");
  assert.equal(lade({ locale: "fr-FR" }).trn("+{n} more|one", "+{n} more", 1), "+1 autre");
  assert.equal(lade({ locale: "it-IT" }).trn("+{n} more|one", "+{n} more", 1), "+1 altro");
});

test("Texte: Code benutzt für Zahlsätze trn(), keine alten Zwei-Zahlen-Texte mehr", () => {
  const x = lade();
  for (const alt of ["{n} messages imported in {f} folders.", "{n} messages in {f} folders", "{n} messages copied in {f} folders.", "{n} contacts and {e} events copied."]) {
    for (const lang of ["DE", "FR", "ES", "IT"]) {
      assert.ok(!(alt in x[lang]), `${lang}: alter Schlüssel „${alt}“ noch da`);
      }
    }
  });

test("Texte: Import- und Archivtexte nennen den Namen aus localFoldersName() („Auf meinem Mac“, in anderen Sprachen Thunderbirds Namen)", () => {
  const SCHLUESSEL = ["The messages are copied to {local} under {target}. The Outlook data file stays unchanged.",
    "The copy goes to {local}. Only subscribed folders are copied; Trash, Spam, Drafts, Templates and Outbox are left out.",
    "The archive is in {local} under {target}. As of {time}. It does not contain unsubscribed folders, Trash, Junk, Drafts, Templates, Outbox or mail that arrived after {time}. Folders without a check mark are incomplete. A check mark only confirms the messages Thunderbird had already downloaded on this device. Before you remove the account, open every important folder in the archive and compare.",
    "The copy is in {local} under {target}, as of {time}. Not included: Trash, Junk, Drafts, Templates, Outbox and unsubscribed folders. Don't remove the account yet."];
  for (const [loc, os, name] of [["de-DE", "Darwin", "Auf meinem Mac"], ["de-DE", "WINNT", "Auf diesem Computer"], ["en-US", "Darwin", "On My Mac"], ["fr-FR", "Darwin", "Dossiers locaux"], ["es-ES", "Darwin", "Carpetas locales"], ["it-IT", "Darwin", "Cartelle locali"]]) {
    const x = lade({ locale: loc, os });
    x.context.MailServices = { accounts: { localFoldersServer: { prettyName: name } } };
    assert.equal(x.localFoldersName(), name);
    for (const k of SCHLUESSEL) {
      // ohne Übersetzung zeigte tr() still den englischen Text
      const tab = { de: "DE", fr: "FR", es: "ES", it: "IT" }[loc.slice(0, 2)];
      assert.ok(!tab || k in x[tab], `${loc}: Schlüssel fehlt: ${k}`);
      const text = x.tr(k, { local: x.localFoldersName(), target: "Z", account: "A", time: "9:00" });
      assert.ok(text.includes(name), `${loc}/${os}: ${text}`);
      assert.ok(!/Lokale Ordner|Local Folders|lokalen Ordner|Dossiers locaux|Carpetas locales|Cartelle locali/.test(text.replace(name, "")), `${loc}: fester Name im Text: ${text}`);
    }
  }
});

test("Texte: localFoldersName() wirft nicht, wenn das Profil keine lokalen Ordner hat (FR/ES/IT „Local Folders“)", () => {
  for (const loc of ["fr-FR", "es-ES", "it-IT"]) {
    const x = lade({ locale: loc });
    // Thunderbird wirft beim Lesen von localFoldersServer, solange es keine lokalen Ordner gibt
    x.context.MailServices = { accounts: { get localFoldersServer() { throw new Error("NS_ERROR_UNEXPECTED"); } } };
    assert.equal(x.localFoldersName(), "Local Folders", loc);
  }
  // Deutsch und Englisch fragen Thunderbird gar nicht
  const de = lade({ locale: "de-DE", os: "Darwin" });
  de.context.MailServices = { accounts: { get localFoldersServer() { throw new Error("NS_ERROR_UNEXPECTED"); } } };
  assert.equal(de.localFoldersName(), "Auf meinem Mac");
});

test("Texte: Sammel-Korrektur Deutsch (Heute-Leiste, Website, E-Mails, Werbung, Abgebrochen, sichern …), toter Schlüssel „en“ entfernt", () => {
  const x = lade();
  for (const [k, soll] of [
    ["Weather in the Today Pane", "Wetter in der Heute-Leiste"],
    ["Weather in the Today Pane?", "Wetter in der Heute-Leiste?"],
    ["halo.spaces Settings", "halo.spaces-Einstellungen"],
    ["Canceled", "Abgebrochen"],
    ["You unsubscribed from this mailing list.", "Du hast dich von diesem Verteiler abgemeldet."],
    ["Follow-Up Suggestions", "Vorschläge zum Nachfassen"],
    ["on date", "am Datum"],
    ["Website", "Website"],
    ["Website …", "Website …"],
    ["Move to List", "In Liste verschieben"],
    ["Save Attachment", "Anhang sichern"],
    ["The copy goes to {local}. Only subscribed folders are copied; Trash, Spam, Drafts, Templates and Outbox are left out.", "Die Kopie kommt nach „{local}“. Kopiert werden nur abonnierte Ordner; Papierkorb, Werbung, Entwürfe, Vorlagen und Postausgang werden ausgelassen."],
    ["{n} message in {folders}", "{n} E-Mail in {folders}"],
    ["{n} messages in {folders}", "{n} E-Mails in {folders}"],
    ["Messages in system font", "E-Mails in Systemschrift"],
    ["Tint unread messages", "Ungelesene E-Mails hinterlegen"],
    ["Above the inbox: your messages that got no reply.", "Über dem Posteingang: eigene E-Mails ohne Antwort."],
    ["Received and sent messages together.", "Empfangene und gesendete E-Mails zusammen."],
    ["Light accent color behind unread messages.", "Helle Akzentfarbe hinter ungelesenen E-Mails."],
    ["Time to take a sent message back.", "Zeit, um eine gesendete E-Mail zurückzuholen."],
    ["Thunderbird recolors HTML messages carefully. Images stay as they are.", "Thunderbird färbt HTML-E-Mails behutsam um. Bilder bleiben, wie sie sind."],
    ["Messages with their own font keep it. Off: Thunderbird’s fonts.", "E-Mails mit eigener Schrift behalten sie. Aus: Schriften von Thunderbird."],
    ["Only messages from this folder. Turn on Global Search to include your replies from Sent.", "Nur E-Mails aus diesem Ordner. Schalte die globale Suche ein, um auch deine Antworten aus „Gesendet“ zu sehen."],
  ]) {
    assert.equal(x.DE[k], soll, k);
  }
  assert.ok(!("en" in x.DE), "toter Schlüssel „en“");
});

test("Texte: Sammel-Korrektur Französisch (calendrier, volet Aujourd’hui, réglages, transféré, Programmer, weibliche Aufgabenlisten), kein Leerzeichen vor „…“", () => {
  const x = lade();
  for (const [k, soll] of [
    ["Import messages, contacts, and calendars from an Outlook data file (PST).", "Importer les messages, contacts et calendriers depuis un fichier de données Outlook (PST)."],
    ["Re-creates the calendars once.", "Recrée les calendriers une fois."],
    ["e.g. calendar.example.com", "p. ex. calendrier.example.com"],
    ["Weather in the Today Pane", "Météo dans le volet Aujourd’hui"],
    ["Weather in the Today Pane?", "Météo dans le volet Aujourd’hui ?"],
    ["Open Settings", "Ouvrir les réglages"],
    ["Open System Settings", "Ouvrir les Réglages système"],
    ["Bcc Address Field", "Champ d’adresse Cci"],
    ["Reply-To Address Field", "Champ d’adresse Répondre à"],
    ["Begin forwarded message:", "Début du message transféré :"],
    ["Schedule", "Programmer"],
    ["One per line: keyword = emoji or symbol. They take precedence. Nothing after “=”: no emoji.", "Un par ligne : mot-clé = emoji ou symbole. Ils sont prioritaires. Rien après « = » : pas d’emoji."],
    ["Scheduled", "Programmées"],
    ["Completed", "Terminées"],
    ["Important", "Importantes"],
  ]) {
    assert.equal(x.FR[k], soll, k);
  }
  assert.deepEqual(Object.values(x.FR).filter(v => v.includes(" …")), [], "FR: Leerzeichen vor „…“");
});

test("Texte: Sammel-Korrektur Spanisch (tú statt usted, correo no deseado, weibliche Aufgabenlisten, «…»), kein Leerzeichen vor „…“", () => {
  const x = lade();
  for (const [k, soll] of [
    ["A scheduled message was not sent. It is in Drafts: open it and send it again.", "Un mensaje programado no se envió. Está en Borradores: ábrelo y envíalo de nuevo."],
    ["The message was kept in the Outbox.", "El mensaje sigue en la bandeja de salida."],
    ["Scheduled", "Programadas"],
    ["Completed", "Completadas"],
    ["Show Address Book “{name}”", "Mostrar la libreta de direcciones «{name}»"],
    ["Mark as Spam", "Marcar como correo no deseado"],
    ["Mark as Not Spam", "Marcar como correo deseado"],
    ["The copy goes to {local}. Only subscribed folders are copied; Trash, Spam, Drafts, Templates and Outbox are left out.", "La copia va a «{local}». Solo se copian las carpetas suscritas; papelera, correo no deseado, borradores, plantillas y bandeja de salida no se incluyen."],
    ["Open System Settings", "Abrir Ajustes del sistema"],
  ]) {
    assert.equal(x.ES[k], soll, k);
  }
  assert.deepEqual(Object.values(x.ES).filter(v => v.includes(" …")), [], "ES: Leerzeichen vor „…“");
});

test("Texte: Sammel-Korrektur Italienisch („Di’ grazie“, tu statt Lei, indesiderata, weibliche Aufgabenlisten, «…»), kein Leerzeichen vor „…“", () => {
  const x = lade();
  for (const [k, soll] of [
    ["Say Thanks", "Di’ grazie"],
    ["Scheduled", "Programmate"],
    ["Completed", "Completate"],
    ["Show Address Book “{name}”", "Mostra la rubrica «{name}»"],
    ["“{title}” couldn’t be saved to “{calendar}”.", "Impossibile salvare «{title}» in «{calendar}»."],
    ["Messages in system font", "Messaggi nel carattere di sistema"],
    ["Offline", "Offline"],
    ["Schedule", "Programma"],
    ["A scheduled message was not sent. It is in Drafts: open it and send it again.", "Un messaggio programmato non è stato inviato. Si trova nelle bozze: aprilo e invialo di nuovo."],
    ["Mark as Spam", "Segna come indesiderata"],
    ["Mark as Not Spam", "Segna come non indesiderata"],
    ["The copy goes to {local}. Only subscribed folders are copied; Trash, Spam, Drafts, Templates and Outbox are left out.", "La copia va in «{local}». Vengono copiate solo le cartelle sottoscritte; cestino, posta indesiderata, bozze, modelli e posta in uscita sono esclusi."],
    ["Open System Settings", "Apri Impostazioni di sistema"],
  ]) {
    assert.equal(x.IT[k], soll, k);
  }
  assert.deepEqual(Object.values(x.IT).filter(v => v.includes(" …")), [], "IT: Leerzeichen vor „…“");
});

// WHd3o: englische Texte immer amerikanisch; Ausnahme „Bin“ für den Papierkorb
test("Texte: englische Texte ohne britische Schreibweise, der Papierkorb heißt „Bin“", () => {
  const britisch = /favour|colour|organis|cancell(ed|ing)|centre|\bgrey|behaviour|neighbour/i;
  const lies = datei => readFileSync(new URL(`../../${datei}`, import.meta.url), "utf8");
  const labels = lies("extension/api/grundlagen.js").match(/: \{ favourites: "[^}]+\}/)[0];
  const texte = [
    ...Object.keys(lade().DE),
    ...[...labels.matchAll(/"([^"]*)"/g)].map(m => m[1]),
    JSON.parse(lies("extension/manifest.json")).description,
    ...["extension/options/sections.js", "extension/api/aufgabeninfo.js"].flatMap(datei =>
      [...lies(datei).matchAll(/\b(?:t|tr|group)\(\s*"((?:[^"\\]|\\.)*)"|CANCELLED: "([^"]*)"/g)].map(m => m[1] ?? m[2])),
  ];
  assert.deepEqual(texte.filter(t => britisch.test(t)), []);
  assert.match(labels, /Trash: "Bin"/);
});
