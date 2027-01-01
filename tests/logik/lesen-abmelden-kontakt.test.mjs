// Reine Funktionen aus api/lesen.js: gemerkte Abmeldungen, Text der Empfängerzeile, gleiche Kontakte, Zoom-Messung
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const hole = (opt, ...namen) => {
  const g = lade(opt);
  return [g, ...namen.map(n => vm.runInContext(n, g.context))];
};
const j = x => JSON.parse(JSON.stringify(x));
const PREF = "extensions.mailcards.unsubscribedLists";

test("unsubscribedLists: kaputter oder fremder Wert ergibt eine leere Liste", () => {
  for (const wert of ["{", "{\"a\":1}", "7"]) {
    const [, liste] = hole({ prefs: { [PREF]: wert } }, "unsubscribedLists");
    assert.deepEqual(j(liste()), []);
  }
});

test("rememberUnsubscribed: ohne Doppelte, neueste zuletzt, höchstens 500, leer zählt nicht", () => {
  const alt = Array.from({ length: 500 }, (_, i) => "k" + i);
  const [g, merke] = hole({ prefs: { [PREF]: JSON.stringify(alt) } }, "rememberUnsubscribed");
  const stand = () => JSON.parse(g.prefs.get(PREF));
  merke("");
  assert.equal(stand().length, 500);
  merke("k3");
  assert.equal(stand().length, 500);
  assert.equal(stand().at(-1), "k3");
  merke("neu");
  assert.deepEqual([stand().length, stand()[0], stand().at(-1)], [500, "k1", "neu"]);
});

test("unsubscribeKey: List-ID vor Absender, klein geschrieben", () => {
  const [g, key] = hole({}, "unsubscribeKey");
  vm.runInContext("MailServices", g.context).headerParser = { parseDecodedHeader: h => (h ? [{ email: h }] : []) };
  const hdr = { author: "News@Example.invalid" };
  assert.equal(key({ "list-id": { headerValue: "Neues <News.Example.invalid>" } }, hdr), "list:news.example.invalid");
  assert.equal(key({ "list-id": { headerValue: " Abc " } }, hdr), "list:abc");
  assert.equal(key({}, hdr), "from:news@example.invalid");
  assert.equal(key(null, { author: "" }), "");
  assert.equal(key(null, undefined), "");
});

test("contactPickerAddress: Name nur, wenn er als genau diese Adresse gelesen wird", () => {
  const [, adresse] = hole({}, "contactPickerAddress");
  const e = { name: "Anna", email: "a@example.invalid" };
  const parser = gelesen => ({
    makeMimeAddress: (n, m) => `${n} <${m}>`,
    makeFromDisplayAddress: full => [{ email: e.email, toString: () => full }],
    parseDecodedHeader: () => gelesen,
  });
  assert.equal(adresse({ name: "", email: e.email }, null), e.email);
  assert.equal(adresse({ name: e.email, email: e.email }, null), e.email);
  assert.equal(adresse(e, parser([{ email: e.email }])), "Anna <a@example.invalid>");
  assert.equal(adresse(e, parser([{ email: e.email }, { email: "b@example.invalid" }])), e.email);
  assert.equal(adresse(e, { makeMimeAddress: () => { throw new Error("x"); } }), e.email);
});

test("contactFactsFit: Firma, Geburtstag (auch ohne Jahr) und Anschrift dürfen sich nicht widersprechen", () => {
  const [, passt] = hole({}, "contactFactsFit");
  assert.equal(passt({}, {}), true);
  assert.equal(passt({ org: "A" }, { org: "B" }), false);
  assert.equal(passt({ org: "A" }, {}), true);
  assert.equal(passt({ bday: "1980|03-05" }, { bday: "--|03-05" }), true);
  assert.equal(passt({ bday: "1980|03-05" }, { bday: "--|04-05" }), false);
  assert.equal(passt({ bday: "1980|03-05" }, { bday: "1981|03-05" }), false);
  const wo = (...teile) => ({ addresses: [teile] });
  assert.equal(passt(wo("Weg 1", "", "Wien"), wo("Weg 1", "1010", "Wien")), true);
  assert.equal(passt(wo("Weg 1", "1010", "Wien"), wo("Weg 2", "1010", "Wien")), false);
});

test("cardsShown: nur eingehängt, sichtbar und nicht als Stapel", () => {
  const [, sichtbar] = hole({}, "cardsShown");
  const box = (isConnected, stapel, rects) => ({ isConnected, classList: { contains: () => stapel }, getClientRects: () => ({ length: rects }) });
  assert.equal(sichtbar(box(true, false, 1)), true);
  assert.equal(sichtbar(box(false, false, 1)), false);
  assert.equal(sichtbar(box(true, true, 1)), false);
  assert.equal(sichtbar(box(true, false, 0)), false);
  assert.equal(sichtbar(null), false);
});

test("mailZoomWirksam: Verhältnis der Bildpunkte von Mailtext und Fenster", () => {
  const [, stufe] = hole({}, "mailZoomWirksam");
  assert.equal(stufe({ contentWindow: { devicePixelRatio: 2.5 }, ownerDocument: { defaultView: { devicePixelRatio: 2 } } }), 1.25);
  assert.equal(stufe({ ownerDocument: {} }), 1);
});

test("mailZoomStelle: Anteil im Element plus Abstand daneben, Zeichen unter dem Punkt, Fläche ohne Treffer", () => {
  const [, stelle] = hole({}, "mailZoomStelle");
  const img = { localName: "img", getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 50 }) };
  const doc = ziel => ({ documentElement: {}, body: {}, elementFromPoint: () => ziel, caretPositionFromPoint: () => null });
  assert.deepEqual(j([stelle(doc(img), 60, 45).x, stelle(doc(img), 60, 45).y]), [{ f: 0.5, d: 0 }, { f: 0.5, d: 0 }]);
  assert.deepEqual(j(stelle(doc(img), 130, 45).x), { f: 1, d: 20 });
  const leer = doc(null);
  assert.equal(stelle(leer, 1, 1), null);
  let start = 0;
  const range = {
    setStart: (_, o) => (start = o), setEnd() {},
    getBoundingClientRect: () => ({ left: start * 10, width: 10, top: 0, bottom: 20, height: 20 }),
  };
  const text = { documentElement: {}, body: {}, elementFromPoint: () => ({ localName: "span" }),
    caretPositionFromPoint: () => ({ offsetNode: { nodeType: 3, length: 5 }, offset: 2 }), createRange: () => range };
  const s = stelle(text, 18, 10);
  assert.equal(s.ziel, range);
  assert.equal(start, 1);
  assert.ok(Math.abs(s.x.f - 0.8) < 1e-9 && s.x.d === 0);
});
