// Chat ohne Thunderbird: Variante des Chat-Stils im Dunkelmodus und Merkmal „99+“ am Chat-Symbol
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const STIL = "messenger.options.messagesStyle.theme";
const VARIANTE = "messenger.options.messagesStyle.variant";

// Hauptfenster mit umschaltbarem Dunkelmodus
function fenster(dunkel) {
  const hoerer = new Set();
  const mq = { matches: dunkel, addEventListener: (_t, fn) => hoerer.add(fn), removeEventListener: (_t, fn) => hoerer.delete(fn) };
  return { hoerer, matchMedia: () => mq, addEventListener() {}, schalte(an) {
    mq.matches = an;
    hoerer.forEach(fn => fn());
  } };
}

// watchChatVariant() mit Vorgabe „Light“ (Thunderbirds Standard)
function starte({ dunkel, stil = null, vorgabe = "Light" }) {
  const x = lade({ prefs: stil ? { [STIL]: stil } : {} });
  const { Services } = x.context;
  const stand = { vorgabe, beobachter: null, fenster: null };
  Services.prefs.getDefaultBranch = () => ({
    getCharPref(k) {
      assert.equal(k, VARIANTE);
      if (stand.vorgabe === null) {
        throw new Error("NS_ERROR_UNEXPECTED");
      }
      return stand.vorgabe;
    },
    setCharPref: (_k, v) => (stand.vorgabe = v),
  });
  Services.prefs.addObserver = (_k, fn) => (stand.beobachter = fn);
  Services.prefs.removeObserver = (_k, fn) => stand.beobachter == fn && (stand.beobachter = null);
  const w = fenster(dunkel);
  Services.wm.getMostRecentWindow = () => w;
  x.context.ExtensionSupport = { registerWindowListener: (_n, l) => l.onLoadWindow(w), unregisterWindowListener: n => (stand.abgemeldet = n) };
  const ich = { restorers: [] };
  x.CardEnhancer.prototype.watchChatVariant.call(ich);
  return { stand, w, prefs: x.prefs, zurueck: () => ich.restorers.forEach(fn => fn()), restorers: ich.restorers };
}

test("Chat-Stil: im Dunkelmodus die Variante „Dark“, hell Thunderbirds Vorgabe, auch beim Umschalten", () => {
  assert.equal(starte({ dunkel: true }).stand.vorgabe, "Dark");
  const { stand, w } = starte({ dunkel: false });
  assert.equal(stand.vorgabe, "Light");
  w.schalte(true);
  assert.equal(stand.vorgabe, "Dark");
  w.schalte(false);
  assert.equal(stand.vorgabe, "Light");
});

test("Chat-Stil: ein anderer Stil behält im Dunkelmodus seine Vorgabe, auch wenn er erst später gewählt wird", () => {
  assert.equal(starte({ dunkel: true, stil: "bubbles" }).stand.vorgabe, "Light");
  const { stand, prefs } = starte({ dunkel: true });
  prefs.set(STIL, "bubbles");
  stand.beobachter();
  assert.equal(stand.vorgabe, "Light");
  prefs.set(STIL, "mail");
  stand.beobachter();
  assert.equal(stand.vorgabe, "Dark");
});

test("Chat-Stil: eine selbst gewählte Variante bleibt unberührt, Abschalten stellt die Vorgabe zurück und meldet alles ab", () => {
  const { stand, w, prefs, zurueck } = starte({ dunkel: true });
  assert.equal(prefs.has(VARIANTE), false, "nur die Vorgabe wird umgestellt, nie der Wert des Nutzers");
  assert.equal(w.hoerer.size, 1);
  zurueck();
  assert.equal(stand.vorgabe, "Light");
  assert.equal(stand.beobachter, null);
  assert.equal(stand.abgemeldet, "mail-cards-chatvariant");
  assert.equal(w.hoerer.size, 0);
});

test("Chat-Stil: ohne Vorgabe in Thunderbird (Chat fehlt) passiert nichts", () => {
  const { stand, restorers } = starte({ dunkel: true, vorgabe: null });
  assert.equal(stand.vorgabe, null);
  assert.equal(restorers.length, 0);
});

test("Chat-Symbol: „99+“ nach der Zahl in data-l10n-args, sonst nach dem Text; unlesbare Angaben zählen als Text", () => {
  const viele = (args, text) => {
    const x = lade();
    let an = null;
    const button = { toggleAttribute: (_n, wert) => (an = wert), removeAttribute() {}, querySelector: () => ({ getAttribute: () => args, textContent: text }) };
    const w = { document: { getElementById: id => (id == "chatButton" ? button : null) }, MutationObserver: class { observe() {} disconnect() {} } };
    x.CardEnhancer.prototype.hookChatBadge.call({ addWinRestorer() {} }, w);
    return an;
  };
  assert.equal(viele('{"count":100}', "99"), true);
  assert.equal(viele('{"count":99}', "100"), false);
  assert.equal(viele('{"count":0}', "500"), false, "0 ist eine Angabe");
  assert.equal(viele(null, "150"), true);
  assert.equal(viele("kaputt", "150"), true);
  assert.equal(viele("{}", ""), false);
});
