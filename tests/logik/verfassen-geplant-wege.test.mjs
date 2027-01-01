// Geplante Mail im Verfassen-Fenster (SendLater.edit, onSaveOrSend, canClose in extension/api/mail.js): auf jedem Weg aus
// dem Fenster heraus (Senden mit „Senden rückgängig“, Abbruch, Vorlage, Schließen) geht genau die gewollte Fassung
// hinaus, nie still der alte Text und nie gar nichts. Das Fenster ist eine Attrappe mit Thunderbirds Ablauf
// (MsgComposeCommands.js): GenericSendMessage → CompleteGenericSendMessage → „compose-send-message“ (abzubrechen) →
// „aftersend“; jedes Speichern, auch als Vorlage, setzt die Merker für ungespeicherte Änderungen zurück. Eine Vorlage
// löscht danach den Entwurf in draftId und tritt an seine Stelle (nsMsgCompose.cpp, RemoveCurrentDraftMessage), und zwar
// erst nach dem Ende von GenericSendMessage (MessageSend.sys.mjs, _doFcc2)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const MODUS = { Now: 0, Later: 1, SaveAsDraft: 4, SaveAsTemplate: 5, Background: 8, AutoSaveAsDraft: 9 };
const KOPF = "x-halo-scheduled";
const pause = async () => {
  for (let i = 0; i < 10; i++) {
    await new Promise(r => setImmediate(r));
  }
};
// als Vorlage sichern und abwarten, bis Thunderbird damit ganz fertig ist
const alsVorlage = async win => {
  await win.GenericSendMessage(MODUS.SaveAsTemplate);
  while (win.gSaveOperationInProgress) {
    await new Promise(r => setTimeout(r, 1));
  }
};

function werkstatt() {
  const { SendLater, UndoSend, context } = lade({ prefs: { "extensions.mailcards.undoSend": 10 } });
  Object.assign(context, { setTimeout, clearTimeout, Components: { isSuccessCode: s => !(s & 0x80000000) } });
  context.Ci.nsIMsgCompDeliverMode = MODUS;
  context.Ci.nsIMsgCompType = { New: 0, Draft: 9, Template: 10, EditAsNew: 15 };
  context.Services.io.offline = false;
  context.Services.wm.getMostRecentWindow = () => ({});
  let nr = 0;
  context.Services.uuid.generateUUID = () => ({ toString: () => `{neu-${++nr}}` });
  context.MailServices.folderLookup = { getFolderForURL: uri => ({ URI: uri }) };
  Object.assign(UndoSend, { setVisible() {}, render() {}, observeQuit() {} });
  const auftraege = new Map(), neuGeplant = [];
  Object.assign(SendLater, {
    jobs: auftraege,
    loadJobs: async () => auftraege,
    saveJob: async job => { auftraege.set(job.id, job); },
    dropJob: async job => { auftraege.delete(job.id); },
    draftHdr: uri => ({ uri }),
    jobFor: hdr => [...auftraege.values()].find(j => hdr.uri == `entwurf#${j.id}`) || null,
    plannedAt: () => 0,
    schedule: async (win, when) => { neuGeplant.push([win.name, when.getTime(), win.text]); return true; },
  });

  // Fenster mit dem geplanten Entwurf id; text: was darin steht
  const oeffne = async (id, { at = Date.now() + 3600000, typ = 9, cleanups = null } = {}) => {
    auftraege.has(id) || auftraege.set(id, { id, at, messageId: `${id}@x`, folder: "entwuerfe" });
    const kopf = new Map([[KOPF, `${at} ${id}`]]), horcher = new Map();
    const melde = (art, detail) => {
      let verhindert = false;
      for (const f of horcher.get(art) || []) {
        f({ detail, preventDefault: () => { verhindert = true; } });
      }
      return verhindert;
    };
    const win = {
      name: id, text: "alt", closed: false, gLoadingComplete: true, gContentChanged: false,
      gesendet: [], entwuerfe: [], vorlagen: [], geloescht: [], gefragt: 0, antwort: "Nicht speichern", panne: "",
      document: { getElementById: () => null },
      setTimeout: () => 1, clearTimeout() {}, focus() {},
      addEventListener: (art, f) => horcher.set(art, [...(horcher.get(art) || []), f]),
      removeEventListener: (art, f) => horcher.set(art, (horcher.get(art) || []).filter(x => x != f)),
      zuhoerer: [],
      gMsgCompose: {
        RegisterStateListener: z => win.zuhoerer.push(z), UnregisterStateListener: z => win.zuhoerer.splice(win.zuhoerer.indexOf(z), 1),
        type: typ, savedFolderURI: "entwuerfe", bodyModified: false,
        compFields: { draftId: `entwurf#${id}`, messageId: `<${id}@x>`, setHeader: (k, v) => kopf.set(k.toLowerCase(), v), deleteHeader: k => kopf.delete(k.toLowerCase()) },
      },
      GenericSendMessage: modus => win.CompleteGenericSendMessage(modus),
      async CompleteGenericSendMessage(modus) {
        if (melde("compose-send-message", { msgType: modus }) || win.panne) {
          return; // Abbruch oder Fehler: Thunderbird fängt ihn selbst ab und kehrt normal zurück
        }
        const fassung = { text: win.text, kopf: kopf.get(KOPF) ?? null };
        if (modus == MODUS.SaveAsDraft || modus == MODUS.AutoSaveAsDraft || modus == MODUS.SaveAsTemplate) {
          if (modus == MODUS.SaveAsTemplate) {
            win.gSaveOperationInProgress = true;
            const felder = win.gMsgCompose.compFields;
            const melden = (was, wert) => [...win.zuhoerer].forEach(z => z[was](wert));
            if (win.vorlagePanne == "sofort") {
              win.gSaveOperationInProgress = false;
              melden("ComposeProcessDone", 0x80004005); // (sendMsg lehnt ab, kein „aftersave“)
              return;
            }
            if (win.nachholen) {
              win.gSaveOperationInProgress = false; // zweiter Versuch geglückt: Fortschritt schon vor onStopCopy beendet
            }
            setTimeout(async () => {
              win.gSaveOperationInProgress = false;
              if (win.vorlagePanne) {
                melden("ComposeProcessDone", 0x80004005);
                return;
              }
              win.vorlagen.push(fassung);
              win.gContentChanged = win.gMsgCompose.bodyModified = false;
              melden("ComposeProcessDone", 0);
              // Rückmeldung „gespeichert“ (DisplaySaveFolderDlg): ein Dialog, die Ereignisse laufen währenddessen weiter
              await win.meldung?.();
              melden("SaveInFolderDone", "vorlagen");
              felder.draftId && win.geloescht.push(felder.draftId);
              felder.draftId = felder.templateId = `vorlage#${win.vorlagen.length}`;
              win.nachSichern?.();
            }, win.nachholen ? 30 : 5);
            melde("aftersave");
            return;
          }
          win.entwuerfe.push(fassung);
          win.gContentChanged = win.gMsgCompose.bodyModified = false;
          return;
        }
        win.gesendet.push(fassung);
        melde("aftersend");
        win.closed = true;
      },
      ComposeCanClose() {
        if (win.gContentChanged || win.gMsgCompose.bodyModified || win.gAutoSaveKickedIn || win.gReceiptOptionChanged || win.gDSNOptionChanged) {
          win.gefragt++;
          return win.antwort != "Abbrechen";
        }
        return true;
      },
      tippe(text) {
        win.text = text;
        win.gContentChanged = true;
      },
    };
    win.original = { senden: win.GenericSendMessage, schliessen: win.ComposeCanClose };
    SendLater.findById = async () => (win.panne ? null : { messageId: `${id}-neu@x`, folder: { URI: "entwuerfe" }, setStringProperty() {} });
    UndoSend.hook(win, new Set());
    await SendLater.edit(win, cleanups);
    return { win, kopf, at };
  };
  return { SendLater, UndoSend, context, auftraege, neuGeplant, oeffne };
}

test("Geplante Mail, „Senden“ mit Wartezeit: die Planung fällt erst, wenn die Mail wirklich hinaus ist", async () => {
  const { UndoSend, auftraege, oeffne } = werkstatt();
  const { win } = await oeffne("a");
  win.tippe("neu");
  await win.GenericSendMessage(MODUS.Now);
  await pause();
  assert.deepEqual([win.gesendet.length, UndoSend.pending.size, auftraege.has("a")], [0, 1, true]); // wartet noch
  assert.equal(await UndoSend.send(win), true);
  await pause();
  assert.deepEqual(win.gesendet, [{ text: "neu", kopf: null }]); // einmal, ohne die interne Kopfzeile
  assert.equal(auftraege.size, 0); // die alte Fassung geht nicht zusätzlich zur geplanten Zeit hinaus
});

test("Geplante Mail, „Senden“ zurückgeholt: sie bleibt geplant, das nächste Speichern trägt die Sendezeit wieder ein", async () => {
  const { UndoSend, auftraege, oeffne } = werkstatt();
  const { win, at } = await oeffne("a");
  win.tippe("neu");
  await win.GenericSendMessage(MODUS.Now);
  UndoSend.undo(win);
  assert.deepEqual([win.gesendet.length, auftraege.has("a"), win.__mcPlan?.at], [0, true, at]);
  await win.GenericSendMessage(MODUS.AutoSaveAsDraft);
  assert.deepEqual(win.entwuerfe, [{ text: "neu", kopf: `${at} a` }]);
  assert.equal(auftraege.get("a").stale, true); // die alte Fassung geht nicht mehr hinaus
});

test("Geplante Mail, „Senden“ scheitert oder wird abgebrochen: Planung und Sendezeit bleiben, ein zweites Senden klappt", async () => {
  const { UndoSend, auftraege, oeffne } = werkstatt();
  UndoSend.delay = () => 0;
  const { win, at } = await oeffne("a");
  win.panne = "Server lehnt ab";
  await win.GenericSendMessage(MODUS.Now);
  await pause();
  assert.deepEqual([win.gesendet.length, auftraege.has("a"), win.__mcPlan?.at], [0, true, at]);
  win.panne = "";
  await win.GenericSendMessage(MODUS.Now);
  await pause();
  assert.deepEqual([win.gesendet.length, auftraege.size], [1, 0]);
});

test("Zwei geplante Mails offen: wird eine gesendet, bleibt die andere geplant", async () => {
  const { UndoSend, auftraege, oeffne } = werkstatt();
  UndoSend.delay = () => 0;
  const a = await oeffne("a"), b = await oeffne("b");
  await a.win.GenericSendMessage(MODUS.Now);
  await pause();
  assert.deepEqual([[...auftraege.keys()], b.win.__mcPlan?.at, b.kopf.get(KOPF)], [["b"], b.at, `${b.at} b`]);
});

test("Geplante Mail „als neu bearbeitet“ oder als Vorlage geöffnet: die Kopie übernimmt die Planung nicht, ihr Senden lässt sie stehen", async () => {
  for (const typ of [15, 10, 0]) {
    const { UndoSend, auftraege, oeffne } = werkstatt();
    UndoSend.delay = () => 0;
    const { win } = await oeffne("a", { typ });
    assert.equal(win.__mcPlan ?? null, null, String(typ));
    await win.GenericSendMessage(MODUS.Now);
    await pause();
    assert.deepEqual([win.gesendet.length, [...auftraege.keys()]], [1, ["a"]], String(typ));
  }
});

test("Geplante Mail als Vorlage gesichert: die Vorlage trägt keine Sendezeit, der nächste Entwurf wieder dieselbe", async () => {
  const { auftraege, oeffne } = werkstatt();
  const { win, at } = await oeffne("a");
  await alsVorlage(win);
  assert.deepEqual(win.vorlagen, [{ text: "alt", kopf: null }]);
  assert.deepEqual([auftraege.has("a"), win.__mcPlan?.at], [true, at]);
  await win.GenericSendMessage(MODUS.SaveAsDraft);
  assert.deepEqual(win.entwuerfe, [{ text: "alt", kopf: `${at} a` }]);
});

test("Geplante Mail geändert, als Vorlage gesichert und geschlossen: der geplante Entwurf bleibt liegen, Thunderbird fragt; „Speichern“ plant den neuen Text", async () => {
  const { auftraege, neuGeplant, oeffne } = werkstatt();
  const { win, at } = await oeffne("a");
  win.tippe("neu");
  await alsVorlage(win);
  await alsVorlage(win); // noch einmal: die Änderung fehlt der geplanten Mail weiterhin
  assert.deepEqual([win.geloescht, win.gMsgCompose.compFields.draftId], [[], "entwurf#a"]);
  win.antwort = "Abbrechen";
  assert.deepEqual([win.ComposeCanClose(), win.gefragt], [false, 1]);
  win.antwort = "Nicht speichern";
  assert.deepEqual([win.ComposeCanClose(), win.gefragt], [true, 2]);
  await pause();
  assert.deepEqual([neuGeplant.length, !!auftraege.get("a").stale], [0, false]); // verworfen: die alte Fassung gilt
  win.gCloseWindowAfterSave = true; // „Speichern“ in der Rückfrage
  await win.GenericSendMessage(MODUS.AutoSaveAsDraft);
  assert.deepEqual(neuGeplant, [["a", at, "neu"]]);
});

test("Geplante Mail als Vorlage gesichert: ohne Änderung oder nach dem Sichern als Entwurf keine Rückfrage", async () => {
  const { neuGeplant, oeffne } = werkstatt();
  const { win, at } = await oeffne("a");
  await alsVorlage(win);
  assert.deepEqual([win.ComposeCanClose(), win.gefragt, win.geloescht], [true, 0, []]);
  win.tippe("neu");
  await alsVorlage(win);
  await win.GenericSendMessage(MODUS.SaveAsDraft);
  assert.deepEqual([win.ComposeCanClose(), win.gefragt], [false, 0]); // plant neu und schließt danach selbst
  await pause();
  assert.deepEqual(neuGeplant, [["a", at, "neu"]]);
});

test("Geplante Mail als Vorlage gesichert, danach automatisch gespeichert: „Nicht speichern“ löscht den geplanten Entwurf nicht", async () => {
  const { oeffne } = werkstatt();
  const { win } = await oeffne("a");
  await alsVorlage(win);
  win.tippe("neu");
  await win.GenericSendMessage(MODUS.AutoSaveAsDraft);
  win.gAutoSaveKickedIn = true;
  assert.deepEqual([win.ComposeCanClose(), win.gefragt], [true, 1]);
  assert.equal(win.gAutoSaveKickedIn, false); // sonst riefe Thunderbird RemoveDraft auf
});

test("Entwurf aus einer früheren Fassung (ohne Auftrag) als Vorlage gesichert: er gilt auch währenddessen als offen und geht nicht unter der Hand hinaus", async () => {
  const { SendLater, context, oeffne } = werkstatt();
  Object.assign(SendLater, { jobFor: () => null, plannedAt: () => Date.now() - 1000 });
  const { win } = await oeffne("a");
  context.Services.wm.getEnumerator = () => [win];
  assert.equal(win.__mcPlan.job, null);
  const fertig = win.GenericSendMessage(MODUS.SaveAsTemplate);
  await pause();
  assert.deepEqual([win.gMsgCompose.compFields.draftId, SendLater.openDrafts().has("entwurf#a")], ["", true]); // mitten im Sichern
  await fertig;
  assert.deepEqual([[...SendLater.openDrafts()], win.geloescht], [["entwurf#a"], []]);
});

test("Geplante Mail als Vorlage gesichert: solange Thunderbirds Meldung „gespeichert“ offen ist oder das Sichern erst im zweiten Versuch glückt, bleibt der geplante Entwurf geschützt", async () => {
  for (const lage of ["Meldung", "zweiter Versuch", "beides"]) {
    const { SendLater, context, oeffne } = werkstatt();
    const { win } = await oeffne("a");
    context.Services.wm.getEnumerator = () => [win];
    win.nachholen = lage != "Meldung";
    if (lage != "zweiter Versuch") {
      win.meldung = () => new Promise(f => setTimeout(f, 120));
    }
    await win.GenericSendMessage(MODUS.SaveAsTemplate);
    assert.ok(SendLater.openDrafts().has("entwurf#a"), lage);
    await new Promise(f => setTimeout(f, 200)); // Thunderbirds Ende des Sicherns sicher vorbei
    assert.deepEqual([win.geloescht, win.gMsgCompose.compFields.draftId, win.zuhoerer.length], [[], "entwurf#a", 0], lage);
  }
});

test("Geplante Mail als Vorlage gesichert, im selben Augenblick gespeichert oder gesendet: beides wartet auf das Ende und trifft den geplanten Entwurf, nie die neue Vorlage", async () => {
  for (const modus of [MODUS.SaveAsDraft, MODUS.Now]) {
    const { UndoSend, auftraege, oeffne } = werkstatt();
    UndoSend.delay = () => 0;
    const { win } = await oeffne("a");
    const ziele = [], echt = win.CompleteGenericSendMessage;
    win.CompleteGenericSendMessage = m => {
      m == MODUS.SaveAsTemplate || ziele.push(win.gMsgCompose.compFields.draftId); // diesen Entwurf ersetzt oder löscht Thunderbird
      return echt(m);
    };
    let zweites;
    win.nachSichern = () => { zweites = win.GenericSendMessage(modus); };
    await alsVorlage(win);
    await zweites;
    await pause();
    assert.deepEqual([ziele, win.geloescht, win.vorlagen.length], [["entwurf#a"], [], 1], String(modus));
    assert.deepEqual([win.gesendet.length, auftraege.size], modus == MODUS.Now ? [1, 0] : [0, 1], String(modus));
  }
});

test("Geplante Mail, Sichern als Vorlage scheitert oder wird abgebrochen: der Entwurf bleibt zugeordnet, danach lässt sie sich speichern und senden", async () => {
  for (const art of ["sofort", "später", "abgebrochen"]) {
    const { UndoSend, auftraege, oeffne } = werkstatt();
    UndoSend.delay = () => 0;
    const { win } = await oeffne("a");
    win.tippe("neu");
    win[art == "abgebrochen" ? "panne" : "vorlagePanne"] = art;
    await win.GenericSendMessage(MODUS.SaveAsTemplate);
    assert.deepEqual([win.gMsgCompose.compFields.draftId, win.vorlagen.length, win.gContentChanged, win.zuhoerer.length], ["entwurf#a", 0, true, 0], art);
    win.panne = win.vorlagePanne = "";
    await win.GenericSendMessage(MODUS.SaveAsDraft);
    await win.GenericSendMessage(MODUS.Now);
    await pause();
    assert.deepEqual([win.entwuerfe.length, win.gesendet.map(g => g.text), auftraege.size], [1, ["neu"], 0], art);
  }
});

test("Geplante Mail, Sichern scheitert: die alte Fassung gilt trotzdem als veraltet, Schließen plant den Text im Fenster neu", async () => {
  const { auftraege, neuGeplant, oeffne } = werkstatt();
  const { win, at } = await oeffne("a");
  win.tippe("neu");
  win.panne = "Ordner voll";
  await win.GenericSendMessage(MODUS.SaveAsDraft);
  assert.deepEqual([auftraege.get("a").stale, auftraege.get("a").messageId, win.gContentChanged], [true, "a@x", true]);
  win.panne = "";
  await win.GenericSendMessage(MODUS.SaveAsDraft);
  assert.equal(win.ComposeCanClose(), false); // schließt erst nach dem Neuplanen
  await pause();
  assert.deepEqual(neuGeplant, [["a", at, "neu"]]);
});

test("Geplante Mail schließen: bei ungespeicherten Änderungen fragt Thunderbird; „Nicht speichern“ plant das Verworfene nie", async () => {
  const merker = {
    Kopf: w => { w.gContentChanged = true; }, Text: w => { w.gMsgCompose.bodyModified = true; }, Automatik: w => { w.gAutoSaveKickedIn = true; },
    Lesebestätigung: w => { w.gReceiptOptionChanged = true; }, Zustellung: w => { w.gDSNOptionChanged = true; },
  };
  for (const [name, setze] of Object.entries(merker)) {
    const { neuGeplant, oeffne } = werkstatt();
    const { win } = await oeffne("a");
    await win.GenericSendMessage(MODUS.SaveAsDraft); // alte Fassung ist veraltet
    setze(win);
    win.antwort = "Abbrechen";
    assert.equal(win.ComposeCanClose(), false, name);
    win.antwort = "Nicht speichern";
    assert.equal(win.ComposeCanClose(), true, name);
    await pause();
    assert.deepEqual([win.gefragt, neuGeplant.length], [2, 0], name);
  }
});

test("Geplante Mail: während des Planens lässt sich das Fenster nicht schließen, Thunderbird fragt nicht einmal", async () => {
  const { oeffne } = werkstatt();
  const { win } = await oeffne("a");
  win.tippe("neu");
  win.__mcScheduling = true;
  assert.deepEqual([win.ComposeCanClose(), win.gefragt], [false, 0]);
});

test("Geplante Mail offen beim Update ohne Neustart: der Abbau gibt Thunderbirds Funktionen zurück, die neue Fassung übernimmt Planung und Vormerkung", async () => {
  const { SendLater, auftraege, neuGeplant, oeffne } = werkstatt();
  const abbau = new Set();
  const { win, at } = await oeffne("a", { cleanups: abbau });
  win.tippe("neu");
  await win.GenericSendMessage(MODUS.SaveAsDraft);
  abbau.forEach(f => f());
  assert.ok(win.GenericSendMessage === win.original.senden && win.ComposeCanClose === win.original.schliessen);
  assert.equal(win.__mcPlan, null);
  await SendLater.edit(win, new Set());
  assert.deepEqual([win.__mcPlan?.at, auftraege.get("a").stale], [at, true]);
  assert.equal(win.ComposeCanClose(), false);
  await pause();
  assert.deepEqual(neuGeplant, [["a", at, "neu"]]);
});
