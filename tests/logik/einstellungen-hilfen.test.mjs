// Einstellungen: Konten per Ziehen, Beschriftungen ohne Doppelpunkt, Menü der Add-on-Karten, Regeln, Kürzel-Link,
// markierte Mails laden (Attrappen statt Fenster)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const eq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

test("Einstellungen: Link zu den Kürzeln in der Sprache von Thunderbird, jedes Englisch auf en-US", () => {
  for (const [locale, sprache] of [["en-GB", "en-US"], ["en", "en-US"], ["en-US", "en-US"], ["de", "de"], ["pt-BR", "pt-BR"]]) {
    assert.equal(lade({ locale }).shortcutsURL(), `https://support.mozilla.org/${sprache}/kb/keyboard-shortcuts-thunderbird`);
  }
});

// Konten a, b, c und „Lokale Ordner“ (l) ziehen; oben = obere Hälfte der Zielzeile
function ziehen({ prefs = {}, konten = ["a", "b", "l", "c"] } = {}) {
  const { accountReorder, context, prefs: store } = lade({ prefs });
  let folge = null;
  context.MailServices = { accounts: { accounts: konten.map(key => ({ key })), localFoldersServer: {}, findAccountForServer: () => ({ key: "l" }),
    reorderAccounts: k => (folge = [...k]) } };
  const h = {};
  const behaelter = { addEventListener: (t, f) => (h[t] = f), removeEventListener: t => delete h[t], contains: () => false };
  const zeile = key => ({ key, marke: null, getBoundingClientRect: () => ({ top: 100, height: 20 }),
    setAttribute(_, v) { this.marke = v; }, removeAttribute() { this.marke = null; } });
  const weg = accountReorder(behaelter, t => t, z => (z.key == "l" ? null : z.key), z => z.key);
  const ereignis = (target, oben) => ({ target, clientY: oben ? 105 : 115, stopPropagation() {}, preventDefault() { this.verhindert = true; } });
  return { h, weg, zeile, ereignis, store, folge: () => folge, zug(von, nach, oben) {
    h.dragstart(ereignis(zeile(von)));
    h.drop(ereignis(zeile(nach), oben));
    return folge;
  } };
}
const GEORDNET = "extensions.mailcards.accountsOrdered";

test("Konten ziehen: beim ersten Mal stehen „Lokale Ordner“ vorn wie angezeigt, danach gilt die eigene Reihenfolge", () => {
  const erst = ziehen();
  assert.deepEqual(erst.zug("c", "a", true), ["l", "c", "a", "b"]);
  assert.equal(erst.store.get(GEORDNET), true);
  assert.deepEqual(ziehen({ prefs: { [GEORDNET]: true } }).zug("c", "a", false), ["a", "c", "b", "l"]);
  assert.deepEqual(ziehen({ prefs: { [GEORDNET]: true } }).zug("a", "l", false), ["b", "l", "a", "c"]);
});

test("Konten ziehen: auf sich selbst, ins Leere oder „Lokale Ordner“ selbst ziehen ändert nichts", () => {
  assert.equal(ziehen().zug("a", "a", true), null);
  assert.equal(ziehen().zug("a", "", true), null);
  assert.equal(ziehen().zug("l", "a", true), null);
  assert.equal(ziehen().zug("a", "unbekannt", true), null);
});

test("Konten ziehen: Einfügemarke ober- oder unterhalb nur an der aktuellen Zielzeile, am Ende weg", () => {
  const z = ziehen();
  const a = z.zeile("a"), b = z.zeile("b");
  // ohne begonnenen Zug bleibt Thunderbirds eigenes Ziehen unberührt
  const fremd = z.ereignis(b, true);
  z.h.dragover(fremd);
  assert.equal(fremd.verhindert, undefined);
  z.h.dragstart(z.ereignis(z.zeile("c")));
  z.h.dragover(z.ereignis(a, true));
  assert.equal(a.marke, "before");
  z.h.dragover(z.ereignis(b, false));
  assert.deepEqual([a.marke, b.marke], [null, "after"]);
  z.h.dragend(z.ereignis(b));
  assert.equal(b.marke, null);
  z.weg();
  assert.deepEqual(Object.keys(z.h), []);
});

// Element-Attrappe; feld: passt auf die Auswahl der Eingabefelder
function el(localName, attrs = {}, mehr = {}) {
  const e = { localName, childElementCount: 0, textContent: "", hidden: false, id: attrs.id || "", nextElementSibling: null, firstElementChild: null,
    parentElement: null, getAttribute: n => attrs[n] ?? null, hasAttribute: n => n in attrs, setAttribute: (n, v) => (attrs[n] = v),
    matches: () => !!mehr.feld, ...mehr };
  e.ownerDocument ??= { defaultView: { getComputedStyle: () => ({ display: "block" }), CSS: { escape: x => x } }, getElementById: () => null, querySelector: () => null };
  return e;
}

test("Beschriftung ohne Doppelpunkt: Text aus label, value oder Inhalt, gemischter Inhalt zählt nicht", () => {
  const { colonLabelText: t } = lade();
  eq(t(el("checkbox", { label: "Use:" }, { textContent: "anders" })), ["label", "Use:"]);
  eq(t(el("moz-input-text", { label: "Name:" }, { textContent: "anders" })), ["label", "Name:"]);
  eq(t(el("label", { value: "Width:" }, { textContent: "anders" })), ["value", "Width:"]);
  eq(t(el("label", {}, { textContent: "Location:" })), ["text", "Location:"]);
  eq(t(el("label", {}, { childElementCount: 1, textContent: "x:" })), [null, null]);
});

test("Beschriftung ohne Doppelpunkt: nur kurze Texte ohne Komma, höchstens acht Wörter", () => {
  const { isShortLabel } = lade();
  assert.equal(isShortLabel("eins zwei drei vier fünf sechs sieben acht"), true);
  assert.equal(isShortLabel("Filter name"), true);
  assert.equal(isShortLabel("eins zwei drei vier fünf sechs sieben acht neun"), false);
  assert.equal(isShortLabel("When sending, use"), false);
  assert.equal(isShortLabel(""), false);
});

test("Beschriftung ohne Doppelpunkt: gehört zu einem Feld (Verweis, nächstes sichtbares Geschwister, Tabelle), sonst nicht", () => {
  const { isFieldLabel: ja } = lade();
  const feld = () => el("input", {}, { feld: true });
  assert.equal(ja(el("label", {}, { nextElementSibling: feld() })), true);
  assert.equal(ja(el("label", {}, { nextElementSibling: el("hbox", {}, { firstElementChild: feld() }) })), true);
  // ausgeblendetes Element dazwischen wird übergangen
  assert.equal(ja(el("label", {}, { nextElementSibling: el("image", {}, { hidden: true, nextElementSibling: feld() }) })), true);
  // Satz vor einer Liste oder Option bleibt
  assert.equal(ja(el("label", {}, { nextElementSibling: el("radio") })), false);
  assert.equal(ja(el("label")), false);
  assert.equal(ja(el("th", {}, { nextElementSibling: el("td") })), true);
  assert.equal(ja(el("th", {}, { nextElementSibling: el("th") })), false);
  // Beschriftung allein in ihrer hbox, das Feld steht daneben
  const box = el("hbox", {}, { childElementCount: 1, nextElementSibling: feld() });
  assert.equal(ja(el("label", {}, { parentElement: box })), true);
  // Verweis über control/for
  const verweis = el("label", { for: "f" });
  verweis.ownerDocument.getElementById = id => (id == "f" ? feld() : null);
  assert.equal(ja(verweis), true);
});

test("Eingabe-Rückfrage: kurzer Text verliert den Doppelpunkt und wird Beschriftung, Fragen und lange Sätze bleiben", () => {
  const { fixPromptColon } = lade();
  const rueckfrage = (text, { versteckt = false, login = "" } = {}) => {
    const teile = { infoBody: el("div", {}, { textContent: text }), loginContainer: { hidden: versteckt }, loginLabel: el("label", { value: login }) };
    const geaendert = new Map();
    fixPromptColon({ getElementById: id => teile[id] }, geaendert);
    return [teile.infoBody.textContent, teile.infoBody.hasAttribute("mc-field-label"), geaendert.size];
  };
  assert.deepEqual(rueckfrage("Enter the folder name:"), ["Enter the folder name", true, 1]);
  assert.deepEqual(rueckfrage("Nom du dossier\u00a0:"), ["Nom du dossier", true, 1]);
  for (const [text, lage] of [["Delete folder?"], ["To continue, enter your password:"], ["Name:", { versteckt: true }], ["Name:", { login: "User" }]]) {
    assert.deepEqual(rueckfrage(text, lage), [text, false, 0], text);
  }
});

// Menü einer Add-on-Karte; „-“ ist eine Trennlinie
function addonMenue(namen) {
  const children = namen.map(n => (n == "-" ? { localName: "hr", n } : { localName: "panel-item", n, getAttribute: () => n }));
  return { children, append(...e) { this.children = [...this.children.filter(c => !e.includes(c)), ...e]; }, folge() { return this.children.map(c => c.n); } };
}

test("Add-on-Menü: „Remove“ zuletzt in eigener Gruppe, unbekannte Einträge bleiben davor, nichts geht verloren", () => {
  const { orderAddonMenu } = lade();
  const menue = addonMenue(["remove", "install-update", "preferences", "-", "report", "-", "expand"]);
  assert.equal(orderAddonMenu(menue), true);
  assert.deepEqual(menue.folge(), ["install-update", "preferences", "expand", "-", "report", "-", "remove"]);
  // zweites Mal: unverändert
  orderAddonMenu(menue);
  assert.deepEqual(menue.folge(), ["install-update", "preferences", "expand", "-", "report", "-", "remove"]);
  const neu = addonMenue(["remove", "preferences", "-", "report", "neu", "-", "expand"]);
  orderAddonMenu(neu);
  assert.deepEqual(neu.folge(), ["preferences", "expand", "-", "report", "neu", "-", "remove"]);
});

test("Add-on-Menü: ohne „Remove“ oder mit zu wenigen Trennlinien bleibt es, wie Thunderbird es baut", () => {
  const { orderAddonMenu } = lade();
  for (const namen of [["preferences", "-", "report", "-", "expand"], ["remove", "-", "expand"]]) {
    const menue = addonMenue(namen);
    assert.equal(orderAddonMenu(menue), false);
    assert.deepEqual(menue.folge(), namen);
  }
});

test("Regeln: alle Konten mit Filtern in Thunderbirds Reihenfolge, ein nicht lesbares hält die übrigen nicht auf", () => {
  const { ruleLists, context } = lade();
  const server = (prettyName, canHaveFilters, liste) => ({ incomingServer: { prettyName, canHaveFilters, rootFolder: { getEditableFilterList: liste } } });
  context.MailServices = { accounts: { accounts: [server("A", true, () => "LA"), server("Chat", false, () => "x"), { incomingServer: null },
    server("Kaputt", true, () => { throw new Error("nicht lesbar"); }), server("B", true, () => "LB")] } };
  eq(ruleLists().map(r => [r.server.prettyName, r.list]), [["A", "LA"], ["B", "LB"]]);
});

test("Einfügungen einer älteren Fassung werden entfernt, die eigenen übernommen", () => {
  const { ownedElement, context } = lade();
  let weg = 0;
  const alt = { __mcOwner: {}, remove: () => weg++ };
  assert.equal(ownedElement({ getElementById: () => alt }, "x"), null);
  assert.equal(weg, 1);
  // ganz ohne Kennung gilt auch als fremd
  assert.equal(ownedElement({ getElementById: () => ({ remove: () => weg++ }) }, "x"), null);
  assert.equal(weg, 2);
  const eigen = { __mcOwner: vm.runInContext("HOOK_OWNER", context), remove: () => assert.fail("eigenes Element entfernt") };
  assert.equal(ownedElement({ getElementById: id => (id == "x" ? eigen : null) }, "x"), eigen);
  assert.equal(ownedElement({ getElementById: () => null }, "x"), null);
});

// Ordner mit Mails [markiert, schon offline]
function laden(mails, mehr = {}) {
  const { downloadStarredForOffline, context } = lade();
  context.Ci.nsMsgMessageFlags.Offline = 128;
  context.Ci.nsMsgFolderFlags.Virtual = 32;
  const geladen = [];
  const ordner = { name: "Inbox", prettyName: "Posteingang", flags: 0, messages: mails.map(([isFlagged, offline]) => ({ isFlagged, flags: offline ? 128 : 0 })),
    downloadMessagesForOffline: h => geladen.push(h.length), ...mehr };
  return { ordner, geladen, context, lauf: (gFolder = ordner) => downloadStarredForOffline({ gFolder }) };
}

test("Markierte Mails laden: nur markierte, die noch nicht offline liegen; die Rückmeldung nennt beide Zahlen", () => {
  const { lauf, geladen } = laden([[true, false], [true, true], [false, false], [true, false]]);
  eq(lauf(), { queued: 2, already: 1, folder: "Posteingang" });
  assert.deepEqual(geladen, [2]);
  const fertig = laden([[true, true]]);
  eq(fertig.lauf(), { queued: 0, already: 1, folder: "Posteingang" });
  assert.deepEqual(fertig.geladen, []);
  // kein Ordner oder ein Konto gewählt
  eq(fertig.lauf(null), { queued: 0, already: 0, folder: "" });
  eq(fertig.lauf({ isServer: true, name: "Konto" }), { queued: 0, already: 0, folder: "" });
});

test("Markierte Mails laden: ein Suchordner lädt aus den Ordnern dahinter, ein nicht lesbarer hält die übrigen nicht auf", () => {
  const { lauf, ordner, geladen, context } = laden([[true, false]]);
  const kaputt = { get messages() { throw new Error("nicht lesbar"); } };
  context.ChromeUtils.importESModule = () => ({ VirtualFolderHelper: { wrapVirtualFolder: () => ({ searchFolders: [kaputt, ordner] }) } });
  eq(lauf({ name: "Alle", flags: 32, messages: [] }), { queued: 1, already: 0, folder: "Alle" });
  assert.deepEqual(geladen, [1]);
});

bekannterFehler("Markierte Mails laden: Rückmeldung nennt Ordner ohne prettyName (Thunderbird 162) mit dem übersetzten Namen", () => {
  assert.equal(laden([], { prettyName: undefined, localizedName: "Posteingang" }).lauf().folder, "Posteingang");
});
