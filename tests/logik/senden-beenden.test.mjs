// Beenden während „Senden rückgängig“ (UndoSend, extension/api/mail.js): Thunderbirds Beobachter, Verfassen-Fenster,
// Postausgang und Beenden sind Attrappen, die nur zählen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const JETZT = 0, HINTERGRUND = 8;
const FRAGE = "quit-application-requested";
const runde = () => new Promise(r => setImmediate(r));

function aufbau() {
  const { UndoSend, SendLater, context } = lade({ prefs: { "extensions.mailcards.undoSend": 10 } });
  const { Services, Ci, Cc } = context;
  Object.assign(Ci.nsIMsgCompDeliverMode, { Now: JETZT, Background: HINTERGRUND });
  Object.assign(Ci.nsIAppStartup, { eAttemptQuit: 2, eRestart: 16 });
  Services.io.offline = false;
  context.setTimeout = setTimeout;
  Services.tm.dispatchToMainThread = fn => setImmediate(fn);
  const merker = () => ({ data: false, QueryInterface() { return this; } });
  Cc["@mozilla.org/supports-PRBool;1"].createInstance = merker;
  // wie Thunderbird: zuletzt angemeldet kommt zuerst dran
  const beobachter = [];
  const anfragen = [];
  Services.obs.addObserver = (o, t) => t == FRAGE && beobachter.push(o);
  Services.obs.removeObserver = (o, t) => t == FRAGE && beobachter.splice(beobachter.indexOf(o), 1);
  Services.obs.notifyObservers = (subject, t, data) => {
    if (t == FRAGE) {
      anfragen.push(data);
      [...beobachter].reverse().forEach(o => o.observe(subject, t, data));
    }
  };
  const beendet = [];
  Services.startup.quit = mode => beendet.push(mode);
  const sichtbar = [];
  UndoSend.setVisible = (win, an) => sichtbar.push([win.name, an]);
  // Verfassen-Fenster: fragt beim Beenden „Speichern?“ (Antwort „Speichern“: Beenden abbrechen, Fenster schließen);
  // Fehler beim Senden verschluckt es wie Thunderbird und kehrt normal zurück
  const fenster = (name, { scheitert = false, antwort = "speichern", senden = null } = {}) => {
    const hoerer = [];
    const win = {
      name, closed: false, gesendet: 0, gefragt: 0, document: { getElementById: () => null }, focus() {},
      setTimeout: (fn, ms) => (ms ? 1 : (setImmediate(fn), 1)), clearTimeout() {},
      addEventListener: (typ, fn) => typ == "compose-send-message" && hoerer.push(fn), removeEventListener() {},
      async CompleteGenericSendMessage(msgType) {
        let angehalten = false;
        hoerer.forEach(fn => fn({ detail: { msgType }, preventDefault: () => { angehalten = true; } }));
        if (angehalten) {
          return;
        }
        await (senden ?? runde());
        if (!scheitert) {
          win.gesendet++;
          win.closed = true;
        }
      },
    };
    beobachter.push({ observe: subject => {
      if (subject.data || win.closed) {
        return;
      }
      win.gefragt++;
      if (antwort != "verwerfen") {
        subject.data = true;
        win.closed = antwort == "speichern";
      }
    } });
    UndoSend.hook(win);
    return win;
  };
  const beenden = async (data = null) => {
    const subject = merker();
    Services.obs.notifyObservers(subject, FRAGE, data);
    for (let i = 0; i < 20; i++) {
      await runde();
    }
    return subject.data;
  };
  return { UndoSend, SendLater, context, fenster, beenden, beendet, anfragen, sichtbar, beobachter };
}

test("Beenden während „Senden rückgängig“: auch bei einem später geöffneten Fenster geht die Mail hinaus, ohne „Speichern?“ für das unsichtbare Fenster", async () => {
  const { UndoSend, fenster, beenden, beendet } = aufbau();
  const erstes = fenster("erstes");
  await erstes.CompleteGenericSendMessage(JETZT);
  await UndoSend.send(erstes);
  const zweites = fenster("zweites");
  await zweites.CompleteGenericSendMessage(JETZT);
  assert.equal(await beenden(), true);
  assert.deepEqual([zweites.gesendet, zweites.gefragt], [1, 0]);
  assert.deepEqual(beendet, [2]);
});

test("Beenden während „Senden rückgängig“: ein anderes offenes Verfassen-Fenster fragt genau einmal, Abbrechen hält Thunderbird offen", async () => {
  for (const [antwort, erwartet] of [["abbrechen", []], ["verwerfen", [2]]]) {
    const { fenster, beenden, beendet, anfragen } = aufbau();
    const offen = fenster("offen", { antwort });
    const wartend = fenster("wartend");
    await wartend.CompleteGenericSendMessage(JETZT);
    const spaeter = fenster("später geöffnet", { antwort: "verwerfen" });
    await runde();
    await beenden();
    assert.deepEqual([wartend.gesendet, wartend.gefragt, offen.gefragt, spaeter.gefragt], [1, 0, 1, 1]);
    assert.deepEqual(beendet, erwartet);
    assert.equal(anfragen.length, 2);
  }
});

test("Beenden während „Senden rückgängig“: scheitert das Senden (Thunderbird verschluckt den Fehler), bleibt Thunderbird offen und zeigt das Fenster", async () => {
  const { fenster, beenden, beendet, sichtbar } = aufbau();
  const gut = fenster("gut"), schlecht = fenster("schlecht", { scheitert: true, antwort: "abbrechen" });
  await gut.CompleteGenericSendMessage(JETZT);
  await schlecht.CompleteGenericSendMessage(JETZT);
  await beenden();
  assert.deepEqual([gut.gesendet, schlecht.closed, beendet.length], [1, false, 0]);
  assert.deepEqual(sichtbar.at(-1), ["schlecht", true]);
  // danach fragt Thunderbird wieder ganz normal
  await beenden();
  assert.equal(schlecht.gefragt, 1);
});

test("Beenden während „Senden rückgängig“: ein Neustart bleibt ein Neustart", async () => {
  const { fenster, beenden, beendet, anfragen } = aufbau();
  await fenster("eins").CompleteGenericSendMessage(JETZT);
  await beenden("restart");
  assert.deepEqual(beendet, [18]);
  assert.deepEqual(anfragen, ["restart", "restart"]);
});

test("Beenden, während die Mail nach der Wartezeit gerade hinausgeht: erst fertig senden, dann beenden; noch einmal Beenden zeigt das Fenster und lässt Thunderbird fragen", async () => {
  const { UndoSend, fenster, beenden, beendet, sichtbar } = aufbau();
  let fertig;
  const win = fenster("langsam", { antwort: "abbrechen", senden: new Promise(r => { fertig = r; }) });
  await win.CompleteGenericSendMessage(JETZT);
  UndoSend.send(win);
  assert.equal(await beenden(), true);
  assert.deepEqual([win.gefragt, beendet.length], [0, 0]);
  await beenden();
  assert.equal(win.gefragt, 0); // Thunderbird hat noch nicht begonnen: weiter warten
  win.gSendOperationInProgress = true;
  await beenden();
  assert.equal(win.gefragt, 1);
  assert.deepEqual(sichtbar.at(-1), ["langsam", true]);
  fertig();
  for (let i = 0; i < 20; i++) {
    await runde();
  }
  assert.deepEqual([win.gesendet, beendet], [1, [2]]);
});

test("Beenden während „Senden rückgängig“: beim Senden im Hintergrund erst beenden, wenn der Postausgang verschickt ist", async () => {
  const { SendLater, context, fenster, beenden, beendet } = aufbau();
  let liegt = 1, laeuft = false, angestossen = 0;
  SendLater.outbox = () => ({ getTotalMessages: () => liegt });
  const dienst = { get sendingMessages() { return laeuft; }, QueryInterface: () => ({ onMessageAdded: () => { angestossen++; } }) };
  context.Cc["@mozilla.org/messengercompose/sendlater;1"].getService = () => dienst;
  const win = fenster("hintergrund");
  await win.CompleteGenericSendMessage(HINTERGRUND);
  await beenden();
  assert.deepEqual([win.gesendet, angestossen, beendet.length], [1, 1, 0]);
  laeuft = true;
  await new Promise(r => setTimeout(r, 120));
  assert.equal(beendet.length, 0);
  laeuft = false;
  liegt = 0;
  for (let i = 0; i < 100 && !beendet.length; i++) {
    await new Promise(r => setTimeout(r, 10));
  }
  assert.deepEqual(beendet, [2]);
});

test("Beenden während „Senden rückgängig“: eine weitere Mail, abgeschickt während des Wartens auf den Postausgang, geht auch noch hinaus, ohne „Speichern?“", async () => {
  for (const art of [JETZT, HINTERGRUND]) {
    const { SendLater, context, fenster, beenden, beendet } = aufbau();
    let laeuft = false, angestossen = 0;
    SendLater.outbox = () => ({ getTotalMessages: () => 1 });
    context.Cc["@mozilla.org/messengercompose/sendlater;1"].getService = () => ({ get sendingMessages() { return laeuft; },
      QueryInterface: () => ({ onMessageAdded: () => {
        angestossen++;
        laeuft = true;
        setTimeout(() => { laeuft = false; }, 120);
      } }) });
    const erstes = fenster("erstes"), zweites = fenster("zweites");
    await erstes.CompleteGenericSendMessage(HINTERGRUND);
    await beenden();
    assert.deepEqual([erstes.gesendet, beendet.length], [1, 0]);
    await zweites.CompleteGenericSendMessage(art);
    for (let i = 0; i < 100 && !beendet.length && !zweites.gefragt; i++) {
      await new Promise(r => setTimeout(r, 10));
    }
    assert.deepEqual([zweites.gesendet, zweites.gefragt, beendet, angestossen], [1, 0, [2], art == HINTERGRUND ? 2 : 1]);
  }
});
