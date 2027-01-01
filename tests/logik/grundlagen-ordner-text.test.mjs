// Reine Funktionen aus api/grundlagen.js: Schriftfarbe, Ordnernamen, Vorschau-Reste, Zeitkurve, Empfänger der Karte
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const hole = (opt, name) => {
  const g = lade(opt);
  return { g, f: vm.runInContext(name, g.context) };
};
// Werte aus dem vm-Kontext haben eigene Prototypen
const j = x => JSON.parse(JSON.stringify(x));

test("textOnColor: dunkel auf hellen Farben, sonst weiß, Unbekanntes weiß", () => {
  const { f } = hole({}, "textOnColor");
  const dunkel = "rgba(0, 0, 0, 0.85)";
  assert.equal(f("#FFFFFF"), dunkel);
  assert.equal(f("#FFCC00"), dunkel);
  assert.equal(f(" 000000 "), "#fff");
  assert.equal(f("007AFF"), "#fff");
  assert.equal(f("red"), "#fff");
  assert.equal(f(undefined), "#fff");
});

test("isDefaultCalendarColor: ohne Farbe und Thunderbirds Vorgabe, Groß/Klein egal", () => {
  const { f } = hole({}, "isDefaultCalendarColor");
  assert.equal(f(undefined), true);
  assert.equal(f(""), true);
  assert.equal(f("#a8c2e1"), true);
  assert.equal(f("#007AFF"), false);
});

test("stripMarkdownRest: Reste ohne Adresse fallen weg, gewöhnliche Klammern bleiben", () => {
  const { f } = hole({}, "stripMarkdownRest");
  assert.equal(f("[ ![Name]( ](").trim(), "");
  assert.equal(f("[Name]( Text"), "Name Text");
  assert.equal(f("Preis [1] (netto)"), "Preis [1] (netto)");
});

test("stripPreviewSubject: Betreff nur am Anfang, ohne Re:/Aw:, nie mitten im Wort", () => {
  const { f } = hole({}, "stripPreviewSubject");
  assert.equal(f("Angebot 2026 - Hallo", "Re: Angebot 2026"), "Hallo");
  assert.equal(f("Aw: angebot: Text", "Angebot"), "Text");
  assert.equal(f("Testlauf heute", "Test"), "Testlauf heute");
  assert.equal(f("Hallo Angebot", "Angebot"), "Hallo Angebot");
  assert.equal(f("Text", ""), "Text");
});

test("cubicBezier: Enden geklemmt, linear bleibt linear, CSS „ease“ in der Mitte", () => {
  const { f } = hole({}, "cubicBezier");
  const linear = f(0, 0, 1, 1);
  assert.equal(linear(-1), 0);
  assert.equal(linear(2), 1);
  assert.ok(Math.abs(linear(0.25) - 0.25) < 1e-4);
  assert.ok(Math.abs(f(0.25, 0.1, 0.25, 1)(0.5) - 0.8024) < 1e-3);
  assert.ok(Math.abs(f(0.42, 0, 0.58, 1)(0.5) - 0.5) < 1e-4);
});

test("rectOf: bei Rechts-nach-links gespiegelt", () => {
  const { f } = hole({}, "rectOf");
  const el = direction => ({
    getBoundingClientRect: () => ({ left: 10, right: 30, x: 10, top: 1, bottom: 2, y: 1, width: 20, height: 1 }),
    ownerDocument: { documentElement: { clientWidth: 100 }, defaultView: { getComputedStyle: () => ({ direction }) } },
  });
  assert.equal(f(null), undefined);
  assert.equal(f(el("ltr")).left, 10);
  const r = f(el("rtl"));
  assert.deepEqual([r.left, r.right, r.width], [70, 90, 20]);
});

test("bytesToBase64: auch über die Blockgrenze von 32 KiB", () => {
  const { f } = hole({}, "bytesToBase64");
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => i % 251);
  assert.equal(f({ btoa }, bytes), Buffer.from(bytes).toString("base64"));
});

test("personsFor: Absender, in Ausgangsordnern die Empfänger, ohne Empfänger der Absender", () => {
  const { g, f } = hole({}, "personsFor");
  vm.runInContext("MailServices", g.context).headerParser = {
    parseDecodedHeader: h => h.split(",").filter(Boolean).map(x => ({ name: "", email: x.trim() })),
  };
  const hdr = { author: "A@Example.invalid", recipients: "b@example.invalid, c@example.invalid" };
  assert.deepEqual(j(f(hdr)), [{ name: "", email: "a@example.invalid" }]);
  assert.deepEqual(j(f(hdr, true)).map(p => p.email), ["b@example.invalid", "c@example.invalid"]);
  assert.deepEqual(j(f({ author: "a@example.invalid", recipients: "" }, true)).map(p => p.email), ["a@example.invalid"]);
});

test("readHeader: Eintrag klein geschrieben gesucht, fehlt er oder scheitert das Lesen, dann leer", async () => {
  const { g, f } = hole({}, "readHeader");
  g.context.MsgHdrToMimeMessage = (hdr, _, cb) => cb(hdr, { headers: { "list-unsubscribe-post": ["List-Unsubscribe=One-Click"] } });
  assert.equal(await f({}, "List-Unsubscribe-Post"), "List-Unsubscribe=One-Click");
  assert.equal(await f({}, "X-Fehlt"), "");
  g.context.MsgHdrToMimeMessage = () => { throw new Error("offline"); };
  assert.equal(await f({}, "X"), "");
});

test("listDateFormatters: gemerkt, neu bei anderer Sprache und bei umgestellter Stundenform nach 30 Sekunden", () => {
  const { g, f } = hole({}, "listDateFormatters");
  let cycle = "h23";
  g.context.Services.intl = { DateTimeFormat: function () { return { resolvedOptions: () => ({ hourCycle: cycle }) }; } };
  const erste = f();
  assert.equal(f(), erste);
  cycle = "h12";
  assert.equal(f(), erste);
  erste.checked -= 30001;
  const zweite = f();
  assert.notEqual(zweite, erste);
  assert.equal(zweite.cycle, "h12");
  g.context.Services.locale.appLocaleAsBCP47 = "de-AT";
  assert.notEqual(f(), zweite);
});

const FLAGS = { Inbox: 1, Drafts: 2, SentMail: 4, Junk: 8, Trash: 16, Archive: 32, Templates: 64, Virtual: 128 };
const ordner = (name, flags = 0, mehr = {}) => ({
  name, prettyName: name, URI: "mailbox://nobody@Local%20Folders/" + name, getFlag: f => !!(flags & f),
  server: { type: "imap", prettyName: "Google" }, parent: { isServer: false }, ...mehr,
});
const namen = opt => {
  const g = lade(opt);
  g.context.Ci = { nsMsgFolderFlags: FLAGS };
  const lokal = { type: "none", prettyName: "Local Folders" };
  vm.runInContext("MailServices", g.context).accounts = { localFoldersServer: lokal };
  const f = n => vm.runInContext(n, g.context);
  return { lokal, role: f("folderRole"), plain: f("folderPlainName"), name: f("appleFolderName"), title: f("appleFolderTitle") };
};

test("folderRole und folderPlainName", () => {
  const { role, plain } = namen();
  assert.equal(role(ordner("x", FLAGS.Trash)), "Trash");
  assert.equal(role(ordner("x")), undefined);
  assert.equal(plain({ prettyName: "", localizedName: "L", name: "n" }), "L");
  assert.equal(plain({ prettyName: null, name: "n" }), "n");
  assert.equal(plain(null), "");
});

test("Ordnernamen: englisch „Bin“, deutsch „Papierkorb“, andere Sprachen Thunderbirds Name; Titel mit Konto", () => {
  const trash = ordner("Trash", FLAGS.Trash);
  assert.equal(namen({ locale: "en-US" }).name(trash), "Bin");
  assert.equal(namen({ locale: "de-DE" }).name(trash), "Papierkorb");
  assert.equal(namen({ locale: "fr-FR" }).name(trash), "Trash");
  const { title, lokal } = namen();
  assert.equal(title(ordner("Inbox", FLAGS.Inbox)), "Inbox – Google");
  assert.equal(title(ordner("Alt", 0, { server: lokal })), "Alt – On My Mac");
  const smart = ordner("Inbox", FLAGS.Inbox, { URI: "mailbox://nobody@smart%20mailboxes/Inbox" });
  assert.equal(title(smart), "All Inboxes");
});

test("Markiert: je Konto „Starred“, in den Favoriten „All Starred“", () => {
  const { name, title, lokal } = namen();
  const konto = ordner("halo.spaces starred", FLAGS.Virtual, { parent: { isServer: true } });
  const alle = ordner("halo.spaces starred", FLAGS.Virtual, { parent: { isServer: true }, server: lokal });
  assert.equal(name(konto), "Starred");
  assert.equal(title(konto), "Starred – Google");
  assert.equal(name(alle), "All Starred");
  assert.equal(title(alle), "All Starred");
});
