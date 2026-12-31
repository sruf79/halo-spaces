// Kalender: Emoji-Regeln für Termintitel (eingebaute und eigene Stichwörter)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

test("Emoji: Stämme, ganze Wörter und Sonderfälle", () => {
  const { emojiFor } = lade();
  assert.equal(emojiFor("Zahnarzt"), "🦷");
  assert.equal(emojiFor("Meeting mit Team"), "👥");
  assert.equal(emojiFor("Einkommensteuer"), "💰");
  assert.equal(emojiFor("Steuerungsgruppe"), "");
  // „bad“ nur als ganzes Wort
  assert.equal(emojiFor("Bad putzen"), "🛁");
  assert.equal(emojiFor("Badminton"), "");
});

test("Emoji: kein zusätzliches bei Emoji im Titel oder leerem Titel", () => {
  const { emojiFor } = lade();
  assert.equal(emojiFor("🎉 Party"), "");
  assert.equal(emojiFor(""), "");
  assert.equal(emojiFor(null), "");
});

test("Emoji: eigene Stichwörter zuerst, ungültige Zeilen werden ignoriert", () => {
  const PREF = "extensions.mailcards.emojiCustom";
  const { emojiFor, resetEmojiRules, prefs } = lade({ prefs: { [PREF]: "Yoga = 🧘\nZahnarzt: 🪥\nkaputt = x" } });
  assert.equal(emojiFor("Yoga am Abend"), "🧘");
  assert.equal(emojiFor("Zahnarzt"), "🪥");
  assert.equal(emojiFor("kaputt"), "");
  // geänderte Einstellung gilt erst nach resetEmojiRules (Zwischenspeicher)
  prefs.set(PREF, "");
  assert.equal(emojiFor("Zahnarzt"), "🪥");
  resetEmojiRules();
  assert.equal(emojiFor("Zahnarzt"), "🦷");
});

test("Emoji: eigene Stichwörter nehmen auch ein einfarbiges Symbol an (GitHub #82)", () => {
  const PREF = "extensions.mailcards.emojiCustom";
  const { emojiFor, isTextSymbol } = lade({ prefs: { [PREF]: "Arzt = Dr\nKarate = \u{F082C}\nKonzert = ♪\nYoga = ★\nTelefon = ☎\nZwei = ★★" } });
  // Buchstaben und mehrere Symbole gelten nicht
  assert.equal(emojiFor("Arzt"), "🩺");
  assert.equal(emojiFor("Zwei Sachen"), "");
  // Nerd-Font-Glyphe (privater Bereich) und Symbolzeichen
  assert.equal(emojiFor("Karate Kurs"), "\u{F082C}");
  assert.equal(emojiFor("Konzert"), "♪");
  assert.equal(emojiFor("Yoga"), "★");
  // Symbol vorn im Titel: kein automatisches Emoji dazu
  assert.equal(emojiFor("★ Zahnarzt"), "");
  assert.equal(emojiFor("\u{F082C} Zahnarzt"), "");
  // Schrift des Titels nur für einzelne Symbole ohne Emoji-Darstellung
  assert.equal(isTextSymbol("★"), true);
  assert.equal(isTextSymbol("\u{F082C}"), true);
  assert.equal(isTextSymbol("☎"), true);
  assert.equal(isTextSymbol("☎\u{FE0F}"), false);
  assert.equal(isTextSymbol("⚽"), false);
  assert.equal(isTextSymbol("🦷"), false);
  assert.equal(isTextSymbol("Dr"), false);
});

test("Emoji: eigenes Stichwort ohne Symbol schaltet das Emoji ab (GitHub #97)", () => {
  const PREF = "extensions.mailcards.emojiCustom";
  for (const zeile of ["airport =", "airport:", "Airport =   "]) {
    const { emojiFor } = lade({ prefs: { [PREF]: zeile } });
    assert.equal(emojiFor("Airport Transfer"), "", zeile);
    assert.equal(emojiFor("Zahnarzt"), "🦷", zeile);
  }
  assert.equal(lade({ prefs: { [PREF]: "airport = 🚕" } }).emojiFor("Airport Transfer"), "🚕");
  assert.equal(lade().emojiFor("Airport Transfer"), "✈️");
  // die erste eigene Zeile gilt, auch die leere
  assert.equal(lade({ prefs: { [PREF]: "airport =\ntransfer = 🚕" } }).emojiFor("Airport Transfer"), "");
  assert.equal(lade({ prefs: { [PREF]: "transfer = 🚕\nairport =" } }).emojiFor("Airport Transfer"), "🚕");
  // ohne Trennzeichen bleibt die Zeile ohne Wirkung
  assert.equal(lade({ prefs: { [PREF]: "airport" } }).emojiFor("Airport Transfer"), "✈️");
});

test("Emoji: die Beispielwörter der Einstellung wirken in jeder Sprache, dazu gängige Wörter in FR/ES/IT", () => {
  for (const [loc, geb, sport, zahn] of [["de-DE", "Geburtstag", "Training", "Zahnarzt"], ["fr-FR", "Anniversaire", "Sport", "Dentiste"], ["es-ES", "Cumpleaños", "Entrenamiento", "Dentista"], ["it-IT", "Compleanno", "Allenamento", "Dentista"]]) {
    const { emojiFor, tr } = lade({ locale: loc });
    const beispiel = tr("🎂 birthday, 🏋️ training, 🦷 dentist …");
    for (const [wort, emoji] of [[geb, "🎂"], [sport, "🏋️"], [zahn, "🦷"]]) {
      assert.equal(emojiFor(wort), emoji, `${loc}: ${wort}`);
      assert.ok(beispiel.toLocaleLowerCase().includes(wort.toLocaleLowerCase()), `${loc}: ${wort} steht im Hinweis`);
    }
  }
  const { emojiFor } = lade();
  for (const [titel, emoji] of [
    ["Médecin", "🩺"], ["Vacances d’été", "🏖️"], ["Déjeuner avec Marie", "🍽️"], ["Vol retour", "✈️"], ["Mariage de Paul", "💍"], ["Noël", "🎄"], ["Réunion d’équipe", "👥"],
    ["Médico", "🩺"], ["Vacaciones", "🏖️"], ["Cena con Ana", "🍽️"], ["Vuelo a Madrid", "✈️"], ["Boda de Luis", "💍"], ["Reunión de equipo", "👥"],
    ["Visita medica", "🩺"], ["Vacanze", "🏖️"], ["Pranzo", "🍽️"], ["Volo per Roma", "✈️"], ["Matrimonio di Anna", "💍"], ["Natale", "🎄"], ["Riunione di team", "👥"],
  ]) {
    assert.equal(emojiFor(titel), emoji, titel);
  }
});

test("Emoji: deutsche und englische Ergebnisse bleiben, englische Wörter ohne Regel bleiben leer", () => {
  const { emojiFor } = lade();
  for (const [titel, emoji] of [["Geburtstagsfeier", "🎂"], ["Birthday", "🎂"], ["Dentist", "🦷"], ["Urlaub", "🏖️"], ["Flug nach Rom", "✈️"], ["Hochzeit", "💍"], ["Christmas", "🎄"], ["Lunch", "🍽️"], ["Train", "🚆"], ["Doctor", "🩺"]]) {
    assert.equal(emojiFor(titel), emoji, titel);
  }
  for (const titel of ["Reunion", "Manicure", "Noel", "Veterinarian", "Tapas", "Jogging", "Cinema", "Opera", "Tribunal", "Cafe", "Diner", "Football"]) {
    assert.equal(emojiFor(titel), "", titel);
  }
});
