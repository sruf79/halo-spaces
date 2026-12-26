// Symbolleisten-Überlauf wie Apple Mail: Pillen weichen nur ganz, in fester Reihenfolge
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lade } from "./lader.mjs";

// (Felder aus dem vm-Kontext haben andere Prototypen)
const j = x => JSON.parse(JSON.stringify(x));

const MAIL = ["spacer", "get-messages", "write-message", "spacer", "reply", "reply-all", "forward-inline", "archive", "delete", "junk",
  "move-to", "mark-as", "spacer", "search-bar"];

test("Überlauf: Mail-Pillen weichen von rechts nach links und immer ganz", () => {
  const { overflowPills } = lade();
  assert.deepEqual(j(overflowPills(MAIL)), [["mark-as"], ["move-to"], ["archive", "delete", "junk"], ["reply", "reply-all", "forward-inline"]]);
});

test("Überlauf: Abrufen + Verfassen und „Neu“ weichen nie, fehlende Knöpfe fallen aus der Pille", () => {
  const { overflowPills } = lade();
  assert.deepEqual(j(overflowPills(["get-messages", "write-message", "reply", "forward-inline", "search-bar"])), [["reply", "forward-inline"]]);
  assert.deepEqual(j(overflowPills(["spacer", "new-event", "new-task", "spacer", "search-bar"])), []);
  assert.deepEqual(j(overflowPills(["create-contact", "create-address-book", "create-list"])), [["create-address-book", "create-list"]]);
});

test("Überlauf: Knöpfe von Add-ons weichen zuerst, jeder als eigene Pille, von rechts", () => {
  const { overflowPills } = lade();
  assert.deepEqual(j(overflowPills(["write-message", "addon-a", "reply", "addon-b", "search-bar"])), [["addon-b"], ["addon-a"], ["reply"]]);
  assert.deepEqual(j(overflowPills([])), []);
});

test("Überlauf: geöffnetes Suchfeld braucht Platz für Lupe + Platzhalter, sonst weichen weitere Pillen (GitHub #67)", () => {
  const { searchLack } = lade();
  // zu: wie bisher – breiter als die Lupe genügt, als Lupe festgehalten ebenso
  assert.equal(searchLack(42, false, false, 178), 0);
  assert.equal(searchLack(40, false, false, 178), 2);
  assert.equal(searchLack(40, false, true, 178), 0);
  // offen (Klick auf die Lupe): 42 px genügen nicht (so blieb es unter Linux stehen), erst 160 px bzw. der kürzere Platzhalter
  assert.equal(searchLack(42, true, false, 178), 117);
  assert.equal(searchLack(159.4, true, false, 178), 0);
  assert.equal(searchLack(158, true, false, 178), 1);
  assert.equal(searchLack(120, true, false, 120), 0);
  assert.equal(searchLack(100, true, false, 0), 59);
});

test("Überlauf: Suchfeld mit Kapseln braucht seine ganze Breite, höchstens 333 px", () => {
  const { searchLack } = lade();
  assert.equal(searchLack(160, true, false, 285, true), 124);
  assert.equal(searchLack(284, true, false, 285, true), 0);
  assert.equal(searchLack(300, true, false, 420, true), 32);
  // als Lupe gehalten ändert die Kapsel nichts
  assert.equal(searchLack(40, false, true, 285, true), 0);
});

test("Suchfeld wächst: weichende Knöpfe sind nach der Hälfte weg, zurückkommende erscheinen danach, Lage ohne Sprung", () => {
  const { glideAt } = lade();
  const at = (m, p) => j(glideAt(m, p));
  const weg = { x0: -30, x1: 10, o0: 1, o1: 0 }, her = { x0: 40, x1: 0, o0: 0, o1: 1 };
  assert.deepEqual([0, 0.25, 0.5, 1].map(p => at(weg, p)), [{ x: -30, opacity: 1 }, { x: -20, opacity: 0.5 }, { x: -10, opacity: 0 }, { x: 10, opacity: 0 }]);
  assert.deepEqual([0, 0.5, 0.75, 1].map(p => at(her, p)), [{ x: 40, opacity: 0 }, { x: 20, opacity: 0 }, { x: 10, opacity: 0.5 }, { x: 0, opacity: 1 }]);
  // mitten in der Bewegung umgekehrt: weiter von der sichtbaren Deckkraft aus, sofort
  assert.deepEqual([0, 0.5, 1].map(p => at({ x0: 8, x1: 0, o0: 0.4, o1: 1 }, p).opacity), [0.4, 0.7, 1]);
  // Überlauf-Knopf: eigenes Fenster
  assert.deepEqual([0, 0.2, 0.4, 1].map(p => at({ x0: 0, x1: 0, o0: 0, o1: 1, fade: [0, 0.4] }, p).opacity), [0, 0.5, 1, 1]);
});

test("Überlauf: Knopfzeile im Fenster einer Mail – Add-ons zuerst, dann rechts von außen nach innen, Antworten zuletzt, „Mehr“ nie (Board Nwzeo)", () => {
  const { headerPills } = lade();
  const ZEILE = ["hdrArchiveButton", "hdrTrashButton", "hdrJunkButton", "hdrReplyToSenderButton", "hdrSmartReplyButton", "hdrForwardButton",
    "otherActionsButton", "addon-a", "mcHdrPrintButton", "starMessageButton", "mcHdrFlagMenuButton", "mcHdrMoveButton", "mcHdrOverflowButton"];
  assert.deepEqual(j(headerPills(ZEILE)), [["addon-a"], ["mcHdrMoveButton"], ["starMessageButton", "mcHdrFlagMenuButton"], ["mcHdrPrintButton"],
    ["hdrArchiveButton", "hdrTrashButton", "hdrJunkButton"], ["hdrReplyToSenderButton", "hdrSmartReplyButton", "hdrForwardButton"]]);
  // fehlende Knöpfe fallen aus der Gruppe, leere Gruppen entfallen; ohne Knöpfe nichts
  assert.deepEqual(j(headerPills(["hdrTrashButton", "hdrSmartReplyButton", "otherActionsButton", "addon-a", "addon-b"])),
    [["addon-b"], ["addon-a"], ["hdrTrashButton"], ["hdrSmartReplyButton"]]);
  assert.deepEqual(j(headerPills([])), []);
});

// Today-Knopf und Suchfeld: Breite der Fensterknöpfe nur melden, wenn sie am Ende der Zeile stehen (GitHub #92)
function kaptionDoc({ links, breite = 75, rtl = false, ohneKnoepfe = false }) {
  const W = 1200;
  const rect = (left, width) => ({ left, right: left + width, width, top: 0, bottom: 40, y: 0, height: 40 });
  const zeile = rect(0, W);
  const box = ohneKnoepfe ? rect(0, 0) : links ? rect(0, breite) : rect(W - breite, breite);
  // bei Schreibrichtung rechts nach links liegt die Geometrie gespiegelt
  const spiegel = r => (rtl ? rect(W - r.right, r.width) : r);
  const doc = {
    __mcRtl: rtl,
    documentElement: { clientWidth: W },
  };
  const el = r => ({ ownerDocument: doc, getBoundingClientRect: () => spiegel(r) });
  doc.getElementById = () => el(zeile);
  doc.querySelector = () => el(box);
  return doc;
}

test("Fensterknöpfe: Breite nur, wenn sie am Ende der Zeile stehen (GitHub #92)", () => {
  const unter = (os, opt) => lade({ os }).captionWidth(kaptionDoc(opt));
  assert.equal(unter("Darwin", { links: false }), 0);
  assert.equal(unter("Linux", { links: false }), 75);
  assert.equal(unter("Linux", { links: true }), 0);
  assert.equal(unter("Linux", { links: true, rtl: true }), 0);
  assert.equal(unter("Linux", { links: false, rtl: true }), 75);
  assert.equal(unter("Linux", { ohneKnoepfe: true }), 0);
});

test("Fensterknöpfe links: Breite B nur, wenn sie am Anfang der Zeile stehen (GitHub #92)", () => {
  const unter = (os, opt) => lade({ os }).captionLead(kaptionDoc(opt));
  assert.equal(unter("Darwin", { links: true }), 0);
  assert.equal(unter("Linux", { links: true }), 75);
  assert.equal(unter("Linux", { links: true, breite: 130 }), 130);
  assert.equal(unter("Linux", { links: true, rtl: true }), 75);
  assert.equal(unter("Linux", { links: false }), 0);
  assert.equal(unter("Linux", { links: false, rtl: true }), 0);
  assert.equal(unter("Linux", { ohneKnoepfe: true }), 0);
});

test("Fensterknöpfe links: Platz für ≡, Seitenleisten-Knopf und Toolbar (GitHub #92)", () => {
  const { topLeftReserve } = lade({ os: "Linux" });
  // Knöpfe rechts oder Mac: die festen Werte aus userChrome.css
  assert.deepEqual({ ...topLeftReserve(0) }, { reserveWith: 12, reserveWithout: 84, flowWith: 0, flowWithout: 84 });
  // B = 75: ≡ bei 96 px, Seitenleisten-Knopf ausgeblendet bei 148 px (mit Bereiche-Leiste 148 − 88)
  assert.deepEqual({ ...topLeftReserve(75) }, { reserveWith: 60, reserveWithout: 148, flowWith: 0, flowWithout: 148 });
  // B = 130: ≡ bei 138 px, Seitenleisten-Knopf bei 190 px
  assert.deepEqual({ ...topLeftReserve(130) }, { reserveWith: 102, reserveWithout: 190, flowWith: 0, flowWithout: 190 });
});

// Toolbar-Zeile ohne Knöpfe: nur Ränder und Platz rechts; aus = Merkmal mc-no-today-btn am Wurzelelement
function leereZeile(aus) {
  const content = { children: [] };
  const win = { getComputedStyle: () => ({ paddingInlineEnd: "0px" }) };
  return {
    defaultView: win,
    documentElement: { hasAttribute: n => aus && n == "mc-no-today-btn" },
    getElementById: id => (id == "unifiedToolbarContent" ? content : null),
  };
}

test("Today-Pane-Knopf abgeschaltet: rechts nur 12 px statt 60 px Platz, auch im Bedarf der Toolbar (GitHub #92)", () => {
  const { todayBtnRoom, toolbarNeed } = lade({ os: "Darwin" });
  assert.equal(todayBtnRoom(leereZeile(false)), 60);
  assert.equal(todayBtnRoom(leereZeile(true)), 12);
  // 10 + Platz rechts + 12 (Mac ohne Fensterknöpfe)
  assert.equal(toolbarNeed(leereZeile(false)), 82);
  assert.equal(toolbarNeed(leereZeile(true)), 34);
});

test("Customize Toolbar: Häkchen „Show Today Pane button“ macht Save, Restore Default und Hinweis bedienbar wie eine Änderung an Knöpfen (GitHub #92)", () => {
  const { customizeButtons } = lade();
  const ruhig = { unsaved: false, isDefault: true, otherUnsaved: false, checked: true, saved: true };
  // nichts geändert, alles im Standard: wie Thunderbird
  assert.deepEqual({ ...customizeButtons(ruhig) }, { saveDisabled: true, resetDisabled: true, hintHidden: true });
  // Häkchen aus (gespeichert an): Save bedienbar, Hinweis sichtbar, Restore Default bedienbar
  assert.deepEqual({ ...customizeButtons({ ...ruhig, checked: false }) }, { saveDisabled: false, resetDisabled: false, hintHidden: false });
  // gespeichert aus, unverändert: nichts zu sichern, aber Abweichung vom Standard
  assert.deepEqual({ ...customizeButtons({ ...ruhig, checked: false, saved: false }) }, { saveDisabled: true, resetDisabled: false, hintHidden: true });
  // gespeichert aus, wieder an (z. B. Restore Default): zu sichern
  assert.deepEqual({ ...customizeButtons({ ...ruhig, saved: false }) }, { saveDisabled: false, resetDisabled: true, hintHidden: false });
  // Thunderbirds eigenes Urteil bleibt: Änderung an Knöpfen, Leiste nicht im Standard, andere Bereiche
  assert.deepEqual({ ...customizeButtons({ ...ruhig, unsaved: true, isDefault: false, otherUnsaved: true }) },
    { saveDisabled: false, resetDisabled: false, hintHidden: false });
});

test("Urb0c: Breite des offenen Suchfelds", () => {
  const { searchOpenWidth } = lade();
  assert.equal(searchOpenWidth(0, false), 160);
  assert.equal(searchOpenWidth(0, true), 333);
  assert.equal(searchOpenWidth(120, false), 120);
  assert.equal(searchOpenWidth(500, true), 333);
});

test("Urb0c: in Kalender und Chat blenden die Knöpfe links vom offenen Suchfeld aus, statt überdeckt zu werden (designer 25.12.2026)", () => {
  const quelle = datei => readFileSync(fileURLToPath(new URL(`../../${datei}`, import.meta.url)), "utf8");
  const spaces = quelle("chrome/spaces.css");
  assert.match(spaces, /:root\[mc-search-wide\]\[mc-tab="calendar"\] #viewToggle/);
  assert.match(spaces, /:root\[mc-search-wide\]\[mc-tab="chat"\] #chat-view-toolbox/);
  const impl = quelle("extension/api/implementation.js");
  assert.match(impl, /toggleAttribute\("mc-search-wide", searchWide\)/);
  // Kalender und Chat öffnen das Feld nicht mehr nur als Lupe weichender Pillen
  assert.doesNotMatch(impl, /hasAttribute\("mc-search-lupe"\) && searchOpens\(w\.document\)/);
  assert.doesNotMatch(impl, /hasAttribute\("mc-search-lupe"\) \|\| !searchOpens\(w\.document\)/);
});

test("Überlauf Verfassen: „Encrypt“ mit „checked“ ohne Wert zeigt im Menü » ein Häkchen, „false“ und fehlend nicht, „Aa“ nie", () => {
  const { composeEntryChecked } = lade();
  const knopf = (id, attrs) => ({ id, hasAttribute: n => n in attrs, getAttribute: n => (n in attrs ? attrs[n] : null) });
  // Thunderbird schaltet „Encrypt“ mit toggleAttribute: Attribut ohne Wert
  assert.equal(composeEntryChecked(knopf("button-encryption", { checked: "" })), true);
  assert.equal(composeEntryChecked(knopf("button-encryption", { checked: "true" })), true);
  assert.equal(composeEntryChecked(knopf("button-encryption", { checked: "false" })), false);
  assert.equal(composeEntryChecked(knopf("button-encryption", {})), false);
  assert.equal(composeEntryChecked(knopf("mcFormatToggle", { checked: "true" })), false);
});
