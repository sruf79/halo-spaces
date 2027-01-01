// Exchange-Mails in der Mailansicht (lesen.js) mit Attrappen: Thunderbird zeigt sie unter x-moz-ews: bzw. x-moz-graph:
// (MESSAGE_PROTOCOLS in parent/ext-mail.js, Thunderbird 162); am echten Konto noch nicht nachgesehen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

// breite Mail (800 px) in einer 400 px breiten Ansicht
function ansicht(uri) {
  const { context } = lade();
  const fehler = [];
  context.log = (...t) => fehler.push(t.join(" "));
  context.mailStripColor = () => "grau";
  context.stripReach = () => {};
  context.stripReachReset = () => {};
  const root = el("html", { clientWidth: 400, scrollWidth: 800 });
  const body = el("body", { scrollWidth: 800, getBoundingClientRect: () => ({ left: 0 }), querySelector: () => null, isConnected: true });
  body.dataset ??= {};
  const mdoc = el("doc", { documentElement: root, body, documentURI: uri });
  const iw = el("win", { scrollX: 0, scrollY: 0, scrollTo() {}, requestAnimationFrame() {}, ResizeObserver: class { observe() {} } });
  const mp = el("browser", { contentDocument: mdoc, contentWindow: iw });
  const doc = dokument({ messagepane: mp, messagepanebox: el("box") });
  doc.defaultView = el("window", { matchMedia: () => el("mq"), getComputedStyle: () => ({ getPropertyValue: () => "grau" }),
    MutationObserver: class { observe() {} disconnect() {} } });
  context.applyMailStrip(doc);
  context.fitWideMessage(doc);
  assert.deepEqual(fehler, [], uri);
  return { streifen: mp.hasAttribute("mc-strip"), angepasst: body.dataset.mcFit == "1" };
}

test("Mailansicht: Randstreifen und Anpassen breiter Mails bei IMAP, POP, Newsgruppen und Dateien, nicht bei Webseiten", () => {
  for (const uri of ["imap://x@y/1", "mailbox:///x?number=1", "news://x/1", "file:///x.eml"]) {
    assert.deepEqual(ansicht(uri), { streifen: true, angepasst: true }, uri);
  }
  for (const uri of ["about:blank", "https://example.org/", "x-moz-anderes://x/1"]) {
    assert.deepEqual(ansicht(uri), { streifen: false, angepasst: false }, uri);
  }
});

for (const uri of ["x-moz-ews://x@y/1", "x-moz-graph://x@y/1"]) {
  const ist = ansicht(uri); // (außerhalb: nur die Erwartung darf scheitern)
  bekannterFehler(`Mailansicht: Exchange-Mail unter ${uri.split("/")[0]} ohne Randstreifen, breite Mail wird nicht angepasst`, () => {
    assert.deepEqual(ist, { streifen: true, angepasst: true });
  });
}
