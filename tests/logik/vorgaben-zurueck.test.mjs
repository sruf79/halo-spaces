// Einmalige Vorgaben und ihr Rückweg (api/oberflaeche.js): Mails öffnen im eigenen Fenster, PDF im Systemprogramm.
// Abschalten stellt den früheren Wert her, eine spätere eigene Wahl bleibt
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";

const PREF = "mail.openMessageBehavior", FENSTER = 0, TAB = 2;

function oeffnen(prefs) {
  const x = lade({ prefs });
  x.context.ChromeUtils.importESModule = () => ({ MailConsts: { OpenMessageBehavior: { NEW_WINDOW: FENSTER, NEW_TAB: TAB } } });
  const start = () => {
    const ich = Object.assign(Object.create(x.CardEnhancer.prototype), { restorers: [] });
    ich.openMessageInWindowOnce();
    return () => ich.restorers.forEach(fn => fn());
  };
  return { start, prefs: x.prefs };
}

test("Mails öffnen: einmal auf „Fenster“, Abschalten stellt Thunderbirds Standard bzw. den eigenen Wert her", () => {
  const a = oeffnen({});
  const aus = a.start();
  assert.equal(a.prefs.get(PREF), FENSTER);
  aus();
  assert.deepEqual([...a.prefs.keys()], []); // keine Reste, das nächste Einschalten stellt wieder um
  const b = oeffnen({ [PREF]: TAB });
  b.start()();
  assert.deepEqual([...b.prefs], [[PREF, TAB]]);
  b.start();
  assert.equal(b.prefs.get(PREF), FENSTER);
});

test("Mails öffnen: danach selbst umgestellt bleibt es, auch nach Neustart und Aus- und Einschalten", () => {
  const a = oeffnen({});
  const aus = a.start();
  a.prefs.set(PREF, TAB);
  const aus2 = a.start(); // Neustart
  assert.equal(a.prefs.get(PREF), TAB);
  aus();
  aus2();
  assert.equal(a.prefs.get(PREF), TAB);
  a.start();
  assert.equal(a.prefs.get(PREF), TAB);
});

test("Mails öffnen: nach einem Neustart kennt das Abschalten noch den Wert von vor dem ersten Start", () => {
  const a = oeffnen({ [PREF]: TAB });
  a.start();
  a.start()();
  assert.equal(a.prefs.get(PREF), TAB);
});

const INTERN = 3, SYSTEM = 4, SPEICHERN = 0;
function pdf({ aktion = INTERN, fragen = false, programm = true } = {}) {
  const x = lade();
  const info = { preferredAction: aktion, alwaysAskBeforeHandling: fragen, hasDefaultHandler: programm };
  let gespeichert = 0;
  x.context.Ci.nsIHandlerInfo = { handleInternally: INTERN, useSystemDefault: SYSTEM, saveToDisk: SPEICHERN };
  x.context.Cc["@mozilla.org/mime;1"] = { getService: () => ({ getFromTypeAndExtension: () => info }) };
  x.context.Cc["@mozilla.org/uriloader/handler-service;1"] = { getService: () => ({ store: () => gespeichert++ }) };
  const start = () => {
    const ich = Object.assign(Object.create(x.CardEnhancer.prototype), { restorers: [] });
    ich.pdfInSystemViewerOnce();
    return () => ich.restorers.forEach(fn => fn());
  };
  return { start, info, prefs: x.prefs, gespeichert: () => gespeichert };
}

test("PDF: Thunderbirds eigene Anzeige wird zum Systemprogramm, Abschalten stellt sie her, erneutes Einschalten wieder um", () => {
  const p = pdf();
  const aus = p.start();
  assert.deepEqual([p.info.preferredAction, p.gespeichert()], [SYSTEM, 1]);
  aus();
  assert.deepEqual([p.info.preferredAction, p.gespeichert(), p.prefs.size], [INTERN, 2, 0]);
  p.start();
  assert.equal(p.info.preferredAction, SYSTEM);
});

test("PDF: eigene Wahl („Fragen“, „Speichern“) bleibt beim Einschalten und beim Abschalten", () => {
  for (const wahl of [{ fragen: true }, { aktion: SPEICHERN }]) {
    const p = pdf(wahl);
    p.start()();
    assert.deepEqual([p.info.preferredAction, p.info.alwaysAskBeforeHandling, p.gespeichert()], [wahl.aktion ?? INTERN, !!wahl.fragen, 0]);
  }
});

test("PDF: nach dem Umstellen selbst geändert bleibt die Wahl beim Abschalten und danach", () => {
  const p = pdf();
  const aus = p.start();
  p.info.preferredAction = SPEICHERN;
  aus();
  assert.equal(p.info.preferredAction, SPEICHERN);
  p.start();
  assert.equal(p.info.preferredAction, SPEICHERN);
});

test("PDF: ohne Standardprogramm bleibt Thunderbirds Anzeige; kommt eines dazu, stellt der nächste Start um", () => {
  const p = pdf({ programm: false });
  p.start()();
  assert.deepEqual([p.info.preferredAction, p.prefs.size], [INTERN, 0]);
  p.info.hasDefaultHandler = true;
  p.start();
  assert.equal(p.info.preferredAction, SYSTEM);
});
