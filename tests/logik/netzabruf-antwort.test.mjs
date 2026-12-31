// Netzabruf über den eigenen Kanal: Größengrenze, Umleitungen, private Gegenstelle; dazu Ortssuche und Zähler
// (erfundene Adressen; der Kanal ist eine Attrappe, nichts geht ins Netz)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function umgebung(ablauf) {
  const l = lade();
  const kanaele = [];
  l.context.Services.io.newURI = adresse => {
    const u = new URL(adresse);
    return { scheme: u.protocol.slice(0, -1), port: u.port ? Number(u.port) : -1, host: u.hostname };
  };
  const kanal = (spec, mehr = {}) => {
    const k = {
      URI: { spec }, loadFlags: 0, requestSucceeded: true, responseStatus: 200, remoteAddress: "203.0.113.5", proxyInfo: null,
      kopf: [], abgebrochen: 0,
      QueryInterface: () => k,
      setRequestHeader: (n, v) => k.kopf.push([n, v]),
      getResponseHeader: n => { if (n !== "content-type") { throw new Error("fehlt"); } return "text/plain"; },
      cancel: () => k.abgebrochen++,
      asyncOpen: h => queueMicrotask(() => ablauf(h, k, kanal)),
      ...mehr,
    };
    kanaele.push(k);
    return k;
  };
  l.context.NetUtil = { newChannel: ({ uri }) => kanal(uri) };
  l.context.Ci = { nsIRequest: { LOAD_ANONYMOUS: 1 } };
  l.context.Cr = { NS_OK: 0, NS_BINDING_ABORTED: 2, NS_ERROR_ABORT: 3 };
  l.context.ChromeUtils.generateQI = () => function () { return this; };
  l.context.Components = { isSuccessCode: s => s === 0 };
  l.context.Cc = { "@mozilla.org/binaryinputstream;1": { createInstance: () => {
    let strom;
    return { setInputStream: s => (strom = s), readArrayBuffer: (n, puffer) => new Uint8Array(puffer).set(Buffer.from(strom)) };
  } } };
  const win = { TextDecoder };
  const liefern = (h, k, ...stuecke) => {
    h.onStartRequest(k);
    for (const s of stuecke) {
      h.onDataAvailable(k, s, 0, s.length);
    }
    h.onStopRequest(k, 0);
  };
  return { ...l, win, kanaele, liefern, hole: (url, o) => l.fetchWithTimeout(win, url, o) };
}

test("Antwort: Stücke zusammengesetzt, ohne Anmeldedaten, fehlende Kopfzeile ist null", async () => {
  const u = umgebung((h, k) => u.liefern(h, k, "Guten ", "Tag"));
  const r = await u.hole("https://muster-firma.at/a", { headers: { Accept: "text/plain" } });
  assert.equal(await r.text(), "Guten Tag");
  assert.equal(r.ok, true);
  assert.equal(r.headers.get("content-type"), "text/plain");
  assert.equal(r.headers.get("x-fehlt"), null);
  assert.equal(u.kanaele[0].loadFlags & 1, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(u.kanaele[0].kopf)), [["Accept", "text/plain"]]);
});

test("Größengrenze: zu lang wird verworfen, mit truncate bleibt der Anfang", async () => {
  const u = umgebung((h, k) => u.liefern(h, k, "abcd", "efgh"));
  await assert.rejects(u.hole("https://muster-firma.at/a", { max: 6 }), /too large/);
  const r = await u.hole("https://muster-firma.at/a", { max: 6, truncate: true });
  assert.equal(await r.text(), "abcdef");
});

test("Private Gegenstelle: abbrechen; hinter einem Proxy wird nicht geprüft; Netzfehler mit Kennzahl", async () => {
  const privat = umgebung((h, k) => { k.remoteAddress = "192.168.0.9"; h.onStartRequest(k); });
  await assert.rejects(privat.hole("https://muster-firma.at/a"), /blocked address/);
  assert.ok(privat.kanaele[0].abgebrochen > 0);
  const proxy = umgebung((h, k) => { k.remoteAddress = "192.168.0.9"; k.proxyInfo = {}; proxy.liefern(h, k, "ok"); });
  assert.equal(await (await proxy.hole("https://muster-firma.at/a")).text(), "ok");
  const fehler = umgebung((h, k) => h.onStopRequest(k, 0x804b000d));
  await assert.rejects(fehler.hole("https://muster-firma.at/a"), /network error 0x804b000d/);
});

function umleitung(ziel) {
  const antworten = [];
  const u = umgebung((h, k, neu) => {
    const nach = neu(ziel);
    k.requestSucceeded = false;
    k.responseStatus = 302;
    k.notificationCallbacks.asyncOnChannelRedirect(k, nach, 0, { onRedirectVerifyCallback: c => antworten.push(c) });
    if (antworten.at(-1) === 0) {
      h.onStopRequest(k, 0); // alter Kanal: zählt nicht
      u.liefern(h, nach, "neu");
    }
  });
  return { ...u, antworten };
}

test("Umleitung: nur auf öffentliche Ziele; ohne Folgen gilt die 3xx-Antwort als Erfolg", async () => {
  const gut = umleitung("https://muster-ziel.at/b");
  const r = await gut.hole("https://muster-firma.at/a");
  assert.equal(await r.text(), "neu");
  assert.equal(r.url, "https://muster-ziel.at/b");
  const innen = umleitung("https://192.168.0.9/b");
  await assert.rejects(innen.hole("https://muster-firma.at/a"), /blocked redirect/);
  assert.deepEqual(innen.antworten, [3]);
  const ohne = umleitung("http://intern/b");
  const s = await ohne.hole("https://muster-firma.at/a", { followRedirects: false });
  assert.equal(s.ok, true);
  assert.equal(s.status, 302);
});

test("Ortssuche: gleiche Namen mit Region, ohne Koordinaten weg, Fehler ergibt leer", async () => {
  const l = lade();
  let url;
  l.context.fetchWithTimeout = async (w, u) => {
    url = u;
    return { text: async () => JSON.stringify({ results: [
      { name: "Ort", country: "Land", latitude: 1, longitude: 2 }, { name: "Ort", country: "Land", admin1: "Nord", latitude: 3, longitude: 4 },
      { name: "Ohne", country: "Land" },
    ] }) };
  };
  const r = await l.Weather.search({}, "  Ort & Co ");
  assert.deepEqual(JSON.parse(JSON.stringify(r)), [{ label: "Ort, Land", lat: 1, lon: 2 }, { label: "Ort, Nord, Land", lat: 3, lon: 4 }]);
  assert.match(url, /language=en&name=Ort%20%26%20Co$/);
  assert.equal((await l.Weather.search({}, "a")).length, 0);
  l.context.fetchWithTimeout = async () => { throw new Error("offline"); };
  assert.equal((await l.Weather.search({}, "Ort")).length, 0);
});

test("Trefferzahl: Gruppenzeilen und Kopien zählen nicht, nie 0 bei Treffern", () => {
  const l = lade();
  l.context.Ci = { nsMsgViewFlagsType: { kGroupBySort: 1 } };
  const P = l.CardEnhancer.prototype;
  const zaehle = (view, kopien = 0) => P.searchHitCount.call({ hiddenCopies: () => kopien }, { gDBView: view });
  assert.equal(zaehle(null), 0);
  assert.equal(zaehle({ numMsgsInView: 5, rowCount: 2 }, 1), 4);
  assert.equal(zaehle({ numMsgsInView: 1, rowCount: 1 }, 1), 1);
  assert.equal(zaehle({ numMsgsInView: 1, rowCount: 4, viewFlags: 1, getFlagsAt: i => (i === 0 ? 0x20000000 : 0) }), 3);
});

test("Kontokennungen eines Ordners: Sammelordner nennt alle Konten, sonst das eigene", () => {
  const l = lade();
  l.context.Ci = { nsMsgFolderFlags: { Virtual: 1 } };
  const f = key => ({ server: { key } });
  l.context.ChromeUtils.importESModule = () => ({ VirtualFolderHelper: { wrapVirtualFolder: () => ({ searchFolders: [f("a"), f("b"), f("a"), null] }) } });
  assert.deepEqual(Array.from(l.statusKopfKonten({ flags: 1, server: { key: "lokal" } })), ["a", "b"]);
  assert.deepEqual(Array.from(l.statusKopfKonten({ flags: 0, server: { key: "c" } })), ["c"]);
  l.context.ChromeUtils.importESModule = () => { throw new Error("weg"); };
  assert.deepEqual(Array.from(l.statusKopfKonten({ flags: 1, server: { key: "d" } })), ["d"]);
  assert.equal(l.statusKopfKonten(null).length, 0);
});
