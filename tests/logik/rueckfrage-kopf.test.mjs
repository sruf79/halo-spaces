// Kleine reine Teile des Kalenders: Texte der Serien-Rückfrage, Vorleser-Attribute
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const n = x => JSON.parse(JSON.stringify(x));

test("Serien-Rückfrage: Termin und Aufgabe, Ändern und Löschen, mit und ohne „alle zukünftigen“", () => {
  const { context: c } = lade();
  const t = (a, typ, f) => n(c.occurrencePromptTexts(a, typ, f));
  assert.equal(t("delete", "event", true).title, "You’re deleting an event.");
  assert.match(t("delete", "event", true).text, /this and all future occurrences/);
  assert.match(t("delete", "event", false).text, /all occurrences of this event/);
  assert.equal(t("modify", "event", true).future, "Change All Future Events");
  assert.match(t("modify", "event", false).text, /or all occurrences\?/);
  assert.equal(t("modify", "event", false).one, "Change Only This Event");
  for (const f of [true, false]) {
    assert.doesNotMatch(t("delete", "todo", f).text, /future/);
    assert.equal(t("delete", "todo", f).all, "Delete All Occurrences");
    assert.equal(t("modify", "todo", f).title, "You’re changing a repeating task.");
  }
});

test("Serien-Rückfrage: Antwort des Fensters kommt zurück, ohne Wahl 0 (Abbrechen)", () => {
  const { context: c } = lade();
  let gesehen;
  c.openOccurrencePrompt = (win, rv) => { gesehen = rv; rv.value = 2; };
  assert.equal(c.askOccurrenceFollowing({}, "termin", "delete"), 2);
  assert.equal(gesehen.mcFollowing, true);
  assert.equal(gesehen.action, "delete");
  assert.deepEqual(n(gesehen.items), ["termin"]);
  c.openOccurrencePrompt = () => {};
  assert.equal(c.askOccurrenceFollowing({}, "termin", "modify"), 0);
});

const element = attrs => ({
  attrs: { ...attrs },
  getAttribute(k) { return this.attrs[k] ?? null; },
  setAttribute(k, v) { this.attrs[k] = String(v); },
});

test("Vorleser: ariaSeg setzt Name und Grenzen, bei unbekanntem Teilfeld nichts", () => {
  const { context: c } = lade();
  const a = element({}), b = element({});
  c.ariaSeg(a, "date", "m");
  c.ariaSeg(b, "date", "x");
  assert.deepEqual(a.attrs, { "aria-label": "Month", "aria-valuemin": "1", "aria-valuemax": "12" });
  assert.deepEqual(b.attrs, {});
});
