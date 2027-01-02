// „Senden rückgängig“ (UndoSend, mail.js) mit mehreren Mails und im falschen Augenblick: keine Mail geht doppelt, keine
// geht verloren, und „rückgängig“ trifft nur die eine (Attrappen)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function aufbau({ sekunden = 10, offline = false } = {}) {
  const { UndoSend, context } = lade({ prefs: { "extensions.mailcards.undoSend": sekunden } });
  const sichtbar = new Map(), gesendet = [], fehler = [];
  context.log = (...a) => fehler.push(a[0]);
  context.Services.io.offline = offline;
  context.Services.wm.getMostRecentWindow = () => ({});
  UndoSend.setVisible = (w, an) => sichtbar.set(w.name, an);
  UndoSend.render = () => {};
  UndoSend.observeQuit = () => {};
  context.Ci.nsIMsgCompDeliverMode = { Now: 0, Later: 1, SaveAsDraft: 4, Background: 8 };
  const mail = (name, { wirft = false } = {}) => {
    const uhren = new Map(), hoerer = [];
    let nr = 0;
    const win = {
      name, closed: false, gMsgCompose: { compFields: { subject: name, references: "" } },
      document: { getElementById: () => ({ value: name }) },
      addEventListener: (typ, f) => hoerer.push([typ, f]), removeEventListener() {}, focus() {},
      setTimeout: (f, ms) => (uhren.set(++nr, { f, ms }), nr), clearTimeout: id => uhren.delete(id),
      async CompleteGenericSendMessage(art) {
        gesendet.push([name, art]);
        await null;
        if (wirft) throw new Error("Server weg");
        win.closed = true;
      },
    };
    UndoSend.hook(win);
    uhren.clear();
    return Object.assign(win, {
      // wie Thunderbird: Ereignis vor dem Senden; true = angehalten
      senden(art = 0) {
        let an = false;
        hoerer.filter(([t]) => t == "compose-send-message").forEach(([, f]) => f({ detail: { msgType: art }, preventDefault: () => (an = true) }));
        return an;
      },
      ablauf: () => [...uhren.values()].map(u => u.f()),
      wartezeiten: () => [...uhren.values()].map(u => u.ms),
    });
  };
  return { UndoSend, mail, sichtbar, gesendet, fehler };
}

test("Senden rückgängig: zwei wartende Mails – zurückgeholt wird nur die eine, die andere geht hinaus", async () => {
  const a = aufbau();
  const [eins, zwei] = [a.mail("eins"), a.mail("zwei")];
  assert.deepEqual([eins.senden(), zwei.senden(8)], [true, true]);
  assert.deepEqual([eins.wartezeiten(), zwei.wartezeiten()], [[10000], [10000]]);
  a.UndoSend.undo(eins);
  assert.deepEqual([a.sichtbar.get("eins"), a.sichtbar.get("zwei")], [true, false]);
  assert.deepEqual(eins.wartezeiten(), []);
  await Promise.all(zwei.ablauf());
  assert.deepEqual(a.gesendet, [["zwei", 8]]);
  assert.equal(eins.closed, false);
});

test("Senden rückgängig: Ablauf der Wartezeit und Beenden zugleich senden die Mail nur einmal", async () => {
  const a = aufbau();
  const win = a.mail("eins");
  win.senden();
  const ergebnis = await Promise.all([...win.ablauf(), a.UndoSend.send(win), a.UndoSend.send(win)]);
  assert.deepEqual(ergebnis, [true, true, true]);
  assert.deepEqual(a.gesendet, [["eins", 0]]);
});

test("Senden rückgängig: geht die Mail gerade hinaus, kommt das Fenster nicht zurück (sonst ginge sie zweimal)", async () => {
  const a = aufbau();
  const win = a.mail("eins");
  win.senden();
  const lauf = a.UndoSend.send(win);
  a.UndoSend.undo(win);
  assert.equal(a.UndoSend.undoLatest(), false);
  assert.equal(a.sichtbar.get("eins"), false);
  await lauf;
  assert.equal(a.gesendet.length, 1);
});

test("Senden rückgängig: nach dem Zurückholen und neuem Senden gilt die neue Wartezeit, hinaus geht sie einmal", async () => {
  const a = aufbau();
  const win = a.mail("eins");
  win.senden();
  a.UndoSend.undo(win);
  assert.equal(win.senden(), true);
  await Promise.all(win.ablauf());
  assert.deepEqual(a.gesendet, [["eins", 0]]);
});

test("Senden rückgängig: wirft das Senden, steht das Fenster mit dem Text wieder da und lässt sich erneut senden", async () => {
  const a = aufbau();
  const win = a.mail("eins", { wirft: true });
  win.senden();
  assert.equal(await a.UndoSend.send(win), false);
  assert.equal(a.sichtbar.get("eins"), true);
  assert.deepEqual(a.fehler, ["undo send error"]);
  assert.deepEqual([a.UndoSend.pending.size, a.UndoSend.sending.size], [0, 0]);
  assert.equal(win.senden(), true, "der nächste Versuch wartet wieder");
});

test("Senden rückgängig: Entwurf sichern und „Später senden“ werden nie angehalten, offline und ohne Wartezeit auch das Senden nicht", () => {
  const a = aufbau();
  assert.deepEqual([a.mail("e").senden(4), a.mail("s").senden(1), a.mail("n").senden(0)], [false, false, true]);
  assert.equal(aufbau({ offline: true }).mail("x").senden(), false);
  assert.equal(aufbau({ sekunden: 0 }).mail("x").senden(), false);
});
