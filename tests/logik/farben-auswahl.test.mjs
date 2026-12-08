// Kurzer Dunkel-Lauf (Board „Dunkel-Lauf verkleinern“ Schritt 2): halo_test.py --nur-farben wählt die Prüfungen nach
// FARB_MUSTER im Namen; mit --only zusammen muss der Name auf beide passen. Geprüft wird die reine Funktion auswahl()
// ohne Thunderbird, je mit Gegenprobe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const py = code => JSON.parse(execFileSync("python3", ["-c", `import json, sys\nsys.path.insert(0, ${JSON.stringify(TESTS)})\nimport halo_test as h\n${code}`], { encoding: "utf8" }));
const passt = (namen, only = null, farben = true) =>
  py(`a = h.auswahl(json.loads(${JSON.stringify(JSON.stringify(only))}), ${farben ? "True" : "False"})\nprint(json.dumps(None if a is None else [bool(a.search(n)) for n in json.loads(${JSON.stringify(JSON.stringify(namen))})]))`);

test("nur Farben: Farb-, Dunkel-, Kontrast- und Akzentprüfungen laufen", () => {
  const namen = [
    "Dunkelmodus: Fensterflächen #1E1E1E – Mail-Hauptfenster, Mailtext, Kalender, Dialog und halo.spaces-Fenster",
    "Mailliste: gewählte Karte mit Fokus in der Auswahlfarbe des Systems (macOS SelectedItem, sonst Knopffarbe), ohne Fokus grau",
    "Bedienungshilfen: bei „Kontrast erhöhen“ kräftigere Linien und Texte, Auswahl mit Rand; sonst unverändert",
    "Ordnerliste: Ziel beim Ziehen auf einen Ordner getönt mit Akzentrand, anders als die Auswahl",
    "Seitenleiste: Lichtschein springt beim Wechsel des Bereichs nicht kurz in die Farbe der vorigen Kachel",
    "Termin-Lesefenster: Beschreibung in Systemschrift und lesbar (≥ 4,5:1, auch dunkel)",
  ];
  assert.deepEqual(passt(namen), namen.map(() => true));
});

test("Gegenprobe: Maße, Abläufe und „erscheint“ laufen nicht", () => {
  const namen = [
    "Leseansicht: neu eingegangene Mail erscheint in der gewählten Konversation, Einzelmail wird mit Antwort zur Konversation",
    "Animation: Beim Ein- und Ausblenden des Heute-Fensters (Mail) erscheint oder verschwindet kein Toolbar-Knopf schlagartig",
    "Seitenleiste: Ein-/Ausblenden über den Knopf",
    "Mailliste: Zeilenhöhe 28 px",
  ];
  assert.deepEqual(passt(namen), namen.map(() => false));
});

test("FARB_OHNE: allein rote Farbprüfungen nicht im kurzen Lauf; Gegenprobe: mit --only laufen sie", () => {
  const namen = ["Kapseln: Mail-Symbolleiste plastisch (helle Fläche, Lichtkante, leiser Schatten)",
                 "Mailliste: Option „Ungelesene hinterlegen“ tönt ungelesene Karten zart in Akzentfarbe (Standard aus)"];
  assert.deepEqual(passt(namen), [false, false]);
  assert.deepEqual(passt(namen, "Kapseln|Ungelesene", false), [true, true]);
});

test("ohne --nur-farben und ohne --only: keine Auswahl (alle Prüfungen)", () => {
  assert.equal(passt(["egal"], null, false), null);
});

test("--only allein wie bisher; Gegenprobe: mit --nur-farben muss der Name auf beide passen", () => {
  const namen = ["Mailliste: Zeilenhöhe 28 px", "Mailliste: Stern einfarbig in --mt-star", "Kalender: Termine pastellig in der Kalenderfarbe"];
  assert.deepEqual(passt(namen, "Mailliste", false), [true, true, false]);
  assert.deepEqual(passt(namen, "Mailliste", true), [false, true, false]);
});

test("Auswahl ist groß genug und doch ein Teil: echte Prüfungsnamen in halo_test.py", () => {
  const src = fs.readFileSync(path.join(TESTS, "halo_test.py"), "utf8");
  const namen = [...src.matchAll(/^\s*check\("([^"]+)"/gm)].map(m => m[1]);
  const treffer = passt(namen).filter(Boolean).length;
  assert.ok(namen.includes("Dunkelmodus: Fensterflächen #1E1E1E – Mail-Hauptfenster, Mailtext, Kalender, Dialog und halo.spaces-Fenster"));
  // kurzer Lauf: mindestens die rund 34 Farbprüfungen aus dem Board, höchstens ein Viertel aller (Ziel Mac-Job ≤ 50 Min.)
  assert.ok(treffer >= 34 && treffer <= namen.length / 4, `${treffer} von ${namen.length}`);
});
