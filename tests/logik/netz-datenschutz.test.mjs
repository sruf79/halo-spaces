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

test("Datenschutz, Absenderbild: Kontaktbilder während der Suche abgeschaltet – keine weitere Anfrage, kein „kein Logo“ gemerkt", async () => {
  let einmal = true;
  const a = absender({ beiAbruf: x => { if (einmal) x.prefs.set(SCHALTER, einmal = false); } });
  await a.frage("neu@firma.at");
  assert.deepEqual(a.gefragt, ["dns:default._bimi.firma.at"], "Anfragen nach dem Abschalten");
  a.x.prefs.set(SCHALTER, true);
  await a.frage("neu@firma.at");
  assert.ok(wirte(a.gefragt).includes("www.firma.at"), "nach dem Einschalten wird neu gesucht");
});

test("Datenschutz, Absenderbild: zwischen zwei Abrufen der Website abgeschaltet – der nächste entfällt", async () => {
  const a = absender({ beiAbruf: (x, was) => { if (was == "https://www.firma.at/") x.prefs.set(SCHALTER, false); } });
  await a.frage("neu@firma.at");
  assert.deepEqual(a.gefragt, ["dns:default._bimi.firma.at", "https://www.firma.at/"]);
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

test("Datenschutz: Namen im eigenen Netz mit Punkt am Ende („nas.local.“) gelten als privat, öffentliche bleiben frei", () => {
  const { isPublicHttps: p } = mitAdressen();
  assert.deepEqual(["nas.local.", "nas.lan.", "a.localhost."].filter(h => p(`https://${h}/logo.png`)), []);
  assert.equal(p("https://www.firma.at./logo.png"), true);
});

test("Datenschutz: „home.arpa“ (Heimnetz nach RFC 8375) gilt als privat", () => {
  const { isPublicHttps: p } = mitAdressen();
  for (const h of ["nas.home.arpa", "home.arpa", "nas.home.arpa."]) {
    assert.equal(p(`https://${h}/logo.png`), false, h);
  }
  assert.equal(p("https://meinhome.arpa/logo.png"), true);
});

// --- Prüfung vor dem Senden: echter fetchWithTimeout, Kanal, DNS und Proxy als Attrappen ---
// adressen: Name → Adressen; umleitung: Ziel, auf das der Kanal nach dem Öffnen umleitet
function kanal({ adressen = {}, proxy = null, umleitung = "", beiDns = () => {} } = {}) {
  const x = mitAdressen(), c = x.context;
  const dns = [], gesendet = [];
  const uri = url => ({ spec: url, asciiHost: new URL(url).hostname });
  c.Components = { isSuccessCode: s => s === 0 };
  c.Cr = { NS_OK: 0, NS_ERROR_ABORT: 1, NS_BINDING_ABORTED: 2 };
  c.Cc = new Proxy({}, { get: () => ({ getService: () => ({ asyncResolve: (u, f, cb) => cb.onProxyAvailable(null, u, proxy, 0) }) }) });
  c.Services.dns = { asyncResolve: (name, typ, flags, info, h) => {
    dns.push(name);
    beiDns(x);
    const liste = [...(adressen[name] || [])];
    const record = { QueryInterface() {}, hasMore: () => liste.length > 0, getNextAddrAsString: () => liste.shift() };
    queueMicrotask(() => h.onLookupComplete(null, liste.length ? record : null, liste.length ? 0 : 0x804b001e));
  } };
  const neu = url => {
    const k = { URI: uri(url), loadFlags: 0, requestSucceeded: true, responseStatus: 200, QueryInterface: () => k,
      setRequestHeader() {}, cancel() {}, getResponseHeader: () => "" };
    k.asyncOpen = h => {
      gesendet.push(url);
      const ende = z => { h.onStartRequest(z); h.onStopRequest(z, 0); };
      if (!umleitung) {
        ende(k);
        return;
      }
      const ziel = neu(umleitung);
      k.notificationCallbacks.asyncOnChannelRedirect(k, ziel, 0, { onRedirectVerifyCallback: s => {
        if (s === 0) {
          gesendet.push(umleitung);
          ende(ziel);
        }
      } });
    };
    return k;
  };
  c.NetUtil = { newChannel: ({ uri: url }) => neu(url) };
  return { x, dns, gesendet, hole: (url, opt) => x.fetchWithTimeout({ TextDecoder }, url, opt) };
}
const LOGO = "https://www.firma.at/i.png";

test("Prüfung vor dem Senden: Name mit privater Adresse – der Kanal wird gar nicht geöffnet, auch bei gemischten Adressen", async () => {
  for (const a of [["192.168.1.5"], ["93.184.216.34", "10.0.0.1"], ["fd12::1"]]) {
    const k = kanal({ adressen: { "www.firma.at": a } });
    await assert.rejects(k.hole(LOGO), /blocked address/);
    assert.deepEqual(k.gesendet, [], a.join());
  }
});

test("Prüfung vor dem Senden: öffentliche Adresse geht hinaus, unbekannter Name nicht", async () => {
  const k = kanal({ adressen: { "www.firma.at": ["93.184.216.34"] } });
  assert.equal((await k.hole(LOGO)).status, 200);
  assert.deepEqual(k.gesendet, [LOGO]);
  const weg = kanal();
  await assert.rejects(weg.hole(LOGO), /network error 0x804b001e/);
  assert.deepEqual(weg.gesendet, []);
});

test("Prüfung vor dem Senden: Umleitung auf einen Namen mit privater Adresse wird nicht verbunden, auf eine öffentliche schon", async () => {
  const ziel = "https://intern.dritte.at/i.png";
  const k = kanal({ adressen: { "www.firma.at": ["93.184.216.34"], "intern.dritte.at": ["10.0.0.1"] }, umleitung: ziel });
  await assert.rejects(k.hole(LOGO), /blocked address/);
  assert.deepEqual(k.gesendet, [LOGO]);
  const frei = kanal({ adressen: { "www.firma.at": ["93.184.216.34"], "intern.dritte.at": ["93.184.216.35"] }, umleitung: ziel });
  assert.equal((await frei.hole(LOGO)).url, ziel);
});

test("Prüfung vor dem Senden: mit Proxy keine eigene DNS-Frage; eigenes Netz und Ein-Klick-Abmeldung bleiben erlaubt", async () => {
  const privat = { "www.firma.at": ["10.0.0.1"] };
  for (const [lage, opt] of [[{ proxy: { type: "socks" } }], [{}, { eigenesNetz: true }], [{}, { nurErgebnis: true }]]) {
    const k = kanal({ adressen: privat, ...lage });
    await k.hole(LOGO, opt);
    assert.deepEqual([k.dns, k.gesendet], [[], [LOGO]]);
  }
});

test("Prüfung vor dem Senden: während der DNS-Frage abgeschaltet – nichts geht hinaus", async () => {
  let an = true;
  const k = kanal({ adressen: { "www.firma.at": ["93.184.216.34"] }, beiDns: () => { an = false; } });
  await assert.rejects(k.hole(LOGO, { allowed: () => an }), /no longer allowed/);
  assert.deepEqual(k.gesendet, []);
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

test("Datenschutz, Wetter: ein nicht gefundener Ort wird nicht von selbst erneut gesucht, erst auf Wunsch oder nach einer Änderung", async () => {
  const w = wetter({ ort: "Musterstraße 5, Nirgendwo" });
  await w.W.refresh(true);
  w.spaeter();
  await w.W.refresh();
  assert.equal(suchen(w).length, 1, "Name mehrmals gesendet");
  await w.W.refresh(true);
  assert.equal(suchen(w).length, 2, "auf Wunsch erneut");
  w.x.prefs.set(ORT, "Anderswo");
  await w.W.refresh();
  assert.equal(suchen(w).length, 3, "neuer Name");
});

test("Datenschutz, Wetter: gleichzeitige Abrufe senden den Namen nur einmal; ein Fehler des Dienstes gilt nicht als „nicht gefunden“", async () => {
  const w = wetter({ ort: "Nirgendwo" });
  await Promise.all([w.W.refresh(true), w.W.refresh(true), w.W.refresh(true)]);
  assert.equal(suchen(w).length, 1);
  const f = wetter({ ort: "Wien" });
  f.x.context.fetchWithTimeout = async () => ({ ok: false, status: 429, text: async () => '{"error":true}' });
  await f.W.refresh(true);
  assert.notEqual(f.W.state().status, "notfound");
});

// Abrufe, die je Dienst scheitern: fehler(url) liefert einen HTTP-Status, wirft (kein Netz) oder gibt nichts zurück
function gestoert(w, fehler) {
  const echt = w.x.context.fetchWithTimeout;
  w.x.context.fetchWithTimeout = async (win, url) => {
    const res = await echt(win, url), status = fehler(url);
    return status ? { ok: false, status, text: async () => '{"error":true}' } : res;
  };
}
const GRAZ = { for: "Graz", lat: 47.07, lon: 15.44, place: "Graz, Österreich", status: "ok", kind: "clear-day", temp: 9, time: 1 };

test("Wetter: HTTP-Fehler der Ortssuche – erst nach 30 Minuten erneut, der alte Ort gilt nicht als „ok“, danach geht es weiter", async () => {
  const w = wetter({ ort: "Wien", treffer: WIEN, zustand: GRAZ });
  let kaputt = true;
  gestoert(w, url => kaputt && url.includes("geocoding-api") ? 429 : 0);
  await w.W.refresh(true);
  const st = w.W.state();
  assert.deepEqual([st.for, st.status, st.kind, st.lat, st.place], ["Wien", "error", null, null, null]);
  assert.notEqual(w.W.status().tone, "ok");
  await w.W.refresh();
  assert.equal(suchen(w).length, 1, "vor Ablauf der 30 Minuten erneut gesendet");
  kaputt = false;
  w.spaeter();
  await w.W.refresh();
  assert.equal(suchen(w).length, 2);
  assert.deepEqual([w.W.state().status, w.W.state().place], ["ok", "Wien, Österreich"]);
});

test("Wetter: Ortssuche ohne Netz – beim nächsten Takt erneut, der alte Ort gilt nicht als „ok“", async () => {
  const w = wetter({ ort: "Wien", treffer: WIEN, zustand: GRAZ });
  let netz = false;
  gestoert(w, () => { if (!netz) throw new Error("kein Netz"); });
  await w.W.refresh(true);
  assert.notEqual(w.W.status().tone, "ok");
  netz = true;
  await w.W.refresh();
  assert.equal(w.W.state().status, "ok");
});

test("Wetter: Ortssuche gescheitert (kein Netz, 429, kein Treffer) – zurück zum bisherigen Ort geht ohne neue Suche nach seinem Namen", async () => {
  const graz = { lat: 47.07, lon: 15.44 };
  const lagen = {
    eingetippt: GRAZ, // nur als aktueller Ort gespeichert
    gewählt: { recent: [{ label: "Graz", ...graz }] }, // nur in der Liste der zuletzt gewählten Orte
  };
  const fehler = { "kein Netz": () => { throw new Error("kein Netz"); }, 429: () => 429, "kein Treffer": () => 0 };
  for (const [lage, zustand] of Object.entries(lagen)) {
    for (const [art, scheitert] of Object.entries(fehler)) {
      const name = `${lage}, ${art}`;
      const w = wetter({ zustand });
      gestoert(w, url => url.includes("geocoding-api") ? scheitert() : 0);
      for (const neu of ["Wien", "Linz"]) { // auch nach zwei Fehlversuchen nacheinander
        w.x.prefs.set(ORT, neu);
        await w.W.refresh(true);
        assert.deepEqual([w.W.state().for, w.W.state().lat, w.W.state().kind], [neu, null, null], name);
      }
      assert.equal(suchen(w).length, 2, name);
      w.x.prefs.set(ORT, "Graz");
      await w.W.refresh(true);
      const st = w.W.state();
      assert.equal(suchen(w).length, 2, `${name}: Name des bisherigen Orts erneut gesendet`);
      assert.deepEqual([st.status, st.for, st.lat, st.lon], ["ok", "Graz", graz.lat, graz.lon], name);
      assert.equal(st.place, lage == "eingetippt" ? "Graz, Österreich" : "Graz", name);
    }
  }
});

test("Datenschutz, Wetter: Ort gefunden, Wetterabruf scheitert – beim nächsten Takt gehen nur die Koordinaten hinaus", async () => {
  const w = wetter({ ort: "Wien", treffer: WIEN, zustand: GRAZ });
  let kaputt = true;
  gestoert(w, url => kaputt && url.includes("//api.") ? 503 : 0);
  await w.W.refresh(true);
  const st = w.W.state();
  assert.deepEqual([st.for, st.lat, st.lon, st.kind], ["Wien", 48.21, 16.37, null], "gerundete Koordinaten gemerkt, kein altes Wetter");
  assert.notEqual(w.W.status().tone, "ok");
  kaputt = false;
  await w.W.refresh();
  assert.equal(suchen(w).length, 1, "Name erneut gesendet");
  assert.deepEqual([w.W.state().status, w.W.state().place], ["ok", "Wien, Österreich"]);
});

test("Wetter: nach „nicht gefunden“ einen Vorschlag gewählt, Wetterabruf scheitert – der nächste Takt holt das Wetter nach", async () => {
  const w = wetter({ ort: "Nirgendwo" });
  await w.W.refresh(true);
  assert.equal(w.W.state().status, "notfound");
  let kaputt = true;
  gestoert(w, () => kaputt ? 503 : 0);
  await w.W.choose({ label: "Wien, Österreich", lat: 48.21, lon: 16.37 });
  w.x.prefs.set(ORT, "Wien, Österreich");
  kaputt = false;
  w.spaeter();
  await w.W.refresh();
  assert.equal(w.W.state().status, "ok");
  assert.equal(suchen(w).length, 1);
});

bekannterFehler("Datenschutztext: schon beim Tippen des Orts gehen Teile des Namens an die Ortssuche, der Text sagt „its name is sent once“", async () => {
  const w = wetter({ treffer: WIEN });
  await w.W.search({}, "Wi");
  await w.W.search({}, "Wien");
  assert.ok(suchen(w).length < 2 || /typ(e|ing)/i.test(punkt(4)), "Teilnamen gesendet, im Text nicht genannt");
});
