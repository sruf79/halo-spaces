// Kalender „Geburtstage“ aus den lokalen Adressbüchern (erfundene Kontakte, Thunderbirds Kalender als Attrappe)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function umgebung(buecher, { prefs = {}, fenster = [] } = {}) {
  const l = lade({ prefs });
  const stand = { vorhanden: [{ id: "alt" }], neu: [], geloescht: [], entfernt: 0, eigenschaftWeg: [] };
  const kalender = {
    readOnly: true,
    getItemsAsArray: async () => stand.vorhanden,
    deleteItem: async i => stand.geloescht.push(i.id),
    addItem: async e => stand.neu.push(e),
    deleteProperty: n => stand.eigenschaftWeg.push(n),
  };
  class CalEvent {
    eigenschaften = {};
    setProperty(n, v) { this.eigenschaften[n] = v; }
  }
  class CalRecurrenceInfo {
    regeln = [];
    appendRecurrenceItem(r) { this.regeln.push(r); }
  }
  const datum = () => ({
    resetTo(y, m, d) { Object.assign(this, { year: y, month: m, day: d }); },
    clone() { return Object.assign(datum(), { year: this.year, month: this.month, day: this.day }); },
  });
  const cal = {
    createDateTime: datum, dtz: { floating: {} },
    createRecurrenceRule: () => ({ teile: {}, setComponent(n, v) { this.teile[n] = v; } }),
    view: { getCompositeCalendar: w => ({ removeCalendar: () => { if (w.kaputt) { throw new Error("zu"); } stand.entfernt++; } }) },
  };
  l.context.ChromeUtils.importESModule = () => ({ cal, CalEvent, CalRecurrenceInfo });
  l.context.MailServices = { ab: { directories: buecher } };
  l.context.Services.wm.getEnumerator = () => fenster;
  const lauf = () => l.CardEnhancer.prototype.syncBirthdays.call({ birthdayCalendar: () => kalender });
  return { ...l, stand, kalender, lauf };
}

const karte = (displayName, bday, mehr = {}) => ({
  displayName,
  vCardProperties: { getFirstEntry: () => (bday ? { value: bday, params: mehr.params } : null) },
  ...mehr,
});

test("Geburtstage: doppelte Kontakte einmal, das Jahr gewinnt, Listen und Verzeichnisdienste bleiben außen", async () => {
  const u = umgebung([
    { isRemote: false, childCards: [karte("Anna Beispiel", "--05-03"), karte("Liste", "1980-01-01", { isMailList: true }), karte("Ohne", null), karte("Falsch", "im Mai")] },
    { isRemote: false, childCards: [karte("anna beispiel", "1990-05-03")] },
    { isRemote: true, get childCards() { throw new Error("nicht durchgehen"); } },
    { isRemote: false, get childCards() { throw new Error("defekt"); } },
  ]);
  await u.lauf();
  assert.deepEqual(u.stand.geloescht, ["alt"]);
  assert.equal(u.stand.neu.length, 1);
  const [e] = u.stand.neu;
  assert.equal(e.id, "halo-bday-5-3-anna beispiel");
  assert.equal(e.title, "anna beispiel’s Birthday");
  assert.deepEqual([e.startDate.year, e.startDate.month, e.startDate.day, e.endDate.day], [1990, 4, 3, 4]);
  assert.equal(e.eigenschaften.DESCRIPTION, "Born 1990");
  assert.equal(e.recurrenceInfo.regeln[0].type, "YEARLY");
  assert.equal(u.kalender.readOnly, true);
});

test("Geburtstage: Apples Ersatzjahr zählt nicht, 29. Februar am letzten Februartag, Name aus Teilen oder Adresse", async () => {
  const u = umgebung([{ childCards: [
    karte("Ohne Jahr", "1604-07-01", { params: { "x-apple-omit-year": "1604" } }),
    karte("", "19960229", { firstName: "Ben", lastName: "Probe" }),
    karte("", "1985-12-24", { primaryEmail: "c@firma.example" }),
    karte("", "1985-12-24"),
  ] }]);
  await u.lauf();
  const [ohne, schalt, adresse] = u.stand.neu;
  assert.equal(u.stand.neu.length, 3);
  assert.equal(ohne.startDate.year, 2000);
  assert.equal(ohne.eigenschaften.DESCRIPTION, undefined);
  assert.equal(schalt.title, "Ben Probe’s Birthday");
  assert.deepEqual(JSON.parse(JSON.stringify(schalt.recurrenceInfo.regeln[0].teile)), { BYMONTH: [2], BYMONTHDAY: [-1] });
  assert.equal(adresse.title, "c@firma.example’s Birthday");
});

test("Geburtstage: die frühere Option blendet den Kalender einmal aus und wird gelöscht", async () => {
  const probe = lade();
  const u = umgebung([], { prefs: { [probe.BDAY_PREF]: false }, fenster: [{}, { kaputt: true }] });
  await u.lauf();
  assert.equal(u.stand.entfernt, 1);
  assert.deepEqual(u.stand.eigenschaftWeg, ["calendar-main-in-composite"]);
  assert.equal(u.prefs.has(u.BDAY_PREF), false);
  await u.lauf();
  assert.equal(u.stand.entfernt, 1);
});

test("Geburtstage: scheitert das Schreiben, bleibt der Kalender trotzdem nur lesbar", async () => {
  const u = umgebung([{ childCards: [karte("Anna", "1990-05-03")] }]);
  u.kalender.addItem = async () => { throw new Error("voll"); };
  await assert.rejects(u.lauf(), /voll/);
  assert.equal(u.kalender.readOnly, true);
});
