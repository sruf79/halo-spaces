// Weiterleitungskopf beim Verfassen (appleForwardHeader): aus „-------- Forwarded Message --------“ wird
// „Begin forwarded message:“. Ein wieder geöffneter Entwurf hat die Zeile schon ersetzt; dann darf keine
// spätere Zeile der Form „-----…-----“ im Zitat (etwa „-----Original Message-----“) umgeschrieben werden
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

// kleine Attrappe des Mailtexts: Kinder des Weiterleitungsblocks als Text- und Elementknoten
const text = data => ({ nodeType: 3, data });
const el = (localName, extra = {}) => ({ nodeType: 1, localName, ...extra });

function fenster(kinder, art = 4) {
  const box = {
    childNodes: kinder,
    querySelector: () => null, // ohne Kopftabelle: nur die Textzeilen zählen
  };
  const body = { querySelector: sel => (sel == ".moz-forward-container" ? box : null) };
  const compose = { bodyModified: false };
  return {
    win: {
      GetCurrentEditorElement: () => ({ contentDocument: { body } }),
      GetCurrentEditor: () => ({ resetModificationCount() {} }),
      gMsgCompose: compose,
      gComposeType: art, // 4 = Weiterleiten im Text, 1 = Antwort, 5 = Entwurf
    },
    kinder,
  };
}

test("Weiterleitung: neue Weiterleitung bekommt „Begin forwarded message:“", () => {
  const { appleForwardHeader } = lade();
  const { win, kinder } = fenster([el("br"), el("br"), text("-------- Forwarded Message --------\n"), el("table"), text("Hallo")]);
  assert.equal(appleForwardHeader(win), true);
  assert.equal(kinder[2].data, "Begin forwarded message:");
  assert.equal(kinder[4].data, "Hallo");
});

test("Weiterleitung: wieder geöffneter Entwurf behält „-----Original Message-----“ im Zitat", () => {
  const { appleForwardHeader } = lade();
  const { win, kinder } = fenster([el("br"), el("br"), text("Begin forwarded message:"), el("table"), el("br"),
    text("Text der Mail"), el("br"), text("-----Original Message-----"), el("br"), text("Zitat")]);
  assert.equal(appleForwardHeader(win), true);
  assert.equal(kinder[2].data, "Begin forwarded message:");
  assert.equal(kinder[7].data, "-----Original Message-----");
});

test("Weiterleitung: Trennzeile im Zitat bleibt auch ohne Kopftabelle und Leerzeilen davor", () => {
  const { appleForwardHeader } = lade();
  const { win, kinder } = fenster([text("\n"), text("Begin forwarded message:"), text("\n"), text("-----Original Message-----")]);
  appleForwardHeader(win);
  assert.equal(kinder[3].data, "-----Original Message-----");
});

test("Weiterleitung: Antwort auf eine weitergeleitete Mail lässt das Zitat unverändert", () => {
  const { appleForwardHeader } = lade();
  const { win, kinder } = fenster([el("br"), text("-------- Forwarded Message --------\n"), el("table"), text("Hallo")], 1);
  assert.equal(appleForwardHeader(win), true);
  assert.equal(kinder[1].data, "-------- Forwarded Message --------\n");
});

test("Weiterleitung: Entwurf und Vorlage lassen den Block unverändert", () => {
  const { appleForwardHeader } = lade();
  for (const art of [5, 7]) {
    const { win, kinder } = fenster([text("-------- Forwarded Message --------\n")], art);
    assert.equal(appleForwardHeader(win), true);
    assert.equal(kinder[0].data, "-------- Forwarded Message --------\n");
  }
});
