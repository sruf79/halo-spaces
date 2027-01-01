// CSS-Regeln aus AGENTS.md „Konventionen“, nur gelesen (ohne Thunderbird): --mt-Variablen mit Werten für Hell und
// Dunkel, jede benutzte ist irgendwo gesetzt, Akzent über AccentColor, Griff der Scrollleiste, Bereiche-Block gleich
// chrome/spaces.css. Bestehende Verstöße stehen einzeln als bekannterFehler() am Ende ihres Abschnitts: behoben
// werden sie rot und wandern aus der Liste; neue Verstöße machen die Sammelprüfung sofort rot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import { bekannterFehler } from "./bekannt.mjs";

const WURZEL = new URL("../../", import.meta.url);
const lies = pfad => readFileSync(new URL(pfad, WURZEL), "utf8");

// Deklarationen eines Stilblatts: { name, wert, pfad (umgebende Selektoren und @-Regeln), ort }
function deklarationen(css, datei = "") {
  css = css.replace(/\/\*[\s\S]*?\*\//g, k => k.replace(/[^\n]/g, " "));
  const liste = [], pfad = [];
  let anfang = 0, klammern = 0, zeichen = null, zeile = 1, gezaehlt = 0;
  const fertig = ende => {
    const roh = css.slice(anfang, ende);
    const m = roh.trim().match(/^([\w-]+)\s*:\s*([\s\S]*)$/);
    if (m && pfad.length) {
      const beginn = anfang + roh.search(/\S/);
      zeile += css.slice(gezaehlt, beginn).split("\n").length - 1;
      gezaehlt = beginn;
      liste.push({ name: m[1], wert: m[2].replace(/\s+/g, " "), pfad: [...pfad], ort: `${datei}:${zeile}` });
    }
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (zeichen) {
      if (c == "\\") i++;
      else if (c == zeichen) zeichen = null;
      continue;
    }
    if (c == '"' || c == "'") zeichen = c;
    else if (c == "(") klammern++;
    else if (c == ")") klammern--;
    else if (!klammern && "{;}".includes(c)) {
      if (c == "{") pfad.push(css.slice(anfang, i).trim().replace(/\s+/g, " "));
      else fertig(i);
      if (c == "}") pfad.pop();
      anfang = i + 1;
    }
  }
  return liste;
}

const selektor = d => d.pfad.at(-1);
const dunkel = d => d.pfad.some(p => /\(prefers-color-scheme:\s*dark\)/.test(p));
const wurzel = d => /:root/.test(selektor(d));

// Fester Farbwert: eine Zahl-Farbe, die nicht ganz durchsichtig ist. Werte aus der Akzentfarbe (samt Aufhellen und
// Abdunkeln) und aus anderen Variablen folgen dem Modus von selbst; light-dark() nennt beide Werte
function festeFarbe(wert) {
  if (/AccentColor|var\(--mt-accent\b|light-dark\(/.test(wert)) {
    return false;
  }
  return [...wert.matchAll(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)/gi)].some(m => !/,\s*0\)$/.test(m[0]));
}

// --mt-Variablen mit festem Farbwert in Hell ohne Gegenstück in Dunkel (an derselben Stelle oder an :root)
function ohneDunkel(decls) {
  const mt = decls.filter(d => d.name.startsWith("--mt-"));
  return mt.filter(d => !dunkel(d) && festeFarbe(d.wert) &&
    !mt.some(x => x.name == d.name && dunkel(x) && (wurzel(x) || selektor(x) == selektor(d))));
}

// var(--mt-…), die weder ein Stilblatt noch der Code setzt; ohne Ersatzwert zählt auch: nur in Dunkel gesetzt, aber
// außerhalb davon benutzt
function ungesetzt(decls, imCode = new Set()) {
  const ueberall = new Set(), nurDunkel = new Set();
  for (const d of decls) {
    if (d.name.startsWith("--mt-")) (dunkel(d) ? nurDunkel : ueberall).add(d.name);
  }
  const fehlt = [];
  for (const d of decls) {
    for (const [, name, ersatz] of d.wert.matchAll(/var\(\s*(--mt-[\w-]+)\s*(,)?/g)) {
      if (ueberall.has(name) || imCode.has(name) || (nurDunkel.has(name) && (ersatz || dunkel(d)))) continue;
      fehlt.push({ name, ort: d.ort });
    }
  }
  return fehlt;
}

// Kräftiges Blau wie die Akzentfarbe von macOS (#007AFF, #0A84FF …)
function akzentBlau(wert) {
  return [...wert.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b|\brgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/gi)].some(m => {
    const hex = m[1]?.length == 3 ? [...m[1]].map(c => c + c).join("") : m[1];
    const [r, g, b] = hex ? [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)) : [+m[2], +m[3], +m[4]];
    const spanne = b - Math.min(r, g);
    const ton = 60 * (4 + (r - g) / spanne);
    return b >= Math.max(r, g) && spanne >= 150 && ton >= 200 && ton <= 230;
  });
}

// Eigene Seiten (Info, Begrüßung, Einstellungen …) laden das Design nicht: jede Seite zählt für sich mit den
// Stilblättern, die sie einbindet; alles übrige gehört zum Design. theme.css ist die Kopie von userChrome.css
const dateien = readdirSync(new URL("extension/", WURZEL), { recursive: true }).map(f => `extension/${f.replaceAll("\\", "/")}`);
const gruppen = new Map();
for (const html of dateien.filter(f => f.endsWith(".html"))) {
  const blaetter = [...lies(html).matchAll(/<link\b[^>]*href="([^"]+\.css)"/g)].map(m => posix.join(posix.dirname(html), m[1]));
  if (blaetter.length) gruppen.set(html, blaetter);
}
const vonSeiten = new Set([...gruppen.values()].flat());
gruppen.set("Design", ["chrome/userChrome.css",
  ...dateien.filter(f => f.endsWith(".css") && f != "extension/theme.css" && !vonSeiten.has(f))]);

const gelesen = new Map([...new Set([...gruppen.values()].flat())].map(f => [f, deklarationen(lies(f), f)]));
const jeGruppe = [...gruppen.values()].map(blaetter => blaetter.flatMap(f => gelesen.get(f)));
const alle = [...gelesen.values()].flat();
const code = dateien.filter(f => /\.(m?js|html)$/.test(f) && !f.includes("/vendor/")).map(lies).join("\n");
// im Code gesetzt: Name in Anführungszeichen (setProperty, setStyle, Listen) oder „--mt-…:“ in einem erzeugten Stilblatt
const imCode = new Set([...code.matchAll(/["'`](--mt-[\w-]+)["'`]|[{;\s](--mt-[\w-]+):/g)].map(m => m[1] || m[2]));

const eindeutig = liste => [...new Set(liste)].sort();
const datei = d => d.ort.replace(/:\d+$/, "");

test("CSS-Regeln: die Leser erkennen Verstöße und lassen Erlaubtes durch", () => {
  const d = deklarationen(`:root { --mt-a: #FFF; --mt-b: #EEE; --mt-c: color-mix(in srgb, var(--mt-a) 5%, transparent);
    --mt-d: rgba(0, 0, 0, 0); --mt-e: color-mix(in srgb, AccentColor 80%, #000); /* --mt-weg: #123; */ }
    @media (prefers-color-scheme: dark) { :root { --mt-a: #000; } .y { --mt-b: #111; --mt-n: #222; } }
    .x::after { content: "};{"; color: var(--mt-n); fill: var(--mt-n, red); stroke: var(--mt-fehlt, red); top: var(--mt-js) }`);
  assert.deepEqual(ohneDunkel(d).map(x => x.name), ["--mt-b"], "dunkel nur an anderer Stelle zählt nicht");
  assert.deepEqual(ungesetzt(d, new Set(["--mt-js"])).map(x => x.name), ["--mt-n", "--mt-fehlt"]);
  assert.equal(d.find(x => x.name == "content").wert, '"};{"');
  assert.equal(d.find(x => x.name == "color").ort, ":4");
  for (const blau of ["#007AFF", "#0A84FF", "rgba(0, 122, 255, 0.5)", "#07F"]) assert.equal(akzentBlau(blau), true, blau);
  for (const sonst of ["#8E8E93", "#A4B4DB", "#FF3B30", "#34C759", "AccentColor", "rgba(0, 0, 0, 0.4)"]) assert.equal(akzentBlau(sonst), false, sonst);
});

test("CSS-Regeln: alle Stilblätter und Seiten werden erfasst", () => {
  assert.ok(gruppen.size >= 4, "Design und mindestens drei eigene Seiten");
  assert.ok(gelesen.size >= 20 && alle.length > 10000, `${gelesen.size} Stilblätter, ${alle.length} Deklarationen`);
  assert.ok(imCode.has("--mt-font-scale") && imCode.has("--mt-list-want"), "im Code gesetzte Variablen");
});

// ---------- Hell und Dunkel ----------

// absichtlich in beiden Modi gleich, Begründung steht im Stilblatt
const GLEICH = new Set([
  "--mt-mail-scroll-shadow", // liegt über einer hellen Mail, auch im dunklen Fenster
  "--mt-av-fill", "--mt-av-rim", "--mt-av-rim-img", // Kontaktbild: Körper in beiden Modi gleich (Maintainer 1.12.2026)
  "--mt-av-shadow-sel", // auf der blauen Auswahl, in beiden Modi gleich
  "--mt-alert-danger", "--mt-alert-danger-press", // satt roter Knopf: „dunkel gleiche Fläche“
]);
const nurHell = eindeutig(jeGruppe.flatMap(ohneDunkel).filter(d => !GLEICH.has(d.name)).map(d => `${d.name} in ${datei(d)}`));
const NUR_HELL_BEKANNT = [
  "--mt-gray in extension/about/welcome.css",
  "--mt-inv-avatar in chrome/userChrome.css",
  "--mt-inv-avatar in extension/parts.css",
  "--mt-shadow-popup in chrome/userChrome.css",
];

test("CSS-Regeln: jede --mt-Variable mit fester Farbe hat Werte für Hell und Dunkel", () => {
  assert.deepEqual(nurHell.filter(v => !NUR_HELL_BEKANNT.includes(v)), []);
});
test("CSS-Regeln: die Ausnahmen „in beiden Modi gleich“ gibt es noch", () => {
  const offen = new Set(jeGruppe.flatMap(ohneDunkel).map(d => d.name));
  assert.deepEqual([...GLEICH].filter(n => !offen.has(n)), [], "überflüssige Ausnahme streichen");
});
for (const v of NUR_HELL_BEKANNT) {
  bekannterFehler(`CSS-Regeln: ${v} hat keinen Wert für Dunkel`, () => assert.ok(!nurHell.includes(v)));
}

// ---------- Benutzt, aber nie gesetzt ----------

const nieGesetzt = jeGruppe.flatMap(d => ungesetzt(d, imCode));
const NIE_GESETZT_BEKANNT = [ // überall mit Ersatzwert benutzt, es gilt also immer der Ersatzwert
  "--mt-compose-send-room", "--mt-compose-send-room-sys", "--mt-compose-tl-mid", "--mt-compose-tl-room",
  "--mt-radius-card", "--mt-win-close",
];

test("CSS-Regeln: jede benutzte --mt-Variable ist in einem Stilblatt oder im Code gesetzt", () => {
  assert.deepEqual(nieGesetzt.filter(v => !NIE_GESETZT_BEKANNT.includes(v.name)), []);
});
test("CSS-Regeln: auch der Code benutzt nur gesetzte --mt-Variablen", () => {
  const gesetzt = new Set([...alle.map(d => d.name), ...imCode]);
  assert.deepEqual(eindeutig([...code.matchAll(/var\(\s*(--mt-[\w-]+)(?!\$)/g)].map(m => m[1]).filter(n => !gesetzt.has(n))), []);
});
for (const name of NIE_GESETZT_BEKANNT) {
  bekannterFehler(`CSS-Regeln: ${name} wird benutzt, aber nie gesetzt`, () => assert.ok(!nieGesetzt.some(v => v.name == name)));
}

// ---------- Akzentfarbe ----------

test("CSS-Regeln: --mt-accent und --mt-selection sind nur Systemfarben", () => {
  const erlaubt = /^(AccentColor|AccentColorText|Highlight|HighlightText|SelectedItem|SelectedItemText|var\(--mt-accent(-text)?\))$/;
  const werte = alle.filter(d => /^--mt-(accent|selection)(-text)?$/.test(d.name));
  assert.ok(werte.some(d => d.name == "--mt-accent" && d.wert == "AccentColor" && selektor(d) == ":root" && !dunkel(d)));
  assert.deepEqual(werte.filter(d => !erlaubt.test(d.wert)).map(d => `${d.ort} ${d.wert}`), []);
  assert.deepEqual(alle.filter(d => d.name == "accent-color" && festeFarbe(d.wert)).map(d => d.ort), []);
});

test("CSS-Regeln: festes Blau nur als Eigenfarbe einer Sache, sonst AccentColor", () => {
  const eigenfarbe = d =>
    /^--mt-r-(c|ring|licht)-mailButton$/.test(d.name) || // Space-Farbe Mail (Röhre)
    (["--c", "--mt-r-lf"].includes(d.name) && selektor(d) == "#spacesToolbar #mailButton") || // dieselbe an der Kachel
    (d.name == "--tile" && selektor(d).includes("#category-privacy")) || // Kachel in den Einstellungen
    d.name == "--mt-cal-default" || // Standardfarbe der Kalender
    /^var\(--mc-cal-color,/.test(d.wert) || // Farbe des Kalenders mit Ersatzwert
    (d.name == "--mc-tl-c" && selektor(d).includes(".mc-tl-today")) || // Aufgabenliste „Today“
    (d.name == "--mc-weather-color" && selektor(d).includes('"rain"')) || // Wettersymbol Regen
    selektor(d).includes('.legend[status="BUSY"]'); // „Belegt“ in der Verfügbarkeit
  assert.deepEqual(alle.filter(d => akzentBlau(d.wert) && !eigenfarbe(d)).map(d => `${d.ort} ${d.name}: ${d.wert}`), []);
});

// ---------- Scrollleiste ----------

test("CSS-Regeln: Griff der Scrollleiste hell Schwarz 42 %, dunkel Weiß 42 %, über heller Mail Schwarz; flach in einem Grau", () => {
  const griff = alle.filter(d => d.name == "--mt-scroll-thumb");
  assert.ok(griff.every(d => datei(d) == "extension/scrollbar.css" && selektor(d) == "scrollbar"), "nur in scrollbar.css gesetzt");
  const [hell, dunkelWert, helleMail, ...rest] = griff;
  assert.deepEqual(rest, []);
  assert.deepEqual([hell.wert, dunkel(hell)], ["rgba(0, 0, 0, 0.42)", false]);
  assert.deepEqual([dunkelWert.wert, dunkelWert.pfad[0]], ["rgba(255, 255, 255, 0.42)", "@media (prefers-color-scheme: dark)"]);
  assert.equal(helleMail.wert, "rgba(0, 0, 0, 0.42)");
  assert.match(helleMail.pfad.join(" "), /^@-moz-document .*\(not -moz-pref\("mail\.dark-reader\.enabled"\)\)/);

  const flaechen = alle.filter(d => /(^|\s)thumb$/.test(selektor(d)) && d.name.startsWith("background"));
  assert.equal(flaechen.length, 2, "senkrecht und waagrecht");
  for (const d of flaechen) {
    assert.ok(d.wert.includes("var(--mt-scroll-thumb)") && !festeFarbe(d.wert), `${d.ort}: nur die Griff-Farbe`);
  }
  const zier = alle.filter(d => /(^|\s)thumb$/.test(selektor(d)) && /^(border|box-shadow|outline)/.test(d.name));
  assert.deepEqual(zier.filter(d => !/^none\b/.test(d.wert)).map(d => d.ort), [], "ohne Rand und Schatten");
});

// ---------- Bereiche-Block ----------

test("CSS-Regeln: Bereiche-Block in userChrome.css ist gleich chrome/spaces.css (sonst ./build.sh)", () => {
  const ANFANG = "/* ==== Bereiche: Kalender, Aufgaben, Adressbuch, Chat, Einstellungen ==== */";
  const ENDE = "/* ==== Ende Bereiche ==== */";
  const design = lies("chrome/userChrome.css"), bereiche = lies("chrome/spaces.css").trim();
  assert.ok(bereiche.startsWith(ANFANG), "spaces.css beginnt mit der Markierung");
  assert.equal(design.split(ANFANG).length, 2, "ein Anfang");
  assert.equal(design.split(ENDE).length, 2, "ein Ende");
  const block = design.slice(design.indexOf(ANFANG), design.indexOf(ENDE)).trim();
  // nur die erste abweichende Zeile nennen, nicht zwei Dateien mit 18 000 Zeilen
  const a = block.split("\n"), b = bereiche.split("\n");
  const i = a.length == b.length ? a.findIndex((z, n) => z != b[n]) : Math.max(0, b.findIndex((z, n) => z != a[n]));
  assert.ok(i == -1, `anders ab Zeile ${i + 1} von spaces.css: „${a[i]}“ statt „${b[i]}“`);
});
