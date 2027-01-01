// Netzzugriffe gegen den Datenschutztext (store/privacy-en.md): Was geht an wen, und steht es dort? Abweichungen sind
// bekannte Fehler. Alle Abrufe und DNS-Fragen sind Attrappen, Domains und Adressen erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const TEXT = readFileSync(new URL("../../store/privacy-en.md", import.meta.url), "utf8");
const punkt = n => TEXT.split("\n").find(z => z.startsWith(`${n}. `));

const SCHALTER = "extensions.mailcards.contactPhotos";
const WETTER = "extensions.mailcards.weather";
const ORT = "extensions.mailcards.weatherPlace";

// Absenderbild mit echtem Weg (_resolve → domainLogo → bimi → siteIcon); seiten: Adresse → Antwort
function absender({ seiten = {}, bimi = [], beiAbruf = () => {} } = {}) {
  const x = lade();
  const gefragt = [];
  x.context.DNS = { txt: async name => { gefragt.push(`dns:${name}`); beiAbruf(x, name); return bimi; } };
  x.context.fetchWithTimeout = async (win, url, opt = {}) => {
    gefragt.push(url);
    beiAbruf(x, url);
    const s = seiten[url];
    return { ok: !!s, url, headers: { get: () => s?.typ || "text/html" }, text: async () => s?.text || "",
      arrayBuffer: async () => new Uint8Array(s?.laenge || 0).buffer, opt };
  };
  x.context.Services.io.newURI = basis => ({ resolve: rel => new URL(rel, basis).href });
  x.context.Services.eTLD.getBaseDomainFromHost = () => { throw new Error("eigene Liste"); };
  const speicher = new Map();
  const r = Object.assign(Object.create(x.AvatarResolver.prototype), {
    cache: { loaded: Promise.resolve(), get: k => speicher.get(k), set: (k, v) => speicher.set(k, v) },
    domainPending: new Map(),
    getWindow: () => ({ btoa: b => Buffer.from(b, "latin1").toString("base64") }),
    fromAddressBook: async () => null,
    normalize: async s => s,
  });
  x.prefs.set(SCHALTER, true);
  return { x, gefragt, frage: (mail, hinweis) => r._resolve(mail, hinweis) };
}
const wirte = gefragt => [...new Set(gefragt.map(g => g.startsWith("dns:") ? g.slice(4) : new URL(g).hostname))];

// --- 1. Absenderbilder ---
test("Datenschutz, Absenderbild: weder Name vor dem @ noch Unterdomain noch Anzeigename gehen hinaus, nur die Hauptdomain", async () => {
  const a = absender();
  await a.frage("vorname.nachname@kennung77.post.firma.at", { name: "Firma Geheim", messageId: "<abc@kennung77.post.firma.at>" });
  assert.deepEqual(wirte(a.gefragt).sort(), ["default._bimi.firma.at", "firma.at", "www.firma.at"]);
  assert.ok(!/vorname|nachname|kennung77|post|geheim|abc/i.test(a.gefragt.join(" ")), a.gefragt.join(" "));
});

test("Datenschutz, Absenderbild: kein Zugriff bei Freemail, abgeschalteten Kontaktbildern oder nur lokaler Suche (Werbung)", async () => {
  const a = absender();
  await a.frage("dora@gmail.com");
  await a.frage("dora@firma.at", { localOnly: true, name: "Marke", messageId: "<1@marke.at>" });
  a.x.prefs.set(SCHALTER, false);
  await a.frage("dora@firma.at", { name: "Marke", messageId: "<1@marke.at>" });
  assert.deepEqual(a.gefragt, []);
});

test("Datenschutz, Absenderbild: fremde Message-ID nur, wenn ihr Name im Absender steht; auch dort nur die Hauptdomain", async () => {
  const fremd = absender();
  await fremd.frage("neu@firma.at", { name: "Firma", messageId: "<1@versand.at>" });
  assert.ok(!fremd.gefragt.join(" ").includes("versand"));
  const marke = absender();
  await marke.frage("neu@firma.at", { name: "Marke", messageId: "<geheim@kennung77.marke.at>" });
  assert.ok(wirte(marke.gefragt).includes("www.marke.at"), "Weg über die Message-ID benutzt");
  assert.ok(!/geheim|kennung77/.test(marke.gefragt.join(" ")));
});

bekannterFehler("Datenschutztext: Absenderbild fragt auch die Domain aus der Message-ID, der Text nennt nur die Domain des Absenders", async () => {
  const a = absender();
  await a.frage("neu@firma.at", { name: "Marke", messageId: "<1@marke.at>" });
  assert.ok(!wirte(a.gefragt).some(h => h.endsWith("marke.at")) || /message[- ]id/i.test(punkt(1)), "Message-ID-Domain gefragt, im Text nicht genannt");
});

bekannterFehler("Datenschutztext: Logos werden auch von fremden Servern geladen, die die Website oder der BIMI-Eintrag nennt; der Text nennt nur die Website des Absenders und Umleitungen", async () => {
  const seite = absender({ seiten: {
    "https://www.firma.at/": { text: '<head><link rel="icon" href="https://bilder.dritte.at/i.png"></head>' },
  } });
  await seite.frage("neu@firma.at");
  const eintrag = absender({ bimi: [{ strings: ["v=BIMI1; l=https://bilder.dritte.at/l.svg"] }] });
  await eintrag.frage("neu@firma.at");
  const fremd = [seite, eintrag].some(a => wirte(a.gefragt).includes("bilder.dritte.at"));
  assert.ok(!fremd || /(other|another|third[- ]party) (server|host)|content delivery|CDN/i.test(punkt(1)), "fremder Server gefragt, im Text nicht genannt");
});

bekannterFehler("Absenderbild: Kontaktbilder während der Suche abgeschaltet, trotzdem folgen weitere Anfragen an die Website", async () => {
  const a = absender({ beiAbruf: (x, was) => { if (was.startsWith("default._bimi")) x.prefs.set(SCHALTER, false); } });
  await a.frage("neu@firma.at");
  assert.deepEqual(a.gefragt, ["dns:default._bimi.firma.at"], "Anfragen nach dem Abschalten");
});

// --- private Rechner ---
function mitAdressen() {
  const x = lade();
  x.context.Services.io.newURI = url => {
    const u = new URL(url);
    return { scheme: u.protocol.slice(0, -1), host: u.hostname, port: u.port ? Number(u.port) : -1 };
  };
  return x;
}

test("Datenschutz: Namen und IP-Adressen im eigenen Netz werden nie angefragt", () => {
  const { isPublicHttps: p } = mitAdressen();
  for (const h of ["localhost", "a.localhost", "nas.local", "nas.lan", "nas.home", "nas.internal", "nas", "192.168.1.5", "8.8.8.8", "2130706433", "0x7f.1", "[::1]", "[fd12::1]"]) {
    assert.equal(p(`https://${h}/logo.png`), false, h);
  }
});

bekannterFehler("Netzabruf: Namen im eigenen Netz mit Punkt am Ende („nas.local.“) gelten als öffentlich", () => {
  const { isPublicHttps: p } = mitAdressen();
  assert.deepEqual(["nas.local.", "nas.lan.", "a.localhost."].filter(h => p(`https://${h}/logo.png`)), []);
});

bekannterFehler("Netzabruf: „home.arpa“ (Heimnetz nach RFC 8375) gilt als öffentlich", () => {
  assert.equal(mitAdressen().isPublicHttps("https://nas.home.arpa/logo.png"), false);
});

// --- 2. Kontaktfotos ---
bekannterFehler("Datenschutztext: Kontaktfotos kommen auch von Servern im eigenen Netz, der Text sagt nur öffentliches Internet", async () => {
  const x = lade();
  let erlaubt = false;
  x.prefs.set(SCHALTER, true);
  x.MacPhotos.lookup = () => null;
  x.context.MailServices.ab = { cardForEmailAddress: () => ({ photoURL: "https://foto.firma.at:8443/d.jpg", emailAddresses: [] }) };
  x.context.fetchWithTimeout = async (win, url, opt) => { erlaubt = !!opt?.eigenesNetz; throw new Error("kein Netz"); };
  await x.AvatarResolver.prototype.fromAddressBook.call({ getWindow: () => ({}) }, "dora@firma.at");
  assert.ok(!erlaubt || !/only secure https addresses on the public internet/.test(punkt(2)), "eigenes Netz erlaubt, Text sagt öffentlich");
});

// --- 4. Wetter ---
function wetter({ zustand = {}, ort = "", an = true, treffer = [], beiAbruf = () => {}, ortung = { lat: 48.208174, lon: 16.373819 } } = {}) {
  const x = lade();
  const W = x.Weather, adressen = [];
  let st = zustand;
  x.prefs.set(WETTER, an);
  x.prefs.set(ORT, ort);
  x.context.Services.wm.getMostRecentWindow = () => ({});
  Object.assign(W, { state: () => st, save: s => { st = s; }, show: () => {}, locate: async () => ortung });
  x.context.fetchWithTimeout = async (win, url) => {
    adressen.push(new URL(url));
    beiAbruf(x, url);
    const body = url.includes("geocoding-api") ? { results: treffer }
      : { current: { weather_code: 0, is_day: 1, temperature_2m: 5 }, timezone: "Europe/Vienna" };
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
  return { x, W, adressen, spaeter: () => { st = { ...st, time: 1 }; } };
}
const WIEN = [{ name: "Wien", country: "Österreich", latitude: 48.208174, longitude: 16.373819 }];
const suchen = w => w.adressen.filter(u => u.hostname == "geocoding-api.open-meteo.com");

test("Datenschutz, Wetter: ausgeschaltet kein Zugriff, auch nicht mit gespeichertem Ort", async () => {
  const w = wetter({ an: false, ort: "Wien", treffer: WIEN });
  await w.W.refresh();
  await w.W.refresh(true);
  assert.equal(w.adressen.length, 0);
});

test("Datenschutz, Wetter: vom Standort gehen nur auf zwei Stellen gerundete Koordinaten an api.open-meteo.com, sonst nichts", async () => {
  const w = wetter();
  await w.W.refresh(true);
  assert.equal(w.adressen.length, 1);
  const u = w.adressen[0];
  assert.equal(u.hostname, "api.open-meteo.com");
  assert.deepEqual(Object.fromEntries(u.searchParams), { latitude: "48.21", longitude: "16.37",
    current: "weather_code,is_day,temperature_2m", timezone: "auto" });
});

test("Datenschutz, Wetter: während der Ortssuche ausgeschaltet – kein Wetterabruf mehr", async () => {
  const w = wetter({ ort: "Wien", treffer: WIEN, beiAbruf: x => x.prefs.set(WETTER, false) });
  await w.W.refresh(true);
  assert.deepEqual(w.adressen.map(u => u.hostname), ["geocoding-api.open-meteo.com"]);
});

test("Datenschutz, Wetter: ein gefundener Ort wird nur einmal gesucht, danach gehen nur Koordinaten hinaus", async () => {
  const w = wetter({ ort: "Wien", treffer: WIEN });
  await w.W.refresh(true);
  w.spaeter();
  await w.W.refresh();
  assert.equal(suchen(w).length, 1);
  assert.equal(w.adressen.length, 3);
});

bekannterFehler("Wetter: ein nicht gefundener Ort geht alle 30 Minuten erneut an die Ortssuche, der Datenschutztext sagt „once“", async () => {
  const w = wetter({ ort: "Musterstraße 5, Nirgendwo" });
  await w.W.refresh(true);
  w.spaeter();
  await w.W.refresh();
  assert.equal(suchen(w).length, 1, "Name mehrmals gesendet");
});

bekannterFehler("Datenschutztext: schon beim Tippen des Orts gehen Teile des Namens an die Ortssuche, der Text sagt „its name is sent once“", async () => {
  const w = wetter({ treffer: WIEN });
  await w.W.search({}, "Wi");
  await w.W.search({}, "Wien");
  assert.ok(suchen(w).length < 2 || /typ(e|ing)/i.test(punkt(4)), "Teilnamen gesendet, im Text nicht genannt");
});
