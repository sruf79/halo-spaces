// Balken und Text unten in der Seitenleiste (api/statusbaustein.js): Grenzfälle der Zustandslogik, Fehler und Texte
// aus Thunderbirds Mail-Abruf, Zeile im Listenkopf und Baustein im Verfassen-Fenster (kleines DOM)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";
import { fenster, el } from "./minidom.mjs";

function teil() {
  const { context } = lade();
  context.log = () => {};
  const namen = ["statusNeu", "statusMelden", "statusAnzeige", "statusAktive", "statusZeile", "statusMailProzent", "statusKurz", "statusSteuerung", "statusQuelleMail",
    "statusMailVersteckt", "statusKopfKonten", "statusKopf", "statusCompose", "StatusBaustein", "KontoStatus"];
  return { context, ...Object.fromEntries(namen.map(n => [n, vm.runInContext(n, context)])) };
}

test("Statusbaustein: Prozent in den Grenzen, 0, negativ und unlesbar heißen „unbekannt“, ohne Angabe bleibt der Wert", () => {
  const { statusNeu, statusMelden, statusAnzeige } = teil();
  const z = statusNeu();
  const nach = a => statusAnzeige(statusMelden(z, "import", a, 10), 10).prozent;
  statusMelden(z, "import", { start: true, warten: 0 }, 0);
  assert.equal(nach({ prozent: 250 }), 100);
  assert.equal(nach({ text: "weiter" }), 100);
  for (const p of [0, -3, "x", undefined, null]) {
    nach({ prozent: 50 });
    assert.equal(nach({ prozent: p }), null, String(p));
  }
  assert.equal(nach({ prozent: "12.5" }), 12.5);
});

test("Statusbaustein: Stopp ohne Start und doppelter Start ändern nichts, falsche Wartezeit fällt auf 0,5 s zurück", () => {
  const { statusNeu, statusMelden, statusAnzeige, statusAktive } = teil();
  const z = statusNeu();
  statusMelden(z, "import", { stopp: true }, 0);
  statusMelden(z, "import", { fehler: true }, 0);
  assert.equal(statusAnzeige(z, 0).phase, "weg");
  statusMelden(z, "import", { start: true, warten: NaN }, 1000);
  assert.equal(statusAnzeige(z, 1000).naechste, 1500);
  statusMelden(z, "import", { start: true, warten: 0 }, 1400); // läuft schon: Beginn bleibt
  assert.equal(statusAnzeige(z, 1499).phase, "weg");
  assert.equal(statusAnzeige(z, 1500).phase, "laeuft");
  assert.equal(statusAktive(z).length, 1);
  const y = statusNeu();
  statusMelden(y, "import", { start: true, warten: -100 }, 0);
  assert.equal(statusAnzeige(y, 0).phase, "laeuft");
  statusMelden(y, "import", null, 0); // ohne Angaben: kein Abbruch
});

test("Statusbaustein: nach einem gescheiterten Ende ändert ein später Text nichts, ein Text einer anderen Quelle auch nicht", () => {
  const { statusNeu, statusMelden, statusAnzeige, statusZeile } = teil();
  const z = statusNeu();
  statusMelden(z, "mail", { start: true, warten: 0 }, 0);
  statusMelden(z, "mail", { fehler: true, stopp: true }, 600);
  statusMelden(z, "mail", { text: "No new messages" }, 700);
  assert.equal(statusZeile(statusAnzeige(z, 700)), "Unable to connect");
  const y = statusNeu();
  statusMelden(y, "import", { start: true, warten: 0 }, 0);
  statusMelden(y, "import", { text: "Import finished.", stopp: true }, 600);
  statusMelden(y, "mail", { text: "3 messages moved" }, 700);
  assert.equal(statusZeile(statusAnzeige(y, 700)), "Import finished.");
});

test("Statusbaustein: kurzer Vorgang neben einem sichtbaren zeigt sein Ende, allein nicht", () => {
  const { statusNeu, statusMelden, statusAnzeige } = teil();
  const z = statusNeu();
  statusMelden(z, "mail", { start: true, warten: 0 }, 0);
  statusMelden(z, "import", { start: true, text: "Importing…" }, 100);
  statusMelden(z, "mail", { stopp: true }, 200);
  statusMelden(z, "import", { text: "Import finished.", stopp: true }, 250);
  assert.equal(statusAnzeige(z, 250).phase, "fertig");
  assert.equal(statusAnzeige(z, 250).text, "Import finished.");
});

// „mehrere Vorgänge ergeben einen Balken mit dem Mittel und dem Text des jüngsten“ (zuletzt gestartet). Läuft der Balken
// schon, wird der Beginn des neuen Vorgangs um seine Wartezeit zurückdatiert (damit er ohne Lücke erscheint); danach
// wird auch sortiert, der eben gestartete Import gilt so als älter als ein Abruf, der 0,2 s vorher begann
bekannterFehler("Statusbaustein: startet ein Import kurz nach einem Abruf, steht sein Text im Balken (jüngster Vorgang)", () => {
  const { statusNeu, statusMelden, statusAnzeige } = teil();
  const z = statusNeu();
  statusMelden(z, "mail", { start: true, warten: 0, text: "Downloading message 1 of 5" }, 1000);
  statusMelden(z, "import", { start: true, text: "Importing Inbox…" }, 1200);
  assert.equal(statusAnzeige(z, 1200).text, "Importing Inbox…");
});

test("Statusbaustein: Zeile ohne Anzeige leer, Fehler zählt erst am Ende", () => {
  const { statusZeile, statusKurz, statusMailProzent } = teil();
  assert.equal(statusZeile(null), "");
  assert.equal(statusZeile({ phase: "weg", text: "x" }), "");
  assert.equal(statusZeile({ phase: "laeuft", text: "Downloading…", fehler: true }), "Downloading…");
  assert.equal(statusZeile({ phase: "fertig", text: "", fehler: false }), "");
  assert.equal(statusKurz(null, null), "");
  assert.equal(statusKurz(" Text ", undefined), "Text");
  // ohne Liste der Vorgänge und mit ungültigem allgemeinen Wert
  assert.equal(statusMailProzent(null), null);
  assert.equal(statusMailProzent([null, { state: 1, percentComplete: 30 }], null), 30);
});

test("Statusbaustein: Meldungen ohne Fenster (Import, Archivieren) erreichen jedes Hauptfenster, auch wenn eines scheitert", () => {
  const { StatusBaustein } = teil();
  const gesehen = [];
  StatusBaustein.steuerungen.set("kaputt", { melden() {
    throw new Error("Fenster weg");
  } });
  StatusBaustein.steuerungen.set("gut", { melden: (q, a) => gesehen.push([q, a.text]) });
  StatusBaustein.melden("import", { text: "Importing…" });
  assert.deepEqual(gesehen, [["import", "Importing…"]]);
  assert.equal(StatusBaustein.fuer("fehlt"), null);
});

// Thunderbirds MsgStatusFeedback in klein
function mailFenster(t) {
  const fb = Object.assign(Object.create({
    showStatusString() {}, _startMeteors() { this._meteorsSpinning = true; }, _stopMeteors() { this._meteorsSpinning = false; },
    updateProgress() {}, onAddedActivity() { return "original"; },
  }), { _activeProcesses: [], _statusFeedbackProgress: -1, _meteorsSpinning: false });
  const w = fenster({ MsgStatusFeedback: fb });
  const s = t.statusSteuerung({ jetzt: () => 0, spaeter: () => 1, abbrechen() {} });
  const aus = t.statusQuelleMail(w, s, new Map());
  return { fb, w, s, aus };
}

test("Statusbaustein: Abruf gescheitert nur bei neuem Fehler während des Laufs, ein alter Fehler zählt nicht", () => {
  const t = teil();
  const { fb, s } = mailFenster(t);
  const K = t.KontoStatus;
  const alt = { text: "alt" };
  K.setzeFehler("s1", "verbindung", alt);
  const lauf = waehrend => {
    fb._startMeteors();
    waehrend();
    fb._stopMeteors();
    return s.anzeige().fehler;
  };
  assert.equal(lauf(() => {}), false, "alter Fehler");
  assert.equal(lauf(() => K.setzeFehler("s1", "verbindung", alt)), true, "alter Fehler während des Laufs erneut gemeldet");
  assert.equal(lauf(() => K.melden("s1")), false, "alter Fehler, andere Meldung");
  assert.equal(lauf(() => K.geglueckt("s1")), false, "Fehler behoben");
  assert.equal(lauf(() => K.setzeFehler("s2", "anmeldung", { text: "neu" })), true, "neuer Fehler");
  assert.equal(lauf(() => K.setzeFehler("s2", "anmeldung", { text: "neu" })), true, "erneut gemeldet");
  // nach dem Ende hört niemand mehr zu
  const vorher = s.anzeige().fehler;
  K.setzeFehler("s3", "verbindung", {});
  assert.equal(s.anzeige().fehler, vorher);
});

test("Statusbaustein: Offline während des Abrufs ist gescheitert, schon vorher offline nicht", () => {
  const t = teil();
  const { fb, s } = mailFenster(t);
  fb._startMeteors();
  t.KontoStatus.setzeOffline("netz");
  fb._stopMeteors();
  assert.equal(s.anzeige().fehler, true);
  fb._startMeteors();
  t.KontoStatus.melden(null);
  fb._stopMeteors();
  assert.equal(s.anzeige().fehler, false);
});

test("Statusbaustein: Text der Aktivitäten nur, wenn Thunderbird den Vorgang angenommen hat; Rückgabe bleibt", () => {
  const t = teil();
  const { fb, s, aus } = mailFenster(t);
  fb._startMeteors();
  const a = { displayText: "Sending message 1 of 2" };
  assert.equal(fb.onAddedActivity(1, a), "original");
  assert.equal(s.anzeige().text, "Checking for Mail…");
  fb._activeProcesses.push(a);
  fb.onAddedActivity(1, a);
  assert.equal(s.anzeige().text, "Sending message 1 of 2");
  fb._activeProcesses.push({});
  fb.onAddedActivity(2, fb._activeProcesses[1]); // ohne Text: nichts
  assert.equal(s.anzeige().text, "Sending message 1 of 2");
  aus();
  assert.equal(t.KontoStatus.hoerer.size, 0, "abgeschaltet mitten im Abruf: kein Hörer mehr am Dienst");
});

test("Statusbaustein: Fortschritt zählt nur während des Abrufs", () => {
  const t = teil();
  const { fb, s } = mailFenster(t);
  t.context.Ci = { nsIActivityProcess: { STATE_INPROGRESS: 1 } };
  fb._statusFeedbackProgress = 70;
  fb.updateProgress();
  fb._startMeteors();
  assert.equal(s.anzeige().prozent, null);
  fb._activeProcesses.push({ state: 1, percentComplete: 30 });
  fb.updateProgress();
  assert.equal(s.anzeige().prozent, 50);
});

test("Statusbaustein: Fenster ohne MsgStatusFeedback bleibt unberührt", () => {
  const { statusQuelleMail } = teil();
  assert.doesNotThrow(() => statusQuelleMail({}, null, new Map())());
});

// Hauptfenster mit Listenkopf und Mail-Tab davor
function kopfFenster(klassen = "collapsed-by-splitter", modus = "mail3PaneTab") {
  const a3 = fenster();
  a3.document.body.append(el(a3.document, "div#folderPane", { class: klassen }));
  const w = fenster();
  const d = w.document;
  const text = el(d, "div.mc-lh-text", {}, el(d, "div.mc-lh-count", {}, "12 messages"));
  d.body.append(Object.assign(el(d, "tabmail#tabmail"), { currentTabInfo: { mode: { name: modus } }, currentAbout3Pane: a3 }), el(d, "div#mcListHeader", {}, text));
  return { w, a3, text };
}

test("Listenkopf: Text nur im Mail-Tab mit ganz ausgeblendeter Seitenleiste, nicht schwebend", () => {
  const { statusMailVersteckt } = teil();
  const k = kopfFenster();
  assert.equal(statusMailVersteckt(k.w), k.a3);
  assert.equal(statusMailVersteckt(kopfFenster("").w), null);
  assert.equal(statusMailVersteckt(kopfFenster("collapsed-by-splitter mc-float-pane").w), null);
  assert.equal(statusMailVersteckt(kopfFenster("collapsed-by-splitter", "calendar").w), null);
  assert.equal(statusMailVersteckt(fenster()), null);
});

test("Listenkopf: Konten des offenen Ordners, im Sammelordner die der Ordner darin, jedes einmal", () => {
  const { statusKopfKonten, context } = teil();
  context.Ci = { nsMsgFolderFlags: { Virtual: 32 } };
  let drin = [];
  context.ChromeUtils.importESModule = () => ({ VirtualFolderHelper: { wrapVirtualFolder: () => ({ get searchFolders() {
    if (!drin) throw new Error("kaputt");
    return drin;
  } }) } });
  const ordner = (key, flags = 0) => ({ flags, server: { key } });
  assert.deepEqual([...statusKopfKonten(ordner("a", 4))], ["a"]);
  drin = [ordner("b"), ordner("c"), ordner("b"), null, {}];
  assert.deepEqual([...statusKopfKonten(ordner("lokal", 32))], ["b", "c"]);
  // Sammelordner ohne lesbaren Inhalt: sein eigenes Konto
  drin = [];
  assert.deepEqual([...statusKopfKonten(ordner("lokal", 32))], ["lokal"]);
  drin = null;
  assert.deepEqual([...statusKopfKonten(ordner("lokal", 32))], ["lokal"]);
  context.ChromeUtils.importESModule = () => { throw new Error("weg"); };
  assert.deepEqual([...statusKopfKonten(ordner("lokal", 32))], ["lokal"]);
  assert.deepEqual([...statusKopfKonten(null)], []);
  assert.deepEqual([...statusKopfKonten({ flags: 0, get server() {
    throw new Error("NS_ERROR_FAILURE");
  } })], []);
});

test("Listenkopf: laufender Vorgang geht vor dem Dauerzustand, ohne beides steht wieder die Zahl; Abschalten räumt auf", () => {
  const t = teil();
  const { w, a3, text } = kopfFenster();
  a3.gFolder = { flags: 0, server: { key: "s1" } };
  t.context.Ci = { nsMsgFolderFlags: { Virtual: 32 } };
  t.context.kontoWarnName = () => "iCloud";
  t.KontoStatus.typVon = () => "imap";
  let jetzt = 0;
  const s = t.statusSteuerung({ jetzt: () => jetzt, spaeter: () => 1, abbrechen() {} });
  const aus = t.statusKopf(w, s);
  const zeile = () => text.querySelector(":scope > .mc-lh-status");
  assert.equal(zeile(), null);
  t.KontoStatus.setzeFehler("s1", "verbindung", { text: "x" });
  w.weiter(0);
  assert.equal(zeile().textContent, "No connection to iCloud");
  assert.equal(text.hasAttribute("mc-status"), true);
  assert.equal(zeile().querySelector("button.mc-lh-warn").dataset.serverKey, "s1");
  // laufender Abruf: sein Text ohne Dreieck
  s.melden("mail", { start: true, warten: 0, text: "Downloading message 1 of 2" });
  assert.equal(zeile().textContent, "Downloading message 1 of 2");
  assert.equal(zeile().title, "Downloading message 1 of 2");
  assert.equal(zeile().querySelector(".mc-lh-warn"), null);
  // Ende: 3 s der letzte Text, danach wieder das Dreieck
  s.melden("mail", { stopp: true });
  jetzt = 2999;
  s.anzeigen();
  assert.equal(zeile().querySelector(".mc-lh-warn"), null);
  jetzt = 3000;
  s.anzeigen();
  assert.equal(zeile().textContent, "No connection to iCloud");
  // behoben: Zahl
  t.KontoStatus.geglueckt("s1");
  w.weiter(0);
  assert.equal(zeile(), null);
  assert.equal(text.hasAttribute("mc-status"), false);
  // Seitenleiste wieder da: kein Text im Listenkopf
  s.melden("mail", { start: true, warten: 0, text: "Downloading" });
  a3.document.getElementById("folderPane").className = "";
  s.anzeigen();
  assert.equal(zeile(), null);
  a3.document.getElementById("folderPane").className = "collapsed-by-splitter";
  s.anzeigen();
  aus();
  assert.equal(zeile(), null);
  s.anzeigen();
  assert.equal(zeile(), null, "abgeschaltet: zeichnet nicht mehr");
  assert.equal(w.zahlHoerer("unload"), 0);
});

test("Verfassen: Baustein folgt Thunderbirds Balken, „Später senden“ erst nach 0,5 s, am Ende sofort weg; Abschalten stellt alles her", () => {
  const t = teil();
  t.context.Ci = { nsIMsgCompDeliverMode: { Later: 4 } };
  const w = fenster({ setInterval: () => 9, clearInterval() {}, gFocusAreas: [{ root: { id: "messageArea" } }, { root: { id: "status-bar" } }] });
  const d = w.document;
  const meter = el(d, "progress#compose-progressmeter", { hidden: "" }), text = el(d, "label#statusText"), area = el(d, "div#messageArea");
  const leiste = el(d, "menuitem#menu_showTaskbar");
  d.body.append(meter, text, area, leiste);
  Object.defineProperty(meter, "value", { get: () => Number(meter.getAttribute("value")) });
  const aus = t.statusCompose(w);
  const stueck = area.querySelector(".mc-vstatus");
  const neu = () => w.beobachter[0].fn();
  assert.equal(stueck.dataset.phase, "weg");
  assert.deepEqual(w.gFocusAreas.map(a => a.root.id), ["messageArea"]);
  assert.equal(leiste.hidden, true);
  // Senden: sofort, mit Prozentwert
  w.gSendOperationInProgress = true;
  meter.hidden = false;
  meter.setAttribute("value", "40");
  text.textContent = "Sending message…";
  neu();
  assert.equal(stueck.dataset.phase, "laeuft");
  assert.equal(stueck.querySelector(".mc-status-text").textContent, "Sending message…");
  assert.equal(stueck.querySelector(".mc-status-fuellung").style.width, "40%");
  assert.equal(stueck.hasAttribute("mc-unbestimmt"), false);
  meter.hidden = true;
  neu();
  assert.equal(stueck.dataset.phase, "weg");
  // zweiter Aufruf baut keinen zweiten Baustein
  t.statusCompose(w)();
  assert.equal(area.querySelectorAll(".mc-vstatus").length, 1);
  aus();
  assert.equal(area.querySelector(".mc-vstatus"), null);
  assert.deepEqual(w.gFocusAreas.map(a => a.root.id), ["messageArea", "status-bar"]);
  assert.equal(leiste.hidden, false);
  assert.equal(w.zahlHoerer("compose-send-message"), 0);
});
