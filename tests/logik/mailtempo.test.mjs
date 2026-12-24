// Mail-Tempo: gemerkte Datumsformatierer, Vorschau-Merkliste, Anpassung breiter Mails
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Mailliste: Datumsformatierer werden gemerkt (höchstens 2 bei 100 Aufrufen), Text unverändert, Neuanlage bei geänderter Sprache", () => {
  const { appleListDate, context } = lade({ locale: "de" });
  let angelegt = 0;
  context.Services.intl.DateTimeFormat = function (_, opts) {
    angelegt++;
    return new Intl.DateTimeFormat("de-DE", opts);
  };
  const jetzt = new Date(2026, 11, 22, 15, 0);
  const at = (tag, h = 8) => new Date(2026, 11, tag, h, 0).getTime();
  const erwartet = ["Heute, 08:00", "Gestern, 09:00", "20.12.2026, 08:00", "Morgen, 08:00"];
  for (let i = 0; i < 100; i++) {
    assert.deepEqual([appleListDate(at(22), jetzt), appleListDate(at(21, 9), jetzt), appleListDate(at(20), jetzt), appleListDate(at(23), jetzt, true)], erwartet);
  }
  assert.ok(angelegt <= 2, `Formatierer angelegt: ${angelegt}`);
  const vorher = angelegt;
  appleListDate(at(22), jetzt);
  assert.equal(angelegt, vorher, "gleiche Sprache: nichts neu");
  context.Services.locale = { appLocaleAsBCP47: "fr", regionalPrefsLocales: ["fr"] };
  appleListDate(at(22), jetzt);
  assert.equal(angelegt, vorher + 2);
});

test("Mailliste: Umstellung von 12/24 Stunden im System wird nach höchstens 30 Sekunden übernommen", () => {
  const { appleListDate, context } = lade({ locale: "de" });
  let zyklus = "h23";
  context.Services.intl.DateTimeFormat = function (_, opts) {
    const f = new Intl.DateTimeFormat("en-US", { ...opts, hourCycle: zyklus });
    return { format: d => f.format(d), resolvedOptions: () => ({ hourCycle: zyklus }) };
  };
  let jetztMs = Date.now();
  context.Date = class extends Date {
    static now() {
      return jetztMs;
    }
  };
  const t = new Date(2026, 11, 22, 15, 0).getTime();
  const jetzt = new Date(2026, 11, 22, 16, 0);
  assert.match(appleListDate(t, jetzt), /^Heute, 15:00$/);
  zyklus = "h12";
  jetztMs += 31000;
  assert.match(appleListDate(t, jetzt), /^Heute, 3:00\s?PM$/, "nach der Prüfzeit gilt die neue Stundenform");
});

test("Vorschau-Merkliste: Eintrag weg nach beendeter Anfrage mit Text, ohne Text frei nach der Wartezeit, Obergrenze 5000", () => {
  const { RequestMemo, previewKey } = lade();
  assert.equal(previewKey({ folder: { URI: "imap://x/INBOX" }, messageKey: 7 }), "imap://x/INBOX#7");
  const m = new RequestMemo();
  m.add("a");
  assert.ok(m.has("a"), "laufende Anfrage bleibt vermerkt");
  m.done("a", true);
  assert.ok(!m.has("a") && m.size == 0, "mit Text: Eintrag weg");
  m.add("b");
  m.done("b", false, 1000);
  assert.ok(m.has("b", 1000 + 9 * 60 * 1000), "ohne Text: bis zur Wartezeit gesperrt");
  assert.ok(!m.has("b", 1000 + 10 * 60 * 1000), "nach 10 Minuten wieder frei");
  assert.equal(m.size, 0);
  for (let i = 0; i < 12000; i++) {
    m.add(`id${i}`);
  }
  assert.equal(m.size, 5000);
  assert.ok(!m.has("id0") && m.has("id11999"), "ältester Eintrag fällt zuerst");
});

test("Breite Mail: 20 gleichzeitig geladene Bilder ergeben höchstens 2 Durchläufe, später Ausgelöstes läuft wieder", () => {
  const { coalesceFrame } = lade();
  let rahmen = [];
  let lauf = 0;
  const schedule = coalesceFrame(cb => rahmen.push(cb), () => lauf++);
  for (let i = 0; i < 20; i++) {
    schedule();
  }
  assert.equal(rahmen.length, 1);
  rahmen.shift()();
  assert.ok(lauf <= 2 && lauf == 1);
  schedule();
  assert.equal(rahmen.length, 1);
  rahmen.shift()();
  assert.equal(lauf, 2);
});
