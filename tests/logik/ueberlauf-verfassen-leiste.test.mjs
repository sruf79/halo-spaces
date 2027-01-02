// Schmales Verfassen-Fenster (composeOverflow, lesen.js): was ausgeblendet wird und was » anbietet; und das
// Ein-/Ausfahren der Bereiche-Leiste (animateSpaces, oberflaeche.js) – mit Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { dokument, el } from "./dom-attrappe.mjs";

const SQ = "mc-squeezed";

function leiste({ breite = 300, fmtBreite = 1000 } = {}) {
  const { context } = lade();
  context.log = () => {};
  const bilder = [], beob = [];
  const tb = el("toolbar", { isConnected: true });
  const zu = k => k.hasAttribute(SQ);
  // jede sichtbare Kapsel ist 100 px breit, von links gelegt
  const kapsel = (id, extra = {}) => {
    const k = el("toolbarbutton", extra);
    k.id = id;
    k.localName = "toolbarbutton";
    k.getBoundingClientRect = () => {
      if (zu(k) || k.hidden) {
        return { width: 0, left: 0, right: 0 };
      }
      const links = tb.children.filter(c => c != k && !c.hidden && !zu(c) && tb.children.indexOf(c) < tb.children.indexOf(k) && c.id != "button-send").length * 100;
      return { width: 100, left: links, right: links + 100 };
    };
    return k;
  };
  const caps = ["button-send", "a", "b", "c"].map(id => kapsel(id));
  caps.forEach(k => tb.append(k));
  tb.getBoundingClientRect = () => ({ left: 0, right: breite });
  const sq = liste => () => liste.filter(zu);
  Object.defineProperty(tb.sel, ":scope > :is(toolbarbutton, toolbaritem)", { get: () => tb.children });
  Object.defineProperty(tb.sel, `:scope > [${SQ}]`, { get: () => tb.children.filter(zu) });
  const fmtKind = (id, i) => {
    const k = el("toolbarbutton", { localName: "toolbarbutton", getBoundingClientRect: () => ({ right: (i + 1) * 40 }) });
    k.id = id;
    return k;
  };
  const fmt = el("toolbar", { clientWidth: fmtBreite, getBoundingClientRect: () => ({ right: fmtBreite }) });
  ["f1", "f2", "f3"].forEach((id, i) => fmt.append(fmtKind(id, i)));
  Object.defineProperty(fmt.sel, `:scope > [${SQ}]`, { get: () => (fmt.children.some(zu) ? fmt.children.filter(zu) : undefined) });
  const doc = dokument({ FormatToolbar: fmt });
  const root = doc.documentElement;
  doc.getElementById = id => (id == "FormatToolbar" ? fmt : root.children.find(c => c.id == id) ?? tb.children.find(c => c.id == id) ?? null);
  doc.createXULElement = t => el(t, { localName: t, openPopup() {}, getBoundingClientRect: () => (t == "toolbarbutton" ? { width: 0 } : {}) });
  const win = {
    document: doc, getComputedStyle: () => ({ display: "x", paddingLeft: "0px", paddingRight: "0px" }),
    requestAnimationFrame: f => (bilder.push(f), bilder.length), cancelAnimationFrame: () => bilder.splice(0),
    ResizeObserver: class { constructor(f) { this.f = f; beob.push(this); } observe() {} disconnect() { this.weg = true; } },
    MutationObserver: class { constructor(f) { this.f = f; beob.push(this); } observe() {} disconnect() { this.weg = true; } },
  };
  const bild = () => bilder.splice(0).forEach(f => f());
  const ab = context.composeOverflow(win, tb);
  const mehr = tb.children.at(-1);
  bild();
  const weg = () => caps.filter(zu).map(c => c.id);
  return { context, win, doc, root, tb, fmt, caps, mehr, weg, bild, bilder, beob, ab, zu, neuBreite: b => (breite = b, beob[0].f(), bild()) };
}

test("Verfassen schmal: Kapseln von hinten ganz ausgeblendet, „Senden“ bleibt; ohne Kapsel rückt alles an den Rand", () => {
  const weit = leiste({ breite: 1000 });
  assert.deepEqual([weit.weg(), weit.mehr.hidden], [[], true]);
  const h = leiste({ breite: 200 });
  assert.deepEqual([h.weg(), h.mehr.hidden, h.tb.hasAttribute("mc-narrow")], [["c"], false, false]);
  h.neuBreite(0.4);
  assert.deepEqual([h.weg(), h.tb.hasAttribute("mc-narrow")], [["a", "b", "c"], true]);
  h.neuBreite(1000);
  assert.deepEqual([h.weg(), h.mehr.hidden, h.tb.hasAttribute("mc-narrow")], [[], true, false]);
  h.win.closed = true; // ein geschlossenes Fenster wird nicht mehr gemessen
  h.neuBreite(50);
  assert.deepEqual(h.weg(), []);
});

test("Formatleiste bleibt einzeilig: was übersteht, wandert unter »; mehrere Anlässe messen einmal", () => {
  const h = leiste({ breite: 1000, fmtBreite: 90 });
  assert.deepEqual(h.fmt.children.map(h.zu), [false, false, true]);
  assert.equal(h.mehr.hidden, false);
  h.beob[0].f();
  h.beob[0].f();
  assert.equal(h.bilder.length, 1);
});

test("Menü »: ausgeblendete Knöpfe mit Häkchen und Sperre, Trenner vor der Formatleiste; Abbau", () => {
  const h = leiste({ breite: 100, fmtBreite: 90 });
  const getan = [];
  const c = h.caps[3];
  c.setAttribute("label", "Sichern");
  c.setAttribute("checked", "true");
  h.caps[2].setAttribute("disabled", "true");
  c.classList = { contains: () => false };
  c.doCommand = () => getan.push("c");
  h.mehr.fire("command", { target: el("menuitem") });
  assert.equal(h.root.children.length, 0);
  h.mehr.fire("command", { target: h.mehr });
  const menu = h.root.children[0];
  assert.deepEqual(menu.children.map(m => [m.tag, m.getAttribute("mc-item")]), [["menuitem", "b"], ["menuitem", "c"], ["menuseparator", null], ["menuitem", "f3"]]);
  const [b, eintrag] = menu.children;
  assert.deepEqual([eintrag.getAttribute("label"), eintrag.getAttribute("checked"), eintrag.getAttribute("type"), b.getAttribute("disabled")], ["Sichern", "true", "checkbox", "true"]);
  eintrag.fire("command");
  assert.deepEqual(getan, ["c"]);
  assert.equal(h.mehr.getAttribute("open"), "true");
  menu.fire("popuphidden", { target: menu });
  assert.equal(h.root.children.length, 0);
  h.ab();
  assert.equal(h.tb.children.includes(h.mehr), false);
  assert.deepEqual([h.weg(), h.fmt.children.some(h.zu), h.beob.every(o => o.weg)], [[], false, true]);
});

function bereiche({ versteckt = false, os = "Darwin" } = {}) {
  const { context } = lade({ os });
  context.motionMs = () => 100;
  context.topLeftReserve = () => ({ reserveWith: 12, reserveWithout: 84, flowWith: 0, flowWithout: 84 });
  const bar = el("x"), body = el("x"), titel = el("x"), menubar = el("x"), row = el("x");
  const stil = e => e.style;
  const doc = dokument({ spacesToolbar: bar, messengerBody: body, titlebar: titel, "toolbar-menubar": menubar, unifiedToolbarContainer: row });
  doc.documentElement.getBoundingClientRect = () => ({});
  const bilder = [], getan = [], timer = [];
  const w = {
    document: doc, requestAnimationFrame: f => bilder.push(f), setTimeout: (f, ms) => timer.push([f, ms]),
    gSpacesToolbar: { isHidden: versteckt, toggleToolbar(h) { this.isHidden = h; getan.push(h); } },
  };
  const P = vm.runInContext("CardEnhancer", context).prototype;
  const self = Object.assign(Object.create(P), { offsetUpdaters: [() => getan.push("offset")], sideEdgeUpdaters: [() => getan.push("kante")] });
  const bild = t => bilder.splice(0).forEach(f => f(t));
  const start = reverse => {
    self.animateSpaces(w, () => getan.push("fertig"), reverse);
    bild(0);
  };
  return { w, bar, body, titel, menubar, row, getan, timer, bilder, bild, start, self, stil };
}
const reserve = h => h.row.style.getPropertyValue("--mc-tl-reserve");
const breite = h => h.bar.style.getPropertyValue("--spaces-total-width");

test("Bereiche-Leiste ausblenden: Breite 89 → 0, Platz der Ampel wächst mit; am Ende alles aufgeräumt", () => {
  const h = bereiche();
  h.start(false);
  h.bild(1000);
  assert.deepEqual([breite(h), reserve(h), h.menubar.style.getPropertyValue("--spaces-total-width")], ["89px", "12px", ""]);
  h.bild(1040);
  h.bild(1080);
  const zwischen = parseFloat(breite(h));
  assert.ok(zwischen > 0 && zwischen < 89, breite(h));
  h.bild(1120);
  assert.deepEqual(h.getan, [true, "fertig", "offset", "kante"]);
  assert.deepEqual([breite(h), reserve(h), h.w.__mcSpacesAnimating, h.w.__mcSpacesJump], ["", "", false, undefined]);
  assert.equal(h.timer[0][1], 30);
});

test("Bereiche-Leiste einblenden: erst sichtbar mit Breite 0; unter Windows fährt die Menüleiste mit", () => {
  const h = bereiche({ versteckt: true, os: "WINNT" });
  h.w.__mcSpacesRuhen = () => h.getan.push("ruhen");
  h.start(false);
  assert.deepEqual([h.getan, breite(h), reserve(h)], [[false, "ruhen"], "0px", "84px"]);
  assert.equal(h.menubar.style.getPropertyValue("--spaces-total-width"), "0px");
  h.bild(1000);
  h.bild(1100);
  h.bild(1200);
  assert.deepEqual(h.getan.slice(2), ["fertig", "offset", "kante"]);
});

test("Bereiche-Leiste: Klick mitten im Lauf kehrt um, ohne Umkehr-Wunsch wird er übergangen", () => {
  const h = bereiche();
  h.start(false);
  h.bild(1000);
  h.bild(1050);
  h.self.animateSpaces(h.w, null, false);
  assert.equal(h.bilder.length, 1);
  h.self.animateSpaces(h.w, null, true);
  h.bild(1100);
  h.bild(1200);
  assert.equal(h.bilder.length, 0);
  assert.deepEqual(h.getan, ["fertig", "offset", "kante"]);
  assert.equal(h.w.gSpacesToolbar.isHidden, false);
});
