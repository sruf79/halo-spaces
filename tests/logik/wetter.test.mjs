// Today-Pane-Wetter: Einheit der Temperatur nach der Region des Systems
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { Weather } = lade();

test("Wetter: Fahrenheit in den USA und den übrigen Fahrenheit-Regionen, sonst Celsius", () => {
  for (const l of ["en-US", "es-US", "en", "en-BS", "en-BZ", "en-KY", "es-PR", "en-PW"]) {
    assert.equal(Weather.tempUnit(l), "F", l);
  }
  for (const l of ["de-AT", "de", "en-GB", "en-CA", "fr-FR", "en-AU", "ja-JP", "en-LR", "my-MM", "", "kein gültiges"]) {
    assert.equal(Weather.tempUnit(l), "C", l);
  }
});

test("Wetter: ausdrückliche Wahl im Gebietsschema (-u-mu-) geht der Region vor", () => {
  assert.equal(Weather.tempUnit("en-US-u-mu-celsius"), "C");
  assert.equal(Weather.tempUnit("de-AT-u-mu-fahrenhe"), "F");
  assert.equal(Weather.tempUnit("de-AT-u-ca-gregory-mu-fahrenhe"), "F");
});

test("Wetter: Temperatur gerundet mit Einheit, unter null mit Bindestrich (U+002D), ohne Wert leer", () => {
  assert.equal(Weather.tempText(12.3, "de-AT"), "12 °C");
  assert.equal(Weather.tempText(12.3, "en-US"), "54 °F");
  assert.equal(Weather.tempText(-40, "en-US"), "-40 °F");
  assert.equal(Weather.tempText(-1.2, "de-AT"), "-1 °C");
  assert.equal(Weather.tempText(-0.4, "de-AT"), "0 °C");
  assert.equal(Weather.tempText(0, "en-US"), "32 °F");
  assert.equal(Weather.tempText(null, "en-US"), "");
  assert.equal(Weather.tempText(undefined, "de-AT"), "");
});

test("Wetter: Ort geht der Systemregion vor (en-US-Oberfläche, Ort in Österreich → Celsius), ohne Ort die Region", () => {
  assert.equal(Weather.tempText(12.3, "en-US", "Europe/Vienna"), "12 °C");
  assert.equal(Weather.tempUnit("en-US", "Europe/Vienna"), "C");
  assert.equal(Weather.tempUnit("de-AT", "America/New_York"), "F");
  assert.equal(Weather.tempUnit("de-AT", "America/Indiana/Knox"), "F");
  assert.equal(Weather.tempUnit("de-AT", "Pacific/Honolulu"), "F");
  assert.equal(Weather.tempUnit("en-US", "America/Toronto"), "C");
  assert.equal(Weather.tempUnit("en-US", ""), "F");
  assert.equal(Weather.tempUnit("de-AT", ""), "C");
  assert.equal(Weather.tempUnit("en-US-u-mu-celsius", "America/New_York"), "C");
});

test("Wetter: kurze Temperatur für die Today-Pane – nur Zahl mit Gradzeichen, ohne Wert leer", () => {
  assert.equal(Weather.tempShort(7.2, "de-AT"), "7°");
  assert.equal(Weather.tempShort(-12.4, "de-AT"), "-12°");
  assert.equal(Weather.tempShort(-0.4, "de-AT"), "0°");
  assert.equal(Weather.tempShort(38.9, "en-US"), "102°");
  assert.equal(Weather.tempShort(12.3, "en-US", "Europe/Vienna"), "12°");
  assert.equal(Weather.tempShort(null, "de-AT"), "");
  assert.equal(Weather.tempShort(undefined, "de-AT"), "");
});

// Ortungsfehler mit gespeichertem Standort: Wetter läuft mit den Koordinaten weiter
async function lauf(zustand, { alt = false } = {}) {
  const x = lade();
  const W = x.Weather;
  let gespeichert = zustand;
  let ortungen = 0;
  x.context.Services.wm.getMostRecentWindow = () => ({});
  x.context.Services.prefs.getBoolPref = () => true;
  W.enabled = () => true;
  W.state = () => gespeichert;
  W.save = s => { gespeichert = s; };
  W.show = () => {};
  W.recent = () => [];
  W.locate = async () => { ortungen++; return { error: "unavailable" }; };
  x.context.fetchWithTimeout = async () => ({
    ok: true, status: 200,
    text: async () => JSON.stringify({ current: { weather_code: 0, is_day: 1, temperature_2m: 5 }, timezone: "Europe/Vienna" }),
  });
  await W.refresh(true);
  if (alt) {
    gespeichert = { ...gespeichert, time: 1 }; // 30 Minuten später
  }
  await W.refresh();
  return { st: gespeichert, ortungen };
}

test("Wetter: Ortungsfehler mit gespeicherten Koordinaten, Abruf läuft weiter, Ortung nur einmal", async () => {
  const r = await lauf({ for: "", lat: 48.2, lon: 16.37, locTime: 1, status: "ok", time: 1 });
  assert.equal(r.st.status, "ok");
  assert.equal(r.st.lat, 48.2);
  assert.equal(r.ortungen, 1);
});

test("Wetter: Ortungsfehler ohne Koordinaten bleibt Fehler, kein Wiederholen", async () => {
  const r = await lauf({ for: "", status: "unavailable", time: 1 });
  assert.equal(r.st.status, "unavailable");
  assert.equal(r.ortungen, 1);
});

test("Wetter: überholte Ortung sendet keinen Abruf mehr (neuere Wahl gilt)", async () => {
  const x = lade();
  const W = x.Weather;
  let gespeichert = { for: "", status: "ok", time: 1 };
  const abrufe = [];
  x.context.Services.wm.getMostRecentWindow = () => ({});
  x.context.Services.prefs.getBoolPref = () => true;
  W.enabled = () => true;
  W.state = () => gespeichert;
  W.save = s => { gespeichert = s; };
  W.show = () => {};
  W.recent = () => [];
  let frei;
  let aufruf = 0;
  W.locate = () => {
    aufruf++;
    if (aufruf == 1) {
      return new Promise(r => { frei = r; });
    }
    return Promise.resolve({ lat: 1, lon: 2 });
  };
  x.context.fetchWithTimeout = async (win, url) => {
    abrufe.push(url);
    return { ok: true, status: 200, text: async () => JSON.stringify({ current: { weather_code: 0, is_day: 1, temperature_2m: 5 }, timezone: "Europe/Vienna" }) };
  };
  const alt = W.refresh(true);
  await W.refresh(true);
  frei({ lat: 40, lon: 40 });
  await alt;
  assert.equal(abrufe.length, 1);
  assert.ok(abrufe[0].includes("latitude=1&"));
});

test("Wetter: Ortungsfehler nach Wechsel von einer Stadt, deren Koordinaten gelten nicht als Standort", async () => {
  const r = await lauf({ for: "Wien", lat: 48.2, lon: 16.37, place: "Wien", status: "ok", time: 1 }, { alt: true });
  assert.equal(r.st.status, "unavailable");
  assert.equal(r.st.lat, null);
  assert.equal(r.ortungen, 1);
});

// Abruf scheitert (offline), danach läuft der Takt weiter; prefs wie in Thunderbird, Ortung gezählt
function offline({ stand = {}, ort = "", standort = { lat: 48.2, lon: 16.37 } } = {}) {
  const PRE = "extensions.mailcards.";
  const x = lade({ prefs: { [`${PRE}weather`]: true, [`${PRE}weatherPlace`]: ort, [`${PRE}weatherState`]: JSON.stringify(stand) } });
  const W = x.Weather;
  const r = { W, prefs: x.prefs, ortungen: 0, suchen: 0, netz: false, ORT: `${PRE}weatherPlace`, AN: `${PRE}weather`, beimOrten: null };
  W.enabled = () => x.prefs.get(r.AN);
  x.context.Services.wm.getMostRecentWindow = () => ({});
  W.locate = async () => { r.ortungen++; r.beimOrten?.(); return { ...standort }; };
  W.geocode = async () => { r.suchen++; return { lat: 53.55, lon: 9.99, place: "Hamburg, Germany" }; };
  x.context.log = () => {};
  x.context.fetchWithTimeout = async () => {
    if (!r.netz) {
      throw new Error("network error");
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({ current: { weather_code: 3, is_day: 1, temperature_2m: 9 }, timezone: "Europe/Berlin" }) };
  };
  return r;
}
const WIEN = { for: "Wien", place: "Wien, Austria", lat: 48.2, lon: 16.37, status: "ok", kind: "clear-day", temp: 30, tz: "Europe/Vienna", time: Date.now(),
  recent: [{ label: "Wien", lat: 48.2, lon: 16.37 }] };

test("Wetter: neuer Ort, der Abruf scheitert – nie das Wetter des alten Orts unter dem neuen Namen, danach das richtige", async () => {
  const r = offline({ stand: WIEN, ort: "Wien" });
  await r.W.choose({ label: "Hamburg, Germany", lat: 53.55, lon: 9.99 });
  assert.equal(r.W.status().text, "Locating…");
  await r.W.refresh();
  assert.equal(r.W.state().kind ?? null, null);
  r.netz = true;
  await r.W.refresh();
  assert.equal(r.W.status().text, "Hamburg, Germany · 9 °C, Cloudy");
  assert.deepEqual(JSON.parse(JSON.stringify(r.W.recent().map(p => p.label))), ["Hamburg, Germany", "Wien"]);
});

test("Wetter: derselbe Ort noch einmal gewählt behält sein Wetter, bis das neue da ist", async () => {
  const r = offline({ stand: WIEN, ort: "Wien" });
  await r.W.choose({ label: "Wien", lat: 48.2, lon: 16.37 });
  assert.match(r.W.status().text, /30 °C, Sunny$/);
});

test("Wetter: Standort gefunden, der Abruf scheitert – der Takt ortet nicht noch einmal und holt das Wetter nach", async () => {
  for (const stand of [{}, WIEN]) {
    const r = offline({ stand });
    await r.W.refresh(true);
    assert.equal(r.W.status().text, "Locating…");
    for (let i = 0; i < 3; i++) {
      await r.W.refresh();
    }
    assert.equal(r.ortungen, 1);
    r.netz = true;
    await r.W.refresh();
    assert.deepEqual([r.ortungen, r.W.status().text], [1, "Current Location · 9 °C, Cloudy"]);
  }
});

test("Wetter: Ort nach Namen gefunden, der Abruf scheitert – der Name wird nicht alle fünf Minuten neu gesucht", async () => {
  const r = offline({ ort: "Hamburg" });
  for (let i = 0; i < 3; i++) {
    await r.W.refresh();
  }
  assert.equal(r.suchen, 1);
});

test("Wetter: während der Ortung ausgeschaltet – der gefundene Standort wird nicht gespeichert", async () => {
  const r = offline();
  r.beimOrten = () => r.prefs.set(r.AN, false);
  await r.W.refresh(true);
  assert.equal(r.W.state().lat ?? null, null);
});
