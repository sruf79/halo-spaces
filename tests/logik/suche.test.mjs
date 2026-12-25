// Suche: Datum im Suchbegriff, ohne Jahr das letzte vergangene Vorkommen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const tag = d => d && [d.getFullYear(), d.getMonth() + 1, d.getDate()];
const jetzt = new Date(2026, 10, 8, 12, 0); // 8.11.2026

test("Suchdatum: mit Jahr (zwei- oder vierstellig)", () => {
  const { searchDate } = lade();
  assert.deepEqual(tag(searchDate("1.2.26", jetzt)), [2026, 2, 1]);
  assert.deepEqual(tag(searchDate(" 12.10.2026 ", jetzt)), [2026, 10, 12]);
  assert.equal(searchDate("30.2.2026", jetzt), null);
});

test("Suchdatum: ohne Jahr das letzte vergangene Vorkommen, auch 29.2.", () => {
  const { searchDate } = lade();
  assert.deepEqual(tag(searchDate("12.10", jetzt)), [2026, 10, 12]);
  assert.deepEqual(tag(searchDate("12.10.", jetzt)), [2026, 10, 12]);
  assert.deepEqual(tag(searchDate("12.12", jetzt)), [2025, 12, 12]);
  assert.deepEqual(tag(searchDate("29.2", jetzt)), [2024, 2, 29]);
  assert.equal(searchDate("31.4", jetzt), null);
});

test("Suchdatum: kein Datum", () => {
  const { searchDate } = lade();
  for (const text of ["abc", "12", "12.10.202", "", null]) {
    assert.equal(searchDate(text, jetzt), null, String(text));
  }
});

test("Suchtreffer: Positionen im Originaltext, auch wenn die Kleinschreibung länger ist", () => {
  const { hitRanges } = lade();
  const teile = (text, needle) => Array.from(hitRanges(text, needle), ([a, b]) => text.slice(a, b));
  assert.deepEqual(teile("Ihre Rechnung, rechnung", "rechnung"), ["Rechnung", "rechnung"]);
  // „İ“ wird klein geschrieben zu „i̇“ (zwei Zeichen) – vorher fehlte das „R“
  assert.deepEqual(teile("İstanbul Rechnung", "rechnung"), ["Rechnung"]);
  assert.deepEqual(teile("İİ Rechnung İ rechnung", "rechnung"), ["Rechnung", "rechnung"]);
  assert.deepEqual(teile("İstanbul", "istanbul"), []);
  assert.deepEqual(teile("İstanbul", "i̇stanbul"), ["İstanbul"]);
  assert.deepEqual(teile("İstanbul", "stan"), ["stan"]);
  // Zeichen außerhalb der BMP (Ersatzpaare) zusammen mit „İ“
  assert.deepEqual(teile("𝒜 İ Brief", "brief"), ["Brief"]);
  assert.equal(hitRanges("abc", "").length, 0);
  assert.equal(hitRanges("abc", "x").length, 0);
});

test("Suchtreffer: Name ganz, Wort für Wort, wenn der Begriff nur auf die Adresse passt", () => {
  const { markRanges } = lade();
  const teile = (text, needle, wholes) => Array.from(markRanges(text, needle, wholes), ([a, b]) => text.slice(a, b));
  // Adresse nicht in der Karte: der Name ganz, die Lücke bleibt frei
  assert.deepEqual(teile("Christian Brandstätter", "brandstaetter@imba", ["Christian Brandstätter"]),
    ["Christian", "Brandstätter"]);
  // mehrere Empfänger: nur der passende Name
  assert.deepEqual(teile("Anna Berg, Christian Brandstätter", "imba.oeaw", ["Christian Brandstätter"]),
    ["Christian", "Brandstätter"]);
  // wörtlicher Treffer und Name überlappen: zusammengelegt, nicht doppelt
  assert.deepEqual(teile("Christian Brandstätter", "christian", ["Christian Brandstätter"]), ["Christian", "Brandstätter"]);
  // ohne Namen wie bisher nur die Fundstellen
  assert.deepEqual(teile("Ihre Rechnung", "rechnung", []), ["Rechnung"]);
  assert.deepEqual(teile("Ihre Rechnung", "rechnung", ["", null]), ["Rechnung"]);
  assert.deepEqual(teile("Anna Berg", "x@y", ["Nicht da"]), []);
  // wörtlicher Treffer über mehrere Wörter: jedes Wort einzeln, der Leerraum bleibt frei
  assert.deepEqual(teile("Re: Projektplan  Quartal 4", "projektplan  quartal", []), ["Projektplan", "Quartal"]);
  assert.deepEqual(teile("Anna Berg", "a b", []), ["a", "B"]);
});

// Vorschlagsmenü der Mail-Suche (api/suchvorschlag.js)
test("Suchvorschläge: Personen zuerst (jede Adresse einmal, höchstens drei), dann Betreff und Text, zuletzt frühere Suchen", () => {
  const { searchSuggestRows } = lade();
  const personen = [{ name: "Anna Beispiel", address: "anna@example.invalid" }, { name: "Beispiel, Anna", address: "ANNA@example.invalid" },
    { name: "", address: "bert@example.invalid" }, { name: "Liste", address: "Liste" }, { name: "Cleo", address: "cleo@example.invalid" },
    { name: "Dora", address: "dora@example.invalid" }];
  const zeilen = Array.from(searchSuggestRows(" an ", personen, ["Anna Rechnung", "an", "Plan", "anderes", "Kanne", "wand", "x"]), z => ({ ...z, ...(z.addresses && { addresses: [...z.addresses] }) }));
  assert.deepEqual(zeilen.slice(0, 5), [
    { kind: "person", value: "anna@example.invalid", name: "Anna Beispiel", addresses: ["anna@example.invalid"] },
    { kind: "person", value: "bert@example.invalid", name: "bert@example.invalid", addresses: ["bert@example.invalid"] },
    { kind: "person", value: "cleo@example.invalid", name: "Cleo", addresses: ["cleo@example.invalid"] },
    { kind: "subject", value: "an" },
    { kind: "body", value: "an" },
  ]);
  // frühere Suchen: nur was den Text enthält, nicht der Text selbst, insgesamt höchstens acht Zeilen
  assert.deepEqual(zeilen.slice(5).map(z => [z.kind, z.value]), [["recent", "Anna Rechnung"], ["recent", "Plan"], ["recent", "anderes"]]);
  assert.equal(zeilen.length, 8);
});

test("Suchvorschläge: ein Kontakt mit mehreren Adressen nur einmal, mit allen Adressen; gleichnamige Kontakte getrennt; die Kapsel sucht nach den Adressen", () => {
  const { searchSuggestRows, searchFilterSpecs } = lade();
  const personen = [{ name: "Marta Muster", address: "marta@eins.example.invalid", card: "ab/1" }, { name: "Marta Muster", address: "marta@zwei.example.invalid", card: "ab/1" },
    // gleicher Name, anderer Kontakt: eigene Zeile
    { name: "Marta Muster", address: "namensvetterin@example.invalid", card: "ab/2" },
    // dieselbe Adresse in einem zweiten Adressbuch: dieselbe Person, ihre weitere Adresse kommt dazu
    { name: "M. Muster", address: "MARTA@eins.example.invalid", card: "ab2/7" }, { name: "M. Muster", address: "marta@drei.example.invalid", card: "ab2/7" },
    { name: "Mark", address: "mark@example.invalid", card: "ab/3" }, { name: "", address: "m@example.invalid" }];
  const zeilen = Array.from(searchSuggestRows("mar", personen), z => ({ ...z, addresses: [...z.addresses || []] }));
  assert.deepEqual(zeilen.filter(z => z.kind == "person").map(z => [z.name, z.addresses.join()]), [
    ["Marta Muster", "marta@eins.example.invalid,marta@zwei.example.invalid,marta@drei.example.invalid"],
    ["Marta Muster", "namensvetterin@example.invalid"], ["Mark", "mark@example.invalid"]]);
  // ohne Kontakt (gesammelte Adresse, andere Suche): gleicher Name heißt nicht dieselbe Person
  const ohne = Array.from(searchSuggestRows("an", [{ name: "Anna", address: "anna@a.example.invalid" }, { name: "Anna", address: "anna@b.example.invalid" }]));
  assert.deepEqual(ohne.filter(z => z.kind == "person").map(z => z.value), ["anna@a.example.invalid", "anna@b.example.invalid"]);
  const marta = { kind: "person", field: "from", value: zeilen[0].value, name: zeilen[0].name, addresses: zeilen[0].addresses };
  assert.deepEqual(Array.from(searchFilterSpecs([marta, { ...marta, field: "to" }, { kind: "person", field: "any", value: "mark@example.invalid", name: "Mark", addresses: ["mark@example.invalid"] }]),
    s => [s.attrib, s.value, s.values && [...s.values].join()]), [
    ["Sender", "marta@eins.example.invalid", "marta@eins.example.invalid,marta@zwei.example.invalid,marta@drei.example.invalid"],
    ["ToOrCC", "marta@eins.example.invalid", "marta@eins.example.invalid,marta@zwei.example.invalid,marta@drei.example.invalid"],
    ["AllAddresses", "mark@example.invalid", undefined]]);
});

test("Suchbedingungen: Klammern um jede ODER-Gruppe, Gruppen mit UND; nötig nur, wenn eine ODER-Gruppe nicht am Anfang steht", () => {
  const { searchGroupTerms } = lade();
  const liste = ands => ands.map(booleanAnd => ({ booleanAnd }));
  const klammern = terms => terms.map(t => (t.beginsGrouping ? "(" : "") + (t.booleanAnd ? "&" : "|") + (t.endsGrouping ? ")" : "")).join(" ");
  // freier Text (vier ODER), Person mit zwei Adressen, Betreff-Kapsel
  let t = liste([false, false, false, false, true, false, true]);
  assert.equal(searchGroupTerms(t), true);
  assert.equal(klammern(t), "(& | | |) (& |) &");
  // nur freier Text und einfache Kapseln: der Reihe nach stimmt es schon
  t = liste([false, false, false, true, true]);
  assert.equal(searchGroupTerms(t), false);
  assert.equal(klammern(t), "(& | |) & &");
  // nur die Person mit drei Adressen (ohne freien Text)
  t = liste([true, false, false, true]);
  assert.equal(searchGroupTerms(t), false);
  assert.equal(klammern(t), "(& | |) &");
  assert.equal(searchGroupTerms([]), false);
});

test("Suchvorschläge: leerer Text ohne Zeilen, ohne Personen nur Betreff und Text", () => {
  const { searchSuggestRows } = lade();
  assert.equal(searchSuggestRows("  ", [{ name: "A", address: "a@example.invalid" }], ["alt"]).length, 0);
  assert.deepEqual(Array.from(searchSuggestRows("zebra"), z => z.kind), ["subject", "body"]);
});

test("Suchvorschläge: Anhangname nur mit Suchindex, nach „Message contains“ und vor früheren Suchen, höchstens acht Zeilen", () => {
  const { searchSuggestRows } = lade();
  const personen = ["a", "b", "c", "d"].map(n => ({ name: n, address: `${n}@example.invalid` }));
  const arten = (...a) => Array.from(searchSuggestRows(...a), z => z.kind);
  assert.deepEqual(arten("rech", [], ["rechnung"], 8, true), ["subject", "body", "attachment", "recent"]);
  assert.deepEqual(arten("rech", [], ["rechnung"], 8, false), ["subject", "body", "recent"]);
  assert.deepEqual(arten("rech", personen, ["rech 1", "rech 2", "rech 3", "rech 4"], 8, true),
    ["person", "person", "person", "subject", "body", "attachment", "recent", "recent"]);
});

test("Anhangname: ohne Groß-/Kleinschreibung, alle Wörter im selben Namen, zerlegte Umlaute; mehrere Kapseln treffen gemeinsam zu", () => {
  const { searchAttachMatch, searchAttachLike, searchFilterSpecs, searchCapText } = lade();
  const namen = "Rechnung_2026.pdf\nBericht Ma\u0308rz.TXT";
  for (const ja of [["rech"], ["2026"], ["PDF"], ["pdf rechnung"], ["märz bericht"], ["MÄRZ"], ["rech", "bericht"]]) {
    assert.equal(searchAttachMatch(namen, ja), true, ja.join());
  }
  for (const nein of [["rechnung bericht"], ["angebot"], ["rech", "angebot"], ["pdf\nbericht"], [], [" "]]) {
    assert.equal(searchAttachMatch(namen, nein), false, nein.join());
  }
  assert.equal(searchAttachMatch(null, ["rech"]), false);
  assert.deepEqual([...searchAttachLike(["Rech 100%_a/b märz", "rech"])], ["%rech%", "%100/%/_a//b%"]);
  assert.deepEqual(Array.from(searchFilterSpecs([{ kind: "attachment", value: " rech " }]), s => ({ ...s })), [{ attrib: "AttachmentName", value: "rech" }]);
  assert.deepEqual({ ...searchCapText({ kind: "attachment", value: "rech" }) }, { label: "Attachment", value: "rech" });
});

test("Frühere Suchen: neueste zuerst, jede einmal, höchstens zehn, Einzelzeichen nicht", () => {
  const { searchRecentAdd } = lade();
  assert.deepEqual([...searchRecentAdd(["alt", "Zebra"], " zebra ")], ["zebra", "alt"]);
  assert.deepEqual([...searchRecentAdd(["alt"], "x")], ["alt"]);
  assert.deepEqual([...searchRecentAdd("kaputt", "neu")], ["neu"]);
  const viele = Array.from({ length: 12 }, (_, i) => `suche ${i}`);
  const liste = [...searchRecentAdd(viele, "neu")];
  assert.equal(liste.length, 10);
  assert.equal(liste[0], "neu");
});

test("Eingrenzungen: Suchfelder je Kapsel, Person nach Wahl From, To oder Any; Leeres fällt weg", () => {
  const { searchFilterSpecs, searchCapText } = lade();
  const filter = [{ kind: "person", field: "from", value: "anna@example.invalid", name: "Anna" }, { kind: "person", field: "to", value: "b@example.invalid" },
    { kind: "person", field: "any", value: "c@example.invalid" }, { kind: "person", value: "d@example.invalid" },
    { kind: "subject", value: " rechnung " }, { kind: "body", value: "text" }, { kind: "subject", value: " " }, { kind: "unbekannt", value: "x" }];
  assert.deepEqual(Array.from(searchFilterSpecs(filter), s => [s.attrib, s.value]), [["Sender", "anna@example.invalid"], ["ToOrCC", "b@example.invalid"],
    ["AllAddresses", "c@example.invalid"], ["Sender", "d@example.invalid"], ["Subject", "rechnung"], ["Body", "text"]]);
  assert.equal(searchFilterSpecs(null).length, 0);
  assert.deepEqual({ ...searchCapText(filter[0]) }, { label: "From", value: "Anna" });
  assert.deepEqual({ ...searchCapText(filter[1]) }, { label: "To", value: "b@example.invalid" });
  assert.deepEqual({ ...searchCapText(filter[4]) }, { label: "Subject", value: " rechnung " });
  assert.deepEqual({ ...searchCapText(filter[5]) }, { label: "Message", value: "text" });
});

test("Mail-Suche: Kontakt als Kapsel nur mit Namen, gesucht wird nach allen Adressen von und an", () => {
  const { searchContactFilter, searchFilterSpecs, searchCapText } = lade();
  const f = searchContactFilter(" Kora Kontakt ", ["kora@example.invalid", "", null, "kora@example.invalid", "kora2@example.invalid"]);
  assert.deepEqual({ ...searchCapText(f) }, { label: "", value: "Kora Kontakt" });
  const [spec, ...rest] = searchFilterSpecs([f]);
  assert.equal(rest.length, 0);
  assert.equal(spec.attrib, "AllAddresses");
  assert.deepEqual([...spec.values], ["kora@example.invalid", "kora2@example.invalid"]);
  // über das Menü der Kapsel eingegrenzt: Bezeichnung wie bei jeder Person, zurück auf Any wieder nur der Name
  assert.deepEqual({ ...searchCapText({ ...f, field: "from" }) }, { label: "From", value: "Kora Kontakt" });
  assert.equal(searchCapText({ ...f, field: "any" }).label, "");
  // ohne Namen die Adresse, ohne Adresse keine Suche
  assert.equal(searchCapText(searchContactFilter("", ["x@example.invalid"])).value, "x@example.invalid");
  assert.equal(searchContactFilter("Ohne", [""]), null);
});

test("Vorschlagsmenü: getippter Teil – Wortanfang zuerst, sonst erste Fundstelle, ohne Fundstelle nichts", () => {
  const { searchMatchSplit } = lade();
  const teile = (text, term) => { const t = searchMatchSplit(text, term); return t && Array.from(t); };
  assert.deepEqual(teile("Blanka Pranjic", "bla"), ["", "Bla", "nka Pranjic"]);
  assert.deepEqual(teile("Uxylo Xylofon", "xylo"), ["Uxylo ", "Xylo", "fon"]);
  assert.deepEqual(teile("Halluxylo", "XYLO"), ["Hallu", "xylo", ""]);
  assert.deepEqual(teile("Jörg Ömer", "öm"), ["Jörg ", "Öm", "er"]);
  assert.deepEqual(teile("black friday", " fri "), ["black ", "fri", "day"]);
  assert.deepEqual(teile("a (b) c", "(b)"), ["a ", "(b)", " c"]);
  assert.equal(teile("Vera Suchfeld", "zweit"), null);
  assert.equal(teile("Vera", "  "), null);
});

test("Mail-Suche: Kapseln ohne Maus (Pfeil zum Feldanfang wählt, Menü, Löschen, Abwahl, rechts nach links)", () => {
  const { searchCapKey } = lade();
  const k = (s, key) => ({ ...searchCapKey({ count: 3, caret0: true, rtl: false, mod: false, cap: -1, ...s }, key) });
  // Pfeil links am Feldanfang: zuerst die letzte Kapsel, dann weiter nach vorn, an der ersten bleibt es
  assert.deepEqual(k({}, "ArrowLeft"), { cap: 2, action: null, stop: true });
  assert.deepEqual(k({ cap: 2 }, "ArrowLeft"), { cap: 1, action: null, stop: true });
  assert.deepEqual(k({ cap: 0 }, "ArrowLeft"), { cap: 0, action: null, stop: true });
  // Schreibmarke nicht am Anfang oder keine Kapsel: Taste gehört dem Feld
  assert.deepEqual(k({ caret0: false }, "ArrowLeft"), { cap: -1, action: null, stop: false });
  assert.deepEqual(k({ count: 0 }, "ArrowLeft"), { cap: -1, action: null, stop: false });
  // Pfeil rechts: nächste Kapsel, nach der letzten zurück ins Feld; ohne Wahl nichts
  assert.deepEqual(k({ cap: 1 }, "ArrowRight"), { cap: 2, action: null, stop: true });
  assert.deepEqual(k({ cap: 2 }, "ArrowRight"), { cap: -1, action: null, stop: true });
  assert.deepEqual(k({}, "ArrowRight"), { cap: -1, action: null, stop: false });
  // Menü der gewählten Kapsel: Eingabe-, Leertaste, Pfeil runter; ohne Wahl nicht
  for (const key of ["Enter", " ", "ArrowDown"]) {
    assert.deepEqual(k({ cap: 1 }, key), { cap: 1, action: "menu", stop: true }, key);
    assert.deepEqual(k({}, key), { cap: -1, action: null, stop: false }, key);
  }
  // Rücktaste löscht genau die gewählte Kapsel
  assert.deepEqual(k({ cap: 0 }, "Backspace"), { cap: 0, action: "remove", stop: true });
  assert.deepEqual(k({}, "Backspace"), { cap: -1, action: null, stop: false });
  // Esc hebt die Wahl auf; Tippen ebenso und geht ans Feld; Umschalt allein lässt sie stehen
  assert.deepEqual(k({ cap: 1 }, "Escape"), { cap: -1, action: null, stop: true });
  assert.deepEqual(k({ cap: 1 }, "a"), { cap: -1, action: null, stop: false });
  assert.deepEqual(k({ cap: 1 }, "Shift"), { cap: 1, action: null, stop: false });
  assert.deepEqual(k({ cap: 1, mod: true }, "ArrowLeft"), { cap: -1, action: null, stop: false });
  // veraltete Wahl hinter der letzten Kapsel zählt als keine
  assert.deepEqual(k({ cap: 5, count: 2 }, "ArrowLeft"), { cap: 1, action: null, stop: true });
  // rechts nach links: die Pfeile tauschen
  assert.deepEqual(k({ rtl: true }, "ArrowRight"), { cap: 2, action: null, stop: true });
  assert.deepEqual(k({ rtl: true }, "ArrowLeft"), { cap: -1, action: null, stop: false });
  assert.deepEqual(k({ rtl: true, cap: 2 }, "ArrowLeft"), { cap: -1, action: null, stop: true });
});

test("Suchvorschläge: Umschalt+Pfeil bleibt beim Feld, Pfeil ohne Umschalt wählt in der offenen Liste", () => {
  const { suggestArrowKey } = lade();
  assert.equal(suggestArrowKey({ key: "ArrowDown", shiftKey: true }, true), null);
  assert.equal(suggestArrowKey({ key: "ArrowUp", shiftKey: true }, true), null);
  assert.equal(suggestArrowKey({ key: "ArrowDown", shiftKey: false }, true), "down");
  assert.equal(suggestArrowKey({ key: "ArrowUp", shiftKey: false }, true), "up");
  assert.equal(suggestArrowKey({ key: "ArrowDown", shiftKey: false }, false), null);
  assert.equal(suggestArrowKey({ key: "a", shiftKey: false }, true), null);
});

test("Suchvorschläge: beim Weitertippen tragen die Zeilen „… enthält:“ sofort den neuen Text", () => {
  const { searchSuggestRows, searchSuggestRetarget } = lade();
  const alt = searchSuggestRows("rech", [{ name: "Rechnungsstelle", address: "r@x.at" }], ["rechnung mai"], 8, true);
  const neu = searchSuggestRetarget(alt, " rechn ");
  assert.deepEqual(JSON.parse(JSON.stringify(neu.map(r => [r.kind, r.value]))), [["person", "r@x.at"], ["subject", "rechn"], ["body", "rechn"],
    ["attachment", "rechn"], ["recent", "rechnung mai"]]);
  assert.equal(alt[1].value, "rech"); // die alte Liste bleibt unverändert
  assert.equal(searchSuggestRetarget(null, "x").length, 0);
});
