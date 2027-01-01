// Zeile „On … wrote:“ über dem zitierten Verlauf: erkennen, Verfasser nennen, nichts Eigenes verschlucken
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const x = lade();
const name = line => x.quoteAttribution(line)?.name;

// so viel DOM, wie quoteLeadIn liest
const knoten = (nodeType, props) => ({ nodeType, firstChild: null, nextSibling: null, ...props });
const txt = data => knoten(3, { data });
const el = (localName, ...kinder) => {
  const e = knoten(1, { localName, firstChild: kinder[0] || null, closest: tag => (localName == tag ? e : e.parentElement?.closest(tag) || null) });
  kinder.forEach((k, i) => { k.nextSibling = kinder[i + 1] || null; k.parentElement = e; });
  return e;
};

test("Zitatzeile: Verfasser aus den üblichen Formen der Sprachen", () => {
  for (const [line, want] of [
    ["On 29.12.26 09:16, Ben Muster wrote:", "Ben Muster"],
    ["On 12/29/26 9:16 AM, Ben Muster wrote:", "Ben Muster"],
    ["On 29 Dec 2026, at 09:16, Ben Muster <ben@example.invalid> wrote:", "Ben Muster"],
    ["On Tue, Dec 29, 2026 at 9:16 AM Ben Muster <ben@example.invalid> wrote:", "Ben Muster"],
    ["On 29.12.26 09:16, Muster, Ben wrote:", "Muster, Ben"],
    ["Am 29.12.26 um 09:16 schrieb Ben Muster:", "Ben Muster"],
    ["Am Di., 29. Dez. 2026 um 09:16 Uhr schrieb \"Ben Muster\" <ben@example.invalid>:", "Ben Muster"],
    ["Le 29/12/2026 à 09:16, Ben Muster a écrit :", "Ben Muster"],
    ["El 29/12/26 a las 9:16, Ben Muster escribió:", "Ben Muster"],
    ["Il 29/12/2026 09:16, Ben Muster ha scritto:", "Ben Muster"],
    ["Ben Muster wrote on 29.12.26 09:16:", "Ben Muster"],
  ]) {
    assert.equal(name(line), want, line);
  }
});

test("Zitatzeile: erkannt, aber Verfasser nicht sicher – ohne Namen", () => {
  for (const line of ["On 29.12.26 09:16, ben@example.invalid wrote:", "On 29.12.26 09:16, <ben@example.invalid> wrote:",
    "On 29.12.26 09:16 +0100, Ben Muster wrote:"]) {
    assert.deepEqual({ ...x.quoteAttribution(line) }, { name: null }, line);
  }
});

test("Zitatzeile: eigener Text bleibt stehen (ohne Datum, ohne „wrote:“)", () => {
  for (const line of ["He wrote:", "Here is what Ben wrote:", "On this point Ben wrote:", "In 2026 you wrote:", "Am Ende schrieb Ben:",
    "On 29.12.26 09:16, Ben Muster wrote: I disagree.", "Meeting on 29.12.26 09:16:", ""]) {
    assert.equal(x.quoteAttribution(line), null, line);
  }
});

test("Zitatzeile: Textmail – Schnitt hinter dem eigenen Text, auch mit verlinkter Adresse und Umbruch", () => {
  const quote = el("blockquote", txt("alt"));
  const pre = el("pre", txt("Ja, gern.\n\nOn 29.12.26 09:16, Ben Muster wrote:\n"));
  let lead = x.quoteLeadIn(el("body", el("div", pre, quote)), quote);
  assert.equal(lead.node, pre.firstChild);
  assert.equal(lead.offset, "Ja, gern.".length);
  assert.equal(lead.name, "Ben Muster");

  const own = txt("Ja, gern."), br = el("br"), q2 = el("blockquote", txt("alt"));
  const body = el("body", own, br, txt("On 29.12.26 09:16, Ben Muster <"), el("a", txt("ben@example.invalid")), txt("> "), el("br"), txt("wrote:"), el("br"), q2);
  lead = x.quoteLeadIn(body, q2);
  assert.equal(lead.node, br);
  assert.equal(lead.name, "Ben Muster");

  const q3 = el("blockquote", txt("alt"));
  assert.equal(x.quoteLeadIn(el("body", el("pre", txt("Das hat Ben gesagt:\n")), q3), q3), null);
});

test("Zitatzeile: Knopftext in den Sprachen", () => {
  for (const [locale, want] of [["en-US", "See More|from Ben"], ["de-DE", "Mehr anzeigen|von Ben"], ["fr-FR", "Afficher plus|de Ben"],
    ["es-ES", "Mostrar más|de Ben"], ["it-IT", "Mostra altro|di Ben"]]) {
    const y = lade({ locale });
    assert.equal(`${y.tr("See More")}|${y.tr("from {name}", { name: "Ben" })}`, want);
  }
});
