// Grenzfälle der Sammel-Änderungen, die bei verfälschtem Code bisher grün blieben (Statusbaustein, Kontostatus,
// Breitenmessung der Mail, Voller Tag, Tastenwahl der Konversationskarten)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const hole = (...namen) => {
  const g = lade();
  return [g, ...namen.map(n => vm.runInContext(n, g.context))];
};
const j = x => JSON.parse(JSON.stringify(x));

test("Statusbaustein: ein zweiter Start desselben Vorgangs zählt nicht neu; Stopp genau nach der Wartezeit zeigt das Ende", () => {
  const [, neu, melden, anzeige] = hole("statusNeu", "statusMelden", "statusAnzeige");
  const z = neu();
  assert.equal(melden(z, "import", { start: true }, 0), z);
  melden(z, "import", { start: true }, 400);
  assert.equal(z.quellen.get("import").seit, 0);
  assert.equal(anzeige(z, 100).fehler, false);
  melden(z, "import", { stopp: true }, 500);
  assert.equal(anzeige(z, 500).phase, "fertig");
  assert.equal(anzeige(z, 10000).fehler, false);
});

test("Statusbaustein: Neues während des Endes gilt sofort als lange genug unterwegs", () => {
  const [, neu, melden] = hole("statusNeu", "statusMelden");
  const z = neu();
  melden(z, "a", { start: true }, 0);
  melden(z, "a", { stopp: true }, 1000);
  melden(z, "b", { start: true }, 2000);
  assert.equal(z.quellen.get("b").seit, 1500);
});

test("Statusbaustein: ohne Angabe zählt der Zustand 1 als laufend", () => {
  const [, prozent] = hole("statusMailProzent");
  assert.equal(prozent([{ state: 1, percentComplete: 40 }, { state: 3, percentComplete: 90 }]), 40);
});

test("Baustein in der Seitenleiste: Balken, Text, eine Ansage je Ende, beim Ausblenden bleibt der Text", () => {
  const [, stueck] = hole("statusStueck");
  const element = () => {
    const e = { dataset: {}, attr: {}, kinder: [], style: {}, textContent: "",
      setAttribute: (n, v) => (e.attr[n] = v), toggleAttribute: (n, an) => (e.attr[n] = an), append: (...k) => e.kinder.push(...k), remove() {} };
    return e;
  };
  const klassen = new Set(), hoerer = {};
  const pane = { ...element(), querySelector: () => null, classList: { contains: k => klassen.has(k) } };
  let beobachtet, mutation;
  const win = {
    document: { getElementById: () => pane, createElement: element },
    addEventListener: (t, fn, o) => (hoerer[t] = { fn, o }), removeEventListener() {},
    MutationObserver: class { constructor(fn) { mutation = fn; } observe(_, o) { beobachtet = o; } disconnect() {} },
  };
  let zeichnen, neuGezeichnet = 0;
  const s = { beobachten: fn => { zeichnen = fn; return () => {}; }, anzeige: () => ({ phase: "weg" }), anzeigen: () => neuGezeichnet++ };
  stueck(win, s);
  const el = pane.kinder[0];
  const [spur, text, ansage] = el.kinder;
  const fuellung = spur.kinder[0];
  assert.equal(text.attr["aria-hidden"], "true");
  assert.equal(hoerer.unload.o.once, true);
  assert.equal(beobachtet.attributes, true);
  zeichnen({ phase: "laeuft", prozent: 33.34, text: "Lädt", fehler: false });
  assert.deepEqual([el.dataset.phase, text.textContent, text.title, fuellung.style.width, el.attr["mc-unbestimmt"], ansage.textContent],
    ["laeuft", "Lädt", "Lädt", "33.3%", false, ""]);
  zeichnen({ phase: "laeuft", prozent: null, text: "Lädt", fehler: false });
  assert.deepEqual([fuellung.style.width, el.attr["mc-unbestimmt"]], ["", true]);
  zeichnen({ phase: "fertig", prozent: 100, text: "Fertig", fehler: false });
  assert.equal(ansage.textContent, "Fertig");
  zeichnen({ phase: "fertig", prozent: 100, text: "Später", fehler: false });
  assert.equal(ansage.textContent, "Fertig");
  zeichnen({ phase: "weg" });
  assert.equal(text.textContent, "Später");
  hoerer.folderURIChanged.fn();
  mutation();
  assert.equal(neuGezeichnet, 0);
  klassen.add("collapsed-by-splitter");
  mutation();
  hoerer.folderURIChanged.fn();
  assert.equal(neuGezeichnet, 2);
});

test("Kontostatus: Zertifikatstext bleibt, Meldung nur bei geändertem Kontingent, ab 1024² KB in GB", () => {
  const [, inhalt, groesse, KontoStatus] = hole("kontoWarnInhalt", "kontoGroesse", "KontoStatus");
  assert.equal(inhalt({ art: "zertifikat", dreieck: true, text: "Grund" }, "a").text, "Grund");
  assert.match(groesse(1024 ** 2, "en-US"), /GB/);
  let n = 0;
  KontoStatus.beobachten(() => n++);
  const quota = usage => [{ name: "STORAGE", usage, limit: 100 }];
  KontoStatus.kontingentMerken("s", quota(80));
  KontoStatus.kontingentMerken("s", quota(80));
  assert.equal(n, 1);
  KontoStatus.kontingentMerken("s", quota(96));
  assert.equal(n, 2);
  KontoStatus.entfernt("s");
  assert.equal(n, 3);
});

test("Kontostatus: ohne Einstellung gilt die Erkennung des Netzes", () => {
  const [g, KontoStatus] = hole("KontoStatus");
  g.context.Services.io.offline = true;
  g.context.Services.io.manageOfflineStatus = true;
  KontoStatus.offlineLesen();
  assert.equal(KontoStatus.offline, "netz");
});

test("Breite der Mail: ohne Zoom-Angabe gilt 100 %, ein halber Pixel ist kein Überstand", () => {
  const [, breiten, marke] = hole("mailFitWidths", "mailStripReach");
  const lage = { clientWidth: 500, base: 600, strip: 30, bodyScrollWidth: 0 };
  assert.equal(breiten({ ...lage, rootScrollWidth: 620 }).need, 0);
  assert.equal(breiten({ ...lage, rootScrollWidth: 630.5 }).need, 0);
  assert.equal(breiten({ ...lage, rootScrollWidth: 631 }).need, 631);
  assert.equal(marke({ right: 90.5, boxRight: 100, pad: 10 }), null);
  assert.equal(marke({ right: 91, boxRight: 100, pad: 10 }), 91);
  assert.equal(marke({ right: 50, rootScrollWidth: 100.5, boxRight: 100, pad: 10 }), null);
});

test("Überstand neben dem Streifen: gemessen samt Scrollstand, nur mit Merkmal data-mc-strip", () => {
  const [, reach] = hole("stripReach");
  let gesetzt = null, merkmal = false;
  const mdoc = {
    documentElement: { hasAttribute: () => merkmal, getBoundingClientRect: () => ({ right: 80 }), scrollWidth: 0, clientWidth: 100,
      style: { setProperty: (_, v) => (gesetzt = v) } },
    body: { getBoundingClientRect: () => ({ left: 5 }), scrollWidth: 100 },
    defaultView: { scrollX: 20, getComputedStyle: () => ({ paddingRight: "10px" }) },
  };
  reach(mdoc);
  assert.equal(gesetzt, null);
  merkmal = true;
  reach(mdoc);
  assert.equal(gesetzt, "125px");
  assert.equal(mdoc.__mcStripMin, true);
});

test("Voller Tag: bis zu einem halben Pixel wird nicht gerollt", () => {
  const [, rollen] = hole("ghostScrollBy");
  const box = { top: 0, bottom: 100 };
  assert.equal(rollen({ top: 90, bottom: 100.5 }, box), 0);
  assert.equal(rollen({ top: 90, bottom: 101 }, box), 1);
});

test("Kartenwahl: eine Karte genau am oberen Rand gilt als oberste", () => {
  const [, schritt] = hole("convCardStep");
  assert.equal(schritt([{ top: -100, head: -20 }, { top: 0, head: 900 }], 1, { top: 0, bottom: 500 }), 1);
});

test("Kartenwahl per Taste: nächste Karte wählen und ansagen, rollen, Esc nimmt den Rahmen weg", () => {
  const [g, Klasse] = hole("ConversationCards");
  const c = Object.create(Klasse.prototype);
  const karte = (top, gewaehlt) => ({ top, classList: { contains: () => gewaehlt } });
  const a = karte(0, true), b = karte(900, false);
  const rollen = [], prot = [];
  c.box = { isConnected: true, scrollTop: 0, classList: { contains: () => false }, querySelectorAll: () => [a, b],
    getBoundingClientRect: () => ({ top: 0, bottom: 500 }), scrollTo: o => rollen.push(o) };
  c.win = { matchMedia: () => ({ matches: false }) };
  Object.assign(c, { keyZone: () => "conv", popupOpen: () => false, dialogOpen: () => false, searchOpen: () => false,
    cardBounds: (k, gewaehlt) => ({ top: k.top, head: k.top + 80, selected: gewaehlt }),
    select: k => prot.push(["wahl", k]), announce: k => prot.push(["ansage", k]), unselect: () => prot.push(["weg"]) });
  const taste = (key, altKey) => ({ key, altKey, preventDefault() {}, stopPropagation() {} });
  c.keyHandler()(taste("ArrowDown", true));
  assert.deepEqual(prot.map(p => p[0]), ["wahl", "ansage"]);
  assert.equal(prot[0][1], b);
  assert.deepEqual(j(rollen), [{ top: 888, behavior: "smooth" }]);
  prot.length = 0;
  c.onCardKey(taste("Escape", false), false);
  assert.deepEqual(prot.map(p => p[0]), ["weg"]);
});

test("Ansage der gewählten Mail: höflich, einmal angelegt, Absender und Datum", () => {
  const [, Klasse] = hole("ConversationCards");
  const c = Object.create(Klasse.prototype);
  const angelegt = [];
  c.box = { querySelector: s => (s == ":scope > .mc-conv-say" ? angelegt[0] || null : null), append: e => angelegt.push(e) };
  c.win = { document: { createElementNS: () => ({ attr: {}, style: {}, setAttribute(n, v) { this.attr[n] = v; } }) } };
  const hdr = { date: Date.UTC(2026, 5, 15, 12) * 1000, mime2DecodedAuthor: "Anna" };
  c.announce({ __mcHdr: hdr });
  c.announce({ __mcHdr: hdr });
  assert.equal(angelegt.length, 1);
  assert.deepEqual(j(angelegt[0].attr), { role: "status", "aria-live": "polite" });
  assert.match(angelegt[0].textContent, /^Anna, .*2026/);
  c.announce({ __mcHdr: null });
});

test("Quelle Mail: ein während des Abrufs gemeldeter Kontofehler färbt das Ende, danach hört niemand mehr", () => {
  const [, steuerung, quelle, KontoStatus] = hole("statusSteuerung", "statusQuelleMail", "KontoStatus");
  const fb = { _startMeteors() { return "an"; }, _stopMeteors() {} };
  const hoerer = [];
  const w = { MsgStatusFeedback: fb, addEventListener: (t, fn, o) => hoerer.push([t, o]), removeEventListener() {} };
  let jetzt = 0;
  const s = steuerung({ jetzt: () => jetzt, spaeter: () => 1, abbrechen() {} });
  const aus = quelle(w, s, new Map());
  assert.equal(hoerer[0][0], "unload");
  assert.equal(hoerer[0][1].once, true);
  assert.equal(fb._startMeteors(), "an");
  KontoStatus.setzeFehler("server1", "anmeldung", { text: "x" });
  jetzt = 700;
  fb._stopMeteors();
  assert.equal(s.anzeige().fehler, true);
  // nach dem Abschalten zählt ein neuer Lauf nicht mehr als beobachtet
  aus();
  const s2 = steuerung({ jetzt: () => jetzt, spaeter: () => 1, abbrechen() {} });
  quelle(w, s2, new Map());
  fb._startMeteors();
  jetzt = 1400;
  fb._stopMeteors();
  KontoStatus.setzeFehler("server2", "anmeldung", { text: "y" });
  assert.equal(s2.anzeige().fehler, false);
});

test("Fokusring: auch als erster Eintrag wird die Statusleiste herausgenommen", () => {
  const [, raus] = hole("statusFokusEntfernen");
  const bereiche = [{ root: { id: "status-bar" } }, { root: { id: "x" } }];
  assert.equal(raus(bereiche).index, 0);
  assert.equal(bereiche.length, 1);
});

test("Kartenwahl: Esc bleibt beim offenen Dialog oder bei der offenen Suche; ohne Angabe liegt der Fokus außerhalb", () => {
  const [, Klasse] = hole("ConversationCards");
  for (const [dialog, suche, weg] of [[false, false, 1], [true, false, 0], [false, true, 0]]) {
    const c = Object.create(Klasse.prototype);
    let n = 0;
    const zonen = [];
    const karte = { classList: { contains: () => true } };
    c.box = { isConnected: true, classList: { contains: () => false }, querySelectorAll: () => [karte] };
    Object.assign(c, { keyZone: (_, inside) => (zonen.push(inside), "conv"), popupOpen: () => false,
      dialogOpen: () => dialog, searchOpen: () => suche, unselect: () => n++ });
    c.keyHandler()({ key: "Escape", preventDefault() {}, stopPropagation() {} });
    assert.equal(n, weg, `${dialog} ${suche}`);
    assert.deepEqual(zonen, [false]);
  }
});

test("Ort des Fokus: ein ausdrücklich nicht beschreibbarer Bereich zählt nicht als Eingabefeld", () => {
  const [, Klasse] = hole("ConversationCards");
  const c = Object.create(Klasse.prototype);
  let gesucht;
  c.pane = { contains: () => true };
  c.keyZone({ nodeType: 1, ownerDocument: {}, closest: s => (s.includes("contenteditable") && (gesucht = s), null) }, false);
  assert.match(gesucht, /\[contenteditable\]:not\(\[contenteditable='false'\]\)/);
});
