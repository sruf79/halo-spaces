// Kontaktbilder aus dem Netz: BIMI-Eintrag und Website-Symbol (erfundene Domains, Abruf durch Attrappen ersetzt)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function umgebung(seiten) {
  const l = lade();
  const gefragt = [];
  l.context.fetchWithTimeout = async (win, url) => {
    gefragt.push(url);
    const s = seiten[url];
    if (!s) {
      return { ok: false, url, headers: { get: () => "" }, text: async () => "", arrayBuffer: async () => new ArrayBuffer(0) };
    }
    return {
      ok: true,
      url: s.url || url,
      headers: { get: () => s.typ || "text/html" },
      text: async () => s.text || "",
      arrayBuffer: async () => new Uint8Array(s.laenge || 0).buffer,
    };
  };
  l.context.Services.io.newURI = base => ({ resolve: rel => new URL(rel, base).href });
  const win = { btoa: b => Buffer.from(b, "latin1").toString("base64") };
  return { ...l, gefragt, win };
}

const bild = laenge => ({ typ: "image/png; x=1", laenge });

test("Website-Symbol: das Apple-Touch-Symbol aus dem Kopf der Seite geht vor", async () => {
  const u = umgebung({
    "https://www.firma.example/": { text: '<head><link rel="icon" href="/klein.png" sizes="16x16"><link rel="apple-touch-icon" href="/a.png"></head>' },
    "https://www.firma.example/a.png": bild(200),
  });
  const r = await u.AvatarResolver.prototype.siteIcon.call({}, u.win, "firma.example");
  assert.equal(r.source, "Website");
  assert.equal(r.small, true, "Adresse ohne apple-touch-icon und unter 6000 Bytes gilt als klein");
  assert.ok(r.src.startsWith("data:image/png;base64,"));
  assert.deepEqual(u.gefragt, ["https://www.firma.example/", "https://www.firma.example/a.png"]);
});

test("Website-Symbol: ohne Verweise kommen die Symbole aus dem Web-App-Manifest", async () => {
  const u = umgebung({
    "https://www.firma.example/": { text: '<head></head><body><link rel="manifest" href="/m.json"></body>' },
    "https://www.firma.example/m.json": { text: '{"icons":[{"src":"/i/192.png","sizes":"192x192"}]}' },
    "https://www.firma.example/i/192.png": bild(9000),
  });
  const r = await u.AvatarResolver.prototype.siteIcon.call({}, u.win, "firma.example");
  assert.equal(r.small, false);
  assert.equal(u.gefragt.at(-1), "https://www.firma.example/i/192.png");
});

test("Website-Symbol: nach Weiterleitung auch dort suchen; zu kleine Dateien und Nicht-Bilder zählen nicht", async () => {
  const u = umgebung({
    "https://www.firma.example/": { url: "https://neu.example/", text: "<head></head>" },
    "https://neu.example/apple-touch-icon.png": bild(50),
    "https://neu.example/favicon.ico": { typ: "text/html", laenge: 500 },
    "https://www.firma.example/favicon.ico": bild(300),
  });
  const r = await u.AvatarResolver.prototype.siteIcon.call({}, u.win, "firma.example");
  assert.equal(r.source, "Website");
  assert.ok(u.gefragt.includes("https://neu.example/apple-touch-icon.png"));
  assert.equal(u.gefragt.at(-1), "https://www.firma.example/favicon.ico");
});

test("Website-Symbol: nichts gefunden ergibt null, jede Adresse nur einmal", async () => {
  const u = umgebung({});
  assert.equal(await u.AvatarResolver.prototype.siteIcon.call({}, u.win, "firma.example"), null);
  assert.equal(new Set(u.gefragt).size, u.gefragt.length);
});

test("BIMI: nur https, nur SVG, nur Einträge mit v=BIMI1", async () => {
  const u = umgebung({
    "https://firma.example/kein.svg": { text: "<html>nein</html>" },
    "https://firma.example/logo.svg": { text: '<svg viewBox="0 0 1 1"></svg>' },
  });
  u.context.DNS = {
    txt: async name => {
      assert.equal(name, "default._bimi.firma.example");
      return [
        { strings: ["v=spf1 l=https://firma.example/logo.svg"] },
        { strings: ["v=BIMI1; l=http://firma.example/logo.svg"] },
        { strings: ["v=BIMI1; l=https://firma.example/kein.svg"] },
        { data: "v=BIMI1; l=https://firma.example/logo.svg" },
      ];
    },
  };
  const r = await u.AvatarResolver.prototype.bimi.call({}, u.win, "firma.example");
  assert.equal(r.source, "BIMI");
  assert.ok(r.src.startsWith("data:image/svg+xml;charset=utf-8,%3Csvg"));
  assert.deepEqual(u.gefragt, ["https://firma.example/kein.svg", "https://firma.example/logo.svg"]);
  u.context.DNS = { txt: async () => { throw new Error("kein Netz"); } };
  assert.equal(await u.AvatarResolver.prototype.bimi.call({}, u.win, "firma.example"), null);
});
