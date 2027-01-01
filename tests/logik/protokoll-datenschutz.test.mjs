// Protokoll ohne „Detailed log“: keine Adressen, Ordner und Pfade mit Benutzernamen;
// dazu normale Tests, dass gewöhnliche Meldungen zur Fehlersuche brauchbar bleiben. Adressen mit
// Umlaut-Endung oder ohne Punkt prüft protokoll-datei.test.mjs. Alle Namen und Adressen sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { logLine } = lade();
const text = (...teile) => logLine(teile, false).replace(/^\S+ /, "").trimEnd();

// keines der privaten Stücke steht in der Zeile, die Kennung der Meldung schon
function ohne(zeile, kennung, ...privat) {
  assert.ok(zeile.startsWith(kennung), `Kennung fehlt: ${zeile}`);
  for (const p of privat) {
    assert.ok(!zeile.includes(p), `„${p}“ lesbar: ${zeile}`);
  }
}

// --- Kürzen in logLine: [Fall, Wert, private Stücke] ---
const LESBAR = [
  ["Adresse mit IP-Adresse statt Domain", "anna@192.0.2.5", ["anna", "192.0.2.5"]],
  ["Adresse mit IP-Adresse in eckigen Klammern", "anna@[192.0.2.5]", ["anna", "192.0.2.5"]],
  ["Adresse mit Namen in Anführungszeichen", '"Anna Muster"@example.com', ["Anna", "Muster", "example.com"]],
  ["Adresse mit %40 außerhalb einer Ordneradresse", "anna%40example.com", ["anna", "example.com"]],
  ["Adresse mit Apostroph", "obrian'muster@example.com", ["obrian", "muster"]],
  ["Ordneradresse mit Apostroph im Ordnernamen", "imap://u@h/INBOX/Anna's%20Scheidung", ["Anna", "Scheidung"]],
  ["Ordneradresse mit Apostroph im Benutzernamen", "imap://o'brien%40example.com@imap.example.com/INBOX/Kunde%20Huber", ["brien", "Kunde", "Huber"]],
  ["Webadresse mit Angaben hinter dem Fragezeichen", "https://example.com/start?u=anna&t=123", ["anna", "t=123"]],
  ["Dateiadresse (file://)", "file:///Users/anna/Mail/Scheidung", ["anna", "Scheidung"]],
  ["Verzeichnisdienst (ldap://)", "ldap://ldap.example.com/uid=anna,ou=Leute", ["anna"]],
  ["Kalenderadresse (caldav://)", "caldav://cal.example.com/anna/Privat", ["anna", "Privat"]],
  ["Pfad unter macOS", "/Users/anna/Library/Thunderbird/Profiles/abc.default/x.json", ["anna", "abc.default"]],
  ["Pfad unter macOS mit Leerzeichen und Apostroph", "/Users/anna/Hans' Ablage/Kunde Huber.pst", ["anna", "Ablage", "Huber"]],
  ["Pfad unter Linux", "/home/anna/.thunderbird/abc.default/x.json", ["anna", "abc.default"]],
  ["Pfad unter Windows mit Leerzeichen", "C:\\Users\\Anna Muster\\AppData\\Roaming\\x.json", ["Anna", "Muster"]],
];
for (const [fall, wert, privat] of LESBAR) {
  test(`Protokoll ohne „Detailed log“: ${fall} wird gekürzt`, () => {
    ohne(text("probe", wert), "probe", ...privat);
  });
}

// --- Stellen, die Privates ins Protokoll geben: echte Funktion aufrufen, ihre Zeile durch logLine ---
function mitschrift(x) {
  const zeilen = [];
  x.context.log = (...t) => zeilen.push(text(...t));
  return zeilen;
}

async function ordnerAnlegen() {
  const x = lade();
  const zeilen = mitschrift(x);
  const da = { name: "Scheidung Huber" };
  let versuche = 0;
  x.ArchiveAccount.timers = () => ({ setTimeout: fn => fn() });
  const ziel = await x.ArchiveAccount.child({
    getChildNamed: () => (versuche++ ? da : null),
    createSubfolder() {
      throw new Error("Anlegen gescheitert");
    },
  }, da.name);
  assert.equal(ziel, da);
  return zeilen;
}

async function logosSpeichern() {
  const x = lade();
  const zeilen = mitschrift(x);
  x.context.IOUtils = { writeJSON: async pfad => {
    throw new Error(`Could not write to \`${pfad}': disk full`);
  } };
  const cache = Object.assign(Object.create(x.LogoCache.prototype), {
    path: "/Users/anna/Library/Thunderbird/Profiles/abc.default/mail-cards-logos.json", entries: {}, jetzt: () => 1,
  });
  await cache.schreiben();
  return zeilen;
}

function startseiteLeeren() {
  const x = lade();
  const zeilen = mitschrift(x);
  const adresse = "https://intranet.example.com/start/anna?user=anna";
  x.context.Services.urlFormatter.formatURLPref = () => adresse;
  const geleert = [];
  const pane = { setAttribute() {}, clearAll: o => geleert.push(o), webBrowser: { hidden: false, currentURI: { spec: adresse } } };
  x.CardEnhancer.prototype.hookEmptyPane.call({}, { document: { getElementById: () => pane }, gDBView: null });
  assert.equal(geleert.length, 1);
  return zeilen;
}

function kalenderFehlerfenster() {
  const x = lade();
  const zeilen = mitschrift(x);
  const felder = ["Fehler in Privat", "MODIFICATION_FAILED", "Status code: 403, Kalender von Anna Muster gesperrt"];
  const block = { GetString: i => felder[i] };
  let zu = 0;
  x.AlarmAlerts.writing.set("Privat", 1);
  const erledigt = x.AlarmAlerts.quietWriteError({
    arguments: [{ QueryInterface: () => block }], document: { readyState: "complete" }, close: () => zu++,
  });
  assert.deepEqual([erledigt, zu], [true, 1]);
  return zeilen;
}

async function fotosAbgleichen() {
  const x = lade({ os: "Darwin" });
  const zeilen = mitschrift(x);
  x.MacPhotos.folder = () => "/p/mail-cards-photos";
  x.context.PathUtils = { join: (...t) => t.join("/"), tempDir: "/tmp" };
  x.context.IOUtils = { createUniqueFile: async (o, n) => `${o}/${n}`, makeDirectory: async () => {}, writeUTF8: async () => {}, remove: async () => {} };
  const proc = { stdout: { readString: async () => "" }, wait: async () => ({ exitCode: 1 }), kill() {},
    stderr: { readString: async () => "/Users/anna/Library/tmp/fotos.js: execution error: kein Zugriff (-1743)\n" } };
  x.context.ChromeUtils.importESModule = () => ({ Subprocess: { call: async () => proc } });
  await x.MacPhotos.sync();
  return zeilen;
}

// [Stelle, Aufruf, Kennung der Zeile, private Stücke, was zur Fehlersuche bleiben muss]
const STELLEN = [
  ["Ordner im Archiv nicht angelegt: Ordnername", ordnerAnlegen, "archive folder", ["Scheidung", "Huber"], ["Anlegen gescheitert"]],
  ["Logos nicht gespeichert: Pfad im Fehlertext", logosSpeichern, "cache save failed", ["anna", "abc.default"], ["Could not write to", "disk full"]],
  ["Startseite geleert: ihre Adresse", startseiteLeeren, "start page cleared", ["anna", "intranet"], []],
  ["Fehlerfenster des Kalenders: Text des Servers", kalenderFehlerfenster, "alarm dismiss failed, error window closed", ["Anna", "Muster"], ["403"]],
  ["Fotoabgleich: Pfad in der Ausgabe von osascript", fotosAbgleichen, "mac photos sync", ["anna"], ["execution error: kein Zugriff (-1743)", '"exitCode":1']],
];
for (const [stelle, aufruf, kennung, privat, bleibt] of STELLEN) {
  test(`Protokoll: ${stelle.split(":")[0]} – die Meldung steht einmal da, mit dem Grund`, async () => {
    const zeilen = await aufruf();
    assert.equal(zeilen.length, 1);
    ohne(zeilen[0], kennung);
    for (const b of bleibt) {
      assert.ok(zeilen[0].includes(b), `„${b}“ fehlt: ${zeilen[0]}`);
    }
  });
  test(`Protokoll ohne „Detailed log“: ${stelle} steht nicht darin`, async () => {
    ohne((await aufruf())[0], kennung, ...privat);
  });
}

// --- Gewöhnliche Meldungen bleiben, wie sie sind ---
test("Protokoll ohne „Detailed log“: gewöhnliche Meldungen bleiben unverändert", () => {
  for (const z of [
    "start (onStartup) 153.0", "card command error cmd_archive", "search: headers done 120 ms, 14 hits",
    "touch drop fertig 2 Fehler 0x80550006", "thanks: Nutzungstag 12 fällig ab 30 → Erinnerung", "und/oder 1/2/2027 12:30 @media 50 %",
    "TypeError: can't access property \"URI\", folder is null", "NS_ERROR_FILE_NOT_FOUND: Component returned failure code: 0x80520012 [nsIFile.remove]",
    "about:3pane", "https://example.com/bilder/logo.png", "extensions.mailcards.debug",
  ]) {
    assert.equal(text(z), z);
  }
  assert.equal(text("patched", { attempt: 1, rows: null, folder: null }), 'patched {"attempt":1,"rows":null,"folder":null}');
});

test("Protokoll ohne „Detailed log“: die Stapelzeile eines Fehlers nennt Funktion, Datei und Zeile", () => {
  for (const ort of [
    "hookPane@moz-extension://0f1e2d3c-1111-4222-8333-444455556666/api/mailliste.js:728:11",
    "patch/<@moz-extension://0f1e2d3c-1111-4222-8333-444455556666/api/implementation.js:45:13",
    "open@resource:///modules/MailUtils.sys.mjs:90:5",
    "open@moz-src:///comm/mail/modules/MailUtils.sys.mjs:90:5", "call@resource://gre/modules/Subprocess.sys.mjs:7:1",
  ]) {
    assert.equal(text("x error", { name: "TypeError", message: "kaputt", stack: `${ort}\nzweite@a.js:1` }), `x error TypeError: kaputt @ ${ort}`);
  }
});

test("Protokoll ohne „Detailed log“: neben Gekürztem bleiben Kennung, Zahlen und Fehlertext stehen", () => {
  assert.equal(text("avatar error", "anna@example.com", new Error("timeout")).replace(/ @ .*/, ""), "avatar error <adresse> Error: timeout");
  assert.equal(text("patched about:3pane", { rows: 7, folder: "imap://u@h/INBOX", attempt: 2 }),
    'patched about:3pane {"rows":7,"folder":"<ordner>","attempt":2}');
  assert.equal(text("sort order folder error", "mailbox://nobody@Local%20Folders/Inbox", { name: "Error", message: "gesperrt" }),
    "sort order folder error <ordner> Error: gesperrt");
});

test("Protokoll mit „Detailed log“: nichts davon wird gekürzt", () => {
  for (const [, wert] of LESBAR) {
    assert.ok(logLine(["probe", wert], true).endsWith(` probe ${wert}\n`), wert);
  }
});

test("Protokoll ohne „Detailed log“: nach einem Pfad oder einer Adresse bleibt der Fehlertext", () => {
  const faelle = {
    "Could not move `/Users/anna/a b.json' to `/Users/anna/Hans' Scheidung.pst': Zugriff verweigert": "Could not move `<pfad>' to `<pfad>': Zugriff verweigert",
    "x@jar:file:///Users/anna/Profil 1/halo.xpi!/api/mail.js:12:3": "x@jar:<pfad>!/api/mail.js:12:3",
    "mailbox:///Users/anna/Mail/Local Folders/Kunde?number=1": "<pfad>",
    "Pfad:/Users/anna/x": "Pfad:<pfad>",
    "https://anna:geheim@example.com/a/b.png": "https://example.com/a/b.png",
    "https://cal.example.com/dav/anna%40example.com/home": "https://cal.example.com/dav/<adresse>/home",
    "https://cal.example.com/dav/anna%2540example.com/": "https://cal.example.com/dav/<adresse>/",
    "abgeschnitten anna@": "abgeschnitten <adresse>",
    "Server anna@localhost:143 antwortet nicht": "Server <adresse>:143 antwortet nicht",
  };
  for (const [roh, soll] of Object.entries(faelle)) {
    assert.equal(text(roh), soll);
  }
  assert.equal(text({ p: "C:\\Users\\Anna Muster\\x", q: "\\\\server\\anna\\x", n: 1 }), '{"p":"<pfad>","q":"<pfad>","n":1}');
  assert.equal(text({ von: '"Anna Muster"@example.com', n: 1 }), '{"von":"<adresse>","n":1}');
});

test("Protokoll ohne „Detailed log“: auch sehr lange Meldungen kürzt logLine ohne Hänger", () => {
  const t0 = performance.now();
  for (const stueck of ["a", "a/", "/a", "'", "/a/b' ", '"', "a%4", "x:", "\\a"]) {
    text(stueck.repeat(20000));
  }
  const ms = performance.now() - t0;
  assert.ok(ms < 5000, `${Math.round(ms)} ms`);
});

// Die Muster suchen bei jedem Apostroph bis zum Ende der Zeile: 200 000 Zeichen dauerten sonst über 20 Sekunden
test("Protokoll ohne „Detailed log“: sehr lange Teile mit vielen Apostrophen werden gekappt, ohne dass ein Stück Adresse stehen bleibt", () => {
  const start = Date.now();
  const lang = logLine(["a'".repeat(100000)], false);
  assert.ok(Date.now() - start < 2000, `${Date.now() - start} ms`);
  assert.ok(lang.length < 4200, `${lang.length} Zeichen`);
  // die Grenze liegt mitten im Namen vor dem „@“
  const geteilt = logLine(["x ".repeat(1995) + "max.mustermann@firma.example danach"], false);
  assert.ok(!/max|muster|firma/.test(geteilt), geteilt.slice(-60));
  assert.match(logLine(["y ".repeat(1900) + "Ende"], false), /Ende/);
  assert.ok(logLine(["z".repeat(9000)], true).length > 9000); // ausführlich bleibt alles
});
