// Outlook-Import im Assistenten (PstImport.hookWizard, openWizard in extension/api/import.js): Auswahl in Schritt 1,
// Ordner, Übersicht, Lauf und Bericht; Assistent, Dateiauswahl und Lauf sind Attrappen
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { fenster, el } from "./minidom.mjs";

const ruhe = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };
const quelle = () => ({ name: "Probe", mail: [
  { name: "Eingang", path: ["Eingang"], depth: 0, count: 3 },
  { name: "Alt", path: ["Eingang", "Alt"], depth: 1, count: 1 }],
  contacts: [{ count: 2 }], calendar: [{ count: 5 }] });
const auftrag = (mehr = {}) => ({ stop: false, folders: 2, copied: 4, skipped: 0, failed: [], lostAttachments: 0, lostFolders: 0,
  contacts: { added: 2, skipped: 0, failed: 0 }, events: { added: 5, skipped: 0, failed: 0 }, book: {}, calendar: {}, ...mehr });

function assistent({ ohneQuellen = false, brueckeFehlt = false } = {}) {
  const h = lade();
  const { PstImport: P, context } = h;
  const win = fenster(), doc = win.document, ruf = [];
  const datei = el(doc, "label", {}, el(doc, "input", { value: "file" }));
  const weiter = el(doc, "button.continue");
  const schritte = ["a", "b"].map(() => el(doc, "button"));
  doc.body.append(el(doc, "nav#stepNav", {}, ...schritte), el(doc, "div#main", {},
    el(doc, "div#tabPane-start", {}, ...(ohneQuellen ? [] : [el(doc, "div#start-sources", {}, el(doc, "div.source-list", {}, datei))]), weiter),
    el(doc, "footer#importFooter")));
  const kasten = { PRIORITY_CRITICAL_HIGH: 9, meldungen: [], removeAllNotifications() { this.meldungen = []; },
    async appendNotification(art, o) { const n = { art, ...o }; this.meldungen.push(n); return n; } };
  const vorige = [{ returnTo() {} }]; // wie Thunderbirds Steps: Startseite, dann je Schritt ein Eintrag
  win.close = () => { win.closed = true; ruf.push("zu"); };
  context.Services.scriptloader.loadSubScript = (url, ziel) => {
    if (brueckeFehlt) throw new Error("fehlt");
    ruf.push("bruecke");
    ziel.__haloImportBridge = { showTab: id => ruf.push(`tab ${id}`), restart: () => ruf.push("neu"), notifications: () => kasten,
      steps: () => ({ updateSteps: (o, nr) => { ruf.push(`schritt ${nr}`); vorige.push(o); }, backTo: () => vorige.splice(-2)[0].returnTo() }) };
  };
  context.MailServices = { accounts: { localFoldersServer: { prettyName: "Local Folders", rootFolder: { subFolders: [] } } } };
  context.PathUtils.filename = p => p.split("/").pop();
  const flow = P.hookWizard(win);
  const pane = flow?.pane, q = s => pane.querySelector(s), id = x => pane && q(`[data-l10n-id="${x}"]`);
  return { h, P, win, doc, flow, pane, ruf, kasten, q, datei, weiter, schritte,
    knopf: { zurueck: id("button-back"), weiter: id("button-continue"), start: id("summary-pane-start"), fertig: id("button-finish"), nochmal: id("summary-pane-start-over"), stopp: pane && q(".mc-pst-stop") },
    liste: () => q(".summary-items").children.map(l => l.textContent), bericht: () => q(".mc-pst-report").textContent,
    balken: () => q("progress").value, haken: () => pane.querySelectorAll("input") };
}

test("Outlook-Assistent: eigene Auswahl steht vor „Import from a file“, der Bereich vor der Fußzeile; zweites Einhängen ändert nichts", () => {
  const a = assistent();
  const wahl = a.doc.getElementById("mcPstSource");
  assert.ok(wahl.nextElementSibling === a.datei);
  assert.equal(a.pane.nextElementSibling.id, "importFooter");
  assert.equal(a.pane.hidden, true);
  assert.equal(a.flow.radio.value, "halo-pst");
  assert.ok(a.P.hookWizard(a.win) === a.flow);
  assert.equal(a.doc.querySelectorAll("#tabPane-halopst").length, 1);
  assert.deepEqual(a.ruf, ["bruecke"]);
});

test("Outlook-Assistent: ohne Startseite oder ohne Brücke bleibt der Assistent unverändert", () => {
  for (const wie of [{ ohneQuellen: true }, { brueckeFehlt: true }]) {
    const a = assistent(wie);
    assert.ok(!a.flow);
    assert.ok(a.doc.getElementById("tabPane-halopst") === null);
    assert.ok(a.doc.getElementById("mcPstSource") === null);
  }
});

test("Outlook-Assistent: Schritt 1 fängt „Continue“ nur bei gewählter Outlook-Datei ab; Abbruch bleibt, Fehler wird gemeldet", async () => {
  const a = assistent();
  let antwort = null, gefragt = 0;
  a.P.pick = async () => (gefragt++, antwort);
  assert.equal(a.weiter.feuere("click").defaultPrevented, false);
  assert.equal(gefragt, 0);
  a.flow.radio.checked = true;
  const ev = a.weiter.feuere("click");
  assert.equal(ev.defaultPrevented && ev.gestoppt, true);
  await ruhe();
  assert.equal(gefragt, 1);
  assert.ok(!a.ruf.includes("tab halopst"));
  antwort = { error: "kaputt" };
  a.weiter.feuere("click");
  await ruhe();
  assert.deepEqual(a.kasten.meldungen.map(m => [m.art, m.label, m.dismissable]), [["error", "kaputt", false]]);
  antwort = { path: "/tmp/Probe.pst", source: quelle(), file: { close() {} } };
  a.weiter.feuere("click");
  await ruhe();
  assert.equal(a.kasten.meldungen.length, 0);
  assert.ok(a.ruf.includes("tab halopst"));
  assert.equal(a.pane.dataset.step, "items");
  assert.deepEqual(a.pane.querySelectorAll(".mc-pst-file").map(f => f.textContent), ["Probe.pst", "Probe.pst"]);
});

test("Outlook-Assistent: Schritt 2 zeigt alle Ordner eingerückt mit Zahl und vorgewählt; ohne Auswahl kein Weiter", () => {
  const a = assistent();
  a.flow.use(quelle(), "Probe.pst");
  const zeilen = a.pane.querySelectorAll(".mc-pst-folders label");
  assert.deepEqual(zeilen.map(z => [z.querySelector(".mc-pst-name").textContent, z.querySelector(".mc-pst-count").textContent, z.style.marginInlineStart]),
    [["Eingang", "3", "0px"], ["Alt", "1", "20px"]]);
  assert.deepEqual(a.haken().map(b => b.checked), [true, true, true, true]);
  assert.equal(a.knopf.weiter.disabled, false);
  const hinweis = a.q("#halopst-items > p");
  assert.equal(hinweis.hidden, true);
  a.haken().forEach(b => (b.checked = false));
  a.haken()[0].feuere("change");
  assert.equal(a.knopf.weiter.disabled, true);
  assert.equal(hinweis.hidden, false);
  a.knopf.weiter.feuere("click");
  assert.equal(a.pane.dataset.step, "items");
  a.haken()[3].checked = true;
  a.haken()[3].feuere("change");
  assert.equal(a.knopf.weiter.disabled, false);
});

test("Outlook-Assistent: eine Datei nur mit Kontakten zeigt weder Ordner noch Kalender", () => {
  const a = assistent();
  a.flow.use({ name: "K", mail: [], contacts: [{ count: 1 }], calendar: [] }, "K.pst");
  assert.equal(a.q(".mc-pst-folders").hidden, true);
  assert.deepEqual(a.haken().map(b => b.dataset.part), ["contacts"]);
  a.knopf.weiter.feuere("click");
  assert.deepEqual(a.liste(), ["1 contact"]);
  assert.ok(!a.q(".description").textContent.includes("messages"));
});

test("Outlook-Assistent: Übersicht zählt nur das Gewählte und nennt das Ziel; Zurück behält die Auswahl", () => {
  const a = assistent();
  a.flow.use(quelle(), "Probe.pst");
  a.haken()[0].checked = false;
  a.haken()[3].checked = false;
  a.knopf.weiter.feuere("click");
  assert.equal(a.pane.dataset.step, "summary");
  assert.equal(a.q("#halopst-items").hidden, true);
  assert.equal(a.q(".mc-pst-dest").textContent, "On My Mac/Probe");
  assert.deepEqual(a.liste(), ["1 message in 1 folder", "2 contacts"]);
  a.knopf.zurueck.feuere("click");
  assert.equal(a.pane.dataset.step, "items");
  assert.equal(a.pane.classList.contains("final-step"), false);
  assert.deepEqual(a.haken().map(b => b.checked), [false, true, true, false]);
});

test("Outlook-Assistent: der Lauf bekommt die Auswahl, sperrt Zurück und Schritte und rechnet den Fortschritt über alle Teile", async () => {
  const a = assistent();
  let ende, args, zu = 0;
  a.P.run = (...x) => (args = x, new Promise(r => (ende = r)));
  const q = quelle();
  a.flow.use(q, "Probe.pst", { close: () => zu++ });
  a.knopf.weiter.feuere("click");
  a.knopf.start.feuere("click");
  const erster = args;
  a.knopf.start.feuere("click"); // zweiter Klick startet nicht noch einmal
  assert.ok(args === erster);
  const [source, win, status, progress, teile] = args;
  assert.equal(source, q);
  assert.ok(win === a.win);
  assert.deepEqual([teile.mail, [...teile.folders], teile.contacts, teile.calendar], [true, ["Eingang", "Eingang\u0000Alt"], true, true]);
  assert.equal(a.knopf.zurueck.disabled, true);
  assert.deepEqual(a.schritte.map(s => s.disabled), [true, true]);
  // zusammen 11: 4 Mails, 2 Kontakte, 5 Termine
  progress(q.mail[0], { state: "busy", copied: 2 });
  assert.equal(a.balken(), 2 / 11);
  progress(q.mail[0], { state: "failed", copied: 2 });
  assert.equal(a.balken(), 3 / 11);
  status("Importing Contacts…");
  assert.equal(a.balken(), 4 / 11);
  status("Importing Calendar…");
  assert.equal(a.balken(), 6 / 11);
  ende(auftrag());
  await ruhe();
  assert.equal(a.balken(), 1);
  assert.equal(a.pane.dataset.result, "done");
  assert.equal(a.pane.classList.contains("complete"), true);
  assert.equal(a.knopf.stopp.hidden, true);
  assert.equal(zu, 1);
  assert.equal(a.bericht(), "Import finished. 4 messages imported in 2 folders. 2 contacts added to the address book Probe. 5 events and tasks added to the calendar Probe.");
  a.knopf.nochmal.feuere("click");
  a.knopf.fertig.feuere("click");
  assert.deepEqual(a.ruf.slice(-2), ["neu", "zu"]);
});

test("Outlook-Assistent: Bericht nennt Vorhandenes, Unlesbares und nicht Kopiertes ohne Doppelte", async () => {
  const a = assistent();
  const lauf = async job => {
    a.P.run = async () => job;
    a.flow.use(quelle(), "Probe.pst");
    assert.equal(a.pane.dataset.result, undefined);
    a.knopf.weiter.feuere("click");
    a.knopf.start.feuere("click");
    await ruhe();
    return a.pane.dataset.result;
  };
  assert.equal(await lauf(auftrag({ skipped: 1, failed: ["Alt", "Alt"], contacts: { added: 0, skipped: 2, failed: 1 }, events: { added: 1, skipped: 1, failed: 1 } })), "failed");
  assert.match(a.bericht(), /1 message was already there\..*2 contacts were already there\..*1 event or task was already there\..*Not copied: Alt, Contacts, Calendar/);
  assert.equal(await lauf(auftrag({ lostAttachments: 1, lostFolders: 2 })), "failed");
  assert.match(a.bericht(), /1 attachment could not be read\. 2 folders could not be read\. The originals are still in the Outlook data file\./);
  assert.equal(await lauf(auftrag({ stop: true })), "stopped");
  assert.match(a.bericht(), /^Import stopped\./);
});

test("Outlook-Assistent: bricht der Lauf mit einem Fehler ab, endet er als „nicht kopiert“ und lässt sich neu starten", async () => {
  const a = assistent();
  a.P.run = async () => { throw new Error("weg"); };
  a.flow.use(quelle(), "Probe.pst");
  a.knopf.weiter.feuere("click");
  a.knopf.start.feuere("click");
  await ruhe();
  assert.equal(a.pane.dataset.result, "failed");
  assert.match(a.bericht(), /Not copied: Probe/);
  let neu = 0;
  a.P.run = async () => (neu++, auftrag());
  a.flow.use(quelle(), "Probe.pst");
  assert.equal(a.pane.classList.contains("complete"), false);
  a.knopf.weiter.feuere("click");
  a.knopf.start.feuere("click");
  await ruhe();
  assert.equal(neu, 1);
});

test("Outlook-Assistent: „Stop“ und das Schließen des Fensters halten den eigenen Lauf an, ein fremder läuft weiter", async () => {
  const a = assistent();
  let ende, zu = 0;
  a.P.run = () => new Promise(r => (ende = r));
  a.flow.use(quelle(), "Probe.pst", { close: () => zu++ });
  const fremd = a.P.running = { stop: false };
  a.win.rufe({ type: "unload" }, false);
  assert.deepEqual([fremd.stop, zu], [false, 1]);
  a.flow.use(quelle(), "Probe.pst", { close: () => zu++ });
  a.knopf.weiter.feuere("click");
  a.knopf.start.feuere("click");
  const job = a.P.running = auftrag();
  a.knopf.stopp.feuere("click");
  assert.equal(job.stop, true);
  job.stop = false;
  a.win.rufe({ type: "unload" }, false);
  a.win.closed = true;
  assert.deepEqual([job.stop, zu], [true, 2]);
  ende(job);
  await ruhe();
  assert.equal(a.bericht(), ""); // nichts mehr ins geschlossene Fenster
});

test("Outlook-Assistent öffnen: wartet auf den geladenen Tab, hängt ein und beginnt mit der Quelle bei Schritt 2; sonst null", async () => {
  const { PstImport: P } = lade();
  const url = [], benutzt = [], tabs = [{ browser: null }];
  const cw = { document: { documentURI: "about:import#start", readyState: "loading" } };
  let warten = 0;
  const main = { openTab: (art, o) => url.push([art, o.url]), document: { getElementById: () => ({ tabInfo: tabs }) },
    setTimeout: fn => { warten++; if (warten == 1) tabs.push({ browser: { contentWindow: cw } }); if (warten == 3) cw.document.readyState = "complete"; fn(); } };
  P.hookWizard = w => (w == cw ? { use: (...x) => benutzt.push(x) } : null);
  const q = quelle();
  assert.equal(await P.openWizard(main, q), cw);
  assert.deepEqual(url, [["contentTab", "about:import#start"]]);
  assert.equal(warten, 3);
  assert.deepEqual(benutzt, [[q, "Probe.pst"]]);
  await P.openWizard(main);
  assert.equal(benutzt.length, 1);
  tabs.length = 0;
  warten = 10;
  assert.equal(await P.openWizard(main, q), null);
  assert.equal(warten, 210);
});
