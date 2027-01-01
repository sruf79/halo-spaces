// Schlagwörter: Schild im Mailkopf (tagShield, tagShieldApply, TagColors.attachHeader) und Stilblatt samt Lücken-Marken
// an den Symbolen der Mailliste (TagColors.addSheet, watchGaps, unwatchGaps)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const x = lade();
x.context.log = () => {};
const { tagShield } = x;
const [tagShieldApply, TagColors] = ["tagShieldApply", "TagColors"].map(n => vm.runInContext(n, x.context));

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const helligkeit = h => {
  const [r, g, b] = rgb(h).map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const kontrast = (a, b) => {
  const [hoch, tief] = [helligkeit(a), helligkeit(b)].sort((p, q) => q - p);
  return (hoch + 0.05) / (tief + 0.05);
};

test("Schlagwort-Schild: Schrift in jeder Farbe lesbar (Kontrast zur Fläche mindestens 5, bei „Kontrast erhöhen“ 7), hell und dunkel", () => {
  const stufen = ["00", "33", "66", "99", "CC", "FF"];
  let geprueft = 0;
  for (const r of stufen) {
    for (const g of stufen) {
      for (const b of stufen) {
        const s = tagShield(`#${r}${g}${b}`);
        for (const modus of ["hell", "dunkel"]) {
          const { fl, tx, hc } = s[modus];
          if (fl.startsWith("var(")) {
            assert.ok(r == g && g == b, `nur Grautöne verschwinden im Grund: #${r}${g}${b} ${modus}`);
            continue;
          }
          geprueft++;
          assert.ok(kontrast(tx, fl) >= 5, `#${r}${g}${b} ${modus}: ${kontrast(tx, fl)}`);
          assert.ok(kontrast(hc, fl) >= 7, `#${r}${g}${b} ${modus}, erhöht: ${kontrast(hc, fl)}`);
        }
      }
    }
  }
  assert.ok(geprueft > 420);
});

test("Schlagwort-Schild: Kurzform, Leerraum, ohne Raute; ungültige Angaben ohne Schild", () => {
  const soll = JSON.stringify(tagShield("#11AA33"));
  for (const s of ["#1a3", "1a3", " #11aa33 ", "11AA33"]) {
    assert.equal(JSON.stringify(tagShield(s)), soll, s);
  }
  for (const s of ["", null, undefined, "#12", "#12345", "#1234567", "rot", "#GG0000"]) {
    assert.equal(tagShield(s), null, String(s));
  }
  // Grundfarbe in der Kurzform: dieselbe Anzeigefarbe wie ausgeschrieben
  assert.equal(JSON.stringify(tagShield("#FF0000")), JSON.stringify(tagShield("#ff0000")));
});

test("Schlagwort-Schild: helle Grautöne verschwinden nur im hellen Fenster, dunkle nur im dunklen", () => {
  for (const [farbe, hell, dunkel] of [["#F8F8F8", true, false], ["#202020", false, true], ["#808080", false, false], ["#FFFFAA", false, false]]) {
    const s = tagShield(farbe);
    assert.equal(s.hell.fl == "var(--mt-control)", hell, `${farbe} hell`);
    assert.equal(s.dunkel.fl == "var(--mt-control)", dunkel, `${farbe} dunkel`);
  }
});

const zeile = (doc, ...farben) => el(doc, "div", { is: "header-tags-row" }, ...farben.map(f => {
  const li = el(doc, "li.tag");
  li.style.backgroundColor = f;
  return li;
}));

test("Mailkopf: Werte des Schilds aus der Farbe am Eintrag, ohne oder mit unlesbarer Farbe bleibt er, wie er ist", () => {
  const { document: d } = fenster();
  const row = zeile(d, "rgb(255, 0, 0)", "rgba(18, 171, 52, 0.5)", "", "transparent");
  row.append(el(d, "li.andere"));
  tagShieldApply(row);
  const [a, b, c, e, f] = row.children;
  const s = tagShield("#FF0000"), t = tagShield("#12AB34");
  assert.deepEqual(["fl-l", "tx-l", "hc-l", "fl-d", "tx-d", "hc-d"].map(k => a.style[`--mc-tag-${k}`]),
    [s.hell.fl, s.hell.tx, s.hell.hc, s.dunkel.fl, s.dunkel.tx, s.dunkel.hc]);
  assert.equal(b.style["--mc-tag-tx-l"], t.hell.tx);
  assert.deepEqual([a, b, c, e, f].map(li => li.hasAttribute("data-mc-tag-schild")), [true, true, false, false, false]);
});

test("Mailkopf: nach jedem buildTags neu, Fehler im Schild stört Thunderbird nicht, Abschalten stellt buildTags her", () => {
  const win = fenster();
  class Row {
    constructor(el0) { this.el = el0; }
    querySelectorAll(s) { return this.el.querySelectorAll(s); }
    buildTags(tags) { this.gebaut = tags; return "fertig"; }
  }
  const original = Row.prototype.buildTags;
  win.customElements = { get: () => Row };
  const schon = zeile(win.document, "rgb(0, 153, 0)");
  win.document.body.append(schon);
  const ab = [];
  TagColors.attachHeader(win, fn => ab.push(fn));
  TagColors.attachHeader(win, fn => ab.push(fn)); // zweites Mal: nichts
  assert.equal(ab.length, 1);
  assert.equal(schon.firstElementChild.hasAttribute("data-mc-tag-schild"), true, "schon gezeigte Mail");
  const row = new Row(zeile(win.document, "rgb(51, 51, 255)"));
  assert.equal(row.buildTags(["a"]), "fertig");
  assert.deepEqual(row.gebaut, ["a"]);
  assert.equal(row.el.firstElementChild.hasAttribute("data-mc-tag-schild"), true);
  const kaputt = new Row(null);
  assert.equal(kaputt.buildTags([]), "fertig");
  ab[0]();
  assert.equal(Row.prototype.buildTags, original);
  assert.equal("__mcBuildTags" in Row.prototype, false);
});

test("Mailkopf: Element erst später angemeldet – das Schild folgt dann", async () => {
  const win = fenster();
  let da;
  win.customElements = { get: () => undefined, whenDefined: () => new Promise(r => (da = r)) };
  const ab = [];
  TagColors.attachHeader(win, fn => ab.push(fn));
  assert.equal(ab.length, 0);
  class Row { buildTags() {} }
  da(Row);
  await new Promise(r => setImmediate(r));
  assert.equal(ab.length, 1);
});

function symbole(win) {
  const d = win.document, host = el(d, "thread-card-tags");
  host.shadowRoot = el(d, "div", {}, el(d, "img.tag-icon"), el(d, "img.tag-icon"), el(d, "img.tag-icon", { hidden: "" }));
  return host;
}

test("Mailliste: Stilblatt einmal je Symbolfeld, Lücken-Marke folgt jedem Ein- und Ausblenden, Abschalten nimmt alles zurück", () => {
  const win = fenster();
  const host = symbole(win), root = host.shadowRoot;
  const marken = () => root.querySelectorAll("img.tag-icon").map(i => i.classList.contains("mc-tag-over"));
  TagColors.addSheet(host);
  TagColors.addSheet(host);
  assert.equal(root.querySelectorAll("link.mc-tag-sheet").length, 1);
  assert.match(root.querySelector("link").href, /^resource:\/\/mailcards\/tagsymbole\.css\?v=/);
  assert.equal(win.beobachter.length, 1);
  assert.deepEqual(marken(), [true, false, false]);
  root.querySelectorAll("img")[2].hidden = false;
  win.beobachter[0].fn();
  assert.deepEqual(marken(), [true, true, false]);
  assert.deepEqual([...win.beobachter[0].ziele[0].opt.attributeFilter], ["hidden"]);
  TagColors.unwatchGaps(host);
  assert.deepEqual(marken(), [false, false, false]);
  assert.equal(win.beobachter[0].ziele.length, 0);
  // danach wieder anschaltbar, und ohne Schattenbaum kein Abbruch
  TagColors.watchGaps(host);
  assert.deepEqual(marken(), [true, true, false]);
  const leer = el(win.document, "thread-card-tags");
  TagColors.addSheet(leer);
  TagColors.unwatchGaps(leer);
});
