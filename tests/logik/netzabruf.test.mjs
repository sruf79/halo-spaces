// Netzabruf: nur Port 443 und keine private Gegenstelle
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("isPublicHttps: nur Standardport", () => {
  const x = lade();
  // nsIURI-Ersatz: scheme, host, port (-1 ohne Angabe)
  x.context.Services.io.newURI = url => {
    const u = new URL(url);
    return { scheme: u.protocol.slice(0, -1), host: u.hostname, port: u.port ? Number(u.port) : -1 };
  };
  assert.equal(x.isPublicHttps("https://a.example.org/"), true);
  assert.equal(x.isPublicHttps("https://a.example.org:443/"), true);
  assert.equal(x.isPublicHttps("https://a.example.org:8443/"), false);
  assert.equal(x.isPublicHttps("https://a.example.org:80/"), false);
  assert.equal(x.isPublicHttps("http://a.example.org/"), false);
});

test("isPrivateAddress: private Bereiche gesperrt, öffentliche frei", () => {
  const { isPrivateAddress: p } = lade();
  for (const a of ["10.1.2.3", "172.16.0.1", "172.31.255.1", "192.168.1.1", "127.0.0.1", "169.254.1.1", "100.64.0.1", "0.0.0.0",
    "::1", "fc00::1", "fd12::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:7f00:1", "", "kein-text"]) {
    assert.equal(p(a), true, a);
  }
  for (const a of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700::1111", "::ffff:8.8.8.8"]) {
    assert.equal(p(a), false, a);
  }
});

// Kontaktfotos aus dem eigenen Adressbuch (Schalter eigenesNetz): Port und Gegenstelle frei
function mitUri(x) {
  x.context.Services.io.newURI = url => {
    const u = new URL(url);
    return { scheme: u.protocol.slice(0, -1), host: u.hostname, port: u.port ? Number(u.port) : -1 };
  };
}

test("eigenesNetz: Port 8443 frei, nur mit Schalter; http und Namen bleiben gesperrt", () => {
  const x = lade();
  mitUri(x);
  assert.equal(x.isPublicHttps("https://a.example.org:8443/f.jpg", true), true);
  assert.equal(x.isPublicHttps("https://a.example.org:8443/f.jpg"), false);
  assert.equal(x.isPublicHttps("http://a.example.org/f.jpg", true), false);
  assert.equal(x.isPublicHttps("https://nas.lan:8443/f.jpg", true), false);
});

test("eigenesNetz: private Gegenstelle nur mit Schalter zugelassen", () => {
  const { gegenstelleUrteil: g } = lade();
  assert.equal(g("192.168.1.5"), "abbruch");
  assert.equal(g("192.168.1.5", { eigenesNetz: true }), "ok");
  assert.equal(g("8.8.8.8"), "ok");
  assert.equal(g(""), "ok");
});

test("fetchWithTimeout: Port 8443 nur mit eigenesNetz bis zum Kanal", async () => {
  const x = lade();
  mitUri(x);
  x.context.NetUtil = { newChannel: () => { throw new Error("kanal"); } };
  await assert.rejects(x.fetchWithTimeout(null, "https://a.example.org:8443/f.jpg"), /blocked url/);
  await assert.rejects(x.fetchWithTimeout(null, "https://a.example.org:8443/f.jpg", { eigenesNetz: true }), /kanal/);
});

test("nurErgebnis (Ein-Klick-Abmeldung): private Gegenstelle gilt als Ergebnis statt Abbruch", () => {
  const { gegenstelleUrteil: g } = lade();
  assert.equal(g("10.0.0.7", { nurErgebnis: true }), "ergebnis");
  assert.equal(g("10.0.0.7"), "abbruch");
  assert.equal(g("8.8.8.8", { nurErgebnis: true }), "ok");
});
