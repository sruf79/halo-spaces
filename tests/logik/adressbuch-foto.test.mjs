// Adressbuch: Zoom-Regler im Fotodialog und Einblenden des persönlichen Buchs bei neuem Kontakt
// (extension/api/adressbuch.js), nur mit erfundenen Daten
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function element() {
  const attrs = new Map(), hoerer = {};
  return {
    hidden: false, hoerer,
    setAttribute: (k, v) => attrs.set(k, v), getAttribute: k => attrs.get(k), hasAttribute: k => attrs.has(k),
    addEventListener: (t, f) => (hoerer[t] = f), prepend() {}, after() {}, remove() { this.weg = true; },
  };
}

function dialog() {
  const teile = [];
  const svg = element();
  const dlg = { querySelector: s => (s == "svg" ? svg : element()) };
  const doc = {
    activeElement: null,
    getElementById: id => (id == "photoDialog" ? dlg : null),
    createElementNS: () => teile[teile.push(element()) - 1],
  };
  const pd = {
    _previewRect: { width: 200, height: 100 }, _cropRect: { x: 50, y: 0, width: 100, height: 100 },
    _cropMask: element(), _dragRect: element(), orig: 0,
    _redrawCropRect() { this.orig++; },
  };
  const cw = { photoDialog: pd, document: doc, MutationObserver: class { observe() {} disconnect() {} } };
  return { cw, pd, teile, svg };
}

test("Fotodialog: Regler 100 vergrößert vierfach um die Mitte, der Ausschnitt bleibt im Bild", () => {
  const { hookPhotoDialog } = lade();
  const { cw, pd, teile } = dialog();
  const zurueck = [];
  const original = pd._redrawCropRect;
  hookPhotoDialog(cw, zurueck);
  const [knopf, regler] = teile;
  const ziehe = v => {
    regler.value = String(v);
    regler.hoerer.input();
    const { x, y, width, height } = pd._cropRect;
    return [x, y, width, height];
  };
  assert.deepEqual(ziehe(100), [87.5, 37.5, 25, 25]);
  assert.deepEqual(ziehe(0), [50, 0, 100, 100]);
  pd._cropRect = { x: 180, y: 80, width: 20, height: 20 };
  assert.deepEqual(ziehe(0), [100, 0, 100, 100]);
  assert.equal(pd.orig, 3);
  assert.equal(pd._dragRect.getAttribute("rx"), 50);
  zurueck[0]();
  assert.equal(pd._redrawCropRect, original);
  assert.deepEqual([knopf.weg, regler.weg], [true, true]);
});

test("Fotodialog: „Choose…“ öffnet die Dateiwahl, Regler von 0 bis 100 beschriftet; nur einmal", () => {
  const { hookPhotoDialog } = lade();
  const { cw, pd, teile } = dialog();
  let init = 0, klick = 0, wahl = 0;
  pd.init = () => init++;
  hookPhotoDialog(cw, []);
  const [knopf, regler] = teile;
  assert.deepEqual([init, knopf.id, knopf.type, knopf.textContent], [1, "mcPhotoChoose", "button", "Choose…"]);
  assert.deepEqual([regler.type, regler.min, regler.max, regler.getAttribute("aria-label")], ["range", "0", "100", "Zoom"]);
  pd._showFilePicker = () => wahl++;
  knopf.hoerer.click();
  pd._inputTarget = { click: () => klick++ };
  knopf.hoerer.click();
  assert.deepEqual([wahl, klick], [1, 1]);
  const get = cw.document.getElementById;
  cw.document.getElementById = id => (id == "mcPhotoChoose" ? knopf : get(id));
  hookPhotoDialog(cw, []);
  assert.equal(teile.length, 2);
});

test("Fotodialog: nach dem Neuzeichnen folgt der Regler der Größe, ohne Bild ist er ausgeblendet", () => {
  const { hookPhotoDialog } = lade();
  const { cw, pd, teile } = dialog();
  hookPhotoDialog(cw);
  const regler = teile[1];
  pd._cropRect = { x: 0, y: 0, width: 25, height: 25 };
  pd._redrawCropRect();
  assert.equal(regler.value, "100");
  pd._cropRect = { x: 0, y: 0, width: 40, height: 40 };
  pd._redrawCropRect();
  assert.equal(regler.value, "50");
  assert.equal(regler.hidden, false);
  const leer = dialog();
  leer.svg.setAttribute("hidden", "");
  hookPhotoDialog(leer.cw);
  assert.equal(leer.teile[1].hidden, true);
});

test("Adressbuch: ein neuer Kontakt im persönlichen Buch blendet es dauerhaft ein, einer in anderen Büchern nicht", () => {
  const h = lade();
  const beobachter = new Set(), themen = [];
  h.context.Services.obs.addObserver = (o, t) => (beobachter.add(o), themen.push(t));
  h.context.Services.obs.removeObserver = (o, t) => themen.splice(themen.indexOf(t), 1);
  h.context.MailServices = { ab: { getDirectory: () => ({ UID: "pab" }) } };
  const zurueck = [];
  h.watchPersonalBook(zurueck);
  assert.deepEqual(themen, ["addrbook-contact-created", "addrbook-list-created"]);
  const [o] = beobachter;
  o.observe(null, themen[0], "anderes");
  o.observe(null, themen[0], null);
  assert.equal(h.prefs.has("extensions.mailcards.showPersonalAddressBook"), false);
  o.observe(null, themen[0], "pab");
  assert.equal(h.prefs.get("extensions.mailcards.showPersonalAddressBook"), true);
  zurueck[0]();
  assert.equal(themen.length, 0);
});
