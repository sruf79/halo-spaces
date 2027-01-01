// Leiser Schatten beim Scrollen: Marke und Stärke an Listen (hookScrollEdge), an der einzelnen Mail
// (hookBrowserScrollEdge, hookMessageScrollEdge) und im Chat (hookChatScrollEdge), samt Abschalten
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const { context } = lade();
const [hookScrollEdge, hookBrowserScrollEdge, hookMessageScrollEdge, hookChatScrollEdge] =
  ["hookScrollEdge", "hookBrowserScrollEdge", "hookMessageScrollEdge", "hookChatScrollEdge"].map(n => vm.runInContext(n, context));
const scrolle = (e, y) => {
  e.scrollTop = y;
  e.feuere("scroll", { bubbles: false });
  return [e.hasAttribute("data-mc-scrolled"), e.style["--mc-edge-k"]];
};

test("Scrollschatten: Liste trägt Marke und Stärke, oben wieder keine; fremde Elemente nicht", () => {
  const win = fenster({ getComputedStyle: () => ({ paddingTop: "2px" }) }), d = win.document;
  const liste = el(d, "div#threadTree"), andere = el(d, "div#andere");
  d.body.append(liste, andere);
  hookScrollEdge(d, "#threadTree", []);
  assert.deepEqual(scrolle(liste, 6), [true, "0.5"]);
  assert.equal(liste.style["--mc-edge-top"], "-2px");
  assert.deepEqual(scrolle(liste, 400), [true, "1"]);
  assert.deepEqual(scrolle(liste, 0), [false, "0"]);
  // federt die Liste oben über (Mac): kein Schatten
  assert.deepEqual(scrolle(liste, -20), [false, "0"]);
  assert.deepEqual(scrolle(andere, 50), [false, undefined]);
});

test("Scrollschatten: mehrere Bereiche teilen sich einen Hörer am Dokument; die Unterhaltung gibt dem Teiler ihre Stärke", () => {
  const win = fenster({ getComputedStyle: () => ({ paddingTop: "0px" }) }), d = win.document;
  const liste = el(d, "div#threadTree"), conv = el(d, "div#mcConversation"), teiler = el(d, "div#messagePaneSplitter");
  d.body.append(liste, conv, teiler);
  const ab = [];
  hookScrollEdge(d, "#threadTree", ab);
  hookScrollEdge(d, "#mcConversation", ab);
  hookScrollEdge(d, "#mcConversation", ab);
  assert.equal(d.zahlHoerer("scroll"), 1);
  scrolle(liste, 12);
  assert.equal(teiler.style["--mc-edge-k"], undefined);
  scrolle(conv, 3);
  assert.equal(teiler.style["--mc-edge-k"], "0.25");
  ab.forEach(fn => fn());
  assert.equal(d.zahlHoerer("scroll"), 0);
  hookScrollEdge(d, "#threadTree", ab); // wieder anschaltbar
  assert.equal(d.zahlHoerer("scroll"), 1);
  hookScrollEdge(null, "#x");
});

function mail() {
  const win = fenster(), d = win.document;
  const pane = el(d, "browser#messagepane"), box = el(d, "div#messagepanebox", {}, pane);
  d.body.append(box);
  box.rect = { top: 50, height: 600 };
  pane.rect = { top: 170.456, height: 480 };
  pane.contentWindow = { scrollY: 0 };
  return { win, d, pane, box };
}

test("Scrollschatten: einzelne Mail – Stärke und Oberkante des Textes am Kasten, neue Mail beginnt ohne", () => {
  const { d, pane, box } = mail();
  const ab = [];
  hookMessageScrollEdge(d, ab);
  hookMessageScrollEdge(d, ab);
  assert.equal(pane.zahlHoerer("scroll"), 1);
  pane.contentWindow.scrollY = 9;
  pane.feuere("scroll");
  assert.deepEqual([box.hasAttribute("data-mc-scrolled"), box.style["--mc-edge-k"], box.style["--mc-pane-top"]], [true, "0.75", "120.46px"]);
  pane.contentWindow = null; // andere Mail lädt
  pane.feuere("load");
  assert.deepEqual([box.hasAttribute("data-mc-scrolled"), box.style["--mc-edge-k"]], [false, "0"]);
  ab.forEach(fn => fn());
  assert.equal(pane.zahlHoerer(), 0);
  hookMessageScrollEdge(d, ab);
  assert.equal(pane.zahlHoerer("scroll"), 1, "wieder anschaltbar");
  hookMessageScrollEdge(fenster().document, ab); // ohne Mailansicht
  hookMessageScrollEdge(null, ab);
});

test("Scrollschatten: Größenänderung misst nur neu, wo es verlangt ist", () => {
  const a = mail(), b = mail();
  hookBrowserScrollEdge(a.pane, a.box, []);
  assert.equal(a.win.beobachter.length, 0);
  const ab = [];
  hookBrowserScrollEdge(b.pane, b.box, ab, { resize: true });
  b.pane.contentWindow.scrollY = 20;
  b.pane.rect = { top: 200, height: 400 };
  b.win.beobachter[0].fn();
  assert.equal(b.box.style["--mc-pane-top"], "150px");
  ab[0]();
  assert.equal(b.win.beobachter[0].ziele.length, 0);
});

test("Scrollschatten: Chat – jede offene und die frühere Unterhaltung für sich, neue kommen dazu", () => {
  const win = fenster(), d = win.document;
  const unterhaltung = () => {
    const c = el(d, "chat-conversation");
    c.convBrowser = el(d, "browser");
    c.convTop = el(d, "div.conv-top", {}, c.convBrowser);
    c.append(c.convTop);
    c.convBrowser.contentWindow = { scrollY: 0 };
    return c;
  };
  const eine = unterhaltung(), box = el(d, "div#conversationsBox", {}, eine), log = el(d, "browser#conv-log-browser");
  log.contentWindow = { scrollY: 0 };
  d.body.append(box, el(d, "div.fruehere", {}, log));
  const ab = [];
  hookChatScrollEdge(d, ab);
  hookChatScrollEdge(d, ab);
  const zwei = unterhaltung();
  box.append(zwei);
  win.beobachter.find(b => b.ziele[0].z == box).fn();
  zwei.convBrowser.contentWindow.scrollY = 12;
  zwei.convBrowser.feuere("scroll");
  log.contentWindow.scrollY = 3;
  log.feuere("scroll");
  assert.deepEqual([eine.convTop, zwei.convTop, log.parentNode].map(e => e.style["--mc-edge-k"]), [undefined, "1", "0.25"]);
  assert.deepEqual([eine, zwei].map(c => c.convBrowser.zahlHoerer("scroll")), [1, 1]);
  ab.forEach(fn => fn());
  assert.deepEqual([eine.convBrowser, zwei.convBrowser, log].map(b => b.zahlHoerer()), [0, 0, 0]);
  hookChatScrollEdge(fenster().document, ab); // ohne Chat
});
