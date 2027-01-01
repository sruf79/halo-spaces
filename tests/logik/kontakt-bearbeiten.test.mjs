// Adressbuch: Kontakt bearbeiten (hookEditLayout, extension/api/implementation.js, Closure): „Weitere Felder“ und
// „Weitere Namensfelder“. Ausgefülltes und gerade Eingegebenes bleibt sichtbar, auch nach „Fewer fields“ vor dem Speichern;
// an den Feldern selbst ändert sich nichts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const quelle = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
const von = quelle.indexOf("\n    const hookEditLayout = cw => {");
const stueck = quelle.slice(von, quelle.indexOf("\n    };\n", von) + 7);

// Bearbeiten-Ansicht wie in Thunderbird (Gruppen #addr-book-edit-…); entries: gespeicherte vCard-Einträge
function bearbeiten(entries = [], { spaeter = false } = {}) {
  const win = fenster();
  const doc = win.document;
  const feld = (name, attrs = {}, value = "") => Object.assign(el(doc, name, attrs), { value });
  const gruppe = (id, ...kinder) => el(doc, `fieldset#addr-book-edit-${id}`, {}, ...kinder);
  // Präfix, zweiter Vorname, Suffix: leer zeigt Thunderbird nur einen „+“-Knopf
  const teil = id => {
    const t = el(doc, `div#n-list-component-${id}.hasButton`, {}, el(doc, "label"), feld("input", { type: "text" }), el(doc, "button"));
    t.querySelector("label").hidden = t.querySelector("input").hidden = true;
    return t;
  };
  const ve = el(doc, "vcard-edit", {},
    gruppe("n", teil("prefix"), teil("middlename"), teil("suffix"), el(doc, "vcard-nickname", {}, feld("input", { type: "text" }))),
    gruppe("email", feld("input", { type: "email" })),
    gruppe("url", feld("input", { type: "url" })), gruppe("note", feld("textarea")), gruppe("org", feld("input", { type: "text" })),
    gruppe("impp", feld("input", { type: "url" })), gruppe("custom", feld("input", { type: "text" })),
    gruppe("tz", feld("select")),
    gruppe("bday-anniversary", feld("select.vcard-type-selection", {}, "bday"), feld("select#month"), feld("select#day"), feld("input#year", { type: "number" })));
  ve.vCardProperties = { entries };
  doc.body.append(ve);
  class EditCard { updateView() { this.gebaut = (this.gebaut || 0) + 1; return "tb"; } }
  let da = !spaeter, melden;
  win.customElements = { get: () => (da ? EditCard : undefined), whenDefined: () => new Promise(r => (melden = r)) };
  const ab = [];
  const { context } = lade();
  const hook = vm.runInContext(`(function () {${stueck}\nreturn hookEditLayout;})`, context).call({ addWinRestorer: (_w, fn) => ab.push(fn) });
  hook(win);
  const g = id => ve.querySelector(`#addr-book-edit-${id}`);
  return { win, doc, ve, g, ab, hook: () => hook(win), EditCard,
    knopf: () => ve.nextElementSibling, nameKnopf: () => g("n").lastElementChild,
    gefuellt: () => ve.querySelectorAll("fieldset[mc-filled]").map(f => f.id.replace("addr-book-edit-", "")),
    definiert: async () => { da = true; melden(); await new Promise(r => setImmediate(r)); } };
}

test("Kontakt bearbeiten: gespeicherte Angaben sind sichtbar, leere seltene Gruppen nicht, E-Mail nie versteckt", () => {
  const b = bearbeiten([{ name: "note", value: "Notiz" }, { name: "org", value: ["", "Abteilung"] }, { name: "role", value: "" },
    { name: "x-custom3", value: "x" }, { name: "x-custom1", value: "" }, { name: "anniversary", value: "2001-02-03" },
    { name: "url", value: "  " }, { name: "tz", value: "" }, { name: "email", value: "a@example.invalid" }]);
  assert.deepEqual(b.gefuellt().sort(), ["bday-anniversary", "custom", "note", "org"]);
  assert.equal(b.g("email").hasAttribute("mc-optional"), false);
  assert.equal(b.g("url").hasAttribute("mc-optional"), true);
  assert.equal(b.ve.classList.contains("mc-more"), false);
});

test("Kontakt bearbeiten: gerade Getipptes bleibt nach „Fewer fields“ sichtbar und unverändert, Geleertes klappt zu", () => {
  const b = bearbeiten([]);
  assert.deepEqual(b.gefuellt(), []);
  const knopf = b.knopf();
  assert.deepEqual([knopf.textContent, knopf.getAttribute("aria-expanded")], ["More fields", "false"]);
  knopf.feuere("click");
  assert.deepEqual([knopf.textContent, knopf.getAttribute("aria-expanded"), b.ve.classList.contains("mc-more")], ["Fewer fields", "true", true]);
  b.g("note").querySelector("textarea").value = "noch nicht gespeichert";
  b.g("bday-anniversary").querySelector("#year").value = "1980";
  knopf.feuere("click");
  assert.deepEqual(b.gefuellt().sort(), ["bday-anniversary", "note"]);
  assert.equal(b.g("note").querySelector("textarea").value, "noch nicht gespeichert");
  knopf.feuere("click");
  b.g("note").querySelector("textarea").value = " ";
  knopf.feuere("click");
  assert.deepEqual(b.gefuellt(), ["bday-anniversary"]);
});

test("Kontakt bearbeiten: weitere Namensfelder öffnen sich als Felder, ein getippter zweiter Vorname bleibt sichtbar", () => {
  const b = bearbeiten([]);
  const knopf = b.nameKnopf();
  assert.equal(knopf.textContent, "More name fields");
  knopf.feuere("click");
  const mitte = b.ve.querySelector("#n-list-component-middlename");
  assert.deepEqual([mitte.classList.contains("hasButton"), mitte.querySelector("input").hidden, mitte.querySelector("button").hidden], [false, false, true]);
  mitte.querySelector("input").value = "Maria";
  b.ve.querySelector("vcard-nickname input").value = "Mia";
  knopf.feuere("click");
  assert.equal(b.g("n").classList.contains("mc-more"), false);
  assert.deepEqual(["prefix", "middlename", "suffix"].map(t => b.ve.querySelector(`#n-list-component-${t}`).hasAttribute("mc-filled")), [false, true, false]);
  assert.equal(b.ve.querySelector("vcard-nickname").hasAttribute("mc-filled"), true);
  assert.equal(mitte.querySelector("input").value, "Maria");
});

test("Kontakt bearbeiten: der nächste Kontakt beginnt zugeklappt, mit einem einzigen Knopf und seinen eigenen Angaben", () => {
  const b = bearbeiten([{ name: "note", value: "Notiz" }]);
  b.knopf().feuere("click");
  b.ve.vCardProperties = { entries: [{ name: "url", value: "https://example.invalid" }] };
  assert.equal(b.EditCard.prototype.updateView.call(b.ve), "tb");
  assert.equal(b.ve.gebaut, 1);
  assert.deepEqual(b.gefuellt(), ["url"]);
  assert.equal(b.ve.classList.contains("mc-more"), false);
  assert.equal(b.doc.querySelectorAll("body > .mc-more-button").length, 1);
});

test("Kontakt bearbeiten: ohne Kontakt kein Umbau und kein Fehler; zweimal einhängen ändert nichts, Abbau räumt auf", () => {
  const b = bearbeiten([]);
  const mit = b.EditCard.prototype.updateView;
  b.hook();
  assert.equal(b.EditCard.prototype.updateView, mit);
  b.ve.vCardProperties = null;
  assert.equal(mit.call(b.ve), "tb");
  b.ab.forEach(f => f());
  assert.notEqual(b.EditCard.prototype.updateView, mit);
  assert.equal(b.doc.querySelectorAll(".mc-more-button").length, 0);
});

test("Kontakt bearbeiten: ist das Formular noch nicht geladen, wird nach dem Laden eingerichtet", async () => {
  const b = bearbeiten([{ name: "note", value: "Notiz" }], { spaeter: true });
  assert.equal(b.g("note").hasAttribute("mc-optional"), false);
  await b.definiert();
  assert.deepEqual(b.gefuellt(), ["note"]);
});

// Zeitzone und Monat/Tag sind in Thunderbird Auswahllisten (edit/tz.mjs, edit/special-date.mjs); typed() liest nur
// input und textarea. Gespeichert wird die Wahl trotzdem, sie ist bis dahin nur nicht zu sehen
bekannterFehler("Kontakt bearbeiten: eine gerade gewählte Zeitzone bleibt nach „Fewer fields“ sichtbar", () => {
  const b = bearbeiten([]);
  b.knopf().feuere("click");
  b.g("tz").querySelector("select").value = "Europe/Vienna";
  b.knopf().feuere("click");
  assert.deepEqual(b.gefuellt(), ["tz"]);
});

bekannterFehler("Kontakt bearbeiten: ein gerade gewählter Geburtstag ohne Jahr bleibt nach „Fewer fields“ sichtbar", () => {
  const b = bearbeiten([]);
  b.knopf().feuere("click");
  b.g("bday-anniversary").querySelector("#month").value = "5";
  b.g("bday-anniversary").querySelector("#day").value = "4";
  b.knopf().feuere("click");
  assert.deepEqual(b.gefuellt(), ["bday-anniversary"]);
});
