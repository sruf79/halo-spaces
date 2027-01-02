// Einstellungsseite von halo.spaces als Ganzes (options.js mit sections.js im kleinen DOM): Zeilen aufbauen, Eingaben
// speichern, beim Zurückkehren neu lesen, Ort wählen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fenster, el } from "./minidom.mjs";

const lies = name => readFileSync(new URL(`../../extension/options/${name}`, import.meta.url), "utf8");
const ruhe = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setImmediate(r));
  }
};

const STAND = { mac: true, darkReader: true, calendarEmoji: true, emojiCustom: "", undoSend: 10, fullConversation: true, weather: true, weatherPlace: "",
  weatherRecent: [], weatherStatus: "", fifthSpace: "web", fifthSpaceUrl: "", fifthSpaceAddons: [], locked: {} };

// Seite öffnen; speicher: gemeinsamer Stand (wie das Profil), den mehrere offene Seiten lesen und schreiben
async function seite(speicher, { scheitert = () => false } = {}) {
  const win = fenster({ innerHeight: 800 });
  const d = win.document;
  d.title = "";
  d.body.append(el(d, "main#settings"));
  const create = d.createElement;
  d.createElement = name => {
    const e = create(name);
    Object.defineProperty(e, "tagName", { value: name.toUpperCase() });
    if (name == "select") {
      let i = 0;
      const werte = () => e.children.map(o => o.value);
      Object.defineProperties(e, {
        selectedIndex: { get: () => (i < e.children.length ? i : -1), set: v => (i = v) },
        value: { get: () => werte()[i] ?? "", set: v => (i = werte().indexOf(String(v)) < 0 ? Infinity : werte().indexOf(String(v))) },
      });
    }
    if (["input", "textarea", "option"].includes(name)) {
      e.value = "";
      e.placeholder = "";
      e.checked = false;
    }
    Object.assign(e, { htmlFor: "", disabled: false, tabIndex: 0, spellcheck: true, scrollIntoView() {}, getAnimations: () => [], dispatchEvent: ev => e.feuere(ev.type) });
    return e;
  };
  const aufrufe = [];
  const api = {
    getSettings: async () => structuredClone({ ...speicher }),
    getTranslations: async () => ({ lang: "en", table: {} }),
    getPendingUpdate: async () => null,
    setSetting: async (k, v) => {
      aufrufe.push([k, v]);
      if (scheitert(k, v)) {
        throw new Error("nicht gespeichert");
      }
      return (speicher[k] = v);
    },
    choosePlace: async p => {
      aufrufe.push(["choosePlace", p.label]);
      speicher.weatherPlace = p.label;
    },
    searchPlaces: text => new Promise(fertig => suchen.push({ text, fertig })),
  };
  const suchen = [];
  const code = `${lies("sections.js")}\n${lies("options.js")}\n`;
  new Function("browser", "window", "document", "location", "matchMedia", "setTimeout", "clearTimeout", "setInterval", "coffeeButton", "thanksPayButtons", "Event", code)(
    { mailCards: api }, win, d, { search: "", hash: "" }, () => ({ matches: true }), win.setTimeout, win.clearTimeout, () => 0,
    b => b, () => el(d, "div"), class { constructor(type) { this.type = type; } });
  await ruhe();
  const feld = key => d.getElementById(`s-${key}`);
  const tippe = async (e, text) => {
    d.activeElement = e;
    e.value = text;
    e.feuere("input");
    await ruhe();
  };
  const zurueck = async () => {
    win.rufe({ type: "focus", target: win }, false);
    await ruhe();
  };
  return { win, d, aufrufe, suchen, feld, tippe, zurueck };
}

test("Seite: jede Option steht da und zeigt ihren Wert; Gesperrtes ist ausgegraut", async () => {
  const s = await seite({ ...STAND, undoSend: 20, locked: { undoSend: true } });
  assert.equal(s.feld("undoSend").value, "20");
  assert.equal(s.feld("undoSend").disabled, true);
  assert.equal(s.feld("fullConversation").checked, true);
  assert.equal(s.feld("fullConversation").disabled, false);
});

test("Eigene Wörter: gesperrt (Richtlinie) ist auch das Textfeld ausgegraut", async () => {
  const s = await seite({ ...STAND, emojiCustom: "Chor = 🎶", locked: { emojiCustom: true } });
  assert.equal(s.feld("emojiCustom").disabled, true);
});

test("Eigene Wörter: in einer zweiten Seite ergänzt, geht beim Weitertippen in der ersten nichts davon verloren", async () => {
  const speicher = { ...STAND, emojiCustom: "Chor = 🎶" };
  const a = await seite(speicher), b = await seite(speicher);
  await a.tippe(a.feld("emojiCustom"), "Chor = 🎶\nKurs = 📖");
  await b.zurueck();
  await b.tippe(b.feld("emojiCustom"), `${b.feld("emojiCustom").value}\nZahnarzt = 🦷`);
  // zurück in der ersten Seite, der Fokus steht dort noch im Textfeld
  await a.zurueck();
  await a.tippe(a.feld("emojiCustom"), `${a.feld("emojiCustom").value}\nLauf = 🏃`);
  assert.equal(speicher.emojiCustom, "Chor = 🎶\nKurs = 📖\nZahnarzt = 🦷\nLauf = 🏃");
});

test("Eigene Wörter: nicht Gespeichertes bleibt beim Zurückkehren stehen", async () => {
  const speicher = { ...STAND, emojiCustom: "Chor = 🎶" };
  const s = await seite(speicher, { scheitert: k => k == "emojiCustom" });
  await s.tippe(s.feld("emojiCustom"), "Chor = 🎶\nKurs = 📖");
  await s.zurueck();
  assert.equal(s.feld("emojiCustom").value, "Chor = 🎶\nKurs = 📖");
  assert.equal(speicher.emojiCustom, "Chor = 🎶");
});

test("Eigene Wörter: ein vor dem Tippen gelesener Stand nimmt das Getippte nicht zurück", async () => {
  const speicher = { ...STAND, emojiCustom: "Chor = 🎶" };
  const s = await seite(speicher);
  const warten = s.zurueck(); // liest den alten Stand, im selben Augenblick wird getippt
  await Promise.all([warten, s.tippe(s.feld("emojiCustom"), "Chor = 🎶\nKurs = 📖")]);
  assert.equal(s.feld("emojiCustom").value, "Chor = 🎶\nKurs = 📖");
  assert.equal(speicher.emojiCustom, "Chor = 🎶\nKurs = 📖");
});

test("Zurückkehren: ein anderswo umgelegter Schalter und eine andere Auswahl werden neu gelesen", async () => {
  const speicher = { ...STAND };
  const s = await seite(speicher);
  Object.assign(speicher, { fullConversation: false, undoSend: 30 });
  await s.zurueck();
  assert.equal(s.feld("fullConversation").checked, false);
  assert.equal(s.feld("undoSend").value, "30");
  assert.equal(s.d.getElementById("row-conversationNewestFirst").hidden, true); // hängt am ersten Schalter
});

test("Ort: ein früher gewählter gilt beim Wählen sofort, „Current Location“ löscht ihn", async () => {
  const speicher = { ...STAND, weatherPlace: "Wien", weatherRecent: [{ label: "Wien", lat: 48.2, lon: 16.4 }, { label: "Graz", lat: 47, lon: 15.4 }] };
  const s = await seite(speicher);
  const menue = s.feld("weatherPlace");
  assert.equal(menue.value, "r0");
  menue.value = "r1";
  menue.feuere("change");
  await ruhe();
  assert.equal(speicher.weatherPlace, "Graz");
  menue.value = "current";
  menue.feuere("change");
  await ruhe();
  assert.equal(speicher.weatherPlace, "");
});

test("Ort: „Choose City…“ öffnet die Suche, Esc kehrt zum vorigen Ort zurück, ein Treffer wird übernommen", async () => {
  const speicher = { ...STAND, weatherPlace: "Wien", weatherRecent: [{ label: "Wien", lat: 48.2, lon: 16.4 }] };
  const s = await seite(speicher);
  const menue = s.feld("weatherPlace"), suche = s.d.querySelector("input.place");
  const waehle = () => {
    menue.value = "choose";
    menue.feuere("change");
  };
  waehle();
  assert.equal(suche.hidden, false);
  suche.feuere("keydown", { key: "Escape", stopImmediatePropagation() {} });
  assert.equal(suche.hidden, true);
  assert.equal(menue.value, "r0");
  assert.deepEqual(s.aufrufe, []);
  waehle();
  await s.tippe(suche, "Graz");
  s.win.weiter(250);
  s.suchen[0].fertig([{ label: "Graz, Steiermark", lat: 47, lon: 15.4 }]);
  await ruhe();
  s.d.querySelector(".suggest button").feuere("click");
  await ruhe();
  assert.equal(speicher.weatherPlace, "Graz, Steiermark");
});

test("Ort: nach dem Löschen des Getippten klappen späte Treffer nicht mehr auf", async () => {
  const s = await seite({ ...STAND });
  const suche = s.d.querySelector("input.place"), liste = s.d.querySelector(".suggest");
  await s.tippe(suche, "Graz");
  s.win.weiter(250);
  await s.tippe(suche, "");
  s.suchen[0].fertig([{ label: "Graz", lat: 47, lon: 15.4 }]);
  await ruhe();
  assert.equal(liste.hidden, true);
});
