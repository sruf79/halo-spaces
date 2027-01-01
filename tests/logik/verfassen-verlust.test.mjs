// Verfassen-Fenster: nichts geht still verloren oder an die falsche Adresse – Weiterleitungskopf samt Merker „geändert“,
// Anhang-Kacheln, Tab im Betreff, Speichern-Knopf je Anhang und die Adresse aus der Kontaktauswahl (lesen.js, Attrappen)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lade } from "./lader.mjs";
import { bekannterFehler } from "./bekannt.mjs";
import { fenster, el } from "./minidom.mjs";

// ---- Weiterleiten im Text ----

const DATUM = "Mon, 12 Oct 2026 10:00:00 +0200";

function weiterleitung({ geaendert = false, betreff = "Angebot", von = "From", art = 4 } = {}) {
  const { context } = lade();
  context.regionLocale = () => "en-GB";
  const win = fenster();
  const doc = win.document;
  const zeile = (kopf, wert) => el(doc, "tr", {}, el(doc, "th", {}, `${kopf}: `), el(doc, "td", {}, wert));
  const zeilen = [zeile("Subject", betreff), zeile("Date", DATUM), zeile(von, "Anna <anna@x.invalid>"), zeile("To", "Ben <ben@x.invalid>")];
  const block = el(doc, "div.moz-forward-container", {}, el(doc, "br"), "-------- Forwarded Message --------",
    el(doc, "table.moz-email-headers-table", {}, el(doc, "tbody", {}, ...zeilen)), "Text der Mail");
  doc.body.append("Mein Text davor", block);
  let zurueckgesetzt = 0;
  Object.assign(win, {
    gComposeType: art, gMsgCompose: { bodyModified: geaendert }, gContentChanged: true,
    GetCurrentEditorElement: () => ({ contentDocument: doc }),
    GetCurrentEditor: () => ({ resetModificationCount: () => zurueckgesetzt++ }),
  });
  const wert = kopf => block.querySelectorAll("tr").find(r => r.querySelector("th").textContent.startsWith(kopf))?.querySelector("td").textContent;
  return { context, win, doc, block, wert, koepfe: () => block.querySelectorAll("th").map(t => t.textContent.trim()), zurueck: () => zurueckgesetzt };
}

test("Weiterleitung: wer schon getippt hat, wird beim Schließen weiter gefragt; sonst gilt der Text als unverändert", () => {
  const getippt = weiterleitung({ geaendert: true });
  assert.equal(getippt.context.appleForwardHeader(getippt.win), true);
  assert.match(getippt.block.textContent, /^Begin forwarded message:/);
  assert.equal(getippt.win.gMsgCompose.bodyModified, true);
  assert.equal(getippt.zurueck(), 0);
  const frisch = weiterleitung();
  frisch.context.appleForwardHeader(frisch.win);
  assert.equal(frisch.win.gMsgCompose.bodyModified, false);
  assert.equal(frisch.zurueck(), 1);
  // geänderte Empfänger und Betreff merkt Thunderbird getrennt: unberührt
  assert.equal(frisch.win.gContentChanged, true);
});

test("Weiterleitung: ein zweiter Lauf nach dem Tippen setzt den Merker „geändert“ nicht zurück", () => {
  const w = weiterleitung();
  w.context.appleForwardHeader(w.win);
  w.win.gMsgCompose.bodyModified = true;
  assert.equal(w.context.appleForwardHeader(w.win), true);
  assert.equal(w.win.gMsgCompose.bodyModified, true);
  assert.equal(w.zurueck(), 1);
});

test("Weiterleitung: Absender rückt nach oben, keine Kopfzeile, kein Empfänger und kein Text geht verloren", () => {
  for (const von of ["From", "Von", "De", "Da"]) {
    const w = weiterleitung({ von });
    w.context.appleForwardHeader(w.win);
    assert.deepEqual(w.koepfe(), [`${von}:`, "Subject:", "Date:", "To:"]);
    assert.equal(w.wert(von), "Anna <anna@x.invalid>");
    assert.equal(w.wert("To"), "Ben <ben@x.invalid>");
    assert.equal(w.wert("Subject"), "Angebot");
    assert.match(w.wert("Date"), /^12 October 2026 at /);
    assert.match(w.doc.body.textContent, /^Mein Text davor/);
    assert.match(w.block.textContent, /Text der Mail$/);
  }
  // unbekannte Beschriftung: Reihenfolge bleibt
  const fremd = weiterleitung({ von: "Od" });
  fremd.context.appleForwardHeader(fremd.win);
  assert.deepEqual(fremd.koepfe(), ["Subject:", "Date:", "Od:", "To:"]);
});

test("Weiterleitung: ein Betreff mit gewöhnlichem Datum bleibt, wie er ist", () => {
  const w = weiterleitung({ betreff: "Termin am 12 Oct 2026 um 10:00" });
  w.context.appleForwardHeader(w.win);
  assert.equal(w.wert("Subject"), "Termin am 12 Oct 2026 um 10:00");
});

bekannterFehler("Weiterleitung: besteht der Betreff nur aus einem Datum im Mailformat, wird er im Kopf der Weiterleitung umgeschrieben", () => {
  const w = weiterleitung({ betreff: DATUM });
  w.context.appleForwardHeader(w.win);
  assert.equal(w.wert("Subject"), DATUM);
});

// ---- Verfassen-Fenster einrichten (hookComposeApple) ----

function verfassen({ anhaenge = [], kompose = true, mehr = {} } = {}) {
  const { context } = lade();
  const win = fenster();
  const doc = win.document;
  const takte = new Map(), lauscher = [], weg = [];
  let nr = 0;
  const kopfzeile = [];
  context.appleForwardHeader = w => (kopfzeile.push(w), false);
  const bucket = el(doc, "richlistbox#attachmentBucket");
  const kachel = (name, groesse) => {
    const [, stamm, endung] = /^(.*?)(\.[^.]*)?$/.exec(name);
    const k = el(doc, "richlistitem.attachmentItem", { name }, el(doc, "span.attachmentcell-name", {}, stamm),
      el(doc, "span.attachmentcell-extension", {}, endung ?? ""), el(doc, "span.attachmentcell-size", {}, groesse));
    k.attachment = { name };
    bucket.append(k);
    return k;
  };
  anhaenge.forEach(a => kachel(...a));
  const betreff = el(doc, "input#msgSubject");
  doc.body.append(el(doc, "toolbar#composeToolbar2", {}, el(doc, "toolbarbutton#button-send")), betreff, bucket);
  const msgCompose = { RegisterStateListener: l => lauscher.push(l), UnregisterStateListener: l => weg.push(l) };
  let imText = 0;
  Object.assign(win, {
    setInterval: f => (takte.set(++nr, f), nr), clearInterval: id => takte.delete(id),
    focusMsgBody: () => imText++, gMsgCompose: kompose ? msgCompose : null, ...mehr,
  });
  const cleanups = new Set();
  context.hookComposeApple(win, cleanups);
  return { context, win, doc, bucket, betreff, kachel, lauscher, weg, takte, kopfzeile, msgCompose, imText: () => imText,
    melde: () => win.beobachter.filter(b => b.ziele.length).forEach(b => b.fn([])), abbau: () => cleanups.forEach(f => f()) };
}

test("Anhänge beim Verfassen: jede Datei behält ihre Kachel, auch gleichnamige und ohne Endung; Name und Größe im Tooltip", () => {
  const v = verfassen({ anhaenge: [["Rechnung.pdf", "12 KB"], ["Rechnung.pdf", "90 KB"], ["LIESMICH", ""]] });
  const stand = () => v.bucket.children.map(k => [k.attachment.name, k.getAttribute("tooltiptext"), k.querySelector(".mc-att-title").textContent]);
  const soll = [["Rechnung.pdf", "Rechnung.pdf (12 KB)", "Rechnung.pdf"], ["Rechnung.pdf", "Rechnung.pdf (90 KB)", "Rechnung.pdf"], ["LIESMICH", "LIESMICH", "LIESMICH"]];
  assert.deepEqual(stand(), soll);
  v.melde();
  assert.deepEqual(stand(), soll);
  assert.ok(v.bucket.children.every(k => k.querySelectorAll(".mc-att-title").length == 1));
});

test("Anhänge beim Verfassen: später angehängt und umbenannt zieht nach, die übrigen bleiben", () => {
  const v = verfassen({ anhaenge: [["a.txt", "1 KB"]] });
  v.kachel("b.txt", "2 KB");
  v.bucket.children[0].setAttribute("name", "neu.txt");
  v.melde();
  assert.deepEqual(v.bucket.children.map(k => k.getAttribute("tooltiptext")), ["neu.txt (1 KB)", "b.txt (2 KB)"]);
});

test("Betreff: nur Tab allein springt in den Mailtext; ohne Thunderbirds Funktion bleibt die Taste, nach dem Abschalten auch", () => {
  const v = verfassen();
  assert.equal(v.betreff.feuere("keydown", { key: "Tab" }).defaultPrevented, true);
  assert.equal(v.imText(), 1);
  for (const mehr of [{ key: "Tab", shiftKey: true }, { key: "Tab", ctrlKey: true }, { key: "Tab", altKey: true }, { key: "Tab", metaKey: true }, { key: "a" }]) {
    assert.equal(v.betreff.feuere("keydown", mehr).defaultPrevented, false);
  }
  v.abbau();
  assert.equal(v.betreff.feuere("keydown", { key: "Tab" }).defaultPrevented, false);
  assert.equal(v.imText(), 1);
  assert.equal(verfassen({ mehr: { focusMsgBody: undefined } }).betreff.feuere("keydown", { key: "Tab" }).defaultPrevented, false);
});

test("Mailtext fertig: Weiterleitungskopf einmal angemeldet, auch wenn das Fenster erst später bereit ist; Abschalten meldet ab", () => {
  const v = verfassen({ kompose: false });
  assert.equal(v.lauscher.length, 0);
  v.win.gMsgCompose = v.msgCompose;
  v.win.rufe({ type: "compose-window-init" }, false);
  v.win.rufe({ type: "compose-window-init" }, false);
  assert.equal(v.lauscher.length, 1);
  const vorher = v.kopfzeile.length;
  v.lauscher[0].NotifyComposeBodyReady();
  v.win.weiter(0);
  assert.equal(v.kopfzeile.length, vorher + 1);
  v.abbau();
  assert.deepEqual(v.weg, v.lauscher);
});

test("Mailtext fertig: die Nachfrage endet nach 10 s, sobald der Kopf umgebaut ist und bei geschlossenem Fenster", () => {
  const v = verfassen();
  const takt = () => [...v.takte.values()].forEach(f => f());
  for (let i = 0; i < 40; i++) takt();
  assert.equal(v.takte.size, 1);
  takt();
  assert.equal(v.takte.size, 0);
  assert.equal(v.kopfzeile.length, 40);
  const fertig = verfassen();
  fertig.context.appleForwardHeader = () => true;
  [...fertig.takte.values()][0]();
  assert.equal(fertig.takte.size, 0);
  const zu = verfassen();
  zu.win.closed = true;
  [...zu.takte.values()][0]();
  assert.equal(zu.takte.size, 0);
  assert.equal(zu.kopfzeile.length, 0);
});

// ---- Anhang einer gelesenen Mail sichern ----

test("Anhang sichern: jeder Knopf sichert seine eigene Datei, auch nach dem Wechsel der Mail, ohne sie zu öffnen", async () => {
  const { context } = lade();
  const fehler = [];
  context.log = (...a) => fehler.push(a[0]);
  context.attNameFitter = () => ({ fit() {}, stop() {} });
  const win = fenster({ browsingContext: "bc" });
  const doc = win.document;
  doc.documentElement.setAttribute("mc-conv-card", ""); // Karte der Konversation: ohne Streifen „+N“
  const gesichert = [];
  const datei = (name, geht = true) => ({ name, save: async bc => { gesichert.push([name, bc]); if (!geht) throw new Error("voll"); } });
  const liste = el(doc, "richlistbox#attachmentList");
  liste.collapsed = true;
  for (const n of ["a.pdf", "b.pdf"]) {
    const k = el(doc, "richlistitem.attachmentItem", { name: n }, el(doc, "span.attachmentcell-name", {}, n), el(doc, "span.attachmentcell-extension"),
      el(doc, "span.attachmentcell-size", {}, "1 KB"), el(doc, "span.attach-drop-indicator.after"));
    k.attachment = datei(n);
    liste.append(k);
  }
  doc.body.append(el(doc, "div#attachmentView", {}, liste));
  context.decorateAttachments(doc);
  const knoepfe = liste.querySelectorAll(".mc-att-save");
  assert.equal(knoepfe.length, 2);
  const geoeffnet = [];
  for (const typ of ["click", "dblclick", "mousedown"]) liste.addEventListener(typ, () => geoeffnet.push(typ));
  knoepfe[1].feuere("mousedown");
  knoepfe[1].feuere("click");
  knoepfe[1].feuere("dblclick");
  assert.deepEqual(gesichert, [["b.pdf", "bc"]]);
  assert.deepEqual(geoeffnet, []);
  // Thunderbird nutzt die Kachel für eine andere Mail weiter
  liste.children[1].attachment = datei("c.pdf", false);
  knoepfe[1].feuere("click");
  await new Promise(r => setImmediate(r));
  assert.deepEqual(gesichert[1], ["c.pdf", "bc"]);
  assert.deepEqual(fehler, ["attachment save error"]);
});

// ---- Kontaktauswahl ----

const zweiAdressen = { displayName: "Clara Cordes", primaryEmail: "clara@firma.invalid", emailAddresses: ["clara@firma.invalid", "clara@privat.invalid"] };

test("Kontaktauswahl: Suche nach dem Namen oder der Hauptadresse setzt die Hauptadresse ein", () => {
  const { contactPickerGroups, contactPickerEntry } = lade();
  for (const suche of ["clara cordes", "clara@firma.invalid"]) {
    assert.equal(contactPickerGroups([contactPickerEntry(zweiAdressen)], suche)[0].items[0].email, "clara@firma.invalid");
  }
});

bekannterFehler("Kontaktauswahl: wer die zweite Adresse eines Kontakts sucht, bekommt beim Wählen die Hauptadresse eingesetzt (Mail geht an die Firma statt privat)", () => {
  const { contactPickerGroups, contactPickerEntry } = lade();
  const treffer = contactPickerGroups([contactPickerEntry(zweiAdressen)], "clara@privat.invalid").flatMap(g => [...g.items]);
  assert.ok(treffer.some(e => e.email == "clara@privat.invalid"));
});
