// Kontaktkarte (Board Qy5xg): Hauptfarbe aus Foto oder Logo, „Recent Mail“ mit den neuesten Mails von und an den
// Kontakt (erfundene Bildpunkte und Adressen)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const { bildFarbe, recentMailPick, recentMailFolders } = lade();

const punkte = (...farben) => farben.flatMap(([r, g, b, a = 255]) => [r, g, b, a]);

test("Bildfarbe: Weiß, Schwarz und Durchsichtiges zählen nicht", () => {
  assert.equal(bildFarbe(punkte([255, 255, 255], [0, 0, 0], [200, 50, 50, 0])), null);
  assert.equal(bildFarbe([]), null);
});

test("Bildfarbe: Logo auf weißem Grund ergibt die Logofarbe", () => {
  assert.equal(bildFarbe(punkte([255, 255, 255], [255, 255, 255], [250, 200, 0], [250, 200, 0])), "#fac800");
});

test("Bildfarbe: bunte Punkte wiegen mehr als graue", () => {
  const f = bildFarbe(punkte([128, 128, 128], [220, 100, 60]));
  const r = parseInt(f.slice(1, 3), 16);
  assert.ok(r > 190, `Rotanteil ${r} näher an der bunten Farbe`);
});

test("Bildfarbe: mehrfarbiges Bild ergibt die stärkste Farbe, nicht das trübe Mittel; nur Graues ergibt Grau", () => {
  assert.equal(bildFarbe(punkte([220, 40, 40], [220, 40, 40], [40, 160, 60], [40, 80, 220])), "#dc2828");
  assert.equal(bildFarbe(punkte([120, 120, 120], [140, 140, 140])), "#828282");
});

const mail = (id, author, recipients, date, ccList = "") => ({ id, author, recipients, ccList, date });

test("Recent Mail: von und an den Kontakt, neueste zuerst, höchstens drei", () => {
  const items = [
    mail("1", "Lena Hofer <lena@hofer.example>", "me@example.org", 10),
    mail("2", "me@example.org", "\"Hofer, Lena\" <LENA@hofer.example>", 30),
    mail("3", "Max <max@example.org>", "me@example.org", 40),
    mail("4", "me@example.org", "a@example.org", 50, "lena.hofer@muster.example"),
    mail("5", "lena@hofer.example", "me@example.org", 20),
  ];
  const got = recentMailPick(items, ["lena@hofer.example", "Lena.Hofer@muster.example"]);
  assert.deepEqual([...got.map(m => m.id)], ["4", "2", "5"]);
});

test("Recent Mail: Posteingang, offene und 60 geschlossene Ordner gleich, die übrigen danach, keiner fehlt", () => {
  // Abnahme 22.12.2026: ab dem 61. Ordner fehlten die Mails, solange der Suchindex sie nicht kannte
  const zu = [...Array(70).keys()].map(i => ({ name: `Ordner ${i}`, databaseOpen: false }));
  const offen = { name: "Offen", databaseOpen: true }, eingang = { name: "Eingang", databaseOpen: false };
  const got = recentMailFolders([...zu, offen, eingang], f => f == eingang, 60);
  const now = [...got.now].map(f => f.name), later = [...got.later].map(f => f.name);
  assert.deepEqual(now.slice(0, 3), ["Eingang", "Offen", "Ordner 0"]);
  assert.equal(now.length, 62);
  assert.deepEqual(later, zu.slice(60).map(f => f.name));
  assert.equal(recentMailFolders(zu.slice(0, 5), () => false, 60).later.length, 0);
});

test("Recent Mail: dieselbe Mail aus zwei Ordnern nur einmal, ohne Adresse nichts", () => {
  const items = [mail("x", "lena@hofer.example", "me@example.org", 5), mail("x", "lena@hofer.example", "me@example.org", 5)];
  assert.equal(recentMailPick(items, ["lena@hofer.example"]).length, 1);
  assert.equal(recentMailPick(items, []).length, 0);
  assert.equal(recentMailPick(items, ["lenahofer.example"]).length, 0);
});
