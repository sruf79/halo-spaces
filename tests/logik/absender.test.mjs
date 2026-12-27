// Mailliste: Absender ohne Namen zeigt den Firmennamen aus der Domain
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Absender: eigener Name bleibt, sonst Firmenname aus der Domain", () => {
  const { senderLabel } = lade();
  assert.equal(senderLabel("Anna", "a@example.at"), "Anna");
  assert.equal(senderLabel("", "rueckgabe@amazon.de"), "Amazon");
  assert.equal(senderLabel("info@shop.co.uk", ""), "Shop");
  assert.equal(senderLabel("", "x@mail.example.at"), "Example");
});

test("Absender: Freemail und Adressen ohne Domain bleiben Adresse", () => {
  const { senderLabel } = lade();
  assert.equal(senderLabel("", "max@gmail.com"), "max@gmail.com");
  assert.equal(senderLabel("max@gmx.at", ""), "max@gmx.at");
  assert.equal(senderLabel("", "lokal"), "lokal");
});

test("Domain: zweite Ebene (co.uk) ohne Thunderbirds Liste", () => {
  const { orgDomain } = lade();
  assert.equal(orgDomain("mail.example.co.uk"), "example.co.uk");
  assert.equal(orgDomain("A.B.Example.COM."), "example.com");
  assert.equal(orgDomain("x.at"), "x.at");
});

test("Absenderbild: Icons aus dem Web-App-Manifest, größte zuerst, ohne einfarbige Masken", () => {
  const { manifestIcons } = lade();
  const manifest = JSON.stringify({
    name: "Zeitung",
    icons: [
      { src: "https://cdn.example.at/icons/192.png", type: "image/png", sizes: "192x192" },
      { src: "https://cdn.example.at/icons/512.png", type: "image/png", sizes: "512x512" },
      { src: "/maske.png", sizes: "1024x1024", purpose: "monochrome" },
      { src: "/klein.png", sizes: "48x48 96x96" },
      { src: "/logo.svg", sizes: "any" },
      { sizes: "256x256" },
    ],
  });
  assert.deepEqual([...manifestIcons(manifest)], [
    "/logo.svg", "https://cdn.example.at/icons/512.png", "https://cdn.example.at/icons/192.png", "/klein.png",
  ]);
  assert.deepEqual([...manifestIcons("<html>Einwilligung</html>")], []);
  assert.deepEqual([...manifestIcons(JSON.stringify({ name: "ohne Icons" }))], []);
  assert.deepEqual([...manifestIcons("null")], []);
});

test("Absenderbild: „kein Logo“ aus älterer Suche wird neu gesucht", () => {
  const { LogoCache, LOGO_MISS_V } = lade();
  assert.ok(LOGO_MISS_V >= 3);
  const cache = Object.create(LogoCache.prototype);
  cache.entries = {
    "alt.example": { src: null, v: 2, t: Date.now() },
    "neu.example": { src: null, v: LOGO_MISS_V, t: Date.now() },
  };
  assert.equal(cache.get("alt.example"), undefined);
  assert.equal(cache.get("neu.example")?.v, LOGO_MISS_V);
});

// Logo-Speicher mit Attrappen für Zeit, Zeitgeber und Schreiben
function neuerSpeicher(offen) {
  const cache = Object.create(offen.LogoCache.prototype);
  cache.entries = {};
  cache.saveTimer = null;
  cache.lastSave = 0;
  cache.dirty = false;
  cache.uhr = 1_000_000;
  cache.jetzt = () => cache.uhr;
  cache.geplant = [];
  cache.plane = (fn, ms) => {
    cache.geplant.push({ fn, ms });
    return cache.geplant.length;
  };
  cache.schreibungen = 0;
  cache.schreiben = async function () {
    this.dirty = false;
    this.lastSave = this.jetzt();
    cache.schreibungen++;
  };
  return cache;
}

test("Logo-Speicher: 600 Einträge ergeben 500, die am längsten ungenutzten fallen heraus", () => {
  const l = lade();
  const cache = neuerSpeicher(l);
  for (let i = 0; i < 600; i++) {
    cache.uhr += 10;
    cache.set(`d${i}.example`, { src: "data:x", small: false, n: 5 });
  }
  assert.equal(Object.keys(cache.entries).length, l.LOGO_MAX_ANZAHL);
  assert.equal(cache.get("d0.example"), undefined);
  assert.ok(cache.get("d599.example"));
});

test("Logo-Speicher: zu großes Logo wird nicht gemerkt", () => {
  const l = lade();
  const cache = neuerSpeicher(l);
  cache.set("gross.example", { src: "x".repeat(l.LOGO_MAX_BYTES + 1) });
  cache.set("klein.example", { src: "x".repeat(l.LOGO_MAX_BYTES) });
  assert.equal(cache.entries["gross.example"], undefined);
  assert.ok(cache.entries["klein.example"]);
});

test("Logo-Speicher: Abgelaufenes fällt auch im Betrieb heraus", () => {
  const l = lade();
  const cache = neuerSpeicher(l);
  cache.set("alt.example", { src: "data:x" });
  cache.uhr += 31 * 24 * 3600 * 1000;
  assert.equal(cache.get("alt.example"), undefined);
  assert.equal(cache.entries["alt.example"], undefined);
});

test("Logo-Speicher: 100 neue Einträge in 10 Sekunden ergeben ein Schreiben, beim Beenden der Rest", async () => {
  const l = lade();
  const cache = neuerSpeicher(l);
  cache.lastSave = cache.uhr; // gerade geschrieben
  for (let i = 0; i < 100; i++) {
    cache.uhr += 100;
    cache.set(`s${i}.example`, { src: "data:x" });
  }
  assert.equal(cache.geplant.length, 1);
  assert.ok(cache.geplant[0].ms >= 49_000);
  cache.uhr += 50_000;
  await cache.geplant[0].fn();
  assert.equal(cache.schreibungen, 1);
  cache.set("spaet.example", { src: "data:y" });
  await cache.flush();
  assert.equal(cache.schreibungen, 2);
});

test("Speicher je Adresse: Map auf die Grenze gekürzt, älteste zuerst", () => {
  const { mapBegrenzen } = lade();
  const m = new Map();
  for (let i = 0; i < 600; i++) {
    m.set(`a${i}`, i);
  }
  mapBegrenzen(m, 500);
  assert.equal(m.size, 500);
  assert.ok(!m.has("a99") && m.has("a100") && m.has("a599"));
});

test("Absenderbild: localOnly holt nichts aus dem Netz und merkt kein leeres Ergebnis", async () => {
  const { AvatarResolver } = lade();
  const neu = (eintrag) => {
    const r = Object.create(AvatarResolver.prototype);
    r.getWindow = () => ({});
    r.byEmail = new Map();
    r.pending = new Map();
    r.domainPending = new Map();
    r.aufrufe = 0;
    r.cache = { loaded: Promise.resolve(), get: () => eintrag, set() {} };
    r.fromAddressBook = async () => null;
    r.normalize = async (s) => s;
    r.bimi = async () => { r.aufrufe++; return null; };
    r.siteIcon = async () => { r.aufrufe++; return null; };
    return r;
  };
  // (a) ohne Speicher-Treffer: kein Abruf, null; danach ohne Schalter wird abgerufen
  const a = neu(undefined);
  assert.equal(await a.resolve("x@firma-beispiel.at", { localOnly: true }), null);
  assert.equal(a.aufrufe, 0);
  assert.equal(a.byEmail.has("x@firma-beispiel.at"), false);
  await a.resolve("x@firma-beispiel.at");
  assert.ok(a.aufrufe > 0);
  // (b) mit Speicher-Treffer: Logo, kein Abruf
  const b = neu({ src: "data:logo", n: 5, source: "Seite" });
  const r = await b.resolve("x@firma-beispiel.at", { localOnly: true });
  assert.equal(r?.src, "data:logo");
  assert.equal(b.aufrufe, 0);
});

test("Absenderbild: localOnly-Suche merkt nach dem Umschalten des Schalters nichts mehr", async () => {
  const { AvatarResolver } = lade();
  const r = Object.create(AvatarResolver.prototype);
  r.getWindow = () => ({});
  r.byEmail = new Map();
  r.pending = new Map();
  r.domainPending = new Map();
  r.generation = 0;
  let fertig;
  r._resolve = () => new Promise(res => { fertig = res; });
  // Suche im Terminfenster läuft, dann wird der Schalter umgeschaltet, dann endet die Suche
  const laeuft = r.resolve("x@firma-beispiel.at", { localOnly: true });
  r.forget();
  fertig({ src: "data:logo", small: true });
  assert.equal(await laeuft, null);
  assert.equal(r.byEmail.has("x@firma-beispiel.at"), false);
  assert.equal(r.peek("x@firma-beispiel.at"), undefined);
});

test("Absenderbild: Hauptdomain unter einer Anbieter-Endung erkannt, übliche zweite Ebene nicht", () => {
  const { anbieterName } = lade();
  for (const d of ["kennung.github.io", "kennung.dyndns.org", "kennung.blogspot.com", "a.b.herokuapp.com", "kennung.netlify.app."]) {
    assert.equal(anbieterName(d), true, d);
  }
  for (const d of ["firma-beispiel.at", "example.co.uk", "shop.com.au", "amt.gv.at", "github.io", "brave.app", "", undefined]) {
    assert.equal(anbieterName(d), false, String(d));
  }
});

test("Absenderbild: kein Abruf für Anbieter-Endungen, gewöhnliche Firmen-Domain wie bisher", async () => {
  const { AvatarResolver } = lade();
  const neu = () => {
    const r = Object.create(AvatarResolver.prototype);
    r.getWindow = () => ({});
    r.domainPending = new Map();
    r.abgerufen = [];
    r.cache = { loaded: Promise.resolve(), get: () => undefined, set() {} };
    r.normalize = async (s) => s;
    r.bimi = async (win, org) => { r.abgerufen.push(`bimi ${org}`); return null; };
    r.siteIcon = async (win, org) => { r.abgerufen.push(`seite ${org}`); return null; };
    return r;
  };
  const a = neu();
  assert.equal(await a.domainLogo("kennung.github.io", "kennung.github.io"), null);
  assert.equal(await a.domainLogo("mail.kennung.dyndns.org", "kennung.dyndns.org"), null);
  assert.deepEqual(a.abgerufen, []);
  const b = neu();
  await b.domainLogo("mail.firma-beispiel.at", "firma-beispiel.at");
  await b.domainLogo("example.co.uk", "example.co.uk");
  assert.deepEqual(b.abgerufen, ["bimi firma-beispiel.at", "seite firma-beispiel.at", "bimi example.co.uk", "seite example.co.uk"]);
});
