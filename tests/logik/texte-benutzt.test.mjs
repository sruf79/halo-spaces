// Übersetzung gegen den Code (Ergänzung zu texte.test.mjs, das die Tabellen untereinander vergleicht): jeder Text, den
// der Code über tr(), trn() oder t() zeigt, steht in DE, und jeder Schlüssel in DE steht als ganze Zeichenkette im Code
// (Kommentare und Teilwörter zählen nicht). Fehlt ein Text in DE, zeigte tr() still den englischen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { bekannterFehler } from "./bekannt.mjs";
import { lade } from "./lader.mjs";

const WURZEL = fileURLToPath(new URL("../../extension/", import.meta.url));
const SPRACHEN = ["DE", "FR", "ES", "IT"];
const x = lade();

// Zeichen für Zeichen: liefert die Zeichenketten { text, at } und den Code mit gleich langen Lücken statt Kommentaren,
// Zeichenketten und regulären Ausdrücken (Ausdrücke in `…${…}…` bleiben Code)
export function zerlege(src) {
  const texte = [], code = [...src].length == src.length ? [...src] : src.split("");
  const leer = (a, b) => {
    for (let i = a; i < b; i++) {
      code[i] == "\n" || (code[i] = " ");
    }
  };
  // „/“ nach diesen Zeichen oder Wörtern beginnt einen regulären Ausdruck, sonst ist es geteilt
  const regex = vor => /(^|[(,=:[!&|?{};+\-*%~^<>]|\b(return|typeof|case|in|of|delete|void|throw|new|else|do))$/.test(vor.trimEnd());
  let vor = "";
  const lauf = (i, ende) => {
    for (let tief = 0; i < src.length; i++) {
      const c = src[i];
      if (c == "/" && src[i + 1] == "/") {
        const j = src.indexOf("\n", i);
        leer(i, j < 0 ? src.length : j);
        i = (j < 0 ? src.length : j) - 1;
      } else if (c == "/" && src[i + 1] == "*") {
        const j = src.indexOf("*/", i) + 2;
        leer(i, j);
        i = j - 1;
      } else if (c == '"' || c == "'") {
        let j = i + 1;
        for (; src[j] != c; j++) {
          assert.ok(j < src.length && src[j] != "\n", `offene Zeichenkette: ${src.slice(i, i + 60)}`);
          src[j] == "\\" && j++;
        }
        texte.push({ text: vm.runInNewContext(src.slice(i, j + 1)), at: i });
        leer(i, j + 1);
        i = j;
        vor = "x";
      } else if (c == "`") {
        const von = i;
        let ganz = true, stueck = i;
        for (i++; src[i] != "`"; i++) {
          assert.ok(i < src.length, `offene Vorlage: ${src.slice(von, von + 60)}`);
          if (src[i] == "\\") {
            i++;
          } else if (src[i] == "$" && src[i + 1] == "{") {
            ganz = false;
            leer(stueck, i + 2);
            vor = "(";
            i = lauf(i + 2, "}");
            stueck = i;
          }
        }
        leer(stueck, i + 1);
        ganz && texte.push({ text: vm.runInNewContext(src.slice(von, i + 1)), at: von });
        vor = "x";
      } else if (c == "/" && regex(vor)) {
        const von = i;
        let klasse = false;
        for (i++; klasse || src[i] != "/"; i++) {
          assert.ok(i < src.length && src[i] != "\n", `offener regulärer Ausdruck: ${src.slice(von, von + 60)}`);
          src[i] == "\\" ? i++ : src[i] == "[" ? (klasse = true) : src[i] == "]" && (klasse = false);
        }
        leer(von, i + 1);
        vor = "x";
      } else {
        if (ende && c == ende && !tief) {
          return i;
        }
        c == "{" ? tief++ : c == "}" && tief--;
        vor = (vor + c).slice(-20);
      }
    }
    return i;
  };
  lauf(0, null);
  return { texte, code: code.join("") };
}

const dateien = [];
(function geh(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      e.name == "vendor" || e.name == "icons" || geh(p);
    } else if (/\.(js|mjs|html|xhtml)$/.test(e.name) && e.name != "texte.js") {
      dateien.push({ name: relative(WURZEL, p), src: readFileSync(p, "utf8") });
    }
  }
})(WURZEL);
const skripte = dateien.filter(d => /js$/.test(d.name)).map(d => ({ ...d, ...zerlege(d.src) }));
const htmlTexte = dateien.filter(d => /html$/.test(d.name))
  .flatMap(d => [...d.src.matchAll(/data-l10n-en="([^"]*)"/g)].map(m => ({ text: m[1].replaceAll("&amp;", "&"), ort: d.name })));

// wörtliche Texte in tr("…"), tr(a ? "…" : "…"), trn("…", "…", n), t("…"); ohne Schlüssel von Nachschlagelisten
// ({ "x": "…" }[k]), Vergleiche (a == "…") und angefangene Texte ("Hide " + name, siehe ZUSAMMENGESETZT)
export function gezeigt({ name, src, texte, code }) {
  const out = [];
  for (const m of code.matchAll(/(?<![\w$.])(trn?|t)\(/g)) {
    if (/function\s+$/.test(code.slice(0, m.index))) {
      continue;
    }
    const von = m.index + m[0].length;
    let i = von, tief = 0, argumente = m[1] == "trn" ? 2 : 1;
    for (; i < code.length; i++) {
      const c = code[i];
      if ("([{".includes(c)) {
        tief++;
      } else if (")]}".includes(c) && !tief--) {
        break;
      } else if (c == "," && !tief && !--argumente) {
        break;
      }
    }
    for (const s of texte.filter(s => s.at >= von && s.at < i)) {
      // Ende der Zeichenkette: das nächste Zeichen im Code nach der Lücke
      const danach = code.slice(s.at, i).trimStart()[0] ?? "";
      const davor = code.slice(von, s.at).trimEnd();
      const schluessel = danach == ":" && /[{,]$/.test(davor);
      if (!schluessel && !/[=!]==?$/.test(davor) && !/ $/.test(s.text)) {
        out.push({ text: s.text, ort: `${name}:${src.slice(0, s.at).split("\n").length}` });
      }
    }
  }
  return out;
}

// im Code aus Teilen gebildet, hier ausgeschrieben: reminderOffsetText() und Schnellfenster, repeatText(), foldersText(),
// toggle(…, "Folder List") im Menü View
const ZUSAMMENGESETZT = [
  ...["before", "after"].flatMap(r => ["minute", "hour", "day"].flatMap(e => [`1 ${e} ${r}`, `{n} ${e}s ${r}`])),
  ...["day", "week", "month", "year"].flatMap(e => [`Every ${e}`, `Every {n} ${e}s`]),
  ...["in", "into"].flatMap(k => [`{f} folder|${k}`, `{f} folders|${k}`]),
  ...["Folder List", "Today Pane", "Status Bar"].flatMap(n => [`Hide ${n}`, `Show ${n}`]),
];

test("Zerlegung: Kommentare, Vorlagen, reguläre Ausdrücke und Teilungen geraten nicht durcheinander", () => {
  const z = zerlege('a("x // y"); // "nein"\n/* "nein" */ b(`m${c ? "in" : `t${d("tief")}`}n`, /["\'/]/g, 4 / 2, "nach", `ganz`);');
  assert.deepEqual(z.texte.map(s => s.text), ["x // y", "in", "tief", "nach", "ganz"]);
  const y = 'tr(a == "nein" ? "Ja" : "Auch", { n: "nein" }); trn("Eins", "Viele", n, "nein"); tr({ "nein": "Wert" }[k] || "Sonst"); tr("Hide " + b); str("nein"); function tr(english) {}';
  assert.deepEqual(gezeigt({ name: "x", src: y, ...zerlege(y) }).map(s => s.text), ["Ja", "Auch", "Eins", "Viele", "Wert", "Sonst"]);
});

test("Texte: jeder mit tr(), trn(), t() oder data-l10n-en gezeigte Text steht in DE, FR, ES und IT", () => {
  const alle = [...skripte.flatMap(gezeigt), ...htmlTexte, ...ZUSAMMENGESETZT.map(text => ({ text, ort: "zusammengesetzt" }))];
  assert.ok(alle.length > 600, `nur ${alle.length} Fundstellen, die Suche greift nicht mehr`);
  for (const lang of SPRACHEN) {
    assert.deepEqual(alle.filter(s => !(s.text in x[lang])).map(s => `${s.ort} „${s.text}“`), [], `${lang}: fehlende Übersetzungen`);
  }
});

// Listen, deren Texte erst über eine Variable zu tr() kommen (tr(label), tr(own.title) …)
test("Texte: die Texte aus Listen und Textfunktionen (Aufgabenlisten, Sortierung, Wetter, Begrüßung, Rückfragen …) stehen in DE, FR, ES und IT", () => {
  const g = ausdruck => vm.runInContext(ausdruck, x.context);
  const listen = {
    TASK_LISTS: g("TASK_LISTS.map(l => l[1])"),
    TASK_STAGES: g("TASK_STAGES.map(l => l[1])"),
    FILTER_CHOICES: g("FILTER_CHOICES.map(l => l[1])"),
    SORT_CHOICES: g("SORT_CHOICES.flatMap(l => l[1])"),
    WEATHER_WORDS: g("Object.values(WEATHER_WORDS)"),
    WELCOME_TEXTS: g("Object.values(WELCOME_TEXTS)"),
    KONTO_WARN_KNOEPFE: g("Object.values(KONTO_WARN_KNOEPFE)"),
    SEARCH_PERSON_FIELDS: g("Object.values(SEARCH_PERSON_FIELDS).map(v => v.label)"),
    SEARCH_FILTER_KINDS: g("Object.values(SEARCH_FILTER_KINDS).map(v => v.label)"),
    // („Tonight“ nur vor 20 Uhr in der Liste)
    "Remind.choices": [...g("Remind.choices().map(c => c[0])"), "Remind Me Tonight"],
    segAria: ["h", "m", "ap"].map(s => x.segAria("time", s).label).concat(["d", "m", "y"].map(s => x.segAria("date", s).label)),
    occurrencePromptTexts: ["delete", "edit"].flatMap(a => ["event", "task"].flatMap(t => [true, false].flatMap(f =>
      Object.values(x.context.occurrencePromptTexts(a, t, f))))),
    // Eigennamen heißen überall gleich
    MAPS_NAMES: Object.values(x.MAPS_NAMES).filter(n => !["Google Maps", "OpenStreetMap"].includes(n)),
  };
  for (const [name, texte] of Object.entries(listen)) {
    assert.ok(texte.length && texte.every(t => typeof t == "string" && t), `${name}: keine Texte gelesen`);
    for (const lang of SPRACHEN) {
      assert.deepEqual([...texte].filter(t => !(t in x[lang])), [], `${lang}: fehlt aus ${name}`);
    }
  }
});

// Schlüssel, die heute keine Stelle im Code zeigt. texte.test.mjs sucht jeden Schlüssel nur als Teil des Quelltexts und
// findet sie deshalb in Kommentaren und längeren Texten („No“ in „No Results“)
const verwaist = () => {
  const da = new Set([...skripte.flatMap(d => d.texte.map(s => s.text)), ...htmlTexte.map(s => s.text), ...ZUSAMMENGESETZT]);
  return Object.keys(x.DE).filter(k => !da.has(k));
};
// (Nur tests/logik/verwerfen.test.mjs benutzt „Archive|folder“, für den Zusatz hinter „|“.)
const NUR_IM_TEST = "Archive|folder";
const VERWAIST_BEKANNT = ["Import", "Add", "Yesterday", "Searching", "No", "All", "Move discarded messages into", "Trash", "Spaces", "Yes", "Progress"];

test("Texte: kein neuer Schlüssel in DE, den der Code nirgends als ganzen Text nennt", () => {
  assert.deepEqual(verwaist().filter(k => k != NUR_IM_TEST && !VERWAIST_BEKANNT.includes(k)), []);
});

bekannterFehler("Texte: elf Schlüssel stehen noch in den Tabellen, obwohl sie niemand mehr zeigt", () => {
  assert.deepEqual(verwaist().filter(k => k != NUR_IM_TEST), []);
});

// Oberflächentexte ohne Gedankenstrich als Satzzeichen (stattdessen Punkt, Doppelpunkt oder Klammer); Bindestriche in
// Wörtern und Zahlenspannen („1–3“) bleiben
const STRICH = /—|–(?!\d)|\s-\s/;
const STRICH_BEKANNT = ["Searching – {scope}",
  "iCloud marks this list with ⚠️: it was upgraded in the Reminders app and no longer syncs over CalDAV – new reminders won't appear here."];
const mitStrich = () => SPRACHEN.flatMap(lang => Object.entries(x[lang])
  .filter(([k, v]) => STRICH.test(v) || STRICH.test(k)).map(([k, v]) => ({ k, ort: `${lang}: ${v}` })));

test("Texte: kein neuer Oberflächentext mit Gedankenstrich, in keiner Sprache", () => {
  assert.deepEqual(mitStrich().filter(s => !STRICH_BEKANNT.includes(s.k)).map(s => s.ort), []);
});

bekannterFehler("Texte: Gedankenstrich im Kopf der Trefferliste („Searching – …“)", () => {
  assert.ok(!mitStrich().some(s => s.k == STRICH_BEKANNT[0]));
});

bekannterFehler("Texte: Gedankenstrich im iCloud-Hinweis an der Aufgabenliste", () => {
  assert.ok(!mitStrich().some(s => s.k == STRICH_BEKANNT[1]));
});
