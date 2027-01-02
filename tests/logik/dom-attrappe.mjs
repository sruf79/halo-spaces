// Kleine DOM-Attrappe für die Logik-Tests: Elemente mit Attributen, Kindern und Lauschern; Selektoren beantwortet der
// Test selbst (sel: Selektor → Element bzw. Liste)
export function el(tag = "div", props = {}) {
  const attrs = new Map();
  const listeners = [];
  const style = new Map();
  const e = {
    tag, children: [], parentNode: null, hidden: false, textContent: "", sel: {},
    setAttribute: (n, v) => attrs.set(n, String(v)),
    getAttribute: n => (attrs.has(n) ? attrs.get(n) : null),
    hasAttribute: n => attrs.has(n),
    removeAttribute: n => attrs.delete(n),
    toggleAttribute(n, on = !attrs.has(n)) {
      on ? attrs.set(n, "") : attrs.delete(n);
      return on;
    },
    attrs,
    style: {
      getPropertyValue: n => style.get(n) ?? "",
      setProperty: (n, v) => style.set(n, v),
      removeProperty: n => style.delete(n),
    },
    addEventListener(type, fn, capture) {
      listeners.push({ type, fn, capture: capture === true });
    },
    removeEventListener(type, fn, capture) {
      const i = listeners.findIndex(l => l.type == type && l.fn == fn && l.capture == (capture === true));
      i >= 0 && listeners.splice(i, 1);
    },
    listeners,
    fire(type, event = {}) {
      const ev = { type, target: e, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...event };
      for (const l of [...listeners]) {
        l.type == type && l.fn(ev);
      }
      return ev;
    },
    append(...kids) {
      for (const k of kids) {
        k.remove?.();
        k.parentNode = e;
        e.children.push(k);
      }
    },
    before(node) {
      const p = e.parentNode;
      node.remove();
      node.parentNode = p;
      p.children.splice(p.children.indexOf(e), 0, node);
    },
    after(node) {
      const p = e.parentNode;
      node.remove();
      node.parentNode = p;
      p.children.splice(p.children.indexOf(e) + 1, 0, node);
    },
    remove() {
      const p = e.parentNode;
      p && p.children.splice(p.children.indexOf(e), 1);
      e.parentNode = null;
    },
    querySelector: s => [e.sel[s]].flat()[0] ?? null,
    querySelectorAll: s => (e.sel[s] ? [e.sel[s]].flat() : []),
    ...props,
  };
  return e;
}

// Dokument mit festen Kennungen
export function dokument(ids = {}) {
  const root = el("html");
  return el("#document", {
    documentElement: root,
    getElementById: id => ids[id] ?? null,
    createElementNS: (ns, tag) => el(tag),
    createXULElement: tag => el(tag),
  });
}
