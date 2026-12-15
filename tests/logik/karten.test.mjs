// Ort eines Termins in der Karten-App bzw. auf der Karten-Webseite: Auswahl je
// Betriebssystem (Einstellungen › Kalender › Karten), Adresse je Dienst
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const PREF = "extensions.mailcards.maps";
const ADR = "Grasbergergasse%2018%2C%201030%20Wien";

test("Karten: Auswahl je System – macOS Karten-App, Google, OSM; Windows und Linux Google, OSM", () => {
  const { mapsServices } = lade();
  assert.deepEqual([...mapsServices("Darwin")], ["apple", "google", "osm"]);
  assert.deepEqual([...mapsServices("WINNT")], ["google", "osm"]);
  assert.deepEqual([...mapsServices("Linux")], ["google", "osm"]);
});

test("Karten: Standard ist unter macOS die Karten-App, sonst Google Maps; Unbekanntes fällt auf den Standard", () => {
  const { mapsService } = lade();
  assert.equal(mapsService("Darwin"), "apple");
  assert.equal(mapsService("WINNT"), "google");
  assert.equal(mapsService("Linux"), "google");
  assert.equal(mapsService("Darwin", "osm"), "osm");
  assert.equal(mapsService("WINNT", "apple"), "google");
  assert.equal(mapsService("Linux", "bing"), "google");
  assert.equal(lade({ prefs: { [PREF]: "osm" } }).mapsService("Linux"), "osm");
});

test("Karten: Adresse je Dienst (ohne Wahl: macOS Karten-App, Windows und Linux Google Maps)", () => {
  const { mapsUrl } = lade();
  const a = "Grasbergergasse 18, 1030 Wien";
  assert.equal(mapsUrl(a, "Darwin"), `maps://?q=${ADR}`);
  assert.equal(mapsUrl(a, "WINNT"), `https://www.google.com/maps/search/?api=1&query=${ADR}`);
  assert.equal(mapsUrl(a, "Linux"), `https://www.google.com/maps/search/?api=1&query=${ADR}`);
  assert.equal(mapsUrl(a, "Darwin", "google"), `https://www.google.com/maps/search/?api=1&query=${ADR}`);
  assert.equal(mapsUrl(a, "Darwin", "osm"), `https://www.openstreetmap.org/search?query=${ADR}`);
  assert.equal(mapsUrl(a, "WINNT", "osm"), `https://www.openstreetmap.org/search?query=${ADR}`);
  // die Karten-App gibt es nur unter macOS
  assert.equal(mapsUrl(a, "Linux", "apple"), `https://www.google.com/maps/search/?api=1&query=${ADR}`);
});

test("Karten: gewählter Dienst aus der Einstellung", () => {
  const { mapsUrl } = lade({ prefs: { [PREF]: "osm" } });
  assert.equal(mapsUrl("Wien", "Darwin"), "https://www.openstreetmap.org/search?query=Wien");
});

test("Karten: Umbrüche und doppelte Leerzeichen werden zu einem, Sonderzeichen kodiert", () => {
  const { mapsUrl } = lade();
  assert.equal(mapsUrl("  Café Ölgasse\n 3 &  Co?#", "Darwin"), "maps://?q=Caf%C3%A9%20%C3%96lgasse%203%20%26%20Co%3F%23");
  assert.equal(mapsUrl("A & B?#", "Linux", "osm"), "https://www.openstreetmap.org/search?query=A%20%26%20B%3F%23");
});

test("Karten: leerer Ort ergibt keine Adresse", () => {
  const { mapsUrl } = lade();
  assert.equal(mapsUrl("", "Darwin"), null);
  assert.equal(mapsUrl("   ", "WINNT"), null);
  assert.equal(mapsUrl(undefined, "Linux"), null);
});

test("Karten: Webseiten gelten immer als öffnbar (Browser), Namen der Dienste ohne Herstellernamen der App", () => {
  const { mapsAppExists, MAPS_NAMES } = lade();
  assert.equal(mapsAppExists("https://www.openstreetmap.org/search?query=Wien"), true);
  assert.deepEqual({ ...MAPS_NAMES }, { apple: "Maps", google: "Google Maps", osm: "OpenStreetMap" });
});

test("Karten öffnen: direkt mit der App des Systems, ohne Rückfrage und ohne gespeicherte Wahl zu ändern", () => {
  const { openMaps } = lade();
  const calls = [];
  const handler = { alwaysAskBeforeHandling: true, preferredAction: 0,
    launchWithURI: (uri, bc) => calls.push(["launch", uri, bc]), store: () => calls.push(["store"]) };
  const svc = { getProtocolHandlerInfo: scheme => (calls.push(["info", scheme]), handler),
    loadURI: () => calls.push(["loadURI"]) };
  openMaps("maps://?q=Wien", svc, "URI");
  assert.deepEqual(calls, [["info", "maps"], ["launch", "URI", null]]);
  assert.equal(handler.alwaysAskBeforeHandling, false);
  assert.notEqual(handler.preferredAction, 0);
});

test("Karten öffnen: Webdienst im Standardbrowser über den Protokolldienst, Thunderbirds Wahl fürs Schema bleibt", () => {
  const { openMaps } = lade();
  const calls = [];
  const svc = { getProtocolHandlerInfo: scheme => (calls.push(["info", scheme]), {}),
    loadURI: uri => calls.push(["loadURI", uri]) };
  openMaps("https://www.openstreetmap.org/search?query=Wien", svc, "URI");
  assert.deepEqual(calls, [["loadURI", "URI"]]);
});
