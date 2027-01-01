// Schnellfenster: Eingaben gehen nicht still verloren, wenn der gewählte Kalender beim Schließen fehlt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { kalender, schnellfenster } from "./schnellfenster-attrappe.mjs";

const merke = q => {
  const notizen = [];
  q.context.showSaveFailed = (_, titel, ziel, edit) => (notizen.push({ titel, ziel: ziel.name, edit }), () => {});
  return notizen;
};

test("Schnellfenster: Kalender bei offenem Fenster entfernt – Hinweis, „Edit“ bringt alle Eingaben zurück", async () => {
  const liste = [kalender("Privat"), kalender("Arbeit")];
  const q = schnellfenster({ kalenderliste: liste }).oeffne().titel("Essen").wahl("calendar", "Arbeit");
  const notizen = merke(q);
  q.f.notes.value = "Tisch am Fenster";
  liste.pop();
  assert.equal(await q.schliesse(), null);
  assert.deepEqual(notizen.map(n => [n.titel, n.ziel]), [["Essen", "Arbeit"]]);
  notizen[0].edit();
  assert.equal(q.panel.state, "open");
  assert.equal(q.f.title.value, "Essen");
  assert.equal(q.f.notes.value, "Tisch am Fenster");
  const i = await q.schliesse();
  assert.equal(i.title, "Essen");
  assert.equal(i.calendar.id, "Privat");
});

test("Schnellfenster: kein Kalender zum Schreiben – Hinweis statt stillem Verwerfen, ohne Eingabe keiner", async () => {
  const q = schnellfenster({ kalenderliste: [kalender("Abo", { readOnly: true })] }).oeffne();
  const notizen = merke(q);
  assert.equal(await q.schliesse(), null);
  assert.equal(notizen.length, 0);
  q.oeffne().titel("Essen");
  assert.equal(await q.schliesse(), null);
  assert.deepEqual(notizen.map(n => n.titel), ["Essen"]);
});

test("Schnellfenster: scheitert schon das Zusammenstellen, kommt die Eingabe zurück", async () => {
  const q = schnellfenster().oeffne().titel("Essen").wahl("repeat", "WEEKLY");
  const notizen = merke(q);
  const regel = q.cal.createRecurrenceRule;
  q.cal.createRecurrenceRule = () => { throw new Error("kaputt"); };
  assert.equal(await q.schliesse(), null);
  assert.deepEqual(notizen.map(n => n.titel), ["Essen"]);
  assert.equal(q.panel.state, "open");
  assert.equal(q.f.repeat.value, "WEEKLY");
  q.cal.createRecurrenceRule = regel;
  assert.equal((await q.schliesse()).title, "Essen");
});

test("Schnellfenster: „Delete“ verwirft auch ohne Kalender ohne Hinweis", async () => {
  const q = schnellfenster({ kalenderliste: [] }).oeffne().titel("Essen");
  const notizen = merke(q);
  q.f.del.feuere("click");
  assert.equal(await q.schliesse(), null);
  assert.equal(notizen.length, 0);
});
