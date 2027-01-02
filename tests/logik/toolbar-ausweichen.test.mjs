// Symbolleiste bei Platzmangel: Ablauf am Dokument (squeezeToolbar, lockSearch, Überlauf-Knopf „»“ und sein Menü,
// Abschalten). Welche Pille wann weicht und die Breiten als reine Funktionen: ueberlauf.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const OV = "mcToolbarOverflow";

// kleines DOM: Selektoren aus tag, #id, .klasse, [attribut="wert"], :not(…), „:scope >“, Nachfahre und Komma
const passt = (e, einfach) => {
  let rest = einfach;
  const nicht = [];
  rest = rest.replace(/:not\(([^)]*)\)/g, (_, s) => (nicht.push(...s.split(",").map(t => t.trim())), ""));
  for (const [teil] of rest.matchAll(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|^[\w-]+/g)) {
    const a = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(teil);
    const ok = a ? e.hasAttribute(a[1]) && (a[2] === undefined || e.getAttribute(a[1]) == a[2])
      : teil[0] == "#" ? e.id == teil.slice(1) : teil[0] == "." ? e.classList.contains(teil.slice(1)) : e.tag == teil;
    if (!ok) {
      return false;
    }
  }
  return !nicht.some(n => passt(e, n));
};
const teile = (s, zeichen) => s.split(new RegExp(`${zeichen}(?![^(]*\\))`)).map(t => t.trim()).filter(Boolean);
class El {
  constructor(tag, doc) {
    Object.assign(this, { tag, doc, ownerDocument: doc, children: [], parentNode: null, attr: new Map(), lauscher: {}, breite: 40, text: "" });
    const vars = new Map();
    this.vars = vars;
    this.style = { getPropertyValue: n => vars.get(n) ?? "", setProperty: (n, v) => vars.set(n, v), removeProperty: n => vars.delete(n) };
    const k = () => new Set((this.attr.get("class") || "").split(" ").filter(Boolean));
    const setze = s => this.attr.set("class", [...s].join(" "));
    this.classList = { contains: c => k().has(c), add: c => setze(k().add(c)), remove: c => { const s = k(); s.delete(c); setze(s); } };
  }
  get id() { return this.attr.get("id") || ""; }
  set id(v) { this.attr.set("id", v); }
  get className() { return this.attr.get("class") || ""; }
  set className(v) { this.attr.set("class", v); }
  get hidden() { return this.attr.has("hidden"); }
  set hidden(v) { this.toggleAttribute("hidden", !!v); }
  get title() { return this.attr.get("title") || ""; }
  set title(v) { this.attr.set("title", v); }
  get textContent() { return this.text + this.children.map(c => c.textContent).join(""); }
  // (Thunderbirds Eintrag reicht den Tab-Platz an seinen Knopf weiter)
  set tabIndex(v) { (this.querySelector("button") || this).setAttribute("tabindex", v); }
  getAttribute(n) { return this.attr.get(n) ?? null; }
  hasAttribute(n) { return this.attr.has(n); }
  setAttribute(n, v) { this.attr.set(n, String(v)); }
  removeAttribute(n) { this.attr.delete(n); }
  toggleAttribute(n, an = !this.attr.has(n)) { an ? this.attr.set(n, this.attr.get(n) ?? "") : this.attr.delete(n); return an; }
  append(...k) { for (const c of k) { c.remove(); c.parentNode = this; this.children.push(c); } }
  before(c) { c.remove(); c.parentNode = this.parentNode; this.parentNode.children.splice(this.parentNode.children.indexOf(this), 0, c); }
  remove() { const p = this.parentNode; if (p) { p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; } }
  get nextElementSibling() { const g = this.parentNode.children; return g[g.indexOf(this) + 1] ?? null; }
  alle() { return this.children.flatMap(c => [c, ...c.alle()]); }
  querySelectorAll(s) {
    const treffer = new Set(teile(s, ",").flatMap(wahl => {
      let stand = [this], direkt = false;
      for (const t of teile(wahl, "\\s+")) {
        if (t == ":scope") continue;
        if (t == ">") { direkt = true; continue; }
        stand = stand.flatMap(e => (direkt ? e.children : e.alle())).filter(e => passt(e, t));
        direkt = false;
      }
      return stand;
    }));
    return this.alle().filter(e => treffer.has(e));
  }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  getBoundingClientRect() { return { width: this.breite, left: 0, right: this.breite }; }
  addEventListener(t, f) { (this.lauscher[t] ||= []).push(f); }
  removeEventListener(t, f) { this.lauscher[t] = (this.lauscher[t] || []).filter(x => x != f); }
  feuere(t, ev = {}) { for (const f of this.lauscher[t] || []) f({ type: t, target: this, ...ev }); }
  click() { this.feuere("click"); }
}

const MAIL = ["spacer", "get-messages", "write-message", "spacer", "reply", "reply-all", "archive", "delete", "move-to", "search-bar"];

function leiste(ids = MAIL, { tab = "mail3PaneTab" } = {}) {
  const x = lade();
  const doc = new El("#document");
  doc.doc = doc.ownerDocument = doc;
  doc.getElementById = id => doc.alle().find(e => e.id == id) ?? null;
  doc.createElement = doc.createXULElement = t => new El(t, doc);
  const spaeter = [];
  doc.defaultView = {
    getComputedStyle: e => ({ display: e.keinPlatz ? "none" : "flex", maskImage: e.maske ?? "none" }),
    setTimeout: f => spaeter.push(f),
  };
  const wurzel = doc.documentElement = doc.createElement("html");
  wurzel.setAttribute("mc-tab", tab);
  const inhalt = doc.createElement("ul");
  inhalt.id = "unifiedToolbarContent";
  doc.append(wurzel);
  wurzel.append(inhalt);
  for (const id of ids) {
    const li = doc.createElement("li");
    li.setAttribute("item-id", id);
    li.setAttribute("is", "customizable-element");
    if (id == "search-bar") {
      const feld = doc.createElement("global-search-bar");
      feld.shadowRoot = { querySelector: () => feld.eingabe };
      feld.eingabe = { value: "" };
      li.append(feld);
    } else if (id != "spacer") {
      const b = doc.createElement("button");
      b.className = "live-content";
      const name = doc.createElement("span");
      name.className = "button-label";
      name.text = `Name ${id}`;
      b.append(name);
      li.append(b);
    }
    inhalt.append(li);
  }
  const innen = name => vm.runInContext(name, x.context);
  const li = id => inhalt.children.find(e => e.getAttribute("item-id") == id);
  const weg = () => inhalt.children.filter(e => e.id != OV && e.hasAttribute("mc-squeezed")).map(e => e.getAttribute("item-id"));
  // passt, sobald höchstens `platz` Knöpfe (ohne Suchfeld) sichtbar sind und das Suchfeld, wenn nötig, zur Lupe wurde
  const druecke = (platz, lupeReicht = false) => innen("squeezeToolbar")(doc, () => {
    const frei = ids.filter(i => !["spacer", "search-bar"].includes(i)).length - weg().length;
    return frei <= platz || (lupeReicht && inhalt.hasAttribute("mc-search-lupe"));
  });
  return { ...x, doc, wurzel, inhalt, li, weg, druecke, innen, spaeter, ov: () => doc.getElementById(OV), suche: () => li("search-bar") };
}

test("Platz genug: nichts weicht, „»“ steht ausgeblendet direkt vor dem Suchfeld", () => {
  const x = leiste();
  x.druecke(99);
  assert.deepEqual(x.weg(), []);
  assert.ok(x.ov().hasAttribute("mc-squeezed"));
  assert.ok(x.ov().nextElementSibling === x.suche());
  assert.equal(x.inhalt.hasAttribute("mc-search-lupe"), false);
  const knopf = x.ov().children[0];
  assert.deepEqual([knopf.getAttribute("aria-haspopup"), knopf.getAttribute("aria-label")], ["menu", "More"]);
});

test("Platzmangel: zuerst nur das Suchfeld bis auf die Lupe, alle Pillen bleiben", () => {
  const x = leiste();
  x.druecke(0, true);
  assert.deepEqual(x.weg(), []);
  assert.equal(x.suche().style.getPropertyValue("--mc-search-lock"), "40px");
  assert.ok(x.ov().hasAttribute("mc-squeezed"), "ohne gewichene Pille kein „»“");
});

test("Platzmangel: dann ganze Pillen, nie halbe; „»“ erscheint, das Suchfeld bleibt Lupe", () => {
  const x = leiste();
  x.druecke(6);
  assert.deepEqual(x.weg(), ["move-to"]);
  x.druecke(5);
  assert.deepEqual(x.weg(), ["archive", "delete", "move-to"], "ein Platz fehlt, die Pille geht ganz");
  assert.equal(x.ov().hasAttribute("mc-squeezed"), false);
  assert.ok(x.inhalt.hasAttribute("mc-search-lupe"));
});

test("Platzmangel ohne Ende: Abrufen und Verfassen bleiben trotzdem", () => {
  const x = leiste();
  x.druecke(0);
  assert.deepEqual(x.weg(), ["reply", "reply-all", "archive", "delete", "move-to"]);
});

test("Wieder Platz: alles kommt zurück, Suchfeld frei, kein zweiter Überlauf-Knopf", () => {
  const x = leiste();
  x.druecke(2);
  const vorher = x.ov();
  x.druecke(99);
  assert.deepEqual(x.weg(), []);
  assert.equal(x.suche().style.getPropertyValue("--mc-search-lock"), "");
  assert.equal(x.inhalt.children.filter(e => e.id == OV).length, 1);
  assert.ok(x.ov() === vorher);
  assert.equal(x.inhalt.children.some(e => e.hasAttribute("mc-skip-focus")), false);
});

test("Gewichene Knöpfe sind für Thunderbirds Pfeiltasten gesperrt", () => {
  const x = leiste();
  x.druecke(6);
  assert.ok(x.li("move-to").classList.contains("skip-focus"));
  assert.equal(x.li("reply").classList.contains("skip-focus"), false);
});

test("Laufende Suche: das Suchfeld bleibt offen, dafür weichen Pillen; im Kalender wird es trotzdem zur Lupe", () => {
  const x = leiste();
  x.suche().children[0].eingabe.value = "rechnung";
  x.druecke(6);
  assert.ok(x.suche().hasAttribute("mc-search-open"));
  assert.equal(x.inhalt.hasAttribute("mc-search-lupe"), false);
  assert.deepEqual(x.weg(), ["move-to"]);
  const k = leiste(["spacer", "new-event", "fremd", "search-bar"], { tab: "calendar" });
  k.suche().children[0].eingabe.value = "arzt";
  k.druecke(1);
  assert.equal(k.suche().hasAttribute("mc-search-open"), false);
  assert.ok(k.inhalt.hasAttribute("mc-search-lupe"));
});

test("Von Thunderbird ausgeblendete Knöpfe zählen nicht als Pille", () => {
  const x = leiste();
  x.li("move-to").hidden = true;
  x.li("archive").keinPlatz = true;
  x.druecke(0);
  assert.deepEqual(x.weg(), ["reply", "reply-all", "delete"]);
});

test("Nur feste Knöpfe: nichts kann weichen, dann auch kein „»“; ohne Suchfeld steht „»“ am Ende", () => {
  const x = leiste(["spacer", "get-messages", "write-message", "search-bar"]);
  x.druecke(0);
  assert.ok(x.ov().hasAttribute("mc-squeezed"));
  const y = leiste(["spacer", "get-messages", "reply"]);
  y.druecke(0);
  assert.ok(y.inhalt.children.at(-1) === y.ov());
  assert.deepEqual(y.weg(), ["reply"]);
});

test("Thunderbird baut die Leiste um: „»“ rückt wieder vor das Suchfeld und ist nicht mehr hidden", () => {
  const x = leiste();
  x.druecke(99);
  x.ov().hidden = true;
  x.inhalt.append(x.ov());
  x.druecke(99);
  assert.ok(x.ov().nextElementSibling === x.suche());
  assert.equal(x.ov().hidden, false);
});

test("Bereich ohne Symbolleiste: nichts zu tun", () => {
  const x = leiste();
  x.inhalt.remove();
  x.druecke(0);
  x.innen("removeOverflowButton")(x.doc);
  assert.ok(x.ov() === null);
});

test("Wie viel dem Suchfeld fehlt: gemessen am Feld, ohne Feld oder ausgeblendet nichts", () => {
  const x = leiste();
  const fehlt = x.innen("searchLackOf");
  const s = x.suche();
  assert.equal(fehlt(x.inhalt, null), 0);
  s.breite = 0;
  assert.equal(fehlt(x.inhalt, s), 0);
  s.breite = 30;
  assert.equal(fehlt(x.inhalt, s), 12);
  x.inhalt.setAttribute("mc-search-lupe", "");
  assert.equal(fehlt(x.inhalt, s), 0);
  s.setAttribute("mc-search-open", "");
  assert.equal(fehlt(x.inhalt, s), 129);
  s.style.setProperty("--mc-search-fit", "300px");
  s.children[0].setAttribute("mc-caps", "");
  assert.equal(fehlt(x.inhalt, s), 269);
});

// Menü hinter „»“
function menue(vorbereiten = () => {}) {
  const x = leiste();
  x.druecke(4);
  x.li("archive").children[0].disabled = true;
  vorbereiten(x);
  El.prototype.openPopup = function (...a) { (x.geoeffnet ||= []).push([this.id, a[0], a[1]]); };
  x.ov().children[0].click();
  const m = x.doc.getElementById("mcToolbarOverflowMenu");
  return Object.assign(x, { m, eintraege: () => m.children.map(e => e.getAttribute("mc-item")) });
}

test("Menü „»“: alle gewichenen Knöpfe in der Reihenfolge der Leiste mit Name und Zustand", () => {
  const x = menue();
  assert.deepEqual(x.eintraege(), ["archive", "delete", "move-to"]);
  assert.deepEqual(x.m.children.map(e => e.getAttribute("label")), ["Name archive", "Name delete", "Name move-to"]);
  assert.deepEqual(x.m.children.map(e => e.getAttribute("disabled")), ["true", null, null]);
  assert.equal(x.geoeffnet.length, 1);
  assert.deepEqual(x.geoeffnet[0].map((v, i) => (i == 1 ? "Knoten" : v)), ["mcToolbarOverflowMenu", "Knoten", "after_end"]);
  assert.ok(x.geoeffnet[0][1] === x.ov().children[0]);
});

test("Menü „»“: fragt den Zustand vor dem Zeigen ab; ohne Namen gelten aria-label, Titel, Kennung; Symbol aus der Leiste", () => {
  const x = menue(y => {
    const [a, d, m] = ["archive", "delete", "move-to"].map(id => y.li(id).children[0]);
    a.onCommandContextChange = () => (a.disabled = false);
    d.onCommandContextChange = () => { throw new Error("kein Zustand"); };
    a.children[0].text = "";
    a.setAttribute("aria-label", "Aus aria");
    d.children[0].text = " ";
    d.children[0].remove();
    d.title = "Aus Titel";
    m.children[0].text = "";
    const bild = y.doc.createElement("img");
    bild.className = "button-icon";
    bild.maske = "url(m.svg)";
    m.append(bild);
  });
  assert.deepEqual(x.m.children.map(e => e.getAttribute("label")), ["Aus aria", "Aus Titel", "move-to"]);
  assert.equal(x.m.children[0].hasAttribute("disabled"), false);
  assert.deepEqual(x.m.children.map(e => e.style.getPropertyValue("--mc-ov-icon")), ["", "", "url(m.svg)"]);
});

test("Menü „»“: Eintrag drückt den Knopf; Knopf mit eigenem Menü öffnet es erst nach dem Schließen an „»“", () => {
  const geklickt = [];
  const x = menue(y => {
    y.li("delete").children[0].addEventListener("click", () => geklickt.push("delete"));
    y.li("move-to").children[0].setAttribute("popup", "verschieben");
    y.li("move-to").children[0].addEventListener("click", () => geklickt.push("move-to"));
    const p = y.doc.createElement("menupopup");
    p.id = "verschieben";
    y.wurzel.append(p);
  });
  x.m.children[1].feuere("command");
  x.m.children[2].feuere("command");
  assert.deepEqual(geklickt, ["delete"]);
  assert.equal(x.geoeffnet.length, 1);
  x.spaeter.shift()();
  assert.deepEqual(x.geoeffnet[1].map((v, i) => (i == 1 ? "Knoten" : v)), ["verschieben", "Knoten", "after_end"]);
  assert.ok(x.geoeffnet[1][1] === x.ov().children[0]);
});

test("Menü „»“: Schließen löst den Knopf und entfernt das Menü, ein Untermenü nicht; erneutes Öffnen lässt nur eines", () => {
  const x = menue();
  const knopf = x.ov().children[0];
  assert.equal(knopf.getAttribute("open"), "true");
  x.m.feuere("popuphiding", { target: {} });
  x.m.feuere("popuphidden", { target: {} });
  assert.equal(knopf.getAttribute("open"), "true");
  knopf.click();
  assert.equal(x.doc.alle().filter(e => e.id == "mcToolbarOverflowMenu").length, 1);
  const m = x.doc.getElementById("mcToolbarOverflowMenu");
  m.feuere("popuphiding");
  m.feuere("popuphidden");
  assert.equal(knopf.hasAttribute("open"), false);
  assert.ok(x.doc.getElementById("mcToolbarOverflowMenu") === null);
});

test("Abschalten: Knopf, Menü, Marken, Lupe und Lauscher sind weg", () => {
  const x = menue();
  x.innen("removeOverflowButton")(x.doc);
  assert.deepEqual([x.ov(), x.doc.getElementById("mcToolbarOverflowMenu")], [null, null]);
  assert.deepEqual(x.weg(), []);
  assert.equal(x.inhalt.hasAttribute("mc-search-lupe"), false);
  assert.equal(x.suche().style.getPropertyValue("--mc-search-lock"), "");
  assert.equal(x.inhalt.children.some(e => e.classList.contains("skip-focus")), false);
  assert.equal(Object.values(x.inhalt.lauscher).flat().length, 0);
});
