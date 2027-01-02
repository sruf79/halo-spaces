// Anhang-Streifen unter der einzelnen Mail (attachmentRow, lesen.js): „+N“, Auf- und Zurollen, Rad und Tasten
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { el } from "./dom-attrappe.mjs";

function bau({ n = 5, breite = 500, weniger = true } = {}) {
  const { context } = lade();
  context.motionMs = ms => (weniger ? 1 : ms);
  const bilder = [], groesse = [];
  const kacheln = Array.from({ length: n }, (_, i) => { const k = el("item"); k.setAttribute("name", `datei${i}`); k.scrollIntoView = () => {}; return k; });
  const list = el("list", { currentItem: kacheln[0] });
  list.sel[":scope > .attachmentItem"] = kacheln;
  const view = el("view", { clientWidth: breite, getBoundingClientRect: () => ({ top: 700 }) });
  view.append(list);
  const box = el("box", { scrollTop: 0, scrollHeight: 1000, clientHeight: 600, getBoundingClientRect: () => ({ top: 100 }) });
  const bar = el("bar", { getBoundingClientRect: () => ({ width: 0 }) });
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("tabindex", "3");
  const tools = el("tools");
  const mail = { document: {}, scrollY: 0, scrollMaxY: 100 };
  const ids = { messagepanebox: box, attachmentBar: bar, "attachment-view-toolbox": tools, messagepane: { contentWindow: mail } };
  const doc = { getElementById: id => ids[id] ?? null, createElementNS: (ns, t) => el(t) };
  const win = {
    getComputedStyle: () => ({ paddingInlineStart: "0px", scrollPaddingTop: "50px" }),
    requestAnimationFrame: f => bilder.push(f), cancelAnimationFrame: () => bilder.splice(0),
    ResizeObserver: class { constructor(f) { this.f = f; groesse.push(this); this.weg = false; } observe() {} disconnect() { this.weg = true; } },
  };
  const reihe = context.attachmentRow(doc, win, list, view);
  reihe.layout();
  const more = view.children[1];
  const klick = () => more.fire("click");
  const bild = t => bilder.splice(0).forEach(f => f(t));
  return { context, reihe, list, view, box, bar, tools, mail, more, kacheln, klick, bild, bilder, groesse };
}
const breite = v => v.style.getPropertyValue("--mc-att-cols");

test("Anhänge: was nicht in die Reihe passt, steht hinter „+N“ mit den Namen im Tooltip", () => {
  const h = bau();
  assert.equal(breite(h.view), "2");
  assert.equal(h.view.style.getPropertyValue("--mc-att-tile"), "220px");
  assert.equal(h.box.style.getPropertyValue("--mc-att-extra"), "112px");
  assert.deepEqual([h.more.hidden, h.more.textContent, h.more.getAttribute("aria-label"), h.more.title], [false, "+3", "Show 3 more attachments", "datei2\ndatei3\ndatei4"]);
  assert.equal(h.bar.hasAttribute("role") || h.bar.hasAttribute("tabindex"), false);
  const eins = bau({ n: 3 });
  assert.equal(eins.more.getAttribute("aria-label"), "Show 1 more attachment");
  const passt = bau({ n: 2 });
  assert.equal(passt.more.hidden, true);
});

test("Anhänge: Umkehrzeichen im Namen täuschen im Tooltip von „+N“ keine andere Endung vor", () => {
  const h = bau();
  h.kacheln[3].setAttribute("name", "rechnung\u202efdp.exe");
  h.reihe.layout();
  assert.equal(h.more.title, "datei2\nrechnungfdp.exe\ndatei4");
});

test("Anhänge aufrollen: höchstens bis ans Ende, erste Reihe oben; zurück auf Anfang", () => {
  const h = bau();
  h.klick();
  assert.equal(h.box.scrollTop, 400);
  assert.deepEqual([h.box.hasAttribute("mc-att-open"), h.more.textContent, h.more.getAttribute("aria-expanded")], [true, "", "true"]);
  h.klick();
  assert.equal(h.box.scrollTop, 0);
  assert.equal(h.box.hasAttribute("mc-att-open"), false);
});

test("Anhänge: bewegt in 0,32 s; Rad während der Bewegung bricht ab und lässt offen", () => {
  const h = bau({ weniger: false });
  h.klick();
  h.bild(1000);
  h.bild(1160);
  assert.equal(h.box.scrollTop, 200);
  h.box.fire("wheel", { deltaY: 0, target: {} });
  assert.equal(h.bilder.length, 0);
  assert.equal(h.box.hasAttribute("mc-att-open"), true);
  h.klick(); // zu
  h.bild(2000);
  h.bild(2320);
  assert.deepEqual([h.box.scrollTop, h.box.hasAttribute("mc-att-open")], [0, false]);
});

test("Anhänge offen: Rad über der Mail an deren Ende rollt den Mailbereich; Trackpad bleibt bei Gecko", () => {
  const h = bau();
  h.klick();
  const rad = (extra = {}) => h.box.fire("wheel", { deltaY: 1, deltaMode: 1, target: { ownerDocument: h.mail.document }, ...extra });
  h.mail.scrollY = 50;
  assert.equal(rad().prevented, false);
  h.mail.scrollY = 100;
  assert.equal(rad({ deltaMode: 0 }).prevented, false);
  assert.equal(rad({ ctrlKey: true }).prevented, false);
  assert.equal(rad().prevented, true);
  assert.equal(h.box.scrollTop, 418);
  assert.equal(rad({ deltaY: -1 }).prevented, false);
});

test("Anhänge: Pfeiltaste auf eine verdeckte Kachel öffnet, offen wird die gewählte gezeigt; Enter auf „Save All“ bleibt dort", () => {
  const h = bau();
  h.list.currentItem = h.kacheln[1];
  h.view.fire("keydown", { target: h.list });
  h.bild();
  assert.equal(h.box.hasAttribute("mc-att-open"), false);
  h.list.currentItem = h.kacheln[3];
  const gezeigt = [];
  h.kacheln[3].scrollIntoView = () => gezeigt.push(3);
  h.view.fire("keydown", { target: h.list });
  h.bild();
  assert.equal(h.box.hasAttribute("mc-att-open"), true);
  assert.deepEqual(gezeigt, [3]);
  assert.equal(h.tools.fire("keydown").stopped, true);
});

test("Anhänge: passt wieder alles, geht der Bereich zu; Abbau räumt ab und gibt der Leiste ihre Rolle zurück", () => {
  const h = bau();
  h.klick();
  h.view.clientWidth = 2000;
  h.groesse[0].f();
  assert.deepEqual([h.box.hasAttribute("mc-att-open"), h.box.scrollTop, h.more.hidden], [false, 0, true]);
  h.reihe.stop();
  assert.equal(h.view.children.includes(h.more), false);
  assert.deepEqual([h.bar.getAttribute("role"), h.bar.getAttribute("tabindex")], ["toolbar", "3"]);
  assert.equal(h.view.listeners.length + h.tools.listeners.length + h.box.listeners.length, 0);
  assert.equal(breite(h.view), "");
  assert.equal(h.groesse[0].weg, true);
});
