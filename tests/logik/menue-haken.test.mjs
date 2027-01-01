// Menüs: Knopf ≡ unter Windows und Linux, Öffnen der Kontextmenüs (api/menues.js), Kontextmenü der Mails
// (api/oberflaeche.js hookMailContext)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const hole = (x, name) => vm.runInContext(name, x.context);

// kleines Element: Attribute, Hörer, Kinder in Reihenfolge
function el(localName, attrs = {}, kinder = []) {
  const a = new Map(Object.entries(attrs)), hoerer = [], klassen = new Set();
  const e = {
    localName, id: attrs.id || "", hidden: false, anzeige: "flex", parentNode: null, children: [], isConnected: true,
    getAttribute: k => a.get(k) ?? null, setAttribute: (k, v) => a.set(k, String(v)), hasAttribute: k => a.has(k), removeAttribute: k => a.delete(k),
    toggleAttribute: (k, an) => (an ? a.set(k, "") : a.delete(k)),
    addEventListener: (art, fn) => hoerer.push([art, fn]),
    removeEventListener: (art, fn) => { const i = hoerer.findIndex(h => h[0] == art && h[1] == fn); i >= 0 && hoerer.splice(i, 1); },
    melde(art, mehr = {}) {
      const ev = { type: art, target: e, button: 0, verhindert: false, gestoppt: false, preventDefault() { ev.verhindert = true; }, stopImmediatePropagation() { ev.gestoppt = true; }, ...mehr };
      hoerer.filter(h => h[0] == art).forEach(h => h[1](ev));
      return ev;
    },
    hoerer, dataset: {}, classList: { add: k => klassen.add(k), remove: k => klassen.delete(k), contains: k => klassen.has(k) }, ownerDocument: { defaultView: { getComputedStyle: x => ({ display: x.anzeige }) } },
    get nextSibling() { return e.parentNode?.children[e.parentNode.children.indexOf(e) + 1] || null; },
    remove() { const k = e.parentNode?.children; k?.splice(k.indexOf(e), 1); e.parentNode = null; },
    insertBefore(neu, vor) { neu.remove(); e.children.splice(vor ? e.children.indexOf(vor) : e.children.length, 0, neu); neu.parentNode = e; },
    before(n) { e.parentNode.insertBefore(n, e); },
    get previousElementSibling() { return e.parentNode?.children[e.parentNode.children.indexOf(e) - 1] || null; },
    after(...neue) { for (const n of neue.reverse()) e.parentNode.insertBefore(n, e.nextSibling); },
    querySelectorAll: s => e.children.filter(k => (s.includes("mc-ctx-sep") ? k.classList.contains("mc-ctx-sep") : k.hasAttribute("mc-tidy-hidden"))),
  };
  kinder.forEach(k => e.insertBefore(k, null));
  return e;
}

// ---- Knopf ≡ ----
function fenster({ os = "Linux", zu = true, thunderbird = true } = {}) {
  const x = lade({ os });
  const gemerkt = [];
  x.context.Services.xulStore.persist = (e, attr) => gemerkt.push([e.id, attr, e.hasAttribute(attr)]);
  const knopf = el("toolbarbutton", { id: "button-appmenu", tooltiptext: "Menu" }), nachbar = el("x");
  const zeile = el("toolbar", {}, [knopf, nachbar]);
  const bereiche = el("div", { id: "spacesToolbar" }), leiste = el("toolbar", { id: "toolbar-menubar", ...(zu ? { autohide: "" } : {}) });
  const rand = el("body", {}, [bereiche, leiste]);
  const alle = [knopf, bereiche, leiste];
  let angepasst = 0;
  const win = { document: { getElementById: id => alle.find(e => e.id == id) || null } };
  if (thunderbird) {
    win.AutoHideMenubar = { _updateState: () => angepasst++ };
  }
  const zurueck = [];
  const haken = () => hole(x, "hookMenuToggle")(win, zurueck);
  haken();
  return { win, knopf, zeile, rand, leiste, zurueck, gemerkt, haken, angepasst: () => angepasst };
}

test("Knopf ≡: steht hinter der Bereiche-Leiste, ein Druck blendet die Menüleiste ein, der nächste aus; beides gemerkt", () => {
  const f = fenster();
  assert.deepEqual(f.rand.children.map(e => e.id), ["spacesToolbar", "button-appmenu", "toolbar-menubar"]);
  assert.deepEqual([f.knopf.getAttribute("aria-pressed"), f.knopf.getAttribute("tooltiptext")], ["false", "Show Menu Bar"]);
  const ev = f.knopf.melde("mousedown");
  assert.deepEqual([ev.verhindert, ev.gestoppt], [true, true]); // Thunderbirds App-Menü geht nicht auf
  assert.equal(f.leiste.hasAttribute("autohide"), false);
  assert.deepEqual([f.knopf.getAttribute("aria-pressed"), f.knopf.getAttribute("tooltiptext")], ["true", "Hide Menu Bar"]);
  assert.equal(f.knopf.melde("click").gestoppt, true); // gehört zum selben Druck, schaltet nicht zurück
  assert.equal(f.leiste.hasAttribute("autohide"), false);
  f.knopf.melde("mousedown");
  assert.equal(f.leiste.hasAttribute("autohide"), true);
  assert.deepEqual(f.gemerkt, [["toolbar-menubar", "autohide", false], ["toolbar-menubar", "autohide", true]]);
  assert.equal(f.angepasst(), 2);
});

test("Knopf ≡: Leertaste und Eingabe schalten, andere Tasten und Maustasten bleiben bei Thunderbird", () => {
  const f = fenster();
  for (const [art, mehr] of [["keypress", { key: "Tab" }], ["keypress", { key: "a" }], ["mousedown", { button: 2 }]]) {
    assert.equal(f.knopf.melde(art, mehr).gestoppt, false);
  }
  assert.equal(f.gemerkt.length, 0);
  f.knopf.melde("keypress", { key: " " });
  assert.equal(f.leiste.hasAttribute("autohide"), false);
  f.knopf.melde("keypress", { key: "Enter" });
  assert.equal(f.leiste.hasAttribute("autohide"), true);
});

test("Knopf ≡: mit einer Meldung am Knopf (Update) öffnet sich Thunderbirds Menü", () => {
  const f = fenster();
  f.knopf.setAttribute("badge-status", "update-restart");
  for (const art of ["mousedown", "click"]) {
    const ev = f.knopf.melde(art);
    assert.deepEqual([ev.gestoppt, ev.verhindert], [false, false]);
  }
  assert.equal(f.leiste.hasAttribute("autohide"), true);
});

test("Knopf ≡: ohne Thunderbirds Handler folgt „inactive“ direkt", () => {
  const f = fenster({ thunderbird: false, zu: false });
  f.knopf.melde("mousedown");
  assert.equal(f.leiste.getAttribute("inactive"), "true");
  f.knopf.melde("mousedown");
  assert.equal(f.leiste.hasAttribute("inactive"), false);
});

test("Knopf ≡: nur einmal eingehängt, am Mac gar nicht; Abschalten stellt Platz, Text und Hörer her", () => {
  const f = fenster();
  f.haken();
  assert.deepEqual([f.zurueck.length, f.knopf.hoerer.length], [1, 3]);
  f.zurueck[0]();
  assert.deepEqual(f.zeile.children.map(e => e.localName), ["toolbarbutton", "x"]);
  assert.deepEqual([f.knopf.getAttribute("tooltiptext"), f.knopf.getAttribute("aria-pressed"), f.knopf.hoerer.length], ["Menu", null, 0]);
  assert.equal("__mcMenuToggle" in f.win, false);
  const mac = fenster({ os: "Darwin" });
  assert.deepEqual([mac.zurueck.length, mac.zeile.children.length], [0, 2]);
});

// ---- Trennlinien ---- „a“ sichtbarer Punkt, „-“ Linie, „h“ hidden, „c“ per CSS weg, „_“ von Thunderbird ausgeblendete Linie
function menue(muster) {
  return el("menupopup", { id: "mailContext" }, [...muster].map(z => {
    const e = el("-_".includes(z) ? "menuseparator" : "menuitem");
    e.hidden = z == "h" || z == "_";
    e.anzeige = z == "c" ? "none" : "flex";
    e.zeichen = z;
    return e;
  }));
}
const sichtbar = popup => popup.children.filter(e => "a-".includes(e.zeichen) && !e.hasAttribute("mc-tidy-hidden")).map(e => e.zeichen).join("");
const { tidyMenuSeparators, hookNewTabMenus } = (x => ({ tidyMenuSeparators: hole(x, "tidyMenuSeparators"), hookNewTabMenus: hole(x, "hookNewTabMenus") }))(lade());

// tidyMenuSeparators zählt auch eine schon ausgeblendete Linie als letzte; das Gegenstück der Menüleiste (tidy in
// hookMenubar) übergeht sie. Tritt auf, wenn hinter einer von Thunderbird am Ende ausgeblendeten Linie noch eine
// Linie mit Punkten folgt
bekannterFehler("Kontextmenü: eine von Thunderbird ausgeblendete Trennlinie nimmt der nächsten sichtbaren nicht den Platz", () => {
  const popup = menue("a_h-a");
  tidyMenuSeparators(popup);
  assert.equal(sichtbar(popup), "a-a");
});

test("Kontextmenü: ohne sichtbaren Punkt öffnet es nicht, Untermenüs bleiben unberührt, nach dem Öffnen nochmals aufgeräumt", () => {
  const popup = menue("c-c"), zurueck = [];
  const doc = { getElementById: id => (id == popup.id ? popup : null) };
  hookNewTabMenus(doc, zurueck);
  hookNewTabMenus(doc, zurueck);
  assert.deepEqual([zurueck.length, popup.hoerer.length], [1, 2]);
  assert.equal(popup.melde("popupshowing").verhindert, true);
  assert.equal(popup.melde("popupshowing", { target: {} }).verhindert, false);
  for (const i of [0, 2]) {
    Object.assign(popup.children[i], { anzeige: "flex", zeichen: "a" });
  }
  assert.equal(popup.melde("popupshowing").verhindert, false);
  assert.equal(sichtbar(popup), "a-a");
  Object.assign(popup.children[2], { hidden: true, zeichen: "h" });
  popup.melde("popupshown");
  assert.equal(sichtbar(popup), "a");
  zurueck[0]();
  assert.deepEqual([popup.hoerer.length, popup.querySelectorAll("[mc-tidy-hidden]").length, "__mcTidy" in popup], [0, 0, false]);
});

// ---- Kontextmenü der Mails ----
const WARTEND = 0x800;
// Thunderbirds Menü: Einträge liegen teils in Untermenüs; befehle = erlaubte Befehle, mails = Auswahl
function mailmenue({ befehle = [], mails = [], zeilen = 1, karte = null } = {}) {
  const x = lade();
  x.context.Ci.nsMsgFolderFlags = { Queue: WARTEND };
  x.context.Ci.nsIJunkMailPlugin = { IS_SPAM_SCORE: "100" };
  x.TagMenus.attached = () => true;
  const p = (id, attrs) => el("menuitem", { id, label: id, ...attrs });
  const untermenue = el("menupopup", { id: "unter" }, [
    "mailContext-replySender", "mailContext-replyAll", "mailContext-forward", "mailContext-forwardAsAttachment", "mailContext-markRead",
    "mailContext-markUnread", "mailContext-markAsJunk", "mailContext-markAsNotJunk", "mailContext-ignoreSubthread", "mailContext-archive",
  ].map(id => p(id)));
  untermenue.insertBefore(p("mailContext-markFlagged", { type: "checkbox", label: "Starred" }), null);
  const popup = el("menupopup", { id: "mailContext" }, [p("mailContext-open"), p("mailContext-editAsNew"), p("mailContext-moveMenu"), p("navContext-delete"), p("mailContext-print")]);
  const vorher = () => [popup, untermenue].map(m => m.children.map(k => k.id));
  const anfang = vorher();
  const ausgefuehrt = [], hoerer = [], zurueck = [];
  const win = {
    commandController: { isCommandEnabled: c => befehle.includes(c), doCommand: c => ausgefuehrt.push(c) },
    gDBView: { getSelectedMsgHdrs: () => mails, selection: { count: zeilen } },
    browsingContext: { topChromeWindow: { SendUnsentMessages: () => ausgefuehrt.push("senden") } },
  };
  const doc = {
    defaultView: win, createXULElement: n => el(n),
    getElementById: id => (id == popup.id ? popup : [...popup.children, ...untermenue.children].find(k => k.id == id) || null),
    addEventListener: (art, fn) => hoerer.push(fn), removeEventListener: (art, fn) => hoerer.splice(hoerer.indexOf(fn), 1),
  };
  if (karte) {
    popup.__mcCardHdr = () => karte;
  }
  const ich = Object.assign(Object.create(x.CardEnhancer.prototype), { addWinRestorer: (w, fn) => zurueck.push(fn) });
  ich.hookMailContext(doc);
  const zeigt = () => popup.children.filter(k => !k.hidden && k.localName == "menuitem" && !k.hasAttribute("mc-ctx-off")).map(k => k.id);
  return { ich, doc, popup, hoerer, zurueck, ausgefuehrt, anfang, vorher, zeigt, $: doc.getElementById, oeffne: () => { hoerer.forEach(fn => fn({ target: popup })); return zeigt(); } };
}
const mail = ({ gelesen = true, stern = false, spam = false, flags = 0, faden = 1, kind = false } = {}) => ({
  isRead: gelesen, isFlagged: stern, messageKey: 1, getStringProperty: () => (spam ? "100" : ""),
  folder: { getFlag: f => !!(flags & f), msgDatabase: { getThreadContainingMsgHdr: () => ({ numChildren: faden, getRootHdr: () => ({ messageKey: kind ? 0 : 1 }) }) } },
});

test("Mailmenü: von Gelesen/Ungelesen und Spam/kein Spam steht nur der passende Eintrag da, der Stern nennt seine Wirkung", () => {
  const paar = m => {
    const a = mailmenue({ mails: m });
    const offen = a.oeffne().filter(id => /mark(Read|Unread|As)/.test(id)).map(id => id.slice(12));
    return [...offen, a.$("mailContext-markFlagged").getAttribute("label")];
  };
  assert.deepEqual(paar([mail()]), ["markUnread", "markAsJunk", "Star"]);
  assert.deepEqual(paar([mail({ gelesen: false, spam: true, stern: true })]), ["markRead", "markAsNotJunk", "Remove Star"]);
  // mehrere: eine ungelesene genügt für „Gelesen“; „kein Spam“ nur bei einer einzelnen
  assert.deepEqual(paar([mail({ spam: true }), mail({ gelesen: false })]), ["markRead", "markAsJunk", "Star"]);
});

test("Mailmenü: gilt das Menü einer Karte der Konversation, zählt deren Mail statt der gewählten", () => {
  const a = mailmenue({ mails: [mail()], karte: mail({ gelesen: false, stern: true }) });
  assert.ok(a.oeffne().includes("mailContext-markRead"));
  assert.equal(a.$("mailContext-markFlagged").getAttribute("label"), "Remove Star");
});

test("Mailmenü: eigene Punkte nur mit erlaubtem Befehl, „Send“ nur wenn alle Mails im Postausgang warten", () => {
  const eigene = opts => mailmenue(opts).oeffne().filter(id => id.startsWith("mcContext")).map(id => id.slice(9));
  assert.deepEqual(eigene({ mails: [mail()] }), []);
  assert.deepEqual(eigene({ mails: [mail()], befehle: ["cmd_openMessage", "cmd_applyFiltersToSelection", "cmd_createFilterFromMenu"] }), ["Open", "RunFilters", "CreateFilter"]);
  assert.deepEqual(eigene({ mails: [mail({ flags: WARTEND })] }), ["SendOutbox"]);
  assert.deepEqual(eigene({ mails: [mail({ flags: WARTEND }), mail()] }), []);
  const a = mailmenue({ mails: [mail({ flags: WARTEND })], befehle: ["cmd_openMessage"] });
  a.$("mcContextSendOutbox").melde("command", { stopPropagation() {} });
  a.$("mcContextOpen").melde("command", { stopPropagation() {} });
  assert.deepEqual(a.ausgefuehrt, ["senden", "cmd_openMessage"]);
});

test("Mailmenü: „Teilfaden ignorieren“ nur bei einer Antwort; „Forward“ kommt bei zugeklappter Konversation zurück", () => {
  const hat = (opts, id) => {
    const a = mailmenue(opts);
    a.$("mailContext-forward").hidden = true; // Thunderbird: mehr als eine Mail
    return a.oeffne().includes(id);
  };
  assert.equal(hat({ mails: [mail({ faden: 3, kind: true })] }, "mailContext-ignoreSubthread"), true);
  assert.equal(hat({ mails: [mail({ faden: 3 })] }, "mailContext-ignoreSubthread"), false);
  assert.equal(hat({ mails: [mail()] }, "mailContext-ignoreSubthread"), false);
  const zwei = [mail(), mail()];
  assert.equal(hat({ mails: zwei, befehle: ["cmd_forward"] }, "mailContext-forward"), true);
  assert.equal(hat({ mails: zwei, zeilen: 2, befehle: ["cmd_forward"] }, "mailContext-forward"), false);
  assert.equal(hat({ mails: zwei }, "mailContext-forward"), false);
});

test("Mailmenü: ohne Mail (Menü über Text oder Link) bleiben alle Mail-Punkte weg, zwei Einbauten gibt es nicht", () => {
  const a = mailmenue({ befehle: ["cmd_openMessage", "cmd_applyFiltersToSelection", "cmd_createFilterFromMenu"] });
  a.ich.hookMailContext(a.doc);
  assert.equal(a.hoerer.length, 1);
  a.$("navContext-delete").hidden = a.$("mailContext-moveMenu").hidden = true;
  assert.deepEqual(a.oeffne().filter(id => /^mcContext|mark(Read|Unread|As)/.test(id)), []);
});

test("Mailmenü: Abschalten bringt jeden Eintrag an seinen Platz zurück und nimmt die eigenen weg", () => {
  const a = mailmenue({ mails: [mail({ stern: true })] });
  assert.notDeepEqual(a.vorher(), a.anfang);
  a.oeffne();
  a.zurueck.reverse().forEach(fn => fn());
  assert.deepEqual(a.vorher(), a.anfang);
  const stern = a.$("mailContext-markFlagged");
  assert.deepEqual([stern.getAttribute("type"), stern.getAttribute("label")], ["checkbox", "Starred"]);
  assert.deepEqual([a.hoerer.length, a.$("mailContext-open").hasAttribute("mc-ctx-off"), "__mcList" in a.popup], [0, false, false]);
});
