// Warndreieck der Ordnerliste: Inhalt von Popover und Tooltip je Zustand (api/kontostatus.js, kontoWarnInhalt)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

// Zahlen ohne Gebietsangabe folgen sonst der Umgebung des Prozesses (LANG): für die Vergleiche fest en-US
function laden() {
  const g = lade();
  g.context.Intl = { NumberFormat: class extends Intl.NumberFormat { constructor(l, o) { super(l ?? "en-US", o); } } };
  return g;
}

function namen() {
  const { context } = laden();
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

// Listenkopf bei ausgeblendeter Seitenleiste: kurze Zeile statt der Zahl, Konto mit dem schwersten Zustand
function kopf(opts) {
  const { context } = lade(opts);
  return Object.fromEntries(["kontoKopfInhalt", "kontoKopfWahl", "kontoZustand"].map(n => [n, vm.runInContext(n, context)]));
}

test("Warndreieck im Listenkopf: Offline, keine Verbindung, keine sichere Verbindung, Anmeldung, Postfach voll; ohne Dreieck nichts", () => {
  const { kontoKopfInhalt, kontoZustand } = kopf();
  const fehler = art => kontoZustand("imap", { fehler: new Map([[art, { text: "x" }]]) });
  assert.equal(kontoKopfInhalt(kontoZustand("imap", { offline: "gewaehlt" }), "Google"), "Offline");
  assert.equal(kontoKopfInhalt(kontoZustand("rss", { offline: "netz" }), "Blogs"), "Offline");
  assert.equal(kontoKopfInhalt(fehler("verbindung"), "iCloud"), "No connection to iCloud");
  assert.equal(kontoKopfInhalt(fehler("zertifikat"), "iCloud"), "No secure connection to iCloud");
  assert.equal(kontoKopfInhalt(fehler("anmeldung"), "iCloud"), "Cannot sign in to iCloud");
  assert.equal(kontoKopfInhalt(kontoZustand("imap", { voll: { stufe: "voll", prozent: 96, belegt: 1, gesamt: 2 } }), "Work"), "Work is 96% full");
  // nur Hinweis (ab 75 %), kein Dreieck: die Zahl bleibt
  assert.equal(kontoKopfInhalt(kontoZustand("imap", { voll: { stufe: "hinweis", prozent: 80 } }), "Work"), null);
  assert.equal(kontoKopfInhalt(null, "Work"), null);
  const de = kopf({ locale: "de-DE" });
  assert.equal(de.kontoKopfInhalt(de.kontoZustand("imap", { voll: { stufe: "voll", prozent: 96 } }), "Arbeit"), "Arbeit ist zu 96 % voll");
  assert.equal(de.kontoKopfInhalt(de.kontoZustand("imap", { offline: "gewaehlt" }), "Arbeit"), "Offline");
});

test("Warndreieck im Listenkopf: von mehreren Konten des offenen Ordners zählt der schwerste Zustand", () => {
  const { kontoKopfWahl, kontoZustand } = kopf();
  const voll = kontoZustand("imap", { voll: { stufe: "voll", prozent: 97 } });
  const verb = kontoZustand("imap", { fehler: new Map([["verbindung", {}]]) });
  const anm = kontoZustand("imap", { fehler: new Map([["anmeldung", {}]]) });
  assert.equal(kontoKopfWahl([{ key: "a", zustand: null }, { key: "b", zustand: voll }, { key: "c", zustand: verb }]).key, "c");
  assert.equal(kontoKopfWahl([{ key: "c", zustand: verb }, { key: "d", zustand: anm }]).key, "d");
  assert.equal(kontoKopfWahl([{ key: "b", zustand: voll }, { key: "e", zustand: voll }]).key, "b");
  assert.equal(kontoKopfWahl([{ key: "a", zustand: null }, { key: "h", zustand: kontoZustand("imap", { voll: { stufe: "hinweis", prozent: 80 } }) }]), null);
  assert.equal(kontoKopfWahl([]), null);
});

test("Warndreieck im Listenkopf: Trefffläche 28 px wie in der Ordnerliste, die Zeile behält 18 px Platz", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../../chrome/userChrome.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rumpf = css.match(/#mcListHeader \.mc-lh-status > \.mc-lh-warn \{([^}]*)\}/)[1];
  const wert = name => rumpf.match(new RegExp(`(?:^|;|\\n)\\s*${name}\\s*:\\s*([^;!]+)`))?.[1].trim();
  assert.equal(wert("width"), "28px");
  assert.equal(wert("height"), "28px");
  // negativer Rand: belegt in der Zeile weiter 18 px (Dreieck 2 px vor dem Rand wie bisher)
  assert.equal(wert("margin-block"), "-5px");
  const [anfang, ende] = wert("margin-inline").split(/\s+/).map(parseFloat);
  assert.equal(28 + anfang + ende, 16);
});

test("Warndreieck im Listenkopf: Zertifikatsfehler mit eigenem Text in allen Sprachen, ohne Punkt, Rangfolge unverändert", () => {
  const soll = { "en-US": "No secure connection to Work", "de-DE": "Keine sichere Verbindung zu Work", "fr-FR": "Aucune connexion sécurisée à Work",
    "es-ES": "Sin conexión segura con Work", "it-IT": "Nessuna connessione sicura a Work" };
  for (const [locale, text] of Object.entries(soll)) {
    const k = kopf({ locale });
    assert.equal(k.kontoKopfInhalt(k.kontoZustand("imap", { fehler: new Map([["zertifikat", { l10n: { id: "x" } }]]) }), "Work"), text, locale);
  }
  const { kontoKopfWahl, kontoZustand } = kopf();
  const zert = kontoZustand("imap", { fehler: new Map([["zertifikat", {}]]) });
  const verb = kontoZustand("imap", { fehler: new Map([["verbindung", {}]]) });
  const voll = kontoZustand("imap", { voll: { stufe: "voll", prozent: 97 } });
  assert.equal(zert.dreieck, true);
  assert.equal(kontoKopfWahl([{ key: "v", zustand: voll }, { key: "z", zustand: zert }]).key, "z");
  assert.equal(kontoKopfWahl([{ key: "c", zustand: verb }, { key: "z", zustand: zert }]).key, "z");
});

// Popover-Inhalt (api/mailliste.js, kontoWarnFuellen): gemeinsam für Ordnerliste und Listenkopf
test("Warndreieck im Listenkopf: Klick bei „Postfach voll“ öffnet das Popover, obwohl der Knopf in keiner Zeile der Ordnerliste steht", () => {
  const { context } = laden();
  const kontoZustand = vm.runInContext("kontoZustand", context);
  const KontoStatus = vm.runInContext("KontoStatus", context);
  const kontoWarnFuellen = vm.runInContext("kontoWarnFuellen", context);
  const alt = KontoStatus.zustand;
  KontoStatus.zustand = () => kontoZustand("imap", { voll: { stufe: "voll", prozent: 96, belegt: 4.8 * 1024 * 1024, gesamt: 5 * 1024 * 1024, speicher: true } });
  try {
    const knoten = () => ({ textContent: "", hidden: false, dataset: {}, removeAttribute() {}, replaceChildren(...k) { this.kinder = k; } });
    const teile = { ".mc-warn-line": knoten(), ".mc-warn-detail": knoten(), ".mc-warn-buttons": knoten() };
    const box = { querySelector: sel => teile[sel] };
    let zu = false;
    const doc = { defaultView: {}, createElement: () => ({ dataset: {} }), l10n: null };
    const panel = { ownerDocument: doc, querySelector: sel => (sel == ".mc-warn-box" ? box : null), hidePopup() { zu = true; } };
    // Knopf im Listenkopf des Hauptfensters: kein li darüber
    const btn = { dataset: { serverKey: "server1" }, closest: () => null };
    kontoWarnFuellen(panel, btn);
    assert.equal(zu, false, "Popover bleibt offen");
    assert.match(teile[".mc-warn-line"].textContent, /is 96% full \(4\.8 GB of 5 GB\)\./);
    assert.deepEqual(teile[".mc-warn-buttons"].kinder.map(b => b.dataset.what), ["details"]);
  } finally {
    KontoStatus.zustand = alt;
  }
});

test("Warndreieck-Popover: Thunderbirds Text bzw. sein Sprachschlüssel steht klein darunter, ohne beides bleibt die Zeile weg", () => {
  const { context } = lade();
  const KontoStatus = vm.runInContext("KontoStatus", context);
  const fuellen = vm.runInContext("kontoWarnFuellen", context);
  let inhalt;
  KontoStatus.zustand = () => null;
  context.kontoWarnInhalt = () => inhalt;
  const knoten = () => ({ textContent: "", hidden: null, dataset: {}, removeAttribute() {}, replaceChildren() {} });
  const teile = { ".mc-warn-line": knoten(), ".mc-warn-detail": knoten(), ".mc-warn-buttons": knoten() };
  const gesetzt = [];
  const doc = { defaultView: {}, createElement: () => ({ dataset: {} }), l10n: { setAttributes: (_, id) => gesetzt.push(id) } };
  const panel = { ownerDocument: doc, querySelector: () => ({ querySelector: s => teile[s] }), hidePopup() {} };
  const zeigen = x => {
    inhalt = { zeile: "Z", knoepfe: [], ...x };
    fuellen(panel, { dataset: { serverKey: "s" } });
    const d = teile[".mc-warn-detail"];
    return [d.textContent, d.hidden, gesetzt.length];
  };
  assert.deepEqual(zeigen({ text: "Grund" }), ["Grund", false, 0]);
  assert.deepEqual(zeigen({ l10n: { id: "cert-x" } }), ["", false, 1]);
  assert.deepEqual(zeigen({}), ["", true, 1]);
});

test("Warndreieck: der Name des Kontos kommt aus seinem Server, ohne Server leer", () => {
  const { context } = lade();
  context.MailServices = { accounts: { getIncomingServer: k => {
    if (k == "weg") {
      throw new Error("x");
    }
    return { prettyName: "Arbeit" };
  } } };
  const name = vm.runInContext("kontoWarnName", context);
  assert.deepEqual([name("s1"), name("weg")], ["Arbeit", ""]);
});
