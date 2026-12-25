// „Senden rückgängig“ (UndoSend, extension/api/mail.js): nach der Wartezeit geht die Mail vollständig hinaus, oder das
// Fenster ist wieder da. Verfassen-Fenster, Dialoge und Senden sind Attrappen; wie Thunderbird verschluckt das Senden
// seine Fehler und kehrt normal zurück
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

function aufbau({ scheitert = false, openPGP = false, dialog = false } = {}) {
  const { UndoSend, context } = lade({ prefs: { "extensions.mailcards.undoSend": 10 } });
  context.setTimeout = (fn, ms) => setTimeout(fn, Math.min(ms, 5));
  const hoerer = new Set();
  context.Services.ww.registerNotification = o => hoerer.add(o);
  context.Services.ww.unregisterNotification = o => hoerer.delete(o);
  const sichtbar = [], gesendet = [], gestartet = [];
  UndoSend.setVisible = (w, an) => sichtbar.push(an);
  UndoSend.render = () => {};
  UndoSend.observeQuit = () => {};
  const secure = { wrappedJSObject: {} };
  const fields = { subject: "Betreff", references: "<a@x>", composeSecure: secure };
  // erster, angehaltener Durchgang mit OpenPGP: Original merken, Betreff und Bezüge leeren
  const verschluesseln = () => {
    if (openPGP) {
      Object.assign(secure.wrappedJSObject, { originalSubject: fields.subject, originalReferences: fields.references });
      fields.subject = fields.references = "";
    }
  };
  let zeitgeber = 0;
  const lauscher = new Set();
  const win = {
    addEventListener: (typ, fn) => typ == "dialogopen" && lauscher.add(fn),
    removeEventListener: (typ, fn) => lauscher.delete(fn),
    closed: false, gAutoSaveInterval: 60000, gAutoSaveTimeout: 7, AutoSave() {}, focus() {},
    gMsgCompose: { compFields: fields },
    document: { getElementById: id => (id == "msgSubject" ? { value: "Betreff" } : null) },
    setTimeout: (fn, ms) => (gestartet.push([fn == win.AutoSave, ms]), 100 + ++zeitgeber),
    clearTimeout(id) { if (id == win.gAutoSaveTimeout) win.gAutoSaveTimeout = null; },
    async CompleteGenericSendMessage() {
      const vorher = { ...fields, speichert: !!win.gSaveOperationInProgress };
      verschluesseln();
      if (dialog) {
        if (dialog == "fenster") {
          hoerer.forEach(o => o.observe({ opener: win }, "domwindowopened"));
        } else {
          lauscher.forEach(fn => fn());
        }
        win.beimDialog = [...sichtbar];
      }
      await null;
      gesendet.push({ subject: openPGP ? secure.wrappedJSObject.originalSubject : vorher.subject,
        references: openPGP ? secure.wrappedJSObject.originalReferences : vorher.references, speichert: vorher.speichert });
      win.closed = !scheitert;
    },
  };
  const halten = () => {
    verschluesseln();
    UndoSend.hold(win, 0);
  };
  return { UndoSend, win, fields, halten, sichtbar, gesendet, gestartet, hoerer, lauscher };
}

test("Senden rückgängig: scheitert das Senden nach der Wartezeit, ist das Fenster wieder da und speichert wieder automatisch", async () => {
  const { UndoSend, win, halten, sichtbar, gestartet, hoerer } = aufbau({ scheitert: true });
  halten();
  assert.equal(win.gAutoSaveTimeout, null);
  assert.equal(await UndoSend.send(win), false);
  assert.equal(sichtbar.at(-1), true);
  assert.deepEqual(gestartet.at(-1), [true, 60000]);
  assert.equal(hoerer.size, 0);
});

test("Senden rückgängig: gelingt das Senden, taucht das Fenster nicht mehr auf", async () => {
  const { UndoSend, win, halten, sichtbar } = aufbau();
  halten();
  assert.equal(await UndoSend.send(win), true);
  assert.deepEqual(sichtbar, [false]);
});

test("Senden rückgängig: ein Dialog beim Senden holt das Fenster sofort zurück", async () => {
  for (const dialog of ["kasten", "fenster"]) {
    const { UndoSend, win, halten, hoerer, lauscher } = aufbau({ dialog });
    halten();
    await UndoSend.send(win);
    assert.deepEqual(win.beimDialog, [false, true], dialog);
    assert.deepEqual([hoerer.size, lauscher.size], [0, 0]);
  }
});

test("Senden rückgängig mit OpenPGP: Betreff und Bezüge gehen mit hinaus, auch nach „rückgängig“", async () => {
  const { UndoSend, win, halten, gesendet } = aufbau({ openPGP: true });
  halten();
  await UndoSend.send(win);
  assert.deepEqual([gesendet[0].subject, gesendet[0].references], ["Betreff", "<a@x>"]);
  const zweit = aufbau({ openPGP: true });
  zweit.halten();
  zweit.UndoSend.undo(zweit.win);
  assert.deepEqual([zweit.fields.subject, zweit.fields.references], ["Betreff", "<a@x>"]);
  assert.deepEqual(zweit.gestartet.at(-1), [true, 60000]);
});

test("Senden rückgängig: ein noch laufendes Speichern wird vor dem Senden abgewartet, die Mail bleibt solange als „wird gesendet“ gemerkt", async () => {
  const { UndoSend, win, halten, gesendet } = aufbau();
  halten();
  win.gSaveOperationInProgress = true;
  const lauf = UndoSend.send(win);
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual([gesendet.length, UndoSend.sending.size], [0, 1]);
  win.gSaveOperationInProgress = false;
  assert.equal(await lauf, true);
  assert.deepEqual([gesendet[0].speichert, UndoSend.sending.size], [false, 0]);
});

test("Senden rückgängig: ohne Hauptfenster geht die Mail sofort hinaus, mit Hauptfenster wird sie gehalten", () => {
  for (const hauptfenster of [false, true]) {
    const { UndoSend, context } = lade({ prefs: { "extensions.mailcards.undoSend": 10 } });
    context.Ci.nsIMsgCompDeliverMode = { Now: 0, Background: 2 };
    context.Services.io.offline = false;
    context.Services.wm.getMostRecentWindow = () => (hauptfenster ? {} : null);
    UndoSend.hold = () => {};
    let lauscher = null;
    const win = { addEventListener: (typ, fn) => typ == "compose-send-message" && (lauscher = fn), setTimeout() {}, CompleteGenericSendMessage() {} };
    UndoSend.hook(win, new Set());
    let gehalten = false;
    UndoSend.hold = () => (gehalten = true);
    lauscher({ detail: { msgType: 0 }, preventDefault() {} });
    assert.equal(gehalten, hauptfenster);
  }
});
