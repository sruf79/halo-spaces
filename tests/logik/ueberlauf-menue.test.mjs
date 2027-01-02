// Symbolleiste bei Platzmangel (squeezeToolbar, overflowButton, openOverflowMenu in grundlagen.js) und die Messung je
// Bereich (squeezeSpace in implementation.js, unverändert herausgeschnitten) – mit nachgebauter Leiste
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { el, fenster } from "./minidom.mjs";

const src = readFileSync(fileURLToPath(new URL("../../extension/api/implementation.js", import.meta.url)), "utf8");
const von = src.indexOf("    const squeezeSpace = () => {"), bis = src.indexOf("    this.restorers.push(() => removeOverflowButton(w.document));", von);
assert.ok(von > 0 && bis > von, "squeezeSpace/updateSideEdge nicht gefunden");

const MAIL = ["get-messages", "write-message", "spacer", "reply", "reply-all", "archive", "delete", "move-to", "mark-as", "search-bar"];
const ZU = "mc-squeezed", OV = "mcToolbarOverflow";

// Leiste: jeder Knopf 50 px, „»“ 46 px, Suchfeld 160 px bzw. als Lupe 40 px; liegt ab x = 0 hintereinander
function leiste({ ids = MAIL, breite = 1000, bereich = "mail3PaneTab" } = {}) {
  const { context } = lade();
  const w = fenster();
  const d = w.document;
  d.documentElement.setAttribute("mc-tab", bereich);
  const content = el(d, "ul#unifiedToolbarContent");
  const weite = li => {
    if (li.hidden || li.hasAttribute(ZU)) return 0;
    if (li.id == OV) return 46;
    const id = li.getAttribute("item-id");
    return id == "spacer" ? 0 : id == "search-bar" ? (li.style["--mc-search-lock"] ? 40 : 160) : 50;
  };
  const eintrag = id => {
    const b = el(d, "button", {}, el(d, "span.button-label", {}, `Name ${id}`));
    const li = el(d, "li", { "item-id": id, is: "customizable-element" }, el(d, "div.live-content", {}, b));
    return li;
  };
  const suchtext = { value: "" };
  for (const id of ids) {
    const li = eintrag(id);
    if (id == "search-bar") {
      const feld = el(d, "global-search-bar");
      feld.shadowRoot = { querySelector: () => suchtext };
      li.replaceChildren(feld);
    }
    content.append(li);
  }
  d.body.append(content);
  const tabmail = el(d, "div#tabmail");
  tabmail.currentTabInfo = { mode: { name: bereich } };
  d.body.append(tabmail);
  const s = { breite };
  w.getComputedStyle = e => ({ display: e.versteckt ? "none" : "flex", paddingInlineEnd: "0px", maskImage: e.maske || "none" });
  // Lage aus den Breiten (jeder Aufruf misst neu)
  const lage = e => {
    if (e == content) return { left: 0, right: s.breite, width: s.breite };
    let left = 0;
    for (const li of content.children) {
      if (li == e) break;
      left += weite(li);
    }
    return { left, right: left + weite(e), width: weite(e) };
  };
  context.rectOf = e => (e ? lage(e) : undefined);
  const passt = () => content.children.reduce((n, li) => n + weite(li), 0) <= s.breite;
  const suche = content.querySelector('li[item-id="search-bar"]');
  return {
    context, w, d, content, tabmail, suche, suchtext, s, eintrag,
    li: id => content.querySelector(`li[item-id="${id}"]`),
    rechne(b = s.breite) { s.breite = b; context.squeezeToolbar(d, passt); return this.weg(); },
    weg: () => content.children.filter(li => li.id != OV && li.hasAttribute(ZU)).map(li => li.getAttribute("item-id")),
    lupe: () => content.hasAttribute("mc-search-lupe"),
    pfeil: () => d.getElementById(OV),
    pfeilDa: () => { const p = d.getElementById(OV); return !!p && !p.hidden && !p.hasAttribute(ZU); },
  };
}
const knopf = li => li.querySelector("button");

test("Platzmangel: erst das Suchfeld als Lupe, dann ganze Pillen von rechts unter „»“; mehr Platz bringt sie genau umgekehrt zurück", () => {
  const h = leiste();
  const stufen = [[560, [], false], [559, [], true], [440, [], true], [439, ["mark-as"], true],
    [390, ["move-to", "mark-as"], true], [330, ["archive", "delete", "move-to", "mark-as"], true],
    [200, ["reply", "reply-all", "archive", "delete", "move-to", "mark-as"], true]];
  for (const [b, weg, lupe] of [...stufen, ...[...stufen].reverse()]) {
    assert.deepEqual([h.rechne(b), h.lupe(), h.pfeilDa()], [weg, lupe, weg.length > 0], `${b} px`);
  }
  // „Abrufen“ und „Verfassen“ weichen auch ohne jeden Platz nie
  assert.equal(h.rechne(10).some(id => ["get-messages", "write-message", "search-bar"].includes(id)), false);
});

test("Platzmangel: von Thunderbird selbst ausgeblendete Knöpfe zählen nicht als Pille, ohne weichende Pille kein „»“", () => {
  const h = leiste({ ids: ["new-event", "spacer", "mark-as", "search-bar"] });
  h.li("mark-as").versteckt = true;
  assert.deepEqual([h.rechne(20), h.lupe(), h.pfeilDa()], [[], true, false]);
});

test("Platzmangel: läuft eine Suche, bleibt das Feld offen und die Pillen weichen; in Kalender und Chat wird es trotzdem die Lupe", () => {
  const h = leiste();
  h.suchtext.value = "Rechnung";
  assert.deepEqual([h.rechne(440), h.lupe(), h.suche.hasAttribute("mc-search-open")], [["archive", "delete", "move-to", "mark-as"], false, true]);
  const k = leiste({ bereich: "calendar" });
  k.suchtext.value = "Rechnung";
  assert.deepEqual([k.rechne(440), k.lupe(), k.suche.hasAttribute("mc-search-open")], [[], true, false]);
});

test("Knopf „»“: genau einer, direkt vor dem Suchfeld; nach Umbau der Leiste und Bereichswechsel wieder am Platz", () => {
  const h = leiste();
  h.rechne(400);
  const p = h.pfeil();
  assert.ok(p.nextElementSibling === h.suche);
  p.onTabSwitched();
  p.onTabClosing();
  // Thunderbird blendet beim Wechsel fremde Einträge mit hidden aus, „Anpassen“ stellt die Einträge um
  p.hidden = true;
  h.content.prepend(h.suche);
  h.rechne(400);
  assert.deepEqual([h.pfeil() == p, h.pfeilDa(), p.nextElementSibling == h.suche], [true, true, true]);
  // Leiste neu gebaut: der Knopf entsteht neu
  p.remove();
  h.rechne(400);
  assert.equal(h.d.querySelectorAll(`#${OV}`).length, 1);
  // ohne Suchfeld in diesem Bereich bleibt er stehen, neu angelegt kommt er ans Ende
  h.suche.hidden = true;
  h.content.append(h.eintrag("fremd"));
  h.rechne(300);
  assert.ok(h.pfeil().nextElementSibling === h.suche);
  h.pfeil().remove();
  h.rechne(300);
  assert.equal(h.content.children.at(-1).id, OV);
});

test("Menü „»“: die ausgeblendeten Knöpfe in der Reihenfolge der Leiste mit Name, Symbol und frisch abgefragter Sperre", () => {
  const h = leiste();
  h.rechne(330);
  const getan = [];
  const archiv = knopf(h.li("archive"));
  archiv.disabled = true;
  archiv.onCommandContextChange = () => (archiv.disabled = false);
  knopf(h.li("delete")).onCommandContextChange = () => { throw new Error("nicht bereit"); };
  knopf(h.li("delete")).disabled = true;
  const bild = el(h.d, "img.button-icon");
  bild.maske = "url(archiv.svg)";
  archiv.append(bild);
  archiv.click = () => getan.push("archive");
  h.li("mark-as").hidden = true; // gehört nicht zum Bereich
  h.w.document.createXULElement = n => Object.assign(el(h.d, n), { openPopup: (...a) => getan.push(["auf", a[0] == knopf(h.pfeil()), a[1]]) });
  knopf(h.pfeil()).feuere("click");
  const menu = h.d.getElementById("mcToolbarOverflowMenu");
  assert.deepEqual(menu.children.map(m => [m.getAttribute("mc-item"), m.getAttribute("label"), m.getAttribute("disabled")]),
    [["archive", "Name archive", null], ["delete", "Name delete", "true"], ["move-to", "Name move-to", null]]);
  assert.equal(menu.children[0].style["--mc-ov-icon"], "url(archiv.svg)");
  menu.children[0].feuere("command");
  assert.deepEqual(getan, [["auf", true, "after_end"], "archive"]);
});

test("Menü „»“: ein Knopf mit eigenem Menü öffnet es nach dem Schließen an „»“; Untermenüs schließen das Menü nicht, zweimal Öffnen ergibt eines", () => {
  const h = leiste();
  h.rechne(390);
  const auf = [];
  h.w.document.createXULElement = n => Object.assign(el(h.d, n), { openPopup() {} });
  const ziel = Object.assign(el(h.d, "menupopup#moveMenu"), { openPopup: (...a) => auf.push(a.slice(0, 2)) });
  h.d.body.append(ziel);
  knopf(h.li("move-to")).setAttribute("popup", "moveMenu");
  const p = knopf(h.pfeil());
  p.feuere("click");
  p.feuere("click");
  assert.equal(h.d.querySelectorAll("#mcToolbarOverflowMenu").length, 1);
  const menu = h.d.getElementById("mcToolbarOverflowMenu");
  menu.children[0].feuere("command");
  assert.deepEqual(auf, []);
  h.w.weiter(0);
  assert.deepEqual(auf.map(([, wo]) => wo), ["after_end"]);
  assert.ok(auf[0][0] === p);
  const unter = el(h.d, "menupopup");
  menu.append(unter);
  unter.feuere("popuphiding");
  unter.feuere("popuphidden");
  assert.deepEqual([p.getAttribute("open"), menu.isConnected], ["true", true]);
  menu.feuere("popuphiding");
  menu.feuere("popuphidden");
  assert.deepEqual([p.hasAttribute("open"), menu.isConnected], [false, false]);
});

test("Abschalten: alle Knöpfe wieder da, Suchfeld frei, „»“, Menü und Marken weg", () => {
  const h = leiste();
  h.w.document.createXULElement = n => Object.assign(el(h.d, n), { openPopup() {} });
  h.rechne(200);
  assert.ok(h.content.querySelector("[mc-skip-focus]"));
  knopf(h.pfeil()).feuere("click");
  h.context.removeOverflowButton(h.d);
  assert.deepEqual([h.weg(), h.lupe(), h.suche.style["--mc-search-lock"], h.pfeil(), h.d.getElementById("mcToolbarOverflowMenu")], [[], false, undefined, null, null]);
  assert.deepEqual([h.content.querySelector("[mc-skip-focus]"), h.content.querySelector(".skip-focus"), h.content.zahlHoerer()], [null, null, 0]);
  // ohne Leiste (Fenster schließt): kein Fehler
  h.content.remove();
  h.context.removeOverflowButton(h.d);
});

// Messung beim Bereichswechsel mit den Funktionen des Hauptfensters
function bereichswechsel(opt) {
  const h = leiste(opt);
  const gerufen = [];
  const today = el(h.d, "div#today-pane-panel");
  h.d.body.append(today);
  const update = vm.runInContext(`(function (w, fitMailWindow, updateSideEdgeLayout) {
${src.slice(von, bis)}
    return updateSideEdge;
  })`, h.context)(h.w, m => gerufen.push(m), () => gerufen.push("kante"));
  return { ...h, today, gerufen, update, wechsel(name) { h.tabmail.currentTabInfo = { mode: { name } }; h.d.documentElement.setAttribute("mc-tab", name); update(); } };
}

test("Bereichswechsel: im eigenen Bereich weicht, was nicht passt; im Bereich eines fremden Add-ons kommt alles zurück, danach weicht es wieder", () => {
  const h = bereichswechsel({ breite: 390, bereich: "mailMessageTab" });
  h.update();
  assert.deepEqual([h.weg(), h.lupe()], [["move-to", "mark-as"], true]);
  h.wechsel("fremdesAddon");
  assert.deepEqual([h.weg(), h.lupe(), h.pfeilDa()], [[], false, false]);
  h.wechsel("mailMessageTab");
  assert.deepEqual([h.weg(), h.lupe(), h.pfeilDa()], [["move-to", "mark-as"], true, true]);
  // die Mailansicht misst selbst an der Listenkante: hier bleibt ihr Stand unberührt
  h.s.breite = 1000;
  h.wechsel("mail3PaneTab");
  assert.deepEqual(h.weg(), ["move-to", "mark-as"]);
  assert.deepEqual(h.gerufen.filter(g => g != "kante"), ["mailMessageTab", "fremdesAddon", "mailMessageTab", "mail3PaneTab"]);
});

test("Bereichswechsel: während Bewegungen wird nicht gemessen, nur die Vorberechnung der Today-Pane; schwebende Leiste und wachsendes Suchfeld lassen alles stehen", () => {
  const h = bereichswechsel({ breite: 390, bereich: "tasks" });
  for (const [ziel, name] of [[h.w, "__mcSpacesAnimating"], [h.today, "__mcAnimating"], [h.today, "__mcSliding"], [h.w, "__mcSideFloat"], [h.w, "__mcSearchGliding"]]) {
    ziel[name] = true;
    h.update();
    assert.deepEqual(h.weg(), [], name);
    delete ziel[name];
  }
  assert.equal(h.gerufen.filter(g => g == "kante").length, 3);
  h.today.__mcAnimating = h.today.__mcEdgeNow = true;
  h.update();
  assert.deepEqual(h.weg(), ["move-to", "mark-as"]);
});
