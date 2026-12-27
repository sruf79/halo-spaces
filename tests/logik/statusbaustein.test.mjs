// Balken und Text unten in der Seitenleiste (api/statusbaustein.js): Zustandslogik ohne Oberfläche, Uhr als Parameter
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";

function teil(opts) {
  const { context } = lade(opts);
  const namen = ["statusNeu", "statusMelden", "statusAnzeige", "statusZeile", "statusMailProzent", "statusKurz", "statusKurzLaden",
    "statusSteuerung", "statusQuelleMail", "statusComposeLage", "statusFokusEntfernen", "StatusBaustein", "KontoStatus", "STATUS_WARTEN", "STATUS_HALTEN"];
  return Object.fromEntries(namen.map(n => [n, vm.runInContext(n, context)]));
}

test("Statusbaustein: unter 0,5 s erscheint nichts, auch kein Ende", () => {
  const { statusNeu, statusMelden, statusAnzeige } = teil();
  const z = statusNeu();
  statusMelden(z, "import", { start: true, text: "Importing Inbox…" }, 0);
  assert.equal(statusAnzeige(z, 0).phase, "weg");
  assert.equal(statusAnzeige(z, 0).naechste, 500);
  assert.equal(statusAnzeige(z, 499).phase, "weg");
  statusMelden(z, "import", { stopp: true }, 400);
  for (const t of [400, 500, 1000, 3000]) {
    assert.equal(statusAnzeige(z, t).phase, "weg", `bei ${t} ms`);
  }
});

test("Statusbaustein: nach 0,5 s sichtbar; die Mail wartet nicht doppelt (Thunderbird hat schon 0,5 s gewartet)", () => {
  const { statusNeu, statusMelden, statusAnzeige } = teil();
  const z = statusNeu();
  statusMelden(z, "import", { start: true, text: "Importing Inbox…" }, 0);
  const a = statusAnzeige(z, 500);
  assert.equal(a.phase, "laeuft");
  assert.equal(a.text, "Importing Inbox…");
  assert.equal(a.prozent, null); // ohne Prozentwert: gleitendes Stück
  const m = statusNeu();
  statusMelden(m, "mail", { start: true, warten: 0, standard: "Checking for Mail…" }, 10);
  assert.deepEqual({ ...statusAnzeige(m, 10), naechste: null }, { phase: "laeuft", prozent: null, text: "Checking for Mail…", fehler: false, naechste: null });
});

test("Statusbaustein: ein leerer Text beendet nichts und löscht den Text nicht (Import leert Thunderbirds Leiste)", () => {
  const { statusNeu, statusMelden, statusAnzeige } = teil();
  const z = statusNeu();
  statusMelden(z, "mail", { start: true, warten: 0 }, 0);
  statusMelden(z, "mail", { text: "Downloading message 3 of 12" }, 100);
  statusMelden(z, "mail", { text: "" }, 200);
  statusMelden(z, "mail", { text: "   " }, 300);
  const a = statusAnzeige(z, 5000);
  assert.equal(a.phase, "laeuft");
  assert.equal(a.text, "Downloading message 3 of 12");
});

test("Statusbaustein: am Ende voller Balken mit dem letzten Text 3 s, dann weg; spät gemeldeter Schlusstext zählt", () => {
  const { statusNeu, statusMelden, statusAnzeige } = teil();
  const z = statusNeu();
  statusMelden(z, "mail", { start: true, warten: 0, prozent: 40 }, 0);
  assert.equal(statusAnzeige(z, 0).prozent, 40);
  statusMelden(z, "mail", { text: "No new messages" }, 900);
  statusMelden(z, "mail", { stopp: true }, 1000);
  const a = statusAnzeige(z, 1000);
  assert.deepEqual({ ...a }, { phase: "fertig", prozent: 100, text: "No new messages", fehler: false, naechste: 4000 });
  assert.equal(statusAnzeige(z, 3999).phase, "fertig");
  assert.equal(statusAnzeige(z, 4000).phase, "weg");
  // Text nach dem Stopp (Thunderbird meldet ihn erst danach)
  const s = statusNeu();
  statusMelden(s, "mail", { start: true, warten: 0 }, 0);
  statusMelden(s, "mail", { stopp: true }, 800);
  statusMelden(s, "mail", { text: "No new messages" }, 900);
  assert.equal(statusAnzeige(s, 1000).text, "No new messages");
});

test("Statusbaustein: Neues während der 3 s läuft ohne Lücke weiter, auch vor 0,5 s", () => {
  const { statusNeu, statusMelden, statusAnzeige } = teil();
  const z = statusNeu();
  statusMelden(z, "import", { start: true, text: "Importing Inbox…" }, 0);
  statusMelden(z, "import", { text: "Import finished.", stopp: true }, 2000);
  assert.equal(statusAnzeige(z, 2500).phase, "fertig");
  statusMelden(z, "archiv", { start: true, text: "Archiving Sent…" }, 2500);
  const a = statusAnzeige(z, 2510);
  assert.equal(a.phase, "laeuft");
  assert.equal(a.text, "Archiving Sent…");
});

test("Statusbaustein: zwei Vorgänge – ein Balken mit dem Mittel und dem Text des jüngsten; endet einer, läuft der andere", () => {
  const { statusNeu, statusMelden, statusAnzeige } = teil();
  const z = statusNeu();
  statusMelden(z, "mail", { start: true, warten: 0, prozent: 20, text: "Downloading message 1 of 5" }, 0);
  statusMelden(z, "import", { start: true, prozent: 60, text: "Importing Inbox…" }, 1000);
  let a = statusAnzeige(z, 1000);
  assert.equal(a.phase, "laeuft");
  assert.equal(a.prozent, 40);
  assert.equal(a.text, "Importing Inbox…");
  // einer ohne bekannten Anteil zählt nicht ins Mittel
  statusMelden(z, "import", { prozent: null }, 1100);
  assert.equal(statusAnzeige(z, 1100).prozent, 20);
  statusMelden(z, "import", { stopp: true }, 1200);
  a = statusAnzeige(z, 1200);
  assert.equal(a.phase, "laeuft");
  assert.equal(a.text, "Downloading message 1 of 5");
  statusMelden(z, "mail", { stopp: true }, 1300);
  assert.equal(statusAnzeige(z, 1300).phase, "fertig");
});

test("Statusbaustein: gescheitert – am Ende „Unable to connect“ statt des letzten Texts", () => {
  const { statusNeu, statusMelden, statusAnzeige, statusZeile } = teil();
  const z = statusNeu();
  statusMelden(z, "mail", { start: true, warten: 0, standard: "Checking for Mail…" }, 0);
  assert.equal(statusZeile(statusAnzeige(z, 0)), "Checking for Mail…");
  statusMelden(z, "mail", { fehler: true }, 300);
  statusMelden(z, "mail", { text: "No new messages", stopp: true }, 600);
  const a = statusAnzeige(z, 600);
  assert.equal(a.phase, "fertig");
  assert.equal(a.fehler, true);
  assert.equal(statusZeile(a), "Unable to connect");
  assert.equal(statusZeile(statusAnzeige(z, 4000)), "");
  // der nächste Lauf beginnt ohne Fehler
  statusMelden(z, "mail", { start: true, warten: 0 }, 5000);
  statusMelden(z, "mail", { text: "No new messages", stopp: true }, 5600);
  assert.equal(statusZeile(statusAnzeige(z, 5600)), "No new messages");
});

test("Statusbaustein: alter Text gilt nicht für einen späteren Lauf, Text kurz vor dem verzögerten Start schon", () => {
  const { statusNeu, statusMelden, statusAnzeige } = teil();
  const z = statusNeu();
  statusMelden(z, "mail", { text: "3 messages moved" }, 0);
  statusMelden(z, "mail", { start: true, warten: 0, standard: "Checking for Mail…" }, 5000);
  assert.equal(statusAnzeige(z, 5000).text, "Checking for Mail…");
  statusMelden(z, "mail", { stopp: true }, 5100);
  statusMelden(z, "mail", { text: "Connecting to 127.0.0.1…" }, 9000);
  statusMelden(z, "mail", { start: true, warten: 0 }, 9500);
  assert.equal(statusAnzeige(z, 9500).text, "Connecting to 127.0.0.1…");
});

test("Statusbaustein: Fortschritt wie Thunderbird (Mittel der laufenden Vorgänge, 0 = unbekannt)", () => {
  const { statusMailProzent } = teil();
  assert.equal(statusMailProzent([], -1, 1), null);
  assert.equal(statusMailProzent([], 0, 1), null);
  assert.equal(statusMailProzent([], 40, 1), 40);
  assert.equal(statusMailProzent([{ state: 1, percentComplete: 20 }, { state: 1, percentComplete: -1 }, { state: 3, percentComplete: 90 }], 60, 1), 40);
  assert.equal(statusMailProzent([{ state: 1, percentComplete: 150 }], -1, 1), 100);
});

test("Statusbaustein: „No new messages“ nach Thunderbirds eigenen Sätzen in seiner Sprache, sonst unverändert", () => {
  const { statusKurz, statusKurzLaden } = teil();
  const saetze = { imapNoNewMessages: "There are no new messages on the server.", noNewMessages: "There are no new messages." };
  const kurz = statusKurzLaden((bundle, key) => saetze[key], t => t);
  assert.equal(statusKurz("There are no new messages on the server.", kurz), "No new messages");
  assert.equal(statusKurz(" There are no new messages. ", kurz), "No new messages");
  assert.equal(statusKurz("Es gibt keine neuen Nachrichten auf dem Server.", kurz), "Es gibt keine neuen Nachrichten auf dem Server.");
  const de = statusKurzLaden((bundle, key) => (key == "imapNoNewMessages" ? "Es gibt keine neuen Nachrichten auf dem Server." : null), t => `de:${t}`);
  assert.equal(statusKurz("Es gibt keine neuen Nachrichten auf dem Server.", de), "de:No new messages");
  // fehlt ein Text in einer Version, bleibt der lange
  const leer = statusKurzLaden(() => {
    throw new Error("fehlt");
  });
  assert.equal(statusKurz("There are no new messages.", leer), "There are no new messages.");
});

test("Statusbaustein: Steuerung zeichnet bei jeder Meldung und stellt den Zeitgeber auf die nächste Änderung", () => {
  const { statusSteuerung } = teil();
  let jetzt = 0;
  const timers = [];
  const s = statusSteuerung({ jetzt: () => jetzt, spaeter: (fn, ms) => (timers.push({ fn, at: jetzt + ms }), timers.length), abbrechen: id => (timers[id - 1].fn = null) });
  const gesehen = [];
  s.beobachten(a => gesehen.push(`${a.phase}:${a.text}`));
  s.melden("import", { start: true, text: "Importing Inbox…" });
  assert.deepEqual(gesehen, ["weg:"]);
  assert.equal(timers.at(-1).at, 500);
  jetzt = 500;
  timers.at(-1).fn();
  assert.deepEqual(gesehen.at(-1), "laeuft:Importing Inbox…");
  jetzt = 2000;
  s.melden("import", { text: "Import finished.", stopp: true });
  assert.equal(gesehen.at(-1), "fertig:Import finished.");
  assert.equal(timers.at(-1).at, 5000);
  jetzt = 5000;
  timers.at(-1).fn();
  assert.equal(gesehen.at(-1), "weg:");
  s.stop();
  s.melden("import", { start: true });
  assert.equal(gesehen.length, 4); // nach stop keine Hörer mehr
});

test("Statusbaustein: Quelle Mail umhüllt MsgStatusFeedback einmal, leerer Text beendet nichts, Abschalten stellt alles her", () => {
  const { statusSteuerung, statusQuelleMail } = teil();
  const proto = {
    showStatusString(t) { this.log.push(`text:${t}`); },
    _startMeteors() { this._meteorsSpinning = true; this.updateProgress(); },
    _stopMeteors() { this.showStatusString(""); this._meteorsSpinning = false; this._statusFeedbackProgress = -1; this.updateProgress(); },
    updateProgress() {},
    onAddedActivity() {},
  };
  const fb = Object.assign(Object.create(proto), { log: [], _activeProcesses: [], _statusFeedbackProgress: -1, _meteorsSpinning: false });
  const w = { MsgStatusFeedback: fb, addEventListener() {}, removeEventListener() {} };
  let jetzt = 0;
  const s = statusSteuerung({ jetzt: () => jetzt, spaeter: () => 1, abbrechen() {} });
  const kurz = new Map([["There are no new messages on the server.", "No new messages"]]);
  const aus = statusQuelleMail(w, s, kurz);
  const huelle = fb.showStatusString;
  statusQuelleMail(w, s, kurz)(); // zweites Mal: nichts umhüllt, sein Abschalten ändert nichts
  assert.equal(fb.showStatusString, huelle);
  assert.equal(fb.__mcStatus, true);
  fb._startMeteors();
  assert.equal(s.anzeige().phase, "laeuft");
  assert.equal(s.anzeige().text, "Checking for Mail…");
  fb._statusFeedbackProgress = 30;
  fb.updateProgress();
  assert.equal(s.anzeige().prozent, 30);
  fb.showStatusString("Downloading message 2 of 4");
  fb.showStatusString("");
  assert.equal(s.anzeige().phase, "laeuft");
  assert.equal(s.anzeige().text, "Downloading message 2 of 4");
  fb.showStatusString("There are no new messages on the server.");
  jetzt = 700;
  fb._stopMeteors();
  assert.deepEqual([s.anzeige().phase, s.anzeige().text, s.anzeige().prozent], ["fertig", "No new messages", 100]);
  assert.ok(fb.log.includes("text:"), "Thunderbirds Original lief weiter");
  aus();
  assert.deepEqual(Object.keys(fb).filter(k => !["log", "_activeProcesses", "_statusFeedbackProgress", "_meteorsSpinning"].includes(k)), []);
  assert.equal(fb.showStatusString, proto.showStatusString);
});

test("Statusbaustein: in Ruhe fängt der unsichtbare Text keine Maus ab (Klick, Mausrad, Ablegen gehen an die Ordnerliste)", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../../chrome/userChrome.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const regeln = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, rumpf]) => ({ sel: sel.trim(), rumpf }));
  const text = regeln.filter(r => r.sel.includes(".mc-status-text") && /pointer-events\s*:\s*auto/.test(r.rumpf));
  assert.ok(text.length >= 1, "Text bekommt im laufenden Zustand die Maus (Tooltip)");
  for (const r of text) {
    assert.match(r.sel, /data-phase="laeuft"\]/, `nur bei laufendem oder fertigem Baustein: ${r.sel}`);
    assert.match(r.sel, /data-phase="fertig"\]/, `nur bei laufendem oder fertigem Baustein: ${r.sel}`);
  }
  const stueck = regeln.find(r => r.sel == "#folderPane > .mc-status");
  assert.match(stueck.rumpf, /pointer-events\s*:\s*none/);
});

test("Statusbaustein: scheitert neben einem Import ein einzelner Abruf, endet der Import trotzdem mit seinem Text", () => {
  const { statusNeu, statusMelden, statusAnzeige, statusZeile } = teil();
  const z = statusNeu();
  statusMelden(z, "import", { start: true, text: "Importing Inbox…" }, 0);
  // erster Abruf scheitert
  statusMelden(z, "mail", { start: true, warten: 0 }, 1000);
  statusMelden(z, "mail", { fehler: true }, 1200);
  statusMelden(z, "mail", { stopp: true }, 1500);
  assert.equal(statusAnzeige(z, 1500).phase, "laeuft");
  // späterer Abruf gelingt
  statusMelden(z, "mail", { start: true, warten: 0 }, 5000);
  statusMelden(z, "mail", { text: "No new messages", stopp: true }, 5600);
  statusMelden(z, "import", { text: "Import finished.", stopp: true }, 9000);
  let a = statusAnzeige(z, 9000);
  assert.equal(a.phase, "fertig");
  assert.equal(a.fehler, false);
  assert.equal(statusZeile(a), "Import finished.");
  // auch ohne späteren Abruf: das Ende des Imports zählt, nicht der gescheiterte Abruf dazwischen
  const y = statusNeu();
  statusMelden(y, "archiv", { start: true, text: "Archiving Sent…" }, 0);
  statusMelden(y, "mail", { start: true, warten: 0 }, 1000);
  statusMelden(y, "mail", { fehler: true, stopp: true }, 1500);
  statusMelden(y, "archiv", { text: "Archived.", stopp: true }, 4000);
  assert.equal(statusZeile(statusAnzeige(y, 4000)), "Archived.");
  // scheitert der Abruf, der zuletzt endet, steht „Unable to connect“
  const x = statusNeu();
  statusMelden(x, "import", { start: true, text: "Importing Inbox…" }, 0);
  statusMelden(x, "mail", { start: true, warten: 0 }, 1000);
  statusMelden(x, "import", { text: "Import finished.", stopp: true }, 2000);
  statusMelden(x, "mail", { fehler: true }, 2500);
  statusMelden(x, "mail", { stopp: true }, 3000);
  a = statusAnzeige(x, 3000);
  assert.equal(a.fehler, true);
  assert.equal(statusZeile(a), "Unable to connect");
});

// kleines Fenster mit Ereignissen (nur was statusAnmelden und statusStueck brauchen)
function fakeFenster(extra = {}) {
  const hoerer = new Map();
  return Object.assign({
    closed: false,
    setTimeout: () => 1,
    clearTimeout() {},
    document: { getElementById: () => null },
    addEventListener(typ, fn) { (hoerer.get(typ) || hoerer.set(typ, new Set()).get(typ)).add(fn); },
    removeEventListener(typ, fn) { hoerer.get(typ)?.delete(fn); },
    feuern(typ) { for (const fn of [...(hoerer.get(typ) || [])]) fn(); hoerer.delete(typ); },
  }, extra);
}

test("Statusbaustein: Fenster zu meldet die Hörer am Kontodienst und an der Steuerung ab, auch mitten im Abruf", () => {
  const { context } = lade();
  const [statusAnmelden, statusStueck, KontoStatus, StatusBaustein] =
    ["statusAnmelden", "statusStueck", "KontoStatus", "StatusBaustein"].map(n => vm.runInContext(n, context));
  const proto = { showStatusString() {}, _startMeteors() { this._meteorsSpinning = true; }, _stopMeteors() { this._meteorsSpinning = false; }, updateProgress() {}, onAddedActivity() {} };
  const fb = Object.assign(Object.create(proto), { _activeProcesses: [], _statusFeedbackProgress: -1, _meteorsSpinning: false });
  const w = fakeFenster({ MsgStatusFeedback: fb });
  const vorher = KontoStatus.hoerer.size;
  const s = statusAnmelden(w, () => {});
  assert.ok(s);
  fb._startMeteors();
  assert.ok(KontoStatus.hoerer.size > vorher, "während des Abrufs angemeldet");
  // Mail-Tab (about:3pane) mit Baustein; zu: kein Hörer mehr an der Steuerung
  const erzeugt = [];
  const el = () => { const e = { dataset: {}, style: {}, classList: { contains: () => false }, setAttribute() {}, toggleAttribute() {}, append() {}, remove() {} }; erzeugt.push(e); return e; };
  const pane = { ...el(), querySelector: () => null };
  const tab = fakeFenster({ document: { getElementById: id => (id == "folderPane" ? pane : null), createElement: el }, MutationObserver: class { observe() {} disconnect() {} } });
  statusStueck(tab, s);
  const stueck = erzeugt.find(e => e.className == "mc-status");
  assert.equal(stueck.dataset.phase, "laeuft", "der Baustein des Tabs zeichnet mit");
  fb._stopMeteors();
  s.melden("import", { start: true, warten: 0 });
  assert.equal(stueck.dataset.phase, "laeuft");
  s.melden("import", { stopp: true });
  tab.feuern("unload");
  stueck.dataset.phase = "weg";
  s.melden("import", { start: true, warten: 0 });
  assert.equal(stueck.dataset.phase, "weg", "nach dem Schließen des Tabs zeichnet die Steuerung ihn nicht mehr");
  s.melden("import", { stopp: true });
  fb._startMeteors();
  // Hauptfenster zu, mitten im Abruf
  w.closed = true;
  w.feuern("unload");
  assert.equal(KontoStatus.hoerer.size, vorher, "kein Hörer mehr am Kontodienst");
  assert.equal(StatusBaustein.fuer(w), null);
});

test("Verfassen: automatisches Sichern zeigt nie etwas, Senden sofort, Speichern von Hand und Später senden erst nach 0,5 s", () => {
  const { statusComposeLage } = teil();
  const grund = { sichtbar: true, senden: false, speichern: false, auto: false, spaeter: false, wert: null, text: "" };
  assert.equal(statusComposeLage({ ...grund, speichern: true, auto: true }), null);
  assert.equal(statusComposeLage({ ...grund, senden: true, auto: true }), null);
  assert.equal(statusComposeLage({ ...grund }), null); // nichts läuft
  assert.equal(statusComposeLage({ ...grund, speichern: true, sichtbar: false }), null); // Thunderbirds Balken aus = Ende
  assert.equal(statusComposeLage({ ...grund, senden: true }).warten, 0);
  assert.equal(statusComposeLage({ ...grund, speichern: true }).warten, 500);
  assert.equal(statusComposeLage({ ...grund, senden: true, spaeter: true }).warten, 500);
  const l = statusComposeLage({ ...grund, speichern: true, wert: 40, text: "Copying message to Drafts…" });
  assert.deepEqual({ ...l }, { warten: 500, prozent: 40, text: "Copying message to Drafts…" });
  assert.equal(statusComposeLage({ ...grund, speichern: true, wert: 0 }).prozent, null); // 0 = unbekannt, gleitendes Stück
});

test("Verfassen: Speichern unter 0,5 s zeigt nichts, länger zeigt Balken und Text, am Ende sofort weg ohne die 3 s", () => {
  const { statusNeu, statusMelden, statusAnzeige, statusComposeLage } = teil();
  const z = statusNeu();
  const l = statusComposeLage({ sichtbar: true, senden: false, speichern: true, auto: false, spaeter: false, wert: 20, text: "Saving…" });
  statusMelden(z, "verfassen", { text: l.text, prozent: l.prozent, start: true, warten: l.warten }, 0);
  assert.equal(statusAnzeige(z, 499).phase, "weg");
  assert.equal(statusAnzeige(z, 500).phase, "laeuft");
  assert.equal(statusAnzeige(z, 500).text, "Saving…");
  statusMelden(z, "verfassen", { stopp: true }, 900);
  z.ende = null; // der Baustein im Verfassen-Fenster hält das Ende nicht
  assert.equal(statusAnzeige(z, 900).phase, "weg");
  // vorher beendet: gar nicht gezeigt
  const k = statusNeu();
  statusMelden(k, "verfassen", { start: true, warten: 500 }, 0);
  statusMelden(k, "verfassen", { stopp: true }, 300);
  assert.equal(statusAnzeige(k, 300).phase, "weg");
  assert.equal(statusAnzeige(k, 600).phase, "weg");
});

test("Verfassen: der Eintrag der Statusleiste verlässt den Fokusring (F6 läuft einmal rundherum)", () => {
  const { statusFokusEntfernen } = teil();
  const bereiche = [{ root: { id: "messageArea" } }, { root: { id: "attachmentArea" } }, { root: { id: "status-bar" } }];
  const r = statusFokusEntfernen(bereiche);
  assert.equal(r.index, 2);
  assert.deepEqual(bereiche.map(a => a.root.id), ["messageArea", "attachmentArea"]);
  assert.equal(statusFokusEntfernen(bereiche), null); // zweiter Aufruf findet nichts
  assert.equal(statusFokusEntfernen(undefined), null);
});
