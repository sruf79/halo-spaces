// Konversation: wo der Fokus steht und was vorgeht, wenn Alt+↓/↑ bzw. Esc gedrückt wird (keyZone, popupOpen, dialogOpen,
// searchOpen), Lage einer Karte (cardBounds), Rahmen weg (unselect) und Ansage (announce)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const { ConversationCards, context } = lade();
context.log = () => {};
const conv = mehr => Object.assign(Object.create(ConversationCards.prototype), mehr);

function aufbau() {
  const win = fenster(), d = win.document;
  const pane = el(d, "div#messagePane"), box = el(d, "div#mcConversation");
  pane.append(box);
  const teile = {
    liste: el(d, "tr"), ordner: el(d, "li"), feld: el(d, "input"), frei: el(d, "div", { contenteditable: "true" }), zu: el(d, "div", { contenteditable: "false" }),
  };
  d.body.append(el(d, "div#folderPane", {}, el(d, "ul#folderTree", {}, teile.ordner)), el(d, "div#threadTree", {}, teile.liste, teile.feld), pane);
  box.append(teile.frei, teile.zu);
  return { win, d, pane, box, ...teile, c: conv({ win, pane, box }) };
}

test("Konversation, Fokus: Mailliste, Ordnerliste, Konversation, sonst", () => {
  const { c, d, liste, ordner, box } = aufbau();
  assert.equal(c.keyZone(liste, false), "list");
  assert.equal(c.keyZone(ordner, false), "folders");
  assert.equal(c.keyZone(box, false), "conv");
  assert.equal(c.keyZone(d.body, false), "other");
  assert.equal(c.keyZone(d, false), "other"); // Ereignis am Dokument
  assert.equal(c.keyZone(null, false), "other");
});

test("Konversation, Fokus: Eingabefelder gehen immer vor, auch in Liste und Mail; abgeschaltetes contenteditable nicht", () => {
  const { c, d, feld, frei, zu, liste } = aufbau();
  assert.equal(c.keyZone(feld, false), "field");
  assert.equal(c.keyZone(frei, false), "field");
  assert.equal(c.keyZone(frei, true), "field");
  assert.equal(c.keyZone(zu, false), "conv");
  for (const n of ["textarea", "select", "menulist", "search-textbox"]) {
    const e = el(d, n);
    d.body.append(e);
    assert.equal(c.keyZone(e, false), "field", n);
  }
  liste.isContentEditable = true;
  assert.equal(c.keyZone(liste, false), "field");
  delete liste.isContentEditable;
  d.designMode = "on";
  assert.equal(c.keyZone(liste, false), "field");
});

test("Konversation, Fokus: in der Mailansicht einer Karte zählt alles als Konversation, auch Textknoten und Dokument", () => {
  const { c, d, box } = aufbau();
  const text = d.createTextNode("Hallo");
  box.append(text);
  assert.equal(c.keyZone(text, false), "conv");
  const innen = fenster().document;
  assert.equal(c.keyZone(innen, true), "conv");
  assert.equal(c.keyZone(innen.body, true), "conv");
  assert.equal(c.keyZone(null, true), "conv");
});

test("Konversation: offenes Menü oder Fläche geht vor, geschlossene nicht, auch im Hauptfenster und im Dokument der Mail", () => {
  const { c, d, win, liste } = aufbau();
  const haupt = fenster();
  win.top = haupt;
  const menue = el(haupt.document, "menupopup"), flaeche = el(d, "panel");
  haupt.document.body.append(menue);
  d.body.append(flaeche);
  menue.state = flaeche.state = "closed";
  assert.equal(c.popupOpen(liste), false);
  for (const zustand of ["open", "showing"]) {
    menue.state = zustand;
    assert.equal(c.popupOpen(liste), true, zustand);
  }
  menue.state = "hiding";
  assert.equal(c.popupOpen(liste), false);
  flaeche.state = "open";
  assert.equal(c.popupOpen(liste), true);
  flaeche.state = "closed";
  // Taste im Menü selbst
  const punkt = el(d, "menuitem");
  flaeche.append(punkt);
  assert.equal(c.popupOpen(punkt), true);
  const innen = fenster().document, drin = el(innen, "panel");
  drin.state = "open";
  innen.body.append(drin);
  assert.equal(c.popupOpen(innen.body), true);
});

test("Konversation: nur ein offener Dialog und nur der sichtbare Schnellfilter gehen bei Esc vor", () => {
  const { c, d, liste } = aufbau();
  const dialog = el(d, "dialog"), filter = el(d, "div#quickFilterBar");
  assert.equal(c.searchOpen(), false, "ohne Schnellfilter");
  d.body.append(dialog, filter);
  assert.equal(c.dialogOpen(liste), false);
  dialog.setAttribute("open", "");
  assert.equal(c.dialogOpen(liste), true);
  assert.equal(c.searchOpen(), false, "nicht dargestellt");
  filter.rect = { width: 300, height: 30 };
  assert.equal(c.searchOpen(), true);
  filter.hidden = true;
  assert.equal(c.searchOpen(), false);
});

test("Konversation: jedes Dokument nur einmal durchsucht, fehlende weggelassen", () => {
  const { c, d, liste } = aufbau();
  assert.deepEqual([...c.keyDocs(liste)].map(x => x == d), [true]);
  assert.equal(c.keyDocs(null).length, 1);
});

test("Konversation: Lage einer Karte bis zur Unterkante des Mailkopfs, ohne geladene Mail 80 px, nie über die Karte hinaus", () => {
  const { c, d } = aufbau();
  const karte = (hoehe, kopf, kopfOben = 0) => {
    const k = el(d, "div.mc-conv-card");
    k.rect = { top: 100, height: hoehe };
    if (kopf !== undefined) {
      const b = el(d, "browser.mc-conv-browser"), innen = fenster().document, h = el(innen, "div#messageHeader");
      b.rect = { top: 110, height: hoehe - 10 };
      h.rect = { top: kopfOben, height: kopf };
      innen.body.append(h);
      b.contentDocument = innen;
      k.append(b);
    }
    return k;
  };
  assert.deepEqual({ ...c.cardBounds(karte(500, 120), true) }, { top: 100, head: 230, selected: true });
  assert.equal(c.cardBounds(karte(500, 40, 20), false).head, 170, "Unterkante, nicht nur die Höhe des Kopfs");
  assert.deepEqual({ ...c.cardBounds(karte(500), false) }, { top: 100, head: 180, selected: false });
  assert.equal(c.cardBounds(karte(500, 0), false).head, 180, "Kopf noch ohne Höhe");
  assert.equal(c.cardBounds(karte(60), false).head, 160, "niedrige Karte");
  const weg = karte(500);
  weg.append(Object.defineProperty(el(d, "browser.mc-conv-browser"), "contentDocument", { get() {
    throw new Error("Zugriff verweigert");
  } }));
  assert.equal(c.cardBounds(weg, false).head, 180);
});

test("Konversation: Esc nimmt den Rahmen weg und frischt die Knöpfe einmal auf, ohne Rahmen nichts", () => {
  const { box, d, win } = aufbau();
  let aufgefrischt = 0;
  const c = conv({ box, win, refreshToolbar: () => aufgefrischt++ });
  c.unselect();
  assert.equal(aufgefrischt, 0);
  const k = el(d, "div.mc-conv-card.mc-selected");
  box.append(k);
  c.unselect();
  assert.equal(k.classList.contains("mc-selected"), false);
  assert.equal(aufgefrischt, 1);
});

test("Konversation im eigenen Fenster: nach Esc zeigt die Mailansicht wieder die geöffnete Mail, auch nach einem Fehler nicht gesperrt", () => {
  const { box, d, win } = aufbau();
  const gezeigt = [];
  const hdr = { folder: { getUriForMsg: () => "imap-message://a#1" } };
  const cw = { gMessage: {}, displayMessage: uri => gezeigt.push(uri) };
  const c = conv({ box, win, refreshToolbar() {}, selectedHdr: hdr, browser: { contentWindow: cw } });
  const waehle = () => box.replaceChildren(el(d, "div.mc-conv-card.mc-selected"));
  waehle();
  c.unselect();
  assert.deepEqual(gezeigt, ["imap-message://a#1"]);
  cw.gMessage = hdr; // steht schon da
  waehle();
  c.unselect();
  assert.equal(gezeigt.length, 1);
  cw.gMessage = {};
  cw.displayMessage = () => {
    throw new Error("Ordner weg");
  };
  waehle();
  c.unselect();
  assert.equal(c.syncing, false);
});

test("Konversation: Ansage mit Absender und Datum in einer einzigen unsichtbaren Zeile, ohne Mail keine", () => {
  const { box, d, win } = aufbau();
  const c = conv({ box, win });
  const karte = hdr => Object.assign(el(d, "div.mc-conv-card"), { __mcHdr: hdr });
  c.announce(karte(null));
  assert.ok(box.querySelector(".mc-conv-say") === null);
  c.announce(karte({ mime2DecodedAuthor: "Anna Beispiel", author: "=?x?=", date: new Date(2027, 0, 1, 9, 5).getTime() * 1000 }));
  const say = box.querySelector(".mc-conv-say");
  assert.match(say.textContent, /^Anna Beispiel, Jan 1, 2027, 9:05\sAM$/);
  assert.equal(say.getAttribute("aria-live"), "polite");
  c.announce(karte({ author: "ben@example.invalid", date: new Date(2027, 0, 2, 18, 0).getTime() * 1000 }));
  assert.match(say.textContent, /^ben@example\.invalid, Jan 2, 2027, 6:00\sPM$/);
  assert.equal(box.querySelectorAll(".mc-conv-say").length, 1);
});

test("Konversation: ein Fehler in der Taste bricht nichts ab, inside kommt an", () => {
  const gesehen = [];
  const c = conv({ onCardKey: (e, inside) => {
    gesehen.push(inside);
    throw new Error("x");
  } });
  assert.doesNotThrow(() => c.keyHandler()({}));
  assert.doesNotThrow(() => c.keyHandler(true)({}));
  assert.deepEqual(gesehen, [false, true]);
});
