// Zusatz-Stilblätter und Paket-Dateien (statisch gelesen, ohne Thunderbird): jede geladene Datei liegt im Paket, die
// Bedingungen @-moz-document decken die Adressarten des Codes, gesetzte Klassen mc-* haben eine Regel (und umgekehrt),
// Texte im Code sind übersetzt. Verwaiste und doppelte Schlüssel sowie gleiche Sprachen prüft texte.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";

const WURZEL = fileURLToPath(new URL("../../", import.meta.url));
const lies = pfad => readFileSync(WURZEL + pfad, "utf8");
const ohneKommentar = (pfad, text) => {
  const t = text.replace(/\/\*[\s\S]*?\*\//g, "");
  return /\.m?js$/.test(pfad) ? t.replace(/^\s*\/\/.*$/gm, "") : t;
};

// Nur eingecheckte Dateien zählen (die CI und das Release bauen daraus), mit genauer Groß- und Kleinschreibung
const IM_REPO = execFileSync("git", ["ls-files", "-z", "extension", "chrome"], { cwd: WURZEL, encoding: "utf8" }).split("\0").filter(Boolean);
// build.sh packt extension/ ohne Dateien, die mit einem Punkt beginnen, und legt theme.css dazu
const PAKET = new Set(IM_REPO.filter(f => f.startsWith("extension/")).map(f => f.slice("extension/".length))
  .filter(f => !f.split("/").some(teil => teil.startsWith("."))));
PAKET.add("theme.css");

const QUELLEN = new Map(IM_REPO.filter(f => /\.(m?js|css|html)$/.test(f) && !f.startsWith("extension/vendor/"))
  .map(f => [f, ohneKommentar(f, lies(f))]));
const js = [...QUELLEN].filter(([f]) => /\.m?js$/.test(f) && !f.endsWith("/texte.js"));
const css = [...QUELLEN].filter(([f]) => f.endsWith(".css"));
const JS = js.map(([, t]) => t).join("\n");
const CSS = css.map(([, t]) => t).join("\n");

// ---- Dateien -------------------------------------------------------------------------------------------------------

test("Paket: build.sh packt den ganzen Ordner extension/ und legt theme.css aus chrome/userChrome.css dazu", () => {
  const bau = lies("build.sh");
  assert.match(bau, /^cp chrome\/userChrome\.css extension\/theme\.css$/m);
  const packen = bau.match(/zip -qr .*/g);
  assert.equal(packen.length, 2, "GitHub- und Store-Paket");
  for (const z of packen) {
    assert.match(z, / \. -x '\.\*' -x '\*\/\.\*'\)$/, `andere Auswahl beim Packen: ${z}`);
  }
});

test("Paket: jede Datei aus manifest.json und jeder mit loadPart() geladene Teil ist im Paket", () => {
  const m = JSON.parse(lies("extension/manifest.json"));
  const api = m.experiment_apis.mailCards;
  const dateien = [m.background.page, api.schema, api.parent.script, ...Object.values(m.icons), m.options_ui.page];
  const teile = [...JS.matchAll(/\bloadPart\("([^"]+)"\)/g)].map(t => `api/${t[1]}`);
  assert.ok(teile.length > 15, `nur ${teile.length} Teile gefunden`);
  assert.deepEqual([...dateien, ...teile].filter(f => !PAKET.has(f)), []);
});

// Adressen mit Platzhalter: woher die Namen kommen (Datei, Muster mit der Liste)
const namen = (pfad, muster) => {
  const m = QUELLEN.get(pfad).match(muster);
  assert.ok(m, `${pfad}: Liste zu ${muster} nicht gefunden`);
  return [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
};
const PLATZHALTER = {
  "mailcards/${n}.css": () => namen("extension/api/oberflaeche.js", /\[([^\]]*)\]\.map\(n => Services\.io\.newURI\(`resource:\/\/mailcards\/\$\{n\}\.css/),
  "mailcards/icons/${n}-fill.svg": () => namen("extension/api/implementation.js", /\[([^\]]*)\]\.map\(n => `url\("resource:\/\/mailcards\/icons\/\$\{n\}-fill\.svg/),
  "mailcards/icons/${ICONS[r.kind]}.svg": () => namen("extension/api/suchvorschlag.js", /const ICONS = \{([^}]*)\}/),
  "mailcards/content/${name}": () => namen("extension/api/aufgabeninfo.js", /taskFontData \?\?= Promise\.all\(\[([^\]]*)\]/),
};

test("Paket: jede Adresse resource://mailcards/… und chrome://mailcards/content/… in Code und Stilblättern zeigt auf eine Datei im Paket", () => {
  const fehlt = [];
  let n = 0;
  for (const [pfad, text] of QUELLEN) {
    for (const [, art, rest] of text.matchAll(/(resource|chrome):\/\/(mailcards\/(?:\$\{[^}]*\}|[^"'`\s?#)\\])+)/g)) {
      const liste = rest.includes("${") ? PLATZHALTER[rest]?.().map(x => rest.replace(/\$\{[^}]*\}/, x)) : [rest];
      assert.ok(liste?.length, `${pfad}: ${rest} – Platzhalter in PLATZHALTER eintragen`);
      for (const adresse of liste) {
        n++;
        // chrome://mailcards/content/ ist der Schriftordner (registerChrome in oberflaeche.js)
        const datei = art == "chrome" ? adresse.replace("mailcards/content/", "vendor/inter/") : adresse.slice("mailcards/".length);
        if (!PAKET.has(datei)) {
          fehlt.push(`${pfad}: ${art}://${adresse}`);
        }
      }
    }
  }
  assert.ok(n > 300, `nur ${n} Adressen gefunden`);
  assert.deepEqual(fehlt, []);
  assert.match(JS, /\["content", "mailcards", "vendor\/inter\/"\]/, "Schriftordner der Adresse chrome://mailcards/content/");
});

test("Paket: Dateien der eigenen Seiten (src, href, url(), Bilder im Code, options.html) sind im Paket", () => {
  const fehlt = [];
  let n = 0;
  const pruefe = (pfad, datei) => {
    n++;
    if (!PAKET.has(datei)) {
      fehlt.push(`${pfad}: ${datei}`);
    }
  };
  for (const [pfad, text] of QUELLEN) {
    const ordner = posix.dirname(pfad.replace(/^(extension|chrome)\//, ""));
    const relativ = pfad.endsWith(".html") ? /\b(?:src|href)="([^"#:]+)"/g : pfad.endsWith(".css") ? /url\("?([^":)%#]+)"?\)/g : null;
    for (const [, ziel] of relativ ? text.matchAll(relativ) : []) {
      pruefe(pfad, posix.join(ordner, ziel.split("?")[0]));
    }
    // Bildnamen ohne Adresse im Code der Seiten liegen in about/
    if (/^extension\/(about|options)\/.*\.js$/.test(pfad)) {
      for (const [, ziel] of text.matchAll(/"(?:\.\.\/about\/)?([\w-]+\.(?:svg|png))"/g)) {
        pruefe(pfad, `about/${ziel}`);
      }
    }
    if (pfad == "extension/api/halofenster.js") {
      for (const [, ziel] of text.matchAll(/\.src = `([\w-]+\.svg)\?v=/g)) {
        pruefe(pfad, `about/${ziel}`);
      }
    }
    for (const [, ziel] of text.matchAll(/extensionBaseURL(?:\}| \+ ")([\w./-]+)/g)) {
      pruefe(pfad, ziel);
    }
  }
  assert.ok(n > 25, `nur ${n} Verweise gefunden`);
  assert.deepEqual(fehlt, []);
});

test("Paket: jedes Zusatz-Stilblatt in extension/ wird vom Code geladen", () => {
  const geladen = new Set([...JS.matchAll(/resource:\/\/mailcards\/([\w-]+\.css)/g)].map(m => m[1]));
  for (const n of PLATZHALTER["mailcards/${n}.css"]()) {
    geladen.add(`${n}.css`);
  }
  assert.deepEqual([...PAKET].filter(f => /^[^/]+\.css$/.test(f) && !geladen.has(f)), []);
});

// ---- @-moz-document ------------------------------------------------------------------------------------------------

// Blöcke @-moz-document eines Stilblatts: { bedingung, inhalt }
function dokumentBloecke(text) {
  const out = [];
  for (const m of text.matchAll(/@-moz-document\s+([^{]+)\{/g)) {
    let i = m.index + m[0].length;
    const start = i;
    for (let tiefe = 1; tiefe && i < text.length; i++) {
      tiefe += text[i] == "{" ? 1 : text[i] == "}" ? -1 : 0;
    }
    out.push({ bedingung: m[1].trim(), inhalt: text.slice(start, i - 1) });
  }
  return out;
}

// gilt die Bedingung für diese Adresse? (url, url-prefix, regexp wie Gecko: regexp muss die ganze Adresse treffen)
function gilt(bedingung, adresse) {
  const teile = [...bedingung.matchAll(/(url|url-prefix|regexp)\("((?:[^"\\]|\\.)*)"\)/g)];
  assert.equal(bedingung.replace(/(url|url-prefix|regexp)\("((?:[^"\\]|\\.)*)"\)/g, "").replace(/[\s,]/g, ""), "", `unbekannte Bedingung: ${bedingung}`);
  return teile.some(([, art, roh]) => {
    const wert = roh.replace(/\\(.)/g, "$1");
    return art == "url" ? adresse == wert : art == "url-prefix" ? adresse.startsWith(wert) : new RegExp(`^(?:${wert})$`).test(adresse);
  });
}

// Adressarten, an denen der Code eine angezeigte Mail erkennt (applyMailStrip, fitWideMessage in lesen.js)
const LISTEN = [...JS.matchAll(/\/\^\((imap\|[a-z|]+)\):\//g)].map(m => m[1]);
const ARTEN = (LISTEN[0] || "").split("|");
const mailAdresse = art => (art == "file" ? "file:///tmp/Mail.eml?type=application/x-message-display" : `${art}://konto/Ordner?number=1`);
const bloecke = css.filter(([f]) => f.startsWith("extension/")).flatMap(([pfad, text]) => dokumentBloecke(text).map(b => ({ pfad, ...b })));
const mailBloecke = bloecke.filter(b => gilt(b.bedingung, mailAdresse("imap")));
const luecken = (liste, arten) => liste.flatMap(b => arten.filter(a => !gilt(b.bedingung, mailAdresse(a))).map(a => `${b.pfad}: ${a}:`));

test("Adressarten: der Code erkennt eine angezeigte Mail überall an derselben Liste", () => {
  assert.ok(LISTEN.length >= 2, `nur ${LISTEN.length} Fundstellen`);
  assert.deepEqual([...new Set(LISTEN)], [ARTEN.join("|")]);
  assert.ok(ARTEN.includes("file") && ARTEN.includes("mailbox"));
});

test("Adressarten: jeder Mail-Block der Zusatz-Stilblätter gilt für alle Konten-Adressen des Codes", () => {
  assert.ok(mailBloecke.length >= 8, `nur ${mailBloecke.length} Blöcke gefunden`);
  assert.deepEqual(luecken(mailBloecke, ARTEN.filter(a => a != "file")), []);
});

test("Adressarten: Streifen und Zoom (data-mc-strip, --mc-mail-base) gelten für jede Adresse, an der lesen.js sie setzt", () => {
  const b = mailBloecke.filter(x => /data-mc-strip|--mc-mail-base/.test(x.inhalt));
  assert.ok(b.length >= 1);
  assert.deepEqual(luecken(b, ARTEN), []);
});

// Eine als Datei geöffnete Mail (.eml, file:) bekommt vom Code Streifen, Zoom und Breite, aber nicht das übrige
// Aussehen der Mail: Standardrand links, Schrift, Zitate, Druck, dunkle Fläche und Griff der Scrollleiste
for (const datei of ["mail-rand.css", "plaintext.css", "textmail.css", "print.css", "noscroll.css", "scrollbar.css"]) {
  const b = mailBloecke.filter(x => x.pfad == `extension/${datei}`);
  test(`Adressarten: ${datei} hat mindestens einen Mail-Block`, () => assert.ok(b.length));
  bekannterFehler(`${datei} gilt nicht für als Datei geöffnete Mails (file:)`, () => assert.deepEqual(luecken(b, ["file"]), []));
}

test("Adressarten: Verfassen, Quelltext und Protokolle treffen genau ihre Dokumente", () => {
  const von = name => bloecke.filter(b => b.pfad == `extension/${name}`);
  for (const name of ["compose-body.css", "compose-font.css", "compose-font-text.css"]) {
    assert.ok(von(name).length, name);
    for (const b of von(name)) {
      assert.ok(gilt(b.bedingung, "about:blank?compose"), name);
      assert.ok(!gilt(b.bedingung, "about:blank"), name);
    }
  }
  // viewsource-child.mjs setzt mc-src-name in Dokumenten view-source:
  assert.match(QUELLEN.get("extension/viewsource-child.mjs"), /documentURI\?\.startsWith\("view-source:"\)/);
  const quelle = von("viewsource.css").filter(b => b.inhalt.includes(".mc-src-name"));
  assert.ok(quelle.length && quelle.every(b => gilt(b.bedingung, "view-source:imap://konto/INBOX?number=1")));
  const protokoll = von("noscroll.css").filter(b => b.bedingung.startsWith("regexp"));
  assert.equal(protokoll.length, 1);
  for (const [adresse, soll] of [["file:///p/filterlog.html", true], ["file:///p/junklog.html", true], ["file:///p/filterlog_html", false]]) {
    assert.equal(gilt(protokoll[0].bedingung, adresse), soll, adresse);
  }
});

// ---- Klassen und Attribute mc-* ------------------------------------------------------------------------------------

const wort = name => new RegExp(`(?<![\\w-])${name}(?![\\w-])`, "g");
const anzahl = (text, name) => (text.match(wort(name)) || []).length;

// im Code gesetzte Klassen und Attribute → wie oft gesetzt
function gesetzte() {
  const out = new Map();
  const merke = name => out.set(name, (out.get(name) || 0) + 1);
  for (const [, rest] of JS.matchAll(/(?:classList\.(?:add|toggle|replace)\(|className\s*\+?=\s*|setAttribute\("class",\s*)([^;\n]*)/g)) {
    for (const [, text] of rest.matchAll(/["'`]([^"'`]*)["'`]/g)) {
      text.split(/\s+/).filter(k => /^mc-[\w-]+$/.test(k)).forEach(merke);
    }
  }
  for (const [, name] of JS.matchAll(/(?:set|toggle)Attribute\("((?:data-)?mc-[\w-]+)"/g)) {
    merke(name);
  }
  return out;
}

// gesetzt, aber ohne Regel und im Code nirgends gesucht: hier mit Grund, alles andere ist ein Fehler
const OHNE_REGEL = {
  "mc-ta-extra": "Knöpfe über der Aufgabe, gestaltet über ihre IDs",
  "mc-shortcuts-line": "Zeile mit Link in Thunderbirds Karte",
  "mc-pref-tool": "Zeile in Thunderbirds Karte",
  "mc-appearance-tiles": "gestaltet über #mcAppearance und appearance-options",
  "mc-warn-panel": "gestaltet über #mcCalWarnPanel",
  "mc-time-sep": "Trennzeichen zwischen den Feldern von Uhrzeit und Datum",
  "mc-cb-copy": "gestaltet über mc-lb-unsub",
  "mc-own": "Kennzeichen eigener Mails in der Unterhaltung",
  "mc-item": "Kennung des Eintrags an nachgebauten Menüpunkten",
  "mc-folded": "Zustand der Kategorie, die Unterpunkte blendet der Code aus",
  "mc-list-info": "Kennzeichen des Dialogs „List Info“",
};
// ohne Regel und ein Fehler: unten als bekannte Fehler
const FEHLER = ["mc-sl-box", "mc-sl-title", "mc-sl-ok", "mc-section"];

const ohneRegel = () => [...gesetzte()].filter(([name, n]) => !anzahl(CSS, name) && anzahl(JS, name) <= n).map(([name]) => name);

test("Klassen: jede im Code gesetzte Klasse und jedes Attribut mc-* hat eine Regel oder wird im Code gesucht", () => {
  assert.ok(gesetzte().size > 300, `nur ${gesetzte().size} gefunden`);
  assert.deepEqual(ohneRegel().filter(n => !(n in OHNE_REGEL) && !FEHLER.includes(n)), []);
});

test("Klassen: die Ausnahmen ohne Regel stimmen noch", () => {
  const ohne = ohneRegel();
  assert.deepEqual(Object.keys(OHNE_REGEL).filter(n => !ohne.includes(n)), [], "hat jetzt eine Regel oder ist weg: aus der Liste nehmen");
});

test("Klassen: Fenster „Send Later“ (eigene Zeit) und Abschnitt im Sortiermenü der Kontakte werden noch gesetzt", () => {
  assert.deepEqual(FEHLER.filter(n => !gesetzte().has(n)), []);
});

bekannterFehler("das Fenster „Send Later“ mit eigener Zeit (askTime in mail.js) hat keine Gestaltung", () => {
  assert.deepEqual(["mc-sl-box", "mc-sl-title", "mc-sl-ok"].filter(n => !anzahl(CSS, n)), []);
});

bekannterFehler("mc-section im Sortiermenü der Kontakte hat keine Regel mehr (Rest der gestrichenen Tabellenansicht)", () => {
  assert.ok(anzahl(CSS, "mc-section"));
});

test("Klassen: jede Klasse und jedes Attribut mc-* in den Zusatz-Stilblättern kommt im Code vor", () => {
  const zusatz = css.filter(([f]) => /^extension\/[^/]+\.css$/.test(f)).map(([, t]) => t).join("\n");
  const namenCss = new Set([...zusatz.matchAll(/(?:\.|\[)((?:data-)?mc-[\w-]+)/g)].map(m => m[1]));
  assert.ok(namenCss.size > 10, `nur ${namenCss.size} gefunden`);
  // data-mc-x steht im Code auch als dataset.mcX
  const imCode = name => anzahl(JS, name) || (name.startsWith("data-") && JS.includes(`dataset.${name.slice(5).replace(/-(\w)/g, (a, b) => b.toUpperCase())}`));
  assert.deepEqual([...namenCss].filter(n => !imCode(n)), []);
});

// ---- Texte ---------------------------------------------------------------------------------------------------------

// Zeichenketten "…" im ersten Argument (bei trn in den ersten beiden) von tr(), trn() und t() (options/), ohne
// zusammengesetzte Texte und ohne Vergleiche (kind == "delete" ? …)
function textSchluessel() {
  const out = new Map();
  for (const [pfad, text] of js) {
    const aufruf = pfad.startsWith("extension/options/") ? /(?<![\w$.])(t)\(/g : /(?<![\w$.])(trn?)\(/g;
    for (const m of text.matchAll(aufruf)) {
      const argumente = m[1] == "trn" ? 2 : 1;
      let tiefe = 0;
      let arg = 0;
      const teil = [];
      for (let i = m.index + m[0].length; i < text.length; i++) {
        const z = text[i];
        if (z == '"') {
          const s = /^"(?:[^"\\\n]|\\.)*"/.exec(text.slice(i, i + 2000));
          if (!s) break;
          teil.push({ text: s[0], vor: text.slice(Math.max(0, i - 4), i), nach: text.slice(i + s[0].length, i + s[0].length + 3), tiefe });
          i += s[0].length - 1;
        } else if (z == "`") {
          break; // zusammengesetzt: prüfen die eigenen Logik-Tests
        } else if ("([{".includes(z)) {
          tiefe++;
        } else if (")]}".includes(z)) {
          if (--tiefe < 0) break;
        } else if (z == "," && !tiefe && ++arg == argumente) {
          break;
        }
      }
      for (const s of teil) {
        if (!s.tiefe && !/[=!]=\s*$/.test(s.vor) && !/\+\s*$/.test(s.vor) && !/^\s*(\+|[=!]=)/.test(s.nach)) {
          out.set(JSON.parse(s.text), pfad);
        }
      }
    }
  }
  for (const [pfad, text] of QUELLEN) {
    for (const [, k] of pfad.endsWith(".html") ? text.matchAll(/data-l10n-en="([^"]+)"/g) : []) {
      out.set(k.replace(/&amp;/g, "&"), pfad);
    }
  }
  return out;
}

test("Texte: jeder Text in tr(), trn(), t() und data-l10n-en steht in der deutschen Tabelle", () => {
  const x = lade();
  const alle = textSchluessel();
  assert.ok(alle.size > 450, `nur ${alle.size} Texte gefunden`);
  assert.deepEqual([...alle].filter(([k]) => !(k in x.DE)).map(([k, pfad]) => `${pfad}: ${k}`), []);
});
