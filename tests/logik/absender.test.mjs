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
