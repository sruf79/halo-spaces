// Seite „Regeln“ (buildRulesPane, extension/api/einstellungen.js): Ziehen mit der Maus und gescheitertes Speichern.
// Die Reihenfolge entscheidet, welche Regel eine Mail zuerst verschiebt oder löscht. Häkchen, Entfernen, Tasten und
// Editor prüft einstellungen-regeln-darstellung.test.mjs, die Rechnung von moveRule regeln-kopien-ereignisse.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const ZEILE = 20;

// konten = { Konto: "ABC" } (ein Buchstabe je Regel); voll: das Speichern scheitert (Datenträger voll, Datei gesperrt),
// auf der Seite umschaltbar
function seite(konten, { voll = false } = {}) {
  const { context } = lade();
  const s = { voll, gespeichert: [], hinweise: [], takte: new Map(), editor: null, abstuerze: 0, beimFragen: null };
  const listen = Object.entries(konten).map(([prettyName, namen]) => {
    const filter = [...namen].map(filterName => ({ filterName, enabled: true, unparseable: false }));
    const folge = () => filter.map(f => f.filterName).join("");
    return { server: { prettyName }, folge, filter, list: {
      get filterCount() { return filter.length; }, getFilterAt: i => filter[i],
      // wie nsMsgFilterList: eine fremde Regel entfernen tut nichts; die Stelle ist uint32, hinter dem Ende stürzt Thunderbird ab
      removeFilter: f => { if (filter.includes(f)) filter.splice(filter.indexOf(f), 1); },
      insertFilterAt(i, f) {
        if (i >>> 0 > filter.length) s.abstuerze++;
        else filter.splice(i, 0, f);
      },
      saveToDefaultFile() {
        if (s.voll) throw new Error("NS_ERROR_FILE_NO_DEVICE_SPACE");
        s.gespeichert.push(`${prettyName} ${folge()}`);
      },
    } };
  });
  context.__listen = listen;
  vm.runInContext("ruleLists = () => __listen", context);
  context.Services.prompt.confirmEx = () => (s.beimFragen?.(listen), 0);
  context.Services.prompt.alert = (...a) => s.hinweise.push(a.at(-1));
  context.Services.wm.getMostRecentWindow = () => ({ openDialog: (_u, _n, _f, args) => s.editor(args) });
  let nr = 0;
  const cw = fenster({ setInterval: fn => (s.takte.set(++nr, fn), nr), clearInterval: id => s.takte.delete(id) });
  const doc = cw.document, box = el(doc, "vbox");
  Object.getPrototypeOf(box).scrollIntoView ??= () => {};
  doc.body.append(box);
  vm.runInContext("buildRulesPane", context)(cw, box);
  const liste = doc.getElementById("mcRulesList");
  const zeilen = () => liste.querySelectorAll(".mc-rule");
  const zeile = name => zeilen().find(z => z.querySelector(".mc-rule-name").textContent == name);
  return Object.assign(s, {
    doc, liste, zeile, folgen: () => listen.map(l => l.folge()),
    klick: id => doc.getElementById(id).feuere("click"),
    waehle: name => zeile(name).feuere("mousedown", { button: 2 }),
    haken(name, an) {
      const c = zeile(name).querySelector("input");
      c.checked = an;
      c.feuere("change");
    },
    // was die Seite zeigt, und was im laufenden Thunderbird gilt: Name je Regel, ausgeschaltete mit „-“
    zeigt: () => zeilen().map(z => z.querySelector(".mc-rule-name").textContent + (z.querySelector("input").checked ? "" : "-")).join(""),
    gilt: () => listen.map(({ list: l }) => Array.from({ length: l.filterCount }, (_, i) => l.getFilterAt(i)).map(f => f.filterName + (f.enabled ? "" : "-")).join("")).join(""),
    gewaehlt: () => zeilen().filter(z => z.hasAttribute("selected")).map(z => z.querySelector(".mc-rule-name").textContent).join(""),
    ansage: () => box.querySelector(".mc-rules-say").textContent,
    // Zeilen liegen zu je 20 px untereinander
    nimm(name) {
      liste.rect = { left: 0, top: 0, width: 200, height: zeilen().length * ZEILE };
      zeilen().forEach((z, i) => (z.rect = { left: 0, top: i * ZEILE, width: 200, height: ZEILE }));
      const y = zeile(name).rect.top + 10;
      zeile(name).feuere("mousedown", { button: 0, clientX: 50, clientY: y });
      return y;
    },
    // ueber: Name der Zielzeile; unten: untere Hälfte
    zieheUeber(ueber, unten, clientX = 50) {
      liste.feuere("mousemove", { clientX, clientY: zeile(ueber).rect.top + (unten ? 15 : 5) });
    },
    los: () => liste.feuere("mouseup"),
    marken: () => zeilen().filter(z => z.hasAttribute("mc-drop")).map(z => z.querySelector(".mc-rule-name").textContent + " " + z.getAttribute("mc-drop")),
    lauscher: () => ["mousemove", "mouseup", "keydown"].map(t => doc.zahlHoerer(t)).join(""),
  });
}

test("Regeln ziehen: die Linie zeigt die Stelle, nach dem Loslassen steht die Regel genau dort und ist einmal gespeichert", () => {
  for (const [name, ueber, unten, folge] of [["A", "C", true, "BCA"], ["A", "C", false, "BAC"], ["C", "A", false, "CAB"], ["C", "A", true, "ACB"]]) {
    const s = seite({ Arbeit: "ABC" });
    s.nimm(name);
    s.zieheUeber(ueber, unten);
    assert.deepEqual(s.marken(), [`${ueber} ${unten ? "after" : "before"}`]);
    assert.deepEqual(s.folgen(), ["ABC"], "vor dem Loslassen ändert sich nichts");
    s.los();
    assert.deepEqual([s.folgen(), s.gespeichert], [[folge], [`Arbeit ${folge}`]], `${name} über ${ueber}`);
    assert.equal(s.zeile(name).hasAttribute("selected"), true);
    assert.deepEqual([s.marken(), s.takte.size, s.lauscher()], [[], 0, "000"]);
  }
});

test("Regeln ziehen: im zweiten Konto zählt die Stelle im eigenen Konto; über einem fremden Konto gibt es kein Ziel", () => {
  const s = seite({ Arbeit: "AB", Privat: "CDE" });
  s.nimm("E");
  s.zieheUeber("C", false);
  s.los();
  assert.deepEqual([s.folgen(), s.gespeichert], [["AB", "ECD"], ["Privat ECD"]]);
  s.nimm("E");
  s.zieheUeber("D", true);
  s.zieheUeber("A", false); // vom gültigen Ziel weiter ins fremde Konto
  assert.deepEqual(s.marken(), []);
  s.los();
  assert.deepEqual([s.folgen(), s.gespeichert.length], [["AB", "ECD"], 1]);
});

test("Regeln ziehen: Escape, neben der Liste, am eigenen Platz oder unter 4 px ändert und speichert nichts", () => {
  const s = seite({ Arbeit: "ABC" });
  s.nimm("A");
  s.zieheUeber("C", true);
  const esc = s.liste.feuere("keydown", { key: "Escape" });
  assert.equal(esc.defaultPrevented && esc.gestoppt, true, "Escape schließt nicht zugleich etwas anderes");
  s.los();
  s.nimm("A");
  s.zieheUeber("C", true);
  s.zieheUeber("C", true, 300);
  s.los();
  for (const [ueber, unten] of [["B", false], ["B", true], ["A", true], ["C", false]]) {
    s.nimm("B");
    s.zieheUeber(ueber, unten);
    assert.deepEqual(s.marken(), []);
    s.los();
  }
  const y = s.nimm("A");
  s.liste.feuere("mousemove", { clientX: 50, clientY: y + 3 });
  assert.equal(s.zeile("A").hasAttribute("mc-dragging"), false);
  s.los();
  assert.deepEqual([s.folgen(), s.gespeichert, s.takte.size, s.lauscher()], [["ABC"], [], 0, "000"]);
});

test("Regeln ziehen: Häkchen und rechte Maustaste beginnen kein Ziehen", () => {
  const s = seite({ Arbeit: "AB" });
  s.zeile("A").querySelector("input").feuere("mousedown", { button: 0, clientY: 10 });
  s.waehle("A");
  assert.deepEqual([s.takte.size, s.lauscher()], [0, "000"]);
});

// Scheitert das Speichern, gälte nach dem Neustart wieder die alte Datei: die entfernte oder ausgeschaltete Regel
// verschiebt und löscht wieder Mails. Die Änderung wird deshalb zurückgenommen und der Nutzer erfährt es
const ZURUECK = /couldn’t be saved.*undone/;
for (const [was, tu, erfolg, gewaehlt] of [
  ["Ausschalten", s => s.haken("B", false), "AB-C", ""],
  ["Entfernen", s => { s.waehle("B"); s.klick("mcRuleRemove"); }, "AC", "B"],
  ["Verschieben nach unten", s => { s.nimm("A"); s.zieheUeber("C", true); s.los(); }, "BCA", "A"],
  ["Verschieben nach oben", s => { s.nimm("C"); s.zieheUeber("A", false); s.los(); }, "CAB", "C"],
]) {
  test(`Regeln, ${was}: scheitert das Speichern, steht alles wieder wie vorher und ein Hinweis nennt es`, () => {
    const gut = seite({ Arbeit: "ABC" }), schlecht = seite({ Arbeit: "ABC" }, { voll: true });
    tu(gut);
    tu(schlecht);
    assert.deepEqual([gut.zeigt(), gut.gilt(), gut.gespeichert.length, gut.hinweise], [erfolg, erfolg, 1, []]);
    assert.deepEqual([schlecht.zeigt(), schlecht.gilt(), schlecht.gespeichert], ["ABC", "ABC", []]);
    assert.equal(schlecht.hinweise.length, 1);
    assert.match(schlecht.hinweise[0], ZURUECK);
    assert.equal(schlecht.gewaehlt(), gewaehlt, "die Auswahl bleibt");
    assert.equal(schlecht.ansage(), "", "kein neuer Platz angesagt");
  });
}

test("Regeln, Einschalten: scheitert das Speichern, bleibt die Regel ausgeschaltet", () => {
  const s = seite({ Arbeit: "AB" });
  s.haken("A", false);
  s.voll = true;
  s.haken("A", true);
  assert.deepEqual([s.zeigt(), s.gilt(), s.hinweise.length], ["A-B", "A-B", 1]);
});

// Während der Rückfrage kann die Regel anderswo verschwinden (Thunderbirds Fenster „Nachrichtenfilter“, neu geladene Liste)
test("Regeln, Entfernen: ist die Regel schon weg und scheitert das Speichern, wird sie nicht an Stelle -1 eingesetzt", () => {
  const s = seite({ Arbeit: "ABC" }, { voll: true });
  s.beimFragen = ([l]) => l.filter.splice(1, 1);
  s.waehle("B");
  s.klick("mcRuleRemove");
  assert.deepEqual([s.abstuerze, s.zeigt(), s.gilt(), s.gewaehlt(), s.hinweise.length], [0, "AC", "AC", "", 1]);
});

// Anlegen und Bearbeiten: Der Editor hat die Regel schon eingetragen, sie gilt bis zum Beenden. Die Eingaben bleiben,
// der Hinweis nennt die Regel; erneutes Bearbeiten mit OK speichert sie
test("Regeln, Anlegen und Bearbeiten: scheitert das Speichern, bleibt die Regel stehen, der Hinweis nennt sie, ein zweiter Versuch speichert", () => {
  const s = seite({ Arbeit: "AB" }, { voll: true });
  s.editor = args => {
    args.newFilter = { filterName: "N", enabled: true };
    args.filterList.insertFilterAt(args.filterPosition, args.newFilter);
    args.refresh = true;
  };
  s.klick("mcRuleAdd");
  assert.deepEqual([s.zeigt(), s.gilt(), s.gewaehlt(), s.gespeichert, s.hinweise.length], ["ABN", "ABN", "N", [], 1]);
  assert.match(s.hinweise[0], /“N” couldn’t be saved.*until you quit/);
  // wie Thunderbirds Editor: ändert die Regel selbst und gibt sie als newFilter zurück
  s.editor = args => {
    args.filter.filterName = "M";
    args.newFilter = args.filter;
    args.refresh = true;
  };
  s.klick("mcRuleEdit");
  assert.deepEqual([s.zeigt(), s.gespeichert, s.hinweise.length], ["ABM", [], 2]);
  assert.match(s.hinweise[1], /“M” couldn’t be saved/);
  s.voll = false;
  s.klick("mcRuleEdit");
  assert.deepEqual([s.zeigt(), s.gespeichert, s.hinweise.length], ["ABM", ["Arbeit ABM"], 2]);
});
