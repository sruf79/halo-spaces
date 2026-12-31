// Schnellfenster: Uhr einer Zone, Fensterprotokoll unter Linux und der Hinweis „konnte nicht gespeichert werden“
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

const { context } = lade();
const run = code => vm.runInContext(code, context);
const tick = () => new Promise(r => setImmediate(r));

test("zoneClock: je Zone einmal gebaut, unbekannte Zone rechnet wie der Rechner", () => {
  assert.equal(context.zoneClock("Europe/Vienna"), context.zoneClock("Europe/Vienna"));
  const rechner = new Intl.DateTimeFormat("en-US").resolvedOptions().timeZone;
  assert.equal(context.zoneClock("Eigene/Definition").resolvedOptions().timeZone, rechner);
});

test("zoneFields: Wanduhr der Zone als UTC-Zahl auf Minuten, Mitternacht ist Stunde 0", () => {
  assert.equal(context.zoneFields("Europe/Vienna", Date.UTC(2026, 6, 1, 22, 0, 59)), Date.UTC(2026, 6, 2, 0, 0));
  assert.equal(context.zoneFields("America/New_York", Date.UTC(2026, 0, 1, 3, 30)), Date.UTC(2025, 11, 31, 22, 30));
});

test("windowProtocol: Angabe der Grafik, bei fehlender Angabe oder Fehler leer", () => {
  context.Ci = { nsIGfxInfo: "gfx" };
  const setze = getService => (context.Cc = { "@mozilla.org/gfx/info;1": { getService } });
  setze(() => ({ windowProtocol: "wayland" }));
  assert.equal(context.windowProtocol(), "wayland");
  setze(() => ({}));
  assert.equal(context.windowProtocol(), "");
  setze(() => {
    throw new Error("kein Linux");
  });
  assert.equal(context.windowProtocol(), "");
});

// Leiste des Hauptfensters: appendNotification liefert den Hinweis erst später
function fenster() {
  const box = {
    PRIORITY_WARNING_HIGH: 7, liste: [], entfernt: [],
    appendNotification(id, props, buttons) {
      const note = { id, props, buttons, isConnected: true };
      this.liste.push(note);
      return Promise.resolve(note);
    },
    removeNotification(note) {
      note.isConnected = false;
      this.entfernt.push(note);
    },
  };
  return { box, w: { closed: false, specialTabs: { msgNotificationBar: box } } };
}
const offen = () => run("saveFailedNotes.size");

test("showSaveFailed: Text mit Titel und Kalender, ohne „edit“ kein Knopf, je Ablehnung ein eigener Hinweis", async () => {
  const { box, w } = fenster();
  const a = context.showSaveFailed(w, "Essen", { name: "Privat" });
  const b = context.showSaveFailed(w, "Essen", { name: "Privat" });
  await tick();
  assert.equal(box.liste[0].props.label, "“Essen” couldn’t be saved to “Privat”.");
  assert.equal(box.liste[0].props.priority, 7);
  assert.equal(box.liste[0].buttons.length, 0);
  assert.notEqual(box.liste[0].id, box.liste[1].id);
  a();
  b();
  assert.equal(box.entfernt.length, 2);
  assert.equal(offen(), 0);
});

test("showSaveFailed: vor dem Erscheinen entfernt, verschwindet der Hinweis gleich danach", async () => {
  const { box, w } = fenster();
  context.showSaveFailed(w, "Essen", { name: "Privat" })();
  assert.equal(box.entfernt.length, 0);
  await tick();
  assert.equal(box.entfernt.length, 1);
});

test("showSaveFailed: „Edit“ entfernt den Hinweis nur, wenn die Eingabe zurückkam", async () => {
  const { box, w } = fenster();
  let geht = false;
  context.showSaveFailed(w, "Essen", { name: "Privat" }, () => geht);
  await tick();
  const [knopf] = box.liste[0].buttons;
  assert.equal(knopf.label, "Edit");
  assert.equal(knopf.callback(), true);
  assert.equal(box.entfernt.length, 0);
  geht = undefined; // (nur ausdrückliches false hält ihn)
  knopf.callback();
  assert.equal(box.entfernt.length, 1);
});

test("showSaveFailed: vom Nutzer geschlossen oder Fenster zu – nichts mehr zu entfernen", async () => {
  const { box, w } = fenster();
  const weg = context.showSaveFailed(w, "Essen", { name: "Privat" });
  await tick();
  box.liste[0].props.eventCallback("removed");
  assert.equal(offen(), 0);
  w.closed = true;
  weg();
  assert.equal(box.entfernt.length, 0);
});
