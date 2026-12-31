// Textzerlegung der Mailliste: Initialen, benannte Zeichen, HTML im Text-Teil, Vorschautext
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Initialen: erstes und letztes Wort, sonst aus der Adresse", () => {
  const { initialsFor } = lade();
  assert.equal(initialsFor("Anna Maria Huber", ""), "AH");
  assert.equal(initialsFor('"Ölz, Peter"', ""), "ÖP");
  assert.equal(initialsFor("", "max.mustermann@example.at"), "MM");
  assert.equal(initialsFor("a@b.at", "jo_doe@example.at"), "JD");
  assert.equal(initialsFor("", "123@example.at"), "?");
  assert.equal(initialsFor(null, null), "?");
});

test("Benannte Zeichen: Namen, Nummern, Großschreibung; Unbekanntes bleibt", () => {
  const { decodeEntities } = lade();
  assert.equal(decodeEntities("A&amp;B &#x41; &#65; &hellip; &AUML;"), "A&B A A … ä");
  assert.equal(decodeEntities("&foo;"), "&foo;");
  assert.equal(decodeEntities("x&#99999999;"), "x ");
  assert.equal(decodeEntities("a&zwnj;b"), "ab");
});

test("HTML im Text-Teil: Tags, Stile und angeschnittene Reste fallen weg", () => {
  const { stripHtml } = lade();
  assert.equal(stripHtml("<html><style>p{}</style><p>Hallo&nbsp;Welt</p><scr").trim(), "Hallo Welt");
  assert.equal(stripHtml("<div>a</div><!-- kommentar").trim(), "a");
  assert.equal(stripHtml("<body><style>angeschnitten").trim(), "");
  // Text ohne HTML bleibt unangetastet (auch „<“ als Vergleich)
  assert.equal(stripHtml("a < b"), "a < b");
});

test("Vorschautext: ohne Zitate, Links, Bildverweise und Füllzeichen, höchstens 300 Zeichen", () => {
  const { cleanPreview } = lade();
  assert.equal(cleanPreview("Hallo​ Welt\n> Zitat\nhttps://example.at/y mehr <https://a.example> [image: logo.png] ende"),
    "Hallo Welt mehr ende");
  assert.equal(cleanPreview(null), "");
  assert.equal(cleanPreview("x".repeat(400)).length, 300);
});

test("Vorschautext: führende Trennlinien und Leerraum entfallen, Striche im Satz bleiben", () => {
  const { cleanPreview } = lade();
  assert.equal(cleanPreview("\u2500\u2500\u2500\u2500 \u00a0\u00a0 \u200b ====== Hallo Welt"), "Hallo Welt");
  assert.equal(cleanPreview("--------\n   \n  Hallo"), "Hallo");
  assert.equal(cleanPreview("\u2501\u2501\u2501 --- ___ \u00a0 ***"), "");
  assert.equal(cleanPreview("Hallo Welt"), "Hallo Welt");
  assert.equal(cleanPreview("Hallo - Welt \u2013 ende"), "Hallo - Welt \u2013 ende");
  assert.equal(cleanPreview("Hallo ------ Welt"), "Hallo Welt");
});

test("Vorschautext: Betreff am Anfang entfällt (ohne Re:/Fwd:, Groß/Klein und Leerraum egal), weiter hinten bleibt er", () => {
  const { cleanPreview } = lade();
  const betreff = "LEGO Technik Kran LKW (42108)";
  assert.equal(cleanPreview(`${betreff} Neue Nachricht von Adam ${betreff} € 30`, betreff), `Neue Nachricht von Adam ${betreff} € 30`);
  assert.equal(cleanPreview("lego  technik\u00a0KRAN LKW (42108) – Hallo", `Re: Fwd: ${betreff}`), "Hallo");
  assert.equal(cleanPreview("Re: Angebot: Hallo", "Angebot"), "Hallo");
  assert.equal(cleanPreview("Hallo Anna, Termin Freitag passt.", "Termin Freitag"), "Hallo Anna, Termin Freitag passt.");
  assert.equal(cleanPreview("Testlauf um 10", "Test"), "Testlauf um 10");
  assert.equal(cleanPreview(betreff, betreff), "");
  assert.equal(cleanPreview("Hallo Welt", ""), "Hallo Welt");
});

test("Vorschautext: Markdown-Reste weg (Bilder, Links auf den Text, ** und __), einzelne Sterne und Klammern bleiben", () => {
  const { cleanPreview } = lade();
  assert.equal(cleanPreview("[ ![Lift](https://a.example/l.png) ](https://a.example/) **Ticket** für [den Lift](https://a.example/t) __heute__"),
    "Ticket für den Lift heute");
  // früher gespeichert oder gekürzt: die Adresse fehlt schon
  assert.equal(cleanPreview("[ ![Lift]( ]( **Ticket**"), "Ticket");
  assert.equal(cleanPreview("Karten ![Logo](https://a.example/sehr-lang"), "Karten");
  for (const bleibt of ["Preis 5 * 3 = 15 (netto) *", "siehe [1] und main() (heute)", "2**3 und 4**2", "a__b__c", "[x] (erledigt)"]) {
    assert.equal(cleanPreview(bleibt), bleibt);
  }
});
