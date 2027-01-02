// Kleines DOM für Logik-Tests: gerade so viel, wie die Funktionen brauchen, die Knoten bauen, suchen und umhängen
// (Attribute, Klassen, dataset, style, Ereignisse mit Einfangen und Aufsteigen, einfache Selektoren). Kein Layout:
// Lage und Maße setzt der Test über el.rect. Unbekannte Selektoren werfen, statt still nichts zu finden.
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

const teile = (s, trenner) => {
  const out = [];
  let tiefe = 0, jetzt = "", zitat = "";
  for (const c of s) {
    if (zitat) {
      zitat = c == zitat ? "" : zitat;
    } else if (c == '"' || c == "'") {
      zitat = c;
    } else if ("([".includes(c)) {
      tiefe++;
    } else if (")]".includes(c)) {
      tiefe--;
    } else if (!tiefe && c == trenner) {
      out.push(jetzt);
      jetzt = "";
      continue;
    }
    jetzt += c;
  }
  return [...out, jetzt].map(t => t.trim()).filter(Boolean);
};

// ein Glied ohne Leerzeichen: tag, #id, .klasse, [attr], [attr="wert"] (auch ^= $= ~= *=), :scope, :checked, :not(), :is()
function passtGlied(el, glied, scope) {
  let rest = glied;
  while (rest) {
    let m;
    if ((m = /^(\*|[\w-]+)/.exec(rest))) {
      if (m[1] != "*" && el.localName != m[1]) return false;
    } else if ((m = /^#([\w-]+)/.exec(rest))) {
      if (el.id != m[1]) return false;
    } else if ((m = /^\.([\w-]+)/.exec(rest))) {
      if (!el.classList.contains(m[1])) return false;
    } else if ((m = /^\[([\w-]+)(?:([~^$*]?=)(?:"([^"]*)"|'([^']*)'|([\w-]+)))?\]/.exec(rest))) {
      const ist = el.getAttribute(m[1]), soll = m[3] ?? m[4] ?? m[5];
      if (ist === null) return false;
      const ok = { undefined: () => true, "=": () => ist == soll, "^=": () => ist.startsWith(soll), "$=": () => ist.endsWith(soll),
        "*=": () => ist.includes(soll), "~=": () => ist.split(/\s+/).includes(soll) }[m[2]]();
      if (!ok) return false;
    } else if ((m = /^:scope/.exec(rest))) {
      if (el != scope) return false;
    } else if ((m = /^:checked/.exec(rest))) {
      if (!el.checked) return false;
    } else if ((m = /^:(not|is)\(/.exec(rest))) {
      let ende = m[0].length, tiefe = 1;
      for (; tiefe; ende++) {
        tiefe += rest[ende] == "(" ? 1 : rest[ende] == ")" ? -1 : 0;
      }
      if (passt(el, rest.slice(m[0].length, ende - 1), scope) == (m[1] == "not")) return false;
      m = [rest.slice(0, ende)];
    } else {
      throw new Error(`minidom: Selektor „${glied}“ nicht unterstützt`);
    }
    rest = rest.slice(m[0].length);
  }
  return true;
}

function passt(el, selektor, scope = null) {
  return teile(selektor, ",").some(s => {
    const glieder = teile(s, " ");
    const pruefe = (e, i) => {
      if (!passtGlied(e, glieder[i], scope)) return false;
      if (i == 0) return true;
      if (glieder[i - 1] == ">") {
        const p = e.parentNode;
        return p?.nodeType == 1 && pruefe(p, i - 2);
      }
      for (let p = e.parentNode; p?.nodeType == 1; p = p.parentNode) {
        if (pruefe(p, i - 1)) return true;
      }
      return false;
    };
    return pruefe(el, glieder.length - 1);
  });
}

class Ziel {
  #hoerer = [];
  addEventListener(typ, fn, opt) {
    const capture = typeof opt == "object" ? !!opt?.capture : !!opt;
    if (!this.#hoerer.some(h => h.typ == typ && h.fn == fn && h.capture == capture)) {
      this.#hoerer.push({ typ, fn, capture, once: !!opt?.once });
    }
  }
  removeEventListener(typ, fn, opt) {
    const capture = typeof opt == "object" ? !!opt?.capture : !!opt;
    this.#hoerer = this.#hoerer.filter(h => !(h.typ == typ && h.fn == fn && h.capture == capture));
  }
  zahlHoerer(typ) {
    return this.#hoerer.filter(h => !typ || h.typ == typ).length;
  }
  rufe(ev, capture) {
    for (const h of this.#hoerer.filter(x => x.typ == ev.type && x.capture == capture)) {
      if (h.once) this.removeEventListener(h.typ, h.fn, h.capture);
      ev.currentTarget = this;
      h.fn.call(this, ev);
    }
  }
}

class Knoten extends Ziel {
  constructor(doc, nodeType) {
    super();
    Object.assign(this, { ownerDocument: doc, nodeType, parentNode: null, childNodes: [] });
  }
  get parentElement() { return this.parentNode?.nodeType == 1 ? this.parentNode : null; }
  get children() { return this.childNodes.filter(k => k.nodeType == 1); }
  get childElementCount() { return this.children.length; }
  get firstChild() { return this.childNodes[0] || null; }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  #nachbar(liste, d) { return liste?.[liste.indexOf(this) + d] || null; }
  get nextSibling() { return this.#nachbar(this.parentNode?.childNodes, 1); }
  get previousSibling() { return this.#nachbar(this.parentNode?.childNodes, -1); }
  get nextElementSibling() { return this.#nachbar(this.parentNode?.children, 1); }
  get isConnected() { return this.ownerDocument.documentElement?.contains(this) ?? false; }
  get textContent() { return this.nodeType == 3 ? this.data : this.childNodes.map(k => k.textContent).join(""); }
  set textContent(t) {
    if (this.nodeType == 3) this.data = String(t);
    else this.replaceChildren(...(t ? [String(t)] : []));
  }
  contains(k) {
    for (; k; k = k.parentNode) if (k == this) return true;
    return false;
  }
  #setze(stelle, knoten) {
    const neu = knoten.map(k => (typeof k == "string" ? this.ownerDocument.createTextNode(k) : k));
    const vor = this.childNodes.slice(stelle).find(k => !neu.includes(k));
    neu.forEach(k => k.remove());
    this.childNodes.splice(vor ? this.childNodes.indexOf(vor) : this.childNodes.length, 0, ...neu);
    neu.forEach(k => (k.parentNode = this));
  }
  append(...k) { this.#setze(this.childNodes.length, k); }
  appendChild(k) { this.append(k); return k; }
  prepend(...k) { this.#setze(0, k); }
  insertBefore(k, vor) { this.#setze(vor ? this.childNodes.indexOf(vor) : this.childNodes.length, [k]); return k; }
  before(...k) { this.parentNode.#setze(this.parentNode.childNodes.indexOf(this), k); }
  after(...k) { this.parentNode.#setze(this.parentNode.childNodes.indexOf(this) + 1, k); }
  replaceChildren(...k) {
    [...this.childNodes].forEach(x => x.remove());
    this.append(...k);
  }
  remove() {
    if (this.parentNode) {
      this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 1);
      this.parentNode = null;
    }
  }
}

class Element extends Knoten {
  constructor(doc, name) {
    super(doc, 1);
    this.localName = name;
    this.attrs = new Map();
    this.rect = null; // { left, top, width, height }; null = nicht dargestellt
    const el = this;
    const klassen = () => (el.getAttribute("class") || "").split(/\s+/).filter(Boolean);
    const setze = l => el.setAttribute("class", [...new Set(l)].join(" "));
    this.classList = {
      contains: k => klassen().includes(k), add: (...k) => setze([...klassen(), ...k]),
      remove: (...k) => setze(klassen().filter(x => !k.includes(x))),
      toggle(k, an = !klassen().includes(k)) { an ? this.add(k) : this.remove(k); return an; },
    };
    const attr = k => "data-" + String(k).replace(/[A-Z]/g, c => "-" + c.toLowerCase());
    this.dataset = new Proxy({}, {
      get: (_, k) => el.getAttribute(attr(k)) ?? undefined, set: (_, k, v) => (el.setAttribute(attr(k), v), true),
      has: (_, k) => el.hasAttribute(attr(k)), deleteProperty: (_, k) => (el.removeAttribute(attr(k)), true),
    });
    this.style = {
      setProperty(k, v) { this[k] = String(v); }, getPropertyValue(k) { return this[k] ?? ""; }, removeProperty(k) { delete this[k]; },
    };
  }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  toggleAttribute(k, an = !this.attrs.has(k)) {
    if (!an) this.attrs.delete(k);
    else if (!this.attrs.has(k)) this.attrs.set(k, "");
    return an;
  }
  get hidden() { return this.hasAttribute("hidden"); }
  set hidden(an) { this.toggleAttribute("hidden", !!an); }
  matches(s) { return passt(this, s, this); }
  closest(s) {
    for (let e = this; e?.nodeType == 1; e = e.parentNode) if (passt(e, s, this)) return e;
    return null;
  }
  querySelectorAll(s) {
    const out = [], geh = k => k.children.forEach(c => { if (passt(c, s, this)) out.push(c); geh(c); });
    geh(this);
    return out;
  }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  getBoundingClientRect() {
    const { left = 0, top = 0, width = 0, height = 0 } = this.rect || {};
    return { left, top, width, height, right: left + width, bottom: top + height };
  }
  getClientRects() { return this.rect ? [this.getBoundingClientRect()] : []; }
  focus() { this.ownerDocument.activeElement = this; }
  // Ereignis auslösen: Einfangen vom Fenster abwärts, dann aufsteigen; Rückgabe: das Ereignis
  feuere(type, mehr = {}) {
    const ev = { type, target: this, defaultPrevented: false, gestoppt: false, bubbles: true,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.gestoppt = true; }, ...mehr };
    const weg = [];
    for (let k = this; k; k = k.parentNode) weg.push(k);
    if (this.ownerDocument.defaultView instanceof Ziel) weg.push(this.ownerDocument.defaultView);
    for (const k of [...weg].reverse()) if (!ev.gestoppt) k.rufe(ev, true);
    for (const k of ev.bubbles ? weg : weg.slice(0, 1)) if (!ev.gestoppt) k.rufe(ev, false);
    return ev;
  }
}
for (const [prop, attr] of [["id", "id"], ["className", "class"], ["title", "title"], ["type", "type"]]) {
  Object.defineProperty(Element.prototype, prop, {
    get() { return this.getAttribute(attr) ?? ""; }, set(v) { this.setAttribute(attr, v); },
  });
}

// Fenster mit eigener Uhr (weiter(ms) löst fällige Zeitgeber aus) und leerem Dokument <html><body>
export function fenster(mehr = {}) {
  const win = new Ziel();
  const uhren = new Map();
  let jetzt = 0, nr = 0;
  const doc = new Knoten(null, 9);
  doc.ownerDocument = doc;
  Object.assign(doc, {
    defaultView: win,
    createElement: n => new Element(doc, n), createElementNS: (_, n) => new Element(doc, n), createXULElement: n => new Element(doc, n),
    createTextNode: data => Object.assign(new Knoten(doc, 3), { data: String(data) }),
    getElementById: id => doc.querySelectorAll(`#${id}`)[0] || null,
    querySelectorAll: s => [doc.documentElement, ...doc.documentElement.querySelectorAll("*")].filter(e => passt(e, s, doc.documentElement)),
    querySelector: s => doc.querySelectorAll(s)[0] || null,
  });
  doc.documentElement = new Element(doc, "html");
  doc.append(doc.documentElement);
  doc.body = new Element(doc, "body");
  doc.documentElement.append(doc.body);
  doc.activeElement = doc.body;
  win.beobachter = [];
  const Beobachter = class {
    constructor(fn) { this.fn = fn; this.ziele = []; win.beobachter.push(this); }
    observe(z, opt) { this.ziele.push({ z, opt }); }
    disconnect() { this.ziele = []; }
  };
  Object.assign(win, {
    document: doc, closed: false, MutationObserver: Beobachter, ResizeObserver: Beobachter,
    setTimeout: (fn, ms = 0) => (uhren.set(++nr, { fn, um: jetzt + ms }), nr), clearTimeout: id => uhren.delete(id),
    jetzt: () => jetzt,
    wartend: () => [...uhren.values()].map(u => u.um - jetzt),
    weiter(ms) {
      const ende = jetzt + ms;
      for (;;) {
        const [id, u] = [...uhren].filter(([, x]) => x.um <= ende).sort((a, b) => a[1].um - b[1].um || a[0] - b[0])[0] || [];
        if (!u) break;
        uhren.delete(id);
        jetzt = Math.max(jetzt, u.um);
        u.fn();
      }
      jetzt = ende;
    },
  }, mehr);
  win.top ??= win;
  return win;
}

// Element mit Attributen und Kindern: el(doc, "li.zeile", { uri: "x" }, kind, "Text")
export function el(doc, name, attrs = {}, ...kinder) {
  const [, tag, rest] = /^([\w-]+)(.*)$/.exec(name);
  const e = doc.createElement(tag);
  for (const [, art, wert] of rest.matchAll(/([#.])([\w-]+)/g)) {
    art == "#" ? (e.id = wert) : e.classList.add(wert);
  }
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kinder);
  return e;
}

// Schutz vor dem Auslagern: scheitert assert.equal, deepEqual usw. an einem Knoten oder Fenster, schreibt Node für die
// Meldung den ganzen verketteten Baum aus (ab etwa 30 Zeilen mehrere GB, außerhalb der Heapgrenze). Ob eine Prüfung
// hält, bleibt gleich; nur die Meldung eines roten Vergleichs ist hier kurz
const knotenIn = (v, tiefe = 3) => v instanceof Ziel || (tiefe > 0 && v !== null && typeof v == "object"
  && Object.values(Object.getOwnPropertyDescriptors(v)).some(d => knotenIn(d.value, tiefe - 1)));
const kurz = v => (v instanceof Element ? `<${v.localName}${v.id ? `#${v.id}` : ""}>` : v instanceof Ziel ? "Knoten"
  : v !== null && typeof v == "object" ? (Array.isArray(v) ? `[${v.map(kurz).join(", ")}]` : "Objekt mit Knoten") : String(v));
for (const [name, haelt] of [["equal", Object.is], ["strictEqual", Object.is], ["deepEqual", isDeepStrictEqual],
  ["deepStrictEqual", isDeepStrictEqual], ["notEqual", (a, b) => !Object.is(a, b)], ["notStrictEqual", (a, b) => !Object.is(a, b)],
  ["notDeepEqual", (a, b) => !isDeepStrictEqual(a, b)], ["notDeepStrictEqual", (a, b) => !isDeepStrictEqual(a, b)]]) {
  const pruefe = assert[name];
  assert[name] = function (ist, soll, meldung) {
    if ((knotenIn(ist) || knotenIn(soll)) && !haelt(ist, soll)) {
      throw meldung instanceof Error ? meldung : new assert.AssertionError({
        message: `${meldung ? `${meldung}: ` : ""}assert.${name} mit Knoten: ${kurz(ist)} gegen ${kurz(soll)}`, operator: name });
    }
    return pruefe.apply(this, arguments);
  };
}
