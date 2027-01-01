// Einstellungen: Hell/Dunkel/System (hookAppearanceChoice), Seite „Regeln“ (buildRulesPane) und „Own keywords“ (options.js):
// was die Seite zeigt, ist das, was gilt und gespeichert ist
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const ruhe = () => new Promise(r => setImmediate(r));
const THEMA = { auto: "default-theme@mozilla.org", light: "thunderbird-compact-light@mozilla.org", dark: "thunderbird-compact-dark@mozilla.org" };

async function darstellung({ aktiv = THEMA.auto, da = Object.values(THEMA) } = {}) {
  const h = lade();
  const lauscher = new Set(), stand = { aktiv };
  const AddonManager = {
    getAddonsByTypes: async () => [...da, aktiv].map(id => ({ id, type: "theme", isActive: id == stand.aktiv })),
    getAddonByID: async id => (da.includes(id) ? { enable: async () => wechsle(id) } : null),
    addAddonListener: l => lauscher.add(l), removeAddonListener: l => lauscher.delete(l),
  };
  const wechsle = id => {
    stand.aktiv = id;
    lauscher.forEach(l => l.onEnabled({ type: "theme" }));
  };
  h.context.ChromeUtils.importESModule = () => ({ AddonManager });
  const cw = fenster(), doc = cw.document;
  const farben = el(doc, "fieldset#colorGroup");
  doc.body.append(farben);
  const restorers = [];
  const hook = () => vm.runInContext("hookAppearanceChoice", h.context)(cw, restorers);
  hook();
  await ruhe();
  const liste = doc.getElementById("mcAppearance");
  return { cw, doc, farben, liste, stand, lauscher, restorers, hook, wechsle, hinweis: doc.getElementById("mcThemeNote"),
    async waehle(wert) { liste.value = wert; liste.feuere("command"); await ruhe(); await ruhe(); } };
}

test("Darstellung: zeigt das aktive Theme, die Wahl schaltet es um, ein Wechsel anderswo zieht nach", async () => {
  const s = await darstellung({ aktiv: THEMA.dark });
  assert.equal(s.liste.value, "dark");
  await s.waehle("light");
  assert.equal(s.stand.aktiv, THEMA.light);
  s.wechsle(THEMA.auto);
  await ruhe();
  assert.equal(s.liste.value, "auto");
  assert.equal(s.hinweis.hidden, true);
});

test("Darstellung: ein eigenes Theme zeigt keine falsche Wahl, nur den Hinweis", async () => {
  const s = await darstellung({ aktiv: "eigenes@example.org" });
  assert.equal(s.liste.value, undefined);
  assert.equal(s.liste.selectedIndex, -1);
  assert.equal(s.hinweis.hidden, false);
});

test("Darstellung: ein zweiter Aufruf folgt nur der Sichtbarkeit; Abbau und geschlossener Tab melden ab", async () => {
  const s = await darstellung();
  s.farben.hidden = true;
  s.hook();
  assert.equal(s.doc.querySelectorAll("#mcAppearanceGroup").length, 1);
  assert.equal(s.doc.getElementById("mcAppearanceGroup").hidden, true);
  s.restorers.forEach(f => f());
  assert.equal(s.lauscher.size, 0);
  assert.equal(s.doc.getElementById("mcAppearanceGroup"), null);
  const t = await darstellung();
  t.cw.rufe({ type: "unload" }, false);
  assert.equal(t.lauscher.size, 0);
});

bekannterFehler("Darstellung: fehlt das gewählte Theme, bleibt die Auswahl auf dem nicht geltenden Wert stehen", async () => {
  const s = await darstellung({ da: [THEMA.auto, THEMA.light] });
  await s.waehle("dark");
  assert.equal(s.stand.aktiv, THEMA.auto);
  assert.equal(s.liste.value, "auto");
});

// Regeln: konten = { Kontoname: [Regelnamen] }
function regeln(konten, { ja = true } = {}) {
  const h = lade();
  const stand = { gespeichert: [], fenster: [], editor: null };
  const listen = Object.entries(konten).map(([konto, namen]) => {
    const filter = namen.map(n => ({ filterName: n, enabled: true, unparseable: n.startsWith("?") }));
    return { server: { prettyName: konto }, filter, list: {
      get filterCount() { return filter.length; }, getFilterAt: i => filter[i],
      removeFilter: f => filter.splice(filter.indexOf(f), 1), insertFilterAt: (i, f) => filter.splice(i, 0, f),
      saveToDefaultFile: () => stand.gespeichert.push(konto),
    } };
  });
  h.context.__listen = listen;
  vm.runInContext("ruleLists = () => __listen", h.context);
  const S = h.context.Services;
  S.prompt.confirmEx = () => (ja ? 0 : 1);
  S.wm.getMostRecentWindow = () => ({ openDialog: (url, _n, _f, args) => { stand.fenster.push(args); stand.editor?.(args); } });
  const cw = fenster(), doc = cw.document;
  const box = el(doc, "vbox#box");
  doc.body.append(box);
  vm.runInContext("buildRulesPane", h.context)(cw, box);
  // Thunderbirds Menüs und Knöpfe: nur so viel, wie die Seite ruft
  const id = n => doc.getElementById(n);
  id("mcRuleAddMenu").openPopup = () => (stand.menue = true);
  id("mcRuleRemove").click = () => id("mcRuleRemove").feuere("click");
  for (const r of ["scrollIntoView"]) Object.getPrototypeOf(box)[r] ??= () => {};
  const zeilen = () => id("mcRulesList").querySelectorAll(".mc-rule");
  return { stand, listen, doc, id, zeilen, namen: i => listen[i].filter.map(f => f.filterName),
    klick: n => id(n).feuere("click"), befehl: n => id(n).feuere("command"),
    zeile: n => zeilen().find(z => z.querySelector(".mc-rule-name").textContent == n),
    waehle(n) { this.zeile(n).feuere("mousedown", { button: 2 }); },
    taste: (key, altKey = false) => id("mcRulesList").feuere("keydown", { key, altKey }) };
}

test("Regeln: das Häkchen schaltet die Regel und speichert ihr Konto; eine nicht lesbare lässt sich nur ausschalten", () => {
  const s = regeln({ Arbeit: ["A", "?B"], Privat: ["C"] });
  const haken = (n, an) => {
    const c = s.zeile(n).querySelector("input");
    c.checked = an;
    c.feuere("change");
    return c.checked;
  };
  assert.equal(haken("C", false), false);
  assert.equal(s.listen[1].filter[0].enabled, false);
  assert.deepEqual(s.stand.gespeichert, ["Privat"]);
  haken("?B", false);
  assert.equal(haken("?B", true), false);
  assert.equal(s.listen[0].filter[1].enabled, false);
  assert.deepEqual(s.stand.gespeichert, ["Privat", "Arbeit"]);
});

test("Regeln: Entfernen fragt nach, trifft nur die gewählte Regel und speichert; Nein ändert nichts", () => {
  const nein = regeln({ Arbeit: ["A", "B"] }, { ja: false });
  nein.waehle("A");
  nein.taste("Delete");
  assert.deepEqual(nein.namen(0), ["A", "B"]);
  assert.deepEqual(nein.stand.gespeichert, []);
  const s = regeln({ Arbeit: ["A"], Privat: ["A2", "B2"] });
  s.klick("mcRuleRemove"); // ohne Auswahl
  s.waehle("A2");
  s.klick("mcRuleRemove");
  assert.deepEqual([s.namen(0), s.namen(1)], [["A"], ["B2"]]);
  assert.deepEqual(s.stand.gespeichert, ["Privat"]);
  assert.equal(s.id("mcRuleRemove").disabled, true, "danach ist nichts gewählt");
});

test("Regeln: Verschieben bleibt im Konto, speichert, hält die Auswahl und endet am Rand", () => {
  const s = regeln({ Arbeit: ["A", "B", "C"], Privat: ["D"] });
  s.waehle("A");
  s.befehl("mcRuleCtxUp");
  assert.deepEqual(s.stand.gespeichert, []);
  s.befehl("mcRuleCtxDown");
  s.taste("ArrowDown", true);
  assert.deepEqual(s.namen(0), ["B", "C", "A"]);
  s.taste("ArrowDown", true);
  assert.deepEqual([s.namen(0), s.namen(1)], [["B", "C", "A"], ["D"]]);
  assert.deepEqual(s.stand.gespeichert, ["Arbeit", "Arbeit"]);
  assert.equal(s.zeile("A").hasAttribute("selected"), true);
});

test("Regeln: Editor – OK speichert, Abbrechen nicht; neue und doppelte Regel landen im richtigen Konto an der richtigen Stelle", () => {
  const s = regeln({ Arbeit: ["A", "B"], Privat: ["C"] });
  s.waehle("A");
  s.klick("mcRuleEdit");
  assert.deepEqual(s.stand.gespeichert, []);
  s.stand.editor = args => {
    args.newFilter = { filterName: "A Kopie", enabled: true };
    args.filterList.insertFilterAt(args.filterPosition, args.newFilter);
    args.refresh = true;
  };
  s.klick("mcRuleDuplicate");
  assert.equal(s.stand.fenster.at(-1).copiedFilter.filterName, "A");
  assert.deepEqual(s.namen(0), ["A", "A Kopie", "B"]);
  assert.deepEqual(s.stand.gespeichert, ["Arbeit"]);
  assert.equal(s.zeile("A Kopie").hasAttribute("selected"), true);
  const t = regeln({ Arbeit: ["A"], Privat: [] });
  t.klick("mcRuleAdd"); // mehrere Konten, nichts gewählt: erst das Konto wählen
  assert.equal(t.stand.menue, true);
  t.id("mcRuleAddMenu").children[1].feuere("command");
  assert.equal(t.stand.fenster[0].filterList, t.listen[1].list);
});

test("Regeln: ohne Regeln ein Hinweis, ohne Konto kein „Add Rule“", () => {
  const s = regeln({ Arbeit: [] });
  assert.equal(s.id("mcRulesList").textContent, "No Rules");
  assert.equal(s.id("mcRuleAdd").disabled, false);
  assert.equal(regeln({}).id("mcRuleAdd").disabled, true);
});

// Feld „Own keywords“ der Einstellungsseite: der Zweig „textarea“ aus render()
function eigeneWoerter(setSetting) {
  const src = readFileSync(new URL("../../extension/options/options.js", import.meta.url), "utf8");
  const zweig = src.match(/row\.type == "textarea"\) \{\n([\s\S]*?)const node = el\("div", \{ class: "row block"/)[1];
  const s = { uhren: [], blinken: 0, settings: { emojiCustom: "" } };
  const el2 = (_t, props) => ({ ...props, addEventListener(_typ, f) { this.tippe = v => { this.value = v; f(); }; } });
  s.feld = new Function("el", "id", "settings", "row", "api", "setTimeout", "clearTimeout", "flash", "badge", "updateDependent",
    `${zweig}\nreturn area;`)(el2, "s-emojiCustom", s.settings, { key: "emojiCustom" }, { setSetting }, f => s.uhren.push(f), () => (s.uhren.length = 0), () => s.blinken++, {}, () => {});
  return s;
}

test("Eigene Wörter: jede Eingabe wird sofort gespeichert, „gespeichert“ blinkt einmal nach der Tipp-Pause", async () => {
  const aufrufe = [];
  const s = eigeneWoerter(async (k, v) => (aufrufe.push([k, v]), v));
  s.feld.tippe("Chor");
  s.feld.tippe("Chor = x");
  assert.deepEqual(aufrufe, [["emojiCustom", "Chor"], ["emojiCustom", "Chor = x"]]);
  await ruhe();
  assert.equal(s.settings.emojiCustom, "Chor = x");
  s.uhren.forEach(f => f());
  assert.equal(s.blinken, 1);
});

bekannterFehler("Eigene Wörter: scheitert das Speichern, blinkt trotzdem „gespeichert“", async () => {
  const s = eigeneWoerter(async () => { throw new Error("nicht gespeichert"); });
  s.feld.tippe("Chor = x");
  await ruhe();
  assert.equal(s.uhren.length, 1);
  s.uhren.forEach(f => f());
  assert.equal(s.blinken, 0);
});
