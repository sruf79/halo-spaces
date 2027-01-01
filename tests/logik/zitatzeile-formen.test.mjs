// Zeile „On … wrote:“: Name des Verfassers (quoteAuthor), Text samt Umbrüchen (quoteText), Stelle des Schnitts
// (quoteLeadIn) und weitere Formen anderer Mailprogramme
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";
import { fenster, el } from "./minidom.mjs";

const x = lade();
const [quoteAuthor, quoteText] = ["quoteAuthor", "quoteText"].map(n => vm.runInContext(n, x.context));
const name = line => x.quoteAttribution(line)?.name;

test("Zitatzeile: Name ohne Adresse, Anführungszeichen und mailto-Zusatz", () => {
  for (const [text, soll] of [["Ben Muster <ben@example.invalid>", "Ben Muster"], ['"Ben Muster" <ben@example.invalid>', "Ben Muster"],
    ["„Ben Muster“", "Ben Muster"], ["«Ben Muster»", "Ben Muster"], ["Ben Muster [mailto:ben@example.invalid]", "Ben Muster"],
    ["  Ben \n Muster ", "Ben Muster"], ["Élodie Œuvre", "Élodie Œuvre"], ["Muster, Ben", "Muster, Ben"], ["李雷", "李雷"]]) {
    assert.equal(quoteAuthor(text), soll, text);
  }
});

test("Zitatzeile: unsicherer Name wird nicht genannt", () => {
  for (const text of ["", null, undefined, "ben@example.invalid", "<ben@example.invalid>", "Team 24", "+0100 Ben", "09:16 Ben", "GMT Ben Muster", "Ben, Anna, Carla",
    "Muster,", "a".repeat(61), "- Ben", "x; y"]) {
    assert.equal(quoteAuthor(text), null, String(text));
  }
  assert.equal(quoteAuthor("a".repeat(60)), "a".repeat(60));
});

test("Zitatzeile: Formen von Apple Mail, Gmail, Outlook und Roundcube in den fünf Sprachen", () => {
  for (const line of ["On Dec 29, 2026, at 9:16 AM, Ben Muster <b@x.invalid> wrote:", "On 29 Dec 2026, at 9:16 pm, Ben Muster wrote:",
    "On Tuesday, December 29th, 2026 at 9:16 AM, Ben Muster <b@x.invalid> wrote:", "On 2026-12-29 09:16, Ben Muster wrote:",
    "On 2026-12-29 Ben Muster wrote:", "Am 29. Dezember 2026 09:16:00 MEZ schrieb Ben Muster <b@x.invalid>:", "Ben Muster schrieb am 29.12.2026 um 09:16:",
    "Le mar. 29 déc. 2026 à 09:16, Ben Muster <b@x.invalid> a écrit :", 
    "El mar, 29 de dic de 2026 a las 9:16 a. m., Ben Muster escribió:", "Il giorno mar 29 dic 2026 alle ore 09:16 Ben Muster <b@x.invalid> ha scritto:"]) {
    assert.equal(name(line), "Ben Muster", line);
  }
  // Uhrzeit ohne Minuten: erkannt (Datum da), der Name bleibt unsicher
  assert.deepEqual({ ...x.quoteAttribution("Le 29 déc. 2026 à 09 h, Ben Muster a écrit :") }, { name: null });
});

// Gmail setzt die Adresse im Spanischen in runde Klammern: „Name (<adresse>) escribió:“. Die Adresse fällt weg, die
// leeren Klammern bleiben am Namen („Mostrar más de Ben Muster ( )“)
bekannterFehler("Zitatzeile: Gmail auf Spanisch, Adresse in runden Klammern – Name ohne leere Klammern", () => {
  assert.equal(name("El mar, 29 dic 2026 a las 9:16, Ben Muster (<ben@example.invalid>) escribió:"), "Ben Muster");
});

test("Zitatzeile: Vormittag abgeschnitten, aber kein Name, der so beginnt", () => {
  assert.equal(name("On 12/29/26 9:16 Amelie Muster wrote:"), "Amelie Muster");
  assert.equal(name("On 12/29/26 9:16 PM Pam Muster wrote:"), "Pam Muster");
  assert.equal(name("Le 29/12/2026 09:16 Hugo Muster a écrit :"), "Hugo Muster");
});

test("Zitatzeile: über 200 Zeichen ist sie keine, Leerraum zählt nicht", () => {
  const lang = n => `On 29.12.26 09:16, ${"B".repeat(n)} wrote:`;
  const rest = lang(0).length;
  assert.notEqual(x.quoteAttribution(lang(200 - rest)), null);
  assert.equal(x.quoteAttribution(lang(201 - rest)), null);
  assert.equal(name(`On 29.12.26 09:16,${" ".repeat(300)}Ben wrote:`), "Ben");
  assert.equal(x.quoteAttribution(null), null);
});

test("Zitattext: Umbruch nur bei <br>, Blöcken und in <pre>; Bild zählt als Zeichen, Stil und Skript nicht", () => {
  const { document: d } = fenster();
  const b = el(d, "div", {}, "eins\nzwei", el(d, "br"), el(d, "span", {}, "drei"), el(d, "p", {}, "vier"), el(d, "pre", {}, "a\nb"),
    el(d, "style", {}, "p { }"), el(d, "script", {}, "x()"), el(d, "img"), "ende");
  const { text, parts } = quoteText(b);
  assert.equal(text, "eins zwei\ndrei\nvier\n\na\nb\n\ufffcende");
  // jeder Teil beginnt dort, wo sein Text steht
  for (const p of parts) {
    const soll = p.node.nodeType == 3 ? p.node.data.replace(/\n/g, p.node.parentNode.localName == "pre" ? "\n" : " ") : p.node.localName == "br" ? "\n" : "\ufffc";
    assert.equal(text.slice(p.start, p.start + soll.length), soll);
  }
});

test("Zitattext: endet vor dem Zitat, auch wenn es tief verschachtelt ist; <pre> als Wurzel behält Umbrüche", () => {
  const { document: d } = fenster();
  const zitat = el(d, "blockquote", {}, "alt");
  const b = el(d, "body", {}, "davor", el(d, "div", {}, "innen", el(d, "div", {}, zitat, "danach")), "ende");
  assert.equal(quoteText(b, zitat).text, "davor\ninnen\n");
  assert.equal(quoteText(el(d, "pre", {}, "a\nb")).text, "a\nb");
  assert.equal(quoteText(el(d, "div")).text, "");
});

test("Zitatzeile: Schnitt am Anfang der Mail, wenn nichts Eigenes davor steht; ohne Doppelpunkt am Ende keiner", () => {
  const { document: d } = fenster();
  const bau = (...davor) => {
    const q = el(d, "blockquote", {}, "alt");
    return [el(d, "body", {}, ...davor, q), q];
  };
  let lead = x.quoteLeadIn(...bau("On 29.12.26 09:16, Ben Muster wrote:"));
  assert.deepEqual([lead.node.data, lead.offset, lead.name], ["On 29.12.26 09:16, Ben Muster wrote:", 0, "Ben Muster"]);
  assert.equal(x.quoteLeadIn(...bau("On 29.12.26 09:16, Ben Muster wrote")), null);
  assert.equal(x.quoteLeadIn(...bau()), null);
  // „On …“ in der Zeile davor ohne Datum: bleibt stehen
  assert.equal(x.quoteLeadIn(...bau("On this point, see below.", el(d, "br"), "Ben wrote:")), null);
});
