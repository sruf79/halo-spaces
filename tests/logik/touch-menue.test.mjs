// SWI3w: langes Drücken (contextmenu mit linker Taste, Quelle Finger) wird an der Liste als Rechtsklick weitergeschickt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function liste() {
  const hoerer = [];
  const gesendet = [];
  const win = { MouseEvent: class { constructor(art, opt) { this.type = art; Object.assign(this, opt); } } };
  const el = {
    ownerDocument: { defaultView: win },
    addEventListener: (art, fn, einfang) => hoerer.push({ art, fn, einfang }),
    removeEventListener: (art, fn) => hoerer.splice(hoerer.findIndex(h => h.art == art && h.fn == fn), 1),
  };
  const ereignis = (button, quelle, alt) => {
    const e = { button, ...(alt ? { mozInputSource: quelle } : { inputSource: quelle }), clientX: 3, clientY: 4, screenX: 5, screenY: 6, verhindert: false, gestoppt: false,
      preventDefault() { this.verhindert = true; }, stopImmediatePropagation() { this.gestoppt = true; },
      target: { dispatchEvent: x => gesendet.push(x) } };
    return e;
  };
  return { el, hoerer, gesendet, ereignis };
}

test("Finger-Druck mit linker Taste wird zum Rechtsklick an derselben Stelle, Maus und Rechtsklick bleiben", () => {
  const { hookTouchMenu } = lade();
  const { el, hoerer, gesendet, ereignis } = liste();
  const rest = [];
  hookTouchMenu(el, { push: f => rest.push(f) });
  assert.equal(hoerer.length, 1);
  assert.equal(hoerer[0].einfang, true);
  hookTouchMenu(el, { push: f => rest.push(f) });
  assert.equal(hoerer.length, 1, "nur einmal einhängen");
  const maus = ereignis(0, 4), tast = ereignis(0, 6);
  hoerer[0].fn(maus);
  hoerer[0].fn(ereignis(2, 5));
  assert.equal(gesendet.length, 0);
  assert.equal(maus.verhindert, false);
  const finger = ereignis(0, 5);
  hoerer[0].fn(finger);
  assert.equal(finger.verhindert && finger.gestoppt, true);
  assert.equal(gesendet.length, 1);
  assert.equal(gesendet[0].type, "contextmenu");
  assert.equal(gesendet[0].button, 2);
  assert.equal(gesendet[0].screenX, 5);
  hoerer[0].fn(tast);
  assert.equal(tast.verhindert || tast.gestoppt, false, "Tastatur (Menütaste) bleibt unberührt");
  assert.equal(gesendet.length, 1);
  // ältere Ereignisse kennen nur mozInputSource
  const altMaus = ereignis(0, 4, true);
  hoerer[0].fn(altMaus);
  assert.equal(altMaus.verhindert, false);
  assert.equal(gesendet.length, 1);
  const altFinger = ereignis(0, 5, true);
  hoerer[0].fn(altFinger);
  assert.equal(altFinger.verhindert && altFinger.gestoppt, true);
  assert.equal(gesendet.length, 2);
  rest[0]();
  assert.equal(hoerer.length, 0);
  assert.equal(el.__mcTouchMenu, undefined);
  hookTouchMenu(null, { push() {} });
});
