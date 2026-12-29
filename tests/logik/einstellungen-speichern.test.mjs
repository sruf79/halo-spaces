// Einstellungsseite: Schalter folgen dem gespeicherten Stand (gesperrte Vorgabe, Fehler)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../extension/options/options.js", import.meta.url), "utf8");
const teil = src.match(/^async function applySetting[\s\S]*?^}\n/m)[0];
const applySetting = new Function(`${teil}\nreturn applySetting;`)();

test("Speichern: liefert setSetting einen anderen Wert, gilt dieser und „gespeichert“ blinkt nicht", async () => {
  const store = { darkReader: false };
  const res = await applySetting(store, async () => false, "darkReader", true);
  assert.equal(res.ok, false);
  assert.equal(res.value, false);
  assert.equal(store.darkReader, false);
});

test("Speichern: Fehler lässt den bisherigen Wert stehen, kein Blinken", async () => {
  const store = { weather: true };
  const res = await applySetting(store, async () => { throw new Error("gesperrt"); }, "weather", false);
  assert.equal(res.ok, false);
  assert.equal(res.value, true);
  assert.equal(store.weather, true);
  assert.ok(res.error);
});

test("Speichern: gelieferter gleicher Wert blinkt und steht im Speicher", async () => {
  const store = { weather: false };
  const res = await applySetting(store, async (k, v) => v, "weather", true);
  assert.equal(res.ok, true);
  assert.equal(store.weather, true);
});

test("Seite: save zeigt den gelieferten Wert, graut Gesperrtes aus, liest beim Fokus neu", () => {
  assert.match(src, /const save = saveRow\(row, badge, \(\) => control\)/);
  assert.match(src, /= urlField\(row, id, save\)/);
  assert.match(src, /settings\.locked\?\.\[row\.key\][^\n]*control\.disabled = true/);
  assert.match(src, /window\.addEventListener\("focus", syncFromStore\)/);
  const impl = readFileSync(new URL("../../extension/api/implementation.js", import.meta.url), "utf8");
  assert.match(impl, /out\.locked = \{\}/);
  assert.match(impl, /prefIsLocked\(spec\[0\]\)/);
});

// Ablauf am Adressfeld des fünften Bereichs: Tippen, Pause (Speichern läuft), weitertippen
const ablauf = src.match(/^\/\/ Speichern einer Zeile[\s\S]*?^function urlField[\s\S]*?^}\n/m)[0];
const zeige = src.match(/^function showValue[\s\S]*?^}\n/m)[0];
function aufbauZeile(row, antwort) {
  const settings = { [row.key]: row.start };
  const uhren = [];
  const blinken = [];
  const aufrufe = [];
  let freigeben;
  const api = {
    setSetting: (k, v) => {
      aufrufe.push(v);
      return new Promise((ok, nein) => (freigeben = () => antwort(v, ok, nein)));
    },
  };
  const el = (tag, props = {}) => ({ tagName: tag.toUpperCase(), handlers: {}, textContent: "", ...props,
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); } });
  const f = new Function("settings", "api", "el", "t", "flash", "updateDependent", "setTimeout", "clearTimeout", "window",
    `${teil}\n${zeige}\n${ablauf}\nreturn { saveRow, urlField };`);
  const { saveRow, urlField } = f(settings, api, el, s => s, b => blinken.push(b), () => {},
    fn => uhren.push(fn), () => uhren.splice(0), { addEventListener() {} });
  const badge = {};
  let control;
  const save = saveRow(row, badge, () => control);
  return { settings, uhren, blinken, aufrufe, badge, save, el, urlField, setze: c => (control = c), frei: () => freigeben() };
}
const ruhe = () => new Promise(r => setImmediate(r));

test("Adressfeld: Weitertippen während des Speicherns wird nicht überschrieben, gespeichert wird das Getippte, „gespeichert“ blinkt", async () => {
  const row = { key: "fifthSpaceUrl", type: "url", start: "" };
  const s = aufbauZeile(row, (v, ok) => ok(`https://${v}/`));
  const { input, status } = s.urlField(row, "s-fifthSpaceUrl", s.save);
  s.setze(input);
  const tippe = text => { input.value = text; input.handlers.input.forEach(fn => fn()); };
  tippe("app.firma");
  assert.equal(s.uhren.length, 1);
  s.uhren.shift()(); // 0,8 s Pause: Speichern beginnt
  tippe("app.firma.example/x"); // weitertippen, bevor die Antwort da ist
  s.frei();
  await ruhe();
  assert.equal(input.value, "app.firma.example/x", "Feld beim Tippen überschrieben");
  assert.equal(status.textContent, "");
  assert.deepEqual(s.blinken, [s.badge]);
  assert.equal(s.settings.fifthSpaceUrl, "https://app.firma/");
  // nächste Pause speichert genau das Getippte
  s.uhren.pop()();
  s.frei();
  await ruhe();
  assert.deepEqual(s.aufrufe, ["app.firma", "app.firma.example/x"]);
  assert.equal(input.value, "app.firma.example/x");
  assert.equal(s.settings.fifthSpaceUrl, "https://app.firma.example/x/");
  assert.equal(s.blinken.length, 2);
});

test("Adressfeld: ungültige Adresse zeigt den Hinweis, lässt das Feld stehen und blinkt nicht", async () => {
  const row = { key: "fifthSpaceUrl", type: "url", start: "https://alt.example/" };
  const s = aufbauZeile(row, (v, ok, nein) => nein(new Error("not a web address")));
  const { input, status } = s.urlField(row, "s-fifthSpaceUrl", s.save);
  s.setze(input);
  input.value = "kein web";
  input.handlers.input.forEach(fn => fn());
  s.uhren.shift()();
  s.frei();
  await ruhe();
  assert.equal(input.value, "kein web");
  assert.equal(status.textContent, "Not a valid web address");
  assert.deepEqual(s.blinken, []);
  assert.equal(s.settings.fifthSpaceUrl, "https://alt.example/");
});

test("Schalter: gesperrte Vorgabe dreht ihn auf den gespeicherten Stand zurück, kein Blinken; sonst Blinken", async () => {
  const row = { key: "weather", type: undefined, start: false };
  const s = aufbauZeile(row, (v, ok) => ok(false));
  const schalter = { type: "checkbox", checked: true };
  s.setze(schalter);
  const p = s.save(true);
  s.frei();
  await p;
  assert.equal(schalter.checked, false);
  assert.deepEqual(s.blinken, []);
  const t2 = aufbauZeile(row, (v, ok) => ok(v));
  t2.setze(schalter);
  schalter.checked = true;
  const q = t2.save(true);
  t2.frei();
  await q;
  assert.equal(schalter.checked, true);
  assert.deepEqual(t2.blinken, [t2.badge]);
});

test("Seite: gesperrte Schalter, Auswahlen und Felder sind ausgegraut (halbe Deckkraft, ohne Farbangabe je Modus)", () => {
  const css = readFileSync(new URL("../../extension/options/options.css", import.meta.url), "utf8");
  const regel = css.match(/((?:^[^\n{}]*:disabled[^\n{}]*(?:,\n|\s))+)\{([^}]*)\}/m);
  assert.ok(regel, "keine :disabled-Regel in options.css");
  for (const teil of [".switch:disabled", "select:disabled", "input:disabled"]) {
    assert.ok(regel[1].split(/,\s*/).map(s => s.trim()).includes(teil), `${teil} fehlt`);
  }
  assert.match(regel[2], /opacity:\s*0\.5/);
});

test("Fokus: ein Stand, der vor einem begonnenen Speichern gelesen wurde, dreht den Schalter nicht zurück", async () => {
  const sync = src.match(/^async function syncFromStore[\s\S]*?^}\n/m)[0];
  const settings = { weather: false };
  const control = { type: "checkbox", checked: false, isConnected: true };
  const lesen = [];
  const api = { getSettings: () => new Promise(r => lesen.push(r)), setSetting: async (k, v) => v };
  const { saveRow, syncFromStore } = new Function("settings", "api", "controls", "document", "flash", "updateDependent",
    `${teil}\n${zeige}\n${ablauf.replace(/^function urlField[\s\S]*/m, "")}\n${sync}\nreturn { saveRow, syncFromStore };`)(
    settings, api, { weather: control }, { activeElement: null }, () => {}, () => {});
  const veraltet = syncFromStore(); // Fokus kehrt zurück, Lesen läuft
  control.checked = true; // derselbe Klick trifft den Schalter
  await saveRow({ key: "weather" }, {}, () => control)(true);
  lesen.shift()({ weather: false });
  await veraltet;
  assert.equal(control.checked, true, "Schalter vom veralteten Stand zurückgedreht");
  assert.equal(settings.weather, true);
  // ohne Speichern dazwischen gilt das Gelesene weiterhin
  const frisch = syncFromStore();
  lesen.shift()({ weather: false, locked: { weather: true } });
  await frisch;
  assert.equal(control.checked, false);
  assert.equal(control.disabled, true);
});
