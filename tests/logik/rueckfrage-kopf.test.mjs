// Kleine reine Teile des Kalenders: Texte der Serien-Rückfrage, Monatsname, „Dauer behalten“ aus, Vorleser-Attribute,
// Nachziehen nach Thunderbirds _inputBoxValue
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

test("Monatsname wie in der Überschrift, in der Sprache der App, über den Jahreswechsel; ohne Sprache leer", () => {
  const { context: c } = lade();
  c.Services.locale.appLocalesAsBCP47 = ["en-US"];
  assert.equal(c.monthTitle(2026 * 12 + 11), "December 2026");
  assert.equal(c.monthTitle(2026 * 12 + 12), "January 2027");
  c.Services.locale.appLocalesAsBCP47 = ["de-DE"];
  assert.equal(c.monthTitle(2027 * 12 + 2), "März 2027");
  c.Services.locale.appLocalesAsBCP47 = ["!"];
  assert.equal(c.monthTitle(2027 * 12), "");
});

const element = attrs => ({
  attrs: { ...attrs },
  getAttribute(k) { return this.attrs[k] ?? null; },
  setAttribute(k, v) { this.attrs[k] = String(v); },
});

test("„Dauer behalten“ wird abgeschaltet, auch wenn es gemerkt an war; ohne Knopf passiert nichts", () => {
  const { context: c } = lade();
  const knopf = element({ keep: "true", "aria-pressed": "true" }), bild = element({ keep: "true" }), root = element({});
  const doc = { documentElement: root, getElementById: id => ({ "keepduration-button": knopf, "link-image-top": bild })[id] ?? null };
  c.keepDurationOneWay({ document: doc });
  assert.equal(knopf.attrs.keep, "false");
  assert.equal(knopf.attrs["aria-pressed"], "false");
  assert.equal(bild.attrs.keep, "false");
  assert.equal(root.attrs["mc-keep-duration"], "");
  const leer = element({});
  c.keepDurationOneWay({ document: { documentElement: leer, getElementById: () => null } });
  assert.deepEqual(leer.attrs, {});
});

test("Vorleser: ariaSeg setzt Name und Grenzen, bei unbekanntem Teilfeld nichts", () => {
  const { context: c } = lade();
  const a = element({}), b = element({});
  c.ariaSeg(a, "date", "m");
  c.ariaSeg(b, "date", "x");
  assert.deepEqual(a.attrs, { "aria-label": "Month", "aria-valuemin": "1", "aria-valuemax": "12" });
  assert.deepEqual(b.attrs, {});
});

test("Nach _inputBoxValue: der Setzer der Oberklasse läuft zuerst, danach einmal fn; ohne Setzer unverändert", async () => {
  const { context: c } = lade();
  const lauf = [];
  class Basis { set _inputBoxValue(v) { this.wert = v; lauf.push("setzer " + v); } get _inputBoxValue() { return this.wert; } }
  class Feld extends Basis {}
  const feld = new Feld();
  c.afterInputBoxValue(feld, () => lauf.push("danach"));
  feld._inputBoxValue = 5;
  assert.equal(feld._inputBoxValue, 5);
  assert.deepEqual(lauf, ["setzer 5"]);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(lauf, ["setzer 5", "danach"]);
  const ohne = {};
  c.afterInputBoxValue(ohne, () => {});
  assert.equal(Object.getOwnPropertyDescriptor(ohne, "_inputBoxValue"), undefined);
});
