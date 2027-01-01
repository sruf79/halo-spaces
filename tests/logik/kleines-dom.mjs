// Kleines DOM für Logik-Tests, die Funktionen mit echten Bäumen brauchen (Zeilen, Karten, Formulare): Elemente mit
// Attributen, Klassen, dataset, Umhängen, Suche per Selektor und Ereignisse mit Einfang- und Aufstiegsphase. Kein
// Layout, kein CSS. Selektoren: Name, #id, .klasse, [attr], [attr="wert"], :scope, :not(), :is(), Leerraum, „>“ und
// Komma; alles andere wirft, statt still nichts zu finden. :dir(rtl) trifft nie

// Liste am Trennzeichen teilen, aber nicht in Klammern oder Anführungszeichen
function teile(text, zeichen) {
  const aus = [];
  let tiefe = 0, zitat = false, wort = "";
  for (const c of text) {
    if (c == '"') zitat = !zitat;
    else if (!zitat && "([".includes(c)) tiefe++;
    else if (!zitat && ")]".includes(c)) tiefe--;
    if (!zitat && !tiefe && c == zeichen) {
      aus.push(wort);
      wort = "";
    } else {
      wort += c;
    }
  }
  return [...aus, wort].map(s => s.trim()).filter(Boolean);
}

function einzeln(el, text, scope) {
  let rest = text;
  const nimm = muster => {
    const m = rest.match(muster);
    if (m) rest = rest.slice(m[0].length);
    return m;
  };
  let m = nimm(/^[a-z][\w-]*/i);
  if (m && el.localName != m[0]) return false;
  while (rest) {
    if ((m = nimm(/^#([\w-]+)/))) {
      if (el.id != m[1]) return false;
    } else if ((m = nimm(/^\.([\w-]+)/))) {
      if (!el.classList.contains(m[1])) return false;
    } else if ((m = nimm(/^\[([\w-]+)(?:="([^"]*)")?\]/))) {
      if (!el.hasAttribute(m[1]) || (m[2] !== undefined && el.getAttribute(m[1]) != m[2])) return false;
    } else if (nimm(/^:scope/)) {
      if (el != scope) return false;
    } else if (nimm(/^:dir\(rtl\)/)) {
      return false;
    } else if ((m = nimm(/^:(not|is)\(([^()]*)\)/))) {
      if (trifft(el, m[2], scope) != (m[1] == "is")) return false;
    } else {
      throw new Error(`kleines-dom: Selektor „${text}“ nicht unterstützt`);
    }
  }
  return true;
}

function trifft(el, selektor, scope) {
  return teile(selektor, ",").some(eins => {
    const glieder = teile(eins.replace(/\s*>\s*/g, " > "), " ");
    const pruefe = (e, i) => {
      if (!e || !einzeln(e, glieder[i], scope)) return false;
      if (i == 0) return true;
      if (glieder[i - 1] == ">") return pruefe(e.parentElement, i - 2);
      for (let p = e.parentElement; p; p = p.parentElement) {
        if (pruefe(p, i - 1)) return true;
      }
      return false;
    };
    return pruefe(el, glieder.length - 1);
  });
}

class Ziel {
  #hoerer = [];
  addEventListener(typ, fn, wie) {
    const fang = wie === true || !!wie?.capture;
    if (!this.#hoerer.some(h => h.typ == typ && h.fn == fn && h.fang == fang)) {
      this.#hoerer.push({ typ, fn, fang, einmal: !!wie?.once });
    }
  }
  removeEventListener(typ, fn, wie) {
    const fang = wie === true || !!wie?.capture;
    this.#hoerer = this.#hoerer.filter(h => !(h.typ == typ && h.fn == fn && h.fang == fang));
  }
  hoererZahl(typ) {
    return this.#hoerer.filter(h => h.typ == typ).length;
  }
  rufe(ereignis, fang) {
    for (const h of this.#hoerer.filter(x => x.typ == ereignis.type && x.fang == fang)) {
      if (h.einmal) this.removeEventListener(h.typ, h.fn, h.fang);
      h.fn.call(this, ereignis);
    }
  }
}

class Element extends Ziel {
  constructor(ownerDocument, localName) {
    super();
    Object.assign(this, { ownerDocument, localName, children: [], parentElement: null, text: "", attrs: new Map(), style: {} });
    const attr = k => `data-${k.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`;
    this.dataset = new Proxy({}, {
      get: (_, k) => this.attrs.get(attr(k)),
      set: (_, k, v) => (this.attrs.set(attr(k), String(v)), true),
    });
    const klassen = () => (this.attrs.get("class") || "").split(" ").filter(Boolean);
    this.classList = {
      contains: k => klassen().includes(k),
      add: k => this.attrs.set("class", [...new Set([...klassen(), k])].join(" ")),
      remove: k => this.attrs.set("class", klassen().filter(x => x != k).join(" ")),
    };
  }
  get parentNode() { return this.parentElement; }
  get id() { return this.attrs.get("id") || ""; }
  set id(v) { this.attrs.set("id", v); }
  get className() { return this.attrs.get("class") || ""; }
  set className(v) { this.attrs.set("class", v); }
  get textContent() { return this.text + this.children.map(k => k.textContent).join(""); }
  set textContent(v) { this.replaceChildren(); this.text = String(v); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  removeAttribute(k) { this.attrs.delete(k); }
  hasAttribute(k) { return this.attrs.has(k); }
  toggleAttribute(k, an) { an ? this.attrs.set(k, "") : this.attrs.delete(k); }
  #setze(stelle, knoten) {
    for (const k of knoten) {
      if (typeof k == "string") {
        this.text += k;
        continue;
      }
      k.remove();
      k.parentElement = this;
      this.children.splice(stelle(), 0, k);
    }
  }
  append(...k) { this.#setze(() => this.children.length, k); }
  prepend(...k) { let i = 0; this.#setze(() => i++, k); }
  before(...k) { this.parentElement.#setze(() => this.parentElement.children.indexOf(this), k); }
  replaceChildren(...k) { [...this.children].forEach(c => c.remove()); this.text = ""; this.append(...k); }
  remove() {
    const geschwister = this.parentElement?.children;
    geschwister?.splice(geschwister.indexOf(this), 1);
    this.parentElement = null;
  }
  contains(el) {
    for (let e = el; e; e = e.parentElement) if (e == this) return true;
    return false;
  }
  matches(s) { return trifft(this, s, this); }
  closest(s) {
    for (let e = this; e; e = e.parentElement) if (trifft(e, s, this)) return e;
    return null;
  }
  querySelectorAll(s) {
    const alle = e => e.children.flatMap(k => [k, ...alle(k)]);
    return alle(this).filter(e => trifft(e, s, this));
  }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
}

// Fenster samt Dokument mit leerer Wurzel
export function fenster() {
  const win = new Ziel(), doc = new Ziel();
  doc.documentElement = new Element(doc, "html");
  Object.assign(win, { document: doc, closed: false });
  Object.assign(doc, {
    defaultView: win,
    createElement: name => new Element(doc, name),
    createElementNS: (_, name) => new Element(doc, name),
    getElementById: id => doc.documentElement.querySelectorAll("[id]").find(e => e.id == id) ?? null,
    querySelector: s => doc.documentElement.querySelector(s),
    querySelectorAll: s => doc.documentElement.querySelectorAll(s),
  });
  return win;
}

// Element bauen: el(doc, "li", { class: "children", "data-mode": "all" }, Kind, "Text")
export function el(doc, name, attrs = {}, ...kinder) {
  const e = doc.createElement(name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kinder);
  return e;
}

// Ereignis auslösen: Fenster → Dokument → Ziel (Einfangphase) und zurück; gibt das Ereignis mit gestoppt/verhindert zurück
export function feuere(ziel, type, mehr = {}) {
  const ereignis = { type, target: ziel, button: 0, gestoppt: false, verhindert: false,
    stopPropagation() { this.gestoppt = true; }, preventDefault() { this.verhindert = true; }, ...mehr };
  const weg = [];
  for (let e = ziel; e; e = e.parentElement) weg.push(e);
  if (ziel.ownerDocument) weg.push(ziel.ownerDocument, ziel.ownerDocument.defaultView);
  for (const [folge, fang] of [[[...weg].reverse(), true], [weg, false]]) {
    for (const e of folge) {
      e.rufe(ereignis, fang);
      if (ereignis.gestoppt) return ereignis;
    }
  }
  return ereignis;
}
